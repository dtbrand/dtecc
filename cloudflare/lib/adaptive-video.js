/* Optional managed transcoding of existing and new public catalog uploads. */
const VALID_KEY = /^uploads\/dt_[A-Za-z0-9_-]+\.(mp4|webm|mov|m4v)$/i;
const VALID_UID = /^[a-f0-9]{32}$/i;
export function isCatalogVideoKey(key) { return VALID_KEY.test(String(key || '')); }
export function isStreamManifest(value) {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password &&
            (url.hostname.endsWith('.cloudflarestream.com') || url.hostname === 'videodelivery.net') &&
            url.pathname.endsWith('.m3u8');
    } catch { return false; }
}
export function isStreamEnabled(env) {
    return env?.DT_STREAM_ENABLED === 'true' && /^[a-f0-9]{32}$/i.test(env?.DT_STREAM_ACCOUNT_ID || '') &&
        Boolean(env?.DT_STREAM_API_TOKEN && env?.DT_STREAM_SOURCE_ORIGIN);
}
async function schema(db) {
    await db.prepare("CREATE TABLE IF NOT EXISTS video_transcodes (file_key TEXT PRIMARY KEY, uid TEXT, status TEXT NOT NULL, hls TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
}
export async function lookupVideoPlayback(env, key) {
    if (!isStreamEnabled(env) || !isCatalogVideoKey(key)) return null;
    try {
        const row = await env.DB.prepare("SELECT v.hls FROM video_transcodes v JOIN media_files m ON m.file_key = v.file_key WHERE v.file_key = ? AND v.status = 'ready'").bind(key).first();
        return row && isStreamManifest(row.hls) ? row.hls : null;
    } catch { return null; }
}
async function requestStream(env, suffix, body) {
    const res = await fetch('https://api.cloudflare.com/client/v4/accounts/' + env.DT_STREAM_ACCOUNT_ID + '/stream/' + suffix, {
        method: body ? 'POST' : 'GET',
        headers: { authorization: 'Bearer ' + env.DT_STREAM_API_TOKEN, 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(12000),
    });
    const json = await res.json();
    if (!res.ok || !json.success || !json.result) throw new Error('Stream API request failed (' + res.status + ')');
    return json.result;
}
async function update(db, key, uid, status, hls = null) {
    await db.prepare('UPDATE video_transcodes SET uid = ?, status = ?, hls = ?, updated_at = CURRENT_TIMESTAMP WHERE file_key = ?').bind(uid, status, hls, key).run();
}
async function recordResult(db, key, data) {
    const uid = VALID_UID.test(data.uid || '') ? data.uid : null;
    if (!uid) { await update(db, key, null, 'review'); return; }
    const hls = data.playback?.hls;
    const ready = data.readyToStream === true && isStreamManifest(hls) && data.requireSignedURLs !== true;
    const status = ready ? 'ready' : data.status?.state === 'error' ? 'failed' : 'processing';
    await update(db, key, uid, status, ready ? hls : null);
}
export async function processVideoTranscodes(env) {
    if (!isStreamEnabled(env)) return { enabled: false };
    const origin = new URL(env.DT_STREAM_SOURCE_ORIGIN);
    if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
        throw new Error('DT_STREAM_SOURCE_ORIGIN must be the HTTPS public storefront origin');
    }
    const db = env.DB;
    await schema(db);
    // Only the existing public media catalog is eligible. Never copy arbitrary URL input or CRM attachments.
    // Bounded work per cron, independent of request CPU or original upload latency.
    const { results: processing = [] } = await db.prepare("SELECT v.file_key, v.uid FROM video_transcodes v JOIN media_files m ON m.file_key=v.file_key WHERE v.status='processing' ORDER BY v.updated_at LIMIT 5").all();
    for (const row of processing) {
        if (!isCatalogVideoKey(row.file_key) || !VALID_UID.test(row.uid || '')) continue;
        try { await recordResult(db, row.file_key, await requestStream(env, row.uid)); }
        catch { await update(db, row.file_key, row.uid, 'processing'); }
    }
    const { results: candidates = [] } = await db.prepare(
        "SELECT m.file_key FROM media_files m LEFT JOIN video_transcodes v ON v.file_key=m.file_key WHERE m.file_key LIKE 'uploads/dt_%' AND m.content_type IN ('video/mp4','video/webm','video/quicktime') AND v.file_key IS NULL ORDER BY m.id LIMIT 3"
    ).all();
    for (const { file_key: key } of candidates) {
        if (!isCatalogVideoKey(key)) continue;
        const claim = await db.prepare("INSERT OR IGNORE INTO video_transcodes(file_key,status) VALUES (?, 'submitting')").bind(key).run();
        if (Number(claim.meta?.changes) !== 1) continue;
        try {
            const source = new URL('/media/' + encodeURIComponent(key), origin).href;
            const data = await requestStream(env, 'copy', { url: source, meta: { name: key }, requireSignedURLs: false });
            await recordResult(db, key, data);
        } catch {
            // A timeout can mean a billable copy succeeded remotely. Do not duplicate it.
            await update(db, key, null, 'review');
        }
    }
    return { enabled: true, checked: processing.length, queued: candidates.length };
}

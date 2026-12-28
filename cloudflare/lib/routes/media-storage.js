/**
 * DT Brand's API Domain Module: Media Library, Uploads, Chunked Storage & Dedupe
 * Owns: /api/upload.php, /api/media/*.php, /api/download_product_media.php
 */

import { jsonResponse, logAudit, readRequestBody, safeParseJsonArray, toBase64Url } from '../utils.js';
import {
    KV_CHUNK_BYTES,
    KV_SINGLE_MAX_BYTES,
    MAX_CHUNKED_KV_BYTES,
    MAX_R2_UPLOAD_BYTES,
    abortChunkedUpload,
    completeChunkedUpload,
    deleteCloudObject,
    getChunkedUploadSession,
    getStorageStatus,
    initChunkedUpload,
    putChunkedUploadPart,
    storeCloudObject,
} from '../storage.js';

export async function handleMediaStorageRoutes(request, url, env, session, path, deps) {
    const { requireAdmin } = deps;
    return handleMediaAndStorage(request, url, env, session, path);

    async function handleMediaAndStorage(request, url, env, session, path) {
        if (path === '/api/download_product_media.php') {
            const pid = Number(url.searchParams.get('id') || 0);
            const sku = String(url.searchParams.get('sku') || '').trim();
            let prod = null;
            if (pid > 0) {
                prod = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(pid).first();
            } else if (sku) {
                prod = await env.DB.prepare('SELECT * FROM products WHERE UPPER(sku) = UPPER(?) LIMIT 1')
                    .bind(sku)
                    .first();
            }
            if (!prod) return jsonResponse({ success: false, message: 'Product not found.' }, 404);

            const st = String(prod.status || 'in_stock').toLowerCase();
            if (!session?.isAdmin && ['draft', 'inactive', 'archived'].includes(st)) {
                return jsonResponse({ success: false, message: 'Product not found.' }, 404);
            }

            // getSessionContext authorizes active customer accounts and exposes them as session.user.
            const activeUser =
                session?.user && String(session.user.status || 'active').toLowerCase() === 'active'
                    ? session.user
                    : null;
            const rawRole = activeUser
                ? String(activeUser.type || activeUser.role || 'customer').toLowerCase()
                : 'guest';
            const custRole = session?.isAdmin
                ? 'admin'
                : rawRole === 'wholesaler'
                  ? 'wholesale'
                  : rawRole === 'retail'
                    ? 'customer'
                    : rawRole;
            const sellingType = String(prod.selling_type || 'single_piece').toLowerCase();
            if (sellingType === 'full_set' && !['admin', 'retailer', 'wholesale', 'wholesaler'].includes(custRole)) {
                return jsonResponse(
                    {
                        success: false,
                        error: 'trade_access_required',
                        message: 'Full Set catalogue media requires an approved B2B Retailer or Wholesale account.',
                    },
                    403
                );
            }

            const resolvedPrice =
                sellingType === 'full_set'
                    ? ['wholesale', 'wholesaler'].includes(custRole)
                        ? Number(
                              prod.full_set_wholesale_sale_price ||
                                  prod.full_set_wholesale_price ||
                                  prod.wholesale_price ||
                                  0
                          )
                        : Number(
                              prod.full_set_retailer_sale_price ||
                                  prod.full_set_retailer_price ||
                                  prod.retail_price ||
                                  0
                          )
                    : ['wholesale', 'wholesaler'].includes(custRole)
                      ? Number(prod.wholesale_price || prod.retail_price || 0)
                      : custRole === 'reseller'
                        ? Number(prod.reseller_price || prod.retail_price || 0)
                        : Number(prod.retail_price || prod.customer_price || 0);

            return jsonResponse({
                success: true,
                product_id: Number(prod.id),
                title: prod.title,
                sku: prod.sku,
                price: resolvedPrice,
                images: safeParseJsonArray(prod.gallery_json, [prod.primary_image]),
            });
        }

        async function ensureMediaDedupeColumns() {
            for (const col of [
                "ALTER TABLE media_files ADD COLUMN content_hash TEXT DEFAULT ''",
                "ALTER TABLE media_files ADD COLUMN visual_hash TEXT DEFAULT ''",
            ]) {
                await env.DB.prepare(col)
                    .run()
                    .catch(() => null);
            }
        }

        async function computeSha256Hex(bytes) {
            const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
            const digest = await crypto.subtle.digest('SHA-256', u8);
            return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
        }

        function mediaUrlVariants(rawUrl) {
            const s = String(rawUrl || '').trim();
            if (!s) return [];
            const set = new Set([s]);
            try {
                const pathPart = /^https?:\/\//i.test(s) ? new URL(s).pathname : s;
                if (pathPart) {
                    set.add(pathPart);
                    set.add(decodeURIComponent(pathPart));
                    if (pathPart.startsWith('/media/')) {
                        const rawKey = decodeURIComponent(pathPart.slice('/media/'.length));
                        set.add(`/media/${encodeURIComponent(rawKey)}`);
                        set.add(`/media/${rawKey}`);
                    }
                }
            } catch {
                /* ignore malformed URL */
            }
            return [...set].filter(Boolean);
        }

        function normMediaLookupKey(rawUrl) {
            const s = String(rawUrl || '').trim();
            if (!s) return '';
            try {
                const pathPart = /^https?:\/\//i.test(s) ? new URL(s).pathname : s;
                return decodeURIComponent(pathPart).split('?')[0].split('#')[0].toLowerCase();
            } catch {
                return s.split('?')[0].split('#')[0].toLowerCase();
            }
        }

        async function collectMediaUsageMap() {
            const counts = {};
            const bump = (raw) => {
                const k = normMediaLookupKey(raw);
                if (!k || !k.includes('/media/')) return;
                counts[k] = (counts[k] || 0) + 1;
            };
            const bumpJsonArr = (rawJson) => {
                if (!rawJson) return;
                try {
                    const arr = JSON.parse(String(rawJson));
                    if (Array.isArray(arr)) arr.forEach(bump);
                } catch {
                    /* ignore invalid JSON */
                }
            };
            const queries = [
                [
                    'SELECT primary_image, gallery_json, videos_json FROM products',
                    (r) => {
                        bump(r.primary_image);
                        bumpJsonArr(r.gallery_json);
                        bumpJsonArr(r.videos_json);
                    },
                ],
                ['SELECT image_url FROM product_media', (r) => bump(r.image_url)],
                ['SELECT swatch_image FROM product_colors', (r) => bump(r.swatch_image)],
                ['SELECT image FROM product_variants', (r) => bump(r.image)],
                [
                    'SELECT image, banner_image FROM categories',
                    (r) => {
                        bump(r.image);
                        bump(r.banner_image);
                    },
                ],
                [
                    'SELECT image, banner_image FROM subcategories',
                    (r) => {
                        bump(r.image);
                        bump(r.banner_image);
                    },
                ],
                ['SELECT logo_url FROM brands', (r) => bump(r.logo_url)],
                [
                    'SELECT image_url, image_mobile_url FROM banners',
                    (r) => {
                        bump(r.image_url);
                        bump(r.image_mobile_url);
                    },
                ],
                ['SELECT image_url FROM curated_collections', (r) => bump(r.image_url)],
                ['SELECT og_image FROM seo_metadata', (r) => bump(r.og_image)],
            ];
            for (const [sql, fn] of queries) {
                const res = await env.DB.prepare(sql)
                    .all()
                    .catch(() => ({ results: [] }));
                for (const row of res.results || []) fn(row);
            }
            return counts;
        }

        async function remapMediaReferencesInDb(oldUrl, keepUrl) {
            const oldVars = mediaUrlVariants(oldUrl);
            if (!oldVars.length || !keepUrl) return 0;
            const oldNorm = normMediaLookupKey(oldUrl);
            const keepNorm = normMediaLookupKey(keepUrl);
            if (!oldNorm || oldNorm === keepNorm) return 0;

            let remapped = 0;
            const scalarTargets = [
                ['products', 'primary_image'],
                ['product_media', 'image_url'],
                ['product_colors', 'swatch_image'],
                ['product_variants', 'image'],
                ['categories', 'image'],
                ['categories', 'banner_image'],
                ['subcategories', 'image'],
                ['subcategories', 'banner_image'],
                ['brands', 'logo_url'],
                ['banners', 'image_url'],
                ['banners', 'image_mobile_url'],
                ['curated_collections', 'image_url'],
                ['seo_metadata', 'og_image'],
            ];
            for (const [tbl, col] of scalarTargets) {
                for (const v of oldVars) {
                    const res = await env.DB.prepare(`UPDATE ${tbl} SET ${col} = ? WHERE ${col} = ?`)
                        .bind(keepUrl, v)
                        .run()
                        .catch(() => null);
                    remapped += Number(res?.meta?.changes || 0);
                }
            }

            // Remap and deduplicate JSON array columns in `products`
            const prodsRes = await env.DB.prepare('SELECT id, gallery_json, videos_json FROM products')
                .all()
                .catch(() => ({ results: [] }));
            for (const p of prodsRes.results || []) {
                for (const col of ['gallery_json', 'videos_json']) {
                    const raw = p[col];
                    if (!raw || typeof raw !== 'string') continue;
                    let arr;
                    try {
                        arr = JSON.parse(raw);
                    } catch {
                        continue;
                    }
                    if (!Array.isArray(arr) || !arr.length) continue;
                    let changed = false;
                    const seen = new Set();
                    const next = [];
                    for (const entry of arr) {
                        let val = entry;
                        if (typeof entry === 'string') {
                            if (normMediaLookupKey(entry) === oldNorm) {
                                val = keepUrl;
                                changed = true;
                            }
                            const nKey = normMediaLookupKey(val) || val;
                            if (!seen.has(nKey)) {
                                seen.add(nKey);
                                next.push(val);
                            } else if (changed) {
                                // Deduplicated after remapping
                            } else {
                                next.push(val);
                            }
                        } else if (entry && typeof entry === 'object' && typeof entry.url === 'string') {
                            if (normMediaLookupKey(entry.url) === oldNorm) {
                                val = { ...entry, url: keepUrl };
                                changed = true;
                            }
                            const nKey = normMediaLookupKey(val.url) || val.url;
                            if (!seen.has(nKey)) {
                                seen.add(nKey);
                                next.push(val);
                            }
                        } else {
                            next.push(entry);
                        }
                    }
                    if (changed) {
                        await env.DB.prepare(`UPDATE products SET ${col} = ? WHERE id = ?`)
                            .bind(JSON.stringify(next), Number(p.id))
                            .run()
                            .catch(() => null);
                        remapped += 1;
                    }
                }
            }
            return remapped;
        }

        if (path === '/api/media/index.php') {
            const deny = requireAdmin(session, 'list cloud media');
            if (deny) return deny;
            await ensureMediaDedupeColumns();
            const rows = await env.DB.prepare('SELECT * FROM media_files ORDER BY id DESC LIMIT 500').all();
            const usageMap = await collectMediaUsageMap();
            const files = (rows.results || []).map((f) => ({
                ...f,
                usage_count: Number(usageMap[normMediaLookupKey(f.public_url)] || 0),
            }));
            return jsonResponse({ success: true, services: getStorageStatus(env), usage_map: usageMap, files });
        }

        if (path === '/api/media/dedupe.php') {
            const deny = requireAdmin(session, 'dedupe cloud media');
            if (deny) return deny;
            if (request.method !== 'POST') return jsonResponse({ success: false, message: 'Method Not Allowed' }, 405);
            await ensureMediaDedupeColumns();
            const body = await readRequestBody(request);
            const act = String(body.action || 'dedupe')
                .trim()
                .toLowerCase();

            if (act === 'save_hashes') {
                const updates = Array.isArray(body.updates) ? body.updates : [];
                let saved = 0;
                for (const u of updates.slice(0, 200)) {
                    const fk = String(u?.file_key || '').trim();
                    if (!fk) continue;
                    const ch = String(u?.content_hash || '')
                        .trim()
                        .slice(0, 128);
                    const vh = String(u?.visual_hash || '')
                        .trim()
                        .slice(0, 256);
                    if (!ch && !vh) continue;
                    if (ch && vh) {
                        await env.DB.prepare(
                            'UPDATE media_files SET content_hash = ?, visual_hash = ? WHERE file_key = ?'
                        )
                            .bind(ch, vh, fk)
                            .run()
                            .catch(() => null);
                    } else if (ch) {
                        await env.DB.prepare('UPDATE media_files SET content_hash = ? WHERE file_key = ?')
                            .bind(ch, fk)
                            .run()
                            .catch(() => null);
                    } else {
                        await env.DB.prepare('UPDATE media_files SET visual_hash = ? WHERE file_key = ?')
                            .bind(vh, fk)
                            .run()
                            .catch(() => null);
                    }
                    saved += 1;
                }
                return jsonResponse({ success: true, saved });
            }

            const groups = Array.isArray(body.groups) ? body.groups : [];
            const remapRefs = body.remap_refs !== false;
            if (!groups.length) {
                return jsonResponse({
                    success: true,
                    deleted_count: 0,
                    reclaimed_bytes: 0,
                    remapped_refs: 0,
                    deleted_keys: [],
                    skipped_keys: [],
                    message: 'No duplicate groups provided.',
                });
            }

            let deletedCount = 0;
            let reclaimedBytes = 0;
            let remappedRefs = 0;
            const deletedKeys = [];
            const skippedKeys = [];

            for (const grp of groups.slice(0, 200)) {
                const keepKey = String(grp?.keep_key || '').trim();
                const delKeys = Array.isArray(grp?.delete_keys) ? grp.delete_keys : [];
                if (!keepKey || !delKeys.length) continue;
                const keepRow = await env.DB.prepare('SELECT * FROM media_files WHERE file_key = ? LIMIT 1')
                    .bind(keepKey)
                    .first()
                    .catch(() => null);
                if (!keepRow) {
                    skippedKeys.push(...delKeys.map((k) => String(k || '').trim()).filter(Boolean));
                    continue;
                }
                for (const rawDel of delKeys) {
                    const delKey = String(rawDel || '').trim();
                    if (!delKey || delKey === keepKey) continue;
                    const dupRow = await env.DB.prepare('SELECT * FROM media_files WHERE file_key = ? LIMIT 1')
                        .bind(delKey)
                        .first()
                        .catch(() => null);
                    if (!dupRow) {
                        skippedKeys.push(delKey);
                        continue;
                    }
                    if (
                        remapRefs &&
                        dupRow.public_url &&
                        keepRow.public_url &&
                        dupRow.public_url !== keepRow.public_url
                    ) {
                        remappedRefs += await remapMediaReferencesInDb(dupRow.public_url, keepRow.public_url);
                    }
                    await deleteCloudObject(env, delKey);
                    deletedCount += 1;
                    reclaimedBytes += Math.max(0, Number(dupRow.size_bytes || 0));
                    deletedKeys.push(delKey);
                }
            }

            if (deletedCount > 0) {
                await logAudit(
                    env,
                    session.admin?.email || 'admin',
                    'media_auto_dedupe',
                    'media',
                    `dedupe:${deletedCount}`,
                    `Removed ${deletedCount} duplicate media file(s), reclaimed ${reclaimedBytes} bytes, remapped ${remappedRefs} live ref(s).`,
                    request
                );
            }
            return jsonResponse({
                success: true,
                deleted_count: deletedCount,
                reclaimed_bytes: reclaimedBytes,
                remapped_refs: remappedRefs,
                deleted_keys: deletedKeys,
                skipped_keys: skippedKeys,
                message:
                    deletedCount > 0
                        ? `Removed ${deletedCount} duplicate file(s) and remapped ${remappedRefs} live reference(s).`
                        : 'No duplicates needed removal.',
            });
        }

        if (path === '/api/media/delete.php') {
            const deny = requireAdmin(session, 'delete cloud media');
            if (deny) return deny;
            const body = await readRequestBody(request);
            const batchKeys = Array.isArray(body.file_keys)
                ? body.file_keys
                : Array.isArray(body.keys)
                  ? body.keys
                  : String(body.file_keys || '')
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean);
            const isBatch =
                String(body.action || '')
                    .trim()
                    .toLowerCase() === 'bulk_delete' || batchKeys.length > 0;
            if (isBatch) {
                const uniqueKeys = Array.from(
                    new Set(batchKeys.map((k) => String(k || '').trim()).filter(Boolean))
                ).slice(0, 200);
                if (!uniqueKeys.length) {
                    return jsonResponse({ success: false, message: 'No media files selected.' }, 400);
                }
                const deletedKeys = [];
                for (const fk of uniqueKeys) {
                    let resolvedKey = fk;
                    const match = await env.DB.prepare(
                        'SELECT file_key FROM media_files WHERE file_key = ? OR filename = ? OR public_url LIKE ? LIMIT 1'
                    )
                        .bind(fk, fk, `%${fk}`)
                        .first()
                        .catch(() => null);
                    if (match && match.file_key) resolvedKey = String(match.file_key);
                    await deleteCloudObject(env, resolvedKey).catch(() => null);
                    deletedKeys.push(fk);
                }
                await logAudit(
                    env,
                    session.admin.email,
                    'media_bulk_delete',
                    'media',
                    deletedKeys.slice(0, 20).join(','),
                    `Bulk deleted ${deletedKeys.length} media file(s)`,
                    request
                );
                return jsonResponse({
                    success: true,
                    deleted_count: deletedKeys.length,
                    deleted_keys: deletedKeys,
                    message: `Deleted ${deletedKeys.length} media file(s) permanently.`,
                });
            }
            let fileKey = String(body.file_key || url.searchParams.get('file_key') || '').trim();
            const fileName = String(body.filename || body.file || url.searchParams.get('filename') || '').trim();
            if (!fileKey && fileName) {
                const match = await env.DB.prepare(
                    'SELECT file_key FROM media_files WHERE file_key = ? OR filename = ? OR public_url LIKE ? LIMIT 1'
                )
                    .bind(fileName, fileName, `%${fileName}`)
                    .first()
                    .catch(() => null);
                fileKey = String(match?.file_key || fileName);
            }
            if (!fileKey) return jsonResponse({ success: false, message: 'file_key required.' }, 400);
            await deleteCloudObject(env, fileKey);
            await logAudit(
                env,
                session.admin.email,
                'media_delete',
                'media',
                fileKey,
                `Deleted media ${fileKey}`,
                request
            );
            return jsonResponse({ success: true, deleted: fileKey, message: 'Media file deleted from cloud storage.' });
        }

        if (path === '/api/media/optimize.php') {
            const deny = requireAdmin(session, 'optimize cloud media');
            if (deny) return deny;
            if (request.method !== 'POST') return jsonResponse({ success: false, message: 'Method Not Allowed' }, 405);

            const ct = (request.headers.get('content-type') || '').toLowerCase();
            if (!ct.includes('multipart/form-data')) {
                return jsonResponse(
                    { success: false, message: 'multipart/form-data with file and file_key required.' },
                    400
                );
            }
            const fd = await request.formData();
            const file = fd.get('file') || fd.get('media');
            let fileKey = String(fd.get('file_key') || '').trim();
            const pubUrl = String(fd.get('url') || '').trim();
            if (!file || typeof file === 'string') {
                return jsonResponse({ success: false, message: 'Optimized file binary is required.' }, 400);
            }
            let existing = null;
            if (fileKey) {
                existing = await env.DB.prepare('SELECT * FROM media_files WHERE file_key = ? LIMIT 1')
                    .bind(fileKey)
                    .first()
                    .catch(() => null);
            }
            if (!existing && pubUrl) {
                existing = await env.DB.prepare('SELECT * FROM media_files WHERE public_url = ? LIMIT 1')
                    .bind(pubUrl)
                    .first()
                    .catch(() => null);
            }
            if (!existing) {
                return jsonResponse({ success: false, message: 'Media file not found in library.' }, 404);
            }
            fileKey = String(existing.file_key);
            const oldSize = Math.max(0, Number(existing.size_bytes || 0));
            const cleanMime = String(file.type || existing.content_type || 'application/octet-stream')
                .split(';')[0]
                .trim()
                .toLowerCase();
            if (!/^(image\/(jpeg|jpg|png|webp|avif)|video\/(mp4|webm|quicktime))$/.test(cleanMime)) {
                return jsonResponse({ success: false, message: `Unsupported optimized MIME type: ${cleanMime}` }, 400);
            }
            const bytes = new Uint8Array(await file.arrayBuffer());
            const newSize = bytes.byteLength;
            if (newSize <= 0) {
                return jsonResponse({ success: false, message: 'Empty optimized file rejected.' }, 400);
            }
            // Strict non-destructive guard: never replace if not strictly smaller
            if (oldSize > 0 && newSize >= oldSize) {
                return jsonResponse({
                    success: true,
                    skipped: true,
                    reason: 'already_optimal',
                    file_key: fileKey,
                    public_url: existing.public_url,
                    old_size: oldSize,
                    new_size: oldSize,
                    saved_bytes: 0,
                    saved_pct: 0,
                    content_type: existing.content_type,
                    message: 'Existing file is already smaller or equal.',
                });
            }
            const stored = await storeCloudObject(env, {
                fileKey,
                filename: existing.filename || file.name || fileKey,
                bytes,
                contentType: cleanMime,
                uploadedBy: session.admin?.email || existing.uploaded_by || 'admin',
            });
            // Clean stale KV chunk manifest when a previously chunked object shrinks into a single KV blob
            if (
                env.KV &&
                String(existing.storage_backend || '') === 'cloudflare_kv_chunked' &&
                stored.storage_backend === 'cloudflare_kv'
            ) {
                try {
                    const rawMan = await env.KV.get(`manifest:${fileKey}`);
                    if (rawMan) {
                        const man = JSON.parse(rawMan);
                        const total = Number(man?.totalChunks || 0);
                        for (let ci = 0; ci < total; ci++) {
                            await env.KV.delete(`chunk:${fileKey}:${ci}`).catch(() => null);
                        }
                        await env.KV.delete(`manifest:${fileKey}`).catch(() => null);
                    }
                } catch {}
            }
            const savedBytes = oldSize > 0 ? Math.max(0, oldSize - newSize) : 0;
            const savedPct = oldSize > 0 ? Math.max(1, Math.round((savedBytes / oldSize) * 100)) : 0;
            await ensureMediaDedupeColumns();
            const optHash = await computeSha256Hex(bytes).catch(() => '');
            if (optHash) {
                await env.DB.prepare('UPDATE media_files SET content_hash = ? WHERE file_key = ?')
                    .bind(optHash, fileKey)
                    .run()
                    .catch(() => null);
            }
            await logAudit(
                env,
                session.admin?.email || 'admin',
                'media_deep_optimize',
                'media',
                fileKey,
                `Pass-2 optimized ${existing.filename}: ${oldSize} -> ${newSize} bytes (-${savedPct}%)`,
                request
            );
            return jsonResponse({
                success: true,
                skipped: false,
                file_key: fileKey,
                public_url: stored.url || existing.public_url,
                old_size: oldSize,
                new_size: newSize,
                saved_bytes: savedBytes,
                saved_pct: savedPct,
                content_type: cleanMime,
                storage_backend: stored.storage_backend,
                message: `Deep optimized (-${savedPct}%)`,
            });
        }

        if (path === '/api/upload.php') {
            const deny = requireAdmin(session, 'upload cloud media');
            if (deny) return deny;
            if (request.method !== 'POST') return jsonResponse({ success: false, message: 'Method Not Allowed' }, 405);

            const allowedMimeExts = {
                'image/jpeg': 'jpg',
                'image/jpg': 'jpg',
                'image/png': 'png',
                'image/webp': 'webp',
                'image/gif': 'gif',
                'image/avif': 'avif',
                'application/pdf': 'pdf',
                'video/mp4': 'mp4',
                'video/webm': 'webm',
                'video/quicktime': 'mov',
                'application/json': 'json',
            };
            const blockedExts = new Set([
                'php',
                'phtml',
                'phar',
                'js',
                'mjs',
                'html',
                'htm',
                'exe',
                'sh',
                'bat',
                'cmd',
                'py',
                'pl',
                'cgi',
                'asp',
                'aspx',
            ]);
            const extToMime = {
                jpg: 'image/jpeg',
                jpeg: 'image/jpeg',
                png: 'image/png',
                webp: 'image/webp',
                gif: 'image/gif',
                avif: 'image/avif',
                pdf: 'application/pdf',
                mp4: 'video/mp4',
                m4v: 'video/mp4',
                webm: 'video/webm',
                mov: 'video/quicktime',
                json: 'application/json',
            };
            const validateUploadMeta = (rawName, rawMime) => {
                const safeName = String(rawName || 'upload.bin').trim();
                const rawExt = safeName.includes('.')
                    ? safeName
                          .split('.')
                          .pop()
                          .toLowerCase()
                          .replace(/[^a-z0-9]/gi, '')
                    : '';
                if (rawExt && blockedExts.has(rawExt)) {
                    return { error: `Disallowed file extension: .${rawExt}` };
                }
                let cleanMime = String(rawMime || '')
                    .split(';')[0]
                    .trim()
                    .toLowerCase();
                if ((!cleanMime || cleanMime === 'application/octet-stream') && rawExt && extToMime[rawExt]) {
                    cleanMime = extToMime[rawExt];
                }
                if (!allowedMimeExts[cleanMime]) {
                    return { error: `Unsupported MIME type: ${rawMime || 'unknown'}` };
                }
                return { cleanMime, ext: allowedMimeExts[cleanMime], filename: safeName };
            };
            const resolveMaxBytes = () => {
                const envCapMb = Number(env.MAX_UPLOAD_MB || 0);
                if (envCapMb > 0) return envCapMb * 1048576;
                if (env.MEDIA_BUCKET) return MAX_R2_UPLOAD_BYTES;
                if (env.KV) return MAX_CHUNKED_KV_BYTES;
                return KV_SINGLE_MAX_BYTES;
            };

            const action = String(url.searchParams.get('action') || '')
                .trim()
                .toLowerCase();

            // ── Chunked / Resumable Upload API (for large Reels & HD videos up to 200 MB on KV / 500 MB on R2) ──
            if (action === 'init') {
                const body = await readRequestBody(request);
                const metaCheck = validateUploadMeta(body.filename, body.content_type || body.mime_type);
                if (metaCheck.error) return jsonResponse({ success: false, message: metaCheck.error }, 400);

                const totalSize = Number(body.total_size || body.size_bytes || 0);
                if (!Number.isFinite(totalSize) || totalSize <= 0) {
                    return jsonResponse({ success: false, message: 'Valid total_size (bytes) is required.' }, 400);
                }
                const maxBytes = resolveMaxBytes();
                if (totalSize > maxBytes) {
                    return jsonResponse(
                        {
                            success: false,
                            code: 'PAYLOAD_TOO_LARGE',
                            message: `File exceeds the maximum ${Math.round(maxBytes / 1048576)}MB cloud upload limit.`,
                        },
                        413
                    );
                }

                const requestedChunk = Number(body.chunk_size || KV_CHUNK_BYTES);
                const chunkSize = Math.max(512 * 1024, Math.min(KV_CHUNK_BYTES, requestedChunk || KV_CHUNK_BYTES));
                const totalChunks = Math.ceil(totalSize / chunkSize);
                if (totalChunks > 120) {
                    return jsonResponse({ success: false, message: 'Too many chunks requested for this file.' }, 400);
                }

                await ensureMediaDedupeColumns();
                const initHash = String(body.content_hash || '')
                    .trim()
                    .toLowerCase()
                    .slice(0, 128);
                const skipDedupe = url.searchParams.get('skip_dedupe') === '1' || body.skip_dedupe === true;
                if (initHash && /^[a-f0-9]{64}$/.test(initHash) && !skipDedupe) {
                    const existingChunkDup = await env.DB.prepare(
                        'SELECT * FROM media_files WHERE content_hash = ? ORDER BY id ASC LIMIT 1'
                    )
                        .bind(initHash)
                        .first()
                        .catch(() => null);
                    if (existingChunkDup && existingChunkDup.public_url) {
                        return jsonResponse(
                            {
                                success: true,
                                duplicate: true,
                                deduplicated: true,
                                file_key: existingChunkDup.file_key,
                                filename: existingChunkDup.filename,
                                url: existingChunkDup.public_url,
                                public_url: existingChunkDup.public_url,
                                size: Number(existingChunkDup.size_bytes || totalSize),
                                size_bytes: Number(existingChunkDup.size_bytes || totalSize),
                                content_type: existingChunkDup.content_type || metaCheck.cleanMime,
                                storage_backend: existingChunkDup.storage_backend || 'cloudflare_kv_chunked',
                                content_hash: initHash,
                                message:
                                    'Duplicate video/file detected before upload — reused existing copy (0 B uploaded).',
                            },
                            200
                        );
                    }
                }

                const rand = new Uint8Array(4);
                crypto.getRandomValues(rand);
                const fileKey = `uploads/dt_${Date.now()}_${toBase64Url(rand)}.${metaCheck.ext}`;
                const upSess = await initChunkedUpload(env, {
                    fileKey,
                    filename: metaCheck.filename,
                    contentType: metaCheck.cleanMime,
                    totalSize,
                    totalChunks,
                    chunkSize,
                    uploadedBy: session.admin?.email || 'admin',
                });
                return jsonResponse({
                    success: true,
                    upload_id: upSess.uploadId,
                    file_key: upSess.fileKey,
                    backend: upSess.backend,
                    chunk_size: upSess.chunkSize,
                    total_chunks: upSess.totalChunks,
                    max_upload_mb: Math.round(maxBytes / 1048576),
                });
            }

            if (action === 'chunk') {
                const uploadId = String(
                    url.searchParams.get('upload_id') || request.headers.get('x-upload-id') || ''
                ).trim();
                const chunkIdxRaw = url.searchParams.get('chunk_index') ?? request.headers.get('x-chunk-index');
                const upSess = await getChunkedUploadSession(env, uploadId);
                if (!upSess) {
                    return jsonResponse(
                        { success: false, code: 'UPLOAD_EXPIRED', message: 'Upload session not found or expired.' },
                        404
                    );
                }
                if (upSess.uploadedBy && session.admin?.email && upSess.uploadedBy !== session.admin.email) {
                    return jsonResponse({ success: false, message: 'Forbidden upload session owner mismatch.' }, 403);
                }
                const ctLower = (request.headers.get('content-type') || '').toLowerCase();
                let chunkBytes = null;
                if (ctLower.includes('multipart/form-data')) {
                    const fd = await request.formData();
                    const part = fd.get('chunk') || fd.get('file');
                    if (!part || typeof part === 'string') {
                        return jsonResponse({ success: false, message: 'Missing chunk binary.' }, 400);
                    }
                    chunkBytes = new Uint8Array(await part.arrayBuffer());
                } else {
                    chunkBytes = new Uint8Array(await request.arrayBuffer());
                }
                try {
                    const res = await putChunkedUploadPart(env, upSess, Number(chunkIdxRaw), chunkBytes);
                    return jsonResponse({ success: true, upload_id: uploadId, ...res });
                } catch (err) {
                    return jsonResponse(
                        { success: false, message: err instanceof Error ? err.message : 'Chunk write failed.' },
                        400
                    );
                }
            }

            if (action === 'complete') {
                const body = await readRequestBody(request);
                const uploadId = String(body.upload_id || url.searchParams.get('upload_id') || '').trim();
                const upSess = await getChunkedUploadSession(env, uploadId);
                if (!upSess) {
                    return jsonResponse(
                        { success: false, code: 'UPLOAD_EXPIRED', message: 'Upload session not found or expired.' },
                        404
                    );
                }
                if (upSess.uploadedBy && session.admin?.email && upSess.uploadedBy !== session.admin.email) {
                    return jsonResponse({ success: false, message: 'Forbidden upload session owner mismatch.' }, 403);
                }
                try {
                    const stored = await completeChunkedUpload(env, upSess);
                    const compHash = String(body.content_hash || '')
                        .trim()
                        .toLowerCase()
                        .slice(0, 128);
                    if (compHash && /^[a-f0-9]{64}$/.test(compHash)) {
                        await ensureMediaDedupeColumns();
                        await env.DB.prepare('UPDATE media_files SET content_hash = ? WHERE file_key = ?')
                            .bind(compHash, stored.file_key)
                            .run()
                            .catch(() => null);
                    }
                    await logAudit(
                        env,
                        session.admin.email,
                        'media_upload',
                        'media',
                        stored.file_key,
                        `Uploaded ${stored.filename} (${stored.storage_backend}, ${stored.total_chunks} chunks)`,
                        request
                    );
                    return jsonResponse(
                        { success: true, public_url: stored.url, content_hash: compHash, ...stored },
                        201
                    );
                } catch (err) {
                    return jsonResponse(
                        { success: false, message: err instanceof Error ? err.message : 'Upload finalization failed.' },
                        409
                    );
                }
            }

            if (action === 'abort') {
                const body = await readRequestBody(request);
                const uploadId = String(body.upload_id || url.searchParams.get('upload_id') || '').trim();
                const upSess = await getChunkedUploadSession(env, uploadId);
                if (upSess) {
                    if (upSess.uploadedBy && session.admin?.email && upSess.uploadedBy !== session.admin.email) {
                        return jsonResponse(
                            { success: false, message: 'Forbidden upload session owner mismatch.' },
                            403
                        );
                    }
                    await abortChunkedUpload(env, upSess);
                }
                return jsonResponse({ success: true, aborted: true });
            }

            // ── Fast Single-Shot Upload (Images & small clips; auto-chunks in KV if > 20 MB) ──
            const ct = (request.headers.get('content-type') || '').toLowerCase();
            let filename = 'upload.bin';
            let contentType = 'application/octet-stream';
            let bytes = null;

            if (ct.includes('multipart/form-data')) {
                const fd = await request.formData();
                const file = fd.get('file') || fd.get('image') || fd.get('media');
                if (!file || typeof file === 'string') {
                    return jsonResponse({ success: false, message: 'No file uploaded.' }, 400);
                }
                filename = file.name || 'upload.png';
                contentType = file.type || 'application/octet-stream';
                bytes = new Uint8Array(await file.arrayBuffer());
            } else {
                const body = await readRequestBody(request);
                if (!body.base64)
                    return jsonResponse({ success: false, message: 'Provide multipart file or base64 payload.' }, 400);
                filename = String(body.filename || 'upload.png');
                contentType = String(body.content_type || 'image/png');
                const bin = atob(String(body.base64).replace(/^data:[^;]+;base64,/, ''));
                bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            }

            const metaCheck = validateUploadMeta(filename, contentType);
            if (metaCheck.error) {
                return jsonResponse({ success: false, message: metaCheck.error }, 400);
            }
            const maxBytes = resolveMaxBytes();
            if (bytes.byteLength > maxBytes) {
                return jsonResponse(
                    {
                        success: false,
                        code: 'PAYLOAD_TOO_LARGE',
                        message: `File exceeds the maximum ${Math.round(maxBytes / 1048576)}MB cloud upload limit.`,
                    },
                    413
                );
            }
            await ensureMediaDedupeColumns();
            const contentHash = await computeSha256Hex(bytes).catch(() => '');
            const skipDedupe = url.searchParams.get('skip_dedupe') === '1';
            if (contentHash && !skipDedupe) {
                const existingDup = await env.DB.prepare(
                    'SELECT * FROM media_files WHERE content_hash = ? ORDER BY id ASC LIMIT 1'
                )
                    .bind(contentHash)
                    .first()
                    .catch(() => null);
                if (existingDup && existingDup.public_url) {
                    return jsonResponse(
                        {
                            success: true,
                            duplicate: true,
                            deduplicated: true,
                            file_key: existingDup.file_key,
                            filename: existingDup.filename,
                            url: existingDup.public_url,
                            public_url: existingDup.public_url,
                            size: Number(existingDup.size_bytes || bytes.byteLength),
                            size_bytes: Number(existingDup.size_bytes || bytes.byteLength),
                            content_type: existingDup.content_type || metaCheck.cleanMime,
                            storage_backend: existingDup.storage_backend || 'cloudflare_kv',
                            content_hash: contentHash,
                            message: 'Duplicate detected — reused existing gallery file (0 B added).',
                        },
                        200
                    );
                }
            }
            const rand = new Uint8Array(4);
            crypto.getRandomValues(rand);
            const fileKey = `uploads/dt_${Date.now()}_${toBase64Url(rand)}.${metaCheck.ext}`;
            const stored = await storeCloudObject(env, {
                fileKey,
                filename: metaCheck.filename,
                bytes,
                contentType: metaCheck.cleanMime,
                uploadedBy: session.admin?.email || 'admin',
            });
            if (contentHash) {
                await env.DB.prepare('UPDATE media_files SET content_hash = ? WHERE file_key = ?')
                    .bind(contentHash, fileKey)
                    .run()
                    .catch(() => null);
            }
            await logAudit(
                env,
                session.admin.email,
                'media_upload',
                'media',
                fileKey,
                `Uploaded ${metaCheck.filename} (${stored.storage_backend})`,
                request
            );
            return jsonResponse({ success: true, public_url: stored.url, content_hash: contentHash, ...stored }, 201);
        }

        return jsonResponse({ success: false, message: 'Unsupported media route.' }, 404);
    }
}

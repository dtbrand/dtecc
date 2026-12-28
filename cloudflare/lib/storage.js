/**
 * Cloudflare Cloud Storage (R2 + KV + D1 metadata) and Transactional Email Service.
 */

import { getBrandIdentity, toBase64Url } from './utils.js';

export const KV_SINGLE_MAX_BYTES = 20 * 1024 * 1024; // Keep single KV values safely under 25 MiB hard cap
export const KV_CHUNK_BYTES = 6 * 1024 * 1024; // 6 MiB chunks: fast parallel upload, low Worker RAM, instant Range seeks
export const MAX_CHUNKED_KV_BYTES = 200 * 1024 * 1024; // 200 MB per video/asset via chunked KV
export const MAX_R2_UPLOAD_BYTES = 500 * 1024 * 1024; // 500 MB per video/asset via R2

const UPLOAD_SESSION_TTL_SEC = 3600; // 1 hour resumable upload session window

export function getStorageStatus(env) {
    const hasR2 = Boolean(env.MEDIA_BUCKET);
    const hasKv = Boolean(env.KV);
    return {
        d1: Boolean(env.DB),
        kv: hasKv,
        chunked_kv: hasKv,
        r2: hasR2,
        video_streaming: 'range_206',
        chunk_size_bytes: KV_CHUNK_BYTES,
        max_upload_mb: hasR2 ? 500 : hasKv ? 200 : 20,
        email_binding: Boolean(env.EMAIL),
        email_api: Boolean(env.RESEND_API_KEY),
        email_from_configured: Boolean(String(env.EMAIL_FROM || '').trim()),
        sms_msg91: Boolean(String(env.MSG91_AUTH_KEY || '').trim()),
        sms_fast2sms: Boolean(String(env.FAST2SMS_API_KEY || '').trim()),
        sms_sender_id: String(env.MSG91_SENDER_ID || env.FAST2SMS_SENDER_ID || 'DTBRND').trim(),
        google_signin: Boolean(String(env.GOOGLE_CLIENT_ID || '').trim()),
        firebase_phone_auth: Boolean(String(env.FIREBASE_WEB_API_KEY || '').trim()),
    };
}

function manifestKeyFor(fileKey) {
    return `blob:${fileKey}:manifest`;
}
function chunkKeyFor(fileKey, index) {
    return `blob:${fileKey}:chunk:${index}`;
}
function uploadSessionKeyFor(uploadId) {
    return `upload_sess:${uploadId}`;
}

async function upsertMediaFileRow(env, { fileKey, filename, contentType, sizeBytes, backend, uploadedBy }) {
    const publicUrl = `/media/${encodeURIComponent(fileKey)}`;
    const saveResult = await env.DB.prepare(
        `INSERT INTO media_files (file_key, filename, content_type, size_bytes, storage_backend, public_url, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(file_key) DO UPDATE SET
           filename = excluded.filename,
           content_type = excluded.content_type,
           size_bytes = excluded.size_bytes,
           storage_backend = excluded.storage_backend`
    )
        .bind(fileKey, filename, contentType, sizeBytes, backend, publicUrl, uploadedBy)
        .run();
    if (saveResult && saveResult.success === false) throw new Error('Media metadata could not be saved.');
    return publicUrl;
}

/**
 * Parse single HTTP byte range header (e.g. "bytes=0-1048575", "bytes=1000-", "bytes=-500").
 */
export function parseByteRange(rangeHeader, totalSize) {
    const raw = String(rangeHeader || '').trim();
    if (!raw || !raw.toLowerCase().startsWith('bytes=') || totalSize <= 0) return null;
    const spec = raw.slice(6).split(',')[0].trim();
    const m = /^(\d*)-(\d*)$/.exec(spec);
    if (!m) return { invalid: true };
    const [, startStr, endStr] = m;
    if (startStr === '' && endStr === '') return { invalid: true };
    let start = 0;
    let end = totalSize - 1;
    if (startStr === '') {
        const suffix = Number(endStr);
        if (!Number.isFinite(suffix) || suffix <= 0) return { invalid: true };
        start = Math.max(0, totalSize - suffix);
        end = totalSize - 1;
    } else {
        start = Number(startStr);
        if (!Number.isFinite(start) || start < 0 || start >= totalSize) return { invalid: true };
        if (endStr !== '') {
            end = Number(endStr);
            if (!Number.isFinite(end) || end < start) return { invalid: true };
            if (end >= totalSize) end = totalSize - 1;
        }
    }
    return { start, end, length: end - start + 1, invalid: false };
}

/**
 * Store a binary/text object in Cloudflare R2 (when enabled & bound) and/or Cloudflare KV
 * (automatically chunking values > 20 MB so large Reels & videos never hit the 25 MiB KV limit),
 * and register searchable metadata in D1 `media_files`.
 */
export async function storeCloudObject(env, { fileKey, filename, bytes, contentType, uploadedBy = 'admin' }) {
    if (!env.DB || (!env.MEDIA_BUCKET && !env.KV)) {
        throw new Error('Media storage and database bindings are required.');
    }
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const sizeBytes = u8.byteLength;
    let backend; // Never report metadata-only storage as a successful media upload.
    let chunked = false;
    let totalChunks = 1;

    if (env.MEDIA_BUCKET) {
        await env.MEDIA_BUCKET.put(fileKey, u8, {
            httpMetadata: { contentType },
            customMetadata: { filename, uploadedBy },
        });
        backend = 'cloudflare_r2';
    } else if (env.KV) {
        if (sizeBytes <= KV_SINGLE_MAX_BYTES) {
            await env.KV.put(`blob:${fileKey}`, u8, {
                metadata: { contentType, filename, sizeBytes },
            });
            backend = 'cloudflare_kv';
        } else {
            // Auto-slice large binaries into 6 MiB KV chunks + manifest
            const chunkSizes = [];
            totalChunks = Math.ceil(sizeBytes / KV_CHUNK_BYTES);
            for (let i = 0; i < totalChunks; i++) {
                const start = i * KV_CHUNK_BYTES;
                const end = Math.min(sizeBytes, start + KV_CHUNK_BYTES);
                const slice = u8.subarray(start, end);
                await env.KV.put(chunkKeyFor(fileKey, i), slice, {
                    metadata: { chunkIndex: i, sizeBytes: slice.byteLength },
                });
                chunkSizes.push(slice.byteLength);
            }
            const manifest = {
                chunked: true,
                version: 1,
                chunkSize: KV_CHUNK_BYTES,
                chunkSizes,
                totalChunks,
                totalSize: sizeBytes,
                contentType,
                filename,
                uploadedBy,
                createdAt: new Date().toISOString(),
            };
            await env.KV.put(manifestKeyFor(fileKey), JSON.stringify(manifest), {
                metadata: { contentType, filename, sizeBytes, chunked: true, totalChunks },
            });
            backend = 'cloudflare_kv_chunked';
            chunked = true;
        }
    }

    const publicUrl = await upsertMediaFileRow(env, {
        fileKey,
        filename,
        contentType,
        sizeBytes,
        backend,
        uploadedBy,
    });

    return {
        file_key: fileKey,
        filename,
        content_type: contentType,
        size_bytes: sizeBytes,
        storage_backend: backend,
        chunked,
        total_chunks: totalChunks,
        url: publicUrl,
    };
}

/**
 * Initialize a parallel/resumable chunked upload session (R2 Multipart or Chunked KV).
 */
export async function initChunkedUpload(
    env,
    { fileKey, filename, contentType, totalSize, totalChunks, chunkSize, uploadedBy = 'admin' }
) {
    // Session and part markers depend on KV, including when R2 holds the bytes.
    if (!env.DB || !env.KV) throw new Error('Chunk upload requires database and KV session bindings.');
    const size = Number(totalSize);
    const partSize = Number(chunkSize);
    const partCount = Number(totalChunks);
    if (
        !Number.isSafeInteger(size) ||
        size <= 0 ||
        !Number.isSafeInteger(partSize) ||
        partSize <= 0 ||
        partSize > KV_CHUNK_BYTES ||
        !Number.isSafeInteger(partCount) ||
        partCount !== Math.ceil(size / partSize)
    ) {
        throw new Error('Invalid declared chunk layout.');
    }
    const rand = new Uint8Array(8);
    crypto.getRandomValues(rand);
    const uploadId = `up_${Date.now()}_${toBase64Url(rand)}`;
    let backend = 'cloudflare_kv_chunked';
    let r2UploadId = null;

    if (env.MEDIA_BUCKET && typeof env.MEDIA_BUCKET.createMultipartUpload === 'function') {
        if (partCount > 1 && partSize < 5 * 1024 * 1024) throw new Error('R2 multipart chunks must be at least 5 MiB.');
        const mpu = await env.MEDIA_BUCKET.createMultipartUpload(fileKey, {
            httpMetadata: { contentType },
            customMetadata: { filename, uploadedBy },
        });
        r2UploadId = mpu.uploadId;
        backend = 'cloudflare_r2';
    } else if (!env.KV) {
        throw new Error('No cloud object storage binding (R2 or KV) is available.');
    }

    const session = {
        uploadId,
        fileKey,
        filename,
        contentType,
        totalSize: Number(totalSize || 0),
        totalChunks: Number(totalChunks || 1),
        chunkSize: Number(chunkSize || KV_CHUNK_BYTES),
        backend,
        r2UploadId,
        uploadedBy,
        parts: {}, // chunkIndex -> { size, etag? }
        createdAt: new Date().toISOString(),
    };

    if (env.KV) {
        await env.KV.put(uploadSessionKeyFor(uploadId), JSON.stringify(session), {
            expirationTtl: UPLOAD_SESSION_TTL_SEC,
        });
    }
    return session;
}

export async function getChunkedUploadSession(env, uploadId) {
    if (!env.KV || !uploadId) return null;
    const raw = await env.KV.get(uploadSessionKeyFor(uploadId));
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function expectedPartBytes(session, index) {
    const start = index * Number(session.chunkSize);
    return Math.min(Number(session.chunkSize), Number(session.totalSize) - start);
}

export async function putChunkedUploadPart(env, session, chunkIndex, bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const idx = Number(chunkIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= Number(session.totalChunks || 1000)) {
        throw new Error(`Invalid chunk index: ${chunkIndex}`);
    }
    if (u8.byteLength === 0) {
        throw new Error('Chunk payload cannot be empty.');
    }
    if (u8.byteLength > KV_SINGLE_MAX_BYTES) {
        throw new Error('Chunk exceeds maximum 20 MB per-chunk cap.');
    }

    if (u8.byteLength !== expectedPartBytes(session, idx)) {
        throw new Error('Chunk payload does not match the declared byte count.');
    }
    if (!env.KV || (session.backend === 'cloudflare_r2' && (!env.MEDIA_BUCKET || !session.r2UploadId))) {
        throw new Error('Upload storage binding is unavailable.');
    }
    let partMeta = { size: u8.byteLength };
    if (session.backend === 'cloudflare_r2' && env.MEDIA_BUCKET && session.r2UploadId) {
        const mpu = env.MEDIA_BUCKET.resumeMultipartUpload(session.fileKey, session.r2UploadId);
        const uploaded = await mpu.uploadPart(idx + 1, u8);
        partMeta.etag = uploaded.etag;
        partMeta.partNumber = idx + 1;
    } else if (env.KV) {
        await env.KV.put(chunkKeyFor(session.fileKey, idx), u8, {
            metadata: { uploadId: session.uploadId, chunkIndex: idx, sizeBytes: u8.byteLength },
            expirationTtl: 86400, // Temp safety TTL; finalized chunks persist without TTL on complete
        });
    }

    // Track part receipts in a lightweight KV marker to stay safe under parallel chunk uploads
    if (env.KV) {
        await env.KV.put(`upload_part:${session.uploadId}:${idx}`, JSON.stringify({ idx, ...partMeta }), {
            expirationTtl: UPLOAD_SESSION_TTL_SEC,
        });
    }

    return {
        chunk_index: idx,
        size_bytes: u8.byteLength,
        etag: partMeta.etag || undefined,
    };
}

export async function completeChunkedUpload(env, session) {
    const totalChunks = Number(session.totalChunks || 0);
    if (
        !Number.isSafeInteger(totalChunks) ||
        totalChunks <= 0 ||
        totalChunks !== Math.ceil(Number(session.totalSize) / Number(session.chunkSize))
    ) {
        throw new Error('Invalid upload session.');
    }
    if (!env.DB || !env.KV || (session.backend === 'cloudflare_r2' && (!env.MEDIA_BUCKET || !session.r2UploadId))) {
        throw new Error('Upload storage or database binding is unavailable.');
    }

    const chunkSizes = [];
    const r2Parts = [];
    let actualTotalSize = 0;

    for (let i = 0; i < totalChunks; i++) {
        const markerRaw = env.KV ? await env.KV.get(`upload_part:${session.uploadId}:${i}`) : null;
        if (!markerRaw) {
            throw new Error(`Missing chunk ${i + 1} of ${totalChunks}. Please retry upload.`);
        }
        const marker = JSON.parse(markerRaw);
        const sz = Number(marker.size || 0);
        if (!Number.isSafeInteger(sz) || sz !== expectedPartBytes(session, i) || marker.idx !== i) {
            throw new Error('Invalid receipt for chunk ' + (i + 1) + '.');
        }
        chunkSizes.push(sz);
        actualTotalSize += sz;
        if (session.backend === 'cloudflare_r2') {
            if (!marker.etag) throw new Error('Missing R2 part receipt.');
            r2Parts.push({ partNumber: i + 1, etag: marker.etag });
        }
    }

    if (actualTotalSize !== Number(session.totalSize))
        throw new Error('Upload byte count does not match the declared file.');

    if (session.backend === 'cloudflare_r2' && env.MEDIA_BUCKET && session.r2UploadId) {
        const mpu = env.MEDIA_BUCKET.resumeMultipartUpload(session.fileKey, session.r2UploadId);
        await mpu.complete(r2Parts);
    } else if (env.KV) {
        // Persist chunks permanently (clear the 24h temp TTL by re-writing without expirationTtl) OR verify
        // Fast path: read & persist only metadata manifest while checking chunk existence.
        // Note: rewriting each chunk once guarantees permanent retention in KV after completion.
        for (let i = 0; i < totalChunks; i++) {
            const buf = await env.KV.get(chunkKeyFor(session.fileKey, i), { type: 'arrayBuffer' });
            if (!buf || buf.byteLength !== chunkSizes[i]) {
                throw new Error(`Chunk ${i + 1} expired, incomplete or missing from KV storage.`);
            }
            await env.KV.put(chunkKeyFor(session.fileKey, i), buf, {
                metadata: { finalized: true, chunkIndex: i, sizeBytes: buf.byteLength },
            });
        }

        const manifest = {
            chunked: true,
            version: 1,
            chunkSize: Number(session.chunkSize || KV_CHUNK_BYTES),
            chunkSizes,
            totalChunks,
            totalSize: actualTotalSize,
            contentType: session.contentType,
            filename: session.filename,
            uploadedBy: session.uploadedBy,
            createdAt: new Date().toISOString(),
        };
        await env.KV.put(manifestKeyFor(session.fileKey), JSON.stringify(manifest), {
            metadata: {
                contentType: session.contentType,
                filename: session.filename,
                sizeBytes: actualTotalSize,
                chunked: true,
                totalChunks,
            },
        });
    }

    const publicUrl = await upsertMediaFileRow(env, {
        fileKey: session.fileKey,
        filename: session.filename,
        contentType: session.contentType,
        sizeBytes: actualTotalSize,
        backend: session.backend,
        uploadedBy: session.uploadedBy,
    });

    // Clean up temporary session & part markers
    if (env.KV) {
        await Promise.all([
            env.KV.delete(uploadSessionKeyFor(session.uploadId)).catch(() => null),
            ...Array.from({ length: totalChunks }, (_, i) =>
                env.KV.delete(`upload_part:${session.uploadId}:${i}`).catch(() => null)
            ),
        ]);
    }

    return {
        file_key: session.fileKey,
        filename: session.filename,
        content_type: session.contentType,
        size_bytes: actualTotalSize,
        storage_backend: session.backend,
        chunked: session.backend === 'cloudflare_kv_chunked',
        total_chunks: totalChunks,
        url: publicUrl,
    };
}

export async function abortChunkedUpload(env, session) {
    if (!session) return true;
    try {
        if (session.backend === 'cloudflare_r2' && env.MEDIA_BUCKET && session.r2UploadId) {
            const mpu = env.MEDIA_BUCKET.resumeMultipartUpload(session.fileKey, session.r2UploadId);
            await mpu.abort().catch(() => null);
        }
    } catch {
        /* ignore */
    }
    if (env.KV) {
        const count = Math.min(200, Number(session.totalChunks || 0));
        await Promise.all([
            env.KV.delete(uploadSessionKeyFor(session.uploadId)).catch(() => null),
            ...Array.from({ length: count }, (_, i) =>
                Promise.all([
                    env.KV.delete(`upload_part:${session.uploadId}:${i}`).catch(() => null),
                    env.KV.delete(chunkKeyFor(session.fileKey, i)).catch(() => null),
                ])
            ),
        ]);
    }
    return true;
}

/**
 * Compute chunk offset map from a chunked KV manifest.
 */
function buildChunkOffsets(manifest) {
    const offsets = [];
    let cursor = 0;
    const count = Number(manifest.totalChunks || 0);
    const sizes = Array.isArray(manifest.chunkSizes) ? manifest.chunkSizes : [];
    const fallbackSize = Number(manifest.chunkSize || KV_CHUNK_BYTES);
    for (let i = 0; i < count; i++) {
        const sz = Number(sizes[i] ?? fallbackSize);
        offsets.push({ index: i, start: cursor, end: cursor + sz - 1, size: sz });
        cursor += sz;
    }
    return { offsets, totalSize: cursor || Number(manifest.totalSize || 0) };
}

/**
 * Read a cloud media object with full HTTP Range (`206 Partial Content`) support.
 * For chunked KV videos, ONLY fetches the overlapping chunk(s) for ultra-fast Reels first-frame playback!
 */
export async function readCloudObjectRange(env, fileKey, rangeHeader = null, headOnly = false) {
    const meta = await env.DB.prepare('SELECT * FROM media_files WHERE file_key = ? LIMIT 1')
        .bind(fileKey)
        .first()
        .catch(() => null);

    // 1. Cloudflare R2 native range streaming
    if (env.MEDIA_BUCKET) {
        const headObj = await env.MEDIA_BUCKET.head(fileKey).catch(() => null);
        if (headObj) {
            const totalSize = Number(headObj.size || meta?.size_bytes || 0);
            const contentType = headObj.httpMetadata?.contentType || meta?.content_type || 'application/octet-stream';
            if (headOnly) {
                return {
                    body: null,
                    status: 200,
                    contentType,
                    totalSize,
                    contentLength: totalSize,
                    acceptRanges: 'bytes',
                };
            }
            const parsed = parseByteRange(rangeHeader, totalSize);
            if (parsed && parsed.invalid) {
                return {
                    body: null,
                    status: 416,
                    contentType,
                    totalSize,
                    contentRange: `bytes */${totalSize}`,
                    acceptRanges: 'bytes',
                };
            }
            if (parsed) {
                const obj = await env.MEDIA_BUCKET.get(fileKey, {
                    range: { offset: parsed.start, length: parsed.length },
                });
                if (!obj) return null;
                return {
                    body: obj.body,
                    status: 206,
                    contentType,
                    totalSize,
                    contentLength: parsed.length,
                    contentRange: `bytes ${parsed.start}-${parsed.end}/${totalSize}`,
                    acceptRanges: 'bytes',
                };
            }
            const obj = await env.MEDIA_BUCKET.get(fileKey);
            if (!obj) return null;
            return {
                body: obj.body,
                status: 200,
                contentType,
                totalSize,
                contentLength: totalSize,
                acceptRanges: 'bytes',
            };
        }
    }

    // 2. Chunked Cloudflare KV (fast partial chunk reads for large videos)
    if (env.KV) {
        const manifestRaw = await env.KV.get(manifestKeyFor(fileKey));
        if (manifestRaw) {
            let manifest = null;
            try {
                manifest = JSON.parse(manifestRaw);
            } catch {
                manifest = null;
            }
            if (manifest && manifest.chunked && Number(manifest.totalChunks) > 0) {
                const contentType = manifest.contentType || meta?.content_type || 'application/octet-stream';
                const { offsets, totalSize } = buildChunkOffsets(manifest);
                if (headOnly) {
                    return {
                        body: null,
                        status: 200,
                        contentType,
                        totalSize,
                        contentLength: totalSize,
                        acceptRanges: 'bytes',
                    };
                }

                const parsed = parseByteRange(rangeHeader, totalSize);
                if (parsed && parsed.invalid) {
                    return {
                        body: null,
                        status: 416,
                        contentType,
                        totalSize,
                        contentRange: `bytes */${totalSize}`,
                        acceptRanges: 'bytes',
                    };
                }

                const reqStart = parsed ? parsed.start : 0;
                const reqEnd = parsed ? parsed.end : totalSize - 1;
                const reqLen = reqEnd - reqStart + 1;
                const needed = offsets.filter((c) => c.end >= reqStart && c.start <= reqEnd);

                // Pull at most one chunk per demand signal; a slow client must
                // not cause a 200 MiB video to queue in Worker memory.
                const kv = env.KV;
                let cursor = 0;
                let cancelled = false;
                const stream = new ReadableStream({
                    async pull(controller) {
                        if (cancelled) return;
                        if (cursor >= needed.length) {
                            controller.close();
                            return;
                        }
                        try {
                            const c = needed[cursor++];
                            const buf = await kv.get(chunkKeyFor(fileKey, c.index), { type: 'arrayBuffer' });
                            if (cancelled) return;
                            if (!buf || buf.byteLength !== c.end - c.start + 1) {
                                controller.error(new Error(`Missing or incomplete media chunk ${c.index}`));
                                return;
                            }
                            const u8 = new Uint8Array(buf);
                            const sliceStart = Math.max(0, reqStart - c.start);
                            const sliceEnd = Math.min(u8.byteLength, reqEnd - c.start + 1);
                            controller.enqueue(
                                sliceStart === 0 && sliceEnd === u8.byteLength ? u8 : u8.subarray(sliceStart, sliceEnd)
                            );
                            if (cursor >= needed.length) controller.close();
                        } catch (err) {
                            if (!cancelled) controller.error(err);
                        }
                    },
                    cancel() {
                        cancelled = true;
                    },
                });

                return {
                    body: stream,
                    status: parsed ? 206 : 200,
                    contentType,
                    totalSize,
                    contentLength: reqLen,
                    contentRange: parsed ? `bytes ${reqStart}-${reqEnd}/${totalSize}` : undefined,
                    acceptRanges: 'bytes',
                };
            }
        }

        // 3. Single Cloudflare KV blob
        const res = await env.KV.getWithMetadata(`blob:${fileKey}`, { type: 'arrayBuffer' });
        if (res && res.value) {
            const u8 = new Uint8Array(res.value);
            const totalSize = u8.byteLength;
            const contentType = res.metadata?.contentType || meta?.content_type || 'application/octet-stream';
            if (headOnly) {
                return {
                    body: null,
                    status: 200,
                    contentType,
                    totalSize,
                    contentLength: totalSize,
                    acceptRanges: 'bytes',
                };
            }
            const parsed = parseByteRange(rangeHeader, totalSize);
            if (parsed && parsed.invalid) {
                return {
                    body: null,
                    status: 416,
                    contentType,
                    totalSize,
                    contentRange: `bytes */${totalSize}`,
                    acceptRanges: 'bytes',
                };
            }
            if (parsed) {
                const sliced = u8.subarray(parsed.start, parsed.end + 1);
                return {
                    body: sliced,
                    status: 206,
                    contentType,
                    totalSize,
                    contentLength: parsed.length,
                    contentRange: `bytes ${parsed.start}-${parsed.end}/${totalSize}`,
                    acceptRanges: 'bytes',
                };
            }
            return {
                body: u8,
                status: 200,
                contentType,
                totalSize,
                contentLength: totalSize,
                acceptRanges: 'bytes',
            };
        }
    }

    return null;
}

export async function readCloudObject(env, fileKey) {
    const res = await readCloudObjectRange(env, fileKey, null, false);
    if (!res || res.status === 416) return null;
    return {
        body: res.body,
        contentType: res.contentType,
        totalSize: res.totalSize,
    };
}

export async function deleteCloudObject(env, fileKey) {
    if (env.MEDIA_BUCKET) {
        await env.MEDIA_BUCKET.delete(fileKey).catch(() => null);
    }
    if (env.KV) {
        // Delete chunked KV parts + manifest if present
        const manifestRaw = await env.KV.get(manifestKeyFor(fileKey)).catch(() => null);
        if (manifestRaw) {
            try {
                const manifest = JSON.parse(manifestRaw);
                const count = Number(manifest?.totalChunks || 0);
                if (count > 0) {
                    await Promise.all(
                        Array.from({ length: count }, (_, i) =>
                            env.KV.delete(chunkKeyFor(fileKey, i)).catch(() => null)
                        )
                    );
                }
            } catch {
                /* ignore */
            }
            await env.KV.delete(manifestKeyFor(fileKey)).catch(() => null);
        }
        await env.KV.delete(`blob:${fileKey}`).catch(() => null);
    }
    await env.DB.prepare('DELETE FROM media_files WHERE file_key = ?').bind(fileKey).run();
    return true;
}

/**
 * Generate and store a live D1 SQL/JSON snapshot backup in Cloudflare KV / R2.
 */
export async function createCloudBackup(env, actor = 'admin') {
    const tables = [
        'categories',
        'products',
        'customers',
        'orders',
        'order_items',
        'coupons',
        'reviews',
        'settings',
        'media_files',
        'notifications_log',
        'email_outbox',
    ];
    const snapshot = {
        created_at: new Date().toISOString(),
        actor,
        database: 'dt-brands-db',
        tables: {},
    };
    for (const tbl of tables) {
        try {
            const res = await env.DB.prepare(`SELECT * FROM ${tbl} LIMIT 5000`).all();
            snapshot.tables[tbl] = res.results || [];
        } catch {
            snapshot.tables[tbl] = [];
        }
    }

    const bytes = new TextEncoder().encode(JSON.stringify(snapshot, null, 2));
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const rand = new Uint8Array(4);
    crypto.getRandomValues(rand);
    const key = `backups/dt-d1-backup-${stamp}-${toBase64Url(rand)}.json`;

    const saved = await storeCloudObject(env, {
        fileKey: key,
        filename: key.split('/').pop(),
        bytes,
        contentType: 'application/json; charset=utf-8',
        uploadedBy: actor,
    });

    return { ...saved, record_counts: Object.fromEntries(tables.map((t) => [t, snapshot.tables[t].length])) };
}

export async function resolveIntegrationConfig(env, keys = []) {
    const clean = (v) => {
        const s = String(v ?? '').trim();
        if (!s || s.includes('••••') || s.toLowerCase().includes('replace')) return '';
        return s;
    };
    const merged = {};
    const list = Array.isArray(keys)
        ? keys
              .map((k) =>
                  String(k || '')
                      .trim()
                      .toLowerCase()
              )
              .filter(Boolean)
        : [];
    if (!list.length || !env?.DB) return merged;
    try {
        const placeholders = list.map(() => '?').join(', ');
        const res = await env.DB.prepare(
            `SELECT integration_key, config_json FROM integrations WHERE LOWER(integration_key) IN (${placeholders})`
        )
            .bind(...list)
            .all();
        const byKey = new Map();
        for (const row of res?.results || []) {
            try {
                byKey.set(String(row.integration_key || '').toLowerCase(), JSON.parse(row.config_json || '{}') || {});
            } catch {
                byKey.set(String(row.integration_key || '').toLowerCase(), {});
            }
        }
        for (let i = list.length - 1; i >= 0; i--) {
            const obj = byKey.get(list[i]);
            if (!obj || typeof obj !== 'object') continue;
            for (const [k, v] of Object.entries(obj)) {
                const cv = clean(v);
                if (cv) merged[k] = cv;
            }
        }
    } catch {
        // Non-fatal; callers fall back to env vars
    }
    return merged;
}

/**
 * Dispatch transactional email via Cloudflare Email Service (`env.EMAIL`),
 * fallback Resend API (`env.RESEND_API_KEY` or D1 `integrations.resend_email`),
 * and always record in D1 `email_outbox` & `notifications_log`.
 */
export async function sendTransactionalEmail(
    env,
    { to, from = '', subject, html, text = '', eventType = 'transactional', orderNumber = '' }
) {
    const resendDb =
        !env?.EMAIL || !env?.EMAIL_FROM || !env?.RESEND_API_KEY
            ? await resolveIntegrationConfig(env, ['resend_email', 'email'])
            : {};
    const cleanFrom = String(from || env?.EMAIL_FROM || resendDb.from_email || '').trim();
    const resendKey = String(env?.RESEND_API_KEY || resendDb.api_key || '').trim();
    const cleanTo = String(to || '').trim();
    const cleanText =
        text ||
        html
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    let provider = 'd1_outbox';
    let status = 'queued';
    let messageId = '';
    let errorMessage = '';

    if (!cleanTo || !cleanTo.includes('@')) {
        return { success: false, status: 'invalid_recipient', message: 'Valid recipient email required.' };
    }

    const brandIdentity = await getBrandIdentity(env);
    const brandDisplayName = brandIdentity.name || "DT Brand's";
    if (!cleanFrom) {
        provider = 'cloudflare_outbox_pending_domain';
        status = 'queued';
        errorMessage = 'Set EMAIL_FROM env variable and bind a verified email sender before external delivery.';
    } else if (env.EMAIL && typeof env.EMAIL.send === 'function') {
        provider = 'cloudflare_email_service';
        try {
            const res = await env.EMAIL.send({
                from: { email: cleanFrom, name: brandDisplayName },
                to: [cleanTo],
                subject,
                html,
                text: cleanText,
            });
            status = 'sent';
            messageId = res?.messageId || '';
        } catch (err) {
            status = 'failed';
            errorMessage = err instanceof Error ? err.message : String(err);
        }
    } else if (resendKey) {
        provider = 'resend_api';
        try {
            const resp = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    authorization: `Bearer ${resendKey}`,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ from: cleanFrom, to: [cleanTo], subject, html, text: cleanText }),
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok) {
                status = 'sent';
                messageId = data.id || '';
            } else {
                status = 'failed';
                errorMessage = data.message || `HTTP ${resp.status}`;
            }
        } catch (err) {
            status = 'failed';
            errorMessage = err instanceof Error ? err.message : String(err);
        }
    } else {
        provider = 'cloudflare_outbox_pending_domain';
        status = 'queued';
        errorMessage =
            'Bind a verified domain to Cloudflare Email Service (`send_email`) or set RESEND_API_KEY secret for external delivery.';
    }

    await env.DB.prepare(
        `INSERT INTO email_outbox (to_email, from_email, subject, html_body, text_body, event_type, order_number, provider, status, provider_message_id, error_message)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
        .bind(
            cleanTo,
            cleanFrom,
            subject,
            html,
            cleanText,
            eventType,
            orderNumber,
            provider,
            status,
            messageId,
            errorMessage
        )
        .run();

    await env.DB.prepare(
        `INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message)
         VALUES ('email', ?, ?, ?, ?, ?, ?, ?)`
    )
        .bind(cleanTo, eventType, subject, cleanText.slice(0, 500), provider, status, errorMessage)
        .run();

    return {
        success: status !== 'failed',
        status,
        provider,
        message_id: messageId,
        note: errorMessage || undefined,
    };
}

/**
 * Send a branded Mobile SMS OTP using TRAI DLT-registered Indian SMS providers:
 *   1. MSG91 (env.MSG91_AUTH_KEY + env.MSG91_TEMPLATE_ID + env.MSG91_SENDER_ID)
 *   2. Fast2SMS (env.FAST2SMS_API_KEY)
 * Fails closed honestly with status='unconfigured' in D1 notifications_log when secrets are unset.
 */
export async function sendSmsOtp(env, { phone, otp, purpose = 'verification', brandName = "DT Brand's" }) {
    const digits = String(phone || '').replace(/\D+/g, '');
    const phone10 = digits.length >= 10 ? digits.slice(-10) : '';
    if (!phone10) {
        return { success: false, status: 'invalid_phone', message: 'Valid 10-digit Indian mobile number required.' };
    }
    const mobileIntl = `91${phone10}`;
    const msg91Db = await resolveIntegrationConfig(env, ['msg91_sms', 'sms']);
    const fast2Db = await resolveIntegrationConfig(env, ['fast2sms', 'sms']);
    const senderId = String(
        env?.MSG91_SENDER_ID || msg91Db.sender_id || env?.FAST2SMS_SENDER_ID || fast2Db.sender_id || 'DTBRND'
    )
        .trim()
        .slice(0, 6);
    let provider = 'sms_unconfigured';
    let status = 'unconfigured';
    let errorMessage = '';
    let messageId = '';

    const msg91Key = String(env?.MSG91_AUTH_KEY || msg91Db.auth_key || msg91Db.api_key || '').trim();
    const msg91Tpl = String(env?.MSG91_TEMPLATE_ID || msg91Db.template_id || '').trim();
    const fast2Key = String(env?.FAST2SMS_API_KEY || fast2Db.api_key || '').trim();

    if (msg91Key && msg91Tpl) {
        provider = 'msg91_dlt';
        try {
            const resp = await fetch('https://control.msg91.com/api/v5/otp', {
                method: 'POST',
                headers: {
                    authkey: msg91Key,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    template_id: msg91Tpl,
                    mobile: mobileIntl,
                    otp: String(otp),
                    sender: senderId,
                }),
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok && String(data.type || '').toLowerCase() !== 'error') {
                status = 'sent';
                messageId = String(data.request_id || data.message || '');
            } else {
                status = 'failed';
                errorMessage = String(data.message || `MSG91 HTTP ${resp.status}`);
            }
        } catch (err) {
            status = 'failed';
            errorMessage = err instanceof Error ? err.message : String(err);
        }
    } else if (fast2Key) {
        provider = 'fast2sms';
        try {
            const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
                method: 'POST',
                headers: {
                    authorization: fast2Key,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    route: 'otp',
                    variables_values: String(otp),
                    numbers: phone10,
                }),
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok && data.return === true) {
                status = 'sent';
                messageId = String(data.request_id || '');
            } else {
                status = 'failed';
                errorMessage = String(
                    (Array.isArray(data.message) ? data.message[0] : data.message) || `Fast2SMS HTTP ${resp.status}`
                );
            }
        } catch (err) {
            status = 'failed';
            errorMessage = err instanceof Error ? err.message : String(err);
        }
    } else {
        errorMessage =
            'Set MSG91_AUTH_KEY + MSG91_TEMPLATE_ID (TRAI DLT branded sender) or FAST2SMS_API_KEY secret in Cloudflare Workers.';
    }

    // Never log the plaintext OTP into notifications_log
    const maskedLog = `Branded SMS OTP (${purpose}) dispatched via ${senderId}.`;
    await env.DB.prepare(
        `INSERT INTO notifications_log (channel, recipient, template_key, subject, content, provider, status, error_message)
         VALUES ('sms', ?, ?, ?, ?, ?, ?, ?)`
    )
        .bind(`+${mobileIntl}`, `otp_${purpose}`, `${brandName} OTP`, maskedLog, provider, status, errorMessage)
        .run()
        .catch(() => null);

    return {
        success: status === 'sent',
        status,
        provider,
        sender_id: senderId,
        message_id: messageId,
        note: errorMessage || undefined,
    };
}

/**
 * Send Email Marketing campaign via Resend API (`env.RESEND_API_KEY`),
 * keeping Cloudflare Email Service (`send_email` binding) strictly reserved for transactional email.
 */
export async function sendMarketingEmailCampaign(
    env,
    { recipients = [], subject, html, text = '', from = '', campaignName = 'DT Brand Campaign' }
) {
    const resendDb =
        !env?.RESEND_API_KEY || !env?.EMAIL_FROM ? await resolveIntegrationConfig(env, ['resend_email', 'email']) : {};
    const cleanFrom = String(from || env?.EMAIL_FROM || resendDb.from_email || '').trim();
    const resendKey = String(env?.RESEND_API_KEY || resendDb.api_key || '').trim();
    const validEmails = [
        ...new Set(
            recipients
                .map((e) =>
                    String(e || '')
                        .trim()
                        .toLowerCase()
                )
                .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
        ),
    ];

    if (validEmails.length === 0) {
        return {
            success: false,
            status: 'empty_audience',
            sent: 0,
            failed: 0,
            message: 'No valid recipient emails found.',
        };
    }
    if (!resendKey || !cleanFrom) {
        return {
            success: false,
            status: 'unconfigured',
            provider: 'resend_marketing',
            recipients_count: validEmails.length,
            sent: 0,
            failed: 0,
            message:
                'Configure RESEND_API_KEY secret and EMAIL_FROM var in Cloudflare Workers for bulk email marketing (Cloudflare send_email binding is transactional-only).',
        };
    }

    let sent = 0;
    let failed = 0;
    const mktBrand = await getBrandIdentity(env);
    const mktName = mktBrand.name || "DT Brand's";
    const footerHtml = `<hr style="border:none;border-top:1px solid #e5dec9;margin:24px 0;"><p style="font-size:11px;color:#6e624d;text-align:center;">${mktName.replace(/&/g, '&amp;').replace(/</g, '&lt;')} &bull; Surat &bull; To stop receiving promotional emails, reply with UNSUBSCRIBE.</p>`;
    const fullHtml = `${html}${footerHtml}`;
    const fullText = `${
        text ||
        String(html || '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
    }\n\n--\n${mktName}, Surat. Reply UNSUBSCRIBE to opt out.`;

    for (const email of validEmails.slice(0, 100)) {
        let status = 'failed';
        let messageId = '';
        let errMsg = '';
        try {
            const resp = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    authorization: `Bearer ${resendKey}`,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    from: `${mktName} <${cleanFrom}>`,
                    to: [email],
                    subject,
                    html: fullHtml,
                    text: fullText,
                }),
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok) {
                status = 'sent';
                messageId = String(data.id || '');
                sent++;
            } else {
                errMsg = String(data.message || `HTTP ${resp.status}`);
                failed++;
            }
        } catch (err) {
            errMsg = err instanceof Error ? err.message : String(err);
            failed++;
        }

        await env.DB.prepare(
            `INSERT INTO email_outbox (to_email, from_email, subject, html_body, text_body, event_type, order_number, provider, status, provider_message_id, error_message)
             VALUES (?, ?, ?, ?, ?, 'marketing_campaign', ?, 'resend_marketing', ?, ?, ?)`
        )
            .bind(email, cleanFrom, subject, fullHtml, fullText, campaignName, status, messageId, errMsg)
            .run()
            .catch(() => null);
    }

    return {
        success: sent > 0 && failed === 0,
        partial: sent > 0 && failed > 0,
        status: sent > 0 ? (failed > 0 ? 'partial' : 'sent') : 'failed',
        provider: 'resend_marketing',
        campaign_name: campaignName,
        recipients_count: Math.min(validEmails.length, 100),
        sent,
        failed,
        message: `Email marketing campaign "${campaignName}" processed: ${sent} sent, ${failed} failed.`,
    };
}

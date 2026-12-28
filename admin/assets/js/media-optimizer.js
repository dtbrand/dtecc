/**
 * media-optimizer.js — Next-Level Client-Side Optimization & Fast Parallel Chunked Uploader
 * DT Brand's & Jai Hanuman Tex
 *
 * Capabilities:
 *   1. Adaptive WebP photo compression (JPEG/PNG/WebP/AVIF/BMP) before upload:
 *      downscales >1920px with high-quality smoothing & picks smallest WebP/JPEG output.
 *   2. Real media inspector (`dtInspectMediaFile`): resolution, duration, bitrate & health tag.
 *   3. Video poster extractor (`dtCaptureVideoPoster`): instant lightweight WebP thumbnail frame.
 *   4. Smart fast uploader (`dtSmartUploadMedia`):
 *      - <= 8 MB: single-shot XHR upload with live progress % & speed.
 *      - > 8 MB (large Reels / HD videos up to 200 MB on Chunked KV / 500 MB on R2):
 *        parallel chunked upload (6 MB chunks, concurrency 2, auto-retry w/ backoff,
 *        live MB/s + ETA + Chunk X/Y progress, auto-abort cleanup on failure).
 */
(function () {
    'use strict';

    var OPTIMIZABLE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif', 'image/bmp'];
    var CHUNK_THRESHOLD_BYTES = 8 * 1024 * 1024; // Switch to parallel chunked upload above 8 MB
    var DEFAULT_CHUNK_SIZE = 6 * 1024 * 1024; // 6 MiB chunks (matches Worker KV_CHUNK_BYTES)
    var DEFAULT_CONCURRENCY = 2; // Balanced parallel upload speed without saturating mobile uplinks
    var MAX_CHUNK_RETRIES = 3;

    function getCsrfToken() {
        return (
            window.DT_ADMIN_CSRF_TOKEN ||
            window.DT_CSRF_TOKEN ||
            (document.querySelector('meta[name="csrf-token"]') &&
                document.querySelector('meta[name="csrf-token"]').getAttribute('content')) ||
            ''
        );
    }

    function loadBitmap(file) {
        if (typeof window.createImageBitmap === 'function') {
            return window.createImageBitmap(file).then(function (bmp) {
                return {
                    source: bmp,
                    width: bmp.width,
                    height: bmp.height,
                    close: function () {
                        if (typeof bmp.close === 'function') bmp.close();
                    },
                };
            });
        }
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function (e) {
                var img = new Image();
                img.onload = function () {
                    resolve({
                        source: img,
                        width: img.naturalWidth || img.width,
                        height: img.naturalHeight || img.height,
                        close: function () {},
                    });
                };
                img.onerror = reject;
                img.src = e.target.result;
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    function canvasToBlob(canvas, mime, quality) {
        return new Promise(function (resolve) {
            if (typeof canvas.toBlob !== 'function') {
                resolve(null);
                return;
            }
            canvas.toBlob(
                function (blob) {
                    resolve(blob || null);
                },
                mime,
                quality
            );
        });
    }

    window.dtFormatBytes = function (bytes) {
        var n = Number(bytes || 0);
        if (!Number.isFinite(n) || n <= 0) return '0 KB';
        if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(2) + ' MB';
        return Math.max(1, Math.round(n / 1024)) + ' KB';
    };

    window.dtFormatSpeed = function (bytesPerSec) {
        var s = Number(bytesPerSec || 0);
        if (!Number.isFinite(s) || s <= 0) return '';
        if (s >= 1024 * 1024) return (s / (1024 * 1024)).toFixed(1) + ' MB/s';
        return Math.max(1, Math.round(s / 1024)) + ' KB/s';
    };

    window.dtStorageBackendLabel = function (backend) {
        var b = String(backend || '').toLowerCase();
        if (b === 'cloudflare_r2') return 'R2 Stream';
        if (b === 'cloudflare_kv_chunked') return 'Chunked KV';
        if (b === 'cloudflare_kv') return 'Edge KV';
        return 'Cloud Storage';
    };

    window.dtInspectMediaFile = function (file) {
        return new Promise(function (resolve) {
            if (!file) return resolve({ kind: 'unknown', label: '' });
            var mime = String(file.type || '').toLowerCase();
            var isVideo = mime.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name || '');
            if (!isVideo) {
                return resolve({
                    kind: mime.startsWith('image/') ? 'image' : 'file',
                    size: file.size || 0,
                    label: mime.startsWith('image/') ? 'WebP Auto-Optimize' : '',
                });
            }
            if (typeof document === 'undefined' || !URL || typeof URL.createObjectURL !== 'function') {
                return resolve({ kind: 'video', size: file.size || 0, label: 'Range 206 Stream' });
            }
            var objUrl = URL.createObjectURL(file);
            var vid = document.createElement('video');
            var done = false;
            var finish = function (info) {
                if (done) return;
                done = true;
                try {
                    URL.revokeObjectURL(objUrl);
                } catch {}
                resolve(info);
            };
            var timer = setTimeout(function () {
                finish({ kind: 'video', size: file.size || 0, label: 'Range 206 Stream' });
            }, 2500);
            vid.preload = 'metadata';
            vid.muted = true;
            vid.playsInline = true;
            vid.onloadedmetadata = function () {
                clearTimeout(timer);
                var w = vid.videoWidth || 0;
                var h = vid.videoHeight || 0;
                var dur = Number.isFinite(vid.duration) ? vid.duration : 0;
                var mbps = dur > 0 ? (file.size * 8) / (dur * 1000000) : 0;
                var resTag =
                    Math.max(w, h) >= 2160 ? '4K' : Math.max(w, h) >= 1080 ? '1080p HD' : w > 0 ? h + 'p' : 'HD';
                var label =
                    resTag +
                    (dur > 0 ? ' • ' + Math.round(dur) + 's' : '') +
                    (mbps > 0 ? ' • ' + mbps.toFixed(1) + ' Mbps' : '');
                finish({
                    kind: 'video',
                    width: w,
                    height: h,
                    duration: dur,
                    mbps: mbps,
                    size: file.size || 0,
                    label: label,
                });
            };
            vid.onerror = function () {
                clearTimeout(timer);
                finish({ kind: 'video', size: file.size || 0, label: 'Range 206 Stream' });
            };
            vid.src = objUrl;
        });
    };

    window.dtCaptureVideoPoster = function (file, opts) {
        var maxWidth = Number((opts && opts.maxWidth) || 720);
        return new Promise(function (resolve) {
            if (!file || typeof document === 'undefined' || !URL || typeof URL.createObjectURL !== 'function') {
                return resolve(null);
            }
            var mime = String(file.type || '').toLowerCase();
            if (!mime.startsWith('video/') && !/\.(mp4|webm|mov)$/i.test(file.name || '')) {
                return resolve(null);
            }
            var objUrl = URL.createObjectURL(file);
            var vid = document.createElement('video');
            var done = false;
            var finish = function (res) {
                if (done) return;
                done = true;
                try {
                    URL.revokeObjectURL(objUrl);
                } catch {}
                resolve(res);
            };
            var timer = setTimeout(function () {
                finish(null);
            }, 3500);
            vid.muted = true;
            vid.playsInline = true;
            vid.preload = 'auto';
            vid.onloadeddata = function () {
                try {
                    vid.currentTime = Math.min(0.8, Math.max(0.1, (vid.duration || 1) * 0.1));
                } catch {
                    clearTimeout(timer);
                    finish(null);
                }
            };
            vid.onseeked = function () {
                clearTimeout(timer);
                try {
                    var w = vid.videoWidth || 0;
                    var h = vid.videoHeight || 0;
                    if (!w || !h) return finish(null);
                    var scale = Math.min(1, maxWidth / w);
                    var canvas = document.createElement('canvas');
                    canvas.width = Math.max(1, Math.round(w * scale));
                    canvas.height = Math.max(1, Math.round(h * scale));
                    var ctx = canvas.getContext('2d');
                    if (!ctx) return finish(null);
                    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
                    canvasToBlob(canvas, 'image/webp', 0.78).then(function (blob) {
                        if (!blob) return finish(null);
                        var base = String(file.name || 'video').replace(/\.[^.]+$/, '');
                        finish(
                            new File([blob], base + '-poster.webp', { type: 'image/webp', lastModified: Date.now() })
                        );
                    });
                } catch {
                    finish(null);
                }
            };
            vid.onerror = function () {
                clearTimeout(timer);
                finish(null);
            };
            vid.src = objUrl;
        });
    };

    window.dtOptimizeMediaFile = async function (file, opts) {
        var cfg = opts || {};
        var originalSize = file && file.size ? file.size : 0;
        var unchanged = {
            file: file,
            originalSize: originalSize,
            optimizedSize: originalSize,
            savedPct: 0,
            optimized: false,
            width: 0,
            height: 0,
        };
        if (!file || typeof document === 'undefined') return unchanged;

        var mime = String(file.type || '').toLowerCase();
        if (!mime || OPTIMIZABLE_TYPES.indexOf(mime) === -1) {
            return unchanged;
        }
        // Skip tiny images (< 60 KB) that are already lightweight
        if (originalSize > 0 && originalSize < 60 * 1024 && !cfg.force) {
            return unchanged;
        }

        var maxWidth = Number(cfg.maxWidth || 1920);
        var maxHeight = Number(cfg.maxHeight || 1920);
        // Adaptive quality step-down for very large RAW/camera photos while staying razor-sharp
        var quality = Number(cfg.quality || (originalSize > 4 * 1024 * 1024 ? 0.8 : 0.85));
        var decoded = null;

        try {
            decoded = await loadBitmap(file);
            var w = decoded.width;
            var h = decoded.height;
            if (!w || !h) return unchanged;

            var scale = Math.min(1, maxWidth / w, maxHeight / h);
            var outW = Math.max(1, Math.round(w * scale));
            var outH = Math.max(1, Math.round(h * scale));

            var canvas = document.createElement('canvas');
            canvas.width = outW;
            canvas.height = outH;
            var ctx = canvas.getContext('2d');
            if (!ctx) return unchanged;
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(decoded.source, 0, 0, outW, outH);

            var blob = await canvasToBlob(canvas, 'image/webp', quality);
            var targetExt = 'webp';
            var targetMime = 'image/webp';
            if (!blob || blob.type !== 'image/webp') {
                blob = await canvasToBlob(canvas, 'image/jpeg', Math.min(0.9, quality + 0.01));
                targetExt = 'jpg';
                targetMime = 'image/jpeg';
            }
            // Extra adaptive pass if output is still > 2.2 MB
            if (blob && blob.size > 2.2 * 1024 * 1024 && targetMime === 'image/webp') {
                var tighter = await canvasToBlob(canvas, 'image/webp', 0.74);
                if (tighter && tighter.size < blob.size) blob = tighter;
            }
            if (!blob || (originalSize > 0 && blob.size >= originalSize)) {
                return unchanged;
            }

            var baseName = String(file.name || 'image').replace(/\.[^.]+$/, '');
            var optimizedFile = new File([blob], baseName + '.' + targetExt, {
                type: targetMime,
                lastModified: Date.now(),
            });
            var savedPct = originalSize > 0 ? Math.max(0, Math.round((1 - blob.size / originalSize) * 100)) : 0;
            return {
                file: optimizedFile,
                originalSize: originalSize,
                optimizedSize: blob.size,
                savedPct: savedPct,
                optimized: true,
                width: outW,
                height: outH,
            };
        } catch {
            return unchanged;
        } finally {
            if (decoded && typeof decoded.close === 'function') {
                try {
                    decoded.close();
                } catch {}
            }
        }
    };

    function inferMimeType(file) {
        var mime = String((file && file.type) || '').toLowerCase();
        if (mime && mime !== 'application/octet-stream') return mime;
        var name = String((file && file.name) || '').toLowerCase();
        if (name.endsWith('.mp4')) return 'video/mp4';
        if (name.endsWith('.webm')) return 'video/webm';
        if (name.endsWith('.mov')) return 'video/quicktime';
        if (name.endsWith('.webp')) return 'image/webp';
        if (name.endsWith('.png')) return 'image/png';
        if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
        if (name.endsWith('.gif')) return 'image/gif';
        if (name.endsWith('.avif')) return 'image/avif';
        if (name.endsWith('.pdf')) return 'application/pdf';
        return mime || 'application/octet-stream';
    }

    function xhrSingleUpload(file, csrf, onProgress) {
        return new Promise(function (resolve, reject) {
            var xhr = new XMLHttpRequest();
            var startedAt = Date.now();
            xhr.open('POST', '/api/upload.php', true);
            xhr.withCredentials = true;
            if (csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);
            xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');

            xhr.upload.onprogress = function (e) {
                if (!e.lengthComputable || typeof onProgress !== 'function') return;
                var elapsed = Math.max(0.1, (Date.now() - startedAt) / 1000);
                var speedBps = e.loaded / elapsed;
                var remaining = Math.max(0, e.total - e.loaded);
                onProgress({
                    phase: 'uploading',
                    pct: Math.min(98, Math.round((e.loaded / e.total) * 100)),
                    loaded: e.loaded,
                    total: e.total,
                    speedBps: speedBps,
                    etaSec: speedBps > 0 ? Math.ceil(remaining / speedBps) : 0,
                    chunkDone: 1,
                    chunkTotal: 1,
                    message: 'Uploading...',
                });
            };
            xhr.onload = function () {
                var payload = {};
                try {
                    payload = JSON.parse(xhr.responseText || '{}');
                } catch {}
                if (xhr.status < 200 || xhr.status >= 300 || !payload || !payload.success) {
                    return reject(new Error((payload && payload.message) || 'Upload failed (HTTP ' + xhr.status + ')'));
                }
                resolve(payload);
            };
            xhr.onerror = function () {
                reject(new Error('Network error during upload. Please try again.'));
            };
            xhr.ontimeout = function () {
                reject(new Error('Upload timed out. Please retry.'));
            };
            xhr.timeout = 180000;

            var fd = new FormData();
            fd.append('file', file);
            xhr.send(fd);
        });
    }

    function xhrChunkUpload(uploadId, chunkIndex, blob, csrf, onChunkProgress) {
        return new Promise(function (resolve, reject) {
            var xhr = new XMLHttpRequest();
            var q =
                '/api/upload.php?action=chunk&upload_id=' +
                encodeURIComponent(uploadId) +
                '&chunk_index=' +
                encodeURIComponent(chunkIndex);
            xhr.open('POST', q, true);
            xhr.withCredentials = true;
            if (csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);
            xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
            xhr.setRequestHeader('Content-Type', 'application/octet-stream');
            xhr.upload.onprogress = function (e) {
                if (e.lengthComputable && typeof onChunkProgress === 'function') {
                    onChunkProgress(e.loaded);
                }
            };
            xhr.onload = function () {
                var payload = {};
                try {
                    payload = JSON.parse(xhr.responseText || '{}');
                } catch {}
                if (xhr.status < 200 || xhr.status >= 300 || !payload || !payload.success) {
                    return reject(
                        new Error(
                            (payload && payload.message) ||
                                'Chunk ' + (chunkIndex + 1) + ' failed (HTTP ' + xhr.status + ')'
                        )
                    );
                }
                resolve(payload);
            };
            xhr.onerror = function () {
                reject(new Error('Network drop on chunk ' + (chunkIndex + 1)));
            };
            xhr.ontimeout = function () {
                reject(new Error('Chunk ' + (chunkIndex + 1) + ' timed out'));
            };
            xhr.timeout = 120000;
            xhr.send(blob);
        });
    }

    async function uploadChunkWithRetry(uploadId, chunkIndex, blob, csrf, onChunkProgress) {
        var lastErr = null;
        for (var attempt = 1; attempt <= MAX_CHUNK_RETRIES; attempt++) {
            try {
                return await xhrChunkUpload(uploadId, chunkIndex, blob, csrf, onChunkProgress);
            } catch (err) {
                lastErr = err;
                if (attempt < MAX_CHUNK_RETRIES) {
                    if (typeof onChunkProgress === 'function') onChunkProgress(0);
                    await new Promise(function (r) {
                        setTimeout(r, 450 * attempt * attempt);
                    });
                }
            }
        }
        throw lastErr || new Error('Chunk upload failed after retries.');
    }

    var MAX_CLIENT_SHA256_BYTES = 60 * 1024 * 1024;

    async function computeFileSha256Hex(file) {
        if (!file || !file.size || file.size > MAX_CLIENT_SHA256_BYTES || !window.crypto || !window.crypto.subtle) {
            return '';
        }
        try {
            var buf = await file.arrayBuffer();
            var digest = await window.crypto.subtle.digest('SHA-256', buf);
            var u8 = new Uint8Array(digest);
            var hex = '';
            for (var i = 0; i < u8.length; i++) hex += u8[i].toString(16).padStart(2, '0');
            return hex;
        } catch (_e) {
            return '';
        }
    }

    /**
     * Unified smart uploader for photos & large videos.
     * Automatically optimizes photos to WebP, deduplicates by SHA-256 before chunk upload,
     * and uploads files > 8 MB in fast parallel 6 MB chunks.
     */
    window.dtSmartUploadMedia = async function (rawFile, opts) {
        var cfg = opts || {};
        var onProgress = typeof cfg.onProgress === 'function' ? cfg.onProgress : function () {};
        var csrf = cfg.csrfToken || getCsrfToken();

        onProgress({
            phase: 'optimizing',
            pct: 2,
            loaded: 0,
            total: rawFile.size || 0,
            message: 'Inspecting & optimizing...',
        });

        var inspectPromise = window.dtInspectMediaFile(rawFile);
        var opt = cfg.skipOptimize
            ? { file: rawFile, originalSize: rawFile.size, optimizedSize: rawFile.size, savedPct: 0, optimized: false }
            : await window.dtOptimizeMediaFile(rawFile, cfg.optimizeOpts);
        var meta = await inspectPromise;
        var uploadFile = opt.file || rawFile;
        var contentType = inferMimeType(uploadFile);

        // Single-shot fast upload for <= 8 MB
        if (uploadFile.size <= CHUNK_THRESHOLD_BYTES) {
            var singlePayload = await xhrSingleUpload(uploadFile, csrf, onProgress);
            var isSingleDup = Boolean(singlePayload && (singlePayload.duplicate || singlePayload.deduplicated));
            onProgress({
                phase: 'done',
                pct: 100,
                loaded: uploadFile.size,
                total: uploadFile.size,
                message: isSingleDup ? 'Duplicate skipped — reused existing!' : 'Uploaded!',
            });
            var sUrl = singlePayload && (singlePayload.url || singlePayload.public_url);
            if (
                !isSingleDup &&
                !cfg.skipDeepOptimize &&
                sUrl &&
                typeof window.dtQueuePostSaveDeepOptimize === 'function'
            ) {
                window.dtQueuePostSaveDeepOptimize({
                    file_key: singlePayload.file_key || '',
                    name: singlePayload.filename || uploadFile.name,
                    url: sUrl,
                    size: singlePayload.size || singlePayload.size_bytes || uploadFile.size,
                    kind: contentType.indexOf('video/') === 0 ? 'video' : 'image',
                    ext: String(uploadFile.name || '')
                        .split('.')
                        .pop()
                        .toLowerCase(),
                    source: 'upload',
                    deletable: true,
                });
            }
            return { payload: singlePayload, opt: opt, meta: meta, duplicate: isSingleDup };
        }

        // Parallel Chunked Upload for large Reels & HD Videos (> 8 MB)
        var chunkSize = Number(cfg.chunkSize || DEFAULT_CHUNK_SIZE);
        var headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' };
        if (csrf) headers['X-CSRF-Token'] = csrf;

        onProgress({
            phase: 'init',
            pct: 3,
            loaded: 0,
            total: uploadFile.size,
            message: 'Checking duplicates & starting stream...',
        });
        var contentHash = await computeFileSha256Hex(uploadFile);

        var initRes = await fetch('/api/upload.php?action=init', {
            method: 'POST',
            credentials: 'same-origin',
            headers: headers,
            body: JSON.stringify({
                filename: uploadFile.name,
                content_type: contentType,
                total_size: uploadFile.size,
                chunk_size: chunkSize,
                content_hash: contentHash || undefined,
            }),
        });
        var initData = await initRes.json().catch(function () {
            return {};
        });
        if (initRes.ok && initData && initData.success && (initData.duplicate || initData.deduplicated)) {
            onProgress({
                phase: 'done',
                pct: 100,
                loaded: uploadFile.size,
                total: uploadFile.size,
                message: 'Duplicate skipped — reused existing (0 B uploaded)!',
            });
            return { payload: initData, opt: opt, meta: meta, duplicate: true };
        }
        if (!initRes.ok || !initData || !initData.success || !initData.upload_id) {
            throw new Error((initData && initData.message) || 'Could not initialize chunked upload.');
        }

        var uploadId = initData.upload_id;
        var realChunkSize = Number(initData.chunk_size || chunkSize);
        var totalChunks = Number(initData.total_chunks || Math.ceil(uploadFile.size / realChunkSize));
        var chunkLoaded = new Array(totalChunks).fill(0);
        var doneCount = 0;
        var startedAt = Date.now();
        var nextIdx = 0;
        var aborted = false;

        function emitChunkProgress() {
            var totalLoaded = chunkLoaded.reduce(function (a, b) {
                return a + b;
            }, 0);
            var elapsed = Math.max(0.15, (Date.now() - startedAt) / 1000);
            var speedBps = totalLoaded / elapsed;
            var remaining = Math.max(0, uploadFile.size - totalLoaded);
            onProgress({
                phase: 'uploading',
                pct: Math.min(94, 4 + Math.round((totalLoaded / uploadFile.size) * 90)),
                loaded: totalLoaded,
                total: uploadFile.size,
                speedBps: speedBps,
                etaSec: speedBps > 0 ? Math.ceil(remaining / speedBps) : 0,
                chunkDone: doneCount,
                chunkTotal: totalChunks,
                message: 'Chunk ' + Math.min(totalChunks, doneCount + 1) + '/' + totalChunks,
            });
        }

        async function worker() {
            while (!aborted) {
                var myIdx = nextIdx++;
                if (myIdx >= totalChunks) return;
                var start = myIdx * realChunkSize;
                var end = Math.min(uploadFile.size, start + realChunkSize);
                var slice = uploadFile.slice(start, end);
                await uploadChunkWithRetry(uploadId, myIdx, slice, csrf, function (loadedBytes) {
                    chunkLoaded[myIdx] = Math.min(slice.size, loadedBytes);
                    emitChunkProgress();
                });
                chunkLoaded[myIdx] = slice.size;
                doneCount++;
                emitChunkProgress();
            }
        }

        try {
            var poolSize = Math.min(Number(cfg.concurrency || DEFAULT_CONCURRENCY), totalChunks);
            await Promise.all(
                Array.from({ length: poolSize }, function () {
                    return worker();
                })
            );

            onProgress({
                phase: 'finalizing',
                pct: 96,
                loaded: uploadFile.size,
                total: uploadFile.size,
                chunkDone: totalChunks,
                chunkTotal: totalChunks,
                message: 'Finalizing Edge Stream...',
            });

            var completeRes = await fetch('/api/upload.php?action=complete', {
                method: 'POST',
                credentials: 'same-origin',
                headers: headers,
                body: JSON.stringify({ upload_id: uploadId, content_hash: contentHash || undefined }),
            });
            var completeData = await completeRes.json().catch(function () {
                return {};
            });
            if (
                !completeRes.ok ||
                !completeData ||
                !completeData.success ||
                !(completeData.url || completeData.public_url)
            ) {
                throw new Error((completeData && completeData.message) || 'Could not finalize chunked upload.');
            }
            onProgress({
                phase: 'done',
                pct: 100,
                loaded: uploadFile.size,
                total: uploadFile.size,
                chunkDone: totalChunks,
                chunkTotal: totalChunks,
                message: 'Uploaded & Ready!',
            });
            var cUrl = completeData.url || completeData.public_url;
            if (!cfg.skipDeepOptimize && cUrl && typeof window.dtQueuePostSaveDeepOptimize === 'function') {
                window.dtQueuePostSaveDeepOptimize({
                    file_key: completeData.file_key || '',
                    name: completeData.filename || uploadFile.name,
                    url: cUrl,
                    size: completeData.size || completeData.size_bytes || uploadFile.size,
                    kind: contentType.indexOf('video/') === 0 ? 'video' : 'image',
                    ext: String(uploadFile.name || '')
                        .split('.')
                        .pop()
                        .toLowerCase(),
                    source: 'upload',
                    deletable: true,
                });
            }
            return { payload: completeData, opt: opt, meta: meta };
        } catch (err) {
            aborted = true;
            try {
                await fetch('/api/upload.php?action=abort', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: headers,
                    body: JSON.stringify({ upload_id: uploadId }),
                });
            } catch {}
            throw err;
        }
    };
})();

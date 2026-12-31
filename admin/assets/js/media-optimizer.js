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
    var VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'];
    var MAX_VIDEO_COMPRESS_BYTES = 60 * 1024 * 1024; // Hardware-friendly client compression cap (60 MB)
    var MAX_VIDEO_COMPRESS_SECONDS = 180; // Up to 3 min reels/product showcases
    var CHUNK_THRESHOLD_BYTES = 8 * 1024 * 1024; // Switch to parallel chunked upload above 8 MB
    var DEFAULT_CHUNK_SIZE = 4 * 1024 * 1024; // 4 MiB chunks: fast mobile uplink, Range 206 seek & safe Worker RAM
    var DEFAULT_CONCURRENCY = 3; // Balanced parallel chunks per video (3×4MB = 12MB peak in-flight)
    var DEFAULT_BATCH_CONCURRENCY = 2; // 2 simultaneous videos (2×3×4MB = 24MB safe under CF 128MB limit)
    var MAX_CHUNK_RETRIES = 4;

    function resolveAdaptiveConcurrency(explicitVal, fallback, maxCap) {
        var cap = Number(maxCap || 6);
        var exp = Number(explicitVal || 0);
        if (Number.isFinite(exp) && exp > 0) {
            return Math.max(1, Math.min(cap, Math.round(exp)));
        }
        var base = Number(fallback || DEFAULT_CONCURRENCY);
        try {
            var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
            if (conn) {
                var eff = String(conn.effectiveType || '').toLowerCase();
                if (conn.saveData || eff === '2g' || eff === 'slow-2g' || eff === '3g') {
                    return Math.max(1, Math.min(2, base));
                }
            }
        } catch (_e) {}
        return Math.max(1, Math.min(cap, base));
    }

    function isNonRetryableError(err) {
        var st = Number((err && err.status) || 0);
        return st >= 400 && st < 500 && st !== 408 && st !== 429;
    }

    async function fetchJsonWithRetry(url, fetchOpts, maxRetries, stepLabel) {
        var retries = Math.max(1, Number(maxRetries || 4));
        var label = stepLabel || 'Upload request';
        var lastErr = null;
        for (var attempt = 1; attempt <= retries; attempt++) {
            try {
                var res = await fetch(url, fetchOpts);
                var data = await res.json().catch(function () { return {}; });
                if (!res.ok) {
                    var msg = (data && data.message) || (res.status === 503 ? label + ' server busy (HTTP 503). Please retry.' : label + ' failed (HTTP ' + res.status + ')');
                    var httpErr = new Error(msg);
                    httpErr.status = res.status;
                    httpErr.data = data;
                    throw httpErr;
                }
                return { res: res, data: data };
            } catch (err) {
                lastErr = err;
                if (attempt >= retries || isNonRetryableError(err)) throw err;
                var st = Number((err && err.status) || 0);
                var baseDelay = st === 503 || st === 502 || st === 504 || st === 429 ? 700 : 400;
                var jitter = Math.floor(Math.random() * 250);
                await new Promise(function (r) { setTimeout(r, baseDelay * attempt * attempt + jitter); });
            }
        }
        throw lastErr || new Error(label + ' failed.');
    }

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
                var mbps = dur > 0 ? ((file.size * 8) / (dur * 1000000)) : 0;
                var resTag = Math.max(w, h) >= 2160 ? '4K' : Math.max(w, h) >= 1080 ? '1080p HD' : w > 0 ? h + 'p' : 'HD';
                var label = resTag + (dur > 0 ? ' • ' + Math.round(dur) + 's' : '') + (mbps > 0 ? ' • ' + mbps.toFixed(1) + ' Mbps' : '');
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
                        finish(new File([blob], base + '-poster.webp', { type: 'image/webp', lastModified: Date.now() }));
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

    function isVideoFile(file) {
        if (!file) return false;
        var mime = String(file.type || '').toLowerCase();
        var name = String(file.name || '').toLowerCase();
        return (
            mime.indexOf('video/') === 0 ||
            VIDEO_TYPES.indexOf(mime) !== -1 ||
            /\.(mp4|webm|mov|m4v)$/i.test(name)
        );
    }

    function pickBestVideoMime() {
        if (typeof window.MediaRecorder !== 'function' || typeof MediaRecorder.isTypeSupported !== 'function') {
            return { mime: '', ext: 'mp4', cleanMime: 'video/mp4' };
        }
        // Prefer H.264 MP4 when supported (universal iOS + Android + WhatsApp playback),
        // then VP9 WebM (best quality-per-MB), then VP8 WebM.
        var candidates = [
            { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', cleanMime: 'video/mp4' },
            { mime: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4', cleanMime: 'video/mp4' },
            { mime: 'video/mp4;codecs=avc1', ext: 'mp4', cleanMime: 'video/mp4' },
            { mime: 'video/webm;codecs=vp9,opus', ext: 'webm', cleanMime: 'video/webm' },
            { mime: 'video/webm;codecs=vp8,opus', ext: 'webm', cleanMime: 'video/webm' },
            { mime: 'video/webm;codecs=vp9', ext: 'webm', cleanMime: 'video/webm' },
            { mime: 'video/webm;codecs=vp8', ext: 'webm', cleanMime: 'video/webm' },
            { mime: 'video/webm', ext: 'webm', cleanMime: 'video/webm' },
        ];
        for (var i = 0; i < candidates.length; i++) {
            try {
                if (MediaRecorder.isTypeSupported(candidates[i].mime)) {
                    return candidates[i];
                }
            } catch (_e) {}
        }
        return { mime: '', ext: 'webm', cleanMime: 'video/webm' };
    }

    function getActiveVideoPreset(cfg) {
        var s =
            typeof window.dtGetDeepOptSettings === 'function'
                ? window.dtGetDeepOptSettings()
                : { preset: 'balanced', config: { videoMaxWidth: 1080, videoBitsPerSecond: 3200000 } };
        var sc = (s && s.config) || {};
        var maxShortEdge = Number((cfg && (cfg.maxWidth || cfg.videoMaxWidth)) || sc.videoMaxWidth || 1080);
        var videoBitsPerSecond = Number((cfg && cfg.videoBitsPerSecond) || sc.videoBitsPerSecond || 3200000);
        var audioBitsPerSecond = Number((cfg && cfg.audioBitsPerSecond) || (s.preset === 'ultra_light' ? 96000 : 128000));
        var fps = Number((cfg && cfg.fps) || 30);
        return {
            preset: s.preset || 'balanced',
            maxShortEdge: maxShortEdge,
            videoBitsPerSecond: videoBitsPerSecond,
            audioBitsPerSecond: audioBitsPerSecond,
            fps: fps,
        };
    }

    /**
     * Next-Level Client-Side Video Compressor (MP4 H.264 / VP9 WebM).
     * Keeps saree/zari sharpness high while slashing file size dramatically (typically 60-85% smaller).
     * Strictly non-destructive: skips if already ultra-light or output isn't at least 8% smaller.
     */
    window.dtCompressVideoFile = function (file, opts) {
        var cfg = opts || {};
        var onProgress = typeof cfg.onProgress === 'function' ? cfg.onProgress : function () {};
        var originalSize = (file && file.size) || 0;
        var unchanged = function (reason) {
            return {
                file: file,
                originalSize: originalSize,
                optimizedSize: originalSize,
                savedBytes: 0,
                savedPct: 0,
                optimized: false,
                skipped: true,
                reason: reason || 'already_optimal',
                kind: 'video',
                width: 0,
                height: 0,
            };
        };
        if (!file || originalSize <= 0 || typeof document === 'undefined') {
            return Promise.resolve(unchanged('invalid'));
        }
        if (originalSize > MAX_VIDEO_COMPRESS_BYTES) {
            return Promise.resolve(unchanged('too_large_for_browser_encode'));
        }
        if (originalSize < 350 * 1024 && !cfg.force) {
            return Promise.resolve(unchanged('already_tiny'));
        }
        var chosen = pickBestVideoMime();
        if (!chosen.mime) {
            return Promise.resolve(unchanged('codec_unavailable'));
        }
        var preset = getActiveVideoPreset(cfg);
        var minKeepRatio = Number(cfg.minRatio || 0.92); // Must be >= 8% smaller

        return new Promise(function (resolve) {
            var objUrl = URL.createObjectURL(file);
            var vid = document.createElement('video');
            vid.muted = true;
            vid.defaultMuted = true;
            vid.playsInline = true;
            vid.setAttribute('playsinline', '');
            vid.setAttribute('webkit-playsinline', '');
            vid.preload = 'auto';
            vid.crossOrigin = 'anonymous';

            var settled = false;
            var recorder = null;
            var chunks = [];
            var rafId = 0;
            var beatId = 0;
            var timer = null;

            function cleanup() {
                if (rafId) {
                    try { cancelAnimationFrame(rafId); } catch (_e) {}
                    rafId = 0;
                }
                if (beatId) {
                    try { clearInterval(beatId); } catch (_e) {}
                    beatId = 0;
                }
                if (timer) {
                    clearTimeout(timer);
                    timer = null;
                }
                try {
                    vid.pause();
                    vid.removeAttribute('src');
                    vid.load();
                } catch (_e) {}
                try {
                    URL.revokeObjectURL(objUrl);
                } catch (_e) {}
            }
            function finish(result) {
                if (settled) return;
                settled = true;
                cleanup();
                resolve(result);
            }

            timer = setTimeout(function () {
                try {
                    if (recorder && recorder.state !== 'inactive') recorder.stop();
                } catch (_e) {}
                finish(unchanged('encode_timeout'));
            }, 95000);

            vid.onloadedmetadata = function () {
                var vw = vid.videoWidth || 0;
                var vh = vid.videoHeight || 0;
                var dur = Number.isFinite(vid.duration) ? vid.duration : 0;
                if (!vw || !vh || dur <= 0 || dur > MAX_VIDEO_COMPRESS_SECONDS) {
                    return finish(unchanged('duration_out_of_range'));
                }

                // Dynamic timeout scales cleanly with real clip duration (max 4 min)
                if (timer) clearTimeout(timer);
                timer = setTimeout(function () {
                    try {
                        if (recorder && recorder.state !== 'inactive') recorder.stop();
                    } catch (_e) {}
                    finish(unchanged('encode_timeout'));
                }, Math.max(90000, Math.min(240000, Math.round(dur * 1800) + 30000)));

                var srcMbps = (originalSize * 8) / (dur * 1000000);
                var shortEdge = Math.min(vw, vh);
                // Smart skip if clip is already real-HD with clean bitrate (prevents quality loss / pixelation!)
                if (!cfg.force && shortEdge <= preset.maxShortEdge && srcMbps > 0 && srcMbps <= (preset.videoBitsPerSecond / 1000000) * 1.15 && originalSize <= 12 * 1024 * 1024) {
                    return finish(unchanged('already_low_bitrate'));
                }

                // Fit short edge to preset (e.g. 1080x1920 -> 720x1280 for crisp mobile Reels!)
                var scale = Math.min(1, preset.maxShortEdge / shortEdge);
                var cw = Math.max(2, Math.round((vw * scale) / 2) * 2);
                var ch = Math.max(2, Math.round((vh * scale) / 2) * 2);

                var canvas = document.createElement('canvas');
                canvas.width = cw;
                canvas.height = ch;
                var ctx = canvas.getContext('2d');
                if (!ctx || typeof canvas.captureStream !== 'function') {
                    return finish(unchanged('canvas_stream_unavailable'));
                }
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = 'high';

                var stream = canvas.captureStream(preset.fps);
                // Preserve real audio track cleanly when available
                try {
                    var vStream =
                        typeof vid.captureStream === 'function'
                            ? vid.captureStream()
                            : typeof vid.mozCaptureStream === 'function'
                            ? vid.mozCaptureStream()
                            : null;
                    if (vStream) {
                        vStream.getAudioTracks().forEach(function (track) {
                            try { stream.addTrack(track); } catch (_e) {}
                        });
                    }
                } catch (_e) {}

                var hasAudio = stream.getAudioTracks().length > 0;
                // Preserve real silk/zari sharpness: cap bloated sources while enforcing crisp minimum floor
                var targetBps = preset.videoBitsPerSecond;
                var minFloorBps = preset.maxShortEdge >= 1080 ? 2200000 : 1400000;
                if (srcMbps > 0) {
                    targetBps = Math.max(minFloorBps, Math.min(targetBps, Math.round(srcMbps * 1000000 * 0.78)));
                }

                try {
                    var recOpts = { mimeType: chosen.mime, videoBitsPerSecond: targetBps };
                    if (hasAudio) recOpts.audioBitsPerSecond = preset.audioBitsPerSecond;
                    recorder = new MediaRecorder(stream, recOpts);
                } catch (_e) {
                    return finish(unchanged('recorder_init_failed'));
                }

                recorder.ondataavailable = function (ev) {
                    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
                };
                recorder.onerror = function () {
                    finish(unchanged('recorder_error'));
                };
                recorder.onstop = function () {
                    var outBlob = new Blob(chunks, { type: chosen.cleanMime });
                    if (!outBlob.size || outBlob.size >= originalSize * minKeepRatio) {
                        return finish(unchanged('not_smaller'));
                    }
                    var savedBytes = Math.max(0, originalSize - outBlob.size);
                    var savedPct = Math.max(1, Math.round((savedBytes / originalSize) * 100));
                    var baseName = String(file.name || 'video').replace(/\.[^.]+$/, '');
                    var outFile = new File([outBlob], baseName + '.' + chosen.ext, {
                        type: chosen.cleanMime,
                        lastModified: Date.now(),
                    });
                    finish({
                        file: outFile,
                        blob: outBlob,
                        mime: chosen.cleanMime,
                        ext: chosen.ext,
                        originalSize: originalSize,
                        optimizedSize: outBlob.size,
                        oldSize: originalSize,
                        newSize: outBlob.size,
                        savedBytes: savedBytes,
                        savedPct: savedPct,
                        optimized: true,
                        skipped: false,
                        kind: 'video',
                        width: cw,
                        height: ch,
                    });
                };

                function paint() {
                    if (settled || vid.ended) return;
                    try { ctx.drawImage(vid, 0, 0, cw, ch); } catch (_e) {}
                    if (dur > 0) {
                        onProgress(Math.min(98, Math.round((vid.currentTime / dur) * 100)), cw + '×' + ch);
                    }
                }
                function loop() {
                    if (settled || vid.ended || vid.paused) return;
                    paint();
                    rafId = requestAnimationFrame(loop);
                }

                vid.onended = function () {
                    paint();
                    onProgress(99, cw + '×' + ch);
                    try {
                        if (recorder && recorder.state !== 'inactive') recorder.stop();
                    } catch (_e) {
                        finish(unchanged('stop_error'));
                    }
                };

                try {
                    // Paint initial frame so encoder never starts with black frame
                    paint();
                    recorder.start(400);
                } catch (_e) {
                    return finish(unchanged('start_failed'));
                }

                vid.play()
                    .then(function () {
                        loop();
                        // Heartbeat interval keeps frame capture alive even if mobile tab briefly throttles rAF
                        beatId = setInterval(paint, Math.round(1000 / preset.fps));
                    })
                    .catch(function () {
                        try {
                            if (recorder && recorder.state !== 'inactive') recorder.stop();
                        } catch (_e) {}
                        finish(unchanged('autoplay_blocked'));
                    });
            };
            vid.onerror = function () {
                finish(unchanged('video_decode_error'));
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

        if (isVideoFile(file)) {
            if (cfg.skipVideo) return unchanged;
            return await window.dtCompressVideoFile(file, cfg);
        }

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
                    var uErr = new Error((payload && payload.message) || 'Upload failed (HTTP ' + xhr.status + ')');
                    uErr.status = xhr.status;
                    return reject(uErr);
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

    async function uploadSingleWithRetry(file, csrf, onProgress) {
        var lastErr = null;
        for (var attempt = 1; attempt <= MAX_CHUNK_RETRIES; attempt++) {
            try {
                return await xhrSingleUpload(file, csrf, onProgress);
            } catch (err) {
                lastErr = err;
                if (attempt >= MAX_CHUNK_RETRIES || isNonRetryableError(err)) throw err;
                await new Promise(function (r) { setTimeout(r, 450 * attempt * attempt); });
            }
        }
        throw lastErr || new Error('Upload failed after retries.');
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
                    var cErr = new Error((payload && payload.message) || 'Chunk ' + (chunkIndex + 1) + ' failed (HTTP ' + xhr.status + ')');
                    cErr.status = xhr.status;
                    return reject(cErr);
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
                if (attempt < MAX_CHUNK_RETRIES && !isNonRetryableError(err)) {
                    if (typeof onChunkProgress === 'function') onChunkProgress(0);
                    await new Promise(function (r) {
                        setTimeout(r, 450 * attempt * attempt);
                    });
                } else {
                    break;
                }
            }
        }
        throw lastErr || new Error('Chunk upload failed after retries.');
    }

    var MAX_CLIENT_SHA256_BYTES = 16 * 1024 * 1024; // Cap pre-hash at 16 MB so large HD videos start streaming in <1s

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

        var isVid = isVideoFile(rawFile);
        var shouldCompressVideoInline = isVid && Boolean(cfg.compressVideo || (cfg.optimizeOpts && cfg.optimizeOpts.compressVideo));
        onProgress({
            phase: 'optimizing',
            pct: 2,
            loaded: 0,
            total: rawFile.size || 0,
            message: isVid
                ? (shouldCompressVideoInline ? 'Optimizing video (HD)...' : 'Starting fast HD video stream...')
                : 'Inspecting & optimizing...',
        });

        // Wave 229: Do NOT block video upload behind slow 1× real-time browser MediaRecorder encode by default.
        // Stream original real-HD video immediately in parallel 6 MB chunks unless explicitly forced.
        var inspectPromise = window.dtInspectMediaFile(rawFile);
        var optOpts = Object.assign({}, cfg.optimizeOpts || {}, isVid ? {
            skipVideo: !shouldCompressVideoInline,
            onProgress: function (vp, resTag) {
                onProgress({
                    phase: 'optimizing',
                    pct: Math.max(2, Math.min(28, 2 + Math.round(vp * 0.26))),
                    loaded: 0,
                    total: rawFile.size || 0,
                    message: 'Optimizing video ' + vp + '%' + (resTag ? ' (' + resTag + ')' : '') + '...',
                });
            },
        } : {});
        var skipInlineOpt = Boolean(cfg.skipOptimize || (isVid && !shouldCompressVideoInline));
        var opt = skipInlineOpt
            ? { file: rawFile, originalSize: rawFile.size, optimizedSize: rawFile.size, savedPct: 0, optimized: false }
            : await window.dtOptimizeMediaFile(rawFile, optOpts);
        var meta = await inspectPromise;
        var uploadFile = opt.file || rawFile;
        var contentType = inferMimeType(uploadFile);
        var videoAlreadyCompressed = isVid && Boolean(opt && opt.optimized);

        // Single-shot fast upload for <= 8 MB (with automatic transient retry)
        if (uploadFile.size <= CHUNK_THRESHOLD_BYTES) {
            var singlePayload = await uploadSingleWithRetry(uploadFile, csrf, onProgress);
            var isSingleDup = Boolean(singlePayload && (singlePayload.duplicate || singlePayload.deduplicated));
            onProgress({
                phase: 'done',
                pct: 100,
                loaded: uploadFile.size,
                total: uploadFile.size,
                message: isSingleDup ? 'Duplicate skipped — reused existing!' : 'Uploaded!',
            });
            var sUrl = singlePayload && (singlePayload.url || singlePayload.public_url);
            if (!isSingleDup && !cfg.skipDeepOptimize && !videoAlreadyCompressed && sUrl && typeof window.dtQueuePostSaveDeepOptimize === 'function') {
                window.dtQueuePostSaveDeepOptimize({
                    file_key: singlePayload.file_key || '',
                    name: singlePayload.filename || uploadFile.name,
                    url: sUrl,
                    size: singlePayload.size || singlePayload.size_bytes || uploadFile.size,
                    kind: contentType.indexOf('video/') === 0 ? 'video' : 'image',
                    ext: String(uploadFile.name || '').split('.').pop().toLowerCase(),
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
        var contentHash = cfg.skipHash ? '' : await computeFileSha256Hex(uploadFile);

        var initOutcome = await fetchJsonWithRetry(
            '/api/upload.php?action=init',
            {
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
            },
            MAX_CHUNK_RETRIES,
            'Upload init'
        );
        var initRes = initOutcome.res;
        var initData = initOutcome.data;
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
            var totalLoaded = chunkLoaded.reduce(function (a, b) { return a + b; }, 0);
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
            var poolSize = Math.min(resolveAdaptiveConcurrency(cfg.concurrency, DEFAULT_CONCURRENCY, 6), totalChunks);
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

            var completeOutcome = await fetchJsonWithRetry(
                '/api/upload.php?action=complete',
                {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: headers,
                    body: JSON.stringify({ upload_id: uploadId, content_hash: contentHash || undefined }),
                },
                MAX_CHUNK_RETRIES,
                'Upload finalize'
            );
            var completeRes = completeOutcome.res;
            var completeData = completeOutcome.data;
            if (!completeRes.ok || !completeData || !completeData.success || !(completeData.url || completeData.public_url)) {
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
            if (!cfg.skipDeepOptimize && !videoAlreadyCompressed && cUrl && typeof window.dtQueuePostSaveDeepOptimize === 'function') {
                window.dtQueuePostSaveDeepOptimize({
                    file_key: completeData.file_key || '',
                    name: completeData.filename || uploadFile.name,
                    url: cUrl,
                    size: completeData.size || completeData.size_bytes || uploadFile.size,
                    kind: contentType.indexOf('video/') === 0 ? 'video' : 'image',
                    ext: String(uploadFile.name || '').split('.').pop().toLowerCase(),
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

    /**
     * Bounded parallel multi-file / multi-video batch uploader (Wave 229).
     * Uploads up to `batchConcurrency` (default 3, adaptive 2 on slow/saveData) files at once
     * with per-file + aggregate progress callbacks and partial-failure resilience.
     */
    window.dtSmartUploadBatch = async function (fileList, opts) {
        var files = Array.from(fileList || []).filter(Boolean);
        var cfg = opts || {};
        var total = files.length;
        if (!total) return [];

        var batchConcurrency = Math.min(
            total,
            resolveAdaptiveConcurrency(cfg.batchConcurrency || cfg.maxConcurrentFiles, DEFAULT_BATCH_CONCURRENCY, 5)
        );
        var perFilePct = new Array(total).fill(0);
        var results = new Array(total);
        var nextIdx = 0;
        var doneCount = 0;
        var failCount = 0;

        function emitBatch() {
            if (typeof cfg.onBatchProgress !== 'function') return;
            var sum = 0;
            for (var i = 0; i < total; i++) sum += perFilePct[i];
            cfg.onBatchProgress({
                done: doneCount,
                failed: failCount,
                total: total,
                pct: Math.round(sum / total),
            });
        }

        async function runWorker() {
            while (true) {
                var idx = nextIdx++;
                if (idx >= total) return;
                var file = files[idx];
                if (typeof cfg.onFileStart === 'function') {
                    try { cfg.onFileStart(file, idx, total); } catch (_e) {}
                }
                var perFileOpts = Object.assign({}, cfg.uploadOpts || {}, {
                    csrfToken: cfg.csrfToken || (cfg.uploadOpts && cfg.uploadOpts.csrfToken),
                    skipDeepOptimize: cfg.skipDeepOptimize !== undefined ? cfg.skipDeepOptimize : (cfg.uploadOpts && cfg.uploadOpts.skipDeepOptimize),
                    compressVideo: cfg.compressVideo !== undefined ? cfg.compressVideo : (cfg.uploadOpts && cfg.uploadOpts.compressVideo),
                    onProgress: function (p) {
                        perFilePct[idx] = Math.max(0, Math.min(100, Number((p && p.pct) || 0)));
                        emitBatch();
                        if (typeof cfg.onFileProgress === 'function') {
                            try { cfg.onFileProgress(file, idx, p); } catch (_e) {}
                        }
                    },
                });
                try {
                    var uploadRes = await window.dtSmartUploadMedia(file, perFileOpts);
                    perFilePct[idx] = 100;
                    doneCount++;
                    results[idx] = { file: file, index: idx, ok: true, result: uploadRes, error: null };
                    if (typeof cfg.onFileDone === 'function') {
                        try { await cfg.onFileDone(file, idx, uploadRes); } catch (_e) {}
                    }
                    emitBatch();
                } catch (err) {
                    perFilePct[idx] = 100;
                    failCount++;
                    results[idx] = { file: file, index: idx, ok: false, result: null, error: err };
                    if (typeof cfg.onFileError === 'function') {
                        try { cfg.onFileError(file, idx, err); } catch (_e) {}
                    }
                    emitBatch();
                }
            }
        }

        await Promise.all(Array.from({ length: batchConcurrency }, function () { return runWorker(); }));
        return results;
    };
})();

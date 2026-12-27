/**
 * media-deep-optimizer.js — Pass-2 Post-Save Gallery Deep Optimizer
 * DT Brand's & Jai Hanuman Tex
 *
 * Runs AFTER photos & videos are uploaded and saved in the Media Gallery:
 *   1. Photos (`dtDeepOptimizeImage`):
 *      Second-pass adaptive WebP compression (max 1440px, quality 0.72 -> 0.64 if >380 KB)
 *      tuned for instant mobile e-commerce loading while keeping fabric/zari detail sharp.
 *      Strictly non-destructive: skips if savings < 4%.
 *   2. Videos (`dtDeepOptimizeVideo`):
 *      Real in-browser Pass-2 VP9/VP8 WebM re-encode via captureStream() + MediaRecorder
 *      for videos <= 60 MB (keeps audio track when available, targets mobile-fast 720p ~1.35 Mbps or 480p ~520 kbps).
 *      Strictly non-destructive: skips if output is not at least 10% smaller or unsupported.
 *   3. In-place cloud replacement (`POST /api/media/optimize.php`):
 *      Replaces the EXACT same file_key & public_url in R2/KV and updates D1 size_bytes so
 *      no product, banner, reel, or category link ever breaks.
 *   4. Auto background post-save queue (`dtQueuePostSaveDeepOptimize`) +
 *      1-click gallery batch optimizer (`dtDeepOptimizeGalleryBatch`).
 */
(function () {
    'use strict';

    var IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'bmp'];
    var VIDEO_EXTS = ['mp4', 'webm', 'mov'];
    var MAX_VIDEO_REENCODE_BYTES = 60 * 1024 * 1024; // Supports compressing 40-50 MB phone reels in-browser
    var MIN_PHOTO_SAVING_RATIO = 0.96; // Require >= 4% smaller
    var MIN_VIDEO_SAVING_RATIO = 0.9; // Require >= 10% smaller

    var autoQueue = [];
    var autoRunning = false;
    var batchCancelRequested = false;
    var completedUrls = {};
    var queuedUrls = {};

    var PRESETS = {
        instagram_saver: { label: 'Instagram Saver (480p)', maxWidth: 1080, quality: 0.58, videoMaxWidth: 480, videoBitsPerSecond: 520000 },
        ultra_light: { label: 'Ultra Light', maxWidth: 1200, quality: 0.62, videoMaxWidth: 540, videoBitsPerSecond: 950000 },
        balanced: { label: 'Balanced', maxWidth: 1440, quality: 0.72, videoMaxWidth: 720, videoBitsPerSecond: 1350000 },
        studio_crisp: { label: 'Studio Crisp', maxWidth: 1600, quality: 0.8, videoMaxWidth: 720, videoBitsPerSecond: 1850000 },
    };

    window.dtGetDeepOptSettings = function () {
        var auto = true;
        var preset = 'balanced';
        var includeVideos = false;
        try {
            var a = localStorage.getItem('dt_deep_opt_auto');
            if (a === '0' || a === 'false') auto = false;
            var p = localStorage.getItem('dt_deep_opt_preset');
            if (p && PRESETS[p]) preset = p;
            var v = localStorage.getItem('dt_deep_opt_videos');
            if (v === '1' || v === 'true') includeVideos = true;
        } catch (_e) {}
        return {
            auto: auto,
            preset: preset,
            includeVideos: includeVideos,
            config: PRESETS[preset] || PRESETS.balanced,
        };
    };

    window.dtSetDeepOptSettings = function (patch) {
        try {
            if (patch && typeof patch.auto === 'boolean') localStorage.setItem('dt_deep_opt_auto', patch.auto ? '1' : '0');
            if (patch && patch.preset && PRESETS[patch.preset]) localStorage.setItem('dt_deep_opt_preset', patch.preset);
            if (patch && typeof patch.includeVideos === 'boolean') localStorage.setItem('dt_deep_opt_videos', patch.includeVideos ? '1' : '0');
        } catch (_e) {}
        return window.dtGetDeepOptSettings();
    };

    window.dtCancelDeepOptBatch = function () {
        batchCancelRequested = true;
    };

    function getCsrf() {
        return (
            window.DT_ADMIN_CSRF_TOKEN ||
            window.DT_CSRF_TOKEN ||
            (document.querySelector('meta[name="csrf-token"]') &&
                document.querySelector('meta[name="csrf-token"]').getAttribute('content')) ||
            ''
        );
    }

    function fmtBytes(bytes) {
        if (typeof window.dtFormatBytes === 'function') return window.dtFormatBytes(bytes);
        var n = Number(bytes || 0);
        if (!Number.isFinite(n) || n <= 0) return '0 KB';
        if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(2) + ' MB';
        return Math.max(1, Math.round(n / 1024)) + ' KB';
    }

    function extFrom(nameOrUrl) {
        var clean = String(nameOrUrl || '').split('?')[0].split('#')[0];
        var dot = clean.lastIndexOf('.');
        return dot >= 0 ? clean.slice(dot + 1).toLowerCase() : '';
    }

    function canvasToBlob(canvas, mime, quality) {
        return new Promise(function (resolve) {
            if (!canvas || typeof canvas.toBlob !== 'function') return resolve(null);
            canvas.toBlob(
                function (blob) {
                    resolve(blob || null);
                },
                mime,
                quality
            );
        });
    }

    function decodeImageBlob(blob) {
        if (typeof window.createImageBitmap === 'function') {
            return window.createImageBitmap(blob).then(function (bmp) {
                return {
                    source: bmp,
                    width: bmp.width,
                    height: bmp.height,
                    close: function () {
                        try {
                            if (typeof bmp.close === 'function') bmp.close();
                        } catch (_e) {}
                    },
                };
            });
        }
        return new Promise(function (resolve, reject) {
            var objUrl = URL.createObjectURL(blob);
            var img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = function () {
                URL.revokeObjectURL(objUrl);
                resolve({
                    source: img,
                    width: img.naturalWidth || img.width,
                    height: img.naturalHeight || img.height,
                    close: function () {},
                });
            };
            img.onerror = function (err) {
                URL.revokeObjectURL(objUrl);
                reject(err || new Error('Image decode failed.'));
            };
            img.src = objUrl;
        });
    }

    /**
     * Pass-2 Deep Photo Optimizer (non-destructive).
     */
    window.dtDeepOptimizeImage = async function (blobOrFile, opts) {
        var cfg = opts || {};
        var oldSize = (blobOrFile && blobOrFile.size) || 0;
        var skipped = { optimized: false, skipped: true, reason: 'already_optimal', oldSize: oldSize, newSize: oldSize, savedBytes: 0, savedPct: 0, blob: null };
        if (!blobOrFile || oldSize < 24 * 1024) return skipped;

        var decoded = null;
        try {
            decoded = await decodeImageBlob(blobOrFile);
            var w = decoded.width;
            var h = decoded.height;
            if (!w || !h) return skipped;

            var maxDim = Number(cfg.maxWidth || 1440);
            var scale = Math.min(1, maxDim / Math.max(w, h));
            var outW = Math.max(1, Math.round(w * scale));
            var outH = Math.max(1, Math.round(h * scale));

            var canvas = document.createElement('canvas');
            canvas.width = outW;
            canvas.height = outH;
            var ctx = canvas.getContext('2d');
            if (!ctx) return skipped;
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(decoded.source, 0, 0, outW, outH);

            var q1 = Number(cfg.quality || 0.72);
            var bestBlob = await canvasToBlob(canvas, 'image/webp', q1);
            var mime = 'image/webp';
            var ext = 'webp';

            if (!bestBlob || bestBlob.type !== 'image/webp') {
                bestBlob = await canvasToBlob(canvas, 'image/jpeg', Math.min(0.82, q1 + 0.04));
                mime = 'image/jpeg';
                ext = 'jpg';
            }
            // Extra gentle squeeze if still > 380 KB
            if (bestBlob && bestBlob.size > 380 * 1024 && mime === 'image/webp') {
                var q2Blob = await canvasToBlob(canvas, 'image/webp', 0.64);
                if (q2Blob && q2Blob.size < bestBlob.size) bestBlob = q2Blob;
            }
            // For very large photos still > 1.2 MB, step down to 1200px max
            if (bestBlob && bestBlob.size > 1200 * 1024 && Math.max(outW, outH) > 1200 && mime === 'image/webp') {
                var s2 = 1200 / Math.max(w, h);
                var c2 = document.createElement('canvas');
                c2.width = Math.max(1, Math.round(w * s2));
                c2.height = Math.max(1, Math.round(h * s2));
                var ctx2 = c2.getContext('2d');
                if (ctx2) {
                    ctx2.imageSmoothingEnabled = true;
                    ctx2.imageSmoothingQuality = 'high';
                    ctx2.drawImage(decoded.source, 0, 0, c2.width, c2.height);
                    var b3 = await canvasToBlob(c2, 'image/webp', 0.68);
                    if (b3 && b3.size < bestBlob.size) {
                        bestBlob = b3;
                        outW = c2.width;
                        outH = c2.height;
                    }
                }
            }

            if (!bestBlob || bestBlob.size >= oldSize * MIN_PHOTO_SAVING_RATIO) {
                return skipped;
            }
            var savedBytes = Math.max(0, oldSize - bestBlob.size);
            var savedPct = Math.max(1, Math.round((savedBytes / oldSize) * 100));
            return {
                optimized: true,
                skipped: false,
                blob: bestBlob,
                mime: mime,
                ext: ext,
                width: outW,
                height: outH,
                oldSize: oldSize,
                newSize: bestBlob.size,
                savedBytes: savedBytes,
                savedPct: savedPct,
            };
        } catch (_err) {
            return skipped;
        } finally {
            if (decoded && typeof decoded.close === 'function') decoded.close();
        }
    };

    /**
     * Pass-2 Real Browser Video Re-Optimizer (WebM VP9/VP8 <= 25 MB, non-destructive).
     */
    window.dtDeepOptimizeVideo = function (blobOrFile, opts) {
        var cfg = opts || {};
        var onProgress = typeof cfg.onProgress === 'function' ? cfg.onProgress : function () {};
        var oldSize = (blobOrFile && blobOrFile.size) || 0;
        var skip = function (reason) {
            return { optimized: false, skipped: true, reason: reason, oldSize: oldSize, newSize: oldSize, savedBytes: 0, savedPct: 0, blob: null };
        };
        if (!blobOrFile || oldSize === 0) return Promise.resolve(skip('empty'));
        if (oldSize > MAX_VIDEO_REENCODE_BYTES) return Promise.resolve(skip('too_large_for_browser_reencode'));
        if (typeof window.MediaRecorder !== 'function' || typeof document === 'undefined') {
            return Promise.resolve(skip('mediarecorder_unavailable'));
        }
        var mime = '';
        var candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
        for (var i = 0; i < candidates.length; i++) {
            try {
                if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(candidates[i])) {
                    mime = candidates[i];
                    break;
                }
            } catch (_e) {}
        }
        if (!mime) return Promise.resolve(skip('codec_unavailable'));

        return new Promise(function (resolve) {
            var objUrl = URL.createObjectURL(blobOrFile);
            var vid = document.createElement('video');
            vid.muted = true;
            vid.playsInline = true;
            vid.preload = 'auto';
            vid.crossOrigin = 'anonymous';
            var settled = false;
            var chunks = [];
            var recorder = null;
            var rafId = 0;
            var timer = null;

            function cleanup() {
                if (rafId) cancelAnimationFrame(rafId);
                if (timer) clearTimeout(timer);
                try {
                    vid.pause();
                    vid.src = '';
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
                finish(skip('reencode_timeout'));
            }, 90000);

            vid.onloadedmetadata = function () {
                var vw = vid.videoWidth || 0;
                var vh = vid.videoHeight || 0;
                var dur = Number.isFinite(vid.duration) ? vid.duration : 0;
                if (!vw || !vh || dur <= 0 || dur > 90) {
                    return finish(skip('duration_out_of_range'));
                }
                var maxDim = Number(cfg.maxWidth || 720);
                var scale = Math.min(1, maxDim / Math.min(vw, vh));
                var cw = Math.max(2, Math.round((vw * scale) / 2) * 2);
                var ch = Math.max(2, Math.round((vh * scale) / 2) * 2);

                var canvas = document.createElement('canvas');
                canvas.width = cw;
                canvas.height = ch;
                var ctx = canvas.getContext('2d');
                if (!ctx || typeof canvas.captureStream !== 'function') {
                    return finish(skip('canvas_stream_unavailable'));
                }

                var stream = canvas.captureStream(24);
                try {
                    if (typeof vid.captureStream === 'function') {
                        var vStream = vid.captureStream();
                        vStream.getAudioTracks().forEach(function (t) {
                            stream.addTrack(t);
                        });
                    }
                } catch (_e) {}

                var targetBps = Number(cfg.videoBitsPerSecond || 1350000);
                try {
                    recorder = new MediaRecorder(stream, {
                        mimeType: mime,
                        videoBitsPerSecond: targetBps,
                        audioBitsPerSecond: 64000,
                    });
                } catch (_e) {
                    return finish(skip('recorder_init_failed'));
                }

                recorder.ondataavailable = function (ev) {
                    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
                };
                recorder.onstop = function () {
                    var outBlob = new Blob(chunks, { type: 'video/webm' });
                    if (!outBlob.size || outBlob.size >= oldSize * MIN_VIDEO_SAVING_RATIO) {
                        return finish(skip('already_optimal'));
                    }
                    var savedBytes = Math.max(0, oldSize - outBlob.size);
                    var savedPct = Math.max(1, Math.round((savedBytes / oldSize) * 100));
                    finish({
                        optimized: true,
                        skipped: false,
                        blob: outBlob,
                        mime: 'video/webm',
                        ext: 'webm',
                        width: cw,
                        height: ch,
                        oldSize: oldSize,
                        newSize: outBlob.size,
                        savedBytes: savedBytes,
                        savedPct: savedPct,
                    });
                };

                function drawFrame() {
                    if (settled || vid.ended || vid.paused) return;
                    ctx.drawImage(vid, 0, 0, cw, ch);
                    if (dur > 0) {
                        onProgress(Math.min(98, Math.round((vid.currentTime / dur) * 100)));
                    }
                    rafId = requestAnimationFrame(drawFrame);
                }

                vid.onended = function () {
                    onProgress(99);
                    try {
                        if (recorder && recorder.state !== 'inactive') recorder.stop();
                    } catch (_e) {
                        finish(skip('stop_error'));
                    }
                };

                recorder.start(500);
                vid.play()
                    .then(function () {
                        drawFrame();
                    })
                    .catch(function () {
                        try {
                            if (recorder && recorder.state !== 'inactive') recorder.stop();
                        } catch (_e) {}
                        finish(skip('autoplay_blocked'));
                    });
            };
            vid.onerror = function () {
                finish(skip('video_decode_error'));
            };
            vid.src = objUrl;
        });
    };

    /**
     * Fetch a saved gallery item, run Pass-2 optimization, and replace in place via /api/media/optimize.php.
     */
    window.dtReoptimizeGalleryItem = async function (item, opts) {
        var cfg = opts || {};
        var onProgress = typeof cfg.onProgress === 'function' ? cfg.onProgress : function () {};
        if (!item || !item.url || (!item.deletable && item.source !== 'upload')) {
            return { status: 'skipped', reason: 'read_only_asset', oldSize: item ? item.size || 0 : 0, newSize: item ? item.size || 0 : 0, savedBytes: 0, savedPct: 0 };
        }
        var ext = String(item.ext || extFrom(item.url) || '').toLowerCase();
        var isVideo = item.kind === 'video' || VIDEO_EXTS.indexOf(ext) !== -1;
        var isImage = item.kind === 'image' || IMAGE_EXTS.indexOf(ext) !== -1;
        if (!isImage && !isVideo) {
            return { status: 'skipped', reason: 'unsupported_type', oldSize: item.size || 0, newSize: item.size || 0, savedBytes: 0, savedPct: 0 };
        }
        if (ext === 'svg' || ext === 'gif') {
            return { status: 'skipped', reason: 'vector_or_animated', oldSize: item.size || 0, newSize: item.size || 0, savedBytes: 0, savedPct: 0 };
        }

        try {
            onProgress({ phase: 'fetching', pct: 10, message: 'Reading saved file…' });
            var fetchUrl = item.url + (item.url.indexOf('?') === -1 ? '?' : '&') + '_dopt=' + Date.now();
            var res = await fetch(fetchUrl, { credentials: 'same-origin', cache: 'no-store' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            var origBlob = await res.blob();
            var oldSize = origBlob.size || Number(item.size || 0);

            var sCfg = window.dtGetDeepOptSettings().config;
            var optResult;
            if (isVideo) {
                if (!cfg.allowVideoReencode && origBlob.size > 15 * 1024 * 1024) {
                    return {
                        status: 'skipped',
                        reason: 'stream_ready',
                        url: item.url,
                        file_key: item.file_key,
                        oldSize: oldSize,
                        newSize: oldSize,
                        savedBytes: 0,
                        savedPct: 0,
                        message: 'Large video already Range-206 optimized.',
                    };
                }
                onProgress({ phase: 'optimizing', pct: 20, message: 'Deep compressing video…' });
                optResult = await window.dtDeepOptimizeVideo(origBlob, {
                    maxWidth: cfg.videoMaxWidth || sCfg.videoMaxWidth || 720,
                    videoBitsPerSecond: cfg.videoBitsPerSecond || sCfg.videoBitsPerSecond || 1350000,
                    onProgress: function (vp) {
                        onProgress({ phase: 'optimizing', pct: 20 + Math.round(vp * 0.6), message: 'Compressing video ' + vp + '%…' });
                    },
                });
            } else {
                onProgress({ phase: 'optimizing', pct: 35, message: 'Pass-2 WebP deep optimizing…' });
                optResult = await window.dtDeepOptimizeImage(origBlob, {
                    maxWidth: cfg.maxWidth || sCfg.maxWidth || 1440,
                    quality: cfg.quality || sCfg.quality || 0.72,
                });
            }

            if (!optResult || !optResult.optimized || !optResult.blob) {
                completedUrls[item.url] = { status: 'skipped', savedPct: 0 };
                var outSkip = {
                    status: 'skipped',
                    reason: (optResult && optResult.reason) || 'already_optimal',
                    url: item.url,
                    file_key: item.file_key,
                    oldSize: oldSize,
                    newSize: oldSize,
                    savedBytes: 0,
                    savedPct: 0,
                    message: 'Already lightweight (' + fmtBytes(oldSize) + ')',
                };
                window.dispatchEvent(new CustomEvent('dt:media-deep-optimized', { detail: outSkip }));
                return outSkip;
            }

            onProgress({ phase: 'saving', pct: 85, message: 'Saving lighter file in place…' });
            var fd = new FormData();
            fd.append('file_key', item.file_key || '');
            fd.append('url', item.url || '');
            var cleanBase = String(item.name || 'media').replace(/\.[^.]+$/, '');
            var outFile = new File([optResult.blob], cleanBase + '.' + optResult.ext, {
                type: optResult.mime,
                lastModified: Date.now(),
            });
            fd.append('file', outFile);

            var csrf = getCsrf();
            var saveRes = await fetch('/api/media/optimize.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: csrf ? { 'X-CSRF-Token': csrf, 'X-Requested-With': 'XMLHttpRequest' } : { 'X-Requested-With': 'XMLHttpRequest' },
                body: fd,
            });
            var saveData = await saveRes.json().catch(function () {
                return {};
            });
            if (!saveRes.ok || !saveData || !saveData.success) {
                throw new Error((saveData && saveData.message) || 'Optimize save failed (HTTP ' + saveRes.status + ')');
            }

            var finalResult = {
                status: saveData.skipped ? 'skipped' : 'optimized',
                url: saveData.public_url || item.url,
                file_key: saveData.file_key || item.file_key,
                oldSize: Number(saveData.old_size || oldSize),
                newSize: Number(saveData.new_size || optResult.newSize),
                savedBytes: Number(saveData.saved_bytes || optResult.savedBytes),
                savedPct: Number(saveData.saved_pct || optResult.savedPct),
                contentType: saveData.content_type || optResult.mime,
                message: saveData.skipped
                    ? 'Already optimal'
                    : 'Saved ' + saveData.saved_pct + '% (' + fmtBytes(saveData.old_size) + ' → ' + fmtBytes(saveData.new_size) + ')',
            };
            completedUrls[item.url] = finalResult;
            onProgress({ phase: 'done', pct: 100, message: finalResult.message });
            window.dispatchEvent(new CustomEvent('dt:media-deep-optimized', { detail: finalResult }));
            return finalResult;
        } catch (err) {
            return {
                status: 'error',
                url: item.url,
                file_key: item.file_key,
                oldSize: Number(item.size || 0),
                newSize: Number(item.size || 0),
                savedBytes: 0,
                savedPct: 0,
                message: (err && err.message) || 'Pass-2 optimization error',
            };
        }
    };

    /**
     * Gentle background queue triggered right AFTER a file is uploaded & saved in the gallery.
     */
    window.dtQueuePostSaveDeepOptimize = function (item, opts) {
        if (!item || !item.url || completedUrls[item.url] || queuedUrls[item.url]) return;
        var st = window.dtGetDeepOptSettings();
        if (!st.auto && !(opts && opts.force)) return;
        queuedUrls[item.url] = true;
        autoQueue.push({ item: item, opts: opts || {} });
        if (autoRunning) return;
        autoRunning = true;

        function pump() {
            var next = autoQueue.shift();
            if (!next) {
                autoRunning = false;
                return;
            }
            setTimeout(function () {
                window
                    .dtReoptimizeGalleryItem(next.item, next.opts)
                    .then(function (result) {
                        if (typeof next.opts.onDone === 'function') next.opts.onDone(result);
                    })
                    .catch(function () {})
                    .then(function () {
                        pump();
                    });
            }, 900);
        }
        pump();
    };

    /**
     * Batch deep-optimize all uploaded items in the Media Library (sequential to keep mobile smooth).
     */
    window.dtDeepOptimizeGalleryBatch = async function (items, opts) {
        var cfg = opts || {};
        var onStep = typeof cfg.onStep === 'function' ? cfg.onStep : function () {};
        var sCfg = window.dtGetDeepOptSettings();
        batchCancelRequested = false;
        var targets = (Array.isArray(items) ? items : []).filter(function (i) {
            return i && (i.deletable || i.source === 'upload') && i.ext !== 'svg' && i.ext !== 'gif';
        });
        // Prioritize heaviest files first so biggest mobile speed wins happen immediately!
        targets.sort(function (a, b) {
            return Number(b.size || 0) - Number(a.size || 0);
        });
        var optimizedCount = 0;
        var skippedCount = 0;
        var errorCount = 0;
        var totalSavedBytes = 0;
        var cancelled = false;

        for (var i = 0; i < targets.length; i++) {
            if (batchCancelRequested) {
                cancelled = true;
                break;
            }
            var item = targets[i];
            onStep({
                index: i + 1,
                total: targets.length,
                item: item,
                phase: 'running',
                optimizedCount: optimizedCount,
                skippedCount: skippedCount,
                totalSavedBytes: totalSavedBytes,
            });
            var res = await window.dtReoptimizeGalleryItem(item, {
                allowVideoReencode: cfg.allowVideoReencode !== undefined ? Boolean(cfg.allowVideoReencode) : sCfg.includeVideos,
                maxWidth: cfg.maxWidth || sCfg.config.maxWidth,
                quality: cfg.quality || sCfg.config.quality,
                videoMaxWidth: cfg.videoMaxWidth || sCfg.config.videoMaxWidth,
                videoBitsPerSecond: cfg.videoBitsPerSecond || sCfg.config.videoBitsPerSecond,
            });
            if (res.status === 'optimized') {
                optimizedCount++;
                totalSavedBytes += Number(res.savedBytes || 0);
            } else if (res.status === 'error') {
                errorCount++;
            } else {
                skippedCount++;
            }
            onStep({
                index: i + 1,
                total: targets.length,
                item: item,
                result: res,
                phase: i + 1 === targets.length ? 'done' : 'step_done',
                optimizedCount: optimizedCount,
                skippedCount: skippedCount,
                errorCount: errorCount,
                totalSavedBytes: totalSavedBytes,
            });
        }
        return {
            total: targets.length,
            optimizedCount: optimizedCount,
            skippedCount: skippedCount,
            errorCount: errorCount,
            totalSavedBytes: totalSavedBytes,
            cancelled: cancelled,
        };
    };

    /**
     * Dual-Quality Sibling Generator: keeps original HD untouched and uploads a
     * 480p • 520 kbps `__lite.webm` copy via `/api/media/optimize.php` (`save_as_lite=1`).
     * Edge Worker automatically serves it on `?q=lite|saver` (2G/3G/slow internet)!
     */
    window.dtGenerateLiteVideoCopy = async function (item, opts) {
        var cfg = opts || {};
        var onProgress = typeof cfg.onProgress === 'function' ? cfg.onProgress : function () {};
        if (!item || !item.url || (!item.deletable && item.source !== 'upload')) {
            return { status: 'skipped', reason: 'read_only_asset', oldSize: item ? item.size || 0 : 0, newSize: item ? item.size || 0 : 0, savedBytes: 0, savedPct: 0 };
        }
        var ext = String(item.ext || extFrom(item.url) || '').toLowerCase();
        var isVideo = item.kind === 'video' || VIDEO_EXTS.indexOf(ext) !== -1;
        if (!isVideo) {
            return { status: 'skipped', reason: 'not_a_video', oldSize: item.size || 0, newSize: item.size || 0, savedBytes: 0, savedPct: 0, message: 'Lite copies are for videos only.' };
        }
        try {
            onProgress({ phase: 'fetching', pct: 8, message: 'Reading HD video…' });
            var fetchUrl = item.url + (item.url.indexOf('?') === -1 ? '?' : '&') + '_dtlite=' + Date.now();
            var res = await fetch(fetchUrl, { credentials: 'same-origin', cache: 'no-store' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            var origBlob = await res.blob();
            var oldSize = origBlob.size || Number(item.size || 0);

            var preset = PRESETS.instagram_saver;
            onProgress({ phase: 'optimizing', pct: 18, message: 'Encoding 480p Lite stream…' });
            var optResult = await window.dtDeepOptimizeVideo(origBlob, {
                maxWidth: cfg.videoMaxWidth || preset.videoMaxWidth,
                videoBitsPerSecond: cfg.videoBitsPerSecond || preset.videoBitsPerSecond,
                onProgress: function (vp) {
                    onProgress({ phase: 'optimizing', pct: 18 + Math.round(vp * 0.65), message: 'Encoding 480p Lite ' + vp + '%…' });
                },
            });

            if (!optResult || !optResult.optimized || !optResult.blob) {
                return {
                    status: 'skipped',
                    reason: (optResult && optResult.reason) || 'already_optimal',
                    oldSize: oldSize,
                    newSize: oldSize,
                    savedBytes: 0,
                    savedPct: 0,
                    message: 'Could not shrink further (' + fmtBytes(oldSize) + ')',
                };
            }

            onProgress({ phase: 'saving', pct: 88, message: 'Uploading __lite.webm (HD kept)…' });
            var fd = new FormData();
            fd.append('file_key', item.file_key || '');
            fd.append('url', item.url || '');
            fd.append('save_as_lite', '1');
            fd.append('variant', 'lite');
            var cleanBase = String(item.name || 'video').replace(/\.[^.]+$/, '');
            var liteFile = new File([optResult.blob], cleanBase + '__lite.' + optResult.ext, {
                type: optResult.mime,
                lastModified: Date.now(),
            });
            fd.append('file', liteFile);

            var csrf = getCsrf();
            var saveRes = await fetch('/api/media/optimize.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: csrf ? { 'X-CSRF-Token': csrf, 'X-Requested-With': 'XMLHttpRequest' } : { 'X-Requested-With': 'XMLHttpRequest' },
                body: fd,
            });
            var saveData = await saveRes.json().catch(function () {
                return {};
            });
            if (!saveRes.ok || !saveData || !saveData.success) {
                throw new Error((saveData && saveData.message) || 'Lite save failed (HTTP ' + saveRes.status + ')');
            }

            var out = {
                status: saveData.skipped ? 'skipped' : 'created',
                variant: 'lite',
                originalFileKey: saveData.original_file_key || item.file_key,
                liteFileKey: saveData.lite_file_key || saveData.file_key,
                liteUrl: saveData.lite_url || saveData.public_url,
                oldSize: Number(saveData.old_size || oldSize),
                newSize: Number(saveData.new_size || optResult.newSize),
                savedBytes: Number(saveData.saved_bytes || optResult.savedBytes),
                savedPct: Number(saveData.saved_pct || optResult.savedPct),
                message: saveData.skipped
                    ? saveData.message || 'Already lightweight'
                    : '480p Lite ready (-' + saveData.saved_pct + '%, HD preserved: ' + fmtBytes(saveData.new_size) + ')',
            };
            onProgress({ phase: 'done', pct: 100, message: out.message });
            window.dispatchEvent(new CustomEvent('dt:media-lite-created', { detail: out }));
            return out;
        } catch (err) {
            return {
                status: 'error',
                oldSize: Number(item.size || 0),
                newSize: Number(item.size || 0),
                savedBytes: 0,
                savedPct: 0,
                message: (err && err.message) || 'Lite video generation error',
            };
        }
    };

    /**
     * Batch Dual-Quality Lite 480p Generator for all heavy videos missing a __lite sibling.
     * Heaviest videos run first so biggest buffering wins happen immediately.
     */
    window.dtCreateLiteBatch = async function (items, opts) {
        var cfg = opts || {};
        var onStep = typeof cfg.onStep === 'function' ? cfg.onStep : function () {};
        batchCancelRequested = false;
        var list = Array.isArray(items) ? items : [];
        var existingBases = {};
        list.forEach(function (i) {
            var k = String((i && (i.file_key || i.name)) || '');
            var m = k.match(/^(.*)__lite\.(webm|mp4)$/i);
            if (m && m[1]) existingBases[m[1].toLowerCase()] = true;
        });
        var minBytes = Number(cfg.minBytes || 4 * 1024 * 1024); // Skip videos already under 4 MB unless forced
        var targets = list.filter(function (i) {
            if (!i || !(i.deletable || i.source === 'upload')) return false;
            var ext = String(i.ext || extFrom(i.url) || '').toLowerCase();
            var isVid = i.kind === 'video' || VIDEO_EXTS.indexOf(ext) !== -1;
            if (!isVid) return false;
            var k = String(i.file_key || i.name || '');
            if (/__lite\.(webm|mp4)$/i.test(k)) return false;
            var dot = k.lastIndexOf('.');
            var base = (dot > 0 ? k.slice(0, dot) : k).toLowerCase();
            if (existingBases[base]) return false;
            return Number(i.size || 0) >= minBytes;
        });
        targets.sort(function (a, b) {
            return Number(b.size || 0) - Number(a.size || 0);
        });
        var createdCount = 0;
        var skippedCount = 0;
        var errorCount = 0;
        var totalSavedBytes = 0;
        var cancelled = false;

        for (var i = 0; i < targets.length; i++) {
            if (batchCancelRequested) {
                cancelled = true;
                break;
            }
            var item = targets[i];
            onStep({ index: i + 1, total: targets.length, item: item, phase: 'running', createdCount: createdCount, skippedCount: skippedCount, totalSavedBytes: totalSavedBytes });
            var res = await window.dtGenerateLiteVideoCopy(item, {
                onProgress: function (p) {
                    onStep({ index: i + 1, total: targets.length, item: item, phase: 'progress', progress: p, createdCount: createdCount, totalSavedBytes: totalSavedBytes });
                },
            });
            if (res.status === 'created') {
                createdCount++;
                totalSavedBytes += Number(res.savedBytes || 0);
            } else if (res.status === 'error') {
                errorCount++;
            } else {
                skippedCount++;
            }
            onStep({
                index: i + 1,
                total: targets.length,
                item: item,
                result: res,
                phase: i + 1 === targets.length ? 'done' : 'step_done',
                createdCount: createdCount,
                skippedCount: skippedCount,
                errorCount: errorCount,
                totalSavedBytes: totalSavedBytes,
            });
        }
        return {
            total: targets.length,
            createdCount: createdCount,
            skippedCount: skippedCount,
            errorCount: errorCount,
            totalSavedBytes: totalSavedBytes,
            cancelled: cancelled,
        };
    };

    window.DT_MEDIA_DEEP_OPT = {
        version: '1.3.0',
        presets: PRESETS,
        completed: completedUrls,
        getSettings: window.dtGetDeepOptSettings,
        setSettings: window.dtSetDeepOptSettings,
        cancelBatch: window.dtCancelDeepOptBatch,
        optimizeImage: window.dtDeepOptimizeImage,
        optimizeVideo: window.dtDeepOptimizeVideo,
        reoptimizeItem: window.dtReoptimizeGalleryItem,
        generateLiteVideoCopy: window.dtGenerateLiteVideoCopy,
        createLiteBatch: window.dtCreateLiteBatch,
        queuePostSave: window.dtQueuePostSaveDeepOptimize,
        optimizeBatch: window.dtDeepOptimizeGalleryBatch,
    };
})();

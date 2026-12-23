/**
 * media-optimizer.js — Automatic Client-Side Image Optimization Helper
 * DT Brand's & Jai Hanuman Tex
 *
 * Optimizes large photos (JPEG/PNG/WebP/AVIF/BMP) right in the browser BEFORE
 * uploading: downscales only when wider than maxWidth (default 1920px) using
 * high-quality smoothing and re-encodes as crisp WebP (quality 0.85, falling
 * back to JPEG 0.86). Keeps whichever file is smaller so tiny assets never bloat.
 *
 * Animated GIFs and video files are passed through untouched (browser runtime
 * cannot perform ffmpeg video transcoding).
 */
(function () {
    'use strict';

    var OPTIMIZABLE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif', 'image/bmp'];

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
        if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(2) + ' MB';
        return Math.max(1, Math.round(n / 1024)) + ' KB';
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
        // Skip tiny images (< 80 KB) that are already lightweight
        if (originalSize > 0 && originalSize < 80 * 1024 && !cfg.force) {
            return unchanged;
        }

        var maxWidth = Number(cfg.maxWidth || 1920);
        var maxHeight = Number(cfg.maxHeight || 1920);
        var quality = Number(cfg.quality || 0.85);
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
                } catch {
                    /* ignore */
                }
            }
        }
    };
})();

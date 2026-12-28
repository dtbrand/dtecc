/**
 * media-dedupe.js — Smart Duplicate Photo & Video Auto-Cleaner
 * DT Brand's & Jai Hanuman Tex
 *
 * Detects & safely removes duplicate photos and videos in the Admin Media Gallery:
 *   1. Exact SHA-256 byte hash duplicates (server-stored + client-computed fallback).
 *   2. Perceptual visual duplicates (`mode: 'smart'`):
 *      - Photos: 9x8 luminance dHash (64-bit) + avg RGB color guard + aspect ratio guard.
 *        Catches renamed, re-encoded, resized, or Pass-2 WebP vs JPG duplicates.
 *      - Videos: sampled frame (25% duration) 9x8 dHash + avg RGB + duration (+/-0.6s).
 *        Catches duplicate or re-compressed MP4 / WebM / MOV reels & draping videos.
 *   3. Canonical "Keep Best" selection:
 *      Highest live product/banner usage -> modern optimized format (WebP/WebM/MP4)
 *      -> smallest non-zero file size -> oldest upload id/timestamp.
 *   4. Zero-broken-link server cleanup (`POST /api/media/dedupe.php`):
 *      Remaps all live DB references (`products`, `product_variants`, `banners`,
 *      `categories`, `subcategories`, `brands`, `curated_collections`, `seo_metadata`)
 *      to the canonical URL before permanently deleting duplicate blobs/chunks.
 */
(function () {
    'use strict';

    var MAX_HASH_FETCH_BYTES = 25 * 1024 * 1024;
    var cancelRequested = false;

    function getCsrf() {
        return (
            window.DT_ADMIN_CSRF_TOKEN ||
            window.DT_CSRF_TOKEN ||
            (document.querySelector('meta[name="csrf-token"]') &&
                document.querySelector('meta[name="csrf-token"]').getAttribute('content')) ||
            ''
        );
    }

    function fmtBytes(b) {
        var n = Number(b || 0);
        if (!Number.isFinite(n) || n <= 0) return '0 B';
        if (n >= 1048576) return (n / 1048576).toFixed(2) + ' MB';
        return Math.max(1, Math.round(n / 1024)) + ' KB';
    }

    window.dtGetDedupeSettings = function () {
        var auto = true;
        var mode = 'smart';
        var remapRefs = true;
        try {
            var a = localStorage.getItem('dt_dedupe_auto');
            if (a === '0' || a === 'false') auto = false;
            var m = localStorage.getItem('dt_dedupe_mode');
            if (m === 'exact' || m === 'smart') mode = m;
            var r = localStorage.getItem('dt_dedupe_remap');
            if (r === '0' || r === 'false') remapRefs = false;
        } catch (_e) {}
        return { auto: auto, mode: mode, remapRefs: remapRefs };
    };

    window.dtSetDedupeSettings = function (patch) {
        try {
            if (patch && typeof patch.auto === 'boolean')
                localStorage.setItem('dt_dedupe_auto', patch.auto ? '1' : '0');
            if (patch && (patch.mode === 'exact' || patch.mode === 'smart'))
                localStorage.setItem('dt_dedupe_mode', patch.mode);
            if (patch && typeof patch.remapRefs === 'boolean')
                localStorage.setItem('dt_dedupe_remap', patch.remapRefs ? '1' : '0');
        } catch (_e) {}
        return window.dtGetDedupeSettings();
    };

    window.dtCancelDedupeScan = function () {
        cancelRequested = true;
    };

    function hexHamming(a, b) {
        if (!a || !b || a.length !== b.length) return 999;
        var dist = 0;
        for (var i = 0; i < a.length; i++) {
            var va = parseInt(a[i], 16);
            var vb = parseInt(b[i], 16);
            if (!Number.isFinite(va) || !Number.isFinite(vb)) return 999;
            var x = va ^ vb;
            while (x) {
                dist += x & 1;
                x >>= 1;
            }
        }
        return dist;
    }

    function rgbDist(c1, c2) {
        if (!Array.isArray(c1) || !Array.isArray(c2) || c1.length < 3 || c2.length < 3) return 999;
        var dr = c1[0] - c2[0];
        var dg = c1[1] - c2[1];
        var db = c1[2] - c2[2];
        return Math.sqrt(dr * dr + dg * dg + db * db);
    }

    function computeDHashFromSource(source, width, height) {
        var canvas = document.createElement('canvas');
        canvas.width = 9;
        canvas.height = 8;
        var ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return null;
        ctx.drawImage(source, 0, 0, 9, 8);
        var data = ctx.getImageData(0, 0, 9, 8).data;
        var lum = [];
        var rSum = 0;
        var gSum = 0;
        var bSum = 0;
        for (var i = 0; i < 72; i++) {
            var p = i * 4;
            var r = data[p];
            var g = data[p + 1];
            var b = data[p + 2];
            rSum += r;
            gSum += g;
            bSum += b;
            lum.push(0.299 * r + 0.587 * g + 0.114 * b);
        }
        var hex = '';
        var nibble = 0;
        var bitCount = 0;
        for (var row = 0; row < 8; row++) {
            for (var col = 0; col < 8; col++) {
                var left = lum[row * 9 + col];
                var right = lum[row * 9 + col + 1];
                nibble = (nibble << 1) | (left > right ? 1 : 0);
                bitCount++;
                if (bitCount === 4) {
                    hex += nibble.toString(16);
                    nibble = 0;
                    bitCount = 0;
                }
            }
        }
        var ar = height > 0 ? Math.round((width / height) * 100) / 100 : 1;
        return {
            dhash: hex,
            rgb: [Math.round(rSum / 72), Math.round(gSum / 72), Math.round(bSum / 72)],
            ar: ar,
        };
    }

    function parseVisualHash(raw) {
        if (!raw) return null;
        try {
            var obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (obj && typeof obj.dhash === 'string' && obj.dhash.length === 16) return obj;
        } catch (_e) {}
        return null;
    }

    function computeImageVisualHash(url) {
        return new Promise(function (resolve) {
            var img = new Image();
            img.crossOrigin = 'anonymous';
            var done = false;
            var timer = setTimeout(function () {
                if (!done) {
                    done = true;
                    resolve(null);
                }
            }, 8000);
            img.onload = function () {
                if (done) return;
                done = true;
                clearTimeout(timer);
                try {
                    var sig = computeDHashFromSource(
                        img,
                        img.naturalWidth || img.width,
                        img.naturalHeight || img.height
                    );
                    resolve(sig ? Object.assign({ kind: 'image' }, sig) : null);
                } catch (_e) {
                    resolve(null);
                }
            };
            img.onerror = function () {
                if (!done) {
                    done = true;
                    clearTimeout(timer);
                    resolve(null);
                }
            };
            img.src = url;
        });
    }

    function computeVideoVisualHash(url) {
        return new Promise(function (resolve) {
            var vid = document.createElement('video');
            vid.muted = true;
            vid.playsInline = true;
            vid.preload = 'metadata';
            var sameOrigin = false;
            try {
                sameOrigin =
                    String(url || '').charAt(0) === '/' ||
                    new URL(url, window.location.origin).origin === window.location.origin;
            } catch (_e) {}
            if (!sameOrigin) vid.crossOrigin = 'anonymous';
            var done = false;
            var finish = function (val) {
                if (done) return;
                done = true;
                clearTimeout(timer);
                try {
                    vid.pause();
                    vid.removeAttribute('src');
                    vid.load();
                } catch (_e) {}
                resolve(val);
            };
            var timer = setTimeout(function () {
                finish(null);
            }, 4000);
            vid.onloadedmetadata = function () {
                var dur = Number(vid.duration || 0);
                var target = dur > 0.4 ? Math.min(dur * 0.25, 3) : 0;
                try {
                    vid.currentTime = target;
                } catch (_e) {
                    finish(null);
                }
            };
            vid.onseeked = function () {
                try {
                    var sig = computeDHashFromSource(vid, vid.videoWidth || 1, vid.videoHeight || 1);
                    if (!sig) return finish(null);
                    finish({
                        kind: 'video',
                        dhash: sig.dhash,
                        rgb: sig.rgb,
                        ar: sig.ar,
                        dur: Math.round(Number(vid.duration || 0) * 10) / 10,
                    });
                } catch (_e) {
                    finish(null);
                }
            };
            vid.onerror = function () {
                finish(null);
            };
            vid.src = url;
        });
    }

    async function computeSha256FromUrl(url, knownSize) {
        if (knownSize > MAX_HASH_FETCH_BYTES || !window.crypto || !window.crypto.subtle) return '';
        try {
            var res = await fetch(url, { credentials: 'same-origin' });
            if (!res.ok) return '';
            var buf = await res.arrayBuffer();
            if (buf.byteLength <= 0 || buf.byteLength > MAX_HASH_FETCH_BYTES) return '';
            var digest = await window.crypto.subtle.digest('SHA-256', buf);
            var u8 = new Uint8Array(digest);
            var out = '';
            for (var i = 0; i < u8.length; i++) out += u8[i].toString(16).padStart(2, '0');
            return out;
        } catch (_e) {
            return '';
        }
    }

    function pickCanonicalItem(group) {
        var list = group.slice();
        list.sort(function (a, b) {
            var ua = Number(a.usage_count || 0);
            var ub = Number(b.usage_count || 0);
            if (ub !== ua) return ub - ua;

            var fmtScore = function (it) {
                var e = String(it.ext || '').toLowerCase();
                if (e === 'webp') return 3;
                if (e === 'avif') return 3;
                if (e === 'webm') return 2;
                if (e === 'mp4') return 2;
                return 1;
            };
            var fa = fmtScore(a);
            var fb = fmtScore(b);
            if (fb !== fa) return fb - fa;

            var sa = Number(a.size || 0) || Number.MAX_SAFE_INTEGER;
            var sb = Number(b.size || 0) || Number.MAX_SAFE_INTEGER;
            if (sa !== sb) return sa - sb;

            return Number(a.mtime || 0) - Number(b.mtime || 0);
        });
        return list[0];
    }

    function isVisualDuplicate(a, b) {
        if (!a || !b || a.kind !== b.kind) return false;
        if (Math.abs(Number(a.ar || 1) - Number(b.ar || 1)) > 0.08) return false;
        if (a.kind === 'video') {
            if (Math.abs(Number(a.dur || 0) - Number(b.dur || 0)) > 0.65) return false;
            return hexHamming(a.dhash, b.dhash) <= 5 && rgbDist(a.rgb, b.rgb) <= 24;
        }
        return hexHamming(a.dhash, b.dhash) <= 4 && rgbDist(a.rgb, b.rgb) <= 22;
    }

    function buildDuplicateGroups(items, mode) {
        var n = items.length;
        var parent = [];
        for (var i = 0; i < n; i++) parent.push(i);
        function find(x) {
            while (parent[x] !== x) {
                parent[x] = parent[parent[x]];
                x = parent[x];
            }
            return x;
        }
        function union(a, b) {
            var ra = find(a);
            var rb = find(b);
            if (ra !== rb) parent[rb] = ra;
        }
        var reasons = {};

        // 1. Exact SHA-256 hash matches
        var hashMap = {};
        for (var i1 = 0; i1 < n; i1++) {
            var h = String(items[i1].content_hash || '')
                .trim()
                .toLowerCase();
            if (!h) continue;
            if (hashMap[h] !== undefined) {
                union(hashMap[h], i1);
                reasons[items[i1].file_key] = 'exact';
            } else {
                hashMap[h] = i1;
            }
        }

        // 2. Smart perceptual visual/video matches
        if (mode === 'smart') {
            var sigs = items.map(function (it) {
                return parseVisualHash(it.visual_hash);
            });
            for (var a = 0; a < n; a++) {
                if (!sigs[a]) continue;
                for (var b = a + 1; b < n; b++) {
                    if (!sigs[b] || find(a) === find(b)) continue;
                    if (isVisualDuplicate(sigs[a], sigs[b])) {
                        union(a, b);
                        reasons[items[b].file_key] = 'visual';
                    }
                }
            }
        }

        var buckets = {};
        for (var k = 0; k < n; k++) {
            var root = find(k);
            if (!buckets[root]) buckets[root] = [];
            buckets[root].push(items[k]);
        }

        var groups = [];
        var keepKeys = {};
        var dupKeys = {};
        var duplicateCount = 0;
        var reclaimableBytes = 0;

        Object.keys(buckets).forEach(function (rk) {
            var members = buckets[rk];
            if (members.length < 2) return;
            var keep = pickCanonicalItem(members);
            var deletes = members.filter(function (m) {
                return m.file_key !== keep.file_key;
            });
            if (!deletes.length) return;
            keepKeys[keep.file_key] = true;
            var hasExact = deletes.some(function (d) {
                return reasons[d.file_key] === 'exact';
            });
            var groupReclaim = 0;
            deletes.forEach(function (d) {
                dupKeys[d.file_key] = {
                    keepKey: keep.file_key,
                    reason: reasons[d.file_key] || (hasExact ? 'exact' : 'visual'),
                };
                duplicateCount++;
                groupReclaim += Math.max(0, Number(d.size || 0));
            });
            reclaimableBytes += groupReclaim;
            groups.push({
                keep: keep,
                keep_key: keep.file_key,
                deletes: deletes,
                delete_keys: deletes.map(function (d) {
                    return d.file_key;
                }),
                reclaim_bytes: groupReclaim,
                reason: hasExact ? 'exact' : 'visual',
            });
        });

        groups.sort(function (a, b) {
            return b.reclaim_bytes - a.reclaim_bytes;
        });
        return {
            groups: groups,
            keepKeys: keepKeys,
            dupKeys: dupKeys,
            duplicateCount: duplicateCount,
            reclaimableBytes: reclaimableBytes,
        };
    }

    async function persistHashesBatch(updates) {
        if (!updates.length) return;
        try {
            await fetch('/api/media/dedupe.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
                body: JSON.stringify({ action: 'save_hashes', updates: updates }),
            });
        } catch (_e) {}
    }

    window.dtScanGalleryDuplicates = async function (allItems, opts) {
        opts = opts || {};
        cancelRequested = false;
        var settings = window.dtGetDedupeSettings();
        var mode = opts.mode || settings.mode || 'smart';
        var targets = (allItems || []).filter(function (it) {
            return it && it.deletable && it.url && it.ext !== 'svg' && it.ext !== 'pdf';
        });
        var pendingSaves = [];
        var total = targets.length;

        for (var i = 0; i < total; i++) {
            if (cancelRequested) break;
            var item = targets[i];
            var ch = String(item.content_hash || '').trim();
            var vhObj = parseVisualHash(item.visual_hash);
            var changed = false;

            if (!ch && item.size <= MAX_HASH_FETCH_BYTES) {
                ch = await computeSha256FromUrl(item.url, Number(item.size || 0));
                if (ch) {
                    item.content_hash = ch;
                    changed = true;
                }
            }
            if (mode === 'smart' && !vhObj && item.ext !== 'gif') {
                if (item.kind === 'video') {
                    // Skip slow client-side frame decoding on huge >25 MB videos during bulk scans
                    vhObj =
                        Number(item.size || 0) <= MAX_HASH_FETCH_BYTES ? await computeVideoVisualHash(item.url) : null;
                } else {
                    vhObj = await computeImageVisualHash(item.url);
                }
                if (vhObj) {
                    item.visual_hash = JSON.stringify(vhObj);
                    changed = true;
                }
            }
            if (changed) {
                pendingSaves.push({
                    file_key: item.file_key,
                    content_hash: ch || '',
                    visual_hash: vhObj ? JSON.stringify(vhObj) : '',
                });
                // Checkpoint-save every 10 hashes so progress survives Stop / tab close
                if (pendingSaves.length >= 10) {
                    var flushBatch = pendingSaves.splice(0, pendingSaves.length);
                    await persistHashesBatch(flushBatch);
                }
            }
            if (typeof opts.onProgress === 'function') {
                opts.onProgress({ index: i + 1, total: total, item: item });
            }
        }
        if (pendingSaves.length) {
            await persistHashesBatch(pendingSaves);
        }
        var result = buildDuplicateGroups(targets, mode);
        result.cancelled = cancelRequested;
        result.mode = mode;
        result.scanned = total;
        return result;
    };

    window.dtCleanGalleryDuplicates = async function (groups, opts) {
        opts = opts || {};
        var settings = window.dtGetDedupeSettings();
        var payloadGroups = (groups || [])
            .filter(function (g) {
                return g && g.keep_key && Array.isArray(g.delete_keys) && g.delete_keys.length > 0;
            })
            .map(function (g) {
                return { keep_key: g.keep_key, delete_keys: g.delete_keys };
            });
        if (!payloadGroups.length) {
            return { success: true, deleted_count: 0, reclaimed_bytes: 0, remapped_refs: 0, deleted_keys: [] };
        }
        var res = await fetch('/api/media/dedupe.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
            body: JSON.stringify({
                action: 'dedupe_all',
                remap_refs: opts.remapRefs !== undefined ? opts.remapRefs : settings.remapRefs,
                groups: payloadGroups,
            }),
        });
        var data = await res.json().catch(function () {
            return {};
        });
        if (!res.ok || !data || data.success === false) {
            throw new Error((data && data.message) || 'Duplicate cleanup failed.');
        }
        try {
            window.dispatchEvent(new CustomEvent('dt:media-deduped', { detail: data }));
        } catch (_e) {}
        return data;
    };

    window.dtAutoDedupeGallery = async function (allItems, opts) {
        opts = opts || {};
        var scan = await window.dtScanGalleryDuplicates(allItems, opts);
        if (scan.cancelled || !scan.groups.length) {
            return Object.assign({ cleaned: null }, scan);
        }
        var cleaned = await window.dtCleanGalleryDuplicates(scan.groups, opts);
        return Object.assign({ cleaned: cleaned, formatted_reclaimed: fmtBytes(cleaned.reclaimed_bytes) }, scan);
    };
})();

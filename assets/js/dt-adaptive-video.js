/**
 * dt-adaptive-video.js — Zero-Buffering Instagram-Style Video Engine (v4)
 * DT Brand's & Jai Hanuman Tex
 *
 * Root-cause fixes in v4:
 * - NEVER appends `?q=saver` / `?q=lite` unless a real `__lite` variant actually exists on the server
 *   (`x-dt-video-lite-available: 1` verified via cached check). Eliminates cache-busting & redundant downloads!
 * - NEVER kills/restarts an in-flight download (`video.load()`) when no real lower-bitrate stream exists.
 *   Single-quality videos stream continuously at full native browser speed (6 MiB aligned KV chunks).
 * - True dual-quality switching when a real 480p `__lite.webm` sibling exists (at most ONCE on >5s stall).
 * - Silent operation: zero floating toast/notification text popups.
 * - Poster-first Hero pause ONLY when a real `poster` image exists (never shows a black box!).
 * - Keeps Instagram Reels v2 UX: quality popover, hold-to-pause, seekable progress bar, shimmer loader,
 *   and far off-screen buffer release (>2 slides away).
 */
(function () {
    'use strict';
    if (window.__dtAdaptiveVideoLoaded) return;
    window.__dtAdaptiveVideoLoaded = true;

    var PREF_KEY = 'dtbrands_video_quality'; // 'auto' | 'hd' | 'saver' | 'ultra'
    var STALL_DOWNGRADE_MS = 5000;
    var STALL_RETRY_MS = 25000;
    var HOLD_PAUSE_MS = 180;
    var BUFFER_KEEP_DISTANCE = 2;
    var TIER_LABELS = {
        hd: 'HD',
        saver: 'Saver',
        ultra: 'Data Saver',
    };
    var MENU_OPTIONS = [
        { mode: 'auto', title: 'Auto (Recommended)', sub: 'Adapts when a Lite stream is available' },
        { mode: 'hd', title: 'HD (Original Quality)', sub: 'Best clarity for Wi-Fi & 5G' },
        { mode: 'saver', title: 'Saver (Balanced)', sub: 'Uses 480p Lite stream when available' },
        { mode: 'ultra', title: 'Data Saver', sub: 'Lowest data & fastest start on slow net' },
    ];

    var userPref = 'auto';
    try {
        var saved = localStorage.getItem(PREF_KEY);
        if (saved === 'auto' || saved === 'hd' || saved === 'saver' || saved === 'ultra') {
            userPref = saved;
        }
    } catch (_e) {}

    var autoTier = detectInitialTier();
    var measuredMbps = null;
    var boundVideos = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
    var liteAvailCache = new Map(); // basePath -> true | false
    var liteProbeInflight = new Map();
    var openPopoverEl = null;
    var activeReelIndex = 0;

    function detectInitialTier() {
        var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (!conn) return 'hd';
        if (conn.saveData) return 'ultra';
        var eff = String(conn.effectiveType || '').toLowerCase();
        var dl = Number(conn.downlink || 0);
        if (eff === 'slow-2g' || eff === '2g' || (dl > 0 && dl < 0.8)) return 'ultra';
        if (eff === '3g' || (dl > 0 && dl < 3.0)) return 'saver';
        return 'hd';
    }

    function normalizeBaseMediaUrl(rawSrc) {
        var s = String(rawSrc || '').trim();
        if (!s || /^data:|^blob:/i.test(s)) return '';
        try {
            var u = new URL(s, window.location.origin);
            if (u.origin !== window.location.origin) return s;
            u.searchParams.delete('q');
            return u.pathname + u.search + u.hash;
        } catch (_e) {
            return s;
        }
    }

    function probeLiteAvailable(rawSrc) {
        var base = normalizeBaseMediaUrl(rawSrc);
        if (!base || !/\/media\//i.test(base) || /__lite\.(webm|mp4)/i.test(base)) {
            return Promise.resolve(false);
        }
        if (liteAvailCache.has(base)) return Promise.resolve(liteAvailCache.get(base));
        if (liteProbeInflight.has(base)) return liteProbeInflight.get(base);

        var p = Promise.resolve().then(function () {
            if (typeof fetch !== 'function') return false;
            var probeUrl = base + (base.indexOf('?') === -1 ? '?' : '&') + 'q=lite';
            return fetch(probeUrl, { method: 'HEAD', credentials: 'same-origin' })
                .then(function (res) {
                    var flag = res && res.headers && res.headers.get('x-dt-video-lite-available');
                    var tierHdr = res && res.headers && res.headers.get('x-dt-video-tier');
                    var avail = flag === '1' || tierHdr === 'lite';
                    liteAvailCache.set(base, avail);
                    return avail;
                })
                .catch(function () {
                    liteAvailCache.set(base, false);
                    return false;
                })
                .then(function (avail) {
                    liteProbeInflight.delete(base);
                    return avail;
                });
        });
        liteProbeInflight.set(base, p);
        return p;
    }

    function sampleResourceThroughput() {
        try {
            if (!window.performance || !performance.getEntriesByType) return null;
            var entries = performance.getEntriesByType('resource') || [];
            var latest = null;
            for (var i = entries.length - 1; i >= 0; i--) {
                var e = entries[i];
                if (e && /\/media\/.*\.(mp4|webm|mov|m4v)(\?|$)/i.test(e.name) && e.transferSize > 20000 && e.duration > 30) {
                    latest = e;
                    break;
                }
            }
            if (!latest) return null;
            var mbps = (latest.transferSize * 8) / (latest.duration * 1000);
            if (Number.isFinite(mbps) && mbps > 0.05) {
                measuredMbps = mbps;
                if (userPref === 'auto') {
                    if (mbps < 0.8) autoTier = 'ultra';
                    else if (mbps < 2.8) autoTier = 'saver';
                    else autoTier = 'hd';
                }
                syncPopoverMeta();
                return mbps;
            }
        } catch (_e) {}
        return null;
    }

    function getActiveTier() {
        return userPref === 'auto' ? autoTier : userPref;
    }

    function buildQualityUrl(rawSrc, tier) {
        var base = normalizeBaseMediaUrl(rawSrc);
        if (!base || !/\/media\//i.test(base)) return base || String(rawSrc || '');
        // Only append ?q=lite if a real __lite sibling exists! Single-quality videos stay on their clean cached URL.
        if ((tier === 'ultra' || tier === 'saver') && liteAvailCache.get(base) === true) {
            return base + (base.indexOf('?') === -1 ? '?' : '&') + 'q=lite';
        }
        return base;
    }

    function formatSpeedReadout() {
        if (measuredMbps && Number.isFinite(measuredMbps)) {
            return measuredMbps >= 1 ? measuredMbps.toFixed(1) + ' Mbps' : Math.round(measuredMbps * 1000) + ' kbps';
        }
        var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (conn && Number(conn.downlink || 0) > 0) {
            var dl = Number(conn.downlink);
            return dl >= 1 ? dl.toFixed(1) + ' Mbps' : Math.round(dl * 1000) + ' kbps';
        }
        return 'Streaming';
    }

    function ensureStyles() {
        if (document.getElementById('dtAdaptiveVideoStyles')) return;
        var st = document.createElement('style');
        st.id = 'dtAdaptiveVideoStyles';
        st.textContent =
            '@keyframes dtVqShimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}' +
            '.dt-vq-pill{display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border-radius:999px;border:1px solid rgba(212,175,55,0.58);background:rgba(16,13,10,0.74);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#FAF5E8;font-family:Inter,system-ui,sans-serif;font-size:10.5px;font-weight:800;letter-spacing:0.04em;cursor:pointer;line-height:1.1;transition:transform .16s ease,border-color .16s ease,background .16s ease;z-index:45;}' +
            '.dt-vq-pill:hover,.dt-vq-pill[aria-expanded="true"]{border-color:#F5D061;background:rgba(24,19,12,0.9);transform:scale(1.03);}' +
            '.dt-vq-dot{width:6px;height:6px;border-radius:50%;background:#22C55E;flex-shrink:0;box-shadow:0 0 6px rgba(34,197,94,0.7);}' +
            '.dt-vq-pill[data-tier="saver"] .dt-vq-dot{background:#F59E0B;box-shadow:0 0 6px rgba(245,158,11,0.7);}' +
            '.dt-vq-pill[data-tier="ultra"] .dt-vq-dot{background:#EF4444;box-shadow:0 0 6px rgba(239,68,68,0.7);}' +
            '.dt-vq-chev{font-size:8px;opacity:0.8;margin-left:1px;}' +
            '.dt-vq-reel-wrap{position:absolute;top:14px;right:56px;z-index:45;}' +
            '.dt-vq-lb-wrap{position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:1000010;}' +
            '.dt-vq-popover{position:absolute;top:calc(100% + 8px);right:0;width:242px;padding:8px;border-radius:14px;border:1px solid rgba(212,175,55,0.5);background:rgba(16,13,10,0.92);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);box-shadow:0 16px 42px rgba(0,0,0,0.52);color:#FAF5E8;font-family:Inter,system-ui,sans-serif;z-index:1000025;display:none;}' +
            '.dt-vq-lb-wrap .dt-vq-popover{right:auto;left:50%;transform:translateX(-50%);}' +
            '.dt-vq-popover.is-open{display:block;}' +
            '.dt-vq-pop-head{display:flex;align-items:center;justify-content:space-between;padding:4px 8px 7px;margin-bottom:4px;border-bottom:1px solid rgba(250,245,232,0.12);font-size:10.5px;font-weight:800;letter-spacing:0.05em;text-transform:uppercase;color:#E6CA65;}' +
            '.dt-vq-pop-spd{font-size:10px;font-weight:700;color:#CBD5E1;text-transform:none;letter-spacing:0;}' +
            '.dt-vq-opt{width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 9px;border:0;border-radius:9px;background:transparent;color:#FAF5E8;text-align:left;cursor:pointer;transition:background .14s ease;}' +
            '.dt-vq-opt:hover{background:rgba(212,175,55,0.14);}' +
            '.dt-vq-opt[aria-checked="true"]{background:rgba(212,175,55,0.2);}' +
            '.dt-vq-opt-t{display:block;font-size:12px;font-weight:700;line-height:1.25;}' +
            '.dt-vq-opt-s{display:block;font-size:10px;color:#D6D3D1;opacity:0.82;margin-top:2px;line-height:1.25;}' +
            '.dt-vq-opt-chk{color:#F5D061;font-size:13px;font-weight:900;opacity:0;flex-shrink:0;}' +
            '.dt-vq-opt[aria-checked="true"] .dt-vq-opt-chk{opacity:1;}' +
            '.dt-vq-retry{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:rgba(15,12,9,0.58);backdrop-filter:blur(4px);z-index:38;color:#FAF5E8;font-family:Inter,system-ui,sans-serif;text-align:center;padding:18px;}' +
            '.dt-vq-retry button{padding:9px 20px;border-radius:999px;border:1px solid #8A681F;background:linear-gradient(135deg,#B8860B,#D4AF37,#E6CA65);color:#181512;font-weight:800;font-size:12.5px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,0.35);}' +
            '.dt-vq-retry small{font-size:11px;color:#E5DEC9;opacity:0.9;}' +
            '.dt-vq-hero-play{position:absolute;left:50%;bottom:18%;transform:translateX(-50%);z-index:20;display:inline-flex;align-items:center;gap:7px;padding:9px 18px;border-radius:999px;border:1.5px solid #D4AF37;background:rgba(18,15,11,0.82);color:#FAF5E8;font-family:Inter,system-ui,sans-serif;font-size:12.5px;font-weight:800;cursor:pointer;box-shadow:0 10px 24px rgba(0,0,0,0.4);}' +
            '.dt-vq-shimmer{position:absolute;inset:0;pointer-events:none;z-index:12;opacity:0;transition:opacity .22s ease;background:linear-gradient(100deg,rgba(24,19,12,0.08) 25%,rgba(212,175,55,0.2) 50%,rgba(24,19,12,0.08) 75%);background-size:200% 100%;animation:dtVqShimmer 1.35s linear infinite;}' +
            '.dt-vq-is-buffering > .dt-vq-shimmer,.reel-slide.is-buffering > .dt-vq-shimmer{opacity:1;}' +
            '.dt-vq-hold-badge{position:absolute;top:16px;left:16px;z-index:42;padding:4px 10px;border-radius:999px;background:rgba(16,13,10,0.72);border:1px solid rgba(250,245,232,0.32);color:#FAF5E8;font-family:Inter,system-ui,sans-serif;font-size:10px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;pointer-events:none;opacity:0;transition:opacity .15s ease;}' +
            '.dt-vq-hold-badge.is-visible{opacity:1;}' +
            '.dt-vq-seek{position:absolute;left:0;right:0;bottom:0;height:14px;display:flex;align-items:flex-end;cursor:pointer;z-index:40;touch-action:none;}' +
            '.dt-vq-seek-track{width:100%;height:3px;background:rgba(255,255,255,0.24);transition:height .14s ease;position:relative;overflow:hidden;}' +
            '.dt-vq-seek:hover .dt-vq-seek-track,.dt-vq-seek.is-scrubbing .dt-vq-seek-track{height:5px;}' +
            '.dt-vq-seek-fill{height:100%;width:0%;background:linear-gradient(90deg,#B8860B,#F5D061);border-radius:0 999px 999px 0;}';
        document.head.appendChild(st);
    }

    function syncPopoverMeta() {
        var spd = formatSpeedReadout();
        document.querySelectorAll('.dt-vq-pop-spd').forEach(function (el) {
            el.textContent = spd;
        });
        document.querySelectorAll('.dt-vq-opt').forEach(function (opt) {
            opt.setAttribute('aria-checked', opt.getAttribute('data-mode') === userPref ? 'true' : 'false');
        });
    }

    function syncQualityPills() {
        var active = getActiveTier();
        var label = (userPref === 'auto' ? 'AUTO · ' : '') + (TIER_LABELS[active] || 'HD');
        document.querySelectorAll('.dt-vq-pill').forEach(function (btn) {
            btn.setAttribute('data-tier', active);
            btn.setAttribute('aria-label', 'Video quality: ' + label + '. Tap to choose quality.');
            var txt = btn.querySelector('.dt-vq-txt');
            if (txt) txt.textContent = label;
        });
        syncPopoverMeta();
    }

    function closeAllPopovers() {
        document.querySelectorAll('.dt-vq-popover.is-open').forEach(function (p) {
            p.classList.remove('is-open');
        });
        document.querySelectorAll('.dt-vq-pill[aria-expanded="true"]').forEach(function (b) {
            b.setAttribute('aria-expanded', 'false');
        });
        openPopoverEl = null;
    }

    function togglePopover(wrap, btn) {
        var pop = wrap.querySelector('.dt-vq-popover');
        if (!pop) return;
        var willOpen = !pop.classList.contains('is-open');
        closeAllPopovers();
        if (willOpen) {
            syncPopoverMeta();
            pop.classList.add('is-open');
            btn.setAttribute('aria-expanded', 'true');
            openPopoverEl = pop;
        }
    }

    function injectQualityPillInHost(host, extraClass) {
        if (!host || host.querySelector('.dt-vq-pill')) return;
        ensureStyles();
        var wrap = document.createElement('div');
        wrap.className = extraClass || '';

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dt-vq-pill';
        btn.setAttribute('aria-haspopup', 'menu');
        btn.setAttribute('aria-expanded', 'false');
        btn.innerHTML = '<span class="dt-vq-dot"></span><span class="dt-vq-txt">AUTO · HD</span><span class="dt-vq-chev">&#9662;</span>';

        var pop = document.createElement('div');
        pop.className = 'dt-vq-popover';
        pop.setAttribute('role', 'menu');
        var head = document.createElement('div');
        head.className = 'dt-vq-pop-head';
        head.innerHTML = '<span>Video Quality</span><span class="dt-vq-pop-spd">Streaming</span>';
        pop.appendChild(head);

        MENU_OPTIONS.forEach(function (o) {
            var opt = document.createElement('button');
            opt.type = 'button';
            opt.className = 'dt-vq-opt';
            opt.setAttribute('role', 'menuitemradio');
            opt.setAttribute('data-mode', o.mode);
            opt.setAttribute('aria-checked', o.mode === userPref ? 'true' : 'false');
            opt.innerHTML =
                '<span><span class="dt-vq-opt-t">' + o.title + '</span><span class="dt-vq-opt-s">' + o.sub + '</span></span>' +
                '<span class="dt-vq-opt-chk">&#10003;</span>';
            opt.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                window.dtSetVideoQuality(o.mode);
                closeAllPopovers();
            });
            pop.appendChild(opt);
        });

        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            togglePopover(wrap, btn);
        });

        wrap.appendChild(btn);
        wrap.appendChild(pop);
        host.appendChild(wrap);
        syncQualityPills();
    }

    function removeRetryOverlay(video) {
        var parent = video && video.parentElement;
        if (!parent) return;
        var ov = parent.querySelector('.dt-vq-retry');
        if (ov) ov.remove();
    }

    function showRetryOverlay(video, message) {
        var parent = video && video.parentElement;
        if (!parent || parent.querySelector('.dt-vq-retry')) return;
        ensureStyles();
        var ov = document.createElement('div');
        ov.className = 'dt-vq-retry';
        var small = document.createElement('small');
        small.textContent = message || 'Connection interrupted';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Tap to Retry Video';
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            removeRetryOverlay(video);
            try {
                video.load();
                video.play().catch(function () {});
            } catch (_e) {}
        });
        ov.appendChild(small);
        ov.appendChild(btn);
        parent.appendChild(ov);
    }

    function swapVideoQualityIfDifferent(video, tier, forcePlay) {
        if (!video) return false;
        var baseSrc = normalizeBaseMediaUrl(video.dataset.dtBaseSrc || video.getAttribute('src') || '');
        if (!baseSrc) return false;
        video.dataset.dtBaseSrc = baseSrc;
        var nextSrc = buildQualityUrl(baseSrc, tier);
        var curSrc = video.getAttribute('src') || '';
        // CRITICAL: Never abort or call video.load() if the URL did not actually change!
        if (curSrc === nextSrc) {
            if (forcePlay && video.paused) video.play().catch(function () {});
            return false;
        }
        var wasPlaying = forcePlay || (!video.paused && !video.ended);
        var resumeAt = Number(video.currentTime || 0);
        video.setAttribute('src', nextSrc);
        video.dataset.dtTier = tier;
        video.setAttribute('preload', 'auto');
        var onReady = function () {
            video.removeEventListener('loadedmetadata', onReady);
            if (resumeAt > 0.25 && Number.isFinite(resumeAt)) {
                try {
                    video.currentTime = resumeAt;
                } catch (_e) {}
            }
            if (wasPlaying) video.play().catch(function () {});
        };
        video.addEventListener('loadedmetadata', onReady, { once: true });
        try {
            video.load();
        } catch (_e) {}
        return true;
    }

    function releaseVideoBuffer(video) {
        if (!video || video.dataset.dtReleased === '1') return;
        var curSrc = video.getAttribute('src') || '';
        if (curSrc && !video.dataset.dtBaseSrc) video.dataset.dtBaseSrc = normalizeBaseMediaUrl(curSrc);
        try {
            video.pause();
        } catch (_e) {}
        video.dataset.dtReleased = '1';
        video.setAttribute('preload', 'none');
        video.removeAttribute('src');
        try {
            video.load();
        } catch (_e) {}
    }

    function restoreVideoBuffer(video, preloadMode) {
        if (!video || video.dataset.dtReleased !== '1') return;
        var base = normalizeBaseMediaUrl(video.dataset.dtBaseSrc || '');
        if (!base) return;
        var tier = getActiveTier();
        video.dataset.dtReleased = '0';
        video.setAttribute('preload', preloadMode || 'metadata');
        video.setAttribute('src', buildQualityUrl(base, tier));
        video.dataset.dtTier = tier;
    }

    function attachReelsObserver(track) {
        if (!track || track.dataset.dtBufObsBound === '1') return;
        track.dataset.dtBufObsBound = '1';
        if (typeof IntersectionObserver === 'function') {
            var rObs = new IntersectionObserver(function (entries) {
                entries.forEach(function (entry) {
                    if (entry.isIntersecting && entry.intersectionRatio >= 0.45) {
                        var idx = parseInt(entry.target.dataset.index || '0', 10) || 0;
                        manageReelsBuffers(idx);
                    }
                });
            }, { root: track, threshold: 0.45 });
            track.querySelectorAll('.reel-slide').forEach(function (sl) {
                rObs.observe(sl);
            });
            track.__dtBufObs = rObs;
        }
    }

    function manageReelsBuffers(activeIdx) {
        var track = document.getElementById('reelsTrack');
        if (!track) return;
        var slides = track.querySelectorAll('.reel-slide');
        if (!slides.length) return;
        activeReelIndex = Math.max(0, Math.min(slides.length - 1, Number(activeIdx || 0)));
        slides.forEach(function (slide, idx) {
            var v = slide.querySelector('video');
            if (!v) return;
            var dist = Math.abs(idx - activeReelIndex);
            if (dist > BUFFER_KEEP_DISTANCE) {
                releaseVideoBuffer(v);
            } else if (v.dataset.dtReleased === '1') {
                restoreVideoBuffer(v, dist === 0 ? 'auto' : 'metadata');
            }
        });
    }

    function attachSeekBar(video, slide) {
        if (!slide || slide.querySelector('.dt-vq-seek')) return;
        ensureStyles();
        var seek = document.createElement('div');
        seek.className = 'dt-vq-seek';
        seek.setAttribute('role', 'slider');
        seek.setAttribute('aria-label', 'Seek video position');
        var trk = document.createElement('div');
        trk.className = 'dt-vq-seek-track';
        var fill = document.createElement('div');
        fill.className = 'dt-vq-seek-fill';
        trk.appendChild(fill);
        seek.appendChild(trk);
        slide.appendChild(seek);

        video.addEventListener('timeupdate', function () {
            if (!video.duration || !Number.isFinite(video.duration)) return;
            var pct = Math.max(0, Math.min(100, (video.currentTime / video.duration) * 100));
            fill.style.width = pct + '%';
        });

        var scrubbing = false;
        function applySeek(clientX) {
            if (!video.duration || !Number.isFinite(video.duration)) return;
            var rect = seek.getBoundingClientRect();
            if (!rect.width) return;
            var ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
            fill.style.width = ratio * 100 + '%';
            try {
                video.currentTime = ratio * video.duration;
            } catch (_e) {}
        }
        seek.addEventListener('pointerdown', function (e) {
            e.stopPropagation();
            scrubbing = true;
            seek.classList.add('is-scrubbing');
            applySeek(e.clientX);
        });
        seek.addEventListener('pointermove', function (e) {
            if (!scrubbing) return;
            e.stopPropagation();
            applySeek(e.clientX);
        });
        var endScrub = function () {
            scrubbing = false;
            seek.classList.remove('is-scrubbing');
        };
        seek.addEventListener('pointerup', endScrub);
        seek.addEventListener('pointercancel', endScrub);
        seek.addEventListener('click', function (e) {
            e.stopPropagation();
        });
    }

    function attachHoldToPause(video, slide) {
        if (!slide || video.dataset.dtHoldBound === '1') return;
        video.dataset.dtHoldBound = '1';
        ensureStyles();
        var badge = slide.querySelector('.dt-vq-hold-badge');
        if (!badge) {
            badge = document.createElement('div');
            badge.className = 'dt-vq-hold-badge';
            badge.textContent = 'Paused';
            slide.appendChild(badge);
        }
        var holdTimer = null;
        var heldPaused = false;
        var suppressNextClick = false;

        video.addEventListener('pointerdown', function () {
            heldPaused = false;
            clearTimeout(holdTimer);
            holdTimer = setTimeout(function () {
                if (!video.paused && !video.ended) {
                    heldPaused = true;
                    suppressNextClick = true;
                    try {
                        video.pause();
                    } catch (_e) {}
                    badge.classList.add('is-visible');
                }
            }, HOLD_PAUSE_MS);
        });

        function releaseHold() {
            clearTimeout(holdTimer);
            holdTimer = null;
            if (heldPaused) {
                heldPaused = false;
                badge.classList.remove('is-visible');
                video.play().catch(function () {});
                setTimeout(function () {
                    suppressNextClick = false;
                }, 120);
            }
        }
        video.addEventListener('pointerup', releaseHold);
        video.addEventListener('pointercancel', releaseHold);
        video.addEventListener('pointerleave', releaseHold);
        video.addEventListener('click', function (e) {
            if (suppressNextClick) {
                e.preventDefault();
                e.stopImmediatePropagation();
                suppressNextClick = false;
            }
        }, true);
    }

    function ensureShimmer(parent) {
        if (!parent || parent.querySelector('.dt-vq-shimmer')) return;
        ensureStyles();
        var sh = document.createElement('div');
        sh.className = 'dt-vq-shimmer';
        parent.appendChild(sh);
    }

    function bindVideo(video) {
        if (!video || (boundVideos && boundVideos.has(video))) return;
        if (boundVideos) boundVideos.add(video);

        var rawSrc = video.getAttribute('src') || '';
        var baseSrc = normalizeBaseMediaUrl(rawSrc);
        if (baseSrc && !video.dataset.dtBaseSrc) {
            video.dataset.dtBaseSrc = baseSrc;
        }
        // Clean any stale ?q= parameter if we don't know a real __lite sibling exists
        if (rawSrc && baseSrc && rawSrc !== baseSrc && liteAvailCache.get(baseSrc) !== true) {
            video.setAttribute('src', baseSrc);
        }

        var tier = getActiveTier();
        var isHeroBg = video.classList.contains('coyu-video-bg');
        var isReel = video.classList.contains('reel-video');
        var isLb = Boolean(video.closest('#pdpLightboxOverlay'));
        var hasPoster = Boolean(video.getAttribute('poster') && String(video.getAttribute('poster')).trim() !== '');

        if (isHeroBg && tier === 'ultra' && hasPoster) {
            video.removeAttribute('autoplay');
            video.setAttribute('preload', 'none');
            try {
                video.pause();
            } catch (_e) {}
            var slide = video.parentElement;
            if (slide && !slide.querySelector('.dt-vq-hero-play')) {
                ensureStyles();
                var pBtn = document.createElement('button');
                pBtn.type = 'button';
                pBtn.className = 'dt-vq-hero-play';
                pBtn.innerHTML = '<span>&#9654; Play Video</span>';
                pBtn.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    pBtn.remove();
                    probeLiteAvailable(baseSrc).then(function () {
                        swapVideoQualityIfDifferent(video, 'ultra', true);
                    });
                });
                slide.appendChild(pBtn);
            }
        } else if (baseSrc && /\/media\//i.test(baseSrc)) {
            // Silently probe once in background if a real __lite sibling exists
            if (tier === 'ultra' || tier === 'saver') {
                probeLiteAvailable(baseSrc).then(function (hasLite) {
                    if (hasLite && video.dataset.dtReleased !== '1' && video.dataset.dtDowngraded !== '1') {
                        video.dataset.dtDowngraded = '1';
                        swapVideoQualityIfDifferent(video, tier, !video.paused);
                    }
                });
            }
            if (isHeroBg && video.paused && video.getAttribute('preload') !== 'none') {
                video.muted = true;
                video.play().catch(function () {});
            }
        }

        if (isReel) {
            var reelsOverlay = document.getElementById('reelsModalOverlay');
            if (reelsOverlay) injectQualityPillInHost(reelsOverlay, 'dt-vq-reel-wrap');
            var reelsTrack = document.getElementById('reelsTrack');
            if (reelsTrack) attachReelsObserver(reelsTrack);
            var reelSlide = video.closest('.reel-slide') || video.parentElement;
            if (reelSlide) {
                if (reelsTrack && reelsTrack.__dtBufObs) {
                    try {
                        reelsTrack.__dtBufObs.observe(reelSlide);
                    } catch (_e) {}
                }
                ensureShimmer(reelSlide);
                attachSeekBar(video, reelSlide);
                attachHoldToPause(video, reelSlide);
                var slideIdx = parseInt(reelSlide.dataset.index || '0', 10) || 0;
                video.addEventListener('play', function () {
                    manageReelsBuffers(slideIdx);
                });
            }
        } else if (isLb) {
            var lbOverlay = document.getElementById('pdpLightboxOverlay');
            if (lbOverlay) injectQualityPillInHost(lbOverlay, 'dt-vq-lb-wrap');
            ensureShimmer(video.parentElement);
        }

        var stallTimer = null;
        var retryTimer = null;
        var clearTimers = function () {
            clearTimeout(stallTimer);
            clearTimeout(retryTimer);
            stallTimer = null;
            retryTimer = null;
            removeRetryOverlay(video);
            if (video.parentElement) video.parentElement.classList.remove('dt-vq-is-buffering');
        };

        video.addEventListener('loadstart', function () {
            if (video.readyState < 2 && video.parentElement) {
                video.parentElement.classList.add('dt-vq-is-buffering');
            }
        });
        video.addEventListener('playing', function () {
            clearTimers();
            sampleResourceThroughput();
            syncQualityPills();
        });
        video.addEventListener('canplay', function () {
            clearTimeout(retryTimer);
            removeRetryOverlay(video);
            if (video.parentElement) video.parentElement.classList.remove('dt-vq-is-buffering');
        });
        video.addEventListener('waiting', function () {
            if (video.paused || video.ended) return;
            if (video.parentElement) video.parentElement.classList.add('dt-vq-is-buffering');
            // ONLY downgrade ONCE if a real __lite sibling actually exists — never abort & restart identical files!
            if (userPref === 'auto' && video.dataset.dtDowngraded !== '1' && baseSrc) {
                clearTimeout(stallTimer);
                stallTimer = setTimeout(function () {
                    if (video.paused || video.readyState >= 3 || video.dataset.dtDowngraded === '1') return;
                    probeLiteAvailable(baseSrc).then(function (hasLite) {
                        if (!hasLite || video.paused || video.readyState >= 3 || video.dataset.dtDowngraded === '1') return;
                        video.dataset.dtDowngraded = '1';
                        autoTier = 'ultra';
                        syncQualityPills();
                        swapVideoQualityIfDifferent(video, 'ultra', true);
                    });
                }, STALL_DOWNGRADE_MS);
            }
            clearTimeout(retryTimer);
            retryTimer = setTimeout(function () {
                if (!video.paused && video.readyState < 2) {
                    showRetryOverlay(video, 'Slow connection • Buffering paused');
                }
            }, STALL_RETRY_MS);
        });
        video.addEventListener('error', function () {
            if (!video.dataset.dtBaseSrc || !video.getAttribute('src')) return;
            if (video.parentElement) video.parentElement.classList.remove('dt-vq-is-buffering');
            showRetryOverlay(video, 'Could not load video');
        });
    }

    function scanVideos(root) {
        var scope = root && root.querySelectorAll ? root : document;
        scope.querySelectorAll('video').forEach(bindVideo);
    }

    window.dtVideoQualityState = function () {
        return {
            preference: userPref,
            activeTier: getActiveTier(),
            measuredMbps: measuredMbps,
            speedLabel: formatSpeedReadout(),
            label: (userPref === 'auto' ? 'AUTO · ' : '') + (TIER_LABELS[getActiveTier()] || 'HD'),
        };
    };

    window.dtSetVideoQuality = function (mode) {
        if (mode !== 'auto' && mode !== 'hd' && mode !== 'saver' && mode !== 'ultra') return window.dtVideoQualityState();
        userPref = mode;
        try {
            localStorage.setItem(PREF_KEY, mode);
        } catch (_e) {}
        if (mode === 'auto') autoTier = detectInitialTier();
        var nextTier = getActiveTier();
        syncQualityPills();
        document.querySelectorAll('video').forEach(function (v) {
            if (v.dataset.dtReleased === '1') return;
            var base = normalizeBaseMediaUrl(v.dataset.dtBaseSrc || v.getAttribute('src') || '');
            if (!base) return;
            if (nextTier === 'ultra' || nextTier === 'saver') {
                probeLiteAvailable(base).then(function (hasLite) {
                    if (hasLite) swapVideoQualityIfDifferent(v, nextTier, !v.paused);
                });
            } else {
                swapVideoQualityIfDifferent(v, 'hd', !v.paused);
            }
        });
        return window.dtVideoQualityState();
    };

    window.dtManageReelsBuffers = manageReelsBuffers;
    window.dtApplyAdaptiveVideo = bindVideo;

    function init() {
        scanVideos(document);
        document.addEventListener('click', function (e) {
            if (!openPopoverEl) return;
            var inside = e.target && e.target.closest && (e.target.closest('.dt-vq-reel-wrap') || e.target.closest('.dt-vq-lb-wrap'));
            if (!inside) closeAllPopovers();
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && openPopoverEl) closeAllPopovers();
        });
        var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (conn && typeof conn.addEventListener === 'function') {
            conn.addEventListener('change', function () {
                if (userPref !== 'auto') return;
                autoTier = detectInitialTier();
                syncQualityPills();
            });
        }
        if (typeof MutationObserver !== 'undefined' && document.body) {
            var obs = new MutationObserver(function (muts) {
                for (var i = 0; i < muts.length; i++) {
                    var added = muts[i].addedNodes;
                    if (!added) continue;
                    for (var j = 0; j < added.length; j++) {
                        var n = added[j];
                        if (!n || n.nodeType !== 1) continue;
                        if (n.tagName === 'VIDEO') bindVideo(n);
                        else if (n.querySelectorAll) scanVideos(n);
                    }
                }
            });
            obs.observe(document.body, { childList: true, subtree: true });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

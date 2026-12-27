/**
 * dt-adaptive-video.js — Instagram-Style Adaptive Video Quality & Slow-Internet Recovery Engine
 * DT Brand's & Jai Hanuman Tex
 *
 * - Automatically detects network speed (navigator.connection + live /media/ transfer throughput + stall events).
 * - Adapts every <video> between HD, Saver (720p/lite), and Ultra Data Saver (480p/poster-first) seamlessly.
 * - Swaps to `?q=lite` on slow internet / stalls while preserving playback currentTime.
 * - Adds a compact clickable quality pill inside Reels & PDP Video Lightbox so users can switch Auto/HD/Saver/Ultra.
 * - Shows a sleek "Tap to Retry" overlay if buffering stalls > 12s on poor 2G/3G networks.
 */
(function () {
    'use strict';
    if (window.__dtAdaptiveVideoLoaded) return;
    window.__dtAdaptiveVideoLoaded = true;

    var PREF_KEY = 'dtbrands_video_quality'; // 'auto' | 'hd' | 'saver' | 'ultra'
    var STALL_DOWNGRADE_MS = 1900;
    var STALL_RETRY_MS = 12000;
    var TIER_LABELS = {
        hd: 'HD',
        saver: 'Saver',
        ultra: 'Data Saver',
    };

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
                return mbps;
            }
        } catch (_e) {}
        return null;
    }

    function getActiveTier() {
        return userPref === 'auto' ? autoTier : userPref;
    }

    function getTierQuery(tier) {
        return tier === 'hd' ? 'hd' : tier === 'ultra' ? 'lite' : 'saver';
    }

    function buildQualityUrl(rawSrc, tier) {
        var s = String(rawSrc || '').trim();
        if (!s || /^data:|^blob:/i.test(s) || !/\/media\//i.test(s)) return s;
        try {
            var u = new URL(s, window.location.origin);
            if (u.origin !== window.location.origin) return s;
            u.searchParams.set('q', getTierQuery(tier));
            return u.pathname + u.search + u.hash;
        } catch (_e) {
            return s;
        }
    }

    function ensureStyles() {
        if (document.getElementById('dtAdaptiveVideoStyles')) return;
        var st = document.createElement('style');
        st.id = 'dtAdaptiveVideoStyles';
        st.textContent =
            '.dt-vq-pill{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;border:1px solid rgba(212,175,55,0.55);background:rgba(16,13,10,0.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:#FAF5E8;font-family:Inter,system-ui,sans-serif;font-size:10.5px;font-weight:800;letter-spacing:0.04em;cursor:pointer;line-height:1.1;transition:transform .16s ease,border-color .16s ease;z-index:45;}' +
            '.dt-vq-pill:hover{border-color:#F5D061;transform:scale(1.04);}' +
            '.dt-vq-dot{width:6px;height:6px;border-radius:50%;background:#22C55E;flex-shrink:0;}' +
            '.dt-vq-pill[data-tier="saver"] .dt-vq-dot{background:#F59E0B;}' +
            '.dt-vq-pill[data-tier="ultra"] .dt-vq-dot{background:#EF4444;}' +
            '.dt-vq-reel-wrap{position:absolute;top:14px;right:56px;z-index:45;}' +
            '.dt-vq-lb-wrap{position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:1000010;}' +
            '.dt-vq-notice{position:fixed;top:62px;left:50%;transform:translateX(-50%);z-index:1000020;background:rgba(16,13,10,0.88);border:1px solid rgba(212,175,55,0.6);color:#FAF5E8;padding:6px 14px;border-radius:999px;font-family:Inter,system-ui,sans-serif;font-size:11.5px;font-weight:700;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,0.35);transition:opacity .25s ease;}' +
            '.dt-vq-retry{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:rgba(15,12,9,0.58);backdrop-filter:blur(4px);z-index:38;color:#FAF5E8;font-family:Inter,system-ui,sans-serif;text-align:center;padding:18px;}' +
            '.dt-vq-retry button{padding:9px 20px;border-radius:999px;border:1px solid #8A681F;background:linear-gradient(135deg,#B8860B,#D4AF37,#E6CA65);color:#181512;font-weight:800;font-size:12.5px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,0.35);}' +
            '.dt-vq-retry small{font-size:11px;color:#E5DEC9;opacity:0.9;}' +
            '.dt-vq-hero-play{position:absolute;left:50%;bottom:18%;transform:translateX(-50%);z-index:20;display:inline-flex;align-items:center;gap:7px;padding:9px 18px;border-radius:999px;border:1.5px solid #D4AF37;background:rgba(18,15,11,0.82);color:#FAF5E8;font-family:Inter,system-ui,sans-serif;font-size:12.5px;font-weight:800;cursor:pointer;box-shadow:0 10px 24px rgba(0,0,0,0.4);}';
        document.head.appendChild(st);
    }

    var _noticeTimer = null;
    function showNotice(text) {
        ensureStyles();
        var el = document.getElementById('dtVqNotice');
        if (!el) {
            el = document.createElement('div');
            el.id = 'dtVqNotice';
            el.className = 'dt-vq-notice';
            document.body.appendChild(el);
        }
        el.textContent = text;
        el.style.opacity = '1';
        clearTimeout(_noticeTimer);
        _noticeTimer = setTimeout(function () {
            if (el) el.style.opacity = '0';
        }, 2300);
    }

    function syncQualityPills() {
        var active = getActiveTier();
        var label = (userPref === 'auto' ? 'AUTO · ' : '') + (TIER_LABELS[active] || 'HD');
        document.querySelectorAll('.dt-vq-pill').forEach(function (btn) {
            btn.setAttribute('data-tier', active);
            btn.setAttribute('aria-label', 'Video quality: ' + label + '. Tap to switch.');
            var txt = btn.querySelector('.dt-vq-txt');
            if (txt) txt.textContent = label;
        });
    }

    function cycleQuality() {
        var order = ['auto', 'hd', 'saver', 'ultra'];
        var idx = order.indexOf(userPref);
        var next = order[(idx + 1) % order.length];
        window.dtSetVideoQuality(next);
    }

    function injectQualityPillInHost(host, extraClass) {
        if (!host || host.querySelector('.dt-vq-pill')) return;
        ensureStyles();
        var wrap = document.createElement('div');
        wrap.className = extraClass || '';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dt-vq-pill';
        btn.innerHTML = '<span class="dt-vq-dot"></span><span class="dt-vq-txt">AUTO · HD</span>';
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            cycleQuality();
        });
        wrap.appendChild(btn);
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
        small.textContent = message || 'Slow internet detected';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Tap to Retry Video';
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            removeRetryOverlay(video);
            var targetTier = 'ultra';
            if (userPref === 'auto') autoTier = targetTier;
            swapVideoQuality(video, getActiveTier(), true);
            syncQualityPills();
        });
        ov.appendChild(small);
        ov.appendChild(btn);
        parent.appendChild(ov);
    }

    function swapVideoQuality(video, tier, forcePlay) {
        if (!video) return;
        var baseSrc = video.dataset.dtBaseSrc || video.getAttribute('src') || '';
        if (!baseSrc) return;
        video.dataset.dtBaseSrc = baseSrc;
        var nextSrc = buildQualityUrl(baseSrc, tier);
        var curSrc = video.getAttribute('src') || '';
        if (curSrc === nextSrc && !forcePlay) return;
        var wasPlaying = forcePlay || (!video.paused && !video.ended);
        var resumeAt = Number(video.currentTime || 0);
        if (curSrc !== nextSrc) {
            video.setAttribute('src', nextSrc);
            video.dataset.dtTier = tier;
            video.setAttribute('preload', tier === 'ultra' ? 'metadata' : 'auto');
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
        } else if (wasPlaying) {
            video.play().catch(function () {});
        }
    }

    function bindVideo(video) {
        if (!video || (boundVideos && boundVideos.has(video))) return;
        if (boundVideos) boundVideos.add(video);

        var rawSrc = video.getAttribute('src') || '';
        if (rawSrc && !video.dataset.dtBaseSrc) {
            video.dataset.dtBaseSrc = rawSrc;
        }
        var tier = getActiveTier();
        var isHeroBg = video.classList.contains('coyu-video-bg');
        var isReel = video.classList.contains('reel-video');
        var isLb = Boolean(video.closest('#pdpLightboxOverlay'));

        if (isHeroBg && tier === 'ultra') {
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
                pBtn.innerHTML = '<span>&#9654; Play Video (Data Saver)</span>';
                pBtn.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    pBtn.remove();
                    swapVideoQuality(video, 'ultra', true);
                });
                slide.appendChild(pBtn);
            }
        } else if (rawSrc && /\/media\//i.test(rawSrc) && video.getAttribute('preload') !== 'none') {
            var qUrl = buildQualityUrl(video.dataset.dtBaseSrc, tier);
            if (qUrl && qUrl !== rawSrc) {
                video.setAttribute('src', qUrl);
                video.dataset.dtTier = tier;
            }
        }

        if (isReel) {
            var reelsOverlay = document.getElementById('reelsModalOverlay');
            if (reelsOverlay) injectQualityPillInHost(reelsOverlay, 'dt-vq-reel-wrap');
        } else if (isLb) {
            var lbOverlay = document.getElementById('pdpLightboxOverlay');
            if (lbOverlay) injectQualityPillInHost(lbOverlay, 'dt-vq-lb-wrap');
        }

        var stallTimer = null;
        var retryTimer = null;
        var clearTimers = function () {
            clearTimeout(stallTimer);
            clearTimeout(retryTimer);
            stallTimer = null;
            retryTimer = null;
            removeRetryOverlay(video);
        };

        video.addEventListener('playing', function () {
            clearTimers();
            sampleResourceThroughput();
            syncQualityPills();
        });
        video.addEventListener('canplay', function () {
            clearTimeout(retryTimer);
            removeRetryOverlay(video);
        });
        video.addEventListener('waiting', function () {
            if (video.paused || video.ended) return;
            clearTimeout(stallTimer);
            stallTimer = setTimeout(function () {
                if (video.paused || video.readyState >= 3) return;
                if (userPref === 'auto' && autoTier !== 'ultra') {
                    autoTier = autoTier === 'hd' ? 'saver' : 'ultra';
                    syncQualityPills();
                    showNotice('Slow network • Switched to ' + TIER_LABELS[autoTier]);
                    swapVideoQuality(video, autoTier, true);
                }
            }, STALL_DOWNGRADE_MS);
            clearTimeout(retryTimer);
            retryTimer = setTimeout(function () {
                if (!video.paused && video.readyState < 3) {
                    showRetryOverlay(video, 'Slow connection • Buffering paused');
                }
            }, STALL_RETRY_MS);
        });
        video.addEventListener('error', function () {
            if (!video.dataset.dtBaseSrc || !video.getAttribute('src')) return;
            if (userPref === 'auto' && autoTier !== 'ultra') {
                autoTier = 'ultra';
                syncQualityPills();
                swapVideoQuality(video, 'ultra', false);
            } else {
                showRetryOverlay(video, 'Could not load video on this network');
            }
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
        showNotice(mode === 'auto' ? 'Video Quality: Auto (' + TIER_LABELS[nextTier] + ')' : 'Video Quality: ' + TIER_LABELS[nextTier]);
        document.querySelectorAll('video').forEach(function (v) {
            if (!v.paused || v.getAttribute('preload') === 'auto') {
                swapVideoQuality(v, nextTier, !v.paused);
            }
        });
        return window.dtVideoQualityState();
    };

    window.dtApplyAdaptiveVideo = bindVideo;

    function init() {
        scanVideos(document);
        var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (conn && typeof conn.addEventListener === 'function') {
            conn.addEventListener('change', function () {
                if (userPref !== 'auto') return;
                var prev = autoTier;
                autoTier = detectInitialTier();
                if (prev !== autoTier) {
                    syncQualityPills();
                    showNotice('Network changed • Auto ' + TIER_LABELS[autoTier]);
                }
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

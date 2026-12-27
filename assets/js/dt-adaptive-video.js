/* DT Brand — shared, lazy-loaded adaptive VOD playback. No UI replacement. */
(function () {
    'use strict';
    if (window.DTVideo) return;
    var states = new WeakMap(), active = new Set(), cache = new Map(), library;
    var streamDisabledUntil = 0;
    try {
        var sd = Number(sessionStorage.getItem('dt_stream_disabled_until') || 0);
        if (sd > Date.now()) streamDisabledUntil = sd;
    } catch (_) {}
    var connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    function slow() { return !!(connection && (connection.saveData || /^(slow-2g|2g|3g)$/.test(connection.effectiveType || ''))); }
    function original(v) { return v.dataset.dtOriginal || v.dataset.src || v.getAttribute('src') || ''; }
    function ensurePreconnect(href) {
        try {
            var u = new URL(href);
            var id = 'dt-preconnect-' + u.hostname.replace(/[^a-z0-9]/gi, '-');
            if (document.getElementById(id) || !document.head) return;
            var l = document.createElement('link');
            l.id = id; l.rel = 'preconnect'; l.href = u.origin; l.crossOrigin = 'anonymous';
            document.head.appendChild(l);
        } catch (_) {}
    }
    function loadLibrary() {
        if (window.Hls) return Promise.resolve(window.Hls);
        if (!library) library = new Promise(function (resolve, reject) {
            var s = document.createElement('script');
            s.src = '/assets/video/hls.min.js?v=1.7.5';
            s.onload = function () { window.Hls ? resolve(window.Hls) : reject(new Error('HLS library unavailable')); };
            s.onerror = function (error) { s.remove(); reject(error); };
            document.head.appendChild(s);
        }).catch(function (e) { library = null; throw e; });
        return library;
    }
    async function discover(src) {
        var url;
        try { url = new URL(src, location.href); } catch (_) { return ''; }
        if (/\.m3u8$/i.test(url.pathname)) return /^https?:$/.test(url.protocol) ? url.href : '';
        if (url.origin !== location.origin || !/^\/((media\/)|(assets\/images\/uploads\/))/.test(url.pathname)) return '';
        var cached = cache.get(url.href);
        if (cached && cached.until > Date.now()) return cached.promise;
        var promise = (async function () {
            var controller = new AbortController();
            var timer = setTimeout(function () { controller.abort(); }, 1600);
            try {
                if (url.pathname.startsWith('/media/')) {
                    if (streamDisabledUntil > Date.now()) return '';
                    var r = await fetch('/api/video-playback.php?key=' + encodeURIComponent(decodeURIComponent(url.pathname.slice(7))), { signal: controller.signal, credentials: 'same-origin' });
                    if (!r.ok) return '';
                    if (r.headers && r.headers.get('x-dt-stream-enabled') === '0') {
                        streamDisabledUntil = Date.now() + 600000;
                        try { sessionStorage.setItem('dt_stream_disabled_until', String(streamDisabledUntil)); } catch (_) {}
                        return '';
                    }
                    var data = await r.json();
                    if (!data || !data.hls) return '';
                    var h = new URL(data.hls, location.href);
                    if (h.protocol === 'https:' && (h.hostname.endsWith('.cloudflarestream.com') || h.hostname === 'videodelivery.net')) {
                        ensurePreconnect(h.href);
                        return h.href;
                    }
                    return '';
                }
                var candidate = url.pathname + '.hls/master.m3u8';
                var res = await fetch(candidate, { method: 'HEAD', signal: controller.signal, credentials: 'same-origin' });
                return res.ok && /mpegurl/i.test(res.headers.get('content-type') || '') ? candidate : '';
            } catch (_) { return ''; } finally { clearTimeout(timer); }
        })();
        if (cache.size >= 200) cache.delete(cache.keys().next().value);
        cache.set(url.href, { promise: promise, until: Date.now() + 300000 });
        promise.then(function (hlsUrl) {
            if (hlsUrl) {
                var entry = cache.get(url.href);
                if (entry) entry.until = Date.now() + 900000;
            }
        });
        return promise;
    }
    function state(v) {
        var s = states.get(v);
        if (s) return s;
        s = { source: '', generation: 0, wanted: false, pending: null, hls: null, timer: null, retries: 0, time: 0, changing: false, mode: 'direct' };
        states.set(v, s);
        v.addEventListener('pause', function () {
            if (!s.changing && v.paused) { s.wanted = false; clearTimeout(s.timer); s.timer = null; if (s.hls) s.hls.stopLoad(); }
        });
        v.addEventListener('play', function () { if (s.source && !s.changing && !s.suspended) { s.wanted = true; if (s.hls) s.hls.startLoad(); } });
        v.addEventListener('timeupdate', function () { if (!s.changing && Number.isFinite(v.currentTime)) s.time = v.currentTime; });
        v.addEventListener('playing', function () { s.changing = false; s.retries = 0; });
        v.addEventListener('waiting', function () { recover(v, s, false); });
        v.addEventListener('stalled', function () { recover(v, s, false); });
        v.addEventListener('error', function () {
            if (!v.getAttribute('src') && !s.hls) return;
            recover(v, s, true);
        });
        return s;
    }
    function cap(s) {
        if (!s.hls || !s.hls.levels.length) return;
        var max = slow() ? 480 : Infinity;
        // Keep auto selection enabled. Slow connections can still fall below the cap.
        var capIndex = -1;
        if (max !== Infinity) {
            capIndex = 0;
            s.hls.levels.forEach(function (level, i) {
                if (Math.min(level.width || Infinity, level.height || Infinity) <= max) capIndex = i;
            });
        }
        s.hls.autoLevelCapping = capIndex;
    }
    function destroy(s) {
        if (s.hls) { s.hls.destroy(); s.hls = null; }
    }
    function restoreTime(v, s, time) {
        if (time <= 0) return;
        var generation = s.generation;
        v.addEventListener('loadedmetadata', function () {
            if (s.generation !== generation || !s.wanted) return;
            try { v.currentTime = Math.min(time, Number.isFinite(v.duration) ? Math.max(0, v.duration - 0.1) : time); } catch (_) {}
        }, { once: true });
    }
    function recover(v, s, fatal) {
        if (!s.wanted || !v.isConnected || s.changing || s.timer || s.retries >= 3) return;
        if (s.hls && !fatal) { s.hls.nextAutoLevel = 0; return; }
        var generation = s.generation, position = s.time;
        s.timer = setTimeout(function () {
            s.timer = null;
            if (!s.wanted || s.generation !== generation || !v.isConnected || navigator.onLine === false) return;
            if (!fatal && v.readyState >= 3) return;
            s.retries++;
            s.changing = true;
            if (s.hls && fatal && s.retries === 1) {
                s.hls.recoverMediaError();
                s.hls.startLoad(position);
            } else {
                // Fatal/unsupported HLS fallback preserves current position.
                destroy(s);
                if (/\.m3u8(?:[?#]|$)/i.test(s.source)) { s.changing = false; return; }
                s.mode = 'direct';
                v.src = s.source;
                restoreTime(v, s, position);
                v.load();
            }
            s.changing = false;
            v.play().catch(function () {});
        }, fatal ? [500, 1500, 4000][s.retries] || 4000 : 6000);
    }
    function release(v) {
        var s = states.get(v);
        var src = original(v);
        if (src) v.dataset.dtOriginal = src;
        if (s) {
            s.generation++; s.wanted = false; s.pending = null; s.changing = false;
            clearTimeout(s.timer); s.timer = null; destroy(s); s.source = ''; s.time = 0; s.mode = 'direct'; s.suspended = false;
        }
        active.delete(v);
        v.pause();
        v.removeAttribute('src'); v.preload = 'none'; v.load();
    }
    async function play(v) {
        var src = original(v);
        if (!src) return v.play();
        var s = state(v);
        s.wanted = true; active.add(v);
        if (document.hidden && !v.controls) { s.suspended = true; return; }
        if (s.pending && s.source === src) return s.pending;
        if (s.source === src && (s.hls || v.getAttribute('src'))) {
            if (s.hls) s.hls.startLoad();
            return v.play();
        }
        var generation = ++s.generation;
        destroy(s);
        s.source = src; s.mode = 'direct'; s.retries = 0; s.changing = true;
        v.dataset.dtOriginal = src;
        var pending = (async function () {
            var hlsURL = await discover(src);
            if (!s.wanted || s.generation !== generation || !v.isConnected) return;
            if (hlsURL) {
                if (v.canPlayType('application/vnd.apple.mpegurl')) {
                    s.mode = 'native-hls'; v.src = hlsURL;
                } else {
                    try {
                        var Hls = await loadLibrary();
                        if (!s.wanted || s.generation !== generation || !v.isConnected) return;
                        if (Hls.isSupported()) {
                            s.mode = 'hls';
                            var h = s.hls = new Hls({
                                startLevel: 0, capLevelToPlayerSize: true,
                                maxBufferLength: slow() ? 12 : 24, maxMaxBufferLength: 40,
                                backBufferLength: 12, maxBufferSize: 24 * 1024 * 1024,
                                abrEwmaDefaultEstimate: slow() ? 350000 : 1000000
                            });
                            h.on(Hls.Events.MANIFEST_PARSED, function () { cap(s); });
                            h.on(Hls.Events.ERROR, function (_event, data) {
                                if (data.fatal && s.hls === h) { s.changing = false; recover(v, s, true); }
                            });
                            h.attachMedia(v); h.loadSource(hlsURL);
                        }
                    } catch (_) { /* direct fallback */ }
                }
            }
            if (!s.hls && s.mode !== 'native-hls') { s.mode = 'direct'; if (v.getAttribute('src') !== src) v.src = src; }
            v.preload = 'auto';
            restoreTime(v, s, s.time);
            return v.play();
        })();
        s.pending = pending;
        try { return await pending; } catch (error) { s.changing = false; if (v.error && s.generation === generation) recover(v, s, true); throw error; } finally { if (s.pending === pending) { s.pending = null; s.changing = false; } }
    }
    function pause(v) {
        var s = states.get(v);
        if (s) { s.wanted = false; s.generation++; s.pending = null; clearTimeout(s.timer); s.timer = null; if (s.hls) s.hls.stopLoad(); }
        v.pause();
    }
    function autoPlay(v) { play(v).catch(function () {}); }
    var watched = new Set(), visible = new Map(), selected = null;
    function choosePreview() {
        var blocked = document.hidden || !!document.querySelector('.reels-overlay.open, #pdpLightboxOverlay.open');
        var next = null, score = 0;
        if (!blocked) visible.forEach(function (ratio, v) {
            if (v.isConnected && ratio > score && ratio >= 0.35) { score = ratio; next = v; }
        });
        if (selected === next) return;
        if (selected) release(selected);
        selected = next;
        if (next) { next.muted = true; autoPlay(next); }
    }
    var observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) { visible.set(entry.target, entry.isIntersecting ? entry.intersectionRatio : 0); });
        choosePreview();
    }, { threshold: [0, 0.35, 0.65, 1] }) : null;
    function syncSuspended() {
        var modal = document.querySelector('.reels-overlay.open, #pdpLightboxOverlay.open');
        active.forEach(function (v) {
            var s = states.get(v);
            if (!s || watched.has(v)) return;
            var blocked = document.hidden || (modal && !modal.contains(v));
            if (blocked && s.wanted) { pause(v); s.suspended = true; }
            else if (!blocked && s.suspended) { s.suspended = false; autoPlay(v); }
        });
    }
    function scan() {
        watched.forEach(function (v) {
            if (!v.isConnected) { if (observer) observer.unobserve(v); visible.delete(v); watched.delete(v); release(v); }
        });
        if (observer) document.querySelectorAll('video.reel-cover-video, video.dt-auto-preview, video[autoplay]:not(.reel-video):not(.coyu-video-bg)').forEach(function (v) {
            if (watched.has(v) || v.closest('#pdpLightboxOverlay') || v.controls || /^(blob:|data:)/i.test(original(v))) return;
            watched.add(v); v.removeAttribute('autoplay'); release(v); observer.observe(v);
        });
        active.forEach(function (v) { if (!v.isConnected) release(v); });
        choosePreview(); syncSuspended();
    }
    document.addEventListener('visibilitychange', function () { choosePreview(); syncSuspended(); });
    window.addEventListener('online', function () {
        active.forEach(function (v) { var s = states.get(v); if (s && s.wanted) { s.retries = 0; clearTimeout(s.timer); s.timer = null; recover(v, s, true); } });
    });
    if (connection && connection.addEventListener) connection.addEventListener('change', function () {
        active.forEach(function (v) { var s = states.get(v); if (s) cap(s); });
    });
    // Native control players (admin gallery/CRM) retain their user-controlled UI.
    document.addEventListener('play', function (event) {
        var v = event.target;
        if (!v || v.tagName !== 'VIDEO' || !v.controls || states.has(v) || !original(v) || /^(blob:|data:)/i.test(original(v))) return;
        var s = state(v); s.time = v.currentTime || 0;
        play(v).catch(function () {});
    }, true);
    function diagnostics() {
        var modes = { hls: 0, 'native-hls': 0, direct: 0 };
        active.forEach(function (v) {
            var s = states.get(v);
            var m = (s && s.mode) || 'direct';
            modes[m] = (modes[m] || 0) + 1;
        });
        return {
            activeCount: active.size,
            watchedCount: watched.size,
            cacheSize: cache.size,
            streamDisabled: streamDisabledUntil > Date.now(),
            slowConnection: slow(),
            online: navigator.onLine !== false,
            modes: modes,
        };
    }
    window.DTVideo = { play: play, pause: pause, release: release, scan: scan, diagnostics: diagnostics };
    function boot() {
        scan();
        var queued = false;
        new MutationObserver(function () {
            if (queued) return; queued = true;
            requestAnimationFrame(function () { queued = false; scan(); });
        }).observe(document.body, { childList: true, subtree: true });
        var dialogs = new MutationObserver(function () { choosePreview(); syncSuspended(); });
        document.querySelectorAll('.reels-overlay, #pdpLightboxOverlay').forEach(function (el) {
            dialogs.observe(el, { attributes: true, attributeFilter: ['class'] });
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();

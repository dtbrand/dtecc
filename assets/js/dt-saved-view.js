/**
 * DT Brand's — Saved Storefront View Controller (PWA V4)
 * Loaded ONLY inside server-generated isolated guest views served offline by sw.js v17.
 * Preserves the exact real DT Brand storefront UI — adds only a compact notice pill,
 * blocks sensitive online-only actions, and verifies real JSON health before reloading.
 */
(function () {
    'use strict';
    if (window.__dtSavedViewBooted) return;
    window.__dtSavedViewBooted = true;
    window.DT_SAVED_VIEW = true;

    var RETRY_GUARD_KEY = 'dt_v4_saved_retry_ts';
    var RETRY_COUNT_KEY = 'dt_v4_saved_retry_cnt';
    var AUTO_RETRY_MAX = 2;
    var AUTO_RETRY_WINDOW_MS = 90000;

    function showToast(msg) {
        if (typeof window.dtToast === 'function') {
            window.dtToast(msg, 'info');
            return;
        }
        var el = document.getElementById('dtSavedToast');
        if (!el && document.body) {
            el = document.createElement('div');
            el.id = 'dtSavedToast';
            el.setAttribute('role', 'status');
            el.style.cssText =
                'position:fixed;left:12px;bottom:calc(116px + env(safe-area-inset-bottom,0px));z-index:20000020;' +
                'max-width:340px;padding:8px 12px;border-radius:999px;background:#14110E;color:#FAF5E8;' +
                'border:1px solid rgba(255,219,124,0.65);font-size:11.5px;font-weight:700;' +
                'box-shadow:0 8px 22px rgba(0,0,0,0.36);';
            document.body.appendChild(el);
        }
        if (!el) return;
        el.textContent = msg;
        el.style.display = 'block';
        clearTimeout(el._t);
        el._t = setTimeout(function () { el.style.display = 'none'; }, 2800);
    }

    function isRealHealthJson(res, data) {
        if (!res || !res.ok || res.status !== 200) return false;
        var ct = String((res.headers && res.headers.get('content-type')) || '').toLowerCase();
        if (ct.indexOf('application/json') === -1) return false; // Ignore captive portal HTML
        return !!(data && data.ok === true);
    }

    function checkRealOnlineAndReload(manual) {
        var btn = document.getElementById('dtSavedRetryBtn');
        var now = Date.now();
        var rawCnt = {};
        var pathKey = String(window.location.pathname || '/') + String(window.location.search || '');
        var rec = { ts: now, n: 0 };
        var last = 0;
        try {
            rawCnt = JSON.parse(sessionStorage.getItem(RETRY_COUNT_KEY) || '{}') || {};
            rec = rawCnt[pathKey] && now - Number(rawCnt[pathKey].ts || 0) < AUTO_RETRY_WINDOW_MS
                ? rawCnt[pathKey]
                : { ts: now, n: 0 };
            last = Number(sessionStorage.getItem(RETRY_GUARD_KEY) || 0);
            if (!manual && ((last && now - last < 8000) || Number(rec.n || 0) >= AUTO_RETRY_MAX)) {
                return Promise.resolve(false);
            }
        } catch (_e) {}
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Checking...';
        }
        var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        var to = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_a) {} }, 5000) : null;
        return fetch('/api/health.php', { cache: 'no-store', credentials: 'omit', signal: ctrl ? ctrl.signal : undefined })
            .then(function (res) {
                if (to) clearTimeout(to);
                return res.json().catch(function () { return null; }).then(function (d) {
                    if (!isRealHealthJson(res, d)) throw new Error('not_live');
                    try {
                        if (manual) {
                            delete rawCnt[pathKey];
                        } else {
                            rawCnt[pathKey] = { ts: rec.ts || now, n: Number(rec.n || 0) + 1 };
                        }
                        sessionStorage.setItem(RETRY_GUARD_KEY, String(now));
                        sessionStorage.setItem(RETRY_COUNT_KEY, JSON.stringify(rawCnt));
                    } catch (_e) {}
                    window.location.replace(window.location.href);
                    return true;
                });
            })
            .catch(function () {
                if (manual) showToast('Still offline — showing saved guest preview.');
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = 'Retry';
                }
                return false;
            });
    }

    function installNoticeBar() {
        if (!document.body || document.getElementById('dtSavedViewBar')) return;
        var isMissing = document.documentElement.getAttribute('data-dt-saved-missing') === '1';
        var bar = document.createElement('div');
        bar.id = 'dtSavedViewBar';
        bar.setAttribute('role', 'status');
        bar.setAttribute('aria-live', 'polite');
        bar.style.cssText =
            'position:fixed;left:12px;right:12px;bottom:calc(68px + env(safe-area-inset-bottom,0px));z-index:99984;' +
            'max-width:460px;margin:0 auto;padding:7px 12px;border-radius:999px;' +
            'background:rgba(20,17,14,0.95);border:1px solid rgba(255,219,124,0.58);color:#FAF5E8;' +
            'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:11.5px;font-weight:700;' +
            'display:flex;align-items:center;justify-content:space-between;gap:8px;box-shadow:0 10px 24px rgba(0,0,0,0.34);';

        var label = document.createElement('span');
        label.style.cssText = 'display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
        var dot = document.createElement('span');
        dot.style.cssText = 'width:7px;height:7px;border-radius:50%;background:#FFDB7C;flex-shrink:0;';
        var txt = document.createElement('span');
        txt.textContent = isMissing
            ? 'Item not saved offline · Showing saved collection'
            : 'Saved guest preview · Live price & stock when online';
        label.appendChild(dot);
        label.appendChild(txt);

        var retry = document.createElement('button');
        retry.id = 'dtSavedRetryBtn';
        retry.type = 'button';
        retry.textContent = 'Retry';
        retry.style.cssText =
            'flex-shrink:0;border:1px solid rgba(255,219,124,0.65);background:rgba(255,219,124,0.16);' +
            'color:#FFDB7C;border-radius:999px;padding:3px 10px;min-height:28px;font-size:11px;font-weight:800;cursor:pointer;';
        retry.addEventListener('click', function () { checkRealOnlineAndReload(true); });

        bar.appendChild(label);
        bar.appendChild(retry);
        document.body.appendChild(bar);
    }

    function guardSensitiveActions() {
        // Cold saved view is strictly read-only: NEVER write to a guessed guest identity or queue checkout/payment/OTP
        var blockedMsg = 'Internet required — reconnect to check live price, stock & complete this action.';
        window.dtRequireOnlineForAction = function (actionLabel) {
            showToast('Internet required for ' + (actionLabel || 'this action') + '.');
            return false;
        };
        document.addEventListener('click', function (ev) {
            var target = ev.target && ev.target.closest ? ev.target.closest('button, a, [role="button"]') : null;
            if (!target) return;
            if (target.id === 'dtSavedRetryBtn') return;
            var href = String(target.getAttribute && target.getAttribute('href') || '');
            var text = String(target.textContent || '').trim();
            var isSensitiveLink = /^\/(checkout|payment|login|register|account|orders|track|wholesale|reseller|retailer|admin)/i.test(href);
            var isSensitiveBtn = /(buy now|checkout|place order|pay now|send otp|sign in|login|submit review|write a review|cancel order|refund)/i.test(text);
            if (isSensitiveLink || isSensitiveBtn) {
                ev.preventDefault();
                ev.stopPropagation();
                showToast(blockedMsg);
            }
        }, true);

        document.addEventListener('submit', function (ev) {
            var form = ev.target;
            var action = String((form && form.getAttribute && form.getAttribute('action')) || '');
            if (action && !/shop/i.test(action)) {
                ev.preventDefault();
                ev.stopPropagation();
                showToast(blockedMsg);
            }
        }, true);
    }

    function init() {
        installNoticeBar();
        guardSensitiveActions();
        window.addEventListener('online', function () { checkRealOnlineAndReload(false); });
        // v4b: Auto-check real /api/health.php JSON on load (guarded against loops by 8s sessionStorage key)
        // so transient mobile radio blips never leave "Saved guest preview" stuck when actually online.
        setTimeout(function () {
            checkRealOnlineAndReload(false);
        }, 350);
    }

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
        else init();
    }

    window.dtSavedView = {
        isRealHealthJson: isRealHealthJson,
        checkRealOnlineAndReload: checkRealOnlineAndReload,
    };
})();

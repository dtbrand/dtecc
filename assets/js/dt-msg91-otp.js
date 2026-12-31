/**
 * DT Brand's — Lazy-Loaded MSG91 OTP Widget Integration
 * - Zero render-blocking 3rd-party JS on initial page load.
 * - Reads widgetId/tokenAuth dynamically from /api/auth.php?action=msg91_widget_config (no secrets in git).
 * - Always verifies the MSG91 access-token server-side via /api/auth.php?action=msg91_widget_verify.
 */
(function () {
    'use strict';

    var SCRIPT_URLS = [
        'https://verify.msg91.com/otp-provider.js',
        'https://verify.phone91.com/otp-provider.js',
    ];
    var _scriptLoading = null;
    var _configCache = null;

    function fetchWidgetConfig() {
        if (_configCache) return Promise.resolve(_configCache);
        return fetch('/api/auth.php?action=msg91_widget_config&_t=' + Date.now(), {
            credentials: 'same-origin',
            cache: 'no-store',
        })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .then(function (d) {
                if (d && d.success && d.configured && d.widget_id && d.token_auth) {
                    _configCache = d;
                    return d;
                }
                return null;
            })
            .catch(function () {
                return null;
            });
    }

    function loadOtpProviderScript() {
        if (typeof window.initSendOTP === 'function') return Promise.resolve(true);
        if (_scriptLoading) return _scriptLoading;
        _scriptLoading = new Promise(function (resolve, reject) {
            var idx = 0;
            function attempt() {
                if (idx >= SCRIPT_URLS.length) {
                    _scriptLoading = null;
                    reject(new Error('Could not load MSG91 OTP widget script.'));
                    return;
                }
                var s = document.createElement('script');
                s.src = SCRIPT_URLS[idx];
                s.async = true;
                s.onload = function () {
                    if (typeof window.initSendOTP === 'function') {
                        resolve(true);
                    } else {
                        idx++;
                        attempt();
                    }
                };
                s.onerror = function () {
                    idx++;
                    attempt();
                };
                document.head.appendChild(s);
            }
            attempt();
        });
        return _scriptLoading;
    }

    function verifyMsg91TokenWithServer(accessToken, identifier) {
        return fetch('/api/auth.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'msg91_widget_verify',
                access_token: accessToken,
                identifier: identifier || '',
            }),
        }).then(function (r) {
            return r.json().catch(function () {
                return { success: false, message: 'Invalid verification response.' };
            });
        });
    }

    function openMsg91OtpWidget(opts) {
        opts = opts || {};
        var identifier = String(opts.identifier || '').trim();
        var exposeMethods = opts.exposeMethods === true;
        var onSuccess = typeof opts.onSuccess === 'function' ? opts.onSuccess : function () {};
        var onError = typeof opts.onError === 'function' ? opts.onError : function () {};

        return fetchWidgetConfig()
            .then(function (cfg) {
                if (!cfg) {
                    throw new Error('MSG91 OTP Widget is not configured yet in Admin Integrations / Worker Secrets.');
                }
                return loadOtpProviderScript().then(function () {
                    return cfg;
                });
            })
            .then(function (cfg) {
                var configuration = {
                    widgetId: cfg.widget_id,
                    tokenAuth: cfg.token_auth,
                    exposeMethods: exposeMethods,
                    success: function (data) {
                        var token =
                            (data && (data.message || data['access-token'] || data.access_token || data.token)) || '';
                        if (typeof data === 'string') token = data;
                        verifyMsg91TokenWithServer(token, identifier).then(function (res) {
                            if (res && res.success) {
                                onSuccess(res, data);
                            } else {
                                onError((res && res.message) || 'Server OTP verification failed.');
                            }
                        });
                    },
                    failure: function (err) {
                        onError((err && (err.message || err.reason)) || 'OTP verification failed or cancelled.');
                    },
                };
                if (identifier) configuration.identifier = identifier;
                window.initSendOTP(configuration);
                return configuration;
            })
            .catch(function (err) {
                onError((err && err.message) || 'Unable to launch OTP widget.');
                return null;
            });
    }

    window.DT_MSG91_OTP = {
        getConfig: fetchWidgetConfig,
        loadScript: loadOtpProviderScript,
        verifyToken: verifyMsg91TokenWithServer,
        open: openMsg91OtpWidget,
    };
    window.openMsg91OtpWidget = openMsg91OtpWidget;
})();

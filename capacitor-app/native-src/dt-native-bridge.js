/**
 * DT Brand's & Jai Hanuman Tex — Non-Visual Native Bridge for Capacitor Android & iOS
 * Preserves 100.0% of the original HTML/CSS/JS UI without modifying any visual styles.
 *
 * Responsibilities:
 *  1. Forward relative /api/... fetch() & XHR requests to window.DT_API_ORIGIN.
 *  2. Rewrite internal PHP/clean route clicks to bundled local HTML pages.
 *  3. Hand off WhatsApp (wa.me / api.whatsapp.com), UPI (upi://), tel:, mailto: to native OS.
 *  4. Expose window.DT_NATIVE backed by real Capacitor plugins (Camera, Share, Haptics, Network, Preferences, App).
 *  5. Handle Android hardware Back button & deep links (dtbrand://...).
 */
(function () {
  'use strict';

  var API_ORIGIN = (window.DT_API_ORIGIN || 'https://dt.dt-brands.workers.dev').replace(/\/+$/, '');

  function resolveApiUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
    if (rawUrl.indexOf('/api/') === 0) {
      return API_ORIGIN + rawUrl;
    }
    if (rawUrl.indexOf('./api/') === 0) {
      return API_ORIGIN + rawUrl.slice(1);
    }
    if (rawUrl.indexOf('api/') === 0) {
      return API_ORIGIN + '/' + rawUrl;
    }
    return rawUrl;
  }

  // ── 1. Transparent fetch() proxy + live CSRF & /media/ URL rewrite ───────
  function resolveMediaValue(val) {
    if (typeof val === 'string') {
      if (val.indexOf('/media/') === 0 || val.indexOf('/uploads/') === 0) {
        return API_ORIGIN + val;
      }
      return val;
    }
    if (Array.isArray(val)) {
      for (var i = 0; i < val.length; i++) {
        val[i] = resolveMediaValue(val[i]);
      }
      return val;
    }
    if (val && typeof val === 'object') {
      var keys = Object.keys(val);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        val[key] = resolveMediaValue(val[key]);
      }
    }
    return val;
  }

  function syncCsrfToken(token) {
    if (!token || typeof token !== 'string') return;
    window.DT_CSRF_TOKEN = token;
    var meta = document.querySelector && document.querySelector('meta[name="csrf-token"]');
    if (meta) meta.setAttribute('content', token);
  }

  function wrapApiResponse(promise, urlStr) {
    var isAuth = typeof urlStr === 'string' && urlStr.indexOf('/api/auth') !== -1;
    var isApi = typeof urlStr === 'string' && urlStr.indexOf('/api/') !== -1;
    if (!isApi) return promise;
    return promise.then(function (resp) {
      var ct = (resp.headers && resp.headers.get && resp.headers.get('content-type')) || '';
      if (ct.indexOf('application/json') === -1 && ct.indexOf('+json') === -1) {
        return resp;
      }
      return resp
        .clone()
        .json()
        .then(function (data) {
          if (isAuth && data && data.csrf_token) syncCsrfToken(data.csrf_token);
          var raw = JSON.stringify(data);
          if (raw.indexOf('"/media/') === -1 && raw.indexOf('"/uploads/') === -1) {
            return resp;
          }
          var rewritten = resolveMediaValue(data);
          var headers = new Headers(resp.headers);
          headers.delete('content-length');
          headers.delete('content-encoding');
          headers.set('content-type', 'application/json; charset=utf-8');
          return new Response(JSON.stringify(rewritten), {
            status: resp.status,
            statusText: resp.statusText,
            headers: headers,
          });
        })
        .catch(function () {
          return resp;
        });
    });
  }

  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      try {
        if (typeof input === 'string') {
          var target = resolveApiUrl(input);
          if (target !== input) {
            var nextInit = Object.assign({}, init || {}, { credentials: 'include' });
            return wrapApiResponse(origFetch(target, nextInit), target);
          }
        } else if (input && typeof input.url === 'string') {
          var parsed = new URL(input.url, window.location.origin);
          if (parsed.origin === window.location.origin && parsed.pathname.indexOf('/api/') === 0) {
            var abs = API_ORIGIN + parsed.pathname + parsed.search;
            var cloned = new Request(abs, input);
            var reqInit = Object.assign({}, init || {}, { credentials: 'include' });
            return wrapApiResponse(origFetch(cloned, reqInit), abs);
          }
        }
      } catch (_err) {
        // Fall back to original fetch
      }
      return origFetch(input, init);
    };
  }

  // ── 2. Transparent XMLHttpRequest proxy for /api/* ───────────────────────
  if (typeof window.XMLHttpRequest === 'function') {
    var origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof url === 'string') {
        var resolved = resolveApiUrl(url);
        if (resolved !== url) {
          args[1] = resolved;
          this.withCredentials = true;
        }
      }
      return origOpen.apply(this, args);
    };
  }

  // ── 3. Route Mapper for Bundled Local HTML Pages ─────────────────────────
  var ROUTE_MAP = {
    '/': '/index.html',
    '/index.php': '/index.html',
    '/index': '/index.html',
    '/shop': '/shop.html',
    '/shop.php': '/shop.html',
    '/cart': '/cart.html',
    '/cart.php': '/cart.html',
    '/checkout': '/checkout.html',
    '/checkout.php': '/checkout.html',
    '/wishlist': '/wishlist.html',
    '/wishlist.php': '/wishlist.html',
    '/account': '/account.html',
    '/account.php': '/account.html',
    '/track': '/track.html',
    '/track.php': '/track.html',
    '/wholesale': '/wholesale.html',
    '/wholesale.php': '/wholesale.html',
    '/reseller': '/reseller.html',
    '/reseller.php': '/reseller.html',
    '/retailer': '/retailer.html',
    '/retailer.php': '/retailer.html',
    '/about-us': '/about-us.html',
    '/about-us.php': '/about-us.html',
    '/contact': '/contact.html',
    '/contact.php': '/contact.html',
    '/privacy': '/privacy.html',
    '/privacy.php': '/privacy.html',
    '/shipping': '/shipping.html',
    '/shipping.php': '/shipping.html',
    '/terms': '/terms.html',
    '/terms.php': '/terms.html',
  };

  function mapLocalRoute(pathname, search, hash) {
    var clean = (pathname || '/').replace(/\/+$/, '') || '/';
    if (ROUTE_MAP[clean]) {
      return ROUTE_MAP[clean] + (search || '') + (hash || '');
    }
    if (clean === '/product.php' || clean === '/product') {
      var params = new URLSearchParams(search || '');
      var pid = params.get('id') || '1';
      var num = parseInt(pid, 10);
      var target = num >= 1 && num <= 8 ? '/product-' + num + '.html' : '/product-1.html';
      return target + (search || '') + (hash || '');
    }
    var prodPathMatch = clean.match(/^\/product\/(\d+)$/);
    if (prodPathMatch) {
      var idNum = parseInt(prodPathMatch[1], 10);
      return (idNum >= 1 && idNum <= 8 ? '/product-' + idNum + '.html' : '/product-1.html') + (search || '') + (hash || '');
    }
    return null;
  }

  function isExternalNativeScheme(href) {
    return /^(upi:|tel:|mailto:|sms:|whatsapp:|intent:|https:\/\/wa\.me\/|https:\/\/api\.whatsapp\.com\/)/i.test(href);
  }

  document.addEventListener(
    'click',
    function (evt) {
      var anchor = evt.target && evt.target.closest ? evt.target.closest('a[href]') : null;
      if (!anchor) return;
      var href = anchor.getAttribute('href') || '';
      if (!href || href.charAt(0) === '#' || href.indexOf('javascript:') === 0) return;

      if (isExternalNativeScheme(href)) {
        evt.preventDefault();
        openNativeExternal(href);
        return;
      }

      try {
        var u = new URL(href, window.location.origin);
        if (u.origin === window.location.origin || u.origin === API_ORIGIN) {
          if (u.pathname.indexOf('/api/') === 0) return;
          var mapped = mapLocalRoute(u.pathname, u.search, u.hash);
          if (mapped && mapped !== u.pathname + u.search + u.hash) {
            evt.preventDefault();
            window.location.href = mapped;
          }
        }
      } catch (_err) {
        // Leave default link behavior
      }
    },
    true
  );

  // ── 4. Real Capacitor Native Plugin Wrapper ──────────────────────────────
  function getPlugins() {
    return (window.Capacitor && window.Capacitor.Plugins) || {};
  }

  function openNativeExternal(url) {
    var plugins = getPlugins();
    if (/^https?:\/\//i.test(url) && !/wa\.me|api\.whatsapp\.com/i.test(url) && plugins.Browser) {
      plugins.Browser.open({ url: url }).catch(function () {
        window.open(url, '_system');
      });
      return;
    }
    window.open(url, '_system');
  }

  window.DT_NATIVE = {
    isNative: function () {
      return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    },
    apiOrigin: API_ORIGIN,
    share: async function (opts) {
      var plugins = getPlugins();
      if (plugins.Share) {
        return plugins.Share.share({
          title: opts.title || "DT Brand's",
          text: opts.text || '',
          url: opts.url || undefined,
          dialogTitle: opts.dialogTitle || 'Share Catalogue',
        });
      }
      if (navigator.share) return navigator.share(opts);
      return null;
    },
    pickPhoto: async function (source) {
      var plugins = getPlugins();
      if (!plugins.Camera) return null;
      return plugins.Camera.getPhoto({
        quality: 85,
        allowEditing: false,
        resultType: 'uri',
        source: source === 'camera' ? 'CAMERA' : 'PHOTOS',
      });
    },
    hapticTap: function () {
      var plugins = getPlugins();
      if (plugins.Haptics) {
        plugins.Haptics.impact({ style: 'LIGHT' }).catch(function () {});
      }
    },
    openExternal: openNativeExternal,
  };

  // ── 5. Lifecycle: Back button, Deep links, Network, SplashScreen, CSRF ───
  document.addEventListener('DOMContentLoaded', function () {
    var plugins = getPlugins();

    // Hydrate live session CSRF token so checkout/account/B2B mutations never use a stale export token.
    if (typeof window.fetch === 'function') {
      window
        .fetch('/api/auth.php?action=session', { credentials: 'include' })
        .catch(function () {});
    }

    // Rewrite any relative /media/... or /uploads/... DOM image/video URLs to live API_ORIGIN
    function fixRelativeMediaEl(el) {
      if (!el || !el.getAttribute) return;
      ['src', 'data-src', 'poster'].forEach(function (attr) {
        var v = el.getAttribute(attr);
        if (v && (v.indexOf('/media/') === 0 || v.indexOf('/uploads/') === 0)) {
          el.setAttribute(attr, API_ORIGIN + v);
        }
      });
    }
    try {
      document.querySelectorAll('img,video,source').forEach(fixRelativeMediaEl);
      var mediaObserver = new MutationObserver(function (mutations) {
        mutations.forEach(function (m) {
          if (m.type === 'attributes') fixRelativeMediaEl(m.target);
          if (m.addedNodes) {
            m.addedNodes.forEach(function (n) {
              if (n.nodeType !== 1) return;
              fixRelativeMediaEl(n);
              if (n.querySelectorAll) {
                n.querySelectorAll('img,video,source').forEach(fixRelativeMediaEl);
              }
            });
          }
        });
      });
      mediaObserver.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'data-src', 'poster'],
      });
    } catch (_e) {}

    // Trigger immediate live catalog & category sync on load instead of waiting 15-20s for setInterval
    setTimeout(function () {
      try {
        document.dispatchEvent(new Event('visibilitychange'));
      } catch (_e) {}
    }, 300);

    if (plugins.SplashScreen && typeof plugins.SplashScreen.hide === 'function') {
      setTimeout(function () {
        plugins.SplashScreen.hide().catch(function () {});
      }, 250);
    }

    if (plugins.App && typeof plugins.App.addListener === 'function') {
      plugins.App.addListener('backButton', function (state) {
        if (state && state.canGoBack && window.history.length > 1) {
          window.history.back();
        } else if (window.location.pathname !== '/index.html' && window.location.pathname !== '/') {
          window.location.href = '/index.html';
        } else if (typeof plugins.App.exitApp === 'function') {
          plugins.App.exitApp();
        }
      });

      plugins.App.addListener('appUrlOpen', function (data) {
        if (!data || !data.url) return;
        try {
          var parsed = new URL(data.url);
          var isCustomScheme = parsed.protocol === 'dtbrand:';
          var deepPath = isCustomScheme && parsed.hostname
            ? '/' + parsed.hostname + (parsed.pathname || '')
            : parsed.pathname;
          var mapped = mapLocalRoute(deepPath, parsed.search, parsed.hash);
          if (mapped) window.location.href = mapped;
        } catch (_err) {
          // Ignore malformed deep link
        }
      });
    }

    // Subtle non-intrusive offline indicator (only appears when actually offline)
    if (plugins.Network && typeof plugins.Network.addListener === 'function') {
      var offlineBar = null;
      var updateOffline = function (connected) {
        if (connected) {
          if (offlineBar) {
            offlineBar.remove();
            offlineBar = null;
          }
          return;
        }
        if (offlineBar) return;
        offlineBar = document.createElement('div');
        offlineBar.setAttribute('role', 'status');
        offlineBar.style.cssText =
          'position:fixed;bottom:14px;left:14px;right:14px;z-index:2147483647;background:#181512;color:#FAF5E8;border:1.5px solid #D4AF37;border-radius:10px;padding:10px 14px;font:600 12.5px Inter,sans-serif;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,0.45);';
        offlineBar.textContent = 'Offline — showing bundled storefront UI. Reconnect to place orders.';
        document.body.appendChild(offlineBar);
      };
      plugins.Network.getStatus()
        .then(function (s) {
          updateOffline(s.connected);
        })
        .catch(function () {});
      plugins.Network.addListener('networkStatusChange', function (s) {
        updateOffline(s.connected);
      });
    }
  });
})();

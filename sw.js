/**
 * sw.js — DT Brand's & Jai Hanuman Tex High-Speed PWA Service Worker (Flipkart-like Instant Feel)
 *
 * Strategy:
 * - ALWAYS bypass/network-only for /api/*, /admin/*, and non-GET requests (live prices, orders & auth).
 * - Storefront HTML navigations: navigationPreload + live network-first with 6s timeout & branded offline card
 *   so deleted products, updated prices, and hero banners are NEVER served stale.
 * - Static CSS & JS (/assets/css/*, /assets/js/*): Stale-While-Revalidate (instant ~2ms load + background update;
 *   versioned ?v= query strings automatically fetch fresh on every deploy).
 * - Static images, icons & fonts: Cache-First in bounded media cache (max 120 entries, zero storage bloat).
 */
const SHELL_CACHE = 'dt-brands-shell-v13';
const MEDIA_CACHE = 'dt-brands-media-v13';
const HTML_CACHE = 'dt-brands-html-v13';
const VALID_CACHES = [SHELL_CACHE, MEDIA_CACHE, HTML_CACHE];
const MAX_MEDIA_ENTRIES = 320;
const MAX_HTML_ENTRIES = 50;
const NAV_TIMEOUT_MS = 2000;
const NAV_TIMEOUT_SAVE_DATA_MS = 950;

const CORE_PRECACHE = [
    '/assets/images/icon-192.png?v=3',
    '/assets/images/icon-512.png?v=3',
    '/assets/images/icon-maskable-512.png?v=3',
    '/assets/images/logo.webp',
    '/assets/images/no-image.svg',
    '/manifest.json',
];

const OFFLINE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline — DT Brand's</title>
<style>
body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;background:#14110E;color:#FAF5E8;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:24px;box-sizing:border-box;text-align:center;}
.card{max-width:340px;width:100%;background:rgba(255,255,255,0.04);border:1.5px solid rgba(212,175,55,0.5);border-radius:20px;padding:28px 22px;}
img{width:84px;height:84px;border-radius:50%;border:2px solid #D4AF37;box-shadow:0 0 0 2px #CBD5E1;margin-bottom:14px;}
h1{font-size:19px;margin:0 0 8px;color:#F5D061;letter-spacing:.02em;}
p{font-size:13.5px;color:#CFC3A8;line-height:1.5;margin:0 0 18px;}
button{background:linear-gradient(135deg,#D4AF37,#F5D061);color:#14110E;border:none;border-radius:999px;padding:11px 26px;font-weight:800;font-size:14px;cursor:pointer;}
small{display:block;margin-top:14px;color:#9CA3AF;font-size:11.5px;}
</style>
</head>
<body>
<div class="card">
<img src="/assets/images/icon-192.png?v=3" alt="DT Brand's">
<h1>You're Offline</h1>
<p>DT Brand's couldn't reach the internet right now. Check your connection and tap Retry to load live sarees & orders.</p>
<button onclick="location.reload()">Retry Now</button>
<small>Official WhatsApp Support: +91 70463 63528</small>
</div>
</body>
</html>`;

async function trimCache(cacheName, maxEntries) {
    try {
        const cache = await caches.open(cacheName);
        const keys = await cache.keys();
        if (keys.length <= maxEntries) return;
        const removeCount = keys.length - maxEntries;
        await Promise.all(keys.slice(0, removeCount).map((k) => cache.delete(k)));
    } catch {
        /* ignore quota errors */
    }
}

function offlineResponse() {
    return new Response(OFFLINE_HTML, {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
    });
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(SHELL_CACHE)
            .then((cache) => Promise.all(CORE_PRECACHE.map((u) => cache.add(u).catch(() => null))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        Promise.all([
            caches
                .keys()
                .then((keys) =>
                    Promise.all(keys.filter((k) => !VALID_CACHES.includes(k)).map((k) => caches.delete(k)))
                ),
            self.registration && self.registration.navigationPreload
                ? self.registration.navigationPreload.enable().catch(() => null)
                : Promise.resolve(),
        ]).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;

    // 1. NEVER cache API calls, admin pages, or worker control endpoints
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin') || url.pathname === '/sw.js') {
        return;
    }

    // 2. Storefront HTML navigations:
    //    - ONLY role-independent static info pages use Stale-While-Revalidate (~5ms instant load).
    //    - /, /shop, /product.php, cart, checkout, account, B2B portals embed live role-specific prices & sessions
    //      so they MUST be strictly network-first (prevents stale Wholesale/Guest/Reseller price bleed on login/logout!).
    if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
        const isStaticPublicInfo = /^\/(about-us|contact|privacy|shipping|terms)(\.php|\.html|\/)?$/i.test(
            url.pathname
        );
        const saveData = req.headers.get('save-data') === 'on';
        const timeoutMs = saveData ? NAV_TIMEOUT_SAVE_DATA_MS : NAV_TIMEOUT_MS;
        event.respondWith(
            (async () => {
                if (isStaticPublicInfo) {
                    const cache = await caches.open(HTML_CACHE);
                    const cachedHtml = await cache.match(req);
                    const bgFetch = fetch(req)
                        .then((fresh) => {
                            if (fresh && fresh.ok && fresh.status === 200) {
                                cache
                                    .put(req, fresh.clone())
                                    .then(() => trimCache(HTML_CACHE, MAX_HTML_ENTRIES))
                                    .catch(() => null);
                            }
                            return fresh;
                        })
                        .catch(() => cachedHtml || offlineResponse());
                    if (cachedHtml) {
                        event.waitUntil(bgFetch);
                        return cachedHtml;
                    }
                    const preloaded = event.preloadResponse ? await event.preloadResponse.catch(() => null) : null;
                    if (preloaded && preloaded.ok && preloaded.status === 200) {
                        cache
                            .put(req, preloaded.clone())
                            .then(() => trimCache(HTML_CACHE, MAX_HTML_ENTRIES))
                            .catch(() => null);
                        return preloaded;
                    }
                    return bgFetch;
                }
                const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
                const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
                try {
                    const preloaded = event.preloadResponse ? await event.preloadResponse.catch(() => null) : null;
                    const res = preloaded || (await fetch(req, controller ? { signal: controller.signal } : undefined));
                    if (timer) clearTimeout(timer);
                    return res;
                } catch {
                    if (timer) clearTimeout(timer);
                    return offlineResponse();
                }
            })()
        );
        return;
    }

    // 3. Static CSS & JS: Stale-While-Revalidate for instant Flipkart-like repeat transitions
    if (url.pathname.startsWith('/assets/') && /\.(css|js)$/i.test(url.pathname)) {
        event.respondWith(
            caches.open(SHELL_CACHE).then(async (cache) => {
                const cached = await cache.match(req);
                const netPromise = fetch(req)
                    .then((res) => {
                        if (res && res.ok && res.status === 200) {
                            cache.put(req, res.clone()).catch(() => null);
                        }
                        return res;
                    })
                    .catch(() => cached || Response.error());
                return cached || netPromise;
            })
        );
        return;
    }

    // 4. Static images, /media/* uploaded photos (not streaming videos), icons & fonts: Cache-First bounded FIFO
    const isMediaPhoto =
        url.pathname.startsWith('/media/') && !/\.(mp4|webm|mov|m4v|ogv|ogg)(\?|$)/i.test(url.pathname);
    if (isMediaPhoto || /\.(png|jpe?g|webp|svg|ico|woff2?)$/i.test(url.pathname)) {
        event.respondWith(
            caches.open(MEDIA_CACHE).then(async (cache) => {
                const cached = await cache.match(req);
                if (cached) return cached;
                try {
                    const res = await fetch(req);
                    const cType = String((res && res.headers && res.headers.get('content-type')) || '');
                    if (res && res.ok && res.status === 200 && !cType.startsWith('video/')) {
                        cache
                            .put(req, res.clone())
                            .then(() => trimCache(MEDIA_CACHE, MAX_MEDIA_ENTRIES))
                            .catch(() => null);
                    }
                    return res;
                } catch {
                    return cached || Response.error();
                }
            })
        );
    }
});

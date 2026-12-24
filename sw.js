/**
 * sw.js — DT Brand's & Jai Hanuman Tex PWA Service Worker
 *
 * Strategy:
 * - ALWAYS network-only for /api/*, /admin/*, POST/PUT/DELETE, and HTML navigations
 *   so deleted products, prices, banners, and orders are NEVER served stale.
 * - Stylish branded offline fallback HTML if the device has NO internet on navigation.
 * - Cache-first ONLY for static icons, images & fonts for instant native-app speed.
 */
const CACHE_NAME = 'dt-brands-static-v3';
const STATIC_PRECACHE = [
    '/assets/images/icon-192.png?v=3',
    '/assets/images/icon-512.png?v=3',
    '/assets/images/icon-maskable-512.png?v=3',
    '/assets/images/logo.png',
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

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(CACHE_NAME)
            .then((cache) => cache.addAll(STATIC_PRECACHE).catch(() => null))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;

    // Never cache API calls or admin pages
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) {
        return;
    }

    // Storefront HTML navigations: ALWAYS live network, branded offline fallback if disconnected
    if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
        event.respondWith(
            fetch(req).catch(
                () =>
                    new Response(OFFLINE_HTML, {
                        status: 200,
                        headers: { 'content-type': 'text/html; charset=utf-8' },
                    })
            )
        );
        return;
    }

    // Cache-first only for static images/icons/fonts
    if (/\.(png|jpe?g|webp|svg|ico|woff2?)$/i.test(url.pathname)) {
        event.respondWith(
            caches.match(req).then((cached) => {
                if (cached) return cached;
                return fetch(req)
                    .then((res) => {
                        if (res && res.ok && res.status === 200) {
                            const copy = res.clone();
                            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => null);
                        }
                        return res;
                    })
                    .catch(() => cached || Response.error());
            })
        );
    }
});

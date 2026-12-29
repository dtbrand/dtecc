import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.cwd();
const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const workerSrc = fs.readFileSync(path.join(ROOT, 'cloudflare/worker.js'), 'utf8');
const liveSrc = fs.readFileSync(path.join(ROOT, 'assets/js/dt-storefront-live.js'), 'utf8');
const cartSrc = fs.readFileSync(path.join(ROOT, 'assets/js/dt-cart-sync.js'), 'utf8');

let passed = 0;
let failed = 0;
async function check(id, name, fn) {
    try {
        await fn();
        passed++;
        console.log(`PASS ${id} — ${name}`);
    } catch (err) {
        failed++;
        console.error(`FAIL ${id} — ${name}: ${err && err.message ? err.message : err}`);
    }
}

function makeSwEnv(opts = {}) {
    const store = new Map();
    const listeners = { install: [], activate: [], fetch: [], message: [] };
    if (opts.initial) {
        for (const [k, entries] of Object.entries(opts.initial)) {
            store.set(k, new Map(Object.entries(entries).map(([u, r]) => [u, r.clone()])));
        }
    }
    const caches = {
        async open(n) {
            if (!store.has(n)) store.set(n, new Map());
            const m = store.get(n);
            return {
                async match(req) {
                    const u = typeof req === 'string' ? req : req.url;
                    const p = new URL(u, 'https://dt.dt-brands.workers.dev');
                    for (const c of [u, p.pathname + p.search, p.href]) {
                        if (m.has(c)) return m.get(c).clone();
                    }
                    return undefined;
                },
                async put(req, res) {
                    const u = typeof req === 'string' ? req : req.url;
                    const p = new URL(u, 'https://dt.dt-brands.workers.dev');
                    m.set(p.pathname + p.search, res.clone());
                },
                async delete(req) { return m.delete(req); },
                async keys() { return [...m.keys()].map((k) => ({ url: new URL(k, 'https://dt.dt-brands.workers.dev').href })); },
            };
        },
        async keys() { return [...store.keys()]; },
        async delete(n) { return store.delete(n); },
    };
    const ctx = vm.createContext({
        self: {
            location: { origin: 'https://dt.dt-brands.workers.dev' },
            registration: { navigationPreload: { enable: async () => {} } },
            clients: { claim: async () => {} },
            skipWaiting: async () => {},
            addEventListener: (t, f) => (listeners[t] ||= []).push(f),
        },
        caches,
        fetch: opts.fetchImpl || (async () => { throw new Error('offline'); }),
        URL, Response, Headers, Request, AbortController, setTimeout, clearTimeout, Promise, console, Date,
    });
    vm.runInContext(swSrc, ctx, { filename: 'sw.js' });
    return { ctx, store, listeners };
}

await check('V3-01', 'Emitted offlineResponse().text() inline <script> parses cleanly (String.raw)', async () => {
    const { ctx } = makeSwEnv();
    const res = vm.runInContext('offlineResponse(false)', ctx);
    const html = await res.text();
    const m = html.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(m && m[1], 'inline script present in emitted HTML');
    new vm.Script(m[1], { filename: 'emitted-offline-inline.js' });
    assert.match(html, /public_v===2/);
    assert.match(html, /Reconnect &amp; Retry/);
    assert.match(html, /draft_ops/);
    assert.equal(html.includes("\\'/assets/images/no-image.svg\\'"), false);
});

await check('V3-02', 'Versioned /manifest.json?v=5 serves offline from SHELL_CACHE (exact & base fallback)', async () => {
    const { listeners } = makeSwEnv({
        initial: {
            'dt-brands-shell-v16': {
                '/manifest.json': new Response('{"name":"DT Brand"}', { status: 200, headers: { 'content-type': 'application/manifest+json' } }),
            },
        },
    });
    let outP = null;
    listeners.fetch.forEach((fn) => fn({
        request: { url: 'https://dt.dt-brands.workers.dev/manifest.json?v=5', method: 'GET', mode: 'cors', headers: new Headers() },
        respondWith: (p) => { outP = p; },
        waitUntil: () => {},
    }));
    assert.ok(outP, 'manifest request intercepted');
    const r = await outP;
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(await r.text()).name, 'DT Brand');
});

await check('V3-03', 'Worker publishes DT_LIVE_CATALOG_META, DT_WISHLIST_SCOPE=product, 140ms fade & spd14', () => {
    assert.match(workerSrc, /window\.DT_LIVE_CATALOG_META=\{complete:true,scope:"public_catalog"/);
    assert.match(workerSrc, /window\.DT_WISHLIST_SCOPE="product"/);
    assert.match(workerSrc, /transition:opacity \.14s ease-out;/);
    assert.match(workerSrc, /dt-storefront-live\.js\?v=spd14/);
});

await check('V3-04', 'Storefront live stamps public_v:2, caps at 120, prioritizes viewed item #150 & decouples content/products', async () => {
    assert.match(liveSrc, /DT_MAX_OFFLINE_PRODS = 120/);
    assert.match(liveSrc, /public_v:\s*2/);
    assert.match(liveSrc, /var contentTask = contentReq\.then/);
    assert.match(liveSrc, /var prodTask = prodReq\.then/);

    // Simulate content finishing in 5ms while products hangs forever -> banner MUST apply immediately!
    let bannerApplied = false;
    let resolveProd;
    const prodHang = new Promise((r) => { resolveProd = r; });
    const fakeDoc = {
        readyState: 'loading',
        documentElement: { classList: { toggle(){}, remove(){}, add(){}, contains(){ return false; } } },
        body: { classList: { toggle(){}, remove(){}, add(){}, contains(){ return false; } }, appendChild(){} },
        head: { appendChild(){} },
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        createElement: () => ({ style: {}, setAttribute(){}, addEventListener(){}, classList: { toggle(){}, add(){}, remove(){} }, appendChild(){} }),
        addEventListener(){},
    };
    const win = {
        document: fakeDoc,
        localStorage: { getItem: () => null, setItem(){}, removeItem(){} },
        sessionStorage: { getItem: () => null, setItem(){}, removeItem(){} },
        location: { origin: 'https://dt.dt-brands.workers.dev', pathname: '/', hostname: 'dt.dt-brands.workers.dev', protocol: 'https:', href: 'https://dt.dt-brands.workers.dev/' },
        navigator: { onLine: true, connection: null },
        addEventListener(){},
        matchMedia: () => ({ matches: false }),
        history: { state: null },
        requestAnimationFrame: (fn) => fn(),
        CSS: { escape: (x) => x },
        fetch: (u) => {
            if (String(u).includes('/api/content.php')) {
                return Promise.resolve({
                    ok: true,
                    headers: { get: () => '' },
                    json: async () => {
                        bannerApplied = true;
                        return { success: true, banners: [], announcements: [] };
                    },
                });
            }
            return prodHang;
        },
    };
    win.window = win;
    const ctx = vm.createContext(Object.assign({}, win, { console, Set, Map, Date, Number, String, Array, Object, JSON, Promise, setTimeout, clearTimeout, URL, HTMLScriptElement: { supports: () => false } }));
    vm.runInContext(liveSrc, ctx, { filename: 'dt-storefront-live.js' });
    win.dtSyncStorefrontLive();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(bannerApplied, true, 'contentReq resolved & applied without waiting on slow prodReq');
    assert.equal(!!win.DT_LIVE_CONTENT, true, 'DT_LIVE_CONTENT populated independently');
    resolveProd({ ok: false, headers: { get: () => '' }, json: async () => null });
});

await check('V3-05', 'IDB save prioritizes recently viewed product #150 ahead of 159 non-viewed items under 120 cap', () => {
    const saved = [];
    const deleted = [];
    const list160 = Array.from({ length: 160 }, (_, i) => ({ id: i + 1, name: `P${i + 1}`, image: `/media/p${i + 1}.webp` }));
    const mockStore = {
        put: (rec) => saved.push(rec),
        delete: (id) => deleted.push(id),
        getAll: () => {
            const req = { result: saved.slice(), onsuccess: null };
            Promise.resolve().then(() => req.onsuccess && req.onsuccess());
            return req;
        },
    };
    const mockDb = {
        transaction: () => ({
            objectStore: (n) => (n === 'public_products' ? mockStore : { put(){} }),
        }),
    };
    const fakeDoc = {
        readyState: 'loading',
        documentElement: { classList: { toggle(){}, remove(){}, add(){}, contains(){ return false; } } },
        body: null, head: { appendChild(){} },
        getElementById: () => null, querySelectorAll: () => [],
        createElement: () => ({ style: {}, setAttribute(){}, addEventListener(){} }),
        addEventListener(){},
    };
    const win = {
        document: fakeDoc,
        localStorage: { getItem: () => null, setItem(){}, removeItem(){} },
        sessionStorage: { getItem: () => null, setItem(){}, removeItem(){} },
        location: { origin: 'https://dt.dt-brands.workers.dev', pathname: '/', hostname: 'dt.dt-brands.workers.dev', protocol: 'https:', href: 'https://dt.dt-brands.workers.dev/' },
        navigator: { onLine: true },
        indexedDB: {
            open: () => {
                const r = { result: mockDb, onupgradeneeded: null, onsuccess: null, onerror: null };
                Promise.resolve().then(() => r.onsuccess && r.onsuccess());
                return r;
            },
        },
        addEventListener(){}, matchMedia: () => ({ matches: false }), history: { state: null },
        CSS: { escape: (x) => x },
    };
    win.window = win;
    const ctx = vm.createContext(Object.assign({}, win, { console, Set, Map, Date, Number, String, Array, Object, JSON, Promise, setTimeout, clearTimeout, URL }));
    vm.runInContext(liveSrc, ctx, { filename: 'dt-storefront-live.js' });
    win.dtSavePublicProductsToIdb(list160, 150);
    return new Promise((r) => setTimeout(r, 30)).then(() => {
        const rec150 = saved.find((x) => x.id === 150);
        assert.ok(rec150, 'viewed item #150 included even past #120');
        assert.equal(rec150.public_v, 2);
        assert.equal(rec150.viewed, 1);
        assert.equal(deleted.includes(150), false, 'viewed item #150 NOT evicted');
    });
});

await check('V3-06', 'dt-cart-sync.js serializes same-product ops, uses product-only wishlist key & renders Price/Retry in conflict bar', () => {
    assert.match(cartSrc, /function enqueueProductOp\(pid, taskFn\)/);
    assert.match(cartSrc, /DT_WISHLIST_SCOPE === 'product'/);
    assert.match(cartSrc, /'wish:' \+ idInfo\.partition \+ ':' \+ pid/);
    assert.match(cartSrc, /makeBtn\('Retry'/);
    assert.match(cartSrc, /c\.priceChanged/);
});

console.log(`\nPWA V3 VERIFICATION: ${passed}/${passed + failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);

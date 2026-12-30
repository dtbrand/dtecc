const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = process.cwd();
const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const workerSrc = fs.readFileSync(path.join(ROOT, 'cloudflare/worker.js'), 'utf8');
const savedViewSrc = fs.readFileSync(path.join(ROOT, 'assets/js/dt-saved-view.js'), 'utf8');

function createSwHarness(opts = {}) {
    const store = new Map();
    const listeners = { install: [], activate: [], fetch: [], message: [] };
    const fetchLog = [];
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
                async delete(req) {
                    const u = typeof req === 'string' ? req : req.url;
                    const p = new URL(u, 'https://dt.dt-brands.workers.dev');
                    return m.delete(p.pathname + p.search) || m.delete(u);
                },
                async keys() {
                    return [...m.keys()].map((k) => ({ url: new URL(k, 'https://dt.dt-brands.workers.dev').href }));
                },
            };
        },
        async keys() { return [...store.keys()]; },
        async delete(n) { return store.delete(n); },
    };
    const selfObj = {
        location: { origin: 'https://dt.dt-brands.workers.dev' },
        navigator: { onLine: opts.onLine !== undefined ? opts.onLine : true },
        registration: { navigationPreload: { enable: async () => {} } },
        clients: { claim: async () => {} },
        skipWaiting: async () => {},
        addEventListener: (t, f) => (listeners[t] ||= []).push(f),
    };
    const ctx = vm.createContext({
        self: selfObj,
        caches,
        fetch: async (url, init) => {
            fetchLog.push({ url: String(url), init });
            if (opts.fetchImpl) return opts.fetchImpl(url, init);
            throw new Error('offline');
        },
        URL, Response, Headers, Request, AbortController, setTimeout, clearTimeout, Promise, console, Date,
    });
    vm.runInContext(swSrc, ctx, { filename: 'sw.js' });
    return { ctx, store, listeners, fetchLog, selfObj };
}

test('Worker /__dt-pwa/v4/view rejects cookies, Authorization, missing marker & private routes', () => {
    assert.match(workerSrc, /path === '\/__dt-pwa\/v4\/view'/);
    assert.match(workerSrc, /request\.headers\.get\('x-dt-pwa-saved-view'\) !== '1'/);
    assert.match(workerSrc, /request\.headers\.get\('cookie'\) \|\| request\.headers\.get\('authorization'\)/);
    assert.match(workerSrc, /Route not eligible for public saved view\./);
    assert.match(workerSrc, /const csrfToken = isSavedView \? ''/);
    assert.match(workerSrc, /const userPayload = isSavedView \? null/);
    assert.match(workerSrc, /const savedAddresses = isSavedView \? \[\]/);
    assert.match(workerSrc, /window\.DT_SAVED_VIEW=true;window\.DT_LOGGED_USER=null/);
    assert.match(workerSrc, /dt-saved-view\.js\?v=v4d/);
});

test('SW v18 prepares isolated guest view with credentials:omit & serves real storefront HTML offline', async () => {
    const fakeRealShop = '<!DOCTYPE html><html lang="en"><head><title>Shop — DT Brand</title></head><body><main id="realShop">Real Shop UI</main></body></html>';
    const h = createSwHarness({
        fetchImpl: async (url, init) => {
            if (String(url).startsWith('/__dt-pwa/v4/view')) {
                assert.equal(init.credentials, 'omit');
                assert.equal(init.headers['X-DT-PWA-Saved-View'], '1');
                return new Response(fakeRealShop, {
                    status: 200,
                    headers: {
                        'content-type': 'text/html; charset=utf-8',
                        'x-dt-pwa-saved-view': '1',
                        'x-dt-saved-view-ts': new Date().toISOString(),
                    },
                });
            }
            throw new Error('offline');
        },
    });
    const ok = await vm.runInContext("prepareSavedView('/shop')", h.ctx);
    assert.equal(ok, true);

    // Go offline and request /shop -> MUST receive the REAL saved Shop HTML (NOT dark parallel grid!)
    h.selfObj.navigator.onLine = false;
    let outP = null;
    h.listeners.fetch.forEach((fn) => fn({
        request: { url: 'https://dt.dt-brands.workers.dev/shop', method: 'GET', mode: 'navigate', headers: new Headers({ accept: 'text/html' }) },
        respondWith: (p) => { outP = p; },
        waitUntil: () => {},
    }));
    const res = await outP;
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-dt-pwa-saved-view'), '1');
    const html = await res.text();
    assert.match(html, /id="realShop"/);
    assert.match(html, /Real Shop UI/);

    // Request unsaved product -> receives saved /shop with data-dt-saved-missing="1"
    let missP = null;
    h.listeners.fetch.forEach((fn) => fn({
        request: { url: 'https://dt.dt-brands.workers.dev/product.php?id=9999', method: 'GET', mode: 'navigate', headers: new Headers({ accept: 'text/html' }) },
        respondWith: (p) => { missP = p; },
        waitUntil: () => {},
    }));
    const missRes = await missP;
    assert.equal(missRes.headers.get('x-dt-saved-missing-item'), '1');
    assert.match(await missRes.text(), /data-dt-saved-missing="1"/);
});

test('SW v18 retires product views BEFORE Home and Shop under MAX_VIEWS_ENTRIES cap', async () => {
    const h = createSwHarness({
        fetchImpl: async () => new Response('<html><body>Page</body></html>', {
            status: 200,
            headers: {
                'content-type': 'text/html; charset=utf-8',
                'x-dt-pwa-saved-view': '1',
                'x-dt-saved-view-ts': new Date().toISOString(),
            },
        }),
    });
    await vm.runInContext("prepareSavedView('/')", h.ctx);
    await vm.runInContext("prepareSavedView('/shop')", h.ctx);
    for (let i = 1; i <= 22; i++) {
        await vm.runInContext(`prepareSavedView('/product.php?id=${i}')`, h.ctx);
    }
    const vc = h.store.get('dt-brands-views-v18');
    assert.ok(vc.size <= 18, `Expected <=18 views, got ${vc.size}`);
    assert.equal(vc.has('/__dt_view__:/'), true, 'Home view preserved');
    assert.equal(vc.has('/__dt_view__:/shop'), true, 'Shop view preserved');
});

test('SW v18 serves /assets/reels/streams.json via SWR', async () => {
    const h = createSwHarness({
        fetchImpl: async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }),
    });
    let outP = null;
    h.listeners.fetch.forEach((fn) => fn({
        request: { url: 'https://dt.dt-brands.workers.dev/assets/reels/streams.json', method: 'GET', mode: 'cors', headers: new Headers() },
        respondWith: (p) => { outP = p; },
        waitUntil: () => {},
    }));
    const r = await outP;
    assert.equal(r.status, 200);
    assert.equal(await r.text(), '{}');
});

test('dt-saved-view.js ignores captive-portal HTML and accepts real health JSON only', () => {
    const win = {
        document: { readyState: 'loading', addEventListener() {}, getElementById: () => null, body: null, documentElement: { getAttribute: () => null } },
        addEventListener() {},
        location: { href: 'https://dt.dt-brands.workers.dev/', replace() {} },
        sessionStorage: { getItem: () => null, setItem() {} },
        fetch: async () => ({}),
    };
    win.window = win;
    const ctx = vm.createContext(Object.assign({}, win, { console, Date, Number, String, Promise, setTimeout, clearTimeout }));
    vm.runInContext(savedViewSrc, ctx, { filename: 'dt-saved-view.js' });
    const sv = win.dtSavedView;
    assert.equal(sv.isRealHealthJson({ ok: true, status: 200, headers: new Headers({ 'content-type': 'text/html' }) }, { ok: true }), false);
    assert.equal(sv.isRealHealthJson({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }) }, { ok: false }), false);
    assert.equal(sv.isRealHealthJson({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }) }, { ok: true }), true);
});

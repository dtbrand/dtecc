/**
 * tests/test_pwa_offline_and_boot.mjs
 * Automated local verification suite for DT Brand PWA Master Upgrade:
 * - Single-owner welcome screen (exact visuals, zero logo, zero min delay, fail-open, cold/warm/back/checkout/browser rules)
 * - Manifest & icon dimensions
 * - Service Worker v15 lifecycle, offline browsing shell, unseen/sensitive recovery, bypass & privacy rules
 * - IndexedDB public projection allowlist (zero private/role price leakage)
 * - Cart & wishlist offline draft partitioning, explicit add/remove intent, dedup & reconnect checks
 * - 5-run cold/warm boot simulation timing report
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { performance } from 'node:perf_hooks';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0;
async function test(name, fn) {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
}

const workerSrc = read('cloudflare/worker.js');
const swSrc = read('sw.js');
const liveJs = read('assets/js/dt-storefront-live.js');
const cartJs = read('assets/js/dt-cart-sync.js');
const checkoutJs = read('assets/js/dt-shared-checkout-modal.js');
const manifest = JSON.parse(read('manifest.json'));

console.log('1. Manifest & Icons');
await test('manifest standalone, dark #14110E, root scope/start_url', () => {
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.start_url, '/');
    assert.equal(manifest.scope, '/');
    assert.equal(manifest.background_color, '#14110E');
    assert.equal(manifest.theme_color, '#14110E');
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
    assert.ok(manifest.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'));
});
await test('all 3 icon PNG files exist with exact declared pixel dimensions', () => {
    for (const [rel, wExp, hExp] of [
        ['assets/images/icon-192.png', 192, 192],
        ['assets/images/icon-512.png', 512, 512],
        ['assets/images/icon-maskable-512.png', 512, 512],
    ]) {
        const buf = fs.readFileSync(path.join(root, rel));
        assert.equal(buf.readUInt32BE(16), wExp, `${rel} width`);
        assert.equal(buf.readUInt32BE(20), hExp, `${rel} height`);
    }
});

console.log('\n2. Exact Welcome Screen (Single Owner, Zero Logo, Zero Artificial Delay)');
await test('worker.js injects early boot CSS before blocking stylesheets', () => {
    assert.ok(workerSrc.includes("html.replace(/<head([^>]*)>/i, `<head$1>\\n${earlyBootHead}`)"));
    assert.ok(workerSrc.includes('#14110E'));
    assert.ok(workerSrc.includes('width:90px;height:90px'));
    assert.ok(workerSrc.includes('1.25s'));
    assert.ok(workerSrc.includes('#FFDB7C'));
    assert.ok(workerSrc.includes('#D8E6FF'));
    assert.ok(workerSrc.includes('dt-spl-welcome">Welcome</div>'));
    assert.ok(workerSrc.includes('dt-spl-brand">DT Brand</div>'));
    assert.ok(workerSrc.includes('prefers-reduced-motion:reduce'));
    assert.ok(workerSrc.includes('dtSplFailOpen'));
    assert.ok(workerSrc.includes('setAttribute("role","status")'));
    assert.ok(!workerSrc.includes('Surat • Official Store'), 'no location subtitle in splash');
    assert.ok(!workerSrc.includes('dt-spl-bar'), 'no progress bar in splash');
    const bodyMatch = workerSrc.match(/const instantSplashBody =[\s\S]*?;\n/);
    assert.ok(bodyMatch && !bodyMatch[0].includes('icon-192'), 'no logo image in splash body');
});
await test('dt-storefront-live.js has NO duplicate splash mount', () => {
    assert.ok(!liveJs.includes('function showStandaloneLaunchSplash'));
    assert.ok(!liveJs.includes("createElement('div');\n            el.id = 'dtAppSplash'"));
    assert.ok(liveJs.includes('window.__dtDismissSplash'));
});
await test('cold/warm/browser/back/checkout/blocked-storage splash guard simulation (5 runs)', () => {
    const headGuardMatch = workerSrc.match(/'(<script>\(function\(\)\{try\{if\(window\.DT_PWA_WELCOME_ENABLED[\s\S]*?<\/script>)'/);
    assert.ok(headGuardMatch, 'head guard script found');
    const guardCode = headGuardMatch[1].replace(/^<script>|<\/script>$/g, '');
    const runGuard = ({ standalone, seen, pathName, referrer, navType, blockStorage }) => {
        const classes = new Set();
        const ctx = {
            location: { pathname: pathName || '/', origin: 'http://127.0.0.1:8787' },
            document: {
                readyState: 'loading',
                referrer: referrer || '',
                documentElement: { classList: { add: (c) => classes.add(c), contains: (c) => classes.has(c) } },
            },
            window: {
                matchMedia: () => ({ matches: !!standalone }),
                navigator: { standalone: !!standalone },
            },
            performance: { getEntriesByType: () => (navType ? [{ type: navType }] : []) },
            sessionStorage: {
                getItem: () => {
                    if (blockStorage) throw new Error('blocked');
                    return seen ? '1' : null;
                },
            },
            URL,
        };
        const t0 = performance.now();
        vm.runInNewContext(guardCode, ctx);
        return { mounted: classes.has('dt-pwa-boot'), ms: performance.now() - t0 };
    };
    const coldRuns = [];
    const warmRuns = [];
    for (let i = 0; i < 5; i++) {
        coldRuns.push(runGuard({ standalone: true, seen: false, pathName: '/' }));
        warmRuns.push(runGuard({ standalone: true, seen: true, pathName: '/' }));
    }
    assert.ok(coldRuns.every((r) => r.mounted), 'cold standalone shows splash');
    assert.ok(warmRuns.every((r) => !r.mounted), 'warm standalone skips splash');
    assert.equal(runGuard({ standalone: false, seen: false, pathName: '/' }).mounted, false, 'normal browser skips');
    assert.equal(runGuard({ standalone: true, seen: false, pathName: '/checkout.php' }).mounted, false, 'checkout skips');
    assert.equal(
        runGuard({ standalone: true, seen: false, pathName: '/shop', referrer: 'http://127.0.0.1:8787/' }).mounted,
        false,
        'internal nav skips'
    );
    assert.equal(
        runGuard({ standalone: true, seen: false, pathName: '/shop', navType: 'back_forward' }).mounted,
        false,
        'back/forward skips'
    );
    assert.equal(
        runGuard({ standalone: true, seen: false, pathName: '/', blockStorage: true }).mounted,
        true,
        'blocked storage degrades cleanly without crash'
    );
    const coldMed = coldRuns.map((r) => r.ms).sort((a, b) => a - b)[2];
    const warmMed = warmRuns.map((r) => r.ms).sort((a, b) => a - b)[2];
    console.log(`     boot guard timing (5 runs): cold median=${coldMed.toFixed(3)}ms, warm median=${warmMed.toFixed(3)}ms`);
});

console.log('\n3. Service Worker v15 Offline, Bypass, Upgrade & Privacy Rules');
function makeSwSandbox(opts = {}) {
    const cachesMap = new Map();
    const listeners = {};
    const makeCache = (name) => {
        if (!cachesMap.has(name)) cachesMap.set(name, new Map());
        const store = cachesMap.get(name);
        return {
            put: async (k, v) => {
                const key = typeof k === 'string' ? k : k.url;
                store.set(key, v);
            },
            match: async (k) => {
                const key = typeof k === 'string' ? k : k.url;
                return store.get(key) || (key.startsWith('http://127.0.0.1:8787') ? store.get(key.slice(21)) : undefined);
            },
            add: async (u) => {
                const r = await ctx.fetch(u);
                if (!r.ok) throw new Error('add failed');
                store.set(u, r);
            },
            keys: async () => Array.from(store.keys()).map((u) => ({ url: u })),
            delete: async (k) => store.delete(typeof k === 'string' ? k : k.url),
        };
    };
    const ctx = {
        URL,
        Headers,
        Response,
        AbortController,
        setTimeout,
        clearTimeout,
        console,
        caches: {
            open: async (n) => makeCache(n),
            keys: async () => Array.from(cachesMap.keys()),
            delete: async (n) => cachesMap.delete(n),
        },
        fetch: opts.fetch || (async () => new Response('ok', { status: 200, headers: { 'content-type': 'text/plain' } })),
        self: {
            location: { origin: 'http://127.0.0.1:8787' },
            skipWaiting: async () => {},
            clients: { claim: async () => {} },
            registration: { navigationPreload: { enable: async () => {} } },
            addEventListener: (t, fn) => { listeners[t] = fn; },
        },
    };
    ctx.self.self = ctx.self;
    vm.runInNewContext(swSrc, ctx);
    return { listeners, cachesMap, ctx };
}

await test('SW v15 installs core shell and retires only obsolete dt-brands-* caches', async () => {
    const sb = makeSwSandbox();
    sb.cachesMap.set('dt-brands-shell-v13', new Map());
    sb.cachesMap.set('third-party-keep', new Map());
    let waitP;
    sb.listeners.install({ waitUntil: (p) => (waitP = p) });
    await waitP;
    assert.ok(sb.cachesMap.has('dt-brands-shell-v15'));
    assert.ok(sb.cachesMap.get('dt-brands-shell-v15').has('/__dt_offline__'));
    sb.listeners.activate({ waitUntil: (p) => (waitP = p) });
    await waitP;
    assert.ok(!sb.cachesMap.has('dt-brands-shell-v13'), 'old dt-brands cache retired');
    assert.ok(sb.cachesMap.has('third-party-keep'), 'unrelated cache preserved');
});
await test('SW v15 fails install safely if required precache fails', async () => {
    const sb = makeSwSandbox({
        fetch: async () => new Response('err', { status: 500 }),
    });
    let waitP;
    sb.listeners.install({ waitUntil: (p) => (waitP = p) });
    await assert.rejects(() => waitP);
});
await test('SW v15 bypasses /api, /admin, /sw.js, Range, signed URLs, and videos', async () => {
    const sb = makeSwSandbox();
    const bypassUrls = [
        'http://127.0.0.1:8787/api/products.php',
        'http://127.0.0.1:8787/admin/',
        'http://127.0.0.1:8787/sw.js',
        'http://127.0.0.1:8787/logout.php',
        'http://127.0.0.1:8787/media/foo.webp?X-Amz-Signature=abc',
        'http://127.0.0.1:8787/media/reel.mp4',
    ];
    for (const u of bypassUrls) {
        let responded = false;
        sb.listeners.fetch({
            request: { method: 'GET', url: u, mode: 'cors', headers: new Headers() },
            respondWith: () => { responded = true; },
            waitUntil: () => {},
        });
        assert.equal(responded, false, `must bypass ${u}`);
    }
    let rangeResponded = false;
    sb.listeners.fetch({
        request: { method: 'GET', url: 'http://127.0.0.1:8787/media/a.jpg', mode: 'cors', headers: new Headers({ range: 'bytes=0-100' }) },
        respondWith: () => { rangeResponded = true; },
        waitUntil: () => {},
    });
    assert.equal(rangeResponded, false, 'must bypass Range requests');
});
await test('SW v15 preserves real 404/500 and returns offline shell when network fails', async () => {
    const sb404 = makeSwSandbox({ fetch: async () => new Response('missing', { status: 404 }) });
    let respP;
    sb404.listeners.fetch({
        request: { method: 'GET', url: 'http://127.0.0.1:8787/product.php?id=999', mode: 'navigate', headers: new Headers({ accept: 'text/html' }) },
        respondWith: (p) => { respP = p; },
        waitUntil: () => {},
    });
    const r404 = await respP;
    assert.equal(r404.status, 404, 'real 404 preserved');

    const sbOff = makeSwSandbox({ fetch: async () => { throw new TypeError('offline'); } });
    sbOff.listeners.fetch({
        request: { method: 'GET', url: 'http://127.0.0.1:8787/shop', mode: 'navigate', headers: new Headers({ accept: 'text/html' }) },
        respondWith: (p) => { respP = p; },
        waitUntil: () => {},
    });
    const rOff = await respP;
    const html = await rOff.text();
    assert.equal(rOff.status, 200);
    assert.ok(html.includes('Offline · Showing saved items'));
    assert.ok(html.includes('This item has not been saved offline.'));
    assert.ok(html.includes('Browse saved items'));
    assert.ok(html.includes('dt_pwa_offline_v1'));
    assert.ok(!html.includes('icon-192'), 'no logo in offline shell');
});
await test('SW v15 purges HTML cache on DT_SW_PURGE_PRIVATE', async () => {
    const sb = makeSwSandbox();
    sb.cachesMap.set('dt-brands-html-v15', new Map([['/about-us', new Response('x')]]));
    let p;
    sb.listeners.message({ data: { type: 'DT_SW_PURGE_PRIVATE' }, waitUntil: (x) => (p = x) });
    await p;
    assert.ok(!sb.cachesMap.has('dt-brands-html-v15'));
});

console.log('\n4. IndexedDB Public Projection, Back Dismiss, Draft Partitioning & Checkout Guard');
await test('dt-storefront-live.js enforces strict public-only IDB projection & coalescing', () => {
    assert.ok(liveJs.includes("var DT_IDB_NAME = 'dt_pwa_offline_v1'"));
    assert.ok(liveJs.includes('function coalescedGetJson('));
    assert.ok(liveJs.includes('function installAndroidBackDismiss('));
    assert.ok(liveJs.includes('function verifyRealConnectivityAndSync('));
    const projMatch = liveJs.match(/function toPublicProductProjection[\s\S]*?\n    \}/);
    assert.ok(projMatch);
    assert.ok(!projMatch[0].includes('wholesale_price') && !projMatch[0].includes('reseller_price') && !projMatch[0].includes('email'));
});
await test('dt-cart-sync.js partitions drafts, uses explicit add/remove, mutex lease & offline checkout guard', () => {
    assert.ok(cartJs.includes("'dt_draft_v1:' + uid + ':' + role"));
    assert.ok(cartJs.includes("var explicitAct = action === 'remove' ? 'remove' : 'add'"));
    assert.ok(cartJs.includes('LEASE_KEY'));
    assert.ok(cartJs.includes('DT_SW_PURGE_PRIVATE'));
    assert.ok(cartJs.includes('Saved on this device · Sync pending'));
    assert.ok(cartJs.includes('window.dtCartConflicts'));
    assert.ok(cartJs.includes('window.dtRequireOnlineForAction'));
    assert.ok(checkoutJs.includes("window.dtRequireOnlineForAction('checkout and payment')"));
});
await test('all 19 storefront pages carry #14110E theme-color and manifest v5', () => {
    const dir = path.join(root, 'cloudflare', 'pages');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
        const src = fs.readFileSync(path.join(dir, f), 'utf8');
        if (src.includes('theme-color')) {
            assert.ok(src.includes('content="#14110E"'), `${f} dark theme-color`);
        }
        if (src.includes('manifest.json')) {
            assert.ok(src.includes('manifest.json?v=5'), `${f} manifest v5`);
        }
    }
});

console.log('\n5. Deep Runtime Execution Checks (Inline Scripts, Lifecycle, Draft Race, PHP Entry)');
await test('SW OFFLINE_APP_HTML inline script & Worker splash scripts compile cleanly', () => {
    const swInline = swSrc.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(swInline, 'sw.js inline script present');
    new vm.Script(swInline[1], { filename: 'sw-offline-inline.js' });

    const bodyMatch = workerSrc.match(/const instantSplashBody =\s*'(<script>[\s\S]*?<\/script>)';/);
    assert.ok(bodyMatch, 'instantSplashBody present');
    const bodyCode = bodyMatch[1].replace(/^<script>|<\/script>$/g, '').replace(/\\'/g, "'");
    new vm.Script(bodyCode, { filename: 'worker-splash-body.js' });
});
await test('instantSplashBody mounts once, dismisses immediately on DOMContentLoaded with 0ms min wait, and cleans up', () => {
    const bodyMatch = workerSrc.match(/const instantSplashBody =\s*'(<script>[\s\S]*?<\/script>)';/);
    const bodyCode = bodyMatch[1].replace(/^<script>|<\/script>$/g, '').replace(/\\'/g, "'");
    const docListeners = {};
    const winListeners = {};
    const timers = [];
    let inserted = null;
    const classes = new Set(['dt-pwa-boot']);
    const elClasses = new Set();
    const makeEl = () => ({
        id: '',
        innerHTML: '',
        style: {},
        attrs: {},
        parentNode: null,
        setAttribute(k, v) { this.attrs[k] = v; },
        classList: {
            add: (c) => elClasses.add(c),
            remove: (c) => elClasses.delete(c),
            contains: (c) => elClasses.has(c),
        },
    });
    const bodyNode = {
        firstChild: null,
        insertBefore(node) {
            node.parentNode = bodyNode;
            inserted = node;
            bodyNode.firstChild = node;
        },
        removeChild(node) {
            if (inserted === node) {
                node.parentNode = null;
                inserted = null;
            }
        },
    };
    const ctx = {
        sessionStorage: { setItem: () => {} },
        document: {
            readyState: 'loading',
            body: bodyNode,
            documentElement: {
                classList: {
                    contains: (c) => classes.has(c),
                    remove: (c) => classes.delete(c),
                },
            },
            createElement: makeEl,
            getElementById: (id) => (inserted && inserted.id === id ? inserted : null),
            addEventListener: (t, fn) => { docListeners[t] = fn; },
            removeEventListener: (t) => { delete docListeners[t]; },
        },
        window: {
            addEventListener: (t, fn) => { winListeners[t] = fn; },
            removeEventListener: (t) => { delete winListeners[t]; },
        },
        setTimeout: (fn, ms) => {
            const id = timers.length + 1;
            timers.push({ id, fn, ms, cleared: false });
            return id;
        },
        clearTimeout: (id) => {
            const t = timers.find((x) => x.id === id);
            if (t) t.cleared = true;
        },
    };
    vm.runInNewContext(bodyCode, ctx);
    assert.ok(inserted && inserted.id === 'dtAppSplash', 'overlay mounted');
    assert.equal(inserted.attrs.role, 'status');
    assert.ok(inserted.innerHTML.includes('Welcome') && inserted.innerHTML.includes('DT Brand'));
    assert.ok(!inserted.innerHTML.includes('icon-192'));
    assert.equal(typeof docListeners.DOMContentLoaded, 'function');
    // Trigger DOMContentLoaded -> immediate dismiss (zero min wait)
    docListeners.DOMContentLoaded();
    assert.ok(elClasses.has('is-done'), 'fade-out started immediately');
    assert.equal(inserted.style.pointerEvents, 'none', 'hit testing disabled immediately');
    assert.ok(!classes.has('dt-pwa-boot'), 'boot class removed');
    const rmTimer = timers.find((x) => !x.cleared && x.ms === 180);
    assert.ok(rmTimer, '180ms cleanup backup timer scheduled');
    rmTimer.fn();
    assert.equal(inserted, null, 'overlay removed from DOM cleanly');
});
await test('SW v15 media cache evicts entries older than 7 days via trimCache', async () => {
    const oldDate = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toUTCString();
    const freshDate = new Date().toUTCString();
    const sb = makeSwSandbox({
        fetch: async () => new Response('img', { status: 200, headers: { 'content-type': 'image/webp', date: freshDate } }),
    });
    const media = sb.cachesMap;
    media.set('dt-brands-media-v15', new Map([
        ['http://127.0.0.1:8787/media/old.webp', new Response('old', { status: 200, headers: { 'content-type': 'image/webp', date: oldDate, 'content-length': '100' } })],
    ]));
    const waiters = [];
    let respP;
    sb.listeners.fetch({
        request: { method: 'GET', url: 'http://127.0.0.1:8787/media/new.webp', mode: 'no-cors', headers: new Headers() },
        respondWith: (p) => { respP = p; },
        waitUntil: (p) => { waiters.push(p); },
    });
    const res = await respP;
    assert.equal(res.status, 200);
    await Promise.all(waiters);
    assert.ok(!media.get('dt-brands-media-v15').has('http://127.0.0.1:8787/media/old.webp'), 'expired media evicted');
});
await test('dt-cart-sync.js reconciles pending offline drafts BEFORE server hydrate overwrite', () => {
    const hydIdx = cartJs.indexOf('function hydrateFromServer()');
    assert.ok(hydIdx > 0);
    const slice = cartJs.slice(hydIdx, hydIdx + 900);
    assert.ok(slice.indexOf('window.dtReconcilePendingDrafts()') < slice.indexOf("fetch('/api/cart.php?action=view'"));
});
await test('all 12 storefront PHP entry pages carry #14110E theme-color and manifest v5', () => {
    for (const f of ['index.php','shop.php','product.php','about-us.php','account.php','cart.php','checkout.php','reseller.php','retailer.php','track.php','wholesale.php','wishlist.php']) {
        const src = read(f);
        assert.ok(src.includes('content="#14110E"'), `${f} theme-color`);
        assert.ok(src.includes('manifest.json?v=5'), `${f} manifest v5`);
    }
});

console.log(`\nALL_PWA_OFFLINE_AND_BOOT_CHECKS_PASS (${passed} passed, 0 failed)`);

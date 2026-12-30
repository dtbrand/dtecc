import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const ROOT = process.cwd();
const require = createRequire(import.meta.url);

const results = [];
async function check(id, name, fn) {
    try {
        await fn();
        results.push({ id, name, ok: true });
        console.log(`PASS ${id} — ${name}`);
    } catch (err) {
        results.push({ id, name, ok: false, error: err && err.message ? err.message : String(err) });
        console.error(`FAIL ${id} — ${name}: ${err && err.message ? err.message : err}`);
    }
}

// ── Minimal Cache Storage & SW simulator (Node built-ins only) ──
function createSwHarness(options = {}) {
    const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const store = new Map();
    const listeners = { install: [], activate: [], fetch: [], message: [] };
    let skipWaitingCalls = 0;
    let claimCalls = 0;
    const fetchLog = [];

    if (options.initialCaches) {
        for (const [cName, entries] of Object.entries(options.initialCaches)) {
            const m = new Map();
            for (const [k, v] of Object.entries(entries)) {
                m.set(k, v.clone());
            }
            store.set(cName, m);
        }
    }

    const caches = {
        async open(name) {
            if (!store.has(name)) store.set(name, new Map());
            const map = store.get(name);
            return {
                async match(req) {
                    const url = typeof req === 'string' ? req : req.url;
                    const p = new URL(url, 'https://dt.dt-brands.workers.dev');
                    const candidates = [url, p.pathname + p.search, p.href];
                    for (const c of candidates) {
                        if (map.has(c)) return map.get(c).clone();
                    }
                    return undefined;
                },
                async put(req, res) {
                    const url = typeof req === 'string' ? req : req.url;
                    const p = new URL(url, 'https://dt.dt-brands.workers.dev');
                    const key = p.origin === 'https://dt.dt-brands.workers.dev' ? p.pathname + p.search : url;
                    map.set(key, res.clone());
                },
                async delete(req) {
                    const url = typeof req === 'string' ? req : req.url;
                    const p = new URL(url, 'https://dt.dt-brands.workers.dev');
                    return map.delete(p.pathname + p.search) || map.delete(url);
                },
                async keys() {
                    return Array.from(map.keys()).map((k) => ({ url: new URL(k, 'https://dt.dt-brands.workers.dev').href }));
                },
            };
        },
        async keys() {
            return Array.from(store.keys());
        },
        async delete(name) {
            return store.delete(name);
        },
    };

    const selfObj = {
        location: { origin: 'https://dt.dt-brands.workers.dev' },
        __dtHoldUpgrade: !!options.holdUpgrade,
        registration: {
            navigationPreload: { enable: async () => {} },
        },
        clients: {
            claim: async () => { claimCalls++; },
        },
        skipWaiting: async () => { skipWaitingCalls++; },
        addEventListener(type, fn) {
            if (!listeners[type]) listeners[type] = [];
            listeners[type].push(fn);
        },
    };

    const fetchFn = async (req, init) => {
        const url = typeof req === 'string' ? req : req.url;
        fetchLog.push({ url, init });
        if (options.fetchImpl) return options.fetchImpl(req, init);
        return new Response('ok', { status: 200, headers: { 'content-type': 'text/plain' } });
    };

    const ctx = vm.createContext({
        self: selfObj,
        caches,
        fetch: fetchFn,
        URL,
        Response,
        Headers,
        Request,
        AbortController,
        setTimeout,
        clearTimeout,
        Promise,
        console,
        Date,
    });
    vm.runInContext(swSrc, ctx, { filename: 'sw.js' });

    function makeReq(pathOrUrl, init = {}) {
        const full = pathOrUrl.startsWith('http') ? pathOrUrl : `https://dt.dt-brands.workers.dev${pathOrUrl}`;
        const h = new Headers(init.headers || {});
        return {
            url: full,
            method: init.method || 'GET',
            mode: init.mode || 'cors',
            headers: h,
            clone() { return makeReq(full, init); },
        };
    }

    async function runInstall() {
        const waits = [];
        for (const fn of listeners.install) {
            fn({ waitUntil(p) { waits.push(p); } });
        }
        await Promise.all(waits);
    }

    async function runActivate() {
        const waits = [];
        for (const fn of listeners.activate) {
            fn({ waitUntil(p) { waits.push(p); } });
        }
        await Promise.all(waits);
    }

    async function runFetch(req, opts = {}) {
        let respondedWith = null;
        const waits = [];
        const event = {
            request: req,
            preloadResponse: opts.preloadResponse,
            respondWith(p) { respondedWith = p; },
            waitUntil(p) { waits.push(p); },
        };
        for (const fn of listeners.fetch) fn(event);
        const res = respondedWith ? await respondedWith : null;
        await Promise.allSettled(waits);
        return { intercepted: !!respondedWith, res, waitsCount: waits.length };
    }

    return {
        store,
        fetchLog,
        get skipWaitingCalls() { return skipWaitingCalls; },
        get claimCalls() { return claimCalls; },
        makeReq,
        runInstall,
        runActivate,
        runFetch,
    };
}

// ── PART 1: ALL 14 SERVICE WORKER CHECKS (S01–S14) ──
console.log('\n=== PART 1: Service Worker Checks (S01–S14) ===');

await check('S01', 'Cart POST write bypasses SW completely', async () => {
    const h = createSwHarness();
    const out = await h.runFetch(h.makeReq('/api/cart.php', { method: 'POST' }));
    assert.equal(out.intercepted, false);
});

await check('S02', 'Account API GET bypasses SW completely', async () => {
    const h = createSwHarness();
    const out = await h.runFetch(h.makeReq('/api/account.php?action=profile'));
    assert.equal(out.intercepted, false);
});

await check('S03', 'Admin route bypasses SW & valid Shop preload triggers 0 extra fetches', async () => {
    const h = createSwHarness();
    const adm = await h.runFetch(h.makeReq('/admin/dashboard.php', { mode: 'navigate', headers: { accept: 'text/html' } }));
    assert.equal(adm.intercepted, false);
    const shop = await h.runFetch(
        h.makeReq('/shop', { mode: 'navigate', headers: { accept: 'text/html' } }),
        { preloadResponse: Promise.resolve(new Response('<h1>Shop Preload</h1>', { status: 200, headers: { 'content-type': 'text/html' } })) }
    );
    assert.equal(shop.intercepted, true);
    assert.equal(await shop.res.text(), '<h1>Shop Preload</h1>');
    assert.equal(h.fetchLog.length, 0);
});

await check('S04', 'Cold /shipping navigation uses preload with 0 redundant fetch calls', async () => {
    const h = createSwHarness();
    const out = await h.runFetch(
        h.makeReq('/shipping', { mode: 'navigate', headers: { accept: 'text/html' } }),
        { preloadResponse: Promise.resolve(new Response('<h1>Shipping</h1>', { status: 200, headers: { 'content-type': 'text/html', 'cache-control': 'public, max-age=300' } })) }
    );
    assert.equal(out.intercepted, true);
    assert.equal(await out.res.text(), '<h1>Shipping</h1>');
    assert.equal(h.fetchLog.length, 0);
});

await check('S05', 'No false-offline on 2.6s mobile loads; bounded Save-Data deadline & instant offline recovery + IDB fail-open', async () => {
    const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const navM = swText.match(/NAV_TIMEOUT_MS = (\d+)/);
    const sdM = swText.match(/NAV_TIMEOUT_SAVE_DATA_MS = (\d+)/);
    assert.ok(navM && Number(navM[1]) >= 8000, `NAV_TIMEOUT_MS too short (causes false offline): ${navM && navM[1]}`);
    assert.ok(sdM && Number(sdM[1]) >= 6000, `NAV_TIMEOUT_SAVE_DATA_MS too short (causes false offline): ${sdM && sdM[1]}`);
    assert.equal(swText.includes('self.navigator.onLine === false'), false, 'must NOT short-circuit on flaky Android SW navigator.onLine===false');
    assert.match(swText, /dt_off_auto_retry_ts/);
    assert.match(swText, /setTimeout\(function\(\)\{res\(fallback\);\},1200\)/);
    // Slow 120ms preload still completes normally without aborting
    const h = createSwHarness();
    const slowPre = new Promise((r) => setTimeout(() => r(new Response('<h1>Loaded</h1>', { status: 200, headers: { 'content-type': 'text/html' } })), 120));
    const out = await h.runFetch(
        h.makeReq('/shop', { mode: 'navigate', headers: { accept: 'text/html', 'save-data': 'on' } }),
        { preloadResponse: slowPre }
    );
    assert.equal(out.intercepted, true);
    assert.equal(await out.res.text(), '<h1>Loaded</h1>');
    assert.equal(h.fetchLog.length, 0);
});

await check('S06', 'Activate deletes only obsolete dt-brands-* caches and preserves unrelated caches', async () => {
    const h = createSwHarness({
        initialCaches: {
            'dt-brands-shell-v13': {},
            'dt-brands-media-v14': {},
            'dt-brands-shell-v18': {},
            'other-app-v1': { '/keep': new Response('keep') },
        },
    });
    await h.runActivate();
    assert.equal(h.store.has('dt-brands-shell-v13'), false);
    assert.equal(h.store.has('dt-brands-media-v14'), false);
    assert.equal(h.store.has('dt-brands-shell-v18'), true);
    assert.equal(h.store.has('other-app-v1'), true);
});

await check('S07', 'Install aborts when core downloads fail and respects __dtHoldUpgrade', async () => {
    const hFail = createSwHarness({
        fetchImpl: async () => new Response('err', { status: 500 }),
    });
    await assert.rejects(() => hFail.runInstall(), /Required precache failed/);
    assert.equal(hFail.skipWaitingCalls, 0);

    const hHold = createSwHarness({
        holdUpgrade: true,
        fetchImpl: async () => new Response('ok', { status: 200, headers: { 'content-type': 'image/png' } }),
    });
    await hHold.runInstall();
    assert.equal(hHold.skipWaitingCalls, 0);
});

await check('S08', 'Freshly precached icon in SHELL_CACHE serves offline on FIRST request', async () => {
    const h = createSwHarness({
        fetchImpl: async (u) => {
            const url = String(u);
            if (url.includes('icon-192.png')) return new Response('ICON_BYTES', { status: 200, headers: { 'content-type': 'image/png' } });
            return new Response('OK', { status: 200, headers: { 'content-type': 'text/plain' } });
        },
    });
    await h.runInstall();
    // Simulate offline now
    const hOff = createSwHarness({
        initialCaches: {
            'dt-brands-shell-v18': {
                '/assets/images/icon-192.png?v=3': h.store.get('dt-brands-shell-v18').get('/assets/images/icon-192.png?v=3'),
            },
        },
        fetchImpl: async () => { throw new Error('offline'); },
    });
    const out = await hOff.runFetch(hOff.makeReq('/assets/images/icon-192.png?v=3'));
    assert.equal(out.intercepted, true);
    assert.equal(await out.res.text(), 'ICON_BYTES');
    assert.equal(hOff.fetchLog.length, 0);
});

await check('S09', 'Offline /shop serves real saved-items shell with IDB reader, search & browse/retry controls', async () => {
    const h = createSwHarness({ fetchImpl: async () => { throw new Error('offline'); } });
    const out = await h.runFetch(h.makeReq('/shop', { mode: 'navigate', headers: { accept: 'text/html' } }));
    const html = await out.res.text();
    assert.match(html, /Offline · Showing saved items/);
    assert.match(html, /dt_pwa_offline_v1/);
    assert.match(html, /Browse saved items/);
    assert.match(html, /Retry/);
    assert.match(html, /Search saved items/);
});

await check('S10', 'HLS playlist under /media/ (.m3u8 and extensionless mpegurl) never enters MEDIA_CACHE', async () => {
    const h = createSwHarness({
        fetchImpl: async (req) => {
            if (String(req.url).includes('.m3u8')) return new Response('#EXTM3U', { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
            return new Response('#EXTM3U', { status: 200, headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
        },
    });
    const r1 = await h.runFetch(h.makeReq('/media/hls/master.m3u8'));
    assert.equal(r1.intercepted, false);
    const r2 = await h.runFetch(h.makeReq('/media/stream-playlist'));
    assert.equal(r2.intercepted, true);
    const mc = h.store.get('dt-brands-media-v18');
    assert.equal(mc && mc.has('/media/stream-playlist'), false);
});

await check('S11', 'no-store thumbnail never enters MEDIA_CACHE', async () => {
    const h = createSwHarness({
        fetchImpl: async () => new Response('IMG', { status: 200, headers: { 'content-type': 'image/webp', 'cache-control': 'no-store' } }),
    });
    await h.runFetch(h.makeReq('/media/products/secret.webp'));
    const mc = h.store.get('dt-brands-media-v18');
    assert.equal(mc ? mc.size : 0, 0);
});

await check('S12', 'Private/no-store and Vary: Cookie info page never enters HTML_CACHE', async () => {
    const h = createSwHarness({
        fetchImpl: async (req) => {
            if (String(req.url).includes('/privacy')) {
                return new Response('Private', { status: 200, headers: { 'content-type': 'text/html', 'cache-control': 'private, no-store' } });
            }
            return new Response('Personalized', { status: 200, headers: { 'content-type': 'text/html', vary: 'Cookie' } });
        },
    });
    await h.runFetch(h.makeReq('/privacy', { mode: 'navigate', headers: { accept: 'text/html' } }));
    await h.runFetch(h.makeReq('/terms', { mode: 'navigate', headers: { accept: 'text/html' } }));
    const hc = h.store.get('dt-brands-html-v18');
    assert.equal(hc ? hc.size : 0, 0);
});

await check('S13', 'Previously fetched versioned CSS serves offline from SHELL_CACHE', async () => {
    const h = createSwHarness({
        initialCaches: {
            'dt-brands-shell-v18': {
                '/assets/css/shop.css?v=1': new Response('.card{color:gold}', { status: 200, headers: { 'content-type': 'text/css' } }),
            },
        },
        fetchImpl: async () => { throw new Error('offline'); },
    });
    const out = await h.runFetch(h.makeReq('/assets/css/shop.css?v=1'));
    assert.equal(out.intercepted, true);
    assert.equal(await out.res.text(), '.card{color:gold}');
});

await check('S14', 'HTTP 206 Partial Content media never enters MEDIA_CACHE', async () => {
    const h = createSwHarness({
        fetchImpl: async () => new Response('PART', { status: 206, headers: { 'content-type': 'image/jpeg' } }),
    });
    await h.runFetch(h.makeReq('/media/products/part.jpg'));
    const mc = h.store.get('dt-brands-media-v18');
    assert.equal(mc ? mc.size : 0, 0);
});

// ── PART 2: 22 CART / WISHLIST RECONCILIATION ASSERTIONS (REAL assets/js/dt-cart-sync.js) ──
console.log('\n=== PART 2: Cart & Wishlist Reconciliation (22 Assertions against REAL dt-cart-sync.js) ===');

const cartSyncSrc = fs.readFileSync(path.join(ROOT, 'assets/js/dt-cart-sync.js'), 'utf8');
const cartCjs = { exports: {} };
vm.runInContext(
    cartSyncSrc,
    vm.createContext({ module: cartCjs, exports: cartCjs.exports, console, Set, Map, Date, Number, String, Array, Object, JSON, Promise, setTimeout, clearTimeout, RegExp }),
    { filename: 'assets/js/dt-cart-sync.js' }
);
const cartMod = cartCjs.exports;
const {
    canonicalLineKey,
    dtReconcileCartLine,
    dtReconcileWishlistOp,
    dtReconcileMoveAllWishlist,
    dtReconcileBatch,
} = cartMod;

let cartAssertions = 0;
function assertCart(label, fn) {
    cartAssertions++;
    try {
        fn();
        results.push({ id: `C${String(cartAssertions).padStart(2, '0')}`, name: label, ok: true });
        console.log(`PASS C${String(cartAssertions).padStart(2, '0')} — ${label}`);
    } catch (err) {
        results.push({ id: `C${String(cartAssertions).padStart(2, '0')}`, name: label, ok: false, error: err.message });
        console.error(`FAIL C${String(cartAssertions).padStart(2, '0')} — ${label}: ${err.message}`);
    }
}

const ctxA = { partition: 'dt_draft_v1:userA:customer', ownerId: 'userA' };
const ctxB = { partition: 'dt_draft_v1:userB:wholesale', ownerId: 'userB' };

assertCart('Case 1a: Base 1 -> offline 3, live 1 -> write_set qty 3', () => {
    const d = dtReconcileCartLine({ op_id: 'o1', partition: ctxA.partition, product_id: 10, base_qty: 1, desired_qty: 3 }, { product_id: 10, qty: 1 }, ctxA);
    assert.equal(d.action, 'write_set');
    assert.equal(d.targetQty, 3);
});
assertCart('Case 1b: Never additive retry or auto-checkout', () => {
    const d = dtReconcileCartLine({ op_id: 'o1', partition: ctxA.partition, product_id: 10, base_qty: 1, desired_qty: 3 }, { product_id: 10, qty: 1 }, ctxA);
    assert.equal(d.additiveRetry, false);
    assert.equal(d.autoCheckout, false);
});
assertCart('Case 2a: Lost ack tab 1 sees live 3 == desired 3 -> noop_acked', () => {
    const d = dtReconcileCartLine({ op_id: 'o2', partition: ctxA.partition, product_id: 10, base_qty: 1, desired_qty: 3, intent: 'set' }, { product_id: 10, qty: 3 }, ctxA);
    assert.equal(d.action, 'noop_acked');
    assert.equal(d.clearPending, true);
});
assertCart('Case 2b: Lost ack tab 2 stays at 3 with no write', () => {
    const d = dtReconcileCartLine({ op_id: 'o2', partition: ctxA.partition, product_id: 10, base_qty: 1, desired_qty: 3, intent: 'set' }, { product_id: 10, qty: 3 }, ctxA);
    assert.equal(d.write, false);
    assert.equal(d.finalQty, 3);
});
assertCart('Case 3a: Base 1, offline 3, live 2 -> conflict_review', () => {
    const d = dtReconcileCartLine({ op_id: 'o3', partition: ctxA.partition, product_id: 10, base_qty: 1, desired_qty: 3 }, { product_id: 10, qty: 2 }, ctxA);
    assert.equal(d.action, 'conflict_review');
    assert.equal(d.reason, 'concurrent_qty_conflict');
});
assertCart('Case 3b: Conflict preserves remote qty 2 and exposes local qty 3', () => {
    const d = dtReconcileCartLine({ op_id: 'o3', partition: ctxA.partition, product_id: 10, base_qty: 1, desired_qty: 3 }, { product_id: 10, qty: 2 }, ctxA);
    assert.equal(d.preserveRemote, true);
    assert.equal(d.remoteQty, 2);
    assert.equal(d.localQty, 3);
    assert.equal(d.clearPending, false);
});
assertCart('Case 4a: Base 1, offline 3->1, live 5 -> noop_preserve_remote', () => {
    const d = dtReconcileCartLine({ op_id: 'o4', partition: ctxA.partition, product_id: 10, base_qty: 1, desired_qty: 1 }, { product_id: 10, qty: 5 }, ctxA);
    assert.equal(d.action, 'noop_preserve_remote');
});
assertCart('Case 4b: Preserves live 5 with zero write & clears pending', () => {
    const d = dtReconcileCartLine({ op_id: 'o4', partition: ctxA.partition, product_id: 10, base_qty: 1, desired_qty: 1 }, { product_id: 10, qty: 5 }, ctxA);
    assert.equal(d.finalQty, 5);
    assert.equal(d.write, false);
    assert.equal(d.clearPending, true);
});
assertCart('Case 5a: User removed line offline, live 0 -> confirm_removed', () => {
    const d = dtReconcileCartLine({ op_id: 'o5', partition: ctxA.partition, product_id: 10, base_qty: 1, desired_qty: 0 }, null, ctxA);
    assert.equal(d.action, 'confirm_removed');
});
assertCart('Case 5b: Never re-adds deleted line from local storage', () => {
    const d = dtReconcileCartLine({ op_id: 'o5', partition: ctxA.partition, product_id: 10, base_qty: 1, desired_qty: 0 }, null, ctxA);
    assert.equal(d.reAdd, false);
    assert.equal(d.clearPending, true);
});
assertCart('Case 5c: Remove offline vs remote bump to 2 -> conflict_review', () => {
    const d = dtReconcileCartLine({ op_id: 'o5c', partition: ctxA.partition, product_id: 10, base_qty: 1, desired_qty: 0 }, { product_id: 10, qty: 2 }, ctxA);
    assert.equal(d.action, 'conflict_review');
    assert.equal(d.reason, 'remove_vs_remote_update');
});
assertCart('Case 6a: Wishlist add reconnect #1 when missing -> write_add', () => {
    const d = dtReconcileWishlistOp({ op_id: 'w1', partition: ctxA.partition, product_id: 99, intent: 'add' }, [1, 2], ctxA);
    assert.equal(d.action, 'write_add');
    assert.equal(d.replayedToggle, false);
});
assertCart('Case 6b: Wishlist add reconnect #2 when present -> noop_acked (no un-wishlist!)', () => {
    const d = dtReconcileWishlistOp({ op_id: 'w1', partition: ctxA.partition, product_id: 99, intent: 'add' }, [1, 2, 99], ctxA);
    assert.equal(d.action, 'noop_acked');
    assert.equal(d.clearPending, true);
    assert.equal(d.ensured, true);
});
assertCart('Case 7a: Move 3 saved items, 1 needs size -> keeps that 1 item', () => {
    const m = dtReconcileMoveAllWishlist(
        [{ id: 1 }, { id: 2, color: 'Red', size: 'M' }, { id: 3 }],
        [
            { id: 1, colors: ['Gold'], sizes: [] },
            { id: 2, colors: ['Red', 'Blue'], sizes: ['M', 'L'] },
            { id: 3, colors: ['Green'], sizes: ['S', 'M'] },
        ],
        { role: 'customer' }
    );
    assert.deepEqual(JSON.parse(JSON.stringify(m.movedIds)), [1, 2]);
    assert.deepEqual(JSON.parse(JSON.stringify(m.needsOptionIds)), [3]);
    assert.equal(m.remaining.length, 1);
    assert.equal(m.remaining[0].id, 3);
});
assertCart('Case 7b: Move All NEVER issues blanket clear', () => {
    const m = dtReconcileMoveAllWishlist([{ id: 1 }], [{ id: 1 }], { role: 'customer' });
    assert.equal(m.blanketClear, false);
    assert.deepEqual(JSON.parse(JSON.stringify(m.removeActions)), [{ action: 'remove', product_id: 1 }]);
});
assertCart('Case 8a: Account A cart op isolated from Account B', () => {
    const d = dtReconcileCartLine({ op_id: 'oa', partition: ctxA.partition, ownerId: 'userA', product_id: 10, base_qty: 1, desired_qty: 3 }, { product_id: 10, qty: 1 }, ctxB);
    assert.equal(d.action, 'isolate_skip');
    assert.equal(d.visibleToCurrentOwner, false);
    assert.equal(d.clearPending, false);
});
assertCart('Case 8b: Account A wishlist op isolated from Account B', () => {
    const d = dtReconcileWishlistOp({ op_id: 'wa', partition: ctxA.partition, product_id: 10, intent: 'add' }, [], ctxB);
    assert.equal(d.action, 'isolate_skip');
    assert.equal(d.visibleToCurrentOwner, false);
});
assertCart('Case 9a: Full set component OOS -> conflict_review without splitting', () => {
    const d = dtReconcileCartLine(
        {
            op_id: 'fs1',
            partition: ctxB.partition,
            product_id: 50,
            lot_type: 'full_set',
            base_qty: 1,
            desired_qty: 2,
            selected_components: ['Red-M', 'Blue-L', 'Green-XL'],
            unavailable_components: ['Green-XL'],
        },
        { product_id: 50, lot_type: 'full_set', qty: 1 },
        ctxB
    );
    assert.equal(d.action, 'conflict_review');
    assert.equal(d.splitSet, false);
    assert.equal(d.preserveAssortment, true);
    assert.equal(d.recheckServerMcq, true);
    assert.deepEqual(JSON.parse(JSON.stringify(d.selectedComponents)), ['Red-M', 'Blue-L', 'Green-XL']);
});
assertCart('Case 10a: Payment callback never queued & verifies online with no splash replay', () => {
    const d = dtReconcileCartLine({ op_id: 'pay1', op_type: 'payment_callback', partition: ctxA.partition }, null, ctxA);
    assert.equal(d.action, 'online_only_never_queue');
    assert.equal(d.queued, false);
    assert.equal(d.verifyOnline, true);
    assert.equal(d.replaySplash, false);
    assert.equal(d.submitOrder, false);
});
assertCart('Case 10b: OTP / Order / Refund actions never queued offline', () => {
    for (const t of ['otp', 'order', 'payment', 'refund', 'cancel']) {
        const d = dtReconcileCartLine({ op_id: t, op_type: t, partition: ctxA.partition }, null, ctxA);
        assert.equal(d.queued, false);
        assert.equal(d.write, false);
    }
});
assertCart('Price change flagged on clean write without auto-checkout', () => {
    const d = dtReconcileCartLine({ op_id: 'p1', partition: ctxA.partition, product_id: 7, base_qty: 1, desired_qty: 2, quoted_price: 999 }, { product_id: 7, qty: 1, unit_price: 1199 }, ctxA);
    assert.equal(d.action, 'write_set');
    assert.equal(d.priceChanged, true);
    assert.equal(d.newPrice, 1199);
});
assertCart('Mixed batch isolates foreign ops, blocks sensitive & outputs zero autoCheckout', () => {
    const plan = dtReconcileBatch(
        [
            { op_id: 'ok1', partition: ctxA.partition, product_id: 1, base_qty: 1, desired_qty: 2 },
            { op_id: 'for1', partition: ctxB.partition, product_id: 2, base_qty: 1, desired_qty: 2 },
            { op_id: 'sen1', op_type: 'payment', partition: ctxA.partition },
            { op_id: 'c1', partition: ctxA.partition, product_id: 3, base_qty: 1, desired_qty: 4 },
        ],
        {
            cartItems: [
                { product_id: 1, qty: 1 },
                { product_id: 3, qty: 2 },
            ],
            wishlistIds: [],
        },
        ctxA
    );
    assert.equal(plan.writes.length, 1);
    assert.equal(plan.isolatedOpIds.length, 1);
    assert.equal(plan.blockedSensitive.length, 1);
    assert.equal(plan.conflicts.length, 1);
    assert.equal(plan.autoCheckout, false);
    assert.equal(canonicalLineKey({ id: 50, selling_type: 'full_set' }), '50:full_set:set');
});

// ── PART 3: WELCOME SCREEN, PRUNING 215-vs-200, PREFETCH, WISHLIST, ROLLBACK & INLINE SYNTAX ──
console.log('\n=== PART 3: V2 Welcome, Pruning, Prefetch, Wishlist & Inline Script Checks ===');

const workerSrc = fs.readFileSync(path.join(ROOT, 'cloudflare/worker.js'), 'utf8');
const liveSrc = fs.readFileSync(path.join(ROOT, 'assets/js/dt-storefront-live.js'), 'utf8');
const wishSrc = fs.readFileSync(path.join(ROOT, 'assets/js/dt-shared-wishlist-drawer.js'), 'utf8');
const shopHtml = fs.readFileSync(path.join(ROOT, 'cloudflare/pages/shop.html'), 'utf8');
const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const cartSrc = fs.readFileSync(path.join(ROOT, 'assets/js/dt-cart-sync.js'), 'utf8');

await check('V2-01', 'Exact Gold/Silver V2 welcome ring geometry, colors, counterclockwise 1.25s, serif DT Brand & 900ms fail-open', () => {
    assert.match(workerSrc, /#14110E/i);
    assert.match(workerSrc, /90px/);
    assert.match(workerSrc, /#FFDB7C/i);
    assert.match(workerSrc, /#D8E6FF/i);
    assert.match(workerSrc, /1\.25s/);
    assert.match(workerSrc, /DT Brand/);
    assert.match(workerSrc, /Georgia/);
    assert.match(workerSrc, /Welcome/);
    assert.match(workerSrc, /dtSplFailOpen/);
    assert.match(workerSrc, /900ms/);
    assert.match(workerSrc, /dt_pwa_welcome_disabled/);
    assert.match(workerSrc, /transitionend/);
    assert.match(workerSrc, /180/);
});

await check('V2-02', 'Catalog 215-vs-200 pruning test: product #211 survives capped list, removed on complete list', () => {
    // Execute the real pruneStaleProductsAndStorage from assets/js/dt-storefront-live.js via node:vm
    const lsMap = new Map();
    const seeded211 = JSON.stringify([{ id: 1 }, { id: 211 }]);
    lsMap.set('dtbrands_recently_viewed', seeded211);
    lsMap.set('dtbrands_wishlist', seeded211);
    const fakeDoc = {
        querySelectorAll: () => [],
        getElementById: () => null,
        readyState: 'loading',
        documentElement: { classList: { toggle() {}, remove() {}, add() {}, contains() { return false; } } },
        addEventListener() {},
        body: null,
        head: { appendChild() {} },
        createElement: () => ({ setAttribute() {}, style: {}, addEventListener() {} }),
    };
    const win = {
        document: fakeDoc,
        localStorage: {
            getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
            setItem: (k, v) => lsMap.set(k, String(v)),
        },
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        location: { origin: 'https://dt.dt-brands.workers.dev', pathname: '/', hostname: 'dt.dt-brands.workers.dev', protocol: 'https:', href: 'https://dt.dt-brands.workers.dev/' },
        navigator: { onLine: true, connection: null },
        addEventListener() {},
        matchMedia: () => ({ matches: false }),
        history: { state: null },
        CSS: { escape: (x) => x },
    };
    win.window = win;
    const ctx = vm.createContext(Object.assign({}, win, { console, Set, Map, Date, Number, String, Array, Object, JSON, Promise, setTimeout, clearTimeout, URL }));
    vm.runInContext(liveSrc, ctx, { filename: 'dt-storefront-live.js' });
    const ids200 = Array.from({ length: 200 }, (_, i) => i + 1);
    const ranPartial = win.dtPruneStaleProductsAndStorage(ids200, null, { complete: false, scope: 'public_catalog', count: 200, limit: 200 });
    assert.equal(ranPartial, false);
    assert.equal(JSON.parse(lsMap.get('dtbrands_recently_viewed')).some((x) => x.id === 211), true);
    assert.equal(JSON.parse(lsMap.get('dtbrands_wishlist')).some((x) => x.id === 211), true);
    const ranComplete = win.dtPruneStaleProductsAndStorage(ids200, null, { complete: true, scope: 'public_catalog', count: 200, limit: 200 });
    assert.equal(ranComplete, true);
    assert.equal(JSON.parse(lsMap.get('dtbrands_recently_viewed')).some((x) => x.id === 211), false);
    assert.equal(JSON.parse(lsMap.get('dtbrands_wishlist')).some((x) => x.id === 211), false);
});

await check('V2-03', 'Speculation rules exclude private routes & prefetch drops touchstart with 1-in-flight cap', () => {
    const srBlock = liveSrc.slice(liveSrc.indexOf('dtSpecRules'), liveSrc.indexOf('dtSpecRules') + 2000);
    assert.equal(/urls:\s*\[[^\]]*\/cart/.test(srBlock), false);
    assert.equal(/urls:\s*\[[^\]]*\/wishlist/.test(srBlock), false);
    assert.equal(/urls:\s*\[[^\]]*\/track/.test(srBlock), false);
    assert.match(srBlock, /\/checkout\*/);
    assert.match(srBlock, /\/payment\*/);
    const pfBlock = liveSrc.slice(liveSrc.indexOf('function installInstantPrefetch()'), liveSrc.indexOf('function installInstantPrefetch()') + 1800);
    assert.equal(pfBlock.includes("addEventListener('touchstart'"), false);
    assert.match(pfBlock, /_dtPrefetchInFlight/);
    assert.match(liveSrc, /if \(document\.getElementById\('dtAppSplash'\)\) return;/);
    assert.match(liveSrc, /DT_MAX_OFFLINE_PRODS = 120/);
    assert.match(liveSrc, /DT_MAX_METADATA_AGE_MS = 7 \* 24 \* 60 \* 60 \* 1000/);
});

await check('V2-04', 'moveAllWishlistToBag has ZERO blanket clear in shared drawer & shop.html uses external shared drawer', () => {
    const wFn = wishSrc.slice(wishSrc.indexOf('window.moveAllWishlistToBag = function'), wishSrc.indexOf('window.clearAllWishlist = function'));
    assert.equal(/action:\s*['"]clear['"]/.test(wFn), false);
    assert.match(wFn, /needsSize/);
    if (shopHtml.includes('window.moveAllWishlistToBag = function')) {
        const sFn = shopHtml.slice(shopHtml.indexOf('window.moveAllWishlistToBag = function'), shopHtml.indexOf('window.clearAllWishlist = function'));
        assert.equal(/action:\s*['"]clear['"]/.test(sFn), false);
        assert.match(sFn, /needsSize/);
    } else {
        assert.match(shopHtml, /<script src="\/assets\/js\/dt-shared-wishlist-drawer\.js(?:\?[^"]*)?"(?:\s+defer)?><\/script>/);
    }
});

await check('V2-05', 'Reversible offline writes switch stops new writes without deleting drafts & storage failure copy exists', () => {
    assert.match(cartSrc, /dt_pwa_offline_writes_disabled/);
    assert.match(cartSrc, /Couldn't save on this device\. Keep this screen open\./);
    assert.match(cartSrc, /window\.dtResolveCartConflict/);
    assert.match(workerSrc, /dt-storefront-live\.js\?v=spd19/);
});

await check('V2-06', 'Inline <script> blocks in sw.js OFFLINE_APP_HTML and worker.js splash parse cleanly', () => {
    const m = swSrc.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(m && m[1], 'sw.js inline script missing');
    new vm.Script(m[1], { filename: 'sw-offline-inline.js' });
    const headM = workerSrc.match(/'<script>(\(function\(\)\{try\{if\(window\.DT_PWA_WELCOME_ENABLED[\s\S]*?)<\/script>'/);
    assert.ok(headM && headM[1], 'worker.js head guard script missing');
    new vm.Script(headM[1], { filename: 'worker-head-guard.js' });
});

await check('V2-07', 'dtToggleWishlist sends explicit add/remove intent (ZERO toggle replay)', () => {
    assert.equal(/syncWishlistWithServer\(\s*['"]toggle['"]/.test(cartSrc), false);
    assert.match(cartSrc, /syncWishlistWithServer\(added \? 'add' : 'remove'/);
    assert.match(cartSrc, /op_type:\s*'cart_line'/);
});

await check('V2-08', 'Worker /api/cart.php action=update enforces expected_qty optimistic concurrency (409 conflict)', () => {
    const cartRouteSrc = fs.readFileSync(path.join(ROOT, 'cloudflare/lib/routes/storefront-cart.js'), 'utf8');
    assert.match(cartRouteSrc, /body\.expected_qty/);
    assert.match(cartRouteSrc, /conflict:\s*true/);
    assert.match(cartRouteSrc, /current_qty:\s*currentQty/);
    assert.match(cartRouteSrc, /409/);
});

const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed, ${failed.length} failed`);
process.exit(failed.length === 0 ? 0 : 1);

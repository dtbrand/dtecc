/**
 * Isolated Master Checklist Regression Tests (Wave 215)
 * Verifies real source implementations without touching production, network, or live D1.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import gzipPkg from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { buildCookieHeader, checkRateLimit } from '../cloudflare/lib/utils.js';

let passed = 0;
async function test(name, fn) {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
}

console.log('=== DT BRAND MASTER CHECKLIST ISOLATED REGRESSION SUITE (W215) ===');

// 1. Search debounce, IME composition, clear-while-pending & late response (REAL assets/js/header.js)
await test('header.js: debounce (320ms), IME guard, clear-while-pending & late response stays gone', async () => {
    const src = fs.readFileSync('assets/js/header.js', 'utf8');
    const makeEl = (extra = {}) => {
        const listeners = {};
        return {
            value: '',
            style: { display: 'none' },
            innerHTML: '',
            listeners,
            addEventListener(type, fn) {
                (listeners[type] = listeners[type] || []).push(fn);
            },
            dispatch(type, evt = {}) {
                for (const fn of listeners[type] || []) fn.call(this, evt);
            },
            focus() {},
            click() {
                this.dispatch('click', {});
            },
            closest() {
                return null;
            },
            ...extra,
        };
    };

    const searchInput = makeEl();
    const catSelect = makeEl({ value: 'All' });
    const suggestionsBox = makeEl();
    const clearBtn = makeEl();
    const submitBtn = makeEl();
    const docListeners = {};
    const pendingResolvers = [];
    const fetchCalls = [];
    const timers = new Map();
    let timerId = 1;
    let navigatedTo = null;

    const elements = {
        dtSearchInput: searchInput,
        dtSearchCatSelect: catSelect,
        dtSearchSuggestions: suggestionsBox,
        dtSearchClear: clearBtn,
        dtSearchSubmit: submitBtn,
    };

    const sandbox = {
        window: {
            location: {
                set href(v) {
                    navigatedTo = v;
                },
                get href() {
                    return navigatedTo || 'http://127.0.0.1/';
                },
            },
            matchMedia: () => ({ matches: false }),
        },
        document: {
            getElementById: (id) => elements[id] || null,
            addEventListener: (t, fn) => {
                (docListeners[t] = docListeners[t] || []).push(fn);
            },
        },
        AbortController: class {
            constructor() {
                this.signal = { aborted: false };
            }
            abort() {
                this.signal.aborted = true;
            }
        },
        setTimeout: (fn, ms) => {
            const id = timerId++;
            timers.set(id, { fn, ms });
            return id;
        },
        clearTimeout: (id) => timers.delete(id),
        setInterval: () => 0,
        clearInterval: () => {},
        fetch: (url, opts) =>
            new Promise((resolve) => {
                fetchCalls.push({ url, signal: opts?.signal });
                pendingResolvers.push(() =>
                    resolve({
                        json: async () => ({
                            data: { products: [{ id: 1, name: 'STALE SILK SAREE', price: 1999, image: '/a.webp' }] },
                        }),
                    })
                );
            }),
        encodeURIComponent,
        console,
    };
    vm.runInNewContext(src, sandbox);
    for (const fn of docListeners.DOMContentLoaded || []) fn();

    // IME composition must NOT schedule search or submit on Enter
    searchInput.dispatch('compositionstart');
    searchInput.value = 'सिल्क';
    searchInput.dispatch('input', { isComposing: true });
    searchInput.dispatch('keydown', { key: 'Enter', isComposing: true });
    assert.equal(timers.size, 0, 'IME input must not schedule debounce timer');
    assert.equal(navigatedTo, null, 'IME Enter must not submit navigation');
    searchInput.dispatch('compositionend');
    assert.equal(timers.size, 1, 'compositionend schedules debounced search');
    assert.equal([...timers.values()][0].ms, 320, 'debounce window is 320ms');
    timers.clear();

    // Rapid typing "silk saree" coalesces into ONE pending request
    for (const partial of ['s', 'si', 'silk', 'silk s', 'silk saree']) {
        searchInput.value = partial;
        searchInput.dispatch('input', { isComposing: false });
    }
    assert.equal(timers.size, 1, 'rapid typing coalesces to a single timer');
    const [pendingTimer] = [...timers.values()];
    timers.clear();
    pendingTimer.fn();
    assert.equal(fetchCalls.length, 1, 'fires exactly one fetch after debounce');
    assert.match(fetchCalls[0].url, /silk%20saree/);

    // Clear while fetch is pending MUST abort & clear DOM
    clearBtn.click();
    assert.equal(fetchCalls[0].signal.aborted, true, 'clear aborts in-flight fetch');
    assert.equal(searchInput.value, '');
    assert.equal(suggestionsBox.innerHTML, '');
    assert.equal(suggestionsBox.style.display, 'none');

    // Late response resolves AFTER clear -> old results MUST stay gone
    pendingResolvers[0]();
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.equal(suggestionsBox.innerHTML, '', 'late stale results must stay gone after clear');
    assert.equal(suggestionsBox.style.display, 'none', 'suggestions dropdown stays hidden after clear');
});

// 2. dt-shared-drawer-helpers.js bumps activeSuggSeq on short-query abort
await test('dt-shared-drawer-helpers.js: increments activeSuggSeq when aborting short query', () => {
    const src = fs.readFileSync('assets/js/dt-shared-drawer-helpers.js', 'utf8');
    const m = src.match(/if \(cleanQ\.length > 0 && cleanQ\.length < 3\) \{[\s\S]{0,260}\}/);
    assert.ok(m, 'short-query guard found');
    assert.ok(m[0].includes('activeSuggSeq++'), 'activeSuggSeq++ prevents stale hint overwrite');
    assert.ok(m[0].includes('activeSuggController.abort()'), 'aborts pending suggestion controller');
});

// 3. Database indexing & EXPLAIN QUERY PLAN on real cloudflare/schema.sql (isolated :memory:)
await test('schema.sql: core storefront/CRM queries use explicit indexes (no full scans)', () => {
    const py = `
import sqlite3, pathlib, json
con = sqlite3.connect(":memory:")
con.executescript(pathlib.Path("cloudflare/schema.sql").read_text())
checks = [
  ("products_status", "SELECT id FROM products WHERE status = 'active' ORDER BY id DESC LIMIT 24"),
  ("orders_customer", "SELECT id FROM orders WHERE customer_id = 1 ORDER BY created_at DESC LIMIT 20"),
  ("orders_phone", "SELECT id FROM orders WHERE customer_phone = '9876543210' ORDER BY id DESC LIMIT 20"),
  ("variants_product", "SELECT id FROM product_variants WHERE product_id = 19"),
  ("wallet_customer", "SELECT id FROM wallet_transactions WHERE customer_id = 1 ORDER BY id DESC LIMIT 20"),
]
out = {}
for name, sql in checks:
  plan = " | ".join(r[3] for r in con.execute("EXPLAIN QUERY PLAN " + sql))
  out[name] = plan
print(json.dumps(out))
`;
    const res = JSON.parse(execFileSync('python3', ['-c', py], { encoding: 'utf8' }));
    for (const [name, plan] of Object.entries(res)) {
        assert.match(plan, /USING (COVERING )?INDEX/i, `Query ${name} must use an index, got: ${plan}`);
    }
});

// 4. Brotli beats raw & gzip on real built assets in cloudflare/public/
await test('compression: Brotli beats raw & gzip on built HTML/CSS/JS', () => {
    for (const file of [
        'cloudflare/public/_pages/index.html',
        'cloudflare/public/_pages/shop.html',
        'cloudflare/public/assets/css/footer.css',
        'cloudflare/public/assets/js/dt-storefront-live.js',
    ]) {
        const raw = fs.readFileSync(file);
        const gz = gzipPkg.gzipSync(raw, { level: 6 });
        const br = execFileSync('brotli', ['-q', '6', '-c'], { input: raw });
        assert.ok(br.length < gz.length && gz.length < raw.length, `${file}: raw=${raw.length} gz=${gz.length} br=${br.length}`);
    }
});

// 5. Secure cookies (HttpOnly, Secure, SameSite=Lax, Path=/, Max-Age=0 logout)
await test('cookies: buildCookieHeader enforces Secure, HttpOnly, SameSite=Lax & Max-Age=0 clear', () => {
    const c = buildCookieHeader('dt_session', 'tok_abc', 3600, true);
    assert.match(c, /Path=\//);
    assert.match(c, /SameSite=Lax/);
    assert.match(c, /;\s*Secure/);
    assert.match(c, /;\s*HttpOnly/);
    assert.match(c, /Max-Age=3600/);
    const clr = buildCookieHeader('dt_session', '', 0, true);
    assert.match(clr, /Max-Age=0/);
});

// 6. Rate limiter throttling (isolated in-memory KV/D1 double)
await test('rate limit: checkRateLimit blocks after maxAttempts with retryAfter', async () => {
    const store = new Map();
    const env = {
        KV: {
            async get(k) {
                return store.get(k) || null;
            },
            async put(k, v) {
                store.set(k, v);
            },
        },
    };
    const r1 = await checkRateLimit(env, 'test_login:127.0.0.1:a@b.c', 2, 60);
    const r2 = await checkRateLimit(env, 'test_login:127.0.0.1:a@b.c', 2, 60);
    const r3 = await checkRateLimit(env, 'test_login:127.0.0.1:a@b.c', 2, 60);
    assert.equal(r1.limited, false);
    assert.equal(r1.remaining, 1);
    assert.equal(r2.limited, false);
    assert.equal(r2.remaining, 0);
    assert.equal(r3.limited, true);
    assert.ok(Number(r3.retryAfter) > 0, 'retryAfter must be positive when blocked');
});

// 7. Shipping timeout cleanup guard (ALL 5 Delhivery AbortController timers cleared in finally)
await test('shipping.js: all 5 Delhivery fetch calls clear abort timer in finally block', () => {
    const src = fs.readFileSync('cloudflare/lib/routes/shipping.js', 'utf8');
    const finallyCount = (src.match(/finally\s*\{\s*clearTimeout\(timer\);\s*\}/g) || []).length;
    assert.equal(finallyCount, 5, `Expected 5 finally timer cleanups in shipping.js, got ${finallyCount}`);
});

// 10. DT Brand pricing/role, atomic stock & idempotency guards
await test('DT acceptance: full_set role gate, atomic stock >= check, idempotency & WA HMAC', () => {
    const utilsSrc = fs.readFileSync('cloudflare/lib/utils.js', 'utf8');
    const ordersSrc = fs.readFileSync('cloudflare/lib/routes/orders.js', 'utf8');
    const paySrc = fs.readFileSync('cloudflare/lib/routes/payments.js', 'utf8');
    assert.match(utilsSrc, /sellingType === 'full_set' && !\['retailer', 'wholesale', 'admin'\]\.includes\(role\)/);
    assert.match(ordersSrc, /UPDATE products SET stock_qty = stock_qty - \? WHERE id = \? AND stock_qty >= \?/);
    assert.match(ordersSrc, /FROM order_idempotency WHERE scope = 'checkout'/);
    assert.match(paySrc, /x-hub-signature-256/);
    assert.match(paySrc, /timingSafeEqualStr\(token, expectedToken\)/);
});

// 8. N+1 guard check: orders/utils/api-handlers/b2b-portal batch-query related rows
await test('N+1 guard: order_items, product_media & product_variants use batched IN (...) queries', () => {
    const utilsSrc = fs.readFileSync('cloudflare/lib/utils.js', 'utf8');
    const ordersSrc = fs.readFileSync('cloudflare/lib/routes/orders.js', 'utf8');
    const apiSrc = fs.readFileSync('cloudflare/lib/api-handlers.js', 'utf8');
    const b2bSrc = fs.readFileSync('cloudflare/lib/routes/b2b-portal.js', 'utf8');
    assert.match(utilsSrc, /WHERE oi\.order_id IN \(/i, 'utils.js enrichB2bOrders batches order_items');
    assert.match(ordersSrc, /WHERE oi\.order_id IN \(/i, 'orders.js batches order_items reads');
    assert.match(apiSrc, /FROM product_media WHERE product_id IN \(/i, 'api-handlers.js batches product_media');
    assert.match(b2bSrc, /WHERE pv\.product_id IN \(/i, 'b2b-portal.js batches product_variants');
});

// 9. P1 regression: b2b-portal.js track_order MUST check rl.limited (not nonexistent rl.allowed)
await test('security regression: b2b-portal.js checks rl.limited with retry-after on track_order', () => {
    const b2bSrc = fs.readFileSync('cloudflare/lib/routes/b2b-portal.js', 'utf8');
    assert.ok(!b2bSrc.includes('rl.allowed'), 'must never check nonexistent rl.allowed property');
    assert.match(b2bSrc, /checkRateLimit\(env, `track_ord:\$\{clientIp\}`[\s\S]{0,220}if \(rl && rl\.limited\)/);
    assert.match(b2bSrc, /'retry-after':\s*String\(rl\.retryAfter/);
});

// 11. integrations.js (extracted from admin-reports.js in W219) timer cleanup, media upload MIME/size cap & B2B reduced-motion a11y
await test('resilience/a11y/uploads: integrations finally timer, MIME/size cap & B2B reduced-motion', () => {
    const arSrc = fs.readFileSync('cloudflare/lib/routes/integrations.js', 'utf8');
    const msSrc = fs.readFileSync('cloudflare/lib/routes/media-storage.js', 'utf8');
    assert.match(arSrc, /finally\s*\{\s*clearTimeout\(tTimer\);\s*\}/);
    assert.match(msSrc, /allowedMimeExts/);
    assert.match(msSrc, /MAX_UPLOAD_MB/);
    for (const css of ['assets/css/reseller.css', 'assets/css/retailer.css', 'assets/css/wholesale.css']) {
        assert.match(fs.readFileSync(css, 'utf8'), /@media \(prefers-reduced-motion: reduce\)/, `${css} respects reduced motion`);
    }
});

// 12. memRateLimit KV-fallback bounded pruning & notification retry cap
await test('scaling/resilience: memRateLimit bounds map size & notifications cap retries at 5', async () => {
    const utilsSrc = fs.readFileSync('cloudflare/lib/utils.js', 'utf8');
    const notifSrc = fs.readFileSync('cloudflare/lib/routes/notifications.js', 'utf8');
    assert.match(utilsSrc, /memRateLimit\.size >= 5000/);
    assert.match(notifSrc, /retry_count \|\| 0\) >= 5/);
    // Fallback without env.KV still enforces limit & retryAfter
    const k = `mem_fb_test:${Date.now()}`;
    const a = await checkRateLimit({}, k, 1, 60);
    const b = await checkRateLimit({}, k, 1, 60);
    assert.equal(a.limited, false);
    assert.equal(b.limited, true);
    assert.ok(b.retryAfter > 0);
});

// 13. Wave 226+227 Frame-1 header, AI drawer, checkout overlay anti-FOUC & <head> promotion
await test('anti-FOUC (W226/W227): header right-side, AI drawer, checkout overlays guarded & menu drawer safe', () => {
    const wSrc = fs.readFileSync('cloudflare/worker.js', 'utf8');
    assert.ok(!wSrc.includes('#homeMenuDrawer:not('), 'Wave 207 menu drawer fix preserved');
    assert.ok(wSrc.includes('.header-account-wrap:not(:hover):not(:focus-within) .header-account-dropdown'), 'dropdown hidden pre-hover');
    assert.ok(wSrc.includes('.mobile-full-search-bar'), 'mobile search bar hidden Frame 1');
    assert.ok(wSrc.includes('.mobile-search-suggestions-dropdown'), 'mobile suggestions hidden Frame 1');
    assert.ok(wSrc.includes('.dt-ai-drawer:not(.is-open)'), 'AI drawer hidden Frame 1');
    assert.ok(wSrc.includes('.checkout-backdrop:not(.active)'), 'checkout backdrop hidden Frame 1');
    assert.ok(wSrc.includes('.co-upi-modal-overlay:not(.active)'), 'UPI overlay hidden Frame 1');
    assert.ok(wSrc.includes('.co-success-overlay:not(.active)'), 'success overlay hidden Frame 1');
    assert.ok(wSrc.includes('@media(max-width:767px){.header-account-wrap,#wishlistBtn,.search-amazon-bar{display:none!important;}}'), 'mobile right-side icons match final CSS');
    assert.ok(wSrc.includes('.dt-ai-launcher{position:fixed;'), 'AI launcher positioned Frame 1');
    assert.ok(wSrc.includes('promotedHeaderCss'), 'dt-shared-shop-header.css promoted into <head>');
});

// 14. Wave 228 video optimizer real-HD quality presets (no pixelated 600-900kbps crushing)
await test('video quality (W228): real-HD 1080p/3.2Mbps presets, 30fps, 128kbps audio & no double-compress', () => {
    const optSrc = fs.readFileSync('admin/assets/js/media-optimizer.js', 'utf8');
    const deepSrc = fs.readFileSync('admin/assets/js/media-deep-optimizer.js', 'utf8');
    assert.ok(deepSrc.includes('videoMaxWidth: 1080, videoBitsPerSecond: 3200000'), 'balanced preset is real-HD 1080p 3.2Mbps');
    assert.ok(deepSrc.includes('videoMaxWidth: 720, videoBitsPerSecond: 1800000'), 'ultra_light floor is crisp 720p 1.8Mbps');
    assert.ok(deepSrc.includes('videoMaxWidth: 1080, videoBitsPerSecond: 4800000'), 'studio_crisp is 1080p 4.8Mbps');
    assert.ok(optSrc.includes('minFloorBps = preset.maxShortEdge >= 1080 ? 2200000 : 1400000'), 'bitrate floor prevents crushing');
    assert.ok(!optSrc.includes('380000'), 'old 380kbps crusher removed');
    assert.ok(!deepSrc.includes('420000'), 'old 420kbps crusher removed');
    assert.ok(deepSrc.includes('force: Boolean(cfg.force)'), 'no blind Pass-2 double compression');
    assert.ok(deepSrc.includes("imageSmoothingQuality = 'high'"), 'high-quality canvas scaling enabled');
    assert.ok(optSrc.includes('12 * 1024 * 1024') && deepSrc.includes('12 * 1024 * 1024'), 'smart-skip protects clean <=12MB HD clips');
    assert.ok(optSrc.includes('128000') && deepSrc.includes('128000'), 'crisp 128kbps audio');
});

// 15. Wave 229+231 fast parallel multi-video upload pipeline (zero-copy KV finalize, no 503 OOM, retry card on failure)
await test('video upload speed & stability (W229/W231): 4MB chunks, zero-copy finalize, dtSmartUploadBatch & retry card', async () => {
    const optSrc = fs.readFileSync('admin/assets/js/media-optimizer.js', 'utf8');
    const pgSrc = fs.readFileSync('admin/products/assets/js/product-gallery.js', 'utf8');
    const storageSrc = fs.readFileSync('cloudflare/lib/storage.js', 'utf8');
    const msSrc = fs.readFileSync('cloudflare/lib/routes/media-storage.js', 'utf8');
    assert.ok(optSrc.includes('DEFAULT_CHUNK_SIZE = 4 * 1024 * 1024'), '4MB chunks keep Worker RAM safe & speed up mobile uplink');
    assert.ok(optSrc.includes('DEFAULT_CONCURRENCY = 3'), 'parallel chunk concurrency is Worker-safe 3');
    assert.ok(optSrc.includes('DEFAULT_BATCH_CONCURRENCY = 2'), 'default multi-video batch concurrency is 2 (2x3x4MB = 24MB)');
    assert.ok(optSrc.includes('MAX_CLIENT_SHA256_BYTES = 16 * 1024 * 1024'), 'pre-hash capped at 16MB for instant start');
    assert.ok(optSrc.includes('shouldCompressVideoInline = isVid && Boolean(cfg.compressVideo'), 'videos stream immediately without blocking 1x real-time encode');
    assert.ok(optSrc.includes('window.dtSmartUploadBatch'), 'shared dtSmartUploadBatch helper present');
    assert.ok(optSrc.includes("'Upload init'") && optSrc.includes("'Upload finalize'"), 'step-specific error diagnostics enabled');
    assert.ok(pgSrc.includes('dtSmartUploadMedia') && pgSrc.includes('dtSmartUploadBatch'), 'product-gallery uses fast chunked batch uploader');
    assert.ok(pgSrc.includes('dt-v-retry-btn') && pgSrc.includes("card.removeAttribute('data-video-url')"), 'failed video card stays visible with Retry & never attaches fake URL');
    assert.ok(pgSrc.includes('VIDEO_FILE_EXT'), 'product-gallery validates video extensions when mobile MIME is blank');
    assert.ok(msSrc.includes("'video/x-m4v': 'mp4'"), 'server accepts video/x-m4v');
    assert.ok(msSrc.includes('let _mediaDedupeColsEnsured = false;'), 'ensureMediaDedupeColumns memoized per isolate');
    assert.ok(storageSrc.includes('const markerRaws = await Promise.all('), 'completeChunkedUpload reads markers in parallel');
    assert.ok(!storageSrc.includes("env.KV.get(chunkKeyFor(session.fileKey, i), { type: 'arrayBuffer' })"), 'Wave 231: zero-copy completeChunkedUpload never re-reads 6MB chunks into Worker RAM');
    for (const p of [
        'admin/media/index.php',
        'admin/media/upload.php',
        'admin/products/media/upload.php',
        'cloudflare/admin_pages/media/index.html',
        'cloudflare/admin_pages/media/upload.html',
        'cloudflare/admin_pages/products/media/upload.html',
    ]) {
        assert.ok(fs.readFileSync(p, 'utf8').includes('dtSmartUploadBatch'), `${p} uses dtSmartUploadBatch`);
    }
    for (const hp of [
        'cloudflare/admin_pages/marketing/banners.html',
        'cloudflare/admin_pages/media/index.html',
        'cloudflare/admin_pages/media/upload.html',
        'cloudflare/admin_pages/products/add.html',
        'cloudflare/admin_pages/products/edit.html',
        'cloudflare/admin_pages/products/media/upload.html',
    ]) {
        assert.ok(fs.readFileSync(hp, 'utf8').includes('media-optimizer.js?v=opt8'), `${hp} bumped to opt8`);
    }
    for (const pp of ['cloudflare/admin_pages/products/add.html', 'cloudflare/admin_pages/products/edit.html']) {
        assert.ok(fs.readFileSync(pp, 'utf8').includes('product-gallery.js?v=pg5'), `${pp} bumped to pg5`);
    }

    // Behavioral check: execute real media-optimizer.js inside an isolated VM and verify bounded concurrency + partial failure resilience
    const vm = await import('node:vm');
    const win = { location: { origin: 'https://dt.test' } };
    const ctx = { window: win, document: { querySelector: () => null }, navigator: {}, console, Promise, Array, Object, Number, String, Boolean, Math, Date, Set, Error, setTimeout, clearTimeout };
    vm.createContext(ctx);
    vm.runInContext(optSrc, ctx);
    let inFlight = 0;
    let maxInFlight = 0;
    win.dtSmartUploadMedia = async (file) => {
        inFlight++;
        if (inFlight > maxInFlight) maxInFlight = inFlight;
        await new Promise((r) => setTimeout(r, 15));
        inFlight--;
        if (file.name === 'bad.mp4') throw new Error('Simulated transient drop');
        return { payload: { url: '/media/' + file.name }, opt: { optimized: false }, meta: null };
    };
    const batchRes = await win.dtSmartUploadBatch(
        [{ name: 'v1.mp4' }, { name: 'bad.mp4' }, { name: 'v3.mp4' }, { name: 'v4.mp4' }, { name: 'v5.mp4' }],
        { batchConcurrency: 2 }
    );
    assert.equal(batchRes.length, 5);
    assert.ok(maxInFlight >= 2 && maxInFlight <= 2, `Expected bounded parallel pool 2, got ${maxInFlight}`);
    assert.equal(batchRes.filter((r) => r.ok).length, 4, '4 valid videos succeed even when 1 fails');
    assert.equal(batchRes.filter((r) => !r.ok).length, 1, '1 failed video reported cleanly');
});

// 16. Wave 238 WhatsApp Team Inbox runtime regression guard (missing resolveProviderKeyFromEnvOrRow import)
await test('whatsapp inbox (W238): inbox_list works cleanly when ai_providers row is enabled', async () => {
    const { handleWhatsAppAdminRoute } = await import('../cloudflare/lib/routes/whatsapp-admin.js');
    const env = {
        GEMINI_API_KEY: 'test-key-placeholder-not-real',
        DB: {
            prepare(sql) {
                return {
                    bind() { return this; },
                    async all() { return { results: [] }; },
                    async first() {
                        if (sql.includes('FROM ai_providers')) {
                            return {
                                provider_key: 'gemini',
                                model_id: 'gemini-2.5-flash',
                                is_enabled: 1,
                                api_key_env_var: 'GEMINI_API_KEY',
                                config_json: '{}',
                                last_status: 'healthy',
                                last_error: '',
                                last_checked_at: '',
                            };
                        }
                        return null;
                    },
                    async run() { return { success: true }; },
                };
            },
        },
    };
    const session = { isAdmin: true, admin: { id: 1, name: 'Admin', email: 'admin@dt.test', role: 'super_admin' } };
    const req = new Request('https://dt.test/api/whatsapp.php?action=inbox_list&status=all&q=');
    const res = await handleWhatsAppAdminRoute(req, new URL(req.url), env, session, '/api/whatsapp.php', { requireAdmin: () => null });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.ai_status.configured, true);
    assert.equal(body.ai_status.provider_key, 'gemini');
});

// 17. Wave 239 WhatsApp automation fixes: greetings & cat:* work even with ai_kill_switch ON, bot_enabled=0 respected, webhook errors logged
await test('whatsapp automations (W239): Hi & cat:saree reply with ai_kill_switch ON; bot_enabled=0 stays quiet', async () => {
    const { handleWhatsAppWebhookEvents } = await import('../cloudflare/lib/routes/whatsapp.js');
    const makeEnv = (botEnabled) => {
        const outMsgs = [];
        return {
            outMsgs,
            env: {
                DB: {
                    prepare(sql) {
                        return {
                            bind(...args) {
                                this._args = args;
                                return this;
                            },
                            async all() {
                                if (sql.includes('GROUP BY cat')) return { results: [{ cat: 'Saree', cnt: 6, min_p: 1749 }] };
                                if (sql.includes('FROM products')) {
                                    return {
                                        results: [
                                            { id: 19, sku: 'DT-19', title: 'South Silk Saree', category_name: 'Saree', retail_price: 1999, stock_qty: 5, primary_image: '/assets/images/no-image.svg' },
                                        ],
                                    };
                                }
                                return { results: [] };
                            },
                            async first() {
                                if (sql.includes('FROM wa_conversations')) {
                                    return { id: 7, phone: '918890639215', contact_name: 'Gautam', channel_role: 'retail', bot_enabled: botEnabled, assigned_admin_id: null, status: 'open', opt_in_status: 'opted_in' };
                                }
                                if (sql.includes("key_name = 'ai_kill_switch'")) return { value: '1', value_text: '1' };
                                return null;
                            },
                            async run() {
                                if (sql.includes('INSERT INTO wa_messages') && this._args && this._args[1] === 'outbound') outMsgs.push(this._args);
                                return { meta: { changes: 1, last_row_id: outMsgs.length + 1 } };
                            },
                        };
                    },
                },
            },
        };
    };

    const onEnv = makeEnv(1);
    const hiEv = { entry: [{ changes: [{ value: { contacts: [{ wa_id: '918890639215', profile: { name: 'Gautam' } }], messages: [{ id: 'wamid.w239_hi', from: '918890639215', type: 'text', text: { body: 'Hi' } }] } }] }] };
    await handleWhatsAppWebhookEvents(onEnv.env, hiEv);
    assert.equal(onEnv.outMsgs.length, 1, 'Hi triggers welcome catalog menu even when ai_kill_switch is ON');

    const catEv = { entry: [{ changes: [{ value: { contacts: [{ wa_id: '918890639215', profile: { name: 'Gautam' } }], messages: [{ id: 'wamid.w239_cat', from: '918890639215', type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'cat:saree', title: 'Saree' } } }] } }] }] };
    await handleWhatsAppWebhookEvents(onEnv.env, catEv);
    assert.equal(onEnv.outMsgs.length, 3, 'Tapping cat:saree sends product carousel + quick action buttons even when ai_kill_switch is ON');

    const offEnv = makeEnv(0);
    await handleWhatsAppWebhookEvents(offEnv.env, hiEv);
    assert.equal(offEnv.outMsgs.length, 0, 'bot_enabled=0 stays strictly quiet (fixed 0||1 bug)');

    const paySrc = fs.readFileSync('cloudflare/lib/routes/payments.js', 'utf8');
    assert.ok(!paySrc.includes('handleWhatsAppWebhookEvents(env, body).catch(() => null)'), 'webhook errors must not be silently swallowed');
});

// 18. Wave 240: Eliminate Cloudflare Error 1102 (CPU/RAM limit) — single-pass template prep, slot expansion & isolate caches
await test('perf (W240): single-pass asset pins, cached storefront prep, HMAC/secret/theme caches & 0-DB warm home/shop', async () => {
    const wSrc = fs.readFileSync('cloudflare/worker.js', 'utf8');
    const uSrc = fs.readFileSync('cloudflare/lib/utils.js', 'utf8');
    const cSrc = fs.readFileSync('cloudflare/lib/routes/customizer.js', 'utf8');

    assert.ok(wSrc.includes('STOREFRONT_ASSET_PIN_RE') && wSrc.includes('STOREFRONT_ASSET_PINS'), 'single-pass asset pin table present');
    for (const pin of ['spd20', 'v4k', 'pdp31', 'upi17', 'lc41', 'crm49', 'dh3', 'hdr5', 'ex3']) {
        assert.ok(wSrc.includes(`?v=${pin}`), `asset pin ?v=${pin} preserved`);
    }
    assert.ok(wSrc.includes('_sfPrepCache') && wSrc.includes('SF_SLOT_RE') && wSrc.includes('__DT_SF_HEAD_INJECT__'), 'cached template + single-pass slot expansion wired');
    assert.ok(uSrc.includes('_signingSecretCache') && uSrc.includes('_hmacKeyCache') && uSrc.includes('BRAND_LEGACY_RE'), 'secret, HMAC key & single-pass brand regex caches wired');
    assert.ok(cSrc.includes('_activeThemeCache') && cSrc.includes('invalidateActiveThemeCache()'), 'active theme cache + publish/rollback invalidation wired');

    // End-to-end check on REAL prepared template with warm D1/KV counters
    const { default: worker } = await import('../cloudflare/worker.js');
    const { applyBrandHtml } = await import('../cloudflare/lib/utils.js');
    const idxRaw = fs.readFileSync('cloudflare/public/_pages/index.html', 'utf8');
    const branded = applyBrandHtml(idxRaw, { name: "DT Brand's" });
    assert.ok(!/jai\s+hanuman/i.test(branded), 'applyBrandHtml removes all legacy brand strings with single-pass regex');

    const pagesDir = 'cloudflare/public/_pages';
    const sampleProducts = [{ id: 1, sku: 'DT-1', title: 'Silk Saree', slug: 'silk-1', category_name: 'Saree', status: 'in_stock', retail_price: 1999, mrp: 2999, stock_qty: 5, primary_image: '/assets/images/product1.webp', images_json: '["/assets/images/product1.webp"]', selling_type: 'single' }];
    let dbCount = 0;
    let kvCount = 0;
    const env = {
        ORIGIN_URL: 'https://dt.dt-brands.workers.dev',
        KV: { async get() { kvCount++; return 'w240-cached-secret-key-0123456789'; }, async put() {} },
        ASSETS: { async fetch(req) { const u = new URL(req.url); const p = `${pagesDir}/${u.pathname.slice(8)}`; return fs.existsSync(p) ? new Response(fs.readFileSync(p, 'utf8'), { status: 200 }) : new Response('nf', { status: 404 }); } },
        DB: {
            prepare(sql) {
                return {
                    bind() { return this; },
                    async first() { dbCount++; if (sql.includes('runtime_schema_version')) return { value: '2026-12-30-v43' }; return null; },
                    async all() {
                        dbCount++;
                        if (sql.includes('FROM products')) return { results: sampleProducts };
                        if (sql.includes('FROM categories')) return { results: [{ id: 1, name: 'Saree', slug: 'saree', status: 'active' }] };
                        if (sql.includes('FROM banners')) return { results: [{ id: 1, title: 'Hero', placement: 'hero', image_url: '/assets/images/product1.webp', status: 'active' }] };
                        return { results: [] };
                    },
                    async run() { dbCount++; return { meta: { changes: 1 } }; },
                };
            },
        },
    };
    const origLog = console.log;
    console.log = () => {};
    try {
        await worker.fetch(new Request('https://dt.dt-brands.workers.dev/'), env, { waitUntil() {} });
        await worker.fetch(new Request('https://dt.dt-brands.workers.dev/shop'), env, { waitUntil() {} });
        dbCount = 0; kvCount = 0;
        const rHome = await worker.fetch(new Request('https://dt.dt-brands.workers.dev/'), env, { waitUntil() {} });
        const homeHtml = await rHome.text();
        const rShop = await worker.fetch(new Request('https://dt.dt-brands.workers.dev/shop'), env, { waitUntil() {} });
        const shopHtml = await rShop.text();
        assert.equal(rHome.status, 200);
        assert.equal(rShop.status, 200);
        assert.equal(dbCount, 0, 'warm / and /shop execute 0 D1 queries');
        assert.equal(kvCount, 0, 'warm / and /shop execute 0 KV reads');
        assert.ok(!homeHtml.includes('__DT_SF_') && !shopHtml.includes('__DT_SF_'), 'no unexpanded slot tokens leak');
        assert.ok(homeHtml.includes('dt-storefront-live.js?v=spd20') && homeHtml.includes('dt-shared-reels.js?v=v4k'), 'cache-bust pins injected');
        assert.ok(homeHtml.includes('id="dtAntiFoucCss"') && homeHtml.includes('dt-shared-shop-header.css'), 'Wave 226/227 anti-FOUC & promoted header CSS intact');
    } finally {
        console.log = origLog;
    }
});

// 19. Wave 241: Myntra-style frosted floating rating pill on product card photos (zero misalignment & badge overlap guard)
await test('ui (W241): Myntra-style rating pill floats bottom-left on photo, lifts badge cleanly & hides inline body row', () => {
    const fCss = fs.readFileSync('assets/css/footer.css', 'utf8');
    const sJs = fs.readFileSync('assets/js/shop.js', 'utf8');
    const hJs = fs.readFileSync('assets/js/home.js', 'utf8');
    const wSrc = fs.readFileSync('cloudflare/worker.js', 'utf8');

    assert.ok(fCss.includes('.dt-myntra-rating'), 'Myntra rating pill CSS defined in shared footer.css');
    assert.ok(fCss.includes('#03a685') && fCss.includes('#e89e1a') && fCss.includes('#e11d48'), 'Myntra teal/amber/red star tiers defined');
    assert.ok(fCss.includes('.card-image-wrap.has-myntra-rating .card-badge'), 'badge lifts above rating pill without overlap');
    assert.ok(fCss.includes('.products-grid .card-body .card-rating-badge'), 'legacy inline body rating row hidden for baseline alignment');
    assert.ok(sJs.includes('dt-myntra-rating') && sJs.includes('has-myntra-rating') && !sJs.includes('<div class="card-meta-tag-row">'), 'shop.js renders Myntra pill inside .card-image-wrap (both sync & new cards)');
    assert.ok(hJs.includes('dt-myntra-rating') && hJs.includes('has-myntra-rating'), 'home.js renders Myntra pill inside .card-image-wrap');
    assert.ok(wSrc.includes('footer.css?v=crm49') && wSrc.includes('shop.js?v=shop23') && wSrc.includes('home.js?v=quick36'), 'cache-bust pins bumped');
});

console.log(`ALL WAVE 215 MASTER CHECKLIST TESTS PASS (${passed}/${passed})`);

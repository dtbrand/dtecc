import { test, expect } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'https://dt.dt-brands.workers.dev';
const ADMIN_EMAIL = process.env.DT_ADMIN_EMAIL || '';
const ADMIN_PASSWORD = process.env.DT_ADMIN_PASSWORD || '';

// Valid 1x1 gold PNG buffer for real upload verification
const TINY_PNG_BUFFER = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
);

const RUN_ID = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const CREATED_PRODUCT_IDS = [];
const CREATED_CATEGORY_IDS = [];
const CREATED_SUBCATEGORY_IDS = [];
const CREATED_CUSTOMER_IDS = [];

function trackErrorListeners(page, opts = {}) {
    const consoleErrors = [];
    const pageErrors = [];
    const apiFailures = [];
    const allowedApiStatuses = opts.allowedApiStatuses || [];
    const allowedStatusSet = new Set(allowedApiStatuses.map((s) => String(s)));

    const onConsole = (msg) => {
        if (msg.type() === 'error') {
            const txt = msg.text();
            if (/favicon\.ico/i.test(txt)) return;
            const statusMatch = txt.match(/responded with a status of (\d{3})/);
            if (statusMatch && allowedStatusSet.has(statusMatch[1])) return;
            consoleErrors.push(txt);
        }
    };
    const onPageError = (err) => {
        pageErrors.push(String(err && err.message ? err.message : err));
    };
    const onResponse = (res) => {
        const url = res.url();
        const status = res.status();
        if (url.includes('/api/')) {
            if (status >= 500) {
                apiFailures.push(`${status} ${res.request().method()} ${url}`);
            } else if (status >= 400 && !allowedApiStatuses.includes(status)) {
                apiFailures.push(`${status} ${res.request().method()} ${url}`);
            }
        }
    };

    page.on('console', onConsole);
    page.on('pageerror', onPageError);
    page.on('response', onResponse);

    return {
        assertClean(contextLabel = 'page') {
            expect(consoleErrors, `${contextLabel} console errors`).toEqual([]);
            expect(pageErrors, `${contextLabel} uncaught page errors`).toEqual([]);
            expect(apiFailures, `${contextLabel} unexpected API errors`).toEqual([]);
        },
        detach() {
            page.off('console', onConsole);
            page.off('pageerror', onPageError);
            page.off('response', onResponse);
        },
    };
}

async function reqGetRetry(requestCtx, url) {
    try {
        return await requestCtx.get(url);
    } catch (err) {
        if (/ECONNRESET|ECONNABORTED|ETIMEDOUT|socket/i.test(String(err))) {
            return await requestCtx.get(url);
        }
        throw err;
    }
}

async function loginAsAdmin(page) {
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
        throw new Error('Set DT_ADMIN_EMAIL and DT_ADMIN_PASSWORD environment variables to run admin E2E tests.');
    }
    await page.goto('/admin/login/', { waitUntil: 'domcontentloaded' });
    const emailInput = page.locator('input[type="email"], input[name="email"]').first();
    const passInput = page.locator('input[type="password"], input[name="password"]').first();
    const submitBtn = page.locator('button[type="submit"]').first();

    await expect(emailInput).toBeVisible();
    await emailInput.fill(ADMIN_EMAIL);
    await passInput.fill(ADMIN_PASSWORD);

    await Promise.all([
        page.waitForURL((url) => !url.pathname.includes('/admin/login'), {
            waitUntil: 'domcontentloaded',
            timeout: 30000,
        }),
        submitBtn.click(),
    ]);
}

async function getAdminCsrf(page) {
    return page.evaluate(async () => {
        const meta = document.querySelector('meta[name="csrf-token"]');
        if (meta && meta.getAttribute('content')) return meta.getAttribute('content');
        if (window.DT_ADMIN_CSRF_TOKEN) return window.DT_ADMIN_CSRF_TOKEN;
        if (window.DT_CSRF_TOKEN) return window.DT_CSRF_TOKEN;
        try {
            const res = await fetch('/api/auth.php?action=session', { credentials: 'same-origin' });
            const data = await res.json();
            return data.csrf_token || '';
        } catch {
            return '';
        }
    });
}

async function adminApiPost(page, endpoint, payload) {
    const csrf = await getAdminCsrf(page);
    return page.evaluate(
        async ({ endpointUrl, bodyObj, token }) => {
            const headers = {
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
            };
            if (token) headers['X-CSRF-Token'] = token;
            const res = await fetch(endpointUrl, {
                method: 'POST',
                credentials: 'same-origin',
                headers,
                body: JSON.stringify(bodyObj),
            });
            let json = null;
            try {
                json = await res.json();
            } catch {
                json = null;
            }
            return { status: res.status, json };
        },
        { endpointUrl: endpoint, bodyObj: payload, token: csrf }
    );
}

async function assertUiAndTypographyCompliance(page, scopeName) {
    const audit = await page.evaluate(async () => {
        if (document.fonts && document.fonts.ready) {
            await document.fonts.ready;
        }
        const bodyStyle = window.getComputedStyle(document.body);
        const fontFamily = bodyStyle.fontFamily || '';
        const h1 = document.querySelector('h1');
        const h1Font = h1 ? window.getComputedStyle(h1).fontFamily || '' : fontFamily;

        const hasExpectedFont =
            /Inter|Plus Jakarta Sans|Cinzel/i.test(fontFamily) || /Inter|Plus Jakarta Sans|Cinzel/i.test(h1Font);

        const emojiRegex = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;
        const bannedSymbols = [];
        const doublePlusHits = [];
        const dollarHits = [];
        const unstyledButtons = [];

        const interactiveControls = Array.from(
            document.querySelectorAll(
                'button, a.wp-button, a.wp-page-title-action, a.dt-btn, a.adm-btn-gold, a.adm-btn-pale, nav a, .adm-badge, .pdp-badge-tag, .pdp-discount-badge, .product-badge, .dt-form-sec-title'
            )
        );
        for (const el of interactiveControls) {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            const text = (el.innerText || el.textContent || '').trim();
            if (!text) continue;
            if (emojiRegex.test(text) || /[\u2605\u26A0\u2705\u2728\u26A1\u{1F525}\u{1F451}\u{1F48E}]/u.test(text)) {
                bannedSymbols.push(`${el.tagName}.${el.className}: "${text.slice(0, 40)}"`);
            }
            if (/\+\s*\+/.test(text)) {
                doublePlusHits.push(`${el.tagName}.${el.className}: "${text.slice(0, 40)}"`);
            }
        }

        const priceAndLabelEls = Array.from(
            document.querySelectorAll(
                '.pdp-price-card, .product-card, .adm-form-label, .dt-form-section, .wp-heading-wrap, .price, .pdp-price-val'
            )
        );
        for (const el of priceAndLabelEls) {
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            const text = (el.innerText || '').trim();
            if (/\$\s*\d|\bUSD\b|\(\$\)/i.test(text)) {
                dollarHits.push(`${el.tagName}.${el.className}: "${text.slice(0, 60)}"`);
            }
        }

        const buttons = Array.from(document.querySelectorAll('button:not([aria-hidden="true"])'));
        for (const btn of buttons) {
            const rect = btn.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            if (btn.closest('#toastContainer, .toast-container')) continue;
            const cs = window.getComputedStyle(btn);
            const hasExplicitClass =
                /dt-|adm-|wp-|sf-|mf-|pdp-|hero-|cart-|qv-|btn|close|tab|chip|sort|filter/i.test(btn.className) ||
                btn.hasAttribute('style');
            const bg = cs.backgroundColor;
            const bgImg = cs.backgroundImage;
            const isDefaultGrey = bg === 'rgb(239, 239, 239)' && bgImg === 'none' && !hasExplicitClass;
            if (isDefaultGrey) {
                unstyledButtons.push(`${btn.id || btn.textContent.trim().slice(0, 25)}`);
            }
        }

        const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
        return {
            fontFamily,
            h1Font,
            hasExpectedFont,
            bannedSymbols,
            doublePlusHits,
            dollarHits,
            unstyledButtons,
            overflow,
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
        };
    });

    expect(audit.hasExpectedFont, `${scopeName} font-family (${audit.fontFamily} / ${audit.h1Font})`).toBe(true);
    expect(audit.bannedSymbols, `${scopeName} emojis in buttons/nav/highlights`).toEqual([]);
    expect(audit.doublePlusHits, `${scopeName} double '+ +' labels`).toEqual([]);
    expect(audit.dollarHits, `${scopeName} '$' currency symbols`).toEqual([]);
    expect(audit.unstyledButtons, `${scopeName} unstyled native buttons`).toEqual([]);
    expect(
        audit.overflow,
        `${scopeName} horizontal overflow (scrollWidth=${audit.scrollWidth}, clientWidth=${audit.clientWidth})`
    ).toBe(false);
}

async function createTempRoleAccount(adminPage, roleType) {
    const randDigits = String(Math.floor(1000000000 + Math.random() * 8999999999));
    const password = `QaRole#${RUN_ID}!9`;
    const email = `qa.${roleType}.${RUN_ID}@dtbrands-test.invalid`;
    const name = `QA ${roleType.toUpperCase()} ${RUN_ID}`;

    const res = await adminApiPost(adminPage, '/api/customers.php', {
        action: 'create',
        name,
        phone: randDigits,
        email,
        type: roleType,
        status: 'active',
        password,
    });
    expect(res.status, `create temp ${roleType} customer status`).toBeLessThan(400);
    expect(res.json && res.json.success, `create temp ${roleType} customer success`).toBe(true);

    const customerId = Number(res.json.id || (res.json.customer && res.json.customer.id) || 0);
    if (customerId > 0) {
        CREATED_CUSTOMER_IDS.push(customerId);
    }
    return { id: customerId, phone: randDigits, email, password, type: roleType };
}

async function loginRoleContext(browser, roleCreds) {
    const context = await browser.newContext({ baseURL: BASE_URL });
    const page = await context.newPage();
    if (roleCreds) {
        const res = await context.request.post('/api/auth.php?action=login', {
            headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
            },
            data: { identity: roleCreds.phone, password: roleCreds.password },
        });
        const status = res.status();
        const json = await res.json().catch(() => null);
        expect(status, `login ${roleCreds.type} status`).toBe(200);
        expect(json && json.success, `login ${roleCreds.type} success`).toBe(true);
    }
    return { context, page };
}

test.describe.serial('Add New Product E2E, Option Menus, Storefront Sync, 5-Role Matrix & Mobile UI', () => {
    let singlePieceProduct = null;
    let fullSetProduct = null;
    let draftProduct = null;
    let createdCatName = '';
    let createdSubCatName = '';
    const roleAccounts = {};

    test.afterAll(async ({ browser }) => {
        const context = await browser.newContext({ baseURL: BASE_URL });
        const page = await context.newPage();
        try {
            await loginAsAdmin(page);
            for (const pid of CREATED_PRODUCT_IDS) {
                if (pid > 0) {
                    await adminApiPost(page, '/api/products.php', { action: 'delete', id: pid }).catch(() => {});
                }
            }
            for (const sid of CREATED_SUBCATEGORY_IDS) {
                if (sid > 0) {
                    await adminApiPost(page, '/api/categories.php', {
                        action: 'delete_subcategory',
                        id: sid,
                    }).catch(() => {});
                }
            }
            for (const cid of CREATED_CATEGORY_IDS) {
                if (cid > 0) {
                    await adminApiPost(page, '/api/categories.php', { action: 'delete', id: cid }).catch(() => {});
                }
            }
            for (const custId of CREATED_CUSTOMER_IDS) {
                if (custId > 0) {
                    await adminApiPost(page, '/api/customers.php', { action: 'delete', id: custId }).catch(() => {});
                }
            }
        } finally {
            await context.close();
        }
    });

    test('1. Admin /admin/products/add.php: UI compliance, validation, option menus, modals, media, variants & SEO', async ({
        page,
    }) => {
        test.setTimeout(120000);
        const monitor = trackErrorListeners(page);
        try {
            await loginAsAdmin(page);
            const res = await page.goto('/admin/products/add.php', { waitUntil: 'networkidle' });
            expect(res?.status()).toBe(200);

            await assertUiAndTypographyCompliance(page, 'admin/products/add.php desktop');

            // 1. Validation check: empty title & missing category blocked cleanly without crash/navigation
            const savePublishBtn = page
                .locator('[data-dt-save]')
                .filter({ hasText: /Save & Publish/i })
                .first();
            await expect(savePublishBtn).toBeVisible();
            await savePublishBtn.click();
            await page.waitForTimeout(300);
            expect(page.url()).toContain('/admin/products/add.php');

            await page.fill('#pFormName', `QA Validation Probe ${RUN_ID}`);
            await page.selectOption('#pFormCat', '');
            await page.fill('#pFormRetail', '950');
            await savePublishBtn.click();
            await page.waitForTimeout(300);
            expect(page.url()).toContain('/admin/products/add.php');
            await page.fill('#pFormName', '');
            await page.fill('#pFormRetail', '');

            // 2. Selling Type toggle (Single Piece <-> Full Set)
            await page.click('#dtCardFullSet');
            await expect(page.locator('#pGroupFullSetMatrix')).toBeVisible();
            await expect(page.locator('#pGroupSinglePieceMatrix')).toBeHidden();
            await page.click('#dtCardSinglePiece');
            await expect(page.locator('#pGroupSinglePieceMatrix')).toBeVisible();
            await expect(page.locator('#pGroupFullSetMatrix')).toBeHidden();

            // 3. Paste & Fill modal
            await page.click('#btnAiMagicGenerate');
            const aiModal = page.locator('#aiImporterModal');
            await expect(aiModal).toBeVisible();
            await page.fill(
                '#aiRawTextInput',
                [
                    `Title: QA Paste Silk Saree ${RUN_ID}`,
                    `Code: QA-PASTE-${RUN_ID.toUpperCase()}`,
                    'Fabric: Pure Mulberry Silk',
                    'Weave: Korvai Handloom',
                    'Occasion: Bridal & Wedding',
                    'Border: Pure Gold Zari Border',
                    'Blouse: Unstitched Blouse Piece (0.8m)',
                    'Zari: Pure Silver Tested Zari',
                    'Price: 1450',
                    'Color: Rani Pink',
                    'Size: Free Size (6.3m)',
                    'Description: Handwoven pure mulberry silk test saree from supplier.',
                ].join('\n')
            );
            await page.click('#aiImporterModal button:has-text("Fill what the text says")');
            await expect(aiModal).toBeHidden();

            await expect(page.locator('#pFormName')).toHaveValue(`QA Paste Silk Saree ${RUN_ID}`);
            await expect(page.locator('#pFormSku')).toHaveValue(`QA-PASTE-${RUN_ID.toUpperCase()}`);
            await expect(page.locator('#pFormFabric')).toHaveValue('Pure Mulberry Silk');
            await expect(page.locator('#pFormWeave')).toHaveValue('Korvai Handloom');
            await expect(page.locator('#pFormOccasion')).toHaveValue('Bridal & Wedding');
            await expect(page.locator('#pFormBlouse')).toHaveValue('Unstitched Blouse Piece (0.8m)');
            await expect(page.locator('#pFormPallu')).toHaveValue('Pure Gold Zari Border');
            await expect(page.locator('#pFormZari')).toHaveValue('Pure Silver Tested Zari');
            await expect(page.locator('#pFormRetail')).toHaveValue('1450');

            // 4. Verify preset datalists exist
            expect(await page.locator('#dtOccasionPresets option').count()).toBeGreaterThanOrEqual(4);
            expect(await page.locator('#dtFabricPresets option').count()).toBeGreaterThanOrEqual(4);
            expect(await page.locator('#dtWeavePresets option').count()).toBeGreaterThanOrEqual(4);
            expect(await page.locator('#dtBadgePresets option').count()).toBeGreaterThanOrEqual(4);

            // 5. Category Refresh & Quick-Add Category Modal
            await page.click('#btnReloadCats');
            await page.waitForTimeout(500);
            createdCatName = `QA Test Cat ${RUN_ID}`;
            await page.click('button:has-text("Add Category")');
            const catModal = page.locator('#dtQuickAddCatModal');
            await expect(catModal).toBeVisible();
            await page.fill('#dtQuickCatName', createdCatName);
            await expect(page.locator('#dtQuickCatSlug')).not.toHaveValue('');

            const [catCreateRes] = await Promise.all([
                page.waitForResponse(
                    (r) => r.url().includes('/api/categories.php') && r.request().method() === 'POST',
                    {
                        timeout: 45000,
                    }
                ),
                page.click('#btnSaveQuickCategory'),
            ]);
            expect(catCreateRes.status()).toBeLessThan(400);
            const catJson = await catCreateRes.json();
            expect(catJson.success).toBe(true);
            if (catJson.id) CREATED_CATEGORY_IDS.push(Number(catJson.id));
            await expect(catModal).toBeHidden();
            await expect(page.locator('#pFormCat')).toHaveValue(createdCatName);

            // 6. Subcategory Quick-Add Modal, dependent filtering & Refresh
            createdSubCatName = `QA Test SubCat ${RUN_ID}`;
            await page.click('button:has-text("Add Subcategory")');
            const subModal = page.locator('#dtQuickAddSubCatModal');
            await expect(subModal).toBeVisible();
            await expect(page.locator('#dtQuickSubCatParent')).toHaveValue(createdCatName);
            await page.fill('#dtQuickSubCatName', createdSubCatName);

            const [subCreateRes] = await Promise.all([
                page.waitForResponse(
                    (r) => r.url().includes('/api/categories.php') && r.request().method() === 'POST',
                    {
                        timeout: 45000,
                    }
                ),
                page.click('#btnSaveQuickSubCategory'),
            ]);
            expect(subCreateRes.status()).toBeLessThan(400);
            const subJson = await subCreateRes.json();
            expect(subJson.success).toBe(true);
            if (subJson.id) CREATED_SUBCATEGORY_IDS.push(Number(subJson.id));
            await expect(subModal).toBeHidden();
            await expect(page.locator('#pFormSubCat')).toHaveValue(createdSubCatName);

            await page.click('#btnReloadSubCats');
            await page.waitForTimeout(500);
            await expect(page.locator('#pFormSubCat')).toHaveValue(createdSubCatName);

            // 7. Media Gallery Upload + Video URL Embed
            const [mainUpRes] = await Promise.all([
                page.waitForResponse((r) => r.url().includes('/api/upload.php') && r.request().method() === 'POST', {
                    timeout: 45000,
                }),
                page.setInputFiles('#mainPhotoFileInput', {
                    name: `qa-main-${RUN_ID}.png`,
                    mimeType: 'image/png',
                    buffer: TINY_PNG_BUFFER,
                }),
            ]);
            expect([200, 201]).toContain(mainUpRes.status());
            const mainUpJson = await mainUpRes.json();
            expect(mainUpJson.success).toBe(true);
            expect(mainUpJson.url).toBeTruthy();
            await expect(page.locator('#mainPhotoPreviewWrap')).toBeVisible();

            const [galUpRes] = await Promise.all([
                page.waitForResponse((r) => r.url().includes('/api/upload.php') && r.request().method() === 'POST', {
                    timeout: 45000,
                }),
                page.setInputFiles('#dtGalleryFileInput', {
                    name: `qa-gal-${RUN_ID}.png`,
                    mimeType: 'image/png',
                    buffer: TINY_PNG_BUFFER,
                }),
            ]);
            expect([200, 201]).toContain(galUpRes.status());
            await expect(page.locator('#dtGalleryPreviewGrid .dt-gallery-card')).toHaveCount(1);

            await page.click('#vTabUrlBtn');
            await page.fill('#dtVideoUrlInput', 'https://www.youtube.com/shorts/dQw4w9WgXcQ');
            await page.click('#videoUrlTabPane button:has-text("Add Link")');
            await expect(page.locator('#dtVideoItemsContainer .dt-video-item-card')).toHaveCount(1);

            // 8. Variants: add 2 colours & 2 sizes -> 4 rows, edit SKU/stock
            await page.fill('#varColorName', 'Rani Pink');
            await page.click('#dtAddColorBtn');
            await page.fill('#varColorName', 'Royal Blue');
            await page.click('#dtAddColorBtn');
            await page.fill('#varSizeName', 'Free Size (6.3m)');
            await page.click('#dtAddSizeBtn');
            await page.fill('#varSizeName', 'M (38)');
            await page.click('#dtAddSizeBtn');

            const vRows = page.locator('#dtVariantRows tr[data-vrow]');
            await expect(vRows).toHaveCount(4);
            await vRows.first().locator('[data-vfield="sku"]').fill(`QA-V1-${RUN_ID}`);
            await vRows.first().locator('[data-vfield="stock"]').fill('12');

            // 9. SEO Slug & Google Preview
            await page.click('button:has-text("Build slug from title")');
            await expect(page.locator('#pFormSlug')).toHaveValue(`qa-paste-silk-saree-${RUN_ID}`);
            await expect(page.locator('#dtGoogleUrlPreview')).toContainText(`qa-paste-silk-saree-${RUN_ID}`);
            await expect(page.locator('#dtGoogleTitlePreview')).toContainText(`QA Paste Silk Saree ${RUN_ID}`);

            // 10. Stock & Highlights
            await page.selectOption('#pFormStockStatus', 'in_stock');
            await page.fill('#pFormStock', '40');
            await page.fill('#pFormBadge', 'Limited Edition');
            await page.check('#pFormFeatured');
            await page.check('#pFormBestseller');

            monitor.assertClean('add.php full option menus');
        } finally {
            monitor.detach();
        }
    });

    test('2. Save Draft persists in Admin and stays hidden on public Storefront & API', async ({ page, browser }) => {
        test.setTimeout(120000);
        const monitor = trackErrorListeners(page);
        try {
            await loginAsAdmin(page);
            await page.goto('/admin/products/add.php', { waitUntil: 'networkidle' });

            const draftTitle = `QA Draft Saree ${RUN_ID}`;
            const draftSku = `QA-DRAFT-${RUN_ID.toUpperCase()}`;
            await page.fill('#pFormName', draftTitle);
            await page.fill('#pFormSku', draftSku);
            await page.selectOption('#pFormCat', createdCatName);
            await page.fill('#pFormRetail', '750');
            await page.fill('#pFormStock', '15');

            const draftBtn = page
                .locator('[data-dt-save]')
                .filter({ hasText: /Save Draft/i })
                .first();
            const [saveRes] = await Promise.all([
                page.waitForResponse((r) => r.url().includes('/api/products.php') && r.request().method() === 'POST', {
                    timeout: 45000,
                }),
                draftBtn.click(),
            ]);
            expect(saveRes.status()).toBeLessThan(400);
            const saveJson = await saveRes.json();
            expect(saveJson.success).toBe(true);

            const draftId = Number(saveJson.id || saveJson.product_id || 0);
            expect(draftId).toBeGreaterThan(0);
            CREATED_PRODUCT_IDS.push(draftId);
            draftProduct = { id: draftId, title: draftTitle, sku: draftSku };

            await page.waitForURL((u) => u.pathname.includes('edit.php'), {
                waitUntil: 'domcontentloaded',
                timeout: 30000,
            });
            await page.reload({ waitUntil: 'networkidle' });
            await expect(page.locator('#pFormName')).toHaveValue(draftTitle);
            await expect(page.locator('#pFormStockStatus')).toHaveValue('draft');

            monitor.assertClean('Save Draft admin flow');
        } finally {
            monitor.detach();
        }

        // Verify public storefront & API hide the draft
        const guestCtx = await browser.newContext({ baseURL: BASE_URL });
        const guestPage = await guestCtx.newPage();
        try {
            const listRes = await guestPage.request.get('/api/products.php');
            expect(listRes.status()).toBe(200);
            const listJson = await listRes.json();
            const allPublic = listJson.products || listJson.data || [];
            expect(allPublic.some((p) => Number(p.id) === draftProduct.id)).toBe(false);

            const singleRes = await guestPage.request.get(`/api/products.php?id=${draftProduct.id}`);
            expect([403, 404]).toContain(singleRes.status());

            await guestPage.goto('/shop.php', { waitUntil: 'networkidle' });
            await expect(guestPage.locator('body')).not.toContainText(draftProduct.title);
        } finally {
            await guestCtx.close();
        }
    });

    test('3. Save & Publish (Single Piece) persists, syncs immediately to Storefront, and enforces 5-Role pricing', async ({
        page,
        browser,
    }) => {
        test.setTimeout(180000);
        const monitor = trackErrorListeners(page);
        const title = `QA Single Piece Saree ${RUN_ID}`;
        const sku = `QA-SP-${RUN_ID.toUpperCase()}`;
        const slug = `qa-single-piece-saree-${RUN_ID}`;

        try {
            await loginAsAdmin(page);

            // Seed temporary role accounts for 5-role verification (cleaned up in afterAll)
            for (const r of ['customer', 'reseller', 'retailer', 'wholesale']) {
                roleAccounts[r] = await createTempRoleAccount(page, r);
            }

            await page.goto('/admin/products/add.php', { waitUntil: 'networkidle' });
            await page.click('#dtCardSinglePiece');
            await page.fill('#pFormName', title);
            await page.fill('#pFormSku', sku);
            await page.selectOption('#pFormCat', createdCatName);
            await page.selectOption('#pFormSubCat', createdSubCatName);
            await page.fill('#pFormOccasion', 'Festive');
            await page.fill('#pFormFabric', 'Katan Silk');
            await page.fill('#pFormWeave', 'Handloom Brocade');
            await page.fill('#pFormDesc', `Automated QA Single Piece silk saree ${RUN_ID}.`);

            // Upload main cover image
            await Promise.all([
                page.waitForResponse((r) => r.url().includes('/api/upload.php') && r.request().method() === 'POST', {
                    timeout: 45000,
                }),
                page.setInputFiles('#mainPhotoFileInput', {
                    name: `qa-sp-${RUN_ID}.png`,
                    mimeType: 'image/png',
                    buffer: TINY_PNG_BUFFER,
                }),
            ]);

            // Multi-tier single piece pricing
            await page.fill('#pFormCustomerPrice', '1200');
            await page.fill('#pFormCustomerSalePrice', '1050');
            await page.fill('#pFormRetail', '800');
            await page.fill('#pFormRetailerSalePrice', '720');
            await page.fill('#pFormSalePrice', '50');

            // Variants (2 colors x 1 size)
            await page.fill('#varColorName', 'Crimson Red');
            await page.click('#dtAddColorBtn');
            await page.fill('#varColorName', 'Emerald Green');
            await page.click('#dtAddColorBtn');
            await page.fill('#varSizeName', 'Free Size (6.3m)');
            await page.click('#dtAddSizeBtn');
            const vRows = page.locator('#dtVariantRows tr[data-vrow]');
            await expect(vRows).toHaveCount(2);
            await vRows.nth(0).locator('[data-vfield="stock"]').fill('10');
            await vRows.nth(1).locator('[data-vfield="stock"]').fill('15');

            await page.fill('#pFormSlug', slug);
            await page.selectOption('#pFormStockStatus', 'in_stock');
            await page.fill('#pFormStock', '25');
            await page.fill('#pFormBadge', 'New Arrival');
            await page.check('#pFormFeatured');
            await page.check('#pFormBestseller');

            const publishBtn = page
                .locator('[data-dt-save]')
                .filter({ hasText: /Save & Publish/i })
                .first();
            const [pubRes] = await Promise.all([
                page.waitForResponse((r) => r.url().includes('/api/products.php') && r.request().method() === 'POST', {
                    timeout: 45000,
                }),
                publishBtn.click(),
            ]);
            expect(pubRes.status()).toBeLessThan(400);
            const pubJson = await pubRes.json();
            expect(pubJson.success).toBe(true);

            const pid = Number(pubJson.id || pubJson.product_id || 0);
            expect(pid).toBeGreaterThan(0);
            CREATED_PRODUCT_IDS.push(pid);
            singlePieceProduct = { id: pid, title, sku, slug };

            // Reload edit.php and verify full persistence
            await page.waitForURL((u) => u.pathname.includes('edit.php'), {
                waitUntil: 'domcontentloaded',
                timeout: 30000,
            });
            await page.reload({ waitUntil: 'networkidle' });
            await expect(page.locator('#pFormName')).toHaveValue(title);
            await expect(page.locator('#pFormSku')).toHaveValue(sku);
            await expect(page.locator('#pFormCat')).toHaveValue(createdCatName);
            await expect(page.locator('#pFormSubCat')).toHaveValue(createdSubCatName);
            await expect(page.locator('#pFormCustomerPrice')).toHaveValue('1200');
            await expect(page.locator('#pFormCustomerSalePrice')).toHaveValue('1050');
            await expect(page.locator('#pFormRetail')).toHaveValue('800');
            await expect(page.locator('#pFormRetailerSalePrice')).toHaveValue('720');
            await expect(page.locator('#pFormSalePrice')).toHaveValue('50');
            await expect(page.locator('#pFormSlug')).toHaveValue(slug);
            await expect(page.locator('#pFormFeatured')).toBeChecked();
            await expect(page.locator('#pFormBestseller')).toBeChecked();
            await expect(page.locator('#dtVariantRows tr[data-vrow]')).toHaveCount(2);

            monitor.assertClean('Save & Publish Single Piece admin flow');
        } finally {
            monitor.detach();
        }

        // Verify immediate storefront sync & 5-role pricing across isolated contexts
        const roleChecks = [
            { role: 'guest', creds: null, expectedPrice: 1050, hideTrade: true },
            { role: 'customer', creds: roleAccounts.customer, expectedPrice: 1050, hideTrade: true },
            { role: 'reseller', creds: roleAccounts.reseller, expectedPrice: 720, hideTrade: false },
            { role: 'retailer', creds: roleAccounts.retailer, expectedPrice: 720, hideTrade: false },
            { role: 'wholesale', creds: roleAccounts.wholesale, expectedPrice: 720, hideTrade: false },
        ];

        for (const check of roleChecks) {
            const { context, page: rPage } = await loginRoleContext(browser, check.creds);
            const rMon = trackErrorListeners(rPage, check.role === 'wholesale' ? { allowedApiStatuses: [400] } : {});
            try {
                // API check
                const apiRes = await rPage.request.get(`/api/products.php?id=${singlePieceProduct.id}`);
                expect(apiRes.status(), `${check.role} single_piece API status`).toBe(200);
                const apiJson = await apiRes.json();
                const p = apiJson.product || apiJson.data || apiJson;
                const effPrice = Number(p.effective_price ?? p.price ?? 0);
                expect(effPrice, `${check.role} effective_price`).toBe(check.expectedPrice);
                if (check.hideTrade) {
                    expect(p.wholesale_price == null || p.wholesale_price === 0).toBe(true);
                }

                // Wholesale MCQ enforcement check (2 colors x 1 size = wholesaler_mcq: 2)
                if (check.role === 'wholesale') {
                    const underMcqRes = await rPage.request.post('/api/cart.php', {
                        data: {
                            action: 'recalculate',
                            items: [{ product_id: singlePieceProduct.id, qty: 1, lot_type: 'single' }],
                        },
                    });
                    expect(underMcqRes.status(), 'wholesale single_piece qty=1 below MCQ returns 400').toBe(400);

                    const nonMultipleRes = await rPage.request.post('/api/cart.php', {
                        data: {
                            action: 'recalculate',
                            items: [{ product_id: singlePieceProduct.id, qty: 3, lot_type: 'single' }],
                        },
                    });
                    expect(nonMultipleRes.status(), 'wholesale single_piece qty=3 non-multiple returns 400').toBe(400);

                    const validMcqRes = await rPage.request.post('/api/cart.php', {
                        data: {
                            action: 'recalculate',
                            items: [{ product_id: singlePieceProduct.id, qty: 2, lot_type: 'single' }],
                        },
                    });
                    expect(validMcqRes.status(), 'wholesale single_piece qty=2 exact MCQ returns 200').toBe(200);
                    const validMcqJson = await validMcqRes.json();
                    expect(validMcqJson.success).toBe(true);
                    expect(Number(validMcqJson.subtotal)).toBe(1440);
                }

                // Storefront Shop & PDP check (Guest & Wholesale full DOM check, all roles PDP check)
                await rPage.goto(`/product.php?id=${singlePieceProduct.id}`, { waitUntil: 'networkidle' });
                await expect(rPage.locator('h1.pdp-title, .pdp-title, h1').first()).toContainText(title);
                await expect(rPage.locator('.pdp-price-val, .pdp-price, .price').first()).toContainText(
                    check.expectedPrice.toLocaleString('en-IN')
                );
                await assertUiAndTypographyCompliance(rPage, `PDP ${check.role}`);

                if (check.role === 'guest' || check.role === 'wholesale') {
                    await rPage.goto('/shop.php', { waitUntil: 'networkidle' });
                    await expect(rPage.locator('body')).toContainText(title);
                    await rPage.goto('/index.php', { waitUntil: 'networkidle' });
                    await expect(rPage.locator('body')).toContainText(title);
                }
                rMon.assertClean(`Single Piece ${check.role}`);
            } finally {
                rMon.detach();
                await context.close();
            }
        }

        // Edit-persistence check on edit.php: clearing #pFormRetailerSalePrice persists null/0 in D1 after reload
        const editMonitor = trackErrorListeners(page);
        try {
            await expect(page.locator('#pFormRetailerSalePrice')).toHaveValue('720');
            await page.fill('#pFormRetailerSalePrice', '');
            const updateBtn = page.locator('[data-dt-save="publish"]').first();
            const [updRes] = await Promise.all([
                page.waitForResponse((r) => r.url().includes('/api/products.php') && r.request().method() === 'POST', {
                    timeout: 45000,
                }),
                updateBtn.click(),
            ]);
            expect(updRes.status()).toBeLessThan(400);
            const updJson = await updRes.json();
            expect(updJson.success).toBe(true);

            await page.reload({ waitUntil: 'networkidle' });
            await expect(page.locator('#pFormRetailerSalePrice')).toHaveValue('');

            const clearedApiRes = await page.request.get(`/api/products.php?id=${singlePieceProduct.id}`);
            expect(clearedApiRes.status()).toBe(200);
            const clearedApiJson = await clearedApiRes.json();
            const clearedProd = clearedApiJson.product || clearedApiJson.data || clearedApiJson;
            expect(Number(clearedProd.retailer_sale_price || 0)).toBe(0);

            editMonitor.assertClean('edit.php clear sale price persistence');
        } finally {
            editMonitor.detach();
        }
    });

    test('4. Save & Publish (Full Set) enforces B2B Trade-Only visibility, pricing & MCQ across all 5 roles', async ({
        page,
        browser,
    }) => {
        test.setTimeout(180000);
        const monitor = trackErrorListeners(page);
        const title = `QA Full Set Catalog ${RUN_ID}`;
        const sku = `QA-FS-${RUN_ID.toUpperCase()}`;

        try {
            await loginAsAdmin(page);
            await page.goto('/admin/products/add.php', { waitUntil: 'networkidle' });

            await page.click('#dtCardFullSet');
            await expect(page.locator('#pGroupFullSetMatrix')).toBeVisible();

            await page.fill('#pFormName', title);
            await page.fill('#pFormSku', sku);
            await page.selectOption('#pFormCat', createdCatName);
            await page.fill('#pFormFullSetRetailerPrice', '600');
            await page.fill('#pFormFullSetRetailerSalePrice', '550');

            // 2 colours x 2 sizes = 4 pieces per full set
            await page.fill('#varColorName', 'Crimson Red');
            await page.click('#dtAddColorBtn');
            await page.fill('#varColorName', 'Navy Blue');
            await page.click('#dtAddColorBtn');
            await page.fill('#varSizeName', 'M (38)');
            await page.click('#dtAddSizeBtn');
            await page.fill('#varSizeName', 'L (40)');
            await page.click('#dtAddSizeBtn');
            await expect(page.locator('#dtVariantRows tr[data-vrow]')).toHaveCount(4);
            const stockInputs = page.locator('#dtVariantRows tr[data-vrow] [data-vfield="stock"]');
            for (let i = 0; i < 4; i++) {
                await stockInputs.nth(i).fill('10');
            }

            await page.selectOption('#pFormStockStatus', 'in_stock');
            await page.fill('#pFormStock', '40');

            const publishBtn = page
                .locator('[data-dt-save]')
                .filter({ hasText: /Save & Publish/i })
                .first();
            const [pubRes] = await Promise.all([
                page.waitForResponse((r) => r.url().includes('/api/products.php') && r.request().method() === 'POST', {
                    timeout: 45000,
                }),
                publishBtn.click(),
            ]);
            expect(pubRes.status()).toBeLessThan(400);
            const pubJson = await pubRes.json();
            expect(pubJson.success).toBe(true);

            const fsId = Number(pubJson.id || pubJson.product_id || 0);
            expect(fsId).toBeGreaterThan(0);
            CREATED_PRODUCT_IDS.push(fsId);
            fullSetProduct = { id: fsId, title, sku };

            // Reload edit.php and verify Admin sees Full Set without 403
            await page.waitForURL((u) => u.pathname.includes('edit.php'), {
                waitUntil: 'domcontentloaded',
                timeout: 30000,
            });
            await page.reload({ waitUntil: 'networkidle' });
            await expect(page.locator('#pFormSellingTypeFull')).toBeChecked();
            await expect(page.locator('#pFormFullSetRetailerPrice')).toHaveValue('600');
            await expect(page.locator('#pFormFullSetRetailerSalePrice')).toHaveValue('550');
            await expect(page.locator('#dtVariantRows tr[data-vrow]')).toHaveCount(4);

            const adminApiRes = await page.request.get(`/api/products.php?id=${fsId}`);
            expect(adminApiRes.status(), 'Admin GET full_set product must never 403').toBe(200);

            monitor.assertClean('Save & Publish Full Set admin flow');
        } finally {
            monitor.detach();
        }

        // Blocked roles: Guest, Customer, Reseller
        const blockedRoles = [
            { role: 'guest', creds: null },
            { role: 'customer', creds: roleAccounts.customer },
            { role: 'reseller', creds: roleAccounts.reseller },
        ];
        for (const b of blockedRoles) {
            const { context, page: bPage } = await loginRoleContext(browser, b.creds);
            const bMon = trackErrorListeners(bPage, { allowedApiStatuses: [403] });
            try {
                const listRes = await reqGetRetry(bPage.request, '/api/products.php');
                expect(listRes.status()).toBe(200);
                const listJson = await listRes.json();
                const items = listJson.products || listJson.data || [];
                expect(
                    items.some((p) => Number(p.id) === fullSetProduct.id),
                    `${b.role} list hides full_set`
                ).toBe(false);

                const singleRes = await reqGetRetry(bPage.request, `/api/products.php?id=${fullSetProduct.id}`);
                expect(singleRes.status(), `${b.role} single GET full_set returns 403`).toBe(403);

                const cartRes = await bPage.request.post('/api/cart.php', {
                    data: {
                        action: 'recalculate',
                        items: [{ product_id: fullSetProduct.id, qty: 4 }],
                    },
                });
                expect(cartRes.status(), `${b.role} cart full_set blocked with 403`).toBe(403);

                await bPage.goto(`/product.php?id=${fullSetProduct.id}`, { waitUntil: 'domcontentloaded' });
                const bodyText = await bPage.locator('body').innerText();
                const isBlockedView =
                    bPage.url().includes('restricted=full_set') ||
                    /B2B|Wholesale|Trade|Restricted|Partner Sign In/i.test(bodyText);
                expect(isBlockedView, `${b.role} PDP shows B2B gate or redirect`).toBe(true);

                bMon.assertClean(`Full Set blocked ${b.role}`);
            } finally {
                bMon.detach();
                await context.close();
            }
        }

        // Authorized trade roles: Retailer & Wholesale
        const tradeRoles = [
            { role: 'retailer', creds: roleAccounts.retailer, portal: '/retailer.php' },
            { role: 'wholesale', creds: roleAccounts.wholesale, portal: '/wholesale.php' },
        ];
        for (const t of tradeRoles) {
            const { context, page: tPage } = await loginRoleContext(browser, t.creds);
            const tMon = trackErrorListeners(tPage, { allowedApiStatuses: [400] });
            try {
                const listRes = await reqGetRetry(tPage.request, '/api/products.php');
                expect(listRes.status()).toBe(200);
                const listJson = await listRes.json();
                const items = listJson.products || listJson.data || [];
                expect(
                    items.some((p) => Number(p.id) === fullSetProduct.id),
                    `${t.role} list includes full_set`
                ).toBe(true);

                const singleRes = await reqGetRetry(tPage.request, `/api/products.php?id=${fullSetProduct.id}`);
                expect(singleRes.status(), `${t.role} single GET full_set returns 200`).toBe(200);
                const singleJson = await singleRes.json();
                const prod = singleJson.product || singleJson.data || singleJson;
                expect(Number(prod.effective_price ?? prod.price)).toBe(550);

                // Verify unified Full Set cart contract: qty=1 represents 1 Full Set (4 pieces at ₹550/pc = ₹2,200), qty=999 exceeds stock (400)
                const validSetRes = await tPage.request.post('/api/cart.php', {
                    data: {
                        action: 'recalculate',
                        items: [{ product_id: fullSetProduct.id, qty: 1, lot_type: 'full_set' }],
                    },
                });
                expect(validSetRes.status(), `${t.role} full_set qty=1 returns 200`).toBe(200);
                const validSetJson = await validSetRes.json();
                expect(validSetJson.success).toBe(true);
                expect(Number(validSetJson.subtotal)).toBe(2200);

                const overStockRes = await tPage.request.post('/api/cart.php', {
                    data: {
                        action: 'recalculate',
                        items: [{ product_id: fullSetProduct.id, qty: 999, lot_type: 'full_set' }],
                    },
                });
                expect(overStockRes.status(), `${t.role} full_set qty=999 exceeding stock returns 400`).toBe(400);

                await tPage.goto(`/product.php?id=${fullSetProduct.id}`, { waitUntil: 'networkidle' });
                await expect(tPage.locator('h1.pdp-title, .pdp-title, h1').first()).toContainText(title);
                await expect(tPage.locator('.pdp-price-val, .pdp-price, .price').first()).toContainText('550');

                await tPage.goto(t.portal, { waitUntil: 'domcontentloaded' });
                expect(tPage.url()).toContain(t.portal);
                tMon.assertClean(`Full Set authorized ${t.role}`);
            } finally {
                tMon.detach();
                await context.close();
            }
        }
    });

    test('5. Responsive & Mobile UI verification across Desktop (1440), Tablet (768) & Mobile (375 / 390)', async ({
        page,
    }) => {
        test.setTimeout(180000);
        const viewports = [
            { name: 'Desktop 1440', width: 1440, height: 900, mobile: false },
            { name: 'Tablet 768', width: 768, height: 1024, mobile: true },
            { name: 'Mobile 390', width: 390, height: 844, mobile: true },
            { name: 'Mobile 375', width: 375, height: 812, mobile: true },
        ];

        const monitor = trackErrorListeners(page);
        try {
            await loginAsAdmin(page);

            for (const vp of viewports) {
                await page.setViewportSize({ width: vp.width, height: vp.height });
                await page.goto('/admin/products/add.php', { waitUntil: 'networkidle' });

                // Add variant rows so matrix table responsiveness is tested under real content
                await page.fill('#varColorName', 'Rani Pink');
                await page.click('#dtAddColorBtn');
                await page.fill('#varSizeName', 'Free Size (6.3m)');
                await page.click('#dtAddSizeBtn');

                await assertUiAndTypographyCompliance(page, `add.php ${vp.name}`);

                // Check pricing input readability & modals fitting inside viewport
                const retailBox = await page.locator('#pFormRetail').boundingBox();
                expect(retailBox && retailBox.width, `${vp.name} #pFormRetail width`).toBeGreaterThanOrEqual(120);

                // Check Paste & Fill modal fits inside viewport
                await page.click('#btnAiMagicGenerate');
                const aiDialog = page.locator('#aiImporterModal > div').first();
                await expect(aiDialog).toBeVisible();
                const aiBox = await aiDialog.boundingBox();
                expect(aiBox && aiBox.width, `${vp.name} aiImporterModal width`).toBeLessThanOrEqual(vp.width + 1);
                expect(aiBox && aiBox.height, `${vp.name} aiImporterModal height`).toBeLessThanOrEqual(vp.height + 1);
                await page.click('#aiImporterModal .dt-modal-close-btn');

                // Check Quick-Add Category modal fits inside viewport
                await page.click('button:has-text("Add Category")');
                const catDialog = page.locator('#dtQuickAddCatModal > div').first();
                await expect(catDialog).toBeVisible();
                const catBox = await catDialog.boundingBox();
                expect(catBox && catBox.width, `${vp.name} QuickAddCatModal width`).toBeLessThanOrEqual(vp.width + 1);
                await page.click('#dtQuickAddCatModal .dt-modal-close-btn');

                if (vp.mobile) {
                    // Check mobile dock & any sticky save bar do not overlap
                    const layoutCheck = await page.evaluate(() => {
                        const dock = document.getElementById('admMobileBottomDock');
                        const stickyBar = document.querySelector(
                            '.dt-mobile-sticky-save, .adm-mobile-save-bar, #dtMobileStickySave'
                        );
                        if (!dock || !stickyBar) return { hasOverlap: false };
                        const dRect = dock.getBoundingClientRect();
                        const sRect = stickyBar.getBoundingClientRect();
                        if (dRect.height === 0 || sRect.height === 0) return { hasOverlap: false };
                        const overlapY = Math.min(dRect.bottom, sRect.bottom) - Math.max(dRect.top, sRect.top);
                        return { hasOverlap: overlapY > 2, overlapY };
                    });
                    expect(layoutCheck.hasOverlap, `${vp.name} sticky save bar vs mobile dock overlap`).toBe(false);
                }
            }

            // Storefront PDP & Shop mobile viewport verification
            if (singlePieceProduct && singlePieceProduct.id) {
                for (const vp of viewports.filter((v) => v.mobile)) {
                    await page.setViewportSize({ width: vp.width, height: vp.height });
                    await page.goto(`/product.php?id=${singlePieceProduct.id}`, { waitUntil: 'networkidle' });
                    await assertUiAndTypographyCompliance(page, `PDP ${vp.name}`);

                    await page.goto('/shop.php', { waitUntil: 'networkidle' });
                    await assertUiAndTypographyCompliance(page, `Shop ${vp.name}`);
                }
            }

            monitor.assertClean('Responsive & Mobile UI checks');
        } finally {
            monitor.detach();
        }
    });
});

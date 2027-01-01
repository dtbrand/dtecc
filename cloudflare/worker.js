/**
 * DT Brand's & Jai Hanuman Tex — Cloudflare Workers Edge Storefront,
 * Real Enterprise Admin Panel (230+ pages), D1 SQL API Gateway, KV/R2 Cloud Storage & Email Service.
 */

import { buildAdminDashboardPayload, buildAdminSidebarCounts, invalidateAdminDashboardCache } from './lib/admin-data.js';
import { routeApiRequest } from './lib/api-handlers.js';
import { isDirectUpi, ownsPayment } from './lib/direct-upi.js';
import { renderThemeHeadInjection, runScheduledAudit } from './lib/phase2-handlers.js';
import { processQueuedNotifications } from './lib/routes/notifications.js';
import { queuePostDeliveryReviewInvites } from './lib/review-ai.js';
import { getStorageStatus, readCloudObject, readCloudObjectRange, sendTransactionalEmail } from './lib/storage.js';
import {
    ADMIN_COOKIE,
    LINK_UNLOCK_COOKIE,
    REF_COOKIE,
    SESSION_COOKIE,
    SID_COOKIE,
    applyBrandHtml,
    buildCookieHeader,
    buildLiveCatalogTaxonomy,
    checkRateLimit,
    clearRateLimit,
    computeB2bDashboardSummary,
    enrichB2bOrders,
    ensureB2bAndLinkSchema,
    ensurePersonalLinkForUser,
    ensureRuntimeSchema,
    escapeHtml,
    getBrandIdentity,
    getCatalogCacheVersion,
    getSessionContext,
    getSigningSecret,
    getTicketsForCustomer,
    getWalletForCustomer,
    jsonResponse,
    normalizePhone10,
    normalizeProduct,
    parseCookies,
    readRequestBody,
    resolveVariantPrice,
    signToken,
    verifyPassword,
    verifyToken,
} from './lib/utils.js';

const PAGE_ROUTES = {
    '/': 'index.html',
    '/index.php': 'index.html',
    '/index.html': 'index.html',
    '/shop': 'shop.html',
    '/shop.php': 'shop.html',
    '/wholesale': 'wholesale.html',
    '/wholesale.php': 'wholesale.html',
    '/reseller': 'reseller.html',
    '/reseller.php': 'reseller.html',
    '/retailer': 'retailer.html',
    '/retailer.php': 'retailer.html',
    '/cart': 'cart.html',
    '/cart.php': 'cart.html',
    '/checkout': 'checkout.html',
    '/checkout.php': 'checkout.html',
    '/wishlist': 'wishlist.html',
    '/wishlist.php': 'wishlist.html',
    '/account': 'account.html',
    '/account.php': 'account.html',
    '/track': 'track.html',
    '/track.php': 'track.html',
    '/about-us': 'about-us.html',
    '/about-us.php': 'about-us.html',
    '/contact': 'contact.html',
    '/contact.php': 'contact.html',
    '/privacy': 'privacy.html',
    '/privacy.php': 'privacy.html',
    '/shipping': 'shipping.html',
    '/shipping.php': 'shipping.html',
    '/terms': 'terms.html',
    '/terms.php': 'terms.html',
};

const ADMIN_REDIRECTS = {
    '/admin.php': '/admin/',
    '/admin': '/admin/',
    '/adminlogin.php': '/admin/login/',
    '/admin/notifications/whatsapp.php': '/admin/whatsapp/templates.php',
    '/admin/products/categories.php': '/admin/products/categories/',
    '/admin/products/attributes/add.php': '/admin/products/attributes/index.php?action=new_attribute',
    '/admin/products/attributes/edit.php': '/admin/products/attributes/index.php',
    '/admin/products/duplicate.php': '/admin/products/',
    '/admin/products/exports/history.php': '/admin/products/exports/index.php?tab=history',
    '/admin/products/imports/errors.php': '/admin/products/imports/index.php?tab=errors',
    '/admin/products/imports/history.php': '/admin/products/imports/index.php?tab=history',
    '/admin/products/imports/preview.php': '/admin/products/imports/index.php?tab=preview',
    '/admin/products/imports/upload.php': '/admin/products/imports/index.php?tab=upload',
    '/admin/products/media': '/admin/media/',
    '/admin/products/media/': '/admin/media/',
    '/admin/products/media/index.php': '/admin/media/',
    '/admin/products/media/gallery.php': '/admin/media/',
    '/admin/products/media/upload.php': '/admin/media/upload.php',
    // Catalogue menu consolidated into Products & Marketing (Wave 31; Navigation & Reorder kept)
    '/admin/catalogue': '/admin/products/',
    '/admin/catalogue/': '/admin/products/',
    '/admin/catalogue/index.php': '/admin/products/',
    '/admin/catalogue/hierarchy': '/admin/products/categories/',
    '/admin/catalogue/hierarchy.php': '/admin/products/categories/',
    '/admin/catalogue/categories': '/admin/products/categories/',
    '/admin/catalogue/categories/': '/admin/products/categories/',
    '/admin/catalogue/categories/index.php': '/admin/products/categories/',
    '/admin/catalogue/categories/add.php': '/admin/products/categories/add.php',
    '/admin/catalogue/categories/edit.php': '/admin/products/categories/edit.php',
    '/admin/catalogue/categories/view.php': '/admin/products/categories/',
    '/admin/catalogue/categories/bulk-actions.php': '/admin/products/categories/',
    '/admin/catalogue/subcategories': '/admin/products/subcategories/',
    '/admin/catalogue/subcategories/': '/admin/products/subcategories/',
    '/admin/catalogue/subcategories/index.php': '/admin/products/subcategories/',
    '/admin/catalogue/subcategories/add.php': '/admin/products/subcategories/add.php',
    '/admin/catalogue/subcategories/edit.php': '/admin/products/subcategories/edit.php',
    '/admin/catalogue/subcategories/view.php': '/admin/products/subcategories/',
    '/admin/catalogue/collections': '/admin/marketing/collections.php',
    '/admin/catalogue/collections/': '/admin/marketing/collections.php',
    '/admin/catalogue/collections.php': '/admin/marketing/collections.php',
    '/admin/catalogue/collections/index.php': '/admin/marketing/collections.php',
    '/admin/catalogue/collections/add.php': '/admin/marketing/collections.php',
    '/admin/catalogue/collections/edit.php': '/admin/marketing/collections.php',
    '/admin/catalogue/collections/view.php': '/admin/marketing/collections.php',
    '/admin/catalogue/featured': '/admin/products/featured/',
    '/admin/catalogue/featured.php': '/admin/products/featured/',
    '/admin/catalogue/banners': '/admin/marketing/banners.php',
    '/admin/catalogue/banners/': '/admin/marketing/banners.php',
    '/admin/catalogue/banners/index.php': '/admin/marketing/banners.php',
    '/admin/catalogue/banners/add.php': '/admin/marketing/banners.php',
    '/admin/catalogue/banners/edit.php': '/admin/marketing/banners.php',
    '/admin/catalogue/merchandising': '/admin/marketing/curation.php',
    '/admin/catalogue/merchandising.php': '/admin/marketing/curation.php',
    '/admin/catalogue/seo': '/admin/marketing/seo.php',
    '/admin/catalogue/seo/': '/admin/marketing/seo.php',
    '/admin/catalogue/seo/index.php': '/admin/marketing/seo.php',
    '/admin/catalogue/seo/category.php': '/admin/marketing/seo.php',
    '/admin/catalogue/seo/collections.php': '/admin/marketing/seo.php',
    '/admin/products/reviews/approved.php': '/admin/products/reviews/index.php?status=approved',
    '/admin/products/reviews/rejected.php': '/admin/products/reviews/index.php?status=rejected',
    '/admin/products/reviews/reported.php': '/admin/products/reviews/index.php?status=reported',
    '/admin/products/variants/add.php': '/admin/products/variants/index.php?action=new_variant',
    '/admin/products/variants/edit.php': '/admin/products/variants/index.php',
    '/admin/products/variants/view.php': '/admin/products/variants/index.php',
};

const ADMIN_STATIC_EXT_RE = /\.(css|js|png|jpg|jpeg|webp|svg|gif|woff2?|json)$/i;

function safeJsonInline(data) {
    return JSON.stringify(data).replace(/</g, '\\u003c');
}

function injectBeforeFirstTag(html, tag, snippet) {
    // Fast zero-allocation exact-case match first (templates use lowercase </head> / </body>)
    let idx = html.indexOf(tag);
    if (idx === -1) {
        const upperIdx = html.indexOf(tag.toUpperCase());
        if (upperIdx !== -1) {
            idx = upperIdx;
        } else {
            const re = new RegExp(tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
            const m = re.exec(html);
            idx = m ? m.index : -1;
        }
    }
    if (idx === -1) return `${snippet}\n${html}`;
    return html.slice(0, idx) + snippet + '\n' + html.slice(idx);
}

function injectBeforeLastTag(html, tag, snippet) {
    let idx = html.lastIndexOf(tag);
    if (idx === -1) {
        const upperIdx = html.lastIndexOf(tag.toUpperCase());
        if (upperIdx !== -1) {
            idx = upperIdx;
        } else {
            idx = html.toLowerCase().lastIndexOf(tag.toLowerCase());
        }
    }
    if (idx === -1) return `${html}\n${snippet}`;
    return html.slice(0, idx) + snippet + '\n' + html.slice(idx);
}

function rewriteOriginUrls(text, url) {
    const s = String(text || '');
    if (!s || (s.indexOf('yourdomain.com') === -1 && s.indexOf('YOURDOMAIN.COM') === -1 && !/yourdomain\.com/i.test(s))) {
        return s;
    }
    return s
        .replace(/https?:\/\/yourdomain\.com/gi, () => url.origin)
        .replace(/yourdomain\.com/gi, () => url.host);
}

function replaceSingleLineAssignment(html, marker, replacement) {
    let pos = html.indexOf(marker);
    if (pos === -1) return html;
    let out = '';
    let last = 0;
    while (pos !== -1) {
        const semi = html.indexOf(';', pos + marker.length);
        const nl = html.indexOf('\n', pos + marker.length);
        if (semi === -1 || (nl !== -1 && nl < semi)) {
            pos = html.indexOf(marker, pos + marker.length);
            continue;
        }
        out += html.slice(last, pos) + replacement;
        last = semi + 1;
        pos = html.indexOf(marker, last);
    }
    return last === 0 ? html : out + html.slice(last);
}

const _adminTplCache = new Map();
const ADMIN_TPL_CACHE_MAX = 12;

function getPreparedAdminHtml(cacheKey, rawHtml, url, brand) {
    if (_adminTplCache.has(cacheKey)) {
        return _adminTplCache.get(cacheKey);
    }
    const prepared = applyBrandHtml(rewriteOriginUrls(rawHtml, url), brand);
    if (_adminTplCache.size >= ADMIN_TPL_CACHE_MAX) {
        const oldestKey = _adminTplCache.keys().next().value;
        _adminTplCache.delete(oldestKey);
    }
    _adminTplCache.set(cacheKey, prepared);
    return prepared;
}

async function fetchAdminAssetHtml(url, env, candidates) {
    for (const rel of candidates) {
        const rawKey = `raw|${rel}`;
        if (_adminTplCache.has(rawKey)) {
            return { rel, raw: _adminTplCache.get(rawKey) };
        }
        const assetReq = new Request(new URL(`/_admin_pages/${rel}`, url.origin), {
            method: 'GET',
            headers: { accept: 'text/html' },
        });
        const res = await env.ASSETS.fetch(assetReq);
        if (res.ok) {
            const text = await res.text();
            if (_adminTplCache.size >= ADMIN_TPL_CACHE_MAX) {
                const oldestKey = _adminTplCache.keys().next().value;
                _adminTplCache.delete(oldestKey);
            }
            _adminTplCache.set(rawKey, text);
            return { rel, raw: text };
        }
    }
    return null;
}

function resolveAdminTemplateCandidates(path) {
    if (
        path === '/admin/' ||
        path === '/admin/index.php' ||
        path === '/admin/admin.php' ||
        path === '/admin/dashboard' ||
        path === '/admin/dashboard/' ||
        path === '/admin/dashboard/index.php'
    ) {
        return ['index.html'];
    }
    if (
        path === '/admin/login' ||
        path === '/admin/login/' ||
        path === '/admin/login.php' ||
        path === '/admin/login/index.php'
    ) {
        return ['login.html', 'login/index.html'];
    }

    const rel = path.replace(/^\/admin\//, '');
    if (!rel) return ['index.html'];
    if (rel.endsWith('/')) {
        return [`${rel}index.html`, `${rel.slice(0, -1)}.html`];
    }
    if (rel.endsWith('.php')) {
        return [rel.replace(/\.php$/i, '.html')];
    }
    if (rel.endsWith('.html')) {
        return [rel];
    }
    return [`${rel}/index.html`, `${rel}.html`];
}

async function handleAdminRoutes(request, url, env, session) {
    const path = url.pathname;

    // 1. Static CSS/JS/images under /admin/* — long-term immutable cache when versioned (?v=...)
    if (path.startsWith('/admin/') && ADMIN_STATIC_EXT_RE.test(path)) {
        const staticRes = await env.ASSETS.fetch(request);
        if (!staticRes.ok) return staticRes;
        const headers = new Headers(staticRes.headers);
        if (url.searchParams.has('v')) {
            headers.set('cache-control', 'public, max-age=31536000, immutable');
        } else {
            headers.set('cache-control', 'public, max-age=3600, stale-while-revalidate=86400');
        }
        return new Response(staticRes.body, {
            status: staticRes.status,
            statusText: staticRes.statusText,
            headers,
        });
    }

    // 2. Logout
    if (
        path === '/admin/logout.php' ||
        path === '/admin/logout/' ||
        ((path.startsWith('/admin/login') || path === '/adminlogin.php') && url.searchParams.get('action') === 'logout')
    ) {
        return new Response(null, {
            status: 302,
            headers: {
                location: new URL('/admin/login/?logged_out=1', url.origin).toString(),
                'set-cookie': buildCookieHeader(ADMIN_COOKIE, '', 0, true),
            },
        });
    }

    // 3. Direct redirects for PHP shim / helper routes
    if (Object.prototype.hasOwnProperty.call(ADMIN_REDIRECTS, path)) {
        const dest = ADMIN_REDIRECTS[path];
        if (!session.isAdmin && dest !== '/admin/login/') {
            return Response.redirect(new URL('/admin/login/', url.origin).toString(), 302);
        }
        return Response.redirect(new URL(dest, url.origin).toString(), 302);
    }

    // 4. Admin Login Portal (/admin/login/)
    const isLoginRoute =
        path === '/admin/login' ||
        path === '/admin/login/' ||
        path === '/admin/login.php' ||
        path === '/admin/login/index.php';

    if (isLoginRoute) {
        if (request.method === 'POST') {
            const body = await readRequestBody(request);
            const email = String(body.email || '')
                .trim()
                .toLowerCase();
            const password = String(body.password || '');
            const ip = request.headers.get('cf-connecting-ip') || 'unknown';
            const rl = await checkRateLimit(env, `admin_login:${ip}:${email}`, 10, 300);
            if (rl.limited) {
                return Response.redirect(
                    new URL(`/admin/login/?error=rate_limited&retry=${rl.retryAfter}`, url.origin).toString(),
                    302
                );
            }
            const userRow = await env.DB.prepare(
                "SELECT * FROM users WHERE LOWER(email) = ? AND status = 'active' LIMIT 1"
            )
                .bind(email)
                .first();
            if (userRow && (await verifyPassword(password, userRow.password_hash))) {
                await clearRateLimit(env, `admin_login:${ip}:${email}`);
                const secret = await getSigningSecret(env);
                const token = await signToken({ aid: Number(userRow.id), exp: Date.now() + 86400000 * 3 }, secret);
                return new Response(null, {
                    status: 302,
                    headers: {
                        location: new URL('/admin/', url.origin).toString(),
                        'set-cookie': buildCookieHeader(ADMIN_COOKIE, token, 86400 * 3, true),
                    },
                });
            }
            return Response.redirect(
                new URL(`/admin/login/?error=1&remaining=${rl.remaining}`, url.origin).toString(),
                302
            );
        }

        if (session.isAdmin) {
            return Response.redirect(new URL('/admin/', url.origin).toString(), 302);
        }

        const loginTpl = await fetchAdminAssetHtml(url, env, ['login.html', 'login/index.html']);
        if (!loginTpl) {
            return new Response('Admin login template not found.', { status: 404 });
        }
        const loginBrand = await getBrandIdentity(env);
        let html = getPreparedAdminHtml(`prep|${loginTpl.rel}|${url.host}|${loginBrand.name}`, loginTpl.raw, url, loginBrand);
        const cnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM users').first();
        const needsSetup = Number(cnt?.c || 0) === 0;
        const inject = `<script>window.DT_BRAND=${JSON.stringify(loginBrand).replace(/</g, '\\u003c')};window.DT_ADMIN_NEEDS_SETUP=${needsSetup ? 'true' : 'false'};</script><script src="/admin/assets/js/admin-edge-bridge.js?v=cf16"></script>`;
        html = injectBeforeLastTag(html, '</body>', inject);
        return new Response(html, {
            status: 200,
            headers: {
                'content-type': 'text/html; charset=utf-8',
                'cache-control': 'no-store',
                'x-frame-options': 'SAMEORIGIN',
                'x-content-type-options': 'nosniff',
                'referrer-policy': 'strict-origin-when-cross-origin',
                'strict-transport-security': 'max-age=31536000; includeSubDomains',
                'permissions-policy': 'camera=(), microphone=(), geolocation=()',
                'content-security-policy': "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'",
            },
        });
    }

    // 5. Auth Guard for all authenticated Real Admin Panel routes
    if (!session.isAdmin) {
        return Response.redirect(new URL('/admin/login/', url.origin).toString(), 302);
    }

    const reqT0 = Date.now();
    const candidates = resolveAdminTemplateCandidates(path);
    const tplEntry = await fetchAdminAssetHtml(url, env, candidates);
    if (!tplEntry) {
        return new Response(
            `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>Admin Page Not Found — DT Brand's</title></head><body style="font-family:Inter,sans-serif;text-align:center;padding:60px 20px;background:#FAF5E8;color:#111827;"><h1>Admin Route Not Found</h1><p>${escapeHtml(path)}</p><p><a href="/admin/" style="color:#8A681F;font-weight:700;">Return to Admin Dashboard</a></p></body></html>`,
            { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } }
        );
    }

    const isDashOverview =
        path === '/admin/' ||
        path === '/admin/index.php' ||
        path === '/admin/admin.php' ||
        path === '/admin/dashboard' ||
        path === '/admin/dashboard/' ||
        path === '/admin/dashboard/index.php';
    const rawCheck = tplEntry.raw;
    const needsFullDash =
        isDashOverview ||
        path.indexOf('/admin/orders/') === 0 ||
        path.indexOf('/admin/customers/segments') === 0 ||
        path.indexOf('/admin/customers/export') === 0 ||
        rawCheck.indexOf('window.DT_DASH =') !== -1 ||
        rawCheck.indexOf('window.SERVER_ORDERS') !== -1 ||
        rawCheck.indexOf('window.DT_SHIPPING_ORDERS') !== -1 ||
        rawCheck.indexOf('window.dbCustomersData') !== -1 ||
        rawCheck.indexOf('window.dtSegmentRows') !== -1 ||
        rawCheck.indexOf('const exportRows =') !== -1;

    const dataT0 = Date.now();
    const [secret, dash, adminBrand] = await Promise.all([
        getSigningSecret(env),
        needsFullDash
            ? buildAdminDashboardPayload(env, { fresh: url.searchParams.has('fresh') })
            : buildAdminSidebarCounts(env, { fresh: url.searchParams.has('fresh') }),
        getBrandIdentity(env),
    ]);
    const dataMs = Date.now() - dataT0;
    const htmlT0 = Date.now();
    // Cached per (template, host, brand) — avoids re-running rewriteOriginUrls & applyBrandHtml per request (0.00ms warm!)
    let html = getPreparedAdminHtml(`prep|${tplEntry.rel}|${url.host}|${adminBrand.name}`, rawCheck, url, adminBrand);
    const adminCsrf = await signToken(
        { sid: session.sid, aid: session.admin?.id || 0, exp: Date.now() + 86400000 },
        secret
    );

    const slimDash = {
        hasOrders: dash.hasOrders,
        sidebar_counts: dash.sidebar_counts,
        kpis: dash.kpis,
        services: dash.services,
    };
    const dashJson = safeJsonInline(needsFullDash ? dash : slimDash);
    const csrfJson = safeJsonInline(adminCsrf);

    html = replaceSingleLineAssignment(html, 'window.DT_ADMIN_CSRF_TOKEN =', `window.DT_ADMIN_CSRF_TOKEN = ${csrfJson};`);
    if (needsFullDash) {
        if (html.indexOf('window.DT_DASH') !== -1) {
            html = replaceSingleLineAssignment(html, 'window.DT_DASH =', `window.DT_DASH = ${dashJson};`);
        }
        if (html.indexOf('window.DT_GLOBAL_PRODS') !== -1) {
            const prodsJson = safeJsonInline(dash.products || []);
            html = replaceSingleLineAssignment(html, 'window.DT_GLOBAL_PRODS =', `window.DT_GLOBAL_PRODS = ${prodsJson};`);
        }
        if (html.indexOf('window.DT_GLOBAL_ORDERS') !== -1 || html.indexOf('window.SERVER_ORDERS') !== -1 || html.indexOf('window.DT_SHIPPING_ORDERS') !== -1) {
            const ordersJson = safeJsonInline(dash.orders || []);
            if (html.indexOf('window.DT_GLOBAL_ORDERS') !== -1) {
                html = replaceSingleLineAssignment(html, 'window.DT_GLOBAL_ORDERS =', `window.DT_GLOBAL_ORDERS = ${ordersJson};`);
            }
            if (html.indexOf('window.SERVER_ORDERS') !== -1) {
                html = replaceSingleLineAssignment(html, 'window.SERVER_ORDERS =', `window.SERVER_ORDERS = ${ordersJson};`);
            }
            if (html.indexOf('window.DT_SHIPPING_ORDERS') !== -1) {
                html = replaceSingleLineAssignment(html, 'window.DT_SHIPPING_ORDERS =', `window.DT_SHIPPING_ORDERS = ${ordersJson};`);
            }
        }
        if (html.indexOf('window.DT_ORDER_PRODUCTS') !== -1) {
            const prodsJson = safeJsonInline(dash.products || []);
            html = replaceSingleLineAssignment(html, 'window.DT_ORDER_PRODUCTS =', `window.DT_ORDER_PRODUCTS = ${prodsJson};`);
        }
        if (html.indexOf('window.DT_GLOBAL_PARTNERS') !== -1) {
            const partnersJson = safeJsonInline(dash.partners || []);
            html = replaceSingleLineAssignment(html, 'window.DT_GLOBAL_PARTNERS =', `window.DT_GLOBAL_PARTNERS = ${partnersJson};`);
        }
        if (html.indexOf('window.DT_AVAILABLE_CATEGORIES') !== -1) {
            const catsJson = safeJsonInline(dash.categories_list || []);
            html = replaceSingleLineAssignment(html, 'window.DT_AVAILABLE_CATEGORIES =', `window.DT_AVAILABLE_CATEGORIES = ${catsJson};`);
        }
        if (html.indexOf('window.dbCustomersData') !== -1) {
            const customersRawJson = safeJsonInline(dash.customers_raw || []);
            html = replaceSingleLineAssignment(html, 'window.dbCustomersData =', `window.dbCustomersData = ${customersRawJson};`);
        }
        if (html.indexOf('window.dtSegmentRows') !== -1 || html.indexOf('const exportRows =') !== -1) {
            const mappedRows = (dash.customers_raw || []).map((c) => {
                const orders = Number(c.total_orders ?? c.orders_count ?? 0);
                const spend = Number(c.lifetime_spend ?? 0);
                return {
                    id: Number(c.id),
                    name: String(c.name || ''),
                    phone: String(c.phone || ''),
                    email: String(c.email || ''),
                    city: String(c.city || ''),
                    state: String(c.state || ''),
                    type: String(c.type || 'retail'),
                    tier: String(c.tier || 'Standard'),
                    gstin: String(c.gstin || ''),
                    status: String(c.status || 'active'),
                    spend,
                    orders,
                    aov: orders > 0 ? Math.round(spend / orders) : '',
                    last_order: c.last_order_date || '',
                    joined: String(c.created_at || '').slice(0, 10),
                };
            });
            const customersRowsJson = safeJsonInline(mappedRows);
            html = replaceSingleLineAssignment(html, 'window.dtSegmentRows =', `window.dtSegmentRows = ${customersRowsJson};`);
            html = replaceSingleLineAssignment(html, 'const exportRows =', `const exportRows = ${customersRowsJson};`);
        }
    }

    const specRules = `<script type="speculationrules">{"prefetch":[{"source":"document","where":{"and":[{"href_matches":"/admin/*"},{"not":{"href_matches":"/admin/logout*"}},{"not":{"href_matches":"/admin/login*"}},{"not":{"href_matches":"*delete*"}},{"not":{"href_matches":"*remove*"}},{"not":{"href_matches":"*download*"}}]},"eagerness":"moderate"}]}</script>`;
    const bridgeHeadScript = `<meta name="csrf-token" content="${escapeHtml(adminCsrf)}" />
${specRules}
<style id="dtAntiFlickerStyle">
@view-transition { navigation: auto; }
html.dt-live-loading #dtBannerGrid,
html.dt-live-loading #dtSlidersTbody,
html.dt-live-loading .dt-sim-viewport,
html.dt-live-loading #dtMediaGrid,
html.dt-live-loading #dtMediaListBody { opacity: 0.25 !important; transition: opacity .14s ease; }
html.dt-live-loading .adm-main::after,
html.dt-nav-loading::after {
  content: '';
  position: fixed;
  top: 0; left: 0; right: 0; height: 2.5px;
  background: linear-gradient(90deg, transparent, #D4AF37, #F6DC84, #8A681F, transparent);
  background-size: 200% 100%;
  animation: dtLiveBar .95s linear infinite;
  z-index: 2147483000;
  pointer-events: none;
}
@keyframes dtLiveBar { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
.adm-nav-item:active, .adm-subnav-item:active, .adm-mob-nav-item:active, .dt-btn:active, .adm-btn-primary:active, .adm-btn-secondary:active {
  transform: scale(0.975);
  transition: transform .08s ease;
}
.dt-nav-pending {
  background: linear-gradient(90deg, rgba(212,175,55,0.18), rgba(212,175,55,0.06)) !important;
  color: #6F5218 !important;
  transition: background .12s ease, color .12s ease;
}
</style>
<script>
window.DT_ADMIN_USER=${safeJsonInline(session.admin)};window.DT_ADMIN_CSRF_TOKEN=${csrfJson};window.DT_CSRF_TOKEN=${csrfJson};window.DT_DASH=window.DT_DASH||${dashJson};
(function(){
  var p=location.pathname||"";
  var liveSwapRoutes=/^\\/admin\\/(marketing\\/(banners|sliders)|media)/i;
  if(liveSwapRoutes.test(p)){
    document.documentElement.classList.add("dt-live-loading");
    window.__dtLiveFailSafe=setTimeout(function(){document.documentElement.classList.remove("dt-live-loading");},800);
  }
  window.dtMarkLiveReady=function(){
    if(window.__dtLiveFailSafe){clearTimeout(window.__dtLiveFailSafe);window.__dtLiveFailSafe=null;}
    document.documentElement.classList.remove("dt-live-loading");
  };
  window.addEventListener("pageshow",function(ev){
    document.documentElement.classList.remove("dt-nav-loading");
    document.querySelectorAll(".dt-nav-pending").forEach(function(el){el.classList.remove("dt-nav-pending");});
    if(ev&&ev.persisted){
      if(typeof window.dtRefreshLiveDashboard==="function")window.dtRefreshLiveDashboard({quiet:true});
      if(window.DTAdminLiveHydrator&&typeof window.DTAdminLiveHydrator.refreshCurrent==="function")window.DTAdminLiveHydrator.refreshCurrent();
    }
  });
  window.__dtApiMemCache=window.__dtApiMemCache||new Map();
  window.__dtApiLastMut=0;
  var f=window.fetch;if(!f||f.__dtCsrfPatched)return;
  var w=function(u,o){
    var isReq=typeof Request!=="undefined"&&u instanceof Request;
    var s=typeof u==="string"?u:(u&&u.url)||"";
    var m=String((o&&o.method)||(isReq&&u.method)||"GET").toUpperCase();
    if(s.indexOf("/api/")!==-1){
      o=Object.assign({},o||{});
      if(m==="GET"&&!o.cache)o.cache="no-store";
      if(m!=="GET"&&m!=="HEAD"){
        window.__dtApiLastMut=Date.now();
        try{if(window.__dtApiMemCache)window.__dtApiMemCache.clear();}catch(_e){}
        var h=new Headers(o.headers||(isReq?u.headers:{}));
        var tk=window.DT_ADMIN_CSRF_TOKEN||window.DT_CSRF_TOKEN||(document.querySelector('meta[name="csrf-token"]')||{}).content||"";
        if(!h.has("X-CSRF-Token")&&tk)h.set("X-CSRF-Token",tk);
        o.headers=h;
      }
      if(!o.credentials)o.credentials="same-origin";
      return f.call(this,u,o);
    }
    return f.call(this,u,o);
  };
  w.__dtCsrfPatched=true;window.fetch=w;
})();
</script>`;
    const hasMetaCsrf = /<meta\s+name=["']csrf-token["'][^>]*>/i.test(html);
    if (hasMetaCsrf) {
        html = html.replace(
            /<meta\s+name=["']csrf-token["'][^>]*>/gi,
            () => `<meta name="csrf-token" content="${escapeHtml(adminCsrf)}" />`
        );
    }
    html = html.replace(
        /<meta\s+name=["']viewport["']\s+content=["']([^"']*)["'][^>]*>/i,
        (full, content) =>
            /viewport-fit\s*=/i.test(content)
                ? full
                : `<meta name="viewport" content="${content}, viewport-fit=cover" />`
    );
    const adminBrandScript = `<script>window.DT_BRAND=${JSON.stringify(adminBrand).replace(/</g, '\\u003c')};</script>`;
    const dedupedBridgeHead = hasMetaCsrf
        ? bridgeHeadScript.replace(/<meta\s+name=["']csrf-token["'][^>]*>\s*/i, '')
        : bridgeHeadScript;
    html = injectBeforeFirstTag(html, '</head>', `${adminBrandScript}\n${dedupedBridgeHead}`);
    const bridgeTag = `<script src="/admin/assets/js/admin-edge-bridge.js?v=cf16"></script>\n<script src="/admin/assets/js/admin-live-hydrator.js?v=cf47"></script>`;
    html = injectBeforeLastTag(html, '</body>', bridgeTag);

    const htmlMs = Date.now() - htmlT0;
    const totalMs = Date.now() - reqT0;
    if (totalMs > 250) {
        console.warn(
            JSON.stringify({
                event: 'slow_admin_render',
                path,
                mode: needsFullDash ? 'full' : 'slim',
                data_ms: dataMs,
                html_ms: htmlMs,
                total_ms: totalMs,
            })
        );
    }
    const adminHeaders = new Headers({
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store, no-cache, must-revalidate, private',
        pragma: 'no-cache',
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'SAMEORIGIN',
        'referrer-policy': 'strict-origin-when-cross-origin',
        'strict-transport-security': 'max-age=31536000; includeSubDomains',
        'permissions-policy': 'camera=(), microphone=(), geolocation=()',
        'content-security-policy': "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'",
        'x-dt-edge': 'cloudflare-workers-admin-d1',
        'x-dt-dash-mode': needsFullDash ? 'full' : 'slim',
        'server-timing': `data;dur=${dataMs}, html;dur=${htmlMs}, total;dur=${totalMs}`,
    });
    if (session.sidNew) {
        adminHeaders.append('set-cookie', buildCookieHeader(SID_COOKIE, session.sid, 86400 * 30, true));
    }
    return new Response(html, {
        status: 200,
        headers: adminHeaders,
    });
}

async function handlePersonalLinkRoute(request, url, env, code) {
    const cleanCode = String(code || '').trim();
    if (!cleanCode) {
        return Response.redirect(new URL('/shop.php', url.origin).toString(), 302);
    }
    await ensureB2bAndLinkSchema(env);
    const row = await env.DB.prepare('SELECT * FROM personal_links WHERE code = ? LIMIT 1').bind(cleanCode).first();

    const baseHead = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta name="robots" content="noindex,nofollow"><title>Private Access — DT Brand's</title><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet" media="print" onload="this.media='all'"><style>
    @property --dt-border-angle{syntax:"<angle>";inherits:false;initial-value:0deg}
    @keyframes dtBorderRotate{to{--dt-border-angle:360deg}}
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#FAF5E8;font-family:'Inter','Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased;color:#111827}
    .pl-card{width:100%;max-width:440px;background:#FFFFFF;border:1.5px solid #E5DEC9;border-radius:18px;padding:28px 24px;box-shadow:0 16px 40px rgba(24,21,18,0.12)}
    .pl-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:#FAF5E8;border:1px solid #D4AF37;color:#705114;font-size:0.72rem;font-weight:800;text-transform:uppercase;letter-spacing:0.04em}
    .pl-input{width:100%;height:44px;padding:0 14px;border:1.5px solid #E2DFD7;border-radius:10px;font-family:inherit;font-size:0.95rem;font-weight:700;letter-spacing:2px;box-sizing:border-box;color:#111827;background:#FAF8F4}
    .pl-input:focus{outline:none;border:2px solid transparent;background:linear-gradient(#FFF,#FFF) padding-box,conic-gradient(from var(--dt-border-angle),#D4AF37 0deg,#FFF 90deg,#B8860B 210deg,#D4AF37 360deg) border-box;animation:dtBorderRotate 2s linear infinite}
    .dt-btn-gold{width:100%;height:44px;display:inline-flex;align-items:center;justify-content:center;gap:8px;background:linear-gradient(135deg,#B8860B 0%,#D4AF37 50%,#E6CA65 100%);border:1px solid #8A681F;color:#111827;font-weight:800;font-size:0.88rem;border-radius:10px;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,0.4),0 2px 8px rgba(184,134,11,0.35)}
    </style></head><body>`;

    if (!row || row.status !== 'active') {
        return new Response(
            `${baseHead}<div class="pl-card" style="text-align:center;">
                <span class="pl-badge"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>Private Link</span>
                <h1 style="font-size:1.25rem;margin:14px 0 8px;">Private Link Unavailable</h1>
                <p style="font-size:0.86rem;color:#64748B;line-height:1.5;margin:0 0 18px;">This personal invite or boutique link has been paused, rotated, or revoked by its owner.</p>
                <a href="/shop.php" class="dt-btn-gold" style="text-decoration:none;">Explore DT Brand's Storefront</a>
            </div></body></html>`,
            {
                status: 404,
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': 'no-store',
                    'x-robots-tag': 'noindex, nofollow',
                },
            }
        );
    }

    const cookies = parseCookies(request);
    const secret = await getSigningSecret(env);
    let alreadyUnlocked = false;
    if (cookies[LINK_UNLOCK_COOKIE]) {
        const tok = await verifyToken(cookies[LINK_UNLOCK_COOKIE], secret);
        if (tok && tok.unlocked === true && tok.code === row.code) {
            alreadyUnlocked = true;
        }
    }

    const requiresPin = Boolean(row.access_pin_hash && String(row.access_pin_hash).trim() !== '');
    if (requiresPin && !alreadyUnlocked) {
        const targetMode =
            String(url.searchParams.get('mode') || 'shop').toLowerCase() === 'invite' ? 'register' : 'shop';
        return new Response(
            `${baseHead}<div class="pl-card">
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
                    <span class="pl-badge"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>Private Access Pass</span>
                    <span style="font-size:0.72rem;font-weight:700;color:#64748B;">Protected Link</span>
                </div>
                <h1 style="font-size:1.2rem;margin:0 0 6px;">${escapeHtml(row.title || 'Private Personal Collection')}</h1>
                <p style="font-size:0.84rem;color:#64748B;margin:0 0 16px;line-height:1.5;">Enter the private passcode shared with you to unlock this curated collection and partner pricing.</p>
                <div id="plErr" style="display:none;background:#FEF2F2;color:#991B1B;border:1.5px solid #FECACA;border-radius:8px;padding:9px 12px;font-size:0.8rem;font-weight:700;margin-bottom:12px;"></div>
                <form id="plForm" style="display:flex;flex-direction:column;gap:12px;">
                    <input type="password" id="plPin" class="pl-input" placeholder="Enter private passcode" required autofocus>
                    <button type="submit" id="plBtn" class="dt-btn-gold">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path></svg>
                        <span>Unlock Private Storefront</span>
                    </button>
                </form>
                <div style="margin-top:14px;text-align:center;font-size:0.76rem;color:#64748B;">Secured by ${escapeHtml((await getBrandIdentity(env)).name)}</div>
            </div>
            <script>
            document.getElementById('plForm').addEventListener('submit', function(e) {
                e.preventDefault();
                var btn = document.getElementById('plBtn');
                var err = document.getElementById('plErr');
                if (err) err.style.display = 'none';
                if (btn) btn.disabled = true;
                fetch('/api/auth.php?action=verify_personal_link', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ code: ${JSON.stringify(row.code).replace(/</g, '\\u003c')}, pin: document.getElementById('plPin').value.trim(), target: ${JSON.stringify(targetMode).replace(/</g, '\\u003c')} })
                }).then(function(r){ return r.json(); }).then(function(d){
                    if (d && d.success && d.redirect_url) {
                        window.location.href = d.redirect_url;
                    } else {
                        if (btn) btn.disabled = false;
                        if (err) { err.textContent = (d && d.message) || 'Invalid passcode.'; err.style.display = 'block'; }
                    }
                }).catch(function(){
                    if (btn) btn.disabled = false;
                    if (err) { err.textContent = 'Network error. Please retry.'; err.style.display = 'block'; }
                });
            });
            </script></body></html>`,
            {
                status: 200,
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': 'no-store',
                    'x-robots-tag': 'noindex, nofollow',
                },
            }
        );
    }

    await env.DB.prepare(
        'UPDATE personal_links SET clicks_count = clicks_count + 1, last_visited_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
    )
        .bind(row.id)
        .run()
        .catch(() => {});

    const refTok = await signToken(
        { code: row.code, cid: Number(row.customer_id), exp: Date.now() + 86400000 * 30 },
        secret
    );
    const destPath =
        String(url.searchParams.get('mode') || '').toLowerCase() === 'invite'
            ? `/account.php?tab=register&invite=${encodeURIComponent(row.code)}`
            : `/shop.php?ref=${encodeURIComponent(row.code)}`;
    const headers = new Headers({
        location: new URL(destPath, url.origin).toString(),
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex, nofollow',
    });
    headers.append('set-cookie', buildCookieHeader(REF_COOKIE, refTok, 86400 * 30, true));
    return new Response(null, { status: 302, headers });
}

async function buildB2bHydrationScript(url, env, session, templateName, savedAddresses, personalLink) {
    const portalMap = {
        'wholesale.html': {
            allowed: ['wholesale', 'wholesaler'],
            defaultTier: 'Wholesale Gold Partner',
            defaultType: 'wholesale',
            channel: 'wholesale',
        },
        'retailer.html': {
            allowed: ['retailer', 'retail'],
            defaultTier: 'Verified Retailer (Tier 1)',
            defaultType: 'retailer',
            channel: 'retailer',
        },
        'reseller.html': {
            allowed: ['reseller'],
            defaultTier: 'Verified Reseller Partner',
            defaultType: 'reseller',
            channel: 'reseller',
        },
    };
    const cfg = portalMap[templateName];
    if (!cfg) return '';

    const rawType = String(session.user?.type || '')
        .trim()
        .toLowerCase();
    const isAllowed = Boolean(session.isAdmin || (session.user && cfg.allowed.includes(rawType)));
    const roleMismatch = Boolean(!session.isAdmin && session.user && !cfg.allowed.includes(rawType));

    let b2bUser = null;
    let b2bOrders = [];
    let b2bWallet = { balance: 0, pending_payout: 0, lifetime_earned: 0, transactions: [] };
    let b2bTickets = [];
    let resellerCrmContacts = [];
    let b2bKpis = {
        total_orders: 0,
        lifetime_spend: 0,
        pending_orders: 0,
        credit_limit: 0,
        outstanding_balance: 0,
        available_balance: 0,
        total_coins: 0,
        total_units: 0,
        tier: cfg.defaultTier,
        gauge_percent: 0,
        gauge_offset: 364.4,
    };

    if (isAllowed && (session.user || session.admin)) {
        const defAddr = savedAddresses.find((a) => Number(a.is_default) === 1) || savedAddresses[0] || null;
        if (session.user) {
            const phone10 = normalizePhone10(session.user.phone);
            const [ordRes, walletData, ticketsData, crmData] = await Promise.all([
                (phone10.length === 10
                    ? env.DB.prepare(
                          "SELECT * FROM orders WHERE (customer_id = ? OR (customer_phone != '' AND customer_phone LIKE ?)) AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 50"
                      ).bind(session.user.id, `%${phone10}`)
                    : env.DB.prepare(
                          "SELECT * FROM orders WHERE customer_id = ? AND LOWER(COALESCE(fulfillment_status, 'unfulfilled')) NOT IN ('cancelled','canceled') AND LOWER(COALESCE(order_state, '')) NOT IN ('cancelled','canceled') ORDER BY id DESC LIMIT 50"
                      ).bind(session.user.id)
                )
                    .all()
                    .catch(() => ({ results: [] })),
                getWalletForCustomer(env, session.user.id),
                getTicketsForCustomer(env, session.user.id, cfg.channel),
                cfg.channel === 'reseller'
                    ? env.DB.prepare(
                          'SELECT id, name, phone AS mobile, phone AS whatsapp, email, city, state, pincode, address, notes, status, created_at, updated_at FROM reseller_customers WHERE reseller_id = ? ORDER BY updated_at DESC, id DESC LIMIT 200'
                      )
                          .bind(session.user.id)
                          .all()
                          .catch(() => ({ results: [] }))
                    : Promise.resolve({ results: [] }),
            ]);
            b2bOrders = await enrichB2bOrders(env, ordRes.results || []);
            const commRate = Number(session.user.commission_rate || 0) || 0;
            if (cfg.channel === 'reseller') {
                for (const o of b2bOrders) {
                    o.channel = 'reseller';
                    const noteText = String(o.notes || '');
                    const sellM = noteText.match(/(?:Resale\s+Sell|Sell)\s*:\s*(?:₹|Rs\.?\s*)?([0-9]+(?:\.[0-9]+)?)/i);
                    const margM = noteText.match(/Est\.?\s*Margin\s*:\s*(?:₹|Rs\.?\s*)?(-?[0-9]+(?:\.[0-9]+)?)/i);
                    const dtCost = Number(o.total_amount || 0);
                    if (sellM && Number(sellM[1]) > 0) {
                        o.customer_selling_price = Math.round(Number(sellM[1]) * 100) / 100;
                        o.has_custom_sell_price = true;
                        o.estimated_margin = Math.round((Number(sellM[1]) - dtCost) * 100) / 100;
                    } else if (margM && Number.isFinite(Number(margM[1]))) {
                        o.estimated_margin = Math.round(Number(margM[1]) * 100) / 100;
                    } else {
                        o.estimated_margin = 0;
                    }
                }
            }
            b2bWallet = walletData;
            b2bTickets = ticketsData;
            resellerCrmContacts = (crmData.results || []).map((c) => {
                let parsed = null;
                try {
                    parsed = JSON.parse(c.notes || '{}');
                } catch {
                    parsed = null;
                }
                return {
                    ...c,
                    id: Number(c.id),
                    notes: Array.isArray(parsed?.notes) ? parsed.notes : [],
                    followups: Array.isArray(parsed?.followups) ? parsed.followups : [],
                    tags: Array.isArray(parsed?.tags) ? parsed.tags : ['Regular'],
                };
            });

            const summary = computeB2bDashboardSummary(b2bOrders, session.user, b2bWallet, cfg.channel);
            b2bUser = {
                id: session.user.id,
                type: session.user.type || cfg.defaultType,
                name: session.user.name,
                email: session.user.email || '',
                phone: session.user.phone || '',
                rawPhone: phone10,
                companyName: session.user.business_name || session.user.name,
                company_name: session.user.business_name || session.user.name,
                business_name: session.user.business_name || session.user.name,
                gst_number: session.user.gstin || '',
                gstin: session.user.gstin || '',
                pan: session.user.pan || '',
                address: defAddr?.address_line1 || '',
                address_line1: defAddr?.address_line1 || '',
                city: session.user.city || defAddr?.city || '',
                state: session.user.state || defAddr?.state || '',
                pincode: defAddr?.pincode || '',
                shipping_same_as_billing: true,
                tier: session.user.tier || cfg.defaultTier,
                credit_limit: summary.kpis.credit_limit,
                outstanding_balance: summary.kpis.outstanding_balance,
                commission_rate: commRate,
            };
            b2bKpis = {
                ...b2bKpis,
                ...summary.kpis,
                monthly: summary.monthly,
            };
        } else if (session.isAdmin && session.admin) {
            const adminPreviewBrand = await getBrandIdentity(env);
            b2bUser = {
                id: 0,
                type: cfg.defaultType,
                name: session.admin.name || 'DT Admin Preview',
                email: session.admin.email || '',
                phone: adminPreviewBrand.whatsapp.slice(-10) || '',
                rawPhone: adminPreviewBrand.whatsapp.slice(-10) || '',
                companyName: adminPreviewBrand.name,
                company_name: adminPreviewBrand.name,
                business_name: adminPreviewBrand.name,
                gstin: '',
                city: '',
                state: '',
                pincode: '',
                tier: cfg.defaultTier,
                commission_rate: 0,
            };
        }
    }

    return `<script>
window.b2bOrders = ${safeJsonInline(b2bOrders)};
window.b2bUser = ${safeJsonInline(b2bUser)};
window.b2bKpis = ${safeJsonInline(b2bKpis)};
window.b2bMonthlyData = ${safeJsonInline(b2bKpis.monthly || { labels: [], sales: [], units: [] })};
window.b2bWallet = ${safeJsonInline(b2bWallet)};
window.b2bAddresses = ${safeJsonInline(savedAddresses)};
window.b2bTickets = ${safeJsonInline(b2bTickets)};
window.resellerCrmContacts = ${safeJsonInline(resellerCrmContacts)};
window.dtPersonalLink = ${safeJsonInline(personalLink || null)};
window.b2bRoleMismatch = ${safeJsonInline(roleMismatch)};
</script>`;
}

async function enrichEdgeProducts(env, products, effectiveRole, isAdminView = false, rawByPid = null) {
    if (!env?.DB || !Array.isArray(products) || products.length === 0) return products;
    const ids = Array.from(new Set(products.map((p) => Number(p.id)).filter((n) => n > 0)));
    if (ids.length === 0) return products;

    const mediaByPid = new Map();
    const varsByPid = new Map();

    for (let i = 0; i < ids.length; i += 45) {
        const chunk = ids.slice(i, i + 45);
        const ph = chunk.map(() => '?').join(',');
        const [mediaRes, variantsRes] = await Promise.all([
            env.DB.prepare(
                `SELECT product_id, image_url, is_primary, sort_order FROM product_media WHERE product_id IN (${ph}) ORDER BY product_id ASC, is_primary DESC, sort_order ASC, id ASC`
            )
                .bind(...chunk)
                .all()
                .catch(() => ({ results: [] })),
            env.DB.prepare(
                `SELECT pv.*, pc.name AS joined_color_name, pc.hex_code AS joined_color_hex, ps.name AS joined_size_name
                 FROM product_variants pv
                 LEFT JOIN product_colors pc ON pc.id = pv.color_id
                 LEFT JOIN product_sizes ps ON ps.id = pv.size_id
                 WHERE pv.product_id IN (${ph})
                 ORDER BY pv.product_id ASC, pv.id ASC`
            )
                .bind(...chunk)
                .all()
                .catch(() => ({ results: [] })),
        ]);

        for (const m of mediaRes.results || []) {
            const pid = Number(m.product_id || 0);
            if (!mediaByPid.has(pid)) mediaByPid.set(pid, []);
            mediaByPid.get(pid).push(m);
        }
        for (const v of variantsRes.results || []) {
            const pid = Number(v.product_id || 0);
            if (!varsByPid.has(pid)) varsByPid.set(pid, []);
            varsByPid.get(pid).push(v);
        }
    }

    for (const product of products) {
        const pid = Number(product.id || 0);
        const mergedGallery = [];
        const pushImg = (u) => {
            const clean = String(u || '').trim();
            if (clean && !mergedGallery.includes(clean)) mergedGallery.push(clean);
        };
        pushImg(product.primary_image || product.image);
        for (const img of product.gallery || []) pushImg(img);
        for (const m of mediaByPid.get(pid) || []) pushImg(m.image_url);

        const colorHexMap = {};
        const variantColors = [];
        const variantSizes = [];
        const normalizedVariants = (varsByPid.get(pid) || []).map((v) => {
            const cName = String(v.color_name || v.joined_color_name || '').trim();
            const sName = String(v.size_name || v.joined_size_name || '').trim();
            const cHex = String(v.color_hex || v.joined_color_hex || '').trim();
            if (cName && cHex) colorHexMap[cName] = cHex;
            if (cName && !variantColors.includes(cName)) variantColors.push(cName);
            if (sName && !variantSizes.includes(sName)) variantSizes.push(sName);
            if (v.image) pushImg(v.image);
            const priceSourceProd = (rawByPid && rawByPid.get(pid)) || product;
            const vPrice = resolveVariantPrice(v, priceSourceProd, effectiveRole);
            const varObj = {
                id: Number(v.id),
                variant_id: Number(v.id),
                product_id: pid,
                color_id: v.color_id ? Number(v.color_id) : null,
                color_name: cName,
                color: cName,
                color_hex: cHex || colorHexMap[cName] || '',
                size_id: v.size_id ? Number(v.size_id) : null,
                size_name: sName,
                size: sName,
                sku: v.sku || product.sku,
                stock_qty: Number(v.stock_qty ?? 0),
                mrp: Number(v.mrp || product.mrp || 0),
                price: vPrice,
                image: v.image || '',
            };
            if (isAdminView || effectiveRole === 'admin') {
                varObj.retail_price =
                    v.retail_price !== null && v.retail_price !== undefined ? Number(v.retail_price) : null;
                varObj.wholesale_price =
                    v.wholesale_price !== null && v.wholesale_price !== undefined ? Number(v.wholesale_price) : null;
                varObj.reseller_price =
                    v.reseller_price !== null && v.reseller_price !== undefined ? Number(v.reseller_price) : null;
            } else if (effectiveRole === 'wholesale') {
                varObj.wholesale_price =
                    v.wholesale_price !== null && v.wholesale_price !== undefined ? Number(v.wholesale_price) : null;
            } else if (effectiveRole === 'reseller') {
                varObj.reseller_price =
                    v.reseller_price !== null && v.reseller_price !== undefined ? Number(v.reseller_price) : null;
            } else if (effectiveRole === 'retailer') {
                varObj.retail_price =
                    v.retail_price !== null && v.retail_price !== undefined ? Number(v.retail_price) : null;
            }
            return varObj;
        });

        product.gallery = mergedGallery;
        product.images = mergedGallery;
        product.variants = normalizedVariants;
        product.color_hex_map = colorHexMap;
        if (variantColors.length > 0) {
            const baseColors = Array.isArray(product.colors) ? product.colors : [];
            product.colors = [...new Set([...variantColors, ...baseColors])].filter(Boolean);
            product.color = product.colors.join(', ');
        }
        if (variantSizes.length > 0) {
            const baseSizes = Array.isArray(product.sizes) ? product.sizes : [];
            product.sizes = [...new Set([...variantSizes, ...baseSizes])].filter(Boolean);
            product.size = product.sizes;
        }
        if (normalizedVariants.length > 0) {
            const cCnt = variantColors.length || (Array.isArray(product.colors) ? product.colors.length : 0);
            const sCnt = variantSizes.length || (Array.isArray(product.sizes) ? product.sizes.length : 0);
            product.wholesaler_mcq =
                cCnt > 0 && sCnt > 0 ? cCnt * sCnt : cCnt > 0 ? cCnt : sCnt > 0 ? sCnt : normalizedVariants.length;
        }
        product.full_set_pieces =
            product.selling_type === 'full_set'
                ? Math.max(1, normalizedVariants.length || Number(product.wholesaler_mcq || 1))
                : 1;
        product.full_set_variants = product.selling_type === 'full_set' ? normalizedVariants : [];
        product.has_video = Boolean(
            (product.videos && product.videos.length > 0) || (product.embeds && product.embeds.length > 0)
        );
        if (!product.video && product.videos && product.videos.length > 0) product.video = product.videos[0];
        if (!product.embed && product.embeds && product.embeds.length > 0) product.embed = product.embeds[0];
    }
    return products;
}

const _tplCache = new Map();
const _sfPrepCache = new Map();
const _edgeCatalogCache = new Map();
const _edgeBannerCache = { ts: 0, banners: null, announcements: null };
const EDGE_PUBLIC_TTL_MS = 30000;
const SF_PREP_CACHE_MAX = 10;
const TPL_CACHE_MAX = 8;

// Wave 240: Single-pass immutable JS/CSS cache-bust pin table (replaces 29 sequential full-HTML regex scans!)
const STOREFRONT_ASSET_PINS = new Map([
    ['/assets/js/dt-shared-checkout-modal.js', '/assets/js/dt-shared-checkout-modal.js?v=upi17'],
    ['/assets/js/dt-shared-quick-view.js', '/assets/js/dt-shared-quick-view.js?v=ex7'],
    ['/assets/css/dt-shared-quick-view.css', '/assets/css/dt-shared-quick-view.css?v=qv5'],
    ['/assets/js/dt-shared-drawer-helpers.js', '/assets/js/dt-shared-drawer-helpers.js?v=dh3'],
    ['/assets/js/dt-shared-hd-download.js', '/assets/js/dt-shared-hd-download.js?v=hd2'],
    ['/assets/js/dt-shared-mobile-filter.js', '/assets/js/dt-shared-mobile-filter.js?v=mf2'],
    ['/assets/js/modals.js', '/assets/js/modals.js?v=mod2'],
    ['/assets/js/dt-shared-cart-drawer.js', '/assets/js/dt-shared-cart-drawer.js?v=ex8'],
    ['/assets/js/dt-shared-wishlist-drawer.js', '/assets/js/dt-shared-wishlist-drawer.js?v=ex3'],
    ['/assets/js/home.js', '/assets/js/home.js?v=quick35'],
    ['/assets/js/shop.js', '/assets/js/shop.js?v=shop22'],
    ['/assets/js/header.js', '/assets/js/header.js?v=hdr5'],
    ['/assets/js/ai-help.js', '/assets/js/ai-help.js?v=ai4'],
    ['/assets/js/dt-pdf-invoice.js', '/assets/js/dt-pdf-invoice.js?v=uni5'],
    ['/assets/js/dt-personal-link.js', '/assets/js/dt-personal-link.js?v=pl2'],
    ['/assets/js/dt-b2b-core.js', '/assets/js/dt-b2b-core.js?v=wlt28'],
    ['/assets/js/dt-return-evidence.js', '/assets/js/dt-return-evidence.js?v=ret2'],
    ['/assets/css/footer.css', '/assets/css/footer.css?v=crm48'],
    ['/assets/css/reseller.css', '/assets/css/reseller.css?v=lc23'],
    ['/assets/css/retailer.css', '/assets/css/retailer.css?v=lc11'],
    ['/assets/css/wholesale.css', '/assets/css/wholesale.css?v=lc12'],
    ['/assets/js/reseller.js', '/assets/js/reseller.js?v=lc41'],
    ['/assets/js/retailer.js', '/assets/js/retailer.js?v=lc19'],
    ['/assets/js/wholesale.js', '/assets/js/wholesale.js?v=lc17'],
    ['/assets/js/singleproduct.js', '/assets/js/singleproduct.js?v=pdp31'],
    ['/assets/js/dt-shared-reels.js', '/assets/js/dt-shared-reels.js?v=v4k'],
    ['/assets/js/dt-footer-live.js', '/assets/js/dt-footer-live.js?v=fl3'],
    ['/assets/css/dt-shared-reels.css', '/assets/css/dt-shared-reels.css?v=v4c'],
    ['/assets/js/dt-storefront-live.js', '/assets/js/dt-storefront-live.js?v=spd20'],
]);
const STOREFRONT_ASSET_PIN_RE = new RegExp(
    `(${[...STOREFRONT_ASSET_PINS.keys()].map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?:\\?[^"']*)?`,
    'g'
);
const SF_SLOT_RE = /__DT_SF_(?:META_CSRF|CSRF|LOGGED_USER|CUST_PROFILE|SAVED_ADDRS|CURR_USER|ROLE|IS_WS|WS_MCQ|CATS|SUBCATS|WS_CAT_DATA|HEAD_INJECT)__/g;

// Minimal V2 startup CSS + guard injected at the VERY TOP of <head> BEFORE any blocking stylesheet (hoisted constant)
const earlyBootHead = [
    '<style id="dtAntiFoucCss">' +
        '.cart-drawer-backdrop:not(.active):not(.open),' +
        '.wishlist-drawer-backdrop:not(.active):not(.open),' +
        '#quickViewOverlay:not(.open):not(.active),' +
        '#smartShareOverlay:not(.open):not(.active),' +
        '#homeMenuDrawerBackdrop:not(.open):not(.active){position:fixed!important;inset:0!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important;}' +
        '#productDetailsModal:not(.active),' +
        '#reelsModalOverlay:not(.open):not(.active),' +
        '.dt-ai-drawer:not(.is-open),' +
        '.checkout-backdrop:not(.active),' +
        '.co-upi-modal-overlay:not(.active),' +
        '.co-success-overlay:not(.active),' +
        '.ws-modal-overlay:not(.active),' +
        '.dt-bk-overlay:not(.active),' +
        '#dtIndiaStatePickerSheet:not(.active){display:none!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important;}' +
        '.ws-header:not(.mobile-search-active) .ws-mobile-search-overlay{display:none!important;}' +
        '.ws-stat-box,.ws-analytics-card,.ws-tab-pane.active{opacity:1!important;transform:none!important;animation:none!important;}' +
        '.header-account-wrap:not(:hover):not(:focus-within) .header-account-dropdown,' +
        '.shop-header:not(.scrolled):not(.mobile-search-active) .mobile-full-search-bar,' +
        'body:not(.mobile-search-open) .mobile-search-suggestions-dropdown{display:none!important;}' +
        '.header-normal-view{display:flex;align-items:center;justify-content:space-between;}' +
        '.header-actions{display:flex;align-items:center;gap:4px;}' +
        '.header-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;}' +
        '.header-icon-btn svg,.reel-3d-svg{width:18px;height:18px;display:block;flex-shrink:0;}' +
        '.search-cat-arrow{width:12px;height:12px;flex-shrink:0;}' +
        '@media(max-width:767px){.header-account-wrap,#wishlistBtn,.search-amazon-bar{display:none!important;}}' +
        '.dt-ai-launcher{position:fixed;right:18px;bottom:24px;z-index:9980;display:inline-flex;align-items:center;gap:7px;height:44px;padding:0 16px;border-radius:999px;border:1.5px solid #D4AF37;background:linear-gradient(135deg,#161310 0%,#2B2319 58%,#161310 100%);color:#FAF5E8;font-size:13px;font-weight:800;}' +
        '.dt-ai-launcher svg{width:15px;height:15px;stroke:#F5D061;flex-shrink:0;}' +
        '@media(max-width:640px){.dt-ai-launcher{bottom:calc(98px + env(safe-area-inset-bottom,0px));right:14px;height:42px;padding:0 14px;font-size:12.5px;}}' +
        '</style>',
    '<style id="dtInstantSplashCss">' +
        '@keyframes dtSplArcSpinCCW{to{transform:rotate(-360deg);}}' +
        '@keyframes dtSplTextIn{from{opacity:0;transform:translateY(4px);}to{opacity:1;transform:translateY(0);}}' +
        '@keyframes dtSplSweep{0%{background-position:130% 50%;}100%{background-position:-90% 50%;}}' +
        '@keyframes dtSplFailOpen{0%,80%{opacity:1;visibility:visible;}100%{opacity:0;visibility:hidden;pointer-events:none;}}' +
        'html.dt-pwa-boot,html.dt-pwa-boot body{background:#14110E!important;color-scheme:dark;}' +
        '#dtAppSplash{position:fixed;inset:0;z-index:20000000;background:radial-gradient(circle at 50% 42%,rgba(255,219,124,0.12) 0%,rgba(42,33,22,0.52) 38%,#14110E 70%);background-color:#14110E;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;opacity:1;transition:opacity .14s ease-out;animation:dtSplFailOpen 900ms ease-out forwards;will-change:opacity;}' +
        '#dtAppSplash.is-done{opacity:0!important;pointer-events:none!important;animation:none!important;}' +
        '.dt-spl-ring{width:90px;height:90px;flex:0 0 90px;display:block;animation:dtSplArcSpinCCW 1.25s linear infinite;will-change:transform;}' +
        '.dt-spl-ring-track{stroke:rgba(216,230,255,0.12);stroke-width:1.2;fill:none;}' +
        '.dt-spl-arc-gold{fill:none;stroke-linecap:round;filter:drop-shadow(0 0 4px rgba(255,219,124,0.58));}' +
        '.dt-spl-arc-silver{fill:none;stroke-linecap:round;filter:drop-shadow(0 0 3.5px rgba(216,230,255,0.5));}' +
        '.dt-spl-fil{fill:none;stroke-linecap:round;opacity:.7;}' +
        '.dt-spl-welcome{margin-top:26px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:11px;font-weight:600;letter-spacing:.36em;text-transform:uppercase;color:#CFD9E8;text-indent:.36em;line-height:1.2;opacity:0;animation:dtSplTextIn .26s ease-out .05s forwards;}' +
        '.dt-spl-brand{margin-top:6px;font-family:Georgia,"Times New Roman",Times,serif;font-size:clamp(32px,9.5vw,44px);font-weight:700;letter-spacing:.02em;line-height:1.1;color:#FFDB7C;background:linear-gradient(100deg,#FFDB7C 0%,#F8E9BE 34%,#D8E6FF 54%,#F8E9BE 72%,#FFDB7C 100%);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;opacity:0;animation:dtSplTextIn .3s ease-out .1s forwards,dtSplSweep 1.2s ease-out .16s 1 both;}' +
        '@media (prefers-reduced-motion:reduce){.dt-spl-ring{animation:none!important;}.dt-spl-welcome,.dt-spl-brand{opacity:1!important;transform:none!important;animation:none!important;}}' +
        '</style>',
    '<script>(function(){try{if(window.DT_PWA_WELCOME_ENABLED===false)return;try{if(localStorage.getItem("dt_pwa_welcome_disabled")==="1")return;}catch(_e){}var p=location.pathname||"";var isPay=/checkout|payment|callback/i.test(p);var navT="";try{var ne=performance&&performance.getEntriesByType&&performance.getEntriesByType("navigation");navT=(ne&&ne[0]&&ne[0].type)||"";}catch(_e){}var s=(window.matchMedia&&window.matchMedia("(display-mode: standalone)").matches)||window.navigator.standalone===true;var seen=false;try{seen=sessionStorage.getItem("dt_splash_shown")==="1";}catch(_e){}var refSame=false;try{refSame=!!document.referrer&&new URL(document.referrer).origin===location.origin;}catch(_e){}if(s&&!seen&&!isPay&&!refSame&&navT!=="back_forward"&&document.readyState==="loading"){document.documentElement.classList.add("dt-pwa-boot");}}catch(_e){}})();</script>',
].join('\n');

// Single V2 owner: hollow 90px counterclockwise ring + Welcome + DT Brand (hoisted constant)
const instantSplashBody =
    '<script>(function(){var dismissed=false,tFail=null,tRm=null,curEl=null;function cleanup(){if(tFail){clearTimeout(tFail);tFail=null;}document.removeEventListener("DOMContentLoaded",dismiss);window.removeEventListener("load",dismiss);window.removeEventListener("pageshow",onShow);window.removeEventListener("error",dismiss);if(curEl&&curEl.removeEventListener)curEl.removeEventListener("transitionend",removeNow);}function removeNow(){if(tRm){clearTimeout(tRm);tRm=null;}try{if(curEl&&curEl.parentNode)curEl.parentNode.removeChild(curEl);}catch(_e){}curEl=null;}function dismiss(){if(dismissed)return;dismissed=true;cleanup();try{document.documentElement.classList.remove("dt-pwa-boot");}catch(_e){}var el=document.getElementById("dtAppSplash");if(!el)return;curEl=el;el.style.pointerEvents="none";if(el.addEventListener)el.addEventListener("transitionend",removeNow,{once:true});el.classList.add("is-done");tRm=setTimeout(removeNow,180);}function onShow(ev){if(ev&&ev.persisted)dismiss();}window.__dtDismissSplash=dismiss;try{if(!document.documentElement.classList.contains("dt-pwa-boot"))return;try{sessionStorage.setItem("dt_splash_shown","1");}catch(_e){}var el=document.createElement("div");el.id="dtAppSplash";el.setAttribute("role","status");el.setAttribute("aria-live","polite");el.setAttribute("aria-label","Loading DT Brand");el.innerHTML=\'<svg class="dt-spl-ring" viewBox="0 0 96 96" aria-hidden="true"><defs><linearGradient id="dtSplG" x1="100%" y1="0%" x2="0%" y2="0%"><stop offset="0%" stop-color="#FFDB7C" stop-opacity="0"/><stop offset="55%" stop-color="#FFDB7C" stop-opacity="0.72"/><stop offset="100%" stop-color="#FFDB7C" stop-opacity="1"/></linearGradient><linearGradient id="dtSplS" x1="0%" y1="100%" x2="100%" y2="100%"><stop offset="0%" stop-color="#D8E6FF" stop-opacity="0"/><stop offset="55%" stop-color="#D8E6FF" stop-opacity="0.68"/><stop offset="100%" stop-color="#D8E6FF" stop-opacity="1"/></linearGradient></defs><circle class="dt-spl-ring-track" cx="48" cy="48" r="42"/><path class="dt-spl-arc-gold" d="M 48 6 A 42 42 0 0 0 9.5 31" stroke="url(#dtSplG)" stroke-width="3.2"/><path class="dt-spl-fil" d="M 48 11 A 37 37 0 0 0 14.5 33" stroke="url(#dtSplG)" stroke-width="1"/><path class="dt-spl-arc-silver" d="M 48 90 A 42 42 0 0 0 86.5 65" stroke="url(#dtSplS)" stroke-width="3.2"/><path class="dt-spl-fil" d="M 48 85 A 37 37 0 0 0 81.5 63" stroke="url(#dtSplS)" stroke-width="1"/></svg><div class="dt-spl-welcome">Welcome</div><div class="dt-spl-brand">DT Brand</div>\';curEl=el;document.body.insertBefore(el,document.body.firstChild);if(document.readyState!=="loading"){dismiss();return;}document.addEventListener("DOMContentLoaded",dismiss,{once:true});window.addEventListener("load",dismiss,{once:true});window.addEventListener("pageshow",onShow);window.addEventListener("error",dismiss,{once:true});tFail=setTimeout(dismiss,900);}catch(_e){dismiss();}})();</script>';

function getPreparedStorefrontTemplate(templateName, rawTemplate, url, storeBrand) {
    const cacheKey = `${templateName}|${url.host}|${storeBrand?.name || "DT Brand's"}`;
    const cached = _sfPrepCache.get(cacheKey);
    if (cached) {
        // Refresh LRU order
        _sfPrepCache.delete(cacheKey);
        _sfPrepCache.set(cacheKey, cached);
        return cached;
    }

    let html = rewriteOriginUrls(rawTemplate, url);

    if (templateName !== 'index.html') {
        html = stripElementById(html, 'dtMasterFooter', 'footer');
        html = stripElementById(html, 'dtAiHelpDrawer', 'div');
        html = stripElementById(html, 'dtWaAiBackdrop', 'div');
        html = stripElementById(html, 'dtWaAiLightbox', 'div');
        html = html
            .replace(/<button\b[^>]*class=["'][^"']*\bdt-ai-launcher\b[^"']*["'][^>]*>[\s\S]*?<\/button>/gi, '')
            .replace(/<script\b[^>]*src=["']\/assets\/js\/ai-help\.js[^"']*["'][^>]*><\/script>/gi, '')
            .replace(/<link\b[^>]*href=["']\/assets\/css\/dt-shared-ai-launcher\.css[^"']*["'][^>]*>/gi, '');
    }

    html = applyBrandHtml(html, storeBrand);
    if (html.indexOf('dtCustomizerThemeTokens') !== -1) {
        html = html.replace(/<style\s+id=["']dtCustomizerThemeTokens["'][^>]*>[\s\S]*?<\/style>/gi, '');
    }

    // Extract PDP template old title once (used only for PDP routes)
    let pdpTplOldTitle = '';
    const oldTitleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
    if (oldTitleMatch) {
        pdpTplOldTitle = oldTitleMatch[1].split('—')[0].trim();
    }

    // Single viewport-fit=cover pass (removed duplicate second regex!)
    html = html.replace(
        /<meta\s+name=["']viewport["']\s+content=["']([^"']*)["'][^>]*>/i,
        (full, content) =>
            /viewport-fit\s*=/i.test(content)
                ? full
                : `<meta name="viewport" content="${content}, viewport-fit=cover" />`
    );

    const hasMetaCsrf = /<meta\s+name=["']csrf-token["'][^>]*>/i.test(html);
    if (hasMetaCsrf) {
        html = html.replace(
            /<meta\s+name=["']csrf-token["'][^>]*>/gi,
            () => '<meta name="csrf-token" content="__DT_SF_META_CSRF__" />'
        );
    }

    // Convert static placeholder bootstrap assignments into single-pass literal slots (zero per-request regex scans!)
    html = html
        .replace(/window\.DT_CSRF_TOKEN\s*=\s*['"][^'"]*['"];/g, 'window.DT_CSRF_TOKEN = __DT_SF_CSRF__;')
        .replaceAll('window.DT_LOGGED_USER = null;', 'window.DT_LOGGED_USER = __DT_SF_LOGGED_USER__;')
        .replaceAll('window.DT_CUSTOMER_PROFILE = null;', 'window.DT_CUSTOMER_PROFILE = __DT_SF_CUST_PROFILE__;')
        .replaceAll('window.DT_SAVED_ADDRESSES = [];', 'window.DT_SAVED_ADDRESSES = __DT_SF_SAVED_ADDRS__;')
        .replace(/window\.DT_CURRENT_USER\s*=\s*[^\r\n;]+;/g, 'window.DT_CURRENT_USER = __DT_SF_CURR_USER__;')
        .replace(/window\.currentUserRole\s*=\s*[^\r\n;]+;/g, 'window.currentUserRole = __DT_SF_ROLE__;')
        .replace(/window\.isWholesaleUser\s*=\s*[^\r\n;]+;/g, 'window.isWholesaleUser = __DT_SF_IS_WS__;')
        .replace(/window\.wholesalerMcq\s*=\s*[^\r\n;]+;/g, 'window.wholesalerMcq = __DT_SF_WS_MCQ__;')
        .replace(/window\.allCategories\s*=\s*\[[^\r\n]*\];/g, 'window.allCategories = __DT_SF_CATS__;')
        .replace(/window\.allSubCategories\s*=\s*\[[^\r\n]*\];/g, 'window.allSubCategories = __DT_SF_SUBCATS__;')
        .replace(
            /<script\b[^>]*id=["']ws-catalog-data["'][^>]*>[\s\S]*?<\/script>/gi,
            '<script type="application/json" id="ws-catalog-data">__DT_SF_WS_CAT_DATA__</script>'
        )
        .replace(
            /<script>\s*window\.shopProductsData\s*=\s*\[[\s\S]*?<\/script>/gi,
            '<script>window.shopProductsData = window.shopProductsData || [];</script>'
        )
        .replace(/window\.shopProductsData\s*=\s*\[[^\r\n]*\];/g, 'window.shopProductsData = window.shopProductsData || [];')
        .replace(/window\.allProducts\s*=\s*\[[^\r\n]*\];/g, 'window.allProducts = window.shopProductsData || [];');

    // Upgrade legacy theme-color/manifest links to obsidian #14110E + v5 manifest
    html = html
        .replace(/href=["']\/manifest\.json(?:\?[^"']*)?["']/gi, 'href="/manifest.json?v=5"')
        .replace(/<meta\s+name=["']theme-color["']\s+content=["'][^"']*["']\s*\/?>/gi, '<meta name="theme-color" content="#14110E">');

    // Promote dt-shared-shop-header.css from <body> up into </head> (Wave 227 anti-blink, cached once!)
    let promotedHeaderCss = '';
    const hdrCssRe = /<link\b[^>]*href=["']\/assets\/css\/dt-shared-shop-header\.css(?:\?[^"']*)?["'][^>]*>/i;
    const bodySplitIdx = html.search(/<body\b/i);
    if (bodySplitIdx > -1) {
        const headPart = html.slice(0, bodySplitIdx);
        const bodyPart = html.slice(bodySplitIdx);
        const mHdrCss = bodyPart.match(hdrCssRe);
        if (mHdrCss && !hdrCssRe.test(headPart)) {
            promotedHeaderCss = mHdrCss[0];
            html = headPart + bodyPart.replace(mHdrCss[0], '');
        }
    }

    // Single-pass immutable JS/CSS cache-bust pin rewriter (replaces 29 sequential full-document regex passes!)
    html = html.replace(STOREFRONT_ASSET_PIN_RE, (_m, assetPath) => STOREFRONT_ASSET_PINS.get(assetPath) || _m);

    // Inject static earlyBootHead & instantSplashBody once per template
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n${earlyBootHead}`);
    html = html.replace(/<body([^>]*)>/i, `<body$1>\n${instantSplashBody}`);

    // Static conditional script injections (computed once instead of per request!)
    const hasReturnEvidence = html.includes('dt-return-evidence.js');
    if (!hasReturnEvidence && (html.includes('dt-b2b-core.js') || html.includes('dashOrdersList'))) {
        html = injectBeforeLastTag(html, '</body>', '<script src="/assets/js/dt-return-evidence.js?v=ret2" defer></script>');
    }
    if (!html.includes('dt-storefront-live.js')) {
        html = injectBeforeLastTag(html, '</body>', '<script src="/assets/js/dt-storefront-live.js?v=spd20" defer></script>');
    }
    if ((templateName === 'account.html' || templateName === 'checkout.html') && !html.includes('dt-msg91-otp.js')) {
        html = injectBeforeLastTag(html, '</body>', '<script src="/assets/js/dt-msg91-otp.js?v=m91_1" defer></script>');
    }

    // Pre-mark </head> insertion slot once per template (avoids scanning 280KB+ HTML per request!)
    html = injectBeforeFirstTag(html, '</head>', '__DT_SF_HEAD_INJECT__');

    // Pre-extract static product IDs for zero-scan stale guard
    const staticProductIds = [];
    const seenPid = new Set();
    const pidRx = /data-product-id=["'](\d+)["']/gi;
    let pm;
    while ((pm = pidRx.exec(html)) !== null) {
        const sid = Number(pm[1]);
        if (sid > 0 && !seenPid.has(sid)) {
            seenPid.add(sid);
            staticProductIds.push(sid);
        }
    }

    // Pre-compute PWA head flags (skips string scans per request)
    const entry = {
        html,
        hasMetaCsrf,
        promotedHeaderCss,
        hasHeroSlider: html.includes('id="coyuHeroVideoSlider"'),
        staticProductIds,
        pdpTplOldTitle,
        hasFontsPreconnect: html.includes('rel="preconnect" href="https://fonts.googleapis.com"'),
        hasManifestLink: html.includes('rel="manifest"') || html.includes("rel='manifest'"),
        hasThemeColor: html.includes('name="theme-color"'),
        hasAppleTouchIcon: html.includes('apple-touch-icon'),
        hasAppleMobileCapable: html.includes('apple-mobile-web-app-capable'),
        hasSlots: html.indexOf('__DT_SF_') !== -1,
    };
    if (_sfPrepCache.size >= SF_PREP_CACHE_MAX) {
        const oldest = _sfPrepCache.keys().next().value;
        _sfPrepCache.delete(oldest);
    }
    _sfPrepCache.set(cacheKey, entry);
    return entry;
}

async function getEdgeTemplateText(env, url, templateName) {
    if (_tplCache.has(templateName)) return _tplCache.get(templateName);
    let assetRes = await env.ASSETS.fetch(
        new Request(new URL(`/_pages/${templateName}`, url.origin), {
            method: 'GET',
            headers: { accept: 'text/html' },
        })
    );
    if (!assetRes.ok && templateName.startsWith('product-') && templateName !== 'product-1.html') {
        assetRes = await env.ASSETS.fetch(
            new Request(new URL('/_pages/product-1.html', url.origin), {
                method: 'GET',
                headers: { accept: 'text/html' },
            })
        );
    }
    if (!assetRes.ok) return null;
    const text = await assetRes.text();
    if (_tplCache.size >= TPL_CACHE_MAX) {
        const oldest = _tplCache.keys().next().value;
        _tplCache.delete(oldest);
    }
    _tplCache.set(templateName, text);
    return text;
}

async function getEdgePublicCatalog(env, { userRole, isAdmin, excludeFullSet, activeCatChannel }) {
    const cacheKey = `v${getCatalogCacheVersion()}|${userRole}|${isAdmin ? 1 : 0}|${excludeFullSet ? 1 : 0}|${activeCatChannel}`;
    const now = Date.now();
    const hit = _edgeCatalogCache.get(cacheKey);
    if (hit && now - hit.ts < EDGE_PUBLIC_TTL_MS) return hit.data;
    const [prodRes, taxonomy] = await Promise.all([
        env.DB.prepare("SELECT * FROM products WHERE status != 'draft' ORDER BY id ASC").all(),
        buildLiveCatalogTaxonomy(env, { channel: activeCatChannel }),
    ]);
    const rawRows = prodRes.results || [];
    const rawByPid = new Map();
    for (const r of rawRows) rawByPid.set(Number(r.id), r);
    const activeIds = rawRows.map((r) => Number(r.id)).filter((n) => Number.isFinite(n) && n > 0);
    const products = rawRows
        .filter((r) => !(excludeFullSet && String(r.selling_type || '').toLowerCase() === 'full_set'))
        .map((r) => normalizeProduct(r, userRole));
    await enrichEdgeProducts(env, products, userRole, isAdmin, rawByPid);
    const data = {
        products,
        taxonomy,
        activeIds,
        // Pre-serialized JSON cached once per 30s (eliminates 2× JSON.stringify per request!)
        catalogJson: safeJsonInline(products),
        catsJson: safeJsonInline(taxonomy.categories || []),
        availCatsJson: safeJsonInline(taxonomy.available_categories || []),
        subsJson: safeJsonInline(taxonomy.available_subcategories || []),
        activeIdsJson: safeJsonInline(activeIds),
    };
    if (_edgeCatalogCache.size >= 6) {
        const oldest = _edgeCatalogCache.keys().next().value;
        _edgeCatalogCache.delete(oldest);
    }
    _edgeCatalogCache.set(cacheKey, { ts: now, data });
    return data;
}

async function getEdgeLiveBanners(env) {
    const now = Date.now();
    if (_edgeBannerCache.banners && now - _edgeBannerCache.ts < EDGE_PUBLIC_TTL_MS) {
        return _edgeBannerCache;
    }
    const [bRes, aRes] = await Promise.all([
        env.DB.prepare(
            "SELECT * FROM banners WHERE LOWER(COALESCE(status, 'active')) = 'active' ORDER BY display_order ASC, id ASC"
        ).all(),
        env.DB.prepare(
            "SELECT * FROM announcements WHERE LOWER(COALESCE(status, 'active')) = 'active' ORDER BY display_order ASC, id ASC"
        ).all(),
    ]);
    _edgeBannerCache.ts = now;
    _edgeBannerCache.banners = bRes?.results || [];
    _edgeBannerCache.announcements = aRes?.results || [];
    return _edgeBannerCache;
}

function stripElementById(html, id, tagName = 'div') {
    const escapedId = String(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const openIdRe = new RegExp(
        `<${tagName}\\b(?:"[^"]*"|'[^']*'|[^'">])*\\bid=["']${escapedId}["'](?:"[^"]*"|'[^']*'|[^'">])*>`,
        'gi'
    );
    const tokenRe = new RegExp(
        `<(/?)${tagName}\\b(?:"[^"]*"|'[^']*'|[^'">])*>`,
        'gi'
    );
    let out = html;
    let safety = 0;
    while (safety++ < 10) {
        openIdRe.lastIndex = 0;
        const m = openIdRe.exec(out);
        if (!m) break;
        const start = m.index;
        let depth = 0;
        let end = -1;
        tokenRe.lastIndex = start;
        let t;
        while ((t = tokenRe.exec(out)) !== null) {
            const isClose = t[1] === '/';
            const isSelfClose = !isClose && /\/\s*>$/.test(t[0]);
            if (isClose) {
                depth--;
                if (depth === 0) {
                    end = tokenRe.lastIndex;
                    break;
                }
            } else if (!isSelfClose) {
                depth++;
            } else if (depth === 0) {
                end = tokenRe.lastIndex;
                break;
            }
        }
        if (end === -1) break;
        out = out.slice(0, start) + out.slice(end);
    }
    return out;
}

function applyServerSideInitialTab(html, templateName, url) {
    try {
        const rawTab = String(url?.searchParams?.get('tab') || '').trim().toLowerCase();
        if (!rawTab) return html;
        if (templateName === 'reseller.html' || templateName === 'retailer.html' || templateName === 'wholesale.html') {
            const allowed = new Set([
                'orders', 'reports', 'tracking', 'support', 'customers', 'profit',
                'recommendations', 'details', 'gst', 'address', 'trending',
            ]);
            if (!allowed.has(rawTab)) return html;
            const cap = rawTab.charAt(0).toUpperCase() + rawTab.slice(1);
            const targetPaneRe = new RegExp(`(<section\\s+class="ws-tab-pane)"(\\s+id="tabPane${cap}")`);
            if (!targetPaneRe.test(html)) return html;
            // Swap active tab pane directly on Frame 1
            html = html
                .replace('<section class="ws-tab-pane active" id="tabPaneOverview">', '<section class="ws-tab-pane" id="tabPaneOverview">')
                .replace(targetPaneRe, '$1 active"$2');
            // Swap active mobile dock button if a matching dock button exists
            const targetDockRe = new RegExp(`(class="ws-dock-btn)(" id="dockBtn${cap}")`);
            if (targetDockRe.test(html)) {
                html = html
                    .replace('class="ws-dock-btn active" id="dockBtnOverview"', 'class="ws-dock-btn" id="dockBtnOverview"')
                    .replace(targetDockRe, '$1 active$2 aria-current="page"');
            } else {
                html = html.replace('class="ws-dock-btn active" id="dockBtnOverview"', 'class="ws-dock-btn" id="dockBtnOverview"');
            }
            // Swap active sidebar nav item
            html = html
                .replace('<a class="ws-nav-item active" onclick="switchWsTab(\'overview\')">', '<a class="ws-nav-item" onclick="switchWsTab(\'overview\')">')
                .replace(
                    new RegExp(`<a class="ws-nav-item" onclick="switchWsTab\\('${rawTab}'\\)">`),
                    `<a class="ws-nav-item active" onclick="switchWsTab('${rawTab}')">`
                );
            return html;
        }
        if (templateName === 'account.html') {
            if (rawTab === 'register') {
                return html
                    .replace('class="dt-btn ac-pill-btn active" id="tabBtnLogin" role="tab" aria-selected="true"', 'class="dt-btn ac-pill-btn" id="tabBtnLogin" role="tab" aria-selected="false"')
                    .replace('class="dt-btn ac-pill-btn" id="tabBtnRegister" role="tab" aria-selected="false"', 'class="dt-btn ac-pill-btn active" id="tabBtnRegister" role="tab" aria-selected="true"')
                    .replace('<form id="loginForm" class="ac-form-pane active"', '<form id="loginForm" class="ac-form-pane"')
                    .replace('<form id="registerForm" class="ac-form-pane"', '<form id="registerForm" class="ac-form-pane active"');
            }
            if (rawTab === 'forgot') {
                return html
                    .replace('<form id="loginForm" class="ac-form-pane active"', '<form id="loginForm" class="ac-form-pane"')
                    .replace('<form id="forgotForm" class="ac-form-pane"', '<form id="forgotForm" class="ac-form-pane active"');
            }
        }
    } catch {
        // Non-fatal: keep original HTML if pattern differs
    }
    return html;
}

async function servePageTemplate(url, env, session, templateName, extraOptions = {}) {
    // Wave 197: Direct HTTP 302 redirect for authenticated /account.php (zero login/dashboard flash!)
    if (templateName === 'account.html' && !extraOptions.isSavedView && session?.user) {
        const stay = url.searchParams.get('stay');
        const view = url.searchParams.get('view');
        const upiRev = url.searchParams.get('upi_review');
        const rawTab = String(url.searchParams.get('tab') || '').toLowerCase();
        const loggedOut = url.searchParams.get('logged_out') === '1';
        const reqRedir = String(url.searchParams.get('redirect') || '').trim();
        if (reqRedir && /^\/(?!\/|\\)/.test(reqRedir) && !/login|logout/i.test(reqRedir)) {
            return new Response(null, {
                status: 302,
                headers: {
                    location: new URL(reqRedir, url.origin).toString(),
                    'cache-control': 'no-store, private',
                },
            });
        }
        const stayOnAccount =
            stay === '1' ||
            view === 'profile' ||
            Boolean(upiRev) ||
            loggedOut ||
            ['orders', 'login', 'register', 'forgot'].includes(rawTab);
        if (!stayOnAccount) {
            const roleDest =
                session.userRole === 'wholesale'
                    ? '/wholesale.php'
                    : session.userRole === 'retailer'
                      ? '/retailer.php'
                      : session.userRole === 'reseller'
                        ? '/reseller.php'
                        : '';
            if (roleDest) {
                return new Response(null, {
                    status: 302,
                    headers: {
                        location: new URL(roleDest, url.origin).toString(),
                        'cache-control': 'no-store, private',
                    },
                });
            }
        }
    }
    const isPortalAuthorized =
        templateName === 'wholesale.html'
            ? session.isAdmin || session.userRole === 'wholesale'
            : templateName === 'retailer.html'
              ? session.isAdmin || session.userRole === 'retailer'
              : templateName === 'reseller.html'
                ? session.isAdmin || session.userRole === 'reseller'
                : true;
    const storefrontRole =
        session.storefrontRole ||
        (session.user
            ? session.user.type === 'wholesaler'
                ? 'wholesale'
                : session.user.type === 'retail'
                  ? 'customer'
                  : session.user.type
            : 'guest');
    const catalogRole =
        templateName === 'wholesale.html' && isPortalAuthorized
            ? 'wholesale'
            : templateName === 'retailer.html' && isPortalAuthorized
              ? 'retailer'
              : templateName === 'reseller.html' && isPortalAuthorized
                ? 'reseller'
                : storefrontRole;
    const isTradeRole = ['admin', 'retailer', 'wholesale'].includes(catalogRole);
    const excludeFullSet = !isTradeRole || templateName === 'reseller.html';
    const activeCatChannel = excludeFullSet ? 'reseller' : 'all';
    const isLightInfoPage =
        templateName === 'contact.html' ||
        templateName === 'privacy.html' ||
        templateName === 'shipping.html' ||
        templateName === 'terms.html';
    const needsCatalog = isPortalAuthorized && !isLightInfoPage;
    const needsBanners = templateName === 'index.html';

    // Single parallel batch: brand + template (cache-checked!) + public catalog (cached 30s w/ pre-serialized JSON) + banners + user data + theme + signing secret
    const [storeBrand, catalogData, bannerData, addrRes, personalLink, secret, themeStyleTag] =
        await Promise.all([
            getBrandIdentity(env),
            extraOptions.preloadedCatalog
                ? Promise.resolve(extraOptions.preloadedCatalog)
                : needsCatalog
                  ? getEdgePublicCatalog(env, {
                        userRole: catalogRole,
                        isAdmin: catalogRole === 'admin',
                        excludeFullSet,
                        activeCatChannel,
                    })
                  : Promise.resolve({
                        products: [],
                        taxonomy: { categories: [], available_categories: [], available_subcategories: [] },
                        activeIds: [],
                        catalogJson: '[]',
                        catsJson: '[]',
                        availCatsJson: '[]',
                        subsJson: '[]',
                        activeIdsJson: '[]',
                    }),
            needsBanners && env?.DB ? getEdgeLiveBanners(env).catch(() => null) : Promise.resolve(null),
            session.user
                ? env.DB.prepare('SELECT * FROM addresses WHERE customer_id = ? ORDER BY is_default DESC, id DESC')
                      .bind(session.user.id)
                      .all()
                      .catch(() => ({ results: [] }))
                : Promise.resolve({ results: [] }),
            session.user
                ? ensurePersonalLinkForUser(env, session.user, url.origin).catch(() => null)
                : Promise.resolve(null),
            getSigningSecret(env),
            renderThemeHeadInjection(env, url, session).catch(() => ''),
        ]);

    // Check isolate-cached prepared template BEFORE fetching raw HTML (0.00ms warm, avoids holding duplicate 300KB strings!)
    const prepKey = `${templateName}|${url.host}|${storeBrand?.name || "DT Brand's"}`;
    let prep = _sfPrepCache.get(prepKey);
    if (prep) {
        _sfPrepCache.delete(prepKey);
        _sfPrepCache.set(prepKey, prep);
    } else {
        const rawTemplate =
            extraOptions.preloadedTemplate !== undefined
                ? extraOptions.preloadedTemplate
                : await getEdgeTemplateText(env, url, templateName);
        if (rawTemplate === null) {
            return new Response('Storefront template not found.', { status: 404 });
        }
        prep = getPreparedStorefrontTemplate(templateName, rawTemplate, url, storeBrand);
    }

    const isSavedView = extraOptions.isSavedView === true;
    const savedAddresses = isSavedView ? [] : (addrRes.results || []);
    const products = catalogData.products;
    const activeProductIds = catalogData.activeIds;
    const liveCatalogJson = catalogData.catalogJson || safeJsonInline(products);
    const liveCatsJson = catalogData.catsJson || safeJsonInline(catalogData.taxonomy.categories || []);
    const liveAvailCatsJson = catalogData.availCatsJson || safeJsonInline(catalogData.taxonomy.available_categories || []);
    const liveSubsJson = catalogData.subsJson || safeJsonInline(catalogData.taxonomy.available_subcategories || []);
    const activeIdsJson = catalogData.activeIdsJson || safeJsonInline(activeProductIds);

    const csrfToken = isSavedView ? '' : await signToken({ sid: session.sid, exp: Date.now() + 86400000 }, secret);
    const csrfJson = safeJsonInline(csrfToken);
    const csrfEscaped = escapeHtml(csrfToken);
    const userPayload = isSavedView ? null : (session.user ? { ...session.user, role: storefrontRole } : null);
    const userJson = safeJsonInline(userPayload);
    const savedAddrsJson = safeJsonInline(savedAddresses);
    const roleJson = safeJsonInline(catalogRole);

    // Single-pass literal slot expansion on cached prepared template (zero regex backtracking, zero double-scan!)
    const pdpProduct = extraOptions.pdpProduct || null;
    const pdpVideos = Array.isArray(extraOptions.pdpVideos) ? extraOptions.pdpVideos : [];
    const isWholesaleUser = catalogRole === 'wholesale';
    const isWsStr = isWholesaleUser ? 'true' : 'false';
    const pdpMcq = pdpProduct ? Math.max(1, Number(pdpProduct.wholesaler_mcq || 1)) : 1;
    const pdpMcqStr = String(pdpMcq);

    // Build PDP SEO + JSON-LD + gallery HTML (only when rendering a PDP route)
    let pdpJson = '';
    let pdpVidsJson = '';
    let pdpName = '';
    let pdpDesc = '';
    let pdpCanonical = '';
    let pdpPosterAbs = '';
    let pdpPriceStr = '';
    let pdpJsonLd = '';
    let pdpImgs = [];
    let pdpHeroSlidesHtml = '';
    let pdpMainImg = '/assets/images/no-image.svg';
    let relCardsHtml = '';
    let relatedProdsLen = 0;

    if (pdpProduct) {
        pdpJson = safeJsonInline(pdpProduct);
        pdpVidsJson = safeJsonInline(pdpVideos);
        pdpName = String(pdpProduct.name || pdpProduct.title || "DT Brand's Product");
        const pdpDescRaw = String(pdpProduct.description || '').trim();
        pdpDesc = pdpDescRaw
            ? pdpDescRaw.slice(0, 160)
            : `${pdpName}${pdpProduct.category_name ? ' — ' + pdpProduct.category_name : ''} | DT Brand's Ethnic Luxury`;
        pdpCanonical = `${url.origin}/product/${encodeURIComponent(pdpProduct.slug || String(pdpProduct.id))}`;
        const rawPoster = String(pdpProduct.primary_image || pdpProduct.image || '/assets/images/no-image.svg').trim();
        pdpPosterAbs = /^https?:\/\//i.test(rawPoster)
            ? rawPoster
            : `${url.origin}${rawPoster.startsWith('/') ? '' : '/'}${rawPoster}`;
        pdpPriceStr = Number(pdpProduct.effective_price || pdpProduct.price || 0).toFixed(2);
        pdpJsonLd = safeJsonInline({
            '@context': 'https://schema.org/',
            '@type': 'Product',
            name: pdpName,
            image: [pdpPosterAbs],
            description: pdpDesc,
            sku: String(pdpProduct.sku || ''),
            brand: { '@type': 'Brand', name: "DT Brand's" },
            offers: {
                '@type': 'Offer',
                url: pdpCanonical,
                priceCurrency: 'INR',
                price: pdpPriceStr,
                availability: pdpProduct.in_stock === false ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
            },
        });
        pdpImgs =
            Array.isArray(pdpProduct.images) && pdpProduct.images.length > 0
                ? pdpProduct.images.map((u) => String(u || '').trim()).filter(Boolean)
                : [String(pdpProduct.image || '/assets/images/no-image.svg')];
        pdpMainImg = pdpImgs[0] || '/assets/images/no-image.svg';
        pdpHeroSlidesHtml = pdpImgs
            .map(
                (src, idx) =>
                    `<div class="pdp-slide" data-idx="${idx}"><img src="${escapeHtml(src)}" alt="${escapeHtml(pdpName)} - View ${idx + 1}" width="800" height="800" decoding="async"${idx === 0 ? ' fetchpriority="high"' : ' loading="lazy"'} /></div>`
            )
            .join('');
        const relatedProds = products
            .filter((p) => Number(p.id) !== Number(pdpProduct.id) && String(p.status || 'in_stock').toLowerCase() !== 'draft')
            .slice(0, 8);
        relatedProdsLen = relatedProds.length;
        relCardsHtml = relatedProds
            .map((rp) => {
                const rpPrice = Number(rp.effective_price || rp.price || rp.retail_price || 0);
                const rpMrp = Number(rp.old_price || rp.mrp || 0);
                const rpDisc = rpMrp > rpPrice && rpPrice > 0 ? Math.round(((rpMrp - rpPrice) / rpMrp) * 100) : 0;
                const rpImg = String(rp.image || rp.primary_image || '/assets/images/no-image.svg');
                const rpTitle = String(rp.title || rp.name || 'Saree');
                return `<a href="/product.php?id=${Number(rp.id)}" class="pdp-rel-card" data-product-id="${Number(rp.id)}"><div class="pdp-rel-img-wrap"><div class="pdp-rel-avail-tag"><span class="pdp-rel-avail-dot"></span><span>Available</span></div><img src="${escapeHtml(rpImg)}" alt="${escapeHtml(rpTitle)}" width="800" height="800" loading="lazy" decoding="async" /></div><div class="pdp-rel-body">${rpDisc > 0 ? `<div class="pdp-rel-cat-row"><span class="pdp-rel-disc-pill">${rpDisc}% OFF</span></div>` : ''}<h3 class="pdp-rel-title">${escapeHtml(rpTitle)}</h3><div class="pdp-rel-price-row"><span class="pdp-rel-price">₹${rpPrice.toLocaleString('en-IN')}</span>${rpMrp > rpPrice ? `<span class="pdp-rel-mrp">₹${rpMrp.toLocaleString('en-IN')}</span>` : ''}</div></div></a>`;
            })
            .join('');
    }

    // Build head injection payload BEFORE the single-pass expansion (zero extra </head> scan!)
    const hasMetaCsrf = prep.hasMetaCsrf;
    const pdpBootstrapLines = pdpProduct
        ? `window.currentProductData = ${pdpJson};
window.currentPdpProduct = window.currentProductData;
window.pdpVideosData = ${pdpVidsJson};
window.totalSlidesCount = ${Math.max(1, pdpImgs.length)};`
        : '';

    const hydrationScript = `${hasMetaCsrf ? '' : `<meta name="csrf-token" content="${csrfEscaped}" />\n`}<script>
window.DT_CSRF_TOKEN = ${csrfJson};
window.DT_CURRENT_USER = ${userJson};
window.DT_LOGGED_USER = ${userJson};
window.DT_CUSTOMER_PROFILE = ${userJson};
window.DT_SAVED_ADDRESSES = ${savedAddrsJson};
window.DT_PERSONAL_LINK = ${safeJsonInline(personalLink)};
window.b2bAccessRequired = ${!isPortalAuthorized ? 'true' : 'false'};
window.currentUserRole = ${roleJson};
window.isWholesaleUser = ${isWsStr};
window.wholesalerMcq = ${pdpMcqStr};
(function(){var f=window.fetch;if(!f||f.__dtStoreCsrfPatched)return;var w=function(u,o){var isReq=typeof Request!=="undefined"&&u instanceof Request;var s=typeof u==="string"?u:(u&&u.url)||"";var m=String((o&&o.method)||(isReq&&u.method)||"GET").toUpperCase();if(s.indexOf("/api/")!==-1&&m!=="GET"&&m!=="HEAD"){o=Object.assign({},o||{});var h=new Headers(o.headers||(isReq?u.headers:{}));var tk=window.DT_CSRF_TOKEN||(document.querySelector('meta[name="csrf-token"]')||{}).content||window.DT_ADMIN_CSRF_TOKEN||"";if(!h.has("X-CSRF-Token")&&tk)h.set("X-CSRF-Token",tk);o.headers=h;if(!o.credentials)o.credentials="same-origin";}return f.call(this,u,o);};w.__dtStoreCsrfPatched=true;window.fetch=w;})();
try {
    if (window.DT_CURRENT_USER) {
        localStorage.setItem('dtbrands_user', JSON.stringify(window.DT_CURRENT_USER));
    } else {
        localStorage.removeItem('dtbrands_user');
    }
} catch (e) {}
window.shopProductsData = ${liveCatalogJson};
window.allProducts = window.shopProductsData;
window.products = window.allProducts;
window.catalogProducts = window.allProducts;
window.allCategories = ${liveCatsJson};
window.allAvailableCategories = ${liveAvailCatsJson};
window.allSubCategories = ${liveSubsJson};
${pdpBootstrapLines}
</script>`;

    // Edge SSR live D1 banners & announcements (already fetched in parallel above!)
    let ssrLiveScript = '';
    let ssrHeroPreloadUrl = '';
    let heroTrackHtml = '';
    let heroIndHtml = '';
    let heroEmpty = false;
    if (templateName === 'index.html' && bannerData && prep.hasHeroSlider) {
        try {
            const liveBanners = bannerData.banners || [];
            const liveAnnouncements = bannerData.announcements || [];
            const isVidUrl = (u) => /\.(mp4|webm|mov|m4v|ogv|ogg)(\?|#|$)/i.test(String(u || ''));
            const safeUrl = (u, fb = '/shop') => {
                const s = String(u || '').trim();
                if (!s) return fb;
                return (s.startsWith('/') && !s.startsWith('//') && !s.startsWith('/\\')) || /^https?:\/\//i.test(s) || s.startsWith('#') ? s : fb;
            };
            const heroSlides = liveBanners.filter((b) => {
                const p = String(b.placement || 'hero').toLowerCase();
                return p === 'hero' || p === 'slider' || p === '';
            });
            if (heroSlides.length === 0) {
                heroEmpty = true;
            } else {
                heroTrackHtml = heroSlides
                    .map((b, idx) => {
                        const deskImg = b.image_url || b.image || '/assets/images/product1.webp';
                        const expVid = b.video_url || '';
                        const mediaUrl = expVid && isVidUrl(expVid) ? expVid : deskImg;
                        const isVid = isVidUrl(mediaUrl) || String(b.media_type || '').toLowerCase() === 'video';
                        const posterAttr = isVid && deskImg && !isVidUrl(deskImg) ? ` poster="${escapeHtml(deskImg)}"` : '';
                        const badge = b.badge_text || b.badge || '';
                        const title = b.title || "DT Brand's";
                        const sub = b.subtitle || '';
                        const ctaText = b.button_text || b.cta_text || 'Explore Collection';
                        const ctaLink = safeUrl(b.link_url || b.cta_link || b.cta_url, '/shop');
                        const tag = idx === 0 ? 'h1' : 'h2';
                        if (idx === 0 && !isVid && mediaUrl) ssrHeroPreloadUrl = mediaUrl;
                        const mediaHtml = isVid
                            ? `<video src="${escapeHtml(mediaUrl)}"${posterAttr} class="coyu-video-bg"${idx === 0 ? ' autoplay preload="auto"' : ' preload="metadata"'} muted playsinline webkit-playsinline loop style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 20%;display:block;opacity:1;background:#0f0d0a;"></video>`
                            : `<img src="${escapeHtml(mediaUrl)}" alt="${escapeHtml(title)}" class="coyu-video-poster" decoding="async"${idx === 0 ? ' fetchpriority="high"' : ' loading="lazy" fetchpriority="low"'} style="object-position:top center;" />`;
                        const partnerTarget = /^\/reseller(?:\.php)?(?:[?#]|$)/i.test(ctaLink)
                            ? 'reseller'
                            : /^\/wholesale(?:\.php)?(?:[?#]|$)/i.test(ctaLink)
                              ? 'wholesale'
                              : '';
                        const effectiveCtaLink = partnerTarget
                            ? `/account.php?tab=login&redirect=${encodeURIComponent(partnerTarget === 'wholesale' ? '/wholesale.php' : '/reseller.php')}`
                            : ctaLink;
                        const partnerAttrs = partnerTarget
                            ? ` data-partner-cta="${partnerTarget}" onclick="return window.dtGoPartnerPortal ? window.dtGoPartnerPortal(event, '${partnerTarget}') : true;"`
                            : '';
                        return `<div class="coyu-video-slide${idx === 0 ? ' active' : ''}" data-slide-index="${idx}"><div class="coyu-video-slide-media">${mediaHtml}</div><div class="coyu-video-overlay"></div><div class="coyu-slide-content">${badge ? `<span class="coyu-slide-badge">${escapeHtml(badge)}</span>` : ''}<${tag} class="coyu-slide-slogan">${escapeHtml(title)}</${tag}>${sub ? `<p class="coyu-slide-sub">${escapeHtml(sub)}</p>` : ''}<div class="coyu-slide-cta-row"><a href="${escapeHtml(effectiveCtaLink)}" class="coyu-slide-cta-primary"${partnerAttrs}><span>${escapeHtml(ctaText)}</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></a></div></div></div>`;
                    })
                    .join('');
                heroIndHtml = heroSlides
                    .map(
                        (_b, idx) =>
                            `<div class="coyu-indicator-bar${idx === 0 ? ' active' : ''}" data-index="${idx}"><div class="coyu-indicator-fill"></div></div>`
                    )
                    .join('');
            }
            ssrLiveScript = `<script>window.DT_SSR_LIVE_CONTENT=${safeJsonInline({ banners: liveBanners, announcements: liveAnnouncements })};</script>`;
        } catch {
            /* keep static fallback if D1 unavailable */
        }
    }

    // Reuse pre-extracted prep.staticProductIds + already-fetched activeProductIds (0 full-HTML scan & 0 duplicate D1 query!)
    let ssrProdGuard = '';
    {
        const activeSet = new Set(activeProductIds);
        const staleSelectors = [];
        for (const sid of prep.staticProductIds) {
            if (!activeSet.has(sid)) staleSelectors.push(`[data-product-id="${sid}"]`);
        }
        if (activeProductIds.length === 0) {
            staleSelectors.push('#productsGrid .product-card', '#homeDealsGrid .home-deal-card');
        }
        const staleCss =
            staleSelectors.length > 0
                ? `<style id="dtStaleProdGuard">${staleSelectors.join(',')}{display:none!important;}</style>`
                : '';
        ssrProdGuard = `<script>window.DT_LIVE_ACTIVE_PRODUCT_IDS=${activeIdsJson};window.DT_LIVE_CATALOG_META={complete:true,scope:"public_catalog",count:${activeProductIds.length}};window.DT_WISHLIST_SCOPE="product";</script>${staleCss}`;
    }

    const lcpPreloadUrl =
        (pdpProduct && (pdpProduct.primary_image || (Array.isArray(pdpProduct.images) && pdpProduct.images[0]))) ||
        ssrHeroPreloadUrl ||
        '';
    const lcpPreloadTag =
        lcpPreloadUrl && /^(\/|https?:\/\/)/i.test(String(lcpPreloadUrl))
            ? `<link rel="preload" as="image" href="${escapeHtml(String(lcpPreloadUrl))}" fetchpriority="high">`
            : '<link rel="preload" as="image" href="/assets/images/logo.webp">';

    const pwaHeadTags = [
        !prep.hasFontsPreconnect
            ? '<link rel="dns-prefetch" href="https://fonts.googleapis.com"><link rel="dns-prefetch" href="https://fonts.gstatic.com"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
            : '<link rel="dns-prefetch" href="https://fonts.googleapis.com"><link rel="dns-prefetch" href="https://fonts.gstatic.com">',
        lcpPreloadTag,
        !prep.hasManifestLink ? '<link rel="manifest" href="/manifest.json?v=5">' : '',
        !prep.hasThemeColor ? '<meta name="theme-color" content="#14110E">' : '',
        !prep.hasAppleTouchIcon ? '<link rel="apple-touch-icon" href="/assets/images/icon-192.png?v=3">' : '',
        !prep.hasAppleMobileCapable
            ? '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">'
            : '',
    ]
        .filter(Boolean)
        .join('\n');

    const storeBrandJson = JSON.stringify(storeBrand).replace(/</g, '\\u003c');
    const headInjectPayload = `<script>window.DT_BRAND=${storeBrandJson};</script>\n${pwaHeadTags}\n${prep.promotedHeaderCss}\n${themeStyleTag}\n${hydrationScript}\n${ssrLiveScript}\n${ssrProdGuard}`;

    // Single-pass expansion for ALL template slots + </head> injection!
    let html = prep.html.replace(SF_SLOT_RE, (tok) => {
        switch (tok) {
            case '__DT_SF_HEAD_INJECT__':
                return headInjectPayload;
            case '__DT_SF_META_CSRF__':
                return csrfEscaped;
            case '__DT_SF_CSRF__':
                return csrfJson;
            case '__DT_SF_LOGGED_USER__':
            case '__DT_SF_CUST_PROFILE__':
            case '__DT_SF_CURR_USER__':
                return userJson;
            case '__DT_SF_SAVED_ADDRS__':
                return savedAddrsJson;
            case '__DT_SF_ROLE__':
                return roleJson;
            case '__DT_SF_IS_WS__':
                return isWsStr;
            case '__DT_SF_WS_MCQ__':
                return pdpMcqStr;
            case '__DT_SF_CATS__':
                return liveCatsJson;
            case '__DT_SF_SUBCATS__':
                return liveSubsJson;
            case '__DT_SF_WS_CAT_DATA__':
                return liveCatalogJson;
            default:
                return tok;
        }
    });

    if (pdpProduct) {
        const pdpTplOldTitle = prep.pdpTplOldTitle;
        const pdpNameEsc = escapeHtml(pdpName);
        const pdpDescEsc = escapeHtml(pdpDesc);
        const pdpCanEsc = escapeHtml(pdpCanonical);
        const pdpImgEsc = escapeHtml(pdpPosterAbs);
        const pdpMainImgEsc = escapeHtml(pdpMainImg);
        html = html
            .replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${pdpNameEsc} — DT Brand's | Ethnic Luxury</title>`)
            .replace(/<meta\s+name=["']description["'][^>]*>/i, () => `<meta name="description" content="${pdpDescEsc}" />`)
            .replace(/<link\s+rel=["']canonical["'][^>]*>/i, () => `<link rel="canonical" href="${pdpCanEsc}" />`)
            .replace(/<meta\s+property=["']og:title["'][^>]*>/i, () => `<meta property="og:title" content="${pdpNameEsc}" />`)
            .replace(/<meta\s+property=["']og:description["'][^>]*>/i, () => `<meta property="og:description" content="${pdpDescEsc}" />`)
            .replace(/<meta\s+property=["']og:image["'][^>]*>/i, () => `<meta property="og:image" content="${pdpImgEsc}" />`)
            .replace(/<meta\s+property=["']og:url["'][^>]*>/i, () => `<meta property="og:url" content="${pdpCanEsc}" />`)
            .replace(/<meta\s+property=["']product:price:amount["'][^>]*>/i, () => `<meta property="product:price:amount" content="${escapeHtml(pdpPriceStr)}" />`)
            .replace(/<script\s+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/i, () => `<script type="application/ld+json">${pdpJsonLd}</script>`)
            .replace(
                /window\.currentProductData\s*=\s*[\s\S]*?window\.currentPdpProduct\s*=\s*window\.currentProductData\s*;/,
                () => `window.currentProductData = ${pdpJson};\nwindow.currentPdpProduct = window.currentProductData;`
            )
            .replace(/window\.pdpVideosData\s*=\s*\[[^\r\n]*\];/, () => `window.pdpVideosData = ${pdpVidsJson};`)
            .replace(/window\.totalSlidesCount\s*=\s*\d+\s*;/, () => `window.totalSlidesCount = ${Math.max(1, pdpImgs.length)};`)
            .replace(
                /<div class="pdp-slider-track" id="pdpSliderTrack">[\s\S]*?<\/div>\s*(?=<div class="pdp-slide-counter")/i,
                () => `<div class="pdp-slider-track" id="pdpSliderTrack">${pdpHeroSlidesHtml}</div>\n`
            )
            .replace(
                /<div class="pdp-slide-counter" id="pdpSlideCounter">[\s\S]*?<\/div>/i,
                () => `<div class="pdp-slide-counter" id="pdpSlideCounter">1 / ${pdpImgs.length}</div>`
            )
            .replace(/(<img\b[^>]*id="pdpWaModalImg"[^>]*src=")[^"]*(")/i, (_m, a, b) => `${a}${pdpMainImgEsc}${b}`)
            .replace(/(<img\b[^>]*src=")[^"]*("[^>]*id="pdpWaModalImg")/i, (_m, a, b) => `${a}${pdpMainImgEsc}${b}`)
            .replace(/<h1\s+class="pdp-title">[\s\S]*?<\/h1>/i, () => `<h1 class="pdp-title">${pdpNameEsc}</h1>`)
            .replace(/<span\s+class="current">[\s\S]*?<\/span>/i, () => `<span class="current">${pdpNameEsc}</span>`)
            .replace(/<div\s+class="pdp-wa-modal-name">[\s\S]*?<\/div>/i, () => `<div class="pdp-wa-modal-name">${pdpNameEsc}</div>`)
            .replace(/<span\s+class="pdp-lightbox-title">[\s\S]*?<\/span>/i, () => `<span class="pdp-lightbox-title">${pdpNameEsc}</span>`);
        if (pdpTplOldTitle && pdpTplOldTitle.length >= 6 && pdpTplOldTitle !== pdpName) {
            html = html.replaceAll(`name: "${pdpTplOldTitle}"`, () => `name: ${safeJsonInline(pdpName)}`);
            html = html.replaceAll(pdpTplOldTitle, () => pdpNameEsc);
        }
        if (relatedProdsLen === 0) {
            html = html
                .replace(
                    /<section\s+class="pdp-bottom-section"\s+id="pdpRelatedSection">/i,
                    '<section class="pdp-bottom-section" id="pdpRelatedSection" style="display:none;">'
                )
                .replace(
                    /<div class="pdp-rel-track" id="pdpRelTrack">[\s\S]*?<\/div>(?=\s*<\/div>\s*<div class="pdp-rel-dots")/i,
                    () => '<div class="pdp-rel-track" id="pdpRelTrack"></div>'
                );
        } else {
            html = html.replace(
                /<div class="pdp-rel-track" id="pdpRelTrack">[\s\S]*?<\/div>(?=\s*<\/div>\s*(?:<div class="pdp-rel-dots"|<\/section>))/i,
                () => `<div class="pdp-rel-track" id="pdpRelTrack">${relCardsHtml}</div>`
            );
        }
    }

    if (templateName === 'index.html' && bannerData && prep.hasHeroSlider) {
        if (heroEmpty) {
            html = html.replace(
                /<section\s+class="coyu-hero-video-section"/i,
                '<section class="coyu-hero-video-section" style="display:none;"'
            );
        } else if (heroTrackHtml) {
            const prevHtml = html;
            html = html.replace(
                /<div class="coyu-video-track">[\s\S]*?(?=<button\b[^>]*class=["'][^"']*coyu-slider-arrow\b)/i,
                () => `<div class="coyu-video-track">${heroTrackHtml}</div>`
            );
            if (html !== prevHtml) {
                html = html.replace(/(<div\b[^>]*id="coyuHeroVideoSlider"[^>]*)(>)/i, '$1 data-dt-ssr-hero="1"$2');
            }
            html = html.replace(
                /<div class="coyu-slider-indicators">[\s\S]*?<\/div>(?=\s*<\/div>\s*<\/div>\s*<\/section>)/i,
                () => `<div class="coyu-slider-indicators">${heroIndHtml}</div>`
            );
        }
    }
    if (isSavedView) {
        html = injectBeforeFirstTag(
            html,
            '</head>',
            '<meta name="dt-saved-view" content="1"><script>window.DT_SAVED_VIEW=true;window.DT_LOGGED_USER=null;window.DT_AUTH_USER=null;window.DT_CURRENT_USER=null;window.DT_CSRF_TOKEN="";</script>'
        );
        html = injectBeforeLastTag(html, '</body>', '<script src="/assets/js/dt-saved-view.js?v=v4d" defer></script>');
    }

    // Inject live D1 B2B portal data immediately before portal JS controllers load (never on saved guest views)
    const b2bScript = isSavedView ? '' : await buildB2bHydrationScript(url, env, session, templateName, savedAddresses, personalLink);
    if (b2bScript) {
        const b2bScriptMarker =
            templateName === 'wholesale.html'
                ? '<script src="/assets/js/wholesale.js'
                : templateName === 'retailer.html'
                  ? '<script src="/assets/js/retailer.js'
                  : '<script src="/assets/js/reseller.js';
        if (html.includes(b2bScriptMarker)) {
            html = injectBeforeFirstTag(html, b2bScriptMarker, b2bScript);
        } else if (html.toLowerCase().includes('</body>')) {
            html = injectBeforeFirstTag(html, '</body>', b2bScript);
        }
    }

    if (!isSavedView) {
        html = applyServerSideInitialTab(html, templateName, url);
    }

    const isB2bPortalPage =
        templateName === 'reseller.html' ||
        templateName === 'retailer.html' ||
        templateName === 'wholesale.html';
    const headers = new Headers();
    headers.set('content-type', 'text/html; charset=utf-8');
    headers.set(
        'cache-control',
        isSavedView
            ? 'no-store'
            : isB2bPortalPage
              ? 'no-store, no-cache, must-revalidate, private'
              : isLightInfoPage && !session.user && !session.sidNew
                ? 'public, max-age=60, stale-while-revalidate=600'
                : 'private, no-cache, must-revalidate'
    );
    if (isB2bPortalPage) {
        headers.set('pragma', 'no-cache');
        headers.set('x-robots-tag', 'noindex, nofollow, noarchive');
        headers.set('permissions-policy', 'camera=(self), microphone=(), geolocation=()');
        headers.set(
            'content-security-policy',
            "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'"
        );
    }
    headers.set('x-content-type-options', 'nosniff');
    headers.set('x-frame-options', 'SAMEORIGIN');
    headers.set('referrer-policy', 'strict-origin-when-cross-origin');
    headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
    headers.set('x-dt-edge', 'cloudflare-workers-d1-kv');
    if (isSavedView) {
        headers.set('x-dt-pwa-saved-view', '1');
        headers.set('x-dt-saved-view-ts', new Date().toISOString());
    } else if (session.sidNew) {
        headers.append('set-cookie', buildCookieHeader(SID_COOKIE, session.sid, 86400 * 30, true));
    }

    const statusCode = Number(extraOptions.statusCode || 200);
    return new Response(html, { status: statusCode, headers });
}

async function handleSitemap(url, env) {
    const [prodRes, catRes] = await Promise.all([
        env.DB.prepare("SELECT id, slug FROM products WHERE status != 'draft' ORDER BY id ASC").all(),
        env.DB.prepare("SELECT slug FROM categories WHERE status = 'active' ORDER BY display_order ASC").all(),
    ]);
    const origin = url.origin;

    const urls = [
        '/',
        '/shop',
        '/wholesale',
        '/reseller',
        '/retailer',
        '/about-us',
        '/contact',
        '/track',
        '/privacy',
        '/shipping',
        '/terms',
        ...(catRes.results || []).map((c) => `/shop?category=${encodeURIComponent(c.slug)}`),
        ...(prodRes.results || []).map((p) => `/product.php?id=${p.id}`),
    ];

    const xml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...urls.map((u) => `  <url><loc>${origin}${u}</loc></url>`),
        '</urlset>',
    ].join('\n');

    return new Response(xml, {
        status: 200,
        headers: { 'content-type': 'application/xml; charset=utf-8' },
    });
}

async function handleProductPage(url, env, session, extraOpts = {}) {
    const path = url.pathname;
    const rawId = (url.searchParams.get('id') || '').trim();
    const idParam = /^\d+$/.test(rawId) ? Number(rawId) : 0;
    const slugParam = path.startsWith('/product/')
        ? decodeURIComponent(path.slice('/product/'.length)).replace(/^\/+|\/+$/g, '')
        : (url.searchParams.get('slug') || '').trim();
    const skuParam = (url.searchParams.get('sku') || '').trim();

    if (!rawId && !slugParam && !skuParam) {
        return Response.redirect(new URL('/shop.php', url.origin).toString(), 302);
    }

    const pdpRole = session.storefrontRole || (session.user ? session.user.type : 'guest');
    const isTradeRole = session.isAdmin || ['retailer', 'wholesale'].includes(pdpRole);
    const excludeFullSet = !isTradeRole;
    const activeCatChannel = excludeFullSet ? 'reseller' : 'all';
    const catPromise = getEdgePublicCatalog(env, {
        userRole: pdpRole,
        isAdmin: Boolean(session.isAdmin),
        excludeFullSet,
        activeCatChannel,
    }).catch(() => ({
        products: [],
        taxonomy: { categories: [], available_categories: [], available_subcategories: [] },
        activeIds: [],
    }));

    const prodPromise = skuParam
        ? env.DB.prepare('SELECT * FROM products WHERE LOWER(sku) = LOWER(?) LIMIT 1').bind(skuParam).first()
        : slugParam
          ? env.DB.prepare('SELECT * FROM products WHERE LOWER(slug) = LOWER(?) LIMIT 1').bind(slugParam).first()
          : idParam > 0
            ? env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(idParam).first()
            : Promise.resolve(null);

    const [prodRow, catalogData] = await Promise.all([prodPromise, catPromise]);

    const isDraft = prodRow && String(prodRow.status || '').toLowerCase() === 'draft';
    if (!prodRow || (isDraft && !session.isAdmin)) {
        return new Response(
            `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Product Not Found — DT Brand's</title><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Inter:wght@500;600;700&display=swap" rel="stylesheet" media="print" onload="this.media='all'"></head><body style="font-family:'Inter','Plus Jakarta Sans',sans-serif;-webkit-font-smoothing:antialiased;text-align:center;padding:60px 20px;background:#FAF5E8;color:#111827;"><div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1.5px solid #E5DEC9;border-radius:16px;padding:32px 24px;box-shadow:0 12px 32px rgba(24,21,18,0.08);"><h1 style="font-family:'Cinzel',serif;margin:0 0 10px;color:#111827;">Product Not Found</h1><p style="color:#64748B;margin:0 0 22px;line-height:1.5;">This item is currently unavailable or has been removed from our catalogue.</p><div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;"><a href="/shop.php" style="display:inline-flex;align-items:center;padding:10px 20px;border-radius:10px;background:linear-gradient(135deg,#B8860B 0%,#D4AF37 50%,#E6CA65 100%);border:1px solid #8A681F;color:#111827;font-weight:800;text-decoration:none;">Browse Collection</a><a href="/" style="display:inline-flex;align-items:center;padding:10px 20px;border-radius:10px;background:#FAF5E8;border:1px solid #D4AF37;color:#705114;font-weight:700;text-decoration:none;">Back to Home</a></div></div></body></html>`,
            { status: 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }
        );
    }

    const pdpProduct = normalizeProduct(prodRow, pdpRole);
    const pid = Number(pdpProduct.id);
    const tplName = pid >= 1 && pid <= 8 ? `product-${pid}.html` : 'product-1.html';

    // Run product enrichment & HTML template fetch in parallel; reuse edge-cached catalogData for recommendations (0 extra D1 query!)
    const [, rawTemplate] = await Promise.all([
        enrichEdgeProducts(env, [pdpProduct], pdpRole, false, new Map([[Number(prodRow.id), prodRow]])),
        getEdgeTemplateText(env, url, tplName),
    ]);
    pdpProduct.recommendations = (catalogData?.products || [])
        .filter((p) => Number(p.id) !== pid && String(p.status || 'in_stock').toLowerCase() !== 'draft')
        .slice(0, 12);

    const isFullSetGate = pdpProduct.selling_type === 'full_set' && !isTradeRole;
    if (isFullSetGate) {
        pdpProduct.is_purchasable = false;
        pdpProduct.b2b_restricted = true;
    }

    const pdpVideos = [];
    for (const v of pdpProduct.videos || []) {
        const s = String(v || '').trim();
        if (s) pdpVideos.push({ kind: 'video', src: s });
    }
    for (const e of pdpProduct.embeds || []) {
        const s = String(e || '').trim();
        if (s) pdpVideos.push({ kind: 'embed', src: s });
    }

    return servePageTemplate(url, env, session, tplName, {
        pdpProduct,
        pdpVideos,
        preloadedCatalog: catalogData,
        preloadedTemplate: rawTemplate,
        isSavedView: extraOpts.isSavedView === true,
        statusCode: isFullSetGate ? 403 : 200,
    });
}

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const path = url.pathname;

        console.log(JSON.stringify({ event: 'request', method: request.method, path }));

        try {
            // 1. Storefront static assets, favicon & robots.txt
            if (path === '/favicon.ico') {
                return env.ASSETS.fetch(new Request(new URL('/assets/images/logo.png', url.origin), { method: 'GET' }));
            }
            if (path === '/sw.js') {
                const swRes = await env.ASSETS.fetch(request);
                const swText = await swRes.text();
                return new Response(swText, {
                    status: swRes.ok ? 200 : 404,
                    headers: {
                        'content-type': 'application/javascript; charset=utf-8',
                        'service-worker-allowed': '/',
                        'cache-control': 'no-cache, must-revalidate',
                    },
                });
            }
            if (path === '/manifest.json') {
                const mRes = await env.ASSETS.fetch(request);
                const mHeaders = new Headers(mRes.headers);
                mHeaders.set('cache-control', 'public, max-age=300, stale-while-revalidate=600');
                return new Response(mRes.body, { status: mRes.status, headers: mHeaders });
            }
            if (path.startsWith('/assets/')) {
                const acceptHeader = String(request.headers.get('accept') || '');
                const webpCandidate = path.match(/^\/assets\/images\/(logo|brand-logo|product[1-8]|hero-banner|hero-banner-mobile|banner-wholesale)\.png$/i);
                let assetReq = request;
                let servedWebp = false;
                if (webpCandidate && acceptHeader.includes('image/webp')) {
                    const webpUrl = new URL(`/assets/images/${webpCandidate[1]}.webp`, url.origin);
                    webpUrl.search = url.search;
                    const wRes = await env.ASSETS.fetch(new Request(webpUrl.toString(), { method: request.method }));
                    if (wRes.ok) {
                        const wHeaders = new Headers(wRes.headers);
                        wHeaders.set('content-type', 'image/webp');
                        wHeaders.set('vary', 'Accept');
                        wHeaders.set(
                            'cache-control',
                            url.searchParams.has('v')
                                ? 'public, max-age=31536000, immutable'
                                : 'public, max-age=604800, stale-while-revalidate=2592000'
                        );
                        return new Response(wRes.body, { status: wRes.status, headers: wHeaders });
                    }
                    servedWebp = false;
                }
                const aRes = await env.ASSETS.fetch(assetReq);
                const aHeaders = new Headers(aRes.headers);
                const hasVer = url.searchParams.has('v');
                const isStaticImg = /\.(?:webp|png|jpg|jpeg|svg|gif|ico|woff2?)$/i.test(path);
                if (webpCandidate && !servedWebp) aHeaders.set('vary', 'Accept');
                aHeaders.set(
                    'cache-control',
                    hasVer
                        ? 'public, max-age=31536000, immutable'
                        : isStaticImg
                          ? 'public, max-age=604800, stale-while-revalidate=2592000'
                          : 'public, max-age=3600, stale-while-revalidate=86400'
                );
                return new Response(aRes.body, { status: aRes.status, headers: aHeaders });
            }
            if (path === '/robots.txt') {
                const res = await env.ASSETS.fetch(request);
                const text = rewriteOriginUrls(await res.text(), url);
                return new Response(text, {
                    status: 200,
                    headers: { 'content-type': 'text/plain; charset=utf-8' },
                });
            }

            // 2. Cloud Storage public media delivery (/media/<key>) with HTTP Range (206) streaming
            if (path.startsWith('/media/')) {
                let fileKey = '';
                try {
                    fileKey = decodeURIComponent(path.slice('/media/'.length));
                } catch (_e) {
                    return jsonResponse({ success: false, message: 'Invalid media key.' }, 400);
                }
                if (!fileKey || fileKey.includes('..') || fileKey.startsWith('/')) {
                    return jsonResponse({ success: false, message: 'Media key is required.' }, 400);
                }
                // Security: Never expose D1 backups, private docs, or KYC uploads publicly under /media/*
                if (/^(backups|private|kyc)\//i.test(fileKey)) {
                    return jsonResponse({ success: false, message: 'Forbidden.' }, 403);
                }
                const isReturnEvidence = /^returns\//i.test(fileKey);
                if (isReturnEvidence) {
                    const mSession = await getSessionContext(request, env);
                    if (!mSession?.isAdmin) {
                        if (!mSession?.user) {
                            return jsonResponse({ success: false, message: 'Sign in required.' }, 401);
                        }
                        const parts = fileKey.split('/');
                        const ordFolder = String(parts[1] || '').trim().toUpperCase();
                        if (!ordFolder) {
                            return jsonResponse({ success: false, message: 'Forbidden.' }, 403);
                        }
                        const ordRow = await env.DB.prepare(
                            'SELECT id, customer_id, customer_phone, payment_method, session_id FROM orders WHERE UPPER(order_number) = ? LIMIT 1'
                        )
                            .bind(ordFolder)
                            .first()
                            .catch(() => null);
                        if (!ordRow) {
                            return jsonResponse({ success: false, message: 'Not found.' }, 404);
                        }
                        const uPhone = normalizePhone10(mSession.user.phone);
                        const isOwner = isDirectUpi(ordRow.payment_method)
                            ? ownsPayment(mSession, ordRow)
                            : Number(ordRow.customer_id) === Number(mSession.user.id) ||
                              (uPhone.length === 10 && normalizePhone10(ordRow.customer_phone) === uPhone);
                        if (!isOwner) {
                            return jsonResponse({ success: false, message: 'Forbidden.' }, 403);
                        }
                    }
                }
                const isHead = request.method === 'HEAD';
                const rangeHeader = request.headers.get('range');
                // Fast Cloudflare Edge Cache for full non-Range public photo GETs (never edge-cache private return evidence)
                const isVideoExt = /\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(fileKey);
                const edgeCache =
                    !isReturnEvidence && !isHead && !rangeHeader && !isVideoExt && typeof caches !== 'undefined' && caches.default
                        ? caches.default
                        : null;
                if (edgeCache) {
                    const cachedEdge = await edgeCache.match(request).catch(() => null);
                    if (cachedEdge) return cachedEdge;
                }
                const obj = await readCloudObjectRange(env, fileKey, rangeHeader, isHead);
                if (!obj) {
                    return new Response('Media object not found.', { status: 404 });
                }
                if (obj.status === 416) {
                    return new Response(null, {
                        status: 416,
                        headers: {
                            'content-range': obj.contentRange || 'bytes */0',
                            'accept-ranges': 'bytes',
                            'x-content-type-options': 'nosniff',
                        },
                    });
                }
                const rawType = String(obj.contentType || 'application/octet-stream')
                    .split(';')[0]
                    .trim()
                    .toLowerCase();
                const safeInlineMedia = new Set([
                    'image/png',
                    'image/jpeg',
                    'image/jpg',
                    'image/webp',
                    'image/gif',
                    'image/avif',
                    'video/mp4',
                    'video/webm',
                    'video/quicktime',
                ]);
                const isSafeInline = safeInlineMedia.has(rawType);
                const baseName =
                    fileKey
                        .split('/')
                        .pop()
                        .replace(/[^a-zA-Z0-9._-]/g, '_') || 'download';
                const headers = {
                    'content-type': isSafeInline ? rawType : 'application/octet-stream',
                    'cache-control': isReturnEvidence
                        ? 'private, max-age=3600'
                        : 'public, max-age=31536000, immutable',
                    'accept-ranges': 'bytes',
                    'x-content-type-options': 'nosniff',
                };
                if (Number(obj.contentLength) >= 0) {
                    headers['content-length'] = String(obj.contentLength);
                }
                if (obj.contentRange) {
                    headers['content-range'] = obj.contentRange;
                }
                if (!isSafeInline) {
                    headers['content-disposition'] = `attachment; filename="${baseName}"`;
                    headers['content-security-policy'] = "default-src 'none'; sandbox";
                }
                const mediaRes = new Response(isHead ? null : obj.body, {
                    status: obj.status || 200,
                    headers,
                });
                if (edgeCache && (obj.status || 200) === 200 && rawType.startsWith('image/')) {
                    if (ctx && typeof ctx.waitUntil === 'function') {
                        ctx.waitUntil(edgeCache.put(request, mediaRes.clone()).catch(() => null));
                    }
                }
                return mediaRes;
            }

            // 3. Edge Health Probes
            if (path === '/_worker/health' || path === '/health.php') {
                const session = await getSessionContext(request, env);
                if (!session?.isAdmin) {
                    return jsonResponse({
                        ok: true,
                        success: true,
                        status: 'healthy',
                        service: 'dt-brands-cloudflare-storefront',
                    });
                }
                const [prodRow, tblRow] = await Promise.all([
                    env.DB.prepare('SELECT COUNT(*) AS cnt FROM products').first(),
                    env.DB.prepare(
                        "SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'sqlite_%'"
                    ).first(),
                ]);
                let kvReady = false;
                if (env.KV) {
                    try {
                        await env.KV.get('health:ping');
                        kvReady = true;
                    } catch {
                        kvReady = false;
                    }
                }
                return jsonResponse({
                    ok: true,
                    success: true,
                    status: 'healthy',
                    service: 'dt-brands-cloudflare-storefront',
                    database: 'cloudflare-d1',
                    tables: Number(tblRow?.cnt || 0),
                    products: Number(prodRow?.cnt || 0),
                    kv_ready: kvReady,
                    services: getStorageStatus(env),
                });
            }

            // 4. Dynamic Sitemap from D1
            if (path === '/sitemap.xml' || path === '/sitemap.php') {
                return handleSitemap(url, env);
            }

            // Fast-path static admin assets before session parsing
            if (path.startsWith('/admin/') && ADMIN_STATIC_EXT_RE.test(path)) {
                return env.ASSETS.fetch(request);
            }

            // Fast-path Meta WhatsApp webhook GET/HEAD verification before heavy schema/session init
            if (
                (request.method === 'GET' || request.method === 'HEAD') &&
                (path === '/api/webhooks/whatsapp.php' ||
                    path === '/api/webhooks/whatsapp.php/' ||
                    path === '/api/webhooks/whatsapp' ||
                    path === '/api/webhooks/whatsapp/')
            ) {
                const mode = (url.searchParams.get('hub.mode') || url.searchParams.get('hub_mode') || '').trim();
                const token = (
                    url.searchParams.get('hub.verify_token') ||
                    url.searchParams.get('hub_verify_token') ||
                    ''
                ).trim();
                const challenge = url.searchParams.get('hub.challenge') || url.searchParams.get('hub_challenge') || '';
                let expectedToken = String(env.WHATSAPP_VERIFY_TOKEN || env.WA_VERIFY_TOKEN || '').trim();
                if (!expectedToken && env.DB) {
                    try {
                        const row = await env.DB.prepare(
                            "SELECT config_json FROM integrations WHERE integration_key IN ('whatsapp_cloud', 'whatsapp') ORDER BY CASE WHEN integration_key = 'whatsapp_cloud' THEN 0 ELSE 1 END LIMIT 1"
                        ).first();
                        const cfg = row?.config_json ? JSON.parse(row.config_json) : {};
                        const cand = String(cfg?.webhook_verify_token || '').trim();
                        if (cand && !cand.includes('••••') && !cand.toLowerCase().includes('replace')) {
                            expectedToken = cand;
                        }
                    } catch {
                        expectedToken = '';
                    }
                }
                const matched = Boolean(mode === 'subscribe' && expectedToken && token === expectedToken);
                if (env.DB) {
                    const logTask = env.DB.prepare(
                        'INSERT INTO webhook_logs (provider, event_type, status_code, verified, payload_json) VALUES (?, ?, ?, ?, ?)'
                    )
                        .bind(
                            'whatsapp',
                            `verify.${request.method.toLowerCase()}`,
                            matched ? 200 : 403,
                            matched ? 1 : 0,
                            JSON.stringify({
                                mode,
                                has_token: Boolean(token),
                                expected_set: Boolean(expectedToken),
                                token_len: token.length,
                                expected_len: expectedToken.length,
                                has_challenge: Boolean(challenge),
                                ua: String(request.headers.get('user-agent') || '').slice(0, 120),
                                fast_path: true,
                            })
                        )
                        .run()
                        .catch(() => null);
                    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(logTask);
                }
                if (matched) {
                    return new Response(request.method === 'HEAD' ? null : challenge, {
                        status: 200,
                        headers: {
                            'content-type': 'text/plain',
                            'cache-control': 'no-store',
                        },
                    });
                }
                return jsonResponse({ success: false, message: 'WhatsApp webhook verification failed.' }, 403);
            }

            await ensureRuntimeSchema(env);
            const session = await getSessionContext(request, env);

            // 5. Complete REST & Legacy API Mapping (/api & /api/*)
            if (path === '/api' || path.startsWith('/api/')) {
                if (request.method !== 'GET' && request.method !== 'HEAD') {
                    invalidateAdminDashboardCache();
                    try {
                        return await routeApiRequest(request, url, env, session, ctx);
                    } finally {
                        invalidateAdminDashboardCache();
                    }
                }
                return routeApiRequest(request, url, env, session, ctx);
            }

            // 5.5 Clean Server-Side Logout & Login Redirect Routes
            if (path === '/logout' || path === '/logout.php') {
                const reqType = String(url.searchParams.get('type') || '').toLowerCase();
                let redirectTo = String(url.searchParams.get('redirect') || '').trim();
                const fallbackRedir = reqType === 'admin' ? '/admin/login.php?logged_out=1' : '/account.php?tab=login&logged_out=1';
                try {
                    if (!redirectTo || !redirectTo.startsWith('/') || redirectTo.startsWith('//') || redirectTo.startsWith('/\\')) {
                        redirectTo = fallbackRedir;
                    } else {
                        const resolved = new URL(redirectTo, url.origin);
                        redirectTo = resolved.origin === url.origin && !resolved.pathname.startsWith('//')
                            ? resolved.pathname + resolved.search + resolved.hash
                            : fallbackRedir;
                    }
                } catch {
                    redirectTo = fallbackRedir;
                }
                const logoutHeaders = new Headers({ location: redirectTo, 'cache-control': 'no-store' });
                logoutHeaders.append('set-cookie', buildCookieHeader(SESSION_COOKIE, '', 0, true));
                if (reqType === 'admin' || reqType === 'all') {
                    logoutHeaders.append('set-cookie', buildCookieHeader(ADMIN_COOKIE, '', 0, true));
                }
                return new Response(null, { status: 302, headers: logoutHeaders });
            }
            if (path === '/login' || path === '/login.php') {
                return Response.redirect(new URL('/account.php?tab=login', url.origin).toString(), 302);
            }
            // Wave 65: Restore strict Guest login gate on /checkout.php (honored seamlessly by account.html ?redirect= after login)
            if (
                (path === '/checkout' || path === '/checkout.php') &&
                request.method === 'GET' &&
                !session?.user &&
                !session?.isAdmin
            ) {
                const redir = encodeURIComponent(path + (url.search || ''));
                return new Response(null, {
                    status: 302,
                    headers: {
                        location: new URL(`/account.php?tab=login&redirect=${redir}`, url.origin).toString(),
                        'cache-control': 'no-store',
                    },
                });
            }
            if (
                (path === '/account' || path === '/account.php') &&
                request.method === 'GET' &&
                session?.user &&
                url.searchParams.get('stay') !== '1' &&
                url.searchParams.get('view') !== 'profile'
            ) {
                const uRole = String(session.user.type || session.user.role || '').trim().toLowerCase();
                const b2bDest =
                    uRole === 'wholesale' || uRole === 'wholesaler'
                        ? '/wholesale.php'
                        : uRole === 'retailer'
                        ? '/retailer.php'
                        : uRole === 'reseller'
                        ? '/reseller.php'
                        : '';
                if (b2bDest) {
                    return new Response(null, {
                        status: 302,
                        headers: {
                            location: new URL(b2bDest, url.origin).toString(),
                            'cache-control': 'no-store',
                        },
                    });
                }
            }
            if (path.startsWith('/s/') || path === '/s.php') {
                const codeParam = path === '/s.php' ? url.searchParams.get('code') || '' : path.slice(3).split('/')[0];
                return handlePersonalLinkRoute(request, url, env, decodeURIComponent(codeParam));
            }

            // 6. Real Enterprise Admin Panel (/admin/*, /admin.php, /adminlogin.php)
            if (path.startsWith('/admin') || path === '/admin.php' || path === '/adminlogin.php') {
                return handleAdminRoutes(request, url, env, session);
            }

            // 7. Contact Form Submission -> D1 + Email Outbox
            if ((path === '/contact' || path === '/contact.php') && request.method === 'POST') {
                const body = await readRequestBody(request);
                const name = String(body.name || '').trim();
                const message = String(body.message || '').trim();
                const email = String(body.email || '').trim();
                const phone = String(body.phone || '').trim();
                const subject = String(body.subject || 'Storefront Enquiry').trim();
                if (!name || !message) {
                    return jsonResponse({ success: false, message: 'Name and message are required.' }, 400);
                }
                await env.DB.prepare(
                    'INSERT INTO contact_messages (name, phone, email, subject, message) VALUES (?, ?, ?, ?, ?)'
                )
                    .bind(name, phone, email, subject, message)
                    .run();

                let emailNotification = null;
                if (email && email.includes('@')) {
                    const cBrand = await getBrandIdentity(env);
                    emailNotification = await sendTransactionalEmail(env, {
                        to: email,
                        from: `noreply@${url.hostname}`,
                        subject: `Enquiry Received: ${subject}`,
                        html: `<p>Dear ${escapeHtml(name)},</p><p>Thank you for contacting ${escapeHtml(cBrand.name)}. Our Surat concierge team will reply shortly.</p>`,
                        eventType: 'contact_enquiry',
                    });
                }

                return jsonResponse({
                    success: true,
                    message: 'Thank you! Our Surat concierge team will reply shortly.',
                    email_notification: emailNotification,
                });
            }

            // 7b. Isolated Guest Saved-View Renderer for PWA V4 (reuses REAL storefront renderers, rejects cookies/auth/private paths)
            if (path === '/__dt-pwa/v4/view') {
                if (request.method !== 'GET') {
                    return jsonResponse({ success: false, message: 'GET only' }, 405);
                }
                if (request.headers.get('x-dt-pwa-saved-view') !== '1') {
                    return jsonResponse({ success: false, message: 'Missing saved-view marker.' }, 403);
                }
                if (request.headers.get('cookie') || request.headers.get('authorization')) {
                    return jsonResponse({ success: false, message: 'Credentials not allowed on saved-view endpoint.' }, 403);
                }
                const rawTarget = String(url.searchParams.get('path') || '/').trim();
                if (!rawTarget.startsWith('/') || rawTarget.startsWith('//')) {
                    return jsonResponse({ success: false, message: 'Invalid relative path.' }, 400);
                }
                const targetUrl = new URL(rawTarget, url.origin);
                if (targetUrl.origin !== url.origin) {
                    return jsonResponse({ success: false, message: 'Cross-origin target rejected.' }, 403);
                }
                const tPath = targetUrl.pathname;
                const guestSession = { user: null, isAdmin: false, userRole: 'guest', storefrontRole: 'guest', sid: '', sidNew: false };
                if (tPath === '/' || tPath === '/index.php' || tPath === '/index.html') {
                    return servePageTemplate(targetUrl, env, guestSession, 'index.html', { isSavedView: true });
                }
                if (tPath === '/shop' || tPath === '/shop.php') {
                    return servePageTemplate(targetUrl, env, guestSession, 'shop.html', { isSavedView: true });
                }
                if (tPath === '/product' || tPath === '/product.php' || tPath.startsWith('/product/')) {
                    return handleProductPage(targetUrl, env, guestSession, { isSavedView: true });
                }
                return jsonResponse({ success: false, message: 'Route not eligible for public saved view.' }, 403);
            }

            // 8. Product Detail Pages
            if (path === '/product' || path === '/product.php' || path.startsWith('/product/')) {
                return handleProductPage(url, env, session);
            }

            // 9. Storefront HTML Pages
            const cleanPath = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
            if (Object.prototype.hasOwnProperty.call(PAGE_ROUTES, cleanPath)) {
                return servePageTemplate(url, env, session, PAGE_ROUTES[cleanPath]);
            }

            return new Response(
                `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>404 — DT Brand's</title></head><body style="font-family:Inter,sans-serif;text-align:center;padding:60px 20px;background:#FAF5E8;color:#111827;"><h1>Page Not Found</h1><p><a href="/" style="color:#8A681F;font-weight:700;">Return to Storefront</a></p></body></html>`,
                { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } }
            );
        } catch (err) {
            console.error(
                JSON.stringify({
                    event: 'worker_error',
                    path,
                    error: err instanceof Error ? err.message : String(err),
                })
            );
            return jsonResponse({ success: false, message: 'Internal server error.' }, 500);
        }
    },

    async scheduled(controller, env, ctx) {
        ctx.waitUntil(
            (async () => {
                await ensureRuntimeSchema(env);
                await runScheduledAudit(env, controller?.cron ? `cron:${controller.cron}` : 'cron');
                await queuePostDeliveryReviewInvites(env, {
                    daysAfterDelivery: 2,
                    limit: 15,
                    originUrl: String(env.ORIGIN_URL || 'https://dt.dt-brands.workers.dev'),
                }).catch(() => null);
                await processQueuedNotifications(env, { limit: 20 }).catch(() => null);
            })()
        );
    },
};

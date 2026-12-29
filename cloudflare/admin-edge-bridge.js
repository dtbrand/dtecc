/**
 * DT Brand's — Real Admin Panel Edge Bridge for Cloudflare Workers (D1 + KV + Email Outbox).
 * Wires login, first-time super-admin setup, global CSRF headers, live D1 KPI & detail hydration,
 * all 27 legacy/inline admin forms, and Global Command Search (Ctrl+K) directly into Cloudflare D1 APIs.
 */

(function () {
    'use strict';

    // Defensive global fetch CSRF patch (also injected early in <head> by worker.js)
    (function patchFetchCsrf() {
        const origFetch = window.fetch;
        if (!origFetch || origFetch.__dtBridgePatched) return;
        const wrapped = function (input, init) {
            const isReq = typeof Request !== 'undefined' && input instanceof Request;
            const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
            const method = String((init && init.method) || (isReq && input.method) || 'GET').toUpperCase();
            let isSameOriginApi = false;
            try {
                const parsedUrl = new URL(urlStr, window.location.origin);
                isSameOriginApi = parsedUrl.origin === window.location.origin && parsedUrl.pathname.startsWith('/api/');
            } catch {
                isSameOriginApi = false;
            }
            if (isSameOriginApi && method !== 'GET' && method !== 'HEAD') {
                const nextInit = Object.assign({}, init || {});
                const headers = new Headers(nextInit.headers || (isReq ? input.headers : {}));
                const tk =
                    window.DT_ADMIN_CSRF_TOKEN ||
                    window.DT_CSRF_TOKEN ||
                    (document.querySelector('meta[name="csrf-token"]') || {}).content ||
                    '';
                if (!headers.has('X-CSRF-Token') && tk) {
                    headers.set('X-CSRF-Token', tk);
                }
                nextInit.headers = headers;
                if (!nextInit.credentials) nextInit.credentials = 'same-origin';
                return origFetch.call(this, input, nextInit);
            }
            return origFetch.call(this, input, init);
        };
        wrapped.__dtBridgePatched = true;
        window.fetch = wrapped;
    })();

    function notify(msg, type = 'success') {
        if (typeof window.showToast === 'function') {
            window.showToast(msg, type);
        } else {
            console.log(`[DT Admin ${type}]`, msg);
        }
    }

    function escapeText(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }
    if (typeof window.toggleBulkSelectAll !== 'function') {
        window.toggleBulkSelectAll = function (masterCb) {
            const checked = Boolean(masterCb && masterCb.checked);
            document
                .querySelectorAll('.adm-row-check, .dt-bulk-check, input[type="checkbox"][data-product-id], input[type="checkbox"][data-order-id]')
                .forEach((cb) => {
                    cb.checked = checked;
                });
        };
    }

    function formatShortInr(val) {
        const num = Number(val || 0);
        if (num >= 10000000) return '₹' + (num / 10000000).toFixed(2) + 'Cr';
        if (num >= 100000) return '₹' + (num / 100000).toFixed(1) + 'L';
        if (num >= 1000) return '₹' + (num / 1000).toFixed(1) + 'K';
        return '₹' + Math.round(num).toLocaleString('en-IN');
    }

    function normalizeWaPhone(raw) {
        const d = String(raw || '').replace(/[^0-9]/g, '');
        if (!d) return '';
        if (d.length === 10) return '91' + d;
        return d;
    }

    function formatDateShort(raw) {
        const s = String(raw || '').trim();
        if (!s) return 'Recent';
        const parsed = new Date(s.replace(' ', 'T') + (s.includes('T') ? '' : 'Z'));
        if (Number.isNaN(parsed.getTime())) return s.slice(0, 16);
        return parsed.toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
        });
    }

    function isOverviewDashboard() {
        return Boolean(document.getElementById('tab-overview'));
    }

    window.dtFilterOrdersByPipeline = function (statusVal) {
        if (typeof window.switchAdmTab === 'function') {
            window.switchAdmTab('orders');
        }
        const sel = document.getElementById('admOrderStatusFilter');
        if (sel) {
            const target = String(statusVal || 'all').toLowerCase();
            const matchOpt = Array.from(sel.options).find((opt) => opt.value.toLowerCase() === target);
            sel.value = matchOpt ? matchOpt.value : 'all';
            if (typeof window.filterOrders === 'function') window.filterOrders();
        }
    };

    // 1. Login Page Handler (/admin/login/)
    function initLoginBridge() {
        const loginForm = document.querySelector('form.adm-login-form');
        if (!loginForm) return;

        const needsSetup = Boolean(window.DT_ADMIN_NEEDS_SETUP);
        const submitBtn = loginForm.querySelector('button[type="submit"]');
        const emailGroup = loginForm.querySelector('.adm-field-group');
        const subtitleEl = document.querySelector('.adm-login-sub, .adm-card-subtitle, .adm-login-header p');
        const setupMode = needsSetup;

        function ensureAlert(msg, isSuccess) {
            let box = document.getElementById('cfLoginAlert');
            if (!box) {
                box = document.createElement('div');
                box.id = 'cfLoginAlert';
                box.setAttribute('role', 'alert');
                loginForm.parentNode.insertBefore(box, loginForm);
            }
            box.className = isSuccess ? 'adm-alert success' : 'adm-alert danger';
            const icon = isSuccess
                ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><polyline points="20 6 9 17 4 12"></polyline></svg>'
                : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
            box.innerHTML = `${icon}<span>${escapeText(msg)}</span>`;
        }

        // Surface server redirect error/status messages from query string if present
        try {
            const qs = new URLSearchParams(window.location.search);
            const errParam = qs.get('error');
            if (errParam === 'rate_limited') {
                const retry = qs.get('retry');
                ensureAlert(
                    `Too many failed login attempts (10 max). Please wait ${retry ? retry + 's' : '5 minutes'} before retrying.`,
                    false
                );
            } else if (errParam === '1') {
                const rem = qs.get('remaining');
                ensureAlert(
                    rem !== null && rem !== ''
                        ? `Invalid admin credentials. (${rem} of 10 attempts remaining)`
                        : 'Invalid admin credentials. Please check your email and password.',
                    false
                );
            }
        } catch {
            // Ignore malformed query
        }

        if (needsSetup && emailGroup && !document.getElementById('adminSetupName')) {
            const nameGroup = document.createElement('div');
            nameGroup.className = 'adm-field-group';
            nameGroup.innerHTML =
                '<label class="adm-field-label" for="adminSetupName">Super Admin Name (One-Time Setup)</label>' +
                '<div class="adm-input-wrapper">' +
                '<input type="text" id="adminSetupName" name="name" class="adm-form-input" value="DT Brand Admin" required>' +
                '</div>';
            emailGroup.parentNode.insertBefore(nameGroup, emailGroup);
            if (subtitleEl) subtitleEl.textContent = 'Create your initial Super Admin account in Cloudflare D1 SQL.';
            if (submitBtn) {
                const sp = submitBtn.querySelector('span');
                if (sp) sp.textContent = 'Initialize Admin Account';
            }
        }

        loginForm.addEventListener('submit', async function (e) {
            e.preventDefault();
            const email = (document.getElementById('adminEmail')?.value || '').trim();
            const password = document.getElementById('adminPassword')?.value || '';
            const name = document.getElementById('adminSetupName')?.value || 'DT Brand Admin';
            if (submitBtn) submitBtn.disabled = true;

            try {
                const action = setupMode ? 'admin_setup' : 'admin_login';
                const res = await fetch('/api/auth.php?action=' + action, {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                    body: JSON.stringify({ name, email, password }),
                });
                const data = await res.json();
                if (data && data.success) {
                    ensureAlert('Authenticated cleanly. Entering Admin Console...', true);
                    window.location.href = '/admin/';
                } else {
                    ensureAlert((data && data.message) || 'Invalid credentials.', false);
                    if (submitBtn) submitBtn.disabled = false;
                }
            } catch (err) {
                ensureAlert('Network error: ' + (err && err.message ? err.message : 'Retry'), false);
                if (submitBtn) submitBtn.disabled = false;
            }
        });

        window.handleForgotSubmit = function (e) {
            e.preventDefault();
            const msg = document.getElementById('forgotStatusMsg');
            const btn = document.getElementById('forgotSubmitBtn');
            if (btn) btn.disabled = true;
            if (msg) {
                msg.style.display = 'block';
                msg.textContent =
                    'Contact Super Admin or update admin credentials securely via Cloudflare D1 CLI / Support (+91 70463 63528).';
            }
            setTimeout(() => {
                if (btn) btn.disabled = false;
            }, 1200);
        };
    }

    // 2. Patch `window.DT_DASH` & inline dashboard handlers -> Cloudflare D1 SQL
    function wireDashboardActions() {
        if (typeof window.saveProductForm === 'function') {
            const origSave = window.saveProductForm;
            window.saveProductForm = async function (e) {
                if (e) e.preventDefault();
                const id = document.getElementById('admProductId')?.value || '';
                const payload = {
                    action: id ? 'update' : 'create',
                    id: id ? Number(id) : undefined,
                    title: (document.getElementById('admProductName')?.value || '').trim(),
                    sku: (document.getElementById('admProductSku')?.value || '').trim(),
                    hsn: (document.getElementById('admProductHsn')?.value || '').trim(),
                    category_name: document.getElementById('admProductCategory')?.value || 'Kanjivaram Silk',
                    retail_price: Number(document.getElementById('admProductRetailPrice')?.value || 0),
                    wholesale_price: Number(document.getElementById('admProductWholesalePrice')?.value || 0),
                    moq: Number(document.getElementById('admProductMoq')?.value || 8),
                    stock_qty: Number(document.getElementById('admProductStock')?.value || 0),
                    fabric: (document.getElementById('admProductFabric')?.value || '').trim(),
                    status: (document.getElementById('admProductStatus')?.value || 'in_stock')
                        .toLowerCase()
                        .replace(/\s+/g, '_'),
                };
                try {
                    const res = await fetch('/api/products.php', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: {
                            'Content-Type': 'application/json',
                            'X-CSRF-Token': window.DT_ADMIN_CSRF_TOKEN || '',
                        },
                        body: JSON.stringify(payload),
                    });
                    const data = await res.json();
                    if (data && data.success) {
                        notify(data.message || 'Saved to Cloudflare D1!');
                        if (window.closeAdmModal) window.closeAdmModal('admProductModal');
                        if (isOverviewDashboard() && typeof window.dtRefreshLiveDashboard === 'function') {
                            window.dtRefreshLiveDashboard({ quiet: true });
                        } else {
                            setTimeout(() => window.location.reload(), 450);
                        }
                        return;
                    }
                    notify((data && data.message) || 'Save failed', 'error');
                } catch {
                    origSave(e);
                }
            };
        }

        if (typeof window.deleteProduct === 'function') {
            window.deleteProduct = async function (id) {
                if (!confirm('Are you sure you want to delete this product from Cloudflare D1?')) return;
                const res = await fetch('/api/products.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRF-Token': window.DT_ADMIN_CSRF_TOKEN || '',
                    },
                    body: JSON.stringify({ action: 'delete', id: Number(id) }),
                });
                const data = await res.json();
                if (data && data.success) {
                    notify('Product deleted from Cloudflare D1.');
                    if (isOverviewDashboard() && typeof window.dtRefreshLiveDashboard === 'function') {
                        window.dtRefreshLiveDashboard({ quiet: true });
                    } else {
                        setTimeout(() => window.location.reload(), 350);
                    }
                }
            };
        }

        if (typeof window.approveKYC === 'function') {
            window.approveKYC = async function (partnerId) {
                const numericId = Number(String(partnerId).replace(/\D+/g, '')) || 0;
                if (numericId > 0) {
                    const res = await fetch('/api/customers.php', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action: 'update_status', id: numericId, status: 'active', kyc_status: 'verified' }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok || data.success === false) {
                        notify((data && data.message) || 'Failed to approve partner KYC.', 'error');
                        return;
                    }
                }
                notify('Partner status set to Active in D1.');
                if (isOverviewDashboard() && typeof window.dtRefreshLiveDashboard === 'function') {
                    window.dtRefreshLiveDashboard({ quiet: true });
                } else {
                    setTimeout(() => window.location.reload(), 400);
                }
            };
        }

        // Wire dashboard inline quick buttons that previously showed demo toasts
        document.querySelectorAll('[onclick*="showToast"]').forEach((btn) => {
            const raw = btn.getAttribute('onclick') || '';
            if (raw.includes('Database Backup Snapshot')) {
                btn.removeAttribute('onclick');
                btn.addEventListener('click', async function () {
                    notify('Generating live Cloudflare D1 JSON backup...', 'info');
                    const res = await fetch('/api/system/backup.php', { method: 'POST' }).then((r) => r.json());
                    if (res && res.success && res.backup?.url) {
                        notify('D1 cloud backup created: ' + res.backup.filename);
                        window.open(res.backup.url, '_blank', 'noopener,noreferrer');
                    } else {
                        notify((res && res.message) || 'Backup failed', 'error');
                    }
                });
            } else if (raw.includes('Template editor')) {
                btn.removeAttribute('onclick');
                btn.addEventListener('click', () => {
                    window.location.href = '/admin/notifications/templates.php';
                });
            } else if (raw.includes('Add Price Tier Rule') || raw.includes('Edit Tier')) {
                btn.removeAttribute('onclick');
                btn.addEventListener('click', () => {
                    window.location.href = '/admin/pricing/';
                });
            } else if (raw.includes('Generate Shipping Manifest')) {
                btn.removeAttribute('onclick');
                btn.addEventListener('click', () => {
                    window.location.href = '/admin/shipping/tracking.php';
                });
            }
        });
    }

    // 3. Map ALL remaining PHP-POST & inline-stub forms across 234 pages to Cloudflare D1 APIs
    function resolvePostEndpoint(pathname) {
        if (pathname.endsWith('/admin/products.php') || pathname.includes('/admin/inventory/'))
            return '/api/products.php';
        if (pathname.endsWith('/admin/categories.php')) return '/api/categories.php';
        if (pathname.includes('/admin/settings')) return '/api/settings.php';
        if (pathname.includes('/admin/payments/')) return '/api/payments.php';
        if (pathname.includes('/admin/customers/')) return '/api/customers.php';
        if (
            pathname.includes('/admin/marketing/banners') ||
            pathname.includes('/admin/marketing/announcements') ||
            pathname.includes('/admin/marketing/collections') ||
            pathname.includes('/admin/marketing/curation') ||
            pathname.includes('/admin/marketing/homepage') ||
            pathname.includes('/admin/marketing/seo') ||
            pathname.includes('/admin/marketing/share-templates') ||
            pathname.includes('/admin/marketing/sliders') ||
            pathname.includes('/admin/marketing/social') ||
            pathname.includes('/admin/catalogue/banners') ||
            pathname.includes('/admin/cms/')
        ) {
            return '/api/content.php';
        }
        if (pathname.includes('/admin/marketing')) return '/api/coupons.php';
        return '';
    }

    function wireLegacyForms() {
        const path = window.location.pathname;
        document.querySelectorAll('form').forEach((form) => {
            if (form.classList.contains('adm-login-form')) return;
            const actionAttr = (form.getAttribute('action') || '').trim();
            if (actionAttr.startsWith('/api/')) return; // Already wired to API

            const subAttr = form.getAttribute('onsubmit') || '';
            if (subAttr) {
                // Upgrade inline demo forms in admin/index.php, cms/about.php, and catalogue/banners/add|edit.php
                if (subAttr.includes('Store settings saved')) {
                    form.removeAttribute('onsubmit');
                    form.addEventListener('submit', async function (e) {
                        e.preventDefault();
                        const payload = {};
                        form.querySelectorAll('input, select, textarea').forEach((el, idx) => {
                            const k = el.name || el.id || 'setting_' + idx;
                            payload[k] = el.value;
                        });
                        const res = await fetch('/api/settings.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(payload),
                        }).then((r) => r.json());
                        notify(res.message || 'Store settings saved to D1.');
                    });
                    return;
                }
                if (subAttr.includes('About Us story updated')) {
                    form.removeAttribute('onsubmit');
                    form.addEventListener('submit', async function (e) {
                        e.preventDefault();
                        const payload = { action: 'save_cms_page', page: 'about_us' };
                        form.querySelectorAll('input, select, textarea').forEach((el, idx) => {
                            const k = el.name || el.id || 'field_' + idx;
                            payload[k] = el.value;
                        });
                        const res = await fetch('/api/content.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(payload),
                        }).then((r) => r.json());
                        notify(
                            (res && res.message) || 'About Us story saved in D1!',
                            res && res.success ? 'success' : 'error'
                        );
                    });
                    return;
                }
                if (subAttr.includes('DT_CATALOGUE') && subAttr.includes('Banner')) {
                    const isEdit = path.includes('edit.php');
                    form.removeAttribute('onsubmit');
                    form.addEventListener('submit', async function (e) {
                        e.preventDefault();
                        const payload = {
                            action: isEdit ? 'update_banner' : 'create_banner',
                            id: isEdit ? Number(new URLSearchParams(window.location.search).get('id') || 1) : undefined,
                        };
                        form.querySelectorAll('input, select, textarea').forEach((el, idx) => {
                            if (el.type === 'file') return;
                            const k = el.name || el.id || 'field_' + idx;
                            payload[k] = el.value;
                        });
                        if (!payload.title) {
                            const firstText = form.querySelector('input[type="text"]');
                            if (firstText) payload.title = firstText.value;
                        }
                        const res = await fetch('/api/content.php', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(payload),
                        }).then((r) => r.json());
                        notify((res && res.message) || 'Banner saved in D1!', res && res.success ? 'success' : 'error');
                        if (res && res.success && !isEdit) {
                            setTimeout(() => {
                                window.location.href = '/admin/marketing/banners.php';
                            }, 550);
                        }
                    });
                    return;
                }
                if (!subAttr.startsWith('return confirm')) return;
            }

            const method = (form.getAttribute('method') || 'GET').toUpperCase();
            if (method !== 'POST') return;

            const endpoint = resolvePostEndpoint(path);
            if (!endpoint) return;

            form.addEventListener('submit', async function (e) {
                if (e.defaultPrevented) return; // Honor inline onsubmit="return confirm(...)" cancellations
                e.preventDefault();
                const body = {};
                new FormData(form).forEach((v, k) => {
                    const val = typeof v === 'string' ? v : '';
                    const bracket = k.match(/^([^[\]]+)\[([^\]]+)\]$/);
                    if (bracket) {
                        if (!body[bracket[1]] || typeof body[bracket[1]] !== 'object') body[bracket[1]] = {};
                        body[bracket[1]][bracket[2]] = val;
                    } else {
                        body[k] = val;
                    }
                });
                if (endpoint === '/api/content.php' && body.action === 'toggle_status') {
                    body.target = path.includes('/announcements')
                        ? 'announcement'
                        : path.includes('/collections')
                          ? 'collection'
                          : 'banner';
                }
                if (
                    endpoint === '/api/content.php' &&
                    (body.action === 'add_product' || body.action === 'remove_product') &&
                    !body.type
                ) {
                    body.type = new URLSearchParams(window.location.search).get('type') || 'featured';
                }
                const res = await fetch(endpoint, {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRF-Token': window.DT_ADMIN_CSRF_TOKEN || '',
                    },
                    body: JSON.stringify(body),
                })
                    .then(async (r) => {
                        const j = await r.json().catch(() => ({}));
                        if (!r.ok && j.success === undefined) j.success = false;
                        return j;
                    })
                    .catch(() => ({ success: false, message: 'Network error — change was NOT saved.' }));
                notify((res && res.message) || 'Saved in D1!', res && res.success ? 'success' : 'error');
                if (res && res.success) {
                    const hydrated = await hydrateMarketingLive();
                    if (!hydrated) setTimeout(() => window.location.reload(), 450);
                }
            });
        });
    }

    // 4. Hydrate Sidebar, Header Identity, Alerts, Overview & ALL Dashboard Tabs directly from D1 (`window.DT_DASH`, `window.DT_ADMIN_USER`)
    function hydrateSidebarAndStatus() {
        const admUser = window.DT_ADMIN_USER;
        if (admUser && typeof admUser === 'object') {
            const uName = String(admUser.name || 'DT Brand Admin').trim() || 'DT Brand Admin';
            const uEmail = String(admUser.email || 'gkv906@gmail.com').trim();
            const uRoleRaw = String(admUser.role || 'super_admin');
            const uRole = uRoleRaw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
            const setTxt = (id, val) => {
                const el = document.getElementById(id);
                if (el) el.textContent = val;
            };
            setTxt('admHdrAdminName', uName);
            setTxt('admHdrAdminRole', uRole);
            setTxt('admDdAdminName', uName);
            setTxt('admDdAdminEmail', uEmail);
            setTxt('admDdAdminRole', uRole);
            setTxt('admSbAdminName', uName);
            setTxt('admSbAdminRole', uRole);
            setTxt('admHeroAdminName', `Hi ${uName},`);
            setTxt('admHeroAdminRole', uRole);
            document.querySelectorAll('.adm-user-name, .adm-user-role, .adm-dd-title').forEach((el) => {
                if (el.textContent && el.textContent.includes('Gautam Sethi')) el.textContent = uName;
                if (el.textContent && el.textContent.includes('admin@dtbrand.in')) el.textContent = uEmail;
            });
        }

        const dash = window.DT_DASH;
        if (!dash) return;
        const sc = dash.sidebar_counts || {};
        const k = dash.kpis || {};
        const setHtml = (id, h) => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = h;
        };
        if (!window.__dtBridgeWaDelegated) {
            window.__dtBridgeWaDelegated = true;
            document.addEventListener('click', function (ev) {
                const ordBtn = ev.target && ev.target.closest ? ev.target.closest('[data-order-wa]') : null;
                if (ordBtn && typeof window.sendOrderWhatsApp === 'function') {
                    window.sendOrderWhatsApp(ordBtn.getAttribute('data-order-wa') || '');
                    return;
                }
                const waBtn = ev.target && ev.target.closest ? ev.target.closest('[data-wa-phone]') : null;
                if (waBtn && typeof window.openDirectWhatsApp === 'function' && !window.__dtWaDelegated) {
                    window.openDirectWhatsApp(
                        waBtn.getAttribute('data-wa-phone') || '',
                        waBtn.getAttribute('data-wa-msg') || ''
                    );
                }
            });
        }
        const setEl = (id, t) => {
            const el = document.getElementById(id);
            if (el) el.textContent = t;
        };

        // Sync global search & module arrays on every refresh
        if (Array.isArray(dash.products)) {
            window.DT_GLOBAL_PRODS = dash.products;
        }
        if (Array.isArray(dash.orders)) {
            window.DT_GLOBAL_ORDERS = dash.orders;
        }
        if (Array.isArray(dash.partners)) {
            window.DT_GLOBAL_PARTNERS = dash.partners;
        }

        // Live Header Bell Alert Count & Popover
        const openOrdersCnt = Number(
            (k.fulfillment && (k.fulfillment.unfulfilled || 0) + (k.fulfillment.processing || 0)) || 0
        );
        const pendTradeCnt = Number(sc.pending_trade || 0);
        const pendRevCnt = Number(sc.reviews_pending || 0);
        const failedNotifCnt = Number(sc.notifications_failed || 0);
        const totalAlerts = openOrdersCnt + pendTradeCnt + pendRevCnt + failedNotifCnt;
        const bellBadge = document.getElementById('admHeaderBellBadge');
        if (bellBadge) {
            bellBadge.textContent = String(totalAlerts);
            bellBadge.style.display = totalAlerts > 0 ? 'flex' : 'none';
        }
        window.dtMarkNotifRead = async function (nid, mode) {
            try {
                const csrf =
                    (typeof window.getCsrfToken === 'function' ? window.getCsrfToken() : '') ||
                    window.DT_CSRF_TOKEN ||
                    (document.querySelector('meta[name="csrf-token"]')?.content || '');
                await fetch('/api/notifications.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
                    body: JSON.stringify(
                        mode === 'all_own'
                            ? { action: 'mark_read', mode: 'all_own', csrf_token: csrf }
                            : { action: 'mark_read', id: Number(nid || 0), csrf_token: csrf }
                    ),
                });
                if (typeof window.dtOpenHeaderAlerts === 'function') window.dtOpenHeaderAlerts();
            } catch {}
        };
        window.dtOpenHeaderAlerts = function (ev) {
            if (ev) ev.preventDefault();
            const summaryItems = [
                {
                    label: `${openOrdersCnt} order(s) awaiting fulfillment`,
                    href: '/admin/orders/',
                    tab: 'orders',
                    pipe: 'unfulfilled',
                },
                {
                    label: `${pendTradeCnt} pending trade KYC approval(s)`,
                    href: '/admin/customers/pending.php',
                    tab: 'partners',
                },
                {
                    label: `${pendRevCnt} product review(s) awaiting moderation`,
                    href: '/admin/reviews/pending.php',
                    tab: 'reviews',
                },
                {
                    label: `${failedNotifCnt} failed notification delivery log(s)`,
                    href: '/admin/notifications/',
                    tab: 'notifications',
                },
            ];
            const summaryHtml =
                '<div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">' +
                summaryItems
                    .map((it) => {
                        const actionAttr =
                            isOverviewDashboard() && typeof window.switchAdmTab === 'function'
                                ? `href="javascript:void(0)" onclick="if(window.closeUniversalModal)window.closeUniversalModal();${
                                      it.pipe
                                          ? `window.dtFilterOrdersByPipeline('${it.pipe}');`
                                          : `window.switchAdmTab('${it.tab}');`
                                  }"`
                                : `href="${it.href}"`;
                        return `<a ${actionAttr} style="display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border-radius:8px;border:1px solid #EAE5D9;background:#FAF8F4;color:#111827;text-decoration:none;font-weight:600;font-size:0.84rem;"><span>${escapeText(it.label)}</span><span style="color:#8A681F;font-weight:800;">Open &rarr;</span></a>`;
                    })
                    .join('') +
                '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:2px;">' +
                '<a href="/admin/orders/returns.php" style="flex:1;min-width:130px;text-align:center;padding:8px 10px;border-radius:8px;background:#ECFDF5;border:1px solid #6EE7B7;color:#065F46;font-weight:700;font-size:0.78rem;text-decoration:none;">Returns &amp; RMAs &rarr;</a>' +
                '<a href="/admin/customers/support.php" style="flex:1;min-width:130px;text-align:center;padding:8px 10px;border-radius:8px;background:#EFF6FF;border:1px solid #93C5FD;color:#1E40AF;font-weight:700;font-size:0.78rem;text-decoration:none;">Support Desk &rarr;</a>' +
                '</div></div>';

            const feedHostId = 'dtLiveAdminNotifFeed';
            const shellHtml =
                summaryHtml +
                '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;padding-top:8px;border-top:1px solid #EAE5D9;">' +
                '<strong style="font-size:0.82rem;color:#111827;text-transform:uppercase;letter-spacing:0.04em;">Live D1 Activity Alerts</strong>' +
                '<button type="button" onclick="window.dtMarkNotifRead(0,\'all_own\')" style="border:1px solid #D4AF37;background:#FFFDF8;color:#8A681F;border-radius:999px;padding:4px 10px;font-size:0.72rem;font-weight:700;cursor:pointer;">Mark All Read</button>' +
                '</div>' +
                `<div id="${feedHostId}" style="display:flex;flex-direction:column;gap:8px;max-height:280px;overflow-y:auto;"><div style="text-align:center;padding:12px;color:#64748B;font-size:0.8rem;">Loading live alerts...</div></div>`;

            if (typeof window.openUniversalModal === 'function') {
                window.openUniversalModal('Live Admin Action Queue & Alerts', shellHtml);
                fetch('/api/notifications.php', { credentials: 'same-origin' })
                    .then((r) => r.json())
                    .then((data) => {
                        const host = document.getElementById(feedHostId);
                        if (!host) return;
                        const rows = Array.isArray(data.notifications) ? data.notifications : [];
                        const unread = Number(data.unread_count || 0);
                        if (bellBadge) {
                            const combined = unread > 0 ? unread : totalAlerts;
                            bellBadge.textContent = String(combined);
                            bellBadge.style.display = combined > 0 ? 'flex' : 'none';
                        }
                        if (rows.length === 0) {
                            host.innerHTML =
                                '<div style="text-align:center;padding:14px;color:#64748B;font-size:0.8rem;">No recent alerts in D1 yet. New orders, cancellations, RMAs &amp; tickets appear here live.</div>';
                            return;
                        }
                        host.innerHTML = rows
                            .slice(0, 20)
                            .map((n) => {
                                const isRead = Number(n.is_read || 0) === 1;
                                const bg = isRead ? '#FFFFFF' : '#FFFBEB';
                                const border = isRead ? '#E5E7EB' : '#D4AF37';
                                const link = n.link ? escapeText(n.link) : '/admin/notifications/';
                                const typeCol =
                                    n.type === 'alert'
                                        ? '#DC2626'
                                        : n.type === 'warning'
                                          ? '#D97706'
                                          : n.type === 'support'
                                            ? '#1D4ED8'
                                            : '#15803D';
                                return `<div style="padding:9px 11px;border-radius:10px;background:${bg};border:1px solid ${border};display:flex;flex-direction:column;gap:3px;">
                                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                                        <a href="${link}" style="font-weight:800;font-size:0.8rem;color:${typeCol};text-decoration:none;">${escapeText(n.title || 'Alert')}</a>
                                        ${!isRead ? `<button type="button" onclick="window.dtMarkNotifRead(${Number(n.id)})" style="border:none;background:transparent;color:#8A681F;font-size:0.7rem;font-weight:700;cursor:pointer;">Read</button>` : '<span style="font-size:0.68rem;color:#94A3B8;">Read</span>'}
                                    </div>
                                    <div style="font-size:0.76rem;color:#334155;line-height:1.35;">${escapeText(n.message || '')}</div>
                                    <div style="font-size:0.66rem;color:#94A3B8;">${escapeText(String(n.created_at || '').slice(0, 16))}</div>
                                </div>`;
                            })
                            .join('');
                    })
                    .catch(() => {
                        const host = document.getElementById(feedHostId);
                        if (host) host.innerHTML = '<div style="text-align:center;padding:12px;color:#DC2626;font-size:0.8rem;">Could not load live notifications.</div>';
                    });
            } else {
                notify(`${openOrdersCnt} open order(s) • ${pendTradeCnt} KYC • ${pendRevCnt} review(s)`);
            }
        };

        const badgeMap = [
            ['/admin/products/', sc.products],
            ['/admin/products/categories/', sc.categories],
            ['/admin/orders/', sc.orders],
            ['/admin/orders/index.php', sc.orders],
            ['/admin/orders/delivered.php', sc.orders_delivered],
            ['/admin/orders/returns.php', sc.returns],
            ['/admin/orders/refunds.php', sc.refunds],
            ['/admin/customers/wholesalers.php', sc.wholesale],
            ['/admin/customers/resellers.php', sc.resellers],
            ['/admin/customers/pending.php', sc.pending_trade],
            ['/admin/customers/', sc.customers],
            ['/admin/reviews/', sc.reviews_pending],
            ['/admin/reviews/pending.php', sc.reviews_pending],
            ['/admin/notifications/', sc.notifications_failed],
        ];
        badgeMap.forEach(([href, val]) => {
            if (typeof val !== 'number') return;
            document.querySelectorAll(`.adm-sidebar a[href="${href}"]`).forEach((link) => {
                const badge = link.querySelector('.adm-nav-badge, .adm-sb-count, .adm-badge');
                if (!badge) return;
                const txt = badge.textContent.trim();
                if (/^\d[\d,]*!?$/.test(txt)) {
                    const bang = txt.endsWith('!') && val > 0 ? '!' : '';
                    badge.textContent = val.toLocaleString('en-IN') + bang;
                } else if (/^\d[\d,]*\s+Cats$/i.test(txt)) {
                    badge.textContent = val.toLocaleString('en-IN') + ' Cats';
                }
            });
        });
        const ordTitleBadge = document.getElementById('navItem-orders');
        if (ordTitleBadge && typeof sc.orders === 'number') {
            ordTitleBadge.setAttribute('data-title', `Orders (${sc.orders.toLocaleString('en-IN')})`);
        }
        const ordersBadgeById = document.getElementById('admNavOrdersBadge');
        if (ordersBadgeById && typeof sc.orders === 'number') {
            ordersBadgeById.textContent = sc.orders.toLocaleString('en-IN');
        }
        const prodsAllBadge = document.getElementById('admNavProductsAllBadge');
        if (prodsAllBadge && typeof sc.products === 'number') {
            prodsAllBadge.textContent = sc.products.toLocaleString('en-IN');
        }
        const prodsNavItem = document.getElementById('navItem-products');
        if (prodsNavItem && typeof sc.products === 'number') {
            prodsNavItem.setAttribute('data-title', `Products (${sc.products.toLocaleString('en-IN')} SKUs)`);
        }

        const totalOrdersAll = Number(k.total_orders || 0);
        const totalSalesAll = Number(k.total_sales || 0);
        const netRevenueAll = Number(k.net_revenue || 0);
        const gstCollectedAll = Number(k.gst_collected || 0);
        const totalProductsAll = Number(k.total_products || 0);
        const totalCategoriesAll = Number(k.total_categories || 0);
        const fulfil = k.fulfillment || {};
        const cancelledCnt = Number(fulfil.cancelled || 0);
        const delCnt = Number(fulfil.delivered || 0);
        const shipCnt = Number(fulfil.dispatched || 0);
        const unfulCnt = Number(fulfil.unfulfilled || 0);
        const procCnt = Number(fulfil.processing || 0);
        const refundCnt = Number(fulfil.refunded || 0);
        const openCnt = unfulCnt + procCnt;
        const totalNonCancelled = Math.max(0, totalOrdersAll - cancelledCnt);
        const shippedTotal = shipCnt + delCnt;

        if (k) {
            const kpiCards = document.querySelectorAll('.adm-desktop-ref-suite .adm-ref-kpi-card');
            if (kpiCards.length >= 5) {
                const v0 = kpiCards[0].querySelector('.adm-ref-kpi-val');
                const v1 = kpiCards[1].querySelector('.adm-ref-kpi-val');
                const v2 = kpiCards[2].querySelector('.adm-ref-kpi-val');
                const sub2 = kpiCards[2].querySelector('.adm-ref-kpi-sub');
                const v3 = kpiCards[3].querySelector('.adm-ref-kpi-val');
                const pill3 = kpiCards[3].querySelector('.adm-ref-pill');
                const v4 = kpiCards[4].querySelector('.adm-ref-kpi-val');
                const pill4 = kpiCards[4].querySelector('.adm-ref-pill');
                if (v0) v0.textContent = totalOrdersAll.toLocaleString('en-IN');
                if (v1) v1.textContent = '₹' + Math.round(totalSalesAll).toLocaleString('en-IN');
                if (v2) v2.textContent = '₹' + Math.round(netRevenueAll).toLocaleString('en-IN');
                if (sub2) {
                    sub2.textContent =
                        'Goods value billed, ex-GST' +
                        (gstCollectedAll > 0
                            ? ' · ₹' + Math.round(gstCollectedAll).toLocaleString('en-IN') + ' GST'
                            : '');
                }
                if (v3) v3.textContent = totalProductsAll.toLocaleString('en-IN');
                if (pill3) pill3.textContent = totalProductsAll > 0 ? 'Live' : 'Empty';
                if (v4) v4.textContent = totalCategoriesAll.toLocaleString('en-IN');
                if (pill4) pill4.textContent = totalCategoriesAll > 0 ? 'Active' : 'Empty';
            }

            const tickerItems = document.querySelectorAll('.adm-live-ticker-strip .adm-live-ticker-item');
            if (tickerItems.length >= 7 && k.fulfillment) {
                const setTicker = (idx, valText, lblText) => {
                    const valEl = tickerItems[idx]?.querySelector('.adm-live-ticker-val');
                    if (valEl) valEl.textContent = valText;
                    if (lblText) {
                        const lblEl = tickerItems[idx]?.querySelector('.adm-live-ticker-lbl');
                        if (lblEl) lblEl.textContent = lblText;
                    }
                };
                setTicker(0, openCnt.toLocaleString('en-IN'));
                setTicker(1, Number(k.live_orders_today || 0).toLocaleString('en-IN'));
                setTicker(2, shipCnt.toLocaleString('en-IN'));
                const pendPayCnt = Number(k.pending_pay_count || 0);
                setTicker(
                    3,
                    '₹' + Math.round(Number(k.pending_payments || 0)).toLocaleString('en-IN'),
                    'Pending Payments' + (pendPayCnt > 0 ? ` (${pendPayCnt.toLocaleString('en-IN')})` : '')
                );
                setTicker(4, '₹' + Math.round(Number(k.today_sales || 0)).toLocaleString('en-IN'));
                setTicker(5, '+' + Number(k.new_customers_today || 0).toLocaleString('en-IN'));
                setTicker(6, Number(k.low_stock_count || 0).toLocaleString('en-IN') + ' Items');
            }
        }

        // Preserve active 1W/1M/1Y selection and sync chart + KPI datasets
        if (typeof window.dtSyncAdminDatasets === 'function') {
            window.dtSyncAdminDatasets(dash);
        } else if (typeof window.switchAdmRefTimeRange === 'function' && dash.sales) {
            const activePill = document.querySelector('.adm-ref-time-pill.active');
            const activeRange = (activePill && activePill.textContent.trim()) || '1M';
            window.switchAdmRefTimeRange(activeRange, activePill);
        }

        // Hydrate Overview Recent Orders (All Channels) card
        const overviewOrders = Array.isArray(dash.orders) ? dash.orders : [];
        const refTableBody = document.querySelector('#tab-overview .adm-ref-table tbody');
        const viewAllOrdersBtn = document.querySelector('#tab-overview .adm-ref-left-col .adm-ref-view-ord-btn');
        if (viewAllOrdersBtn) {
            viewAllOrdersBtn.innerHTML = `View All Orders (${totalOrdersAll.toLocaleString('en-IN')}) <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" style="margin-left:3px;" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg>`;
        }
        const recentHeading = document.querySelector(
            '#tab-overview .adm-ref-left-col .adm-ref-card:nth-of-type(2) .adm-ref-card-title'
        );
        if (recentHeading) {
            const hasWholesale = overviewOrders
                .slice(0, 7)
                .some((o) => String(o.channel || '').toLowerCase() === 'wholesale');
            recentHeading.textContent = hasWholesale ? 'Recent Wholesale Orders' : 'Recent Orders (All Channels)';
        }
        if (refTableBody) {
            const payBadgeMap = {
                paid: ['emerald', 'Paid'],
                pending: ['rose', 'Pending'],
                credit: ['purple', 'On credit'],
                refunded: ['danger', 'Refunded'],
            };
            const fulBadgeMap = {
                delivered: ['emerald', 'Delivered'],
                dispatched: ['purple', 'Dispatched'],
                processing: ['rose', 'Processing'],
                unfulfilled: ['rose', 'Unfulfilled'],
                cancelled: ['danger', 'Cancelled'],
            };
            if (overviewOrders.length === 0) {
                refTableBody.innerHTML =
                    '<tr><td colspan="7" style="text-align:center; padding:28px 10px; color:#8A8378; font-weight:600; font-size:0.8rem;">No orders have been placed yet. Completed checkouts will appear here automatically.</td></tr>';
            } else {
                refTableBody.innerHTML = overviewOrders
                    .slice(0, 7)
                    .map((ord) => {
                        const custName = String(ord.customer || 'Direct customer');
                        const initials =
                            custName
                                .split(/\s+/)
                                .filter(Boolean)
                                .slice(0, 2)
                                .map((w) => w.charAt(0).toUpperCase())
                                .join('') || 'DT';
                        const ch = String(ord.channel || 'retail');
                        const chLabel = ch.charAt(0).toUpperCase() + ch.slice(1);
                        const rawPhone = normalizeWaPhone(ord.phone);
                        const [payCls, payTxt] = payBadgeMap[String(ord.payment_status || 'pending').toLowerCase()] || [
                            'rose',
                            'Pending',
                        ];
                        const [fulCls, fulTxt] = fulBadgeMap[String(ord.status || 'unfulfilled').toLowerCase()] || [
                            'purple',
                            String(ord.status || 'Pending'),
                        ];
                        const itemMeta =
                            Number(ord.items_count || 0) > 0
                                ? `${Number(ord.items_units || 0).toLocaleString('en-IN')} pc${Number(ord.items_units || 0) === 1 ? '' : 's'} · ${Number(ord.items_count).toLocaleString('en-IN')} item${Number(ord.items_count) === 1 ? '' : 's'}`
                                : escapeText(ord.items || 'Order items');
                        const ordUrl = `/admin/orders/view.php?id=${encodeURIComponent(ord.db_id || ord.id)}`;
                        const waHtml = rawPhone
                            ? `<a href="https://wa.me/${escapeText(rawPhone)}?text=${encodeURIComponent(`Hello ${custName}, regarding Order ${ord.id}`)}" target="_blank" rel="noopener" class="adm-ref-wa-btn" title="Message this customer on WhatsApp"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg></a>`
                            : '';
                        return `<tr>
                            <td><span class="adm-ref-ord-badge">#${escapeText(ord.id)}</span></td>
                            <td style="color:#645D54; font-weight:600; font-size:12px;">${escapeText(formatDateShort(ord.date))}</td>
                            <td>
                                <div class="adm-ref-cust-cell">
                                    <div class="adm-ref-cust-avatar" style="background:#FAF5E8; color:#8A681F; border:1px solid #D4AF37;">${escapeText(initials)}</div>
                                    <div>
                                        <div class="adm-ref-cust-name">${escapeText(custName)}</div>
                                        <div class="adm-ref-cust-depot">${escapeText(chLabel)}${rawPhone ? ' · +' + escapeText(rawPhone) : ''}</div>
                                    </div>
                                </div>
                            </td>
                            <td><span class="adm-ref-pill ${payCls}">${escapeText(payTxt)}</span></td>
                            <td><span class="adm-ref-pill ${fulCls}">${escapeText(fulTxt)}</span></td>
                            <td style="text-align:right;">
                                <div style="font-weight:800; color:#181512; font-size:0.92rem; font-family:'Plus Jakarta Sans', sans-serif;">₹${Math.round(Number(ord.total || 0)).toLocaleString('en-IN')}</div>
                                <div style="font-size:0.65rem; color:#78716C; font-weight:600;">${itemMeta}</div>
                            </td>
                            <td style="text-align:right;">
                                <div class="adm-ref-actions-cell">${waHtml}<a href="${ordUrl}" class="adm-ref-view-ord-btn dt-btn dt-btn-pale">View <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" style="margin-left:2px;" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg></a></div>
                            </td>
                        </tr>`;
                    })
                    .join('');
            }
        }

        // Hydrate Overview Store Performance dial, arc geometry, badge, caption, and boxes
        const perfCard = document.querySelector('.adm-ref-perf-card');
        if (perfCard && k.fulfillment) {
            const perfPct =
                totalNonCancelled > 0 ? Math.min(100, Math.max(0, (shippedTotal / totalNonCancelled) * 100)) : 0;
            const fulfillRate =
                totalNonCancelled > 0 ? Math.min(100, Math.max(0, (delCnt / totalNonCancelled) * 100)) : 0;

            const topPill = perfCard.querySelector('.adm-ref-card-head .adm-ref-pill');
            if (topPill) {
                topPill.className = `adm-ref-pill ${totalNonCancelled > 0 ? 'emerald' : 'purple'}`;
                topPill.innerHTML = `<span style="width:6px; height:6px; border-radius:50%; background:${totalNonCancelled > 0 ? '#15803D' : '#7E22CE'}; display:inline-block;"></span> ${
                    totalNonCancelled > 0
                        ? `${totalNonCancelled.toLocaleString('en-IN')} live order${totalNonCancelled === 1 ? '' : 's'}`
                        : 'No orders yet'
                }`;
            }

            const perfFrac = perfPct / 100;
            const perfOffset = (282.74 * (1 - perfFrac)).toFixed(2);
            const perfAngle = Math.PI * (1 - perfFrac);
            const perfHeadX = (120 + 90 * Math.cos(perfAngle)).toFixed(1);
            const perfHeadY = (125 - 90 * Math.sin(perfAngle)).toFixed(1);
            const gaugePath = perfCard.querySelector('.adm-ref-gauge-wrap svg path[stroke-dasharray="282.74"]');
            if (gaugePath) gaugePath.setAttribute('stroke-dashoffset', perfOffset);
            perfCard
                .querySelectorAll(
                    '.adm-ref-gauge-wrap svg circle[stroke="#FFFFFF"], .adm-ref-gauge-wrap svg circle[opacity="0.6"]'
                )
                .forEach((circleEl) => {
                    if (perfPct > 0) {
                        circleEl.setAttribute('cx', perfHeadX);
                        circleEl.setAttribute('cy', perfHeadY);
                        circleEl.style.display = '';
                    } else {
                        circleEl.style.display = 'none';
                    }
                });

            const scoreVal = perfCard.querySelector('.adm-ref-gauge-score-val');
            if (scoreVal) {
                scoreVal.innerHTML = `${perfPct.toFixed(1)}<span style="font-size:1.25rem; color:#8A681F; font-weight:800;">%</span>`;
            }

            const tierEl = perfCard.querySelector('.adm-ref-gauge-tier');
            if (tierEl) {
                tierEl.innerHTML =
                    totalNonCancelled > 0
                        ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg> ${shippedTotal.toLocaleString('en-IN')} of ${totalNonCancelled.toLocaleString('en-IN')} shipped`
                        : 'Awaiting first order';
            }

            const perfText = perfCard.querySelector('.adm-ref-perf-text');
            if (perfText) {
                perfText.innerHTML =
                    totalNonCancelled === 0
                        ? 'No orders recorded yet, so there is nothing to measure. This gauge fills as orders are dispatched and delivered.'
                        : `<strong style="color:#15803D;">${delCnt.toLocaleString('en-IN')} delivered</strong>, ${shipCnt.toLocaleString('en-IN')} in transit, <strong style="color:#8A681F;">${openCnt.toLocaleString('en-IN')} still open</strong>${cancelledCnt > 0 ? ` · ${cancelledCnt.toLocaleString('en-IN')} cancelled` : ''}.`;
            }

            const statBoxes = perfCard.querySelectorAll('.adm-ref-perf-stats-grid .adm-ref-stat-box');
            if (statBoxes.length >= 3) {
                const vDel = statBoxes[0].querySelector('.adm-ref-stat-box-val');
                const sDel = statBoxes[0].querySelector('span:last-child');
                if (vDel) vDel.textContent = delCnt.toLocaleString('en-IN');
                if (sDel && !sDel.classList.contains('adm-ref-stat-box-val')) {
                    sDel.textContent = `${fulfillRate.toFixed(1)}% of live orders`;
                }
                const vShip = statBoxes[1].querySelector('.adm-ref-stat-box-val');
                if (vShip) vShip.textContent = shipCnt.toLocaleString('en-IN');
                const vOpen = statBoxes[2].querySelector('.adm-ref-stat-box-val');
                if (vOpen) vOpen.textContent = openCnt.toLocaleString('en-IN');
            }
        }

        // Hydrate Fast Moving Catalog Lots / Catalogue Stock Levels + Ready Stock Banner
        const prods = Array.isArray(dash.products) ? dash.products : [];
        const rightCards = document.querySelectorAll('#tab-overview .adm-ref-right-col > .adm-ref-card');
        const stockCard = rightCards[0];
        if (stockCard) {
            const fmRows = Array.isArray(dash.fast_moving) ? dash.fast_moving : [];
            const titleEl = stockCard.querySelector('.adm-ref-card-title');
            if (titleEl) {
                titleEl.textContent = fmRows.length > 0 ? 'Fast Moving Catalog Lots' : 'Catalogue Stock Levels';
            }
            const dotColors = ['#8A681F', '#15803D', '#7E22CE', '#D97706'];
            const gradColors = [
                'linear-gradient(90deg, #8A681F, #D4AF37)',
                'linear-gradient(90deg, #15803D, #22C55E)',
                'linear-gradient(90deg, #7E22CE, #A855F7)',
                'linear-gradient(90deg, #D97706, #F59E0B)',
            ];
            const catList = stockCard.querySelector('.adm-ref-cat-list');
            if (catList) {
                if (fmRows.length > 0) {
                    const fmPeak = Math.max(1, ...fmRows.map((r) => Number(r.units || 0)));
                    catList.innerHTML = fmRows
                        .map((r, idx) => {
                            const pct = Math.max(4, Math.round((Number(r.units || 0) / fmPeak) * 100));
                            return `<div class="adm-ref-cat-item">
                                <div class="adm-ref-cat-top">
                                    <span class="adm-ref-cat-name"><span class="adm-ref-leg-dot" style="background:${dotColors[idx % 4]};"></span>${escapeText(r.title)}</span>
                                    <span class="adm-ref-cat-val">${Number(r.units || 0).toLocaleString('en-IN')} sold · ₹${Math.round(Number(r.revenue || 0)).toLocaleString('en-IN')}</span>
                                </div>
                                <div class="adm-ref-progress-track"><div class="adm-ref-progress-bar" style="width:${pct}%; background:${gradColors[idx % 4]};"></div></div>
                            </div>`;
                        })
                        .join('');
                } else if (prods.length > 0) {
                    const topStock = [...prods].sort((a, b) => Number(b.stock || 0) - Number(a.stock || 0)).slice(0, 4);
                    const sPeak = Math.max(1, Number(topStock[0]?.stock || 0));
                    catList.innerHTML =
                        topStock
                            .map((fp, idx) => {
                                const pct = Math.max(2, Math.round((Number(fp.stock || 0) / sPeak) * 100));
                                return `<div class="adm-ref-cat-item">
                                    <div class="adm-ref-cat-top">
                                        <span class="adm-ref-cat-name"><span class="adm-ref-leg-dot" style="background:${dotColors[idx % 4]};"></span>${escapeText(fp.name || 'Product')}</span>
                                        <span class="adm-ref-cat-val">${Number(fp.stock || 0).toLocaleString('en-IN')} pcs in stock</span>
                                    </div>
                                    <div class="adm-ref-progress-track"><div class="adm-ref-progress-bar" style="width:${pct}%; background:${gradColors[idx % 4]};"></div></div>
                                </div>`;
                            })
                            .join('') +
                        '<p style="font-size:0.7rem; color:#8A8378; font-weight:600; margin:6px 0 0;">Nothing has sold yet, so these are current stock levels, not sales velocity.</p>';
                } else {
                    catList.innerHTML =
                        '<p style="font-size:0.78rem; color:#8A8378; font-weight:600; text-align:center; padding:18px 6px; margin:0;">No products in the catalogue yet.</p>';
                }
            }

            const depotBanner = stockCard.querySelector('.adm-ref-depot-banner');
            if (depotBanner) {
                const inStk = Number(k.in_stock_count ?? prods.filter((p) => Number(p.stock || 0) > 0).length);
                const totP = Math.max(totalProductsAll, prods.length);
                const readyPct = Number(k.ready_stock_pct ?? (totP > 0 ? (inStk / totP) * 100 : 0));
                const lowCnt = Number(k.low_stock_count || 0);
                const txtSpan = depotBanner.querySelector('span[style*="color:#15803D"]');
                if (txtSpan) {
                    txtSpan.textContent =
                        totP > 0
                            ? `Ready stock: ${readyPct.toFixed(1)}% (${inStk.toLocaleString('en-IN')} of ${totP.toLocaleString('en-IN')} SKUs in stock)`
                            : 'No SKUs in the catalogue yet';
                }
                const lowPill = depotBanner.querySelector('.adm-ref-pill');
                if (lowPill) {
                    lowPill.className = `adm-ref-pill ${lowCnt > 0 ? 'danger' : 'emerald'}`;
                    lowPill.textContent = lowCnt > 0 ? `${lowCnt.toLocaleString('en-IN')} low` : 'All stocked';
                }
            }
        }

        // Hydrate 6-Stage Fulfillment Pipeline + click-to-filter
        const pipeCounts = [unfulCnt, procCnt, shipCnt, delCnt, cancelledCnt, refundCnt];
        const pipeFilters = ['unfulfilled', 'processing', 'dispatched', 'delivered', 'cancelled', 'all'];
        document.querySelectorAll('#tab-overview .adm-pipeline-wrap .adm-pipeline-step').forEach((stepEl, idx) => {
            if (idx < pipeCounts.length) {
                const cntEl = stepEl.querySelector('.adm-pipe-count');
                if (cntEl) cntEl.textContent = Number(pipeCounts[idx] || 0).toLocaleString('en-IN');
                if (idx === 0) stepEl.classList.toggle('active', pipeCounts[0] > 0);
                stepEl.setAttribute('onclick', `window.dtFilterOrdersByPipeline('${pipeFilters[idx]}')`);
            }
        });

        // Hydrate Revenue Analytics & Category Breakdown SaaS Cards
        const saasCards = document.querySelectorAll('#tab-overview .adm-charts-grid .adm-saas-chart-card');
        if (saasCards[0] && dash.revenue) {
            const rv = dash.revenue;
            const subEl = saasCards[0].querySelector('.adm-saas-card-sub');
            if (subEl && rv.range) subEl.innerHTML = `Multi-channel sales &bull; ${escapeText(rv.range)}`;
            const kpiValEl = saasCards[0].querySelector('.adm-saas-kpi-val');
            if (kpiValEl) kpiValEl.textContent = '₹' + Math.round(Number(rv.total || 0)).toLocaleString('en-IN');
            const deltaBadge = saasCards[0].querySelector('.adm-saas-delta-badge');
            if (deltaBadge) {
                const hasRevData = Number(rv.total || 0) > 0 || Number(rv.prevTotal || 0) > 0;
                if (hasRevData) {
                    const g = Number(rv.growth || 0);
                    const up = g >= 0;
                    deltaBadge.style.cssText = `background:${up ? '#DCFCE7' : '#FEE2E2'}; border:1px solid ${up ? '#86EFAC' : '#FCA5A5'}; color:${up ? '#15803D' : '#DC2626'}; padding:2px 8px; border-radius:12px; font-weight:800; font-size:0.7rem; display:inline-flex; align-items:center; gap:4px;`;
                    deltaBadge.innerHTML = `<span>${up ? '&#8599; +' : '&#8600; '}${g.toFixed(1)}%</span><small style="font-size:0.64rem; font-weight:600; color:${up ? '#166534' : '#991B1B'};">vs previous 7 days</small>`;
                } else {
                    deltaBadge.style.cssText =
                        'background:#F5F2EA; border:1px solid #E2DFD7; color:#645D54; padding:2px 8px; border-radius:12px; font-weight:700; font-size:0.7rem;';
                    deltaBadge.textContent = 'No sales in this window';
                }
            }
            const legVals = saasCards[0].querySelectorAll('.adm-saas-leg-val');
            if (legVals.length >= 2) {
                legVals[0].textContent = '₹' + Math.round(Number(rv.b2bTotal || 0)).toLocaleString('en-IN');
                legVals[1].textContent = '₹' + Math.round(Number(rv.b2cTotal || 0)).toLocaleString('en-IN');
            }
        }
        if (saasCards[1] && dash.categories) {
            const catData = dash.categories;
            const catSub = saasCards[1].querySelector('.adm-saas-card-sub');
            if (catSub) {
                catSub.innerHTML =
                    catData.mode === 'sales'
                        ? 'Sold value by category &bull; all time'
                        : 'Catalogue share &bull; nothing sold yet';
            }
            const catGrid = saasCards[1].querySelector('.adm-saas-category-grid');
            if (catGrid) {
                const items = Array.isArray(catData.items) ? catData.items.slice(0, 4) : [];
                const palette = [
                    ['#FAF5E8', '#D4AF37', '#8A681F', '#8A681F', 'linear-gradient(90deg, #8A681F, #D4AF37)', 'purple'],
                    ['#DCFCE7', '#86EFAC', '#15803D', '#15803D', 'linear-gradient(90deg, #15803D, #22C55E)', 'emerald'],
                    ['#F3E8FF', '#D8B4FE', '#7E22CE', '#7E22CE', 'linear-gradient(90deg, #7E22CE, #A855F7)', 'purple'],
                    ['#FEF3C7', '#FCD34D', '#D97706', '#B45309', 'linear-gradient(90deg, #D97706, #F59E0B)', 'rose'],
                ];
                catGrid.innerHTML =
                    items.length === 0
                        ? '<p style="font-size:0.78rem; color:#8A8378; font-weight:600; text-align:center; padding:16px 6px; margin:0; grid-column:1/-1;">No categories with products or sales yet.</p>'
                        : items
                              .map((cb, idx) => {
                                  const [cbTint, cbBorder, cbDot, cbText, cbBar, cbPill] = palette[idx % 4];
                                  const matchProds = prods.filter(
                                      (p) => (String(p.category || '').trim() || 'Uncategorised') === cb.name
                                  );
                                  const outCnt = matchProds.filter((p) => Number(p.stock || 0) <= 0).length;
                                  const stockLbl =
                                      outCnt > 0
                                          ? `${outCnt} not in stock`
                                          : matchProds.length > 0
                                            ? 'In Stock'
                                            : 'No SKUs';
                                  const pctVal = Number(cb.pct || 0);
                                  return `<div class="adm-saas-cat-pod" onclick="if(typeof switchAdmTab==='function')switchAdmTab('products')" style="background:linear-gradient(135deg, ${cbTint} 0%, #FFFFFF 100%); border-color:${cbBorder};">
                                      <div class="adm-saas-cat-top">
                                          <div class="adm-saas-cat-title-wrap">
                                              <div class="adm-saas-cat-icon" style="background:${cbTint}; border:1px solid ${cbBorder};"><span class="adm-saas-leg-dot" style="background:${cbDot};"></span></div>
                                              <span class="adm-saas-cat-name">${escapeText(cb.name)}</span>
                                          </div>
                                          <span class="adm-ref-pill ${cbPill}" style="font-size:0.64rem; padding:1px 6px;">${pctVal.toFixed(1)}%</span>
                                      </div>
                                      <div class="adm-saas-cat-amt" style="color:${cbText};">${
                                          catData.mode === 'sales'
                                              ? '₹' + Math.round(Number(cb.value || 0)).toLocaleString('en-IN')
                                              : Number(cb.units || 0).toLocaleString('en-IN') + ' SKUs'
                                      }</div>
                                      <div class="adm-saas-cat-progress"><div class="adm-saas-cat-bar" style="width:${Math.max(2, Math.min(100, pctVal))}%; background:${cbBar};"></div></div>
                                      <div class="adm-saas-cat-footer">
                                          <span>${
                                              catData.mode === 'sales'
                                                  ? `${Number(cb.units || 0).toLocaleString('en-IN')} pcs sold`
                                                  : `${Number(cb.units || 0).toLocaleString('en-IN')} product${Number(cb.units || 0) === 1 ? '' : 's'}`
                                          }</span>
                                          <span style="color:${outCnt > 0 ? '#D97706' : '#15803D'}; font-weight:700; display:inline-flex; align-items:center; gap:4px;"><span style="display:inline-block; width:5px; height:5px; border-radius:50%; background:currentColor;"></span>${stockLbl}</span>
                                      </div>
                                  </div>`;
                              })
                              .join('');
            }
        }

        // Hydrate Bottom Overview Recent Order Stream Table
        const streamBody = document.querySelector('#tab-overview .adm-table-card .adm-table tbody');
        if (streamBody) {
            const chanStyles = {
                wholesale: ['background:#FAF5E8; color:#8A681F;', 'Wholesale B2B'],
                reseller: ['background:#F3E8FF; color:#7E22CE;', 'Reseller'],
                whatsapp: ['background:#DCFCE7; color:#15803D;', 'WhatsApp'],
                retail: ['background:#F8F6F0; color:#645D54;', 'B2C Retail'],
            };
            const fulMap = {
                unfulfilled: ['warning', 'Unfulfilled'],
                processing: ['info', 'Processing'],
                dispatched: ['gold', 'Dispatched'],
                delivered: ['success', 'Delivered'],
                cancelled: ['danger', 'Cancelled'],
            };
            const payLblMap = {
                paid: ['#15803D', 'Paid'],
                pending: ['#B45309', 'Payment pending'],
                credit: ['#7E22CE', 'On credit'],
                refunded: ['#DC2626', 'Refunded'],
            };
            if (overviewOrders.length === 0) {
                streamBody.innerHTML =
                    '<tr><td colspan="7" style="text-align:center; padding:26px 10px; color:#8A8378; font-weight:600; font-size:0.82rem;">No orders yet. Every real checkout &mdash; retail, wholesale, reseller or WhatsApp &mdash; will appear here.</td></tr>';
            } else {
                streamBody.innerHTML = overviewOrders
                    .slice(0, 6)
                    .map((so) => {
                        const rawPhone = normalizeWaPhone(so.phone);
                        const chKey = String(so.channel || 'retail').toLowerCase();
                        const [chCss, chName] = chanStyles[chKey] || [chanStyles.retail[0], chKey.toUpperCase()];
                        const [bCls, bTxt] = fulMap[String(so.status || 'unfulfilled').toLowerCase()] || [
                            'info',
                            String(so.status || 'Processing'),
                        ];
                        const [pCol, pTxt] = payLblMap[String(so.payment_status || 'pending').toLowerCase()] || [
                            '#645D54',
                            String(so.payment_status || 'Pending'),
                        ];
                        const units = Number(so.items_units || 0);
                        const lines = Number(so.items_count || 0);
                        const itemCell = so.first_item_title
                            ? `${escapeText(so.first_item_title)} <small style="color:#8C8478;">(Qty: ${units.toLocaleString('en-IN')} pc${units === 1 ? '' : 's'})</small>${
                                  lines > 1
                                      ? `<br><small style="color:#8C8478;">+ ${(lines - 1).toLocaleString('en-IN')} more line item${lines === 2 ? '' : 's'}</small>`
                                      : ''
                              }`
                            : escapeText(so.items || 'Order items');
                        const waCol = rawPhone
                            ? `<a class="adm-action-btn wa" href="https://wa.me/${escapeText(rawPhone)}?text=${encodeURIComponent(`Hello ${so.customer}, regarding your order ${so.id} with DT Brand's.`)}" target="_blank" rel="noopener" title="Message this customer on WhatsApp"><svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg></a>`
                            : '<small style="color:#A8A29E; font-weight:600;">&mdash;</small>';
                        return `<tr>
                            <td><strong>${escapeText(so.id)}</strong><br><small style="color:#8C8478;">${escapeText(formatDateShort(so.date))}</small></td>
                            <td><strong>${escapeText(so.customer)}</strong>${
                                rawPhone
                                    ? `<br><small style="color:#8A681F;">+${escapeText(rawPhone)}</small>`
                                    : '<br><small style="color:#A8A29E;">No phone on file</small>'
                            }</td>
                            <td><span style="font-weight:700; ${chCss} padding:2px 6px; border-radius:4px;">${escapeText(chName)}</span></td>
                            <td>${itemCell}</td>
                            <td><strong>₹${Math.round(Number(so.total || 0)).toLocaleString('en-IN')}</strong><br><small style="color:${pCol};">${escapeText(pTxt)}${so.payment ? ' (' + escapeText(so.payment) + ')' : ''}</small></td>
                            <td><span class="adm-badge ${bCls}">${escapeText(bTxt)}</span></td>
                            <td>${waCol}</td>
                        </tr>`;
                    })
                    .join('');
            }
        }

        // Hydrate Mobile App Dashboard Suite Cards & Activity Stream
        const mobileSuite = document.querySelector('#tab-overview .adm-mobile-dashboard-suite');
        if (mobileSuite) {
            const mBalVal = mobileSuite.querySelector('.adm-app-bal-val');
            if (mBalVal) {
                const tsAmt = Math.round(Number(k.today_sales || 0));
                mBalVal.innerHTML = `₹${tsAmt.toLocaleString('en-IN')} <small style="font-size:11px; color:#4ADE80; font-family:'Plus Jakarta Sans'; font-weight:700;">Live Sync</small>`;
            }
            const mGaugeVal = mobileSuite.querySelector('.adm-app-gauge-val');
            const mGaugeSub = mobileSuite.querySelector('.adm-app-gauge-sub');
            const stockTarget = Number(
                (dash.gauge && dash.gauge.target) || Math.max(500, Number(k.total_stock_qty || 0))
            );
            if (mGaugeVal) mGaugeVal.textContent = Number(k.total_stock_qty || 0).toLocaleString('en-IN');
            if (mGaugeSub) mGaugeSub.textContent = `/ ${stockTarget.toLocaleString('en-IN')} Pcs`;
            const statPods = mobileSuite.querySelectorAll('.adm-app-stat-val');
            if (statPods.length >= 2) {
                statPods[0].textContent = `${Number(k.total_stock_qty || 0).toLocaleString('en-IN')} Units (${totalProductsAll.toLocaleString('en-IN')} SKUs)`;
                statPods[1].textContent = `${Number(k.live_orders_today || 0).toLocaleString('en-IN')} Today`;
            }
            const streamCards = mobileSuite.querySelectorAll('.adm-app-stream-card');
            if (streamCards.length >= 4) {
                const wsOrders = overviewOrders.filter(
                    (o) =>
                        String(o.channel || '').toLowerCase() === 'wholesale' &&
                        String(o.status || '').toLowerCase() !== 'cancelled'
                );
                const rsOrders = overviewOrders.filter(
                    (o) =>
                        String(o.channel || '').toLowerCase() === 'reseller' &&
                        String(o.status || '').toLowerCase() !== 'cancelled'
                );
                const wsRev = wsOrders.reduce((s, o) => s + Number(o.total || 0), 0);
                const rsRev = rsOrders.reduce((s, o) => s + Number(o.total || 0), 0);
                const setStreamBadge = (card, txt) => {
                    const b = card.querySelector('.adm-app-stream-top > span:last-child, .adm-app-act-badge');
                    if (b) b.textContent = txt;
                };
                setStreamBadge(streamCards[0], `${wsOrders.length} order${wsOrders.length === 1 ? '' : 's'}`);
                const c0Sub = streamCards[0].querySelector('.adm-app-stream-sub');
                const c0Price = streamCards[0].querySelector('.adm-app-stream-price');
                if (c0Sub)
                    c0Sub.textContent = `${Number(k.wholesale_count || 0)} Active Wholesaler${Number(k.wholesale_count || 0) === 1 ? '' : 's'}`;
                if (c0Price) c0Price.textContent = formatShortInr(wsRev);
                setStreamBadge(streamCards[1], `${rsOrders.length} order${rsOrders.length === 1 ? '' : 's'}`);
                const c1Sub = streamCards[1].querySelector('.adm-app-stream-sub');
                const c1Price = streamCards[1].querySelector('.adm-app-stream-price');
                if (c1Sub)
                    c1Sub.textContent = `${Number(k.reseller_count || 0)} Reseller${Number(k.reseller_count || 0) === 1 ? '' : 's'} Active`;
                if (c1Price) c1Price.textContent = formatShortInr(rsRev);
                setStreamBadge(streamCards[2], `${totalProductsAll.toLocaleString('en-IN')} Active SKUs`);
                const c2Price = streamCards[2].querySelector('.adm-app-stream-price');
                if (c2Price) c2Price.textContent = `${Number(k.total_stock_qty || 0).toLocaleString('en-IN')} Pcs`;
                const c3Sub = streamCards[3].querySelector('.adm-app-stream-sub');
                const c3Price = streamCards[3].querySelector('.adm-app-stream-price');
                const pendAmt = Math.round(Number(k.pending_payments || 0));
                setStreamBadge(streamCards[3], pendAmt > 0 ? 'Pending' : 'Cleared');
                if (c3Sub)
                    c3Sub.textContent =
                        pendAmt > 0 ? `₹${pendAmt.toLocaleString('en-IN')} Pending` : 'All Invoices Cleared';
                if (c3Price) c3Price.textContent = `₹${pendAmt.toLocaleString('en-IN')}`;
            }
            const actList = mobileSuite.querySelector('.adm-app-activity-list');
            if (actList) {
                if (overviewOrders.length === 0) {
                    actList.innerHTML =
                        '<div class="adm-app-activity-item" style="justify-content:center; color:#8A8378; font-weight:600; font-size:0.8rem; padding:18px 10px;">No recent activity yet.</div>';
                } else {
                    actList.innerHTML = overviewOrders
                        .slice(0, 4)
                        .map((act) => {
                            const st = String(act.status || 'unfulfilled').toLowerCase();
                            const isDel = st === 'delivered';
                            const isShip = st === 'dispatched';
                            const bg = isDel ? '#DCFCE7' : isShip ? '#FAF5E8' : '#FEF3C7';
                            const fg = isDel ? '#15803D' : isShip ? '#8A681F' : '#B45309';
                            const lbl = isDel
                                ? 'Delivered'
                                : isShip
                                  ? 'In Transit'
                                  : st.charAt(0).toUpperCase() + st.slice(1);
                            return `<a href="/admin/orders/view.php?id=${encodeURIComponent(act.db_id || act.id)}" class="adm-app-activity-item">
                                <div class="adm-app-act-left">
                                    <div class="adm-app-act-icon-pod" style="background:${bg}; color:${fg};">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                                    </div>
                                    <div class="adm-app-act-meta">
                                        <span class="adm-app-act-title">${escapeText(act.first_item_title || act.customer || 'Order')}${Number(act.items_units || 0) > 0 ? ' (' + Number(act.items_units).toLocaleString('en-IN') + ' Pcs)' : ''}</span>
                                        <span class="adm-app-act-sub">#${escapeText(act.id)} &bull; ₹${Math.round(Number(act.total || 0)).toLocaleString('en-IN')} ${escapeText(String(act.channel || 'retail').toUpperCase())}</span>
                                    </div>
                                </div>
                                <div class="adm-app-act-right">
                                    <span class="adm-app-act-badge" style="background:${bg}; color:${fg};">${escapeText(lbl)}</span>
                                </div>
                            </a>`;
                        })
                        .join('');
                }
            }
        }

        // Redraw overview canvas charts after data hydration
        if (typeof window.dtRenderOverviewCharts === 'function') {
            window.dtRenderOverviewCharts();
        }
        const valSum = prods.reduce((s, p) => s + Number(p.stock || 0) * Number(p.retail_price || 0), 0);
        setEl('admProdTabTotalBadge', Number(k.total_products || prods.length).toLocaleString('en-IN'));
        setEl('admProdTabCatsBadge', Number(k.total_categories || 0).toLocaleString('en-IN'));
        setEl('admProdTabBrandsBadge', Number((dash.brands_list || []).length).toLocaleString('en-IN'));
        setEl('admProdTabFeatBadge', Number(k.featured_count || 0).toLocaleString('en-IN'));
        setEl('admProdTabBestBadge', Number(k.bestseller_count || 0).toLocaleString('en-IN'));
        setEl('admProdTabNewBadge', Number(k.new_arrival_count || 0).toLocaleString('en-IN'));
        setEl('admProdTabTotalKpi', `${Number(k.total_products || prods.length).toLocaleString('en-IN')} Products`);
        setEl('admProdTabStockKpi', `${Number(k.total_stock_qty || 0).toLocaleString('en-IN')} Units`);
        setEl('admProdTabValKpi', '₹' + valSum.toLocaleString('en-IN'));
        setEl(
            'admProdTabMarginKpi',
            `${Number(k.avg_margin_pct || 0) > 0 ? '+' + Number(k.avg_margin_pct).toFixed(1) + '% Margin' : '0% Margin'}`
        );
        const catSel = document.getElementById('admProdCatFilter');
        if (catSel && Array.isArray(dash.categories_list) && dash.categories_list.length > 0) {
            catSel.innerHTML =
                '<option value="all">All Categories</option>' +
                dash.categories_list
                    .map((c) => `<option value="${escapeText(c.name)}">${escapeText(c.name)}</option>`)
                    .join('');
        }
        const brandSel = document.getElementById('admProdBrandFilter');
        if (brandSel && Array.isArray(dash.brands_list)) {
            brandSel.innerHTML =
                '<option value="all">All Brands</option>' +
                dash.brands_list
                    .map((b) => `<option value="${escapeText(b.name)}">${escapeText(b.name)}</option>`)
                    .join('');
        }

        // Tab: WhatsApp CRM audience & lead badge
        const waLeads = Array.isArray(dash.wa_leads) ? dash.wa_leads : [];
        setEl('admWaTabLeadCount', `${waLeads.length} Verified Contacts`);
        const waAudSel = document.getElementById('admBroadcastAudience');
        if (waAudSel) {
            const tc = Number(k.total_customers || 0);
            const wc = Number(k.wholesale_count || 0);
            const rc = Number(k.reseller_count || 0);
            waAudSel.innerHTML = `<option value="all">All Registered Contacts (${tc})</option><option value="wholesalers">Verified Wholesalers Only (${wc})</option><option value="resellers">Active Resellers (${rc})</option><option value="vip">Retail Customers (${Math.max(0, tc - wc - rc)})</option>`;
        }

        // Tab: Reports & GST
        setEl('admRepTaxableVal', '₹' + Number(k.net_revenue || 0).toLocaleString('en-IN'));
        setEl('admRepGstVal', '₹' + Number(k.gst_collected || 0).toLocaleString('en-IN'));
        setEl(
            'admRepCgstSgst',
            `CGST: ₹${Number((k.gst_collected || 0) / 2).toLocaleString('en-IN')} | SGST: ₹${Number((k.gst_collected || 0) / 2).toLocaleString('en-IN')}`
        );
        setEl('admRepDiscountVal', '₹' + Number(k.discount_given || 0).toLocaleString('en-IN'));
        const hsnRows = Array.isArray(dash.hsn_breakdown) ? dash.hsn_breakdown : [];
        setHtml(
            'admReportsHsnBody',
            hsnRows.length > 0
                ? hsnRows
                      .map((h) => {
                          const txv = Number(h.taxable_value || 0);
                          return `<tr><td><code>${escapeText(h.hsn_code || '5007')}</code></td><td>${Number(h.line_count || 0)} order item(s)</td><td>5%</td><td>${Number(h.qty || 0).toLocaleString('en-IN')} pcs</td><td>₹${txv.toLocaleString('en-IN')}</td><td><strong>₹${Math.round(txv * 0.05).toLocaleString('en-IN')}</strong></td></tr>`;
                      })
                      .join('')
                : '<tr><td colspan="6" style="text-align:center; padding:28px 16px; color:#64748B;">No itemized HSN tax entries recorded yet.</td></tr>'
        );

        // Tab: Pricing
        const coupons = Array.isArray(dash.coupons_list) ? dash.coupons_list : [];
        const activeCoupons = coupons.filter((c) => String(c.status || '').toLowerCase() === 'active');
        setEl('admPricingMarginVal', `${Number(k.avg_margin_pct || 0).toFixed(1)}%`);
        setEl('admPricingCouponsVal', `${activeCoupons.length} Codes`);
        setEl('admPricingCouponsBadge', activeCoupons[0] ? String(activeCoupons[0].code) : 'None active');

        // Tab: Reviews
        const revCnts = dash.review_counts || {};
        const revs = Array.isArray(dash.reviews_list) ? dash.reviews_list : [];
        setHtml(
            'admRevTabRatingBadge',
            `<svg width="11" height="11" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><span>${Number(revCnts.avg || 0).toFixed(1)} Rating</span>`
        );
        setEl('admRevTabPendingLink', `Pending Moderation (${Number(revCnts.pending || 0)})`);
        const setSpan = (id, txt) => {
            const el = document.querySelector(`#${id} span`);
            if (el) el.innerHTML = el.querySelector('svg') ? el.querySelector('svg').outerHTML + txt : txt;
        };
        setSpan('admRevSubAll', `All Reviews (${Number(revCnts.total || 0)})`);
        setSpan('admRevSubPending', `Pending (${Number(revCnts.pending || 0)})`);
        setSpan('admRevSubApproved', `Approved (${Number(revCnts.approved || 0)})`);
        setSpan('admRevSubRejected', `Rejected (${Number(revCnts.rejected || 0)})`);
        if (document.getElementById('admReviewsTabBody')) {
            setHtml(
                'admReviewsTabBody',
                revs.length > 0
                    ? revs
                          .map((rv) => {
                              const st = String(rv.status || 'approved').toLowerCase();
                              const cls = st === 'approved' ? 'success' : st === 'pending' ? 'warning' : 'danger';
                              return `<tr><td><strong>${escapeText(rv.customer_name || 'Buyer')}</strong><br><small style="color:#7A7266;">${rv.verified_buyer ? 'Verified Buyer' : 'Customer Review'}</small></td><td><strong>${escapeText(rv.product_title || 'Product #' + rv.product_id)}</strong><br><small style="color:#8A681F;">SKU: ${escapeText(rv.product_sku || '-')}</small></td><td><span style="color:#B8860B; font-weight:800;">★ ${Number(rv.rating || 5).toFixed(1)}</span></td><td>"${escapeText(rv.review_text || '')}"</td><td>${escapeText(String(rv.created_at || '').slice(0, 16) || 'Recent')}</td><td><span class="adm-badge ${cls}">${escapeText(st.charAt(0).toUpperCase() + st.slice(1))}</span></td><td><div class="adm-action-btn-group"><button type="button" class="adm-action-btn dt-btn dt-btn-pale" title="Approve Review" onclick="window.moderateTabReview(${Number(rv.id)}, 'approved', this)">✓</button><a href="/admin/reviews/?review_id=${Number(rv.id)}" class="adm-action-btn dt-btn dt-btn-pale" style="text-decoration:none;" title="View">View</a></div></td></tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="7" style="text-align:center; padding:32px; color:#64748B;">No customer reviews submitted yet.</td></tr>'
            );
        }

        // Tab: Shipping
        const ships = Array.isArray(dash.shipping_orders) ? dash.shipping_orders : [];
        setEl('admShippingTabCount', `${ships.length} Shipments`);
        if (document.getElementById('admShippingTabBody')) {
            setHtml(
                'admShippingTabBody',
                ships.length > 0
                    ? ships
                          .map((s) => {
                              const ord = String(s.order_number || 'ORD-' + s.id);
                              const st = String(s.fulfillment_status || s.order_status || 'processing');
                              return `<tr><td><code>${escapeText(s.tracking_number || s.awb_number || 'Pending AWB')}</code></td><td><strong><a href="/admin/orders/view.php?id=${encodeURIComponent(ord)}" style="color:#8A681F;text-decoration:none;">${escapeText(ord)}</a></strong></td><td>${escapeText(s.courier_name || s.courier_partner || 'Unassigned')}</td><td>${escapeText([s.city, s.state].filter(Boolean).join(', ') || '—')}</td><td>${escapeText(String(s.channel || 'Retail').toUpperCase())}</td><td><span class="adm-badge ${st === 'delivered' ? 'success' : 'info'}">${escapeText(st)}</span></td><td><button type="button" class="adm-btn-secondary adm-btn-sm dt-btn dt-btn-pale" data-order-wa="${escapeText(ord)}">WhatsApp Track</button></td></tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="7" style="text-align:center; padding:32px 16px; color:#64748B;">No active shipments or manifests yet.</td></tr>'
            );
        }

        // Tab: Marketing
        if (document.getElementById('admMarketingTabBody')) {
            setHtml(
                'admMarketingTabBody',
                coupons.length > 0
                    ? coupons
                          .map((c) => {
                              const val =
                                  String(c.discount_type || 'percentage') === 'percentage'
                                      ? `${Number(c.discount_value || 0)}% Off`
                                      : `Flat ₹${Number(c.discount_value || 0)} Off`;
                              const st = String(c.status || 'active').toLowerCase();
                              return `<tr><td><code style="font-weight:800; color:#8A681F; font-size:0.9rem;">${escapeText(c.code)}</code></td><td>${escapeText(val)}</td><td>₹${Number(c.min_order_value || 0).toLocaleString('en-IN')}</td><td>${escapeText(String(c.channel || 'all').toUpperCase())}</td><td>${Number(c.used_count || 0)} uses</td><td><span class="adm-badge ${st === 'active' ? 'success' : 'warning'}">${escapeText(st)}</span></td></tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="6" style="text-align:center; padding:28px 16px; color:#64748B;">No promotional coupons created yet.</td></tr>'
            );
        }

        // Tab: Media
        const mediaFiles = Number(sc.media_files || 0);
        setEl('admMediaTabBadge', mediaFiles > 0 ? `${mediaFiles} Vault Files` : `${prods.length} Catalog Assets`);
        if (document.getElementById('admMediaTabGrid') && prods.length > 0) {
            setHtml(
                'admMediaTabGrid',
                prods
                    .slice(0, 8)
                    .map(
                        (p) =>
                            `<div class="adm-card" style="padding:8px; text-align:center;"><img src="${escapeText(p.image || '/assets/images/product1.webp')}" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" style="width:100%; height:110px; object-fit:cover; border-radius:6px;" alt="${escapeText(p.name)}"><div style="font-size:0.7rem; font-weight:700; margin-top:6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeText(p.sku || p.name)}</div></div>`
                    )
                    .join('')
            );
        }

        // Tab: Notifications
        const notifs = Array.isArray(dash.notifications_list) ? dash.notifications_list : [];
        if (document.getElementById('admNotifTabBody')) {
            setHtml(
                'admNotifTabBody',
                notifs.length > 0
                    ? notifs
                          .map((nt) => {
                              const ntPaused =
                                  nt.is_active === 0 ||
                                  ['inactive', 'paused', 'disabled', 'draft'].includes(String(nt.status || '').toLowerCase());
                              return `<tr><td><strong>${escapeText(nt.title || nt.template_key || 'Template')}</strong></td><td>${escapeText(String(nt.channel || 'email').toUpperCase())}</td><td>${escapeText(nt.subject || nt.template_key || '—')}</td><td><span class="adm-badge ${ntPaused ? 'warning' : 'success'}">${ntPaused ? 'Paused' : 'Active'}</span></td><td><a href="/admin/notifications/templates.php" class="adm-btn-secondary adm-btn-sm dt-btn dt-btn-pale" style="text-decoration:none;">Configure</a></td></tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="5" style="text-align:center; padding:28px 16px; color:#64748B;">No notification templates saved yet.</td></tr>'
            );
        }

        // Tab: Users
        const usersList = Array.isArray(dash.users_list) ? dash.users_list : [];
        if (document.getElementById('admUsersTabBody') && usersList.length > 0) {
            setHtml(
                'admUsersTabBody',
                usersList
                    .map((u) => {
                        const st = String(u.status || 'active').toLowerCase();
                        return `<tr><td><strong>${escapeText(u.name || 'Admin')}</strong></td><td>${escapeText(u.email || '')}</td><td><span class="adm-badge gold">${escapeText(String(u.role || 'admin').replace(/_/g, ' '))}</span></td><td>${escapeText(String(u.last_login || 'Active'))}</td><td><span class="adm-badge ${st === 'active' ? 'success' : 'warning'}">${escapeText(st)}</span></td></tr>`;
                    })
                    .join('')
            );
        }

        // Tab: Customers Directory (`#admCustomersTableBody`)
        const custRaw = Array.isArray(dash.customers_raw) ? dash.customers_raw : [];
        if (document.getElementById('admCustomersTableBody')) {
            setHtml(
                'admCustomersTableBody',
                custRaw.length > 0
                    ? custRaw
                          .slice(0, 25)
                          .map((cust) => {
                              const rawPh = normalizeWaPhone(cust.phone);
                              const cType = String(cust.type || 'retail').toUpperCase();
                              const bCls = cType === 'WHOLESALE' ? 'gold' : cType === 'RESELLER' ? 'warning' : 'info';
                              const cityStr = [cust.city, cust.state].filter(Boolean).join(', ') || 'Surat, Gujarat';
                              return `<tr>
                                  <td><strong>${escapeText(cust.name || 'Customer #' + cust.id)}</strong></td>
                                  <td>${escapeText(cust.phone || '—')}<br><small style="color:#7A7266;">${escapeText(cust.email || 'No email registered')}</small></td>
                                  <td>${escapeText(cityStr)}</td>
                                  <td>${Number(cust.total_orders || 0).toLocaleString('en-IN')} Orders</td>
                                  <td><strong>₹${Number(cust.lifetime_spend || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></td>
                                  <td><span class="adm-badge ${bCls}">${escapeText(cType)}</span></td>
                                  <td>${
                                      rawPh
                                          ? `<button type="button" class="adm-action-btn wa dt-btn dt-btn-emerald" title="WhatsApp Customer" data-wa-phone="${escapeText(rawPh)}" data-wa-msg="${escapeText(`Namaste ${cust.name || 'Customer'} ji, from DT Brand & Jai Hanuman Tex...`)}"><svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg></button>`
                                          : '—'
                                  }</td>
                              </tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="7" style="text-align:center; padding:32px 16px; color:#64748B;">No customer records registered yet.</td></tr>'
            );
        }

        // Tab: Inventory
        const invBadge = document.querySelector('#tab-inventory .adm-page-title .adm-badge');
        if (invBadge) invBadge.textContent = `${Number(k.total_stock_qty || 0).toLocaleString('en-IN')} Total Units`;
        const invBody = document.querySelector('#tab-inventory tbody');
        if (invBody) {
            invBody.innerHTML =
                prods.length > 0
                    ? prods
                          .slice(0, 20)
                          .map((p) => {
                              const stk = Number(p.stock || 0);
                              const health = stk > 10 ? 'Optimal' : stk > 0 ? 'Low Stock' : 'Out of Stock';
                              const bCls = stk > 10 ? 'success' : stk > 0 ? 'warning' : 'danger';
                              const actUrl =
                                  stk <= 5
                                      ? `/admin/inventory/stock-in.php?sku=${encodeURIComponent(p.sku || '')}`
                                      : `/admin/inventory/adjustment.php?sku=${encodeURIComponent(p.sku || '')}`;
                              return `<tr>
                                  <td><strong>${escapeText(p.sku || 'SKU-')}</strong><br><small>${escapeText(p.name || 'Ethnic Saree')}</small></td>
                                  <td>Surat Central Depot</td>
                                  <td><strong>${stk.toLocaleString('en-IN')} units</strong></td>
                                  <td>0 units</td>
                                  <td><strong style="color:${stk > 10 ? '#15803D' : '#DC2626'};">${stk.toLocaleString('en-IN')} units</strong></td>
                                  <td><span class="adm-badge ${bCls}">${health}</span></td>
                                  <td><a href="${actUrl}" class="adm-btn-secondary adm-btn-sm dt-btn dt-btn-pale" style="text-decoration:none;">${stk <= 5 ? 'Restock' : 'Adjust'}</a></td>
                              </tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="7" style="text-align:center; padding:32px 16px; color:#64748B;">No products in warehouse catalog.</td></tr>';
        }

        // Tab: Payments Ledger
        const payBody = document.querySelector('#tab-payments tbody');
        const payTxns = Array.isArray(dash.payment_transactions) ? dash.payment_transactions : [];
        if (payBody) {
            payBody.innerHTML =
                payTxns.length > 0
                    ? payTxns
                          .map((txn) => {
                              const st = String(txn.status || 'Captured');
                              const isOk = ['captured', 'settled', 'paid', 'success'].includes(st.toLowerCase());
                              return `<tr>
                                  <td><code>${escapeText(txn.utr_reference || 'TXN-' + (txn.id || ''))}</code></td>
                                  <td>${escapeText(txn.order_number || 'ORD-' + (txn.id || ''))}</td>
                                  <td>${escapeText(txn.customer_name || 'Direct Customer')}</td>
                                  <td>${escapeText(String(txn.gateway || txn.payment_method || 'Instant UPI').toUpperCase())}</td>
                                  <td><strong>₹${Number(txn.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></td>
                                  <td><span class="adm-badge ${isOk ? 'success' : 'warning'}">${escapeText(st)}</span></td>
                              </tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="6" style="text-align:center; padding:32px 16px; color:#64748B;">No recorded payment transactions yet.</td></tr>';
        }

        // Tab: Products title badge
        const prodTitleBadge = document.querySelector('#tab-products .adm-page-title .adm-badge');
        if (prodTitleBadge) {
            const pCnt = Number(k.total_products || prods.length);
            prodTitleBadge.textContent = `${pCnt.toLocaleString('en-IN')} SKU${pCnt === 1 ? '' : 's'}`;
        }

        // Live Sync Status Timestamp
        const syncLbl = document.getElementById('admLiveSyncStatus');
        if (syncLbl) {
            const nowStr = new Date().toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: true,
            });
            syncLbl.innerHTML = `<span style="width:6px;height:6px;border-radius:50%;background:#15803D;display:inline-block;"></span><span>D1 SQL Synced · ${nowStr}</span>`;
        }
    }

    let liveRefreshInFlight = false;
    window.dtRefreshLiveDashboard = async function (opts = {}) {
        if (!isOverviewDashboard() || liveRefreshInFlight) return null;
        liveRefreshInFlight = true;
        const btn = opts.btn || document.getElementById('admLiveSyncBtn');
        if (btn) btn.classList.add('is-syncing');
        try {
            const res = await fetch('/api/reports.php?action=dashboard&_ts=' + Date.now(), {
                credentials: 'same-origin',
                cache: 'no-store',
                headers: { Accept: 'application/json' },
            });
            const payload = await res.json().catch(() => null);
            if (payload && payload.success && payload.data) {
                window.DT_DASH = payload.data;
                hydrateSidebarAndStatus();
                if (!opts.quiet) {
                    notify('Dashboard synced with live D1 SQL database.');
                }
                return payload.data;
            }
        } catch {
            if (!opts.quiet) notify('Unable to reach live SQL sync endpoint.', 'error');
        } finally {
            liveRefreshInFlight = false;
            if (btn) btn.classList.remove('is-syncing');
        }
        return null;
    };

    function injectOverviewLiveControls() {
        // 1. Live SQL Sync status + button inside Desktop Overview Command Header
        const actionsBar = document.querySelector('#tab-overview > .adm-page-head .adm-page-actions');
        if (actionsBar && !document.getElementById('admLiveSyncBtn')) {
            const syncPill = document.createElement('span');
            syncPill.id = 'admLiveSyncStatus';
            const nowStr = new Date().toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: true,
            });
            syncPill.innerHTML = `<span style="width:6px;height:6px;border-radius:50%;background:#15803D;display:inline-block;"></span><span>D1 SQL Synced · ${nowStr}</span>`;

            const syncBtn = document.createElement('button');
            syncBtn.type = 'button';
            syncBtn.id = 'admLiveSyncBtn';
            syncBtn.className = 'adm-btn-secondary dt-btn dt-btn-pale';
            syncBtn.title = 'Pull live metrics and tables directly from Cloudflare D1 SQL';
            syncBtn.innerHTML =
                '<svg viewBox="0 0 24 24" width="13" height="13" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>' +
                '<span>Sync SQL</span>';
            syncBtn.addEventListener('click', function () {
                window.dtRefreshLiveDashboard({ btn: syncBtn, quiet: false });
            });
            actionsBar.insertBefore(syncBtn, actionsBar.firstChild);
            actionsBar.insertBefore(syncPill, syncBtn);
        }

        // 2. Make Mobile Hero Status Chip tap-to-sync
        const mobileChip = document.querySelector('#tab-overview .adm-mobile-dashboard-suite .adm-app-status-chip');
        if (mobileChip && !mobileChip.dataset.dtSyncWired) {
            mobileChip.dataset.dtSyncWired = '1';
            mobileChip.style.cursor = 'pointer';
            mobileChip.setAttribute('role', 'button');
            mobileChip.setAttribute('title', 'Tap to sync live D1 SQL metrics');
            mobileChip.addEventListener('click', function () {
                window.dtRefreshLiveDashboard({ btn: mobileChip, quiet: false });
            });
        }

        // 3. Subnav Horizontal Scroll Assist Button for laptops when tabs overflow
        const subnav = document.getElementById('admSubnavStrip');
        if (subnav && !document.getElementById('admSubnavScrollNext')) {
            subnav.addEventListener(
                'wheel',
                function (e) {
                    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && subnav.scrollWidth > subnav.clientWidth) {
                        e.preventDefault();
                        subnav.scrollLeft += e.deltaY;
                    }
                },
                { passive: false }
            );
            const scrollBtn = document.createElement('button');
            scrollBtn.type = 'button';
            scrollBtn.id = 'admSubnavScrollNext';
            scrollBtn.className = 'adm-subnav-scroll-btn';
            scrollBtn.title = 'Scroll navigation tabs';
            scrollBtn.setAttribute('aria-label', 'Scroll navigation tabs');
            scrollBtn.innerHTML =
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>';
            const syncScrollVisibility = () => {
                const overflows = subnav.scrollWidth > subnav.clientWidth + 6;
                scrollBtn.style.display = overflows ? 'inline-flex' : 'none';
                const atEnd = subnav.scrollLeft + subnav.clientWidth >= subnav.scrollWidth - 8;
                scrollBtn.style.transform = atEnd ? 'rotate(180deg)' : '';
            };
            scrollBtn.addEventListener('click', function () {
                const atEnd = subnav.scrollLeft + subnav.clientWidth >= subnav.scrollWidth - 8;
                subnav.scrollBy({ left: atEnd ? -340 : 340, behavior: 'smooth' });
            });
            subnav.appendChild(scrollBtn);
            subnav.addEventListener('scroll', syncScrollVisibility, { passive: true });
            window.addEventListener('resize', syncScrollVisibility);
            setTimeout(syncScrollVisibility, 80);
        }
    }

    function initLiveAutoSync() {
        injectOverviewLiveControls();
        if (!isOverviewDashboard() || window.__dtLiveSyncStarted) return;
        window.__dtLiveSyncStarted = true;
        setInterval(function () {
            if (document.visibilityState !== 'visible') return;
            if (document.querySelector('.adm-modal-backdrop.open, .adm-modal-overlay.open')) return;
            const palette = document.getElementById('dtCommandPalette');
            if (palette && palette.style.display === 'flex') return;
            window.dtRefreshLiveDashboard({ quiet: true });
        }, 20000);
    }

    // 5. Dynamic `?id=...` hydration across Products, Orders, and Customers detail/edit pages
    async function hydrateDetailPage() {
        const params = new URLSearchParams(window.location.search);
        const rawId = (params.get('id') || params.get('order_id') || params.get('order_number') || '').trim();
        const numId = Number(rawId);
        const p = window.location.pathname;

        // Note: /admin/products/edit.php, add.php?cloned_from=, and view.php
        // are hydrated completely by /admin/assets/js/admin-live-hydrator.js.

        if ((p.includes('/admin/orders/view.php') || p.includes('/admin/orders/invoice.php')) && rawId) {
            try {
                const res = await fetch('/api/orders.php?action=details&id=' + encodeURIComponent(rawId));
                const data = await res.json();
                if (!data || !data.order) return;
                const ord = data.order;
                window.DT_ORDER = ord;
                const h1 = document.querySelector('.adm-page-title span, h1');
                if (h1 && ord.order_number) {
                    h1.textContent = p.includes('invoice')
                        ? `Tax Invoice ${ord.order_number}`
                        : `Order ${ord.order_number}`;
                }
            } catch {
                // Non-blocking fallback
            }
        }

        if (p.startsWith('/admin/reviews/') && !p.includes('audit.php') && !p.includes('analytics.php')) {
            try {
                const res = await fetch('/api/reviews.php?status=all');
                const data = await res.json();
                if (data && Array.isArray(data.reviews)) {
                    const allRevs = data.reviews;
                    const tbody = document.querySelector('.adm-table tbody');
                    const filterStatus = p.includes('pending')
                        ? 'pending'
                        : p.includes('approved')
                          ? 'approved'
                          : p.includes('rejected')
                            ? 'rejected'
                            : p.includes('flagged')
                              ? 'flagged'
                              : 'all';
                    const rows =
                        filterStatus === 'all'
                            ? allRevs
                            : allRevs.filter((r) => String(r.status || '') === filterStatus);
                    if (tbody) {
                        if (rows.length === 0) {
                            tbody.innerHTML =
                                '<tr><td colspan="6" style="text-align:center;padding:36px;color:#64748B;"><div style="font-weight:700;font-size:14px;margin-bottom:4px;">No customer reviews in this status queue</div></td></tr>';
                        } else {
                            tbody.innerHTML = rows
                                .map((rev) => {
                                    const rId = Number(rev.id);
                                    const st = String(rev.status || 'pending').toLowerCase();
                                    const badgeCls =
                                        st === 'approved' ? 'success' : st === 'rejected' ? 'danger' : 'warning';
                                    const badgeTxt =
                                        st === 'approved'
                                            ? 'Approved & Live'
                                            : st === 'rejected'
                                              ? 'Rejected / Hidden'
                                              : st === 'flagged'
                                                ? 'Flagged / Support'
                                                : 'Pending Moderation';
                                    const rating = Math.min(5, Math.max(1, Number(rev.rating || 5)));
                                    let stars = '';
                                    for (let si = 1; si <= 5; si++) {
                                        stars += `<svg width="12" height="12" viewBox="0 0 24 24" class="${si <= rating ? 'dt-star-fill' : 'dt-star-empty'}" stroke-width="1.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
                                    }
                                    const reply = rev.store_reply || rev.admin_reply || '';
                                    return `<tr id="revRow_${rId}">
                                        <td>
                                            <div style="font-weight:700;color:#111827;display:flex;align-items:center;gap:4px;"><span>${escapeText(rev.customer_name || 'Buyer')}</span>${rev.verified_buyer ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.5"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>' : ''}</div>
                                            <div style="font-size:11px;color:#64748B;margin-top:2px;">${escapeText(rev.city || 'India')} &bull; ${escapeText(rev.created_at || '')}</div>
                                        </td>
                                        <td>
                                            <div style="font-weight:600;color:#1F2937;font-size:12.5px;">${escapeText(rev.product_title || 'Handloom Saree')}</div>
                                            <div style="font-size:11px;color:#8A681F;font-weight:700;margin-top:2px;">SKU: ${escapeText(rev.product_sku || 'PROD-' + (rev.product_id || 1))}</div>
                                        </td>
                                        <td><div style="display:inline-flex;align-items:center;gap:2px;">${stars}<span style="font-weight:800;font-size:11px;color:#111827;margin-left:3px;">(${rating}.0)</span></div></td>
                                        <td style="max-width:320px;">
                                            ${rev.review_title ? `<div style="font-weight:700;font-size:12px;color:#111827;margin-bottom:2px;">${escapeText(rev.review_title)}</div>` : ''}
                                            <div style="font-size:12px;color:#334155;line-height:1.4;">&ldquo;${escapeText(String(rev.review_text || '').slice(0, 120))}&rdquo;</div>
                                            ${reply ? `<div style="margin-top:6px;background:#FAF5E8;border-left:3px solid #8A681F;padding:4px 8px;border-radius:3px;font-size:11px;color:#705114;"><strong>DT Brand's:</strong> ${escapeText(reply)}</div>` : ''}
                                        </td>
                                        <td><span class="adm-badge ${badgeCls}" id="badgeStatus_${rId}">${badgeTxt}</span></td>
                                        <td style="text-align:right;">
                                            <div style="display:inline-flex;gap:4px;">
                                                <button type="button" class="dt-btn dt-btn-pale dt-btn-sm" style="display:inline-flex;align-items:center;gap:4px;" onclick="openReviewInspector(${rId})"><span>Inspect</span></button>
                                                ${st === 'pending' ? `<button type="button" class="dt-btn dt-btn-emerald dt-btn-sm" onclick="dtModerateReview(${rId}, 'approve')">Approve</button>` : ''}
                                                <button type="button" class="dt-btn dt-btn-pale dt-btn-sm" style="color:#DC2626;border-color:#FECACA;background:#FEF2F2;" onclick="dtModerateReview(${rId}, 'delete')">Delete</button>
                                            </div>
                                        </td>
                                    </tr>`;
                                })
                                .join('');
                        }
                    }
                    const kpiEls = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    if (kpiEls.length >= 4 && allRevs.length > 0) {
                        const avg =
                            allRevs.reduce((s, r) => s + Number(r.rating || 5), 0) / Math.max(1, allRevs.length);
                        const pendCnt = allRevs.filter((r) => r.status === 'pending').length;
                        const fiveCnt = allRevs.filter((r) => Number(r.rating) === 5).length;
                        kpiEls[0].textContent = avg.toFixed(1) + ' / 5.0';
                        kpiEls[1].textContent = String(pendCnt);
                        kpiEls[2].textContent = String(fiveCnt);
                    }
                }
            } catch {
                // Non-blocking fallback
            }
        }

        if ((p.includes('/admin/customers/edit.php') || p.includes('/admin/customers/view.php')) && numId > 0) {
            try {
                const res = await fetch('/api/customers.php?id=' + encodeURIComponent(numId));
                const data = await res.json();
                if (!data || !data.customer) {
                    const hdr = document.querySelector('.adm-page-subtitle, .dt-hero-subtitle');
                    if (hdr) hdr.textContent = `Customer #${numId} is not currently in Cloudflare D1.`;
                    return;
                }
                const cust = data.customer;
                window.DT_CUSTOMER = cust;
                const nameMap = {
                    name: cust.name || '',
                    first_name: String(cust.name || '').split(' ')[0] || '',
                    last_name: String(cust.name || '')
                        .split(' ')
                        .slice(1)
                        .join(' '),
                    email: cust.email || '',
                    phone: cust.phone || '',
                    city: cust.city || '',
                    state: cust.state || '',
                    gstin: cust.gstin || '',
                    tier: cust.tier || 'Standard',
                    status: cust.status || 'active',
                };
                Object.entries(nameMap).forEach(([fieldName, val]) => {
                    const el =
                        document.querySelector(`[name="${fieldName}"]`) || document.getElementById(`cust_${fieldName}`);
                    if (el && val !== undefined) el.value = val;
                });
            } catch {
                // Non-blocking fallback
            }
        }
    }

    // 6. Next-Level Command Palette (Ctrl+K) + Edge Security & Health Bar
    function initCommandPaletteAndStatusBar() {
        const quickLinks = [
            { label: 'Executive Dashboard', hint: 'KPIs & Live Orders', url: '/admin/' },
            { label: 'Orders Directory', hint: 'Manage B2B & Retail Orders', url: '/admin/orders/' },
            { label: 'Create Manual Order', hint: 'Orders / Invoice Desk', url: '/admin/orders/create.php' },
            { label: 'Product Catalogue', hint: 'Manage SKUs, Stock & Pricing', url: '/admin/products/' },
            { label: 'Categories & Subcategories', hint: 'Taxonomy Tree', url: '/admin/products/categories/' },
            { label: 'Attributes & Swatches', hint: 'Variants & Colors', url: '/admin/products/attributes/' },
            { label: 'Customers & B2B Partners', hint: 'Retail, Wholesale & Resellers', url: '/admin/customers/' },
            { label: 'Support Tickets Desk', hint: 'CRM & AI Handoff Queue', url: '/admin/customers/support.php' },
            { label: 'WhatsApp Team Inbox', hint: 'Consent, Broadcast & Reply', url: '/admin/whatsapp/inbox.php' },
            {
                label: 'Theme & Store Customizer',
                hint: 'Design Tokens, Preview & Rollback',
                url: '/admin/cms/customizer.php',
            },
            { label: 'AI Command Center', hint: 'Providers, Knowledge & Business QA', url: '/admin/ai/index.php' },
            { label: 'Daily AI Auto Audit', hint: 'Health Checks & Safe Repairs', url: '/admin/system/auto-audit.php' },
            { label: 'Pending UPI Approvals', hint: 'Verify 12-Digit UTR Queue', url: '/admin/payments/pending.php' },
            { label: 'Payment Webhooks & HMAC', hint: 'Razorpay & Cashfree Logs', url: '/admin/payments/webhooks.php' },
            {
                label: 'Shipping Zones & Carriers',
                hint: 'Delhivery, BlueDart, Pin Check',
                url: '/admin/shipping/zones.php',
            },
            {
                label: 'Marketing Banners & Coupons',
                hint: 'Promotions & Hero Carousel',
                url: '/admin/marketing/banners.php',
            },
            { label: 'Reports & CSV/Excel Exports', hint: 'Sales, GST, Inventory', url: '/admin/reports/' },
            { label: 'System Health & Backups', hint: 'D1 SQL, KV Storage, Snapshots', url: '/admin/system/' },
            { label: 'Security & Audit Trail', hint: 'Admin Roles & Logs', url: '/admin/audit/' },
            { label: 'UI Component Library', hint: 'DT Brand Design System', url: '/admin/components/' },
            { label: 'API Health & Docs', hint: '83 Mapped Endpoints', url: '/admin/developer/api-health.php' },
        ];

        // Inject Edge Quick Search Pill cleanly into admin header actions
        const headerRight = document.querySelector('.adm-header-right, .adm-header-actions, .adm-topbar-right');
        if (headerRight && !document.getElementById('dtCmdSearchTrigger')) {
            const pillBtn = document.createElement('button');
            pillBtn.type = 'button';
            pillBtn.id = 'dtCmdSearchTrigger';
            pillBtn.className = 'dt-btn dt-btn-pale';
            pillBtn.style.cssText =
                'display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px;border-radius:7px;font-size:11.5px;font-weight:700;border:1px solid #D4AF37;background:#FAF5E8;color:#705114;cursor:pointer;';
            pillBtn.innerHTML =
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>' +
                '<span>Quick Jump</span>' +
                '<kbd style="background:#FFFFFF;border:1px solid #D4AF37;border-radius:4px;padding:1px 5px;font-size:10px;color:#8A681F;">Ctrl+K</kbd>';
            pillBtn.addEventListener('click', openPalette);
            headerRight.insertBefore(pillBtn, headerRight.firstChild);
        }

        const headerSearch = document.querySelector('.adm-search-global input, .adm-topbar-search input');
        if (headerSearch) {
            headerSearch.addEventListener('focus', function () {
                if (!this.value.trim()) openPalette();
            });
        }

        let modal = null;
        let searchTimer = null;

        function ensureModal() {
            if (modal) return modal;
            modal = document.createElement('div');
            modal.id = 'dtCommandPalette';
            modal.style.cssText =
                'display:none;position:fixed;inset:0;background:rgba(17,24,39,0.72);backdrop-filter:blur(4px);z-index:9999999;align-items:flex-start;justify-content:center;padding-top:10vh;';
            modal.innerHTML = `
                <div style="width:94%;max-width:620px;background:#FFFFFF;border:2px solid #D4AF37;border-radius:12px;box-shadow:0 24px 60px rgba(0,0,0,0.4);overflow:hidden;font-family:Inter,Plus Jakarta Sans,sans-serif;">
                    <div style="display:flex;align-items:center;gap:10px;padding:12px 16px;background:#181512;border-bottom:1.5px solid #D4AF37;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="2.3"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        <input id="dtCmdInput" type="text" placeholder="Search orders, SKUs, customers, or jump to any admin tool..." style="flex:1;background:transparent;border:none !important;box-shadow:none !important;animation:none !important;color:#FAF5E8 !important;font-size:13.5px;font-weight:600;outline:none;">
                        <button type="button" id="dtCmdClose" class="dt-btn dt-btn-dark" style="height:26px;padding:0 9px;border-radius:5px;border:1px solid #8A681F;background:#2A241E;color:#FAF5E8;font-size:11px;font-weight:700;cursor:pointer;">Esc</button>
                    </div>
                    <div id="dtCmdResults" style="max-height:58vh;overflow-y:auto;padding:8px;"></div>
                </div>
            `;
            document.body.appendChild(modal);
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closePalette();
            });
            document.getElementById('dtCmdClose').addEventListener('click', closePalette);
            document.getElementById('dtCmdInput').addEventListener('input', onSearchInput);
            return modal;
        }

        function renderResults(items) {
            const box = document.getElementById('dtCmdResults');
            if (!box) return;
            if (items.length === 0) {
                box.innerHTML =
                    '<div style="padding:24px;text-align:center;color:#64748B;font-size:12.5px;">No matching routes or D1 records found.</div>';
                return;
            }
            box.innerHTML = items
                .map(
                    (it) => `
                    <a href="${escapeText(it.url)}" style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;border-radius:8px;text-decoration:none;color:#111827;border:1px solid transparent;margin-bottom:2px;" onmouseover="this.style.background='#FAF5E8';this.style.borderColor='#D4AF37'" onmouseout="this.style.background='transparent';this.style.borderColor='transparent'">
                        <div>
                            <div style="font-size:13px;font-weight:700;color:#111827;">${escapeText(it.label)}</div>
                            <div style="font-size:11.5px;color:#64748B;">${escapeText(it.hint)}</div>
                        </div>
                        <span style="font-size:10.5px;font-weight:700;color:#8A681F;background:#FAF5E8;border:1px solid rgba(212,175,55,0.45);padding:2px 8px;border-radius:99px;">${escapeText(it.badge || 'Open')}</span>
                    </a>`
                )
                .join('');
        }

        function onSearchInput(e) {
            const q = String(e.target.value || '').trim();
            const ql = q.toLowerCase();
            const localMatches = quickLinks
                .filter((x) => !q || `${x.label} ${x.hint}`.toLowerCase().includes(ql))
                .slice(0, 6)
                .map((x) => ({ ...x, badge: 'Module' }));
            const instantDyn = [];
            if (q && q.length >= 2) {
                (Array.isArray(window.DT_GLOBAL_ORDERS) ? window.DT_GLOBAL_ORDERS : []).forEach((o) => {
                    if (instantDyn.length >= 4) return;
                    const hay = `${o.id || ''} ${o.customer || ''} ${o.phone || ''} ${o.city || ''}`.toLowerCase();
                    if (hay.includes(ql)) {
                        instantDyn.push({
                            label: `Order ${o.id} — ${o.customer}`,
                            hint: `₹${Number(o.total || 0).toLocaleString('en-IN')} · ${o.status || 'processing'}`,
                            url: '/admin/orders/view.php?id=' + encodeURIComponent(o.id),
                            badge: 'Order',
                        });
                    }
                });
                (Array.isArray(window.DT_GLOBAL_PRODS) ? window.DT_GLOBAL_PRODS : []).forEach((p) => {
                    if (instantDyn.length >= 8) return;
                    const pName = p.name || p.title || '';
                    const hay = `${pName} ${p.sku || ''} ${p.category || ''}`.toLowerCase();
                    if (hay.includes(ql)) {
                        const pPrice = Number(p.retail_price ?? p.price ?? 0);
                        const pStock = p.stock_qty ?? p.stock;
                        instantDyn.push({
                            label: `${pName} (${p.sku || ''})`,
                            hint: `₹${pPrice.toLocaleString('en-IN')} Retail${pStock != null ? ` · Stock ${pStock}` : ''}`,
                            url: '/admin/products/edit.php?id=' + encodeURIComponent(p.id),
                            badge: 'Product',
                        });
                    }
                });
                (Array.isArray(window.DT_GLOBAL_PARTNERS) ? window.DT_GLOBAL_PARTNERS : []).forEach((c) => {
                    if (instantDyn.length >= 11) return;
                    const hay = `${c.name || ''} ${c.phone || ''} ${c.city || ''}`.toLowerCase();
                    if (hay.includes(ql)) {
                        instantDyn.push({
                            label: `${c.name} (${c.phone || ''})`,
                            hint: `${c.type || 'customer'} · ${c.city || 'India'}`,
                            url: '/admin/customers/edit.php?id=' + encodeURIComponent(c.db_id || c.id),
                            badge: 'Customer',
                        });
                    }
                });
            }
            renderResults([...instantDyn, ...localMatches].slice(0, 14));
            if (onSearchInput._ctrl) {
                try { onSearchInput._ctrl.abort(); } catch {}
            }
            onSearchInput._seq = (onSearchInput._seq || 0) + 1;
            const mySeq = onSearchInput._seq;
            if (!q) return;
            clearTimeout(searchTimer);
            searchTimer = setTimeout(async () => {
                const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
                onSearchInput._ctrl = ctrl;
                try {
                    const resp = await fetch('/api/search.php?q=' + encodeURIComponent(q), ctrl ? { signal: ctrl.signal } : undefined);
                    if (!resp.ok || mySeq !== onSearchInput._seq) return;
                    const data = await resp.json();
                    if (mySeq !== onSearchInput._seq || !data || !data.success) return;
                    const dyn = [];
                    (data.orders || []).forEach((o) =>
                        dyn.push({
                            label: `Order ${o.order_number} — ${o.customer_name}`,
                            hint: `₹${Number(o.total_amount || 0).toLocaleString('en-IN')} · ${o.fulfillment_status || 'processing'}`,
                            url: '/admin/orders/view.php?id=' + encodeURIComponent(o.order_number),
                            badge: 'Order',
                        })
                    );
                    (data.customers || []).forEach((c) =>
                        dyn.push({
                            label: `${c.name} (${c.phone})`,
                            hint: `${c.type || 'customer'} · ${c.city || 'India'} · ${c.status}`,
                            url: '/admin/customers/edit.php?id=' + encodeURIComponent(c.id),
                            badge: 'Customer',
                        })
                    );
                    (data.products || []).slice(0, 6).forEach((p) =>
                        dyn.push({
                            label: `${p.title} (${p.sku})`,
                            hint: `₹${Number(p.retail_price || 0).toLocaleString('en-IN')} Retail · Stock ${p.stock_qty}`,
                            url: '/admin/products/edit.php?id=' + encodeURIComponent(p.id),
                            badge: 'Product',
                        })
                    );
                    renderResults([...dyn, ...localMatches].slice(0, 14));
                } catch {
                    // Keep local matches
                }
            }, 180);
        }

        function openPalette() {
            const m = ensureModal();
            m.style.display = 'flex';
            const inp = document.getElementById('dtCmdInput');
            if (inp) {
                inp.value = '';
                renderResults(quickLinks.slice(0, 10).map((x) => ({ ...x, badge: 'Module' })));
                setTimeout(() => inp.focus(), 30);
            }
        }

        function closePalette() {
            if (modal) modal.style.display = 'none';
        }

        window.dtOpenCommandPalette = openPalette;
        window.DT_EDGE_CMD_ACTIVE = true;

        document.addEventListener('keydown', function (e) {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                if (modal && modal.style.display === 'flex') closePalette();
                else openPalette();
            } else if (e.key === 'Escape' && modal && modal.style.display === 'flex') {
                closePalette();
            }
        });
    }

    function escHtml(val) {
        return String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    async function dtEdgePostJson(endpoint, payload) {
        const res = await fetch(endpoint, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-Token': window.DT_ADMIN_CSRF_TOKEN || '',
            },
            body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data || data.success === false) {
            throw new Error((data && data.message) || `Request failed (HTTP ${res.status})`);
        }
        return data;
    }

    async function hydrateMarketingLive() {
        const path = window.location.pathname;
        // Banners & sliders manage their own native live hydration directly in-page
        if (path.includes('/admin/marketing/banners') || path.includes('/admin/marketing/sliders')) {
            return false;
        }
        const isAnn = path.includes('/admin/marketing/announcements');
        const isCol = path.includes('/admin/marketing/collections');
        const isSoc = path.includes('/admin/marketing/social');
        const isTpl = path.includes('/admin/marketing/share-templates');
        const isHp = path.includes('/admin/marketing/homepage');
        const isSeo = path.includes('/admin/marketing/seo');
        const isCur = path.includes('/admin/marketing/curation');
        const isCoupons = path.endsWith('/admin/marketing/') || path.endsWith('/admin/marketing/index.php');

        if (!isAnn && !isCol && !isSoc && !isTpl && !isHp && !isSeo && !isCur && !isCoupons) {
            return false;
        }

        try {
            if (isCoupons) {
                const tbody = document.querySelector('table tbody');
                if (!tbody) return false;
                const r = await fetch('/api/coupons.php', { credentials: 'same-origin', cache: 'no-store' });
                if (!r.ok) return false;
                const d = await r.json().catch(() => null);
                const rows = (d && (d.coupons || d.data)) || [];
                if (!Array.isArray(rows)) return false;
                tbody.innerHTML =
                    rows.length === 0
                        ? '<tr><td colspan="7" style="text-align:center;padding:24px;color:#64748B;">No coupons in database.</td></tr>'
                        : rows
                              .map((c) => {
                                  const id = Number(c.id || 0);
                                  const code = escHtml(c.code || '');
                                  const val = Number(c.discount_value || c.value || 0);
                                  const dtype = String(c.discount_type || c.type || 'percent');
                                  const label = dtype.includes('percent') ? `${val}% OFF` : `₹${val} OFF`;
                                  const st = escHtml(c.status || 'active');
                                  return `<tr style="border-bottom:1px solid #F1F5F9;font-size:12.5px;">
                                      <td style="padding:10px 14px;font-weight:800;color:#8A681F;"><code>${code}</code></td>
                                      <td style="padding:10px 14px;font-weight:700;">${escHtml(label)}</td>
                                      <td style="padding:10px 14px;">₹${Number(c.min_order_value ?? c.min_order_amount ?? 0)}</td>
                                      <td style="padding:10px 14px;">${Number(c.usage_count || c.used_count || 0)} / ${escHtml(c.usage_limit || '∞')}</td>
                                      <td style="padding:10px 14px;">${escHtml(c.expires_at || 'No expiry')}</td>
                                      <td style="padding:10px 14px;"><span class="adm-badge ${st === 'active' ? 'success' : ''}">${st}</span></td>
                                      <td style="padding:10px 14px;text-align:right;"><button type="button" class="dt-btn-danger" data-edge-del-coupon="${id}" style="font-size:11px;padding:4px 8px;">Delete</button></td>
                                  </tr>`;
                              })
                              .join('');
                tbody.querySelectorAll('[data-edge-del-coupon]').forEach((btn) => {
                    btn.addEventListener('click', async () => {
                        const cid = Number(btn.getAttribute('data-edge-del-coupon'));
                        if (!confirm(`Delete coupon #${cid}?`)) return;
                        try {
                            await dtEdgePostJson('/api/coupons.php', { action: 'delete_coupon', id: cid });
                            notify('Coupon deleted.', 'success');
                            hydrateMarketingLive();
                        } catch (e) {
                            notify(e.message, 'error');
                        }
                    });
                });
                return true;
            }

            if (isCur) {
                const grid = document.querySelector('.dt-product-grid');
                if (!grid) return false;
                const cType = new URLSearchParams(window.location.search).get('type') || 'featured';
                const colMap = {
                    featured: 'is_featured',
                    bestseller: 'is_bestseller',
                    new_arrival: 'is_new_arrival',
                    trending: 'is_featured',
                };
                const flagCol = colMap[cType] || 'is_featured';
                const r = await fetch('/api/products.php?per_page=200', {
                    credentials: 'same-origin',
                    cache: 'no-store',
                });
                if (!r.ok) return false;
                const d = await r.json().catch(() => null);
                const list = ((d && (d.products || d.data)) || []).filter((p) => Number(p[flagCol] || 0) === 1);
                grid.innerHTML =
                    list.length === 0
                        ? '<div style="grid-column:1/-1;padding:30px;text-align:center;color:#64748B;border:1.5px dashed #EAE5D9;border-radius:10px;">No products pinned in this reel yet.</div>'
                        : list
                              .map((p) => {
                                  const pid = Number(p.id || 0);
                                  const img = escHtml(p.primary_image || p.image_url || '/assets/images/product1.webp');
                                  return `<div class="dt-prod-card" style="background:#FFF;border:1.5px solid #EAE5D9;border-radius:10px;overflow:hidden;display:flex;flex-direction:column;">
                                      <img src="${img}" style="width:100%;height:140px;object-fit:cover;object-position:top center;" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                                      <div style="padding:10px;flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
                                          <div><div style="font-weight:800;font-size:12.5px;color:#111827;">${escHtml(p.title || '')}</div><div style="font-size:11px;color:#8A681F;font-weight:700;">₹${Number(p.retail_price || 0).toLocaleString('en-IN')}</div></div>
                                          <button type="button" class="dt-btn-danger" data-edge-unpin="${pid}" style="width:100%;font-size:11px;">Remove from Reel</button>
                                      </div>
                                  </div>`;
                              })
                              .join('');
                grid.querySelectorAll('[data-edge-unpin]').forEach((btn) => {
                    btn.addEventListener('click', async () => {
                        const pid = Number(btn.getAttribute('data-edge-unpin'));
                        try {
                            await dtEdgePostJson('/api/content.php', {
                                action: 'remove_product',
                                product_id: pid,
                                type: cType,
                            });
                            notify(`Removed product #${pid} from ${cType} reel.`, 'success');
                            hydrateMarketingLive();
                        } catch (e) {
                            notify(e.message, 'error');
                        }
                    });
                });
                return true;
            }

            // Content API backed marketing pages (shared mem cache when clean)
            let d = null;
            const cKey = '/api/content.php?all=1';
            const cMem = window.__dtApiMemCache;
            const cHit = cMem && typeof cMem.get === 'function' ? cMem.get(cKey) : null;
            if (cHit && Date.now() - cHit.ts < 8000 && (!window.__dtApiLastMut || cHit.ts > window.__dtApiLastMut)) {
                d = cHit.data;
            } else {
                const r = await fetch(cKey, { credentials: 'same-origin', cache: 'no-store' });
                if (!r.ok) return false;
                d = await r.json().catch(() => null);
                if (cMem && d && d.success) {
                    try { cMem.set(cKey, { ts: Date.now(), data: d }); } catch {}
                }
            }
            if (!d || !d.success) return false;

            if (isAnn) {
                const tbody = document.querySelector('table tbody');
                if (!tbody) return false;
                const items = Array.isArray(d.announcements) ? d.announcements : [];
                tbody.innerHTML =
                    items.length === 0
                        ? '<tr><td colspan="7" style="padding:24px;text-align:center;color:#64748B;">No announcements created.</td></tr>'
                        : items
                              .map((a) => {
                                  const id = Number(a.id || 0);
                                  const st = String(a.status || 'active');
                                  const isAct = st === 'active';
                                  return `<tr style="border-bottom:1px solid #F1F5F9;font-size:12.5px;">
                                      <td style="padding:10px 14px;font-weight:800;color:#8A681F;">#${id}</td>
                                      <td style="padding:10px 14px;"><div style="display:inline-block;padding:3px 8px;border-radius:4px;font-size:11px;font-weight:700;background:${escHtml(a.bg_color || '#8A681F')};color:${escHtml(a.text_color || '#FFF')};">Sample</div></td>
                                      <td style="padding:10px 14px;"><div style="font-weight:700;color:#1E293B;">${a.title ? `<strong>${escHtml(a.title)}:</strong> ` : ''}${escHtml(a.message || '')}</div></td>
                                      <td style="padding:10px 14px;">${a.link_url ? `<code style="font-size:11px;background:#F8FAFC;padding:2px 6px;border-radius:4px;">${escHtml(a.link_url)}</code>` : '<span style="color:#94A3B8;font-size:11px;">None</span>'}</td>
                                      <td style="padding:10px 14px;"><span class="adm-badge gold" style="font-size:10px;">${escHtml(a.placement || 'top_bar')}</span></td>
                                      <td style="padding:10px 14px;"><span class="adm-badge ${isAct ? 'success' : ''}" style="font-size:10.5px;">${isAct ? 'Active' : 'Inactive'}</span></td>
                                      <td style="padding:10px 14px;text-align:right;"><div style="display:inline-flex;gap:6px;">
                                          <button type="button" class="dt-btn-pale" data-edge-toggle-ann="${id}" style="font-size:11px;padding:4px 8px;">${isAct ? 'Disable' : 'Enable'}</button>
                                          <button type="button" class="dt-btn-danger" data-edge-del-ann="${id}" style="font-size:11px;padding:4px 8px;">Delete</button>
                                      </div></td>
                                  </tr>`;
                              })
                              .join('');
                tbody.querySelectorAll('[data-edge-toggle-ann]').forEach((btn) => {
                    btn.addEventListener('click', async () => {
                        const id = Number(btn.getAttribute('data-edge-toggle-ann'));
                        try {
                            await dtEdgePostJson('/api/content.php', { action: 'toggle_announcement', id });
                            notify('Announcement status updated.', 'success');
                            hydrateMarketingLive();
                        } catch (e) {
                            notify(e.message, 'error');
                        }
                    });
                });
                tbody.querySelectorAll('[data-edge-del-ann]').forEach((btn) => {
                    btn.addEventListener('click', async () => {
                        const id = Number(btn.getAttribute('data-edge-del-ann'));
                        if (!confirm(`Delete announcement #${id}?`)) return;
                        try {
                            await dtEdgePostJson('/api/content.php', { action: 'delete_announcement', id });
                            notify('Announcement deleted.', 'success');
                            hydrateMarketingLive();
                        } catch (e) {
                            notify(e.message, 'error');
                        }
                    });
                });
                return true;
            }

            if (isCol) {
                const tbody = document.querySelector('table tbody');
                if (!tbody) return false;
                const items = Array.isArray(d.collections) ? d.collections : [];
                tbody.innerHTML =
                    items.length === 0
                        ? '<tr><td colspan="7" style="padding:24px;text-align:center;color:#64748B;">No collections in database.</td></tr>'
                        : items
                              .map((col) => {
                                  const id = Number(col.id || 0);
                                  const st = String(col.status || 'active');
                                  const isAct = st === 'active';
                                  let pCount = 0;
                                  try {
                                      const arr = JSON.parse(col.product_ids_json || '[]');
                                      if (Array.isArray(arr)) pCount = arr.length;
                                  } catch {
                                      pCount = 0;
                                  }
                                  return `<tr style="border-bottom:1px solid #F1F5F9;font-size:12.5px;">
                                      <td style="padding:10px 14px;font-weight:800;color:#8A681F;">#${Number(col.display_order || 0)}</td>
                                      <td style="padding:10px 14px;"><div style="width:60px;height:42px;border-radius:6px;background-size:cover;background-position:top center;border:1px solid #CBD5E1;background-image:url('${escHtml(col.image_url || '/assets/images/product1.webp')}');"></div></td>
                                      <td style="padding:10px 14px;"><div style="font-weight:800;color:#1E293B;">${escHtml(col.title || '')}</div><div style="font-size:11px;color:#64748B;">${escHtml(col.description || '')}</div></td>
                                      <td style="padding:10px 14px;"><code style="font-size:11px;background:#F8FAFC;padding:2px 6px;border-radius:4px;">/collections/${escHtml(col.slug || '')}</code></td>
                                      <td style="padding:10px 14px;font-weight:700;">${pCount}</td>
                                      <td style="padding:10px 14px;"><span class="adm-badge ${isAct ? 'success' : ''}" style="font-size:10.5px;">${isAct ? 'Active' : 'Inactive'}</span></td>
                                      <td style="padding:10px 14px;text-align:right;"><div style="display:inline-flex;gap:6px;">
                                          <button type="button" class="dt-btn-pale" data-edge-toggle-col="${id}" style="font-size:11px;padding:4px 8px;">${isAct ? 'Disable' : 'Enable'}</button>
                                          <button type="button" class="dt-btn-danger" data-edge-del-col="${id}" style="font-size:11px;padding:4px 8px;">Delete</button>
                                      </div></td>
                                  </tr>`;
                              })
                              .join('');
                tbody.querySelectorAll('[data-edge-toggle-col]').forEach((btn) => {
                    btn.addEventListener('click', async () => {
                        const id = Number(btn.getAttribute('data-edge-toggle-col'));
                        try {
                            await dtEdgePostJson('/api/content.php', { action: 'toggle_collection', id });
                            notify('Collection status updated.', 'success');
                            hydrateMarketingLive();
                        } catch (e) {
                            notify(e.message, 'error');
                        }
                    });
                });
                tbody.querySelectorAll('[data-edge-del-col]').forEach((btn) => {
                    btn.addEventListener('click', async () => {
                        const id = Number(btn.getAttribute('data-edge-del-col'));
                        if (!confirm(`Delete collection #${id}?`)) return;
                        try {
                            await dtEdgePostJson('/api/content.php', { action: 'delete_collection', id });
                            notify('Collection deleted.', 'success');
                            hydrateMarketingLive();
                        } catch (e) {
                            notify(e.message, 'error');
                        }
                    });
                });
                return true;
            }

            if (isSoc) {
                const firstCard = document.querySelector('.dt-channel-card');
                const container = firstCard && firstCard.parentElement;
                if (!container) return false;
                const items = Array.isArray(d.social_channels) ? d.social_channels : [];
                container.innerHTML =
                    items.length === 0
                        ? '<div style="padding:24px;text-align:center;color:#64748B;border:1.5px dashed #EAE5D9;border-radius:10px;">No social channels configured.</div>'
                        : items
                              .map((c) => {
                                  const id = Number(c.id || 0);
                                  const key = escHtml(c.channel_key || c.platform || 'social');
                                  const url = escHtml(c.url || '#');
                                  return `<div class="dt-channel-card">
                                      <div style="flex:1;">
                                          <div style="display:flex;align-items:center;gap:8px;"><h4 style="margin:0;font-size:14px;font-weight:800;color:#111827;">${escHtml(c.title || '')}</h4><span class="adm-badge gold" style="font-size:10px;text-transform:uppercase;">${key}</span></div>
                                          <div style="font-size:12px;color:#475569;margin-top:2px;"><strong>Handle:</strong> ${escHtml(c.handle || 'Direct Link')} &bull; <code style="font-size:11px;">${url}</code></div>
                                      </div>
                                      <div style="display:flex;align-items:center;gap:8px;">
                                          <a href="${url}" target="_blank" rel="noopener noreferrer" class="dt-btn-pale" style="font-size:11.5px;">Verify Link</a>
                                          <button type="button" class="dt-btn-danger" data-edge-del-chan="${id}" style="font-size:11.5px;">Delete</button>
                                      </div>
                                  </div>`;
                              })
                              .join('');
                container.querySelectorAll('[data-edge-del-chan]').forEach((btn) => {
                    btn.addEventListener('click', async () => {
                        const id = Number(btn.getAttribute('data-edge-del-chan'));
                        if (!confirm(`Delete social channel #${id}?`)) return;
                        try {
                            await dtEdgePostJson('/api/content.php', { action: 'delete_channel', id });
                            notify('Social channel deleted.', 'success');
                            hydrateMarketingLive();
                        } catch (e) {
                            notify(e.message, 'error');
                        }
                    });
                });
                return true;
            }

            if (isTpl) {
                const delBtn = document.querySelector('input[name="action"][value="delete_template"]');
                const card = delBtn && delBtn.closest('.adm-card');
                const grid = card && card.parentElement;
                if (!grid) return false;
                const items = Array.isArray(d.share_templates) ? d.share_templates : [];
                grid.innerHTML =
                    items.length === 0
                        ? '<div style="grid-column:1/-1;padding:24px;text-align:center;color:#64748B;">No share templates in database.</div>'
                        : items
                              .map((t) => {
                                  const id = Number(t.id || 0);
                                  const body = String(t.content_body || '');
                                  const waUrl = 'https://api.whatsapp.com/send?text=' + encodeURIComponent(body);
                                  return `<div class="adm-card" style="padding:18px;display:flex;flex-direction:column;justify-content:space-between;gap:14px;">
                                      <div>
                                          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px;">
                                              <div><h3 style="margin:0;font-size:15px;font-weight:800;color:#111827;">${escHtml(t.title || '')}</h3><code style="font-size:11px;color:#64748B;">${escHtml(t.template_key || '')}</code></div>
                                              <span class="adm-badge gold" style="font-size:10.5px;text-transform:uppercase;">${escHtml(t.channel || 'whatsapp')}</span>
                                          </div>
                                          <div style="background:#E5DDD5;padding:12px;border-radius:8px;border:1px solid #D1D5DB;"><div class="dt-wa-bubble">${escHtml(body)}</div></div>
                                      </div>
                                      <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid #F1F5F9;padding-top:10px;">
                                          <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="dt-btn-emerald" style="font-size:11px;">Test on WhatsApp</a>
                                          <button type="button" class="dt-btn-danger" data-edge-del-tpl="${id}" style="font-size:11px;">Delete</button>
                                      </div>
                                  </div>`;
                              })
                              .join('');
                grid.querySelectorAll('[data-edge-del-tpl]').forEach((btn) => {
                    btn.addEventListener('click', async () => {
                        const id = Number(btn.getAttribute('data-edge-del-tpl'));
                        if (!confirm(`Delete share template #${id}?`)) return;
                        try {
                            await dtEdgePostJson('/api/content.php', { action: 'delete_template', id });
                            notify('Share template deleted.', 'success');
                            hydrateMarketingLive();
                        } catch (e) {
                            notify(e.message, 'error');
                        }
                    });
                });
                return true;
            }

            if (isHp && Array.isArray(d.homepage_sections)) {
                const badge = document.querySelector('.adm-page-title .adm-badge');
                if (badge) badge.textContent = `${d.homepage_sections.length} Sections`;
                d.homepage_sections.forEach((sec) => {
                    const ordInput = document.querySelector(`input[name="order[${sec.id}]"]`);
                    if (ordInput) ordInput.value = String(sec.display_order || 0);
                    const toggleForm = document.getElementById(`formToggle-${sec.id}`);
                    if (toggleForm) {
                        const cur = toggleForm.querySelector('input[name="current_active"]');
                        if (cur) cur.value = Number(sec.is_active) === 1 ? '1' : '0';
                        const btn = document.querySelector(`button[form="formToggle-${sec.id}"]`);
                        if (btn) btn.textContent = Number(sec.is_active) === 1 ? 'Disable' : 'Enable';
                    }
                });
                return true;
            }

            if (isSeo && Array.isArray(d.seo)) {
                const routeEl = document.querySelector('input[name="page_route"], select[name="page_route"]');
                const curRoute = routeEl ? routeEl.value : '/';
                const match = d.seo.find((s) => String(s.page_route || '') === curRoute);
                if (match) {
                    const setV = (sel, v) => {
                        const el = document.querySelector(sel);
                        if (el && v != null) el.value = String(v);
                    };
                    setV('[name="meta_title"]', match.meta_title);
                    setV('[name="meta_description"]', match.meta_description);
                    setV('[name="meta_keywords"]', match.meta_keywords);
                }
                return true;
            }
            return false;
        } catch {
            return false;
        }
    }

    function initInstantAdminNav() {
        if (window.__dtInstantNavWired) return;
        window.__dtInstantNavWired = true;
        const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        const saveData = Boolean(conn && (conn.saveData || /2g/.test(String(conn.effectiveType || ''))));
        const prefetched = new Set();
        const MAX_PREFETCH = 14;
        const supportsSpecRules =
            typeof HTMLScriptElement !== 'undefined' &&
            typeof HTMLScriptElement.supports === 'function' &&
            HTMLScriptElement.supports('speculationrules');

        function isSafeAdminNavUrl(href) {
            if (!href || href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:') || href.startsWith('tel:')) return null;
            let u;
            try {
                u = new URL(href, window.location.origin);
            } catch {
                return null;
            }
            if (u.origin !== window.location.origin) return null;
            if (!u.pathname.startsWith('/admin')) return null;
            if (/^\/admin\/(logout|login)/i.test(u.pathname)) return null;
            if (/(delete|remove|download|export|backup)/i.test(u.search)) return null;
            if (u.pathname === window.location.pathname && u.search === window.location.search) return null;
            return u;
        }

        function prefetchLink(el) {
            if (saveData || supportsSpecRules || prefetched.size >= MAX_PREFETCH) return;
            const a = el && el.closest ? el.closest('a[href]') : null;
            if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
            const u = isSafeAdminNavUrl(a.getAttribute('href'));
            if (!u) return;
            const key = u.pathname + u.search;
            if (prefetched.has(key)) return;
            prefetched.add(key);
            const link = document.createElement('link');
            link.rel = 'prefetch';
            link.as = 'document';
            link.href = key;
            document.head.appendChild(link);
        }

        let hoverTimer = null;
        document.addEventListener(
            'pointerover',
            function (ev) {
                const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
                if (!a) return;
                clearTimeout(hoverTimer);
                hoverTimer = setTimeout(() => prefetchLink(a), 65);
            },
            { passive: true }
        );
        document.addEventListener(
            'touchstart',
            function (ev) {
                prefetchLink(ev.target);
            },
            { passive: true }
        );
        document.addEventListener(
            'focusin',
            function (ev) {
                prefetchLink(ev.target);
            },
            { passive: true }
        );

        document.addEventListener('click', function (ev) {
            if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
            const a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
            if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
            const rawHref = a.getAttribute('href') || '';
            if (/^\/admin\/logout/i.test(rawHref)) {
                try {
                    if (window.__dtApiMemCache) window.__dtApiMemCache.clear();
                    sessionStorage.clear();
                } catch {}
                return;
            }
            const u = isSafeAdminNavUrl(rawHref);
            if (!u) return;
            document.documentElement.classList.add('dt-nav-loading');
            a.classList.add('dt-nav-pending');
            setTimeout(() => {
                document.documentElement.classList.remove('dt-nav-loading');
                a.classList.remove('dt-nav-pending');
            }, 6000);
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
        if (window.location.pathname.includes('/admin/login')) {
            initLoginBridge();
            return;
        }
        initInstantAdminNav();
        wireDashboardActions();
        wireLegacyForms();
        hydrateSidebarAndStatus();
        hydrateDetailPage();
        Promise.resolve(hydrateMarketingLive()).finally(function () {
            if (typeof window.dtMarkLiveReady === 'function' && /^\/admin\/marketing\/(announcements|collections|social|share-templates|homepage|seo|curation|coupons)/i.test(window.location.pathname || '')) {
                window.dtMarkLiveReady();
            }
        });
        initCommandPaletteAndStatusBar();
        initLiveAutoSync();
    });
})();

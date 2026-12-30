/**
 * DT Brand's — Cloudflare Edge Live D1 Hydrator
 *
 * Keeps every static-exported admin module (settings, products, categories,
 * brands, attributes, orders, order view/invoice/packing-slip/shipping-label,
 * customers pending/dossier/edit, coupons, inventory, users, and cloud media)
 * synchronized with live Cloudflare D1 SQL & KV storage on page load/reload.
 */
(function () {
    'use strict';

    var path = window.location.pathname || '';
    if (!path.startsWith('/admin') || path.indexOf('/admin/login') === 0) return;

    function dtWarnHydrate(err) {
        if (typeof console !== 'undefined' && console.warn) {
            console.warn('[DT Admin Hydrate]', path, (err && err.message) || err || 'request failed');
        }
    }

    // Ensure DTProducts.confirmModal renders as a centered fixed luxury popup on EVERY admin page
    // (even pages that don't load products.css or have a cached admin.css).
    if (!document.getElementById('dtGlobalConfirmModalCss')) {
        var modalCss = document.createElement('style');
        modalCss.id = 'dtGlobalConfirmModalCss';
        modalCss.textContent =
            '#dtDynamicConfirmModal.dt-modal-backdrop{position:fixed!important;inset:0!important;top:0!important;left:0!important;right:0!important;bottom:0!important;background:rgba(24,21,18,0.68)!important;backdrop-filter:blur(4px);align-items:center!important;justify-content:center!important;z-index:2147483000!important;padding:16px!important;box-sizing:border-box!important;}' +
            '#dtDynamicConfirmModal .dt-modal-dialog{background:#fff!important;border-radius:12px!important;width:94vw!important;max-width:480px!important;max-height:90vh!important;overflow:hidden!important;box-shadow:0 24px 48px rgba(0,0,0,0.35)!important;border:1.5px solid #d4af37!important;}' +
            '#dtDynamicConfirmModal .dt-modal-header{background:radial-gradient(ellipse at 20% 50%,rgba(212,175,55,0.35) 0%,transparent 60%),linear-gradient(135deg,#261c0e 0%,#3a2c12 40%,#2a2010 75%,#18120a 100%)!important;color:#fff!important;padding:14px 18px!important;display:flex!important;justify-content:space-between!important;align-items:center!important;border-bottom:2px solid #d4af37!important;}' +
            '#dtDynamicConfirmModal .dt-modal-title{font-size:14.5px!important;font-weight:800!important;display:flex!important;align-items:center!important;gap:8px!important;color:#fff!important;}' +
            '#dtDynamicConfirmModal .dt-modal-close{background:none!important;border:none!important;color:#fff!important;font-size:22px!important;cursor:pointer!important;padding:0 4px!important;line-height:1!important;}' +
            '#dtDynamicConfirmModal .dt-modal-body{padding:18px!important;font-size:13.5px!important;color:#1f2937!important;line-height:1.55!important;background:#fff!important;}' +
            '#dtDynamicConfirmModal .dt-modal-footer{background:#f8fafc!important;padding:12px 18px!important;display:flex!important;justify-content:flex-end!important;align-items:center!important;gap:8px!important;border-top:1px solid #e2e8f0!important;}' +
            '#dtDynamicConfirmModal .dt-btn-crimson{background:#fef2f2!important;color:#dc2626!important;border:1.5px solid #fca5a5!important;border-radius:7px!important;font-weight:800!important;cursor:pointer!important;padding:0 16px!important;height:34px!important;}' +
            '#dtDynamicConfirmModal .dt-btn-crimson:hover{background:#dc2626!important;color:#fff!important;border-color:#b91c1c!important;}' +
            '#dtDynamicConfirmModal .dt-btn-pale{background:#faf5e8!important;color:#5b491f!important;border:1px solid #d4af37!important;border-radius:7px!important;font-weight:700!important;cursor:pointer!important;padding:0 14px!important;height:34px!important;}' +
            '#dtDynamicConfirmModal .dt-btn-gold{background:linear-gradient(135deg,#b8860b 0%,#d4af37 50%,#e6ca65 100%)!important;color:#111827!important;border:1px solid #8a681f!important;border-radius:7px!important;font-weight:800!important;cursor:pointer!important;padding:0 16px!important;height:34px!important;}';
        (document.head || document.documentElement).appendChild(modalCss);
    }

    function esc(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function escJs(v) {
        return String(v == null ? '' : v)
            .replace(/\\/g, '\\\\')
            .replace(/'/g, "\\'")
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/\r/g, '\\r')
            .replace(/\n/g, '\\n')
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029');
    }

    function inr(n) {
        return Math.round(Number(n || 0)).toLocaleString('en-IN');
    }

    var RUPEE_SVG =
        '<svg class="dt-rupee-svg" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1.5px; display:inline-block;"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>';

    function qParam(name) {
        try {
            return (new URLSearchParams(window.location.search).get(name) || '').trim();
        } catch {
            return '';
        }
    }

    var _pendingHydrations = 0;
    var _bootFinished = false;
    function markHydrationDone() {
        if (_bootFinished && _pendingHydrations <= 0 && typeof window.dtMarkLiveReady === 'function') {
            window.dtMarkLiveReady();
        }
    }
    function apiJson(url) {
        var reqUrl = String(url || '');
        var bypass = /([?&])(_ts|fresh|nocache)=/i.test(reqUrl) || /\/api\/auth\.php/i.test(reqUrl);
        var mem = window.__dtApiMemCache;
        var now = Date.now();
        if (!bypass && mem && mem.has(reqUrl)) {
            var hit = mem.get(reqUrl);
            if (hit && hit.ts > Number(window.__dtApiLastMut || 0) && now - hit.ts < 5000) {
                return hit.promise;
            }
            mem.delete(reqUrl);
        }
        _pendingHydrations++;
        var p = fetch(reqUrl, { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.json();
            })
            .catch(function (err) {
                if (mem) mem.delete(reqUrl);
                throw err;
            })
            .finally(function () {
                _pendingHydrations = Math.max(0, _pendingHydrations - 1);
                markHydrationDone();
            });
        if (!bypass && mem) {
            if (mem.size > 40) mem.clear();
            mem.set(reqUrl, { ts: now, promise: p });
        }
        return p;
    }

    /* ── 1. Settings Pages (#dtSet-*) & Payment Gateways ── */
    function hydrateSettings() {
        if (path.indexOf('/admin/settings/payment') !== -1) {
            apiJson('/api/payment/config.php?admin=1')
                .then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.gateways)) return;
                    data.gateways.forEach(function (gw) {
                        var keys = [gw.gateway_key];
                        if (gw.raw_gateway_key && keys.indexOf(gw.raw_gateway_key) === -1)
                            keys.push(gw.raw_gateway_key);
                        if (gw.gateway_key === 'upi_direct') keys.push('direct_upi');
                        if (gw.gateway_key === 'direct_upi') keys.push('upi_direct');

                        var form = null;
                        for (var i = 0; i < keys.length; i++) {
                            form = document.getElementById('form-' + keys[i]);
                            if (form) break;
                        }
                        if (!form) return;

                        var activeEl = form.querySelector('input[name="is_active"]');
                        if (activeEl) activeEl.checked = Number(gw.is_active || 0) === 1;

                        var modeEl = form.querySelector('select[name="is_test_mode"]');
                        if (modeEl) modeEl.value = String(Number(gw.is_test_mode || 0));

                        var recEl = form.querySelector('input[name="is_recommended"]');
                        if (recEl) recEl.checked = Number(gw.is_recommended || 0) === 1;

                        var cfg = gw.config && typeof gw.config === 'object' ? gw.config : {};
                        Object.keys(cfg).forEach(function (k) {
                            var inp = form.querySelector('[name="config[' + k + ']"]');
                            if (!inp) return;
                            if (inp.type === 'checkbox') {
                                inp.checked = Number(cfg[k] || 0) === 1 || cfg[k] === true;
                            } else if (cfg[k] !== undefined && cfg[k] !== null) {
                                inp.value = String(cfg[k]);
                            }
                        });
                    });
                })
                .catch(dtWarnHydrate);
            return;
        }

        if (path.indexOf('/admin/settings') === 0) {
            apiJson('/api/settings.php')
                .then(function (data) {
                    if (!data || !data.success || !data.values) return;
                    var vals = Object.assign({}, data.values);
                    var aliases = {
                        site_name: 'store_title',
                        whatsapp_number: 'support_phone',
                        address: 'warehouse_address',
                        gstin: 'company_gstin',
                    };
                    Object.keys(aliases).forEach(function (src) {
                        var dst = aliases[src];
                        if (vals[src] !== undefined && vals[dst] === undefined) vals[dst] = vals[src];
                    });
                    Object.keys(vals).forEach(function (k) {
                        var el = document.getElementById('dtSet-' + k);
                        if (!el) return;
                        if (el.type === 'checkbox') {
                            el.checked = String(vals[k]) === '1' || String(vals[k]) === 'true';
                        } else {
                            el.value = String(vals[k] == null ? '' : vals[k]);
                        }
                    });
                })
                .catch(dtWarnHydrate);
        }
    }

    /* ── 2. Products Catalog List & KPIs (/admin/products/) ── */
    function hydrateProductsList() {
        var tbody = document.getElementById('wpProductsTableBody');
        if (!tbody) return;

        apiJson('/api/products.php?include_drafts=1')
            .then(function (data) {
                if (!data || !data.success || !Array.isArray(data.products)) return;
                var list = data.products;
                window.DT_GLOBAL_PRODS = list;

                var totalCount = list.length;
                var pubCount = 0;
                var draftCount = 0;
                var featCount = 0;
                var lowCount = 0;
                var outCount = 0;
                var catsSet = new Set();

                var rowsHtml = list
                    .map(function (p) {
                        var qty = Number(p.stock_qty || 0);
                        var isOut = qty <= 0 || String(p.status) === 'out_of_stock';
                        var isLow = !isOut && qty <= 15;
                        var isDraft = String(p.status) === 'draft';
                        var isFeat = Boolean(p.is_featured);

                        if (!isDraft) pubCount++;
                        else draftCount++;
                        if (isFeat) featCount++;
                        if (isOut) outCount++;
                        else if (isLow) lowCount++;

                        var catName = p.category_name || p.category || 'Silk Sarees';
                        var brandName = p.brand || "DT Brand's";
                        catsSet.add(catName);

                        var rp = Number(p.retail_price || p.price || 0);
                        var wp = Number(p.wholesale_price || 0);
                        var resPrice = Number(p.reseller_price || 0);
                        var mrp = Number(p.mrp || rp);
                        var stockAttr = isOut ? 'Out of stock' : isLow ? 'Low stock' : 'In stock';
                        var statusLabel = isDraft ? 'Draft' : isFeat ? 'Featured' : 'Published';
                        var rowId = 'row-prod-' + p.id;
                        var img = p.primary_image || p.image || '/assets/images/product1.webp';

                        var stockBadge = isOut
                            ? '<span style="color:#DC2626; font-weight:700;">Out of stock</span> <span style="color:#64748B;">(0)</span>'
                            : isLow
                              ? '<span style="color:#B45309; font-weight:700;">Low stock</span> <span style="color:#64748B;">(' +
                                qty +
                                ')</span>'
                              : '<span style="color:#15803D; font-weight:700;">In stock</span> <span style="color:#64748B;">(' +
                                qty +
                                ')</span>';

                        return (
                            '<tr id="' +
                            esc(rowId) +
                            '" data-cat="' +
                            esc(catName) +
                            '" data-brand="' +
                            esc(brandName) +
                            '" data-stock="' +
                            esc(stockAttr) +
                            '" data-status="' +
                            esc(statusLabel) +
                            '" data-featured="' +
                            (isFeat ? '1' : '0') +
                            '" style="border-bottom:1px solid #f0f0f1; transition:background 0.15s;"' +
                            ' onmouseover="this.style.background=\'#FDFBF7\'" onmouseout="this.style.background=\'transparent\'">' +
                            '<td style="text-align:center; padding:10px 8px;"><input type="checkbox" class="wp-row-check" value="' +
                            Number(p.id) +
                            '" style="cursor:pointer; width:14px; height:14px;"></td>' +
                            '<td style="padding:10px 6px;"><img src="' +
                            esc(img) +
                            '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\'" alt="" style="width:42px; height:42px; object-fit:cover; border-radius:4px; border:1px solid #E2DFD7;"></td>' +
                            '<td style="padding:10px 10px;">' +
                            '  <strong style="font-size:12.5px; color:#111827; display:block;"><a href="/admin/products/edit.php?id=' +
                            Number(p.id) +
                            '" style="color:#111827; text-decoration:none;">' +
                            esc(p.title) +
                            '</a>' +
                            (isDraft
                                ? ' <span class="adm-badge warning" style="font-size:9.5px; margin-left:4px;">Draft</span>'
                                : '') +
                            '</strong>' +
                            '  <div class="row-actions" style="font-size:11px; margin-top:4px; display:flex; gap:6px; flex-wrap:wrap;">' +
                            '    <span style="color:#64748B;">ID: ' +
                            Number(p.id) +
                            '</span> | ' +
                            '    <a href="/admin/products/edit.php?id=' +
                            Number(p.id) +
                            '" style="color:#1D4ED8; font-weight:600;">Edit</a> | ' +
                            '    <a href="javascript:void(0)" onclick="openProductQuickEdit(' +
                            Number(p.id) +
                            ", '" +
                            escJs(p.title) +
                            "', '" +
                            escJs(p.sku) +
                            "', " +
                            rp +
                            ', ' +
                            resPrice +
                            ', ' +
                            mrp +
                            ', ' +
                            wp +
                            ', ' +
                            qty +
                            ", '" +
                            escJs(catName) +
                            "', '" +
                            escJs(p.status || 'in_stock') +
                            '\')" style="color:#8A681F; font-weight:700;">Quick Edit</a> | ' +
                            '    <a href="javascript:void(0)" onclick="duplicateProductRow(\'' +
                            esc(rowId) +
                            '\')" style="color:#1D4ED8; font-weight:600;">Duplicate</a> | ' +
                            '    <a href="javascript:void(0)" onclick="' +
                            (isDraft ? 'restoreProductRow' : 'archiveProductRow') +
                            '(\'' +
                            esc(rowId) +
                            "', '" +
                            escJs(p.title) +
                            '\')" style="color:' +
                            (isDraft ? '#15803D' : '#92400E') +
                            '; font-weight:600;">' +
                            (isDraft ? 'Publish' : 'Archive') +
                            '</a> | ' +
                            '    <a href="javascript:void(0)" onclick="trashProductRow(\'' +
                            esc(rowId) +
                            "', '" +
                            escJs(p.title) +
                            '\')" style="color:#DC2626; font-weight:600;">Trash</a>' +
                            '  </div>' +
                            '</td>' +
                            '<td style="padding:10px 8px; font-family:monospace; font-size:11.5px; font-weight:700; color:#8A681F;">' +
                            esc(p.sku) +
                            '</td>' +
                            '<td style="padding:10px 8px; font-size:12px;">' +
                            stockBadge +
                            '</td>' +
                            '<td style="padding:10px 8px; font-size:12px;">' +
                            '  <div style="font-weight:800; color:#111827;">' +
                            RUPEE_SVG +
                            inr(rp) +
                            '</div>' +
                            '  <div style="font-size:10.5px; color:#8A681F; font-weight:700;">Whl: ' +
                            RUPEE_SVG +
                            inr(wp) +
                            '</div>' +
                            '</td>' +
                            '<td style="padding:10px 8px;"><span class="adm-badge gold" style="font-size:10.5px;">' +
                            esc(catName) +
                            '</span></td>' +
                            '<td style="padding:10px 8px; font-size:11.5px; font-weight:600; color:#334155;">' +
                            esc(brandName) +
                            '</td>' +
                            '<td style="padding:10px 8px; font-size:11.5px; font-weight:700; color:#8A681F;">' +
                            Number(p.rating || 4.9).toFixed(1) +
                            ' (' +
                            Number(p.reviews_count || 0) +
                            ')</td>' +
                            '<td style="text-align:center; padding:10px 6px;">' +
                            '  <button type="button" class="wp-star-btn ' +
                            (isFeat ? 'active' : '') +
                            '" title="Toggle Featured" onclick="toggleFeaturedProduct(this, \'' +
                            esc(rowId) +
                            "', '" +
                            escJs(p.title) +
                            '\')" style="display:inline-flex; align-items:center; justify-content:center; padding:0; background:none; border:none; cursor:pointer; color:' +
                            (isFeat ? '#D4AF37' : '#CBD5E1') +
                            ';">' +
                            '    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="' +
                            (isFeat ? '#8A681F' : '#94A3B8') +
                            '" stroke-width="1.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
                            '  </button>' +
                            '</td>' +
                            '<td style="padding:10px 8px; font-size:11px; color:#64748B;"><div>' +
                            (isDraft ? 'Draft (Hidden)' : 'Published') +
                            '</div><div>' +
                            esc((p.created_at || '2026').slice(0, 10)) +
                            '</div></td>' +
                            '</tr>'
                        );
                    })
                    .join('');

                tbody.innerHTML =
                    rowsHtml ||
                    '<tr><td colspan="11" style="text-align:center; padding:28px; color:#64748B;">No products in catalog.</td></tr>';

                // Update subsubsub status counts & KPI cards
                document.querySelectorAll('.subsubsub a').forEach(function (a) {
                    var txt = a.textContent || '';
                    var cntEl = a.querySelector('.count');
                    if (!cntEl) return;
                    if (txt.indexOf('All') === 0) cntEl.textContent = '(' + totalCount + ')';
                    else if (txt.indexOf('Published') === 0) cntEl.textContent = '(' + pubCount + ')';
                    else if (txt.indexOf('Draft') === 0) cntEl.textContent = '(' + draftCount + ')';
                    else if (txt.indexOf('Featured') === 0) cntEl.textContent = '(' + featCount + ')';
                });

                var kpiVals = document.querySelectorAll('.dt-kpi-ribbon .dt-kpi-card, .adm-kpi-grid .adm-kpi-card');
                kpiVals.forEach(function (card) {
                    var label = (card.textContent || '').toUpperCase();
                    var numEl = card.querySelector(
                        '.adm-kpi-val, div[style*="font-size:17px"], div[style*="font-size:18px"]'
                    );
                    if (!numEl) return;
                    if (label.indexOf('TOTAL') !== -1) numEl.textContent = totalCount + ' Products';
                    else if (label.indexOf('LOW STOCK') !== -1) numEl.textContent = lowCount + ' Items';
                    else if (label.indexOf('OUT OF STOCK') !== -1) numEl.textContent = outCount + ' Items';
                    else if (label.indexOf('CATEGORIES') !== -1) numEl.textContent = catsSet.size + ' Categories';
                });

                var pg = document.getElementById('paginationSummary');
                if (pg) pg.textContent = totalCount + ' items';
            })
            .catch(dtWarnHydrate);
    }

    /* ── 3. Categories, Brands & Attributes ── */
    function hydrateCategories() {
        var tbody = document.getElementById('categoriesTableBody');
        if (!tbody) return;
        apiJson('/api/categories.php?all=1')
            .then(function (data) {
                if (!data || !data.success || !Array.isArray(data.categories)) return;
                tbody.innerHTML = data.categories
                    .map(function (c) {
                        var id = Number(c.id);
                        var name = c.name || '';
                        var slug = c.slug || '';
                        var desc = c.description || '—';
                        var st = c.status || 'active';
                        var cnt = Number(c.products_count || 0);
                        var img = c.image || '/assets/images/product1.webp';
                        return (
                            '<tr id="cat-row-' +
                            id +
                            '" data-cat-status="' +
                            esc(st) +
                            '" data-cat-count="' +
                            cnt +
                            '" data-cat-name="' +
                            esc(name) +
                            '" data-cat-slug="' +
                            esc(slug) +
                            '" style="border-bottom:1px solid #f0f0f1;">' +
                            '<td style="text-align:center; padding:10px 8px;"><input type="checkbox" class="cat-row-check" value="' +
                            id +
                            '" style="cursor:pointer;"></td>' +
                            '<td style="padding:8px;"><img src="' +
                            esc(img) +
                            '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\'" style="width:36px; height:36px; border-radius:4px; object-fit:cover; border:1px solid #E2DFD7;"></td>' +
                            '<td style="padding:10px 12px;"><strong style="color:#111827;">' +
                            esc(name) +
                            '</strong>' +
                            '  <div class="row-actions" style="font-size:11px; margin-top:3px; display:flex; gap:6px;">' +
                            '    <a href="javascript:void(0)" onclick="if(typeof openQuickEditCat===\'function\')openQuickEditCat(' +
                            id +
                            '); return false;" style="color:#1D4ED8; font-weight:600; text-decoration:none;">Quick Edit</a> | ' +
                            '    <a href="javascript:void(0)" onclick="if(typeof dtCatDelete===\'function\')dtCatDelete(' +
                            id +
                            '); return false;" style="color:#DC2626; font-weight:600; text-decoration:none;">Delete</a>' +
                            '  </div></td>' +
                            '<td style="padding:10px 12px; font-size:12px; color:#64748B;">' +
                            esc(desc) +
                            '</td>' +
                            '<td style="padding:10px 12px;"><code>' +
                            esc(slug) +
                            '</code></td>' +
                            '<td style="padding:10px 12px;"><span class="adm-badge ' +
                            (st === 'active' ? 'success' : 'warning') +
                            '">' +
                            esc(st === 'active' ? 'Active' : 'Hidden') +
                            '</span></td>' +
                            '<td style="padding:10px 12px; text-align:right;"><strong>' +
                            cnt +
                            '</strong></td>' +
                            '</tr>'
                        );
                    })
                    .join('');
            })
            .catch(dtWarnHydrate);
    }

    function hydrateBrands() {
        var tbody = document.getElementById('brandsTableBody');
        if (!tbody) return;
        apiJson('/api/brands.php')
            .then(function (data) {
                var list = (data && (data.brands || data.data)) || [];
                if (!data || !data.success || !Array.isArray(list)) return;
                tbody.innerHTML = list
                    .map(function (b) {
                        var id = Number(b.id);
                        var name = b.name || '';
                        var desc = b.description || b.tagline || 'No description yet';
                        var tier = b.tier || 'Primary Flagship';
                        var st = String(b.status || 'active');
                        var logo = b.logo_url || '';
                        var initials =
                            name
                                .split(/\s+/)
                                .slice(0, 2)
                                .map(function (w) {
                                    return w.charAt(0).toUpperCase();
                                })
                                .join('') || 'DT';
                        var avatarHtml =
                            logo && logo.indexOf('logo.png') === -1
                                ? '<img src="' +
                                  esc(logo) +
                                  '" alt="" style="width:40px;height:40px;object-fit:cover;border-radius:8px;border:1px solid #D4AF37;">'
                                : '<div style="width:40px;height:40px;border-radius:8px;background:linear-gradient(135deg,#181512,#3D342A);color:#D4AF37;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;">' +
                                  esc(initials) +
                                  '</div>';
                        return (
                            '<tr id="brand-row-' +
                            id +
                            '" style="border-bottom:1px solid #f0f0f1;">' +
                            '<td style="padding:10px 8px;"><input type="checkbox" class="brand-row-check" value="' +
                            id +
                            '" style="cursor:pointer;"></td>' +
                            '<td style="padding:10px 8px;"><div class="dt-brand-avatar" id="brand-avatar-' +
                            id +
                            '">' +
                            avatarHtml +
                            '</div></td>' +
                            '<td style="padding:10px 12px;"><strong style="font-size:14px; color:#181512; display:block;" id="brand-title-' +
                            id +
                            '">' +
                            esc(name) +
                            '</strong>' +
                            '<span style="font-size:12px; color:#646970;" id="brand-tagline-' +
                            id +
                            '">' +
                            esc(desc) +
                            '</span></td>' +
                            '<td style="padding:10px 10px;"><span class="adm-badge gold" id="brand-tier-' +
                            id +
                            '">' +
                            esc(tier) +
                            '</span></td>' +
                            '<td style="padding:10px 10px;"><span class="adm-badge ' +
                            (st === 'active' ? 'success' : 'warning') +
                            '">' +
                            esc(st === 'active' ? 'Active' : st) +
                            '</span></td>' +
                            '<td style="padding:10px 12px; text-align:right; white-space:nowrap;">' +
                            '  <div style="display:inline-flex; gap:6px;">' +
                            '    <button type="button" class="dt-btn-action-pill" onclick="if(typeof openEditBrandModal===\'function\')openEditBrandModal(' +
                            id +
                            ",'" +
                            escJs(name) +
                            "','" +
                            escJs(tier) +
                            "','" +
                            escJs(desc) +
                            "','" +
                            escJs(initials) +
                            "','" +
                            escJs(logo) +
                            '\')" style="background:#FAF5E8; border:1px solid #D4AF37; color:#8A681F;">Edit</button>' +
                            '    <button type="button" class="dt-btn-action-pill" onclick="if(typeof deleteBrandRow===\'function\')deleteBrandRow(' +
                            id +
                            ')" style="background:#FEF2F2; border:1px solid #FECACA; color:#B91C1C;">Delete</button>' +
                            '  </div>' +
                            '</td></tr>'
                        );
                    })
                    .join('');
            })
            .catch(dtWarnHydrate);
    }

    function hydrateAttributes() {
        var tbody = document.getElementById('attributesTableBody');
        if (!tbody) return;
        apiJson('/api/attributes.php')
            .then(function (data) {
                var list = (data && data.attributes) || [];
                if (!data || !data.success || !Array.isArray(list) || list.length === 0) return;
                tbody.innerHTML = list
                    .map(function (a) {
                        var id = Number(a.id);
                        var vals = [];
                        try {
                            vals = Array.isArray(a.values) ? a.values : JSON.parse(a.values_json || '[]');
                        } catch {
                            vals = [];
                        }
                        var chips = vals
                            .slice(0, 6)
                            .map(function (v) {
                                var n = typeof v === 'string' ? v : (v && v.name) || '';
                                var h = typeof v === 'object' && v ? v.hex || '' : '';
                                return (
                                    '<span class="dt-attr-chip">' +
                                    (h ? '<span class="dt-color-dot" style="background:' + esc(h) + ';"></span>' : '') +
                                    '<span>' +
                                    esc(n) +
                                    '</span></span>'
                                );
                            })
                            .join('');
                        return (
                            '<tr id="attr-row-' +
                            id +
                            '" style="border-bottom:1px solid #f0f0f1;">' +
                            '<td style="text-align:center; padding:12px 8px;"><input type="checkbox" class="attr-row-check" value="' +
                            id +
                            '" style="cursor:pointer;"></td>' +
                            '<td style="padding:12px 12px;"><strong style="font-size:13.5px; color:#181512; display:block; margin-bottom:2px;">' +
                            esc(a.name) +
                            '</strong>' +
                            '<code style="font-size:11px; color:#646970; background:#f0f0f1; padding:1px 5px; border-radius:3px;">' +
                            esc(a.slug) +
                            '</code></td>' +
                            '<td style="padding:12px 10px;"><span class="adm-badge" style="background:#FAF5E8; border:1px solid #D4AF37; color:#8A681F; font-size:11px; font-weight:700;">' +
                            esc(a.type || 'Text Badge / Pill') +
                            '</span></td>' +
                            '<td style="padding:12px 12px;"><div style="display:flex; flex-wrap:wrap; gap:4px;">' +
                            chips +
                            '</div></td>' +
                            '<td style="padding:12px 10px;"><strong style="color:#8A681F;">' +
                            vals.length +
                            ' terms</strong></td>' +
                            '<td style="padding:12px 12px; text-align:right; white-space:nowrap;">' +
                            '  <button type="button" class="dt-action-pill" onclick="if(typeof openEditAttrModal===\'function\')openEditAttrModal(' +
                            id +
                            ",'" +
                            escJs(a.name) +
                            "','" +
                            escJs(a.slug) +
                            "','" +
                            escJs(a.type || '') +
                            '\')" style="background:#EFF6FF; border-color:#93C5FD; color:#1D4ED8;">Edit</button>' +
                            '  <button type="button" class="dt-action-pill" onclick="if(typeof deleteAttrRow===\'function\')deleteAttrRow(' +
                            id +
                            ')" style="background:#FEF2F2; border-color:#FECACA; color:#DC2626;">Delete</button>' +
                            '</td></tr>'
                        );
                    })
                    .join('');
            })
            .catch(dtWarnHydrate);
    }


    /* ── 5. Customers Pending, View 360 & Edit ── */
    function hydrateCustomersPages() {
        if (path.indexOf('/admin/customers/pending') === 0) {
            apiJson('/api/customers.php')
                .then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.customers)) return;
                    var pending = data.customers.filter(function (c) {
                        return String(c.status || '').toLowerCase() === 'pending';
                    });
                    var badge = document.querySelector('.dt-cust-badge');
                    if (badge) {
                        badge.className = 'dt-cust-badge ' + (pending.length > 0 ? 'gold' : 'green');
                        badge.textContent = pending.length + ' Awaiting Review';
                    }
                    var tbody = document.querySelector('.dt-cust-table tbody');
                    if (!tbody) return;
                    if (pending.length === 0) {
                        tbody.innerHTML =
                            '<tr><td colspan="7" style="text-align:center; padding:40px; color:#8C8478; font-weight:700;">No trade applications are waiting for review.</td></tr>';
                        return;
                    }
                    tbody.innerHTML = pending
                        .map(function (c) {
                            var tierLabel =
                                c.type === 'wholesale' ? 'Wholesale' : c.type === 'reseller' ? 'Reseller' : 'Retail';
                            return (
                                '<tr id="pendingRow_' +
                                Number(c.id) +
                                '">' +
                                '<td><strong style="font-size:13px;">' +
                                esc(c.name) +
                                '</strong><div style="font-size:11px; color:#8C8478;">Customer #' +
                                Number(c.id) +
                                '</div></td>' +
                                '<td style="font-size:12px;"><div>' +
                                esc(c.phone) +
                                '</div>' +
                                (c.email ? '<div style="color:#8C8478;">' + esc(c.email) + '</div>' : '') +
                                '</td>' +
                                '<td><span class="adm-badge gold" style="font-size:0.68rem;">' +
                                esc(tierLabel) +
                                '</span></td>' +
                                '<td style="font-size:12px;">' +
                                (c.gstin
                                    ? 'GSTIN: ' + esc(c.gstin)
                                    : '<span style="color:#B45309; font-weight:700;">Manual verify</span>') +
                                '</td>' +
                                '<td style="font-size:12px;">' +
                                esc([c.city, c.state].filter(Boolean).join(', ') || '—') +
                                '</td>' +
                                '<td style="font-size:12px; color:#8C8478;">' +
                                esc((c.created_at || '').slice(0, 10)) +
                                '</td>' +
                                '<td style="text-align:right; white-space:nowrap;">' +
                                '  <button type="button" class="dt-btn dt-btn-gold" style="height:28px; font-size:11.5px;" onclick="if(typeof dtDecideTradeAccount===\'function\')dtDecideTradeAccount(' +
                                Number(c.id) +
                                ",'active','" +
                                escJs(c.name) +
                                "','" +
                                escJs(tierLabel) +
                                '\')">Approve</button> ' +
                                '  <button type="button" class="dt-btn dt-btn-pale" style="height:28px; font-size:11.5px; color:#b32d2e;" onclick="if(typeof dtDecideTradeAccount===\'function\')dtDecideTradeAccount(' +
                                Number(c.id) +
                                ",'suspended','" +
                                escJs(c.name) +
                                "','" +
                                escJs(tierLabel) +
                                '\')">Reject</button>' +
                                '</td></tr>'
                            );
                        })
                        .join('');
                })
                .catch(dtWarnHydrate);
            return;
        }

        var cidRaw = qParam('id');
        var cid = Number(cidRaw.replace(/[^0-9]/g, ''));

        if (path.indexOf('/admin/customers/edit') === 0 && cid > 0) {
            var editForm = document.getElementById('dtCustEditForm');
            if (editForm) {
                editForm.querySelectorAll('input, select, textarea').forEach(function (f) {
                    f.addEventListener(
                        'input',
                        function () {
                            f.dataset.dtDirty = '1';
                        },
                        { passive: true }
                    );
                    f.addEventListener(
                        'change',
                        function () {
                            f.dataset.dtDirty = '1';
                        },
                        { passive: true }
                    );
                });
            }
            apiJson('/api/customers.php?id=' + cid)
                .then(function (data) {
                    if (!data || !data.success || !data.customer) return;
                    var c = data.customer;
                    var parts = String(c.name || '')
                        .trim()
                        .split(/\s+/);
                    var f = parts[0] || '';
                    var l = parts.slice(1).join(' ');
                    var setVal = function (id, val) {
                        var el = document.getElementById(id);
                        if (!el || el.dataset.dtDirty === '1' || document.activeElement === el) return;
                        el.value = val == null ? '' : String(val);
                    };
                    setVal('custEditFirstName', f);
                    setVal('custEditLastName', l);
                    setVal('custEditPhone', c.phone || '');
                    setVal('custEditGstin', c.gstin || '');
                    setVal('dtCustEmailField', c.email || '');
                    setVal('custEditCity', c.city || '');
                    setVal('custEditState', c.state || '');
                    setVal('custEditStatus', String(c.status || 'active').toLowerCase());
                    setVal('custEditType', String(c.type || 'retail').toLowerCase());
                    setVal('custEditTier', c.tier || 'Standard');
                    window.__dtEditHydrated = true;

                    var hBadge = document.querySelector('.dt-cust-badge');
                    if (hBadge) hBadge.textContent = '#' + cid;
                    document.querySelectorAll('a[href*="/admin/customers/view.php"]').forEach(function (a) {
                        a.href = '/admin/customers/view.php?id=' + cid;
                    });
                    var av = document.querySelector('.dt-cust-avatar');
                    if (av) av.textContent = (f.charAt(0) + (l.charAt(0) || '')).toUpperCase() || 'C';
                })
                .catch(dtWarnHydrate);
            return;
        }

        if (path.indexOf('/admin/customers/view') === 0 && cid > 0) {
            Promise.all([
                apiJson('/api/customers.php?id=' + cid),
                apiJson('/api/orders.php').catch(function () {
                    return { orders: [] };
                }),
            ])
                .then(function (pair) {
                    var cData = pair[0];
                    var oData = pair[1];
                    if (!cData || !cData.success || !cData.customer) return;
                    var c = cData.customer;
                    var custOrders = (oData.orders || []).filter(function (o) {
                        return (
                            Number(o.customer_id) === cid ||
                            (c.phone && String(o.customer_phone || '').slice(-10) === String(c.phone).slice(-10))
                        );
                    });
                    var hBadge = document.querySelector('.dt-cust-badge');
                    if (hBadge) hBadge.textContent = '#' + cid;
                    var nameEl = document.querySelector('.dt-cust-dossier-name');
                    if (nameEl) nameEl.textContent = c.name || 'Customer';
                    var subEl = document.querySelector('.dt-cust-subtitle');
                    if (subEl)
                        subEl.textContent =
                            'Lifetime orders, address book and account standing for ' + (c.name || '') + '.';
                    document.querySelectorAll('a[href*="/admin/customers/edit.php"]').forEach(function (a) {
                        a.href = '/admin/customers/edit.php?id=' + cid;
                    });
                    var spend =
                        custOrders.reduce(function (s, o) {
                            return s + Number(o.total_amount || 0);
                        }, 0) || Number(c.lifetime_spend || 0);
                    var cnt = custOrders.length || Number(c.total_orders || 0);
                    var finVals = document.querySelectorAll('.dt-cust-fin-val');
                    if (finVals[0]) finVals[0].innerHTML = RUPEE_SVG + inr(spend);
                    if (finVals[1]) finVals[1].textContent = cnt + (cnt === 1 ? ' Order' : ' Orders');
                    if (finVals[2]) finVals[2].innerHTML = RUPEE_SVG + inr(cnt > 0 ? spend / cnt : 0);
                    if (finVals[3]) finVals[3].innerHTML = RUPEE_SVG + inr(c.outstanding_balance || 0);
                    // Hydrate Call / Email / Copy / 1-Click WhatsApp buttons on Customer 360° Profile
                    var phRaw = String(c.phone || '').replace(/\D+/g, '');
                    var ph10 = phRaw.length >= 10 ? phRaw.slice(-10) : phRaw;
                    var emRaw = String(c.email || '').trim();
                    var contactVals = document.querySelectorAll('.dt-cust-contact-val');
                    if (contactVals[0] && ph10) contactVals[0].textContent = '+91 ' + ph10;
                    if (contactVals[1] && emRaw) contactVals[1].textContent = emRaw;
                    document.querySelectorAll('.dt-cust-contact-btn, a').forEach(function (el) {
                        var t = String(el.textContent || '').trim().toLowerCase();
                        if (ph10 && (t === 'call' || t === 'call customer')) {
                            if (el.tagName === 'A') el.href = 'tel:+91' + ph10;
                        } else if (emRaw && (t === 'email' || t === 'email customer')) {
                            if (el.tagName === 'A') el.href = 'mailto:' + emRaw;
                        } else if (ph10 && t.indexOf('whatsapp connect') !== -1 && el.tagName === 'A') {
                            el.href = 'https://wa.me/91' + ph10 + '?text=' + encodeURIComponent('Namaste ' + (c.name || '') + " from DT Brand's!");
                            el.setAttribute('target', '_blank');
                            el.setAttribute('rel', 'noopener noreferrer');
                        } else if (t === 'copy' && el.getAttribute('onclick') && el.getAttribute('onclick').indexOf("copyToClipboard(''") !== -1) {
                            var copyVal = el.closest && el.closest('[data-contact-type="email"]') ? emRaw : ph10;
                            if (copyVal) {
                                el.removeAttribute('onclick');
                                el.addEventListener('click', function () {
                                    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(copyVal).catch(function () {});
                                });
                            }
                        }
                    });
                })
                .catch(dtWarnHydrate);
        }
    }

    /* ── 6. Coupons Active & Expired (/admin/marketing/*.php) ── */
    function hydrateCoupons() {
        var tbody = document.getElementById('couponsTableBody');
        var isExpired = path.indexOf('/admin/marketing/expired') === 0;
        if (!tbody && !isExpired) return;

        apiJson('/api/coupons.php')
            .then(function (data) {
                if (!data || !data.success || !Array.isArray(data.coupons)) return;
                var all = data.coupons;

                if (isExpired) {
                    var expBody = document.querySelector('.adm-table tbody');
                    var exp = all.filter(function (c) {
                        return String(c.status || 'active') !== 'active';
                    });
                    if (expBody) {
                        expBody.innerHTML =
                            exp.length === 0
                                ? '<tr><td colspan="6" style="text-align:center; padding:32px; color:#64748B;">No expired or inactive coupons.</td></tr>'
                                : exp
                                      .map(function (c) {
                                          var isFlat = c.discount_type === 'flat' || c.discount_type === 'fixed';
                                          return (
                                              '<tr id="expiredRow_' +
                                              Number(c.id) +
                                              '">' +
                                              '<td><code style="font-size:13px; background:#FEF2F2; padding:3px 8px; border-radius:6px; color:#DC2626; font-weight:900; border:1px dashed #F87171;">' +
                                              esc(c.code) +
                                              '</code></td>' +
                                              '<td><strong>' +
                                              esc(c.title || 'Promo Voucher') +
                                              '</strong></td>' +
                                              '<td><strong>' +
                                              (isFlat
                                                  ? RUPEE_SVG + inr(c.discount_value) + ' Flat'
                                                  : Number(c.discount_value) + '%') +
                                              '</strong></td>' +
                                              '<td>' +
                                              Number(c.used_count || 0) +
                                              ' / ' +
                                              (Number(c.usage_limit || 0) > 0 ? Number(c.usage_limit) : 'Unlimited') +
                                              '</td>' +
                                              '<td><span class="adm-badge danger">Inactive</span></td>' +
                                              '<td style="text-align:right;"><button type="button" class="dt-btn dt-btn-gold" style="height:28px; padding:0 10px; font-size:11.5px;" onclick="if(typeof reactivateCoupon===\'function\')reactivateCoupon(' +
                                              Number(c.id) +
                                              ",'" +
                                              escJs(c.code) +
                                              '\')">+ Extend (+30 Days)</button></td>' +
                                              '</tr>'
                                          );
                                      })
                                      .join('');
                    }
                    return;
                }

                tbody.innerHTML = all
                    .map(function (c) {
                        var id = Number(c.id);
                        var chan = String(c.channel || 'all').toLowerCase();
                        var st = String(c.status || 'active').toLowerCase();
                        var isFlat = c.discount_type === 'flat' || c.discount_type === 'fixed';
                        var nextSt = st === 'active' ? 'inactive' : 'active';
                        var nextLabel = st === 'active' ? 'Pause' : 'Activate';
                        return (
                            '<tr id="couponRow_' +
                            id +
                            '" data-channel="' +
                            esc(chan) +
                            '" data-code="' +
                            esc(String(c.code || '').toLowerCase()) +
                            '" data-title="' +
                            esc(String(c.title || '').toLowerCase()) +
                            '">' +
                            '<td><div style="display:flex; flex-direction:column; gap:3px;"><div style="display:flex; align-items:center; gap:6px;">' +
                            '  <code style="font-size:13px; background:#FAF5E8; padding:3px 8px; border-radius:6px; color:#8A681F; font-weight:900; border:1.5px dashed #D4AF37;">' +
                            esc(c.code) +
                            '</code>' +
                            '  <button type="button" class="dt-btn dt-btn-pale" style="height:22px; padding:0 6px; font-size:10px;" onclick="navigator.clipboard.writeText(\'' +
                            escJs(c.code) +
                            '\')">Copy</button>' +
                            '</div><span style="font-size:11.5px; color:#64748B;">' +
                            esc(c.title || 'Promo Voucher') +
                            '</span></div></td>' +
                            '<td><span class="dt-channel-pill dt-channel-' +
                            esc(chan) +
                            '">' +
                            esc(chan.toUpperCase()) +
                            '</span></td>' +
                            '<td><strong style="color:#181512;">' +
                            (isFlat
                                ? RUPEE_SVG + ' ' + inr(c.discount_value) + ' Flat OFF'
                                : Number(c.discount_value) + '% OFF') +
                            '</strong></td>' +
                            '<td>' +
                            (Number(c.min_order_value || 0) > 0
                                ? RUPEE_SVG + ' ' + inr(c.min_order_value)
                                : 'No Minimum') +
                            '</td>' +
                            '<td>' +
                            (Number(c.max_discount || 0) > 0 ? RUPEE_SVG + ' ' + inr(c.max_discount) : 'No Cap') +
                            '</td>' +
                            '<td><strong>' +
                            Number(c.used_count || 0) +
                            '</strong> / ' +
                            (Number(c.usage_limit || 0) > 0 ? Number(c.usage_limit) : '∞') +
                            '</td>' +
                            '<td><span class="adm-badge ' +
                            (st === 'active' ? 'success' : 'danger') +
                            '">' +
                            esc(st === 'active' ? 'Active' : 'Paused') +
                            '</span></td>' +
                            '<td style="text-align:right; white-space:nowrap;">' +
                            '  <button type="button" class="dt-btn dt-btn-pale" style="height:28px; padding:0 9px; font-size:11px;" onclick="if(typeof toggleCouponStatus===\'function\')toggleCouponStatus(' +
                            id +
                            ",'" +
                            nextSt +
                            '\')">' +
                            nextLabel +
                            '</button> ' +
                            '  <button type="button" class="dt-btn dt-btn-pale" style="height:28px; padding:0 9px; font-size:11px; color:#DC2626; border-color:#FCA5A5;" onclick="if(typeof deleteCoupon===\'function\')deleteCoupon(' +
                            id +
                            ",'" +
                            escJs(c.code) +
                            '\')">Delete</button>' +
                            '</td></tr>'
                        );
                    })
                    .join('');
            })
            .catch(dtWarnHydrate);
    }

    /* ── 7. Inventory Depot, Low-Stock, Ledger & Stock Selects ── */
    function hydrateInventory() {
        if (path.indexOf('/admin/inventory') !== 0) return;

        if (path.indexOf('/admin/inventory/ledger') === 0) {
            apiJson('/api/inventory_ledger.php')
                .then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.ledger)) return;
                    var badge = document.querySelector('.adm-page-title .adm-badge');
                    if (badge) badge.textContent = data.ledger.length + ' Audit Entries';
                    var tbody = document.querySelector('.adm-table tbody');
                    if (!tbody) return;
                    if (data.ledger.length === 0) {
                        tbody.innerHTML =
                            '<tr><td colspan="8" style="text-align:center; padding:32px; color:#64748B;">No inventory movements recorded yet.</td></tr>';
                        return;
                    }
                    tbody.innerHTML = data.ledger
                        .map(function (rec) {
                            var adj = Number(rec.adjustment_qty || rec.delta || 0);
                            var mtype = String(rec.movement_type || (adj >= 0 ? 'inward' : 'outward'));
                            var col = adj > 0 ? '#15803D' : adj < 0 ? '#DC2626' : '#64748B';
                            return (
                                '<tr>' +
                                '<td><strong>' +
                                esc((rec.created_at || '').slice(0, 19)) +
                                '</strong></td>' +
                                '<td><code style="background:#FAF5E8; padding:2px 6px; border-radius:4px; color:#8A681F; font-weight:700; border:1px solid #D4AF37; font-size:11px;">' +
                                esc(rec.sku || 'DT-SKU') +
                                '</code><div style="font-weight:700; font-size:12px; margin-top:2px;">' +
                                esc(rec.product_title) +
                                '</div></td>' +
                                '<td><span class="adm-badge gold" style="font-size:10.5px;">' +
                                esc(mtype.toUpperCase()) +
                                '</span></td>' +
                                '<td>' +
                                Number(rec.previous_qty || 0) +
                                '</td>' +
                                '<td><strong style="color:' +
                                col +
                                ';">' +
                                (adj > 0 ? '+' : '') +
                                adj +
                                ' pcs</strong></td>' +
                                '<td><strong>' +
                                Number(rec.new_qty || 0) +
                                '</strong></td>' +
                                '<td>' +
                                esc(rec.reason || '—') +
                                (rec.reference_id
                                    ? '<br><small style="color:#8A681F;">Ref: #' + esc(rec.reference_id) + '</small>'
                                    : '') +
                                '</td>' +
                                '<td style="text-align:right;">' +
                                esc(rec.operator || 'Admin') +
                                '</td>' +
                                '</tr>'
                            );
                        })
                        .join('');
                })
                .catch(dtWarnHydrate);
            return;
        }

        apiJson('/api/products.php?include_drafts=1')
            .then(function (data) {
                if (!data || !data.success || !Array.isArray(data.products)) return;
                var list = data.products;

                // Refresh select dropdowns on stock-in / stock-out / adjustment pages
                ['inwardProductSelect', 'outwardProductSelect', 'adjustProductSelect'].forEach(function (selId) {
                    var sel = document.getElementById(selId);
                    if (!sel) return;
                    sel.innerHTML = list
                        .map(function (p) {
                            return (
                                '<option value="' +
                                Number(p.id) +
                                '" data-sku="' +
                                esc(p.sku) +
                                '" data-title="' +
                                esc(p.title) +
                                '">' +
                                esc(p.sku) +
                                ' — ' +
                                esc(p.title) +
                                ' (Cur: ' +
                                Number(p.stock_qty || 0) +
                                ')</option>'
                            );
                        })
                        .join('');
                });

                // Low Stock table
                var lowBody = document.getElementById('lowStockTableBody');
                if (lowBody) {
                    var low = list.filter(function (p) {
                        return Number(p.stock_qty || 0) <= 25;
                    });
                    if (low.length === 0)
                        low = list
                            .slice()
                            .sort(function (a, b) {
                                return Number(a.stock_qty) - Number(b.stock_qty);
                            })
                            .slice(0, 3);
                    var bEl = document.querySelector('.adm-page-title .adm-badge');
                    if (bEl) bEl.textContent = low.length + ' SKUs Low';
                    lowBody.innerHTML = low
                        .map(function (p) {
                            var qty = Number(p.stock_qty || 0);
                            return (
                                '<tr id="stockRow_' +
                                Number(p.id) +
                                '">' +
                                '<td><code style="background:#FAF5E8; padding:2px 6px; border-radius:4px; color:#8A681F; font-weight:700; border:1px solid #D4AF37;">' +
                                esc(p.sku) +
                                '</code><div style="font-weight:700; margin-top:3px;">' +
                                esc(p.title) +
                                '</div></td>' +
                                '<td><span class="adm-badge gold">' +
                                esc(p.category_name || 'Sarees') +
                                '</span></td>' +
                                '<td><strong id="stockQtyVal_' +
                                Number(p.id) +
                                '" style="color:' +
                                (qty <= 10 ? '#DC2626' : '#B45309') +
                                ';">' +
                                qty +
                                ' units</strong></td>' +
                                '<td>25 units</td>' +
                                '<td><strong>' +
                                RUPEE_SVG +
                                ' ' +
                                inr(p.retail_price || p.mrp) +
                                '</strong></td>' +
                                '<td style="text-align:right;"><button type="button" class="dt-btn dt-btn-gold" style="height:28px; padding:0 12px; font-size:11.5px;" onclick="if(typeof reorderSingleSku===\'function\')reorderSingleSku(' +
                                Number(p.id) +
                                ",'" +
                                escJs(p.title) +
                                '\',50)">Re-Order +50 pcs</button></td>' +
                                '</tr>'
                            );
                        })
                        .join('');
                    return;
                }

                // Main Inventory Index
                var invBody = document.querySelector('.adm-table tbody');
                if (invBody && (path === '/admin/inventory/' || path === '/admin/inventory/index.php')) {
                    var totalUnits = 0;
                    var totalVal = 0;
                    var lowCnt = 0;
                    list.forEach(function (p) {
                        var qty = Number(p.stock_qty || 0);
                        totalUnits += qty;
                        totalVal += qty * Number(p.wholesale_price || p.retail_price || 0);
                        if (qty <= 15) lowCnt++;
                    });
                    var skuBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (skuBadge) skuBadge.textContent = list.length + ' SKUs';
                    var kpiCards = document.querySelectorAll('.adm-kpi-card');
                    if (kpiCards[0]) {
                        var v0 = kpiCards[0].querySelector('.adm-kpi-val');
                        if (v0) v0.textContent = String(list.length);
                        var d0 = kpiCards[0].querySelector('.adm-kpi-delta');
                        if (d0) d0.textContent = inr(totalUnits) + ' Total Depot Units';
                    }
                    if (kpiCards[1]) {
                        var v1 = kpiCards[1].querySelector('.adm-kpi-val');
                        if (v1)
                            v1.innerHTML =
                                totalVal >= 100000
                                    ? RUPEE_SVG + (totalVal / 100000).toFixed(2) + ' Lakhs'
                                    : RUPEE_SVG + inr(totalVal);
                    }
                    if (kpiCards[2]) {
                        var v2 = kpiCards[2].querySelector('.adm-kpi-val');
                        if (v2) v2.textContent = String(lowCnt);
                    }
                    invBody.innerHTML = list
                        .map(function (p) {
                            var qty = Number(p.stock_qty || 0);
                            var statusCls = qty <= 0 ? 'danger' : qty <= 15 ? 'warning' : 'success';
                            var statusTxt = qty <= 0 ? 'Out of Stock' : qty <= 15 ? 'Low Stock' : 'Healthy';
                            return (
                                '<tr>' +
                                '<td><code style="background:#FAF5E8; padding:2px 6px; border-radius:4px; color:#8A681F; font-weight:700; border:1px solid #D4AF37;">' +
                                esc(p.sku) +
                                '</code></td>' +
                                '<td><strong>' +
                                esc(p.title) +
                                '</strong><br><small style="color:#64748B;">' +
                                esc(p.category_name) +
                                '</small></td>' +
                                '<td><strong id="stock-val-' +
                                Number(p.id) +
                                '" style="color:' +
                                (qty <= 15 ? '#DC2626' : '#15803D') +
                                ';">' +
                                qty +
                                ' units</strong></td>' +
                                '<td><span id="stock-badge-' +
                                Number(p.id) +
                                '" class="adm-badge ' +
                                statusCls +
                                '">' +
                                statusTxt +
                                '</span></td>' +
                                '<td style="text-align:right; white-space:nowrap;">' +
                                '  <button type="button" class="dt-btn dt-btn-pale" style="height:26px; padding:0 9px; font-size:11px;" onclick="if(typeof quickAdjustStock===\'function\')quickAdjustStock(' +
                                Number(p.id) +
                                ",-10,'" +
                                escJs(p.sku) +
                                '\')">-10</button> ' +
                                '  <button type="button" class="dt-btn dt-btn-gold" style="height:26px; padding:0 9px; font-size:11px;" onclick="if(typeof quickAdjustStock===\'function\')quickAdjustStock(' +
                                Number(p.id) +
                                ",10,'" +
                                escJs(p.sku) +
                                '\')">+10</button>' +
                                '</td></tr>'
                            );
                        })
                        .join('');
                }
            })
            .catch(dtWarnHydrate);
    }

    /* ── 8. Users & Cloud Media Library ── */
    function hydrateUsersAndMedia() {
        if (path.indexOf('/admin/users') === 0) {
            apiJson('/api/users.php')
                .then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.users)) return;
                    var badge = document.querySelector('.adm-card-title .dt-badge, .adm-page-title .dt-badge');
                    if (badge) badge.textContent = data.users.length + ' Accounts';
                    var tbody = document.querySelector('.adm-table tbody');
                    if (!tbody) return;
                    var isAdminsSub = path.indexOf('/admin/users/admins') === 0;
                    tbody.innerHTML = data.users
                        .map(function (u) {
                            var id = Number(u.id);
                            var isSuper = String(u.role) === 'super_admin';
                            var st = String(u.status || 'active');
                            if (isAdminsSub) {
                                return (
                                    '<tr>' +
                                    '<td><strong style="color:#111827;">' +
                                    esc(u.name) +
                                    '</strong><div style="font-size:0.72rem; color:#94A3B8;">ID #' +
                                    id +
                                    '</div></td>' +
                                    '<td>' +
                                    esc(u.email) +
                                    '</td>' +
                                    '<td>' +
                                    esc(u.phone || '—') +
                                    '</td>' +
                                    '<td><span class="dt-badge ' +
                                    (isSuper ? 'gold' : 'info') +
                                    '">' +
                                    esc(String(u.role || 'admin').replace(/_/g, ' ')) +
                                    '</span></td>' +
                                    '<td><span class="dt-badge ' +
                                    (st === 'active' ? 'success' : 'danger') +
                                    '">' +
                                    esc(st) +
                                    '</span></td>' +
                                    '<td><span class="dt-badge ' +
                                    (Number(u.two_factor_enabled || 0) === 1 ? 'success' : 'gray') +
                                    '">' +
                                    (Number(u.two_factor_enabled || 0) === 1 ? '2FA' : 'Password') +
                                    '</span></td>' +
                                    '<td>' +
                                    esc(u.last_login || 'Never') +
                                    '</td>' +
                                    '<td style="text-align:right;">' +
                                    (!isSuper
                                        ? '<button type="button" onclick="if(typeof dtDeleteUser===\'function\')dtDeleteUser(' +
                                          id +
                                          ",'" +
                                          escJs(u.name) +
                                          '\')" class="dt-btn-danger">Delete</button>'
                                        : '<span class="dt-badge gold">Owner</span>') +
                                    '</td></tr>'
                                );
                            }
                            return (
                                '<tr>' +
                                '<td><div style="font-weight:800; color:#111827;">' +
                                esc(u.name) +
                                '</div><div style="font-size:0.74rem; color:#64748B;">ID #' +
                                id +
                                '</div></td>' +
                                '<td><div style="font-weight:600; color:#1F2937;">' +
                                esc(u.email) +
                                '</div><div style="font-size:0.74rem; color:#64748B;">' +
                                esc(u.phone || 'No phone linked') +
                                '</div></td>' +
                                '<td><span class="dt-badge ' +
                                (isSuper ? 'gold' : 'info') +
                                '">' +
                                esc(String(u.role || 'admin').replace(/_/g, ' ')) +
                                '</span></td>' +
                                '<td><span class="dt-badge ' +
                                (st === 'active' ? 'success' : 'danger') +
                                '">' +
                                esc(st) +
                                '</span></td>' +
                                '<td><span class="dt-badge info">Active</span></td>' +
                                '<td>' +
                                esc(u.last_login || 'Verified') +
                                '</td>' +
                                '<td style="text-align:right;"><div style="display:inline-flex; gap:6px;">' +
                                '  <button type="button" onclick="if(typeof dtOpenEditUser===\'function\')dtOpenEditUser(' +
                                id +
                                ",'" +
                                escJs(u.name) +
                                "','" +
                                escJs(u.email) +
                                "','" +
                                escJs(u.phone || '') +
                                "','" +
                                escJs(u.role) +
                                '\')" class="dt-btn-pale">Edit</button>' +
                                '  <button type="button" onclick="if(typeof dtToggleUserStatus===\'function\')dtToggleUserStatus(' +
                                id +
                                ')" class="dt-btn-pale">' +
                                (st === 'active' ? 'Deactivate' : 'Activate') +
                                '</button>' +
                                (!isSuper
                                    ? '  <button type="button" onclick="if(typeof dtDeleteUser===\'function\')dtDeleteUser(' +
                                      id +
                                      ",'" +
                                      escJs(u.name) +
                                      '\')" class="dt-btn-danger">Delete</button>'
                                    : '') +
                                '</div></td></tr>'
                            );
                        })
                        .join('');
                })
                .catch(dtWarnHydrate);
        }

        if (path.indexOf('/admin/media') === 0) {
            apiJson('/api/media/index.php')
                .then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.files) || data.files.length === 0) return;
                    var grid = document.querySelector('div[style*="minmax(160px, 1fr)"]');
                    if (!grid) return;
                    data.files.forEach(function (f) {
                        var key = String(f.file_key || '');
                        if (!key || grid.querySelector('[data-dt-media-key="' + CSS.escape(key) + '"]')) return;
                        var card = document.createElement('div');
                        card.setAttribute('data-dt-media-key', key);
                        card.style.cssText =
                            'border:1.5px solid #D4AF37; border-radius:8px; overflow:hidden; background:#FAF5E8; text-align:center;';
                        var url = f.public_url || '/media/' + key;
                        card.innerHTML =
                            '<img src="' +
                            esc(url) +
                            '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" style="width:100%; height:130px; object-fit:cover; border-bottom:1px solid #E5E1D7;">' +
                            '<div style="padding:8px 6px;">' +
                            '<div style="font-size:0.72rem; font-weight:700; color:#181512; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' +
                            esc(f.filename || key) +
                            '</div>' +
                            '<div style="font-size:0.65rem; color:#8A681F; font-weight:700; margin-top:2px;">' +
                            (Number(f.size_bytes || 0) / 1024).toFixed(1) +
                            ' KB • KV/D1</div>' +
                            '<div style="margin-top:6px; display:flex; gap:4px; justify-content:center;">' +
                            '<a href="' +
                            esc(url) +
                            '" target="_blank" class="dt-btn dt-btn-gold" style="padding:2px 6px; font-size:0.65rem; text-decoration:none;">View</a>' +
                            '<button type="button" class="dt-btn dt-btn-pale" style="padding:2px 6px; font-size:0.65rem; color:#DC2626;" data-del-key="' +
                            esc(key) +
                            '">Delete</button>' +
                            '</div></div>';
                        var delBtn = card.querySelector('[data-del-key]');
                        if (delBtn) {
                            delBtn.addEventListener('click', function () {
                                fetch('/api/media/delete.php', {
                                    method: 'POST',
                                    credentials: 'same-origin',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ file_key: key }),
                                })
                                    .then(function (r) {
                                        return r.json();
                                    })
                                    .then(function (res) {
                                        if (res && res.success) card.remove();
                                    });
                            });
                        }
                        grid.prepend(card);
                    });
                })
                .catch(dtWarnHydrate);
        }
    }

    // =========================================================================

    window.__dtHydratorCore = {
        esc: esc,
        escJs: escJs,
        inr: inr,
        RUPEE_SVG: RUPEE_SVG,
        qParam: qParam,
        apiJson: apiJson,
        path: path,
        markHydrationDone: markHydrationDone,
    };
    window.__dtHydratorModules = window.__dtHydratorModules || {};

    var HYDRATOR_MOD_VER = 'mod10';
    var _loadedModScripts = {};
    function loadHydratorModule(name) {
        if (window.__dtHydratorModules && typeof window.__dtHydratorModules[name] === 'function') {
            window.__dtHydratorModules[name]();
            return Promise.resolve();
        }
        if (_loadedModScripts[name]) return _loadedModScripts[name];
        _pendingHydrations++;
        _loadedModScripts[name] = new Promise(function (resolve) {
            var s = document.createElement('script');
            s.src = '/admin/assets/js/modules/' + name + '.js?v=' + HYDRATOR_MOD_VER;
            s.async = false;
            s.onload = s.onerror = function () {
                _pendingHydrations = Math.max(0, _pendingHydrations - 1);
                markHydrationDone();
                resolve();
            };
            (document.head || document.documentElement).appendChild(s);
        });
        return _loadedModScripts[name];
    }

    function neededModulesForPath(p) {
        var lp = String(p || '').toLowerCase();
        var mods = [];
        if (lp.indexOf('/admin/payments/pending') === 0) return ['upi-review'];
        if (lp.indexOf('/admin/orders') === 0) mods.push('orders');
        if (lp.indexOf('/admin/products') === 0) mods.push('products');
        if (lp.indexOf('/admin/catalogue') === 0) mods.push('catalogue');
        var needsExt =
            lp.indexOf('/admin/payments') === 0 ||
            lp.indexOf('/admin/orders/returns') === 0 ||
            lp.indexOf('/admin/orders/refunds') === 0 ||
            lp.indexOf('/admin/reports') === 0 ||
            lp.indexOf('/admin/pricing') === 0 ||
            lp.indexOf('/admin/shipping') === 0 ||
            lp.indexOf('/admin/customers') === 0 ||
            lp.indexOf('/admin/marketing') === 0 ||
            lp.indexOf('/admin/notifications') === 0 ||
            lp.indexOf('/admin/reviews') === 0 ||
            lp.indexOf('/admin/support') === 0 ||
            lp.indexOf('/admin/system') === 0 ||
            lp.indexOf('/admin/audit') === 0 ||
            lp.indexOf('/admin/integrations') === 0 ||
            lp.indexOf('/admin/developer') === 0 ||
            lp.indexOf('/admin/users') === 0 ||
            lp.indexOf('/admin/whatsapp') === 0 ||
            lp.indexOf('/admin/ai') === 0;
        if (needsExt) mods.push('extended');
        return mods;
    }

    function boot() {
        hydrateSettings();
        hydrateCustomersPages();
        hydrateCoupons();
        hydrateInventory();
        hydrateUsersAndMedia();
        var mods = neededModulesForPath(path);
        for (var i = 0; i < mods.length; i++) {
            loadHydratorModule(mods[i]);
        }
        _bootFinished = true;
        setTimeout(markHydrationDone, 0);
    }

    window.DTAdminLiveHydrator = {
        refreshCurrent: function () {
            var mods = neededModulesForPath(path);
            for (var i = 0; i < mods.length; i++) {
                var nm = mods[i];
                if (window.__dtHydratorModules && typeof window.__dtHydratorModules[nm] === 'function') {
                    window.__dtHydratorModules[nm]();
                } else {
                    loadHydratorModule(nm);
                }
            }
        },
        loadModule: loadHydratorModule,
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();

    /* Live Brand Title Sync (keeps admin header, sidebar, footer copyright & title synced to D1 store_title) */
    (function dtApplyLiveAdminBrand() {
        function sync(brand) {
            var name = String((brand && brand.name) || (window.DT_BRAND && window.DT_BRAND.name) || '').trim();
            if (!name) return;
            document.querySelectorAll('.adm-footer strong, [data-dt-brand-name]').forEach(function (el) {
                el.textContent = name;
            });
            document.querySelectorAll('.adm-brand-title, .adm-logo-text').forEach(function (el) {
                if (el.textContent && /DT\s+BRAND/i.test(el.textContent)) el.textContent = name.toUpperCase();
            });
            if (document.title && /jai\s+hanuman/i.test(document.title)) {
                document.title = document.title.replace(/DT\s+Brand'?s\s*(?:&|\(|\/)\s*Jai\s+Hanuman\s+Tex\)?/gi, name).replace(/Jai\s+Hanuman\s+Tex/gi, name);
            }
        }
        window.dtApplyLiveBrand = sync;
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { sync(window.DT_BRAND); });
        else sync(window.DT_BRAND);
    })();

    /* Live /admin/marketing/curation.php Hydrator (Pin/Unpin via /api/products.php quick_edit) */
    (function dtHydrateMarketingCuration() {
        var cleanPath = String(window.location.pathname || '').replace(/\/+$/, '');
        if (cleanPath !== '/admin/marketing/curation.php' && cleanPath !== '/admin/marketing/curation') return;
        function run() {
            var sel = document.getElementById('curationProductSelect');
            var form = document.getElementById('curationPinForm');
            var grid = document.getElementById('curationPinnedGrid');
            if (!sel || !form || !grid) return;

            var qs = new URLSearchParams(window.location.search || '');
            var type = String(qs.get('type') || 'featured').toLowerCase();
            var fieldMap = {
                featured: { field: 'is_featured', label: 'Featured Showcase' },
                bestseller: { field: 'is_bestseller', label: 'Best Sellers Reel' },
                new_arrival: { field: 'is_new_arrival', label: 'New Arrivals (Fresh Looms)' },
                trending: { field: 'is_featured', label: 'Trending Showcase' },
            };
            var cfg = fieldMap[type] || fieldMap.featured;
            var lbl = document.getElementById('curationPinLabel');
            if (lbl) lbl.textContent = 'Pin Product to ' + cfg.label;
            document.querySelectorAll('.dt-tabs .dt-tab').forEach(function (a) {
                var href = String(a.getAttribute('href') || '');
                a.classList.toggle('active', href.indexOf('type=' + type) !== -1);
            });

            function csrf() {
                return (
                    window.DT_ADMIN_CSRF_TOKEN ||
                    window.DT_CSRF_TOKEN ||
                    (document.querySelector('meta[name="csrf-token"]') &&
                        document.querySelector('meta[name="csrf-token"]').getAttribute('content')) ||
                    ''
                );
            }
            function escHtml(v) {
                return String(v == null ? '' : v)
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;');
            }
            function toast(msg, kind) {
                if (typeof window.showToast === 'function') window.showToast(msg, kind || 'info');
            }

            async function reload() {
                try {
                    var r = await fetch('/api/products.php?include_drafts=1', { credentials: 'same-origin' });
                    var d = await r.json().catch(function () { return {}; });
                    var prods = Array.isArray(d.products) ? d.products : [];
                    var pinned = prods.filter(function (p) { return Number(p[cfg.field] || 0) === 1 || p[cfg.field] === true; });
                    var unpinned = prods.filter(function (p) { return !(Number(p[cfg.field] || 0) === 1 || p[cfg.field] === true); });

                    sel.innerHTML =
                        '<option value="">-- Choose a Product from Catalog --</option>' +
                        unpinned
                            .map(function (p) {
                                var price = Number(p.wholesale_price || p.retail_price || 0);
                                return (
                                    '<option value="' + Number(p.id) + '">#' + Number(p.id) + ' - ' +
                                    escHtml(p.title || 'Untitled') + ' (' + escHtml(p.sku || 'No SKU') + ') - ₹' +
                                    Math.round(price).toLocaleString('en-IN') + '</option>'
                                );
                            })
                            .join('');

                    if (!pinned.length) {
                        grid.innerHTML = '<div style="grid-column:1/-1;padding:28px;text-align:center;color:#64748B;font-size:12.5px;font-weight:600;">No products pinned in ' + escHtml(cfg.label) + ' yet.</div>';
                        return;
                    }
                    grid.innerHTML = pinned
                        .map(function (p, i) {
                            var img = String(p.primary_image || p.image || '/assets/images/no-image.svg');
                            var price = Number(p.retail_price || p.wholesale_price || 0);
                            return (
                                '<div class="dt-prod-card">' +
                                '<div style="font-weight:900;color:#8A681F;font-size:13px;width:22px;">#' + (i + 1) + '</div>' +
                                '<div class="dt-prod-thumb" style="background-image:url(\'' + escHtml(img) + '\');"></div>' +
                                '<div style="flex:1;min-width:0;">' +
                                '<div style="font-weight:700;font-size:13px;color:#1E293B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(p.title || 'Untitled') + '</div>' +
                                '<div style="font-size:11px;color:#64748B;">SKU: ' + escHtml(p.sku || '—') + '</div>' +
                                '<div style="font-weight:800;color:#8A681F;font-size:12.5px;margin-top:2px;">₹' + Math.round(price).toLocaleString('en-IN') + '</div>' +
                                '</div>' +
                                '<button type="button" class="dt-btn-danger" data-unpin="' + Number(p.id) + '" title="Unpin from ' + escHtml(cfg.label) + '">&times;</button>' +
                                '</div>'
                            );
                        })
                        .join('');
                    grid.querySelectorAll('[data-unpin]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            updatePin(Number(btn.getAttribute('data-unpin')), 0);
                        });
                    });
                } catch (_e) {
                    grid.innerHTML = '<div style="grid-column:1/-1;padding:28px;text-align:center;color:#B91C1C;font-size:12.5px;">Could not load live products.</div>';
                }
            }

            async function updatePin(pid, val) {
                if (!pid) return;
                var params = new URLSearchParams();
                params.append('action', 'quick_edit');
                params.append('id', String(pid));
                params.append(cfg.field, String(val));
                try {
                    var r = await fetch('/api/products.php', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-CSRF-Token': csrf() },
                        body: params.toString(),
                    });
                    var d = await r.json().catch(function () { return {}; });
                    if (!r.ok || !d || d.success === false) {
                        toast((d && d.message) || 'Could not update showcase pin.', 'error');
                        return;
                    }
                    toast(val ? 'Pinned to ' + cfg.label + '!' : 'Unpinned from ' + cfg.label + '.', 'success');
                    reload();
                } catch (_e) {
                    toast('Network error updating showcase.', 'error');
                }
            }

            form.addEventListener('submit', function (ev) {
                ev.preventDefault();
                var pid = Number(sel.value || 0);
                if (!pid) { toast('Select a product first.', 'warning'); return; }
                updatePin(pid, 1);
            });
            reload();
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
        else run();
    })();

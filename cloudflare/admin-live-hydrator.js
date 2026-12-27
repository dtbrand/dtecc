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
            .replace(/'/g, "\\'");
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
                .catch(function () {});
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
                .catch(function () {});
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
                        var isFeat = Boolean(p.is_featured || Number(p.rating || 0) >= 4.9);

                        if (!isDraft) pubCount++;
                        else draftCount++;
                        if (isFeat) featCount++;
                        if (isOut) outCount++;
                        else if (isLow) lowCount++;

                        var catName = p.category_name || p.category || 'Silk Sarees';
                        var brandName = p.brand || "DT Brand's";
                        catsSet.add(catName);

                        var rp = Number(p.retail_price || p.price || 0);
                        var wp = Number(p.wholesale_price || Math.round(rp * 0.45));
                        var resPrice = Number(p.reseller_price || Math.round(rp * 0.65));
                        var mrp = Number(p.mrp || rp);
                        var stockAttr = isOut ? 'Out of stock' : isLow ? 'Low stock' : 'In stock';
                        var statusLabel = isDraft ? 'Draft' : isFeat ? 'Featured' : 'Published';
                        var rowId = 'row-prod-' + p.id;
                        var img = p.primary_image || p.image || '/assets/images/product1.png';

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
                            '" onerror="this.src=\'/assets/images/product1.png\'" alt="" style="width:42px; height:42px; object-fit:cover; border-radius:4px; border:1px solid #E2DFD7;"></td>' +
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
            .catch(function () {});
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
                        var img = c.image || '/assets/images/product1.png';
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
                            '" onerror="this.src=\'/assets/images/product1.png\'" style="width:36px; height:36px; border-radius:4px; object-fit:cover; border:1px solid #E2DFD7;"></td>' +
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
            .catch(function () {});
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
            .catch(function () {});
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
            .catch(function () {});
    }

    /* ── 4. Orders List + Subpages + View + Invoice + Packing Slip + Shipping Label ── */
    function resolveOrderFilterKey() {
        var m = path.match(/\/admin\/orders\/([a-z-]+)(?:\.php)?$/i);
        if (!m) return 'all';
        var slug = m[1].toLowerCase();
        if (
            slug === 'index' ||
            slug === 'view' ||
            slug === 'invoice' ||
            slug === 'packing-slip' ||
            slug === 'shipping-label' ||
            slug === 'create' ||
            slug === 'export' ||
            slug === 'ledger'
        ) {
            return 'all';
        }
        if (slug === 'out-for-delivery') return 'out_for_delivery';
        return slug;
    }

    function mapOrderForUi(o) {
        var items = Array.isArray(o.items) ? o.items : [];
        var qtyCount = Number(
            o.items_count ||
                items.reduce(function (s, x) {
                    return s + Number(x.quantity || 1);
                }, 0) ||
                1
        );
        var idStr = String(o.order_number || 'DTB-' + o.id);
        var st = String(o.fulfillment_status || o.status || 'processing').toLowerCase();
        if (st === 'unfulfilled') st = 'pending';
        if (st === 'dispatched') st = 'shipped';
        return {
            id: idStr,
            db_id: Number(o.id),
            date: String(o.created_at || ''),
            customer: String(o.customer_name || 'Direct Customer'),
            customer_type: String(o.channel || 'retail').toUpperCase(),
            phone: String(o.customer_phone || '+91 70463 63528'),
            email: String(o.customer_email || ''),
            items_count: qtyCount,
            item_count: qtyCount,
            items_summary: String(
                o.items_summary ||
                    (items[0] ? items[0].product_title + ' (' + qtyCount + ' pcs)' : 'Handloom Saree Consignment')
            ),
            amount: Number(o.total_amount || 0),
            payment_method: String(o.payment_method || 'UPI').toUpperCase(),
            payment: String(o.payment_method || 'UPI').toUpperCase(),
            payment_status: String(o.payment_status || 'pending').toLowerCase(),
            payment_ref: String(o.utr_reference || '—'),
            shipping: String(o.courier_name || 'Delhivery Express'),
            carrier: String(o.courier_name || 'Delhivery Express'),
            tracking: String(o.tracking_number || '-'),
            tracking_id: String(o.tracking_number || '-'),
            status: st,
            source: String(o.channel || 'Web Storefront'),
            address: {
                shipping: String(
                    o.shipping_address || [o.city, o.state, o.pincode].filter(Boolean).join(', ') || 'Surat Depot'
                ),
                billing: String(
                    o.shipping_address || [o.city, o.state, o.pincode].filter(Boolean).join(', ') || 'Surat Depot'
                ),
            },
            items: items.map(function (it) {
                return {
                    name: it.product_title || 'Handloom Saree',
                    sku: it.sku || 'DT-SR',
                    variant: 'Standard Handloom',
                    qty: Number(it.quantity || 1),
                    price: Number(it.unit_price || 0),
                    img: it.primary_image || it.image || '/assets/images/product1.png',
                };
            }),
        };
    }

    function hydrateOrdersList() {
        var tbody = document.getElementById('ordersTableBody');
        if (!tbody) return;
        var filterKey = resolveOrderFilterKey();

        apiJson('/api/orders.php')
            .then(function (data) {
                if (!data || !data.success || !Array.isArray(data.orders)) return;
                var allMapped = data.orders.map(mapOrderForUi);
                if (window.DT_ORDERS) window.DT_ORDERS.orders = allMapped;
                window.SERVER_ORDERS = allMapped;

                var counts = {
                    all: allMapped.length,
                    pending: 0,
                    confirmed: 0,
                    processing: 0,
                    packed: 0,
                    shipped: 0,
                    out_for_delivery: 0,
                    delivered: 0,
                    cancelled: 0,
                    failed: 0,
                    returned: 0,
                    refunded: 0,
                };
                allMapped.forEach(function (o) {
                    if (Object.prototype.hasOwnProperty.call(counts, o.status)) counts[o.status]++;
                });

                // Update flow pills & KPIs
                document.querySelectorAll('.dt-flow-pill').forEach(function (pill) {
                    var st = pill.getAttribute('data-status');
                    var cEl = pill.querySelector('.dt-flow-count');
                    if (st && cEl && counts[st] !== undefined) cEl.textContent = String(counts[st]);
                });
                var pendingTotal = counts.pending + counts.processing + counts.confirmed + counts.packed;
                var inPrepTotal = counts.pending + counts.confirmed + counts.processing;
                var transitTotal = counts.shipped + counts.out_for_delivery;
                var todayStr = new Date().toISOString().slice(0, 10);
                var outToday = 0;
                var deliveredPaidVal = 0;
                var deliveredCodVal = 0;
                allMapped.forEach(function (o) {
                    if ((o.status === 'shipped' || o.status === 'out_for_delivery') && String(o.date || '').slice(0, 10) === todayStr) {
                        outToday++;
                    }
                    if (o.status === 'delivered') {
                        var ps = String(o.payment_status || '').toLowerCase();
                        if (ps === 'paid' || ps === 'captured' || ps === 'completed') deliveredPaidVal += Number(o.amount || 0);
                        else deliveredCodVal += Number(o.amount || 0);
                    }
                });
                document.querySelectorAll('.dt-master-kpi-card').forEach(function (card) {
                    var tag = (card.querySelector('.dt-kpi-tag') || {}).textContent || '';
                    var numEl = card.querySelector('.dt-kpi-main-number');
                    var pillEl = card.querySelector('.dt-kpi-trend-pill');
                    var footSpan = card.querySelector('.dt-kpi-footer span:first-child');
                    if (!numEl) return;
                    if (tag.indexOf('TOTAL') !== -1) {
                        numEl.textContent = counts.all.toLocaleString('en-IN');
                        if (pillEl) pillEl.textContent = counts.all > 0 ? 'Live D1' : 'Empty';
                        if (footSpan) footSpan.textContent = 'Active Wholesale + Retail Orders';
                    } else if (tag.indexOf('PENDING') !== -1) {
                        numEl.textContent = pendingTotal.toLocaleString('en-IN');
                        if (pillEl) pillEl.textContent = pendingTotal.toLocaleString('en-IN') + ' Action Req.';
                        if (footSpan) footSpan.textContent = inPrepTotal + ' In Prep • ' + counts.packed + ' Ready';
                    } else if (tag.indexOf('TRANSIT') !== -1) {
                        numEl.textContent = transitTotal.toLocaleString('en-IN');
                        if (pillEl) pillEl.textContent = outToday + ' Out Today';
                        if (footSpan) footSpan.textContent = transitTotal + ' In Transit';
                    } else if (tag.indexOf('DELIVERED') !== -1) {
                        numEl.textContent = counts.delivered.toLocaleString('en-IN');
                        if (footSpan) {
                            var settledStrong = footSpan.querySelector('strong');
                            var delLbl =
                                deliveredPaidVal > 0 && deliveredCodVal > 0
                                    ? '₹' + inr(deliveredPaidVal) + ' Paid • ₹' + inr(deliveredCodVal) + ' COD'
                                    : deliveredCodVal > 0
                                      ? '₹' + inr(deliveredCodVal) + ' COD Pending'
                                      : '₹' + inr(deliveredPaidVal) + ' Settled';
                            if (settledStrong) settledStrong.textContent = delLbl;
                            else footSpan.textContent = delLbl;
                        }
                    }
                });

                // Sync sidebar Orders badge & All Orders + workflow sub-item badges live from D1
                var ordSbBadge = document.getElementById('admNavOrdersBadge');
                if (ordSbBadge) ordSbBadge.textContent = counts.all.toLocaleString('en-IN');
                var ordNavItem = document.getElementById('navItem-orders');
                if (ordNavItem) ordNavItem.setAttribute('data-title', 'Orders (' + counts.all + ')');
                var subBadgeMap = [
                    ['/admin/orders/index.php', counts.all],
                    ['/admin/orders/pending.php', counts.pending],
                    ['/admin/orders/confirmed.php', counts.confirmed],
                    ['/admin/orders/processing.php', counts.processing],
                    ['/admin/orders/packed.php', counts.packed],
                    ['/admin/orders/shipped.php', counts.shipped],
                    ['/admin/orders/out-for-delivery.php', counts.out_for_delivery],
                    ['/admin/orders/delivered.php', counts.delivered],
                ];
                subBadgeMap.forEach(function (pair) {
                    var link = document.querySelector('#admSubmenu-orders a[href="' + pair[0] + '"]');
                    if (!link) return;
                    var b = link.querySelector('.adm-nav-badge');
                    if (b) {
                        b.textContent = String(pair[1]);
                    } else if (pair[1] > 0) {
                        b = document.createElement('span');
                        b.className = 'adm-nav-badge';
                        b.textContent = String(pair[1]);
                        link.appendChild(b);
                    }
                });

                var shown =
                    filterKey === 'all'
                        ? allMapped
                        : allMapped.filter(function (o) {
                              return o.status === filterKey;
                          });

                var hdrCnt = document.querySelector('.dt-title-counter-badge strong');
                if (hdrCnt) hdrCnt.textContent = shown.length.toLocaleString('en-IN');

                var countDisp = document.getElementById('ordersCountDisplay');
                if (countDisp) {
                    countDisp.textContent =
                        shown.length > 0
                            ? 'Showing 1–' + shown.length + ' of ' + shown.length + ' Orders'
                            : 'Showing 0 Orders';
                }

                if (shown.length === 0) {
                    tbody.innerHTML =
                        '<tr><td colspan="11" style="text-align:center; padding:32px; color:#64748B;">No orders found in this queue.</td></tr>';
                    return;
                }

                tbody.innerHTML = shown
                    .map(function (o) {
                        var idAttr = esc(o.id);
                        var idJs = escJs(o.id);
                        return (
                            '<tr class="dt-order-row" data-id="' +
                            idAttr +
                            '" data-customer="' +
                            esc(o.customer) +
                            '" data-phone="' +
                            esc(o.phone) +
                            '" data-status="' +
                            esc(o.status) +
                            '" data-payment="' +
                            esc(o.payment_status) +
                            '">' +
                            '  <td class="col-check" style="text-align:center;"><input type="checkbox" class="dt-checkbox dt-order-check" onchange="window.DT_BULK_ACTIONS && window.DT_BULK_ACTIONS.onRowCheckChange(this)"></td>' +
                            '  <td class="col-id"><div style="display:flex; align-items:center; gap:4px;"><button type="button" class="dt-expand-btn" onclick="window.DT_ORDER_VIEW && window.DT_ORDER_VIEW.toggleRowDetails(\'' +
                            idJs +
                            '\', this)" style="background:none; border:none; padding:0; cursor:pointer; color:#64748B; display:flex; align-items:center;"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></button><a href="/admin/orders/view.php?id=' +
                            encodeURIComponent(o.id) +
                            '" class="dt-order-id-link">' +
                            idAttr +
                            '</a></div></td>' +
                            '  <td class="col-date" style="white-space:nowrap; font-size:11px; color:#64748B;">' +
                            esc((o.date || '').slice(0, 16)) +
                            '</td>' +
                            '  <td class="col-customer"><div class="dt-customer-cell"><span class="dt-customer-name">' +
                            esc(o.customer) +
                            '</span><span class="dt-customer-phone">' +
                            esc(o.phone) +
                            '</span></div></td>' +
                            '  <td class="col-items"><span class="dt-items-pill">' +
                            o.items_count +
                            '</span></td>' +
                            '  <td class="col-amount"><div class="dt-amount-cell">' +
                            RUPEE_SVG +
                            '<span>' +
                            inr(o.amount) +
                            '</span></div></td>' +
                            '  <td class="col-payment"><div style="display:flex; flex-direction:column; gap:1px;"><span class="dt-pay-badge ' +
                            esc(o.payment_status) +
                            '">' +
                            esc(o.payment_status.toUpperCase()) +
                            '</span><span style="font-size:9.5px; color:#64748B;">' +
                            esc(o.payment) +
                            '</span></div></td>' +
                            '  <td class="col-shipping"><div style="display:flex; flex-direction:column; gap:1px;"><span style="font-weight:700; font-size:10.5px; color:#334155;">' +
                            esc(o.shipping) +
                            '</span><span style="font-size:9.5px; color:#64748B; font-family:monospace;">' +
                            esc(o.tracking) +
                            '</span></div></td>' +
                            '  <td class="col-status"><span id="statusBadge_' +
                            idAttr +
                            '" class="dt-status-badge ' +
                            esc(o.status) +
                            '"><span class="dt-status-dot"></span><span>' +
                            esc(
                                o.status
                                    .replace(/_/g, ' ')
                                    .replace(/\b\w/g, function (ch) {
                                        return ch.toUpperCase();
                                    })
                            ) +
                            '</span></span></td>' +
                            '  <td class="col-source"><span class="dt-kpi-badge up" style="font-size:9px; font-weight:800; letter-spacing:0.04em; text-transform:uppercase; padding:2px 6px; border-radius:99px; ' +
                            (String(o.source || '').toLowerCase() === 'wholesale'
                                ? 'background:#FAF5E8; border:1px solid #C5A859; color:#6F5218;'
                                : String(o.source || '').toLowerCase() === 'reseller'
                                  ? 'background:#EFF6FF; border:1px solid #93C5FD; color:#1D4ED8;'
                                  : 'background:#F8FAFC; border:1px solid #E2E8F0; color:#475569;') +
                            '">' +
                            esc(o.source) +
                            '</span></td>' +
                            '  <td class="col-actions" style="text-align:right;"><div class="dt-row-actions" style="justify-content:flex-end; gap:3px;">' +
                            '    <button type="button" class="dt-action-btn view" onclick="window.DT_ORDER_VIEW && window.DT_ORDER_VIEW.openDrawer(\'' +
                            idJs +
                            '\')" title="Quick View"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg></button>' +
                            '    <button type="button" class="dt-action-btn edit" onclick="window.DT_ORDER_STATUS && window.DT_ORDER_STATUS.openStatusModal(\'' +
                            idJs +
                            "', '" +
                            escJs(o.status) +
                            '\')" title="Update Status"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>' +
                            '    <button type="button" class="dt-action-btn invoice" onclick="window.DT_ORDER_VIEW && window.DT_ORDER_VIEW.openInvoiceModal(\'' +
                            idJs +
                            '\')" title="Invoice"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg></button>' +
                            '    <button type="button" class="dt-action-btn danger" onclick="window.DT_ORDER_STATUS && window.DT_ORDER_STATUS.openDeleteModal(\'' +
                            idJs +
                            '\')" title="Delete Order"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>' +
                            '  </div></td>' +
                            '</tr>' +
                            '<tr id="detailsRow_' +
                            idAttr +
                            '" class="dt-details-row" style="display:none; background:#FAF8F4;"><td colspan="11" style="padding:10px 14px;">' +
                            '  <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; background:#fff; border:1px solid #E2DFD7; border-radius:6px; padding:10px 12px;">' +
                            '    <div><strong>' +
                            esc(o.items_summary) +
                            '</strong> • ' +
                            RUPEE_SVG +
                            inr(o.amount) +
                            '</div>' +
                            '    <div style="display:flex; gap:8px;"><a href="/admin/orders/view.php?id=' +
                            encodeURIComponent(o.id) +
                            '" class="dt-btn dt-btn-pale" style="height:26px; font-size:10px; padding:0 8px;">Full Details</a><a href="/admin/orders/invoice.php?id=' +
                            encodeURIComponent(o.id) +
                            '" class="dt-btn dt-btn-emerald" style="height:26px; font-size:10px; padding:0 8px;">Tax Invoice</a></div>' +
                            '  </div></td></tr>'
                        );
                    })
                    .join('');
            })
            .catch(function () {});
    }

    function hydrateOrderDetailAndDocs() {
        var isView = path.indexOf('/admin/orders/view') === 0;
        var isInvoice = path.indexOf('/admin/orders/invoice') === 0;
        var isPack = path.indexOf('/admin/orders/packing-slip') === 0;
        var isLabel = path.indexOf('/admin/orders/shipping-label') === 0;
        if (!isView && !isInvoice && !isPack && !isLabel) return;

        var idKey = qParam('id') || qParam('order_id') || '';
        if (!idKey && window.DT_DASH && Array.isArray(window.DT_DASH.orders) && window.DT_DASH.orders[0]) {
            idKey = window.DT_DASH.orders[0].id;
        }
        if (!idKey) return;

        apiJson('/api/orders.php?action=details&id=' + encodeURIComponent(idKey))
            .then(function (data) {
                if (!data || !data.success || !data.order) {
                    if (isView) {
                        var nf = document.getElementById('dtOrderViewNotFound');
                        var sh = document.getElementById('dtOrderViewShell');
                        var em = document.getElementById('dtOrderViewErrMsg');
                        if (sh) sh.style.display = 'none';
                        if (nf) nf.style.display = 'block';
                        if (em) em.textContent = (data && data.message) || 'Order "' + idKey + '" was not found or was cancelled/removed.';
                    }
                    return;
                }
                var o = data.order;
                var ordNum = o.order_number || 'DT-ORD-' + o.id;
                var st = String(o.fulfillment_status || 'processing').toLowerCase();
                var paySt = String(o.payment_status || 'pending').toLowerCase();
                var custName = o.customer_name || 'Direct Customer';
                var phone = o.customer_phone || '+91 70463 63528';
                var cleanPhone = phone.replace(/[^0-9]/g, '');
                var addrLine =
                    o.shipping_address ||
                    [o.city, o.state, o.pincode].filter(Boolean).join(', ') ||
                    'Surat Central Depot';
                var items = Array.isArray(o.items) ? o.items : [];
                var qtySum =
                    items.reduce(function (s, it) {
                        return s + Number(it.quantity || 1);
                    }, 0) || 1;

                if (isView) {
                    var h1 = document.querySelector('.dt-orders-title span');
                    if (h1) h1.textContent = 'Order #' + ordNum;
                    var badge = document.querySelector('.dt-orders-title .dt-status-badge') || document.getElementById('viewPageStatusBadge');
                    if (badge) {
                        badge.className = 'dt-status-badge ' + esc(st);
                        badge.setAttribute('data-order-id', ordNum);
                        badge.innerHTML =
                            '<span class="dt-status-dot"></span><span>' +
                            esc(st.replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); })) +
                            '</span>';
                    }
                    var stepper = document.getElementById('dtOrderViewStepper');
                    if (stepper) {
                        var orderSteps = ['pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivered'];
                        var curStep = st === 'unfulfilled' ? 'pending' : st === 'dispatched' || st === 'out_for_delivery' ? 'shipped' : st;
                        var curIdx = orderSteps.indexOf(curStep);
                        stepper.querySelectorAll('.dt-ov-step').forEach(function (stepEl, idx) {
                            stepEl.classList.remove('is-done', 'is-active');
                            if (curIdx >= 0 && idx < curIdx) stepEl.classList.add('is-done');
                            else if (idx === curIdx) stepEl.classList.add('is-active');
                        });
                    }
                    var sub = document.querySelector('.dt-orders-subtitle');
                    if (sub)
                        sub.textContent =
                            'Placed ' +
                            (o.created_at || '') +
                            ' • ' +
                            qtySum +
                            ' pcs • ' +
                            String(o.channel || 'retail').toUpperCase();

                    // Links in header & cards
                    document.querySelectorAll('a[href*="/admin/orders/invoice.php"]').forEach(function (a) {
                        a.href = '/admin/orders/invoice.php?id=' + encodeURIComponent(ordNum);
                    });
                    document.querySelectorAll('a[href*="/admin/orders/packing-slip.php"]').forEach(function (a) {
                        a.href = '/admin/orders/packing-slip.php?id=' + encodeURIComponent(ordNum);
                    });
                    document.querySelectorAll('a[href*="/admin/orders/shipping-label.php"]').forEach(function (a) {
                        a.href = '/admin/orders/shipping-label.php?id=' + encodeURIComponent(ordNum);
                    });
                    document.querySelectorAll('[onclick*="openStatusModal"]').forEach(function (btn) {
                        btn.setAttribute(
                            'onclick',
                            "window.DT_ORDER_STATUS.openStatusModal('" + escJs(ordNum) + "', '" + escJs(st) + "')"
                        );
                    });
                    document.querySelectorAll('[onclick*="openAddressEditModal"]').forEach(function (btn) {
                        btn.setAttribute(
                            'onclick',
                            "window.DT_ORDER_VIEW.openAddressEditModal('" + escJs(ordNum) + "')"
                        );
                    });

                    // Items table
                    var itemTbody = document.querySelector('.dt-item-table tbody');
                    if (itemTbody) {
                        itemTbody.innerHTML = items
                            .map(function (it) {
                                return (
                                    '<tr>' +
                                    '<td><div class="dt-item-prod-cell">' +
                                    '<img src="' +
                                    esc(it.primary_image || it.image || '/assets/images/product1.png') +
                                    '" onerror="this.src=\'/assets/images/product1.png\'" class="dt-item-img">' +
                                    '<div class="dt-item-meta">' +
                                    '<a href="/admin/products/view.php?id=' +
                                    Number(it.product_id || 1) +
                                    '" class="dt-item-name">' +
                                    esc(it.product_title) +
                                    '</a>' +
                                    '<span class="dt-item-sku">SKU: ' +
                                    esc(it.sku || 'DT-SR') +
                                    '</span>' +
                                    '</div></div></td>' +
                                    '<td><span class="dt-item-variant-pill">' +
                                    esc([it.variant_color, it.variant_size].filter(Boolean).join(' / ') || 'Standard') +
                                    '</span></td>' +
                                    '<td>' +
                                    RUPEE_SVG +
                                    inr(it.unit_price) +
                                    '</td>' +
                                    '<td><strong>' +
                                    Number(it.quantity || 1) +
                                    '</strong></td>' +
                                    '<td style="text-align:right; font-weight:800;">' +
                                    RUPEE_SVG +
                                    inr(it.total_price) +
                                    '</td>' +
                                    '</tr>'
                                );
                            })
                            .join('');
                    }

                    // Financial summary (full reconciled D1 breakdown)
                    var sumTable = document.querySelector('.dt-summary-table');
                    if (sumTable) {
                        var sSub = Number(o.subtotal || 0);
                        var sDisc = Number(o.discount || 0);
                        var sWal = Number(o.wallet_discount || 0);
                        var sShip = Number(o.shipping_fee || 0);
                        var sCod = Number(o.cod_fee || 0);
                        var sOther = Number(o.other_charges || 0);
                        var sGstRate = Number(o.gst_rate != null ? o.gst_rate : 5);
                        var sGstMode = String(o.gst_mode || 'inclusive').toLowerCase() === 'exclusive' ? 'exclusive' : 'inclusive';
                        var sNet = Math.max(0, sSub - sDisc - sWal);
                        var sTax = Number(o.gst_amount || 0);
                        var sTaxable = Number(o.taxable_amount || 0);
                        if (sTax <= 0 && sGstRate > 0 && sNet > 0) {
                            sTaxable = sGstMode === 'inclusive' ? Math.round((sNet / (1 + sGstRate / 100)) * 100) / 100 : sNet;
                            sTax = sGstMode === 'inclusive' ? Math.round((sNet - sTaxable) * 100) / 100 : Math.round(sNet * (sGstRate / 100) * 100) / 100;
                        } else if (sTaxable <= 0 && sNet > 0) {
                            sTaxable = sGstMode === 'inclusive' ? Math.round((sNet - sTax) * 100) / 100 : sNet;
                        }
                        var sStLower = String(o.state || o.shipping_state || '').toLowerCase();
                        var sIntra = !sStLower || sStLower.indexOf('gujarat') !== -1 || sStLower.indexOf('24') !== -1;
                        var sCgst = Number(o.cgst_amount || (sIntra ? Math.round((sTax / 2) * 100) / 100 : 0));
                        var sSgst = Number(o.sgst_amount || (sIntra ? Math.round((sTax - sCgst) * 100) / 100 : 0));
                        var sIgst = Number(o.igst_amount || (sIntra ? 0 : sTax));
                        var sumRows = [
                            '<tr><td>Items Subtotal</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sSub) + '</td></tr>',
                        ];
                        if (sDisc > 0) sumRows.push('<tr><td style="color:#15803D;">Coupon Discount</td><td class="dt-sum-val" style="color:#15803D;">-' + RUPEE_SVG + inr(sDisc) + '</td></tr>');
                        if (sWal > 0) sumRows.push('<tr><td style="color:#15803D;">Wallet / Coins</td><td class="dt-sum-val" style="color:#15803D;">-' + RUPEE_SVG + inr(sWal) + '</td></tr>');
                        if (sTax > 0) {
                            sumRows.push('<tr><td>Taxable Value</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sTaxable) + '</td></tr>');
                            if (sIntra) {
                                sumRows.push('<tr><td>CGST (' + (sGstRate / 2) + '%' + (sGstMode === 'inclusive' ? ' incl.' : '') + ')</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sCgst) + '</td></tr>');
                                sumRows.push('<tr><td>SGST (' + (sGstRate / 2) + '%' + (sGstMode === 'inclusive' ? ' incl.' : '') + ')</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sSgst) + '</td></tr>');
                            } else {
                                sumRows.push('<tr><td>IGST (' + sGstRate + '%' + (sGstMode === 'inclusive' ? ' incl.' : '') + ')</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sIgst) + '</td></tr>');
                            }
                        }
                        sumRows.push('<tr><td>Shipping</td><td class="dt-sum-val">' + (sShip > 0 ? RUPEE_SVG + inr(sShip) : 'FREE (Surat Factory)') + '</td></tr>');
                        if (sCod > 0) sumRows.push('<tr><td>COD Handling Fee</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sCod) + '</td></tr>');
                        if (sOther > 0) sumRows.push('<tr><td>Other Charges</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sOther) + '</td></tr>');
                        sumRows.push('<tr class="total"><td><strong>Grand Total</strong></td><td class="dt-sum-val"><strong>' + RUPEE_SVG + inr(o.total_amount) + '</strong></td></tr>');
                        sumTable.innerHTML = '<tbody>' + sumRows.join('') + '</tbody>';
                        var sumCard = sumTable.closest('.dt-detail-card');
                        var payPill = sumCard ? sumCard.querySelector('.dt-pay-badge') : null;
                        if (payPill) {
                            payPill.className = 'dt-pay-badge ' + esc(paySt);
                            payPill.textContent = paySt.toUpperCase();
                        }
                    }

                    // Addresses
                    var sRec = document.getElementById('shippingRecipientText');
                    if (sRec) sRec.textContent = custName;
                    var sPh = document.getElementById('shippingPhoneText');
                    if (sPh) sPh.textContent = 'TEL: ' + phone;
                    var sAddr = document.getElementById('shippingAddressDisplay');
                    if (sAddr) sAddr.textContent = addrLine;
                    var bFirm = document.getElementById('billingFirmText');
                    if (bFirm) bFirm.textContent = custName;
                    var bGst = document.getElementById('billingGstinText');
                    if (bGst)
                        bGst.innerHTML =
                            'GSTIN: <span style="color:#8A681F; font-weight:800; font-family:monospace;">' +
                            esc(o.customer_gstin || 'Unregistered') +
                            '</span>';
                    var bAddr = document.getElementById('billingAddressDisplay');
                    if (bAddr) bAddr.textContent = addrLine;

                    // Live Order Lifecycle Panels: Cancel Reason, Return & Exchange RMAs, Linked Support Tickets & Audit Trail
                    var lcMount = document.getElementById('dtAdminOrderLifecyclePanels');
                    if (!lcMount) {
                        var mainHost =
                            document.querySelector('.dt-order-view-main') ||
                            (document.querySelector('.dt-item-table') &&
                                document.querySelector('.dt-item-table').closest('.dt-detail-card') &&
                                document.querySelector('.dt-item-table').closest('.dt-detail-card').parentElement);
                        if (mainHost) {
                            lcMount = document.createElement('div');
                            lcMount.id = 'dtAdminOrderLifecyclePanels';
                            lcMount.style.cssText = 'display:flex;flex-direction:column;gap:14px;margin-top:14px;';
                            mainHost.appendChild(lcMount);
                        }
                    }
                    if (lcMount) {
                        var lcHtml = [];
                        if (st === 'cancelled' && o.cancelled_reason) {
                            lcHtml.push(
                                '<div style="padding:12px 14px;border-radius:12px;background:#FEF2F2;border:1.5px solid #FCA5A5;color:#991B1B;">' +
                                    '<div style="font-weight:800;font-size:12px;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:3px;">Order Cancelled</div>' +
                                    '<div style="font-size:13px;"><strong>Reason:</strong> ' +
                                    esc(o.cancelled_reason) +
                                    (o.cancelled_at ? ' &bull; <span style="opacity:0.8;">' + esc(String(o.cancelled_at).slice(0, 16)) + '</span>' : '') +
                                    '</div></div>'
                            );
                        }
                        var oReturns = Array.isArray(o.returns) ? o.returns : [];
                        if (oReturns.length > 0) {
                            lcHtml.push(
                                '<div style="padding:14px;border-radius:12px;background:#ECFDF5;border:1.5px solid #6EE7B7;">' +
                                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">' +
                                    '<strong style="font-size:13px;color:#065F46;">Return &amp; Exchange Requests (' +
                                    oReturns.length +
                                    ')</strong>' +
                                    '<a href="/admin/orders/returns.php" style="font-size:12px;font-weight:800;color:#047857;text-decoration:none;">Manage RMAs &rarr;</a></div>' +
                                    oReturns
                                        .map(function (r) {
                                            return (
                                                '<div style="background:#FFFFFF;border:1px solid #A7F3D0;border-radius:8px;padding:8px 10px;margin-top:6px;font-size:12.5px;">' +
                                                '<strong>RMA-' +
                                                (1000 + Number(r.id || 0)) +
                                                '</strong> &bull; <span style="text-transform:uppercase;font-weight:800;color:#065F46;">' +
                                                esc(r.status || 'requested') +
                                                '</span><div style="color:#334155;margin-top:2px;">' +
                                                esc(r.reason || '') +
                                                '</div></div>'
                                            );
                                        })
                                        .join('') +
                                    '</div>'
                            );
                        }
                        var oTickets = Array.isArray(o.support_tickets) ? o.support_tickets : [];
                        if (oTickets.length > 0) {
                            lcHtml.push(
                                '<div style="padding:14px;border-radius:12px;background:#EFF6FF;border:1.5px solid #93C5FD;">' +
                                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">' +
                                    '<strong style="font-size:13px;color:#1E40AF;">Linked Support Tickets (' +
                                    oTickets.length +
                                    ')</strong>' +
                                    '<a href="/admin/customers/support.php" style="font-size:12px;font-weight:800;color:#1D4ED8;text-decoration:none;">Open Support Desk &rarr;</a></div>' +
                                    oTickets
                                        .map(function (t) {
                                            return (
                                                '<div style="background:#FFFFFF;border:1px solid #BFDBFE;border-radius:8px;padding:8px 10px;margin-top:6px;font-size:12.5px;">' +
                                                '<strong>#' +
                                                esc(t.ticket_code || 'TCK-' + t.id) +
                                                '</strong> &bull; ' +
                                                esc(t.category || 'Query') +
                                                ' &bull; <span style="font-weight:800;color:#1E40AF;">' +
                                                esc(t.status || 'In Progress') +
                                                '</span> (' +
                                                Number(t.message_count || 1) +
                                                ' msgs)<div style="color:#334155;margin-top:2px;">' +
                                                esc(t.message || '') +
                                                '</div>' +
                                                (t.admin_reply
                                                    ? '<div style="margin-top:3px;color:#166534;font-size:11.5px;">Reply: ' +
                                                      esc(t.admin_reply) +
                                                      '</div>'
                                                    : '') +
                                                '</div>'
                                            );
                                        })
                                        .join('') +
                                    '</div>'
                            );
                        }
                        var oAudit = Array.isArray(o.audit_logs) ? o.audit_logs : [];
                        if (oAudit.length > 0) {
                            lcHtml.push(
                                '<div style="padding:14px;border-radius:12px;background:#FFFDF8;border:1px solid #E8DCC0;">' +
                                    '<strong style="font-size:13px;color:#7C5C19;display:block;margin-bottom:8px;">Shipping &amp; Status Audit Timeline</strong>' +
                                    oAudit
                                        .slice(0, 8)
                                        .map(function (ev) {
                                            return (
                                                '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px dashed #EAE5D9;font-size:12px;">' +
                                                '<div><strong style="text-transform:uppercase;color:#1F2937;">' +
                                                esc(String(ev.event_type || '').replace(/_/g, ' ')) +
                                                '</strong> &mdash; ' +
                                                esc(ev.details || ev.carrier || '') +
                                                '</div>' +
                                                '<span style="color:#64748B;white-space:nowrap;">' +
                                                esc(String(ev.created_at || '').slice(0, 16)) +
                                                '</span></div>'
                                            );
                                        })
                                        .join('') +
                                    '</div>'
                            );
                        }
                        lcMount.innerHTML = lcHtml.join('');
                    }

                    // Sidebar customer/shipping/payment cards
                    document.querySelectorAll('.dt-detail-card').forEach(function (card) {
                        var title = (card.querySelector('.dt-detail-card-title') || {}).textContent || '';
                        if (title.indexOf('Customer') !== -1) {
                            var badgeUp = card.querySelector('.dt-kpi-badge');
                            if (badgeUp) badgeUp.textContent = String(o.customer_type || 'Retail').toUpperCase();
                            var body = card.querySelector('.dt-detail-card-body');
                            if (body) {
                                var waHref =
                                    'https://wa.me/' + (cleanPhone.length === 10 ? '91' + cleanPhone : cleanPhone);
                                body.innerHTML =
                                    '<div style="font-weight:800; color:#181512; font-size:13.5px;">' +
                                    esc(custName) +
                                    '</div>' +
                                    '<div style="font-size:12px; color:#475569; font-weight:600;">' +
                                    esc(phone) +
                                    '</div>' +
                                    (o.customer_email
                                        ? '<div style="font-size:11.5px; color:#64748B;">' +
                                          esc(o.customer_email) +
                                          '</div>'
                                        : '') +
                                    '<div style="font-size:11px; color:#8A681F; font-weight:700;">' +
                                    Number(o.customer_orders_count || 1) +
                                    ' Order(s) in History</div>' +
                                    '<div style="display:flex; gap:8px; margin-top:4px;">' +
                                    '  <a href="' +
                                    esc(waHref) +
                                    '" target="_blank" class="dt-btn dt-btn-emerald" style="flex:1; height:30px; font-size:11px; justify-content:center;">WhatsApp</a>' +
                                    '  <a href="/admin/orders/ledger.php?id=' +
                                    encodeURIComponent(ordNum) +
                                    '" class="dt-btn dt-btn-pale" style="flex:1; height:30px; font-size:11px; justify-content:center;">Ledger</a>' +
                                    '</div>';
                            }
                        } else if (title.indexOf('Shipping') !== -1 || title.indexOf('Logistics') !== -1) {
                            var cBadge = card.querySelector('.dt-kpi-badge');
                            if (cBadge) cBadge.textContent = o.courier_name || 'Delhivery Express';
                            var bodyS = card.querySelector('.dt-detail-card-body');
                            if (bodyS) {
                                var awb = o.tracking_number || 'Pending Dispatch';
                                bodyS.innerHTML =
                                    '<div><strong>Courier:</strong> ' +
                                    esc(o.courier_name || 'Delhivery Express') +
                                    '</div>' +
                                    '<div style="display:flex; align-items:center; justify-content:space-between;"><span><strong>AWB:</strong> <code style="font-weight:800; color:#1D4ED8;">' +
                                    esc(awb) +
                                    '</code></span>' +
                                    '<button type="button" class="dt-copy-btn" style="position:static;" onclick="window.DT_ORDERS && window.DT_ORDERS.copyText(\'' +
                                    escJs(awb) +
                                    "','Tracking ID')\">Copy</button></div>" +
                                    '<div style="display:flex; gap:8px; margin-top:4px;">' +
                                    '<a href="/admin/orders/shipping-label.php?id=' +
                                    encodeURIComponent(ordNum) +
                                    '" class="dt-btn dt-btn-pale" style="flex:1; height:28px; font-size:11px; justify-content:center;">Label</a>' +
                                    '<a href="/admin/orders/packing-slip.php?id=' +
                                    encodeURIComponent(ordNum) +
                                    '" class="dt-btn dt-btn-pale" style="flex:1; height:28px; font-size:11px; justify-content:center;">Packing Slip</a>' +
                                    '</div>';
                            }
                        } else if (title.indexOf('Payment') !== -1) {
                            var pBadge = card.querySelector('.dt-pay-badge');
                            if (pBadge) {
                                pBadge.className = 'dt-pay-badge ' + esc(paySt);
                                pBadge.textContent = paySt.toUpperCase();
                            }
                            var bodyP = card.querySelector('.dt-detail-card-body');
                            if (bodyP) {
                                bodyP.innerHTML =
                                    '<div><strong>Method:</strong> ' +
                                    esc(String(o.payment_method || 'UPI').toUpperCase()) +
                                    '</div>' +
                                    '<div><strong>UTR / Ref:</strong> <code style="color:#8A681F;">' +
                                    esc(o.utr_reference || '—') +
                                    '</code></div>' +
                                    '<div><strong>Total:</strong> <strong>' +
                                    RUPEE_SVG +
                                    inr(o.total_amount) +
                                    '</strong></div>';
                            }
                        }
                    });

                    // Internal Admin Notes
                    var noteList = document.getElementById('adminNotesList');
                    var noteCnt = document.getElementById('adminNotesCountBadge');
                    if (noteList && Array.isArray(o.notes_arr)) {
                        if (o.notes_arr.length === 0) {
                            noteList.innerHTML =
                                '<div style="padding:14px; text-align:center; color:#64748B; font-size:12px;">No dispatch notes saved on this order yet.</div>';
                            if (noteCnt) noteCnt.textContent = '0 Notes';
                        } else {
                            noteList.innerHTML = o.notes_arr
                                .map(function (n, idx) {
                                    var text = typeof n === 'string' ? n : (n && (n.text || n.note)) || '';
                                    var tag = typeof n === 'object' && n && n.tag ? n.tag : 'Admin Note';
                                    var author = typeof n === 'object' && n && n.author ? n.author : 'DT Admin';
                                    return (
                                        '<div class="dt-smart-note-card" id="note_d1_' +
                                        idx +
                                        '" style="background:#FAF8F4; border:1px solid #E2DFD7; border-left:3.5px solid #8A681F; border-radius:8px; padding:10px 12px;">' +
                                        '  <div style="display:flex; justify-content:space-between; margin-bottom:4px;"><strong style="font-size:12px;">' +
                                        esc(author) +
                                        '</strong><span style="font-size:10px; font-weight:800; color:#8A681F;">' +
                                        esc(tag) +
                                        '</span></div>' +
                                        '  <div class="dt-note-body-text" style="color:#334155; font-size:12px;">' +
                                        esc(text) +
                                        '</div>' +
                                        '</div>'
                                    );
                                })
                                .join('');
                            if (noteCnt)
                                noteCnt.textContent =
                                    o.notes_arr.length + ' Note' + (o.notes_arr.length === 1 ? '' : 's');
                        }
                    }
                    return;
                }

                // Invoice / Packing Slip / Shipping Label shared hydrators
                document.querySelectorAll('a[href*="/admin/orders/view.php"]').forEach(function (a) {
                    a.href = '/admin/orders/view.php?id=' + encodeURIComponent(ordNum);
                });

                if (isInvoice) {
                    var docWrap = document.querySelector('.dt-doc-container');
                    var ensureUniInv = function (cb) {
                        if (window.DT_PDF && typeof window.DT_PDF.buildInvoiceHtml === 'function') {
                            cb(window.DT_PDF);
                            return;
                        }
                        var existing = document.getElementById('dtUniPdfScript');
                        if (existing) {
                            existing.addEventListener('load', function () {
                                if (window.DT_PDF) cb(window.DT_PDF);
                            });
                            return;
                        }
                        var sc = document.createElement('script');
                        sc.id = 'dtUniPdfScript';
                        sc.src = '/assets/js/dt-pdf-invoice.js?v=uni3';
                        sc.onload = function () {
                            if (window.DT_PDF) cb(window.DT_PDF);
                        };
                        document.head.appendChild(sc);
                    };
                    if (docWrap) {
                        ensureUniInv(function (pdfApi) {
                            var buyerObj = {
                                name: custName,
                                company_name: o.billing_firm || o.company_name || o.business_name || '',
                                phone: phone,
                                email: o.customer_email || '',
                                gstin: o.billing_gstin || o.customer_gstin || '',
                                address: o.shipping_address || o.billing_address || '',
                                city: o.city || o.shipping_city || '',
                                state: o.state || o.shipping_state || '',
                                pincode: o.pincode || o.shipping_pincode || '',
                            };
                            pdfApi.currentOrder = o;
                            pdfApi.currentBuyer = buyerObj;
                            var renderAdminInv = function (seller) {
                                docWrap.style.padding = '0';
                                docWrap.style.border = 'none';
                                docWrap.style.background = 'transparent';
                                docWrap.innerHTML = pdfApi.buildInvoiceHtml(pdfApi.normalizeOrder(o, buyerObj), seller);
                            };
                            renderAdminInv(pdfApi.getSeller());
                            pdfApi.ensureSellerLoaded(renderAdminInv);

                            var actBar = document.querySelector('.dt-doc-actions-bar > div');
                            if (actBar) {
                                actBar.innerHTML =
                                    '<button type="button" id="dtAdminInvWaBtn" class="dt-btn" style="background:#15803D;color:#fff;border:none;border-radius:999px;font-weight:800;padding:7px 14px;cursor:pointer;">WhatsApp</button>' +
                                    '<button type="button" id="dtAdminInvPdfBtn" class="dt-btn dt-btn-gold" style="border-radius:999px;font-weight:800;padding:7px 14px;cursor:pointer;">Download PDF</button>' +
                                    '<button type="button" id="dtAdminInvPrintBtn" class="dt-btn dt-btn-pale" style="border-radius:999px;font-weight:800;padding:7px 14px;cursor:pointer;">Print A4</button>';
                                actBar.querySelector('#dtAdminInvWaBtn').onclick = function () {
                                    pdfApi.shareInvoiceWhatsApp(o, buyerObj);
                                };
                                actBar.querySelector('#dtAdminInvPdfBtn').onclick = function () {
                                    pdfApi.downloadTaxInvoicePdf(o, buyerObj);
                                };
                                actBar.querySelector('#dtAdminInvPrintBtn').onclick = function () {
                                    pdfApi.printInvoice(o, buyerObj);
                                };
                            }
                        });
                    }
                    return;
                }

                if (isPack) {
                    var meta = document.querySelector('.dt-doc-meta-box');
                    if (meta) {
                        var strongs = meta.querySelectorAll('strong');
                        if (strongs[0]) strongs[0].textContent = ordNum;
                        if (strongs[1])
                            strongs[1].textContent = isInvoice ? 'INV-' + ordNum : 'CTN-' + ordNum.slice(-5);
                        if (strongs[2]) strongs[2].textContent = String(o.created_at || '').slice(0, 10) || 'Today';
                    }
                    var addrs = document.querySelectorAll('.dt-doc-address-card');
                    if (addrs[0]) {
                        addrs[0].innerHTML =
                            '<div class="dt-doc-address-title" style="font-size:10px; font-weight:800; text-transform:uppercase; color:#8A681F; margin-bottom:4px;">Billed To (Customer):</div>' +
                            '<strong style="font-size:14px; color:#181512; display:block;">' +
                            esc(custName) +
                            '</strong>' +
                            '<div style="font-size:12px; color:#475569; margin-top:2px;">' +
                            esc(addrLine) +
                            '</div>' +
                            '<div style="font-size:11.5px; color:#181512; margin-top:4px;">Tel: ' +
                            esc(phone) +
                            (o.customer_gstin ? ' • GSTIN: ' + esc(o.customer_gstin) : '') +
                            '</div>';
                    }
                    if (addrs[1]) {
                        addrs[1].innerHTML =
                            '<div class="dt-doc-address-title" style="font-size:10px; font-weight:800; text-transform:uppercase; color:#8A681F; margin-bottom:4px;">Shipped Destination (Godown):</div>' +
                            '<strong style="font-size:14px; color:#181512; display:block;">' +
                            esc(custName) +
                            '</strong>' +
                            '<span style="color:#475569; font-size:12px; display:block; margin-top:2px;">' +
                            esc(addrLine) +
                            '</span>' +
                            '<div style="font-size:11.5px; color:#181512; margin-top:4px; font-weight:700;">Contact: ' +
                            esc(phone) +
                            '</div>';
                    }
                    var docTbody = document.querySelector('.dt-doc-table tbody');
                    if (docTbody) {
                        docTbody.innerHTML = items
                            .map(function (it, idx) {
                                if (isPack) {
                                    return (
                                        '<tr style="border-bottom:1px solid #E2E8F0;"><td style="padding:10px;">' +
                                        (idx + 1) +
                                        '</td><td style="padding:10px;"><strong>' +
                                        esc(it.product_title) +
                                        '</strong><br><small style="color:#8A681F;">SKU: ' +
                                        esc(it.sku || 'DT-SR') +
                                        '</small></td><td style="padding:10px;">Standard Handloom</td><td style="padding:10px; text-align:center;"><strong>' +
                                        Number(it.quantity || 1) +
                                        '</strong> pcs</td><td style="padding:10px; text-align:center;">PASS</td></tr>'
                                    );
                                }
                                return (
                                    '<tr style="border-bottom:1px solid #E2E8F0;"><td style="padding:9px 10px;">' +
                                    (idx + 1) +
                                    '</td><td style="padding:9px 10px;"><strong>' +
                                    esc(it.product_title) +
                                    '</strong><br><small style="color:#8A681F;">SKU: ' +
                                    esc(it.sku || 'DT-SR') +
                                    '</small></td><td style="padding:9px 10px; text-align:center;">5007</td><td style="padding:9px 10px; text-align:center;">' +
                                    Number(it.quantity || 1) +
                                    '</td><td style="padding:9px 10px; text-align:right;">' +
                                    RUPEE_SVG +
                                    inr(it.unit_price) +
                                    '</td><td style="padding:9px 10px; text-align:right; font-weight:800;">' +
                                    RUPEE_SVG +
                                    inr(it.total_price) +
                                    '</td></tr>'
                                );
                            })
                            .join('');
                    }
                    if (isInvoice) {
                        var totalsTable = document.querySelector('.dt-doc-totals');
                        if (totalsTable) {
                            var dSub = Number(o.subtotal || 0);
                            var dDisc = Number(o.discount || 0);
                            var dWal = Number(o.wallet_discount || 0);
                            var dShip = Number(o.shipping_fee || 0);
                            var dCod = Number(o.cod_fee || 0);
                            var dOther = Number(o.other_charges || 0);
                            var dGstRate = Number(o.gst_rate != null ? o.gst_rate : 5);
                            var dGstMode = String(o.gst_mode || 'inclusive').toLowerCase() === 'exclusive' ? 'exclusive' : 'inclusive';
                            var dNet = Math.max(0, dSub - dDisc - dWal);
                            var dTax = Number(o.gst_amount || 0);
                            var dTaxable = Number(o.taxable_amount || 0);
                            if (dTax <= 0 && dGstRate > 0 && dNet > 0) {
                                dTaxable = dGstMode === 'inclusive' ? Math.round((dNet / (1 + dGstRate / 100)) * 100) / 100 : dNet;
                                dTax = dGstMode === 'inclusive' ? Math.round((dNet - dTaxable) * 100) / 100 : Math.round(dNet * (dGstRate / 100) * 100) / 100;
                            } else if (dTaxable <= 0 && dNet > 0) {
                                dTaxable = dGstMode === 'inclusive' ? Math.round((dNet - dTax) * 100) / 100 : dNet;
                            }
                            var dStLower = String(o.state || o.shipping_state || '').toLowerCase();
                            var dIntra = !dStLower || dStLower.indexOf('gujarat') !== -1 || dStLower.indexOf('24') !== -1;
                            var dCgst = Number(o.cgst_amount || (dIntra ? Math.round((dTax / 2) * 100) / 100 : 0));
                            var dSgst = Number(o.sgst_amount || (dIntra ? Math.round((dTax - dCgst) * 100) / 100 : 0));
                            var dIgst = Number(o.igst_amount || (dIntra ? 0 : dTax));
                            var dHtml =
                                '<tr><td style="padding:5px 8px; color:#64748B;">Items Subtotal</td><td style="padding:5px 8px; text-align:right; font-weight:700;">' +
                                RUPEE_SVG + inr(dSub) + '</td></tr>';
                            if (dDisc > 0) dHtml += '<tr><td style="padding:5px 8px; color:#15803D;">Discount Applied</td><td style="padding:5px 8px; text-align:right; color:#15803D;">-' + RUPEE_SVG + inr(dDisc) + '</td></tr>';
                            if (dWal > 0) dHtml += '<tr><td style="padding:5px 8px; color:#15803D;">Wallet / Coins</td><td style="padding:5px 8px; text-align:right; color:#15803D;">-' + RUPEE_SVG + inr(dWal) + '</td></tr>';
                            if (dTax > 0) {
                                dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">Taxable Value</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(dTaxable) + '</td></tr>';
                                if (dIntra) {
                                    dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">CGST (' + (dGstRate / 2) + '%' + (dGstMode === 'inclusive' ? ' incl.' : '') + ')</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(dCgst) + '</td></tr>';
                                    dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">SGST (' + (dGstRate / 2) + '%' + (dGstMode === 'inclusive' ? ' incl.' : '') + ')</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(dSgst) + '</td></tr>';
                                } else {
                                    dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">IGST (' + dGstRate + '%' + (dGstMode === 'inclusive' ? ' incl.' : '') + ')</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(dIgst) + '</td></tr>';
                                }
                            }
                            dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">Shipping</td><td style="padding:5px 8px; text-align:right;">' + (dShip > 0 ? RUPEE_SVG + inr(dShip) : 'FREE') + '</td></tr>';
                            if (dCod > 0) dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">COD Fee</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(dCod) + '</td></tr>';
                            if (dOther > 0) dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">Other Charges</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(dOther) + '</td></tr>';
                            dHtml += '<tr class="total-row" style="background:#FAF5E8; border-top:2px solid #8A681F; border-bottom:2px solid #8A681F;"><td style="padding:8px; font-weight:800;">Grand Total</td><td style="padding:8px; text-align:right; font-weight:900; color:#8A681F;">' + RUPEE_SVG + inr(o.total_amount) + '</td></tr>';
                            totalsTable.innerHTML = dHtml;
                        }
                    }
                } else if (isLabel) {
                    var labelCard = document.querySelector('.dt-shipping-label-card');
                    if (labelCard) {
                        var hdrCarrier = labelCard.querySelector('div[style*="font-size:16px"]');
                        if (hdrCarrier)
                            hdrCarrier.textContent = String(
                                o.courier_name || 'SURAT CENTRAL DEPOT EXPRESS'
                            ).toUpperCase();
                        var awbLine = labelCard.querySelector('div[style*="letter-spacing:5px"]');
                        if (awbLine) awbLine.textContent = 'AWB: ' + (o.tracking_number || ordNum);
                        var consigneeName = labelCard.querySelector(
                            'div[style*="font-size:14px"][style*="font-weight:800"]'
                        );
                        if (consigneeName) consigneeName.textContent = custName;
                        var consigneeAddr = consigneeName ? consigneeName.nextElementSibling : null;
                        if (consigneeAddr) consigneeAddr.textContent = addrLine;
                    }
                }
            })
            .catch(function (err) {
                if (isView) {
                    var nf = document.getElementById('dtOrderViewNotFound');
                    var sh = document.getElementById('dtOrderViewShell');
                    var em = document.getElementById('dtOrderViewErrMsg');
                    if (sh) sh.style.display = 'none';
                    if (nf) nf.style.display = 'block';
                    if (em) em.textContent = 'Order "' + idKey + '" could not be loaded (' + ((err && err.message) || 'not found') + ').';
                }
            });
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
                .catch(function () {});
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
                .catch(function () {});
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
                })
                .catch(function () {});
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
            .catch(function () {});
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
                .catch(function () {});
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
            .catch(function () {});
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
                                    '<td><span class="dt-badge info">Live</span></td>' +
                                    '<td>' +
                                    esc(u.last_login || 'Recently') +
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
                .catch(function () {});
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
                            '" onerror="this.src=\'/assets/images/product1.png\';" style="width:100%; height:130px; object-fit:cover; border-bottom:1px solid #E5E1D7;">' +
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
                .catch(function () {});
        }
    }

    // =========================================================================
    // 12. EXTENDED MODULES HYDRATOR (Payments, Returns/Refunds, Reports,
    //     Pricing, Shipping, Customers Analytics/Segments, Marketing,
    //     Notifications/WhatsApp, Reviews, Catalogue, Users Audit/Sessions)
    // =========================================================================
    function hydrateExtendedModules() {
        var fmtNum = function (v) {
            return Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
        };
        var dtBadge = function (txt, tone) {
            var cls = tone || 'gray';
            return '<span class="adm-badge ' + cls + '">' + esc(txt) + '</span>';
        };
        var triggerCsvDownload = function (filename, headers, rows) {
            var escapeCsv = function (c) {
                var s = String(c == null ? '' : c);
                return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
            };
            var lines = [headers.map(escapeCsv).join(',')];
            rows.forEach(function (r) {
                lines.push(r.map(escapeCsv).join(','));
            });
            var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
        };

        // --- A. PAYMENTS MODULE ---
        if (path.indexOf('/admin/payments') === 0) {
            apiJson('/api/payments.php?action=transactions').then(function (data) {
                if (!data || !data.success) return;
                var txs = Array.isArray(data.transactions) ? data.transactions : [];
                var orders = Array.isArray(data.orders) ? data.orders : [];

                if (path === '/admin/payments/' || path === '/admin/payments/index.php' || path === '/admin/payments') {
                    var kpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    var captured = 0,
                        pendingAmt = 0,
                        refundedAmt = 0,
                        failedCnt = 0;
                    txs.forEach(function (t) {
                        var st = String(t.status || '').toLowerCase();
                        var amt = Number(t.amount || 0);
                        if (st === 'captured' || st === 'paid') captured += amt;
                        else if (st === 'pending' || st === 'awaiting_verification') pendingAmt += amt;
                        else if (st === 'refunded') refundedAmt += amt;
                        else if (st === 'failed') failedCnt++;
                    });
                    if (!txs.length && orders.length) {
                        orders.forEach(function (o) {
                            var ps = String(o.payment_status || '').toLowerCase();
                            var amt = Number(o.total_amount || 0);
                            if (ps === 'paid') captured += amt;
                            else if (ps === 'refunded') refundedAmt += amt;
                            else pendingAmt += amt;
                        });
                    }
                    if (kpis[0]) kpis[0].innerHTML = inr(captured);
                    if (kpis[1]) kpis[1].innerHTML = inr(pendingAmt);
                    if (kpis[2]) kpis[2].innerHTML = inr(refundedAmt);
                    if (kpis[3]) kpis[3].textContent = String(failedCnt);

                    var tbody = document.querySelector('#paymentsLedgerTable tbody, .adm-table tbody');
                    if (tbody) {
                        tbody.innerHTML = txs.length
                            ? txs
                                  .map(function (t) {
                                      var st = String(t.status || 'pending').toLowerCase();
                                      var tone =
                                          st === 'captured' || st === 'paid'
                                              ? 'success'
                                              : st === 'refunded'
                                                ? 'gold'
                                                : st === 'failed'
                                                  ? 'danger'
                                                  : 'amber';
                                      return (
                                          '<tr>' +
                                          '<td>#' +
                                          esc(t.id) +
                                          '</td>' +
                                          '<td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td>' +
                                          '<td>' +
                                          esc(t.customer_name || 'Customer') +
                                          (t.customer_phone
                                              ? '<div style="font-size:11px;color:#64748B;">' +
                                                esc(t.customer_phone) +
                                                '</div>'
                                              : '') +
                                          '</td>' +
                                          '<td>' +
                                          dtBadge(String(t.gateway || 'upi').toUpperCase(), 'gray') +
                                          '</td>' +
                                          '<td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td>' +
                                          '<td><code style="font-size:11px;">' +
                                          esc(t.utr_number || t.gateway_payment_id || t.gateway_order_id || '—') +
                                          '</code></td>' +
                                          '<td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td>' +
                                          '<td>' +
                                          dtBadge(st.toUpperCase(), tone) +
                                          '</td>' +
                                          '</tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">No payment transactions recorded yet in D1.</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/pending') === 0) {
                    var pendTxs = txs.filter(function (t) {
                        var st = String(t.status || '').toLowerCase();
                        return st === 'pending' || st === 'awaiting_verification';
                    });
                    var pBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (pBadge) pBadge.textContent = pendTxs.length + ' Pending';
                    var pBody = document.querySelector('.adm-table tbody');
                    if (pBody) {
                        pBody.innerHTML = pendTxs.length
                            ? pendTxs
                                  .map(function (t) {
                                      return (
                                          '<tr>' +
                                          '<td>#' +
                                          esc(t.id) +
                                          '</td>' +
                                          '<td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td>' +
                                          '<td>' +
                                          esc(t.customer_name || 'Buyer') +
                                          '</td>' +
                                          '<td>' +
                                          dtBadge(String(t.gateway || 'direct_upi').toUpperCase(), 'amber') +
                                          '</td>' +
                                          '<td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td>' +
                                          '<td><code>' +
                                          esc(t.utr_number || t.gateway_payment_id || 'Awaiting UTR') +
                                          '</code></td>' +
                                          '<td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td>' +
                                          '<td style="text-align:right;white-space:nowrap;">' +
                                          '<button type="button" class="dt-btn dt-btn-gold dt-btn-sm" data-approve-utr="' +
                                          esc(t.id) +
                                          '" data-order-num="' +
                                          esc(t.order_number || '') +
                                          '">Approve UTR</button> ' +
                                          '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-reject-utr="' +
                                          esc(t.id) +
                                          '" data-order-num="' +
                                          esc(t.order_number || '') +
                                          '">Reject</button>' +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#15803D;font-weight:700;">Zero pending UPI / UTR verifications! All settlements clear.</td></tr>';
                        pBody.querySelectorAll('[data-approve-utr]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                fetch('/api/payments.php', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        action: 'approve_utr',
                                        transaction_id: Number(btn.getAttribute('data-approve-utr')),
                                        order_number: btn.getAttribute('data-order-num'),
                                    }),
                                }).then(function () {
                                    window.location.reload();
                                });
                            });
                        });
                        pBody.querySelectorAll('[data-reject-utr]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                fetch('/api/payments.php', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        action: 'reject_utr',
                                        transaction_id: Number(btn.getAttribute('data-reject-utr')),
                                        order_number: btn.getAttribute('data-order-num'),
                                        reason: 'UTR mismatch rejected by admin',
                                    }),
                                }).then(function () {
                                    window.location.reload();
                                });
                            });
                        });
                    }
                } else if (path.indexOf('/admin/payments/successful') === 0) {
                    var cap = txs.filter(function (t) {
                        return ['captured', 'paid', 'success'].indexOf(String(t.status || '').toLowerCase()) !== -1;
                    });
                    var totCap = cap.reduce(function (s, t) {
                        return s + Number(t.amount || 0);
                    }, 0);
                    var sBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (sBadge) sBadge.innerHTML = inr(totCap) + ' Verified';
                    var sBody = document.querySelector('.adm-table tbody');
                    if (sBody) {
                        sBody.innerHTML = cap.length
                            ? cap
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.customer_name || 'Buyer') +
                                          '</td><td>' +
                                          esc(t.gateway || 'upi') +
                                          '</td><td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td><td><code>' +
                                          esc(t.utr_number || t.gateway_payment_id || '—') +
                                          '</code></td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td><td>' +
                                          dtBadge('CAPTURED', 'success') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">No settled payment transactions found yet.</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/refunds') === 0) {
                    var refs = txs.filter(function (t) {
                        return String(t.status || '').toLowerCase() === 'refunded';
                    });
                    var rBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (rBadge) rBadge.textContent = refs.length + ' Refunds';
                    var rBody = document.querySelector('.adm-table tbody');
                    if (rBody) {
                        rBody.innerHTML = refs.length
                            ? refs
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.customer_name || 'Customer') +
                                          '</td><td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td><td><code>' +
                                          esc(t.gateway_payment_id || t.utr_number || '—') +
                                          '</code></td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td><td>' +
                                          dtBadge('REFUNDED', 'gold') +
                                          '</td><td><a href="/admin/orders/" class="dt-btn dt-btn-pale dt-btn-sm" style="text-decoration:none;">View Order</a></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">Zero processed refunds or chargebacks recorded.</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/failed') === 0) {
                    var failed = txs.filter(function (t) {
                        return String(t.status || '').toLowerCase() === 'failed';
                    });
                    var risk = failed.reduce(function (s, t) {
                        return s + Number(t.amount || 0);
                    }, 0);
                    var fkpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    if (fkpis[0]) fkpis[0].innerHTML = inr(risk);
                    if (fkpis[1]) fkpis[1].textContent = String(failed.length);
                    if (fkpis[2])
                        fkpis[2].textContent = String(
                            failed.filter(function (t) {
                                return !!t.recovered_at;
                            }).length
                        );
                    var fBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (fBadge) fBadge.textContent = failed.length + ' Incidents';
                    var fBody = document.querySelector('.adm-table tbody');
                    if (fBody) {
                        fBody.innerHTML = failed.length
                            ? failed
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.customer_name || 'Customer') +
                                          '</td><td>' +
                                          esc(t.gateway || '—') +
                                          '</td><td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td><td>' +
                                          esc(t.failure_reason || 'Bank / Gateway Declined') +
                                          '</td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td><td>' +
                                          dtBadge('FAILED', 'danger') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#15803D;font-weight:700;">No failed payments recorded!</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/razorpay') === 0) {
                    var rzp = txs.filter(function (t) {
                        return String(t.gateway || '').toLowerCase() === 'razorpay';
                    });
                    var rzpBody = document.querySelector('.adm-table tbody');
                    if (rzpBody) {
                        rzpBody.innerHTML = rzp.length
                            ? rzp
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.customer_name || 'Buyer') +
                                          '</td><td>' +
                                          inr(t.amount || 0) +
                                          '</td><td>' +
                                          dtBadge(String(t.status || '').toUpperCase(), 'success') +
                                          '</td><td><code>' +
                                          esc(t.gateway_payment_id || '—') +
                                          '</code></td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td><td><a href="/admin/orders/" class="dt-btn dt-btn-pale dt-btn-sm">Order</a></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:24px;color:#64748B;">No Razorpay transactions yet.</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/reconciliation') === 0) {
                    var txByOrder = {};
                    txs.forEach(function (t) {
                        if (t.order_number) txByOrder[t.order_number] = t;
                    });
                    var matchedAmt = 0,
                        discAmt = 0,
                        unpaidCap = 0;
                    var reconRows = orders.map(function (o) {
                        var tx = txByOrder[o.order_number] || null;
                        var ordAmt = Number(o.total_amount || 0);
                        var gwAmt = tx ? Number(tx.amount || 0) : 0;
                        var ps = String(o.payment_status || 'pending').toLowerCase();
                        var diff = Math.abs(ordAmt - gwAmt);
                        var st = 'matched';
                        var notes = 'Balanced across Storefront D1 & Gateway';
                        if (!tx && ps === 'pending') {
                            st = 'unpaid_order';
                            notes = 'Pending payment capture';
                            discAmt += ordAmt;
                        } else if (tx && String(tx.status || '') === 'captured' && ps !== 'paid') {
                            st = 'discrepancy';
                            unpaidCap++;
                            discAmt += diff;
                            notes = 'Gateway captured but order unmarked';
                        } else if (tx && diff > 0.5) {
                            st = 'discrepancy';
                            discAmt += diff;
                            notes = 'Amount variance detected';
                        } else {
                            matchedAmt += ordAmt;
                        }
                        return (
                            '<tr><td><strong>' +
                            esc(o.order_number) +
                            '</strong></td><td><strong>' +
                            inr(ordAmt) +
                            '</strong></td><td>' +
                            dtBadge(ps.toUpperCase(), ps === 'paid' ? 'success' : 'amber') +
                            '</td><td>' +
                            dtBadge(
                                tx
                                    ? String(tx.gateway || 'upi').toUpperCase()
                                    : String(o.payment_method || 'COD').toUpperCase(),
                                'gray'
                            ) +
                            '</td><td>' +
                            inr(gwAmt) +
                            '</td><td><strong style="color:' +
                            (diff > 0.5 ? '#DC2626' : '#15803D') +
                            ';">' +
                            inr(diff) +
                            '</strong></td><td><code>' +
                            esc(tx ? tx.utr_number || tx.gateway_payment_id || '—' : '—') +
                            '</code></td><td>' +
                            dtBadge(
                                st.replace('_', ' ').toUpperCase(),
                                st === 'matched' ? 'success' : st === 'unpaid_order' ? 'danger' : 'amber'
                            ) +
                            '</td><td style="font-size:0.75rem;color:#64748B;">' +
                            esc(notes) +
                            '</td></tr>'
                        );
                    });
                    var rkpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    if (rkpis[0]) rkpis[0].textContent = String(orders.length);
                    if (rkpis[1]) rkpis[1].innerHTML = inr(matchedAmt);
                    if (rkpis[2]) rkpis[2].innerHTML = inr(discAmt);
                    if (rkpis[3]) rkpis[3].textContent = String(unpaidCap);
                    var rBodyEl = document.querySelector('#reconTable tbody');
                    if (rBodyEl)
                        rBodyEl.innerHTML = reconRows.length
                            ? reconRows.join('')
                            : '<tr><td colspan="9" style="text-align:center;padding:24px;color:#64748B;">No orders to reconcile.</td></tr>';
                } else if (
                    path.indexOf('/admin/payments/audit') === 0 ||
                    path.indexOf('/admin/payments/webhooks') === 0
                ) {
                    var aBody = document.querySelector('.adm-table tbody');
                    if (aBody) {
                        aBody.innerHTML = txs.length
                            ? txs
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.gateway || 'upi') +
                                          '</td><td>' +
                                          inr(t.amount || 0) +
                                          '</td><td>' +
                                          dtBadge(String(t.status || '').toUpperCase(), 'gold') +
                                          '</td><td><code>' +
                                          esc(t.gateway_payment_id || t.utr_number || '—') +
                                          '</code></td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="7" style="text-align:center;padding:24px;color:#64748B;">No webhook or payment events logged in D1 yet.</td></tr>';
                    }
                }
            });
        }

        // --- B. ORDERS: RETURNS & REFUNDS ---
        if (path.indexOf('/admin/orders/returns') === 0) {
            apiJson('/api/orders.php?action=returns_list').then(function (data) {
                if (!data || !data.success) return;
                var list = Array.isArray(data.returns) ? data.returns : [];
                var s = data.stats || {};
                var setText = function (id, txt) {
                    var el = document.getElementById(id);
                    if (el) el.textContent = txt;
                };
                setText('rmaTotalActiveBadge', String(s.total || list.length) + ' Records');
                setText('rmaTabAllCnt', String(s.total || list.length));
                setText('rmaTabReqCnt', String(s.requested || 0));
                setText('rmaTabAppCnt', String(s.approved || 0));
                setText('rmaTabRecCnt', String(s.received || 0));
                setText('rmaTabCompCnt', String(s.completed || 0));
                var amtEl = document.getElementById('rmaKpiTotalAmt');
                if (amtEl) amtEl.innerHTML = inr(s.total_amount || 0);
                setText('rmaKpiPendingCnt', String(s.requested || 0));
                setText('rmaKpiApprovedCnt', String(s.approved || 0));
                setText('rmaKpiCompletedCnt', String(s.completed || 0));
                var tbody = document.getElementById('rmaTableBody');
                if (tbody) {
                    tbody.innerHTML = list.length
                        ? list
                              .map(function (r) {
                                  var rmaCode = 'RMA-' + r.id;
                                  var st = String(r.status || 'requested').toLowerCase();
                                  return (
                                      '<tr id="row-' +
                                      esc(rmaCode) +
                                      '" data-rma="' +
                                      esc(rmaCode) +
                                      '" data-id="' +
                                      esc(r.id) +
                                      '" data-order="' +
                                      esc(r.order_number || '') +
                                      '" data-customer="' +
                                      esc(r.customer_name || 'Buyer') +
                                      '" data-phone="' +
                                      esc(r.customer_phone || '') +
                                      '" data-item="' +
                                      esc(r.reason || 'Return Request') +
                                      '" data-amount="' +
                                      esc(r.refund_amount || 0) +
                                      '" data-status="' +
                                      esc(st) +
                                      '">' +
                                      '<td><strong>' +
                                      esc(rmaCode) +
                                      '</strong></td>' +
                                      '<td>' +
                                      esc(r.order_number || '—') +
                                      '</td>' +
                                      '<td>' +
                                      esc(r.customer_name || 'Buyer') +
                                      '</td>' +
                                      '<td>' +
                                      esc(r.reason || 'Quality / Size Exchange') +
                                      '</td>' +
                                      '<td><strong>' +
                                      inr(r.refund_amount || 0) +
                                      '</strong></td>' +
                                      '<td>' +
                                      dtBadge(
                                          st.toUpperCase(),
                                          st === 'completed' || st === 'approved'
                                              ? 'success'
                                              : st === 'rejected'
                                                ? 'danger'
                                                : 'amber'
                                      ) +
                                      '</td>' +
                                      '<td style="text-align:right;"><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" onclick="window.dtInspectRma && window.dtInspectRma(\'' +
                                      escJs(rmaCode) +
                                      '\')">Inspect</button></td>' +
                                      '</tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="7" style="text-align:center;padding:32px;color:#64748B;">No customer return / RMA requests recorded yet. Live returns submitted from orders or storefront will appear here.</td></tr>';
                }
            });
        }

        if (path.indexOf('/admin/orders/refunds') === 0) {
            apiJson('/api/payments.php?action=transactions').then(function (data) {
                if (!data || !data.success) return;
                var txs = Array.isArray(data.transactions) ? data.transactions : [];
                var orders = Array.isArray(data.orders) ? data.orders : [];
                var rows = [];
                txs.forEach(function (t) {
                    if (String(t.status || '').toLowerCase() === 'refunded') {
                        rows.push({
                            id: 'REF-' + t.id,
                            tx_id: t.id,
                            order_number: t.order_number || '—',
                            customer: t.customer_name || 'Buyer',
                            phone: t.customer_phone || '',
                            amount: Number(t.amount || 0),
                            gateway: t.gateway || 'upi',
                            status: 'settled',
                            created_at: t.created_at || '',
                        });
                    }
                });
                orders.forEach(function (o) {
                    var ps = String(o.payment_status || '').toLowerCase();
                    var fs = String(o.fulfillment_status || '').toLowerCase();
                    if (
                        (ps === 'refunded' || fs === 'cancelled') &&
                        !rows.some(function (r) {
                            return r.order_number === o.order_number;
                        })
                    ) {
                        rows.push({
                            id: 'ORD-' + o.id,
                            tx_id: 0,
                            order_number: o.order_number || '—',
                            customer: o.customer_name || 'Buyer',
                            phone: o.customer_phone || '',
                            amount: Number(o.total_amount || 0),
                            gateway: o.payment_method || 'upi',
                            status: ps === 'refunded' ? 'settled' : 'pending',
                            created_at: o.created_at || '',
                        });
                    }
                });
                var kpis = document.querySelectorAll('.dt-master-kpi-card .dt-kpi-main-number');
                var pend = rows.filter(function (r) {
                    return r.status === 'pending';
                });
                var sett = rows.filter(function (r) {
                    return r.status === 'settled';
                });
                var totAmt = rows.reduce(function (s, r) {
                    return s + r.amount;
                }, 0);
                if (kpis[0]) kpis[0].innerHTML = inr(totAmt);
                if (kpis[1]) kpis[1].textContent = String(pend.length);
                if (kpis[2]) kpis[2].textContent = String(sett.length);
                if (kpis[3]) kpis[3].textContent = String(rows.length);
                var subSmalls = document.querySelectorAll('.dt-refund-subnav-pill small');
                if (subSmalls[0]) subSmalls[0].textContent = String(rows.length);
                if (subSmalls[1]) subSmalls[1].textContent = String(pend.length);
                if (subSmalls[2]) subSmalls[2].textContent = String(sett.length);

                var tbody = document.getElementById('refundTableBody');
                if (tbody) {
                    tbody.innerHTML = rows.length
                        ? rows
                              .map(function (r) {
                                  return (
                                      '<tr id="row-' +
                                      esc(r.id) +
                                      '" data-ref="' +
                                      esc(r.id) +
                                      '" data-order="' +
                                      esc(r.order_number) +
                                      '" data-customer="' +
                                      esc(r.customer) +
                                      '" data-phone="' +
                                      esc(r.phone) +
                                      '" data-amount="' +
                                      esc(r.amount) +
                                      '" data-gateway="' +
                                      esc(r.gateway) +
                                      '" data-status="' +
                                      esc(r.status) +
                                      '">' +
                                      '<td><strong>' +
                                      esc(r.id) +
                                      '</strong></td>' +
                                      '<td>' +
                                      esc(r.order_number) +
                                      '</td>' +
                                      '<td>' +
                                      esc(r.customer) +
                                      '</td>' +
                                      '<td><strong>' +
                                      inr(r.amount) +
                                      '</strong></td>' +
                                      '<td>' +
                                      esc(String(r.gateway).toUpperCase()) +
                                      '</td>' +
                                      '<td>' +
                                      dtBadge(r.status.toUpperCase(), r.status === 'settled' ? 'success' : 'amber') +
                                      '</td>' +
                                      '<td>' +
                                      esc(r.created_at.slice(0, 10)) +
                                      '</td>' +
                                      '<td style="text-align:right;"><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" onclick="window.openRefundModal && window.openRefundModal(\'' +
                                      escJs(r.id) +
                                      '\')">Process</button></td>' +
                                      '</tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="8" style="text-align:center;padding:32px;color:#64748B;">No refund requests or cancelled prepaid orders in D1.</td></tr>';
                }
            });
        }

        // --- C. REPORTS SUITE ---
        if (path.indexOf('/admin/reports') === 0) {
            var seg = path.replace(/\/$/, '').split('/').pop().replace('.php', '').replace('.html', '');
            var rType = seg === 'reports' || seg === 'index' || seg === '' ? 'sales' : seg;
            apiJson('/api/reports.php?action=data&type=' + encodeURIComponent(rType)).then(function (data) {
                if (!data || !data.success) return;
                var sum = data.summary || data.data || {};
                var setKpis = function (vals) {
                    var els = document.querySelectorAll(
                        '.dt-report-kpi-card .dt-report-kpi-val, .dt-gst-kpi-card .dt-gst-kpi-val'
                    );
                    vals.forEach(function (v, idx) {
                        if (els[idx] && v !== undefined) els[idx].innerHTML = v;
                    });
                };
                if (rType === 'gst') {
                    var hsn = Array.isArray(data.hsn_breakdown) ? data.hsn_breakdown : [];
                    var totTaxable = hsn.reduce(function (s, r) {
                        return s + Number(r.taxable_value || 0);
                    }, 0);
                    var totTax = hsn.reduce(function (s, r) {
                        return s + Number(r.gst_amount || 0);
                    }, 0);
                    var totGross = hsn.reduce(function (s, r) {
                        return s + Number(r.gross_value || Number(r.taxable_value || 0) + Number(r.gst_amount || 0));
                    }, 0);
                    setKpis([inr(totGross), inr(totTaxable), inr(totTax), String(hsn.length) + ' HSN Codes']);
                    var gBody = document.querySelector('table.adm-table tbody, table.dt-report-table tbody');
                    if (gBody) {
                        gBody.innerHTML = hsn.length
                            ? hsn
                                  .map(function (r) {
                                      var halfTax = Number(r.gst_amount || 0) / 2;
                                      var gross = Number(
                                          r.gross_value || Number(r.taxable_value || 0) + Number(r.gst_amount || 0)
                                      );
                                      return (
                                          '<tr><td><code>' +
                                          esc(r.hsn || r.hsn_code || '5007') +
                                          '</code></td><td>' +
                                          esc(r.category || r.category_name || 'Silk Sarees') +
                                          '</td><td>' +
                                          esc(r.items || r.line_count || 0) +
                                          '</td><td>' +
                                          inr(r.taxable_value || 0) +
                                          '</td><td>' +
                                          esc(r.gst_rate || '5%') +
                                          '</td><td>' +
                                          inr(halfTax) +
                                          '</td><td>' +
                                          inr(halfTax) +
                                          '</td><td><strong>' +
                                          inr(gross) +
                                          '</strong></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">No GST invoices generated yet.</td></tr>';
                    }
                } else {
                    var rows = Array.isArray(data.items || data.rows || (data.data && data.data.items))
                        ? data.items || data.rows || data.data.items
                        : [];
                    setKpis([
                        inr(sum.gross_sales || sum.revenue || 0),
                        String(sum.total_orders || 0),
                        inr(sum.avg_order_value || 0),
                        inr(sum.total_tax || 0),
                    ]);
                    var rBody = document.querySelector('table.dt-report-table tbody, table.adm-table tbody');
                    if (rBody && rows.length) {
                        var thCount =
                            (rBody.closest('table') && rBody.closest('table').querySelectorAll('thead th').length) || 5;
                        rBody.innerHTML = rows
                            .slice(0, 50)
                            .map(function (r) {
                                var cols = Object.keys(r);
                                var cells = cols.slice(0, thCount).map(function (k) {
                                    var val = r[k];
                                    if (
                                        /amount|total|price|sales|value|revenue|discount|tax/i.test(k) &&
                                        typeof val === 'number'
                                    )
                                        return '<td><strong>' + inr(val) + '</strong></td>';
                                    return '<td>' + esc(val == null ? '—' : val) + '</td>';
                                });
                                while (cells.length < thCount) cells.push('<td>—</td>');
                                return '<tr>' + cells.join('') + '</tr>';
                            })
                            .join('');
                    } else if (rBody && !rows.length && rType !== 'export') {
                        var colsCnt =
                            (rBody.closest('table') && rBody.closest('table').querySelectorAll('thead th').length) || 5;
                        rBody.innerHTML =
                            '<tr><td colspan="' +
                            colsCnt +
                            '" style="text-align:center;padding:24px;color:#64748B;">No live ' +
                            esc(rType) +
                            ' report records yet.</td></tr>';
                    }
                }
            });
            document.querySelectorAll('[data-export-type]').forEach(function (btn) {
                btn.addEventListener('click', function (e) {
                    e.preventDefault();
                    var t = btn.getAttribute('data-export-type') || 'sales';
                    window.location.href =
                        '/api/reports.php?action=export&type=' + encodeURIComponent(t) + '&format=csv';
                });
            });
        }

        // --- D. PRICING MATRIX & HISTORY ---
        if (path.indexOf('/admin/pricing') === 0) {
            var isHistory = path.indexOf('/history') !== -1;
            apiJson('/api/pricing.php?action=' + (isHistory ? 'history' : 'matrix')).then(function (data) {
                if (!data || !data.success) return;
                if (isHistory) {
                    var hItems = Array.isArray(data.items || data.history) ? data.items || data.history : [];
                    var statsEl = document.querySelectorAll('.ph-stat-num');
                    if (statsEl[0]) statsEl[0].textContent = String(hItems.length);
                    if (statsEl[2])
                        statsEl[2].textContent = String(
                            new Set(
                                hItems.map(function (x) {
                                    return x.product_id;
                                })
                            ).size
                        );
                    var hBody = document.querySelector('.dt-component-table tbody, .adm-table tbody');
                    if (hBody) {
                        hBody.innerHTML = hItems.length
                            ? hItems
                                  .map(function (r) {
                                      var diff = Number(r.new_price || 0) - Number(r.old_price || 0);
                                      return (
                                          '<tr><td>' +
                                          esc((r.created_at || '').slice(0, 16)) +
                                          '</td><td><strong>' +
                                          esc(r.product_title || 'Product #' + r.product_id) +
                                          '</strong></td><td>' +
                                          esc(r.product_type || 'full_set') +
                                          '</td><td>' +
                                          esc(r.role_tier || 'wholesale') +
                                          '</td><td>' +
                                          esc(r.field_name || 'price') +
                                          '</td><td>' +
                                          inr(r.old_price || 0) +
                                          '</td><td><strong>' +
                                          inr(r.new_price || 0) +
                                          '</strong></td><td>' +
                                          dtBadge(
                                              (diff >= 0 ? '+' : '') + fmtNum(diff),
                                              diff >= 0 ? 'amber' : 'success'
                                          ) +
                                          '</td><td>' +
                                          esc(r.admin_name || 'Admin') +
                                          '</td><td>' +
                                          esc(r.reason || 'Rate update') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="10" style="text-align:center;padding:36px;color:#64748B;">No price modification history recorded in D1 yet.</td></tr>';
                    }
                    return;
                }
                if (path.indexOf('/discounts') !== -1) {
                    var cps = Array.isArray(data.coupons) ? data.coupons : [];
                    var dBody = document.querySelector('.adm-table tbody');
                    if (dBody) {
                        dBody.innerHTML = cps.length
                            ? cps
                                  .map(function (c) {
                                      var discTxt =
                                          String(c.discount_type || '').toLowerCase() === 'flat'
                                              ? inr(c.discount_value || 0) + ' off'
                                              : Number(c.discount_value || 0) + '% off';
                                      return (
                                          '<tr><td><code style="background:#FAF5E8;padding:3px 8px;border-radius:6px;color:#8A681F;font-weight:800;">' +
                                          esc(c.code) +
                                          '</code></td><td>' +
                                          discTxt +
                                          '</td><td>' +
                                          inr(c.min_order_value || 0) +
                                          '</td><td>' +
                                          (Number(c.max_discount || 0) > 0 ? inr(c.max_discount) : '—') +
                                          '</td><td>' +
                                          dtBadge(
                                              String(c.status || 'active').toUpperCase(),
                                              c.status === 'active' ? 'success' : 'gray'
                                          ) +
                                          '</td><td style="text-align:right;"><a href="/admin/marketing/coupons.php" class="dt-btn dt-btn-pale dt-btn-sm" style="text-decoration:none;">Manage</a></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="text-align:center;padding:24px;color:#64748B;">No coupons configured.</td></tr>';
                    }
                    return;
                }
                var bands = Array.isArray(data.bands) ? data.bands : [];
                var pKpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                var totSkus = bands.reduce(function (s, b) {
                    return s + Number(b.sku_count || 0);
                }, 0);
                var avgRet = bands.length
                    ? bands.reduce(function (s, b) {
                          return s + Number(b.avg_retail || 0);
                      }, 0) / bands.length
                    : 0;
                var avgWs = bands.length
                    ? bands.reduce(function (s, b) {
                          return s + Number(b.avg_wholesale || 0);
                      }, 0) / bands.length
                    : 0;
                var avgRes = bands.length
                    ? bands.reduce(function (s, b) {
                          return s + Number(b.avg_reseller || 0);
                      }, 0) / bands.length
                    : 0;
                if (pKpis[0]) pKpis[0].textContent = String(totSkus);
                if (pKpis[1]) pKpis[1].innerHTML = inr(avgRet);
                if (pKpis[2]) pKpis[2].innerHTML = inr(avgWs);
                if (pKpis[3]) pKpis[3].innerHTML = inr(avgRes);

                var mBody = document.querySelector('.adm-table tbody');
                if (mBody && bands.length) {
                    if (path.indexOf('/retail') !== -1) {
                        mBody.innerHTML = bands
                            .map(function (b) {
                                var disc =
                                    b.avg_mrp > 0
                                        ? Math.max(0, Math.round(((b.avg_mrp - b.avg_retail) / b.avg_mrp) * 100))
                                        : 0;
                                return (
                                    '<tr><td><strong>' +
                                    esc(b.category) +
                                    '</strong></td><td>' +
                                    esc(b.sku_count) +
                                    '</td><td>' +
                                    inr(b.avg_mrp || b.avg_retail) +
                                    '</td><td>' +
                                    inr(b.avg_retail) +
                                    '</td><td>' +
                                    dtBadge(disc + '% off', 'success') +
                                    '</td><td style="text-align:right;"><a href="/admin/products/" class="dt-btn dt-btn-pale dt-btn-sm">Open Products</a></td></tr>'
                                );
                            })
                            .join('');
                    } else if (path.indexOf('/wholesale') !== -1) {
                        mBody.innerHTML = bands
                            .map(function (b) {
                                return (
                                    '<tr><td><strong>' +
                                    esc(b.category) +
                                    '</strong></td><td>' +
                                    esc(b.sku_count) +
                                    '</td><td><strong style="color:#8A681F;">' +
                                    inr(b.avg_wholesale) +
                                    ' / pc</strong></td><td><strong style="color:#15803D;">' +
                                    inr(b.avg_full_set || b.avg_wholesale) +
                                    ' / pc</strong></td><td style="text-align:right;"><a href="/admin/products/" class="dt-btn dt-btn-pale dt-btn-sm">Open Products</a></td></tr>'
                                );
                            })
                            .join('');
                    } else if (path.indexOf('/reseller') !== -1) {
                        mBody.innerHTML = bands
                            .map(function (b) {
                                var marg =
                                    b.avg_retail > 0
                                        ? Math.round(((b.avg_retail - b.avg_reseller) / b.avg_retail) * 100)
                                        : 0;
                                return (
                                    '<tr><td><strong>' +
                                    esc(b.category) +
                                    '</strong></td><td>' +
                                    esc(b.sku_count) +
                                    '</td><td>' +
                                    inr(b.avg_retail) +
                                    '</td><td>' +
                                    inr(b.avg_reseller) +
                                    '</td><td>' +
                                    dtBadge(marg + '%', 'success') +
                                    '</td><td style="text-align:right;"><a href="/admin/products/" class="dt-btn dt-btn-pale dt-btn-sm">Open Products</a></td></tr>'
                                );
                            })
                            .join('');
                    } else {
                        mBody.innerHTML = bands
                            .map(function (b) {
                                return (
                                    '<tr><td><strong>' +
                                    esc(b.category) +
                                    '</strong></td><td>' +
                                    esc(b.sku_count) +
                                    '</td><td>' +
                                    inr(b.avg_retail) +
                                    '</td><td>' +
                                    inr(b.avg_reseller) +
                                    '</td><td><strong style="color:#8A681F;">' +
                                    inr(b.avg_wholesale) +
                                    '</strong></td><td style="text-align:right;"><a href="/admin/products/" class="dt-btn dt-btn-pale dt-btn-sm">Edit</a></td></tr>'
                                );
                            })
                            .join('');
                    }
                }
            });
        }

        // --- E. SHIPPING LOGISTICS ---
        if (path.indexOf('/admin/shipping') === 0) {
            if (path.indexOf('/zones') !== -1) {
                apiJson('/api/shipping.php?action=zones').then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.zones)) return;
                    var zKpi = document.querySelector('.adm-kpi-card .adm-kpi-val');
                    if (zKpi) zKpi.textContent = data.zones.length + ' Active Zones';
                    var zBody = document.querySelector('.adm-table tbody');
                    if (zBody) {
                        zBody.innerHTML = data.zones
                            .map(function (z) {
                                return (
                                    '<tr><td><strong>' +
                                    esc(z.zone_name) +
                                    '</strong><div style="font-size:11px;color:#64748B;"><code>' +
                                    esc(z.zone_code) +
                                    '</code></div></td><td>' +
                                    esc(z.state_names || 'All India') +
                                    '</td><td>' +
                                    esc(z.city_names || '—') +
                                    '</td><td><code>' +
                                    esc(z.pincode_prefixes || 'ALL') +
                                    '</code></td><td>' +
                                    inr(z.base_rate || 0) +
                                    '</td><td>' +
                                    inr(z.free_threshold || 0) +
                                    '</td><td>' +
                                    dtBadge(z.sla || '2–4 Days', 'gold') +
                                    '</td><td style="text-align:right;"><a href="/admin/shipping/rates.php" class="dt-btn dt-btn-pale dt-btn-sm">Edit Rates</a></td></tr>'
                                );
                            })
                            .join('');
                    }
                });
            } else if (path.indexOf('/rates') !== -1) {
                apiJson('/api/shipping.php?action=rates').then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.rates)) return;
                    data.rates.forEach(function (r) {
                        var tr = document.querySelector('tr[data-zone="' + r.zone_code + '"]');
                        if (!tr) return;
                        var b = tr.querySelector('.rate-base'),
                            u = tr.querySelector('.rate-per-unit'),
                            f = tr.querySelector('.rate-free-threshold'),
                            s = tr.querySelector('.rate-sla');
                        if (b) b.value = r.base_rate;
                        if (u) u.value = r.per_unit_rate;
                        if (f) f.value = r.free_threshold;
                        if (s) s.value = r.sla || '2–4 Days';
                    });
                });
            } else if (path.indexOf('/exceptions') !== -1) {
                apiJson('/api/shipping.php?action=exceptions').then(function (data) {
                    if (!data || !data.success) return;
                    var ex = Array.isArray(data.exceptions) ? data.exceptions : [];
                    var eBody = document.querySelector('.adm-table tbody');
                    if (eBody) {
                        eBody.innerHTML = ex.length
                            ? ex
                                  .map(function (x) {
                                      return (
                                          '<tr><td><strong>' +
                                          esc(x.order_number || '—') +
                                          '</strong></td><td><code>' +
                                          esc(x.awb_number || x.tracking_number || '—') +
                                          '</code></td><td>' +
                                          esc(x.carrier || 'Delhivery') +
                                          '</td><td>' +
                                          esc(x.customer_name || 'Buyer') +
                                          '</td><td>' +
                                          dtBadge(String(x.status || 'exception').toUpperCase(), 'danger') +
                                          '</td><td style="text-align:right;"><button type="button" class="dt-btn dt-btn-gold dt-btn-sm" data-resolve-ex="' +
                                          esc(x.order_number || '') +
                                          '">Resolve</button></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="text-align:center;padding:32px;color:#15803D;font-weight:700;">Zero delivery exceptions or NDR holdbacks! All consignments moving smoothly.</td></tr>';
                        eBody.querySelectorAll('[data-resolve-ex]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                fetch('/api/shipping.php', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        action: 'resolve_exception',
                                        order_number: btn.getAttribute('data-resolve-ex'),
                                    }),
                                }).then(function () {
                                    window.location.reload();
                                });
                            });
                        });
                    }
                });
            } else if (path.indexOf('/audit') !== -1) {
                apiJson('/api/shipping.php?action=audit_logs').then(function (data) {
                    if (!data || !data.success) return;
                    var logs = Array.isArray(data.audit_logs) ? data.audit_logs : [];
                    var bEl = document.querySelector('.adm-card-head .adm-badge');
                    if (bEl) bEl.textContent = logs.length + ' Events Logged';
                    var aBody = document.querySelector('.adm-table tbody');
                    if (aBody) {
                        aBody.innerHTML = logs.length
                            ? logs
                                  .map(function (l) {
                                      return (
                                          '<tr><td style="font-size:11.5px;color:#64748B;">' +
                                          esc(l.created_at || '') +
                                          '</td><td>' +
                                          dtBadge(l.event_type || 'GENERAL', 'gold') +
                                          '</td><td>' +
                                          esc(l.carrier || '—') +
                                          (l.awb_number ? '<br><code>' + esc(l.awb_number) + '</code>' : '') +
                                          '</td><td><strong>' +
                                          esc(l.admin_user || 'Admin') +
                                          '</strong><div style="font-size:10.5px;color:#64748B;">' +
                                          esc(l.ip_address || '') +
                                          '</div></td><td>' +
                                          esc(l.details || '') +
                                          '</td><td style="text-align:right;">' +
                                          dtBadge('HTTP ' + (l.status_code || 200), 'success') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="text-align:center;padding:32px;color:#64748B;">No shipping audit logs recorded in D1 yet.</td></tr>';
                    }
                });
            } else {
                apiJson('/api/shipping.php').then(function (data) {
                    if (!data || !data.success) return;
                    var orders = Array.isArray(data.orders) ? data.orders : [];
                    var kpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    var inTrans = orders.filter(function (o) {
                        return (
                            ['shipped', 'dispatched', 'in_transit'].indexOf(
                                String(o.fulfillment_status || '').toLowerCase()
                            ) !== -1
                        );
                    }).length;
                    var deliv = orders.filter(function (o) {
                        return String(o.fulfillment_status || '').toLowerCase() === 'delivered';
                    }).length;
                    var pendDisp = orders.filter(function (o) {
                        return (
                            ['new', 'pending', 'processing', 'packed'].indexOf(
                                String(o.fulfillment_status || '').toLowerCase()
                            ) !== -1
                        );
                    }).length;
                    if (kpis[0]) kpis[0].textContent = String(orders.length);
                    if (kpis[1]) kpis[1].textContent = String(inTrans);
                    if (kpis[2]) kpis[2].textContent = String(deliv);
                    if (kpis[3]) kpis[3].textContent = String(pendDisp);

                    if (path.indexOf('/tracking') !== -1) {
                        var tBody = document.querySelector('#dispatchesTable tbody');
                        if (tBody) {
                            tBody.innerHTML = orders.length
                                ? orders
                                      .map(function (o) {
                                          var awb = o.tracking_number || o.order_number;
                                          var st = String(o.fulfillment_status || 'processing').toLowerCase();
                                          return (
                                              '<tr id="row-order-' +
                                              esc(o.id) +
                                              '" data-awb="' +
                                              esc(awb) +
                                              '" data-order-id="' +
                                              esc(o.id) +
                                              '"><td><a href="/admin/orders/view.php?id=' +
                                              esc(o.id) +
                                              '" style="color:#8A681F;font-weight:800;text-decoration:none;">#' +
                                              esc(o.order_number) +
                                              '</a></td><td><strong>' +
                                              esc(o.customer_name || 'Buyer') +
                                              '</strong></td><td><code>' +
                                              esc(awb) +
                                              '</code><div style="font-size:11px;color:#64748B;">' +
                                              esc(o.courier_name || 'Delhivery Express') +
                                              '</div></td><td>' +
                                              esc(
                                                  o.shipping_address
                                                      ? o.shipping_address.split(',').slice(-2).join(', ')
                                                      : 'India'
                                              ) +
                                              '</td><td><strong>' +
                                              inr(o.total_amount || 0) +
                                              '</strong></td><td>' +
                                              dtBadge(
                                                  st.replace('_', ' ').toUpperCase(),
                                                  st === 'delivered' ? 'success' : 'amber'
                                              ) +
                                              '</td><td style="text-align:right;"><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" onclick="window.quickTrack && window.quickTrack(\'' +
                                              escJs(awb) +
                                              "'," +
                                              Number(o.id) +
                                              ')">Track</button></td></tr>'
                                          );
                                      })
                                      .join('')
                                : '<tr><td colspan="7" style="text-align:center;padding:28px;color:#64748B;">No active consignments found in D1.</td></tr>';
                        }
                    } else {
                        var sBody = document.querySelector('#shipmentsTable tbody, .adm-table tbody');
                        if (sBody) {
                            sBody.innerHTML = orders.length
                                ? orders
                                      .map(function (o) {
                                          var st = String(o.fulfillment_status || 'pending').toLowerCase();
                                          return (
                                              '<tr><td><strong>#' +
                                              esc(o.order_number) +
                                              '</strong></td><td>' +
                                              esc(o.customer_name || 'Buyer') +
                                              '</td><td>' +
                                              esc(o.courier_name || 'Delhivery Express') +
                                              '</td><td><code>' +
                                              esc(o.tracking_number || 'Pending AWB') +
                                              '</code></td><td>' +
                                              inr(o.total_amount || 0) +
                                              '</td><td>' +
                                              dtBadge(st.toUpperCase(), st === 'delivered' ? 'success' : 'amber') +
                                              '</td><td style="text-align:right;"><a href="/admin/shipping/labels.php?order_id=' +
                                              esc(o.id) +
                                              '" class="dt-btn dt-btn-pale dt-btn-sm">Label</a></td></tr>'
                                          );
                                      })
                                      .join('')
                                : '<tr><td colspan="7" style="text-align:center;padding:28px;color:#64748B;">No dispatch orders recorded yet.</td></tr>';
                        }
                    }
                });
            }
        }

        // --- F. CUSTOMERS: SEGMENTS, TAGS, ANALYTICS ---
        if (
            path.indexOf('/admin/customers/segments') === 0 ||
            path.indexOf('/admin/customers/tags') === 0 ||
            path.indexOf('/admin/customers/analytics') === 0
        ) {
            Promise.all([apiJson('/api/customers.php'), apiJson('/api/orders.php')]).then(function (res) {
                var cData = res[0],
                    oData = res[1];
                var custs = cData && Array.isArray(cData.customers) ? cData.customers : [];
                var ords = oData && Array.isArray(oData.orders) ? oData.orders : [];
                if (path.indexOf('/segments') !== -1) {
                    var cntEl = document.getElementById('dtSegMatchedCount');
                    if (cntEl) cntEl.textContent = String(custs.length);
                    var segBody = document.getElementById('dtSegPreviewBody');
                    if (segBody && !custs.length) {
                        segBody.innerHTML =
                            '<tr><td colspan="6" style="text-align:center;padding:28px;color:#64748B;">No customer profiles yet in D1. Add a customer to build live cohorts.</td></tr>';
                    }
                } else if (path.indexOf('/tags') !== -1) {
                    var tBody = document.querySelector('#dtTagsMasterTable tbody, .adm-table tbody');
                    if (tBody && !custs.length) {
                        tBody.innerHTML =
                            '<tr><td colspan="5" style="text-align:center;padding:28px;color:#64748B;">0 customer records in D1 — label &amp; tier distributions will populate automatically as customers register.</td></tr>';
                    }
                } else if (path.indexOf('/analytics') !== -1) {
                    var caBody = document.querySelector('.dt-cohort-table tbody, .adm-table tbody');
                    if (caBody) {
                        var byPhone = {};
                        ords.forEach(function (o) {
                            var key = o.customer_phone || o.customer_name || 'order_' + o.id;
                            if (!byPhone[key])
                                byPhone[key] = {
                                    name: o.customer_name || 'Guest',
                                    phone: o.customer_phone || '—',
                                    orders: 0,
                                    spend: 0,
                                };
                            byPhone[key].orders++;
                            byPhone[key].spend += Number(o.total_amount || 0);
                        });
                        var ranked = Object.values(byPhone).sort(function (a, b) {
                            return b.spend - a.spend;
                        });
                        caBody.innerHTML = ranked.length
                            ? ranked
                                  .map(function (c) {
                                      return (
                                          '<tr><td><strong>' +
                                          esc(c.name) +
                                          '</strong></td><td>' +
                                          esc(c.phone) +
                                          '</td><td>' +
                                          esc(c.orders) +
                                          '</td><td><strong>' +
                                          inr(c.spend) +
                                          '</strong></td><td>' +
                                          dtBadge(c.orders > 1 ? 'Repeat Buyer' : 'First Order', 'gold') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="5" style="text-align:center;padding:24px;color:#64748B;">No customer cohorts available yet.</td></tr>';
                    }
                }
            });
        }

        // --- G. MARKETING EXTRAS (USAGE, AUDIT, CAMPAIGNS, BANNERS, SLIDERS, ANNOUNCEMENTS, COLLECTIONS, INDEX) ---
        if (path.indexOf('/admin/marketing') === 0) {
            if (path.indexOf('/usage') !== -1) {
                apiJson('/api/coupons.php?action=usage').then(function (data) {
                    if (!data || !data.success) return;
                    var rows = Array.isArray(data.usage) ? data.usage : [];
                    var bEl = document.querySelector('.adm-page-title .adm-badge');
                    if (bEl) bEl.textContent = rows.length + ' Redemptions Logged';
                    var uBody = document.querySelector('.adm-table tbody');
                    if (uBody) {
                        uBody.innerHTML = rows.length
                            ? rows
                                  .map(function (r) {
                                      return (
                                          '<tr><td><strong><code>' +
                                          esc(r.coupon_code) +
                                          '</code></strong></td><td>' +
                                          esc(r.order_number || '—') +
                                          '</td><td>' +
                                          esc(r.customer_name || 'Buyer') +
                                          '</td><td>' +
                                          esc(r.customer_phone || '—') +
                                          '</td><td>' +
                                          inr(r.order_subtotal || 0) +
                                          '</td><td><strong style="color:#15803D;">-' +
                                          inr(r.discount_amount || 0) +
                                          '</strong></td><td>' +
                                          esc((r.created_at || '').slice(0, 16)) +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="7" style="text-align:center;padding:28px;color:#64748B;">No coupon redemptions recorded in D1 yet.</td></tr>';
                    }
                });
            } else if (path.indexOf('/audit') !== -1) {
                apiJson('/api/coupons.php?action=audit').then(function (data) {
                    if (!data || !data.success) return;
                    var logs = Array.isArray(data.audit) ? data.audit : [];
                    var aBody = document.querySelector('.adm-table tbody');
                    if (aBody) {
                        aBody.innerHTML = logs.length
                            ? logs
                                  .map(function (l) {
                                      return (
                                          '<tr><td>' +
                                          esc((l.created_at || '').slice(0, 16)) +
                                          '</td><td>' +
                                          dtBadge(l.action || 'COUPON_EVENT', 'gold') +
                                          '</td><td><code>' +
                                          esc(l.entity_id || '—') +
                                          '</code></td><td>' +
                                          esc(l.admin_name || 'Admin') +
                                          '</td><td>' +
                                          esc(l.details || '') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="5" style="text-align:center;padding:28px;color:#64748B;">No coupon audit events logged in D1 yet.</td></tr>';
                    }
                });
            } else if (path.indexOf('/campaigns') !== -1) {
                Promise.all([
                    apiJson('/api/whatsapp.php'),
                    apiJson('/api/customers.php'),
                    apiJson('/api/orders.php'),
                ]).then(function (res) {
                    var wa = res[0],
                        cu = res[1],
                        or = res[2];
                    var camps = wa && Array.isArray(wa.campaigns) ? wa.campaigns : [];
                    var custs = cu && Array.isArray(cu.customers) ? cu.customers : [];
                    var ords = or && Array.isArray(or.orders) ? or.orders : [];
                    var totRev = ords.reduce(function (s, o) {
                        return s + Number(o.total_amount || 0);
                    }, 0);
                    var setTxt = function (id, txt) {
                        var el = document.getElementById(id);
                        if (el) el.textContent = txt;
                    };
                    setTxt('campTotalBadge', camps.length + ' Campaigns');
                    setTxt('campReachKpi', custs.length + ' Contacts');
                    setTxt('campCountKpi', String(camps.length));
                    var revEl = document.getElementById('campRevKpi');
                    if (revEl) revEl.innerHTML = inr(totRev);
                    setTxt(
                        'campActiveKpi',
                        String(
                            camps.filter(function (c) {
                                return String(c.status || '').toLowerCase() !== 'draft';
                            }).length
                        )
                    );
                    var cBody = document.getElementById('campaignTableBody');
                    if (cBody) {
                        cBody.innerHTML = camps.length
                            ? camps
                                  .map(function (c) {
                                      return (
                                          '<tr><td><strong>' +
                                          esc(c.title || c.campaign_name || 'Broadcast') +
                                          '</strong></td><td>' +
                                          esc(c.target_segment || 'all') +
                                          '</td><td>' +
                                          esc(c.sent_count || 0) +
                                          '</td><td>' +
                                          dtBadge(String(c.status || 'sent').toUpperCase(), 'success') +
                                          '</td><td>' +
                                          esc((c.created_at || '').slice(0, 16)) +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="5" style="text-align:center;padding:28px;color:#64748B;">No WhatsApp broadcast campaigns sent yet.</td></tr>';
                    }
                });
            } else if (
                path === '/admin/marketing/' ||
                path === '/admin/marketing/index.php' ||
                path === '/admin/marketing'
            ) {
                apiJson('/api/coupons.php').then(function (data) {
                    if (!data || !data.success) return;
                    var cps = Array.isArray(data.coupons) ? data.coupons : [];
                    var kpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    var red = cps.reduce(function (s, c) {
                        return s + Number(c.used_count != null ? c.used_count : c.times_used || 0);
                    }, 0);
                    if (kpis[0]) kpis[0].textContent = cps.length + ' Active';
                    if (kpis[1]) kpis[1].textContent = red + ' Uses';
                    var mBody = document.querySelector('.adm-table tbody');
                    if (mBody) {
                        mBody.innerHTML = cps.length
                            ? cps
                                  .map(function (cp) {
                                      var dVal =
                                          String(cp.discount_type || '') === 'percentage'
                                              ? Number(cp.discount_value || 0) + '% Off'
                                              : inr(cp.discount_value || 0) + ' Flat';
                                      var usedN = cp.used_count != null ? cp.used_count : cp.times_used || 0;
                                      return (
                                          '<tr id="coupon-row-' +
                                          esc(cp.id) +
                                          '"><td><strong style="color:#8A681F;">' +
                                          esc(cp.code) +
                                          '</strong></td><td><strong>' +
                                          dVal +
                                          '</strong></td><td>' +
                                          inr(cp.min_order_value || 0) +
                                          '</td><td><strong>' +
                                          esc(usedN) +
                                          ' used</strong></td><td>' +
                                          dtBadge(
                                              String(cp.status || 'active').toUpperCase(),
                                              cp.status === 'active' ? 'success' : 'gray'
                                          ) +
                                          '</td><td><div style="display:flex;gap:6px;"><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" onclick="navigator.clipboard.writeText(\'' +
                                          escJs(cp.code) +
                                          '\');">Copy</button><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-del-cp="' +
                                          esc(cp.id) +
                                          '" style="color:#DC2626;">Delete</button></div></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="text-align:center;padding:28px;color:#64748B;">No promo coupons in D1 yet.</td></tr>';
                        mBody.querySelectorAll('[data-del-cp]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                if (!confirm('Delete this coupon permanently?')) return;
                                fetch('/api/coupons.php', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        action: 'delete',
                                        id: Number(btn.getAttribute('data-del-cp')),
                                    }),
                                }).then(function () {
                                    window.location.reload();
                                });
                            });
                        });
                    }
                    var cpModalForm = document.querySelector('#createCouponModal form');
                    if (cpModalForm && !cpModalForm.dataset.cfWired) {
                        cpModalForm.dataset.cfWired = '1';
                        cpModalForm.addEventListener('submit', function (e) {
                            e.preventDefault();
                            var fd = new FormData(cpModalForm);
                            fetch('/api/coupons.php', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    action: 'create',
                                    code: fd.get('code'),
                                    discount_type: fd.get('discount_type'),
                                    discount_value: Number(fd.get('discount_value') || 0),
                                    min_order_value: Number(fd.get('min_order_value') || 0),
                                }),
                            }).then(function () {
                                window.location.reload();
                            });
                        });
                    }
                });
            }
        }

        // --- H. NOTIFICATIONS & WHATSAPP LEADS ---
        if (path.indexOf('/admin/notifications') === 0) {
            Promise.all([
                apiJson('/api/notifications.php?action=stats'),
                apiJson('/api/notifications.php?action=logs'),
            ]).then(function (res) {
                var stData = res[0],
                    lgData = res[1];
                var logs = lgData && Array.isArray(lgData.logs) ? lgData.logs : [];
                var stats = stData && stData.stats ? stData.stats : {};
                var nkpis = document.querySelectorAll('.dt-notif-kpi-card .adm-kpi-val');
                if (nkpis[0]) nkpis[0].textContent = String(stats.dispatched_today || logs.length || 0);
                if (nkpis[1])
                    nkpis[1].textContent = String(stats.delivery_rate != null ? stats.delivery_rate : 100) + '%';
                if (nkpis[2]) nkpis[2].textContent = String(stats.failed_count || 0);
                var nBody = document.querySelector('.adm-table tbody');
                if (
                    nBody &&
                    (path.indexOf('/logs') !== -1 ||
                        path.indexOf('/failed') !== -1 ||
                        path === '/admin/notifications/' ||
                        path === '/admin/notifications/index.php' ||
                        path.indexOf('/email') !== -1 ||
                        path.indexOf('/sms') !== -1 ||
                        path.indexOf('/push') !== -1)
                ) {
                    var filt = logs;
                    if (path.indexOf('/failed') !== -1)
                        filt = logs.filter(function (l) {
                            return String(l.status || '').toLowerCase() === 'failed';
                        });
                    else if (path.indexOf('/email') !== -1)
                        filt = logs.filter(function (l) {
                            return String(l.channel || '').toLowerCase() === 'email';
                        });
                    else if (path.indexOf('/sms') !== -1)
                        filt = logs.filter(function (l) {
                            return String(l.channel || '').toLowerCase() === 'sms';
                        });
                    else if (path.indexOf('/push') !== -1)
                        filt = logs.filter(function (l) {
                            return String(l.channel || '').toLowerCase() === 'push';
                        });
                    var thCnt =
                        (nBody.closest('table') && nBody.closest('table').querySelectorAll('thead th').length) || 6;
                    nBody.innerHTML = filt.length
                        ? filt
                              .slice(0, 50)
                              .map(function (l) {
                                  var st = String(l.status || 'sent').toLowerCase();
                                  return (
                                      '<tr><td>' +
                                      dtBadge(String(l.channel || 'email').toUpperCase(), 'gold') +
                                      '</td><td><strong>' +
                                      esc(l.recipient_name || 'Buyer') +
                                      '</strong><div><code>' +
                                      esc(l.recipient || '—') +
                                      '</code></div></td><td>' +
                                      esc((l.message || l.subject || 'Notification').slice(0, 90)) +
                                      '</td><td>' +
                                      dtBadge(st.toUpperCase(), st === 'failed' ? 'danger' : 'success') +
                                      '</td><td>' +
                                      esc((l.sent_at || l.created_at || '').slice(0, 16)) +
                                      '</td><td style="text-align:right;">' +
                                      esc(l.latency_ms ? l.latency_ms + 'ms' : 'D1 Logged') +
                                      '</td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="' +
                          thCnt +
                          '" style="text-align:center;padding:28px;color:#64748B;">No live dispatches logged in this channel yet. Send a test dispatch above to verify live delivery logging.</td></tr>';
                }
            });
        }

        // Note: /admin/whatsapp/* pages are hydrated and auto-synced live by /admin/whatsapp/whatsapp.js.

        // --- I. REVIEWS & AUDIT ---
        if (path.indexOf('/admin/reviews') === 0) {
            var revStatus =
                path.indexOf('/pending') !== -1 ? 'pending' : path.indexOf('/flagged') !== -1 ? 'flagged' : 'all';
            apiJson('/api/reviews.php?status=' + revStatus).then(function (data) {
                if (!data || !data.success) return;
                var revs = Array.isArray(data.reviews) ? data.reviews : [];
                var stats = data.stats || {};
                var rKpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                if (rKpis[0] && stats.avg_rating != null)
                    rKpis[0].textContent = Number(stats.avg_rating).toFixed(1) + ' / 5.0';
                if (rKpis[1] && stats.pending != null) rKpis[1].textContent = String(stats.pending);
                if (rKpis[2] && stats.five_star != null) rKpis[2].textContent = String(stats.five_star);
                var rvBody = document.querySelector('.adm-table tbody');
                if (rvBody) {
                    var colN =
                        (rvBody.closest('table') && rvBody.closest('table').querySelectorAll('thead th').length) || 6;
                    rvBody.innerHTML = revs.length
                        ? revs
                              .map(function (rev) {
                                  var st = String(rev.status || 'pending').toLowerCase();
                                  return (
                                      '<tr><td><strong>' +
                                      esc(rev.customer_name || 'Buyer') +
                                      '</strong><div style="font-size:11px;color:#64748B;">' +
                                      esc(rev.city || 'India') +
                                      '</div></td><td>' +
                                      esc(rev.product_title || 'Product #' + rev.product_id) +
                                      '</td><td><strong>' +
                                      esc(rev.rating || 5) +
                                      ' / 5</strong></td><td><div>' +
                                      esc(rev.comment || rev.review_text || rev.title || '') +
                                      '</div></td><td>' +
                                      dtBadge(
                                          st.toUpperCase(),
                                          st === 'approved' ? 'success' : st === 'rejected' ? 'danger' : 'amber'
                                      ) +
                                      '</td><td style="text-align:right;white-space:nowrap;"><button type="button" class="dt-btn dt-btn-gold dt-btn-sm" data-rev-mod="approved" data-rev-id="' +
                                      esc(rev.id) +
                                      '">Approve</button> <button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-rev-mod="rejected" data-rev-id="' +
                                      esc(rev.id) +
                                      '">Reject</button></td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="' +
                          colN +
                          '" style="text-align:center;padding:28px;color:#64748B;">No reviews found matching this queue.</td></tr>';
                    rvBody.querySelectorAll('[data-rev-mod]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            fetch('/api/reviews.php', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    action: 'moderate',
                                    review_id: Number(btn.getAttribute('data-rev-id')),
                                    status: btn.getAttribute('data-rev-mod'),
                                }),
                            }).then(function () {
                                window.location.reload();
                            });
                        });
                    });
                }
            });
        }

        // --- J. USERS SESSIONS/LOGS ---
        if (path.indexOf('/admin/users/activity-logs') === 0 || path.indexOf('/admin/audit') === 0) {
            apiJson('/api/audit.php').then(function (data) {
                if (!data || !data.success) return;
                var logs = Array.isArray(data.data || data.logs || data.items)
                    ? data.data || data.logs || data.items
                    : [];
                var aBody = document.querySelector('.adm-table tbody');
                if (aBody) {
                    var cols =
                        (aBody.closest('table') && aBody.closest('table').querySelectorAll('thead th').length) || 5;
                    aBody.innerHTML = logs.length
                        ? logs
                              .slice(0, 60)
                              .map(function (l) {
                                  return (
                                      '<tr><td>' +
                                      esc((l.created_at || '').slice(0, 16)) +
                                      '</td><td><strong>' +
                                      esc(l.actor || l.admin_name || 'Admin') +
                                      '</strong></td><td>' +
                                      dtBadge(l.entity_type || l.category || 'SYSTEM', 'gold') +
                                      '</td><td>' +
                                      esc(l.action || 'EVENT') +
                                      ' — ' +
                                      esc(l.details || l.entity_id || '') +
                                      '</td><td>' +
                                      esc(l.ip_address || 'Edge') +
                                      '</td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="' +
                          cols +
                          '" style="text-align:center;padding:24px;color:#64748B;">No security audit events recorded yet.</td></tr>';
                }
            });
        }

        // --- K. WIRE CSV BUTTON ON PRICING HISTORY & CHECKOUT LINKS ---
        document.querySelectorAll('button').forEach(function (btn) {
            if (/Export CSV/i.test(btn.textContent || '') && path.indexOf('/admin/pricing/history') === 0) {
                btn.onclick = function (e) {
                    e.preventDefault();
                    apiJson('/api/pricing.php?action=history').then(function (d) {
                        var items = (d && (d.items || d.history)) || [];
                        triggerCsvDownload(
                            'dt-price-history.csv',
                            ['Timestamp', 'Product', 'Role Tier', 'Old Price', 'New Price', 'Actor', 'Reason'],
                            items.map(function (r) {
                                return [
                                    r.created_at || '',
                                    r.product_title || '',
                                    r.role_tier || '',
                                    r.old_price || 0,
                                    r.new_price || 0,
                                    r.admin_name || '',
                                    r.reason || '',
                                ];
                            })
                        );
                    });
                };
            }
        });
    }

    function hydrateProductsStudioSuite() {
        var path = (window.location.pathname || '').toLowerCase();
        var cleanPath = path.replace(/\/+$/, '');

        function pImg(src) {
            var s = String(src || '').trim();
            if (!s || /^data:/i.test(s) || /(category-sarees|hero-banner|product1)\.png$/i.test(s)) {
                return '';
            }
            return s;
        }
        function firstPhoto(p) {
            var u = pImg(p && p.primary_image);
            if (!u && p && Array.isArray(p.gallery) && p.gallery.length) {
                for (var gi = 0; gi < p.gallery.length; gi++) {
                    var cand = pImg(p.gallery[gi]);
                    if (cand) {
                        u = cand;
                        break;
                    }
                }
            }
            return u;
        }
        function moneyInr(n) {
            return '\u20B9' + Math.round(Number(n) || 0).toLocaleString('en-IN');
        }
        function valShort(v) {
            var num = Number(v) || 0;
            return num >= 100000 ? '\u20B9' + (num / 100000).toFixed(2) + ' Lakhs' : moneyInr(num);
        }
        function setById(id, txt) {
            var el = document.getElementById(id);
            if (el) el.textContent = txt;
        }
        function setValById(id, val) {
            var el = document.getElementById(id);
            if (el) el.value = val == null ? '' : String(val);
        }
        function syncAllProductsBadges(count) {
            var navAll = document.getElementById('admNavProductsAllBadge');
            if (navAll) navAll.textContent = String(count);
            document.querySelectorAll('.adm-nav-item[href*="/admin/products/"] .adm-badge').forEach(function (b) {
                if (b.id !== 'admNavProductsAllBadge') b.textContent = String(count);
            });
        }

        if (window.DT_DASH && window.DT_DASH.sidebar_counts && window.DT_DASH.sidebar_counts.products != null) {
            syncAllProductsBadges(window.DT_DASH.sidebar_counts.products);
        }

        // 1. Main Products & Wholesale Hub (/admin/products/ or /admin/products/index.php)
        if (cleanPath === '/admin/products' || cleanPath === '/admin/products/index.php') {
            var loadProductsHub = function () {
            return Promise.all([
                apiJson('/api/products.php?include_drafts=1'),
                apiJson('/api/categories.php?all=1').catch(function () {
                    return { categories: [] };
                }),
                apiJson('/api/brands.php').catch(function () {
                    return { brands: [] };
                }),
            ])
                .then(function (res) {
                    var prods = res[0] && Array.isArray(res[0].products) ? res[0].products.slice() : [];
                    prods.sort(function (a, b) {
                        var tA = Date.parse(String((a && a.created_at) || '').replace(' ', 'T')) || 0;
                        var tB = Date.parse(String((b && b.created_at) || '').replace(' ', 'T')) || 0;
                        return tB - tA || Number((b && b.id) || 0) - Number((a && a.id) || 0);
                    });
                    var cats = res[1] && Array.isArray(res[1].categories) ? res[1].categories : [];
                    var brands = res[2] && Array.isArray(res[2].brands) ? res[2].brands : [];

                    window.DT_GLOBAL_PRODS = prods.slice(0, 50).map(function (p) {
                        return {
                            id: Number(p.id),
                            sku: String(p.sku || ''),
                            name: String(p.title || ''),
                            category: String(p.category_name || ''),
                            wholesale_price: Number(p.wholesale_price || 0),
                            retail_price: Number(p.retail_price || 0),
                            stock: Number(p.stock_qty || 0),
                            image: firstPhoto(p) || '/assets/images/no-image.svg',
                        };
                    });
                    syncAllProductsBadges(prods.length);
                    setById('prodTotalBadge', prods.length + ' Total');
                    setById('prodCatBtnCount', 'Categories (' + cats.length + ')');
                    setById('prodBrandBtnCount', 'Brands (' + brands.length + ')');

                    var totalUnits = 0;
                    var totalValuation = 0;
                    var lowLots = 0;
                    var pubCount = 0;
                    var draftCount = 0;
                    var lowCount = 0;
                    var outCount = 0;
                    var featCount = 0;
                    var bestCount = 0;
                    var newArrCount = 0;

                    prods.forEach(function (p) {
                        var qty = Number(p.stock_qty || 0);
                        var wp = Number(p.wholesale_price || p.retail_price || 0);
                        var st = String(p.status || 'in_stock').toLowerCase();
                        totalUnits += qty;
                        totalValuation += qty * wp;
                        if (st === 'draft') {
                            draftCount += 1;
                        } else {
                            pubCount += 1;
                        }
                        if (st === 'out_of_stock' || qty <= 0) {
                            outCount += 1;
                            lowLots += 1;
                        } else if (st === 'low_stock' || qty <= 5) {
                            lowCount += 1;
                            lowLots += 1;
                        }
                        if (Number(p.is_featured || 0) === 1 || p.is_featured === true) featCount += 1;
                        if (Number(p.is_bestseller || 0) === 1 || p.is_bestseller === true) bestCount += 1;
                        if (Number(p.is_new_arrival || 0) === 1 || p.is_new_arrival === true) newArrCount += 1;
                    });

                    setById('prodKpiSkus', prods.length + ' SKUs');
                    setById('prodKpiValuation', moneyInr(totalValuation));
                    setById('prodKpiUnits', totalUnits.toLocaleString('en-IN') + ' Units');
                    setById('prodKpiLowStock', lowLots + ' Lots');

                    document.querySelectorAll('.wp-subsubsub a').forEach(function (a) {
                        var txt = (a.textContent || '').toLowerCase();
                        var span = a.querySelector('.count');
                        if (!span) return;
                        if (txt.indexOf('all') === 0) span.textContent = '(' + prods.length + ')';
                        else if (txt.indexOf('published') !== -1) span.textContent = '(' + pubCount + ')';
                        else if (txt.indexOf('draft') !== -1) span.textContent = '(' + draftCount + ')';
                        else if (txt.indexOf('low stock') !== -1) span.textContent = '(' + lowCount + ')';
                        else if (txt.indexOf('out of stock') !== -1) span.textContent = '(' + outCount + ')';
                        else if (txt.indexOf('featured') !== -1) span.textContent = '(' + featCount + ')';
                        else if (txt.indexOf('best sellers') !== -1) span.textContent = '(' + bestCount + ')';
                        else if (txt.indexOf('new arrivals') !== -1) span.textContent = '(' + newArrCount + ')';
                    });

                    var catNames = [];
                    var catSeen = {};
                    cats.forEach(function (c) {
                        var cn = String(c.name || '').trim();
                        if (cn && !catSeen[cn.toLowerCase()]) {
                            catSeen[cn.toLowerCase()] = true;
                            catNames.push(cn);
                        }
                    });
                    prods.forEach(function (p) {
                        var cn = String(p.category_name || '').trim();
                        if (cn && !catSeen[cn.toLowerCase()]) {
                            catSeen[cn.toLowerCase()] = true;
                            catNames.push(cn);
                        }
                    });
                    window.DT_AVAILABLE_CATEGORIES = catNames;

                    ['wpCategoryFilter', 'bulkEditCategory'].forEach(function (selId) {
                        var sel = document.getElementById(selId);
                        if (!sel) return;
                        var prev = sel.value;
                        var firstOpt =
                            selId === 'bulkEditCategory'
                                ? '<option value="">— No Change —</option>'
                                : '<option value="">All Categories</option>';
                        sel.innerHTML =
                            firstOpt +
                            catNames
                                .map(function (c) {
                                    return '<option value="' + esc(c) + '">' + esc(c) + '</option>';
                                })
                                .join('');
                        if (prev) sel.value = prev;
                    });

                    var brandNames = [];
                    var brandSeen = {};
                    brands.forEach(function (b) {
                        var bn = String(b.name || '').trim();
                        if (bn && !brandSeen[bn.toLowerCase()]) {
                            brandSeen[bn.toLowerCase()] = true;
                            brandNames.push(bn);
                        }
                    });
                    prods.forEach(function (p) {
                        var bn = String(p.brand || '').trim();
                        if (bn && !brandSeen[bn.toLowerCase()]) {
                            brandSeen[bn.toLowerCase()] = true;
                            brandNames.push(bn);
                        }
                    });

                    ['wpBrandFilter', 'bulkEditBrand'].forEach(function (selId) {
                        var sel = document.getElementById(selId);
                        if (!sel) return;
                        var prev = sel.value;
                        var firstOpt =
                            selId === 'bulkEditBrand'
                                ? '<option value="">— No Change —</option>'
                                : '<option value="">All Brands</option>';
                        sel.innerHTML =
                            firstOpt +
                            brandNames
                                .map(function (b) {
                                    return '<option value="' + esc(b) + '">' + esc(b) + '</option>';
                                })
                                .join('');
                        if (prev) sel.value = prev;
                    });

                    var tbody = document.getElementById('wpProductsTableBody');
                    if (tbody) {
                        if (!prods.length) {
                            tbody.innerHTML =
                                '<tr><td colspan="10" style="padding:28px;text-align:center;color:#64748B;">No products in catalog yet.</td></tr>';
                        } else {
                            tbody.innerHTML = prods
                                .map(function (p) {
                                    var pid = Number(p.id);
                                    var title = String(p.title || 'Untitled Product');
                                    var sku = String(p.sku || 'DT-' + pid);
                                    var catName = String(p.category_name || 'Sarees');
                                    var brandName = String(p.brand || "DT Brand's");
                                    var qty = Number(p.stock_qty || 0);
                                    var st = String(p.status || 'in_stock').toLowerCase();
                                    var isDraft = st === 'draft';
                                    var isOut = qty <= 0 || st === 'out_of_stock';
                                    var isLow = !isOut && (qty <= 5 || st === 'low_stock');
                                    var isFeat = Number(p.is_featured || 0) === 1 || p.is_featured === true;
                                    var isBest = Number(p.is_bestseller || 0) === 1 || p.is_bestseller === true;
                                    var isNew = Number(p.is_new_arrival || 0) === 1 || p.is_new_arrival === true;
                                    var stockAttr = isOut ? 'Out of stock' : isLow ? 'Low stock' : 'In stock';
                                    var statusAttr = isDraft ? 'Draft' : isFeat ? 'Featured' : 'Published';
                                    var stockBadge = isOut
                                        ? '<span style="color:#b32d2e;font-weight:700;">Out of stock</span> <span style="color:#646970;">(' +
                                          qty +
                                          ')</span>'
                                        : isLow
                                          ? '<span style="color:#b45309;font-weight:700;">Low stock</span> <span style="color:#646970;">(' +
                                            qty +
                                            ')</span>'
                                          : '<span style="color:#15803D;font-weight:700;">In stock</span> <span style="color:#646970;">(' +
                                            qty +
                                            ')</span>';
                                    var rp = Number(p.retail_price || 0);
                                    var mrp = Number(p.mrp || rp);
                                    var wp = Number(p.wholesale_price || Math.round(rp * 0.7));
                                    var resPrice = Number(p.reseller_price || Math.round(rp * 0.85));
                                    var custRaw = Number(p.raw_customer_price || 0);
                                    var saleDisc = Number(p.sale_discount || 0);
                                    var img = firstPhoto(p);
                                    var thumbHtml = img
                                        ? '<img src="' +
                                          esc(img) +
                                          '" alt="' +
                                          esc(title) +
                                          '" style="width:38px;height:38px;object-fit:cover;border-radius:4px;border:1px solid rgba(212,175,55,0.45);" onerror="this.src=\'/assets/images/no-image.svg\';">'
                                        : '<img src="/assets/images/no-image.svg" alt="" style="width:38px;height:38px;object-fit:contain;border-radius:4px;border:1px dashed #cbd5e1;padding:4px;opacity:0.6;">';
                                    var ratingVal = (p.rating != null ? Number(p.rating) : 4.8).toFixed(1);
                                    var revCnt = Number(p.reviews_count || 0);
                                    var dateTxt = String(p.updated_at || p.created_at || '').slice(0, 10) || '—';
                                    var qeCall =
                                        'openProductQuickEdit(' +
                                        pid +
                                        ", '" +
                                        escJs(title) +
                                        "', '" +
                                        escJs(sku) +
                                        "', " +
                                        rp +
                                        ', ' +
                                        custRaw +
                                        ', ' +
                                        saleDisc +
                                        ', ' +
                                        wp +
                                        ', ' +
                                        qty +
                                        ", '" +
                                        escJs(catName) +
                                        "', '" +
                                        escJs(st) +
                                        "'); return false;";
                                    var starSvg =
                                        '<svg viewBox="0 0 24 24" width="14" height="14" fill="' +
                                        (isFeat ? '#D4AF37' : 'none') +
                                        '" stroke="' +
                                        (isFeat ? '#B8860B' : '#9ca3af') +
                                        '" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';
                                    var tagsHtml =
                                        '<span style="display:inline-block;background:#FAF5E8;border:1px solid #D4AF37;color:#8A681F;padding:2px 7px;border-radius:10px;font-size:10.5px;font-weight:700;">' +
                                        esc(catName) +
                                        '</span>';
                                    if (p.subcategory)
                                        tagsHtml +=
                                            '<span style="display:block;font-size:10px;color:#646970;margin-top:2px;">' +
                                            esc(p.subcategory) +
                                            '</span>';
                                    var rowDomId = 'row-prod-' + pid;
                                    return (
                                        '<tr id="' +
                                        rowDomId +
                                        '" data-cat="' +
                                        esc(catName) +
                                        '" data-brand="' +
                                        esc(brandName) +
                                        '" data-stock="' +
                                        esc(stockAttr) +
                                        '" data-stock-qty="' +
                                        qty +
                                        '" data-wholesale="' +
                                        wp +
                                        '" data-status="' +
                                        esc(statusAttr) +
                                        '" data-featured="' +
                                        (isFeat ? '1' : '0') +
                                        '" data-bestseller="' +
                                        (isBest ? '1' : '0') +
                                        '" data-new-arrival="' +
                                        (isNew ? '1' : '0') +
                                        '" style="border-bottom:1px solid #f0f0f1; transition:background 0.15s;">' +
                                        '<th class="check-column" style="text-align:center;"><input type="checkbox" class="wp-row-check" value="' +
                                        pid +
                                        '" style="cursor:pointer;width:14px;height:14px;"></th>' +
                                        '<td class="column-thumb">' +
                                        thumbHtml +
                                        '</td>' +
                                        '<td class="column-name"><strong style="display:block;"><a class="row-title" href="/admin/products/edit.php?id=' +
                                        pid +
                                        '" style="color:#181512;font-weight:700;text-decoration:none;">' +
                                        esc(title) +
                                        '</a>' +
                                        (isDraft ? ' <span style="font-size:10px;color:#64748B;">— Draft</span>' : '') +
                                        '</strong>' +
                                        '<div class="row-actions" style="font-size:11px;margin-top:3px;color:#64748B;"><span>ID: ' +
                                        pid +
                                        '</span> | <a href="/admin/products/edit.php?id=' +
                                        pid +
                                        '">Edit</a> | <a href="#" onclick="' +
                                        qeCall +
                                        '">Quick Edit</a> | <a href="#" onclick="duplicateProductRow(\'' +
                                        rowDomId +
                                        '\'); return false;">Duplicate</a> | <a href="/admin/products/view.php?id=' +
                                        pid +
                                        '">View</a> | <a href="#" onclick="' +
                                        (isDraft ? 'restoreProductRow' : 'archiveProductRow') +
                                        '(\'' +
                                        rowDomId +
                                        "', '" +
                                        escJs(title) +
                                        '\'); return false;" style="color:' +
                                        (isDraft ? '#15803D' : '#92400E') +
                                        ';font-weight:600;">' +
                                        (isDraft ? 'Publish' : 'Archive') +
                                        '</a> | <a href="#" onclick="trashProductRow(\'' +
                                        rowDomId +
                                        "', '" +
                                        escJs(title) +
                                        '\'); return false;" style="color:#b32d2e;">Trash</a></div></td>' +
                                        '<td class="column-sku"><code>' +
                                        esc(sku) +
                                        '</code></td>' +
                                        '<td class="column-stock">' +
                                        stockBadge +
                                        '</td>' +
                                        '<td class="column-price"><strong style="color:#181512;">' +
                                        moneyInr(rp) +
                                        '</strong>' +
                                        (mrp > rp
                                            ? ' <del style="color:#94a3b8;font-size:10.5px;">' +
                                              moneyInr(mrp) +
                                              '</del>'
                                            : '') +
                                        '<div style="font-size:10.5px;color:#8A681F;font-weight:600;">Whl: ' +
                                        moneyInr(wp) +
                                        ' &bull; Res: ' +
                                        moneyInr(resPrice) +
                                        '</div></td>' +
                                        '<td class="column-categories">' +
                                        tagsHtml +
                                        '</td>' +
                                        '<td class="column-brand">' +
                                        esc(brandName) +
                                        '</td>' +
                                        '<td class="column-rating" style="font-size:11px;"><strong style="color:#181512;">' +
                                        ratingVal +
                                        '</strong> <span style="color:#646970;">(' +
                                        revCnt +
                                        ')</span></td>' +
                                        '<td class="column-featured" style="text-align:center;"><button type="button" class="wp-star-btn' +
                                        (isFeat ? ' active' : '') +
                                        '" onclick="toggleFeaturedProduct(this, \'' +
                                        rowDomId +
                                        "', '" +
                                        escJs(title) +
                                        '\')" title="Toggle Featured" style="background:none;border:none;cursor:pointer;padding:2px;">' +
                                        starSvg +
                                        '</button></td>' +
                                        '<td class="column-date" style="font-size:11px;"><strong>' +
                                        esc(isDraft ? 'Draft' : 'Published') +
                                        '</strong><br><span style="color:#646970;">' +
                                        esc(dateTxt) +
                                        '</span></td>' +
                                        '</tr>'
                                    );
                                })
                                .join('');
                        }
                    }

                    var gridEl = document.getElementById('productGridView');
                    if (gridEl) {
                        if (!prods.length) {
                            gridEl.innerHTML =
                                '<div style="grid-column:1/-1;padding:28px;text-align:center;color:#64748B;">No products available in catalog.</div>';
                        } else {
                            gridEl.innerHTML = prods
                                .map(function (p) {
                                    var pid = Number(p.id);
                                    var title = String(p.title || 'Product');
                                    var sku = String(p.sku || 'DT-' + pid);
                                    var wp = Number(p.wholesale_price || 0);
                                    var rp = Number(p.retail_price || 0);
                                    var mrp = Number(p.mrp || rp);
                                    var qty = Number(p.stock_qty || 0);
                                    var isBest = Number(p.is_bestseller || 0) === 1 || p.is_bestseller === true;
                                    var isFeat = Number(p.is_featured || 0) === 1 || p.is_featured === true;
                                    var img = firstPhoto(p);
                                    var badgeTop = isBest
                                        ? '<span class="dt-ws-badge-top">Best Seller</span>'
                                        : isFeat
                                          ? '<span class="dt-ws-badge-top">Featured</span>'
                                          : '';
                                    var imgTag = img
                                        ? '<img src="' +
                                          esc(img) +
                                          '" alt="' +
                                          esc(title) +
                                          '" class="dt-ws-card-img" onerror="this.src=\'/assets/images/no-image.svg\';">'
                                        : '<img src="/assets/images/no-image.svg" alt="' +
                                          esc(title) +
                                          '" class="dt-ws-card-img" style="object-fit:contain;padding:26px;opacity:0.55;">';
                                    return (
                                        '<div id="card-prod-' +
                                        pid +
                                        '" class="dt-ws-card">' +
                                        '<div class="dt-ws-img-wrap" style="position:relative;">' +
                                        badgeTop +
                                        imgTag +
                                        '</div>' +
                                        '<div style="padding:12px;display:flex;flex-direction:column;justify-content:space-between;flex:1;">' +
                                        '<div><div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:4px;"><span class="adm-badge gold" style="font-size:10px;font-weight:800;">' +
                                        esc(sku) +
                                        '</span><span style="font-size:10.5px;font-weight:700;color:' +
                                        (qty > 5 ? '#15803D' : '#B45309') +
                                        ';">' +
                                        qty +
                                        ' pcs</span></div>' +
                                        '<strong style="font-size:13px;color:#181512;display:block;margin-bottom:6px;line-height:1.3;">' +
                                        esc(title) +
                                        '</strong>' +
                                        '<div style="background:#FAF5E8;border:1px solid rgba(212,175,55,0.4);border-radius:6px;padding:6px 8px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;">' +
                                        '<div><strong style="font-size:13.5px;color:#8A681F;">' +
                                        moneyInr(wp) +
                                        '/pc</strong><span style="display:block;font-size:10px;color:#646970;">Wholesale</span></div>' +
                                        '<div style="text-align:right;"><strong style="font-size:12px;color:#181512;">' +
                                        moneyInr(rp) +
                                        '</strong>' +
                                        (mrp > rp
                                            ? '<del style="display:block;font-size:10px;color:#94a3b8;">' +
                                              moneyInr(mrp) +
                                              '</del>'
                                            : '') +
                                        '</div>' +
                                        '</div></div>' +
                                        '<div style="display:flex;gap:6px;padding-top:8px;border-top:1px solid #f1f5f9;">' +
                                        '<a href="/admin/products/edit.php?id=' +
                                        pid +
                                        '" class="wp-button" style="flex:1;height:28px;font-size:11px;font-weight:700;text-decoration:none;justify-content:center;background:#FAF5E8;border:1px solid #D4AF37;color:#8A681F;">Edit</a>' +
                                        '<a href="/admin/products/view.php?id=' +
                                        pid +
                                        '" class="wp-button" style="flex:1;height:28px;font-size:11px;font-weight:700;text-decoration:none;justify-content:center;background:#EFF6FF;border:1px solid #93C5FD;color:#1D4ED8;">View</a>' +
                                        '<button type="button" class="wp-button" onclick="shareProductWhatsApp(\'' +
                                        escJs(title) +
                                        "', '" +
                                        escJs(sku) +
                                        "', '" +
                                        moneyInr(wp) +
                                        '\')" style="height:28px;padding:0 9px;background:#DCFCE7;border:1px solid #86EFAC;color:#15803D;font-size:11px;font-weight:700;">WA</button>' +
                                        '</div></div></div>'
                                    );
                                })
                                .join('');
                        }
                    }

                    // Apply query filters (?category=, ?brand=, ?status=, ?s=) if present in URL
                    var uCat = qParam('category') || qParam('cat');
                    var uBrand = qParam('brand');
                    var uStatus = qParam('status');
                    var uSearch = qParam('s') || qParam('q');
                    if (uCat) {
                        var cf = document.getElementById('wpCategoryFilter');
                        if (cf) cf.value = uCat;
                    }
                    if (uBrand) {
                        var bf = document.getElementById('wpBrandFilter');
                        if (bf) bf.value = uBrand;
                    }
                    if (uSearch) {
                        var si = document.getElementById('wpSearchInput') || document.getElementById('wpProductSearchInput');
                        if (si) si.value = uSearch;
                    }
                    if ((uCat || uBrand) && typeof window.applyWpFilters === 'function') window.applyWpFilters();
                    else if (uStatus && typeof window.filterWpProducts === 'function')
                        window.filterWpProducts(uStatus, null);
                    else if (uSearch && typeof window.searchWpProducts === 'function') window.searchWpProducts(uSearch);
                })
                .catch(function () {});
            };
            window.dtReloadProductsHub = loadProductsHub;
            loadProductsHub();
            return;
        }

        // 2. Add & Edit Product Form (/admin/products/add.php, /admin/products/edit.php)
        if (cleanPath === '/admin/products/add.php' || cleanPath === '/admin/products/edit.php') {
            var isEditPage = cleanPath === '/admin/products/edit.php';
            var pid = parseInt(qParam('id') || qParam('cloned_from') || '0', 10);
            var isClone = cleanPath === '/admin/products/add.php' && !!qParam('cloned_from');

            function nzPrice(v) {
                var n = Number(v);
                return isFinite(n) && n > 0 ? n : '';
            }

            var catReq = apiJson('/api/categories.php?all=1').catch(function () {
                return { categories: [], subcategories: [] };
            });
            var prodReq =
                pid > 0
                    ? apiJson('/api/products.php?id=' + pid).catch(function () {
                          return null;
                      })
                    : Promise.resolve(null);

            Promise.all([catReq, prodReq])
                .then(function (pair) {
                    var taxData = pair[0] || {};
                    var cats = Array.isArray(taxData.categories) ? taxData.categories : [];
                    var subs = Array.isArray(taxData.subcategories) ? taxData.subcategories : [];
                    var prod = pair[1] && pair[1].product ? pair[1].product : null;

                    if (isEditPage && !prod) {
                        window.DT_PRODUCT = { primary_image: '', gallery: [], videos: [], embeds: [], variants: [] };
                        if (typeof window.dtPrefillMedia === 'function') {
                            window.dtPrefillMedia(window.DT_PRODUCT);
                        }
                        if (typeof window.dtPrefillVariants === 'function') {
                            window.dtPrefillVariants([]);
                        }
                        document.title = "Product Not Found — DT Brand's Admin";
                        var mainEl = document.querySelector('main.adm-content') || document.querySelector('.adm-main');
                        if (mainEl) {
                            mainEl.innerHTML =
                                '<div style="max-width:560px;margin:60px auto;padding:24px;border:1.5px solid #D4AF37;border-radius:10px;background:#fff;box-shadow:0 4px 16px rgba(0,0,0,0.06);">' +
                                '<h1 style="font-size:18px;font-weight:800;color:#111827;margin:0 0 8px;">Product not found</h1>' +
                                '<p style="font-size:13px;color:#64748B;margin:0 0 16px;">No product exists with ID ' +
                                esc(String(pid || 0)) +
                                '. Nothing was loaded, so nothing can be overwritten.</p>' +
                                '<a href="/admin/products/" class="wp-button adm-btn-pale" style="text-decoration:none;">' +
                                '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>' +
                                '<span>Back to Catalogue</span></a></div>';
                        }
                        return;
                    }

                    var catSel = document.getElementById('pFormCat');
                    if (catSel && cats.length) {
                        var prevCat = catSel.value;
                        catSel.innerHTML =
                            '<option value="">\u2014 Not chosen yet \u2014</option>' +
                            cats
                                .map(function (c) {
                                    return (
                                        '<option value="' +
                                        esc(c.name) +
                                        '" data-id="' +
                                        Number(c.id) +
                                        '">' +
                                        esc(c.name) +
                                        '</option>'
                                    );
                                })
                                .join('');
                        if (prevCat && !prod) catSel.value = prevCat;
                        setById('dtCatCountBadge', String(cats.length));
                    }
                    var quickParent = document.getElementById('dtQuickSubCatParent');
                    if (quickParent && cats.length) {
                        quickParent.innerHTML = cats
                            .map(function (c) {
                                return (
                                    '<option value="' +
                                    esc(c.name) +
                                    '" data-id="' +
                                    Number(c.id || 0) +
                                    '">' +
                                    esc(c.name) +
                                    '</option>'
                                );
                            })
                            .join('');
                    }
                    var subSel = document.getElementById('pFormSubCat');
                    if (subSel) {
                        var prevSub = subSel.value;
                        subSel.innerHTML =
                            '<option value="">\u2014 None / Choose Subcategory \u2014</option>' +
                            subs
                                .map(function (s) {
                                    var parentCatName = String(s.category_name || s.parent_name || '');
                                    return (
                                        '<option value="' +
                                        esc(s.name) +
                                        '" data-cat="' +
                                        esc(parentCatName.toLowerCase()) +
                                        '" data-cat-id="' +
                                        Number(s.category_id || 0) +
                                        '" data-id="' +
                                        Number(s.id || 0) +
                                        '">' +
                                        esc(s.name) +
                                        (parentCatName ? ' (' + esc(parentCatName) + ')' : '') +
                                        '</option>'
                                    );
                                })
                                .join('');
                        if (prevSub && !prod) subSel.value = prevSub;
                        setById('dtSubCatCountBadge', String(subs.length));
                    }

                    window.DT_ALL_SUBCATEGORIES = subs;
                    if (!prod && typeof window.dtFilterSubcategoriesByCategory === 'function') {
                        window.DT_CURRENT_SUBCAT = '';
                        window.dtFilterSubcategoriesByCategory(catSel ? catSel.value : '', prevSub || '');
                    }

                    if (prod) {
                        if (!isClone && isEditPage) {
                            setValById('pFormId', prod.id);
                            document.title = 'Edit Product: ' + (prod.title || 'Product') + " — DT Brand's Admin";
                            var skuPill = document.querySelector('.wp-heading-wrap .wp-page-title-action.gold');
                            if (skuPill) skuPill.textContent = 'SKU: ' + (prod.sku || 'DT-' + prod.id);
                            document.querySelectorAll('.wp-heading-wrap a[href*="/product.php"]').forEach(function (a) {
                                a.setAttribute('href', '/product.php?id=' + Number(prod.id));
                            });
                            document.querySelectorAll('[data-dt-save]').forEach(function (btn) {
                                var isDraftBtn = btn.getAttribute('data-dt-save') === 'draft';
                                btn.setAttribute(
                                    'onclick',
                                    'window.saveProductToDatabase && window.saveProductToDatabase(' +
                                        (isDraftBtn ? 'true' : 'false') +
                                        ', ' +
                                        Number(prod.id) +
                                        ')'
                                );
                            });
                        } else if (isClone) {
                            setValById('pFormId', '');
                        }

                        if (typeof window.dtOnSellingTypeChange === 'function') {
                            window.dtOnSellingTypeChange(prod.selling_type || 'single_piece');
                        }

                        setValById('pFormVersion', String(Number(prod.version || 1)));
                        setValById('pFormName', isClone ? (prod.title || '') + ' (Copy)' : prod.title || '');
                        setValById('pFormSku', isClone ? (prod.sku || '') + '-COPY' : prod.sku || '');
                        setValById('pFormOccasion', prod.occasion || '');
                        setValById('pFormFabric', prod.fabric || '');
                        setValById('pFormWeave', prod.weave || '');
                        setValById('pFormDesc', prod.description || '');

                        if (catSel) {
                            var matchCat = cats.find(function (c) {
                                return (
                                    (prod.category_id && Number(c.id) === Number(prod.category_id)) ||
                                    (prod.category_name &&
                                        String(c.name).toLowerCase() === String(prod.category_name).toLowerCase())
                                );
                            });
                            var targetCatName = matchCat ? matchCat.name : prod.category_name || '';
                            if (targetCatName && !matchCat) {
                                catSel.add(
                                    new Option(targetCatName + ' (Current category)', targetCatName, true, true)
                                );
                            }
                            catSel.value = targetCatName;
                        }
                        window.DT_CURRENT_SUBCAT = prod.subcategory || '';
                        if (typeof window.dtOnCategoryChanged === 'function') window.dtOnCategoryChanged();
                        if (typeof window.dtFilterSubcategoriesByCategory === 'function') {
                            window.dtFilterSubcategoriesByCategory(catSel ? catSel.value : '', prod.subcategory || '');
                        }
                        if (subSel) subSel.value = prod.subcategory || '';

                        setValById('pFormStock', prod.stock_qty != null ? prod.stock_qty : 0);
                        setValById('pFormStockStatus', prod.status || 'in_stock');
                        setValById('pFormBadge', prod.badge || '');
                        var featEl = document.getElementById('pFormFeatured');
                        if (featEl) featEl.checked = Number(prod.is_featured || 0) === 1 || prod.is_featured === true;
                        var bestEl = document.getElementById('pFormBestseller');
                        if (bestEl)
                            bestEl.checked = Number(prod.is_bestseller || 0) === 1 || prod.is_bestseller === true;
                        var newArrEl = document.getElementById('pFormNewArrival');
                        if (newArrEl)
                            newArrEl.checked =
                                Number(prod.is_new_arrival || 0) === 1 || prod.is_new_arrival === true;

                        setValById('pFormRetail', nzPrice(prod.retail_price));
                        setValById(
                            'pFormCustomerPrice',
                            nzPrice(prod.raw_customer_price != null ? prod.raw_customer_price : prod.customer_price)
                        );
                        setValById('pFormCustomerSalePrice', nzPrice(prod.customer_sale_price));
                        setValById('pFormRetailerSalePrice', nzPrice(prod.retailer_sale_price));
                        setValById(
                            'pFormSalePrice',
                            nzPrice(prod.sale_discount != null ? prod.sale_discount : prod.sale_price)
                        );
                        setValById('pFormResellerPrice', nzPrice(prod.reseller_price));
                        setValById('pFormResellerSalePrice', nzPrice(prod.reseller_sale_price));
                        setValById('pFormWholesalePrice', nzPrice(prod.wholesale_price));
                        setValById('pFormWholesaleSalePrice', nzPrice(prod.wholesale_sale_price));
                        setValById('pFormFullSetRetailerPrice', nzPrice(prod.full_set_retailer_price));
                        setValById('pFormFullSetRetailerSalePrice', nzPrice(prod.full_set_retailer_sale_price));
                        setValById('pFormFullSetWholesalePrice', nzPrice(prod.full_set_wholesale_price));
                        setValById('pFormFullSetWholesaleSalePrice', nzPrice(prod.full_set_wholesale_sale_price));
                        setValById('pFormMoqSingle', prod.moq_single != null ? prod.moq_single : '');
                        setValById('pFormMoqHalf', prod.moq_half_set != null ? prod.moq_half_set : '');
                        setValById('pFormMoqFull', prod.moq_full_set != null ? prod.moq_full_set : '');
                        setValById('pFormMoqBale', prod.moq_master_bale != null ? prod.moq_master_bale : '');

                        setValById('pFormBlouse', prod.blouse_piece || '');
                        setValById('pFormPallu', prod.pallu_style || '');
                        setValById('pFormZari', prod.zari_type || '');
                        setValById('pFormSlug', isClone ? '' : prod.slug || '');

                        var mediaData = {
                            primary_image: pImg(prod.primary_image),
                            gallery: Array.isArray(prod.gallery) ? prod.gallery : [],
                            videos: Array.isArray(prod.videos) ? prod.videos : [],
                            embeds: Array.isArray(prod.embeds) ? prod.embeds : [],
                        };
                        window.DT_PRODUCT = Object.assign({}, mediaData, {
                            variants: Array.isArray(prod.variants) ? prod.variants : [],
                        });
                        if (typeof window.dtPrefillMedia === 'function') {
                            window.dtPrefillMedia(mediaData);
                        }
                        if (typeof window.dtPrefillVariants === 'function') {
                            window.dtPrefillVariants(prod.variants || []);
                        }
                        if (typeof window.calcPricePreview === 'function') window.calcPricePreview();
                        if (typeof window.updateGoogleSeoPreview === 'function') window.updateGoogleSeoPreview();
                    }
                })
                .catch(function () {});
            return;
        }

        // 3. Product View & Analytics (/admin/products/view.php?id=N)
        if (cleanPath === '/admin/products/view.php') {
            var vPid = parseInt(qParam('id') || '1', 10) || 1;
            apiJson('/api/products.php?id=' + vPid)
                .then(function (data) {
                    var p = data && data.product;
                    if (!p) return;
                    document.title = (p.title || 'Product') + " — DT Brand's Admin";
                    setById('viewProdHeadingTitle', p.title || 'Untitled Product');
                    var stBadge = document.getElementById('viewProdStatusBadge');
                    if (stBadge) {
                        var st = String(p.status || 'in_stock').toLowerCase();
                        stBadge.textContent =
                            st === 'draft' ? 'Draft' : Number(p.stock_qty || 0) <= 0 ? 'Out of stock' : 'Published';
                        stBadge.className =
                            'adm-badge ' + (st === 'draft' || Number(p.stock_qty || 0) <= 0 ? 'warning' : 'success');
                    }
                    var waBtn = document.getElementById('viewProdWaBtn');
                    if (waBtn) waBtn.setAttribute('onclick', 'window.shareProductWhatsApp(' + Number(p.id) + ')');
                    var dupBtn = document.getElementById('viewProdDuplicateBtn');
                    if (dupBtn) dupBtn.setAttribute('onclick', 'window.duplicateViewProduct(' + Number(p.id) + ')');
                    var archBtn = document.getElementById('viewProdArchiveBtn');
                    if (archBtn) archBtn.setAttribute('onclick', 'window.archiveProduct(' + Number(p.id) + ')');
                    var editLink = document.getElementById('viewProdEditLink');
                    if (editLink) editLink.setAttribute('href', '/admin/products/edit.php?id=' + Number(p.id));
                    window.DT_VIEW_PRODUCT = p;
                    window.shareProductWhatsApp = function () {
                        var title = p.title || 'Product';
                        var sku = p.sku || '';
                        var wp = Number(p.wholesale_price || p.retail_price || 0);
                        var price = wp > 0 ? moneyInr(wp) + ' Wholesale' : 'Factory Rate';
                        if (window.DTProducts && typeof window.DTProducts.shareWhatsApp === 'function') {
                            window.DTProducts.shareWhatsApp(title, sku, price);
                        } else {
                            var msg = encodeURIComponent(
                                "*DT Brand's Wholesale:* " + title + ' (' + sku + ') - ' + price
                            );
                            window.open('https://wa.me/917046363528?text=' + msg, '_blank', 'noopener');
                        }
                    };

                    var ana = p.analytics || {};
                    document.querySelectorAll('.dt-analytics-kpi-grid > div').forEach(function (card) {
                        var lbl = (card.querySelector('.dt-ana-lbl') || {}).textContent || '';
                        var valEl = card.querySelector('.dt-ana-val');
                        if (!valEl) return;
                        if (lbl.indexOf('Units Sold') !== -1)
                            valEl.textContent = Number(ana.sold_qty || 0).toLocaleString('en-IN') + ' pcs';
                        else if (lbl.indexOf('Total Revenue') !== -1)
                            valEl.textContent = moneyInr(ana.total_revenue || 0);
                        else if (lbl.indexOf('Estimated Profit') !== -1)
                            valEl.textContent = moneyInr(ana.est_profit || 0);
                        else if (lbl.indexOf('Carts') !== -1)
                            valEl.textContent = Number(ana.in_carts || 0).toLocaleString('en-IN');
                        else if (lbl.indexOf('Wishlist') !== -1)
                            valEl.textContent = Number(ana.wish_saves || 0).toLocaleString('en-IN');
                    });

                    var previewImg = document.querySelector('.adm-content img[style*="height:260px"]');
                    if (previewImg) {
                        var pUrl = firstPhoto(p);
                        if (pUrl) {
                            previewImg.src = pUrl;
                            previewImg.alt = p.title || '';
                            previewImg.style.objectFit = 'cover';
                            previewImg.style.padding = '0';
                            previewImg.style.opacity = '1';
                        } else {
                            previewImg.src = '/assets/images/no-image.svg';
                            previewImg.style.objectFit = 'contain';
                            previewImg.style.padding = '40px';
                            previewImg.style.opacity = '0.55';
                        }
                    }

                    var specTable = document.querySelector('.adm-content table');
                    if (specTable) {
                        var specs = [
                            ['SKU code', '<code>' + esc(p.sku || '—') + '</code>'],
                            ['Slug', '<code>' + esc(p.slug || '—') + '</code>'],
                            [
                                'Category',
                                esc(p.category_name || '—') + (p.subcategory ? ' / ' + esc(p.subcategory) : ''),
                            ],
                            ['Brand', esc(p.brand || "DT Brand's")],
                            ['Fabric & Weave', esc([p.fabric, p.weave].filter(Boolean).join(' • ') || '—')],
                            ['Blouse & Pallu', esc([p.blouse_piece, p.pallu_style].filter(Boolean).join(' • ') || '—')],
                            ['Zari & Occasion', esc([p.zari_type, p.occasion].filter(Boolean).join(' • ') || '—')],
                            [
                                'Retail / MRP',
                                moneyInr(p.retail_price || 0) +
                                    (Number(p.mrp || 0) > Number(p.retail_price || 0)
                                        ? ' (MRP ' + moneyInr(p.mrp) + ')'
                                        : ''),
                            ],
                            [
                                'Wholesale / Reseller',
                                moneyInr(p.wholesale_price || 0) +
                                    '/pc &bull; Reseller ' +
                                    moneyInr(p.reseller_price || 0),
                            ],
                            ['Depot Stock', Number(p.stock_qty || 0) + ' pcs (' + esc(p.status || 'in_stock') + ')'],
                        ];
                        specTable.innerHTML = specs
                            .map(function (row) {
                                return (
                                    '<tr style="border-bottom:1px solid #f0f0f1;"><td style="padding:8px 6px;color:#646970;font-weight:600;width:40%;">' +
                                    row[0] +
                                    '</td><td style="padding:8px 6px;color:#181512;font-weight:700;">' +
                                    row[1] +
                                    '</td></tr>'
                                );
                            })
                            .join('');
                    }
                })
                .catch(function () {});
            return;
        }

        // 4. Curated Catalog Lists (Featured, Best Sellers, New Arrivals)
        var isFeaturedPage = cleanPath.indexOf('/admin/products/featured') === 0;
        var isBestPage = cleanPath.indexOf('/admin/products/best-sellers') === 0;
        var isNewArrPage = cleanPath.indexOf('/admin/products/new-arrivals') === 0;
        if (isFeaturedPage || isBestPage || isNewArrPage) {
            Promise.all([
                apiJson('/api/products.php?include_drafts=1'),
                apiJson('/api/categories.php?all=1').catch(function () {
                    return { categories: [] };
                }),
            ])
                .then(function (pair) {
                    var all = pair[0] && Array.isArray(pair[0].products) ? pair[0].products.slice() : [];
                    all.sort(function (a, b) {
                        var tA = Date.parse(String((a && a.created_at) || '').replace(' ', 'T')) || 0;
                        var tB = Date.parse(String((b && b.created_at) || '').replace(' ', 'T')) || 0;
                        return tB - tA || Number((b && b.id) || 0) - Number((a && a.id) || 0);
                    });
                    var cats = pair[1] && Array.isArray(pair[1].categories) ? pair[1].categories : [];
                    syncAllProductsBadges(all.length);

                    var filtered = all.filter(function (p) {
                        if (isFeaturedPage) return Number(p.is_featured || 0) === 1 || p.is_featured === true;
                        if (isBestPage)
                            return (
                                Number(p.is_bestseller || 0) === 1 ||
                                p.is_bestseller === true ||
                                Number(p.rating || 0) >= 4.9
                            );
                        var isFlagNew = Number(p.is_new_arrival || 0) === 1 || p.is_new_arrival === true;
                        var isBadgeNew = /new/i.test(String(p.badge || ''));
                        var cTs = Date.parse(String(p.created_at || '').replace(' ', 'T')) || 0;
                        var isRecent = cTs > 0 && Date.now() - cTs <= 30 * 86400000;
                        return isFlagNew || isBadgeNew || isRecent;
                    });

                    var catSel = document.getElementById('categoryFilter');
                    if (catSel && cats.length) {
                        var prev = catSel.value;
                        catSel.innerHTML =
                            '<option value="">All Categories</option>' +
                            cats
                                .map(function (c) {
                                    return '<option value="' + esc(c.name) + '">' + esc(c.name) + '</option>';
                                })
                                .join('');
                        if (prev) catSel.value = prev;
                    }

                    var totVal = 0;
                    var totUnits = 0;
                    var catSet = {};
                    filtered.forEach(function (p) {
                        var q = Number(p.stock_qty || 0);
                        totUnits += q;
                        totVal += q * Number(p.wholesale_price || p.retail_price || 0);
                        if (p.category_name) catSet[p.category_name] = true;
                    });
                    var kpiVals = document.querySelectorAll('.dt-kpi-card div[style*="font-weight:800"]');
                    if (kpiVals.length >= 4) {
                        kpiVals[0].textContent = filtered.length + ' Products';
                        kpiVals[1].textContent = valShort(totVal);
                        kpiVals[2].textContent = totUnits.toLocaleString('en-IN') + ' Units';
                        kpiVals[3].textContent = Object.keys(catSet).length + ' Categories';
                    }

                    var tbody = document.getElementById('curatedTableBody');
                    if (tbody) {
                        if (!filtered.length) {
                            tbody.innerHTML =
                                '<tr><td colspan="7" style="padding:28px;text-align:center;color:#64748B;">No product qualifies for this list yet.</td></tr>';
                        } else {
                            tbody.innerHTML = filtered
                                .map(function (p) {
                                    var pid = Number(p.id);
                                    var img = firstPhoto(p) || '/assets/images/no-image.svg';
                                    var qty = Number(p.stock_qty || 0);
                                    var wp = Number(p.wholesale_price || 0);
                                    var rp = Number(p.retail_price || 0);
                                    var st = String(p.status || 'in_stock');
                                    var stOk = st === 'in_stock' || st === 'low_stock';
                                    return (
                                        '<tr data-cat="' +
                                        esc(p.category_name || '') +
                                        '" style="border-bottom:1px solid #f0f0f1;">' +
                                        '<td style="text-align:center;padding:10px 8px;"><input type="checkbox" class="curated-row-check" value="' +
                                        pid +
                                        '" style="cursor:pointer;"></td>' +
                                        '<td style="padding:8px 10px;"><div style="display:flex;align-items:center;gap:10px;"><img src="' +
                                        esc(img) +
                                        '" style="width:42px;height:42px;object-fit:' +
                                        (firstPhoto(p) ? 'cover' : 'contain') +
                                        ';border-radius:4px;border:1px solid #D4AF37;" onerror="this.src=\'/assets/images/no-image.svg\';"><div><a href="/admin/products/edit.php?id=' +
                                        pid +
                                        '" style="font-weight:700;color:#181512;text-decoration:none;display:block;">' +
                                        esc(p.title) +
                                        '</a><code style="font-size:11px;color:#8A681F;">' +
                                        esc(p.sku || '—') +
                                        '</code></div></div></td>' +
                                        '<td style="padding:10px 10px;"><span class="adm-badge" style="background:#FAF5E8;border:1px solid #D4AF37;color:#8A681F;font-size:11px;">' +
                                        esc(p.category_name || '—') +
                                        '</span></td>' +
                                        '<td style="padding:10px 10px;"><strong style="color:#181512;">' +
                                        (rp > 0 ? moneyInr(rp) : 'not set') +
                                        '</strong></td>' +
                                        '<td style="padding:10px 10px;"><strong style="color:#8A681F;">' +
                                        (wp > 0 ? moneyInr(wp) + '/pc' : 'not set') +
                                        '</strong><span style="display:block;font-size:10px;color:#15803D;font-weight:700;">MOQ: ' +
                                        Number(p.moq_single || 1) +
                                        ' pc</span></td>' +
                                        '<td style="padding:10px 10px;"><span class="adm-badge" style="background:' +
                                        (stOk ? '#DCFCE7' : '#FEF2F2') +
                                        ';color:' +
                                        (stOk ? '#15803D' : '#DC2626') +
                                        ';font-weight:700;font-size:11px;padding:3px 8px;border-radius:12px;">' +
                                        qty +
                                        ' pcs</span></td>' +
                                        '<td style="padding:10px 12px;text-align:right;"><div style="display:flex;gap:4px;justify-content:flex-end;">' +
                                        '<a href="/admin/products/edit.php?id=' +
                                        pid +
                                        '" class="dt-action-pill" style="background:#FAF5E8;border:1px solid #D4AF37;color:#8A681F;">Edit</a>' +
                                        '<a href="/admin/products/view.php?id=' +
                                        pid +
                                        '" class="dt-action-pill" style="background:#EFF6FF;border:1px solid #93C5FD;color:#1D4ED8;">View</a>' +
                                        '<button type="button" class="dt-action-pill" onclick="window.shareProductWhatsApp(' +
                                        pid +
                                        ')" style="background:#DCFCE7;border:1px solid #86EFAC;color:#15803D;">WA</button>' +
                                        '</div></td></tr>'
                                    );
                                })
                                .join('');
                        }
                    }
                    var cGrid = document.getElementById('curatedGridView');
                    if (cGrid) {
                        cGrid.innerHTML = filtered.length
                            ? filtered
                                  .map(function (p) {
                                      var pid = Number(p.id);
                                      var hasImg = !!firstPhoto(p);
                                      var img = firstPhoto(p) || '/assets/images/no-image.svg';
                                      var wp = Number(p.wholesale_price || 0);
                                      var rp = Number(p.retail_price || 0);
                                      var mrp = Number(p.mrp || rp);
                                      return (
                                          '<div class="dt-ws-card"><img src="' +
                                          esc(img) +
                                          '" class="dt-ws-card-img" style="object-fit:' +
                                          (hasImg ? 'cover' : 'contain') +
                                          ';" onerror="this.src=\'/assets/images/no-image.svg\';"><div style="padding:12px;display:flex;flex-direction:column;justify-content:space-between;flex:1;"><div><div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span class="adm-badge gold" style="font-size:10px;">' +
                                          esc(p.sku || 'No SKU') +
                                          '</span>' +
                                          (p.fabric
                                              ? '<span class="adm-badge" style="background:#FAF5E8;border:1px solid #D4AF37;color:#8A681F;font-size:10px;">' +
                                                esc(p.fabric) +
                                                '</span>'
                                              : '') +
                                          '</div><strong style="font-size:13px;color:#181512;display:block;margin-bottom:6px;">' +
                                          esc(p.title) +
                                          '</strong><div style="background:#FAF5E8;border:1px solid rgba(212,175,55,0.4);border-radius:6px;padding:6px 8px;margin-bottom:8px;display:flex;justify-content:space-between;"><div><strong style="font-size:13.5px;color:#8A681F;">' +
                                          (wp > 0 ? moneyInr(wp) + '/pc' : 'not set') +
                                          '</strong><span style="display:block;font-size:10px;color:#15803D;">MOQ: ' +
                                          Number(p.moq_single || 1) +
                                          ' pc</span></div><div style="text-align:right;"><strong style="font-size:12px;color:#181512;">' +
                                          (rp > 0 ? moneyInr(rp) : 'not set') +
                                          '</strong>' +
                                          (mrp > rp
                                              ? '<del style="display:block;font-size:10px;color:#8c8f94;">' +
                                                moneyInr(mrp) +
                                                '</del>'
                                              : '') +
                                          '</div></div></div><div style="display:flex;gap:6px;padding-top:8px;border-top:1px solid #f1f5f9;"><a href="/admin/products/edit.php?id=' +
                                          pid +
                                          '" class="dt-action-pill" style="background:#FAF5E8;border:1px solid #D4AF37;color:#8A681F;flex:1;justify-content:center;">Edit</a><a href="/admin/products/view.php?id=' +
                                          pid +
                                          '" class="dt-action-pill" style="background:#EFF6FF;border:1px solid #93C5FD;color:#1D4ED8;flex:1;justify-content:center;">View</a><button type="button" class="dt-action-pill" onclick="window.shareProductWhatsApp(' +
                                          pid +
                                          ')" style="background:#DCFCE7;border:1px solid #86EFAC;color:#15803D;padding:0 8px;">WA</button></div></div></div>'
                                      );
                                  })
                                  .join('')
                            : '<div style="grid-column:1/-1;padding:28px;text-align:center;color:#646970;">No product qualifies for this list yet.</div>';
                    }
                })
                .catch(function () {});
            return;
        }

        // 5. Categories Sub-pages (Index / Edit / View)
        if (cleanPath === '/admin/products/categories' || cleanPath === '/admin/products/categories/index.php') {
            Promise.all([
                apiJson('/api/categories.php?all=1'),
                apiJson('/api/products.php?include_drafts=1').catch(function () {
                    return { products: [] };
                }),
            ])
                .then(function (pair) {
                    var cats = pair[0] && Array.isArray(pair[0].categories) ? pair[0].categories : [];
                    var prods = pair[1] && Array.isArray(pair[1].products) ? pair[1].products : [];
                    window.DT_GLOBAL_PRODS = prods.slice(0, 50).map(function (p) {
                        return {
                            id: Number(p.id),
                            sku: String(p.sku || ''),
                            name: String(p.title || ''),
                            category: String(p.category_name || ''),
                            wholesale_price: Number(p.wholesale_price || 0),
                            retail_price: Number(p.retail_price || 0),
                            stock: Number(p.stock_qty || 0),
                            image: firstPhoto(p) || '/assets/images/no-image.svg',
                        };
                    });
                    syncAllProductsBadges(prods.length);
                    var countForCat = function (c) {
                        var cid = Number(c.id || 0);
                        var cname = String(c.name || '')
                            .trim()
                            .toLowerCase();
                        var cslug = String(c.slug || '')
                            .trim()
                            .toLowerCase();
                        var matches = prods.filter(function (p) {
                            return (
                                (cid > 0 && Number(p.category_id || 0) === cid) ||
                                (cname &&
                                    String(p.category_name || '')
                                        .trim()
                                        .toLowerCase() === cname) ||
                                (cslug &&
                                    String(p.category_slug || '')
                                        .trim()
                                        .toLowerCase() === cslug)
                            );
                        });
                        if (matches.length > 0) return matches.length;
                        return Number(
                            c.live_product_count != null
                                ? c.live_product_count
                                : c.products_count != null
                                  ? c.products_count
                                  : 0
                        );
                    };
                    var emptyCnt = cats.filter(function (c) {
                        return countForCat(c) === 0;
                    }).length;
                    var hiddenCnt = cats.filter(function (c) {
                        return String(c.status || 'active') !== 'active';
                    }).length;
                    var stockUnits = prods.reduce(function (s, p) {
                        return s + Number(p.stock_qty || 0);
                    }, 0);

                    setById('catTotalBadge', cats.length + ' Categories');
                    setById('catAllProdsBtnCount', 'All Products (' + prods.length + ')');
                    setById('catKpiTotal', cats.length + ' Categories');
                    setById('catKpiAssigned', prods.length + ' Products');
                    setById('catKpiEmptyHidden', emptyCnt + ' empty \u00B7 ' + hiddenCnt + ' hidden');
                    setById('catKpiReadyStock', stockUnits.toLocaleString('en-IN') + ' Units');

                    var tbody = document.getElementById('categoriesTableBody');
                    if (tbody) {
                        tbody.innerHTML = cats.length
                            ? cats
                                  .map(function (c) {
                                      var cid = Number(c.id);
                                      var cnt = countForCat(c);
                                      var st =
                                          String(c.status || 'active').toLowerCase() === 'inactive'
                                              ? 'inactive'
                                              : 'active';
                                      var cImg = pImg(c.image);
                                      var thumb = cImg
                                          ? '<img src="' +
                                            esc(cImg) +
                                            '" alt="" style="width:32px;height:32px;object-fit:cover;border-radius:3px;border:1px solid #e2e8f0;display:block;">'
                                          : '<span title="No image set" style="width:32px;height:32px;border-radius:3px;border:1px dashed #c3c4c7;display:flex;align-items:center;justify-content:center;font-size:9px;color:#a7aaad;">none</span>';
                                      var descHtml = c.description
                                          ? esc(c.description)
                                          : '<span style="color:#a7aaad;">No description</span>';
                                      return (
                                          '<tr id="cat-row-' +
                                          cid +
                                          '" data-cat-status="' +
                                          esc(st) +
                                          '" data-cat-count="' +
                                          cnt +
                                          '" data-cat-name="' +
                                          esc(c.name) +
                                          '" data-cat-slug="' +
                                          esc(c.slug) +
                                          '">' +
                                          '<td style="text-align:center;padding:7px 6px;"><input type="checkbox" class="cat-row-check" value="' +
                                          cid +
                                          '" style="cursor:pointer;width:14px;height:14px;"></td>' +
                                          '<td style="padding:7px 6px;">' +
                                          thumb +
                                          '</td>' +
                                          '<td style="padding:7px 10px;"><strong style="font-size:12.5px;color:#181512;"><a href="/admin/products/categories/edit.php?id=' +
                                          cid +
                                          '" style="color:#181512;text-decoration:none;">' +
                                          esc(c.name) +
                                          '</a></strong><div class="wp-row-actions"><a href="/admin/products/categories/edit.php?id=' +
                                          cid +
                                          '" style="color:#8A681F;font-weight:700;text-decoration:none;">Edit</a> <span style="color:#c3c4c7;">|</span> <a href="#" onclick="openQuickEditCat(' +
                                          cid +
                                          '); return false;" style="color:#1D4ED8;font-weight:600;text-decoration:none;">Quick Edit</a> <span style="color:#c3c4c7;">|</span> <a href="#" onclick="dtCatDelete(' +
                                          cid +
                                          '); return false;" style="color:#DC2626;text-decoration:none;">Delete</a> <span style="color:#c3c4c7;">|</span> <a href="/admin/products/categories/view.php?id=' +
                                          cid +
                                          '" style="color:#15803D;font-weight:600;text-decoration:none;">View</a></div></td>' +
                                          '<td style="padding:7px 8px;font-size:11.5px;color:#646970;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
                                          descHtml +
                                          '</td>' +
                                          '<td style="padding:7px 8px;"><code style="background:#FAF5E8;color:#8A681F;padding:1px 5px;border-radius:3px;font-size:11px;font-weight:600;">' +
                                          esc(c.slug) +
                                          '</code></td>' +
                                          '<td style="padding:7px 8px;"><span class="adm-badge" style="background:' +
                                          (st === 'active' ? '#DCFCE7;color:#15803D;' : '#f1f5f9;color:#64748B;') +
                                          'font-size:10px;padding:1px 6px;font-weight:700;">' +
                                          esc(st === 'active' ? 'Active' : 'Hidden') +
                                          '</span></td>' +
                                          '<td style="text-align:right;padding:7px 10px;"><a href="/admin/products/?category=' +
                                          encodeURIComponent(c.name) +
                                          '" class="adm-badge" style="background:' +
                                          (cnt > 0 ? '#DCFCE7;color:#15803D;' : '#f1f5f9;color:#64748B;') +
                                          'font-weight:700;text-decoration:none;">' +
                                          cnt +
                                          '</a></td>' +
                                          '</tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="7" style="padding:24px;text-align:center;color:#64748B;">No categories yet.</td></tr>';
                    }
                })
                .catch(function () {});
            return;
        }

        if (cleanPath === '/admin/products/categories/edit.php') {
            var ceId = parseInt(qParam('id') || '1', 10) || 1;
            apiJson('/api/categories.php?all=1')
                .then(function (data) {
                    var cats = data && Array.isArray(data.categories) ? data.categories : [];
                    var c = cats.find(function (x) {
                        return Number(x.id) === ceId;
                    });
                    if (!c) return;
                    document.title = 'Edit Category \u2039 ' + c.name + " \u2039 DT Brand's Admin";
                    setValById('catId', c.id);
                    setById('catEditIdBadge', 'ID: #' + c.id);
                    setById('catEditNameBadge', c.name);
                    var cnt = Number(c.product_count || 0);
                    setById('catEditCountBadge', cnt + ' product' + (cnt === 1 ? '' : 's'));
                    setById('catEditKpiCount', String(cnt));
                    var st = String(c.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active';
                    setById('catEditKpiStatus', st.charAt(0).toUpperCase() + st.slice(1));
                    setById('catEditKpiOrder', String(Number(c.display_order || 0)));
                    setById('catEditKpiCreated', c.created_at ? String(c.created_at).slice(0, 10) : 'Not recorded');
                    var sl = document.getElementById('catEditShopLink');
                    if (sl) sl.setAttribute('href', '/shop?category=' + encodeURIComponent(c.slug || ''));
                    setValById('catName', c.name || '');
                    setValById('catSlug', c.slug || '');
                    setById('catSlugLive', c.slug || '');
                    setValById('catStatus', st);
                    setValById('catOrder', Number(c.display_order || 0));
                    setValById('catDesc', c.description || '');
                    var imgUrl = pImg(c.image);
                    setValById('catImage', imgUrl);
                    var imgPrev = document.getElementById('catImagePreview');
                    if (imgPrev) {
                        imgPrev.src = imgUrl;
                        imgPrev.style.display = imgUrl ? 'block' : 'none';
                    }
                    setById('catImagePreviewNote', imgUrl || 'No thumbnail set.');
                    var banUrl = pImg(c.banner_image);
                    setValById('catBanner', banUrl);
                    var banPrev = document.getElementById('catBannerPreview');
                    if (banPrev) {
                        banPrev.src = banUrl;
                        banPrev.style.display = banUrl ? 'block' : 'none';
                    }
                    setById('catBannerPreviewNote', banUrl || 'No banner set. Recommended 1200 x 400 px.');
                })
                .catch(function () {});
            return;
        }

        if (cleanPath === '/admin/products/categories/view.php') {
            var cvId = parseInt(qParam('id') || '1', 10) || 1;
            Promise.all([apiJson('/api/categories.php?all=1'), apiJson('/api/products.php?include_drafts=1')])
                .then(function (pair) {
                    var cats = pair[0] && Array.isArray(pair[0].categories) ? pair[0].categories : [];
                    var prods = pair[1] && Array.isArray(pair[1].products) ? pair[1].products : [];
                    var c = cats.find(function (x) {
                        return Number(x.id) === cvId;
                    });
                    if (!c) return;
                    var list = prods.filter(function (p) {
                        return (
                            Number(p.category_id || 0) === cvId ||
                            String(p.category_name || '').toLowerCase() === String(c.name || '').toLowerCase()
                        );
                    });
                    setById('catViewHeading', 'Category: ' + c.name);
                    setById('catViewCountBadge', list.length + ' Products');
                    var eb = document.getElementById('catViewEditBtn');
                    if (eb) eb.setAttribute('href', '/admin/products/categories/edit.php?id=' + cvId);
                    setById('catViewDesc', c.description || 'No description saved for this category.');
                    setById('catViewSlug', c.slug || '');
                    var st = String(c.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active';
                    setById('catViewStatus', st === 'active' ? 'Active' : 'Hidden from the shop');
                    var sl = document.getElementById('catViewShopLink');
                    if (sl) sl.setAttribute('href', '/shop?category=' + encodeURIComponent(c.slug || ''));
                    setById('catViewTableTitle', 'Products in "' + c.name + '" (' + list.length + ' items)');
                    var wrap = document.getElementById('catViewImgWrap');
                    if (wrap) {
                        var imgU = pImg(c.image);
                        wrap.innerHTML = imgU
                            ? '<img src="' +
                              esc(imgU) +
                              '" style="width:54px;height:54px;object-fit:cover;border:1px solid #c3c4c7;border-radius:3px;" alt="' +
                              esc(c.name) +
                              '">'
                            : '<span style="width:54px;height:54px;border:1px dashed #c3c4c7;border-radius:3px;display:flex;align-items:center;justify-content:center;font-size:10px;color:#a7aaad;">no image</span>';
                    }
                    var tb = document.getElementById('dtProductTableBody');
                    if (tb) {
                        tb.innerHTML = list.length
                            ? list
                                  .map(function (p) {
                                      var pid = Number(p.id);
                                      var pUrl = firstPhoto(p) || '/assets/images/no-image.svg';
                                      return (
                                          '<tr data-product-id="' +
                                          pid +
                                          '"><td style="text-align:center;"><input type="checkbox" class="dt-prod-row-check" value="' +
                                          pid +
                                          '"></td><td><img src="' +
                                          esc(pUrl) +
                                          '" style="width:36px;height:36px;object-fit:cover;border-radius:4px;"></td><td><strong><a href="/admin/products/edit.php?id=' +
                                          pid +
                                          '" style="color:#181512;text-decoration:none;">' +
                                          esc(p.title) +
                                          '</a></strong><div style="font-size:10.5px;color:#646970;">' +
                                          esc(p.sku || '') +
                                          '</div></td><td>' +
                                          esc(p.category_name || '') +
                                          '</td><td><strong>' +
                                          moneyInr(p.retail_price || 0) +
                                          '</strong></td><td>Whl: ' +
                                          moneyInr(p.wholesale_price || 0) +
                                          '</td><td>' +
                                          Number(p.stock_qty || 0) +
                                          '</td><td>' +
                                          esc(p.status || 'in_stock') +
                                          '</td><td><div style="display:flex;gap:4px;"><a href="/admin/products/edit.php?id=' +
                                          pid +
                                          '" class="adm-action-btn">Edit</a><button type="button" class="adm-action-btn" onclick="window.trashProductRow(' +
                                          pid +
                                          ', this)">Del</button></div></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="9" style="padding:24px;text-align:center;color:#64748B;">No products assigned to this category yet.</td></tr>';
                    }
                })
                .catch(function () {});
            return;
        }

        // 6. Subcategories Pages
        if (cleanPath === '/admin/products/subcategories' || cleanPath === '/admin/products/subcategories/index.php') {
            Promise.all([
                apiJson('/api/categories.php?all=1'),
                apiJson('/api/products.php?include_drafts=1').catch(function () {
                    return { products: [] };
                }),
            ])
                .then(function (pair) {
                    var subs = pair[0] && Array.isArray(pair[0].subcategories) ? pair[0].subcategories : [];
                    var prods = pair[1] && Array.isArray(pair[1].products) ? pair[1].products : [];
                    setById('subcatCountBadge', subs.length + ' Live Subcategories');
                    var pf = document.getElementById('parentFilter');
                    if (pf) {
                        var seen = {};
                        var opts = ['<option value="">All Parent Categories</option>'];
                        subs.forEach(function (s) {
                            var pn = String(s.parent_name || '').trim();
                            if (pn && !seen[pn.toLowerCase()]) {
                                seen[pn.toLowerCase()] = true;
                                opts.push('<option value="' + esc(pn) + '">' + esc(pn) + '</option>');
                            }
                        });
                        pf.innerHTML = opts.join('');
                    }
                    var tbody = document.getElementById('subcategoriesTableBody');
                    if (tbody) {
                        tbody.innerHTML = subs.length
                            ? subs
                                  .map(function (s) {
                                      var matchProds = prods.filter(function (p) {
                                          return (
                                              Number(p.subcategory_id || 0) === Number(s.id) ||
                                              (p.subcategory &&
                                                  String(p.subcategory).toLowerCase() ===
                                                      String(s.name || '').toLowerCase())
                                          );
                                      });
                                      var valSum = matchProds.reduce(function (acc, p) {
                                          return acc + Number(p.stock_qty || 0) * Number(p.wholesale_price || 0);
                                      }, 0);
                                      var st = String(s.status || 'active');
                                      return (
                                          '<tr data-parent="' +
                                          esc(s.parent_name || '') +
                                          '" style="border-bottom:1px solid #f0f0f1;"><td style="padding:12px;"><strong style="font-size:13.5px;color:#181512;display:block;">' +
                                          esc(s.name) +
                                          '</strong><code style="font-size:11px;color:#646970;background:#f0f0f1;padding:1px 5px;border-radius:3px;">' +
                                          esc(s.slug) +
                                          '</code></td><td style="padding:12px 10px;"><a href="/admin/products/categories/view.php?id=' +
                                          Number(s.category_id || 0) +
                                          '" style="text-decoration:none;"><span class="adm-badge" style="background:#FAF5E8;border:1px solid #D4AF37;color:#8A681F;font-size:11px;font-weight:700;">' +
                                          esc(s.parent_name || '\u2014') +
                                          '</span></a></td><td style="padding:12px 10px;"><span class="adm-badge" style="background:#DCFCE7;color:#15803D;font-weight:800;font-size:11.5px;padding:3px 8px;border-radius:10px;">' +
                                          matchProds.length +
                                          ' SKUs</span></td><td style="padding:12px 10px;"><strong style="color:#181512;">' +
                                          valShort(valSum) +
                                          '</strong></td><td style="padding:12px 10px;"><span class="adm-badge" style="background:' +
                                          (st === 'active' ? '#DCFCE7;color:#15803D;' : '#F1F5F9;color:#64748B;') +
                                          'font-weight:700;font-size:11px;padding:3px 8px;border-radius:12px;">' +
                                          esc(st.charAt(0).toUpperCase() + st.slice(1)) +
                                          '</span></td><td style="padding:12px;text-align:right;"><div style="display:flex;gap:5px;justify-content:flex-end;"><a href="/admin/products/subcategories/edit.php?id=' +
                                          Number(s.id) +
                                          '" class="dt-action-pill" style="background:#FAF5E8;border:1px solid #D4AF37;color:#8A681F;text-decoration:none;">Edit</a><button type="button" class="dt-action-pill" style="background:#FEF2F2;border:1px solid #FECACA;color:#DC2626;" onclick="deleteSubcat(' +
                                          Number(s.id) +
                                          ", '" +
                                          escJs(s.name) +
                                          '\')">Delete</button></div></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="padding:24px;text-align:center;color:#64748B;">No subcategories yet.</td></tr>';
                    }
                })
                .catch(function () {});
            return;
        }

        if (
            cleanPath === '/admin/products/subcategories/add.php' ||
            cleanPath === '/admin/products/subcategories/edit.php'
        ) {
            var subId = parseInt(qParam('id') || '1', 10) || 1;
            apiJson('/api/categories.php?all=1')
                .then(function (data) {
                    var cats = data && Array.isArray(data.categories) ? data.categories : [];
                    var subs = data && Array.isArray(data.subcategories) ? data.subcategories : [];
                    var pSel = document.getElementById('subcatParent');
                    if (pSel && cats.length) {
                        pSel.innerHTML = cats
                            .map(function (c) {
                                return '<option value="' + Number(c.id) + '">' + esc(c.name) + '</option>';
                            })
                            .join('');
                    }
                    if (cleanPath.indexOf('edit.php') !== -1) {
                        var sc = subs.find(function (x) {
                            return Number(x.id) === subId;
                        });
                        if (sc) {
                            setValById('subcatName', sc.name || '');
                            if (pSel) pSel.value = String(sc.category_id || '');
                            setValById('subcatStatus', sc.status || 'active');
                        }
                        window.submitEditSubcat = function (ev) {
                            if (ev && ev.preventDefault) ev.preventDefault();
                            var nm = (document.getElementById('subcatName') || {}).value || '';
                            var cid = (document.getElementById('subcatParent') || {}).value || '';
                            var st = (document.getElementById('subcatStatus') || {}).value || 'active';
                            if (!nm.trim() || !cid) return false;
                            var ps = new URLSearchParams();
                            ps.append('action', 'update_subcategory');
                            ps.append('id', String(subId));
                            ps.append('name', nm.trim());
                            ps.append('category_id', cid);
                            ps.append('status', st);
                            fetch('/api/categories.php', { method: 'POST', body: ps, credentials: 'same-origin' })
                                .then(function (r) {
                                    return r.json();
                                })
                                .then(function (res) {
                                    if (res && res.success) {
                                        if (typeof window.showToast === 'function')
                                            window.showToast('Subcategory updated!', 'success');
                                        setTimeout(function () {
                                            window.location.href = '/admin/products/subcategories/';
                                        }, 400);
                                    } else if (typeof window.showToast === 'function') {
                                        window.showToast((res && res.message) || 'Could not update', 'error');
                                    }
                                })
                                .catch(function () {});
                            return false;
                        };
                    }
                })
                .catch(function () {});
            return;
        }

        // 7. Brands Index & Edit
        if (cleanPath === '/admin/products/brands' || cleanPath === '/admin/products/brands/index.php') {
            apiJson('/api/brands.php')
                .then(function (resp) {
                    var brands = resp && Array.isArray(resp.brands) ? resp.brands : [];
                    var sum = (resp && resp.summary) || {};
                    var activeCount =
                        sum.active_brands !== undefined
                            ? Number(sum.active_brands)
                            : brands.filter(function (b) {
                                  return String(b.status || 'active').toLowerCase() === 'active';
                              }).length;
                    var totalProds = Number(sum.total_products || 0);
                    var brVal = Number(sum.total_valuation || 0);
                    var brStock = Number(sum.total_stock || 0);

                    setById('brandTotalBadge', activeCount + ' / ' + brands.length + ' Active');
                    setById('brandKpiActive', activeCount + ' Live Brands');
                    setById('brandKpiSkus', totalProds + ' Products');
                    setById('brandKpiVal', valShort(brVal));
                    setById('brandKpiStock', brStock.toLocaleString('en-IN') + ' Units');

                    var tbody = document.getElementById('brandsTableBody');
                    if (tbody) {
                        tbody.innerHTML = brands.length
                            ? brands
                                  .map(function (b) {
                                      var bid = Number(b.id);
                                      var logo = pImg(b.logo_url);
                                      var isActive = String(b.status || 'active').toLowerCase() === 'active';
                                      var pCnt = Number(b.products_count || 0);
                                      var subText = b.description || b.tagline || 'No description yet';
                                      var ini = String(
                                          b.initials || (b.name || 'DT').replace(/\s+/g, '').slice(0, 2)
                                      ).toUpperCase();
                                      return (
                                          '<tr id="brand-row-' +
                                          bid +
                                          '" style="border-bottom:1px solid #f0f0f1;"><td style="text-align:center;padding:12px 8px;"><input type="checkbox" class="brand-row-check" value="' +
                                          bid +
                                          '" style="cursor:pointer;"></td><td style="padding:12px 10px;"><div class="dt-brand-avatar" id="brand-avatar-' +
                                          bid +
                                          '">' +
                                          (logo
                                              ? '<img src="' + esc(logo) + '" alt="' + esc(b.name) + '">'
                                              : esc(ini)) +
                                          '</div></td><td style="padding:12px;"><strong style="font-size:14px;color:#181512;display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><a href="/admin/products/brands/edit.php?id=' +
                                          bid +
                                          '" style="color:inherit;text-decoration:none;">' +
                                          esc(b.name) +
                                          '</a><span style="font-size:10px;font-weight:700;padding:1px 7px;border-radius:999px;background:#FAF5E8;border:1px solid #E5D4A1;color:#705114;">' +
                                          pCnt +
                                          (pCnt === 1 ? ' SKU' : ' SKUs') +
                                          '</span></strong><span style="font-size:12px;color:#646970;">' +
                                          esc(subText) +
                                          '</span></td><td style="padding:12px 10px;"><span class="adm-badge gold">' +
                                          esc(b.tier || 'Flagship') +
                                          '</span></td><td style="padding:12px 10px;"><span class="adm-badge" style="background:' +
                                          (isActive ? '#DCFCE7;color:#15803D;' : '#F1F5F9;color:#475569;') +
                                          'font-weight:700;">' +
                                          (isActive ? 'Active & Live' : 'Inactive') +
                                          '</span></td><td style="padding:12px;text-align:right;"><div style="display:flex;gap:5px;justify-content:flex-end;flex-wrap:wrap;"><button type="button" class="dt-btn-action-pill" onclick="toggleBrandStatus(' +
                                          bid +
                                          ", '" +
                                          (isActive ? 'inactive' : 'active') +
                                          '\')" style="background:' +
                                          (isActive ? '#FFFBEB;border:1px solid #FDE68A;color:#92400E;' : '#F0FDF4;border:1px solid #BBF7D0;color:#15803D;') +
                                          '">' +
                                          (isActive ? 'Pause' : 'Activate') +
                                          '</button><a href="/admin/products/brands/edit.php?id=' +
                                          bid +
                                          '" class="dt-btn-action-pill" style="background:#FAF5E8;border:1px solid #D4AF37;color:#8A681F;">Edit</a><button type="button" class="dt-btn-action-pill" onclick="deleteBrandRow(' +
                                          bid +
                                          ')" style="background:#FEF2F2;border:1px solid #FECACA;color:#B91C1C;">Delete</button></div></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="padding:24px;text-align:center;color:#64748B;">No brands yet.</td></tr>';
                    }
                })
                .catch(function () {});
            return;
        }

        if (cleanPath === '/admin/products/brands/edit.php') {
            var bId = parseInt(qParam('id') || '1', 10) || 1;
            apiJson('/api/brands.php?id=' + bId)
                .then(function (resp) {
                    var b = resp && resp.brand ? resp.brand : null;
                    if (!b) return;
                    var bSkuCount = Number(b.products_count || 0);
                    var bVal = Number(b.valuation || 0);
                    var isActive = String(b.status || 'active').toLowerCase() === 'active';
                    setById('editBrandIdBadge', 'ID: #' + b.id);
                    setById('editBrandNameBadge', b.name || '');
                    setById('editBrandKpiSkus', bSkuCount + ' SKUs');
                    setById('editBrandKpiVal', valShort(bVal));
                    setById('editBrandKpiStatus', isActive ? 'Active' : 'Inactive');
                    setValById('editBrandStatus', isActive ? 'active' : 'inactive');
                    var stBadge = document.getElementById('editBrandBadgeStatus');
                    if (stBadge) {
                        stBadge.style.background = isActive ? '#DCFCE7' : '#F1F5F9';
                        stBadge.style.color = isActive ? '#15803D' : '#475569';
                        stBadge.innerHTML =
                            '<span style="width:6px;height:6px;border-radius:50%;background:' +
                            (isActive ? '#16A34A' : '#64748B') +
                            ';display:inline-block;"></span><span>' +
                            (isActive ? 'Active &amp; Live' : 'Inactive') +
                            '</span>';
                    }
                    setValById('editBrandName', b.name || '');
                    setValById('editBrandTier', b.tier || 'Primary Flagship');
                    setValById('editBrandTagline', b.tagline || b.description || '');
                    setValById('editBrandSlug', b.slug || '');
                    setValById('editBrandDesc', b.description || '');
                    setValById(
                        'brandSeoTitle',
                        b.meta_title || b.name + " Online Collection | DT Brand's Factory Surat"
                    );
                    setValById(
                        'brandSeoDesc',
                        b.meta_description ||
                            'Explore official ' +
                                b.name +
                                " catalog at factory wholesale prices from DT Brand's Surat."
                    );
                    var sl = document.getElementById('editBrandShopLink');
                    if (sl) sl.setAttribute('href', '/shop?brand=' + encodeURIComponent(b.name || ''));
                    var vpl = document.getElementById('editBrandViewProdsLink');
                    if (vpl) {
                        vpl.setAttribute('href', '/admin/products/?brand=' + encodeURIComponent(b.name || ''));
                        var sp = vpl.querySelector('span');
                        if (sp) sp.textContent = 'View Products in Label (' + bSkuCount + ' SKUs)';
                    }
                    var tbBtn = document.getElementById('editBrandTrashBtn');
                    if (tbBtn) tbBtn.setAttribute('onclick', 'deleteThisBrand(' + Number(b.id) + ')');
                    var av = document.getElementById('editPageAvatarPreview');
                    if (av) {
                        var logo = pImg(b.logo_url);
                        av.innerHTML = logo
                            ? '<img src="' + esc(logo) + '" style="width:100%;height:100%;object-fit:cover;">'
                            : esc(String(b.initials || (b.name || 'DT').slice(0, 2)).toUpperCase());
                    }
                })
                .catch(function () {});
            return;
        }

        // 8. Attributes & Terms Studio
        if (cleanPath === '/admin/products/attributes' || cleanPath === '/admin/products/attributes/index.php') {
            apiJson('/api/attributes.php')
                .then(function (data) {
                    var attrs = data && Array.isArray(data.attributes) ? data.attributes : [];
                    var totalTerms = attrs.reduce(function (sum, a) {
                        var v = Array.isArray(a.values) ? a.values : [];
                        return sum + v.length;
                    }, 0);
                    var prodCnt =
                        window.DT_DASH &&
                        window.DT_DASH.sidebar_counts &&
                        window.DT_DASH.sidebar_counts.products != null
                            ? Number(window.DT_DASH.sidebar_counts.products)
                            : 0;
                    setById('kpiBadgeTotal', attrs.length + ' Live Taxonomies');
                    setById('kpiActiveAttrs', attrs.length + ' Global Sets');
                    setById('kpiTotalTerms', totalTerms + ' Saved');
                    setById('kpiCatalogProducts', String(prodCnt));
                    syncAllProductsBadges(prodCnt);

                    var tbody = document.getElementById('attributesTableBody');
                    if (!tbody) return;
                    tbody.innerHTML = attrs.length
                        ? attrs
                              .map(function (a) {
                                  var aid = Number(a.id);
                                  var vals = Array.isArray(a.values) ? a.values : [];
                                  var chips = vals
                                      .slice(0, 6)
                                      .map(function (v) {
                                          var nm = typeof v === 'string' ? v : v.name || '';
                                          var hex = typeof v === 'object' && v.hex ? v.hex : '';
                                          return (
                                              '<span class="dt-attr-chip">' +
                                              (hex
                                                  ? '<span class="dt-color-dot" style="background:' +
                                                    esc(hex) +
                                                    ';"></span>'
                                                  : '') +
                                              '<span>' +
                                              esc(nm) +
                                              '</span></span>'
                                          );
                                      })
                                      .join('');
                                  var extra =
                                      vals.length > 6
                                          ? '<span style="font-size:11px;color:#646970;margin-left:4px;">+' +
                                            (vals.length - 6) +
                                            ' more</span>'
                                          : '';
                                  return (
                                      '<tr id="attr-row-' +
                                      aid +
                                      '" style="border-bottom:1px solid #f0f0f1;"><td style="text-align:center;padding:12px 8px;"><input type="checkbox" class="attr-row-check" value="' +
                                      aid +
                                      '" style="cursor:pointer;"></td><td style="padding:12px;"><strong style="font-size:13.5px;color:#181512;display:block;">' +
                                      esc(a.name) +
                                      '</strong><code style="font-size:11px;color:#646970;background:#f0f0f1;padding:1px 5px;border-radius:3px;">' +
                                      esc(a.slug) +
                                      '</code></td><td style="padding:12px 10px;"><span class="adm-badge" style="background:#FAF5E8;border:1px solid #D4AF37;color:#8A681F;font-size:11px;font-weight:700;">' +
                                      esc(a.type) +
                                      '</span></td><td style="padding:12px;"><div style="display:flex;flex-wrap:wrap;gap:4px;">' +
                                      chips +
                                      extra +
                                      '</div></td><td style="padding:12px 10px;"><span class="adm-badge" style="background:#DCFCE7;color:#15803D;font-weight:800;font-size:11.5px;padding:3px 8px;border-radius:10px;">' +
                                      vals.length +
                                      ' terms</span></td><td style="padding:12px;text-align:right;"><div style="display:flex;gap:5px;justify-content:flex-end;"><a href="/admin/products/attributes/values.php?id=' +
                                      aid +
                                      '" class="dt-action-pill" style="background:#FAF5E8;border-color:#D4AF37;color:#8A681F;">Configure Terms</a><button type="button" class="dt-action-pill" onclick="openEditAttrModal(' +
                                      aid +
                                      ", '" +
                                      escJs(a.name) +
                                      "', '" +
                                      escJs(a.slug) +
                                      "', '" +
                                      escJs(a.type) +
                                      '\')" style="background:#EFF6FF;border-color:#93C5FD;color:#1D4ED8;">Edit</button><button type="button" class="dt-action-pill" onclick="deleteAttrRow(' +
                                      aid +
                                      ')" style="background:#FEF2F2;border-color:#FECACA;color:#DC2626;">Del</button></div></td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="6" style="padding:24px;text-align:center;color:#64748B;">No attributes defined yet.</td></tr>';
                })
                .catch(function () {});
            return;
        }

        if (cleanPath === '/admin/products/attributes/values.php') {
            var attrId = parseInt(qParam('id') || '1', 10) || 1;
            apiJson('/api/attributes.php')
                .then(function (data) {
                    var attrs = data && Array.isArray(data.attributes) ? data.attributes : [];
                    var a =
                        attrs.find(function (x) {
                            return Number(x.id) === attrId;
                        }) || attrs[0];
                    if (!a) return;
                    var activeAttrId = Number(a.id);
                    var vals = Array.isArray(a.values) ? a.values : [];
                    document.title = 'Configure ' + a.name + " — DT Brand's Admin";
                    var h1 = document.querySelector('.wp-heading-inline');
                    if (h1) h1.textContent = a.name + ' \u2014 Swatches & Terms';
                    setById('termsCountBadge', vals.length + ' Saved Terms');
                    var grid = document.getElementById('swatchesGrid');
                    if (grid) {
                        grid.innerHTML = vals.length
                            ? vals
                                  .map(function (v) {
                                      var nm = typeof v === 'string' ? v : v.name || '';
                                      var hex = typeof v === 'object' && v.hex ? v.hex : '';
                                      return (
                                          '<div class="dt-swatch-box"><div style="display:flex;align-items:center;gap:10px;">' +
                                          (hex
                                              ? '<span class="dt-swatch-preview" style="background:' +
                                                esc(hex) +
                                                ';"></span>'
                                              : '') +
                                          '<div><strong style="font-size:13px;color:#181512;display:block;">' +
                                          esc(nm) +
                                          '</strong>' +
                                          (hex
                                              ? '<code style="font-size:11px;color:#646970;">' + esc(hex) + '</code>'
                                              : '') +
                                          '</div></div><button type="button" class="wp-button" style="height:26px;font-size:11px;padding:0 10px;background:#FEF2F2;border:1px solid #FECACA;color:#DC2626;font-weight:700;" onclick="removeTerm(\'' +
                                          escJs(nm) +
                                          "', '" +
                                          escJs(hex) +
                                          '\')">Remove</button></div>'
                                      );
                                  })
                                  .join('')
                            : '<div style="grid-column:1/-1;padding:24px;text-align:center;color:#64748B;">No terms yet. Click <strong>Add Term</strong> to add the first swatch.</div>';
                    }
                    window.postTermAction = function (act, termName, hex) {
                        var csrf =
                            window.DT_ADMIN_CSRF_TOKEN ||
                            window.DT_CSRF_TOKEN ||
                            (document.querySelector('meta[name="csrf-token"]') || {}).content ||
                            '';
                        var ps = new URLSearchParams();
                        ps.append('action', act);
                        ps.append('id', String(activeAttrId));
                        ps.append('attribute_id', String(activeAttrId));
                        ps.append('term_name', termName);
                        ps.append('hex', hex || '');
                        var hdrs = csrf ? { 'X-CSRF-Token': csrf } : undefined;
                        return fetch('/api/attributes.php', {
                            method: 'POST',
                            headers: hdrs,
                            body: ps,
                            credentials: 'same-origin',
                        })
                            .then(function (r) {
                                return r.json().catch(function () { return {}; }).then(function (res) {
                                    return { ok: r.ok, res: res };
                                });
                            })
                            .then(function (pair) {
                                if (pair.ok && pair.res && pair.res.success) {
                                    if (typeof window.showToast === 'function') {
                                        window.showToast(pair.res.message || 'Attribute terms updated.', 'success');
                                    }
                                    window.location.reload();
                                } else if (typeof window.showToast === 'function') {
                                    window.showToast((pair.res && pair.res.message) || 'Term update failed', 'error');
                                }
                            })
                            .catch(function () {
                                if (typeof window.showToast === 'function') {
                                    window.showToast('Network error updating term.', 'error');
                                }
                            });
                    };
                })
                .catch(function () {});
            return;
        }

        // 9. Variants Matrix (/admin/products/variants/)
        if (cleanPath === '/admin/products/variants' || cleanPath === '/admin/products/variants/index.php') {
            var renderVariantsMatrix = function (data) {
                var vars = data && Array.isArray(data.variants) ? data.variants : [];
                var prods = data && Array.isArray(data.products) ? data.products : [];
                window.__dtVariantsState = { variants: vars, products: prods };
                var prodMap = {};
                prods.forEach(function (p) {
                    prodMap[Number(p.id)] = p;
                });
                // Guard client-side too: only show variants whose parent product still exists
                vars = vars.filter(function (v) {
                    return !!prodMap[Number(v.product_id || 0)];
                });
                window.__dtVariantsState.variants = vars;

                var stockSum = prods.reduce(function (s, p) {
                    return s + Number(p.stock_qty || 0);
                }, 0);
                var valSum = prods.reduce(function (s, p) {
                    return s + Number(p.stock_qty || 0) * Number(p.wholesale_price || 0);
                }, 0);
                var lowLots = vars.filter(function (v) {
                    return Number(v.stock_qty || 0) <= 5;
                }).length;

                syncAllProductsBadges(prods.length);
                setById('varAllProdsCount', 'All Products (' + prods.length + ')');
                setById('varKpiCombos', vars.length + ' Combinations');
                setById('varKpiStock', stockSum.toLocaleString('en-IN') + ' Units in Depot');
                setById('varKpiVal', valShort(valSum));
                setById('varKpiLow', lowLots + ' Variant Lots');

                var masterCheck = document.querySelector('#variantsTable thead input[type="checkbox"]');
                if (masterCheck) masterCheck.checked = false;

                var tbody = document.getElementById('variantsTableBody');
                if (tbody) {
                    tbody.innerHTML = vars.length
                        ? vars
                              .map(function (v) {
                                  var vid = Number(v.id);
                                  var pid = Number(v.product_id || 0);
                                  var q = Number(v.stock_qty || 0);
                                  var stHtml =
                                      q <= 0
                                          ? '<span class="adm-badge" style="background:#FEF2F2;color:#DC2626;font-weight:700;font-size:11px;padding:3px 8px;border-radius:12px;">Out of Stock</span>'
                                          : q <= 5
                                            ? '<span class="adm-badge" style="background:#FEF3C7;color:#B45309;font-weight:700;font-size:11px;padding:3px 8px;border-radius:12px;">Low Stock</span>'
                                            : '<span class="adm-badge" style="background:#DCFCE7;color:#15803D;font-weight:700;font-size:11px;padding:3px 8px;border-radius:12px;">In Stock</span>';
                                  var img = pImg(v.image || v.product_image) || '/assets/images/no-image.svg';
                                  var pTitle = v.product_title || (prodMap[pid] && prodMap[pid].title) || 'Product';
                                  return (
                                      '<tr id="variant-row-' +
                                      vid +
                                      '" data-product-id="' +
                                      pid +
                                      '" style="border-bottom:1px solid #f0f0f1;"><td style="text-align:center;padding:10px 8px;"><input type="checkbox" class="variant-row-check" value="' +
                                      vid +
                                      '"></td><td style="padding:8px;"><img src="' +
                                      esc(img) +
                                      '" style="width:38px;height:38px;object-fit:cover;border-radius:4px;border:1px solid #D4AF37;" onerror="this.src=\'/assets/images/no-image.svg\';"></td><td style="padding:10px 12px;"><a href="/admin/products/edit.php?id=' +
                                      pid +
                                      '" style="font-size:13px;font-weight:700;color:#181512;text-decoration:none;">' +
                                      esc(pTitle) +
                                      '</a></td><td style="padding:10px;"><code style="font-size:11.5px;background:#f0f0f1;padding:2px 6px;border-radius:3px;font-weight:700;color:#8A681F;">' +
                                      esc(v.sku || '\u2014') +
                                      '</code></td><td style="padding:10px;"><div style="display:flex;align-items:center;gap:6px;"><span class="dt-color-dot" style="background:' +
                                      esc(v.color_hex || '#D4AF37') +
                                      ';"></span><strong style="font-size:12px;color:#181512;">' +
                                      esc(v.color_name || 'Standard') +
                                      '</strong></div><span style="font-size:11px;color:#646970;">' +
                                      esc(v.size_name || 'Free Size') +
                                      '</span></td><td style="padding:10px;"><strong>' +
                                      moneyInr(v.retail_price || 0) +
                                      '</strong></td><td style="padding:10px;"><strong style="color:#8A681F;">' +
                                      moneyInr(v.wholesale_price || 0) +
                                      '/pc</strong></td><td style="padding:10px;"><strong style="color:#15803D;">' +
                                      q +
                                      ' units</strong></td><td style="padding:10px;">' +
                                      stHtml +
                                      '</td><td style="padding:10px 12px;text-align:right;white-space:nowrap;"><a href="/admin/products/edit.php?id=' +
                                      pid +
                                      '#variations" class="wp-button" style="height:26px;font-size:11px;padding:0 8px;background:#FAF5E8;border:1px solid #D4AF37;color:#8A681F;font-weight:700;text-decoration:none;margin-right:4px;">Edit</a><button type="button" onclick="window.dtDeleteSingleVariant(' +
                                      vid +
                                      ')" class="wp-button" style="height:26px;font-size:11px;padding:0 8px;background:#FEF2F2;border:1px solid #FCA5A5;color:#DC2626;font-weight:700;cursor:pointer;">Delete</button></td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="10" style="padding:28px;text-align:center;color:#64748B;">No active variants found in D1. Add a product with color/size variants to populate this matrix.</td></tr>';
                }
            };

            window.dtReloadVariantsMatrix = function () {
                return apiJson('/api/variants.php').then(function (data) {
                    renderVariantsMatrix(data);
                    if (data && Number(data.pruned_orphans || 0) > 0 && typeof window.showToast === 'function') {
                        window.showToast('Auto-cleaned ' + data.pruned_orphans + ' orphan variant(s) from deleted products.', 'success');
                    }
                    return data;
                });
            };

            window.dtReloadVariantsMatrix().catch(function () {});
            return;
        }

        // 10. Media Library (/admin/products/media/)
        if (cleanPath === '/admin/products/media' || cleanPath === '/admin/products/media/index.php') {
            window.__dtMediaHydratedBySuite = true;
            apiJson('/api/media/index.php')
                .then(function (data) {
                    var files = data && Array.isArray(data.files) ? data.files : [];
                    var totalBytes = files.reduce(function (s, f) {
                        return s + Number(f.bytes || 0);
                    }, 0);
                    setById('mediaFilesBadge', files.length + ' Files Stored');
                    setById('mediaKpiCount', String(files.length));
                    setById('mediaKpiSize', (totalBytes / 1048576).toFixed(2) + ' MB');
                    var grid = document.getElementById('mediaGridContainer');
                    if (grid) {
                        grid.innerHTML = files.length
                            ? files
                                  .map(function (f) {
                                      var fname = String(f.filename || f.file_key || 'file');
                                      var fkey = String(f.file_key || fname);
                                      var fUrl = String(f.url || '');
                                      var fmt = String(f.format || fname.split('.').pop() || 'IMG').toUpperCase();
                                      var sz =
                                          f.size ||
                                          (Number(f.bytes || 0) > 1048576
                                              ? (Number(f.bytes) / 1048576).toFixed(2) + ' MB'
                                              : Math.round(Number(f.bytes || 0) / 1024) + ' KB');
                                      return (
                                          '<div class="dt-media-card" data-title="' +
                                          esc(fname) +
                                          '" data-file-key="' +
                                          esc(fkey) +
                                          '"><div class="dt-media-card-img-wrap">' +
                                          (f.is_video
                                              ? '<video src="' +
                                                esc(fUrl) +
                                                '" class="dt-media-card-img" muted></video>'
                                              : '<img src="' +
                                                esc(fUrl) +
                                                '" alt="' +
                                                esc(fname) +
                                                '" class="dt-media-card-img" onerror="this.src=\'/assets/images/no-image.svg\';">') +
                                          '<span class="dt-media-badge-format">' +
                                          esc(fmt) +
                                          '</span><span class="dt-media-badge-size">' +
                                          esc(sz) +
                                          '</span></div><div class="dt-media-card-content"><strong style="font-size:11.5px;color:#181512;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' +
                                          esc(fname) +
                                          '">' +
                                          esc(fname) +
                                          '</strong><span style="font-size:10px;color:#8c8f94;">' +
                                          esc(f.date || '') +
                                          '</span><div class="dt-media-actions-bar"><a href="' +
                                          esc(fUrl) +
                                          '" target="_blank" class="dt-media-btn-pill" style="background:#EFF6FF;border-color:#93C5FD;color:#1D4ED8;">View</a><button type="button" class="dt-media-btn-pill" onclick="copyMediaUrl(\'' +
                                          escJs(fUrl) +
                                          '\')" style="background:#FAF5E8;border-color:#D4AF37;color:#8A681F;">Copy URL</button><button type="button" class="dt-media-btn-pill" onclick="deleteMediaFile(\'' +
                                          escJs(fname) +
                                          '\', this)" style="background:#FEF2F2;border-color:#FECACA;color:#DC2626;">Delete</button></div></div></div>'
                                      );
                                  })
                                  .join('')
                            : '<div style="grid-column:1/-1;padding:32px;text-align:center;color:#64748B;border:1.5px dashed #D4AF37;border-radius:8px;">No media uploaded yet. Click <strong>Upload Media</strong> to add the first file.</div>';
                    }
                })
                .catch(function () {});
            return;
        }

        // 11. Reviews & Moderation (/admin/products/reviews/)
        if (cleanPath === '/admin/products/reviews' || cleanPath === '/admin/products/reviews/index.php') {
            window.__dtReviewsHydratedBySuite = true;
            var stFilter = String(qParam('status') || 'all').toLowerCase();
            apiJson('/api/reviews.php?status=' + encodeURIComponent(stFilter || 'all'))
                .then(function (data) {
                    var revs = data && Array.isArray(data.reviews) ? data.reviews : [];
                    var stats = data && data.stats ? data.stats : {};
                    var cAll = Number(stats.all != null ? stats.all : revs.length);
                    var cApp = Number(stats.approved || 0);
                    var cPen = Number(stats.pending || 0);
                    var cRej = Number(stats.rejected || 0);
                    var avgTxt = stats.avg_rating ? Number(stats.avg_rating).toFixed(2) + ' / 5.0' : '\u2014';

                    document.querySelectorAll('.wp-heading-wrap .adm-badge').forEach(function (b) {
                        var t = b.textContent || '';
                        if (t.indexOf('Average') !== -1) {
                            var sp = b.querySelector('span');
                            if (sp) sp.textContent = avgTxt + ' Average';
                        } else if (t.indexOf('Approved') !== -1) {
                            b.textContent = cApp + ' Approved';
                        }
                    });
                    document.querySelectorAll('.dt-kpi-card').forEach(function (card) {
                        var lbl = card.textContent || '';
                        var valEl = card.querySelector('div[style*="font-size:17px"]');
                        if (!valEl) return;
                        if (lbl.indexOf('SATISFACTION') !== -1) valEl.textContent = avgTxt;
                        else if (lbl.indexOf('APPROVED') !== -1) valEl.textContent = String(cApp);
                        else if (lbl.indexOf('PENDING') !== -1) valEl.textContent = String(cPen);
                        else if (lbl.indexOf('TOTAL') !== -1 || lbl.indexOf('REVIEWS') !== -1)
                            valEl.textContent = String(cAll);
                    });
                    document.querySelectorAll('.wp-subsubsub a').forEach(function (a) {
                        var txt = (a.textContent || '').toLowerCase();
                        var span = a.querySelector('.count');
                        if (!span) return;
                        if (txt.indexOf('all') === 0) span.textContent = '(' + cAll + ')';
                        else if (txt.indexOf('approved') !== -1) span.textContent = '(' + cApp + ')';
                        else if (txt.indexOf('pending') !== -1) span.textContent = '(' + cPen + ')';
                        else if (txt.indexOf('rejected') !== -1) span.textContent = '(' + cRej + ')';
                    });

                    var tbody = document.getElementById('reviewsTableBody');
                    if (tbody) {
                        tbody.innerHTML = revs.length
                            ? revs
                                  .map(function (r) {
                                      var rid = Number(r.id);
                                      var st = String(r.status || 'pending').toLowerCase();
                                      var stars = Number(r.rating || 5);
                                      var ini = String(r.customer_name || 'C')
                                          .slice(0, 2)
                                          .toUpperCase();
                                      var pill =
                                          st === 'approved'
                                              ? '<span class="adm-badge" style="background:#DCFCE7;color:#15803D;font-weight:700;">Approved</span>'
                                              : st === 'rejected'
                                                ? '<span class="adm-badge" style="background:#FEF2F2;color:#DC2626;font-weight:700;">Rejected</span>'
                                                : '<span class="adm-badge" style="background:#FEF3C7;color:#B45309;font-weight:700;">Pending</span>';
                                      return (
                                          '<tr id="review-row-' +
                                          rid +
                                          '" data-status="' +
                                          esc(st) +
                                          '" style="border-bottom:1px solid #f0f0f1;"><td style="text-align:center;padding:10px 8px;vertical-align:top;"><input type="checkbox" class="review-row-check" value="' +
                                          rid +
                                          '"></td><td style="padding:10px 12px;vertical-align:top;"><div style="display:flex;align-items:center;gap:8px;"><div class="dt-review-avatar">' +
                                          esc(ini) +
                                          '</div><div><strong style="font-size:13px;color:#181512;display:block;">' +
                                          esc(r.customer_name || 'Customer') +
                                          '</strong>' +
                                          (r.verified_buyer
                                              ? '<span style="font-size:10.5px;color:#15803D;font-weight:700;">Verified Buyer</span>'
                                              : '') +
                                          '</div></div></td><td style="padding:10px;vertical-align:top;"><strong style="color:#8A681F;">' +
                                          stars +
                                          ' / 5</strong></td><td style="padding:10px 12px;vertical-align:top;">' +
                                          (r.review_title
                                              ? '<strong style="display:block;font-size:12.5px;color:#181512;">' +
                                                esc(r.review_title) +
                                                '</strong>'
                                              : '') +
                                          '<span style="font-size:12px;color:#334155;">' +
                                          esc(r.review_text || '') +
                                          '</span>' +
                                          (r.admin_reply
                                              ? '<div style="margin-top:6px;padding:6px 8px;background:#FAF5E8;border-left:2px solid #D4AF37;font-size:11px;color:#5A4210;"><strong>Reply:</strong> ' +
                                                esc(r.admin_reply) +
                                                '</div>'
                                              : '') +
                                          '</td><td style="padding:10px;vertical-align:top;"><a href="/admin/products/edit.php?id=' +
                                          Number(r.product_id || 0) +
                                          '" style="color:#1D4ED8;font-weight:600;text-decoration:none;font-size:12px;">' +
                                          esc(r.product_title || 'Product #' + r.product_id) +
                                          '</a></td><td style="padding:10px;vertical-align:top;">' +
                                          pill +
                                          '</td><td style="padding:10px 12px;text-align:right;vertical-align:top;"><div style="display:flex;gap:4px;justify-content:flex-end;">' +
                                          (st !== 'approved'
                                              ? '<button type="button" class="dt-action-pill" style="background:#DCFCE7;border-color:#86EFAC;color:#15803D;" onclick="moderateReview(' +
                                                rid +
                                                ", 'approve')\">Approve</button>"
                                              : '') +
                                          '<button type="button" class="dt-action-pill" style="background:#EFF6FF;border-color:#93C5FD;color:#1D4ED8;" onclick="openReplyModal(' +
                                          rid +
                                          ", '" +
                                          escJs(r.customer_name || '') +
                                          '\')">Reply</button><button type="button" class="dt-action-pill" style="background:#FEF2F2;border-color:#FECACA;color:#DC2626;" onclick="moderateReview(' +
                                          rid +
                                          ", 'delete')\">Trash</button></div></td></tr>"
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="7" style="padding:24px;text-align:center;color:#64748B;">No reviews found.</td></tr>';
                    }
                })
                .catch(function () {});
            return;
        }

        // 12. Exports Studio (/admin/products/exports/)
        if (cleanPath === '/admin/products/exports' || cleanPath === '/admin/products/exports/index.php') {
            apiJson('/api/products.php?include_drafts=1')
                .then(function (data) {
                    var prods = data && Array.isArray(data.products) ? data.products : [];
                    var lowCnt = prods.filter(function (p) {
                        return Number(p.stock_qty || 0) <= 5 || p.status === 'low_stock' || p.status === 'out_of_stock';
                    }).length;
                    setById('expKpiSkus', prods.length + ' Total SKUs');
                    setById('expAllSkusTag', prods.length + ' SKUs');
                    setById('expLowStockTag', 'Low Stock (' + lowCnt + ')');
                })
                .catch(function () {});
        }
    }

    /* ── Catalogue & Taxonomy Studio Live D1 Hydrator ── */
    function hydrateCatalogueSuite() {
        var rawPath = (window.location.pathname || '').toLowerCase();
        if (rawPath.indexOf('/admin/catalogue') !== 0) return;
        var cleanPath = rawPath.replace(/\/+$/, '');

        function setById(id, txt) {
            var el = document.getElementById(id);
            if (el) el.textContent = txt;
        }
        function setHtmlById(id, html) {
            var el = document.getElementById(id);
            if (el) el.innerHTML = html;
        }
        function setValById(id, val) {
            var el = document.getElementById(id);
            if (el) el.value = val == null ? '' : String(val);
        }
        function cImg(src, fallback) {
            var s = String(src || '').trim();
            if (!s || /^data:/i.test(s)) return fallback || '/assets/images/no-image.svg';
            return s;
        }
        function moneyShort(v) {
            var num = Number(v || 0);
            return num >= 100000 ? '\u20B9' + (num / 100000).toFixed(2) + ' L' : '\u20B9' + inr(num);
        }

        var catIdxBadge = document.querySelector('.adm-nav-item[href*="/admin/catalogue"] .adm-badge');

        Promise.all([
            apiJson('/api/categories.php?all=1').catch(function () {
                return { categories: [], subcategories: [] };
            }),
            apiJson('/api/products.php?include_drafts=1').catch(function () {
                return { products: [] };
            }),
            apiJson('/api/content.php?all=1').catch(function () {
                return { banners: [], collections: [], seo: [], navigation_items: [], merchandising: {} };
            }),
        ])
            .then(function (all) {
                var catsData = all[0] || {};
                var cats = Array.isArray(catsData.categories) ? catsData.categories : [];
                var subs = Array.isArray(catsData.subcategories) ? catsData.subcategories : [];
                var prods = all[1] && Array.isArray(all[1].products) ? all[1].products : [];
                var content = all[2] || {};
                var colls = Array.isArray(content.collections) ? content.collections : [];
                var banners = Array.isArray(content.banners) ? content.banners : [];
                var seoRows = Array.isArray(content.seo) ? content.seo : [];
                var navItems = Array.isArray(content.navigation_items) ? content.navigation_items : [];
                var merchRules =
                    content.merchandising && typeof content.merchandising === 'object' ? content.merchandising : {};

                if (catIdxBadge) catIdxBadge.textContent = cats.length + ' Cats';

                // Helper counts
                var subCountMap = {};
                var subsByCat = {};
                subs.forEach(function (s) {
                    var cid = Number(s.category_id || 0);
                    subCountMap[cid] = (subCountMap[cid] || 0) + 1;
                    if (!subsByCat[cid]) subsByCat[cid] = [];
                    subsByCat[cid].push(s);
                });
                var prodCountMap = {};
                var valSum = 0;
                prods.forEach(function (p) {
                    var cid = Number(p.category_id || 0);
                    if (cid) prodCountMap[cid] = (prodCountMap[cid] || 0) + 1;
                    valSum += Number(p.wholesale_price || p.price || 0) * Number(p.stock_qty || 0);
                });
                function getCatProdCount(cat) {
                    var direct = Number(cat.products_count || 0);
                    if (direct > 0) return direct;
                    var cid = Number(cat.id || 0);
                    if (prodCountMap[cid]) return prodCountMap[cid];
                    var nm = String(cat.name || '').toLowerCase();
                    return prods.filter(function (p) {
                        return String(p.category || '').toLowerCase() === nm;
                    }).length;
                }

                var activeCats = cats.filter(function (c) {
                    return String(c.status || 'active').toLowerCase() === 'active';
                }).length;
                var inactiveCats = cats.length - activeCats;
                var activeColls = colls.filter(function (c) {
                    return String(c.status || 'active').toLowerCase() === 'active';
                }).length;

                // 1. Overview KPIs + Flow Steps + Landing Simulator
                if (document.getElementById('catStatCatsVal')) {
                    setHtmlById(
                        'catStatCatsVal',
                        cats.length +
                            ' <span style="font-size:12px;color:#64748b;font-weight:600;">(' +
                            activeCats +
                            ' Active)</span>'
                    );
                    setById('catStatSubsVal', subs.length + ' Items');
                    setById('catStatSubsSub', 'Across ' + cats.length + ' Root Nodes');
                    setById('catStatCollsVal', colls.length + ' Curated');
                    setById('catStatCollsSub', activeColls + ' Active Live');
                    setById('catStatValVal', moneyShort(valSum));
                    setById('catStatValSub', prods.length + ' Total SKUs');
                }
                if (document.getElementById('flowStep1Title')) {
                    setById('flowStep1Title', cats.length + ' Root Categories');
                    setById('flowStep1Sub', activeCats + ' Active Live');
                    setById('flowStep2Title', subs.length + ' Subcategories');
                    setById('flowStep3Title', colls.length + ' Curated Collections');
                    setById('flowStep4Title', prods.length + ' Total SKUs');
                }
                if (document.getElementById('catPrevGrid')) {
                    var topCat =
                        cats.find(function (c) {
                            return Number(c.is_featured || 0) === 1;
                        }) || cats[0];
                    if (topCat) {
                        setById('catPrevBannerTitle', topCat.name || 'DT Signature Catalogue');
                        setById(
                            'catPrevBannerSub',
                            topCat.short_desc ||
                                topCat.description ||
                                'Direct Surat Central Depot silk and boutique textile wholesale collections.'
                        );
                    }
                    var prevProds = prods.slice(0, 4);
                    if (prevProds.length) {
                        setHtmlById(
                            'catPrevGrid',
                            prevProds
                                .map(function (p) {
                                    var img = cImg(p.primary_image);
                                    var wp = Number(p.wholesale_price || p.price || 0);
                                    return (
                                        '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:8px;text-align:center;">' +
                                        '<img src="' +
                                        esc(img) +
                                        '" onerror="this.src=\'/assets/images/no-image.svg\';" style="width:100%;height:120px;object-fit:cover;border-radius:4px;margin-bottom:6px;">' +
                                        '<div style="font-size:11.5px;font-weight:700;color:#181512;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
                                        esc(p.title || p.name || 'Product') +
                                        '</div>' +
                                        '<div style="font-size:12px;font-weight:800;color:#15803D;">\u20B9' +
                                        inr(wp) +
                                        ' <small style="color:#64748b;">(Wholesale)</small></div></div>'
                                    );
                                })
                                .join('')
                        );
                    }
                }

                // 2. Filter Bar Status Counts + Primary Categories Table (#catListTable)
                setById('catFilterActiveOpt', 'Active (' + activeCats + ')');
                setById('catFilterInactiveOpt', 'Inactive (' + inactiveCats + ')');

                var catTbody = document.querySelector('#catListTable tbody');
                if (catTbody) {
                    setById('catTableHeaderTitle', 'Primary Categories (' + cats.length + ' Nodes)');
                    setHtmlById(
                        'catTableFooterCount',
                        'Showing <strong>' +
                            cats.length +
                            '</strong> of <strong>' +
                            cats.length +
                            '</strong> Primary Taxonomy Nodes'
                    );
                    var styleMap = {
                        banner_grid: 'Banner + Grid',
                        grid: 'Standard Grid',
                        list: 'Wholesale List',
                        custom: 'Brand Landing',
                    };
                    catTbody.innerHTML = cats.length
                        ? cats
                              .map(function (c) {
                                  var cid = Number(c.id || 0);
                                  var nm = String(c.name || 'Category');
                                  var slug = String(c.slug || '');
                                  var img = cImg(c.image);
                                  var subCnt = Number(subCountMap[cid] || 0);
                                  var pCnt = getCatProdCount(c);
                                  var isFeat = Number(c.is_featured || 0) === 1;
                                  var st =
                                      String(c.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active';
                                  var stLabel = styleMap[c.display_style || 'banner_grid'] || 'Banner + Grid';
                                  return (
                                      '<tr id="cat-row-' +
                                      cid +
                                      '" data-cat-id="' +
                                      cid +
                                      '" data-status="' +
                                      st +
                                      '">' +
                                      '<td style="text-align:center;"><input type="checkbox" class="cat-row-chk" value="' +
                                      cid +
                                      '"></td>' +
                                      '<td><img src="' +
                                      esc(img) +
                                      '" onerror="this.src=\'/assets/images/no-image.svg\';" style="width:36px;height:36px;border-radius:4px;object-fit:cover;border:1px solid #e2e8f0;"></td>' +
                                      '<td><a href="/admin/catalogue/categories/view.php?id=' +
                                      cid +
                                      '" style="font-weight:700;color:#181512;text-decoration:none;font-size:12.5px;">' +
                                      esc(nm) +
                                      '</a><div style="font-size:11px;color:#64748b;margin-top:2px;">' +
                                      esc(c.short_desc || 'Surat Central Depot Master Line') +
                                      '</div></td>' +
                                      '<td><code style="font-size:11px;background:#f1f5f9;padding:2px 5px;border-radius:3px;">' +
                                      esc(slug) +
                                      '</code></td>' +
                                      '<td><span class="dt-badge ' +
                                      (subCnt > 0 ? 'blue' : 'pale-gold') +
                                      '">' +
                                      (subCnt > 0 ? subCnt + ' Subcategories' : 'Direct Root') +
                                      '</span></td>' +
                                      '<td><strong>' +
                                      pCnt +
                                      ' SKUs</strong></td>' +
                                      '<td><button type="button" class="wp-star-btn ' +
                                      (isFeat ? 'active' : '') +
                                      '" onclick="window.DT_CATEGORIES.toggleFeatured(this, ' +
                                      cid +
                                      ", '" +
                                      escJs(nm) +
                                      '\')" title="Toggle Featured"><svg width="12" height="12" viewBox="0 0 24 24" fill="' +
                                      (isFeat ? '#D4AF37' : 'none') +
                                      '" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></button></td>' +
                                      '<td><span class="dt-badge gold">' +
                                      esc(stLabel) +
                                      '</span></td>' +
                                      '<td><span class="dt-badge ' +
                                      (st === 'active' ? 'green' : 'red') +
                                      '">' +
                                      (st === 'active' ? 'Active' : 'Inactive') +
                                      '</span></td>' +
                                      '<td style="text-align:right;"><div style="display:inline-flex;gap:4px;">' +
                                      '<a href="/admin/catalogue/categories/view.php?id=' +
                                      cid +
                                      '" class="dt-btn-action-sm pale-gold" style="height:24px;padding:0 8px;font-size:11px;">View</a>' +
                                      '<a href="/admin/catalogue/categories/edit.php?id=' +
                                      cid +
                                      '" class="dt-btn-action-sm pale-gold" style="height:24px;padding:0 8px;font-size:11px;">Edit</a>' +
                                      '<button type="button" class="dt-btn-action-sm danger" onclick="window.DT_CATALOGUE.deleteRow(\'cat-row-' +
                                      cid +
                                      "', '" +
                                      escJs(nm) +
                                      '\')" style="height:24px;padding:0 6px;display:inline-flex;align-items:center;justify-content:center;" title="Delete Category"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>' +
                                      '</div></td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="10" style="padding:24px;text-align:center;color:#64748B;">No categories created in D1 yet.</td></tr>';
                }

                // 3. Featured Categories Grid (#featuredCatGrid)
                var featGrid = document.getElementById('featuredCatGrid');
                if (featGrid) {
                    var sortedCats = cats.slice().sort(function (a, b) {
                        return Number(b.is_featured || 0) - Number(a.is_featured || 0);
                    });
                    featGrid.innerHTML = sortedCats.length
                        ? sortedCats
                              .slice(0, 8)
                              .map(function (c) {
                                  var cid = Number(c.id || 0);
                                  var pCnt = getCatProdCount(c);
                                  var sCnt = Number(subCountMap[cid] || 0);
                                  var isFeat = Number(c.is_featured || 0) === 1;
                                  return (
                                      '<div class="dt-coll-card" data-cat-id="' +
                                      cid +
                                      '"><img src="' +
                                      esc(cImg(c.image)) +
                                      '" onerror="this.src=\'/assets/images/no-image.svg\';" class="dt-coll-banner" alt="' +
                                      esc(c.name) +
                                      '"><div class="dt-coll-body"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;"><h4 style="margin:0 0 4px 0;font-size:13.5px;font-weight:800;color:#181512;">' +
                                      esc(c.name) +
                                      '</h4><span class="dt-badge ' +
                                      (isFeat ? 'gold' : 'blue') +
                                      '">' +
                                      (isFeat ? 'Featured' : 'Standard') +
                                      '</span></div><p style="font-size:11px;color:#64748b;margin:0 0 10px 0;">' +
                                      pCnt +
                                      ' Active SKUs • ' +
                                      sCnt +
                                      ' Subcategories</p><div style="margin-top:auto;display:flex;gap:6px;"><a href="/admin/catalogue/categories/view.php?id=' +
                                      cid +
                                      '" class="dt-btn-action-sm pale-gold" style="flex:1;height:26px;font-size:11px;justify-content:center;text-decoration:none;">View Details</a><a href="/admin/catalogue/categories/edit.php?id=' +
                                      cid +
                                      '" class="dt-btn-action-sm gold" style="flex:1;height:26px;font-size:11px;justify-content:center;text-decoration:none;">Edit</a></div></div></div>'
                                  );
                              })
                              .join('')
                        : '<p style="padding:16px;color:#64748B;">No categories in database yet.</p>';
                }

                // 4. Collections Table (#collListTable)
                var collTbody = document.querySelector('#collListTable tbody');
                if (collTbody) {
                    setById(
                        'collHeaderTitle',
                        'Curated Collections (' + colls.length + ' Total • ' + activeColls + ' Active)'
                    );
                    collTbody.innerHTML = colls.length
                        ? colls
                              .map(function (col) {
                                  var id = Number(col.id || 0);
                                  var pids = [];
                                  try {
                                      pids = Array.isArray(col.product_ids)
                                          ? col.product_ids
                                          : JSON.parse(col.product_ids_json || '[]');
                                  } catch {
                                      pids = [];
                                  }
                                  var isFeat = Number(col.is_featured || 0) === 1;
                                  var st =
                                      String(col.status || 'active').toLowerCase() === 'active' ? 'active' : 'inactive';
                                  var sched =
                                      col.start_date || col.end_date
                                          ? String(col.start_date || '') +
                                            (col.end_date ? ' – ' + col.end_date : ' onwards')
                                          : 'All Season';
                                  return (
                                      '<tr id="coll-row-' +
                                      id +
                                      '" data-coll-id="' +
                                      id +
                                      '" data-status="' +
                                      st +
                                      '">' +
                                      '<td style="text-align:center;"><input type="checkbox" class="coll-row-chk" value="' +
                                      id +
                                      '"></td>' +
                                      '<td><img src="' +
                                      esc(cImg(col.image_url)) +
                                      '" onerror="this.src=\'/assets/images/no-image.svg\';" style="width:40px;height:28px;border-radius:3px;object-fit:cover;border:1px solid #e2e8f0;"></td>' +
                                      '<td><a href="/admin/catalogue/collections/view.php?id=' +
                                      id +
                                      '" style="font-weight:700;color:#181512;text-decoration:none;font-size:12.5px;">' +
                                      esc(col.title) +
                                      '</a><div style="font-size:11px;color:#64748b;">' +
                                      esc(col.tagline || col.description || 'Curated Catalogue Line') +
                                      '</div></td>' +
                                      '<td><code style="font-size:11px;background:#f1f5f9;padding:2px 5px;border-radius:3px;">' +
                                      esc(col.slug || '') +
                                      '</code></td>' +
                                      '<td><strong>' +
                                      pids.length +
                                      ' SKUs</strong></td>' +
                                      '<td><button type="button" class="dt-badge ' +
                                      (isFeat ? 'gold' : 'blue') +
                                      '" style="border:none;cursor:pointer;" onclick="window.DT_COLLECTIONS.toggleFeatured(this, ' +
                                      id +
                                      ", '" +
                                      escJs(col.title) +
                                      '\')">' +
                                      (isFeat ? 'Featured' : 'Standard') +
                                      '</button></td>' +
                                      '<td><small style="color:#64748b;">' +
                                      esc(sched) +
                                      '</small></td>' +
                                      '<td><span class="dt-badge ' +
                                      (st === 'active' ? 'green' : 'red') +
                                      '">' +
                                      (st === 'active' ? 'Active' : 'Inactive') +
                                      '</span></td>' +
                                      '<td style="text-align:right;"><div style="display:inline-flex;gap:4px;">' +
                                      '<a href="/admin/catalogue/collections/view.php?id=' +
                                      id +
                                      '" class="dt-btn-action-sm pale-gold" style="height:24px;padding:0 8px;font-size:11px;">View</a>' +
                                      '<a href="/admin/catalogue/collections/edit.php?id=' +
                                      id +
                                      '" class="dt-btn-action-sm pale-gold" style="height:24px;padding:0 8px;font-size:11px;">Edit</a>' +
                                      '<button type="button" class="dt-btn-action-sm danger" onclick="window.DT_CATALOGUE.deleteRow(\'coll-row-' +
                                      id +
                                      "', '" +
                                      escJs(col.title) +
                                      '\')" style="height:24px;padding:0 6px;" title="Delete Collection"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>' +
                                      '</div></td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="9" style="padding:24px;text-align:center;color:#64748B;">No curated collections found in D1. Click <strong>+ Add Collection</strong> to create one.</td></tr>';
                }

                // 5. Hierarchy Tree (#hierarchyTreeRoot)
                var treeRoot = document.getElementById('hierarchyTreeRoot');
                if (treeRoot) {
                    var gripSvg =
                        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="9" cy="6" r="1.5"></circle><circle cx="15" cy="6" r="1.5"></circle><circle cx="9" cy="12" r="1.5"></circle><circle cx="15" cy="12" r="1.5"></circle><circle cx="9" cy="18" r="1.5"></circle><circle cx="15" cy="18" r="1.5"></circle></svg>';
                    treeRoot.innerHTML = cats.length
                        ? cats
                              .map(function (c, idx) {
                                  var cid = Number(c.id || 0);
                                  var nodeDom = 'node-cat-' + cid;
                                  var childDom = 'children-cat-' + cid;
                                  var cSkus = getCatProdCount(c);
                                  var cSubs = subsByCat[cid] || [];
                                  var isAct = String(c.status || 'active').toLowerCase() === 'active';
                                  var isFeat = Number(c.is_featured || 0) === 1;
                                  var childrenHtml = cSubs.length
                                      ? '<ul class="dt-tree-children" id="' +
                                        childDom +
                                        '">' +
                                        cSubs
                                            .map(function (sc) {
                                                var sid = Number(sc.id || 0);
                                                var snId = 'node-subcat-' + sid;
                                                return (
                                                    '<li class="dt-tree-node" id="' +
                                                    snId +
                                                    '" data-subcat-id="' +
                                                    sid +
                                                    '" data-cat-id="' +
                                                    cid +
                                                    '"><div class="dt-tree-item level-1"><div class="dt-tree-left" style="display:flex;align-items:center;gap:8px;"><span class="dt-tree-drag-handle" title="Drag to reorder">' +
                                                    gripSvg +
                                                    '</span><img src="' +
                                                    esc(cImg(sc.image, cImg(c.image))) +
                                                    '" onerror="this.src=\'/assets/images/no-image.svg\';" style="width:22px;height:22px;border-radius:3px;object-fit:cover;"><span style="font-weight:600;font-size:12px;">' +
                                                    esc(sc.name) +
                                                    '</span></div><div class="dt-tree-actions" style="display:flex;align-items:center;gap:6px;"><button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_HIERARCHY.moveUp(\'' +
                                                    snId +
                                                    '\')" title="Move Up" style="height:22px;padding:0 5px;"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"></polyline></svg></button><button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_HIERARCHY.moveDown(\'' +
                                                    snId +
                                                    '\')" title="Move Down" style="height:22px;padding:0 5px;"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg></button><a href="/admin/catalogue/subcategories/edit.php?id=' +
                                                    sid +
                                                    '" class="dt-btn-action-sm pale-gold" style="height:22px;padding:0 6px;font-size:10.5px;">Edit</a></div></div></li>'
                                                );
                                            })
                                            .join('') +
                                        '</ul>'
                                      : '';
                                  return (
                                      '<li class="dt-tree-node" id="' +
                                      nodeDom +
                                      '" data-cat-id="' +
                                      cid +
                                      '" style="' +
                                      (idx > 0 ? 'margin-top:10px;' : '') +
                                      '"><div class="dt-tree-item level-0"><div class="dt-tree-left" style="display:flex;align-items:center;gap:10px;"><span class="dt-tree-drag-handle" title="Drag to reorder">' +
                                      gripSvg +
                                      '</span><button type="button" class="dt-tree-toggle" onclick="window.DT_HIERARCHY.toggleNode(this, \'' +
                                      childDom +
                                      '\')">' +
                                      (cSubs.length ? '\u2212' : '+') +
                                      '</button><img src="' +
                                      esc(cImg(c.image)) +
                                      '" onerror="this.src=\'/assets/images/no-image.svg\';" style="width:26px;height:26px;border-radius:4px;object-fit:cover;"><div><a href="/admin/catalogue/categories/view.php?id=' +
                                      cid +
                                      '" style="color:#181512;text-decoration:none;font-size:12.5px;font-weight:700;">' +
                                      esc(c.name) +
                                      '</a>' +
                                      (isFeat
                                          ? '<span class="dt-badge gold" style="font-size:9.5px;margin-left:6px;">Featured</span>'
                                          : '') +
                                      '</div></div><div class="dt-tree-actions" style="display:flex;align-items:center;gap:8px;"><span class="dt-badge green">' +
                                      cSkus +
                                      ' SKUs</span><span class="dt-badge ' +
                                      (isAct ? 'blue' : 'red') +
                                      '">' +
                                      (isAct ? 'Active' : 'Inactive') +
                                      '</span><button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_HIERARCHY.moveUp(\'' +
                                      nodeDom +
                                      '\')" title="Move Up" style="height:24px;padding:0 6px;"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"></polyline></svg></button><button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_HIERARCHY.moveDown(\'' +
                                      nodeDom +
                                      '\')" title="Move Down" style="height:24px;padding:0 6px;"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg></button><a href="/admin/catalogue/categories/edit.php?id=' +
                                      cid +
                                      '" class="dt-btn-action-sm pale-gold" style="height:24px;padding:0 8px;font-size:11px;">Edit</a></div></div>' +
                                      childrenHtml +
                                      '</li>'
                                  );
                              })
                              .join('')
                        : '<li style="padding:20px;text-align:center;color:#64748B;">No categories in D1 yet.</li>';
                    if (window.DT_HIERARCHY && window.DT_HIERARCHY.initDragAndDrop) {
                        window.DT_HIERARCHY.initDragAndDrop();
                    }
                }

                // 6. Subcategories Index (#subcatTable)
                var subTbody = document.querySelector('#subcatTable tbody');
                if (subTbody) {
                    var h1Sub = document.querySelector('h1.wp-heading-inline');
                    if (h1Sub) h1Sub.textContent = 'Subcategories (' + subs.length + ' Live)';
                    subTbody.innerHTML = subs.length
                        ? subs
                              .map(function (s) {
                                  var sid = Number(s.id || 0);
                                  var cid = Number(s.category_id || 0);
                                  var pCnt = Number(s.products_count || 0) || Number(prodCountMap[cid] || 0);
                                  var st =
                                      String(s.status || 'active').toLowerCase() === 'active' ? 'active' : 'inactive';
                                  return (
                                      '<tr id="subcat-' +
                                      sid +
                                      '">' +
                                      '<td style="text-align:center;"><input type="checkbox" class="subcat-chk" value="' +
                                      sid +
                                      '"></td>' +
                                      '<td><img src="' +
                                      esc(cImg(s.image)) +
                                      '" onerror="this.src=\'/assets/images/no-image.svg\';" style="width:32px;height:32px;border-radius:4px;object-fit:cover;border:1px solid #e2e8f0;"></td>' +
                                      '<td><strong>' +
                                      esc(s.name) +
                                      '</strong></td>' +
                                      '<td><a href="/admin/catalogue/categories/view.php?id=' +
                                      cid +
                                      '" style="color:#8A681F;font-weight:700;text-decoration:none;">' +
                                      esc(s.parent_name || '—') +
                                      '</a></td>' +
                                      '<td><strong>' +
                                      pCnt +
                                      ' SKUs</strong></td>' +
                                      '<td><span class="dt-badge ' +
                                      (st === 'active' ? 'green' : 'gray') +
                                      '">' +
                                      esc(st) +
                                      '</span></td>' +
                                      '<td style="text-align:right;"><div style="display:inline-flex;gap:4px;">' +
                                      '<a href="/admin/catalogue/subcategories/view.php?id=' +
                                      sid +
                                      '" class="dt-btn-action-sm pale-gold" style="height:24px;padding:0 8px;font-size:11px;">View</a>' +
                                      '<a href="/admin/catalogue/subcategories/edit.php?id=' +
                                      sid +
                                      '" class="dt-btn-action-sm pale-gold" style="height:24px;padding:0 8px;font-size:11px;">Edit</a>' +
                                      '<button type="button" class="dt-btn-action-sm danger" onclick="window.DT_CATALOGUE.deleteRow(\'subcat-' +
                                      sid +
                                      "', '" +
                                      escJs(s.name) +
                                      '\')" style="height:24px;padding:0 6px;display:inline-flex;align-items:center;justify-content:center;" title="Delete Subcategory"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>' +
                                      '</div></td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="7" style="padding:24px;text-align:center;color:#64748B;">No subcategories created in D1 yet. Click <strong>+ Add Subcategory</strong> to add one.</td></tr>';
                }

                // 7. Category & Subcategory Add/Edit Form (#catEntityForm)
                var catForm = document.getElementById('catEntityForm');
                if (catForm) {
                    var isSubForm = document.getElementById('catFormType')?.value === 'subcategory';
                    var editId = Number(qParam('id') || 0);
                    var parentSel = document.getElementById('catParent');
                    if (parentSel) {
                        var headOpt = isSubForm
                            ? '<option value="">— Select Parent Category —</option>'
                            : '<option value="0">— None (Top Level Root Category) —</option>';
                        parentSel.innerHTML =
                            headOpt +
                            cats
                                .filter(function (c) {
                                    return isSubForm || Number(c.id || 0) !== editId;
                                })
                                .map(function (c) {
                                    return '<option value="' + Number(c.id || 0) + '">' + esc(c.name) + '</option>';
                                })
                                .join('');
                    }
                    if (cleanPath.indexOf('/edit.php') !== -1) {
                        var rec = isSubForm
                            ? subs.find(function (s) {
                                  return Number(s.id) === editId;
                              }) || subs[0]
                            : cats.find(function (c) {
                                  return Number(c.id) === editId;
                              }) || cats[0];
                        if (rec) {
                            setValById('catId', rec.id);
                            setValById('catName', rec.name || '');
                            setValById('catSlug', rec.slug || '');
                            setValById('catDesc', rec.description || '');
                            setValById('catShortDesc', rec.short_desc || '');
                            if (parentSel)
                                parentSel.value = String(isSubForm ? rec.category_id || '' : rec.parent_id || 0);
                            setValById('catDisplayStyle', rec.display_style || (isSubForm ? 'grid' : 'banner_grid'));
                            var imgU = cImg(rec.image);
                            var banU = cImg(rec.banner_image, '/assets/images/product2.png');
                            setValById('catImageUrl', imgU);
                            setValById('catBannerUrl', banU);
                            var tPrev = document.getElementById('catThumbPreview');
                            if (tPrev) tPrev.src = imgU;
                            var bPrev = document.getElementById('catBannerPreview');
                            if (bPrev) bPrev.src = banU;
                            var actChk = document.getElementById('catActiveChk');
                            if (actChk) actChk.checked = String(rec.status || 'active').toLowerCase() === 'active';
                            var ftChk = document.getElementById('catFeaturedChk');
                            if (ftChk) ftChk.checked = Number(rec.is_featured || 0) === 1;
                            var mnChk = document.getElementById('catShowMenuChk');
                            if (mnChk && rec.show_menu !== undefined) mnChk.checked = Number(rec.show_menu) === 1;
                            var flChk = document.getElementById('catShowFiltersChk');
                            if (flChk && rec.show_filters !== undefined) flChk.checked = Number(rec.show_filters) === 1;

                            var h1Ed = document.querySelector('h1.wp-heading-inline');
                            if (h1Ed)
                                h1Ed.textContent = (isSubForm ? 'Edit Subcategory: ' : 'Edit Category: ') + rec.name;
                            var vBtn = document.querySelector('a[href*="/categories/view.php"]');
                            if (vBtn) vBtn.href = '/admin/catalogue/categories/view.php?id=' + rec.id;
                        }
                    }
                }

                // 8. Category & Subcategory View Pages
                if (cleanPath.indexOf('/admin/catalogue/categories/view.php') === 0) {
                    var vcId = Number(qParam('id') || 0);
                    var vc =
                        cats.find(function (c) {
                            return Number(c.id) === vcId;
                        }) || cats[0];
                    if (vc) {
                        var vcProds = prods.filter(function (p) {
                            return (
                                Number(p.category_id || 0) === Number(vc.id) ||
                                String(p.category || '').toLowerCase() === String(vc.name || '').toLowerCase()
                            );
                        });
                        var vcUnits = vcProds.reduce(function (a, p) {
                            return a + Number(p.stock_qty || 0);
                        }, 0);
                        var vcVal = vcProds.reduce(function (a, p) {
                            return a + Number(p.stock_qty || 0) * Number(p.wholesale_price || p.price || 0);
                        }, 0);
                        var vcSubs = Number(subCountMap[Number(vc.id)] || 0);
                        var hdrImg = document.querySelector('.wp-heading-wrap img');
                        if (hdrImg) hdrImg.src = cImg(vc.image);
                        var h1V = document.querySelector('h1.wp-heading-inline');
                        if (h1V) h1V.textContent = vc.name || 'Category';
                        var subInfo = h1V && h1V.nextElementSibling;
                        if (subInfo) {
                            subInfo.innerHTML =
                                'Slug: <code>/shop/' +
                                esc(vc.slug || '') +
                                '</code> • ' +
                                vcProds.length +
                                ' Active SKUs';
                        }
                        var edLnk = document.querySelector('a[href*="/categories/edit.php"]');
                        if (edLnk) edLnk.href = '/admin/catalogue/categories/edit.php?id=' + vc.id;
                        var kpiCards = document.querySelectorAll('.dt-cat-kpi-card');
                        if (kpiCards[0]) {
                            kpiCards[0].querySelector('.dt-cat-kpi-val').textContent = vcProds.length + ' SKUs';
                            kpiCards[0].querySelector('.dt-cat-kpi-sub').textContent = vcUnits + ' units in stock';
                        }
                        if (kpiCards[1]) {
                            kpiCards[1].querySelector('.dt-cat-kpi-val').textContent = String(vcSubs);
                        }
                        if (kpiCards[2]) {
                            kpiCards[2].querySelector('.dt-cat-kpi-val').textContent = moneyShort(vcVal);
                        }
                    }
                }
                if (cleanPath.indexOf('/admin/catalogue/subcategories/view.php') === 0) {
                    var vsId = Number(qParam('id') || 0);
                    var vs =
                        subs.find(function (s) {
                            return Number(s.id) === vsId;
                        }) || subs[0];
                    if (vs) {
                        var vsProds = prods.filter(function (p) {
                            return (
                                Number(p.subcategory_id || 0) === Number(vs.id) ||
                                Number(p.category_id || 0) === Number(vs.category_id)
                            );
                        });
                        var vsUnits = vsProds.reduce(function (a, p) {
                            return a + Number(p.stock_qty || 0);
                        }, 0);
                        var vsVal = vsProds.reduce(function (a, p) {
                            return a + Number(p.stock_qty || 0) * Number(p.wholesale_price || p.price || 0);
                        }, 0);
                        var sh1 = document.querySelector('h1.wp-heading-inline');
                        if (sh1) sh1.textContent = vs.name || 'Subcategory';
                        var sEd = document.querySelector('a[href*="/subcategories/edit.php"]');
                        if (sEd) sEd.href = '/admin/catalogue/subcategories/edit.php?id=' + vs.id;
                        var skCards = document.querySelectorAll('.dt-cat-kpi-card');
                        if (skCards[0]) {
                            skCards[0].querySelector('.dt-cat-kpi-val').textContent = vsProds.length + ' SKUs';
                            skCards[0].querySelector('.dt-cat-kpi-sub').textContent = vsUnits + ' units in stock';
                        }
                        if (skCards[2]) {
                            skCards[2].querySelector('.dt-cat-kpi-val').textContent = moneyShort(vsVal);
                        }
                    }
                }

                // 9. Collection Add/Edit Form (#collEditForm) & Collection View
                var collForm = document.getElementById('collEditForm');
                if (collForm) {
                    var availBox = document.getElementById('availProductsList');
                    if (availBox) {
                        availBox.innerHTML = prods.length
                            ? prods
                                  .map(function (p) {
                                      var pid = Number(p.id || 0);
                                      var pTitle = String(p.title || p.name || 'Product');
                                      var pSku = String(p.sku || 'SKU-' + pid);
                                      var pPrice = '\u20B9' + inr(p.wholesale_price || p.price || 0);
                                      var pPhoto = cImg(p.primary_image);
                                      return (
                                          '<div class="dt-assign-item" data-prod-id="' +
                                          pid +
                                          '" onclick="window.DT_COLLECTIONS.addProductToCollection(' +
                                          pid +
                                          ", '" +
                                          escJs(pTitle) +
                                          "', '" +
                                          escJs(pSku) +
                                          "', '" +
                                          escJs(pPrice) +
                                          "', '" +
                                          escJs(pPhoto) +
                                          '\')">' +
                                          '<div style="display:flex;align-items:center;gap:8px;min-width:0;"><img src="' +
                                          esc(pPhoto) +
                                          '" onerror="this.src=\'/assets/images/no-image.svg\';" style="width:28px;height:28px;border-radius:4px;object-fit:cover;flex-shrink:0;"><div style="min-width:0;"><strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
                                          esc(pTitle) +
                                          '</strong><div style="font-size:10px;color:#64748b;">' +
                                          esc(pSku) +
                                          ' • ' +
                                          esc(pPrice) +
                                          '</div></div></div>' +
                                          '<button type="button" class="dt-btn-action-sm pale-gold" style="height:20px;padding:0 6px;font-size:10px;flex-shrink:0;">+ Add</button></div>'
                                      );
                                  })
                                  .join('')
                            : '<div style="padding:12px;color:#64748B;font-size:11.5px;">No catalog products in D1 yet.</div>';
                    }
                    if (cleanPath.indexOf('/collections/edit.php') !== -1) {
                        var ecId = Number(qParam('id') || 0);
                        var colRec =
                            colls.find(function (c) {
                                return Number(c.id) === ecId;
                            }) || colls[0];
                        if (colRec) {
                            setValById('collId', colRec.id);
                            setValById('collTitle', colRec.title || '');
                            setValById('collSlug', colRec.slug || '');
                            setValById('collTagline', colRec.tagline || '');
                            setValById('collDesc', colRec.description || '');
                            setValById('collStartDate', colRec.start_date || '');
                            setValById('collEndDate', colRec.end_date || '');
                            var colImg = cImg(colRec.image_url);
                            setValById('collImageUrl', colImg);
                            var cPrevImg = document.getElementById('collBannerPreview');
                            if (cPrevImg) cPrevImg.src = colImg;
                            var cAct = document.getElementById('collActiveChk');
                            if (cAct) cAct.checked = String(colRec.status || 'active').toLowerCase() === 'active';
                            var cFeat = document.getElementById('collFeaturedChk');
                            if (cFeat) cFeat.checked = Number(colRec.is_featured || 0) === 1;

                            var ch1 = document.querySelector('h1.wp-heading-inline');
                            if (ch1) ch1.textContent = 'Edit Collection: ' + (colRec.title || '');
                            var cvLnk = document.querySelector('a[href*="/collections/view.php"]');
                            if (cvLnk) cvLnk.href = '/admin/catalogue/collections/view.php?id=' + colRec.id;

                            var assignedBox = document.getElementById('assignedProductsList');
                            if (assignedBox) {
                                assignedBox.innerHTML = '';
                                var apIds = [];
                                try {
                                    apIds = Array.isArray(colRec.product_ids)
                                        ? colRec.product_ids
                                        : JSON.parse(colRec.product_ids_json || '[]');
                                } catch {
                                    apIds = [];
                                }
                                var matchedP = prods.filter(function (p) {
                                    return apIds.map(Number).indexOf(Number(p.id)) !== -1;
                                });
                                if (matchedP.length && window.DT_COLLECTIONS) {
                                    matchedP.forEach(function (mp) {
                                        window.DT_COLLECTIONS.addProductToCollection(
                                            Number(mp.id),
                                            String(mp.title || mp.name || 'Product'),
                                            String(mp.sku || 'SKU-' + mp.id),
                                            '\u20B9' + inr(mp.wholesale_price || mp.price || 0),
                                            cImg(mp.primary_image)
                                        );
                                    });
                                } else {
                                    assignedBox.innerHTML =
                                        '<div class="dt-assign-empty" style="padding:14px;text-align:center;font-size:11.5px;color:#64748B;">Click products on the left to assign them to this collection.</div>';
                                }
                            }
                        }
                    }
                }
                if (cleanPath.indexOf('/admin/catalogue/collections/view.php') === 0) {
                    var vcColId = Number(qParam('id') || 0);
                    var vCol =
                        colls.find(function (c) {
                            return Number(c.id) === vcColId;
                        }) || colls[0];
                    if (vCol) {
                        var vPids = [];
                        try {
                            vPids = Array.isArray(vCol.product_ids)
                                ? vCol.product_ids
                                : JSON.parse(vCol.product_ids_json || '[]');
                        } catch {
                            vPids = [];
                        }
                        var cProds = prods.filter(function (p) {
                            return vPids.map(Number).indexOf(Number(p.id)) !== -1;
                        });
                        var cVal = cProds.reduce(function (a, p) {
                            return a + Number(p.stock_qty || 0) * Number(p.wholesale_price || p.price || 0);
                        }, 0);
                        var hdrCImg = document.querySelector('.wp-heading-wrap img');
                        if (hdrCImg) hdrCImg.src = cImg(vCol.image_url);
                        var cVh1 = document.querySelector('h1.wp-heading-inline');
                        if (cVh1) cVh1.textContent = vCol.title || 'Collection';
                        var cSub = cVh1 && cVh1.nextElementSibling;
                        if (cSub) {
                            cSub.innerHTML =
                                cProds.length +
                                ' SKUs Assigned • ' +
                                esc(vCol.description || 'Curated Catalogue Line') +
                                ' • Slug: <code>/collection/' +
                                esc(vCol.slug || '') +
                                '</code>';
                        }
                        var cEd = document.querySelector('a[href*="/collections/edit.php"]');
                        if (cEd) cEd.href = '/admin/catalogue/collections/edit.php?id=' + vCol.id;
                        var ckCards = document.querySelectorAll('.dt-cat-kpi-card');
                        if (ckCards[0])
                            ckCards[0].querySelector('.dt-cat-kpi-val').textContent = cProds.length + ' SKUs';
                        if (ckCards[1]) {
                            ckCards[1].querySelector('.dt-cat-kpi-val').textContent =
                                vCol.start_date || vCol.end_date
                                    ? String(vCol.start_date || '') + (vCol.end_date ? ' – ' + vCol.end_date : '')
                                    : String(vCol.status || 'Active');
                        }
                        if (ckCards[2]) ckCards[2].querySelector('.dt-cat-kpi-val').textContent = moneyShort(cVal);
                        if (ckCards[3]) {
                            ckCards[3].querySelector('.dt-cat-kpi-val').textContent = '\u2014';
                            ckCards[3].querySelector('.dt-cat-kpi-sub').textContent = 'view tracking not wired';
                        }
                    }
                }

                // 10. Banners List, Reorder & Edit (#dtBannerGridList / #editBannerForm)
                var banGrid = document.getElementById('dtBannerGridList');
                if (banGrid) {
                    setById('bannerHeaderTitle', 'Hero & Storefront Banners (' + banners.length + ' Live Rows)');
                    banGrid.innerHTML = banners.length
                        ? banners
                              .map(function (b) {
                                  var bid = Number(b.id || 0);
                                  var isAct = String(b.status || 'active').toLowerCase() === 'active';
                                  var bImg = cImg(b.image_url || b.image);
                                  return (
                                      '<div class="dt-banner-card" data-banner-id="' +
                                      bid +
                                      '">' +
                                      '<div class="dt-banner-preview-box"><img src="' +
                                      esc(bImg) +
                                      '" class="dt-banner-preview" alt="' +
                                      esc(b.title || 'Banner') +
                                      '" onerror="this.src=\'/assets/images/no-image.svg\';"></div>' +
                                      '<div class="dt-banner-content">' +
                                      '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;"><strong style="font-size:13px;color:#181512;">' +
                                      esc(b.title || 'Untitled Banner') +
                                      '</strong><span class="dt-badge ' +
                                      (isAct ? 'green' : 'red') +
                                      '" style="cursor:pointer;" onclick="window.dtToggleBannerStatus(this, ' +
                                      bid +
                                      ')">' +
                                      (isAct ? 'Active' : 'Inactive') +
                                      '</span></div>' +
                                      '<div class="dt-size-badge-wrap"><span class="dt-size-pill desktop">Desktop Hero</span><span class="dt-size-pill mobile">Mobile Fit</span></div>' +
                                      '<div style="font-size:11px;color:#64748b;margin:2px 0;">Target: <code>' +
                                      esc(b.cta_link || '/shop') +
                                      '</code></div>' +
                                      '<div class="dt-banner-meta"><span>Slot: ' +
                                      esc(b.placement || 'hero') +
                                      '</span><span style="color:#15803D;font-weight:700;">Priority #' +
                                      Number(b.display_order || 1) +
                                      '</span></div>' +
                                      '<div style="display:flex;gap:6px;margin-top:10px;">' +
                                      '<a href="/admin/catalogue/banners/edit.php?id=' +
                                      bid +
                                      '" class="dt-btn-action-sm pale-gold" style="flex:1;height:26px;font-size:11px;justify-content:center;text-decoration:none;">Edit Banner</a>' +
                                      '<button type="button" class="dt-btn-action-sm danger" onclick="window.dtDeleteBannerCard(this, ' +
                                      bid +
                                      ", '" +
                                      escJs(b.title || 'Banner') +
                                      '\')" style="height:26px;padding:0 8px;font-size:11px;"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>' +
                                      '</div></div></div>'
                                  );
                              })
                              .join('')
                        : '<p style="color:#64748b;font-size:12.5px;">No banners found in D1 yet. Click <strong>+ Add Banner</strong> to publish one live.</p>';
                }
                var editBanForm = document.getElementById('editBannerForm');
                if (editBanForm) {
                    var ebId = Number(qParam('id') || 0);
                    var bRec =
                        banners.find(function (b) {
                            return Number(b.id) === ebId;
                        }) || banners[0];
                    if (bRec) {
                        editBanForm.dataset.bannerId = String(bRec.id);
                        editBanForm.setAttribute(
                            'onsubmit',
                            'return window.saveBannerForm(event, ' + Number(bRec.id) + ')'
                        );
                        var bh1 = document.querySelector('h1.wp-heading-inline');
                        if (bh1) bh1.textContent = 'Edit Banner: ' + (bRec.title || '');
                        setValById('bannerTitle', bRec.title || '');
                        setValById('bannerSubtitle', bRec.subtitle || '');
                        setValById('bannerCta', bRec.cta_text || '');
                        setValById('bannerLink', bRec.cta_link || '/shop');
                        setValById('bannerSlot', (bRec.placement || 'hero').toLowerCase());
                        setValById('bannerPriority', bRec.display_order || 1);
                        setValById('bannerStatus', (bRec.status || 'active').toLowerCase());
                        var bDesk = cImg(bRec.image_url || bRec.image);
                        var bMob = cImg(bRec.image_mobile_url || bRec.image_mobile || bDesk);
                        ['deskBannerPreview', 'liveDeskImg'].forEach(function (id) {
                            var el = document.getElementById(id);
                            if (el) el.src = bDesk;
                        });
                        ['mobileBannerPreview', 'liveMobImg'].forEach(function (id) {
                            var el = document.getElementById(id);
                            if (el) el.src = bMob;
                        });
                    }
                }

                // 11. Navigation Builder (#navMenuList / #navQuickCatsBox)
                var navQuick = document.getElementById('navQuickCatsBox');
                if (navQuick) {
                    var qBtns = cats
                        .slice(0, 6)
                        .map(function (c) {
                            return (
                                '<button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_NAVIGATION.quickAdd(\'' +
                                escJs(c.name) +
                                "', '/shop/category/" +
                                escJs(c.slug) +
                                '\')" style="justify-content:space-between;height:26px;font-size:11px;"><span>' +
                                esc(c.name) +
                                '</span><span style="color:#8A681F;font-weight:800;">+ Add</span></button>'
                            );
                        })
                        .concat(
                            colls.slice(0, 3).map(function (col) {
                                return (
                                    '<button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_NAVIGATION.quickAdd(\'' +
                                    escJs(col.title) +
                                    "', '/collection/" +
                                    escJs(col.slug) +
                                    '\')" style="justify-content:space-between;height:26px;font-size:11px;"><span>' +
                                    esc(col.title) +
                                    '</span><span style="color:#8A681F;font-weight:800;">+ Add</span></button>'
                                );
                            })
                        );
                    if (qBtns.length) navQuick.innerHTML = qBtns.join('');
                }
                var navListEl = document.getElementById('navMenuList');
                if (navListEl && window.DT_NAVIGATION) {
                    var seedItems = navItems.length
                        ? navItems
                        : cats.slice(0, 5).map(function (c) {
                              return {
                                  label: c.name,
                                  url: '/shop/category/' + c.slug,
                                  is_child: false,
                              };
                          });
                    if (seedItems.length) {
                        navListEl.innerHTML = '';
                        seedItems.forEach(function (it) {
                            window.DT_NAVIGATION.insertItem(
                                it.label || it.title || 'Link',
                                it.url || '/shop',
                                !!it.is_child
                            );
                        });
                    } else if (window.DT_NAVIGATION.syncPreviews) {
                        window.DT_NAVIGATION.syncPreviews();
                    }
                }

                // 12. Visual Merchandising Panel (#dtMerchGrid)
                var merchGrid = document.getElementById('dtMerchGrid');
                var merchSel = document.getElementById('merchCategorySelect');
                if (merchGrid && merchSel) {
                    var activeCatFilterId =
                        cleanPath.indexOf('/admin/catalogue/categories/view.php') === 0 ? Number(qParam('id') || 0) : 0;
                    var opts =
                        '<option value="all" data-cat-name="All Categories">All Catalog Categories (' +
                        prods.length +
                        ' SKUs)</option>' +
                        cats
                            .map(function (c) {
                                return (
                                    '<option value="' +
                                    Number(c.id || 0) +
                                    '" data-cat-name="' +
                                    esc(c.name) +
                                    '"' +
                                    (activeCatFilterId === Number(c.id) ? ' selected' : '') +
                                    '>' +
                                    esc(c.name) +
                                    ' (' +
                                    getCatProdCount(c) +
                                    ' SKUs)</option>'
                                );
                            })
                            .join('');
                    merchSel.innerHTML = opts;

                    var renderMerchGrid = function (catIdVal, catLabelName) {
                        var filtered =
                            !catIdVal || catIdVal === 'all'
                                ? prods.slice()
                                : prods.filter(function (p) {
                                      return (
                                          Number(p.category_id || 0) === Number(catIdVal) ||
                                          String(p.category || '').toLowerCase() ===
                                              String(catLabelName || '').toLowerCase()
                                      );
                                  });
                        var ruleKey = catLabelName || 'All Categories';
                        var savedList = Array.isArray(merchRules[ruleKey]) ? merchRules[ruleKey] : [];
                        var ruleMap = {};
                        savedList.forEach(function (r) {
                            ruleMap[String(r.id)] = r;
                        });
                        filtered.sort(function (a, b) {
                            var ra = ruleMap[String(a.id)] || ruleMap['merch-item-' + a.id];
                            var rb = ruleMap[String(b.id)] || ruleMap['merch-item-' + b.id];
                            if (ra && ra.pinned !== (rb && rb.pinned)) return ra && ra.pinned ? -1 : 1;
                            return Number((ra && ra.position) || 999) - Number((rb && rb.position) || 999);
                        });
                        setById('merchHeaderTitle', 'Visual Merchandising: ' + ruleKey + ' (Position Priority)');
                        var totalM = filtered.length;
                        merchGrid.innerHTML = totalM
                            ? filtered
                                  .slice(0, 16)
                                  .map(function (mp, mIdx) {
                                      var mId = Number(mp.id || mIdx + 1);
                                      var rItem = ruleMap[String(mId)] || ruleMap['merch-item-' + mId] || {};
                                      var isPinned =
                                          rItem.pinned !== undefined
                                              ? !!rItem.pinned
                                              : Number(mp.is_featured || 0) === 1;
                                      var isHidden = !!rItem.hidden;
                                      var mPos = Number(rItem.position || mIdx + 1);
                                      var posOpts = '';
                                      for (var pOpt = 1; pOpt <= totalM; pOpt++) {
                                          posOpts +=
                                              '<option value="' +
                                              pOpt +
                                              '"' +
                                              (pOpt === mPos ? ' selected' : '') +
                                              '>Pos ' +
                                              pOpt +
                                              '</option>';
                                      }
                                      var mTitle = String(mp.title || mp.name || 'Product');
                                      return (
                                          '<div class="dt-merch-item ' +
                                          (isPinned ? 'is-pinned' : '') +
                                          (isHidden ? ' is-hidden' : '') +
                                          '" id="merch-item-' +
                                          mId +
                                          '" data-product-id="' +
                                          mId +
                                          '" style="' +
                                          (isHidden ? 'opacity:0.48;' : '') +
                                          '">' +
                                          '<span class="dt-merch-rank-badge">#' +
                                          (mIdx + 1) +
                                          (isPinned ? ' PINNED' : '') +
                                          '</span>' +
                                          '<img src="' +
                                          esc(cImg(mp.primary_image)) +
                                          '" onerror="this.src=\'/assets/images/no-image.svg\';" class="dt-merch-img" alt="' +
                                          esc(mTitle) +
                                          '">' +
                                          '<strong style="font-size:12px;color:#181512;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
                                          esc(mTitle) +
                                          '</strong>' +
                                          '<div style="font-size:11px;color:#15803D;font-weight:700;margin:2px 0;">\u20B9' +
                                          inr(mp.wholesale_price || mp.price || 0) +
                                          ' <small style="color:#64748b;">(Wholesale)</small></div>' +
                                          '<div class="dt-merch-ctrls">' +
                                          '<select class="dt-merch-pos-select" title="Display position">' +
                                          posOpts +
                                          '</select>' +
                                          '<button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_MERCH.togglePin(this, \'merch-item-' +
                                          mId +
                                          "', '" +
                                          escJs(mTitle) +
                                          '\')" style="height:22px;padding:0 6px;font-size:10px;"><span>' +
                                          (isPinned ? 'Pinned' : 'Pin') +
                                          '</span></button>' +
                                          '<button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_MERCH.toggleHide(this, \'merch-item-' +
                                          mId +
                                          "', '" +
                                          escJs(mTitle) +
                                          '\')" style="height:22px;padding:0 5px;font-size:10px;" title="Toggle visibility"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg></button>' +
                                          '</div></div>'
                                      );
                                  })
                                  .join('')
                            : '<div style="grid-column:1 / -1;text-align:center;padding:24px;color:#64748B;">No products assigned to this category yet.</div>';
                    };

                    if (window.DT_CATALOGUE) {
                        window.DT_CATALOGUE.filterMerchByCategory = function (selEl) {
                            var opt = selEl.selectedOptions && selEl.selectedOptions[0];
                            renderMerchGrid(selEl.value, opt ? opt.dataset.catName : 'All Categories');
                        };
                    }
                    var initOpt = merchSel.selectedOptions && merchSel.selectedOptions[0];
                    renderMerchGrid(merchSel.value || 'all', initOpt ? initOpt.dataset.catName : 'All Categories');
                }

                // 13. SEO Panel (/admin/catalogue/seo/* & embedded)
                setById('serpHostOrigin', window.location.host || 'dtbrands.shop');
                setById('seoCatCountLabel', 'Categories SEO (' + cats.length + ')');
                setById('seoCollCountLabel', 'Collections SEO (' + colls.length + ')');

                var seoMap = {};
                seoRows.forEach(function (r) {
                    if (r && r.page_route) seoMap[String(r.page_route)] = r;
                });
                var applySeoRoute = function (routeStr, entityName) {
                    var saved = seoMap[routeStr] || {};
                    var cleanName = entityName || "DT Brand's Official Store";
                    var titleVal =
                        saved.meta_title ||
                        (routeStr === '/'
                            ? "DT Brand's | Surat Direct Wholesale Sarees & Lehengas"
                            : 'Pure ' + cleanName + " Wholesale | DT Brand's Surat");
                    var descVal =
                        saved.meta_description ||
                        'Buy authentic pure ' +
                            cleanName +
                            ' at direct Surat factory wholesale rates. Certified handloom and luxury weaves with fast depot dispatch.';
                    var kwVal =
                        saved.meta_keywords ||
                        cleanName.toLowerCase() + ' wholesale, surat textile depot, bulk lot price, dt brands surat';
                    setValById('seoRouteInput', routeStr);
                    setValById('seoTitleInput', titleVal);
                    setValById('seoDescInput', descVal);
                    setValById('seoKeywordsInput', kwVal);
                    setById('serpTitleDisplay', titleVal);
                    setById('serpDescDisplay', descVal);
                    setById('serpRoutePath', routeStr.replace(/^\/+/, '') || 'home');
                    setById('seoTitleCount', titleVal.length + ' / 60');
                    setById('seoDescCount', descVal.length + ' / 160');
                };

                var seoSel = document.getElementById('seoTargetSelect');
                if (seoSel) {
                    if (cleanPath.indexOf('/seo/category.php') !== -1) {
                        seoSel.innerHTML = cats.length
                            ? cats
                                  .map(function (c) {
                                      return (
                                          '<option value="/shop/category/' +
                                          esc(c.slug) +
                                          '">' +
                                          esc(c.name) +
                                          '</option>'
                                      );
                                  })
                                  .join('')
                            : '<option value="/shop">Shop Catalog</option>';
                    } else if (cleanPath.indexOf('/seo/collections.php') !== -1) {
                        seoSel.innerHTML = colls.length
                            ? colls
                                  .map(function (c) {
                                      return (
                                          '<option value="/collection/' +
                                          esc(c.slug) +
                                          '">' +
                                          esc(c.title) +
                                          '</option>'
                                      );
                                  })
                                  .join('')
                            : '<option value="/collection">Featured Collections</option>';
                    }
                    seoSel.onchange = function () {
                        var op = seoSel.selectedOptions && seoSel.selectedOptions[0];
                        applySeoRoute(seoSel.value, op ? op.textContent : '');
                    };
                    var initSeoOp = seoSel.selectedOptions && seoSel.selectedOptions[0];
                    if (seoSel.value) applySeoRoute(seoSel.value, initSeoOp ? initSeoOp.textContent : '');
                } else {
                    var curRoute = document.getElementById('seoRouteInput')?.value;
                    if (curRoute && seoMap[curRoute]) {
                        applySeoRoute(curRoute, seoMap[curRoute].meta_title || '');
                    }
                }
            })
            .catch(function () {});
    }

    function boot() {
        hydrateSettings();
        hydrateProductsStudioSuite();
        hydrateCatalogueSuite();
        hydrateOrdersList();
        hydrateOrderDetailAndDocs();
        hydrateCustomersPages();
        hydrateCoupons();
        hydrateInventory();
        hydrateUsersAndMedia();
        hydrateExtendedModules();
        _bootFinished = true;
        setTimeout(markHydrationDone, 0);
    }
    window.DTAdminLiveHydrator = {
        refreshCurrent: function () {
            hydrateProductsStudioSuite();
            hydrateCatalogueSuite();
        },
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

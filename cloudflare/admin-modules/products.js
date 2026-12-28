/**
 * DT Brand's Admin Lazy Module: products
 * Loaded on-demand ONLY for matching /admin/* routes.
 */
(function () {
    'use strict';
    var C = window.__dtHydratorCore;
    if (!C) return;
    var esc = C.esc,
        escJs = C.escJs,
        inr = C.inr,
        RUPEE_SVG = C.RUPEE_SVG,
        qParam = C.qParam,
        apiJson = C.apiJson,
        path = C.path;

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
                                            (isDraft
                                                ? ' <span style="font-size:10px;color:#64748B;">— Draft</span>'
                                                : '') +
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
                                            "('" +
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
                            var si =
                                document.getElementById('wpSearchInput') ||
                                document.getElementById('wpProductSearchInput');
                            if (si) si.value = uSearch;
                        }
                        if ((uCat || uBrand) && typeof window.applyWpFilters === 'function') window.applyWpFilters();
                        else if (uStatus && typeof window.filterWpProducts === 'function')
                            window.filterWpProducts(uStatus, null);
                        else if (uSearch && typeof window.searchWpProducts === 'function')
                            window.searchWpProducts(uSearch);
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
                            newArrEl.checked = Number(prod.is_new_arrival || 0) === 1 || prod.is_new_arrival === true;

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
                                      var sImg = String(s.image || s.banner_image || '').trim();
                                      var sParent = String(s.parent_name || s.category_name || '').trim();
                                      var sFeat = Number(s.is_featured || 0) === 1;
                                      var thumbHtml =
                                          sImg && !/no-image/i.test(sImg)
                                              ? '<img src="' +
                                                esc(sImg) +
                                                '" alt="' +
                                                esc(s.name || '') +
                                                '" style="width:42px;height:42px;border-radius:8px;object-fit:cover;object-position:top center;border:1.5px solid #D4AF37;background:#FAF5E8;flex-shrink:0;" onerror="this.style.display=\'none\';" />'
                                              : '<div style="width:42px;height:42px;border-radius:8px;border:1.5px dashed #CBD5E1;background:#F8FAFC;color:#94A3B8;font-size:9px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;">No Img</div>';
                                      return (
                                          '<tr data-parent="' +
                                          esc(sParent) +
                                          '" style="border-bottom:1px solid #f0f0f1;"><td style="padding:12px;"><div style="display:flex;align-items:center;gap:10px;">' +
                                          thumbHtml +
                                          '<div style="min-width:0;"><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><strong style="font-size:13.5px;color:#181512;">' +
                                          esc(s.name) +
                                          '</strong>' +
                                          (sFeat
                                              ? '<span class="adm-badge" style="background:#FEF3C7;border:1px solid #F59E0B;color:#92400E;font-size:9.5px;font-weight:800;padding:1px 6px;border-radius:999px;">&#9733; Featured</span>'
                                              : '') +
                                          '</div><code style="font-size:11px;color:#646970;background:#f0f0f1;padding:1px 5px;border-radius:3px;">' +
                                          esc(s.slug) +
                                          '</code>' +
                                          (Number(s.display_order || 1) > 0
                                              ? ' <span style="font-size:10px;color:#64748B;font-weight:700;">#' +
                                                Number(s.display_order || 1) +
                                                '</span>'
                                              : '') +
                                          '</div></div></td><td style="padding:12px 10px;"><a href="/admin/products/categories/view.php?id=' +
                                          Number(s.category_id || 0) +
                                          '" style="text-decoration:none;"><span class="adm-badge" style="background:#FAF5E8;border:1px solid #D4AF37;color:#8A681F;font-size:11px;font-weight:700;">' +
                                          esc(sParent || '\u2014') +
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
            var isEditSub = cleanPath.indexOf('edit.php') !== -1;
            var subId = parseInt(qParam('id') || '0', 10) || 0;
            var headIdEl = document.getElementById('subcatHeadingId');
            if (isEditSub && headIdEl && subId > 0) headIdEl.textContent = '#' + subId;

            window.dtAutoSubcatSlug = function () {
                var nEl = document.getElementById('subcatName');
                var sEl = document.getElementById('subcatSlug');
                if (!nEl || !sEl) return;
                if (sEl.dataset.manual === '1') return;
                sEl.value = String(nEl.value || '')
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/(^-|-$)+/g, '');
            };
            var slugInputEl = document.getElementById('subcatSlug');
            if (slugInputEl) {
                slugInputEl.addEventListener('input', function () {
                    slugInputEl.dataset.manual = '1';
                });
            }

            window.dtSubcatPreviewImg = function (inputId, prevId) {
                var el = document.getElementById(inputId);
                var prev = document.getElementById(prevId);
                if (!prev) return;
                var url = el ? String(el.value || '').trim() : '';
                if (!url) {
                    prev.innerHTML = prevId.indexOf('Banner') !== -1 ? 'No Banner' : 'No Img';
                    return;
                }
                prev.innerHTML =
                    '<img src="' +
                    esc(url) +
                    '" alt="Preview" style="width:100%;height:100%;object-fit:cover;object-position:top center;display:block;" onerror="this.parentNode.textContent=\'Invalid URL\';" />';
            };
            window.dtSubcatClearImg = function (inputId, prevId, statusId) {
                var el = document.getElementById(inputId);
                if (el) el.value = '';
                window.dtSubcatPreviewImg(inputId, prevId);
                var st = document.getElementById(statusId);
                if (st) {
                    st.textContent = 'Cleared';
                    st.style.color = '#64748B';
                }
            };
            window.dtSubcatUploadPhoto = async function (fileInput, targetInputId, prevId, statusId) {
                var file = fileInput && fileInput.files && fileInput.files[0];
                if (!file) return;
                var stEl = document.getElementById(statusId);
                var setSt = function (msg, color) {
                    if (stEl) {
                        stEl.textContent = msg;
                        stEl.style.color = color || '#64748B';
                    }
                };
                setSt('Uploading...', '#8A681F');
                try {
                    var csrf =
                        window.DT_ADMIN_CSRF_TOKEN ||
                        window.DT_CSRF_TOKEN ||
                        (document.querySelector('meta[name="csrf-token"]') || {}).content ||
                        '';
                    var uploadedUrl = '';
                    if (typeof window.dtSmartUploadMedia === 'function') {
                        var r = await window.dtSmartUploadMedia(file, {
                            csrfToken: csrf,
                            onProgress: function (p) {
                                setSt((p.message || 'Uploading') + ' ' + Math.round(p.pct || 0) + '%', '#8A681F');
                            },
                        });
                        uploadedUrl = (r && r.payload && (r.payload.url || r.payload.public_url)) || '';
                    } else {
                        var fd = new FormData();
                        fd.append('file', file);
                        var resp = await fetch('/api/upload.php', {
                            method: 'POST',
                            credentials: 'same-origin',
                            headers: csrf ? { 'X-CSRF-Token': csrf } : {},
                            body: fd,
                        });
                        var d = await resp.json().catch(function () {
                            return {};
                        });
                        if (!resp.ok || !d.success) throw new Error(d.message || 'HTTP ' + resp.status);
                        uploadedUrl = d.url || d.public_url || '';
                    }
                    if (!uploadedUrl) throw new Error('No URL returned.');
                    var target = document.getElementById(targetInputId);
                    if (target) target.value = uploadedUrl;
                    window.dtSubcatPreviewImg(targetInputId, prevId);
                    setSt('Uploaded \u2713', '#15803D');
                    if (typeof window.showToast === 'function') window.showToast('Photo uploaded!', 'success');
                } catch (err) {
                    setSt('Upload failed', '#DC2626');
                    if (typeof window.showToast === 'function')
                        window.showToast((err && err.message) || 'Upload failed.', 'error');
                } finally {
                    fileInput.value = '';
                }
            };

            function broadcastTaxSync() {
                try {
                    if (typeof BroadcastChannel !== 'undefined') {
                        var bc = new BroadcastChannel('dt_catalog_live_sync');
                        bc.postMessage({ type: 'taxonomy_updated', ts: Date.now() });
                        bc.close();
                    }
                } catch (e) {}
            }

            function saveSubcatForm(mode, ev) {
                if (ev && ev.preventDefault) ev.preventDefault();
                var nm = ((document.getElementById('subcatName') || {}).value || '').trim();
                var cid = ((document.getElementById('subcatParent') || {}).value || '').trim();
                if (!nm || !cid) {
                    if (typeof window.showToast === 'function')
                        window.showToast('Please enter subcategory name and parent category.', 'error');
                    return false;
                }
                var sl = ((document.getElementById('subcatSlug') || {}).value || '').trim();
                var st = ((document.getElementById('subcatStatus') || {}).value || 'active').trim();
                var img = ((document.getElementById('subcatImage') || {}).value || '').trim();
                var ban = ((document.getElementById('subcatBannerImage') || {}).value || '').trim();
                var ord = parseInt((document.getElementById('subcatDisplayOrder') || {}).value || '1', 10) || 1;
                var style = ((document.getElementById('subcatDisplayStyle') || {}).value || 'Grid').trim();
                var feat = !!(
                    document.getElementById('subcatFeatured') && document.getElementById('subcatFeatured').checked
                );
                var desc = ((document.getElementById('subcatDesc') || {}).value || '').trim();
                var csrf =
                    window.DT_ADMIN_CSRF_TOKEN ||
                    window.DT_CSRF_TOKEN ||
                    (document.querySelector('meta[name="csrf-token"]') || {}).content ||
                    '';
                var btn = document.getElementById('subcatSubmitBtn');
                var oldTxt = btn ? btn.textContent : '';
                if (btn) {
                    btn.disabled = true;
                    btn.textContent = 'Saving...';
                }
                var payload = {
                    action: mode === 'edit' ? 'update_subcategory' : 'create_subcategory',
                    id: mode === 'edit' ? subId : undefined,
                    name: nm,
                    category_id: Number(cid),
                    slug: sl,
                    status: st,
                    image: img,
                    banner_image: ban || img,
                    display_order: ord,
                    display_style: style,
                    is_featured: feat,
                    description: desc,
                    _csrf: csrf,
                };
                fetch('/api/categories.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: Object.assign(
                        { 'Content-Type': 'application/json' },
                        csrf ? { 'X-CSRF-Token': csrf } : {}
                    ),
                    body: JSON.stringify(payload),
                })
                    .then(function (r) {
                        return r.json().catch(function () {
                            return {};
                        });
                    })
                    .then(function (res) {
                        if (btn) {
                            btn.disabled = false;
                            btn.textContent = oldTxt;
                        }
                        if (res && res.success) {
                            broadcastTaxSync();
                            if (typeof window.showToast === 'function')
                                window.showToast(
                                    mode === 'edit'
                                        ? 'Subcategory saved & synced live!'
                                        : 'Subcategory created & synced live!',
                                    'success'
                                );
                            setTimeout(function () {
                                window.location.href = '/admin/products/subcategories/';
                            }, 350);
                        } else if (typeof window.showToast === 'function') {
                            window.showToast((res && res.message) || 'Could not save subcategory', 'error');
                        }
                    })
                    .catch(function () {
                        if (btn) {
                            btn.disabled = false;
                            btn.textContent = oldTxt;
                        }
                        if (typeof window.showToast === 'function')
                            window.showToast('Network error saving subcategory.', 'error');
                    });
                return false;
            }

            window.submitAddSubcat = function (ev) {
                return saveSubcatForm('add', ev);
            };
            window.submitEditSubcat = function (ev) {
                return saveSubcatForm('edit', ev);
            };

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
                    if (isEditSub) {
                        var sc = subs.find(function (x) {
                            return Number(x.id) === subId;
                        });
                        if (sc) {
                            document.title = 'Edit ' + (sc.name || 'Subcategory') + " \u2014 DT Brand's";
                            if (headIdEl) headIdEl.textContent = '#' + Number(sc.id);
                            setValById('subcatName', sc.name || '');
                            setValById('subcatSlug', sc.slug || '');
                            if (slugInputEl) slugInputEl.dataset.manual = '1';
                            if (pSel) pSel.value = String(sc.category_id || '');
                            setValById('subcatStatus', sc.status || 'active');
                            setValById('subcatImage', sc.image || '');
                            setValById('subcatBannerImage', sc.banner_image || '');
                            setValById('subcatDisplayOrder', String(sc.display_order || 1));
                            setValById('subcatDisplayStyle', sc.display_style || 'Grid');
                            setValById('subcatDesc', sc.description || '');
                            var featEl = document.getElementById('subcatFeatured');
                            if (featEl) featEl.checked = Number(sc.is_featured || 0) === 1;
                            window.dtSubcatPreviewImg('subcatImage', 'subcatImgPrev');
                            window.dtSubcatPreviewImg('subcatBannerImage', 'subcatBannerPrev');
                        }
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
                                          (isActive
                                              ? '#FFFBEB;border:1px solid #FDE68A;color:#92400E;'
                                              : '#F0FDF4;border:1px solid #BBF7D0;color:#15803D;') +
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
                            'Explore official ' + b.name + " catalog at factory wholesale prices from DT Brand's Surat."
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
                                return r
                                    .json()
                                    .catch(function () {
                                        return {};
                                    })
                                    .then(function (res) {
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
                        window.showToast(
                            'Auto-cleaned ' + data.pruned_orphans + ' orphan variant(s) from deleted products.',
                            'success'
                        );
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
                                          (r.city && r.city !== 'India'
                                              ? '<span style="font-size:10.5px;color:#705114;background:#FAF3DE;border:1px solid #E5D4A0;padding:1px 6px;border-radius:999px;font-weight:700;display:inline-block;margin:2px 4px 0 0;">' +
                                                esc(r.city) +
                                                '</span>'
                                              : '') +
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
                                          ((Array.isArray(r.photos) && r.photos.length) ||
                                          (Array.isArray(r.videos) && r.videos.length)
                                              ? '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;">' +
                                                (r.photos || [])
                                                    .map(function (u) {
                                                        return (
                                                            '<a href="' +
                                                            esc(u) +
                                                            '" target="_blank" rel="noopener" style="width:42px;height:42px;border-radius:6px;overflow:hidden;border:1px solid #D4AF37;display:block;"><img src="' +
                                                            esc(u) +
                                                            '" style="width:100%;height:100%;object-fit:cover;display:block;" alt="Photo"></a>'
                                                        );
                                                    })
                                                    .join('') +
                                                (r.videos || [])
                                                    .map(function (u) {
                                                        return (
                                                            '<video src="' +
                                                            esc(u) +
                                                            '" controls playsinline preload="metadata" style="width:62px;height:42px;border-radius:6px;background:#111;border:1px solid #D4AF37;object-fit:cover;"></video>'
                                                        );
                                                    })
                                                    .join('') +
                                                '</div>'
                                              : '') +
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

    window.__dtHydratorModules = window.__dtHydratorModules || {};
    window.__dtHydratorModules.products = function () {
        hydrateProductsStudioSuite();
    };
    window.__dtHydratorModules.products();
})();

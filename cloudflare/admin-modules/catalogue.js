/**
 * DT Brand's Admin Lazy Module: catalogue
 * Loaded on-demand ONLY for matching /admin/* routes.
 */
(function () {
    'use strict';
    var C = window.__dtHydratorCore;
    if (!C) return;
    var esc = C.esc, escJs = C.escJs, inr = C.inr, RUPEE_SVG = C.RUPEE_SVG, qParam = C.qParam, apiJson = C.apiJson, path = C.path;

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
                                        '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" style="width:100%;height:120px;object-fit:cover;border-radius:4px;margin-bottom:6px;">' +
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
                                      '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" style="width:36px;height:36px;border-radius:4px;object-fit:cover;border:1px solid #e2e8f0;"></td>' +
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
                                      '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" class="dt-coll-banner" alt="' +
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
                                      '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" style="width:40px;height:28px;border-radius:3px;object-fit:cover;border:1px solid #e2e8f0;"></td>' +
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
                                                    '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" style="width:22px;height:22px;border-radius:3px;object-fit:cover;"><span style="font-weight:600;font-size:12px;">' +
                                                    esc(sc.name) +
                                                    '</span></div><div class="dt-tree-actions" style="display:flex;align-items:center;gap:6px;"><button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_HIERARCHY.moveUp(\'' +
                                                    snId +
                                                    '\')" title="Move Up" style="height:22px;padding:0 5px;"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"></polyline></svg></button><button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_HIERARCHY.moveDown(\'' +
                                                    snId +
                                                    '\')" title="Move Down" style="height:22px;padding:0 5px;"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg></button><a href="/admin/products/subcategories/edit.php?id=' +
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
                                      '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" style="width:26px;height:26px;border-radius:4px;object-fit:cover;"><div><a href="/admin/products/categories/view.php?id=' +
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
                                      '\')" title="Move Down" style="height:24px;padding:0 6px;"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg></button><a href="/admin/products/categories/edit.php?id=' +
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
                                      '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" style="width:32px;height:32px;border-radius:4px;object-fit:cover;border:1px solid #e2e8f0;"></td>' +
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
                            var banU = cImg(rec.banner_image, '/assets/images/product2.webp');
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
                                          '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" style="width:28px;height:28px;border-radius:4px;object-fit:cover;flex-shrink:0;"><div style="min-width:0;"><strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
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
                                      '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';"></div>' +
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
                                          '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" class="dt-merch-img" alt="' +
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
            .catch(function (err) {
                if (typeof console !== 'undefined' && console.warn) console.warn('[DT Admin Catalogue]', (err && err.message) || err);
            });
    }


    window.__dtHydratorModules = window.__dtHydratorModules || {};
    window.__dtHydratorModules.catalogue = function () { hydrateCatalogueSuite(); };
    window.__dtHydratorModules.catalogue();
})();

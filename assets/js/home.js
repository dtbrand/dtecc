(function () {
    'use strict';

    var products = window.shopProductsData || [];
    window.allProducts = products;

    /* ── Global Luxury Designer Toast Helper ── */
    window.showToast = function (msg, explicitType) {
        var container = document.getElementById('toastContainer') || document.getElementById('wsToastContainer');
        if (!container) {
            container = document.createElement('div');
            container.id = 'toastContainer';
            container.className = 'toast-container';
            document.body.appendChild(container);
        }

        var raw = String(msg || '').trim();
        var cleanText = raw.replace(/^[\s\u2713\u2661\u2728\p{Extended_Pictographic}]+/u, '').trim();
        if (!cleanText) cleanText = raw;

        var lower = raw.toLowerCase();
        var badgeType = explicitType || 'success';
        var iconSvg = '';

        if (
            explicitType === 'cart' ||
            lower.indexOf('cart') !== -1 ||
            lower.indexOf('bag') !== -1 ||
            lower.indexOf('lot') !== -1 ||
            lower.indexOf('pcs') !== -1
        ) {
            badgeType = 'cart';
            iconSvg =
                '<svg class="toast-svg-cart" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>';
        } else if (
            explicitType === 'wishlist' ||
            lower.indexOf('wishlist') !== -1 ||
            lower.indexOf('saved') !== -1 ||
            lower.indexOf('heart') !== -1
        ) {
            badgeType = 'wishlist';
            iconSvg =
                '<svg class="toast-svg-heart" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>';
        } else if (
            explicitType === 'filter' ||
            lower.indexOf('filter') !== -1 ||
            lower.indexOf('lots') !== -1 ||
            lower.indexOf('category') !== -1 ||
            lower.indexOf('saree') !== -1 ||
            lower.indexOf('lehenga') !== -1 ||
            lower.indexOf('kurti') !== -1 ||
            lower.indexOf('available') !== -1
        ) {
            badgeType = 'filter';
            iconSvg =
                '<svg class="toast-svg-sparkle" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"></path><circle cx="12" cy="12" r="3" fill="#FAF5E8"></circle></svg>';
        } else if (
            explicitType === 'order' ||
            lower.indexOf('order') !== -1 ||
            lower.indexOf('tracking') !== -1 ||
            lower.indexOf('awb') !== -1 ||
            lower.indexOf('pdf') !== -1 ||
            lower.indexOf('csv') !== -1 ||
            lower.indexOf('statement') !== -1
        ) {
            badgeType = 'order';
            iconSvg =
                '<svg class="toast-svg-package" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>';
        } else {
            badgeType = 'success';
            iconSvg =
                '<svg class="toast-svg-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>';
        }

        var t = document.createElement('div');
        t.className = 'ws-toast toast';
        t.style.setProperty('--toast-duration', '3.2s');

        t.innerHTML =
            '<div class="ws-toast-icon-badge toast-icon-badge badge-' +
            badgeType +
            '">' +
            iconSvg +
            '</div>' +
            '<div class="ws-toast-msg toast-msg">' +
            cleanText +
            '</div>' +
            '<button type="button" class="ws-toast-close-btn toast-close-btn" aria-label="Close"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>' +
            '<div class="ws-toast-progress toast-progress"></div>';

        var closeBtn = t.querySelector('.ws-toast-close-btn');
        if (closeBtn) {
            closeBtn.onclick = function (e) {
                e.stopPropagation();
                t.classList.add('hide');
                setTimeout(function () {
                    t.remove();
                }, 250);
            };
        }

        container.appendChild(t);

        var timer = setTimeout(function () {
            t.classList.add('hide');
            setTimeout(function () {
                t.remove();
            }, 250);
        }, 3200);

        t.onmouseenter = function () {
            clearTimeout(timer);
        };
        t.onmouseleave = function () {
            timer = setTimeout(function () {
                t.classList.add('hide');
                setTimeout(function () {
                    t.remove();
                }, 250);
            }, 1600);
        };
    };

    /* Global Product Card Share Function (Triggers Meesho Smart Share) */
    window.shareProductCard = function (productId) {
        var p = (window.allProducts || []).find(function (item) {
            return Number(item.id) === Number(productId);
        });
        if (p && typeof window.openSmartShareModal === 'function') {
            var itemData = {
                id: p.id,
                name: p.name,
                category: p.category,
                price: p.price,
                old_price: p.old_price,
                discount: p.discount,
                image: p.image,
                gallery: p.gallery || p.images || (p.image ? [p.image] : []),
                images: p.images || p.gallery || (p.image ? [p.image] : []),
                video: p.video || (p.videos && p.videos[0]) || '',
                videos: p.videos || (p.video ? [p.video] : []),
                fabric: p.fabric || '',
                colors: Array.isArray(p.colors) ? p.colors.join(', ') : p.color || '',
                sizes: Array.isArray(p.size) ? p.size.join(', ') : p.size || '',
                url: '/product.php?id=' + p.id,
            };
            window.openSmartShareModal(itemData);
        } else if (p) {
            var waUrl =
                'https://api.whatsapp.com/send?text=' +
                encodeURIComponent(
                    'Check out ' + p.name + " at DT Brand's: " + window.location.origin + '/product.php?id=' + p.id
                );
            window.open(waUrl, '_blank');
        }
    };

    /* ════════════════════════════════════════════════════
       MASTER FILTER ENGINE & STATE MANAGEMENT
    ════════════════════════════════════════════════════ */
    window.masterFilterState = {
        category: 'All',
        colors: [],
        sizes: [],
        fabrics: [],
        minPrice: 500,
        maxPrice: 30000,
        minDiscount: 0,
        availability: [],
        sortBy: 'recommended',
    };

    /* ── Sub-Category Data (100% Live SQL Categories & Sub-Categories — Zero Hardcoded Taxonomies) ── */
    var subCategoryData = {
        All: [{ label: 'All Items', icon: '', gradient: 'gradient-1', type: 'all' }],
    };

    function syncShopCategoryChipContainers(availCats) {
        var st = window.masterFilterState || { category: 'All' };
        var catChipsWrap = document.querySelector('#sec-category .sf-chips');
        if (catChipsWrap) {
            var chipHtml =
                '<button type="button" class="sf-chip' +
                (st.category === 'All' ? ' active' : '') +
                '" data-sf-type="category" data-sf-val="All" aria-pressed="' +
                (st.category === 'All' ? 'true' : 'false') +
                '">All Collections</button>';
            availCats.forEach(function (c) {
                var active = st.category === c.name;
                var countTag = c.count > 0 ? ' (' + c.count + ')' : '';
                chipHtml +=
                    '<button type="button" class="sf-chip' +
                    (active ? ' active' : '') +
                    '" data-sf-type="category" data-sf-val="' +
                    String(c.name).replace(/"/g, '&quot;') +
                    '" aria-pressed="' +
                    (active ? 'true' : 'false') +
                    '">' +
                    String(c.name) +
                    countTag +
                    '</button>';
            });
            catChipsWrap.innerHTML = chipHtml;
            if (!catChipsWrap.dataset.liveBound) {
                catChipsWrap.dataset.liveBound = '1';
                catChipsWrap.addEventListener('click', function (ev) {
                    var chip = ev.target.closest('.sf-chip[data-sf-type="category"]');
                    if (!chip) return;
                    var val = chip.dataset.sfVal || 'All';
                    window.masterFilterState.category = val;
                    window.masterFilterState.subcategory = '';
                    window.masterFilterState.fabrics = [];
                    document.querySelectorAll('.cat-nav-item, .sf-category-item').forEach(function (item) {
                        item.classList.toggle('active', item.dataset.category === val);
                    });
                    document.querySelectorAll('.main-cat-tab').forEach(function (t) {
                        t.classList.toggle('active', t.dataset.cat === val);
                    });
                    window.renderSubCategories(val);
                    window.applyMasterFilters();
                    if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
                });
            }
        }

        var mainTabsTrack = document.getElementById('mainCatSliderTrack') || document.querySelector('.main-cat-tabs');
        if (mainTabsTrack) {
            var reelsBtn = mainTabsTrack.querySelector('.subnav-reels-btn');
            var tabsHtml =
                '<button type="button" class="subnav-item main-cat-tab' +
                (st.category === 'All' ? ' active' : '') +
                '" data-cat="All"' +
                (st.category === 'All' ? ' aria-current="page"' : '') +
                '>All Collections</button>';
            availCats.forEach(function (c) {
                var active = st.category === c.name;
                tabsHtml +=
                    '<button type="button" class="subnav-item main-cat-tab' +
                    (active ? ' active' : '') +
                    '" data-cat="' +
                    String(c.name).replace(/"/g, '&quot;') +
                    '"' +
                    (active ? ' aria-current="page"' : '') +
                    '>' +
                    String(c.name) +
                    '</button>';
            });
            mainTabsTrack.innerHTML = tabsHtml;
            if (reelsBtn) mainTabsTrack.appendChild(reelsBtn);
            if (!mainTabsTrack.dataset.liveTabBound) {
                mainTabsTrack.dataset.liveTabBound = '1';
                mainTabsTrack.addEventListener('click', function (ev) {
                    var tab = ev.target.closest('.main-cat-tab');
                    if (!tab) return;
                    mainTabsTrack.querySelectorAll('.main-cat-tab').forEach(function (t) {
                        t.classList.remove('active');
                        t.setAttribute('aria-selected', 'false');
                    });
                    tab.classList.add('active');
                    tab.setAttribute('aria-selected', 'true');
                    tab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                    var cat = tab.dataset.cat || 'All';
                    window.masterFilterState.category = cat;
                    window.masterFilterState.subcategory = '';
                    window.masterFilterState.fabrics = [];
                    window.renderSubCategories(cat);
                    window.applyMasterFilters();
                    if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
                });
            }
        }

        var mfContainer =
            document.querySelector('#mf-panel-category .mf-options') ||
            document.querySelector('#mf-panel-category .mf-chips');
        if (mfContainer) {
            var mfHtml =
                '<button type="button" class="mf-chip' +
                (st.category === 'All' ? ' active' : '') +
                '" data-mf-type="category" data-mf-val="All" aria-pressed="' +
                (st.category === 'All' ? 'true' : 'false') +
                '">All Collections</button>';
            availCats.forEach(function (c) {
                var active = st.category === c.name;
                mfHtml +=
                    '<button type="button" class="mf-chip' +
                    (active ? ' active' : '') +
                    '" data-mf-type="category" data-mf-val="' +
                    String(c.name).replace(/"/g, '&quot;') +
                    '" aria-pressed="' +
                    (active ? 'true' : 'false') +
                    '">' +
                    String(c.name) +
                    '</button>';
            });
            mfContainer.innerHTML = mfHtml;
            if (!mfContainer.dataset.liveMfBound) {
                mfContainer.dataset.liveMfBound = '1';
                mfContainer.addEventListener('click', function (ev) {
                    var chip = ev.target.closest('.mf-chip[data-mf-type="category"]');
                    if (!chip) return;
                    var val = chip.dataset.mfVal || 'All';
                    window.masterFilterState.category = val;
                    window.masterFilterState.subcategory = '';
                    window.masterFilterState.fabrics = [];
                    window.renderSubCategories(val);
                    window.applyMasterFilters();
                    if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
                });
            }
        }

        if (!window._dtHomeAvailCatsHooked && document.readyState === 'loading') {
            window._dtHomeAvailCatsHooked = true;
            document.addEventListener('DOMContentLoaded', function () {
                if (typeof window.rebuildShopTaxonomyFromLiveData === 'function') {
                    window.rebuildShopTaxonomyFromLiveData();
                }
            });
        }
    }

    window.rebuildShopTaxonomyFromLiveData = function () {
        subCategoryData = {
            All: [{ label: 'All Items', icon: '', gradient: 'gradient-1', type: 'all' }],
        };

        var activeProds = (Array.isArray(window.allProducts) ? window.allProducts : []).filter(function (p) {
            if (!p) return false;
            var status = String(p.status || 'active').toLowerCase();
            var stock = p.stock_qty !== undefined && p.stock_qty !== null ? Number(p.stock_qty) : 1;
            return status !== 'draft' && status !== 'out_of_stock' && stock > 0;
        });

        var prodCountByCat = {};
        var prodImgByCat = {};
        var prodSubsByCat = {};
        activeProds.forEach(function (p) {
            var catName = String(p.category || '').trim();
            if (!catName) return;
            var cKey = catName.toLowerCase();
            prodCountByCat[cKey] = (prodCountByCat[cKey] || 0) + 1;
            if (!prodImgByCat[cKey] && p.image) prodImgByCat[cKey] = p.image;
            var subName = String(p.subcategory || '').trim();
            if (subName) {
                if (!prodSubsByCat[cKey]) prodSubsByCat[cKey] = {};
                var sKey = subName.toLowerCase();
                if (!prodSubsByCat[cKey][sKey]) {
                    prodSubsByCat[cKey][sKey] = { name: subName, count: 0, image: p.image || '' };
                }
                prodSubsByCat[cKey][sKey].count += 1;
                if (!prodSubsByCat[cKey][sKey].image && p.image) prodSubsByCat[cKey][sKey].image = p.image;
            }
        });

        var globalSubList = Array.isArray(window.allSubCategories) ? window.allSubCategories : [];
        var rawCats =
            Array.isArray(window.allAvailableCategories) && window.allAvailableCategories.length > 0
                ? window.allAvailableCategories
                : Array.isArray(window.allCategories) && window.allCategories.length > 0
                  ? window.allCategories
                  : [];

        var availCats = [];
        var seenCats = {};
        rawCats.forEach(function (c, i) {
            if (!c || !c.name) return;
            var cName = String(c.name).trim();
            var cKey = cName.toLowerCase();
            if (seenCats[cKey]) return;
            var liveCount =
                c.live_product_count !== undefined && c.live_product_count !== null
                    ? Number(c.live_product_count)
                    : activeProds.length > 0
                      ? prodCountByCat[cKey] || 0
                      : Number(c.products_count || 0);
            if (liveCount <= 0) return;
            seenCats[cKey] = true;
            var cImg = c.image || prodImgByCat[cKey] || '/assets/images/product' + ((i % 6) + 1) + '.png';
            availCats.push({
                name: cName,
                image: cImg,
                count: liveCount,
                subcategories: Array.isArray(c.subcategories) ? c.subcategories : [],
            });
        });

        activeProds.forEach(function (p, i) {
            var cName = String(p.category || '').trim();
            if (!cName) return;
            var cKey = cName.toLowerCase();
            if (seenCats[cKey]) return;
            seenCats[cKey] = true;
            var cImg = prodImgByCat[cKey] || '/assets/images/product' + ((i % 6) + 1) + '.png';
            availCats.push({ name: cName, image: cImg, count: prodCountByCat[cKey] || 1, subcategories: [] });
        });

        availCats.forEach(function (c) {
            var cKey = c.name.toLowerCase();
            subCategoryData['All'].push({
                label: c.name,
                img: c.image,
                type: 'category',
                val: c.name,
            });

            var subEntries = [];
            var seenSubs = {};
            var mergeSub = function (sObj) {
                if (!sObj || !sObj.name) return;
                var sName = String(sObj.name).trim();
                if (!sName) return;
                var sKey = sName.toLowerCase();
                var sCount =
                    sObj.live_product_count !== undefined && sObj.live_product_count !== null
                        ? Number(sObj.live_product_count)
                        : Number(
                              sObj.count ||
                                  (prodSubsByCat[cKey] && prodSubsByCat[cKey][sKey]
                                      ? prodSubsByCat[cKey][sKey].count
                                      : 0)
                          );
                if (sCount <= 0 || seenSubs[sKey]) return;
                seenSubs[sKey] = true;
                subEntries.push({
                    label: sName,
                    img:
                        sObj.image ||
                        (prodSubsByCat[cKey] && prodSubsByCat[cKey][sKey] && prodSubsByCat[cKey][sKey].image) ||
                        c.image,
                    type: 'subcategory',
                    val: sName,
                });
            };

            c.subcategories.forEach(mergeSub);
            globalSubList.forEach(function (gs) {
                if (!gs) return;
                var gsCat = String(gs.category_name || '')
                    .trim()
                    .toLowerCase();
                if (gsCat === cKey) mergeSub(gs);
            });
            if (prodSubsByCat[cKey]) {
                Object.keys(prodSubsByCat[cKey]).forEach(function (sk) {
                    mergeSub(prodSubsByCat[cKey][sk]);
                });
            }

            subCategoryData[c.name] = [{ label: 'All ' + c.name, img: c.image, type: 'all_sub', val: c.name }].concat(
                subEntries
            );
        });

        syncShopCategoryChipContainers(availCats);
    };

    window.rebuildShopTaxonomyFromLiveData();

    window.renderSubCategories = function (mainCat) {
        var track = document.getElementById('catSliderTrack');
        if (!track) return;

        var list = subCategoryData[mainCat] || subCategoryData['All'];
        track.innerHTML = list
            .map(function (item, idx) {
                var isAct = idx === 0;
                var circleContent = '';
                if (item.img) {
                    circleContent =
                        '<img src="' +
                        item.img +
                        '" alt="' +
                        item.label +
                        '" loading="lazy" onerror="this.src=\'/assets/images/product1.png\'" />';
                } else if (item.type === 'all') {
                    circleContent =
                        '<span class="cat-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg></span>';
                } else {
                    circleContent = '<span class="cat-icon" aria-hidden="true">' + (item.icon || '●') + '</span>';
                }

                return (
                    '<button class="cat-item ' +
                    (isAct ? 'active' : '') +
                    '" data-type="' +
                    (item.type || '') +
                    '" data-val="' +
                    (item.val || '') +
                    '" aria-pressed="' +
                    (isAct ? 'true' : 'false') +
                    '" aria-label="' +
                    item.label +
                    '">' +
                    '<div class="cat-ring">' +
                    '<div class="cat-circle ' +
                    (item.gradient || '') +
                    '">' +
                    circleContent +
                    '</div>' +
                    '</div>' +
                    '<span class="cat-label">' +
                    item.label +
                    '</span>' +
                    '</button>'
                );
            })
            .join('');

        // Bind clicks on new round sub-category items
        track.querySelectorAll('.cat-item').forEach(function (btn) {
            btn.addEventListener('click', function () {
                track.querySelectorAll('.cat-item').forEach(function (b) {
                    b.classList.remove('active');
                    b.setAttribute('aria-pressed', 'false');
                });
                btn.classList.add('active');
                btn.setAttribute('aria-pressed', 'true');
                btn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });

                var type = btn.dataset.type;
                var val = btn.dataset.val;
                var st = window.masterFilterState;

                if (type === 'subcategory') {
                    st.subcategory = val;
                    st.fabrics = [];
                } else if (type === 'fabric') {
                    st.subcategory = '';
                    st.fabrics = [val];
                } else if (type === 'category') {
                    st.category = val;
                    st.subcategory = '';
                    st.fabrics = [];
                } else {
                    st.subcategory = '';
                    st.fabrics = [];
                }

                window.applyMasterFilters();
                if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
            });
        });
    };

    /* Category Slider Mouse Drag on Desktop */
    function enableDragScroll(selector) {
        var tr = document.querySelector(selector);
        if (!tr) return;
        var isDown = false,
            startX,
            scrollLeft;
        tr.style.cursor = 'grab';
        tr.addEventListener('mousedown', function (e) {
            isDown = true;
            tr.style.cursor = 'grabbing';
            startX = e.pageX - tr.offsetLeft;
            scrollLeft = tr.scrollLeft;
        });
        window.addEventListener('mouseup', function () {
            isDown = false;
            if (tr) tr.style.cursor = 'grab';
        });
        tr.addEventListener('mousemove', function (e) {
            if (!isDown) return;
            e.preventDefault();
            var x = e.pageX - tr.offsetLeft;
            var walk = (x - startX) * 1.5;
            tr.scrollLeft = scrollLeft - walk;
        });
    }
    enableDragScroll('.cat-slider-track');
    enableDragScroll('.main-cat-slider-track');
    enableDragScroll('.coyu-stories-track');

    window.filterHomeCategory = function (catName) {
        if (!catName || catName.toLowerCase() === 'all') {
            window.location.href = '/shop.php?category=all';
        } else {
            window.location.href = '/shop.php?category=' + encodeURIComponent(catName);
        }
    };

    window.applyMasterFilters = function () {
        var st = window.masterFilterState;
        var total = 0;
        var activeCards = document.querySelectorAll('#productsGrid .product-card');

        activeCards.forEach(function (card) {
            var cardCat = String(card.dataset.category || '')
                .trim()
                .toLowerCase();
            var cardSub = String(card.dataset.subcategory || '')
                .trim()
                .toLowerCase();
            var targetCat = String(st.category || 'All').trim();
            var targetSub = String(st.subcategory || '')
                .trim()
                .toLowerCase();
            var catMatch =
                (targetCat === 'All' || targetCat === 'New Arrivals' || cardCat === targetCat.toLowerCase()) &&
                (!targetSub || cardSub === targetSub);

            var price = parseInt(card.dataset.price) || 0;
            var priceMatch = price >= st.minPrice && price <= st.maxPrice;

            var wantColors = Array.isArray(st.colors) ? st.colors : [];
            var wantSizes = Array.isArray(st.sizes) ? st.sizes : [];
            var colorMatch = true;
            var sizeMatch = true;
            if (wantColors.length > 0 || wantSizes.length > 0) {
                var prodObj = (Array.isArray(window.allProducts) ? window.allProducts : []).find(function (it) {
                    return it && String(it.id) === String(card.dataset.productId || '');
                });
                var variants = prodObj && Array.isArray(prodObj.variants) ? prodObj.variants : [];
                if (variants.length > 0) {
                    var pairedOk = variants.some(function (v) {
                        var vStatus = String(v.status || 'active')
                            .toLowerCase()
                            .trim();
                        if (['inactive', 'disabled', 'draft', 'archived', 'deleted'].indexOf(vStatus) !== -1) {
                            return false;
                        }
                        if (v.stock_qty !== undefined && v.stock_qty !== null && Number(v.stock_qty) <= 0) {
                            return false;
                        }
                        var vc = String(v.color || v.color_name || '')
                            .toLowerCase()
                            .trim();
                        var vs = String(v.size || v.size_name || '')
                            .toLowerCase()
                            .trim();
                        var cOk =
                            wantColors.length === 0 ||
                            wantColors.some(function (c) {
                                return vc === String(c).toLowerCase().trim();
                            });
                        var sOk =
                            wantSizes.length === 0 ||
                            wantSizes.some(function (s) {
                                return vs === String(s).toLowerCase().trim();
                            });
                        return cOk && sOk;
                    });
                    colorMatch = pairedOk;
                    sizeMatch = pairedOk;
                } else {
                    if (wantColors.length > 0) {
                        var cardColLower = String(card.dataset.color || '').toLowerCase();
                        colorMatch = wantColors.some(function (c) {
                            return cardColLower.indexOf(String(c).toLowerCase()) !== -1;
                        });
                    }
                    if (wantSizes.length > 0) {
                        var cardSizes = card.dataset.size
                            ? card.dataset.size.split(',').map(function (s) {
                                  return s.trim().toLowerCase();
                              })
                            : [];
                        sizeMatch = wantSizes.some(function (s) {
                            return cardSizes.indexOf(String(s).trim().toLowerCase()) !== -1;
                        });
                    }
                }
            }

            var fabricMatch = true;
            if (st.fabrics.length > 0) {
                fabricMatch = st.fabrics.indexOf(card.dataset.fabric) !== -1;
            }

            var discount = parseInt(card.dataset.discount || '0');
            var discountMatch = discount >= st.minDiscount;

            var stockMatch = true;
            if (st.availability.length > 0) {
                stockMatch = st.availability.indexOf(card.dataset.stock) !== -1;
            }

            var searchMatch = true;
            if (st.searchQuery && st.searchQuery.length > 0) {
                var q = st.searchQuery.toLowerCase();
                var titleNode = card.querySelector('.card-name') || card.querySelector('.card-title');
                var cardName = (titleNode ? titleNode.textContent : '').toLowerCase();
                var searchCardCat = (card.dataset.category || '').toLowerCase();
                var cardFabric = (card.dataset.fabric || '').toLowerCase();
                var cardColor = (card.dataset.color || '').toLowerCase();
                searchMatch =
                    cardName.indexOf(q) !== -1 ||
                    searchCardCat.indexOf(q) !== -1 ||
                    cardFabric.indexOf(q) !== -1 ||
                    cardColor.indexOf(q) !== -1;
            }

            var isMatch =
                catMatch &&
                priceMatch &&
                colorMatch &&
                sizeMatch &&
                fabricMatch &&
                discountMatch &&
                stockMatch &&
                searchMatch;

            if (isMatch) {
                card.style.display = '';
                total++;
            } else {
                card.style.display = 'none';
            }
        });

        // Handle sorting if cards are visible
        if (st.sortBy) {
            var grid = document.getElementById('productsGrid');
            if (grid) {
                var sortedCards = Array.from(activeCards);
                sortedCards.sort(function (a, b) {
                    var pA = parseInt(a.dataset.price) || 0,
                        pB = parseInt(b.dataset.price) || 0;
                    var dA = parseInt(a.dataset.discount || '0'),
                        dB = parseInt(b.dataset.discount || '0');
                    if (st.sortBy === 'price_asc')
                        return (
                            pA - pB ||
                            (parseInt(b.dataset.productId, 10) || 0) - (parseInt(a.dataset.productId, 10) || 0)
                        );
                    if (st.sortBy === 'price_desc')
                        return (
                            pB - pA ||
                            (parseInt(b.dataset.productId, 10) || 0) - (parseInt(a.dataset.productId, 10) || 0)
                        );
                    if (st.sortBy === 'discount')
                        return (
                            dB - dA ||
                            (parseInt(b.dataset.productId, 10) || 0) - (parseInt(a.dataset.productId, 10) || 0)
                        );
                    return (parseInt(b.dataset.productId, 10) || 0) - (parseInt(a.dataset.productId, 10) || 0);
                });
                sortedCards.forEach(function (c) {
                    grid.appendChild(c);
                });
            }
        }

        // Show/Hide Empty State
        var noMsg = document.getElementById('noProductsMsg');
        if (noMsg) noMsg.style.display = total === 0 ? 'block' : 'none';

        // Update product count label
        var ptbCount = document.getElementById('ptbCount');
        if (ptbCount) ptbCount.textContent = 'Showing ' + total + ' of ' + products.length + ' Products';

        // Sync Mobile Apply button text if exists
        var mfApplyBtn = document.getElementById('mfApplyBtn');
        if (mfApplyBtn) mfApplyBtn.textContent = 'Apply Filters (' + total + ')';

        // Render Active Filter Tags
        renderActiveTags();

        // Sync Desktop Sidebar badges
        syncSidebarUI();
    };

    function renderActiveTags() {
        var bar = document.getElementById('activeFilterBar');
        var wrap = document.getElementById('activeFilterTagsWrap');
        if (!bar || !wrap) return;

        var st = window.masterFilterState;
        var tags = [];

        if (st.category !== 'All') {
            tags.push({ label: st.category, type: 'category', val: st.category });
        }
        if (st.minPrice > 500 || st.maxPrice < 30000) {
            tags.push({
                label: '₹' + st.minPrice.toLocaleString() + ' - ₹' + st.maxPrice.toLocaleString(),
                type: 'price',
            });
        }
        st.colors.forEach(function (c) {
            tags.push({ label: c, type: 'color', val: c });
        });
        st.sizes.forEach(function (s) {
            tags.push({ label: 'Size: ' + s, type: 'size', val: s });
        });
        st.fabrics.forEach(function (f) {
            tags.push({ label: f, type: 'fabric', val: f });
        });
        if (st.minDiscount > 0) {
            tags.push({ label: st.minDiscount + '%+ Off', type: 'discount' });
        }
        st.availability.forEach(function (a) {
            tags.push({ label: a, type: 'availability', val: a });
        });

        if (tags.length > 0) {
            bar.classList.add('has-tags');
            wrap.innerHTML = tags
                .map(function (t) {
                    return (
                        '<span class="active-filter-tag">' +
                        t.label +
                        ' <button onclick="removeFilterTag(\'' +
                        t.type +
                        "', '" +
                        (t.val || '') +
                        '\')" aria-label="Remove filter" style="display:inline-flex;align-items:center;margin-left:4px;background:none;border:none;cursor:pointer;padding:0;"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button></span>'
                    );
                })
                .join('');
        } else {
            bar.classList.remove('has-tags');
            wrap.innerHTML = '';
        }
    }

    window.removeFilterTag = function (type, val) {
        var st = window.masterFilterState;
        if (type === 'category') {
            st.category = 'All';
            var catItems = document.querySelectorAll('.cat-nav-item, .sf-category-item');
            catItems.forEach(function (ci) {
                ci.classList.toggle('active', ci.dataset.category === 'All');
            });
        } else if (type === 'price') {
            st.minPrice = 500;
            st.maxPrice = 30000;
            var sfMin = document.getElementById('sfPriceMin'),
                sfMax = document.getElementById('sfPriceMax');
            if (sfMin) {
                sfMin.value = 500;
                sfMax.value = 30000;
            }
        } else if (type === 'color') {
            st.colors = st.colors.filter(function (x) {
                return x !== val;
            });
        } else if (type === 'size') {
            st.sizes = st.sizes.filter(function (x) {
                return x !== val;
            });
        } else if (type === 'fabric') {
            st.fabrics = st.fabrics.filter(function (x) {
                return x !== val;
            });
        } else if (type === 'discount') {
            st.minDiscount = 0;
        } else if (type === 'availability') {
            st.availability = st.availability.filter(function (x) {
                return x !== val;
            });
        }
        window.applyMasterFilters();
        if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
    };

    function syncSidebarUI() {
        var st = window.masterFilterState;

        // Active total count badge
        var totalActive =
            (st.category !== 'All' ? 1 : 0) +
            st.colors.length +
            st.sizes.length +
            st.fabrics.length +
            (st.minDiscount > 0 ? 1 : 0) +
            st.availability.length +
            (st.minPrice > 500 || st.maxPrice < 30000 ? 1 : 0);
        var mainBadge = document.getElementById('sfActiveBadge');
        if (mainBadge) {
            mainBadge.style.display = totalActive > 0 ? 'inline-flex' : 'none';
            mainBadge.textContent = totalActive;
        }

        // Section Badges
        updateSecBadge('sec-category', 'badge-category', st.category !== 'All', st.category);
        updateSecBadge('sec-price', 'badge-price', st.minPrice > 500 || st.maxPrice < 30000, 'Custom');
        updateSecBadge('sec-color', 'badge-color', st.colors.length > 0, st.colors.length);
        updateSecBadge('sec-size', 'badge-size', st.sizes.length > 0, st.sizes.length);
        updateSecBadge('sec-fabric', 'badge-fabric', st.fabrics.length > 0, st.fabrics.length);
        updateSecBadge('sec-discount', 'badge-discount', st.minDiscount > 0, st.minDiscount + '%+');
        updateSecBadge('sec-availability', 'badge-availability', st.availability.length > 0, st.availability.length);

        // Sidebar Chips state
        document.querySelectorAll('.sf-chip').forEach(function (chip) {
            var type = chip.dataset.sfType;
            var val = chip.dataset.sfVal;
            var isActive = false;
            if (type === 'category') isActive = st.category === val;
            if (type === 'size') isActive = st.sizes.indexOf(val) !== -1;
            if (type === 'fabric') isActive = st.fabrics.indexOf(val) !== -1;
            if (type === 'discount') isActive = st.minDiscount === parseInt(val);
            if (type === 'availability') isActive = st.availability.indexOf(val) !== -1;
            chip.classList.toggle('active', isActive);
            chip.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });

        // Sidebar Swatches state
        document.querySelectorAll('.sf-swatch-wrapper').forEach(function (sw) {
            var val = sw.dataset.sfVal;
            var isActive = st.colors.indexOf(val) !== -1;
            sw.classList.toggle('active', isActive);
        });
    }

    function updateSecBadge(secId, badgeId, hasActive, text) {
        var sec = document.getElementById(secId);
        var badge = document.getElementById(badgeId);
        if (sec && badge) {
            sec.classList.toggle('has-active', hasActive);
            badge.textContent = text;
        }
    }

    /* Main Category Tabs click */
    document.querySelectorAll('.main-cat-tab').forEach(function (tab) {
        tab.addEventListener('click', function () {
            document.querySelectorAll('.main-cat-tab').forEach(function (t) {
                t.classList.remove('active');
                t.setAttribute('aria-selected', 'false');
            });
            tab.classList.add('active');
            tab.setAttribute('aria-selected', 'true');
            tab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });

            var cat = tab.dataset.cat;
            window.masterFilterState.category = cat;
            window.masterFilterState.subcategory = '';
            window.masterFilterState.fabrics = []; // reset sub-filter on main category switch
            window.renderSubCategories(cat);
            window.applyMasterFilters();
            if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
        });
    });

    /* Desktop Sidebar Accordion Toggles */
    document.querySelectorAll('.sf-section-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var sec = btn.closest('.sf-section');
            sec.classList.toggle('open');
            btn.setAttribute('aria-expanded', sec.classList.contains('open') ? 'true' : 'false');
        });
    });

    /* Desktop Sidebar Chip clicks */
    document.querySelectorAll('.sf-chip').forEach(function (chip) {
        chip.addEventListener('click', function () {
            var type = chip.dataset.sfType;
            var val = chip.dataset.sfVal;
            var st = window.masterFilterState;
            var idx;

            if (type === 'category') {
                st.category = val;
                st.subcategory = '';
                st.fabrics = [];
                document.querySelectorAll('.cat-nav-item').forEach(function (item) {
                    item.classList.toggle('active', item.dataset.category === val);
                });
                document.querySelectorAll('.sf-category-item').forEach(function (item) {
                    item.classList.toggle('active', item.dataset.category === val);
                });
                document.querySelectorAll('.main-cat-tab').forEach(function (t) {
                    t.classList.toggle('active', t.dataset.cat === val);
                });
                window.renderSubCategories(val);
            } else if (type === 'size') {
                idx = st.sizes.indexOf(val);
                if (idx === -1) st.sizes.push(val);
                else st.sizes.splice(idx, 1);
            } else if (type === 'fabric') {
                idx = st.fabrics.indexOf(val);
                if (idx === -1) st.fabrics.push(val);
                else st.fabrics.splice(idx, 1);
            } else if (type === 'discount') {
                var dVal = parseInt(val);
                st.minDiscount = st.minDiscount === dVal ? 0 : dVal;
            } else if (type === 'availability') {
                idx = st.availability.indexOf(val);
                if (idx === -1) st.availability.push(val);
                else st.availability.splice(idx, 1);
            }

            window.applyMasterFilters();
            if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
        });
    });

    /* Desktop Sidebar Swatches clicks */
    document.querySelectorAll('.sf-swatch-wrapper').forEach(function (sw) {
        sw.addEventListener('click', function () {
            var val = sw.dataset.sfVal;
            var st = window.masterFilterState;
            var idx = st.colors.indexOf(val);
            if (idx === -1) st.colors.push(val);
            else st.colors.splice(idx, 1);

            window.applyMasterFilters();
            if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
        });
    });

    /* Desktop Sidebar Price Range Sliders */
    var sfMin = document.getElementById('sfPriceMin');
    var sfMax = document.getElementById('sfPriceMax');
    var sfMinL = document.getElementById('sfPriceMinLabel');
    var sfMaxL = document.getElementById('sfPriceMaxLabel');
    var sfFill = document.getElementById('sfRangeFill');

    function updateSfRange() {
        if (!sfMin || !sfMax) return;
        var mn = parseInt(sfMin.value),
            mx = parseInt(sfMax.value);
        var lo = parseInt(sfMin.min),
            hi = parseInt(sfMin.max);

        if (mn > mx - 500) {
            if (this === sfMin) mn = mx - 500;
            else mx = mn + 500;
            sfMin.value = mn;
            sfMax.value = mx;
        }

        sfFill.style.left = ((mn - lo) / (hi - lo)) * 100 + '%';
        sfFill.style.right = 100 - ((mx - lo) / (hi - lo)) * 100 + '%';
        sfMinL.textContent = '₹' + mn.toLocaleString('en-IN');
        sfMaxL.textContent = '₹' + mx.toLocaleString('en-IN');

        window.masterFilterState.minPrice = mn;
        window.masterFilterState.maxPrice = mx;

        // Sync preset chips
        document.querySelectorAll('.price-preset-chip').forEach(function (chip) {
            var cMin = parseInt(chip.dataset.min),
                cMax = parseInt(chip.dataset.max);
            var isMatch = mn === cMin && mx === cMax;
            chip.classList.toggle('active', isMatch);
        });

        window.applyMasterFilters();
        if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
    }

    if (sfMin) {
        sfMin.addEventListener('input', updateSfRange);
        sfMax.addEventListener('input', updateSfRange);
    }

    /* Price Preset Chips click */
    document.querySelectorAll('.price-preset-chip').forEach(function (chip) {
        chip.addEventListener('click', function () {
            var cMin = parseInt(chip.dataset.min),
                cMax = parseInt(chip.dataset.max);
            if (sfMin && sfMax) {
                sfMin.value = cMin;
                sfMax.value = cMax;
                updateSfRange.call(sfMin);
            }
        });
    });

    /* Desktop Clear All */
    var sfClearAll = document.getElementById('sfClearAll');
    if (sfClearAll) {
        sfClearAll.addEventListener('click', function () {
            resetMasterFilters();
        });
    }

    /* Reset Button in Empty State */
    var npResetBtn = document.getElementById('npResetBtn');
    if (npResetBtn) {
        npResetBtn.addEventListener('click', function () {
            resetMasterFilters();
        });
    }

    function resetMasterFilters() {
        window.masterFilterState = {
            category: 'All',
            subcategory: '',
            colors: [],
            sizes: [],
            fabrics: [],
            minPrice: 500,
            maxPrice: 30000,
            minDiscount: 0,
            availability: [],
            sortBy: 'recommended',
        };
        if (sfMin) {
            sfMin.value = 500;
            sfMax.value = 30000;
            updateSfRange.call(sfMin);
        }
        document.querySelectorAll('.main-cat-tab').forEach(function (t) {
            t.classList.toggle('active', t.dataset.cat === 'All');
        });
        window.renderSubCategories('All');
        window.applyMasterFilters();
        if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
        showToast('All filters cleared');
    }

    /* Top Sort Selection */
    var ptbSort = document.getElementById('ptbSortSelect');
    if (ptbSort) {
        ptbSort.addEventListener('change', function () {
            window.masterFilterState.sortBy = ptbSort.value;
            window.applyMasterFilters();
        });
    }

    /* Wishlist toggle & Quick View from Grid Cards */
    var pGrid = document.getElementById('productsGrid');
    if (pGrid) {
        pGrid.addEventListener('click', function (e) {
            var id;
            var wishBtn = e.target.closest('.card-wishlist-btn');
            if (wishBtn) {
                e.stopPropagation();
                e.preventDefault();
                id = wishBtn.dataset.id;
                var p = products.find(function (x) {
                    return x.id == id;
                });
                if (p && typeof window.toggleWishlistProduct === 'function') {
                    var added = window.toggleWishlistProduct(p);
                    wishBtn.classList.toggle('active', added);
                    wishBtn.setAttribute('aria-pressed', added ? 'true' : 'false');
                    if (typeof showToast === 'function')
                        showToast(added ? 'Saved ' + p.name + ' to wishlist' : 'Removed from wishlist', 'wishlist');
                }
                return;
            }

            var qvBtn = e.target.closest('.quick-view-btn, .card-mobile-qv-btn');
            if (qvBtn) {
                e.stopPropagation();
                e.preventDefault();
                var hostCard = qvBtn.closest('[data-product-id], [data-id]');
                id = qvBtn.dataset.id || (hostCard && (hostCard.dataset.productId || hostCard.dataset.id));
                if (typeof window.openQV === 'function') {
                    window.openQV(id);
                }
                return;
            }
        });
    }

    /* Universal Header and Drawer Open/Close Listeners */
    document.addEventListener('click', function (e) {
        var cartTarget = e.target.closest('#cartBtn, #moreCartAction');
        if (cartTarget) {
            e.preventDefault();
            if (typeof window.openCartDrawer === 'function') window.openCartDrawer();
            return;
        }

        var wishTarget = e.target.closest('#wishlistBtn, #moreWishlistAction');
        if (wishTarget) {
            e.preventDefault();
            if (typeof window.openWishlistDrawer === 'function') window.openWishlistDrawer();
            return;
        }

        var closeCart = e.target.closest('#closeCartDrawerBtn');
        if (closeCart) {
            e.preventDefault();
            if (typeof window.closeCartDrawer === 'function') window.closeCartDrawer();
            return;
        }

        var closeWish = e.target.closest('#closeWishlistDrawerBtn');
        if (closeWish) {
            e.preventDefault();
            if (typeof window.closeWishlistDrawer === 'function') window.closeWishlistDrawer();
            return;
        }
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            if (typeof window.closeCartDrawer === 'function') window.closeCartDrawer();
            if (typeof window.closeWishlistDrawer === 'function') window.closeWishlistDrawer();
            if (typeof window.closeQV === 'function') window.closeQV();
            if (typeof window.closeProductDetails === 'function') window.closeProductDetails();
            if (typeof window.closeReelsModal === 'function') window.closeReelsModal();
        }
    });

    /* ── Hero Banner Slider Controller ── */
    var bannerTrack = document.getElementById('heroBannerTrack');
    var bannerDots = document.querySelectorAll('.hero-banner-dot');
    var bannerCurrent = 0;
    var bannerTotal = 3;
    var bannerTimer = null;

    function goToBanner(idx) {
        if (!bannerTrack) return;
        bannerTotal = bannerTrack.children.length || 1;
        bannerDots = document.querySelectorAll('.hero-banner-dot');
        bannerCurrent = ((idx % bannerTotal) + bannerTotal) % bannerTotal;
        bannerTrack.style.transform = 'translateX(-' + bannerCurrent * 100 + '%)';
        bannerDots.forEach(function (dot, dIdx) {
            dot.classList.toggle('active', dIdx === bannerCurrent);
        });
    }
    window.dtReinitShopBannerSlider = function () {
        bannerCurrent = 0;
        bannerDots = document.querySelectorAll('.hero-banner-dot');
        bannerDots.forEach(function (dot) {
            dot.onclick = function (e) {
                e.stopPropagation();
                goToBanner(parseInt(dot.getAttribute('data-slide') || '0', 10));
                startBannerAutoplay();
            };
        });
        goToBanner(0);
        startBannerAutoplay();
    };

    function startBannerAutoplay() {
        stopBannerAutoplay();
        bannerTimer = setInterval(function () {
            goToBanner(bannerCurrent + 1);
        }, 4500);
    }

    function stopBannerAutoplay() {
        if (bannerTimer) clearInterval(bannerTimer);
    }

    var prevBannerBtn = document.getElementById('heroBannerPrevBtn');
    var nextBannerBtn = document.getElementById('heroBannerNextBtn');
    if (prevBannerBtn)
        prevBannerBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            goToBanner(bannerCurrent - 1);
            startBannerAutoplay();
        });
    if (nextBannerBtn)
        nextBannerBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            goToBanner(bannerCurrent + 1);
            startBannerAutoplay();
        });

    bannerDots.forEach(function (dot) {
        dot.addEventListener('click', function (e) {
            e.stopPropagation();
            var s = parseInt(dot.dataset.slide);
            goToBanner(s);
            startBannerAutoplay();
        });
    });

    var bannerContainer = document.getElementById('heroBannerContainer');
    if (bannerContainer) {
        bannerContainer.addEventListener('mouseenter', stopBannerAutoplay);
        bannerContainer.addEventListener('mouseleave', startBannerAutoplay);
        startBannerAutoplay();
    }

    /* Mobile Touch Swipe for Banner */
    if (bannerTrack) {
        var touchStartX = 0,
            touchEndX = 0;
        bannerTrack.addEventListener(
            'touchstart',
            function (e) {
                touchStartX = e.changedTouches[0].screenX;
                stopBannerAutoplay();
            },
            { passive: true }
        );

        bannerTrack.addEventListener(
            'touchend',
            function (e) {
                touchEndX = e.changedTouches[0].screenX;
                var diff = touchStartX - touchEndX;
                if (Math.abs(diff) > 40) {
                    if (diff > 0) goToBanner(bannerCurrent + 1);
                    else goToBanner(bannerCurrent - 1);
                }
                startBannerAutoplay();
            },
            { passive: true }
        );
    }

    window.filterByBanner = function (catName) {
        var st = window.masterFilterState;
        st.category = catName;
        st.subcategory = '';
        st.fabrics = [];
        document.querySelectorAll('.main-cat-tab').forEach(function (t) {
            t.classList.toggle('active', t.dataset.cat === catName);
        });
        window.renderSubCategories(catName);
        window.applyMasterFilters();
        if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
    };

    /* ═════════════════════════════════════════════════════════════════
       HOME PAGE 31-SECTION CONTROLLERS
    ═════════════════════════════════════════════════════════════════ */

    /* 1. Category Navigation Filter & Redirect to Shop */
    window.filterHomeCategory = function (catName) {
        if (!catName || catName.toLowerCase() === 'all') {
            window.location.href = '/shop.php?category=all';
        } else {
            window.location.href = '/shop.php?category=' + encodeURIComponent(catName);
        }
    };

    /* 2. Sort Change Handler */
    window.handleSortChange = function (val) {
        if (window.masterFilterState) {
            window.masterFilterState.sortBy = val;
            window.applyMasterFilters();
        }
    };

    /* 3. Review Tabs Switcher */
    window.switchReviewTab = function (tabKey) {
        var btns = document.querySelectorAll('.rev-tab-btn');
        btns.forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('onclick').indexOf(tabKey) !== -1);
        });

        var tabCustomers = document.getElementById('tab-reviews-customers');
        var tabResellers = document.getElementById('tab-reviews-resellers');
        var tabWholesale = document.getElementById('tab-reviews-wholesale');

        if (tabCustomers) tabCustomers.style.display = tabKey === 'customers' ? 'block' : 'none';
        if (tabResellers) tabResellers.style.display = tabKey === 'resellers' ? 'block' : 'none';
        if (tabWholesale) tabWholesale.style.display = tabKey === 'wholesale' ? 'block' : 'none';
    };

    /* 4. Deal of the Day Live Countdown Timer */
    function startDealCountdown() {
        var cdHours = document.getElementById('cdHours');
        var cdMins = document.getElementById('cdMins');
        var cdSecs = document.getElementById('cdSecs');
        if (!cdHours || !cdMins || !cdSecs) return;

        function updateTimer() {
            var now = new Date();
            var midnight = new Date();
            midnight.setHours(23, 59, 59, 999);
            var diff = midnight.getTime() - now.getTime();

            if (diff <= 0) {
                diff = 24 * 60 * 60 * 1000;
            }

            var h = Math.floor(diff / (1000 * 60 * 60));
            var m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
            var s = Math.floor((diff % (1000 * 60)) / 1000);

            cdHours.textContent = h < 10 ? '0' + h : h;
            cdMins.textContent = m < 10 ? '0' + m : m;
            cdSecs.textContent = s < 10 ? '0' + s : s;
        }

        updateTimer();
        setInterval(updateTimer, 1000);
    }
    startDealCountdown();

    /* 5. Recently Viewed Tracking System */
    function dtEsc(v) {
        return String(v === null || typeof v === 'undefined' ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    window.trackRecentlyViewed = function (productId) {
        var p = (window.allProducts || window.catalogProducts || window.products || []).find(function (x) {
            return Number(x.id) === Number(productId);
        });
        if (!p) return;

        try {
            var stored = JSON.parse(localStorage.getItem('dtbrands_recently_viewed') || '[]');
            if (!Array.isArray(stored)) stored = [];
            stored = stored.filter(function (x) {
                return x && Number(x.id) !== Number(p.id);
            });
            var pImg = p.image || (Array.isArray(p.images) && p.images[0]) || '/assets/images/no-image.svg';
            var pPrice = Number(p.effective_price || p.price || p.effective_customer_price || p.customer_price) || 0;
            var pOldPrice = p.show_sale === false ? 0 : Number(p.old_price) || 0;
            var pDiscount =
                p.discount ||
                (pOldPrice > pPrice && pPrice > 0
                    ? Math.round(((pOldPrice - pPrice) / pOldPrice) * 100) + '% OFF'
                    : '');

            stored.unshift({
                id: p.id,
                name: p.name || p.title || 'Product #' + p.id,
                price: pPrice,
                old_price: pOldPrice,
                discount: pDiscount,
                image: pImg,
                category: String(p.category || 'ETHNIC WEAR').toUpperCase(),
                fabric: p.fabric || '',
                in_stock: p.in_stock !== false,
            });
            if (stored.length > 20) stored = stored.slice(0, 20);
            localStorage.setItem('dtbrands_recently_viewed', JSON.stringify(stored));
            renderRecentlyViewed();
        } catch {
            // Ignore storage errors
        }
    };

    function renderRecentlyViewed() {
        var sec = document.getElementById('section-recently-viewed');
        var track = document.getElementById('recentlyViewedTrack');
        if (!sec || !track) return;

        try {
            var items = JSON.parse(localStorage.getItem('dtbrands_recently_viewed') || 'null');
            if (Array.isArray(items) && Array.isArray(window.DT_LIVE_ACTIVE_PRODUCT_IDS)) {
                var liveIdSet = new Set(window.DT_LIVE_ACTIVE_PRODUCT_IDS.map(Number));
                items = items.filter(function (it) {
                    return it && liveIdSet.has(Number(it.id));
                });
            }
            if (Array.isArray(items) && Array.isArray(window.allProducts) && window.allProducts.length > 0) {
                items = items
                    .map(function (it) {
                        var live = window.allProducts.find(function (ap) {
                            return ap && Number(ap.id) === Number(it && it.id);
                        });
                        if (!live || String(live.status || '').toLowerCase() === 'draft') return null;
                        var lPrice = Number(live.effective_price ?? live.price ?? it.price) || 0;
                        var lMrp = Number(live.old_price || live.mrp || it.old_price) || 0;
                        var lDisc =
                            lMrp > lPrice && lPrice > 0
                                ? Math.round(((lMrp - lPrice) / lMrp) * 100)
                                : Number(live.discount || 0);
                        return {
                            id: live.id,
                            name: live.name || live.title || it.name,
                            price: lPrice,
                            old_price: lMrp,
                            discount: lDisc > 0 ? lDisc + '% OFF' : '',
                            image: live.primary_image || live.image || it.image || '/assets/images/no-image.svg',
                            category: String(
                                live.category_name || live.category || it.category || 'ETHNIC WEAR'
                            ).toUpperCase(),
                            fabric: live.fabric || it.fabric || '',
                            in_stock: live.in_stock !== false && Number(live.stock_qty ?? 1) > 0,
                        };
                    })
                    .filter(Boolean);
                try {
                    localStorage.setItem('dtbrands_recently_viewed', JSON.stringify(items));
                } catch (_e) {}
            }

            // ── REAL RECENTLY VIEWED ONLY: hide section if user has no actual history ──
            if (!Array.isArray(items) || items.length === 0) {
                sec.style.display = 'none';
                return; // Nothing to show — user hasn't visited any products yet
            }

            sec.style.display = 'block';

            track.innerHTML = items
                .map(function (item) {
                    var pdpUrl = '/product.php?id=' + encodeURIComponent(item.id);
                    var disc = item.discount
                        ? typeof item.discount === 'number'
                            ? item.discount + '% OFF'
                            : String(item.discount)
                        : '';
                    var priceNum = Number(item.price) || 0;
                    var oldP =
                        Number(item.old_price) > priceNum ? '₹' + Number(item.old_price).toLocaleString('en-IN') : '';
                    var imgUrl = item.image || '/assets/images/no-image.svg';
                    // Check if in wishlist
                    var wishList = [];
                    try {
                        wishList = JSON.parse(localStorage.getItem('dtbrands_wishlist') || '[]');
                    } catch {
                        wishList = [];
                    }
                    var inWish = wishList.some(function (w) {
                        return parseInt(w.id) === parseInt(item.id);
                    });

                    return (
                        '<div class="recently-viewed-card" data-product-id="' +
                        dtEsc(item.id) +
                        '">' +
                        '<div class="rv-img-box">' +
                        '<a href="' +
                        dtEsc(pdpUrl) +
                        '" class="rv-img-link">' +
                        '<img src="' +
                        dtEsc(imgUrl) +
                        '" alt="' +
                        dtEsc(item.name) +
                        '" class="rv-card-img" loading="lazy" />' +
                        '</a>' +
                        '<button type="button" class="rv-wish-btn card-wishlist-btn' +
                        (inWish ? ' active' : '') +
                        '" data-id="' +
                        dtEsc(item.id) +
                        '" onclick="event.stopPropagation();if(typeof window.dtToggleWishlist===\'function\'){window.dtToggleWishlist(' +
                        dtEsc(item.id) +
                        ");}else if(typeof window.toggleWishlistProduct==='function'){window.toggleWishlistProduct(" +
                        dtEsc(item.id) +
                        ');}" aria-label="Wishlist" aria-pressed="' +
                        (inWish ? 'true' : 'false') +
                        '">' +
                        '<svg viewBox="0 0 24 24" width="13" height="13" fill="' +
                        (inWish ? '#DC2626' : 'none') +
                        '" stroke="' +
                        (inWish ? '#DC2626' : '#4b5563') +
                        '" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>' +
                        '</button>' +
                        '<button type="button" class="rv-quick-view-btn" onclick="if(typeof window.openQuickView===\'function\'){window.openQuickView(' +
                        dtEsc(item.id) +
                        ");}else{window.location.href='" +
                        dtEsc(pdpUrl) +
                        '\';}" aria-label="Quick View">' +
                        '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>' +
                        '</button>' +
                        '</div>' +
                        '<div class="rv-card-body">' +
                        '<h4 class="rv-card-title">' +
                        '<a href="' +
                        dtEsc(pdpUrl) +
                        '">' +
                        dtEsc(item.name) +
                        '</a>' +
                        '</h4>' +
                        '</div>' +
                        '</div>'
                    );
                })
                .join('');

            syncRvScrollbar();
        } catch {
            // Ignore rendering errors silently
        }
    }

    window.slideRecentlyViewed = function (dir) {
        var track = document.getElementById('recentlyViewedTrack');
        if (!track) return;
        var step = Math.max(200, track.clientWidth * 0.75);
        track.scrollBy({ left: dir * step, behavior: 'smooth' });
    };

    function syncRvScrollbar() {
        var track = document.getElementById('recentlyViewedTrack');
        var thumb = document.getElementById('rvScrollbarThumb');
        var scrollbar = document.getElementById('rvScrollbarTrack');
        if (!track || !thumb || !scrollbar) return;

        var scrollWidth = track.scrollWidth - track.clientWidth;
        if (scrollWidth <= 5) {
            scrollbar.style.display = 'none';
            return;
        }
        scrollbar.style.display = 'block';

        var percent = Math.max(0, Math.min(1, track.scrollLeft / scrollWidth));
        var thumbWidth = Math.max(28, (track.clientWidth / track.scrollWidth) * scrollbar.clientWidth);
        var maxMove = scrollbar.clientWidth - thumbWidth;
        thumb.style.width = thumbWidth + 'px';
        thumb.style.transform = 'translateX(' + percent * maxMove + 'px)';
    }

    var rvTrackEl = document.getElementById('recentlyViewedTrack');
    if (rvTrackEl) {
        rvTrackEl.addEventListener('scroll', syncRvScrollbar, { passive: true });
        window.addEventListener('resize', syncRvScrollbar, { passive: true });
    }

    window.clearRecentlyViewed = function () {
        localStorage.removeItem('dtbrands_recently_viewed');
        renderRecentlyViewed();
        if (typeof window.showToast === 'function') {
            window.showToast('Browsing history cleared');
        }
    };

    renderRecentlyViewed();

    /* Track clicks on product cards */
    document.addEventListener('click', function (e) {
        var card = e.target.closest(
            '.product-card, .home-reseller-card, .home-ws-card, .recently-viewed-card, .rec-card'
        );
        if (card && card.dataset.productId) {
            window.trackRecentlyViewed(card.dataset.productId);
        }
    });

    /* ═════════════════════════════════════════════════════════════════════
       SECTION 20: RECOMMENDED FOR YOU (2-LINE HORIZONTAL SCROLL)
    ═════════════════════════════════════════════════════════════════════ */
    var recTrack = document.getElementById('recommendedGrid');
    var recThumb = document.getElementById('recScrollbarThumb');
    var recScrollbar = document.getElementById('recScrollbarTrack');

    function syncRecFilterPills() {
        if (!recTrack) return;
        var allCards = Array.from(recTrack.querySelectorAll('.rec-card'));
        var catCounts = {};
        allCards.forEach(function (c) {
            var cat = (c.getAttribute('data-category') || '').trim().toLowerCase();
            if (cat) catCounts[cat] = (catCounts[cat] || 0) + 1;
        });
        var pills = Array.from(document.querySelectorAll('.rec-filter-pill'));
        var activeHidden = false;
        pills.forEach(function (pill) {
            if (pill.id === 'recAllPicksBtn') {
                pill.style.display = '';
                return;
            }
            var rawLabel = (pill.textContent || '')
                .replace(/\(\d+\)/g, '')
                .trim()
                .toLowerCase();
            var matchCount = 0;
            Object.keys(catCounts).forEach(function (k) {
                if (k === rawLabel) {
                    matchCount += catCounts[k];
                }
            });
            if (matchCount > 0) {
                pill.style.display = '';
            } else {
                pill.style.display = 'none';
                if (pill.classList.contains('active')) {
                    pill.classList.remove('active');
                    activeHidden = true;
                }
            }
        });
        if (activeHidden) {
            var allBtn = document.getElementById('recAllPicksBtn');
            if (allBtn) window.filterRecommendedCategory('All', allBtn);
        }
    }

    function syncRecScrollbar() {
        if (!recTrack) return;
        var visCards = Array.from(recTrack.querySelectorAll('.rec-card')).filter(function (c) {
            return c.style.display !== 'none';
        });
        recTrack.setAttribute('data-rec-count', String(visCards.length));
        var recSec = document.getElementById('section-recommended');
        var maxScroll = Math.max(0, recTrack.scrollWidth - recTrack.clientWidth);
        if (recSec) {
            recSec.classList.toggle('rec-no-scroll', visCards.length <= 2 || maxScroll <= 5);
        }
        if (!recThumb || !recScrollbar) return;
        if (visCards.length <= 2 || maxScroll <= 5) {
            recScrollbar.style.display = 'none';
            return;
        }
        recScrollbar.style.display = 'block';

        var percent = recTrack.scrollLeft / maxScroll;
        var thumbWidth = Math.max(28, (recTrack.clientWidth / recTrack.scrollWidth) * recScrollbar.clientWidth);
        var maxMove = recScrollbar.clientWidth - thumbWidth;
        recThumb.style.width = thumbWidth + 'px';
        recThumb.style.transform = 'translateX(' + percent * maxMove + 'px)';
    }

    if (recTrack) {
        recTrack.addEventListener('scroll', syncRecScrollbar, { passive: true });
        syncRecScrollbar();
    }

    window.slideRecommended = function (direction) {
        if (!recTrack) return;
        var step = recTrack.clientWidth * 0.75;
        recTrack.scrollBy({ left: direction * step, behavior: 'smooth' });
    };

    window.filterRecommendedCategory = function (cat, btn) {
        // Update active filter pill
        var pills = document.querySelectorAll('.rec-filter-pill');
        pills.forEach(function (p) {
            p.classList.remove('active');
        });
        if (btn) btn.classList.add('active');

        // Filter cards
        var cards = document.querySelectorAll('#recommendedGrid .rec-card');
        var selectedCat = (cat || 'All').toLowerCase();
        cards.forEach(function (card) {
            var itemCat = (card.getAttribute('data-category') || '').toLowerCase();
            if (selectedCat === 'all' || itemCat.indexOf(selectedCat) !== -1 || selectedCat.indexOf(itemCat) !== -1) {
                card.style.display = 'flex';
            } else {
                card.style.display = 'none';
            }
        });

        if (recTrack) {
            recTrack.scrollTo({ left: 0, behavior: 'smooth' });
            setTimeout(syncRecScrollbar, 200);
        }
    };

    /* ═════════════════════════════════════════════════════════════════════
       SMART SHOP BY CATEGORY CAROUSEL RAIL & FILTER CONTROLLER
    ═════════════════════════════════════════════════════════════════════ */
    var catTrack = document.getElementById('homeCatScrollTrack');
    var catPrevBtn = document.getElementById('catScrollPrevBtn');
    var catNextBtn = document.getElementById('catScrollNextBtn');
    var catThumb = document.getElementById('homeCatScrollbarThumb');

    function syncCatScrollState() {
        if (!catTrack) return;
        var scrollLeft = catTrack.scrollLeft;
        var maxScroll = catTrack.scrollWidth - catTrack.clientWidth;

        if (catPrevBtn) {
            catPrevBtn.disabled = scrollLeft <= 5;
        }
        if (catNextBtn) {
            catNextBtn.disabled = scrollLeft >= maxScroll - 5;
        }

        if (catThumb && maxScroll > 0) {
            var progress = (scrollLeft / maxScroll) * 100;
            catThumb.style.transform = 'translateX(' + progress * 3 + '%)';
        }
        var arrowsGrp = document.querySelector('.home-cat-arrows-group');
        var scrollTrackWrap = document.getElementById('homeCatScrollbarTrack');
        var hasOverflow = maxScroll > 8;
        if (arrowsGrp) arrowsGrp.style.display = hasOverflow ? '' : 'none';
        if (scrollTrackWrap) scrollTrackWrap.style.display = hasOverflow ? '' : 'none';
    }

    function escapeCatAttr(val) {
        return String(val == null ? '' : val)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /* Live Hydrate "Shop By Category" Rail strictly from real D1 Subcategories */
    window.hydrateHomeSubcategoryRail = function (liveProducts) {
        var track = document.getElementById('homeCatScrollTrack');
        var sec = document.getElementById('section-categories');
        if (!track) return;

        var prods =
            Array.isArray(liveProducts) && liveProducts.length
                ? liveProducts
                : Array.isArray(window.allProducts)
                  ? window.allProducts
                  : [];
        var cats = Array.isArray(window.allCategories) ? window.allCategories : [];
        var subs = Array.isArray(window.allSubCategories) ? window.allSubCategories : [];

        var catImgMap = {};
        var catNameById = {};
        cats.forEach(function (c) {
            if (!c) return;
            var cname = String(c.name || c.category_name || '').trim();
            var cimg = String(c.image || c.banner_image || '').trim();
            if (c.id != null && cname) catNameById[String(c.id)] = cname;
            if (cname && cimg && !/no-image/i.test(cimg)) catImgMap[cname.toLowerCase()] = cimg;
        });

        var prodImgBySub = {};
        var prodSubSeen = {};
        var derivedSubs = [];
        prods.forEach(function (p) {
            if (!p) return;
            var sName = String(p.subcategory || p.sub_category || '').trim();
            var cName = String(p.category_name || p.category || '').trim();
            var pImg = String(p.primary_image || p.image || '').trim();
            if (sName) {
                var sk = sName.toLowerCase();
                if (!prodImgBySub[sk] && pImg && !/no-image/i.test(pImg)) prodImgBySub[sk] = pImg;
                if (!prodSubSeen[sk]) {
                    prodSubSeen[sk] = true;
                    derivedSubs.push({ name: sName, category_name: cName, image: pImg });
                }
            }
        });

        var items = [];
        var seen = {};
        subs.forEach(function (s) {
            if (!s) return;
            var status = String(s.status || 'active').toLowerCase();
            if (status === 'inactive' || status === 'draft' || status === 'archived') return;
            var sName = String(s.name || s.subcategory || '').trim();
            if (!sName) return;
            var key = sName.toLowerCase();
            if (seen[key]) return;
            seen[key] = true;
            var cName = String(s.category_name || catNameById[String(s.category_id || '')] || '').trim();
            var img =
                (s.image && !/no-image/i.test(String(s.image)) ? String(s.image).trim() : '') ||
                prodImgBySub[key] ||
                (cName ? catImgMap[cName.toLowerCase()] : '') ||
                '/assets/images/no-image.svg';
            items.push({
                name: sName,
                category: cName,
                img: img,
                isSub: true,
                isFeatured: Number(s.is_featured || 0) === 1,
                order: Number(s.display_order || 1),
            });
        });

        // Also include live subcategories present on active products
        derivedSubs.forEach(function (d) {
            var key = d.name.toLowerCase();
            if (seen[key]) return;
            seen[key] = true;
            var img =
                prodImgBySub[key] ||
                (d.category_name ? catImgMap[d.category_name.toLowerCase()] : '') ||
                '/assets/images/no-image.svg';
            items.push({ name: d.name, category: d.category_name, img: img, isSub: true });
        });

        // Fallback to live top-level categories only if zero subcategories exist in D1
        items.sort(function (a, b) {
            var fa = a.isFeatured ? 1 : 0;
            var fb = b.isFeatured ? 1 : 0;
            if (fa !== fb) return fb - fa;
            return Number(a.order || 99) - Number(b.order || 99);
        });
        if (items.length === 0) {
            cats.forEach(function (c) {
                if (!c) return;
                var cname = String(c.name || '').trim();
                if (!cname) return;
                var key = cname.toLowerCase();
                if (seen[key]) return;
                seen[key] = true;
                var img = String(c.image || c.banner_image || '/assets/images/no-image.svg').trim();
                items.push({ name: cname, category: cname, img: img, isSub: false });
            });
        }

        items.sort(function (a, b) {
            var fa = a.isFeatured ? 1 : 0;
            var fb = b.isFeatured ? 1 : 0;
            if (fa !== fb) return fb - fa;
            return Number(a.order || 99) - Number(b.order || 99);
        });
        if (items.length === 0) {
            track.innerHTML = '';
            if (sec) sec.style.display = 'none';
            return;
        }
        if (sec) sec.style.display = '';

        track.innerHTML = items
            .map(function (it) {
                var href = it.isSub
                    ? '/shop.php?' +
                      (it.category ? 'category=' + encodeURIComponent(it.category) + '&' : '') +
                      'subcategory=' +
                      encodeURIComponent(it.name)
                    : '/shop.php?category=' + encodeURIComponent(it.name);
                var safeHref = escapeCatAttr(href);
                var safeName = escapeCatAttr(it.name);
                var safeImg = escapeCatAttr(it.img || '/assets/images/no-image.svg');
                var safeCat = escapeCatAttr(it.category || '');
                return (
                    '<article class="home-cat-card" onclick="window.location.href=\'' +
                    safeHref +
                    '\';" role="button" tabindex="0">' +
                    '<div class="home-cat-card-img-wrap">' +
                    '<img src="' +
                    safeImg +
                    '" alt="' +
                    safeName +
                    '" loading="lazy" class="home-cat-card-img" decoding="async" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" />' +
                    '</div>' +
                    '<div class="home-cat-card-body">' +
                    '<h3 class="home-cat-card-name">' +
                    safeName +
                    '</h3>' +
                    (safeCat && it.isSub ? '<p class="home-cat-card-tagline">' + safeCat + '</p>' : '') +
                    '<div class="home-cat-card-footer">' +
                    '<span class="home-cat-explore-btn">Explore &rsaquo;</span>' +
                    '</div>' +
                    '</div>' +
                    '</article>'
                );
            })
            .join('');

        setTimeout(syncCatScrollState, 60);
    };

    window.scrollCatRail = function (direction) {
        if (!catTrack) return;
        var scrollAmount = Math.max(220, Math.floor(catTrack.clientWidth * 0.7));
        catTrack.scrollBy({
            left: direction * scrollAmount,
            behavior: 'smooth',
        });
    };

    if (catTrack) {
        catTrack.addEventListener('scroll', syncCatScrollState, { passive: true });
        setTimeout(syncCatScrollState, 150);
        window.addEventListener('resize', syncCatScrollState, { passive: true });
    }

    /* Smart Category Click Filter Bridge */
    window.filterHomeCategory = function (catName) {
        if (!catName) return;

        // Update master filter state
        window.masterFilterState.category = catName;
        window.masterFilterState.subcategory = '';
        window.masterFilterState.fabrics = [];

        // Sync header attached subnav tabs
        document.querySelectorAll('.main-cat-tab').forEach(function (t) {
            var isMatch = t.dataset.cat === catName;
            t.classList.toggle('active', isMatch);
            t.setAttribute('aria-selected', isMatch ? 'true' : 'false');
            if (isMatch) {
                t.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
            }
        });

        // Sync top nav pills if present
        document.querySelectorAll('.home-cat-pill').forEach(function (pill) {
            var pillText = pill.querySelector('span:last-child')
                ? pill.querySelector('span:last-child').textContent.trim()
                : '';
            var isPillMatch = pillText === catName || (catName === 'All' && pillText === 'All Products');
            pill.classList.toggle('active', isPillMatch);
        });

        // Highlight selected category card in rail
        document.querySelectorAll('.home-cat-card').forEach(function (card) {
            var nameEl = card.querySelector('.home-cat-card-name');
            var isCardMatch = nameEl && nameEl.textContent.trim() === catName;
            card.classList.toggle('active-cat-selected', isCardMatch);
        });

        // Re-render sub-categories & apply filters to grid
        window.renderSubCategories(catName);
        window.applyMasterFilters();

        // Smoothly scroll down to the product showcase
        var trendingSec = document.getElementById('section-trending');
        if (trendingSec) {
            trendingSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }

        if (typeof window.showToast === 'function') {
            window.showToast('Filtered to ' + catName + ' Collection', 'filter');
        }
    };

    /* ═════════════════════════════════════════════════════════════════════
       SMART TRENDING NOW 1-LINE HORIZONTAL RAIL CONTROLLER
    ═════════════════════════════════════════════════════════════════════ */
    var trendingTrack = document.getElementById('productsGrid');
    var trendingPrevBtn = document.getElementById('trendingScrollPrevBtn');
    var trendingNextBtn = document.getElementById('trendingScrollNextBtn');

    function syncTrendingScrollState() {
        if (!trendingTrack) return;
        var scrollLeft = trendingTrack.scrollLeft;
        var maxScroll = trendingTrack.scrollWidth - trendingTrack.clientWidth;

        if (trendingPrevBtn) {
            trendingPrevBtn.disabled = scrollLeft <= 6;
        }
        if (trendingNextBtn) {
            trendingNextBtn.disabled = scrollLeft >= maxScroll - 6;
        }
    }

    window.scrollTrendingRail = function (direction) {
        if (!trendingTrack) return;
        var scrollAmount = Math.max(260, Math.floor(trendingTrack.clientWidth * 0.75));
        trendingTrack.scrollBy({
            left: direction * scrollAmount,
            behavior: 'smooth',
        });
    };

    if (trendingTrack) {
        trendingTrack.addEventListener('scroll', syncTrendingScrollState, { passive: true });
        setTimeout(syncTrendingScrollState, 200);
        window.addEventListener('resize', syncTrendingScrollState, { passive: true });
    }

    /* ═════════════════════════════════════════════════════════════════════
       SMART DEALS OF THE DAY 1-LINE HORIZONTAL RAIL CONTROLLER
    ═════════════════════════════════════════════════════════════════════ */
    var dealsTrack = document.getElementById('homeDealsGrid');
    var dealsPrevBtn = document.getElementById('dealScrollPrevBtn');
    var dealsNextBtn = document.getElementById('dealScrollNextBtn');
    var dealsProgressFill = document.getElementById('dealRailProgressFill');

    function syncDealsScrollState() {
        if (!dealsTrack) return;
        var cardCnt = dealsTrack.querySelectorAll('.home-deal-card').length;
        dealsTrack.setAttribute('data-deal-count', String(cardCnt));
        var dealsSec = document.getElementById('section-deals');
        if (cardCnt === 0 && dealsSec) {
            dealsSec.style.display = 'none';
            return;
        }
        if (dealsSec) dealsSec.style.display = '';

        var scrollLeft = dealsTrack.scrollLeft;
        var maxScroll = Math.max(0, dealsTrack.scrollWidth - dealsTrack.clientWidth);
        if (dealsSec) {
            dealsSec.classList.toggle('deals-no-scroll', cardCnt <= 2 || maxScroll <= 4);
        }

        if (dealsPrevBtn) {
            dealsPrevBtn.disabled = scrollLeft <= 6;
        }
        if (dealsNextBtn) {
            dealsNextBtn.disabled = maxScroll <= 4 || scrollLeft >= maxScroll - 6;
        }
        if (dealsProgressFill) {
            var baseRatio =
                dealsTrack.scrollWidth > 0
                    ? Math.min(100, Math.round((dealsTrack.clientWidth / dealsTrack.scrollWidth) * 100))
                    : 35;
            var pct = maxScroll > 0 ? Math.min(100, baseRatio + (scrollLeft / maxScroll) * (100 - baseRatio)) : 100;
            dealsProgressFill.style.width = Math.max(20, pct) + '%';
        }
    }

    window.scrollDealsRail = function (direction) {
        if (!dealsTrack) return;
        var scrollAmount = Math.max(240, Math.floor(dealsTrack.clientWidth * 0.78));
        dealsTrack.scrollBy({
            left: direction * scrollAmount,
            behavior: 'smooth',
        });
    };

    if (dealsTrack) {
        dealsTrack.addEventListener('scroll', syncDealsScrollState, { passive: true });
        setTimeout(syncDealsScrollState, 160);
        window.addEventListener('resize', syncDealsScrollState, { passive: true });

        // Smooth desktop drag-to-scroll on Deals rail
        var isDealDrag = false;
        var dealDragStartX = 0;
        var dealDragStartLeft = 0;
        dealsTrack.addEventListener('mousedown', function (e) {
            if (e.target && e.target.closest('button, a')) return;
            isDealDrag = true;
            dealsTrack.classList.add('is-dragging');
            dealDragStartX = e.pageX - dealsTrack.offsetLeft;
            dealDragStartLeft = dealsTrack.scrollLeft;
        });
        window.addEventListener('mouseup', function () {
            if (!isDealDrag) return;
            isDealDrag = false;
            dealsTrack.classList.remove('is-dragging');
        });
        dealsTrack.addEventListener('mousemove', function (e) {
            if (!isDealDrag) return;
            e.preventDefault();
            var x = e.pageX - dealsTrack.offsetLeft;
            dealsTrack.scrollLeft = dealDragStartLeft - (x - dealDragStartX) * 1.25;
        });
    }

    /* ═════════════════════════════════════════════════════════════════════
       VERIFIED BUYER FEEDBACK (1-LINE HORIZONTAL SCROLL & TABS)
    ═════════════════════════════════════════════════════════════════════ */
    window.switchReviewTab = function (tabKey, btnElement) {
        // Update Active Pill
        document.querySelectorAll('.rev-tab-pill').forEach(function (pill) {
            pill.classList.remove('active');
        });
        if (btnElement) {
            btnElement.classList.add('active');
        }

        // Hide all tracks and show selected track
        var targetId = 'tab-reviews-' + tabKey;
        document.querySelectorAll('.reviews-track').forEach(function (track) {
            if (track.id === targetId) {
                track.style.display = 'flex';
                track.classList.add('active');
                track.scrollLeft = 0;
            } else {
                track.style.display = 'none';
                track.classList.remove('active');
            }
        });

        window.syncReviewsScrollbar();
    };

    window.slideReviews = function (direction) {
        var activeTrack = document.querySelector('.reviews-track.active') || document.querySelector('.reviews-track');
        if (!activeTrack) return;
        var amount = Math.max(300, Math.floor(activeTrack.clientWidth * 0.75));
        var scrollDelta = direction === 'left' ? -amount : amount;
        activeTrack.scrollBy({ left: scrollDelta, behavior: 'smooth' });
    };

    window.toggleReviewCard = function (btn) {
        var card = btn.closest('.review-card');
        if (!card) return;
        var isExpanded = card.classList.toggle('expanded');
        var span = btn.querySelector('span');
        if (span) {
            span.textContent = isExpanded ? 'Show Less' : '... Read Full';
        }
    };

    window.syncReviewsScrollbar = function () {
        var activeTrack = document.querySelector('.reviews-track.active') || document.querySelector('.reviews-track');
        var thumb = document.getElementById('revScrollbarThumb');
        if (!activeTrack || !thumb) return;

        var scrollLeft = activeTrack.scrollLeft;
        var maxScroll = activeTrack.scrollWidth - activeTrack.clientWidth;
        if (maxScroll <= 0) {
            thumb.style.width = '100%';
            thumb.style.transform = 'translateX(0%)';
            return;
        }

        var visibleRatio = Math.max(0.15, Math.min(1, activeTrack.clientWidth / activeTrack.scrollWidth));
        thumb.style.width = visibleRatio * 100 + '%';
        var scrollPercent = scrollLeft / maxScroll;
        var maxTranslatePercent = ((1 - visibleRatio) / visibleRatio) * 100;
        thumb.style.transform = 'translateX(' + scrollPercent * maxTranslatePercent + '%)';
    };

    document.querySelectorAll('.reviews-track').forEach(function (track) {
        track.addEventListener('scroll', window.syncReviewsScrollbar, { passive: true });
    });
    /* ═════════════════════════════════════════════════════════════════════
       REAL PRODUCT VIDEOS (1-LINE HORIZONTAL RAIL CONTROLLER)
    ═════════════════════════════════════════════════════════════════════ */
    var reelsTrack = document.getElementById('homeReelsTrack');
    var reelsThumb = document.getElementById('reelsScrollbarThumb');

    window.scrollReelsRail = function (direction) {
        if (!reelsTrack) return;
        var scrollAmount = Math.max(220, Math.floor(reelsTrack.clientWidth * 0.75));
        reelsTrack.scrollBy({
            left: direction * scrollAmount,
            behavior: 'smooth',
        });
    };

    window.syncReelsScrollbar = function () {
        if (!reelsTrack) return;
        var cardCnt = reelsTrack.querySelectorAll('.home-reel-card').length;
        reelsTrack.setAttribute('data-reel-count', String(cardCnt));
        var reelsSec = document.getElementById('section-reels');
        if (cardCnt === 0 && reelsSec) {
            reelsSec.style.display = 'none';
            return;
        }
        if (reelsSec) reelsSec.style.display = '';
        var scrollLeft = reelsTrack.scrollLeft;
        var maxScroll = Math.max(0, reelsTrack.scrollWidth - reelsTrack.clientWidth);
        if (reelsSec) {
            reelsSec.classList.toggle('reels-no-scroll', cardCnt <= 2 || maxScroll <= 4);
        }
        if (!reelsThumb) return;
        if (maxScroll <= 0) {
            reelsThumb.style.width = '100%';
            reelsThumb.style.transform = 'translateX(0%)';
            return;
        }
        var visibleRatio = Math.max(0.18, Math.min(1, reelsTrack.clientWidth / reelsTrack.scrollWidth));
        reelsThumb.style.width = visibleRatio * 100 + '%';
        var scrollPercent = scrollLeft / maxScroll;
        var maxTranslatePercent = ((1 - visibleRatio) / visibleRatio) * 100;
        reelsThumb.style.transform = 'translateX(' + scrollPercent * maxTranslatePercent + '%)';
    };

    if (reelsTrack) {
        reelsTrack.addEventListener('scroll', window.syncReelsScrollbar, { passive: true });
        setTimeout(window.syncReelsScrollbar, 250);
        window.addEventListener('resize', window.syncReelsScrollbar, { passive: true });
    }

    /* Initial Sub-Categories and Master Filter Execution */
    window.renderSubCategories('All');
    window.applyMasterFilters();

    /* Live SQL Category & Product Taxonomy Background Sync for Shop */
    (function initShopLiveTaxonomySync() {
        var lastTaxSig = '';
        function computeShopTaxSig(cats, subs) {
            return (
                JSON.stringify(
                    (cats || []).map(function (c) {
                        return [
                            c.name,
                            c.live_product_count || 0,
                            (c.subcategories || []).map(function (s) {
                                return [s.name, s.live_product_count || 0];
                            }),
                        ];
                    })
                ) +
                '|' +
                JSON.stringify(
                    (subs || []).map(function (s) {
                        return [
                            s.category_name,
                            s.name,
                            s.live_product_count || 0,
                            s.image || '',
                            s.banner_image || '',
                            Number(s.is_featured || 0),
                            Number(s.display_order || 1),
                            s.status || 'active',
                        ];
                    })
                )
            );
        }
        lastTaxSig = computeShopTaxSig(window.allAvailableCategories || window.allCategories, window.allSubCategories);

        async function refreshShopCategoriesLive() {
            try {
                var res = await fetch('/api/categories.php', { cache: 'no-store', credentials: 'same-origin' });
                if (!res.ok) return;
                var data = await res.json();
                if (!data || !data.success) return;
                var nextCats = Array.isArray(data.categories) ? data.categories : [];
                var nextAvail = Array.isArray(data.available_categories) ? data.available_categories : [];
                var nextSubs = Array.isArray(data.available_subcategories) ? data.available_subcategories : [];
                var sig = computeShopTaxSig(nextAvail.length ? nextAvail : nextCats, nextSubs);
                if (sig !== lastTaxSig) {
                    lastTaxSig = sig;
                    window.allCategories = nextCats;
                    window.allAvailableCategories = nextAvail;
                    window.allSubCategories = nextSubs;
                    if (typeof window.rebuildShopTaxonomyFromLiveData === 'function') {
                        window.rebuildShopTaxonomyFromLiveData();
                    }
                    var activeCat = (window.masterFilterState && window.masterFilterState.category) || 'All';
                    window.renderSubCategories(activeCat);
                    if (typeof window.hydrateHomeSubcategoryRail === 'function') {
                        window.hydrateHomeSubcategoryRail(window.allProducts);
                    }
                    window.applyMasterFilters();
                }
            } catch {
                /* ignore live category sync network failure */
            }
        }

        setInterval(refreshShopCategoriesLive, 15000);
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) refreshShopCategoriesLive();
        });
        if (typeof BroadcastChannel !== 'undefined') {
            try {
                var ch = new BroadcastChannel('dt_catalog_live_sync');
                ch.onmessage = function () {
                    refreshShopCategoriesLive();
                };
            } catch {
                /* ignore BroadcastChannel unavailability */
            }
        }
    })();

    /* ════════════════════════════════════════════════════
       COYU-STYLE HERO VIDEO BANNER SLIDER CONTROLLER
    ════════════════════════════════════════════════════ */
    function initCoyuHeroVideoSlider() {
        var sliderWrap = document.getElementById('coyuHeroVideoSlider');
        if (!sliderWrap) return;

        if (sliderWrap._dtTimer) {
            clearTimeout(sliderWrap._dtTimer);
            sliderWrap._dtTimer = null;
        }
        var controller = typeof AbortController === 'function' ? new AbortController() : null;
        if (sliderWrap._dtAbort) {
            try {
                sliderWrap._dtAbort.abort();
            } catch {
                /* ignore */
            }
        }
        sliderWrap._dtAbort = controller;
        var listenerOpts = controller ? { signal: controller.signal } : undefined;
        var passiveOpts = controller ? { passive: true, signal: controller.signal } : { passive: true };

        var track = sliderWrap.querySelector('.coyu-video-track');
        var slides = sliderWrap.querySelectorAll('.coyu-video-slide');
        var indicators = sliderWrap.querySelectorAll('.coyu-indicator-bar');
        var prevBtn = sliderWrap.querySelector('.coyu-slider-arrow.prev');
        var nextBtn = sliderWrap.querySelector('.coyu-slider-arrow.next');
        var soundBtn = sliderWrap.querySelector('.coyu-sound-toggle');

        if (!track || slides.length === 0) return;

        var currentIndex = 0;
        var totalSlides = slides.length;
        var defaultDuration = 14000; // Relaxed 14s duration so video plays fully
        var currentDuration = defaultDuration;
        var slideTimer = null;
        var isMuted = true;
        var touchStartX = 0;
        var touchEndX = 0;

        function syncIndicatorBar(activeIdx, durationMs) {
            indicators.forEach(function (bar, idx) {
                var fill = bar.querySelector('.coyu-indicator-fill');
                if (idx === activeIdx) {
                    bar.classList.add('active');
                    if (fill) {
                        fill.style.transition = 'none';
                        fill.style.width = '0%';
                        setTimeout(function () {
                            fill.style.transition = 'width ' + durationMs / 1000 + 's linear';
                            fill.style.width = '100%';
                        }, 50);
                    }
                } else {
                    bar.classList.remove('active');
                    if (fill) {
                        fill.style.transition = 'none';
                        fill.style.width = idx < activeIdx ? '100%' : '0%';
                    }
                }
            });
        }

        function updateSlide(newIndex) {
            if (newIndex < 0) newIndex = totalSlides - 1;
            if (newIndex >= totalSlides) newIndex = 0;

            var prevSlide = slides[currentIndex];
            if (prevSlide) {
                var prevVid = prevSlide.querySelector('video');
                if (prevVid) {
                    prevVid.pause();
                    prevVid.onended = null;
                    prevSlide.classList.remove('playing');
                }
            }

            currentIndex = newIndex;
            track.style.transform = 'translateX(-' + currentIndex * 100 + '%)';

            var curSlide = slides[currentIndex];
            currentDuration = defaultDuration;

            if (curSlide) {
                var curVid = curSlide.querySelector('video');
                if (curVid) {
                    curVid.setAttribute('playsinline', '');
                    curVid.setAttribute('webkit-playsinline', '');
                    curVid.style.opacity = '1';
                    curVid.muted = isMuted;
                    curVid.currentTime = 0;
                    var playPromise = curVid.play();
                    if (playPromise !== undefined) {
                        playPromise
                            .then(function () {
                                curSlide.classList.add('playing');
                                if (curVid.duration && !isNaN(curVid.duration) && curVid.duration > 3) {
                                    currentDuration = Math.max(Math.round(curVid.duration * 1000), 10000);
                                }
                                syncIndicatorBar(currentIndex, currentDuration);
                                startAutoSlideTimer(currentDuration);
                            })
                            .catch(function () {
                                // Browser autoplay blocked (e.g. unmuted); fall back cleanly to muted playback
                                if (!curVid.muted) {
                                    curVid.muted = true;
                                    isMuted = true;
                                    curVid
                                        .play()
                                        .then(function () {
                                            curSlide.classList.add('playing');
                                        })
                                        .catch(function () {
                                            /* keep first frame visible */
                                        });
                                }
                                syncIndicatorBar(currentIndex, currentDuration);
                                startAutoSlideTimer(currentDuration);
                            });
                    } else {
                        syncIndicatorBar(currentIndex, currentDuration);
                        startAutoSlideTimer(currentDuration);
                    }

                    // Smooth transition when video finishes
                    curVid.onended = function () {
                        updateSlide(currentIndex + 1);
                    };
                } else {
                    syncIndicatorBar(currentIndex, currentDuration);
                    startAutoSlideTimer(currentDuration);
                }
            } else {
                syncIndicatorBar(currentIndex, currentDuration);
                startAutoSlideTimer(currentDuration);
            }
        }

        function startAutoSlideTimer(durationMs) {
            clearTimeout(slideTimer);
            clearTimeout(sliderWrap._dtTimer);
            slideTimer = setTimeout(function () {
                updateSlide(currentIndex + 1);
            }, durationMs || defaultDuration);
            sliderWrap._dtTimer = slideTimer;
        }

        if (prevBtn) {
            prevBtn.addEventListener(
                'click',
                function (e) {
                    e.stopPropagation();
                    updateSlide(currentIndex - 1);
                },
                listenerOpts
            );
        }
        if (nextBtn) {
            nextBtn.addEventListener(
                'click',
                function (e) {
                    e.stopPropagation();
                    updateSlide(currentIndex + 1);
                },
                listenerOpts
            );
        }

        indicators.forEach(function (bar) {
            bar.addEventListener(
                'click',
                function () {
                    var targetIdx = parseInt(bar.getAttribute('data-index') || '0', 10);
                    updateSlide(targetIdx);
                },
                listenerOpts
            );
        });

        if (soundBtn) {
            soundBtn.addEventListener(
                'click',
                function (e) {
                    e.stopPropagation();
                    isMuted = !isMuted;
                    slides.forEach(function (s) {
                        var v = s.querySelector('video');
                        if (v) v.muted = isMuted;
                    });
                    soundBtn.innerHTML = isMuted
                        ? '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>'
                        : '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>';
                    window.showToast(isMuted ? 'Video Muted' : 'Sound Enabled');
                },
                listenerOpts
            );
        }

        sliderWrap.addEventListener(
            'touchstart',
            function (e) {
                touchStartX = e.changedTouches[0].screenX;
            },
            passiveOpts
        );

        sliderWrap.addEventListener(
            'touchend',
            function (e) {
                touchEndX = e.changedTouches[0].screenX;
                var diff = touchStartX - touchEndX;
                if (Math.abs(diff) > 40) {
                    if (diff > 0) {
                        updateSlide(currentIndex + 1);
                    } else {
                        updateSlide(currentIndex - 1);
                    }
                }
            },
            passiveOpts
        );

        updateSlide(0);
    }
    window.dtReinitHeroSlider = initCoyuHeroVideoSlider;

    function escHomeAttr(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function isHomeRoleTradeAllowed() {
        var r = String(
            window.currentUserRole ||
                (window.DT_CURRENT_USER && (window.DT_CURRENT_USER.type || window.DT_CURRENT_USER.role)) ||
                'guest'
        )
            .toLowerCase()
            .trim();
        if (r === 'wholesaler') r = 'wholesale';
        return r === 'admin' || r === 'wholesale' || r === 'retailer';
    }

    function buildHomeDealCardHtml(prod) {
        var pid = Number(prod.id || 0);
        var title = prod.name || prod.title || 'Ethnic Attire';
        var dealPrice = Number(prod.effective_price ?? prod.price ?? 0);
        var dealMrp = prod.show_sale === false ? 0 : Number(prod.old_price || 0);
        var dealDisc =
            dealMrp > dealPrice && dealPrice > 0
                ? Math.round(((dealMrp - dealPrice) / dealMrp) * 100)
                : Number(prod.discount || 0);
        var dealSavings = Math.max(0, dealMrp - dealPrice);
        var dealDiscRounded = Math.max(0, Math.round(dealDisc));
        var img = prod.primary_image || prod.image || '/assets/images/product1.png';
        var ratingHtml =
            Number(prod.rating || 0) > 0
                ? '<span class="deal-img-rating-pill" aria-label="Rating ' +
                  escHomeAttr(Number(prod.rating).toFixed(1)) +
                  '"><svg width="10" height="10" viewBox="0 0 24 24" fill="#D4AF37" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><span>' +
                  escHomeAttr(Number(prod.rating).toFixed(1)) +
                  '</span></span>'
                : '';
        var priceOverlayHtml =
            '<span class="deal-img-price-pill">' +
            '<span class="deal-img-sale-val">₹' +
            Math.round(dealPrice).toLocaleString('en-IN') +
            '</span>' +
            (dealMrp > dealPrice
                ? '<span class="deal-img-mrp-val">₹' + Math.round(dealMrp).toLocaleString('en-IN') + '</span>'
                : '') +
            '</span>';
        var saveBannerHtml =
            dealDiscRounded > 0
                ? '<div class="deal-save-banner">' +
                  '<span class="deal-save-pct">SAVE ' +
                  dealDiscRounded +
                  '%</span>' +
                  (dealSavings > 0
                      ? '<span class="deal-save-amt">Save ₹' +
                        Math.round(dealSavings).toLocaleString('en-IN') +
                        '</span>'
                      : '') +
                  '</div>'
                : '';
        var catLow = String((prod.category_name || prod.category || '') + ' ' + title).toLowerCase();
        var activeMotif = /lehenga|lenga|chaniya/.test(catLow)
            ? 'lehenga'
            : /gown|anarkali|dress/.test(catLow)
              ? 'gown'
              : /kurti|kurta|suit|tunic/.test(catLow)
                ? 'kurti'
                : 'saree';
        var motifIconsHtml =
            '<div class="deal-single-motifs" aria-label="Ethnic styles">' +
            '<span class="deal-motif-ic' +
            (activeMotif === 'saree' ? ' is-active' : '') +
            '" title="Saree"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h7l2 4-9 14h10l-1.5-7L7 3z"></path></svg></span>' +
            '<span class="deal-motif-ic' +
            (activeMotif === 'kurti' ? ' is-active' : '') +
            '" title="Kurti"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3l3 2.5L15 3l3.5 3.5-2 3L15 9v12H9V9l-1.5.5-2-3L9 3z"></path></svg></span>' +
            '<span class="deal-motif-ic' +
            (activeMotif === 'gown' ? ' is-active' : '') +
            '" title="Gown"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3l3 2 3-2 1.5 4.5-1.5 3 5 10.5H4l5-10.5-1.5-3L9 3z"></path></svg></span>' +
            '<span class="deal-motif-ic' +
            (activeMotif === 'lehenga' ? ' is-active' : '') +
            '" title="Lehenga"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h8l-1 4H9L8 3zM9 9h6l5 12H4L9 9z"></path></svg></span>' +
            '</div>';
        var metaText = [prod.subcategory || prod.category_name || prod.category || '', prod.fabric || '']
            .map(function (s) {
                return String(s || '').trim();
            })
            .filter(Boolean)
            .slice(0, 2)
            .join(' • ');
        var metaPillHtml = metaText ? '<span class="deal-single-meta-pill">' + escHomeAttr(metaText) + '</span>' : '';
        return (
            '<div class="deal-card-img-wrap">' +
            '<a href="/product.php?id=' +
            pid +
            '" class="deal-card-img-link"><img src="' +
            escHomeAttr(img) +
            '" alt="' +
            escHomeAttr(title) +
            '" class="deal-card-img" loading="lazy" /></a>' +
            priceOverlayHtml +
            ratingHtml +
            '<button type="button" class="deal-card-qv-btn" onclick="event.preventDefault();event.stopPropagation();if(typeof window.openQV===\'function\'){window.openQV(' +
            pid +
            ');}" aria-label="Quick view ' +
            escHomeAttr(title) +
            '" title="Quick View"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg></button>' +
            '<button type="button" class="deal-card-wish-btn card-wishlist-btn" data-id="' +
            pid +
            '" onclick="event.preventDefault();event.stopPropagation();if(typeof window.dtToggleWishlist===\'function\'){window.dtToggleWishlist(' +
            pid +
            ");}else if(typeof window.toggleWishlistProduct==='function'){window.toggleWishlistProduct(" +
            pid +
            ');}" aria-label="Add to wishlist"><svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg></button>' +
            '</div>' +
            '<div class="deal-card-body">' +
            motifIconsHtml +
            metaPillHtml +
            '<span class="deal-single-divider" aria-hidden="true"></span>' +
            '<h4 class="deal-card-title"><a href="/product.php?id=' +
            pid +
            '">' +
            escHomeAttr(title) +
            '</a></h4>' +
            saveBannerHtml +
            '<button type="button" class="deal-btn-claim card-add-cart-btn" data-id="' +
            pid +
            '" onclick="event.preventDefault();event.stopPropagation();if(typeof window.dtSmartAdd===\'function\'){window.dtSmartAdd(' +
            pid +
            ",this);}else if(typeof window.dtAddToCart==='function'){window.dtAddToCart(" +
            pid +
            ");}else if(typeof window.addToCart==='function'){window.addToCart(" +
            pid +
            ',1);}"><svg class="deal-btn-bag" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg><span>Claim Deal</span><svg class="deal-btn-arrow" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></button>' +
            '</div>'
        );
    }

    function buildHomeRecCardInnerHtml(prod, badgeLabel, badgeKind) {
        var pid = Number(prod.id || 0);
        var title = prod.name || prod.title || 'Ethnic Attire';
        var cat = prod.category_name || prod.category || 'Sarees';
        var price = Number(prod.effective_price ?? prod.price ?? 0);
        var oldP = prod.show_sale === false ? 0 : Number(prod.old_price || 0);
        var disc = oldP > price && price > 0 ? Math.round(((oldP - price) / oldP) * 100) : Number(prod.discount || 0);
        var img = prod.primary_image || prod.image || '/assets/images/product1.png';
        var ratingVal = Number(prod.rating || 0);
        var reviews = Number(prod.reviews_count || 0);
        var ratingHtml =
            ratingVal > 0
                ? '<span class="rec-card-rating"><svg width="10" height="10" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
                  ratingVal.toFixed(1) +
                  ' (' +
                  reviews +
                  ')</span>'
                : '';
        var lbl = badgeLabel ? String(badgeLabel) : disc > 0 ? disc + '% Off' : 'Curated Pick';
        return (
            '<div class="rec-img-wrap">' +
            '<a href="/product.php?id=' +
            pid +
            '" class="rec-img-link" title="' +
            escHomeAttr(title) +
            '"><img src="' +
            escHomeAttr(img) +
            '" alt="' +
            escHomeAttr(title) +
            '" class="rec-card-img" loading="lazy" /></a>' +
            '<div class="rec-overlay-actions">' +
            '<button type="button" class="rec-action-btn rec-wishlist-btn card-wishlist-btn" data-id="' +
            pid +
            '" onclick="event.preventDefault();event.stopPropagation();if(typeof window.dtToggleWishlist===\'function\'){window.dtToggleWishlist(' +
            pid +
            ");}else if(typeof window.toggleWishlistProduct==='function'){window.toggleWishlistProduct(" +
            pid +
            ');}" aria-label="Add to Wishlist" title="Add to Wishlist"><svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg></button>' +
            '<button type="button" class="rec-action-btn rec-quickview-btn" onclick="if(typeof openQuickView===\'function\'){openQuickView(' +
            pid +
            ");}else{window.location.href='/product.php?id=" +
            pid +
            '\';} event.stopPropagation();" aria-label="Quick View" title="Quick View"><svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></button>' +
            '</div>' +
            '<div class="rec-badges-bottom">' +
            '<span class="rec-badge-ai' +
            (badgeKind ? ' is-' + escHomeAttr(badgeKind) : '') +
            '"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
            escHomeAttr(lbl) +
            '</span>' +
            '</div></div>' +
            '<div class="rec-card-body">' +
            '<h3 class="rec-card-title"><a href="/product.php?id=' +
            pid +
            '">' +
            escHomeAttr(title) +
            '</a></h3>' +
            '</div>'
        );
    }

    function syncHomeCatalogDom(liveList) {
        if (!Array.isArray(liveList)) return;
        var tradeAllowed = isHomeRoleTradeAllowed();
        var visibleList = liveList.filter(function (p) {
            if (!p || !p.id) return false;
            if (String(p.status || '').toLowerCase() === 'draft') return false;
            if (!tradeAllowed && String(p.selling_type || '').toLowerCase() === 'full_set') return false;
            return true;
        });
        products = visibleList;
        window.shopProductsData = visibleList;
        window.allProducts = visibleList;
        window.catalogProducts = visibleList;
        window.products = visibleList;

        var byId = {};
        visibleList.forEach(function (p) {
            byId[String(p.id)] = p;
        });

        var pGrid = document.getElementById('productsGrid');
        if (pGrid) {
            var seenIds = {};
            Array.from(pGrid.querySelectorAll('.product-card[data-product-id]')).forEach(function (card) {
                var cid = String(card.dataset.productId || '');
                var prod = byId[cid];
                if (!prod) {
                    card.remove();
                    return;
                }
                seenIds[cid] = true;
                var title = prod.name || prod.title || '';
                var price = Number(prod.effective_price ?? prod.price ?? 0);
                var oldP = prod.show_sale === false ? 0 : Number(prod.old_price || 0);
                var disc = oldP > price ? Math.round(((oldP - price) / oldP) * 100) : Number(prod.discount || 0);
                var img = prod.primary_image || prod.image || '/assets/images/product1.png';
                var cols = Array.isArray(prod.colors) ? prod.colors : [];
                var szs = Array.isArray(prod.sizes || prod.size) ? prod.sizes || prod.size : ['Free Size'];

                card.dataset.sku = prod.sku || '';
                card.dataset.sellingType = prod.selling_type || 'single_piece';
                card.dataset.isFeatured = prod.is_featured ? '1' : '0';
                card.dataset.isBestseller = prod.is_bestseller ? '1' : '0';
                card.dataset.isNewArrival = prod.is_new_arrival ? '1' : '0';
                card.dataset.category = prod.category_name || prod.category || '';
                card.dataset.price = String(price);
                card.dataset.color = prod.color || '';
                card.dataset.discount = String(disc);

                var imgEl = card.querySelector('.card-img');
                if (imgEl && img) imgEl.src = img;
                var skuEl = card.querySelector('.card-sku-text');
                if (skuEl && prod.sku) skuEl.textContent = prod.sku;
                var nameEl = card.querySelector('.card-name a');
                if (nameEl && title) nameEl.textContent = title;
                var priceEl = card.querySelector('.card-price');
                if (priceEl) priceEl.textContent = '₹' + Math.round(price).toLocaleString('en-IN');
                var oldEl = card.querySelector('.card-old-price');
                if (oldEl) {
                    if (oldP > price) {
                        oldEl.textContent = '₹' + Math.round(oldP).toLocaleString('en-IN');
                        oldEl.style.display = '';
                    } else {
                        oldEl.style.display = 'none';
                    }
                }
                var imgWrapEl = card.querySelector('.card-image-wrap');
                if (imgWrapEl) {
                    var offRib = imgWrapEl.querySelector('.dt-card-off-ribbon');
                    if (disc > 0) {
                        if (!offRib) {
                            offRib = document.createElement('span');
                            offRib.className = 'dt-card-off-ribbon';
                            imgWrapEl.appendChild(offRib);
                        }
                        offRib.textContent = disc + '% OFF';
                        offRib.style.display = '';
                    } else if (offRib) {
                        offRib.style.display = 'none';
                    }
                }
                var discEl = card.querySelector('.card-price-discount');
                if (discEl) discEl.style.display = 'none';
                var colTxt = card.querySelector('.card-colors-text');
                if (colTxt && cols.length)
                    colTxt.textContent = cols.length + (cols.length === 1 ? ' Colour' : ' Colours');
                var szTxt = card.querySelector('.card-sizes-text');
                if (szTxt && szs.length) szTxt.textContent = szs.join(', ');
            });

            visibleList.forEach(function (prod) {
                var pid = String(prod.id || '');
                if (!pid || seenIds[pid]) return;
                var title = prod.name || prod.title || 'Ethnic Attire';
                var cat = prod.category_name || prod.category || 'Sarees';
                var price = Number(prod.effective_price ?? prod.price ?? 0);
                var oldP = prod.show_sale === false ? 0 : Number(prod.old_price || 0);
                var disc = oldP > price ? Math.round(((oldP - price) / oldP) * 100) : Number(prod.discount || 0);
                var img = prod.primary_image || prod.image || '/assets/images/no-image.svg';
                var cols = Array.isArray(prod.colors) && prod.colors.length ? prod.colors : ['Signature Gold'];
                var szs =
                    Array.isArray(prod.sizes || prod.size) && (prod.sizes || prod.size).length
                        ? prod.sizes || prod.size
                        : ['Free Size'];

                var art = document.createElement('article');
                art.className = 'product-card';
                art.setAttribute('role', 'listitem');
                art.dataset.productId = pid;
                art.dataset.sku = prod.sku || '';
                art.dataset.sellingType = prod.selling_type || 'single_piece';
                art.dataset.isFeatured = prod.is_featured ? '1' : '0';
                art.dataset.isBestseller = prod.is_bestseller ? '1' : '0';
                art.dataset.isNewArrival = prod.is_new_arrival ? '1' : '0';
                art.dataset.category = cat;
                art.dataset.subcategory = prod.sub_category || prod.subcategory || '';
                art.dataset.price = String(price);
                art.dataset.color = prod.color || '';
                art.dataset.size = szs.join(',');
                art.dataset.fabric = prod.fabric || '';
                art.dataset.stock =
                    prod.in_stock !== false && Number(prod.stock_qty ?? 1) > 0 && prod.status !== 'out_of_stock'
                        ? 'In Stock'
                        : 'Pre-Order';
                art.dataset.discount = String(disc);
                art.innerHTML =
                    '<div class="card-image-wrap">' +
                    (disc > 0 ? '<span class="dt-card-off-ribbon">' + disc + '% OFF</span>' : '') +
                    '<a href="/product.php?id=' +
                    escHomeAttr(pid) +
                    '" style="display:block;width:100%;height:100%;">' +
                    '<img src="' +
                    escHomeAttr(img) +
                    '" alt="' +
                    escHomeAttr(title) +
                    '" class="card-img" loading="lazy" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" />' +
                    '</a>' +
                    '<button type="button" class="card-wishlist-btn" data-id="' +
                    escHomeAttr(pid) +
                    '" aria-label="Wishlist ' +
                    escHomeAttr(title) +
                    '" onclick="event.preventDefault();event.stopPropagation();if(typeof window.dtToggleWishlist===\'function\'){window.dtToggleWishlist(' +
                    Number(pid) +
                    ');}">' +
                    '<svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg></button>' +
                    '<button type="button" class="card-mobile-qv-btn quick-view-btn" data-id="' +
                    escHomeAttr(pid) +
                    '" aria-label="Quick View" onclick="openQuickViewModal(' +
                    Number(pid) +
                    ')">' +
                    '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg></button>' +
                    '<div class="card-quick-view" aria-hidden="true"><button type="button" class="quick-view-btn" data-id="' +
                    escHomeAttr(pid) +
                    '" onclick="openQuickViewModal(' +
                    Number(pid) +
                    ')">Quick View</button></div>' +
                    '<button type="button" class="card-share-btn" data-id="' +
                    escHomeAttr(pid) +
                    '" aria-label="Share" onclick="event.stopPropagation();event.preventDefault();if(typeof window.shareProductCard===\'function\'){window.shareProductCard(' +
                    Number(pid) +
                    ');}">' +
                    '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button></div>' +
                    '<div class="card-body">' +
                    '<h3 class="card-name"><a href="/product.php?id=' +
                    escHomeAttr(pid) +
                    '">' +
                    escHomeAttr(title) +
                    '</a></h3>' +
                    '<div class="card-price-row"><div class="card-price-left"><span class="card-price">₹' +
                    Math.round(price).toLocaleString('en-IN') +
                    '</span>' +
                    (oldP > price
                        ? '<span class="card-old-price">₹' + Math.round(oldP).toLocaleString('en-IN') + '</span>'
                        : '') +
                    '</div><span class="card-colors-text">' +
                    cols.length +
                    (cols.length === 1 ? ' Colour' : ' Colours') +
                    '</span></div></div>';
                pGrid.appendChild(art);
            });

            // Per-refresh merchandising seed (Flipkart/Amazon-style fresh order every reload, stable during 20s live polls)
            if (!window.dtRefreshSeed) {
                var prevSeed = 0;
                try {
                    prevSeed = parseInt(sessionStorage.getItem('dt_last_feed_seed') || '0', 10) || 0;
                } catch (_e) {}
                var freshSeed = ((Date.now() & 0xfffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0 || 1;
                if (freshSeed === prevSeed) freshSeed = (freshSeed + 7919) >>> 0;
                window.dtRefreshSeed = freshSeed;
                try {
                    sessionStorage.setItem('dt_last_feed_seed', String(freshSeed));
                } catch (_e) {}
            }
            var dtSeededJitter = function (id, salt) {
                var x =
                    (Number(window.dtRefreshSeed || 1) ^
                        (Number(id || 0) * 2654435761) ^
                        (Number(salt || 0) * 1597334677)) >>>
                    0;
                x ^= x << 13;
                x ^= x >>> 17;
                x ^= x << 5;
                return (x >>> 0) / 4294967296;
            };
            var triggerFreshReveal = function (container) {
                if (!container || container.dataset.dtRevealSeed === String(window.dtRefreshSeed)) return;
                container.dataset.dtRevealSeed = String(window.dtRefreshSeed);
                container.classList.remove('dt-fresh-grid');
                void container.offsetWidth;
                container.classList.add('dt-fresh-grid');
            };

            // Re-order #productsGrid (Trending Now) by real D1 trending tier + per-refresh rotation
            Array.from(pGrid.querySelectorAll('.product-card[data-product-id]'))
                .sort(function (a, b) {
                    var pa = byId[String(a.dataset.productId || '')] || {};
                    var pb = byId[String(b.dataset.productId || '')] || {};
                    var tScore = function (p) {
                        return (
                            Number(p.sold_qty || 0) * 3 +
                            (p.is_bestseller ? 40 : 0) +
                            (p.is_featured ? 25 : 0) +
                            (p.is_new_arrival ? 15 : 0) +
                            Number(p.reviews_count || 0) * 2 +
                            Number(p.rating || 0) * 3 +
                            dtSeededJitter(p.id, 11) * 18
                        );
                    };
                    return tScore(pb) - tScore(pa) || Number(pb.id || 0) - Number(pa.id || 0);
                })
                .forEach(function (c) {
                    pGrid.appendChild(c);
                });
            triggerFreshReveal(pGrid);
        }

        // Build real user personalization affinity from Recently Viewed + Wishlist + Cart
        var affinityCats = {};
        var affinityFabs = {};
        var affinityIds = {};
        var affinitySubs = {};
        var affinityWeaves = {};
        var affinityOccasions = {};
        var affinityPriceSum = 0;
        var affinityPriceCnt = 0;
        var addAffinity = function (rawList, wCat, wFab) {
            if (!Array.isArray(rawList)) return;
            rawList.slice(0, 20).forEach(function (it, idx) {
                if (!it) return;
                var recency = Math.max(0.45, 1 - idx * 0.04);
                var id = String(
                    it.id || it.product_id || (typeof it === 'number' || typeof it === 'string' ? it : '') || ''
                );
                if (id) affinityIds[id] = (affinityIds[id] || 0) + 1;
                var live = (id && byId[id]) || (typeof it === 'object' ? it : {});
                var c = String(live.category_name || live.category || (it && it.category) || '')
                    .trim()
                    .toLowerCase();
                var sc = String(live.subcategory || live.sub_category || (it && it.subcategory) || '')
                    .trim()
                    .toLowerCase();
                var f = String(live.fabric || (it && it.fabric) || '')
                    .trim()
                    .toLowerCase();
                var wv = String(live.weave || '')
                    .trim()
                    .toLowerCase();
                var oc = String(live.occasion || '')
                    .trim()
                    .toLowerCase();
                var pr = Number(live.effective_price ?? live.price ?? 0);
                if (c) affinityCats[c] = (affinityCats[c] || 0) + wCat * recency;
                if (sc) affinitySubs[sc] = (affinitySubs[sc] || 0) + wCat * 1.45 * recency;
                if (f) affinityFabs[f] = (affinityFabs[f] || 0) + wFab * recency;
                if (wv) affinityWeaves[wv] = (affinityWeaves[wv] || 0) + wFab * 0.9 * recency;
                if (oc) affinityOccasions[oc] = (affinityOccasions[oc] || 0) + wFab * 0.75 * recency;
                if (pr > 0) {
                    affinityPriceSum += pr;
                    affinityPriceCnt += 1;
                }
            });
        };
        try {
            addAffinity(JSON.parse(localStorage.getItem('dt_rec_clicks') || '[]'), 4, 2.5);
            addAffinity(JSON.parse(localStorage.getItem('dtbrands_recently_viewed') || '[]'), 3, 2);
            addAffinity(JSON.parse(localStorage.getItem('dtbrands_wishlist') || '[]'), 4.5, 2.5);
            addAffinity(window.cartState || JSON.parse(localStorage.getItem('dtbrands_cart') || '[]'), 5, 3);
        } catch (_e) {}
        var avgAffinityPrice = affinityPriceCnt > 0 ? affinityPriceSum / affinityPriceCnt : 0;
        var topAffinityCat = '';
        var topAffinityScore = 0;
        Object.keys(affinitySubs).forEach(function (sk) {
            if (affinitySubs[sk] > topAffinityScore) {
                topAffinityScore = affinitySubs[sk];
                var sampSub = visibleList.find(function (vp) {
                    return (
                        String(vp.subcategory || vp.sub_category || '')
                            .trim()
                            .toLowerCase() === sk
                    );
                });
                if (sampSub) topAffinityCat = String(sampSub.subcategory || sampSub.sub_category || '').trim();
            }
        });
        if (!topAffinityCat) {
            Object.keys(affinityCats).forEach(function (ck) {
                if (affinityCats[ck] > topAffinityScore) {
                    topAffinityScore = affinityCats[ck];
                    var samp = visibleList.find(function (vp) {
                        return (
                            String(vp.category_name || vp.category || '')
                                .trim()
                                .toLowerCase() === ck
                        );
                    });
                    topAffinityCat = samp ? String(samp.category_name || samp.category || '').trim() : ck;
                }
            });
        }
        var calcAffinity = function (p) {
            var c = String(p.category_name || p.category || '')
                .trim()
                .toLowerCase();
            var sub = String(p.subcategory || p.sub_category || '')
                .trim()
                .toLowerCase();
            var f = String(p.fabric || '')
                .trim()
                .toLowerCase();
            var wv = String(p.weave || '')
                .trim()
                .toLowerCase();
            var oc = String(p.occasion || '')
                .trim()
                .toLowerCase();
            var pr = Number(p.effective_price ?? p.price ?? 0);
            var sc = 0;
            if (sub && affinitySubs[sub]) sc += affinitySubs[sub] * 2.2;
            if (c && affinityCats[c]) sc += affinityCats[c] * 1.4;
            if (f && affinityFabs[f]) sc += affinityFabs[f] * 1.6;
            if (wv && affinityWeaves[wv]) sc += affinityWeaves[wv] * 1.3;
            if (oc && affinityOccasions[oc]) sc += affinityOccasions[oc] * 1.1;
            if (avgAffinityPrice > 0 && pr > 0) {
                var ratioDiff = Math.abs(pr - avgAffinityPrice) / avgAffinityPrice;
                if (ratioDiff <= 0.25) sc += 6;
                else if (ratioDiff <= 0.45) sc += 3;
            }
            sc += (p.is_featured ? 3 : 0) + (p.is_bestseller ? 2.5 : 0) + (p.is_new_arrival ? 2.5 : 0);
            sc += Number(p.sold_qty || 0) * 1.5 + (Number(p.discount || 0) > 0 ? 1 : 0);
            if (p.has_video) sc += 2;
            if (affinityIds[String(p.id)]) sc -= Math.min(8, affinityIds[String(p.id)] * 2.5);
            return sc;
        };

        // Per-refresh rotation helper (shared across Deals, Recommended, Reels)
        if (!window.dtRefreshSeed) {
            window.dtRefreshSeed = ((Date.now() & 0xfffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0 || 1;
        }
        var dtFeedJitter = function (id, salt) {
            var x =
                (Number(window.dtRefreshSeed || 1) ^
                    (Number(id || 0) * 2654435761) ^
                    (Number(salt || 0) * 2246822519)) >>>
                0;
            x ^= x << 13;
            x ^= x >>> 17;
            x ^= x << 5;
            return (x >>> 0) / 4294967296;
        };
        var markFreshGrid = function (el) {
            if (!el || el.dataset.dtRevealSeed === String(window.dtRefreshSeed)) return;
            el.dataset.dtRevealSeed = String(window.dtRefreshSeed);
            el.classList.remove('dt-fresh-grid');
            void el.offsetWidth;
            el.classList.add('dt-fresh-grid');
        };

        // Sync #homeDealsGrid (real highest discount % tier + fresh rotation per refresh)
        var dealsGrid = document.getElementById('homeDealsGrid');
        var dealsSec = document.getElementById('section-deals');
        if (dealsGrid) {
            var getDiscPct = function (p) {
                if (p.show_sale === false) return 0;
                var pr = Number(p.effective_price ?? p.price ?? 0);
                var op = Number(p.old_price || 0);
                return op > pr && pr > 0 ? Math.round(((op - pr) / op) * 100) : Math.max(0, Number(p.discount || 0));
            };
            var discountedPool = visibleList
                .filter(function (p) {
                    return getDiscPct(p) > 0;
                })
                .sort(function (a, b) {
                    var sA = getDiscPct(a) + dtFeedJitter(a.id, 23) * 4;
                    var sB = getDiscPct(b) + dtFeedJitter(b.id, 23) * 4;
                    return sB - sA || Number(b.id) - Number(a.id);
                });
            var realMaxDisc = discountedPool.reduce(function (mx, dp) {
                return Math.max(mx, getDiscPct(dp));
            }, 0);
            var dealTitleEl = document.querySelector('.deal-section-title');
            if (dealTitleEl) {
                dealTitleEl.textContent =
                    realMaxDisc > 0
                        ? 'Deal of the Day — Up to ' + realMaxDisc + '% OFF'
                        : 'Curated Atelier Picks — Direct Factory Rates';
            }
            var dealPool = discountedPool.slice(0, 12);
            if (dealPool.length === 0) {
                dealsGrid.innerHTML = '';
                if (dealsSec) dealsSec.style.display = 'none';
            } else {
                if (dealsSec) dealsSec.style.display = '';
                dealsGrid.dataset.dealCount = String(dealPool.length);
                dealsGrid.innerHTML = dealPool
                    .map(function (dp) {
                        return (
                            '<div class="home-deal-card" data-product-id="' +
                            escHomeAttr(dp.id) +
                            '">' +
                            buildHomeDealCardHtml(dp) +
                            '</div>'
                        );
                    })
                    .join('');
                markFreshGrid(dealsGrid);
            }
            if (typeof syncDealsScrollState === 'function') syncDealsScrollState();
        }

        // Track every product open/tap globally so Recommended For You adapts immediately
        if (!window.__dtRecClickTrackerBound) {
            window.__dtRecClickTrackerBound = true;
            document.addEventListener(
                'click',
                function (ev) {
                    var link = ev.target && ev.target.closest ? ev.target.closest('a[href*="/product"]') : null;
                    if (!link) return;
                    var m = String(link.getAttribute('href') || '').match(/[?&]id=(\d+)/);
                    if (!m) return;
                    var pid = m[1];
                    try {
                        var arr = JSON.parse(localStorage.getItem('dt_rec_clicks') || '[]');
                        if (!Array.isArray(arr)) arr = [];
                        arr.unshift({ id: pid, ts: Date.now() });
                        localStorage.setItem('dt_rec_clicks', JSON.stringify(arr.slice(0, 40)));
                    } catch (_e) {}
                },
                { passive: true }
            );
        }

        // Sync #recommendedGrid (real affinity + per-refresh tiered rotation, zero fake match %)
        var recGrid = document.getElementById('recommendedGrid');
        if (recGrid) {
            var recTitles = [
                'Recommended For You',
                'Freshly Curated For You',
                'Handpicked From Surat Looms',
                'Inspired By Latest Trends',
                'Popular Picks Right Now',
            ];
            var recMatchPill = document.querySelector('.rec-match-pill');
            if (recMatchPill) {
                recMatchPill.textContent = topAffinityCat
                    ? '● Matched to ' + topAffinityCat
                    : '● ' + visibleList.length + (visibleList.length === 1 ? ' Fresh Pick' : ' Fresh Picks');
            }
            var recTitleEl = document.getElementById('recommendedTitle');
            if (recTitleEl) {
                recTitleEl.textContent = topAffinityCat
                    ? 'Recommended For You — ' + topAffinityCat
                    : recTitles[Number(window.dtRefreshSeed || 0) % recTitles.length];
            }
            var recCandidates = visibleList.slice().sort(function (a, b) {
                var aAff = calcAffinity(a) + dtFeedJitter(a.id, 37) * 2.2;
                var bAff = calcAffinity(b) + dtFeedJitter(b.id, 37) * 2.2;
                return bAff - aAff || Number(b.id) - Number(a.id);
            });
            recGrid.innerHTML = recCandidates
                .slice(0, 16)
                .map(function (p) {
                    var cLow = String(p.category_name || p.category || '')
                        .trim()
                        .toLowerCase();
                    var sLow = String(p.subcategory || p.sub_category || '')
                        .trim()
                        .toLowerCase();
                    var lbl = 'Curated Pick';
                    var kind = 'curated';
                    if ((sLow && affinitySubs[sLow] >= 3) || (cLow && affinityCats[cLow] >= 3)) {
                        lbl = 'Picked For You';
                        kind = 'affinity';
                    } else if (p.is_new_arrival || /new/i.test(String(p.badge || ''))) {
                        lbl = 'New Arrival';
                        kind = 'new';
                    } else if (p.is_bestseller) {
                        lbl = 'Best Seller';
                        kind = 'best';
                    } else if (p.is_featured) {
                        lbl = 'Featured';
                        kind = 'featured';
                    } else if (Number(p.rating || 0) >= 4.5) {
                        lbl = 'Top Rated';
                        kind = 'rated';
                    } else if (Number(p.discount || 0) > 0) {
                        lbl = Math.round(Number(p.discount)) + '% Off';
                        kind = 'deal';
                    }
                    return (
                        '<article class="rec-card" data-category="' +
                        escHomeAttr(p.category_name || p.category || '') +
                        '" data-product-id="' +
                        escHomeAttr(p.id) +
                        '">' +
                        buildHomeRecCardInnerHtml(p, lbl, kind) +
                        '</article>'
                    );
                })
                .join('');
            markFreshGrid(recGrid);
            if (typeof syncRecFilterPills === 'function') syncRecFilterPills();
            if (typeof syncRecScrollbar === 'function') syncRecScrollbar();
        }
        var recCountEl = document.getElementById('recAllPicksCount');
        if (recCountEl) recCountEl.textContent = String(visibleList.length);

        // Keep Recently Viewed synced with live D1 prices/photos/titles/stock
        if (typeof renderRecentlyViewed === 'function') renderRecentlyViewed();

        // Live hydrate "Shop By Category" rail strictly from real D1 Subcategories
        if (typeof window.hydrateHomeSubcategoryRail === 'function') {
            window.hydrateHomeSubcategoryRail(visibleList);
        }

        // Live hydrate the 4 hero Quick Access Bento cards from real D1 /api/products.php data
        var qShopSub = document.getElementById('quickShopSub');
        var qWholesaleSub = document.getElementById('quickWholesaleSub');
        var qOffersBadge = document.getElementById('quickOffersBadge');
        var qOffersSub = document.getElementById('quickOffersSub');
        var totalLive = visibleList.length;
        if (qShopSub) {
            qShopSub.textContent =
                totalLive > 0 ? totalLive + (totalLive === 1 ? ' Live Design' : ' Live Designs') : 'Latest Ethnic Wear';
        }
        var minPrice = Infinity;
        var maxDisc = 0;
        var liveDeals = 0;
        visibleList.forEach(function (p) {
            var pr = Number(p.effective_price ?? p.effective_customer_price ?? p.price ?? 0);
            var mrp = p.show_sale === false ? 0 : Number(p.old_price || 0);
            var d = mrp > pr && pr > 0 ? Math.round(((mrp - pr) / mrp) * 100) : Number(p.discount || 0);
            if (pr > 0 && pr < minPrice) minPrice = pr;
            if (d > maxDisc) maxDisc = d;
            if (d > 0) liveDeals++;
        });
        if (qWholesaleSub) {
            qWholesaleSub.textContent =
                minPrice < Infinity
                    ? 'From ₹' + Math.round(minPrice).toLocaleString('en-IN') + ' Direct'
                    : 'Bulk Lots & Slab Rates';
        }
        if (qOffersBadge) {
            qOffersBadge.textContent = maxDisc > 0 ? 'Save Up to ' + maxDisc + '%' : 'Atelier Deals';
        }
        if (qOffersSub) {
            qOffersSub.textContent =
                liveDeals > 0
                    ? liveDeals + (liveDeals === 1 ? ' Flash Deal Live' : ' Flash Deals Live')
                    : 'Explore Seasonal Picks';
        }

        // Sync #homeReelsTrack (STRICTLY real playable videos/embeds only — photo-only products NEVER become reels!)
        var rTrack = document.getElementById('homeReelsTrack');
        var rSec = document.getElementById('section-reels');
        if (rTrack) {
            var isRealReelSrc = function (item, allowRelative) {
                if (!item) return '';
                var s =
                    typeof item === 'string'
                        ? item.trim()
                        : String(item.src || item.url || item.video || item.embed || item.link || '').trim();
                if (!s || /^(null|undefined|none|false|\[\]|\{\})$/i.test(s)) return '';
                if (/no-image/i.test(s)) return '';
                if (/\.(jpe?g|png|webp|gif|svg|avif|bmp|ico)(\?|#|$)/i.test(s)) return '';
                var ok = allowRelative ? /^(\/|https?:\/\/|data:video\/)/i.test(s) : /^https?:\/\//i.test(s);
                return ok ? s : '';
            };
            var getFirstVideoUrl = function (prod) {
                if (!prod) return '';
                var cands = [];
                if (Array.isArray(prod.videos)) cands = cands.concat(prod.videos);
                if (prod.video) cands.push(prod.video);
                for (var i = 0; i < cands.length; i++) {
                    var ok = isRealReelSrc(cands[i], true);
                    if (ok) return ok;
                }
                return '';
            };
            var getFirstEmbedUrl = function (prod) {
                if (!prod) return '';
                var cands = [];
                if (Array.isArray(prod.embeds)) cands = cands.concat(prod.embeds);
                if (Array.isArray(prod.embed_links)) cands = cands.concat(prod.embed_links);
                if (prod.embed) cands.push(prod.embed);
                for (var i = 0; i < cands.length; i++) {
                    var ok = isRealReelSrc(cands[i], false);
                    if (ok) return ok;
                }
                return '';
            };
            var isDirectVideoFile = function (url) {
                return /\.(mp4|webm|mov|m4v|ogv|ogg)(\?|#|$)|^data:video\//i.test(String(url || ''));
            };
            var reelPool = visibleList
                .filter(function (p) {
                    return getFirstVideoUrl(p) !== '' || getFirstEmbedUrl(p) !== '';
                })
                .sort(function (a, b) {
                    var rA = calcAffinity(a) + dtFeedJitter(a.id, 53) * 4;
                    var rB = calcAffinity(b) + dtFeedJitter(b.id, 53) * 4;
                    return rB - rA || Number(b.id) - Number(a.id);
                })
                .slice(0, 12);

            if (reelPool.length === 0) {
                rTrack.innerHTML = '';
                if (rSec) rSec.style.display = 'none';
            } else {
                if (rSec) rSec.style.display = '';
                rTrack.innerHTML = reelPool
                    .map(function (rp) {
                        var pid = Number(rp.id || 0);
                        var rImg =
                            rp.primary_image ||
                            rp.image ||
                            (Array.isArray(rp.images) && rp.images[0]) ||
                            '/assets/images/no-image.svg';
                        var vidUrl = getFirstVideoUrl(rp);
                        var useVideoCover = vidUrl !== '' && isDirectVideoFile(vidUrl);
                        var rName = String(rp.name || rp.title || "DT Brand's Attire").trim();
                        var rMeta = String(rp.fabric || rp.category_name || rp.category || '').trim();
                        var rPrice = Number(rp.effective_price ?? rp.effective_customer_price ?? rp.price ?? 0);
                        var rReviews = Number(rp.reviews_count || 0);
                        var noImg = rImg === '/assets/images/no-image.svg';
                        var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
                        var isLowNet = Boolean(
                            conn && (conn.saveData || /^(slow-2g|2g|3g)$/i.test(String(conn.effectiveType || '')))
                        );
                        var coverHtml = useVideoCover
                            ? '<video data-src="' +
                              escHomeAttr(vidUrl) +
                              '" class="reel-img reel-cover-video" muted playsinline webkit-playsinline loop preload="' +
                              (isLowNet ? 'none' : 'metadata') +
                              '" disablepictureinpicture style="background:#0f0d0a;"></video>'
                            : '<img src="' +
                              escHomeAttr(rImg) +
                              '" alt="' +
                              escHomeAttr(rName) +
                              '" class="reel-img" loading="lazy" decoding="async" fetchpriority="low" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';"' +
                              (noImg ? ' style="opacity:.45;"' : '') +
                              ' />';
                        return (
                            '<div class="home-reel-card" data-product-id="' +
                            escHomeAttr(pid) +
                            '" onclick="if(typeof window.openReelByProductId===\'function\'){window.openReelByProductId(' +
                            pid +
                            ');}else if(typeof window.openReelsModal===\'function\'){window.openReelsModal(0);}" role="button" tabindex="0">' +
                            '<div class="reel-media-box">' +
                            coverHtml +
                            '<div class="reel-top-bar">' +
                            '<span class="reel-live-tag"><span class="reel-pulse-dot"></span>' +
                            (useVideoCover ? 'VIDEO' : 'LIVE VIDEO') +
                            '</span>' +
                            (rReviews > 0
                                ? '<span class="reel-views-pill"><svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>' +
                                  rReviews.toLocaleString('en-IN') +
                                  '</span>'
                                : '') +
                            '</div>' +
                            '<div class="reel-center-play"><div class="reel-play-btn"><svg viewBox="0 0 24 24" class="reel-play-svg"><polygon points="6 3 20 12 6 21 6 3"></polygon></svg></div></div>' +
                            '<div class="reel-info-overlay">' +
                            '<h4 class="reel-title">' +
                            escHomeAttr(rName) +
                            '</h4>' +
                            '<div class="reel-meta-row">' +
                            (rMeta ? '<span class="reel-fabric">' + escHomeAttr(rMeta) + '</span>' : '') +
                            '<span class="reel-price">' +
                            (rPrice > 0 ? '₹' + Math.round(rPrice).toLocaleString('en-IN') : 'Price on request') +
                            '</span>' +
                            '</div></div></div></div>'
                        );
                    })
                    .join('');

                // Adaptive Lazy-Stream + Auto-play: ONLY attach video src & play when actually visible (massive low-internet boost!)
                if (typeof IntersectionObserver !== 'undefined') {
                    if (window._dtReelCoverObserver) {
                        try {
                            window._dtReelCoverObserver.disconnect();
                        } catch {}
                    }
                    var _conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
                    var _verySlowNet = Boolean(
                        _conn && (_conn.saveData || /^(slow-2g|2g)$/i.test(String(_conn.effectiveType || '')))
                    );
                    window._dtReelCoverObserver = new IntersectionObserver(
                        function (entries) {
                            entries.forEach(function (ent) {
                                var v = ent.target;
                                if (ent.isIntersecting) {
                                    if (!v.getAttribute('src') && v.dataset.src) {
                                        v.setAttribute('src', v.dataset.src);
                                        v.setAttribute('preload', _verySlowNet ? 'metadata' : 'auto');
                                        if (typeof v.load === 'function') v.load();
                                    }
                                    if (!_verySlowNet && ent.intersectionRatio >= 0.35) {
                                        var p = v.play && v.play();
                                        if (p && typeof p.catch === 'function') p.catch(function () {});
                                    }
                                } else if (v.pause) {
                                    v.pause();
                                }
                            });
                        },
                        { rootMargin: '160px 0px', threshold: [0, 0.35] }
                    );
                    rTrack.querySelectorAll('video.reel-cover-video').forEach(function (v) {
                        window._dtReelCoverObserver.observe(v);
                    });
                }
            }
            if (typeof window.syncReelsScrollbar === 'function') window.syncReelsScrollbar();
        }
    }

    var _lastHomeSyncSig = '';
    function fetchAndSyncHomeCatalog() {
        fetch('/api/products.php', { cache: 'no-store', credentials: 'same-origin' })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .then(function (res) {
                if (res && res.success && Array.isArray(res.products)) {
                    var sig = JSON.stringify(
                        res.products.map(function (p) {
                            return [
                                p.id,
                                p.title || p.name,
                                p.effective_price ?? p.price,
                                p.stock_qty,
                                p.status,
                                p.badge,
                                p.primary_image || p.image || '',
                                p.video || '',
                                Array.isArray(p.videos) ? p.videos.length : 0,
                                Array.isArray(p.embed_links || p.embeds) ? (p.embed_links || p.embeds).length : 0,
                                p.fabric || '',
                                p.category || p.category_name || '',
                            ];
                        })
                    );
                    if (sig !== _lastHomeSyncSig) {
                        _lastHomeSyncSig = sig;
                        syncHomeCatalogDom(res.products);
                    }
                }
            })
            .catch(function () {});
    }

    window.refreshDiscoveryFeed = function () {
        var btn = document.getElementById('recRefreshBtn');
        if (btn) {
            btn.classList.remove('is-spinning');
            void btn.offsetWidth;
            btn.classList.add('is-spinning');
            setTimeout(function () {
                btn.classList.remove('is-spinning');
            }, 650);
        }
        window.dtRefreshSeed = ((Date.now() & 0xfffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0 || 1;
        try {
            sessionStorage.setItem('dt_last_feed_seed', String(window.dtRefreshSeed));
        } catch (_e) {}
        var list = Array.isArray(window.allProducts) && window.allProducts.length ? window.allProducts : products;
        syncHomeCatalogDom(list);
        ['productsGrid', 'homeDealsGrid', 'recommendedGrid', 'homeReelsTrack'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.scrollTo({ left: 0, behavior: 'smooth' });
        });
        if (typeof window.showToast === 'function') window.showToast('Fresh picks shuffled for you', 'filter');
    };

    function bootHomeSyncAndSlider() {
        syncHomeCatalogDom(window.shopProductsData || products);
        fetchAndSyncHomeCatalog();
        initCoyuHeroVideoSlider();
    }

    window.addEventListener('dt:order-completed', fetchAndSyncHomeCatalog);
    document.addEventListener('visibilitychange', function () {
        if (!document.hidden) fetchAndSyncHomeCatalog();
    });
    if (typeof BroadcastChannel !== 'undefined') {
        try {
            var homeSyncCh = new BroadcastChannel('dt_catalog_live_sync');
            homeSyncCh.onmessage = function () {
                fetchAndSyncHomeCatalog();
            };
        } catch {
            /* ignore */
        }
    }
    setInterval(fetchAndSyncHomeCatalog, 20000);

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootHomeSyncAndSlider);
    } else {
        bootHomeSyncAndSlider();
    }
})();

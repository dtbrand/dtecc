(function () {
    'use strict';

    var mfOverlay = document.getElementById('mfOverlay');
    var mfBackdrop = document.getElementById('mfBackdrop');
    var mfHandle = document.getElementById('mfSheetHandle');
    var filterBtn = document.getElementById('filterBtn');
    var mfCloseBtn = document.getElementById('mfCloseBtn');
    var mfApplyBtn = document.getElementById('mfApplyBtn');
    var mfClearBtn = document.getElementById('mfClearBtn');

    function getMfBounds() {
        if (typeof window.dtGetPriceBounds === 'function') return window.dtGetPriceBounds();
        return { min: 0, max: 30000 };
    }

    function escapeMfHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    window.openMobileFilter = function () {
        if (!mfOverlay) return;
        if (typeof window.populateLiveMobileFilters === 'function') window.populateLiveMobileFilters();
        if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
        if (mfBackdrop) {
            mfBackdrop.classList.add('open');
            mfBackdrop.setAttribute('aria-hidden', 'false');
        }
        mfOverlay.style.transform = '';
        mfOverlay.classList.add('open');
        mfOverlay.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
        document.body.classList.add('mf-open');
        if (filterBtn) filterBtn.setAttribute('aria-expanded', 'true');
        var bFoot = document.getElementById('shopSmartBottomFooter');
        if (bFoot) bFoot.classList.add('is-hidden');
    };
    window.closeMobileFilter = function () {
        if (!mfOverlay) return;
        mfOverlay.style.transform = '';
        mfOverlay.classList.remove('open');
        mfOverlay.setAttribute('aria-hidden', 'true');
        if (mfBackdrop) {
            mfBackdrop.classList.remove('open');
            mfBackdrop.setAttribute('aria-hidden', 'true');
        }
        document.body.classList.remove('mf-open');
        if (typeof window.dtSyncBodyScrollLock === 'function') window.dtSyncBodyScrollLock();
        else document.body.style.overflow = '';
        if (filterBtn) filterBtn.setAttribute('aria-expanded', 'false');
        var bFoot = document.getElementById('shopSmartBottomFooter');
        if (bFoot) bFoot.classList.remove('is-hidden');
    };

    if (filterBtn) filterBtn.addEventListener('click', window.openMobileFilter);
    if (mfCloseBtn) mfCloseBtn.addEventListener('click', window.closeMobileFilter);
    if (mfBackdrop) mfBackdrop.addEventListener('click', window.closeMobileFilter);
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && mfOverlay && mfOverlay.classList.contains('open')) window.closeMobileFilter();
    });

    /* Touch drag-down on handle/topbar to dismiss half-page sheet */
    if (mfOverlay) {
        var dragStartY = 0;
        var draggingSheet = false;
        var dragZone = function (ev) {
            return ev.target && (ev.target.closest('#mfSheetHandle') || ev.target.closest('.mf-topbar'));
        };
        mfOverlay.addEventListener(
            'touchstart',
            function (ev) {
                if (!mfOverlay.classList.contains('open') || !dragZone(ev)) return;
                dragStartY = ev.touches[0].clientY;
                draggingSheet = true;
                mfOverlay.style.transition = 'none';
            },
            { passive: true }
        );
        mfOverlay.addEventListener(
            'touchmove',
            function (ev) {
                if (!draggingSheet) return;
                var delta = ev.touches[0].clientY - dragStartY;
                if (delta > 0) mfOverlay.style.transform = 'translateY(' + Math.min(delta, 420) + 'px)';
            },
            { passive: true }
        );
        mfOverlay.addEventListener('touchend', function (ev) {
            if (!draggingSheet) return;
            draggingSheet = false;
            mfOverlay.style.transition = '';
            var endY = ev.changedTouches && ev.changedTouches[0] ? ev.changedTouches[0].clientY : dragStartY;
            if (endY - dragStartY > 75) {
                window.closeMobileFilter();
            } else {
                mfOverlay.style.transform = '';
            }
        });
    }

    if (mfApplyBtn) {
        mfApplyBtn.addEventListener('click', function () {
            window.closeMobileFilter();
            if (typeof showToast === 'function') showToast('Filters applied', 'filter');
        });
    }

    if (mfClearBtn) {
        mfClearBtn.addEventListener('click', function () {
            var b = getMfBounds();
            window.masterFilterState = {
                category: 'All',
                searchQuery: (window.masterFilterState && window.masterFilterState.searchQuery) || '',
                colors: [],
                sizes: [],
                subcategories: [],
                fabrics: [],
                minPrice: b.min,
                maxPrice: b.max,
                minDiscount: 0,
                availability: [],
                sortBy: (window.masterFilterState && window.masterFilterState.sortBy) || 'recommended',
            };
            if (typeof window.renderSubCategories === 'function') window.renderSubCategories('All');
            document.querySelectorAll('.main-cat-tab').forEach(function (t) {
                var tCat = (t.dataset.cat || '').toLowerCase();
                var isMatch = tCat === 'all' || tCat === '';
                t.classList.toggle('active', isMatch);
                if (isMatch) t.setAttribute('aria-current', 'page');
                else t.removeAttribute('aria-current');
            });
            if (typeof window.applyMasterFilters === 'function') window.applyMasterFilters();
            window.syncMobileFilterUI();
        });
    }

    /* Tab switching (delegated) */
    if (mfOverlay) {
        mfOverlay.addEventListener('click', function (ev) {
            var tab = ev.target.closest('.mf-tab');
            if (tab) {
                mfOverlay.querySelectorAll('.mf-tab').forEach(function (t) {
                    t.classList.remove('active');
                });
                mfOverlay.querySelectorAll('.mf-panel').forEach(function (p) {
                    p.classList.remove('active');
                });
                tab.classList.add('active');
                var panel = document.getElementById('mf-panel-' + tab.dataset.tab);
                if (panel) panel.classList.add('active');
                return;
            }

            /* Removable active chip inside sheet */
            var rmBtn = ev.target.closest('.mf-active-chip-rm');
            if (rmBtn) {
                var rType = rmBtn.dataset.rmType || '';
                var rVal = rmBtn.dataset.rmVal || '';
                if (typeof window.removeFilterTag === 'function') {
                    window.removeFilterTag(rType, rVal);
                }
                return;
            }

            /* Dynamic Chip Selection (delegated for live DB rebuilds) */
            var chip = ev.target.closest('.mf-chip');
            if (chip) {
                var type = chip.dataset.mfType;
                var val = chip.dataset.mfVal;
                var st = window.masterFilterState;
                if (!st) return;

                if (type === 'category') {
                    if (typeof window.filterByBanner === 'function') {
                        window.filterByBanner(val || 'All');
                    } else {
                        st.category = val;
                        st.subcategories = [];
                        st.fabrics = [];
                        if (typeof window.renderSubCategories === 'function') window.renderSubCategories(val);
                        if (typeof window.applyMasterFilters === 'function') window.applyMasterFilters();
                    }
                    window.syncMobileFilterUI();
                    return;
                } else if (type === 'size') {
                    var sIdx = st.sizes.indexOf(val);
                    if (sIdx === -1) st.sizes.push(val);
                    else st.sizes.splice(sIdx, 1);
                } else if (type === 'fabric') {
                    var fIdx = st.fabrics.indexOf(val);
                    if (fIdx === -1) st.fabrics.push(val);
                    else st.fabrics.splice(fIdx, 1);
                } else if (type === 'discount') {
                    var dVal = parseInt(val, 10) || 0;
                    st.minDiscount = st.minDiscount === dVal ? 0 : dVal;
                } else if (type === 'availability') {
                    var aIdx = st.availability.indexOf(val);
                    if (aIdx === -1) st.availability.push(val);
                    else st.availability.splice(aIdx, 1);
                }

                if (typeof window.applyMasterFilters === 'function') window.applyMasterFilters();
                window.syncMobileFilterUI();
                return;
            }

            /* Dynamic Swatch Selection (delegated) */
            var swItem = ev.target.closest('.mf-swatch-item');
            if (swItem) {
                var cVal = swItem.dataset.mfVal;
                var cst = window.masterFilterState;
                if (!cst || !cVal) return;
                var cIdx = cst.colors.indexOf(cVal);
                if (cIdx === -1) cst.colors.push(cVal);
                else cst.colors.splice(cIdx, 1);
                if (typeof window.applyMasterFilters === 'function') window.applyMasterFilters();
                window.syncMobileFilterUI();
                return;
            }

            /* Dynamic Price Preset Selection (delegated) */
            var preset = ev.target.closest('.price-preset-chip');
            if (preset && window.masterFilterState) {
                var pMin = parseInt(preset.dataset.min, 10);
                var pMax = parseInt(preset.dataset.max, 10);
                var bounds = getMfBounds();
                if (!isNaN(pMin) && !isNaN(pMax)) {
                    if (window.masterFilterState.minPrice === pMin && window.masterFilterState.maxPrice === pMax) {
                        window.masterFilterState.minPrice = bounds.min;
                        window.masterFilterState.maxPrice = bounds.max;
                    } else {
                        window.masterFilterState.minPrice = pMin;
                        window.masterFilterState.maxPrice = pMax;
                    }
                    var dMin = document.getElementById('sfPriceMin');
                    var dMax = document.getElementById('sfPriceMax');
                    if (dMin && dMax) {
                        dMin.value = window.masterFilterState.minPrice;
                        dMax.value = window.masterFilterState.maxPrice;
                    }
                    if (typeof window.applyMasterFilters === 'function') window.applyMasterFilters();
                    window.syncMobileFilterUI();
                }
            }
        });
    }

    /* Price Sliders */
    var mfRangeMin = document.getElementById('mfPriceMin');
    var mfRangeMax = document.getElementById('mfPriceMax');
    var mfMinLbl = document.getElementById('mfPriceMinLbl');
    var mfMaxLbl = document.getElementById('mfPriceMaxLbl');
    var mfFill = document.getElementById('mfRangeFill');

    function updateMfRange() {
        if (!mfRangeMin || !mfRangeMax) return;
        var mn = parseInt(mfRangeMin.value, 10);
        var mx = parseInt(mfRangeMax.value, 10);
        var lo = parseInt(mfRangeMin.min, 10);
        var hi = parseInt(mfRangeMin.max, 10);
        var span = Math.max(1, hi - lo);
        var minGap =
            span >= 1000 ? Math.min(500, Math.round(span / 10 / 100) * 100 || 100) : Math.max(50, Math.round(span / 5));

        if (mn > mx - minGap) {
            if (this === mfRangeMin) mn = Math.max(lo, mx - minGap);
            else mx = Math.min(hi, mn + minGap);
            mfRangeMin.value = mn;
            mfRangeMax.value = mx;
        }

        if (mfFill) {
            mfFill.style.left = ((mn - lo) / span) * 100 + '%';
            mfFill.style.right = 100 - ((mx - lo) / span) * 100 + '%';
        }
        if (mfMinLbl) mfMinLbl.textContent = '₹' + mn.toLocaleString('en-IN');
        if (mfMaxLbl) mfMaxLbl.textContent = '₹' + mx.toLocaleString('en-IN');

        if (window.masterFilterState) {
            window.masterFilterState.minPrice = mn;
            window.masterFilterState.maxPrice = mx;
            if (typeof window.applyMasterFilters === 'function') window.applyMasterFilters();
            window.syncMobileFilterUI();
        }
    }

    if (mfRangeMin && mfRangeMax) {
        mfRangeMin.addEventListener('input', updateMfRange);
        mfRangeMax.addEventListener('input', updateMfRange);
    }

    /* Synchronize Mobile UI with Master State */
    window.syncMobileFilterUI = function () {
        var st = window.masterFilterState;
        if (!st) return;
        var bounds = getMfBounds();
        var priceActive = st.minPrice > bounds.min || st.maxPrice < bounds.max;

        var catCount = st.category && st.category !== 'All' ? 1 : 0;
        var priceCount = priceActive ? 1 : 0;
        var colCount = (st.colors || []).length;
        var sizeCount = (st.sizes || []).length;
        var fabCount = (st.fabrics || []).length;
        var discCount = st.minDiscount > 0 ? 1 : 0;
        var avCount = (st.availability || []).length;
        var totalActive = catCount + priceCount + colCount + sizeCount + fabCount + discCount + avCount;

        var mfBadge = document.getElementById('mfActiveBadge');
        if (mfBadge) {
            mfBadge.style.display = totalActive > 0 ? 'inline-flex' : 'none';
            mfBadge.textContent = totalActive;
        }

        var filterBtn = document.getElementById('filterBtn');
        if (filterBtn) filterBtn.classList.toggle('has-active', totalActive > 0);

        // Mobile Chips state
        document.querySelectorAll('#mfOverlay .mf-chip').forEach(function (chip) {
            var type = chip.dataset.mfType;
            var val = chip.dataset.mfVal;
            var isActive = false;
            if (type === 'category')
                isActive = String(st.category || 'All').toLowerCase() === String(val || '').toLowerCase();
            if (type === 'size') isActive = (st.sizes || []).indexOf(val) !== -1;
            if (type === 'fabric') isActive = (st.fabrics || []).indexOf(val) !== -1;
            if (type === 'discount') isActive = st.minDiscount === parseInt(val, 10);
            if (type === 'availability') isActive = (st.availability || []).indexOf(val) !== -1;
            chip.classList.toggle('active', isActive);
            chip.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });

        // Mobile Swatches state
        document.querySelectorAll('#mfOverlay .mf-swatch-item').forEach(function (sw) {
            var val = sw.dataset.mfVal;
            var isActive = (st.colors || []).indexOf(val) !== -1;
            sw.classList.toggle('active', isActive);
            sw.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });

        // Price preset chips state
        document.querySelectorAll('#mfOverlay .price-preset-chip').forEach(function (pChip) {
            var cMin = parseInt(pChip.dataset.min, 10);
            var cMax = parseInt(pChip.dataset.max, 10);
            pChip.classList.toggle('active', st.minPrice === cMin && st.maxPrice === cMax && priceActive);
        });

        // Sync Sliders
        if (mfRangeMin && mfRangeMax) {
            var lo = parseInt(mfRangeMin.min, 10);
            var hi = parseInt(mfRangeMin.max, 10);
            var span = Math.max(1, hi - lo);
            var curMin = Math.max(lo, Math.min(hi, Number(st.minPrice)));
            var curMax = Math.max(lo, Math.min(hi, Number(st.maxPrice)));
            mfRangeMin.value = curMin;
            mfRangeMax.value = curMax;
            if (mfFill) {
                mfFill.style.left = ((curMin - lo) / span) * 100 + '%';
                mfFill.style.right = 100 - ((curMax - lo) / span) * 100 + '%';
            }
            if (mfMinLbl) mfMinLbl.textContent = '₹' + Math.round(curMin).toLocaleString('en-IN');
            if (mfMaxLbl) mfMaxLbl.textContent = '₹' + Math.round(curMax).toLocaleString('en-IN');
        }

        // Per-tab active count pills & dots
        updateTabDot('category', catCount);
        updateTabDot('price', priceCount);
        updateTabDot('colour', colCount);
        updateTabDot('size', sizeCount);
        updateTabDot('fabric', fabCount);
        updateTabDot('discount', discCount);
        updateTabDot('availability', avCount);

        // Active removable chips strip inside the sheet
        var strip = document.getElementById('mfActiveStrip');
        if (strip) {
            var pills = [];
            if (catCount) pills.push({ label: st.category, type: 'category', val: st.category });
            if (priceActive)
                pills.push({
                    label:
                        '₹' +
                        Math.round(st.minPrice).toLocaleString('en-IN') +
                        '–₹' +
                        Math.round(st.maxPrice).toLocaleString('en-IN'),
                    type: 'price',
                    val: '',
                });
            (st.colors || []).forEach(function (c) {
                pills.push({ label: c, type: 'color', val: c });
            });
            (st.sizes || []).forEach(function (s) {
                pills.push({ label: s, type: 'size', val: s });
            });
            (st.fabrics || []).forEach(function (f) {
                pills.push({ label: f, type: 'fabric', val: f });
            });
            if (discCount) pills.push({ label: st.minDiscount + '%+ Off', type: 'discount', val: '' });
            (st.availability || []).forEach(function (a) {
                pills.push({ label: a === 'Has Video' ? 'Has Reel' : a, type: 'availability', val: a });
            });

            if (pills.length > 0) {
                strip.style.display = 'flex';
                strip.innerHTML = pills
                    .map(function (p) {
                        return (
                            '<span class="mf-active-chip">' +
                            escapeMfHtml(p.label) +
                            '<button type="button" class="mf-active-chip-rm" data-rm-type="' +
                            escapeMfHtml(p.type) +
                            '" data-rm-val="' +
                            escapeMfHtml(p.val) +
                            '" aria-label="Remove ' +
                            escapeMfHtml(p.label) +
                            '">×</button></span>'
                        );
                    })
                    .join('');
            } else {
                strip.style.display = 'none';
                strip.innerHTML = '';
            }
        }
    };

    function updateTabDot(tabName, count) {
        var n = typeof count === 'number' ? count : count ? 1 : 0;
        var tab = document.querySelector('.mf-tab[data-tab="' + tabName + '"]');
        if (tab) {
            tab.classList.toggle('has-selection', n > 0);
            var cnt = tab.querySelector('.mf-tab-count');
            if (cnt) {
                cnt.textContent = n > 0 ? String(n) : '';
                cnt.style.display = n > 0 ? 'inline-flex' : 'none';
            }
        }
    }

    /* ─── Sort Sheet ─────────────────────── */
    var sortOverlay = document.getElementById('sortOverlay');
    var sortSheet = document.getElementById('sortSheet');
    var sortBtn = document.getElementById('sortBtn');
    var sortCloseBtn = document.getElementById('sortCloseBtn');

    window.openSort = function () {
        if (!sortSheet || !sortOverlay) return;
        sortSheet.classList.add('open');
        sortOverlay.classList.add('open');
        sortOverlay.setAttribute('aria-hidden', 'false');
        sortSheet.setAttribute('aria-hidden', 'false');
        if (sortBtn) sortBtn.setAttribute('aria-expanded', 'true');
        document.body.style.overflow = 'hidden';
        document.body.classList.add('sort-open');
        var bFoot = document.getElementById('shopSmartBottomFooter');
        if (bFoot) bFoot.classList.add('is-hidden');
    };
    window.closeSort = function () {
        if (!sortSheet || !sortOverlay) return;
        sortSheet.classList.remove('open');
        sortOverlay.classList.remove('open');
        sortOverlay.setAttribute('aria-hidden', 'true');
        sortSheet.setAttribute('aria-hidden', 'true');
        if (sortBtn) sortBtn.setAttribute('aria-expanded', 'false');
        document.body.classList.remove('sort-open');
        if (typeof window.dtSyncBodyScrollLock === 'function') window.dtSyncBodyScrollLock();
        else document.body.style.overflow = '';
        var bFoot = document.getElementById('shopSmartBottomFooter');
        if (bFoot) bFoot.classList.remove('is-hidden');
    };

    if (sortBtn) sortBtn.addEventListener('click', window.openSort);
    if (sortCloseBtn) sortCloseBtn.addEventListener('click', window.closeSort);
    if (sortOverlay) sortOverlay.addEventListener('click', window.closeSort);

    var sortOptions = document.querySelectorAll('.sort-option');
    sortOptions.forEach(function (opt) {
        function pick() {
            sortOptions.forEach(function (o) {
                o.classList.remove('active');
                o.setAttribute('aria-checked', 'false');
            });
            opt.classList.add('active');
            opt.setAttribute('aria-checked', 'true');
            if (window.masterFilterState) {
                window.masterFilterState.sortBy = opt.dataset.sort;
                var ptbSort = document.getElementById('ptbSortSelect');
                if (ptbSort) ptbSort.value = opt.dataset.sort;
                if (typeof window.applyMasterFilters === 'function') window.applyMasterFilters();
            }
            setTimeout(window.closeSort, 240);
        }
        opt.addEventListener('click', pick);
        opt.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                pick();
            }
        });
    });

    /* ─── More Sheet ─────────────────────── */
    var moreOverlay = document.getElementById('moreOverlay');
    var addSheet = document.getElementById('addSheet');
    var addBtn = document.getElementById('addBtn');
    var addCloseBtn = document.getElementById('addCloseBtn');

    window.openMore = function () {
        if (!addSheet || !moreOverlay) return;
        if (typeof syncMobileMoreAccountState === 'function') syncMobileMoreAccountState();
        addSheet.classList.add('open');
        moreOverlay.classList.add('open');
        moreOverlay.setAttribute('aria-hidden', 'false');
        addSheet.setAttribute('aria-hidden', 'false');
        if (addBtn) addBtn.setAttribute('aria-expanded', 'true');
        document.body.style.overflow = 'hidden';
        document.body.classList.add('more-open');
        var bFoot = document.getElementById('shopSmartBottomFooter');
        if (bFoot) bFoot.classList.add('is-hidden');
    };
    window.closeMore = function () {
        if (!addSheet || !moreOverlay) return;
        addSheet.classList.remove('open');
        moreOverlay.classList.remove('open');
        moreOverlay.setAttribute('aria-hidden', 'true');
        addSheet.setAttribute('aria-hidden', 'true');
        if (addBtn) addBtn.setAttribute('aria-expanded', 'false');
        document.body.classList.remove('more-open');
        if (typeof window.dtSyncBodyScrollLock === 'function') window.dtSyncBodyScrollLock();
        else document.body.style.overflow = '';
        var bFoot = document.getElementById('shopSmartBottomFooter');
        if (bFoot) bFoot.classList.remove('is-hidden');
    };

    if (addBtn) addBtn.addEventListener('click', window.openMore);
    if (addCloseBtn) addCloseBtn.addEventListener('click', window.closeMore);
    if (moreOverlay) moreOverlay.addEventListener('click', window.closeMore);

    var accountItem = document.getElementById('moreAccountAction');
    var logoutItem = document.getElementById('moreLogoutAction');
    var loginItem = document.getElementById('moreLoginAction');
    var registerItem = document.getElementById('moreRegisterAction');
    var cartItem = document.getElementById('moreCartAction');
    var wishItem = document.getElementById('moreWishlistAction');
    var shareItem = document.getElementById('moreShareAction');
    var adviceItem = document.getElementById('moreAdviceAction');

    function syncMobileMoreAccountState() {
        var user = window.DT_CURRENT_USER && window.DT_CURRENT_USER.id ? window.DT_CURRENT_USER : null;
        if (!user) {
            try {
                var userRaw = localStorage.getItem('dtbrands_user');
                if (userRaw) user = JSON.parse(userRaw);
            } catch (e) {
                user = null;
            }
        }
        var accountLabel = document.getElementById('moreAccountLabel');
        var accountSub = document.getElementById('moreAccountSub');

        if (user) {
            var rLabel = user.role || user.type || 'Customer';
            rLabel = String(rLabel).charAt(0).toUpperCase() + String(rLabel).slice(1);
            if (accountLabel) accountLabel.textContent = `${user.name || 'My Account'}`;
            if (accountSub) accountSub.textContent = `Role: ${rLabel} • View Profile & Orders`;

            if (accountItem) accountItem.style.display = 'flex';
            if (logoutItem) logoutItem.style.display = 'flex';
            if (loginItem) loginItem.style.display = 'none';
            if (registerItem) registerItem.style.display = 'none';
        } else {
            if (accountItem) accountItem.style.display = 'none';
            if (logoutItem) logoutItem.style.display = 'none';
            if (loginItem) loginItem.style.display = 'flex';
            if (registerItem) registerItem.style.display = 'flex';
        }
    }

    function openMore() {
        if (typeof window.openMore === 'function') window.openMore();
    }

    if (accountItem)
        accountItem.addEventListener('click', function () {
            closeMore();
            window.location.href = '/account.php';
        });
    if (logoutItem)
        logoutItem.addEventListener('click', function () {
            closeMore();
            try {
                localStorage.removeItem('dtbrands_user');
            } catch (e) {}
            window.location.href = '/logout.php?redirect=' + encodeURIComponent('/account.php?tab=login&logged_out=1');
        });
    if (loginItem)
        loginItem.addEventListener('click', function () {
            closeMore();
            window.location.href = '/account.php?tab=login';
        });
    if (registerItem)
        registerItem.addEventListener('click', function () {
            closeMore();
            window.location.href = '/account.php?tab=register';
        });

    if (cartItem)
        cartItem.addEventListener('click', function () {
            closeMore();
            if (typeof window.openCartDrawer === 'function') window.openCartDrawer();
        });
    if (wishItem)
        wishItem.addEventListener('click', function () {
            closeMore();
            if (typeof window.openWishlistDrawer === 'function') window.openWishlistDrawer();
        });
    if (shareItem)
        shareItem.addEventListener('click', function () {
            closeMore();
            if (typeof window.showToast === 'function') window.showToast('Page link copied to clipboard successfully.');
        });
    if (adviceItem)
        adviceItem.addEventListener('click', function () {
            closeMore();
            window.open(
                'https://api.whatsapp.com/send?phone=917046363528&text=Hi%2C%20I%20would%20like%20styling%20advice%20for%20ethnic%20wear',
                '_blank'
            );
        });

    function syncShopBottomFooterBadges() {
        try {
            var wish = JSON.parse(localStorage.getItem('dtbrands_wishlist') || '[]');
            var wBadge = document.getElementById('shopSmartWishlistBadge');
            if (wBadge) {
                var count = Array.isArray(wish) ? wish.length : 0;
                wBadge.textContent = count;
                wBadge.style.display = count > 0 ? 'flex' : 'none';
            }
        } catch (e) {}
    }

    syncShopBottomFooterBadges();
    window.addEventListener('storage', syncShopBottomFooterBadges);
    document.addEventListener('DOMContentLoaded', syncShopBottomFooterBadges);

    syncMobileMoreAccountState();
    window.addEventListener('storage', syncMobileMoreAccountState);

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            closeSort();
            closeMore();
            closeMobileFilter();
        }
    });
})();

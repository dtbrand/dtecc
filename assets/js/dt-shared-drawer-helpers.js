/* Global Cart & Wishlist Drawer Fallback Helpers (never clobber Shared drawer controllers) */
if (typeof window.openCartDrawer !== 'function') {
    window.openCartDrawer = function () {
        var modal = document.getElementById('cartDrawerModal');
        if (modal) {
            modal.classList.add('active');
            modal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
        }
    };
}
if (typeof window.closeCartDrawer !== 'function') {
    window.closeCartDrawer = function () {
        var modal = document.getElementById('cartDrawerModal');
        if (modal) {
            modal.classList.remove('active');
            modal.setAttribute('aria-hidden', 'true');
            if (typeof window.dtSyncBodyScrollLock === 'function') window.dtSyncBodyScrollLock();
            else document.body.style.overflow = '';
        }
    };
}
if (typeof window.openWishlistDrawer !== 'function') {
    window.openWishlistDrawer = function () {
        var modal = document.getElementById('wishlistDrawerModal');
        if (modal) {
            modal.classList.add('active');
            modal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
        }
    };
}
if (typeof window.closeWishlistDrawer !== 'function') {
    window.closeWishlistDrawer = function () {
        var modal = document.getElementById('wishlistDrawerModal');
        if (modal) {
            modal.classList.remove('active');
            modal.setAttribute('aria-hidden', 'true');
            if (typeof window.dtSyncBodyScrollLock === 'function') window.dtSyncBodyScrollLock();
            else document.body.style.overflow = '';
        }
    };
}

(function () {
    /* Header reference (unified hysteresis scroll engine runs below) */
    var header = document.getElementById('shopHeader');

    /* Desktop Search Elements */
    var searchInput = document.getElementById('searchInput');
    var searchCat = document.getElementById('searchCatSelect');
    var searchClear = document.getElementById('searchClearBtn');
    var searchSubmit = document.getElementById('searchSubmitBtn');
    var suggDropdown = document.getElementById('searchSuggestionsDropdown');

    /* Mobile Search Elements */
    var mobileSearchBtn = document.getElementById('mobileSearchTriggerBtn');
    var mobileSearchClose = document.getElementById('mobileSearchHeaderCloseBtn');
    var mobileSearchInput = document.getElementById('mobileSearchInput');
    var mobileSearchClear = document.getElementById('mobileSearchClearBtn');
    var mobileSearchSubmit = document.getElementById('mobileSearchSubmitIconBtn');
    var mobileSuggDropdown = document.getElementById('mobileSearchSuggestionsDropdown');
    var mobileSuggContent = document.getElementById('mobileSuggContentBody');

    var searchDebounceTimer = null;
    var currentMobileCat = 'All';

    function performSearch(source, isSubmit) {
        var query = '';
        if (source === 'mobile' && mobileSearchInput) {
            query = mobileSearchInput.value.trim();
            if (searchInput) searchInput.value = query;
        } else if (searchInput) {
            query = searchInput.value.trim();
            if (mobileSearchInput) mobileSearchInput.value = query;
        }

        var cat = searchCat ? searchCat.value : 'All';

        /* Toggle Clear buttons */
        if (searchClear) searchClear.style.display = query.length > 0 ? 'flex' : 'none';
        if (mobileSearchClear) mobileSearchClear.style.display = query.length > 0 ? 'flex' : 'none';

        if (typeof window.applyMasterFilters === 'function') {
            if (!window.masterFilterState) {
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
                    searchQuery: '',
                };
            }
            if (cat && cat !== 'All') {
                window.masterFilterState.category = cat;
            } else if (cat === 'All' && isSubmit) {
                window.masterFilterState.category = 'All';
            }
            window.masterFilterState.searchQuery = query;
            window.applyMasterFilters();

            if (isSubmit) {
                var grid = document.getElementById('productsGrid') || document.querySelector('.products-section');
                if (grid) {
                    var offset = grid.getBoundingClientRect().top + window.pageYOffset - 110;
                    window.scrollTo({ top: Math.max(0, offset), behavior: 'smooth' });
                }
            }
        } else if (isSubmit) {
            var targetUrl = '/shop.php?search=' + encodeURIComponent(query);
            if (cat && cat !== 'All') {
                targetUrl += '&category=' + encodeURIComponent(cat);
            }
            window.location.href = targetUrl;
        }
    }

    /* Desktop Events */
    if (searchInput) {
        searchInput.addEventListener('input', function () {
            var q = searchInput.value.trim();
            performSearch('desktop', false);
            clearTimeout(searchDebounceTimer);
            searchDebounceTimer = setTimeout(function () {
                fetchSuggestions(q, searchCat ? searchCat.value : 'All', false);
            }, 120);
        });

        searchInput.addEventListener('focus', function () {
            var q = searchInput.value.trim();
            fetchSuggestions(q, searchCat ? searchCat.value : 'All', false);
        });

        searchInput.addEventListener('click', function () {
            var q = searchInput.value.trim();
            fetchSuggestions(q, searchCat ? searchCat.value : 'All', false);
        });

        searchInput.addEventListener('keyup', function (e) {
            if (e.key === 'Enter') {
                performSearch('desktop', true);
                if (suggDropdown) suggDropdown.style.display = 'none';
                searchInput.blur();
            } else if (e.key === 'Escape') {
                if (suggDropdown) suggDropdown.style.display = 'none';
            }
        });
    }

    if (searchCat) {
        searchCat.addEventListener('change', function () {
            performSearch('desktop', true);
            var q = searchInput ? searchInput.value.trim() : '';
            fetchSuggestions(q, searchCat.value, false);
        });
    }

    if (searchClear) {
        searchClear.addEventListener('click', function () {
            if (searchInput) searchInput.value = '';
            if (mobileSearchInput) mobileSearchInput.value = '';
            performSearch('desktop', false);
            fetchSuggestions('', searchCat ? searchCat.value : 'All', false);
            if (searchInput) searchInput.focus();
        });
    }

    if (searchSubmit) {
        searchSubmit.addEventListener('click', function (e) {
            e.preventDefault();
            performSearch('desktop', true);
            if (suggDropdown) suggDropdown.style.display = 'none';
        });
    }

    // Close desktop suggestions when clicking outside
    document.addEventListener('click', function (e) {
        if (!e.target.closest('#searchAmazonBar') && suggDropdown) {
            suggDropdown.style.display = 'none';
        }
    });

    /* Mobile Search Open / Close Controllers */
    function openMobileSearchDrawer() {
        if (header) header.classList.add('mobile-search-active');
        document.body.classList.add('mobile-search-open');

        var q = mobileSearchInput ? mobileSearchInput.value.trim() : '';
        fetchSuggestions(q, currentMobileCat, true);
        if (mobileSearchInput) {
            mobileSearchInput.focus();
        }
    }

    function closeMobileSearchDrawer(resetText) {
        document.body.classList.remove('mobile-search-open');
        var sy = window.scrollY || window.pageYOffset || 0;
        if (sy < 45 && header) {
            header.classList.remove('mobile-search-active');
        }
        if (resetText) {
            if (mobileSearchInput) mobileSearchInput.value = '';
            if (searchInput) searchInput.value = '';
            performSearch('mobile', false);
        }
        if (typeof window.dtSyncBodyScrollLock === 'function') window.dtSyncBodyScrollLock();
    }

    if (mobileSuggDropdown) {
        mobileSuggDropdown.addEventListener('click', function (e) {
            if (e.target.closest('a[href]:not([href^="javascript:"])')) {
                document.body.classList.remove('mobile-search-open');
                if (typeof window.dtSyncBodyScrollLock === 'function') window.dtSyncBodyScrollLock();
            }
        });
    }

    if (mobileSearchBtn) {
        mobileSearchBtn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            openMobileSearchDrawer();
        });
    }

    if (mobileSearchClose) {
        mobileSearchClose.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            closeMobileSearchDrawer(false);
        });
    }

    if (mobileSearchSubmit) {
        mobileSearchSubmit.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            performSearch('mobile', true);
            closeMobileSearchDrawer(false);
            if (mobileSearchInput) mobileSearchInput.blur();
        });
    }

    if (mobileSearchInput) {
        mobileSearchInput.addEventListener('input', function () {
            var q = mobileSearchInput.value.trim();
            if (header) header.classList.add('mobile-search-active');
            document.body.classList.add('mobile-search-open');
            performSearch('mobile', false);
            clearTimeout(searchDebounceTimer);
            searchDebounceTimer = setTimeout(function () {
                fetchSuggestions(q, currentMobileCat, true);
            }, 100);
        });

        mobileSearchInput.addEventListener('focus', function () {
            if (header) header.classList.add('mobile-search-active');
            document.body.classList.add('mobile-search-open');
            var q = mobileSearchInput.value.trim();
            fetchSuggestions(q, currentMobileCat, true);
        });

        mobileSearchInput.addEventListener('click', function (e) {
            e.stopPropagation();
            if (header) header.classList.add('mobile-search-active');
            document.body.classList.add('mobile-search-open');
            var q = mobileSearchInput.value.trim();
            fetchSuggestions(q, currentMobileCat, true);
        });

        mobileSearchInput.addEventListener('keyup', function (e) {
            if (e.key === 'Enter') {
                performSearch('mobile', true);
                closeMobileSearchDrawer(false);
                mobileSearchInput.blur();
            } else if (e.key === 'Escape') {
                closeMobileSearchDrawer(false);
            }
        });
    }

    // Close suggestions dropdown on outside click
    document.addEventListener('click', function (e) {
        if (
            !e.target.closest('#mobileFullSearchBar') &&
            !e.target.closest('#mobileSearchSuggestionsDropdown') &&
            !e.target.closest('#mobileSearchTriggerBtn') &&
            !e.target.closest('#searchAmazonBar')
        ) {
            if (document.body.classList.contains('mobile-search-open')) {
                closeMobileSearchDrawer(false);
            }
        }
    });

    if (mobileSearchClear) {
        mobileSearchClear.addEventListener('click', function (e) {
            e.stopPropagation();
            if (mobileSearchInput) {
                mobileSearchInput.value = '';
                mobileSearchInput.focus();
            }
            if (searchInput) searchInput.value = '';
            performSearch('mobile', false);
            fetchSuggestions('', currentMobileCat, true);
        });
    }

    /* ══════════════════════════════════════════════════════════
       PREDICTIVE SEARCH & SUGGESTIONS ENGINE (DESKTOP & MOBILE)
       ══════════════════════════════════════════════════════════ */
    function escHeaderHtml(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    var activeSuggController = null;
    var activeSuggSeq = 0;

    function highlightKeywords(text, q) {
        var safeText = escHeaderHtml(text);
        if (!q || !safeText) return safeText;
        var rawQ = String(q).toLowerCase().trim();
        rawQ = rawQ.replace(/\b(sarees|lehengas|gowns|kurtis)\b/g, function (m) {
            return m.slice(0, -1);
        });
        var words = rawQ.split(/[\s,\-\+]+/).filter(function (w) {
            return w.length > 1;
        });
        if (words.length === 0) return safeText;

        var regex = new RegExp(
            '(' +
                words
                    .map(function (w) {
                        return escHeaderHtml(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    })
                    .join('|') +
                ')',
            'gi'
        );

        return safeText.replace(regex, '<mark class="dt-search-highlight">$1</mark>');
    }

    function renderSuggestionsHTML(data, query, isMobile) {
        var html = '';
        var q = (query || '').trim().toLowerCase();

        // 1. Trending searches
        if (data.trending && data.trending.length > 0) {
            html +=
                '<div class="dt-sugg-section-header"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#DC2626" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:5px;"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 3z"></path></svg>Trending in Ethnic Wear</div>';
            html += '<div class="dt-sugg-trending-wrap">';
            data.trending.forEach(function (tag) {
                var safeTag = escHeaderHtml(tag);
                html +=
                    '<a href="javascript:void(0)" class="dt-sugg-tag" data-tag="' +
                    safeTag +
                    '">' +
                    '<svg viewBox="0 0 24 24" style="width:12px;height:12px;stroke:#8A681F;fill:none;stroke-width:2.2;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
                    safeTag +
                    '</a>';
            });
            html += '</div>';
        }

        // 2. Matching Categories
        if (data.categories && data.categories.length > 0) {
            html +=
                '<div class="dt-sugg-section-header"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:5px;"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>Matching Categories</div>';
            data.categories.forEach(function (c) {
                var cName = c.name;
                var highlightedName = highlightKeywords(cName, q);
                html +=
                    '<a href="/shop.php?category=' +
                    encodeURIComponent(c.name) +
                    '" class="dt-sugg-cat-item">' +
                    '<div style="display:flex;align-items:center;gap:8px;">' +
                    '<svg viewBox="0 0 24 24" style="width:14px;height:14px;stroke:#8A681F;fill:none;stroke-width:2.2;"><polyline points="9 18 15 12 9 6"></polyline></svg>' +
                    '<span>' +
                    highlightedName +
                    '</span>' +
                    '</div>' +
                    '<span style="font-size:0.70rem;color:#8A681F;font-weight:700;display:inline-flex;align-items:center;gap:3px;">Explore Category <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></span>' +
                    '</a>';
            });
        }

        // 3. Matching Live Products
        if (data.products && data.products.length > 0) {
            html +=
                '<div class="dt-sugg-section-header"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#B8860B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:5px;"><path d="M6 3h12l4 6-10 12L2 9z"></path><path d="M2 9h20"></path></svg>' +
                (q
                    ? 'Matching Ensembles (' + (data.total || data.products.length) + ')'
                    : 'Popular Handpicked Ensembles') +
                '</div>';

            if (isMobile) {
                data.products.forEach(function (p) {
                    var pTitle = p.title || p.name;
                    var highlightedTitle = highlightKeywords(pTitle, q);
                    var pCatSafe = escHeaderHtml(p.category || '');
                    html +=
                        '<a href="' +
                        escHeaderHtml(p.url) +
                        '" class="mobile-sugg-product-card">' +
                        '<img src="' +
                        escHeaderHtml(p.image || '/assets/images/no-image.svg') +
                        '" class="mobile-sugg-thumb" alt="' +
                        escHeaderHtml(pTitle) +
                        '" loading="lazy" onerror="this.src=\'/assets/images/no-image.svg\';" decoding="async" />' +
                        '<div class="mobile-sugg-details">' +
                        '<div class="mobile-sugg-title">' +
                        highlightedTitle +
                        '</div>' +
                        '<div style="display:flex;gap:4px;margin-top:3px;align-items:center;">' +
                        '<span style="font-size:0.68rem;color:#8A681F;font-weight:700;background:#FAF5E8;padding:1px 5px;border-radius:3px;border:0.5px solid #D4AF37;">' +
                        pCatSafe +
                        '</span>' +
                        (p.fabric ? '<span style="font-size:0.68rem;color:#6B7280;">• ' + p.fabric + '</span>' : '') +
                        '</div>' +
                        '<div class="mobile-sugg-pricing">' +
                        '<span class="mobile-sugg-price">₹' +
                        Number(p.price).toLocaleString('en-IN') +
                        '</span>' +
                        (p.old_price > p.price
                            ? '<span class="mobile-sugg-mrp">₹' +
                              Number(p.old_price).toLocaleString('en-IN') +
                              '</span>'
                            : '') +
                        (p.discount_pct > 0
                            ? '<span class="mobile-sugg-disc">' + p.discount_pct + '% OFF</span>'
                            : '') +
                        '</div>' +
                        '</div>' +
                        '<div style="font-size:0.70rem;color:#8A681F;font-weight:800;padding:4px 8px;background:#FAF5E8;border:1px solid #D4AF37;border-radius:12px;flex-shrink:0;display:inline-flex;align-items:center;gap:3px;">View <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></div>' +
                        '</a>';
                });
            } else {
                data.products.forEach(function (p) {
                    var pTitle = p.title || p.name;
                    var highlightedTitle = highlightKeywords(pTitle, q);
                    html +=
                        '<a href="' +
                        escHeaderHtml(p.url) +
                        '" class="dt-sugg-product-item">' +
                        '<img src="' +
                        escHeaderHtml(p.image || '/assets/images/no-image.svg') +
                        '" class="dt-sugg-thumb" alt="' +
                        escHeaderHtml(pTitle) +
                        '" loading="lazy" onerror="this.src=\'/assets/images/no-image.svg\';" decoding="async" />' +
                        '<div class="dt-sugg-info">' +
                        '<div class="dt-sugg-title">' +
                        highlightedTitle +
                        '</div>' +
                        '<div class="dt-sugg-meta">' +
                        '<span class="dt-sugg-badge">' +
                        escHeaderHtml(p.category || '') +
                        '</span>' +
                        (p.fabric ? '<span>' + escHeaderHtml(p.fabric) + '</span>' : '') +
                        (p.sku
                            ? '<span style="font-family:monospace;font-size:0.68rem;color:#9CA3AF;">' +
                              escHeaderHtml(p.sku) +
                              '</span>'
                            : '') +
                        '</div>' +
                        '<div class="dt-sugg-pricing">' +
                        '<span class="dt-sugg-price">₹' +
                        Number(p.price).toLocaleString('en-IN') +
                        '</span>' +
                        (p.old_price > p.price
                            ? '<span class="dt-sugg-mrp">₹' + Number(p.old_price).toLocaleString('en-IN') + '</span>'
                            : '') +
                        (p.discount_pct > 0 ? '<span class="dt-sugg-disc">' + p.discount_pct + '% OFF</span>' : '') +
                        '</div>' +
                        '</div>' +
                        '<span class="dt-sugg-view-btn">View Product <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" style="display:inline-block;vertical-align:-1px;margin-left:3px;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></span>' +
                        '</a>';
                });
            }

            // Master Bottom View All Button
            html +=
                '<a href="javascript:void(0)" class="dt-sugg-footer-btn" onclick="if(typeof performSearch===\'function\'){performSearch(\'' +
                (isMobile ? 'mobile' : 'desktop') +
                '\', true);}" style="display:flex;align-items:center;justify-content:center;gap:6px;">' +
                '<span>Explore All ' +
                (data.total || data.products.length) +
                ' Results ' +
                (query ? 'for &ldquo;' + escHeaderHtml(query) + '&rdquo;' : '') +
                '</span>' +
                '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" style="display:inline-block;vertical-align:middle;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>' +
                '</a>';
        } else if (q) {
            html +=
                '<div style="padding:24px 16px;text-align:center;color:#6B7280;font-size:0.82rem;">' +
                '<div style="display:flex;align-items:center;justify-content:center;margin-bottom:8px;color:#8A681F;"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></div>' +
                '<div style="font-weight:700;color:#111827;margin-bottom:4px;">No matching ethnic wear found for &ldquo;' +
                escHeaderHtml(query) +
                '&rdquo;</div>' +
                '<div>Try searching for <strong>Silk Sarees</strong>, <strong>Bridal Lehengas</strong>, or <strong>Kurtis</strong></div>' +
                '</div>';
        }

        return html;
    }

    function saveRecentSearch(q) {
        var clean = String(q || '')
            .trim()
            .slice(0, 60);
        if (clean.length < 3) return;
        try {
            var arr = JSON.parse(localStorage.getItem('dt_recent_searches') || '[]');
            if (!Array.isArray(arr)) arr = [];
            arr = arr.filter(function (x) {
                return String(x).toLowerCase() !== clean.toLowerCase();
            });
            arr.unshift(clean);
            localStorage.setItem('dt_recent_searches', JSON.stringify(arr.slice(0, 6)));
        } catch (e) {}
    }
    function getRecentSearches() {
        try {
            var arr = JSON.parse(localStorage.getItem('dt_recent_searches') || '[]');
            return Array.isArray(arr) ? arr.slice(0, 6) : [];
        } catch (e) {
            return [];
        }
    }
    function renderHintPanel(targetContainer, query, isMobile, remainingChars) {
        var recent = getRecentSearches();
        var liveCats = [];
        document.querySelectorAll('#mainCatSliderTrack .main-cat-tab').forEach(function (b) {
            var c = (b.dataset.cat || '').trim();
            if (c && c.toLowerCase() !== 'all' && liveCats.indexOf(c) === -1) liveCats.push(c);
        });
        var html = '';
        if (remainingChars > 0) {
            html +=
                '<div class="dt-sugg-minchar-pill"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg><span>Type <strong>' +
                remainingChars +
                ' more letter' +
                (remainingChars === 1 ? '' : 's') +
                '</strong> to search live D1 catalog</span></div>';
        }
        if (recent.length > 0) {
            html += '<div class="dt-sugg-section-header">Recent Searches</div><div class="dt-sugg-trending-wrap">';
            recent.forEach(function (t) {
                var st = escHeaderHtml(t);
                html += '<a href="javascript:void(0)" class="dt-sugg-tag" data-tag="' + st + '">' + st + '</a>';
            });
            html += '</div>';
        }
        if (liveCats.length > 0) {
            html +=
                '<div class="dt-sugg-section-header">Browse Live Collections</div><div class="dt-sugg-trending-wrap">';
            liveCats.slice(0, 6).forEach(function (c) {
                html +=
                    '<a href="/shop.php?category=' +
                    encodeURIComponent(c) +
                    '" class="dt-sugg-tag">' +
                    escHeaderHtml(c) +
                    ' &rarr;</a>';
            });
            html += '</div>';
        }
        targetContainer.innerHTML = html;
        if (!isMobile && suggDropdown) suggDropdown.style.display = html ? 'block' : 'none';
        targetContainer.querySelectorAll('.dt-sugg-tag[data-tag]').forEach(function (tagEl) {
            tagEl.addEventListener('click', function (e) {
                e.preventDefault();
                var tagVal = this.dataset.tag || '';
                if (mobileSearchInput) mobileSearchInput.value = tagVal;
                if (searchInput) searchInput.value = tagVal;
                performSearch(isMobile ? 'mobile' : 'desktop', false);
                fetchSuggestions(tagVal, isMobile ? currentMobileCat : searchCat ? searchCat.value : 'All', isMobile);
            });
        });
    }
    function fetchSuggestions(query, cat, isMobile) {
        var targetContainer = isMobile ? mobileSuggContent : suggDropdown;
        if (!targetContainer) return;
        var cleanQ = String(query || '')
            .trim()
            .slice(0, 80);
        if (cleanQ.length > 0 && cleanQ.length < 3) {
            if (activeSuggController && typeof activeSuggController.abort === 'function') {
                try {
                    activeSuggController.abort();
                } catch (e) {}
            }
            renderHintPanel(targetContainer, cleanQ, isMobile, 3 - cleanQ.length);
            return;
        }
        if (cleanQ.length >= 3) {
            saveRecentSearch(cleanQ);
            targetContainer.innerHTML =
                '<div class="dt-sugg-loading"><div class="dt-sugg-skel"></div><div class="dt-sugg-skel short"></div><div class="dt-sugg-skel"></div></div>';
            if (!isMobile && suggDropdown) suggDropdown.style.display = 'block';
        }
        var reqSeq = ++activeSuggSeq;
        if (activeSuggController && typeof activeSuggController.abort === 'function') {
            try {
                activeSuggController.abort();
            } catch (e) {}
        }
        activeSuggController = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var url = '/api/search.php?q=' + encodeURIComponent(cleanQ) + '&cat=' + encodeURIComponent(cat || 'All');
        var fetchOpts = activeSuggController
            ? { signal: activeSuggController.signal, credentials: 'same-origin', cache: 'no-store' }
            : { credentials: 'same-origin', cache: 'no-store' };
        fetch(url, fetchOpts)
            .then(function (r) {
                return r.json();
            })
            .then(function (res) {
                if (reqSeq !== activeSuggSeq) return;
                var data = (res && (res.data || res.results)) || res || {};
                var html = renderSuggestionsHTML(data, cleanQ, isMobile);
                if (!html && !cleanQ) {
                    renderHintPanel(targetContainer, '', isMobile, 0);
                    return;
                }
                targetContainer.innerHTML = html;
                if (!isMobile && suggDropdown) suggDropdown.style.display = 'block';
                targetContainer.querySelectorAll('.dt-sugg-tag[data-tag]').forEach(function (tagEl) {
                    tagEl.addEventListener('click', function (e) {
                        e.preventDefault();
                        var tagVal = this.dataset.tag;
                        if (isMobile && mobileSearchInput) {
                            mobileSearchInput.value = tagVal;
                            if (searchInput) searchInput.value = tagVal;
                            performSearch('mobile', false);
                            fetchSuggestions(tagVal, currentMobileCat, true);
                        } else if (searchInput) {
                            searchInput.value = tagVal;
                            if (mobileSearchInput) mobileSearchInput.value = tagVal;
                            performSearch('desktop', false);
                            fetchSuggestions(tagVal, searchCat ? searchCat.value : 'All', false);
                        }
                    });
                });
            })
            .catch(function (err) {
                if (err && err.name === 'AbortError') return;
                renderHintPanel(targetContainer, cleanQ, isMobile, 0);
            });
    }

    /* Sync Desktop Account Button with Logged In User State */
    function syncHeaderAccountState() {
        var user = window.DT_CURRENT_USER && window.DT_CURRENT_USER.id ? window.DT_CURRENT_USER : null;
        if (!user) {
            try {
                var userRaw = localStorage.getItem('dtbrands_user');
                if (userRaw) user = JSON.parse(userRaw);
            } catch (e) {
                user = null;
            }
        }
        var label = document.getElementById('headerAccountLabel');
        var dropLogin = document.getElementById('acDropLogin');
        var dropRegister = document.getElementById('acDropRegister');
        var dropForgot = document.getElementById('acDropForgot');
        var dropWholesaler = document.getElementById('acDropWholesaler');
        var dropDivider = document.getElementById('acDropDivider');
        var dropLogout = document.getElementById('acDropLogout');

        if (user && label) {
            var firstName = (user.name || 'Member').split(' ')[0];
            var role = String(user.type || user.role || '').toLowerCase();
            label.textContent = firstName;
            if (dropWholesaler) {
                if (role === 'wholesale' || role === 'wholesaler') {
                    dropWholesaler.style.display = 'flex';
                    dropWholesaler.href = '/wholesale.php';
                    var span = dropWholesaler.querySelector('span');
                    if (span) span.textContent = 'Wholesaler B2B Hub';
                } else if (role === 'retailer') {
                    dropWholesaler.style.display = 'flex';
                    dropWholesaler.href = '/retailer.php';
                    var span = dropWholesaler.querySelector('span');
                    if (span) span.textContent = 'Retailer B2B Hub';
                } else if (role === 'reseller') {
                    dropWholesaler.style.display = 'flex';
                    dropWholesaler.href = '/reseller.php';
                    var span = dropWholesaler.querySelector('span');
                    if (span) span.textContent = 'Reseller B2B Hub';
                } else {
                    dropWholesaler.style.display = 'none';
                }
            }
            if (dropLogin) dropLogin.style.display = 'none';
            if (dropRegister) dropRegister.style.display = 'none';
            if (dropForgot) dropForgot.style.display = 'none';
            if (dropDivider) dropDivider.style.display = 'block';
            if (dropLogout) dropLogout.style.display = 'flex';
        } else if (label) {
            label.textContent = 'Account';
            if (dropWholesaler) dropWholesaler.style.display = 'none';
            if (dropLogin) dropLogin.style.display = 'flex';
            if (dropRegister) dropRegister.style.display = 'flex';
            if (dropForgot) dropForgot.style.display = 'flex';
            if (dropDivider) dropDivider.style.display = 'none';
            if (dropLogout) dropLogout.style.display = 'none';
        }
    }

    /* Smooth Zero-Jitter Hysteresis Scroll Engine (prevents mobile collapse bounce/lock) */
    var isShopHeaderScrolled = false;
    var shopHeaderTicking = false;

    function updateShopHeaderScroll() {
        shopHeaderTicking = false;
        if (!header) return;
        var sy =
            window.scrollY ||
            window.pageYOffset ||
            (document.documentElement ? document.documentElement.scrollTop : 0) ||
            (document.body ? document.body.scrollTop : 0) ||
            0;
        var maxScroll = Math.max(
            0,
            (document.documentElement ? document.documentElement.scrollHeight : 0) - window.innerHeight
        );
        var isMobile =
            window.innerWidth <= 1024 ||
            window.matchMedia('(max-width: 1024px)').matches ||
            (mobileSearchBtn && window.getComputedStyle(mobileSearchBtn).display !== 'none');
        var searchOpen =
            document.body.classList.contains('mobile-search-open') ||
            (mobileSearchInput && mobileSearchInput.value.trim().length > 0);

        if (maxScroll < 180) {
            if (isShopHeaderScrolled) {
                isShopHeaderScrolled = false;
                header.classList.remove('scrolled');
            }
            if (isMobile && !searchOpen) header.classList.remove('mobile-search-active');
            return;
        }

        if (sy > 96 && !isShopHeaderScrolled) {
            isShopHeaderScrolled = true;
            header.classList.add('scrolled');
            if (isMobile && !header.classList.contains('mobile-search-active')) {
                header.classList.add('mobile-search-active');
            }
        } else if (sy < 24 && isShopHeaderScrolled) {
            isShopHeaderScrolled = false;
            header.classList.remove('scrolled');
            if (isMobile && !searchOpen) {
                header.classList.remove('mobile-search-active');
            }
        }
    }

    function handleShopHeaderScroll() {
        if (!shopHeaderTicking) {
            shopHeaderTicking = true;
            window.requestAnimationFrame(updateShopHeaderScroll);
        }
    }

    window.addEventListener('scroll', handleShopHeaderScroll, { passive: true });
    window.addEventListener('resize', handleShopHeaderScroll, { passive: true });
    updateShopHeaderScroll();

    syncHeaderAccountState();
    window.addEventListener('storage', syncHeaderAccountState);
})();

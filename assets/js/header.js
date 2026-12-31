/**
 * assets/js/header.js — Header Search Autocomplete, Mobile Search & Ticker Logic
 * DT Brand's & Jai Hanuman Tex
 */

(function () {
    'use strict';

    // 1. Top Announcement Ticker Auto-Slide
    var tickerIndex = 0;
    var tickerTimer = null;

    window.slideDtTicker = function (dir) {
        var slides = document.querySelectorAll('#dtTickerTrack .dt-ticker-slide');
        if (!slides.length) return;

        slides[tickerIndex].classList.remove('active');
        slides[tickerIndex].classList.add('exit-up');

        var prevIndex = tickerIndex;
        tickerIndex = (tickerIndex + dir + slides.length) % slides.length;

        setTimeout(function () {
            slides[prevIndex].classList.remove('exit-up');
        }, 500);

        slides[tickerIndex].classList.add('active');
    };

    function startTickerAuto() {
        if (tickerTimer) clearInterval(tickerTimer);
        tickerTimer = setInterval(function () {
            if (document.hidden) return;
            window.slideDtTicker(1);
        }, 4000);
    }

    // 2. Desktop Amazon-Style Search Autocomplete
    function initSearch() {
        var searchInput = document.getElementById('dtSearchInput');
        var catSelect = document.getElementById('dtSearchCatSelect');
        var suggestionsBox = document.getElementById('dtSearchSuggestions');
        var clearBtn = document.getElementById('dtSearchClear');
        var submitBtn = document.getElementById('dtSearchSubmit');

        if (!searchInput) return;

        var debounceTimeout = null;
        var activeSearchController = null;
        var activeSearchSeq = 0;
        var isComposing = false;

        function cancelPendingSearch() {
            clearTimeout(debounceTimeout);
            debounceTimeout = null;
            activeSearchSeq++;
            if (activeSearchController && typeof activeSearchController.abort === 'function') {
                try {
                    activeSearchController.abort();
                } catch {
                    // AbortError or unsupported AbortController ignored
                }
            }
            activeSearchController = null;
        }

        function escHdrHtml(v) {
            return String(v == null ? '' : v)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        function performSearch(q) {
            var cat = catSelect ? catSelect.value : 'All';
            var seq = ++activeSearchSeq;
            if (activeSearchController && typeof activeSearchController.abort === 'function') {
                try {
                    activeSearchController.abort();
                } catch {
                    // AbortError or unsupported AbortController ignored
                }
            }
            activeSearchController = typeof AbortController !== 'undefined' ? new AbortController() : null;
            var opts = activeSearchController
                ? { signal: activeSearchController.signal, credentials: 'same-origin' }
                : { credentials: 'same-origin' };

            fetch('/api/search.php?q=' + encodeURIComponent(q || '') + '&cat=' + encodeURIComponent(cat || 'All'), opts)
                .then(function (r) {
                    return r.json();
                })
                .then(function (res) {
                    if (seq !== activeSearchSeq) return;
                    var data = res.data || res.results || {};
                    var prodsArr = Array.isArray(data.products) ? data.products : [];
                    var catsArr = Array.isArray(data.categories) ? data.categories : [];
                    var trendArr = Array.isArray(data.trending) ? data.trending : [];
                    if (!prodsArr.length && !catsArr.length && !trendArr.length) {
                        suggestionsBox.innerHTML =
                            '<div style="padding:12px; font-size:0.8rem; color:#6B7280; text-align:center;">No matching products found.</div>';
                        suggestionsBox.style.display = 'block';
                        return;
                    }

                    var html = '';
                    if (!q && data.trending && data.trending.length) {
                        html +=
                            '<div style="padding:6px 12px; background:#FAF8F4; font-size:0.7rem; font-weight:800; color:#8A681F; border-bottom:1px solid #F1ECE1; display:flex; align-items:center; gap:4px;"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"></path></svg> <span>TRENDING SEARCHES</span></div>';
                        html += '<div style="display:flex; flex-wrap:wrap; gap:6px; padding:8px 12px;">';
                        data.trending.forEach(function (t) {
                            html +=
                                '<a href="/shop.php?search=' +
                                encodeURIComponent(t) +
                                '" style="font-size:0.75rem; background:#FAF5E8; border:1px solid #D4AF37; padding:3px 8px; border-radius:12px; color:#705114; text-decoration:none; font-weight:600;">' +
                                escHdrHtml(t) +
                                '</a>';
                        });
                        html += '</div>';
                    }

                    if (data.categories && data.categories.length) {
                        html +=
                            '<div style="padding:6px 12px; background:#FAF8F4; font-size:0.7rem; font-weight:800; color:#8A681F; border-top:1px solid #F1ECE1; border-bottom:1px solid #F1ECE1;">CATEGORIES</div>';
                        data.categories.forEach(function (c) {
                            html +=
                                '<a href="/shop.php?category=' +
                                encodeURIComponent(c.name) +
                                '" class="dt-suggestion-item">' +
                                '<svg viewBox="0 0 24 24" style="width:14px;height:14px;stroke:#8A681F;fill:none;stroke-width:2;"><polyline points="9 18 15 12 9 6"></polyline></svg>' +
                                '<span>' +
                                escHdrHtml(c.name) +
                                '</span>' +
                                '</a>';
                        });
                    }

                    if (data.products && data.products.length) {
                        html +=
                            '<div style="padding:6px 12px; background:#FAF8F4; font-size:0.7rem; font-weight:800; color:#8A681F; border-top:1px solid #F1ECE1; border-bottom:1px solid #F1ECE1;">' +
                            (q ? 'MATCHING PRODUCTS' : 'FEATURED ENSEMBLES') +
                            '</div>';
                        data.products.forEach(function (p) {
                            var rawUrl = String((p && p.url) || '').trim();
                            var safeUrl = (/^https?:\/\//i.test(rawUrl) || (rawUrl.charAt(0) === '/' && rawUrl.charAt(1) !== '/')) ? rawUrl : '#';
                            var rawImg = String((p && p.image) || '').trim();
                            var safeImg = (/^https?:\/\//i.test(rawImg) || (rawImg.charAt(0) === '/' && rawImg.charAt(1) !== '/')) ? rawImg : '/assets/images/no-image.svg';
                            html +=
                                '<a href="' +
                                escHdrHtml(safeUrl) +
                                '" class="dt-suggestion-item">' +
                                '<img src="' +
                                escHdrHtml(safeImg) +
                                '" class="dt-suggestion-thumb" alt="' +
                                escHdrHtml(p.name) +
                                '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" />' +
                                '<div style="flex:1; overflow:hidden;">' +
                                '<div style="font-weight:700; font-size:0.82rem; white-space:nowrap; text-overflow:ellipsis; overflow:hidden;">' +
                                escHdrHtml(p.name) +
                                '</div>' +
                                '<div style="font-size:0.75rem; color:#8A681F; font-weight:800;">₹' +
                                Number(p.price).toLocaleString('en-IN') +
                                '</div>' +
                                '</div>' +
                                '</a>';
                        });
                    }

                    suggestionsBox.innerHTML = html;
                    suggestionsBox.style.display = 'block';
                })
                .catch(function (err) {
                    if (err && err.name === 'AbortError') return;
                    suggestionsBox.style.display = 'none';
                });
        }

        searchInput.addEventListener('compositionstart', function () {
            isComposing = true;
            clearTimeout(debounceTimeout);
        });

        searchInput.addEventListener('compositionend', function () {
            isComposing = false;
            var val = this.value.trim();
            if (clearBtn) clearBtn.style.display = val.length ? 'flex' : 'none';
            clearTimeout(debounceTimeout);
            debounceTimeout = setTimeout(function () {
                performSearch(val);
            }, 320);
        });

        searchInput.addEventListener('input', function (e) {
            var val = this.value.trim();
            if (clearBtn) clearBtn.style.display = val.length ? 'flex' : 'none';
            if (isComposing || (e && e.isComposing)) {
                clearTimeout(debounceTimeout);
                return;
            }
            clearTimeout(debounceTimeout);
            if (!val) {
                cancelPendingSearch();
                suggestionsBox.style.display = 'none';
                suggestionsBox.innerHTML = '';
                return;
            }
            debounceTimeout = setTimeout(function () {
                performSearch(val);
            }, 320);
        });

        searchInput.addEventListener('focus', function () {
            if (isComposing) return;
            performSearch(this.value.trim());
        });

        if (clearBtn) {
            clearBtn.addEventListener('click', function () {
                cancelPendingSearch();
                searchInput.value = '';
                this.style.display = 'none';
                suggestionsBox.innerHTML = '';
                suggestionsBox.style.display = 'none';
                searchInput.focus();
            });
        }

        if (submitBtn) {
            submitBtn.addEventListener('click', function () {
                cancelPendingSearch();
                var q = searchInput.value.trim();
                var cat = catSelect ? catSelect.value : 'All';
                window.location.href =
                    '/shop.php?search=' + encodeURIComponent(q) + '&category=' + encodeURIComponent(cat);
            });
        }

        searchInput.addEventListener('keydown', function (e) {
            if (e.isComposing || isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') {
                cancelPendingSearch();
                if (submitBtn) submitBtn.click();
            } else if (e.key === 'Escape') {
                cancelPendingSearch();
                suggestionsBox.style.display = 'none';
            }
        });

        // Close suggestions on outside click
        document.addEventListener('click', function (e) {
            if (!e.target.closest('#dtSearchAmazon')) {
                suggestionsBox.style.display = 'none';
            }
        });
    }

    // 3. Mobile Search Overlay Toggle
    function initMobileSearch() {
        var trigger = document.getElementById('dtMobileSearchTrigger');
        var bar = document.getElementById('dtMobileSearchBar');
        var closeBtn = document.getElementById('dtMobileSearchClose');
        var input = document.getElementById('dtMobileSearchInput');
        var submitBtn = document.getElementById('dtMobileSearchSubmit');

        if (!trigger || !bar) return;

        trigger.addEventListener('click', function () {
            bar.classList.add('active');
            if (input) input.focus();
        });

        if (closeBtn) {
            closeBtn.addEventListener('click', function () {
                bar.classList.remove('active');
            });
        }

        if (submitBtn && input) {
            submitBtn.addEventListener('click', function () {
                var q = input.value.trim();
                if (q) window.location.href = '/shop.php?search=' + encodeURIComponent(q);
            });
            input.addEventListener('keydown', function (e) {
                if (e.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter') submitBtn.click();
            });
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        startTickerAuto();
        initSearch();
        initMobileSearch();
    });
})();

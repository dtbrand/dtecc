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
        var cleanText = raw.replace(/^[\p{Extended_Pictographic}\uFE0E\uFE0F✓♡\s]+/u, '').trim();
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
            lower.indexOf('♡') !== -1 ||
            lower.indexOf('❤️') !== -1 ||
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
            '<button type="button" class="ws-toast-close-btn toast-close-btn" aria-label="Close" style="display:inline-flex; align-items:center; justify-content:center;"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>' +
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
            window.open(waUrl, '_blank', 'noopener,noreferrer');
        }
    };

    /* ════════════════════════════════════════════════════
       MASTER FILTER ENGINE & STATE MANAGEMENT
    ════════════════════════════════════════════════════ */
    window.dtPriceBounds = { min: 0, max: 30000 };
    window.dtGetPriceBounds = function () {
        var b = window.dtPriceBounds || {};
        var lo = isFinite(Number(b.min)) ? Number(b.min) : 0;
        var hi = isFinite(Number(b.max)) ? Number(b.max) : 30000;
        if (hi <= lo) hi = lo + 1000;
        return { min: lo, max: hi };
    };

    var DT_COLOR_HEX_FALLBACK = {
        navy: '#1a237e',
        'navy blue': '#1a237e',
        'royal blue': '#1e40af',
        blue: '#2563eb',
        'sky blue': '#38bdf8',
        turquoise: '#0891b2',
        teal: '#0f766e',
        rama: '#0d9488',
        'rama green': '#0d9488',
        maroon: '#7f1d1d',
        wine: '#581c3a',
        burgundy: '#6b1c33',
        red: '#b91c1c',
        'ruby red': '#9f1239',
        crimson: '#be123c',
        green: '#15803d',
        emerald: '#047857',
        'bottle green': '#064e3b',
        olive: '#4d7c0f',
        mint: '#6ee7b7',
        pink: '#db2777',
        rani: '#c026d3',
        'rani pink': '#be185d',
        rose: '#f43f5e',
        magenta: '#a21caf',
        peach: '#fb923c',
        coral: '#f97316',
        orange: '#ea580c',
        rust: '#c2410c',
        yellow: '#eab308',
        mustard: '#ca8a04',
        gold: '#c5a028',
        golden: '#d4af37',
        'signature gold': '#d4af37',
        copper: '#b45309',
        bronze: '#92400e',
        purple: '#7e22ce',
        violet: '#6d28d9',
        lavender: '#a78bfa',
        white: '#ffffff',
        ivory: '#faf6ec',
        cream: '#f5efe0',
        beige: '#d6c5a3',
        brown: '#78350f',
        grey: '#6b7280',
        gray: '#6b7280',
        silver: '#b8c1cc',
        black: '#181512',
    };

    function dtResolveColorHex(name, hexMap) {
        var raw = String(name || '').trim();
        if (!raw) return '#c5a859';
        if (hexMap && hexMap[raw]) return hexMap[raw];
        var low = raw.toLowerCase();
        if (hexMap && hexMap[low]) return hexMap[low];
        if (DT_COLOR_HEX_FALLBACK[low]) return DT_COLOR_HEX_FALLBACK[low];
        var keys = Object.keys(DT_COLOR_HEX_FALLBACK);
        for (var i = 0; i < keys.length; i++) {
            if (low.indexOf(keys[i]) !== -1) return DT_COLOR_HEX_FALLBACK[keys[i]];
        }
        return '#c5a859';
    }

    function dtIsProductNew(p) {
        if (!p) return false;
        if (
            p.is_new_arrival === true ||
            p.is_new_arrival === 1 ||
            p.is_new_arrival === '1' ||
            p.is_new === true ||
            p.is_new === 1 ||
            p.is_new === '1'
        )
            return true;
        if (/new/i.test(String(p.badge || ''))) return true;
        if (p.created_at) {
            var ts = Date.parse(String(p.created_at).replace(' ', 'T'));
            if (isFinite(ts) && Date.now() - ts <= 30 * 86400000) return true;
        }
        return false;
    }

    function dtHasProductVideo(p) {
        if (!p) return false;
        if (p.has_video === true || p.has_video === 1 || p.has_video === '1') return true;
        if (Array.isArray(p.videos) && p.videos.length > 0) return true;
        return false;
    }

    function dtFormatShortPrice(val) {
        var n = Math.round(Number(val) || 0);
        if (n >= 1000) {
            var k = n / 1000;
            return '₹' + (k % 1 === 0 ? k.toFixed(0) : k.toFixed(1).replace(/\.0$/, '')) + 'k';
        }
        return '₹' + n.toLocaleString('en-IN');
    }

    function dtComputeBoundsFromList(list) {
        var prices = [];
        (Array.isArray(list) ? list : []).forEach(function (p) {
            if (!p) return;
            var pr = Number(p.effective_price || p.price || 0);
            if (isFinite(pr) && pr > 0) prices.push(pr);
        });
        if (!prices.length) return { min: 0, max: 30000 };
        var rawMin = Math.min.apply(null, prices);
        var rawMax = Math.max.apply(null, prices);
        var lo = rawMin < 500 ? 0 : Math.floor(rawMin / 100) * 100;
        var hi = Math.ceil(rawMax / 500) * 500;
        if (hi <= lo) hi = lo + 500;
        if (hi - lo < 500) hi = lo + 500;
        return { min: lo, max: hi };
    }

    function dtOrderSize(sz) {
        var s = String(sz || '').trim().toLowerCase();
        var order = { xs: 1, s: 2, m: 3, l: 4, xl: 5, xxl: 6, '2xl': 6, '3xl': 7, xxxl: 7, '4xl': 8, '5xl': 9 };
        if (order[s]) return order[s];
        if (s.indexOf('free') !== -1) return 20;
        return 50;
    }

    var _dtUserChangedPrice = false;
    window.populateLiveMobileFilters = function () {
        var liveList = Array.isArray(window.allProducts) ? window.allProducts : [];
        var st = window.masterFilterState || {};
        var curCatLower = String(st.category || 'All').toLowerCase().trim();

        var totalLive = liveList.length;
        var livePill = document.getElementById('mfLiveCatalogPill');
        if (livePill) {
            livePill.textContent = totalLive + (totalLive === 1 ? ' Live Item' : ' Live Items');
        }

        // 1. Live Price Bounds & Smart Preset Buckets
        var oldBounds = window.dtGetPriceBounds();
        var newBounds = dtComputeBoundsFromList(liveList);
        window.dtPriceBounds = newBounds;

        var wasFullRange =
            !_dtUserChangedPrice ||
            (Number(st.minPrice) <= oldBounds.min && Number(st.maxPrice) >= oldBounds.max) ||
            (Number(st.minPrice) === 500 && Number(st.maxPrice) === 30000);
        if (wasFullRange && window.masterFilterState) {
            window.masterFilterState.minPrice = newBounds.min;
            window.masterFilterState.maxPrice = newBounds.max;
        }

        var stepSize = newBounds.max - newBounds.min <= 2000 ? 50 : 100;
        ['mfPriceMin', 'mfPriceMax', 'sfPriceMin', 'sfPriceMax'].forEach(function (id) {
            var el = document.getElementById(id);
            if (!el) return;
            el.min = String(newBounds.min);
            el.max = String(newBounds.max);
            el.step = String(stepSize);
            if (wasFullRange) {
                el.value = id.indexOf('Min') !== -1 ? String(newBounds.min) : String(newBounds.max);
            }
        });

        var mfPricePresets = document.getElementById('mfPricePresets');
        if (mfPricePresets) {
            var livePrices = liveList
                .map(function (p) {
                    return Number((p && (p.effective_price || p.price)) || 0);
                })
                .filter(function (v) {
                    return isFinite(v) && v > 0;
                });
            var presets = [];
            var lo = newBounds.min;
            var hi = newBounds.max;
            var span = hi - lo;
            if (livePrices.length > 0 && span > 0) {
                var cuts = [];
                if (span <= 2500) {
                    var mid = Math.round((lo + hi) / 2 / 100) * 100;
                    if (mid > lo && mid < hi) cuts = [mid];
                } else {
                    var stepCut = span / 3;
                    var c1 = Math.round((lo + stepCut) / 100) * 100;
                    var c2 = Math.round((lo + stepCut * 2) / 100) * 100;
                    if (c1 > lo && c1 < hi) cuts.push(c1);
                    if (c2 > c1 && c2 < hi) cuts.push(c2);
                }
                var edges = [lo].concat(cuts).concat([hi]);
                for (var ei = 0; ei < edges.length - 1; ei++) {
                    var bMin = edges[ei];
                    var bMax = edges[ei + 1];
                    var cnt = livePrices.filter(function (pr) {
                        return pr >= bMin && pr <= bMax;
                    }).length;
                    if (cnt <= 0) continue;
                    var lbl =
                        ei === 0
                            ? 'Under ' + dtFormatShortPrice(bMax)
                            : ei === edges.length - 2
                              ? dtFormatShortPrice(bMin) + '+'
                              : dtFormatShortPrice(bMin) + ' – ' + dtFormatShortPrice(bMax);
                    presets.push({ min: bMin, max: bMax, label: lbl, count: cnt });
                }
            }
            if (presets.length > 0) {
                mfPricePresets.innerHTML = presets
                    .map(function (b) {
                        var isAct =
                            Number(st.minPrice) === b.min &&
                            Number(st.maxPrice) === b.max &&
                            (st.minPrice > lo || st.maxPrice < hi);
                        return (
                            '<button type="button" class="price-preset-chip' +
                            (isAct ? ' active' : '') +
                            '" data-min="' +
                            b.min +
                            '" data-max="' +
                            b.max +
                            '"><span>' +
                            dtEsc(b.label) +
                            '</span><span class="mf-chip-cnt">' +
                            b.count +
                            '</span></button>'
                        );
                    })
                    .join('');
            } else {
                mfPricePresets.innerHTML =
                    '<p class="mf-empty-hint">Live catalog prices update automatically as products are added.</p>';
            }
        }

        // 2. Category Panel (with live item counts)
        var catPanel = document.querySelector('#mf-panel-category .mf-options');
        if (catPanel) {
            var catCounts = {};
            var catLabels = {};
            liveList.forEach(function (p) {
                if (!p) return;
                var cn = String(p.category_name || p.category || '').trim();
                if (!cn) return;
                var ck = cn.toLowerCase();
                catCounts[ck] = (catCounts[ck] || 0) + 1;
                if (!catLabels[ck]) catLabels[ck] = cn;
            });
            var catKeys = Object.keys(catCounts).sort(function (a, b) {
                return catCounts[b] - catCounts[a] || catLabels[a].localeCompare(catLabels[b]);
            });
            var catHtml =
                '<button type="button" class="mf-chip' +
                (curCatLower === 'all' ? ' active' : '') +
                '" data-mf-type="category" data-mf-val="All" aria-pressed="' +
                (curCatLower === 'all' ? 'true' : 'false') +
                '"><span>All Collections</span><span class="mf-chip-cnt">' +
                totalLive +
                '</span></button>';
            catKeys.forEach(function (ck) {
                var name = catLabels[ck];
                var isAct = curCatLower === ck;
                catHtml +=
                    '<button type="button" class="mf-chip' +
                    (isAct ? ' active' : '') +
                    '" data-mf-type="category" data-mf-val="' +
                    dtEsc(name) +
                    '" aria-pressed="' +
                    (isAct ? 'true' : 'false') +
                    '"><span>' +
                    dtEsc(name) +
                    '</span><span class="mf-chip-cnt">' +
                    catCounts[ck] +
                    '</span></button>';
            });
            catPanel.innerHTML = catHtml;
        }

        // 3. Colours Panel (live variants + colors + DB hex codes)
        var colorCounts = {};
        var colorLabels = {};
        var colorHexMap = {};
        var sizeCounts = {};
        var sizeLabels = {};
        var fabricCounts = {};
        var fabricLabels = {};
        var inStockCount = 0;
        var preOrderCount = 0;
        var newArrivalCount = 0;
        var hasVideoCount = 0;
        var discValues = [];

        liveList.forEach(function (p) {
            if (!p) return;
            var pHexMap = p.color_hex_map && typeof p.color_hex_map === 'object' ? p.color_hex_map : {};
            Object.keys(pHexMap).forEach(function (hk) {
                if (pHexMap[hk]) {
                    colorHexMap[hk] = pHexMap[hk];
                    colorHexMap[hk.toLowerCase()] = pHexMap[hk];
                }
            });

            var pColorsSeen = {};
            var pSizesSeen = {};
            var vars = Array.isArray(p.variants) ? p.variants : [];
            vars.forEach(function (v) {
                if (!v) return;
                var vst = String(v.status || 'active').toLowerCase().trim();
                if (['inactive', 'disabled', 'draft', 'archived', 'deleted'].indexOf(vst) !== -1) return;
                if (v.stock_qty !== undefined && v.stock_qty !== null && Number(v.stock_qty) <= 0) return;
                var vc = String(v.color || v.color_name || '').trim();
                if (vc) {
                    var vck = vc.toLowerCase();
                    if (!colorLabels[vck]) colorLabels[vck] = vc;
                    if (v.color_hex) {
                        colorHexMap[vc] = v.color_hex;
                        colorHexMap[vck] = v.color_hex;
                    }
                    pColorsSeen[vck] = true;
                }
                var vs = String(v.size || v.size_name || '').trim();
                if (vs) {
                    var vsk = vs.toLowerCase();
                    if (!sizeLabels[vsk]) sizeLabels[vsk] = vs;
                    pSizesSeen[vsk] = true;
                }
            });

            (Array.isArray(p.colors) ? p.colors : []).forEach(function (c) {
                var cn = String(c || '').trim();
                if (!cn) return;
                var ck = cn.toLowerCase();
                if (!colorLabels[ck]) colorLabels[ck] = cn;
                pColorsSeen[ck] = true;
            });
            if (!Object.keys(pColorsSeen).length && p.color) {
                String(p.color)
                    .split(',')
                    .forEach(function (c) {
                        var cn = c.trim();
                        if (!cn) return;
                        var ck = cn.toLowerCase();
                        if (!colorLabels[ck]) colorLabels[ck] = cn;
                        pColorsSeen[ck] = true;
                    });
            }
            Object.keys(pColorsSeen).forEach(function (ck) {
                colorCounts[ck] = (colorCounts[ck] || 0) + 1;
            });

            var rawSizes = Array.isArray(p.sizes || p.size) ? p.sizes || p.size : [];
            rawSizes.forEach(function (s) {
                var sn = String(s || '').trim();
                if (!sn) return;
                var sk = sn.toLowerCase();
                if (!sizeLabels[sk]) sizeLabels[sk] = sn;
                pSizesSeen[sk] = true;
            });
            if (!Object.keys(pSizesSeen).length && p.size && typeof p.size === 'string') {
                p.size.split(',').forEach(function (s) {
                    var sn = s.trim();
                    if (!sn) return;
                    var sk = sn.toLowerCase();
                    if (!sizeLabels[sk]) sizeLabels[sk] = sn;
                    pSizesSeen[sk] = true;
                });
            }
            Object.keys(pSizesSeen).forEach(function (sk) {
                sizeCounts[sk] = (sizeCounts[sk] || 0) + 1;
            });

            var fab = String(p.fabric || '').trim();
            if (fab) {
                var fk = fab.toLowerCase();
                if (!fabricLabels[fk]) fabricLabels[fk] = fab;
                fabricCounts[fk] = (fabricCounts[fk] || 0) + 1;
            }

            var isInStock = p.in_stock !== false && Number(p.stock_qty ?? 1) > 0 && p.status !== 'out_of_stock';
            if (isInStock) inStockCount++;
            else preOrderCount++;
            if (dtIsProductNew(p)) newArrivalCount++;
            if (dtHasProductVideo(p)) hasVideoCount++;

            var pr = Number(p.effective_price || p.price || 0);
            var op = p.show_sale === false ? 0 : Number(p.old_price || 0);
            var dc = op > pr && pr > 0 ? Math.round(((op - pr) / op) * 100) : Number(p.discount || 0);
            discValues.push(dc);
        });

        var colWrap = document.getElementById('mfColourSwatches');
        if (colWrap) {
            var colKeys = Object.keys(colorCounts).sort(function (a, b) {
                return colorCounts[b] - colorCounts[a] || colorLabels[a].localeCompare(colorLabels[b]);
            });
            if (colKeys.length > 0) {
                colWrap.innerHTML = colKeys
                    .map(function (ck) {
                        var name = colorLabels[ck];
                        var hex = dtResolveColorHex(name, colorHexMap);
                        var isLight = /^#(fff|fef|faf|f5e|f8f|fdf)/i.test(hex);
                        var isAct = (st.colors || []).indexOf(name) !== -1;
                        return (
                            '<button type="button" class="mf-swatch-item' +
                            (isAct ? ' active' : '') +
                            '" data-mf-type="color" data-mf-val="' +
                            dtEsc(name) +
                            '" aria-pressed="' +
                            (isAct ? 'true' : 'false') +
                            '">' +
                            '<span class="mf-swatch-circle' +
                            (isLight ? ' is-light' : '') +
                            '" style="background:' +
                            dtEsc(hex) +
                            ';"></span>' +
                            '<span class="mf-swatch-label">' +
                            dtEsc(name) +
                            '</span>' +
                            '<span class="mf-chip-cnt">' +
                            colorCounts[ck] +
                            '</span>' +
                            '</button>'
                        );
                    })
                    .join('');
            } else {
                colWrap.innerHTML = '<p class="mf-empty-hint">No live colour swatches found in active catalog.</p>';
            }
        }

        // 4. Size Panel
        var sizeWrap = document.getElementById('mfSizeOptions');
        if (sizeWrap) {
            var sizeKeys = Object.keys(sizeCounts).sort(function (a, b) {
                return dtOrderSize(sizeLabels[a]) - dtOrderSize(sizeLabels[b]) || sizeLabels[a].localeCompare(sizeLabels[b]);
            });
            if (sizeKeys.length > 0) {
                sizeWrap.innerHTML = sizeKeys
                    .map(function (sk) {
                        var name = sizeLabels[sk];
                        var isAct = (st.sizes || []).indexOf(name) !== -1;
                        return (
                            '<button type="button" class="mf-chip' +
                            (isAct ? ' active' : '') +
                            '" data-mf-type="size" data-mf-val="' +
                            dtEsc(name) +
                            '" aria-pressed="' +
                            (isAct ? 'true' : 'false') +
                            '"><span>' +
                            dtEsc(name) +
                            '</span><span class="mf-chip-cnt">' +
                            sizeCounts[sk] +
                            '</span></button>'
                        );
                    })
                    .join('');
            } else {
                sizeWrap.innerHTML = '<p class="mf-empty-hint">No size options available in live catalog.</p>';
            }
        }

        // 5. Fabric Panel
        var fabWrap = document.getElementById('mfFabricOptions');
        if (fabWrap) {
            var fabKeys = Object.keys(fabricCounts).sort(function (a, b) {
                return fabricCounts[b] - fabricCounts[a] || fabricLabels[a].localeCompare(fabricLabels[b]);
            });
            if (fabKeys.length > 0) {
                fabWrap.innerHTML = fabKeys
                    .map(function (fk) {
                        var name = fabricLabels[fk];
                        var isAct = (st.fabrics || []).indexOf(name) !== -1;
                        return (
                            '<button type="button" class="mf-chip' +
                            (isAct ? ' active' : '') +
                            '" data-mf-type="fabric" data-mf-val="' +
                            dtEsc(name) +
                            '" aria-pressed="' +
                            (isAct ? 'true' : 'false') +
                            '"><span>' +
                            dtEsc(name) +
                            '</span><span class="mf-chip-cnt">' +
                            fabricCounts[fk] +
                            '</span></button>'
                        );
                    })
                    .join('');
            } else {
                fabWrap.innerHTML = '<p class="mf-empty-hint">No fabric details configured on live products yet.</p>';
            }
        }

        // 6. Discount Panel (only real matching tiers)
        var discWrap = document.getElementById('mfDiscountOptions');
        if (discWrap) {
            var tiers = [5, 10, 15, 20, 25, 30, 40, 50];
            var matchedTiers = [];
            tiers.forEach(function (t) {
                var cnt = discValues.filter(function (d) {
                    return d >= t;
                }).length;
                if (cnt > 0) matchedTiers.push({ tier: t, count: cnt });
            });
            if (matchedTiers.length > 0) {
                discWrap.innerHTML = matchedTiers
                    .map(function (mt) {
                        var isAct = Number(st.minDiscount || 0) === mt.tier;
                        return (
                            '<button type="button" class="mf-chip' +
                            (isAct ? ' active' : '') +
                            '" data-mf-type="discount" data-mf-val="' +
                            mt.tier +
                            '" aria-pressed="' +
                            (isAct ? 'true' : 'false') +
                            '"><span>' +
                            mt.tier +
                            '% &amp; above</span><span class="mf-chip-cnt">' +
                            mt.count +
                            '</span></button>'
                        );
                    })
                    .join('');
            } else {
                discWrap.innerHTML = '<p class="mf-empty-hint">No discounted offers are active right now.</p>';
            }
        }

        // 7. Availability & Highlights Panel
        var avWrap = document.getElementById('mfAvailabilityOptions');
        if (avWrap) {
            var avItems = [];
            if (inStockCount > 0) avItems.push({ val: 'In Stock', label: 'In Stock', count: inStockCount });
            if (preOrderCount > 0) avItems.push({ val: 'Pre-Order', label: 'Pre-Order', count: preOrderCount });
            if (newArrivalCount > 0) avItems.push({ val: 'New Arrival', label: 'New Arrival', count: newArrivalCount });
            if (hasVideoCount > 0) avItems.push({ val: 'Has Video', label: 'Has Reel / Video', count: hasVideoCount });
            if (avItems.length > 0) {
                avWrap.innerHTML = avItems
                    .map(function (it) {
                        var isAct = (st.availability || []).indexOf(it.val) !== -1;
                        return (
                            '<button type="button" class="mf-chip' +
                            (isAct ? ' active' : '') +
                            '" data-mf-type="availability" data-mf-val="' +
                            dtEsc(it.val) +
                            '" aria-pressed="' +
                            (isAct ? 'true' : 'false') +
                            '"><span>' +
                            dtEsc(it.label) +
                            '</span><span class="mf-chip-cnt">' +
                            it.count +
                            '</span></button>'
                        );
                    })
                    .join('');
            } else {
                avWrap.innerHTML = '<p class="mf-empty-hint">Availability syncs directly from live inventory.</p>';
            }
        }
    };

    window.masterFilterState = {
        category: window.initialCategory || 'All',
        searchQuery: window.initialSearchQuery || '',
        colors: [],
        sizes: [],
        fabrics: [],
        subcategories:
            window.initialSubCategory && window.initialSubCategory !== 'All' ? [window.initialSubCategory] : [],
        minPrice: 0,
        maxPrice: 30000,
        minDiscount: 0,
        availability: [],
        sortBy: 'recommended',
    };

    /* ── Live SQL Category & Sub-Category Dictionary (Zero Hardcoded Fake Taxonomies) ── */
    var catSource = [];
    var DT_NO_IMAGE = '/assets/images/no-image.svg';

    /** Real photo for a category */
    function catCircleImage(c) {
        var img = c && typeof c === 'object' ? String(c.image || '') : '';
        if (!img || img === DT_NO_IMAGE || c.has_image === false) {
            img = '';
        }
        if (!img) {
            var cn = String((c && (c.name || c.title)) || '').toLowerCase();
            var hit = (window.allProducts || []).find(function (p) {
                return p && p.has_photo && String(p.category || p.category_name || '').toLowerCase() === cn;
            });
            img = hit ? hit.image : '';
        }
        return img;
    }

    /** Real photo finder for SQL subcategories */
    function getSubcategoryImage(catName, subItem) {
        var cn = String(catName || '')
            .toLowerCase()
            .trim();
        var subVal = String((subItem && (subItem.val || subItem.label || subItem.name)) || '')
            .toLowerCase()
            .trim();
        var keywords =
            subItem && subItem.keywords
                ? subItem.keywords
                : subVal.split(/[\s,\-+&]+/).filter(function (k) {
                      return k.length > 2;
                  });

        var hit = (window.allProducts || []).find(function (p) {
            if (!p || !p.has_photo || !p.image || p.image === DT_NO_IMAGE) return false;
            var pCat = String(p.category || p.category_name || '')
                .toLowerCase()
                .trim();
            if (pCat !== cn) return false;
            var pSub = String(p.sub_category || p.subcategory || '')
                .toLowerCase()
                .trim();
            if (pSub && pSub === subVal) return true;
            var pAll = (pSub + ' ' + String(p.fabric || '') + ' ' + String(p.name || p.title || '')).toLowerCase();
            return keywords.some(function (kw) {
                return pAll.indexOf(kw.toLowerCase()) !== -1;
            });
        });
        if (hit && hit.image) return hit.image;

        var catHit = (window.allProducts || []).find(function (p) {
            if (!p || !p.has_photo || !p.image || p.image === DT_NO_IMAGE) return false;
            return (
                String(p.category || p.category_name || '')
                    .toLowerCase()
                    .trim() === cn
            );
        });
        return catHit && catHit.image ? catHit.image : '';
    }

    var subCategoryData = {
        All: [{ label: 'All Items', icon: '', gradient: 'gradient-1', type: 'all', val: 'All' }],
    };

    function syncShopHeaderAndFilterCategoryUi(availCats) {
        var st = window.masterFilterState || { category: 'All' };
        var curCatLower = String(st.category || 'All')
            .toLowerCase()
            .trim();

        // 1. Desktop Sidebar Category Chips (#sec-category .sf-chips)
        var sfCatWrap = document.querySelector('#sec-category .sf-chips');
        if (sfCatWrap) {
            var sfHtml =
                '<button type="button" class="sf-chip' +
                (curCatLower === 'all' ? ' active' : '') +
                '" data-sf-type="category" data-sf-val="All" aria-pressed="' +
                (curCatLower === 'all' ? 'true' : 'false') +
                '">All Collections</button>';
            availCats.forEach(function (c) {
                var isAct = curCatLower === c.name.toLowerCase();
                var safeName = dtEsc(c.name);
                sfHtml +=
                    '<button type="button" class="sf-chip' +
                    (isAct ? ' active' : '') +
                    '" data-sf-type="category" data-sf-val="' +
                    safeName +
                    '" aria-pressed="' +
                    (isAct ? 'true' : 'false') +
                    '">' +
                    safeName +
                    '</button>';
            });
            sfCatWrap.innerHTML = sfHtml;
            if (!sfCatWrap.dataset.liveCatBound) {
                sfCatWrap.dataset.liveCatBound = '1';
                sfCatWrap.addEventListener('click', function (ev) {
                    var chip = ev.target.closest('.sf-chip[data-sf-type="category"]');
                    if (!chip) return;
                    var val = chip.dataset.sfVal || 'All';
                    window.filterByBanner(val);
                });
            }
        }

        // 2. Attached Header Category Bar (#mainCatSliderTrack)
        var hdrTrack = document.getElementById('mainCatSliderTrack');
        if (hdrTrack) {
            var reelsBtn = hdrTrack.querySelector('.subnav-reels-btn');
            var allBtnHtml =
                '<button type="button" class="subnav-item main-cat-tab' +
                (curCatLower === 'all' ? ' active' : '') +
                '" data-cat="All"' +
                (curCatLower === 'all' ? ' aria-current="page"' : '') +
                '><svg class="subnav-icon" viewBox="0 0 24 24"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg><span>All Categories</span></button>';
            var catTabsHtml = availCats
                .map(function (c) {
                    var isAct = curCatLower === c.name.toLowerCase();
                    var safeName = dtEsc(c.name);
                    return (
                        '<button type="button" class="subnav-item main-cat-tab' +
                        (isAct ? ' active' : '') +
                        '" data-cat="' +
                        safeName +
                        '"' +
                        (isAct ? ' aria-current="page"' : '') +
                        '>' +
                        safeName +
                        '</button>'
                    );
                })
                .join('');
            hdrTrack.innerHTML = allBtnHtml + catTabsHtml;
            if (reelsBtn) hdrTrack.appendChild(reelsBtn);
            if (!hdrTrack.dataset.liveTabBound) {
                hdrTrack.dataset.liveTabBound = '1';
                hdrTrack.addEventListener('click', function (ev) {
                    var tab = ev.target.closest('.main-cat-tab');
                    if (!tab) return;
                    var cat = tab.dataset.cat || 'All';
                    tab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                    window.filterByBanner(cat);
                });
            }
        }

        // 3. Mobile Filter Modal Category Chips synced with live counts via populateLiveMobileFilters()
        if (typeof window.populateLiveMobileFilters === 'function') {
            window.populateLiveMobileFilters();
        }
        if (typeof window.dtSyncBadges === 'function') {
            window.dtSyncBadges('shop_sync');
        } else if (typeof window.updateGlobalBadges === 'function') {
            window.updateGlobalBadges();
        }
    }

    window.rebuildShopTaxonomyFromLiveData = function () {
        subCategoryData = {
            All: [{ label: 'All Items', icon: '', gradient: 'gradient-1', type: 'all', val: 'All' }],
        };

        var activeProds = (Array.isArray(window.allProducts) ? window.allProducts : []).filter(function (p) {
            if (!p) return false;
            var status = String(p.status || 'active').toLowerCase();
            var stock = p.stock_qty !== undefined && p.stock_qty !== null ? Number(p.stock_qty) : 1;
            return status !== 'draft' && status !== 'out_of_stock' && stock > 0;
        });

        var prodCountByCat = {};
        var prodSubsByCat = {};
        activeProds.forEach(function (p) {
            var cn = String(p.category || p.category_name || '').trim();
            if (!cn) return;
            var cKey = cn.toLowerCase();
            prodCountByCat[cKey] = (prodCountByCat[cKey] || 0) + 1;
            var subName = String(p.sub_category || p.subcategory || '').trim();
            if (subName) {
                if (!prodSubsByCat[cKey]) prodSubsByCat[cKey] = {};
                var sKey = subName.toLowerCase();
                if (!prodSubsByCat[cKey][sKey]) {
                    prodSubsByCat[cKey][sKey] = { name: subName, count: 0, image: p.has_photo ? p.image : '' };
                }
                prodSubsByCat[cKey][sKey].count += 1;
                if (!prodSubsByCat[cKey][sKey].image && p.has_photo && p.image)
                    prodSubsByCat[cKey][sKey].image = p.image;
            }
        });

        var globalSubs = Array.isArray(window.allSubCategories) ? window.allSubCategories : [];
        var rawCats =
            Array.isArray(window.allAvailableCategories) && window.allAvailableCategories.length > 0
                ? window.allAvailableCategories
                : Array.isArray(window.allCategories) && window.allCategories.length > 0
                  ? window.allCategories
                  : [];

        var availCats = [];
        var uniqueCatMap = {};

        rawCats.forEach(function (c) {
            var cName = typeof c === 'string' ? c.trim() : String((c && (c.name || c.title)) || '').trim();
            if (!cName || cName.toLowerCase() === 'all') return;
            var cKey = cName.toLowerCase();
            if (uniqueCatMap[cKey]) return;
            var liveCount =
                typeof c === 'object' && c.live_product_count !== undefined && c.live_product_count !== null
                    ? Number(c.live_product_count)
                    : activeProds.length > 0
                      ? prodCountByCat[cKey] || 0
                      : Number((c && c.products_count) || 0);
            if (liveCount <= 0) return;
            uniqueCatMap[cKey] = true;
            var cImg = typeof c === 'string' ? catCircleImage({ name: cName }) : catCircleImage(c);
            availCats.push({
                name: cName,
                image: cImg,
                count: liveCount,
                subcategories: Array.isArray(c && c.subcategories) ? c.subcategories : [],
            });
        });

        activeProds.forEach(function (p) {
            var cName = String(p.category || p.category_name || '').trim();
            if (!cName) return;
            var cKey = cName.toLowerCase();
            if (uniqueCatMap[cKey]) return;
            uniqueCatMap[cKey] = true;
            var cImg = catCircleImage({ name: cName, image: p.has_photo ? p.image : '' });
            availCats.push({
                name: cName,
                image: cImg,
                count: prodCountByCat[cKey] || 1,
                subcategories: [],
            });
        });

        catSource = availCats;

        availCats.forEach(function (c) {
            var displayName = c.name;
            var catKey = displayName.toLowerCase();
            var cImg = c.image || catCircleImage(c);

            subCategoryData['All'].push({ label: displayName, img: cImg, type: 'category', val: displayName });

            var list = [
                { label: 'All Categories', icon: '', gradient: 'gradient-1', type: 'all', val: 'All' },
                { label: 'All ' + displayName, img: cImg, icon: '', type: 'cat_all', val: displayName },
            ];

            var addedMap = {};
            var pushRealSub = function (sObj) {
                if (!sObj || !sObj.name) return;
                var sName = String(sObj.name).trim();
                if (!sName) return;
                var sKey = sName.toLowerCase();
                var sCount =
                    sObj.live_product_count !== undefined && sObj.live_product_count !== null
                        ? Number(sObj.live_product_count)
                        : Number(
                              sObj.count ||
                                  (prodSubsByCat[catKey] && prodSubsByCat[catKey][sKey]
                                      ? prodSubsByCat[catKey][sKey].count
                                      : 0)
                          );
                if (sCount <= 0 || addedMap[sKey]) return;
                addedMap[sKey] = true;
                var sImg =
                    sObj.image && sObj.image !== DT_NO_IMAGE
                        ? sObj.image
                        : getSubcategoryImage(displayName, { val: sName });
                list.push({ label: sName, val: sName, img: sImg, type: 'subcategory', keywords: [sKey] });
            };

            c.subcategories.forEach(pushRealSub);
            globalSubs.forEach(function (gs) {
                if (!gs) return;
                if (
                    String(gs.category_name || '')
                        .trim()
                        .toLowerCase() === catKey
                )
                    pushRealSub(gs);
            });
            if (prodSubsByCat[catKey]) {
                Object.keys(prodSubsByCat[catKey]).forEach(function (sk) {
                    pushRealSub(prodSubsByCat[catKey][sk]);
                });
            }

            subCategoryData[displayName] = list;
            subCategoryData[catKey] = list;
            if (displayName.slice(-1) === 's') {
                subCategoryData[displayName.slice(0, -1)] = list;
                subCategoryData[displayName.slice(0, -1).toLowerCase()] = list;
            } else {
                subCategoryData[displayName + 's'] = list;
                subCategoryData[(displayName + 's').toLowerCase()] = list;
            }
        });

        syncShopHeaderAndFilterCategoryUi(availCats);
    };

    function dtEsc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    window.rebuildShopTaxonomyFromLiveData();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            syncShopHeaderAndFilterCategoryUi(catSource);
        });
    }

    /* ── Render Round Sub-Categories Slider with Auto-Conversion ── */
    window.renderSubCategories = function (mainCat) {
        var track = document.getElementById('catSliderTrack');
        if (!track) return;

        var currentSelectedCat =
            window.masterFilterState && window.masterFilterState.category
                ? window.masterFilterState.category.toLowerCase().trim()
                : 'all';
        var currentSubs =
            window.masterFilterState && window.masterFilterState.subcategories
                ? window.masterFilterState.subcategories.map(function (s) {
                      return s.toLowerCase();
                  })
                : [];
        var currentFabrics =
            window.masterFilterState && window.masterFilterState.fabrics
                ? window.masterFilterState.fabrics.map(function (f) {
                      return f.toLowerCase();
                  })
                : [];

        var list = [];
        if (!mainCat || mainCat.toLowerCase() === 'all') {
            list = subCategoryData['All'] || [];
        } else {
            list = subCategoryData[mainCat] || subCategoryData[mainCat.toLowerCase()] || subCategoryData['All'] || [];
        }

        track.innerHTML = list
            .map(function (item, _idx) {
                var itemVal = (item.val || '').toLowerCase();
                var isAct = false;
                if (item.type === 'all') {
                    isAct =
                        (currentSelectedCat === 'all' || currentSelectedCat === '') &&
                        currentSubs.length === 0 &&
                        currentFabrics.length === 0;
                } else if (item.type === 'cat_all') {
                    isAct =
                        currentSelectedCat !== 'all' &&
                        currentSelectedCat !== '' &&
                        currentSubs.length === 0 &&
                        currentFabrics.length === 0;
                } else if (item.type === 'category') {
                    isAct = itemVal === currentSelectedCat;
                } else if (item.type === 'subcategory') {
                    isAct = currentSubs.indexOf(itemVal) !== -1;
                } else if (item.type === 'fabric') {
                    isAct = currentFabrics.indexOf(itemVal) !== -1;
                }

                var circleContent = '';
                if (item.img) {
                    circleContent =
                        '<img src="' +
                        dtEsc(item.img) +
                        '" alt="' +
                        dtEsc(item.label) +
                        '" loading="lazy" onerror="this.onerror=null;this.src=\'' +
                        DT_NO_IMAGE +
                        "';this.style.opacity='.5';\" />";
                } else {
                    circleContent =
                        '<span class="cat-icon" aria-hidden="true" style="display:flex;align-items:center;justify-content:center;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>';
                }

                return (
                    '<button class="cat-item ' +
                    (isAct ? 'active' : '') +
                    '" data-type="' +
                    dtEsc(item.type || '') +
                    '" data-val="' +
                    dtEsc(item.val || '') +
                    '" aria-pressed="' +
                    (isAct ? 'true' : 'false') +
                    '" aria-label="' +
                    dtEsc(item.label) +
                    '">' +
                    '<div class="cat-ring">' +
                    '<div class="cat-circle ' +
                    dtEsc(item.gradient || '') +
                    '">' +
                    circleContent +
                    '</div>' +
                    '</div>' +
                    '<span class="cat-label">' +
                    dtEsc(item.label) +
                    '</span>' +
                    '</button>'
                );
            })
            .join('');

        // Bind clicks on round sub-category items
        track.querySelectorAll('.cat-item').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var type = btn.dataset.type;
                var val = btn.dataset.val;
                var st = window.masterFilterState;

                if (type === 'all') {
                    // Clicked 'All Items'
                    st.category = 'All';
                    st.subcategories = [];
                    st.fabrics = [];
                    window.renderSubCategories('All');
                } else if (type === 'category') {
                    // Clicked a main category circle from the All view (e.g. Saree, Lehenga, Gown, Kurti)
                    st.category = val;
                    st.subcategories = [];
                    st.fabrics = [];
                    // AUTO-CONVERT SLIDER TO THAT CATEGORY'S SUBCATEGORIES!
                    window.renderSubCategories(val);
                } else if (type === 'cat_all') {
                    // Clicked 'All <Category>' circle inside a category sub-view
                    st.subcategories = [];
                    st.fabrics = [];
                    track.querySelectorAll('.cat-item').forEach(function (b) {
                        b.classList.remove('active');
                        b.setAttribute('aria-pressed', 'false');
                    });
                    btn.classList.add('active');
                    btn.setAttribute('aria-pressed', 'true');
                } else if (type === 'subcategory') {
                    // Clicked a specific subcategory circle
                    var idx = st.subcategories.indexOf(val);
                    if (idx !== -1) {
                        st.subcategories.splice(idx, 1);
                    } else {
                        st.subcategories = [val]; // select this subcategory
                    }
                    st.fabrics = [];
                    track.querySelectorAll('.cat-item').forEach(function (b) {
                        b.classList.remove('active');
                        b.setAttribute('aria-pressed', 'false');
                    });
                    if (st.subcategories.length > 0) {
                        btn.classList.add('active');
                        btn.setAttribute('aria-pressed', 'true');
                    } else {
                        var firstBtn = track.querySelector('.cat-item');
                        if (firstBtn) {
                            firstBtn.classList.add('active');
                            firstBtn.setAttribute('aria-pressed', 'true');
                        }
                    }
                } else if (type === 'fabric') {
                    // Clicked a specific fabric circle
                    var fIdx = st.fabrics.indexOf(val);
                    if (fIdx !== -1) {
                        st.fabrics.splice(fIdx, 1);
                    } else {
                        st.fabrics = [val];
                    }
                    st.subcategories = [];
                    track.querySelectorAll('.cat-item').forEach(function (b) {
                        b.classList.remove('active');
                        b.setAttribute('aria-pressed', 'false');
                    });
                    if (st.fabrics.length > 0) {
                        btn.classList.add('active');
                        btn.setAttribute('aria-pressed', 'true');
                    }
                }

                btn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });

                // Sync header subnav tabs
                document.querySelectorAll('.main-cat-tab').forEach(function (t) {
                    var tCat = (t.dataset.cat || '').toLowerCase();
                    var isMatch =
                        (st.category.toLowerCase() === 'all' && (tCat === 'all' || tCat === '')) ||
                        tCat === st.category.toLowerCase();
                    t.classList.toggle('active', isMatch);
                    if (isMatch) t.setAttribute('aria-current', 'page');
                    else t.removeAttribute('aria-current');
                });

                // Sync sidebar category chips
                document.querySelectorAll('.sf-chip[data-sf-type="category"]').forEach(function (ci) {
                    ci.classList.toggle('active', ci.dataset.sfVal.toLowerCase() === st.category.toLowerCase());
                });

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

    function escShopAttr(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function syncShopCatalogDom(liveList) {
        if (!Array.isArray(liveList)) return;
        products = liveList;
        window.shopProductsData = liveList;
        window.allProducts = liveList;
        window.catalogProducts = liveList;
        window.products = liveList;

        var pGrid = document.getElementById('productsGrid') || document.querySelector('.products-grid');
        if (!pGrid) return;

        var byId = {};
        liveList.forEach(function (p) {
            if (p && p.id) byId[String(p.id)] = p;
        });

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
            var price = Number(prod.effective_price || prod.price || 0);
            var oldP = prod.show_sale === false ? 0 : Number(prod.old_price || 0);
            var disc = oldP > price ? Math.round(((oldP - price) / oldP) * 100) : Number(prod.discount || 0);
            var img = prod.primary_image || prod.image || '/assets/images/no-image.svg';
            var cols = Array.isArray(prod.colors) ? prod.colors : [];
            var szs = Array.isArray(prod.sizes || prod.size) ? prod.sizes || prod.size : ['Free Size'];

            card.dataset.sku = prod.sku || '';
            card.dataset.sellingType = prod.selling_type || 'single_piece';
            card.dataset.rating = String(Number(prod.rating || 0).toFixed(1));
            card.dataset.reviewsCount = String(Number(prod.reviews_count || 0));
            card.dataset.soldQty = String(Number(prod.sold_qty || 0));
            card.dataset.isFeatured = prod.is_featured ? '1' : '0';
            card.dataset.isBestseller = prod.is_bestseller ? '1' : '0';
            card.dataset.category = prod.category_name || prod.category || '';
            card.dataset.subcategory = prod.subcategory || '';
            card.dataset.price = String(price);
            card.dataset.color = prod.color || cols.join(', ');
            card.dataset.size = szs.join(',');
            card.dataset.fabric = prod.fabric || '';
            card.dataset.discount = String(disc);
            card.dataset.hasVideo = dtHasProductVideo(prod) ? '1' : '0';
            card.dataset.isNew = dtIsProductNew(prod) ? '1' : '0';
            card.dataset.isNewArrival =
                Number(prod.is_new_arrival || 0) === 1 || prod.is_new_arrival === true ? '1' : '0';
            card.dataset.createdAt = prod.created_at || '';
            card.dataset.stock =
                prod.in_stock !== false && Number(prod.stock_qty ?? 1) > 0 && prod.status !== 'out_of_stock'
                    ? 'In Stock'
                    : 'Pre-Order';

            var imgEl = card.querySelector('.card-img');
            if (imgEl && img) imgEl.src = img;
            var imgWrap = card.querySelector('.card-image-wrap');
            var oldBadge = card.querySelector('.card-image-wrap .card-badge');
            var oldSkuRow = card.querySelector('.card-sku-rating-row');
            var oldSkuEl = card.querySelector('.card-sku-text');
            if (oldSkuEl) oldSkuEl.remove();
            var badgeVal = String(prod.badge || '').trim();
            var badgeCls = badgeVal
                ? 'badge-' + badgeVal.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
                : '';
            if (imgWrap) {
                if (badgeVal) {
                    if (!oldBadge) {
                        oldBadge = document.createElement('span');
                        imgWrap.appendChild(oldBadge);
                    }
                    oldBadge.className = 'card-badge ' + badgeCls;
                    oldBadge.textContent = badgeVal;
                } else if (oldBadge) {
                    oldBadge.remove();
                }
            }
            var bodyEl = card.querySelector('.card-body');
            if (bodyEl) {
                var tagRow = bodyEl.querySelector('.card-meta-tag-row');
                if (tagRow) {
                    var rmBadge = tagRow.querySelector('.card-detail-badge');
                    if (rmBadge) rmBadge.remove();
                    var rmRate = tagRow.querySelector('.card-rating-badge');
                    if (rmRate) rmRate.remove();
                    if (!tagRow.children.length) tagRow.remove();
                }
                var looseRate = bodyEl.querySelector('.card-rating-badge');
                if (looseRate) looseRate.remove();
            }
            if (imgWrap) {
                var rVal = Number(prod.rating || 0);
                var rCnt = Number(prod.reviews_count || 0);
                var oldMr = imgWrap.querySelector('.dt-myntra-rating');
                if (rVal > 0 && rCnt > 0) {
                    var rCls = rVal >= 4 ? 'is-good' : rVal >= 3 ? 'is-mid' : 'is-low';
                    var rCntTxt = rCnt >= 1000 ? (rCnt / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(rCnt);
                    if (!oldMr) {
                        oldMr = document.createElement('span');
                        imgWrap.appendChild(oldMr);
                    }
                    oldMr.className = 'dt-myntra-rating ' + rCls;
                    oldMr.setAttribute('aria-label', rVal.toFixed(1) + ' stars from ' + rCnt + (rCnt === 1 ? ' review' : ' reviews'));
                    oldMr.innerHTML =
                        '<span class="dt-mr-val">' +
                        rVal.toFixed(1) +
                        '</span><svg class="dt-mr-star" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
                        '<span class="dt-mr-sep" aria-hidden="true">|</span>' +
                        '<span class="dt-mr-cnt">' +
                        escShopAttr(rCntTxt) +
                        '</span>';
                    imgWrap.classList.add('has-myntra-rating');
                } else {
                    if (oldMr) oldMr.remove();
                    imgWrap.classList.remove('has-myntra-rating');
                }
            }
            if (oldSkuRow && !oldSkuRow.children.length) oldSkuRow.remove();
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
            if (colTxt && cols.length) colTxt.textContent = cols.length + (cols.length === 1 ? ' Colour' : ' Colours');
            var szTxt = card.querySelector('.card-sizes-text');
            if (szTxt && szs.length) szTxt.textContent = szs.join(', ');
        });

        liveList.forEach(function (prod) {
            var pid = String(prod.id || '');
            if (!pid || seenIds[pid]) return;
            var title = prod.name || prod.title || 'Ethnic Attire';
            var cat = prod.category_name || prod.category || 'Sarees';
            var price = Number(prod.effective_price || prod.price || 0);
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
            art.setAttribute('aria-label', title);
            art.dataset.productId = pid;
            art.dataset.sku = prod.sku || '';
            art.dataset.sellingType = prod.selling_type || 'single_piece';
            art.dataset.rating = String(Number(prod.rating || 0).toFixed(1));
            art.dataset.reviewsCount = String(Number(prod.reviews_count || 0));
            art.dataset.soldQty = String(Number(prod.sold_qty || 0));
            art.dataset.isFeatured = prod.is_featured ? '1' : '0';
            art.dataset.isBestseller = prod.is_bestseller ? '1' : '0';
            art.dataset.category = cat;
            art.dataset.subcategory = prod.subcategory || '';
            art.dataset.price = String(price);
            art.dataset.color = prod.color || cols.join(', ');
            art.dataset.size = szs.join(',');
            art.dataset.fabric = prod.fabric || '';
            art.dataset.discount = String(disc);
            art.dataset.hasVideo = dtHasProductVideo(prod) ? '1' : '0';
            art.dataset.isNew = dtIsProductNew(prod) ? '1' : '0';
            art.dataset.isNewArrival =
                Number(prod.is_new_arrival || 0) === 1 || prod.is_new_arrival === true ? '1' : '0';
            art.dataset.createdAt = prod.created_at || '';
            art.dataset.stock =
                prod.in_stock !== false && Number(prod.stock_qty ?? 1) > 0 && prod.status !== 'out_of_stock'
                    ? 'In Stock'
                    : 'Pre-Order';
            var _newRVal = Number(prod.rating || 0);
            var _newRCnt = Number(prod.reviews_count || 0);
            var _newRCls = _newRVal >= 4 ? 'is-good' : _newRVal >= 3 ? 'is-mid' : 'is-low';
            var _newRCntTxt = _newRCnt >= 1000 ? (_newRCnt / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(_newRCnt);
            var _newMyntraHtml =
                _newRVal > 0 && _newRCnt > 0
                    ? '<span class="dt-myntra-rating ' +
                      _newRCls +
                      '" aria-label="' +
                      _newRVal.toFixed(1) +
                      ' stars from ' +
                      _newRCnt +
                      (_newRCnt === 1 ? ' review' : ' reviews') +
                      '"><span class="dt-mr-val">' +
                      _newRVal.toFixed(1) +
                      '</span><svg class="dt-mr-star" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><span class="dt-mr-sep" aria-hidden="true">|</span><span class="dt-mr-cnt">' +
                      escShopAttr(_newRCntTxt) +
                      '</span></span>'
                    : '';
            art.innerHTML =
                '<div class="card-image-wrap' +
                (_newMyntraHtml ? ' has-myntra-rating' : '') +
                '">' +
                '<a href="/product.php?id=' +
                escShopAttr(pid) +
                '" style="display:block;width:100%;height:100%;">' +
                '<img src="' +
                escShopAttr(img) +
                '" alt="' +
                escShopAttr(title) +
                '" class="card-img" loading="lazy" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" />' +
                '</a>' +
                '<button type="button" class="card-wishlist-btn" data-id="' +
                escShopAttr(pid) +
                '" aria-label="Wishlist" aria-pressed="false" onclick="event.preventDefault();event.stopPropagation();if(typeof window.dtToggleWishlist===\'function\'){window.dtToggleWishlist(' +
                Number(pid) +
                ');}else if(typeof window.toggleWishlistProduct===\'function\'){window.toggleWishlistProduct(' +
                Number(pid) +
                ');}">' +
                '<svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg></button>' +
                '<button type="button" class="card-mobile-qv-btn quick-view-btn" data-id="' +
                escShopAttr(pid) +
                '" aria-label="Quick View" onclick="event.preventDefault();event.stopPropagation();if(typeof window.openQV===\'function\'){window.openQV(' +
                Number(pid) +
                ');}else if(typeof window.openQuickViewModal===\'function\'){window.openQuickViewModal(' +
                Number(pid) +
                ');}">' +
                '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg></button>' +
                '<div class="card-quick-view" aria-hidden="true"><button type="button" class="quick-view-btn" data-id="' +
                escShopAttr(pid) +
                '" onclick="event.preventDefault();event.stopPropagation();if(typeof window.openQV===\'function\'){window.openQV(' +
                Number(pid) +
                ');}else if(typeof window.openQuickViewModal===\'function\'){window.openQuickViewModal(' +
                Number(pid) +
                ');}">Quick View</button></div>' +
                '<button type="button" class="card-share-btn" data-id="' +
                escShopAttr(pid) +
                '" aria-label="Share" onclick="event.stopPropagation();event.preventDefault();if(typeof window.shareProductCard===\'function\'){window.shareProductCard(' +
                Number(pid) +
                ');}">' +
                '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button>' +
                (disc > 0 ? '<span class="dt-card-off-ribbon">' + disc + '% OFF</span>' : '') +
                (prod.badge
                    ? '<span class="card-badge badge-' +
                      escShopAttr(
                          String(prod.badge)
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, '-')
                              .replace(/^-+|-+$/g, '')
                      ) +
                      '">' +
                      escShopAttr(prod.badge) +
                      '</span>'
                    : '') +
                _newMyntraHtml +
                '</div>' +
                '<div class="card-body">' +
                '<h3 class="card-name"><a href="/product.php?id=' +
                escShopAttr(pid) +
                '">' +
                escShopAttr(title) +
                '</a></h3>' +
                '<div class="card-price-row">' +
                '<div class="card-price-left"><span class="card-price">₹' +
                Math.round(price).toLocaleString('en-IN') +
                '</span>' +
                (oldP > price
                    ? '<span class="card-old-price">₹' + Math.round(oldP).toLocaleString('en-IN') + '</span>'
                    : '') +
                '</div>' +
                '<span class="card-colors-text">' +
                cols.length +
                (cols.length === 1 ? ' Colour' : ' Colours') +
                '</span></div></div>';
            if (pGrid.firstChild) pGrid.insertBefore(art, pGrid.firstChild);
            else pGrid.appendChild(art);
        });
        if (typeof window.populateLiveMobileFilters === 'function') {
            window.populateLiveMobileFilters();
        }
        if (typeof window.dtSyncBadges === 'function') {
            window.dtSyncBadges('shop_sync');
        } else if (typeof window.updateGlobalBadges === 'function') {
            window.updateGlobalBadges();
        }
    }

    window.addEventListener('dt:order-completed', function () {
        fetch('/api/products.php', { cache: 'no-store', credentials: 'same-origin' })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .then(function (res) {
                if (res && res.success && Array.isArray(res.products)) {
                    syncShopCatalogDom(res.products);
                    window.applyMasterFilters();
                }
            })
            .catch(function () {});
    });

    window.applyMasterFilters = function () {
        var st = window.masterFilterState;
        var cardElems = document.querySelectorAll('.product-card');
        var total = 0;
        var targetCat = (st.category || 'All').toLowerCase().trim();

        cardElems.forEach(function (card) {
            var cardCat = (card.dataset.category || '').toLowerCase().trim();
            var normCardCat = cardCat.replace(/s$/i, '');
            var normTargetCat = targetCat.replace(/s$/i, '');
            var catMatch =
                targetCat === 'all' ||
                (targetCat === 'new arrivals' && card.dataset.isNew === '1') ||
                cardCat === targetCat ||
                (normCardCat && normCardCat === normTargetCat);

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
                        var cardColor = (card.dataset.color || '').toLowerCase();
                        colorMatch = wantColors.some(function (c) {
                            return cardColor.indexOf(String(c).toLowerCase()) !== -1;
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
            if (st.fabrics && st.fabrics.length > 0) {
                var cardFabric = (card.dataset.fabric || '').toLowerCase();
                fabricMatch = st.fabrics.some(function (f) {
                    return cardFabric.indexOf(f.toLowerCase()) !== -1 || f.toLowerCase().indexOf(cardFabric) !== -1;
                });
            }

            var subcatMatch = true;
            if (st.subcategories && st.subcategories.length > 0) {
                var cardSub = (card.dataset.subcategory || '').toLowerCase().trim();
                var cardFab = (card.dataset.fabric || '').toLowerCase().trim();
                subcatMatch = st.subcategories.some(function (subVal) {
                    var sVal = String(subVal || '')
                        .toLowerCase()
                        .trim();
                    if (!sVal) return true;
                    if (cardSub)
                        return cardSub === sVal || cardSub.indexOf(sVal) !== -1 || sVal.indexOf(cardSub) !== -1;
                    return cardFab === sVal;
                });
            }

            var discount = parseInt(card.dataset.discount || '0');
            var discountMatch = discount >= st.minDiscount;

            var stockMatch = true;
            if (st.availability && st.availability.length > 0) {
                stockMatch = st.availability.every(function (av) {
                    if (av === 'In Stock') return card.dataset.stock === 'In Stock';
                    if (av === 'Pre-Order') return card.dataset.stock === 'Pre-Order';
                    if (av === 'New Arrival') return card.dataset.isNew === '1';
                    if (av === 'Has Video') return card.dataset.hasVideo === '1';
                    return card.dataset.stock === av;
                });
            }

            var searchMatch = true;
            if (st.searchQuery && st.searchQuery.trim().length > 0) {
                var rawQ = st.searchQuery.toLowerCase().trim();
                rawQ = rawQ.replace(/\b(sarees|lehengas|gowns|kurtis)\b/g, function (m) {
                    return m.slice(0, -1);
                });
                var searchTokens = rawQ.split(/[\s,\-+]+/).filter(function (t) {
                    return t.length > 0;
                });

                var cardName = (
                    card.querySelector('.card-name') ? card.querySelector('.card-name').textContent : ''
                ).toLowerCase();
                var cardAria = (card.getAttribute('aria-label') || '').toLowerCase();
                var cardCatText = (card.dataset.category || '').toLowerCase();
                var cardSubText = (card.dataset.subcategory || '').toLowerCase();
                var cardFabricText = (card.dataset.fabric || '').toLowerCase();
                var cardColorText = (card.dataset.color || '').toLowerCase();
                var cardSku = (card.dataset.sku || '').toLowerCase();

                var corpus =
                    cardName +
                    ' ' +
                    cardAria +
                    ' ' +
                    cardCatText +
                    ' ' +
                    cardSubText +
                    ' ' +
                    cardFabricText +
                    ' ' +
                    cardColorText +
                    ' ' +
                    cardSku;
                if (
                    corpus.indexOf('varanasi') !== -1 ||
                    corpus.indexOf('kadwa') !== -1 ||
                    corpus.indexOf('katan') !== -1
                ) {
                    corpus += ' banarasi banaras';
                }
                if (corpus.indexOf('kanjivaram') !== -1 || corpus.indexOf('brocade') !== -1) {
                    corpus += ' kanchipuram zari silk';
                }
                if (corpus.indexOf('paithani') !== -1) {
                    corpus += ' yeola silk maharashtra';
                }

                var matchCount = 0;
                searchTokens.forEach(function (token) {
                    var tokenBase = token.length > 3 && token.slice(-1) === 's' ? token.slice(0, -1) : token;
                    if (corpus.indexOf(token) !== -1 || corpus.indexOf(tokenBase) !== -1) {
                        matchCount++;
                    }
                });

                var minReq = searchTokens.length === 1 ? 1 : Math.max(1, Math.ceil(searchTokens.length * 0.5));
                searchMatch = matchCount >= minReq;
            }

            var isMatch =
                catMatch &&
                subcatMatch &&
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

        // Per-refresh merchandising seed (Flipkart/Amazon-style fresh order every reload on /shop!)
        if (!window.dtShopRefreshSeed) {
            var prevShopSeed = 0;
            try {
                prevShopSeed = parseInt(sessionStorage.getItem('dt_shop_last_seed') || '0', 10) || 0;
            } catch (_e) {}
            var freshShopSeed = (((Date.now() & 0xfffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 1;
            if (freshShopSeed === prevShopSeed) freshShopSeed = (freshShopSeed + 7919) >>> 0;
            window.dtShopRefreshSeed = freshShopSeed;
            try {
                sessionStorage.setItem('dt_shop_last_seed', String(freshShopSeed));
            } catch (_e) {}
        }
        var dtShopJitter = function (id, salt) {
            var x = (Number(window.dtShopRefreshSeed || 1) ^ (Number(id || 0) * 2654435761) ^ (Number(salt || 0) * 1597334677)) >>> 0;
            x ^= x << 13;
            x ^= x >>> 17;
            x ^= x << 5;
            return (x >>> 0) / 4294967296;
        };

        // Handle sorting
        // - 'recommended' (default): Flipkart/Amazon-style per-refresh rotation (guaranteed fresh #1 card on reload)
        // - 'newest': strictly created_at DESC, id DESC (newest added product ALWAYS #1)
        // - 'trending': real D1 trending score + gentle seeded tie-break
        var sortMode = st.sortBy || 'recommended';
        var grid = document.getElementById('productsGrid');
        if (grid) {
            var sortedCards = Array.from(cardElems);
            sortedCards.sort(function (a, b) {
                var pA = parseInt(a.dataset.price, 10) || 0,
                    pB = parseInt(b.dataset.price, 10) || 0;
                var dA = parseInt(a.dataset.discount || '0', 10),
                    dB = parseInt(b.dataset.discount || '0', 10);
                var idA = parseInt(a.dataset.productId || '0', 10),
                    idB = parseInt(b.dataset.productId || '0', 10);
                var tA = Date.parse(String(a.dataset.createdAt || '').replace(' ', 'T')) || 0,
                    tB = Date.parse(String(b.dataset.createdAt || '').replace(' ', 'T')) || 0;
                if (sortMode === 'price_asc') return pA - pB || idB - idA;
                if (sortMode === 'price_desc') return pB - pA || idB - idA;
                if (sortMode === 'discount') return dB - dA || idB - idA;
                if (sortMode === 'newest') return tB - tA || idB - idA;
                if (sortMode === 'trending') {
                    var tScore = function (el, id) {
                        return (
                            (parseInt(el.dataset.soldQty || '0', 10) || 0) * 3 +
                            (el.dataset.isBestseller === '1' ? 40 : 0) +
                            (el.dataset.isFeatured === '1' ? 25 : 0) +
                            (el.dataset.isNewArrival === '1' ? 15 : 0) +
                            (parseInt(el.dataset.reviewsCount || '0', 10) || 0) * 2 +
                            (parseFloat(el.dataset.rating || '0') || 0) * 3 +
                            dtShopJitter(id, 41) * 14
                        );
                    };
                    return tScore(b, idB) - tScore(a, idA) || idB - idA;
                }
                // recommended: fresh per-refresh order weighted slightly toward new/featured/bestseller
                var rScore = function (el, id) {
                    var boost =
                        (el.dataset.isNewArrival === '1' ? 0.18 : 0) +
                        (el.dataset.isFeatured === '1' ? 0.14 : 0) +
                        (el.dataset.isBestseller === '1' ? 0.12 : 0);
                    return dtShopJitter(id, 17) + boost;
                };
                return rScore(b, idB) - rScore(a, idA) || idB - idA;
            });

            // Guarantee visible #1 card changes on every reload when >= 2 matching cards exist
            if (sortMode === 'recommended') {
                var visibleSorted = sortedCards.filter(function (c) {
                    return c.style.display !== 'none';
                });
                if (visibleSorted.length >= 2) {
                    var prevFirst = '';
                    try {
                        prevFirst = String(sessionStorage.getItem('dt_shop_prev_first') || '');
                    } catch (_e) {}
                    if (
                        grid.dataset.dtShopSeedApplied !== String(window.dtShopRefreshSeed) &&
                        prevFirst &&
                        String(visibleSorted[0].dataset.productId || '') === prevFirst
                    ) {
                        var firstIdx = sortedCards.indexOf(visibleSorted[0]);
                        var secondIdx = sortedCards.indexOf(visibleSorted[1]);
                        if (firstIdx !== -1 && secondIdx !== -1) {
                            var tmpCard = sortedCards[firstIdx];
                            sortedCards[firstIdx] = sortedCards[secondIdx];
                            sortedCards[secondIdx] = tmpCard;
                        }
                    }
                    if (grid.dataset.dtShopSeedApplied !== String(window.dtShopRefreshSeed)) {
                        var newFirst = sortedCards.find(function (c) {
                            return c.style.display !== 'none';
                        });
                        if (newFirst && newFirst.dataset.productId) {
                            try {
                                sessionStorage.setItem('dt_shop_prev_first', String(newFirst.dataset.productId));
                            } catch (_e) {}
                        }
                    }
                }
            }

            sortedCards.forEach(function (c) {
                grid.appendChild(c);
            });
            if (grid.dataset.dtShopSeedApplied !== String(window.dtShopRefreshSeed)) {
                grid.dataset.dtShopSeedApplied = String(window.dtShopRefreshSeed);
                if (sortMode === 'recommended' || sortMode === 'trending') {
                    grid.classList.remove('dt-fresh-grid');
                    void grid.offsetWidth;
                    grid.classList.add('dt-fresh-grid');
                }
            }
        }

        // Show/Hide Empty State
        var noMsg = document.getElementById('noProductsMsg');
        if (noMsg) noMsg.style.display = total === 0 ? 'block' : 'none';

        // Update product count label
        var ptbCount = document.getElementById('ptbCount');
        var totalCatalog =
            window.allProducts && window.allProducts.length ? window.allProducts.length : cardElems.length;
        if (ptbCount) {
            if (total === totalCatalog) {
                ptbCount.textContent = 'Showing ' + total + ' Products';
            } else {
                ptbCount.textContent = 'Showing ' + total + ' of ' + totalCatalog + ' Products';
            }
        }

        // Sync Mobile Apply button text if exists
        var mfApplyBtn = document.getElementById('mfApplyBtn');
        if (mfApplyBtn) mfApplyBtn.textContent = 'Apply Filters (' + total + ')';

        // Render Active Filter Tags
        renderActiveTags();

        // Sync Desktop Sidebar badges
        syncSidebarUI();
    };

    window.refreshShopFeed = function () {
        var btn = document.getElementById('shopRefreshBtn');
        if (btn) {
            btn.classList.remove('is-spinning');
            void btn.offsetWidth;
            btn.classList.add('is-spinning');
            setTimeout(function () {
                btn.classList.remove('is-spinning');
            }, 620);
        }
        window.dtShopRefreshSeed = (((Date.now() & 0xfffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 1;
        try {
            sessionStorage.setItem('dt_shop_last_seed', String(window.dtShopRefreshSeed));
        } catch (_e) {}
        if (window.masterFilterState) {
            window.masterFilterState.sortBy = 'recommended';
            var sel = document.getElementById('ptbSortSelect');
            if (sel) sel.value = 'recommended';
            document.querySelectorAll('.sort-option').forEach(function (o) {
                var act = o.dataset.sort === 'recommended';
                o.classList.toggle('active', act);
                o.setAttribute('aria-checked', act ? 'true' : 'false');
            });
        }
        var gridEl = document.getElementById('productsGrid');
        if (gridEl) delete gridEl.dataset.dtShopSeedApplied;
        window.applyMasterFilters();
        if (typeof window.showToast === 'function') window.showToast('Fresh picks shuffled', 'filter');
    };

    /* Apply URL query presets (?sort=newest, ?new_arrival=1, ?filter=new) */
    try {
        var qs = new URLSearchParams(window.location.search || '');
        var qSort = String(qs.get('sort') || '').toLowerCase();
        if (qSort === 'popular') qSort = 'trending';
        if (['recommended', 'newest', 'trending', 'price_asc', 'price_desc', 'discount'].indexOf(qSort) !== -1) {
            window.masterFilterState.sortBy = qSort;
            var initSortEl = document.getElementById('ptbSortSelect');
            if (initSortEl) initSortEl.value = qSort;
            document.querySelectorAll('.sort-option').forEach(function (o) {
                var act = o.dataset.sort === qSort;
                o.classList.toggle('active', act);
                o.setAttribute('aria-checked', act ? 'true' : 'false');
            });
        }
        if (qs.get('new_arrival') === '1' || String(qs.get('filter') || '').toLowerCase() === 'new') {
            if (window.masterFilterState.availability.indexOf('New Arrival') === -1) {
                window.masterFilterState.availability.push('New Arrival');
            }
        }
        // Special Offers auto-filter (?sale=1, ?offers=1, ?offer=1, ?deals=1, ?discount=1)
        var isOfferParam =
            qs.get('sale') === '1' ||
            qs.get('offers') === '1' ||
            qs.get('offer') === '1' ||
            qs.get('deals') === '1' ||
            qs.get('discount') === '1' ||
            String(qs.get('filter') || '').toLowerCase() === 'offers' ||
            String(qs.get('filter') || '').toLowerCase() === 'sale';
        if (isOfferParam) {
            window.masterFilterState.minDiscount = Math.max(1, Number(window.masterFilterState.minDiscount || 0));
            if (!qSort) {
                window.masterFilterState.sortBy = 'discount';
                var offerSortEl = document.getElementById('ptbSortSelect');
                if (offerSortEl) offerSortEl.value = 'discount';
                document.querySelectorAll('.sort-option').forEach(function (o) {
                    var act = o.dataset.sort === 'discount';
                    o.classList.toggle('active', act);
                    o.setAttribute('aria-checked', act ? 'true' : 'false');
                });
            }
        }
    } catch (_e) {}

    syncShopCatalogDom(window.shopProductsData || products);
    if (typeof window.populateLiveMobileFilters === 'function') window.populateLiveMobileFilters();
    window.applyMasterFilters();
    if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();

    function renderActiveTags() {
        var bar = document.getElementById('activeFilterBar');
        var wrap = document.getElementById('activeFilterTagsWrap');
        if (!bar || !wrap) return;

        var st = window.masterFilterState;
        var tags = [];

        if (st.searchQuery && st.searchQuery.trim().length > 0) {
            tags.push({ label: 'Search: &ldquo;' + st.searchQuery + '&rdquo;', type: 'search' });
        }
        if (st.category && st.category !== 'All') {
            tags.push({ label: st.category, type: 'category', val: st.category });
        }
        var b = window.dtGetPriceBounds();
        if (st.minPrice > b.min || st.maxPrice < b.max) {
            tags.push({
                label: '₹' + Math.round(st.minPrice).toLocaleString('en-IN') + ' - ₹' + Math.round(st.maxPrice).toLocaleString('en-IN'),
                type: 'price',
            });
        }
        if (st.colors && st.colors.length > 0) {
            st.colors.forEach(function (c) {
                tags.push({ label: c, type: 'color', val: c });
            });
        }
        if (st.sizes && st.sizes.length > 0) {
            st.sizes.forEach(function (s) {
                tags.push({ label: 'Size: ' + s, type: 'size', val: s });
            });
        }
        if (st.subcategories && st.subcategories.length > 0) {
            st.subcategories.forEach(function (sc) {
                tags.push({ label: sc, type: 'subcategory', val: sc });
            });
        }
        if (st.fabrics && st.fabrics.length > 0) {
            st.fabrics.forEach(function (f) {
                tags.push({ label: f, type: 'fabric', val: f });
            });
        }
        if (st.minDiscount > 0) {
            tags.push({
                label: st.minDiscount === 1 ? 'Special Offers Only' : st.minDiscount + '%+ Off',
                type: 'discount',
            });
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
                        '\')" aria-label="Remove filter" style="display:inline-flex;align-items:center;justify-content:center;line-height:1;"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button></span>'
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
        if (type === 'search') {
            st.searchQuery = '';
            var sInput = document.getElementById('searchInput');
            var mInput = document.getElementById('mobileSearchInput');
            if (sInput) sInput.value = '';
            if (mInput) mInput.value = '';
            var sClr = document.getElementById('searchClearBtn');
            var mClr = document.getElementById('mobileSearchClearBtn');
            if (sClr) sClr.style.display = 'none';
            if (mClr) mClr.style.display = 'none';
        } else if (type === 'category') {
            st.category = 'All';
            st.subcategories = [];
            st.fabrics = [];
            window.renderSubCategories('All');
            document.querySelectorAll('.sf-chip[data-sf-type="category"]').forEach(function (ci) {
                ci.classList.toggle('active', ci.dataset.sfVal === 'All');
            });
            document.querySelectorAll('.main-cat-tab').forEach(function (t) {
                t.classList.toggle('active', (t.dataset.cat || '').toLowerCase() === 'all');
            });
        } else if (type === 'subcategory') {
            st.subcategories = st.subcategories.filter(function (x) {
                return x !== val;
            });
            var track = document.getElementById('catSliderTrack');
            if (track) {
                var btn = track.querySelector('.cat-item[data-val="' + val + '"]');
                if (btn) {
                    btn.classList.remove('active');
                    btn.setAttribute('aria-pressed', 'false');
                }
                if (st.subcategories.length === 0) {
                    var firstBtn = track.querySelector('.cat-item');
                    if (firstBtn) {
                        firstBtn.classList.add('active');
                        firstBtn.setAttribute('aria-pressed', 'true');
                    }
                }
            }
        } else if (type === 'price') {
            var pb = window.dtGetPriceBounds();
            _dtUserChangedPrice = false;
            st.minPrice = pb.min;
            st.maxPrice = pb.max;
            var sfMin = document.getElementById('sfPriceMin'),
                sfMax = document.getElementById('sfPriceMax');
            if (sfMin && sfMax) {
                sfMin.value = pb.min;
                sfMax.value = pb.max;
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
            var trackF = document.getElementById('catSliderTrack');
            if (trackF) {
                var btnF = trackF.querySelector('.cat-item[data-val="' + val + '"]');
                if (btnF) {
                    btnF.classList.remove('active');
                    btnF.setAttribute('aria-pressed', 'false');
                }
            }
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
        var sb = window.dtGetPriceBounds();
        var priceAct = st.minPrice > sb.min || st.maxPrice < sb.max;
        var totalActive =
            (st.category !== 'All' ? 1 : 0) +
            st.colors.length +
            st.sizes.length +
            st.fabrics.length +
            (st.minDiscount > 0 ? 1 : 0) +
            st.availability.length +
            (priceAct ? 1 : 0);
        var mainBadge = document.getElementById('sfActiveBadge');
        if (mainBadge) {
            mainBadge.style.display = totalActive > 0 ? 'inline-flex' : 'none';
            mainBadge.textContent = totalActive;
        }

        // Section Badges
        updateSecBadge('sec-category', 'badge-category', st.category !== 'All', st.category);
        updateSecBadge('sec-price', 'badge-price', priceAct, 'Custom');
        updateSecBadge('sec-color', 'badge-color', st.colors.length > 0, st.colors.length);
        updateSecBadge('sec-size', 'badge-size', st.sizes.length > 0, st.sizes.length);
        updateSecBadge('sec-fabric', 'badge-fabric', st.fabrics.length > 0, st.fabrics.length);
        updateSecBadge(
            'sec-discount',
            'badge-discount',
            st.minDiscount > 0,
            st.minDiscount === 1 ? 'Offers' : st.minDiscount + '%+'
        );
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
        if (tab.closest('#mainCatSliderTrack')) return;
        tab.addEventListener('click', function () {
            document.querySelectorAll('.main-cat-tab').forEach(function (t) {
                t.classList.remove('active');
                t.removeAttribute('aria-current');
            });
            tab.classList.add('active');
            tab.setAttribute('aria-current', 'page');
            tab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });

            var cat = tab.dataset.cat;
            window.masterFilterState.category = cat;
            window.masterFilterState.subcategories = [];
            window.masterFilterState.fabrics = [];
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
        if (chip.closest('#sec-category .sf-chips')) return;
        chip.addEventListener('click', function () {
            var type = chip.dataset.sfType;
            var val = chip.dataset.sfVal;
            var st = window.masterFilterState;

            if (type === 'category') {
                st.category = val;
                st.subcategories = [];
                st.fabrics = [];
                document.querySelectorAll('.main-cat-tab').forEach(function (t) {
                    var tCat = (t.dataset.cat || '').toLowerCase();
                    var isMatch =
                        (val.toLowerCase() === 'all' && (tCat === 'all' || tCat === '')) || tCat === val.toLowerCase();
                    t.classList.toggle('active', isMatch);
                    if (isMatch) t.setAttribute('aria-current', 'page');
                    else t.removeAttribute('aria-current');
                });
                window.renderSubCategories(val);
            } else if (type === 'size') {
                var idx = st.sizes.indexOf(val);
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
    var mfRangeMin = document.getElementById('mfPriceMin');
    var mfRangeMax = document.getElementById('mfPriceMax');

    /* Track manual slider drag cleanly */
    if (mfRangeMin && mfRangeMax) {
        mfRangeMin.addEventListener('input', function () {
            _dtUserChangedPrice = true;
        });
        mfRangeMax.addEventListener('input', function () {
            _dtUserChangedPrice = true;
        });
    }

    function updateSfRange() {
        if (!sfMin || !sfMax) return;
        var mn = parseInt(sfMin.value, 10);
        var mx = parseInt(sfMax.value, 10);
        var lo = parseInt(sfMin.min, 10);
        var hi = parseInt(sfMin.max, 10);
        var span = Math.max(1, hi - lo);

        if (mn > mx - 500) {
            if (this === sfMin) mn = mx - 500;
            else mx = mn + 500;
            sfMin.value = mn;
            sfMax.value = mx;
        }

        if (sfFill) {
            sfFill.style.left = ((mn - lo) / span) * 100 + '%';
            sfFill.style.right = 100 - ((mx - lo) / span) * 100 + '%';
        }
        if (sfMinL) sfMinL.textContent = '₹' + mn.toLocaleString('en-IN');
        if (sfMaxL) sfMaxL.textContent = '₹' + mx.toLocaleString('en-IN');

        _dtUserChangedPrice = true;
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

    var _sfRangeTimer = null;
    function updateSfRangeDebounced() {
        var ctx = this;
        clearTimeout(_sfRangeTimer);
        _sfRangeTimer = setTimeout(function () {
            updateSfRange.call(ctx);
        }, 120);
    }
    if (sfMin && sfMax) {
        sfMin.addEventListener('input', updateSfRangeDebounced);
        sfMax.addEventListener('input', updateSfRangeDebounced);
    }

    /* Desktop Price Preset Chips click (skip #mfOverlay — delegated there) */
    document.querySelectorAll('.price-preset-chip').forEach(function (chip) {
        if (chip.closest('#mfOverlay')) return;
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
        var rb = window.dtGetPriceBounds();
        _dtUserChangedPrice = false;
        window.masterFilterState = {
            category: 'All',
            searchQuery: (window.masterFilterState && window.masterFilterState.searchQuery) || '',
            colors: [],
            sizes: [],
            subcategories: [],
            fabrics: [],
            minPrice: rb.min,
            maxPrice: rb.max,
            minDiscount: 0,
            availability: [],
            sortBy: 'recommended',
        };
        if (sfMin && sfMax) {
            sfMin.value = rb.min;
            sfMax.value = rb.max;
            updateSfRange.call(sfMin);
            _dtUserChangedPrice = false;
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
            var wishBtn = e.target.closest('.card-wishlist-btn');
            if (wishBtn) {
                if (wishBtn.hasAttribute('onclick')) return;
                e.stopPropagation();
                e.preventDefault();
                var id = wishBtn.dataset.id;
                if (typeof window.dtToggleWishlist === 'function') {
                    window.dtToggleWishlist(id);
                    return;
                }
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
                if (qvBtn.hasAttribute('onclick')) return;
                e.stopPropagation();
                e.preventDefault();
                var hostCard = qvBtn.closest('[data-product-id], [data-id]');
                var qvId = qvBtn.dataset.id || (hostCard && (hostCard.dataset.productId || hostCard.dataset.id));
                if (typeof window.openQV === 'function') {
                    window.openQV(qvId);
                } else if (typeof window.openQuickViewModal === 'function') {
                    window.openQuickViewModal(qvId);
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

        var wishTarget = e.target.closest('#wishlistBtn, #smartNavWishlist, #moreWishlistAction');
        if (wishTarget) {
            if (wishTarget.hasAttribute('onclick')) return;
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
            if (document.hidden) return;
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
        st.subcategories = [];
        st.fabrics = [];
        document.querySelectorAll('.main-cat-tab').forEach(function (t) {
            var tCat = (t.dataset.cat || '').toLowerCase();
            var isMatch =
                (catName.toLowerCase() === 'all' && (tCat === 'all' || tCat === '')) || tCat === catName.toLowerCase();
            t.classList.toggle('active', isMatch);
            if (isMatch) t.setAttribute('aria-current', 'page');
            else t.removeAttribute('aria-current');
        });
        document.querySelectorAll('.sf-chip[data-sf-type="category"]').forEach(function (ci) {
            ci.classList.toggle('active', ci.dataset.sfVal.toLowerCase() === catName.toLowerCase());
        });
        window.renderSubCategories(catName);
        window.applyMasterFilters();
        if (typeof window.syncMobileFilterUI === 'function') window.syncMobileFilterUI();
    };

    /* Initial Sub-Categories and Master Filter Execution */
    var initialCategory = window.masterFilterState.category || 'All';
    if (window.initialSearchQuery) {
        var sInput = document.getElementById('searchInput');
        var mInput = document.getElementById('mobileSearchInput');
        if (sInput) sInput.value = window.initialSearchQuery;
        if (mInput) mInput.value = window.initialSearchQuery;
        var sClr = document.getElementById('searchClearBtn');
        var mClr = document.getElementById('mobileSearchClearBtn');
        if (sClr) sClr.style.display = 'flex';
        if (mClr) mClr.style.display = 'flex';
    }

    // Sync subnav tabs
    document.querySelectorAll('.main-cat-tab').forEach(function (t) {
        var tCat = (t.dataset.cat || '').toLowerCase();
        var isMatch =
            (initialCategory.toLowerCase() === 'all' && (tCat === 'all' || tCat === '')) ||
            tCat === initialCategory.toLowerCase();
        t.classList.toggle('active', isMatch);
        if (isMatch) t.setAttribute('aria-current', 'page');
        else t.removeAttribute('aria-current');
    });

    window.renderSubCategories(initialCategory);
    window.applyMasterFilters();

    /* Live SQL Category & Sub-Category Non-Refresh Sync */
    (function initShopSqlLiveTaxonomySync() {
        var lastTaxSig = '';
        function computeTaxSig(cats, subs) {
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
                        return [s.category_name, s.name, s.live_product_count || 0];
                    })
                )
            );
        }
        lastTaxSig = computeTaxSig(window.allAvailableCategories || window.allCategories, window.allSubCategories);

        var lastProdSig = '';
        function computeProdSig(list) {
            return JSON.stringify(
                (list || []).map(function (p) {
                    return [p.id, p.title || p.name, p.effective_price ?? p.price, p.stock_qty, p.status, p.badge];
                })
            );
        }
        lastProdSig = computeProdSig(window.shopProductsData || products);

        async function refreshShopProductsLive() {
            try {
                var data = typeof window.dtCoalescedGetJson === 'function'
                    ? await window.dtCoalescedGetJson('/api/products.php?limit=200')
                    : await (async function () {
                        var res = await fetch('/api/products.php?limit=200', { cache: 'no-store', credentials: 'same-origin' });
                        if (!res.ok) return null;
                        return await res.json();
                    })();
                if (!data || !data.success || !Array.isArray(data.products)) return;
                var nextSig = computeProdSig(data.products);
                if (nextSig !== lastProdSig) {
                    lastProdSig = nextSig;
                    syncShopCatalogDom(data.products);
                    window.applyMasterFilters();
                }
            } catch {
                /* ignore live product sync network failure */
            }
        }

        async function refreshShopCategoriesLive() {
            try {
                var res = await fetch('/api/categories.php', { cache: 'no-store', credentials: 'same-origin' });
                if (!res.ok) return;
                var data = await res.json();
                if (!data || !data.success) return;
                var nextCats = Array.isArray(data.categories) ? data.categories : [];
                var nextAvail = Array.isArray(data.available_categories) ? data.available_categories : [];
                var nextSubs = Array.isArray(data.available_subcategories) ? data.available_subcategories : [];
                var sig = computeTaxSig(nextAvail.length ? nextAvail : nextCats, nextSubs);
                if (sig !== lastTaxSig) {
                    lastTaxSig = sig;
                    window.allCategories = nextCats;
                    window.allAvailableCategories = nextAvail;
                    window.allSubCategories = nextSubs;
                    if (typeof window.rebuildShopTaxonomyFromLiveData === 'function') {
                        window.rebuildShopTaxonomyFromLiveData();
                    }
                    var curCat = (window.masterFilterState && window.masterFilterState.category) || 'All';
                    window.renderSubCategories(curCat);
                    window.applyMasterFilters();
                }
            } catch {
                /* ignore live category sync network failure */
            }
        }

        function refreshShopLiveAll() {
            refreshShopProductsLive();
            refreshShopCategoriesLive();
        }

        setInterval(function () {
            var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
            if (document.hidden || (c && (c.saveData || /^(slow-2g|2g)$/i.test(String(c.effectiveType || ''))))) return;
            refreshShopLiveAll();
        }, 60000);
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) refreshShopLiveAll();
        });
        if (typeof BroadcastChannel !== 'undefined') {
            try {
                var ch = new BroadcastChannel('dt_catalog_live_sync');
                ch.onmessage = function () {
                    refreshShopLiveAll();
                };
            } catch {
                /* ignore BroadcastChannel unavailability */
            }
        }
    })();

    // If navigated with category/subcategory/search parameter, smooth scroll to storefront
    if ((initialCategory && initialCategory !== 'All') || window.initialSubCategory || window.initialSearchQuery) {
        setTimeout(function () {
            var grid =
                document.getElementById('productsGrid') ||
                document.querySelector('.products-section') ||
                document.querySelector('.shop-layout');
            if (grid) {
                var offset = grid.getBoundingClientRect().top + window.pageYOffset - 90;
                window.scrollTo({ top: Math.max(0, offset), behavior: 'smooth' });
            }
        }, 150);
    }
})();

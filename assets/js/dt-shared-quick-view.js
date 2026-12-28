/* ── Quick View Controller & State Engine with Colour Option Swatches ── */
(function () {
    var colorHexMap = {
        'Signature Gold': '#C5A049',
        Gold: '#D4AF37',
        Navy: '#1B2A4A',
        'Royal Blue': '#204B8C',
        'Peacock Blue': '#1B5E7A',
        'Midnight Black': '#1A1A1A',
        Black: '#18181B',
        Maroon: '#6D1A24',
        'Deep Wine': '#4A1521',
        Wine: '#581C2F',
        'Ruby Red': '#9E1B32',
        'Bridal Red': '#B22222',
        'Banarasi Red': '#A61C2E',
        Yellow: '#E5A93B',
        'Haldi Yellow': '#EAB308',
        'Golden Ochre': '#C68B29',
        'Emerald Green': '#1E5E3A',
        'Emerald Gold': '#1F6E4A',
        'Mehendi Green': '#3D6B35',
        Pink: '#E88B9E',
        'Rani Pink': '#C2185B',
        'Blush Peach': '#F4B2A0',
        Peach: '#F4A28C',
        Rose: '#D46A84',
        Green: '#2D6A4F',
        Teal: '#1D6870',
        Mint: '#74B39B',
        Red: '#B22222',
        Crimson: '#DC143C',
        Orange: '#D96B27',
        Mustard: '#C88A24',
        'Rust Gold': '#A85A1D',
        White: '#FAF8F5',
        Ivory: '#FFFFF0',
        'Pearl Cream': '#EFEBD9',
        'Royal Purple': '#5B21B6',
        Lavender: '#A78BFA',
        'Champagne Gold': '#DFC58D',
        Standard: '#8A681F',
    };

    var _qvRequestSeq = 0;

    function escQv(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function parseQvList(val, fallbackArr) {
        if (Array.isArray(val) && val.length > 0) {
            return Array.from(
                new Set(
                    val
                        .map(function (v) {
                            return String(v || '').trim();
                        })
                        .filter(Boolean)
                )
            );
        }
        if (typeof val === 'string' && val.trim()) {
            var trimmed = val.trim();
            if (trimmed.charAt(0) === '[') {
                try {
                    var parsed = JSON.parse(trimmed);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        return Array.from(
                            new Set(
                                parsed
                                    .map(function (v) {
                                        return String(v || '').trim();
                                    })
                                    .filter(Boolean)
                            )
                        );
                    }
                } catch (e) {}
            }
            return Array.from(
                new Set(
                    trimmed
                        .split(',')
                        .map(function (s) {
                            return s.trim();
                        })
                        .filter(Boolean)
                )
            );
        }
        return fallbackArr.slice();
    }

    function getQvRole() {
        var user = window.DT_LOGGED_USER || window.DT_CURRENT_USER || window.b2bUser || null;
        if (!user) {
            try {
                var stored = JSON.parse(localStorage.getItem('dtbrands_user') || 'null');
                if (stored && typeof stored === 'object') user = stored;
            } catch (e) {}
        }
        var role = String(
            window.currentUserRole ||
                (window.isWholesaleUser ? 'wholesale' : '') ||
                (user && (user.type || user.role)) ||
                'guest'
        )
            .toLowerCase()
            .trim();
        if (role === 'wholesaler') role = 'wholesale';
        if (role === '' || role === 'retail') role = 'customer';
        if (window.isWholesaleUser && role === 'guest') role = 'wholesale';
        return role;
    }

    function resolveQvPrice(p) {
        if (!p) return 0;
        if (p.effective_price !== undefined && p.effective_price !== null && Number(p.effective_price) >= 0) {
            return Number(p.effective_price);
        }
        if (p.price !== undefined && p.price !== null && Number(p.price) > 0) {
            return Number(p.price);
        }
        var role = getQvRole();
        if (role === 'wholesale' && Number(p.effective_wholesale_price || p.wholesale_price) > 0) {
            return Number(p.effective_wholesale_price || p.wholesale_price);
        }
        if (role === 'reseller' && Number(p.effective_reseller_price || p.reseller_price) > 0) {
            return Number(p.effective_reseller_price || p.reseller_price);
        }
        return Number(p.retail_price || 0);
    }

    // Collect real SQL gallery & variant images of THIS product cleanly (never inject unrelated products)
    function getProductImages(p) {
        var list = [];
        function addImg(u) {
            var s = String(u || '').trim();
            if (!s || s.indexOf('no-image.svg') !== -1 || s.indexOf('placeholder') !== -1) return;
            if (list.indexOf(s) === -1) list.push(s);
        }
        addImg(p.primary_image || p.image);
        parseQvList(p.gallery, []).forEach(addImg);
        parseQvList(p.images, []).forEach(addImg);
        if (Array.isArray(p.variants)) {
            p.variants.forEach(function (v) {
                if (v && v.image) addImg(v.image);
            });
        }
        if (list.length === 0) {
            list.push('/assets/images/no-image.svg');
        }
        return list;
    }

    function upsertCatalogCache(freshProd) {
        if (!freshProd || !freshProd.id) return;
        var pid = Number(freshProd.id);
        [window.allProducts, window.catalogProducts, window.products, window.shopProductsData].forEach(function (arr) {
            if (!Array.isArray(arr)) return;
            var idx = arr.findIndex(function (x) {
                return x && Number(x.id) === pid;
            });
            if (idx >= 0) {
                arr[idx] = Object.assign({}, arr[idx], freshProd);
            } else {
                arr.push(freshProd);
            }
        });
    }

    window.qvSliderInterval = null;

    function renderQVProduct(p, content, overlay) {
        if (!p || !content || !overlay) return;
        window.currentQVProduct = p;

        var pVarsRaw = Array.isArray(p.variants) ? p.variants : [];
        var activePVars = pVarsRaw.filter(function (v) {
            return (
                v &&
                String(v.status || 'active')
                    .toLowerCase()
                    .trim() === 'active'
            );
        });
        var variantColorList = pVarsRaw
            .map(function (v) {
                return String((v && (v.color_name || v.color)) || '').trim();
            })
            .filter(Boolean);
        var variantSizeList = pVarsRaw
            .map(function (v) {
                return String((v && (v.size_name || v.size)) || '').trim();
            })
            .filter(Boolean);
        var hasVariantSizes = activePVars.some(function (v) {
            return Boolean(String(v.size_name || v.size || '').trim());
        });
        var hasColorOnlyVariants = activePVars.length > 0 && !hasVariantSizes;

        var parsedSizes = parseQvList(p.sizes || p.size, hasColorOnlyVariants ? [] : ['Free Size']);
        var sizeArr = hasColorOnlyVariants
            ? []
            : Array.from(new Set(variantSizeList.concat(parsedSizes))).filter(Boolean);
        var colorArr = Array.from(
            new Set(variantColorList.concat(parseQvList(p.colors || p.color, ['Signature Gold'])))
        );
        // Flipkart / Amazon / Myntra rule: never auto-select when multiple options exist
        var availColorCount = colorArr.filter(function (c) {
            return isQvColorInStock(c);
        }).length;
        var defaultColor = colorArr.length === 1 && isQvColorInStock(colorArr[0]) ? colorArr[0] : '';
        var defaultSize = hasColorOnlyVariants ? '' : sizeArr.length === 1 ? sizeArr[0] : '';

        function resolveQvColorImage(name) {
            var norm = String(name || '')
                .toLowerCase()
                .trim();
            if (!norm) return '';
            var mv =
                activePVars.find(function (v) {
                    return (
                        String(v.color_name || v.color || '')
                            .toLowerCase()
                            .trim() === norm && String(v.image || '').trim()
                    );
                }) ||
                pVarsRaw.find(function (v) {
                    return (
                        String(v.color_name || v.color || '')
                            .toLowerCase()
                            .trim() === norm && String(v.image || '').trim()
                    );
                });
            if (mv && mv.image) return String(mv.image).trim();
            if (p.color_image_map && typeof p.color_image_map === 'object') {
                var keys = Object.keys(p.color_image_map);
                for (var ki = 0; ki < keys.length; ki++) {
                    if (String(keys[ki]).toLowerCase().trim() === norm && p.color_image_map[keys[ki]]) {
                        return String(p.color_image_map[keys[ki]]).trim();
                    }
                }
            }
            return '';
        }

        function isQvColorInStock(name) {
            if (!activePVars.length) return true;
            var norm = String(name || '')
                .toLowerCase()
                .trim();
            var matches = activePVars.filter(function (v) {
                return (
                    String(v.color_name || v.color || '')
                        .toLowerCase()
                        .trim() === norm
                );
            });
            if (!matches.length) return false;
            return matches.some(function (v) {
                return typeof v.stock_qty === 'number' ? v.stock_qty > 0 : true;
            });
        }

        var mergedHexMap = Object.assign({}, colorHexMap, p.color_hex_map || {});
        if (Array.isArray(p.variants)) {
            p.variants.forEach(function (v) {
                if (v && v.color_name && v.color_hex) mergedHexMap[v.color_name] = v.color_hex;
            });
        }

        function resolveColorHex(name) {
            var clean = String(name || '').trim();
            if (mergedHexMap[clean]) return mergedHexMap[clean];
            var l = clean.toLowerCase();
            if (l.indexOf('magenta') !== -1 || l.indexOf('rani') !== -1 || l.indexOf('fuchsia') !== -1)
                return '#9D174D';
            if (l.indexOf('maroon') !== -1 || l.indexOf('wine') !== -1 || l.indexOf('burgundy') !== -1)
                return '#6D1A24';
            if (l.indexOf('red') !== -1 || l.indexOf('crimson') !== -1 || l.indexOf('sindoor') !== -1) return '#B22222';
            if (
                l.indexOf('emerald') !== -1 ||
                l.indexOf('green') !== -1 ||
                l.indexOf('mehendi') !== -1 ||
                l.indexOf('olive') !== -1
            )
                return '#1E5E3A';
            if (l.indexOf('peacock') !== -1 || l.indexOf('teal') !== -1 || l.indexOf('turquoise') !== -1)
                return '#0F766E';
            if (l.indexOf('navy') !== -1 || l.indexOf('indigo') !== -1 || l.indexOf('midnight') !== -1)
                return '#1E3A8A';
            if (l.indexOf('blue') !== -1 || l.indexOf('aqua') !== -1) return '#2563EB';
            if (
                l.indexOf('purple') !== -1 ||
                l.indexOf('plum') !== -1 ||
                l.indexOf('violet') !== -1 ||
                l.indexOf('lavender') !== -1
            )
                return '#6D28D9';
            if (
                l.indexOf('pink') !== -1 ||
                l.indexOf('rose') !== -1 ||
                l.indexOf('blush') !== -1 ||
                l.indexOf('peach') !== -1
            )
                return '#DB2777';
            if (
                l.indexOf('orange') !== -1 ||
                l.indexOf('rust') !== -1 ||
                l.indexOf('coral') !== -1 ||
                l.indexOf('terracotta') !== -1
            )
                return '#C2410C';
            if (
                l.indexOf('yellow') !== -1 ||
                l.indexOf('haldi') !== -1 ||
                l.indexOf('mustard') !== -1 ||
                l.indexOf('ochre') !== -1
            )
                return '#D97706';
            if (
                l.indexOf('ivory') !== -1 ||
                l.indexOf('cream') !== -1 ||
                l.indexOf('white') !== -1 ||
                l.indexOf('pearl') !== -1
            )
                return '#EFEBD9';
            if (l.indexOf('black') !== -1 || l.indexOf('charcoal') !== -1 || l.indexOf('obsidian') !== -1)
                return '#18181B';
            if (l.indexOf('silver') !== -1 || l.indexOf('grey') !== -1 || l.indexOf('gray') !== -1) return '#94A3B8';
            return '#C5A049';
        }

        var sizeBtnsHtml = sizeArr
            .map(function (s) {
                var isSzAct =
                    defaultSize && String(s).toLowerCase().trim() === String(defaultSize).toLowerCase().trim();
                return (
                    '<button type="button" class="pdp-size-btn' +
                    (isSzAct ? ' active' : '') +
                    '" data-sz="' +
                    escQv(s) +
                    '">' +
                    escQv(s) +
                    '</button>'
                );
            })
            .join('');

        var hasAnyQvColorPhoto = colorArr.some(function (c) {
            return Boolean(resolveQvColorImage(c));
        });
        var colorSwatchesHtml = colorArr
            .map(function (c) {
                var hex = resolveColorHex(c);
                var cImg = resolveQvColorImage(c);
                var inStk = isQvColorInStock(c);
                var isAct = inStk && defaultColor && c.toLowerCase().trim() === defaultColor.toLowerCase().trim();
                if (cImg) {
                    return (
                        '<button type="button" class="pdp-color-btn pdp-color-photo-btn' +
                        (isAct ? ' active' : '') +
                        (!inStk ? ' is-oos' : '') +
                        '" data-color="' +
                        escQv(c) +
                        '" data-color-img="' +
                        escQv(cImg) +
                        '" title="' +
                        escQv(c) +
                        (!inStk ? ' (Out of stock)' : '') +
                        '" aria-label="' +
                        escQv(c) +
                        '" aria-disabled="' +
                        (inStk ? 'false' : 'true') +
                        '">' +
                        '<img src="' +
                        escQv(cImg) +
                        '" alt="' +
                        escQv(c) +
                        "\" onerror=\"this.style.display='none';this.parentNode.style.backgroundColor='" +
                        escQv(hex) +
                        '\';" loading="lazy" />' +
                        (!inStk ? '<span class="qv-color-oos-tag" aria-hidden="true">OUT</span>' : '') +
                        '</button>'
                    );
                }
                return (
                    '<button type="button" class="pdp-color-btn' +
                    (isAct ? ' active' : '') +
                    (!inStk ? ' is-oos' : '') +
                    '" data-color="' +
                    escQv(c) +
                    '" style="background-color: ' +
                    escQv(hex) +
                    ';" title="' +
                    escQv(c) +
                    (!inStk ? ' (Out of stock)' : '') +
                    '" aria-label="' +
                    escQv(c) +
                    '" aria-disabled="' +
                    (inStk ? 'false' : 'true') +
                    '"><span class="pdp-color-inner-dot"></span></button>'
                );
            })
            .join('');

        var isWish = false;
        if (Array.isArray(window.wishlistState)) {
            isWish = window.wishlistState.some(function (item) {
                return Number(item.id) === Number(p.id);
            });
        }

        var imagesList = getProductImages(p);
        // Ensure every color variant image is present in the slider so tapping any color shows its exact photo
        colorArr.forEach(function (c) {
            var ci = resolveQvColorImage(c);
            if (ci && imagesList.indexOf(ci) === -1) imagesList.push(ci);
        });
        var maxSlides = imagesList.length;
        var currentSlideIndex = 0;

        var slidesHtml = '';
        var dotsHtml = '';
        var thumbsHtml = '';
        var prodTitle = p.name || p.title || 'Ethnic Attire';

        imagesList.forEach(function (imgUrl, idx) {
            slidesHtml +=
                '<div class="qv-slide-img-wrap">' +
                '<img class="qv-slide-img" src="' +
                escQv(imgUrl) +
                '" alt="' +
                escQv(prodTitle) +
                ' - View ' +
                (idx + 1) +
                '" onerror="this.src=\'/assets/images/no-image.svg\';" decoding="async" loading="lazy" />' +
                '</div>';
            dotsHtml += '<div class="qv-dot ' + (idx === 0 ? 'active' : '') + '" data-idx="' + idx + '"></div>';
            thumbsHtml +=
                '<div class="qv-thumb ' +
                (idx === 0 ? 'active' : '') +
                '" data-idx="' +
                idx +
                '">' +
                '<img src="' +
                escQv(imgUrl) +
                '" alt="Thumb ' +
                (idx + 1) +
                '" onerror="this.src=\'/assets/images/no-image.svg\';" decoding="async" loading="lazy" />' +
                '</div>';
        });

        var userRole = getQvRole();
        var isTradeRole = userRole === 'admin' || userRole === 'wholesale' || userRole === 'retailer';
        var isWholesaleRole = userRole === 'wholesale' || !!window.isWholesaleUser;
        var isFullSet = String(p.selling_type || 'single_piece') === 'full_set';
        var isWholesaleLot = isWholesaleRole && !isFullSet;
        var isLotMode = isFullSet || isWholesaleLot;
        var isPurchasable = p.is_purchasable !== false && !(isFullSet && !isTradeRole);

        var effPrice = resolveQvPrice(p);
        var mrpVal = p.show_sale === false ? 0 : Number(p.old_price || 0);
        var discPct =
            mrpVal > effPrice && effPrice > 0
                ? Math.round(((mrpVal - effPrice) / mrpVal) * 100)
                : Math.max(0, Number(p.discount || 0));
        var stockNum = typeof p.stock_qty === 'number' ? p.stock_qty : p.in_stock === false ? 0 : 20;
        var pVariants = Array.isArray(p.variants) ? p.variants : [];
        var fsList =
            Array.isArray(p.full_set_variants) && p.full_set_variants.length > 0 ? p.full_set_variants : pVariants;
        var fullSetPieces = Math.max(1, Number(p.full_set_pieces || fsList.length || p.wholesaler_mcq || 1));
        var wMcq = Math.max(1, parseInt(p.wholesaler_mcq || window.wholesalerMcq || p.moq || p.moq_single, 10) || 1);
        var minQty = isFullSet ? 1 : isWholesaleLot ? wMcq : Math.max(1, Number(p.moq || p.moq_single || 1));
        var qtyStep = isWholesaleLot ? minQty : 1;
        var selectedQty = minQty;
        var canBuyInitial = isFullSet ? p.in_stock !== false : stockNum > 0;
        var qvAtcDefaultLabel = isFullSet
            ? 'ADD FULL SET TO BAG'
            : isWholesaleLot
              ? 'ADD MCQ (' + wMcq + ' PCS)'
              : 'ADD TO BAG';
        var qvBuyDefaultLabel = isFullSet
            ? 'BUY FULL SET NOW'
            : isWholesaleLot
              ? 'BUY MCQ (' + wMcq + ' PCS)'
              : 'BUY NOW';
        var qvPriceSuffix = isLotMode && effPrice > 0 ? ' / pc' : '';

        var lotBreakdownHtml = '';
        if (isFullSet && isTradeRole) {
            var setItems = fsList.length > 0 ? fsList : [{ color: defaultColor, size: defaultSize, sku: p.sku || '' }];
            lotBreakdownHtml =
                '<div class="qv-set-box">' +
                '<div class="qv-set-title">' +
                '<span>B2B Trade Full Set (' +
                fullSetPieces +
                (fullSetPieces === 1 ? ' Piece' : ' Pieces') +
                ')</span>' +
                '<span class="qv-set-meta">' +
                colorArr.length +
                (colorArr.length === 1 ? ' Color' : ' Colors') +
                ' &bull; ' +
                fullSetPieces +
                ' pcs</span>' +
                '</div>' +
                '<div class="qv-set-sub">Complete catalog set with all configured Color &times; Size pieces. Set rate: <strong>₹' +
                Math.round(effPrice * fullSetPieces).toLocaleString('en-IN') +
                '</strong> (₹' +
                Math.round(effPrice).toLocaleString('en-IN') +
                ' / pc)</div>' +
                '<div class="qv-set-grid">' +
                setItems
                    .map(function (fsv) {
                        var cNm = fsv.color_name || fsv.color || 'Standard';
                        var sNm = fsv.size_name || fsv.size || 'Standard';
                        var rSku = fsv.sku || '';
                        return (
                            '<div class="qv-set-chip">' +
                            '<span class="qv-set-dot" style="background:' +
                            escQv(resolveColorHex(cNm)) +
                            ';"></span>' +
                            '<strong class="qv-set-chip-col">' +
                            escQv(cNm) +
                            '</strong>' +
                            '<span class="qv-set-chip-div">/</span>' +
                            '<span>' +
                            escQv(sNm) +
                            '</span>' +
                            (rSku ? '<small class="qv-set-chip-sku">' + escQv(rSku) + '</small>' : '') +
                            '</div>'
                        );
                    })
                    .join('') +
                '</div>' +
                '</div>';
        } else if (isWholesaleLot) {
            var wsItems = pVariants.slice();
            if (wsItems.length === 0) {
                (colorArr.length ? colorArr : ['Standard']).forEach(function (c) {
                    (sizeArr.length ? sizeArr : ['Free Size']).forEach(function (s) {
                        wsItems.push({ color_name: c, size_name: s });
                    });
                });
            }
            lotBreakdownHtml =
                '<div class="qv-set-box">' +
                '<div class="qv-set-title">' +
                '<span>Wholesale MCQ Lot (' +
                wMcq +
                ' Pcs / Lot)</span>' +
                '<span class="qv-set-meta">₹' +
                Math.round(effPrice * wMcq).toLocaleString('en-IN') +
                ' / lot</span>' +
                '</div>' +
                '<div class="qv-set-sub">₹' +
                Math.round(effPrice).toLocaleString('en-IN') +
                ' / piece &bull; Ordered in multiples of <strong>' +
                wMcq +
                ' pcs</strong></div>' +
                '<div class="qv-set-grid">' +
                wsItems
                    .map(function (wsv) {
                        var cNm = wsv.color_name || wsv.color || 'Standard';
                        var sNm = wsv.size_name || wsv.size || 'Standard';
                        return (
                            '<div class="qv-set-chip">' +
                            '<span class="qv-set-dot" style="background:' +
                            escQv(resolveColorHex(cNm)) +
                            ';"></span>' +
                            '<strong class="qv-set-chip-col">' +
                            escQv(cNm) +
                            '</strong>' +
                            '<span class="qv-set-chip-div">/</span>' +
                            '<span>' +
                            escQv(sNm) +
                            '</span>' +
                            '</div>'
                        );
                    })
                    .join('') +
                '</div>' +
                '</div>';
        }

        var initTotalUnits = isFullSet ? selectedQty * fullSetPieces : selectedQty;
        var initTotalPrice = Math.round(effPrice * initTotalUnits);
        var initTotalLabel = isFullSet
            ? 'Total (' + selectedQty + (selectedQty === 1 ? ' Set' : ' Sets') + ' • ' + initTotalUnits + ' pcs)'
            : isWholesaleLot
              ? 'Total (' +
                selectedQty +
                ' pcs • ' +
                Math.max(1, Math.floor(selectedQty / wMcq)) +
                (Math.floor(selectedQty / wMcq) === 1 ? ' Lot' : ' Lots') +
                ')'
              : 'Total (' + selectedQty + (selectedQty === 1 ? ' pc' : ' pcs') + ')';
        var initQtyHint = isFullSet
            ? initTotalUnits + ' physical pieces'
            : isWholesaleLot
              ? selectedQty + ' pieces (' + Math.max(1, Math.floor(selectedQty / wMcq)) + ' MCQ Lot)'
              : stockNum > 0
                ? stockNum + ' in stock'
                : 'Out of stock';

        var stockClass = !canBuyInitial ? 'out' : stockNum <= 10 && !isFullSet ? 'low' : '';
        var stockLabel = !canBuyInitial
            ? 'Out of Stock'
            : isFullSet
              ? 'In Stock • ' + fullSetPieces + ' pcs / set'
              : stockNum <= 10
                ? 'Only ' + stockNum + ' Left'
                : 'In Stock (' + stockNum + ' pcs)';
        var tierBadge = !isPurchasable
            ? 'B2B Trade Exclusive'
            : isFullSet
              ? 'Full Set / pc'
              : isWholesaleLot
                ? 'Wholesale Trade Price'
                : userRole === 'reseller'
                  ? 'Reseller Margin Price'
                  : '';

        content.innerHTML =
            '<div class="modal-image-area-wrap">' +
            '<div class="qv-slider-container" id="qvSliderContainer">' +
            (p.badge ? '<span class="modal-badge-tag">' + escQv(p.badge) + '</span>' : '') +
            '<div class="qv-slider-track" id="qvSliderTrack">' +
            slidesHtml +
            '</div>' +
            (maxSlides > 1
                ? '<button type="button" class="qv-arrow qv-prev-arrow" id="qvPrevArrow" aria-label="Previous image"><svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"></polyline></svg></button>'
                : '') +
            (maxSlides > 1
                ? '<button type="button" class="qv-arrow qv-next-arrow" id="qvNextArrow" aria-label="Next image"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg></button>'
                : '') +
            (maxSlides > 1 ? '<div class="qv-slider-dots" id="qvSliderDots">' + dotsHtml + '</div>' : '') +
            '</div>' +
            (maxSlides > 1 ? '<div class="qv-thumbnails-wrap" id="qvThumbnailsWrap">' + thumbsHtml + '</div>' : '') +
            '</div>' +
            '<div class="modal-details">' +
            '<div class="qv-top-meta-bar">' +
            '<div class="modal-brand-name">' +
            escQv(
                (p.brand || "DT BRAND'S") +
                    (p.category_name || p.category ? ' • ' + (p.category_name || p.category) : '')
            ) +
            '</div>' +
            '<div class="qv-sku-rating-group">' +
            (p.sku ? '<span class="qv-sku-pill" id="qvSkuText">SKU: ' + escQv(p.sku) + '</span>' : '') +
            (Number(p.rating || 0) > 0 && Number(p.reviews_count || 0) > 0
                ? '<span class="qv-rating-pill"><svg width="11" height="11" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
                  Number(p.rating).toFixed(1) +
                  ' (' +
                  Number(p.reviews_count) +
                  ')</span>'
                : '') +
            '</div>' +
            '</div>' +
            '<h2 class="modal-name">' +
            escQv(prodTitle) +
            '</h2>' +
            '<div class="qv-live-status-row">' +
            '<span class="qv-stock-pill ' +
            stockClass +
            '" id="qvStockBadge">' +
            escQv(stockLabel) +
            '</span>' +
            (p.fabric ? '<span class="qv-fabric-pill">' + escQv(p.fabric) + '</span>' : '') +
            (tierBadge ? '<span class="qv-rating-pill">' + escQv(tierBadge) + '</span>' : '') +
            '</div>' +
            '<div class="qv-price-card">' +
            '<div class="qv-price-main-row">' +
            '<span class="qv-price-val" id="qvPriceVal">' +
            (!isPurchasable
                ? 'Trade Exclusive'
                : effPrice > 0
                  ? '₹' + Number(effPrice).toLocaleString('en-IN') + qvPriceSuffix
                  : 'Price on request') +
            '</span>' +
            (isPurchasable && mrpVal > effPrice && !isFullSet
                ? '<span class="qv-mrp-val" id="qvMrpVal">MRP ₹' + Number(mrpVal).toLocaleString('en-IN') + '</span>'
                : '') +
            (isPurchasable && discPct > 0 && !isFullSet
                ? '<span class="qv-discount-badge" id="qvDiscountBadge">' + discPct + '% OFF</span>'
                : '') +
            '</div>' +
            '<span class="qv-tax-line">' +
            (!isPurchasable
                ? 'Full Set catalog lots are restricted to verified Retailers &amp; Wholesalers.'
                : isFullSet
                  ? 'Set Total: ₹' +
                    Math.round(effPrice * fullSetPieces).toLocaleString('en-IN') +
                    ' (' +
                    fullSetPieces +
                    ' pcs) &bull; Inclusive of all taxes'
                  : 'Inclusive of all taxes &bull; 100% Authentic Craftsmanship' +
                    (minQty > 1 ? ' &bull; Min Order: ' + minQty + ' pcs' : '')) +
            '</span>' +
            '</div>' +
            (!isPurchasable
                ? '<div class="qv-set-box" style="margin-top:4px;">' +
                  '<div class="qv-set-title"><span>B2B Trade Gate — Full Set Lot</span></div>' +
                  '<div class="qv-set-sub" style="margin-bottom:10px;">Please sign in with an approved Retailer or Wholesale account to unlock Full Set pricing and ordering.</div>' +
                  '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                  '<a href="/account.php?tab=login" class="pdp-buy-btn qv-btn-gold" style="display:inline-flex;padding:0 16px;text-decoration:none;height:36px;">Partner Sign In</a>' +
                  '<a href="/shop.php?restricted=full_set" class="qv-gate-secondary-link">Browse Single Pieces</a>' +
                  '</div>' +
                  '</div>'
                : (isLotMode
                      ? lotBreakdownHtml +
                        '<div class="pdp-size-section qv-lot-chart-row">' +
                        '<div class="pdp-section-header">' +
                        '<span class="pdp-label-head">' +
                        (isFullSet ? 'FULL SET SPECIFICATIONS' : 'LOT SPECIFICATIONS') +
                        '</span>' +
                        '<button type="button" class="pdp-size-guide-link" id="qvPdBtn">' +
                        '<svg class="pdp-ruler-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.3 8.7 8.7 21.3c-1 1-2.6 1-3.6 0l-2.4-2.4c-1-1-1-2.6 0-3.6L15.3 2.7c1-1 2.6-1 3.6 0l2.4 2.4c1 1 1 2.6 0 3.6Z"></path><path d="m14.5 5.5-2.5 2.5"></path><path d="m11.5 8.5-1.5 1.5"></path><path d="m8.5 11.5-2.5 2.5"></path><path d="m5.5 14.5-1.5 1.5"></path></svg>' +
                        '<span>VIEW SIZE CHART</span>' +
                        '</button>' +
                        '</div>' +
                        '</div>'
                      : '<div class="pdp-color-section">' +
                        '<div class="pdp-section-header">' +
                        '<span class="pdp-label-head">SELECT COLOUR: <strong id="qvSelectedColorName" class="pdp-selected-txt' +
                        (defaultColor ? '' : ' is-prompt') +
                        '">' +
                        escQv(defaultColor || 'Tap to choose') +
                        '</strong></span>' +
                        '</div>' +
                        '<div class="pdp-color-swatches' +
                        (hasAnyQvColorPhoto ? ' qv-color-swatches--photos' : '') +
                        '" id="qvColorWrap">' +
                        colorSwatchesHtml +
                        '</div>' +
                        '</div>' +
                        (sizeArr.length > 0
                            ? '<div class="pdp-size-section" id="qvSizeSection">' +
                              '<div class="pdp-section-header">' +
                              '<span class="pdp-label-head">SELECT SIZE' +
                              (sizeArr.length > 1
                                  ? ': <strong id="qvSelectedSizeName" class="pdp-selected-txt' +
                                    (defaultSize ? '' : ' is-prompt') +
                                    '">' +
                                    escQv(defaultSize || 'Choose size') +
                                    '</strong>'
                                  : '') +
                              '</span>' +
                              '<button type="button" class="pdp-size-guide-link" id="qvPdBtn">' +
                              '<svg class="pdp-ruler-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.3 8.7 8.7 21.3c-1 1-2.6 1-3.6 0l-2.4-2.4c-1-1-1-2.6 0-3.6L15.3 2.7c1-1 2.6-1 3.6 0l2.4 2.4c1 1 1 2.6 0 3.6Z"></path><path d="m14.5 5.5-2.5 2.5"></path><path d="m11.5 8.5-1.5 1.5"></path><path d="m8.5 11.5-2.5 2.5"></path><path d="m5.5 14.5-1.5 1.5"></path></svg>' +
                              '<span>VIEW SIZE CHART</span>' +
                              '</button>' +
                              '</div>' +
                              '<div class="pdp-size-grid" id="qvSizeWrap">' +
                              sizeBtnsHtml +
                              '</div>' +
                              '</div>'
                            : '')) +
                  '<div class="qv-qty-row">' +
                  '<div class="qv-qty-meta">' +
                  '<span class="qv-qty-label">' +
                  (isFullSet ? 'Quantity (Sets)' : isWholesaleLot ? 'Quantity (Pieces)' : 'Quantity') +
                  '</span>' +
                  '<span class="qv-qty-hint" id="qvQtyHint">' +
                  escQv(initQtyHint) +
                  '</span>' +
                  '</div>' +
                  '<div class="qv-qty-stepper">' +
                  '<button type="button" class="qv-qty-btn" id="qvQtyDec" aria-label="Decrease quantity">&minus;</button>' +
                  '<span class="qv-qty-val" id="qvQtyVal">' +
                  selectedQty +
                  '</span>' +
                  '<button type="button" class="qv-qty-btn" id="qvQtyInc" aria-label="Increase quantity">+</button>' +
                  '</div>' +
                  '</div>' +
                  '<div class="pdp-actions-container qv-sticky-actions" id="qvActionBar">' +
                  '<div class="qv-total-bar">' +
                  '<span class="qv-total-label" id="qvTotalLabel">' +
                  escQv(initTotalLabel) +
                  '</span>' +
                  '<span class="qv-total-val" id="qvTotalVal">₹' +
                  initTotalPrice.toLocaleString('en-IN') +
                  '</span>' +
                  '</div>' +
                  '<div class="qv-action-err" id="qvActionErr" style="display:none;"></div>' +
                  '<div class="pdp-btn-row qv-role-btn-row">' +
                  '<button type="button" class="pdp-atc-btn qv-role-atc-btn" id="qvAtc"' +
                  (!canBuyInitial ? ' disabled' : '') +
                  '>' +
                  '<svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>' +
                  '<span>' +
                  escQv(!canBuyInitial ? 'OUT OF STOCK' : qvAtcDefaultLabel) +
                  '</span>' +
                  '</button>' +
                  '<button type="button" class="pdp-buy-btn qv-role-buy-btn" id="qvBuyNow"' +
                  (!canBuyInitial ? ' disabled' : '') +
                  '>' +
                  '<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>' +
                  '<span>' +
                  escQv(!canBuyInitial ? 'UNAVAILABLE' : qvBuyDefaultLabel) +
                  '</span>' +
                  '</button>' +
                  '</div>' +
                  '</div>') +
            '<div class="modal-perks">' +
            '<div class="m-perk-item">' +
            '<svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
            '<span>100% Original Authentic Product</span>' +
            '</div>' +
            '<div class="m-perk-item">' +
            '<svg viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>' +
            '<span>Fast Express Delivery &amp; 7-Day Exchange</span>' +
            '</div>' +
            '</div>' +
            (p.id
                ? '<a href="/product.php?id=' +
                  encodeURIComponent(p.id) +
                  '" class="qv-full-details-link">View Full Product Details &rarr;</a>'
                : '') +
            '</div>';

        var sliderContainer = document.getElementById('qvSliderContainer');
        var sliderTrack = document.getElementById('qvSliderTrack');
        var dotsWrap = document.getElementById('qvSliderDots');
        var thumbsWrap = document.getElementById('qvThumbnailsWrap');
        var prevBtn = document.getElementById('qvPrevArrow');
        var nextBtn = document.getElementById('qvNextArrow');

        function gotoSlide(idx) {
            if (maxSlides <= 1 || !sliderTrack) return;
            if (idx < 0) idx = maxSlides - 1;
            if (idx >= maxSlides) idx = 0;
            currentSlideIndex = idx;
            var targetImgWrap = sliderTrack.children[currentSlideIndex];
            if (targetImgWrap) {
                sliderTrack.scrollTo({ left: targetImgWrap.offsetLeft, behavior: 'smooth' });
            }
            if (dotsWrap) {
                Array.from(dotsWrap.children).forEach(function (dot, i) {
                    dot.classList.toggle('active', i === currentSlideIndex);
                });
            }
            if (thumbsWrap) {
                Array.from(thumbsWrap.children).forEach(function (thumb, i) {
                    thumb.classList.toggle('active', i === currentSlideIndex);
                });
            }
        }

        if (sliderTrack && maxSlides > 1) {
            sliderTrack.addEventListener('scroll', function () {
                var w = sliderTrack.clientWidth;
                if (w > 0) {
                    var idx = Math.round(sliderTrack.scrollLeft / w);
                    if (idx !== currentSlideIndex && idx >= 0 && idx < maxSlides) {
                        currentSlideIndex = idx;
                        if (dotsWrap) {
                            Array.from(dotsWrap.children).forEach(function (dot, i) {
                                dot.classList.toggle('active', i === currentSlideIndex);
                            });
                        }
                        if (thumbsWrap) {
                            Array.from(thumbsWrap.children).forEach(function (thumb, i) {
                                thumb.classList.toggle('active', i === currentSlideIndex);
                            });
                        }
                    }
                }
            });
        }

        function stopAutoSlide() {
            if (window.qvSliderInterval) {
                clearInterval(window.qvSliderInterval);
                window.qvSliderInterval = null;
            }
        }
        function startAutoSlide() {
            stopAutoSlide();
            if (maxSlides > 1) {
                window.qvSliderInterval = setInterval(function () {
                    gotoSlide(currentSlideIndex + 1);
                }, 3800);
            }
        }
        function restartAutoSlide() {
            stopAutoSlide();
            startAutoSlide();
        }

        if (prevBtn)
            prevBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                gotoSlide(currentSlideIndex - 1);
                restartAutoSlide();
            });
        if (nextBtn)
            nextBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                gotoSlide(currentSlideIndex + 1);
                restartAutoSlide();
            });
        if (dotsWrap) {
            dotsWrap.querySelectorAll('.qv-dot').forEach(function (dot) {
                dot.addEventListener('click', function (e) {
                    e.stopPropagation();
                    gotoSlide(parseInt(dot.dataset.idx, 10));
                    restartAutoSlide();
                });
            });
        }
        if (thumbsWrap) {
            thumbsWrap.querySelectorAll('.qv-thumb').forEach(function (thumb) {
                thumb.addEventListener('click', function (e) {
                    e.stopPropagation();
                    gotoSlide(parseInt(thumb.dataset.idx, 10));
                    restartAutoSlide();
                });
            });
        }
        if (sliderContainer && maxSlides > 1) {
            sliderContainer.addEventListener('mouseenter', stopAutoSlide);
            sliderContainer.addEventListener('mouseleave', startAutoSlide);
        }
        startAutoSlide();

        var activeColor = defaultColor;
        var activeSize = defaultSize;
        var activePrice = effPrice;
        var activeStock = stockNum;
        var activeImage = imagesList[0];

        function shakeQvGroup(el) {
            if (!el) return;
            el.classList.remove('dt-opt-shake');
            void el.offsetWidth;
            el.classList.add('dt-opt-shake');
            try {
                el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            } catch (e) {}
            clearTimeout(el._dtShakeTimer);
            el._dtShakeTimer = setTimeout(function () {
                el.classList.remove('dt-opt-shake');
            }, 900);
        }

        function syncQvSizesForColor(col) {
            if (!Array.isArray(p.variants) || p.variants.length === 0) return;
            var normCol = String(col || '')
                .toLowerCase()
                .trim();
            var activeList = p.variants.filter(function (v) {
                return (
                    String(v.status || 'active')
                        .toLowerCase()
                        .trim() === 'active' &&
                    String(v.color_name || v.color || '')
                        .toLowerCase()
                        .trim() === normCol
                );
            });
            var availMap = {};
            activeList.forEach(function (v) {
                var sKey = String(v.size_name || v.size || '')
                    .toLowerCase()
                    .trim();
                if (sKey) availMap[sKey] = v;
            });
            var sizeBtns = content.querySelectorAll('#qvSizeWrap .pdp-size-btn');
            var inStockCount = 0;
            var firstInStock = null;
            var curValid = false;
            sizeBtns.forEach(function (b) {
                var sKey = String(b.dataset.sz || '')
                    .toLowerCase()
                    .trim();
                var mv = availMap[sKey];
                if (mv) {
                    var mvStk = typeof mv.stock_qty === 'number' ? mv.stock_qty : stockNum;
                    b.style.display = '';
                    b.style.opacity = mvStk > 0 ? '1' : '0.45';
                    b.disabled = mvStk <= 0;
                    if (mvStk > 0) {
                        inStockCount++;
                        if (!firstInStock) firstInStock = b;
                    }
                    if (b.classList.contains('active') && mvStk > 0) curValid = true;
                    else if (mvStk <= 0) b.classList.remove('active');
                } else {
                    b.classList.remove('active');
                    b.style.display = 'none';
                    b.disabled = true;
                }
            });
            if (!curValid) {
                if (inStockCount === 1 && firstInStock) {
                    firstInStock.classList.add('active');
                    activeSize = firstInStock.dataset.sz || '';
                } else {
                    activeSize = '';
                }
                var szLbl = document.getElementById('qvSelectedSizeName');
                if (szLbl) {
                    szLbl.textContent = activeSize || 'Choose size';
                    szLbl.classList.toggle('is-prompt', !activeSize);
                }
            }
        }

        function getQvSelection() {
            if (isFullSet) {
                return {
                    variant_id: null,
                    sku: p.sku || '',
                    color: 'All Configured Colors',
                    size: 'All Configured Sizes',
                    price: effPrice,
                    stock: p.in_stock === false ? 0 : Math.max(1, stockNum),
                    selling_type: 'full_set',
                    mcq: fullSetPieces,
                    full_set_pieces: fullSetPieces,
                    missing: false,
                };
            }
            if (isWholesaleLot) {
                return {
                    variant_id: null,
                    sku: p.sku || '',
                    color: 'All Colors (' + Math.max(1, colorArr.length) + ')',
                    size: 'All Sizes (' + Math.max(1, sizeArr.length) + ')',
                    price: effPrice,
                    stock: stockNum > 0 ? stockNum : 100,
                    selling_type: 'single_piece',
                    mcq: wMcq,
                    full_set_pieces: 1,
                    missing: false,
                };
            }
            var needsColor = colorArr.length > 1 && !activeColor;
            var needsSize = !hasColorOnlyVariants && sizeArr.length > 1 && !activeSize;
            var hasVariants = pVariants.length > 0;
            var matched = null;
            if (hasVariants && !needsColor && !needsSize) {
                var normActCol = String(activeColor || '')
                    .toLowerCase()
                    .trim();
                var normActSz = String(activeSize || '')
                    .toLowerCase()
                    .trim();
                if (hasColorOnlyVariants) {
                    matched = pVariants.find(function (v) {
                        if (
                            String(v.status || 'active')
                                .toLowerCase()
                                .trim() !== 'active'
                        )
                            return false;
                        return (
                            String(v.color_name || v.color || '')
                                .toLowerCase()
                                .trim() === normActCol
                        );
                    });
                } else {
                    matched = pVariants.find(function (v) {
                        if (
                            String(v.status || 'active')
                                .toLowerCase()
                                .trim() !== 'active'
                        )
                            return false;
                        return (
                            String(v.color_name || v.color || '')
                                .toLowerCase()
                                .trim() === normActCol &&
                            String(v.size_name || v.size || '')
                                .toLowerCase()
                                .trim() === normActSz
                        );
                    });
                    if (!matched) {
                        matched = pVariants.find(function (v) {
                            if (
                                String(v.status || 'active')
                                    .toLowerCase()
                                    .trim() !== 'active'
                            )
                                return false;
                            return (
                                String(v.color_name || v.color || '')
                                    .toLowerCase()
                                    .trim() === normActCol && !String(v.size_name || v.size || '').trim()
                            );
                        });
                    }
                }
            }
            var vStock =
                needsColor || needsSize
                    ? stockNum
                    : matched
                      ? typeof matched.stock_qty === 'number'
                          ? matched.stock_qty
                          : stockNum
                      : hasVariants
                        ? 0
                        : stockNum;
            return {
                variant_id: matched ? matched.id || matched.variant_id || null : null,
                sku: matched && matched.sku ? matched.sku : p.sku || '',
                color: activeColor,
                size: needsSize ? '' : activeSize || 'Free Size',
                needs_color: needsColor,
                needs_size: needsSize,
                price: matched && Number(matched.price) > 0 ? Number(matched.price) : effPrice,
                mrp: p.show_sale !== false && matched && Number(matched.mrp) > 0 ? Number(matched.mrp) : mrpVal,
                image:
                    matched && matched.image
                        ? matched.image
                        : (activeColor ? resolveQvColorImage(activeColor) : '') ||
                          p.primary_image ||
                          p.image ||
                          imagesList[0],
                stock: vStock,
                selling_type: 'single_piece',
                mcq: 1,
                full_set_pieces: 1,
                missing: hasVariants && !needsColor && !needsSize && !matched,
            };
        }

        function refreshSelectionState() {
            var sel = getQvSelection();
            activePrice = sel.price;
            var curMrp = sel.mrp || mrpVal;
            var curDisc = curMrp > activePrice ? Math.round(((curMrp - activePrice) / curMrp) * 100) : discPct;
            activeStock = sel.stock;
            activeImage = sel.image || p.primary_image || p.image || imagesList[0];

            var priceEl = document.getElementById('qvPriceVal');
            var mrpEl = document.getElementById('qvMrpVal');
            var discEl = document.getElementById('qvDiscountBadge');
            var skuEl = document.getElementById('qvSkuText');
            var stockEl = document.getElementById('qvStockBadge');
            var atcEl = document.getElementById('qvAtc');
            var buyEl = document.getElementById('qvBuyNow');
            var qtyHintEl = document.getElementById('qvQtyHint');
            var totalLblEl = document.getElementById('qvTotalLabel');
            var totalValEl = document.getElementById('qvTotalVal');
            var errEl = document.getElementById('qvActionErr');

            var needsChoice = !isLotMode && (sel.needs_color || sel.needs_size);
            var blocked =
                !isPurchasable ||
                (!needsChoice && (isFullSet ? p.in_stock === false : sel.missing || activeStock <= 0));

            if (priceEl && isPurchasable) {
                priceEl.textContent =
                    activePrice > 0
                        ? '₹' + Number(activePrice).toLocaleString('en-IN') + qvPriceSuffix
                        : 'Price on request';
            }
            if (mrpEl && curMrp > activePrice && !isFullSet)
                mrpEl.textContent = 'MRP ₹' + Number(curMrp).toLocaleString('en-IN');
            if (discEl && curDisc > 0 && !isFullSet) discEl.textContent = curDisc + '% OFF';
            if (skuEl) {
                var showSku = needsChoice ? p.sku || '' : sel.sku || p.sku || '';
                if (showSku) skuEl.textContent = 'SKU: ' + showSku;
            }

            if (stockEl) {
                if (needsChoice) {
                    stockEl.className = 'qv-stock-pill neutral';
                    stockEl.textContent =
                        sel.needs_color && colorArr.length > 0
                            ? availColorCount + ' of ' + colorArr.length + ' Colors Available'
                            : 'Select Size to Continue';
                } else if (sel.missing && !isLotMode) {
                    stockEl.className = 'qv-stock-pill out';
                    stockEl.textContent = 'Unavailable Combination';
                } else if (blocked) {
                    stockEl.className = 'qv-stock-pill out';
                    stockEl.textContent = 'Out of Stock';
                } else if (isFullSet) {
                    stockEl.className = 'qv-stock-pill';
                    stockEl.textContent = 'In Stock • ' + fullSetPieces + ' pcs / set';
                } else {
                    stockEl.className = 'qv-stock-pill' + (activeStock <= 10 ? ' low' : '');
                    stockEl.textContent =
                        activeStock <= 10 ? 'Only ' + activeStock + ' Left' : 'In Stock (' + activeStock + ' pcs)';
                }
            }

            if (!isFullSet && activeStock > 0 && selectedQty > activeStock) {
                selectedQty = Math.max(minQty, Math.floor(activeStock / qtyStep) * qtyStep || minQty);
                var qv = document.getElementById('qvQtyVal');
                if (qv) qv.textContent = selectedQty;
            }

            var totalUnits = isFullSet ? selectedQty * fullSetPieces : selectedQty;
            var totalPrice = Math.round(activePrice * totalUnits);
            if (qtyHintEl) {
                if (isFullSet) {
                    qtyHintEl.textContent = totalUnits + ' physical pieces';
                } else if (isWholesaleLot) {
                    var lots = Math.max(1, Math.floor(selectedQty / wMcq));
                    qtyHintEl.textContent =
                        selectedQty + ' pieces (' + lots + (lots === 1 ? ' MCQ Lot' : ' MCQ Lots') + ')';
                } else {
                    qtyHintEl.textContent = needsChoice
                        ? sel.needs_color
                            ? 'Select a color first'
                            : 'Select a size first'
                        : sel.missing
                          ? 'Choose another size'
                          : activeStock > 0
                            ? activeStock + ' in stock'
                            : 'Out of stock';
                }
            }
            if (totalLblEl) {
                if (isFullSet) {
                    totalLblEl.textContent =
                        'Total (' + selectedQty + (selectedQty === 1 ? ' Set' : ' Sets') + ' • ' + totalUnits + ' pcs)';
                } else if (isWholesaleLot) {
                    var lotsCnt = Math.max(1, Math.floor(selectedQty / wMcq));
                    totalLblEl.textContent =
                        'Total (' + selectedQty + ' pcs • ' + lotsCnt + (lotsCnt === 1 ? ' Lot' : ' Lots') + ')';
                } else {
                    totalLblEl.textContent = 'Total (' + selectedQty + (selectedQty === 1 ? ' pc' : ' pcs') + ')';
                }
            }
            if (totalValEl) {
                totalValEl.textContent = '₹' + totalPrice.toLocaleString('en-IN');
            }

            if (atcEl) {
                atcEl.disabled = blocked;
                var atcSpan = atcEl.querySelector('span');
                if (atcSpan)
                    atcSpan.textContent = blocked
                        ? sel.missing
                            ? 'UNAVAILABLE'
                            : 'OUT OF STOCK'
                        : needsChoice
                          ? sel.needs_color
                              ? 'SELECT COLOR'
                              : 'SELECT SIZE'
                          : qvAtcDefaultLabel;
            }
            if (buyEl) {
                buyEl.disabled = blocked;
                var buySpan = buyEl.querySelector('span');
                if (buySpan)
                    buySpan.textContent = blocked
                        ? 'UNAVAILABLE'
                        : needsChoice
                          ? sel.needs_color
                              ? 'SELECT COLOR'
                              : 'SELECT SIZE'
                          : qvBuyDefaultLabel;
            }
            if (errEl) {
                errEl.style.display = 'none';
                errEl.textContent = '';
            }

            if (!isLotMode && !needsChoice && sel.image) {
                var slideIdx = imagesList.indexOf(sel.image);
                if (slideIdx >= 0) gotoSlide(slideIdx);
            }
        }

        content.querySelectorAll('.pdp-color-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                if (btn.classList.contains('is-oos')) {
                    var errEl = document.getElementById('qvActionErr');
                    if (errEl) {
                        errEl.style.display = 'block';
                        errEl.textContent =
                            (btn.dataset.color || 'This color') +
                            ' is currently out of stock. Please pick an available color.';
                    }
                    return;
                }
                content.querySelectorAll('.pdp-color-btn').forEach(function (b) {
                    b.classList.remove('active');
                });
                btn.classList.add('active');
                activeColor = btn.dataset.color || '';
                var colorNameEl = document.getElementById('qvSelectedColorName');
                if (colorNameEl) {
                    colorNameEl.textContent = activeColor;
                    colorNameEl.classList.remove('is-prompt');
                }
                var cw = document.getElementById('qvColorWrap');
                if (cw) cw.classList.remove('dt-opt-shake');
                syncQvSizesForColor(activeColor);
                refreshSelectionState();
            });
        });

        content.querySelectorAll('.pdp-size-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                if (btn.disabled) return;
                content.querySelectorAll('.pdp-size-btn').forEach(function (b) {
                    b.classList.remove('active');
                });
                btn.classList.add('active');
                activeSize = btn.dataset.sz || '';
                var sizeNameEl = document.getElementById('qvSelectedSizeName');
                if (sizeNameEl) {
                    sizeNameEl.textContent = activeSize;
                    sizeNameEl.classList.remove('is-prompt');
                }
                var sw = document.getElementById('qvSizeWrap');
                if (sw) sw.classList.remove('dt-opt-shake');
                refreshSelectionState();
            });
        });

        if (!isLotMode && !hasColorOnlyVariants && activeColor) {
            syncQvSizesForColor(activeColor);
        }
        refreshSelectionState();

        var decBtn = document.getElementById('qvQtyDec');
        var incBtn = document.getElementById('qvQtyInc');
        var qtyEl = document.getElementById('qvQtyVal');
        if (decBtn && qtyEl) {
            decBtn.addEventListener('click', function () {
                if (selectedQty > minQty) {
                    selectedQty = Math.max(minQty, selectedQty - qtyStep);
                    qtyEl.textContent = selectedQty;
                    refreshSelectionState();
                }
            });
        }
        if (incBtn && qtyEl) {
            incBtn.addEventListener('click', function () {
                var cap = isFullSet ? 500 : activeStock > 0 ? Math.min(500, Math.max(minQty, activeStock)) : 99;
                if (selectedQty + qtyStep <= cap) {
                    selectedQty += qtyStep;
                    qtyEl.textContent = selectedQty;
                    refreshSelectionState();
                }
            });
        }

        var qvPdBtn = document.getElementById('qvPdBtn');
        if (qvPdBtn) {
            qvPdBtn.addEventListener('click', function () {
                window.openProductDetails(p, activeSize);
            });
        }

        function buildQvCartPayload() {
            var sel = getQvSelection();
            if (!isLotMode && (sel.needs_color || sel.needs_size)) {
                var ePrompt = document.getElementById('qvActionErr');
                if (ePrompt) {
                    ePrompt.style.display = 'block';
                    ePrompt.textContent =
                        sel.needs_color && sel.needs_size
                            ? 'Please select an available color and size to continue.'
                            : sel.needs_color
                              ? 'Please select an available color to continue.'
                              : 'Please select an available size to continue.';
                }
                shakeQvGroup(
                    sel.needs_color ? document.getElementById('qvColorWrap') : document.getElementById('qvSizeWrap')
                );
                return null;
            }
            var blocked = !isPurchasable || (isFullSet ? p.in_stock === false : sel.missing || sel.stock <= 0);
            if (blocked) {
                var errEl = document.getElementById('qvActionErr');
                if (errEl) {
                    errEl.style.display = 'block';
                    errEl.textContent = sel.missing
                        ? 'Please pick an available Color and Size combination.'
                        : 'This selection is currently out of stock.';
                }
                return null;
            }
            var unitPrice = Number(sel.price || effPrice || 0);
            var itemData = Object.assign({}, p, {
                id: p.id,
                product_id: p.id,
                variant_id: sel.variant_id,
                product_type: sel.selling_type,
                selling_type: sel.selling_type,
                name: prodTitle,
                sku: sel.sku || p.sku || '',
                image: activeImage,
                size: sel.size,
                color: sel.color,
                qty: selectedQty,
                price: unitPrice,
                effective_price: unitPrice,
                stock: sel.stock,
                mcq: sel.mcq,
                full_set_pieces: sel.full_set_pieces,
            });
            return { item: itemData, sel: sel };
        }

        var qvAtc = document.getElementById('qvAtc');
        if (qvAtc) {
            qvAtc.addEventListener('click', function () {
                var payload = buildQvCartPayload();
                if (!payload) return;
                window.closeQV();
                if (typeof window.dtAddToCart === 'function') {
                    window.dtAddToCart(payload.item, {
                        qty: selectedQty,
                        size: payload.sel.size,
                        color: payload.sel.color,
                        variant_id: payload.sel.variant_id,
                        mcq: payload.sel.mcq,
                        full_set_pieces: payload.sel.full_set_pieces,
                        openDrawer: true,
                    });
                } else if (typeof window.addToCart === 'function') {
                    window.addToCart(payload.item, {
                        qty: selectedQty,
                        size: payload.sel.size,
                        color: payload.sel.color,
                        mcq: payload.sel.mcq,
                    });
                }
            });
        }

        var qvBuyNow = document.getElementById('qvBuyNow');
        if (qvBuyNow) {
            qvBuyNow.addEventListener('click', function () {
                var payload = buildQvCartPayload();
                if (!payload) return;
                if (typeof window.dtBuyNow === 'function') {
                    window.dtBuyNow(payload.item, {
                        qty: selectedQty,
                        size: payload.sel.size,
                        color: payload.sel.color,
                        variant_id: payload.sel.variant_id,
                        mcq: payload.sel.mcq,
                        full_set_pieces: payload.sel.full_set_pieces,
                    });
                    return;
                }
                if (typeof window.dtAddToCart === 'function') {
                    window.dtAddToCart(payload.item, {
                        qty: selectedQty,
                        size: payload.sel.size,
                        color: payload.sel.color,
                        variant_id: payload.sel.variant_id,
                        mcq: payload.sel.mcq,
                        full_set_pieces: payload.sel.full_set_pieces,
                        openDrawer: false,
                    });
                } else if (typeof window.addToCart === 'function') {
                    window.addToCart(payload.item, {
                        qty: selectedQty,
                        size: payload.sel.size,
                        color: payload.sel.color,
                        mcq: payload.sel.mcq,
                        openDrawer: false,
                    });
                }
                window.closeQV();
                setTimeout(function () {
                    if (typeof window.openCheckout === 'function') {
                        window.openCheckout();
                    } else if (typeof window.openCheckoutModal === 'function') {
                        window.openCheckoutModal();
                    } else {
                        window.location.href =
                            '/checkout.php?buy_id=' +
                            encodeURIComponent(p.id) +
                            '&qty=' +
                            encodeURIComponent(selectedQty);
                    }
                }, 80);
            });
        }
    }

    window.openQV = function (id) {
        var overlay = document.getElementById('quickViewOverlay');
        var content = document.getElementById('quickModalContent');
        if (!overlay || !content) return;

        var idKey = typeof id === 'object' && id !== null ? String(id.id || '') : String(id || '');
        var nowTs = Date.now();
        if (
            overlay.classList.contains('open') &&
            idKey &&
            window._qvLastKey === idKey &&
            nowTs - (window._qvLastTs || 0) < 250
        ) {
            return;
        }
        window._qvLastKey = idKey;
        window._qvLastTs = nowTs;

        var seq = ++_qvRequestSeq;
        var products = window.allProducts || window.catalogProducts || window.products || window.shopProductsData || [];
        var p = null;
        if (typeof id === 'object' && id !== null) {
            p = id;
        } else if (id !== undefined && id !== null && String(id).trim() !== '') {
            p = products.find(function (x) {
                return (
                    x &&
                    (Number(x.id) === Number(id) ||
                        String(x.id) === String(id) ||
                        (x.sku && String(x.sku) === String(id)))
                );
            });
        }

        overlay.removeAttribute('inert');
        overlay.classList.add('open');
        overlay.setAttribute('aria-hidden', 'false');
        document.body.classList.add('qv-modal-open');
        if (typeof window.dtSyncBodyScrollLock === 'function') {
            window.dtSyncBodyScrollLock();
        } else {
            document.body.style.overflow = 'hidden';
        }
        content.scrollTop = 0;

        if (p) {
            renderQVProduct(p, content, overlay);
        } else {
            content.innerHTML =
                '<div style="grid-column:1/-1;padding:42px 20px;text-align:center;color:#64748B;font-weight:700;">Loading live product specifications from SQL...</div>';
        }

        var lookupId = (p && p.id) || (typeof id !== 'object' ? id : '');
        if (!lookupId || (p && p.is_purchasable === false)) return;

        fetch('/api/products.php?id=' + encodeURIComponent(lookupId), { credentials: 'same-origin' })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .then(function (res) {
                if (seq !== _qvRequestSeq || !overlay.classList.contains('open')) return;
                if (res && res.success && res.product) {
                    upsertCatalogCache(res.product);
                    renderQVProduct(res.product, content, overlay);
                } else if (res && res.code === 'B2B_WHOLESALE_ONLY') {
                    content.innerHTML =
                        '<div style="grid-column:1/-1;padding:42px 20px;text-align:center;">' +
                        '<h3 class="modal-name" style="margin:0 0 8px;color:#111827;font-family:\'Cinzel\',serif;">B2B Trade Exclusive — Full Set</h3>' +
                        '<p style="margin:0 0 16px;color:#64748B;font-size:0.86rem;">Full Set catalog lots are exclusively available to verified Retailers and Wholesale Partners.</p>' +
                        '<a href="/account.php?tab=login" class="pdp-buy-btn" style="display:inline-flex;padding:0 20px;text-decoration:none;">Partner Sign In</a>' +
                        '</div>';
                } else if (!p) {
                    content.innerHTML =
                        '<div style="grid-column:1/-1;padding:42px 20px;text-align:center;">' +
                        '<h3 class="modal-name" style="margin:0 0 8px;color:#111827;font-family:\'Cinzel\',serif;">Product Unavailable</h3>' +
                        '<p style="margin:0 0 16px;color:#64748B;font-size:0.86rem;">This design has been updated or removed from the live catalog.</p>' +
                        '<a href="/shop" class="pdp-buy-btn" style="display:inline-flex;padding:0 20px;text-decoration:none;">Explore Live Catalog</a>' +
                        '</div>';
                }
            })
            .catch(function () {
                if (seq !== _qvRequestSeq || !overlay.classList.contains('open')) return;
                if (!p) {
                    content.innerHTML =
                        '<div style="grid-column:1/-1;padding:42px 20px;text-align:center;color:#DC2626;font-weight:700;">Unable to connect to live product catalog.</div>';
                }
            });
    };

    window.openQuickView = window.openQV;
    window.openQuickViewModal = window.openQV;

    window.closeQV = function () {
        _qvRequestSeq++;
        var overlay = document.getElementById('quickViewOverlay');
        if (overlay) {
            if (document.activeElement && overlay.contains(document.activeElement)) {
                document.activeElement.blur();
            }
            overlay.classList.remove('open');
            overlay.setAttribute('aria-hidden', 'true');
            overlay.setAttribute('inert', '');
            document.body.classList.remove('qv-modal-open');
            if (typeof window.dtSyncBodyScrollLock === 'function') {
                window.dtSyncBodyScrollLock();
            } else {
                document.body.style.overflow = '';
            }
        }
        if (window.qvSliderInterval) {
            clearInterval(window.qvSliderInterval);
            window.qvSliderInterval = null;
        }
    };
    window.closeQuickView = window.closeQV;
    window.closeQuickViewModal = window.closeQV;

    function formatQvFullDescription(raw) {
        var text = String(raw || '')
            .replace(/\r\n/g, '\n')
            .replace(/\r/g, '\n')
            .trim();
        if (!text) {
            return "Handcrafted luxury ethnic wear from DT Brand's Heritage Collection.\n\n• Premium fabric draping & authentic finish\n• Quality checked at Surat Atelier before dispatch";
        }
        var safe = escQv(text);
        safe = safe.replace(
            /\s+(?=(?:FABRIC|SAREE\s+LENGTH|BLOUSE\s+PIECE|BLOUSE|LENGTH|WIDTH|WEIGHT|WORK|WEAVE|ZARI|PALLU|BORDER|SIZE|COLOU?RS?|OCCASION|WASH\s+CARE|CARE|RATE|PRICE|NOTE|QUALITY)\s*[:-])/gi,
            '\n'
        );
        safe = safe.replace(
            /(^|\n)(\s*(?:FABRIC|SAREE\s+LENGTH|BLOUSE\s+PIECE|BLOUSE|LENGTH|WIDTH|WEIGHT|WORK|WEAVE|ZARI|PALLU|BORDER|SIZE|COLOU?RS?|OCCASION|WASH\s+CARE|CARE|RATE|PRICE|NOTE|QUALITY)\s*[:-])/gi,
            '$1<strong class="pd-desc-key">$2</strong>'
        );
        safe = safe.replace(/\n{2,}/g, '<span class="pd-desc-sep"></span>').replace(/\n/g, '<br>');
        return safe;
    }

    function buildSizeChartHtml(p, activeSize) {
        var szList = parseQvList(p.sizes || p.size, ['Free Size']);
        var catLower = String(p.category_name || p.category || '').toLowerCase();
        var selLower = String(activeSize || '').toLowerCase();
        var isApparel =
            szList.some(function (s) {
                return /^(xs|s|m|l|xl|xxl|2xl|3xl|\d{2})$/i.test(s);
            }) ||
            catLower.indexOf('kurti') !== -1 ||
            catLower.indexOf('gown') !== -1 ||
            catLower.indexOf('lehenga') !== -1;
        if (!isApparel) {
            return (
                '<table class="pd-size-table">' +
                '<thead><tr><th>Measurement / Fit</th><th>Standard Spec</th><th>Blouse / Cut</th><th>Recommended Fit</th></tr></thead>' +
                '<tbody>' +
                '<tr class="selected-row"><td><strong>Saree + Blouse Cut</strong></td><td><strong>5.50 Meters</strong> Saree</td><td><strong>0.80 Meters</strong> (Unstitched)</td><td>Total <strong>6.30m</strong> Cut</td></tr>' +
                '<tr><td>Saree Width (Height)</td><td>44" – 46" Inches</td><td>Pre-fall Ready Edge</td><td>Heights 5\'0" – 5\'11"</td></tr>' +
                '<tr><td>Blouse Stitching Fit</td><td>Customizable</td><td>Tailor-Friendly Cut</td><td>Bust 28" – 44" (XS–3XL)</td></tr>' +
                '<tr><td>Pallu &amp; Border Drop</td><td>Full Pleated Drape</td><td>Rich Zari / Print Border</td><td>Festive &amp; Wedding Ready</td></tr>' +
                '</tbody></table>' +
                '<div class="pd-guide-note"><strong>Why "Free Size (6.3m)"?</strong> Every standard saree comes as a continuous <strong>6.30 meter</strong> fabric cut (5.50m drape + 0.80m unstitched blouse piece). Gentle dry clean or mild hand wash recommended to preserve sheen &amp; colour.</div>'
            );
        }
        var measurements = {
            XS: ['34"', '28"', '36"', '42" – 44"'],
            S: ['36"', '30"', '38"', '43" – 45"'],
            M: ['38"', '32"', '40"', '44" – 46"'],
            L: ['40"', '34"', '42"', '44" – 46"'],
            XL: ['42"', '36"', '44"', '45" – 47"'],
            XXL: ['44"', '38"', '46"', '45" – 47"'],
            '2XL': ['44"', '38"', '46"', '45" – 47"'],
            '3XL': ['46"', '40"', '48"', '46" – 48"'],
            'Free Size': ['34" – 42"', '28" – 38"', 'Free Fit', '44" – 46"'],
        };
        var rowsHtml = (szList.length > 0 ? szList : ['S', 'M', 'L', 'XL', 'XXL'])
            .map(function (sz) {
                var key = sz.toUpperCase() === 'FREE SIZE' ? 'Free Size' : sz.toUpperCase();
                var m = measurements[key] || ['38" – 42"', '32" – 36"', 'Standard', '44" – 46"'];
                var cls = sz.toLowerCase() === selLower ? ' class="selected-row"' : '';
                return (
                    '<tr' +
                    cls +
                    '><td><strong>' +
                    escQv(sz) +
                    '</strong></td><td>' +
                    m[0] +
                    '</td><td>' +
                    m[1] +
                    '</td><td>' +
                    m[2] +
                    '</td><td>' +
                    m[3] +
                    '</td></tr>'
                );
            })
            .join('');
        return (
            '<table class="pd-size-table">' +
            '<thead><tr><th>Size</th><th>Bust (in)</th><th>Waist (in)</th><th>Hip (in)</th><th>Length</th></tr></thead>' +
            '<tbody>' +
            rowsHtml +
            '</tbody></table>' +
            '<div class="pd-guide-note"><strong>Fit Tip:</strong> Measure around the fullest part of your bust &amp; waist comfortably. Between sizes? Pick one size up for relaxed ethnic comfort.</div>'
        );
    }

    /* Full Product Details & Size Chart Modal Controller */
    window.openProductDetails = function (id, activeSize) {
        var modal = document.getElementById('productDetailsModal');
        if (!modal) return;

        var products = window.allProducts || window.catalogProducts || window.products || window.shopProductsData || [];
        var p = null;
        if (typeof id === 'object' && id !== null) {
            p = id;
        } else {
            p = products.find(function (x) {
                return (
                    x && (Number(x.id) === Number(id) || String(x.id) === String(id) || String(x.sku) === String(id))
                );
            });
        }
        if (!p) p = window.currentQVProduct;
        if (!p) return;

        var mergedHexMap = Object.assign({}, colorHexMap, p.color_hex_map || {});
        var prodTitle = p.name || p.title || 'Product Details';
        var effPrice = resolveQvPrice(p);
        var mrpVal = Number(p.mrp || p.old_price || 0);
        var discPct = mrpVal > effPrice ? Math.round(((mrpVal - effPrice) / mrpVal) * 100) : Number(p.discount || 0);

        document.getElementById('pdTitle').textContent = prodTitle;
        document.getElementById('pdCategory').textContent =
            (p.category_name || p.category || 'Ethnic Wear') + " • DT Brand's Luxury" + (p.sku ? ' • ' + p.sku : '');
        document.getElementById('pdImg').src = p.primary_image || p.image || '/assets/images/no-image.svg';
        document.getElementById('pdPrice').textContent = '₹' + Number(effPrice).toLocaleString('en-IN');

        var oldPriceEl = document.getElementById('pdOldPrice');
        if (mrpVal > effPrice) {
            oldPriceEl.textContent = '₹' + Number(mrpVal).toLocaleString('en-IN');
            oldPriceEl.style.display = 'inline';
        } else {
            oldPriceEl.style.display = 'none';
        }

        var discountEl = document.getElementById('pdDiscountVal');
        if (discPct > 0) {
            discountEl.textContent = discPct + '% OFF';
            discountEl.style.display = 'inline-block';
        } else {
            discountEl.textContent = 'Best Luxury Price';
        }

        var sizesWrap = document.getElementById('pdSizesWrap');
        if (sizesWrap) {
            var szs = parseQvList(p.sizes || p.size, ['Free Size']);
            sizesWrap.innerHTML = szs
                .map(function (s) {
                    return '<span class="pd-size-pill">' + escQv(s) + '</span>';
                })
                .join('');
        }

        var colorsWrap = document.getElementById('pdColorsWrap');
        var cols = parseQvList(p.colors || p.color, ['Signature Gold']);
        if (colorsWrap) {
            colorsWrap.innerHTML = cols
                .map(function (c) {
                    var hex = mergedHexMap[c] || '#8A681F';
                    return (
                        '<span class="pd-size-pill" style="display:inline-flex; align-items:center; gap:5px;"><span style="width:8px; height:8px; border-radius:50%; background:' +
                        escQv(hex) +
                        '; display:inline-block; border:1px solid rgba(0,0,0,0.2);"></span>' +
                        escQv(c) +
                        '</span>'
                    );
                })
                .join('');
        }

        var chartWrap = document.getElementById('pdSizeChartTableWrap');
        if (chartWrap) {
            chartWrap.innerHTML = buildSizeChartHtml(p, activeSize);
        }

        var descEl = document.getElementById('pdFullDesc');
        if (descEl) {
            descEl.innerHTML = formatQvFullDescription(p.description || '');
        }

        document.getElementById('pdFabricVal').textContent = p.fabric || 'Pure Silk';
        document.getElementById('pdSpecFabric').textContent =
            (p.fabric || 'Pure Silk') + (p.weave ? ' (' + p.weave + ')' : '');
        document.getElementById('pdSpecColor').textContent = cols.join(', ');
        document.getElementById('pdSpecCategory').textContent = p.category_name || p.category || 'Ethnic Wear';
        var stk = typeof p.stock_qty === 'number' ? p.stock_qty : p.in_stock === false ? 0 : 20;
        document.getElementById('pdStockVal').textContent =
            stk > 0 ? 'In Stock (' + stk + ' units ready to ship)' : 'Out of Stock';

        modal.removeAttribute('inert');
        modal.classList.add('active');
        modal.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
    };

    window.closeProductDetails = function () {
        var modal = document.getElementById('productDetailsModal');
        if (modal) {
            if (document.activeElement && modal.contains(document.activeElement)) {
                document.activeElement.blur();
            }
            modal.classList.remove('active');
            modal.setAttribute('aria-hidden', 'true');
            modal.setAttribute('inert', '');
            if (typeof window.dtSyncBodyScrollLock === 'function') {
                window.dtSyncBodyScrollLock();
            } else {
                document.body.style.overflow = '';
            }
        }
    };

    window.addEventListener('dt:order-completed', function () {
        if (window.currentQVProduct && window.currentQVProduct.id) {
            fetch('/api/products.php?id=' + encodeURIComponent(window.currentQVProduct.id), {
                credentials: 'same-origin',
            })
                .then(function (r) {
                    return r.json().catch(function () {
                        return null;
                    });
                })
                .then(function (res) {
                    if (res && res.success && res.product) upsertCatalogCache(res.product);
                })
                .catch(function () {});
        }
    });

    /* Bind events on DOM ready */
    document.addEventListener('DOMContentLoaded', function () {
        var overlay = document.getElementById('quickViewOverlay');
        if (overlay) {
            overlay.addEventListener('click', function (e) {
                if (e.target === overlay) window.closeQV();
            });
        }

        var qvClose = document.getElementById('qvClose');
        if (qvClose) qvClose.addEventListener('click', window.closeQV);

        var pdClose = document.getElementById('closeProductDetailsBtn');
        if (pdClose) pdClose.addEventListener('click', window.closeProductDetails);

        var pdModal = document.getElementById('productDetailsModal');
        if (pdModal) {
            pdModal.addEventListener('click', function (e) {
                if (e.target === pdModal) window.closeProductDetails();
            });
        }
    });
})();

/* ── Cart Drawer Controller with Smooth Auto-Slide & Touch/Mouse Drag ── */
(function () {
    function loadCart() {
        try {
            var raw = localStorage.getItem('dtbrands_cart');
            if (raw !== null) {
                var parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) return parsed;
            }
        } catch (e) {}
        return []; // Always start with empty cart for new visitors
    }

    function parseCartPrice(val) {
        if (typeof val === 'number') return isFinite(val) ? val : 0;
        var num = parseFloat(String(val || '0').replace(/[^0-9.]/g, ''));
        return isFinite(num) ? num : 0;
    }

    function saveCart(cart) {
        try {
            localStorage.setItem('dtbrands_cart', JSON.stringify(cart));
        } catch (e) {}
        window.cartState = cart;
        if (typeof window.updateGlobalBadges === 'function') {
            window.updateGlobalBadges();
        }
        if (typeof window.dtSyncBadges === 'function') {
            window.dtSyncBadges('cart_render');
        }
        if (typeof window.dtSyncCartServer === 'function') {
            window.dtSyncCartServer();
        }
    }

    window.cartState = loadCart();

    /* Auto-Slider Engine for Continuous Slow Motion (runs ONLY while cart drawer is active) */
    var _cartRecRaf = 0;
    window.attachAutoSlider = function (track) {
        if (!track || track._autoSliderAttached) return;
        track._autoSliderAttached = true;

        var isPaused = false;
        var isDown = false;
        var startX = 0;
        var startScrollLeft = 0;
        var scrollSpeed = 0.6;

        function autoStep() {
            var modal = document.getElementById('cartDrawerModal');
            if (!modal || !modal.classList.contains('active') || !track.isConnected) {
                _cartRecRaf = 0;
                return;
            }
            if (!isPaused && !isDown) {
                track.scrollLeft += scrollSpeed;
                if (track.scrollLeft >= track.scrollWidth - track.clientWidth - 1) {
                    track.scrollLeft = 0;
                }
            }
            _cartRecRaf = requestAnimationFrame(autoStep);
        }
        track._startAuto = function () {
            if (_cartRecRaf) cancelAnimationFrame(_cartRecRaf);
            var modal = document.getElementById('cartDrawerModal');
            if (modal && modal.classList.contains('active')) {
                _cartRecRaf = requestAnimationFrame(autoStep);
            }
        };
        track._startAuto();

        /* Desktop Mouse Interaction */
        track.addEventListener('mouseenter', function () {
            isPaused = true;
        });
        track.addEventListener('mouseleave', function () {
            if (!isDown) isPaused = false;
            isDown = false;
            track.classList.remove('active-drag');
        });

        track.addEventListener('mousedown', function (e) {
            isDown = true;
            isPaused = true;
            track.classList.add('active-drag');
            startX = e.pageX - track.offsetLeft;
            startScrollLeft = track.scrollLeft;
        });

        window.addEventListener('mouseup', function () {
            if (isDown) {
                isDown = false;
                track.classList.remove('active-drag');
                setTimeout(function () {
                    isPaused = false;
                }, 1800);
            }
        });

        track.addEventListener('mousemove', function (e) {
            if (!isDown) return;
            e.preventDefault();
            var x = e.pageX - track.offsetLeft;
            var walk = (x - startX) * 1.5;
            track.scrollLeft = startScrollLeft - walk;
        });

        /* Mobile Touch Interaction */
        track.addEventListener(
            'touchstart',
            function () {
                isPaused = true;
            },
            { passive: true }
        );

        track.addEventListener(
            'touchend',
            function () {
                setTimeout(function () {
                    isPaused = false;
                }, 2000);
            },
            { passive: true }
        );
    };

    window.renderCart = function () {
        var wrap = document.getElementById('cartDrawerItemsWrap');
        var totalValEl = document.getElementById('cartTotalVal');

        if (!wrap) return;

        window.cartState = loadCart();
        var items = window.cartState || [];
        var footer = document.querySelector('.cd-footer');
        var totalPrice = 0;

        if (items.length === 0) {
            if (footer) footer.style.display = 'none';
            if (wrap.dataset.emptyRendered === '1' && document.getElementById('cdRecTrack')) {
                if (totalValEl) totalValEl.textContent = '₹0';
                if (typeof window.updateGlobalBadges === 'function') window.updateGlobalBadges();
                return;
            }
            wrap.dataset.emptyRendered = '1';

            /* Render Animated SVG Empty Cart + Live Catalog Recommendation Slider */
            var products = window.allProducts || window.catalogProducts || window.products || [];

            var fullList = products.slice(0, 6);

            var sliderCardsHtml = fullList
                .map(function (p) {
                    var imgSrc = p.image || p.img || '/assets/images/no-image.svg';
                    return (
                        '<div class="cd-rec-card">' +
                        '<div class="cd-rec-img-wrap">' +
                        '<img src="' +
                        imgSrc +
                        '" alt="' +
                        (p.name || 'Ethnic Attire') +
                        '" class="cd-rec-img" loading="lazy" decoding="async" onerror="this.onerror=null; this.src=\'/assets/images/no-image.svg\';" />' +
                        '</div>' +
                        '<h5 class="cd-rec-title">' +
                        (p.name || 'Ethnic Attire') +
                        '</h5>' +
                        '<div class="cd-price-row">' +
                        '<span class="cd-rec-price">₹' +
                        Number(p.price || 0).toLocaleString('en-IN') +
                        '</span>' +
                        '<button class="cd-rec-add-btn" onclick="window.addRecToCart(' +
                        p.id +
                        ')"><svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> <span>ADD</span></button>' +
                        '</div>' +
                        '</div>'
                    );
                })
                .join('');

            var recSectionHtml =
                fullList.length > 0
                    ? '<div class="cd-recommend-section">' +
                      '<div class="cd-rec-head">' +
                      '<span style="display:inline-flex; align-items:center; gap:5px;"><svg width="12" height="12" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><span>TRENDING LUXURY PICKS</span></span>' +
                      '<span style="font-size:0.65rem; opacity:0.8;">SWIPE &rsaquo;</span>' +
                      '</div>' +
                      '<div class="cd-rec-track" id="cdRecTrack">' +
                      sliderCardsHtml +
                      '</div>' +
                      '</div>'
                    : '';

            wrap.innerHTML =
                '<div class="cd-empty-container">' +
                '<div class="cd-empty-icon-wrap">' +
                '<div class="cd-empty-glow-ring"></div>' +
                '<svg class="cd-empty-svg" viewBox="0 0 24 24">' +
                '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path>' +
                '<line x1="3" y1="6" x2="21" y2="6"></line>' +
                '<path d="M16 10a4 4 0 0 1-8 0"></path>' +
                '</svg>' +
                '</div>' +
                '<h4 class="cd-empty-title">YOUR BAG IS EMPTY</h4>' +
                '<p class="cd-empty-desc">Discover our handcrafted ethnic luxury collection & elevate your wardrobe.</p>' +
                '<button class="cd-explore-btn" onclick="window.closeCartDrawer(); window.location.href=\'/shop.php\';">' +
                '<span>EXPLORE COLLECTION</span> <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>' +
                '</button>' +
                '<div class="cd-quick-cats">' +
                '<a href="/shop.php?category=Saree" class="cd-quick-chip">Banarasi Sarees</a>' +
                '<a href="/shop.php?category=Lehenga" class="cd-quick-chip">Bridal Lehengas</a>' +
                '<a href="/shop.php?category=Kurti" class="cd-quick-chip">Kurti Sets</a>' +
                '<a href="/shop.php?category=Gown" class="cd-quick-chip">Ethnic Gowns</a>' +
                '</div>' +
                recSectionHtml +
                '<div class="cd-atelier-foot">' +
                '<div class="cd-atelier-pill"><strong>Silk Mark</strong><span>100% Certified</span></div>' +
                '<div class="cd-atelier-pill"><strong>Surat Mill</strong><span>Direct Pricing</span></div>' +
                '<div class="cd-atelier-pill"><strong>Pan-India</strong><span>Fast Dispatch</span></div>' +
                '</div>' +
                '</div>';

            /* Initialize Auto Slider with Mouse and Touch Support */
            setTimeout(function () {
                var track = document.getElementById('cdRecTrack');
                if (track) {
                    track.scrollLeft = 0;
                    window.attachAutoSlider(track);
                }
            }, 60);
        } else {
            wrap.dataset.emptyRendered = '0';
            if (footer) footer.style.display = 'flex';
            var html = '';
            var totalPrice = 0;
            var escCd = function (s) {
                return String(s == null ? '' : s)
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;');
            };
            var liveCatList =
                (Array.isArray(window.allProducts) && window.allProducts.length ? window.allProducts : []) ||
                (Array.isArray(window.shopProductsData) ? window.shopProductsData : []);
            items.forEach(function (item, idx) {
                var pid = parseInt(item.product_id || item.id, 10) || 0;
                var liveProd =
                    liveCatList.find(function (lp) {
                        return lp && parseInt(lp.id, 10) === pid;
                    }) || null;
                var isFullSet =
                    String(
                        item.selling_type || item.product_type || (liveProd && liveProd.selling_type) || ''
                    ).toLowerCase() === 'full_set';
                var liveActiveVars =
                    liveProd && Array.isArray(liveProd.variants)
                        ? liveProd.variants.filter(function (v) {
                              return v && String(v.status || 'active').toLowerCase() === 'active';
                          })
                        : [];
                var fsPieces = isFullSet
                    ? Math.max(
                          1,
                          parseInt(
                              item.full_set_pieces ||
                                  (liveProd && (liveProd.full_set_pieces || liveProd.moq_full_set)) ||
                                  liveActiveVars.length ||
                                  1,
                              10
                          ) || 1
                      )
                    : 1;
                var itemMcq = isFullSet
                    ? 1
                    : Math.max(1, parseInt(item.mcq || (liveProd && liveProd.wholesaler_mcq) || 1, 10) || 1);
                var qty = Math.max(1, parseInt(item.qty || item.quantity || 1, 10) || 1);
                var rawPrice = parseCartPrice(item.price);
                var perPiece = parseCartPrice(item.per_piece_price || 0);
                var setPrice = rawPrice;
                if (isFullSet && fsPieces > 1) {
                    var liveUnit = liveProd ? parseCartPrice(liveProd.effective_price || liveProd.price || 0) : 0;
                    // Auto-repair stale cached items where price held per-piece rate (e.g. 999 instead of 999*2=1998)
                    if (perPiece <= 0 && liveUnit > 0 && Math.abs(rawPrice - liveUnit) < 1) {
                        perPiece = liveUnit;
                        setPrice = Math.round(liveUnit * fsPieces * 100) / 100;
                        item.price = setPrice;
                        item.per_piece_price = perPiece;
                        item.full_set_pieces = fsPieces;
                    } else if (perPiece <= 0) {
                        perPiece = Math.round((setPrice / fsPieces) * 100) / 100;
                    }
                }
                var lineTotal = setPrice * qty;
                totalPrice += lineTotal;
                var oldBase = parseCartPrice(item.old_price || 0);
                if (isFullSet && fsPieces > 1 && liveProd) {
                    var liveOld = parseCartPrice(liveProd.old_price || liveProd.mrp || 0);
                    if (liveOld > 0 && Math.abs(oldBase - liveOld) < 1)
                        oldBase = Math.round(liveOld * fsPieces * 100) / 100;
                }
                var imgUrl =
                    item.image ||
                    item.img ||
                    (liveProd && (liveProd.primary_image || liveProd.image)) ||
                    '/assets/images/no-image.svg';

                var badgeHtml = isFullSet
                    ? '<span style="display:inline-flex;align-items:center;gap:4px;font-size:0.6rem;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#181410;background:linear-gradient(135deg,#f8de88,#c5a028);border-radius:999px;padding:2px 8px;margin-bottom:3px;width:fit-content;">Full Set • ' +
                      fsPieces +
                      ' pcs/set</span>'
                    : itemMcq > 1
                      ? '<span style="display:inline-flex;align-items:center;gap:4px;font-size:0.6rem;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#7c5c16;background:#faf3e0;border:1px solid #d4af37;border-radius:999px;padding:2px 8px;margin-bottom:3px;width:fit-content;">MCQ Lot • ' +
                        itemMcq +
                        ' pcs</span>'
                      : '';
                var metaParts = [];
                if (isFullSet) {
                    metaParts.push(qty * fsPieces + ' pcs total');
                    if (perPiece > 0) metaParts.push('₹' + Math.round(perPiece).toLocaleString('en-IN') + '/pc');
                } else {
                    if (item.size) metaParts.push('Size: ' + escCd(item.size));
                    if (item.color) metaParts.push('Color: ' + escCd(item.color));
                    if (itemMcq > 1 && perPiece > 0)
                        metaParts.push('₹' + Math.round(perPiece).toLocaleString('en-IN') + '/pc');
                }
                var qtyLabel = isFullSet
                    ? qty + (qty === 1 ? ' Set' : ' Sets')
                    : itemMcq > 1
                      ? qty + ' pcs'
                      : String(qty);

                html +=
                    '<div class="cd-item" data-index="' +
                    idx +
                    '">' +
                    '<img src="' +
                    escCd(imgUrl) +
                    '" alt="' +
                    escCd(item.name || 'Product') +
                    '" class="cd-item-img" onerror="this.onerror=null; this.src=\'/assets/images/no-image.svg\';" decoding="async" loading="lazy" />' +
                    '<div class="cd-item-info">' +
                    badgeHtml +
                    '<h4 class="cd-item-title">' +
                    escCd(item.name || 'Ethnic Wear') +
                    '</h4>' +
                    (metaParts.length ? '<span class="cd-item-meta">' + metaParts.join(' &bull; ') + '</span>' : '') +
                    '<div class="cd-price-row">' +
                    '<span class="cd-item-price">₹' +
                    Math.round(lineTotal).toLocaleString('en-IN') +
                    '</span>' +
                    (oldBase * qty > lineTotal
                        ? '<span class="cd-item-old">₹' + Math.round(oldBase * qty).toLocaleString('en-IN') + '</span>'
                        : '') +
                    '</div>' +
                    '<div class="cd-qty-wrap">' +
                    '<button type="button" class="cd-qty-btn cd-minus-btn" onclick="window.updateCartQty(' +
                    idx +
                    ', -1)" title="Decrease Quantity"><svg viewBox="0 0 24 24" width="10" height="10" stroke="currentColor" stroke-width="3" fill="none"><line x1="5" y1="12" x2="19" y2="12"></line></svg></button>' +
                    '<span class="cd-qty-num" style="min-width:auto;padding:0 8px;">' +
                    escCd(qtyLabel) +
                    '</span>' +
                    '<button type="button" class="cd-qty-btn cd-plus-btn" onclick="window.updateCartQty(' +
                    idx +
                    ', 1)" title="Increase Quantity"><svg viewBox="0 0 24 24" width="10" height="10" stroke="currentColor" stroke-width="3" fill="none"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg></button>' +
                    '<button type="button" class="cd-remove-btn" onclick="window.removeFromCart(' +
                    idx +
                    ')"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg> <span>Remove</span></button>' +
                    '</div>' +
                    '</div>' +
                    '</div>';
            });
            var srvWarnHtml = '';
            if (
                window.DT_CART_SERVER_VALIDATION &&
                Array.isArray(window.DT_CART_SERVER_VALIDATION.warnings) &&
                window.DT_CART_SERVER_VALIDATION.warnings.length > 0
            ) {
                srvWarnHtml =
                    '<div style="background:#FFFBEB;border:1px solid #FCD34D;color:#92400E;border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:12px;font-weight:600;">' +
                    window.DT_CART_SERVER_VALIDATION.warnings
                        .map(function (w) {
                            return String(w).replace(/</g, '&lt;');
                        })
                        .join('<br>') +
                    '</div>';
            }
            wrap.innerHTML = srvWarnHtml + html;
        }

        if (totalValEl) totalValEl.textContent = '₹' + Math.round(totalPrice).toLocaleString('en-IN');

        /* Synchronize all header and sheet badges */
        if (typeof window.updateGlobalBadges === 'function') {
            window.updateGlobalBadges();
        }
    };

    window.addRecToCart = function (productId) {
        var products = window.allProducts || window.catalogProducts || window.products || [];
        var p = products.find(function (x) {
            return x && (x.id == productId || String(x.id) === String(productId));
        });
        if (!p) return;

        var u = window.DT_LOGGED_USER || window.DT_AUTH_USER || {};
        var role = String(
            window.DT_USER_ROLE ||
                window.currentUserRole ||
                u.role ||
                u.type ||
                (window.isWholesaleUser ? 'wholesale' : '') ||
                ''
        )
            .trim()
            .toLowerCase();
        if (!role && window.location) {
            if (/wholesale/i.test(window.location.pathname)) role = 'wholesale';
            else if (/retailer/i.test(window.location.pathname)) role = 'retailer';
            else if (/reseller/i.test(window.location.pathname)) role = 'reseller';
        }
        if (role === 'wholesaler') role = 'wholesale';
        var tradeOk = role === 'wholesale' || role === 'retailer' || role === 'admin';
        var isFullSet = String(p.selling_type || '').toLowerCase() === 'full_set';

        if (isFullSet) {
            if (!tradeOk) {
                if (typeof window.showToast === 'function')
                    window.showToast('Full Set lots are for Retailers & Wholesalers only.');
                return;
            }
            var vars = Array.isArray(p.variants)
                ? p.variants.filter(function (v) {
                      return v && String(v.status || 'active').toLowerCase() === 'active';
                  })
                : [];
            var fsPcs = Math.max(1, parseInt(p.full_set_pieces || p.moq_full_set || vars.length || 1, 10) || 1);
            if (typeof window.dtAddToCart === 'function') {
                window.dtAddToCart(p, {
                    qty: 1,
                    full_set_pieces: fsPcs,
                    size: 'Full Set',
                    color: 'All Colors',
                    openDrawer: true,
                });
            }
            return;
        }
        if (role === 'wholesale') {
            var wsVars = Array.isArray(p.variants)
                ? p.variants.filter(function (v) {
                      return v && String(v.status || 'active').toLowerCase() === 'active';
                  })
                : [];
            var mcq = Math.max(1, parseInt(p.wholesaler_mcq || p.moq_single || p.moq || 1, 10) || 1);
            if (wsVars.length > 0 && mcq <= 1) {
                mcq = Math.max(
                    1,
                    wsVars.reduce(function (s, v) {
                        return s + Math.max(1, parseInt(v.mcq_ratio || 1, 10) || 1);
                    }, 0)
                );
            }
            var cCnt = (Array.isArray(p.colors) ? p.colors : []).filter(function (c) {
                return String(c || '').trim();
            }).length;
            var sCnt = (Array.isArray(p.sizes || p.size) ? p.sizes || p.size : []).filter(function (s) {
                return String(s || '').trim();
            }).length;
            if (typeof window.dtAddToCart === 'function') {
                window.dtAddToCart(p, {
                    qty: mcq,
                    mcq: mcq,
                    lot_type: 'single',
                    color: cCnt > 0 ? 'All Colors (' + cCnt + ')' : '',
                    size: sCnt > 0 ? 'All Sizes (' + sCnt + ')' : '',
                    openDrawer: true,
                });
            }
            return;
        }
        // Single-piece for Retailer / Reseller / Customer / Guest: open option picker if multiple options exist
        var optVars = Array.isArray(p.variants)
            ? p.variants.filter(function (v) {
                  return v && String(v.status || 'active').toLowerCase() === 'active';
              })
            : [];
        var cLen = (Array.isArray(p.colors) ? p.colors : []).filter(function (c) {
            return String(c || '').trim();
        }).length;
        var sLen = (Array.isArray(p.sizes || p.size) ? p.sizes || p.size : []).filter(function (s) {
            return String(s || '').trim();
        }).length;
        if (optVars.length > 1 || cLen > 1 || sLen > 1) {
            var qvFn = window.openQuickViewModal || window.openQuickView || window.openQV;
            if (typeof window.closeCartDrawer === 'function') window.closeCartDrawer();
            if (typeof qvFn === 'function') {
                qvFn(p.id);
                return;
            }
            window.location.href = '/product.php?id=' + encodeURIComponent(p.id);
            return;
        }
        if (typeof window.dtAddToCart === 'function') {
            window.dtAddToCart(p, { qty: 1, openDrawer: true });
        } else if (typeof window.addToCart === 'function') {
            window.addToCart(p);
        }
    };

    window.updateCartQty = function (idx, delta) {
        if (!window.cartState || !window.cartState[idx]) return;
        var row = window.cartState[idx];
        var isFs = String(row.selling_type || row.product_type || '').toLowerCase() === 'full_set';
        var step = isFs ? 1 : Math.max(1, parseInt(row.mcq, 10) || 1);
        var curQty = parseInt(row.qty || row.quantity || 1, 10) || 1;
        row.qty = curQty + delta * step;
        if (row.qty <= 0) {
            window.cartState.splice(idx, 1);
        }
        saveCart(window.cartState);
        window.renderCart();
    };

    window.removeFromCart = function (idx) {
        if (!window.cartState[idx]) return;
        window.cartState.splice(idx, 1);
        saveCart(window.cartState);
        window.renderCart();
        if (typeof window.showToast === 'function') window.showToast('Item removed from bag');
    };

    window.addToCart = function (productOrId, size, color, qty) {
        if (!productOrId) return;
        var product = productOrId;
        if (typeof productOrId === 'number' || typeof productOrId === 'string') {
            var products = window.allProducts || window.catalogProducts || window.products || [];
            var found = products.find(function (x) {
                return String(x.id) === String(productOrId);
            });
            if (!found) {
                try {
                    var rec = JSON.parse(localStorage.getItem('dtbrands_recently_viewed') || '[]');
                    found = rec.find(function (x) {
                        return String(x.id) === String(productOrId);
                    });
                } catch {
                    // Ignore localStorage error
                }
            }
            product = found;
        }
        if (!product) return;

        // Use role-based price from product data
        var unitPrice =
            product.price ||
            product.effective_price ||
            product.effective_customer_price ||
            product.effective_retail_price ||
            product.effective_wholesale_price ||
            product.effective_reseller_price ||
            0;
        // If price not available in product, fall back to retail_price - sale_discount
        if (!unitPrice || unitPrice === 0) {
            var saleDisc = product.sale_discount || product.sale_price || 0;
            var retail = product.retail_price || product.price || 0;
            unitPrice = Math.max(0, retail - saleDisc);
        }

        var addQty = 1;
        var chosenSize = '';
        var chosenColor = '';

        if (typeof size === 'object' && size !== null) {
            addQty = parseInt(size.qty, 10) || 1;
            chosenSize =
                size.size ||
                (Array.isArray(product.size) ? product.size[0] : product.size) ||
                (Array.isArray(product.sizes) ? product.sizes[0] : '') ||
                'Free Size';
            chosenColor =
                size.color || (Array.isArray(product.colors) ? product.colors[0] : product.color) || 'Standard';
        } else {
            addQty = parseInt(qty, 10) || 1;
            chosenSize =
                size ||
                (Array.isArray(product.size) ? product.size[0] : product.size) ||
                (Array.isArray(product.sizes) ? product.sizes[0] : '') ||
                'Free Size';
            chosenColor = color || (Array.isArray(product.colors) ? product.colors[0] : product.color) || 'Standard';
        }

        var imgPath =
            product.image ||
            product.img ||
            (Array.isArray(product.images) && product.images[0]) ||
            '/assets/images/product1.png';
        var pVariantId =
            product && product.variant_id
                ? parseInt(product.variant_id)
                : typeof size === 'object' && size && size.variant_id
                  ? parseInt(size.variant_id)
                  : null;
        var pProdId = parseInt(product.product_id || product.id);
        var pSku = (product && product.sku) || (typeof size === 'object' && size && size.sku ? size.sku : '') || '';
        var pType = product.product_type || (product.selling_type === 'set' ? 'full_set' : 'single_piece');
        var pSellingType = product.selling_type || (pType === 'full_set' ? 'set' : 'single');

        var existing = window.cartState.find(function (item) {
            if (pVariantId && item.variant_id) {
                return parseInt(item.variant_id) === pVariantId;
            }
            return (
                parseInt(item.id || item.product_id) === pProdId && item.size == chosenSize && item.color == chosenColor
            );
        });

        var itemMcq =
            typeof size === 'object' && size && size.mcq
                ? parseInt(size.mcq, 10)
                : product.mcq || product.wholesaler_mcq
                  ? parseInt(product.mcq || product.wholesaler_mcq, 10)
                  : 1;

        if (existing) {
            existing.qty += addQty;
            if (pVariantId && !existing.variant_id) existing.variant_id = pVariantId;
            if (pSku && !existing.sku) existing.sku = pSku;
            if (pType && !existing.product_type) existing.product_type = pType;
            if (pSellingType && !existing.selling_type) existing.selling_type = pSellingType;
            if (!existing.mcq || existing.mcq < itemMcq) existing.mcq = itemMcq;
        } else {
            window.cartState.push({
                id: pProdId,
                product_id: pProdId,
                variant_id: pVariantId,
                product_type: pType,
                selling_type: pSellingType,
                sku: pSku,
                name: product.name || product.title || 'Ethnic Attire',
                price: unitPrice,
                old_price: product.old_price ? parseInt(String(product.old_price).replace(/[^0-9]/g, ''), 10) : null,
                image: imgPath,
                size: chosenSize,
                color: chosenColor,
                qty: addQty,
                mcq: itemMcq,
            });
        }
        saveCart(window.cartState);
        window.renderCart();
        if (typeof window.showToast === 'function') {
            window.showToast('Added ' + (product.name || 'item') + ' to bag', 'cart');
        }
        window.openCartDrawer();
    };

    /* Direct 1-Click Add To Cart Alias */
    window.directAddToCart = function (productOrId, size, color, qty) {
        window.addToCart(productOrId, size, color, qty);
    };

    window.openCartDrawer = function () {
        var modal = document.getElementById('cartDrawerModal');
        if (modal) {
            modal.removeAttribute('inert');
            modal.classList.add('active');
            modal.setAttribute('aria-hidden', 'false');
            modal.style.setProperty('display', 'flex', 'important');
            modal.style.setProperty('opacity', '1', 'important');
            modal.style.setProperty('visibility', 'visible', 'important');
            modal.style.setProperty('pointer-events', 'auto', 'important');
            if (typeof window.dtSyncBodyScrollLock === 'function') {
                window.dtSyncBodyScrollLock();
            } else {
                document.body.style.overflow = 'hidden';
            }
            if (typeof window.renderCart === 'function') {
                window.renderCart();
            }
            setTimeout(function () {
                var t = document.getElementById('cdRecTrack');
                if (t) {
                    t.scrollLeft = 0;
                    if (typeof t._startAuto === 'function') t._startAuto();
                }
            }, 20);
        }
    };

    window.closeCartDrawer = function () {
        var modal = document.getElementById('cartDrawerModal');
        if (modal) {
            if (document.activeElement && modal.contains(document.activeElement)) {
                document.activeElement.blur();
            }
            modal.classList.remove('active');
            modal.setAttribute('aria-hidden', 'true');
            modal.setAttribute('inert', '');
            modal.style.removeProperty('display');
            modal.style.removeProperty('opacity');
            modal.style.removeProperty('visibility');
            modal.style.removeProperty('pointer-events');
            if (typeof window.dtSyncBodyScrollLock === 'function') {
                window.dtSyncBodyScrollLock();
            } else {
                document.body.style.overflow = '';
            }
        }
    };

    window.openCart = window.openCartDrawer;
    window.closeCart = window.closeCartDrawer;

    /* Comprehensive Multi-Page Global Badge Sync Helper */
    window.updateGlobalBadges = function () {
        var cartList = loadCart();
        var wishList = [];
        try {
            wishList = JSON.parse(localStorage.getItem('dtbrands_wishlist') || '[]') || [];
        } catch (e) {
            wishList = [];
        }
        window.cartState = cartList;
        window.wishlistState = wishList;

        var cartQty = cartList.reduce(function (sum, item) {
            return sum + (parseInt(item.qty || item.quantity, 10) || 1);
        }, 0);
        var wishQty = wishList.length;

        /* 1. Header Cart Badges */
        ['cartBadge', 'pdpCartCount', 'headerCartBadge', 'mobileCartBadge', 'wsCartBadge', 'wsDockCartBadge'].forEach(
            function (id) {
                var el = document.getElementById(id);
                if (el) {
                    el.textContent = cartQty;
                    el.style.display = cartQty > 0 ? 'flex' : 'none';
                }
            }
        );

        /* 2. Header & Mobile Bottom Wishlist Badges */
        [
            'wishlistBadge',
            'pdpWishlistCount',
            'smartWishlistBadge',
            'shopSmartWishlistBadge',
            'mobileWishBadge',
            'wsWishlistBadge',
        ].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) {
                el.textContent = wishQty;
                el.style.display = wishQty > 0 ? 'flex' : 'none';
            }
        });

        /* 3. Mobile Options Labels */
        var moreCartLabel = document.getElementById('moreCartLabel');
        if (moreCartLabel) {
            moreCartLabel.textContent = 'My Cart (' + cartQty + ' Item' + (cartQty === 1 ? '' : 's') + ')';
        }

        var moreWishlistLabel = document.getElementById('moreWishlistLabel');
        if (moreWishlistLabel) {
            moreWishlistLabel.textContent = 'My Wishlist (' + wishQty + ' Item' + (wishQty === 1 ? '' : 's') + ')';
        }

        /* 4. Subheader Labels */
        var cartBadgeSub = document.getElementById('cartBadgeSub');
        if (cartBadgeSub) {
            cartBadgeSub.textContent = cartQty + ' Luxury Item' + (cartQty === 1 ? '' : 's');
        }

        var wishlistBadgeSub = document.getElementById('wishlistBadgeSub');
        if (wishlistBadgeSub) {
            wishlistBadgeSub.textContent = wishQty + ' Saved Item' + (wishQty === 1 ? '' : 's');
        }

        /* 5. Checkout Item Counter */
        var coItemCount = document.getElementById('coItemCount');
        if (coItemCount) {
            coItemCount.textContent = cartQty;
        }

        /* 6. Product Cards Wishlist Sync */
        document.querySelectorAll('.card-wishlist-btn, .rec-wishlist-btn, .deal-card-wish-btn').forEach(function (btn) {
            var id = btn.dataset.id;
            var isWish = wishList.some(function (w) {
                return w.id == id || String(w.id) === String(id);
            });
            btn.classList.toggle('active', isWish);
            btn.setAttribute('aria-pressed', isWish ? 'true' : 'false');
            var path = btn.querySelector('svg path');
            if (path) {
                path.setAttribute('fill', isWish ? '#DC2626' : 'none');
                path.setAttribute('stroke', isWish ? '#DC2626' : 'currentColor');
            }
        });
    };

    /* Bind events on DOM Load */
    document.addEventListener('DOMContentLoaded', function () {
        window.renderCart();

        var closeBtn = document.getElementById('closeCartDrawerBtn');
        if (closeBtn) closeBtn.addEventListener('click', window.closeCartDrawer);

        var modal = document.getElementById('cartDrawerModal');
        if (modal) {
            modal.addEventListener('click', function (e) {
                if (e.target === modal) window.closeCartDrawer();
            });
        }

        var checkoutBtn = document.getElementById('cartCheckoutBtn');
        if (checkoutBtn) {
            checkoutBtn.addEventListener('click', function () {
                if (!window.cartState || window.cartState.length === 0) {
                    if (typeof window.showToast === 'function') window.showToast('Your bag is currently empty!');
                    return;
                }
                if (typeof window.closeCartDrawer === 'function') window.closeCartDrawer();
                if (typeof window.openCheckout === 'function') {
                    window.openCheckout();
                } else if (typeof window.openCheckoutModal === 'function') {
                    window.openCheckoutModal();
                } else {
                    window.location.href = '/checkout';
                }
            });
        }
    });

    /* Initial sync call */
    setTimeout(function () {
        window.renderCart();
    }, 50);
})();

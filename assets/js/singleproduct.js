(function () {
    'use strict';

    var currentProduct = window.currentProductData || {};
    window.currentPdpProduct = currentProduct;

    // ── Automatic Recently Viewed Product Recording ──
    try {
        var pToTrack = window.currentProductData || window.currentPdpProduct || {};
        if (pToTrack && pToTrack.id) {
            var storedList = JSON.parse(localStorage.getItem('dtbrands_recently_viewed') || '[]');
            if (!Array.isArray(storedList)) storedList = [];
            storedList = storedList.filter(function (x) {
                return x && Number(x.id) !== Number(pToTrack.id);
            });
            var pImg =
                pToTrack.image ||
                (Array.isArray(pToTrack.images) && pToTrack.images[0]) ||
                '/assets/images/no-image.svg';
            var pPrice =
                Number(
                    pToTrack.effective_price ??
                        pToTrack.price ??
                        pToTrack.effective_customer_price ??
                        pToTrack.customer_price ??
                        0
                ) || 0;
            var pOldPrice = Number(pToTrack.old_price || pToTrack.mrp) || 0;
            var pDiscount =
                pToTrack.discount ||
                (pOldPrice > pPrice && pPrice > 0
                    ? Math.round(((pOldPrice - pPrice) / pOldPrice) * 100) + '% OFF'
                    : '');

            storedList.unshift({
                id: pToTrack.id,
                name: pToTrack.name || pToTrack.title || 'Product #' + pToTrack.id,
                price: pPrice,
                old_price: pOldPrice,
                discount: pDiscount,
                image: pImg,
                category: String(pToTrack.category || 'ETHNIC WEAR').toUpperCase(),
                fabric: pToTrack.fabric || '',
                in_stock: pToTrack.in_stock !== false,
            });
            if (storedList.length > 20) storedList = storedList.slice(0, 20);
            localStorage.setItem('dtbrands_recently_viewed', JSON.stringify(storedList));
        }
    } catch {
        // Ignore localStorage quota errors silently
    }

    // ── Global Luxury Designer Toast Helper ──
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
    window.showWsToast = window.showToast;

    // ═════════════════════════════════════════════════════════════
    // SMART HAND SCROLLING & AUTO-SLIDER (MAIN PRODUCT GALLERY)
    // ═════════════════════════════════════════════════════════════
    var track = document.getElementById('pdpSliderTrack');
    var counter = document.getElementById('pdpSlideCounter');
    var dotsWrap = document.getElementById('pdpGalleryDots');
    var totalSlides = window.totalSlidesCount || document.querySelectorAll('.gallery-thumb').length || 4;
    var currentSlideIdx = 0;
    var galleryAutoTimer = null;
    var galleryResumeTimeout = null;

    // Generate Gallery Dots (Pure Photos)
    function buildGalleryDots() {
        if (!dotsWrap) return;
        dotsWrap.innerHTML = '';
        var slides = document.querySelectorAll('#pdpSliderTrack .pdp-slide');
        var count = slides.length || totalSlides;
        for (var i = 0; i < count; i++) {
            var dot = document.createElement('div');
            dot.className = 'pdp-gallery-dot' + (i === 0 ? ' active' : '');
            dot.setAttribute('data-idx', i);
            dot.onclick = (function (idx) {
                return function () {
                    window.goToSlide(idx);
                };
            })(i);
            dotsWrap.appendChild(dot);
        }
    }
    buildGalleryDots();

    window.goToSlide = function (idx) {
        if (!track) return;
        currentSlideIdx = ((idx % totalSlides) + totalSlides) % totalSlides;
        var width = track.clientWidth;
        track.scrollTo({ left: currentSlideIdx * width, behavior: 'smooth' });
        updateActiveThumbnail(currentSlideIdx);
        updateActiveDots(currentSlideIdx);
        if (counter) counter.textContent = currentSlideIdx + 1 + ' / ' + totalSlides;
        restartGalleryAutoTimer();
    };

    window.openProductVideosReel = function (productData, videoIndex) {
        var p = productData || window.currentProductData;
        var vIdx = typeof videoIndex === 'number' ? videoIndex : 0;
        if (typeof window.openReelsModal === 'function') {
            window.openReelsModal(p, vIdx);
        }
    };

    window.slidePdpGallery = function (delta) {
        window.goToSlide(currentSlideIdx + delta);
    };

    function isElementInViewport(el) {
        if (!el) return false;
        var rect = el.getBoundingClientRect();
        return rect.bottom > 0 && rect.top < (window.innerHeight || document.documentElement.clientHeight);
    }

    function updateActiveThumbnail(idx) {
        var strip = document.getElementById('pdpThumbnailsStrip');
        document.querySelectorAll('.pdp-thumb-item').forEach(function (item, i) {
            var isActive = i === idx;
            item.classList.toggle('active', isActive);
            if (isActive && strip) {
                var offset = item.offsetLeft - strip.clientWidth / 2 + item.clientWidth / 2;
                strip.scrollTo({ left: Math.max(0, offset), behavior: 'smooth' });
            }
        });
    }

    function updateActiveDots(idx) {
        if (!dotsWrap) return;
        dotsWrap.querySelectorAll('.pdp-gallery-dot').forEach(function (dot, i) {
            dot.classList.toggle('active', i === idx);
        });
    }

    function startGalleryAutoTimer() {
        if (galleryAutoTimer) clearInterval(galleryAutoTimer);
        if (totalSlides <= 1) return;
        galleryAutoTimer = setInterval(function () {
            if (document.hidden || (document.body && document.body.classList.contains('pdp-popup-active'))) return;
            var sliderBox = document.getElementById('pdpGallerySlider');
            if (sliderBox && !isElementInViewport(sliderBox)) return;
            window.slidePdpGallery(1);
        }, 4500);
    }

    function pauseGalleryAutoTimer() {
        if (galleryAutoTimer) {
            clearInterval(galleryAutoTimer);
            galleryAutoTimer = null;
        }
        if (galleryResumeTimeout) {
            clearTimeout(galleryResumeTimeout);
            galleryResumeTimeout = null;
        }
    }

    function restartGalleryAutoTimer() {
        pauseGalleryAutoTimer();
        galleryResumeTimeout = setTimeout(startGalleryAutoTimer, 4000);
    }

    if (track) {
        startGalleryAutoTimer();

        // A video that is left playing while the shopper scrolls to another slide
        // keeps its audio going, so each clip pauses when it leaves the viewport.
        track.querySelectorAll('video').forEach(function (vid) {
            vid.addEventListener('play', pauseGalleryAutoTimer);
        });

        // Pause on hover
        var sliderBox = document.getElementById('pdpGallerySlider');
        if (sliderBox) {
            sliderBox.addEventListener('mouseenter', pauseGalleryAutoTimer);
            sliderBox.addEventListener('mouseleave', startGalleryAutoTimer);
        }

        // Passive Touch Listeners (native CSS scroll-snap handles swipe smoothly without blocking page vertical scroll)
        track.addEventListener(
            'touchstart',
            function () {
                pauseGalleryAutoTimer();
            },
            { passive: true }
        );

        track.addEventListener(
            'touchend',
            function () {
                restartGalleryAutoTimer();
            },
            { passive: true }
        );

        // Mouse Dragging & Click-to-Zoom on Desktop/Touch
        var isMouseDrag = false;
        var mouseDragged = false;
        var mouseStartX = 0;
        var mouseStartScroll = 0;

        track.addEventListener('mousedown', function (e) {
            pauseGalleryAutoTimer();
            isMouseDrag = true;
            mouseDragged = false;
            mouseStartX = e.clientX;
            mouseStartScroll = track.scrollLeft;
            track.classList.add('dragging');
        });

        window.addEventListener('mousemove', function (e) {
            if (!isMouseDrag) return;
            var diffX = e.clientX - mouseStartX;
            if (Math.abs(diffX) > 6) mouseDragged = true;
            track.scrollLeft = mouseStartScroll - diffX;
        });

        window.addEventListener('mouseup', function (e) {
            if (!isMouseDrag) return;
            isMouseDrag = false;
            track.classList.remove('dragging');
            var diffX = e.clientX - mouseStartX;
            if (diffX < -40) {
                window.slidePdpGallery(1);
            } else if (diffX > 40) {
                window.slidePdpGallery(-1);
            } else {
                window.goToSlide(currentSlideIdx);
            }
            restartGalleryAutoTimer();
        });

        track.addEventListener('click', function (e) {
            if (mouseDragged) {
                mouseDragged = false;
                return;
            }
            var slideEl = e.target && e.target.closest ? e.target.closest('.pdp-slide:not(.pdp-slide-empty)') : null;
            if (slideEl && e.target.tagName === 'IMG' && typeof window.openFullscreenImage === 'function') {
                var idx = Number(slideEl.getAttribute('data-idx'));
                window.openFullscreenImage(isNaN(idx) ? currentSlideIdx : idx);
            }
        });
    }

    // Helper: sync PDP modal state (scroll lock + mobile sticky bar + popup class)
    window.syncPdpModalState = function () {
        var anyPdpOpen = !!document.querySelector('#pdpLightboxOverlay.open, .pdp-modal-overlay.open');
        document.body.classList.toggle('pdp-popup-active', anyPdpOpen);
        if (anyPdpOpen) {
            if (typeof window.hidePdpMobileBar === 'function') window.hidePdpMobileBar();
        } else {
            if (typeof window.showPdpMobileBar === 'function') window.showPdpMobileBar();
        }
        if (typeof window.dtSyncBodyScrollLock === 'function') {
            window.dtSyncBodyScrollLock();
        } else {
            document.body.style.overflow = anyPdpOpen ? 'hidden' : '';
        }
    };

    if (track) {
        // Scroll listener for syncing counter and dots
        track.addEventListener(
            'scroll',
            function () {
                var width = track.clientWidth;
                if (width > 0) {
                    var idx = Math.round(track.scrollLeft / width);
                    if (idx !== currentSlideIdx && idx >= 0 && idx < totalSlides) {
                        currentSlideIdx = idx;
                        updateActiveThumbnail(idx);
                        updateActiveDots(idx);
                        if (counter) counter.textContent = idx + 1 + ' / ' + totalSlides;
                    }
                }
            },
            { passive: true }
        );
    }

    function syncPdpVariantDisplay() {
        if (!currentProduct || !currentProduct.id) return;
        if ((currentProduct.selling_type || '') === 'full_set' || window.isWholesaleUser) return;
        var sel = pdpSelection();
        var skuEl = document.querySelector('.pdp-sku-badge');
        if (skuEl && sel.sku) {
            skuEl.textContent = 'SKU: ' + sel.sku;
        }
        var priceEl = document.querySelector('.pdp-price-card .pdp-price-val');
        if (priceEl && Number(sel.price) > 0) {
            priceEl.textContent = '₹' + Math.round(Number(sel.price)).toLocaleString('en-IN');
        }
        var taxLine = document.querySelector('.pdp-price-card .pdp-tax-line');
        var hasVariants = Array.isArray(currentProduct.variants) && currentProduct.variants.length > 0;
        var stk = Number(sel.stock !== undefined ? sel.stock : currentProduct.stock_qty || 0);
        var needsChoice = hasVariants && (sel.needs_color || sel.needs_size);
        var variantMissing = hasVariants && !needsChoice && !sel.variant_id && (sel.color !== '' || sel.size !== '');
        if (taxLine) {
            var stockSpan = needsChoice
                ? '<span style="color:#8A681F;font-weight:700;">Select ' +
                  (sel.needs_color && sel.needs_size ? 'color &amp; size' : sel.needs_color ? 'a color' : 'a size') +
                  '</span>'
                : variantMissing
                  ? '<span style="color:#DC2626;font-weight:700;">Combination Unavailable</span>'
                  : stk > 0
                    ? '<span class="green"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><polyline points="20 6 9 17 4 12"></polyline></svg>In Stock (' +
                      stk +
                      ' pcs)</span>'
                    : '<span style="color:#DC2626;font-weight:700;">Out of Stock</span>';
            taxLine.innerHTML = '<span>Inclusive of all taxes</span> • ' + stockSpan;
        }
        var blocked = variantMissing || stk <= 0;
        document.querySelectorAll('.pdp-atc-btn, .pdp-buy-btn').forEach(function (b) {
            b.disabled = blocked;
        });
        if (typeof window.syncPdpActionSheetState === 'function') {
            window.syncPdpActionSheetState();
        }
    }

    function syncAvailableSizesForColor(selectedColor) {
        if (!currentProduct || !Array.isArray(currentProduct.variants) || !currentProduct.variants.length) {
            return;
        }
        var normColor = String(selectedColor || '')
            .toLowerCase()
            .trim();
        var matchingVariants = currentProduct.variants.filter(function (v) {
            var vStatus = String(v.status || 'active')
                .toLowerCase()
                .trim();
            if (vStatus !== 'active') return false;
            return (
                String(v.color || v.color_name || '')
                    .toLowerCase()
                    .trim() === normColor
            );
        });

        if (!matchingVariants.length) {
            document.querySelectorAll('.pdp-size-btn').forEach(function (btn) {
                btn.style.display = 'none';
                btn.classList.remove('active');
                btn.setAttribute('disabled', 'disabled');
                btn.setAttribute('aria-disabled', 'true');
            });
            syncPdpVariantDisplay();
            return;
        }

        var availableSizes = {};
        matchingVariants.forEach(function (v) {
            var sz = String(v.size || v.size_name || '')
                .toLowerCase()
                .trim();
            if (sz) {
                availableSizes[sz] = v;
            }
        });

        var inStockCount = 0;
        var sizeButtons = document.querySelectorAll('.pdp-size-btn');
        var firstInStockBtn = null;
        var firstValidBtn = null;
        var currentlyActiveValid = false;

        sizeButtons.forEach(function (btn) {
            var sVal = String(btn.getAttribute('data-size') || '')
                .toLowerCase()
                .trim();
            var mv = availableSizes[sVal];
            if (mv) {
                var mvStock = Number(mv.stock_qty !== undefined ? mv.stock_qty : currentProduct.stock_qty || 0);
                btn.style.display = '';
                btn.style.opacity = mvStock > 0 ? '1' : '0.45';
                if (mvStock > 0) {
                    inStockCount++;
                    btn.removeAttribute('disabled');
                    btn.setAttribute('aria-disabled', 'false');
                    btn.removeAttribute('title');
                    if (!firstInStockBtn) firstInStockBtn = btn;
                } else {
                    btn.setAttribute('disabled', 'disabled');
                    btn.setAttribute('aria-disabled', 'true');
                    btn.setAttribute('title', 'Out of stock in ' + selectedColor);
                }
                if (!firstValidBtn) firstValidBtn = btn;
                if (btn.classList.contains('active') && mvStock > 0) currentlyActiveValid = true;
                else if (mvStock <= 0) btn.classList.remove('active');
            } else {
                btn.classList.remove('active');
                btn.style.display = 'none';
                btn.setAttribute('disabled', 'disabled');
                btn.setAttribute('aria-disabled', 'true');
            }
        });

        // Only auto-select size when literally 1 in-stock size exists (Flipkart/Myntra rule)
        if (!currentlyActiveValid && inStockCount === 1 && firstInStockBtn) {
            firstInStockBtn.classList.add('active');
        }
        syncPdpVariantDisplay();
    }

    function isPdpColorInStock(colorName, prod) {
        var vars = prod && Array.isArray(prod.variants) ? prod.variants : [];
        if (!vars.length) return prod ? prod.in_stock !== false && Number(prod.stock_qty || 0) > 0 : true;
        var norm = String(colorName || '')
            .toLowerCase()
            .trim();
        var matches = vars.filter(function (v) {
            return (
                String(v.status || 'active')
                    .toLowerCase()
                    .trim() === 'active' &&
                String(v.color || v.color_name || '')
                    .toLowerCase()
                    .trim() === norm
            );
        });
        if (!matches.length) return false;
        return matches.some(function (v) {
            return Number(v.stock_qty !== undefined ? v.stock_qty : prod.stock_qty || 0) > 0;
        });
    }

    function getPdpEffectiveColorList(prod) {
        var raw = [];
        if (prod && Array.isArray(prod.colors)) {
            prod.colors.forEach(function (c) {
                var s = String(c || '').trim();
                if (s && raw.indexOf(s) === -1) raw.push(s);
            });
        }
        if (raw.length === 0 && prod && Array.isArray(prod.variants)) {
            prod.variants.forEach(function (v) {
                var s = String(v.color || v.color_name || '').trim();
                if (s && raw.indexOf(s) === -1) raw.push(s);
            });
        }
        return raw;
    }

    function getPdpEffectiveSizeList(prod) {
        var raw = [];
        var src = prod && Array.isArray(prod.sizes) ? prod.sizes : prod && Array.isArray(prod.size) ? prod.size : [];
        src.forEach(function (s) {
            var str = String(s || '').trim();
            if (str && raw.indexOf(str) === -1) raw.push(str);
        });
        if (raw.length === 0 && prod && Array.isArray(prod.variants)) {
            prod.variants.forEach(function (v) {
                var str = String(v.size || v.size_name || '').trim();
                if (str && raw.indexOf(str) === -1) raw.push(str);
            });
        }
        return raw;
    }

    function shakePdpOptionGroup(el) {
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

    // Colour Selector
    window.selectPdpColor = function (btn) {
        if (!btn) return;
        if (btn.classList.contains('is-oos') || btn.disabled) {
            var oosName = btn.dataset.color || 'This color';
            var errEl = document.getElementById('pdpSheetError');
            if (errEl) {
                errEl.style.display = 'block';
                errEl.textContent = oosName + ' is currently out of stock. Please pick an available color.';
            } else if (typeof window.showToast === 'function') {
                window.showToast(oosName + ' is currently out of stock.');
            }
            return;
        }
        document.querySelectorAll('.pdp-color-btn').forEach(function (b) {
            b.classList.remove('active');
        });
        btn.classList.add('active');
        var colorVal = btn.dataset.color || '';
        window._pdpManualColorPicked = colorVal;
        var nameEl = document.getElementById('pdpSelectedColorName');
        if (nameEl) {
            nameEl.textContent = colorVal;
            nameEl.classList.remove('is-prompt');
        }
        var swWrap = document.getElementById('pdpColorSwatches');
        if (swWrap) swWrap.classList.remove('dt-opt-shake');
        if (typeof btn.scrollIntoView === 'function') {
            try {
                btn.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
            } catch (e) {}
        }
        syncAvailableSizesForColor(colorVal);
        if (typeof window.syncPdpActionSheetState === 'function') window.syncPdpActionSheetState();
        var cImg = btn.getAttribute('data-color-img') || resolvePdpColorImage(colorVal, currentProduct);
        if (cImg) {
            var canonColorImg =
                (window._pdpImgCanonicalMap && window._pdpImgCanonicalMap[pdpNormMediaKey(cImg)]) || cImg;
            var thumbEl = document.getElementById('pdpSheetThumb');
            if (thumbEl) thumbEl.src = canonColorImg;
            if (typeof window.goToSlide === 'function') {
                var imgs = document.querySelectorAll('#pdpSliderTrack .pdp-slide img, .pdp-gallery-track img, .pdp-gallery-slide img');
                var cKey = pdpNormMediaKey(canonColorImg);
                for (var gi = 0; gi < imgs.length; gi++) {
                    var s = String(imgs[gi].getAttribute('src') || '');
                    var sKey = pdpNormMediaKey(s);
                    if (s && (sKey === cKey || s === canonColorImg || s.indexOf(canonColorImg) !== -1 || canonColorImg.indexOf(s) !== -1)) {
                        window.goToSlide(gi);
                        break;
                    }
                }
            }
        }
    };

    // Size Selector
    window.selectPdpSize = function (btn) {
        if (!btn || btn.disabled) return;
        document.querySelectorAll('.pdp-size-btn').forEach(function (b) {
            b.classList.remove('active');
        });
        btn.classList.add('active');
        window._pdpManualSizePicked = btn.dataset.size || '';
        var szNameEl = document.getElementById('pdpSelectedSizeName');
        if (szNameEl) {
            szNameEl.textContent = btn.dataset.size || '';
            szNameEl.classList.remove('is-prompt');
        }
        var szWrap = document.getElementById('pdpSizeGrid');
        if (szWrap) szWrap.classList.remove('dt-opt-shake');
        syncPdpVariantDisplay();
        if (typeof window.syncPdpActionSheetState === 'function') window.syncPdpActionSheetState();
    };

    // Quantity Counter
    var mcqStep =
        window.isWholesaleUser && currentProduct && (currentProduct.selling_type || 'single_piece') === 'single_piece'
            ? Math.max(1, parseInt(currentProduct.wholesaler_mcq || window.wholesalerMcq, 10) || 1)
            : 1;
    var currentQty = mcqStep;
    window.updatePdpQty = function (delta) {
        var step =
            window.isWholesaleUser &&
            currentProduct &&
            (currentProduct.selling_type || 'single_piece') === 'single_piece'
                ? Math.max(1, parseInt(currentProduct.wholesaler_mcq || window.wholesalerMcq, 10) || 1)
                : 1;
        var maxQty = 500;
        if (currentProduct && (currentProduct.selling_type || '') !== 'full_set') {
            var selStk = typeof pdpSelection === 'function' ? Number(pdpSelection().stock) : 0;
            if (selStk > 0 && !isNaN(selStk)) {
                maxQty = Math.min(500, Math.max(step, Math.floor(selStk / step) * step || step));
            }
        }
        currentQty += delta * step;
        if (currentQty < step) currentQty = step;
        if (currentQty > maxQty) currentQty = maxQty;
        var qEl = document.getElementById('pdpQtyVal');
        if (qEl) qEl.textContent = currentQty;

        var fullSetBadge = document.getElementById('pdpTotalPiecesBadge');
        if (fullSetBadge) {
            if (currentProduct && currentProduct.selling_type === 'full_set') {
                var pieces = Math.max(
                    1,
                    Number(currentProduct.full_set_pieces || (currentProduct.variants ? currentProduct.variants.length : 1))
                );
                fullSetBadge.textContent = currentQty * pieces + ' physical pieces';
            } else if (
                window.isWholesaleUser &&
                currentProduct &&
                (currentProduct.selling_type || 'single_piece') === 'single_piece'
            ) {
                var lots = Math.floor(currentQty / step);
                fullSetBadge.textContent = currentQty + ' pcs (' + lots + ' MCQ)';
            }
        }
        if (typeof window.syncPdpActionSheetState === 'function') {
            window.syncPdpActionSheetState();
        }
    };

    // Accordion Toggle
    window.togglePdpAcc = function (headerBtn) {
        var parentItem = headerBtn.closest('.pdp-acc-item');
        if (parentItem) {
            var isOpen = parentItem.classList.toggle('open');
            headerBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        }
    };

    // MCQ Variant Selection handler
    window.selectPdpMcqVariant = function (radioEl) {
        if (!radioEl) return;
        document.querySelectorAll('.pdp-mcq-card').forEach(function (card) {
            card.classList.remove('active');
            card.style.borderColor = '#E2E8F0';
            card.style.background = '#FFFFFF';
        });
        var card = radioEl.closest('.pdp-mcq-card');
        if (card) {
            card.classList.add('active');
            card.style.borderColor = '#8A681F';
            card.style.background = '#FAF8F2';
        }
    };

    // Reads the shopper's actual choice (MCQ, Full Set, or Normal Color+Size)
    function pdpSelection() {
        var activeUnitPrice = Number(currentProduct.effective_price ?? currentProduct.price ?? 0);
        if (window.isWholesaleUser && (currentProduct.selling_type || 'single_piece') === 'single_piece') {
            var mcqCount = Math.max(1, parseInt(currentProduct.wholesaler_mcq || window.wholesalerMcq, 10) || 1);
            var colCount = currentProduct.colors && currentProduct.colors.length ? currentProduct.colors.length : 1;
            var szCount = currentProduct.size && currentProduct.size.length ? currentProduct.size.length : 1;
            return {
                variant_id: null,
                sku: currentProduct.sku || '',
                color: 'All Colors (' + colCount + ')',
                size: 'All Sizes (' + szCount + ')',
                price: activeUnitPrice,
                stock: currentProduct.stock_qty || 100,
                selling_type: 'single_piece',
                mcq: mcqCount,
            };
        }

        var mcqRadio = document.querySelector('input[name="pdp_variant_mcq"]:checked');
        if (mcqRadio) {
            var vId = parseInt(mcqRadio.dataset.variantId, 10) || null;
            return {
                variant_id: vId,
                sku: mcqRadio.dataset.sku || currentProduct.sku || '',
                color: mcqRadio.dataset.color || '',
                size: mcqRadio.dataset.size || '',
                price: parseFloat(mcqRadio.dataset.price) || activeUnitPrice,
                stock: parseInt(mcqRadio.dataset.stock, 10) || currentProduct.stock_qty || 0,
                selling_type: currentProduct.selling_type || 'single_piece',
                mcq: 1,
            };
        }

        if ((currentProduct.selling_type || '') === 'full_set') {
            var fPieces = Math.max(
                1,
                Number(currentProduct.full_set_pieces || (currentProduct.variants ? currentProduct.variants.length : 1))
            );
            return {
                variant_id: null,
                sku: currentProduct.sku || '',
                color: 'All Configured Colors',
                size: 'All Configured Sizes',
                price: activeUnitPrice,
                stock: currentProduct.stock_qty || 10,
                selling_type: 'full_set',
                mcq: fPieces,
                full_set_pieces: fPieces,
            };
        }

        var activeSizeBtn = document.querySelector('.pdp-size-btn.active');
        var sizeList = getPdpEffectiveSizeList(currentProduct);
        var activeColorBtn = document.querySelector('.pdp-color-btn.active');
        var colorList = getPdpEffectiveColorList(currentProduct);
        // Flipkart / Amazon / Myntra rule: never auto-fallback when multiple options exist
        var chosenColor = activeColorBtn ? activeColorBtn.dataset.color || '' : colorList.length === 1 ? colorList[0] : '';
        var chosenSize = activeSizeBtn ? activeSizeBtn.dataset.size || '' : sizeList.length === 1 ? sizeList[0] : '';
        var needsColor = colorList.length > 1 && !chosenColor;
        var needsSize = sizeList.length > 1 && !chosenSize;

        var variants = Array.isArray(currentProduct.variants) ? currentProduct.variants : [];
        var matched =
            needsColor || needsSize
                ? null
                : variants.find(function (v) {
                      if (
                          String(v.status || 'active')
                              .toLowerCase()
                              .trim() !== 'active'
                      )
                          return false;
                      var vc = String(v.color || v.color_name || '')
                          .toLowerCase()
                          .trim();
                      var vs = String(v.size || v.size_name || '')
                          .toLowerCase()
                          .trim();
                      if (chosenColor && chosenSize)
                          return vc === chosenColor.toLowerCase().trim() && vs === chosenSize.toLowerCase().trim();
                      if (chosenColor) return vc === chosenColor.toLowerCase().trim();
                      if (chosenSize) return vs === chosenSize.toLowerCase().trim();
                      return true;
                  });
        if (!matched && !needsColor && !needsSize && chosenColor) {
            matched = variants.find(function (v) {
                return (
                    String(v.status || 'active')
                        .toLowerCase()
                        .trim() === 'active' &&
                    String(v.color || v.color_name || '')
                        .toLowerCase()
                        .trim() === chosenColor.toLowerCase().trim()
                );
            });
        }

        return {
            variant_id: matched ? matched.id || matched.variant_id || null : null,
            sku: matched && matched.sku ? matched.sku : currentProduct.sku || '',
            color: chosenColor,
            size: chosenSize,
            needs_color: needsColor,
            needs_size: needsSize,
            image: (matched && matched.image) || (chosenColor ? resolvePdpColorImage(chosenColor, currentProduct) : '') || '',
            price: matched && Number(matched.price) > 0 ? Number(matched.price) : activeUnitPrice,
            stock:
                needsColor || needsSize
                    ? Number(currentProduct.stock_qty || 0)
                    : matched && matched.stock_qty !== undefined
                      ? Number(matched.stock_qty)
                      : variants.length
                        ? 0
                        : currentProduct.stock_qty || 0,
            selling_type: currentProduct.selling_type || 'single_piece',
            mcq: 1,
        };
    }
    window.pdpSelection = pdpSelection;

    // Sync PDP main wishlist button
    window.syncPdpWishlistButton = function () {
        try {
            if (!currentProduct || !currentProduct.id) return;
            var wish = JSON.parse(localStorage.getItem('dtbrands_wishlist') || '[]');
            var inWish = wish.some(function (item) {
                var itemId = typeof item === 'object' && item !== null ? item.id : item;
                return String(itemId) === String(currentProduct.id);
            });
            var wishBtn = document.getElementById('pdpMainWishBtn');
            if (wishBtn) {
                wishBtn.classList.toggle('active', inWish);
                var svg = wishBtn.querySelector('.pdp-wish-svg');
                if (svg) {
                    svg.setAttribute('fill', inWish ? '#DC2626' : 'none');
                    svg.setAttribute('stroke', inWish ? '#DC2626' : 'currentColor');
                }
                var txt = wishBtn.querySelector('.pdp-wish-text');
                if (txt) {
                    txt.textContent = inWish ? 'Saved to Wishlist' : 'Save to Wishlist';
                }
            }
        } catch {
            /* ignore */
        }
    };

    // Add To Bag Function (Integrates directly with Cart Drawer & real-time sync)
    window.handlePdpAddToCart = function () {
        var sel = pdpSelection();
        var unitPrice = sel.price || Number(currentProduct.effective_price ?? currentProduct.price ?? 0);
        var fPieces = Math.max(
            1,
            Number(
                sel.full_set_pieces ||
                    currentProduct.full_set_pieces ||
                    (currentProduct.variants ? currentProduct.variants.length : 1)
            )
        );
        var itemData = {
            id: currentProduct.id,
            product_id: currentProduct.id,
            variant_id: sel.variant_id,
            product_type: sel.selling_type,
            selling_type: sel.selling_type,
            name: currentProduct.name,
            sku: sel.sku || currentProduct.sku,
            image:
                sel.image ||
                resolvePdpColorImage(sel.color, currentProduct) ||
                currentProduct.primary_image ||
                currentProduct.image,
            size: sel.size,
            color: sel.color,
            qty: currentQty,
            price: unitPrice,
            effective_price: unitPrice,
            stock: sel.stock,
            full_set_pieces: fPieces,
            mcq: sel.mcq || (currentProduct.selling_type === 'full_set' ? fPieces : 1),
        };

        if (typeof window.dtAddToCart === 'function') {
            window.dtAddToCart(itemData, {
                qty: currentQty,
                size: sel.size,
                color: sel.color,
                variant_id: sel.variant_id,
                mcq: itemData.mcq,
                full_set_pieces: fPieces,
                openDrawer: true,
            });
        } else if (typeof window.addToCart === 'function') {
            window.addToCart(itemData, { qty: currentQty, size: sel.size, color: sel.color, mcq: itemData.mcq });
            window.showToast('Added ' + (currentProduct.name || 'item') + ' to Bag!');
            if (typeof window.openCartDrawer === 'function') window.openCartDrawer();
        } else {
            try {
                var cart = JSON.parse(localStorage.getItem('dtbrands_cart') || '[]');
                cart.push(itemData);
                localStorage.setItem('dtbrands_cart', JSON.stringify(cart));
            } catch {
                /* ignore */
            }
            window.showToast('Added ' + (currentProduct.name || 'item') + ' to Bag!');
        }

        if (typeof window.syncPdpHeaderState === 'function') window.syncPdpHeaderState();
    };

    // Buy Now (Instant Checkout Flow without popping open Cart Drawer behind Checkout)
    window.handlePdpBuyNow = function () {
        var sel = pdpSelection();
        var unitPrice = sel.price || Number(currentProduct.effective_price ?? currentProduct.price ?? 0);
        var fPieces = Math.max(
            1,
            Number(
                sel.full_set_pieces ||
                    currentProduct.full_set_pieces ||
                    (currentProduct.variants ? currentProduct.variants.length : 1)
            )
        );
        var itemData = {
            id: currentProduct.id,
            product_id: currentProduct.id,
            variant_id: sel.variant_id,
            product_type: sel.selling_type,
            selling_type: sel.selling_type,
            name: currentProduct.name,
            sku: sel.sku || currentProduct.sku,
            image:
                sel.image ||
                resolvePdpColorImage(sel.color, currentProduct) ||
                currentProduct.primary_image ||
                currentProduct.image,
            size: sel.size,
            color: sel.color,
            qty: currentQty,
            price: unitPrice,
            effective_price: unitPrice,
            stock: sel.stock,
            full_set_pieces: fPieces,
            mcq: sel.mcq || (currentProduct.selling_type === 'full_set' ? fPieces : 1),
        };

        if (typeof window.dtBuyNow === 'function') {
            window.dtBuyNow(itemData, {
                qty: currentQty,
                size: sel.size,
                color: sel.color,
                variant_id: sel.variant_id,
                mcq: itemData.mcq,
                full_set_pieces: fPieces,
            });
            if (typeof window.syncPdpHeaderState === 'function') window.syncPdpHeaderState();
            return;
        }

        if (typeof window.dtAddToCart === 'function') {
            window.dtAddToCart(itemData, {
                qty: currentQty,
                size: sel.size,
                color: sel.color,
                variant_id: sel.variant_id,
                mcq: itemData.mcq,
                full_set_pieces: fPieces,
                openDrawer: false,
            });
        } else if (typeof window.addToCart === 'function') {
            window.addToCart(itemData, {
                qty: currentQty,
                size: sel.size,
                color: sel.color,
                mcq: itemData.mcq,
                openDrawer: false,
            });
        }

        if (typeof window.syncPdpHeaderState === 'function') window.syncPdpHeaderState();
        if (typeof window.closeCartDrawer === 'function') window.closeCartDrawer();

        if (typeof window.openCheckoutModal === 'function') {
            setTimeout(function () {
                window.openCheckoutModal();
            }, 60);
        } else if (typeof window.openCheckout === 'function') {
            setTimeout(function () {
                window.openCheckout();
            }, 60);
        } else {
            window.location.href =
                '/checkout.php?buy_id=' +
                encodeURIComponent(currentProduct.id) +
                '&qty=' +
                encodeURIComponent(currentQty) +
                (sel.color ? '&color=' + encodeURIComponent(sel.color) : '') +
                (sel.size ? '&size=' + encodeURIComponent(sel.size) : '') +
                (sel.variant_id ? '&variant_id=' + encodeURIComponent(sel.variant_id) : '');
        }
    };

    // Wishlist Toggle
    window.handlePdpWishlistClick = function () {
        if (typeof window.dtToggleWishlist === 'function') {
            window.dtToggleWishlist(currentProduct.id);
        } else if (typeof window.toggleWishlistProduct === 'function') {
            var added = window.toggleWishlistProduct(currentProduct);
            var wishBtn = document.getElementById('pdpMobWishBtn');
            if (wishBtn) wishBtn.classList.toggle('active', added);
            window.showToast(added ? 'Saved to wishlist' : 'Removed from wishlist');
            if (typeof window.syncPdpHeaderState === 'function') window.syncPdpHeaderState();
        }
        if (typeof window.syncPdpWishlistButton === 'function') window.syncPdpWishlistButton();
    };

    // Pincode Delivery Estimator.
    //
    // There is no serviceability data anywhere in the project -- no courier API,
    // no pincode table -- so this cannot promise a delivery date or COD. It used
    // to answer any six digits with "Fast Delivery by <today + 3 days>" and
    // "Cash on Delivery Available for <pin>", which is a delivery promise and a
    // payment-method promise the shop had not actually checked. It now states the
    // usual dispatch window as an estimate and sends the shopper to WhatsApp for
    // a confirmed date and COD availability.
    window.checkPincodeDelivery = function () {
        var input = document.getElementById('pdpPincodeInput');
        var res = document.getElementById('pdpPincodeResult');
        if (!input || !res) return;

        var pin = input.value.trim();
        if (!/^[1-9][0-9]{5}$/.test(pin)) {
            res.style.display = 'block';
            res.style.color = '#D32F2F';
            res.textContent = 'Please enter a valid 6-digit Indian pincode.';
            return;
        }

        var waNumber = window.pdpWhatsAppNumber || '917046363528';
        var askText =
            'Hi, can you confirm delivery and COD for pincode ' +
            pin +
            (currentProduct && currentProduct.name ? ' for ' + currentProduct.name : '') +
            '?';
        var waHref =
            'https://api.whatsapp.com/send?phone=' +
            encodeURIComponent(waNumber) +
            '&text=' +
            encodeURIComponent(askText);

        res.style.display = 'block';
        res.style.color = '#5A5348';
        res.innerHTML =
            'Orders usually dispatch in 24–48 hours and reach most Indian pincodes in 3–5 working days. ' +
            'We have not checked courier serviceability for <strong>' +
            pin +
            '</strong> yet — ' +
            '<a href="' +
            waHref +
            '" target="_blank" rel="noopener" style="color:#15803D; font-weight:800;">' +
            'ask us on WhatsApp</a> and we will confirm the date and whether COD is available there.';
    };

    // ═════════════════════════════════════════════════════════════
    // NEXT-LEVEL LUXURY FULLSCREEN LIGHTBOX (PHOTOS + VIDEOS)
    // ═════════════════════════════════════════════════════════════
    var lbOverlay = null;
    var lbSlider = null;
    var lbThumbs = null;
    var lbCounter = null;
    var lbCurrentIdx = 0;
    var lbMediaList = [];
    var lbZoomScale = 1;
    var lbEventsBound = false;

    function buildLightboxMedia() {
        lbMediaList = [];
        var p = window.currentProductData || currentProduct || {};

        // Collect photos from all possible sources (gallery, images, image) with canonical URL dedupe
        var seenLbKeys = {};
        var rawImgs = [].concat(p.gallery || [], p.images || [], p.image ? [p.image] : []);
        rawImgs.forEach(function (img) {
            var s = String(img || '').trim();
            var k = pdpNormMediaKey(s);
            if (
                s &&
                k &&
                s !== '/assets/images/no-image.svg' &&
                s.indexOf('no-image.svg') === -1 &&
                s.indexOf('data:') !== 0 &&
                !seenLbKeys[k]
            ) {
                seenLbKeys[k] = true;
                lbMediaList.push({ kind: 'image', src: s, title: p.name || 'Photo' });
            }
        });

        // DOM Fallback for photos if media array was empty
        if (lbMediaList.length === 0) {
            document.querySelectorAll('#pdpSliderTrack .pdp-slide img').forEach(function (img) {
                var s = img.getAttribute('src') || img.src;
                var k = pdpNormMediaKey(s);
                if (
                    s &&
                    k &&
                    s.indexOf('no-image.svg') === -1 &&
                    s.indexOf('data:') !== 0 &&
                    !seenLbKeys[k]
                ) {
                    seenLbKeys[k] = true;
                    lbMediaList.push({ kind: 'image', src: s, title: p.name || 'Photo' });
                }
            });
        }

        var posterImg = lbMediaList[0] ? lbMediaList[0].src : '';

        // Collect uploaded MP4 videos
        var rawVids = [].concat(p.videos || [], window.pdpVideosData || [], p.video ? [p.video] : []);
        rawVids.forEach(function (v) {
            var sv = typeof v === 'object' && v !== null && v.src ? String(v.src).trim() : String(v || '').trim();
            if (
                sv &&
                sv.indexOf('data:') !== 0 &&
                !lbMediaList.some(function (x) {
                    return x.src === sv;
                })
            ) {
                lbMediaList.push({ kind: 'video', src: sv, poster: posterImg, title: p.name || 'HD Video' });
            }
        });

        // Collect embeds
        var rawEmbs = [].concat(p.embeds || [], p.embed ? [p.embed] : []);
        rawEmbs.forEach(function (em) {
            var sem = typeof em === 'object' && em !== null && em.src ? String(em.src).trim() : String(em || '').trim();
            if (
                sem &&
                !lbMediaList.some(function (x) {
                    return x.src === sem;
                })
            ) {
                lbMediaList.push({ kind: 'embed', src: sem, title: p.name || 'Featured Video' });
            }
        });
    }

    window.openFullscreenImage = function (startIdx) {
        lbOverlay = document.getElementById('pdpLightboxOverlay');
        lbSlider = document.getElementById('pdpLbSlider');
        lbThumbs = document.getElementById('pdpLbThumbs');
        lbCounter = document.getElementById('pdpLbCounter');
        if (!lbOverlay || !lbSlider) return;

        buildLightboxMedia();
        if (lbMediaList.length === 0) return;

        // Build Slides
        lbSlider.innerHTML = lbMediaList
            .map(function (item, idx) {
                if (item.kind === 'video') {
                    return (
                        '<div class="pdp-lb-slide" data-idx="' +
                        idx +
                        '" data-kind="video">' +
                        '<div class="pdp-lb-video-wrap">' +
                        '<video data-src="' +
                        item.src +
                        '" controls playsinline webkit-playsinline preload="none" style="background:#0f0d0a;"></video>' +
                        '</div>' +
                        '</div>'
                    );
                } else if (item.kind === 'embed') {
                    return (
                        '<div class="pdp-lb-slide" data-idx="' +
                        idx +
                        '" data-kind="embed">' +
                        '<div class="pdp-lb-video-wrap">' +
                        '<iframe data-src="' +
                        item.src +
                        '" title="' +
                        item.title +
                        '" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>' +
                        '</div>' +
                        '</div>'
                    );
                } else {
                    return (
                        '<div class="pdp-lb-slide" data-idx="' +
                        idx +
                        '" data-kind="image">' +
                        '<img src="' +
                        item.src +
                        '" alt="' +
                        item.title +
                        '" draggable="false" ondblclick="toggleLightboxZoom(this)" />' +
                        '</div>'
                    );
                }
            })
            .join('');

        // Build Thumbs
        if (lbThumbs) {
            lbThumbs.innerHTML = lbMediaList
                .map(function (item, idx) {
                    var thumbSrc =
                        item.kind === 'image' ? item.src : item.poster || (lbMediaList[0] ? lbMediaList[0].src : '');
                    var isVid = item.kind !== 'image';
                    return (
                        '<div class="pdp-lb-thumb ' +
                        (idx === 0 ? 'active' : '') +
                        '" data-idx="' +
                        idx +
                        '" onclick="goToLightboxSlide(' +
                        idx +
                        ')">' +
                        '<img src="' +
                        thumbSrc +
                        '" alt="Thumb ' +
                        (idx + 1) +
                        '" />' +
                        (isVid
                            ? '<div class="pdp-lb-thumb-video-badge"><svg viewBox="0 0 24 24"><polygon points="6 3 20 12 6 21 6 3"/></svg></div>'
                            : '') +
                        '</div>'
                    );
                })
                .join('');
        }

        var targetIdx = typeof startIdx === 'number' ? startIdx : currentSlideIdx;
        if (targetIdx < 0 || targetIdx >= lbMediaList.length) targetIdx = 0;

        pauseGalleryAutoTimer();
        lbOverlay.classList.add('open');
        lbOverlay.setAttribute('aria-hidden', 'false');
        if (typeof window.syncPdpModalState === 'function') window.syncPdpModalState();

        window.goToLightboxSlide(targetIdx);
        bindLightboxEvents();
    };

    window.closeFullscreenImage = function () {
        if (!lbOverlay) lbOverlay = document.getElementById('pdpLightboxOverlay');
        if (lbOverlay) {
            lbOverlay.classList.remove('open');
            lbOverlay.setAttribute('aria-hidden', 'true');
            if (typeof window.syncPdpModalState === 'function') window.syncPdpModalState();

            // Pause & unload all videos/iframes so background downloads stop immediately
            if (lbSlider) {
                lbSlider.querySelectorAll('video').forEach(function (v) {
                    try { v.pause(); } catch (_e) {}
                    if (v.getAttribute('src')) {
                        v.removeAttribute('src');
                    }
                });
                lbSlider.querySelectorAll('iframe').forEach(function (f) {
                    if (f.getAttribute('src')) {
                        f.removeAttribute('src');
                    }
                });
            }
            window.resetLightboxZoom();
            restartGalleryAutoTimer();
        }
    };

    window.goToLightboxSlide = function (idx) {
        if (!lbSlider || lbMediaList.length === 0) return;
        lbCurrentIdx = ((idx % lbMediaList.length) + lbMediaList.length) % lbMediaList.length;

        lbSlider.style.transform = 'translateX(-' + lbCurrentIdx * 100 + '%)';

        if (lbCounter) {
            lbCounter.textContent = lbCurrentIdx + 1 + ' / ' + lbMediaList.length;
        }

        // Update active thumb
        if (lbThumbs) {
            lbThumbs.querySelectorAll('.pdp-lb-thumb').forEach(function (th, i) {
                var isActive = i === lbCurrentIdx;
                th.classList.toggle('active', isActive);
                if (isActive) {
                    var offset = th.offsetLeft - lbThumbs.clientWidth / 2 + th.clientWidth / 2;
                    lbThumbs.scrollTo({ left: Math.max(0, offset), behavior: 'smooth' });
                }
            });
        }

        // Manage lazy video/embed attach + play/pause
        lbSlider.querySelectorAll('.pdp-lb-slide').forEach(function (sl, i) {
            var vid = sl.querySelector('video');
            if (vid) {
                if (i === lbCurrentIdx) {
                    var ds = vid.getAttribute('data-src');
                    if (ds && !vid.getAttribute('src')) vid.setAttribute('src', ds);
                    vid.play().catch(function () {});
                } else {
                    try { vid.pause(); } catch (_e) {}
                }
            }
            var ifr = sl.querySelector('iframe');
            if (ifr) {
                if (i === lbCurrentIdx) {
                    var fds = ifr.getAttribute('data-src');
                    if (fds && !ifr.getAttribute('src')) ifr.setAttribute('src', fds);
                } else if (ifr.getAttribute('src')) {
                    ifr.removeAttribute('src');
                }
            }
        });

        window.resetLightboxZoom();
    };

    window.navigateLightbox = function (delta) {
        window.goToLightboxSlide(lbCurrentIdx + delta);
    };

    window.resetLightboxZoom = function () {
        lbZoomScale = 1;
        if (!lbSlider) return;
        var activeSlide = lbSlider.querySelector('.pdp-lb-slide[data-idx="' + lbCurrentIdx + '"]');
        if (activeSlide) {
            var img = activeSlide.querySelector('img');
            if (img) {
                img.style.transform = 'scale(1)';
                img.classList.remove('zoomed');
            }
        }
    };

    window.zoomLightbox = function (delta) {
        if (!lbSlider) return;
        var activeSlide = lbSlider.querySelector('.pdp-lb-slide[data-idx="' + lbCurrentIdx + '"]');
        if (!activeSlide) return;
        var img = activeSlide.querySelector('img');
        if (!img) return;

        lbZoomScale = Math.min(3, Math.max(1, lbZoomScale + delta));
        img.style.transform = 'scale(' + lbZoomScale + ')';
        img.classList.toggle('zoomed', lbZoomScale > 1);
    };

    window.toggleLightboxZoom = function (img) {
        if (!img) return;
        if (lbZoomScale > 1) {
            window.resetLightboxZoom();
        } else {
            window.zoomLightbox(1);
        }
    };

    function bindLightboxEvents() {
        if (lbEventsBound) return;
        lbEventsBound = true;

        // Keyboard navigation
        document.addEventListener('keydown', function (e) {
            if (!lbOverlay || !lbOverlay.classList.contains('open')) return;
            if (e.key === 'Escape') {
                window.closeFullscreenImage();
            } else if (e.key === 'ArrowRight') {
                window.navigateLightbox(1);
            } else if (e.key === 'ArrowLeft') {
                window.navigateLightbox(-1);
            }
        });

        // Tap empty backdrop outside media in lightbox to close
        if (lbOverlay) {
            lbOverlay.addEventListener('click', function (e) {
                if (
                    e.target === lbOverlay ||
                    e.target.id === 'pdpLbStage' ||
                    (e.target.classList && e.target.classList.contains('pdp-lb-slide'))
                ) {
                    window.closeFullscreenImage();
                }
            });
        }

        // Touch Swipe
        var vp = document.getElementById('pdpLbViewport');
        if (vp) {
            var touchStartX = 0,
                touchEndX = 0;
            vp.addEventListener(
                'touchstart',
                function (e) {
                    touchStartX = e.touches[0].clientX;
                },
                { passive: true }
            );
            vp.addEventListener(
                'touchend',
                function (e) {
                    touchEndX = e.changedTouches[0].clientX;
                    var diff = touchEndX - touchStartX;
                    if (diff < -50) {
                        window.navigateLightbox(1);
                    } else if (diff > 50) {
                        window.navigateLightbox(-1);
                    }
                },
                { passive: true }
            );
        }
    }

    function restoreUserSavedAddress() {
        var nameField = document.getElementById('pdpWaName');
        var phoneField = document.getElementById('pdpWaPhone');
        var addrField = document.getElementById('pdpWaAddress');
        var cityField = document.getElementById('pdpWaCity');
        var stateField = document.getElementById('pdpWaState');
        var pinField = document.getElementById('pdpWaPincode');

        var savedAddrRaw = localStorage.getItem('dtbrands_saved_address');
        var userRaw = localStorage.getItem('dtbrands_user');

        var savedAddr = null;
        var user = null;

        try {
            if (savedAddrRaw) savedAddr = JSON.parse(savedAddrRaw);
        } catch {
            // Ignore invalid JSON in localStorage
        }
        try {
            if (userRaw) user = JSON.parse(userRaw);
        } catch {
            // Ignore invalid JSON in localStorage
        }

        var nameVal = savedAddr && savedAddr.name ? savedAddr.name : user && user.name ? user.name : '';
        var phoneVal = savedAddr && savedAddr.phone ? savedAddr.phone : user && user.phone ? user.phone : '';
        var addrVal = savedAddr && savedAddr.address ? savedAddr.address : user && user.address ? user.address : '';
        var cityVal = savedAddr && savedAddr.city ? savedAddr.city : user && user.city ? user.city : '';
        var stateVal = savedAddr && savedAddr.state ? savedAddr.state : user && user.state ? user.state : '';
        var pinVal = savedAddr && savedAddr.pincode ? savedAddr.pincode : user && user.pincode ? user.pincode : '';

        if (nameField && nameVal) nameField.value = nameVal;
        if (phoneField && phoneVal) {
            var cleanP = phoneVal.replace(/[^0-9]/g, '');
            phoneField.value = cleanP ? cleanP.slice(-10) : '';
        }
        if (addrField && addrVal) addrField.value = addrVal;
        if (cityField && cityVal) cityField.value = cityVal;
        if (stateField && stateVal) stateField.value = stateVal;
        if (pinField && pinVal) pinField.value = pinVal;
    }

    // WhatsApp Quick Order Checkout Modal Engine
    window.togglePdpWaAddressSection = function () {
        var body = document.getElementById('pdpWaAddrBody');
        var wrap = document.getElementById('pdpWaAddrCollapseWrap');
        if (!body || !wrap) return;

        if (body.style.display === 'none' || body.style.display === '') {
            body.style.display = 'flex';
            wrap.classList.add('open');
            var addrInput = document.getElementById('pdpWaAddress');
            if (addrInput) addrInput.focus();
        } else {
            body.style.display = 'none';
            wrap.classList.remove('open');
        }
    };

    window.openPdpWhatsAppOrderModal = function () {
        var modal = document.getElementById('pdpWhatsAppOrderModal');
        if (!modal) return;

        var sel = pdpSelection();

        // Populate Modal Preview Fields. The colour and size rows are only in the
        // markup when the product has variants, so a missing element here means
        // "this product has no such attribute", not "hide the value".
        var colEl = document.getElementById('pdpWaModalColor');
        if (colEl) colEl.textContent = sel.color;
        var sizeEl = document.getElementById('pdpWaModalSize');
        if (sizeEl) sizeEl.textContent = sel.size;
        var qtyEl = document.getElementById('pdpWaModalQty');
        if (qtyEl) qtyEl.textContent = currentQty;
        var prEl = document.getElementById('pdpWaModalPrice');
        var unitPrice = Number(currentProduct.effective_price ?? currentProduct.price ?? 0) || 0;
        if (prEl)
            prEl.textContent =
                unitPrice > 0 ? '₹' + (unitPrice * currentQty).toLocaleString('en-IN') : 'Price on request';

        // Hide collapsible address section by default to keep form compact and clean
        var addrBody = document.getElementById('pdpWaAddrBody');
        var addrWrap = document.getElementById('pdpWaAddrCollapseWrap');
        if (addrBody) addrBody.style.display = 'none';
        if (addrWrap) addrWrap.classList.remove('open');

        // Auto-load and prefill saved user billing & delivery info
        restoreUserSavedAddress();

        modal.classList.add('open');
        if (typeof window.syncPdpModalState === 'function') window.syncPdpModalState();
    };

    window.selectPdpWaPayment = function (type) {
        var codCard = document.getElementById('pdpWaPayCodCard');
        var upiCard = document.getElementById('pdpWaPayUpiCard');
        var codRadio = document.getElementById('pdpWaRadioCod');
        var upiRadio = document.getElementById('pdpWaRadioUpi');

        if (type === 'cod') {
            if (codCard) codCard.classList.add('selected');
            if (upiCard) upiCard.classList.remove('selected');
            if (codRadio) codRadio.checked = true;
        } else {
            if (upiCard) upiCard.classList.add('selected');
            if (codCard) codCard.classList.remove('selected');
            if (upiRadio) upiRadio.checked = true;
        }
    };

    window.closePdpWhatsAppOrderModal = function () {
        var modal = document.getElementById('pdpWhatsAppOrderModal');
        if (modal) modal.classList.remove('open');
        if (typeof window.syncPdpModalState === 'function') window.syncPdpModalState();
    };

    window.submitPdpWhatsAppOrder = function (e) {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }

        var nameInput = document.getElementById('pdpWaName');
        var phoneInput = document.getElementById('pdpWaPhone');
        var addressInput = document.getElementById('pdpWaAddress');
        var cityInput = document.getElementById('pdpWaCity');
        var stateInput = document.getElementById('pdpWaState');
        var pinInput = document.getElementById('pdpWaPincode');

        var name = nameInput ? nameInput.value.trim() : '';
        var rawPhone = phoneInput ? phoneInput.value.trim() : '';
        var address = addressInput ? addressInput.value.trim() : '';
        var city = cityInput ? cityInput.value.trim() : '';
        var state = stateInput ? stateInput.value.trim() : '';
        var pincode = pinInput ? pinInput.value.trim() : '';
        var payMethodEl = document.querySelector('input[name="pdpWaPayment"]:checked');
        var paymentMethod = payMethodEl ? payMethodEl.value : 'Cash on Delivery (COD)';

        if (!name) {
            window.showToast('Please enter Customer Full Name.');
            if (nameInput) nameInput.focus();
            return;
        }

        // Clean phone number (handles +91, spaces, 0 prefix, dashes)
        var cleanPhone = rawPhone.replace(/[^0-9]/g, '');
        if (cleanPhone.length > 10 && cleanPhone.startsWith('91')) {
            cleanPhone = cleanPhone.substring(2);
        }
        if (cleanPhone.length > 10 && cleanPhone.startsWith('0')) {
            cleanPhone = cleanPhone.substring(1);
        }

        if (cleanPhone.length < 10) {
            window.showToast('Please enter a valid 10-digit WhatsApp mobile number.');
            if (phoneInput) phoneInput.focus();
            return;
        }

        // Save address locally if entered
        if (address || city) {
            try {
                localStorage.setItem(
                    'dtbrands_saved_address',
                    JSON.stringify({
                        name: name,
                        phone: cleanPhone,
                        address: address,
                        city: city,
                        state: state,
                        pincode: pincode,
                    })
                );
            } catch {
                // Storage quota exceeded or disabled
            }
        }

        var sel = pdpSelection();

        var unitPrice = Number(currentProduct.effective_price ?? currentProduct.price ?? 0) || 0;
        var totalPrice = (unitPrice * currentQty).toLocaleString('en-IN');
        var productUrl = window.location.href;
        var fullLoc = city ? city + (state ? ', ' + state : '') + (pincode ? ' - ' + pincode : '') : '';

        // Build WhatsApp Message. The SKU line used to fall back to the literal
        // 'KLN-ETH-01', and Color / Size printed 'Standard' / 'Free Size' for
        // products with no such variant -- the shop then had to guess what the
        // customer had actually ordered.
        var waMessage =
            "🛍️ *NEW INSTANT ORDER — DT BRAND'S LUXURY ETHNIC*\n" +
            '━━━━━━━━━━━━━━━━━━━━\n' +
            '👗 *Product:* ' +
            (currentProduct.name || 'Product') +
            '\n';
        if (currentProduct.sku) {
            waMessage += '🏷️ *SKU:* ' + currentProduct.sku + '\n';
        }
        if (sel.color) {
            waMessage += '🎨 *Color:* ' + sel.color + '\n';
        }
        if (sel.size) {
            waMessage += '📏 *Size:* ' + sel.size + '\n';
        }
        waMessage +=
            '🔢 *Quantity:* ' +
            currentQty +
            '\n' +
            (unitPrice > 0 ? '💰 *Total Amount:* ₹' + totalPrice + '\n' : '💰 *Total Amount:* to be confirmed\n') +
            '━━━━━━━━━━━━━━━━━━━━\n' +
            '👤 *Customer:* ' +
            name +
            '\n' +
            '📱 *WhatsApp Phone:* +91 ' +
            cleanPhone +
            '\n';

        if (address) {
            waMessage += '🏠 *Full Address:* ' + address + '\n';
        }
        if (fullLoc) {
            waMessage += '🏙️ *Location:* ' + fullLoc + '\n';
        }
        if (!address && !fullLoc) {
            waMessage += '📍 *Delivery Address:* Will share directly on WhatsApp chat\n';
        }

        waMessage +=
            '💳 *Payment Preference:* ' +
            paymentMethod +
            '\n' +
            '━━━━━━━━━━━━━━━━━━━━\n' +
            '🔗 *Item Link:* ' +
            productUrl +
            '\n\n' +
            'Please confirm my order and share estimated dispatch details. Thank you! 🙏✨';

        var waNumber = window.pdpWhatsAppNumber || '917046363528';
        var waUrl =
            'https://api.whatsapp.com/send?phone=' +
            encodeURIComponent(waNumber) +
            '&text=' +
            encodeURIComponent(waMessage);

        window.closePdpWhatsAppOrderModal();
        window.showToast('Opening WhatsApp to confirm your order...');

        setTimeout(function () {
            window.open(waUrl, '_blank', 'noopener,noreferrer');
        }, 250);
    };

    // Size Guide Modal with Dynamic Highlight & Unit Switcher
    window.switchSizeUnits = function (unit) {
        var isCm = unit === 'cm';
        var tabIn = document.getElementById('unitTabIn');
        var tabCm = document.getElementById('unitTabCm');
        if (tabIn) tabIn.classList.toggle('active', !isCm);
        if (tabCm) tabCm.classList.toggle('active', isCm);

        document.querySelectorAll('#pdpSizeTable tbody tr td[data-in]').forEach(function (cell) {
            cell.textContent = isCm ? cell.getAttribute('data-cm') : cell.getAttribute('data-in');
        });
    };

    window.openSizeGuideModal = function () {
        var modal = document.getElementById('pdpSizeChartModal') || document.getElementById('pdpSizeGuideModal');
        if (modal) {
            // Highlight current chosen size row
            var curSel = typeof window.pdpSelection === 'function' ? window.pdpSelection() : { size: '' };
            var activeSize = String(curSel.size || '')
                .toLowerCase()
                .trim();
            document.querySelectorAll('#pdpSizeTable tbody tr').forEach(function (row) {
                var rowSize = String(row.getAttribute('data-size') || '')
                    .toLowerCase()
                    .trim();
                var isMatch =
                    activeSize &&
                    (rowSize === activeSize || activeSize.indexOf(rowSize) === 0 || rowSize.indexOf(activeSize) === 0);
                row.classList.toggle('highlight-selected', !!isMatch);
            });

            modal.classList.add('open');
            if (typeof window.syncPdpModalState === 'function') window.syncPdpModalState();
        }
    };
    window.closeSizeGuideModal = function () {
        var modal = document.getElementById('pdpSizeChartModal') || document.getElementById('pdpSizeGuideModal');
        if (modal) {
            modal.classList.remove('open');
            if (typeof window.syncPdpModalState === 'function') window.syncPdpModalState();
        }
    };

    // Write Review Modal (Wave 60: auto-fill & hide name for logged-in user, city field, real photo/video upload, live D1 list)
    var currentSelectedRating = 5;
    var pendingReviewMedia = []; // [{ url, key, mediaType }]
    var isUploadingRevMedia = false;
    var REVIEW_MOODS = ['', 'Poor', 'Fair', 'Good', 'Very Good', 'Loved It!'];

    function escRevHtml(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getLoggedInReviewUser() {
        var u = window.DT_CURRENT_USER || window.DT_LOGGED_USER || window.DT_CUSTOMER_PROFILE || null;
        if (!u || typeof u !== 'object') return null;
        if (!u.id && !u.name && !u.full_name && !u.email) return null;
        var city = String(u.city || '').trim();
        if (!city && Array.isArray(window.DT_SAVED_ADDRESSES) && window.DT_SAVED_ADDRESSES.length) {
            var defAddr =
                window.DT_SAVED_ADDRESSES.find(function (a) {
                    return a && (Number(a.is_default) === 1 || a.is_default === true);
                }) || window.DT_SAVED_ADDRESSES[0];
            city = String((defAddr && defAddr.city) || '').trim();
        }
        return {
            id: Number(u.id || 0),
            name: String(u.name || u.full_name || 'Customer').trim(),
            city: city,
        };
    }

    function syncReviewIdentityUI() {
        var user = getLoggedInReviewUser();
        var nameWrap = document.getElementById('revNameWrap');
        var nameEl = document.getElementById('revName');
        var cityEl = document.getElementById('revCity');
        var idFields = document.getElementById('revIdentityFields');
        var idBanner = document.getElementById('revIdentityBanner');
        var idText = document.getElementById('revIdentityText');

        if (user) {
            if (nameWrap) nameWrap.style.display = 'none';
            if (nameEl) {
                nameEl.value = user.name;
                nameEl.required = false;
            }
            if (cityEl) {
                if (!cityEl.value && user.city) cityEl.value = user.city;
                cityEl.required = !cityEl.value;
            }
            if (idFields) idFields.classList.add('single-col');
            if (idBanner) idBanner.style.display = 'flex';
            if (idText) {
                var cTxt = (cityEl && cityEl.value.trim()) || user.city;
                idText.textContent = 'Posting as ' + user.name + (cTxt ? ' • ' + cTxt : '');
            }
        } else {
            if (nameWrap) nameWrap.style.display = '';
            if (nameEl) nameEl.required = true;
            if (cityEl) cityEl.required = true;
            if (idFields) idFields.classList.remove('single-col');
            if (idBanner) idBanner.style.display = 'none';
        }
    }

    function renderReviewMediaPreviews() {
        var grid = document.getElementById('revMediaPreviewGrid');
        if (!grid) return;
        if (!pendingReviewMedia.length) {
            grid.innerHTML = '';
            grid.style.display = 'none';
            return;
        }
        grid.style.display = 'grid';
        grid.innerHTML = pendingReviewMedia
            .map(function (m, idx) {
                var body =
                    m.mediaType === 'video'
                        ? '<video src="' +
                          escRevHtml(m.url) +
                          '" muted playsinline preload="metadata"></video><span class="pdp-rev-thumb-badge">VIDEO</span>'
                        : '<img src="' + escRevHtml(m.url) + '" alt="Review media ' + (idx + 1) + '" />';
                return (
                    '<div class="pdp-rev-thumb">' +
                    body +
                    '<button type="button" class="pdp-rev-thumb-rm" onclick="removeReviewMedia(' +
                    idx +
                    ')" aria-label="Remove">&times;</button></div>'
                );
            })
            .join('');
    }

    window.removeReviewMedia = function (idx) {
        pendingReviewMedia.splice(idx, 1);
        renderReviewMediaPreviews();
    };

    window.handleReviewMediaSelect = function (input) {
        var files = Array.prototype.slice.call((input && input.files) || []);
        if (input) input.value = '';
        if (!files.length) return;
        var statusEl = document.getElementById('revMediaUploadStatus');
        var revCsrf =
            (document.querySelector('meta[name="csrf-token"]') &&
                document.querySelector('meta[name="csrf-token"]').getAttribute('content')) ||
            window.DT_CSRF_TOKEN ||
            '';

        var photosCount = pendingReviewMedia.filter(function (m) {
            return m.mediaType === 'image';
        }).length;
        var videosCount = pendingReviewMedia.filter(function (m) {
            return m.mediaType === 'video';
        }).length;

        var queue = files.filter(function (f) {
            var isVid = /^video\//i.test(f.type || '') || /\.(mp4|webm|mov)$/i.test(f.name || '');
            if (isVid) {
                if (videosCount >= 2) {
                    window.showToast('Max 2 videos allowed');
                    return false;
                }
                if (f.size > 25 * 1024 * 1024) {
                    window.showToast('Video must be under 25 MB');
                    return false;
                }
                videosCount++;
                return true;
            }
            if (photosCount >= 5) {
                window.showToast('Max 5 photos allowed');
                return false;
            }
            if (f.size > 5 * 1024 * 1024) {
                window.showToast('Photo must be under 5 MB');
                return false;
            }
            photosCount++;
            return true;
        });
        if (!queue.length) return;

        isUploadingRevMedia = true;
        if (statusEl) {
            statusEl.style.display = 'block';
            statusEl.style.color = '#8a681f';
            statusEl.textContent = 'Uploading 0/' + queue.length + '...';
        }
        var done = 0;
        var chain = Promise.resolve();
        queue.forEach(function (file) {
            chain = chain.then(function () {
                var fd = new FormData();
                fd.append('action', 'upload_media');
                fd.append('file', file);
                return fetch('/api/reviews.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: revCsrf ? { 'X-CSRF-Token': revCsrf } : {},
                    body: fd,
                })
                    .then(function (r) {
                        return r.json().catch(function () {
                            return {};
                        });
                    })
                    .then(function (res) {
                        if (res && res.success && res.url) {
                            pendingReviewMedia.push({
                                url: res.url,
                                key: res.key || '',
                                mediaType: res.media_type === 'video' ? 'video' : 'image',
                            });
                            renderReviewMediaPreviews();
                        } else {
                            window.showToast((res && res.message) || 'Upload failed');
                        }
                    })
                    .catch(function () {
                        window.showToast('Upload failed — try again');
                    })
                    .finally(function () {
                        done++;
                        if (statusEl) statusEl.textContent = 'Uploaded ' + done + '/' + queue.length;
                    });
            });
        });
        chain.finally(function () {
            isUploadingRevMedia = false;
            if (statusEl) {
                setTimeout(function () {
                    statusEl.style.display = 'none';
                }, 1200);
            }
        });
    };

    var selectedRevTopics = [];
    var revAssistLang = 'hinglish';
    var POS_REV_TOPICS = ['Soft Fabric', 'True Colour', 'Rich Zari', 'Fast Delivery', 'Value for Money', 'Wedding Ready'];
    var NEG_REV_TOPICS = ['Quality Issue', 'Colour Mismatch', 'Size / Fit', 'Late Delivery', 'Packaging'];

    function renderRevAiTopics() {
        var wrap = document.getElementById('dtRevAiTopicWrap');
        if (!wrap) return;
        var pool = (currentSelectedRating || 5) >= 4 ? POS_REV_TOPICS : NEG_REV_TOPICS;
        selectedRevTopics = selectedRevTopics.filter(function (t) { return pool.indexOf(t) !== -1; });
        wrap.innerHTML = pool.map(function (label) {
            var active = selectedRevTopics.indexOf(label) !== -1;
            return '<button type="button" data-rev-topic="' + escRevHtml(label) + '" style="padding:3px 9px;border-radius:999px;font-size:10.5px;font-weight:700;cursor:pointer;border:1px solid ' +
                (active ? '#8a681f' : 'rgba(138,104,31,0.32)') + ';background:' +
                (active ? '#8a681f' : '#fff') + ';color:' + (active ? '#fff' : '#5a4210') + ';">' +
                (active ? '✓ ' : '+ ') + escRevHtml(label) + '</button>';
        }).join('');
    }

    function ensureRevAiAssistant() {
        var titleEl = document.getElementById('revTitle');
        if (!titleEl || document.getElementById('dtRevAiAssistBox')) return;
        var target = titleEl.parentElement;
        if (!target || !target.parentElement) return;
        var box = document.createElement('div');
        box.id = 'dtRevAiAssistBox';
        box.style.cssText = 'margin:8px 0 10px;padding:9px 10px;border-radius:10px;background:linear-gradient(135deg,#fffaf0 0%,#f7eed9 100%);border:1px solid rgba(212,175,55,0.45);';
        box.innerHTML =
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-bottom:6px;">' +
            '<span style="font-size:10.5px;font-weight:800;letter-spacing:.03em;color:#8a681f;">✦ AI REVIEW HELPER</span>' +
            '<div style="display:flex;align-items:center;gap:5px;">' +
            '<div style="display:inline-flex;border:1px solid rgba(138,104,31,0.4);border-radius:999px;overflow:hidden;background:#fff;">' +
            '<button type="button" id="dtRevLangHi" style="border:0;padding:2px 7px;font-size:10px;font-weight:700;cursor:pointer;background:#8a681f;color:#fff;">Hinglish</button>' +
            '<button type="button" id="dtRevLangEn" style="border:0;padding:2px 7px;font-size:10px;font-weight:700;cursor:pointer;background:transparent;color:#5a4210;">EN</button>' +
            '</div>' +
            '<button type="button" id="dtRevAiSuggestBtn" style="border:0;padding:4px 10px;border-radius:999px;background:linear-gradient(135deg,#b8860b,#d4af37);color:#181512;font-size:10.5px;font-weight:800;cursor:pointer;">✦ AI Suggest</button>' +
            '</div></div>' +
            '<div id="dtRevAiTopicWrap" style="display:flex;flex-wrap:wrap;gap:5px;"></div>' +
            '<div style="font-size:9.8px;color:#64748b;margin-top:5px;">Pick what you noticed &amp; tap AI Suggest — edit freely before submitting.</div>';
        target.parentElement.insertBefore(box, target);
        renderRevAiTopics();

        box.addEventListener('click', function (ev) {
            var tb = ev.target && ev.target.closest ? ev.target.closest('[data-rev-topic]') : null;
            if (tb) {
                var val = tb.getAttribute('data-rev-topic');
                var idx = selectedRevTopics.indexOf(val);
                if (idx === -1 && selectedRevTopics.length < 4) selectedRevTopics.push(val);
                else if (idx !== -1) selectedRevTopics.splice(idx, 1);
                renderRevAiTopics();
                return;
            }
            var lHi = ev.target && ev.target.closest ? ev.target.closest('#dtRevLangHi') : null;
            var lEn = ev.target && ev.target.closest ? ev.target.closest('#dtRevLangEn') : null;
            if (lHi || lEn) {
                revAssistLang = lEn ? 'en' : 'hinglish';
                var hiEl = document.getElementById('dtRevLangHi');
                var enEl = document.getElementById('dtRevLangEn');
                if (hiEl) { hiEl.style.background = revAssistLang === 'hinglish' ? '#8a681f' : 'transparent'; hiEl.style.color = revAssistLang === 'hinglish' ? '#fff' : '#5a4210'; }
                if (enEl) { enEl.style.background = revAssistLang === 'en' ? '#8a681f' : 'transparent'; enEl.style.color = revAssistLang === 'en' ? '#fff' : '#5a4210'; }
                return;
            }
            var sugBtn = ev.target && ev.target.closest ? ev.target.closest('#dtRevAiSuggestBtn') : null;
            if (sugBtn) {
                sugBtn.disabled = true;
                var origTxt = sugBtn.textContent;
                sugBtn.textContent = 'Writing…';
                var pid = Number((currentProduct && currentProduct.id) || (window.currentProductData && window.currentProductData.id) || 0);
                var pTitle = String((currentProduct && (currentProduct.title || currentProduct.name)) || '');
                var pFab = String((currentProduct && currentProduct.fabric) || '');
                fetch('/api/reviews.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'ai_review_helper',
                        product_id: pid,
                        product_title: pTitle,
                        fabric: pFab,
                        rating: currentSelectedRating || 5,
                        topics: selectedRevTopics,
                        language: revAssistLang,
                    }),
                })
                    .then(function (r) { return r.json().catch(function () { return null; }); })
                    .then(function (d) {
                        if (!d || !d.success || !d.body) {
                            if (typeof window.showToast === 'function') window.showToast((d && d.message) || 'Could not generate suggestion.');
                            return;
                        }
                        var tEl = document.getElementById('revTitle');
                        var bEl = document.getElementById('revText');
                        if (tEl && d.headline) tEl.value = d.headline;
                        if (bEl) { bEl.value = d.body; bEl.focus(); }
                        if (typeof window.showToast === 'function') window.showToast('AI draft ready — edit & submit your review!');
                    })
                    .catch(function () {
                        if (typeof window.showToast === 'function') window.showToast('Network error — please try again.');
                    })
                    .finally(function () {
                        sugBtn.disabled = false;
                        sugBtn.textContent = origTxt;
                    });
            }
        });
    }

    window.openWriteReviewModal = function () {
        var modal = document.getElementById('pdpWriteReviewModal');
        if (modal) {
            syncReviewIdentityUI();
            window.setReviewRating(currentSelectedRating || 5);
            ensureRevAiAssistant();
            renderRevAiTopics();
            modal.classList.add('open');
            if (typeof window.syncPdpModalState === 'function') window.syncPdpModalState();
        }
    };
    window.closeWriteReviewModal = function () {
        var modal = document.getElementById('pdpWriteReviewModal');
        if (modal) {
            modal.classList.remove('open');
            if (typeof window.syncPdpModalState === 'function') window.syncPdpModalState();
        }
    };

    // Close modals on overlay backdrop click
    document.addEventListener('click', function (e) {
        if (e.target && e.target.classList && e.target.classList.contains('pdp-modal-overlay')) {
            e.target.classList.remove('open');
            if (typeof window.syncPdpModalState === 'function') window.syncPdpModalState();
        }
    });

    // Trigger pincode check on Enter key
    var pincodeInputEl = document.getElementById('pdpPincodeInput');
    if (pincodeInputEl) {
        pincodeInputEl.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                if (typeof window.checkPincodeDelivery === 'function') window.checkPincodeDelivery();
            }
        });
    }
    window.setReviewRating = function (val) {
        currentSelectedRating = Math.min(5, Math.max(1, Number(val) || 5));
        var stars = document.querySelectorAll('#pdpStarRatingSelector span');
        stars.forEach(function (s, idx) {
            s.style.opacity = idx < currentSelectedRating ? '1' : '0.28';
        });
        var mood = document.getElementById('pdpStarMoodLabel');
        if (mood) mood.textContent = REVIEW_MOODS[currentSelectedRating] || 'Loved It!';
        renderRevAiTopics();
    };

    window.loadPdpLiveReviews = function () {
        var listEl = document.getElementById('pdpLiveReviewsList');
        var productId = Number((currentProduct && currentProduct.id) || 0);
        if (!listEl || !productId) return;
        fetch('/api/reviews.php?product_id=' + encodeURIComponent(productId), { cache: 'no-store' })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .then(function (data) {
                if (!data || !data.success || !Array.isArray(data.reviews)) return;
                var revs = data.reviews;
                var ratingEl = document.querySelector('.pdp-rating-text, #pdpRatingText');
                if (ratingEl && data.stats) {
                    if (revs.length > 0) {
                        ratingEl.textContent =
                            Number(data.stats.avg_rating || 5).toFixed(1) +
                            ' (' +
                            revs.length +
                            (revs.length === 1 ? ' review)' : ' reviews)');
                    }
                }
                if (!revs.length) {
                    listEl.innerHTML = '';
                    listEl.style.display = 'none';
                    var oldDots = document.getElementById('pdpLiveRevDots');
                    if (oldDots) oldDots.style.display = 'none';
                    var oldAvg = document.getElementById('pdpRevHeroAvg');
                    if (oldAvg) oldAvg.style.display = 'none';
                    var oldAiSum = document.getElementById('pdpAiReviewSummary');
                    if (oldAiSum) oldAiSum.style.display = 'none';
                    return;
                }
                // Wave 234: Compact AI summary card built strictly from REAL approved reviews (zero fake data)
                var aiSum = data.ai_summary || null;
                var aiSumEl = document.getElementById('pdpAiReviewSummary');
                if (aiSum && Number(aiSum.total || 0) >= 1 && listEl.parentNode) {
                    if (!aiSumEl) {
                        aiSumEl = document.createElement('div');
                        aiSumEl.id = 'pdpAiReviewSummary';
                        aiSumEl.style.cssText = 'margin:0 0 10px;padding:10px 12px;border-radius:10px;background:linear-gradient(135deg,#fffaf0 0%,#f7eed9 100%);border:1px solid rgba(212,175,55,0.45);font-size:12px;color:#2b2316;';
                        listEl.parentNode.insertBefore(aiSumEl, listEl);
                    }
                    var tagsHtml = Array.isArray(aiSum.highlights) && aiSum.highlights.length
                        ? '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;">' +
                          aiSum.highlights.map(function (h) {
                              return '<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;background:#fff;border:1px solid rgba(138,104,31,0.35);font-size:10.5px;font-weight:700;color:#5a4210;">✓ ' +
                                  escRevHtml(h.label) + ' (' + Number(h.count || 0) + ')</span>';
                          }).join('') + '</div>'
                        : '';
                    aiSumEl.style.display = 'block';
                    aiSumEl.innerHTML =
                        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:3px;">' +
                        '<strong style="font-size:11px;letter-spacing:.03em;color:#8a681f;">✦ BUYER REVIEW SUMMARY</strong>' +
                        '<span style="font-size:10.5px;color:#64748b;">' + Number(aiSum.verified_count || 0) + ' verified • ' + Number(aiSum.media_count || 0) + ' with photos/videos</span></div>' +
                        '<div style="line-height:1.4;color:#1f2937;">' + escRevHtml(aiSum.summary_line || '') + '</div>' +
                        tagsHtml;
                } else if (aiSumEl) {
                    aiSumEl.style.display = 'none';
                }
                // Update compact inline summary pill inside the reviews header row
                var revHero = document.querySelector('#pdpReviewsSection .pdp-reviews-empty-hero');
                if (revHero && data.stats) {
                    revHero.classList.add('has-live-reviews');
                    var avgNum = Number(data.stats.avg_rating || 5).toFixed(1);
                    var avgEl = document.getElementById('pdpRevHeroAvg');
                    if (!avgEl) {
                        avgEl = document.createElement('span');
                        avgEl.id = 'pdpRevHeroAvg';
                        avgEl.className = 'pdp-rev-hero-avg';
                        var starsWrap = revHero.querySelector('.pdp-rev-5stars-wrap');
                        if (starsWrap && starsWrap.parentNode) {
                            starsWrap.parentNode.insertBefore(avgEl, starsWrap.nextSibling);
                        } else {
                            revHero.insertBefore(avgEl, revHero.firstChild);
                        }
                    }
                    avgEl.style.display = 'inline-flex';
                    avgEl.textContent = avgNum + ' • ' + revs.length + (revs.length === 1 ? ' Review' : ' Reviews');
                }
                listEl.style.display = 'flex';
                listEl.innerHTML = revs
                    .map(function (r) {
                        var nm = String(r.customer_name || 'Buyer').trim();
                        var ini = nm.slice(0, 2).toUpperCase();
                        var rt = Math.min(5, Math.max(1, Number(r.rating || 5)));
                        var starsTxt = '★★★★★'.slice(0, rt);
                        var city = String(r.city || '').trim();
                        var bodyTxt = String(r.review_text || '').trim();
                        var isLong = bodyTxt.length > 96;
                        var photos = Array.isArray(r.photos) ? r.photos : [];
                        var videos = Array.isArray(r.videos) ? r.videos : [];
                        var mediaHtml = '';
                        if (photos.length || videos.length) {
                            mediaHtml =
                                '<div class="pdp-live-rev-media">' +
                                photos
                                    .filter(function (u) {
                                        return /^(?:\/(?!\/)|https?:\/\/)/i.test(String(u || '').trim());
                                    })
                                    .map(function (u) {
                                        return (
                                            '<a href="' +
                                            escRevHtml(u) +
                                            '" target="_blank" rel="noopener noreferrer"><img src="' +
                                            escRevHtml(u) +
                                            '" alt="Customer photo" loading="lazy" /></a>'
                                        );
                                    })
                                    .join('') +
                                videos
                                    .map(function (u) {
                                        return (
                                            '<video src="' +
                                            escRevHtml(u) +
                                            '" controls playsinline preload="metadata"></video>'
                                        );
                                    })
                                    .join('') +
                                '</div>';
                        }
                        var replyHtml = r.store_reply
                            ? '<div class="pdp-live-rev-reply"><strong>DT Brand\'s:</strong> ' +
                              escRevHtml(r.store_reply) +
                              '</div>'
                            : '';
                        return (
                            '<article class="pdp-live-rev-card">' +
                            '<div class="pdp-live-rev-top">' +
                            '<div class="pdp-live-rev-user">' +
                            '<div class="pdp-live-rev-avatar">' +
                            escRevHtml(ini) +
                            '</div>' +
                            '<div class="pdp-live-rev-who">' +
                            '<strong class="pdp-live-rev-name">' +
                            escRevHtml(nm) +
                            '</strong>' +
                            '<div class="pdp-live-rev-meta">' +
                            (city && city !== 'India'
                                ? '<span class="pdp-live-rev-city">' + escRevHtml(city) + '</span>'
                                : '') +
                            (Number(r.verified_buyer) === 1
                                ? '<span class="pdp-live-rev-ver">✓ Verified</span>'
                                : '') +
                            '</div></div></div>' +
                            '<span class="pdp-live-rev-rate-pill" aria-label="' +
                            rt +
                            ' out of 5"><span class="st">' +
                            starsTxt +
                            '</span></span></div>' +
                            '<div class="pdp-live-rev-content">' +
                            (r.review_title
                                ? '<div class="pdp-live-rev-title">' + escRevHtml(r.review_title) + '</div>'
                                : '') +
                            '<p class="pdp-live-rev-body' +
                            (isLong ? ' is-clamped' : '') +
                            '">' +
                            escRevHtml(bodyTxt) +
                            '</p>' +
                            (isLong
                                ? '<button type="button" class="pdp-live-rev-more" onclick="var p=this.previousElementSibling;if(!p)return;var c=p.classList.toggle(\'is-clamped\');this.textContent=c?\'Read more\':\'Show less\';">Read more</button>'
                                : '') +
                            '</div>' +
                            mediaHtml +
                            replyHtml +
                            '</article>'
                        );
                    })
                    .join('');
                // Build sleek dot indicator bar beneath the 1-line swipe slider
                var dotsWrap = document.getElementById('pdpLiveRevDots');
                if (revs.length > 1) {
                    if (!dotsWrap) {
                        dotsWrap = document.createElement('div');
                        dotsWrap.id = 'pdpLiveRevDots';
                        dotsWrap.className = 'pdp-live-rev-dots';
                        listEl.parentNode.insertBefore(dotsWrap, listEl.nextSibling);
                    }
                    dotsWrap.style.display = 'flex';
                    dotsWrap.innerHTML = revs
                        .map(function (_r, i) {
                            return (
                                '<button type="button" class="pdp-live-rev-dot' +
                                (i === 0 ? ' active' : '') +
                                '" aria-label="Review ' +
                                (i + 1) +
                                '" data-idx="' +
                                i +
                                '"></button>'
                            );
                        })
                        .join('');
                    var syncRevDots = function () {
                        var cards = listEl.querySelectorAll('.pdp-live-rev-card');
                        if (!cards.length) return;
                        var sl = listEl.scrollLeft;
                        var best = 0;
                        var bestDist = Infinity;
                        cards.forEach(function (c, idx) {
                            var d = Math.abs(c.offsetLeft - listEl.offsetLeft - sl);
                            if (d < bestDist) {
                                bestDist = d;
                                best = idx;
                            }
                        });
                        dotsWrap.querySelectorAll('.pdp-live-rev-dot').forEach(function (dt, idx) {
                            dt.classList.toggle('active', idx === best);
                        });
                    };
                    dotsWrap.querySelectorAll('.pdp-live-rev-dot').forEach(function (dt) {
                        dt.addEventListener('click', function () {
                            var idx = Number(dt.getAttribute('data-idx') || 0);
                            var target = listEl.querySelectorAll('.pdp-live-rev-card')[idx];
                            if (target) {
                                listEl.scrollTo({
                                    left: Math.max(0, target.offsetLeft - listEl.offsetLeft),
                                    behavior: 'smooth',
                                });
                            }
                        });
                    });
                    if (!listEl._dtDotsBound) {
                        listEl._dtDotsBound = true;
                        var revDotTimer = null;
                        listEl.addEventListener(
                            'scroll',
                            function () {
                                clearTimeout(revDotTimer);
                                revDotTimer = setTimeout(syncRevDots, 60);
                            },
                            { passive: true }
                        );
                    }
                    syncRevDots();
                } else if (dotsWrap) {
                    dotsWrap.style.display = 'none';
                }
            })
            .catch(function () {});
    };

    window.showReviewSuccessPop = function (status) {
        var existing = document.getElementById('dtRevSuccessPop');
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        var isLive = String(status || 'approved').toLowerCase() === 'approved';
        var wrap = document.createElement('div');
        wrap.id = 'dtRevSuccessPop';
        wrap.className = 'dt-rev-ok-overlay';
        wrap.setAttribute('role', 'status');
        wrap.setAttribute('aria-live', 'polite');
        wrap.innerHTML =
            '<div class="dt-rev-ok-card">' +
            '<div class="dt-rev-ok-sparkles" aria-hidden="true">' +
            '<span class="sp s1"></span><span class="sp s2"></span><span class="sp s3"></span>' +
            '<span class="sp s4"></span><span class="sp s5"></span><span class="sp s6"></span>' +
            '</div>' +
            '<div class="dt-rev-ok-badge">' +
            '<svg class="dt-rev-ok-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">' +
            '<circle class="dt-rev-ok-ring-bg" cx="32" cy="32" r="27" />' +
            '<circle class="dt-rev-ok-ring" cx="32" cy="32" r="27" />' +
            '<path class="dt-rev-ok-check" d="M20 33.5L28.5 42L45 23.5" />' +
            '</svg>' +
            '</div>' +
            '<div class="dt-rev-ok-title">Thanks for Sharing!</div>' +
            '<div class="dt-rev-ok-sub">' +
            (isLive ? 'Your review is now live' : 'Submitted for approval') +
            '</div>' +
            '<div class="dt-rev-ok-bar"><span></span></div>' +
            '</div>';
        document.body.appendChild(wrap);
        // Force reflow so entry animation triggers cleanly every time
        void wrap.offsetWidth;
        wrap.classList.add('is-open');
        // Show for EXACTLY 1 second, then fade out gracefully
        setTimeout(function () {
            wrap.classList.remove('is-open');
            wrap.classList.add('is-leaving');
            setTimeout(function () {
                if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
            }, 220);
        }, 1000);
    };

    window.submitCustomerReview = function (e) {
        e.preventDefault();
        if (isUploadingRevMedia) {
            window.showToast('Please wait for photo/video upload to finish');
            return;
        }
        var user = getLoggedInReviewUser();
        var nameEl = document.getElementById('revName');
        var cityEl = document.getElementById('revCity');
        var titleEl = document.getElementById('revTitle');
        var textEl = document.getElementById('revText');
        var name = user ? user.name : nameEl ? nameEl.value.trim() : '';
        var city = cityEl ? cityEl.value.trim() : (user && user.city) || '';
        var title = titleEl ? titleEl.value.trim() : '';
        var text = textEl ? textEl.value.trim() : '';

        if (!name || !text) {
            window.showToast('Please fill name and review');
            return;
        }
        if (!city && !user) {
            window.showToast('Please enter your city');
            if (cityEl) cityEl.focus();
            return;
        }

        var productId = Number((currentProduct && currentProduct.id) || (window.currentProductData && window.currentProductData.id) || 0);
        if (!productId) {
            try {
                productId = Number(new URLSearchParams(window.location.search).get('id') || 0);
            } catch (_e) {}
        }
        if (!productId) {
            window.showToast('Could not identify product');
            return;
        }

        var btn = document.getElementById('revSubmitBtn');
        var btnOrigHtml = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            var btnLabel = btn.querySelector('span');
            if (btnLabel) btnLabel.textContent = 'Submitting...';
            else btn.textContent = 'Submitting...';
        }

        var photos = pendingReviewMedia
            .filter(function (m) {
                return m.mediaType === 'image';
            })
            .map(function (m) {
                return m.url;
            });
        var videos = pendingReviewMedia
            .filter(function (m) {
                return m.mediaType === 'video';
            })
            .map(function (m) {
                return m.url;
            });

        var revCsrf =
            (document.querySelector('meta[name="csrf-token"]') &&
                document.querySelector('meta[name="csrf-token"]').getAttribute('content')) ||
            window.DT_CSRF_TOKEN ||
            window.DT_ADMIN_CSRF_TOKEN ||
            '';
        fetch('/api/reviews.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: revCsrf
                ? { 'Content-Type': 'application/json', 'X-CSRF-Token': revCsrf }
                : { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'submit',
                csrf_token: revCsrf,
                product_id: productId,
                name: name,
                city: city,
                rating: currentSelectedRating,
                review_title: title,
                review_text: text,
                photos: photos,
                videos: videos,
            }),
        })
            .then(function (res) {
                return res
                    .json()
                    .catch(function () {
                        return {};
                    })
                    .then(function (payload) {
                        return { ok: res.ok, status: res.status, payload: payload };
                    });
            })
            .then(function (resp) {
                var payload = resp.payload || {};
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = btnOrigHtml;
                }
                if (!resp.ok || payload.success !== true) {
                    window.showToast(payload.message || 'Could not save review (HTTP ' + resp.status + ')');
                    return;
                }
                window.closeWriteReviewModal();
                var form = document.getElementById('pdpReviewForm');
                if (form) form.reset();
                pendingReviewMedia = [];
                renderReviewMediaPreviews();
                window.setReviewRating(5);
                if (typeof window.showReviewSuccessPop === 'function') {
                    window.showReviewSuccessPop(payload.status || 'approved');
                }
                if (typeof window.loadPdpLiveReviews === 'function') window.loadPdpLiveReviews();
            })
            .catch(function () {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = btnOrigHtml;
                }
                window.showToast('Network error — please try again');
            });
    };

    // Review Filter Pills
    window.filterReviews = function (type, btn) {
        document.querySelectorAll('.pdp-rev-filter-pill').forEach(function (p) {
            p.classList.remove('active');
        });
        btn.classList.add('active');

        // The "With photos" filter was dropped: the reviews table has no photo
        // column, so it matched data-hasphoto="1", which nothing ever sets, and
        // hid every review on the page.
        var cards = document.querySelectorAll('.pdp-review-card');
        cards.forEach(function (card) {
            if (type === 'all') {
                card.style.display = 'flex';
            } else {
                card.style.display = card.dataset.rating === String(type) ? 'flex' : 'none';
            }
        });
        window.rebuildReviewDots();
    };

    // ═════════════════════════════════════════════════════════════
    // SMART HAND SCROLLING & AUTO-SLIDER (CUSTOMER REVIEWS)
    // ═════════════════════════════════════════════════════════════
    var revTrack = document.getElementById('pdpReviewsTrack');
    var revDotsWrap = document.getElementById('pdpRevDots');
    var revAutoSlideTimer = null;
    var revResumeTimeout = null;

    window.togglePdpReviewCard = function (btn) {
        var card = btn.closest('.pdp-review-card');
        if (!card) return;
        card.classList.toggle('expanded');
        var span = btn.querySelector('span');
        if (span) {
            span.textContent = card.classList.contains('expanded') ? 'Show Less' : '... Read Full';
        }
    };

    window.rebuildReviewDots = function () {
        if (!revTrack) return;
        var prevBtn = document.getElementById('pdpRevPrev');
        var nextBtn = document.getElementById('pdpRevNext');
        var needsScroll = revTrack.scrollWidth > revTrack.clientWidth + 10;

        if (window.innerWidth > 900) {
            if (prevBtn) prevBtn.style.display = needsScroll ? 'flex' : 'none';
            if (nextBtn) nextBtn.style.display = needsScroll ? 'flex' : 'none';
        } else {
            if (prevBtn) prevBtn.style.display = 'none';
            if (nextBtn) nextBtn.style.display = 'none';
        }

        if (!revDotsWrap) return;
        revDotsWrap.innerHTML = '';
        var visibleCards = Array.from(revTrack.querySelectorAll('.pdp-review-card')).filter(function (c) {
            return c.style.display !== 'none';
        });

        if (!needsScroll || visibleCards.length <= 1) {
            revDotsWrap.style.display = 'none';
            return;
        }

        revDotsWrap.style.display = 'flex';
        visibleCards.forEach(function (_, idx) {
            var dot = document.createElement('div');
            dot.className = 'pdp-rev-dot ' + (idx === 0 ? 'active' : '');
            dot.onclick = function () {
                var card = visibleCards[idx];
                if (card) {
                    revTrack.scrollTo({ left: card.offsetLeft - revTrack.offsetLeft, behavior: 'smooth' });
                    restartRevAutoSlide();
                }
            };
            revDotsWrap.appendChild(dot);
        });
    };

    window.slidePdpReviews = function (direction) {
        if (!revTrack) return;
        var firstCard = revTrack.querySelector('.pdp-review-card');
        var cardWidth = firstCard ? firstCard.clientWidth + 16 : 320;
        var maxScroll = revTrack.scrollWidth - revTrack.clientWidth;
        var newLeft = revTrack.scrollLeft + direction * cardWidth;

        if (newLeft > maxScroll + 10) {
            revTrack.scrollTo({ left: 0, behavior: 'smooth' });
        } else if (newLeft < 0) {
            revTrack.scrollTo({ left: maxScroll, behavior: 'smooth' });
        } else {
            revTrack.scrollTo({ left: newLeft, behavior: 'smooth' });
        }
    };

    function startReviewAutoSlide() {
        if (revAutoSlideTimer) clearInterval(revAutoSlideTimer);
        if (!revTrack || revTrack.scrollWidth <= revTrack.clientWidth + 10) return;
        revAutoSlideTimer = setInterval(function () {
            if (document.hidden || (document.body && document.body.classList.contains('pdp-popup-active'))) return;
            var carouselWrap = document.getElementById('pdpRevCarouselWrap');
            if (carouselWrap && !isElementInViewport(carouselWrap)) return;
            window.slidePdpReviews(1);
        }, 5500);
    }

    function pauseReviewAutoSlide() {
        if (revAutoSlideTimer) {
            clearInterval(revAutoSlideTimer);
            revAutoSlideTimer = null;
        }
        if (revResumeTimeout) {
            clearTimeout(revResumeTimeout);
            revResumeTimeout = null;
        }
    }

    function restartRevAutoSlide() {
        pauseReviewAutoSlide();
        revResumeTimeout = setTimeout(startReviewAutoSlide, 3500);
    }

    if (revTrack) {
        setTimeout(window.rebuildReviewDots, 200);
        window.addEventListener('resize', window.rebuildReviewDots);
        startReviewAutoSlide();

        // Pause on hover
        var carouselWrap = document.getElementById('pdpRevCarouselWrap');
        if (carouselWrap) {
            carouselWrap.addEventListener('mouseenter', pauseReviewAutoSlide);
            carouselWrap.addEventListener('mouseleave', startReviewAutoSlide);
        }

        // Native Smooth Touch Scrolling on Mobile
        revTrack.addEventListener(
            'touchstart',
            function () {
                pauseReviewAutoSlide();
            },
            { passive: true }
        );

        revTrack.addEventListener(
            'touchend',
            function () {
                restartRevAutoSlide();
            },
            { passive: true }
        );

        // Physics-Based Momentum Drag on Desktop
        var isRevMouseDown = false;
        var revStartX = 0;
        var revStartScrollLeft = 0;
        var revVelocity = 0;
        var revLastX = 0;
        var revLastTime = 0;
        var revMomentumId = null;

        revTrack.addEventListener('mousedown', function (e) {
            pauseReviewAutoSlide();
            if (revMomentumId) cancelAnimationFrame(revMomentumId);
            isRevMouseDown = true;
            revStartX = e.pageX - revTrack.offsetLeft;
            revStartScrollLeft = revTrack.scrollLeft;
            revLastX = e.pageX;
            revLastTime = Date.now();
            revVelocity = 0;
            revTrack.classList.add('dragging');
        });

        window.addEventListener('mousemove', function (e) {
            if (!isRevMouseDown) return;
            e.preventDefault();
            var x = e.pageX - revTrack.offsetLeft;
            var walk = (x - revStartX) * 1.35;
            revTrack.scrollLeft = revStartScrollLeft - walk;

            var now = Date.now();
            var dt = now - revLastTime;
            if (dt > 0) {
                revVelocity = (e.pageX - revLastX) / dt;
                revLastX = e.pageX;
                revLastTime = now;
            }
        });

        window.addEventListener('mouseup', function () {
            if (!isRevMouseDown) return;
            isRevMouseDown = false;
            revTrack.classList.remove('dragging');

            if (Math.abs(revVelocity) > 0.2) {
                var currentVelocity = revVelocity * 15;
                function applyMomentum() {
                    if (Math.abs(currentVelocity) < 0.4) {
                        restartRevAutoSlide();
                        return;
                    }
                    revTrack.scrollLeft -= currentVelocity;
                    currentVelocity *= 0.92;
                    revMomentumId = requestAnimationFrame(applyMomentum);
                }
                revMomentumId = requestAnimationFrame(applyMomentum);
            } else {
                restartRevAutoSlide();
            }
        });

        function updateRevScrollShadows() {
            var wrap = document.getElementById('pdpRevCarouselWrap');
            if (!wrap || !revTrack) return;
            var maxScroll = revTrack.scrollWidth - revTrack.clientWidth;
            if (maxScroll <= 6) {
                wrap.classList.remove('has-left-shadow', 'has-right-shadow');
                return;
            }
            if (revTrack.scrollLeft > 10) {
                wrap.classList.add('has-left-shadow');
            } else {
                wrap.classList.remove('has-left-shadow');
            }
            if (revTrack.scrollLeft < maxScroll - 10) {
                wrap.classList.add('has-right-shadow');
            } else {
                wrap.classList.remove('has-right-shadow');
            }
        }

        setTimeout(updateRevScrollShadows, 300);
        window.addEventListener('resize', updateRevScrollShadows);

        // Real-Time Active Center Card & Scroll Kinetic Effects
        var revScrollEndTimer = null;
        revTrack.addEventListener(
            'scroll',
            function () {
                updateRevScrollShadows();
                revTrack.classList.add('is-scrolling');
                if (revScrollEndTimer) clearTimeout(revScrollEndTimer);
                revScrollEndTimer = setTimeout(function () {
                    revTrack.classList.remove('is-scrolling');
                }, 180);

                var cards = revTrack.querySelectorAll('.pdp-review-card');
                var trackCenter = revTrack.scrollLeft + revTrack.clientWidth / 2;
                var closestCard = null;
                var minDiff = Infinity;
                var closestIdx = 0;

                cards.forEach(function (card, idx) {
                    var cardCenter = card.offsetLeft + card.clientWidth / 2;
                    var diff = Math.abs(trackCenter - cardCenter);
                    if (diff < minDiff) {
                        minDiff = diff;
                        closestCard = card;
                        closestIdx = idx;
                    }
                    card.classList.remove('is-active-card');
                });

                if (closestCard) {
                    closestCard.classList.add('is-active-card');
                }

                var dots = document.querySelectorAll('.pdp-rev-dot');
                dots.forEach(function (d, i) {
                    d.classList.toggle('active', i === closestIdx);
                });
            },
            { passive: true }
        );
    }

    // ═════════════════════════════════════════════════════════════
    // SMART HAND SCROLLING & AUTO-SLIDER (YOU MAY ALSO ADMIRE)
    // ═════════════════════════════════════════════════════════════
    var relTrack = document.getElementById('pdpRelTrack');
    var relDotsWrap = document.getElementById('pdpRelDots');
    var relAutoSlideTimer = null;
    var relResumeTimeout = null;

    window.rebuildRelDots = function () {
        if (!relTrack) return;
        var prevBtn = document.getElementById('pdpRelPrev');
        var nextBtn = document.getElementById('pdpRelNext');
        var needsScroll = relTrack.scrollWidth > relTrack.clientWidth + 10;

        if (window.innerWidth > 900) {
            if (prevBtn) prevBtn.style.display = needsScroll ? 'flex' : 'none';
            if (nextBtn) nextBtn.style.display = needsScroll ? 'flex' : 'none';
        } else {
            if (prevBtn) prevBtn.style.display = 'none';
            if (nextBtn) nextBtn.style.display = 'none';
        }

        if (!relDotsWrap) return;
        relDotsWrap.innerHTML = '';
        var cards = relTrack.querySelectorAll('.pdp-rel-card');
        var step = window.innerWidth <= 767 ? 2 : 4;
        var totalDots = Math.ceil(cards.length / step);

        if (!needsScroll || totalDots <= 1) {
            relDotsWrap.style.display = 'none';
            return;
        }

        relDotsWrap.style.display = 'flex';
        for (var i = 0; i < totalDots; i++) {
            (function (idx) {
                var dot = document.createElement('div');
                dot.className = 'pdp-rel-dot ' + (idx === 0 ? 'active' : '');
                dot.onclick = function () {
                    var targetCard = cards[idx * step] || cards[cards.length - 1];
                    if (targetCard) {
                        relTrack.scrollTo({ left: targetCard.offsetLeft - relTrack.offsetLeft, behavior: 'smooth' });
                        restartRelAutoSlide();
                    }
                };
                relDotsWrap.appendChild(dot);
            })(i);
        }
    };

    window.slidePdpRelated = function (direction) {
        if (!relTrack) return;
        var firstCard = relTrack.querySelector('.pdp-rel-card');
        var cardWidth = firstCard ? firstCard.clientWidth + 12 : 200;
        var scrollAmount = cardWidth * (window.innerWidth <= 767 ? 2 : 3);
        var maxScroll = relTrack.scrollWidth - relTrack.clientWidth;
        var newLeft = relTrack.scrollLeft + direction * scrollAmount;

        if (newLeft > maxScroll + 10) {
            relTrack.scrollTo({ left: 0, behavior: 'smooth' });
        } else if (newLeft < 0) {
            relTrack.scrollTo({ left: maxScroll, behavior: 'smooth' });
        } else {
            relTrack.scrollTo({ left: newLeft, behavior: 'smooth' });
        }
    };

    function startRelAutoSlide() {
        if (relAutoSlideTimer) clearInterval(relAutoSlideTimer);
        if (!relTrack || relTrack.scrollWidth <= relTrack.clientWidth + 10) return;
        relAutoSlideTimer = setInterval(function () {
            if (document.hidden || (document.body && document.body.classList.contains('pdp-popup-active'))) return;
            var relWrap = document.getElementById('pdpRelCarouselWrap');
            if (relWrap && !isElementInViewport(relWrap)) return;
            window.slidePdpRelated(1);
        }, 5500);
    }

    function pauseRelAutoSlide() {
        if (relAutoSlideTimer) {
            clearInterval(relAutoSlideTimer);
            relAutoSlideTimer = null;
        }
        if (relResumeTimeout) {
            clearTimeout(relResumeTimeout);
            relResumeTimeout = null;
        }
    }

    function restartRelAutoSlide() {
        pauseRelAutoSlide();
        relResumeTimeout = setTimeout(startRelAutoSlide, 3500);
    }

    if (relTrack) {
        window.rebuildRelDots();
        startRelAutoSlide();

        var relWrap = document.getElementById('pdpRelCarouselWrap');
        if (relWrap) {
            relWrap.addEventListener('mouseenter', pauseRelAutoSlide);
            relWrap.addEventListener('mouseleave', startRelAutoSlide);
        }

        // Native Smooth Touch on Mobile
        relTrack.addEventListener(
            'touchstart',
            function () {
                pauseRelAutoSlide();
            },
            { passive: true }
        );

        relTrack.addEventListener(
            'touchend',
            function () {
                restartRelAutoSlide();
            },
            { passive: true }
        );

        // Physics-Based Momentum Drag on Desktop
        var isRelMouseDown = false;
        var relStartX = 0;
        var relStartScrollLeft = 0;
        var relVelocity = 0;
        var relLastX = 0;
        var relLastTime = 0;
        var relMomentumId = null;

        relTrack.addEventListener('mousedown', function (e) {
            pauseRelAutoSlide();
            if (relMomentumId) cancelAnimationFrame(relMomentumId);
            isRelMouseDown = true;
            relStartX = e.pageX - relTrack.offsetLeft;
            relStartScrollLeft = relTrack.scrollLeft;
            relLastX = e.pageX;
            relLastTime = Date.now();
            relVelocity = 0;
            relTrack.classList.add('dragging');
        });

        window.addEventListener('mousemove', function (e) {
            if (!isRelMouseDown) return;
            e.preventDefault();
            var x = e.pageX - relTrack.offsetLeft;
            var walk = (x - relStartX) * 1.35;
            relTrack.scrollLeft = relStartScrollLeft - walk;

            var now = Date.now();
            var dt = now - relLastTime;
            if (dt > 0) {
                relVelocity = (e.pageX - relLastX) / dt;
                relLastX = e.pageX;
                relLastTime = now;
            }
        });

        window.addEventListener('mouseup', function () {
            if (!isRelMouseDown) return;
            isRelMouseDown = false;
            relTrack.classList.remove('dragging');

            if (Math.abs(relVelocity) > 0.2) {
                var currentVelocity = relVelocity * 15;
                function applyRelMomentum() {
                    if (Math.abs(currentVelocity) < 0.4) {
                        restartRelAutoSlide();
                        return;
                    }
                    relTrack.scrollLeft -= currentVelocity;
                    currentVelocity *= 0.92;
                    relMomentumId = requestAnimationFrame(applyRelMomentum);
                }
                relMomentumId = requestAnimationFrame(applyRelMomentum);
            } else {
                restartRelAutoSlide();
            }
        });

        function updateRelScrollShadows() {
            var wrap = document.getElementById('pdpRelCarouselWrap');
            if (!wrap || !relTrack) return;
            var maxScroll = relTrack.scrollWidth - relTrack.clientWidth;
            if (maxScroll <= 6) {
                wrap.classList.remove('has-left-shadow', 'has-right-shadow');
                return;
            }
            if (relTrack.scrollLeft > 10) {
                wrap.classList.add('has-left-shadow');
            } else {
                wrap.classList.remove('has-left-shadow');
            }
            if (relTrack.scrollLeft < maxScroll - 10) {
                wrap.classList.add('has-right-shadow');
            } else {
                wrap.classList.remove('has-right-shadow');
            }
        }

        setTimeout(updateRelScrollShadows, 300);
        window.addEventListener('resize', updateRelScrollShadows);

        // Sync related dots, active center card, and transition shadows on scroll
        var relScrollEndTimer = null;
        relTrack.addEventListener(
            'scroll',
            function () {
                updateRelScrollShadows();
                relTrack.classList.add('is-scrolling');
                if (relScrollEndTimer) clearTimeout(relScrollEndTimer);
                relScrollEndTimer = setTimeout(function () {
                    relTrack.classList.remove('is-scrolling');
                }, 180);

                var cards = relTrack.querySelectorAll('.pdp-rel-card');
                var trackCenter = relTrack.scrollLeft + relTrack.clientWidth / 2;
                var closestCard = null;
                var minDiff = Infinity;
                var closestIdx = 0;

                cards.forEach(function (card, idx) {
                    var cardCenter = card.offsetLeft + card.clientWidth / 2;
                    var diff = Math.abs(trackCenter - cardCenter);
                    if (diff < minDiff) {
                        minDiff = diff;
                        closestCard = card;
                        closestIdx = idx;
                    }
                    card.classList.remove('is-active-card');
                });

                if (closestCard) {
                    closestCard.classList.add('is-active-card');
                }

                var step = window.innerWidth <= 767 ? 2 : 4;
                var activeDotIdx = Math.floor(closestIdx / step);
                var dots = document.querySelectorAll('.pdp-rel-dot');
                dots.forEach(function (d, i) {
                    d.classList.toggle('active', i === activeDotIdx);
                });
            },
            { passive: true }
        );

        window.addEventListener('resize', window.rebuildRelDots, { passive: true });
    }

    // Modal background click dismiss
    var writeRevModal = document.getElementById('pdpWriteReviewModal');
    if (writeRevModal) {
        writeRevModal.addEventListener('click', function (e) {
            if (e.target === writeRevModal) window.closeWriteReviewModal();
        });
    }

    var sizeModal = document.getElementById('pdpSizeChartModal');
    if (sizeModal) {
        sizeModal.addEventListener('click', function (e) {
            if (e.target === sizeModal) window.closeSizeGuideModal();
        });
    }

    function escPdpHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function resolvePdpColorImage(name, prod) {
        var clean = String(name || '').trim().toLowerCase();
        if (!clean || !prod || !Array.isArray(prod.variants)) return '';
        var hit = prod.variants.find(function (v) {
            return (
                v &&
                String(v.color_name || v.color || '')
                    .trim()
                    .toLowerCase() === clean &&
                String(v.image || '').trim() !== ''
            );
        });
        return hit ? String(hit.image || '').trim() : '';
    }

    function resolvePdpColorHex(name, prod) {
        var clean = String(name || '').trim();
        var map = (prod && prod.color_hex_map) || {};
        if (map[clean]) return map[clean];
        if (Array.isArray(prod && prod.variants)) {
            var vHit = prod.variants.find(function (v) {
                return (
                    v &&
                    String(v.color_name || v.color || '')
                        .trim()
                        .toLowerCase() === clean.toLowerCase() &&
                    (v.color_hex || v.hex)
                );
            });
            if (vHit) return vHit.color_hex || vHit.hex;
        }
        var l = clean.toLowerCase();
        if (l.indexOf('magenta') !== -1 || l.indexOf('rani') !== -1 || l.indexOf('fuchsia') !== -1) return '#9D174D';
        if (l.indexOf('maroon') !== -1 || l.indexOf('wine') !== -1 || l.indexOf('burgundy') !== -1) return '#6D1A24';
        if (l.indexOf('red') !== -1 || l.indexOf('crimson') !== -1 || l.indexOf('sindoor') !== -1) return '#B22222';
        if (
            l.indexOf('emerald') !== -1 ||
            l.indexOf('green') !== -1 ||
            l.indexOf('mehendi') !== -1 ||
            l.indexOf('olive') !== -1
        )
            return '#1E5E3A';
        if (l.indexOf('peacock') !== -1 || l.indexOf('teal') !== -1 || l.indexOf('turquoise') !== -1) return '#0F766E';
        if (l.indexOf('navy') !== -1 || l.indexOf('indigo') !== -1 || l.indexOf('midnight') !== -1) return '#1E3A8A';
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
        if (l.indexOf('gold') !== -1) return '#C5A049';
        if (
            l.indexOf('ivory') !== -1 ||
            l.indexOf('cream') !== -1 ||
            l.indexOf('white') !== -1 ||
            l.indexOf('pearl') !== -1
        )
            return '#EFEBD9';
        if (l.indexOf('black') !== -1 || l.indexOf('charcoal') !== -1 || l.indexOf('obsidian') !== -1) return '#18181B';
        if (l.indexOf('silver') !== -1 || l.indexOf('grey') !== -1 || l.indexOf('gray') !== -1) return '#94A3B8';
        return '#8A681F';
    }

    function pdpNormMediaKey(rawUrl) {
        var s = String(rawUrl || '').trim();
        if (!s) return '';
        try {
            var p = /^https?:\/\//i.test(s) ? new URL(s).pathname : s;
            return decodeURIComponent(p).split('?')[0].split('#')[0].toLowerCase();
        } catch (_e) {
            return s.split('?')[0].split('#')[0].toLowerCase();
        }
    }

    function pdpImgDHash(imgEl) {
        try {
            if (!imgEl || !imgEl.complete || !imgEl.naturalWidth || !imgEl.naturalHeight) return null;
            var cv = document.createElement('canvas');
            cv.width = 9;
            cv.height = 8;
            var ctx = cv.getContext('2d', { willReadFrequently: true });
            if (!ctx) return null;
            ctx.drawImage(imgEl, 0, 0, 9, 8);
            var px = ctx.getImageData(0, 0, 9, 8).data;
            var lum = [];
            var rS = 0, gS = 0, bS = 0;
            for (var i = 0; i < 72; i++) {
                var o = i * 4;
                rS += px[o]; gS += px[o + 1]; bS += px[o + 2];
                lum.push(0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2]);
            }
            var bits = '';
            for (var r = 0; r < 8; r++) {
                for (var c = 0; c < 8; c++) {
                    bits += lum[r * 9 + c] > lum[r * 9 + c + 1] ? '1' : '0';
                }
            }
            return { bits: bits, rgb: [rS / 72, gS / 72, bS / 72], ar: imgEl.naturalWidth / imgEl.naturalHeight };
        } catch (_e) {
            return null;
        }
    }

    function pdpSignaturesMatch(a, b) {
        if (!a || !b) return false;
        if (Math.abs(a.ar - b.ar) > 0.08) return false;
        var dr = a.rgb[0] - b.rgb[0], dg = a.rgb[1] - b.rgb[1], db = a.rgb[2] - b.rgb[2];
        if (Math.sqrt(dr * dr + dg * dg + db * db) > 22) return false;
        var dist = 0;
        for (var i = 0; i < 64; i++) {
            if (a.bits[i] !== b.bits[i]) {
                dist++;
                if (dist > 4) return false;
            }
        }
        return true;
    }

    var _pdpDedupeRunId = 0;
    function schedulePdpVisualGalleryDedupe(prodId) {
        var myRun = ++_pdpDedupeRunId;
        window._pdpImgCanonicalMap = {};
        if (typeof document === 'undefined' || !document.createElement) return;
        var check = function (attempt) {
            if (myRun !== _pdpDedupeRunId) return;
            var curTrack = document.getElementById('pdpSliderTrack');
            var curStrip = document.getElementById('pdpThumbnailsStrip');
            if (!curTrack) return;
            var slides = Array.prototype.slice.call(curTrack.querySelectorAll('.pdp-slide:not(.pdp-slide-empty)'));
            if (slides.length < 2) return;
            var thumbs = curStrip
                ? Array.prototype.slice.call(curStrip.querySelectorAll('.pdp-thumb-item:not(.pdp-thumb-video)'))
                : [];
            var pending = 0;
            var keptSigs = [];
            var dupSlideIdxs = [];
            var map = window._pdpImgCanonicalMap || {};
            slides.forEach(function (sl, idx) {
                var imgEl = (thumbs[idx] && thumbs[idx].querySelector('img')) || sl.querySelector('img');
                if (!imgEl || !imgEl.complete || !imgEl.naturalWidth) {
                    pending++;
                    return;
                }
                var sig = pdpImgDHash(imgEl);
                var rawSrc = String((sl.querySelector('img') && sl.querySelector('img').getAttribute('src')) || imgEl.getAttribute('src') || '');
                var rawKey = pdpNormMediaKey(rawSrc);
                if (!sig) return;
                var match = null;
                for (var k = 0; k < keptSigs.length; k++) {
                    if (pdpSignaturesMatch(keptSigs[k].sig, sig)) {
                        match = keptSigs[k];
                        break;
                    }
                }
                if (match) {
                    dupSlideIdxs.push(idx);
                    if (rawKey) map[rawKey] = match.src;
                } else {
                    keptSigs.push({ sig: sig, src: rawSrc, key: rawKey });
                }
            });
            window._pdpImgCanonicalMap = map;
            if (dupSlideIdxs.length > 0) {
                for (var d = dupSlideIdxs.length - 1; d >= 0; d--) {
                    var remIdx = dupSlideIdxs[d];
                    if (slides[remIdx] && slides[remIdx].parentNode) slides[remIdx].parentNode.removeChild(slides[remIdx]);
                    if (thumbs[remIdx] && thumbs[remIdx].parentNode) thumbs[remIdx].parentNode.removeChild(thumbs[remIdx]);
                }
                var remSlides = Array.prototype.slice.call(curTrack.querySelectorAll('.pdp-slide:not(.pdp-slide-empty)'));
                remSlides.forEach(function (sEl, ni) {
                    sEl.setAttribute('data-idx', String(ni));
                    var im = sEl.querySelector('img');
                    if (im && im.alt) im.alt = im.alt.replace(/View \d+$/, 'View ' + (ni + 1));
                });
                if (curStrip) {
                    var remThumbs = Array.prototype.slice.call(curStrip.querySelectorAll('.pdp-thumb-item:not(.pdp-thumb-video)'));
                    remThumbs.forEach(function (tEl, ni) {
                        tEl.setAttribute('data-idx', String(ni));
                        tEl.setAttribute('onclick', 'goToSlide(' + ni + ')');
                        tEl.setAttribute('title', 'View Photo ' + (ni + 1));
                        tEl.classList.toggle('active', ni === Math.min(currentSlideIdx, remSlides.length - 1));
                    });
                }
                totalSlides = Math.max(1, remSlides.length);
                window.totalSlidesCount = totalSlides;
                if (currentSlideIdx >= totalSlides) currentSlideIdx = 0;
                if (counter) counter.textContent = (currentSlideIdx + 1) + ' / ' + totalSlides;
                buildGalleryDots();
                if (currentProduct && (!prodId || Number(currentProduct.id) === Number(prodId))) {
                    var uniqueUrls = remSlides.map(function (sEl) {
                        var im = sEl.querySelector('img');
                        return String((im && im.getAttribute('src')) || '');
                    }).filter(Boolean);
                    if (uniqueUrls.length > 0) {
                        currentProduct.images = uniqueUrls;
                        currentProduct.gallery = uniqueUrls;
                    }
                }
            }
            if (pending > 0 && attempt < 18) {
                setTimeout(function () { check(attempt + 1); }, 350);
            }
        };
        setTimeout(function () { check(0); }, 250);
    }

    function hydratePdpDomFromProduct(prod) {
        if (!prod || !prod.id) return;
        currentProduct = prod;
        window.currentProductData = prod;
        window.currentPdpProduct = prod;

        var activeRole = String(
            window.currentUserRole ||
                (window.DT_CURRENT_USER && (window.DT_CURRENT_USER.type || window.DT_CURRENT_USER.role)) ||
                'guest'
        )
            .toLowerCase()
            .trim();
        if (activeRole === 'wholesaler') activeRole = 'wholesale';
        var isWholesale = activeRole === 'wholesale' || Boolean(window.isWholesaleUser);
        window.isWholesaleUser = isWholesale;

        var pNoImage = '/assets/images/no-image.svg';
        var pName = String(prod.name || prod.title || prod.sku || 'Product').trim();
        var pSku = String(prod.sku || '').trim();
        var pCat = String(prod.category_name || prod.category || '').trim();
        var pFabric = String(prod.fabric || '').trim();
        var pDesc = String(prod.description || '').trim();
        var isFullSet = String(prod.selling_type || 'single_piece') === 'full_set';
        var isTradeRole = activeRole === 'admin' || activeRole === 'wholesale' || activeRole === 'retailer';
        var isPurchasable = prod.is_purchasable !== false && !(isFullSet && !isTradeRole);

        var pPrice = Number(prod.effective_price ?? prod.price ?? 0);
        var pBasePrice = Number(prod.base_price ?? prod.old_price ?? prod.mrp ?? 0);
        var pMrp = Number(prod.mrp || prod.old_price || 0);
        var pStrike = pMrp > pPrice ? pMrp : pBasePrice > pPrice ? pBasePrice : 0;
        var pSaleDisc = Number(prod.sale_price || prod.sale_discount || 0);
        var pDiscount =
            pStrike > pPrice && pPrice > 0
                ? Math.round(((pStrike - pPrice) / pStrike) * 100)
                : Number(prod.discount || 0);

        var rawColors = Array.isArray(prod.colors) ? prod.colors : [];
        var rawSizes = Array.isArray(prod.sizes || prod.size) ? prod.sizes || prod.size : [];
        var pColors = rawColors
            .map(function (c) {
                return String(c || '').trim();
            })
            .filter(Boolean);
        var pSizes = rawSizes
            .map(function (s) {
                return String(s || '').trim();
            })
            .filter(Boolean);
        var pVariants = Array.isArray(prod.variants) ? prod.variants : [];
        var fullSetPieces = Math.max(1, Number(prod.full_set_pieces || pVariants.length || prod.wholesaler_mcq || 1));
        var fullSetTotalRate = Math.round(pPrice * fullSetPieces);
        var wMcq = Math.max(1, Number(prod.wholesaler_mcq || window.wholesalerMcq || 1));
        window.wholesalerMcq = wMcq;

        mcqStep = isWholesale && !isFullSet ? wMcq : 1;
        currentQty = mcqStep;

        // 1. Collect Gallery & Videos (canonical decoded-URL deduplication)
        var pImages = [];
        var seenPdpImgKeys = {};
        []
            .concat(
                prod.gallery || [],
                prod.images || [],
                prod.primary_image ? [prod.primary_image] : [],
                prod.image ? [prod.image] : []
            )
            .forEach(function (u) {
                var s = String(u || '').trim();
                var k = pdpNormMediaKey(s);
                if (s && s.indexOf('no-image.svg') === -1 && k && !seenPdpImgKeys[k]) {
                    seenPdpImgKeys[k] = true;
                    pImages.push(s);
                }
            });
        var pPoster = pImages.length > 0 ? pImages[0] : pNoImage;

        var pVideos = [];
        var seenPdpVidKeys = {};
        [].concat(prod.videos || [], prod.video ? [prod.video] : []).forEach(function (v) {
            var sv = typeof v === 'object' && v !== null ? String(v.src || '').trim() : String(v || '').trim();
            var vk = pdpNormMediaKey(sv);
            if (sv && vk && !seenPdpVidKeys[vk]) {
                seenPdpVidKeys[vk] = true;
                pVideos.push({ kind: 'video', src: sv });
            }
        });
        [].concat(prod.embeds || [], prod.embed ? [prod.embed] : []).forEach(function (em) {
            var se = typeof em === 'object' && em !== null ? String(em.src || '').trim() : String(em || '').trim();
            if (
                se &&
                !pVideos.some(function (x) {
                    return x.src === se;
                })
            ) {
                pVideos.push({ kind: 'embed', src: se });
            }
        });
        if (
            pVideos.length === 0 &&
            Array.isArray(window.pdpVideosData) &&
            Number(window.currentProductData?.id) === Number(prod.id)
        ) {
            pVideos = window.pdpVideosData;
        }
        window.pdpVideosData = pVideos;

        // 2. Gallery Slider, Badge, Video Reel Button, Dots, Thumbnails
        var gallerySlider = document.getElementById('pdpGallerySlider');
        if (gallerySlider) {
            var badgeEl = gallerySlider.querySelector('.pdp-badge-tag');
            if (badgeEl) badgeEl.remove();

            if (track) {
                if (pImages.length === 0) {
                    track.innerHTML =
                        '<div class="pdp-slide pdp-slide-empty" data-idx="0">' +
                        '<img src="' +
                        pNoImage +
                        '" alt="" style="opacity:.45;" />' +
                        '<span class="pdp-empty-media-note">No photo has been uploaded for this product yet.</span>' +
                        '</div>';
                } else {
                    // Bulletproof self-contained styles so Key Highlights never renders unstyled on CDN rollout
                    if (!document.getElementById('dtPdpKeyHlStyles')) {
                        var kStyle = document.createElement('style');
                        kStyle.id = 'dtPdpKeyHlStyles';
                        kStyle.textContent =
                            '.pdp-slide.pdp-slide-has-khl{position:relative!important;display:block!important;overflow:hidden!important;}' +
                            '.pdp-slide.pdp-slide-has-khl>img{width:100%!important;height:100%!important;object-fit:cover!important;object-position:top center!important;display:block!important;}' +
                            '.pdp-key-hl-overlay{position:absolute!important;top:0!important;left:0!important;bottom:0!important;width:39%!important;max-width:170px!important;z-index:5!important;display:flex!important;flex-direction:column!important;justify-content:center!important;padding:16px 12px 18px 14px!important;background:linear-gradient(90deg,rgba(18,16,14,0.34) 0%,rgba(18,16,14,0.22) 68%,rgba(18,16,14,0.08) 100%)!important;backdrop-filter:blur(10px) saturate(1.18)!important;-webkit-backdrop-filter:blur(10px) saturate(1.18)!important;border-right:1px solid rgba(255,255,255,0.32)!important;box-shadow:inset -1px 0 0 rgba(255,255,255,0.14),2px 0 18px rgba(0,0,0,0.08)!important;color:#fff!important;pointer-events:none!important;box-sizing:border-box!important;text-align:left!important;}' +
                            '.pdp-khl-heading{font-family:"Inter",-apple-system,BlinkMacSystemFont,sans-serif!important;font-size:1.18rem!important;font-weight:800!important;line-height:1.08!important;letter-spacing:-0.015em!important;color:#fff!important;margin:0 0 14px!important;text-shadow:0 1px 6px rgba(0,0,0,0.48)!important;}' +
                            '.pdp-khl-list{display:flex!important;flex-direction:column!important;gap:10px!important;}' +
                            '.pdp-khl-item{display:flex!important;flex-direction:column!important;align-items:flex-start!important;gap:1px!important;padding:0!important;background:transparent!important;border:none!important;backdrop-filter:none!important;}' +
                            '.pdp-khl-label{font-family:"Inter",-apple-system,sans-serif!important;font-size:0.56rem!important;font-weight:500!important;color:rgba(255,255,255,0.88)!important;text-shadow:0 1px 3px rgba(0,0,0,0.45)!important;line-height:1.2!important;letter-spacing:0.01em!important;text-transform:none!important;}' +
                            '.pdp-khl-val{font-family:"Inter",-apple-system,sans-serif!important;font-size:0.74rem!important;font-weight:700!important;color:#fff!important;text-shadow:0 1px 4px rgba(0,0,0,0.48)!important;line-height:1.22!important;padding-bottom:3px!important;border-bottom:1.5px solid rgba(255,255,255,0.36)!important;max-width:100%!important;display:-webkit-box!important;-webkit-line-clamp:2!important;-webkit-box-orient:vertical!important;overflow:hidden!important;}' +
                            '@media(max-width:767px){.pdp-key-hl-overlay{width:38%!important;max-width:152px!important;padding:12px 10px 14px 12px!important;}.pdp-khl-heading{font-size:1.04rem!important;margin-bottom:12px!important;}.pdp-khl-list{gap:9px!important;}.pdp-khl-label{font-size:0.54rem!important;}.pdp-khl-val{font-size:0.69rem!important;}}';
                        document.head.appendChild(kStyle);
                    }
                    var buildKeyHighlightsHtml = function (p) {
                        if (!p) return '';
                        var cleanVal = function (v, maxWords) {
                            var s = String(v == null ? '' : v).trim();
                            if (!s || /^(n\/a|na|none|null|undefined|-|—)$/i.test(s)) return '';
                            if (maxWords) {
                                var parts = s.split(/\s+/);
                                if (parts.length > maxWords) s = parts.slice(0, maxWords).join(' ');
                            }
                            return s;
                        };
                        var blouseRaw = cleanVal(p.blouse_piece);
                        if (blouseRaw) {
                            if (/unstitched/i.test(blouseRaw)) blouseRaw = 'Blouse Piece';
                            else blouseRaw = cleanVal(blouseRaw, 3);
                        }
                        var candidates = [
                            { k: 'Type', v: cleanVal(p.subcategory || p.sub_category || p.category_name || p.category, 3) },
                            { k: 'Fabric', v: cleanVal(p.fabric, 3) },
                            { k: 'Zari', v: cleanVal(p.zari_type, 3) },
                            { k: 'Blouse', v: blouseRaw },
                            { k: 'Weave', v: cleanVal(p.weave, 3) },
                            { k: 'Occasion', v: cleanVal(p.occasion, 2) },
                        ].filter(function (item) { return Boolean(item.v); });
                        if (candidates.length < 2) return '';
                        var itemsHtml = candidates.slice(0, 4).map(function (it) {
                            return (
                                '<div class="pdp-khl-item">' +
                                '<span class="pdp-khl-label">' + escPdpHtml(it.k) + '</span>' +
                                '<span class="pdp-khl-val">' + escPdpHtml(it.v) + '</span>' +
                                '</div>'
                            );
                        }).join('');
                        return (
                            '<aside class="pdp-key-hl-overlay" aria-label="Product Key Highlights">' +
                            '<div class="pdp-khl-heading">Key<br>Highlights</div>' +
                            '<div class="pdp-khl-list">' + itemsHtml + '</div>' +
                            '</aside>'
                        );
                    };
                    var keyHlOverlayHtml = pImages.length >= 3 ? buildKeyHighlightsHtml(prod) : '';
                    track.innerHTML = pImages
                        .map(function (imgSrc, idx) {
                            var hasKhl = idx === 2 && Boolean(keyHlOverlayHtml);
                            return (
                                '<div class="pdp-slide' +
                                (hasKhl ? ' pdp-slide-has-khl' : '') +
                                '" data-idx="' +
                                idx +
                                '">' +
                                '<img src="' +
                                escPdpHtml(imgSrc) +
                                '" alt="' +
                                escPdpHtml(pName) +
                                ' - View ' +
                                (idx + 1) +
                                '" decoding="async" ' +
                                (idx === 0 ? 'fetchpriority="high"' : 'loading="lazy"') +
                                ' />' +
                                (hasKhl ? keyHlOverlayHtml : '') +
                                '</div>'
                            );
                        })
                        .join('');
                }
                track.scrollLeft = 0;
            }

            totalSlides = Math.max(1, pImages.length);
            window.totalSlidesCount = totalSlides;
            currentSlideIdx = 0;
            if (counter) counter.textContent = '1 / ' + totalSlides;
            buildGalleryDots();
            restartGalleryAutoTimer();

            var oldReelBtn = document.getElementById('pdp3dVideoBtn');
            if (oldReelBtn) oldReelBtn.remove();
            if (pVideos.length > 0) {
                var reelBtn = document.createElement('button');
                reelBtn.type = 'button';
                reelBtn.className = 'pdp-3d-reel-btn';
                reelBtn.id = 'pdp3dVideoBtn';
                reelBtn.setAttribute('aria-label', 'Watch HD Video');
                reelBtn.onclick = function () {
                    if (typeof window.openProductVideosReel === 'function') {
                        window.openProductVideosReel(window.currentProductData);
                    } else if (typeof window.openReelsModal === 'function') {
                        window.openReelsModal(window.currentProductData, 0);
                    }
                };
                reelBtn.innerHTML =
                    '<div class="pdp-3d-pulse-glow"></div>' +
                    '<div class="pdp-3d-btn-capsule">' +
                    '<div class="pdp-3d-icon-disc"><svg viewBox="0 0 24 24" class="pdp-3d-play-svg"><polygon points="7 4 19 12 7 20 7 4"/></svg></div>' +
                    '<span class="pdp-3d-btn-text">Watch Video ' +
                    (pVideos.length > 1 ? '(' + pVideos.length + ')' : '') +
                    '</span>' +
                    '<span class="pdp-3d-live-dot" title="Available in HD"></span>' +
                    '</div>';
                gallerySlider.appendChild(reelBtn);
            }
        }

        var galleryCol = document.querySelector('.pdp-gallery-column');
        if (galleryCol) {
            var oldStrip = document.getElementById('pdpThumbnailsStrip');
            if (oldStrip) oldStrip.remove();
            if (pImages.length > 1 || pVideos.length > 0) {
                var stripEl = document.createElement('div');
                stripEl.className = 'pdp-thumbnails-strip';
                stripEl.id = 'pdpThumbnailsStrip';
                var thumbsHtml = pImages
                    .map(function (imgSrc, idx) {
                        return (
                            '<div class="pdp-thumb-item ' +
                            (idx === 0 ? 'active' : '') +
                            '" data-idx="' +
                            idx +
                            '" onclick="goToSlide(' +
                            idx +
                            ')" title="View Photo ' +
                            (idx + 1) +
                            '"><img src="' +
                            escPdpHtml(imgSrc) +
                            '" alt="Thumb ' +
                            (idx + 1) +
                            '" /></div>'
                        );
                    })
                    .join('');
                pVideos.forEach(function (_vItem, vIdx) {
                    thumbsHtml +=
                        '<div class="pdp-thumb-item pdp-thumb-video" onclick="if(typeof window.openProductVideosReel===\'function\'){window.openProductVideosReel(window.currentProductData,' +
                        vIdx +
                        ");}else if(typeof window.openReelsModal==='function'){window.openReelsModal(window.currentProductData," +
                        vIdx +
                        ');}" title="Watch Video ' +
                        (vIdx + 1) +
                        '" aria-label="Watch Video ' +
                        (vIdx + 1) +
                        '">' +
                        '<img src="' +
                        escPdpHtml(pPoster) +
                        '" alt="Video ' +
                        (vIdx + 1) +
                        '" />' +
                        '<div class="pdp-thumb-play-overlay"><svg viewBox="0 0 24 24"><polygon points="6 3 20 12 6 21 6 3"/></svg></div>' +
                        '<div class="pdp-thumb-video-badge"><svg viewBox="0 0 24 24" class="pdp-thumb-video-svg"><polygon points="6 3 20 12 6 21 6 3"/></svg><span>VIDEO</span></div>' +
                        '</div>';
                });
                stripEl.innerHTML = thumbsHtml;
                galleryCol.appendChild(stripEl);
            }
        }
        // Automatically deduplicate visually identical cover / colour / gallery photos (even under distinct URLs)
        schedulePdpVisualGalleryDedupe(prod.id);

        // 3. Title, Lightbox Title, Rating & SKU
        var titleEl = document.querySelector('h1.pdp-title');
        if (titleEl) titleEl.textContent = pName;
        var lbTitleEl = document.querySelector('.pdp-lightbox-title');
        if (lbTitleEl) lbTitleEl.textContent = pName;
        document.title = pName + " — DT Brand's | Ethnic Luxury";

        var ratingRow = document.querySelector('.pdp-rating-row');
        if (ratingRow) {
            var revCnt = Number(prod.reviews_count || 0);
            var revScore = Number(prod.rating || 0);
            var ratingHtml = '';
            if (revCnt > 0 && revScore > 0) {
                ratingHtml +=
                    '<div class="pdp-rating-pill"><span><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="none" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
                    revScore.toFixed(1) +
                    '</span></div>' +
                    '<span class="pdp-review-count">' +
                    revCnt +
                    ' Verified Review' +
                    (revCnt === 1 ? '' : 's') +
                    '</span>';
            } else {
                ratingHtml += '<span class="pdp-review-count">No reviews yet</span>';
            }
            if (pSku) {
                ratingHtml += '<span class="pdp-sku-badge">SKU: ' + escPdpHtml(pSku) + '</span>';
            }
            ratingRow.innerHTML = ratingHtml;
        }

        // 4. Price Card
        var priceCard = document.querySelector('.pdp-price-card');
        var inStock =
            prod.in_stock !== false &&
            String(prod.status || '').toLowerCase() !== 'out_of_stock' &&
            Number(prod.stock_qty ?? 1) > 0;
        if (priceCard) {
            var mainPriceRow = priceCard.querySelector('.pdp-price-main-row');
            if (mainPriceRow) {
                var priceRowHtml = '';
                if (!isPurchasable) {
                    priceRowHtml =
                        '<span class="pdp-price-val">Trade Exclusive</span>' +
                        '<span class="pdp-discount-badge" style="background:#FAF5E8;color:#705114;border:1px solid #D4AF37;">B2B Full Set</span>';
                } else {
                    if (pPrice > 0) {
                        priceRowHtml +=
                            '<span class="pdp-price-val">₹' + Math.round(pPrice).toLocaleString('en-IN') + '</span>';
                        if (isFullSet) {
                            priceRowHtml +=
                                '<span style="font-size:0.85rem;font-weight:700;color:#8A681F;margin-left:4px;">/ pc</span>' +
                                '<span style="font-size:0.92rem;font-weight:800;color:#181512;background:#FAF5E8;border:1px solid #D4AF37;padding:2px 8px;border-radius:4px;margin-left:8px;">₹' +
                                fullSetTotalRate.toLocaleString('en-IN') +
                                ' / Set (' +
                                fullSetPieces +
                                ' pcs)</span>';
                        }
                    } else {
                        priceRowHtml += '<span class="pdp-price-val">Price on request</span>';
                    }
                    if (pStrike > pPrice && pPrice > 0 && !isFullSet) {
                        priceRowHtml +=
                            '<span class="pdp-mrp-val">MRP ₹' + Math.round(pStrike).toLocaleString('en-IN') + '</span>';
                    }
                    if (pSaleDisc > 0 && !isFullSet) {
                        priceRowHtml +=
                            '<span class="pdp-discount-badge save-amount"><svg class="pdp-save-tag-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>SAVE ₹' +
                            Math.round(pSaleDisc).toLocaleString('en-IN') +
                            '</span>';
                    } else if (pDiscount > 0 && pStrike > pPrice && !isFullSet) {
                        priceRowHtml +=
                            '<span class="pdp-discount-badge percent-off"><svg class="pdp-save-tag-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>' +
                            pDiscount +
                            '% OFF</span>';
                    }
                }
                mainPriceRow.innerHTML = priceRowHtml;
            }
            var taxLine = priceCard.querySelector('.pdp-tax-line');
            if (taxLine) {
                taxLine.innerHTML = inStock
                    ? '<span>Inclusive of all taxes</span> • <span class="green"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><polyline points="20 6 9 17 4 12"></polyline></svg>In Stock &amp; Ready to Ship</span>'
                    : '<span>Inclusive of all taxes</span> • <span style="color:#DC2626;font-weight:700;">Out of Stock</span>';
            }
            var trustSubs = priceCard.querySelectorAll('.pdp-trust-sub');
            if (trustSubs[0]) trustSubs[0].textContent = pFabric || 'Authentic Fabric';
        }

        // 5. Rebuild Variant / Role Section + Actions Container
        var detailsCol = document.querySelector('.pdp-details-column');
        var actionsEl = document.querySelector('.pdp-actions-container');
        if (detailsCol && actionsEl) {
            detailsCol
                .querySelectorAll(
                    '.pdp-mcq-fullset-section, .pdp-mcq-wholesale-section, .pdp-color-section, .pdp-size-section, .pdp-b2b-gate-banner'
                )
                .forEach(function (n) {
                    n.remove();
                });

            var frag = document.createDocumentFragment();
            if (!isPurchasable) {
                var gateDiv = document.createElement('div');
                gateDiv.className = 'pdp-b2b-gate-banner';
                gateDiv.innerHTML =
                    '<div class="pdp-b2b-gate-head">' +
                    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>' +
                    '<span>B2B Trade Exclusive — Full Set Catalog</span>' +
                    '</div>' +
                    '<p class="pdp-b2b-gate-desc">Full Set catalog lots are restricted to verified Retailers and Wholesale Partners. Sign in with an approved trade account to inspect lot rates and place orders.</p>' +
                    '<div class="pdp-b2b-gate-actions">' +
                    '<a href="/account.php?tab=login" class="pdp-b2b-gate-cta">Partner Sign In</a>' +
                    '<a href="/shop.php?restricted=full_set" class="pdp-b2b-gate-secondary">Browse Single Piece Collection</a>' +
                    '</div>';
                frag.appendChild(gateDiv);
            } else if (isFullSet) {
                var fsList =
                    Array.isArray(prod.full_set_variants) && prod.full_set_variants.length
                        ? prod.full_set_variants
                        : pVariants;
                var fsDiv = document.createElement('div');
                fsDiv.className = 'pdp-mcq-fullset-section';
                fsDiv.style.cssText =
                    'background:linear-gradient(135deg,#181512 0%,#2A241E 100%);border:1.5px solid #D4AF37;border-radius:10px;padding:16px 18px;color:#FAF5E8;margin:14px 0;box-shadow:0 4px 16px rgba(0,0,0,0.25);';
                fsDiv.innerHTML =
                    '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;border-bottom:1px solid rgba(212,175,55,0.35);padding-bottom:10px;margin-bottom:12px;">' +
                    '<div style="display:flex;align-items:center;gap:8px;">' +
                    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#D4AF37" stroke-width="2.2"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>' +
                    '<strong style="font-size:13px;color:#FFE57F;letter-spacing:0.5px;">B2B TRADE FULL SET (' +
                    fullSetPieces +
                    ' PIECES)</strong></div>' +
                    '<span class="adm-badge gold" style="font-size:11px;padding:3px 10px;">' +
                    pColors.length +
                    ' Colors &bull; ' +
                    fullSetPieces +
                    ' Pieces Total</span></div>' +
                    '<div style="font-size:11px;color:#D6D3D1;margin-bottom:10px;">The Complete Catalog Set contains all ' +
                    fullSetPieces +
                    ' configured Color &times; Size combinations. Set rate: <strong>₹' +
                    fullSetTotalRate.toLocaleString('en-IN') +
                    '</strong> (₹' +
                    Math.round(pPrice).toLocaleString('en-IN') +
                    ' / piece):</div>' +
                    '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:6px;max-height:160px;overflow-y:auto;padding-right:4px;margin-bottom:10px;">' +
                    fsList
                        .map(function (fsv) {
                            var cNm = fsv.color || fsv.color_name || 'Standard';
                            var sNm = fsv.size || fsv.size_name || 'Standard';
                            return (
                                '<div style="display:flex;align-items:center;gap:6px;background:rgba(255,255,255,0.06);border:1px solid rgba(212,175,55,0.25);border-radius:4px;padding:6px 8px;font-size:11px;">' +
                                '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#22C55E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>' +
                                '<span style="width:8px;height:8px;border-radius:50%;background:' +
                                escPdpHtml(resolvePdpColorHex(cNm, prod)) +
                                ';display:inline-block;border:1px solid #fff;"></span>' +
                                '<strong style="color:#FAF5E8;">' +
                                escPdpHtml(cNm) +
                                '</strong><span style="color:#D4AF37;">/</span><span style="color:#D6D3D1;">' +
                                escPdpHtml(sNm) +
                                '</span>' +
                                (fsv.sku
                                    ? '<small style="color:#A8A29E;font-size:9.5px;margin-left:auto;">' +
                                      escPdpHtml(fsv.sku) +
                                      '</small>'
                                    : '') +
                                '</div>'
                            );
                        })
                        .join('') +
                    '</div><input type="hidden" name="pdp_selected_type" id="pdpSelectedType" value="full_set" />';
                frag.appendChild(fsDiv);
            } else if (isWholesale) {
                var wsVars = pVariants.slice();
                if (wsVars.length === 0 && (pColors.length > 0 || pSizes.length > 0)) {
                    (pColors.length ? pColors : ['Standard']).forEach(function (c) {
                        (pSizes.length ? pSizes : ['Free Size']).forEach(function (s) {
                            wsVars.push({ color: c, size: s, sku: pSku, stock_qty: prod.stock_qty || 0 });
                        });
                    });
                }
                var mcqUnit = wMcq === 1 ? 'Piece' : 'Pieces';
                var mcqLotTotal = Math.round(pPrice * wMcq);
                var wsHasMultiSize = pSizes.length > 1;
                var mcqDotsHtml = wsVars
                    .slice(0, 10)
                    .map(function (wsv) {
                        var cNm = wsv.color || wsv.color_name || 'Standard';
                        return (
                            '<span title="' +
                            escPdpHtml(cNm) +
                            '" style="width:14px;height:14px;border-radius:50%;background:' +
                            escPdpHtml(resolvePdpColorHex(cNm, prod)) +
                            ';display:inline-block;border:1.5px solid #fff;box-shadow:0 0 0 1px rgba(138,104,31,0.45);margin-left:-4px;"></span>'
                        );
                    })
                    .join('');
                var wsDiv = document.createElement('div');
                wsDiv.className = 'pdp-mcq-wholesale-section';
                wsDiv.style.cssText =
                    'background:linear-gradient(135deg,#FFFDF8 0%,#FAF5E8 100%);border:1.5px solid #D4AF37;border-radius:12px;padding:10px 14px;color:#181512;margin:12px 0;box-shadow:0 2px 10px rgba(138,104,31,0.09);';
                wsDiv.innerHTML =
                    '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">' +
                    '<div style="display:inline-flex;align-items:center;gap:6px;background:linear-gradient(135deg,#181512 0%,#2A241E 100%);color:#FFE57F;border:1px solid #D4AF37;border-radius:999px;padding:4px 12px;font-size:11.5px;font-weight:800;letter-spacing:0.4px;">' +
                    '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#D4AF37" stroke-width="2.3"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>' +
                    '<span>MCQ ' +
                    wMcq +
                    ' ' +
                    mcqUnit +
                    '</span></div>' +
                    '<div style="font-size:11.5px;font-weight:700;color:#5A4210;">₹' +
                    Math.round(pPrice).toLocaleString('en-IN') +
                    ' / pc &bull; <strong style="color:#181512;">₹' +
                    mcqLotTotal.toLocaleString('en-IN') +
                    '</strong> set</div></div>' +
                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px;padding-top:7px;border-top:1px dashed rgba(212,175,55,0.45);">' +
                    '<div style="display:inline-flex;align-items:center;gap:8px;min-width:0;">' +
                    '<span style="display:inline-flex;align-items:center;padding-left:4px;">' +
                    mcqDotsHtml +
                    '</span>' +
                    '<span style="font-size:11px;color:#5A4210;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
                    (wsHasMultiSize
                        ? wMcq + ' pcs (' + Math.max(1, pColors.length) + ' shades)'
                        : wMcq + ' assorted shades') +
                    '</span></div>' +
                    '<button type="button" id="pdpMcqToggleBtn" onclick="window.togglePdpMcqShades && window.togglePdpMcqShades()" style="border:1px solid #D4AF37;background:#fff;color:#5A4210;border-radius:999px;padding:3px 10px;font-size:10.5px;font-weight:700;cursor:pointer;white-space:nowrap;">View Shades &#9662;</button></div>' +
                    '<div id="pdpMcqShadesWrap" class="pdp-mcq-shades-grid" style="display:none;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:6px;margin-top:9px;">' +
                    wsVars
                        .map(function (wsv, wIdx) {
                            var cNm = wsv.color || wsv.color_name || 'Standard';
                            var sNm = wsv.size || wsv.size_name || 'Standard';
                            var cHex = resolvePdpColorHex(cNm, prod);
                            var cImg = String(wsv.image || '').trim();
                            var rCnt = Math.max(1, Number(wsv.mcq_ratio || 1));
                            var vStock = wsv.stock_qty == null ? Number(prod.stock_qty || 0) : Number(wsv.stock_qty);
                            var isIn = vStock > 0;
                            var showSize = wsHasMultiSize || (sNm && !/^standard$|^free\s*size$/i.test(sNm));
                            var swatchHtml = cImg
                                ? '<img src="' +
                                  escPdpHtml(cImg) +
                                  '" alt="' +
                                  escPdpHtml(cNm) +
                                  '" style="width:24px;height:24px;border-radius:5px;object-fit:cover;border:1px solid #D4AF37;flex-shrink:0;" />'
                                : '<span style="width:20px;height:20px;border-radius:50%;background:' +
                                  escPdpHtml(cHex) +
                                  ';display:inline-block;border:1.5px solid #fff;box-shadow:0 0 0 1px rgba(138,104,31,0.45);flex-shrink:0;"></span>';
                            return (
                                '<button type="button" class="pdp-mcq-shade-chip" data-mcq-img="' +
                                escPdpHtml(cImg) +
                                '" data-mcq-colour="' +
                                escPdpHtml(cNm) +
                                '" data-mcq-idx="' +
                                wIdx +
                                '" onclick="window.previewPdpMcqShade && window.previewPdpMcqShade(this)" style="display:flex;align-items:center;gap:6px;background:#FFFFFF;border:1px solid rgba(212,175,55,0.45);border-radius:8px;padding:5px 7px;font-size:10.5px;color:#181512;text-align:left;cursor:pointer;width:100%;">' +
                                swatchHtml +
                                '<span style="min-width:0;flex:1;line-height:1.2;">' +
                                '<strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:10.8px;color:#181512;">' +
                                escPdpHtml(cNm) +
                                '</strong>' +
                                '<span style="display:inline-flex;align-items:center;gap:3px;font-size:9.5px;color:#64748B;font-weight:600;">' +
                                '<span style="width:5.5px;height:5.5px;border-radius:50%;background:' +
                                (isIn ? '#16A34A' : '#DC2626') +
                                ';display:inline-block;"></span>' +
                                (showSize ? escPdpHtml(sNm) : isIn ? 'In Set' : 'Out') +
                                (rCnt > 1 ? ' &bull; ' + rCnt + 'x' : '') +
                                '</span></span></button>'
                            );
                        })
                        .join('') +
                    '</div><input type="hidden" name="pdp_selected_type" id="pdpSelectedType" value="single_piece_mcq" />';
                frag.appendChild(wsDiv);
                window.togglePdpMcqShades = function () {
                    var wrap = document.getElementById('pdpMcqShadesWrap');
                    var tBtn = document.getElementById('pdpMcqToggleBtn');
                    if (!wrap) return;
                    var open = wrap.style.display !== 'grid';
                    wrap.style.display = open ? 'grid' : 'none';
                    if (tBtn) tBtn.innerHTML = open ? 'Hide Shades &#9652;' : 'View Shades &#9662;';
                };
                window.previewPdpMcqShade = function (btnEl) {
                    if (!btnEl) return;
                    document.querySelectorAll('.pdp-mcq-shade-chip').forEach(function (b) {
                        b.style.borderColor = 'rgba(212,175,55,0.5)';
                        b.style.boxShadow = 'none';
                        b.style.background = '#FFFFFF';
                    });
                    btnEl.style.borderColor = '#8A681F';
                    btnEl.style.boxShadow = '0 0 0 2px rgba(212,175,55,0.32)';
                    btnEl.style.background = '#FFFDF5';
                    var targetImg = String(btnEl.getAttribute('data-mcq-img') || '').trim();
                    if (targetImg && typeof window.goToSlide === 'function') {
                        var canonTarget =
                            (window._pdpImgCanonicalMap && window._pdpImgCanonicalMap[pdpNormMediaKey(targetImg)]) || targetImg;
                        var tKey = pdpNormMediaKey(canonTarget);
                        var imgs = document.querySelectorAll('#pdpSliderTrack .pdp-slide img, .pdp-gallery-track img, .pdp-gallery-slide img');
                        var foundIdx = -1;
                        for (var gi = 0; gi < imgs.length; gi++) {
                            var s = String(imgs[gi].getAttribute('src') || '');
                            var sKey = pdpNormMediaKey(s);
                            if (s && (sKey === tKey || s === canonTarget || s.indexOf(canonTarget) !== -1 || canonTarget.indexOf(s) !== -1)) {
                                foundIdx = gi;
                                break;
                            }
                        }
                        if (foundIdx >= 0) {
                            window.goToSlide(foundIdx);
                        } else if (imgs[0]) {
                            imgs[0].setAttribute('src', canonTarget);
                            window.goToSlide(0);
                        }
                    }
                    var selColor = btnEl.getAttribute('data-mcq-colour') || '';
                    if (selColor && typeof window.showToast === 'function' && targetImg) {
                        window.showToast('Previewing ' + selColor + ' shade', 'info');
                    }
                };
            } else {
                // Color, Size & Quantity live exclusively inside the footer Action Sheet popup
                // so the product body stays clean with zero duplicate controls.
            }
            detailsCol.insertBefore(frag, actionsEl);

            var waNum = window.pdpWhatsAppNumber || '917046363528';
            var mobBar = document.getElementById('pdpMobileBar');
            var mobAtcBtn = document.getElementById('pdpMobAtcBtn');
            var mobBuyBtn = document.getElementById('pdpMobBuyBtn');
            var mobAtcLabel = document.getElementById('pdpMobAtcLabel');
            var mobBuyLabel = document.getElementById('pdpMobBuyLabel');
            if (mobBar) {
                mobBar.classList.toggle('is-hidden-for-gate', !isPurchasable);
            }
            if (mobAtcBtn && mobBuyBtn) {
                var atcText = isFullSet ? 'Add Full Set To Bag' : isWholesale ? 'Add MCQ (' + wMcq + ' Pcs)' : 'Add To Bag';
                var buyText = isFullSet ? 'Buy Full Set Now' : isWholesale ? 'Buy MCQ (' + wMcq + ' Pcs)' : 'Buy Now';
                if (!inStock) {
                    mobAtcBtn.disabled = true;
                    mobBuyBtn.disabled = true;
                    if (mobAtcLabel) mobAtcLabel.textContent = 'OUT OF STOCK';
                    if (mobBuyLabel) mobBuyLabel.textContent = 'UNAVAILABLE';
                } else {
                    mobAtcBtn.disabled = false;
                    mobBuyBtn.disabled = false;
                    if (mobAtcLabel) mobAtcLabel.textContent = atcText.toUpperCase();
                    if (mobBuyLabel) mobBuyLabel.textContent = buyText.toUpperCase();
                }
            }

            if (!isPurchasable) {
                actionsEl.innerHTML =
                    '<a class="pdp-wa-order-btn dt-btn dt-btn-emerald" style="text-decoration:none;" target="_blank" rel="noopener" href="https://api.whatsapp.com/send?phone=' +
                    encodeURIComponent(waNum) +
                    '&text=' +
                    encodeURIComponent(
                        'Hi, I would like to apply for B2B Trade access for ' +
                            pName +
                            (pSku ? ' (SKU: ' + pSku + ')' : '') +
                            '.'
                    ) +
                    '"><svg viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg><span>Request Trade Access on WhatsApp</span></a>';
            } else if (!inStock) {
                actionsEl.innerHTML =
                    '<div class="pdp-oos-note" style="background:#FEF2F2;border:1px solid #FECACA;color:#991B1B;border-radius:10px;padding:12px 14px;font-size:0.82rem;font-weight:600;line-height:1.5;">This product is out of stock. Subscribe for an instant restock alert or message us on WhatsApp.</div>' +
                    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">' +
                    '<input type="text" id="pdpStockAlertContact" placeholder="10-digit WhatsApp or Email" style="flex:1;min-width:190px;height:40px;padding:0 12px;border:1.5px solid #D4AF37;border-radius:8px;font-size:0.84rem;" />' +
                    '<button type="button" id="pdpStockAlertBtn" class="dt-btn dt-btn-gold" style="height:40px;padding:0 16px;font-size:0.82rem;font-weight:800;border-radius:8px;cursor:pointer;" onclick="window.dtSubmitStockAlert(' +
                    Number(prod.id) +
                    ')">Notify Me</button></div>' +
                    '<div id="pdpStockAlertStatus" style="font-size:0.78rem;margin-top:6px;"></div>' +
                    '<a class="pdp-wa-order-btn dt-btn dt-btn-emerald" style="text-decoration:none;margin-top:8px;" target="_blank" rel="noopener" href="https://api.whatsapp.com/send?phone=' +
                    encodeURIComponent(waNum) +
                    '&text=' +
                    encodeURIComponent(
                        'Hi, is ' + pName + (pSku ? ' (SKU: ' + pSku + ')' : '') + ' coming back in stock?'
                    ) +
                    '"><svg viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg><span>Ask about restock on WhatsApp</span></a>';
            } else {
                // Keep only Instant Order via WhatsApp in the body.
                // Add To Bag & Buy Now live exclusively in the sticky footer bar and open the interactive option popup.
                actionsEl.innerHTML =
                    '<button type="button" class="pdp-wa-order-btn dt-btn dt-btn-emerald" onclick="openPdpWhatsAppOrderModal()" aria-label="Instant Order via WhatsApp">' +
                    '<svg viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>' +
                    '<span>Instant Order via WhatsApp</span></button>';
            }
        }

        // 6. Accordion Details & Specs Grid
        var detWrap = document.querySelector('.pdp-myntra-details-wrap');
        if (detWrap) {
            var designLines = [];
            if (pDesc) designLines.push(pDesc);
            [
                ['Fabric', pFabric],
                ['Weave', prod.weave],
                ['Zari', prod.zari_type],
                ['Pallu', prod.pallu_style],
                ['Blouse piece', prod.blouse_piece],
                ['Occasion', prod.occasion],
            ].forEach(function (pair) {
                var val = String(pair[1] || '').trim();
                if (val) designLines.push(pair[0] + ': ' + val);
            });
            var sizeFitLines = [];
            if (pSizes.length > 0) sizeFitLines.push('Available sizes: ' + pSizes.join(', '));
            if (pColors.length > 0) sizeFitLines.push('Available colours: ' + pColors.join(', '));
            var matLines = pFabric ? ['Fabric: ' + pFabric] : [];

            var formatPdpRichLine = function (raw) {
                var text = String(raw || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
                var safe = escPdpHtml(text);
                safe = safe.replace(
                    /\s+(?=(?:FABRIC|SAREE\s+LENGTH|BLOUSE\s+PIECE|BLOUSE|LENGTH|WIDTH|WEIGHT|WORK|WEAVE|ZARI|PALLU|BORDER|SIZE|COLOU?RS?|OCCASION|WASH\s+CARE|CARE|RATE|PRICE|NOTE|QUALITY)\s*[:\-])/gi,
                    '\n'
                );
                safe = safe.replace(
                    /(^|\n)(\s*(?:FABRIC|SAREE\s+LENGTH|BLOUSE\s+PIECE|BLOUSE|LENGTH|WIDTH|WEIGHT|WORK|WEAVE|ZARI|PALLU|BORDER|SIZE|COLOU?RS?|OCCASION|WASH\s+CARE|CARE|RATE|PRICE|NOTE|QUALITY)\s*[:\-])/gi,
                    '$1<strong class="pd-desc-key">$2</strong>'
                );
                return safe.replace(/\n{2,}/g, '<span class="pd-desc-sep"></span>').replace(/\n/g, '<br>');
            };

            var detHtml = '';
            [
                ['Design Details', designLines],
                ['Size & Fit', sizeFitLines],
                ['Material & Care', matLines],
            ].forEach(function (sec) {
                if (sec[1].length === 0) return;
                detHtml +=
                    '<div class="pdp-myntra-section-block"><h4 class="pdp-myntra-heading">' +
                    escPdpHtml(sec[0]) +
                    '</h4><div class="pdp-myntra-list">' +
                    sec[1]
                        .map(function (ln, li) {
                            var isDescBody = sec[0] === 'Design Details' && li === 0 && ln === pDesc;
                            if (isDescBody) {
                                return '<div class="pdp-myntra-list-item pdp-desc-formatted">' + formatPdpRichLine(ln) + '</div>';
                            }
                            return '<div class="pdp-myntra-list-item">' + formatPdpRichLine(ln) + '</div>';
                        })
                        .join('') +
                    '</div></div>';
            });
            if (!detHtml) {
                detHtml =
                    '<div class="pdp-myntra-section-block"><div class="pdp-myntra-list"><div class="pdp-myntra-list-item">Detailed specifications have not been published for this product yet. Message us on WhatsApp and we will confirm them for you.</div></div></div>';
            }
            detWrap.innerHTML = detHtml;
        }

        var specGrid = document.querySelector('.pdp-myntra-spec-grid');
        if (specGrid) {
            var specs = [
                ['Category', pCat],
                ['Fabric', pFabric],
                ['Weave / Craft', prod.weave],
                ['Zari', prod.zari_type],
                ['Pallu', prod.pallu_style],
                ['Blouse Piece', prod.blouse_piece],
                ['Occasion', prod.occasion],
                ['Colours', pColors.join(', ')],
                ['Sizes', pSizes.join(', ')],
                ['SKU', pSku],
                [
                    'Availability',
                    inStock
                        ? Number(prod.stock_qty || 0) > 0
                            ? prod.stock_qty + ' in stock'
                            : 'In stock'
                        : 'Out of stock',
                ],
            ].filter(function (row) {
                return String(row[1] || '').trim() !== '';
            });
            specGrid.innerHTML = specs
                .map(function (row) {
                    return (
                        '<div class="pdp-myntra-spec-cell"><span class="pdp-myntra-spec-title">' +
                        escPdpHtml(row[0]) +
                        '</span><span class="pdp-myntra-spec-val">' +
                        escPdpHtml(row[1]) +
                        '</span></div>'
                    );
                })
                .join('');
        }

        // 7. WhatsApp Quick Checkout Modal Summary
        var waImg = document.getElementById('pdpWaModalImg');
        if (waImg) {
            waImg.src = pPoster;
            waImg.alt = pName;
        }
        var waName = document.querySelector('.pdp-wa-modal-name');
        if (waName) waName.textContent = pName;
        var waPrice = document.getElementById('pdpWaModalPrice');
        if (waPrice)
            waPrice.textContent = pPrice > 0 ? '₹' + Math.round(pPrice).toLocaleString('en-IN') : 'Price on request';

        // 8. Related Products Track ("You May Also Admire" — D1 scored & role-safe)
        var relSecEl = document.getElementById('pdpRelatedSection');
        var relTrackEl = document.getElementById('pdpRelTrack');
        if (relTrackEl) {
            var pdpRoleLow = String((window.DT_LOGGED_USER && window.DT_LOGGED_USER.role) || window.DT_USER_ROLE || '')
                .trim()
                .toLowerCase();
            var pdpTradeOk =
                pdpRoleLow === 'wholesale' ||
                pdpRoleLow === 'wholesaler' ||
                pdpRoleLow === 'retailer' ||
                pdpRoleLow === 'admin' ||
                Boolean(window.isWholesaleUser);
            var curCat = String(prod.category_name || prod.category || '').trim().toLowerCase();
            var curSub = String(prod.subcategory || '').trim().toLowerCase();
            var curFab = String(prod.fabric || '').trim().toLowerCase();
            var curOcc = String(prod.occasion || '').trim().toLowerCase();
            var curPrice = Number(prod.effective_price ?? prod.price ?? 0);

            if (!window.dtPdpRelSeed) {
                window.dtPdpRelSeed = (((Date.now() & 0xfffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 1;
            }
            var pdpRelJitter = function (id) {
                var x = (Number(window.dtPdpRelSeed || 1) ^ (Number(id || 0) * 2654435761)) >>> 0;
                x ^= x << 13;
                x ^= x >>> 17;
                x ^= x << 5;
                return (x >>> 0) / 4294967296;
            };
            var relPool =
                Array.isArray(prod.recommendations) && prod.recommendations.length > 0
                    ? prod.recommendations
                          .filter(function (it) {
                              if (!it || Number(it.id) === Number(prod.id)) return false;
                              if (String(it.status || '').toLowerCase() === 'draft') return false;
                              if (!pdpTradeOk && String(it.selling_type || '').toLowerCase() === 'full_set') return false;
                              return true;
                          })
                          .slice()
                          .sort(function (a, b) {
                              var cA = curCat && String(a.category_name || a.category || '').trim().toLowerCase() === curCat ? 10 : 0;
                              var cB = curCat && String(b.category_name || b.category || '').trim().toLowerCase() === curCat ? 10 : 0;
                              return (cB + pdpRelJitter(b.id) * 2.5) - (cA + pdpRelJitter(a.id) * 2.5);
                          })
                    : (Array.isArray(window.allProducts) ? window.allProducts : [])
                          .filter(function (it) {
                              if (!it || Number(it.id) === Number(prod.id)) return false;
                              if (String(it.status || '').toLowerCase() === 'draft') return false;
                              if (!pdpTradeOk && String(it.selling_type || '').toLowerCase() === 'full_set') return false;
                              return true;
                          })
                          .map(function (it) {
                              var sc = 0;
                              var rc = String(it.category_name || it.category || '').trim().toLowerCase();
                              var rs = String(it.subcategory || '').trim().toLowerCase();
                              var rf = String(it.fabric || '').trim().toLowerCase();
                              var ro = String(it.occasion || '').trim().toLowerCase();
                              var rp = Number(it.effective_price ?? it.price ?? 0);
                              if (curCat && rc && rc === curCat) sc += 10;
                              if (curSub && rs && rs === curSub) sc += 6;
                              if (curOcc && ro && ro === curOcc) sc += 5;
                              if (curFab && rf && (rf === curFab || rf.indexOf(curFab) !== -1 || curFab.indexOf(rf) !== -1))
                                  sc += 4;
                              if (curPrice > 0 && rp > 0 && Math.abs(rp - curPrice) / curPrice <= 0.4) sc += 3;
                              if (it.has_video || (Array.isArray(it.videos) && it.videos.length > 0)) sc += 2;
                              if (it.is_featured) sc += 2;
                              if (it.is_bestseller) sc += 2;
                              if (it.is_new_arrival) sc += 2;
                              if (Number(it.discount || 0) > 0) sc += 1;
                              if (it.in_stock !== false) sc += 2;
                              return { it: it, sc: sc + pdpRelJitter(it.id) * 2.5 };
                          })
                          .sort(function (a, b) {
                              return b.sc - a.sc || Number(b.it.id) - Number(a.it.id);
                          })
                          .slice(0, 10)
                          .map(function (x) {
                              return x.it;
                          });

            if (relPool.length > 0) {
                if (relSecEl) relSecEl.style.display = '';
                relTrackEl.innerHTML = relPool
                    .map(function (rel) {
                        var rName = String(rel.name || rel.title || 'Untitled product');
                        var rImg = String(rel.primary_image || rel.image || pNoImage) || pNoImage;
                        var rPrice = Number(rel.effective_price ?? rel.price ?? 0);
                        var rMrp = Number(rel.old_price || rel.mrp || 0);
                        var rDisc =
                            rMrp > rPrice && rPrice > 0
                                ? Math.round(((rMrp - rPrice) / rMrp) * 100)
                                : Number(rel.discount || 0);
                        var rCat = String(rel.category_name || rel.category || '').trim() || 'ETHNIC WEAR';
                        var rNew =
                            Number(rel.is_new_arrival || 0) === 1 ||
                            rel.is_new_arrival === true ||
                            /new/i.test(String(rel.badge || ''));
                        var rLow = rel.stock_qty !== undefined && Number(rel.stock_qty) > 0 && Number(rel.stock_qty) <= 5;
                        var rAvailLbl = rel.in_stock === false ? 'Pre-Order' : rNew ? 'New Arrival' : rLow ? 'Low Stock' : 'In Stock';
                        var rHasVid = Boolean(rel.has_video || (Array.isArray(rel.videos) && rel.videos.length > 0));
                        return (
                            '<a href="/product.php?id=' +
                            Number(rel.id) +
                            '" class="pdp-rel-card" data-product-id="' +
                            Number(rel.id) +
                            '">' +
                            '<div class="pdp-rel-img-wrap">' +
                            (rDisc > 0 ? '<span class="dt-card-off-ribbon">' + rDisc + '% OFF</span>' : '') +
                            '<div class="pdp-rel-avail-tag"><span class="pdp-rel-avail-dot"></span><span>' +
                            escPdpHtml(rAvailLbl) +
                            (rHasVid ? ' • Reel' : '') +
                            '</span></div>' +
                            '<img src="' +
                            escPdpHtml(rImg) +
                            '" alt="' +
                            escPdpHtml(rName) +
                            '" loading="lazy" decoding="async" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" /></div>' +
                            '<div class="pdp-rel-body">' +
                            '<h3 class="pdp-rel-title">' +
                            escPdpHtml(rName) +
                            '</h3>' +
                            '<div class="pdp-rel-price-row"><span class="pdp-rel-price">' +
                            (rPrice > 0 ? '₹' + Math.round(rPrice).toLocaleString('en-IN') : 'Price on request') +
                            '</span>' +
                            (rMrp > rPrice && rPrice > 0
                                ? '<span class="pdp-rel-mrp">₹' + Math.round(rMrp).toLocaleString('en-IN') + '</span>'
                                : '') +
                            '</div></div></a>'
                        );
                    })
                    .join('');
                if (typeof window.rebuildRelDots === 'function') window.rebuildRelDots();
            } else if (relSecEl) {
                relSecEl.style.display = 'none';
            }
        }

        if (typeof window.syncPdpWishlistButton === 'function') window.syncPdpWishlistButton();
        if (document.getElementById('pdpActionSheetModal')?.classList.contains('open')) {
            renderPdpActionSheetBody();
            syncAvailableSizesForColor((Array.isArray(prod.colors) && prod.colors[0]) || '');
        }
    }
    window.hydratePdpDomFromProduct = hydratePdpDomFromProduct;

    // ═══ Interactive Option Selection Bottom-Sheet / Popup (Color / Size / Qty) ═══
    var pdpSheetMode = 'cart';

    function renderPdpActionSheetBody() {
        var prod = currentProduct;
        var bodyEl = document.getElementById('pdpSheetBody');
        if (!prod || !prod.id || !bodyEl) return;

        var isWholesale = !!window.isWholesaleUser;
        var isFullSet = (prod.selling_type || '') === 'full_set';
        var pVariants = Array.isArray(prod.variants) ? prod.variants : [];
        var pColors = (Array.isArray(prod.colors) ? prod.colors : []).filter(function (c) {
            return String(c || '').trim() !== '';
        });
        var pSizes = (Array.isArray(prod.size) ? prod.size : []).filter(function (s) {
            return String(s || '').trim() !== '';
        });
        if (pColors.length === 0 && pVariants.length > 0) {
            pVariants.forEach(function (v) {
                var c = String(v.color || v.color_name || '').trim();
                if (c && pColors.indexOf(c) === -1) pColors.push(c);
            });
        }
        if (pSizes.length === 0 && pVariants.length > 0) {
            pVariants.forEach(function (v) {
                var s = String(v.size || v.size_name || '').trim();
                if (s && pSizes.indexOf(s) === -1) pSizes.push(s);
            });
        }

        var fullSetPieces = Math.max(1, Number(prod.full_set_pieces || pVariants.length || 1));
        var wMcq = Math.max(1, parseInt(prod.wholesaler_mcq || window.wholesalerMcq, 10) || 1);
        var pPrice = Number(prod.effective_price ?? prod.price ?? 0);

        // Remember user's MANUAL choice when reopening sheet; NEVER auto-select when multiple options exist
        var prevColorBtn = bodyEl.querySelector('.pdp-color-btn.active');
        var prevSizeBtn = bodyEl.querySelector('.pdp-size-btn.active');
        var rememberedColor = prevColorBtn
            ? prevColorBtn.dataset.color || ''
            : window._pdpManualColorPicked &&
                pColors.some(function (c) {
                    return String(c).toLowerCase() === String(window._pdpManualColorPicked).toLowerCase();
                }) &&
                isPdpColorInStock(window._pdpManualColorPicked, prod)
              ? window._pdpManualColorPicked
              : '';
        var rememberedSize = prevSizeBtn
            ? prevSizeBtn.dataset.size || ''
            : window._pdpManualSizePicked &&
                pSizes.some(function (s) {
                    return String(s).toLowerCase() === String(window._pdpManualSizePicked).toLowerCase();
                })
              ? window._pdpManualSizePicked
              : '';
        // Only auto-pick if there is literally 1 option
        var initialColor =
            rememberedColor || (pColors.length === 1 && isPdpColorInStock(pColors[0], prod) ? pColors[0] : '');
        var initialSize = rememberedSize || (pSizes.length === 1 ? pSizes[0] : '');

        var html = '';

        if (isFullSet) {
            var fsList = Array.isArray(prod.full_set_variants) && prod.full_set_variants.length > 0 ? prod.full_set_variants : pVariants;
            html +=
                '<div class="pdp-sheet-set-box">' +
                '<div class="pdp-sheet-set-title">B2B Trade Full Set (' +
                fullSetPieces +
                ' Pieces)</div>' +
                '<div class="pdp-sheet-set-sub">All configured Color &times; Size pieces included &bull; ₹' +
                Math.round(pPrice * fullSetPieces).toLocaleString('en-IN') +
                ' / set (₹' +
                Math.round(pPrice).toLocaleString('en-IN') +
                ' / pc)</div>' +
                '<div class="pdp-sheet-set-grid">' +
                fsList
                    .map(function (fsv) {
                        var cNm = fsv.color || fsv.color_name || 'Standard';
                        var sNm = fsv.size || fsv.size_name || 'Standard';
                        return (
                            '<div class="pdp-sheet-set-chip">' +
                            '<span style="width:9px;height:9px;border-radius:50%;background:' +
                            escPdpHtml(resolvePdpColorHex(cNm, prod)) +
                            ';border:1px solid #fff;flex-shrink:0;"></span>' +
                            '<strong style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
                            escPdpHtml(cNm) +
                            '</strong><span style="color:#D4AF37;">/</span><span>' +
                            escPdpHtml(sNm) +
                            '</span></div>'
                        );
                    })
                    .join('') +
                '</div></div>';
        } else if (isWholesale) {
            var wsVars = pVariants.slice();
            if (wsVars.length === 0 && (pColors.length > 0 || pSizes.length > 0)) {
                (pColors.length ? pColors : ['Standard']).forEach(function (c) {
                    (pSizes.length ? pSizes : ['Free Size']).forEach(function (s) {
                        wsVars.push({ color: c, size: s });
                    });
                });
            }
            html +=
                '<div class="pdp-sheet-set-box">' +
                '<div class="pdp-sheet-set-title">MCQ ' +
                wMcq +
                (wMcq === 1 ? ' Piece' : ' Pieces') +
                '</div>' +
                '<div class="pdp-sheet-set-sub">₹' +
                Math.round(pPrice).toLocaleString('en-IN') +
                ' / pc &bull; ₹' +
                Math.round(pPrice * wMcq).toLocaleString('en-IN') +
                ' set</div>' +
                '<div class="pdp-sheet-set-grid">' +
                wsVars
                    .map(function (wsv) {
                        var cNm = wsv.color || wsv.color_name || 'Standard';
                        var sNm = wsv.size || wsv.size_name || 'Standard';
                        var cImg = String(wsv.image || '').trim();
                        var dot = cImg
                            ? '<img src="' + escPdpHtml(cImg) + '" alt="" style="width:16px;height:16px;border-radius:4px;object-fit:cover;border:1px solid #D4AF37;flex-shrink:0;" />'
                            : '<span style="width:9px;height:9px;border-radius:50%;background:' +
                              escPdpHtml(resolvePdpColorHex(cNm, prod)) +
                              ';border:1px solid #fff;flex-shrink:0;"></span>';
                        return (
                            '<div class="pdp-sheet-set-chip">' +
                            dot +
                            '<strong style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
                            escPdpHtml(cNm) +
                            '</strong>' +
                            (sNm && !/^standard$|^free\s*size$/i.test(sNm)
                                ? '<span style="color:#D4AF37;">/</span><span>' + escPdpHtml(sNm) + '</span>'
                                : '') +
                            '</div>'
                        );
                    })
                    .join('') +
                '</div></div>';
        } else {
            if (pColors.length > 0) {
                var hasAnyColorPhoto = pColors.some(function (c) {
                    return Boolean(resolvePdpColorImage(c, prod));
                });
                html +=
                    '<div>' +
                    '<div class="pdp-sheet-section-head">' +
                    '<span class="pdp-sheet-label">Select Color: <strong id="pdpSelectedColorName"' +
                    (initialColor ? '' : ' class="is-prompt"') +
                    '>' +
                    escPdpHtml(initialColor || 'Tap to choose') +
                    '</strong></span></div>' +
                    '<div class="pdp-sheet-swatches' +
                    (hasAnyColorPhoto ? ' pdp-sheet-swatches--photos' : '') +
                    '" id="pdpColorSwatches">' +
                    pColors
                        .map(function (c) {
                            var inStk = isPdpColorInStock(c, prod);
                            var isAct =
                                inStk && initialColor && String(c).toLowerCase() === String(initialColor).toLowerCase();
                            var cImg = resolvePdpColorImage(c, prod);
                            var oosCls = inStk ? '' : ' is-oos';
                            var oosTitle = inStk ? c : c + ' (Out of stock)';
                            if (cImg) {
                                return (
                                    '<button type="button" class="pdp-color-btn pdp-color-photo-btn' +
                                    (isAct ? ' active' : '') +
                                    oosCls +
                                    '" data-color="' +
                                    escPdpHtml(c) +
                                    '" data-color-img="' +
                                    escPdpHtml(cImg) +
                                    '" title="' +
                                    escPdpHtml(oosTitle) +
                                    '" aria-label="' +
                                    escPdpHtml(oosTitle) +
                                    '" aria-disabled="' +
                                    (inStk ? 'false' : 'true') +
                                    '" onclick="selectPdpColor(this)">' +
                                    '<span class="pdp-color-photo-frame">' +
                                    '<img src="' +
                                    escPdpHtml(cImg) +
                                    '" alt="' +
                                    escPdpHtml(c) +
                                    '" class="pdp-color-photo-img" loading="lazy" />' +
                                    (inStk
                                        ? '<span class="pdp-color-photo-check" aria-hidden="true">&#10003;</span>'
                                        : '<span class="pdp-color-oos-tag" aria-hidden="true">OUT</span>') +
                                    '</span>' +
                                    '<span class="pdp-color-photo-name">' +
                                    escPdpHtml(c) +
                                    '</span>' +
                                    '</button>'
                                );
                            }
                            return (
                                '<button type="button" class="pdp-color-btn' +
                                (isAct ? ' active' : '') +
                                oosCls +
                                '" data-color="' +
                                escPdpHtml(c) +
                                '" style="background-color:' +
                                escPdpHtml(resolvePdpColorHex(c, prod)) +
                                ';" title="' +
                                escPdpHtml(oosTitle) +
                                '" aria-label="' +
                                escPdpHtml(oosTitle) +
                                '" aria-disabled="' +
                                (inStk ? 'false' : 'true') +
                                '" onclick="selectPdpColor(this)"><span class="pdp-color-inner-dot"></span></button>'
                            );
                        })
                        .join('') +
                    '</div></div>';
            }
            if (pSizes.length > 0) {
                html +=
                    '<div>' +
                    '<div class="pdp-sheet-section-head">' +
                    '<span class="pdp-sheet-label">Select Size' +
                    (pSizes.length > 1
                        ? ': <strong id="pdpSelectedSizeName"' +
                          (initialSize ? '' : ' class="is-prompt"') +
                          '>' +
                          escPdpHtml(initialSize || 'Choose size') +
                          '</strong>'
                        : '') +
                    '</span>' +
                    '<button type="button" class="pdp-sheet-size-chart-btn" onclick="openSizeGuideModal()">' +
                    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21.3 8.7 8.7 21.3c-1 1-2.6 1-3.6 0l-2.4-2.4c-1-1-1-2.6 0-3.6L15.3 2.7c1-1 2.6-1 3.6 0l2.4 2.4c1 1 1 2.6 0 3.6Z"></path></svg>' +
                    '<span>Size Chart</span></button></div>' +
                    '<div class="pdp-sheet-sizes" id="pdpSizeGrid">' +
                    pSizes
                        .map(function (s) {
                            var isAct = initialSize && String(s).toLowerCase() === String(initialSize).toLowerCase();
                            return (
                                '<button type="button" class="pdp-size-btn ' +
                                (isAct ? 'active' : '') +
                                '" data-size="' +
                                escPdpHtml(s) +
                                '" onclick="selectPdpSize(this)">' +
                                escPdpHtml(s) +
                                '</button>'
                            );
                        })
                        .join('') +
                    '</div></div>';
            }
        }

        // Quantity selector (always shown in popup)
        var qtyLabel = isFullSet ? 'Quantity (Sets)' : isWholesale ? 'Quantity (Pieces)' : 'Quantity';
        var qtyHint = isFullSet
            ? currentQty * fullSetPieces + ' physical pieces'
            : isWholesale
              ? currentQty + ' pcs (' + Math.max(1, Math.floor(currentQty / wMcq)) + ' MCQ)'
              : Number(prod.stock_qty || 0) > 0
                ? Number(prod.stock_qty) + ' in stock'
                : 'Ready to ship';
        html +=
            '<div class="pdp-sheet-qty-row">' +
            '<div class="pdp-sheet-qty-meta">' +
            '<span class="pdp-sheet-label">' +
            qtyLabel +
            '</span>' +
            '<span class="pdp-sheet-qty-hint" id="pdpTotalPiecesBadge">' +
            escPdpHtml(qtyHint) +
            '</span></div>' +
            '<div class="pdp-sheet-qty-ctrl">' +
            '<button type="button" aria-label="Decrease quantity" onclick="updatePdpQty(-1)">−</button>' +
            '<span id="pdpQtyVal">' +
            currentQty +
            '</span>' +
            '<button type="button" aria-label="Increase quantity" onclick="updatePdpQty(1)">+</button>' +
            '</div></div>';

        bodyEl.innerHTML = html;

        if (!isFullSet && !isWholesale && pColors.length > 0 && pVariants.length > 0 && initialColor) {
            syncAvailableSizesForColor(initialColor);
        }
    }

    function syncPdpActionSheetState() {
        var modal = document.getElementById('pdpActionSheetModal');
        if (!modal || !currentProduct || !currentProduct.id) return;

        var prod = currentProduct;
        var sel = pdpSelection();
        var isWholesale = !!window.isWholesaleUser;
        var isFullSet = (prod.selling_type || '') === 'full_set';
        var wMcq = Math.max(1, parseInt(prod.wholesaler_mcq || window.wholesalerMcq, 10) || 1);
        var hasVariants = Array.isArray(prod.variants) && prod.variants.length > 0 && !isFullSet && !isWholesale;
        var needsChoice = !isFullSet && !isWholesale && (sel.needs_color || sel.needs_size);
        var variantMissing = hasVariants && !needsChoice && !sel.variant_id && (sel.color !== '' || sel.size !== '');
        var stk = Number(sel.stock !== undefined ? sel.stock : prod.stock_qty || 0);
        var inStockFlag = needsChoice ? prod.in_stock !== false : prod.in_stock !== false && stk > 0 && !variantMissing;
        var pColors = getPdpEffectiveColorList(prod);
        var availColorsCount = pColors.filter(function (c) {
            return isPdpColorInStock(c, prod);
        }).length;

        var thumbEl = document.getElementById('pdpSheetThumb');
        if (thumbEl) {
            var activeColorImg = sel && sel.color ? resolvePdpColorImage(sel.color, prod) : '';
            thumbEl.src =
                (sel && sel.image) ||
                activeColorImg ||
                prod.primary_image ||
                prod.image ||
                '/assets/images/no-image.svg';
            thumbEl.alt = prod.name || 'Product';
        }
        var titleEl = document.getElementById('pdpSheetTitle');
        if (titleEl) titleEl.textContent = prod.name || 'Select Options';

        var unitPrice = Number(sel.price || prod.effective_price || prod.price || 0);
        var mrp = prod.show_sale === false ? 0 : Number(prod.old_price || 0);
        var priceEl = document.getElementById('pdpSheetPrice');
        var mrpEl = document.getElementById('pdpSheetMrp');
        var discEl = document.getElementById('pdpSheetDisc');
        var skuEl = document.getElementById('pdpSheetSku');
        var stockEl = document.getElementById('pdpSheetStock');
        var errEl = document.getElementById('pdpSheetError');

        if (priceEl) {
            priceEl.textContent =
                unitPrice > 0 ? '₹' + Math.round(unitPrice).toLocaleString('en-IN') + (isFullSet || isWholesale ? ' / pc' : '') : 'Price on request';
        }
        if (mrpEl) {
            if (mrp > unitPrice && unitPrice > 0) {
                mrpEl.style.display = '';
                mrpEl.textContent = '₹' + Math.round(mrp).toLocaleString('en-IN');
            } else {
                mrpEl.style.display = 'none';
            }
        }
        if (discEl) {
            if (mrp > unitPrice && unitPrice > 0) {
                discEl.style.display = '';
                discEl.textContent = Math.round(((mrp - unitPrice) / mrp) * 100) + '% OFF';
            } else {
                discEl.style.display = 'none';
            }
        }
        if (skuEl) {
            var dispSku = needsChoice ? prod.sku || '' : sel.sku || prod.sku || '';
            if (dispSku) {
                skuEl.style.display = '';
                skuEl.textContent = 'SKU: ' + dispSku;
            } else {
                skuEl.style.display = 'none';
            }
        }
        if (stockEl) {
            if (needsChoice) {
                stockEl.className = 'pdp-sheet-stock neutral';
                stockEl.textContent =
                    sel.needs_color && pColors.length > 0
                        ? availColorsCount + ' of ' + pColors.length + ' Colors Available'
                        : 'Select Size to Continue';
            } else if (variantMissing) {
                stockEl.className = 'pdp-sheet-stock bad';
                stockEl.textContent = 'Unavailable Combination';
            } else if (!inStockFlag) {
                stockEl.className = 'pdp-sheet-stock bad';
                stockEl.textContent = 'Out of Stock';
            } else {
                stockEl.className = 'pdp-sheet-stock ok';
                stockEl.textContent = stk > 0 && !isFullSet ? 'In Stock (' + stk + ' pcs)' : 'In Stock & Ready';
            }
        }

        // Update total row
        var fPieces = Math.max(1, Number(sel.full_set_pieces || prod.full_set_pieces || 1));
        var totalUnits = isFullSet ? currentQty * fPieces : currentQty;
        var totalPrice = Math.round(unitPrice * totalUnits);
        var totalLabelEl = document.getElementById('pdpSheetTotalLabel');
        var totalValEl = document.getElementById('pdpSheetTotalVal');
        if (totalLabelEl) {
            if (isFullSet) {
                totalLabelEl.textContent = 'Total (' + currentQty + (currentQty === 1 ? ' Set' : ' Sets') + ' • ' + totalUnits + ' pcs)';
            } else if (isWholesale) {
                var lots = Math.max(1, Math.floor(currentQty / wMcq));
                totalLabelEl.textContent = 'Total (' + currentQty + ' pcs • ' + lots + ' MCQ)';
            } else {
                totalLabelEl.textContent = 'Total (' + currentQty + (currentQty === 1 ? ' pc' : ' pcs') + ')';
            }
        }
        if (totalValEl) {
            totalValEl.textContent = totalPrice > 0 ? '₹' + totalPrice.toLocaleString('en-IN') : '₹0';
        }

        // Update hint inside qty row when non-trade single piece variant changes
        var hintEl = document.getElementById('pdpTotalPiecesBadge');
        if (hintEl && !isFullSet && !isWholesale) {
            hintEl.textContent = needsChoice
                ? sel.needs_color
                    ? 'Select a color first'
                    : 'Select a size first'
                : variantMissing
                  ? 'Choose another size'
                  : stk > 0
                    ? stk + ' in stock'
                    : 'Out of stock';
        }

        // Confirm CTA
        var confirmBtn = document.getElementById('pdpSheetConfirmBtn');
        var confirmLabel = document.getElementById('pdpSheetConfirmLabel');
        var blocked = (!needsChoice && !inStockFlag) || prod.is_purchasable === false;
        if (confirmBtn) {
            confirmBtn.classList.toggle('mode-cart', pdpSheetMode !== 'buy');
            confirmBtn.classList.toggle('mode-buy', pdpSheetMode === 'buy');
            confirmBtn.classList.toggle('is-needs-choice', needsChoice);
            confirmBtn.disabled = blocked;
        }
        if (confirmLabel) {
            var baseCta = needsChoice
                ? sel.needs_color && sel.needs_size
                    ? 'SELECT COLOR & SIZE'
                    : sel.needs_color
                      ? pdpSheetMode === 'buy'
                          ? 'SELECT COLOR TO BUY'
                          : 'SELECT COLOR TO ADD'
                      : pdpSheetMode === 'buy'
                        ? 'SELECT SIZE TO BUY'
                        : 'SELECT SIZE TO ADD'
                : pdpSheetMode === 'buy'
                  ? isFullSet
                      ? 'BUY FULL SET NOW'
                      : isWholesale
                        ? 'BUY MCQ (' + wMcq + ' PCS)'
                        : 'BUY NOW'
                  : isFullSet
                    ? 'ADD FULL SET TO BAG'
                    : isWholesale
                      ? 'ADD MCQ (' + wMcq + ' PCS)'
                      : 'ADD TO BAG';
            confirmLabel.textContent = blocked
                ? variantMissing
                    ? 'COMBINATION UNAVAILABLE'
                    : 'OUT OF STOCK'
                : needsChoice
                  ? baseCta
                  : baseCta + (totalPrice > 0 ? ' • ₹' + totalPrice.toLocaleString('en-IN') : '');
        }
        if (errEl) {
            errEl.style.display = 'none';
            errEl.textContent = '';
        }
    }
    window.syncPdpActionSheetState = syncPdpActionSheetState;

    window.openPdpActionSheet = function (mode) {
        var prod = currentProduct;
        if (!prod || !prod.id) return;
        if (prod.is_purchasable === false) {
            if (typeof window.showToast === 'function') {
                window.showToast('Please sign in with an approved trade account to order this Full Set.');
            }
            return;
        }
        var hasActiveVarStock =
            Array.isArray(prod.variants) &&
            prod.variants.some(function (v) {
                return v && String(v.status || 'active').toLowerCase() === 'active' && Number(v.stock_qty || 0) > 0;
            });
        if (
            prod.in_stock === false ||
            (Number(prod.stock_qty || 0) <= 0 && !hasActiveVarStock && (prod.selling_type || '') !== 'full_set')
        ) {
            if (typeof window.showToast === 'function') {
                window.showToast('This product is currently out of stock.');
            }
            return;
        }
        pdpSheetMode = mode === 'buy' ? 'buy' : 'cart';
        var modal = document.getElementById('pdpActionSheetModal');
        if (!modal) {
            if (pdpSheetMode === 'buy' && typeof window.handlePdpBuyNow === 'function') window.handlePdpBuyNow();
            else if (typeof window.handlePdpAddToCart === 'function') window.handlePdpAddToCart();
            return;
        }
        renderPdpActionSheetBody();
        syncPdpActionSheetState();
        modal.classList.add('open');
        if (typeof window.syncPdpModalState === 'function') window.syncPdpModalState();
    };

    window.closePdpActionSheet = function () {
        var modal = document.getElementById('pdpActionSheetModal');
        if (modal) {
            modal.classList.remove('open');
            if (typeof window.syncPdpModalState === 'function') window.syncPdpModalState();
        }
    };

    window.confirmPdpActionSheet = function () {
        var prod = currentProduct;
        if (!prod || !prod.id) return;
        var sel = pdpSelection();
        var isWholesale = !!window.isWholesaleUser;
        var isFullSet = (prod.selling_type || '') === 'full_set';
        var wMcq = Math.max(1, parseInt(prod.wholesaler_mcq || window.wholesalerMcq, 10) || 1);
        var hasVariants = Array.isArray(prod.variants) && prod.variants.length > 0 && !isFullSet && !isWholesale;
        var needsChoice = !isFullSet && !isWholesale && (sel.needs_color || sel.needs_size);
        var variantMissing = hasVariants && !needsChoice && !sel.variant_id && (sel.color !== '' || sel.size !== '');
        var stk = Number(sel.stock !== undefined ? sel.stock : prod.stock_qty || 0);
        var errEl = document.getElementById('pdpSheetError');

        if (needsChoice) {
            if (errEl) {
                errEl.style.display = 'block';
                errEl.textContent =
                    sel.needs_color && sel.needs_size
                        ? 'Please select an available color and size to continue.'
                        : sel.needs_color
                          ? 'Please select an available color to continue.'
                          : 'Please select an available size to continue.';
            }
            shakePdpOptionGroup(
                sel.needs_color
                    ? document.getElementById('pdpColorSwatches')
                    : document.getElementById('pdpSizeGrid')
            );
            return;
        }

        if (variantMissing || prod.in_stock === false || stk <= 0) {
            if (errEl) {
                errEl.style.display = 'block';
                errEl.textContent = variantMissing
                    ? 'Please pick an available Color and Size combination.'
                    : 'This selection is currently out of stock.';
            }
            return;
        }

        window.closePdpActionSheet();
        if (pdpSheetMode === 'buy') {
            window.handlePdpBuyNow();
        } else {
            window.handlePdpAddToCart();
        }
    };

    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        var sizeOpen = document.getElementById('pdpSizeChartModal')?.classList.contains('open');
        if (sizeOpen) {
            if (typeof window.closeSizeGuideModal === 'function') window.closeSizeGuideModal();
            return;
        }
        var sheetOpen = document.getElementById('pdpActionSheetModal')?.classList.contains('open');
        if (sheetOpen) {
            window.closePdpActionSheet();
        }
    });

    if (typeof window.syncPdpWishlistButton === 'function') {
        window.syncPdpWishlistButton();
        window.addEventListener('storage', window.syncPdpWishlistButton);
    }

    if (window.currentProductData && window.currentProductData.id) {
        hydratePdpDomFromProduct(window.currentProductData);
    }

    function refreshLivePdpProduct() {
        var pid = Number((window.currentProductData && window.currentProductData.id) || 0);
        if (!pid || (window.currentProductData && window.currentProductData.is_purchasable === false)) return;
        fetch('/api/products.php?id=' + encodeURIComponent(pid), { cache: 'no-store', credentials: 'same-origin' })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .then(function (res) {
                if (res && res.success && res.product) {
                    if (Array.isArray(res.recommendations)) {
                        res.product.recommendations = res.recommendations;
                    }
                    hydratePdpDomFromProduct(res.product);
                }
            })
            .catch(function () {});
    }

    window.dtSubmitStockAlert = function (productId) {
        var contactEl = document.getElementById('pdpStockAlertContact');
        var statusEl = document.getElementById('pdpStockAlertStatus');
        var btnEl = document.getElementById('pdpStockAlertBtn');
        var rawContact = contactEl ? contactEl.value.trim() : '';
        var isEmail = rawContact.indexOf('@') !== -1;
        var payload = {
            action: 'subscribe',
            product_id: Number(productId) || 0,
            email: isEmail ? rawContact : '',
            phone: isEmail ? '' : rawContact,
            csrf_token: window.DT_CSRF_TOKEN || '',
        };
        var sel = pdpSelection();
        if (sel && sel.variant_id) payload.variant_id = Number(sel.variant_id);
        if (btnEl) btnEl.disabled = true;
        fetch('/api/stock_alerts.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-Token': window.DT_CSRF_TOKEN || '',
            },
            body: JSON.stringify(payload),
        })
            .then(function (r) {
                return r.json().catch(function () {
                    return { success: false, message: 'Server returned invalid response.' };
                });
            })
            .then(function (res) {
                if (statusEl) {
                    statusEl.style.color = res && res.success ? '#15803D' : '#991B1B';
                    statusEl.textContent = (res && res.message) || 'Unable to save stock alert.';
                }
            })
            .catch(function () {
                if (statusEl) {
                    statusEl.style.color = '#991B1B';
                    statusEl.textContent = 'Network error saving restock alert.';
                }
            })
            .finally(function () {
                if (btnEl) btnEl.disabled = false;
            });
    };

    window.addEventListener('dt:order-completed', refreshLivePdpProduct);
    setTimeout(function () {
        if (typeof window.loadPdpLiveReviews === 'function') window.loadPdpLiveReviews();
    }, 120);
    if (typeof BroadcastChannel !== 'undefined') {
        try {
            var pdpSyncCh = new BroadcastChannel('dt_catalog_live_sync');
            pdpSyncCh.onmessage = function () {
                refreshLivePdpProduct();
            };
        } catch {
            /* ignore */
        }
    }
})();

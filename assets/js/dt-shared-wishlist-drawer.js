/* ── Wishlist Controller with Smooth Auto-Slide & Touch/Mouse Drag ── */
(function() {
    function loadWishlist() {
        try {
            var raw = localStorage.getItem('dtbrands_wishlist');
            if (raw !== null) return JSON.parse(raw);
        } catch(e) {}
        return []; // Always start with empty wishlist for new visitors
    }

    function saveWishlist(list) {
        try {
            localStorage.setItem('dtbrands_wishlist', JSON.stringify(list));
        } catch(e) {}
        window.wishlistState = list;
        if (typeof window.updateGlobalBadges === 'function') window.updateGlobalBadges();
        if (typeof window.dtSyncBadges === 'function') window.dtSyncBadges('wish_render');
    }

    window.wishlistState = loadWishlist();

    var _wishRecRaf = 0;
    window.attachWishlistAutoSlider = function(track) {
        if (!track || track._wishlistAutoAttached) return;
        track._wishlistAutoAttached = true;

        var isPaused = false;
        var isDown = false;
        var startX = 0;
        var startScrollLeft = 0;
        var scrollSpeed = 0.6;

        function autoStep() {
            var modal = document.getElementById('wishlistDrawerModal');
            if (!modal || !modal.classList.contains('active') || !track.isConnected) {
                _wishRecRaf = 0;
                return;
            }
            if (!isPaused && !isDown) {
                track.scrollLeft += scrollSpeed;
                if (track.scrollLeft >= track.scrollWidth - track.clientWidth - 1) {
                    track.scrollLeft = 0;
                }
            }
            _wishRecRaf = requestAnimationFrame(autoStep);
        }
        track._startAuto = function() {
            if (_wishRecRaf) cancelAnimationFrame(_wishRecRaf);
            var modal = document.getElementById('wishlistDrawerModal');
            if (modal && modal.classList.contains('active')) {
                _wishRecRaf = requestAnimationFrame(autoStep);
            }
        };
        track._startAuto();

        /* Desktop Mouse Drag */
        track.addEventListener('mouseenter', function() { isPaused = true; });
        track.addEventListener('mouseleave', function() {
            if (!isDown) isPaused = false;
            isDown = false;
            track.classList.remove('active-drag');
        });

        track.addEventListener('mousedown', function(e) {
            isDown = true;
            isPaused = true;
            track.classList.add('active-drag');
            startX = e.pageX - track.offsetLeft;
            startScrollLeft = track.scrollLeft;
        });

        if (track.dataset.dtSliderBound === '1') return;
        track.dataset.dtSliderBound = '1';
        var onMouseUp = function() {
            if (!document.body.contains(track)) {
                window.removeEventListener('mouseup', onMouseUp);
                return;
            }
            if (isDown) {
                isDown = false;
                track.classList.remove('active-drag');
                setTimeout(function() { isPaused = false; }, 1800);
            }
        };
        window.addEventListener('mouseup', onMouseUp);

        track.addEventListener('mousemove', function(e) {
            if (!isDown) return;
            e.preventDefault();
            var x = e.pageX - track.offsetLeft;
            var walk = (x - startX) * 1.5;
            track.scrollLeft = startScrollLeft - walk;
        });

        /* Mobile Touch Swipe */
        track.addEventListener('touchstart', function() {
            isPaused = true;
        }, { passive: true });

        track.addEventListener('touchend', function() {
            setTimeout(function() { isPaused = false; }, 2000);
        }, { passive: true });
    };

    window.renderWishlist = function() {
        var wrap = document.getElementById('wishlistItemsWrap');

        if (!wrap) return;

        var items = window.wishlistState || [];

        if (items.length === 0) {
            if (wrap.dataset.emptyRendered === '1' && document.getElementById('wdRecTrack')) {
                if (typeof window.updateGlobalBadges === 'function') window.updateGlobalBadges();
                return;
            }
            wrap.dataset.emptyRendered = '1';

            /* Render Animated Floating Heart SVG Empty Wishlist + Live Recommended Product Slider */
            var products = window.allProducts || window.catalogProducts || window.products || [];

            var fullList = products.slice(0, 6);

            var escWd = function(s) {
                return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
            };
            var safeWdImg = function(u) {
                var s = String(u || '').trim();
                if (/^(?:\/(?!\/)|https?:\/\/)/i.test(s)) return s;
                return '/assets/images/no-image.svg';
            };
            var pickWdImg = function(p) {
                if (!p || typeof p !== 'object') return '/assets/images/no-image.svg';
                var first = Array.isArray(p.images) && p.images.length ? (typeof p.images[0] === 'string' ? p.images[0] : (p.images[0] && (p.images[0].url || p.images[0].src))) : '';
                return safeWdImg(p.image || p.primary_image || first || p.img || p.thumbnail || '');
            };
            var sliderCardsHtml = fullList.map(function(p) {
                var imgSrc = pickWdImg(p);
                var safeName = escWd(p.name || 'Ethnic Wear');
                var safePid = parseInt(p.id, 10) || 0;
                return '<div class="wd-rec-card">' +
                    '<a href="/product.php?id=' + safePid + '" class="wd-rec-img-wrap" style="text-decoration:none;">' +
                        '<img src="' + escWd(imgSrc) + '" alt="' + escWd(p.name || 'Ethnic Saree') + '" class="wd-rec-img" loading="eager" decoding="async" onerror="this.onerror=null; this.src=\'/assets/images/no-image.svg\';" />' +
                    '</a>' +
                    '<h5 class="wd-rec-title"><a href="/product.php?id=' + safePid + '" style="color:inherit;text-decoration:none;">' + safeName + '</a></h5>' +
                    '<div class="wd-rec-price-row">' +
                        '<span class="wd-rec-price">₹' + Number(p.price || 2999).toLocaleString('en-IN') + '</span>' +
                        '<button class="wd-rec-add-btn" onclick="window.addRecToWishlist(' + safePid + ')"><svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg> <span>SAVE</span></button>' +
                    '</div>' +
                '</div>';
            }).join('');

            wrap.innerHTML =
                '<div class="wd-empty-container">' +
                    '<div class="wd-empty-icon-wrap">' +
                        '<div class="wd-empty-glow-ring"></div>' +
                        '<svg class="wd-empty-svg" viewBox="0 0 24 24">' +
                            '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>' +
                        '</svg>' +
                    '</div>' +
                    '<h4 class="wd-empty-title">YOUR WISHLIST IS EMPTY</h4>' +
                    '<p class="wd-empty-desc">Save your favorite ethnic luxury sarees, kurtis & lehengas to shop anytime.</p>' +
                    '<button class="wd-explore-btn" onclick="window.closeWishlistDrawer(); window.location.href=\'/shop.php\';">' +
                        '<span>EXPLORE CATALOGUE</span> <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>' +
                    '</button>' +
                    '<div class="wd-quick-cats">' +
                        '<a href="/shop.php?category=Saree" class="wd-quick-chip">Banarasi Sarees</a>' +
                        '<a href="/shop.php?category=Lehenga" class="wd-quick-chip">Bridal Lehengas</a>' +
                        '<a href="/shop.php?category=Kurti" class="wd-quick-chip">Kurti Sets</a>' +
                        '<a href="/shop.php?category=Gown" class="wd-quick-chip">Ethnic Gowns</a>' +
                    '</div>' +

                    '<div class="wd-recommend-section">' +
                        '<div class="wd-rec-head">' +
                            '<span style="display:inline-flex; align-items:center; gap:5px;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>RECOMMENDED FOR YOU</span>' +
                            '<span style="font-size:0.65rem; opacity:0.8;">SWIPE &rsaquo;</span>' +
                        '</div>' +
                        '<div class="wd-rec-track" id="wdRecTrack">' +
                            sliderCardsHtml +
                        '</div>' +
                    '</div>' +

                    '<div class="wd-atelier-foot">' +
                        '<div class="wd-atelier-pill"><strong>Silk Mark</strong><span>100% Certified</span></div>' +
                        '<div class="wd-atelier-pill"><strong>Surat Mill</strong><span>Direct Pricing</span></div>' +
                        '<div class="wd-atelier-pill"><strong>Pan-India</strong><span>Fast Dispatch</span></div>' +
                    '</div>' +
                '</div>';

            setTimeout(function() {
                var track = document.getElementById('wdRecTrack');
                if (track) {
                    track.scrollLeft = 0;
                    window.attachWishlistAutoSlider(track);
                }
            }, 60);

        } else {
            wrap.dataset.emptyRendered = '0';
            var html = '<div class="wd-toolbar">' +
                '<span class="wd-toolbar-count">' + items.length + ' Saved Item' + (items.length === 1 ? '' : 's') + '</span>' +
                '<div class="wd-toolbar-actions">' +
                    '<button type="button" class="wd-move-all-btn" onclick="window.moveAllWishlistToBag()">Move All to Bag</button>' +
                    '<button type="button" class="wd-clear-btn" onclick="window.clearAllWishlist()">Clear</button>' +
                '</div>' +
            '</div>';
            var escWdItem = function(s) {
                return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
            };
            var safeWdItemImg = function(u) {
                var s = String(u || '').trim();
                if (/^(?:\/(?!\/)|https?:\/\/)/i.test(s)) return s;
                return '/assets/images/no-image.svg';
            };
            items.forEach(function(item, idx) {
                var firstArr = Array.isArray(item.images) && item.images.length ? (typeof item.images[0] === 'string' ? item.images[0] : (item.images[0] && (item.images[0].url || item.images[0].src))) : '';
                var imgUrl = safeWdItemImg(item.image || item.primary_image || firstArr || item.img || item.thumbnail || '');
                var safeItemName = escWdItem(item.name || 'Ethnic Wear');
                var safeItemId = parseInt(item.id, 10) || 0;
                var metaParts = [escWdItem(item.category || 'Ethnic Wear')];
                if (item.fabric) metaParts.push(escWdItem(item.fabric));
                if (item.color) metaParts.push(escWdItem(item.color));

                html += '<div class="wd-item" data-index="' + idx + '">' +
                    '<a href="/product.php?id=' + safeItemId + '"><img src="' + escWdItem(imgUrl) + '" alt="' + safeItemName + '" class="wd-item-img" decoding="async" loading="eager" onerror="this.onerror=null; this.src=\'/assets/images/no-image.svg\';" /></a>' +
                    '<div class="wd-item-info">' +
                        '<h4 class="wd-item-title"><a href="/product.php?id=' + safeItemId + '" style="color:inherit;text-decoration:none;">' + safeItemName + '</a></h4>' +
                        '<span class="wd-item-meta">' + metaParts.join(' &bull; ') + '</span>' +
                        '<span class="wd-item-price">₹' + Number(item.price || 0).toLocaleString('en-IN') + (item.old_price && item.old_price > item.price ? ' <span class="wd-item-old">₹' + Number(item.old_price).toLocaleString('en-IN') + '</span>' : '') + '</span>' +
                        '<div class="wd-actions">' +
                            '<button class="wd-move-bag-btn" onclick="window.moveToBag(' + idx + ')"><svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg> <span>MOVE TO BAG</span></button>' +
                            '<button class="wd-remove-btn" onclick="window.removeFromWishlist(' + idx + ')"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg> <span>Remove</span></button>' +
                        '</div>' +
                    '</div>' +
                '</div>';
            });
            wrap.innerHTML = html;
        }

        if (typeof window.updateGlobalBadges === 'function') {
            window.updateGlobalBadges();
        }
    };

    window.addRecToWishlist = function(productId) {
        var products = window.allProducts || [];
        var p = products.find(function(x) { return x.id == productId; });
        if (p && typeof window.toggleWishlistProduct === 'function') {
            window.toggleWishlistProduct(p);
            if (typeof window.showToast === 'function') window.showToast('Saved ' + p.name + ' to wishlist');
        }
    };

    window.moveAllWishlistToBag = function() {
        var items = loadWishlist();
        if (!items.length) return;
        var role = String(window.DT_USER_ROLE || window.currentUserRole || 'guest').toLowerCase();
        var isWholesaleLotRole = role === 'wholesale' || role === 'wholesaler';
        var remaining = [];
        var movedIds = [];
        var needsOptionCount = 0;
        var failedCount = 0;
        var catalog = (window.allProducts || window.shopProductsData || window.catalogProducts || []);

        items.forEach(function(item) {
            var pid = Number(item && (item.product_id || item.id) || 0);
            var prodRef = catalog.find(function(x) { return Number(x && (x.product_id || x.id) || 0) === pid; }) || item;
            var colors = Array.isArray(prodRef && prodRef.colors) ? prodRef.colors.filter(Boolean) : [];
            var sizes = Array.isArray(prodRef && prodRef.sizes) ? prodRef.sizes.filter(Boolean) : [];
            var variants = Array.isArray(prodRef && prodRef.variants)
                ? prodRef.variants.filter(function(v) { return v && String(v.status || 'active').toLowerCase() === 'active'; })
                : [];
            var isFullSet = String((prodRef && prodRef.selling_type) || (item && item.selling_type) || '').toLowerCase() === 'full_set';
            var needsSize = !isWholesaleLotRole && !isFullSet && (sizes.length > 1 || variants.some(function(v) { return String(v.size_name || v.size || '').trim() !== ''; })) && !String((item && item.size) || '').trim();
            var needsColor = !isWholesaleLotRole && !isFullSet && (colors.length > 1 || variants.length > 1) && !String((item && item.color) || '').trim() && !item.variant_id;
            if (needsSize || needsColor) {
                needsOptionCount++;
                remaining.push(item);
                return;
            }
            var ok = false;
            try {
                if (typeof window.dtAddToCart === 'function') {
                    ok = window.dtAddToCart(item, { qty: 1, openDrawer: false }) !== false;
                }
            } catch (_e) {
                ok = false;
            }
            if (ok && pid > 0) {
                movedIds.push(pid);
            } else {
                failedCount++;
                remaining.push(item);
            }
        });

        // V2: NEVER issue a blanket clear! Keep items needing size/color or failing transfer.
        saveWishlist(remaining);
        window.renderWishlist();
        movedIds.forEach(function(pid) {
            if (typeof window.dtRemoveWishlistItem === 'function') {
                window.dtRemoveWishlistItem(pid);
            } else {
                var csrfTok = (document.querySelector('meta[name="csrf-token"]')?.getAttribute('content')) || window.DT_CSRF_TOKEN || '';
                fetch('/api/wishlist.php', {
                    method: 'POST', credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfTok },
                    body: JSON.stringify({ action: 'remove', product_id: pid, csrf_token: csrfTok })
                }).catch(function(){});
            }
        });
        if (movedIds.length > 0 && remaining.length === 0) {
            window.closeWishlistDrawer();
            if (typeof window.openCartDrawer === 'function') window.openCartDrawer();
        }
        if (typeof window.showToast === 'function') {
            var msg = movedIds.length > 0
                ? 'Moved ' + movedIds.length + ' to bag' + (needsOptionCount ? ' · ' + needsOptionCount + ' need size/color' : '') + (failedCount ? ' · ' + failedCount + ' kept' : '')
                : (needsOptionCount ? needsOptionCount + ' item' + (needsOptionCount === 1 ? '' : 's') + ' need size/color selection' : 'No items moved to bag');
            window.showToast(msg);
        }
    };

    window.clearAllWishlist = function() {
        saveWishlist([]);
        window.renderWishlist();
        var csrfTok = (document.querySelector('meta[name="csrf-token"]')?.getAttribute('content')) || window.DT_CSRF_TOKEN || '';
        fetch('/api/wishlist.php', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfTok },
            body: JSON.stringify({ action: 'clear', csrf_token: csrfTok })
        }).catch(function(){});
        if (typeof window.showToast === 'function') window.showToast('Wishlist cleared');
    };

    window.removeFromWishlist = function(idx) {
        window.wishlistState = loadWishlist();
        if (!window.wishlistState[idx]) return;
        var removed = window.wishlistState.splice(idx, 1)[0];
        saveWishlist(window.wishlistState);
        window.renderWishlist();
        if (typeof window.dtRemoveWishlistItem === 'function' && removed && removed.id) {
            window.dtRemoveWishlistItem(removed.id);
        }
        if (typeof window.showToast === 'function') window.showToast('Item removed from wishlist');
    };

    window.moveToBag = function(idx) {
        window.wishlistState = loadWishlist();
        var item = window.wishlistState[idx];
        if (!item) return;

        var addedDirectly = false;
        if (typeof window.dtSmartAdd === 'function') {
            var res = window.dtSmartAdd(item);
            // If dtSmartAdd opened Quick View for option picking (returns false/undefined with QV open), keep item saved in wishlist!
            var qvOpen = !!(document.getElementById('quickViewOverlay') && document.getElementById('quickViewOverlay').classList.contains('open'));
            addedDirectly = res === true || !qvOpen;
        } else if (typeof window.dtAddToCart === 'function') {
            window.dtAddToCart(item, { qty: 1, openDrawer: true });
            addedDirectly = true;
        } else if (typeof window.addToCart === 'function') {
            window.addToCart(item);
            addedDirectly = true;
        }

        if (addedDirectly) {
            window.wishlistState = loadWishlist();
            var rmIdx = window.wishlistState.findIndex(function(x) { return x && String(x.id) === String(item.id); });
            if (rmIdx > -1) {
                window.wishlistState.splice(rmIdx, 1);
                saveWishlist(window.wishlistState);
                window.renderWishlist();
            }
            if (typeof window.dtRemoveWishlistItem === 'function' && item.id) {
                window.dtRemoveWishlistItem(item.id);
            }
        }
        window.closeWishlistDrawer();
    };

        window.toggleWishlistProduct = function(productOrId) {
        if (!productOrId) return false;
        if (typeof window.dtToggleWishlist === 'function') {
            return window.dtToggleWishlist(productOrId);
        }
        window.wishlistState = loadWishlist();
        var p = (typeof productOrId === 'object' && productOrId !== null) ? productOrId :
            ((window.allProducts || window.catalogProducts || window.products || []).find(function(x) { return x.id == productOrId || String(x.id) === String(productOrId); }) || { id: productOrId, name: 'Saved Item', price: 2999, image: '/assets/images/no-image.svg' });

        var idx = (window.wishlistState || []).findIndex(function(item) { return item && (item.id == p.id || String(item.id) === String(p.id)); });
        var added = false;
        if (!Array.isArray(window.wishlistState)) window.wishlistState = [];

        if (idx > -1) {
            window.wishlistState.splice(idx, 1);
            added = false;
        } else {
            window.wishlistState.push(p);
            added = true;
        }
        saveWishlist(window.wishlistState);
        if (typeof window.renderWishlist === 'function') window.renderWishlist();
        return added;
    };

    window.openWishlistDrawer = function() {
        var modal = document.getElementById('wishlistDrawerModal');
        if (modal) {
            window.wishlistState = loadWishlist();
            if (typeof window.renderWishlist === 'function') window.renderWishlist();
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
            setTimeout(function() {
                var t = document.getElementById('wdRecTrack');
                if (t) {
                    t.scrollLeft = 0;
                    if (typeof t._startAuto === 'function') t._startAuto();
                }
            }, 20);
        }
    };

    window.closeWishlistDrawer = function() {
        var modal = document.getElementById('wishlistDrawerModal');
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

    window.openWishlist = window.openWishlistDrawer;
    window.closeWishlist = window.closeWishlistDrawer;

    /* Bind events on DOM Load */
    document.addEventListener('DOMContentLoaded', function() {
        window.renderWishlist();

        var closeBtn = document.getElementById('closeWishlistDrawerBtn');
        if (closeBtn) closeBtn.addEventListener('click', window.closeWishlistDrawer);

        var modal = document.getElementById('wishlistDrawerModal');
        if (modal) {
            modal.addEventListener('click', function(e) {
                if (e.target === modal) window.closeWishlistDrawer();
            });
        }
    });

    /* Initial sync call (only if DOM already parsed, avoiding duplicate render on load) */
    if (document.readyState !== 'loading') {
        window.renderWishlist();
    }
})();

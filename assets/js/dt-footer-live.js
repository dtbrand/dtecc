/**
 * dt-footer-live.js — Hydrates DT Master Footer with live D1 API data
 * Wires /api/content.php (public_contact, social_channels, categories)
 * and /api/products.php (real live product counts per category).
 */
(function () {
    'use strict';
    if (window.__dtFooterLiveInit) return;
    window.__dtFooterLiveInit = true;

    function esc(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function safeHref(u) {
        var s = String(u || '').trim();
        if (!s) return '';
        return /^(https?:\/\/|\/|mailto:|tel:)/i.test(s) ? s : '';
    }

    function normalizePortalRole(raw) {
        var r = String(raw || '')
            .trim()
            .toLowerCase();
        if (r === 'wholesaler' || r === 'wholesale') return 'wholesale';
        if (r === 'retailer' || r === 'retail') return 'retailer';
        if (r === 'reseller') return 'reseller';
        if (r === 'admin' || r === 'super_admin' || r === 'superadmin') return 'admin';
        if (r === 'customer' || r === 'user') return 'customer';
        return '';
    }

    function inferPortalRole() {
        var role = normalizePortalRole(window.DT_AUTH_ROLE);
        if (role) return role;
        var candidates = [window.DT_AUTH_USER, window.DT_LOGGED_USER, window.DT_CURRENT_USER, window.b2bUser];
        try {
            var rawLs = localStorage.getItem('dtbrands_user');
            if (rawLs) candidates.push(JSON.parse(rawLs));
        } catch {}
        for (var i = 0; i < candidates.length; i++) {
            var u = candidates[i];
            if (u && typeof u === 'object') {
                role = normalizePortalRole(u.type || u.role);
                if (role) return role;
            }
        }
        var p = String(window.location.pathname || '').toLowerCase();
        if (/\/wholesale(\.php|\.html)?(\/|$)/.test(p)) return 'wholesale';
        if (/\/retailer(\.php|\.html)?(\/|$)/.test(p)) return 'retailer';
        if (/\/reseller(\.php|\.html)?(\/|$)/.test(p)) return 'reseller';
        if (/\/account(\.php|\.html)?(\/|$)/.test(p)) return 'customer';
        return 'guest';
    }

    function getRoleOrdersUrl(rawRole, orderNo) {
        var role = normalizePortalRole(rawRole) || inferPortalRole();
        var cleanOrd = String(orderNo || '')
            .replace(/^#/, '')
            .trim();
        var ordQ = cleanOrd ? '&order=' + encodeURIComponent(cleanOrd) : '';
        if (role === 'wholesale') return '/wholesale.php?tab=orders' + ordQ;
        if (role === 'retailer') return '/retailer.php?tab=orders' + ordQ;
        if (role === 'reseller') return '/reseller.php?tab=orders' + ordQ;
        if (role === 'customer') return '/account.php?tab=orders' + ordQ;
        if (role === 'admin') return '/admin/orders/' + (cleanOrd ? '?order=' + encodeURIComponent(cleanOrd) : '');
        return '/track.php' + (cleanOrd ? '?order_number=' + encodeURIComponent(cleanOrd) : '');
    }

    function ensureAuthRoleLoaded(cb) {
        if (window.__dtAuthSessionPromise) {
            return window.__dtAuthSessionPromise.then(function (r) {
                if (cb) cb(r);
                return r;
            });
        }
        window.__dtAuthSessionPromise = fetch('/api/auth.php?action=session', {
            cache: 'no-store',
            credentials: 'same-origin',
        })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .then(function (res) {
                if (res && (res.admin_authenticated || (res.authenticated && res.user))) {
                    var u = res.authenticated && res.user ? res.user : null;
                    var isAdmin = Boolean(res.admin_authenticated);
                    var rawRole = isAdmin ? 'admin' : normalizePortalRole(u && (u.type || u.role)) || 'customer';
                    window.DT_AUTH_USER = u || res.admin || null;
                    window.DT_AUTH_ROLE = rawRole;
                    if (u) {
                        window.DT_LOGGED_USER = u;
                    }
                    return { user: u || res.admin || null, isAdmin: isAdmin, role: rawRole };
                }
                window.DT_AUTH_USER = null;
                window.DT_AUTH_ROLE = 'guest';
                return { user: null, isAdmin: false, role: 'guest' };
            })
            .catch(function () {
                return { user: null, isAdmin: false, role: inferPortalRole() };
            });
        return window.__dtAuthSessionPromise.then(function (r) {
            if (cb) cb(r);
            return r;
        });
    }

    function getRoleDashboardUrl(rawRole) {
        var r = normalizePortalRole(rawRole);
        if (r === 'wholesale') return '/wholesale.php';
        if (r === 'retailer') return '/retailer.php';
        if (r === 'reseller') return '/reseller.php';
        if (r === 'admin') return '/admin/';
        if (r === 'customer') return '/account.php';
        return '';
    }

    function syncPartnerCtaLinks(role) {
        var dash = getRoleDashboardUrl(role);
        document.querySelectorAll('[data-partner-cta]').forEach(function (el) {
            var target = String(el.getAttribute('data-partner-cta') || '').toLowerCase();
            var fallbackRedir = target === 'wholesale' ? '/wholesale.php' : '/reseller.php';
            el.setAttribute('href', dash || '/account.php?tab=login&redirect=' + encodeURIComponent(fallbackRedir));
        });
    }

    window.dtGoPartnerPortal = function (e, target) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var t = String(target || 'reseller').toLowerCase();
        var fallbackRedir = t === 'wholesale' ? '/wholesale.php' : '/reseller.php';
        var loginUrl = '/account.php?tab=login&redirect=' + encodeURIComponent(fallbackRedir);
        var routeWith = function (res) {
            var r = res && res.role ? res.role : window.DT_AUTH_ROLE || 'guest';
            var dash = getRoleDashboardUrl(r);
            window.location.href = dash || loginUrl;
        };
        if (window.__dtAuthSessionPromise) {
            window.__dtAuthSessionPromise.then(routeWith);
        } else {
            ensureAuthRoleLoaded().then(routeWith);
        }
        return false;
    };

    function hydrateFooter() {
        // Always wire Checkout security, active payment gateways & animated Order Success overlay even on B2B portals
        ensureAuthRoleLoaded(function (authRes) {
            syncPartnerCtaLinks(authRes && authRes.role ? authRes.role : 'guest');
        });
        initCheckoutSecurityAndPayments();
        initOrderSuccessEnhancer();
        var footer = document.getElementById('dtMasterFooter');
        if (!footer) return;

        // Auto-hide floating Help button whenever footer enters the viewport (clean zero-overlap UX)
        if (!window.__dtFooterHelpObserverInit) {
            window.__dtFooterHelpObserverInit = true;
            var setFooterVis = function (visible) {
                if (document.body) {
                    document.body.classList.toggle('dt-in-footer', Boolean(visible));
                }
            };
            if (typeof IntersectionObserver === 'function') {
                try {
                    var fObs = new IntersectionObserver(
                        function (entries) {
                            var inView = entries.some(function (en) {
                                return en.isIntersecting;
                            });
                            setFooterVis(inView);
                        },
                        { root: null, threshold: 0.06, rootMargin: '0px 0px 24px 0px' }
                    );
                    fObs.observe(footer);
                } catch {}
            } else {
                var checkFooterScroll = function () {
                    var rect = footer.getBoundingClientRect();
                    setFooterVis(rect.top < window.innerHeight - 20 && rect.bottom > 0);
                };
                window.addEventListener('scroll', checkFooterScroll, { passive: true });
                checkFooterScroll();
            }
        }

        var contentP = fetch('/api/content.php', { cache: 'no-store', credentials: 'same-origin' })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .catch(function () {
                return null;
            });

        var productsP =
            Array.isArray(window.allProducts) && window.allProducts.length > 0 && window.DT_LIVE_ACTIVE_PRODUCT_IDS
                ? Promise.resolve({ success: true, products: window.allProducts })
                : fetch('/api/products.php', { cache: 'no-store', credentials: 'same-origin' })
                      .then(function (r) {
                          return r.json().catch(function () {
                              return null;
                          });
                      })
                      .catch(function () {
                          return null;
                      });

        var categoriesP = fetch('/api/categories.php', { cache: 'no-store', credentials: 'same-origin' })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .catch(function () {
                return null;
            });

        Promise.all([contentP, productsP, categoriesP]).then(function (res) {
            var content = res[0];
            var prodRes = res[1];
            var catRes = res[2];
            var nestedCats = catRes && catRes.success && Array.isArray(catRes.categories) ? catRes.categories : [];
            window.__dtCategoriesCache = nestedCats;
            var liveProds =
                prodRes && prodRes.success && Array.isArray(prodRes.products)
                    ? prodRes.products.filter(function (p) {
                          return p && p.id && String(p.status || '').toLowerCase() !== 'draft';
                      })
                    : [];

            // Count live products per category (normalized lowercase)
            var countByCat = {};
            liveProds.forEach(function (p) {
                var c = String(p.category_name || p.category || '')
                    .trim()
                    .toLowerCase();
                if (c) countByCat[c] = (countByCat[c] || 0) + 1;
            });

            // 1. Live Royal Collections column (real categories + live product counts)
            var cats = content && Array.isArray(content.categories) ? content.categories : [];
            var activeCats = cats.filter(function (c) {
                var st = String(c.status || 'active').toLowerCase();
                return st === 'active' && c.name && String(c.name).trim().toLowerCase() !== 'all';
            });
            var colHeads = Array.from(footer.querySelectorAll('.dt-footer-accordion'));
            var royalCol = colHeads.find(function (col) {
                var t = col.querySelector('.dt-acc-title-main');
                return t && /royal collections/i.test(t.textContent || '');
            });
            if (royalCol && (activeCats.length > 0 || Object.keys(countByCat).length > 0)) {
                var listEl = royalCol.querySelector('.dt-footer-links');
                if (listEl) {
                    var rendered = [];
                    var seen = {};
                    // Prefer categories that actually have live products first
                    var merged = activeCats.slice().sort(function (a, b) {
                        var ca =
                            countByCat[
                                String(a.name || '')
                                    .trim()
                                    .toLowerCase()
                            ] || 0;
                        var cb =
                            countByCat[
                                String(b.name || '')
                                    .trim()
                                    .toLowerCase()
                            ] || 0;
                        return cb - ca || Number(a.display_order || 0) - Number(b.display_order || 0);
                    });
                    merged.forEach(function (c) {
                        var name = String(c.name || '').trim();
                        var key = name.toLowerCase();
                        if (!name || seen[key]) return;
                        seen[key] = true;
                        var cnt = countByCat[key] || 0;
                        var sub = String(c.description || '').trim();
                        rendered.push({ name: name, sub: sub, count: cnt });
                    });
                    // Include any live product category missing from categories table
                    Object.keys(countByCat).forEach(function (k) {
                        if (seen[k]) return;
                        var sample = liveProds.find(function (p) {
                            return (
                                String(p.category_name || p.category || '')
                                    .trim()
                                    .toLowerCase() === k
                            );
                        });
                        var label = sample ? String(sample.category_name || sample.category).trim() : k;
                        if (label) {
                            seen[k] = true;
                            rendered.push({ name: label, sub: '', count: countByCat[k] });
                        }
                    });
                    if (rendered.length > 0) {
                        var html = rendered
                            .slice(0, 7)
                            .map(function (it) {
                                var badge =
                                    it.count > 0
                                        ? '<span class="dt-cat-badge">' + it.count + '</span>'
                                        : '<svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>';
                                var subHtml = it.sub
                                    ? '<span class="dt-subcat-hint">&bull; ' + esc(it.sub) + '</span>'
                                    : '';
                                return (
                                    '<li><a href="/shop.php?category=' +
                                    encodeURIComponent(it.name) +
                                    '"><span class="dt-sub-label"><span class="dt-sub-dot"></span><span class="dt-cat-name">' +
                                    esc(it.name) +
                                    '</span>' +
                                    subHtml +
                                    '</span>' +
                                    badge +
                                    '</a></li>'
                                );
                            })
                            .join('');
                        html +=
                            '<li><a href="/shop.php" class="dt-view-all-link"><span class="dt-sub-label"><span class="dt-sub-dot gold"></span>Browse All Collections' +
                            (liveProds.length > 0 ? ' (' + liveProds.length + ')' : '') +
                            '</span><svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></a></li>';
                        listEl.innerHTML = html;
                    }
                }
            }

            // 2. Live Public Contact (address, phone, WhatsApp, email)
            var pc = content && content.public_contact ? content.public_contact : null;
            if (pc) {
                var cleanWa = String(pc.whatsapp || '').replace(/\D+/g, '') || '917046363528';
                if (cleanWa.length === 10) cleanWa = '91' + cleanWa;
                var contactCards = Array.from(footer.querySelectorAll('.dt-contact-card'));
                contactCards.forEach(function (card) {
                    var lbl = card.querySelector('.dt-contact-label');
                    var val = card.querySelector('.dt-contact-val');
                    if (!lbl || !val) return;
                    var lt = (lbl.textContent || '').toLowerCase();
                    if (lt.indexOf('atelier') !== -1 && pc.address) {
                        val.textContent = pc.address;
                        card.href = 'https://maps.google.com/?q=' + encodeURIComponent(pc.address);
                    } else if (lt.indexOf('helpline') !== -1 && pc.phone) {
                        val.textContent = pc.phone;
                        card.href = 'tel:+' + cleanWa;
                    } else if (lt.indexOf('email') !== -1 && pc.email) {
                        val.textContent = pc.email;
                        card.href = 'mailto:' + pc.email;
                    }
                });
                var waBtn = footer.querySelector('.dt-footer-wa-btn');
                if (waBtn) {
                    waBtn.href =
                        'https://wa.me/' +
                        cleanWa +
                        '?text=' +
                        encodeURIComponent('Hello DT Brand Stylist, I need assistance with catalog products.');
                }
                var waSocial = footer.querySelector('.dt-social-link.wa');
                if (waSocial) waSocial.href = 'https://wa.me/' + cleanWa;
            }

            // 3. Live Social Channels (Instagram, Facebook, YouTube) from /api/content.php
            var socials = content && Array.isArray(content.social_channels) ? content.social_channels : [];
            socials.forEach(function (ch) {
                if (String(ch.status || 'active').toLowerCase() !== 'active') return;
                var plat = String(ch.platform || ch.name || '').toLowerCase();
                var href = safeHref(ch.url || ch.link || ch.profile_url);
                if (!href) return;
                var sel = '';
                if (plat.indexOf('insta') !== -1) sel = '.dt-social-link.ig';
                else if (plat.indexOf('face') !== -1) sel = '.dt-social-link.fb';
                else if (plat.indexOf('you') !== -1) sel = '.dt-social-link.yt';
                else if (plat.indexOf('whats') !== -1) sel = '.dt-social-link.wa';
                if (sel) {
                    var el = footer.querySelector(sel);
                    if (el) el.href = href;
                }
            });

            // 4. Hydrate Mobile Drawer (#homeMenuDrawer) from the exact same live D1 API data + nested subcategories with real photos
            hydrateMobileDrawer(content, liveProds, countByCat, activeCats, nestedCats);

            // 5. Hydrate Cart & Wishlist Drawers (real live categories + real related/recommended products)
            initCartWishlistEnhancer(liveProds, countByCat, activeCats);

            // 6. Wire Checkout strict guest login redirect + live active payment gateways from D1
            initCheckoutSecurityAndPayments();
        });
    }

    function syncActiveCheckoutPayments() {
        var opts = Array.from(document.querySelectorAll('#checkoutBackdrop .co-pay-option[data-method]'));
        if (!opts.length) return;
        fetch('/api/payment/config.php', { cache: 'no-store', credentials: 'same-origin' })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .then(function (res) {
                if (!res || !res.success || !Array.isArray(res.gateways)) return;
                window.paymentGatewaysConfig = res.gateways;
                if (res.upi_vpa) window.DT_ACTIVE_UPI_VPA = res.upi_vpa;
                var activeKeys = {};
                res.gateways.forEach(function (g) {
                    if (Number(g.is_active || 0) !== 1) return;
                    var k = String(g.raw_gateway_key || g.gateway_key || '').toLowerCase();
                    activeKeys[k] = true;
                    if (k === 'upi_direct') activeKeys['direct_upi'] = true;
                    if (k === 'direct_upi') activeKeys['upi_direct'] = true;
                });
                var hasAnyActive = Object.keys(activeKeys).length > 0;
                if (!hasAnyActive) return;

                var firstVisible = null;
                var selectedStillVisible = false;
                opts.forEach(function (opt) {
                    var m = String(opt.getAttribute('data-method') || '').toLowerCase();
                    var isOn = Boolean(activeKeys[m] || (m === 'whatsapp' && activeKeys['whatsapp']));
                    opt.style.display = isOn ? '' : 'none';
                    if (isOn && !firstVisible) firstVisible = opt;
                    if (isOn && opt.classList.contains('selected')) selectedStillVisible = true;
                    if (!isOn) opt.classList.remove('selected');
                });
                if (!selectedStillVisible && firstVisible) {
                    var pick = firstVisible.getAttribute('data-method');
                    if (typeof window.selectPaymentMethod === 'function') {
                        window.selectPaymentMethod(pick);
                    } else {
                        firstVisible.classList.add('selected');
                    }
                }
            })
            .catch(function () {});
    }

    function initOrderSuccessEnhancer() {
        var overlay = document.getElementById('coSuccessOverlay');
        if (!overlay || overlay.dataset.dtSucInit === '1') return;
        overlay.dataset.dtSucInit = '1';

        window.addEventListener('dt:order-completed', function (ev) {
            if (ev && ev.detail) {
                window.__dtLastPlacedOrder = ev.detail;
                upgradeOverlay();
            }
        });

        var renderReceiptHtml = function (receipt, info) {
            if (!receipt || !info) return;
            var total = Math.round(Number(info.total_amount || info.amount || 0));
            var pay = String(info.payment_method || info.payment_mode || '')
                .replace(/_/g, ' ')
                .toUpperCase();
            var st = String(info.status || info.fulfillment_status || 'CONFIRMED').toUpperCase();
            var itemsArr = Array.isArray(info.items) ? info.items : [];
            var pcs = itemsArr.reduce(function (s, it) {
                return s + Number((it && (it.quantity || it.qty)) || 1);
            }, 0);
            if (!pay && !pcs && total <= 0) return;
            receipt.innerHTML =
                '<div class="dt-suc-r-row"><span>Status</span><strong class="dt-suc-status">' +
                esc(st) +
                '</strong></div>' +
                (pay ? '<div class="dt-suc-r-row"><span>Payment</span><strong>' + esc(pay) + '</strong></div>' : '') +
                (pcs > 0 ? '<div class="dt-suc-r-row"><span>Items</span><strong>' + pcs + ' pcs</strong></div>' : '') +
                (total > 0
                    ? '<div class="dt-suc-r-row total"><span>Total Amount</span><strong>₹' +
                      total.toLocaleString('en-IN') +
                      '</strong></div>'
                    : '');
            receipt.style.display = 'flex';
        };

        var upgradeOverlay = function () {
            // Wrap legacy flat children into elevated .dt-suc-card if exported HTML doesn't have it yet
            var card = overlay.querySelector('.dt-suc-card');
            if (!card) {
                card = document.createElement('div');
                card.className = 'dt-suc-card';
                while (overlay.firstChild) {
                    card.appendChild(overlay.firstChild);
                }
                overlay.appendChild(card);
            }

            // Sparkle celebration dots (once)
            if (!overlay.querySelector('.dt-suc-sparkles')) {
                var sp = document.createElement('div');
                sp.className = 'dt-suc-sparkles';
                sp.setAttribute('aria-hidden', 'true');
                sp.innerHTML = '<i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i>';
                overlay.insertBefore(sp, card);
            }

            // Extract real Order Number (skip placeholder KLN-847291)
            var idEl = card.querySelector('#coSuccessOrderId');
            var rawOrder = String((idEl && idEl.textContent) || '')
                .replace(/^#/, '')
                .trim();
            if (rawOrder === 'KLN-847291' && window.__dtLastPlacedOrder && window.__dtLastPlacedOrder.order_number) {
                rawOrder = String(window.__dtLastPlacedOrder.order_number).replace(/^#/, '').trim();
            }
            var curRole = inferPortalRole();
            var detailsHref = getRoleOrdersUrl(curRole, rawOrder);

            if (idEl && idEl.dataset.dtCopyBound !== '1') {
                idEl.dataset.dtCopyBound = '1';
                idEl.classList.add('dt-suc-order-pill');
                idEl.style.cursor = 'pointer';
                idEl.title = 'Tap to copy Order ID';
                idEl.addEventListener('click', function () {
                    var txt = String(idEl.textContent || '')
                        .replace(/^#/, '')
                        .trim();
                    if (txt && navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(txt).catch(function () {});
                    }
                    if (typeof window.showToast === 'function') window.showToast('Order ID copied: ' + txt);
                });
            }

            // REMOVE "Track on Official WhatsApp" button completely & wire "View Order Details" straight to role dashboard Orders tab
            var waBtn = card.querySelector('#coSuccessWhatsAppLink');
            var btnWrap = waBtn ? waBtn.parentElement : card.querySelector('.dt-suc-actions');
            var detailsLink = card.querySelector('#coSuccessDetailsLink');
            if (waBtn) {
                var dLink = document.createElement('a');
                dLink.id = 'coSuccessDetailsLink';
                dLink.className = 'dt-suc-btn-primary';
                dLink.href = detailsHref;
                dLink.innerHTML =
                    '<span>View Order Details</span>' +
                    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>';
                waBtn.parentNode.replaceChild(dLink, waBtn);
                detailsLink = dLink;
            } else if (detailsLink) {
                detailsLink.href = detailsHref;
            }

            if (detailsLink && detailsLink.dataset.dtNavBound !== '1') {
                detailsLink.dataset.dtNavBound = '1';
                detailsLink.addEventListener('click', function (ev) {
                    var latestOrd = String((idEl && idEl.textContent) || '')
                        .replace(/^#/, '')
                        .trim();
                    if (latestOrd === 'KLN-847291') latestOrd = '';
                    var roleNow = inferPortalRole();
                    var targetUrl = getRoleOrdersUrl(roleNow, latestOrd);
                    var pathNow = String(window.location.pathname || '').toLowerCase();
                    var onSameB2bPortal =
                        (roleNow === 'wholesale' && /\/wholesale(\.php|\.html)?(\/|$)/.test(pathNow)) ||
                        (roleNow === 'retailer' && /\/retailer(\.php|\.html)?(\/|$)/.test(pathNow)) ||
                        (roleNow === 'reseller' && /\/reseller(\.php|\.html)?(\/|$)/.test(pathNow));
                    if (onSameB2bPortal && typeof window.switchWsTab === 'function') {
                        ev.preventDefault();
                        overlay.classList.remove('active');
                        if (typeof window.closeCheckout === 'function') window.closeCheckout();
                        document.body.style.overflow = '';
                        window.switchWsTab('orders');
                        if (window.history && window.history.replaceState) {
                            window.history.replaceState(null, '', targetUrl);
                        }
                        if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                            window.DT_B2B.refreshDashboardLive(roleNow, { quiet: true });
                        }
                        if (latestOrd && typeof window.showWsToast === 'function') {
                            window.showWsToast('Opening Order #' + latestOrd + ' in your Orders book', 'success');
                        }
                        return;
                    }
                    if (roleNow === 'customer' && /\/account(\.php|\.html)?(\/|$)/.test(pathNow)) {
                        ev.preventDefault();
                        overlay.classList.remove('active');
                        if (typeof window.closeCheckout === 'function') window.closeCheckout();
                        document.body.style.overflow = '';
                        if (typeof window.loadCustomerLiveOrders === 'function') {
                            var uLive = window.DT_LOGGED_USER || window.DT_CURRENT_USER || {};
                            window.loadCustomerLiveOrders(uLive.phone || uLive.rawPhone || '');
                        }
                        var ordBox = document.getElementById('dashOrdersList');
                        if (ordBox && ordBox.scrollIntoView) {
                            ordBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }
                        return;
                    }
                    // Navigate straight to user's CRM Orders tab
                    detailsLink.href = targetUrl;
                });
            }

            // Refresh href once real /api/auth.php?action=session resolves (handles stale localStorage role)
            ensureAuthRoleLoaded(function (sess) {
                if (detailsLink && sess && sess.role) {
                    var ordTxt = String((idEl && idEl.textContent) || '')
                        .replace(/^#/, '')
                        .trim();
                    if (ordTxt === 'KLN-847291') ordTxt = '';
                    detailsLink.href = getRoleOrdersUrl(sess.role, ordTxt);
                }
            });

            if (btnWrap) {
                btnWrap.className = 'dt-suc-actions';
                btnWrap.querySelectorAll('button').forEach(function (b) {
                    if (/continue shopping/i.test(b.textContent || '')) {
                        b.className = 'dt-suc-btn-secondary';
                    }
                });
            }

            // Style heading & description cleanly
            var h2 = card.querySelector('h2');
            if (h2) h2.classList.add('dt-suc-title');
            var desc = card.querySelector('#coSuccessDesc');
            if (desc) desc.classList.add('dt-suc-desc');

            // Live authenticated Order Receipt Summary (instant fallback + universal D1 API check)
            var receipt = card.querySelector('#coSuccessReceipt');
            if (!receipt) {
                receipt = document.createElement('div');
                receipt.id = 'coSuccessReceipt';
                receipt.className = 'dt-suc-receipt';
                receipt.style.display = 'none';
                var acts = card.querySelector('.dt-suc-actions');
                if (acts) card.insertBefore(receipt, acts);
                else card.appendChild(receipt);
            }
            if (rawOrder && rawOrder !== 'KLN-847291' && overlay.classList.contains('active')) {
                // Show instant receipt from checkout event while D1 confirms
                if (
                    window.__dtLastPlacedOrder &&
                    String(window.__dtLastPlacedOrder.order_number || '').replace(/^#/, '') === rawOrder
                ) {
                    renderReceiptHtml(receipt, window.__dtLastPlacedOrder);
                }
                if (receipt.dataset.loadedFor !== rawOrder) {
                    receipt.dataset.loadedFor = rawOrder;
                    fetch('/api/orders.php?action=get_order_details&order_number=' + encodeURIComponent(rawOrder), {
                        cache: 'no-store',
                        credentials: 'same-origin',
                    })
                        .then(function (r) {
                            return r.json().catch(function () {
                                return null;
                            });
                        })
                        .then(function (res) {
                            if (!res || !res.success || !res.order) return;
                            renderReceiptHtml(receipt, res.order);
                        })
                        .catch(function () {});
                }
            }
        };

        upgradeOverlay();
        if (typeof MutationObserver !== 'undefined') {
            var obs = new MutationObserver(function () {
                if (overlay.classList.contains('active')) upgradeOverlay();
            });
            obs.observe(overlay, { attributes: true, attributeFilter: ['class'] });
            var idObs = overlay.querySelector('#coSuccessOrderId');
            if (idObs) {
                var obs2 = new MutationObserver(upgradeOverlay);
                obs2.observe(idObs, { childList: true, characterData: true, subtree: true });
            }
        }
    }

    function initCheckoutSecurityAndPayments() {
        syncActiveCheckoutPayments();
        var origOpen = window.openCheckout;
        if (typeof origOpen === 'function' && !origOpen.__dtSecured) {
            var securedOpen = function () {
                var args = arguments;
                fetch('/api/auth.php?action=session', { cache: 'no-store', credentials: 'same-origin' })
                    .then(function (r) {
                        return r.json().catch(function () {
                            return null;
                        });
                    })
                    .then(function (res) {
                        var isAuthed = Boolean(res && ((res.authenticated && res.user) || res.admin_authenticated));
                        if (!isAuthed) {
                            if (typeof window.showToast === 'function') {
                                window.showToast('Please sign in first to proceed to secure checkout.');
                            }
                            var retUrl = encodeURIComponent(window.location.pathname + window.location.search);
                            window.location.href = '/account.php?tab=login&redirect=' + retUrl;
                            return;
                        }
                        if (res.user) {
                            window.DT_LOGGED_USER = res.user;
                            window.DT_AUTH_USER = res.user;
                        }
                        syncActiveCheckoutPayments();
                        origOpen.apply(window, args);
                    })
                    .catch(function () {
                        var retUrl = encodeURIComponent(window.location.pathname + window.location.search);
                        window.location.href = '/account.php?tab=login&redirect=' + retUrl;
                    });
            };
            securedOpen.__dtSecured = true;
            window.openCheckout = securedOpen;
            window.openCheckoutModal = securedOpen;
        }
    }

    function buildLiveRecCard(p, mode) {
        var isWish = mode === 'wish';
        var cls = isWish ? 'wd' : 'cd';
        var pid = Number(p.id || 0);
        var title = String(p.name || p.title || 'Ethnic Attire').trim();
        var img = String(
            p.primary_image || p.image || (Array.isArray(p.images) && p.images[0]) || '/assets/images/no-image.svg'
        );
        var price = Math.round(Number(p.effective_price ?? p.effective_customer_price ?? p.price ?? 0));
        var mrp = Math.round(Number(p.old_price || p.mrp || 0));
        var disc = mrp > price && price > 0 ? Math.round(((mrp - price) / mrp) * 100) : Number(p.discount || 0);
        var curRoleRec = String(
            window.DT_USER_ROLE ||
                window.currentUserRole ||
                (window.DT_LOGGED_USER && (window.DT_LOGGED_USER.role || window.DT_LOGGED_USER.type)) ||
                (window.isWholesaleUser ? 'wholesale' : '') ||
                ''
        )
            .trim()
            .toLowerCase();
        if (!curRoleRec && window.location) {
            if (/wholesale/i.test(window.location.pathname)) curRoleRec = 'wholesale';
            else if (/retailer/i.test(window.location.pathname)) curRoleRec = 'retailer';
            else if (/reseller/i.test(window.location.pathname)) curRoleRec = 'reseller';
        }
        if (curRoleRec === 'wholesaler') curRoleRec = 'wholesale';
        var isFsRec = String(p.selling_type || '').toLowerCase() === 'full_set';
        var actVarsRec = Array.isArray(p.variants)
            ? p.variants.filter(function (v) {
                  return v && String(v.status || 'active').toLowerCase() === 'active';
              })
            : [];
        var fsPcsRec = isFsRec
            ? Math.max(1, parseInt(p.full_set_pieces || p.moq_full_set || actVarsRec.length || 1, 10) || 1)
            : 1;
        var mcqRec = isFsRec ? 1 : Math.max(1, parseInt(p.wholesaler_mcq || p.moq_single || p.moq || 1, 10) || 1);
        var optCntRec = Math.max(
            actVarsRec.length,
            (Array.isArray(p.colors) ? p.colors : []).filter(function (c) {
                return String(c || '').trim();
            }).length,
            (Array.isArray(p.sizes || p.size) ? p.sizes || p.size : []).filter(function (s) {
                return String(s || '').trim();
            }).length,
            1
        );
        var addLbl = 'ADD';
        var metaNote = '';
        if (isFsRec) {
            addLbl = 'SET (' + fsPcsRec + ')';
            metaNote =
                '<div style="font-size:0.58rem;font-weight:800;color:#8a681f;margin-top:2px;">Full Set • ' +
                fsPcsRec +
                ' pcs</div>';
        } else if (curRoleRec === 'wholesale' && mcqRec > 1) {
            addLbl = 'LOT (' + mcqRec + ')';
            metaNote =
                '<div style="font-size:0.58rem;font-weight:800;color:#8a681f;margin-top:2px;">MCQ: ' +
                mcqRec +
                ' pcs</div>';
        } else if (!isWish && optCntRec > 1) {
            addLbl = 'OPTIONS';
        }

        var btnFn = isWish ? 'window.addRecToWishlist(' + pid + ')' : 'window.addRecToCart(' + pid + ')';
        var btnSvg = isWish
            ? '<svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg><span>SAVE</span>'
            : '<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg><span>' +
              esc(addLbl) +
              '</span>';
        var discBadge = disc > 0 ? '<span class="dt-dw-disc-badge">' + disc + '% OFF</span>' : '';
        var imgPricePill =
            price > 0
                ? '<div class="dt-dw-img-price-pill">' +
                  '<span class="dt-dw-img-sale">₹' +
                  price.toLocaleString('en-IN') +
                  '</span>' +
                  (mrp > price ? '<span class="dt-dw-img-mrp">₹' + mrp.toLocaleString('en-IN') + '</span>' : '') +
                  '</div>'
                : '<div class="dt-dw-img-price-pill"><span class="dt-dw-img-sale">Enquire</span></div>';
        return (
            '<div class="' +
            cls +
            '-rec-card dt-dw-live-card" data-product-id="' +
            pid +
            '">' +
            '<a href="/product.php?id=' +
            pid +
            '" class="' +
            cls +
            '-rec-img-wrap" style="text-decoration:none;display:block;position:relative;">' +
            discBadge +
            '<img src="' +
            esc(img) +
            '" alt="' +
            esc(title) +
            '" class="' +
            cls +
            '-rec-img" loading="lazy" decoding="async" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" />' +
            imgPricePill +
            '</a>' +
            '<div class="dt-dw-card-foot">' +
            '<h5 class="' +
            cls +
            '-rec-title"><a href="/product.php?id=' +
            pid +
            '" style="color:inherit;text-decoration:none;">' +
            esc(title) +
            '</a></h5>' +
            metaNote +
            '<button type="button" class="' +
            cls +
            '-rec-add-btn dt-dw-full-btn" onclick="' +
            btnFn +
            '">' +
            btnSvg +
            '</button>' +
            '</div></div>'
        );
    }

    function isDrawerTradeRole() {
        var r = String((window.DT_LOGGED_USER && window.DT_LOGGED_USER.role) || window.DT_USER_ROLE || '')
            .trim()
            .toLowerCase();
        return r === 'wholesale' || r === 'wholesaler' || r === 'retailer' || r === 'admin';
    }

    function pickRelatedProducts(liveProds, currentItems) {
        var tradeOk = isDrawerTradeRole();
        var addedIds = {};
        var prefCats = {};
        var prefFabs = {};
        var prefOccs = {};
        var avgPrice = 0;
        var priceCnt = 0;
        var liveById = {};
        (liveProds || []).forEach(function (lp) {
            if (lp && lp.id) liveById[String(lp.id)] = lp;
        });

        var recordSignal = function (obj, weight) {
            if (!obj) return;
            var id = String(obj.id || obj.product_id || '');
            var live = id && liveById[id] ? liveById[id] : obj;
            var c = String(live.category_name || live.category || obj.category || '')
                .trim()
                .toLowerCase();
            var f = String(live.fabric || obj.fabric || '')
                .trim()
                .toLowerCase();
            var o = String(live.occasion || obj.occasion || '')
                .trim()
                .toLowerCase();
            if (c) prefCats[c] = (prefCats[c] || 0) + weight;
            if (f) prefFabs[f] = (prefFabs[f] || 0) + weight;
            if (o) prefOccs[o] = (prefOccs[o] || 0) + weight;
        };

        (currentItems || []).forEach(function (it) {
            if (!it) return;
            var id = String(it.id || it.product_id || '');
            if (id) addedIds[id] = true;
            recordSignal(it, 6);
            var live = id && liveById[id] ? liveById[id] : it;
            var pr = Number(live.effective_price ?? live.price ?? it.price ?? 0);
            if (pr > 0) {
                avgPrice += pr;
                priceCnt++;
            }
        });
        if (priceCnt > 0) avgPrice = avgPrice / priceCnt;

        try {
            var rv = JSON.parse(localStorage.getItem('dtbrands_recently_viewed') || '[]');
            if (Array.isArray(rv))
                rv.slice(0, 8).forEach(function (x) {
                    recordSignal(x, 2);
                });
        } catch (_e) {}

        var candidates = (liveProds || []).filter(function (p) {
            if (!p || !p.id) return false;
            if (String(p.status || '').toLowerCase() === 'draft') return false;
            if (p.in_stock === false || String(p.status || '').toLowerCase() === 'out_of_stock') return false;
            if (!tradeOk && String(p.selling_type || '').toLowerCase() === 'full_set') return false;
            if (addedIds[String(p.id)]) return false;
            return true;
        });

        if (!window.dtDrawerRecSeed) {
            window.dtDrawerRecSeed = ((Date.now() & 0xfffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0 || 1;
        }
        var dwJitter = function (id) {
            var x = (Number(window.dtDrawerRecSeed || 1) ^ (Number(id || 0) * 2654435761)) >>> 0;
            x ^= x << 13;
            x ^= x >>> 17;
            x ^= x << 5;
            return (x >>> 0) / 4294967296;
        };

        candidates.sort(function (a, b) {
            var score = function (p) {
                var c = String(p.category_name || p.category || '')
                    .trim()
                    .toLowerCase();
                var f = String(p.fabric || '')
                    .trim()
                    .toLowerCase();
                var o = String(p.occasion || '')
                    .trim()
                    .toLowerCase();
                var pr = Number(p.effective_price ?? p.price ?? 0);
                var s = 0;
                if (c && prefCats[c]) s += prefCats[c];
                if (f && prefFabs[f]) s += Math.min(6, prefFabs[f]);
                if (o && prefOccs[o]) s += Math.min(6, prefOccs[o]);
                if (avgPrice > 0 && pr > 0 && Math.abs(pr - avgPrice) / avgPrice <= 0.4) s += 2;
                if (hasRealDrawerVideo(p)) s += 1;
                if (p.is_featured) s += 3;
                if (p.is_bestseller) s += 2;
                if (p.is_new_arrival) s += 2;
                if (Number(p.discount || 0) > 0) s += 1;
                return s + dwJitter(p.id) * 1.8;
            };
            return score(b) - score(a) || Number(b.id) - Number(a.id);
        });
        return candidates.slice(0, 6);
    }

    function buildLiveQuickChips(liveProds, countByCat, activeCats, cls) {
        var items = [];
        var seen = {};
        var sorted = activeCats.slice().sort(function (a, b) {
            var ca =
                countByCat[
                    String(a.name || '')
                        .trim()
                        .toLowerCase()
                ] || 0;
            var cb =
                countByCat[
                    String(b.name || '')
                        .trim()
                        .toLowerCase()
                ] || 0;
            return cb - ca || Number(a.display_order || 0) - Number(b.display_order || 0);
        });
        sorted.forEach(function (c) {
            var nm = String(c.name || '').trim();
            var k = nm.toLowerCase();
            if (!nm || seen[k]) return;
            var cnt = countByCat[k] || 0;
            if (Object.keys(countByCat).length > 0 && cnt === 0) return;
            seen[k] = true;
            items.push({ name: nm, count: cnt });
        });
        Object.keys(countByCat).forEach(function (k) {
            if (seen[k]) return;
            var sample = liveProds.find(function (p) {
                return (
                    String(p.category_name || p.category || '')
                        .trim()
                        .toLowerCase() === k
                );
            });
            var label = sample ? String(sample.category_name || sample.category).trim() : k;
            if (label) {
                seen[k] = true;
                items.push({ name: label, count: countByCat[k] });
            }
        });
        return items
            .slice(0, 5)
            .map(function (it) {
                return (
                    '<a href="/shop.php?category=' +
                    encodeURIComponent(it.name) +
                    '" class="' +
                    cls +
                    '-quick-chip">' +
                    esc(it.name) +
                    (it.count > 0 ? ' <span class="dt-chip-cnt">' + it.count + '</span>' : '') +
                    '</a>'
                );
            })
            .join('');
    }

    function enhanceDrawerWrap(wrapId, mode, liveProds, countByCat, activeCats) {
        var wrap = document.getElementById(wrapId);
        if (!wrap || !liveProds.length) return;
        if (wrap.dataset.dtLiveBusy === '1') return;
        wrap.dataset.dtLiveBusy = '1';
        try {
            var isWish = mode === 'wish';
            var cls = isWish ? 'wd' : 'cd';
            var state = isWish ? window.wishlistState || [] : window.cartState || [];

            // 1. Replace fake hardcoded category chips with real live D1 categories
            var chipsWrap = wrap.querySelector('.' + cls + '-quick-cats');
            if (chipsWrap && chipsWrap.dataset.dtLiveChips !== '1') {
                var liveChipsHtml = buildLiveQuickChips(liveProds, countByCat, activeCats, cls);
                if (liveChipsHtml) {
                    chipsWrap.innerHTML = liveChipsHtml;
                    chipsWrap.dataset.dtLiveChips = '1';
                }
            }

            // 2. Empty state: refresh live recommendations & hide dead "SWIPE ›" when <= 2 cards
            var track = wrap.querySelector('#' + cls + 'RecTrack');
            if (track && state.length === 0) {
                var recs = pickRelatedProducts(liveProds, []);
                if (
                    track.dataset.dtLiveRecSig !==
                    recs
                        .map(function (p) {
                            return p.id + ':' + (p.effective_price ?? p.price);
                        })
                        .join(',')
                ) {
                    track.innerHTML = recs
                        .map(function (p) {
                            return buildLiveRecCard(p, mode);
                        })
                        .join('');
                    track.dataset.dtLiveRecSig = recs
                        .map(function (p) {
                            return p.id + ':' + (p.effective_price ?? p.price);
                        })
                        .join(',');
                }
                track.classList.toggle('dt-rec-pair', recs.length <= 2);
                var head = track.parentElement && track.parentElement.querySelector('.' + cls + '-rec-head');
                if (head) {
                    var sw = head.lastElementChild;
                    if (sw && /swipe/i.test(sw.textContent || '')) {
                        sw.style.display = recs.length <= 2 ? 'none' : '';
                    }
                }
            }

            // 3. Filled state: append real "RELATED & PAIR IT WITH" product rail
            if (state.length > 0) {
                var relBox = wrap.querySelector('.dt-drawer-related-box');
                var related = pickRelatedProducts(liveProds, state);
                if (related.length > 0) {
                    var relSig = related
                        .map(function (p) {
                            return p.id;
                        })
                        .join(',');
                    if (!relBox) {
                        relBox = document.createElement('div');
                        relBox.className = cls + '-recommend-section dt-drawer-related-box';
                        wrap.appendChild(relBox);
                    }
                    if (relBox.dataset.relSig !== relSig) {
                        relBox.dataset.relSig = relSig;
                        relBox.innerHTML =
                            '<div class="' +
                            cls +
                            '-rec-head">' +
                            '<span style="display:inline-flex;align-items:center;gap:5px;"><svg width="12" height="12" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><span>' +
                            (isWish ? 'MORE TO LOVE' : 'RELATED &amp; PAIR IT WITH') +
                            '</span></span>' +
                            (related.length > 2
                                ? '<span style="font-size:0.62rem;opacity:0.75;">SWIPE &rsaquo;</span>'
                                : '') +
                            '</div>' +
                            '<div class="' +
                            cls +
                            '-rec-track' +
                            (related.length <= 2 ? ' dt-rec-pair' : '') +
                            '">' +
                            related
                                .map(function (p) {
                                    return buildLiveRecCard(p, mode);
                                })
                                .join('') +
                            '</div>';
                    }
                } else if (relBox) {
                    relBox.remove();
                }
            }
        } finally {
            setTimeout(function () {
                wrap.dataset.dtLiveBusy = '0';
            }, 0);
        }
    }

    function initCartWishlistEnhancer(liveProds, countByCat, activeCats) {
        if (!liveProds.length) return;
        window.allProducts = liveProds;
        window.catalogProducts = liveProds;
        window.products = liveProds;

        var runAll = function () {
            enhanceDrawerWrap('cartDrawerItemsWrap', 'cart', liveProds, countByCat, activeCats);
            enhanceDrawerWrap('wishlistItemsWrap', 'wish', liveProds, countByCat, activeCats);
        };
        runAll();

        ['cartDrawerItemsWrap', 'wishlistItemsWrap'].forEach(function (id) {
            var el = document.getElementById(id);
            if (!el || el.dataset.dtObsBound === '1' || typeof MutationObserver === 'undefined') return;
            el.dataset.dtObsBound = '1';
            var obs = new MutationObserver(function () {
                if (el.dataset.dtLiveBusy === '1') return;
                enhanceDrawerWrap(id, id === 'wishlistItemsWrap' ? 'wish' : 'cart', liveProds, countByCat, activeCats);
            });
            obs.observe(el, { childList: true });
        });
    }

    function hasRealDrawerVideo(prod) {
        if (!prod) return false;
        var list = [];
        if (Array.isArray(prod.videos)) list = list.concat(prod.videos);
        if (prod.video) list.push(prod.video);
        if (Array.isArray(prod.embeds)) list = list.concat(prod.embeds);
        if (Array.isArray(prod.embed_links)) list = list.concat(prod.embed_links);
        if (prod.embed) list.push(prod.embed);
        return list.some(function (it) {
            var s =
                typeof it === 'string'
                    ? it.trim()
                    : String((it && (it.src || it.url || it.video || it.embed || it.link)) || '').trim();
            if (!s || /^(null|undefined|none|false|\[\]|\{\})$/i.test(s)) return false;
            if (/no-image/i.test(s)) return false;
            if (/\.(jpe?g|png|webp|gif|svg|avif|bmp|ico)(\?|#|$)/i.test(s)) return false;
            return /^(\/|https?:\/\/|data:video\/)/i.test(s);
        });
    }

    function hydrateMobileDrawer(content, liveProds, countByCat, activeCats, nestedCats) {
        var drawer = document.getElementById('homeMenuDrawer');
        if (!drawer) return;

        // A. Live All Products Shop badge + Luxury Video Reels Stream badge
        var shopLinks = Array.from(drawer.querySelectorAll('.home-menu-link'));
        shopLinks.forEach(function (lnk) {
            var href = lnk.getAttribute('href') || '';
            if (href === '/shop.php' || href === '/shop') {
                var b = lnk.querySelector('.home-menu-link-badge');
                if (b && liveProds.length > 0) b.textContent = String(liveProds.length);
            }
        });
        var reelsBadge = document.getElementById('homeMenuReelsBadge');
        if (reelsBadge) {
            var vidCnt = liveProds.filter(hasRealDrawerVideo).length;
            reelsBadge.style.display = '';
            reelsBadge.innerHTML =
                '<span class="dt-reels-live-dot" aria-hidden="true"></span><span>' +
                (vidCnt > 0 ? vidCnt + ' LIVE' : 'REELS') +
                '</span>';
        }

        // B. Live Categories Accordion with Real Nested Subcategories & Round Gold-Bordered Photos
        var accGroup = drawer.querySelector('.home-menu-accordions-group');
        var taxCats = Array.isArray(nestedCats) && nestedCats.length > 0 ? nestedCats : activeCats;
        if (accGroup && (Object.keys(countByCat).length > 0 || taxCats.length > 0)) {
            var subCountMap = {};
            var subImgFallback = {};
            var catImgFallback = {};
            liveProds.forEach(function (p) {
                var ck = String(p.category_name || p.category || '')
                    .trim()
                    .toLowerCase();
                var sk = String(p.subcategory || p.subcategory_name || '')
                    .trim()
                    .toLowerCase();
                var pImg = String(p.primary_image || p.image || '').trim();
                if (ck && pImg && !catImgFallback[ck]) catImgFallback[ck] = pImg;
                if (ck && sk) {
                    var key = ck + '::' + sk;
                    subCountMap[key] = (subCountMap[key] || 0) + 1;
                    if (pImg && !subImgFallback[key]) subImgFallback[key] = pImg;
                }
            });

            var items = [];
            var seen = {};
            var sorted = taxCats.slice().sort(function (a, b) {
                var ca =
                    countByCat[
                        String(a.name || '')
                            .trim()
                            .toLowerCase()
                    ] || Number(a.live_product_count || a.products_count || 0);
                var cb =
                    countByCat[
                        String(b.name || '')
                            .trim()
                            .toLowerCase()
                    ] || Number(b.live_product_count || b.products_count || 0);
                return cb - ca || Number(a.display_order || 0) - Number(b.display_order || 0);
            });
            sorted.forEach(function (c) {
                if (String(c.status || 'active').toLowerCase() !== 'active') return;
                var nm = String(c.name || '').trim();
                var k = nm.toLowerCase();
                if (!nm || k === 'all' || seen[k]) return;
                var cnt = countByCat[k] || Number(c.live_product_count || c.products_count || 0);
                if (Object.keys(countByCat).length > 0 && cnt === 0) return;
                seen[k] = true;
                var rawSubs = Array.isArray(c.subcategories)
                    ? c.subcategories
                    : Array.isArray(c.available_subcategories)
                      ? c.available_subcategories
                      : [];
                var subs = rawSubs
                    .filter(function (s) {
                        return s && s.name && String(s.status || 'active').toLowerCase() !== 'inactive';
                    })
                    .sort(function (a, b) {
                        return Number(a.display_order || 0) - Number(b.display_order || 0);
                    })
                    .map(function (s) {
                        var snm = String(s.name || '').trim();
                        var sk = k + '::' + snm.toLowerCase();
                        var sImg =
                            String(s.image || s.banner_image || '').trim() ||
                            subImgFallback[sk] ||
                            String(c.image || '').trim() ||
                            catImgFallback[k] ||
                            '';
                        var sCnt = subCountMap[sk] || Number(s.live_product_count || s.count || 0);
                        return { name: snm, image: sImg, count: sCnt };
                    });
                items.push({
                    name: nm,
                    count: cnt,
                    image: String(c.image || '').trim() || catImgFallback[k] || '',
                    subs: subs,
                });
            });
            Object.keys(countByCat).forEach(function (k) {
                if (seen[k]) return;
                var sample = liveProds.find(function (p) {
                    return (
                        String(p.category_name || p.category || '')
                            .trim()
                            .toLowerCase() === k
                    );
                });
                var label = sample ? String(sample.category_name || sample.category).trim() : k;
                if (label) {
                    seen[k] = true;
                    items.push({
                        name: label,
                        count: countByCat[k],
                        image: catImgFallback[k] || '',
                        subs: [],
                    });
                }
            });
            if (items.length > 0) {
                var openFirst = false;
                accGroup.innerHTML = items
                    .map(function (it, idx) {
                        var safeNm = esc(it.name);
                        var catHref = '/shop.php?category=' + encodeURIComponent(it.name);
                        var initChar = esc((it.name || 'D').charAt(0).toUpperCase());
                        var catThumb = it.image
                            ? '<img src="' +
                              esc(it.image) +
                              '" alt="' +
                              safeNm +
                              '" class="drawer-cat-photo" loading="lazy" onerror="this.style.display=\'none\';">'
                            : '<span class="drawer-cat-photo-ph" aria-hidden="true">' + initChar + '</span>';
                        var searchTokens = [it.name.toLowerCase()]
                            .concat(
                                it.subs.map(function (s) {
                                    return s.name.toLowerCase();
                                })
                            )
                            .join(' ');
                        if (it.subs.length > 0) {
                            var isOpen = openFirst && idx === 0;
                            var subRows = it.subs
                                .map(function (s) {
                                    var sNm = esc(s.name);
                                    var sHref =
                                        '/shop.php?category=' +
                                        encodeURIComponent(it.name) +
                                        '&subcategory=' +
                                        encodeURIComponent(s.name);
                                    var sInit = esc((s.name || 'S').charAt(0).toUpperCase());
                                    var sImgHtml = s.image
                                        ? '<img src="' +
                                          esc(s.image) +
                                          '" alt="' +
                                          sNm +
                                          '" class="dt-sub-round-img" loading="lazy" onerror="this.outerHTML=\'<span class=\\\'dt-sub-round-ph\\\'>' +
                                          sInit +
                                          '</span>\';">'
                                        : '<span class="dt-sub-round-ph" aria-hidden="true">' + sInit + '</span>';
                                    var sCntHtml =
                                        s.count > 0
                                            ? '<span class="home-menu-link-badge subtle">' + s.count + '</span>'
                                            : '';
                                    return (
                                        '<li><a href="' +
                                        esc(sHref) +
                                        '" class="home-menu-sub-link dt-sub-photo-row" onclick="if(typeof toggleHomeMobileMenu===\'function\')toggleHomeMobileMenu(false);">' +
                                        '<span class="dt-sub-photo-left">' +
                                        sImgHtml +
                                        '<span class="dt-sub-round-name">' +
                                        sNm +
                                        '</span></span>' +
                                        '<span class="dt-sub-photo-right">' +
                                        sCntHtml +
                                        '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>' +
                                        '</span></a></li>'
                                    );
                                })
                                .join('');
                            return (
                                '<div class="home-menu-accordion-item' +
                                (isOpen ? ' open' : '') +
                                '" data-menu-search="' +
                                esc(searchTokens) +
                                '">' +
                                '<button type="button" class="home-menu-accordion-header" onclick="toggleMenuAccordion(this)" aria-expanded="' +
                                (isOpen ? 'true' : 'false') +
                                '">' +
                                '<div class="home-menu-accordion-title">' +
                                catThumb +
                                '<span>' +
                                safeNm +
                                '</span></div>' +
                                '<div class="home-menu-accordion-meta">' +
                                '<span class="home-menu-link-badge subtle">' +
                                it.count +
                                '</span>' +
                                '<svg class="home-menu-accordion-arrow" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg>' +
                                '</div></button>' +
                                '<div class="home-menu-accordion-panel"><ul class="home-menu-sub-list">' +
                                '<li><a href="' +
                                esc(catHref) +
                                '" class="home-menu-sub-viewall" onclick="if(typeof toggleHomeMobileMenu===\'function\')toggleHomeMobileMenu(false);">' +
                                '<span>View All ' +
                                safeNm +
                                '</span><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></a></li>' +
                                subRows +
                                '</ul></div></div>'
                            );
                        }
                        return (
                            '<div class="home-menu-accordion-item" data-menu-search="' +
                            esc(searchTokens) +
                            '">' +
                            '<a href="' +
                            esc(catHref) +
                            '" class="home-menu-accordion-header" style="text-decoration:none;" onclick="if(typeof toggleHomeMobileMenu===\'function\')toggleHomeMobileMenu(false);">' +
                            '<div class="home-menu-accordion-title">' +
                            catThumb +
                            '<span>' +
                            safeNm +
                            '</span></div>' +
                            '<div class="home-menu-accordion-meta">' +
                            '<span class="home-menu-link-badge subtle">' +
                            it.count +
                            '</span>' +
                            '<svg class="home-menu-accordion-arrow" viewBox="0 0 24 24" style="transform:rotate(-90deg);"><polyline points="6 9 12 15 18 9"></polyline></svg>' +
                            '</div></a></div>'
                        );
                    })
                    .join('');
            }
        }

        // C. Live Drawer Social Channels (Instagram, Facebook, YouTube) + Support Phone/Email + WhatsApp Concierge
        var dSocials = content && Array.isArray(content.social_channels) ? content.social_channels : [];
        dSocials.forEach(function (ch) {
            if (String(ch.status || 'active').toLowerCase() !== 'active') return;
            var plat = String(ch.platform || ch.name || '').toLowerCase();
            var href = safeHref(ch.url || ch.link || ch.profile_url);
            if (!href) return;
            var targetId = '';
            if (plat.indexOf('insta') !== -1) targetId = 'homeMenuSocialIg';
            else if (plat.indexOf('face') !== -1) targetId = 'homeMenuSocialFb';
            else if (plat.indexOf('you') !== -1) targetId = 'homeMenuSocialYt';
            if (targetId) {
                var sEl = document.getElementById(targetId);
                if (sEl) sEl.href = href;
            }
        });
        var pc = content && content.public_contact ? content.public_contact : null;
        if (pc) {
            var cleanWa = String(pc.whatsapp || '').replace(/\D+/g, '') || '917046363528';
            if (cleanWa.length === 10) cleanWa = '91' + cleanWa;
            var dWaBtn = drawer.querySelector('.home-menu-wa-btn');
            if (dWaBtn) {
                dWaBtn.href =
                    'https://api.whatsapp.com/send?phone=' +
                    cleanWa +
                    '&text=' +
                    encodeURIComponent('Hi, I need assistance with DT Brand catalog.');
            }
            var dPhoneEl = document.getElementById('homeMenuSupportPhone');
            var dPhoneTxt = document.getElementById('homeMenuSupportPhoneText');
            if (dPhoneEl && pc.phone) {
                dPhoneEl.href = 'tel:+' + cleanWa;
                if (dPhoneTxt) dPhoneTxt.textContent = String(pc.phone).trim();
            }
            var dEmailEl = document.getElementById('homeMenuSupportEmail');
            var dEmailTxt = document.getElementById('homeMenuSupportEmailText');
            var liveEmail = String(pc.email || '').trim();
            if (dEmailEl && liveEmail) {
                dEmailEl.href = 'mailto:' + liveEmail;
                if (dEmailTxt) dEmailTxt.textContent = liveEmail;
            }
        }

        // D. Live Member Session Card & Strict Role-Based Menu Visibility
        var applyRoleMenu = function (user, isAdmin) {
            var rawRole = isAdmin ? 'admin' : String((user && (user.type || user.role)) || 'guest').toLowerCase();
            if (rawRole === 'wholesaler') rawRole = 'wholesale';
            window.DT_AUTH_USER = user || null;
            window.DT_AUTH_ROLE = rawRole;

            // Route Account/Profile buttons across the entire site straight to the role's CRM dashboard
            var roleHomeUrl =
                rawRole === 'wholesale'
                    ? '/wholesale.php'
                    : rawRole === 'retailer'
                      ? '/retailer.php'
                      : rawRole === 'reseller'
                        ? '/reseller.php'
                        : rawRole === 'admin'
                          ? '/admin/'
                          : '/account.php';
            if (rawRole !== 'guest' && rawRole !== 'customer') {
                document
                    .querySelectorAll('a[href="/account.php"], a[href="/account"], #smartNavAccount, #homeMenuUserCard')
                    .forEach(function (el) {
                        if (el.tagName === 'A') {
                            el.setAttribute('href', roleHomeUrl);
                        } else if (el.id === 'homeMenuUserCard') {
                            el.setAttribute(
                                'onclick',
                                "toggleHomeMobileMenu(false); window.location.href='" + roleHomeUrl + "';"
                            );
                        }
                    });
            }

            var nameEl = document.getElementById('homeMenuUserName');
            var tierEl = document.getElementById('homeMenuUserTier');
            var badgeEl = document.getElementById('homeMenuTierBadge');
            if (user && (user.name || user.full_name)) {
                var displayNm = String(user.name || user.full_name).trim();
                if (nameEl) nameEl.textContent = displayNm;
                var roleLabel =
                    rawRole === 'admin'
                        ? 'Super Admin'
                        : rawRole === 'wholesale'
                          ? 'Verified Wholesaler'
                          : rawRole === 'retailer'
                            ? 'Verified Retailer'
                            : rawRole === 'reseller'
                              ? 'Verified Reseller'
                              : 'Verified Member';
                if (tierEl) tierEl.textContent = roleLabel;
                if (badgeEl) badgeEl.textContent = rawRole === 'wholesale' ? 'WHOLESALE' : rawRole.toUpperCase();
            } else {
                if (nameEl) nameEl.textContent = 'Guest Shopper';
                if (tierEl) tierEl.textContent = 'Sign in for member rates';
                if (badgeEl) badgeEl.textContent = 'SIGN IN';
            }

            // Show ONLY role-relevant B2B / CRM / Account links inside drawer
            var links = Array.from(drawer.querySelectorAll('.home-menu-link'));
            links.forEach(function (lnk) {
                var href = String(lnk.getAttribute('href') || '').toLowerCase();
                var li = lnk.closest('li');
                if (!li) return;
                var hide = false;
                if (rawRole === 'customer') {
                    if (
                        href.indexOf('wholesale.php') !== -1 ||
                        href.indexOf('retailer.php') !== -1 ||
                        href.indexOf('terms.php') !== -1
                    )
                        hide = true;
                } else if (rawRole === 'reseller') {
                    if (
                        href.indexOf('wholesale.php') !== -1 ||
                        href.indexOf('retailer.php') !== -1 ||
                        href.indexOf('terms.php') !== -1
                    )
                        hide = true;
                } else if (rawRole === 'retailer') {
                    if (href.indexOf('reseller.php') !== -1 || href.indexOf('wholesale.php') !== -1) hide = true;
                } else if (rawRole === 'wholesale') {
                    if (href.indexOf('reseller.php') !== -1 || href.indexOf('retailer.php') !== -1) hide = true;
                } else if (rawRole === 'guest') {
                    if (href.indexOf('terms.php') !== -1) hide = true;
                }
                li.style.display = hide ? 'none' : '';
            });

            // Highlight or inject dedicated CRM / Sign-Out action card
            var existingRoleBar = drawer.querySelector('.dt-drawer-role-cta');
            if (existingRoleBar) existingRoleBar.remove();
            var userCard = document.getElementById('homeMenuUserCard');
            if (userCard) {
                var cta = document.createElement('div');
                cta.className = 'dt-drawer-role-cta';
                if (rawRole === 'admin') {
                    cta.innerHTML =
                        '<a href="/admin/" class="dt-role-portal-btn admin">Admin CRM Dashboard &rarr;</a>' +
                        '<button type="button" class="dt-role-logout-btn" onclick="window.dtDrawerSignOut && window.dtDrawerSignOut()">Sign Out</button>';
                } else if (rawRole === 'reseller') {
                    cta.innerHTML =
                        '<a href="/reseller.php" class="dt-role-portal-btn reseller">Open Reseller CRM &rarr;</a>' +
                        '<button type="button" class="dt-role-logout-btn" onclick="window.dtDrawerSignOut && window.dtDrawerSignOut()">Sign Out</button>';
                } else if (rawRole === 'retailer') {
                    cta.innerHTML =
                        '<a href="/retailer.php" class="dt-role-portal-btn retailer">Open Retailer CRM &rarr;</a>' +
                        '<button type="button" class="dt-role-logout-btn" onclick="window.dtDrawerSignOut && window.dtDrawerSignOut()">Sign Out</button>';
                } else if (rawRole === 'wholesale') {
                    cta.innerHTML =
                        '<a href="/wholesale.php" class="dt-role-portal-btn wholesale">Open Wholesale CRM &rarr;</a>' +
                        '<button type="button" class="dt-role-logout-btn" onclick="window.dtDrawerSignOut && window.dtDrawerSignOut()">Sign Out</button>';
                } else if (rawRole === 'customer') {
                    cta.innerHTML =
                        '<a href="/account.php" class="dt-role-portal-btn customer">My Orders &amp; Profile &rarr;</a>' +
                        '<button type="button" class="dt-role-logout-btn" onclick="window.dtDrawerSignOut && window.dtDrawerSignOut()">Sign Out</button>';
                } else {
                    cta.innerHTML = '';
                }
                if (cta.innerHTML) {
                    userCard.parentNode.insertBefore(cta, userCard.nextSibling);
                }
            }
        };

        window.dtDrawerSignOut = function () {
            fetch('/api/auth.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ action: 'logout' }),
            })
                .catch(function () {})
                .finally(function () {
                    try {
                        localStorage.removeItem('dt_auth_user');
                        localStorage.removeItem('dt_customer');
                        localStorage.removeItem('dt_user');
                    } catch {}
                    window.location.href = '/account.php';
                });
        };

        applyRoleMenu(null, false);
        fetch('/api/auth.php?action=session', { cache: 'no-store', credentials: 'same-origin' })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .then(function (res) {
                if (!res) return;
                var u = res.authenticated && res.user ? res.user : null;
                var isAdmin = Boolean(res.admin_authenticated);
                if (u || isAdmin) {
                    applyRoleMenu(u || res.admin, isAdmin);
                } else {
                    applyRoleMenu(null, false);
                }
            })
            .catch(function () {});
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', hydrateFooter);
    } else {
        hydrateFooter();
    }
})();

(function() {
    'use strict';

    var activePaymentMethod = 'direct_upi';
    var appliedDiscountAmount = 0;
    var appliedCouponCode = '';
    var currentOrderData = null;
    var upiTimerInterval = null;
    var coIsPlacingOrder = false;
    var coActiveOrderNumber = null;
    var coActiveIdempotencyKey = null;
    var coSelectedAddressId = null;
    var coCustomSession = null;
    window.coActiveOrderNumber = null;

    var BRAND_WHATSAPP_NUMBER = '917046363528';
    var FREE_SHIPPING_THRESHOLD = 1999;
    var STANDARD_SHIPPING_RATE = 99;
    var coUserEditedFields = {};

    function setCoStateValue(val) {
        var el = document.getElementById('coState');
        if (!el) return;
        var clean = String(val || '').trim();
        if (!clean) {
            el.value = '';
            return;
        }
        var lower = clean.toLowerCase();
        var opts = el.options ? Array.prototype.slice.call(el.options) : [];
        var matched = opts.find(function(opt) {
            return String(opt.value || '').toLowerCase() === lower || String(opt.textContent || '').toLowerCase() === lower;
        });
        if (matched) {
            el.value = matched.value;
            return;
        }
        if (el.tagName === 'SELECT') {
            var opt = document.createElement('option');
            opt.value = clean;
            opt.textContent = clean;
            el.appendChild(opt);
        }
        el.value = clean;
    }

    function setPlaceOrderButtonState(isLoading, method) {
        var placeBtn = document.getElementById('coPlaceOrderBtn');
        var iconEl = document.getElementById('coPlaceOrderIcon');
        var txtEl = document.getElementById('coPlaceOrderText');
        if (!placeBtn) return;

        if (isLoading) {
            placeBtn.disabled = true;
            placeBtn.style.opacity = '0.78';
            placeBtn.style.cursor = 'not-allowed';
            if (iconEl) {
                iconEl.innerHTML = '<svg class="dt-spin" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10" stroke-opacity="0.25"></circle><path d="M12 2a10 10 0 0 1 10 10" stroke-linecap="round"></path></svg>';
            }
            if (txtEl) txtEl.textContent = 'Securing Order...';
            return;
        }

        placeBtn.disabled = false;
        placeBtn.style.opacity = '1';
        placeBtn.style.cursor = 'pointer';

        var activeM = method || activePaymentMethod;
        var iconSvg = '<svg viewBox="0 0 24 24"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path></svg>';
        var label = 'Proceed to Pay (Instant UPI)';
        if (activeM === 'razorpay') {
            iconSvg = '<svg viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>';
            label = 'Pay with Cards / NetBanking';
        } else if (activeM === 'cod') {
            iconSvg = '<svg viewBox="0 0 24 24"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>';
            label = 'Confirm Cash on Delivery Order';
        } else if (activeM === 'whatsapp') {
            iconSvg = '<svg viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>';
            label = 'Confirm & Order via WhatsApp';
        }
        if (iconEl) iconEl.innerHTML = iconSvg;
        if (upiWatch) label = 'Check UPI payment';
        if (txtEl) txtEl.textContent = label;
    }

    function readCartSafe() {
        if (coCustomSession && Array.isArray(coCustomSession.items)) return coCustomSession.items;
        if (Array.isArray(window.cartState)) return window.cartState;
        try {
            var parsed = JSON.parse(localStorage.getItem('dtbrands_cart') || '[]');
            return Array.isArray(parsed) ? parsed : [];
        } catch (_e) {
            return [];
        }
    }
    var coOrderAttemptSig = '';

    function refreshCheckoutFromSql() {
        var prevUserSig = JSON.stringify(window.DT_LOGGED_USER || null);
        var prevAddrSig = JSON.stringify(window.DT_SAVED_ADDRESSES || []);
        return fetch('/api/auth.php?action=me', { credentials: 'same-origin' })
            .then(function(r) { return r.ok ? r.json().catch(function() { return null; }) : null; })
            .then(function(meRes) {
                if (!meRes || !meRes.success) return null;
                if (meRes.csrf_token) window.DT_CSRF_TOKEN = meRes.csrf_token;
                if (meRes.authenticated && meRes.user && meRes.user.id) {
                    window.DT_LOGGED_USER = meRes.user;
                    window.DT_CURRENT_USER = meRes.user;
                    window.DT_CUSTOMER_PROFILE = meRes.user;
                    return fetch('/api/auth.php?action=get_addresses', { credentials: 'same-origin' })
                        .then(function(r2) { return r2.ok ? r2.json().catch(function() { return null; }) : null; })
                        .then(function(addrRes) {
                            if (addrRes && addrRes.success && Array.isArray(addrRes.addresses)) {
                                window.DT_SAVED_ADDRESSES = addrRes.addresses;
                                if (Array.isArray(window.b2bAddresses)) {
                                    window.b2bAddresses = addrRes.addresses;
                                }
                            }
                            var nextUserSig = JSON.stringify(window.DT_LOGGED_USER || null);
                            var nextAddrSig = JSON.stringify(window.DT_SAVED_ADDRESSES || []);
                            var manualForm = document.getElementById('coManualAddressForm');
                            var userAddingManual = !!(manualForm && manualForm.style.display === 'block' && Object.keys(coUserEditedFields).length > 0);
                            if (coCustomSession && coCustomSession.customer) {
                                return true;
                            }
                            if (nextUserSig !== prevUserSig || nextAddrSig !== prevAddrSig) {
                                syncCheckoutAuthUser(true, !userAddingManual && nextAddrSig !== prevAddrSig);
                            }
                            return true;
                        });
                } else {
                    window.DT_LOGGED_USER = null;
                    window.DT_CUSTOMER_PROFILE = null;
                    window.DT_SAVED_ADDRESSES = [];
                    if (prevUserSig !== 'null') {
                        syncCheckoutAuthUser(true, true);
                    }
                    return false;
                }
            })
            .catch(function() { return null; });
    }

    /* Global open/close triggers — supports optional customOpts so B2B Quick Order reuses this EXACT checkout module! */
    window.openCheckout = function(customOpts) {
        var modal = document.getElementById('checkoutBackdrop');
        if (!modal) return;
        if (typeof window.closeCartDrawer === 'function') window.closeCartDrawer();
        if (typeof window.closeWishlistDrawer === 'function') window.closeWishlistDrawer();
        if (typeof window.closeQV === 'function') window.closeQV();

        var isCustom = Boolean(customOpts && Array.isArray(customOpts.items) && customOpts.items.length > 0);
        coCustomSession = isCustom ? customOpts : null;

        var cart = [];
        if (isCustom) {
            cart = customOpts.items.slice();
        } else {
            try {
                cart = JSON.parse(localStorage.getItem('dtbrands_cart') || '[]') || [];
            } catch { cart = window.cartState || []; }
            window.cartState = cart;
        }

        if (!cart || cart.length === 0) {
            showCoNotice('Your shopping bag is empty! Add items to checkout.', false);
            return;
        }
        if (typeof window.dtRequireOnlineForAction === 'function' && !window.dtRequireOnlineForAction('checkout and payment')) {
            showCoNotice('Internet connection required for checkout. Your bag stays safely saved on this device.', false);
            return;
        }

        // Wave 65: Strict login gate before opening Checkout modal for Guests (cart stays saved in localStorage)
        var authUser =
            (window.DT_LOGGED_USER && window.DT_LOGGED_USER.id)
                ? window.DT_LOGGED_USER
                : (window.DT_CURRENT_USER && window.DT_CURRENT_USER.id)
                    ? window.DT_CURRENT_USER
                    : null;
        if (!authUser) {
            var curDest = '/checkout.php';
            if (typeof window.showToast === 'function') {
                window.showToast('Please sign in to continue checkout');
            }
            window.location.href = '/account.php?tab=login&redirect=' + encodeURIComponent(curDest);
            return;
        }

        coUserEditedFields = {};
        if (isCustom) {
            appliedDiscountAmount = 0;
            appliedCouponCode = '';
            coActiveOrderNumber = null;
            coActiveIdempotencyKey = null;
            coOrderAttemptSig = '';
            coSelectedAddressId = null;
        }
        var successOverlay = document.getElementById('coSuccessOverlay');
        if (successOverlay) successOverlay.classList.remove('active');
        var upiOverlay = document.getElementById('coUpiModalOverlay');
        if (upiOverlay) upiOverlay.classList.remove('active');

        // Release stale UPI watch when opening a DIFFERENT cart, a Quick Order, or after previous UTR was already submitted
        if (upiWatch) {
            var incomingKey = cartKey(cart);
            var isDifferentCart = isCustom || (upiWatch.order && upiWatch.order.cartKey && incomingKey !== upiWatch.order.cartKey);
            var alreadySubmittedUtr = upiWatch.state === 'under_review' || upiWatch.state === 'hold';
            if (isDifferentCart || alreadySubmittedUtr || (upiWatch.order && upiWatch.order.reviewOnly)) {
                forgetUpi();
            }
        }
        setPlaceOrderButtonState(false, activePaymentMethod);

        window.renderCheckoutItems();
        syncCheckoutAuthUser(false, !isCustom);
        if (isCustom && customOpts.customer) {
            var cObj = customOpts.customer;
            var cPhone = String(cObj.phone || cObj.mobile || '').replace(/\D+/g, '').slice(-10);
            var cPin = String(cObj.pincode || '').replace(/\D+/g, '').slice(0, 6);
            var cAddr = String(cObj.address || '').trim();
            var cCity = String(cObj.city || '').trim();
            var cState = String(cObj.state || '').trim();
            var setCoVal = function(id, val, markEdited) {
                var field = document.getElementById(id);
                if (field && val != null && String(val).trim() !== '') {
                    field.value = String(val).trim();
                    if (markEdited) coUserEditedFields[id] = true;
                }
            };
            setCoVal('coFullName', cObj.name, true);
            setCoVal('coWhatsApp', cPhone, true);
            setCoVal('coEmail', cObj.email || '', true);
            setCoVal('coAddress', cAddr, true);
            setCoVal('coCity', cCity, true);
            if (cState) {
                setCoStateValue(cState);
                coUserEditedFields.coState = true;
            }
            setCoVal('coPincode', cPin, true);
            setCoVal('coNote', customOpts.note || '', true);

            // Render ONLY the selected CRM customer's single clean card (hide reseller's own saved cards & editable form!)
            renderQuickOrderCustomerCard(cObj, cPhone, cAddr, cCity, cState, cPin);
            var hasCompleteAddr = Boolean(cAddr && cPin.length >= 6);
            var manualForm = document.getElementById('coManualAddressForm');
            if (manualForm) manualForm.style.display = hasCompleteAddr ? 'none' : 'block';
            var saveRow = document.getElementById('coSaveAddressRow');
            if (saveRow) saveRow.style.display = 'none';
            var newBtn = document.getElementById('coNewAddressBtn');
            var newTxt = document.getElementById('coNewAddressBtnText');
            var newIco = document.getElementById('coNewAddressBtnIcon');
            if (newBtn) newBtn.style.display = 'inline-flex';
            if (newTxt) newTxt.textContent = hasCompleteAddr ? 'Edit Address' : 'Done Editing';
            if (newIco) newIco.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>';
            window.renderCheckoutItems();
        }
        refreshCheckoutFromSql();
        modal.removeAttribute('inert');
        modal.setAttribute('aria-hidden', 'false');
        modal.classList.add('active');
        if (typeof window.dtSyncBodyScrollLock === 'function') {
            window.dtSyncBodyScrollLock();
        } else {
            document.body.style.overflow = 'hidden';
        }
    };
    window.openCheckoutModal = window.openCheckout;

    /* ── Logged-in Customer Profile & Saved Address Book Controller ── */
    function syncCheckoutAuthUser(preserveEdited, shouldRenderAddrs) {
        var user = window.DT_LOGGED_USER;
        var profile = window.DT_CUSTOMER_PROFILE;
        var banner = document.getElementById('coAuthUserBanner');
        var fullNameInput = document.getElementById('coFullName');
        var whatsAppInput = document.getElementById('coWhatsApp');
        var emailInput = document.getElementById('coEmail');

        if (!user || !user.id) {
            if (banner) banner.style.display = 'none';
            var savedSec = document.getElementById('coSavedAddressesSection');
            if (savedSec) savedSec.style.display = 'none';
            var newBtn = document.getElementById('coNewAddressBtn');
            if (newBtn) newBtn.style.display = 'none';
            var saveRow = document.getElementById('coSaveAddressRow');
            if (saveRow) saveRow.style.display = 'none';
            var manualFormGuest = document.getElementById('coManualAddressForm');
            if (manualFormGuest) manualFormGuest.style.display = 'block';
            return;
        }

        var displayName = user.name || (profile && profile.company_name) || 'Registered Member';
        var phone = user.phone || (profile && profile.phone) || '';
        var email = user.email || (profile && profile.email) || '';
        var tier = (user.tier || (profile && profile.tier) || 'Standard').toUpperCase();
        var userType = (user.type || (profile && profile.type) || 'B2B Partner').toUpperCase();

        if (banner) {
            banner.style.display = 'flex';
            banner.innerHTML = `
                <div class="co-auth-banner-left">
                    <div class="co-auth-banner-icon">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                            <circle cx="12" cy="7" r="4"></circle>
                        </svg>
                    </div>
                    <div class="co-auth-banner-text">
                        <div class="co-auth-user-name">${escapeHtml(displayName)}</div>
                        <div class="co-auth-user-meta">
                            <span class="co-auth-tier-badge">${escapeHtml(userType)} • ${escapeHtml(tier)}</span>
                            ${phone ? `<span>• +91 ${escapeHtml(phone)}</span>` : ''}
                            ${email ? `<span>• ${escapeHtml(email)}</span>` : ''}
                        </div>
                    </div>
                </div>
                <div class="co-auth-status-pill">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <path d="M20 6L9 17l-5-5"></path>
                    </svg>
                    <span>Verified</span>
                </div>
            `;
        }

        if (fullNameInput && displayName && (!preserveEdited || !coUserEditedFields.coFullName)) {
            if (!fullNameInput.value.trim() || fullNameInput.value.trim() === 'Guest' || preserveEdited) {
                fullNameInput.value = displayName;
            }
        }
        if (whatsAppInput && phone && (!preserveEdited || !coUserEditedFields.coWhatsApp)) {
            if (!whatsAppInput.value.trim() || preserveEdited) {
                whatsAppInput.value = String(phone).replace(/\D/g, '').slice(-10);
            }
        }
        if (emailInput && (!preserveEdited || !coUserEditedFields.coEmail)) {
            if (email && (!emailInput.value.trim() || preserveEdited)) {
                emailInput.value = email;
            }
        }

        if (shouldRenderAddrs !== false) {
            renderCustomerAddresses();
        }
    }

    function renderQuickOrderCustomerCard(cObj, cPhone, cAddr, cCity, cState, cPin) {
        var savedSec = document.getElementById('coSavedAddressesSection');
        var countPill = document.getElementById('coSavedCountPill');
        var grid = document.getElementById('coSavedAddressesGrid');
        if (!savedSec || !grid) return;
        var loc = [cCity, cState].filter(Boolean).join(', ') + (cPin ? ' - ' + cPin : '');
        savedSec.style.display = 'block';
        if (countPill) countPill.textContent = 'CUSTOMER';
        grid.innerHTML =
            '<div class="co-address-card selected" data-qo-cust-card="1">' +
                '<div class="co-address-card-top">' +
                    '<div class="co-address-card-recipient">' +
                        '<span class="co-address-radio"><span class="co-address-radio-inner"></span></span>' +
                        '<span>' + escapeHtml(cObj.name || 'Customer') + '</span>' +
                    '</div>' +
                    '<div class="co-address-badges">' +
                        '<span class="co-addr-badge default">CUSTOMER</span>' +
                        '<span class="co-addr-badge shipping">DELIVER TO</span>' +
                    '</div>' +
                '</div>' +
                (cPhone
                    ? '<div class="co-address-card-phone">' +
                        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>' +
                        '<span>+91 ' + escapeHtml(cPhone) + '</span>' +
                      '</div>'
                    : '') +
                '<div class="co-address-card-body">' + escapeHtml(cAddr || 'Enter delivery address') + '</div>' +
                (loc ? '<div class="co-address-card-loc">' + escapeHtml(loc) + '</div>' : '') +
                '<div class="co-address-card-selected-bar">' +
                    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>' +
                    '<span>Selected for Delivery</span>' +
                '</div>' +
            '</div>';
    }

    function renderCustomerAddresses() {
        var addresses = window.DT_SAVED_ADDRESSES || [];
        var savedSec = document.getElementById('coSavedAddressesSection');
        var countPill = document.getElementById('coSavedCountPill');
        var grid = document.getElementById('coSavedAddressesGrid');
        var newBtn = document.getElementById('coNewAddressBtn');
        var manualForm = document.getElementById('coManualAddressForm');
        var saveRow = document.getElementById('coSaveAddressRow');

        if (!savedSec || !grid) return;

        if (addresses.length === 0) {
            savedSec.style.display = 'none';
            if (newBtn) newBtn.style.display = 'none';
            if (manualForm) manualForm.style.display = 'block';
            if (saveRow && window.DT_LOGGED_USER) saveRow.style.display = 'flex';
            return;
        }

        savedSec.style.display = 'block';
        if (newBtn) {
            newBtn.style.display = 'inline-flex';
            resetNewAddressBtn();
        }
        if (countPill) countPill.textContent = addresses.length + ' Saved';

        var html = '';
        addresses.forEach(function(addr, idx) {
            var recName = addr.recipient_name || addr.company_name || addr.name || 'Delivery Hub';
            var phone = addr.phone || addr.mobile || '';
            var line1 = addr.address_line1 || addr.address || '';
            var line2 = addr.address_line2 || '';
            var fullLine = [line1, line2].filter(Boolean).join(', ');
            var loc = `${addr.city || 'Surat'}, ${addr.state || 'Gujarat'} - ${addr.pincode || '395002'}`;
            var type = (addr.address_type || 'shipping').toLowerCase();
            var isDef = (Number(addr.is_default) === 1 || addr.is_default === true);

            var typeBadgeClass = 'shipping';
            var typeLabel = 'Shipping';
            if (type === 'billing') { typeBadgeClass = 'billing'; typeLabel = 'Billing'; }
            else if (type === 'warehouse') { typeBadgeClass = 'warehouse'; typeLabel = 'Godown'; }

            html += `
                <div class="co-address-card" data-idx="${idx}">
                    <div class="co-address-card-top">
                        <div class="co-address-card-recipient">
                            <span class="co-address-radio"><span class="co-address-radio-inner"></span></span>
                            <span>${escapeHtml(recName)}</span>
                        </div>
                        <div class="co-address-badges">
                            ${isDef ? '<span class="co-addr-badge default">Default</span>' : ''}
                            <span class="co-addr-badge ${typeBadgeClass}">${typeLabel}</span>
                        </div>
                    </div>
                    ${phone ? `
                        <div class="co-address-card-phone">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                            <span>+91 ${escapeHtml(phone)}</span>
                        </div>
                    ` : ''}
                    <div class="co-address-card-body">${escapeHtml(fullLine)}</div>
                    <div class="co-address-card-loc">${escapeHtml(loc)}</div>
                    <div class="co-address-card-selected-bar">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
                        <span>Selected for Delivery</span>
                    </div>
                </div>
            `;
        });

        grid.innerHTML = html;

        grid.querySelectorAll('.co-address-card').forEach(function(card) {
            card.addEventListener('click', function() {
                var idx = parseInt(card.dataset.idx, 10);
                selectAddressByIndex(idx);
            });
        });

        var defaultIdx = addresses.findIndex(function(a) { return (Number(a.is_default) === 1 && (a.address_type || 'shipping') === 'shipping'); });
        if (defaultIdx === -1) {
            defaultIdx = addresses.findIndex(function(a) { return Number(a.is_default) === 1; });
        }
        if (defaultIdx === -1) defaultIdx = 0;

        selectAddressByIndex(defaultIdx);
    }

    function selectAddressByIndex(idx) {
        var addresses = window.DT_SAVED_ADDRESSES || [];
        var addr = addresses[idx];
        if (!addr) return;
        coSelectedAddressId = addr.id ? parseInt(addr.id, 10) : null;

        var grid = document.getElementById('coSavedAddressesGrid');
        if (grid) {
            grid.querySelectorAll('.co-address-card').forEach(function(c, i) {
                c.classList.toggle('selected', i === idx);
            });
        }

        var addrInput = document.getElementById('coAddress');
        var pinInput = document.getElementById('coPincode');
        var cityInput = document.getElementById('coCity');
        var landmarkInput = document.getElementById('coLandmark');
        var manualForm = document.getElementById('coManualAddressForm');
        var saveRow = document.getElementById('coSaveAddressRow');

        var line1 = addr.address_line1 || addr.address || '';
        var line2 = addr.address_line2 || '';
        var fullLine = [line1, line2].filter(Boolean).join(', ');

        if (addrInput) addrInput.value = fullLine;
        if (pinInput) pinInput.value = addr.pincode || '';
        if (cityInput) cityInput.value = addr.city || '';
        setCoStateValue(addr.state || '');
        if (landmarkInput) landmarkInput.value = addr.landmark || '';

        if (addr.recipient_name && (!document.getElementById('coFullName').value.trim() || document.getElementById('coFullName').value === 'Guest')) {
            document.getElementById('coFullName').value = addr.recipient_name;
        }
        if (addr.phone && !document.getElementById('coWhatsApp').value.trim()) {
            document.getElementById('coWhatsApp').value = addr.phone.replace(/\D/g, '').slice(-10);
        }

        // HIDE the manual address form when a saved address card is selected!
        if (manualForm) manualForm.style.display = 'none';
        if (saveRow) saveRow.style.display = 'none';

        resetNewAddressBtn();
    }

    function resetNewAddressBtn() {
        var txt = document.getElementById('coNewAddressBtnText');
        var icon = document.getElementById('coNewAddressBtnIcon');
        if (txt) txt.textContent = 'New Address';
        if (icon) icon.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>';
    }

    window.coToggleNewAddress = function() {
        var manualForm = document.getElementById('coManualAddressForm');
        var isFormVisible = manualForm && manualForm.style.display === 'block';

        // In Reseller Quick Order mode, toggle editing the customer's address without clearing it or leaking reseller addresses
        if (coCustomSession && coCustomSession.customer) {
            var qTxt = document.getElementById('coNewAddressBtnText');
            var saveR = document.getElementById('coSaveAddressRow');
            if (saveR) saveR.style.display = 'none';
            if (isFormVisible) {
                var cObj = coCustomSession.customer;
                cObj.address = (document.getElementById('coAddress') || {}).value || cObj.address || '';
                cObj.city = (document.getElementById('coCity') || {}).value || cObj.city || '';
                cObj.state = (document.getElementById('coState') || {}).value || cObj.state || '';
                cObj.pincode = String((document.getElementById('coPincode') || {}).value || cObj.pincode || '').replace(/\D+/g, '').slice(0, 6);
                renderQuickOrderCustomerCard(cObj, String(cObj.phone || cObj.mobile || '').replace(/\D+/g, '').slice(-10), cObj.address, cObj.city, cObj.state, cObj.pincode);
                if (manualForm) manualForm.style.display = 'none';
                if (qTxt) qTxt.textContent = 'Edit Address';
                window.renderCheckoutItems();
            } else {
                if (manualForm) manualForm.style.display = 'block';
                if (qTxt) qTxt.textContent = 'Done Editing';
            }
            return;
        }

        var grid = document.getElementById('coSavedAddressesGrid');
        if (isFormVisible) {
            // Switch back to the selected saved address
            var addresses = window.DT_SAVED_ADDRESSES || [];
            if (addresses.length > 0) {
                var selectedIdx = 0;
                if (grid) {
                    var selCard = grid.querySelector('.co-address-card.selected');
                    if (selCard) selectedIdx = parseInt(selCard.dataset.idx, 10);
                }
                selectAddressByIndex(selectedIdx);
            }
        } else {
            // User wants to enter a new delivery address
            coSelectedAddressId = null;
            if (grid) {
                grid.querySelectorAll('.co-address-card').forEach(function(c) {
                    c.classList.remove('selected');
                });
            }

            var addrInput = document.getElementById('coAddress');
            var pinInput = document.getElementById('coPincode');
            var cityInput = document.getElementById('coCity');
            var landmarkInput = document.getElementById('coLandmark');
            var saveRow = document.getElementById('coSaveAddressRow');
            var saveCb = document.getElementById('coSaveAddressCheckbox');

            if (addrInput) { addrInput.value = ''; }
            if (pinInput) pinInput.value = '';
            if (cityInput) cityInput.value = '';
            setCoStateValue('');
            if (landmarkInput) landmarkInput.value = '';

            // Reveal manual input form
            if (manualForm) manualForm.style.display = 'block';
            if (saveRow && window.DT_LOGGED_USER) {
                saveRow.style.display = 'flex';
                if (saveCb) saveCb.checked = true;
            }

            var txt = document.getElementById('coNewAddressBtnText');
            var icon = document.getElementById('coNewAddressBtnIcon');
            if (txt) txt.textContent = 'Use Saved Address';
            if (icon) icon.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>';

            if (addrInput) addrInput.focus();
        }
    };

    window.coUseNewAddress = window.coToggleNewAddress;

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    window.openCheckoutModal = window.openCheckout;

    window.closeCheckout = function() {
        if (upiWatch && (upiWatch.order.reviewOnly || upiWatch.state === 'under_review' || upiWatch.state === 'hold')) {
            forgetUpi();
            currentOrderData = null;
            coActiveOrderNumber = window.coActiveOrderNumber = null;
        }
        coCustomSession = null;
        pauseUpi();
        setPlaceOrderButtonState(false, activePaymentMethod);
        var modal = document.getElementById('checkoutBackdrop');
        if (modal) {
            if (modal.dataset.directPayOnly === '1') {
                delete modal.dataset.directPayOnly;
                modal.querySelectorAll('.co-header, .co-progress-bar, .co-content-body').forEach(function(nd) { nd.style.display = ''; });
            }
            modal.classList.remove('active');
            modal.setAttribute('aria-hidden', 'true');
            modal.setAttribute('inert', '');
        }
        if (typeof window.dtSyncBodyScrollLock === 'function') {
            window.dtSyncBodyScrollLock();
        } else {
            document.body.style.overflow = '';
        }
        if (upiTimerInterval) clearInterval(upiTimerInterval);
        if (!coIsPlacingOrder) setPlaceOrderButtonState(false, activePaymentMethod);
    };

    window.closeCheckoutModal = window.closeCheckout;

    window.closeUpiStudio = function() {
        var bd = document.getElementById('checkoutBackdrop');
        if ((upiWatch && (upiWatch.order.reviewOnly || upiWatch.state === 'under_review' || upiWatch.state === 'hold')) || (bd && bd.dataset.directPayOnly === '1')) {
            if (upiWatch && (upiWatch.order.reviewOnly || upiWatch.state === 'under_review' || upiWatch.state === 'hold')) {
                forgetUpi();
            } else {
                pauseUpi();
            }
            var upiM = document.getElementById('coUpiModalOverlay');
            if (upiM) upiM.classList.remove('active');
            window.closeCheckout();
            return;
        }
        pauseUpi();
        var modal = document.getElementById('coUpiModalOverlay');
        if (modal) modal.classList.remove('active');
        if (upiTimerInterval) clearInterval(upiTimerInterval);
        coIsPlacingOrder = false;
        setPlaceOrderButtonState(false, activePaymentMethod);
    };

    window.selectPaymentMethod = function(method) {
        if (coIsPlacingOrder) return;
        if (upiWatch) {
            launchUpiStudio(null, upiWatch.order);
            return;
        }
        activePaymentMethod = method;
        document.querySelectorAll('.co-pay-option').forEach(function(opt) {
            opt.classList.toggle('selected', opt.dataset.method === method);
        });
        setPlaceOrderButtonState(false, method);
    };

    /* Render Cart Items */
    window.renderCheckoutItems = function() {
        var listContainer = document.getElementById('coItemsList');
        var countEl = document.getElementById('coItemCount');
        if (!listContainer) return;

        var cart = readCartSafe();
        var totalQty = cart.reduce(function(sum, item) { return sum + (item.qty || 1); }, 0);
        if (countEl) countEl.textContent = totalQty;

        if (cart.length === 0) {
            listContainer.innerHTML = '<div style="text-align:center;padding:20px;font-size:0.8rem;color:#8E877D;">Your bag is empty</div>';
            return;
        }

        var subtotal = 0;
        var html = '';

        cart.forEach(function(item) {
            var isFs = String(item.selling_type || item.product_type || '').toLowerCase() === 'full_set';
            var fsPcs = isFs ? Math.max(1, parseInt(item.full_set_pieces || 1, 10) || 1) : 1;
            var itemMcq = isFs ? 1 : Math.max(1, parseInt(item.mcq || 1, 10) || 1);
            var priceNum = parseFloat(String(item.price || '0').replace(/[^0-9.]/g, '')) || 0;
            var perPc = parseFloat(String(item.per_piece_price || '0').replace(/[^0-9.]/g, '')) || 0;
            if (isFs && fsPcs > 1 && perPc <= 0) perPc = Math.round((priceNum / fsPcs) * 100) / 100;
            var qty = parseInt(item.qty || item.quantity || 1, 10) || 1;
            var itemTotal = priceNum * qty;
            subtotal += itemTotal;
            var rawImg = String(item.image || item.img || '').trim();
            var safeImgRaw = /^(?:\/(?!\/)|https?:\/\/)/i.test(rawImg) ? rawImg : '/assets/images/no-image.svg';
            var escCo = function(s) {
                return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
            };
            var imgSrc = escCo(safeImgRaw);
            var itemName = escCo(item.name || item.title || 'Ethnic Attire');
            var safeSize = item.size ? escCo(item.size) : '';
            var safeColor = item.color ? escCo(item.color) : '';
            var coMeta = isFs
                ? `<strong>Full Set (${fsPcs} pcs/set)</strong> | ${qty} ${qty === 1 ? 'Set' : 'Sets'} (${qty * fsPcs} pcs)${perPc > 0 ? ' @ ₹' + Math.round(perPc).toLocaleString('en-IN') + '/pc' : ''}`
                : `${safeSize ? 'Size: <strong>' + safeSize + '</strong> | ' : ''}${safeColor ? 'Color: <strong>' + safeColor + '</strong> | ' : ''}Qty: <strong>${qty}${itemMcq > 1 ? ' pcs (MCQ ' + itemMcq + ')' : ''}</strong>`;

            html += `
                <div class="co-item-row">
                    <img src="${imgSrc}" alt="${itemName}" class="co-item-img" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" decoding="async" loading="lazy">
                    <div class="co-item-info">
                        <div class="co-item-name">${itemName}</div>
                        <div class="co-item-meta">${coMeta}</div>
                        <div class="co-item-price">₹${Math.round(itemTotal).toLocaleString('en-IN')}</div>
                    </div>
                </div>
            `;
        });

        listContainer.innerHTML = html;

        var afterDisc = Math.max(0, subtotal - appliedDiscountAmount);
        var shippingFee = (subtotal > 0 && afterDisc < FREE_SHIPPING_THRESHOLD) ? STANDARD_SHIPPING_RATE : 0;
        var codFee = (subtotal > 0 && typeof activePaymentMethod !== 'undefined' && activePaymentMethod === 'cod') ? Number(window._coLiveCodFee || 0) : 0;
        var otherFee = subtotal > 0 ? Number(window._coLiveOtherCharges || 0) : 0;
        var gstMode = String(window._coLiveGstMode || 'inclusive').toLowerCase();
        var gstRate = Number(window._coLiveGstRate != null ? window._coLiveGstRate : 5);
        var gstAmt = gstRate > 0 && afterDisc > 0
            ? (gstMode === 'exclusive'
                ? Math.round(afterDisc * (gstRate / 100) * 100) / 100
                : Math.round((afterDisc - (afterDisc / (1 + gstRate / 100))) * 100) / 100)
            : 0;
        var grandTotal = Math.round((afterDisc + (gstMode === 'exclusive' ? gstAmt : 0) + shippingFee + codFee + otherFee) * 100) / 100;
        var subtotalEl = document.getElementById('coSubtotalVal');
        var discountRow = document.getElementById('coDiscountRow');
        var discountEl = document.getElementById('coDiscountVal');
        var shippingEl = document.getElementById('coShippingVal');
        var codRow = document.getElementById('coCodFeeRow');
        var codEl = document.getElementById('coCodFeeVal');
        var otherRow = document.getElementById('coOtherChargesRow');
        var otherEl = document.getElementById('coOtherChargesVal');
        var gstLbl = document.getElementById('coGstLabel');
        var gstValEl = document.getElementById('coGstVal');
        var grandTotalEl = document.getElementById('coGrandTotalVal');

        if (subtotalEl) subtotalEl.textContent = '₹' + subtotal.toLocaleString('en-IN');
        if (discountRow && discountEl) {
            if (appliedDiscountAmount > 0) {
                discountRow.style.display = 'flex';
                discountEl.textContent = '-₹' + appliedDiscountAmount.toLocaleString('en-IN');
            } else {
                discountRow.style.display = 'none';
            }
        }
        if (shippingEl) {
            if (shippingFee > 0) {
                shippingEl.textContent = '₹' + shippingFee.toLocaleString('en-IN');
                shippingEl.style.color = '#111827';
            } else {
                shippingEl.textContent = 'FREE DISPATCH';
                shippingEl.style.color = '#15803D';
            }
        }
        if (codRow && codEl) {
            codRow.style.display = codFee > 0 ? 'flex' : 'none';
            codEl.textContent = '₹' + codFee.toLocaleString('en-IN');
        }
        if (otherRow && otherEl) {
            otherRow.style.display = otherFee > 0 ? 'flex' : 'none';
            otherEl.textContent = '₹' + otherFee.toLocaleString('en-IN');
        }
        if (gstLbl && gstValEl) {
            gstLbl.textContent = gstRate > 0 ? ('GST (' + gstRate + '%)') : 'GST & Taxes';
            gstValEl.textContent = gstAmt > 0
                ? (gstMode === 'exclusive' ? ('+₹' + gstAmt.toLocaleString('en-IN')) : ('₹' + gstAmt.toLocaleString('en-IN') + ' (Incl.)'))
                : 'Included';
        }
        if (grandTotalEl) grandTotalEl.textContent = '₹' + grandTotal.toLocaleString('en-IN');

        // Hydrate authoritative live pricing from D1 (/api/cart.php) with AbortController & retry safety
        if (subtotal > 0) {
            var qStateEl = document.getElementById('coState');
            var qState = qStateEl ? qStateEl.value.trim() : '';
            var itemSig = cart.map(function(it) {
                return [it.id || it.product_id || '', it.variant_id || it.color || '', it.size || '', it.qty || 1].join(':');
            }).join(',');
            var qSig = [subtotal, appliedDiscountAmount, activePaymentMethod || '', qState, appliedCouponCode || '', itemSig].join('|');
            if (window._coLastQuoteSig !== qSig && window._coPendingQuoteSig !== qSig) {
                if (window._coQuoteAbort) { try { window._coQuoteAbort.abort(); } catch (_a) {} }
                var qCtrl = typeof AbortController === 'function' ? new AbortController() : null;
                window._coQuoteAbort = qCtrl;
                window._coPendingQuoteSig = qSig;
                var qSeq = (window._coQuoteSeq = (window._coQuoteSeq || 0) + 1);
                fetch('/api/cart.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    signal: qCtrl ? qCtrl.signal : undefined,
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'summary',
                        items: cart,
                        coupon_code: appliedCouponCode || '',
                        payment_method: activePaymentMethod || '',
                        state: qState
                    })
                }).then(function(r) {
                    if (!r.ok) return null;
                    return r.json().catch(function() { return null; });
                }).then(function(q) {
                    if (qSeq !== window._coQuoteSeq) return;
                    if (!q || !q.success || !q.pricing) return;
                    window._coLastQuoteSig = qSig;
                    var pr = q.pricing;
                    if (pr.free_shipping_threshold != null) FREE_SHIPPING_THRESHOLD = Number(pr.free_shipping_threshold);
                    if (pr.shipping_rate != null) STANDARD_SHIPPING_RATE = Number(pr.shipping_rate);
                    window._coLiveCodFee = Number(pr.cod_fee || 0);
                    window._coLiveOtherCharges = Number(pr.other_charges || 0);
                    window._coLiveGstMode = pr.gst_mode || 'inclusive';
                    window._coLiveGstRate = pr.gst_rate != null ? Number(pr.gst_rate) : 5;
                    if (shippingEl) {
                        if (Number(pr.shipping_fee || 0) > 0) {
                            shippingEl.textContent = '₹' + Number(pr.shipping_fee).toLocaleString('en-IN');
                            shippingEl.style.color = '#111827';
                        } else {
                            shippingEl.textContent = 'FREE DISPATCH';
                            shippingEl.style.color = '#15803D';
                        }
                    }
                    if (codRow && codEl) {
                        codRow.style.display = Number(pr.cod_fee || 0) > 0 ? 'flex' : 'none';
                        codEl.textContent = '₹' + Number(pr.cod_fee || 0).toLocaleString('en-IN');
                    }
                    if (otherRow && otherEl) {
                        otherRow.style.display = Number(pr.other_charges || 0) > 0 ? 'flex' : 'none';
                        otherEl.textContent = '₹' + Number(pr.other_charges || 0).toLocaleString('en-IN');
                    }
                    if (gstLbl && gstValEl) {
                        var gR = Number(pr.gst_rate || 0);
                        var gA = Number(pr.gst_amount || 0);
                        var gType = pr.is_intra_state === false ? 'IGST' : 'CGST+SGST';
                        gstLbl.textContent = gR > 0 ? ('GST ' + gR + '% (' + gType + ')') : 'GST & Taxes';
                        gstValEl.textContent = gA > 0
                            ? (pr.gst_mode === 'exclusive' ? ('+₹' + gA.toLocaleString('en-IN')) : ('₹' + gA.toLocaleString('en-IN') + ' (Incl.)'))
                            : 'Nil';
                    }
                    if (grandTotalEl) grandTotalEl.textContent = '₹' + Number(pr.total_amount || 0).toLocaleString('en-IN');
                    window._coLiveQuoteTotal = Number(pr.total_amount || 0);
                    window._coLiveQuoteSig = qSig;
                }).catch(function() {}).finally(function() {
                    if (qSeq === window._coQuoteSeq) {
                        window._coPendingQuoteSig = '';
                        window._coQuoteAbort = null;
                    }
                });
            }
        }
    };

    /* Coupon Logic — Server-Verified via DiscountEngine (/api/coupons.php) */
    function applyCoupon() {
        var input = document.getElementById('coCouponInput');
        var msg = document.getElementById('coCouponMessage');
        var applyBtn = document.getElementById('coApplyCouponBtn');
        if (!input) return;

        var code = input.value.trim().toUpperCase();
        if (!code) {
            appliedDiscountAmount = 0;
            appliedCouponCode = '';
            if (msg) {
                msg.style.display = 'block';
                msg.style.color = '#DC2626';
                msg.textContent = 'Please enter a coupon code.';
            }
            window.renderCheckoutItems();
            return;
        }

        var cart = readCartSafe();
        var subtotal = cart.reduce(function(sum, item) {
            var priceNum = parseFloat(String(item.price || '0').replace(/[^0-9.]/g, '')) || 0;
            return sum + (priceNum * (parseInt(item.qty || item.quantity || 1, 10) || 1));
        }, 0);

        var resolvedChannel = 'retail';
        if (window.DT_LOGGED_USER && (window.DT_LOGGED_USER.type || window.DT_LOGGED_USER.role)) {
            resolvedChannel = String(window.DT_LOGGED_USER.type || window.DT_LOGGED_USER.role).toLowerCase();
            if (resolvedChannel === 'wholesaler') resolvedChannel = 'wholesale';
            if (resolvedChannel === 'customer') resolvedChannel = 'retail';
        } else if (window.location.pathname.indexOf('wholesale') !== -1) {
            resolvedChannel = 'wholesale';
        } else if (window.location.pathname.indexOf('retailer') !== -1) {
            resolvedChannel = 'retailer';
        } else if (window.location.pathname.indexOf('reseller') !== -1) {
            resolvedChannel = 'reseller';
        }

        var phoneEl = document.getElementById('coWhatsApp');
        var phoneVal = phoneEl ? phoneEl.value.trim() : '';
        var custId = (window.DT_LOGGED_USER && window.DT_LOGGED_USER.id) ? String(window.DT_LOGGED_USER.id) : '';

        if (applyBtn) {
            applyBtn.disabled = true;
            applyBtn.textContent = 'Checking...';
        }

        var qs = new URLSearchParams({
            action: 'validate',
            code: code,
            subtotal: String(subtotal),
            channel: resolvedChannel
        });
        if (phoneVal) qs.set('phone', phoneVal);
        if (custId) qs.set('customer_id', custId);

        fetch('/api/coupons.php?' + qs.toString(), { credentials: 'same-origin' })
            .then(function(r) {
                return r.json().catch(function() { return null; }).then(function(data) {
                    if (!r.ok) {
                        return { success: false, message: (data && (data.message || data.error)) || 'Coupon validation failed.' };
                    }
                    return data;
                });
            })
            .then(function(res) {
                if (res && res.success && Number(res.discount) > 0) {
                    appliedDiscountAmount = Math.round(Number(res.discount));
                    appliedCouponCode = res.code || code;
                    if (msg) {
                        msg.style.display = 'block';
                        msg.style.color = '#15803D';
                        msg.textContent = res.message || ('Coupon ' + appliedCouponCode + ' applied! You saved ₹' + appliedDiscountAmount.toLocaleString('en-IN') + '.');
                    }
                } else {
                    appliedDiscountAmount = 0;
                    appliedCouponCode = '';
                    if (msg) {
                        msg.style.display = 'block';
                        msg.style.color = '#DC2626';
                        msg.textContent = (res && res.message) ? res.message : 'Invalid or inapplicable coupon code. Try FESTIVE25 or ROYAL10.';
                    }
                }
                window.renderCheckoutItems();
            })
            .catch(function() {
                appliedDiscountAmount = 0;
                appliedCouponCode = '';
                if (msg) {
                    msg.style.display = 'block';
                    msg.style.color = '#DC2626';
                    msg.textContent = 'Unable to verify coupon right now. Please try again.';
                }
                window.renderCheckoutItems();
            })
            .finally(function() {
                if (applyBtn) {
                    applyBtn.disabled = false;
                    applyBtn.textContent = 'Apply';
                }
            });
    }

    /* Master Order Placement — With Enterprise Idempotency & Double-Submission Locking */
    function handlePlaceOrder() {
        if (coIsPlacingOrder) {
            console.warn('[Checkout] Order placement already in progress.');
            return;
        }

        if (upiWatch) {
            launchUpiStudio(null, upiWatch.order);
            return;
        }
        var fullName = document.getElementById('coFullName').value.trim();
        var whatsApp = document.getElementById('coWhatsApp').value.trim();
        var email = document.getElementById('coEmail').value.trim();
        var address = document.getElementById('coAddress').value.trim();
        var pincode = document.getElementById('coPincode').value.trim();
        var city = document.getElementById('coCity').value.trim();
        var state = document.getElementById('coState').value.trim();
        var landmark = document.getElementById('coLandmark') ? document.getElementById('coLandmark').value.trim() : '';
        var note = document.getElementById('coNote').value.trim();

        if (!fullName) { showCoNotice('Please enter your Full Name.', false); document.getElementById('coFullName').focus(); return; }
        if (!whatsApp || whatsApp.length < 10) { showCoNotice('Please enter a valid 10-digit WhatsApp number.', false); document.getElementById('coWhatsApp').focus(); return; }
        if (!address) { showCoNotice('Please enter your Delivery Address.', false); document.getElementById('coAddress').focus(); return; }
        if (!pincode || pincode.length < 6) { showCoNotice('Please enter a valid 6-digit Pincode.', false); document.getElementById('coPincode').focus(); return; }

        var cart = readCartSafe();
        if (cart.length === 0) { showCoNotice('Your bag is empty.', false); return; }

        // IMMEDIATE IN-FLIGHT LOCK: Prevent rapid double-clicks from creating duplicate orders
        coIsPlacingOrder = true;

        var subtotal = cart.reduce(function(sum, item) {
            var p = parseFloat(String(item.price || '0').replace(/[^0-9.]/g, '')) || 0;
            return sum + (p * (parseInt(item.qty || item.quantity || 1, 10) || 1));
        }, 0);
        var afterDisc = Math.max(0, subtotal - appliedDiscountAmount);
        var shippingFee = (subtotal > 0 && afterDisc < FREE_SHIPPING_THRESHOLD) ? STANDARD_SHIPPING_RATE : 0;
        var grandTotal = afterDisc + shippingFee;
        var liveQSigNow = JSON.stringify({
            items: cart.map(function(it) { return [it.id || it.product_id || '', it.variant_id || it.color || '', it.size || '', parseInt(it.qty || it.quantity || 1, 10) || 1]; }),
            coupon: appliedCouponCode || '',
            method: activePaymentMethod || '',
            state: state || ''
        });
        if (window._coLiveQuoteSig === liveQSigNow && Number(window._coLiveQuoteTotal) > 0) {
            grandTotal = Number(window._coLiveQuoteTotal);
        }

        // Reuse active session order number & idempotency key ONLY when items/address/coupon are unchanged
        var nextAttemptSig = JSON.stringify({
            items: cartKey(cart),
            coupon: appliedCouponCode || '',
            addr: [address, pincode, city, state, whatsApp].join('|')
        });
        if (coActiveOrderNumber && coOrderAttemptSig && coOrderAttemptSig !== nextAttemptSig) {
            coActiveOrderNumber = null;
            coActiveIdempotencyKey = null;
        }
        coOrderAttemptSig = nextAttemptSig;
        if (!coActiveOrderNumber) {
            var range = 900000;
            var maxUint32 = 0x100000000; // 2^32
            var limit = Math.floor(maxUint32 / range) * range;
            var rand;
            do {
                rand = crypto.getRandomValues(new Uint32Array(1))[0];
            } while (rand >= limit);
            var randomHex = 100000 + (rand % range);
            coActiveOrderNumber = 'DT-ORD-' + randomHex;
        }
        if (!coActiveIdempotencyKey) {
            coActiveIdempotencyKey = (window.crypto && typeof window.crypto.randomUUID === 'function')
                ? window.crypto.randomUUID()
                : ('dt_co_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10));
        }
        var orderNum = coActiveOrderNumber;
        window.coActiveOrderNumber = orderNum;

        var fullAddr = [address, (landmark ? 'Near ' + landmark : ''), city, state, pincode].filter(Boolean).join(', ');

        var resolvedChannel = 'retail';
        if (window.location.pathname.indexOf('wholesale') !== -1 || (window.DT_LOGGED_USER && window.DT_LOGGED_USER.type === 'wholesale')) {
            resolvedChannel = 'wholesale';
        } else if (window.location.pathname.indexOf('retailer') !== -1 || (window.DT_LOGGED_USER && window.DT_LOGGED_USER.type === 'retailer')) {
            resolvedChannel = 'retailer';
        } else if (window.location.pathname.indexOf('reseller') !== -1 || (window.DT_LOGGED_USER && window.DT_LOGGED_USER.type === 'reseller')) {
            resolvedChannel = 'reseller';
        }

        var orderPayload = {
            order_number: orderNum,
            customer_name: fullName,
            customer_phone: whatsApp,
            customer_email: email,
            gateway: activePaymentMethod,
            amount: grandTotal,
            channel: resolvedChannel,
            address: fullAddr,
            city: city,
            state: state,
            pincode: pincode,
            landmark: landmark,
            note: note,
            items: cart
        };

        setPlaceOrderButtonState(true, activePaymentMethod);

        var coCsrfTok = (document.querySelector('meta[name="csrf-token"]')?.getAttribute('content')) || window.DT_CSRF_TOKEN || window.DT_ADMIN_CSRF_TOKEN || '';

        // Auto-save delivery address to customer profile if enabled (never overwrite personal book with reseller end-customer)
        var saveRow = document.getElementById('coSaveAddressRow');
        var saveCheckbox = document.getElementById('coSaveAddressCheckbox');
        if (!(coCustomSession && coCustomSession.skipSaveAddress) && saveRow && saveRow.style.display !== 'none' && saveCheckbox && saveCheckbox.checked && window.DT_LOGGED_USER) {
            var makeDef = (!window.DT_SAVED_ADDRESSES || window.DT_SAVED_ADDRESSES.length === 0) ? 1 : 0;
            fetch('/api/auth.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': coCsrfTok
                },
                body: JSON.stringify({
                    action: 'save_address',
                    csrf_token: coCsrfTok,
                    is_new: 1,
                    recipient_name: fullName,
                    phone: whatsApp,
                    address_line1: address,
                    address_line2: landmark,
                    city: city,
                    state: state,
                    pincode: pincode,
                    address_type: 'shipping',
                    is_default: makeDef,
                    is_default_shipping: makeDef
                })
            }).then(function(r) { return r.ok ? r.json().catch(function() { return null; }) : null; }).then(function(res) {
                if (res && res.addresses) {
                    window.DT_SAVED_ADDRESSES = res.addresses;
                    if (Array.isArray(window.b2bAddresses)) {
                        window.b2bAddresses = res.addresses;
                        if (typeof window.renderAddresses === 'function') window.renderAddresses();
                    }
                    renderCustomerAddresses();
                }
            }).catch(function() {});
        }

        // 1. Save or Reuse Base Order in MySQL / D1 with full Idempotency
        var orderFormData = new URLSearchParams();
        orderFormData.append('action', 'create');
        orderFormData.append('csrf_token', coCsrfTok);
        orderFormData.append('idempotency_key', coActiveIdempotencyKey);
        orderFormData.append('order_number', orderNum);
        orderFormData.append('customer_name', fullName);
        orderFormData.append('customer_phone', whatsApp);
        orderFormData.append('channel', resolvedChannel);
        if (coSelectedAddressId) {
            orderFormData.append('shipping_address_id', String(coSelectedAddressId));
        }
        if (window.DT_LOGGED_USER && window.DT_LOGGED_USER.id) {
            orderFormData.append('customer_id', window.DT_LOGGED_USER.id);
        }
        if (email) {
            orderFormData.append('customer_email', email);
        }
        if (note) {
            orderFormData.append('note', note);
        }
        if (appliedCouponCode) {
            orderFormData.append('coupon_code', appliedCouponCode);
            orderFormData.append('discount', appliedDiscountAmount);
        }
        orderFormData.append('payment_method', activePaymentMethod);
        orderFormData.append('shipping_address', fullAddr);
        orderFormData.append('city', city);
        orderFormData.append('state', state);
        orderFormData.append('pincode', pincode);
        orderFormData.append('shipping_city', city);
        orderFormData.append('shipping_state', state);
        orderFormData.append('shipping_pincode', pincode);
        orderFormData.append('items', JSON.stringify(cart));

        fetch('/api/orders.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'X-CSRF-Token': coCsrfTok, 'X-Idempotency-Key': coActiveIdempotencyKey },
            body: orderFormData
        })
        .then(function(r) {
            return r.json().catch(function() { return {}; }).then(function(res) {
                if (r.status === 409 && res.conflict) {
                    coActiveIdempotencyKey = null;
                    coActiveOrderNumber = null;
                }
                if (!r.ok || !res || !res.success) {
                    throw new Error((res && res.message) || 'Could not create order in database. Please verify your items and address.');
                }
                return res;
            });
        })
        .then(function(res) {
            if (res.order) {
                if (res.order.order_number) {
                    orderNum = res.order.order_number;
                    coActiveOrderNumber = orderNum;
                    window.coActiveOrderNumber = orderNum;
                    orderPayload.order_number = orderNum;
                }
                if (Number(res.order.total_amount) > 0) {
                    grandTotal = Number(res.order.total_amount);
                    orderPayload.amount = grandTotal;
                }
            }
            if (activePaymentMethod === 'cod' || activePaymentMethod === 'whatsapp') {
                return { success: true, gateway: activePaymentMethod, order_created: true };
            }
            orderPayload.csrf_token = coCsrfTok;
            return fetch('/api/payment/create_order.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': coCsrfTok },
                body: JSON.stringify(orderPayload)
            }).then(function(r) {
                return r.json().catch(function() { return {}; }).then(function(data) {
                    if (!r.ok || !data || !data.success) {
                        throw new Error((data && (data.error || data.message)) || 'Payment gateway initialization failed.');
                    }
                    return data;
                });
            });
        })
        .then(function(data) {
            coIsPlacingOrder = false;
            setPlaceOrderButtonState(false, activePaymentMethod);

            currentOrderData = {
                order_number: orderNum,
                amount: grandTotal,
                payment_method: activePaymentMethod,
                customer_name: fullName,
                customer_phone: whatsApp,
                customer_email: email,
                address: `${address}, ${city}, ${state} - ${pincode}`,
                note: note,
                cart: cart.slice(),
                cartKey: cartKey(cart),
                skipCartClear: Boolean(coCustomSession && coCustomSession.skipCartClear),
                onComplete: coCustomSession && typeof coCustomSession.onComplete === 'function' ? coCustomSession.onComplete : null
            };

            if (activePaymentMethod === 'direct_upi' && data.gateway === 'direct_upi' && data.success && data.data &&
                data.order_number === orderNum && data.amount === grandTotal && data.currency === 'INR') {
                launchUpiStudio(data.data, currentOrderData);
            } else if (activePaymentMethod === 'razorpay' && data.gateway === 'razorpay' && data.success && data.gateway_order_id) {
                launchRazorpayCheckout(data, currentOrderData);
            } else if (data.order_created && ['cod','whatsapp'].includes(activePaymentMethod)) {
                completeOrderSuccess(orderNum, currentOrderData);
            } else {
                throw new Error('Unable to validate the payment session. Check your existing order before proceeding.');
            }
        })
        .catch(function(err) {
            coIsPlacingOrder = false;
            setPlaceOrderButtonState(false, activePaymentMethod);
            showCoNotice((err && err.message) ? err.message : 'Unable to place order right now. Please try again.', false);
        });
    }

    /* Shared bridge for B2B Quick Order: launch REAL Direct UPI / Razorpay overlay without altering unrelated cart */
    window.dtLaunchDirectPayment = function(method, createOrderRes, orderMeta) {
        var m = String(method || '').toLowerCase();
        if (!createOrderRes || !createOrderRes.success || !orderMeta || !orderMeta.order_number) return false;
        activePaymentMethod = m;
        currentOrderData = Object.assign({ skipCartClear: true }, orderMeta, { payment_method: m });
        var revealBackdrop = function() {
            var bd = document.getElementById('checkoutBackdrop');
            if (!bd) return;
            bd.dataset.directPayOnly = '1';
            bd.querySelectorAll('.co-header, .co-progress-bar, .co-content-body').forEach(function(nd) { nd.style.display = 'none'; });
            bd.removeAttribute('inert');
            bd.setAttribute('aria-hidden', 'false');
            bd.classList.add('active');
            if (typeof window.dtSyncBodyScrollLock === 'function') {
                window.dtSyncBodyScrollLock();
            } else {
                document.body.style.overflow = 'hidden';
            }
        };
        if (m === 'direct_upi') {
            if (createOrderRes.gateway !== 'direct_upi' || !createOrderRes.data ||
                createOrderRes.order_number !== orderMeta.order_number ||
                !(Number(createOrderRes.amount) > 0) || createOrderRes.currency !== 'INR') {
                return false;
            }
            if (!el('coUpiModalOverlay')) return false;
            currentOrderData.amount = Number(createOrderRes.amount);
            revealBackdrop();
            launchUpiStudio(createOrderRes.data, currentOrderData);
            return true;
        }
        if (m === 'razorpay') {
            if (createOrderRes.gateway !== 'razorpay' || !createOrderRes.gateway_order_id) {
                return false;
            }
            revealBackdrop();
            launchRazorpayCheckout(createOrderRes, currentOrderData);
            return true;
        }
        return false;
    };

    /* Direct UPI. A return from an app is a reason to check the server, never a receipt. */
    var upiWatch = null;
    var pendingKey = 'dt.upi.review.v2';
    function el(id) { return document.getElementById(id); }
    function cartKey(items) {
        return JSON.stringify((items || []).map(function(it) {
            return [it.product_id || it.id, it.variant_id, it.color, it.size, it.lot_type,
                it.qty || it.quantity || 1, it.price, it.sku];
        }));
    }
    function rememberUpi(w) {
        if (w.order.reviewOnly) return;
        try {
            // No buyer details, UTR, app link or credentials in tab storage.
            sessionStorage.setItem(pendingKey, JSON.stringify({
                number: w.order.order_number, amount: w.order.amount, placed: w.placed, path: location.pathname + location.search,
                cartKey: w.order.cartKey, owner: String((window.DT_LOGGED_USER || {}).id || '')
            }));
        } catch { /* Private browsing may disable storage. */ }
    }
    function pauseUpi() {
        if (!upiWatch) return;
        var w = upiWatch;
        w.open = false;
        clearTimeout(w.poll);
        clearTimeout(w.intent);
        clearInterval(upiTimerInterval);
        if (w.read) w.read.abort();
        w.read = null;
    }
    function forgetUpi() {
        pauseUpi();
        var previous = upiWatch;
        upiWatch = null;
        try {
            var item = JSON.parse(sessionStorage.getItem(pendingKey));
            if (item && previous && item.number === previous.order.order_number) sessionStorage.removeItem(pendingKey);
        } catch { /* Storage can be unavailable in a private tab. */ }
    }
    function paymentTools(visible) {
        [el('coUpiQrSection'), el('coDirectUpiIntentBtn').parentElement,
            el('coUpiVpaText').parentElement.parentElement, el('coUpiCountdown').parentElement.parentElement]
            .forEach(function(node) { node.style.display = visible ? (node.dataset.display || '') : 'none'; });
    }
    function showClaim(visible) {
        el('coUpiUtrInput').parentElement.parentElement.style.display = visible ? '' : 'none';
    }
    function setReviewMessage(message) {
        var field = el('dtUpiState');
        if (field && field.textContent !== message) field.textContent = message;
    }
    function renderReview(w, state) {
        if (w !== upiWatch || !w.open) return;
        w.state = state;
        var claim = state === 'awaiting_utr' || state === 'rejected';
        if (state !== 'awaiting_utr') {
            w.showPayment = false;
            clearTimeout(w.intent);
        }
        paymentTools(w.showPayment);
        showClaim(claim);
        var allowReopen = !w.order.reviewOnly && state === 'awaiting_utr' && !w.showPayment;
        el('dtUpiReopen').hidden = !allowReopen;
        el('dtUpiReopen').style.display = allowReopen ? 'inline-flex' : 'none';
        var text = {
            awaiting_utr: 'After paying, enter your 12-digit UTR for merchant review. If debited, do not pay again.',
            under_review: 'Reference received. This screen updates automatically when the store verifies the bank credit. Do not pay again.',
            rejected: 'We could not match that reference. Check your UTR or contact support. Do not pay again.',
            hold: 'This order needs attention. Track the order or contact support. Do not pay again.',
            checking: 'Checking your payment status…'
        };
        setReviewMessage(text[state] || text.hold);
    }
    function applyReview(w, data) {
        if (upiWatch !== w || !w.open) return;
        if (!data || data.success !== true || data.order_number !== w.order.order_number ||
            data.currency !== 'INR' || data.amount !== w.order.amount ||
            !['direct_upi','upi_direct','upi'].includes(data.gateway)) {
            renderReview(w, 'hold');
            return;
        }
        if (data.payment_status === 'paid' && data.verified === true && data.review_status === 'confirmed') {
            var order = w.order;
            forgetUpi();
            el('coUpiModalOverlay').classList.remove('active');
            completeOrderSuccess(order.order_number, order, data.reference);
            return;
        }
        renderReview(w, data.payment_status === 'pending' &&
            ['awaiting_utr','under_review','rejected'].includes(data.review_status) ? data.review_status : 'hold');
    }
    async function checkUpi() {
        var w = upiWatch;
        if (!w || !w.open || w.read || w.saving || document.hidden) return;
        clearTimeout(w.poll);
        var controller = w.read = new AbortController();
        var timeout = setTimeout(function() { controller.abort(); }, 10000);
        try {
            var response = await fetch('/api/payments/upi_status.php?order_number=' + encodeURIComponent(w.order.order_number),
                { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
            var data = await response.json();
            if (w.read !== controller || w !== upiWatch || !w.open) return;
            if ([401,403,404].includes(response.status)) {
                renderReview(w, 'hold');
                setReviewMessage('Sign in to the original account and check this order. Do not pay again.');
                return;
            }
            if (!response.ok || !data.success) throw new Error('Unavailable');
            w.errors = 0;
            applyReview(w, data);
        } catch {
            if (w === upiWatch && w.open && w.read === controller) {
                w.errors++;
                setReviewMessage('Unable to check right now. Reconnect and check status. Do not pay again.');
            }
        } finally {
            clearTimeout(timeout);
            if (w.read === controller) {
                w.read = null;
                if (w === upiWatch && w.open && !document.hidden && w.state !== 'hold') {
                    var elapsed = Date.now() - w.opened;
                    var delay = w.errors ? Math.min(60000, 5000 * Math.pow(2, w.errors)) :
                        elapsed < 60000 ? 5000 : elapsed < 300000 ? 12000 : 30000;
                    if (elapsed < 1800000) w.poll = setTimeout(checkUpi, delay);
                    else setReviewMessage('Automatic checks paused. Use Check status to resume. Do not pay again.');
                }
            }
        }
    }
    function resumeUpi() {
        var w = upiWatch;
        if (!w || !w.open || document.hidden) return;
        if (w.left) {
            w.showPayment = false;
            w.left = false;
            paymentTools(false);
        }
        if (!w.startedAt) w.startedAt = w.opened || Date.now();
        w.opened = w.startedAt;
        checkUpi();
    }
    document.addEventListener('visibilitychange', function() {
        if (document.hidden && upiWatch) {
            upiWatch.left = true;
            clearTimeout(upiWatch.intent);
            clearTimeout(upiWatch.poll);
        } else resumeUpi();
    });
    ['pageshow','online','focus'].forEach(function(name) { window.addEventListener(name, resumeUpi); });

    function setupUpiPanel() {
        if (el('dtUpiState')) return;
        var card = el('coUpiModalOverlay').querySelector('.co-upi-modal-card');
        card.style.maxHeight = 'min(90dvh,100%)';
        card.style.overflowY = 'auto';
        var input = el('coUpiUtrInput');
        input.inputMode = 'numeric';
        input.autocomplete = 'off';
        input.setAttribute('aria-label','12-digit bank UTR');
        input.style.minWidth = '0';
        input.parentElement.style.flexWrap = 'wrap';
        input.style.flex = '1 1 138px';
        input.addEventListener('input', function() { this.value = this.value.replace(/\D/g,'').slice(0,12); });
        el('coSubmitUtrBtn').textContent = 'Submit UTR';
        [el('coUpiVpaText').parentElement.parentElement, el('coUpiCountdown').parentElement.parentElement]
            .forEach(function(node) { node.dataset.display = node.style.display; });
        var panel = document.createElement('div');
        panel.style.cssText = 'font:600 13px/1.45 Inter,sans-serif;color:#513708;background:#fff8df;padding:10px 12px;border-radius:10px;margin-bottom:12px;overflow-wrap:anywhere';
        panel.innerHTML = '<div role="status" aria-live="polite" id="dtUpiState"></div>' +
            '<div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;justify-content:center">' +
            '<button id="dtUpiCheck" class="co-coupon-btn dt-btn dt-btn-pale" style="min-height:40px" type="button">Check status</button>' +
            '<a id="dtUpiTrack" class="co-coupon-btn dt-btn dt-btn-pale" style="display:inline-flex;align-items:center;min-height:40px">Track order</a></div>' +
            '<button type="button" id="dtUpiReopen" class="co-coupon-btn dt-btn dt-btn-gold" style="margin-top:6px;min-height:40px" hidden>Unpaid? Show QR</button>';
        card.insertBefore(panel, el('coUpiQrSection'));
        el('dtUpiCheck').onclick = resumeUpi;
        el('dtUpiTrack').onclick = function() {
            if (upiWatch) {
                forgetUpi();
                coActiveIdempotencyKey = coActiveOrderNumber = window.coActiveOrderNumber = null;
            }
        };
        el('dtUpiReopen').onclick = async function() {
            var w = upiWatch;
            var btn = this;
            if (!w || w.order.reviewOnly || w.saving || w.state !== 'awaiting_utr' || !w.open) return;
            var proceed = true;
            if (typeof window.dtShowConfirmModal === 'function') {
                proceed = await new Promise(function(resolve) {
                    var settled = false;
                    var done = function(val) { if (!settled) { settled = true; resolve(!!val); } };
                    window.dtShowConfirmModal(
                        'Show the QR only if the previous attempt was not debited. Continue?',
                        function() { done(true); },
                        { title: 'Show UPI QR Again', onCancel: function() { done(false); } }
                    );
                });
            } else {
                proceed = window.confirm('Show the QR only if the previous attempt was not debited. Continue?');
            }
            if (!proceed || w !== upiWatch || !w.open || w.state !== 'awaiting_utr') return;
            btn.disabled = true;
            try {
                var reopenCsrf = (document.querySelector('meta[name="csrf-token"]')?.getAttribute('content')) || window.DT_CSRF_TOKEN || window.DT_ADMIN_CSRF_TOKEN || '';
                var res = await fetch('/api/payment/create_order.php', {
                    method: 'POST', credentials:'same-origin', headers:{ 'Content-Type':'application/json', 'X-CSRF-Token': reopenCsrf },
                    body: JSON.stringify({ order_number:w.order.order_number, gateway:'direct_upi', csrf_token: reopenCsrf })
                });
                var result = await res.json();
                if (w !== upiWatch || !w.open || w.state !== 'awaiting_utr') return;
                if (!res.ok || result.success !== true || result.order_number !== w.order.order_number ||
                    result.amount !== w.order.amount || result.gateway !== 'direct_upi') throw new Error();
                showUpiLinks(w, result.data, false);
            } catch {
                if (w === upiWatch) setReviewMessage('Unable to show the QR. Check the existing order or contact support.');
            } finally { btn.disabled = false; }
        };
    }

    function showUpiLinks(w, data, autoOpen) {
        if (!data || data.order_number !== w.order.order_number || data.amount !== w.order.amount || !data.app_links) {
            renderReview(w,'hold');
            return;
        }
        var uri = new URL(data.upi_uri);
        if (uri.protocol !== 'upi:' || uri.host !== 'pay' || uri.searchParams.get('tr') !== w.order.order_number ||
            uri.searchParams.get('cu') !== 'INR' || Number(uri.searchParams.get('am')) !== w.order.amount ||
            uri.searchParams.get('pa') !== data.upi_vpa) {
            renderReview(w,'hold');
            return;
        }
        w.showPayment = true;
        renderReview(w, 'awaiting_utr');
        el('coUpiVpaText').textContent = data.upi_vpa;
        el('coDirectUpiIntentBtn').href = data.upi_uri;
        el('coGpayLink').href = data.app_links.gpay;
        el('coPhonepeLink').href = data.app_links.phonepe;
        el('coPaytmLink').href = data.app_links.paytm;
        el('coCredLink').href = data.app_links.cred;
        var image = el('coUpiDynamicQrImg');
        image.removeAttribute('src');
        image.alt = 'Preparing QR…';
        import('/assets/vendor/upi-qr/qrcode-2.0.4.mjs').then(function(qrModule) {
            if (w !== upiWatch || !w.open || !w.showPayment) return;
            var qr = qrModule.default(0, 'M');
            qr.addData(data.upi_uri);
            qr.make();
            image.src = qr.createDataURL(6,24);
            image.alt = 'Scan to pay for ' + w.order.order_number;
        }).catch(function() {
            if (w === upiWatch) image.alt = 'QR unavailable. Use a payment app below.';
        });
        if (autoOpen && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
            w.intent = setTimeout(function() {
                if (w === upiWatch && w.open && w.showPayment && !document.hidden) window.location.href = data.upi_uri;
            }, 300);
        }
        var expires = Date.now() + 300000;
        function tick() {
            var left = Math.max(0, Math.ceil((expires-Date.now())/1000));
            el('coUpiCountdown').textContent = String(Math.floor(left/60)).padStart(2,'0') + ':' + String(left%60).padStart(2,'0');
            if (!left || !w.showPayment) {
                clearInterval(upiTimerInterval);
                if (!left && w.showPayment) {
                    w.showPayment = false;
                    renderReview(w, w.state);
                    checkUpi();
                }
            }
        }
        clearInterval(upiTimerInterval);
        tick();
        upiTimerInterval = setInterval(tick, 1000);
    }

    function launchUpiStudio(upiData, order) {
        var modal = el('coUpiModalOverlay');
        if (!modal) throw new Error('Open your order to check the payment.');
        pauseUpi();
        setupUpiPanel();
        var w = upiWatch = { order:order, open:true, opened:Date.now(), placed:order.placed || Date.now(), errors:0 };
        setPlaceOrderButtonState(false, activePaymentMethod);
        order.cartKey = order.cartKey || cartKey(order.cart);
        order.placed = w.placed;
        rememberUpi(w);
        el('coUpiUtrInput').value = '';
        el('coSubmitUtrBtn').disabled = false;
        el('coSubmitUtrBtn').textContent = 'Submit UTR';
        el('coUpiModalAmount').textContent = '₹' + order.amount.toLocaleString('en-IN', {minimumFractionDigits:2});
        el('coUpiModalOrderNum').textContent = 'Order #' + order.order_number;
        el('dtUpiTrack').href = '/track.php?upi=1&order_number=' + encodeURIComponent(order.order_number);
        modal.classList.add('active');
        renderReview(w, 'checking');
        if (upiData) showUpiLinks(w, upiData, true);
        checkUpi();
    }

    // Older orders can submit a bank reference from My Orders without launching a new payment.
    window.reviewCustomerUpi = async function(index) {
        var row = (window.DT_CUSTOMER_ORDERS || [])[index];
        var number = typeof index === 'string' ? index : row && row.order_number;
        if (!/^DT-ORD-[A-Z0-9]{4,12}$/.test(number || '') || coIsPlacingOrder) return;
        try {
            var response = await fetch('/api/payments/upi_status.php?order_number=' + encodeURIComponent(number),
                {credentials:'same-origin', cache:'no-store'});
            var data = await response.json();
            if (!response.ok || !data.success || data.order_number !== number || data.currency !== 'INR' ||
                !['direct_upi','upi_direct','upi'].includes(data.gateway) || !(data.amount > 0)) throw new Error();
            if (upiWatch || coIsPlacingOrder) {
                showCoNotice('Finish the open checkout before reviewing another payment.',false);
                return;
            }
            if (data.payment_status !== 'pending') {
                showCoNotice(data.verified && data.review_status === 'confirmed' ? 'Payment already confirmed.' :
                    'Check the order status with the store. Do not pay again.', data.verified === true);
                return;
            }
            openReview({number:number, amount:data.amount, cartKey:'review-only', reviewOnly:true});
        } catch {
            showCoNotice('Unable to check that order. Sign in to the original account. Do not pay again.',false);
        }
    };

    function recoverUpi() {
        var record;
        try { record = JSON.parse(sessionStorage.getItem(pendingKey)); } catch { return; }
        if (!record || record.path !== location.pathname + location.search || !/^DT-ORD-[A-Z0-9]{4,12}$/.test(record.number) || !(record.amount > 0) ||
            record.owner !== String((window.DT_LOGGED_USER || {}).id || '') ||
            Date.now()-record.placed > 86400000 || !el('coUpiModalOverlay')) return;
        openReview(record);
    }
    function openReview(record) {
        var backdrop = el('checkoutBackdrop');
        if (!backdrop) return;
        if (el('coSuccessOverlay')) el('coSuccessOverlay').classList.remove('active');
        currentOrderData = { order_number:record.number, amount:record.amount, placed:record.placed,
            cartKey:record.cartKey, restored:true, reviewOnly:!!record.reviewOnly, cart:[] };
        coActiveOrderNumber = window.coActiveOrderNumber = record.number;
        backdrop.removeAttribute('inert');
        backdrop.setAttribute('aria-hidden','false');
        backdrop.classList.add('active');
        if (typeof window.dtSyncBodyScrollLock === 'function') window.dtSyncBodyScrollLock();
        launchUpiStudio(null, currentOrderData);
    }

    function showCoNotice(msg, isSuccess) {
        var el = document.getElementById('coUpiNoticeBanner');
        if (!el) {
            el = document.createElement('div');
            el.id = 'coUpiNoticeBanner';
            el.style.cssText = 'position:fixed; top:24px; left:50%; transform:translateX(-50%); z-index:9999999; padding:11px 22px; border-radius:8px; font-weight:700; font-size:13px; font-family:"Plus Jakarta Sans", sans-serif; box-shadow:0 8px 28px rgba(0,0,0,0.3); transition:all 0.3s ease; display:flex; align-items:center; gap:8px;';
            document.body.appendChild(el);
        }
        el.style.background = isSuccess ? '#15803D' : '#DC2626';
        el.style.color = '#FFFFFF';
        el.textContent = msg;
        el.style.opacity = '1';
        el.style.display = 'flex';
        clearTimeout(showCoNotice._t1);
        clearTimeout(showCoNotice._t2);
        showCoNotice._t1 = setTimeout(function() {
            el.style.opacity = '0';
            showCoNotice._t2 = setTimeout(function() { if (el) el.style.display = 'none'; }, 300);
        }, 3200);
    }

    /* Copy UPI VPA */
    window.copyUpiVpa = function() {
        var vpa = document.getElementById('coUpiVpaText').textContent;
        navigator.clipboard.writeText(vpa).then(function() {
            showCoNotice('UPI ID ' + vpa + ' copied to clipboard!', true);
        }).catch(function() {
            showCoNotice('UPI ID: ' + vpa, true);
        });
    };

    /* Sending a 12-digit reference only starts review. */
    window.submitUpiUtr = async function() {
        var w = upiWatch;
        if (!w || !w.open || w.saving || !['awaiting_utr','rejected'].includes(w.state)) return;
        var input = el('coUpiUtrInput');
        var utr = input.value.trim();
        if (!/^\d{12}$/.test(utr)) {
            setReviewMessage('Enter the 12-digit UPI reference from the transaction details.');
            input.focus();
            return;
        }
        w.saving = true;
        w.showPayment = false;
        clearTimeout(w.intent);
        clearTimeout(w.poll);
        if (w.read) w.read.abort();
        w.read = null;
        paymentTools(false);
        el('dtUpiReopen').hidden = true;
        el('dtUpiReopen').style.display = 'none';
        var button = el('coSubmitUtrBtn');
        button.textContent = 'Submitting…';
        button.disabled = true;
        var csrf = window.DT_CSRF_TOKEN || document.querySelector('meta[name="csrf-token"]')?.content || '';
        var controller = new AbortController();
        var timeout = setTimeout(function() { controller.abort(); }, 12000);
        try {
            var res = await fetch('/api/payment/verify.php', {
                method:'POST', credentials:'same-origin', signal:controller.signal,
                headers:{ 'Content-Type':'application/json', 'X-CSRF-Token':csrf },
                body:JSON.stringify({ gateway:'direct_upi', review_version:2, csrf_token:csrf,
                    order_number:w.order.order_number, utr_reference:utr })
            });
            var data = await res.json();
            if (w !== upiWatch || !w.open) return;
            if (!res.ok || data.success !== true) {
                showCoNotice(data.message || 'Check the UTR and order. Do not pay again.', false);
                return;
            }
            input.value = '';
            applyReview(w, data);
        } catch {
            if (w === upiWatch && w.open) setReviewMessage('Checking whether your reference was saved. Do not pay again.');
        } finally {
            clearTimeout(timeout);
            w.saving = false;
            if (w === upiWatch && w.open) {
                button.textContent = 'Submit UTR';
                button.disabled = false;
                checkUpi();
            }
        }
    };

    /* ── Razorpay Checkout Launcher ── */
    function launchRazorpayCheckout(rzpData, order) {
        function openRzp() {
            var options = {
                key: rzpData.key_id,
                amount: rzpData.amount_paise,
                currency: rzpData.currency || 'INR',
                name: "DT Brand's & Jai Hanuman Tex",
                description: 'Order #' + order.order_number,
                order_id: rzpData.gateway_order_id,
                prefill: {
                    name: order.customer_name,
                    contact: order.customer_phone,
                    email: order.customer_email || ''
                },
                theme: { color: '#8A681F' },
                modal: {
                    ondismiss: function() {
                        coIsPlacingOrder = false;
                        setPlaceOrderButtonState(false, activePaymentMethod);
                    }
                },
                handler: function(response) {
                    showCoNotice('Verifying payment for order ' + order.order_number + '...', true);
                    var rzpVerifyCsrf = (document.querySelector('meta[name="csrf-token"]')?.getAttribute('content')) || window.DT_CSRF_TOKEN || window.DT_ADMIN_CSRF_TOKEN || '';
                    fetch('/api/payment/verify.php', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': rzpVerifyCsrf },
                        body: JSON.stringify({
                            gateway: 'razorpay',
                            csrf_token: rzpVerifyCsrf,
                            order_number: order.order_number,
                            razorpay_order_id: response.razorpay_order_id,
                            razorpay_payment_id: response.razorpay_payment_id,
                            razorpay_signature: response.razorpay_signature
                        })
                    })
                    .then(async function(r) {
                        var result = await r.json();
                        if (!r.ok || result.success !== true || result.verified !== true ||
                            result.payment_status !== 'paid' || result.order_number !== order.order_number) throw new Error();
                        completeOrderSuccess(order.order_number, order, response.razorpay_payment_id);
                    })
                    .catch(function() {
                        showCoNotice('Payment not confirmed. Check order ' + order.order_number + ' before paying again.', false);
                    });
                }
            };
            var rzp = new window.Razorpay(options);
            if (typeof rzp.on === 'function') {
                rzp.on('payment.failed', function(resp) {
                    coIsPlacingOrder = false;
                    setPlaceOrderButtonState(false, activePaymentMethod);
                    var errDesc = (resp && resp.error && resp.error.description) ? String(resp.error.description) : 'Payment failed or was cancelled.';
                    showCoNotice(errDesc + ' Order ' + order.order_number + ' is saved—you can retry safely.', false);
                });
            }
            rzp.open();
        }

        if (typeof window.Razorpay === 'undefined') {
            var script = document.createElement('script');
            script.src = 'https://checkout.razorpay.com/v1/checkout.js';
            script.onload = openRzp;
            script.onerror = function() {
                coIsPlacingOrder = false;
                setPlaceOrderButtonState(false, activePaymentMethod);
                showCoNotice('Could not load Razorpay checkout. Please check your internet connection and retry.', false);
            };
            document.head.appendChild(script);
        } else {
            openRzp();
        }
    }

    /* Complete Order Success Screen & WhatsApp Sync */
    function completeOrderSuccess(orderNum, order, refId) {
        coIsPlacingOrder = false;
        if (order.completed) return;
        order.completed = true;
        setPlaceOrderButtonState(false, activePaymentMethod);
        coActiveIdempotencyKey = null;
        coActiveOrderNumber = null;
        window.coActiveOrderNumber = null;
        var successOverlay = document.getElementById('coSuccessOverlay');
        var successOrderId = document.getElementById('coSuccessOrderId');
        var successWaLink = document.getElementById('coSuccessWhatsAppLink');

        if (successOrderId) successOrderId.textContent = '#' + orderNum;
        if (el('coSuccessDesc')) el('coSuccessDesc').textContent = refId
            ? 'Payment confirmed. Your order is ready for processing.' : 'Thank you. Your order has been received.';

        // Build luxury WhatsApp invoice text
        var itemsTxt = '';
        (order.cart || []).forEach(function(it, i) {
            var p = parseFloat(String(it.price || '0').replace(/[^0-9.]/g, '')) || 0;
            var q = parseInt(it.qty || it.quantity || 1, 10) || 1;
            itemsTxt += `${i + 1}. *${it.name || 'Ethnic Attire'}* (Size: ${it.size || 'Free Size'}, Qty: ${q}) — ₹${(p * q).toLocaleString('en-IN')}\n`;
        });


        var msg = `👑 *DT BRAND'S ETHNIC LUXURY — ORDER CONFIRMATION*\n\n` +
                  `🔖 *Order Number:* #${orderNum}\n` +
                  `👤 *Customer Name:* ${order.customer_name}\n` +
                  `📞 *WhatsApp:* +91 ${order.customer_phone}\n` +
                  `📍 *Shipping Address:* ${order.address}\n` +
                  (order.note ? `📝 *Custom Note:* ${order.note}\n` : '') +
                  `───────────────\n` +
                  `🛍️ *ORDERED ITEMS:*\n${itemsTxt}` +
                  `───────────────\n` +
                  `✨ *GRAND TOTAL:* ₹${order.amount.toLocaleString('en-IN')}\n` +
                  `💳 *Payment Method:* ${(order.reviewOnly ? 'DIRECT_UPI' : activePaymentMethod.toUpperCase())}` + (refId ? ` (Ref/UTR: ${refId})` : '') + `\n` +
                  `Please confirm order booking and dispatch tracking. Thank you! 🙏`;

        var waUrl = `https://api.whatsapp.com/send?phone=${BRAND_WHATSAPP_NUMBER}&text=${encodeURIComponent(msg)}`;

        if (successWaLink) successWaLink.href = order.restored
            ? 'https://api.whatsapp.com/send?phone=' + BRAND_WHATSAPP_NUMBER + '&text=' + encodeURIComponent('Track order ' + orderNum)
            : waUrl;
        if (successOverlay) successOverlay.classList.add('active');

        appliedDiscountAmount = 0;
        appliedCouponCode = '';
        var coCouponInp = document.getElementById('coCouponInput');
        if (coCouponInp) coCouponInp.value = '';
        var coCouponMsg = document.getElementById('coCouponMessage');
        if (coCouponMsg) {
            coCouponMsg.style.display = 'none';
            coCouponMsg.textContent = '';
        }

        // Update in-memory catalog stock & emit live order event for zero-refresh PDP/B2B stock badges
        try {
            (order.cart || []).forEach(function(ordIt) {
                var pid = parseInt(ordIt.product_id || ordIt.id, 10);
                var qty = parseInt(ordIt.qty || ordIt.quantity || 1, 10) || 1;
                if (Array.isArray(window.shopProductsData)) {
                    window.shopProductsData.forEach(function(p) {
                        if (parseInt(p.id, 10) === pid && typeof p.stock_qty === 'number') {
                            p.stock_qty = Math.max(0, p.stock_qty - qty);
                        }
                    });
                }
                if (window.currentProductData && parseInt(window.currentProductData.id, 10) === pid && typeof window.currentProductData.stock_qty === 'number') {
                    window.currentProductData.stock_qty = Math.max(0, window.currentProductData.stock_qty - qty);
                }
            });
            window.dispatchEvent(new CustomEvent('dt:order-completed', {
                detail: { order_number: orderNum, amount: order.amount, items: order.cart || [],
                    payment_method: order.reviewOnly ? 'direct_upi' : activePaymentMethod, payment_status: refId ? 'paid' : 'pending' }
            }));
        } catch { /* A failed widget should not stop order completion. */ }

        // Clear cart and sync all storefront widgets + SQL backend immediately without reload
        var freshCart;
        try { freshCart = JSON.parse(localStorage.getItem('dtbrands_cart') || 'null') || window.cartState || []; }
        catch { freshCart = window.cartState || []; }
        // Run optional B2B Quick Order completion hook (updates CRM stats in D1 & refreshes portal live)
        try {
            if (typeof order.onComplete === 'function') {
                order.onComplete(orderNum, order);
            }
        } catch { /* CRM hook failure must not break checkout success screen */ }

        if (order.skipCartClear || order.reviewOnly || (order.cartKey && (cartKey(freshCart) !== order.cartKey ||
            (Array.isArray(window.cartState) && cartKey(window.cartState) !== order.cartKey)))) {
            try {
                if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                    window.DT_B2B.refreshDashboardLive();
                }
            } catch { /* ignore */ }
            if (typeof window.loadCustomerLiveOrders === 'function') {
                var account = window.DT_LOGGED_USER || window.DT_CURRENT_USER || {};
                window.loadCustomerLiveOrders(account.phone || account.rawPhone || '');
            }
            return;
        }
        localStorage.removeItem('dtbrands_cart');
        window.cartState = [];
        try {
            var csrfMeta = document.querySelector('meta[name="csrf-token"]');
            var csrfTok = (csrfMeta && csrfMeta.getAttribute('content')) || window.DT_CSRF_TOKEN || '';
            fetch('/api/cart.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfTok },
                body: JSON.stringify({ action: 'clear', csrf_token: csrfTok })
            }).catch(function() {});
        } catch { /* Refreshing the cart can retry the server sync. */ }
        if (typeof window.dtSyncBadges === 'function') window.dtSyncBadges();
        if (typeof window.updateGlobalBadges === 'function') window.updateGlobalBadges();
        if (typeof window.renderCart === 'function') window.renderCart();
        if (typeof window.renderCartPage === 'function') window.renderCartPage();

        // Non-refresh live portal & order list sync right after checkout succeeds
        try {
            if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                window.DT_B2B.refreshDashboardLive();
            }
            if (typeof window.loadCustomerLiveOrders === 'function') {
                var uLive = window.DT_LOGGED_USER || window.DT_CURRENT_USER || {};
                window.loadCustomerLiveOrders(uLive.phone || uLive.rawPhone || '');
            }
            if (typeof window.dtInitPersonalLinkWidget === 'function') {
                window.dtInitPersonalLinkWidget(true);
            }
        } catch { /* Optional portal widgets must not interrupt checkout. */ }

        if (activePaymentMethod === 'whatsapp') {
            window.open(waUrl, '_blank', 'noopener,noreferrer');
        }
    }

    /* Event Listeners */
    document.addEventListener('DOMContentLoaded', function() {
        syncCheckoutAuthUser(false);
        recoverUpi();

        ['coFullName', 'coWhatsApp', 'coEmail', 'coAddress', 'coPincode', 'coCity', 'coState', 'coLandmark'].forEach(function(fid) {
            var el = document.getElementById(fid);
            if (el) {
                el.addEventListener('input', function() { coUserEditedFields[fid] = true; });
                el.addEventListener('change', function() { coUserEditedFields[fid] = true; });
            }
        });

        var pinEl = document.getElementById('coPincode');
        if (pinEl) {
            pinEl.addEventListener('input', function() {
                var cleanPin = pinEl.value.replace(/\D/g, '').slice(0, 6);
                if (pinEl.value !== cleanPin) pinEl.value = cleanPin;
                if (cleanPin.length !== 6) return;
                var cityEl = document.getElementById('coCity');
                var stateEl = document.getElementById('coState');
                if ((cityEl && cityEl.value.trim()) && (stateEl && stateEl.value.trim())) return;
                fetch('https://api.postalpincode.in/pincode/' + cleanPin)
                    .then(function(r) { return r.json(); })
                    .then(function(arr) {
                        var rec = Array.isArray(arr) && arr[0];
                        var po = rec && Array.isArray(rec.PostOffice) && rec.PostOffice[0];
                        if (!po) return;
                        if (cityEl && !cityEl.value.trim() && (po.District || po.Block || po.Region)) {
                            cityEl.value = po.District || po.Block || po.Region;
                        }
                        if (stateEl && !stateEl.value.trim() && po.State) {
                            setCoStateValue(po.State);
                        }
                    })
                    .catch(function() {});
            });
        }

        var closeBtn = document.getElementById('closeCheckoutBtn');
        if (closeBtn) closeBtn.addEventListener('click', window.closeCheckout);

        var backdrop = document.getElementById('checkoutBackdrop');
        if (backdrop) {
            backdrop.addEventListener('click', function(e) {
                if (e.target === backdrop) window.closeCheckout();
            });
        }

        var upiOverlay = document.getElementById('coUpiModalOverlay');
        if (upiOverlay) {
            upiOverlay.addEventListener('click', function(e) {
                if (e.target === upiOverlay) window.closeUpiStudio();
            });
        }

        var applyBtn = document.getElementById('coApplyCouponBtn');
        if (applyBtn) applyBtn.addEventListener('click', applyCoupon);

        var placeBtn = document.getElementById('coPlaceOrderBtn');
        if (placeBtn) placeBtn.addEventListener('click', handlePlaceOrder);

        ['coDirectUpiIntentBtn', 'coGpayLink', 'coPhonepeLink', 'coPaytmLink', 'coCredLink'].forEach(function(id) {
            var a = document.getElementById(id);
            if (a) {
                a.addEventListener('click', function(e) {
                    var href = a.getAttribute('href') || '#';
                    if (href === '#' || !upiWatch || !upiWatch.showPayment) e.preventDefault();
                });
            }
        });
    });

})();

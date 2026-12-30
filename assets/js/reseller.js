function _dtEscB2b(v) {
    return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
function updateWholesaleCartBadge() {
    try {
        var raw = localStorage.getItem('dtbrands_cart');
        var cart = raw ? JSON.parse(raw) : [];
        var total = cart.reduce(function (acc, item) {
            return acc + (Number(item.qty) || 1);
        }, 0);
        var dockBadge = document.getElementById('wsDockCartBadge');
        var hdrBadge = document.getElementById('headerCartBadge');
        if (dockBadge) {
            dockBadge.textContent = total;
            dockBadge.style.display = total > 0 ? 'flex' : 'none';
        }
        if (hdrBadge) {
            hdrBadge.textContent = total;
            hdrBadge.style.display = total > 0 ? 'block' : 'none';
        }
    } catch {
        /* ignore localStorage cart badge sync failure */
    }
}
window.updateWholesaleCartBadge = updateWholesaleCartBadge;

function updateWholesaleWishlistBadge() {
    try {
        var raw = localStorage.getItem('dtbrands_wishlist');
        var wl = raw ? JSON.parse(raw) : [];
        var total = wl.length;
        var badge = document.getElementById('headerWishlistBadge');
        if (badge) {
            badge.textContent = total;
            badge.style.display = total > 0 ? 'block' : 'none';
        }
    } catch {
        /* ignore localStorage wishlist badge sync failure */
    }
}
window.updateWholesaleWishlistBadge = updateWholesaleWishlistBadge;

/* ── Target Gauge Animation ── */

function animateTargetGauge(pct) {
    try {
        var valEl = document.getElementById('targetGaugeVal');
        var fillEl = document.getElementById('targetGaugeFill');
        var tipGlow = document.getElementById('targetGaugeIndicatorGlow');
        var tipDot = document.getElementById('targetGaugeIndicatorDot');
        if (!valEl) return;

        var target = typeof pct === 'number' && !isNaN(pct) ? pct : 0;
        target = Math.max(0, Math.min(100, target));
        var start = performance.now();
        var duration = 1200;

        function updateTip(curVal) {
            var angleRad = Math.PI * (1 - curVal / 100);
            var cx = Math.round((100 + 80 * Math.cos(angleRad)) * 10) / 10;
            var cy = Math.round((100 - 80 * Math.sin(angleRad)) * 10) / 10;
            if (tipGlow) {
                tipGlow.setAttribute('cx', cx);
                tipGlow.setAttribute('cy', cy);
                tipGlow.style.opacity = curVal > 0 ? '1' : '0';
            }
            if (tipDot) {
                tipDot.setAttribute('cx', cx);
                tipDot.setAttribute('cy', cy);
                tipDot.style.opacity = curVal > 0 ? '1' : '0';
            }
        }

        if (target === 0) {
            valEl.textContent = '0%';
            if (fillEl) fillEl.style.strokeDashoffset = 251;
            updateTip(0);
            return;
        }

        function step(time) {
            var progress = Math.min((time - start) / duration, 1);
            var ease = 1 - Math.pow(1 - progress, 3);
            var cur = ease * target;
            var targetOffset = Math.round(251 - 251 * (cur / 100));
            if (fillEl) fillEl.style.strokeDashoffset = targetOffset;
            valEl.textContent = (cur >= 10 ? cur.toFixed(1) : cur.toFixed(2)) + '%';
            updateTip(cur);
            if (progress < 1) {
                requestAnimationFrame(step);
            } else {
                valEl.textContent = (target >= 10 ? target.toFixed(1) : target.toFixed(2)) + '%';
                updateTip(target);
            }
        }
        requestAnimationFrame(step);
    } catch {
        /* ignore gauge animation error */
    }
}
window.animateTargetGauge = animateTargetGauge;

// for global access
('use strict');

/* ── Real Database Orders & Tickets Roster (Empty by Default, Hydrated from Live Database) ── */
var activeOrdersList = Array.isArray(window.b2bOrders) ? window.b2bOrders.slice() : [];
var activeTicketsList = [];
var activeGstMode = 'gst';
var currentOrderStatusFilter = 'all';

/* ── Unified Luxury Designer Toast Helper ── */
function showWsToast(msg, explicitType) {
    var container = document.getElementById('wsToastContainer') || document.getElementById('toastContainer');
    if (!container) {
        container = document.createElement('div');
        container.id = 'wsToastContainer';
        container.className = 'ws-toast-container';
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
    } else if (
        explicitType === 'error' ||
        lower.indexOf('failed') !== -1 ||
        lower.indexOf('invalid') !== -1 ||
        lower.indexOf('error') !== -1 ||
        lower.indexOf('enter') !== -1
    ) {
        badgeType = 'error';
        iconSvg =
            '<svg class="toast-svg-error" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>';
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
}
window.showWsToast = showWsToast;
window.showToast = showWsToast;

/* ── CSRF Token & Role Security Gate ── */
function dtGetCsrfToken() {
    var m = document.querySelector('meta[name="csrf-token"]');
    return (m && m.getAttribute('content')) || window.DT_CSRF_TOKEN || '';
}

function dtJsonHeaders() {
    return {
        'Content-Type': 'application/json',
        'X-CSRF-Token': dtGetCsrfToken(),
    };
}

function checkResellerSecurity() {
    var gateModal = document.getElementById('wsRoleGateModal');
    if (window.b2bRoleMismatch || !window.b2bUser || (Number(window.b2bUser.id || 0) <= 0 && !window.b2bUser.email)) {
        try {
            localStorage.removeItem('dtbrands_user');
        } catch {
            /* ignore localStorage unavailability */
        }
        if (gateModal) gateModal.classList.add('active');
        return false;
    }
    try {
        localStorage.setItem('dtbrands_user', JSON.stringify(window.b2bUser));
    } catch {
        /* ignore localStorage quota/privacy error */
    }
    if (gateModal) gateModal.classList.remove('active');
    return true;
}

function closeRoleGateModal() {
    var gateModal = document.getElementById('wsRoleGateModal');
    if (gateModal) gateModal.classList.remove('active');
}
window.closeRoleGateModal = closeRoleGateModal;

/* ── Universal Modal Show & Hide Engine ── */
function showModal(modalId) {
    var modal = typeof modalId === 'string' ? document.getElementById(modalId) : modalId;
    if (!modal) return;
    modal.classList.add('active');
    modal.style.setProperty('display', 'flex', 'important');
    modal.style.setProperty('opacity', '1', 'important');
    modal.style.setProperty('visibility', 'visible', 'important');
    modal.style.setProperty('pointer-events', 'auto', 'important');
    modal.style.setProperty('z-index', '2500000', 'important');
}

function hideModal(modalId) {
    var modal = typeof modalId === 'string' ? document.getElementById(modalId) : modalId;
    if (!modal) return;
    modal.classList.remove('active');
    modal.style.removeProperty('display');
    modal.style.removeProperty('opacity');
    modal.style.removeProperty('visibility');
    modal.style.removeProperty('pointer-events');
    modal.style.removeProperty('z-index');
}
window.showModal = showModal;
window.hideModal = hideModal;

/* ── Reseller Wallet Controller ── */
function openFullWalletModal() {
    if (window.DT_B2B && typeof window.DT_B2B.renderFullWalletPassbook === 'function') {
        window.DT_B2B.renderFullWalletPassbook();
    }
    showModal('wsFullWalletModal');
    if (window.DT_B2B && typeof window.DT_B2B.refreshWalletLive === 'function') {
        window.DT_B2B.refreshWalletLive('reseller');
    }
}

function closeFullWalletModal() {
    hideModal('wsFullWalletModal');
}

function openVipTierModal() {
    showModal('wsVipTierModal');
}

function closeVipTierModal() {
    hideModal('wsVipTierModal');
}

function openWalletTopupModal() {
    showModal('wsWalletTopupModal');
}

function closeWalletTopupModal() {
    hideModal('wsWalletTopupModal');
}

/* ── Tab Navigation Controller ── */

/* ── Responsive Sidebar Drawer / Desktop Toggle ── */
function toggleSidebar(force) {
    if (window.innerWidth > 1024) {
        if (typeof force === 'boolean') return;
        document.body.classList.toggle('ws-sidebar-collapsed');
        return;
    }
    var sidebar = document.getElementById('wsSidebar');
    var backdrop = document.getElementById('wsSidebarBackdrop');
    if (!sidebar || !backdrop) return;

    var shouldOpen = typeof force === 'boolean' ? force : !sidebar.classList.contains('open');
    sidebar.classList.toggle('open', shouldOpen);
    backdrop.classList.toggle('active', shouldOpen);
}

/* ── Load Reseller Profile & State (Real Database Hydration) ── */
function loadSavedResellerData() {
    var b2b = window.b2bUser || {};
    var userRaw = localStorage.getItem('dtbrands_user');
    var localUser = userRaw ? JSON.parse(userRaw) : {};
    var user = Object.assign({}, localUser, b2b);

    var name = user.name || 'Reseller Partner';
    var company = user.companyName || user.company_name || '';
    var phone = user.rawPhone || (user.phone ? user.phone.replace(/[^0-9]/g, '').slice(-10) : '');
    var email = user.email || '';
    var gstType = user.gst_type || (user.gstin ? 'gst' : 'non_gst');
    var gstNum = user.gstin || user.gst_number || '';

    var hdrName = document.getElementById('headerUserName');
    if (hdrName && name !== 'Reseller Partner') hdrName.textContent = name;
    var sideName = document.getElementById('sideUserName');
    if (sideName && name !== 'Reseller Partner') sideName.textContent = name;

    // Populate My Details form cleanly (replacing baked defaults with live SQL data)
    var profName = document.getElementById('wsProfName');
    var profPhone = document.getElementById('wsProfPhone');
    var profEmail = document.getElementById('wsProfEmail');
    var pNameVal = String(profName ? profName.value : '')
        .trim()
        .toLowerCase();
    var pEmailVal = String(profEmail ? profEmail.value : '')
        .trim()
        .toLowerCase();
    if (
        profName &&
        (!profName.value ||
            pNameVal === 'reseller partner' ||
            (user.name && profName.value !== user.name && document.activeElement !== profName))
    ) {
        profName.value = name !== 'Reseller Partner' ? name : '';
    }
    if (
        profPhone &&
        (!profPhone.value || (phone && profPhone.value !== phone && document.activeElement !== profPhone))
    ) {
        profPhone.value = phone;
    }
    if (
        profEmail &&
        (!profEmail.value ||
            pEmailVal === 'reseller@dtbrands.in' ||
            (email && profEmail.value !== email && document.activeElement !== profEmail))
    ) {
        profEmail.value = email;
    }

    // Populate GST form cleanly (respecting active user edits)
    if (!window.__dtGstDirty) {
        if (typeof selectGstMode === 'function') selectGstMode(gstType, true);
        var compEl = document.getElementById('wsCompanyName');
        var gstEl = document.getElementById('wsGstNumber');
        if (compEl && company && document.activeElement !== compEl) compEl.value = company;
        if (gstEl && gstNum && document.activeElement !== gstEl) gstEl.value = gstNum;
    }

    // Populate Address Book & Shipping data
    if (typeof renderAddressBookData === 'function') {
        renderAddressBookData(user);
    }
}
window.loadSavedResellerData = loadSavedResellerData;

/* ── Real Database Live Profile & GST Updates ── */
window.handleSaveWholesalerDetails = function (e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    var name = (document.getElementById('wsProfName') ? document.getElementById('wsProfName').value : '').trim();
    var phone = (document.getElementById('wsProfPhone') ? document.getElementById('wsProfPhone').value : '').trim();
    var email = (document.getElementById('wsProfEmail') ? document.getElementById('wsProfEmail').value : '').trim();
    var curPass = (
        document.getElementById('wsCurrentPass') ? document.getElementById('wsCurrentPass').value : ''
    ).trim();
    var newPass = (document.getElementById('wsNewPass') ? document.getElementById('wsNewPass').value : '').trim();

    if (!name) {
        window.showWsToast('Please enter your Full Name.', 'error');
        return false;
    }

    var btn = e && e.target ? e.target.querySelector('button[type="submit"]') : null;
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Saving to Database...';
    }

    var payload = {
        action: 'update_profile',
        name: name,
        phone: phone,
        email: email,
    };
    if (newPass) {
        payload.current_password = curPass;
        payload.new_password = newPass;
    }

    fetch('/api/reseller.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: dtJsonHeaders(),
        body: JSON.stringify(Object.assign({ csrf_token: dtGetCsrfToken() }, payload)),
    })
        .then(function (r) {
            return r.json();
        })
        .then(function (res) {
            if (btn) {
                btn.disabled = false;
                btn.textContent = 'Save Profile Changes';
            }
            if (res.success) {
                var userRaw = localStorage.getItem('dtbrands_user');
                var user = userRaw ? JSON.parse(userRaw) : {};
                user.name = name;
                user.email = email;
                user.phone = phone;
                localStorage.setItem('dtbrands_user', JSON.stringify(user));
                if (document.getElementById('headerUserName'))
                    document.getElementById('headerUserName').textContent = name;
                if (document.getElementById('sideUserName')) document.getElementById('sideUserName').textContent = name;
                if (document.getElementById('wsCurrentPass')) document.getElementById('wsCurrentPass').value = '';
                if (document.getElementById('wsNewPass')) document.getElementById('wsNewPass').value = '';
                window.showWsToast(res.message || 'Reseller Profile updated in live database!', 'success');
            } else {
                window.showWsToast(res.error || 'Failed to update profile', 'error');
            }
        })
        .catch(function () {
            if (btn) {
                btn.disabled = false;
                btn.textContent = 'Save Profile Changes';
            }
            window.showWsToast('Network error saving profile changes. Please try again.', 'error');
        });

    return false;
};
window.handleSaveResellerDetails = window.handleSaveWholesalerDetails;

window.handleSaveGstProfile = function (e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    var isGst = typeof activeGstMode !== 'undefined' ? activeGstMode === 'gst' : true;
    var compEl = document.getElementById('wsCompanyName');
    var gstEl = document.getElementById('wsGstNumber');
    var compName = compEl ? compEl.value.trim() : '';
    var gstin = isGst && gstEl ? gstEl.value.trim().toUpperCase() : '';

    if (isGst && !compName) {
        window.showWsToast('Please enter your Registered Legal Trade Name / Firm Name.', 'error');
        if (compEl) compEl.focus();
        return false;
    }
    if (isGst && (!gstin || !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin))) {
        window.showWsToast('Please enter a valid 15-character GSTIN (e.g. 24AAAAA0000A1Z5).', 'error');
        if (gstEl) gstEl.focus();
        return false;
    }

    var btn =
        (e && e.target ? e.target.querySelector('button[type="submit"]') : null) ||
        document.querySelector('#wsGstForm button[type="submit"]');
    var prevBtnHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span>Saving to SQL...</span>';
    }

    fetch('/api/reseller.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: dtJsonHeaders(),
        body: JSON.stringify({
            action: 'update_gst',
            csrf_token: dtGetCsrfToken(),
            gst_type: isGst ? 'gst' : 'non_gst',
            company_name: compName,
            gstin: gstin,
        }),
    })
        .then(function (r) {
            return r.json();
        })
        .then(function (res) {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = prevBtnHtml;
            }
            if (res.success) {
                window.__dtGstDirty = false;
                var userRaw = localStorage.getItem('dtbrands_user');
                var user = userRaw ? JSON.parse(userRaw) : {};
                if (res.user) Object.assign(user, res.user);
                user.companyName = compName || user.business_name || user.companyName || '';
                user.company_name = user.companyName;
                user.gst_number = gstin;
                user.gstin = gstin;
                user.gst_type = isGst ? 'gst' : 'non_gst';
                localStorage.setItem('dtbrands_user', JSON.stringify(user));
                window.b2bUser = Object.assign({}, window.b2bUser || {}, user);
                if (typeof renderAddressBookData === 'function') renderAddressBookData(window.b2bUser);
                if (window.DT_B2B && typeof window.DT_B2B.syncPartnerProfileAndTaxDom === 'function') {
                    window.DT_B2B.syncPartnerProfileAndTaxDom(window.b2bUser, 'reseller', window.b2bOrders);
                }
                if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                    window.DT_B2B.refreshDashboardLive('reseller', { quiet: true });
                }
                window.showWsToast(res.message || 'GST Tax Profile updated in live database!', 'success');
            } else {
                window.showWsToast(res.error || res.message || 'Invalid GST details', 'error');
            }
        })
        .catch(function () {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = prevBtnHtml;
            }
            window.showWsToast('Network error saving GST tax profile. Please try again.', 'error');
        });

    return false;
};

function toggleSameAsBillingAddress(isSame) {
    var notice = document.getElementById('wsSameAddressNotice');
    var customForm = document.getElementById('wsCustomShippingFormWrap');
    var statusPill = document.getElementById('wsSameAddressStatusPill');
    var chk = document.getElementById('wsSameAsBillingCheckbox');

    var shipWarehouse = document.getElementById('wsShipWarehouseName');
    var shipPhone = document.getElementById('wsShipReceiverPhone');
    var shipAddr = document.getElementById('wsShipAddress');
    var shipCity = document.getElementById('wsShipCity');
    var shipPin = document.getElementById('wsShipPincode');

    if (isSame) {
        if (chk) chk.checked = true;
        if (notice) notice.style.display = 'block';
        if (customForm) customForm.style.display = 'none';
        if (statusPill) {
            statusPill.innerHTML =
                '<span style="display:inline-flex;align-items:center;gap:3px;"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg><span>Default Active</span></span>';
            statusPill.style.background = '#DCFCE7';
            statusPill.style.color = '#15803D';
            statusPill.style.borderColor = '#BBF7D0';
        }
        if (shipWarehouse) shipWarehouse.required = false;
        if (shipPhone) shipPhone.required = false;
        if (shipAddr) shipAddr.required = false;
        if (shipCity) shipCity.required = false;
        if (shipPin) shipPin.required = false;
    } else {
        if (chk) chk.checked = false;
        if (notice) notice.style.display = 'none';
        if (customForm) customForm.style.display = 'block';
        if (statusPill) {
            statusPill.innerHTML =
                '<span style="display:inline-flex;align-items:center;gap:3px;"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg><span>Custom Godown Active</span></span>';
            statusPill.style.background = '#E0F2FE';
            statusPill.style.color = '#0369A1';
            statusPill.style.borderColor = '#BAE6FD';
        }
        if (shipWarehouse) shipWarehouse.required = true;
        if (shipPhone) shipPhone.required = true;
        if (shipAddr) shipAddr.required = true;
        if (shipCity) shipCity.required = true;
        if (shipPin) shipPin.required = true;
    }
}

// A first, shorter renderAddressBookData() stood here. It was shadowed by
// the fuller definition further down (a later declaration of the same name
// wins), so it never ran; the one kept below also fills the form inputs.
function toggleEditAddressSection(sectionType) {
    var drawer = document.getElementById('wsAddressEditDrawer');
    var mainWrap = document.getElementById('wsMainAddressSectionWrap');
    var dispatchWrap = document.getElementById('wsDispatchSectionWrap');
    if (!drawer) return;

    // If already open for this section, toggle close
    var isAlreadyOpen =
        drawer.style.display === 'block' &&
        ((sectionType === 'main' && mainWrap.style.display === 'block' && dispatchWrap.style.display !== 'block') ||
            (sectionType === 'dispatch' &&
                dispatchWrap.style.display === 'block' &&
                mainWrap.style.display !== 'block'));

    if (isAlreadyOpen) {
        closeEditAddressDrawer();
        return;
    }

    drawer.style.display = 'block';

    if (sectionType === 'main') {
        if (mainWrap) mainWrap.style.display = 'block';
        if (dispatchWrap) dispatchWrap.style.display = 'none';
        if (mainWrap) {
            mainWrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            var firstInp = mainWrap.querySelector('input, textarea');
            if (firstInp) firstInp.focus();
        }
    } else if (sectionType === 'dispatch') {
        if (mainWrap) mainWrap.style.display = 'none';
        if (dispatchWrap) dispatchWrap.style.display = 'block';
        if (dispatchWrap) {
            dispatchWrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            firstInp = dispatchWrap.querySelector('input, textarea');
            if (firstInp) firstInp.focus();
        }
    } else {
        if (mainWrap) mainWrap.style.display = 'block';
        if (dispatchWrap) dispatchWrap.style.display = 'block';
    }
}

function closeEditAddressDrawer() {
    var drawer = document.getElementById('wsAddressEditDrawer');
    var mainWrap = document.getElementById('wsMainAddressSectionWrap');
    var dispatchWrap = document.getElementById('wsDispatchSectionWrap');
    if (drawer) drawer.style.display = 'none';
    if (mainWrap) mainWrap.style.display = 'none';
    if (dispatchWrap) dispatchWrap.style.display = 'none';
}

function renderAddressBookData(user) {
    user = user || {};
    var comp =
        user.companyName || user.company_name || user.business_name || user.name || 'Registered Reseller Account';
    var gstNum = user.gst_number || user.gstin || 'Unregistered / Exempt';
    var name = user.name || 'Authorized Reseller';
    var phone = user.rawPhone || (user.phone ? user.phone.replace(/[^0-9]/g, '').slice(-10) : '917046363528');
    var billAddr = user.address || 'Commercial Dispatch Address';
    var billCity = user.city || 'Surat';
    var billState = user.state || 'Gujarat';
    var billPin = user.pincode || '395002';

    // Populate Section 1 form inputs
    var mComp = document.getElementById('wsMainCompName');
    var mPhone = document.getElementById('wsMainContactPhone');
    var mAddr = document.getElementById('wsFullAddress');
    var mCity = document.getElementById('wsCity');
    var mState = document.getElementById('wsStateSelect');
    var mPin = document.getElementById('wsPincode');

    if (mComp) mComp.value = comp;
    if (mPhone) mPhone.value = phone;
    if (mAddr) mAddr.value = billAddr;
    if (mCity) mCity.value = billCity;
    if (mState && billState) mState.value = billState;
    if (mPin) mPin.value = billPin;

    // Populate Card 1 preview
    var bCompEl = document.getElementById('addrPreviewBillingComp');
    var bFullEl = document.getElementById('addrPreviewBillingFull');
    var bAttnEl = document.getElementById('addrPreviewBillingAttn');
    if (bCompEl) bCompEl.textContent = comp;
    if (bFullEl)
        bFullEl.innerHTML = `${_dtEscB2b(billAddr)}<br>${_dtEscB2b(billCity)}, ${_dtEscB2b(billState)} - ${_dtEscB2b(billPin)} (GSTIN: <strong>${_dtEscB2b(gstNum)}</strong>)`;
    if (bAttnEl) bAttnEl.textContent = `Attn: ${name} (+91 ${phone})`;

    // Populate Section 2 toggle and shipping inputs
    var isSame = user.shipping_same_as_billing !== false;
    var chk = document.getElementById('wsSameAsBillingCheckbox');
    if (chk) chk.checked = isSame;
    toggleSameAsBillingAddress(isSame);

    var dispatchBadge = document.getElementById('addrPreviewDispatchBadge');
    var dispatchTitle = document.getElementById('addrPreviewDispatchTitle');
    var dispatchFull = document.getElementById('addrPreviewDispatchFull');
    var dispatchTrans = document.getElementById('addrPreviewDispatchTransporter');

    var ship = user.custom_shipping || {};
    if (!isSame && ship.address) {
        if (dispatchBadge)
            dispatchBadge.innerHTML =
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-2px; margin-right:4px;"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>Dispatch: Custom Godown';
        if (dispatchTitle) dispatchTitle.textContent = ship.warehouse_name || 'Primary Godown Hub';
        if (dispatchFull)
            dispatchFull.innerHTML = `${_dtEscB2b(ship.address)}<br>${_dtEscB2b(ship.city || billCity)}, ${_dtEscB2b(ship.state || billState)} - ${_dtEscB2b(ship.pincode || billPin)} • Ph: ${_dtEscB2b(ship.receiver_phone || phone)}`;
        if (dispatchTrans)
            dispatchTrans.textContent = 'Preferred Hub: ' + (ship.transporter || 'Surat Goods Transporter');

        var shipWarehouse = document.getElementById('wsShipWarehouseName');
        var shipPhone = document.getElementById('wsShipReceiverPhone');
        var shipAddr = document.getElementById('wsShipAddress');
        var shipCity = document.getElementById('wsShipCity');
        var shipState = document.getElementById('wsShipStateSelect');
        var shipPin = document.getElementById('wsShipPincode');
        var shipTransporter = document.getElementById('wsShipTransporter');

        if (shipWarehouse) shipWarehouse.value = ship.warehouse_name || '';
        if (shipPhone) shipPhone.value = ship.receiver_phone || '';
        if (shipAddr) shipAddr.value = ship.address || '';
        if (shipCity) shipCity.value = ship.city || '';
        if (shipState && ship.state) shipState.value = ship.state;
        if (shipPin) shipPin.value = ship.pincode || '';
        if (shipTransporter) shipTransporter.value = ship.transporter || '';
    } else {
        if (dispatchBadge)
            dispatchBadge.innerHTML =
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-2px; margin-right:4px;"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>Dispatch: Same as Billing';
        if (dispatchTitle) dispatchTitle.textContent = 'Direct Storefront Delivery';
        if (dispatchFull)
            dispatchFull.innerHTML = `Dispatched to GST registered address: ${billAddr}, ${billCity} - ${billPin}`;
        if (dispatchTrans) dispatchTrans.textContent = 'Preferred Hub: BlueDart Express / Surat Goods Transporter';
    }
}

window.handleSaveAddress = function (e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();

    var mainWrap = document.getElementById('wsMainAddressSectionWrap');
    var dispatchWrap = document.getElementById('wsDispatchSectionWrap');
    var isMainVisible =
        mainWrap && mainWrap.style.display !== 'none' && window.getComputedStyle(mainWrap).display !== 'none';
    var isDispatchVisible =
        dispatchWrap &&
        dispatchWrap.style.display !== 'none' &&
        window.getComputedStyle(dispatchWrap).display !== 'none';

    // Retrieve cached/current b2b user data for fallbacks
    var userRaw = localStorage.getItem('dtbrands_user');
    var cachedUser = userRaw
        ? (function () {
              try {
                  return JSON.parse(userRaw);
              } catch {
                  /* fallback on invalid cached user JSON */ return {};
              }
          })()
        : {};
    var b2b = window.b2bUser || {};
    var currentUser = Object.assign({}, b2b, cachedUser);

    var mComp = document.getElementById('wsMainCompName') ? document.getElementById('wsMainCompName').value.trim() : '';
    var mPhone = document.getElementById('wsMainContactPhone')
        ? document.getElementById('wsMainContactPhone').value.trim()
        : '';
    var mAddr = document.getElementById('wsFullAddress') ? document.getElementById('wsFullAddress').value.trim() : '';
    var mCity = document.getElementById('wsCity') ? document.getElementById('wsCity').value.trim() : '';
    var mState = document.getElementById('wsStateSelect') ? document.getElementById('wsStateSelect').value : '';
    var mPin = document.getElementById('wsPincode') ? document.getElementById('wsPincode').value.trim() : '';

    // If user is editing ONLY the dispatch hub / delivery address
    if (isDispatchVisible && !isMainVisible) {
        if (!mComp)
            mComp = currentUser.companyName || currentUser.company_name || currentUser.name || 'Reseller Partner';
        if (!mPhone)
            mPhone =
                currentUser.rawPhone ||
                (currentUser.phone ? currentUser.phone.replace(/[^0-9]/g, '').slice(-10) : '917046363528');
        if (!mAddr) mAddr = currentUser.address || currentUser.address_line1 || 'Commercial Market Address';
        if (!mCity) mCity = currentUser.city || 'Surat';
        if (!mState) mState = currentUser.state || 'Gujarat';
        if (!mPin) mPin = currentUser.pincode || '395002';
    } else {
        // Main billing section is visible: validate required billing fields
        if (!mAddr || !mCity || !mPin) {
            (window.showWsToast || showWsToast)(
                'Please enter your complete address, city, and 6-digit PIN code.',
                'error'
            );
            return false;
        }
    }

    var isSame = document.getElementById('wsSameAsBillingCheckbox')
        ? document.getElementById('wsSameAsBillingCheckbox').checked
        : true;
    var customShipping = null;

    if (!isSame) {
        var sWarehouse = document.getElementById('wsShipWarehouseName')
            ? document.getElementById('wsShipWarehouseName').value.trim()
            : '';
        var sPhone = document.getElementById('wsShipReceiverPhone')
            ? document.getElementById('wsShipReceiverPhone').value.trim()
            : '';
        var sAddr = document.getElementById('wsShipAddress')
            ? document.getElementById('wsShipAddress').value.trim()
            : '';
        var sCity = document.getElementById('wsShipCity') ? document.getElementById('wsShipCity').value.trim() : '';
        var sState = document.getElementById('wsShipStateSelect')
            ? document.getElementById('wsShipStateSelect').value
            : 'Gujarat';
        var sPin = document.getElementById('wsShipPincode')
            ? document.getElementById('wsShipPincode').value.trim()
            : '';
        var sTrans = document.getElementById('wsShipTransporter')
            ? document.getElementById('wsShipTransporter').value.trim()
            : '';

        if (isDispatchVisible && (!sAddr || !sCity || !sPin)) {
            (window.showWsToast || showWsToast)(
                'Please enter godown address, city, and 6-digit PIN code for custom dispatch.',
                'error'
            );
            return false;
        }

        customShipping = {
            warehouse_name: sWarehouse || 'Primary Reseller Dispatch Hub',
            receiver_phone: sPhone || mPhone,
            address: sAddr || mAddr,
            city: sCity || mCity,
            state: sState || mState,
            pincode: sPin || mPin,
            transporter: sTrans || 'Surat Goods Transporter',
        };
    }

    var btn =
        document.getElementById('wsBtnSaveAddress') ||
        (e && e.target && e.target.querySelector ? e.target.querySelector('button[type="submit"]') : null) ||
        (e && e.target && e.target.tagName === 'BUTTON' ? e.target : null) ||
        document.querySelector('#wsAddressForm button[type="submit"]');

    if (btn) {
        btn.disabled = true;
        btn.innerHTML =
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2.5" style="animation: wsSpin 1s linear infinite;"><circle cx="12" cy="12" r="10" stroke-opacity="0.25" stroke="currentColor"></circle><path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor"></path></svg> <span>Saving Address...</span>';
    }

    function updateUIAndClose(successMsg) {
        var userRaw = localStorage.getItem('dtbrands_user');
        var user = userRaw
            ? (function () {
                  try {
                      return JSON.parse(userRaw);
                  } catch {
                      /* fallback on invalid cached user JSON */ return {};
                  }
              })()
            : {};
        if (mComp) user.companyName = mComp;
        if (mPhone) {
            user.rawPhone = mPhone;
            user.phone = '+91 ' + mPhone;
        }
        if (mAddr) user.address = mAddr;
        if (mCity) user.city = mCity;
        if (mState) user.state = mState;
        if (mPin) user.pincode = mPin;
        user.shipping_same_as_billing = isSame;
        if (customShipping) {
            user.custom_shipping = customShipping;
        } else {
            delete user.custom_shipping;
        }
        localStorage.setItem('dtbrands_user', JSON.stringify(user));
        if (window.b2bUser) Object.assign(window.b2bUser, user);

        // Update Preview Card 1: Registered GST Billing Address
        var bCompEl = document.getElementById('addrPreviewBillingComp');
        var bFullEl = document.getElementById('addrPreviewBillingFull');
        var bAttnEl = document.getElementById('addrPreviewBillingAttn');
        if (bCompEl) bCompEl.textContent = mComp || user.name || 'Registered Reseller Account';
        if (bFullEl) {
            var gstTxt = user.gstin ? ' (GSTIN: <strong>' + _dtEscB2b(user.gstin) + '</strong>)' : '';
            bFullEl.innerHTML =
                (mAddr || 'Commercial Market Address') +
                '<br>' +
                (mCity || 'Surat') +
                ', ' +
                (mState || 'Gujarat') +
                ' - ' +
                (mPin || '395002') +
                gstTxt;
        }
        if (bAttnEl)
            bAttnEl.textContent =
                'Attn: ' +
                (user.name || mComp || 'Authorized Reseller') +
                ' (+91 ' +
                (mPhone || user.phone || '917046363528') +
                ')';

        // Update Preview Card 2: Dispatch & Shipping Hub
        var dispatchBadge = document.getElementById('addrPreviewDispatchBadge');
        var dispatchTitle = document.getElementById('addrPreviewDispatchTitle');
        var dispatchFull = document.getElementById('addrPreviewDispatchFull');
        var dispatchTrans = document.getElementById('addrPreviewDispatchTransporter');
        if (isSame) {
            if (dispatchBadge)
                dispatchBadge.innerHTML =
                    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-2px; margin-right:4px;"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>Dispatch: Same as Billing';
            if (dispatchTitle) dispatchTitle.textContent = 'Direct Storefront Delivery';
            if (dispatchFull)
                dispatchFull.innerHTML =
                    'Dispatched to GST registered address: ' +
                    (mAddr || 'Commercial Market Address') +
                    ', ' +
                    (mCity || 'Surat') +
                    ' - ' +
                    (mPin || '395002');
            if (dispatchTrans) dispatchTrans.textContent = 'Preferred Hub: BlueDart Express / Surat Goods Transporter';
        } else if (customShipping) {
            if (dispatchBadge)
                dispatchBadge.innerHTML =
                    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-2px; margin-right:4px;"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>Dispatch: Custom Godown';
            if (dispatchTitle) dispatchTitle.textContent = customShipping.warehouse_name;
            if (dispatchFull)
                dispatchFull.innerHTML =
                    customShipping.address +
                    '<br>' +
                    customShipping.city +
                    ', ' +
                    customShipping.state +
                    ' - ' +
                    customShipping.pincode +
                    ' • Ph: ' +
                    customShipping.receiver_phone;
            if (dispatchTrans) dispatchTrans.textContent = 'Preferred Hub: ' + customShipping.transporter;
        }

        if (typeof closeEditAddressDrawer === 'function') closeEditAddressDrawer();
        (window.showWsToast || showWsToast)(successMsg || 'Address details saved successfully!', 'success');
    }

    function restoreBtn() {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML =
                '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#111827" stroke-width="2.2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg> <span>Save Address</span>';
        }
    }

    fetch('/api/reseller.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: dtJsonHeaders(),
        body: JSON.stringify({
            action: 'save_address',
            csrf_token: dtGetCsrfToken(),
            company_name: mComp,
            phone: mPhone,
            address: mAddr,
            address_line1: mAddr,
            city: mCity,
            state: mState,
            pincode: mPin,
            shipping_same_as_billing: isSame,
            custom_shipping: customShipping,
        }),
    })
        .then(function (r) {
            return r.json();
        })
        .then(function (res) {
            restoreBtn();
            if (res && res.success) {
                if (Array.isArray(res.addresses)) {
                    window.b2bAddresses = res.addresses;
                    if (window.DT_B2B) window.DT_B2B.renderSavedAddressesGrid(res.addresses, window.b2bUser);
                }
                updateUIAndClose(res.message || 'Address saved to live database!');
            } else {
                window.showWsToast((res && (res.error || res.message)) || 'Could not save address.', 'error');
            }
        })
        .catch(function () {
            restoreBtn();
            window.showWsToast('Network error saving address. Please try again.', 'error');
        });

    return false;
};

/* ── GST Mode Toggle ── */
function selectGstMode(mode, isAutoHydrate) {
    activeGstMode = mode;
    if (!isAutoHydrate) {
        window.__dtGstDirty = true;
    }
    var cardGst = document.getElementById('gstCardGst');
    var cardNonGst = document.getElementById('gstCardNonGst');
    var compFieldWrap = document.getElementById('wsCompanyNameFieldWrap');
    var gstNumberWrap = document.getElementById('gstNumberFieldWrap');
    var nonGstNoticeWrap = document.getElementById('nonGstNoticeWrap');
    var compInput = document.getElementById('wsCompanyName');
    var gstInput = document.getElementById('wsGstNumber');

    if (mode === 'gst') {
        if (cardGst) cardGst.classList.add('selected');
        if (cardNonGst) cardNonGst.classList.remove('selected');
        if (compFieldWrap) compFieldWrap.style.display = 'flex';
        if (gstNumberWrap) gstNumberWrap.style.display = 'flex';
        if (nonGstNoticeWrap) nonGstNoticeWrap.style.display = 'none';
        if (compInput) compInput.required = true;
        if (gstInput) gstInput.required = true;
        if (!isAutoHydrate) {
            if (compInput && !compInput.value.trim()) compInput.focus();
            else if (gstInput) gstInput.focus();
        }
    } else {
        if (cardGst) cardGst.classList.remove('selected');
        if (cardNonGst) cardNonGst.classList.add('selected');
        if (compFieldWrap) compFieldWrap.style.display = 'none';
        if (gstNumberWrap) gstNumberWrap.style.display = 'none';
        if (nonGstNoticeWrap) nonGstNoticeWrap.style.display = 'block';
        if (compInput) compInput.required = false;
        if (gstInput) gstInput.required = false;
    }
}
window.selectGstMode = selectGstMode;

/* ── Indian GSTIN Validation ── */
function validateGstinInput(input) {
    if (!input) return;
    var stateTag = document.getElementById('gstStateDetectTag');
    if (window.DT_B2B && typeof window.DT_B2B.validateGstinValue === 'function') {
        var parsed = window.DT_B2B.validateGstinValue(input.value);
        input.value = parsed.val;
        if (stateTag) {
            stateTag.textContent = parsed.badgeText;
            stateTag.style.color = parsed.badgeColor;
        }
        return;
    }
    input.value = String(input.value || '')
        .toUpperCase()
        .replace(/[^0-9A-Z]/g, '')
        .slice(0, 15);
}
window.validateGstinInput = validateGstinInput;

/* ── Render Orders Table & Mobile Cards ── */
function getWsStatusBadgeHtml(status) {
    var raw = String(status || 'Processing').trim();
    var b =
        window.DT_B2B && typeof window.DT_B2B.classifyOrderBucket === 'function'
            ? window.DT_B2B.classifyOrderBucket({ status: raw })
            : raw.toLowerCase();
    if (b === 'delivered' || b === 'completed') {
        return `<span class="ws-status-badge delivered" style="display:inline-flex; align-items:center; gap:3px;"><svg style="width:11px;height:11px;stroke:currentColor;fill:none;stroke-width:2.5;" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"></polyline></svg> DELIVERED</span>`;
    }
    if (b === 'in_transit' || b === 'shipped' || b === 'in transit' || b === 'dispatched') {
        var lbl = raw.toLowerCase().indexOf('transit') !== -1 ? 'IN TRANSIT' : 'SHIPPED';
        return `<span class="ws-status-badge shipped" style="display:inline-flex; align-items:center; gap:3px;"><svg style="width:11px;height:11px;stroke:currentColor;fill:none;stroke-width:2.5;" viewBox="0 0 24 24"><path d="M1 3h15v13H1z"></path><path d="M16 8h4l3 3v5h-7V8z"></path><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg> ${lbl}</span>`;
    }
    if (b === 'cancelled' || b === 'returned') {
        return `<span class="ws-status-badge returned" style="display:inline-flex; align-items:center; gap:3px;">${raw.toUpperCase()}</span>`;
    }
    return `<span class="ws-status-badge processing" style="display:inline-flex; align-items:center; gap:3px;"><svg style="width:11px;height:11px;stroke:currentColor;fill:none;stroke-width:2.5;" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg> PROCESSING</span>`;
}

window.DT_ORDER_LIST_GETTER = function () {
    return activeOrdersList;
};

var currentOrderScopeFilter = 'all';
var currentOrderCustomerFilter = '';

function dtPhone10(raw) {
    var d = String(raw || '').replace(/\D+/g, '');
    return d.length > 10 ? d.slice(-10) : d;
}

function dtIsSelfOrder(o) {
    if (!o) return true;
    if (o.order_scope === 'self') return true;
    if (o.order_scope === 'customer') return false;
    var me = window.b2bUser || {};
    var mePhone = dtPhone10(me.phone || '');
    var meName = String(me.name || '').trim().toLowerCase();
    var shipPhone = dtPhone10(o.shipping_phone || o.customer_phone || '');
    var shipName = String(o.shipping_name || o.customer_name || '').trim().toLowerCase();
    if (o.is_reseller_dropship === false) return true;
    if (mePhone.length === 10 && shipPhone === mePhone && (!meName || !shipName || shipName === meName)) return true;
    return !o.is_reseller_dropship && !o.crm_customer_id;
}

function getOrdersForCrmCustomer(c) {
    if (!c) return [];
    var me = window.b2bUser || {};
    var mePhone = dtPhone10(me.phone || '');
    var meName = String(me.name || '').trim().toLowerCase();
    var cPhone = dtPhone10(c.whatsapp || c.mobile || c.phone || '');
    var cName = String(c.name || '').trim().toLowerCase();
    var matchedNums = Array.isArray(c.matched_order_numbers) ? c.matched_order_numbers.map(String) : [];
    return (Array.isArray(activeOrdersList) ? activeOrdersList : []).filter(function (o) {
        if (!o || dtIsSelfOrder(o)) return false;
        if (o.crm_customer_id && String(o.crm_customer_id) === String(c.id)) return true;
        var ordNum = String(o.order_number || o.id || '');
        if (matchedNums.length && matchedNums.indexOf(ordNum) !== -1) return true;
        var shipPhone = dtPhone10(o.shipping_phone || o.customer_phone || '');
        var shipName = String(o.shipping_name || o.customer_name || '').trim().toLowerCase();
        if (cPhone.length === 10 && cPhone !== mePhone && shipPhone === cPhone) return true;
        if (cName && cName !== meName && shipName === cName && (!shipPhone || shipPhone !== mePhone)) return true;
        return false;
    });
}

function renderOrderScopeBadgeHtml(o) {
    if (dtIsSelfOrder(o)) {
        return '<span style="display:inline-flex;align-items:center;gap:4px;font-size:0.65rem;font-weight:800;padding:2px 7px;border-radius:999px;background:#FAF5E8;color:#8A681F;border:1px solid #DFC994;margin-top:3px;">MY SELF ORDER</span>';
    }
    var targetName = String(o.crm_customer_name || o.shipping_name || o.customer_name || 'Customer').trim();
    return '<span style="display:inline-flex;align-items:center;gap:4px;font-size:0.65rem;font-weight:800;padding:2px 7px;border-radius:999px;background:#DCFCE7;color:#166534;border:1px solid #86EFAC;margin-top:3px;">FOR: ' + _dtEscB2b(targetName) + '</span>';
}

function ensureOrdersCustomerFilterBar() {
    var filterWrap = document.querySelector('#tabPaneOrders .ws-orders-filter-btns');
    if (!filterWrap || !filterWrap.parentNode) return;
    var bar = document.getElementById('wsOrderScopeBar');
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'wsOrderScopeBar';
        bar.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 12px;margin:0 0 10px;background:#FAF8F4;border:1px solid rgba(212,175,55,0.28);border-radius:10px;';
        filterWrap.parentNode.parentNode.insertBefore(bar, filterWrap.parentNode.nextSibling);
    }
    var allList = Array.isArray(activeOrdersList) ? activeOrdersList : [];
    var selfCount = 0;
    var custCount = 0;
    allList.forEach(function (o) {
        if (dtIsSelfOrder(o)) selfCount++;
        else custCount++;
    });
    var crmList = getResellerCustomers();
    var pillCss = function (active) {
        return 'cursor:pointer;font-size:0.74rem;font-weight:800;padding:5px 11px;border-radius:999px;border:1.2px solid ' +
            (active ? '#8A681F;background:#FAF5E8;color:#785912;' : '#E2DDD1;background:#FFFFFF;color:#574D3F;');
    };
    bar.innerHTML =
        '<button type="button" style="' + pillCss(currentOrderScopeFilter === 'all' && !currentOrderCustomerFilter) + '" onclick="setOrderScopeFilter(\'all\')">All (' + allList.length + ')</button>' +
        '<button type="button" style="' + pillCss(currentOrderScopeFilter === 'customer' && !currentOrderCustomerFilter) + '" onclick="setOrderScopeFilter(\'customer\')">Customer Orders (' + custCount + ')</button>' +
        '<button type="button" style="' + pillCss(currentOrderScopeFilter === 'self') + '" onclick="setOrderScopeFilter(\'self\')">My Self Orders (' + selfCount + ')</button>' +
        '<select id="wsOrdersCustomerFilter" aria-label="Filter by customer" onchange="setOrderCustomerFilter(this.value)" style="margin-left:auto;min-height:32px;border-radius:8px;border:1px solid #D4AF37;background:#FFFFFF;padding:4px 10px;font-size:0.76rem;font-weight:700;color:#1C1917;max-width:100%;">' +
            '<option value="">All CRM Customers</option>' +
            crmList.map(function (c) {
                var cnt = getOrdersForCrmCustomer(c).length;
                return '<option value="' + _dtEscB2b(c.id) + '"' + (String(currentOrderCustomerFilter) === String(c.id) ? ' selected' : '') + '>' + _dtEscB2b(c.name) + ' (' + cnt + ')</option>';
            }).join('') +
        '</select>';
}

function setOrderScopeFilter(scope) {
    currentOrderScopeFilter = scope || 'all';
    if (scope === 'self' || scope === 'all') currentOrderCustomerFilter = '';
    filterOrdersTable();
}
window.setOrderScopeFilter = setOrderScopeFilter;

function setOrderCustomerFilter(custId) {
    currentOrderCustomerFilter = String(custId || '').trim();
    currentOrderScopeFilter = currentOrderCustomerFilter ? 'customer' : 'all';
    filterOrdersTable();
}
window.setOrderCustomerFilter = setOrderCustomerFilter;

function viewCustomerOrdersInTab(custId) {
    currentOrderCustomerFilter = String(custId || '').trim();
    currentOrderScopeFilter = 'customer';
    currentOrderStatusFilter = 'all';
    if (typeof switchWsTab === 'function') switchWsTab('orders');
    filterOrdersTable();
}
window.viewCustomerOrdersInTab = viewCustomerOrdersInTab;

function renderOrdersView(orders) {
    ensureOrdersCustomerFilterBar();
    if (window.DT_B2B && typeof window.DT_B2B.syncOrderAndTrackingFilterCounts === 'function') {
        window.DT_B2B.syncOrderAndTrackingFilterCounts(activeOrdersList);
    }
    var tbody = document.getElementById('wsOrdersTbody');
    var mobContainer = document.getElementById('wsMobileOrdersCards');
    var overviewContainer = document.getElementById('overviewOrdersContainer');

    if (!tbody || !mobContainer) return;

    tbody.innerHTML = '';
    mobContainer.innerHTML = '';

    if (orders.length === 0) {
        tbody.innerHTML =
            '<tr><td colspan="7" style="text-align:center; padding:30px; color:#6B6358;">No matching reseller orders found.</td></tr>';
        mobContainer.innerHTML =
            '<div style="text-align:center; padding:30px; color:#6B6358; font-weight:600;">No matching orders found.</div>';
        return;
    }

    orders.forEach(function (o) {
        var badgeHtml = getWsStatusBadgeHtml(o.status);
        var oKeyAttr = _dtEscB2b(o.order_number || o.id || '');

        // 1. Desktop Row
        var tr = document.createElement('tr');
        tr.innerHTML = `
                    <td class="ws-order-id-cell" style="white-space:nowrap;"><span style="font-weight:800; padding:3px 9px; background:#FAF8F4; border:1px solid rgba(212,175,55,0.35); border-radius:6px; white-space:nowrap; display:inline-block;">${o.id}</span></td>
                    <td style="color:#6B6358; font-weight:600; font-size:0.78rem; white-space:nowrap;">${_dtEscB2b(o.date)}</td>
                    <td>
                        <div class="ws-prod-mini-cell">
                            <img src="${_dtEscB2b(o.image)}" alt="${_dtEscB2b(o.productName)}" class="ws-prod-mini-img" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                            <div>
                                <strong style="font-size:0.84rem; color:var(--ws-text-main); font-family:var(--ws-font-serif);">${_dtEscB2b(o.productName)}</strong>
                                <div style="font-size:0.72rem; color:var(--ws-text-muted);">SKU: ${_dtEscB2b(o.sku)} • ${_dtEscB2b(o.courier)}</div>
                                <div>${renderOrderScopeBadgeHtml(o)}</div>
                            </div>
                        </div>
                    </td>
                    <td style="white-space:nowrap;"><strong style="font-size:0.84rem;">${o.qty} Pcs</strong></td>
                    <td style="white-space:nowrap;"><strong style="color:var(--ws-gold-primary); font-size:0.92rem;">₹${Number(o.total).toLocaleString('en-IN')}</strong></td>
                    <td style="white-space:nowrap;">${badgeHtml}</td>
                    <td style="white-space:nowrap;">
                        <div style="display:flex; gap:6px; white-space:nowrap;">
                            <button type="button" class="ws-btn ws-btn-secondary ws-btn-sm dt-btn-pale" style="font-weight:700;" data-order-key="${oKeyAttr}" onclick="dtOpenOrderDetails(this)">
                                Details
                            </button>
                            <button type="button" class="ws-btn ws-btn-primary ws-btn-sm" style="font-weight:700;" data-order-key="${oKeyAttr}" onclick="dtOpenOrderInvoice(this)">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block; vertical-align:middle;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg> <span>Invoice</span>
                            </button>
                            ${window.DT_B2B && window.DT_B2B.renderOrderActionButton ? window.DT_B2B.renderOrderActionButton(o, 'reseller', true) : ''}
                        </div>
                    </td>
                `;
        tbody.appendChild(tr);

        // 2. Mobile Card
        var card = document.createElement('div');
        card.className = 'ws-mob-order-card';
        card.innerHTML = `
                    <div class="ws-mob-order-top">
                        <span class="ws-order-id-cell" style="font-size:0.84rem; font-weight:800; padding:2px 7px; background:#FAF8F4; border:1px solid rgba(212,175,55,0.3); border-radius:6px;">${_dtEscB2b(o.id)}</span>
                        ${badgeHtml}
                    </div>
                    <div class="ws-mob-order-body">
                        <img src="${_dtEscB2b(o.image)}" alt="${_dtEscB2b(o.productName)}" class="ws-mob-order-img" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                        <div class="ws-mob-order-info">
                            <h4 class="ws-mob-order-title">${_dtEscB2b(o.productName)}</h4>
                            <div class="ws-mob-order-meta"><span style="color:#B45309; font-weight:700;">${_dtEscB2b(o.date)}</span> • Lot: <strong>${_dtEscB2b(o.qty)} Pcs</strong></div>
                            <div class="ws-mob-order-meta">${o.awb && String(o.awb).trim() ? _dtEscB2b(o.courier) + ' (AWB: ' + _dtEscB2b(o.awb) + ')' : _dtEscB2b(o.courier || 'DT Dispatch Queue') + ' • Awaiting AWB'}</div>
                            <div>${renderOrderScopeBadgeHtml(o)}</div>
                            <div class="ws-mob-order-price-row" style="margin-top:2px;">
                                <span class="ws-mob-order-price">₹${Number(o.total).toLocaleString('en-IN')}</span>
                            </div>
                        </div>
                    </div>
                    <div class="ws-mob-order-actions">
                        <button type="button" class="ws-btn ws-btn-secondary ws-btn-sm dt-btn-pale" style="font-weight:700; display:inline-flex; align-items:center; justify-content:center; gap:4px;" data-order-key="${oKeyAttr}" onclick="dtOpenOrderDetails(this)">
                            <svg style="width:13px;height:13px;stroke:currentColor;fill:none;stroke-width:2;" viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg> Details
                        </button>
                        <button type="button" class="ws-btn ws-btn-primary ws-btn-sm" style="font-weight:700; display:inline-flex; align-items:center; justify-content:center; gap:4px;" data-order-key="${oKeyAttr}" onclick="dtOpenOrderInvoice(this)">
                            <svg style="width:13px;height:13px;stroke:#FFFFFF;fill:none;stroke-width:2;" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg> GST Invoice
                        </button>
                    </div>
                    <div class="dt-ord-act-row">${window.DT_B2B && window.DT_B2B.renderOrderActionButton ? window.DT_B2B.renderOrderActionButton(o, 'reseller', false) : ''}</div>
                `;
        mobContainer.appendChild(card);
    });

    // Populate Overview Recent Snapshot (First 3)
    if (overviewContainer) {
        overviewContainer.innerHTML = '';
        var recent3 = orders.slice(0, 3);
        var overList = document.createElement('div');
        overList.className = 'ws-mobile-order-cards';
        overList.style.display = 'flex';
        recent3.forEach(function (o) {
            var badgeHtml = getWsStatusBadgeHtml(o.status);
            var oKeyAttr = _dtEscB2b(o.order_number || o.id || '');
            var card = document.createElement('div');
            card.className = 'ws-mob-order-card';
            card.innerHTML = `
                        <div class="ws-mob-order-top">
                            <span class="ws-order-id-cell" style="font-size:0.84rem; font-weight:800; padding:2px 7px; background:#FAF8F4; border:1px solid rgba(212,175,55,0.3); border-radius:6px;">${_dtEscB2b(o.id)}</span>
                            ${badgeHtml}
                        </div>
                        <div class="ws-mob-order-body">
                            <img src="${_dtEscB2b(o.image)}" alt="${_dtEscB2b(o.productName)}" class="ws-mob-order-img" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                            <div class="ws-mob-order-info">
                                <h4 class="ws-mob-order-title">${_dtEscB2b(o.productName)}</h4>
                                <div class="ws-mob-order-meta"><span style="color:#B45309; font-weight:700;">${_dtEscB2b(o.date)}</span> • Lot: <strong>${_dtEscB2b(o.qty)} Pcs</strong></div>
                                <div class="ws-mob-order-meta">${o.awb && String(o.awb).trim() ? _dtEscB2b(o.courier) + ' (AWB: ' + _dtEscB2b(o.awb) + ')' : _dtEscB2b(o.courier || 'DT Dispatch Queue') + ' • Awaiting AWB'}</div>
                                <div class="ws-mob-order-price-row" style="margin-top:6px; display:flex; justify-content:space-between; align-items:center;">
                                    <span class="ws-mob-order-price">₹${Number(o.total).toLocaleString('en-IN')}</span>
                                    <button type="button" class="ws-btn ws-btn-primary ws-btn-sm" style="font-weight:700; display:inline-flex; align-items:center; gap:4px;" data-order-key="${oKeyAttr}" onclick="dtOpenOrderInvoice(this)">
                                        <svg style="width:12px;height:12px;stroke:#FFFFFF;fill:none;stroke-width:2;" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg> GST Invoice
                                    </button>
                                </div>
                            </div>
                        </div>
                        <div class="dt-ord-act-row">${window.DT_B2B && window.DT_B2B.renderOrderActionButton ? window.DT_B2B.renderOrderActionButton(o, 'reseller', false) : ''}</div>
                    `;
            overList.appendChild(card);
        });
        overviewContainer.appendChild(overList);
    }
}

/* ── Filter Orders Controller ── */
function filterOrdersTable() {
    var input = document.getElementById('wsOrdersSearchInput');
    var search = (input ? input.value : '').toLowerCase().trim();
    var clearBtn = document.getElementById('wsOrdersSearchClear');
    if (clearBtn) clearBtn.style.display = search ? 'flex' : 'none';

    var selectedCustObj = currentOrderCustomerFilter
        ? getResellerCustomers().find(function (c) { return String(c.id) === String(currentOrderCustomerFilter); }) || null
        : null;
    var custScopedSet = selectedCustObj
        ? new Set(getOrdersForCrmCustomer(selectedCustObj).map(function (x) { return String(x.order_number || x.id || ''); }))
        : null;

    var filtered = activeOrdersList.filter(function (o) {
        if (currentOrderScopeFilter === 'self' && !dtIsSelfOrder(o)) return false;
        if (currentOrderScopeFilter === 'customer' && dtIsSelfOrder(o)) return false;
        if (custScopedSet && !custScopedSet.has(String(o.order_number || o.id || ''))) return false;
        if (window.DT_B2B && typeof window.DT_B2B.matchOrderByStatusAndQuery === 'function') {
            var qOk = window.DT_B2B.matchOrderByStatusAndQuery(o, currentOrderStatusFilter, search);
            if (!qOk && search) {
                var extraHay = [o.shipping_name, o.customer_name, o.crm_customer_name, o.shipping_phone, o.customer_phone]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                var stOk = window.DT_B2B.matchOrderByStatusAndQuery(o, currentOrderStatusFilter, '');
                return stOk && extraHay.indexOf(search) !== -1;
            }
            return qOk;
        }
        var matchStatus =
            currentOrderStatusFilter === 'all' ||
            String(o.status || '').toLowerCase() === String(currentOrderStatusFilter || '').toLowerCase();
        var matchSearch =
            !search ||
            [o.id, o.order_number, o.productName, o.courier, o.awb, o.shipping_name, o.customer_name, o.crm_customer_name, o.shipping_phone]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .indexOf(search) !== -1;
        return matchStatus && matchSearch;
    });
    renderOrdersView(filtered);
}
window.filterOrdersTable = filterOrdersTable;

function clearOrdersSearch() {
    var input = document.getElementById('wsOrdersSearchInput');
    if (input) {
        input.value = '';
        input.focus();
    }
    var clearBtn = document.getElementById('wsOrdersSearchClear');
    if (clearBtn) clearBtn.style.display = 'none';
    filterOrdersTable();
}
window.clearOrdersSearch = clearOrdersSearch;

function setOrderStatusFilter(status, btn) {
    currentOrderStatusFilter = status;
    if (btn && btn.parentElement) {
        btn.parentElement.querySelectorAll('button').forEach(function (b) {
            b.classList.remove('active');
        });
        btn.classList.add('active');
    }
    filterOrdersTable();
}
window.setOrderStatusFilter = setOrderStatusFilter;

/* ════════════════════════════════════════════════════
           ANALYTICS ENGINE: MODES (OVERVIEW/SALES/REVENUE) & DATE RANGES
        ════════════════════════════════════════════════════ */
var analyticsMode = 'overview';
var currentSelectedDateRange = 'all';
var currentCustomStartDate = '';
var currentCustomEndDate = '';

var WS_ICONS = {
    calendar:
        '<svg class="ws-ico gold" style="margin-right:4px;" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>',
    dress: '<svg class="ws-ico gold" style="margin-right:5px;" viewBox="0 0 24 24"><path d="M20.38 3.46L16 2 12 5.5 8 2l-4.38 1.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"></path></svg>',
    package:
        '<svg class="ws-ico" style="width:13px;height:13px;margin-right:3px;stroke:#FFFFFF;" viewBox="0 0 24 24"><line x1="16.5" y1="9.4" x2="7.5" y2="4.21"></line><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>',
    card: '<svg class="ws-ico" style="width:13px;height:13px;margin-right:3px;stroke:#FFFFFF;" viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>',
};

function getDynamicAnalyticsData(mode, range) {
    var rawOrders = Array.isArray(window.b2bOrders)
        ? window.b2bOrders
        : Array.isArray(activeOrdersList)
          ? activeOrdersList
          : [];
    var orders =
        window.DT_B2B && typeof window.DT_B2B.filterOrdersByDate === 'function'
            ? window.DT_B2B.filterOrdersByDate(
                  rawOrders,
                  range || currentSelectedDateRange,
                  currentCustomStartDate,
                  currentCustomEndDate
              )
            : rawOrders;
    var kpis = window.b2bKpis || {};
    var real =
        window.DT_B2B && typeof window.DT_B2B.calcRealAnalytics === 'function'
            ? window.DT_B2B.calcRealAnalytics(orders, 'reseller')
            : null;
    var totalOrders = real ? real.totalOrders : orders.length;
    var totalSpend = real
        ? real.totalSpend
        : orders.reduce(function (acc, o) {
              return acc + Number(o.total || o.total_amount || 0);
          }, 0);
    var totalUnits = real
        ? real.totalUnits
        : orders.reduce(function (acc, o) {
              return acc + Number(o.qty || o.items_count || 1);
          }, 0);
    var commissionRate = real ? real.commissionRate : Number(kpis.commission_rate || 15);
    var totalEarnings = real ? real.estimatedEarnings : Math.round(totalSpend * (commissionRate / 100));
    var pendingOrders = orders.filter(function (o) {
        var s = (o.status || '').toLowerCase();
        return ['pending', 'processing', 'in transit', 'in_transit', 'shipped'].indexOf(s) !== -1;
    }).length;

    var tierName = totalOrders >= 50 ? 'Tier 2: Silver' : 'Tier 1: Active Reseller';
    var tierRem = Math.max(0, 50 - totalOrders);
    var targetQuota = 250000;
    var targetAchieved = totalSpend;
    var targetRemaining = Math.max(0, targetQuota - targetAchieved);
    var gaugePct = targetQuota > 0 ? Math.min(100, Math.round((targetAchieved / targetQuota) * 100)) : 0;
    var gaugeOffset = Math.round(251.33 - 251.33 * (Math.min(100, Math.max(0, gaugePct)) / 100));

    var cats = real
        ? real.categories.map(function (c) {
              return {
                  name: c.name,
                  val: '₹' + Number(c.val || 0).toLocaleString('en-IN') + ' (' + c.pct + '%)',
                  fill: c.pct,
              };
          })
        : [{ name: 'No Category Orders Yet', val: '₹0 (0%)', fill: 0 }];

    var cards = [];
    if (mode === 'sales') {
        cards = [
            {
                label: 'Active Reseller Lots',
                val: totalOrders + ' Lots',
                pill: totalOrders > 0 ? 'Active' : '0 Active',
                isGold: true,
            },
            {
                label: 'Reseller Units Sold',
                val: totalUnits + ' Pcs',
                pill: totalUnits > 0 ? 'Verified DB Qty' : '0 Pcs',
                isGold: false,
            },
            {
                label: 'Consignments in Transit',
                val: pendingOrders + ' Lots',
                pill: pendingOrders > 0 ? 'Dispatching' : 'Cleared',
                isGold: false,
            },
            {
                label: 'Dispatched Share',
                val: real ? real.fulfillmentRateText : '0%',
                pill: real ? real.dispatchText : '0 Dispatched',
                isGold: true,
            },
        ];
    } else if (mode === 'revenue') {
        var gstCredit = real ? real.gstInputCredit : 0;
        cards = [
            {
                label: 'Resale Revenue',
                val: '₹' + totalSpend.toLocaleString('en-IN'),
                pill: 'Gross Volume',
                isGold: true,
            },
            {
                label: 'Reseller Earnings',
                val: '₹' + totalEarnings.toLocaleString('en-IN'),
                pill: commissionRate + '% Commission',
                isGold: false,
            },
            {
                label: 'GST Recorded',
                val: '₹' + gstCredit.toLocaleString('en-IN'),
                pill: gstCredit > 0 ? 'GSTR-1 Match' : 'Price Incl.',
                isGold: false,
            },
            {
                label: 'Avg. Order Value',
                val: '₹' + (real ? real.avgOrderValue : 0).toLocaleString('en-IN'),
                pill: totalOrders + ' Orders',
                isGold: true,
            },
        ];
    } else {
        cards = [
            {
                label: 'Reseller Account Tier',
                val: totalOrders >= 50 ? 'Tier 2' : 'Tier 1',
                pill: totalOrders + ' / 50 Orders',
                isGold: true,
            },
            {
                label: 'Total Reseller Orders',
                val: String(totalOrders),
                pill: pendingOrders + ' In Progress',
                isGold: false,
            },
            { label: 'Total Units Resold', val: totalUnits + ' Pcs', pill: 'Consignments', isGold: false },
            {
                label: 'Total Resale Turnover',
                val: '₹' + totalSpend.toLocaleString('en-IN'),
                pill: 'Gross Volume',
                isGold: true,
            },
        ];
    }

    return {
        sub:
            totalOrders > 0
                ? 'Live Database Reseller Sales, Margin Growth & Delivery Performance'
                : 'Zero active reseller consignments recorded. Place stock orders from the live catalog.',
        cards: cards,
        chartTitle:
            mode === 'sales'
                ? 'Reseller Unit Volume (Pcs)'
                : mode === 'revenue'
                  ? 'Resale Revenue Flow (₹)'
                  : 'Monthly Sales Trend',
        barActive: new Date().getMonth(),
        gauge: {
            pct: gaugePct + '%',
            offset: gaugeOffset,
            badge: real ? real.growthText : totalOrders > 0 ? totalOrders + ' Orders' : 'Target Tracking',
            desc:
                totalOrders > 0
                    ? 'You achieved <strong>₹' +
                      totalSpend.toLocaleString('en-IN') +
                      '</strong> in resale orders. Just <strong>₹' +
                      targetRemaining.toLocaleString('en-IN') +
                      '</strong> left to complete ' +
                      tierName +
                      ' quota!'
                    : 'You have not placed any orders yet. Place your first order to start target tracking!',
            target: '₹2.50L',
            rev: '₹' + totalSpend.toLocaleString('en-IN'),
            today: '₹' + (real ? (real.dailyVelocity || real.todaySpend || 0).toLocaleString('en-IN') : '0') + '/d',
                todayTitle: 'Today (IST): ₹' + (real ? (real.todaySpend || 0).toLocaleString('en-IN') : '0'),
        },
        catTitle: WS_ICONS.dress + ' Category Resale Breakdown',
        cats: cats,
        kpis: [
            {
                label: 'Avg. Reseller Margin',
                num: commissionRate + '%',
                sub: totalOrders > 0 ? 'Direct Atelier Margins' : commissionRate + '% Standard Margin',
            },
            {
                label: 'Orders Dispatched',
                num: real ? real.dispatchText : '0 Dispatched',
                sub: WS_ICONS.lightning + ' ' + (real && real.topCourier ? real.topCourier : 'Awaiting Orders'),
            },
            {
                label: 'Total Resale Earned',
                num: '₹' + totalEarnings.toLocaleString('en-IN'),
                sub: ' ' + totalOrders + ' Orders Realized',
            },
            {
                label: 'Fulfillment Rate',
                num: real ? real.fulfillmentRateText : '0%',
                sub: ' ' + totalOrders + ' Consignments Recorded',
            },
        ],
        milestoneBadge: tierName + ' (Active)',
        milestoneVal: tierName + ' Member',
            milestoneOrders: (real ? real.totalOrders : totalOrders) + ' / ' + (real ? real.nextTierTarget : 50) + ' Orders',
            milestonePct: real ? real.tierPct : Math.min(100, Math.round((totalOrders / 50) * 100)),
        milestoneDesc:
            'Complete <strong>' +
            tierRem +
            ' more orders</strong> to automatically unlock <strong>Tier 2: Silver Reseller</strong> with extra +3% margin rebate!',
    };
}

function updateDashboardAnalytics() {
    var data = getDynamicAnalyticsData(analyticsMode, currentSelectedDateRange);

    // 1. Update Subtitle
    var subEl = document.getElementById('statsSubtitle');
    if (subEl) subEl.textContent = data.sub;

    // 2. Update Top 4 Metric Cards
    for (var i = 0; i < 4; i++) {
        var c = data.cards[i];
        var lbl = document.getElementById('statLabel' + (i + 1));
        var val = document.getElementById('statVal' + (i + 1));
        var pill = document.getElementById('statPill' + (i + 1));
        if (lbl && c) lbl.textContent = c.label;
        if (val && c) {
            val.innerHTML = c.val;
            if (c.isGold) {
                val.style.color = 'var(--ws-gold-primary)';
            } else {
                val.style.color = 'var(--ws-text-main)';
            }
        }
        if (pill && c) pill.textContent = c.pill;
    }

    // Update 3D Corner Tag dynamically based on tier
    var ribbonTag = document.getElementById('wsTierRibbonTag');
    var ribbonText = document.getElementById('wsTierRibbonText');
    if (ribbonTag && ribbonText) {
        var tierVal = data.cards && data.cards[0] && data.cards[0].val ? data.cards[0].val.toLowerCase() : '';
        if (tierVal.includes('5') || tierVal.includes('platinum')) {
            ribbonTag.className = 'ws-tier-ribbon-tag platinum';
            ribbonText.textContent = 'PLATINUM';
        } else if (tierVal.includes('4') || tierVal.includes('diamond')) {
            ribbonTag.className = 'ws-tier-ribbon-tag diamond';
            ribbonText.textContent = 'DIAMOND';
        } else if (tierVal.includes('3') || tierVal.includes('gold')) {
            ribbonTag.className = 'ws-tier-ribbon-tag gold';
            ribbonText.textContent = 'GOLD';
        } else if (tierVal.includes('2') || tierVal.includes('silver')) {
            ribbonTag.className = 'ws-tier-ribbon-tag silver';
            ribbonText.textContent = 'SILVER';
        } else {
            ribbonTag.className = 'ws-tier-ribbon-tag non-vip';
            ribbonText.textContent = 'NON VIP';
        }
    }

    // 3. Update Bar Chart Active Column & Title
    var chartTitleEl = document.getElementById('chartTitle');
    if (chartTitleEl) chartTitleEl.innerHTML = data.chartTitle;

    for (var b = 0; b < 12; b++) {
        var col = document.getElementById('barMonth' + b);
        if (col) {
            col.classList.remove('active');
            if (b === data.barActive) col.classList.add('active');
        }
    }

    // 4. Update Target Gauge
    var gVal = document.getElementById('targetGaugeVal');
    var gBadge = document.getElementById('targetGaugeBadge');
    var gFill = document.getElementById('targetGaugeFill');
    var gDesc = document.getElementById('targetGaugeDesc');
    var gTarget = document.getElementById('gStatTarget');
    var gRev = document.getElementById('gStatRevenue');
    var gToday = document.getElementById('gStatToday');

    if (gVal) gVal.textContent = data.gauge.pct;
    if (gBadge) gBadge.textContent = data.gauge.badge;
    if (gFill) gFill.style.strokeDashoffset = data.gauge.offset;
    if (gDesc) gDesc.innerHTML = data.gauge.desc;
    if (gTarget) gTarget.textContent = data.gauge.target;
    if (gRev) gRev.textContent = data.gauge.rev;
    if (gToday) {
            gToday.textContent = data.gauge.today;
            if (data.gauge.todayTitle) gToday.title = data.gauge.todayTitle;
        }
        var gQuotaPill = document.getElementById('targetQuotaPill');
        if (gQuotaPill) gQuotaPill.textContent = data.gauge.pct + ' Quota';
        var pctNum = Math.max(0, Math.min(100, parseFloat(String(data.gauge.pct || '0')) || 0));
        var angRad = Math.PI - (pctNum / 100) * Math.PI;
        var tipCx = (100 + 80 * Math.cos(angRad)).toFixed(2);
        var tipCy = (100 - 80 * Math.sin(angRad)).toFixed(2);
        ['targetGaugeIndicatorGlow', 'targetGaugeIndicatorDot'].forEach(function (gid) {
            var cEl = document.getElementById(gid);
            if (!cEl) return;
            cEl.setAttribute('cx', tipCx);
            cEl.setAttribute('cy', tipCy);
            cEl.style.opacity = pctNum > 0 ? '1' : '0';
        });

    // 5. Update Category Breakdown List
    var catTitleEl = document.getElementById('catBreakdownTitle');
    if (catTitleEl) catTitleEl.innerHTML = data.catTitle;

    var catList = document.getElementById('catProgList');
    if (catList && data.cats) {
        catList.innerHTML = '';
        data.cats.forEach(function (item) {
            var row = document.createElement('div');
            row.className = 'ws-cat-prog-item';
            row.innerHTML = `
                        <div class="ws-cat-prog-header">
                            <span class="ws-cat-prog-name">${item.name}</span>
                            <span class="ws-cat-prog-val">${item.val}</span>
                        </div>
                        <div class="ws-cat-prog-track">
                            <div class="ws-cat-prog-fill" style="width: ${Math.max(item.fill > 0 ? 3 : 0, item.fill)}%; --prog-w: ${item.fill}%;"></div>
                        </div>
                    `;
            catList.appendChild(row);
        });
    }

    // 6. Update KPIs Grid
    var kpiContainer = document.getElementById('kpiGrid');
    if (kpiContainer && data.kpis) {
        kpiContainer.innerHTML = '';
        data.kpis.forEach(function (k) {
            var box = document.createElement('div');
            box.className = 'ws-kpi-box';
            box.innerHTML = `
                        <div class="ws-kpi-label">${k.label}</div>
                        <div class="ws-kpi-num">${k.num}</div>
                        <div class="ws-kpi-sub">${k.sub}</div>
                    `;
            kpiContainer.appendChild(box);
        });
    }

    // 7. Update Milestone
    var mBadge = document.getElementById('statsMilestoneBadge');
    var mVal = document.getElementById('statsMilestoneVal');
    var mDesc = document.getElementById('statsMilestoneDesc');
    if (mBadge) mBadge.innerHTML = data.milestoneBadge;
    if (mVal) mVal.innerHTML = data.milestoneVal;
    if (mDesc) mDesc.innerHTML = data.milestoneDesc;
        var mOrders = document.getElementById('statsMilestoneOrders');
        var mBar = document.getElementById('statsMilestoneBar');
        var mVipBadge = document.getElementById('vipTierOrdersBadge');
        if (mOrders && data.milestoneOrders) mOrders.textContent = data.milestoneOrders;
        if (mBar && typeof data.milestonePct === 'number') mBar.style.width = data.milestonePct + '%';
        if (mVipBadge && data.milestoneOrders) mVipBadge.textContent = data.milestoneOrders + ' Completed';
}

function setOverviewFilter(mode, btn) {
    analyticsMode = mode;
    if (btn && btn.parentElement) {
        btn.parentElement.querySelectorAll('button').forEach(function (b) {
            b.classList.remove('active');
        });
        btn.classList.add('active');
    }
    updateDashboardAnalytics();
    showWsToast(' Switched to ' + mode.toUpperCase() + ' Analytics Mode');
}

/* ── Date Range Modal Controller ── */
function openDateRangePicker() {
    showModal('wsDateRangeModal');
}

function closeDateRangeModal() {
    hideModal('wsDateRangeModal');
}

function applyDatePreset(presetKey, label) {
    currentSelectedDateRange = presetKey;

    var labelEl = document.getElementById('selectedDateRangeLabel');
    if (labelEl) labelEl.textContent = label;

    // Highlight selected button inside modal
    var modalButtons = document.querySelectorAll('#datePresetButtons button');
    modalButtons.forEach(function (b) {
        b.className = 'ws-btn ws-btn-secondary';
        if (b.getAttribute('onclick') && b.getAttribute('onclick').includes(presetKey)) {
            b.className = 'ws-btn ws-btn-primary';
        }
    });

    closeDateRangeModal();
    updateDashboardAnalytics();
    showWsToast(' Applied Date Filter: ' + label);
}

function applyCustomDateRange() {
    var s = document.getElementById('customStartDate').value;
    var e = document.getElementById('customEndDate').value;
    if (!s || !e) {
        showWsToast('Please select both start and end dates.', 'error');
        return;
    }
    if (new Date(s) > new Date(e)) {
        showWsToast('Start date cannot be after end date.', 'error');
        return;
    }

    var formatD = function (dStr) {
        var d = new Date(String(dStr).slice(0, 10) + 'T12:00:00');
        var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return months[d.getMonth()] + ' ' + String(d.getDate()).padStart(2, '0');
    };

    var label = formatD(s) + ' - ' + formatD(e);
    currentSelectedDateRange = 'custom';
    currentCustomStartDate = s;
    currentCustomEndDate = e;
    var labelEl = document.getElementById('selectedDateRangeLabel');
    if (labelEl) labelEl.textContent = label;

    // Reset preset active buttons
    var modalButtons = document.querySelectorAll('#datePresetButtons button');
    modalButtons.forEach(function (b) {
        b.className = 'ws-btn ws-btn-secondary';
    });

    closeDateRangeModal();
    updateDashboardAnalytics();
    showWsToast(' Applied Custom Calendar Range: ' + label);
}

function handleGlobalQuickSearch(input) {
    var val = input.value.trim().toLowerCase();
    if (!val) return;
    var match = activeOrdersList.find(function (o) {
        return (
            o.id.toLowerCase().includes(val) ||
            o.productName.toLowerCase().includes(val) ||
            o.sku.toLowerCase().includes(val)
        );
    });
    if (match) {
        viewOrderDetails(match);
    }
}

/* ── Render Reports Table & Mobile Cards ── */
var currentReportCategoryFilter = 'all';
var currentReportSearchQuery = '';

function renderReportsView(orders) {
    var sourceList = Array.isArray(orders) ? orders : activeOrdersList;
    if (window.DT_B2B && typeof window.DT_B2B.syncReportCategoryPills === 'function') {
        window.DT_B2B.syncReportCategoryPills(sourceList, currentReportCategoryFilter);
    }
    var tbody = document.getElementById('wsReportsTbody');
    var mobContainer = document.getElementById('wsMobileReportsCards');
    if (!tbody || !mobContainer) return;

    tbody.innerHTML = '';
    mobContainer.innerHTML = '';

    var filtered = sourceList.filter(function (o) {
        if (window.DT_B2B && typeof window.DT_B2B.matchReportOrderByCategoryAndQuery === 'function') {
            return window.DT_B2B.matchReportOrderByCategoryAndQuery(
                o,
                currentReportCategoryFilter,
                currentReportSearchQuery
            );
        }
        var matchCat = true;
        if (currentReportCategoryFilter !== 'all') {
            var prodLow = (o.productName || '').toLowerCase();
            matchCat = prodLow.includes(String(currentReportCategoryFilter).toLowerCase());
        }
        var matchSearch = true;
        if (currentReportSearchQuery) {
            var q = currentReportSearchQuery.toLowerCase();
            matchSearch =
                (o.id || '').toLowerCase().includes(q) ||
                (o.productName || '').toLowerCase().includes(q) ||
                (o.sku || '').toLowerCase().includes(q) ||
                (o.hsn || '').toLowerCase().includes(q) ||
                (o.payment || '').toLowerCase().includes(q);
        }
        return matchCat && matchSearch;
    });

    // Update Report KPIs
    var totalTurnover = filtered.reduce(function (acc, o) {
        return acc + Number(o.total || 0);
    }, 0);
    var totalTax = filtered.reduce(function (acc, o) {
        return acc + Number(o.tax || 0);
    }, 0);
    var totalUnits = filtered.reduce(function (acc, o) {
        return acc + Number(o.qty || 0);
    }, 0);
    var avgValue = filtered.length ? Math.round(totalTurnover / filtered.length) : 0;

    var elTurnover = document.getElementById('repKpiTurnover');
    var elTax = document.getElementById('repKpiItc');
    var elUnits = document.getElementById('repKpiUnits');
    var elAvg = document.getElementById('repKpiAvg');

    if (elTurnover) elTurnover.textContent = '₹' + totalTurnover.toLocaleString('en-IN');
    if (elTax) elTax.textContent = '₹' + totalTax.toLocaleString('en-IN');
    if (elUnits) elUnits.textContent = totalUnits + ' Pcs';
    if (elAvg) elAvg.textContent = '₹' + avgValue.toLocaleString('en-IN');

    if (filtered.length === 0) {
        tbody.innerHTML =
            '<tr><td colspan="10" style="text-align:center; padding:30px; color:#6B6358;">No matching report consignments found.</td></tr>';
        mobContainer.innerHTML =
            '<div style="text-align:center; padding:30px; color:#6B6358; font-weight:600;">No matching report consignments found.</div>';
        return;
    }

    filtered.forEach(function (o) {
        var oKeyAttr = _dtEscB2b(o.order_number || o.id || '');
        // 1. Desktop Table Row
        var tr = document.createElement('tr');
        tr.innerHTML = `
                    <td class="ws-order-id-cell" style="white-space:nowrap;">${o.id}</td>
                    <td style="font-size:0.78rem; color:#6B6358; white-space:nowrap;">${_dtEscB2b(o.date)}</td>
                    <td style="white-space:nowrap;"><span style="font-family:monospace; background:var(--ws-gold-light); color:var(--ws-gold-primary); padding:2px 6px; border-radius:4px; font-weight:700;">${_dtEscB2b(o.hsn)}</span></td>
                    <td>
                        <div class="ws-prod-mini-cell">
                            <img src="${_dtEscB2b(o.image)}" alt="${_dtEscB2b(o.productName)}" class="ws-prod-mini-img" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                            <div>
                                <strong style="font-size:0.84rem; color:var(--ws-text-main);">${_dtEscB2b(o.productName)}</strong>
                                <div style="font-size:0.72rem; color:var(--ws-text-muted);">SKU: ${_dtEscB2b(o.sku)} • ${_dtEscB2b(o.courier)}</div>
                            </div>
                        </div>
                    </td>
                    <td style="white-space:nowrap;"><strong style="font-size:0.84rem;">${_dtEscB2b(o.qty)}</strong></td>
                    <td style="white-space:nowrap;">₹${Number(o.subtotal).toLocaleString('en-IN')}</td>
                    <td style="color:#10B981; font-weight:700; white-space:nowrap;">₹${Number(o.tax).toLocaleString('en-IN')}</td>
                    <td style="white-space:nowrap;"><strong style="color:var(--ws-gold-primary); font-size:0.90rem;">₹${Number(o.total).toLocaleString('en-IN')}</strong></td>
                    <td style="font-size:0.76rem; color:var(--ws-text-muted); white-space:nowrap;">${_dtEscB2b(o.payment)}</td>
                    <td style="white-space:nowrap;">
                        <div style="display:flex; gap:6px; white-space:nowrap;">
                            <button type="button" class="ws-btn ws-btn-primary ws-btn-sm" data-order-key="${oKeyAttr}" onclick="dtOpenOrderInvoice(this)" title="Download GST Tax Invoice PDF">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block; vertical-align:middle;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg> <span>Bill</span>
                            </button>
                            <button type="button" class="ws-btn ws-btn-secondary ws-btn-sm dt-btn-pale" data-order-key="${oKeyAttr}" onclick="dtOpenOrderDetails(this)" title="View Details" style="display:inline-flex; align-items:center; justify-content:center; padding:4px 8px;">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                            </button>
                        </div>
                    </td>
                `;
        tbody.appendChild(tr);

        // 2. Mobile Responsive Report Card
        var card = document.createElement('div');
        card.className = 'ws-mob-report-card';
        card.innerHTML = `
                    <div class="ws-mob-rep-top">
                        <div>
                            <span class="ws-order-id-cell" style="font-size:0.90rem;">${o.id}</span>
                            <span style="font-size:0.72rem; color:var(--ws-text-muted); margin-left:6px; display:inline-flex; align-items:center; gap:3px;">
                                <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                                <span>${o.date}</span>
                            </span>
                        </div>
                        <span class="ws-status-badge delivered" style="font-size:0.65rem; display:inline-flex; align-items:center; gap:3px;">
                            <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
                            <span>5% GST Verified</span>
                        </span>
                    </div>

                    <div class="ws-mob-rep-body">
                        <img src="${o.image}" alt="${o.productName}" class="ws-mob-rep-img" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                        <div class="ws-mob-rep-info">
                            <h4 style="font-size:0.88rem; font-weight:700; color:var(--ws-text-main); line-height:1.25; margin-bottom:2px;">${o.productName}</h4>
                            <div style="font-size:0.74rem; color:var(--ws-text-muted);">
                                SKU: <strong>${o.sku}</strong> • HSN: <strong style="color:var(--ws-gold-primary); font-family:monospace;">${o.hsn}</strong>
                            </div>
                            <div style="font-size:0.76rem; font-weight:700; color:var(--ws-text-main); margin-top:2px;">
                                Quantity Lot: <span style="color:var(--ws-gold-primary);">${o.qty} Pcs</span>
                            </div>
                        </div>
                    </div>

                    <div class="ws-mob-rep-tax-grid">
                        <div>
                            <span style="color:var(--ws-text-muted); font-size:0.68rem; display:block;">Taxable Base:</span>
                            <strong style="color:var(--ws-text-main);">₹${Number(o.subtotal).toLocaleString('en-IN')}</strong>
                        </div>
                        <div>
                            <span style="color:var(--ws-text-muted); font-size:0.68rem; display:block;">GST ITC Accrued (5%):</span>
                            <strong style="color:#10B981;">₹${Number(o.tax).toLocaleString('en-IN')}</strong>
                        </div>
                        <div>
                            <span style="color:var(--ws-text-muted); font-size:0.68rem; display:block;">Payment Instrument:</span>
                            <span style="color:var(--ws-text-sub); font-size:0.72rem; font-weight:600;">${o.payment.split('(')[0]}</span>
                        </div>
                        <div>
                            <span style="color:var(--ws-text-muted); font-size:0.68rem; display:block;">Total Invoiced:</span>
                            <strong style="color:var(--ws-gold-primary); font-size:0.92rem;">₹${Number(o.total).toLocaleString('en-IN')}</strong>
                        </div>
                    </div>

                    <div class="ws-mob-rep-actions">
                        <button type="button" class="ws-btn ws-btn-primary ws-btn-sm" style="width:100%; justify-content:center;" data-order-key="${oKeyAttr}" onclick="dtOpenOrderInvoice(this)">
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block; vertical-align:middle;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg> <span>Download GST Bill PDF</span>
                        </button>
                        <button type="button" class="ws-btn ws-btn-secondary ws-btn-sm dt-btn-pale" style="width:100%; justify-content:center;" data-order-key="${oKeyAttr}" onclick="dtOpenOrderDetails(this)">
                            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block; vertical-align:middle;"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg> <span>View Details</span>
                        </button>
                    </div>
                `;
        mobContainer.appendChild(card);
    });
}

function filterReportsByCategory(category, btn) {
    currentReportCategoryFilter = category;
    if (btn && btn.parentElement) {
        btn.parentElement.querySelectorAll('button').forEach(function (b) {
            b.classList.remove('active');
        });
        btn.classList.add('active');
    }
    renderReportsView(activeOrdersList);
}
window.filterReportsByCategory = filterReportsByCategory;

function handleReportSearch(val) {
    currentReportSearchQuery = val.trim();
    var clearBtn = document.getElementById('reportSearchClear');
    if (clearBtn) clearBtn.style.display = val.trim() ? 'flex' : 'none';
    renderReportsView(activeOrdersList);
}
window.handleReportSearch = handleReportSearch;

function clearReportSearch() {
    var input = document.getElementById('reportSearchInput');
    if (input) {
        input.value = '';
        input.focus();
    }
    var clearBtn = document.getElementById('reportSearchClear');
    if (clearBtn) clearBtn.style.display = 'none';
    currentReportSearchQuery = '';
    renderReportsView(activeOrdersList);
}
window.clearReportSearch = clearReportSearch;

/* ── Formal Printable Reseller Procurement Audit Report ── */
function printWholesaleReport() {
    var modal = document.getElementById('wsPrintableAuditReportModal');
    if (modal) {
        var user =
            window.b2bUser ||
            (function () {
                try {
                    var raw = localStorage.getItem('dtbrands_user');
                    return raw ? JSON.parse(raw) : {};
                } catch {
                    /* fallback on invalid cached user JSON */ return {};
                }
            })();
        var comp =
            user.companyName || user.company_name || user.business_name || user.name || 'Registered Reseller Account';
        var gst = user.gst_number || user.gstin || 'Unregistered / Exempt';
        var rep = user.name || 'Authorized Reseller';

        var repInfoEl = document.getElementById('auditReportBuyerInfo');
        if (repInfoEl) {
            var genDate = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
            repInfoEl.innerHTML = `
                        <strong>${_dtEscB2b(comp)}</strong> (GSTIN: <strong>${_dtEscB2b(gst)}</strong>)<br>
                        Authorized Reseller: ${rep} • Period: FY 2026-27<br>
                        Report Generated: ${genDate}
                    `;
        }

        var tbody = document.getElementById('auditReportTbody');
        if (tbody) {
            tbody.innerHTML = '';
            if (!activeOrdersList || activeOrdersList.length === 0) {
                tbody.innerHTML =
                    '<tr><td colspan="10" style="text-align:center; padding:24px; color:#888;">No resale records found for this account.</td></tr>';
                if (document.getElementById('auditTotalSub'))
                    document.getElementById('auditTotalSub').textContent = '₹0';
                if (document.getElementById('auditTotalTax'))
                    document.getElementById('auditTotalTax').textContent = '₹0';
                if (document.getElementById('auditTotalGrand'))
                    document.getElementById('auditTotalGrand').textContent = '₹0';
                if (document.getElementById('auditTotalQty'))
                    document.getElementById('auditTotalQty').textContent = '0 Pcs';
            } else {
                var totalSub = 0,
                    totalTax = 0,
                    totalGrand = 0,
                    totalQty = 0;
                activeOrdersList.forEach(function (o, idx) {
                    totalSub += Number(o.subtotal || 0);
                    totalTax += Number(o.tax || 0);
                    totalGrand += Number(o.total || 0);
                    totalQty += Number(o.qty || 0);

                    var tr = document.createElement('tr');
                    tr.innerHTML = `
                                <td>${idx + 1}</td>
                                <td><strong>${o.id}</strong></td>
                                <td>${o.date}</td>
                                <td>${o.hsn}</td>
                                <td>${o.productName}</td>
                                <td>${o.qty} Pcs</td>
                                <td>₹${Number(o.subtotal).toLocaleString('en-IN')}</td>
                                <td>₹${Number(o.tax).toLocaleString('en-IN')}</td>
                                <td><strong>₹${Number(o.total).toLocaleString('en-IN')}</strong></td>
                                <td>${o.payment}</td>
                            `;
                    tbody.appendChild(tr);
                });

                if (document.getElementById('auditTotalSub'))
                    document.getElementById('auditTotalSub').textContent = '₹' + totalSub.toLocaleString('en-IN');
                if (document.getElementById('auditTotalTax'))
                    document.getElementById('auditTotalTax').textContent = '₹' + totalTax.toLocaleString('en-IN');
                if (document.getElementById('auditTotalGrand'))
                    document.getElementById('auditTotalGrand').textContent = '₹' + totalGrand.toLocaleString('en-IN');
                if (document.getElementById('auditTotalQty'))
                    document.getElementById('auditTotalQty').textContent = totalQty + ' Pcs';
            }
        }

        showModal('wsPrintableAuditReportModal');
    } else {
        window.print();
    }
}

function openPrintableAuditReportModal() {
    printWholesaleReport();
}

function closePrintableAuditReportModal() {
    hideModal('wsPrintableAuditReportModal');
}

/* ── Export Reports to CSV ── */
function exportReportsToCsv() {
    if (!activeOrdersList || activeOrdersList.length === 0) {
        showWsToast('No consignment records available to export.');
        return;
    }
    var headers = [
        'Consignment ID',
        'Date',
        'HSN',
        'Product Name',
        'Quantity',
        'Taxable Value',
        'GST (5%)',
        'Net Total',
        'Payment Mode',
        'Courier',
        'AWB',
    ];
    var safeCsvCell = function (v) {
        var s = String(v == null ? '' : v);
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
        return '"' + s.replace(/"/g, '""') + '"';
    };
    var rows = activeOrdersList.map(function (o) {
        var itemsArr = Array.isArray(o.items) ? o.items : [];
        var pName = o.productName || (itemsArr.length ? itemsArr.map(function (it) { return it.product_name || it.name || it.title || ''; }).filter(Boolean).join(' + ') : 'Order');
        var q = o.qty != null ? o.qty : itemsArr.reduce(function (s, it) { return s + (Number(it.quantity || it.qty) || 0); }, 0);
        return [
            safeCsvCell(o.order_number || o.id || ''),
            safeCsvCell(o.date || String(o.created_at || '').slice(0, 10)),
            safeCsvCell(o.hsn || '5007'),
            safeCsvCell(pName),
            safeCsvCell(q || 1),
            safeCsvCell(o.subtotal != null ? o.subtotal : o.total_amount || 0),
            safeCsvCell(o.tax != null ? o.tax : o.gst_amount || 0),
            safeCsvCell(o.total != null ? o.total : o.total_amount || 0),
            safeCsvCell(o.payment || o.payment_method || ''),
            safeCsvCell(o.courier || o.courier_name || ''),
            safeCsvCell(o.awb || o.tracking_number || ''),
        ];
    });

    var csvText = '\uFEFF' + [headers.map(safeCsvCell).join(',')]
        .concat(rows.map(function (e) { return e.join(','); }))
        .join('\r\n');
    var blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    var blobUrl = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.setAttribute('href', blobUrl);
    link.setAttribute('download', `DT_Brands_Reseller_Report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 1000);
    showWsToast('CSV Spreadsheet downloaded successfully.');
}

/* ── Export Wallet Statement to CSV ── */
function downloadWalletStatement() {
    if (window.DT_B2B && typeof window.DT_B2B.exportRealWalletCsv === 'function') {
        return window.DT_B2B.exportRealWalletCsv('reseller');
    }
}
window.downloadWalletStatement = downloadWalletStatement;

/* ── Render Support Tickets ── */
function renderTicketsView() {
    var liveTickets = Array.isArray(window.b2bTickets) ? window.b2bTickets : activeTicketsList;
    if (window.DT_B2B && typeof window.DT_B2B.renderTickets === 'function') {
        window.DT_B2B.renderTickets(liveTickets, 'reseller');
        return;
    }
    var list = document.getElementById('wsTicketList');
    if (!list) return;
    list.innerHTML = '';

    activeTicketsList.forEach(function (t) {
        var isResolved = t.status === 'Resolved';
        var statusColor = isResolved ? '#15803D' : '#D97706';
        var statusBg = isResolved ? 'rgba(21, 128, 61, 0.08)' : 'rgba(217, 119, 6, 0.08)';
        var statusBorder = isResolved ? 'rgba(21, 128, 61, 0.25)' : 'rgba(217, 119, 6, 0.25)';

        var card = document.createElement('div');
        card.className = 'ws-ticket-card';
        card.innerHTML = `
                    <div class="ws-ticket-head">
                        <div style="display:flex; align-items:center; gap:6px;">
                            <strong class="ws-order-id-cell" style="font-size:0.86rem;">Ticket #${_dtEscB2b(t.id)}</strong>
                            <span style="font-size:0.70rem; color:var(--ws-text-muted);">• Ref: <strong>${_dtEscB2b(t.orderId)}</strong></span>
                        </div>
                        <span style="font-size:0.70rem; font-weight:800; color:${statusColor}; background:${statusBg}; border:1px solid ${statusBorder}; padding:2px 8px; border-radius:12px; display:inline-flex; align-items:center;">
                            ${isResolved ? _dtEscB2b(t.status) : '<span class="ws-pulse-dot"></span> ' + _dtEscB2b(t.status)}
                        </span>
                    </div>
                    <div style="font-size:0.82rem; font-weight:700; color:var(--ws-text-main); margin:4px 0 2px;">${_dtEscB2b(t.category)}</div>
                    <p style="font-size:0.78rem; color:var(--ws-text-sub); margin:0; line-height:1.4; background:#FAF8F4; padding:8px 10px; border-radius:6px; border:1px solid var(--ws-border);">"${_dtEscB2b(t.message)}"</p>
                    <div style="font-size:0.72rem; color:var(--ws-text-muted); margin-top:8px; display:flex; justify-content:space-between; align-items:center;">
                        <span>${_dtEscB2b(t.date)}</span>
                        <a href="https://api.whatsapp.com/send?phone=917046363528&text=Hi%2C%20following%20up%20on%20Wholesaler%20Ticket%20%23${encodeURIComponent(String(t.id || ''))}" target="_blank" rel="noopener noreferrer" style="color:#25D366; font-weight:700; text-decoration:none; display:inline-flex; align-items:center; gap:4px;">
                            <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M17.472 14.382c-.301-.15-1.78-.879-2.056-.979-.275-.1-.475-.15-.675.15-.2.3-.775.979-.95 1.179-.175.2-.35.225-.65.075-.3-.15-1.267-.467-2.414-1.49-1.049-.935-1.758-2.09-1.963-2.44-.205-.35-.022-.54.128-.69.135-.135.301-.35.451-.525.15-.175.2-.3.3-.5.1-.2.05-.375-.025-.525-.075-.15-.675-1.628-.925-2.228-.244-.585-.492-.505-.675-.515-.175-.01-.375-.01-.575-.01-.2 0-.525.075-.8.375s-1.05 1.028-1.05 2.505 1.075 2.905 1.225 3.105c.15.2 2.115 3.23 5.125 4.53 3.01 1.3 3.01.867 3.56.817.55-.05 1.78-.727 2.03-1.428.25-.7.25-1.3.175-1.428-.075-.128-.275-.203-.575-.353z"/><path d="M12 2C6.477 2 2 6.477 2 12c0 1.891.524 3.662 1.435 5.176L2 22l4.981-1.307C8.423 21.536 10.155 22 12 22c5.523 0 10-4.477 10-10S17.523 2 12 2zm0 18c-1.63 0-3.14-.492-4.407-1.336l-.316-.209-2.955.775.789-2.88-.228-.363C3.965 14.675 3.5 13.385 3.5 12c0-4.687 3.813-8.5 8.5-8.5s8.5 3.813 8.5 8.5-3.813 8.5-8.5 8.5z"/></svg>
                            <span>WhatsApp Followup</span> <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </a>
                    </div>
                `;
        list.appendChild(card);
    });
}

function handleCreateTicket(e) {
    e.preventDefault();
    var form = document.getElementById('wsTicketForm');
    var orderId = document.getElementById('ticketOrderId').value;
    var category = document.getElementById('ticketCategory').value;
    var message = document.getElementById('ticketMessage').value.trim();

    if (!message) {
        showWsToast('Please enter issue narrative.', 'error');
        return;
    }

    var submitBtn = form ? form.querySelector('button[type="submit"]') : null;
    var prevBtnHtml = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span>Submitting Ticket...</span>';
    }

    if (window.DT_B2B && typeof window.DT_B2B.submitTicket === 'function') {
        window.DT_B2B.submitTicket(
            'reseller',
            {
                order_id: orderId,
                category: category,
                message: message,
            },
            {
                onSuccess: function (res) {
                    if (submitBtn) {
                        submitBtn.disabled = false;
                        submitBtn.innerHTML = prevBtnHtml;
                    }
                    if (Array.isArray(res.tickets)) activeTicketsList = res.tickets.slice();
                    renderTicketsView();
                    if (form) form.reset();
                    if (window.DT_B2B && typeof window.DT_B2B.syncSupportOrderDropdown === 'function') {
                        window.DT_B2B.syncSupportOrderDropdown(window.b2bOrders);
                    }
                    showWsToast(res.message || 'Support ticket created!', 'success');
                },
                onError: function (errMsg) {
                    if (submitBtn) {
                        submitBtn.disabled = false;
                        submitBtn.innerHTML = prevBtnHtml;
                    }
                    showWsToast(errMsg || 'Could not create support ticket.', 'error');
                },
            }
        );
    } else if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = prevBtnHtml;
    }
}
window.handleCreateTicket = handleCreateTicket;

/* ── Order Details Modal ── */
function viewOrderDetails(o) {
    var modal = document.getElementById('wsOrderDetailsModal');
    var title = document.getElementById('modalOrderTitle');
    var body = document.getElementById('modalOrderBody');
    var footer = document.getElementById('modalOrderFooter');

    if (!modal || !body) return;

    var orderId = o.order_number || o.id || 'N/A';
    if (title) title.textContent = `Order Details #${orderId}`;

    var itemsHtml = '';
    if (o.items && Array.isArray(o.items) && o.items.length > 0) {
        itemsHtml = o.items
            .map(function (item) {
                var itImg = item.primary_image || item.image || '/assets/images/no-image.svg';
                var itName = item.product_name || item.name || 'Handloom Silk Textile';
                var itSku = item.sku || 'SKU-' + (item.product_id || '');
                var itQty = Number(item.quantity || item.qty || 1);
                var itPrice = Number(item.price || item.unit_price || 0);
                var itTotal = Number(item.total || itPrice * itQty);
                var itVariant = [item.color, item.size].filter(Boolean).join(' / ') || 'Silk Assorted';

                return `
                    <div style="display:flex; gap:12px; align-items:center; background:#FFFFFF; border:1.5px solid var(--ws-border); border-radius:10px; padding:12px; margin-bottom:10px; box-shadow:0 1px 3px rgba(0,0,0,0.02);">
                        <img src="${itImg}" alt="${itName}" style="width:64px; height:80px; border-radius:8px; object-fit:cover; border:1px solid var(--ws-border); flex-shrink:0; background:#FAF8F4;" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                        <div style="flex:1; min-width:0;">
                            <h4 style="font-size:0.92rem; font-weight:800; color:var(--ws-text-main); margin-bottom:4px; line-height:1.3; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${itName}</h4>
                            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
                                <span style="font-size:0.72rem; font-weight:600; background:#FAF8F4; padding:2px 6px; border-radius:4px; border:1px solid var(--ws-border); color:var(--ws-text-sub);">SKU: ${itSku}</span>
                                <span style="font-size:0.72rem; font-weight:600; background:#FAF8F4; padding:2px 6px; border-radius:4px; border:1px solid var(--ws-border); color:var(--ws-text-sub);">${itVariant}</span>
                            </div>
                            <div style="display:flex; justify-content:space-between; align-items:center;">
                                <div style="font-size:0.86rem; font-weight:800; color:var(--ws-gold-primary);">
                                    ${itQty} Pcs <span style="font-size:0.75rem; font-weight:600; color:var(--ws-text-muted);">(@ ₹${itPrice.toLocaleString('en-IN')})</span>
                                </div>
                                <div style="font-size:0.92rem; font-weight:800; color:var(--ws-text-main);">
                                    ₹${itTotal.toLocaleString('en-IN')}
                                </div>
                            </div>
                        </div>
                    </div>`;
            })
            .join('');
    } else {
        itemsHtml = `
                <div style="display:flex; gap:14px; align-items:center; background:#FFFFFF; border:1.5px solid var(--ws-border); border-radius:10px; padding:14px; margin-bottom:14px; box-shadow:0 1px 4px rgba(0,0,0,0.03);">
                    <img src="${o.image || '/assets/images/no-image.svg'}" alt="${o.productName}" style="width:72px; height:90px; border-radius:8px; object-fit:cover; border:1px solid var(--ws-border); flex-shrink:0; background:#FAF8F4;" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                    <div style="flex:1; min-width:0;">
                        <h4 style="font-size:0.96rem; font-weight:800; color:var(--ws-text-main); margin-bottom:4px; line-height:1.3;">${o.productName}</h4>
                        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
                            <span style="font-size:0.72rem; font-weight:600; background:#FAF8F4; padding:2px 6px; border-radius:4px; border:1px solid var(--ws-border); color:var(--ws-text-sub);">SKU: ${o.sku || 'LOT-RS'}</span>
                            <span style="font-size:0.72rem; font-weight:600; background:#FAF8F4; padding:2px 6px; border-radius:4px; border:1px solid var(--ws-border); color:var(--ws-text-sub);">HSN: ${o.hsn || '5407'}</span>
                            <span style="font-size:0.72rem; font-weight:600; background:#FAF8F4; padding:2px 6px; border-radius:4px; border:1px solid var(--ws-border); color:var(--ws-text-sub);">${o.color || 'Silk Assorted'}</span>
                        </div>
                        <div style="font-size:0.88rem; font-weight:800; color:var(--ws-gold-primary);">
                            ${o.qty || 1} Pcs Lot <span style="font-size:0.76rem; font-weight:600; color:var(--ws-text-muted);">(@ ₹${Number(o.unitPrice || o.total || 0).toLocaleString('en-IN')} / Pc)</span>
                        </div>
                    </div>
                </div>`;
    }

    var fullAddress = [
        o.shipping_address || o.address,
        o.shipping_city || o.city,
        o.shipping_state || o.state,
        o.shipping_pincode || o.pincode,
    ]
        .filter(Boolean)
        .join(', ');
    var addressBlock = fullAddress
        ? `
                <div style="background:#FFFFFF; border:1px solid var(--ws-border); border-radius:8px; padding:10px 14px; margin-bottom:14px; font-size:0.8rem;">
                    <div style="color:var(--ws-text-muted); font-size:0.70rem; text-transform:uppercase; font-weight:700; margin-bottom:3px; display:flex; align-items:center; gap:5px;">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                        Delivery Destination
                    </div>
                    <div style="font-weight:600; color:var(--ws-text-main); line-height:1.4;">${fullAddress}</div>
                </div>`
        : '';

    var orderStatus = o.status || o.fulfillment_status || 'Processing';
    var courierName = o.courier || 'DT Express Logistics';
    var awbNo = o.awb || o.tracking_number || '';
    var courierDisplay = awbNo ? `${courierName} (AWB: ${awbNo})` : courierName;
    var paymentMode =
        o.payment ||
        o.payment_method ||
        (o.payment_status ? o.payment_status.toUpperCase() + ' Online' : 'Verified Prepaid');

    body.innerHTML = `
                <!-- Consignment Status Banner -->
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:#FAF8F4; border:1.5px solid var(--ws-border); border-radius:10px; padding:12px 16px; margin-bottom:14px;">
                    <div>
                        <div style="font-size:0.72rem; text-transform:uppercase; font-weight:700; letter-spacing:0.5px; color:var(--ws-text-muted);">Consignment Placed</div>
                        <div style="font-size:0.92rem; font-weight:800; color:var(--ws-text-main); margin-top:2px;">${o.date || o.created_at || 'Recently Placed'}</div>
                    </div>
                    <div style="text-align:right;">
                        <div style="font-size:0.72rem; text-transform:uppercase; font-weight:700; letter-spacing:0.5px; color:var(--ws-text-muted); margin-bottom:3px;">Consignment Status</div>
                        <span class="ws-status-badge ${orderStatus.toLowerCase().replace(/[^a-z0-9]/g, '-')}" style="font-size:0.75rem; padding:4px 10px;">${orderStatus}</span>
                    </div>
                </div>

                <!-- Product Items List -->
                ${itemsHtml}

                <!-- Delivery Address -->
                ${addressBlock}

                <!-- Price & Tax Breakdown Card -->
                <div style="background:#FAF8F4; border:1.5px solid var(--ws-gold-border); border-radius:10px; padding:14px 16px; margin-bottom:14px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; font-size:0.84rem;">
                        <span style="color:var(--ws-text-sub); font-weight:600;">Taxable Consignment Value</span>
                        <span style="color:var(--ws-text-main); font-weight:700;">₹${Number(o.subtotal || o.total || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; font-size:0.84rem;">
                        <span style="color:var(--ws-text-sub); font-weight:600;">GST Input Tax (5% CGST + SGST)</span>
                        <span style="color:#15803D; font-weight:700;">+₹${Number(o.tax || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; font-size:0.84rem;">
                        <span style="color:var(--ws-text-sub); font-weight:600;">Reseller Margin Discount</span>
                        <span style="color:#15803D; font-weight:700;">-₹${Number(o.discount || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; padding-top:10px; margin-top:4px; border-top:1.5px dashed var(--ws-border); font-size:1.1rem;">
                        <span style="font-weight:800; color:var(--ws-text-main);">Net Amount Paid</span>
                        <span style="font-weight:900; color:var(--ws-gold-primary);">₹${Number(o.total || 0).toLocaleString('en-IN')}</span>
                    </div>
                </div>

                <!-- Logistics & Payment Strip -->
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; font-size:0.78rem; background:#FFFFFF; border:1px solid var(--ws-border); border-radius:8px; padding:10px 14px;">
                    <div>
                        <div style="color:var(--ws-text-muted); font-size:0.70rem; text-transform:uppercase; font-weight:700;">Courier Partner</div>
                        <div style="font-weight:700; color:var(--ws-text-main); margin-top:2px;">${courierDisplay}</div>
                    </div>
                    <div>
                        <div style="color:var(--ws-text-muted); font-size:0.70rem; text-transform:uppercase; font-weight:700;">Payment Mode</div>
                        <div style="font-weight:700; color:var(--ws-text-main); margin-top:2px;">${paymentMode}</div>
                    </div>
                </div>
            `;

    if (footer) {
        var oDetKeyAttr = String(o.order_number || o.id || '').replace(/"/g, '&quot;');
        footer.innerHTML = `
                    <div class="dt-ord-act-row" style="margin-top:0; margin-bottom:8px;">${window.DT_B2B && window.DT_B2B.renderOrderActionButton ? window.DT_B2B.renderOrderActionButton(o, 'reseller', false) : ''}</div>
                    <div class="ws-dual-action-grid" style="margin-top:0; padding-top:0; border-top:none;">
                        <button type="button" class="ws-btn ws-btn-primary" data-order-key="${oDetKeyAttr}" onclick="dtOpenOrderInvoice(this)">
                            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                            <span>GST Bill PDF</span>
                        </button>
                        <button type="button" class="ws-btn ws-btn-secondary dt-btn-pale" data-order-key="${oDetKeyAttr}" onclick="dtRepeatOrderById(this)">
                            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="10 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
                            <span>Re-Order Lot</span>
                        </button>
                    </div>
                `;
    }

    modal.classList.add('active');
}
window.viewOrderDetails = viewOrderDetails;

function repeatWholesaleOrder(o) {
    closeOrderDetailsModal();
    try {
        var raw = localStorage.getItem('dtbrands_cart');
        var cart = raw ? JSON.parse(raw) : [];
        var exists = cart.find(function (item) {
            return item.id === o.id || item.name === o.productName;
        });
        if (exists) {
            exists.qty = (Number(exists.qty) || 1) + 1;
        } else {
            cart.push({
                id: o.id || 'PROD-' + Date.now(),
                name: o.productName,
                price: o.unitPrice || 3199,
                wholesale_price: o.unitPrice || 3199,
                qty: Number(o.qty) || 12,
                image: o.image || '/assets/images/no-image.svg',
                color: o.color || 'Standard',
                moq: 12,
            });
        }
        localStorage.setItem('dtbrands_cart', JSON.stringify(cart));
        if (typeof window.dtSyncCartServer === 'function') window.dtSyncCartServer();
        updateWholesaleCartBadge();
        if (typeof window.openCartDrawer === 'function') {
            window.openCartDrawer();
        } else {
            showWsToast(' ' + o.productName + ' added to reseller cart!');
        }
    } catch {
        /* fallback toast when cart JSON parsing fails */
        showWsToast(' Added to cart!');
    }
}

function closeOrderDetailsModal() {
    var modal = document.getElementById('wsOrderDetailsModal');
    if (modal) modal.classList.remove('active');
}

/* ── Indian Currency Number to Words Converter ── */
function convertNumberToIndianWords(num) {
    var units = [
        '',
        'One',
        'Two',
        'Three',
        'Four',
        'Five',
        'Six',
        'Seven',
        'Eight',
        'Nine',
        'Ten',
        'Eleven',
        'Twelve',
        'Thirteen',
        'Fourteen',
        'Fifteen',
        'Sixteen',
        'Seventeen',
        'Eighteen',
        'Nineteen',
    ];
    var tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    function twoDigits(n) {
        if (n < 20) return units[n];
        return (tens[Math.floor(n / 10)] + ' ' + units[n % 10]).trim();
    }
    function threeDigits(n) {
        var h = Math.floor(n / 100);
        var r = n % 100;
        var res = [];
        if (h > 0) res.push(units[h] + ' Hundred');
        if (r > 0) res.push(twoDigits(r));
        return res.join(' and ');
    }

    var val = Math.round(Number(num || 0) * 100) / 100;
    var rupees = Math.floor(val);
    var paise = Math.round((val - rupees) * 100);

    if (rupees === 0) return 'Zero Rupees only';

    var crores = Math.floor(rupees / 10000000);
    rupees %= 10000000;
    var lakhs = Math.floor(rupees / 100000);
    rupees %= 100000;
    var thousands = Math.floor(rupees / 1000);
    rupees %= 1000;

    var parts = [];
    if (crores > 0) parts.push(twoDigits(crores) + ' Crore');
    if (lakhs > 0) parts.push(twoDigits(lakhs) + ' Lakh');
    if (thousands > 0) parts.push(twoDigits(thousands) + ' Thousand');
    if (rupees > 0) parts.push(threeDigits(rupees));

    var rStr = parts.join(' ') + ' Rupees';
    if (paise > 0) {
        rStr += ' and ' + twoDigits(paise) + ' Paisa only';
    } else {
        rStr += ' only';
    }
    return rStr;
}

/* ── Official GST Tax Invoice Modal & Print PDF ── */
window.openBillInvoiceModal = function (o) {
    if (typeof closeOrderDetailsModal === 'function') {
        closeOrderDetailsModal();
    }
    if (window.DT_B2B && typeof window.DT_B2B.openRealInvoiceModal === 'function') {
        window.DT_B2B.openRealInvoiceModal(o, 'reseller');
        return;
    }
};

function closeBillInvoiceModal() {
    hideModal('wsBillInvoiceModal');
}
window.closeBillInvoiceModal = closeBillInvoiceModal;

function downloadCurrentInvoicePdf() {
    if (window.DT_PDF && window.DT_PDF.currentOrder) {
        window.DT_PDF.downloadTaxInvoicePdf(window.DT_PDF.currentOrder, window.b2bUser);
    }
}
window.downloadCurrentInvoicePdf = downloadCurrentInvoicePdf;

function printInvoiceSheet() {
    if (window.DT_PDF && typeof window.DT_PDF.printElementClean === 'function') {
        var cur = window.DT_PDF.currentOrder || window._dtActiveInvoiceOrder || {};
        window.DT_PDF.printElementClean(
            'invoicePrintArea',
            'DT Brands Tax Invoice #' + (cur.id || cur.order_number || '')
        );
    } else {
        window.print();
    }
}
window.printInvoiceSheet = printInvoiceSheet;

function downloadAuditReportPdf() {
    if (window.DT_PDF && typeof window.DT_PDF.downloadReportPdf === 'function') {
        var lbl = document.getElementById('selectedDateRangeLabel');
        window.DT_PDF.downloadReportPdf(
            activeOrdersList,
            window.b2bUser,
            'DT BRANDS RESELLER AUDIT STATEMENT',
            lbl ? lbl.textContent : ''
        );
    }
}
window.downloadAuditReportPdf = downloadAuditReportPdf;

function printAuditReportClean() {
    if (window.DT_PDF && typeof window.DT_PDF.printElementClean === 'function') {
        window.DT_PDF.printElementClean('wsPrintableAuditSheet', 'Reseller Procurement Audit Statement');
    } else {
        window.print();
    }
}
window.printAuditReportClean = printAuditReportClean;

/* ── Trending & For You Products Slider Scrolling ── */
function slideTrendingProducts(dir) {
    var track = document.getElementById('wsTrendingSliderTrack');
    if (!track) return;
    var scrollAmount = track.offsetWidth * 0.75 * dir;
    track.scrollBy({ left: scrollAmount, behavior: 'smooth' });
}

function slideForYouProducts(dir) {
    var track = document.getElementById('wsForYouSliderTrack');
    if (!track) return;
    var scrollAmount = track.offsetWidth * 0.75 * dir;
    track.scrollBy({ left: scrollAmount, behavior: 'smooth' });
}

function slidePriceBoxes(dir) {
    var track = document.getElementById('wsPriceSliderTrack');
    if (!track) return;
    var scrollAmount = track.offsetWidth * 0.75 * dir;
    track.scrollBy({ left: scrollAmount, behavior: 'smooth' });
}

/* ── Unified Real-Time Category & Price Store Filter Engine ── */
var activePriceTier = null;
var activeCatalogCategory = 'All';
var activeCatalogSubCategory = 'all_sub';
var activeCatalogSubCategoryLabel = '';

/* ── SQL-Driven Category & Sub-Category Taxonomy (No Hardcoded Static Map) ── */

function filterByPriceTier(maxPrice, cardElem) {
    var cards = document.querySelectorAll('.ws-price-box-card');

    if (activePriceTier === maxPrice) {
        // Clicking active price box again toggles off the price filter
        activePriceTier = null;
        cards.forEach(function (c) {
            c.classList.remove('active');
        });
    } else {
        activePriceTier = maxPrice;
        cards.forEach(function (c) {
            c.classList.remove('active');
        });
        if (cardElem) {
            cardElem.classList.add('active');
        } else {
            cards.forEach(function (c) {
                if (
                    c.textContent.indexOf('₹' + Number(maxPrice).toLocaleString('en-IN')) !== -1 ||
                    (c.getAttribute('onclick') && c.getAttribute('onclick').indexOf(String(maxPrice)) !== -1)
                ) {
                    c.classList.add('active');
                }
            });
        }
    }

    applyUnifiedCatalogFilterEngine(true);
}

function selectWsCategory(catName) {
    if (catName === 'All') {
        closeWsCatalogCategoryModal();
        if (typeof window.switchWsTab === 'function') {
            window.switchWsTab('trending');
        }
        activeCatalogCategory = 'All';
        activeCatalogSubCategory = 'all_sub';
        activeCatalogSubCategoryLabel = '';
        applyUnifiedCatalogFilterEngine(true);
        return;
    }

    // Drill down into sub-categories inside the modal
    renderSubCategoriesInModal(catName);
}

function selectWsSubCategory(catName, subFilter, subLabel) {
    closeWsCatalogCategoryModal();
    if (typeof window.switchWsTab === 'function') {
        window.switchWsTab('trending');
    }
    activeCatalogCategory = catName;
    activeCatalogSubCategory = subFilter || 'all_sub';
    activeCatalogSubCategoryLabel = subFilter === 'all_sub' ? '' : subLabel;
    applyUnifiedCatalogFilterEngine(true);
}

function clearCategoryOnlyFilter() {
    activeCatalogCategory = 'All';
    activeCatalogSubCategory = 'all_sub';
    activeCatalogSubCategoryLabel = '';
    applyUnifiedCatalogFilterEngine(false);
}

function clearSubCategoryOnlyFilter() {
    activeCatalogSubCategory = 'all_sub';
    activeCatalogSubCategoryLabel = '';
    applyUnifiedCatalogFilterEngine(false);
}

function clearPriceOnlyFilter() {
    activePriceTier = null;
    document.querySelectorAll('.ws-price-box-card').forEach(function (c) {
        c.classList.remove('active');
    });
    applyUnifiedCatalogFilterEngine(false);
}

function clearAllCatalogFilters() {
    activeCatalogCategory = 'All';
    activeCatalogSubCategory = 'all_sub';
    activeCatalogSubCategoryLabel = '';
    activePriceTier = null;
    document.querySelectorAll('.ws-price-box-card').forEach(function (c) {
        c.classList.remove('active');
    });
    applyUnifiedCatalogFilterEngine(false);
}

function resetCatalogFilter() {
    clearAllCatalogFilters();
}

function renderMainCategoriesInModal() {
    if (window.DT_B2B && typeof window.DT_B2B.renderMainCategoriesModal === 'function') {
        window.DT_B2B.renderMainCategoriesModal();
    }
}
window.renderMainCategoriesInModal = renderMainCategoriesInModal;

function renderSubCategoriesInModal(catName) {
    if (window.DT_B2B && typeof window.DT_B2B.renderSubCategoriesModal === 'function') {
        window.DT_B2B.renderSubCategoriesModal(catName);
    }
}
window.renderSubCategoriesInModal = renderSubCategoriesInModal;
window.selectWsCategory = selectWsCategory;
window.selectWsSubCategory = selectWsSubCategory;

function applyUnifiedCatalogFilterEngine(showToast) {
    window.applyUnifiedCatalogFilterEngine = applyUnifiedCatalogFilterEngine;
    var btnLabel = document.getElementById('wsCatPickerBtnLabel');
    var titleElem = document.getElementById('wsCatalogMainTitle');
    var filterBar = document.getElementById('wsActiveCategoryFilterBar');
    var catPill = document.getElementById('wsFilterCategoryPill');
    var subCatPill = document.getElementById('wsFilterSubCategoryPill');
    var pricePill = document.getElementById('wsFilterPricePill');
    var activeNameElem = document.getElementById('wsActiveCatName');
    var activeSubNameElem = document.getElementById('wsActiveSubCatName');
    var activePriceElem = document.getElementById('wsActivePriceName');
    var activeCountElem = document.getElementById('wsActiveCatCount');

    var track = document.getElementById('wsForYouSliderTrack');
    if (!track) return;

    var productCards = Array.from(track.querySelectorAll('.product-card'));
    var matchCount = 0;
    var matchingCards = [];
    var nonMatchingCards = [];

    // Update UI headers
    if (btnLabel) {
        if (activeCatalogCategory === 'All') {
            btnLabel.textContent = 'All Categories ▾';
        } else if (activeCatalogSubCategory && activeCatalogSubCategory !== 'all_sub') {
            btnLabel.textContent = activeCatalogSubCategoryLabel + ' ▾';
        } else {
            btnLabel.textContent = activeCatalogCategory + ' ▾';
        }
    }
    if (titleElem) {
        if (activeCatalogCategory === 'All') {
            titleElem.textContent = 'For You';
        } else if (activeCatalogSubCategory && activeCatalogSubCategory !== 'all_sub') {
            titleElem.textContent = activeCatalogCategory + ' • ' + activeCatalogSubCategoryLabel;
        } else {
            titleElem.textContent = activeCatalogCategory + ' Catalog';
        }
    }

    // Filter products matching real SQL category, sub-category and price
    productCards.forEach(function (card) {
        var prodId = card.getAttribute('data-product-id');
        var pData = (window.allProducts || []).find(function (item) {
            return Number(item.id) === Number(prodId);
        });
        var matched =
            window.DT_B2B && typeof window.DT_B2B.matchProductWithFilters === 'function'
                ? window.DT_B2B.matchProductWithFilters(
                      pData,
                      card,
                      activeCatalogCategory,
                      activeCatalogSubCategory,
                      activePriceTier
                  )
                : true;

        if (matched) {
            card.style.display = 'flex';
            matchingCards.push(card);
            matchCount++;
        } else {
            card.style.display = 'none';
            nonMatchingCards.push(card);
        }
    });

    // Sort matching cards: new arrivals & new catalogue lots first
    matchingCards.sort(function (a, b) {
        var badgeA = a.querySelector('.card-badge') ? a.querySelector('.card-badge').textContent.toLowerCase() : '';
        var badgeB = b.querySelector('.card-badge') ? b.querySelector('.card-badge').textContent.toLowerCase() : '';
        var isNewA = badgeA.indexOf('new') !== -1 ? 1 : 0;
        var isNewB = badgeB.indexOf('new') !== -1 ? 1 : 0;
        return isNewB - isNewA;
    });

    // Append matching cards in prioritized order
    matchingCards.forEach(function (card) {
        track.appendChild(card);
    });
    nonMatchingCards.forEach(function (card) {
        track.appendChild(card);
    });

    // Update Filter Status Bar
    var hasFilter =
        activeCatalogCategory !== 'All' ||
        (activeCatalogSubCategory && activeCatalogSubCategory !== 'all_sub') ||
        activePriceTier !== null;
    if (filterBar) {
        if (hasFilter) {
            filterBar.style.display = 'flex';
            if (catPill) {
                if (activeCatalogCategory !== 'All') {
                    catPill.style.display = 'inline-flex';
                    if (activeNameElem) activeNameElem.textContent = activeCatalogCategory;
                } else {
                    catPill.style.display = 'none';
                }
            }
            if (subCatPill) {
                if (activeCatalogSubCategory && activeCatalogSubCategory !== 'all_sub') {
                    subCatPill.style.display = 'inline-flex';
                    if (activeSubNameElem) activeSubNameElem.textContent = activeCatalogSubCategoryLabel;
                } else {
                    subCatPill.style.display = 'none';
                }
            }
            if (pricePill) {
                if (activePriceTier !== null) {
                    pricePill.style.display = 'inline-flex';
                    if (activePriceElem)
                        activePriceElem.textContent = 'Under ₹' + Number(activePriceTier).toLocaleString('en-IN');
                } else {
                    pricePill.style.display = 'none';
                }
            }
            if (activeCountElem) {
                activeCountElem.textContent = '(' + matchCount + ' Lots Available)';
            }
        } else {
            filterBar.style.display = 'none';
        }
    }

    if (showToast && typeof window.showWsToast === 'function') {
        if (!hasFilter) {
            showWsToast('Showing All Available Reseller Lots', 'filter');
        } else if (activeCatalogSubCategory && activeCatalogSubCategory !== 'all_sub') {
            showWsToast(activeCatalogSubCategoryLabel + ' (' + matchCount + ' Lots Available)', 'filter');
        } else if (activeCatalogCategory !== 'All' && activePriceTier !== null) {
            showWsToast(
                activeCatalogCategory +
                    ' Under ₹' +
                    Number(activePriceTier).toLocaleString('en-IN') +
                    ' (' +
                    matchCount +
                    ' Lots)',
                'filter'
            );
        } else if (activeCatalogCategory !== 'All') {
            showWsToast(activeCatalogCategory + ' (' + matchCount + ' Lots Available)', 'filter');
        } else if (activePriceTier !== null) {
            showWsToast(
                'Under ₹' + Number(activePriceTier).toLocaleString('en-IN') + ' (' + matchCount + ' Lots Available)',
                'filter'
            );
        }
    }

    // Smooth scroll to catalog view
    var scrollTarget = document.getElementById('wsActiveCategoryFilterBar') || track;
    if (scrollTarget && hasFilter) {
        scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}

function openWsCatalogCategoryModal() {
    if (window.DT_B2B && typeof window.DT_B2B.openCategoryModal === 'function') {
        window.DT_B2B.openCategoryModal(activeCatalogCategory);
        return;
    }
    var modal = document.getElementById('wsCatalogCategoryModal');
    if (modal) showModal('wsCatalogCategoryModal');
}
window.openWsCatalogCategoryModal = openWsCatalogCategoryModal;

function closeWsCatalogCategoryModal() {
    hideModal('wsCatalogCategoryModal');
}

/* ── Smart 1-Line Auto Slider Engine (For Sliders Only) ── */
function initSmartCatalogAutoSliders() {
    var sliderIds = ['wsTrendingSliderTrack', 'wsPriceSliderTrack'];
    sliderIds.forEach(function (id) {
        var track = document.getElementById(id);
        if (!track) return;
        var isPaused = false;
        track.addEventListener('mouseenter', function () {
            isPaused = true;
        });
        track.addEventListener('mouseleave', function () {
            isPaused = false;
        });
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
                }, 3000);
            },
            { passive: true }
        );

        setInterval(function () {
            if (document.hidden || isPaused || !track.offsetParent) return;
            var maxScroll = track.scrollWidth - track.clientWidth;
            if (track.scrollLeft >= maxScroll - 8) {
                track.scrollTo({ left: 0, behavior: 'smooth' });
            } else {
                var card = track.querySelector('.product-card, .ws-price-box-card');
                var step = card ? card.offsetWidth + 12 : 200;
                track.scrollBy({ left: step, behavior: 'smooth' });
            }
        }, 4000);
    });
}
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSmartCatalogAutoSliders);
} else {
    initSmartCatalogAutoSliders();
}

/* ── Direct Add Reseller Lot to Cart with Smart Button Feedback ── */
function directAddWholesaleToCart(prodOrId, btn) {
    try {
        var prod =
            typeof prodOrId === 'object' && prodOrId !== null
                ? prodOrId
                : (window.allProducts || []).find(function (p) {
                      return Number(p.id) === Number(prodOrId);
                  }) || null;
        // The fallback here used to invent a product at Rs 2,199 with an MOQ of 12,
        // so an id that is no longer in the catalogue still produced a priced line.
        if (!prod || !prod.id) {
            if (typeof window.showWsToast === 'function') {
                window.showWsToast('That product is not in the catalogue any more. Please refresh the page.');
            }
            return;
        }
        if (String(prod.selling_type || '').toLowerCase() === 'full_set' || prod.is_purchasable === false) {
            if (typeof window.showWsToast === 'function') {
                window.showWsToast(
                    'Full Set catalog lots are exclusively available to verified Retailers and Wholesalers.'
                );
            }
            return;
        }
        if (typeof window.dtSmartAdd === 'function') {
            window.dtSmartAdd(prod, btn);
        } else {
            var addQty = Math.max(1, Number((prod.moq_lots && prod.moq_lots.single) || prod.moq_single || 1));
            var actVars = Array.isArray(prod.variants)
                ? prod.variants.filter(function (v) { return v && String(v.status || 'active').toLowerCase() === 'active'; })
                : [];
            var cLen = (Array.isArray(prod.colors) ? prod.colors : prod.color ? [prod.color] : []).filter(Boolean).length;
            var sLen = (Array.isArray(prod.sizes || prod.size) ? (prod.sizes || prod.size) : prod.size ? [prod.size] : []).filter(Boolean).length;
            if (actVars.length > 1 || cLen > 1 || sLen > 1) {
                var qvFn = window.openQuickViewModal || window.openQuickView || window.openQV;
                if (typeof qvFn === 'function') { qvFn(prod.id); return; }
                window.location.href = '/product.php?id=' + encodeURIComponent(prod.id);
                return;
            }
            if (typeof window.dtAddToCart === 'function') {
                window.dtAddToCart(prod, { qty: addQty, lot_type: 'single', openDrawer: true });
            } else {
                var raw = localStorage.getItem('dtbrands_cart');
                var cart = raw ? JSON.parse(raw) : [];
                var exists = cart.find(function (item) { return Number(item.id) === Number(prod.id); });
                var unitPrice = Number(prod.effective_price ?? prod.price ?? prod.reseller_price ?? prod.wholesale_price ?? 0);
                if (exists) {
                    exists.qty = (Number(exists.qty) || 0) + addQty;
                } else {
                    cart.push({
                        id: prod.id,
                        product_id: prod.id,
                        name: prod.name || prod.title,
                        price: unitPrice,
                        reseller_price: unitPrice,
                        retail_price: Number(prod.retail_price) || Number(prod.old_price) || unitPrice,
                        selling_type: 'single_piece',
                        product_type: 'single_piece',
                        qty: addQty,
                        image: prod.primary_image || prod.image || '/assets/images/no-image.svg',
                        color: prod.color || '',
                        moq: addQty,
                        mcq: addQty,
                        category: prod.category || '',
                    });
                }
                localStorage.setItem('dtbrands_cart', JSON.stringify(cart));
                if (typeof window.dtSyncCartServer === 'function') window.dtSyncCartServer();
            }
        }
        if (typeof updateWholesaleCartBadge === 'function') updateWholesaleCartBadge();

        // Button Ripple & Check Animation
        if (btn) {
            btn.classList.add('added');
            btn.innerHTML =
                '<svg style="width:14px;height:14px;stroke:#FFFFFF;fill:none;stroke-width:2.8;" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"></polyline></svg>';
            setTimeout(function () {
                btn.classList.remove('added');
                btn.innerHTML =
                    '<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>';
            }, 1400);
        }
    } catch (e) {
        console.error(e);
    }
}
function openQuickOrderModal(prodOrId) {
    var prod =
        typeof prodOrId === 'object' && prodOrId !== null
            ? prodOrId
            : (window.allProducts || []).find(function (p) {
                  return Number(p.id) === Number(prodOrId);
              }) || null;
    // The fallback here used to invent a product at Rs 2,199 with an MOQ of 12,
    // so an id that is no longer in the catalogue still produced a priced line.
    if (!prod || !prod.id) {
        if (typeof window.showWsToast === 'function') {
            window.showWsToast('That product is not in the catalogue any more. Please refresh the page.');
        }
        return;
    }
    if (String(prod.selling_type || '').toLowerCase() === 'full_set' || prod.is_purchasable === false) {
        if (typeof window.showWsToast === 'function') {
            window.showWsToast(
                'Full Set catalog lots are exclusively available to verified Retailers and Wholesalers.'
            );
        }
        return;
    }
    var userRaw = localStorage.getItem('dtbrands_user');
    var user = userRaw ? JSON.parse(userRaw) : {};
    var company = user.companyName || 'Reseller Buyer';
    var gst = user.gst_number || 'Non-GST';
    var resUnit = Number(prod.effective_price ?? prod.price ?? prod.reseller_price ?? prod.wholesale_price ?? 0);

    var text =
        `👑 *RESELLER BULK LOT INQUIRY — DT BRAND'S B2B*\n\n` +
        `*Product:* ${prod.name}${prod.sku ? ` (SKU: ${prod.sku})` : ''}\n` +
        (prod.hsn ? `*HSN Code:* ${prod.hsn}\n` : '') +
        `*Reseller B2B Price:* ${resUnit > 0 ? '₹' + resUnit + ' / Pc' : 'to be confirmed'}\n` +
        (Number(prod.moq) > 0 ? `*Minimum Order Qty (MOQ):* ${Number(prod.moq)} Pcs\n` : '') +
        (prod.tier_prices ? `*Lot Pricing:* ${prod.tier_prices}\n` : '') +
        `\n` +
        `*Buyer Business:* ${company}\n` +
        `*GSTIN:* ${gst}\n` +
        `*Representative:* ${user.name || 'Member'} (${user.phone || ''})\n\n` +
        `Please confirm lot availability, dispatch turnaround and proforma payment details.`;

    var waUrl = `https://api.whatsapp.com/send?phone=917046363528&text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
}

/* ── Reseller Wishlist Controller ── */
function toggleWholesaleWishlist(productId, btn) {
    var p = (window.allProducts || []).find(function (item) {
        return Number(item.id) === Number(productId);
    });
    if (p && typeof window.toggleWishlistProduct === 'function') {
        var added = window.toggleWishlistProduct(p);
        if (btn) {
            btn.classList.toggle('active', added);
            btn.setAttribute('aria-pressed', added ? 'true' : 'false');
        }
        if (typeof showToast === 'function') {
            showToast(added ? 'Saved ' + p.name + ' to Wishlist' : 'Removed from Wishlist');
        } else if (typeof window.showWsToast === 'function') {
            showWsToast(added ? ' Saved ' + p.name + ' to Wishlist' : 'Removed from Wishlist');
        }
        return;
    }

    var raw = localStorage.getItem('dtbrands_wishlist');
    var wish = raw ? JSON.parse(raw) : [];
    var idx = wish.findIndex(function (i) {
        return Number(i.id) === Number(productId);
    });
    if (idx > -1) {
        wish.splice(idx, 1);
        if (btn) btn.classList.remove('active');
        if (typeof window.showWsToast === 'function') showWsToast('Item removed from Procurement Wishlist');
    } else {
        wish.push({ id: productId });
        if (btn) btn.classList.add('active');
        if (typeof window.showWsToast === 'function') showWsToast('Saved to B2B Procurement Wishlist');
    }
    localStorage.setItem('dtbrands_wishlist', JSON.stringify(wish));
}

/* ── Share Reseller Lot (Triggers Smart Share or WhatsApp) ── */
function shareWholesaleProduct(prod) {
    if (typeof window.shareProductCard === 'function' && prod && prod.id) {
        shareProductCard(prod.id);
        return;
    }
    var resShareUnit = Number(prod.effective_price ?? prod.price ?? prod.reseller_price ?? prod.wholesale_price ?? 0);
    var resShareMrp = Number(prod.old_price || prod.mrp || prod.retail_price || 0);
    var text =
        `*DT BRAND'S B2B RESELLER LOT*\n\n` +
        `*Product:* ${prod.name}${prod.sku ? ` (SKU: ${prod.sku})` : ''}\n` +
        `*Reseller B2B Price:* ${resShareUnit > 0 ? '₹' + resShareUnit + ' / Pc' : 'to be confirmed'}${resShareMrp > resShareUnit ? ` (Catalogue MRP: ₹${resShareMrp})` : ''}\n` +
        (Number(prod.moq) > 0 ? `*MOQ:* ${Number(prod.moq)} Pcs Pack\n` : '') +
        (prod.fabric ? `*Fabric:* ${prod.fabric}\n` : '') +
        (prod.tier_prices ? `*Lot Rates:* ${prod.tier_prices}\n` : '') +
        `\n` +
        `Explore live reseller portal: ${window.location.origin}/reseller.php`;
    var waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
}

/* ── Global Product Card Share Function (Matches shop.php Smart Share) ── */
function shareProductCard(productId) {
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
                'Check out ' +
                    p.name +
                    " on DT Brand's Reseller Hub: " +
                    window.location.origin +
                    '/product.php?id=' +
                    p.id
            );
        window.open(waUrl, '_blank', 'noopener,noreferrer');
    }
}

/* ── Monthly Sales Chart Data & Interactive Tooltips (Dynamic from Live Orders) ── */
function getMonthlySalesData(orders) {
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var monthTotals = {},
        monthQtys = {};
    months.forEach(function (m) {
        monthTotals[m] = 0;
        monthQtys[m] = 0;
    });
    if (Array.isArray(orders)) {
        orders.forEach(function (o) {
            var d = o.created_at || o.date;
            if (d) {
                var dateObj = new Date(d);
                if (!isNaN(dateObj.getTime())) {
                    var mName = months[dateObj.getMonth()];
                    var amt = Number(o.total || o.total_amount || 0);
                    var qty = 0;
                    if (Array.isArray(o.items)) {
                        o.items.forEach(function (it) {
                            qty += Number(it.qty || it.quantity || 1);
                        });
                    } else {
                        qty = Number(o.items_count || o.total_items || 1);
                    }
                    monthTotals[mName] += amt;
                    monthQtys[mName] += qty;
                }
            }
        });
    }
    return months.map(function (m) {
        var val = monthTotals[m];
        var qty = monthQtys[m];
        return {
            m: m,
            raw_val: val,
            raw_qty: qty,
            val: '₹' + Math.round(val).toLocaleString('en-IN'),
            qty: qty + ' Pcs',
            growth: val > 0 ? '+100%' : '0%',
        };
    });
}

window.showChartNodeTooltip = function (idx) {
    var data = getMonthlySalesData(activeOrdersList);
    var item = data[idx];
    if (!item) return;
    var el = document.getElementById('chartTooltipText');
    if (el) el.textContent = `${item.m}: ${item.val} • ${item.qty}`;
    document.querySelectorAll('.ws-chart-node').forEach(function (node, i) {
        node.classList.toggle('active', i === idx);
    });
    document.querySelectorAll('.ws-chart-x-axis span').forEach(function (span, i) {
        span.classList.toggle('active', i === idx);
    });
};

var currentSalesChartStyle = 'zigzag';

window.renderRealSalesChart = function (styleType) {
    if (styleType) currentSalesChartStyle = styleType;
    var line = document.getElementById('svgLinePath');
    var area = document.getElementById('svgAreaPath');
    var nodes = document.querySelectorAll('.ws-chart-node');
    if (!line || !area) return;

    var data = getMonthlySalesData(activeOrdersList);
    var xCoords = [40, 86, 132, 178, 224, 270, 316, 362, 408, 454, 500, 546];
    var rawValues = data.map(function (d) {
        return typeof d.raw_val === 'number' ? d.raw_val : parseFloat(String(d.val || '').replace(/[^0-9.]/g, '')) || 0;
    });

    var formatYTick = function (v) {
        if (v <= 0) return '₹0';
        if (v >= 100000) return '₹' + (Math.round((v / 100000) * 10) / 10) + 'L';
        if (v >= 1000) return '₹' + Math.round(v / 1000) + 'k';
        return '₹' + Math.round(v);
    };
    var computeNiceScaleMax = function (peak) {
        if (peak <= 0) return 40000;
        var rawStep = (peak * 1.25) / 4;
        var mag = Math.pow(10, Math.floor(Math.log(Math.max(1, rawStep)) / Math.LN10));
        var norm = rawStep / mag;
        var niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
        return Math.max(4000, Math.ceil(niceNorm * mag) * 4);
    };

    var maxVal = Math.max.apply(null, rawValues);
    var scaleMax = computeNiceScaleMax(maxVal);
    var ySpans = document.querySelectorAll('.ws-chart-y-axis span');
    if (ySpans && ySpans.length >= 5) {
        for (var ys = 0; ys < 5; ys++) {
            ySpans[ys].textContent = formatYTick((scaleMax * (4 - ys)) / 4);
        }
    }

    // Update mini KPI summary strip (Cycle Total, Peak Month, Active Avg)
    var chartWrap = document.getElementById('salesChartMainWrapper');
    if (chartWrap && chartWrap.parentNode) {
        var kpiStrip = chartWrap.parentNode.querySelector('.ws-sales-kpi-strip');
        if (!kpiStrip) {
            kpiStrip = document.createElement('div');
            kpiStrip.className = 'ws-sales-kpi-strip';
            chartWrap.parentNode.insertBefore(kpiStrip, chartWrap);
        }
        var cycleTotal = rawValues.reduce(function (s, v) { return s + v; }, 0);
        var activeMonths = rawValues.filter(function (v) { return v > 0; }).length;
        var peakIdx = 0;
        for (var pi = 1; pi < rawValues.length; pi++) {
            if (rawValues[pi] >= rawValues[peakIdx]) peakIdx = pi;
        }
        var avgActive = activeMonths > 0 ? Math.round(cycleTotal / activeMonths) : 0;
        var peakLabel = maxVal > 0 ? data[peakIdx].m + ' • ₹' + Math.round(maxVal).toLocaleString('en-IN') : '—';
        kpiStrip.innerHTML =
            '<div class="ws-sales-kpi-chip"><span class="ws-sales-kpi-lbl">Cycle Total</span><span class="ws-sales-kpi-val gold">₹' + Math.round(cycleTotal).toLocaleString('en-IN') + '</span></div>' +
            '<div class="ws-sales-kpi-chip"><span class="ws-sales-kpi-lbl">Peak Month</span><span class="ws-sales-kpi-val">' + peakLabel + '</span></div>' +
            '<div class="ws-sales-kpi-chip"><span class="ws-sales-kpi-lbl">Active Avg</span><span class="ws-sales-kpi-val">₹' + avgActive.toLocaleString('en-IN') + '</span></div>';
    }

    // Auto-select real peak/active month & replace stale "No consignments" pill
    var activeIdx = new Date().getMonth();
    if (maxVal > 0) {
        activeIdx = 0;
        for (var ai = 1; ai < rawValues.length; ai++) {
            if (rawValues[ai] >= rawValues[activeIdx]) activeIdx = ai;
        }
    }
    var tooltipEl = document.getElementById('chartTooltipText');
    if (tooltipEl) {
        if (maxVal > 0 && data[activeIdx]) {
            tooltipEl.textContent = data[activeIdx].m + ' (Peak): ' + data[activeIdx].val + ' • ' + data[activeIdx].qty;
        } else {
            tooltipEl.textContent = 'No consignments placed in this cycle';
        }
    }
    document.querySelectorAll('.ws-chart-node').forEach(function (node, ni) {
        node.classList.toggle('active', ni === activeIdx);
    });
    document.querySelectorAll('.ws-chart-x-axis span').forEach(function (span, si) {
        span.classList.toggle('active', si === activeIdx);
    });

    var yBase = 158;
    var yTop = 20;
    var chartHeight = yBase - yTop; // 138px range

    var points = [];
    if (maxVal <= 0) {
        for (var i = 0; i < 12; i++) {
            points.push({ x: xCoords[i], y: yBase });
            if (nodes[i]) {
                nodes[i].setAttribute('cx', xCoords[i]);
                nodes[i].setAttribute('cy', yBase);
            }
        }
        var flatLine = 'M ' + xCoords[0] + ',' + yBase + ' L ' + xCoords[11] + ',' + yBase;
        var flatArea = flatLine + ' L ' + xCoords[11] + ',' + yBase + ' L ' + xCoords[0] + ',' + yBase + ' Z';
        line.setAttribute('d', flatLine);
        area.setAttribute('d', flatArea);
        return;
    }

    for (var j = 0; j < 12; j++) {
        var val = rawValues[j];
        var y = Math.round(yBase - (val / scaleMax) * chartHeight);
        points.push({ x: xCoords[j], y: y });
        if (nodes[j]) {
            nodes[j].setAttribute('cx', xCoords[j]);
            nodes[j].setAttribute('cy', y);
        }
    }

    if (currentSalesChartStyle === 'smooth') {
        var dLine = 'M ' + points[0].x + ',' + points[0].y;
        for (var k = 0; k < points.length - 1; k++) {
            var cpX = Math.round((points[k].x + points[k + 1].x) / 2);
            dLine +=
                ' C ' +
                cpX +
                ',' +
                points[k].y +
                ' ' +
                cpX +
                ',' +
                points[k + 1].y +
                ' ' +
                points[k + 1].x +
                ',' +
                points[k + 1].y;
        }
        var dArea =
            dLine + ' L ' + points[points.length - 1].x + ',' + yBase + ' L ' + points[0].x + ',' + yBase + ' Z';
        line.setAttribute('d', dLine);
        area.setAttribute('d', dArea);
    } else {
        var dZig =
            'M ' +
            points
                .map(function (p) {
                    return p.x + ',' + p.y;
                })
                .join(' L ');
        var dZigArea =
            dZig + ' L ' + points[points.length - 1].x + ',' + yBase + ' L ' + points[0].x + ',' + yBase + ' Z';
        line.setAttribute('d', dZig);
        area.setAttribute('d', dZigArea);
    }
};

window.switchSalesChartStyle = function (type, btn) {
    document.querySelectorAll('.ws-chart-type-btn').forEach(function (b) {
        b.classList.remove('active');
    });
    if (btn) btn.classList.add('active');
    window.renderRealSalesChart(type);
};

/* ── Reseller Logout ── */
function handleWholesalerLogout() {
    var doLogout = function () {
        try {
            localStorage.removeItem('dtbrands_user');
        } catch {
            /* ignore localStorage unavailability */
        }
        window.location.href = '/logout.php?redirect=' + encodeURIComponent('/account.php?tab=login&logged_out=1');
    };
    if (typeof window.dtShowConfirmModal === 'function') {
        window.dtShowConfirmModal('Are you sure you want to log out of the Reseller Portal?', doLogout, {
            title: 'Confirm Logout',
            okText: 'Log Out',
        });
    } else {
        doLogout();
    }
}
window.handleWholesalerLogout = handleWholesalerLogout;

/* ── Initialize Application ── */
function initResellerApp() {
    if (!checkResellerSecurity()) return;

    var products = (function () {
        try {
            var el = document.getElementById('ws-catalog-data');
            return el ? JSON.parse(el.textContent || el.innerHTML || '[]') : [];
        } catch {
            /* fallback to empty catalog on invalid JSON */ return [];
        }
    })();
    window.allProducts = Array.isArray(products) ? products : [];

    activeOrdersList = Array.isArray(window.b2bOrders) ? window.b2bOrders.slice() : [];
    activeTicketsList = Array.isArray(window.b2bTickets) ? window.b2bTickets.slice() : [];

    loadSavedResellerData();
    if (window.DT_B2B && typeof window.DT_B2B.hydrateDashboard === 'function') {
        if (typeof window.DT_B2B.syncCatalogDomIfStale === 'function') {
            window.DT_B2B.syncCatalogDomIfStale();
        }
        if (typeof window.DT_B2B.setPortalSync === 'function') {
            window.DT_B2B.setPortalSync(function () {
                activeOrdersList = Array.isArray(window.b2bOrders) ? window.b2bOrders.slice() : [];
                activeTicketsList = Array.isArray(window.b2bTickets) ? window.b2bTickets.slice() : [];
                loadSavedResellerData();
                if (typeof updateCrmCounts === 'function') updateCrmCounts();
                if (typeof renderCrmCustomers === 'function') renderCrmCustomers();
                if (typeof renderDashboardCrmWidgets === 'function') renderDashboardCrmWidgets();
                if (typeof renderProfitLedger === 'function') renderProfitLedger();
                if (typeof renderFollowupsTable === 'function') renderFollowupsTable();
                if (typeof populateRecommendationSelect === 'function') populateRecommendationSelect();
                updateDashboardAnalytics();
                filterOrdersTable();
                renderReportsView(activeOrdersList);
                renderTrackingTab(activeOrdersList);
                renderTicketsView();
                window.renderRealSalesChart('zigzag');
                var rGauge =
                    window.b2bKpis && typeof window.b2bKpis.gauge_percent === 'number'
                        ? window.b2bKpis.gauge_percent
                        : 0;
                animateTargetGauge(rGauge);
            });
        }
        window.DT_B2B.hydrateDashboard('reseller', activeOrdersList, window.resellerCrmContacts);
    }
    if (typeof updateCrmCounts === 'function') updateCrmCounts();
    if (typeof renderCrmCustomers === 'function') renderCrmCustomers();
    updateDashboardAnalytics();
    renderOrdersView(activeOrdersList);
    renderReportsView(activeOrdersList);
    renderTrackingTab(activeOrdersList);
    renderTicketsView();
    window.renderRealSalesChart('zigzag');

    var realGaugeVal =
        window.b2bKpis && typeof window.b2bKpis.gauge_percent === 'number' ? window.b2bKpis.gauge_percent : 0;
    animateTargetGauge(realGaugeVal);
    updateWholesaleCartBadge();
    if (window.DT_B2B && typeof window.DT_B2B.startLiveSync === 'function') {
        window.DT_B2B.startLiveSync('reseller');
    }
}

/* ── Live Shipment Tracking Controller ── */
var activeTrackOrderId = Array.isArray(activeOrdersList) && activeOrdersList.length > 0 ? activeOrdersList[0].id : null;
var currentTrackFilter = 'all';

function renderTrackingTab(orders, selectedId) {
    if (selectedId) activeTrackOrderId = selectedId;
    var list = Array.isArray(orders) ? orders : activeOrdersList;
    if (window.DT_B2B && typeof window.DT_B2B.renderTrackingView === 'function') {
        activeTrackOrderId = window.DT_B2B.renderTrackingView(list, {
            selectedId: activeTrackOrderId,
            filter: currentTrackFilter,
        });
    }
}

function selectTrackingOrder(orderId) {
    activeTrackOrderId = orderId;
    renderTrackingTab(activeOrdersList, orderId);
    var hero = document.getElementById('wsActiveTrackHero');
    if (hero) {
        hero.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    showWsToast('Loaded tracking timeline for ' + orderId, 'order');
}
window.selectTrackingOrder = selectTrackingOrder;

function filterTrackingOrders(status, btn) {
    currentTrackFilter = status;
    if (btn && btn.parentElement) {
        btn.parentElement.querySelectorAll('button').forEach(function (b) {
            b.classList.remove('active');
        });
        btn.classList.add('active');
    }
    renderTrackingTab(activeOrdersList, activeTrackOrderId);
}
window.filterTrackingOrders = filterTrackingOrders;

function copyAwbNumber(awb) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
            .writeText(awb)
            .then(function () {
                showWsToast(' AWB ' + awb + ' copied to clipboard!');
            })
            .catch(function () {
                showWsToast('AWB: ' + awb);
            });
    } else {
        showWsToast('AWB: ' + awb);
    }
}
window.copyAwbNumber = copyAwbNumber;

/* ── Reseller VIP Tier Controller ── */
function getWholesaleTier(orderCount) {
    var count = Number(orderCount) || 0;
    if (count >= 1000) {
        return {
            tierNum: 5,
            title: 'Tier 5: Platinum',
            shortTitle: 'Platinum (Tier 5)',
            badgeText: 'Platinum VIP',
            pillText: '1000+ Orders',
            discount: '15% Margin Rebate',
            minOrders: 1000,
            maxOrders: Infinity,
            nextGoal: 'Top VIP Tier Reached',
        };
    } else if (count >= 301) {
        return {
            tierNum: 4,
            title: 'Tier 4: Gold',
            shortTitle: 'Gold (Tier 4)',
            badgeText: 'Gold VIP',
            pillText: '300–500 Orders',
            discount: '10% Margin Rebate',
            minOrders: 301,
            maxOrders: 500,
            nextGoal: 1000 - count + ' orders to Tier 5 Platinum',
        };
    } else if (count >= 201) {
        return {
            tierNum: 3,
            title: 'Tier 3: Gold',
            shortTitle: 'Gold (Tier 3)',
            badgeText: 'Gold VIP',
            pillText: '200–300 Orders',
            discount: '7.5% Margin Rebate',
            minOrders: 201,
            maxOrders: 300,
            nextGoal: 301 - count + ' orders to Tier 4 Gold',
        };
    } else if (count >= 51) {
        return {
            tierNum: 2,
            title: 'Tier 2: Silver',
            shortTitle: 'Silver (Tier 2)',
            badgeText: 'Silver VIP',
            pillText: '50–200 Orders',
            discount: '5% Margin Rebate',
            minOrders: 51,
            maxOrders: 200,
            nextGoal: 201 - count + ' orders to Tier 3 Gold',
        };
    } else {
        return {
            tierNum: 1,
            title: 'Tier 1: Non VIP',
            shortTitle: 'Non VIP (Tier 1)',
            badgeText: 'Standard Member',
            pillText: '1–50 Orders',
            discount: 'Standard Reseller',
            minOrders: 1,
            maxOrders: 50,
            nextGoal: 51 - count + ' orders to Tier 2 Silver',
        };
    }
}

/* ── Edit Billing Address Modal Controller ── */
function openEditMainAddressModal(addrId) {
    var modal = document.getElementById('wsEditMainAddressModal');
    if (!modal) return;
    var hiddenIdEl = document.getElementById('wsMainEditAddressId');
    if (hiddenIdEl) {
        hiddenIdEl.value = addrId && parseInt(addrId, 10) > 0 ? parseInt(addrId, 10) : '';
    }
    try {
        var userRaw = localStorage.getItem('dtbrands_user');
        var user = userRaw ? JSON.parse(userRaw) : {};
        var b2b = window.b2bUser || {};
        var merged = Object.assign({}, b2b, user);
        var el = function (id) {
            return document.getElementById(id);
        };

        var comp = merged.companyName || merged.company_name || merged.business_name || merged.name || '';
        var gstin = merged.gstin || merged.gst_number || '';
        var addr = merged.address || merged.address_line1 || '';
        var city = merged.city || 'Surat';
        var state = merged.state || 'Gujarat';
        var pin = merged.pincode || '395002';
        var phone = merged.rawPhone || (merged.phone ? String(merged.phone).replace(/\D/g, '').slice(-10) : '');

        var domComp = document.getElementById('addrPreviewBillingComp');
        if (!comp && domComp) comp = domComp.textContent.trim();

        if (el('wsMainEditCompName')) el('wsMainEditCompName').value = comp;
        if (el('wsMainEditGstNumber')) el('wsMainEditGstNumber').value = gstin;
        if (el('wsMainEditAddress')) el('wsMainEditAddress').value = addr;
        if (el('wsMainEditCity')) el('wsMainEditCity').value = city;
        if (el('wsMainEditState')) el('wsMainEditState').value = state;
        if (el('wsMainEditPincode')) el('wsMainEditPincode').value = pin;
        if (el('wsMainEditContactPhone')) el('wsMainEditContactPhone').value = phone;
    } catch {
        /* ignore prefill errors on optional modal inputs */
    }
    showModal('wsEditMainAddressModal');
}

function closeEditMainAddressModal() {
    hideModal('wsEditMainAddressModal');
}

window.openEditMainAddressModal = openEditMainAddressModal;
window.closeEditMainAddressModal = closeEditMainAddressModal;

window.handleSaveMainAddressForm = function (e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    var el = function (id) {
        return document.getElementById(id);
    };
    var addrId = el('wsMainEditAddressId') ? parseInt(el('wsMainEditAddressId').value, 10) : 0;
    var comp = el('wsMainEditCompName') ? el('wsMainEditCompName').value.trim() : '';
    var gstin = el('wsMainEditGstNumber') ? el('wsMainEditGstNumber').value.trim().toUpperCase() : '';
    var addr = el('wsMainEditAddress') ? el('wsMainEditAddress').value.trim() : '';
    var city = el('wsMainEditCity') ? el('wsMainEditCity').value.trim() : '';
    var state = el('wsMainEditState') ? el('wsMainEditState').value : 'Gujarat';
    var pin = el('wsMainEditPincode') ? el('wsMainEditPincode').value.trim() : '';
    var phone = el('wsMainEditContactPhone') ? el('wsMainEditContactPhone').value.trim() : '';

    if (!addr || !city || !pin) {
        (window.showWsToast || showWsToast)('Please enter your complete address, city, and 6-digit PIN code.', 'error');
        return false;
    }

    var btn =
        document.getElementById('wsBtnSaveMainAddress') ||
        (e && e.target && e.target.querySelector ? e.target.querySelector('button[type="submit"]') : null);
    var oldHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML =
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2.5" style="animation: wsSpin 1s linear infinite;"><circle cx="12" cy="12" r="10" stroke-opacity="0.25" stroke="currentColor"></circle><path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor"></path></svg> <span>Saving Billing Address...</span>';
    }

    fetch('/api/reseller.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: dtJsonHeaders(),
        body: JSON.stringify({
            action: 'save_address',
            csrf_token: dtGetCsrfToken(),
            id: addrId > 0 ? addrId : undefined,
            address_id: addrId > 0 ? addrId : undefined,
            address_type: 'billing',
            is_billing: 1,
            company_name: comp,
            phone: phone,
            address: addr,
            address_line1: addr,
            city: city,
            state: state,
            pincode: pin,
            gstin: gstin,
        }),
    })
        .then(function (r) {
            return r.json();
        })
        .then(function (res) {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML =
                    oldHtml ||
                    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#111827" stroke-width="2.2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg> <span>Save Billing Address</span>';
            }
            if (!res || !res.success) {
                (window.showWsToast || showWsToast)(
                    (res && (res.message || res.error)) || 'Could not update billing address.',
                    'error'
                );
                return;
            }

            var userRaw = localStorage.getItem('dtbrands_user');
            var user = userRaw ? JSON.parse(userRaw) : {};
            if (comp) {
                user.companyName = comp;
                user.company_name = comp;
            }
            if (gstin) {
                user.gst_number = gstin;
                user.gstin = gstin;
            }
            if (addr) {
                user.address = addr;
                user.address_line1 = addr;
            }
            if (city) user.city = city;
            if (state) user.state = state;
            if (pin) user.pincode = pin;
            if (phone) {
                user.rawPhone = phone;
                user.phone = '+91 ' + phone;
            }
            localStorage.setItem('dtbrands_user', JSON.stringify(user));

            if (window.b2bUser) {
                if (comp) {
                    window.b2bUser.companyName = comp;
                    window.b2bUser.company_name = comp;
                }
                if (gstin) {
                    window.b2bUser.gstin = gstin;
                    window.b2bUser.gst_number = gstin;
                }
                if (addr) {
                    window.b2bUser.address = addr;
                    window.b2bUser.address_line1 = addr;
                }
                if (city) window.b2bUser.city = city;
                if (state) window.b2bUser.state = state;
                if (pin) window.b2bUser.pincode = pin;
                if (phone) {
                    window.b2bUser.rawPhone = phone;
                    window.b2bUser.phone = phone;
                }
            }

            if (typeof closeEditMainAddressModal === 'function') closeEditMainAddressModal();

            var bCompEl = document.getElementById('addrPreviewBillingComp');
            var bFullEl = document.getElementById('addrPreviewBillingFull');
            var bAttnEl = document.getElementById('addrPreviewBillingAttn');
            if (bCompEl) bCompEl.textContent = comp || user.name || 'Registered Reseller';
            if (bFullEl) {
                var gstTxt = gstin ? ' (GSTIN: <strong>' + _dtEscB2b(gstin) + '</strong>)' : '';
                bFullEl.innerHTML = _dtEscB2b(addr) + '<br>' + _dtEscB2b(city) + ', ' + _dtEscB2b(state) + ' - ' + _dtEscB2b(pin) + gstTxt;
            }
            if (bAttnEl)
                bAttnEl.textContent =
                    'Attn: ' +
                    (comp || user.name || 'Authorized Reseller') +
                    ' (+91 ' +
                    (phone || user.phone || '') +
                    ')';

            (window.showWsToast || showWsToast)(
                res && res.message
                    ? res.message
                    : 'Registered GST Billing Address updated successfully in live database!',
                'success'
            );
            if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                window.DT_B2B.refreshDashboardLive('reseller');
            }
        })
        .catch(function () {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = oldHtml;
            }
            (window.showWsToast || showWsToast)('Network error updating billing address. Please try again.', 'error');
        });
};

/* ── Dynamic Warehouse & Secondary Delivery Address Controllers ── */
window.openAddAddressModal = function () {
    if (window.DT_B2B && typeof window.DT_B2B.populateIndianStatesDropdowns === 'function') {
        window.DT_B2B.populateIndianStatesDropdowns();
    }
    var title = document.getElementById('wsUserAddrModalTitle');
    if (title) title.textContent = 'Add Delivery Address';
    var idEl = document.getElementById('wsUserAddrId');
    if (idEl) idEl.value = '';
    var typeEl = document.getElementById('wsUserAddrType');
    if (typeEl) typeEl.value = 'shipping';
    var recEl = document.getElementById('wsUserAddrRecipient');
    if (recEl) recEl.value = window.b2bUser && window.b2bUser.name ? window.b2bUser.name : '';
    var phEl = document.getElementById('wsUserAddrPhone');
    if (phEl)
        phEl.value =
            window.b2bUser && window.b2bUser.phone
                ? String(window.b2bUser.phone)
                      .replace(/[^0-9]/g, '')
                      .slice(-10)
                : '';
    var l1El = document.getElementById('wsUserAddrLine1');
    if (l1El) l1El.value = '';
    var l2El = document.getElementById('wsUserAddrLine2');
    if (l2El) l2El.value = '';
    var cEl = document.getElementById('wsUserAddrCity');
    if (cEl) cEl.value = window.b2bUser && window.b2bUser.city ? window.b2bUser.city : 'Surat';
    var sEl = document.getElementById('wsUserAddrState');
    if (window.DT_B2B && typeof window.DT_B2B.selectStateOption === 'function') {
        window.DT_B2B.selectStateOption(sEl, window.b2bUser && window.b2bUser.state ? window.b2bUser.state : 'Gujarat');
    } else if (sEl) {
        sEl.value = 'Gujarat';
    }
    var pEl = document.getElementById('wsUserAddrPincode');
    if (pEl) pEl.value = window.b2bUser && window.b2bUser.pincode ? window.b2bUser.pincode : '';
    var defEl = document.getElementById('wsUserAddrIsDefault');
    if (defEl) defEl.checked = !Array.isArray(window.b2bAddresses) || window.b2bAddresses.length === 0;

    if (typeof showModal === 'function') {
        showModal('wsUserAddressModal');
    } else if (window.showModal) {
        window.showModal('wsUserAddressModal');
    }
};

window.openEditUserAddressModal = function (cardOrId) {
    var card =
        window.DT_B2B && typeof window.DT_B2B.findSavedAddressById === 'function'
            ? window.DT_B2B.findSavedAddressById(cardOrId)
            : cardOrId;
    if (!card) return;
    if (window.DT_B2B && typeof window.DT_B2B.populateIndianStatesDropdowns === 'function') {
        window.DT_B2B.populateIndianStatesDropdowns();
    }
    var title = document.getElementById('wsUserAddrModalTitle');
    if (title) title.textContent = 'Edit Delivery Address';
    var idEl = document.getElementById('wsUserAddrId');
    if (idEl) idEl.value = card.id || '';
    var typeEl = document.getElementById('wsUserAddrType');
    var resolvedType = String(
        card.address_type || card.type || (card.is_warehouse ? 'warehouse' : 'shipping')
    ).toLowerCase();
    if (typeEl) typeEl.value = resolvedType === 'warehouse' ? 'warehouse' : 'shipping';
    var recEl = document.getElementById('wsUserAddrRecipient');
    if (recEl) recEl.value = card.recipient_name || card.name || card.company_name || '';
    var phEl = document.getElementById('wsUserAddrPhone');
    if (phEl)
        phEl.value = String(card.phone || '')
            .replace(/[^0-9]/g, '')
            .slice(-10);
    var l1El = document.getElementById('wsUserAddrLine1');
    if (l1El) l1El.value = card.address_line1 || card.address || '';
    var l2El = document.getElementById('wsUserAddrLine2');
    if (l2El) l2El.value = card.address_line2 || '';
    var cEl = document.getElementById('wsUserAddrCity');
    if (cEl) cEl.value = card.city || 'Surat';
    var sEl = document.getElementById('wsUserAddrState');
    if (window.DT_B2B && typeof window.DT_B2B.selectStateOption === 'function') {
        window.DT_B2B.selectStateOption(sEl, card.state || 'Gujarat');
    } else if (sEl) {
        sEl.value = card.state || 'Gujarat';
    }
    var pEl = document.getElementById('wsUserAddrPincode');
    if (pEl) pEl.value = card.pincode || '';
    var defEl = document.getElementById('wsUserAddrIsDefault');
    if (defEl)
        defEl.checked = !!(
            Number(card.is_default_shipping || 0) === 1 ||
            Number(card.is_default || 0) === 1 ||
            card.is_default === true
        );

    if (typeof showModal === 'function') {
        showModal('wsUserAddressModal');
    } else if (window.showModal) {
        window.showModal('wsUserAddressModal');
    }
};

window.closeUserAddressModal = function () {
    if (typeof hideModal === 'function') {
        hideModal('wsUserAddressModal');
    } else if (window.hideModal) {
        window.hideModal('wsUserAddressModal');
    }
};

window.handleSaveUserAddressForm = function (e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    var id = document.getElementById('wsUserAddrId') ? document.getElementById('wsUserAddrId').value.trim() : '';
    var type = document.getElementById('wsUserAddrType') ? document.getElementById('wsUserAddrType').value : 'shipping';
    var recipient = document.getElementById('wsUserAddrRecipient')
        ? document.getElementById('wsUserAddrRecipient').value.trim()
        : '';
    var phone = document.getElementById('wsUserAddrPhone')
        ? document.getElementById('wsUserAddrPhone').value.trim()
        : '';
    var line1 = document.getElementById('wsUserAddrLine1')
        ? document.getElementById('wsUserAddrLine1').value.trim()
        : '';
    var line2 = document.getElementById('wsUserAddrLine2')
        ? document.getElementById('wsUserAddrLine2').value.trim()
        : '';
    var city = document.getElementById('wsUserAddrCity') ? document.getElementById('wsUserAddrCity').value.trim() : '';
    var state = document.getElementById('wsUserAddrState')
        ? document.getElementById('wsUserAddrState').value
        : 'Gujarat';
    var pincode = document.getElementById('wsUserAddrPincode')
        ? document.getElementById('wsUserAddrPincode').value.trim()
        : '';
    var isDef =
        document.getElementById('wsUserAddrIsDefault') && document.getElementById('wsUserAddrIsDefault').checked
            ? 1
            : 0;

    if (!recipient || !phone || !line1 || !city || !pincode) {
        (window.showWsToast || showWsToast)(
            'Please fill in recipient name, mobile number, full address, city, and 6-digit PIN code.',
            'error'
        );
        return false;
    }

    var btn =
        document.getElementById('wsBtnSaveUserAddrModal') ||
        (e && e.target && e.target.querySelector ? e.target.querySelector('button[type="submit"]') : null);
    var oldHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML =
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2.5" style="animation: wsSpin 1s linear infinite;"><circle cx="12" cy="12" r="10" stroke-opacity="0.25" stroke="currentColor"></circle><path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor"></path></svg> <span>Saving Address...</span>';
    }

    var apiEndpoint = '/api/reseller.php';

    fetch(apiEndpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: dtJsonHeaders(),
        body: JSON.stringify({
            action: 'save_address',
            csrf_token: dtGetCsrfToken(),
            id: id || '',
            is_new: id ? 0 : 1,
            address_type: type,
            recipient_name: recipient,
            company_name: recipient,
            phone: phone,
            address_line1: line1,
            address: line1,
            address_line2: line2,
            city: city,
            state: state,
            pincode: pincode,
            is_default_shipping: isDef,
        }),
    })
        .then(function (r) {
            return r.json();
        })
        .then(function (res) {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML =
                    oldHtml ||
                    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#111827" stroke-width="2.2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg> <span>Save Address</span>';
            }
            if (res && res.success) {
                if (
                    Array.isArray(res.addresses) &&
                    window.DT_B2B &&
                    typeof window.DT_B2B.applySavedAddressesState === 'function'
                ) {
                    window.DT_B2B.applySavedAddressesState(res.addresses);
                }
                window.closeUserAddressModal();
                (window.showWsToast || showWsToast)(
                    res.message || 'Address saved to database successfully!',
                    'success'
                );
                if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                    window.DT_B2B.refreshDashboardLive('reseller', { quiet: true });
                }
            } else {
                (window.showWsToast || showWsToast)(
                    (res && (res.message || res.error)) || 'Could not save address.',
                    'error'
                );
            }
        })
        .catch(function () {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = oldHtml;
            }
            (window.showWsToast || showWsToast)('Network error saving address. Please try again.', 'error');
        });

    return false;
};

window.setUserDefaultShipping = function (addrId) {
    if (!addrId) return;
    var apiEndpoint = '/api/reseller.php';

    fetch(apiEndpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: dtJsonHeaders(),
        body: JSON.stringify({
            action: 'set_default_shipping',
            csrf_token: dtGetCsrfToken(),
            address_id: addrId,
        }),
    })
        .then(function (r) {
            return r.json();
        })
        .then(function (res) {
            if (res && res.success) {
                if (
                    Array.isArray(res.addresses) &&
                    window.DT_B2B &&
                    typeof window.DT_B2B.applySavedAddressesState === 'function'
                ) {
                    window.DT_B2B.applySavedAddressesState(res.addresses);
                }
                (window.showWsToast || showWsToast)(
                    res.message || 'Default shipping destination updated successfully!',
                    'success'
                );
                if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                    window.DT_B2B.refreshDashboardLive('reseller', { quiet: true });
                }
            } else {
                (window.showWsToast || showWsToast)(
                    res && res.message ? res.message : 'Failed to update default shipping.',
                    'error'
                );
            }
        })
        .catch(function () {
            (window.showWsToast || showWsToast)('Network error updating default shipping destination.', 'error');
        });
};

window.deleteUserAddress = function (addrId) {
    if (!addrId) return;
    var performDelete = function () {
        var apiEndpoint = '/api/reseller.php';

        fetch(apiEndpoint, {
            method: 'POST',
            credentials: 'same-origin',
            headers: dtJsonHeaders(),
            body: JSON.stringify({
                action: 'delete_address',
                csrf_token: dtGetCsrfToken(),
                address_id: addrId,
            }),
        })
            .then(function (r) {
                return r.json();
            })
            .then(function (res) {
                if (res && res.success) {
                    if (
                        Array.isArray(res.addresses) &&
                        window.DT_B2B &&
                        typeof window.DT_B2B.applySavedAddressesState === 'function'
                    ) {
                        window.DT_B2B.applySavedAddressesState(res.addresses);
                    }
                    (window.showWsToast || showWsToast)(res.message || 'Address removed from Address Book.', 'success');
                    if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                        window.DT_B2B.refreshDashboardLive('reseller', { quiet: true });
                    }
                } else {
                    (window.showWsToast || showWsToast)(
                        res && res.message ? res.message : 'Could not delete address.',
                        'error'
                    );
                }
            })
            .catch(function () {
                (window.showWsToast || showWsToast)('Failed to connect to server while removing address.', 'error');
            });
    };
    if (typeof window.dtShowConfirmModal === 'function') {
        window.dtShowConfirmModal(
            'Are you sure you want to remove this address from your Address Book?',
            performDelete,
            { title: 'Remove Address', okText: 'Remove' }
        );
    } else {
        performDelete();
    }
};

function setTopupAmount(amount, btn) {
    var input = document.getElementById('wsTopupAmountInput');
    if (input) input.value = amount;
    if (btn && btn.parentElement) {
        btn.parentElement.querySelectorAll('button').forEach(function (b) {
            b.classList.remove('active');
        });
        btn.classList.add('active');
    }
}

var _resellerWalletTopupBusy = false;
function handleProcessWalletTopup() {
    if (_resellerWalletTopupBusy) return;
    var input = document.getElementById('wsTopupAmountInput');
    var amount = Number(input ? input.value : 0);
    if (!amount || amount < 1000) {
        showWsToast('Please enter a valid recharge amount (min ₹1,000).', 'error');
        return;
    }
    var channelEl = document.querySelector('input[name="topupChannel"]:checked');
    var channel = channelEl ? channelEl.value : 'rtgs';
    _resellerWalletTopupBusy = true;

    fetch('/api/reseller.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: dtJsonHeaders(),
        body: JSON.stringify({
            action: 'wallet_topup_request',
            csrf_token: dtGetCsrfToken(),
            amount: amount,
            channel: channel,
        }),
    })
        .then(function (r) {
            return r.json().catch(function () { return null; }).then(function (data) {
                if (!r.ok) return { success: false, error: (data && (data.error || data.message)) || 'Server error (' + r.status + ').' };
                return data;
            });
        })
        .then(function (res) {
            if (res && res.success) {
                closeWalletTopupModal();
                if (res.wallet) window.b2bWallet = res.wallet;
                if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                    window.DT_B2B.refreshDashboardLive('reseller');
                }
                showWsToast(
                    res.message || 'Reseller wallet recharge request ₹' + amount.toLocaleString('en-IN') + ' logged.',
                    'success'
                );
            } else {
                showWsToast((res && (res.error || res.message)) || 'Could not log recharge request.', 'error');
            }
        })
        .catch(function () {
            showWsToast('Unable to reach server for wallet recharge.', 'error');
        })
        .finally(function () {
            _resellerWalletTopupBusy = false;
        });
}

function requestCreditLimitBoost() {
    if (window.DT_B2B && typeof window.DT_B2B.submitCreditBoost === 'function') {
        window.DT_B2B.submitCreditBoost('reseller');
    }
}

function requestWalletWithdrawal() {
    var w = window.b2bWallet || {};
    var currentBal =
        w.withdrawable != null
            ? Number(w.withdrawable)
            : Math.max(0, Number(w.balance || 0) - Number(w.pending_payout || 0));
    if (!Number.isFinite(currentBal) || currentBal <= 0) {
        showWsToast('No withdrawable cash wallet balance available.', 'error');
        return;
    }
    if (window.__dtWithdrawBusy) return;
    window.__dtWithdrawBusy = true;
    fetch('/api/reseller.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: dtJsonHeaders(),
        body: JSON.stringify({
            action: 'wallet_withdraw_request',
            csrf_token: dtGetCsrfToken(),
            amount: currentBal,
        }),
    })
        .then(function (r) {
            return r.json();
        })
        .then(function (res) {
            if (res && res.success) {
                if (res.wallet) window.b2bWallet = res.wallet;
                if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                    window.DT_B2B.refreshDashboardLive('reseller');
                }
                showWsToast(res.message || 'Payout withdrawal request submitted!', 'success');
            } else {
                showWsToast(
                    (res && (res.error || res.message)) || 'Withdrawal request could not be processed.',
                    'error'
                );
            }
        })
        .catch(function () {
            showWsToast('Unable to submit payout request right now.', 'error');
        })
        .finally(function () {
            window.__dtWithdrawBusy = false;
        });
}

document.addEventListener('DOMContentLoaded', function () {
    initResellerApp();
    updateWholesaleCartBadge();
    updateWholesaleWishlistBadge();
    try {
        var qs = new URLSearchParams(window.location.search);
        var urlTab = String(qs.get('tab') || '').trim().toLowerCase();
        var allowedTabs = ['overview', 'orders', 'reports', 'tracking', 'support', 'customers', 'profit', 'followups', 'recommendations', 'details', 'gst', 'address', 'trending'];
        if (urlTab && allowedTabs.indexOf(urlTab) !== -1 && typeof window.switchWsTab === 'function') {
            window.switchWsTab(urlTab);
        }
        var qOrd = String(qs.get('order') || '').trim();
        if (qOrd && urlTab === 'orders' && typeof window.showWsToast === 'function') {
            window.showWsToast('Viewing Order #' + qOrd.replace(/^#/, ''), 'success');
        }
    } catch {}
});
window.addEventListener('storage', function (e) {
    if (e && e.key === 'dtbrands_user') {
        initResellerApp();
    }
    if (e && e.key === 'dtbrands_cart') {
        updateWholesaleCartBadge();
    }
    if (e && e.key === 'dtbrands_wishlist') {
        updateWholesaleWishlistBadge();
    }
});

/* ════════════════════════════════════════════════════════════
           RESELLER CRM, CUSTOMERS & OPERATIONS ENGINE
        ════════════════════════════════════════════════════════════ */

function dtLocalTodayStr() {
    var d = new Date();
    return (
        d.getFullYear() +
        '-' +
        String(d.getMonth() + 1).padStart(2, '0') +
        '-' +
        String(d.getDate()).padStart(2, '0')
    );
}

function dtNormalizeWaPhone(raw) {
    var digits = String(raw || '').replace(/[^0-9]/g, '');
    if (digits.length === 10) return '91' + digits;
    if (digits.length === 11 && digits.charAt(0) === '0') return '91' + digits.slice(1);
    if (digits.length === 12 && digits.indexOf('91') === 0) return digits;
    return digits.length >= 10 ? '91' + digits.slice(-10) : '';
}

function getResellerCustomers() {
    if (Array.isArray(window.resellerCrmContacts)) {
        return window.resellerCrmContacts.map(function (c) {
            if (c && typeof c === 'object') {
                c.totalOrders = Number(c.totalOrders ?? c.total_orders ?? 0) || 0;
                c.totalPurchase = Number(c.totalPurchase ?? c.total_purchase ?? c.lifetime_spend ?? 0) || 0;
                c.totalProfit = Number(c.totalProfit ?? c.total_profit ?? 0) || 0;
            }
            return c;
        });
    }
    return [];
}

function syncCrmCustomerToDb(custObj) {
    if (!custObj || !window.b2bUser || !window.b2bUser.id) return Promise.resolve(null);
    return fetch('/api/reseller.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: dtJsonHeaders(),
        body: JSON.stringify({
            action: 'save_crm_customer',
            csrf_token: dtGetCsrfToken(),
            id: custObj._dbId || (custObj.id && Number(custObj.id) < 1000000000 ? Number(custObj.id) : 0),
            name: custObj.name || '',
            mobile: custObj.mobile || custObj.whatsapp || '',
            whatsapp: custObj.whatsapp || custObj.mobile || '',
            email: custObj.email || '',
            address: custObj.address || '',
            city: custObj.city || '',
            state: custObj.state || '',
            pincode: custObj.pincode || '',
            tags: Array.isArray(custObj.tags) ? custObj.tags : ['REGULAR'],
            notes: Array.isArray(custObj.notes) ? custObj.notes : [],
            followups: Array.isArray(custObj.followups) ? custObj.followups : [],
            totalOrders: Number(custObj.totalOrders || 0) || 0,
            totalPurchase: Number(custObj.totalPurchase || 0) || 0,
            totalProfit: Number(custObj.totalProfit || 0) || 0,
            lastOrder: custObj.lastOrder ? String(custObj.lastOrder) : '',
            lastProductId: Number(custObj.lastProductId || 0) || 0,
            lastOrderNumber: custObj.lastOrderNumber ? String(custObj.lastOrderNumber) : '',
        }),
    })
        .then(function (r) {
            return r.json();
        })
        .then(function (res) {
            if (res && res.success && res.id) {
                custObj._dbId = res.id;
                custObj.id = res.id;
                if (typeof renderCrmCustomers === 'function') renderCrmCustomers();
                if (typeof updateCrmCounts === 'function') updateCrmCounts();
            } else if (res && res.success === false && typeof showWsToast === 'function') {
                showWsToast((res.error || res.message || 'Could not sync customer to database.'), 'error');
            }
            return res;
        })
        .catch(function () {
            if (typeof showWsToast === 'function') {
                showWsToast('Network issue — customer change could not sync to D1. Please retry.', 'error');
            }
            return null;
        });
}

function saveResellerCustomers(customers, changedCustomer) {
    window.resellerCrmContacts = Array.isArray(customers) ? customers : [];
    renderCrmCustomers();
    if (typeof renderDashboardCrmWidgets === 'function') renderDashboardCrmWidgets();
    else if (typeof window.renderDashboardCrmWidgets === 'function') renderDashboardCrmWidgets();
    if (typeof updateCrmCounts === 'function') updateCrmCounts();
    else if (typeof window.updateCrmCounts === 'function') updateCrmCounts();
    if (changedCustomer) {
        syncCrmCustomerToDb(changedCustomer);
    }
}

var currentCustomerFilterTag = 'all';
var currentCustomerSearchTerm = '';
var selectedCustomerIds = new Set();
var currentActiveProfileCustomer = null;

// 3. Tab Switching Extension
function switchWsTab(tabName) {
    try {
        if (!tabName) return;
        var cleanName = tabName.toLowerCase();

        // Hide all panes
        document.querySelectorAll('.ws-tab-pane').forEach(function (el) {
            el.classList.remove('active');
        });
        // Unhighlight all sidebar nav items
        document.querySelectorAll('.ws-nav-item').forEach(function (el) {
            el.classList.remove('active');
        });
        // Unhighlight all mobile dock items
        document.querySelectorAll('.ws-dock-btn').forEach(function (el) {
            el.classList.remove('active');
        });

        var targetPaneId = 'tabPane' + cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
        var targetPane = document.getElementById(targetPaneId);
        if (targetPane) {
            targetPane.classList.add('active');
        } else {
            console.warn('Pane not found for:', targetPaneId);
        }

        // Highlight active nav item
        document.querySelectorAll('.ws-nav-item').forEach(function (btn) {
            var attr = btn.getAttribute('onclick') || '';
            if (
                attr.toLowerCase().indexOf("'" + cleanName + "'") !== -1 ||
                attr.toLowerCase().indexOf('"' + cleanName + '"') !== -1
            ) {
                btn.classList.add('active');
            }
        });

        // Highlight mobile dock item
        var dockBtn = document.getElementById('dockBtn' + cleanName.charAt(0).toUpperCase() + cleanName.slice(1));
        if (dockBtn) dockBtn.classList.add('active');

        // Trigger tab-specific data rendering
        if (cleanName === 'customers') {
            if (typeof renderCrmCustomers === 'function') renderCrmCustomers();
            if (typeof updateCrmCounts === 'function') updateCrmCounts();
        } else if (cleanName === 'profit') {
            if (typeof renderProfitLedger === 'function') renderProfitLedger();
        } else if (cleanName === 'followups') {
            if (typeof renderFollowupsTable === 'function') renderFollowupsTable();
        } else if (cleanName === 'recommendations') {
            if (typeof populateRecommendationSelect === 'function') populateRecommendationSelect();
        } else if (cleanName === 'orders') {
            if (typeof renderOrdersView === 'function') renderOrdersView(activeOrdersList);
        } else if (cleanName === 'tracking') {
            renderTrackingTab(activeOrdersList);
        } else if (cleanName === 'overview') {
            if (typeof renderDashboardCrmWidgets === 'function') renderDashboardCrmWidgets();
        }

        if (
            window.DT_B2B &&
            typeof window.DT_B2B.refreshDashboardLive === 'function' &&
            (cleanName === 'tracking' ||
                cleanName === 'orders' ||
                cleanName === 'reports' ||
                cleanName === 'support' ||
                cleanName === 'overview' ||
                cleanName === 'customers' ||
                cleanName === 'profit' ||
                cleanName === 'followups' ||
                cleanName === 'recommendations' ||
                cleanName === 'details' ||
                cleanName === 'gst' ||
                cleanName === 'address')
        ) {
            window.DT_B2B.refreshDashboardLive('reseller', { quiet: true });
        }

        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (typeof toggleSidebar === 'function') toggleSidebar(false);
    } catch (e) {
        console.error('switchWsTab error:', e);
    }
}
window.switchWsTab = switchWsTab;

// 4. Render Customers Table & Mobile Cards
function renderCrmCustomers() {
    var customers = getResellerCustomers();
    var tbody = document.getElementById('crmCustomersTbody');
    var mobList = document.getElementById('crmCustomersMobileList');
    if (!tbody || !mobList) return;

    tbody.innerHTML = '';
    mobList.innerHTML = '';

    var filtered = customers.filter(function (c) {
        var matchTag =
            currentCustomerFilterTag === 'all' ||
            (c.tags || []).some(function (t) {
                return t.toUpperCase() === currentCustomerFilterTag.toUpperCase();
            });
        var matchSearch =
            !currentCustomerSearchTerm ||
            c.name.toLowerCase().indexOf(currentCustomerSearchTerm.toLowerCase()) !== -1 ||
            c.mobile.indexOf(currentCustomerSearchTerm) !== -1 ||
            c.city.toLowerCase().indexOf(currentCustomerSearchTerm.toLowerCase()) !== -1;
        return matchTag && matchSearch;
    });

    if (filtered.length === 0) {
        tbody.innerHTML =
            '<tr><td colspan="9" style="text-align:center; padding:30px; color:var(--ws-text-muted);">No customers found matching the criteria.</td></tr>';
        mobList.innerHTML =
            '<div style="text-align:center; padding:30px; color:var(--ws-text-muted);">No customers found.</div>';
        return;
    }

    filtered.forEach(function (c) {
        var isChecked = selectedCustomerIds.has(c.id);
        var tagsHtml = (c.tags || [])
            .map(function (t) {
                var cls = 'crm-tag-regular';
                if (t === 'VIP') cls = 'crm-tag-vip';
                else if (t === 'REPEAT') cls = 'crm-tag-repeat';
                else if (t === 'NEW') cls = 'crm-tag-new';
                else if (t === 'HIGH VALUE') cls = 'crm-tag-highvalue';
                else if (t === 'INACTIVE') cls = 'crm-tag-inactive';
                else if (t === 'FOLLOW-UP') cls = 'crm-tag-followup';
                return '<span class="crm-tag ' + cls + '">' + t + '</span>';
            })
            .join(' ');

        // Desktop Table Row
        var tr = document.createElement('tr');
        tr.innerHTML = `
                    <td><input type="checkbox" ${isChecked ? 'checked' : ''} onchange="toggleCustomerSelect(${c.id}, this.checked)"></td>
                    <td>
                        <div style="display:flex; align-items:center; gap:10px; cursor:pointer;" onclick="openCustomerProfileModal(${c.id})">
                            <div style="width:34px; height:34px; border-radius:50%; background:linear-gradient(135deg, #8A681F, #D4AF37); color:#FFF; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:0.80rem;">
                                ${_dtEscB2b(String(c.name || '?').charAt(0))}
                            </div>
                            <div>
                                <div style="font-weight:800; font-size:0.84rem; color:var(--ws-text-main);">${_dtEscB2b(c.name)}</div>
                                <div style="font-size:0.70rem; color:var(--ws-text-muted);">${_dtEscB2b(c.mobile)} &bull; ${_dtEscB2b(c.email || 'No email')}</div>
                            </div>
                        </div>
                    </td>
                    <td>
                        <div style="font-size:0.78rem; font-weight:700;">${_dtEscB2b([c.city, c.state].filter(Boolean).join(', ') || '—')}</div>
                        <div style="font-size:0.68rem; color:var(--ws-text-muted);">${_dtEscB2b(c.pincode || '')}</div>
                    </td>
                    <td><div style="display:flex; gap:4px; flex-wrap:wrap;">${tagsHtml}</div></td>
                    <td style="text-align:right; font-weight:800;">${Number(c.totalOrders) || 0}</td>
                    <td style="text-align:right; font-weight:800; color:var(--ws-text-main);">₹${(Number(c.totalPurchase) || 0).toLocaleString('en-IN')}</td>
                    <td style="text-align:right; font-weight:900; color:#047857;">₹${(Number(c.totalProfit) || 0).toLocaleString('en-IN')}</td>
                    <td style="text-align:center; font-size:0.76rem; font-weight:600; color:var(--ws-text-muted); white-space:nowrap; padding:12px 14px;">${_dtEscB2b(c.lastOrder || 'N/A')}</td>
                    <td style="text-align:center; padding:12px 14px; white-space:nowrap;">
                        <div class="crm-action-btn-group">
                            <button class="crm-btn-view" onclick="openCustomerProfileModal(${c.id})" title="View Customer Profile" aria-label="View Customer Profile">
                                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                            </button>
                            <button class="crm-btn-wa" onclick="sendCustomerWhatsAppMessage(${c.id})" title="Chat on WhatsApp" aria-label="WhatsApp Customer">
                                <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2z"/></svg>
                            </button>
                            <button class="crm-btn-reorder" onclick="openResellerQuickOrderDrawer(${c.id})" title="1-Tap Quick Reorder" aria-label="Quick Reorder">
                                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#FFFFFF" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                            </button>
                        </div>
                    </td>
                `;
        tbody.appendChild(tr);

        // Mobile Card View
        var card = document.createElement('div');
        card.className = 'ws-mobile-order-card';
        card.style.borderLeft = '3px solid var(--ws-gold-primary)';
        card.innerHTML = `
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
                        <div style="display:flex; align-items:center; gap:8px;" onclick="openCustomerProfileModal(${c.id})">
                            <div style="width:36px; height:36px; border-radius:50%; background:var(--ws-gold-primary); color:#FFF; display:flex; align-items:center; justify-content:center; font-weight:800;">
                                ${_dtEscB2b(String(c.name || '?').charAt(0))}
                            </div>
                            <div>
                                <div style="font-weight:800; font-size:0.86rem;">${_dtEscB2b(c.name)}</div>
                                <div style="font-size:0.72rem; color:var(--ws-text-muted);">${_dtEscB2b(c.mobile)} &bull; ${_dtEscB2b(c.city)}</div>
                            </div>
                        </div>
                        <button class="ws-btn ws-btn-sm" onclick="sendCustomerWhatsAppMessage(${c.id})" style="background:#25D366; color:#FFF; padding:5px 10px; border-radius:6px; display:inline-flex; align-items:center; gap:5px;"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" style="display:inline-block; vertical-align:middle;"><path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2z"/></svg><span>WhatsApp</span></button>
                    </div>
                    <div style="margin-bottom:8px;">${tagsHtml}</div>
                    <div style="display:grid; grid-template-columns: 1fr 1fr 1fr; background:#FAF8F4; padding:8px; border-radius:8px; text-align:center; margin-bottom:10px;">
                        <div onclick="viewCustomerOrdersInTab(${Number(c.id) || 0})" style="cursor:pointer;" title="View this customer's orders">
                            <div style="font-size:0.65rem; color:var(--ws-text-muted);">Orders &rsaquo;</div>
                            <div style="font-weight:800; font-size:0.80rem; text-decoration:underline; color:#785912;">${Number(c.totalOrders) || 0}</div>
                        </div>
                        <div>
                            <div style="font-size:0.65rem; color:var(--ws-text-muted);">Total Spend</div>
                            <div style="font-weight:800; font-size:0.80rem;">₹${(Number(c.totalPurchase) || 0).toLocaleString('en-IN')}</div>
                        </div>
                        <div>
                            <div style="font-size:0.65rem; color:var(--ws-text-muted);">Profit</div>
                            <div style="font-weight:900; font-size:0.80rem; color:#047857;">₹${(Number(c.totalProfit) || 0).toLocaleString('en-IN')}</div>
                        </div>
                    </div>
                    <div style="display:flex; gap:6px;">
                        <button class="ws-btn ws-btn-secondary ws-btn-sm" style="flex:1; display:inline-flex; align-items:center; justify-content:center; gap:4px;" onclick="openCustomerProfileModal(${c.id})">
                            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                            <span>View Profile</span>
                        </button>
                        <button class="ws-btn ws-btn-primary ws-btn-sm" style="flex:1; display:inline-flex; align-items:center; justify-content:center; gap:4px;" onclick="openResellerQuickOrderDrawer(${c.id})">
                            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                            <span>Quick Order</span>
                        </button>
                    </div>
                `;
        mobList.appendChild(card);
    });
}

// 5. Update CRM KPI summary numbers
function updateCrmCounts() {
    var customers = getResellerCustomers();
    var total = customers.length;
    var vip = customers.filter(function (c) {
        return (c.tags || []).indexOf('VIP') !== -1;
    }).length;
    var repeat = customers.filter(function (c) {
        return Number(c.totalOrders) > 1;
    }).length;
    var rate = total > 0 ? ((repeat / total) * 100).toFixed(1) + '%' : '0%';

    var elTotal = document.getElementById('crmTotalCustomersCount');
    var elVip = document.getElementById('crmVipCustomersCount');
    var elRate = document.getElementById('crmRepeatRateVal');
    var elNav = document.getElementById('navCustomersCount');
    var elDueKpi = document.getElementById('crmFollowupsDueVal');
    var elDueNav = document.getElementById('navFollowupsDueBadge');

    var todayStr = dtLocalTodayStr();
    var dueToday = 0;
    customers.forEach(function (c) {
        (c.followups || []).forEach(function (f) {
            if (f && f.status !== 'Completed' && f.date && String(f.date) <= todayStr) {
                dueToday++;
            }
        });
    });

    if (elTotal) elTotal.textContent = total;
    if (elVip) elVip.textContent = vip;
    if (elRate) elRate.textContent = rate;
    if (elNav) elNav.textContent = total;
    if (elDueKpi) elDueKpi.textContent = dueToday;
    if (elDueNav) {
        if (dueToday > 0) {
            elDueNav.textContent = dueToday;
            elDueNav.style.display = 'inline-flex';
        } else {
            elDueNav.style.display = 'none';
        }
    }
}

// 6. Customer Search & Tag Filters
function filterCustomersByTag(tag, btn) {
    currentCustomerFilterTag = tag;
    var pills = document.querySelectorAll('#customerTagFilterPills .ws-filter-pill');
    pills.forEach(function (p) {
        p.classList.remove('active');
    });
    if (btn) btn.classList.add('active');
    renderCrmCustomers();
}

function handleCustomerSearch(val) {
    currentCustomerSearchTerm = (val || '').trim();
    var clearBtn = document.getElementById('customerSearchClear');
    if (clearBtn) clearBtn.style.display = currentCustomerSearchTerm ? 'block' : 'none';
    renderCrmCustomers();
}

function clearCustomerSearch() {
    var input = document.getElementById('customerSearchInput');
    if (input) input.value = '';
    handleCustomerSearch('');
}

// 7. Customer Profile Modal Controller
function openCustomerProfileModal(custId) {
    var customers = getResellerCustomers();
    var c = customers.find(function (x) {
        return String(x.id) === String(custId);
    });
    if (!c) return;

    currentActiveProfileCustomer = c;
    var matchedOrders = getOrdersForCrmCustomer(c).filter(function (o) {
        var stL = String(o.fulfillment_status || o.status || '').toLowerCase();
        return stL.indexOf('cancel') === -1 && stL.indexOf('return') === -1 && stL.indexOf('refund') === -1;
    });
    var liveOrdCount = matchedOrders.length || Number(c.totalOrders || 0);
    var liveSpend = matchedOrders.length
        ? matchedOrders.reduce(function (s, o) { return s + Number(o.total_amount || o.total || 0); }, 0)
        : Number(c.totalPurchase || 0);
    var liveProfit = matchedOrders.length
        ? matchedOrders.reduce(function (s, o) { return s + computeResellerOrderMargin(o).profit; }, 0)
        : Number(c.totalProfit || 0);
    var hero = document.getElementById('crmProfileHero');
    var ribbon = document.getElementById('crmProfileActionRibbon');

    var tagsHtml = (c.tags || [])
        .map(function (t) {
            return '<span class="crm-tag crm-tag-vip">' + _dtEscB2b(t) + '</span>';
        })
        .join(' ');

    var aov = liveOrdCount > 0 ? Math.round(liveSpend / liveOrdCount) : 0;

    if (hero) {
        var placeTxt = [c.city, c.state].filter(Boolean).join(', ');
        hero.innerHTML = `
                    <div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1 1 200px;">
                        <div class="crm-avatar-lg">${_dtEscB2b(String(c.name || '?').charAt(0).toUpperCase())}</div>
                        <div style="min-width:0; flex:1;">
                            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                <h2 style="margin:0; font-size:1.08rem; font-weight:900; color:var(--ws-text-main);">${_dtEscB2b(c.name)}</h2>
                                ${tagsHtml}
                            </div>
                            <div style="font-size:0.74rem; color:var(--ws-text-muted); margin-top:3px; word-break:break-word;">
                                ${_dtEscB2b(c.mobile)}${placeTxt ? ' &bull; ' + _dtEscB2b(placeTxt) : ''}${c.email ? ' &bull; ' + _dtEscB2b(c.email) : ''}
                            </div>
                        </div>
                    </div>
                    <div class="crm-hero-kpi-strip">
                        <div class="crm-hero-kpi-cell">
                            <div style="font-size:0.60rem; color:var(--ws-text-muted); font-weight:800; letter-spacing:0.03em;">TOTAL SPEND</div>
                            <div style="font-size:0.98rem; font-weight:900; color:var(--ws-gold-primary);">₹${Math.round(liveSpend).toLocaleString('en-IN')}</div>
                        </div>
                        <div class="crm-hero-kpi-cell">
                            <div style="font-size:0.60rem; color:var(--ws-text-muted); font-weight:800; letter-spacing:0.03em;">PROFIT</div>
                            <div style="font-size:0.98rem; font-weight:900; color:#047857;">₹${Math.round(liveProfit).toLocaleString('en-IN')}</div>
                        </div>
                        <div class="crm-hero-kpi-cell">
                            <div style="font-size:0.60rem; color:var(--ws-text-muted); font-weight:800; letter-spacing:0.03em;">AOV (${liveOrdCount})</div>
                            <div style="font-size:0.98rem; font-weight:800; color:var(--ws-text-main);">₹${aov.toLocaleString('en-IN')}</div>
                        </div>
                    </div>
                `;
    }

    if (ribbon) {
        var telSafe = dtPhone10(c.mobile || c.whatsapp || '');
        var cidNum = Number(c.id) || 0;
        ribbon.innerHTML = `
                    <div class="crm-action-row-primary">
                        <button type="button" class="crm-btn-action wa" onclick="sendCustomerWhatsAppMessage(${cidNum})">
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                            <span>WhatsApp</span>
                        </button>
                        <a href="tel:${telSafe ? '+91' + telSafe : ''}" class="crm-btn-action">
                            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                            <span>Call</span>
                        </a>
                        <button type="button" class="crm-btn-action primary" onclick="closeCustomerProfileModal(); openResellerQuickOrderDrawer(${cidNum});">
                            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                            <span>New Order</span>
                        </button>
                    </div>
                    <div class="crm-action-row-tools">
                        <button type="button" class="crm-btn-action" onclick="closeCustomerProfileModal(); viewCustomerOrdersInTab(${cidNum});">Orders</button>
                        <button type="button" class="crm-btn-action" onclick="shareCatalogToCustomer(${cidNum})">Catalog</button>
                        <button type="button" class="crm-btn-action" onclick="exportCustomerReport(${cidNum})">Report</button>
                        <button type="button" class="crm-btn-action" onclick="openRepeatOrderModal(${cidNum})">Repeat</button>
                        <button type="button" class="crm-btn-action" onclick="openAddNoteModal(${cidNum})">+ Note</button>
                        <button type="button" class="crm-btn-action" onclick="openScheduleFollowupModal(${cidNum})">Follow-up</button>
                        <button type="button" class="crm-btn-action" onclick="openAddCustomerModal(${cidNum})">Edit</button>
                        <button type="button" class="crm-btn-action danger" onclick="deleteCrmCustomer(${cidNum})">Delete</button>
                    </div>
                `;
    }

    // Reset active sub-tab back to Order History cleanly on every open
    var firstTabBtn = document.querySelector('#crmProfileNav .crm-profile-tab');
    switchProfileTab('orders', firstTabBtn);

    // Update badge counts
    var notesBadge = document.getElementById('profNotesBadge');
    var followBadge = document.getElementById('profFollowupsBadge');
    if (notesBadge) notesBadge.textContent = (c.notes || []).length;
    if (followBadge) followBadge.textContent = (c.followups || []).length;

    // Load sub tabs
    renderProfileOrdersTab(c);
    renderProfileProductsTab(c);
    renderProfileRecommendedTab(c);
    renderProfileLedgerTab(c);
    renderProfileNotesTab(c);
    renderProfileFollowupsTab(c);
    renderProfileTimelineTab(c);

    var modal = document.getElementById('resellerCustomerProfileModal');
    if (modal) modal.classList.add('active');
}

function closeCustomerProfileModal() {
    var modal = document.getElementById('resellerCustomerProfileModal');
    if (modal) modal.classList.remove('active');
}

function switchProfileTab(tabKey, btn) {
    document.querySelectorAll('.crm-prof-tab-content').forEach(function (el) {
        el.style.display = 'none';
    });
    document.querySelectorAll('.crm-profile-tab').forEach(function (b) {
        b.classList.remove('active');
    });
    var target = document.getElementById('profTab-' + tabKey);
    if (target) target.style.display = 'block';
    if (btn) btn.classList.add('active');
}

// 8. Profile Tab Renderers
function renderProfileOrdersTab(c) {
    var container = document.getElementById('profOrdersList');
    if (!container) return;
    var orders = getOrdersForCrmCustomer(c);
    if (!orders.length) {
        container.innerHTML =
            '<div style="padding:24px; text-align:center; border:1px dashed var(--ws-border); border-radius:8px; background:#FAF8F4; color:var(--ws-text-muted); font-size:0.82rem;">' +
            'No customer dropship orders matched for <strong>' + _dtEscB2b(c.name || 'this customer') + '</strong> yet.<br>' +
            '<small style="display:block;margin-top:4px;">Orders booked to your own reseller address appear under <strong>My Self Orders</strong>, not here.</small>' +
            '</div>';
        return;
    }
    container.innerHTML = orders
        .map(function (o) {
            var ordNum = String(o.order_number || o.id || '');
            var qty = Number(o.qty || o.items_count || 1);
            var tot = Number(o.total_amount || o.total || 0);
            var oKey = _dtEscB2b(ordNum);
            return `
                    <div style="background:#FAF8F4; border:1px solid var(--ws-border); border-radius:8px; padding:12px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <div>
                            <div style="font-weight:800; font-size:0.84rem; color:var(--ws-text-main);">#${oKey} &bull; ${_dtEscB2b(o.productName || 'Order')}</div>
                            <div style="font-size:0.72rem; color:var(--ws-text-muted); margin-top:2px;">Ordered: ${_dtEscB2b(o.date || '')} &bull; Qty: ${qty} &bull; Status: <strong style="color:#047857;">${_dtEscB2b(o.status || 'Processing')}</strong></div>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <span style="font-weight:900; font-size:0.95rem; color:var(--ws-gold-primary);">₹${tot.toLocaleString('en-IN')}</span>
                            <button type="button" class="ws-btn ws-btn-secondary ws-btn-sm" data-order-key="${oKey}" onclick="dtOpenOrderInvoice(this)">Invoice</button>
                            <button type="button" class="ws-btn ws-btn-secondary ws-btn-sm" onclick="openRepeatOrderModal(${Number(c.id) || 0}, '${oKey}')" style="display:inline-flex; align-items:center; gap:4px;">
                                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>
                                <span>Reorder</span>
                            </button>
                        </div>
                    </div>
                `;
        })
        .join('');
}

function dtResolveVariantPhoto(pid, colorName, fallbackImg) {
    var colLow = String(colorName || '').trim().toLowerCase();
    var allProds = Array.isArray(window.allProducts) ? window.allProducts : [];
    var prod = allProds.find(function (p) { return Number(p.id) === Number(pid); });
    if (prod && Array.isArray(prod.variants) && prod.variants.length) {
        if (colLow && colLow !== 'standard') {
            var exact = prod.variants.find(function (v) {
                var vc = String(v.color_name || v.color || '').trim().toLowerCase();
                return vc === colLow && v.image && String(v.image).trim();
            });
            if (exact) return String(exact.image).trim();
        }
    }
    return String(fallbackImg || (prod && prod.image) || '/assets/images/no-image.svg').trim();
}

function renderProfileProductsTab(c) {
    var container = document.getElementById('profProductsList');
    if (!container) return;
    container.className = 'crm-trending-grid';
    var map = {};
    var addEntry = function (pid, title, color, size, sku, img, qty, spend, lastDate) {
        var key = (Number(pid) || title.toLowerCase()) + '::' + String(color || '').toLowerCase() + '::' + String(size || '').toLowerCase();
        var bestImg = dtResolveVariantPhoto(pid, color, img);
        if (!map[key]) {
            map[key] = {
                product_id: Number(pid || 0),
                title: title,
                color: String(color || '').trim(),
                size: String(size || '').trim(),
                sku: String(sku || '').trim(),
                image: bestImg,
                qty: 0,
                total_spend: 0,
                last_date: lastDate || '',
            };
        }
        if ((!map[key].image || map[key].image.indexOf('no-image') !== -1) && bestImg) map[key].image = bestImg;
        map[key].qty += Math.max(1, Number(qty || 1));
        map[key].total_spend += Number(spend || 0);
        if (lastDate && (!map[key].last_date || lastDate > map[key].last_date)) map[key].last_date = lastDate;
    };
    var liveOrders = getOrdersForCrmCustomer(c);
    if (liveOrders.length > 0) {
        liveOrders.forEach(function (o) {
            var dStr = String(o.created_at || o.date || '').split(' ')[0];
            (Array.isArray(o.items) ? o.items : []).forEach(function (it) {
                addEntry(
                    it.product_id,
                    String(it.product_title || it.title || it.name || 'Saree').trim(),
                    it.variant_color || it.color || '',
                    it.variant_size || it.size || '',
                    it.sku || '',
                    it.variant_image || it.image || it.primary_image || '',
                    it.quantity || it.qty || 1,
                    it.total_price || it.amount || 0,
                    dStr
                );
            });
        });
    } else if (Array.isArray(c.purchased_products)) {
        c.purchased_products.forEach(function (it) {
            addEntry(it.product_id, it.title || 'Saree', it.color || '', it.size || '', it.sku || '', it.image || '', it.qty || 1, it.total_spend || 0, it.last_date || '');
        });
    }
    var items = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.qty - a.qty; });
    if (!items.length) {
        container.innerHTML =
            '<div style="grid-column:1 / -1; padding:26px 16px; text-align:center; border:1px dashed var(--ws-border); border-radius:12px; background:#FAF8F4; color:var(--ws-text-muted); font-size:0.80rem;">' +
            'No customer-shipped sarees recorded for <strong>' + _dtEscB2b(c.name || 'this customer') + '</strong> yet.</div>';
        return;
    }
    var cidNum = Number(c.id) || 0;
    container.innerHTML = items
        .map(function (it) {
            var showColor = it.color && it.color.toLowerCase() !== 'standard';
            var showSize = it.size && it.size.toLowerCase() !== 'free size';
            return (
                '<article class="crm-trend-card">' +
                    '<div class="crm-trend-img-wrap">' +
                        '<img src="' + _dtEscB2b(it.image || '/assets/images/no-image.svg') + '" alt="' + _dtEscB2b(it.title) + '" class="crm-trend-img" loading="lazy" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';">' +
                        '<span class="crm-trend-badge-tl">' + Number(it.qty || 1) + ' ' + (Number(it.qty || 1) === 1 ? 'PC' : 'PCS') + ' BOUGHT</span>' +
                        (showColor ? '<span class="crm-trend-badge-tr" style="background:rgba(138,104,31,0.92);">' + _dtEscB2b(it.color) + '</span>' : '') +
                    '</div>' +
                    '<div class="crm-trend-body">' +
                        '<h4 class="crm-trend-title" title="' + _dtEscB2b(it.title) + '">' + _dtEscB2b(it.title) + '</h4>' +
                        '<div class="crm-trend-pills">' +
                            (showColor ? '<span class="crm-trend-pill">' + _dtEscB2b(it.color) + '</span>' : '') +
                            (it.size ? '<span class="crm-trend-pill size">' + _dtEscB2b(it.size) + '</span>' : '') +
                            (!showColor && !showSize && it.sku ? '<span class="crm-trend-pill size">' + _dtEscB2b(it.sku) + '</span>' : '') +
                        '</div>' +
                        '<div class="crm-trend-price-row">' +
                            '<span class="crm-trend-price">₹' + Math.round(Number(it.total_spend || 0)).toLocaleString('en-IN') + '</span>' +
                            '<span class="crm-trend-meta">' + _dtEscB2b(it.last_date || '') + '</span>' +
                        '</div>' +
                        '<div class="crm-trend-actions">' +
                            '<button type="button" class="crm-trend-btn-order" onclick="closeCustomerProfileModal(); openResellerQuickOrderDrawer(' + cidNum + ', ' + (Number(it.product_id) || 0) + ');">' +
                                '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>' +
                                '<span>Reorder</span>' +
                            '</button>' +
                            (it.product_id ? '<button type="button" class="crm-trend-btn-wa" onclick="pitchProductToCustomerWhatsApp(' + cidNum + ', ' + Number(it.product_id) + ')" title="Share on WhatsApp" aria-label="Share on WhatsApp"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2z"/></svg></button>' : '') +
                        '</div>' +
                    '</div>' +
                '</article>'
            );
        })
        .join('');
}

function renderProfileRecommendedTab(c) {
    var container = document.getElementById('profRecommendedList');
    if (!container) return;
    container.className = 'crm-trending-grid';
    var prods = (window.allProducts || [])
        .filter(function (p) {
            return p && String(p.selling_type || '').toLowerCase() !== 'full_set' && p.is_purchasable !== false;
        })
        .slice(0, 8);
    if (!prods.length) {
        container.innerHTML =
            '<div style="grid-column:1 / -1; padding:22px; text-align:center; border:1px dashed var(--ws-border); border-radius:12px; background:#FAF8F4; color:var(--ws-text-muted); font-size:0.80rem;">No products are in the catalogue yet.</div>';
        return;
    }
    var cidNum = Number(c.id) || 0;
    container.innerHTML = prods
        .map(function (p) {
            var rCost = Number(p.effective_price ?? p.price ?? p.reseller_price ?? p.wholesale_price ?? 0);
            var mrp = Number(p.retail_price || p.mrp || 0);
            var margin = rCost > 0 && mrp > rCost ? Math.round(mrp - rCost) : 0;
            var rImg = p.image || '/assets/images/no-image.svg';
            var catLbl = String(p.category || p.fabric || '').trim();
            var varCount = Array.isArray(p.variants) ? p.variants.filter(function (v) { return v && v.color_name; }).length : 0;
            return (
                '<article class="crm-trend-card">' +
                    '<div class="crm-trend-img-wrap">' +
                        '<img src="' + _dtEscB2b(rImg) + '" alt="' + _dtEscB2b(p.name || '') + '" class="crm-trend-img" loading="lazy" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';">' +
                        (catLbl ? '<span class="crm-trend-badge-tl">' + _dtEscB2b(catLbl) + '</span>' : '') +
                        (margin > 0 ? '<span class="crm-trend-badge-tr">+₹' + margin.toLocaleString('en-IN') + '</span>' : '') +
                    '</div>' +
                    '<div class="crm-trend-body">' +
                        '<h4 class="crm-trend-title" title="' + _dtEscB2b(p.name || '') + '">' + _dtEscB2b(p.name || '') + '</h4>' +
                        '<div class="crm-trend-pills">' +
                            (p.fabric ? '<span class="crm-trend-pill">' + _dtEscB2b(p.fabric) + '</span>' : '') +
                            (varCount > 1 ? '<span class="crm-trend-pill size">' + varCount + ' Colours</span>' : '') +
                        '</div>' +
                        '<div class="crm-trend-price-row">' +
                            '<span class="crm-trend-price">' + (rCost > 0 ? '₹' + rCost.toLocaleString('en-IN') : 'On Req') + '</span>' +
                            (mrp > rCost ? '<span class="crm-trend-mrp">₹' + mrp.toLocaleString('en-IN') + '</span>' : '') +
                        '</div>' +
                        '<div class="crm-trend-actions">' +
                            '<button type="button" class="crm-trend-btn-order" onclick="closeCustomerProfileModal(); openResellerQuickOrderDrawer(' + cidNum + ', ' + (Number(p.id) || 0) + ');">' +
                                '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>' +
                                '<span>Order</span>' +
                            '</button>' +
                            '<button type="button" class="crm-trend-btn-wa" onclick="pitchProductToCustomerWhatsApp(' + cidNum + ', ' + (Number(p.id) || 0) + ')" title="Pitch on WhatsApp" aria-label="Pitch on WhatsApp">' +
                                '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2z"/></svg>' +
                            '</button>' +
                        '</div>' +
                    '</div>' +
                '</article>'
            );
        })
        .join('');
}

function renderProfileLedgerTab(c) {
    var container = document.getElementById('profLedgerContent');
    if (!container) return;
    var custOrders = getOrdersForCrmCustomer(c);
    if (custOrders.length === 0) {
        container.innerHTML =
            '<div style="text-align:center; color:var(--ws-text-muted); padding:30px;">No customer-shipped transactions recorded yet for ' +
            _dtEscB2b(c.name || 'this customer') +
            '.</div>';
        return;
    }
    container.innerHTML =
        `
                <table class="ws-orders-table">
                    <thead>
                        <tr>
                            <th>Order</th>
                            <th>Total Purchase</th>
                            <th>Items</th>
                            <th style="color:#047857;">Status</th>
                            <th>Date</th>
                        </tr>
                    </thead>
                    <tbody>
                        ` +
        custOrders
            .map(function (o) {
                return `
                                <tr>
                                    <td>#${_dtEscB2b(o.order_number || o.id)}</td>
                                    <td>₹${Number(o.total || o.total_amount || 0).toLocaleString('en-IN')}</td>
                                    <td>${Number(o.items_count || o.qty || 1)} Pcs</td>
                                    <td style="font-weight:700; color:#047857;">${_dtEscB2b(o.status || 'Confirmed')}</td>
                                    <td>${_dtEscB2b(o.date || o.created_at || 'Recently')}</td>
                                </tr>
                            `;
            })
            .join('') +
        `
                    </tbody>
                </table>
            `;
}

function deleteCrmCustomer(custId) {
    var customers = getResellerCustomers();
    var c = customers.find(function (x) { return String(x.id) === String(custId); });
    if (!c) return;
    var doDel = function () {
        fetch('/api/reseller.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: dtJsonHeaders(),
            body: JSON.stringify({
                action: 'delete_crm_customer',
                csrf_token: dtGetCsrfToken(),
                id: Number(c._dbId || c.id || 0),
            }),
        })
            .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, body: j }; }); })
            .then(function (resp) {
                if (!resp.ok || !resp.body || resp.body.success !== true) {
                    throw new Error((resp.body && (resp.body.error || resp.body.message)) || 'Delete failed.');
                }
                window.resellerCrmContacts = getResellerCustomers().filter(function (x) {
                    return String(x.id) !== String(custId);
                });
                closeCustomerProfileModal();
                renderCrmCustomers();
                updateCrmCounts();
                if (typeof filterOrdersTable === 'function') filterOrdersTable();
                if (typeof renderFollowupsTable === 'function') renderFollowupsTable();
                if (typeof populateRecommendationSelect === 'function') populateRecommendationSelect();
                showWsToast('Customer "' + c.name + '" deleted from D1.');
            })
            .catch(function (err) {
                showWsToast((err && err.message) || 'Could not delete customer.', 'error');
            });
    };
    if (typeof window.dtShowConfirmModal === 'function') {
        window.dtShowConfirmModal('Delete "' + c.name + '" from your CRM directory? Past order invoices remain safe in D1.', doDel, {
            title: 'Delete Customer',
            okText: 'Delete',
        });
    } else if (window.confirm('Delete "' + c.name + '" from your CRM directory?')) {
        doDel();
    }
}
window.deleteCrmCustomer = deleteCrmCustomer;

function shareCatalogToCustomer(custId) {
    var c = getResellerCustomers().find(function (x) { return String(x.id) === String(custId); });
    if (!c) return;
    var phone = dtNormalizeWaPhone(c.whatsapp || c.mobile);
    if (!phone) {
        showWsToast('Add a valid WhatsApp number first.', 'error');
        return;
    }
    var senderName = (window.b2bUser && window.b2bUser.name) || 'Your Boutique Partner';
    var linkUrl =
        (window.dtPersonalLink && window.dtPersonalLink.url) ||
        (window.DT_PERSONAL_LINK && window.DT_PERSONAL_LINK.url) ||
        window.location.origin + '/shop.php';
    var msg =
        'Namaste ' + c.name + ' ji!\n\n' +
        "Browse our latest luxury silk & festive saree catalogue here:\n" +
        linkUrl + '\n\n' +
        'Message me your favourite design & colour to book right away!\n— ' + senderName;
    window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(msg), '_blank', 'noopener,noreferrer');
}
window.shareCatalogToCustomer = shareCatalogToCustomer;

function exportCustomerReport(custId) {
    var c = getResellerCustomers().find(function (x) { return String(x.id) === String(custId); });
    if (!c) return;
    var custOrders = getOrdersForCrmCustomer(c);
    if (!custOrders.length) {
        showWsToast('No orders recorded yet for ' + c.name + ' to export.', 'error');
        return;
    }
    if (window.DT_PDF && typeof window.DT_PDF.downloadReportPdf === 'function') {
        try {
            window.DT_PDF.downloadReportPdf(
                custOrders,
                { name: c.name, phone: c.mobile, email: c.email || '' },
                c.name + ' — Order Statement',
                dtLocalTodayStr()
            );
            showWsToast('Customer PDF statement downloaded!');
            return;
        } catch {}
    }
    var csv = '\uFEFFOrder,Date,Items,Qty,Total,Status\n';
    custOrders.forEach(function (o) {
        csv += [o.order_number || o.id, o.date || '', o.productName || '', o.qty || o.items_count || 1, o.total_amount || o.total || 0, o.status || '']
            .map(safeCsvCell).join(',') + '\n';
    });
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch {} }, 4000);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'Customer_Statement_' + String(c.name || 'buyer').replace(/[^a-z0-9]+/gi, '_') + '.csv';
    a.click();
    showWsToast('Customer statement CSV downloaded!');
}
window.exportCustomerReport = exportCustomerReport;

function deleteCustomerNote(custId, noteId) {
    var customers = getResellerCustomers();
    var c = customers.find(function (x) { return String(x.id) === String(custId); });
    if (!c || !Array.isArray(c.notes)) return;
    c.notes = c.notes.filter(function (n) { return String(n.id) !== String(noteId); });
    saveResellerCustomers(customers, c);
    renderProfileNotesTab(c);
    renderProfileTimelineTab(c);
    var nb = document.getElementById('profNotesBadge');
    if (nb) nb.textContent = c.notes.length;
    showWsToast('Note removed.');
}
window.deleteCustomerNote = deleteCustomerNote;

function renderProfileNotesTab(c) {
    var container = document.getElementById('profNotesList');
    if (!container) return;
    var notes = Array.isArray(c.notes) ? c.notes : [];
    var nb = document.getElementById('profNotesBadge');
    if (nb) nb.textContent = notes.length;
    if (notes.length === 0) {
        container.innerHTML =
            '<div style="text-align:center; color:var(--ws-text-muted); padding:20px;">No notes yet. Click "+ Add Note" to create one.</div>';
        return;
    }
    container.innerHTML = notes
        .map(function (n) {
            return `
                    <div style="background:#FAF8F4; border:1px solid var(--ws-border); border-radius:8px; padding:10px 12px; display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                        <div style="min-width:0; flex:1;">
                            <div style="font-size:0.80rem; color:var(--ws-text-main); font-weight:600; line-height:1.45; word-break:break-word;">${_dtEscB2b(n.text || '')}</div>
                            <div style="font-size:0.68rem; color:var(--ws-text-muted); margin-top:4px;">${_dtEscB2b(n.date || 'Recently')} &bull; By: <strong>${_dtEscB2b(n.creator || 'Reseller')}</strong></div>
                        </div>
                        <button type="button" onclick="deleteCustomerNote(${Number(c.id) || 0}, ${Number(n.id) || 0})" title="Delete note" aria-label="Delete note" style="background:#FEF2F2; border:1px solid #FECACA; color:#DC2626; border-radius:6px; padding:4px 7px; font-size:0.70rem; font-weight:800; cursor:pointer; flex-shrink:0;">&times;</button>
                    </div>
                `;
        })
        .join('');
}

function renderProfileFollowupsTab(c) {
    var container = document.getElementById('profFollowupsList');
    if (!container) return;
    var fList = Array.isArray(c.followups) ? c.followups : [];
    var fb = document.getElementById('profFollowupsBadge');
    if (fb) fb.textContent = fList.length;
    if (fList.length === 0) {
        container.innerHTML =
            '<div style="text-align:center; color:var(--ws-text-muted); padding:20px;">No scheduled follow-ups. Click "+ Add Follow-up" to schedule one.</div>';
        return;
    }
    container.innerHTML = fList
        .map(function (f) {
            var isDone = String(f.status || '').toLowerCase() === 'completed';
            return `
                    <div style="background:#FAF8F4; border:1px solid var(--ws-border); border-radius:8px; padding:10px 12px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <div style="min-width:0; flex:1;">
                            <div style="font-size:0.82rem; font-weight:800; color:var(--ws-text-main); word-break:break-word;">${_dtEscB2b(f.note || '')}</div>
                            <div style="font-size:0.70rem; color:var(--ws-text-muted); margin-top:2px;">${_dtEscB2b(f.date || '')} at ${_dtEscB2b(f.time || '')} &bull; <span class="crm-tag" style="${isDone ? 'background:#DCFCE7;color:#15803D;border:1px solid #86EFAC;' : 'background:#FEF3C7;color:#B45309;border:1px solid #FDE68A;'}">${_dtEscB2b(f.status || 'Pending')}</span></div>
                        </div>
                        <div style="display:flex; gap:6px; align-items:center;">
                            <button type="button" class="ws-btn ws-btn-sm" style="background:#16A34A;color:#fff;padding:4px 9px;font-size:0.70rem;" onclick="sendCustomerWhatsAppFollowup(${Number(c.id) || 0}, '${_dtEscB2b(String(f.note || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"))}')">WA</button>
                            ${!isDone ? `<button type="button" class="ws-btn ws-btn-secondary ws-btn-sm" onclick="markFollowupCompleted(${Number(c.id) || 0}, ${Number(f.id) || 0})">Mark Done</button>` : ''}
                            <button type="button" onclick="deleteFollowupTask(${Number(c.id) || 0}, ${Number(f.id) || 0})" title="Delete follow-up" aria-label="Delete follow-up" style="background:#FEF2F2;border:1px solid #FECACA;color:#DC2626;border-radius:6px;padding:4px 7px;font-size:0.70rem;font-weight:800;cursor:pointer;">&times;</button>
                        </div>
                    </div>
                `;
        })
        .join('');
}

function renderProfileTimelineTab(c) {
    var container = document.getElementById('profTimelineList');
    if (!container) return;
    var events = [];
    getOrdersForCrmCustomer(c).forEach(function (o) {
        events.push({
            sort: String(o.created_at || o.date || ''),
            title: 'Order #' + (o.order_number || o.id) + ' (' + (o.status || 'Confirmed') + ')',
            meta: (o.date || o.created_at || 'Recently') + ' • ' + Number(o.items_count || o.qty || 1) + ' Pcs • ₹' + Number(o.total_amount || o.total || 0).toLocaleString('en-IN'),
            color: '#047857',
        });
    });
    (Array.isArray(c.followups) ? c.followups : []).forEach(function (f) {
        events.push({
            sort: String(f.date || ''),
            title: 'Follow-up: ' + (f.note || 'Reminder'),
            meta: (f.date || '') + (f.time ? ' ' + f.time : '') + ' • ' + (f.status || 'Pending'),
            color: '#B45309',
        });
    });
    (Array.isArray(c.notes) ? c.notes : []).forEach(function (n) {
        events.push({
            sort: String(n.date || ''),
            title: 'Note: ' + (n.text || ''),
            meta: (n.date || 'Recently') + ' • ' + (n.creator || 'Reseller'),
            color: '#8A681F',
        });
    });
    events.sort(function (a, b) { return b.sort.localeCompare(a.sort); });
    if (events.length === 0) {
        container.innerHTML =
            '<div style="text-align:center; color:var(--ws-text-muted); padding:30px;">No customer activity recorded yet.</div>';
        return;
    }
    container.innerHTML = events
        .map(function (ev) {
            return `
                    <div class="crm-timeline-item">
                        <div class="crm-timeline-dot" style="background:${ev.color};display:flex;align-items:center;justify-content:center;"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg></div>
                        <div class="crm-timeline-content">
                            <div class="crm-timeline-title">${_dtEscB2b(ev.title)}</div>
                            <div class="crm-timeline-time">${_dtEscB2b(ev.meta)}</div>
                        </div>
                    </div>
                `;
        })
        .join('');
}

// 9. Add / Edit Customer Modal & Smart UI Helpers
function openAddCustomerModal(editId) {
    var modal = document.getElementById('resellerAddCustomerModal');
    var title = document.getElementById('addCustomerModalTitle');
    var formId = document.getElementById('custFormId');
    var formName = document.getElementById('custFormName');
    var formMobile = document.getElementById('custFormMobile');
    var formWhatsapp = document.getElementById('custFormWhatsapp');
    var formEmail = document.getElementById('custFormEmail');
    var formAddress = document.getElementById('custFormAddress');
    var formCity = document.getElementById('custFormCity');
    var formState = document.getElementById('custFormState');
    var formPincode = document.getElementById('custFormPincode');
    var formTags = document.getElementById('custFormTags');
    var formNotes = document.getElementById('custFormNotes');

    if (editId) {
        var customers = getResellerCustomers();
        var c = customers.find(function (x) {
            return String(x.id) === String(editId);
        });
        if (c) {
            if (title) title.innerHTML = '<span>Edit Customer Profile</span>';
            if (formId) formId.value = c.id;
            if (formName) formName.value = c.name;
            if (formMobile) formMobile.value = c.mobile;
            if (formWhatsapp) formWhatsapp.value = c.whatsapp || c.mobile;
            if (formEmail) formEmail.value = c.email || '';
            if (formAddress) formAddress.value = c.address || '';
            if (formCity) formCity.value = c.city || '';
            if (formState) formState.value = c.state || '';
            if (formPincode) formPincode.value = c.pincode || '';
            if (formTags) formTags.value = (c.tags || []).join(', ');
        }
    } else {
        if (title) title.innerHTML = '<span>Add New Customer</span>';
        if (formId) formId.value = '';
        if (formName) formName.value = '';
        if (formMobile) formMobile.value = '';
        if (formWhatsapp) formWhatsapp.value = '';
        if (formEmail) formEmail.value = '';
        if (formAddress) formAddress.value = '';
        if (formCity) formCity.value = '';
        if (formState) formState.value = '';
        if (formPincode) formPincode.value = '';
        if (formTags) formTags.value = 'NEW';
        if (formNotes) formNotes.value = '';
    }

    // Sync clear button states for all inputs
    [
        'custFormName',
        'custFormMobile',
        'custFormWhatsapp',
        'custFormEmail',
        'custFormAddress',
        'custFormCity',
        'custFormState',
        'custFormPincode',
        'custFormTags',
    ].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) handleSmartInputChange(el);
    });

    syncCustTagChips();

    if (modal) modal.classList.add('active');
}

function handleSmartInputChange(inputEl) {
    if (!inputEl) return;
    var wrap = inputEl.closest ? inputEl.closest('.ws-smart-input-wrap') : null;
    if (!wrap) return;
    var clearBtn = wrap.querySelector('.ws-input-clear-btn');
    if (inputEl.value && inputEl.value.trim().length > 0) {
        wrap.classList.add('has-value');
        if (clearBtn) clearBtn.classList.add('visible');
    } else {
        wrap.classList.remove('has-value');
        if (clearBtn) clearBtn.classList.remove('visible');
    }
}

function clearSmartInput(inputId) {
    var input = document.getElementById(inputId);
    if (input) {
        input.value = '';
        handleSmartInputChange(input);
        input.focus();
    }
}

function setCustWhatsappSame() {
    var mobile = document.getElementById('custFormMobile');
    var whatsapp = document.getElementById('custFormWhatsapp');
    var btn = document.getElementById('btnCustSyncWhatsapp');
    if (mobile && whatsapp) {
        if (!mobile.value.trim()) {
            showWsToast('Please enter Mobile Number first', 'error');
            mobile.focus();
            return;
        }
        whatsapp.value = mobile.value.trim();
        handleSmartInputChange(whatsapp);
        if (btn) {
            var origHtml = btn.innerHTML;
            btn.innerHTML = '<span>Synced!</span>';
            btn.style.background = '#10B981';
            btn.style.color = '#FFFFFF';
            btn.style.borderColor = '#10B981';
            setTimeout(function () {
                btn.innerHTML = origHtml;
                btn.style.background = '';
                btn.style.color = '';
                btn.style.borderColor = '';
            }, 1800);
        }
        showWsToast(' WhatsApp number synced with Mobile!');
    }
}

function toggleCustTagChip(chipEl, tagName) {
    var input = document.getElementById('custFormTags');
    if (!input) return;
    var currentTags = input.value
        .split(',')
        .map(function (t) {
            return t.trim().toUpperCase();
        })
        .filter(Boolean);
    var tagUpper = tagName.toUpperCase();
    var idx = currentTags.indexOf(tagUpper);
    if (idx > -1) {
        currentTags.splice(idx, 1);
    } else {
        currentTags.push(tagUpper);
    }
    input.value = currentTags.join(', ');
    syncCustTagChips();
}

function syncCustTagChips() {
    var input = document.getElementById('custFormTags');
    if (!input) return;
    var currentTags = input.value
        .split(',')
        .map(function (t) {
            return t.trim().toUpperCase();
        })
        .filter(Boolean);
    var chips = document.querySelectorAll('#custSmartTagChips .ws-smart-chip');
    chips.forEach(function (chip) {
        var text = chip.textContent
            .replace(/[^a-zA-Z0-9 ]/g, '')
            .trim()
            .toUpperCase();
        if (currentTags.indexOf(text) > -1) {
            chip.classList.add('active');
        } else {
            chip.classList.remove('active');
        }
    });
}

function insertCustNotePrompt(promptText) {
    var notes = document.getElementById('custFormNotes');
    if (!notes) return;
    if (notes.value.trim()) {
        if (notes.value.indexOf(promptText) === -1) {
            notes.value = notes.value.trim() + ' • ' + promptText;
        }
    } else {
        notes.value = promptText;
    }
    notes.focus();
}

function handleSmartPinAutoFill(pinVal) {
    var cleanPin = (pinVal || '').trim();
    if (cleanPin.length === 6) {
        var cityInput = document.getElementById('custFormCity');
        var stateInput = document.getElementById('custFormState');
        if (cleanPin.startsWith('395') || cleanPin.startsWith('394')) {
            if (cityInput && !cityInput.value) cityInput.value = 'Surat';
            if (stateInput && !stateInput.value) stateInput.value = 'Gujarat';
        } else if (cleanPin.startsWith('380') || cleanPin.startsWith('382')) {
            if (cityInput && !cityInput.value) cityInput.value = 'Ahmedabad';
            if (stateInput && !stateInput.value) stateInput.value = 'Gujarat';
        } else if (cleanPin.startsWith('400')) {
            if (cityInput && !cityInput.value) cityInput.value = 'Mumbai';
            if (stateInput && !stateInput.value) stateInput.value = 'Maharashtra';
        }
    }
}

function closeAddCustomerModal() {
    var modal = document.getElementById('resellerAddCustomerModal');
    if (modal) modal.classList.remove('active');
}

function handleSaveCustomerSubmit() {
    var formId = document.getElementById('custFormId').value;
    var name = document.getElementById('custFormName').value.trim();
    var mobile = document.getElementById('custFormMobile').value.trim();
    var whatsapp = document.getElementById('custFormWhatsapp').value.trim() || mobile;
    var email = document.getElementById('custFormEmail').value.trim();
    var address = document.getElementById('custFormAddress').value.trim();
    var city = document.getElementById('custFormCity').value.trim();
    var state = document.getElementById('custFormState').value.trim();
    var pincode = document.getElementById('custFormPincode').value.trim();
    var tagsRaw = document.getElementById('custFormTags').value.trim();
    var tags = tagsRaw
        ? tagsRaw
              .split(',')
              .map(function (t) { return t.trim().toUpperCase(); })
              .filter(Boolean)
        : ['NEW'];
    if (!tags.length) tags = ['NEW'];
    var notesText = document.getElementById('custFormNotes')
        ? document.getElementById('custFormNotes').value.trim()
        : '';

    var mobile10 = dtPhone10(mobile);
    if (!name || name.length < 2) {
        showWsToast('Please enter customer full name.', 'error');
        return;
    }
    if (mobile10.length !== 10) {
        showWsToast('Please enter a valid 10-digit mobile number.', 'error');
        return;
    }
    if (pincode && !/^\d{6}$/.test(pincode)) {
        showWsToast('Pincode must be exactly 6 digits.', 'error');
        return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showWsToast('Please enter a valid email address.', 'error');
        return;
    }

    var customers = getResellerCustomers();
    var dup = customers.find(function (x) {
        return dtPhone10(x.mobile || x.whatsapp) === mobile10 && String(x.id) !== String(formId || '');
    });
    if (dup) {
        showWsToast('A customer with mobile ' + mobile10 + ' already exists (' + dup.name + ').', 'error');
        return;
    }
    mobile = mobile10;
    whatsapp = dtPhone10(whatsapp) || mobile10;

    var editedCust = null;
    if (formId) {
        var c = customers.find(function (x) {
            return String(x.id) === String(formId);
        });
        if (c) {
            c.name = name;
            c.mobile = mobile;
            c.whatsapp = whatsapp;
            c.email = email;
            c.address = address;
            c.city = city;
            c.state = state;
            c.pincode = pincode;
            c.tags = tags;
            if (notesText) {
                c.notes = c.notes || [];
                c.notes.unshift({
                    id: Date.now(),
                    text: notesText,
                    date: new Date().toLocaleString(),
                    creator: (window.b2bUser && window.b2bUser.name) || 'Reseller Partner',
                });
            }
            editedCust = c;
        }
    } else {
        var newCust = {
            id: Date.now(),
            name: name,
            mobile: mobile,
            whatsapp: whatsapp,
            email: email,
            address: address,
            city: city,
            state: state,
            pincode: pincode,
            tags: tags,
            totalOrders: 0,
            totalPurchase: 0,
            totalProfit: 0,
            firstOrder: new Date().toISOString().split('T')[0],
            lastOrder: 'N/A',
            notes: notesText
                ? [
                      {
                          id: Date.now(),
                          text: notesText,
                          date: new Date().toLocaleString(),
                          creator: (window.b2bUser && window.b2bUser.name) || 'Reseller Partner',
                      },
                  ]
                : [],
            followups: [],
        };
        customers.unshift(newCust);
        editedCust = newCust;
    }

    saveResellerCustomers(customers, editedCust);
    if (currentActiveProfileCustomer && editedCust && String(currentActiveProfileCustomer.id) === String(editedCust.id)) {
        openCustomerProfileModal(editedCust.id);
    }
    if (typeof filterOrdersTable === 'function') filterOrdersTable();
    closeAddCustomerModal();

    // Refresh Quick Order customer dropdown & check if quick order is active
    var qoModal = document.getElementById('resellerQuickOrderDrawer');
    var targetId = formId ? Number(formId) : newCust.id;

    var custSelect = document.getElementById('qoCustomerSelect');
    if (custSelect) {
        custSelect.innerHTML =
            '<option value="">-- Choose Customer --</option>' +
            customers
                .map(function (c) {
                    var cid = Number(c.id) || 0;
                    return (
                        '<option value="' +
                        cid +
                        '" ' +
                        (cid === Number(targetId) ? 'selected' : '') +
                        '>' +
                        _dtEscB2b(c.name || '') +
                        ' (' +
                        _dtEscB2b(c.mobile || '') +
                        ' - ' +
                        _dtEscB2b(c.city || '') +
                        ')</option>'
                    );
                })
                .join('');
    }

    if (qoModal && qoModal.classList.contains('active')) {
        selectQoCustomer(targetId);
        showWsToast(' Customer "' + name + '" saved & selected for Quick Order!');
    } else {
        showWsToast(' Customer saved successfully!');
    }
}

// 10. Quick Order Flow (Wave 167: Multi-Product, Colour Photo Swatches, Visible Address, Direct Buy Now, Real D1 API)
var _qoState = {
    items: [], // [{ uid, product, variants, selectedColor, selectedSize, selectedVariant, qty, sellPrice }]
    nextUid: 1,
    paymentMethod: 'direct_upi',
    submitting: false,
    attemptSig: '',
    attemptIdempKey: '',
    lastOrder: null,
    quote: null,
    quoteSig: '',
    quoteTimer: null,
    quoteAbort: null,
    quoteSeq: 0,
};

function qoProductCost(p, variant) {
    if (variant && Number(variant.price) > 0) return Number(variant.price);
    if (!p) return 0;
    return Number(p.effective_price ?? p.price ?? p.reseller_price ?? p.wholesale_price ?? 0);
}

function qoProductMrp(p, variant) {
    if (variant && Number(variant.mrp) > 0) return Number(variant.mrp);
    if (!p) return 0;
    return Number(p.mrp || p.customer_price || p.old_price || p.retail_price || 0);
}

function safeQoImg(url) {
    var s = String(url || '').trim();
    if (!s || /^javascript:/i.test(s) || /^vbscript:/i.test(s)) return '/assets/images/no-image.svg';
    if (/^(\/|https?:\/\/|data:image\/)/i.test(s)) return s;
    return '/assets/images/no-image.svg';
}

function hasRealQoImg(url) {
    var s = String(url || '').trim();
    if (!s || /no-image\.svg/i.test(s)) return false;
    return /^(\/|https?:\/\/|data:image\/)/i.test(s);
}

function getQoCatalogProducts() {
    return (window.allProducts || []).filter(function (p) {
        return p && String(p.selling_type || '').toLowerCase() !== 'full_set' && p.is_purchasable !== false;
    });
}

function getQoVariants(p) {
    if (!p || !Array.isArray(p.variants)) return [];
    return p.variants.filter(function (v) {
        return v && String(v.status || 'active').trim().toLowerCase() === 'active';
    });
}

function getQoMinQty(p) {
    if (!p) return 1;
    return Math.max(1, parseInt(p.moq_single || 1, 10) || 1);
}

function getQoItemMaxStock(it) {
    if (!it) return 0;
    if (it.selectedVariant && it.selectedVariant.stock_qty !== null && it.selectedVariant.stock_qty !== undefined) {
        return Math.max(0, parseInt(it.selectedVariant.stock_qty, 10) || 0);
    }
    if (it.product && it.product.stock_qty !== null && it.product.stock_qty !== undefined) {
        return Math.max(0, parseInt(it.product.stock_qty, 10) || 0);
    }
    return 999;
}

function setQoFormVisibility(showSuccess) {
    var form = document.getElementById('qoOrderForm');
    var panel = document.getElementById('qoSuccessPanel');
    if (form) form.style.display = showSuccess ? 'none' : 'flex';
    if (panel) panel.style.display = showSuccess ? 'block' : 'none';
}

function showQoProductSearch() {
    var box = document.getElementById('qoProdSearchRow');
    var addMore = document.getElementById('qoAddMoreProdBtn');
    var cancelBtn = document.getElementById('qoProdSearchCancelBtn');
    var input = document.getElementById('qoProductSearchInput');
    if (box) box.style.display = 'flex';
    if (addMore) addMore.style.display = 'none';
    if (cancelBtn) cancelBtn.style.display = _qoState.items.length > 0 ? 'inline-flex' : 'none';
    if (input) {
        input.value = '';
        input.focus();
    }
    handleQoProductSearchInput('');
}

function hideQoProductSearch() {
    var box = document.getElementById('qoProdSearchRow');
    var results = document.getElementById('qoProductSearchResults');
    var addMore = document.getElementById('qoAddMoreProdBtn');
    var cancelBtn = document.getElementById('qoProdSearchCancelBtn');
    if (results) results.style.display = 'none';
    if (cancelBtn) cancelBtn.style.display = 'none';
    if (_qoState.items.length > 0) {
        if (box) box.style.display = 'none';
        if (addMore) addMore.style.display = 'inline-flex';
    } else {
        if (box) box.style.display = 'flex';
        if (addMore) addMore.style.display = 'none';
    }
}

function openResellerQuickOrderDrawer(prefillCustId, prefillProdId) {
    var modal = document.getElementById('resellerQuickOrderDrawer');
    var custSelect = document.getElementById('qoCustomerSelect');
    setQoFormVisibility(false);
    _qoState.items = [];
    _qoState.submitting = false;
    _qoState.attemptSig = '';
    _qoState.attemptIdempKey = '';
    _qoState.lastOrder = null;

    var noteEl = document.getElementById('qoOrderNote');
    if (noteEl) noteEl.value = '';
    _qoState.quote = null;
    _qoState.quoteSig = '';
    selectQoPaymentMethod('direct_upi');

    var customers = getResellerCustomers();
    if (custSelect) {
        custSelect.innerHTML =
            '<option value="">-- Choose Customer --</option>' +
            customers
                .map(function (c) {
                    var cid = Number(c.id) || 0;
                    return (
                        '<option value="' +
                        cid +
                        '" ' +
                        (cid === Number(prefillCustId) ? 'selected' : '') +
                        '>' +
                        _dtEscB2b(c.name || '') +
                        ' (' +
                        _dtEscB2b(c.mobile || '') +
                        ' - ' +
                        _dtEscB2b(c.city || '') +
                        ')</option>'
                    );
                })
                .join('');
    }

    if (prefillCustId) {
        selectQoCustomer(prefillCustId);
    } else {
        resetQoCustomerSelection();
    }

    if (prefillProdId) {
        addQoProduct(prefillProdId);
    } else {
        renderQoItemsList();
        hideQoProductSearch();
    }

    if (modal) modal.classList.add('active');
}

function closeResellerQuickOrderDrawer() {
    var modal = document.getElementById('resellerQuickOrderDrawer');
    if (modal) modal.classList.remove('active');
    var results = document.getElementById('qoCustomerSearchResults');
    if (results) results.style.display = 'none';
    var prodResults = document.getElementById('qoProductSearchResults');
    if (prodResults) prodResults.style.display = 'none';
}

function handleQoCustomerSearchInput(query) {
    var clearBtn = document.getElementById('qoCustomerSearchClearBtn');
    var resultsBox = document.getElementById('qoCustomerSearchResults');
    if (!resultsBox) return;

    var rawQ = (query || '').trim();
    var q = rawQ.toLowerCase();
    if (clearBtn) clearBtn.style.display = q.length > 0 ? 'flex' : 'none';

    var customers = getResellerCustomers();
    var matches = customers.filter(function (c) {
        var name = (c.name || '').toLowerCase();
        var phone = (c.mobile || c.whatsapp || '').toLowerCase();
        var city = (c.city || '').toLowerCase();
        return name.indexOf(q) !== -1 || phone.indexOf(q) !== -1 || city.indexOf(q) !== -1;
    });

    if (matches.length === 0) {
        resultsBox.innerHTML =
            '<div style="padding:12px; text-align:center; color:var(--ws-text-muted); font-size:0.78rem;">' +
            'No customer found for "<strong>' +
            _dtEscB2b(rawQ) +
            '</strong>"<br>' +
            '<button type="button" class="ws-btn ws-btn-primary ws-btn-xs" style="margin-top:6px; font-size:0.72rem; padding:4px 10px;" onclick="openAddCustomerModal()">+ Add New Customer</button>' +
            '</div>';
    } else {
        resultsBox.innerHTML = matches
            .map(function (c) {
                var initials = (c.name || 'C')
                    .split(' ')
                    .map(function (w) { return w[0]; })
                    .slice(0, 2)
                    .join('')
                    .toUpperCase();
                var tagHtml =
                    c.tags && c.tags.length > 0 ? '<span class="ws-qo-item-tag">' + _dtEscB2b(c.tags[0]) + '</span>' : '';
                return (
                    '<div class="ws-qo-autocomplete-item" onclick="selectQoCustomer(' + (Number(c.id) || 0) + ')">' +
                    '<div class="ws-qo-item-left">' +
                    '<div class="ws-qo-item-avatar">' + _dtEscB2b(initials) + '</div>' +
                    '<div><div class="ws-qo-item-name">' + _dtEscB2b(c.name) + '</div>' +
                    '<div class="ws-qo-item-sub">' + _dtEscB2b(c.mobile || c.whatsapp || 'N/A') + ' &bull; ' + _dtEscB2b(c.city || 'Surat') + '</div></div>' +
                    '</div><div>' + tagHtml + '</div></div>'
                );
            })
            .join('');
    }
    resultsBox.style.display = 'block';
}

function handleQoCustomerSearchFocus() {
    var input = document.getElementById('qoCustomerSearchInput');
    handleQoCustomerSearchInput(input ? input.value : '');
}

function clearQoCustomerSearch() {
    var input = document.getElementById('qoCustomerSearchInput');
    var clearBtn = document.getElementById('qoCustomerSearchClearBtn');
    var resultsBox = document.getElementById('qoCustomerSearchResults');
    if (input) {
        input.value = '';
        input.focus();
    }
    if (clearBtn) clearBtn.style.display = 'none';
    if (resultsBox) resultsBox.style.display = 'none';
}

function selectQoCustomer(custId) {
    var c = getResellerCustomers().find(function (x) {
        return Number(x.id) === Number(custId);
    });
    if (!c) return;

    var select = document.getElementById('qoCustomerSelect');
    if (select) select.value = c.id;

    handleQoCustomerChange(c.id);

    var searchRow = document.getElementById('qoCustSearchRow');
    var card = document.getElementById('qoSelectedCustCard');
    var avatar = document.getElementById('qoSelectedCustAvatar');
    var name = document.getElementById('qoSelectedCustName');
    var phone = document.getElementById('qoSelectedCustPhone');
    var city = document.getElementById('qoSelectedCustCity');
    var resultsBox = document.getElementById('qoCustomerSearchResults');

    if (resultsBox) resultsBox.style.display = 'none';
    if (avatar) {
        avatar.textContent = (c.name || 'C')
            .split(' ')
            .map(function (w) { return w[0]; })
            .slice(0, 2)
            .join('')
            .toUpperCase();
    }
    if (name) name.textContent = c.name || 'Customer';
    if (phone) phone.textContent = c.mobile || c.whatsapp || '';
    if (city) city.textContent = [c.city || '', c.state || '', c.pincode || ''].filter(Boolean).join(', ') || 'Location not set';

    if (searchRow) searchRow.style.display = 'none';
    if (card) card.style.display = 'flex';
}

function toggleQoAddressEditor(forceShow) {
    var wrap = document.getElementById('qoAddrFieldsWrap');
    var btn = document.getElementById('qoAddrToggleBtn');
    if (!wrap) return;
    var show = typeof forceShow === 'boolean' ? forceShow : wrap.style.display === 'none';
    wrap.style.display = show ? 'block' : 'none';
    if (btn) btn.textContent = show ? 'Hide Address' : 'Change Address';
}

function resetQoCustomerSelection() {
    var select = document.getElementById('qoCustomerSelect');
    if (select) select.value = '';
    var searchRow = document.getElementById('qoCustSearchRow');
    var card = document.getElementById('qoSelectedCustCard');
    var input = document.getElementById('qoCustomerSearchInput');
    var pill = document.getElementById('qoSavedAddrPill');
    var wrap = document.getElementById('qoAddrFieldsWrap');
    var toggleBtn = document.getElementById('qoAddrToggleBtn');
    if (card) card.style.display = 'none';
    if (pill) pill.style.display = 'none';
    if (wrap) wrap.style.display = 'none';
    if (toggleBtn) toggleBtn.style.display = 'none';
    if (searchRow) searchRow.style.display = 'flex';
    if (input) input.value = '';
    clearQoCustomerSearch();
}

function handleQoCustomerChange(custId) {
    var c = getResellerCustomers().find(function (x) {
        return Number(x.id) === Number(custId);
    });
    if (!c) return;
    var addr = String(c.address || '').trim();
    var city = String(c.city || '').trim();
    var state = String(c.state || '').trim();
    var pin = String(c.pincode || '').trim();
    var addrEl = document.getElementById('qoShippingAddress');
    var cityEl = document.getElementById('qoShipCity');
    var stateEl = document.getElementById('qoShipState');
    var pinEl = document.getElementById('qoShipPincode');
    if (addrEl) addrEl.value = addr;
    if (cityEl) cityEl.value = city;
    if (stateEl) stateEl.value = state;
    if (pinEl) pinEl.value = pin;

    var hasSavedAddr = Boolean(addr);
    var pill = document.getElementById('qoSavedAddrPill');
    var summary = document.getElementById('qoSavedAddrSummary');
    var wrap = document.getElementById('qoAddrFieldsWrap');
    var toggleBtn = document.getElementById('qoAddrToggleBtn');
    if (hasSavedAddr) {
        var tail = [city, state].filter(Boolean).join(', ');
        if (pin) tail = tail ? tail + ' - ' + pin : pin;
        if (summary) summary.textContent = 'Saved address: ' + [addr, tail].filter(Boolean).join(', ');
        if (pill) pill.style.display = 'flex';
        if (wrap) wrap.style.display = 'none';
        if (toggleBtn) {
            toggleBtn.style.display = 'inline-flex';
            toggleBtn.textContent = 'Change Address';
        }
    } else {
        if (pill) pill.style.display = 'none';
        if (wrap) wrap.style.display = 'block';
        if (toggleBtn) toggleBtn.style.display = 'none';
    }
    scheduleQoLiveQuote();
}

// Product Search & Multi-Item Builder
function handleQoProductSearchInput(query) {
    var clearBtn = document.getElementById('qoProductSearchClearBtn');
    var resultsBox = document.getElementById('qoProductSearchResults');
    if (!resultsBox) return;

    var rawQ = (query || '').trim();
    var q = rawQ.toLowerCase();
    if (clearBtn) clearBtn.style.display = q.length > 0 ? 'flex' : 'none';

    var prods = getQoCatalogProducts();
    var matches = prods.filter(function (p) {
        var name = (p.name || p.title || '').toLowerCase();
        var sku = (p.sku || '').toLowerCase();
        var cat = (p.category || '').toLowerCase();
        var fabric = (p.fabric || '').toLowerCase();
        return name.indexOf(q) !== -1 || sku.indexOf(q) !== -1 || cat.indexOf(q) !== -1 || fabric.indexOf(q) !== -1;
    });

    if (matches.length === 0) {
        resultsBox.innerHTML =
            '<div style="padding:12px; text-align:center; color:var(--ws-text-muted); font-size:0.78rem;">' +
            'No product found matching "<strong>' + _dtEscB2b(rawQ) + '</strong>"</div>';
    } else {
        resultsBox.innerHTML = matches
            .map(function (p) {
                var cost = qoProductCost(p);
                var mrp = qoProductMrp(p);
                var img = safeQoImg(p.image || p.primary_image);
                var sku = p.sku || '';
                var cat = p.category || '';
                var vars = getQoVariants(p);
                var varTag = vars.length > 0 ? ' &bull; ' + vars.length + ' colour photos' : '';
                return (
                    '<div class="ws-qo-prod-item" onclick="addQoProduct(' + (Number(p.id) || 0) + ')">' +
                    '<div class="ws-qo-prod-item-left">' +
                    '<img src="' + _dtEscB2b(img) + '" alt="' + _dtEscB2b(p.name || '') + '" class="ws-qo-prod-item-thumb" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';">' +
                    '<div><div class="ws-qo-prod-item-title">' + _dtEscB2b(p.name || p.title || 'Product') + '</div>' +
                    '<div class="ws-qo-prod-item-sub">' +
                    (sku ? '<span class="ws-qo-prod-item-sku">SKU: ' + _dtEscB2b(sku) + '</span>' : '') +
                    (cat ? ' &bull; ' + _dtEscB2b(cat) : '') +
                    varTag +
                    '</div></div></div>' +
                    '<div class="ws-qo-prod-item-price">' +
                    '<div>' + (cost > 0 ? '₹' + cost.toLocaleString('en-IN') : 'On request') + '</div>' +
                    (mrp > cost && cost > 0 ? '<div style="font-size:0.62rem;color:var(--ws-text-muted);font-weight:600;text-decoration:line-through;">MRP ₹' + mrp.toLocaleString('en-IN') + '</div>' : '') +
                    '</div></div>'
                );
            })
            .join('');
    }
    resultsBox.style.display = 'block';
}

function handleQoProductSearchFocus() {
    var input = document.getElementById('qoProductSearchInput');
    handleQoProductSearchInput(input ? input.value : '');
}

function clearQoProductSearch() {
    var input = document.getElementById('qoProductSearchInput');
    var clearBtn = document.getElementById('qoProductSearchClearBtn');
    var resultsBox = document.getElementById('qoProductSearchResults');
    if (input) {
        input.value = '';
        input.focus();
    }
    if (clearBtn) clearBtn.style.display = 'none';
    if (resultsBox) resultsBox.style.display = 'none';
}

function getQoUniqueOptions(p, vars) {
    var colors = [];
    var sizes = [];
    if (Array.isArray(vars) && vars.length > 0) {
        vars.forEach(function (vr) {
            var cn = String(vr.color_name || vr.color || '').trim();
            var sn = String(vr.size_name || vr.size || '').trim();
            if (cn && colors.indexOf(cn) === -1) colors.push(cn);
            if (sn && sizes.indexOf(sn) === -1) sizes.push(sn);
        });
    } else if (p) {
        (Array.isArray(p.colors) ? p.colors : []).forEach(function (cn) {
            var s = String(cn || '').trim();
            if (s && colors.indexOf(s) === -1) colors.push(s);
        });
        (Array.isArray(p.sizes) ? p.sizes : []).forEach(function (sn) {
            var s = String(sn || '').trim();
            if (s && sizes.indexOf(s) === -1) sizes.push(s);
        });
    }
    return { colors: colors, sizes: sizes };
}

function addQoProduct(prodId) {
    var p = getQoCatalogProducts().find(function (x) {
        return Number(x.id) === Number(prodId);
    });
    if (!p) return;
    var vars = getQoVariants(p);
    var opts = getQoUniqueOptions(p, vars);
    // Wave 173: Match PDP / Quick View rule — NEVER auto-select colour/size when multiple options exist!
    var singleVarOnly = vars.length === 1 && opts.colors.length <= 1 && opts.sizes.length <= 1;
    var initialVar = singleVarOnly ? vars[0] : null;
    var selColor = initialVar
        ? String(initialVar.color_name || initialVar.color || '').trim()
        : (opts.colors.length === 1 && opts.sizes.length === 0 ? opts.colors[0] : '');
    var selSize = initialVar
        ? String(initialVar.size_name || initialVar.size || '').trim()
        : (opts.sizes.length === 1 && opts.colors.length === 0 ? opts.sizes[0] : '');
    var cost = qoProductCost(p, initialVar);
    var mrp = qoProductMrp(p, initialVar);

    var newItem = {
        uid: _qoState.nextUid++,
        product: p,
        variants: vars,
        selectedColor: selColor,
        selectedSize: selSize,
        selectedVariant: initialVar,
        missingVariant: false,
        qty: getQoMinQty(p),
        sellPrice: mrp > cost && cost > 0 ? String(mrp) : '',
    };
    _qoState.items.push(newItem);

    renderQoItemsList();
    hideQoProductSearch();

    // Fallback hydrator: if cached catalog row lacked variants/photos, fetch live D1 variants immediately
    if (vars.length === 0 && Number(p.id) > 0 && typeof fetch === 'function') {
        var targetUid = newItem.uid;
        fetch('/api/products.php?id=' + encodeURIComponent(p.id), { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json().catch(function () { return null; }) : null; })
            .then(function (res) {
                var liveP = res && (res.product || (Array.isArray(res.products) && res.products[0]));
                if (!liveP || !Array.isArray(liveP.variants) || liveP.variants.length === 0) return;
                p.variants = liveP.variants;
                if (liveP.color_hex_map) p.color_hex_map = liveP.color_hex_map;
                var activeVars = getQoVariants(p);
                var liveIt = _qoState.items.find(function (x) { return Number(x.uid) === Number(targetUid); });
                if (!liveIt || activeVars.length === 0) return;
                liveIt.variants = activeVars;
                var liveOpts = getQoUniqueOptions(p, activeVars);
                // Only match if user already picked one OR literally 1 variant exists (never auto-pick among multiple!)
                var match = null;
                if (liveIt.selectedColor) {
                    match = activeVars.find(function (v) {
                        return String(v.color_name || v.color || '').trim().toLowerCase() === liveIt.selectedColor.toLowerCase() &&
                            (!liveIt.selectedSize || String(v.size_name || v.size || '').trim().toLowerCase() === liveIt.selectedSize.toLowerCase());
                    }) || null;
                } else if (activeVars.length === 1 && liveOpts.colors.length <= 1 && liveOpts.sizes.length <= 1) {
                    match = activeVars[0];
                }
                if (match) {
                    liveIt.selectedVariant = match;
                    liveIt.selectedColor = String(match.color_name || match.color || liveIt.selectedColor).trim();
                    liveIt.selectedSize = String(match.size_name || match.size || '').trim();
                    var mc = qoProductCost(p, match);
                    var mm = qoProductMrp(p, match);
                    if (!liveIt.sellPrice && mm > mc && mc > 0) liveIt.sellPrice = String(mm);
                }
                renderQoItemsList();
            })
            .catch(function () {});
    }
}

function selectQoProduct(prodId) {
    // Backwards-compatible alias
    addQoProduct(prodId);
}

function resetQoProductSelection() {
    _qoState.items = [];
    renderQoItemsList();
    showQoProductSearch();
}

function removeQoItem(uid) {
    _qoState.items = _qoState.items.filter(function (it) {
        return Number(it.uid) !== Number(uid);
    });
    renderQoItemsList();
    if (_qoState.items.length === 0) {
        hideQoProductSearch();
    }
}

function selectQoItemColor(uid, colorName) {
    var it = _qoState.items.find(function (x) { return Number(x.uid) === Number(uid); });
    if (!it) return;
    it.selectedColor = String(colorName || '').trim();
    it.missingVariant = false;
    if (it.variants.length > 0) {
        var colorVars = it.variants.filter(function (v) {
            return String(v.color_name || v.color || '').trim().toLowerCase() === it.selectedColor.toLowerCase();
        });
        var availSizes = [];
        colorVars.forEach(function (v) {
            var sn = String(v.size_name || v.size || '').trim();
            if (sn && availSizes.indexOf(sn) === -1) availSizes.push(sn);
        });
        var exact = it.selectedSize
            ? colorVars.find(function (v) {
                  return String(v.size_name || v.size || '').trim().toLowerCase() === it.selectedSize.toLowerCase();
              })
            : null;
        if (exact) {
            it.selectedVariant = exact;
        } else if (availSizes.length === 0) {
            it.selectedSize = '';
            it.selectedVariant = colorVars.find(function (v) { return (parseInt(v.stock_qty, 10) || 0) > 0; }) || colorVars[0] || null;
        } else if (availSizes.length === 1) {
            it.selectedSize = availSizes[0];
            it.selectedVariant = colorVars.find(function (v) {
                return String(v.size_name || v.size || '').trim().toLowerCase() === availSizes[0].toLowerCase();
            }) || null;
        } else {
            // Multiple sizes exist for this colour — let user choose size manually (match PDP rule!)
            it.selectedSize = '';
            it.selectedVariant = null;
        }
    }
    var maxS = getQoItemMaxStock(it);
    if (maxS > 0 && it.qty > maxS) it.qty = maxS;
    renderQoItemsList();
}

function selectQoItemSize(uid, sizeName) {
    var it = _qoState.items.find(function (x) { return Number(x.uid) === Number(uid); });
    if (!it) return;
    it.selectedSize = String(sizeName || '').trim();
    it.missingVariant = false;
    if (it.variants.length > 0) {
        var exact = it.variants.find(function (v) {
            return (
                String(v.size_name || v.size || '').trim().toLowerCase() === it.selectedSize.toLowerCase() &&
                (!it.selectedColor ||
                    String(v.color_name || v.color || '').trim().toLowerCase() === it.selectedColor.toLowerCase())
            );
        });
        it.selectedVariant = exact || null;
    }
    var maxS = getQoItemMaxStock(it);
    if (maxS > 0 && it.qty > maxS) it.qty = maxS;
    renderQoItemsList();
}

function setQoItemQty(uid, val, silent) {
    var it = _qoState.items.find(function (x) { return Number(x.uid) === Number(uid); });
    if (!it) return;
    var minQ = getQoMinQty(it.product);
    var maxS = getQoItemMaxStock(it);
    var n = Math.floor(Number(val) || minQ);
    if (n < minQ) n = minQ;
    if (maxS > 0 && n > maxS) {
        n = maxS;
        if (!silent && typeof showWsToast === 'function') {
            showWsToast('Only ' + maxS + ' pcs available for this option.', 'error');
        }
    }
    it.qty = n;
    var inp = document.getElementById('qoItemQty_' + uid);
    if (inp) inp.value = String(n);
    updateQoItemProfitBar(it);
    calculateQoProfit();
}

function stepQoItemQty(uid, delta) {
    var it = _qoState.items.find(function (x) { return Number(x.uid) === Number(uid); });
    if (!it) return;
    setQoItemQty(uid, (Number(it.qty) || 1) + Number(delta || 0));
}

function setQoItemSellPrice(uid, val) {
    var it = _qoState.items.find(function (x) { return Number(x.uid) === Number(uid); });
    if (!it) return;
    it.sellPrice = String(val == null ? '' : val).trim();
    updateQoItemProfitBar(it);
    calculateQoProfit();
}

function updateQoItemProfitBar(it) {
    var bar = document.getElementById('qoItemProfit_' + it.uid);
    if (!bar) return;
    var cost = qoProductCost(it.product, it.selectedVariant);
    var sell = it.sellPrice !== '' ? Number(it.sellPrice) || 0 : 0;
    var qty = Math.max(1, Number(it.qty) || 1);
    bar.classList.remove('is-pos', 'is-loss');
    if (sell <= 0) {
        bar.innerHTML = '<span>Enter customer sell price</span><span>Total: ₹0</span>';
        return;
    }
    var lineTotal = qty * sell;
    var lineProfit = qty * (sell - cost);
    if (cost > 0 && sell < cost) {
        bar.classList.add('is-loss');
        bar.innerHTML = '<span>Loss: -₹' + Math.abs(lineProfit).toLocaleString('en-IN') + '</span><span>Total: ₹' + lineTotal.toLocaleString('en-IN') + '</span>';
    } else {
        bar.classList.add('is-pos');
        bar.innerHTML = '<span>Profit: ₹' + lineProfit.toLocaleString('en-IN') + '</span><span>Total: ₹' + lineTotal.toLocaleString('en-IN') + '</span>';
    }
}

function renderQoItemsList() {
    var listEl = document.getElementById('qoItemsList');
    var badgeEl = document.getElementById('qoItemsCountBadge');
    var headerAdd = document.getElementById('qoHeaderAddBtn');
    var addMore = document.getElementById('qoAddMoreProdBtn');
    if (badgeEl) {
        badgeEl.textContent = String(_qoState.items.length);
        badgeEl.style.display = _qoState.items.length > 0 ? 'inline-flex' : 'none';
    }
    if (headerAdd) headerAdd.style.display = _qoState.items.length > 0 ? 'inline-flex' : 'none';
    if (addMore && _qoState.items.length > 0) {
        var box = document.getElementById('qoProdSearchRow');
        addMore.style.display = box && box.style.display === 'flex' ? 'none' : 'inline-flex';
    } else if (addMore) {
        addMore.style.display = 'none';
    }

    if (!listEl) {
        calculateQoProfit();
        return;
    }
    if (_qoState.items.length === 0) {
        listEl.innerHTML = '';
        calculateQoProfit();
        return;
    }

    listEl.innerHTML = _qoState.items
        .map(function (it, idx) {
            var p = it.product;
            var v = it.selectedVariant;
            var vars = it.variants || [];
            var cost = qoProductCost(p, v);
            var mrp = qoProductMrp(p, v);
            var imgSrc = safeQoImg((v && v.image) || p.image || p.primary_image);
            var skuText = (v && v.sku) || p.sku || '';
            var maxStock = getQoItemMaxStock(it);
            var stockCls = maxStock <= 0 ? 'is-oos' : maxStock <= 5 ? 'is-low' : '';
            var stockTxt = maxStock <= 0 ? 'Out of Stock' : maxStock <= 5 ? 'Low: ' + maxStock : maxStock + ' in stock';
            var hexMap = (p && p.color_hex_map && typeof p.color_hex_map === 'object') ? p.color_hex_map : {};

            // Collect unique colours & sizes with real variant photos!
            var colors = [];
            var sizes = [];
            if (vars.length > 0) {
                vars.forEach(function (vr) {
                    var cn = String(vr.color_name || vr.color || '').trim();
                    var sn = String(vr.size_name || vr.size || '').trim();
                    if (cn && colors.indexOf(cn) === -1) colors.push(cn);
                    if (sn && sizes.indexOf(sn) === -1) sizes.push(sn);
                });
            } else {
                (Array.isArray(p.colors) ? p.colors : []).forEach(function (cn) {
                    var s = String(cn || '').trim();
                    if (s && colors.indexOf(s) === -1) colors.push(s);
                });
                (Array.isArray(p.sizes) ? p.sizes : []).forEach(function (sn) {
                    var s = String(sn || '').trim();
                    if (s && sizes.indexOf(s) === -1) sizes.push(s);
                });
            }

            var swatchesHtml = '';
            if (colors.length > 0) {
                swatchesHtml =
                    '<div class="ws-qo-var-label"><span>Colour Photo</span><strong class="' + (it.selectedColor ? '' : 'is-pick-hint') + '">' + _dtEscB2b(it.selectedColor || 'Tap to select colour') + '</strong></div>' +
                    '<div class="ws-qo-photo-swatches">' +
                    colors
                        .map(function (cName) {
                            var matchVars = vars.filter(function (vr) {
                                return String(vr.color_name || vr.color || '').trim().toLowerCase() === cName.toLowerCase();
                            });
                            var anyStock = vars.length === 0 || matchVars.some(function (vr) { return (parseInt(vr.stock_qty, 10) || 0) > 0; });
                            var varWithImg = matchVars.find(function (vr) { return hasRealQoImg(vr.image); });
                            var photoUrl = varWithImg ? safeQoImg(varWithImg.image) : '';
                            var hex = (matchVars[0] && matchVars[0].color_hex) || hexMap[cName] || '#d4af37';
                            var safeHex = /^#[0-9a-f]{3,8}$/i.test(String(hex)) ? hex : '#d4af37';
                            var active = String(it.selectedColor || '').toLowerCase() === cName.toLowerCase();
                            var visual = photoUrl
                                ? '<img src="' + _dtEscB2b(photoUrl) + '" alt="' + _dtEscB2b(cName) + '" loading="lazy" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';">'
                                : '<span class="ws-qo-photo-swatch-fallback" style="background:' + _dtEscB2b(safeHex) + ';"></span>';
                            return (
                                '<button type="button" class="ws-qo-photo-swatch' + (active ? ' active' : '') + '"' +
                                ' data-qo-uid="' + it.uid + '" data-qo-color="' + _dtEscB2b(cName) + '"' +
                                (!anyStock ? ' disabled title="Out of stock"' : ' title="' + _dtEscB2b(cName) + '"') + '>' +
                                visual +
                                (!anyStock ? '<span class="ws-qo-oos-tag">OUT</span>' : '') +
                                '<span class="ws-qo-photo-swatch-name">' + _dtEscB2b(cName) + '</span>' +
                                '</button>'
                            );
                        })
                        .join('') +
                    '</div>';
            }

            var sizesHtml = '';
            if (sizes.length > 0) {
                sizesHtml =
                    '<div class="ws-qo-var-label" style="margin-top:6px;"><span>Size</span><strong class="' + (it.selectedSize ? '' : 'is-pick-hint') + '">' + _dtEscB2b(it.selectedSize || 'Tap to select size') + '</strong></div>' +
                    '<div class="ws-qo-size-row">' +
                    sizes
                        .map(function (sName) {
                            var matchVars = vars.filter(function (vr) {
                                var vs = String(vr.size_name || vr.size || '').trim().toLowerCase();
                                var vc = String(vr.color_name || vr.color || '').trim().toLowerCase();
                                return vs === sName.toLowerCase() && (!it.selectedColor || colors.length === 0 || vc === it.selectedColor.toLowerCase());
                            });
                            var anyStock = vars.length === 0 || matchVars.some(function (vr) { return (parseInt(vr.stock_qty, 10) || 0) > 0; });
                            var active = String(it.selectedSize || '').toLowerCase() === sName.toLowerCase();
                            return (
                                '<button type="button" class="ws-qo-size-pill' + (active ? ' active' : '') + '"' +
                                ' data-qo-uid="' + it.uid + '" data-qo-size="' + _dtEscB2b(sName) + '"' +
                                (!anyStock ? ' disabled' : '') + '>' + _dtEscB2b(sName) + '</button>'
                            );
                        })
                        .join('') +
                    '</div>';
            }

            var sellNum = it.sellPrice !== '' ? Number(it.sellPrice) || 0 : 0;
            var lineTotal = sellNum > 0 ? it.qty * sellNum : 0;
            var lineProfit = sellNum > 0 ? it.qty * (sellNum - cost) : 0;
            var pBarCls = sellNum <= 0 ? '' : (cost > 0 && sellNum < cost ? 'is-loss' : 'is-pos');
            var pBarHtml =
                sellNum <= 0
                    ? '<span>Enter customer sell price</span><span>Total: ₹0</span>'
                    : cost > 0 && sellNum < cost
                      ? '<span>Loss: -₹' + Math.abs(lineProfit).toLocaleString('en-IN') + '</span><span>Total: ₹' + lineTotal.toLocaleString('en-IN') + '</span>'
                      : '<span>Profit: ₹' + lineProfit.toLocaleString('en-IN') + '</span><span>Total: ₹' + lineTotal.toLocaleString('en-IN') + '</span>';

            return (
                '<div class="ws-qo-item-card" data-qo-item="' + it.uid + '">' +
                '<div class="ws-qo-item-top">' +
                '<div class="ws-qo-item-main">' +
                '<img src="' + _dtEscB2b(imgSrc) + '" alt="' + _dtEscB2b(p.name || '') + '" class="ws-qo-item-photo" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';">' +
                '<div style="min-width:0;flex:1;">' +
                '<div class="ws-qo-prod-name-row"><span class="ws-qo-item-idx">#' + (idx + 1) + '</span>' +
                '<span class="ws-qo-prod-name">' + _dtEscB2b(p.name || p.title || 'Product') + '</span></div>' +
                '<div class="ws-qo-prod-pricing-snippet">' +
                (skuText ? 'SKU: <strong>' + _dtEscB2b(skuText) + '</strong> &bull; ' : '') +
                'MRP: <strong>' + (mrp > 0 ? '₹' + mrp.toLocaleString('en-IN') : 'N/A') + '</strong></div>' +
                '<div class="ws-qo-stock-meta"><span class="ws-qo-stock-badge ' + stockCls + '">' + _dtEscB2b(stockTxt) + '</span>' +
                (it.selectedColor || it.selectedSize
                    ? '<span class="ws-qo-variant-summary">' + _dtEscB2b([it.selectedColor, it.selectedSize].filter(Boolean).join(' / ')) + '</span>'
                    : '') +
                '</div></div></div>' +
                '<button type="button" class="ws-qo-item-remove" onclick="removeQoItem(' + it.uid + ')" title="Remove item" aria-label="Remove item">&times;</button>' +
                '</div>' +
                (swatchesHtml || sizesHtml ? '<div class="ws-qo-variant-block' + (it.missingVariant ? ' is-missing' : '') + '">' + swatchesHtml + sizesHtml + '</div>' : '') +
                '<div class="ws-qo-item-controls">' +
                '<div><span class="ws-qo-ctrl-lbl">Qty</span>' +
                '<div class="ws-qo-stepper">' +
                '<button type="button" class="ws-qo-step-btn" onclick="stepQoItemQty(' + it.uid + ',-1)" aria-label="Decrease">&minus;</button>' +
                '<input type="number" id="qoItemQty_' + it.uid + '" class="ws-qo-step-input" min="1" value="' + it.qty + '" inputmode="numeric" oninput="setQoItemQty(' + it.uid + ', this.value)">' +
                '<button type="button" class="ws-qo-step-btn" onclick="stepQoItemQty(' + it.uid + ',1)" aria-label="Increase">+</button>' +
                '</div></div>' +
                '<div><span class="ws-qo-ctrl-lbl">Your Cost</span>' +
                '<div class="ws-qo-price-wrap"><span class="ws-qo-rupee">₹</span>' +
                '<input type="number" class="ws-qo-mini-input" value="' + (cost > 0 ? cost : '') + '" readonly placeholder="—"></div></div>' +
                '<div><span class="ws-qo-ctrl-lbl">Sell Price *</span>' +
                '<div class="ws-qo-price-wrap"><span class="ws-qo-rupee">₹</span>' +
                '<input type="number" id="qoItemSell_' + it.uid + '" class="ws-qo-mini-input" min="1" step="1" value="' + _dtEscB2b(it.sellPrice) + '" placeholder="Enter price" oninput="setQoItemSellPrice(' + it.uid + ', this.value)"></div></div>' +
                '</div>' +
                '<div id="qoItemProfit_' + it.uid + '" class="ws-qo-item-profit-bar ' + pBarCls + '">' + pBarHtml + '</div>' +
                '</div>'
            );
        })
        .join('');

    listEl.querySelectorAll('[data-qo-color]').forEach(function (btn) {
        btn.addEventListener('click', function () {
            selectQoItemColor(btn.getAttribute('data-qo-uid'), btn.getAttribute('data-qo-color'));
        });
    });
    listEl.querySelectorAll('[data-qo-size]').forEach(function (btn) {
        btn.addEventListener('click', function () {
            selectQoItemSize(btn.getAttribute('data-qo-uid'), btn.getAttribute('data-qo-size'));
        });
    });

    calculateQoProfit();
}

function selectQoPaymentMethod(method) {
    var m = String(method || 'direct_upi').toLowerCase();
    if (['cod', 'direct_upi', 'razorpay'].indexOf(m) === -1) m = 'direct_upi';
    _qoState.paymentMethod = m;
    var hidden = document.getElementById('qoPaymentMethod');
    if (hidden) hidden.value = m;
    document.querySelectorAll('[data-qo-pay]').forEach(function (btn) {
        var active = btn.getAttribute('data-qo-pay') === m;
        btn.classList.toggle('selected', active);
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
    });
    var submitBtn = document.getElementById('qoSubmitOrderBtn');
    if (submitBtn && !_qoState.submitting) {
        var labelSpan = submitBtn.querySelector('span');
        if (labelSpan) labelSpan.textContent = 'Proceed to Checkout & Pay';
    }
    scheduleQoLiveQuote();
}

function getQoQuoteState() {
    var stateEl = document.getElementById('qoShipState');
    var s = stateEl ? String(stateEl.value || '').trim() : '';
    if (s) return s;
    var custSel = document.getElementById('qoCustomerSelect');
    var cid = Number((custSel && custSel.value) || 0);
    var c = getResellerCustomers().find(function (x) { return Number(x.id) === cid; });
    return c && c.state ? String(c.state).trim() : '';
}

function scheduleQoLiveQuote() {
    if (_qoState.quoteTimer) clearTimeout(_qoState.quoteTimer);
    if (_qoState.items.length === 0) {
        _qoState.quote = null;
        _qoState.quoteSig = '';
        renderQoBillBreakdown();
        return;
    }
    var shipState = getQoQuoteState();
    var reqItems = _qoState.items.map(function (it) {
        return {
            product_id: Number(it.product.id),
            variant_id: it.selectedVariant && it.selectedVariant.id ? Number(it.selectedVariant.id) : null,
            color: String((it.selectedVariant && (it.selectedVariant.color_name || it.selectedVariant.color)) || it.selectedColor || '').trim(),
            size: String((it.selectedVariant && (it.selectedVariant.size_name || it.selectedVariant.size)) || it.selectedSize || '').trim(),
            qty: Math.max(1, Number(it.qty) || 1),
            quantity: Math.max(1, Number(it.qty) || 1),
            lot_type: 'single',
        };
    });
    var sig = JSON.stringify({ items: reqItems, pm: _qoState.paymentMethod, state: shipState });
    if (sig === _qoState.quoteSig && _qoState.quote) {
        renderQoBillBreakdown();
        return;
    }
    var statusEl = document.getElementById('qoQuoteStatus');
    if (statusEl) {
        statusEl.textContent = 'Calculating...';
        statusEl.classList.add('is-loading');
    }
    _qoState.quoteTimer = setTimeout(function () {
        if (typeof fetch !== 'function') return;
        if (_qoState.quoteAbort) {
            try { _qoState.quoteAbort.abort(); } catch (_a) {}
        }
        var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        _qoState.quoteAbort = ctrl;
        var seq = ++_qoState.quoteSeq;
        fetch('/api/cart.php', {
            method: 'POST',
            credentials: 'same-origin',
            signal: ctrl ? ctrl.signal : undefined,
            headers: dtJsonHeaders(),
            body: JSON.stringify({
                action: 'summary',
                items: reqItems,
                payment_method: _qoState.paymentMethod,
                state: shipState,
            }),
        })
            .then(function (r) { return r.ok ? r.json().catch(function () { return null; }) : null; })
            .then(function (q) {
                if (seq !== _qoState.quoteSeq) return;
                if (!q || !q.success || !q.pricing) return;
                _qoState.quote = q.pricing;
                _qoState.quoteSig = sig;
                renderQoBillBreakdown();
                calculateQoProfit();
            })
            .catch(function () {})
            .finally(function () {
                if (seq === _qoState.quoteSeq) {
                    var st = document.getElementById('qoQuoteStatus');
                    if (st) {
                        st.textContent = _qoState.quote ? 'Live D1 pricing' : 'Est. pricing';
                        st.classList.remove('is-loading');
                    }
                    _qoState.quoteAbort = null;
                }
            });
    }, 180);
}

function renderQoBillBreakdown() {
    var itemsWrap = document.getElementById('qoSummaryItems');
    var rowsWrap = document.getElementById('qoBillRows');
    var subEl = document.getElementById('qoSummarySubtotal');
    var shipEl = document.getElementById('qoSummaryShipping');
    var codRow = document.getElementById('qoSummaryCodRow');
    var codEl = document.getElementById('qoSummaryCod');
    var otherRow = document.getElementById('qoSummaryOtherRow');
    var otherEl = document.getElementById('qoSummaryOther');
    var gstLbl = document.getElementById('qoSummaryGstLabel');
    var gstVal = document.getElementById('qoSummaryGstVal');
    var grandEl = document.getElementById('qoSummaryGrandTotal');

    if (_qoState.items.length === 0) {
        if (itemsWrap) itemsWrap.innerHTML = '<div class="ws-qo-bill-empty">Select a product to see live Subtotal, GST &amp; Shipping</div>';
        if (rowsWrap) rowsWrap.style.display = 'none';
        return;
    }

    var localSubtotal = 0;
    if (itemsWrap) {
        itemsWrap.innerHTML = _qoState.items
            .map(function (it) {
                var cost = qoProductCost(it.product, it.selectedVariant);
                var qty = Math.max(1, Number(it.qty) || 1);
                var amt = cost * qty;
                localSubtotal += amt;
                var opt = [it.selectedColor, it.selectedSize].filter(Boolean).join(' / ');
                return (
                    '<div class="ws-qo-bill-item-row">' +
                    '<div class="ws-qo-bill-item-name">' + _dtEscB2b(qty + '× ' + (it.product.name || it.product.title || 'Product')) +
                    (opt ? '<span class="ws-qo-bill-item-sub">' + _dtEscB2b(opt) + '</span>' : '') +
                    '</div>' +
                    '<div class="ws-qo-bill-item-amt">₹' + amt.toLocaleString('en-IN') + '</div></div>'
                );
            })
            .join('');
    } else {
        _qoState.items.forEach(function (it) {
            localSubtotal += qoProductCost(it.product, it.selectedVariant) * Math.max(1, Number(it.qty) || 1);
        });
    }

    if (rowsWrap) rowsWrap.style.display = 'flex';
    var pr = _qoState.quote;
    if (pr) {
        if (subEl) subEl.textContent = '₹' + Number(pr.subtotal != null ? pr.subtotal : localSubtotal).toLocaleString('en-IN');
        var shipFee = Number(pr.shipping_fee || 0);
        if (shipEl) {
            shipEl.textContent = shipFee > 0 ? '₹' + shipFee.toLocaleString('en-IN') : 'FREE';
            shipEl.style.color = shipFee > 0 ? '#1e1b18' : '#047857';
        }
        if (codRow && codEl) {
            var codFee = Number(pr.cod_fee || 0);
            codRow.style.display = codFee > 0 ? 'flex' : 'none';
            codEl.textContent = '₹' + codFee.toLocaleString('en-IN');
        }
        if (otherRow && otherEl) {
            var oth = Number(pr.other_charges || 0);
            otherRow.style.display = oth > 0 ? 'flex' : 'none';
            otherEl.textContent = '₹' + oth.toLocaleString('en-IN');
        }
        if (gstLbl && gstVal) {
            var gR = Number(pr.gst_rate || 0);
            var gA = Number(pr.gst_amount || 0);
            var gType = pr.is_intra_state === false ? 'IGST' : 'CGST+SGST';
            gstLbl.textContent = gR > 0 ? ('GST ' + gR + '% (' + gType + ')') : 'GST & Taxes';
            gstVal.textContent = gA > 0
                ? (pr.gst_mode === 'exclusive' ? ('+₹' + gA.toLocaleString('en-IN')) : ('₹' + gA.toLocaleString('en-IN') + ' (Incl.)'))
                : 'Nil';
        }
        if (grandEl) grandEl.textContent = '₹' + Number(pr.total_amount != null ? pr.total_amount : localSubtotal).toLocaleString('en-IN');
    } else {
        if (subEl) subEl.textContent = '₹' + localSubtotal.toLocaleString('en-IN');
        if (shipEl) {
            shipEl.textContent = 'Calculating...';
            shipEl.style.color = '#78716c';
        }
        if (codRow) codRow.style.display = 'none';
        if (otherRow) otherRow.style.display = 'none';
        if (gstLbl) gstLbl.textContent = 'GST & Taxes';
        if (gstVal) gstVal.textContent = 'Calculating...';
        if (grandEl) grandEl.textContent = '₹' + localSubtotal.toLocaleString('en-IN');
    }
}

function calculateQoProfit() {
    var card = document.getElementById('qoProfitSummaryCard');
    var elProfit = document.getElementById('qoProfitCalculated');
    var elTotal = document.getElementById('qoTotalOrderVal');
    var elPct = document.getElementById('qoMarginPctBadge');
    var elHint = document.getElementById('qoProfitHint');

    renderQoBillBreakdown();
    scheduleQoLiveQuote();

    if (card) card.classList.remove('is-neutral', 'is-loss');

    if (_qoState.items.length === 0) {
        if (card) card.classList.add('is-neutral');
        if (elProfit) elProfit.textContent = '₹0';
        if (elTotal) elTotal.textContent = '₹0';
        if (elPct) elPct.style.display = 'none';
        if (elHint) elHint.textContent = 'Add a product to calculate margin';
        return;
    }

    var totalQty = 0;
    var totalCustBill = 0;
    var totalProfit = 0;
    var pricedCount = 0;
    var costForPriced = 0;

    _qoState.items.forEach(function (it) {
        var q = Math.max(1, Number(it.qty) || 1);
        var cost = qoProductCost(it.product, it.selectedVariant);
        var sell = it.sellPrice !== '' ? Number(it.sellPrice) || 0 : 0;
        totalQty += q;
        if (sell > 0) {
            pricedCount++;
            totalCustBill += q * sell;
            totalProfit += q * (sell - cost);
            costForPriced += q * cost;
        }
    });

    // If all items are priced and server quote includes extra charges (shipping/COD/exclusive GST), note honestly
    var liveGrand = _qoState.quote && _qoState.quote.total_amount != null ? Number(_qoState.quote.total_amount) : 0;
    if (pricedCount === 0) {
        if (card) card.classList.add('is-neutral');
        if (elProfit) elProfit.textContent = '₹0';
        if (elTotal) elTotal.textContent = '₹0';
        if (elPct) elPct.style.display = 'none';
        if (elHint) elHint.textContent = 'Enter customer sell price to calculate margin';
        return;
    }

    if (elTotal) elTotal.textContent = '₹' + totalCustBill.toLocaleString('en-IN');

    if (totalProfit < 0) {
        if (card) card.classList.add('is-loss');
        if (elProfit) elProfit.textContent = '-₹' + Math.abs(totalProfit).toLocaleString('en-IN');
        if (elPct) elPct.style.display = 'none';
        if (elHint) elHint.textContent = 'Below your total cost — please check sell prices';
    } else {
        var pct = costForPriced > 0 ? Math.round((totalProfit / costForPriced) * 100) : 0;
        if (elProfit) elProfit.textContent = '₹' + totalProfit.toLocaleString('en-IN');
        if (elPct) {
            if (pct > 0) {
                elPct.style.display = 'inline-flex';
                elPct.textContent = '+' + pct + '%';
            } else {
                elPct.style.display = 'none';
            }
        }
        if (elHint) {
            var baseHint =
                pricedCount < _qoState.items.length
                    ? 'Calculated for ' + pricedCount + ' of ' + _qoState.items.length + ' items'
                    : 'Net margin across ' + totalQty + ' pcs (before shipping/COD)';
            if (liveGrand > 0 && pricedCount === _qoState.items.length) {
                var afterBill = totalCustBill - liveGrand;
                if (afterBill !== totalProfit) {
                    baseHint = 'After DT Grand Total (₹' + liveGrand.toLocaleString('en-IN') + '): ' + (afterBill >= 0 ? '₹' + afterBill.toLocaleString('en-IN') : '-₹' + Math.abs(afterBill).toLocaleString('en-IN'));
                }
            }
            elHint.textContent = baseHint;
        }
    }
}

function escResellerHtml(val) {
    return String(val == null ? '' : val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getResellerRepeatProduct(cust, origOrderId) {
    var prods = getQoCatalogProducts();
    if (origOrderId && origOrderId !== 'PREV') {
        var ordMatch = (window.allOrders || []).find(function (o) {
            return o && (String(o.order_number || '') === String(origOrderId) || String(o.id || '') === String(origOrderId));
        });
        if (ordMatch && Array.isArray(ordMatch.items) && ordMatch.items.length > 0) {
            var itPid = Number(ordMatch.items[0].product_id || ordMatch.items[0].id || 0);
            var matched = prods.find(function (p) { return Number(p.id) === itPid; });
            if (matched) return { product: matched, matchedFromOrder: true, orderNumber: ordMatch.order_number || origOrderId };
        }
    }
    if (cust && Number(cust.lastProductId || 0) > 0) {
        var lastP = prods.find(function (p) { return Number(p.id) === Number(cust.lastProductId); });
        if (lastP) return { product: lastP, matchedFromOrder: true, orderNumber: cust.lastOrderNumber || '' };
    }
    return { product: prods[0] || null, matchedFromOrder: false, orderNumber: '' };
}

function collectQoValidatedPayload() {
    if (_qoState.items.length === 0) {
        return { ok: false, message: 'Please add at least one product to the order.' };
    }
    var reqItems = [];
    var totalQty = 0;
    var totalDtCost = 0;
    var totalCustSell = 0;
    for (var i = 0; i < _qoState.items.length; i++) {
        var it = _qoState.items[i];
        var p = it.product;
        var v = it.selectedVariant;
        var label = '#' + (i + 1) + ' ' + (p.name || 'Product');
        var vOpts = getQoUniqueOptions(p, it.variants);
        if (vOpts.colors.length > 0 && !it.selectedColor) {
            it.missingVariant = true;
            return { ok: false, missingUid: it.uid, message: 'Please select a colour for ' + label + '.' };
        }
        if (vOpts.sizes.length > 0 && !it.selectedSize) {
            it.missingVariant = true;
            return { ok: false, missingUid: it.uid, message: 'Please select a size for ' + label + '.' };
        }
        if (it.variants.length > 0 && !v) {
            it.missingVariant = true;
            return { ok: false, missingUid: it.uid, message: 'Please select a colour/size for ' + label + '.' };
        }
        var maxS = getQoItemMaxStock(it);
        if (maxS <= 0) {
            return { ok: false, message: label + ' selected option is out of stock.' };
        }
        var qty = Math.max(getQoMinQty(p), Math.floor(Number(it.qty) || 1));
        if (qty > maxS) {
            return { ok: false, message: 'Only ' + maxS + ' pcs in stock for ' + label + '.' };
        }
        var sell = it.sellPrice !== '' ? Number(it.sellPrice) || 0 : 0;
        if (sell <= 0) {
            return { ok: false, message: 'Please enter Customer Sell Price for ' + label + '.' };
        }
        var cost = qoProductCost(p, v);
        totalQty += qty;
        totalDtCost += qty * cost;
        totalCustSell += qty * sell;
        reqItems.push({
            product_id: Number(p.id),
            variant_id: v && v.id ? Number(v.id) : undefined,
            color: String((v && (v.color_name || v.color)) || it.selectedColor || '').trim() || undefined,
            size: String((v && (v.size_name || v.size)) || it.selectedSize || '').trim() || undefined,
            sku: String((v && v.sku) || p.sku || '').trim(),
            name: p.name || p.title || 'Product',
            image: safeQoImg((v && v.image) || p.image || p.primary_image),
            quantity: qty,
            quoted_unit_price: cost > 0 ? cost : undefined,
            sell_price: sell,
            cost_price: cost,
        });
    }
    return {
        ok: true,
        items: reqItems,
        totalQty: totalQty,
        totalDtCost: totalDtCost,
        totalCustSell: totalCustSell,
        totalProfit: totalCustSell - totalDtCost,
    };
}

function routeQoItemsToOnlineCheckout(payload, c, shipAddress, shipCity, shipState, shipPincode) {
    payload.items.forEach(function (it) {
        var prodPayload = {
            id: it.product_id,
            product_id: it.product_id,
            variant_id: it.variant_id || null,
            sku: it.sku,
            name: it.name,
            title: it.name,
            image: it.image,
            price: it.cost_price,
            effective_price: it.cost_price,
            color: it.color || 'Standard',
            size: it.size || 'Free Size',
            selling_type: 'single_piece',
            product_type: 'single_piece',
        };
        if (typeof window.dtAddToCart === 'function') {
            window.dtAddToCart(prodPayload, {
                qty: it.quantity,
                variant_id: it.variant_id || null,
                color: it.color || 'Standard',
                size: it.size || 'Free Size',
                sku: it.sku,
                image: it.image,
                lot_type: 'single',
                openDrawer: false,
            });
        } else if (typeof window.addToCart === 'function') {
            window.addToCart(prodPayload, it.size || 'Free Size', it.color || 'Standard', it.quantity);
        }
    });
    if (typeof updateWholesaleCartBadge === 'function') updateWholesaleCartBadge();
    closeResellerQuickOrderDrawer();
    if (typeof window.openCheckoutModal !== 'function') {
        window.location.href = '/checkout.php';
        return;
    }
    window.openCheckoutModal();
    setTimeout(function () {
        var manualForm = document.getElementById('coManualAddressForm');
        if (manualForm && manualForm.style.display === 'none' && typeof window.coToggleNewAddress === 'function') {
            window.coToggleNewAddress();
        }
        var setVal = function (id, val) {
            var el = document.getElementById(id);
            if (el && val) {
                el.value = String(val);
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            }
        };
        setVal('coFullName', c.name || '');
        setVal('coWhatsApp', String(c.mobile || c.phone || '').replace(/\D+/g, '').slice(-10));
        setVal('coEmail', c.email || '');
        setVal('coAddress', shipAddress || c.address || '');
        setVal('coCity', shipCity || c.city || '');
        setVal('coState', shipState || c.state || '');
        setVal('coPincode', shipPincode || c.pincode || '');
        if (typeof window.selectPaymentMethod === 'function') {
            window.selectPaymentMethod('razorpay');
        }
    }, 80);
}

function renderQoSuccessPanel(info) {
    var panel = document.getElementById('qoSuccessPanel');
    if (!panel) return;
    _qoState.lastOrder = info;
    var payLabel = info.payment_method === 'direct_upi' ? 'Direct UPI (Pending UTR)' : 'Cash on Delivery (COD)';
    var itemsSummary = (info.items || [])
        .map(function (it) {
            var v = [it.color, it.size].filter(Boolean).join(' / ');
            return _dtEscB2b(it.quantity + '× ' + it.name + (v ? ' (' + v + ')' : ''));
        })
        .join('<br>');
    panel.innerHTML =
        '<div class="ws-qo-success-icon">&#10003;</div>' +
        '<h4 class="ws-qo-success-title">Order Created Successfully!</h4>' +
        '<div style="font-size:0.78rem; color:#57534e;">Saved live to database for ' + _dtEscB2b(info.customer_name) + '</div>' +
        '<div class="ws-qo-success-orderno"><span>#' + _dtEscB2b(info.order_number) + '</span>' +
        '<button type="button" onclick="copyQoOrderNumber()" style="border:none;background:#1e1b18;color:#ffdb7c;border-radius:999px;padding:2px 8px;font-size:0.65rem;font-weight:800;cursor:pointer;">Copy</button></div>' +
        '<div class="ws-qo-success-grid">' +
        '<div style="grid-column:1/-1;">Items (' + Number(info.total_qty || 1) + ' pcs)<strong>' + itemsSummary + '</strong></div>' +
        '<div>DT Bill Total<strong>₹' + Number(info.order_total || 0).toLocaleString('en-IN') + '</strong></div>' +
        '<div>Est. Your Profit<strong style="color:#047857;">₹' + Number(info.profit || 0).toLocaleString('en-IN') + '</strong></div>' +
        '<div style="grid-column:1/-1;">Payment Mode<strong>' + _dtEscB2b(payLabel) + '</strong></div></div>' +
        (info.payment_method === 'direct_upi'
            ? '<div style="font-size:0.72rem;background:#fffbeb;border:1px solid #fde68a;color:#92400e;border-radius:8px;padding:8px 10px;margin-bottom:10px;">Tap <strong>Track / Pay Order</strong> to complete Direct UPI payment or submit UTR.</div>'
            : '') +
        '<div class="ws-qo-success-actions">' +
        '<button type="button" class="ws-qo-act-wa" onclick="sendQoOrderWhatsApp()">WhatsApp Customer</button>' +
        '<a class="ws-qo-act-track" href="/track.php?order=' + encodeURIComponent(info.order_number) + '" target="_blank" rel="noopener">Track / Pay Order</a>' +
        '<button type="button" class="ws-btn-luxury-cancel" onclick="resetQoForNewOrder()">+ New Order</button>' +
        '<button type="button" class="ws-btn-luxury-save ws-qo-btn-confirm" onclick="closeResellerQuickOrderDrawer()">Done</button>' +
        '</div>';
    setQoFormVisibility(true);
}

function resetQoForNewOrder() {
    openResellerQuickOrderDrawer();
}

function copyQoOrderNumber() {
    var num = _qoState.lastOrder && _qoState.lastOrder.order_number;
    if (!num) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(num).then(function () {
            showWsToast('Copied Order #' + num);
        }).catch(function () {
            showWsToast('Order #' + num);
        });
    } else {
        showWsToast('Order #' + num);
    }
}

function sendQoOrderWhatsApp() {
    var info = _qoState.lastOrder;
    if (!info) return;
    var phone = String(info.customer_phone || '').replace(/\D+/g, '').slice(-10);
    if (phone.length < 10) {
        showWsToast('No valid mobile number for this customer.', 'error');
        return;
    }
    var lines = (info.items || []).map(function (it) {
        var v = [it.color, it.size].filter(Boolean).join(' / ');
        return '• ' + it.quantity + '× ' + it.name + (v ? ' (' + v + ')' : '');
    }).join('\n');
    var text =
        'Namaste ' + info.customer_name + '!\n' +
        'Your order *#' + info.order_number + '* has been confirmed.\n\n' +
        lines + '\n\n' +
        '*Total:* ₹' + Number(info.customer_total || info.order_total || 0).toLocaleString('en-IN') + '\n' +
        '*Payment:* ' + (info.payment_method === 'direct_upi' ? 'Direct UPI' : 'Cash on Delivery (COD)') + '\n' +
        '*Track:* ' + window.location.origin + '/track.php?order=' + encodeURIComponent(info.order_number);
    window.open('https://api.whatsapp.com/send?phone=91' + phone + '&text=' + encodeURIComponent(text), '_blank', 'noopener,noreferrer');
}

// Wave 171: Reuse the EXACT REAL Checkout Module (#checkoutBackdrop + dt-shared-checkout-modal.js)
// Zero duplicate payment code! Customer, Retailer, Wholesaler & Reseller Quick Order ALL share ONE real Checkout!
async function handleQuickOrderSubmit(skipLossConfirm) {
    if (_qoState.submitting) return;
    var custSel = document.getElementById('qoCustomerSelect');
    var addrEl = document.getElementById('qoShippingAddress');
    var cityEl = document.getElementById('qoShipCity');
    var stateEl = document.getElementById('qoShipState');
    var pinEl = document.getElementById('qoShipPincode');
    var noteEl = document.getElementById('qoOrderNote');

    var custId = Number((custSel && custSel.value) || 0);
    var customers = getResellerCustomers();
    var c = customers.find(function (x) { return Number(x.id) === custId; });
    if (!c) {
        showWsToast('Please select a valid customer first.', 'error');
        return;
    }
    var phoneDigits = String(c.mobile || c.phone || '').replace(/\D+/g, '');
    if (phoneDigits.length < 10) {
        showWsToast('Customer must have a valid 10-digit mobile number.', 'error');
        return;
    }
    var payload = collectQoValidatedPayload();
    if (!payload.ok) {
        if (payload.missingUid) {
            renderQoItemsList();
            var badCard = document.querySelector('[data-qo-item="' + payload.missingUid + '"] .ws-qo-variant-block');
            if (badCard && typeof badCard.scrollIntoView === 'function') {
                badCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }
        showWsToast(payload.message, 'error');
        return;
    }

    var shipAddress = String((addrEl && addrEl.value) || '').trim() || String(c.address || '').trim();
    var shipCity = String((cityEl && cityEl.value) || '').trim() || String(c.city || '').trim();
    var shipState = String((stateEl && stateEl.value) || '').trim() || String(c.state || '').trim();
    var shipPincode = String((pinEl && pinEl.value) || '').replace(/\D+/g, '').slice(0, 6) || String(c.pincode || '').trim();
    if (!shipAddress) {
        showWsToast('Please enter the delivery street address.', 'error');
        toggleQoAddressEditor(true);
        if (addrEl) addrEl.focus();
        return;
    }

    if (!skipLossConfirm && payload.totalDtCost > 0 && payload.totalProfit < 0) {
        var msg = 'Total sell price (₹' + payload.totalCustSell.toLocaleString('en-IN') + ') is below your cost (₹' + payload.totalDtCost.toLocaleString('en-IN') + '). Continue to checkout anyway?';
        if (typeof window.dtShowConfirmModal === 'function') {
            window.dtShowConfirmModal(msg, function () { handleQuickOrderSubmit(true); }, {
                title: 'Below Cost Warning',
                okText: 'Continue',
            });
            return;
        }
    }

    var userNote = String((noteEl && noteEl.value) || '').trim();
    var combinedNotes = [
        'Reseller Quick Order (' + payload.items.length + ' items, Sell: ₹' + payload.totalCustSell + ', Est. Margin: ₹' + Math.max(0, payload.totalProfit) + ')',
        userNote,
    ].filter(Boolean).join(' | ');

    var checkoutItems = payload.items.map(function (it) {
        return {
            id: it.product_id,
            product_id: it.product_id,
            variant_id: it.variant_id || null,
            sku: it.sku || '',
            name: it.name || 'Product',
            title: it.name || 'Product',
            image: it.image || '/assets/images/no-image.svg',
            color: it.color || 'Standard',
            size: it.size || 'Free Size',
            price: Number(it.cost_price || 0),
            effective_price: Number(it.cost_price || 0),
            qty: Number(it.quantity || 1),
            quantity: Number(it.quantity || 1),
            selling_type: 'single_piece',
            product_type: 'single_piece',
            lot_type: 'single',
        };
    });

    if (typeof window.openCheckout !== 'function') {
        showWsToast('Checkout module is still loading. Please try again in a second.', 'error');
        return;
    }

    closeResellerQuickOrderDrawer();
    window.openCheckout({
        items: checkoutItems,
        customer: {
            name: c.name || 'Reseller Customer',
            phone: phoneDigits.slice(-10),
            email: c.email || '',
            address: shipAddress,
            city: shipCity,
            state: shipState,
            pincode: shipPincode,
        },
        note: combinedNotes,
        skipCartClear: true,
        skipSaveAddress: true,
        onComplete: function (orderNum) {
            c.lastOrder = dtLocalTodayStr();
            c.lastProductId = payload.items[0].product_id;
            c.lastOrderNumber = orderNum;
            if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                Promise.resolve(window.DT_B2B.refreshDashboardLive('reseller', { quiet: true })).catch(function () {});
            } else {
                saveResellerCustomers(customers, c);
            }
        },
    });
}

// 11. Repeat Order Modal Flow
function openRepeatOrderModal(custId, origOrderId) {
    var customers = getResellerCustomers();
    var c = customers.find(function (x) {
        return Number(x.id) === Number(custId);
    });
    if (!c) return;

    var modal = document.getElementById('resellerRepeatOrderModal');
    var custIdEl = document.getElementById('repeatCustId');
    var origIdEl = document.getElementById('repeatOrigOrderId');
    var detailsBox = document.getElementById('repeatOrderDetailsBox');
    var addr = document.getElementById('repeatOrderAddress');
    var qty = document.getElementById('repeatOrderQty');

    if (custIdEl) custIdEl.value = c.id;
    if (origIdEl) origIdEl.value = origOrderId || c.lastOrderNumber || 'PREV';
    if (addr) addr.value = [c.address, c.city, c.state].filter(Boolean).join(', ') + (c.pincode ? ' - ' + c.pincode : '');
    if (qty) qty.value = 1;

    var rp = getResellerRepeatProduct(c, origOrderId || c.lastOrderNumber || '');
    var prodLabel = rp.product
        ? escResellerHtml(rp.product.name || rp.product.title || 'Product') +
          (rp.matchedFromOrder ? ' (Last Order' + (rp.orderNumber ? ' #' + escResellerHtml(rp.orderNumber) : '') + ')' : ' (Default Catalog Item)')
        : 'No single-piece product available';

    if (detailsBox) {
        detailsBox.innerHTML =
            '<div style="font-weight:800; font-size:0.84rem; color:var(--ws-text-main);">Customer: ' +
            escResellerHtml(c.name || '') +
            ' (' +
            escResellerHtml(c.mobile || '') +
            ')</div>' +
            '<div style="font-size:0.75rem; color:var(--ws-gold-primary); font-weight:700; margin-top:3px;">' +
            prodLabel +
            '</div>';
    }

    recalcRepeatOrderTotal();
    if (modal) modal.classList.add('active');
}

function closeRepeatOrderModal() {
    var modal = document.getElementById('resellerRepeatOrderModal');
    if (modal) modal.classList.remove('active');
}

function recalcRepeatOrderTotal() {
    var qtyEl = document.getElementById('repeatOrderQty');
    var custIdEl = document.getElementById('repeatCustId');
    var origIdEl = document.getElementById('repeatOrigOrderId');
    var qty = Math.max(1, Math.floor(Number((qtyEl && qtyEl.value) || 1)));
    var custId = Number((custIdEl && custIdEl.value) || 0);
    var c = getResellerCustomers().find(function (x) { return Number(x.id) === custId; }) || null;
    var baseProd = getResellerRepeatProduct(c, (origIdEl && origIdEl.value) || '').product;
    var unitPrice = baseProd
        ? Number(baseProd.effective_price ?? baseProd.price ?? baseProd.reseller_price ?? baseProd.wholesale_price ?? 0)
        : 0;
    var total = qty * unitPrice;
    var el = document.getElementById('repeatOrderEstimatedTotal');
    if (el) el.textContent = total > 0 ? '₹' + total.toLocaleString('en-IN') : 'Price on Quote';
}

async function handleRepeatOrderConfirm() {
    var custIdEl = document.getElementById('repeatCustId');
    var origIdEl = document.getElementById('repeatOrigOrderId');
    var qtyEl = document.getElementById('repeatOrderQty');
    var addrEl = document.getElementById('repeatOrderAddress');
    var btn = document.querySelector('#resellerRepeatOrderModal button[type="submit"]');

    var custId = Number((custIdEl && custIdEl.value) || 0);
    var origOrderId = String((origIdEl && origIdEl.value) || '').trim();
    var qty = Math.max(1, Math.floor(Number((qtyEl && qtyEl.value) || 1)));
    var shipAddress = String((addrEl && addrEl.value) || '').trim();

    var customers = getResellerCustomers();
    var c = customers.find(function (x) {
        return Number(x.id) === custId;
    });
    if (!c) {
        showWsToast('Customer record not found.', 'error');
        return;
    }
    var baseProd = getResellerRepeatProduct(c, origOrderId).product;
    if (!baseProd || !Number(baseProd.id || baseProd.product_id || 0)) {
        showWsToast('No purchasable product available to repeat.', 'error');
        return;
    }
    var phoneDigits = String(c.mobile || c.phone || '').replace(/\D+/g, '');
    if (phoneDigits.length < 10) {
        showWsToast('Customer must have a valid 10-digit mobile number.', 'error');
        return;
    }
    var unitPrice = Number(baseProd.effective_price ?? baseProd.price ?? baseProd.reseller_price ?? baseProd.wholesale_price ?? 0);
    var marginPerPc = Number(baseProd.reseller_margin ?? Math.max(0, Number(baseProd.retail_price || 0) - unitPrice));

    if (btn) {
        btn.disabled = true;
        btn.dataset.origText = btn.textContent || 'Confirm Repeat Order';
        btn.textContent = 'Placing Order...';
    }
    try {
        var pid = Number(baseProd.id || baseProd.product_id);
        var idempKey = 'rrp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
        var res = await fetch('/api/orders.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: dtJsonHeaders(),
            body: JSON.stringify({
                customer_name: c.name || 'Reseller Customer',
                customer_phone: phoneDigits.slice(-10),
                customer_email: c.email || '',
                shipping_address: shipAddress || [c.address, c.city, c.state, c.pincode].filter(Boolean).join(', '),
                city: c.city || '',
                state: c.state || '',
                pincode: c.pincode || '',
                payment_method: 'cod',
                notes: 'Reseller CRM Repeat Order' + (origOrderId && origOrderId !== 'PREV' ? ' (Ref: ' + origOrderId + ')' : ''),
                items: [{ product_id: pid, quantity: qty }],
                idempotency_key: idempKey,
                csrf_token: dtGetCsrfToken(),
            }),
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok || !data.success || !data.order_number) {
            showWsToast((data && data.message) || 'Could not place repeat order. Please retry.', 'error');
            return;
        }
        var total = Number((data.order && data.order.total_amount) || qty * unitPrice);
        var profit = qty * Math.max(0, marginPerPc);
        c.totalOrders = (Number(c.totalOrders) || 0) + 1;
        c.totalPurchase = (Number(c.totalPurchase) || 0) + total;
        c.totalProfit = (Number(c.totalProfit) || 0) + profit;
        c.lastOrder = new Date().toISOString().split('T')[0];
        c.lastProductId = pid;
        c.lastOrderNumber = data.order_number;
        saveResellerCustomers(customers, c);
        closeRepeatOrderModal();
        showWsToast('Repeat Order #' + data.order_number + ' placed! Processing in D1.');
    } catch (_err) {
        showWsToast('Network error while placing repeat order.', 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            if (btn.dataset.origText) btn.textContent = btn.dataset.origText;
        }
    }
}

// 12. Notes Engine
function openAddNoteModal(custId) {
    var modal = document.getElementById('resellerAddNoteModal');
    var formCustId = document.getElementById('noteFormCustomerId');
    var formText = document.getElementById('noteFormText');
    if (formCustId) formCustId.value = custId;
    if (formText) formText.value = '';
    if (modal) modal.classList.add('active');
}

function closeAddNoteModal() {
    var modal = document.getElementById('resellerAddNoteModal');
    if (modal) modal.classList.remove('active');
}

function handleSaveNoteSubmit() {
    var custId = Number(document.getElementById('noteFormCustomerId').value);
    var text = document.getElementById('noteFormText').value.trim();

    var customers = getResellerCustomers();
    var c = customers.find(function (x) {
        return String(x.id) === String(custId);
    });
    if (c) {
        if (!c.notes) c.notes = [];
        c.notes.unshift({
            id: Date.now(),
            text: text,
            date: new Date().toLocaleString(),
            creator: window.b2bProfile && window.b2bProfile.name ? window.b2bProfile.name : 'Reseller Partner',
        });
        saveResellerCustomers(customers, c);
        if (currentActiveProfileCustomer && String(currentActiveProfileCustomer.id) === String(custId)) {
            renderProfileNotesTab(c);
            renderProfileTimelineTab(c);
        }
    }

    closeAddNoteModal();
    showWsToast('Note saved successfully!');
}

// 13. Schedule Follow-up Modal & Actions
function openScheduleFollowupModal(prefillCustId) {
    var modal = document.getElementById('resellerScheduleFollowupModal');
    var custSelect = document.getElementById('followupFormCustomer');
    var dateEl = document.getElementById('followupFormDate');
    var timeEl = document.getElementById('followupFormTime');
    var noteEl = document.getElementById('followupFormNote');
    var statusEl = document.getElementById('followupFormStatus');

    var customers = getResellerCustomers();
    if (custSelect) {
        custSelect.innerHTML =
            '<option value="">-- Choose Buyer Profile --</option>' +
            customers
                .map(function (c) {
                    var metaParts = [c.mobile, c.city].filter(Boolean).map(_dtEscB2b).join(' &bull; ');
                    return (
                        '<option value="' +
                        _dtEscB2b(c.id) +
                        '" ' +
                        (String(c.id) === String(prefillCustId) ? 'selected' : '') +
                        '>' +
                        _dtEscB2b(c.name) +
                        (metaParts ? ' (' + metaParts + ')' : '') +
                        '</option>'
                    );
                })
                .join('');
    }

    if (dateEl) {
        var tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        dateEl.value = tomorrow.toISOString().split('T')[0];
    }
    if (timeEl) timeEl.value = '11:00';
    if (noteEl) {
        noteEl.value = '';
        if (typeof handleSmartInputChange === 'function') handleSmartInputChange(noteEl);
    }
    if (statusEl) statusEl.value = 'Pending';

    if (modal) modal.classList.add('active');
}

function closeScheduleFollowupModal() {
    var modal = document.getElementById('resellerScheduleFollowupModal');
    if (modal) modal.classList.remove('active');
}

function setFollowupDatePreset(presetKey) {
    var dateEl = document.getElementById('followupFormDate');
    if (!dateEl) return;
    var target = new Date();
    if (presetKey === 'today') {
        // today
    } else if (presetKey === 'tomorrow') {
        target.setDate(target.getDate() + 1);
    } else if (presetKey === '3days') {
        target.setDate(target.getDate() + 3);
    } else if (presetKey === 'nextweek') {
        target.setDate(target.getDate() + 7);
    }
    dateEl.value = target.toISOString().split('T')[0];
    showWsToast('Set follow-up date: ' + target.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }));
}

function insertFollowupTaskPrompt(promptText) {
    var noteEl = document.getElementById('followupFormNote');
    if (!noteEl) return;
    noteEl.value = promptText;
    if (typeof handleSmartInputChange === 'function') handleSmartInputChange(noteEl);
    noteEl.focus();
}

function handleSaveFollowupSubmit() {
    var custId = Number(document.getElementById('followupFormCustomer').value);
    var date = document.getElementById('followupFormDate').value;
    var time = document.getElementById('followupFormTime').value || '11:00';
    var note = document.getElementById('followupFormNote').value.trim();
    var status = document.getElementById('followupFormStatus').value || 'Pending';

    if (!custId) {
        showWsToast('Please select a customer.', 'error');
        return;
    }
    if (!date) {
        showWsToast('Please choose a follow-up date.', 'error');
        return;
    }
    if (!note) {
        showWsToast('Please describe the follow-up task note.', 'error');
        return;
    }

    var customers = getResellerCustomers();
    var c = customers.find(function (x) {
        return String(x.id) === String(custId);
    });
    if (c) {
        if (!c.followups) c.followups = [];
        c.followups.unshift({
            id: Date.now(),
            date: date,
            time: time,
            note: note,
            status: status,
        });
        saveResellerCustomers(customers, c);
    }

    closeScheduleFollowupModal();
    renderFollowupsTable();
    if (currentActiveProfileCustomer && c && String(currentActiveProfileCustomer.id) === String(c.id)) {
        renderProfileFollowupsTab(c);
        renderProfileTimelineTab(c);
    }
    showWsToast('Follow-up task scheduled for ' + (c ? c.name : 'Customer') + '!');
}

function markFollowupCompleted(custId, fId) {
    var customers = getResellerCustomers();
    var c = customers.find(function (x) {
        return String(x.id) === String(custId);
    });
    if (c && c.followups) {
        var f = c.followups.find(function (x) {
            return String(x.id) === String(fId);
        });
        if (f) f.status = 'Completed';
        saveResellerCustomers(customers, c);
        renderFollowupsTable();
        if (currentActiveProfileCustomer && String(currentActiveProfileCustomer.id) === String(c.id)) {
            renderProfileFollowupsTab(c);
            renderProfileTimelineTab(c);
        }
        showWsToast('Follow-up marked as completed!');
    }
}

function deleteFollowupTask(custId, fId) {
    var doDelete = function () {
        var customers = getResellerCustomers();
        var c = customers.find(function (x) {
            return String(x.id) === String(custId);
        });
        if (c && c.followups) {
            c.followups = c.followups.filter(function (x) {
                return String(x.id) !== String(fId);
            });
            saveResellerCustomers(customers, c);
            renderFollowupsTable();
            if (currentActiveProfileCustomer && String(currentActiveProfileCustomer.id) === String(c.id)) {
                renderProfileFollowupsTab(c);
                renderProfileTimelineTab(c);
            }
            showWsToast('Follow-up reminder removed.');
        }
    };
    if (typeof window.dtShowConfirmModal === 'function') {
        window.dtShowConfirmModal('Are you sure you want to remove this follow-up reminder?', doDelete, {
            title: 'Remove Reminder',
            okText: 'Remove',
        });
    } else {
        doDelete();
    }
}

function sendCustomerWhatsAppFollowup(custId, customTaskNote) {
    var customers = getResellerCustomers();
    var c = customers.find(function (x) {
        return String(x.id) === String(custId);
    });
    if (!c) return;

    var phone = dtNormalizeWaPhone(c.whatsapp || c.mobile);
    if (!phone) {
        showWsToast('WhatsApp number not found for ' + c.name, 'error');
        return;
    }

    var text = 'Namaste ' + c.name + '!\n\nHope you are doing well.';
    if (customTaskNote) {
        text += '\nRegarding our scheduled follow-up: ' + customTaskNote;
    } else {
        text += '\nFollowing up to share our latest festive Paithani & pure silk saree arrivals for your boutique!';
    }
    text +=
        '\n\nFeel free to explore and let me know if you would like me to book your order today!\n— ' +
        (window.b2bProfile && window.b2bProfile.name ? window.b2bProfile.name : 'Your Trusted Partner') +
        " (DT Brand's Reseller)";

    var url = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(text);
    window.open(url, '_blank', 'noopener,noreferrer');
}

// 14. Render Dashboard CRM Widgets
function renderDashboardCrmWidgets() {
    var customers = getResellerCustomers();

    // 1. Follow-ups widget
    var fContainer = document.getElementById('dashFollowupsList');
    if (fContainer) {
        var allFollowups = [];
        customers.forEach(function (c) {
            (c.followups || []).forEach(function (f) {
                if (f.status !== 'Completed') {
                    allFollowups.push({ customer: c, task: f });
                }
            });
        });

        if (allFollowups.length === 0) {
            fContainer.innerHTML =
                '<div style="text-align:center; color:var(--ws-text-muted); font-size:0.75rem; padding:15px;">No pending follow-ups today.</div>';
        } else {
            fContainer.innerHTML = allFollowups
                .map(function (item) {
                    return `
                            <div style="background:#FAF8F4; border:1px solid var(--ws-border); border-radius:8px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center;">
                                <div>
                                    <div style="font-weight:800; font-size:0.78rem;">${_dtEscB2b(item.customer.name)}</div>
                                    <div style="font-size:0.68rem; color:var(--ws-text-muted);">${_dtEscB2b(item.task.note)} &bull; <strong>${_dtEscB2b(item.task.date)}</strong></div>
                                </div>
                                <button class="ws-btn ws-btn-sm" onclick="sendCustomerWhatsAppMessage(${item.customer.id})" style="background:#15803D; color:#FFF; padding:2px 8px; font-size:0.68rem; display:inline-flex; align-items:center; gap:4px;">
                                    <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                    <span>Chat</span>
                                </button>
                            </div>
                        `;
                })
                .join('');
        }
    }

    // 2. Top Customers Leaderboard widget
    renderTopCustomersList('month');

    // 3. Reorder Opportunities widget
    var rContainer = document.getElementById('dashReorderAlertsList');
    if (rContainer) {
        var opps = customers.filter(function (c) {
            return Number(c.totalOrders) >= 2;
        });
        rContainer.innerHTML = opps
            .slice(0, 3)
            .map(function (c) {
                var daysText = 'Ready for reorder follow-up';
                if (c.lastOrder) {
                    var parsedLast = Date.parse(String(c.lastOrder).replace(' ', 'T'));
                    if (!isNaN(parsedLast)) {
                        var daysAgo = Math.max(0, Math.floor((Date.now() - parsedLast) / 86400000));
                        daysText = daysAgo === 0 ? 'Last order was today' : 'Last order was ' + daysAgo + ' day' + (daysAgo === 1 ? '' : 's') + ' ago';
                    }
                }
                return `
                        <div style="background:#FAF8F4; border:1px solid var(--ws-border); border-radius:8px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center;">
                            <div>
                                <div style="font-weight:800; font-size:0.78rem;">${_dtEscB2b(c.name)} &bull; Reorder Cycle ${Number(c.reorderCycleDays) || 30} Days</div>
                                <div style="font-size:0.68rem; color:#B45309; font-weight:700;">${_dtEscB2b(daysText)}</div>
                            </div>
                            <button class="ws-btn ws-btn-primary ws-btn-sm" onclick="openRepeatOrderModal(${Number(c.id) || 0})" style="padding:2px 8px; font-size:0.68rem; display:inline-flex; align-items:center; gap:4px;">
                                <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>
                                <span>Reorder</span>
                            </button>
                        </div>
                    `;
            })
            .join('');
    }
}

function renderTopCustomersList(_period) {
    var container = document.getElementById('dashTopCustomersList');
    if (!container) return;
    var customers = getResellerCustomers();
    var sorted = customers.slice().sort(function (a, b) {
        return b.totalPurchase - a.totalPurchase;
    });
    container.innerHTML = sorted
        .slice(0, 4)
        .map(function (c, idx) {
            var rankBg =
                idx === 0
                    ? '#FEF3C7; color:#8A681F; border:1px solid #D4AF37;'
                    : idx === 1
                      ? '#F1F5F9; color:#475569; border:1px solid #CBD5E1;'
                      : idx === 2
                        ? '#FFEDD5; color:#9A3412; border:1px solid #FDBA74;'
                        : '#F3F4F6; color:#6B7280;';
            return `
                    <div style="display:flex; justify-content:space-between; align-items:center; background:#FAF8F4; border:1px solid var(--ws-border); border-radius:8px; padding:6px 10px; cursor:pointer;" onclick="openCustomerProfileModal(${c.id})">
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span style="display:inline-flex; align-items:center; justify-content:center; width:22px; height:22px; border-radius:50%; font-size:0.72rem; font-weight:800; background:${rankBg}">${idx + 1}</span>
                            <div>
                                <div style="font-weight:800; font-size:0.78rem;">${c.name}</div>
                                <div style="font-size:0.68rem; color:var(--ws-text-muted);">${c.totalOrders} Orders &bull; Profit: ₹${Number(c.totalProfit).toLocaleString('en-IN')}</div>
                            </div>
                        </div>
                        <span style="font-weight:900; font-size:0.82rem; color:var(--ws-gold-primary);">₹${Number(c.totalPurchase).toLocaleString('en-IN')}</span>
                    </div>
                `;
        })
        .join('');
}

function switchTopCustomersPeriod(period, btn) {
    var pills = btn.parentElement.querySelectorAll('.ws-filter-pill');
    pills.forEach(function (p) {
        p.classList.remove('active');
    });
    btn.classList.add('active');
    renderTopCustomersList(period);
}

// 15. Global Live Search (Desktop + Mobile Overlay)
function openMobileSearchOverlay() {
    var header = document.getElementById('wsMainHeader');
    if (header) header.classList.add('mobile-search-active');
    var mobileInp = document.getElementById('wsMobileSearchInput');
    if (mobileInp) {
        setTimeout(function () {
            mobileInp.focus();
        }, 100);
    }
}

function closeMobileSearchOverlay() {
    var header = document.getElementById('wsMainHeader');
    if (header) header.classList.remove('mobile-search-active');
    var mobileInp = document.getElementById('wsMobileSearchInput');
    if (mobileInp) mobileInp.value = '';
    var desktopInp = document.getElementById('wsGlobalSearchInput');
    if (desktopInp) desktopInp.value = '';
    var clearBtn = document.getElementById('wsMobileSearchClearBtn');
    if (clearBtn) clearBtn.style.display = 'none';
    var resultsBox = document.getElementById('wsGlobalSearchResults');
    if (resultsBox) {
        resultsBox.style.display = 'none';
        resultsBox.innerHTML = '';
    }
}

function handleMobileSearchInput(val) {
    var clearBtn = document.getElementById('wsMobileSearchClearBtn');
    if (clearBtn) {
        clearBtn.style.display = val && val.trim() ? 'flex' : 'none';
    }
}

function clearMobileGlobalSearch() {
    var mobileInp = document.getElementById('wsMobileSearchInput');
    if (mobileInp) {
        mobileInp.value = '';
        mobileInp.focus();
    }
    handleMobileSearchInput('');
    handleGlobalSearch('');
}

function clearGlobalSearch() {
    var inp = document.getElementById('wsGlobalSearchInput');
    if (inp) {
        inp.value = '';
        inp.focus();
    }
    var clearBtn = document.getElementById('wsGlobalSearchClear');
    if (clearBtn) clearBtn.style.display = 'none';
    handleGlobalSearch('');
}

function handleGlobalSearch(query) {
    var q = (query || '').trim().toLowerCase();
    var resultsBox = document.getElementById('wsGlobalSearchResults');
    var desktopClearBtn = document.getElementById('wsGlobalSearchClear');
    if (desktopClearBtn) desktopClearBtn.style.display = q ? 'block' : 'none';

    if (!resultsBox) return;

    if (!q) {
        resultsBox.style.display = 'none';
        resultsBox.innerHTML = '';
        return;
    }

    var customers = getResellerCustomers().filter(function (c) {
        return (
            (c.name || '').toLowerCase().indexOf(q) !== -1 ||
            (c.mobile || '').indexOf(q) !== -1 ||
            (c.city || '').toLowerCase().indexOf(q) !== -1
        );
    });

    var orders = (window.allOrders || []).filter(function (o) {
        return (
            (o.orderId || o.id || '').toLowerCase().indexOf(q) !== -1 ||
            (o.productName || '').toLowerCase().indexOf(q) !== -1
        );
    });

    var prods = (window.allProducts || []).filter(function (p) {
        if (!p || String(p.selling_type || '').toLowerCase() === 'full_set' || p.is_purchasable === false) return false;
        return (p.name || '').toLowerCase().indexOf(q) !== -1 || (p.category || '').toLowerCase().indexOf(q) !== -1;
    });

    var html = '';

    if (customers.length > 0) {
        html += '<div class="ws-search-group-title">Customers (' + customers.length + ')</div>';
        customers.slice(0, 4).forEach(function (c) {
            html += `
                        <div class="ws-search-item" onclick="openCustomerProfileModal(${Number(c.id) || 0}); closeMobileSearchOverlay(); if(document.getElementById('wsGlobalSearchResults')) document.getElementById('wsGlobalSearchResults').style.display='none';">
                            <div>
                                <div class="ws-search-item-title">${_dtEscB2b(c.name)}</div>
                                <div class="ws-search-item-sub">${_dtEscB2b(c.mobile)} &bull; ${_dtEscB2b(c.city || 'Surat')}</div>
                            </div>
                            <span class="crm-tag crm-tag-vip" style="display:inline-flex; align-items:center; gap:3px;">Profile <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></span>
                        </div>
                    `;
        });
    }

    if (orders.length > 0) {
        html += '<div class="ws-search-group-title">Consignments & Orders (' + orders.length + ')</div>';
        orders.slice(0, 4).forEach(function (o) {
            var oId = o.orderId || o.id;
            var oIdJs = _dtEscB2b(String(oId || '').replace(/[^A-Za-z0-9_-]/g, ''));
            html += `
                        <div class="ws-search-item" onclick="openWsOrderModal('${oIdJs}'); closeMobileSearchOverlay(); if(document.getElementById('wsGlobalSearchResults')) document.getElementById('wsGlobalSearchResults').style.display='none';">
                            <div>
                                <div class="ws-search-item-title">${_dtEscB2b(oId)} - ${_dtEscB2b(o.productName)}</div>
                                <div class="ws-search-item-sub">Status: <strong>${_dtEscB2b(o.status)}</strong> &bull; Consignment Total: ₹${_dtEscB2b(o.total)}</div>
                            </div>
                            <span style="font-size:0.70rem; font-weight:800; color:var(--ws-gold-primary); display:inline-flex; align-items:center; gap:3px;">Track <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></span>
                        </div>
                    `;
        });
    }

    if (prods.length > 0) {
        html += '<div class="ws-search-group-title">Catalog Lots (' + prods.length + ')</div>';
        prods.slice(0, 4).forEach(function (p) {
            var pDisp = Number(p.effective_price ?? p.price ?? p.reseller_price ?? p.wholesale_price ?? 0);
            html += `
                        <div class="ws-search-item" onclick="openResellerQuickOrderDrawer(); closeMobileSearchOverlay(); if(document.getElementById('wsGlobalSearchResults')) document.getElementById('wsGlobalSearchResults').style.display='none';">
                            <div>
                                <div class="ws-search-item-title">${_dtEscB2b(p.name)}</div>
                                <div class="ws-search-item-sub">${pDisp > 0 ? '₹' + pDisp.toLocaleString('en-IN') : 'Price on request'} &bull; ${_dtEscB2b(p.category)} &bull; MOQ: ${Number(p.moq) || 1} Pcs</div>
                            </div>
                            <span style="font-size:0.70rem; font-weight:800; color:#047857; display:inline-flex; align-items:center; gap:3px;">Quick Order <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></span>
                        </div>
                    `;
        });
    }

    if (!html) {
        html =
            '<div style="padding:14px; font-size:0.78rem; color:var(--ws-text-muted); text-align:center;">No matching customers, orders, or products found for "<strong>' +
            _dtEscB2b(q) +
            '</strong>".</div>';
    }

    resultsBox.innerHTML = html;
    resultsBox.style.display = 'block';
}

// 16. WhatsApp Actions Generator
function sendCustomerWhatsAppMessage(custId) {
    var customers = getResellerCustomers();
    var c = customers.find(function (x) {
        return String(x.id) === String(custId);
    });
    if (!c) return;

    var phone = dtNormalizeWaPhone(c.whatsapp || c.mobile);
    if (!phone) {
        showWsToast('WhatsApp number not found for ' + c.name, 'error');
        return;
    }
    var senderName = (window.b2bUser && window.b2bUser.name) || 'Reseller Partner';
    var text = `Namaste ${c.name} ji 🙏,

We have exciting new luxury silk saree collections and festive arrivals at DT Brand's.

Would you like me to share the latest catalog?

Warm regards,
${senderName} (Reseller Partner)`;
    var url = 'https://api.whatsapp.com/send?phone=' + phone + '&text=' + encodeURIComponent(text);
    window.open(url, '_blank', 'noopener,noreferrer');
}

// 17. CSV / Excel Exports
function exportCustomersCSV() {
    var customers = getResellerCustomers();
    var cell = function (v) {
        var s = String(v == null ? '' : v);
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
        return '"' + s.replace(/"/g, '""') + '"';
    };
    var csv =
        '\uFEFFID,Name,Mobile,WhatsApp,Email,Address,City,State,Pincode,Tags,TotalOrders,TotalPurchase,TotalProfit,LastOrder\n';
    customers.forEach(function (c) {
        csv += [
            c.id,
            c.name,
            c.mobile,
            c.whatsapp || '',
            c.email || '',
            c.address || '',
            c.city || '',
            c.state || '',
            c.pincode || '',
            (c.tags || []).join(';'),
            c.totalOrders || 0,
            c.totalPurchase || 0,
            c.totalProfit || 0,
            c.lastOrder || '',
        ].map(cell).join(',') + '\n';
    });

    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch {} }, 4000);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'Reseller_Customers_' + new Date().toISOString().split('T')[0] + '.csv';
    a.click();
    showWsToast(' Customers CSV exported!');
}

var currentProfitFilter = 'all';
var currentProfitSearch = '';

function handleProfitSearch(val) {
    currentProfitSearch = String(val || '').trim().toLowerCase();
    renderProfitLedger();
}
window.handleProfitSearch = handleProfitSearch;

function dtFormatReadableDate(raw) {
    if (!raw) return 'Today';
    var s = String(raw).trim();
    if (/^\d{1,2}\s+[A-Za-z]{3}\s+\d{4}$/.test(s)) return s;
    var isoPart = s.split(' ')[0];
    var d = new Date(s.indexOf('T') !== -1 ? s : s.replace(' ', 'T'));
    if (!isNaN(d.getTime())) {
        return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    }
    return isoPart || s;
}

function computeResellerOrderMargin(o) {
    if (!o) return { sell: 0, cost: 0, profit: 0, margin: '—', hasSellPrice: false, isSelf: true };
    var cost = Math.round(Number(o.dt_cost != null ? o.dt_cost : o.total_amount || o.total || 0));
    var isSelf = dtIsSelfOrder(o);
    if (isSelf) {
        return { sell: 0, cost: cost, profit: 0, margin: 'Self Order', hasSellPrice: false, isSelf: true };
    }
    var sell = Number(o.customer_selling_price || 0);
    if (!(sell > 0)) {
        var noteText = String(o.notes || '');
        var sm = noteText.match(/(?:Resale\s+Sell|Sell)\s*:\s*(?:₹|Rs\.?\s*)?([0-9]+(?:\.[0-9]+)?)/i);
        var mm = noteText.match(/Est\.?\s*Margin\s*:\s*(?:₹|Rs\.?\s*)?(-?[0-9]+(?:\.[0-9]+)?)/i);
        if (sm && Number(sm[1]) > 0) {
            sell = Math.round(Number(sm[1]));
        } else if (mm && isFinite(Number(mm[1]))) {
            var imp = Math.round(cost + Number(mm[1]));
            if (imp > 0) sell = imp;
        } else if (o.has_custom_sell_price && o.estimated_margin != null) {
            var imp2 = Math.round(cost + Number(o.estimated_margin));
            if (imp2 > 0) sell = imp2;
        }
    }
    if (!(sell > 0)) {
        return { sell: 0, cost: cost, profit: 0, margin: 'Not Set', hasSellPrice: false, isSelf: false };
    }
    sell = Math.round(sell);
    var profit = Math.round(sell - cost);
    var margin = sell > 0 ? ((profit / sell) * 100).toFixed(1) + '%' : '0.0%';
    return { sell: sell, cost: cost, profit: profit, margin: margin, hasSellPrice: true, isSelf: false };
}

function setProfitFilter(filterKey) {
    currentProfitFilter = filterKey || 'all';
    renderProfitLedger();
}
window.setProfitFilter = setProfitFilter;

function openEditResalePriceModal(orderNum) {
    var key = String(orderNum || '').replace(/^#/, '').trim();
    if (!key) return;
    var o = (Array.isArray(activeOrdersList) ? activeOrdersList : []).find(function (x) {
        return String(x.order_number || x.id || '').replace(/^#/, '').toUpperCase() === key.toUpperCase();
    });
    if (!o) {
        showWsToast('Order not found.', 'error');
        return;
    }
    var calc = computeResellerOrderMargin(o);
    var dlg = document.getElementById('dtEditResalePriceDialog');
    if (!dlg) {
        dlg = document.createElement('dialog');
        dlg.id = 'dtEditResalePriceDialog';
        dlg.style.cssText = 'width:min(420px,94vw);box-sizing:border-box;padding:20px;border:2px solid #D4AF37;border-radius:16px;background:#FFFDF9;color:#181512;font:600 13.5px/1.45 Inter,sans-serif;box-shadow:0 24px 60px rgba(0,0,0,0.35);';
        document.body.appendChild(dlg);
    }
    var custLbl = o.crm_customer_name || o.shipping_name || o.customer_name || 'Customer';
    var initVal = calc.hasSellPrice ? String(calc.sell) : '';
    var chipCss = 'padding:5px 10px;border-radius:999px;border:1px solid #D4AF37;background:#FAF5E8;color:#785912;font-size:11.5px;font-weight:800;cursor:pointer;';
    dlg.innerHTML =
        '<form id="dtResalePriceForm">' +
            '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:10px;">' +
                '<div><h3 style="margin:0;color:#705114;font-size:16px;font-weight:900;">Edit Customer Selling Price</h3>' +
                '<div style="font-size:12px;color:#64748B;">#' + _dtEscB2b(key) + ' &bull; ' + _dtEscB2b(custLbl) + '</div></div>' +
                '<button type="button" data-rp-close style="background:none;border:none;font-size:22px;cursor:pointer;color:#64748B;line-height:1;">&times;</button>' +
            '</div>' +
            '<div style="padding:10px 12px;border-radius:10px;background:#FAF5E8;border:1px solid #E2D5B5;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;">' +
                '<span style="font-size:12px;color:#574D3F;font-weight:700;">DT Bill Cost (Fixed from D1)</span>' +
                '<strong style="font-size:15px;color:#181512;">₹' + calc.cost.toLocaleString('en-IN') + '</strong>' +
            '</div>' +
            '<label style="display:block;font-size:12px;font-weight:800;color:#334155;margin-bottom:4px;">Price You Charged Customer (₹)</label>' +
            '<input type="number" name="selling_price" inputmode="decimal" min="0" max="10000000" step="1" placeholder="e.g. ' + (calc.cost + 1000) + '" value="' + _dtEscB2b(initVal) + '" required style="width:100%;box-sizing:border-box;min-height:44px;border:1.5px solid #B38C3F;border-radius:9px;padding:8px 12px;font-size:16px;font-weight:800;color:#181512;background:#fff;">' +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;margin:9px 0 12px;">' +
                '<button type="button" data-mk-add="500" style="' + chipCss + '">+₹500</button>' +
                '<button type="button" data-mk-add="1000" style="' + chipCss + '">+₹1,000</button>' +
                '<button type="button" data-mk-pct="25" style="' + chipCss + '">+25%</button>' +
                '<button type="button" data-mk-pct="50" style="' + chipCss + '">+50%</button>' +
            '</div>' +
            '<div id="dtResalePreviewBox" style="padding:10px 12px;border-radius:10px;background:#F8FAFC;border:1px solid #CBD5E1;display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">' +
                '<span style="font-size:12px;font-weight:700;color:#475569;">Live Net Profit</span>' +
                '<strong id="dtResalePreviewVal" style="font-size:15px;">—</strong>' +
            '</div>' +
            '<p id="dtResaleErr" role="alert" style="margin:0 0 8px;color:#991B1B;font-size:12px;font-weight:700;"></p>' +
            '<div style="display:flex;gap:8px;">' +
                '<button type="submit" class="ws-btn ws-btn-primary" style="flex:1;min-height:42px;font-weight:800;justify-content:center;cursor:pointer;">Save to Database</button>' +
                '<button type="button" data-rp-close class="ws-btn ws-btn-secondary" style="min-height:42px;cursor:pointer;">Cancel</button>' +
            '</div>' +
        '</form>';
    var form = dlg.querySelector('#dtResalePriceForm');
    var inp = form.elements.selling_price;
    var pBox = dlg.querySelector('#dtResalePreviewBox');
    var pVal = dlg.querySelector('#dtResalePreviewVal');
    var errEl = dlg.querySelector('#dtResaleErr');
    var updatePreview = function () {
        var v = Number(inp.value);
        if (!(v > 0) || !isFinite(v)) {
            pBox.style.background = '#F8FAFC';
            pBox.style.borderColor = '#CBD5E1';
            pVal.style.color = '#64748B';
            pVal.textContent = 'Enter selling price';
            return;
        }
        var pf = Math.round(v - calc.cost);
        var pct = ((pf / v) * 100).toFixed(1) + '%';
        if (pf >= 0) {
            pBox.style.background = '#F0FDF4';
            pBox.style.borderColor = '#86EFAC';
            pVal.style.color = '#15803D';
            pVal.textContent = '+₹' + pf.toLocaleString('en-IN') + ' (' + pct + ')';
        } else {
            pBox.style.background = '#FEF2F2';
            pBox.style.borderColor = '#FCA5A5';
            pVal.style.color = '#B91C1C';
            pVal.textContent = '-₹' + Math.abs(pf).toLocaleString('en-IN') + ' (Loss)';
        }
    };
    inp.oninput = updatePreview;
    form.querySelectorAll('[data-mk-add]').forEach(function (b) {
        b.onclick = function () { inp.value = String(Math.round(calc.cost + Number(b.getAttribute('data-mk-add')))); updatePreview(); };
    });
    form.querySelectorAll('[data-mk-pct]').forEach(function (b) {
        b.onclick = function () { inp.value = String(Math.round(calc.cost * (1 + Number(b.getAttribute('data-mk-pct')) / 100))); updatePreview(); };
    });
    form.querySelectorAll('[data-rp-close]').forEach(function (b) {
        b.onclick = function () { if (dlg.open) dlg.close(); };
    });
    form.onsubmit = function (ev) {
        ev.preventDefault();
        var sp = Number(inp.value);
        if (!isFinite(sp) || sp < 0 || sp > 10000000) {
            errEl.textContent = 'Enter a valid selling price (₹0 – ₹1,00,00,000).';
            return;
        }
        errEl.textContent = '';
        var btns = form.querySelectorAll('button');
        btns.forEach(function (b) { b.disabled = true; });
        fetch('/api/reseller.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: dtJsonHeaders(),
            body: JSON.stringify({
                action: 'update_resale_price',
                csrf_token: dtGetCsrfToken(),
                order_number: key,
                selling_price: sp,
            }),
        })
            .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, body: j }; }); })
            .then(function (resp) {
                if (!resp.ok || !resp.body || resp.body.success !== true) {
                    throw new Error((resp.body && resp.body.message) || 'Could not save selling price.');
                }
                o.notes = resp.body.notes;
                o.dt_cost = resp.body.dt_cost;
                o.customer_selling_price = resp.body.customer_selling_price;
                o.has_custom_sell_price = resp.body.has_custom_sell_price;
                o.estimated_margin = resp.body.profit;
                if (dlg.open) dlg.close();
                renderProfitLedger();
                if (typeof renderCrmCustomers === 'function') renderCrmCustomers();
                if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                    Promise.resolve(window.DT_B2B.refreshDashboardLive('reseller', { quiet: true })).catch(function () {});
                }
                showWsToast('Selling price saved! Real Profit: ' + (resp.body.profit >= 0 ? '+₹' : '-₹') + Math.abs(Math.round(resp.body.profit)).toLocaleString('en-IN'));
            })
            .catch(function (err) {
                errEl.textContent = (err && err.message) || 'Update failed.';
            })
            .finally(function () {
                btns.forEach(function (b) { b.disabled = false; });
            });
    };
    updatePreview();
    if (typeof dlg.showModal === 'function') {
        if (!dlg.open) dlg.showModal();
    } else {
        dlg.setAttribute('open', 'open');
    }
}
window.openEditResalePriceModal = openEditResalePriceModal;

function safeCsvCell(val) {
    var s = String(val == null ? '' : val).replace(/"/g, '""');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s + '"';
}

function exportProfitLedgerCSV() {
    if (!activeOrdersList || activeOrdersList.length === 0) {
        showWsToast('No completed resale orders to export.');
        return;
    }
    var csv = 'OrderID,Scope,Customer,Quantity,CustomerSellPrice,DTCost,NetProfit,MarginPct,Status,Date\n';
    activeOrdersList.forEach(function (o) {
        var id = o.order_number || o.id;
        var calc = computeResellerOrderMargin(o);
        var scope = calc.isSelf ? 'Self Order' : 'Customer Resale';
        var cust = calc.isSelf ? 'My Self' : (o.crm_customer_name || o.shipping_name || o.customer_name || 'Customer');
        var qty = o.items_count || o.qty || 1;
        var status = o.fulfillment_status || o.status || 'Processing';
        var date = dtFormatReadableDate(o.date || o.created_at || '');
        csv +=
            [id, scope, cust, qty, calc.hasSellPrice ? calc.sell : '', calc.cost, calc.profit, calc.margin, status, date].map(safeCsvCell).join(',') +
            '\n';
    });

    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'Reseller_Profit_Ledger_' + new Date().toISOString().split('T')[0] + '.csv';
    a.click();
    showWsToast('Profit Ledger CSV exported successfully.');
}

// 18. Notifications Modal
function openResellerNotificationsModal() {
    var modal = document.getElementById('resellerNotificationsModal');
    var list = document.getElementById('resellerNotificationsList');
    if (list) {
        if (activeOrdersList && activeOrdersList.length > 0) {
            list.innerHTML = activeOrdersList
                .slice(0, 5)
                .map(function (o) {
                    return `
                            <div style="background:#FAF8F4; border:1px solid var(--ws-border); border-radius:8px; padding:10px; margin-bottom:8px;">
                                <div style="font-weight:800; font-size:0.78rem; color:var(--ws-text-main);">Order #${_dtEscB2b(o.order_number || o.id)}: ${_dtEscB2b(o.status || 'Processing')}</div>
                                <div style="font-size:0.70rem; color:var(--ws-text-muted);">${_dtEscB2b(o.date || o.created_at || '')} &bull; Total: ₹${Number(o.total_amount || o.total || 0).toLocaleString('en-IN')}</div>
                            </div>
                        `;
                })
                .join('');
        } else {
            list.innerHTML =
                '<div style="text-align:center; padding:20px; color:var(--ws-text-muted); font-size:0.80rem;">No new notifications. Place catalog orders to receive live dispatch tracking alerts.</div>';
        }
    }
    if (modal) modal.classList.add('active');
}

function closeResellerNotificationsModal() {
    var modal = document.getElementById('resellerNotificationsModal');
    if (modal) modal.classList.remove('active');
}

// 19. Initial Boot Hook for CRM
document.addEventListener('DOMContentLoaded', function () {
    if (typeof updateCrmCounts === 'function') updateCrmCounts();
    else if (typeof window.updateCrmCounts === 'function') updateCrmCounts();
    if (typeof renderDashboardCrmWidgets === 'function') renderDashboardCrmWidgets();
    else if (typeof window.renderDashboardCrmWidgets === 'function') renderDashboardCrmWidgets();
    if (typeof renderProfitLedger === 'function') renderProfitLedger();
});

/* ── Profit Ledger Renderer (Qty Only, Product Name Removed) ── */
function setProfitKpis(realized, monthVal, weekVal, pendingVal) {
    var fmt = function (n) {
        return '₹' + Math.max(0, Math.round(Number(n) || 0)).toLocaleString('en-IN');
    };
    var elTotal = document.getElementById('profitTotalRealized');
    var elMonth = document.getElementById('profitMonthVal');
    var elWeek = document.getElementById('profitWeekVal');
    var elPending = document.getElementById('profitPendingVal');
    if (elTotal) elTotal.textContent = fmt(realized);
    if (elMonth) elMonth.textContent = fmt(monthVal);
    if (elWeek) elWeek.textContent = fmt(weekVal);
    if (elPending) elPending.textContent = fmt(pendingVal);
}

function renderProfitLedger() {
    var tbody = document.getElementById('crmProfitTbody');
    var mobList = document.getElementById('crmProfitMobileList');
    if (!tbody) return;

    var orders = Array.isArray(activeOrdersList) ? activeOrdersList : [];
    if (orders.length === 0) {
        setProfitKpis(0, 0, 0, 0);
        tbody.innerHTML =
            '<tr><td colspan="9" style="text-align:center; padding:30px; color:var(--ws-text-muted);">No resale orders recorded yet. Place orders from the live catalog to track real-time profit margins.</td></tr>';
        if (mobList) {
            mobList.innerHTML =
                '<div style="text-align:center; padding:30px; color:var(--ws-text-muted);">No resale orders recorded yet.</div>';
        }
        return;
    }

    var nowMs = Date.now();
    var dayMs = 86400000;
    var realizedTotal = 0;
    var monthTotal = 0;
    var weekTotal = 0;
    var pendingTotal = 0;
    var cntCust = 0, cntSelf = 0, cntNeedsPrice = 0;
    var totalCustSales = 0, totalDtCost = 0, totalNetProfit = 0;

    var allProfitData = orders.map(function (o) {
        var ordNumClean = String(o.order_number || o.id || '').replace(/^#/, '');
        var id = '#' + ordNumClean;
        var calc = computeResellerOrderMargin(o);
        var cust = calc.isSelf
            ? 'My Self Order'
            : (o.crm_customer_name || o.shipping_name || o.customer_name || 'Customer Order');
        var qty = (o.items_count || o.qty || 1) + ' Pcs';
        var sell = calc.sell;
        var profit = calc.profit;
        var cost = calc.cost;
        var margin = calc.margin;
        var status = o.fulfillment_status || o.status || 'Processing';
        var stLower = String(status).toLowerCase();
        var rawDate = o.created_at || o.date || '';
        var date = dtFormatReadableDate(o.date || o.created_at || '');
        var parsedTs = rawDate ? Date.parse(String(rawDate).replace(' ', 'T')) : NaN;
        var isCancelled =
            stLower.indexOf('cancel') !== -1 || stLower.indexOf('return') !== -1 || stLower.indexOf('refund') !== -1;
        var isDelivered = !isCancelled && stLower.indexOf('deliver') !== -1;
        if (isCancelled) {
            profit = 0;
            margin = 'Cancelled';
        }
        if (calc.isSelf) cntSelf++;
        else {
            cntCust++;
            if (!isCancelled && !calc.hasSellPrice) cntNeedsPrice++;
        }

        // KPIs strictly count REAL customer resale profit (excludes self-orders, cancelled & unset prices)
        if (!isCancelled && !calc.isSelf && calc.hasSellPrice) {
            totalCustSales += sell;
            totalDtCost += cost;
            totalNetProfit += profit;
            if (isDelivered) {
                realizedTotal += profit;
            } else {
                pendingTotal += profit;
            }
            if (!isNaN(parsedTs)) {
                if (nowMs - parsedTs <= 30 * dayMs) monthTotal += profit;
                if (nowMs - parsedTs <= 7 * dayMs) weekTotal += profit;
            } else {
                monthTotal += profit;
                weekTotal += profit;
            }
        }

        return {
            ordNumClean: ordNumClean,
            id: id,
            cust: cust,
            qty: qty,
            sell: sell,
            cost: cost,
            profit: profit,
            margin: margin,
            hasSellPrice: calc.hasSellPrice,
            isSelf: calc.isSelf,
            status: status,
            isCancelled: isCancelled,
            isDelivered: isDelivered,
            date: date,
        };
    });

    setProfitKpis(realizedTotal, monthTotal, weekTotal, pendingTotal);

    var tableWrap = tbody.closest('.ws-table-container');
    var mountParent = tableWrap && tableWrap.parentNode;

    // Executive Dark Gold Margin Summary Strip
    var sumStrip = document.getElementById('wsProfitSummaryStrip');
    if (!sumStrip && mountParent) {
        sumStrip = document.createElement('div');
        sumStrip.id = 'wsProfitSummaryStrip';
        sumStrip.className = 'ws-profit-summary-strip';
        mountParent.insertBefore(sumStrip, tableWrap);
    }
    if (sumStrip) {
        var avgMargin = totalCustSales > 0 ? ((totalNetProfit / totalCustSales) * 100).toFixed(1) + '%' : '0.0%';
        sumStrip.innerHTML =
            '<div class="ws-profit-sum-cell"><div class="ws-profit-sum-lbl">Customer Sales</div><div class="ws-profit-sum-val">₹' + Math.round(totalCustSales).toLocaleString('en-IN') + '</div></div>' +
            '<div class="ws-profit-sum-cell"><div class="ws-profit-sum-lbl">DT Bill Cost</div><div class="ws-profit-sum-val">₹' + Math.round(totalDtCost).toLocaleString('en-IN') + '</div></div>' +
            '<div class="ws-profit-sum-cell"><div class="ws-profit-sum-lbl">Avg Margin</div><div class="ws-profit-sum-val gold">' + avgMargin + '</div></div>';
    }

    // Scrollable Filter Pills + Live Search Toolbar
    var pTool = document.getElementById('wsProfitToolbar');
    if (!pTool && mountParent) {
        pTool = document.createElement('div');
        pTool.id = 'wsProfitToolbar';
        pTool.className = 'ws-profit-toolbar';
        pTool.innerHTML =
            '<div class="ws-profit-pills" id="wsProfitPills"></div>' +
            '<div class="ws-profit-search-wrap">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>' +
                '<input type="search" id="wsProfitSearchInput" class="ws-profit-search" placeholder="Search order # or customer..." oninput="handleProfitSearch(this.value)">' +
            '</div>';
        mountParent.insertBefore(pTool, tableWrap);
    }
    var pPills = document.getElementById('wsProfitPills');
    if (pPills) {
        var pillBtn = function (key, label, cnt) {
            return '<button type="button" class="ws-profit-pill' + (currentProfitFilter === key ? ' is-active' : '') + '" onclick="setProfitFilter(\'' + key + '\')">' +
                '<span>' + label + '</span><span class="ws-profit-pill-cnt">' + cnt + '</span></button>';
        };
        pPills.innerHTML =
            pillBtn('all', 'All', allProfitData.length) +
            pillBtn('customer', 'Customer Resale', cntCust) +
            pillBtn('needs_price', 'Set Price', cntNeedsPrice) +
            pillBtn('self', 'Self Orders', cntSelf);
    }

    var profitData = allProfitData.filter(function (it) {
        if (currentProfitFilter === 'customer' && it.isSelf) return false;
        if (currentProfitFilter === 'self' && !it.isSelf) return false;
        if (currentProfitFilter === 'needs_price' && (it.isSelf || it.isCancelled || it.hasSellPrice)) return false;
        if (currentProfitSearch) {
            var hay = (it.id + ' ' + it.cust + ' ' + it.status + ' ' + it.date).toLowerCase();
            if (hay.indexOf(currentProfitSearch) === -1) return false;
        }
        return true;
    });

    var fmtProfitSigned = function (item) {
        if (item.isCancelled) return '<span style="color:#94A3B8;">₹0</span>';
        if (item.isSelf) return '<span style="color:#64748B;">—</span>';
        if (!item.hasSellPrice) return '<span style="color:#B45309;font-size:0.74rem;">Set Price</span>';
        var n = Math.round(Number(item.profit) || 0);
        if (n < 0) return '<span style="color:#DC2626;">-₹' + Math.abs(n).toLocaleString('en-IN') + '</span>';
        return '<span style="color:#047857;">+₹' + n.toLocaleString('en-IN') + '</span>';
    };

    // 1. Desktop Table
    tbody.innerHTML = profitData.length
        ? profitData
              .map(function (item) {
                  var statusCls = item.isCancelled
                      ? 'background:#FEE2E2; color:#991B1B; border:1px solid #FCA5A5;'
                      : item.isDelivered
                        ? 'background:#DCFCE7; color:#15803D; border:1px solid #86EFAC;'
                        : 'background:#FEF3C7; color:#B45309; border:1px solid #FCD34D;';
                  var marginCls = item.isCancelled || item.isSelf
                      ? 'color:#64748B; background:#F1F5F9; border:1px solid #CBD5E1;'
                      : !item.hasSellPrice
                        ? 'color:#B45309; background:#FEF3C7; border:1px solid #FCD34D;'
                        : item.profit < 0
                          ? 'color:#991B1B; background:#FEE2E2; border:1px solid #FCA5A5;'
                          : 'color:#047857; background:#ECFDF5; border:1px solid #A7F3D0;';
                  var scopePill = item.isSelf
                      ? '<span class="ws-profit-scope self" style="margin-left:5px;">SELF</span>'
                      : '<span class="ws-profit-scope cust" style="margin-left:5px;">CUSTOMER</span>';
                  var invBtn = '<button type="button" class="ws-profit-btn-inv" style="min-height:28px;padding:0 8px;font-size:0.68rem;" data-order-key="' + _dtEscB2b(item.ordNumClean) + '" onclick="dtOpenOrderInvoice(this)">Invoice</button>';
                  var actionBtn =
                      !item.isSelf && !item.isCancelled
                          ? '<button type="button" class="ws-profit-btn-edit' + (!item.hasSellPrice ? ' is-primary' : '') + '" style="flex:0 0 auto;min-height:28px;padding:0 9px;font-size:0.68rem;" onclick="openEditResalePriceModal(\'' + _dtEscB2b(item.ordNumClean) + '\')">' + (item.hasSellPrice ? 'Edit Price' : '+ Set Price') + '</button>'
                          : '';
                  return `
                    <tr>
                        <td style="white-space:nowrap; font-weight:800; color:var(--ws-gold-primary);">${_dtEscB2b(item.id)}</td>
                        <td style="white-space:nowrap; font-weight:700; color:var(--ws-text-main);">${_dtEscB2b(item.cust)}${scopePill}</td>
                        <td style="text-align:center; white-space:nowrap;"><span style="background:#FAF5E8; color:#8A681F; font-weight:800; font-size:0.78rem; padding:3px 8px; border-radius:6px; border:1px solid #DFC994;">${_dtEscB2b(item.qty)}</span></td>
                        <td style="text-align:right; font-weight:800; white-space:nowrap;">${item.isSelf ? '<span style="color:#94A3B8;">—</span>' : item.hasSellPrice ? '₹' + item.sell.toLocaleString('en-IN') : '<span style="color:#B45309;font-size:0.74rem;">Not Set</span>'}</td>
                        <td style="text-align:right; color:var(--ws-text-muted); white-space:nowrap;">₹${item.cost.toLocaleString('en-IN')}</td>
                        <td style="text-align:right; font-weight:900; white-space:nowrap;">${fmtProfitSigned(item)}</td>
                        <td style="text-align:center; white-space:nowrap;"><span style="font-weight:900; font-size:0.74rem; padding:2px 7px; border-radius:6px; ${marginCls}">${_dtEscB2b(item.margin)}</span></td>
                        <td style="text-align:center; white-space:nowrap;"><span class="crm-tag" style="${statusCls}">${_dtEscB2b(item.status)}</span></td>
                        <td style="text-align:center; font-size:0.75rem; font-weight:600; color:var(--ws-text-muted); white-space:nowrap;">${_dtEscB2b(item.date)}</td>
                        <td style="text-align:center; white-space:nowrap;"><div style="display:inline-flex;gap:5px;">${invBtn}${actionBtn}</div></td>
                    </tr>
                `;
              })
              .join('')
        : '<tr><td colspan="10" style="text-align:center;padding:24px;color:var(--ws-text-muted);">No matching orders in this filter.</td></tr>';

    // 2. Mobile Responsive Luxury Cards
    if (mobList) {
        mobList.className = 'ws-mobile-orders-list ws-profit-cards-list';
        mobList.innerHTML = profitData.length
            ? profitData
                  .map(function (item) {
                      var statusCls = item.isCancelled
                          ? 'background:#FEE2E2; color:#991B1B; border:1px solid #FCA5A5;'
                          : item.isDelivered
                            ? 'background:#DCFCE7; color:#15803D; border:1px solid #86EFAC;'
                            : 'background:#FEF3C7; color:#B45309; border:1px solid #FCD34D;';
                      var cardState = item.isSelf
                          ? ''
                          : !item.hasSellPrice
                            ? ' is-pending-price'
                            : item.profit < 0
                              ? ' is-loss'
                              : ' is-profit';
                      var scopeTag = item.isSelf
                          ? '<span class="ws-profit-scope self">SELF ORDER</span>'
                          : '<span class="ws-profit-scope cust">FOR: ' + _dtEscB2b(item.cust) + '</span>';
                      return `
                        <article class="ws-profit-card${cardState}">
                            <div class="ws-profit-card-top">
                                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                                    <span class="ws-profit-ord-id">${_dtEscB2b(item.id)}</span>
                                    ${scopeTag}
                                </div>
                                <span class="crm-tag" style="${statusCls}">${_dtEscB2b(item.status)}</span>
                            </div>
                            <div class="ws-profit-cust-row">
                                <div class="ws-profit-cust-name">${_dtEscB2b(item.cust)}</div>
                            </div>
                            <div class="ws-profit-meta">${_dtEscB2b(item.qty)} &bull; ${_dtEscB2b(item.date)}</div>
                            <div class="ws-profit-metrics">
                                <div class="ws-profit-m-cell">
                                    <div class="ws-profit-m-lbl">DT Bill Cost</div>
                                    <div class="ws-profit-m-val" style="color:#475569;">₹${item.cost.toLocaleString('en-IN')}</div>
                                </div>
                                <div class="ws-profit-m-cell">
                                    <div class="ws-profit-m-lbl">Customer Sell</div>
                                    <div class="ws-profit-m-val" style="color:${item.hasSellPrice ? '#181512' : '#B45309'};">${item.isSelf ? '—' : item.hasSellPrice ? '₹' + item.sell.toLocaleString('en-IN') : 'Not Set'}</div>
                                </div>
                                <div class="ws-profit-m-cell">
                                    <div class="ws-profit-m-lbl">Profit${item.hasSellPrice ? ' (' + _dtEscB2b(item.margin) + ')' : ''}</div>
                                    <div class="ws-profit-m-val">${fmtProfitSigned(item)}</div>
                                </div>
                            </div>
                            <div class="ws-profit-actions">
                                <button type="button" class="ws-profit-btn-inv" data-order-key="${_dtEscB2b(item.ordNumClean)}" onclick="dtOpenOrderInvoice(this)">Invoice</button>
                                ${
                                    !item.isSelf && !item.isCancelled
                                        ? '<button type="button" class="ws-profit-btn-edit' + (!item.hasSellPrice ? ' is-primary' : '') + '" onclick="openEditResalePriceModal(\'' + _dtEscB2b(item.ordNumClean) + '\')">' + (item.hasSellPrice ? 'Edit Sell Price' : '+ Set Sell Price') + '</button>'
                                        : ''
                                }
                            </div>
                        </article>
                    `;
                  })
                  .join('')
            : '<div style="text-align:center;padding:28px 16px;background:#fff;border:1px dashed #DFD5BD;border-radius:12px;color:#64748B;font-size:0.82rem;">No matching orders found.</div>';
    }
}

/* ── Follow-ups Table & Mobile Card Renderer ── */
var currentFollowupFilter = 'all';
var currentFollowupSearchQuery = '';

function filterFollowups(filter, btn) {
    currentFollowupFilter = filter || 'all';

    // 1. Update active filter pills
    var pills = document.querySelectorAll('#followupFilterPills .ws-filter-pill');
    pills.forEach(function (p) {
        p.classList.remove('active');
    });
    if (btn && btn.classList) {
        btn.classList.add('active');
    } else {
        // Find matching pill by filter
        var targetIdx = { all: 0, pending: 1, today: 2, completed: 3 }[filter] || 0;
        if (pills[targetIdx]) pills[targetIdx].classList.add('active');
    }

    // 2. Update active KPI Card highlights
    var kpiCards = {
        all: document.getElementById('kpiCardAll'),
        pending: document.getElementById('kpiCardPending'),
        today: document.getElementById('kpiCardToday'),
        completed: document.getElementById('kpiCardCompleted'),
    };
    Object.keys(kpiCards).forEach(function (k) {
        if (kpiCards[k]) {
            if (k === filter) {
                kpiCards[k].classList.add('active-filter');
            } else {
                kpiCards[k].classList.remove('active-filter');
            }
        }
    });

    renderFollowupsTable();
}

function handleFollowupSearch(val) {
    currentFollowupSearchQuery = (val || '').trim();
    var clearBtn = document.getElementById('followupSearchClear');
    if (clearBtn) clearBtn.style.display = currentFollowupSearchQuery ? 'block' : 'none';
    renderFollowupsTable();
}

function clearFollowupSearch() {
    var input = document.getElementById('followupSearchInput');
    if (input) {
        input.value = '';
        input.focus();
    }
    var clearBtn = document.getElementById('followupSearchClear');
    if (clearBtn) clearBtn.style.display = 'none';
    currentFollowupSearchQuery = '';
    renderFollowupsTable();
}

function renderFollowupsTable() {
    var tbody = document.getElementById('crmFollowupsTbody');
    var mobList = document.getElementById('crmFollowupsMobileList');
    if (!tbody && !mobList) return;

    var customers = getResellerCustomers();
    var allFollowups = [];
    var todayStr = dtLocalTodayStr();

    var countTotal = 0;
    var countPending = 0;
    var countToday = 0;
    var countCompleted = 0;

    customers.forEach(function (c) {
        (c.followups || []).forEach(function (f) {
            allFollowups.push({ customer: c, task: f });
            countTotal++;
            if (f.status === 'Completed') {
                countCompleted++;
            } else {
                countPending++;
                if (f.date === todayStr) {
                    countToday++;
                }
            }
        });
    });

    // 1. Sync KPI Count Badges
    var elStatTot = document.getElementById('statFollowupsTotal');
    var elStatPend = document.getElementById('statFollowupsPending');
    var elStatTod = document.getElementById('statFollowupsToday');
    var elStatComp = document.getElementById('statFollowupsCompleted');
    if (elStatTot) elStatTot.textContent = countTotal;
    if (elStatPend) elStatPend.textContent = countPending;
    if (elStatTod) elStatTod.textContent = countToday;
    if (elStatComp) elStatComp.textContent = countCompleted;

    // 2. Sync Filter Pill Count Badges
    var elPillAll = document.getElementById('badgeCountAll');
    var elPillPend = document.getElementById('badgeCountPending');
    var elPillTod = document.getElementById('badgeCountToday');
    var elPillComp = document.getElementById('badgeCountCompleted');
    if (elPillAll) elPillAll.textContent = countTotal;
    if (elPillPend) elPillPend.textContent = countPending;
    if (elPillTod) elPillTod.textContent = countToday;
    if (elPillComp) elPillComp.textContent = countCompleted;

    // 3. Sync Sidebar Nav Due Badge & Customers KPI
    var elDueKpiSync = document.getElementById('crmFollowupsDueVal');
    if (elDueKpiSync) elDueKpiSync.textContent = countToday;
    var navDueBadge = document.getElementById('navFollowupsDueBadge');
    if (navDueBadge) {
        if (countToday > 0) {
            navDueBadge.textContent = countToday;
            navDueBadge.style.display = 'inline-flex';
        } else {
            navDueBadge.style.display = 'none';
        }
    }

    // 4. Apply Status & Search Filtering
    var filtered = allFollowups.filter(function (item) {
        // Status filter
        if (currentFollowupFilter === 'pending' && item.task.status === 'Completed') return false;
        if (currentFollowupFilter === 'completed' && item.task.status !== 'Completed') return false;
        if (currentFollowupFilter === 'today' && (item.task.date !== todayStr || item.task.status === 'Completed'))
            return false;

        // Search query filter
        if (currentFollowupSearchQuery) {
            var q = currentFollowupSearchQuery.toLowerCase();
            var matchName = (item.customer.name || '').toLowerCase().indexOf(q) !== -1;
            var matchPhone =
                (item.customer.mobile || '').indexOf(q) !== -1 || (item.customer.whatsapp || '').indexOf(q) !== -1;
            var matchNote = (item.task.note || '').toLowerCase().indexOf(q) !== -1;
            var matchCity = (item.customer.city || '').toLowerCase().indexOf(q) !== -1;
            if (!matchName && !matchPhone && !matchNote && !matchCity) return false;
        }

        return true;
    });

    // Sort: Today and Pending first, then by date
    filtered.sort(function (a, b) {
        if (a.task.status === 'Completed' && b.task.status !== 'Completed') return 1;
        if (a.task.status !== 'Completed' && b.task.status === 'Completed') return -1;
        return (a.task.date || '').localeCompare(b.task.date || '');
    });

    // 5. Render Desktop Table
    if (tbody) {
        if (filtered.length === 0) {
            tbody.innerHTML = `
                        <tr>
                            <td colspan="6" style="text-align:center; padding:38px 20px; color:#8C8072;">
                                <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="1.8" style="margin-bottom:8px; display:inline-block;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                                <div style="font-weight:800; font-size:0.92rem; color:#1E293B;">No follow-up reminders found</div>
                                <div style="font-size:0.76rem; color:#7D7162; margin-top:2px;">Try selecting another filter or schedule a new reminder.</div>
                            </td>
                        </tr>
                    `;
        } else {
            tbody.innerHTML = filtered
                .map(function (item) {
                    var isCompleted = item.task.status === 'Completed';
                    var isDueToday = item.task.date === todayStr && !isCompleted;
                    var isOverdue = item.task.date < todayStr && !isCompleted;

                    var statusBadgeHtml = '';
                    if (isCompleted) {
                        statusBadgeHtml =
                            '<span class="crm-tag" style="background:#DCFCE7; color:#15803D; border:1px solid #86EFAC; font-weight:800; font-size:0.70rem; display:inline-flex; align-items:center;"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="margin-right:3px;"><polyline points="20 6 9 17 4 12"></polyline></svg>Completed</span>';
                    } else if (isDueToday) {
                        statusBadgeHtml =
                            '<span class="crm-tag" style="background:#FFE4E6; color:#E11D48; border:1px solid #FDA4AF; font-weight:800; font-size:0.70rem; display:inline-flex; align-items:center;"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="margin-right:3px;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>Due Today</span>';
                    } else if (isOverdue) {
                        statusBadgeHtml =
                            '<span class="crm-tag" style="background:#FEF2F2; color:#DC2626; border:1px solid #FECACA; font-weight:800; font-size:0.70rem; display:inline-flex; align-items:center;"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:3px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>Overdue</span>';
                    } else {
                        statusBadgeHtml =
                            '<span class="crm-tag" style="background:#FEF3C7; color:#B45309; border:1px solid #FDE68A; font-weight:800; font-size:0.70rem; display:inline-flex; align-items:center;"><svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:3px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>Pending</span>';
                    }

                    var formattedDate = item.task.date;
                    try {
                        var d = new Date(item.task.date);
                        formattedDate = d.toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                        });
                    } catch {
                        /* keep raw task date if locale formatting fails */
                    }

                    return `
                            <tr>
                                <td>
                                    <div class="ws-followup-date-box">
                                        <div class="ws-followup-date-main">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2" style="display:inline-block;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                                            <span>${formattedDate}</span>
                                        </div>
                                        <div class="ws-followup-time-tag">
                                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                            <span>${_dtEscB2b(item.task.time || '11:00 AM')}</span>
                                        </div>
                                    </div>
                                </td>
                                <td>
                                    <div class="ws-followup-cust-name" onclick="openCustomerProfileModal(${Number(item.customer.id) || 0})" title="View Customer Profile">
                                        <div class="ws-followup-avatar-initial">${_dtEscB2b((item.customer.name || 'C').charAt(0))}</div>
                                        <div>
                                            <div style="font-weight:800; color:#1E293B;">${_dtEscB2b(item.customer.name)}</div>
                                            <div style="font-size:0.68rem; color:#7D7162; font-weight:600;">${_dtEscB2b(item.customer.city || '—')}</div>
                                        </div>
                                    </div>
                                </td>
                                <td>
                                    <div style="font-size:0.78rem; font-weight:700; color:#1E293B; display:flex; align-items:center; gap:5px;">
                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#25D366" stroke-width="2.2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                                        <span>${_dtEscB2b(item.customer.mobile || '—')}</span>
                                    </div>
                                </td>
                                <td>
                                    <div class="ws-followup-note-card">
                                        ${_dtEscB2b(item.task.note || '')}
                                    </div>
                                </td>
                                <td style="text-align:center;">${statusBadgeHtml}</td>
                                <td style="text-align:center;">
                                    <div style="display:flex; gap:6px; justify-content:center; align-items:center; flex-wrap:wrap;">
                                        <button type="button" class="ws-btn-followup-wa" onclick="sendCustomerWhatsAppFollowup(${Number(item.customer.id) || 0}, '${_dtEscB2b(String(item.task.note || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"))}')" title="Send WhatsApp Message">
                                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                            <span>WhatsApp</span>
                                        </button>
                                        ${
                                            !isCompleted
                                                ? `
                                            <button type="button" class="ws-btn-followup-done" onclick="markFollowupCompleted(${Number(item.customer.id) || 0}, ${Number(item.task.id) || 0})" title="Mark as Done">
                                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                                <span>Done</span>
                                            </button>
                                        `
                                                : ''
                                        }
                                        <button type="button" class="ws-btn-action-icon danger" onclick="deleteFollowupTask(${Number(item.customer.id) || 0}, ${Number(item.task.id) || 0})" title="Delete Reminder" style="background:transparent; border:none; color:#DC2626; cursor:pointer; padding:4px; border-radius:6px; display:inline-flex; align-items:center; justify-content:center;">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        `;
                })
                .join('');
        }
    }

    // 6. Render Mobile Responsive Cards
    if (mobList) {
        if (filtered.length === 0) {
            mobList.innerHTML = `
                        <div style="text-align:center; padding:30px 16px; background:#FFFFFF; border:1.5px solid #EFE6D5; border-radius:14px; color:#8C8072;">
                            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="1.8" style="margin-bottom:8px; display:inline-block;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                            <div style="font-weight:800; font-size:0.92rem; color:#1E293B;">No follow-ups found</div>
                            <div style="font-size:0.76rem; color:#7D7162; margin-top:2px;">Try another filter or schedule a new reminder.</div>
                        </div>
                    `;
        } else {
            mobList.innerHTML = filtered
                .map(function (item) {
                    var isCompleted = item.task.status === 'Completed';
                    var isDueToday = item.task.date === todayStr && !isCompleted;
                    var cardClass = isCompleted ? 'completed' : isDueToday ? 'today' : 'pending';

                    var formattedDate = item.task.date;
                    try {
                        var d = new Date(item.task.date);
                        formattedDate = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
                    } catch {
                        /* keep raw task date if locale formatting fails */
                    }

                    var dueBadge = isDueToday ? 'Due Today' : isCompleted ? 'Completed' : formattedDate;

                    return `
                            <div class="ws-mobile-followup-card ${cardClass}">
                                <div class="ws-mobile-followup-top">
                                    <span class="ws-mobile-followup-due">
                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                        <span>${_dtEscB2b(dueBadge)} &bull; ${_dtEscB2b(item.task.time || '11:00 AM')}</span>
                                    </span>
                                    <span style="font-size:0.68rem; font-weight:800; padding:2px 8px; border-radius:6px; ${isCompleted ? 'background:#DCFCE7; color:#15803D;' : isDueToday ? 'background:#FFE4E6; color:#E11D48;' : 'background:#FEF3C7; color:#B45309;'}">
                                        ${_dtEscB2b(item.task.status)}
                                    </span>
                                </div>
                                <div class="ws-mobile-followup-cust" onclick="openCustomerProfileModal(${Number(item.customer.id) || 0})">
                                    <div class="ws-followup-avatar-initial">${_dtEscB2b((item.customer.name || 'C').charAt(0))}</div>
                                    <div>
                                        <div style="font-weight:800; font-size:0.90rem; color:#1E293B;">${_dtEscB2b(item.customer.name)}</div>
                                        <div style="font-size:0.72rem; color:#7D7162; font-weight:600;">Tel: ${_dtEscB2b(item.customer.mobile || '—')} &bull; ${_dtEscB2b(item.customer.city || '—')}</div>
                                    </div>
                                </div>
                                <div class="ws-mobile-followup-note">
                                    ${_dtEscB2b(item.task.note || '')}
                                </div>
                                <div class="ws-mobile-followup-actions">
                                    <button type="button" class="ws-btn-followup-wa" onclick="sendCustomerWhatsAppFollowup(${Number(item.customer.id) || 0}, '${_dtEscB2b(String(item.task.note || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"))}')">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                        <span>WhatsApp Chat</span>
                                    </button>
                                    ${
                                        !isCompleted
                                            ? `
                                        <button type="button" class="ws-btn-followup-done" onclick="markFollowupCompleted(${Number(item.customer.id) || 0}, ${Number(item.task.id) || 0})">
                                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                            <span>Mark Done</span>
                                        </button>
                                    `
                                            : `
                                        <button type="button" class="ws-btn-followup-done" style="background:#F1F5F9; border-color:#CBD5E1; color:#64748B !important; cursor:default; display:inline-flex; align-items:center; gap:4px;">
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                            <span>Done</span>
                                        </button>
                                    `
                                    }
                                    <button type="button" class="ws-btn-action-icon danger" onclick="deleteFollowupTask(${Number(item.customer.id) || 0}, ${Number(item.task.id) || 0})" title="Delete Reminder" aria-label="Delete Reminder" style="background:#FEF2F2; border:1px solid #FECACA; color:#DC2626; cursor:pointer; padding:6px 9px; border-radius:8px; display:inline-flex; align-items:center; justify-content:center;">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                                    </button>
                                </div>
                            </div>
                        `;
                })
                .join('');
        }
    }
}

/* ── Recommendations Center Renderer ── */
/* ── Tailored Recommendation Engine ── */
function populateRecommendationSelect() {
    var select = document.getElementById('recommendationCustomerSelect');
    if (!select) return;
    var customers = getResellerCustomers();
    select.innerHTML =
        '<option value="">-- Choose Customer --</option>' +
        customers
            .map(function (c) {
                var meta = [];
                if (String(c.city || '').trim()) meta.push(String(c.city).trim());
                if (Array.isArray(c.tags) && c.tags.length > 0) meta.push('[' + c.tags.slice(0, 2).join(', ') + ']');
                return (
                    '<option value="' +
                    _dtEscB2b(c.id) +
                    '">' +
                    _dtEscB2b(c.name) +
                    (meta.length ? ' (' + _dtEscB2b(meta.join(' ')) + ')' : '') +
                    '</option>'
                );
            })
            .join('');
    if (customers.length > 0) {
        select.value = customers[0].id;
        generateCustomerRecommendations(customers[0].id);
    } else {
        var insightBar = document.getElementById('recommendationCustomerInsightBar');
        var grid = document.getElementById('recommendationsProductGrid');
        if (insightBar) insightBar.innerHTML = '';
        if (grid) {
            grid.innerHTML =
                '<div style="grid-column:1/-1; text-align:center; padding:32px 16px; color:var(--ws-text-muted);">' +
                '<div style="font-weight:800; font-size:0.92rem; color:#1E293B; margin-bottom:6px;">No CRM customers added yet</div>' +
                '<div style="font-size:0.78rem; margin-bottom:12px;">Add a buyer in Customers CRM to unlock tailored saree recommendations &amp; 1-tap WhatsApp pitches.</div>' +
                '<button type="button" class="ws-btn ws-btn-primary ws-btn-sm" onclick="switchWsTab(\'customers\')">+ Open Customers CRM</button>' +
                '</div>';
        }
    }
}
window.populateRecommendationSelect = populateRecommendationSelect;

function generateCustomerRecommendations(custId) {
    var grid = document.getElementById('recommendationsProductGrid');
    var insightBar = document.getElementById('recommendationCustomerInsightBar');
    if (!grid) return;

    var customers = getResellerCustomers();
    var c =
        customers.find(function (x) {
            return Number(x.id) === Number(custId);
        }) || customers[0];

    var el = document.getElementById('ws-catalog-data');
    var prods =
        window.allProducts && window.allProducts.length > 0
            ? window.allProducts
            : el
              ? JSON.parse(el.textContent || '[]')
              : [];

    // A hardcoded set of six products (ids 101-106, Rs 1,850-4,200 with
    // invented MRPs) used to load whenever the catalogue was empty, so a
    // reseller could pitch and order sarees that do not exist.
    if (prods.length === 0) {
        if (insightBar) insightBar.innerHTML = '';
        grid.innerHTML =
            '<div style="grid-column:1/-1; text-align:center; padding:30px; color:var(--ws-text-muted);">No products are published yet, so there is nothing to recommend.</div>';
        return;
    }

    if (!c) {
        if (insightBar) insightBar.innerHTML = '';
        grid.innerHTML =
            '<div style="grid-column:1/-1; text-align:center; padding:30px; color:var(--ws-text-muted);">Please select a customer to view recommendations.</div>';
        return;
    }

    // Update Dynamic Customer Persona Bar
    if (insightBar) {
        var initials = (c.name || 'C')
            .split(' ')
            .map(function (w) {
                return w[0];
            })
            .slice(0, 2)
            .join('')
            .toUpperCase();
        // The tags used to default to ['VIP', 'Repeat'], the city/state to
        // Surat/Gujarat, the order count to 1 and lifetime value to
        // Rs 4,500 for a customer with none of that recorded, and every
        // customer was labelled "Prefers: Pure Silk & Sarees".
        var tagHtml = (Array.isArray(c.tags) ? c.tags : [])
            .filter(function (t) {
                return String(t).trim() !== '';
            })
            .map(function (t, idx) {
                var cls = idx === 0 ? 'gold' : idx === 1 ? 'green' : '';
                return '<span class="ws-rec-persona-pill ' + cls + '">' + _dtEscB2b(t) + '</span>';
            })
            .join('');
        var place = [c.city, c.state]
            .filter(function (v) {
                return String(v || '').trim() !== '';
            })
            .join(', ');
        var orderCount = Number(c.totalOrders) || 0;
        var spend = Number(c.totalPurchase) || 0;
        var factBits = [];
        if (place) factBits.push(_dtEscB2b(place));
        if (orderCount > 0) {
            factBits.push(
                orderCount +
                    ' order' +
                    (orderCount > 1 ? 's' : '') +
                    (spend > 0 ? ' (₹' + spend.toLocaleString('en-IN') + ')' : '')
            );
        }

        insightBar.innerHTML = `
                    <div class="ws-rec-persona-left">
                        <div class="ws-rec-persona-avatar">${_dtEscB2b(initials)}</div>
                        <div>
                            <div class="ws-rec-persona-name">${_dtEscB2b(c.name)}</div>
                            ${
                                factBits.length
                                    ? `<div class="ws-rec-persona-city">
                                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                                ${factBits.join(' &bull; ')}
                            </div>`
                                    : ''
                            }
                        </div>
                        <div class="ws-rec-persona-pills">
                            ${tagHtml}
                        </div>
                    </div>
                    <button class="ws-rec-persona-chat-btn" onclick="sendCustomerWhatsAppMessage(${Number(c.id) || 0})" title="Open WhatsApp Chat">
                        <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2z"/></svg>
                        <span>Chat on WA</span>
                    </button>
                `;
    }

    grid.innerHTML = prods
        .filter(function (p) {
            return p && String(p.selling_type || '').toLowerCase() !== 'full_set' && p.is_purchasable !== false;
        })
        .slice(0, 6)
        .map(function (p) {
            var cost = Number(p.effective_price ?? p.price ?? p.reseller_price ?? p.wholesale_price ?? 0);
            var mrp = Number(p.retail_price) || 0;
            var estProfit = cost > 0 && mrp > cost ? mrp - cost : 0;
            var catName = p.category || '';
            var imgUrl = p.image || '/assets/images/no-image.svg';
            var craft = p.fabric || '';

            return `
                    <article class="ws-rec-card">
                        <div class="ws-rec-img-wrap">
                            <img src="${_dtEscB2b(imgUrl)}" alt="${_dtEscB2b(p.name)}" class="ws-rec-img" loading="lazy" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                            ${catName ? `<span class="ws-rec-badge-cat">${_dtEscB2b(catName)}</span>` : ''}
                        </div>
                        <div class="ws-rec-card-body">
                            <div>
                                <h3 class="ws-rec-card-title" title="${_dtEscB2b(p.name)}">${_dtEscB2b(p.name)}</h3>
                                ${
                                    craft
                                        ? `<div class="ws-rec-card-craft">
                                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="var(--ws-gold-primary)" stroke-width="2"><path d="M20.38 3.46L16 2 12 5.5 8 2l-4.38 1.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"></path></svg>
                                    <span>${_dtEscB2b(craft)}</span>
                                </div>`
                                        : ''
                                }
                            </div>

                            <div>
                                <div class="ws-rec-pricing-box">
                                    <div>
                                        <div class="ws-rec-cost-label">${cost > 0 ? 'Cost: ₹' + cost.toLocaleString('en-IN') : 'Cost: on request'}</div>
                                        ${mrp > 0 ? `<div class="ws-rec-mrp-val">MRP: ₹${mrp.toLocaleString('en-IN')}</div>` : ''}
                                    </div>
                                    ${
                                        estProfit > 0
                                            ? `<div class="ws-rec-margin-box">
                                        <div class="ws-rec-profit-label">Margin</div>
                                        <span class="ws-rec-margin-pill">
                                            +₹${estProfit.toLocaleString('en-IN')}
                                        </span>
                                    </div>`
                                            : ''
                                    }
                                </div>

                                <div class="ws-rec-actions-row">
                                    <button class="ws-rec-btn-create-order" onclick="openResellerQuickOrderDrawer(${Number(c.id) || 0}, ${Number(p.id) || 0})" title="Create Order for ${_dtEscB2b(c.name)}">
                                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                        <span>Order</span>
                                    </button>
                                    <button class="ws-rec-btn-wa-pitch" onclick="pitchProductToCustomerWhatsApp(${Number(c.id) || 0}, ${Number(p.id) || 0})" title="Pitch ${_dtEscB2b(p.name)} to ${_dtEscB2b(c.name)} on WhatsApp" aria-label="Pitch on WhatsApp">
                                        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2z"/></svg>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </article>
                `;
        })
        .join('');
}
window.generateCustomerRecommendations = generateCustomerRecommendations;

function pitchProductToCustomerWhatsApp(custId, prodId) {
    var customers = getResellerCustomers();
    var c = customers.find(function (x) {
        return Number(x.id) === Number(custId);
    });
    if (!c) return;

    var el = document.getElementById('ws-catalog-data');
    var prods =
        window.allProducts && window.allProducts.length > 0
            ? window.allProducts
            : el
              ? JSON.parse(el.textContent || '[]')
              : [];
    var p = prods.find(function (x) {
        return Number(x.id) === Number(prodId);
    });

    // Previously: an unknown product became "Exclusive Pure Silk Saree" at
    // Rs 3,499, and a customer with no number on file was messaged at
    // a hardcoded mobile that belongs to a real stranger.
    if (!p) {
        if (typeof showWsToast === 'function')
            showWsToast('That product is no longer in the catalogue. Please refresh the page.');
        return;
    }
    var phone = String(c.whatsapp || c.mobile || '').replace(/[^0-9]/g, '');
    if (phone.length === 10) phone = '91' + phone;
    if (phone.length < 10) {
        if (typeof showWsToast === 'function')
            showWsToast('No WhatsApp number is saved for ' + c.name + '. Add one first.');
        return;
    }

    var pName = p.name || '';
    var pPrice = Number(p.retail_price || p.price) || 0;
    // Signed with the logged-in reseller's own name when there is one. The
    // old message was signed "*Rajesh Kumar* (Reseller Partner)" for
    // everybody, and claimed Silk Mark certification and 24-hr dispatch
    // for every product.
    var senderName = '';
    try {
        var meRaw = localStorage.getItem('dtbrands_user');
        if (meRaw) {
            var me = JSON.parse(meRaw) || {};
            senderName = String(me.name || me.full_name || me.business_name || '').trim();
        }
    } catch {
        /* fallback to empty sender name on invalid user JSON */ senderName = '';
    }

    var text = 'Namaste ' + c.name + ' ji 🙏,\n\nI handpicked this piece specially for you:\n\n*' + pName + '*\n';
    if (pPrice > 0) text += '✨ *Price*: ₹' + pPrice.toLocaleString('en-IN') + '\n';
    if (p.fabric) text += '💎 *Fabric*: ' + p.fabric + '\n';
    if (p.color) text += '🎨 *Colour*: ' + p.color + '\n';
    text += '\n' + window.location.origin + '/product.php?id=' + p.id + '\n';
    text += '\nWould you like me to reserve this piece or share the full catalogue?';
    text += '\n\nWarm regards' + (senderName ? ',\n*' + senderName + '*' : '');

    var url = 'https://api.whatsapp.com/send?phone=' + phone + '&text=' + encodeURIComponent(text);
    window.open(url, '_blank', 'noopener,noreferrer');
    if (typeof showWsToast === 'function') {
        showWsToast(' Opening WhatsApp pitch for ' + c.name + '...');
    }
}
window.pitchProductToCustomerWhatsApp = pitchProductToCustomerWhatsApp;

/* ── CRM Bulk Actions & Modal Controllers ── */
function toggleCustomerSelect(id, isChecked) {
    if (isChecked) {
        selectedCustomerIds.add(id);
    } else {
        selectedCustomerIds.delete(id);
    }
    updateBulkToolbarState();
}
window.toggleCustomerSelect = toggleCustomerSelect;

function toggleSelectAllCustomers(masterCheckbox) {
    var customers = getResellerCustomers();
    if (masterCheckbox.checked) {
        customers.forEach(function (c) {
            selectedCustomerIds.add(c.id);
        });
    } else {
        selectedCustomerIds.clear();
    }
    renderCrmCustomers();
    updateBulkToolbarState();
}
window.toggleSelectAllCustomers = toggleSelectAllCustomers;

function updateBulkToolbarState() {
    var bar = document.getElementById('crmBulkActionBar');
    var countEl = document.getElementById('crmSelectedCount');
    if (countEl) countEl.textContent = selectedCustomerIds.size;
    if (bar) {
        bar.style.display = selectedCustomerIds.size > 0 ? 'flex' : 'none';
    }
}
window.updateBulkToolbarState = updateBulkToolbarState;

function clearCustomerSelection() {
    selectedCustomerIds.clear();
    var master = document.getElementById('crmMasterCheckbox');
    if (master) master.checked = false;
    renderCrmCustomers();
    updateBulkToolbarState();
    showWsToast('Selection cleared.');
}
window.clearCustomerSelection = clearCustomerSelection;

function bulkWhatsAppCustomers() {
    if (selectedCustomerIds.size === 0) {
        showWsToast('Please select at least one customer.');
        return;
    }
    var customers = getResellerCustomers();
    var selected = customers.filter(function (c) {
        return selectedCustomerIds.has(c.id) && String(c.whatsapp || c.mobile || '').replace(/[^0-9]/g, '').length >= 10;
    });
    if (!selected.length) {
        showWsToast('Selected customers do not have valid 10-digit WhatsApp numbers.', 'error');
        return;
    }
    var openQueue = function (msg) {
        if (!msg) return;
        if (selected.length === 1) {
            var one = selected[0];
            var p1 = String(one.whatsapp || one.mobile || '').replace(/[^0-9]/g, '');
            if (p1.length === 10) p1 = '91' + p1;
            window.open('https://api.whatsapp.com/send?phone=' + p1 + '&text=' + encodeURIComponent(msg), '_blank', 'noopener,noreferrer');
            showWsToast('Opened WhatsApp for ' + (one.name || 'customer') + '.');
            return;
        }
        var old = document.getElementById('dtResellerWaQueueModal');
        if (old) old.remove();
        var modal = document.createElement('div');
        modal.id = 'dtResellerWaQueueModal';
        modal.style.cssText = 'position:fixed;inset:0;z-index:10000040;background:rgba(17,24,39,0.62);display:flex;align-items:center;justify-content:center;padding:16px;';
        var card = document.createElement('div');
        card.style.cssText = 'width:100%;max-width:460px;max-height:82vh;display:flex;flex-direction:column;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.28);font-family:inherit;';
        var sentSet = new Set();
        var rowsHtml = selected.map(function (c, i) {
            var ph = String(c.whatsapp || c.mobile || '').replace(/[^0-9]/g, '');
            if (ph.length === 10) ph = '91' + ph;
            var href = 'https://api.whatsapp.com/send?phone=' + ph + '&text=' + encodeURIComponent(msg.replace(/\{name\}/gi, c.name || 'Partner'));
            return '<div data-wa-idx="' + i + '" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-bottom:1px solid #F1ECE1;">' +
                '<div style="min-width:0;"><div style="font-size:0.86rem;font-weight:700;color:#181512;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + _dtEscB2b(c.name || 'Customer') + '</div>' +
                '<div style="font-size:0.75rem;color:#6B7280;">+' + _dtEscB2b(ph) + '</div></div>' +
                '<a href="' + _dtEscB2b(href) + '" target="_blank" rel="noopener noreferrer" data-wa-send="' + i + '" style="flex-shrink:0;padding:7px 12px;border-radius:8px;background:#16A34A;color:#fff;font-size:0.78rem;font-weight:700;text-decoration:none;">Send</a>' +
            '</div>';
        }).join('');
        card.innerHTML =
            '<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;background:#18130D;color:#FAF5E8;">' +
                '<div><div style="font-size:0.9rem;font-weight:800;">WhatsApp Broadcast Queue</div><div id="dtWaQueueProg" style="font-size:0.74rem;color:#E7CC7D;">Sent 0 / ' + selected.length + '</div></div>' +
                '<button type="button" id="dtWaQueueClose" style="background:none;border:0;color:#FAF5E8;font-size:1.3rem;cursor:pointer;line-height:1;">&times;</button>' +
            '</div>' +
            '<div style="padding:8px 14px;background:#FAF6EA;border-bottom:1px solid #E5D4A1;font-size:0.74rem;color:#6E5116;">Tap <strong>Send</strong> for each buyer one-by-one (avoids browser popup blocking). Supports <code>{name}</code>.</div>' +
            '<div style="overflow-y:auto;flex:1;">' + rowsHtml + '</div>';
        modal.appendChild(card);
        document.body.appendChild(modal);
        card.querySelector('#dtWaQueueClose').onclick = function () { modal.remove(); };
        modal.addEventListener('click', function (ev) { if (ev.target === modal) modal.remove(); });
        card.addEventListener('click', function (ev) {
            var a = ev.target && ev.target.closest ? ev.target.closest('[data-wa-send]') : null;
            if (!a) return;
            var idx = a.getAttribute('data-wa-send');
            sentSet.add(idx);
            a.textContent = 'Opened ✓';
            a.style.background = '#6B7280';
            var prog = card.querySelector('#dtWaQueueProg');
            if (prog) prog.textContent = 'Sent ' + sentSet.size + ' / ' + selected.length;
        });
    };
    var defMsg =
        'Namaste {name}! Check out our latest festive saree catalogue at exclusive reseller discounts: https://jaihanumantex.in/shop.php';
    if (typeof window.dtShowPromptModal === 'function') {
        window.dtShowPromptModal('Enter WhatsApp broadcast message template (use {name} for buyer name):', defMsg, openQueue, {
            title: 'WhatsApp Broadcast Template',
        });
    } else {
        openQueue(defMsg);
    }
}
window.bulkWhatsAppCustomers = bulkWhatsAppCustomers;

function bulkAddTagToCustomers() {
    if (selectedCustomerIds.size === 0) {
        showWsToast('Please select at least one customer.');
        return;
    }
    var applyTag = function (tag) {
        if (!tag) return;
        tag = tag.trim().toUpperCase();
        var customers = getResellerCustomers();
        customers.forEach(function (c) {
            if (selectedCustomerIds.has(c.id)) {
                if (!c.tags) c.tags = [];
                if (!c.tags.includes(tag)) c.tags.push(tag);
            }
        });
        saveResellerCustomers(customers);
        showWsToast('Added tag "' + tag + '" to ' + selectedCustomerIds.size + ' customers!', 'success');
    };
    if (typeof window.dtShowPromptModal === 'function') {
        window.dtShowPromptModal('Enter tag name to add (e.g. VIP, FESTIVE, HIGH VALUE, PROMO):', 'PROMO', applyTag, {
            title: 'Add Customer Tag',
        });
    }
}
window.bulkAddTagToCustomers = bulkAddTagToCustomers;

function exportSelectedCustomersCSV() {
    if (selectedCustomerIds.size === 0) {
        exportCustomersCSV();
        return;
    }
    var customers = getResellerCustomers();
    var selected = customers.filter(function (c) {
        return selectedCustomerIds.has(c.id);
    });
    var headers = [
        'ID',
        'Name',
        'Mobile',
        'WhatsApp',
        'Email',
        'City',
        'State',
        'Pincode',
        'Tags',
        'Total Orders',
        'Total Purchase (INR)',
        'Total Profit (INR)',
    ];
    function safeCsvCell(v) {
        var s = String(v == null ? '' : v);
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
        return '"' + s.replace(/"/g, '""') + '"';
    }
    var rows = selected.map(function (c) {
        return [
            c.id,
            c.name || '',
            c.mobile || '',
            c.whatsapp || '',
            c.email || '',
            c.city || '',
            c.state || '',
            c.pincode || '',
            (c.tags || []).join('; '),
            c.totalOrders || 0,
            c.totalPurchase || 0,
            c.totalProfit || 0,
        ].map(safeCsvCell);
    });

    var csvText = '\uFEFF' + [headers.map(safeCsvCell).join(',')]
        .concat(rows.map(function (e) { return e.join(','); }))
        .join('\r\n');
    var blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    var blobUrl = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.setAttribute('href', blobUrl);
    link.setAttribute('download', 'reseller_selected_customers_' + new Date().toISOString().slice(0, 10) + '.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 1000);
    showWsToast(' Exported ' + selected.length + ' selected customers to CSV!');
}
window.exportSelectedCustomersCSV = exportSelectedCustomersCSV;

/* ── Saved Filters Modals ── */
function openSavedFiltersModal() {
    var m = document.getElementById('resellerSavedFiltersModal');
    if (m) m.classList.add('active');
}
window.openSavedFiltersModal = openSavedFiltersModal;

function closeSavedFiltersModal() {
    var m = document.getElementById('resellerSavedFiltersModal');
    if (m) m.classList.remove('active');
}
window.closeSavedFiltersModal = closeSavedFiltersModal;

function saveCurrentFilterPreset() {
    var doSave = function (name) {
        if (!name) return;
        try {
            var presets = JSON.parse(localStorage.getItem('dtbrands_reseller_filter_presets') || '[]');
            presets.push({ name: name, savedAt: new Date().toISOString() });
            localStorage.setItem('dtbrands_reseller_filter_presets', JSON.stringify(presets));
        } catch {
            /* ignore localStorage preset persistence error */
        }
        showWsToast(' Saved filter preset: ' + name);
        closeSavedFiltersModal();
    };
    if (typeof window.dtShowPromptModal === 'function') {
        window.dtShowPromptModal('Enter a name for this filter preset:', 'My Custom Filter', doSave, {
            title: 'Save Filter Preset',
        });
    }
}
window.saveCurrentFilterPreset = saveCurrentFilterPreset;

/* ── Order Detail Modal Controller ── */
function openWsOrderModal(orderId) {
    var modal = document.getElementById('wsOrderDetailsModal') || document.getElementById('resellerOrderModal');
    if (modal) {
        modal.classList.add('active');
    } else {
        showWsToast(' Viewing Order Details for #' + orderId);
    }
}
window.openWsOrderModal = openWsOrderModal;

function closeWsOrderModal() {
    var modal = document.getElementById('wsOrderDetailsModal') || document.getElementById('resellerOrderModal');
    if (modal) modal.classList.remove('active');
}
window.closeWsOrderModal = closeWsOrderModal;

// ── Global Window Function Exposer ──
(function () {
    window.switchWsTab = switchWsTab;
    window.setOverviewFilter = setOverviewFilter;
    window.filterByPriceTier = filterByPriceTier;
    window.handleWholesalerLogout = handleWholesalerLogout;
    window.initResellerApp = initResellerApp;
    window.checkResellerSecurity = checkResellerSecurity;
    window.closeRoleGateModal = closeRoleGateModal;
    window.openWsCatalogCategoryModal = openWsCatalogCategoryModal;
    window.closeWsCatalogCategoryModal = closeWsCatalogCategoryModal;
    window.openWalletTopupModal = openWalletTopupModal;
    window.closeWalletTopupModal = closeWalletTopupModal;
    window.closeEditAddressDrawer = closeEditAddressDrawer;
    window.selectGstMode = selectGstMode;
    window.validateGstinInput = validateGstinInput;
    window.toggleSameAsBillingAddress = toggleSameAsBillingAddress;
    window.updateWholesaleCartBadge = updateWholesaleCartBadge;
    window.updateWholesaleWishlistBadge = updateWholesaleWishlistBadge;
    window.animateTargetGauge = animateTargetGauge;
    window.showWsToast = showWsToast;
    window.toggleSidebar = toggleSidebar;
    window.getResellerCustomers = getResellerCustomers;
    window.saveResellerCustomers = saveResellerCustomers;
    window.renderCrmCustomers = renderCrmCustomers;
    window.updateCrmCounts = updateCrmCounts;
    window.filterCustomersByTag = filterCustomersByTag;
    window.handleCustomerSearch = handleCustomerSearch;
    window.clearCustomerSearch = clearCustomerSearch;
    window.openCustomerProfileModal = openCustomerProfileModal;
    window.closeCustomerProfileModal = closeCustomerProfileModal;
    window.switchProfileTab = switchProfileTab;
    window.openAddCustomerModal = openAddCustomerModal;
    window.closeAddCustomerModal = closeAddCustomerModal;
    window.handleSaveCustomerSubmit = handleSaveCustomerSubmit;
    window.setCustWhatsappSame = setCustWhatsappSame;
    window.toggleCustTagChip = toggleCustTagChip;
    window.syncCustTagChips = syncCustTagChips;
    window.insertCustNotePrompt = insertCustNotePrompt;
    window.handleSmartPinAutoFill = handleSmartPinAutoFill;
    window.handleSmartInputChange = handleSmartInputChange;
    window.clearSmartInput = clearSmartInput;
    window.openResellerQuickOrderDrawer = openResellerQuickOrderDrawer;
    window.closeResellerQuickOrderDrawer = closeResellerQuickOrderDrawer;
    window.handleQoCustomerSearchInput = handleQoCustomerSearchInput;
    window.handleQoCustomerSearchFocus = handleQoCustomerSearchFocus;
    window.clearQoCustomerSearch = clearQoCustomerSearch;
    window.selectQoCustomer = selectQoCustomer;
    window.resetQoCustomerSelection = resetQoCustomerSelection;
    window.handleQoCustomerChange = handleQoCustomerChange;
    window.handleQoProductSearchInput = handleQoProductSearchInput;
    window.handleQoProductSearchFocus = handleQoProductSearchFocus;
    window.clearQoProductSearch = clearQoProductSearch;
    window.selectQoProduct = selectQoProduct;
    window.resetQoProductSelection = resetQoProductSelection;
    window.handleQoProductChange = handleQoProductChange;
    window.calculateQoProfit = calculateQoProfit;
    window.showQoProductSearch = showQoProductSearch;
    window.hideQoProductSearch = hideQoProductSearch;
    window.addQoProduct = addQoProduct;
    window.removeQoItem = removeQoItem;
    window.selectQoItemColor = selectQoItemColor;
    window.selectQoItemSize = selectQoItemSize;
    window.setQoItemQty = setQoItemQty;
    window.stepQoItemQty = stepQoItemQty;
    window.setQoItemSellPrice = setQoItemSellPrice;
    window.selectQoPaymentMethod = selectQoPaymentMethod;
    window.resetQoForNewOrder = resetQoForNewOrder;
    window.copyQoOrderNumber = copyQoOrderNumber;
    window.sendQoOrderWhatsApp = sendQoOrderWhatsApp;
    window.toggleQoAddressEditor = toggleQoAddressEditor;
    window.scheduleQoLiveQuote = scheduleQoLiveQuote;
    window.handleQuickOrderSubmit = handleQuickOrderSubmit;
    window.openRepeatOrderModal = openRepeatOrderModal;
    window.closeRepeatOrderModal = closeRepeatOrderModal;
    window.recalcRepeatOrderTotal = recalcRepeatOrderTotal;
    window.handleRepeatOrderConfirm = handleRepeatOrderConfirm;
    window.openAddNoteModal = openAddNoteModal;
    window.closeAddNoteModal = closeAddNoteModal;
    window.handleSaveNoteSubmit = handleSaveNoteSubmit;
    window.openScheduleFollowupModal = openScheduleFollowupModal;
    window.closeScheduleFollowupModal = closeScheduleFollowupModal;
    window.handleSaveFollowupSubmit = handleSaveFollowupSubmit;
    window.markFollowupCompleted = markFollowupCompleted;
    window.deleteFollowupTask = deleteFollowupTask;
    window.sendCustomerWhatsAppFollowup = sendCustomerWhatsAppFollowup;
    window.setFollowupDatePreset = setFollowupDatePreset;
    window.insertFollowupTaskPrompt = insertFollowupTaskPrompt;
    window.filterFollowups = filterFollowups;
    window.handleFollowupSearch = handleFollowupSearch;
    window.clearFollowupSearch = clearFollowupSearch;
    window.renderDashboardCrmWidgets = renderDashboardCrmWidgets;
    window.renderTopCustomersList = renderTopCustomersList;
    window.switchTopCustomersPeriod = switchTopCustomersPeriod;
    window.handleGlobalSearch = handleGlobalSearch;
    window.sendCustomerWhatsAppMessage = sendCustomerWhatsAppMessage;
    window.exportCustomersCSV = exportCustomersCSV;
    window.openMobileSearchOverlay = openMobileSearchOverlay;
    window.closeMobileSearchOverlay = closeMobileSearchOverlay;
    window.handleMobileSearchInput = handleMobileSearchInput;
    window.clearMobileGlobalSearch = clearMobileGlobalSearch;
    window.clearGlobalSearch = clearGlobalSearch;
    window.exportProfitLedgerCSV = exportProfitLedgerCSV;
    window.openResellerNotificationsModal = openResellerNotificationsModal;
    window.closeResellerNotificationsModal = closeResellerNotificationsModal;
    window.renderProfitLedger = renderProfitLedger;
    window.renderFollowupsTable = renderFollowupsTable;
    window.populateRecommendationSelect = populateRecommendationSelect;
    window.generateCustomerRecommendations = generateCustomerRecommendations;
    window.pitchProductToCustomerWhatsApp = pitchProductToCustomerWhatsApp;
    window.convertNumberToIndianWords = convertNumberToIndianWords;
    window.openSavedFiltersModal = openSavedFiltersModal;
    window.closeSavedFiltersModal = closeSavedFiltersModal;
    window.filterOrdersTable = filterOrdersTable;
    window.clearOrdersSearch = clearOrdersSearch;
    window.setOrderStatusFilter = setOrderStatusFilter;
    window.filterReportsByCategory = filterReportsByCategory;
    window.handleReportSearch = handleReportSearch;
    window.clearReportSearch = clearReportSearch;
    window.viewOrderDetails = viewOrderDetails;
    window.closeOrderDetailsModal = closeOrderDetailsModal;
    window.filterTrackingOrders = filterTrackingOrders;
    window.selectTrackingOrder = selectTrackingOrder;
    window.copyAwbNumber = copyAwbNumber;
    window.repeatWholesaleOrder = repeatWholesaleOrder;
    window.saveCurrentFilterPreset = saveCurrentFilterPreset;
    window.renderOrdersView = renderOrdersView;
    window.renderReportsView = renderReportsView;
    window.renderTrackingTab = renderTrackingTab;
    window.handleCreateTicket = handleCreateTicket;
    window.renderTicketsView = renderTicketsView;
    window.renderAddressBookData = renderAddressBookData;
    window.directAddWholesaleToCart = directAddWholesaleToCart;
    window.toggleWholesaleWishlist = toggleWholesaleWishlist;
    window.openQuickOrderModal = openQuickOrderModal;
    window.shareWholesaleProduct = shareWholesaleProduct;
    window.shareProductCard = shareProductCard;
    window.closeBillInvoiceModal = closeBillInvoiceModal;
    window.downloadCurrentInvoicePdf = downloadCurrentInvoicePdf;
    window.printInvoiceSheet = printInvoiceSheet;
    window.printWholesaleReport = printWholesaleReport;
    window.openPrintableAuditReportModal = openPrintableAuditReportModal;
    window.closePrintableAuditReportModal = closePrintableAuditReportModal;
    window.downloadAuditReportPdf = downloadAuditReportPdf;
    window.printAuditReportClean = printAuditReportClean;
    window.openFullWalletModal = openFullWalletModal;
    window.closeFullWalletModal = closeFullWalletModal;
    window.openVipTierModal = openVipTierModal;
    window.closeVipTierModal = closeVipTierModal;
    window.toggleEditAddressSection = toggleEditAddressSection;
    window.openDateRangePicker = openDateRangePicker;
    window.applyDatePreset = applyDatePreset;
    window.applyCustomDateRange = applyCustomDateRange;
    window.handleGlobalQuickSearch = handleGlobalQuickSearch;
    window.exportReportsToCsv = exportReportsToCsv;
    window.slideTrendingProducts = slideTrendingProducts;
    window.slideForYouProducts = slideForYouProducts;
    window.slidePriceBoxes = slidePriceBoxes;
    window.clearCategoryOnlyFilter = clearCategoryOnlyFilter;
    window.clearSubCategoryOnlyFilter = clearSubCategoryOnlyFilter;
    window.clearPriceOnlyFilter = clearPriceOnlyFilter;
    window.resetCatalogFilter = resetCatalogFilter;
    window.getWholesaleTier = getWholesaleTier;
    window.setTopupAmount = setTopupAmount;
    window.handleProcessWalletTopup = handleProcessWalletTopup;
    window.requestCreditLimitBoost = requestCreditLimitBoost;
    window.requestWalletWithdrawal = requestWalletWithdrawal;
    window.closeDateRangeModal = closeDateRangeModal;
    window.clearAllCatalogFilters = clearAllCatalogFilters;

    document.addEventListener('click', function (e) {
        var custSearchWrap = document.querySelector('#qoCustSearchRow .ws-qo-search-wrap');
        var custResultsBox = document.getElementById('qoCustomerSearchResults');
        if (custResultsBox && custSearchWrap && !custSearchWrap.contains(e.target)) {
            custResultsBox.style.display = 'none';
        }

        var prodSearchWrap = document.querySelector('#qoProdSearchRow .ws-qo-search-wrap');
        var prodResultsBox = document.getElementById('qoProductSearchResults');
        if (prodResultsBox && prodSearchWrap && !prodSearchWrap.contains(e.target)) {
            prodResultsBox.style.display = 'none';
        }
    });
})();

/* ── Reseller Live Margin Calculator & Smart Share Builder (/api/reseller.php calculate_margin) ── */
(function initResellerMarginCard() {
    function mount() {
        if (document.getElementById('dtResellerMarginCard')) return;
        var anchor = document.getElementById('wsDispatchSectionWrap') || document.getElementById('wsMainAddressSectionWrap');
        if (!anchor || !anchor.parentNode) return;
        if (!window.b2bUser || Number(window.b2bUser.id || 0) <= 0) return;

        var card = document.createElement('div');
        card.id = 'dtResellerMarginCard';
        card.style.cssText =
            'background:#FAF8F4;border:1.5px solid var(--ws-gold-border,#D4AF37);border-radius:14px;padding:16px;margin-top:16px;margin-bottom:18px;box-shadow:0 4px 14px rgba(138,104,31,0.08);';
        card.innerHTML =
            '<div style="margin-bottom:12px;">' +
            '<h3 style="margin:0;font-size:15px;font-weight:800;color:#14110E;">Margin Calculator &amp; Boutique Share Link</h3>' +
            '<div style="font-size:12px;color:#6B5D45;">Live D1 reseller rate, custom margin (5%–50%) &amp; your personal WhatsApp pitch</div></div>' +
            '<form id="dtMarginCalcForm" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;align-items:end;">' +
            '<label style="font-size:11px;font-weight:700;color:#5A4B31;">Single-Piece Product<select id="dtMcProd" required style="width:100%;margin-top:4px;padding:8px;border:1px solid #DCD2BE;border-radius:8px;background:#FFF;"></select></label>' +
            '<label style="font-size:11px;font-weight:700;color:#5A4B31;">Your Margin (%)<input id="dtMcPct" type="number" min="5" max="50" value="20" required style="width:100%;margin-top:4px;padding:8px;border:1px solid #DCD2BE;border-radius:8px;background:#FFF;"></label>' +
            '<button type="submit" id="dtMcBtn" style="padding:9px 14px;border-radius:8px;border:none;background:#14110E;color:#FFDB7C;font-size:12px;font-weight:800;cursor:pointer;">Calculate Margin</button></form>' +
            '<div id="dtMcResult" style="display:none;margin-top:12px;padding:12px;border-radius:10px;background:#FFF8E7;border:1px solid #E9D39A;font-size:12.5px;color:#14110E;"></div>';
        anchor.parentNode.appendChild(card);

        var sel = document.getElementById('dtMcProd');
        var prods = (Array.isArray(window.allProducts) ? window.allProducts : []).filter(function (p) {
            return p && String(p.selling_type || '').toLowerCase() !== 'full_set';
        });
        if (sel) {
            sel.innerHTML = prods.length
                ? prods
                      .slice(0, 80)
                      .map(function (p) {
                          return '<option value="' + (Number(p.id) || 0) + '">' + _dtEscB2b(p.name || p.title || 'SKU') + '</option>';
                      })
                      .join('')
                : '<option value="">No single-piece products</option>';
        }
        var hdr = card.querySelector('h3');
        if (hdr && hdr.parentNode && !document.getElementById('dtRsExportCatBtn')) {
            var expLink = document.createElement('a');
            expLink.id = 'dtRsExportCatBtn';
            expLink.href = '/api/reseller.php?action=export_catalog&format=csv';
            expLink.textContent = 'Export Catalog CSV';
            expLink.style.cssText = 'display:inline-block;margin-top:6px;font-size:11px;font-weight:800;color:#8A681F;text-decoration:underline;';
            hdr.parentNode.appendChild(expLink);
        }

        var form = document.getElementById('dtMarginCalcForm');
        if (form) {
            form.addEventListener('submit', function (ev) {
                ev.preventDefault();
                var pid = Number((document.getElementById('dtMcProd') || {}).value || 0);
                var pct = Math.max(5, Math.min(50, Number((document.getElementById('dtMcPct') || {}).value || 20)));
                var btn = document.getElementById('dtMcBtn');
                var box = document.getElementById('dtMcResult');
                if (!pid || !box) return;
                if (btn) btn.disabled = true;
                fetch('/api/reseller.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: dtJsonHeaders(),
                    body: JSON.stringify({ action: 'calculate_margin', product_id: pid, margin_percent: pct, csrf_token: dtGetCsrfToken() }),
                })
                    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
                    .then(function (res) {
                        box.style.display = 'block';
                        if (res.ok && res.d && res.d.success && res.d.product) {
                            var pr = res.d.product;
                            var waHref = 'https://wa.me/?text=' + encodeURIComponent(String(pr.whatsapp_share_text || ''));
                            box.innerHTML =
                                '<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">' +
                                '<span>Base: <strong>₹' + Number(pr.reseller_base_price || 0).toLocaleString('en-IN') + '</strong></span>' +
                                '<span>Profit (' + Number(pr.margin_percent || pct) + '%): <strong style="color:#047857;">+₹' + Number(pr.reseller_profit || 0).toLocaleString('en-IN') + '</strong></span>' +
                                '<span>Client Price: <strong>₹' + Number(pr.final_customer_price || 0).toLocaleString('en-IN') + '</strong></span></div>' +
                                '<a href="' + _dtEscB2b(waHref) + '" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:7px 12px;border-radius:8px;background:#16A34A;color:#FFF;font-size:12px;font-weight:700;text-decoration:none;">Share Pitch on WhatsApp</a>';
                        } else {
                            box.textContent = (res.d && (res.d.message || res.d.error)) || 'Could not calculate margin.';
                        }
                    })
                    .catch(function () {
                        box.style.display = 'block';
                        box.textContent = 'Network error while calculating margin.';
                    })
                    .finally(function () { if (btn) btn.disabled = false; });
            });
        }
    }

    function refreshMcProds() {
        var sel = document.getElementById('dtMcProd');
        if (!sel) return mount();
        var prods = (Array.isArray(window.allProducts) ? window.allProducts : []).filter(function (p) {
            return p && String(p.selling_type || '').toLowerCase() !== 'full_set';
        });
        if (prods.length) {
            sel.innerHTML = prods.slice(0, 200).map(function (p) {
                return '<option value="' + (Number(p.id) || 0) + '">' + _dtEscB2b(p.name || p.title || 'SKU') + '</option>';
            }).join('');
        }
    }
    document.addEventListener('dt:dashboard:refreshed', refreshMcProds);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(mount, 400); });
    else setTimeout(mount, 400);
})();

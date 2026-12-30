(function () {
    'use strict';
function _dtEscB2b(v) {
    return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

    /* ── Real Database Orders & Tickets Roster (Empty by Default, Hydrated from Live Database) ── */
    var activeOrdersList = Array.isArray(window.b2bOrders) ? window.b2bOrders.slice() : [];
    var activeTicketsList = [];
    var activeGstMode = 'gst';
    var currentOrderStatusFilter = 'all';

    /* ── Unified Luxury Designer Toast Helper ── */
    window.showWsToast = function (msg, explicitType) {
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
    };
    window.showToast = window.showWsToast;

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

    function checkRetailerSecurity() {
        var gateModal = document.getElementById('wsRoleGateModal');
        if (
            window.b2bRoleMismatch ||
            !window.b2bUser ||
            (Number(window.b2bUser.id || 0) <= 0 && !window.b2bUser.email)
        ) {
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

    window.closeRoleGateModal = function () {
        var gateModal = document.getElementById('wsRoleGateModal');
        if (gateModal) gateModal.classList.remove('active');
    };

    /* ── Universal Modal Show & Hide Engine ── */
    window.showModal = function (modalId) {
        var modal = typeof modalId === 'string' ? document.getElementById(modalId) : modalId;
        if (!modal) return;
        modal.classList.add('active');
        modal.style.setProperty('display', 'flex', 'important');
        modal.style.setProperty('opacity', '1', 'important');
        modal.style.setProperty('visibility', 'visible', 'important');
        modal.style.setProperty('pointer-events', 'auto', 'important');
        modal.style.setProperty('z-index', '2500000', 'important');
    };

    window.hideModal = function (modalId) {
        var modal = typeof modalId === 'string' ? document.getElementById(modalId) : modalId;
        if (!modal) return;
        modal.classList.remove('active');
        modal.style.removeProperty('display');
        modal.style.removeProperty('opacity');
        modal.style.removeProperty('visibility');
        modal.style.removeProperty('pointer-events');
        modal.style.removeProperty('z-index');
    };

    /* ── Retail Wallet Controller ── */
    window.openFullWalletModal = function () {
        if (window.DT_B2B && typeof window.DT_B2B.renderFullWalletPassbook === 'function') {
            window.DT_B2B.renderFullWalletPassbook();
        }
        window.showModal('wsFullWalletModal');
        if (window.DT_B2B && typeof window.DT_B2B.refreshWalletLive === 'function') {
            window.DT_B2B.refreshWalletLive('retailer');
        }
    };

    window.closeFullWalletModal = function () {
        window.hideModal('wsFullWalletModal');
    };

    window.openVipTierModal = function () {
        window.showModal('wsVipTierModal');
    };

    window.closeVipTierModal = function () {
        window.hideModal('wsVipTierModal');
    };

    window.openWalletTopupModal = function () {
        window.showModal('wsWalletTopupModal');
    };

    window.closeWalletTopupModal = function () {
        window.hideModal('wsWalletTopupModal');
    };

    /* ── Tab Navigation Controller ── */
    window.switchWsTab = function (tabName) {
        document.querySelectorAll('.ws-nav-item').forEach(function (el) {
            el.classList.remove('active');
        });
        document.querySelectorAll('.ws-tab-pane').forEach(function (el) {
            el.classList.remove('active');
        });
        document.querySelectorAll('.ws-dock-btn').forEach(function (el) {
            el.classList.remove('active');
        });

        var targetPaneId = 'tabPane' + tabName.charAt(0).toUpperCase() + tabName.slice(1);
        var targetPane = document.getElementById(targetPaneId);
        if (targetPane) targetPane.classList.add('active');

        // Sidebar highlight
        var items = document.querySelectorAll('.ws-nav-item');
        items.forEach(function (btn) {
            if (btn.getAttribute('onclick') && btn.getAttribute('onclick').includes(tabName)) {
                btn.classList.add('active');
            }
        });

        // Mobile dock highlight
        var dockBtn = document.getElementById('dockBtn' + tabName.charAt(0).toUpperCase() + tabName.slice(1));
        if (dockBtn) dockBtn.classList.add('active');

        // Auto close mobile drawer
        window.toggleSidebar(false);

        // Live SQL sync when entering dynamic data tabs
        if (
            window.DT_B2B &&
            typeof window.DT_B2B.refreshDashboardLive === 'function' &&
            (tabName === 'tracking' ||
                tabName === 'orders' ||
                tabName === 'reports' ||
                tabName === 'support' ||
                tabName === 'overview' ||
                tabName === 'details' ||
                tabName === 'gst' ||
                tabName === 'address')
        ) {
            window.DT_B2B.refreshDashboardLive('retailer', { quiet: true });
        }

        // Scroll to top
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    /* ── Responsive Sidebar Drawer / Desktop Toggle ── */
    window.toggleSidebar = function (force) {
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
    };

    /* ── Load Retailer Profile & State (Real Database Hydration) ── */
    window.loadSavedRetailerData = function () {
        var b2b = window.b2bUser || {};
        var userRaw = localStorage.getItem('dtbrands_user');
        var localUser = userRaw ? JSON.parse(userRaw) : {};
        var user = Object.assign({}, localUser, b2b);

        var name = user.name || 'B2B Retailer';
        var company = user.companyName || user.company_name || '';
        var phone = user.rawPhone || (user.phone ? user.phone.replace(/[^0-9]/g, '').slice(-10) : '');
        var email = user.email || '';
        var gstType = user.gst_type || (user.gstin ? 'gst' : 'non_gst');
        var gstNum = user.gstin || user.gst_number || '';

        var hdrName = document.getElementById('headerUserName');
        if (hdrName && name !== 'B2B Retailer') hdrName.textContent = name;
        var sideName = document.getElementById('sideUserName');
        if (sideName && name !== 'B2B Retailer') sideName.textContent = name;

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
                pNameVal === 'b2b retailer' ||
                (user.name && profName.value !== user.name && document.activeElement !== profName))
        ) {
            profName.value = name !== 'B2B Retailer' ? name : '';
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
                pEmailVal === 'retailer@dtbrands.in' ||
                (email && profEmail.value !== email && document.activeElement !== profEmail))
        ) {
            profEmail.value = email;
        }

        // Populate GST form cleanly (respecting active user edits)
        if (!window.__dtGstDirty) {
            if (typeof window.selectGstMode === 'function') window.selectGstMode(gstType, true);
            var compEl = document.getElementById('wsCompanyName');
            var gstEl = document.getElementById('wsGstNumber');
            if (compEl && company && document.activeElement !== compEl) compEl.value = company;
            if (gstEl && gstNum && document.activeElement !== gstEl) gstEl.value = gstNum;
        }

        // Populate Address Book & Shipping data
        if (typeof renderAddressBookData === 'function') {
            renderAddressBookData(user);
        }
    };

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

        fetch('/api/retailer.php', {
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
                    if (document.getElementById('sideUserName'))
                        document.getElementById('sideUserName').textContent = name;
                    if (document.getElementById('wsCurrentPass')) document.getElementById('wsCurrentPass').value = '';
                    if (document.getElementById('wsNewPass')) document.getElementById('wsNewPass').value = '';
                    window.showWsToast(res.message || 'Retailer profile updated in live database!', 'success');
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

        fetch('/api/retailer.php', {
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
                        window.DT_B2B.syncPartnerProfileAndTaxDom(window.b2bUser, 'retailer', window.b2bOrders);
                    }
                    if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                        window.DT_B2B.refreshDashboardLive('retailer', { quiet: true });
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

    window.toggleSameAsBillingAddress = function (isSame) {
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
    };

    function renderAddressBookData(user) {
        user = user || {};
        var comp =
            user.companyName || user.company_name || user.business_name || user.name || 'Registered Retailer Account';
        var gstNum = user.gst_number || user.gstin || 'Unregistered / Exempt';
        var name = user.name || 'Authorized Buyer';
        var phone = user.phone || '';
        var billAddr = user.address || 'Commercial Retail Storefront Address';
        var billCity = user.city || 'Surat';
        var billState = user.state || 'Gujarat';
        var billPin = user.pincode || '395002';

        var bCompEl = document.getElementById('addrPreviewBillingComp');
        var bFullEl = document.getElementById('addrPreviewBillingFull');
        var bAttnEl = document.getElementById('addrPreviewBillingAttn');
        if (bCompEl) bCompEl.textContent = comp;
        if (bFullEl)
            bFullEl.innerHTML = `${_dtEscB2b(billAddr)}<br>${_dtEscB2b(billCity)}, ${_dtEscB2b(billState)} - ${_dtEscB2b(billPin)} (GSTIN: <strong>${_dtEscB2b(gstNum)}</strong>)`;
        if (bAttnEl) bAttnEl.textContent = `Attn: ${name} (${phone})`;

        var isSame = user.shipping_same_as_billing !== false;
        var chk = document.getElementById('wsSameAsBillingCheckbox');
        if (chk) chk.checked = isSame;
        window.toggleSameAsBillingAddress(isSame);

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

    window.toggleEditAddressSection = function (sectionType) {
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
            window.closeEditAddressDrawer();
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
                var dispatchInp = dispatchWrap.querySelector('input, textarea');
                if (dispatchInp) dispatchInp.focus();
            }
        } else {
            if (mainWrap) mainWrap.style.display = 'block';
            if (dispatchWrap) dispatchWrap.style.display = 'block';
        }
    };

    window.closeEditAddressDrawer = function () {
        var drawer = document.getElementById('wsAddressEditDrawer');
        var mainWrap = document.getElementById('wsMainAddressSectionWrap');
        var dispatchWrap = document.getElementById('wsDispatchSectionWrap');
        if (drawer) drawer.style.display = 'none';
        if (mainWrap) mainWrap.style.display = 'none';
        if (dispatchWrap) dispatchWrap.style.display = 'none';
    };

    window.loadSavedRetailerData = function () {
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
            user.companyName || user.company_name || user.business_name || user.name || 'Registered Retailer Account';
        var gstNum = user.gst_number || user.gstin || 'Unregistered / Exempt';
        var name = user.name || 'Authorized Buyer';
        var phone = user.rawPhone || (user.phone ? user.phone.replace(/[^0-9]/g, '').slice(-10) : '');
        var billAddr = user.address || 'Commercial Retail Storefront Address';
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
        window.toggleSameAsBillingAddress(isSame);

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
    };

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

        var mComp = document.getElementById('wsMainCompName')
            ? document.getElementById('wsMainCompName').value.trim()
            : '';
        var mPhone = document.getElementById('wsMainContactPhone')
            ? document.getElementById('wsMainContactPhone').value.trim()
            : '';
        var mAddr = document.getElementById('wsFullAddress')
            ? document.getElementById('wsFullAddress').value.trim()
            : '';
        var mCity = document.getElementById('wsCity') ? document.getElementById('wsCity').value.trim() : '';
        var mState = document.getElementById('wsStateSelect') ? document.getElementById('wsStateSelect').value : '';
        var mPin = document.getElementById('wsPincode') ? document.getElementById('wsPincode').value.trim() : '';

        // If user is editing ONLY the dispatch hub / delivery address
        if (isDispatchVisible && !isMainVisible) {
            if (!mComp)
                mComp = currentUser.companyName || currentUser.company_name || currentUser.name || 'Retailer Partner';
            if (!mPhone)
                mPhone =
                    currentUser.rawPhone ||
                    (currentUser.phone ? currentUser.phone.replace(/[^0-9]/g, '').slice(-10) : '');
            if (!mAddr) mAddr = currentUser.address || currentUser.address_line1 || 'Commercial Market Address';
            if (!mCity) mCity = currentUser.city || 'Surat';
            if (!mState) mState = currentUser.state || 'Gujarat';
            if (!mPin) mPin = currentUser.pincode || '395002';
        } else {
            // Main billing section is visible: validate required billing fields
            if (!mAddr || !mCity || !mPin) {
                window.showWsToast('Please enter your complete address, city, and 6-digit PIN code.', 'error');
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
                window.showWsToast(
                    'Please enter godown address, city, and 6-digit PIN code for custom dispatch.',
                    'error'
                );
                return false;
            }

            customShipping = {
                warehouse_name: sWarehouse || 'Primary Storefront Dispatch Hub',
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
            if (bCompEl) bCompEl.textContent = mComp || user.name || 'Registered Retailer';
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
                    (user.name || mComp || 'Authorized Buyer') +
                    ' (+91 ' +
                    (mPhone || user.phone || 'Not provided') +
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
                if (dispatchTrans)
                    dispatchTrans.textContent = 'Preferred Hub: BlueDart Express / Surat Goods Transporter';
            } else if (customShipping) {
                if (dispatchBadge)
                    dispatchBadge.innerHTML =
                        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-2px; margin-right:4px;"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>Dispatch: Custom Godown';
                if (dispatchTitle) dispatchTitle.textContent = customShipping.warehouse_name;
                if (dispatchFull)
                    dispatchFull.innerHTML =
                        _dtEscB2b(customShipping.address) +
                        '<br>' +
                        _dtEscB2b(customShipping.city) +
                        ', ' +
                        _dtEscB2b(customShipping.state) +
                        ' - ' +
                        _dtEscB2b(customShipping.pincode) +
                        ' • Ph: ' +
                        _dtEscB2b(customShipping.receiver_phone);
                if (dispatchTrans) dispatchTrans.textContent = 'Preferred Hub: ' + customShipping.transporter;
            }

            if (typeof window.closeEditAddressDrawer === 'function') window.closeEditAddressDrawer();
            window.showWsToast(successMsg || 'Address details saved successfully!', 'success');
        }

        function restoreBtn() {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML =
                    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#111827" stroke-width="2.2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg> <span>Save Address</span>';
            }
        }

        fetch('/api/retailer.php', {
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
    window.selectGstMode = function (mode, isAutoHydrate) {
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
    };

    /* ── Indian GSTIN Validation ── */
    window.validateGstinInput = function (input) {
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
    };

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

    function renderOrdersView(orders) {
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
                '<tr><td colspan="7" style="text-align:center; padding:30px; color:#6B6358;">No matching retail orders found.</td></tr>';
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
                    <td class="ws-order-id-cell" style="white-space:nowrap;"><span style="font-weight:800; padding:3px 9px; background:#FAF8F4; border:1px solid rgba(212,175,55,0.35); border-radius:6px; white-space:nowrap; display:inline-block;">${_dtEscB2b(o.id)}</span></td>
                    <td style="color:#6B6358; font-weight:600; font-size:0.78rem; white-space:nowrap;">${_dtEscB2b(o.date)}</td>
                    <td>
                        <div class="ws-prod-mini-cell">
                            <img src="${_dtEscB2b(o.image)}" alt="${_dtEscB2b(o.productName)}" class="ws-prod-mini-img" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                            <div>
                                <strong style="font-size:0.84rem; color:var(--ws-text-main); font-family:var(--ws-font-serif);">${_dtEscB2b(o.productName)}</strong>
                                <div style="font-size:0.72rem; color:var(--ws-text-muted);">SKU: ${_dtEscB2b(o.sku)} • ${_dtEscB2b(o.courier)}</div>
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
                            ${window.DT_B2B && window.DT_B2B.renderOrderActionButton ? window.DT_B2B.renderOrderActionButton(o, 'retailer', true) : ''}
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
                    <div class="dt-ord-act-row">${window.DT_B2B && window.DT_B2B.renderOrderActionButton ? window.DT_B2B.renderOrderActionButton(o, 'retailer', false) : ''}</div>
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
                        <div class="dt-ord-act-row">${window.DT_B2B && window.DT_B2B.renderOrderActionButton ? window.DT_B2B.renderOrderActionButton(o, 'retailer', false) : ''}</div>
                    `;
                overList.appendChild(card);
            });
            overviewContainer.appendChild(overList);
        }
    }

    /* ── Helper: Get Tier ── */
    window.getWholesaleTier = function (ordersCount) {
        if (ordersCount >= 800) return { name: 'Tier 5', tag: 'PLATINUM', discount: '15%' };
        if (ordersCount >= 450) return { name: 'Tier 4', tag: 'DIAMOND', discount: '12.5%' };
        if (ordersCount >= 250) return { name: 'Tier 3', tag: 'GOLD', discount: '10%' };
        if (ordersCount >= 50) return { name: 'Tier 2', tag: 'SILVER', discount: '5%' };
        return { name: 'Tier 1', tag: 'NON VIP', discount: '0%' };
    };

    /* ── Helper: Open VIP Modal ── */
    window.openVipTierModal = function () {
        var modal = document.getElementById('wsVipTierModal');
        if (modal) modal.classList.add('active');
    };

    /* ── Filter Orders Controller ── */
    window.filterOrdersTable = function () {
        var input = document.getElementById('wsOrdersSearchInput');
        var search = (input ? input.value : '').toLowerCase().trim();
        var clearBtn = document.getElementById('wsOrdersSearchClear');
        if (clearBtn) clearBtn.style.display = search ? 'flex' : 'none';

        var filtered = activeOrdersList.filter(function (o) {
            if (window.DT_B2B && typeof window.DT_B2B.matchOrderByStatusAndQuery === 'function') {
                return window.DT_B2B.matchOrderByStatusAndQuery(o, currentOrderStatusFilter, search);
            }
            var matchStatus =
                currentOrderStatusFilter === 'all' ||
                String(o.status || '').toLowerCase() === String(currentOrderStatusFilter || '').toLowerCase();
            var matchSearch =
                !search ||
                String(o.id || '')
                    .toLowerCase()
                    .includes(search) ||
                String(o.productName || '')
                    .toLowerCase()
                    .includes(search) ||
                String(o.courier || '')
                    .toLowerCase()
                    .includes(search) ||
                String(o.awb || '')
                    .toLowerCase()
                    .includes(search);
            return matchStatus && matchSearch;
        });
        renderOrdersView(filtered);
    };

    window.clearOrdersSearch = function () {
        var input = document.getElementById('wsOrdersSearchInput');
        if (input) {
            input.value = '';
            input.focus();
        }
        var clearBtn = document.getElementById('wsOrdersSearchClear');
        if (clearBtn) clearBtn.style.display = 'none';
        window.filterOrdersTable();
    };

    window.setOrderStatusFilter = function (status, btn) {
        currentOrderStatusFilter = status;
        if (btn && btn.parentElement) {
            btn.parentElement.querySelectorAll('button').forEach(function (b) {
                b.classList.remove('active');
            });
            btn.classList.add('active');
        }
        window.filterOrdersTable();
    };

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
        lightning:
            '<svg class="ws-ico gold ws-ico-sm" style="margin-right:3px;" viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>',
        target: '<svg class="ws-ico gold ws-ico-sm" style="margin-right:3px;" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle></svg>',
        crown: '<svg class="ws-ico" style="width:13px;height:13px;margin-right:3px;stroke:#FFFFFF;" viewBox="0 0 24 24"><polygon points="2 4 5 18 19 18 22 4 16 11 12 2 8 11 2 4"></polygon></svg>',
        shield: '<svg class="ws-ico gold ws-ico-sm" style="margin-right:3px;" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>',
        repeat: '<svg class="ws-ico gold ws-ico-sm" style="margin-right:3px;" viewBox="0 0 24 24"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>',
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
        var real =
            window.DT_B2B && typeof window.DT_B2B.calcRealAnalytics === 'function'
                ? window.DT_B2B.calcRealAnalytics(orders, 'retailer')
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
        var pendingOrders = orders.filter(function (o) {
            var s = (o.status || '').toLowerCase();
            return ['pending', 'processing', 'in transit', 'in_transit', 'shipped'].indexOf(s) !== -1;
        }).length;
        var avgOrderVal = real ? real.avgOrderValue : totalOrders > 0 ? Math.round(totalSpend / totalOrders) : 0;
        var gstCredit = real ? real.gstInputCredit : 0;

        var tierName = totalOrders >= 50 ? 'Tier 2: Silver' : 'Tier 1: Non-VIP';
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
                    label: 'Active Restock Lots',
                    val: totalOrders + ' Lots',
                    pill: totalOrders > 0 ? 'Active' : '0 Active',
                    isGold: true,
                },
                {
                    label: 'Store Units Procured',
                    val: totalUnits + ' Pcs',
                    pill: totalUnits > 0 ? 'Verified DB Qty' : '0 Pcs',
                    isGold: false,
                },
                {
                    label: 'Units In Progress',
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
            var taxableSum = Math.max(0, totalSpend - gstCredit);
            cards = [
                {
                    label: 'Gross Retail Spend',
                    val: '₹' + totalSpend.toLocaleString('en-IN'),
                    pill: 'Gross Volume',
                    isGold: true,
                },
                {
                    label: 'Taxable Subtotal',
                    val: '₹' + taxableSum.toLocaleString('en-IN'),
                    pill: gstCredit > 0 ? 'Excl. GST' : 'Tax Inclusive',
                    isGold: false,
                },
                {
                    label: 'GST Recorded',
                    val: '₹' + gstCredit.toLocaleString('en-IN'),
                    pill: gstCredit > 0 ? 'GSTR-2B Ready' : 'Price Incl.',
                    isGold: false,
                },
                {
                    label: 'Net Settled',
                    val: '₹' + totalSpend.toLocaleString('en-IN'),
                    pill: totalOrders + ' Orders',
                    isGold: true,
                },
            ];
        } else {
            cards = [
                {
                    label: 'Retail Account Tier',
                    val: totalOrders >= 50 ? 'Tier 2' : 'Tier 1',
                    pill: totalOrders + ' / 50 Orders',
                    isGold: true,
                },
                {
                    label: 'Total Store Orders',
                    val: String(totalOrders),
                    pill: pendingOrders + ' In Progress',
                    isGold: false,
                },
                { label: 'Restocked Quantity', val: totalUnits + ' Pcs', pill: 'Consignments', isGold: false },
                {
                    label: 'Total Retail Turnover',
                    val: '₹' + totalSpend.toLocaleString('en-IN'),
                    pill: 'Gross Volume',
                    isGold: true,
                },
            ];
        }

        return {
            sub:
                totalOrders > 0
                    ? 'Live Database Retail Sales, Inventory Mix & Dispatch Performance'
                    : 'Zero active retail consignments recorded. Place stock orders from the live catalog.',
            cards: cards,
            chartTitle:
                mode === 'sales'
                    ? 'Store Restock Units (Pcs)'
                    : mode === 'revenue'
                      ? 'Retail Turnover Volume (₹)'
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
                          '</strong> this cycle. Just <strong>₹' +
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
            catTitle: WS_ICONS.dress + ' Category Retail Breakdown',
            cats: cats,
            kpis: [
                {
                    label: 'Avg. Consignment Value',
                    num: '₹' + avgOrderVal.toLocaleString('en-IN'),
                    sub: totalOrders > 0 ? 'Verified Average' : 'No orders placed',
                },
                {
                    label: 'Orders Dispatched',
                    num: real ? real.dispatchText : '0 Dispatched',
                    sub: WS_ICONS.lightning + ' ' + (real && real.topCourier ? real.topCourier : 'Awaiting Orders'),
                },
                {
                    label: 'GST Input Tax Credit',
                    num: '₹' + gstCredit.toLocaleString('en-IN'),
                    sub: WS_ICONS.shield + (gstCredit > 0 ? ' Recorded GST ITC' : ' Tax Included in Price'),
                },
                {
                    label: 'Fulfillment Rate',
                    num: real ? real.fulfillmentRateText : '0%',
                    sub: WS_ICONS.repeat + ' ' + totalOrders + ' Consignments Recorded',
                },
            ],
            milestoneBadge: tierName + ' (Active)',
            milestoneVal: tierName + ' Member',
            milestoneOrders: (real ? real.totalOrders : totalOrders) + ' / ' + (real ? real.nextTierTarget : 50) + ' Orders',
            milestonePct: real ? real.tierPct : Math.min(100, Math.round((totalOrders / 50) * 100)),
            milestoneDesc:
                'Complete <strong>' +
                tierRem +
                ' more orders</strong> to automatically unlock <strong>Tier 2: Silver</strong> with extra margin rebate!',
        };
    }

    window.updateDashboardAnalytics = function () {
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
    };

    window.setOverviewFilter = function (mode, btn) {
        analyticsMode = mode;
        if (btn && btn.parentElement) {
            btn.parentElement.querySelectorAll('button').forEach(function (b) {
                b.classList.remove('active');
            });
            btn.classList.add('active');
        }
        window.updateDashboardAnalytics();
        window.showWsToast(' Switched to ' + mode.toUpperCase() + ' Analytics Mode');
    };

    /* ── Date Range Modal Controller ── */
    window.openDateRangePicker = function () {
        var sEl = document.getElementById('customStartDate');
        var eEl = document.getElementById('customEndDate');
        try {
            var nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
            var fmt = function (d) {
                return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
            };
            var d30 = new Date(nowIst.getFullYear(), nowIst.getMonth(), nowIst.getDate() - 29);
            if (eEl && (!eEl.value || currentSelectedDateRange !== 'custom')) eEl.value = fmt(nowIst);
            if (sEl && (!sEl.value || currentSelectedDateRange !== 'custom')) sEl.value = fmt(d30);
        } catch (_e) {}
        window.showModal('wsDateRangeModal');
    };

    window.closeDateRangeModal = function () {
        window.hideModal('wsDateRangeModal');
    };

    window.applyDatePreset = function (presetKey, label) {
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

        window.closeDateRangeModal();
        window.updateDashboardAnalytics();
        window.showWsToast(' Applied Date Filter: ' + label);
    };

    window.applyCustomDateRange = function () {
        var s = document.getElementById('customStartDate').value;
        var e = document.getElementById('customEndDate').value;
        if (!s || !e) {
            if (typeof window.showWsToast === 'function')
                window.showWsToast('Please select both start and end dates.', 'error');
            return;
        }
        if (new Date(s) > new Date(e)) {
            if (typeof window.showWsToast === 'function')
                window.showWsToast('Start date cannot be after end date.', 'error');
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

        window.closeDateRangeModal();
        window.updateDashboardAnalytics();
        window.showWsToast(' Applied Custom Calendar Range: ' + label);
    };

    window.handleGlobalQuickSearch = function (input) {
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
            window.viewOrderDetails(match);
        }
    };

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
                    <td class="ws-order-id-cell" style="white-space:nowrap;">${_dtEscB2b(o.id)}</td>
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
                            <span class="ws-order-id-cell" style="font-size:0.90rem;">${_dtEscB2b(o.id)}</span>
                            <span style="font-size:0.72rem; color:var(--ws-text-muted); margin-left:6px; display:inline-flex; align-items:center; gap:3px;">
                                <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                                <span>${_dtEscB2b(o.date)}</span>
                            </span>
                        </div>
                        <span class="ws-status-badge delivered" style="font-size:0.65rem; display:inline-flex; align-items:center; gap:3px;">
                            <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
                            <span>5% GST Verified</span>
                        </span>
                    </div>

                    <div class="ws-mob-rep-body">
                        <img src="${_dtEscB2b(o.image)}" alt="${_dtEscB2b(o.productName)}" class="ws-mob-rep-img" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                        <div class="ws-mob-rep-info">
                            <h4 style="font-size:0.88rem; font-weight:700; color:var(--ws-text-main); line-height:1.25; margin-bottom:2px;">${_dtEscB2b(o.productName)}</h4>
                            <div style="font-size:0.74rem; color:var(--ws-text-muted);">
                                SKU: <strong>${_dtEscB2b(o.sku)}</strong> • HSN: <strong style="color:var(--ws-gold-primary); font-family:monospace;">${_dtEscB2b(o.hsn)}</strong>
                            </div>
                            <div style="font-size:0.76rem; font-weight:700; color:var(--ws-text-main); margin-top:2px;">
                                Quantity Lot: <span style="color:var(--ws-gold-primary);">${_dtEscB2b(o.qty)} Pcs</span>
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
                            <span style="color:var(--ws-text-sub); font-size:0.72rem; font-weight:600;">${_dtEscB2b(String(o.payment || '').split('(')[0])}</span>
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

    window.filterReportsByCategory = function (category, btn) {
        currentReportCategoryFilter = category;
        if (btn && btn.parentElement) {
            btn.parentElement.querySelectorAll('button').forEach(function (b) {
                b.classList.remove('active');
            });
            btn.classList.add('active');
        }
        renderReportsView(activeOrdersList);
    };

    window.handleReportSearch = function (val) {
        currentReportSearchQuery = val.trim();
        var clearBtn = document.getElementById('reportSearchClear');
        if (clearBtn) clearBtn.style.display = val.trim() ? 'flex' : 'none';
        renderReportsView(activeOrdersList);
    };

    window.clearReportSearch = function () {
        var input = document.getElementById('reportSearchInput');
        if (input) {
            input.value = '';
            input.focus();
        }
        var clearBtn = document.getElementById('reportSearchClear');
        if (clearBtn) clearBtn.style.display = 'none';
        currentReportSearchQuery = '';
        renderReportsView(activeOrdersList);
    };

    /* ── Formal Printable Retail Procurement Audit Report ── */
    window.printWholesaleReport = function () {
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
                user.companyName ||
                user.company_name ||
                user.business_name ||
                user.name ||
                'Registered Retailer Account';
            var gst = user.gst_number || user.gstin || 'Unregistered / Exempt';
            var rep = user.name || 'Authorized Buyer';

            var repInfoEl = document.getElementById('auditReportBuyerInfo');
            if (repInfoEl) {
                var genDate = new Date().toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                });
                repInfoEl.innerHTML = `
                        <strong>${_dtEscB2b(comp)}</strong> (GSTIN: <strong>${_dtEscB2b(gst)}</strong>)<br>
                        Authorized Retailer: ${rep} • Period: FY 2026-27<br>
                        Report Generated: ${genDate}
                    `;
            }

            var tbody = document.getElementById('auditReportTbody');
            if (tbody) {
                tbody.innerHTML = '';
                if (!activeOrdersList || activeOrdersList.length === 0) {
                    tbody.innerHTML =
                        '<tr><td colspan="10" style="text-align:center; padding:24px; color:#888;">No procurement records found for this retailer account.</td></tr>';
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
                                <td><strong>${_dtEscB2b(o.id)}</strong></td>
                                <td>${_dtEscB2b(o.date)}</td>
                                <td>${_dtEscB2b(o.hsn)}</td>
                                <td>${_dtEscB2b(o.productName)}</td>
                                <td>${_dtEscB2b(o.qty)} Pcs</td>
                                <td>₹${Number(o.subtotal).toLocaleString('en-IN')}</td>
                                <td>₹${Number(o.tax).toLocaleString('en-IN')}</td>
                                <td><strong>₹${Number(o.total).toLocaleString('en-IN')}</strong></td>
                                <td>${_dtEscB2b(o.payment)}</td>
                            `;
                        tbody.appendChild(tr);
                    });

                    if (document.getElementById('auditTotalSub'))
                        document.getElementById('auditTotalSub').textContent = '₹' + totalSub.toLocaleString('en-IN');
                    if (document.getElementById('auditTotalTax'))
                        document.getElementById('auditTotalTax').textContent = '₹' + totalTax.toLocaleString('en-IN');
                    if (document.getElementById('auditTotalGrand'))
                        document.getElementById('auditTotalGrand').textContent =
                            '₹' + totalGrand.toLocaleString('en-IN');
                    if (document.getElementById('auditTotalQty'))
                        document.getElementById('auditTotalQty').textContent = totalQty + ' Pcs';
                }
            }

            window.showModal('wsPrintableAuditReportModal');
        } else {
            window.print();
        }
    };

    window.openPrintableAuditReportModal = function () {
        window.printWholesaleReport();
    };

    window.closePrintableAuditReportModal = function () {
        window.hideModal('wsPrintableAuditReportModal');
    };

    /* ── Export Reports to CSV ── */
    window.exportReportsToCsv = function () {
        if (!activeOrdersList || activeOrdersList.length === 0) {
            window.showWsToast('No consignment records available to export.');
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
        link.setAttribute('download', `DT_Brands_Retailer_Report_${new Date().toISOString().slice(0, 10)}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 1000);
        window.showWsToast('CSV Spreadsheet downloaded successfully.');
    };

    /* ── Export Wallet Statement to CSV ── */
    window.downloadWalletStatement = function () {
        if (window.DT_B2B && typeof window.DT_B2B.exportRealWalletCsv === 'function') {
            return window.DT_B2B.exportRealWalletCsv('retailer');
        }
    };

    /* ── Render Support Tickets ── */
    function renderTicketsView() {
        var liveTickets = Array.isArray(window.b2bTickets) ? window.b2bTickets : activeTicketsList;
        if (window.DT_B2B && typeof window.DT_B2B.renderTickets === 'function') {
            window.DT_B2B.renderTickets(liveTickets, 'retailer');
            return;
        }
    }

    window.handleCreateTicket = function (e) {
        e.preventDefault();
        var form = document.getElementById('wsTicketForm');
        var orderId = document.getElementById('ticketOrderId').value;
        var category = document.getElementById('ticketCategory').value;
        var message = document.getElementById('ticketMessage').value.trim();

        if (!message) {
            if (typeof window.showWsToast === 'function') window.showWsToast('Please enter issue narrative', 'error');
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
                'retailer',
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
                        window.showWsToast(res.message || 'Support ticket created!', 'success');
                    },
                    onError: function (errMsg) {
                        if (submitBtn) {
                            submitBtn.disabled = false;
                            submitBtn.innerHTML = prevBtnHtml;
                        }
                        window.showWsToast(errMsg || 'Could not create support ticket.', 'error');
                    },
                }
            );
        } else if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = prevBtnHtml;
        }
    };

    /* ── Order Details Modal ── */
    window.viewOrderDetails = function (o) {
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
                        <img src="${_dtEscB2b(itImg)}" alt="${_dtEscB2b(itName)}" style="width:64px; height:80px; border-radius:8px; object-fit:cover; border:1px solid var(--ws-border); flex-shrink:0; background:#FAF8F4;" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                        <div style="flex:1; min-width:0;">
                            <h4 style="font-size:0.92rem; font-weight:800; color:var(--ws-text-main); margin-bottom:4px; line-height:1.3; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${_dtEscB2b(itName)}</h4>
                            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
                                <span style="font-size:0.72rem; font-weight:600; background:#FAF8F4; padding:2px 6px; border-radius:4px; border:1px solid var(--ws-border); color:var(--ws-text-sub);">SKU: ${_dtEscB2b(itSku)}</span>
                                <span style="font-size:0.72rem; font-weight:600; background:#FAF8F4; padding:2px 6px; border-radius:4px; border:1px solid var(--ws-border); color:var(--ws-text-sub);">${_dtEscB2b(itVariant)}</span>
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
                    <img src="${_dtEscB2b(o.image || '/assets/images/no-image.svg')}" alt="${_dtEscB2b(o.productName)}" style="width:72px; height:90px; border-radius:8px; object-fit:cover; border:1px solid var(--ws-border); flex-shrink:0; background:#FAF8F4;" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';">
                    <div style="flex:1; min-width:0;">
                        <h4 style="font-size:0.96rem; font-weight:800; color:var(--ws-text-main); margin-bottom:4px; line-height:1.3;">${_dtEscB2b(o.productName)}</h4>
                        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
                            <span style="font-size:0.72rem; font-weight:600; background:#FAF8F4; padding:2px 6px; border-radius:4px; border:1px solid var(--ws-border); color:var(--ws-text-sub);">SKU: ${_dtEscB2b(o.sku || 'LOT-RT')}</span>
                            <span style="font-size:0.72rem; font-weight:600; background:#FAF8F4; padding:2px 6px; border-radius:4px; border:1px solid var(--ws-border); color:var(--ws-text-sub);">HSN: ${_dtEscB2b(o.hsn || '5407')}</span>
                            <span style="font-size:0.72rem; font-weight:600; background:#FAF8F4; padding:2px 6px; border-radius:4px; border:1px solid var(--ws-border); color:var(--ws-text-sub);">${_dtEscB2b(o.color || 'Silk Assorted')}</span>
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
                    <div style="font-weight:600; color:var(--ws-text-main); line-height:1.4;">${_dtEscB2b(fullAddress)}</div>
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
                        <div style="font-size:0.92rem; font-weight:800; color:var(--ws-text-main); margin-top:2px;">${_dtEscB2b(o.date || o.created_at || 'Recently Placed')}</div>
                    </div>
                    <div style="text-align:right;">
                        <div style="font-size:0.72rem; text-transform:uppercase; font-weight:700; letter-spacing:0.5px; color:var(--ws-text-muted); margin-bottom:3px;">Consignment Status</div>
                        <span class="ws-status-badge ${_dtEscB2b(String(orderStatus).toLowerCase().replace(/[^a-z0-9]/g, '-'))}" style="font-size:0.75rem; padding:4px 10px;">${_dtEscB2b(orderStatus)}</span>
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
                        <span style="color:var(--ws-text-sub); font-weight:600;">Retail Margin Discount</span>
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
                        <div style="font-weight:700; color:var(--ws-text-main); margin-top:2px;">${_dtEscB2b(courierDisplay)}</div>
                    </div>
                    <div>
                        <div style="color:var(--ws-text-muted); font-size:0.70rem; text-transform:uppercase; font-weight:700;">Payment Mode</div>
                        <div style="font-weight:700; color:var(--ws-text-main); margin-top:2px;">${_dtEscB2b(paymentMode)}</div>
                    </div>
                </div>
            `;

        if (footer) {
            var oDetKeyAttr = String(o.order_number || o.id || '').replace(/"/g, '&quot;');
            footer.innerHTML = `
                    <div class="dt-ord-act-row" style="margin-top:0; margin-bottom:8px;">${window.DT_B2B && window.DT_B2B.renderOrderActionButton ? window.DT_B2B.renderOrderActionButton(o, 'retailer', false) : ''}</div>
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
    };

    window.repeatWholesaleOrder = function (o) {
        window.closeOrderDetailsModal();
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
            window.updateWholesaleCartBadge();
            if (typeof window.openCartDrawer === 'function') {
                window.openCartDrawer();
            } else {
                window.showWsToast(' ' + o.productName + ' added to retail cart!');
            }
        } catch {
            /* fallback toast when cart JSON parsing fails */
            window.showWsToast(' Added to cart!');
        }
    };

    window.closeOrderDetailsModal = function () {
        var modal = document.getElementById('wsOrderDetailsModal');
        if (modal) modal.classList.remove('active');
    };

    /* ── Indian Currency Number to Words Converter ── */
    window.convertNumberToIndianWords = function (num) {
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
    };

    /* ── Official GST Tax Invoice Modal & Print PDF ── */
    window.openBillInvoiceModal = function (o) {
        if (typeof window.closeOrderDetailsModal === 'function') {
            window.closeOrderDetailsModal();
        }
        if (window.DT_B2B && typeof window.DT_B2B.openRealInvoiceModal === 'function') {
            window.DT_B2B.openRealInvoiceModal(o, 'retailer');
            return;
        }
    };

    window.closeBillInvoiceModal = function () {
        window.hideModal('wsBillInvoiceModal');
    };

    window.downloadCurrentInvoicePdf = function () {
        if (window.DT_PDF && window.DT_PDF.currentOrder) {
            window.DT_PDF.downloadTaxInvoicePdf(window.DT_PDF.currentOrder, window.b2bUser);
        }
    };

    window.printInvoiceSheet = function () {
        if (window.DT_PDF && typeof window.DT_PDF.printElementClean === 'function') {
            var cur = window.DT_PDF.currentOrder || window._dtActiveInvoiceOrder || {};
            window.DT_PDF.printElementClean(
                'invoicePrintArea',
                'DT Brands Tax Invoice #' + (cur.id || cur.order_number || '')
            );
        } else {
            window.print();
        }
    };

    window.downloadAuditReportPdf = function () {
        if (window.DT_PDF && typeof window.DT_PDF.downloadReportPdf === 'function') {
            var lbl = document.getElementById('selectedDateRangeLabel');
            window.DT_PDF.downloadReportPdf(
                activeOrdersList,
                window.b2bUser,
                'DT BRANDS RETAIL PROCUREMENT AUDIT',
                lbl ? lbl.textContent : ''
            );
        }
    };

    window.printAuditReportClean = function () {
        if (window.DT_PDF && typeof window.DT_PDF.printElementClean === 'function') {
            window.DT_PDF.printElementClean('wsPrintableAuditSheet', 'Retail Procurement Audit Statement');
        } else {
            window.print();
        }
    };

    /* ── Trending & For You Products Slider Scrolling ── */
    window.slideTrendingProducts = function (dir) {
        var track = document.getElementById('wsTrendingSliderTrack');
        if (!track) return;
        var scrollAmount = track.offsetWidth * 0.75 * dir;
        track.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    };

    window.slideForYouProducts = function (dir) {
        var track = document.getElementById('wsForYouSliderTrack');
        if (!track) return;
        var scrollAmount = track.offsetWidth * 0.75 * dir;
        track.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    };

    window.slidePriceBoxes = function (dir) {
        var track = document.getElementById('wsPriceSliderTrack');
        if (!track) return;
        var scrollAmount = track.offsetWidth * 0.75 * dir;
        track.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    };

    /* ── Unified Real-Time Category & Price Store Filter Engine ── */
    /* ── Unified Real-Time Category, Sub-Category & Price Store Filter Engine ── */
    var activePriceTier = null;
    var activeCatalogCategory = 'All';
    var activeCatalogSubCategory = 'all_sub';
    var activeCatalogSubCategoryLabel = '';

    /* ── SQL-Driven Category & Sub-Category Taxonomy (No Hardcoded Static Map) ── */

    window.filterByPriceTier = function (maxPrice, cardElem) {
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
    };

    window.selectWsCategory = function (catName) {
        if (catName === 'All') {
            window.closeWsCatalogCategoryModal();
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
        window.renderSubCategoriesInModal(catName);
    };

    window.selectWsSubCategory = function (catName, subFilter, subLabel) {
        window.closeWsCatalogCategoryModal();
        if (typeof window.switchWsTab === 'function') {
            window.switchWsTab('trending');
        }
        activeCatalogCategory = catName;
        activeCatalogSubCategory = subFilter || 'all_sub';
        activeCatalogSubCategoryLabel = subFilter === 'all_sub' ? '' : subLabel;
        applyUnifiedCatalogFilterEngine(true);
    };

    window.clearCategoryOnlyFilter = function () {
        activeCatalogCategory = 'All';
        activeCatalogSubCategory = 'all_sub';
        activeCatalogSubCategoryLabel = '';
        applyUnifiedCatalogFilterEngine(false);
    };

    window.clearSubCategoryOnlyFilter = function () {
        activeCatalogSubCategory = 'all_sub';
        activeCatalogSubCategoryLabel = '';
        applyUnifiedCatalogFilterEngine(false);
    };

    window.clearPriceOnlyFilter = function () {
        activePriceTier = null;
        document.querySelectorAll('.ws-price-box-card').forEach(function (c) {
            c.classList.remove('active');
        });
        applyUnifiedCatalogFilterEngine(false);
    };

    window.clearAllCatalogFilters = function () {
        activeCatalogCategory = 'All';
        activeCatalogSubCategory = 'all_sub';
        activeCatalogSubCategoryLabel = '';
        activePriceTier = null;
        document.querySelectorAll('.ws-price-box-card').forEach(function (c) {
            c.classList.remove('active');
        });
        applyUnifiedCatalogFilterEngine(false);
    };

    window.resetCatalogFilter = function () {
        window.clearAllCatalogFilters();
    };

    window.renderMainCategoriesInModal = function () {
        if (window.DT_B2B && typeof window.DT_B2B.renderMainCategoriesModal === 'function') {
            window.DT_B2B.renderMainCategoriesModal();
        }
    };

    window.renderSubCategoriesInModal = function (catName) {
        if (window.DT_B2B && typeof window.DT_B2B.renderSubCategoriesModal === 'function') {
            window.DT_B2B.renderSubCategoriesModal(catName);
        }
    };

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
                window.showWsToast('Showing All Available Retail Lots', 'filter');
            } else if (activeCatalogSubCategory && activeCatalogSubCategory !== 'all_sub') {
                window.showWsToast(activeCatalogSubCategoryLabel + ' (' + matchCount + ' Lots Available)', 'filter');
            } else if (activeCatalogCategory !== 'All' && activePriceTier !== null) {
                window.showWsToast(
                    activeCatalogCategory +
                        ' Under ₹' +
                        Number(activePriceTier).toLocaleString('en-IN') +
                        ' (' +
                        matchCount +
                        ' Lots)',
                    'filter'
                );
            } else if (activeCatalogCategory !== 'All') {
                window.showWsToast(activeCatalogCategory + ' (' + matchCount + ' Lots Available)', 'filter');
            } else if (activePriceTier !== null) {
                window.showWsToast(
                    'Under ₹' +
                        Number(activePriceTier).toLocaleString('en-IN') +
                        ' (' +
                        matchCount +
                        ' Lots Available)',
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

    window.openWsCatalogCategoryModal = function () {
        if (window.DT_B2B && typeof window.DT_B2B.openCategoryModal === 'function') {
            window.DT_B2B.openCategoryModal(activeCatalogCategory);
            return;
        }
        var modal = document.getElementById('wsCatalogCategoryModal');
        if (modal) window.showModal('wsCatalogCategoryModal');
    };

    window.closeWsCatalogCategoryModal = function () {
        window.hideModal('wsCatalogCategoryModal');
    };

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

    /* ── Direct Add Retail Lot to Cart lives at global scope below (avoid self-recursive IIFE wrapper) ── */
    window.openQuickOrderModal = function (prodOrId) {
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
        var userRaw = localStorage.getItem('dtbrands_user');
        var user = userRaw ? JSON.parse(userRaw) : {};
        var company = user.companyName || 'Retail Buyer';
        var gst = user.gst_number || 'Non-GST';

        var retailUnit = Number(prod.effective_price ?? prod.price ?? prod.retail_price ?? prod.wholesale_price ?? 0);
        var text =
            `👑 *RETAIL BULK LOT INQUIRY — DT BRAND'S B2B*\n\n` +
            `*Product:* ${prod.name}${prod.sku ? ` (SKU: ${prod.sku})` : ''}\n` +
            (prod.hsn ? `*HSN Code:* ${prod.hsn}\n` : '') +
            `*Retail B2B Price:* ${retailUnit > 0 ? '₹' + retailUnit + ' / Pc' : 'to be confirmed'}\n` +
            (Number(prod.moq) > 0 ? `*Minimum Order Qty (MOQ):* ${Number(prod.moq)} Pcs\n` : '') +
            (prod.tier_prices ? `*Lot Pricing:* ${prod.tier_prices}\n` : '') +
            `\n` +
            `*Buyer Business:* ${company}\n` +
            `*GSTIN:* ${gst}\n` +
            `*Representative:* ${user.name || 'Member'} (${user.phone || ''})\n\n` +
            `Please confirm lot availability, dispatch turnaround and proforma payment details.`;

        var waUrl = `https://api.whatsapp.com/send?phone=917046363528&text=${encodeURIComponent(text)}`;
        window.open(waUrl, '_blank', 'noopener,noreferrer');
    };

    /* ── Retailer Wishlist Controller ── */
    window.toggleWholesaleWishlist = function (productId, btn) {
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
                window.showWsToast(added ? ' Saved ' + p.name + ' to Wishlist' : 'Removed from Wishlist');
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
            if (typeof window.showWsToast === 'function') window.showWsToast('Item removed from Procurement Wishlist');
        } else {
            wish.push({ id: productId });
            if (btn) btn.classList.add('active');
            if (typeof window.showWsToast === 'function') window.showWsToast('Saved to B2B Procurement Wishlist');
        }
        localStorage.setItem('dtbrands_wishlist', JSON.stringify(wish));
    };

    /* ── Share Retail Lot (Triggers Smart Share or WhatsApp) ── */
    window.shareWholesaleProduct = function (prod) {
        if (typeof window.shareProductCard === 'function' && prod && prod.id) {
            window.shareProductCard(prod.id);
            return;
        }
        var shareUnit = Number(prod.effective_price ?? prod.price ?? prod.retail_price ?? prod.wholesale_price ?? 0);
        var shareMrp = Number(prod.old_price || prod.mrp || prod.retail_price || 0);
        var text =
            `*DT BRAND'S B2B RETAIL LOT*\n\n` +
            `*Product:* ${prod.name}${prod.sku ? ` (SKU: ${prod.sku})` : ''}\n` +
            `*Retail B2B Price:* ${shareUnit > 0 ? '₹' + shareUnit + ' / Pc' : 'to be confirmed'}${shareMrp > shareUnit ? ` (Retail MRP: ₹${shareMrp})` : ''}\n` +
            (Number(prod.moq) > 0 ? `*MOQ:* ${Number(prod.moq)} Pcs Pack\n` : '') +
            (prod.fabric ? `*Fabric:* ${prod.fabric}\n` : '') +
            (prod.tier_prices ? `*Lot Rates:* ${prod.tier_prices}\n` : '') +
            `\n` +
            `Explore live retail portal: ${window.location.origin}/retailer.php`;
        var waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
        window.open(waUrl, '_blank', 'noopener,noreferrer');
    };

    /* ── Global Product Card Share Function (Matches shop.php Smart Share) ── */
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
                    'Check out ' +
                        p.name +
                        " Retail at DT Brand's: " +
                        window.location.origin +
                        '/product.php?id=' +
                        p.id
                );
            window.open(waUrl, '_blank', 'noopener,noreferrer');
        }
    };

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
            return typeof d.raw_val === 'number'
                ? d.raw_val
                : parseFloat(String(d.val || '').replace(/[^0-9.]/g, '')) || 0;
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

    /* ── Animate Target Gauge Percentage Count-up ── */
    window.animateTargetGauge = function (targetPercent) {
        var valEl = document.getElementById('targetGaugeVal');
        var fillEl = document.getElementById('targetGaugeFill');
        var tipGlow = document.getElementById('targetGaugeIndicatorGlow');
        var tipDot = document.getElementById('targetGaugeIndicatorDot');
        if (!valEl) return;

        var target = typeof targetPercent === 'number' && !isNaN(targetPercent) ? targetPercent : 0;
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
    };

    /* ── Retailer Logout ── */
    window.handleWholesalerLogout = function () {
        var doLogout = function () {
            try {
                localStorage.removeItem('dtbrands_user');
            } catch {
                /* ignore localStorage unavailability */
            }
            window.location.href = '/logout.php?redirect=' + encodeURIComponent('/account.php?tab=login&logged_out=1');
        };
        if (typeof window.dtShowConfirmModal === 'function') {
            window.dtShowConfirmModal('Are you sure you want to log out of the Retailer Portal?', doLogout, {
                title: 'Confirm Logout',
                okText: 'Log Out',
            });
        } else {
            doLogout();
        }
    };

    /* ── Initialize Application ── */
    function initRetailerApp() {
        if (!checkRetailerSecurity()) return;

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

        window.loadSavedRetailerData();
        if (window.DT_B2B && typeof window.DT_B2B.hydrateDashboard === 'function') {
            if (typeof window.DT_B2B.syncCatalogDomIfStale === 'function') {
                window.DT_B2B.syncCatalogDomIfStale();
            }
            if (typeof window.DT_B2B.setPortalSync === 'function') {
                window.DT_B2B.setPortalSync(function () {
                    activeOrdersList = Array.isArray(window.b2bOrders) ? window.b2bOrders.slice() : [];
                    activeTicketsList = Array.isArray(window.b2bTickets) ? window.b2bTickets.slice() : [];
                    window.loadSavedRetailerData();
                    window.updateDashboardAnalytics();
                    renderOrdersView(activeOrdersList);
                    renderReportsView(activeOrdersList);
                    renderTrackingTab(activeOrdersList);
                    renderTicketsView();
                    window.renderRealSalesChart('zigzag');
                    var rGauge =
                        window.b2bKpis && typeof window.b2bKpis.gauge_percent === 'number'
                            ? window.b2bKpis.gauge_percent
                            : 0;
                    window.animateTargetGauge(rGauge);
                });
            }
            window.DT_B2B.hydrateDashboard('retailer', activeOrdersList);
        }
        window.updateDashboardAnalytics();
        renderOrdersView(activeOrdersList);
        renderReportsView(activeOrdersList);
        renderTrackingTab(activeOrdersList);
        renderTicketsView();
        window.renderRealSalesChart('zigzag');

        var realGaugeVal =
            window.b2bKpis && typeof window.b2bKpis.gauge_percent === 'number' ? window.b2bKpis.gauge_percent : 0;
        window.animateTargetGauge(realGaugeVal);
        window.updateWholesaleCartBadge();
        if (window.DT_B2B && typeof window.DT_B2B.startLiveSync === 'function') {
            window.DT_B2B.startLiveSync('retailer');
        }
    }

    /* ── Live Shipment Tracking Controller ── */
    var activeTrackOrderId =
        Array.isArray(activeOrdersList) && activeOrdersList.length > 0 ? activeOrdersList[0].id : null;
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

    window.selectTrackingOrder = function (orderId) {
        activeTrackOrderId = orderId;
        renderTrackingTab(activeOrdersList, orderId);
        var hero = document.getElementById('wsActiveTrackHero');
        if (hero) {
            hero.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        window.showWsToast('Loaded tracking timeline for ' + orderId, 'order');
    };

    window.filterTrackingOrders = function (status, btn) {
        currentTrackFilter = status;
        if (btn && btn.parentElement) {
            btn.parentElement.querySelectorAll('button').forEach(function (b) {
                b.classList.remove('active');
            });
            btn.classList.add('active');
        }
        renderTrackingTab(activeOrdersList, activeTrackOrderId);
    };

    window.copyAwbNumber = function (awb) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard
                .writeText(awb)
                .then(function () {
                    window.showWsToast(' AWB ' + awb + ' copied to clipboard!');
                })
                .catch(function () {
                    window.showWsToast('AWB: ' + awb);
                });
        } else {
            window.showWsToast('AWB: ' + awb);
        }
    };

    /* ── Retail VIP Tier Controller ── */
    window.getWholesaleTier = function (orderCount) {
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
                discount: 'Standard Retail',
                minOrders: 1,
                maxOrders: 50,
                nextGoal: 51 - count + ' orders to Tier 2 Silver',
            };
        }
    };

    window.openVipTierModal = function () {
        window.showModal('wsVipTierModal');
    };

    window.closeVipTierModal = function () {
        window.hideModal('wsVipTierModal');
    };

    /* ── Retail Wallet Controller ── */
    window.openFullWalletModal = function () {
        if (window.DT_B2B && typeof window.DT_B2B.renderFullWalletPassbook === 'function') {
            window.DT_B2B.renderFullWalletPassbook();
        }
        window.showModal('wsFullWalletModal');
        if (window.DT_B2B && typeof window.DT_B2B.refreshWalletLive === 'function') {
            window.DT_B2B.refreshWalletLive('retailer');
        }
    };

    window.closeFullWalletModal = function () {
        window.hideModal('wsFullWalletModal');
    };

    /* ── Edit Billing Address Modal Controller ── */
    window.openEditMainAddressModal = function (addrId) {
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
        window.showModal('wsEditMainAddressModal');
    };

    window.closeEditMainAddressModal = function () {
        window.hideModal('wsEditMainAddressModal');
    };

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
            window.showWsToast('Please enter your complete address, city, and 6-digit PIN code.', 'error');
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

        fetch('/api/retailer.php', {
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
                    window.showWsToast(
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

                if (typeof window.closeEditMainAddressModal === 'function') window.closeEditMainAddressModal();

                var bCompEl = document.getElementById('addrPreviewBillingComp');
                var bFullEl = document.getElementById('addrPreviewBillingFull');
                var bAttnEl = document.getElementById('addrPreviewBillingAttn');
                if (bCompEl) bCompEl.textContent = comp || user.name || 'Registered Retailer';
                if (bFullEl) {
                    var gstTxt = gstin ? ' (GSTIN: <strong>' + _dtEscB2b(gstin) + '</strong>)' : '';
                    bFullEl.innerHTML = _dtEscB2b(addr) + '<br>' + _dtEscB2b(city) + ', ' + _dtEscB2b(state) + ' - ' + _dtEscB2b(pin) + gstTxt;
                }
                if (bAttnEl)
                    bAttnEl.textContent =
                        'Attn: ' +
                        (comp || user.name || 'Authorized Buyer') +
                        ' (+91 ' +
                        (phone || user.phone || '') +
                        ')';

                window.showWsToast(
                    res && res.message
                        ? res.message
                        : 'Registered GST Billing Address updated successfully in live database!',
                    'success'
                );
                if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                    window.DT_B2B.refreshDashboardLive('retailer');
                }
            })
            .catch(function () {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = oldHtml;
                }
                window.showWsToast('Network error updating billing address. Please try again.', 'error');
            });

        return false;
    };

    /* ── Dynamic Warehouse & Secondary Delivery Address Controllers ── */
    window.openAddAddressModal = function () {
        var title = document.getElementById('wsUserAddrModalTitle');
        if (title) title.textContent = 'Add Delivery Address';
        var idEl = document.getElementById('wsUserAddrId');
        if (idEl) idEl.value = '';
        var typeEl = document.getElementById('wsUserAddrType');
        if (typeEl) typeEl.value = 'shipping';
        var recEl = document.getElementById('wsUserAddrRecipient');
        if (recEl) recEl.value = '';
        var phEl = document.getElementById('wsUserAddrPhone');
        if (phEl) phEl.value = '';
        var l1El = document.getElementById('wsUserAddrLine1');
        if (l1El) l1El.value = '';
        var l2El = document.getElementById('wsUserAddrLine2');
        if (l2El) l2El.value = '';
        var cEl = document.getElementById('wsUserAddrCity');
        if (cEl) cEl.value = 'Surat';
        var sEl = document.getElementById('wsUserAddrState');
        if (sEl) sEl.value = 'Gujarat';
        var pEl = document.getElementById('wsUserAddrPincode');
        if (pEl) pEl.value = '395002';
        var defEl = document.getElementById('wsUserAddrIsDefault');
        if (defEl) defEl.checked = false;

        if (typeof window.showModal === 'function') {
            window.showModal('wsUserAddressModal');
        }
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
            window.DT_B2B.selectStateOption(
                sEl,
                window.b2bUser && window.b2bUser.state ? window.b2bUser.state : 'Gujarat'
            );
        } else if (sEl) {
            sEl.value = 'Gujarat';
        }
        var pEl = document.getElementById('wsUserAddrPincode');
        if (pEl) pEl.value = window.b2bUser && window.b2bUser.pincode ? window.b2bUser.pincode : '';
        var defEl = document.getElementById('wsUserAddrIsDefault');
        if (defEl) defEl.checked = !Array.isArray(window.b2bAddresses) || window.b2bAddresses.length === 0;

        if (typeof window.showModal === 'function') {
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

        if (typeof window.showModal === 'function') {
            window.showModal('wsUserAddressModal');
        }
    };

    window.closeUserAddressModal = function () {
        if (typeof window.hideModal === 'function') {
            window.hideModal('wsUserAddressModal');
        }
    };

    window.handleSaveUserAddressForm = function (e) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var id = document.getElementById('wsUserAddrId') ? document.getElementById('wsUserAddrId').value.trim() : '';
        var type = document.getElementById('wsUserAddrType')
            ? document.getElementById('wsUserAddrType').value
            : 'shipping';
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
        var city = document.getElementById('wsUserAddrCity')
            ? document.getElementById('wsUserAddrCity').value.trim()
            : '';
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
            window.showWsToast(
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

        var apiEndpoint =
            window.location.pathname.indexOf('retailer') !== -1
                ? '/api/retailer.php'
                : window.location.pathname.indexOf('reseller') !== -1
                  ? '/api/reseller.php'
                  : '/api/wholesale.php';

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
                    window.showWsToast(res.message || 'Address saved to database successfully!', 'success');
                    if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                        window.DT_B2B.refreshDashboardLive('retailer', { quiet: true });
                    }
                } else {
                    window.showWsToast((res && (res.message || res.error)) || 'Could not save address.', 'error');
                }
            })
            .catch(function () {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = oldHtml;
                }
                window.showWsToast('Network error saving address. Please try again.', 'error');
            });

        return false;
    };

    window.setUserDefaultShipping = function (addrId) {
        if (!addrId) return;
        var apiEndpoint =
            window.location.pathname.indexOf('retailer') !== -1
                ? '/api/retailer.php'
                : window.location.pathname.indexOf('reseller') !== -1
                  ? '/api/reseller.php'
                  : '/api/wholesale.php';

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
                    window.showWsToast(res.message || 'Default shipping destination updated successfully!', 'success');
                    if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                        window.DT_B2B.refreshDashboardLive('retailer', { quiet: true });
                    }
                } else {
                    window.showWsToast(
                        res && res.message ? res.message : 'Failed to update default shipping.',
                        'error'
                    );
                }
            })
            .catch(function () {
                window.showWsToast('Network error updating default shipping destination.', 'error');
            });
    };

    window.deleteUserAddress = function (addrId) {
        if (!addrId) return;
        var performDelete = function () {
            var apiEndpoint =
                window.location.pathname.indexOf('retailer') !== -1
                    ? '/api/retailer.php'
                    : window.location.pathname.indexOf('reseller') !== -1
                      ? '/api/reseller.php'
                      : '/api/wholesale.php';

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
                        window.showWsToast(res.message || 'Address removed from Address Book.', 'success');
                        if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                            window.DT_B2B.refreshDashboardLive('retailer', { quiet: true });
                        }
                    } else {
                        window.showWsToast(res && res.message ? res.message : 'Could not delete address.', 'error');
                    }
                })
                .catch(function () {
                    window.showWsToast('Failed to connect to server while removing address.', 'error');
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

    window.openWalletTopupModal = function () {
        window.showModal('wsWalletTopupModal');
    };

    window.closeWalletTopupModal = function () {
        window.hideModal('wsWalletTopupModal');
    };

    window.setTopupAmount = function (amount, btn) {
        var input = document.getElementById('wsTopupAmountInput');
        if (input) input.value = amount;
        if (btn && btn.parentElement) {
            btn.parentElement.querySelectorAll('button').forEach(function (b) {
                b.classList.remove('active');
            });
            btn.classList.add('active');
        }
    };

    var _retailerWalletTopupBusy = false;
    window.handleProcessWalletTopup = function () {
        if (_retailerWalletTopupBusy) return;
        var input = document.getElementById('wsTopupAmountInput');
        var amount = Number(input ? input.value : 0);
        if (!amount || amount < 1000) {
            if (typeof window.showWsToast === 'function')
                window.showWsToast('Please enter a valid recharge amount (min ₹1,000)', 'error');
            return;
        }
        var channelEl = document.querySelector('input[name="topupChannel"]:checked');
        var channel = channelEl ? channelEl.value : 'rtgs';
        _retailerWalletTopupBusy = true;

        fetch('/api/retailer.php', {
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
                    window.closeWalletTopupModal();
                    if (res.wallet) window.b2bWallet = res.wallet;
                    if (window.DT_B2B && typeof window.DT_B2B.refreshDashboardLive === 'function') {
                        window.DT_B2B.refreshDashboardLive('retailer');
                    }
                    window.showWsToast(
                        res.message ||
                            'Wallet recharge request ₹' + amount.toLocaleString('en-IN') + ' logged for verification.',
                        'success'
                    );
                } else {
                    window.showWsToast(
                        (res && (res.error || res.message)) || 'Could not log wallet recharge.',
                        'error'
                    );
                }
            })
            .catch(function () {
                window.showWsToast('Unable to reach server for wallet recharge.', 'error');
            })
            .finally(function () {
                _retailerWalletTopupBusy = false;
            });
    };

    window.requestCreditLimitBoost = function () {
        if (window.DT_B2B && typeof window.DT_B2B.submitCreditBoost === 'function') {
            window.DT_B2B.submitCreditBoost('retailer');
        }
    };

    window.requestWalletWithdrawal = function () {
        var w = window.b2bWallet || {};
        var currentBal =
            w.withdrawable != null
                ? Number(w.withdrawable)
                : Math.max(0, Number(w.balance || 0) - Number(w.pending_payout || 0));
        if (!Number.isFinite(currentBal) || currentBal <= 0) {
            window.showWsToast('No withdrawable cash wallet balance available.', 'error');
            return;
        }
        if (window.__dtWithdrawBusy) return;
        window.__dtWithdrawBusy = true;
        fetch('/api/retailer.php', {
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
                        window.DT_B2B.refreshDashboardLive('retailer');
                    }
                    window.showWsToast(res.message || 'Payout withdrawal request submitted!', 'success');
                } else {
                    window.showWsToast(
                        (res && (res.error || res.message)) || 'Withdrawal request could not be processed.',
                        'error'
                    );
                }
            })
            .catch(function () {
                window.showWsToast('Unable to submit payout request right now.', 'error');
            })
            .finally(function () {
                window.__dtWithdrawBusy = false;
            });
    };

    /* ── Retail Cart Badge Synchronization ── */
    window.updateWholesaleCartBadge = function () {
        try {
            var raw = localStorage.getItem('dtbrands_cart');
            var cart = raw ? JSON.parse(raw) : [];
            var totalCount = 0;
            if (Array.isArray(cart)) {
                totalCount = cart.reduce(function (acc, item) {
                    return acc + (Number(item.qty) || 1);
                }, 0);
            }
            var dockBadge = document.getElementById('wsDockCartBadge');
            var hdrBadge = document.getElementById('headerCartBadge');
            [dockBadge, hdrBadge].forEach(function (badge) {
                if (badge) {
                    if (totalCount > 0) {
                        badge.textContent = totalCount;
                        badge.style.display = 'flex';
                    } else {
                        badge.style.display = 'none';
                    }
                }
            });
        } catch {
            /* ignore localStorage cart badge sync failure */
        }
    };

    /* ── Retail Wishlist Badge Synchronization ── */
    window.updateWholesaleWishlistBadge = function () {
        try {
            var raw = localStorage.getItem('dtbrands_wishlist');
            var wishlist = raw ? JSON.parse(raw) : [];
            var count = Array.isArray(wishlist) ? wishlist.length : 0;
            var badge = document.getElementById('headerWishlistBadge');
            if (badge) {
                if (count > 0) {
                    badge.textContent = count;
                    badge.style.display = 'flex';
                } else {
                    badge.style.display = 'none';
                }
            }
        } catch {
            /* ignore localStorage wishlist badge sync failure */
        }
    };

    document.addEventListener('DOMContentLoaded', function () {
        initRetailerApp();
        window.updateWholesaleCartBadge();
        window.updateWholesaleWishlistBadge();
        try {
            var qs = new URLSearchParams(window.location.search);
            var urlTab = String(qs.get('tab') || '').trim().toLowerCase();
            var allowedTabs = ['overview', 'orders', 'reports', 'tracking', 'support', 'details', 'gst', 'address', 'trending'];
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
        if (e.key === 'dtbrands_user') {
            initRetailerApp();
        }
        if (e.key === 'dtbrands_cart') {
            window.updateWholesaleCartBadge();
        }
        if (e.key === 'dtbrands_wishlist') {
            window.updateWholesaleWishlistBadge();
        }
    });
})();

// ── Direct Wholesale / Retailer Cart & Wishlist Helper Functions ──
function directAddWholesaleToCart(prodOrId, btn) {
    try {
        var prod =
            typeof prodOrId === 'object' && prodOrId !== null
                ? prodOrId
                : (window.allProducts || []).find(function (p) {
                      return Number(p.id) === Number(prodOrId);
                  }) || null;
        if (!prod || !prod.id) {
            if (typeof window.showWsToast === 'function') {
                window.showWsToast('That product is not in the catalogue any more. Please refresh the page.');
            }
            return;
        }
        var isFullSet = String(prod.selling_type || '').toLowerCase() === 'full_set';
        if (!isFullSet && typeof window.openRetailerVariantPicker === 'function') {
            window.openRetailerVariantPicker(prod, btn);
            return;
        }
        var activeVars = Array.isArray(prod.variants)
            ? prod.variants.filter(function (v) {
                  return v && String(v.status || 'active').toLowerCase() === 'active';
              })
            : [];
        var fullSetPcs = Math.max(
            1,
            Number(prod.full_set_pieces || prod.moq_full_set || activeVars.length || prod.wholesaler_mcq || 1)
        );
        if (typeof window.dtAddToCart === 'function') {
            var added = window.dtAddToCart(
                prod,
                isFullSet
                    ? {
                          qty: 1,
                          full_set_pieces: fullSetPcs,
                          lot_type: 'full_set',
                          size: 'Full Set',
                          color: 'All Colors',
                          openDrawer: true,
                      }
                    : { qty: 1, lot_type: 'single', openDrawer: true }
            );
            if (!added) return;
        } else {
            var unitPrice = Number(prod.effective_price ?? prod.price ?? prod.retail_price ?? prod.wholesale_price ?? 0);
            var setPrice = isFullSet ? Math.round(unitPrice * fullSetPcs * 100) / 100 : unitPrice;
            var raw = localStorage.getItem('dtbrands_cart');
            var cart = raw ? JSON.parse(raw) : [];
            var exists = cart.find(function (item) {
                if (Number(item.product_id || item.id) !== Number(prod.id)) return false;
                var itemFs = String(item.selling_type || item.product_type || '').toLowerCase() === 'full_set';
                return isFullSet ? itemFs : !itemFs;
            });
            if (exists) {
                exists.qty = (Number(exists.qty) || 0) + 1;
                exists.price = setPrice;
                exists.per_piece_price = unitPrice;
                if (isFullSet) exists.full_set_pieces = fullSetPcs;
            } else {
                cart.push({
                    id: prod.id,
                    product_id: prod.id,
                    name: prod.name || prod.title || 'Product',
                    price: setPrice,
                    per_piece_price: unitPrice,
                    wholesale_price: unitPrice,
                    retail_price: Number(prod.retail_price) || Number(prod.old_price) || unitPrice,
                    product_type: isFullSet ? 'full_set' : 'single_piece',
                    selling_type: isFullSet ? 'full_set' : 'single_piece',
                    qty: 1,
                    image: prod.primary_image || prod.image || '/assets/images/no-image.svg',
                    color: isFullSet ? 'All Colors' : '',
                    size: isFullSet ? 'Full Set' : '',
                    moq: 1,
                    mcq: 1,
                    full_set_pieces: isFullSet ? fullSetPcs : 1,
                    category: prod.category || prod.category_name || '',
                });
            }
            localStorage.setItem('dtbrands_cart', JSON.stringify(cart));
            window.cartState = cart;
            if (typeof window.dtSyncCartServer === 'function') window.dtSyncCartServer();
            if (typeof window.renderCart === 'function') window.renderCart();
            if (typeof window.updateGlobalBadges === 'function') window.updateGlobalBadges();
            if (typeof window.openCartDrawer === 'function') window.openCartDrawer();
        }
        if (typeof window.updateWholesaleCartBadge === 'function') window.updateWholesaleCartBadge();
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
        if (typeof window.showWsToast === 'function') {
            window.showWsToast(
                'Added ' + (isFullSet ? 'Full Set (' + fullSetPcs + ' pcs)' : '1 pc') + ' of ' + (prod.name || prod.title) + ' to Cart!'
            );
        }
    } catch (e) {
        console.error('directAddWholesaleToCart error:', e);
    }
}
window.directAddWholesaleToCart = directAddWholesaleToCart;

// ── Luxury Interactive Size / Color / Quantity Picker for Retailer Single-Piece Products ──
window.openRetailerVariantPicker = function (prod) {
    if (!prod || !prod.id) return;
    var existing = document.getElementById('dtRetVarSheetBackdrop');
    if (existing) existing.remove();

    var escH = function (v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    };
    var img = prod.primary_image || prod.image || '/assets/images/no-image.svg';
    var name = String(prod.name || prod.title || 'Product');
    var sku = String(prod.sku || '');
    var price = Math.round(Number(prod.effective_price ?? prod.price ?? prod.retail_price ?? 0));
    var mrp = Math.round(Number(prod.old_price || prod.mrp || 0));
    var disc = mrp > price && price > 0 ? Math.round(((mrp - price) / mrp) * 100) : Number(prod.discount || 0);
    var minQty = Math.max(1, Number((prod.moq_lots && prod.moq_lots.single) || prod.moq_single || prod.moq || 1));

    var colorsSet = [];
    var sizesSet = [];
    var pushUniq = function (arr, val) {
        var s = String(val || '').trim();
        if (s && arr.indexOf(s) === -1) arr.push(s);
    };
    if (Array.isArray(prod.colors)) prod.colors.forEach(function (c) { pushUniq(colorsSet, c); });
    else if (prod.color) String(prod.color).split(',').forEach(function (c) { pushUniq(colorsSet, c); });
    if (Array.isArray(prod.sizes || prod.size)) (prod.sizes || prod.size).forEach(function (s) { pushUniq(sizesSet, s); });
    else if (typeof prod.size === 'string') prod.size.split(',').forEach(function (s) { pushUniq(sizesSet, s); });
    if (Array.isArray(prod.variants)) {
        prod.variants.forEach(function (v) {
            if (!v || String(v.status || 'active').toLowerCase() !== 'active') return;
            if (v.color) pushUniq(colorsSet, v.color);
            if (v.size) pushUniq(sizesSet, v.size);
        });
    }

    var selColor = colorsSet[0] || '';
    var selSize = sizesSet[0] || '';
    var qty = minQty;

    var colorHtml = colorsSet.length
        ? '<div class="dt-rv-group"><label class="dt-rv-lbl">Select Color</label><div class="dt-rv-pills" id="dtRvColors">' +
          colorsSet.map(function (c, i) {
              return '<button type="button" class="dt-rv-pill' + (i === 0 ? ' active' : '') + '" data-val="' + escH(c) + '">' + escH(c) + '</button>';
          }).join('') + '</div></div>'
        : '';
    var sizeHtml = sizesSet.length
        ? '<div class="dt-rv-group"><label class="dt-rv-lbl">Select Size</label><div class="dt-rv-pills" id="dtRvSizes">' +
          sizesSet.map(function (s, i) {
              return '<button type="button" class="dt-rv-pill' + (i === 0 ? ' active' : '') + '" data-val="' + escH(s) + '">' + escH(s) + '</button>';
          }).join('') + '</div></div>'
        : '';

    var styleId = 'dtRvSheetStyles';
    if (!document.getElementById(styleId)) {
        var st = document.createElement('style');
        st.id = styleId;
        st.textContent =
            '.dt-rv-backdrop{position:fixed;inset:0;z-index:999999;background:rgba(15,13,10,.56);backdrop-filter:blur(6px);display:flex;align-items:flex-end;justify-content:center;animation:dtRvFade .22s ease;}' +
            '@media(min-width:640px){.dt-rv-backdrop{align-items:center;}}' +
            '.dt-rv-sheet{width:100%;max-width:440px;background:linear-gradient(180deg,#fffdf9 0%,#f5eddd 100%);border-top:2px solid #c5a859;border-radius:22px 22px 0 0;padding:16px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -14px 40px rgba(0,0,0,.28);animation:dtRvUp .28s cubic-bezier(.22,1,.36,1);}' +
            '@media(min-width:640px){.dt-rv-sheet{border-radius:22px;border:1.5px solid #c5a859;}}' +
            '@keyframes dtRvFade{from{opacity:0}to{opacity:1}}@keyframes dtRvUp{from{transform:translateY(28px);opacity:.4}to{transform:translateY(0);opacity:1}}' +
            '.dt-rv-head{display:flex;gap:12px;align-items:center;margin-bottom:14px;position:relative;padding-right:34px;}' +
            '.dt-rv-img{width:70px;height:90px;border-radius:12px;object-fit:cover;object-position:top center;border:1px solid rgba(197,168,89,.4);flex-shrink:0;}' +
            '.dt-rv-close{position:absolute;top:0;right:0;width:30px;height:30px;border-radius:50%;border:1px solid rgba(197,168,89,.4);background:#fff;color:#2c241b;font-size:18px;line-height:1;cursor:pointer;}' +
            '.dt-rv-title{font-size:.94rem;font-weight:800;color:#1f1912;margin:0 0 2px;line-height:1.25;}' +
            '.dt-rv-sku{font-size:.66rem;color:#7a6a55;margin-bottom:4px;}' +
            '.dt-rv-price{font-size:1.1rem;font-weight:900;color:#1f1912;}' +
            '.dt-rv-mrp{font-size:.78rem;color:#8c8276;text-decoration:line-through;margin-left:6px;font-weight:500;}' +
            '.dt-rv-disc{font-size:.62rem;font-weight:800;color:#991b1b;background:#fee2e2;padding:2px 6px;border-radius:99px;margin-left:6px;}' +
            '.dt-rv-group{margin-bottom:12px;}' +
            '.dt-rv-lbl{display:block;font-size:.68rem;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#7c5c19;margin-bottom:6px;}' +
            '.dt-rv-pills{display:flex;flex-wrap:wrap;gap:7px;}' +
            '.dt-rv-pill{padding:7px 13px;border-radius:999px;border:1.5px solid rgba(197,168,89,.38);background:#fff;color:#2c241b;font-size:.76rem;font-weight:700;cursor:pointer;transition:all .18s ease;}' +
            '.dt-rv-pill.active{background:linear-gradient(135deg,#1b1610,#3d2e14,#8a681f);color:#fef3c7;border-color:#d4af37;box-shadow:0 4px 10px rgba(24,21,18,.2);}' +
            '.dt-rv-qty-row{display:flex;align-items:center;justify-content:space-between;background:#fff;border:1px solid rgba(197,168,89,.34);border-radius:14px;padding:8px 12px;margin-bottom:14px;}' +
            '.dt-rv-stepper{display:flex;align-items:center;gap:12px;}' +
            '.dt-rv-qbtn{width:30px;height:30px;border-radius:50%;border:1px solid rgba(197,168,89,.5);background:#faf4e6;color:#1f1912;font-size:16px;font-weight:800;cursor:pointer;}' +
            '.dt-rv-qval{font-size:.95rem;font-weight:900;min-width:24px;text-align:center;color:#1f1912;}' +
            '.dt-rv-confirm{width:100%;padding:13px 16px;border-radius:999px;border:1px solid rgba(212,175,55,.6);background:linear-gradient(135deg,#1b1610 0%,#3d2e14 55%,#8a681f 100%);color:#fef3c7;font-size:.86rem;font-weight:800;letter-spacing:.04em;cursor:pointer;box-shadow:0 8px 22px rgba(24,21,18,.26);}';
        document.head.appendChild(st);
    }

    var bd = document.createElement('div');
    bd.id = 'dtRetVarSheetBackdrop';
    bd.className = 'dt-rv-backdrop';
    bd.innerHTML =
        '<div class="dt-rv-sheet" role="dialog" aria-modal="true" aria-label="Choose Size & Color">' +
        '<div class="dt-rv-head">' +
        '<img src="' + escH(img) + '" alt="' + escH(name) + '" class="dt-rv-img" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\'" />' +
        '<div><h4 class="dt-rv-title">' + escH(name) + '</h4>' +
        (sku ? '<div class="dt-rv-sku">SKU: ' + escH(sku) + '</div>' : '') +
        '<div><span class="dt-rv-price">₹' + price.toLocaleString('en-IN') + '</span>' +
        (mrp > price ? '<span class="dt-rv-mrp">₹' + mrp.toLocaleString('en-IN') + '</span>' : '') +
        (disc > 0 ? '<span class="dt-rv-disc">' + disc + '% OFF</span>' : '') +
        '</div></div>' +
        '<button type="button" class="dt-rv-close" aria-label="Close">&times;</button>' +
        '</div>' +
        colorHtml +
        sizeHtml +
        '<div class="dt-rv-qty-row">' +
        '<div><div style="font-size:.7rem;font-weight:800;color:#7c5c19;text-transform:uppercase;">Quantity</div>' +
        (minQty > 1 ? '<div style="font-size:.6rem;color:#6e6357;">Min ' + minQty + ' pcs</div>' : '') + '</div>' +
        '<div class="dt-rv-stepper">' +
        '<button type="button" class="dt-rv-qbtn" id="dtRvDec">−</button>' +
        '<span class="dt-rv-qval" id="dtRvQty">' + qty + '</span>' +
        '<button type="button" class="dt-rv-qbtn" id="dtRvInc">+</button>' +
        '</div></div>' +
        '<button type="button" class="dt-rv-confirm" id="dtRvAddBtn">Add to Cart • ₹' + (price * qty).toLocaleString('en-IN') + '</button>' +
        '</div>';
    document.body.appendChild(bd);

    var closeSheet = function () { bd.remove(); };
    bd.addEventListener('click', function (e) { if (e.target === bd) closeSheet(); });
    bd.querySelector('.dt-rv-close').addEventListener('click', closeSheet);

    var updateTotal = function () {
        var qEl = document.getElementById('dtRvQty');
        var bEl = document.getElementById('dtRvAddBtn');
        if (qEl) qEl.textContent = String(qty);
        if (bEl) bEl.textContent = 'Add to Cart • ₹' + (price * qty).toLocaleString('en-IN');
    };
    bd.querySelectorAll('#dtRvColors .dt-rv-pill').forEach(function (el) {
        el.addEventListener('click', function () {
            bd.querySelectorAll('#dtRvColors .dt-rv-pill').forEach(function (p) { p.classList.remove('active'); });
            el.classList.add('active');
            selColor = el.dataset.val || '';
        });
    });
    bd.querySelectorAll('#dtRvSizes .dt-rv-pill').forEach(function (el) {
        el.addEventListener('click', function () {
            bd.querySelectorAll('#dtRvSizes .dt-rv-pill').forEach(function (p) { p.classList.remove('active'); });
            el.classList.add('active');
            selSize = el.dataset.val || '';
        });
    });
    document.getElementById('dtRvDec').addEventListener('click', function () {
        if (qty > minQty) { qty--; updateTotal(); }
    });
    document.getElementById('dtRvInc').addEventListener('click', function () {
        qty++; updateTotal();
    });
    document.getElementById('dtRvAddBtn').addEventListener('click', function () {
        var matchedVar = null;
        if (Array.isArray(prod.variants) && prod.variants.length) {
            matchedVar = prod.variants.find(function (v) {
                return (
                    v &&
                    String(v.status || 'active').toLowerCase() === 'active' &&
                    String(v.color_name || v.color || '').trim().toLowerCase() === String(selColor || '').trim().toLowerCase() &&
                    String(v.size_name || v.size || '').trim().toLowerCase() === String(selSize || '').trim().toLowerCase()
                );
            }) || null;
        }
        var varId = matchedVar ? Number(matchedVar.id || matchedVar.variant_id || 0) || null : null;
        closeSheet();
        if (typeof window.dtAddToCart === 'function') {
            window.dtAddToCart(prod, {
                qty: qty,
                color: selColor,
                size: selSize,
                variant_id: varId,
                lot_type: 'single',
                mcq: minQty,
                openDrawer: true,
            });
        } else {
            var raw = localStorage.getItem('dtbrands_cart');
            var cart = raw ? JSON.parse(raw) : [];
            var match = cart.find(function (it) {
                if (varId && it.variant_id) return Number(it.variant_id) === varId;
                return (
                    Number(it.id) === Number(prod.id) &&
                    String(it.color || '') === selColor &&
                    String(it.size || '') === selSize
                );
            });
            if (match) {
                match.qty = (Number(match.qty) || 0) + qty;
            } else {
                cart.push({
                    id: prod.id,
                    product_id: prod.id,
                    variant_id: varId,
                    name: name,
                    price: price,
                    per_piece_price: price,
                    wholesale_price: price,
                    retail_price: mrp || price,
                    product_type: 'single_piece',
                    selling_type: 'single_piece',
                    qty: qty,
                    image: img,
                    color: selColor,
                    size: selSize,
                    moq: minQty,
                    mcq: minQty,
                    full_set_pieces: 1,
                    category: prod.category || prod.category_name || '',
                });
            }
            localStorage.setItem('dtbrands_cart', JSON.stringify(cart));
            window.cartState = cart;
            if (typeof window.dtSyncCartServer === 'function') window.dtSyncCartServer();
            if (typeof window.renderCart === 'function') window.renderCart();
            if (typeof window.updateGlobalBadges === 'function') window.updateGlobalBadges();
            if (typeof window.openCartDrawer === 'function') window.openCartDrawer();
        }
        if (typeof window.showWsToast === 'function') {
            window.showWsToast('Added ' + qty + ' pc' + (qty > 1 ? 's' : '') + ' of ' + name + (selColor ? ' • ' + selColor : '') + (selSize ? ' • ' + selSize : '') + ' to Cart!');
        }
    });
};

function toggleWholesaleWishlist(prodOrId, btn) {
    try {
        var prod =
            typeof prodOrId === 'object' && prodOrId !== null
                ? prodOrId
                : (window.allProducts || []).find(function (p) {
                      return Number(p.id) === Number(prodOrId);
                  }) || null;
        if (!prod || !prod.id) {
            if (typeof window.showWsToast === 'function') {
                window.showWsToast('That product is not in the catalogue any more. Please refresh the page.');
            }
            return;
        }
        if (typeof window.dtToggleWishlist === 'function') {
            var isAdded = window.dtToggleWishlist(prod);
            if (btn) {
                btn.classList.toggle('active', isAdded);
                btn.setAttribute('aria-pressed', isAdded ? 'true' : 'false');
            }
            if (typeof window.showWsToast === 'function')
                window.showWsToast(isAdded ? 'Saved ' + prod.name + ' to Wishlist!' : 'Removed from Wishlist');
            return;
        }
        var raw = localStorage.getItem('dtbrands_wishlist');
        var list = raw ? JSON.parse(raw) : [];
        var prodId = prod.id;
        var idx = list.findIndex(function (x) {
            return Number(x.id) === Number(prodId);
        });
        var wishlistAdded = false;
        if (idx !== -1) {
            list.splice(idx, 1);
            wishlistAdded = false;
        } else {
            list.push({
                id: prod.id,
                name: prod.name,
                price: Number(prod.effective_price ?? prod.price ?? prod.retail_price ?? prod.wholesale_price ?? 0),
                old_price: Number(prod.mrp || prod.old_price) || 0,
                image: prod.image || '/assets/images/no-image.svg',
                category: prod.category || '',
            });
            wishlistAdded = true;
        }
        localStorage.setItem('dtbrands_wishlist', JSON.stringify(list));
        window.wishlistState = list;
        if (btn) btn.classList.toggle('active', wishlistAdded);
        if (typeof window.dtSyncBadges === 'function') window.dtSyncBadges();
        if (typeof window.renderWishlist === 'function') window.renderWishlist();
        if (typeof window.updateGlobalBadges === 'function') window.updateGlobalBadges();
        if (typeof window.showWsToast === 'function')
            window.showWsToast(wishlistAdded ? ' Saved ' + prod.name + ' to Wishlist!' : 'Removed from Wishlist');
    } catch (e) {
        console.error('toggleWholesaleWishlist error:', e);
    }
}
window.toggleWholesaleWishlist = toggleWholesaleWishlist;

// ═══════════════════════════════════════════
// GLOBAL LIVE SEARCH & MOBILE OVERLAY CONTROLLER
// ═══════════════════════════════════════════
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
window.openMobileSearchOverlay = openMobileSearchOverlay;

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
window.closeMobileSearchOverlay = closeMobileSearchOverlay;

function handleMobileSearchInput(val) {
    var clearBtn = document.getElementById('wsMobileSearchClearBtn');
    if (clearBtn) {
        clearBtn.style.display = val && val.trim() ? 'flex' : 'none';
    }
}
window.handleMobileSearchInput = handleMobileSearchInput;

function clearMobileGlobalSearch() {
    var mobileInp = document.getElementById('wsMobileSearchInput');
    if (mobileInp) {
        mobileInp.value = '';
        mobileInp.focus();
    }
    handleMobileSearchInput('');
    handleGlobalSearch('');
}
window.clearMobileGlobalSearch = clearMobileGlobalSearch;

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
window.clearGlobalSearch = clearGlobalSearch;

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

    var orders = (window.allOrders || []).filter(function (o) {
        return (
            (o.id || o.orderId || '').toLowerCase().indexOf(q) !== -1 ||
            (o.productName || '').toLowerCase().indexOf(q) !== -1 ||
            (o.courier || '').toLowerCase().indexOf(q) !== -1 ||
            (o.awb || '').toLowerCase().indexOf(q) !== -1
        );
    });

    var prods = (window.allProducts || []).filter(function (p) {
        return (
            (p.name || '').toLowerCase().indexOf(q) !== -1 ||
            (p.category || '').toLowerCase().indexOf(q) !== -1 ||
            (p.sku || '').toLowerCase().indexOf(q) !== -1
        );
    });

    var html = '';

    if (orders.length > 0) {
        html +=
            '<div class="ws-search-group-title" style="padding:6px 12px; font-size:0.72rem; font-weight:800; color:var(--ws-gold-primary); background:#FAF5E8;">Orders & Consignments (' +
            orders.length +
            ')</div>';
        orders.slice(0, 4).forEach(function (o) {
            var oId = o.id || o.orderId;
            var oIdJs = _dtEscB2b(String(oId || '').replace(/[^A-Za-z0-9_-]/g, ''));
            html += `
                <div class="ws-search-item" style="padding:8px 12px; border-bottom:1px solid #F4EFE6; display:flex; justify-content:space-between; align-items:center; cursor:pointer;" onclick="if(typeof openWsOrderModal==='function') openWsOrderModal('${oIdJs}'); closeMobileSearchOverlay(); if(document.getElementById('wsGlobalSearchResults')) document.getElementById('wsGlobalSearchResults').style.display='none';">
                    <div>
                        <div style="font-weight:700; font-size:0.80rem; color:#1C1917;">${_dtEscB2b(oId)} - ${_dtEscB2b(o.productName)}</div>
                        <div style="font-size:0.70rem; color:#6B6358;">Status: <strong>${_dtEscB2b(o.status)}</strong> &bull; Total: ₹${_dtEscB2b(o.total || o.amount || 0)}</div>
                    </div>
                    <span style="font-size:0.70rem; font-weight:800; color:var(--ws-gold-primary); display:inline-flex; align-items:center; gap:3px;">View <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></span>
                </div>
            `;
        });
    }

    if (prods.length > 0) {
        html +=
            '<div class="ws-search-group-title" style="padding:6px 12px; font-size:0.72rem; font-weight:800; color:#047857; background:#F0FDF4; display:flex; align-items:center; gap:4px;"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"></path></svg> <span>Catalog Lots (' +
            prods.length +
            ')</span></div>';
        prods.slice(0, 4).forEach(function (p) {
            var pDisp = Number(p.effective_price ?? p.price ?? p.retail_price ?? p.wholesale_price ?? 0);
            html += `
                <div class="ws-search-item" style="padding:8px 12px; border-bottom:1px solid #F4EFE6; display:flex; justify-content:space-between; align-items:center; cursor:pointer;" onclick="if(typeof openQuickOrderModal==='function') openQuickOrderModal(${Number(p.id) || 0}); closeMobileSearchOverlay(); if(document.getElementById('wsGlobalSearchResults')) document.getElementById('wsGlobalSearchResults').style.display='none';">
                    <div>
                        <div style="font-weight:700; font-size:0.80rem; color:#1C1917;">${_dtEscB2b(p.name)}</div>
                        <div style="font-size:0.70rem; color:#6B6358;">${pDisp > 0 ? '₹' + pDisp.toLocaleString('en-IN') : 'Price on request'} &bull; ${_dtEscB2b(p.category)} &bull; MOQ: ${Number(p.moq) || 1} Pcs</div>
                    </div>
                    <span style="font-size:0.70rem; font-weight:800; color:#047857; display:inline-flex; align-items:center; gap:3px;">Order <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></span>
                </div>
            `;
        });
    }

    if (!html) {
        html =
            '<div style="padding:14px; font-size:0.78rem; color:var(--ws-text-muted); text-align:center;">No matching orders or products found for "<strong>' +
            _dtEscB2b(q) +
            '</strong>".</div>';
    }

    resultsBox.innerHTML = html;
    resultsBox.style.display = 'block';
}
window.handleGlobalSearch = handleGlobalSearch;

/* ── Retailer Shop GST / KYC Submission Card (wired to real D1 /api/retailer.php apply_kyc) ── */
(function initRetailerKycCard() {
    function mount() {
        if (document.getElementById('dtRetailerKycCard')) return;
        var anchor = document.getElementById('wsDispatchSectionWrap') || document.getElementById('wsMainAddressSectionWrap');
        if (!anchor || !anchor.parentNode) return;
        var u = window.b2bUser;
        if (!u || Number(u.id || 0) <= 0) return;

        var curKyc = String(u.kyc_status || 'pending').toLowerCase();
        var kycLabel = curKyc === 'verified' || curKyc === 'approved' ? 'VERIFIED' : curKyc === 'rejected' ? 'REJECTED' : 'PENDING';
        var kycColor = kycLabel === 'VERIFIED' ? '#047857' : kycLabel === 'REJECTED' ? '#DC2626' : '#B45309';

        var card = document.createElement('div');
        card.id = 'dtRetailerKycCard';
        card.style.cssText =
            'background:#FAF8F4;border:1.5px solid var(--ws-gold-border,#D4AF37);border-radius:14px;padding:16px;margin-top:16px;margin-bottom:18px;box-shadow:0 4px 14px rgba(138,104,31,0.08);';
        card.innerHTML =
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">' +
            '<div><h3 style="margin:0;font-size:15px;font-weight:800;color:#14110E;">Shop GST &amp; KYC Verification</h3>' +
            '<div style="font-size:12px;color:#6B5D45;">Submit shop GSTIN &amp; address details to unlock full trade credit</div></div>' +
            '<span id="dtKycStatusBadge" style="padding:4px 10px;border-radius:999px;background:#FFF;border:1px solid ' + kycColor + ';color:' + kycColor + ';font-size:11px;font-weight:800;">' + _dtEscB2b(kycLabel) + '</span></div>' +
            '<form id="dtRetailerKycForm" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;align-items:end;">' +
            '<label style="font-size:11px;font-weight:700;color:#5A4B31;">Shop Name<input id="dtKycShop" type="text" maxlength="120" value="' + _dtEscB2b(u.business_name || u.company_name || '') + '" required style="width:100%;margin-top:4px;padding:8px;border:1px solid #DCD2BE;border-radius:8px;background:#FFF;"></label>' +
            '<label style="font-size:11px;font-weight:700;color:#5A4B31;">GSTIN (15-char)<input id="dtKycGstin" type="text" maxlength="15" value="' + _dtEscB2b(u.gstin || '') + '" placeholder="24AAAAA0000A1Z5" style="width:100%;margin-top:4px;padding:8px;border:1px solid #DCD2BE;border-radius:8px;background:#FFF;text-transform:uppercase;"></label>' +
            '<label style="font-size:11px;font-weight:700;color:#5A4B31;">City<input id="dtKycCity" type="text" maxlength="80" value="' + _dtEscB2b(u.city || '') + '" style="width:100%;margin-top:4px;padding:8px;border:1px solid #DCD2BE;border-radius:8px;background:#FFF;"></label>' +
            '<label style="font-size:11px;font-weight:700;color:#5A4B31;">State<input id="dtKycState" type="text" maxlength="80" value="' + _dtEscB2b(u.state || '') + '" style="width:100%;margin-top:4px;padding:8px;border:1px solid #DCD2BE;border-radius:8px;background:#FFF;"></label>' +
            '<button type="submit" id="dtKycSubmitBtn" style="padding:9px 14px;border-radius:8px;border:none;background:#14110E;color:#FFDB7C;font-size:12px;font-weight:800;cursor:pointer;">Submit KYC</button></form>';
        anchor.parentNode.appendChild(card);

        var form = document.getElementById('dtRetailerKycForm');
        if (form) {
            form.addEventListener('submit', function (ev) {
                ev.preventDefault();
                var shop = String((document.getElementById('dtKycShop') || {}).value || '').trim();
                var gstin = String((document.getElementById('dtKycGstin') || {}).value || '').trim().toUpperCase();
                var city = String((document.getElementById('dtKycCity') || {}).value || '').trim();
                var state = String((document.getElementById('dtKycState') || {}).value || '').trim();
                if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) {
                    if (typeof window.showWsToast === 'function') window.showWsToast('Please enter a valid 15-character GSTIN.', 'error');
                    return;
                }
                var btn = document.getElementById('dtKycSubmitBtn');
                if (btn) btn.disabled = true;
                fetch('/api/retailer.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: dtJsonHeaders(),
                    body: JSON.stringify({
                        action: 'apply_kyc',
                        shop_name: shop,
                        gstin: gstin,
                        city: city,
                        state: state,
                        csrf_token: dtGetCsrfToken(),
                    }),
                })
                    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
                    .then(function (res) {
                        if (res.ok && res.d && res.d.success) {
                            var badge = document.getElementById('dtKycStatusBadge');
                            if (badge) {
                                badge.textContent = 'PENDING';
                                badge.style.color = '#B45309';
                                badge.style.borderColor = '#B45309';
                            }
                            if (typeof window.showWsToast === 'function') window.showWsToast(res.d.message || 'KYC submitted for review!', 'success');
                        } else if (typeof window.showWsToast === 'function') {
                            window.showWsToast((res.d && (res.d.message || res.d.error)) || 'KYC submission failed.', 'error');
                        }
                    })
                    .catch(function () {
                        if (typeof window.showWsToast === 'function') window.showWsToast('Network error submitting KYC.', 'error');
                    })
                    .finally(function () { if (btn) btn.disabled = false; });
            });
        }
    }

    document.addEventListener('dt:dashboard:refreshed', mount);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(mount, 400); });
    else setTimeout(mount, 400);
})();

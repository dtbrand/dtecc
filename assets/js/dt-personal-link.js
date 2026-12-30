(function () {
    'use strict';

    function escHtml(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getCsrfToken() {
        if (window.DT_CSRF_TOKEN) return String(window.DT_CSRF_TOKEN);
        var m = document.querySelector('meta[name="csrf-token"]');
        if (m && m.getAttribute('content')) return m.getAttribute('content');
        var i = document.querySelector('input[name="csrf_token"]');
        return i ? String(i.value || '') : '';
    }

    function notifyUser(msg, type) {
        var box = document.getElementById('dtPlNotice');
        if (box) {
            box.textContent = msg;
            box.style.display = 'block';
            box.style.background = type === 'error' ? '#FEF2F2' : '#DCFCE7';
            box.style.color = type === 'error' ? '#DC2626' : '#15803D';
            box.style.borderColor = type === 'error' ? '#FECACA' : '#86EFAC';
            clearTimeout(box._timer);
            box._timer = setTimeout(function () {
                box.style.display = 'none';
            }, 4500);
        }
        if (typeof window.showWsToast === 'function') {
            window.showWsToast(msg, type === 'error' ? 'error' : 'success');
        } else if (typeof window.showAccountNotice === 'function') {
            window.showAccountNotice(msg, type === 'error' ? 'error' : 'success');
        }
    }

    function injectStyles() {
        if (document.getElementById('dtPersonalLinkStyles')) return;
        var st = document.createElement('style');
        st.id = 'dtPersonalLinkStyles';
        st.textContent = [
            '.dt-pl-card{background:#FFFFFF;border:1.5px solid #E6D8B8;border-radius:14px;padding:18px 20px;box-shadow:0 4px 18px rgba(138,104,31,0.08);font-family:"Inter","Plus Jakarta Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;letter-spacing:-0.011em;}',
            '.dt-pl-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;}',
            '.dt-pl-title-wrap{display:flex;align-items:center;gap:10px;}',
            '.dt-pl-icon{width:38px;height:38px;border-radius:10px;background:linear-gradient(135deg,#181512 0%,#2A241E 100%);border:1px solid #D4AF37;color:#F3E5AB;display:flex;align-items:center;justify-content:center;flex-shrink:0;}',
            '.dt-pl-title{margin:0;font-size:1rem;font-weight:800;color:#111827;line-height:1.25;}',
            '.dt-pl-sub{margin:2px 0 0;font-size:0.76rem;color:#64748B;font-weight:500;}',
            '.dt-pl-badges{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
            '.dt-pl-pill{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;font-size:0.7rem;font-weight:700;letter-spacing:0.01em;}',
            '.dt-pl-pill-gold{background:#FAF5E8;border:1px solid #D4AF37;color:#705114;}',
            '.dt-pl-pill-green{background:#DCFCE7;border:1px solid #86EFAC;color:#15803D;}',
            '.dt-pl-pill-amber{background:#FEF3C7;border:1px solid #FCD34D;color:#B45309;}',
            '.dt-pl-pill-slate{background:#F1F5F9;border:1px solid #CBD5E1;color:#334155;}',
            '.dt-pl-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px;}',
            '@media(max-width:768px){.dt-pl-kpis{grid-template-columns:repeat(2,minmax(0,1fr));}}',
            '.dt-pl-kpi{background:#FAF8F4;border:1px solid #EAE5D9;border-radius:10px;padding:10px 12px;}',
            '.dt-pl-kpi-lbl{font-size:0.68rem;font-weight:700;color:#64748B;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px;}',
            '.dt-pl-kpi-val{font-size:1.05rem;font-weight:800;color:#111827;display:inline-flex;align-items:center;gap:4px;}',
            '.dt-pl-url-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;}',
            '.dt-pl-input{flex:1;min-width:210px;height:38px;padding:0 12px;border-radius:9px;border:1.5px solid #D6CCB8;background:#FCFBF8;color:#111827;font-size:0.82rem;font-weight:600;}',
            '.dt-pl-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}',
            '.dt-pl-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:38px;padding:0 14px;border-radius:9px;font-size:0.78rem;font-weight:800;cursor:pointer;text-decoration:none;transition:all 0.18s ease;}',
            '.dt-pl-btn-gold{background:linear-gradient(135deg,#B8860B 0%,#D4AF37 50%,#E6CA65 100%);border:1px solid #8A681F;color:#111827;box-shadow:inset 0 1px 0 rgba(255,255,255,0.4),0 2px 8px rgba(184,134,11,0.3);}',
            '.dt-pl-btn-gold:hover{background:linear-gradient(135deg,#C59312 0%,#DFC04E 50%,#F0D77B 100%);transform:translateY(-1px);}',
            '.dt-pl-btn-pale{background:#FAF5E8;border:1px solid #D4AF37;color:#705114;}',
            '.dt-pl-btn-pale:hover{background:#F5ECCE;color:#5A4210;border-color:#8A681F;transform:translateY(-1px);}',
            '.dt-pl-btn-emerald{background:linear-gradient(135deg,#15803D 0%,#16A34A 100%);border:1px solid #166534;color:#FFFFFF;}',
            '.dt-pl-btn-emerald:hover{filter:brightness(1.06);transform:translateY(-1px);}',
            '.dt-pl-config{display:none;margin-top:14px;padding-top:14px;border-top:1px dashed #DFD4B8;}',
            '.dt-pl-config.open{display:block;}',
            '.dt-pl-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;}',
            '@media(max-width:640px){.dt-pl-grid{grid-template-columns:1fr;}}',
            '.dt-pl-field label{display:block;font-size:0.74rem;font-weight:700;color:#1F2937;margin-bottom:4px;}',
            '.dt-pl-field input,.dt-pl-field select{width:100%;height:38px;padding:0 11px;border-radius:9px;border:1.5px solid #D6CCB8;background:#FFFFFF;color:#111827;font-size:0.82rem;font-weight:600;box-sizing:border-box;}',
            '.dt-pl-notice{display:none;margin-top:10px;padding:8px 12px;border-radius:8px;border:1px solid #86EFAC;font-size:0.78rem;font-weight:700;}',
        ].join('');
        document.head.appendChild(st);
    }

    var SVG_SHIELD_LINK =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="M9 12l2 2 4-4"></path></svg>';
    var SVG_COPY =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
    var SVG_EXT =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>';
    var SVG_WA =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>';
    var SVG_LOCK =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';
    var SVG_ROTATE =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>';
    var SVG_RUPEE =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>';

    function copyTextValue(text, label) {
        if (!text) return;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard
                .writeText(text)
                .then(function () {
                    notifyUser(label + ' copied to clipboard.', 'success');
                })
                .catch(function () {
                    fallbackCopy(text, label);
                });
        } else {
            fallbackCopy(text, label);
        }
    }

    function fallbackCopy(text, label) {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
            document.execCommand('copy');
            notifyUser(label + ' copied to clipboard.', 'success');
        } catch {
            notifyUser('Select the link input above to copy manually.', 'error');
        }
        document.body.removeChild(ta);
    }

    function renderIntoRoot(root, link, configOpen) {
        if (!root) return;
        if (!link || !link.code) {
            root.innerHTML = '';
            return;
        }
        var url = link.url || window.location.origin + '/s/' + link.code;
        var inviteUrl =
            link.invite_url ||
            window.location.origin + '/account.php?tab=register&invite=' + encodeURIComponent(link.code);
        var isPrivate = Number(link.is_private) === 1;
        var isActive = String(link.status || 'active').toLowerCase() === 'active';
        var hasPin = Boolean(link.has_pin);
        var clicks = Number(link.clicks_count || 0);
        var signups = Number(link.signups_count || 0);
        var orders = Number(link.orders_count || 0);
        var rev = Math.round(Number(link.revenue_generated || 0));
        var title = String(link.title || 'Private Storefront Pass');
        var waText = encodeURIComponent(
            "Explore our curated DT Brand's collection via this personal access link: " + url
        );
        var waUrl = 'https://api.whatsapp.com/send?text=' + waText;

        root.innerHTML =
            '<div class="dt-pl-card">' +
            '<div class="dt-pl-head">' +
            '<div class="dt-pl-title-wrap">' +
            '<div class="dt-pl-icon">' +
            SVG_SHIELD_LINK +
            '</div>' +
            '<div>' +
            '<h3 class="dt-pl-title">My Personal Private Link &amp; Storefront Pass</h3>' +
            '<p class="dt-pl-sub">Auto-created private link scoped strictly to your account. Share directly or protect with a passcode PIN.</p>' +
            '</div>' +
            '</div>' +
            '<div class="dt-pl-badges">' +
            '<span class="dt-pl-pill ' +
            (isPrivate ? 'dt-pl-pill-gold' : 'dt-pl-pill-slate') +
            '">' +
            (isPrivate ? 'Private Mode (Noindex)' : 'Public Link') +
            '</span>' +
            '<span class="dt-pl-pill ' +
            (isActive ? 'dt-pl-pill-green' : 'dt-pl-pill-amber') +
            '">' +
            (isActive ? 'Active' : 'Paused') +
            '</span>' +
            '<span class="dt-pl-pill ' +
            (hasPin ? 'dt-pl-pill-gold' : 'dt-pl-pill-slate') +
            '">' +
            SVG_LOCK +
            '<span>' +
            (hasPin ? 'PIN Protected' : 'No PIN Lock') +
            '</span></span>' +
            '</div>' +
            '</div>' +
            '<div class="dt-pl-kpis">' +
            '<div class="dt-pl-kpi"><div class="dt-pl-kpi-lbl">Link Visits</div><div class="dt-pl-kpi-val" id="dtPlClicksCount">' +
            clicks.toLocaleString('en-IN') +
            '</div></div>' +
            '<div class="dt-pl-kpi"><div class="dt-pl-kpi-lbl">Invite Signups</div><div class="dt-pl-kpi-val" id="dtPlSignupsCount">' +
            signups.toLocaleString('en-IN') +
            '</div></div>' +
            '<div class="dt-pl-kpi"><div class="dt-pl-kpi-lbl">Attributed Orders</div><div class="dt-pl-kpi-val" id="dtPlOrdersCount">' +
            orders.toLocaleString('en-IN') +
            '</div></div>' +
            '<div class="dt-pl-kpi"><div class="dt-pl-kpi-lbl">Attributed Sales</div><div class="dt-pl-kpi-val" id="dtPlRevenueCount">' +
            SVG_RUPEE +
            '<span>' +
            rev.toLocaleString('en-IN') +
            '</span></div></div>' +
            '</div>' +
            '<div class="dt-pl-url-row">' +
            '<input type="text" readonly class="dt-pl-input" id="dtPlUrlInput" value="' +
            escHtml(url) +
            '" aria-label="Personal Private Link URL">' +
            '<div class="dt-pl-actions">' +
            '<button type="button" class="dt-pl-btn dt-pl-btn-gold" id="dtPlCopyBtn">' +
            SVG_COPY +
            '<span>Copy Link</span></button>' +
            '<a href="' +
            escHtml(url) +
            '" target="_blank" rel="noopener noreferrer" class="dt-pl-btn dt-pl-btn-pale" id="dtPlOpenBtn">' +
            SVG_EXT +
            '<span>Open Pass</span></a>' +
            '<a href="' +
            escHtml(waUrl) +
            '" target="_blank" rel="noopener noreferrer" class="dt-pl-btn dt-pl-btn-emerald">' +
            SVG_WA +
            '<span>WhatsApp Share</span></a>' +
            '<button type="button" class="dt-pl-btn dt-pl-btn-pale" id="dtPlToggleCfgBtn">' +
            SVG_LOCK +
            '<span>Privacy &amp; PIN</span></button>' +
            '</div>' +
            '</div>' +
            '<div class="dt-pl-url-row" style="margin-bottom:0;">' +
            '<span style="font-size:0.74rem;font-weight:700;color:#705114;min-width:86px;">Invite URL:</span>' +
            '<input type="text" readonly class="dt-pl-input" id="dtPlInviteInput" value="' +
            escHtml(inviteUrl) +
            '" style="height:34px;font-size:0.76rem;" aria-label="Personal Invite Link URL">' +
            '<button type="button" class="dt-pl-btn dt-pl-btn-pale" id="dtPlCopyInviteBtn" style="min-height:34px;padding:0 12px;font-size:0.74rem;">' +
            SVG_COPY +
            '<span>Copy Invite</span></button>' +
            '</div>' +
            '<div class="dt-pl-config' +
            (configOpen ? ' open' : '') +
            '" id="dtPlConfigWrap">' +
            '<div class="dt-pl-grid">' +
            '<div class="dt-pl-field"><label for="dtPlTitleInput">Storefront Pass Title</label><input type="text" id="dtPlTitleInput" maxlength="100" value="' +
            escHtml(title) +
            '" placeholder="e.g. Boutique VIP Collection"></div>' +
            '<div class="dt-pl-field"><label for="dtPlPrivacySelect">Privacy Mode</label><select id="dtPlPrivacySelect"><option value="1"' +
            (isPrivate ? ' selected' : '') +
            '>Private Pass (Noindex / Protected)</option><option value="0"' +
            (!isPrivate ? ' selected' : '') +
            '>Public Storefront Link</option></select></div>' +
            '<div class="dt-pl-field"><label for="dtPlStatusSelect">Link Status</label><select id="dtPlStatusSelect"><option value="active"' +
            (isActive ? ' selected' : '') +
            '>Active (Accessible)</option><option value="paused"' +
            (!isActive ? ' selected' : '') +
            '>Paused (Temporarily Locked)</option></select></div>' +
            '<div class="dt-pl-field"><label for="dtPlPinInput">Access Passcode PIN (Optional 4-16 chars)</label><input type="text" id="dtPlPinInput" maxlength="16" autocomplete="off" placeholder="' +
            (hasPin ? 'PIN active — enter new PIN to change' : 'Leave blank for no PIN') +
            '">' +
            (hasPin
                ? '<label style="display:flex;align-items:center;gap:6px;margin-top:6px;font-size:0.72rem;color:#DC2626;cursor:pointer;"><input type="checkbox" id="dtPlClearPinCheck" style="width:auto;height:auto;"> Remove existing passcode PIN</label>'
                : '') +
            '</div>' +
            '</div>' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:12px;">' +
            '<button type="button" class="dt-pl-btn dt-pl-btn-gold" id="dtPlSaveBtn">Save Security Settings</button>' +
            '<button type="button" class="dt-pl-btn dt-pl-btn-pale" id="dtPlRotateBtn">' +
            SVG_ROTATE +
            '<span>Rotate New Private Code</span></button>' +
            '</div>' +
            '</div>' +
            '<div class="dt-pl-notice" id="dtPlNotice" role="status"></div>' +
            '</div>';

        var copyBtn = root.querySelector('#dtPlCopyBtn');
        if (copyBtn)
            copyBtn.addEventListener('click', function () {
                var inp = root.querySelector('#dtPlUrlInput');
                copyTextValue(inp ? inp.value : url, 'Private Link');
            });
        var copyInvBtn = root.querySelector('#dtPlCopyInviteBtn');
        if (copyInvBtn)
            copyInvBtn.addEventListener('click', function () {
                var inp = root.querySelector('#dtPlInviteInput');
                copyTextValue(inp ? inp.value : inviteUrl, 'Invite Link');
            });
        var toggleBtn = root.querySelector('#dtPlToggleCfgBtn');
        var cfgWrap = root.querySelector('#dtPlConfigWrap');
        if (toggleBtn && cfgWrap) {
            toggleBtn.addEventListener('click', function () {
                cfgWrap.classList.toggle('open');
            });
        }
        var saveBtn = root.querySelector('#dtPlSaveBtn');
        if (saveBtn) {
            saveBtn.addEventListener('click', function () {
                var titleVal = (
                    root.querySelector('#dtPlTitleInput') ? root.querySelector('#dtPlTitleInput').value : ''
                ).trim();
                var privVal = root.querySelector('#dtPlPrivacySelect')
                    ? Number(root.querySelector('#dtPlPrivacySelect').value)
                    : 1;
                var statusVal = root.querySelector('#dtPlStatusSelect')
                    ? root.querySelector('#dtPlStatusSelect').value
                    : 'active';
                var pinVal = (
                    root.querySelector('#dtPlPinInput') ? root.querySelector('#dtPlPinInput').value : ''
                ).trim();
                var clearPinEl = root.querySelector('#dtPlClearPinCheck');
                var clearPin = clearPinEl ? clearPinEl.checked : false;
                if (pinVal && (pinVal.length < 4 || pinVal.length > 16)) {
                    notifyUser('Access Passcode PIN must be 4 to 16 characters.', 'error');
                    return;
                }
                var payload = {
                    action: 'update_personal_link',
                    csrf_token: getCsrfToken(),
                    title: titleVal,
                    is_private: privVal,
                    status: statusVal,
                    clear_pin: clearPin,
                };
                if (pinVal) payload.access_pin = pinVal;
                submitUpdate(root, saveBtn, 'Save Security Settings', payload, true);
            });
        }
        var rotateBtn = root.querySelector('#dtPlRotateBtn');
        if (rotateBtn) {
            rotateBtn.addEventListener('click', function () {
                submitUpdate(
                    root,
                    rotateBtn,
                    'Rotate New Private Code',
                    {
                        action: 'update_personal_link',
                        csrf_token: getCsrfToken(),
                        regenerate: true,
                    },
                    true
                );
            });
        }
    }

    function submitUpdate(root, btn, idleLabel, payload, keepOpen) {
        if (btn) {
            btn.disabled = true;
            btn.textContent = payload.regenerate ? 'Rotating...' : 'Saving...';
        }
        fetch('/api/auth.php?action=update_personal_link', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-Token': getCsrfToken(),
            },
            body: JSON.stringify(payload),
        })
            .then(function (r) {
                return r.json().catch(function () { return null; }).then(function (data) {
                    if (!r.ok) {
                        return { success: false, message: (data && (data.message || data.error)) || ('Server error (' + r.status + ') updating link.') };
                    }
                    return data;
                });
            })
            .then(function (res) {
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = idleLabel;
                }
                if (res && res.success && res.personal_link) {
                    window.DT_PERSONAL_LINK = res.personal_link;
                    window.dtPersonalLink = res.personal_link;
                    renderAll(res.personal_link, keepOpen);
                    notifyUser(res.message || 'Personal link security updated!', 'success');
                } else {
                    notifyUser((res && (res.message || res.error)) || 'Could not update personal link.', 'error');
                }
            })
            .catch(function () {
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = idleLabel;
                }
                notifyUser('Network error updating personal link.', 'error');
            });
    }

    function renderAll(link, configOpen) {
        var roots = document.querySelectorAll('[data-dt-personal-link-root]');
        var fp = [link.code, link.title, link.is_private, link.status, link.has_pin ? '1' : '0'].join('|');
        for (var i = 0; i < roots.length; i++) {
            var root = roots[i];
            var cfgEl = root.querySelector('#dtPlConfigWrap');
            var currentlyOpen = Boolean(cfgEl && cfgEl.classList.contains('open'));
            var sameFp = root.getAttribute('data-dt-pl-fp') === fp;
            if (typeof configOpen === 'boolean') {
                renderIntoRoot(root, link, configOpen);
                root.setAttribute('data-dt-pl-fp', fp);
            } else if (currentlyOpen || sameFp) {
                updateLiveSummaryInPlace(root, link);
            } else {
                renderIntoRoot(root, link, false);
                root.setAttribute('data-dt-pl-fp', fp);
            }
        }
    }

    function updateLiveSummaryInPlace(root, link) {
        if (!root || !link) return;
        var url = link.url || window.location.origin + '/s/' + link.code;
        var inviteUrl =
            link.invite_url ||
            window.location.origin + '/account.php?tab=register&invite=' + encodeURIComponent(link.code);
        var setTxt = function (sel, txt) {
            var el = root.querySelector(sel);
            if (el) el.textContent = txt;
        };
        setTxt('#dtPlClicksCount', Number(link.clicks_count || 0).toLocaleString('en-IN'));
        setTxt('#dtPlSignupsCount', Number(link.signups_count || 0).toLocaleString('en-IN'));
        setTxt('#dtPlOrdersCount', Number(link.orders_count || 0).toLocaleString('en-IN'));
        var revEl = root.querySelector('#dtPlRevenueCount span');
        if (revEl) revEl.textContent = Math.round(Number(link.revenue_generated || 0)).toLocaleString('en-IN');
        var uInp = root.querySelector('#dtPlUrlInput');
        if (uInp) uInp.value = url;
        var iInp = root.querySelector('#dtPlInviteInput');
        if (iInp) iInp.value = inviteUrl;
        var openBtn = root.querySelector('#dtPlOpenBtn');
        if (openBtn) openBtn.setAttribute('href', url);
    }

    var _plFetching = false;
    window.dtInitPersonalLinkWidget = function (forceRefresh) {
        injectStyles();
        var roots = document.querySelectorAll('[data-dt-personal-link-root]');
        if (!roots || roots.length === 0) return;

        var cached = window.DT_PERSONAL_LINK || window.dtPersonalLink || null;
        if (cached && cached.code && !forceRefresh) {
            renderAll(cached, null);
        }

        if (_plFetching && !forceRefresh) return;
        _plFetching = true;
        fetch('/api/auth.php?action=get_personal_link', { credentials: 'same-origin' })
            .then(function (r) {
                if (!r.ok) return null;
                return r.json();
            })
            .then(function (res) {
                _plFetching = false;
                if (res && res.success && res.personal_link) {
                    window.DT_PERSONAL_LINK = res.personal_link;
                    window.dtPersonalLink = res.personal_link;
                    renderAll(res.personal_link, null);
                }
            })
            .catch(function () {
                _plFetching = false;
            });
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            if (window.DT_PERSONAL_LINK || window.dtPersonalLink) {
                window.dtInitPersonalLinkWidget(false);
            }
        });
    } else if (window.DT_PERSONAL_LINK || window.dtPersonalLink) {
        window.dtInitPersonalLinkWidget(false);
    }
})();

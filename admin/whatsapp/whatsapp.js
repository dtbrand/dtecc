/**
 * whatsapp.js — DT Brand's & Jai Hanuman Tex WhatsApp CRM Master JavaScript Engine
 * Real-time D1 SQL Sync, Segment Broadcast Engine, HSM Templates & Gateway Diagnostics
 */

(function () {
    'use strict';

    function esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function normWaPhone(raw) {
        const d = String(raw || '').replace(/[^0-9]/g, '');
        if (!d) return '';
        if (d.length === 10) return '91' + d;
        return d;
    }

    function fmtPhoneDisplay(raw) {
        const d = normWaPhone(raw);
        if (!d) return '—';
        if (d.length === 12 && d.startsWith('91')) {
            return '+91 ' + d.slice(2, 7) + ' ' + d.slice(7);
        }
        return '+' + d;
    }

    function liveOrigin() {
        return window.location && window.location.origin ? window.location.origin : '';
    }

    function cleanOriginText(text) {
        const orig = liveOrigin();
        if (!orig) return String(text || '');
        return String(text || '').replace(/https?:\/\/(www\.)?yourdomain\.com/gi, orig);
    }

    function fmtDateShort(raw) {
        const s = String(raw || '').trim();
        if (!s) return 'Recent';
        const d = new Date(s.replace(' ', 'T') + (s.includes('T') ? '' : 'Z'));
        if (Number.isNaN(d.getTime())) return s.slice(0, 16);
        return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }

    const TYPE_LABELS = {
        wholesale: 'Wholesale VIP Partner',
        wholesaler: 'Wholesale VIP Partner',
        reseller: 'Authorized Reseller',
        retailer: 'Retail Boutique Owner',
        retail: 'Retail Direct Shopper',
        customer: 'Retail Direct Shopper',
    };

    const DTWhatsApp = {
        masterNumber: '917046363528',
        studioData: null,

        showToast: function (message, type) {
            if (typeof window.showToast === 'function') {
                window.showToast(message, type || 'info');
                return;
            }
            let container = document.getElementById('dtToastContainer');
            if (!container) {
                container = document.createElement('div');
                container.id = 'dtToastContainer';
                container.className = 'wa-toast-container';
                document.body.appendChild(container);
            }
            const toast = document.createElement('div');
            toast.style.cssText =
                'background:#111827; color:#FFFFFF; padding:10px 16px; border-radius:8px; font-size:13px; font-weight:600; box-shadow:0 4px 14px rgba(0,0,0,0.25); border-left:4px solid ' +
                (type === 'error' ? '#DC2626' : '#15803D') +
                ';';
            toast.textContent = message;
            container.appendChild(toast);
            setTimeout(() => {
                toast.style.opacity = '0';
                toast.style.transition = 'opacity 0.3s ease';
                setTimeout(() => toast.remove(), 300);
            }, 3500);
        },

        confirmAction: function (title, message, onConfirm) {
            let backdrop = document.getElementById('waConfirmModal');
            if (!backdrop) {
                backdrop = document.createElement('div');
                backdrop.id = 'waConfirmModal';
                backdrop.className = 'wa-modal-backdrop';
                backdrop.innerHTML = `
                    <div class="wa-modal-card">
                        <div class="wa-modal-head">
                            <h4 id="waModalTitle" style="margin:0; font-size:14px; font-weight:800; color:#111827;"></h4>
                            <button type="button" onclick="DTWhatsApp.closeModal()" style="background:none; border:none; cursor:pointer; font-size:18px; color:#64748B;">&times;</button>
                        </div>
                        <div class="wa-modal-body" id="waModalMessage"></div>
                        <div class="wa-modal-footer">
                            <button type="button" class="wa-btn-pale" onclick="DTWhatsApp.closeModal()">Cancel</button>
                            <button type="button" class="wa-btn-gold" id="waModalConfirmBtn">Confirm</button>
                        </div>
                    </div>
                `;
                document.body.appendChild(backdrop);
            }

            document.getElementById('waModalTitle').textContent = title;
            document.getElementById('waModalMessage').textContent = message;

            const confirmBtn = document.getElementById('waModalConfirmBtn');
            const newConfirmBtn = confirmBtn.cloneNode(true);
            confirmBtn.parentNode.replaceChild(newConfirmBtn, confirmBtn);

            newConfirmBtn.addEventListener('click', function () {
                DTWhatsApp.closeModal();
                if (typeof onConfirm === 'function') {
                    onConfirm();
                }
            });

            backdrop.classList.add('active');
        },

        closeModal: function () {
            const backdrop = document.getElementById('waConfirmModal');
            if (backdrop) {
                backdrop.classList.remove('active');
            }
        },

        syncMockup: function (inputElementId, targetMockupId) {
            const input = document.getElementById(inputElementId);
            const target = document.getElementById(targetMockupId);
            if (input && target) {
                target.textContent = cleanOriginText(input.value) || 'Namaste! Type your message...';
            }
        },

        applyTemplate: function (selectId, contentId, nameId, mockupId) {
            const sel = document.getElementById(selectId);
            if (!sel) return;
            const opt = sel.options[sel.selectedIndex];
            if (!opt) return;

            const content = opt.getAttribute('data-content') || '';
            const custName =
                nameId && document.getElementById(nameId)
                    ? document.getElementById(nameId).value || 'Valued Partner'
                    : 'Valued Partner';
            const orig = liveOrigin() || '';

            const rendered = cleanOriginText(content)
                .replace(/\{\{customer_name\}\}/g, custName)
                .replace(/\{\{merchant_name\}\}/g, custName)
                .replace(/\{\{order_no\}\}/g, 'DT-ORD-LATEST')
                .replace(/\{\{amount\}\}/g, '4,890')
                .replace(/\{\{item_count\}\}/g, '2')
                .replace(/\{\{bale_qty\}\}/g, '25')
                .replace(/\{\{courier\}\}/g, 'Delhivery Express')
                .replace(/\{\{tracking_no\}\}/g, 'PENDING-AWB')
                .replace(/\{\{tracking_url\}\}/g, `${orig}/track.php`);

            const contentElem = document.getElementById(contentId);
            if (contentElem) {
                contentElem.value = rendered;
            }
            if (mockupId) {
                this.syncMockup(contentId, mockupId);
            }
        },

        updateConciergeLaunchCount: function () {
            const sel = document.getElementById('waTargetAudience');
            const btn = document.getElementById('waLaunchInstantBtn');
            if (!sel || !btn || !DTWhatsApp.studioData || !DTWhatsApp.studioData.counts) return;
            const c = DTWhatsApp.studioData.counts;
            const map = {
                wholesale: c.wholesale || 0,
                reseller: c.reseller || 0,
                retail: c.retail || 0,
                all: c.total_contacts || 0,
            };
            const val = sel.value || 'all';
            const n = map[val] ?? (c.total_contacts || 0);
            const span = btn.querySelector('span');
            if (span) span.textContent = `Launch Instant Broadcast (${Number(n).toLocaleString('en-IN')} Contacts)`;
        },

        renderConciergeContacts: function (filterText) {
            const listEl = document.getElementById('waConciergeContactsList');
            if (!listEl || !DTWhatsApp.studioData) return;
            const leads = Array.isArray(DTWhatsApp.studioData.leads) ? DTWhatsApp.studioData.leads : [];
            const q = String(
                filterText !== undefined ? filterText : document.getElementById('waConciergeSearch')?.value || ''
            )
                .trim()
                .toLowerCase();
            const filtered = leads.filter(
                (c) =>
                    !q ||
                    String(c.name || '')
                        .toLowerCase()
                        .includes(q) ||
                    String(c.phone || '')
                        .toLowerCase()
                        .includes(q) ||
                    String(c.city || '')
                        .toLowerCase()
                        .includes(q) ||
                    String(c.type || '')
                        .toLowerCase()
                        .includes(q)
            );
            if (!filtered.length) {
                listEl.innerHTML =
                    '<div style="text-align:center; padding:28px 14px; color:#64748B; font-size:0.84rem;">No matching WhatsApp contacts found in D1 database.</div>';
                return;
            }
            listEl.innerHTML = filtered
                .slice(0, 25)
                .map((c) => {
                    const name = String(c.name || 'Trade Partner');
                    const ph = normWaPhone(c.phone);
                    const rawType = String(c.type || 'retail');
                    const typeLbl = rawType.charAt(0).toUpperCase() + rawType.slice(1);
                    const initial = name.charAt(0).toUpperCase() || 'C';
                    const isPending = String(c.status || '').toLowerCase() === 'pending';
                    const msgText = encodeURIComponent(
                        `Namaste ${name} ji! DT Brand's & Jai Hanuman Tex Surat depot is here with our latest wholesale pure silk catalog. How may we assist your purchase today?`
                    );
                    return `<div class="adm-wa-lead-item">
                        <div class="adm-wa-lead-left">
                            <div class="adm-wa-avatar">${esc(initial)}</div>
                            <div class="adm-wa-lead-meta">
                                <span class="adm-wa-lead-name">${esc(name)} <small style="color:#8A681F; font-weight:600;">${esc(fmtPhoneDisplay(ph))}</small></span>
                                <span class="adm-wa-lead-inquiry">${esc([c.city, c.state].filter(Boolean).join(', ') || 'Surat Trade Network')} &bull; ₹${Math.round(Number(c.lifetime_spend || 0)).toLocaleString('en-IN')}</span>
                            </div>
                        </div>
                        <div class="wa-lead-row-actions">
                            <span class="adm-badge ${isPending ? 'warning' : 'gold'}">${esc(isPending ? 'Pending KYC' : typeLbl)}</span>
                            ${
                                isPending
                                    ? `<button type="button" class="wa-btn-pale" style="padding:4px 8px; font-size:11px;" onclick="DTWhatsApp.updateLeadStatus(${Number(c.id)}, 'active', this)">Approve</button>`
                                    : ''
                            }
                            <a href="/admin/whatsapp/inbox.php?phone=${encodeURIComponent(ph)}" class="wa-btn-pale" style="padding:4px 8px; font-size:11px; text-decoration:none;" title="Open in Team Inbox">Inbox</a>
                            <a href="https://wa.me/${esc(ph)}?text=${msgText}" target="_blank" rel="noopener" class="wa-btn-emerald" style="padding:4px 9px; font-size:11px;" title="1-Click WhatsApp Direct Connect">
                                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                <span>Chat</span>
                            </a>
                        </div>
                    </div>`;
                })
                .join('');
        },

        hydrateAllStudioViews: function (data) {
            if (!data || !data.counts) return;
            DTWhatsApp.studioData = data;
            const c = data.counts;
            const g = data.gateway || {};

            // Header / Gateway latency + Sync status badges
            const latBadge = document.getElementById('hdrLatencyBadge');
            if (latBadge) latBadge.textContent = `${Number(g.latency_ms || 12)}ms`;
            const gtwLat = document.getElementById('gtwLatencyVal');
            if (gtwLat) gtwLat.textContent = `${Number(g.latency_ms || 12)}ms`;
            const tplLat = document.getElementById('tplLatencyBadge');
            if (tplLat) tplLat.textContent = `${Number(g.latency_ms || 12)}ms`;

            const syncBadge = document.getElementById('waSyncStatusBadge');
            if (syncBadge) {
                const nowStr = new Date().toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hour12: true,
                });
                syncBadge.textContent = `D1 Synced · ${nowStr}`;
            }

            // 1. Concierge Hub KPI Cards
            const setTxt = (id, v) => {
                const el = document.getElementById(id);
                if (el) el.textContent = v;
            };
            setTxt('waKpiTotalContacts', Number(c.total_contacts || 0).toLocaleString('en-IN'));
            setTxt('waKpiTotalContactsSub', `${Number(c.active_contacts || 0)} Verified Active`);
            setTxt('waKpiWholesalers', Number(c.wholesale || 0).toLocaleString('en-IN'));
            setTxt('waKpiResellers', Number(c.reseller || 0).toLocaleString('en-IN'));
            setTxt('waKpiGatewayVal', `${Number(c.campaigns_count || 0).toLocaleString('en-IN')} Sent`);
            setTxt(
                'waKpiGatewaySub',
                `${Number(c.logs_count || 0)} Cloud Log${Number(c.logs_count || 0) === 1 ? '' : 's'} · ${g.meta_configured ? 'Meta Cloud' : 'Dual Mode'}`
            );

            // Concierge contact list & audience select
            DTWhatsApp.renderConciergeContacts();

            const waTargetSel = document.getElementById('waTargetAudience');
            if (waTargetSel) {
                const prevVal = waTargetSel.value || 'all';
                waTargetSel.innerHTML =
                    `<option value="wholesale">All Wholesalers &amp; B2B Partners (${Number(c.wholesale || 0)} VIP Accounts)</option>` +
                    `<option value="reseller">All Registered Resellers (${Number(c.reseller || 0)} Active)</option>` +
                    `<option value="retail">All Retail Customers (${Number(c.retail || 0)} Direct)</option>` +
                    `<option value="all">Entire Combined Network (${Number(c.total_contacts || 0)} Contacts)</option>`;
                if (Array.from(waTargetSel.options).some((o) => o.value === prevVal)) {
                    waTargetSel.value = prevVal;
                }
                DTWhatsApp.updateConciergeLaunchCount();
            }

            // 2. Broadcast Studio Audience Select & History Table
            const bcastSel = document.getElementById('dtWaAudience');
            if (bcastSel) {
                const prevB = bcastSel.value || 'wholesale';
                bcastSel.innerHTML =
                    `<option value="wholesale">Wholesale VIP Partners (${Number(c.wholesale || 0)} Active)</option>` +
                    `<option value="reseller">Reseller Network (${Number(c.reseller || 0)} Active)</option>` +
                    `<option value="retailer">Retailer &amp; Boutique Owners (${Number(c.retailer || 0)} Active)</option>` +
                    `<option value="retail">Direct Retail Shoppers (${Number(c.retail || 0)} Active)</option>` +
                    `<option value="all">Entire Combined Network (${Number(c.total_contacts || 0)} Contacts)</option>`;
                if (Array.from(bcastSel.options).some((o) => o.value === prevB)) {
                    bcastSel.value = prevB;
                }
            }
            const bcastModeBadge = document.getElementById('dtWaModeBadge');
            if (bcastModeBadge && g.mode) bcastModeBadge.textContent = g.mode;

            const camps = Array.isArray(data.campaigns) ? data.campaigns : [];
            const campBodyIds = ['dtWaCampaignHistoryBody', 'waConciergeCampaignsBody'];
            campBodyIds.forEach((tbId) => {
                const tb = document.getElementById(tbId);
                if (!tb) return;
                tb.innerHTML = camps.length
                    ? camps
                          .slice(0, 15)
                          .map((cp) => {
                              const st = String(cp.status || 'queued').toLowerCase();
                              const badgeCls =
                                  st === 'sent'
                                      ? 'success'
                                      : st === 'failed'
                                        ? 'danger'
                                        : st === 'partial'
                                          ? 'warning'
                                          : 'gold';
                              return `<tr>
                                  <td><code>WA-${Number(cp.id)}</code></td>
                                  <td><strong>${esc(cp.title || 'WhatsApp Broadcast')}</strong></td>
                                  <td><span class="adm-badge info">${esc(String(cp.segment || 'all').toUpperCase())}</span></td>
                                  <td><strong>${Number(cp.recipients_count || 0).toLocaleString('en-IN')}</strong></td>
                                  <td style="max-width:260px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(cp.message || '')}</td>
                                  <td><span class="adm-badge ${badgeCls}">${esc(st.toUpperCase())}</span></td>
                                  <td style="font-size:11.5px; color:#64748B;">${esc(fmtDateShort(cp.created_at))}</td>
                              </tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="7" style="text-align:center; padding:24px; color:#64748B;">No broadcast campaigns dispatched in D1 yet. Use the launcher above to queue your first campaign.</td></tr>';
            });

            // 3. Lead Pipeline (`/admin/whatsapp/leads.php`)
            setTxt('waLeadsTotalBadge', `${Number(c.total_contacts || 0).toLocaleString('en-IN')} Total Leads`);
            const pendBadge = document.getElementById('waLeadsPendingBadge');
            if (pendBadge) {
                const pCnt = Number(c.pending_contacts || 0);
                pendBadge.textContent = `${pCnt.toLocaleString('en-IN')} Pending Approval`;
                pendBadge.style.display = pCnt > 0 ? 'inline-flex' : 'none';
            }
            const leadsBody = document.querySelector('#leadsTable tbody');
            const leads = Array.isArray(data.leads) ? data.leads : [];
            if (leadsBody) {
                leadsBody.innerHTML = leads.length
                    ? leads
                          .map((l) => {
                              const ph = normWaPhone(l.phone);
                              const isPending = String(l.status || '').toLowerCase() === 'pending';
                              const cType = String(l.type || 'retail').toLowerCase();
                              const cName = String(l.name || 'Buyer');
                              const spend = Math.round(Number(l.lifetime_spend || 0));
                              const waMsg = encodeURIComponent(
                                  `Namaste ${cName} ji! DT Brand's & Jai Hanuman Tex Surat depot is here with our latest wholesale pure silk catalog. How may we assist your purchase today?`
                              );
                              return `<tr class="lead-row" data-name="${esc(cName.toLowerCase())}" data-phone="${esc(ph)}" data-type="${esc(cType)}" data-pending="${isPending ? '1' : '0'}">
                                  <td>
                                      <div style="display:flex; align-items:center; gap:8px;">
                                          <div style="width:30px; height:30px; border-radius:50%; background:#FAF5E8; border:1px solid #D4AF37; color:#8A681F; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:12px;">${esc(cName.charAt(0).toUpperCase())}</div>
                                          <div>
                                              <strong style="color:#111827; font-size:13px;">${esc(cName)}</strong>
                                              <div style="font-size:11.5px; color:#64748B; font-weight:600;">${esc(fmtPhoneDisplay(ph))}</div>
                                          </div>
                                      </div>
                                  </td>
                                  <td><span class="adm-badge ${cType === 'retail' || cType === 'customer' ? 'info' : 'gold'}">${esc(TYPE_LABELS[cType] || cType.toUpperCase())}</span></td>
                                  <td>${
                                      isPending
                                          ? '<span class="adm-badge" style="background:#FEF3C7; color:#B45309; font-weight:700;">Awaiting Approval</span>'
                                          : '<span class="adm-badge success" style="font-weight:700;">Verified Active</span>'
                                  }</td>
                                  <td>
                                      <span style="font-weight:700; color:#111827; display:inline-flex; align-items:center; gap:2px;">
                                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>
                                          ${spend.toLocaleString('en-IN')}
                                      </span>
                                  </td>
                                  <td style="font-size:12px; color:#64748B;">${esc(fmtDateShort(l.created_at))}</td>
                                  <td style="text-align:right;">
                                      <div style="display:inline-flex; align-items:center; gap:6px;">
                                          ${
                                              isPending
                                                  ? `<button type="button" class="wa-btn-pale" style="padding:4px 8px; font-size:11px;" onclick="DTWhatsApp.updateLeadStatus(${Number(l.id)}, 'active', this)">Approve</button>`
                                                  : ''
                                          }
                                          <a href="/admin/whatsapp/inbox.php?phone=${encodeURIComponent(ph)}" class="wa-btn-pale" style="padding:4px 8px; font-size:11px; text-decoration:none;" title="Open in Team Inbox">Inbox</a>
                                          <a href="https://wa.me/${esc(ph)}?text=${waMsg}" target="_blank" rel="noopener" class="wa-btn-emerald" style="padding:4px 9px; font-size:11px;" title="1-Click WhatsApp Direct Chat">
                                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                              <span>Chat</span>
                                          </a>
                                      </div>
                                  </td>
                              </tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="6" style="text-align:center; padding:28px; color:#64748B;">No customer WhatsApp leads registered in D1 yet.</td></tr>';
                if (typeof window.filterLeads === 'function') window.filterLeads();
            }

            // 4. Templates & Gateway Studio (`/admin/whatsapp/templates.php`)
            const tpls = Array.isArray(data.templates) ? data.templates : [];
            const tplSel = document.getElementById('waTplSelect');
            if (tplSel && tpls.length > 0) {
                const prevTpl = tplSel.value;
                tplSel.innerHTML = tpls
                    .map(
                        (t) =>
                            `<option value="${esc(t.template_key)}" data-meta="${esc(t.meta_template_id || 'HSM-V1')}" data-content="${esc(t.content || '')}">${esc(t.title || t.template_key)} (${esc(t.meta_template_id || 'HSM')})</option>`
                    )
                    .join('');
                if (prevTpl && Array.from(tplSel.options).some((o) => o.value === prevTpl)) {
                    tplSel.value = prevTpl;
                }
            }
            const bcastTplSel = document.getElementById('dtWaTemplateName');
            if (bcastTplSel && tpls.length > 0) {
                const prevBt = bcastTplSel.value;
                bcastTplSel.innerHTML =
                    '<option value="">Free-form Message Text (24h Window)</option>' +
                    tpls
                        .map((t) => {
                            const metaName = String(t.meta_template_id || t.subject || t.template_key || '').trim();
                            return `<option value="${esc(metaName)}">Template: ${esc(t.title || metaName)} (${esc(metaName)})</option>`;
                        })
                        .join('');
                if (prevBt && Array.from(bcastTplSel.options).some((o) => o.value === prevBt)) {
                    bcastTplSel.value = prevBt;
                }
            }
            const tplGrid = document.getElementById('waTplGrid');
            if (tplGrid) {
                setTxt('waTplLibraryTitle', `Pre-Approved WhatsApp HSM Templates Library (${tpls.length} Templates)`);
                tplGrid.innerHTML = tpls.length
                    ? tpls
                          .map((tpl) => {
                              const cat = String(tpl.category || 'utility').toLowerCase();
                              const tKey = String(tpl.template_key || '');
                              return `<div class="wa-template-card">
                                  <div>
                                      <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
                                          <strong style="color:#111827; font-size:13px;">${esc(tpl.title || tKey)}</strong>
                                          <span class="wa-template-pill ${cat === 'marketing' ? 'marketing' : 'utility'}">${esc(cat.charAt(0).toUpperCase() + cat.slice(1))}</span>
                                      </div>
                                      <div style="font-size:11.5px; color:#64748B; margin-bottom:8px;">
                                          Key: <code>${esc(tKey)}</code> &bull; Ref: <code>${esc(tpl.meta_template_id || 'HSM-V1')}</code>
                                      </div>
                                      <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px; padding:10px; font-size:12px; line-height:1.45; color:#1E293B; margin-bottom:10px; white-space:pre-wrap;">${esc(tpl.content || '')}</div>
                                  </div>
                                  <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #F1F5F9; padding-top:8px; gap:6px;">
                                      <span style="font-size:11px; color:#15803D; font-weight:700;">${esc(String(tpl.status || 'Approved').toUpperCase())}</span>
                                      <div style="display:inline-flex; gap:6px;">
                                          <button type="button" class="wa-btn-pale" style="padding:3px 8px; font-size:11px;" onclick="selectTemplateForTest('${esc(tKey)}')">Use Template</button>
                                          <button type="button" class="wa-btn-pale" style="padding:3px 8px; font-size:11px; color:#DC2626;" onclick="DTWhatsApp.deleteTemplate('${esc(tKey)}', this)">Delete</button>
                                      </div>
                                  </div>
                              </div>`;
                          })
                          .join('')
                    : '<div style="grid-column:1/-1; text-align:center; padding:26px; color:#64748B;">No WhatsApp templates found in D1. Click Sync from Meta or create one below.</div>';
            }

            const gtwMode = document.getElementById('gtwModeBadge');
            if (gtwMode && g.mode) gtwMode.textContent = g.mode;
            const tplVerBadge = document.getElementById('waMetaVerBadge');
            if (tplVerBadge) {
                const verTxt = g.api_version ? String(g.api_version).toUpperCase() : 'V21.0';
                tplVerBadge.innerHTML = `<span class="wa-radar-dot"></span> META CLOUD ${esc(verTxt)}`;
            }
            const gtwStatusBadge = document.getElementById('gtwConfigBadge');
            if (gtwStatusBadge) {
                if (g.meta_configured) {
                    gtwStatusBadge.className = 'adm-badge success';
                    gtwStatusBadge.innerHTML = '<span class="wa-radar-dot"></span> Connected';
                } else {
                    gtwStatusBadge.className = 'adm-badge gold';
                    gtwStatusBadge.textContent = 'Not Configured';
                }
            }
            const logsBody = document.getElementById('waDeliveryLogsBody');
            const logs = Array.isArray(data.logs) ? data.logs : [];
            if (logsBody) {
                logsBody.innerHTML = logs.length
                    ? logs
                          .map((l) => {
                              const st = String(l.status || 'queued').toLowerCase();
                              const stCls = st === 'failed' ? 'danger' : st === 'queued' ? 'gold' : 'success';
                              const rName = l.recipient_name || l.subject || 'Trade Buyer';
                              const msgSnippet = l.message || l.content || l.subject || '';
                              const refId = l.provider_msg_id || l.template_key || `wamid.${l.id || 1}`;
                              const ts = l.sent_at || l.created_at;
                              const errLine = l.error_message
                                  ? `<div style="font-size:11px; color:#DC2626; margin-top:2px; font-weight:600;">${esc(l.error_message)}</div>`
                                  : '';
                              return `<tr>
                                  <td><strong style="color:#111827; font-size:13px;">${esc(rName)}</strong></td>
                                  <td><code style="color:#15803D; font-size:12px;">${esc(l.recipient || '—')}</code></td>
                                  <td style="font-size:12px; max-width:280px; overflow:hidden; text-overflow:ellipsis; white-space:normal;">${esc(msgSnippet)}${errLine}</td>
                                  <td><code style="font-size:11px; background:#F1F5F9; padding:2px 6px; border-radius:4px;">${esc(String(refId).slice(0, 22))}</code></td>
                                  <td><span class="adm-badge ${stCls}">${esc(st.toUpperCase())}</span></td>
                                  <td style="font-size:11.5px; color:#64748B;">${esc(fmtDateShort(ts))}</td>
                                  <td style="text-align:right; white-space:nowrap;">
                                      ${st === 'failed' ? `<button type="button" class="wa-btn-emerald" style="padding:3px 8px; font-size:11px; margin-right:4px;" onclick="DTWhatsApp.retryMessage(${Number(l.id || 0)}, this)">Retry</button>` : ''}
                                      <a href="/admin/integrations/logs.php?slug=whatsapp" class="wa-btn-pale" style="padding:3px 8px; font-size:11px; text-decoration:none;">Logs</a>
                                  </td>
                              </tr>`;
                          })
                          .join('')
                    : '<tr><td colspan="7" style="text-align:center; padding:28px; color:#64748B;">No WhatsApp dispatches logged in D1 yet. Send a test message or launch a broadcast to see live delivery logs.</td></tr>';
            }
        },

        syncStudioData: async function (opts = {}) {
            const btn = opts.btn || document.getElementById('waSyncBtn');
            if (btn) btn.classList.add('is-syncing');
            try {
                const res = await fetch('/api/whatsapp.php?action=studio&_ts=' + Date.now(), {
                    credentials: 'same-origin',
                    cache: 'no-store',
                    headers: { Accept: 'application/json' },
                });
                const data = await res.json().catch(() => null);
                if (res.ok && data && data.success) {
                    DTWhatsApp.hydrateAllStudioViews(data);
                    if (!opts.quiet) {
                        DTWhatsApp.showToast('WhatsApp CRM synced cleanly with live database.', 'success');
                    }
                    return data;
                }
                if (!opts.quiet) {
                    DTWhatsApp.showToast(
                        (data && (data.message || data.error)) || 'Failed to sync WhatsApp studio.',
                        'error'
                    );
                }
            } catch {
                if (!opts.quiet) DTWhatsApp.showToast('Unable to sync WhatsApp studio from server.', 'error');
            } finally {
                if (btn) btn.classList.remove('is-syncing');
            }
            return null;
        },

        launchBroadcast: function (audienceSelectId, messageInputId, progressBarId) {
            const audienceElem = document.getElementById(audienceSelectId);
            const msgElem = document.getElementById(messageInputId);
            const audience = audienceElem ? audienceElem.value : 'all';
            const message = msgElem ? cleanOriginText(msgElem.value.trim()) : '';

            if (!message) {
                DTWhatsApp.showToast('Please enter a campaign message before dispatching.', 'error');
                return;
            }

            this.confirmAction(
                'Confirm WhatsApp Broadcast Launch',
                `Are you sure you want to dispatch this WhatsApp campaign to the selected [${audience.toUpperCase()}] audience? Matching contacts will be logged & queued in Cloudflare D1.`,
                function () {
                    DTWhatsApp.executeBroadcast(audience, message, progressBarId);
                }
            );
        },

        executeBroadcast: function (audience, message, progressBarId) {
            const progress = document.getElementById(progressBarId);
            if (progress) progress.style.width = '30%';

            DTWhatsApp.showToast('Queuing broadcast for ' + audience.toUpperCase() + ' contacts in D1...', 'info');

            const params = new URLSearchParams();
            params.append('action', 'broadcast');
            params.append('audience', audience);
            params.append('message', message);
            const tplNameSel = document.getElementById('dtWaTemplateName');
            if (tplNameSel && tplNameSel.value) {
                params.append('template_name', tplNameSel.value.trim());
            }

            const csrf =
                window.DT_ADMIN_CSRF_TOKEN ||
                window.DT_CSRF_TOKEN ||
                document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
                '';
            const bHeaders = { 'Content-Type': 'application/x-www-form-urlencoded' };
            if (csrf) bHeaders['X-CSRF-Token'] = csrf;

            fetch('/api/whatsapp.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: bHeaders,
                body: params.toString(),
            })
                .then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => null) }))
                .then(({ ok, data }) => {
                    if (progress) {
                        progress.style.width = '100%';
                        setTimeout(() => {
                            progress.style.width = '0%';
                        }, 1800);
                    }

                    if (ok && data && data.success) {
                        const count = Number(data.recipients_count || 0);
                        const sent = Number(data.sent_count || 0);
                        const failed = Number(data.failed_count || 0);
                        const queued = Number(data.queued_count || 0);
                        DTWhatsApp.showToast(
                            data.message ||
                                `Campaign ${data.campaign_id}: ${sent} sent, ${failed} failed, ${queued} queued.`,
                            failed > 0 && sent === 0 ? 'error' : 'success'
                        );
                        const statusElem = document.getElementById('broadcastStatusBadge');
                        if (statusElem) {
                            statusElem.textContent =
                                sent > 0 || failed > 0
                                    ? `${data.campaign_id} · ${sent} sent / ${failed} fail`
                                    : `${data.campaign_id} · ${count} queued`;
                            statusElem.className = failed > 0 && sent === 0 ? 'adm-badge danger' : 'adm-badge green';
                        }
                        DTWhatsApp.syncStudioData({ quiet: true });
                    } else {
                        DTWhatsApp.showToast(
                            (data && (data.error || data.message)) || 'Failed to dispatch broadcast.',
                            'error'
                        );
                    }
                })
                .catch(() => {
                    if (progress) progress.style.width = '0%';
                    DTWhatsApp.showToast('Network error connecting to broadcast API.', 'error');
                });
        },

        saveTemplate: function (e) {
            if (e && e.preventDefault) e.preventDefault();
            const key = (document.getElementById('tplNewKey')?.value || '').trim();
            const title = (document.getElementById('tplNewTitle')?.value || '').trim();
            const category = (document.getElementById('tplNewCategory')?.value || 'utility').trim();
            const content = (document.getElementById('tplNewContent')?.value || '').trim();
            const btn = document.getElementById('btnSaveWaTpl');
            if (!key || !title || !content) {
                DTWhatsApp.showToast('Template key, title, and message body are required.', 'error');
                return false;
            }
            if (btn) btn.disabled = true;
            const csrf =
                window.DT_ADMIN_CSRF_TOKEN ||
                window.DT_CSRF_TOKEN ||
                document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
                '';
            const tplHeaders = { 'Content-Type': 'application/json' };
            if (csrf) tplHeaders['X-CSRF-Token'] = csrf;
            fetch('/api/whatsapp.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: tplHeaders,
                body: JSON.stringify({ action: 'save_template', template_key: key, title, category, content }),
            })
                .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => null) }))
                .then(({ ok, d }) => {
                    if (btn) btn.disabled = false;
                    if (ok && d && d.success) {
                        DTWhatsApp.showToast(d.message || 'Template saved to D1!', 'success');
                        if (document.getElementById('waNewTplForm')) document.getElementById('waNewTplForm').reset();
                        DTWhatsApp.syncStudioData({ quiet: true });
                    } else {
                        DTWhatsApp.showToast((d && (d.message || d.error)) || 'Failed to save template.', 'error');
                    }
                })
                .catch(() => {
                    if (btn) btn.disabled = false;
                    DTWhatsApp.showToast('Network error saving WhatsApp template.', 'error');
                });
            return false;
        },

        deleteTemplate: function (templateKey, btnElem) {
            if (!templateKey) return;
            DTWhatsApp.confirmAction(
                'Delete WhatsApp Template',
                `Delete template '${templateKey}' from the database?`,
                function () {
                    if (btnElem) btnElem.disabled = true;
                    const csrf =
                        window.DT_ADMIN_CSRF_TOKEN ||
                        window.DT_CSRF_TOKEN ||
                        document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
                        '';
                    const hdrs = { 'Content-Type': 'application/json' };
                    if (csrf) hdrs['X-CSRF-Token'] = csrf;
                    fetch('/api/whatsapp.php', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: hdrs,
                        body: JSON.stringify({ action: 'delete_template', template_key: templateKey }),
                    })
                        .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => null) }))
                        .then(({ ok, d }) => {
                            if (btnElem) btnElem.disabled = false;
                            if (ok && d && d.success) {
                                DTWhatsApp.showToast(d.message || 'Template deleted.', 'success');
                                DTWhatsApp.syncStudioData({ quiet: true });
                            } else {
                                DTWhatsApp.showToast((d && d.message) || 'Failed to delete template.', 'error');
                            }
                        })
                        .catch(() => {
                            if (btnElem) btnElem.disabled = false;
                            DTWhatsApp.showToast('Network error deleting template.', 'error');
                        });
                }
            );
        },

        retryMessage: function (logId, btnElem) {
            if (!logId) return;
            if (btnElem) {
                btnElem.disabled = true;
                btnElem.textContent = 'Sending...';
            }
            const csrf =
                window.DT_ADMIN_CSRF_TOKEN ||
                window.DT_CSRF_TOKEN ||
                document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
                '';
            const hdrs = { 'Content-Type': 'application/json' };
            if (csrf) hdrs['X-CSRF-Token'] = csrf;
            fetch('/api/whatsapp.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: hdrs,
                body: JSON.stringify({ action: 'retry_message', log_id: logId }),
            })
                .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => null) }))
                .then(({ ok, d }) => {
                    if (btnElem) {
                        btnElem.disabled = false;
                        btnElem.textContent = 'Retry';
                    }
                    if (ok && d && d.success) {
                        DTWhatsApp.showToast(d.message || 'Message resent live!', 'success');
                    } else {
                        DTWhatsApp.showToast((d && d.message) || 'Retry failed.', 'error');
                    }
                    DTWhatsApp.syncStudioData({ quiet: true });
                })
                .catch(() => {
                    if (btnElem) {
                        btnElem.disabled = false;
                        btnElem.textContent = 'Retry';
                    }
                    DTWhatsApp.showToast('Network error retrying message.', 'error');
                });
        },

        syncMetaTemplates: function (btnElem) {
            if (btnElem) {
                btnElem.disabled = true;
                btnElem.setAttribute('data-orig-html', btnElem.innerHTML);
                btnElem.innerHTML = '<span>Syncing Meta...</span>';
            }
            const csrf =
                window.DT_ADMIN_CSRF_TOKEN ||
                window.DT_CSRF_TOKEN ||
                document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
                '';
            const headers = { 'Content-Type': 'application/json' };
            if (csrf) headers['X-CSRF-Token'] = csrf;
            fetch('/api/whatsapp.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers,
                body: JSON.stringify({ action: 'sync_templates' }),
            })
                .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => null) }))
                .then(({ ok, d }) => {
                    if (btnElem) {
                        btnElem.disabled = false;
                        btnElem.innerHTML = btnElem.getAttribute('data-orig-html') || '<span>Sync from Meta</span>';
                    }
                    if (ok && d && d.success) {
                        DTWhatsApp.showToast(
                            d.message || `Synced ${d.synced_count || 0} templates from Meta.`,
                            'success'
                        );
                        DTWhatsApp.syncStudioData({ quiet: true });
                    } else {
                        DTWhatsApp.showToast(
                            (d && (d.message || d.error)) || 'Failed to sync templates from Meta.',
                            'error'
                        );
                    }
                })
                .catch(() => {
                    if (btnElem) {
                        btnElem.disabled = false;
                        btnElem.innerHTML = btnElem.getAttribute('data-orig-html') || '<span>Sync from Meta</span>';
                    }
                    DTWhatsApp.showToast('Network error syncing Meta templates.', 'error');
                });
        },

        pingGateway: function (latencyBadgeId, buttonElem) {
            if (buttonElem) {
                buttonElem.disabled = true;
                buttonElem.setAttribute('data-orig-html', buttonElem.innerHTML);
                buttonElem.innerHTML =
                    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="animation:spin 1s linear infinite;"><line x1="12" y1="2" x2="12" y2="6"></line><line x1="12" y1="18" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"></line><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"></line><line x1="2" y1="12" x2="6" y2="12"></line><line x1="18" y1="12" x2="22" y2="12"></line><line x1="4.93" y1="19.07" x2="7.76" y2="16.24"></line><line x1="16.24" y1="7.76" x2="19.07" y2="4.93"></line></svg><span>Pinging...</span>';
            }

            fetch('/api/whatsapp.php?action=test_ping&_ts=' + Date.now(), { credentials: 'same-origin' })
                .then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => null) }))
                .then(({ ok, data }) => {
                    if (buttonElem) {
                        buttonElem.disabled = false;
                        buttonElem.innerHTML =
                            buttonElem.getAttribute('data-orig-html') ||
                            `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg><span>Ping Gateway</span> <small id="${esc(latencyBadgeId)}" style="color:#15803D; font-weight:700;"></small>`;
                    }
                    const badge = document.getElementById(latencyBadgeId);
                    if (ok && data && data.success) {
                        if (badge) {
                            badge.textContent = `${data.latency_ms}ms`;
                            badge.style.color = '#15803D';
                        }
                        const detail = data.message || `Meta Cloud API connected (${data.latency_ms}ms)`;
                        DTWhatsApp.showToast(detail, 'success');
                    } else {
                        if (badge) {
                            badge.textContent = 'Alert';
                            badge.style.color = '#DC2626';
                        }
                        DTWhatsApp.showToast(
                            (data && (data.error || data.message)) || 'Gateway check returned an error.',
                            'error'
                        );
                    }
                })
                .catch(() => {
                    if (buttonElem) {
                        buttonElem.disabled = false;
                        buttonElem.innerHTML =
                            buttonElem.getAttribute('data-orig-html') || '<span>Ping Meta Cloud</span>';
                    }
                    const badge = document.getElementById(latencyBadgeId);
                    if (badge) {
                        badge.textContent = 'Offline';
                        badge.style.color = '#DC2626';
                    }
                    DTWhatsApp.showToast('Unable to reach WhatsApp API gateway.', 'error');
                });
        },

        updateLeadStatus: function (leadId, newStatus, btnElem) {
            const params = new URLSearchParams();
            params.append('action', 'update_lead_status');
            params.append('lead_id', leadId);
            params.append('status', newStatus);

            const csrf =
                window.DT_ADMIN_CSRF_TOKEN ||
                window.DT_CSRF_TOKEN ||
                document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
                '';
            const lHeaders = { 'Content-Type': 'application/x-www-form-urlencoded' };
            if (csrf) lHeaders['X-CSRF-Token'] = csrf;

            fetch('/api/whatsapp.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: lHeaders,
                body: params.toString(),
            })
                .then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => null) }))
                .then(({ ok, data }) => {
                    if (ok && data && data.success) {
                        DTWhatsApp.showToast(`Lead #${leadId} marked as ${newStatus.toUpperCase()}`, 'success');
                        if (btnElem) {
                            btnElem.textContent = newStatus === 'active' ? 'Approved' : 'Updated';
                            btnElem.className = 'adm-badge success';
                        }
                        DTWhatsApp.syncStudioData({ quiet: true });
                    } else {
                        DTWhatsApp.showToast(
                            (data && (data.error || data.message)) || 'Could not update lead status.',
                            'error'
                        );
                    }
                })
                .catch(() => {
                    DTWhatsApp.showToast(`Network error updating Lead #${leadId}.`, 'error');
                });
        },
    };

    window.DTWhatsApp = DTWhatsApp;

    document.addEventListener('DOMContentLoaded', function () {
        // Normalize any baked placeholder links to active origin
        ['waBroadcastMsg', 'dtWaMsg', 'waContent'].forEach((id) => {
            const el = document.getElementById(id);
            if (el && el.value.includes('yourdomain.com')) {
                el.value = cleanOriginText(el.value);
            }
        });
        const mockupSyncPairs = [
            ['waBroadcastMsg', 'mockupChatBubble'],
            ['dtWaMsg', 'bcastMockupBody'],
            ['waContent', 'mockWaBody'],
        ];
        mockupSyncPairs.forEach(([inpId, mockId]) => {
            const inp = document.getElementById(inpId);
            if (inp) {
                DTWhatsApp.syncMockup(inpId, mockId);
                inp.addEventListener('input', function () {
                    DTWhatsApp.syncMockup(inpId, mockId);
                });
            }
        });

        const waAudSel = document.getElementById('waTargetAudience');
        if (waAudSel) {
            waAudSel.addEventListener('change', function () {
                DTWhatsApp.updateConciergeLaunchCount();
            });
        }

        const cSearch = document.getElementById('waConciergeSearch');
        if (cSearch) {
            cSearch.addEventListener('input', function () {
                DTWhatsApp.renderConciergeContacts(this.value);
            });
        }

        // Initial live D1 SQL studio load + 20s real-time polling
        DTWhatsApp.syncStudioData({ quiet: true });
        setInterval(function () {
            if (document.visibilityState !== 'visible') return;
            if (document.querySelector('.wa-modal-backdrop.active')) return;
            DTWhatsApp.syncStudioData({ quiet: true });
        }, 20000);
    });
})();

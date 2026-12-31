/**
 * DT Brand's Admin Lazy Module: extended
 * Loaded on-demand ONLY for matching /admin/* routes.
 */
(function () {
    'use strict';
    var C = window.__dtHydratorCore;
    if (!C) return;
    var esc = C.esc, escJs = C.escJs, inr = C.inr, RUPEE_SVG = C.RUPEE_SVG, qParam = C.qParam, apiJson = C.apiJson, path = C.path;
    if (typeof window.dtInspectRma !== 'function') {
        window.dtInspectRma = function (orderRef) {
            var clean = String(orderRef || '').trim();
            if (!clean) return;
            window.location.href = '/admin/orders/view.php?id=' + encodeURIComponent(clean);
        };
    }
    if (typeof window.openRefundModal !== 'function') {
        window.openRefundModal = function (orderRef) {
            var clean = String(orderRef || '').trim();
            if (!clean) return;
            window.location.href = '/admin/orders/view.php?id=' + encodeURIComponent(clean);
        };
    }

    // 12. EXTENDED MODULES HYDRATOR (Payments, Returns/Refunds, Reports,
    //     Pricing, Shipping, Customers Analytics/Segments, Marketing,
    //     Notifications/WhatsApp, Reviews, Catalogue, Users Audit/Sessions)
    // =========================================================================
    function hydrateExtendedModules() {
        var fmtNum = function (v) {
            return Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
        };
        var dtBadge = function (txt, tone) {
            var cls = tone || 'gray';
            return '<span class="adm-badge ' + cls + '">' + esc(txt) + '</span>';
        };
        var triggerCsvDownload = function (filename, headers, rows) {
            var escapeCsv = function (c) {
                var s = String(c == null ? '' : c);
                return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
            };
            var lines = [headers.map(escapeCsv).join(',')];
            rows.forEach(function (r) {
                lines.push(r.map(escapeCsv).join(','));
            });
            var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
        };

        // --- A. PAYMENTS MODULE ---
        if (path.indexOf('/admin/payments') === 0) {
            apiJson('/api/payments.php?action=transactions').then(function (data) {
                if (!data || !data.success) return;
                var txs = Array.isArray(data.transactions) ? data.transactions : [];
                var orders = Array.isArray(data.orders) ? data.orders : [];

                if (path === '/admin/payments/' || path === '/admin/payments/index.php' || path === '/admin/payments') {
                    var kpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    var captured = 0,
                        pendingAmt = 0,
                        refundedAmt = 0,
                        failedCnt = 0;
                    txs.forEach(function (t) {
                        var st = String(t.status || '').toLowerCase();
                        var amt = Number(t.amount || 0);
                        if (st === 'captured' || st === 'paid') captured += amt;
                        else if (['pending','authorized','awaiting_verification','rejected'].includes(st)) pendingAmt += amt;
                        else if (st === 'refunded') refundedAmt += amt;
                        else if (st === 'failed') failedCnt++;
                    });
                    if (!txs.length && orders.length) {
                        orders.forEach(function (o) {
                            var ps = String(o.payment_status || '').toLowerCase();
                            var amt = Number(o.total_amount || 0);
                            if (ps === 'paid') captured += amt;
                            else if (ps === 'refunded') refundedAmt += amt;
                            else pendingAmt += amt;
                        });
                    }
                    if (kpis[0]) kpis[0].innerHTML = inr(captured);
                    if (kpis[1]) kpis[1].innerHTML = inr(pendingAmt);
                    if (kpis[2]) kpis[2].innerHTML = inr(refundedAmt);
                    if (kpis[3]) kpis[3].textContent = String(failedCnt);

                    var tbody = document.querySelector('#paymentsLedgerTable tbody, .adm-table tbody');
                    if (tbody) {
                        tbody.innerHTML = txs.length
                            ? txs
                                  .map(function (t) {
                                      var st = String(t.status || 'pending').toLowerCase();
                                      var tone =
                                          st === 'captured' || st === 'paid'
                                              ? 'success'
                                              : st === 'refunded'
                                                ? 'gold'
                                                : st === 'failed'
                                                  ? 'danger'
                                                  : 'amber';
                                      return (
                                          '<tr>' +
                                          '<td>#' +
                                          esc(t.id) +
                                          '</td>' +
                                          '<td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td>' +
                                          '<td>' +
                                          esc(t.customer_name || 'Customer') +
                                          (t.customer_phone
                                              ? '<div style="font-size:11px;color:#64748B;">' +
                                                esc(t.customer_phone) +
                                                '</div>'
                                              : '') +
                                          '</td>' +
                                          '<td>' +
                                          dtBadge(String(t.gateway || 'upi').toUpperCase(), 'gray') +
                                          '</td>' +
                                          '<td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td>' +
                                          '<td><code style="font-size:11px;">' +
                                          esc(t.utr_reference || t.utr_number || t.gateway_payment_id || t.gateway_order_id || '—') +
                                          '</code></td>' +
                                          '<td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td>' +
                                          '<td>' +
                                          dtBadge(st.toUpperCase(), tone) +
                                          '</td>' +
                                          '</tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">No payment transactions recorded yet in D1.</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/successful') === 0) {
                    var cap = txs.filter(function (t) {
                        return ['captured', 'paid', 'success'].indexOf(String(t.status || '').toLowerCase()) !== -1;
                    });
                    var totCap = cap.reduce(function (s, t) {
                        return s + Number(t.amount || 0);
                    }, 0);
                    var sBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (sBadge) sBadge.innerHTML = inr(totCap) + ' Verified';
                    var sBody = document.querySelector('.adm-table tbody');
                    if (sBody) {
                        sBody.innerHTML = cap.length
                            ? cap
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.customer_name || 'Buyer') +
                                          '</td><td>' +
                                          esc(t.gateway || 'upi') +
                                          '</td><td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td><td><code>' +
                                          esc(t.utr_reference || t.utr_number || t.gateway_payment_id || '—') +
                                          '</code></td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td><td>' +
                                          dtBadge('CAPTURED', 'success') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">No settled payment transactions found yet.</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/refunds') === 0) {
                    var refs = txs.filter(function (t) {
                        return String(t.status || '').toLowerCase() === 'refunded';
                    });
                    var rBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (rBadge) rBadge.textContent = refs.length + ' Refunds';
                    var rBody = document.querySelector('.adm-table tbody');
                    if (rBody) {
                        rBody.innerHTML = refs.length
                            ? refs
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.customer_name || 'Customer') +
                                          '</td><td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td><td><code>' +
                                          esc(t.gateway_payment_id || t.utr_reference || t.utr_number || '—') +
                                          '</code></td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td><td>' +
                                          dtBadge('REFUNDED', 'gold') +
                                          '</td><td><a href="/admin/orders/" class="dt-btn dt-btn-pale dt-btn-sm" style="text-decoration:none;">View Order</a></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">Zero processed refunds or chargebacks recorded.</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/failed') === 0) {
                    var failed = txs.filter(function (t) {
                        return String(t.status || '').toLowerCase() === 'failed';
                    });
                    var risk = failed.reduce(function (s, t) {
                        return s + Number(t.amount || 0);
                    }, 0);
                    var fkpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    if (fkpis[0]) fkpis[0].innerHTML = inr(risk);
                    if (fkpis[1]) fkpis[1].textContent = String(failed.length);
                    if (fkpis[2])
                        fkpis[2].textContent = String(
                            failed.filter(function (t) {
                                return !!t.recovered_at;
                            }).length
                        );
                    var fBadge = document.querySelector('.adm-page-title .adm-badge');
                    if (fBadge) fBadge.textContent = failed.length + ' Incidents';
                    var fBody = document.querySelector('.adm-table tbody');
                    if (fBody) {
                        fBody.innerHTML = failed.length
                            ? failed
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.customer_name || 'Customer') +
                                          '</td><td>' +
                                          esc(t.gateway || '—') +
                                          '</td><td><strong>' +
                                          inr(t.amount || 0) +
                                          '</strong></td><td>' +
                                          esc(t.failure_reason || 'Bank / Gateway Declined') +
                                          '</td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td><td>' +
                                          dtBadge('FAILED', 'danger') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#15803D;font-weight:700;">No failed payments recorded!</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/razorpay') === 0) {
                    var rzp = txs.filter(function (t) {
                        return String(t.gateway || '').toLowerCase() === 'razorpay';
                    });
                    var rzpBody = document.querySelector('.adm-table tbody');
                    if (rzpBody) {
                        rzpBody.innerHTML = rzp.length
                            ? rzp
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.customer_name || 'Buyer') +
                                          '</td><td>' +
                                          inr(t.amount || 0) +
                                          '</td><td>' +
                                          dtBadge(String(t.status || '').toUpperCase(), 'success') +
                                          '</td><td><code>' +
                                          esc(t.gateway_payment_id || '—') +
                                          '</code></td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td><td><a href="/admin/orders/" class="dt-btn dt-btn-pale dt-btn-sm">Order</a></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:24px;color:#64748B;">No Razorpay transactions yet.</td></tr>';
                    }
                } else if (path.indexOf('/admin/payments/reconciliation') === 0) {
                    var reconActions = document.querySelector('.adm-page-actions');
                    if (reconActions && !document.getElementById('dtReconPendingUtrLink')) {
                        var uLink = document.createElement('a');
                        uLink.id = 'dtReconPendingUtrLink';
                        uLink.href = '/admin/payments/pending.php';
                        uLink.className = 'dt-btn dt-btn-gold';
                        uLink.style.cssText = 'text-decoration:none;display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:800;padding:6px 14px;';
                        uLink.textContent = 'Pending UTR Queue →';
                        reconActions.insertBefore(uLink, reconActions.firstChild);
                    }
                    var txByOrder = {};
                    txs.forEach(function (t) {
                        if (t.order_number) txByOrder[t.order_number] = t;
                    });
                    var matchedAmt = 0,
                        discAmt = 0,
                        unpaidCap = 0;
                    var reconRows = orders.map(function (o) {
                        var tx = txByOrder[o.order_number] || null;
                        var ordAmt = Number(o.total_amount || 0);
                        var gwAmt = tx ? Number(tx.amount || 0) : 0;
                        var ps = String(o.payment_status || 'pending').toLowerCase();
                        var diff = Math.abs(ordAmt - gwAmt);
                        var st = 'matched';
                        var notes = 'Balanced across Storefront D1 & Gateway';
                        if (!tx && ps === 'pending') {
                            st = 'unpaid_order';
                            notes = 'Pending payment capture';
                            discAmt += ordAmt;
                        } else if (tx && String(tx.status || '') === 'captured' && ps !== 'paid') {
                            st = 'discrepancy';
                            unpaidCap++;
                            discAmt += diff;
                            notes = 'Gateway captured but order unmarked';
                        } else if (tx && diff > 0.5) {
                            st = 'discrepancy';
                            discAmt += diff;
                            notes = 'Amount variance detected';
                        } else {
                            matchedAmt += ordAmt;
                        }
                        return (
                            '<tr><td><strong>' +
                            esc(o.order_number) +
                            '</strong></td><td><strong>' +
                            inr(ordAmt) +
                            '</strong></td><td>' +
                            dtBadge(ps.toUpperCase(), ps === 'paid' ? 'success' : 'amber') +
                            '</td><td>' +
                            dtBadge(
                                tx
                                    ? String(tx.gateway || 'upi').toUpperCase()
                                    : String(o.payment_method || 'COD').toUpperCase(),
                                'gray'
                            ) +
                            '</td><td>' +
                            inr(gwAmt) +
                            '</td><td><strong style="color:' +
                            (diff > 0.5 ? '#DC2626' : '#15803D') +
                            ';">' +
                            inr(diff) +
                            '</strong></td><td><code>' +
                            esc(tx ? tx.utr_reference || tx.utr_number || tx.gateway_payment_id || '—' : '—') +
                            '</code></td><td>' +
                            dtBadge(
                                st.replace('_', ' ').toUpperCase(),
                                st === 'matched' ? 'success' : st === 'unpaid_order' ? 'danger' : 'amber'
                            ) +
                            '</td><td style="font-size:0.75rem;color:#64748B;">' +
                            esc(notes) +
                            '</td></tr>'
                        );
                    });
                    var rkpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    if (rkpis[0]) rkpis[0].textContent = String(orders.length);
                    if (rkpis[1]) rkpis[1].innerHTML = inr(matchedAmt);
                    if (rkpis[2]) rkpis[2].innerHTML = inr(discAmt);
                    if (rkpis[3]) rkpis[3].textContent = String(unpaidCap);
                    var rBodyEl = document.querySelector('#reconTable tbody');
                    if (rBodyEl)
                        rBodyEl.innerHTML = reconRows.length
                            ? reconRows.join('')
                            : '<tr><td colspan="9" style="text-align:center;padding:24px;color:#64748B;">No orders to reconcile.</td></tr>';
                    // Mount real B2B Wallet Top-Up & Payout Settlement queue (uses Wave 120 atomic endpoints)
                    var reconTable = document.getElementById('reconTable');
                    var wHost = document.getElementById('dtWalletSettlementCard');
                    if (!wHost && reconTable && reconTable.parentNode) {
                        wHost = document.createElement('div');
                        wHost.id = 'dtWalletSettlementCard';
                        wHost.className = 'adm-card';
                        wHost.style.cssText = 'margin-top:20px;padding:18px;border:1px solid #E5E1D7;border-radius:10px;background:#fff;';
                        wHost.innerHTML =
                            '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;flex-wrap:wrap;">' +
                            '<div><h3 style="margin:0;font-size:15px;font-weight:800;color:#14110E;">B2B Wallet Top-Ups &amp; Payout Requests</h3>' +
                            '<div style="font-size:12px;color:#64748B;">Atomic approval &amp; hold release backed by D1 wallet_transactions</div></div>' +
                            '<span id="dtWalletPendingPill" class="adm-badge adm-badge-amber">Loading...</span></div>' +
                            '<div style="overflow-x:auto;"><table class="adm-table" style="width:100%;"><thead><tr>' +
                            '<th>ID</th><th>Partner &amp; Balance</th><th>Bank KYC</th><th>Type</th><th>Amount</th><th>Reference / Note</th><th>Status</th><th style="text-align:right;">Action</th>' +
                            '</tr></thead><tbody id="dtWalletSettlementBody"><tr><td colspan="8" style="text-align:center;padding:18px;color:#64748B;">Loading wallet queue...</td></tr></tbody></table></div>';
                        reconTable.parentNode.appendChild(wHost);
                    }
                    var loadWalletQueue = function () {
                        apiJson('/api/payments.php?action=wallet_requests').then(function (wData) {
                            var wb = document.getElementById('dtWalletSettlementBody');
                            var wp = document.getElementById('dtWalletPendingPill');
                            if (!wData || !wData.success) {
                                if (wp) wp.textContent = 'Unavailable';
                                return;
                            }
                            var wRows = Array.isArray(wData.requests) ? wData.requests : [];
                            if (wp) wp.textContent = String(wData.pending_count || 0) + ' Pending';
                            if (!wb) return;
                            wb.innerHTML = wRows.length
                                ? wRows
                                      .map(function (wr) {
                                          var wst = String(wr.status || 'pending').toLowerCase();
                                          var wKind = String(wr.transaction_type || wr.type || 'credit').toLowerCase();
                                          var isPend = wst === 'pending';
                                          var wTone = wst === 'completed' ? 'success' : wst === 'rejected' ? 'danger' : 'amber';
                                          var bkSt = String(wr.bank_kyc_status || 'not_submitted').toLowerCase();
                                          var bkLine = wr.bank_account_masked
                                              ? '<div style="font-size:11px;font-weight:700;color:#14110E;">' +
                                                esc(wr.bank_name || 'Bank') + ' ' + esc(wr.bank_account_masked) +
                                                '</div><div style="font-size:10.5px;color:#64748B;">' +
                                                esc(wr.bank_ifsc || '') + (wr.bank_upi_id ? ' · ' + esc(wr.bank_upi_id) : '') +
                                                '</div>' + dtBadge(bkSt.toUpperCase(), bkSt === 'verified' ? 'success' : 'gray')
                                              : wr.bank_upi_id
                                                ? '<div style="font-size:11px;font-weight:700;color:#14110E;">' + esc(wr.bank_upi_id) + '</div>' + dtBadge(bkSt.toUpperCase(), bkSt === 'verified' ? 'success' : 'gray')
                                                : '<span style="font-size:11px;color:#94A3B8;">Not saved</span>';
                                          var availBal = Number(wr.wallet_withdrawable != null ? wr.wallet_withdrawable : Math.max(0, Number(wr.wallet_balance || 0) - Number(wr.pending_payout || 0)));
                                          return (
                                              '<tr><td>#' +
                                              esc(wr.id) +
                                              '</td><td><strong>' +
                                              esc(wr.customer_name || 'Partner #' + (wr.customer_id || '')) +
                                              '</strong>' +
                                              (wr.customer_phone
                                                  ? '<div style="font-size:11px;color:#64748B;">' + esc(wr.customer_phone) + '</div>'
                                                  : '') +
                                              '<div style="font-size:10.5px;color:#0F766E;margin-top:2px;">Avail: ' + inr(availBal) + ' · Held: ' + inr(wr.pending_payout || 0) + '</div>' +
                                              '</td><td>' +
                                              bkLine +
                                              '</td><td>' +
                                              dtBadge(wKind.toUpperCase(), wKind === 'payout' || wKind === 'withdraw' ? 'gold' : 'gray') +
                                              '</td><td><strong>' +
                                              inr(wr.amount || 0) +
                                              '</strong></td><td style="font-size:11.5px;color:#475569;max-width:220px;">' +
                                              esc(wr.reference_note || wr.reference || wr.description || '—') +
                                              '</td><td>' +
                                              dtBadge(wst.toUpperCase(), wTone) +
                                              '</td><td style="text-align:right;white-space:nowrap;">' +
                                              (isPend
                                                  ? '<button type="button" class="dt-btn dt-btn-emerald dt-btn-sm" data-w-act="wallet_approve" data-w-id="' +
                                                    esc(wr.id) +
                                                    '" style="margin-right:6px;">Approve</button>' +
                                                    '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-w-act="wallet_reject" data-w-id="' +
                                                    esc(wr.id) +
                                                    '">Reject</button>'
                                                  : '—') +
                                              '</td></tr>'
                                          );
                                      })
                                      .join('')
                                : '<tr><td colspan="8" style="text-align:center;padding:20px;color:#64748B;">No wallet top-up or payout requests yet.</td></tr>';
                            wb.querySelectorAll('button[data-w-act]').forEach(function (btn) {
                                btn.addEventListener('click', function () {
                                    var act = btn.getAttribute('data-w-act');
                                    var tid = Number(btn.getAttribute('data-w-id') || 0);
                                    if (!act || tid <= 0) return;
                                    var refNote = '';
                                    if (typeof window.prompt === 'function') {
                                        var promptMsg = act === 'wallet_approve'
                                            ? 'Enter Bank/UPI UTR reference (optional):'
                                            : 'Enter rejection reason (optional):';
                                        var val = window.prompt(promptMsg, '');
                                        if (val === null) return;
                                        refNote = String(val || '').trim().slice(0, 200);
                                    }
                                    btn.disabled = true;
                                    var fetcher = typeof window.dtAdminFetch === 'function' ? window.dtAdminFetch : fetch;
                                    fetcher('/api/payments.php', {
                                        method: 'POST',
                                        credentials: 'same-origin',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ action: act, id: tid, reference_note: refNote }),
                                    })
                                        .then(function (r) {
                                            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; });
                                        })
                                        .then(function (res) {
                                            if (res.ok && res.d && res.d.success) {
                                                if (typeof window.dtAdminToast === 'function') window.dtAdminToast(res.d.message || 'Updated', 'success');
                                                loadWalletQueue();
                                            } else {
                                                btn.disabled = false;
                                                if (typeof window.dtAdminToast === 'function') window.dtAdminToast((res.d && res.d.message) || 'Action failed', 'error');
                                            }
                                        })
                                        .catch(function () {
                                            btn.disabled = false;
                                            if (typeof window.dtAdminToast === 'function') window.dtAdminToast('Network error', 'error');
                                        });
                                });
                            });
                        });
                    };
                    loadWalletQueue();
                } else if (path.indexOf('/admin/payments/webhooks') === 0) {
                    var whBody = document.querySelector('.adm-table tbody');
                    if (whBody) {
                        apiJson('/api/payments.php?action=webhook_logs').then(function (wlData) {
                            var logs = wlData && wlData.success && Array.isArray(wlData.logs) ? wlData.logs : [];
                            whBody.innerHTML = logs.length
                                ? logs
                                      .map(function (lg) {
                                          var isVer = Number(lg.verified || 0) === 1;
                                          return (
                                              '<tr><td>#' +
                                              esc(lg.id) +
                                              '</td><td><strong>' +
                                              esc(String(lg.provider || '').toUpperCase()) +
                                              '</strong></td><td>' +
                                              esc(lg.event_type || 'webhook') +
                                              '</td><td>' +
                                              dtBadge('HTTP ' + String(lg.status_code || 0), Number(lg.status_code) >= 200 && Number(lg.status_code) < 300 ? 'success' : 'danger') +
                                              '</td><td>' +
                                              dtBadge(isVer ? 'VERIFIED' : 'REJECTED', isVer ? 'success' : 'danger') +
                                              '</td><td><code>' +
                                              esc(lg.event_id || '—') +
                                              '</code></td><td>' +
                                              esc((lg.created_at || '').slice(0, 16)) +
                                              '</td></tr>'
                                          );
                                      })
                                      .join('')
                                : '<tr><td colspan="7" style="text-align:center;padding:24px;color:#64748B;">No webhook deliveries logged in D1 yet.</td></tr>';
                        });
                    }
                } else if (path.indexOf('/admin/payments/audit') === 0) {
                    var aBody = document.querySelector('.adm-table tbody');
                    if (aBody) {
                        aBody.innerHTML = txs.length
                            ? txs
                                  .map(function (t) {
                                      return (
                                          '<tr><td>#' +
                                          esc(t.id) +
                                          '</td><td><strong>' +
                                          esc(t.order_number || '—') +
                                          '</strong></td><td>' +
                                          esc(t.gateway || 'upi') +
                                          '</td><td>' +
                                          inr(t.amount || 0) +
                                          '</td><td>' +
                                          dtBadge(String(t.status || '').toUpperCase(), 'gold') +
                                          '</td><td><code>' +
                                          esc(t.gateway_payment_id || t.utr_reference || t.utr_number || '—') +
                                          '</code></td><td>' +
                                          esc((t.created_at || '').slice(0, 16)) +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="7" style="text-align:center;padding:24px;color:#64748B;">No payment events logged in D1 yet.</td></tr>';
                    }
                }
            });
        }

        // --- B. ORDERS: RETURNS & REFUNDS ---
        if (path.indexOf('/admin/orders/returns') === 0) {
            apiJson('/api/orders.php?action=returns_list').then(function (data) {
                if (!data || !data.success) return;
                var list = Array.isArray(data.returns) ? data.returns : [];
                var s = data.stats || {};
                var setText = function (id, txt) {
                    var el = document.getElementById(id);
                    if (el) el.textContent = txt;
                };
                setText('rmaTotalActiveBadge', String(s.total || list.length) + ' Records');
                setText('rmaTabAllCnt', String(s.total || list.length));
                setText('rmaTabReqCnt', String(s.requested || 0));
                setText('rmaTabAppCnt', String(s.approved || 0));
                setText('rmaTabRecCnt', String(s.received || 0));
                setText('rmaTabCompCnt', String(s.completed || 0));
                var amtEl = document.getElementById('rmaKpiTotalAmt');
                if (amtEl) amtEl.innerHTML = inr(s.total_amount || 0);
                setText('rmaKpiPendingCnt', String(s.requested || 0));
                setText('rmaKpiApprovedCnt', String(s.approved || 0));
                setText('rmaKpiCompletedCnt', String(s.completed || 0));
                var tbody = document.getElementById('rmaTableBody');
                if (tbody) {
                    tbody.innerHTML = list.length
                        ? list
                              .map(function (r) {
                                  var rmaCode = 'RMA-' + r.id;
                                  var st = String(r.status || 'requested').toLowerCase();
                                  return (
                                      '<tr id="row-' +
                                      esc(rmaCode) +
                                      '" data-rma="' +
                                      esc(rmaCode) +
                                      '" data-id="' +
                                      esc(r.id) +
                                      '" data-order="' +
                                      esc(r.order_number || '') +
                                      '" data-customer="' +
                                      esc(r.customer_name || 'Buyer') +
                                      '" data-phone="' +
                                      esc(r.customer_phone || '') +
                                      '" data-item="' +
                                      esc(r.reason || 'Return Request') +
                                      '" data-amount="' +
                                      esc(r.refund_amount || 0) +
                                      '" data-status="' +
                                      esc(st) +
                                      '">' +
                                      '<td><strong>' +
                                      esc(rmaCode) +
                                      '</strong></td>' +
                                      '<td>' +
                                      esc(r.order_number || '—') +
                                      '</td>' +
                                      '<td>' +
                                      esc(r.customer_name || 'Buyer') +
                                      '</td>' +
                                      '<td>' +
                                      esc(r.reason || 'Quality / Size Exchange') +
                                      (Array.isArray(r.evidence) && r.evidence.length > 0
                                          ? '<div style="margin-top:4px;"><span style="display:inline-flex;align-items:center;gap:4px;font-size:10.5px;font-weight:800;padding:2px 7px;border-radius:999px;background:#ECFDF5;color:#065F46;border:1px solid #86EFAC;">' +
                                            r.evidence.filter(function (x) { return x && x.slot !== 'unboxing_video'; }).length +
                                            ' Photos &bull; ' +
                                            r.evidence.filter(function (x) { return x && x.slot === 'unboxing_video'; }).length +
                                            ' Video</span></div>'
                                          : '') +
                                      '</td>' +
                                      '<td><strong>' +
                                      inr(r.refund_amount || 0) +
                                      '</strong></td>' +
                                      '<td>' +
                                      dtBadge(
                                          st.toUpperCase(),
                                          st === 'completed' || st === 'approved'
                                              ? 'success'
                                              : st === 'rejected'
                                                ? 'danger'
                                                : 'amber'
                                      ) +
                                      '</td>' +
                                      '<td style="text-align:right;white-space:nowrap;">' +
                                      (st === 'requested' || st === 'pending'
                                          ? '<button type="button" class="dt-btn dt-btn-emerald dt-btn-sm" data-rma-act="approved" data-rma-id="' + esc(r.id) + '" style="margin-right:4px;">Approve</button>' +
                                            '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-rma-act="rejected" data-rma-id="' + esc(r.id) + '" style="margin-right:4px;">Reject</button>'
                                          : st === 'approved' || st === 'received'
                                            ? '<button type="button" class="dt-btn dt-btn-emerald dt-btn-sm" data-rma-act="restocked" data-rma-id="' + esc(r.id) + '" style="margin-right:4px;">Restock</button>'
                                            : '') +
                                      '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" onclick="window.dtInspectRma(\'' +
                                      escJs(r.order_number || rmaCode) +
                                      '\')">Inspect</button></td>' +
                                      '</tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="7" style="text-align:center;padding:32px;color:#64748B;">No customer return / RMA requests recorded yet. Live returns submitted from orders or storefront will appear here.</td></tr>';
                    tbody.querySelectorAll('button[data-rma-act]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            var nxt = btn.getAttribute('data-rma-act');
                            var rid = Number(btn.getAttribute('data-rma-id') || 0);
                            if (!nxt || rid <= 0) return;
                            btn.disabled = true;
                            var fetcher = typeof window.dtAdminFetch === 'function' ? window.dtAdminFetch : fetch;
                            fetcher('/api/orders.php', {
                                method: 'POST',
                                credentials: 'same-origin',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    action: 'return_update',
                                    id: rid,
                                    status: nxt,
                                    disposition: nxt === 'restocked' ? 'restock' : nxt === 'rejected' ? 'rejected' : '',
                                }),
                            })
                                .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
                                .then(function (res) {
                                    if (res.ok && res.d && res.d.success) {
                                        if (typeof window.dtAdminToast === 'function') window.dtAdminToast(res.d.message || 'RMA updated', 'success');
                                        setTimeout(function () { window.location.reload(); }, 350);
                                    } else {
                                        btn.disabled = false;
                                        if (typeof window.dtAdminToast === 'function') window.dtAdminToast((res.d && res.d.message) || 'RMA update failed', 'error');
                                    }
                                })
                                .catch(function () {
                                    btn.disabled = false;
                                    if (typeof window.dtAdminToast === 'function') window.dtAdminToast('Network error updating RMA', 'error');
                                });
                        });
                    });
                    var rmaTblWrap = tbody.closest('.adm-table-responsive') || tbody.closest('table');
                    if (rmaTblWrap && rmaTblWrap.parentElement && !document.getElementById('dtRmaExportCsvBtn')) {
                        var rmaBar = document.createElement('div');
                        rmaBar.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;padding:10px 14px;border-bottom:1px solid #EAE5D9;background:#FAF8F4;';
                        var rmaExpBtn = document.createElement('button');
                        rmaExpBtn.type = 'button';
                        rmaExpBtn.id = 'dtRmaExportCsvBtn';
                        rmaExpBtn.className = 'dt-btn dt-btn-pale dt-btn-sm';
                        rmaExpBtn.textContent = 'Export CSV (' + list.length + ')';
                        rmaExpBtn.addEventListener('click', function () {
                            triggerCsvDownload(
                                'dt-returns-rma.csv',
                                ['RMA', 'Order Number', 'Customer', 'Phone', 'Reason', 'Refund Amount', 'Status'],
                                list.map(function (r) {
                                    return ['RMA-' + r.id, r.order_number || '', r.customer_name || '', r.customer_phone || '', r.reason || '', r.refund_amount || 0, r.status || 'requested'];
                                })
                            );
                        });
                        rmaBar.appendChild(rmaExpBtn);
                        rmaTblWrap.parentElement.insertBefore(rmaBar, rmaTblWrap);
                    }
                }
            });
        }

        if (path.indexOf('/admin/orders/refunds') === 0) {
            Promise.all([
                apiJson('/api/payments.php?action=transactions'),
                apiJson('/api/payments.php?action=refunds'),
            ]).then(function (pair) {
                var data = pair[0];
                var refData = pair[1];
                if (!data || !data.success) return;
                var txs = Array.isArray(data.transactions) ? data.transactions : [];
                var orders = Array.isArray(data.orders) ? data.orders : [];
                var ledgerRefs = refData && refData.success && Array.isArray(refData.refunds) ? refData.refunds : [];
                var orderByNo = {};
                orders.forEach(function (o) {
                    if (o && o.order_number) orderByNo[String(o.order_number).toUpperCase()] = o;
                });
                var rows = [];
                var seenRef = {};
                ledgerRefs.forEach(function (rf) {
                    var ordKey = String(rf.order_number || '').toUpperCase();
                    var ordObj = orderByNo[ordKey] || {};
                    var refCode = rf.refund_reference || 'REF-' + rf.id;
                    seenRef[ordKey] = true;
                    rows.push({
                        id: refCode,
                        tx_id: rf.id || 0,
                        order_number: rf.order_number || '—',
                        customer: ordObj.customer_name || 'Buyer',
                        phone: ordObj.customer_phone || '',
                        amount: Number(rf.amount || 0),
                        gateway: rf.gateway || ordObj.payment_method || 'upi',
                        status: String(rf.status || '').toLowerCase() === 'completed' ? 'settled' : String(rf.status || 'pending').toLowerCase(),
                        created_at: rf.created_at || '',
                    });
                });
                txs.forEach(function (t) {
                    var ordKey = String(t.order_number || '').toUpperCase();
                    if (String(t.status || '').toLowerCase() === 'refunded' && !seenRef[ordKey]) {
                        seenRef[ordKey] = true;
                        rows.push({
                            id: 'REF-' + t.id,
                            tx_id: t.id,
                            order_number: t.order_number || '—',
                            customer: t.customer_name || 'Buyer',
                            phone: t.customer_phone || '',
                            amount: Number(t.amount || 0),
                            gateway: t.gateway || 'upi',
                            status: 'settled',
                            created_at: t.created_at || '',
                        });
                    }
                });
                orders.forEach(function (o) {
                    var ps = String(o.payment_status || '').toLowerCase();
                    var fs = String(o.fulfillment_status || '').toLowerCase();
                    var ordKey = String(o.order_number || '').toUpperCase();
                    var needsRefund = fs === 'cancelled' && (ps === 'paid' || ps === 'partially_refunded');
                    if ((ps === 'refunded' || needsRefund) && !seenRef[ordKey]) {
                        rows.push({
                            id: 'ORD-' + o.id,
                            tx_id: 0,
                            order_number: o.order_number || '—',
                            customer: o.customer_name || 'Buyer',
                            phone: o.customer_phone || '',
                            amount: Number(o.total_amount || 0),
                            gateway: o.payment_method || 'upi',
                            status: ps === 'refunded' ? 'settled' : 'pending',
                            created_at: o.created_at || '',
                        });
                    }
                });
                var kpis = document.querySelectorAll('.dt-master-kpi-card .dt-kpi-main-number');
                var pend = rows.filter(function (r) {
                    return r.status === 'pending';
                });
                var sett = rows.filter(function (r) {
                    return r.status === 'settled';
                });
                var totAmt = rows.reduce(function (s, r) {
                    return s + r.amount;
                }, 0);
                if (kpis[0]) kpis[0].innerHTML = inr(totAmt);
                if (kpis[1]) kpis[1].textContent = String(pend.length);
                if (kpis[2]) kpis[2].textContent = String(sett.length);
                if (kpis[3]) kpis[3].textContent = String(rows.length);
                var subSmalls = document.querySelectorAll('.dt-refund-subnav-pill small');
                if (subSmalls[0]) subSmalls[0].textContent = String(rows.length);
                if (subSmalls[1]) subSmalls[1].textContent = String(pend.length);
                if (subSmalls[2]) subSmalls[2].textContent = String(sett.length);

                var tbody = document.getElementById('refundTableBody');
                if (tbody) {
                    tbody.innerHTML = rows.length
                        ? rows
                              .map(function (r) {
                                  return (
                                      '<tr id="row-' +
                                      esc(r.id) +
                                      '" data-ref="' +
                                      esc(r.id) +
                                      '" data-order="' +
                                      esc(r.order_number) +
                                      '" data-customer="' +
                                      esc(r.customer) +
                                      '" data-phone="' +
                                      esc(r.phone) +
                                      '" data-amount="' +
                                      esc(r.amount) +
                                      '" data-gateway="' +
                                      esc(r.gateway) +
                                      '" data-status="' +
                                      esc(r.status) +
                                      '">' +
                                      '<td><strong>' +
                                      esc(r.id) +
                                      '</strong></td>' +
                                      '<td>' +
                                      esc(r.order_number) +
                                      '</td>' +
                                      '<td>' +
                                      esc(r.customer) +
                                      '</td>' +
                                      '<td><strong>' +
                                      inr(r.amount) +
                                      '</strong></td>' +
                                      '<td>' +
                                      esc(String(r.gateway).toUpperCase()) +
                                      '</td>' +
                                      '<td>' +
                                      dtBadge(r.status.toUpperCase(), r.status === 'settled' ? 'success' : 'amber') +
                                      '</td>' +
                                      '<td>' +
                                      esc(r.created_at.slice(0, 10)) +
                                      '</td>' +
                                      '<td style="text-align:right;"><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" onclick="window.openRefundModal(\'' +
                                      escJs(r.order_number || r.id) +
                                      '\')">Process</button></td>' +
                                      '</tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="8" style="text-align:center;padding:32px;color:#64748B;">No refund requests or cancelled prepaid orders in D1.</td></tr>';
                    var refTblWrap = tbody.closest('.adm-table-responsive') || tbody.closest('table');
                    if (refTblWrap && refTblWrap.parentElement && !document.getElementById('dtRefundExportCsvBtn')) {
                        var refBar = document.createElement('div');
                        refBar.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;padding:10px 14px;border-bottom:1px solid #EAE5D9;background:#FAF8F4;';
                        var refExpBtn = document.createElement('button');
                        refExpBtn.type = 'button';
                        refExpBtn.id = 'dtRefundExportCsvBtn';
                        refExpBtn.className = 'dt-btn dt-btn-pale dt-btn-sm';
                        refExpBtn.textContent = 'Export CSV (' + rows.length + ')';
                        refExpBtn.addEventListener('click', function () {
                            triggerCsvDownload(
                                'dt-refunds.csv',
                                ['Ref ID', 'Order Number', 'Customer', 'Phone', 'Amount', 'Gateway', 'Status', 'Date'],
                                rows.map(function (r) {
                                    return [r.id || '', r.order_number || '', r.customer || '', r.phone || '', r.amount || 0, r.gateway || '', r.status || '', (r.created_at || '').slice(0, 10)];
                                })
                            );
                        });
                        refBar.appendChild(refExpBtn);
                        refTblWrap.parentElement.insertBefore(refBar, refTblWrap);
                    }
                }
            });
        }

        // --- C. REPORTS SUITE ---
        if (path.indexOf('/admin/reports') === 0) {
            var seg = path.replace(/\/$/, '').split('/').pop().replace('.php', '').replace('.html', '');
            var rType = seg === 'reports' || seg === 'index' || seg === '' ? 'sales' : seg;
            apiJson('/api/reports.php?action=data&type=' + encodeURIComponent(rType)).then(function (data) {
                if (!data || !data.success) return;
                var sum = data.summary || data.data || {};
                var setKpis = function (vals) {
                    var els = document.querySelectorAll(
                        '.dt-report-kpi-card .dt-report-kpi-val, .dt-gst-kpi-card .dt-gst-kpi-val'
                    );
                    vals.forEach(function (v, idx) {
                        if (els[idx] && v !== undefined) els[idx].innerHTML = v;
                    });
                };
                if (rType === 'gst') {
                    var hsn = Array.isArray(data.hsn_breakdown) ? data.hsn_breakdown : [];
                    var totTaxable = hsn.reduce(function (s, r) {
                        return s + Number(r.taxable_value || 0);
                    }, 0);
                    var totTax = hsn.reduce(function (s, r) {
                        return s + Number(r.gst_amount || 0);
                    }, 0);
                    var totGross = hsn.reduce(function (s, r) {
                        return s + Number(r.gross_value || Number(r.taxable_value || 0) + Number(r.gst_amount || 0));
                    }, 0);
                    setKpis([inr(totGross), inr(totTaxable), inr(totTax), String(hsn.length) + ' HSN Codes']);
                    var gBody = document.querySelector('table.adm-table tbody, table.dt-report-table tbody');
                    if (gBody) {
                        gBody.innerHTML = hsn.length
                            ? hsn
                                  .map(function (r) {
                                      var halfTax = Number(r.gst_amount || 0) / 2;
                                      var gross = Number(
                                          r.gross_value || Number(r.taxable_value || 0) + Number(r.gst_amount || 0)
                                      );
                                      return (
                                          '<tr><td><code>' +
                                          esc(r.hsn || r.hsn_code || '5007') +
                                          '</code></td><td>' +
                                          esc(r.category || r.category_name || 'Silk Sarees') +
                                          '</td><td>' +
                                          esc(r.items || r.line_count || 0) +
                                          '</td><td>' +
                                          inr(r.taxable_value || 0) +
                                          '</td><td>' +
                                          esc(r.gst_rate || '5%') +
                                          '</td><td>' +
                                          inr(halfTax) +
                                          '</td><td>' +
                                          inr(halfTax) +
                                          '</td><td><strong>' +
                                          inr(gross) +
                                          '</strong></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748B;">No GST invoices generated yet.</td></tr>';
                    }
                } else {
                    var rows = Array.isArray(data.items || data.rows || (data.data && data.data.items))
                        ? data.items || data.rows || data.data.items
                        : [];
                    setKpis([
                        inr(sum.gross_sales || sum.revenue || 0),
                        String(sum.total_orders || 0),
                        inr(sum.avg_order_value || 0),
                        inr(sum.total_tax || 0),
                    ]);
                    var rBody = document.querySelector('table.dt-report-table tbody, table.adm-table tbody');
                    if (rBody && rows.length) {
                        var thCount =
                            (rBody.closest('table') && rBody.closest('table').querySelectorAll('thead th').length) || 5;
                        rBody.innerHTML = rows
                            .slice(0, 50)
                            .map(function (r) {
                                var cols = Object.keys(r);
                                var cells = cols.slice(0, thCount).map(function (k) {
                                    var val = r[k];
                                    if (
                                        /amount|total|price|sales|value|revenue|discount|tax/i.test(k) &&
                                        typeof val === 'number'
                                    )
                                        return '<td><strong>' + inr(val) + '</strong></td>';
                                    return '<td>' + esc(val == null ? '—' : val) + '</td>';
                                });
                                while (cells.length < thCount) cells.push('<td>—</td>');
                                return '<tr>' + cells.join('') + '</tr>';
                            })
                            .join('');
                    } else if (rBody && !rows.length && rType !== 'export') {
                        var colsCnt =
                            (rBody.closest('table') && rBody.closest('table').querySelectorAll('thead th').length) || 5;
                        rBody.innerHTML =
                            '<tr><td colspan="' +
                            colsCnt +
                            '" style="text-align:center;padding:24px;color:#64748B;">No live ' +
                            esc(rType) +
                            ' report records yet.</td></tr>';
                    }
                }
            });
            document.querySelectorAll('[data-export-type]').forEach(function (btn) {
                btn.addEventListener('click', function (e) {
                    e.preventDefault();
                    var t = btn.getAttribute('data-export-type') || 'sales';
                    window.location.href =
                        '/api/reports.php?action=export&type=' + encodeURIComponent(t) + '&format=csv';
                });
            });
        }

        // --- D. PRICING MATRIX & HISTORY ---
        if (path.indexOf('/admin/pricing') === 0) {
            var isHistory = path.indexOf('/history') !== -1;
            apiJson('/api/pricing.php?action=' + (isHistory ? 'history' : 'matrix')).then(function (data) {
                if (!data || !data.success) return;
                if (isHistory) {
                    var hItems = Array.isArray(data.items || data.history) ? data.items || data.history : [];
                    var statsEl = document.querySelectorAll('.ph-stat-num');
                    if (statsEl[0]) statsEl[0].textContent = String(hItems.length);
                    if (statsEl[2])
                        statsEl[2].textContent = String(
                            new Set(
                                hItems.map(function (x) {
                                    return x.product_id;
                                })
                            ).size
                        );
                    var hBody = document.querySelector('.dt-component-table tbody, .adm-table tbody');
                    if (hBody) {
                        hBody.innerHTML = hItems.length
                            ? hItems
                                  .map(function (r) {
                                      var diff = Number(r.new_price || 0) - Number(r.old_price || 0);
                                      return (
                                          '<tr><td>' +
                                          esc((r.created_at || '').slice(0, 16)) +
                                          '</td><td><strong>' +
                                          esc(r.product_name || r.product_title || 'Product #' + r.product_id) +
                                          '</strong></td><td>' +
                                          esc(r.product_type || 'full_set') +
                                          '</td><td>' +
                                          esc(r.role_tier || 'wholesale') +
                                          '</td><td>' +
                                          esc(r.field_name || 'price') +
                                          '</td><td>' +
                                          inr(r.old_price || 0) +
                                          '</td><td><strong>' +
                                          inr(r.new_price || 0) +
                                          '</strong></td><td>' +
                                          dtBadge(
                                              (diff >= 0 ? '+' : '') + fmtNum(diff),
                                              diff >= 0 ? 'amber' : 'success'
                                          ) +
                                          '</td><td>' +
                                          esc(r.changed_by || r.admin_name || 'Admin') +
                                          '</td><td>' +
                                          esc(r.change_reason || r.reason || 'Rate update') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="10" style="text-align:center;padding:36px;color:#64748B;">No price modification history recorded in D1 yet.</td></tr>';
                    }
                    return;
                }
                if (path.indexOf('/discounts') !== -1) {
                    var cps = Array.isArray(data.coupons) ? data.coupons : [];
                    var dBody = document.querySelector('.adm-table tbody');
                    if (dBody) {
                        dBody.innerHTML = cps.length
                            ? cps
                                  .map(function (c) {
                                      var discTxt =
                                          String(c.discount_type || '').toLowerCase() === 'flat'
                                              ? inr(c.discount_value || 0) + ' off'
                                              : Number(c.discount_value || 0) + '% off';
                                      return (
                                          '<tr><td><code style="background:#FAF5E8;padding:3px 8px;border-radius:6px;color:#8A681F;font-weight:800;">' +
                                          esc(c.code) +
                                          '</code></td><td>' +
                                          discTxt +
                                          '</td><td>' +
                                          inr(c.min_order_value || 0) +
                                          '</td><td>' +
                                          (Number(c.max_discount || 0) > 0 ? inr(c.max_discount) : '—') +
                                          '</td><td>' +
                                          dtBadge(
                                              String(c.status || 'active').toUpperCase(),
                                              c.status === 'active' ? 'success' : 'gray'
                                          ) +
                                          '</td><td style="text-align:right;"><a href="/admin/marketing/coupons.php" class="dt-btn dt-btn-pale dt-btn-sm" style="text-decoration:none;">Manage</a></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="text-align:center;padding:24px;color:#64748B;">No coupons configured.</td></tr>';
                    }
                    return;
                }
                var bands = Array.isArray(data.bands) ? data.bands : [];
                var pKpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                var totSkus = bands.reduce(function (s, b) {
                    return s + Number(b.sku_count || 0);
                }, 0);
                var avgRet = bands.length
                    ? bands.reduce(function (s, b) {
                          return s + Number(b.avg_retail || 0);
                      }, 0) / bands.length
                    : 0;
                var avgWs = bands.length
                    ? bands.reduce(function (s, b) {
                          return s + Number(b.avg_wholesale || 0);
                      }, 0) / bands.length
                    : 0;
                var avgRes = bands.length
                    ? bands.reduce(function (s, b) {
                          return s + Number(b.avg_reseller || 0);
                      }, 0) / bands.length
                    : 0;
                if (pKpis[0]) pKpis[0].textContent = String(totSkus);
                if (pKpis[1]) pKpis[1].innerHTML = inr(avgRet);
                if (pKpis[2]) pKpis[2].innerHTML = inr(avgWs);
                if (pKpis[3]) pKpis[3].innerHTML = inr(avgRes);

                var mBody = document.querySelector('.adm-table tbody');
                if (mBody && bands.length) {
                    if (path.indexOf('/retail') !== -1) {
                        mBody.innerHTML = bands
                            .map(function (b) {
                                var disc =
                                    b.avg_mrp > 0
                                        ? Math.max(0, Math.round(((b.avg_mrp - b.avg_retail) / b.avg_mrp) * 100))
                                        : 0;
                                return (
                                    '<tr><td><strong>' +
                                    esc(b.category) +
                                    '</strong></td><td>' +
                                    esc(b.sku_count) +
                                    '</td><td>' +
                                    inr(b.avg_mrp || b.avg_retail) +
                                    '</td><td>' +
                                    inr(b.avg_retail) +
                                    '</td><td>' +
                                    dtBadge(disc + '% off', 'success') +
                                    '</td><td style="text-align:right;"><a href="/admin/products/" class="dt-btn dt-btn-pale dt-btn-sm">Open Products</a></td></tr>'
                                );
                            })
                            .join('');
                    } else if (path.indexOf('/wholesale') !== -1) {
                        mBody.innerHTML = bands
                            .map(function (b) {
                                return (
                                    '<tr><td><strong>' +
                                    esc(b.category) +
                                    '</strong></td><td>' +
                                    esc(b.sku_count) +
                                    '</td><td><strong style="color:#8A681F;">' +
                                    inr(b.avg_wholesale) +
                                    ' / pc</strong></td><td><strong style="color:#15803D;">' +
                                    inr(b.avg_full_set || b.avg_wholesale) +
                                    ' / pc</strong></td><td style="text-align:right;"><a href="/admin/products/" class="dt-btn dt-btn-pale dt-btn-sm">Open Products</a></td></tr>'
                                );
                            })
                            .join('');
                    } else if (path.indexOf('/reseller') !== -1) {
                        mBody.innerHTML = bands
                            .map(function (b) {
                                var marg =
                                    b.avg_retail > 0
                                        ? Math.round(((b.avg_retail - b.avg_reseller) / b.avg_retail) * 100)
                                        : 0;
                                return (
                                    '<tr><td><strong>' +
                                    esc(b.category) +
                                    '</strong></td><td>' +
                                    esc(b.sku_count) +
                                    '</td><td>' +
                                    inr(b.avg_retail) +
                                    '</td><td>' +
                                    inr(b.avg_reseller) +
                                    '</td><td>' +
                                    dtBadge(marg + '%', 'success') +
                                    '</td><td style="text-align:right;"><a href="/admin/products/" class="dt-btn dt-btn-pale dt-btn-sm">Open Products</a></td></tr>'
                                );
                            })
                            .join('');
                    } else {
                        mBody.innerHTML = bands
                            .map(function (b) {
                                return (
                                    '<tr><td><strong>' +
                                    esc(b.category) +
                                    '</strong></td><td>' +
                                    esc(b.sku_count) +
                                    '</td><td>' +
                                    inr(b.avg_retail) +
                                    '</td><td>' +
                                    inr(b.avg_reseller) +
                                    '</td><td><strong style="color:#8A681F;">' +
                                    inr(b.avg_wholesale) +
                                    '</strong></td><td style="text-align:right;"><a href="/admin/products/" class="dt-btn dt-btn-pale dt-btn-sm">Edit</a></td></tr>'
                                );
                            })
                            .join('');
                    }
                }
            });
        }

        // --- E. SHIPPING LOGISTICS ---
        if (path.indexOf('/admin/shipping') === 0) {
            if (path.indexOf('/zones') !== -1) {
                apiJson('/api/shipping.php?action=zones').then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.zones)) return;
                    var zKpi = document.querySelector('.adm-kpi-card .adm-kpi-val');
                    if (zKpi) zKpi.textContent = data.zones.length + ' Active Zones';
                    var zBody = document.querySelector('.adm-table tbody');
                    if (zBody) {
                        zBody.innerHTML = data.zones
                            .map(function (z) {
                                return (
                                    '<tr><td><strong>' +
                                    esc(z.name || z.zone_name || 'Zone') +
                                    '</strong><div style="font-size:11px;color:#64748B;"><code>' +
                                    esc(z.zone_code || z.id || '') +
                                    '</code></div></td><td>' +
                                    esc(z.states || z.state_names || 'All India') +
                                    '</td><td>' +
                                    esc(z.city_names || '—') +
                                    '</td><td><code>' +
                                    esc(z.pincode_prefixes || 'ALL') +
                                    '</code></td><td>' +
                                    inr(z.base_rate || 0) +
                                    '</td><td>' +
                                    inr(z.free_above != null ? z.free_above : z.free_threshold || 0) +
                                    '</td><td>' +
                                    dtBadge(z.est_days || z.sla || '2–4 Days', 'gold') +
                                    '</td><td style="text-align:right;white-space:nowrap;"><a href="/admin/shipping/rates.php" class="dt-btn dt-btn-pale dt-btn-sm" style="margin-right:4px;">Edit Rates</a><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-del-zone="' +
                                    esc(z.id) +
                                    '" style="color:#DC2626;">Delete</button></td></tr>'
                                );
                            })
                            .join('');
                        zBody.querySelectorAll('[data-del-zone]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                var zid = Number(btn.getAttribute('data-del-zone') || 0);
                                if (!zid || !confirm('Delete this shipping zone permanently?')) return;
                                fetch('/api/shipping.php', {
                                    method: 'POST',
                                    credentials: 'same-origin',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ action: 'delete_zone', id: zid }),
                                })
                                    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
                                    .then(function (res) {
                                        if (res.ok && res.j && res.j.success) {
                                            window.location.reload();
                                        } else if (typeof window.showToast === 'function') {
                                            window.showToast((res.j && res.j.message) || 'Could not delete zone.', 'error');
                                        }
                                    })
                                    .catch(function () {
                                        if (typeof window.showToast === 'function') window.showToast('Network error deleting zone.', 'error');
                                    });
                            });
                        });
                    }
                });
            } else if (path.indexOf('/rates') !== -1) {
                apiJson('/api/shipping.php?action=rates').then(function (data) {
                    if (!data || !data.success || !Array.isArray(data.rates)) return;
                    data.rates.forEach(function (r) {
                        var tr = document.querySelector('tr[data-zone="' + (r.zone_code || r.name || '') + '"]');
                        if (!tr) return;
                        var b = tr.querySelector('.rate-base'),
                            u = tr.querySelector('.rate-per-unit'),
                            f = tr.querySelector('.rate-free-threshold'),
                            s = tr.querySelector('.rate-sla');
                        if (b) b.value = r.base_rate;
                        if (u) u.value = r.per_unit_rate != null ? r.per_unit_rate : 0;
                        if (f) f.value = r.free_above != null ? r.free_above : r.free_threshold || 0;
                        if (s) s.value = r.est_days || r.sla || '2–4 Days';
                    });
                });
            } else if (path.indexOf('/exceptions') !== -1) {
                apiJson('/api/shipping.php?action=exceptions').then(function (data) {
                    if (!data || !data.success) return;
                    var ex = Array.isArray(data.exceptions) ? data.exceptions : [];
                    var eBody = document.querySelector('.adm-table tbody');
                    if (eBody) {
                        eBody.innerHTML = ex.length
                            ? ex
                                  .map(function (x) {
                                      return (
                                          '<tr><td><strong>' +
                                          esc(x.order_number || '—') +
                                          '</strong></td><td><code>' +
                                          esc(x.tracking_number || x.awb_number || '—') +
                                          '</code></td><td>' +
                                          esc(x.courier_name || x.carrier || 'Delhivery') +
                                          '</td><td>' +
                                          esc(x.customer_name || 'Buyer') +
                                          '</td><td>' +
                                          dtBadge(String(x.status || 'exception').toUpperCase(), 'danger') +
                                          '</td><td style="text-align:right;"><button type="button" class="dt-btn dt-btn-gold dt-btn-sm" data-resolve-ex="' +
                                          esc(x.order_number || '') +
                                          '" data-resolve-ex-id="' +
                                          esc(x.id || 0) +
                                          '">Resolve</button></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="text-align:center;padding:32px;color:#15803D;font-weight:700;">Zero delivery exceptions or NDR holdbacks! All consignments moving smoothly.</td></tr>';
                        eBody.querySelectorAll('[data-resolve-ex]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                fetch('/api/shipping.php', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        action: 'resolve_exception',
                                        exception_id: Number(btn.getAttribute('data-resolve-ex-id') || 0),
                                        order_number: btn.getAttribute('data-resolve-ex'),
                                    }),
                                })
                                    .then(function (r) {
                                        return r.json().then(function (j) {
                                            return { ok: r.ok, j: j };
                                        });
                                    })
                                    .then(function (res) {
                                        if (res.ok && res.j && res.j.success) {
                                            window.location.reload();
                                        } else if (typeof window.showToast === 'function') {
                                            window.showToast((res.j && res.j.message) || 'Could not resolve exception.', 'error');
                                        }
                                    })
                                    .catch(function () {
                                        if (typeof window.showToast === 'function') {
                                            window.showToast('Network error resolving exception.', 'error');
                                        }
                                    });
                            });
                        });
                    }
                });
            } else if (path.indexOf('/audit') !== -1) {
                apiJson('/api/shipping.php?action=audit_logs').then(function (data) {
                    if (!data || !data.success) return;
                    var logs = Array.isArray(data.audit_logs) ? data.audit_logs : [];
                    var bEl = document.querySelector('.adm-card-head .adm-badge');
                    if (bEl) bEl.textContent = logs.length + ' Events Logged';
                    var aBody = document.querySelector('.adm-table tbody');
                    if (aBody) {
                        aBody.innerHTML = logs.length
                            ? logs
                                  .map(function (l) {
                                      return (
                                          '<tr><td style="font-size:11.5px;color:#64748B;">' +
                                          esc(l.created_at || '') +
                                          '</td><td>' +
                                          dtBadge(l.event_type || 'GENERAL', 'gold') +
                                          '</td><td>' +
                                          esc(l.carrier || '—') +
                                          (l.awb_number ? '<br><code>' + esc(l.awb_number) + '</code>' : '') +
                                          '</td><td><strong>' +
                                          esc(l.admin_user || 'Admin') +
                                          '</strong><div style="font-size:10.5px;color:#64748B;">' +
                                          esc(l.ip_address || '') +
                                          '</div></td><td>' +
                                          esc(l.details || '') +
                                          '</td><td style="text-align:right;">' +
                                          dtBadge('HTTP ' + (l.status_code || 200), 'success') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="text-align:center;padding:32px;color:#64748B;">No shipping audit logs recorded in D1 yet.</td></tr>';
                    }
                });
            } else {
                apiJson('/api/shipping.php').then(function (data) {
                    if (!data || !data.success) return;
                    var orders = Array.isArray(data.orders) ? data.orders : [];
                    var kpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    var inTrans = orders.filter(function (o) {
                        return (
                            ['shipped', 'dispatched', 'in_transit'].indexOf(
                                String(o.fulfillment_status || '').toLowerCase()
                            ) !== -1
                        );
                    }).length;
                    var deliv = orders.filter(function (o) {
                        return String(o.fulfillment_status || '').toLowerCase() === 'delivered';
                    }).length;
                    var pendDisp = orders.filter(function (o) {
                        return (
                            ['new', 'pending', 'processing', 'packed'].indexOf(
                                String(o.fulfillment_status || '').toLowerCase()
                            ) !== -1
                        );
                    }).length;
                    if (kpis[0]) kpis[0].textContent = String(orders.length);
                    if (kpis[1]) kpis[1].textContent = String(inTrans);
                    if (kpis[2]) kpis[2].textContent = String(deliv);
                    if (kpis[3]) kpis[3].textContent = String(pendDisp);

                    if (path.indexOf('/tracking') !== -1) {
                        var tBody = document.querySelector('#dispatchesTable tbody');
                        if (tBody) {
                            tBody.innerHTML = orders.length
                                ? orders
                                      .map(function (o) {
                                          var awb = o.tracking_number || o.order_number;
                                          var st = String(o.fulfillment_status || 'processing').toLowerCase();
                                          return (
                                              '<tr id="row-order-' +
                                              esc(o.id) +
                                              '" data-awb="' +
                                              esc(awb) +
                                              '" data-order-id="' +
                                              esc(o.id) +
                                              '"><td><a href="/admin/orders/view.php?id=' +
                                              esc(o.id) +
                                              '" style="color:#8A681F;font-weight:800;text-decoration:none;">#' +
                                              esc(o.order_number) +
                                              '</a></td><td><strong>' +
                                              esc(o.customer_name || 'Buyer') +
                                              '</strong></td><td><code>' +
                                              esc(awb) +
                                              '</code><div style="font-size:11px;color:#64748B;">' +
                                              esc(o.courier_name || 'Delhivery Express') +
                                              '</div></td><td>' +
                                              esc(
                                                  o.shipping_address
                                                      ? o.shipping_address.split(',').slice(-2).join(', ')
                                                      : 'India'
                                              ) +
                                              '</td><td><strong>' +
                                              inr(o.total_amount || 0) +
                                              '</strong></td><td>' +
                                              dtBadge(
                                                  st.replace('_', ' ').toUpperCase(),
                                                  st === 'delivered' ? 'success' : 'amber'
                                              ) +
                                              '</td><td style="text-align:right;"><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" onclick="window.quickTrack && window.quickTrack(\'' +
                                              escJs(awb) +
                                              "'," +
                                              Number(o.id) +
                                              ')">Track</button></td></tr>'
                                          );
                                      })
                                      .join('')
                                : '<tr><td colspan="7" style="text-align:center;padding:28px;color:#64748B;">No active consignments found in D1.</td></tr>';
                        }
                    } else {
                        var sBody = document.querySelector('#shipmentsTable tbody, .adm-table tbody');
                        if (sBody) {
                            sBody.innerHTML = orders.length
                                ? orders
                                      .map(function (o) {
                                          var st = String(o.fulfillment_status || 'pending').toLowerCase();
                                          return (
                                              '<tr><td><strong>#' +
                                              esc(o.order_number) +
                                              '</strong></td><td>' +
                                              esc(o.customer_name || 'Buyer') +
                                              '</td><td>' +
                                              esc(o.courier_name || 'Delhivery Express') +
                                              '</td><td><code>' +
                                              esc(o.tracking_number || 'Pending AWB') +
                                              '</code>' +
                                              (o.tracking_number
                                                  ? ' <button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-copy-awb="' +
                                                    esc(o.tracking_number) +
                                                    '" style="padding:1px 6px;font-size:10px;margin-left:4px;">Copy</button>'
                                                  : '') +
                                              '</td><td>' +
                                              inr(o.total_amount || 0) +
                                              '</td><td>' +
                                              dtBadge(st.toUpperCase(), st === 'delivered' ? 'success' : 'amber') +
                                              '</td><td style="text-align:right;"><a href="/admin/shipping/labels.php?order_id=' +
                                              esc(o.id) +
                                              '" class="dt-btn dt-btn-pale dt-btn-sm">Label</a></td></tr>'
                                          );
                                      })
                                      .join('')
                                : '<tr><td colspan="7" style="text-align:center;padding:28px;color:#64748B;">No dispatch orders recorded yet.</td></tr>';
                            sBody.querySelectorAll('[data-copy-awb]').forEach(function (btn) {
                                btn.addEventListener('click', function () {
                                    var awb = btn.getAttribute('data-copy-awb') || '';
                                    if (!awb) return;
                                    if (navigator.clipboard && navigator.clipboard.writeText) {
                                        navigator.clipboard.writeText(awb).then(function () {
                                            if (typeof window.showToast === 'function') window.showToast('AWB copied: ' + awb, 'success');
                                        }).catch(function () {});
                                    } else if (typeof window.showToast === 'function') {
                                        window.showToast(awb, 'info');
                                    }
                                });
                            });
                            var shTblWrap = sBody.closest('.adm-table-responsive') || sBody.closest('table');
                            if (shTblWrap && shTblWrap.parentElement && orders.length > 0 && !document.getElementById('dtShipExportCsvBtn')) {
                                var shBar = document.createElement('div');
                                shBar.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;padding:10px 14px;border-bottom:1px solid #EAE5D9;background:#FAF8F4;';
                                var shCsvBtn = document.createElement('button');
                                shCsvBtn.type = 'button';
                                shCsvBtn.id = 'dtShipExportCsvBtn';
                                shCsvBtn.className = 'dt-btn dt-btn-pale dt-btn-sm';
                                shCsvBtn.textContent = 'Export CSV (' + orders.length + ')';
                                shCsvBtn.addEventListener('click', function () {
                                    triggerCsvDownload(
                                        'dt-shipments.csv',
                                        ['Order Number', 'Customer', 'Phone', 'Address', 'City', 'State', 'Pincode', 'Courier', 'AWB', 'Amount', 'Status'],
                                        orders.map(function (o) {
                                            return [o.order_number || '', o.customer_name || '', o.customer_phone || '', o.shipping_address || '', o.city || '', o.state || '', o.pincode || '', o.courier_name || '', o.tracking_number || '', o.total_amount || 0, o.fulfillment_status || ''];
                                        })
                                    );
                                });
                                shBar.appendChild(shCsvBtn);
                                shTblWrap.parentElement.insertBefore(shBar, shTblWrap);
                            }
                        }
                    }
                });
            }
        }

        // --- F. CUSTOMERS: SEGMENTS, TAGS, ANALYTICS ---
        if (
            path.indexOf('/admin/customers/segments') === 0 ||
            path.indexOf('/admin/customers/tags') === 0 ||
            path.indexOf('/admin/customers/analytics') === 0
        ) {
            Promise.all([apiJson('/api/customers.php'), apiJson('/api/orders.php')]).then(function (res) {
                var cData = res[0],
                    oData = res[1];
                var custs = cData && Array.isArray(cData.customers) ? cData.customers : [];
                var ords = oData && Array.isArray(oData.orders) ? oData.orders : [];
                if (path.indexOf('/segments') !== -1) {
                    var cntEl = document.getElementById('dtSegMatchedCount');
                    if (cntEl) cntEl.textContent = String(custs.length);
                    var segBody = document.getElementById('dtSegPreviewBody');
                    if (segBody && !custs.length) {
                        segBody.innerHTML =
                            '<tr><td colspan="6" style="text-align:center;padding:28px;color:#64748B;">No customer profiles yet in D1. Add a customer to build live cohorts.</td></tr>';
                    }
                } else if (path.indexOf('/tags') !== -1) {
                    var tBody = document.querySelector('#dtTagsMasterTable tbody, .adm-table tbody');
                    if (tBody && !custs.length) {
                        tBody.innerHTML =
                            '<tr><td colspan="5" style="text-align:center;padding:28px;color:#64748B;">0 customer records in D1 — label &amp; tier distributions will populate automatically as customers register.</td></tr>';
                    }
                } else if (path.indexOf('/analytics') !== -1) {
                    var caBody = document.querySelector('.dt-cohort-table tbody, .adm-table tbody');
                    if (caBody) {
                        var byPhone = {};
                        ords.forEach(function (o) {
                            var key = o.customer_phone || o.customer_name || 'order_' + o.id;
                            if (!byPhone[key])
                                byPhone[key] = {
                                    name: o.customer_name || 'Guest',
                                    phone: o.customer_phone || '—',
                                    orders: 0,
                                    spend: 0,
                                };
                            byPhone[key].orders++;
                            byPhone[key].spend += Number(o.total_amount || 0);
                        });
                        var ranked = Object.values(byPhone).sort(function (a, b) {
                            return b.spend - a.spend;
                        });
                        caBody.innerHTML = ranked.length
                            ? ranked
                                  .map(function (c) {
                                      return (
                                          '<tr><td><strong>' +
                                          esc(c.name) +
                                          '</strong></td><td>' +
                                          esc(c.phone) +
                                          '</td><td>' +
                                          esc(c.orders) +
                                          '</td><td><strong>' +
                                          inr(c.spend) +
                                          '</strong></td><td>' +
                                          dtBadge(c.orders > 1 ? 'Repeat Buyer' : 'First Order', 'gold') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="5" style="text-align:center;padding:24px;color:#64748B;">No customer cohorts available yet.</td></tr>';
                    }
                }
            });
        }

        // --- G. MARKETING EXTRAS (USAGE, AUDIT, CAMPAIGNS, BANNERS, SLIDERS, ANNOUNCEMENTS, COLLECTIONS, INDEX) ---
        if (path.indexOf('/admin/marketing') === 0) {
            if (path.indexOf('/usage') !== -1) {
                apiJson('/api/coupons.php?action=usage').then(function (data) {
                    if (!data || !data.success) return;
                    var rows = Array.isArray(data.usage) ? data.usage : [];
                    var bEl = document.querySelector('.adm-page-title .adm-badge');
                    if (bEl) bEl.textContent = rows.length + ' Redemptions Logged';
                    var uBody = document.querySelector('.adm-table tbody');
                    if (uBody) {
                        uBody.innerHTML = rows.length
                            ? rows
                                  .map(function (r) {
                                      return (
                                          '<tr><td><strong><code>' +
                                          esc(r.coupon_code) +
                                          '</code></strong></td><td>' +
                                          esc(r.order_number || '—') +
                                          '</td><td>' +
                                          esc(r.customer_name || 'Buyer') +
                                          '</td><td>' +
                                          esc(r.customer_phone || '—') +
                                          '</td><td>' +
                                          inr(r.order_subtotal || 0) +
                                          '</td><td><strong style="color:#15803D;">-' +
                                          inr(r.discount_amount || 0) +
                                          '</strong></td><td>' +
                                          esc((r.created_at || '').slice(0, 16)) +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="7" style="text-align:center;padding:28px;color:#64748B;">No coupon redemptions recorded in D1 yet.</td></tr>';
                    }
                });
            } else if (path.indexOf('/audit') !== -1) {
                apiJson('/api/coupons.php?action=audit').then(function (data) {
                    if (!data || !data.success) return;
                    var logs = Array.isArray(data.audit) ? data.audit : [];
                    var aBody = document.querySelector('.adm-table tbody');
                    if (aBody) {
                        aBody.innerHTML = logs.length
                            ? logs
                                  .map(function (l) {
                                      return (
                                          '<tr><td>' +
                                          esc((l.created_at || '').slice(0, 16)) +
                                          '</td><td>' +
                                          dtBadge(l.action || 'COUPON_EVENT', 'gold') +
                                          '</td><td><code>' +
                                          esc(l.coupon_code || l.entity_id || '—') +
                                          '</code></td><td>' +
                                          esc(l.actor || l.admin_name || 'Admin') +
                                          '</td><td>' +
                                          esc(l.details || '') +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="5" style="text-align:center;padding:28px;color:#64748B;">No coupon audit events logged in D1 yet.</td></tr>';
                    }
                });
            } else if (path.indexOf('/campaigns') !== -1) {
                Promise.all([
                    apiJson('/api/whatsapp.php'),
                    apiJson('/api/customers.php'),
                    apiJson('/api/orders.php'),
                ]).then(function (res) {
                    var wa = res[0],
                        cu = res[1],
                        or = res[2];
                    var camps = wa && Array.isArray(wa.campaigns) ? wa.campaigns : [];
                    var custs = cu && Array.isArray(cu.customers) ? cu.customers : [];
                    var ords = or && Array.isArray(or.orders) ? or.orders : [];
                    var totRev = ords.reduce(function (s, o) {
                        return s + Number(o.total_amount || 0);
                    }, 0);
                    var setTxt = function (id, txt) {
                        var el = document.getElementById(id);
                        if (el) el.textContent = txt;
                    };
                    setTxt('campTotalBadge', camps.length + ' Campaigns');
                    setTxt('campReachKpi', custs.length + ' Contacts');
                    setTxt('campCountKpi', String(camps.length));
                    var revEl = document.getElementById('campRevKpi');
                    if (revEl) revEl.innerHTML = inr(totRev);
                    setTxt(
                        'campActiveKpi',
                        String(
                            camps.filter(function (c) {
                                return String(c.status || '').toLowerCase() !== 'draft';
                            }).length
                        )
                    );
                    var cBody = document.getElementById('campaignTableBody');
                    if (cBody) {
                        cBody.innerHTML = camps.length
                            ? camps
                                  .map(function (c) {
                                      var cSt = String(c.status || 'sent').toLowerCase();
                                      var cBadge = cSt === 'failed' ? 'danger' : cSt === 'partial' || cSt === 'queued' || cSt === 'pending' ? 'amber' : 'success';
                                      return (
                                          '<tr><td><strong>' +
                                          esc(c.title || c.campaign_name || 'Broadcast') +
                                          '</strong></td><td>' +
                                          esc(c.segment || c.target_segment || 'all') +
                                          '</td><td>' +
                                          esc(c.recipients_count != null ? c.recipients_count : c.sent_count || 0) +
                                          '</td><td>' +
                                          dtBadge(cSt.toUpperCase(), cBadge) +
                                          '</td><td>' +
                                          esc((c.created_at || '').slice(0, 16)) +
                                          '</td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="5" style="text-align:center;padding:28px;color:#64748B;">No WhatsApp broadcast campaigns sent yet.</td></tr>';
                    }
                });
            } else if (
                path === '/admin/marketing/' ||
                path === '/admin/marketing/index.php' ||
                path === '/admin/marketing'
            ) {
                apiJson('/api/coupons.php').then(function (data) {
                    if (!data || !data.success) return;
                    var cps = Array.isArray(data.coupons) ? data.coupons : [];
                    var kpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                    var red = cps.reduce(function (s, c) {
                        return s + Number(c.used_count != null ? c.used_count : c.times_used || 0);
                    }, 0);
                    var activeCps = cps.filter(function (c) {
                        return String(c.status || 'active').toLowerCase() === 'active';
                    });
                    if (kpis[0]) kpis[0].textContent = activeCps.length + ' Active';
                    if (kpis[1]) kpis[1].textContent = red + ' Uses';
                    var mBody = document.querySelector('.adm-table tbody');
                    if (mBody) {
                        mBody.innerHTML = cps.length
                            ? cps
                                  .map(function (cp) {
                                      var dVal =
                                          String(cp.discount_type || '') === 'percentage'
                                              ? Number(cp.discount_value || 0) + '% Off'
                                              : inr(cp.discount_value || 0) + ' Flat';
                                      var usedN = cp.used_count != null ? cp.used_count : cp.times_used || 0;
                                      return (
                                          '<tr id="coupon-row-' +
                                          esc(cp.id) +
                                          '"><td><strong style="color:#8A681F;">' +
                                          esc(cp.code) +
                                          '</strong></td><td><strong>' +
                                          dVal +
                                          '</strong></td><td>' +
                                          inr(cp.min_order_value || 0) +
                                          '</td><td><strong>' +
                                          esc(usedN) +
                                          ' used</strong></td><td>' +
                                          dtBadge(
                                              String(cp.status || 'active').toUpperCase(),
                                              cp.status === 'active' ? 'success' : 'gray'
                                          ) +
                                          '</td><td><div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" onclick="navigator.clipboard.writeText(\'' +
                                          escJs(cp.code) +
                                          '\');">Copy</button><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-toggle-cp="' +
                                          esc(cp.id) +
                                          '" data-next-st="' +
                                          (String(cp.status || 'active').toLowerCase() === 'active' ? 'inactive' : 'active') +
                                          '">' +
                                          (String(cp.status || 'active').toLowerCase() === 'active' ? 'Pause' : 'Activate') +
                                          '</button><button type="button" class="dt-btn dt-btn-gold dt-btn-sm" data-edit-cp="' +
                                          esc(cp.id) +
                                          '">Edit</button><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-del-cp="' +
                                          esc(cp.id) +
                                          '" style="color:#DC2626;">Delete</button></div></td></tr>'
                                      );
                                  })
                                  .join('')
                            : '<tr><td colspan="6" style="text-align:center;padding:28px;color:#64748B;">No promo coupons in D1 yet.</td></tr>';
                        mBody.querySelectorAll('[data-toggle-cp]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                var cid = Number(btn.getAttribute('data-toggle-cp') || 0);
                                var nxt = btn.getAttribute('data-next-st') || 'inactive';
                                fetch('/api/coupons.php', {
                                    method: 'POST',
                                    credentials: 'same-origin',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ action: 'toggle', id: cid, status: nxt }),
                                })
                                    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
                                    .then(function (res) {
                                        if (res.ok && res.j && res.j.success) window.location.reload();
                                        else if (typeof window.showToast === 'function') window.showToast((res.j && res.j.message) || 'Could not update coupon status.', 'error');
                                    })
                                    .catch(function () {
                                        if (typeof window.showToast === 'function') window.showToast('Network error updating coupon.', 'error');
                                    });
                            });
                        });
                        mBody.querySelectorAll('[data-edit-cp]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                var cid = Number(btn.getAttribute('data-edit-cp') || 0);
                                var cur = cps.find(function (x) { return Number(x.id) === cid; });
                                if (!cur) return;
                                var oldM = document.getElementById('dtEditCouponModal');
                                if (oldM) oldM.remove();
                                var m = document.createElement('div');
                                m.id = 'dtEditCouponModal';
                                m.className = 'dt-modal-backdrop';
                                m.style.cssText = 'position:fixed;inset:0;background:rgba(24,21,18,0.62);display:flex;align-items:center;justify-content:center;z-index:2147483000;padding:16px;';
                                m.innerHTML =
                                    '<div class="dt-modal-dialog" style="background:#fff;border:1.5px solid #D4AF37;border-radius:12px;width:100%;max-width:440px;padding:18px;box-shadow:0 20px 44px rgba(0,0,0,0.3);">' +
                                    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;"><strong style="font-size:15px;">Edit Coupon ' + esc(cur.code) + '</strong><button type="button" id="dtEditCpClose" style="border:none;background:none;font-size:20px;cursor:pointer;">&times;</button></div>' +
                                    '<form id="dtEditCpForm" style="display:grid;gap:10px;font-size:12.5px;">' +
                                    '<label>Code<input name="code" required value="' + esc(cur.code || '') + '" style="width:100%;padding:7px;border:1px solid #D1D5DB;border-radius:6px;"></label>' +
                                    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
                                    '<label>Type<select name="discount_type" style="width:100%;padding:7px;border:1px solid #D1D5DB;border-radius:6px;"><option value="percentage"' + (cur.discount_type === 'percentage' ? ' selected' : '') + '>Percentage %</option><option value="flat"' + (cur.discount_type !== 'percentage' ? ' selected' : '') + '>Flat ₹</option></select></label>' +
                                    '<label>Value<input name="discount_value" type="number" min="0" step="0.01" required value="' + esc(cur.discount_value || 0) + '" style="width:100%;padding:7px;border:1px solid #D1D5DB;border-radius:6px;"></label></div>' +
                                    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
                                    '<label>Min Order ₹<input name="min_order_value" type="number" min="0" value="' + esc(cur.min_order_value || 0) + '" style="width:100%;padding:7px;border:1px solid #D1D5DB;border-radius:6px;"></label>' +
                                    '<label>Usage Limit<input name="usage_limit" type="number" min="0" value="' + esc(cur.usage_limit || 0) + '" style="width:100%;padding:7px;border:1px solid #D1D5DB;border-radius:6px;"></label></div>' +
                                    '<label>Expires At (YYYY-MM-DD HH:MM:SS)<input name="expires_at" value="' + esc(cur.expires_at || '') + '" style="width:100%;padding:7px;border:1px solid #D1D5DB;border-radius:6px;"></label>' +
                                    '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px;"><button type="button" class="dt-btn dt-btn-pale dt-btn-sm" id="dtEditCpCancel">Cancel</button><button type="submit" class="dt-btn dt-btn-gold dt-btn-sm">Save Changes</button></div>' +
                                    '</form></div>';
                                document.body.appendChild(m);
                                var closeM = function () { m.remove(); };
                                document.getElementById('dtEditCpClose').addEventListener('click', closeM);
                                document.getElementById('dtEditCpCancel').addEventListener('click', closeM);
                                document.getElementById('dtEditCpForm').addEventListener('submit', function (ev) {
                                    ev.preventDefault();
                                    var fd = new FormData(ev.target);
                                    fetch('/api/coupons.php', {
                                        method: 'POST',
                                        credentials: 'same-origin',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({
                                            action: 'update',
                                            id: cid,
                                            code: String(fd.get('code') || '').trim().toUpperCase(),
                                            discount_type: fd.get('discount_type'),
                                            discount_value: Number(fd.get('discount_value') || 0),
                                            min_order_value: Number(fd.get('min_order_value') || 0),
                                            usage_limit: Number(fd.get('usage_limit') || 0) || null,
                                            expires_at: String(fd.get('expires_at') || '').trim() || null,
                                        }),
                                    })
                                        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
                                        .then(function (res) {
                                            if (res.ok && res.j && res.j.success) window.location.reload();
                                            else if (typeof window.showToast === 'function') window.showToast((res.j && res.j.message) || 'Could not update coupon.', 'error');
                                        })
                                        .catch(function () {
                                            if (typeof window.showToast === 'function') window.showToast('Network error saving coupon.', 'error');
                                        });
                                });
                            });
                        });
                        mBody.querySelectorAll('[data-del-cp]').forEach(function (btn) {
                            btn.addEventListener('click', function () {
                                if (!confirm('Delete this coupon permanently?')) return;
                                fetch('/api/coupons.php', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        action: 'delete',
                                        id: Number(btn.getAttribute('data-del-cp')),
                                    }),
                                }).then(function (r) {
                                    return r.json().then(function (j) {
                                        return { ok: r.ok, j: j };
                                    });
                                }).then(function (res) {
                                    if (res.ok && res.j && res.j.success) {
                                        window.location.reload();
                                    } else if (typeof window.showToast === 'function') {
                                        window.showToast((res.j && res.j.message) || 'Failed to delete coupon.', 'error');
                                    }
                                }).catch(function () {
                                    if (typeof window.showToast === 'function') {
                                        window.showToast('Network error deleting coupon.', 'error');
                                    }
                                });
                            });
                        });
                    }
                    var cpModalForm = document.querySelector('#createCouponModal form');
                    if (cpModalForm && !cpModalForm.dataset.cfWired) {
                        cpModalForm.dataset.cfWired = '1';
                        cpModalForm.addEventListener('submit', function (e) {
                            e.preventDefault();
                            var fd = new FormData(cpModalForm);
                            fetch('/api/coupons.php', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    action: 'create',
                                    code: fd.get('code'),
                                    discount_type: fd.get('discount_type'),
                                    discount_value: Number(fd.get('discount_value') || 0),
                                    min_order_value: Number(fd.get('min_order_value') || 0),
                                }),
                            }).then(function (r) {
                                return r.json().then(function (j) {
                                    return { ok: r.ok, j: j };
                                });
                            }).then(function (res) {
                                if (res.ok && res.j && res.j.success) {
                                    window.location.reload();
                                } else if (typeof window.showToast === 'function') {
                                    window.showToast((res.j && res.j.message) || 'Failed to create coupon.', 'error');
                                }
                            }).catch(function () {
                                if (typeof window.showToast === 'function') {
                                    window.showToast('Network error creating coupon.', 'error');
                                }
                            });
                        });
                    }
                });
            }
        }

        // --- H. NOTIFICATIONS & WHATSAPP LEADS ---
        if (path.indexOf('/admin/notifications') === 0) {
            Promise.all([
                apiJson('/api/notifications.php?action=stats'),
                apiJson('/api/notifications.php?action=logs'),
            ]).then(function (res) {
                var stData = res[0],
                    lgData = res[1];
                var logs = lgData && Array.isArray(lgData.logs) ? lgData.logs : [];
                var stats = stData && stData.stats ? stData.stats : {};
                var webhooks = stData && stData.webhook_endpoints ? stData.webhook_endpoints : {};
                var nkpis = document.querySelectorAll('.dt-notif-kpi-card .adm-kpi-val');
                if (nkpis[0]) nkpis[0].textContent = String(stats.dispatched_today || logs.length || 0);
                if (nkpis[1])
                    nkpis[1].textContent =
                        stats.delivery_rate != null
                            ? String(stats.delivery_rate) + '%'
                            : logs.length > 0
                              ? Math.round(
                                    (logs.filter(function (l) {
                                        var s0 = String(l.status || '').toLowerCase();
                                        return s0 === 'sent' || s0 === 'delivered' || s0 === 'read';
                                    }).length /
                                        logs.length) *
                                        100
                                ) + '%'
                              : '—';
                if (nkpis[2]) nkpis[2].textContent = String(stats.failed_count || 0);
                if (!document.getElementById('dtNotifWebhookBar')) {
                    var anchorTbl = document.querySelector('.adm-table');
                    var anchorWrap = (anchorTbl && (anchorTbl.closest('.adm-card') || anchorTbl.parentNode)) || document.querySelector('main');
                    if (anchorWrap && anchorWrap.parentNode) {
                        var bar = document.createElement('div');
                        bar.id = 'dtNotifWebhookBar';
                        bar.style.cssText = 'margin:0 0 14px;padding:12px 14px;border-radius:12px;background:#fffdf8;border:1.2px solid #e5d8ba;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;font-size:12px;';
                        var whUrl = webhooks.notifications || (window.location.origin + '/api/webhooks/notifications.php');
                        var waWh = webhooks.whatsapp || (window.location.origin + '/api/webhooks/whatsapp.php');
                        bar.innerHTML =
                            '<div style="display:flex;flex-direction:column;gap:4px;min-width:220px;flex:1;">' +
                            '<div style="font-weight:800;color:#181512;">Live Registered-Profile Routing &amp; Delivery Webhooks ' +
                            dtBadge('PROFILE ' + Number(stats.profile_routed_count || 0), 'success') + ' ' +
                            dtBadge('DELIVERED ' + Number(stats.delivered_count || 0), 'gold') + ' ' +
                            dtBadge('READ ' + Number(stats.read_count || 0), 'gold') + '</div>' +
                            '<div style="color:#5c4d35;display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
                            '<span>WA: <b>' + Number(stats.wa_sent || 0) + '</b></span>' +
                            '<span>SMS: <b>' + Number(stats.sms_sent || 0) + '</b></span>' +
                            '<span>Email: <b>' + Number(stats.email_sent || 0) + '</b></span>' +
                            '<span>Queued: <b>' + Number(stats.queued_count || 0) + '</b></span>' +
                            '<code style="background:#f5eedf;padding:2px 6px;border-radius:5px;">' + esc(whUrl) + '</code>' +
                            '<code style="background:#f5eedf;padding:2px 6px;border-radius:5px;">' + esc(waWh) + '</code>' +
                            '</div></div>' +
                            '<button type="button" id="dtNotifProcessQueueBtn" style="padding:8px 14px;border-radius:9px;border:1px solid #d4af37;background:linear-gradient(135deg,#1d1710,#6e521b);color:#fef3c7;font-weight:800;font-size:12px;cursor:pointer;white-space:nowrap;">Process Queue Now</button>';
                        anchorWrap.parentNode.insertBefore(bar, anchorWrap);
                        var pqBtn = document.getElementById('dtNotifProcessQueueBtn');
                        if (pqBtn) {
                            pqBtn.addEventListener('click', function () {
                                pqBtn.disabled = true;
                                pqBtn.textContent = 'Draining...';
                                var csrfMeta = document.querySelector('meta[name="csrf-token"]');
                                var headers = { 'Content-Type': 'application/json' };
                                if (csrfMeta && csrfMeta.content) headers['X-CSRF-Token'] = csrfMeta.content;
                                fetch('/api/notifications.php', {
                                    method: 'POST',
                                    credentials: 'same-origin',
                                    headers: headers,
                                    body: JSON.stringify({ action: 'process_queue', limit: 25 }),
                                })
                                    .then(function (r) { return r.json(); })
                                    .then(function (d) {
                                        pqBtn.textContent = 'Done: ' + Number(d.sent || 0) + ' sent / ' + Number(d.unconfigured || 0) + ' uncfg';
                                        setTimeout(function () { window.location.reload(); }, 900);
                                    })
                                    .catch(function () {
                                        pqBtn.disabled = false;
                                        pqBtn.textContent = 'Retry Queue Drain';
                                    });
                            });
                        }
                    }
                }
                var nBody = document.querySelector('.adm-table tbody');
                if (
                    nBody &&
                    (path.indexOf('/logs') !== -1 ||
                        path.indexOf('/failed') !== -1 ||
                        path === '/admin/notifications/' ||
                        path === '/admin/notifications/index.php' ||
                        path.indexOf('/email') !== -1 ||
                        path.indexOf('/sms') !== -1 ||
                        path.indexOf('/push') !== -1)
                ) {
                    var filt = logs;
                    if (path.indexOf('/failed') !== -1)
                        filt = logs.filter(function (l) {
                            var fs = String(l.status || '').toLowerCase();
                            return fs === 'failed' || fs === 'bounced' || fs === 'suppressed';
                        });
                    else if (path.indexOf('/email') !== -1)
                        filt = logs.filter(function (l) {
                            return String(l.channel || '').toLowerCase() === 'email';
                        });
                    else if (path.indexOf('/sms') !== -1)
                        filt = logs.filter(function (l) {
                            return String(l.channel || '').toLowerCase() === 'sms';
                        });
                    else if (path.indexOf('/push') !== -1)
                        filt = logs.filter(function (l) {
                            return String(l.channel || '').toLowerCase() === 'push';
                        });
                    var thCnt =
                        (nBody.closest('table') && nBody.closest('table').querySelectorAll('thead th').length) || 6;
                    nBody.innerHTML = filt.length
                        ? filt
                              .slice(0, 50)
                              .map(function (l) {
                                  var st = String(l.status || 'sent').toLowerCase();
                                  var src = String(l.recipient_source || 'manual').toLowerCase();
                                  var srcLabel = src === 'order_owner_profile' ? 'ORDER OWNER' : src === 'registered_profile' ? 'PROFILE' : src === 'guest_input' ? 'GUEST' : src.toUpperCase();
                                  var dlrInfo = l.read_at
                                      ? 'Read ' + String(l.read_at).slice(11, 16)
                                      : l.delivered_at
                                        ? 'Delivered ' + String(l.delivered_at).slice(11, 16)
                                        : l.provider_message_id
                                          ? String(l.provider_message_id).slice(0, 14)
                                          : 'D1 Logged';
                                  return (
                                      '<tr><td>' +
                                      dtBadge(String(l.channel || 'email').toUpperCase(), 'gold') +
                                      '<div style="margin-top:3px;">' + dtBadge(srcLabel, src.indexOf('profile') !== -1 ? 'success' : 'slate') + '</div>' +
                                      '</td><td><strong>' +
                                      esc(l.recipient_name || l.recipient || 'Buyer') +
                                      '</strong><div><code>' +
                                      esc(l.recipient || '—') +
                                      '</code>' + (l.order_number ? ' <small style="color:#8a681f;font-weight:700;">#' + esc(l.order_number) + '</small>' : '') + '</div></td><td>' +
                                      (l.event_type ? '<div style="font-size:10px;font-weight:800;color:#8a681f;text-transform:uppercase;">' + esc(l.event_type) + '</div>' : '') +
                                      esc((l.content || l.message || l.subject || 'Notification').slice(0, 90)) +
                                      '</td><td>' +
                                      dtBadge(
                                          st.toUpperCase(),
                                          st === 'failed' || st === 'bounced' || st === 'suppressed'
                                              ? 'danger'
                                              : st === 'queued' || st === 'pending' || st === 'unconfigured' || st === 'processing'
                                                ? 'amber'
                                                : 'success'
                                      ) +
                                      '</td><td>' +
                                      esc((l.sent_at || l.created_at || '').slice(0, 16)) +
                                      '</td><td style="text-align:right;font-size:11px;color:#475569;">' +
                                      esc(dlrInfo) +
                                      '</td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="' +
                          thCnt +
                          '" style="text-align:center;padding:28px;color:#64748B;">No live dispatches logged in this channel yet. Send a test dispatch above to verify live delivery logging.</td></tr>';
                }
            });
        }

        // Note: /admin/whatsapp/* pages are hydrated and auto-synced live by /admin/whatsapp/whatsapp.js.

        // --- I. REVIEWS & AUDIT ---
        if (path.indexOf('/admin/reviews') === 0) {
            var revStatus =
                path.indexOf('/pending') !== -1
                    ? 'pending'
                    : path.indexOf('/approved') !== -1
                      ? 'approved'
                      : path.indexOf('/rejected') !== -1
                        ? 'rejected'
                        : path.indexOf('/flagged') !== -1
                          ? 'flagged'
                          : 'all';
            apiJson('/api/reviews.php?status=' + revStatus).then(function (data) {
                if (!data || !data.success) return;
                var revs = Array.isArray(data.reviews) ? data.reviews : [];
                var stats = data.stats || {};
                var rKpis = document.querySelectorAll('.adm-kpi-card .adm-kpi-val');
                if (rKpis[0] && stats.avg_rating != null)
                    rKpis[0].textContent = Number(stats.avg_rating).toFixed(1) + ' / 5.0';
                if (rKpis[1] && stats.pending != null) rKpis[1].textContent = String(stats.pending);
                if (rKpis[2] && stats.five_star != null) rKpis[2].textContent = String(stats.five_star);
                var rvBody = document.querySelector('.adm-table tbody');
                if (rvBody) {
                    var colN =
                        (rvBody.closest('table') && rvBody.closest('table').querySelectorAll('thead th').length) || 6;
                    rvBody.innerHTML = revs.length
                        ? revs
                              .map(function (rev) {
                                  var st = String(rev.status || 'pending').toLowerCase();
                                  var rPhotos = Array.isArray(rev.photos) ? rev.photos : [];
                                  var rVideos = Array.isArray(rev.videos) ? rev.videos : [];
                                  var rMedia =
                                      rPhotos.length || rVideos.length
                                          ? '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;">' +
                                            rPhotos
                                                .map(function (u) {
                                                    return (
                                                        '<a href="' +
                                                        esc(u) +
                                                        '" target="_blank" rel="noopener" style="width:40px;height:40px;border-radius:6px;overflow:hidden;border:1px solid #D4AF37;display:block;"><img src="' +
                                                        esc(u) +
                                                        '" style="width:100%;height:100%;object-fit:cover;display:block;" alt="Photo"></a>'
                                                    );
                                                })
                                                .join('') +
                                            rVideos
                                                .map(function (u) {
                                                    return (
                                                        '<video src="' +
                                                        esc(u) +
                                                        '" controls playsinline preload="metadata" style="width:58px;height:40px;border-radius:6px;background:#111;border:1px solid #D4AF37;object-fit:cover;"></video>'
                                                    );
                                                })
                                                .join('') +
                                            '</div>'
                                          : '';
                                  var rReply = rev.admin_reply
                                      ? '<div style="margin-top:6px;padding:5px 8px;background:#FAF5E8;border-left:2px solid #D4AF37;font-size:11px;color:#5A4210;"><strong>Reply:</strong> ' +
                                        esc(rev.admin_reply) +
                                        '</div>'
                                      : '';
                                  return (
                                      '<tr><td><strong>' +
                                      esc(rev.customer_name || 'Buyer') +
                                      '</strong><div style="font-size:11px;color:#64748B;">' +
                                      esc(rev.city || 'India') +
                                      (Number(rev.verified_buyer) === 1 ? ' • Verified' : '') +
                                      '</div></td><td>' +
                                      esc(rev.product_title || 'Product #' + rev.product_id) +
                                      '</td><td><strong>' +
                                      esc(rev.rating || 5) +
                                      ' / 5</strong></td><td>' +
                                      (rev.review_title
                                          ? '<strong style="display:block;font-size:12px;">' +
                                            esc(rev.review_title) +
                                            '</strong>'
                                          : '') +
                                      '<div>' +
                                      esc(rev.comment || rev.review_text || rev.title || '') +
                                      '</div>' +
                                      rMedia +
                                      rReply +
                                      '</td><td>' +
                                      dtBadge(
                                          st.toUpperCase(),
                                          st === 'approved' ? 'success' : st === 'rejected' ? 'danger' : 'amber'
                                      ) +
                                      '</td><td style="text-align:right;white-space:nowrap;">' +
                                      (st !== 'approved'
                                          ? '<button type="button" class="dt-btn dt-btn-gold dt-btn-sm" data-rev-mod="approve" data-rev-id="' +
                                            esc(rev.id) +
                                            '">Approve</button> '
                                          : '') +
                                      '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-rev-ai-reply="' +
                                      esc(rev.id) +
                                      '">AI Reply</button> ' +
                                      '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-rev-reply="' +
                                      esc(rev.id) +
                                      '">Reply</button> ' +
                                      (st !== 'rejected'
                                          ? '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-rev-mod="reject" data-rev-id="' +
                                            esc(rev.id) +
                                            '">Reject</button> '
                                          : '') +
                                      '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" style="color:#DC2626;" data-rev-mod="delete" data-rev-id="' +
                                      esc(rev.id) +
                                      '">Delete</button></td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="' +
                          colN +
                          '" style="text-align:center;padding:28px;color:#64748B;">No reviews found matching this queue.</td></tr>';
                    var revCsrf =
                        window.DT_ADMIN_CSRF_TOKEN ||
                        window.DT_CSRF_TOKEN ||
                        (document.querySelector('meta[name="csrf-token"]') &&
                            document.querySelector('meta[name="csrf-token"]').getAttribute('content')) ||
                        '';
                    var revTblWrap = rvBody.closest('.adm-table-responsive') || rvBody.closest('table');
                    if (revTblWrap && revTblWrap.parentElement && !document.getElementById('dtRevBulkBar')) {
                        var hasRevs = revs.length > 0;
                        var revBar = document.createElement('div');
                        revBar.id = 'dtRevBulkBar';
                        revBar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:10px 14px;border-bottom:1px solid #EAE5D9;background:#FAF8F4;';
                        revBar.innerHTML =
                            '<div style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;color:#475569;">' +
                            (hasRevs
                                ? '<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="dtRevSelectAll"> Select all (' + revs.length + ')</label>' +
                                  '<span id="dtRevSelCount" style="color:#8A681F;">0 selected</span>'
                                : '<span style="color:#8A681F;">✦ AI Review Automation (Daily Cron Active)</span>') +
                            '</div>' +
                            '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                            '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" id="dtRevAiScanBtn">AI Scan Spam</button>' +
                            '<button type="button" class="dt-btn dt-btn-gold dt-btn-sm" id="dtRevAiInviteBtn">Send Review Invites</button>' +
                            (hasRevs
                                ? '<button type="button" class="dt-btn dt-btn-gold dt-btn-sm" id="dtRevBulkApprove">Bulk Approve</button>' +
                                  '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" id="dtRevBulkReject">Bulk Reject</button>'
                                : '') +
                            '</div>';
                        revTblWrap.parentElement.insertBefore(revBar, revTblWrap);
                        if (hasRevs) {
                            rvBody.querySelectorAll('tr').forEach(function (tr, idx) {
                                var revItem = revs[idx];
                                if (!revItem || !tr.firstElementChild) return;
                                var cb = document.createElement('input');
                                cb.type = 'checkbox';
                                cb.className = 'dt-rev-chk';
                                cb.value = String(revItem.id);
                                cb.style.cssText = 'margin-right:6px;vertical-align:middle;';
                                tr.firstElementChild.insertBefore(cb, tr.firstElementChild.firstChild);
                            });
                            var syncRevCount = function () {
                                var n = rvBody.querySelectorAll('.dt-rev-chk:checked').length;
                                var sc = document.getElementById('dtRevSelCount');
                                if (sc) sc.textContent = n + ' selected';
                            };
                            rvBody.addEventListener('change', syncRevCount);
                            var selAll = document.getElementById('dtRevSelectAll');
                            if (selAll) {
                                selAll.addEventListener('change', function () {
                                    rvBody.querySelectorAll('.dt-rev-chk').forEach(function (c) { c.checked = selAll.checked; });
                                    syncRevCount();
                                });
                            }
                        }
                        var runBulkRev = function (bulkAct) {
                            var ids = Array.from(rvBody.querySelectorAll('.dt-rev-chk:checked')).map(function (c) { return Number(c.value); }).filter(Boolean);
                            if (!ids.length) {
                                if (typeof window.showToast === 'function') window.showToast('Select at least one review first.', 'warning');
                                return;
                            }
                            Promise.all(ids.map(function (rid) {
                                return fetch('/api/reviews.php', {
                                    method: 'POST',
                                    credentials: 'same-origin',
                                    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': revCsrf },
                                    body: JSON.stringify({ action: bulkAct, review_id: rid, csrf_token: revCsrf }),
                                }).then(function (r) { return r.ok; }).catch(function () { return false; });
                            })).then(function (results) {
                                var okCnt = results.filter(Boolean).length;
                                if (okCnt === 0) {
                                    if (typeof window.showToast === 'function') window.showToast('Bulk review update failed.', 'error');
                                    return;
                                }
                                if (typeof window.showToast === 'function') window.showToast(okCnt + '/' + ids.length + ' reviews updated.', 'success');
                                window.location.reload();
                            });
                        };
                        var ba = document.getElementById('dtRevBulkApprove');
                        var br = document.getElementById('dtRevBulkReject');
                        var bScan = document.getElementById('dtRevAiScanBtn');
                        var bInv = document.getElementById('dtRevAiInviteBtn');
                        if (ba) ba.addEventListener('click', function () { runBulkRev('approve'); });
                        if (br) br.addEventListener('click', function () { runBulkRev('reject'); });
                        if (bScan) bScan.addEventListener('click', function () {
                            bScan.disabled = true;
                            fetch('/api/reviews.php', {
                                method: 'POST',
                                credentials: 'same-origin',
                                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': revCsrf },
                                body: JSON.stringify({ action: 'ai_moderate', auto_flag: true, csrf_token: revCsrf }),
                            }).then(function (r) { return r.json(); }).then(function (d) {
                                if (!d || d.success === false) {
                                    if (typeof window.showToast === 'function') window.showToast((d && d.message) || 'AI scan failed.', 'error');
                                    return;
                                }
                                if (typeof window.showToast === 'function') window.showToast('AI scanned ' + (d.scanned || 0) + ' reviews — flagged ' + (d.flagged_now || 0) + ' spam.', 'success');
                                if (d.flagged_now > 0) window.location.reload();
                            }).catch(function () {
                                if (typeof window.showToast === 'function') window.showToast('Network error during AI scan.', 'error');
                            }).finally(function () { bScan.disabled = false; });
                        });
                        if (bInv) bInv.addEventListener('click', function () {
                            bInv.disabled = true;
                            fetch('/api/reviews.php', {
                                method: 'POST',
                                credentials: 'same-origin',
                                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': revCsrf },
                                body: JSON.stringify({ action: 'ai_queue_invites', days_after_delivery: 2, csrf_token: revCsrf }),
                            }).then(function (r) { return r.json(); }).then(function (d) {
                                if (!d || d.success === false) {
                                    if (typeof window.showToast === 'function') window.showToast((d && d.message) || 'Could not queue invites.', 'error');
                                    return;
                                }
                                if (typeof window.showToast === 'function') window.showToast('Queued ' + (d.queued || 0) + ' real buyer review invites (checked ' + (d.checked || 0) + ' delivered orders).', 'success');
                            }).catch(function () {
                                if (typeof window.showToast === 'function') window.showToast('Network error queueing review invites.', 'error');
                            }).finally(function () { bInv.disabled = false; });
                        });
                    }
                    rvBody.querySelectorAll('[data-rev-ai-reply]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            var rid = Number(btn.getAttribute('data-rev-ai-reply'));
                            btn.disabled = true;
                            fetch('/api/reviews.php', {
                                method: 'POST',
                                credentials: 'same-origin',
                                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': revCsrf },
                                body: JSON.stringify({ action: 'ai_reply_draft', review_id: rid, language: 'hinglish', csrf_token: revCsrf }),
                            }).then(function (r) { return r.json(); }).then(function (d) {
                                if (!d || !d.success || !d.draft) {
                                    if (typeof window.showToast === 'function') window.showToast((d && d.message) || 'Could not generate AI reply.', 'error');
                                    return;
                                }
                                var edited = window.prompt('AI Draft (' + (d.source || 'template') + ') — edit & click OK to publish:', d.draft);
                                if (!edited || !edited.trim()) return;
                                return fetch('/api/reviews.php', {
                                    method: 'POST',
                                    credentials: 'same-origin',
                                    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': revCsrf },
                                    body: JSON.stringify({ action: 'reply', review_id: rid, reply: edited.trim(), csrf_token: revCsrf }),
                                }).then(function (r2) { return r2.json(); }).then(function (d2) {
                                    if (d2 && d2.success) window.location.reload();
                                    else if (typeof window.showToast === 'function') window.showToast((d2 && d2.message) || 'Reply publish failed.', 'error');
                                });
                            }).catch(function () {
                                if (typeof window.showToast === 'function') window.showToast('Network error drafting reply.', 'error');
                            }).finally(function () { btn.disabled = false; });
                        });
                    });
                    rvBody.querySelectorAll('[data-rev-mod]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            var act = btn.getAttribute('data-rev-mod');
                            var rid = Number(btn.getAttribute('data-rev-id'));
                            fetch('/api/reviews.php', {
                                method: 'POST',
                                credentials: 'same-origin',
                                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': revCsrf },
                                body: JSON.stringify({
                                    action: act,
                                    review_id: rid,
                                    csrf_token: revCsrf,
                                }),
                            })
                                .then(function (r) {
                                    return r.json().then(function (d) {
                                        return { ok: r.ok, d: d };
                                    });
                                })
                                .then(function (res) {
                                    if (!res.ok || !res.d || res.d.success === false) {
                                        if (typeof window.showToast === 'function')
                                            window.showToast((res.d && res.d.message) || 'Action failed', 'error');
                                        return;
                                    }
                                    window.location.reload();
                                })
                                .catch(function () {
                                    if (typeof window.showToast === 'function')
                                        window.showToast('Network error updating review', 'error');
                                });
                        });
                    });
                    rvBody.querySelectorAll('[data-rev-reply]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            var rid = Number(btn.getAttribute('data-rev-reply'));
                            var txt = window.prompt('Write store reply to review #' + rid + ':');
                            if (!txt || !txt.trim()) return;
                            fetch('/api/reviews.php', {
                                method: 'POST',
                                credentials: 'same-origin',
                                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': revCsrf },
                                body: JSON.stringify({
                                    action: 'reply',
                                    review_id: rid,
                                    reply: txt.trim(),
                                    csrf_token: revCsrf,
                                }),
                            })
                                .then(function (r) {
                                    return r.json().then(function (d) {
                                        return { ok: r.ok, d: d };
                                    });
                                })
                                .then(function (res) {
                                    if (!res.ok || !res.d || res.d.success === false) {
                                        if (typeof window.showToast === 'function')
                                            window.showToast((res.d && res.d.message) || 'Could not save reply', 'error');
                                        return;
                                    }
                                    window.location.reload();
                                })
                                .catch(function () {
                                    if (typeof window.showToast === 'function')
                                        window.showToast('Network error saving reply', 'error');
                                });
                        });
                    });
                }
            });
        }

        // --- J. USERS SESSIONS/LOGS ---
        if (path.indexOf('/admin/users/activity-logs') === 0 || path.indexOf('/admin/audit') === 0) {
            apiJson('/api/audit.php').then(function (data) {
                if (!data || !data.success) return;
                var logs = Array.isArray(data.data || data.logs || data.items)
                    ? data.data || data.logs || data.items
                    : [];
                var aBody = document.querySelector('.adm-table tbody');
                if (aBody) {
                    var cols =
                        (aBody.closest('table') && aBody.closest('table').querySelectorAll('thead th').length) || 5;
                    aBody.innerHTML = logs.length
                        ? logs
                              .slice(0, 60)
                              .map(function (l) {
                                  return (
                                      '<tr><td>' +
                                      esc((l.created_at || '').slice(0, 16)) +
                                      '</td><td><strong>' +
                                      esc(l.actor || l.admin_name || 'Admin') +
                                      '</strong></td><td>' +
                                      dtBadge(l.entity_type || l.category || 'SYSTEM', 'gold') +
                                      '</td><td>' +
                                      esc(l.action || 'EVENT') +
                                      ' — ' +
                                      esc(l.details || l.entity_id || '') +
                                      '</td><td>' +
                                      esc(l.ip_address || 'Edge') +
                                      '</td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="' +
                          cols +
                          '" style="text-align:center;padding:24px;color:#64748B;">No security audit events recorded yet.</td></tr>';
                }
            });
        }

        // --- K. WIRE CSV BUTTON ON PRICING HISTORY & CHECKOUT LINKS ---
        document.querySelectorAll('button').forEach(function (btn) {
            if (/Export CSV/i.test(btn.textContent || '') && path.indexOf('/admin/pricing/history') === 0) {
                btn.onclick = function (e) {
                    e.preventDefault();
                    apiJson('/api/pricing.php?action=history').then(function (d) {
                        var items = (d && (d.items || d.history)) || [];
                        triggerCsvDownload(
                            'dt-price-history.csv',
                            ['Timestamp', 'Product', 'Role Tier', 'Old Price', 'New Price', 'Actor', 'Reason'],
                            items.map(function (r) {
                                return [
                                    r.created_at || '',
                                    r.product_title || '',
                                    r.role_tier || '',
                                    r.old_price || 0,
                                    r.new_price || 0,
                                    r.changed_by || r.admin_name || '',
                                    r.change_reason || r.reason || '',
                                ];
                            })
                        );
                    });
                };
            }
        });
    }


    // Mount Wholesale Bulk RFQ Quotes Console on /admin/customers/wholesalers
    if (String(window.location.pathname || '').indexOf('/admin/customers/wholesalers') === 0) {
        var mountAdminRfqs = function () {
            if (document.getElementById('dtAdminRfqCard')) return;
            var host = document.querySelector('.adm-content') || document.querySelector('main');
            if (!host) return;
            var card = document.createElement('div');
            card.id = 'dtAdminRfqCard';
            card.className = 'adm-card';
            card.style.cssText = 'margin-top:20px;padding:18px;border:1px solid #E5E1D7;border-radius:10px;background:#fff;';
            card.innerHTML =
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;flex-wrap:wrap;">' +
                '<div><h3 style="margin:0;font-size:15px;font-weight:800;color:#14110E;">Wholesale Bulk RFQ Quotations</h3>' +
                '<div style="font-size:12px;color:#64748B;">Approve or reject live partner quotations from D1</div></div>' +
                '<span id="dtAdminRfqPill" class="adm-badge adm-badge-amber">Loading...</span></div>' +
                '<div style="overflow-x:auto;"><table class="adm-table" style="width:100%;"><thead><tr>' +
                '<th>Quote #</th><th>Company</th><th>Pieces</th><th>Quoted Total</th><th>Status</th><th>Notes</th><th style="text-align:right;">Action</th>' +
                '</tr></thead><tbody id="dtAdminRfqBody"><tr><td colspan="7" style="text-align:center;padding:18px;color:#64748B;">Loading RFQs...</td></tr></tbody></table></div>';
            host.appendChild(card);

            var loadQueue = function () {
                apiJson('/api/orders.php?action=rfqs_list').then(function (d) {
                    var tb = document.getElementById('dtAdminRfqBody');
                    var pill = document.getElementById('dtAdminRfqPill');
                    if (!d || !d.success) {
                        if (pill) pill.textContent = 'Unavailable';
                        return;
                    }
                    var list = Array.isArray(d.quotations) ? d.quotations : [];
                    if (pill) pill.textContent = String(d.pending_count || 0) + ' Pending';
                    if (!tb) return;
                    tb.innerHTML = list.length
                        ? list
                              .map(function (q) {
                                  var st = String(q.status || 'pending').toLowerCase();
                                  var tone = st === 'approved' ? 'success' : st === 'rejected' ? 'danger' : 'amber';
                                  return (
                                      '<tr><td><strong>' + esc(q.quote_number || '#' + q.id) + '</strong></td>' +
                                      '<td>' + esc(q.company_name || q.contact_person || 'Partner') + '</td>' +
                                      '<td>' + esc(q.total_pieces || 0) + ' pcs</td>' +
                                      '<td><strong>' + inr(q.final_quoted_amount || q.estimated_total || 0) + '</strong></td>' +
                                      '<td>' + dtBadge(st.toUpperCase(), tone) + '</td>' +
                                      '<td style="font-size:11.5px;color:#475569;">' + esc(String(q.notes || '').slice(0, 100)) + '</td>' +
                                      '<td style="text-align:right;white-space:nowrap;">' +
                                      (st === 'pending' || st === 'quoted'
                                          ? '<button type="button" class="dt-btn dt-btn-emerald dt-btn-sm" data-rfq-act="approved" data-rfq-id="' + esc(q.id) + '" style="margin-right:4px;">Approve</button>' +
                                            '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" data-rfq-act="rejected" data-rfq-id="' + esc(q.id) + '">Reject</button>'
                                          : '—') +
                                      '</td></tr>'
                                  );
                              })
                              .join('')
                        : '<tr><td colspan="7" style="text-align:center;padding:20px;color:#64748B;">No wholesale RFQ quotations yet.</td></tr>';
                    tb.querySelectorAll('button[data-rfq-act]').forEach(function (btn) {
                        btn.addEventListener('click', function () {
                            var act = btn.getAttribute('data-rfq-act');
                            var qid = Number(btn.getAttribute('data-rfq-id') || 0);
                            if (!act || qid <= 0) return;
                            btn.disabled = true;
                            var fetcher = typeof window.dtAdminFetch === 'function' ? window.dtAdminFetch : fetch;
                            fetcher('/api/orders.php', {
                                method: 'POST',
                                credentials: 'same-origin',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ action: 'rfq_update', id: qid, status: act }),
                            })
                                .then(function (r) { return r.json().catch(function () { return {}; }).then(function (dj) { return { ok: r.ok, d: dj }; }); })
                                .then(function (res) {
                                    if (res.ok && res.d && res.d.success) {
                                        if (typeof window.dtAdminToast === 'function') window.dtAdminToast(res.d.message || 'RFQ updated', 'success');
                                        loadQueue();
                                    } else {
                                        btn.disabled = false;
                                        if (typeof window.dtAdminToast === 'function') window.dtAdminToast((res.d && res.d.message) || 'RFQ update failed', 'error');
                                    }
                                })
                                .catch(function () {
                                    btn.disabled = false;
                                    if (typeof window.dtAdminToast === 'function') window.dtAdminToast('Network error updating RFQ', 'error');
                                });
                        });
                    });
                });
            };
            loadQueue();
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(mountAdminRfqs, 300); });
        else setTimeout(mountAdminRfqs, 300);
    }

    // Mount Pending KYC Bulk Approve/Reject Bar on /admin/customers/pending
    if (String(window.location.pathname || '').indexOf('/admin/customers/pending') === 0) {
        var mountPendingKycBulk = function () {
            var tbl = document.querySelector('.dt-cust-table');
            var tbody = tbl && tbl.querySelector('tbody');
            if (!tbl || !tbody || document.getElementById('dtPendingKycBulkBar')) return;
            apiJson('/api/customers.php').then(function (data) {
                if (!data || !data.success || !Array.isArray(data.customers)) return;
                var pending = data.customers.filter(function (c) {
                    var st = String(c.status || '').toLowerCase();
                    var kyc = String(c.kyc_status || '').toLowerCase();
                    return st === 'pending' || kyc === 'pending';
                });
                if (!pending.length) return;
                var bar = document.createElement('div');
                bar.id = 'dtPendingKycBulkBar';
                bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:10px 14px;border-bottom:1px solid #EAE5D9;background:#FAF8F4;';
                bar.innerHTML =
                    '<div style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;color:#475569;">' +
                    '<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="dtKycSelAll"> Select all (' + pending.length + ')</label>' +
                    '<span id="dtKycSelCount" style="color:#8A681F;">0 selected</span></div>' +
                    '<div style="display:flex;gap:6px;">' +
                    '<button type="button" class="dt-btn dt-btn-emerald dt-btn-sm" id="dtKycBulkApprove">Bulk Approve KYC</button>' +
                    '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" id="dtKycBulkReject">Bulk Reject</button></div>';
                tbl.parentElement.insertBefore(bar, tbl);
                tbody.innerHTML = pending.map(function (c) {
                    return '<tr>' +
                        '<td><input type="checkbox" class="dt-kyc-chk" value="' + Number(c.id) + '" style="margin-right:6px;"><strong>' + esc(c.name || 'Applicant') + '</strong></td>' +
                        '<td>' + esc(c.business_name || '—') + '</td>' +
                        '<td>' + esc(c.phone || '—') + '<div style="font-size:11px;color:#64748B;">' + esc(c.email || '') + '</div></td>' +
                        '<td>' + esc(String(c.type || 'trade').toUpperCase()) + '</td>' +
                        '<td><code>' + esc(c.gstin || '—') + '</code></td>' +
                        '<td><span class="adm-badge amber">' + esc(String(c.kyc_status || c.status || 'pending').toUpperCase()) + '</span></td>' +
                        '<td style="text-align:right;"><a href="/admin/customers/edit.php?id=' + Number(c.id) + '" class="dt-btn dt-btn-pale dt-btn-sm">Review</a></td>' +
                        '</tr>';
                }).join('');
                var syncCnt = function () {
                    var n = tbody.querySelectorAll('.dt-kyc-chk:checked').length;
                    var el = document.getElementById('dtKycSelCount');
                    if (el) el.textContent = n + ' selected';
                };
                tbody.addEventListener('change', syncCnt);
                var sa = document.getElementById('dtKycSelAll');
                if (sa) sa.addEventListener('change', function () {
                    tbody.querySelectorAll('.dt-kyc-chk').forEach(function (ch) { ch.checked = sa.checked; });
                    syncCnt();
                });
                var csrf = window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || (document.querySelector('meta[name="csrf-token"]') && document.querySelector('meta[name="csrf-token"]').content) || '';
                var runBulkKyc = function (statusVal, kycVal) {
                    var ids = Array.from(tbody.querySelectorAll('.dt-kyc-chk:checked')).map(function (c) { return Number(c.value); }).filter(Boolean);
                    if (!ids.length) { if (typeof window.showToast === 'function') window.showToast('Select at least one applicant.', 'warning'); return; }
                    fetch('/api/customers.php', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
                        body: JSON.stringify({ action: 'bulk_status', ids: ids, status: statusVal, kyc_status: kycVal }),
                    })
                        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
                        .then(function (res) {
                            if (res.ok && res.d && res.d.success) {
                                if (typeof window.showToast === 'function') window.showToast(res.d.message || 'KYC updated', 'success');
                                window.location.reload();
                            } else if (typeof window.showToast === 'function') {
                                window.showToast((res.d && res.d.message) || 'Bulk KYC update failed', 'error');
                            }
                        })
                        .catch(function () { if (typeof window.showToast === 'function') window.showToast('Network error updating KYC.', 'error'); });
                };
                var ba = document.getElementById('dtKycBulkApprove');
                var br = document.getElementById('dtKycBulkReject');
                if (ba) ba.addEventListener('click', function () { runBulkKyc('active', 'verified'); });
                if (br) br.addEventListener('click', function () { runBulkKyc('rejected', 'rejected'); });
            });
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(mountPendingKycBulk, 250); });
        else setTimeout(mountPendingKycBulk, 250);
    }

    // Mount Contact Form Inquiries Queue on /admin/customers/support
    if (String(window.location.pathname || '').indexOf('/admin/customers/support') === 0) {
        var mountContactInbox = function () {
            var host = document.querySelector('.adm-content');
            if (!host || document.getElementById('dtContactMsgsCard')) return;
            var card = document.createElement('div');
            card.id = 'dtContactMsgsCard';
            card.className = 'adm-card';
            card.style.cssText = 'margin-top:20px;';
            card.innerHTML =
                '<div class="adm-card-head" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:14px 18px;border-bottom:1px solid #EAE5D9;">' +
                '<div style="font-weight:800;font-size:14px;color:#181512;">Website Contact Form Inquiries <span id="dtContactMsgsBadge" class="adm-badge gold" style="margin-left:6px;">0</span></div>' +
                '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" id="dtContactMsgsRefresh">Refresh</button></div>' +
                '<div class="adm-table-responsive"><table class="adm-table"><thead><tr><th>Sender</th><th>Subject &amp; Message</th><th>Status</th><th>Date</th><th style="text-align:right;">Actions</th></tr></thead>' +
                '<tbody id="dtContactMsgsBody"><tr><td colspan="5" style="text-align:center;padding:22px;color:#64748B;">Loading inquiries...</td></tr></tbody></table></div>';
            host.appendChild(card);
            var csrf = window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || (document.querySelector('meta[name="csrf-token"]') && document.querySelector('meta[name="csrf-token"]').content) || '';
            var loadMsgs = function () {
                apiJson('/api/contact_messages.php').then(function (data) {
                    var tb = document.getElementById('dtContactMsgsBody');
                    var bg = document.getElementById('dtContactMsgsBadge');
                    if (!tb) return;
                    var list = data && data.success && Array.isArray(data.messages) ? data.messages : [];
                    if (bg) bg.textContent = String((data && data.stats && data.stats.new_count) || list.length) + ' New';
                    if (!list.length) {
                        tb.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:22px;color:#64748B;">No contact form inquiries yet.</td></tr>';
                        return;
                    }
                    tb.innerHTML = list.map(function (m) {
                        var st = String(m.status || 'new').toLowerCase();
                        return '<tr>' +
                            '<td><strong>' + esc(m.name || 'Visitor') + '</strong><div style="font-size:11px;color:#64748B;">' + esc(m.phone || '') + (m.email ? ' • ' + esc(m.email) : '') + '</div></td>' +
                            '<td><strong>' + esc(m.subject || 'Inquiry') + '</strong><div style="font-size:12px;color:#334155;max-width:360px;">' + esc(String(m.message || '').slice(0, 220)) + '</div></td>' +
                            '<td><span class="adm-badge ' + (st === 'resolved' ? 'success' : st === 'new' ? 'amber' : 'gray') + '">' + esc(st.toUpperCase()) + '</span></td>' +
                            '<td style="font-size:11.5px;color:#64748B;">' + esc(String(m.created_at || '').slice(0, 16)) + '</td>' +
                            '<td style="text-align:right;white-space:nowrap;">' +
                            (st !== 'resolved' ? '<button type="button" class="dt-btn dt-btn-emerald dt-btn-sm" data-cm-act="resolved" data-cm-id="' + Number(m.id) + '" style="margin-right:4px;">Resolve</button>' : '') +
                            '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" style="color:#DC2626;" data-cm-del="' + Number(m.id) + '">Delete</button></td></tr>';
                    }).join('');
                    tb.querySelectorAll('[data-cm-act]').forEach(function (b) {
                        b.addEventListener('click', function () {
                            fetch('/api/contact_messages.php', {
                                method: 'POST', credentials: 'same-origin',
                                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
                                body: JSON.stringify({ action: 'update_status', id: Number(b.getAttribute('data-cm-id')), status: 'resolved' }),
                            }).then(function (r) { if (r.ok) loadMsgs(); });
                        });
                    });
                    tb.querySelectorAll('[data-cm-del]').forEach(function (b) {
                        b.addEventListener('click', function () {
                            if (!confirm('Delete this contact inquiry?')) return;
                            fetch('/api/contact_messages.php', {
                                method: 'POST', credentials: 'same-origin',
                                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
                                body: JSON.stringify({ action: 'delete', id: Number(b.getAttribute('data-cm-del')) }),
                            }).then(function (r) { if (r.ok) loadMsgs(); });
                        });
                    });
                });
            };
            var rf = document.getElementById('dtContactMsgsRefresh');
            if (rf) rf.addEventListener('click', loadMsgs);
            loadMsgs();
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(mountContactInbox, 350); });
        else setTimeout(mountContactInbox, 350);
    }

    // Mount Back-in-Stock Alerts Queue on /admin/inventory
    if (String(window.location.pathname || '').indexOf('/admin/inventory') === 0) {
        var mountStockAlerts = function () {
            var host = document.querySelector('.adm-content');
            if (!host || document.getElementById('dtStockAlertsCard')) return;
            var card = document.createElement('div');
            card.id = 'dtStockAlertsCard';
            card.className = 'adm-card';
            card.style.cssText = 'margin-top:20px;';
            card.innerHTML =
                '<div class="adm-card-head" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:14px 18px;border-bottom:1px solid #EAE5D9;">' +
                '<div style="font-weight:800;font-size:14px;color:#181512;">Back-in-Stock Restock Alerts <span id="dtStockAlertsBadge" class="adm-badge gold" style="margin-left:6px;">0</span></div>' +
                '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" id="dtStockAlertsRefresh">Refresh</button></div>' +
                '<div class="adm-table-responsive"><table class="adm-table"><thead><tr><th>SKU / Product</th><th>Customer Contact</th><th>Role</th><th>Status</th><th style="text-align:right;">Actions</th></tr></thead>' +
                '<tbody id="dtStockAlertsBody"><tr><td colspan="5" style="text-align:center;padding:22px;color:#64748B;">Loading restock alerts...</td></tr></tbody></table></div>';
            host.appendChild(card);
            var csrf = window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || (document.querySelector('meta[name="csrf-token"]') && document.querySelector('meta[name="csrf-token"]').content) || '';
            var loadAlerts = function () {
                apiJson('/api/stock_alerts.php?action=list').then(function (data) {
                    var tb = document.getElementById('dtStockAlertsBody');
                    var bg = document.getElementById('dtStockAlertsBadge');
                    if (!tb) return;
                    var list = data && data.success && Array.isArray(data.alerts) ? data.alerts : [];
                    var pendCnt = list.filter(function (a) { return String(a.status || 'pending').toLowerCase() === 'pending'; }).length;
                    if (bg) bg.textContent = pendCnt + ' Pending';
                    if (!list.length) {
                        tb.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:22px;color:#64748B;">No back-in-stock requests yet.</td></tr>';
                        return;
                    }
                    tb.innerHTML = list.map(function (a) {
                        var st = String(a.status || 'pending').toLowerCase();
                        var waPh = String(a.contact_phone || '').replace(/\D+/g, '').slice(-10);
                        return '<tr>' +
                            '<td><strong>' + esc(a.sku || 'PID #' + a.product_id) + '</strong><div style="font-size:11px;color:#64748B;"><a href="/admin/products/edit.php?id=' + Number(a.product_id || 0) + '" style="color:#8A681F;">Product #' + Number(a.product_id || 0) + '</a></div></td>' +
                            '<td>' + esc(a.contact_phone || '—') + (a.contact_email ? '<div style="font-size:11px;color:#64748B;">' + esc(a.contact_email) + '</div>' : '') + '</td>' +
                            '<td><span class="adm-badge gray">' + esc(String(a.user_role || 'guest').toUpperCase()) + '</span></td>' +
                            '<td><span class="adm-badge ' + (st === 'notified' ? 'success' : 'amber') + '">' + esc(st.toUpperCase()) + '</span></td>' +
                            '<td style="text-align:right;white-space:nowrap;">' +
                            (waPh.length === 10 ? '<a href="https://wa.me/91' + waPh + '?text=' + encodeURIComponent('Good news! ' + (a.sku || 'Your requested saree') + ' is back in stock at DT Brand\'s.') + '" target="_blank" rel="noopener noreferrer" class="dt-btn dt-btn-emerald dt-btn-sm" style="margin-right:4px;text-decoration:none;">WhatsApp</a>' : '') +
                            (st !== 'notified' ? '<button type="button" class="dt-btn dt-btn-gold dt-btn-sm" data-sa-notify="' + Number(a.id) + '" style="margin-right:4px;">Mark Notified</button>' : '') +
                            '<button type="button" class="dt-btn dt-btn-pale dt-btn-sm" style="color:#DC2626;" data-sa-del="' + Number(a.id) + '">Delete</button></td></tr>';
                    }).join('');
                    tb.querySelectorAll('[data-sa-notify]').forEach(function (b) {
                        b.addEventListener('click', function () {
                            fetch('/api/stock_alerts.php', {
                                method: 'POST', credentials: 'same-origin',
                                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
                                body: JSON.stringify({ action: 'mark_notified', id: Number(b.getAttribute('data-sa-notify')) }),
                            })
                                .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
                                .then(function (res) {
                                    if (res.ok && res.j && res.j.success) loadAlerts();
                                    else if (typeof window.showToast === 'function') window.showToast((res.j && res.j.message) || 'Could not update alert.', 'error');
                                });
                        });
                    });
                    tb.querySelectorAll('[data-sa-del]').forEach(function (b) {
                        b.addEventListener('click', function () {
                            if (!confirm('Delete this restock alert?')) return;
                            fetch('/api/stock_alerts.php', {
                                method: 'POST', credentials: 'same-origin',
                                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
                                body: JSON.stringify({ action: 'delete', id: Number(b.getAttribute('data-sa-del')) }),
                            })
                                .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
                                .then(function (res) {
                                    if (res.ok && res.j && res.j.success) loadAlerts();
                                    else if (typeof window.showToast === 'function') window.showToast((res.j && res.j.message) || 'Could not delete alert.', 'error');
                                });
                        });
                    });
                });
            };
            var rf = document.getElementById('dtStockAlertsRefresh');
            if (rf) rf.addEventListener('click', loadAlerts);
            loadAlerts();
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(mountStockAlerts, 300); });
        else setTimeout(mountStockAlerts, 300);
    }

    // Add Delete buttons to /admin/notifications/templates cards (wired to delete_template API)
    if (String(window.location.pathname || '').indexOf('/admin/notifications/templates') === 0) {
        var mountNotifTplDeletes = function () {
            var csrf = window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || (document.querySelector('meta[name="csrf-token"]') && document.querySelector('meta[name="csrf-token"]').content) || '';
            document.querySelectorAll('button[onclick^="editTemplate("]').forEach(function (editBtn) {
                var host = editBtn.parentElement;
                if (!host || host.querySelector('[data-del-ntpl]')) return;
                var raw = editBtn.getAttribute('onclick') || '';
                var m = raw.match(/"id"\s*:\s*(\d+)/);
                if (!m) return;
                var tid = Number(m[1]);
                if (!tid) return;
                var delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = 'dt-btn dt-btn-pale dt-btn-sm';
                delBtn.setAttribute('data-del-ntpl', String(tid));
                delBtn.style.color = '#DC2626';
                delBtn.textContent = 'Delete';
                delBtn.addEventListener('click', function () {
                    if (!confirm('Delete this notification template permanently?')) return;
                    fetch('/api/notifications.php', {
                        method: 'POST', credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
                        body: JSON.stringify({ action: 'delete_template', id: tid }),
                    })
                        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
                        .then(function (res) {
                            if (res.ok && res.j && res.j.success) window.location.reload();
                            else if (typeof window.showToast === 'function') window.showToast((res.j && res.j.message) || 'Could not delete template.', 'error');
                        })
                        .catch(function () {
                            if (typeof window.showToast === 'function') window.showToast('Network error deleting template.', 'error');
                        });
                });
                host.appendChild(delBtn);
            });
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(mountNotifTplDeletes, 250); });
        else setTimeout(mountNotifTplDeletes, 250);
    }

    window.__dtHydratorModules = window.__dtHydratorModules || {};
    window.__dtHydratorModules.extended = function () { hydrateExtendedModules(); };
    window.__dtHydratorModules.extended();
})();

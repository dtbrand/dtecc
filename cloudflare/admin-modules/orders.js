/**
 * DT Brand's Admin Lazy Module: orders
 * Loaded on-demand ONLY for matching /admin/* routes.
 */
(function () {
    'use strict';
    var C = window.__dtHydratorCore;
    if (!C) return;
    var esc = C.esc, escJs = C.escJs, inr = C.inr, RUPEE_SVG = C.RUPEE_SVG, qParam = C.qParam, apiJson = C.apiJson, path = C.path;

    /* ── 4. Orders List + Subpages + View + Invoice + Packing Slip + Shipping Label ── */
    function resolveOrderFilterKey() {
        var m = path.match(/\/admin\/orders\/([a-z-]+)(?:\.php)?$/i);
        if (!m) return 'all';
        var slug = m[1].toLowerCase();
        if (
            slug === 'index' ||
            slug === 'view' ||
            slug === 'invoice' ||
            slug === 'packing-slip' ||
            slug === 'shipping-label' ||
            slug === 'create' ||
            slug === 'export' ||
            slug === 'ledger'
        ) {
            return 'all';
        }
        if (slug === 'out-for-delivery') return 'out_for_delivery';
        return slug;
    }

    function mapOrderForUi(o) {
        var items = Array.isArray(o.items) ? o.items : [];
        var qtyCount = Number(
            o.items_count ||
                items.reduce(function (s, x) {
                    return s + Number(x.quantity || 1);
                }, 0) ||
                1
        );
        var idStr = String(o.order_number || 'DTB-' + o.id);
        var st = String(o.fulfillment_status || o.status || 'processing').toLowerCase();
        if (st === 'unfulfilled') st = 'pending';
        if (st === 'dispatched') st = 'shipped';
        return {
            id: idStr,
            db_id: Number(o.id),
            date: String(o.created_at || ''),
            customer: String(o.customer_name || 'Direct Customer'),
            customer_type: String(o.channel || 'retail').toUpperCase(),
            phone: String(o.customer_phone || '+91 70463 63528'),
            email: String(o.customer_email || ''),
            items_count: qtyCount,
            item_count: qtyCount,
            items_summary: String(
                o.items_summary ||
                    (items[0] ? items[0].product_title + ' (' + qtyCount + ' pcs)' : 'Handloom Saree Consignment')
            ),
            amount: Number(o.total_amount || 0),
            payment_method: String(o.payment_method || 'UPI').toUpperCase(),
            payment: String(o.payment_method || 'UPI').toUpperCase(),
            payment_status: String(o.payment_status || 'pending').toLowerCase(),
            payment_ref: String(o.utr_reference || '—'),
            shipping: String(o.courier_name || 'Delhivery Express'),
            carrier: String(o.courier_name || 'Delhivery Express'),
            tracking: String(o.tracking_number || '-'),
            tracking_id: String(o.tracking_number || '-'),
            status: st,
            source: String(o.channel || 'Web Storefront'),
            address: {
                shipping: String(
                    o.shipping_address || [o.city, o.state, o.pincode].filter(Boolean).join(', ') || 'Surat Depot'
                ),
                billing: String(
                    o.shipping_address || [o.city, o.state, o.pincode].filter(Boolean).join(', ') || 'Surat Depot'
                ),
            },
            items: items.map(function (it) {
                return {
                    name: it.product_title || 'Handloom Saree',
                    sku: it.sku || 'DT-SR',
                    variant: 'Standard Handloom',
                    qty: Number(it.quantity || 1),
                    price: Number(it.unit_price || 0),
                    img: it.primary_image || it.image || '/assets/images/product1.webp',
                };
            }),
        };
    }

    function hydrateOrdersList() {
        var tbody = document.getElementById('ordersTableBody');
        if (!tbody) return;
        var filterKey = resolveOrderFilterKey();

        apiJson('/api/orders.php')
            .then(function (data) {
                if (!data || !data.success || !Array.isArray(data.orders)) return;
                var allMapped = data.orders.map(mapOrderForUi);
                if (window.DT_ORDERS) window.DT_ORDERS.orders = allMapped;
                window.SERVER_ORDERS = allMapped;

                var counts = {
                    all: allMapped.length,
                    pending: 0,
                    confirmed: 0,
                    processing: 0,
                    packed: 0,
                    shipped: 0,
                    out_for_delivery: 0,
                    delivered: 0,
                    cancelled: 0,
                    failed: 0,
                    returned: 0,
                    refunded: 0,
                };
                allMapped.forEach(function (o) {
                    if (Object.prototype.hasOwnProperty.call(counts, o.status)) counts[o.status]++;
                });

                // Update flow pills & KPIs
                document.querySelectorAll('.dt-flow-pill').forEach(function (pill) {
                    var st = pill.getAttribute('data-status');
                    var cEl = pill.querySelector('.dt-flow-count');
                    if (st && cEl && counts[st] !== undefined) cEl.textContent = String(counts[st]);
                });
                var pendingTotal = counts.pending + counts.processing + counts.confirmed + counts.packed;
                var inPrepTotal = counts.pending + counts.confirmed + counts.processing;
                var transitTotal = counts.shipped + counts.out_for_delivery;
                var todayStr = new Date().toISOString().slice(0, 10);
                var outToday = 0;
                var deliveredPaidVal = 0;
                var deliveredCodVal = 0;
                allMapped.forEach(function (o) {
                    if ((o.status === 'shipped' || o.status === 'out_for_delivery') && String(o.date || '').slice(0, 10) === todayStr) {
                        outToday++;
                    }
                    if (o.status === 'delivered') {
                        var ps = String(o.payment_status || '').toLowerCase();
                        if (ps === 'paid' || ps === 'captured' || ps === 'completed') deliveredPaidVal += Number(o.amount || 0);
                        else deliveredCodVal += Number(o.amount || 0);
                    }
                });
                document.querySelectorAll('.dt-master-kpi-card').forEach(function (card) {
                    var tag = (card.querySelector('.dt-kpi-tag') || {}).textContent || '';
                    var numEl = card.querySelector('.dt-kpi-main-number');
                    var pillEl = card.querySelector('.dt-kpi-trend-pill');
                    var footSpan = card.querySelector('.dt-kpi-footer span:first-child');
                    if (!numEl) return;
                    if (tag.indexOf('TOTAL') !== -1) {
                        numEl.textContent = counts.all.toLocaleString('en-IN');
                        if (pillEl) pillEl.textContent = counts.all > 0 ? 'Live D1' : 'Empty';
                        if (footSpan) footSpan.textContent = 'Active Wholesale + Retail Orders';
                    } else if (tag.indexOf('PENDING') !== -1) {
                        numEl.textContent = pendingTotal.toLocaleString('en-IN');
                        if (pillEl) pillEl.textContent = pendingTotal.toLocaleString('en-IN') + ' Action Req.';
                        if (footSpan) footSpan.textContent = inPrepTotal + ' In Prep • ' + counts.packed + ' Ready';
                    } else if (tag.indexOf('TRANSIT') !== -1) {
                        numEl.textContent = transitTotal.toLocaleString('en-IN');
                        if (pillEl) pillEl.textContent = outToday + ' Out Today';
                        if (footSpan) footSpan.textContent = transitTotal + ' In Transit';
                    } else if (tag.indexOf('DELIVERED') !== -1) {
                        numEl.textContent = counts.delivered.toLocaleString('en-IN');
                        if (footSpan) {
                            var settledStrong = footSpan.querySelector('strong');
                            var delLbl =
                                deliveredPaidVal > 0 && deliveredCodVal > 0
                                    ? '₹' + inr(deliveredPaidVal) + ' Paid • ₹' + inr(deliveredCodVal) + ' COD'
                                    : deliveredCodVal > 0
                                      ? '₹' + inr(deliveredCodVal) + ' COD Pending'
                                      : '₹' + inr(deliveredPaidVal) + ' Settled';
                            if (settledStrong) settledStrong.textContent = delLbl;
                            else footSpan.textContent = delLbl;
                        }
                    }
                });

                // Sync sidebar Orders badge & All Orders + workflow sub-item badges live from D1
                var ordSbBadge = document.getElementById('admNavOrdersBadge');
                if (ordSbBadge) ordSbBadge.textContent = counts.all.toLocaleString('en-IN');
                var ordNavItem = document.getElementById('navItem-orders');
                if (ordNavItem) ordNavItem.setAttribute('data-title', 'Orders (' + counts.all + ')');
                var subBadgeMap = [
                    ['/admin/orders/index.php', counts.all],
                    ['/admin/orders/pending.php', counts.pending],
                    ['/admin/orders/confirmed.php', counts.confirmed],
                    ['/admin/orders/processing.php', counts.processing],
                    ['/admin/orders/packed.php', counts.packed],
                    ['/admin/orders/shipped.php', counts.shipped],
                    ['/admin/orders/out-for-delivery.php', counts.out_for_delivery],
                    ['/admin/orders/delivered.php', counts.delivered],
                ];
                subBadgeMap.forEach(function (pair) {
                    var link = document.querySelector('#admSubmenu-orders a[href="' + pair[0] + '"]');
                    if (!link) return;
                    var b = link.querySelector('.adm-nav-badge');
                    if (b) {
                        b.textContent = String(pair[1]);
                    } else if (pair[1] > 0) {
                        b = document.createElement('span');
                        b.className = 'adm-nav-badge';
                        b.textContent = String(pair[1]);
                        link.appendChild(b);
                    }
                });

                var shown =
                    filterKey === 'all'
                        ? allMapped
                        : allMapped.filter(function (o) {
                              return o.status === filterKey;
                          });

                var hdrCnt = document.querySelector('.dt-title-counter-badge strong');
                if (hdrCnt) hdrCnt.textContent = shown.length.toLocaleString('en-IN');

                var countDisp = document.getElementById('ordersCountDisplay');
                if (countDisp) {
                    countDisp.textContent =
                        shown.length > 0
                            ? 'Showing 1–' + shown.length + ' of ' + shown.length + ' Orders'
                            : 'Showing 0 Orders';
                }

                if (shown.length === 0) {
                    tbody.innerHTML =
                        '<tr><td colspan="11" style="text-align:center; padding:32px; color:#64748B;">No orders found in this queue.</td></tr>';
                    return;
                }

                tbody.innerHTML = shown
                    .map(function (o) {
                        var idAttr = esc(o.id);
                        var idJs = escJs(o.id);
                        return (
                            '<tr class="dt-order-row" data-id="' +
                            idAttr +
                            '" data-customer="' +
                            esc(o.customer) +
                            '" data-phone="' +
                            esc(o.phone) +
                            '" data-status="' +
                            esc(o.status) +
                            '" data-payment="' +
                            esc(o.payment_status) +
                            '">' +
                            '  <td class="col-check" style="text-align:center;"><input type="checkbox" class="dt-checkbox dt-order-check" onchange="window.DT_BULK_ACTIONS && window.DT_BULK_ACTIONS.onRowCheckChange(this)"></td>' +
                            '  <td class="col-id"><div style="display:flex; align-items:center; gap:4px;"><button type="button" class="dt-expand-btn" onclick="window.DT_ORDER_VIEW && window.DT_ORDER_VIEW.toggleRowDetails(\'' +
                            idJs +
                            '\', this)" style="background:none; border:none; padding:0; cursor:pointer; color:#64748B; display:flex; align-items:center;"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></button><a href="/admin/orders/view.php?id=' +
                            encodeURIComponent(o.id) +
                            '" class="dt-order-id-link">' +
                            idAttr +
                            '</a></div></td>' +
                            '  <td class="col-date" style="white-space:nowrap; font-size:11px; color:#64748B;">' +
                            esc((o.date || '').slice(0, 16)) +
                            '</td>' +
                            '  <td class="col-customer"><div class="dt-customer-cell"><span class="dt-customer-name">' +
                            esc(o.customer) +
                            '</span><span class="dt-customer-phone">' +
                            esc(o.phone) +
                            '</span></div></td>' +
                            '  <td class="col-items"><span class="dt-items-pill">' +
                            o.items_count +
                            '</span></td>' +
                            '  <td class="col-amount"><div class="dt-amount-cell">' +
                            RUPEE_SVG +
                            '<span>' +
                            inr(o.amount) +
                            '</span></div></td>' +
                            '  <td class="col-payment"><div style="display:flex; flex-direction:column; gap:1px;"><span class="dt-pay-badge ' +
                            esc(o.payment_status) +
                            '">' +
                            esc(o.payment_status.toUpperCase()) +
                            '</span><span style="font-size:9.5px; color:#64748B;">' +
                            esc(o.payment) +
                            '</span></div></td>' +
                            '  <td class="col-shipping"><div style="display:flex; flex-direction:column; gap:1px;"><span style="font-weight:700; font-size:10.5px; color:#334155;">' +
                            esc(o.shipping) +
                            '</span><span style="font-size:9.5px; color:#64748B; font-family:monospace;">' +
                            esc(o.tracking) +
                            '</span></div></td>' +
                            '  <td class="col-status"><span id="statusBadge_' +
                            idAttr +
                            '" class="dt-status-badge ' +
                            esc(o.status) +
                            '"><span class="dt-status-dot"></span><span>' +
                            esc(
                                o.status
                                    .replace(/_/g, ' ')
                                    .replace(/\b\w/g, function (ch) {
                                        return ch.toUpperCase();
                                    })
                            ) +
                            '</span></span></td>' +
                            '  <td class="col-source"><span class="dt-kpi-badge up" style="font-size:9px; font-weight:800; letter-spacing:0.04em; text-transform:uppercase; padding:2px 6px; border-radius:99px; ' +
                            (String(o.source || '').toLowerCase() === 'wholesale'
                                ? 'background:#FAF5E8; border:1px solid #C5A859; color:#6F5218;'
                                : String(o.source || '').toLowerCase() === 'reseller'
                                  ? 'background:#EFF6FF; border:1px solid #93C5FD; color:#1D4ED8;'
                                  : 'background:#F8FAFC; border:1px solid #E2E8F0; color:#475569;') +
                            '">' +
                            esc(o.source) +
                            '</span></td>' +
                            '  <td class="col-actions" style="text-align:right;"><div class="dt-row-actions" style="justify-content:flex-end; gap:3px;">' +
                            '    <button type="button" class="dt-action-btn view" onclick="window.DT_ORDER_VIEW && window.DT_ORDER_VIEW.openDrawer(\'' +
                            idJs +
                            '\')" title="Quick View"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg></button>' +
                            '    <button type="button" class="dt-action-btn edit" onclick="window.DT_ORDER_STATUS && window.DT_ORDER_STATUS.openStatusModal(\'' +
                            idJs +
                            "', '" +
                            escJs(o.status) +
                            '\')" title="Update Status"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>' +
                            '    <button type="button" class="dt-action-btn invoice" onclick="window.DT_ORDER_VIEW && window.DT_ORDER_VIEW.openInvoiceModal(\'' +
                            idJs +
                            '\')" title="Invoice"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg></button>' +
                            '    <button type="button" class="dt-action-btn danger" onclick="window.DT_ORDER_STATUS && window.DT_ORDER_STATUS.openDeleteModal(\'' +
                            idJs +
                            '\')" title="Delete Order"><svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>' +
                            '  </div></td>' +
                            '</tr>' +
                            '<tr id="detailsRow_' +
                            idAttr +
                            '" class="dt-details-row" style="display:none; background:#FAF8F4;"><td colspan="11" style="padding:10px 14px;">' +
                            '  <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; background:#fff; border:1px solid #E2DFD7; border-radius:6px; padding:10px 12px;">' +
                            '    <div><strong>' +
                            esc(o.items_summary) +
                            '</strong> • ' +
                            RUPEE_SVG +
                            inr(o.amount) +
                            '</div>' +
                            '    <div style="display:flex; gap:8px;"><a href="/admin/orders/view.php?id=' +
                            encodeURIComponent(o.id) +
                            '" class="dt-btn dt-btn-pale" style="height:26px; font-size:10px; padding:0 8px;">Full Details</a><a href="/admin/orders/invoice.php?id=' +
                            encodeURIComponent(o.id) +
                            '" class="dt-btn dt-btn-emerald" style="height:26px; font-size:10px; padding:0 8px;">Tax Invoice</a></div>' +
                            '  </div></td></tr>'
                        );
                    })
                    .join('');

                var bulkGrp = document.querySelector('#ordersBulkBar .dt-bulk-actions-group');
                if (bulkGrp && !document.getElementById('dtOrdersBulkCsvBtn')) {
                    var bCsv = document.createElement('button');
                    bCsv.type = 'button';
                    bCsv.id = 'dtOrdersBulkCsvBtn';
                    bCsv.className = 'dt-btn dt-btn-pale dt-btn-sm';
                    bCsv.textContent = 'Export CSV';
                    bCsv.addEventListener('click', function () {
                        var checkedIds = Array.from(
                            document.querySelectorAll('#ordersTableBody input[type="checkbox"]:checked')
                        )
                            .map(function (c) { return String(c.value || '').trim(); })
                            .filter(Boolean);
                        var src = checkedIds.length
                            ? allMapped.filter(function (o) {
                                  return checkedIds.indexOf(o.id) !== -1 || checkedIds.indexOf(String(o.db_id)) !== -1;
                              })
                            : allMapped;
                        var escCsv = function (v) {
                            var s = String(v == null ? '' : v);
                            if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
                            return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
                        };
                        var hdr = ['Order ID', 'Date', 'Customer', 'Phone', 'Channel', 'Items', 'Amount', 'Payment Method', 'Payment Status', 'Fulfillment', 'Courier', 'Tracking'];
                        var lines = [hdr.map(escCsv).join(',')].concat(
                            src.map(function (o) {
                                return [o.id, o.date, o.customer, o.phone, o.source, o.items_count, o.amount, o.payment, o.payment_status, o.status, o.shipping, o.tracking].map(escCsv).join(',');
                            })
                        );
                        var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
                        var a = document.createElement('a');
                        a.href = URL.createObjectURL(blob);
                        a.download = checkedIds.length ? 'dt-orders-selected.csv' : 'dt-orders-export.csv';
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                        if (typeof window.showToast === 'function') window.showToast('Exported ' + src.length + ' order(s) to CSV.', 'success');
                    });
                    bulkGrp.appendChild(bCsv);
                }
            })
            .catch(function (err) {
                if (typeof console !== 'undefined' && console.warn) console.warn('[DT Admin Orders]', (err && err.message) || err);
            });
    }

    function hydrateOrderDetailAndDocs(forceFresh) {
        var isView = path.indexOf('/admin/orders/view') === 0;
        var isInvoice = path.indexOf('/admin/orders/invoice') === 0;
        var isPack = path.indexOf('/admin/orders/packing-slip') === 0;
        var isLabel = path.indexOf('/admin/orders/shipping-label') === 0;
        if (!isView && !isInvoice && !isPack && !isLabel) return;

        var idKey = qParam('id') || qParam('order_id') || '';
        if (!idKey && window.DT_DASH && Array.isArray(window.DT_DASH.orders) && window.DT_DASH.orders[0]) {
            idKey = window.DT_DASH.orders[0].id;
        }
        if (!idKey) return;

        var detailsUrl = '/api/orders.php?action=details&id=' + encodeURIComponent(idKey) + (forceFresh ? '&fresh=1&_ts=' + Date.now() : '');
        apiJson(detailsUrl)
            .then(function (data) {
                if (!data || !data.success || !data.order) {
                    if (isView) {
                        var nf = document.getElementById('dtOrderViewNotFound');
                        var sh = document.getElementById('dtOrderViewShell');
                        var em = document.getElementById('dtOrderViewErrMsg');
                        if (sh) sh.style.display = 'none';
                        if (nf) nf.style.display = 'block';
                        if (em) em.textContent = (data && data.message) || 'Order "' + idKey + '" was not found or was cancelled/removed.';
                    }
                    return;
                }
                var o = data.order;
                var ordNum = o.order_number || 'DT-ORD-' + o.id;
                var st = String(o.fulfillment_status || 'processing').toLowerCase();
                var paySt = String(o.payment_status || 'pending').toLowerCase();
                var custName = o.customer_name || 'Direct Customer';
                var phone = o.customer_phone || '+91 70463 63528';
                var cleanPhone = phone.replace(/[^0-9]/g, '');
                var addrLine =
                    o.shipping_address ||
                    [o.city, o.state, o.pincode].filter(Boolean).join(', ') ||
                    'Surat Central Depot';
                var items = Array.isArray(o.items) ? o.items : [];
                var qtySum =
                    items.reduce(function (s, it) {
                        return s + Number(it.quantity || 1);
                    }, 0) || 1;

                if (isView) {
                    var h1 = document.querySelector('.dt-orders-title span');
                    if (h1) h1.textContent = 'Order #' + ordNum;
                    var badge = document.querySelector('.dt-orders-title .dt-status-badge') || document.getElementById('viewPageStatusBadge');
                    if (badge) {
                        badge.className = 'dt-status-badge ' + esc(st);
                        badge.setAttribute('data-order-id', ordNum);
                        badge.innerHTML =
                            '<span class="dt-status-dot"></span><span>' +
                            esc(st.replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); })) +
                            '</span>';
                    }
                    var stepper = document.getElementById('dtOrderViewStepper');
                    if (stepper) {
                        var orderSteps = ['pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivered'];
                        var curStep = st === 'unfulfilled' ? 'pending' : st === 'dispatched' || st === 'out_for_delivery' ? 'shipped' : st;
                        var curIdx = orderSteps.indexOf(curStep);
                        stepper.querySelectorAll('.dt-ov-step').forEach(function (stepEl, idx) {
                            stepEl.classList.remove('is-done', 'is-active');
                            if (curIdx >= 0 && idx < curIdx) stepEl.classList.add('is-done');
                            else if (idx === curIdx) stepEl.classList.add('is-active');
                        });
                    }
                    var sub = document.querySelector('.dt-orders-subtitle');
                    if (sub) {
                        sub.textContent =
                            'Placed ' +
                            (o.created_at || '') +
                            ' • ' +
                            qtySum +
                            ' pcs • ' +
                            String(o.channel || 'retail').toUpperCase();
                        if (!document.getElementById('dtCopyOrderIdBtn')) {
                            var cBtn = document.createElement('button');
                            cBtn.type = 'button';
                            cBtn.id = 'dtCopyOrderIdBtn';
                            cBtn.className = 'dt-btn dt-btn-pale dt-btn-sm';
                            cBtn.style.cssText = 'margin-left:10px;vertical-align:middle;font-size:11px;padding:3px 9px;';
                            cBtn.textContent = 'Copy Order ID';
                            cBtn.addEventListener('click', function () {
                                var txt = String(ordNum || '');
                                if (!txt) return;
                                if (navigator.clipboard && navigator.clipboard.writeText) {
                                    navigator.clipboard.writeText(txt).then(function () {
                                        if (typeof window.showToast === 'function') window.showToast('Copied ' + txt, 'success');
                                    }).catch(function () {});
                                } else if (typeof window.showToast === 'function') {
                                    window.showToast(txt, 'info');
                                }
                            });
                            sub.appendChild(cBtn);
                        }
                    }

                    // Links in header & cards
                    document.querySelectorAll('a[href*="/admin/orders/invoice.php"]').forEach(function (a) {
                        a.href = '/admin/orders/invoice.php?id=' + encodeURIComponent(ordNum);
                    });
                    document.querySelectorAll('a[href*="/admin/orders/packing-slip.php"]').forEach(function (a) {
                        a.href = '/admin/orders/packing-slip.php?id=' + encodeURIComponent(ordNum);
                    });
                    document.querySelectorAll('a[href*="/admin/orders/shipping-label.php"]').forEach(function (a) {
                        a.href = '/admin/orders/shipping-label.php?id=' + encodeURIComponent(ordNum);
                    });
                    document.querySelectorAll('[onclick*="openStatusModal"]').forEach(function (btn) {
                        btn.setAttribute(
                            'onclick',
                            "window.DT_ORDER_STATUS.openStatusModal('" + escJs(ordNum) + "', '" + escJs(st) + "')"
                        );
                    });
                    document.querySelectorAll('[onclick*="openAddressEditModal"]').forEach(function (btn) {
                        btn.setAttribute(
                            'onclick',
                            "window.DT_ORDER_VIEW.openAddressEditModal('" + escJs(ordNum) + "')"
                        );
                    });

                    // Items table
                    var itemTbody = document.querySelector('.dt-item-table tbody');
                    if (itemTbody) {
                        itemTbody.innerHTML = items
                            .map(function (it) {
                                return (
                                    '<tr>' +
                                    '<td><div class="dt-item-prod-cell">' +
                                    '<img src="' +
                                    esc(it.primary_image || it.image || '/assets/images/product1.webp') +
                                    '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\'" class="dt-item-img">' +
                                    '<div class="dt-item-meta">' +
                                    '<a href="/admin/products/view.php?id=' +
                                    Number(it.product_id || 1) +
                                    '" class="dt-item-name">' +
                                    esc(it.product_title) +
                                    '</a>' +
                                    '<span class="dt-item-sku">SKU: ' +
                                    esc(it.sku || 'DT-SR') +
                                    '</span>' +
                                    '</div></div></td>' +
                                    '<td><span class="dt-item-variant-pill">' +
                                    esc([it.variant_color, it.variant_size].filter(Boolean).join(' / ') || 'Standard') +
                                    '</span></td>' +
                                    '<td>' +
                                    RUPEE_SVG +
                                    inr(it.unit_price) +
                                    '</td>' +
                                    '<td><strong>' +
                                    Number(it.quantity || 1) +
                                    '</strong></td>' +
                                    '<td style="text-align:right; font-weight:800;">' +
                                    RUPEE_SVG +
                                    inr(it.total_price) +
                                    '</td>' +
                                    '</tr>'
                                );
                            })
                            .join('');
                    }

                    // Financial summary (full reconciled D1 breakdown)
                    var sumTable = document.querySelector('.dt-summary-table');
                    if (sumTable) {
                        var sSub = Number(o.subtotal || 0);
                        var sDisc = Number(o.discount || 0);
                        var sWal = Number(o.wallet_discount || 0);
                        var sShip = Number(o.shipping_fee || 0);
                        var sCod = Number(o.cod_fee || 0);
                        var sOther = Number(o.other_charges || 0);
                        var sGstRate = Number(o.gst_rate != null ? o.gst_rate : 5);
                        var sGstMode = String(o.gst_mode || 'inclusive').toLowerCase() === 'exclusive' ? 'exclusive' : 'inclusive';
                        var sNet = Math.max(0, sSub - sDisc - sWal);
                        var sTax = Number(o.gst_amount || 0);
                        var sTaxable = Number(o.taxable_amount || 0);
                        if (sTax <= 0 && sGstRate > 0 && sNet > 0) {
                            sTaxable = sGstMode === 'inclusive' ? Math.round((sNet / (1 + sGstRate / 100)) * 100) / 100 : sNet;
                            sTax = sGstMode === 'inclusive' ? Math.round((sNet - sTaxable) * 100) / 100 : Math.round(sNet * (sGstRate / 100) * 100) / 100;
                        } else if (sTaxable <= 0 && sNet > 0) {
                            sTaxable = sGstMode === 'inclusive' ? Math.round((sNet - sTax) * 100) / 100 : sNet;
                        }
                        var sStLower = String(o.state || o.shipping_state || '').toLowerCase();
                        var sIntra = !sStLower || sStLower.indexOf('gujarat') !== -1 || sStLower.indexOf('24') !== -1;
                        var sCgst = Number(o.cgst_amount || (sIntra ? Math.round((sTax / 2) * 100) / 100 : 0));
                        var sSgst = Number(o.sgst_amount || (sIntra ? Math.round((sTax - sCgst) * 100) / 100 : 0));
                        var sIgst = Number(o.igst_amount || (sIntra ? 0 : sTax));
                        var sumRows = [
                            '<tr><td>Items Subtotal</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sSub) + '</td></tr>',
                        ];
                        if (sDisc > 0) sumRows.push('<tr><td style="color:#15803D;">Coupon Discount</td><td class="dt-sum-val" style="color:#15803D;">-' + RUPEE_SVG + inr(sDisc) + '</td></tr>');
                        if (sWal > 0) sumRows.push('<tr><td style="color:#15803D;">Wallet / Coins</td><td class="dt-sum-val" style="color:#15803D;">-' + RUPEE_SVG + inr(sWal) + '</td></tr>');
                        if (sTax > 0) {
                            sumRows.push('<tr><td>Taxable Value</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sTaxable) + '</td></tr>');
                            if (sIntra) {
                                sumRows.push('<tr><td>CGST (' + (sGstRate / 2) + '%' + (sGstMode === 'inclusive' ? ' incl.' : '') + ')</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sCgst) + '</td></tr>');
                                sumRows.push('<tr><td>SGST (' + (sGstRate / 2) + '%' + (sGstMode === 'inclusive' ? ' incl.' : '') + ')</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sSgst) + '</td></tr>');
                            } else {
                                sumRows.push('<tr><td>IGST (' + sGstRate + '%' + (sGstMode === 'inclusive' ? ' incl.' : '') + ')</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sIgst) + '</td></tr>');
                            }
                        }
                        sumRows.push('<tr><td>Shipping</td><td class="dt-sum-val">' + (sShip > 0 ? RUPEE_SVG + inr(sShip) : 'FREE (Surat Factory)') + '</td></tr>');
                        if (sCod > 0) sumRows.push('<tr><td>COD Handling Fee</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sCod) + '</td></tr>');
                        if (sOther > 0) sumRows.push('<tr><td>Other Charges</td><td class="dt-sum-val">' + RUPEE_SVG + inr(sOther) + '</td></tr>');
                        sumRows.push('<tr class="total"><td><strong>Grand Total</strong></td><td class="dt-sum-val"><strong>' + RUPEE_SVG + inr(o.total_amount) + '</strong></td></tr>');
                        sumTable.innerHTML = '<tbody>' + sumRows.join('') + '</tbody>';
                        var sumCard = sumTable.closest('.dt-detail-card');
                        var payPill = sumCard ? sumCard.querySelector('.dt-pay-badge') : null;
                        if (payPill) {
                            payPill.className = 'dt-pay-badge ' + esc(paySt);
                            payPill.textContent = paySt.toUpperCase();
                        }
                    }

                    // Addresses (separate Customer SHIP TO vs Reseller BILL TO!)
                    var shipRecName = o.shipping_name || custName;
                    var shipRecPhone = o.shipping_phone || phone;
                    var shipAddrLine = o.shipping_address_full || addrLine;
                    var billRecName = o.billing_name || (o.is_reseller_dropship ? o.billing_firm : '') || custName;
                    var billRecFirm = o.billing_firm && o.billing_firm.toLowerCase() !== billRecName.toLowerCase() ? o.billing_firm : '';
                    var billRecPhone = o.billing_phone || (o.is_reseller_dropship ? '' : phone);
                    var billAddrLine = o.billing_address || shipAddrLine;
                    var sRec = document.getElementById('shippingRecipientText');
                    if (sRec) sRec.textContent = shipRecName;
                    var sPh = document.getElementById('shippingPhoneText');
                    if (sPh) sPh.textContent = 'TEL: ' + shipRecPhone;
                    var sAddr = document.getElementById('shippingAddressDisplay');
                    if (sAddr) sAddr.textContent = shipAddrLine;
                    var bFirm = document.getElementById('billingFirmText');
                    if (bFirm) bFirm.textContent = billRecName + (billRecFirm ? ' (' + billRecFirm + ')' : '');
                    var bGst = document.getElementById('billingGstinText');
                    if (bGst)
                        bGst.innerHTML =
                            (o.is_reseller_dropship && billRecPhone ? 'TEL: ' + esc(billRecPhone) + ' &bull; ' : '') +
                            'GSTIN: <span style="color:#8A681F; font-weight:800; font-family:monospace;">' +
                            esc(o.billing_gstin || o.customer_gstin || 'Unregistered') +
                            '</span>';
                    var bAddr = document.getElementById('billingAddressDisplay');
                    if (bAddr) bAddr.textContent = billAddrLine;

                    // Live Order Lifecycle Panels: Cancel Reason, Return & Exchange RMAs, Linked Support Tickets & Audit Trail
                    var lcMount = document.getElementById('dtAdminOrderLifecyclePanels');
                    if (!lcMount) {
                        var mainHost =
                            document.querySelector('.dt-order-view-main') ||
                            (document.querySelector('.dt-item-table') &&
                                document.querySelector('.dt-item-table').closest('.dt-detail-card') &&
                                document.querySelector('.dt-item-table').closest('.dt-detail-card').parentElement);
                        if (mainHost) {
                            lcMount = document.createElement('div');
                            lcMount.id = 'dtAdminOrderLifecyclePanels';
                            lcMount.style.cssText = 'display:flex;flex-direction:column;gap:14px;margin-top:14px;';
                            mainHost.appendChild(lcMount);
                        }
                    }
                    if (lcMount) {
                        var lcHtml = [];
                        if (st === 'cancelled' && o.cancelled_reason) {
                            lcHtml.push(
                                '<div style="padding:12px 14px;border-radius:12px;background:#FEF2F2;border:1.5px solid #FCA5A5;color:#991B1B;">' +
                                    '<div style="font-weight:800;font-size:12px;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:3px;">Order Cancelled</div>' +
                                    '<div style="font-size:13px;"><strong>Reason:</strong> ' +
                                    esc(o.cancelled_reason) +
                                    (o.cancelled_at ? ' &bull; <span style="opacity:0.8;">' + esc(String(o.cancelled_at).slice(0, 16)) + '</span>' : '') +
                                    '</div></div>'
                            );
                        }
                        var oReturns = Array.isArray(o.returns) ? o.returns : [];
                        if (oReturns.length > 0) {
                            lcHtml.push(
                                '<div style="padding:14px;border-radius:12px;background:#ECFDF5;border:1.5px solid #6EE7B7;">' +
                                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">' +
                                    '<strong style="font-size:13px;color:#065F46;">Return &amp; Exchange Requests (' +
                                    oReturns.length +
                                    ')</strong>' +
                                    '<a href="/admin/orders/returns.php" style="font-size:12px;font-weight:800;color:#047857;text-decoration:none;">Manage RMAs &rarr;</a></div>' +
                                    oReturns
                                        .map(function (r) {
                                            var evArr = Array.isArray(r.evidence) ? r.evidence : [];
                                            var evPhotos = evArr.filter(function (x) { return x && x.slot !== 'unboxing_video'; });
                                            var evVids = evArr.filter(function (x) { return x && x.slot === 'unboxing_video'; });
                                            var evHtml = '';
                                            if (evPhotos.length > 0 || evVids.length > 0) {
                                                evHtml = '<div style="margin-top:8px;padding-top:8px;border-top:1px dashed #A7F3D0;">';
                                                if (evPhotos.length > 0) {
                                                    evHtml += '<div style="font-size:11px;font-weight:800;color:#065F46;text-transform:uppercase;margin-bottom:6px;">Uploaded Photos (' + evPhotos.length + ')</div>' +
                                                        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin-bottom:8px;">' +
                                                        evPhotos.map(function (p) {
                                                            return '<a href="' + esc(p.url || '') + '" target="_blank" rel="noopener noreferrer" style="display:block;border:1px solid #A7F3D0;border-radius:8px;overflow:hidden;text-decoration:none;background:#F8FAFC;">' +
                                                                '<img src="' + esc(p.url || '') + '" alt="' + esc(p.label || p.slot) + '" style="width:100%;aspect-ratio:4/3;object-fit:cover;display:block;" loading="lazy">' +
                                                                '<div style="padding:4px 6px;font-size:10.5px;font-weight:700;color:#065F46;background:#ECFDF5;">' + esc(p.label || p.slot) + '</div></a>';
                                                        }).join('') + '</div>';
                                                }
                                                if (evVids.length > 0) {
                                                    evHtml += '<div style="font-size:11px;font-weight:800;color:#065F46;text-transform:uppercase;margin-bottom:5px;">Opening / Unboxing Video</div>' +
                                                        evVids.map(function (v) {
                                                            return '<video controls playsinline preload="metadata" src="' + esc(v.url || '') + '" style="width:100%;max-height:280px;border-radius:9px;background:#0f0d0a;border:1px solid #6EE7B7;display:block;"></video>' +
                                                                '<div style="margin-top:4px;font-size:11px;color:#475569;">' + esc(v.label || 'Opening Video') +
                                                                ' &bull; <a href="' + esc(v.url || '') + '" target="_blank" rel="noopener noreferrer" style="color:#047857;font-weight:700;">Open Full Video &rarr;</a></div>';
                                                        }).join('');
                                                }
                                                evHtml += '</div>';
                                            }
                                            return (
                                                '<div style="background:#FFFFFF;border:1px solid #A7F3D0;border-radius:8px;padding:10px 12px;margin-top:6px;font-size:12.5px;">' +
                                                '<strong>RMA-' +
                                                (1000 + Number(r.id || 0)) +
                                                '</strong> &bull; <span style="text-transform:uppercase;font-weight:800;color:#065F46;">' +
                                                esc(r.status || 'requested') +
                                                '</span>' +
                                                (evArr.length > 0 ? ' &bull; <span style="font-size:11px;font-weight:800;color:#047857;background:#D1FAE5;padding:1px 6px;border-radius:999px;">' + evPhotos.length + 'P + ' + evVids.length + 'V Proofs</span>' : '') +
                                                '<div style="color:#334155;margin-top:3px;">' +
                                                esc(r.reason || '') +
                                                '</div>' + evHtml + '</div>'
                                            );
                                        })
                                        .join('') +
                                    '</div>'
                            );
                        }
                        var oTickets = Array.isArray(o.support_tickets) ? o.support_tickets : [];
                        if (oTickets.length > 0) {
                            lcHtml.push(
                                '<div style="padding:14px;border-radius:12px;background:#EFF6FF;border:1.5px solid #93C5FD;">' +
                                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">' +
                                    '<strong style="font-size:13px;color:#1E40AF;">Linked Support Tickets (' +
                                    oTickets.length +
                                    ')</strong>' +
                                    '<a href="/admin/customers/support.php" style="font-size:12px;font-weight:800;color:#1D4ED8;text-decoration:none;">Open Support Desk &rarr;</a></div>' +
                                    oTickets
                                        .map(function (t) {
                                            return (
                                                '<div style="background:#FFFFFF;border:1px solid #BFDBFE;border-radius:8px;padding:8px 10px;margin-top:6px;font-size:12.5px;">' +
                                                '<strong>#' +
                                                esc(t.ticket_code || 'TCK-' + t.id) +
                                                '</strong> &bull; ' +
                                                esc(t.category || 'Query') +
                                                ' &bull; <span style="font-weight:800;color:#1E40AF;">' +
                                                esc(t.status || 'In Progress') +
                                                '</span> (' +
                                                Number(t.message_count || 1) +
                                                ' msgs)<div style="color:#334155;margin-top:2px;">' +
                                                esc(t.message || '') +
                                                '</div>' +
                                                (t.admin_reply
                                                    ? '<div style="margin-top:3px;color:#166534;font-size:11.5px;">Reply: ' +
                                                      esc(t.admin_reply) +
                                                      '</div>'
                                                    : '') +
                                                '</div>'
                                            );
                                        })
                                        .join('') +
                                    '</div>'
                            );
                        }
                        var oAudit = Array.isArray(o.audit_logs) ? o.audit_logs : [];
                        if (oAudit.length > 0) {
                            lcHtml.push(
                                '<div style="padding:14px;border-radius:12px;background:#FFFDF8;border:1px solid #E8DCC0;">' +
                                    '<strong style="font-size:13px;color:#7C5C19;display:block;margin-bottom:8px;">Shipping &amp; Status Audit Timeline</strong>' +
                                    oAudit
                                        .slice(0, 8)
                                        .map(function (ev) {
                                            return (
                                                '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px dashed #EAE5D9;font-size:12px;">' +
                                                '<div><strong style="text-transform:uppercase;color:#1F2937;">' +
                                                esc(String(ev.event_type || '').replace(/_/g, ' ')) +
                                                '</strong> &mdash; ' +
                                                esc(ev.details || ev.carrier || '') +
                                                '</div>' +
                                                '<span style="color:#64748B;white-space:nowrap;">' +
                                                esc(String(ev.created_at || '').slice(0, 16)) +
                                                '</span></div>'
                                            );
                                        })
                                        .join('') +
                                    '</div>'
                            );
                        }
                        lcMount.innerHTML = lcHtml.join('');
                    }

                    // Sidebar customer/shipping/payment cards
                    document.querySelectorAll('.dt-detail-card').forEach(function (card) {
                        var title = (card.querySelector('.dt-detail-card-title') || {}).textContent || '';
                        if (title.indexOf('Customer') !== -1) {
                            var badgeUp = card.querySelector('.dt-kpi-badge');
                            if (badgeUp) badgeUp.textContent = String(o.customer_type || 'Retail').toUpperCase();
                            var body = card.querySelector('.dt-detail-card-body');
                            if (body) {
                                var waHref =
                                    'https://wa.me/' + (cleanPhone.length === 10 ? '91' + cleanPhone : cleanPhone);
                                body.innerHTML =
                                    '<div style="font-weight:800; color:#181512; font-size:13.5px;">' +
                                    esc(custName) +
                                    '</div>' +
                                    '<div style="font-size:12px; color:#475569; font-weight:600;">' +
                                    esc(phone) +
                                    '</div>' +
                                    (o.customer_email
                                        ? '<div style="font-size:11.5px; color:#64748B;">' +
                                          esc(o.customer_email) +
                                          '</div>'
                                        : '') +
                                    '<div style="font-size:11px; color:#8A681F; font-weight:700;">' +
                                    Number(o.customer_orders_count || 1) +
                                    ' Order(s) in History</div>' +
                                    '<div style="display:flex; gap:8px; margin-top:4px;">' +
                                    '  <a href="' +
                                    esc(waHref) +
                                    '" target="_blank" rel="noopener noreferrer" class="dt-btn dt-btn-emerald" style="flex:1; height:30px; font-size:11px; justify-content:center;">WhatsApp</a>' +
                                    '  <a href="/admin/orders/ledger.php?id=' +
                                    encodeURIComponent(ordNum) +
                                    '" class="dt-btn dt-btn-pale" style="flex:1; height:30px; font-size:11px; justify-content:center;">Ledger</a>' +
                                    '</div>';
                            }
                        } else if (title.indexOf('Shipping') !== -1 || title.indexOf('Logistics') !== -1) {
                            var cBadge = card.querySelector('.dt-kpi-badge');
                            if (cBadge) cBadge.textContent = o.courier_name || 'Delhivery Express';
                            var bodyS = card.querySelector('.dt-detail-card-body');
                            if (bodyS) {
                                var awb = o.tracking_number || 'Pending Dispatch';
                                bodyS.innerHTML =
                                    '<div><strong>Courier:</strong> ' +
                                    esc(o.courier_name || 'Delhivery Express') +
                                    '</div>' +
                                    '<div style="display:flex; align-items:center; justify-content:space-between;"><span><strong>AWB:</strong> <code style="font-weight:800; color:#1D4ED8;">' +
                                    esc(awb) +
                                    '</code></span>' +
                                    '<button type="button" class="dt-copy-btn" style="position:static;" onclick="window.DT_ORDERS && window.DT_ORDERS.copyText(\'' +
                                    escJs(awb) +
                                    "','Tracking ID')\">Copy</button></div>" +
                                    '<div style="display:flex; gap:8px; margin-top:4px;">' +
                                    '<a href="/admin/orders/shipping-label.php?id=' +
                                    encodeURIComponent(ordNum) +
                                    '" class="dt-btn dt-btn-pale" style="flex:1; height:28px; font-size:11px; justify-content:center;">Label</a>' +
                                    '<a href="/admin/orders/packing-slip.php?id=' +
                                    encodeURIComponent(ordNum) +
                                    '" class="dt-btn dt-btn-pale" style="flex:1; height:28px; font-size:11px; justify-content:center;">Packing Slip</a>' +
                                    '</div>';
                            }
                        } else if (title.indexOf('Payment') !== -1) {
                            var payMethodRaw = String(o.payment_method || 'UPI').toLowerCase();
                            var isUpiDirect = ['direct_upi', 'upi_direct', 'upi'].indexOf(payMethodRaw) !== -1;
                            var pr = o.payment_review && typeof o.payment_review === 'object' ? o.payment_review : null;
                            var ptx = o.payment_tx && typeof o.payment_tx === 'object' ? o.payment_tx : null;
                            var txId = Number((pr && pr.transaction_id) || (ptx && ptx.id) || 0);
                            var utrVal = String((pr && pr.utr_reference) || o.utr_reference || (ptx && ptx.utr_reference) || '').trim();
                            var gwRef = String(o.gateway_payment_id || (ptx && ptx.gateway_payment_id) || '').trim();
                            var revSt = String((pr && pr.review_status) || (paySt === 'paid' ? 'confirmed' : utrVal ? 'under_review' : 'awaiting_utr')).toLowerCase();
                            var isPaid = paySt === 'paid' || paySt === 'captured' || Boolean(pr && pr.verified);
                            var isRefunded = paySt === 'refunded' || paySt === 'partially_refunded';
                            var moneyExact = function (v) {
                                return Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                            };
                            var toPaise = function (v) {
                                var m = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(v == null ? '' : v).trim());
                                return m ? Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')) : 0;
                            };
                            var pBadge = card.querySelector('.dt-pay-badge');
                            if (pBadge) {
                                var bCls = isPaid ? 'paid' : isRefunded ? 'refunded' : revSt === 'rejected' ? 'failed' : 'pending';
                                pBadge.className = 'dt-pay-badge ' + esc(bCls);
                                pBadge.textContent = isPaid ? 'PAID' : isRefunded ? paySt.toUpperCase() : revSt === 'rejected' ? 'CORRECTION REQ.' : paySt.toUpperCase();
                            }
                            var revMeta = {
                                confirmed: { label: 'Bank Credit Verified', bg: '#DCFCE7', fg: '#166534', bd: '#86EFAC' },
                                under_review: { label: 'UTR Under Review', bg: '#FEF3C7', fg: '#92400E', bd: '#FCD34D' },
                                awaiting_utr: { label: 'Awaiting Customer UTR', bg: '#F1F5F9', fg: '#334155', bd: '#CBD5E1' },
                                rejected: { label: 'Correction Requested', bg: '#FEE2E2', fg: '#991B1B', bd: '#FCA5A5' },
                                hold: { label: 'On Hold — Check Order', bg: '#FEE2E2', fg: '#991B1B', bd: '#FCA5A5' },
                            };
                            var bodyP = card.querySelector('.dt-detail-card-body');
                            if (bodyP) {
                                var pRows = [];
                                pRows.push('<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;"><span><strong>Method:</strong></span><span style="font-weight:800;color:#181512;">' + esc(String(o.payment_method || 'UPI').toUpperCase()) + '</span></div>');
                                if (isUpiDirect && !isRefunded) {
                                    var rm = revMeta[revSt] || revMeta.awaiting_utr;
                                    pRows.push('<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;"><span><strong>Status:</strong></span><span style="font-size:10.5px;font-weight:800;padding:2px 8px;border-radius:999px;background:' + rm.bg + ';color:' + rm.fg + ';border:1px solid ' + rm.bd + ';">' + esc(rm.label) + '</span></div>');
                                }
                                pRows.push(
                                    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;">' +
                                        '<span><strong>UTR / Ref:</strong> <code style="color:#8A681F;font-weight:800;font-size:12px;">' + esc(utrVal || '—') + '</code></span>' +
                                        (utrVal
                                            ? '<button type="button" id="dtCopyUtrBtn" class="dt-copy-btn" style="position:static;padding:2px 8px;font-size:10.5px;cursor:pointer;">Copy</button>'
                                            : '') +
                                    '</div>'
                                );
                                if (gwRef && gwRef !== utrVal) {
                                    pRows.push('<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;"><span><strong>Gateway Ref:</strong></span><code style="font-size:11px;color:#475569;">' + esc(gwRef) + '</code></div>');
                                }
                                if (txId > 0) {
                                    pRows.push('<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;"><span><strong>Payment Tx:</strong></span><span style="font-size:11.5px;color:#475569;font-weight:700;">#' + txId + (pr && pr.tx_status ? ' &middot; ' + esc(pr.tx_status.replace(/_/g, ' ')) : '') + '</span></div>');
                                }
                                pRows.push('<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px;padding-top:6px;border-top:1px dashed #E5DFD2;"><span><strong>Total:</strong></span><strong style="font-size:14px;color:#181512;">' + RUPEE_SVG + moneyExact(o.total_amount) + '</strong></div>');
                                pRows.push('<div id="dtPayActionStatus" role="status" style="display:none;margin-top:8px;padding:7px 9px;border-radius:7px;font-size:11.5px;font-weight:700;"></div>');

                                var actionsHtml = '';
                                if (isPaid) {
                                    actionsHtml =
                                        '<div style="margin-top:10px;padding:8px 10px;border-radius:8px;background:#F0FDF4;border:1px solid #86EFAC;color:#166534;font-size:11.5px;font-weight:800;display:flex;align-items:center;gap:6px;">' +
                                            '<span>&#10003;</span><span>' + (isUpiDirect ? 'Bank credit verified &amp; order paid' : 'Payment confirmed &amp; paid') + '</span>' +
                                        '</div>' +
                                        '<a href="/admin/payments/" class="dt-btn dt-btn-pale" style="margin-top:8px;width:100%;height:32px;font-size:11.5px;font-weight:700;justify-content:center;text-decoration:none;box-sizing:border-box;">Open Payments Ledger &rarr;</a>';
                                } else if (isUpiDirect && !isRefunded) {
                                    var canDirectApprove = Boolean(pr && pr.can_review && pr.payable && pr.amount_match && txId > 0 && revSt !== 'hold');
                                    var canDirectReject = Boolean(canDirectApprove && utrVal && revSt === 'under_review');
                                    if (canDirectApprove) {
                                        actionsHtml +=
                                            '<button type="button" id="dtConfirmUpiPayBtn" class="dt-btn dt-btn-gold" style="margin-top:10px;width:100%;height:38px;font-size:12px;font-weight:800;justify-content:center;cursor:pointer;box-sizing:border-box;">&#10003; Confirm Payment (Verify UTR)</button>';
                                        if (canDirectReject) {
                                            actionsHtml +=
                                                '<button type="button" id="dtRejectUpiPayBtn" class="dt-btn dt-btn-crimson" style="margin-top:7px;width:100%;height:33px;font-size:11.5px;font-weight:800;justify-content:center;cursor:pointer;background:#FEF2F2;color:#B91C1C;border:1px solid #FCA5A5;border-radius:7px;box-sizing:border-box;">Reject UTR / Request Correction</button>';
                                        }
                                    } else if (pr && !pr.can_review) {
                                        actionsHtml +=
                                            '<div style="margin-top:9px;padding:7px 9px;border-radius:7px;background:#F8FAFC;border:1px solid #CBD5E1;color:#475569;font-size:11px;font-weight:700;">Payment review permission required to confirm or reject this UTR.</div>';
                                    } else {
                                        actionsHtml +=
                                            '<div style="margin-top:9px;padding:7px 9px;border-radius:7px;background:#FEF2F2;border:1px solid #FCA5A5;color:#991B1B;font-size:11px;font-weight:700;">' +
                                                (!txId ? 'Payment transaction row missing. ' : !pr || !pr.amount_match ? 'Amount mismatch detected. ' : 'Order is closed, expired, or on hold. ') +
                                                'Check Pending UTR Queue before updating.' +
                                            '</div>';
                                    }
                                    actionsHtml +=
                                        '<a href="/admin/payments/pending.php?search=' + encodeURIComponent(ordNum) + '" class="dt-btn dt-btn-pale" style="margin-top:7px;width:100%;height:31px;font-size:11px;font-weight:700;justify-content:center;text-decoration:none;box-sizing:border-box;">Open UTR Verification Queue &rarr;</a>';
                                } else if (!isRefunded) {
                                    actionsHtml +=
                                        '<button type="button" id="dtMarkCodPaidBtn" class="dt-btn dt-btn-emerald" style="margin-top:10px;width:100%;height:36px;font-size:12px;font-weight:800;justify-content:center;cursor:pointer;box-sizing:border-box;">&#10003; Mark Payment Paid</button>' +
                                        '<a href="/admin/payments/" class="dt-btn dt-btn-pale" style="margin-top:7px;width:100%;height:31px;font-size:11px;font-weight:700;justify-content:center;text-decoration:none;box-sizing:border-box;">Open Payments Ledger &rarr;</a>';
                                }
                                pRows.push(actionsHtml);
                                bodyP.innerHTML = pRows.join('');

                                var setPayNote = function (msg, isErr) {
                                    var box = document.getElementById('dtPayActionStatus');
                                    if (!box) return;
                                    box.style.display = 'block';
                                    box.style.background = isErr ? '#FEF2F2' : '#F0FDF4';
                                    box.style.border = isErr ? '1px solid #FCA5A5' : '1px solid #86EFAC';
                                    box.style.color = isErr ? '#991B1B' : '#166534';
                                    box.textContent = msg;
                                };
                                var refreshFreshOrder = function (toastMsg) {
                                    window.__dtApiLastMut = Date.now();
                                    if (window.__dtApiMemCache && typeof window.__dtApiMemCache.clear === 'function') {
                                        window.__dtApiMemCache.clear();
                                    }
                                    if (toastMsg && typeof window.showToast === 'function') window.showToast(toastMsg, 'success');
                                    hydrateOrderDetailAndDocs(true);
                                };
                                var csrfTokenNow = function () {
                                    return (
                                        window.DT_ADMIN_CSRF_TOKEN ||
                                        window.DT_CSRF_TOKEN ||
                                        (document.querySelector('meta[name="csrf-token"]') || {}).content ||
                                        ''
                                    );
                                };
                                var copyUtrBtn = document.getElementById('dtCopyUtrBtn');
                                if (copyUtrBtn && utrVal) {
                                    copyUtrBtn.onclick = function () {
                                        if (window.DT_ORDERS && typeof window.DT_ORDERS.copyText === 'function') {
                                            window.DT_ORDERS.copyText(utrVal, 'UTR Reference');
                                        } else if (navigator.clipboard && navigator.clipboard.writeText) {
                                            navigator.clipboard.writeText(utrVal).then(function () {
                                                if (typeof window.showToast === 'function') window.showToast('Copied UTR ' + utrVal, 'success');
                                            }).catch(function () {
                                                if (typeof window.showToast === 'function') window.showToast('UTR: ' + utrVal, 'info');
                                            });
                                        } else if (typeof window.showToast === 'function') {
                                            window.showToast('UTR: ' + utrVal, 'info');
                                        }
                                    };
                                }
                                var submitUpiDecision = function (approve, utrInputVal, amtInputVal, errEl, busyBtns, onDone) {
                                    var finalUtr = approve ? String(utrInputVal || '').trim() : utrVal;
                                    var finalAmt = String(amtInputVal || Number(o.total_amount || 0).toFixed(2)).trim();
                                    if (approve) {
                                        if (!/^\d{12}$/.test(finalUtr)) {
                                            if (errEl) errEl.textContent = 'Enter a valid 12-digit UPI UTR from the bank statement.';
                                            return;
                                        }
                                        if (utrVal && revSt === 'under_review' && finalUtr !== utrVal) {
                                            if (errEl) errEl.textContent = 'UTR differs from submitted reference. Use Reject / Request Correction first.';
                                            return;
                                        }
                                        if (!toPaise(finalAmt) || toPaise(finalAmt) !== toPaise(String(o.total_amount))) {
                                            if (errEl) errEl.textContent = 'Credited amount must match exact order total (INR ' + Number(o.total_amount || 0).toFixed(2) + ').';
                                            return;
                                        }
                                    }
                                    busyBtns.forEach(function (b) { if (b) b.disabled = true; });
                                    if (errEl) errEl.textContent = '';
                                    fetch('/api/payments.php', {
                                        method: 'POST',
                                        credentials: 'same-origin',
                                        headers: {
                                            'Content-Type': 'application/json',
                                            'X-CSRF-Token': csrfTokenNow(),
                                        },
                                        body: JSON.stringify({
                                            action: approve ? 'approve_utr' : 'reject_utr',
                                            transaction_id: txId,
                                            order_number: ordNum,
                                            utr_reference: finalUtr,
                                            credit_amount: finalAmt,
                                            credit_confirmed: approve,
                                        }),
                                    })
                                        .then(function (r) {
                                            return r.json().then(function (j) { return { ok: r.ok, status: r.status, body: j }; });
                                        })
                                        .then(function (resp) {
                                            var resJson = resp.body || {};
                                            var expectedOk =
                                                resp.ok &&
                                                resJson.success === true &&
                                                resJson.order_number === ordNum &&
                                                (approve
                                                    ? resJson.verified === true && resJson.payment_status === 'paid'
                                                    : resJson.review_status === 'rejected');
                                            if (!expectedOk) {
                                                throw new Error(resJson.message || 'Payment status changed (HTTP ' + resp.status + '). Refresh and retry.');
                                            }
                                            if (onDone) onDone();
                                            refreshFreshOrder(approve ? 'Payment confirmed & order marked PAID!' : 'UTR rejected — returned for buyer correction.');
                                        })
                                        .catch(function (err) {
                                            var m = (err && err.message) || 'Unable to update payment. Check bank entry and retry.';
                                            if (errEl) errEl.textContent = m;
                                            else setPayNote(m, true);
                                        })
                                        .finally(function () {
                                            busyBtns.forEach(function (b) { if (b) b.disabled = false; });
                                        });
                                };
                                var confirmUpiBtn = document.getElementById('dtConfirmUpiPayBtn');
                                if (confirmUpiBtn) {
                                    confirmUpiBtn.onclick = function () {
                                        var dlg = document.getElementById('dtOrderUpiVerifyDialog');
                                        if (!dlg) {
                                            dlg = document.createElement('dialog');
                                            dlg.id = 'dtOrderUpiVerifyDialog';
                                            dlg.style.cssText = 'width:min(450px,94vw);box-sizing:border-box;max-height:90dvh;overflow:auto;padding:20px;color:#111827;border:2px solid #D4AF37;border-radius:14px;background:#FFFDF9;font:600 13.5px/1.5 Inter,sans-serif;box-shadow:0 24px 60px rgba(0,0,0,0.35);';
                                            document.body.appendChild(dlg);
                                        }
                                        var exactTotalStr = Number(o.total_amount || 0).toFixed(2);
                                        var lockUtr = Boolean(utrVal && revSt === 'under_review');
                                        var inpCss = 'display:block;width:100%;box-sizing:border-box;min-height:42px;margin:4px 0 10px;border:1.5px solid #B38C3F;border-radius:8px;padding:8px 10px;font-weight:700;font-size:14px;background:#fff;color:#111827;';
                                        dlg.innerHTML =
                                            '<form id="dtOrderUpiVerifyForm">' +
                                                '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:8px;">' +
                                                    '<div><h3 style="margin:0;color:#705114;font-size:16px;font-weight:900;">Verify Direct UPI Payment</h3>' +
                                                    '<div style="font-size:12px;color:#64748B;">Order <strong>#' + esc(ordNum) + '</strong> &middot; ' + esc(custName) + '</div></div>' +
                                                    '<button type="button" data-dlg-close style="background:none;border:none;font-size:22px;cursor:pointer;color:#64748B;line-height:1;">&times;</button>' +
                                                '</div>' +
                                                '<div style="padding:10px 12px;border-radius:8px;background:#FAF5E8;border:1px solid #E2D5B5;margin-bottom:10px;font-size:12.5px;">' +
                                                    '<div><strong>Order Payable:</strong> <span style="color:#8A681F;font-weight:900;">' + RUPEE_SVG + moneyExact(o.total_amount) + '</span></div>' +
                                                    '<div><strong>Submitted UTR:</strong> <code>' + esc(utrVal || 'None submitted yet') + '</code></div>' +
                                                '</div>' +
                                                '<p style="margin:0 0 10px;font-size:12px;color:#475569;">Open your receiving bank account and confirm the exact settled credit. A screenshot alone cannot confirm payment.</p>' +
                                                '<label style="font-size:12px;font-weight:800;color:#334155;">12-Digit UTR from Bank Account' +
                                                    '<input name="utr" style="' + inpCss + '" inputmode="numeric" autocomplete="off" required pattern="[0-9]{12}" maxlength="12" value="' + esc(utrVal) + '"' + (lockUtr ? ' readonly' : '') + '>' +
                                                '</label>' +
                                                '<label style="font-size:12px;font-weight:800;color:#334155;">Credited Amount (INR)' +
                                                    '<input name="amount" style="' + inpCss + '" inputmode="decimal" autocomplete="off" required maxlength="13" value="' + esc(exactTotalStr) + '">' +
                                                '</label>' +
                                                '<label style="display:flex;align-items:flex-start;gap:8px;font-size:12px;color:#1F2937;margin:6px 0 10px;cursor:pointer;">' +
                                                    '<input type="checkbox" name="checkedCredit" required style="margin-top:3px;width:16px;height:16px;accent-color:#8A681F;">' +
                                                    '<span>I matched the settled credit of INR ' + esc(exactTotalStr) + ' to this order in the receiving bank account.</span>' +
                                                '</label>' +
                                                '<p id="dtDlgUpiErr" role="alert" style="margin:0 0 10px;color:#991B1B;font-size:12px;font-weight:700;"></p>' +
                                                '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                                                    '<button type="submit" class="dt-btn dt-btn-gold" style="flex:1;min-height:42px;font-size:12.5px;font-weight:800;justify-content:center;cursor:pointer;">Verify &amp; Mark Paid</button>' +
                                                    (lockUtr ? '<button type="button" data-dlg-reject class="dt-btn dt-btn-pale" style="min-height:42px;color:#B91C1C;border-color:#FCA5A5;background:#FEF2F2;font-weight:800;cursor:pointer;">Reject UTR</button>' : '') +
                                                    '<button type="button" data-dlg-close class="dt-btn dt-btn-pale" style="min-height:42px;cursor:pointer;">Cancel</button>' +
                                                '</div>' +
                                            '</form>';
                                        var form = dlg.querySelector('#dtOrderUpiVerifyForm');
                                        var errEl = dlg.querySelector('#dtDlgUpiErr');
                                        var allBtns = Array.prototype.slice.call(form.querySelectorAll('button'));
                                        form.onsubmit = function (ev) {
                                            ev.preventDefault();
                                            if (!form.elements.checkedCredit.checked) {
                                                errEl.textContent = 'Confirm that you checked the receiving bank credit first.';
                                                return;
                                            }
                                            submitUpiDecision(true, form.elements.utr.value, form.elements.amount.value, errEl, allBtns, function () {
                                                if (dlg.open) dlg.close();
                                            });
                                        };
                                        var rejBtn = form.querySelector('[data-dlg-reject]');
                                        if (rejBtn) {
                                            rejBtn.onclick = function () {
                                                if (!window.confirm('Reject UTR ' + utrVal + ' and ask buyer to submit a corrected reference? Order remains unpaid.')) return;
                                                submitUpiDecision(false, utrVal, exactTotalStr, errEl, allBtns, function () {
                                                    if (dlg.open) dlg.close();
                                                });
                                            };
                                        }
                                        form.querySelectorAll('[data-dlg-close]').forEach(function (b) {
                                            b.onclick = function () { if (dlg.open) dlg.close(); };
                                        });
                                        if (typeof dlg.showModal === 'function') {
                                            if (!dlg.open) dlg.showModal();
                                        } else {
                                            dlg.setAttribute('open', 'open');
                                        }
                                    };
                                }
                                var rejectUpiBtn = document.getElementById('dtRejectUpiPayBtn');
                                if (rejectUpiBtn) {
                                    rejectUpiBtn.onclick = function () {
                                        if (!window.confirm('Reject UTR ' + utrVal + ' and ask the buyer for a correction? Order #' + ordNum + ' stays pending/unpaid.')) return;
                                        submitUpiDecision(false, utrVal, Number(o.total_amount || 0).toFixed(2), null, [rejectUpiBtn, confirmUpiBtn]);
                                    };
                                }
                                var markCodBtn = document.getElementById('dtMarkCodPaidBtn');
                                if (markCodBtn) {
                                    markCodBtn.onclick = function () {
                                        if (!window.confirm('Mark payment for Order #' + ordNum + ' (INR ' + moneyExact(o.total_amount) + ') as PAID?')) return;
                                        markCodBtn.disabled = true;
                                        fetch('/api/orders.php', {
                                            method: 'POST',
                                            credentials: 'same-origin',
                                            headers: {
                                                'Content-Type': 'application/json',
                                                'X-CSRF-Token': csrfTokenNow(),
                                            },
                                            body: JSON.stringify({
                                                action: 'update_status',
                                                order_number: ordNum,
                                                status: st,
                                                payment_status: 'paid',
                                            }),
                                        })
                                            .then(function (r) {
                                                return r.json().then(function (j) { return { ok: r.ok, body: j }; });
                                            })
                                            .then(function (resp) {
                                                if (!resp.ok || !resp.body || resp.body.success !== true) {
                                                    throw new Error((resp.body && resp.body.message) || 'Could not update payment status.');
                                                }
                                                refreshFreshOrder('Order #' + ordNum + ' marked PAID!');
                                            })
                                            .catch(function (err) {
                                                setPayNote((err && err.message) || 'Payment update failed.', true);
                                                markCodBtn.disabled = false;
                                            });
                                    };
                                }
                            }
                        }
                    });

                    // Internal Admin Notes
                    var noteList = document.getElementById('adminNotesList');
                    var noteCnt = document.getElementById('adminNotesCountBadge');
                    if (noteList && Array.isArray(o.notes_arr)) {
                        if (o.notes_arr.length === 0) {
                            noteList.innerHTML =
                                '<div style="padding:14px; text-align:center; color:#64748B; font-size:12px;">No dispatch notes saved on this order yet.</div>';
                            if (noteCnt) noteCnt.textContent = '0 Notes';
                        } else {
                            noteList.innerHTML = o.notes_arr
                                .map(function (n, idx) {
                                    var text = typeof n === 'string' ? n : (n && (n.text || n.note)) || '';
                                    var tag = typeof n === 'object' && n && n.tag ? n.tag : 'Admin Note';
                                    var author = typeof n === 'object' && n && n.author ? n.author : 'DT Admin';
                                    return (
                                        '<div class="dt-smart-note-card" id="note_d1_' +
                                        idx +
                                        '" style="background:#FAF8F4; border:1px solid #E2DFD7; border-left:3.5px solid #8A681F; border-radius:8px; padding:10px 12px;">' +
                                        '  <div style="display:flex; justify-content:space-between; margin-bottom:4px;"><strong style="font-size:12px;">' +
                                        esc(author) +
                                        '</strong><span style="font-size:10px; font-weight:800; color:#8A681F;">' +
                                        esc(tag) +
                                        '</span></div>' +
                                        '  <div class="dt-note-body-text" style="color:#334155; font-size:12px;">' +
                                        esc(text) +
                                        '</div>' +
                                        '</div>'
                                    );
                                })
                                .join('');
                            if (noteCnt)
                                noteCnt.textContent =
                                    o.notes_arr.length + ' Note' + (o.notes_arr.length === 1 ? '' : 's');
                        }
                    }
                    return;
                }

                // Invoice / Packing Slip / Shipping Label shared hydrators
                document.querySelectorAll('a[href*="/admin/orders/view.php"]').forEach(function (a) {
                    a.href = '/admin/orders/view.php?id=' + encodeURIComponent(ordNum);
                });

                if (isInvoice) {
                    var docWrap = document.querySelector('.dt-doc-container');
                    var ensureUniInv = function (cb) {
                        if (window.DT_PDF && typeof window.DT_PDF.buildInvoiceHtml === 'function') {
                            cb(window.DT_PDF);
                            return;
                        }
                        var existing = document.getElementById('dtUniPdfScript');
                        if (existing) {
                            existing.addEventListener('load', function () {
                                if (window.DT_PDF) cb(window.DT_PDF);
                            });
                            return;
                        }
                        var sc = document.createElement('script');
                        sc.id = 'dtUniPdfScript';
                        sc.src = '/assets/js/dt-pdf-invoice.js?v=uni5';
                        sc.onload = function () {
                            if (window.DT_PDF) cb(window.DT_PDF);
                        };
                        document.head.appendChild(sc);
                    };
                    if (docWrap) {
                        ensureUniInv(function (pdfApi) {
                            var buyerObj = {
                                name: o.billing_name || custName,
                                company_name: o.billing_firm || o.company_name || o.business_name || '',
                                phone: o.billing_phone || phone,
                                email: o.billing_email || o.customer_email || '',
                                gstin: o.billing_gstin || o.customer_gstin || '',
                                address: o.billing_address || o.shipping_address || '',
                                city: o.billing_city || o.city || o.shipping_city || '',
                                state: o.billing_state || o.state || o.shipping_state || '',
                                pincode: o.billing_pincode || o.pincode || o.shipping_pincode || '',
                            };
                            pdfApi.currentOrder = o;
                            pdfApi.currentBuyer = buyerObj;
                            var renderAdminInv = function (seller) {
                                docWrap.style.padding = '0';
                                docWrap.style.border = 'none';
                                docWrap.style.background = 'transparent';
                                docWrap.innerHTML = pdfApi.buildInvoiceHtml(pdfApi.normalizeOrder(o, buyerObj), seller);
                            };
                            renderAdminInv(pdfApi.getSeller());
                            pdfApi.ensureSellerLoaded(renderAdminInv);

                            var actBar = document.querySelector('.dt-doc-actions-bar > div');
                            if (actBar) {
                                actBar.innerHTML =
                                    '<button type="button" id="dtAdminInvWaBtn" class="dt-btn" style="background:#15803D;color:#fff;border:none;border-radius:999px;font-weight:800;padding:7px 14px;cursor:pointer;">WhatsApp</button>' +
                                    '<button type="button" id="dtAdminInvPdfBtn" class="dt-btn dt-btn-gold" style="border-radius:999px;font-weight:800;padding:7px 14px;cursor:pointer;">Download PDF</button>' +
                                    '<button type="button" id="dtAdminInvPrintBtn" class="dt-btn dt-btn-pale" style="border-radius:999px;font-weight:800;padding:7px 14px;cursor:pointer;">Print A4</button>';
                                actBar.querySelector('#dtAdminInvWaBtn').onclick = function () {
                                    pdfApi.shareInvoiceWhatsApp(o, buyerObj);
                                };
                                actBar.querySelector('#dtAdminInvPdfBtn').onclick = function () {
                                    pdfApi.downloadTaxInvoicePdf(o, buyerObj);
                                };
                                actBar.querySelector('#dtAdminInvPrintBtn').onclick = function () {
                                    pdfApi.printInvoice(o, buyerObj);
                                };
                            }
                        });
                    }
                    return;
                }

                if (isPack) {
                    var meta = document.querySelector('.dt-doc-meta-box');
                    if (meta) {
                        var strongs = meta.querySelectorAll('strong');
                        if (strongs[0]) strongs[0].textContent = ordNum;
                        if (strongs[1])
                            strongs[1].textContent = isInvoice ? 'INV-' + ordNum : 'CTN-' + ordNum.slice(-5);
                        if (strongs[2]) strongs[2].textContent = String(o.created_at || '').slice(0, 10) || 'Today';
                    }
                    var addrs = document.querySelectorAll('.dt-doc-address-card');
                    if (addrs[0]) {
                        addrs[0].innerHTML =
                            '<div class="dt-doc-address-title" style="font-size:10px; font-weight:800; text-transform:uppercase; color:#8A681F; margin-bottom:4px;">Billed To (Customer):</div>' +
                            '<strong style="font-size:14px; color:#181512; display:block;">' +
                            esc(custName) +
                            '</strong>' +
                            '<div style="font-size:12px; color:#475569; margin-top:2px;">' +
                            esc(addrLine) +
                            '</div>' +
                            '<div style="font-size:11.5px; color:#181512; margin-top:4px;">Tel: ' +
                            esc(phone) +
                            (o.customer_gstin ? ' • GSTIN: ' + esc(o.customer_gstin) : '') +
                            '</div>';
                    }
                    if (addrs[1]) {
                        addrs[1].innerHTML =
                            '<div class="dt-doc-address-title" style="font-size:10px; font-weight:800; text-transform:uppercase; color:#8A681F; margin-bottom:4px;">Shipped Destination (Godown):</div>' +
                            '<strong style="font-size:14px; color:#181512; display:block;">' +
                            esc(custName) +
                            '</strong>' +
                            '<span style="color:#475569; font-size:12px; display:block; margin-top:2px;">' +
                            esc(addrLine) +
                            '</span>' +
                            '<div style="font-size:11.5px; color:#181512; margin-top:4px; font-weight:700;">Contact: ' +
                            esc(phone) +
                            '</div>';
                    }
                    var docTbody = document.querySelector('.dt-doc-table tbody');
                    if (docTbody) {
                        docTbody.innerHTML = items
                            .map(function (it, idx) {
                                if (isPack) {
                                    return (
                                        '<tr style="border-bottom:1px solid #E2E8F0;"><td style="padding:10px;">' +
                                        (idx + 1) +
                                        '</td><td style="padding:10px;"><strong>' +
                                        esc(it.product_title) +
                                        '</strong><br><small style="color:#8A681F;">SKU: ' +
                                        esc(it.sku || 'DT-SR') +
                                        '</small></td><td style="padding:10px;">Standard Handloom</td><td style="padding:10px; text-align:center;"><strong>' +
                                        Number(it.quantity || 1) +
                                        '</strong> pcs</td><td style="padding:10px; text-align:center;">PASS</td></tr>'
                                    );
                                }
                                return (
                                    '<tr style="border-bottom:1px solid #E2E8F0;"><td style="padding:9px 10px;">' +
                                    (idx + 1) +
                                    '</td><td style="padding:9px 10px;"><strong>' +
                                    esc(it.product_title) +
                                    '</strong><br><small style="color:#8A681F;">SKU: ' +
                                    esc(it.sku || 'DT-SR') +
                                    '</small></td><td style="padding:9px 10px; text-align:center;">5007</td><td style="padding:9px 10px; text-align:center;">' +
                                    Number(it.quantity || 1) +
                                    '</td><td style="padding:9px 10px; text-align:right;">' +
                                    RUPEE_SVG +
                                    inr(it.unit_price) +
                                    '</td><td style="padding:9px 10px; text-align:right; font-weight:800;">' +
                                    RUPEE_SVG +
                                    inr(it.total_price) +
                                    '</td></tr>'
                                );
                            })
                            .join('');
                    }
                    if (isInvoice) {
                        var totalsTable = document.querySelector('.dt-doc-totals');
                        if (totalsTable) {
                            var dSub = Number(o.subtotal || 0);
                            var dDisc = Number(o.discount || 0);
                            var dWal = Number(o.wallet_discount || 0);
                            var dShip = Number(o.shipping_fee || 0);
                            var dCod = Number(o.cod_fee || 0);
                            var dOther = Number(o.other_charges || 0);
                            var dGstRate = Number(o.gst_rate != null ? o.gst_rate : 5);
                            var dGstMode = String(o.gst_mode || 'inclusive').toLowerCase() === 'exclusive' ? 'exclusive' : 'inclusive';
                            var dNet = Math.max(0, dSub - dDisc - dWal);
                            var dTax = Number(o.gst_amount || 0);
                            var dTaxable = Number(o.taxable_amount || 0);
                            if (dTax <= 0 && dGstRate > 0 && dNet > 0) {
                                dTaxable = dGstMode === 'inclusive' ? Math.round((dNet / (1 + dGstRate / 100)) * 100) / 100 : dNet;
                                dTax = dGstMode === 'inclusive' ? Math.round((dNet - dTaxable) * 100) / 100 : Math.round(dNet * (dGstRate / 100) * 100) / 100;
                            } else if (dTaxable <= 0 && dNet > 0) {
                                dTaxable = dGstMode === 'inclusive' ? Math.round((dNet - dTax) * 100) / 100 : dNet;
                            }
                            var dStLower = String(o.state || o.shipping_state || '').toLowerCase();
                            var dIntra = !dStLower || dStLower.indexOf('gujarat') !== -1 || dStLower.indexOf('24') !== -1;
                            var dCgst = Number(o.cgst_amount || (dIntra ? Math.round((dTax / 2) * 100) / 100 : 0));
                            var dSgst = Number(o.sgst_amount || (dIntra ? Math.round((dTax - dCgst) * 100) / 100 : 0));
                            var dIgst = Number(o.igst_amount || (dIntra ? 0 : dTax));
                            var dHtml =
                                '<tr><td style="padding:5px 8px; color:#64748B;">Items Subtotal</td><td style="padding:5px 8px; text-align:right; font-weight:700;">' +
                                RUPEE_SVG + inr(dSub) + '</td></tr>';
                            if (dDisc > 0) dHtml += '<tr><td style="padding:5px 8px; color:#15803D;">Discount Applied</td><td style="padding:5px 8px; text-align:right; color:#15803D;">-' + RUPEE_SVG + inr(dDisc) + '</td></tr>';
                            if (dWal > 0) dHtml += '<tr><td style="padding:5px 8px; color:#15803D;">Wallet / Coins</td><td style="padding:5px 8px; text-align:right; color:#15803D;">-' + RUPEE_SVG + inr(dWal) + '</td></tr>';
                            if (dTax > 0) {
                                dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">Taxable Value</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(dTaxable) + '</td></tr>';
                                if (dIntra) {
                                    dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">CGST (' + (dGstRate / 2) + '%' + (dGstMode === 'inclusive' ? ' incl.' : '') + ')</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(dCgst) + '</td></tr>';
                                    dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">SGST (' + (dGstRate / 2) + '%' + (dGstMode === 'inclusive' ? ' incl.' : '') + ')</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(dSgst) + '</td></tr>';
                                } else {
                                    dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">IGST (' + dGstRate + '%' + (dGstMode === 'inclusive' ? ' incl.' : '') + ')</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(dIgst) + '</td></tr>';
                                }
                            }
                            dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">Shipping</td><td style="padding:5px 8px; text-align:right;">' + (dShip > 0 ? RUPEE_SVG + inr(dShip) : 'FREE') + '</td></tr>';
                            if (dCod > 0) dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">COD Fee</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(dCod) + '</td></tr>';
                            if (dOther > 0) dHtml += '<tr><td style="padding:5px 8px; color:#64748B;">Other Charges</td><td style="padding:5px 8px; text-align:right;">' + RUPEE_SVG + inr(dOther) + '</td></tr>';
                            dHtml += '<tr class="total-row" style="background:#FAF5E8; border-top:2px solid #8A681F; border-bottom:2px solid #8A681F;"><td style="padding:8px; font-weight:800;">Grand Total</td><td style="padding:8px; text-align:right; font-weight:900; color:#8A681F;">' + RUPEE_SVG + inr(o.total_amount) + '</td></tr>';
                            totalsTable.innerHTML = dHtml;
                        }
                    }
                } else if (isLabel) {
                    var labelCard = document.querySelector('.dt-shipping-label-card');
                    if (labelCard) {
                        var hdrCarrier = labelCard.querySelector('div[style*="font-size:16px"]');
                        if (hdrCarrier)
                            hdrCarrier.textContent = String(
                                o.courier_name || 'SURAT CENTRAL DEPOT EXPRESS'
                            ).toUpperCase();
                        var awbLine = labelCard.querySelector('div[style*="letter-spacing:5px"]');
                        if (awbLine) awbLine.textContent = 'AWB: ' + (o.tracking_number || ordNum);
                        var consigneeName = labelCard.querySelector(
                            'div[style*="font-size:14px"][style*="font-weight:800"]'
                        );
                        if (consigneeName) consigneeName.textContent = custName;
                        var consigneeAddr = consigneeName ? consigneeName.nextElementSibling : null;
                        if (consigneeAddr) consigneeAddr.textContent = addrLine;
                    }
                }
            })
            .catch(function (err) {
                if (isView) {
                    var nf = document.getElementById('dtOrderViewNotFound');
                    var sh = document.getElementById('dtOrderViewShell');
                    var em = document.getElementById('dtOrderViewErrMsg');
                    if (sh) sh.style.display = 'none';
                    if (nf) nf.style.display = 'block';
                    if (em) em.textContent = 'Order "' + idKey + '" could not be loaded (' + ((err && err.message) || 'not found') + ').';
                }
            });
    }


    window.__dtHydratorModules = window.__dtHydratorModules || {};
    window.__dtHydratorModules.orders = function () { hydrateOrdersList(); hydrateOrderDetailAndDocs(); };
    window.__dtHydratorModules.orders();
})();

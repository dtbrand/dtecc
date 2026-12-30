(function () {
    'use strict';

    function esc(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatReadableDate(raw) {
        if (!raw) return '';
        var s = String(raw).trim();
        var iso = s.indexOf('T') !== -1 ? s : s.replace(' ', 'T') + (/Z$|[+-]\d{2}:?\d{2}$/.test(s) ? '' : 'Z');
        var d = new Date(iso);
        if (isNaN(d.getTime())) return s;
        try {
            return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
        } catch {
            /* fallback to raw ISO date prefix when locale formatting is unsupported */
            return s.slice(0, 10);
        }
    }

    function getCsrfToken() {
        var meta = document.querySelector('meta[name="csrf-token"]');
        if (meta && meta.getAttribute('content')) return meta.getAttribute('content');
        var inp = document.querySelector('input[name="csrf_token"]');
        if (inp && inp.value) return inp.value;
        return window.DT_CSRF_TOKEN || '';
    }

    function getHeaders() {
        var h = { 'Content-Type': 'application/json' };
        var tk = getCsrfToken();
        if (tk) h['X-CSRF-Token'] = tk;
        return h;
    }

    function getEndpoint(channel) {
        if (channel === 'retailer') return '/api/retailer.php';
        if (channel === 'reseller') return '/api/reseller.php';
        return '/api/wholesale.php';
    }

    var activeWalletFilter = 'all';

    function formatPassbookDate(raw) {
        if (!raw) return 'Recent';
        var d = new Date(String(raw).replace(' ', 'T'));
        if (isNaN(d.getTime())) return String(raw);
        return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }

    function buildClientFallbackPassbook(wallet, orders) {
        var list = [];
        var txns = Array.isArray(wallet.transactions) ? wallet.transactions : [];
        txns.forEach(function (t) {
            list.push({
                category: 'wallet',
                type: t.transaction_type || t.type || 'credit',
                amount: Number(t.amount || 0),
                reference: t.reference || '',
                reference_note: t.reference_note || t.description || 'Wallet Ledger Entry',
                status: t.status || 'completed',
                created_at: t.created_at || '',
            });
        });
        if (Array.isArray(orders)) {
            orders.forEach(function (o) {
                var amt = Number(o.total_amount || o.total || 0);
                var st = String(o.fulfillment_status || o.status || 'processing').toLowerCase();
                var ordNum = String(o.order_number || o.id || '');
                var dt = o.created_at || o.date || '';
                var pay = String(o.payment_method || o.payment || 'COD').toUpperCase();
                list.push({
                    category: 'order',
                    type: 'order_debit',
                    amount: amt,
                    reference: ordNum,
                    reference_note: 'Order #' + ordNum + ' (' + pay + ')',
                    status: st,
                    created_at: dt,
                });
                if (amt >= 100 && st !== 'cancelled' && st !== 'refunded' && st !== 'returned') {
                    var earned = Math.floor(amt / 100);
                    list.push({
                        category: 'coins',
                        type: 'coin_earned',
                        coins: earned,
                        amount: Math.round((earned / 50) * 100) / 100,
                        reference: ordNum,
                        reference_note: 'Silk Coins Earned on #' + ordNum,
                        status: 'credited',
                        created_at: dt,
                    });
                }
            });
        }
        return list.sort(function (a, b) {
            var ta = new Date(String(a.created_at || '').replace(' ', 'T')).getTime() || 0;
            var tb = new Date(String(b.created_at || '').replace(' ', 'T')).getTime() || 0;
            return tb - ta;
        });
    }

    function renderFullWalletPassbook(filterOverride) {
        if (typeof filterOverride === 'string') activeWalletFilter = filterOverride;
        var container = document.getElementById('wsFullWalletTxnList');
        if (!container) return;

        var wallet = window.b2bWallet || {};
        var orders = Array.isArray(window.b2bOrders) ? window.b2bOrders : [];
        var user = window.b2bUser || {};
        var kpis = window.b2bKpis || {};
        var coinsRate = Number(wallet.coins_rate || 50);

        var validOrdersFromDom = orders.filter(function (o) {
            var st = String(o.fulfillment_status || o.status || '').toLowerCase();
            return st !== 'cancelled' && st !== 'refunded' && st !== 'returned';
        });
        var serverHasOrders = Number(wallet.verified_orders_count || 0) > 0;
        var verifiedCount = serverHasOrders ? Number(wallet.verified_orders_count) : validOrdersFromDom.length;

        var lifeSpend = serverHasOrders ? Number(wallet.lifetime_spend || 0) : 0;
        if (lifeSpend <= 0 && validOrdersFromDom.length > 0) {
            lifeSpend = validOrdersFromDom.reduce(function (s, o) {
                return s + Number(o.total_amount || o.total || 0);
            }, 0);
        }
        if (lifeSpend <= 0) lifeSpend = Number(kpis.lifetime_spend || 0);

        var coinsFromDom = validOrdersFromDom.reduce(function (s, o) {
            var a = Number(o.total_amount || o.total || 0);
            return s + (a >= 100 ? Math.floor(a / 100) : 0);
        }, 0);
        var totalCoins =
            serverHasOrders && Number(wallet.silk_coins || 0) > 0
                ? Number(wallet.silk_coins)
                : coinsFromDom > 0
                  ? coinsFromDom
                  : Math.floor(lifeSpend / 100);
        var coinsWorth = Math.round((totalCoins / coinsRate) * 100) / 100;
        var bal = Number(wallet.balance || 0);
        var credLim = Number(wallet.credit_limit != null ? wallet.credit_limit : kpis.credit_limit || user.credit_limit || 0);
        var outBal = Number(
            wallet.outstanding_balance != null
                ? wallet.outstanding_balance
                : kpis.outstanding_balance || user.outstanding_balance || 0
        );
        var availBal = Math.max(0, credLim - outBal) + bal;
        var pendingPayout = Number(wallet.pending_payout || 0);
        var remCoins = totalCoins % coinsRate;
        var progressPct = totalCoins > 0 ? Math.round(((remCoins === 0 ? coinsRate : remCoins) / coinsRate) * 100) : 0;
        var coinsToNext = remCoins === 0 && totalCoins > 0 ? coinsRate : coinsRate - remCoins;

        // Sync top modal cards & dashboard strips accurately (fixing stale "Worth ₹0"!)
        var isResellerWlt = Boolean(wallet.is_reseller) || Number(wallet.reseller_margin_credited || 0) > 0 || Number(wallet.reseller_margin_pending || 0) > 0;
        var marginCredited = Number(wallet.reseller_margin_credited || 0);
        var marginPending = Number(wallet.reseller_margin_pending || 0);
        var mBal = document.getElementById('fullModalWalletBal');
        var mCoins = document.getElementById('fullModalCoinsBal');
        if (mBal) mBal.textContent = '₹' + Math.round(availBal).toLocaleString('en-IN');
        if (mCoins) mCoins.textContent = totalCoins.toLocaleString('en-IN') + ' Coins';
        var balCard = document.querySelector('#wsFullWalletModal .ws-full-wallet-card:not(.coin)');
        if (balCard) {
            if (isResellerWlt) {
                var oldMSub = balCard.querySelector('.dt-bal-margin-sub');
                if (!oldMSub) {
                    oldMSub = document.createElement('div');
                    oldMSub.className = 'dt-bal-margin-sub';
                    oldMSub.style.cssText = 'font-size:0.65rem;font-weight:700;margin-top:4px;line-height:1.35;';
                    balCard.appendChild(oldMSub);
                }
                oldMSub.innerHTML =
                    '<span style="color:#047857;">Margin Credited: ₹' + Math.round(marginCredited).toLocaleString('en-IN') + '</span>' +
                    (pendingPayout > 0
                        ? '<br><span style="color:#1D4ED8;">Payout Hold: ₹' + Math.round(pendingPayout).toLocaleString('en-IN') + '</span>'
                        : '') +
                    (marginPending > 0
                        ? '<br><span style="color:#B45309;">Pending Delivery: ₹' + Math.round(marginPending).toLocaleString('en-IN') + '</span>'
                        : '');
            }
            var withdrawableBal = Math.max(0, Math.round((bal - pendingPayout) * 100) / 100);
            var wBtnWrap = balCard.querySelector('.dt-wlt-withdraw-row');
            if (!wBtnWrap) {
                wBtnWrap = document.createElement('div');
                wBtnWrap.className = 'dt-wlt-withdraw-row';
                balCard.appendChild(wBtnWrap);
            }
            wBtnWrap.innerHTML =
                '<button type="button" class="dt-wlt-withdraw-btn' + (withdrawableBal < 10 ? ' is-low' : '') + '" onclick="event.stopPropagation();if(typeof window.openWalletWithdrawModal===\'function\')window.openWalletWithdrawModal();">' +
                '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<path d="M12 3v12"></path><polyline points="7 10 12 15 17 10"></polyline>' +
                '<path d="M5 21h14a2 2 0 0 0 2-2v-3"></path><path d="M3 16v3a2 2 0 0 0 2 2"></path>' +
                '</svg>' +
                '<span>Withdraw Amount</span>' +
                '<span class="dt-wlt-withdraw-amt">₹' + Math.floor(withdrawableBal).toLocaleString('en-IN') + '</span>' +
                '</button>';
        }
        var dashBal = document.getElementById('walletAvailableBalance');
        var dashCoins = document.getElementById('walletTotalCoins');
        if (dashBal) dashBal.textContent = '₹' + Math.round(availBal).toLocaleString('en-IN');
        if (dashCoins) dashCoins.textContent = totalCoins.toLocaleString('en-IN');

        var coinCardSub = document.querySelector('#wsFullWalletModal .ws-full-wallet-card.coin .ws-full-card-sub');
        if (coinCardSub) {
            coinCardSub.innerHTML =
                'Worth <strong>₹' +
                coinsWorth.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
                '</strong> Cash Discount' +
                '<div style="margin-top:6px;height:5px;border-radius:999px;background:rgba(212,175,55,0.22);overflow:hidden;">' +
                '<div style="height:100%;width:' +
                progressPct +
                '%;border-radius:999px;background:linear-gradient(90deg,#8A681F,#E7CC7D);"></div></div>' +
                '<div style="font-size:0.62rem;color:#7D6639;margin-top:3px;font-weight:700;">' +
                coinsToNext +
                ' more coins to unlock next ₹1</div>';
        }

        // Inject luxury Royal Cream Silk stats strip + Earning Rules + Filter Pills once inside modal body
        var modalEl = document.getElementById('wsFullWalletModal');
        if (modalEl) {
            var modalBox = modalEl.querySelector('.ws-modal-box');
            if (modalBox) {
                modalBox.style.background =
                    'linear-gradient(165deg, #fffdf9 0%, #faf3e4 55%, #f5e8cc 100%)';
                modalBox.style.border = '1.5px solid rgba(197, 168, 89, 0.55)';
                modalBox.style.borderRadius = '20px';
            }
            var extraWrap = document.getElementById('dtWalletExtraSuite');
            if (!extraWrap && container.parentNode) {
                extraWrap = document.createElement('div');
                extraWrap.id = 'dtWalletExtraSuite';
                container.parentNode.insertBefore(extraWrap, container.previousElementSibling || container);
            }
            if (extraWrap) {
                var pills = isResellerWlt
                    ? [
                          ['all', 'All'],
                          ['margin', 'Margin'],
                          ['coins', 'Silk Coins'],
                          ['wallet', 'Wallet Cash'],
                          ['order', 'Orders'],
                          ['pending', 'Pending'],
                      ]
                    : [
                          ['all', 'All'],
                          ['coins', 'Silk Coins'],
                          ['wallet', 'Wallet Cash'],
                          ['order', 'Orders'],
                          ['pending', 'Pending'],
                      ];
                var pillHtml = pills
                    .map(function (p) {
                        var act = activeWalletFilter === p[0];
                        return (
                            '<button type="button" data-wlt-flt="' +
                            p[0] +
                            '" style="padding:5px 11px;border-radius:999px;font-size:0.68rem;font-weight:800;cursor:pointer;white-space:nowrap;' +
                            (act
                                ? 'background:linear-gradient(135deg,#1B1610,#34291B);color:#F6DC84;border:1px solid #C5A859;'
                                : 'background:rgba(255,255,255,0.82);color:#6B5A3C;border:1px solid rgba(197,168,89,0.35);') +
                            '">' +
                            p[1] +
                            '</button>'
                        );
                    })
                    .join('');
                extraWrap.innerHTML =
                    '<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-bottom:11px;">' +
                    '<div style="background:rgba(255,255,255,0.84);border:1px solid rgba(197,168,89,0.32);border-radius:11px;padding:7px 5px;text-align:center;"><div style="font-size:0.54rem;font-weight:800;color:#8A7349;letter-spacing:0.06em;">ORDERS</div><div style="font-size:0.86rem;font-weight:900;color:#181512;">' +
                    verifiedCount +
                    '</div></div>' +
                    '<div style="background:rgba(255,255,255,0.84);border:1px solid rgba(197,168,89,0.32);border-radius:11px;padding:7px 5px;text-align:center;"><div style="font-size:0.54rem;font-weight:800;color:#8A7349;letter-spacing:0.06em;">SPEND</div><div style="font-size:0.86rem;font-weight:900;color:#8A681F;">₹' +
                    Math.round(lifeSpend).toLocaleString('en-IN') +
                    '</div></div>' +
                    '<div style="background:rgba(255,255,255,0.84);border:1px solid rgba(197,168,89,0.32);border-radius:11px;padding:7px 5px;text-align:center;"><div style="font-size:0.54rem;font-weight:800;color:#8A7349;letter-spacing:0.06em;">' +
                    (isResellerWlt ? 'MARGIN' : 'PENDING') +
                    '</div><div style="font-size:0.86rem;font-weight:900;color:' +
                    (isResellerWlt ? '#047857' : '#B45309') +
                    ';">₹' +
                    Math.round(isResellerWlt ? marginCredited : pendingPayout).toLocaleString('en-IN') +
                    '</div></div>' +
                    '<div style="background:rgba(255,255,255,0.84);border:1px solid rgba(197,168,89,0.32);border-radius:11px;padding:7px 5px;text-align:center;"><div style="font-size:0.54rem;font-weight:800;color:#8A7349;letter-spacing:0.06em;">' +
                    (isResellerWlt ? 'IN TRANSIT' : 'VALUE') +
                    '</div><div style="font-size:0.86rem;font-weight:900;color:' +
                    (isResellerWlt ? '#B45309' : '#15803D') +
                    ';">₹' +
                    (isResellerWlt ? Math.round(marginPending).toLocaleString('en-IN') : coinsWorth.toFixed(2)) +
                    '</div></div>' +
                    '</div>' +
                    '<div style="background:linear-gradient(135deg,#18130E,#2E2417);color:#FAF5E8;border:1px solid rgba(212,175,55,0.55);border-radius:12px;padding:9px 12px;margin-bottom:11px;font-size:0.69rem;line-height:1.4;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
                    (isResellerWlt
                        ? '<span><strong style="color:#86EFAC;">Reseller Margin auto-credits</strong> into Wallet on Delivery &bull; <strong>50 Silk Coins = ₹1</strong></span>'
                        : '<span><strong style="color:#F6DC84;">Earn 1 Silk Coin per ₹100</strong> spent on verified orders &bull; <strong>50 Coins = ₹1</strong> instant value</span>') +
                    '<span style="background:rgba(34,197,94,0.18);color:#86EFAC;border:1px solid rgba(34,197,94,0.4);padding:2px 8px;border-radius:999px;font-weight:800;font-size:0.6rem;">LIVE D1 SYNC</span>' +
                    '</div>' +
                    '<div style="display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;margin-bottom:8px;">' +
                    pillHtml +
                    '</div>';
                extraWrap.querySelectorAll('[data-wlt-flt]').forEach(function (btn) {
                    btn.addEventListener('click', function () {
                        renderFullWalletPassbook(btn.getAttribute('data-wlt-flt') || 'all');
                    });
                });
            }
            var mHdr = modalEl.querySelector('.ws-modal-header');
            if (mHdr && !mHdr.querySelector('#dtWalletRefreshBtn')) {
                var closeBtn = mHdr.querySelector(':scope > button:last-child');
                if (closeBtn) {
                    var rightWrap = document.createElement('div');
                    rightWrap.style.cssText = 'display:flex;align-items:center;gap:6px;flex-shrink:0;';
                    var rBtn = document.createElement('button');
                    rBtn.type = 'button';
                    rBtn.id = 'dtWalletRefreshBtn';
                    rBtn.title = 'Refresh Live Balance & Ledger';
                    rBtn.setAttribute('aria-label', 'Refresh');
                    rBtn.style.cssText = 'height:28px;padding:0 11px;border-radius:999px;font-size:0.7rem;font-weight:800;white-space:nowrap;flex-shrink:0;display:inline-flex;align-items:center;gap:4px;border:1px solid rgba(197,168,89,0.6);background:linear-gradient(135deg,#FFFFFF,#FAF3E2);color:#6F5218;cursor:pointer;line-height:1;';
                    rBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg><span>Sync</span>';
                    rBtn.addEventListener('click', function () {
                        var sp = rBtn.querySelector('span');
                        if (sp) sp.textContent = 'Syncing...';
                        rBtn.disabled = true;
                        refreshWalletLive().finally(function () {
                            if (sp) sp.textContent = 'Sync';
                            rBtn.disabled = false;
                        });
                    });
                    mHdr.replaceChild(rightWrap, closeBtn);
                    rightWrap.appendChild(rBtn);
                    rightWrap.appendChild(closeBtn);
                }
            }
        }

        // Build unified real passbook feed from D1 (fallback to live b2bOrders if server hasn't returned passbook yet)
        var allEntries =
            Array.isArray(wallet.passbook) && wallet.passbook.length > 0
                ? wallet.passbook
                : buildClientFallbackPassbook(wallet, orders);

        var filtered = allEntries.filter(function (entry) {
            if (activeWalletFilter === 'all') return true;
            if (activeWalletFilter === 'pending') {
                return String(entry.status || '').toLowerCase() === 'pending';
            }
            return String(entry.category || 'wallet') === activeWalletFilter;
        });

        if (filtered.length === 0) {
            container.innerHTML =
                '<div style="padding:22px 16px;text-align:center;color:#6B5F4F;font-size:0.8rem;">' +
                '<div style="font-weight:800;color:#181512;margin-bottom:4px;">No ' +
                (activeWalletFilter === 'all' ? 'Passbook Transactions' : activeWalletFilter.toUpperCase() + ' Entries') +
                ' Yet</div>' +
                '<div>Verified order deductions, Silk Coin rewards, top-ups, and payouts sync automatically from D1.</div>' +
                '</div>';
            return;
        }

        var rows = filtered
            .map(function (t) {
                var cat = String(t.category || 'wallet');
                var type = String(t.transaction_type || t.type || '').toLowerCase();
                var isCoin = cat === 'coins' || type === 'coin_earned';
                var isMargin = cat === 'margin' || type === 'reseller_margin';
                var isMarginRev = type === 'margin_reversal';
                var isOrder = cat === 'order' || type === 'order_debit';
                var isCredit = isCoin || isMargin || type === 'credit' || type === 'topup_credit' || type === 'refund';
                var dt = formatPassbookDate(t.created_at);
                var stText = String(t.status || 'completed').toUpperCase();
                var badgeBg = isMarginRev
                    ? '#FEE2E2'
                    : isMargin
                      ? '#DCFCE7'
                      : isCoin
                        ? '#FEF3C7'
                        : isCredit
                          ? '#DCFCE7'
                          : stText === 'PENDING'
                            ? '#FEF3C7'
                            : '#F3EFE6';
                var badgeColor = isMarginRev
                    ? '#991B1B'
                    : isMargin
                      ? '#065F46'
                      : isCoin
                        ? '#92400E'
                        : isCredit
                          ? '#15803D'
                          : stText === 'PENDING'
                            ? '#B45309'
                            : '#4B443A';
                var amtHtml = isCoin
                    ? '<strong style="color:#B45309;font-size:0.84rem;">+' +
                      Number(t.coins || 0).toLocaleString('en-IN') +
                      ' Coins</strong><div style="font-size:0.64rem;color:#15803D;font-weight:700;">Worth ₹' +
                      Number(t.amount || 0).toFixed(2) +
                      '</div>'
                    : isMargin
                      ? '<strong style="color:#047857;font-size:0.86rem;">+₹' +
                        Number(t.amount || 0).toLocaleString('en-IN') +
                        '</strong><div style="font-size:0.62rem;color:#065F46;font-weight:700;">In Wallet</div>'
                      : '<strong style="color:' +
                        (isCredit ? '#15803D' : isOrder ? '#181512' : '#B91C1C') +
                        ';font-size:0.82rem;">' +
                        (isCredit ? '+' : '-') +
                        '₹' +
                        Number(t.amount || 0).toLocaleString('en-IN') +
                        '</strong>';
                var labelTxt = isMarginRev
                    ? 'MARGIN REVERSAL'
                    : isMargin
                      ? 'RESELLER MARGIN'
                      : isCoin
                        ? 'SILK COIN'
                        : isOrder
                          ? 'ORDER'
                          : type.replace(/_/g, ' ').toUpperCase() || 'ENTRY';
                var note = t.reference_note || t.description || t.reference || 'Ledger Entry';
                var subDesc = isMargin && t.description && t.description !== note ? '<div style="font-size:0.63rem;color:#065F46;font-weight:700;margin-top:2px;">' + esc(t.description) + '</div>' : '';
                var iconSvg = isCoin
                    ? '<div style="width:32px;height:32px;border-radius:50%;background:linear-gradient(135deg,#FEF3C7,#FDE68A);border:1px solid rgba(217,119,6,0.4);color:#92400E;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><circle cx="12" cy="12" r="9"></circle><path d="M9.5 9h5M9.5 12h4M11 9v7"></path></svg></div>'
                    : isOrder
                      ? '<div style="width:32px;height:32px;border-radius:50%;background:linear-gradient(135deg,#181512,#362B1E);border:1px solid #C5A859;color:#F6DC84;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line></svg></div>'
                      : isCredit
                        ? '<div style="width:32px;height:32px;border-radius:50%;background:#DCFCE7;border:1px solid #86EFAC;color:#15803D;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="12" y1="19" x2="12" y2="5"></line><polyline points="5 12 12 5 19 12"></polyline></svg></div>'
                        : '<div style="width:32px;height:32px;border-radius:50%;background:#FEE2E2;border:1px solid #FCA5A5;color:#B91C1C;display:flex;align-items:center;justify-content:center;flex-shrink:0;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="12" y1="5" x2="12" y2="19"></line><polyline points="19 12 12 19 5 12"></polyline></svg></div>';
                return (
                    '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-bottom:1px solid #EFE8D9;background:#FFFFFF;">' +
                    iconSvg +
                    '<div style="min-width:0;flex:1;">' +
                    '<div style="font-size:0.78rem;font-weight:800;color:#181512;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
                    esc(note) +
                    '</div>' +
                    subDesc +
                    '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:3px;font-size:0.66rem;color:#6B6255;">' +
                    '<span>' +
                    esc(dt) +
                    '</span>' +
                    '<span style="padding:1px 7px;border-radius:999px;font-size:0.6rem;font-weight:800;background:' +
                    badgeBg +
                    ';color:' +
                    badgeColor +
                    ';">' +
                    esc(labelTxt) +
                    '</span>' +
                    '<span style="color:#8A7349;font-weight:700;">' +
                    esc(stText) +
                    '</span>' +
                    '</div></div>' +
                    '<div style="text-align:right;flex-shrink:0;">' +
                    amtHtml +
                    '</div></div>'
                );
            })
            .join('');
        container.innerHTML = rows;
    }

    function refreshWalletLive(channel) {
        var ch = channel || (window.location.pathname.indexOf('retailer') !== -1 ? 'retailer' : window.location.pathname.indexOf('reseller') !== -1 ? 'reseller' : 'wholesale');
        return fetch(getEndpoint(ch) + '?action=get_wallet&_t=' + Date.now(), {
            cache: 'no-store',
            credentials: 'same-origin',
        })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .then(function (res) {
                if (res && res.success && res.wallet) {
                    window.b2bWallet = res.wallet;
                    renderFullWalletPassbook();
                }
                return res;
            })
            .catch(function () {
                return null;
            });
    }

    var INDIAN_STATES_OPTS = [
        ['Andhra Pradesh', 'Andhra Pradesh (37)'],
        ['Arunachal Pradesh', 'Arunachal Pradesh (12)'],
        ['Assam', 'Assam (18)'],
        ['Bihar', 'Bihar (10)'],
        ['Chandigarh', 'Chandigarh (04)'],
        ['Chhattisgarh', 'Chhattisgarh (22)'],
        ['Dadra & Nagar Haveli', 'Dadra & Nagar Haveli (26)'],
        ['Delhi', 'Delhi (07)'],
        ['Goa', 'Goa (30)'],
        ['Gujarat', 'Gujarat (24)'],
        ['Haryana', 'Haryana (06)'],
        ['Himachal Pradesh', 'Himachal Pradesh (02)'],
        ['Jammu & Kashmir', 'Jammu & Kashmir (01)'],
        ['Jharkhand', 'Jharkhand (20)'],
        ['Karnataka', 'Karnataka (29)'],
        ['Kerala', 'Kerala (32)'],
        ['Ladakh', 'Ladakh (38)'],
        ['Lakshadweep', 'Lakshadweep (31)'],
        ['Madhya Pradesh', 'Madhya Pradesh (23)'],
        ['Maharashtra', 'Maharashtra (27)'],
        ['Manipur', 'Manipur (14)'],
        ['Meghalaya', 'Meghalaya (17)'],
        ['Mizoram', 'Mizoram (15)'],
        ['Nagaland', 'Nagaland (13)'],
        ['Odisha', 'Odisha (21)'],
        ['Puducherry', 'Puducherry (34)'],
        ['Punjab', 'Punjab (03)'],
        ['Rajasthan', 'Rajasthan (08)'],
        ['Sikkim', 'Sikkim (11)'],
        ['Tamil Nadu', 'Tamil Nadu (33)'],
        ['Telangana', 'Telangana (36)'],
        ['Tripura', 'Tripura (16)'],
        ['Uttar Pradesh', 'Uttar Pradesh (09)'],
        ['Uttarakhand', 'Uttarakhand (05)'],
        ['West Bengal', 'West Bengal (19)'],
        ['Andaman & Nicobar', 'Andaman & Nicobar (35)'],
    ];

    function populateIndianStatesDropdowns() {
        ['wsUserAddrState', 'wsMainEditState', 'wsStateSelect', 'wsShipStateSelect'].forEach(function (selId) {
            var sel = document.getElementById(selId);
            if (!sel || sel.dataset.dtStatesPopulated === '1') return;
            var prev = sel.value || 'Gujarat';
            sel.innerHTML = INDIAN_STATES_OPTS.map(function (st) {
                return '<option value="' + esc(st[0]) + '">' + esc(st[1]) + '</option>';
            }).join('');
            sel.dataset.dtStatesPopulated = '1';
            selectStateOption(sel, prev);
        });
    }

    function selectStateOption(sel, rawState) {
        if (!sel) return;
        populateIndianStatesDropdowns();
        var target = String(rawState || 'Gujarat').trim();
        var lower = target.toLowerCase();
        var opts = Array.from(sel.options || []);
        var exact = opts.find(function (o) {
            return o.value.toLowerCase() === lower || o.textContent.toLowerCase().indexOf(lower) === 0;
        });
        if (exact) {
            sel.value = exact.value;
            return;
        }
        if (target) {
            var opt = document.createElement('option');
            opt.value = target;
            opt.textContent = target;
            sel.appendChild(opt);
            sel.value = target;
        }
    }

    function findSavedAddressById(idOrObj) {
        if (idOrObj && typeof idOrObj === 'object') return idOrObj;
        var targetId = Number(idOrObj || 0);
        var list = Array.isArray(window.b2bAddresses) ? window.b2bAddresses : [];
        return (
            list.find(function (a) {
                return Number(a.id || 0) === targetId;
            }) || null
        );
    }

    function applySavedAddressesState(addresses) {
        if (!Array.isArray(addresses)) return;
        window.b2bAddresses = addresses.slice();
        window.DT_SAVED_ADDRESSES = window.b2bAddresses;
        var defBill =
            addresses.find(function (a) {
                return String(a.address_type || '').toLowerCase() === 'billing';
            }) || addresses[0];
        if (defBill && window.b2bUser) {
            if (defBill.address_line1) {
                window.b2bUser.address = defBill.address_line1;
                window.b2bUser.address_line1 = defBill.address_line1;
            }
            if (defBill.city) window.b2bUser.city = defBill.city;
            if (defBill.state) window.b2bUser.state = defBill.state;
            if (defBill.pincode) window.b2bUser.pincode = defBill.pincode;
            if (defBill.recipient_name) {
                window.b2bUser.companyName = defBill.recipient_name;
                window.b2bUser.company_name = defBill.recipient_name;
            }
        }
        renderSavedAddressesGrid(window.b2bAddresses, window.b2bUser);
    }

    function renderSavedAddressesGrid(addresses, user) {
        populateIndianStatesDropdowns();
        user = user || window.b2bUser || {};
        var countBadge = document.getElementById('wsAddressCountBadge');
        var list = Array.isArray(addresses) ? addresses : [];
        if (countBadge) countBadge.textContent = String(list.length);

        var grid = document.getElementById('wsUserAddressListContainer');
        if (!grid || !Array.isArray(addresses)) return;
        if (list.length === 0) {
            grid.innerHTML =
                '<div style="grid-column:1/-1;padding:24px 16px;text-align:center;background:#FAF8F4;border:1.5px dashed #D4AF37;border-radius:12px;color:#64748B;">' +
                '<div style="font-weight:800;color:#111827;font-size:0.92rem;margin-bottom:4px;">No Saved Delivery Addresses Yet</div>' +
                '<div style="font-size:0.78rem;margin-bottom:12px;">Add a storefront, godown, or transport hub for quick dispatch selection.</div>' +
                '<button type="button" class="dt-btn-gold" onclick="openAddAddressModal()" style="padding:7px 14px;border-radius:8px;font-size:0.78rem;font-weight:800;display:inline-flex;align-items:center;gap:5px;cursor:pointer;">' +
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>' +
                '<span>Add Delivery Address</span>' +
                '</button>' +
                '</div>';
            return;
        }
        var gstin = user.gstin || user.gst_number || '';
        var nonBillingCount = list.filter(function (a) {
            return String(a.address_type || 'shipping').toLowerCase() !== 'billing';
        }).length;
        var hasBilling = false;
        var editIcon =
            '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>';
        var checkIcon =
            '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="20 6 9 17 4 12"></polyline></svg>';
        var trashIcon =
            '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6M14 11v6"></path></svg>';
        var phoneIcon =
            '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>';

        grid.innerHTML = list
            .map(function (addr) {
                var aId = Number(addr.id || 0);
                var aType = String(addr.address_type || 'shipping').toLowerCase();
                var aDef = Number(addr.is_default || 0) === 1;
                var isBill = !hasBilling && (aType === 'billing' || (aDef && aType === 'work'));
                if (isBill) hasBilling = true;
                var recip = addr.recipient_name || user.companyName || user.name || 'Authorized Buyer';
                var l1 = addr.address_line1 || '';
                var l2 = String(addr.address_line2 || '').trim();
                var city = addr.city || 'Surat';
                var state = addr.state || 'Gujarat';
                var pin = addr.pincode || '395002';
                var phone = String(addr.phone || user.phone || '').trim();
                var labelText = isBill
                    ? 'Official Invoicing & GST Billing'
                    : aType === 'warehouse'
                      ? 'Warehouse / Transport Hub'
                      : 'Delivery Destination';
                var badgeBg = isBill ? '#FAF5E8' : aDef ? '#DCFCE7' : '#F8FAFC';
                var badgeClr = isBill ? '#8A681F' : aDef ? '#15803D' : '#475569';
                var badgeBorder = isBill ? '#D4AF37' : aDef ? '#86EFAC' : '#CBD5E1';
                var gstSuffix =
                    isBill && gstin
                        ? ' <span style="display:inline-block;margin-left:4px;color:#8A681F;">(GSTIN: <strong>' +
                          esc(gstin) +
                          '</strong>)</span>'
                        : '';

                var buttons = isBill
                    ? '<button type="button" class="dt-btn-pale ws-addr-action-btn" onclick="openEditMainAddressModal(' +
                      aId +
                      ')" style="font-size:0.72rem;padding:4px 10px;font-weight:700;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">' +
                      editIcon +
                      '<span>Edit</span></button>'
                    : '<button type="button" class="dt-btn-pale ws-addr-action-btn" onclick="openEditUserAddressModal(' +
                      aId +
                      ')" style="font-size:0.72rem;padding:4px 10px;font-weight:700;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">' +
                      editIcon +
                      '<span>Edit</span></button>' +
                      (!aDef
                          ? '<button type="button" onclick="setUserDefaultShipping(' +
                            aId +
                            ')" class="dt-btn-pale ws-addr-action-btn" style="font-size:0.70rem;padding:4px 9px;font-weight:800;color:#15803D;border-color:#86EFAC;background:#F0FDF4;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">' +
                            checkIcon +
                            '<span>Set Default</span></button>'
                          : '') +
                      (nonBillingCount > 1
                          ? '<button type="button" onclick="deleteUserAddress(' +
                            aId +
                            ')" class="ws-addr-action-btn" style="font-size:0.70rem;padding:4px 9px;font-weight:700;color:#DC2626;border:1px solid #FECACA;background:#FEF2F2;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">' +
                            trashIcon +
                            '<span>Delete</span></button>'
                          : '');

                return (
                    '<div id="wsUserAddrCard-' +
                    aId +
                    '" style="background:#FFFFFF;border:1.5px solid ' +
                    (isBill || aDef ? '#D4AF37' : '#EAE5D9') +
                    ';border-radius:12px;padding:16px;box-shadow:0 2px 8px rgba(0,0,0,0.03);display:flex;flex-direction:column;justify-content:space-between;">' +
                    '<div>' +
                    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">' +
                    '<span style="font-size:0.66rem;font-weight:800;background:' +
                    badgeBg +
                    ';color:' +
                    badgeClr +
                    ';border:1px solid ' +
                    badgeBorder +
                    ';padding:3px 9px;border-radius:6px;text-transform:uppercase;">' +
                    esc(labelText) +
                    (aDef && !isBill ? ' • DEFAULT' : '') +
                    '</span>' +
                    '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                    buttons +
                    '</div>' +
                    '</div>' +
                    '<div style="font-weight:800;font-size:0.95rem;color:#111827;margin-bottom:4px;"' +
                    (isBill ? ' id="addrPreviewBillingComp"' : '') +
                    '>' +
                    esc(recip) +
                    '</div>' +
                    '<div style="font-size:0.79rem;color:#334155;line-height:1.5;"' +
                    (isBill ? ' id="addrPreviewBillingFull"' : '') +
                    '>' +
                    esc(l1) +
                    '<br>' +
                    esc(city) +
                    ', ' +
                    esc(state) +
                    ' - ' +
                    esc(pin) +
                    gstSuffix +
                    '</div>' +
                    (l2
                        ? '<div style="font-size:0.72rem;color:#8A681F;font-weight:600;margin-top:4px;">Transporter / Note: ' +
                          esc(l2) +
                          '</div>'
                        : '') +
                    '</div>' +
                    '<div style="font-size:0.74rem;color:#64748B;margin-top:10px;padding-top:8px;border-top:1px dashed #EAE5D9;display:flex;align-items:center;gap:5px;"' +
                    (isBill ? ' id="addrPreviewBillingAttn"' : '') +
                    '>' +
                    phoneIcon +
                    '<span>Attn: ' +
                    esc(recip) +
                    (phone ? ' (' + esc(phone) + ')' : '') +
                    '</span></div>' +
                    '</div>'
                );
            })
            .join('');
    }

    function getOrderByKey(key) {
        var target = String(key == null ? '' : key).trim();
        var getters = [];
        try {
            if (typeof window.DT_ORDER_LIST_GETTER === 'function') {
                var own = window.DT_ORDER_LIST_GETTER();
                if (Array.isArray(own)) getters = getters.concat(own);
            }
        } catch (e) {
            console.debug('DT_B2B getOrderByKey getter failed:', e);
        }
        if (Array.isArray(window.b2bOrders)) getters = getters.concat(window.b2bOrders);
        if (!target) return getters[0] || null;
        return (
            getters.find(function (o) {
                return o && (String(o.id || '') === target || String(o.order_number || '') === target);
            }) ||
            getters[0] ||
            null
        );
    }

    window.dtOpenOrderDetails = function (elOrKey) {
        var key =
            elOrKey && typeof elOrKey === 'object' && elOrKey.getAttribute
                ? elOrKey.getAttribute('data-order-key')
                : elOrKey;
        var ord = getOrderByKey(key);
        if (!ord) return;
        if (typeof window.viewOrderDetails === 'function') {
            window.viewOrderDetails(ord);
        }
    };

    window.dtOpenOrderInvoice = function (elOrKey) {
        var key =
            elOrKey && typeof elOrKey === 'object' && elOrKey.getAttribute
                ? elOrKey.getAttribute('data-order-key')
                : elOrKey;
        var ord = getOrderByKey(key);
        if (!ord) return;
        if (typeof window.openBillInvoiceModal === 'function') {
            window.openBillInvoiceModal(ord);
        } else {
            openRealInvoiceModal(ord, detectChannel());
        }
    };

    window.dtRepeatOrderById = function (elOrKey) {
        var key =
            elOrKey && typeof elOrKey === 'object' && elOrKey.getAttribute
                ? elOrKey.getAttribute('data-order-key')
                : elOrKey;
        var ord = getOrderByKey(key);
        if (!ord) return;
        if (typeof window.repeatWholesaleOrder === 'function') {
            window.repeatWholesaleOrder(ord);
        }
    };

    function syncOrderAndTrackingFilterCounts(orders) {
        var list = Array.isArray(orders) ? orders : Array.isArray(window.b2bOrders) ? window.b2bOrders : [];
        var cAll = list.length;
        var cTransit = 0;
        var cDelivered = 0;
        var cProcessing = 0;
        list.forEach(function (o) {
            var b = classifyOrderBucket(o);
            if (b === 'delivered') cDelivered++;
            else if (b === 'in_transit') cTransit++;
            else if (b === 'processing') cProcessing++;
        });

        var orderBtns = document.querySelectorAll(
            '#tabPaneOrders .ws-orders-filter-btns .ws-rep-filter-btn, #tabPaneOrders .ws-filter-pill-group .ws-rep-filter-btn'
        );
        orderBtns.forEach(function (btn) {
            var oc = String(btn.getAttribute('onclick') || '').toLowerCase();
            if (oc.indexOf("'all'") !== -1) btn.textContent = 'All Orders (' + cAll + ')';
            else if (oc.indexOf("'shipped'") !== -1 || oc.indexOf("'in_transit'") !== -1)
                btn.textContent = 'Shipped (' + cTransit + ')';
            else if (oc.indexOf("'delivered'") !== -1) btn.textContent = 'Delivered (' + cDelivered + ')';
            else if (oc.indexOf("'processing'") !== -1) btn.textContent = 'Processing (' + cProcessing + ')';
        });

        var trackBtns = document.querySelectorAll('#tabPaneTracking .ws-filter-pill-group .ws-rep-filter-btn');
        trackBtns.forEach(function (btn) {
            var oc = String(btn.getAttribute('onclick') || '').toLowerCase();
            if (oc.indexOf("'all'") !== -1) btn.textContent = 'All (' + cAll + ')';
            else if (oc.indexOf("'shipped'") !== -1 || oc.indexOf("'in_transit'") !== -1)
                btn.textContent = 'In Transit (' + cTransit + ')';
            else if (oc.indexOf("'delivered'") !== -1) btn.textContent = 'Delivered (' + cDelivered + ')';
            else if (oc.indexOf("'processing'") !== -1) btn.textContent = 'Processing (' + cProcessing + ')';
        });
    }

    function extractOrderCategoryNames(o) {
        var names = [];
        if (!o) return names;
        if (o.category) names.push(String(o.category).trim());
        if (o.category_name) names.push(String(o.category_name).trim());
        if (Array.isArray(o.items)) {
            o.items.forEach(function (it) {
                if (it && it.category) names.push(String(it.category).trim());
                if (it && it.category_name) names.push(String(it.category_name).trim());
            });
        }
        return names.filter(function (v, idx, arr) {
            return v && arr.indexOf(v) === idx;
        });
    }

    function syncReportCategoryPills(orders, activeCategory) {
        var wrap = document.querySelector('#tabPaneReports .ws-filter-pill-group');
        if (!wrap) return;
        var list = Array.isArray(orders) ? orders : Array.isArray(window.b2bOrders) ? window.b2bOrders : [];
        var counts = {};
        var displayNames = {};
        list.forEach(function (o) {
            var cats = extractOrderCategoryNames(o);
            if (cats.length === 0 && o.productName) {
                var matched = (window.allProducts || []).find(function (p) {
                    return (
                        p &&
                        (String(p.sku || '') === String(o.sku || '') ||
                            String(p.name || p.title || '').toLowerCase() === String(o.productName || '').toLowerCase())
                    );
                });
                if (matched && (matched.category || matched.category_name)) {
                    cats.push(String(matched.category || matched.category_name).trim());
                }
            }
            cats.forEach(function (cn) {
                var k = cn.toLowerCase();
                if (!displayNames[k]) displayNames[k] = cn;
                counts[k] = (counts[k] || 0) + 1;
            });
        });

        var curFilter = String(activeCategory || 'all')
            .toLowerCase()
            .trim();
        var catKeys = Object.keys(displayNames);
        if (catKeys.length === 0 && Array.isArray(window.allAvailableCategories)) {
            window.allAvailableCategories.forEach(function (c) {
                if (!c || !c.name) return;
                var k = String(c.name).trim().toLowerCase();
                if (!displayNames[k]) {
                    displayNames[k] = String(c.name).trim();
                    counts[k] = 0;
                }
            });
            catKeys = Object.keys(displayNames);
        }

        var html =
            '<button type="button" class="ws-rep-filter-btn' +
            (curFilter === 'all' ? ' active' : '') +
            '" data-report-cat="all" onclick="if(typeof filterReportsByCategory===\'function\'){filterReportsByCategory(\'all\', this);}">All Categories (' +
            list.length +
            ')</button>';
        catKeys.forEach(function (k) {
            var lbl = displayNames[k];
            var cnt = counts[k] || 0;
            var isAct = curFilter === k;
            html +=
                '<button type="button" class="ws-rep-filter-btn' +
                (isAct ? ' active' : '') +
                '" data-report-cat="' +
                esc(lbl) +
                "\" onclick=\"if(typeof filterReportsByCategory==='function'){filterReportsByCategory(this.getAttribute('data-report-cat'), this);}\">" +
                esc(lbl) +
                (cnt > 0 ? ' (' + cnt + ')' : '') +
                '</button>';
        });
        wrap.innerHTML = html;
    }

    function matchOrderByStatusAndQuery(o, statusFilter, searchQuery) {
        if (!o) return false;
        var sf = String(statusFilter || 'all')
            .toLowerCase()
            .trim();
        var matchStatus = true;
        if (sf && sf !== 'all') {
            var b = classifyOrderBucket(o);
            if (sf === 'shipped' || sf === 'in_transit' || sf === 'dispatched') matchStatus = b === 'in_transit';
            else if (sf === 'delivered' || sf === 'completed') matchStatus = b === 'delivered';
            else if (sf === 'processing' || sf === 'pending' || sf === 'confirmed') matchStatus = b === 'processing';
            else matchStatus = String(o.status || o.fulfillment_status || '').toLowerCase() === sf;
        }
        var q = String(searchQuery || '')
            .toLowerCase()
            .trim();
        if (!q) return matchStatus;
        var hay = [
            o.id,
            o.order_number,
            o.productName,
            o.sku,
            o.courier,
            o.courier_name,
            o.awb,
            o.tracking_number,
            o.category,
        ]
            .map(function (v) {
                return String(v || '').toLowerCase();
            })
            .join(' ');
        return matchStatus && hay.indexOf(q) !== -1;
    }

    function matchReportOrderByCategoryAndQuery(o, catFilter, searchQuery) {
        if (!o) return false;
        var cf = String(catFilter || 'all')
            .toLowerCase()
            .trim();
        var matchCat = true;
        if (cf && cf !== 'all') {
            var cats = extractOrderCategoryNames(o).map(function (c) {
                return c.toLowerCase();
            });
            if (
                cats.indexOf(cf) !== -1 ||
                cats.some(function (c) {
                    return c.indexOf(cf) !== -1 || cf.indexOf(c) !== -1;
                })
            ) {
                matchCat = true;
            } else {
                var matched = (window.allProducts || []).find(function (p) {
                    return (
                        p &&
                        (String(p.sku || '') === String(o.sku || '') ||
                            String(p.name || p.title || '').toLowerCase() === String(o.productName || '').toLowerCase())
                    );
                });
                var pCat = matched ? String(matched.category || matched.category_name || '').toLowerCase() : '';
                matchCat =
                    (pCat && (pCat === cf || pCat.indexOf(cf) !== -1)) ||
                    String(o.productName || '')
                        .toLowerCase()
                        .indexOf(cf) !== -1;
            }
        }
        var q = String(searchQuery || '')
            .toLowerCase()
            .trim();
        if (!q) return matchCat;
        var hay = [o.id, o.order_number, o.productName, o.sku, o.hsn, o.payment, o.category]
            .map(function (v) {
                return String(v || '').toLowerCase();
            })
            .join(' ');
        return matchCat && hay.indexOf(q) !== -1;
    }

    function hydrateDashboard(channel, orders, crmContacts) {
        orders = Array.isArray(orders) ? orders : Array.isArray(window.b2bOrders) ? window.b2bOrders : [];
        var kpis = window.b2bKpis || {};
        var wallet = window.b2bWallet || {};
        var user = window.b2bUser || {};

        var totalOrders = orders.length || Number(kpis.total_orders || 0);
        var pendingOrders = 0;
        var totalUnits = 0;
        var lifetimeSpend = 0;
        if (orders.length > 0) {
            orders.forEach(function (o) {
                var amt = Number(o.total_amount || o.total || 0);
                lifetimeSpend += amt;
                totalUnits += Number(o.qty || o.items_count || 1);
                var st = String(o.fulfillment_status || o.status || '').toLowerCase();
                if (
                    st === 'pending' ||
                    st === 'processing' ||
                    st === 'unfulfilled' ||
                    st === 'in_transit' ||
                    st === 'in transit' ||
                    st === 'dispatched' ||
                    st === 'shipped'
                ) {
                    pendingOrders++;
                }
            });
        } else {
            pendingOrders = Number(kpis.pending_orders || 0);
            totalUnits = Number(kpis.total_units || 0);
            lifetimeSpend = Number(kpis.lifetime_spend || 0);
        }

        var walletBal = Number(wallet.balance || 0);
        var credLim = Number(kpis.credit_limit != null ? kpis.credit_limit : user.credit_limit || 0);
        var outBal = Number(
            kpis.outstanding_balance != null ? kpis.outstanding_balance : user.outstanding_balance || 0
        );
        var availBal = Math.max(0, credLim - outBal) + walletBal;
        var totalCoins =
            Number(wallet.verified_orders_count || 0) > 0 && Number(wallet.silk_coins || 0) > 0
                ? Number(wallet.silk_coins)
                : orders.length > 0
                  ? orders.reduce(function (s, o) {
                        var st = String(o.fulfillment_status || o.status || '').toLowerCase();
                        if (st === 'cancelled' || st === 'refunded' || st === 'returned') return s;
                        var a = Number(o.total_amount || o.total || 0);
                        return s + (a >= 100 ? Math.floor(a / 100) : 0);
                    }, 0)
                  : Math.floor(lifetimeSpend / 100);
        var isSilver = totalOrders >= 50;
        var remaining = Math.max(0, 50 - totalOrders);
        var pct = Math.min(100, Math.round((totalOrders / 50) * 100));

        var el = function (id) {
            return document.getElementById(id);
        };
        if (el('wsTierRibbonText')) el('wsTierRibbonText').textContent = isSilver ? 'SILVER VIP' : 'NON VIP';
        if (el('statVal1')) {
            el('statVal1').textContent =
                channel === 'retailer'
                    ? isSilver
                        ? 'Tier 2 (Silver)'
                        : 'Tier 1 (1–50 Orders)'
                    : isSilver
                      ? 'Tier 2'
                      : 'Tier 1';
        }
        if (el('statPill1')) el('statPill1').textContent = totalOrders + ' / 50 Orders';
        if (el('statVal2')) el('statVal2').textContent = totalOrders.toLocaleString('en-IN');
        if (el('statPill2')) el('statPill2').textContent = pendingOrders + ' In Progress';
        if (el('statVal3'))
            el('statVal3').innerHTML =
                totalUnits.toLocaleString('en-IN') +
                ' <span style="font-size:0.85rem;font-weight:700;color:var(--ws-text-muted);">Pcs</span>';
        if (el('statPill3'))
            el('statPill3').textContent = channel === 'wholesale' ? 'Consignments' : totalOrders + ' Consignments';
        if (el('statVal4')) el('statVal4').textContent = '₹' + Math.round(lifetimeSpend).toLocaleString('en-IN');
        if (el('navOrdersCount')) el('navOrdersCount').textContent = String(totalOrders);
        if (channel === 'reseller' && el('navCustomersCount')) {
            var crmList = Array.isArray(crmContacts)
                ? crmContacts
                : Array.isArray(window.resellerCrmContacts)
                  ? window.resellerCrmContacts
                  : [];
            el('navCustomersCount').textContent = String(crmList.length);
        }
        if (el('walletAvailableBalance'))
            el('walletAvailableBalance').textContent = '₹' + Math.round(availBal).toLocaleString('en-IN');
        if (el('walletTotalCoins')) el('walletTotalCoins').textContent = totalCoins.toLocaleString('en-IN');

        if (el('vipTierOrdersBadge')) el('vipTierOrdersBadge').textContent = totalOrders + ' / 50 Orders Completed';
        if (el('vipTierActiveTitle'))
            el('vipTierActiveTitle').textContent = isSilver ? 'Tier 2: Silver' : 'Tier 1: Non-VIP';
        if (el('vipTierProgressMsg')) {
            el('vipTierProgressMsg').innerHTML =
                remaining > 0
                    ? 'Complete <strong>' +
                      remaining +
                      ' more ' +
                      (remaining === 1 ? 'order' : 'orders') +
                      '</strong> to automatically unlock <strong>Tier 2: Silver</strong> with an extra margin rebate!'
                    : 'Unlocked <strong>Tier 2: Silver</strong> benefits with extra margin rebate!';
        }
        if (el('vipTierProgressBar')) el('vipTierProgressBar').style.width = pct + '%';

        renderFullWalletPassbook();
        renderSavedAddressesGrid(window.b2bAddresses, user);
        syncPartnerProfileAndTaxDom(user, channel, orders);
        syncOrderAndTrackingFilterCounts(orders);
        syncReportCategoryPills(orders, 'all');
        syncSupportOrderDropdown(orders);
        updateNotificationBellState(orders, window.b2bTickets);
        if (typeof window.dtInitPersonalLinkWidget === 'function') {
            window.dtInitPersonalLinkWidget(false);
        }
    }

    function isBakedPlaceholderName(val) {
        var s = String(val || '')
            .trim()
            .toLowerCase();
        return s === '' || s === 'wholesale partner' || s === 'b2b retailer' || s === 'reseller partner';
    }

    function isBakedPlaceholderEmail(val) {
        var s = String(val || '')
            .trim()
            .toLowerCase();
        return (
            s === '' || s === 'wholesale@dtbrands.in' || s === 'retailer@dtbrands.in' || s === 'reseller@dtbrands.in'
        );
    }

    var lastSqlGstKey = null;
    var GST_STATE_CODES = {
        '01': 'Jammu & Kashmir',
        '02': 'Himachal Pradesh',
        '03': 'Punjab',
        '04': 'Chandigarh',
        '05': 'Uttarakhand',
        '06': 'Haryana',
        '07': 'Delhi',
        '08': 'Rajasthan',
        '09': 'Uttar Pradesh',
        10: 'Bihar',
        11: 'Sikkim',
        12: 'Arunachal Pradesh',
        13: 'Nagaland',
        14: 'Manipur',
        15: 'Mizoram',
        16: 'Tripura',
        17: 'Meghalaya',
        18: 'Assam',
        19: 'West Bengal',
        20: 'Jharkhand',
        21: 'Odisha',
        22: 'Chhattisgarh',
        23: 'Madhya Pradesh',
        24: 'Gujarat',
        25: 'Daman & Diu',
        26: 'Dadra & Nagar Haveli',
        27: 'Maharashtra',
        28: 'Andhra Pradesh',
        29: 'Karnataka',
        30: 'Goa',
        31: 'Lakshadweep',
        32: 'Kerala',
        33: 'Tamil Nadu',
        34: 'Puducherry',
        35: 'Andaman & Nicobar',
        36: 'Telangana',
        37: 'Andhra Pradesh',
        38: 'Ladakh',
        97: 'Other Territory',
    };
    var GSTIN_FORMAT_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

    function validateGstinValue(raw) {
        var val = String(raw || '')
            .toUpperCase()
            .replace(/[^0-9A-Z]/g, '')
            .slice(0, 15);
        var prefix = val.length >= 2 ? val.substring(0, 2) : '';
        var stName = prefix ? GST_STATE_CODES[prefix] || '' : '';
        var validFormat = GSTIN_FORMAT_RE.test(val);
        var badgeText = 'Format: 15-Digit GSTIN';
        var badgeColor = 'var(--ws-gold-primary)';
        if (val.length >= 2) {
            if (validFormat) {
                badgeText = 'Valid GSTIN' + (stName ? ' • ' + stName + ' (' + prefix + ')' : ' (' + prefix + ')');
                badgeColor = '#15803D';
            } else if (val.length === 15) {
                badgeText = 'Check 15-char format (e.g. 24AAAAA0000A1Z5)';
                badgeColor = '#DC2626';
            } else if (stName) {
                badgeText = 'State: ' + stName + ' (' + prefix + ') • ' + val.length + '/15';
                badgeColor = 'var(--ws-gold-primary)';
            } else {
                badgeText = 'Code ' + prefix + ' • ' + val.length + '/15';
                badgeColor = '#B45309';
            }
        }
        return {
            val: val,
            prefix: prefix,
            stateName: stName,
            validFormat: validFormat,
            badgeText: badgeText,
            badgeColor: badgeColor,
        };
    }

    function syncPartnerProfileAndTaxDom(user, channel, orders) {
        user = user && (user.id || user.email || user.phone || user.name) ? user : window.b2bUser || null;
        channel = channel || detectChannel();
        orders = Array.isArray(orders) ? orders : Array.isArray(window.b2bOrders) ? window.b2bOrders : [];
        if (!user || (!user.id && !user.email && !user.phone)) return;

        var activeEl = document.activeElement;
        var cleanName = String(user.name || '').trim();
        var cleanPhone = String(user.rawPhone || user.phone || '')
            .replace(/[^0-9]/g, '')
            .slice(-10);
        var cleanEmail = String(user.email || '').trim();

        var hdrName = document.getElementById('headerUserName');
        if (hdrName && cleanName) hdrName.textContent = cleanName;
        var sideName = document.getElementById('sideUserName');
        if (sideName && cleanName) sideName.textContent = cleanName;

        var profName = document.getElementById('wsProfName');
        if (
            profName &&
            activeEl !== profName &&
            (isBakedPlaceholderName(profName.value) || (cleanName && profName.value !== cleanName))
        ) {
            profName.value = cleanName;
        }
        var profPhone = document.getElementById('wsProfPhone');
        if (profPhone && activeEl !== profPhone && cleanPhone && profPhone.value !== cleanPhone) {
            profPhone.value = cleanPhone;
        }
        var profEmail = document.getElementById('wsProfEmail');
        if (
            profEmail &&
            activeEl !== profEmail &&
            (isBakedPlaceholderEmail(profEmail.value) || (cleanEmail && profEmail.value !== cleanEmail))
        ) {
            profEmail.value = cleanEmail;
        }

        var roleInput = document.querySelector('#tabPaneDetails .ws-form-group input[disabled]');
        if (roleInput) {
            var ordCount = orders.length || Number((window.b2bKpis && window.b2bKpis.total_orders) || 0);
            var tierStr =
                user.tier && user.tier !== 'Standard' ? String(user.tier) : ordCount >= 50 ? 'Silver VIP' : 'Tier 1';
            var roleWord = channel === 'retailer' ? 'Retailer' : channel === 'reseller' ? 'Reseller' : 'Wholesaler';
            var kycRaw = String(user.kyc_status || 'unverified').toLowerCase();
            var kycBadge =
                kycRaw === 'verified' || kycRaw === 'approved'
                    ? 'Verified KYC'
                    : kycRaw === 'pending' && user.gstin
                      ? 'KYC Pending'
                      : kycRaw === 'rejected'
                        ? 'KYC Rejected'
                        : 'KYC Unverified';
            roleInput.value = tierStr + ' ' + roleWord + ' • ' + kycBadge;
        }

        var compEl = document.getElementById('wsCompanyName');
        var gstEl = document.getElementById('wsGstNumber');
        var gstVal = String(user.gstin || user.gst_number || '')
            .trim()
            .toUpperCase();
        var compVal = String(user.business_name || user.companyName || user.company_name || '').trim();
        var nextSqlGstKey = gstVal + '||' + compVal;
        if (lastSqlGstKey !== null && nextSqlGstKey !== lastSqlGstKey) {
            window.__dtGstDirty = false;
        }
        lastSqlGstKey = nextSqlGstKey;

        var gstFocused = activeEl === compEl || activeEl === gstEl;
        if (!window.__dtGstDirty && !gstFocused) {
            var desiredMode = gstVal ? 'gst' : 'non_gst';
            if (typeof window.selectGstMode === 'function') {
                try {
                    window.selectGstMode(desiredMode, true);
                } catch {
                    /* ignore unavailable GST mode selector */
                }
            }
            if (compEl && compVal) compEl.value = compVal;
            if (gstEl) {
                gstEl.value = gstVal;
                if (typeof window.validateGstinInput === 'function') {
                    try {
                        window.validateGstinInput(gstEl);
                    } catch {
                        /* ignore unavailable GSTIN validator */
                    }
                }
            }
        }

        // Update live SQL GST verification badge in GST Profile header
        var gstHeader = document.querySelector('#tabPaneGst .ws-card-header');
        if (gstHeader) {
            var badgeEl = document.getElementById('wsGstStatusBadge');
            if (!badgeEl) {
                badgeEl = document.createElement('span');
                badgeEl.id = 'wsGstStatusBadge';
                badgeEl.style.cssText =
                    'display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;font-size:0.72rem;font-weight:800;white-space:nowrap;';
                gstHeader.appendChild(badgeEl);
            }
            var shieldSvg =
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>';
            var isGstVerified =
                Number(user.gst_verified || 0) === 1 || String(user.kyc_status || '').toLowerCase() === 'verified';
            if (gstVal) {
                var parsedGst = validateGstinValue(gstVal);
                if (isGstVerified) {
                    badgeEl.style.background = '#DCFCE7';
                    badgeEl.style.color = '#15803D';
                    badgeEl.style.border = '1px solid #86EFAC';
                    badgeEl.innerHTML =
                        shieldSvg +
                        '<span>GSTIN Verified' +
                        (parsedGst.stateName ? ' • ' + esc(parsedGst.stateName) : '') +
                        '</span>';
                } else {
                    badgeEl.style.background = '#FEF3C7';
                    badgeEl.style.color = '#B45309';
                    badgeEl.style.border = '1px solid #FCD34D';
                    badgeEl.innerHTML =
                        shieldSvg +
                        '<span>GSTIN Saved' +
                        (parsedGst.stateName ? ' • ' + esc(parsedGst.stateName) : '') +
                        ' • Review Pending</span>';
                }
            } else {
                badgeEl.style.background = '#F1F5F9';
                badgeEl.style.color = '#475569';
                badgeEl.style.border = '1px solid #CBD5E1';
                badgeEl.innerHTML = shieldSvg + '<span>Non-GST Trader Mode</span>';
            }
        }

        var addrGstBadge = document.querySelector('#tabPaneAddress .ws-card-header .ws-status-badge');
        if (addrGstBadge) {
            var starSvg =
                '<svg width="12" height="12" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="2" style="vertical-align:-1px;margin-right:3px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';
            var isAddrGstVer =
                Number(user.gst_verified || 0) === 1 || String(user.kyc_status || '').toLowerCase() === 'verified';
            if (gstVal && isAddrGstVer) {
                addrGstBadge.style.background = '#DCFCE7';
                addrGstBadge.style.color = '#15803D';
                addrGstBadge.style.border = '1px solid #86EFAC';
                addrGstBadge.innerHTML = starSvg + '<span>GST Verified Dispatch</span>';
            } else if (gstVal) {
                addrGstBadge.style.background = '#FEF3C7';
                addrGstBadge.style.color = '#92400E';
                addrGstBadge.style.border = '1px solid #FCD34D';
                addrGstBadge.innerHTML = starSvg + '<span>GSTIN Billing Linked</span>';
            } else {
                addrGstBadge.style.background = '#FAF5E8';
                addrGstBadge.style.color = '#8A681F';
                addrGstBadge.style.border = '1px solid #D4AF37';
                addrGstBadge.innerHTML = starSvg + '<span>Verified Dispatch Hubs</span>';
            }
        }
    }

    function detectChannel() {
        var p = String(window.location.pathname || '').toLowerCase();
        if (p.indexOf('retailer') !== -1) return 'retailer';
        if (p.indexOf('reseller') !== -1) return 'reseller';
        return 'wholesale';
    }

    function classifyOrderBucket(o) {
        var st = String((o && (o.fulfillment_status || o.order_status || o.status)) || 'processing')
            .toLowerCase()
            .trim();
        if (
            st.indexOf('cancel') !== -1 ||
            st.indexOf('return') !== -1 ||
            st.indexOf('refund') !== -1 ||
            st.indexOf('fail') !== -1
        ) {
            return 'cancelled';
        }
        if (st.indexOf('deliver') !== -1 || st === 'completed' || st === 'fulfilled') {
            return 'delivered';
        }
        if (
            st.indexOf('ship') !== -1 ||
            st.indexOf('transit') !== -1 ||
            st.indexOf('dispatch') !== -1 ||
            st.indexOf('out_for') !== -1 ||
            st.indexOf('out for') !== -1 ||
            st === 'manifested'
        ) {
            return 'in_transit';
        }
        return 'processing';
    }

    function statusStageIndex(o) {
        var st = String((o && (o.fulfillment_status || o.order_status || o.status)) || 'processing')
            .toLowerCase()
            .trim();
        if (st.indexOf('cancel') !== -1 || st.indexOf('return') !== -1 || st.indexOf('refund') !== -1) return 0;
        if (st.indexOf('deliver') !== -1 || st === 'completed' || st === 'fulfilled') return 5;
        if (st.indexOf('out_for') !== -1 || st.indexOf('out for') !== -1) return 4;
        if (
            st.indexOf('dispatch') !== -1 ||
            st.indexOf('ship') !== -1 ||
            st.indexOf('transit') !== -1 ||
            st === 'manifested'
        )
            return 3;
        if (st.indexOf('pack') !== -1) return 2;
        return 1;
    }

    function badgeClassForOrder(o) {
        var b = classifyOrderBucket(o);
        if (b === 'delivered') return 'delivered';
        if (b === 'in_transit') return 'shipped';
        if (b === 'cancelled') return 'cancelled';
        return 'processing';
    }

    function updateNotificationBellState(orders, tickets) {
        orders = Array.isArray(orders) ? orders : Array.isArray(window.b2bOrders) ? window.b2bOrders : [];
        tickets = Array.isArray(tickets) ? tickets : Array.isArray(window.b2bTickets) ? window.b2bTickets : [];
        var activeShipCount = orders.filter(function (o) {
            var b = classifyOrderBucket(o);
            return b === 'in_transit' || b === 'processing';
        }).length;
        var replyCount = tickets.filter(function (t) {
            return Boolean(String(t.admin_reply || '').trim());
        }).length;
        var totalAlerts = activeShipCount + replyCount;

        var dots = document.querySelectorAll('.ws-notif-dot');
        dots.forEach(function (dot) {
            dot.style.display = totalAlerts > 0 ? 'block' : 'none';
        });
        var btns = document.querySelectorAll('.ws-hdr-icon-btn[title*="Notification"]');
        btns.forEach(function (btn) {
            btn.setAttribute('aria-label', totalAlerts > 0 ? totalAlerts + ' live updates' : 'No new notifications');
        });
    }

    function showRealNotifications() {
        var orders = Array.isArray(window.b2bOrders) ? window.b2bOrders : [];
        var tickets = Array.isArray(window.b2bTickets) ? window.b2bTickets : [];
        var transit = orders.filter(function (o) {
            return classifyOrderBucket(o) === 'in_transit';
        });
        var processing = orders.filter(function (o) {
            return classifyOrderBucket(o) === 'processing';
        });
        var replied = tickets.filter(function (t) {
            return Boolean(String(t.admin_reply || '').trim());
        });

        var parts = [];
        if (transit.length > 0)
            parts.push(transit.length + ' in transit' + (transit[0].awb ? ' (AWB ' + transit[0].awb + ')' : ''));
        if (processing.length > 0) parts.push(processing.length + ' in mill processing');
        if (replied.length > 0) parts.push(replied.length + ' support reply ready');

        var msg =
            parts.length > 0
                ? 'Live SQL Status: ' + parts.join(' • ')
                : 'All caught up — no pending dispatches or replies.';
        if (typeof window.showWsToast === 'function') {
            window.showWsToast(msg, parts.length > 0 ? 'order' : 'info');
        }
    }

    var liveSyncTimer = null;
    var liveSyncInFlight = false;
    var lastDataSignature = '';
    var lastAlertSignature = '';
    var hasServerBaseline = false;
    var lastSyncedLabel = '';

    function computeStateParts(data) {
        if (!data) return { alertSig: '', fullSig: '' };
        var ords = Array.isArray(data.orders) ? data.orders : [];
        var ordSig = ords
            .map(function (o) {
                var evLen = Array.isArray(o.shipment_events) ? o.shipment_events.length : 0;
                return [
                    o.order_number || o.id,
                    o.fulfillment_status || o.status || '',
                    o.tracking_number || o.awb || '',
                    o.courier_name || o.courier || '',
                    o.payment_status || '',
                    evLen,
                ].join(':');
            })
            .join('|');
        var tcks = Array.isArray(data.tickets) ? data.tickets : [];
        var tckSig = tcks
            .map(function (t) {
                return [
                    t.id,
                    t.status || '',
                    t.admin_reply || '',
                    t.version || 1,
                    t.message_count || (Array.isArray(t.messages) ? t.messages.length : 0),
                    t.last_message_at || t.updated_at || '',
                ].join(':');
            })
            .join('|');
        var wBal = data.wallet ? Number(data.wallet.balance || 0) : 0;
        var u = data.user || {};
        var tier = String(u.tier || '');
        var userSig = [
            u.name || '',
            u.phone || '',
            u.email || '',
            u.business_name || '',
            u.gstin || '',
            u.kyc_status || '',
            u.city || '',
            u.state || '',
        ].join(':');
        var addrs = Array.isArray(data.addresses) ? data.addresses : [];
        var addrSig = addrs
            .map(function (a) {
                return [
                    a.id || 0,
                    a.address_type || '',
                    a.recipient_name || '',
                    a.phone || '',
                    a.address_line1 || '',
                    a.city || '',
                    a.state || '',
                    a.pincode || '',
                    a.is_default || 0,
                ].join(':');
            })
            .join('|');
        var cats = Array.isArray(data.available_categories)
            ? data.available_categories
            : Array.isArray(data.categories)
              ? data.categories
              : [];
        var catSig = cats
            .map(function (c) {
                return [
                    c.id || '',
                    c.name || '',
                    c.live_product_count || c.count || 0,
                    (c.available_subcategories || c.subcategories || []).length,
                ].join(':');
            })
            .join('|');
        var prods = Array.isArray(data.products) ? data.products : [];
        var prodSig = prods
            .map(function (p) {
                return [
                    p.id,
                    p.category_id || '',
                    p.category || p.category_name || '',
                    p.subcategory || '',
                    p.effective_price ?? p.price ?? p.trade_price ?? p.wholesale_price ?? 0,
                    p.stock_qty || 0,
                ].join(':');
            })
            .join('|');
        var alertSig = [ords.length, ordSig, tcks.length, tckSig, wBal, tier].join('||');
        var fullSig = [alertSig, userSig, addrs.length, addrSig, cats.length, catSig, prods.length, prodSig].join('||');
        return { alertSig: alertSig, fullSig: fullSig };
    }

    function renderTrackingView(orders, opts) {
        opts = opts || {};
        var list = Array.isArray(orders) ? orders : Array.isArray(window.b2bOrders) ? window.b2bOrders : [];
        var heroContainer = document.getElementById('wsActiveTrackHero');
        var gridContainer = document.getElementById('wsTrackingOrdersGrid');
        var headerBadge = document.getElementById('trackHeaderBadge');
        if (!heroContainer || !gridContainer) return opts.selectedId || null;

        // 1. Update live SQL filter counts across All / In Transit / Delivered / Processing
        syncOrderAndTrackingFilterCounts(list);

        var currentOrder =
            list.find(function (o) {
                return String(o.order_number || o.id) === String(opts.selectedId || '');
            }) || list[0];

        if (!currentOrder) {
            if (headerBadge) {
                headerBadge.className = 'ws-status-badge';
                headerBadge.innerHTML =
                    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-1px;margin-right:4px;"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>Live SQL Ready';
            }
            heroContainer.innerHTML =
                '<div style="text-align:center;padding:30px 16px;">' +
                '<div style="width:52px;height:52px;border-radius:50%;background:#FAF5E8;border:1.5px solid #D4AF37;display:flex;align-items:center;justify-content:center;margin:0 auto 12px;">' +
                '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#8A681F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>' +
                '</div>' +
                '<h4 style="font-size:1.02rem;font-weight:800;color:#111827;margin-bottom:6px;">No Active Consignments to Track</h4>' +
                '<p style="font-size:0.82rem;color:#64748B;max-width:420px;margin:0 auto 16px;">Place an order from the live catalog to view real-time SQL dispatch milestones, courier assignments, and AWB tracking updates here.</p>' +
                '<button type="button" class="dt-btn-gold" style="display:inline-flex;width:auto;padding:9px 18px;border-radius:8px;font-size:0.82rem;cursor:pointer;" onclick="if(typeof openWsCatalogCategoryModal===\'function\'){openWsCatalogCategoryModal();}else if(typeof switchWsTab===\'function\'){switchWsTab(\'trending\');}">Browse Live Catalog</button>' +
                '</div>';
            gridContainer.innerHTML =
                '<div style="grid-column:1/-1;text-align:center;padding:22px;color:#64748B;font-size:0.84rem;">No consignments found in your account yet.</div>';
            return null;
        }

        var ordId = currentOrder.order_number || currentOrder.id;
        var bucket = classifyOrderBucket(currentOrder);
        var stage = statusStageIndex(currentOrder);
        var badgeCls = badgeClassForOrder(currentOrder);
        var realAwb = String(currentOrder.tracking_number || currentOrder.awb || '').trim();
        var realCourier = String(currentOrder.courier_name || currentOrder.courier || '').trim();
        var courierLabel = realCourier || (stage >= 3 ? 'Express Logistics' : 'DT Mill Dispatch Queue');
        var trackUrl = String(currentOrder.tracking_url || '').trim();
        var createdDisplay = currentOrder.created_at_display || currentOrder.date || 'Recorded';
        var destText = [
            currentOrder.city || currentOrder.shipping_city,
            currentOrder.state || currentOrder.shipping_state,
        ]
            .filter(Boolean)
            .join(', ');
        var syncClock =
            lastSyncedLabel ||
            new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

        if (headerBadge) {
            headerBadge.className = 'ws-status-badge ' + badgeCls;
            headerBadge.innerHTML =
                '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-1px;margin-right:4px;"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>' +
                esc(realAwb ? courierLabel + ' • ' + realAwb : courierLabel);
        }

        var etaText =
            bucket === 'delivered'
                ? 'Delivered' + (currentOrder.date ? ' • ' + currentOrder.date : '')
                : bucket === 'cancelled'
                  ? 'Order ' + esc(currentOrder.status || 'Cancelled')
                  : stage >= 4
                    ? 'Out for Final Delivery'
                    : stage >= 3
                      ? 'In Transit via ' + courierLabel
                      : stage === 2
                        ? 'Packed & Ready for Pickup'
                        : 'Order Queued at Surat Mill';
        var etaColor =
            bucket === 'delivered'
                ? '#15803D'
                : bucket === 'cancelled'
                  ? '#DC2626'
                  : bucket === 'in_transit'
                    ? '#1D4ED8'
                    : '#8A681F';

        var awbRowHtml = realAwb
            ? '<span style="font-weight:700;color:#111827;">' +
              esc(courierLabel) +
              '</span>' +
              '<span style="font-family:monospace;background:#FAF5E8;padding:2px 8px;border-radius:6px;border:1px solid rgba(212,175,55,0.45);font-weight:800;color:#8A681F;">AWB: ' +
              esc(realAwb) +
              '</span>' +
              '<button type="button" onclick="copyAwbNumber(\'' +
              esc(realAwb) +
              '\')" class="dt-btn-pale" style="padding:3px 8px;border-radius:6px;font-size:0.70rem;display:inline-flex;align-items:center;gap:4px;cursor:pointer;" title="Copy AWB">' +
              '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>' +
              '<span>Copy</span>' +
              '</button>' +
              (trackUrl
                  ? '<a href="' +
                    esc(trackUrl) +
                    '" target="_blank" rel="noopener noreferrer" class="dt-btn-gold" style="padding:3px 10px;border-radius:6px;font-size:0.70rem;text-decoration:none;display:inline-flex;align-items:center;gap:4px;"><span>Live Courier</span><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg></a>'
                  : '')
            : '<span style="font-weight:700;color:#334155;">' +
              esc(courierLabel) +
              '</span>' +
              '<span style="background:#FEF3C7;color:#92400E;border:1px solid #FDE68A;padding:2px 8px;border-radius:999px;font-size:0.70rem;font-weight:700;">Awaiting AWB Assignment</span>';

        var checkIcon = '<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"></polyline></svg>';
        var events = Array.isArray(currentOrder.shipment_events) ? currentOrder.shipment_events : [];
        var findEvent = function (types) {
            for (var i = events.length - 1; i >= 0; i--) {
                var et = String(events[i].event_type || '').toLowerCase();
                if (
                    types.some(function (t) {
                        return et.indexOf(t) !== -1;
                    })
                )
                    return events[i];
            }
            return null;
        };
        var evPlaced = findEvent(['order_placed', 'confirm']);
        var evPacked = findEvent(['pack', 'processing']);
        var evDispatched = findEvent(['dispatch', 'ship', 'manifest', 'transit']);
        var evDelivered = findEvent(['deliver']);

        var timelineHtml = '';
        if (bucket === 'cancelled') {
            timelineHtml =
                '<div class="ws-track-timeline">' +
                '<div class="ws-timeline-step completed">' +
                '<div class="ws-timeline-dot">' +
                checkIcon +
                '</div>' +
                '<div class="ws-timeline-title">Order Recorded in Database</div>' +
                '<div class="ws-timeline-date">' +
                esc(createdDisplay) +
                (destText ? ' • Destination: ' + esc(destText) : '') +
                '</div>' +
                '</div>' +
                '<div class="ws-timeline-step active">' +
                '<div class="ws-timeline-dot" style="background:#DC2626;box-shadow:0 0 0 4px rgba(220,38,38,0.18);">' +
                checkIcon +
                '</div>' +
                '<div class="ws-timeline-title" style="color:#DC2626;">Order ' +
                esc(currentOrder.status || 'Cancelled') +
                '</div>' +
                '<div class="ws-timeline-date">Updated in live SQL order ledger</div>' +
                '</div>' +
                '</div>';
        } else {
            var s2Class = stage >= 2 ? 'completed' : 'active';
            var s3Class = stage >= 4 ? 'completed' : stage >= 3 ? 'active' : '';
            var s4Class = stage >= 5 ? 'completed' : stage === 4 ? 'active' : '';
            timelineHtml =
                '<div class="ws-track-timeline">' +
                '<div class="ws-timeline-step completed">' +
                '<div class="ws-timeline-dot">' +
                checkIcon +
                '</div>' +
                '<div class="ws-timeline-title">Order Confirmed &amp; Proforma Recorded</div>' +
                '<div class="ws-timeline-date">' +
                esc((evPlaced && evPlaced.created_at_display) || createdDisplay) +
                (destText ? ' • Destination: ' + esc(destText) : '') +
                '</div>' +
                '</div>' +
                '<div class="ws-timeline-step ' +
                s2Class +
                '">' +
                '<div class="ws-timeline-dot">' +
                checkIcon +
                '</div>' +
                '<div class="ws-timeline-title">' +
                (stage >= 2
                    ? 'QC Inspection &amp; Sealed Packaging Completed'
                    : 'Mill QC &amp; Packaging in Progress') +
                '</div>' +
                '<div class="ws-timeline-date">' +
                esc(
                    (evPacked && evPacked.details) ||
                        (stage >= 2
                            ? 'Verified & sealed at Surat Mill' +
                              (evPacked && evPacked.created_at_display ? ' • ' + evPacked.created_at_display : '')
                            : 'Quality inspection & bale preparation queued in SQL')
                ) +
                '</div>' +
                '</div>' +
                '<div class="ws-timeline-step ' +
                s3Class +
                '">' +
                '<div class="ws-timeline-dot">' +
                checkIcon +
                '</div>' +
                '<div class="ws-timeline-title">' +
                (stage >= 3 ? 'Dispatched via ' + esc(courierLabel) : 'Courier Dispatch &amp; Waybill Handover') +
                '</div>' +
                '<div class="ws-timeline-date">' +
                (realAwb
                    ? esc(courierLabel) +
                      ' (AWB: ' +
                      esc(realAwb) +
                      ')' +
                      (evDispatched && evDispatched.created_at_display
                          ? ' • ' + esc(evDispatched.created_at_display)
                          : '')
                    : stage >= 3
                      ? 'Dispatched from Surat Mill'
                      : 'Awaiting courier assignment & AWB generation') +
                '</div>' +
                '</div>' +
                '<div class="ws-timeline-step ' +
                s4Class +
                '">' +
                '<div class="ws-timeline-dot">' +
                checkIcon +
                '</div>' +
                '<div class="ws-timeline-title">' +
                (stage >= 5
                    ? 'Delivered &amp; Consignment Accepted'
                    : stage === 4
                      ? 'Out for Final Delivery'
                      : 'Final Delivery') +
                '</div>' +
                '<div class="ws-timeline-date">' +
                (stage >= 5
                    ? esc(
                          (evDelivered && evDelivered.created_at_display) ||
                              'Delivered' + (currentOrder.date ? ' on ' + currentOrder.date : '')
                      )
                    : destText
                      ? 'Delivery destination: ' + esc(destText)
                      : 'Awaiting dispatch scan') +
                '</div>' +
                '</div>' +
                '</div>';
        }

        var auditTrailHtml = '';
        if (events.length > 0) {
            auditTrailHtml =
                '<div style="margin:12px 0 4px;background:#FFFFFF;border:1px solid var(--ws-border);border-radius:8px;padding:10px 12px;">' +
                '<div style="font-size:0.72rem;font-weight:800;color:#8A681F;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px;">Verified SQL Shipment Log (' +
                events.length +
                ')</div>' +
                events
                    .slice(-4)
                    .reverse()
                    .map(function (ev) {
                        return (
                            '<div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:6px;padding:5px 0;border-top:1px dashed #EAE5D9;font-size:0.74rem;">' +
                            '<span style="color:#111827;font-weight:600;">' +
                            esc(ev.details || ev.event_type) +
                            '</span>' +
                            '<span style="color:#64748B;white-space:nowrap;">' +
                            esc(ev.created_at_display || ev.created_at || '') +
                            '</span>' +
                            '</div>'
                        );
                    })
                    .join('') +
                '</div>';
        }

        heroContainer.innerHTML =
            '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;padding-bottom:10px;border-bottom:1px dashed var(--ws-border);">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<span class="ws-order-id-cell" style="font-size:1.05rem;font-weight:800;">' +
            esc(ordId) +
            '</span>' +
            '<span class="ws-status-badge ' +
            badgeCls +
            '" style="font-size:0.74rem;padding:3px 9px;">' +
            esc(currentOrder.status || 'Processing') +
            '</span>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<span style="font-size:0.78rem;font-weight:800;color:' +
            etaColor +
            ';">' +
            esc(etaText) +
            '</span>' +
            '<button type="button" onclick="window.DT_B2B && window.DT_B2B.refreshDashboardLive && window.DT_B2B.refreshDashboardLive(\'' +
            esc(detectChannel()) +
            '\')" class="dt-btn-pale" style="padding:3px 9px;border-radius:999px;font-size:0.68rem;font-weight:800;display:inline-flex;align-items:center;gap:4px;cursor:pointer;" title="Sync latest SQL tracking status">' +
            '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>' +
            '<span>Live SQL • ' +
            esc(syncClock) +
            '</span>' +
            '</button>' +
            '</div>' +
            '</div>' +
            '<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:14px;background:#FFFFFF;border:1px solid var(--ws-border);border-radius:10px;padding:10px 12px;box-shadow:0 1px 3px rgba(0,0,0,0.02);">' +
            '<img src="' +
            esc(currentOrder.image || '/assets/images/no-image.svg') +
            '" alt="' +
            esc(currentOrder.productName) +
            '" style="width:54px;height:68px;border-radius:6px;object-fit:cover;border:1px solid var(--ws-border);flex-shrink:0;background:#FAF8F4;" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';">' +
            '<div style="flex:1;min-width:190px;">' +
            '<h4 style="font-size:0.92rem;font-weight:800;color:#111827;margin:0 0 3px;line-height:1.3;">' +
            esc(currentOrder.productName) +
            '</h4>' +
            '<div style="font-size:0.75rem;color:#64748B;margin-bottom:6px;">Consignment Lot: <strong>' +
            Number(currentOrder.qty || 1) +
            ' Pcs</strong>' +
            (destText ? ' • To: <strong>' + esc(destText) + '</strong>' : '') +
            '</div>' +
            '<div style="font-size:0.74rem;color:#334155;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            awbRowHtml +
            '</div>' +
            '</div>' +
            '</div>' +
            timelineHtml +
            auditTrailHtml +
            '<div class="ws-dual-action-grid">' +
            '<button type="button" class="ws-btn ws-btn-primary dt-btn-gold" data-order-key="' +
            esc(ordId) +
            '" onclick="dtOpenOrderInvoice(this)">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>' +
            '<span>GST Invoice</span>' +
            '</button>' +
            '<button type="button" class="ws-btn ws-btn-secondary dt-btn-pale" data-order-key="' +
            esc(ordId) +
            '" onclick="dtOpenOrderDetails(this)">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>' +
            '<span>Order Details</span>' +
            '</button>' +
            '</div>';

        // 2. Render filterable Consignment Cards
        var filterKey = String(opts.filter || 'all').toLowerCase();
        var filteredList = list.filter(function (o) {
            if (filterKey === 'all') return true;
            var b = classifyOrderBucket(o);
            if (filterKey === 'shipped' || filterKey === 'in_transit' || filterKey === 'dispatched')
                return b === 'in_transit';
            if (filterKey === 'delivered') return b === 'delivered';
            if (filterKey === 'processing' || filterKey === 'pending') return b === 'processing';
            return b === filterKey;
        });

        gridContainer.innerHTML = '';
        if (filteredList.length === 0) {
            gridContainer.innerHTML =
                '<div style="grid-column:1/-1;text-align:center;padding:22px;background:#FAF8F4;border:1.5px dashed #D4AF37;border-radius:10px;color:#64748B;font-size:0.82rem;">' +
                'No consignments currently match this filter.' +
                '</div>';
            return ordId;
        }

        filteredList.forEach(function (o) {
            var oid = o.order_number || o.id;
            var isSelected = String(oid) === String(ordId);
            var oBadgeCls = badgeClassForOrder(o);
            var oAwb = String(o.tracking_number || o.awb || '').trim();
            var oCourier =
                String(o.courier_name || o.courier || '').trim() || (oAwb ? 'Express Courier' : 'Atelier Queue');
            var card = document.createElement('div');
            card.className = 'ws-track-order-card' + (isSelected ? ' selected' : '');
            card.onclick = function () {
                if (typeof window.selectTrackingOrder === 'function') window.selectTrackingOrder(oid);
            };
            card.innerHTML =
                '<img src="' +
                esc(o.image || '/assets/images/no-image.svg') +
                '" alt="' +
                esc(o.productName) +
                '" class="ws-track-order-img" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';">' +
                '<div class="ws-track-order-info">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">' +
                '<strong class="ws-order-id-cell" style="font-size:0.86rem;">' +
                esc(oid) +
                '</strong>' +
                '<span class="ws-status-badge ' +
                oBadgeCls +
                '" style="font-size:0.65rem;">' +
                esc(o.status || 'Processing') +
                '</span>' +
                '</div>' +
                '<div class="ws-track-order-title">' +
                esc(o.productName) +
                '</div>' +
                '<div style="font-size:0.74rem;color:var(--ws-text-muted);">' +
                esc(o.date || '') +
                ' • <strong>' +
                Number(o.qty || 1) +
                ' Pcs</strong> • ' +
                esc(oCourier) +
                (oAwb ? ' • ' + esc(oAwb) : '') +
                '</div>' +
                '<div style="font-size:0.72rem;color:var(--ws-gold-primary);font-weight:700;margin-top:2px;">' +
                (isSelected ? 'Currently Tracking' : 'Track Consignment ›') +
                '</div>' +
                '</div>';
            gridContainer.appendChild(card);
        });

        return ordId;
    }

    function startLiveSync(channel) {
        channel = channel || detectChannel();
        if (liveSyncTimer) return;
        var seedParts = computeStateParts({
            orders: window.b2bOrders,
            tickets: window.b2bTickets,
            wallet: window.b2bWallet,
            user: window.b2bUser,
            available_categories: window.allAvailableCategories || window.allCategories,
            products: window.allProducts,
        });
        if (!lastDataSignature) lastDataSignature = seedParts.fullSig;
        if (!lastAlertSignature) lastAlertSignature = seedParts.alertSig;
        var runCheck = function (quiet) {
            if (liveSyncInFlight || document.visibilityState === 'hidden') return;
            liveSyncInFlight = true;
            refreshDashboardLive(channel, { quiet: quiet }).finally(function () {
                liveSyncInFlight = false;
            });
        };
        var lastFocusRefreshTs = Date.now();
        var runFocusCheck = function () {
            if (Date.now() - lastFocusRefreshTs < 20000) return;
            lastFocusRefreshTs = Date.now();
            runCheck(true);
        };
        liveSyncTimer = setInterval(function () {
            lastFocusRefreshTs = Date.now();
            runCheck(true);
        }, 60000);
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'visible') runFocusCheck();
        });
        window.addEventListener('focus', function () {
            runFocusCheck();
        });
    }

    function syncSupportOrderDropdown(orders) {
        var sel = document.getElementById('ticketOrderId');
        if (!sel) return;
        var list = Array.isArray(orders) ? orders : Array.isArray(window.b2bOrders) ? window.b2bOrders : [];
        var prevVal = sel.value || 'General Inquiry';
        var optsHtml = '<option value="General Inquiry">General / Custom Catalog Inquiry</option>';
        list.forEach(function (o) {
            if (!o) return;
            var ordNo = String(o.order_number || o.id || '').trim();
            if (!ordNo) return;
            var pname = String(o.productName || o.product_title || 'Order').trim();
            var qty = Number(o.qty || o.items_count || 1);
            var amt = Math.round(Number(o.total_amount != null ? o.total_amount : o.total || 0));
            var label =
                ordNo +
                ' — ' +
                pname +
                ' (' +
                qty +
                ' Pcs' +
                (amt > 0 ? ', ₹' + amt.toLocaleString('en-IN') : '') +
                ')';
            optsHtml += '<option value="' + esc(ordNo) + '">' + esc(label) + '</option>';
        });
        sel.innerHTML = optsHtml;
        if (
            prevVal &&
            Array.from(sel.options).some(function (op) {
                return op.value === prevVal;
            })
        ) {
            sel.value = prevVal;
        }
    }

    var b2bTicketFilter = 'all';
    var b2bExpandedTickets = {};

    function getSupportContactInfo() {
        var pub = window.DT_PUBLIC_CONTACT || window.DT_PUBLIC_SETTINGS || {};
        var phoneRaw = String(
            pub.whatsapp_number || pub.support_phone || pub.whatsapp || pub.support_whatsapp || pub.phone || '917046363528'
        ).replace(/\D+/g, '');
        var waPhone = phoneRaw.length === 10 ? '91' + phoneRaw : phoneRaw || '917046363528';
        var brand =
            String(pub.store_title || pub.store_name || window.DT_STORE_TITLE || pub.brand_name || "DT Brand's").trim() ||
            "DT Brand's";
        return { waPhone: waPhone, brand: brand };
    }

    function renderTickets(tickets, channel) {
        syncSupportOrderDropdown(window.b2bOrders);
        channel = channel || detectChannel();
        var list = document.getElementById('wsTicketList');
        if (!list) return;
        // Preserve any in-progress reply drafts across 15s live-sync re-renders
        var savedDrafts = {};
        var focusedKey = null;
        var activeEl = document.activeElement;
        list.querySelectorAll('.ws-ticket-card[data-ticket-key]').forEach(function (card) {
            var k = card.getAttribute('data-ticket-key');
            var ta = card.querySelector('.dt-sup-reply-input');
            if (k && ta) {
                if (ta.value) savedDrafts[k] = ta.value;
                if (activeEl === ta) focusedKey = k;
            }
        });
        tickets = Array.isArray(tickets) ? tickets : [];
        window.b2bTickets = tickets;

        // Compute live KPI counts
        var totalCnt = tickets.length;
        var openCnt = 0;
        var awaitCnt = 0;
        var resolvedCnt = 0;
        tickets.forEach(function (t) {
            var st = String((t && t.status) || 'In Progress').trim().toLowerCase();
            if (st === 'resolved' || st === 'closed') resolvedCnt++;
            else if (st === 'awaiting customer') {
                openCnt++;
                awaitCnt++;
            } else {
                openCnt++;
            }
        });

        var kpiHost = document.getElementById('wsSupportKpis');
        if (kpiHost) {
            kpiHost.innerHTML =
                '<div class="dt-sup-kpi"><span class="dt-sup-kpi-val">' +
                totalCnt +
                '</span><span class="dt-sup-kpi-lbl">Total</span></div>' +
                '<div class="dt-sup-kpi is-open"><span class="dt-sup-kpi-val">' +
                openCnt +
                '</span><span class="dt-sup-kpi-lbl">Open</span></div>' +
                '<div class="dt-sup-kpi is-await"><span class="dt-sup-kpi-val">' +
                awaitCnt +
                '</span><span class="dt-sup-kpi-lbl">Awaiting You</span></div>' +
                '<div class="dt-sup-kpi is-done"><span class="dt-sup-kpi-val">' +
                resolvedCnt +
                '</span><span class="dt-sup-kpi-lbl">Resolved</span></div>';
        }
        var filterHost = document.getElementById('wsSupportFilterRow');
        if (filterHost) {
            filterHost.innerHTML =
                [
                    { key: 'all', lbl: 'All (' + totalCnt + ')' },
                    { key: 'open', lbl: 'Open (' + openCnt + ')' },
                    { key: 'awaiting', lbl: 'Replied (' + awaitCnt + ')' },
                    { key: 'resolved', lbl: 'Resolved (' + resolvedCnt + ')' },
                ]
                    .map(function (f) {
                        return (
                            '<button type="button" class="dt-sup-chip' +
                            (b2bTicketFilter === f.key ? ' is-active' : '') +
                            '" data-ticket-filter="' +
                            esc(f.key) +
                            '">' +
                            esc(f.lbl) +
                            '</button>'
                        );
                    })
                    .join('');
        }

        // Update header WhatsApp Concierge href with live brand & WhatsApp number
        var contact = getSupportContactInfo();
        var labelCh = channel === 'retailer' ? 'Retailer' : channel === 'reseller' ? 'Reseller' : 'Wholesale';
        var headerWa = document.getElementById('wsConciergeWaBtn');
        if (headerWa) {
            headerWa.href =
                'https://api.whatsapp.com/send?phone=' +
                encodeURIComponent(contact.waPhone) +
                '&text=' +
                encodeURIComponent(
                    'Hi ' + contact.brand + ', I am a registered ' + labelCh + ' partner and need support.'
                );
        }

        var filtered = tickets.filter(function (t) {
            var st = String((t && t.status) || 'In Progress').trim().toLowerCase();
            if (b2bTicketFilter === 'open') return st !== 'resolved' && st !== 'closed';
            if (b2bTicketFilter === 'awaiting') return st === 'awaiting customer';
            if (b2bTicketFilter === 'resolved') return st === 'resolved' || st === 'closed';
            return true;
        });

        if (filtered.length === 0) {
            list.innerHTML =
                '<div class="dt-sup-empty">' +
                '<div class="dt-sup-empty-icon"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg></div>' +
                '<div class="dt-sup-empty-title">' +
                (tickets.length === 0 ? 'No Support Tickets Yet' : 'No Tickets in This Filter') +
                '</div>' +
                '<div class="dt-sup-empty-sub">' +
                (tickets.length === 0
                    ? 'Raise a query in the form to connect directly with ' + esc(contact.brand) + ' Concierge Desk.'
                    : 'Try switching the filter chip above to view all conversations.') +
                '</div>' +
                '</div>';
            return;
        }

        var waIcon =
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>';
        var sendIcon =
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>';
        var checkIcon =
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';

        list.innerHTML = filtered
            .map(function (t, idx) {
                var tidKey = String(t.db_id || t.id || idx);
                var stRaw = String(t.status || 'In Progress').trim();
                var stLow = stRaw.toLowerCase();
                var isResolved = stLow === 'resolved' || stLow === 'closed';
                var isAwaiting = stLow === 'awaiting customer';
                var statusCls = isResolved ? 'is-resolved' : isAwaiting ? 'is-awaiting' : 'is-open';
                var statusText = isAwaiting ? 'Concierge Replied' : stRaw || 'In Progress';

                var msgs = Array.isArray(t.messages) && t.messages.length ? t.messages.slice() : [];
                if (msgs.length === 0 && String(t.message || '').trim()) {
                    msgs.push({
                        sender_role: 'customer',
                        sender_name: 'You',
                        message: String(t.message),
                        created_at: t.date || '',
                    });
                    if (String(t.admin_reply || '').trim()) {
                        msgs.push({
                            sender_role: 'admin',
                            sender_name: contact.brand + ' Concierge',
                            message: String(t.admin_reply),
                            created_at: t.updated_at || t.date || '',
                        });
                    }
                }
                var isExpanded =
                    b2bExpandedTickets[tidKey] !== undefined
                        ? Boolean(b2bExpandedTickets[tidKey])
                        : idx === 0 || isAwaiting;

                var threadHtml = msgs
                    .map(function (m) {
                        var isAdmin = String(m.sender_role || '').toLowerCase() === 'admin';
                        var who = isAdmin ? contact.brand + ' Concierge' : 'You';
                        var when = formatReadableDate(m.created_at || '') || '';
                        return (
                            '<div class="dt-sup-bubble ' +
                            (isAdmin ? 'is-admin' : 'is-user') +
                            '">' +
                            '<div class="dt-sup-bubble-meta"><strong>' +
                            esc(who) +
                            '</strong>' +
                            (when ? '<span>' + esc(when) + '</span>' : '') +
                            '</div>' +
                            '<div class="dt-sup-bubble-text">' +
                            esc(m.message || '') +
                            '</div>' +
                            '</div>'
                        );
                    })
                    .join('');

                var msgCountLabel = msgs.length === 1 ? '1 message' : msgs.length + ' messages';
                var refText = String(t.orderId || 'General').trim();
                var waHref =
                    'https://api.whatsapp.com/send?phone=' +
                    encodeURIComponent(contact.waPhone) +
                    '&text=' +
                    encodeURIComponent(
                        'Hi ' +
                            contact.brand +
                            ', following up on ' +
                            labelCh +
                            ' Ticket #' +
                            (t.id || '') +
                            (refText && refText !== 'General' ? ' (Order: ' + refText + ')' : '')
                    );

                return (
                    '<article class="ws-ticket-card dt-sup-card' +
                    (isAwaiting ? ' has-new-reply' : '') +
                    '" data-ticket-key="' +
                    esc(tidKey) +
                    '">' +
                    '<div class="dt-sup-card-top">' +
                    '<div class="dt-sup-id-block">' +
                    '<span class="dt-sup-code">#' +
                    esc(t.id) +
                    '</span>' +
                    '<span class="dt-sup-cat">' +
                    esc(t.category || 'General Query') +
                    '</span>' +
                    '</div>' +
                    '<span class="dt-sup-status ' +
                    statusCls +
                    '">' +
                    (isResolved ? '' : '<span class="ws-pulse-dot"></span>') +
                    '<span>' +
                    esc(statusText) +
                    '</span>' +
                    '</span>' +
                    '</div>' +
                    '<div class="dt-sup-meta-row">' +
                    '<span class="dt-sup-ref">Order: <strong>' +
                    esc(refText) +
                    '</strong></span>' +
                    '<span class="dt-sup-dot">&bull;</span>' +
                    '<span>' +
                    esc(formatReadableDate(t.updated_at || t.date || '') || 'Recent') +
                    '</span>' +
                    '<span class="dt-sup-dot">&bull;</span>' +
                    '<span>' +
                    esc(msgCountLabel) +
                    '</span>' +
                    '</div>' +
                    (!isExpanded
                        ? '<p class="dt-sup-preview">' +
                          esc(
                              (msgs.length ? msgs[msgs.length - 1].message : t.message || '').slice(0, 140)
                          ) +
                          '</p>'
                        : '') +
                    '<div class="dt-sup-thread' +
                    (isExpanded ? ' is-open' : '') +
                    '" id="dtSupThread_' +
                    esc(tidKey) +
                    '">' +
                    '<div class="dt-sup-messages">' +
                    threadHtml +
                    '</div>' +
                    '<form class="dt-sup-reply-form" data-ticket-db-id="' +
                    Number(t.db_id || 0) +
                    '" data-ticket-code="' +
                    esc(t.id || '') +
                    '">' +
                    '<textarea class="dt-sup-reply-input" rows="2" required placeholder="' +
                    (isResolved ? 'Reply to reopen this ticket...' : 'Type your follow-up message to Concierge...') +
                    '"></textarea>' +
                    '<div class="dt-sup-reply-btns">' +
                    '<button type="submit" class="dt-sup-btn-send">' +
                    sendIcon +
                    '<span>Send Reply</span></button>' +
                    (!isResolved
                        ? '<button type="button" class="dt-sup-btn-resolve" data-ticket-action="resolve" data-ticket-db-id="' +
                          Number(t.db_id || 0) +
                          '" data-ticket-code="' +
                          esc(t.id || '') +
                          '">' +
                          checkIcon +
                          '<span>Mark Resolved</span></button>'
                        : '') +
                    '</div>' +
                    '</form>' +
                    '</div>' +
                    '<div class="dt-sup-card-foot">' +
                    '<button type="button" class="dt-sup-toggle-btn" data-ticket-action="toggle" data-ticket-key="' +
                    esc(tidKey) +
                    '">' +
                    (isExpanded ? 'Hide Conversation' : 'View Thread & Reply') +
                    '</button>' +
                    '<a href="' +
                    waHref +
                    '" target="_blank" rel="noopener noreferrer" class="dt-sup-wa-link">' +
                    waIcon +
                    '<span>WhatsApp</span>' +
                    '</a>' +
                    '</div>' +
                    '</article>'
                );
            })
            .join('');

        if (filterHost && !filterHost.__dtTicketFilterBound) {
            filterHost.__dtTicketFilterBound = true;
            filterHost.addEventListener('click', function (ev) {
                var chip = ev.target && ev.target.closest ? ev.target.closest('[data-ticket-filter]') : null;
                if (!chip) return;
                window.dtFilterTickets(chip.getAttribute('data-ticket-filter') || 'all');
            });
        }
        if (!list.__dtTicketDelegated) {
            list.__dtTicketDelegated = true;
            list.addEventListener('click', function (ev) {
                var btn = ev.target && ev.target.closest ? ev.target.closest('[data-ticket-action]') : null;
                if (!btn) return;
                var act = btn.getAttribute('data-ticket-action');
                if (act === 'toggle') {
                    window.dtToggleTicketThread(btn.getAttribute('data-ticket-key') || '');
                } else if (act === 'resolve') {
                    window.dtResolveTicket(
                        Number(btn.getAttribute('data-ticket-db-id') || 0),
                        btn.getAttribute('data-ticket-code') || ''
                    );
                }
            });
            list.addEventListener('submit', function (ev) {
                var form = ev.target && ev.target.closest ? ev.target.closest('.dt-sup-reply-form') : null;
                if (!form) return;
                window.dtReplyTicket(
                    ev,
                    Number(form.getAttribute('data-ticket-db-id') || 0),
                    form.getAttribute('data-ticket-code') || ''
                );
            });
        }

        // Restore in-progress reply drafts & scroll open threads to latest message
        list.querySelectorAll('.ws-ticket-card[data-ticket-key]').forEach(function (card) {
            var k = card.getAttribute('data-ticket-key');
            var msgBox = card.querySelector('.dt-sup-messages');
            if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;
            var ta = card.querySelector('.dt-sup-reply-input');
            if (ta && k && savedDrafts[k]) {
                ta.value = savedDrafts[k];
                if (focusedKey === k) {
                    try {
                        ta.focus();
                        ta.setSelectionRange(ta.value.length, ta.value.length);
                    } catch (_e) {}
                }
            }
        });
    }

    function replyTicket(channel, ticketDbId, ticketCode, message, callbacks) {
        var payload = {
            action: 'reply_ticket',
            csrf_token: getCsrfToken(),
            db_id: Number(ticketDbId || 0),
            ticket_id: String(ticketCode || ''),
            message: String(message || '').trim(),
        };
        return fetch(getEndpoint(channel), {
            method: 'POST',
            credentials: 'same-origin',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        })
            .then(function (r) {
                return r
                    .json()
                    .catch(function () {
                        return null;
                    })
                    .then(function (data) {
                        if (!r.ok) {
                            return {
                                success: false,
                                message: (data && (data.message || data.error)) || 'Server error (' + r.status + ') sending reply.',
                            };
                        }
                        return data;
                    });
            })
            .catch(function () {
                if (callbacks && typeof callbacks.onError === 'function') {
                    callbacks.onError('Network error sending reply.');
                }
                return null;
            })
            .then(function (res) {
                if (!res) return null;
                if (res.success) {
                    if (Array.isArray(res.tickets)) {
                        window.b2bTickets = res.tickets;
                        renderTickets(res.tickets, channel);
                    }
                    if (callbacks && typeof callbacks.onSuccess === 'function') callbacks.onSuccess(res);
                } else if (callbacks && typeof callbacks.onError === 'function') {
                    callbacks.onError((res && (res.message || res.error)) || 'Could not send reply.');
                }
                return res;
            });
    }

    function resolveTicket(channel, ticketDbId, ticketCode, callbacks) {
        var payload = {
            action: 'resolve_ticket',
            csrf_token: getCsrfToken(),
            db_id: Number(ticketDbId || 0),
            ticket_id: String(ticketCode || ''),
        };
        return fetch(getEndpoint(channel), {
            method: 'POST',
            credentials: 'same-origin',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        })
            .then(function (r) {
                return r
                    .json()
                    .catch(function () {
                        return null;
                    })
                    .then(function (data) {
                        if (!r.ok) {
                            return {
                                success: false,
                                message: (data && (data.message || data.error)) || 'Server error (' + r.status + ') updating ticket.',
                            };
                        }
                        return data;
                    });
            })
            .catch(function () {
                if (callbacks && typeof callbacks.onError === 'function') {
                    callbacks.onError('Network error updating ticket.');
                }
                return null;
            })
            .then(function (res) {
                if (!res) return null;
                if (res.success) {
                    if (Array.isArray(res.tickets)) {
                        window.b2bTickets = res.tickets;
                        renderTickets(res.tickets, channel);
                    }
                    if (callbacks && typeof callbacks.onSuccess === 'function') callbacks.onSuccess(res);
                } else if (callbacks && typeof callbacks.onError === 'function') {
                    callbacks.onError((res && (res.message || res.error)) || 'Could not mark ticket resolved.');
                }
                return res;
            });
    }

    window.dtFilterTickets = function (key) {
        b2bTicketFilter = key || 'all';
        renderTickets(window.b2bTickets || [], detectChannel());
    };
    window.dtToggleTicketThread = function (key) {
        var cur = Boolean(b2bExpandedTickets[key]);
        var el = document.getElementById('dtSupThread_' + key);
        if (el) {
            cur = el.classList.contains('is-open');
        }
        b2bExpandedTickets[key] = !cur;
        renderTickets(window.b2bTickets || [], detectChannel());
    };
    window.dtReplyTicket = function (ev, dbId, code) {
        if (ev) ev.preventDefault();
        var form = ev && ev.target;
        var input = form ? form.querySelector('textarea') : null;
        var btn = form ? form.querySelector('button[type="submit"]') : null;
        var msg = input ? String(input.value || '').trim() : '';
        if (!msg) return;
        if (btn) {
            btn.disabled = true;
            btn.style.opacity = '0.7';
        }
        b2bExpandedTickets[String(dbId || code)] = true;
        replyTicket(detectChannel(), dbId, code, msg, {
            onSuccess: function (res) {
                if (input) input.value = '';
                if (typeof window.showWsToast === 'function') {
                    window.showWsToast(res.message || 'Reply sent to Concierge!', 'success');
                }
            },
            onError: function (err) {
                if (typeof window.showWsToast === 'function') window.showWsToast(err, 'error');
            },
        }).finally(function () {
            if (btn) {
                btn.disabled = false;
                btn.style.opacity = '';
            }
        });
    };
    window.dtResolveTicket = function (dbId, code) {
        if (!confirm('Mark Ticket #' + code + ' as Resolved?')) return;
        resolveTicket(detectChannel(), dbId, code, {
            onSuccess: function (res) {
                if (typeof window.showWsToast === 'function') {
                    window.showWsToast(res.message || 'Ticket marked Resolved!', 'success');
                }
            },
            onError: function (err) {
                if (typeof window.showWsToast === 'function') window.showWsToast(err, 'error');
            },
        });
    };

    function submitTicket(channel, formData, callbacks) {
        var payload = {
            action: 'create_ticket',
            csrf_token: getCsrfToken(),
            order_id: formData.order_id || 'General',
            category: formData.category || 'General Query',
            message: formData.message || '',
        };
        return fetch(getEndpoint(channel), {
            method: 'POST',
            credentials: 'same-origin',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        })
            .then(function (r) {
                return r
                    .json()
                    .catch(function () {
                        return null;
                    })
                    .then(function (data) {
                        if (!r.ok) {
                            return {
                                success: false,
                                message: (data && (data.message || data.error)) || 'Server error (' + r.status + ') creating support ticket.',
                            };
                        }
                        return data;
                    });
            })
            .catch(function () {
                if (callbacks && typeof callbacks.onError === 'function') {
                    callbacks.onError('Network error creating support ticket.');
                }
                return null;
            })
            .then(function (res) {
                if (!res) return null;
                if (res.success) {
                    var list = Array.isArray(res.tickets) ? res.tickets : null;
                    if (list) window.b2bTickets = list;
                    syncSupportOrderDropdown(window.b2bOrders);
                    if (callbacks && typeof callbacks.onSuccess === 'function') callbacks.onSuccess(res);
                } else if (callbacks && typeof callbacks.onError === 'function') {
                    callbacks.onError((res && (res.message || res.error)) || 'Could not create support ticket.');
                }
                return res;
            });
    }

    function submitCreditBoost(channel) {
        return fetch(getEndpoint(channel), {
            method: 'POST',
            credentials: 'same-origin',
            headers: getHeaders(),
            body: JSON.stringify({
                action: 'credit_limit_boost',
                csrf_token: getCsrfToken(),
                order_id: 'CREDIT-BOOST',
                category: 'Credit Limit Boost',
                message: 'Partner requested B2B credit limit review/boost on ' + channel + ' portal.',
            }),
        })
            .then(function (r) {
                return r
                    .json()
                    .catch(function () {
                        return null;
                    })
                    .then(function (data) {
                        if (!r.ok) {
                            return {
                                success: false,
                                message: (data && (data.message || data.error)) || 'Server error (' + r.status + ') requesting credit boost.',
                            };
                        }
                        return data;
                    });
            })
            .then(function (res) {
                if (res && res.success) {
                    if (Array.isArray(res.tickets)) {
                        window.b2bTickets = res.tickets;
                        renderTickets(res.tickets, channel);
                    }
                    if (typeof window.showWsToast === 'function') {
                        window.showWsToast(res.message || 'Credit Limit Boost Request logged cleanly!', 'success');
                    }
                } else if (typeof window.showWsToast === 'function') {
                    window.showWsToast(
                        (res && (res.message || res.error)) || 'Unable to log credit boost request.',
                        'error'
                    );
                }
                return res;
            })
            .catch(function () {
                if (typeof window.showWsToast === 'function') {
                    window.showWsToast('Unable to reach server for credit limit request.', 'error');
                }
                return null;
            });
    }

    var portalSyncFn = null;

    function setPortalSync(fn) {
        portalSyncFn = typeof fn === 'function' ? fn : null;
    }

    function calcRealAnalytics(orders, channel) {
        orders = Array.isArray(orders) ? orders : Array.isArray(window.b2bOrders) ? window.b2bOrders : [];
        var user = window.b2bUser || {};
        var kpis = window.b2bKpis || {};
        var totalSpend = 0;
        var totalUnits = 0;
        var totalGstRecorded = 0;
        var deliveredCount = 0;
        var inTransitCount = 0;
        var processingCount = 0;
        var cancelledCount = 0;

        var nowMs = Date.now();
        var d30 = 30 * 86400000;
        var spendLast30 = 0;
        var spendPrev30 = 0;
        var todaySpend = 0;
        var istNow;
        try {
            istNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
        } catch (_e) {
            istNow = new Date();
        }
        var todayStr =
            istNow.getFullYear() +
            '-' +
            String(istNow.getMonth() + 1).padStart(2, '0') +
            '-' +
            String(istNow.getDate()).padStart(2, '0');
        var istDayOfMonth = Math.max(1, istNow.getDate());

        var monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        var monthTotals = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        var monthUnits = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        var curYear = istNow.getFullYear();

        var catTotals = {};
        var catUnits = {};
        var courierCounts = {};

        for (var i = 0; i < orders.length; i++) {
            var o = orders[i] || {};
            var amt = Number(o.total_amount != null ? o.total_amount : o.total || 0);
            var qty = Math.max(1, Number(o.qty != null ? o.qty : o.items_count || 1));
            var gst = Number(o.gst_amount != null ? o.gst_amount : o.tax || 0);
            totalSpend += amt;
            totalUnits += qty;
            totalGstRecorded += gst;

            var st = String(o.status || o.fulfillment_status || '').toLowerCase();
            if (st === 'delivered' || st === 'completed' || st === 'fulfilled') deliveredCount++;
            else if (st === 'in transit' || st === 'in_transit' || st === 'shipped' || st === 'dispatched')
                inTransitCount++;
            else if (st === 'cancelled' || st === 'canceled' || st === 'refunded') cancelledCount++;
            else processingCount++;

            var cPartner = String(o.courier_name || o.courier || '').trim();
            if (cPartner && !/^awaiting|^dt dispatch/i.test(cPartner)) {
                courierCounts[cPartner] = (courierCounts[cPartner] || 0) + 1;
            }

            var rawDt = String(o.created_at || o.date || '');
            var dtIso = rawDt.indexOf('T') !== -1 ? rawDt : rawDt.replace(' ', 'T');
            if (rawDt && !rawDt.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(rawDt) && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:/.test(rawDt)) {
                dtIso += 'Z';
            }
            var dt = new Date(dtIso);
            if (!isNaN(dt.getTime())) {
                var age = nowMs - dt.getTime();
                if (age >= 0 && age <= d30) spendLast30 += amt;
                else if (age > d30 && age <= d30 * 2) spendPrev30 += amt;
                var ordIstStr = '';
                try {
                    var ordIst = new Date(dt.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
                    ordIstStr =
                        ordIst.getFullYear() +
                        '-' +
                        String(ordIst.getMonth() + 1).padStart(2, '0') +
                        '-' +
                        String(ordIst.getDate()).padStart(2, '0');
                } catch (_e) {
                    ordIstStr = dt.toISOString().slice(0, 10);
                }
                if (ordIstStr === todayStr) todaySpend += amt;
                if (dt.getFullYear() === curYear) {
                    monthTotals[dt.getMonth()] += amt;
                    monthUnits[dt.getMonth()] += qty;
                }
            }

            var items = Array.isArray(o.items) ? o.items : [];
            if (items.length > 0) {
                var itemSum = items.reduce(function (s, it) {
                    return (
                        s +
                        Number(
                            it.total_price != null
                                ? it.total_price
                                : Number(it.unit_price || it.price || 0) *
                                      Math.max(1, Number(it.quantity || it.qty || 1))
                        )
                    );
                }, 0);
                for (var j = 0; j < items.length; j++) {
                    var it = items[j];
                    var cName = String(it.category || o.category || 'Ethnic Wear').trim() || 'Ethnic Wear';
                    var lineRaw = Number(
                        it.total_price != null
                            ? it.total_price
                            : Number(it.unit_price || it.price || 0) * Math.max(1, Number(it.quantity || it.qty || 1))
                    );
                    var share = itemSum > 0 ? amt * (lineRaw / itemSum) : amt / items.length;
                    catTotals[cName] = (catTotals[cName] || 0) + share;
                    catUnits[cName] = (catUnits[cName] || 0) + Math.max(1, Number(it.quantity || it.qty || 1));
                }
            } else {
                var fallbackCat = String(o.category || 'Ethnic Wear').trim() || 'Ethnic Wear';
                catTotals[fallbackCat] = (catTotals[fallbackCat] || 0) + amt;
                catUnits[fallbackCat] = (catUnits[fallbackCat] || 0) + qty;
            }
        }

        var avgOrderValue = orders.length > 0 ? Math.round(totalSpend / orders.length) : 0;
        var activeDispatched = deliveredCount + inTransitCount;
        var fulfillmentPct = orders.length > 0 ? Math.round((activeDispatched / orders.length) * 1000) / 10 : 0;

        var growthText = 'No Orders Recorded Yet';
        if (orders.length > 0) {
            if (spendPrev30 > 0) {
                var delta = Math.round(((spendLast30 - spendPrev30) / spendPrev30) * 1000) / 10;
                growthText = (delta >= 0 ? '+' : '') + delta + '% vs Prior 30d';
            } else {
                growthText = orders.length + (orders.length === 1 ? ' Verified Order' : ' Verified Orders');
            }
        }

        var dispatchText =
            orders.length > 0 ? activeDispatched + ' / ' + orders.length + ' Dispatched' : 'Awaiting First Order';

        var palette = ['#8A681F', '#D4AF37', '#B45309', '#1E293B', '#0F766E', '#64748B'];
        var catKeys = Object.keys(catTotals).sort(function (a, b) {
            return catTotals[b] - catTotals[a];
        });
        var categories = [];
        if (catKeys.length === 0 || totalSpend <= 0) {
            categories.push({ name: 'No Category Orders Yet', val: 0, pct: 0, color: '#CBD5E1' });
        } else {
            var runningPct = 0;
            for (var cIdx = 0; cIdx < Math.min(catKeys.length, 5); cIdx++) {
                var key = catKeys[cIdx];
                var v = Math.round(catTotals[key]);
                var pct =
                    cIdx === Math.min(catKeys.length, 5) - 1
                        ? Math.max(0, 100 - runningPct)
                        : Math.round((catTotals[key] / totalSpend) * 100);
                runningPct += pct;
                categories.push({
                    name: key,
                    val: v,
                    units: Math.round(catUnits[key] || 0),
                    pct: pct,
                    color: palette[cIdx % palette.length],
                });
            }
        }

        var maxMonth = Math.max.apply(null, monthTotals.concat([0]));
        var monthly = monthLabels.map(function (lbl, idx) {
            var raw = Math.round(monthTotals[idx]);
            return {
                m: lbl,
                raw_val: raw,
                raw_qty: monthUnits[idx],
                val: '₹' + raw.toLocaleString('en-IN'),
                pct: maxMonth > 0 ? Math.round((raw / maxMonth) * 100) : 0,
            };
        });

        var commRate = Number(user.commission_rate || kpis.commission_rate || 15) || 15;
        var estimatedEarnings = Math.round(totalSpend * (commRate / 100));
        var dailyVelocity = orders.length > 0 ? Math.round(totalSpend / Math.max(1, istDayOfMonth)) : 0;
        var topCourierKey = Object.keys(courierCounts).sort(function (a, b) {
            return courierCounts[b] - courierCounts[a];
        })[0];
        var topCourier = topCourierKey || (orders.length > 0 ? 'Surat Dispatch Queue' : 'Awaiting Orders');

        var tierSteps = [
            { min: 0, next: 50, name: 'Tier 1: Non-VIP', nextName: 'Tier 2: Silver' },
            { min: 50, next: 250, name: 'Tier 2: Silver', nextName: 'Tier 3: Gold' },
            { min: 250, next: 450, name: 'Tier 3: Gold', nextName: 'Tier 4: Diamond' },
            { min: 450, next: 800, name: 'Tier 4: Diamond', nextName: 'Tier 5: Platinum' },
            { min: 800, next: 800, name: 'Tier 5: Platinum', nextName: 'Max Tier Reached' },
        ];
        var tObj = tierSteps[0];
        for (var ti = 0; ti < tierSteps.length; ti++) {
            if (orders.length >= tierSteps[ti].min) tObj = tierSteps[ti];
        }
        var nextTierTarget = tObj.next;
        var tierPct = nextTierTarget > 0 ? Math.min(100, Math.round((orders.length / nextTierTarget) * 100)) : 100;
        var tierRemaining = Math.max(0, nextTierTarget - orders.length);

        return {
            totalOrders: orders.length,
            totalSpend: Math.round(totalSpend),
            totalUnits: totalUnits,
            avgOrderValue: avgOrderValue,
            gstInputCredit: Math.round(totalGstRecorded),
            deliveredCount: deliveredCount,
            inTransitCount: inTransitCount,
            processingCount: processingCount,
            cancelledCount: cancelledCount,
            fulfillmentRateText: orders.length > 0 ? fulfillmentPct.toFixed(1) + '%' : '0.0%',
            growthText: growthText,
            dispatchText: dispatchText,
            topCourier: topCourier,
            todaySpend: Math.round(todaySpend),
            dailyVelocity: dailyVelocity,
            nextTierTarget: nextTierTarget,
            nextTierName: tObj.nextName,
            tierNameFull: tObj.name,
            tierPct: tierPct,
            tierRemaining: tierRemaining,
            estimatedEarnings: estimatedEarnings,
            commissionRate: commRate,
            categories: categories,
            monthly: monthly,
            channel: channel || 'wholesale',
        };
    }

    function numberToIndianWords(num) {
        var n = Math.round(Number(num || 0));
        if (!n || n <= 0) return 'Zero Rupees Only';
        var ones = [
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
        function twoDigits(v) {
            if (v < 20) return ones[v];
            return tens[Math.floor(v / 10)] + (v % 10 ? ' ' + ones[v % 10] : '');
        }
        function threeDigits(v) {
            if (v >= 100) return ones[Math.floor(v / 100)] + ' Hundred' + (v % 100 ? ' ' + twoDigits(v % 100) : '');
            return twoDigits(v);
        }
        var crore = Math.floor(n / 10000000);
        n %= 10000000;
        var lakh = Math.floor(n / 100000);
        n %= 100000;
        var thousand = Math.floor(n / 1000);
        var rest = n % 1000;
        var out = [];
        if (crore) out.push(twoDigits(crore) + ' Crore');
        if (lakh) out.push(twoDigits(lakh) + ' Lakh');
        if (thousand) out.push(twoDigits(thousand) + ' Thousand');
        if (rest) out.push(threeDigits(rest));
        return out.join(' ').trim() + ' Rupees Only';
    }

    function openRealInvoiceModal(o, _channel) {
        if (!o) return;
        var user = window.b2bUser || {};
        var norm =
            window.DT_PDF && typeof window.DT_PDF.normalizeOrder === 'function'
                ? window.DT_PDF.normalizeOrder(o, user)
                : null;
        if (window.DT_PDF) {
            window.DT_PDF.currentOrder = o;
            window.DT_PDF.currentBuyer = user;
        }
        window._dtActiveInvoiceOrder = o;

        var setText = function (id, txt) {
            var el = document.getElementById(id);
            if (el) el.textContent = txt;
        };
        var fmt = function (n) {
            return Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        };

        var buyerName = o.customer_name || user.name || 'Buyer Partner';
        var buyerCompany = norm
            ? norm.buyerName
            : user.companyName || user.company_name || user.business_name || buyerName;
        var buyerAddr = norm
            ? norm.buyerAddress
            : [user.address, user.city, user.state, user.pincode].filter(Boolean).join(', ');
        var buyerCity = String(o.shipping_city || user.city || 'Surat');
        var buyerState = norm ? norm.buyerState : user.state || 'Gujarat';
        var buyerPin = String(o.shipping_pincode || user.pincode || '395002');
        var buyerPhone = norm ? norm.buyerPhone : user.phone || '';
        var buyerGstin = norm ? norm.buyerGstin : user.gstin || user.gst_number || '';
        var orderNum = norm ? norm.orderNum : String(o.order_number || o.id || '');
        var items = norm ? norm.items : Array.isArray(o.items) ? o.items : [];
        var subtotal = norm ? norm.subtotal : Number(o.subtotal || o.total || 0);
        var taxableAmount = norm ? norm.taxableAmount : Number(o.taxable_amount || subtotal || 0);
        var tax = norm ? norm.tax : Number(o.tax || o.gst_amount || 0);
        var shipping = norm ? norm.shipping : Number(o.shipping_fee || 0);
        var discount = norm ? norm.discount : Number(o.discount || 0);
        var walletDiscount = norm ? norm.walletDiscount : Number(o.wallet_discount || 0);
        var codFee = norm ? norm.codFee : Number(o.cod_fee || 0);
        var otherCharges = norm ? norm.otherCharges : Number(o.other_charges || 0);
        var total = norm ? norm.total : Number(o.total_amount || o.total || 0);
        var paidAmount = norm ? norm.paidAmount : 0;
        var balanceAmount = norm ? norm.balanceAmount : total;

        setText('invBuyerName', buyerName);
        setText('invBuyerCompany', buyerCompany);
        setText('invBuyerAddress', buyerAddr);
        setText('invBuyerCity', buyerCity);
        setText('invBuyerState', buyerState);
        setText('invBuyerPin', buyerPin);
        setText('invBuyerAltPhone', buyerPhone || 'N/A');
        setText('invBuyerPhone', buyerPhone || 'N/A');
        setText('invBuyerGst', buyerGstin || 'Unregistered / Exempt');
        setText('invBuyerStateCode', buyerState);
        setText('invNum', orderNum);
        setText('invDate', o.date || new Date().toLocaleDateString('en-IN'));
        setText('invPlaceOfSupply', buyerState);
        setText('invShipCompany', buyerCompany);
        setText('invShipAddress', o.shipping_address || user.address || buyerAddr);
        setText('invShipCityPin', buyerCity + ' - ' + buyerPin);
        setText('invShipPhone', buyerPhone || 'N/A');

        var tbody = document.getElementById('invItemsTbody');
        var totalQty = 0;
        var taxGroups = {};
        if (tbody) {
            tbody.innerHTML = '';
            items.forEach(function (it, i) {
                var iTitle = it.title || it.product_title || it.product_name || 'Garment Lot';
                var iSku = it.sku || '';
                var iHsn = it.hsn || '5407';
                var iQty = Math.max(1, Number(it.qty || it.quantity || 1));
                var iPrice = Number(
                    it.unitPrice != null ? it.unitPrice : it.unit_price != null ? it.unit_price : it.price || 0
                );
                var iLineTotal = Number(
                    it.totalPrice != null ? it.totalPrice : it.total_price != null ? it.total_price : iQty * iPrice
                );
                var iGst = tax > 0 && subtotal > 0 ? Math.round(tax * (iLineTotal / subtotal) * 100) / 100 : 0;
                totalQty += iQty;
                if (!taxGroups[iHsn]) taxGroups[iHsn] = { taxable: 0, gst: 0 };
                taxGroups[iHsn].taxable += iLineTotal;
                taxGroups[iHsn].gst += iGst;

                var gstPctStr = tax > 0 && iLineTotal > 0 ? ((iGst / iLineTotal) * 100).toFixed(1) + '%' : 'Incl.';
                var tr = document.createElement('tr');
                tr.innerHTML =
                    '<td style="text-align:center;">' +
                    (i + 1) +
                    '</td>' +
                    '<td><strong>' +
                    esc(iTitle) +
                    '</strong>' +
                    (iSku ? '<br><span style="font-size:0.68rem;color:#64748B;">SKU: ' + esc(iSku) + '</span>' : '') +
                    '</td>' +
                    '<td style="text-align:center;">' +
                    esc(iHsn) +
                    '</td>' +
                    '<td style="text-align:right;">' +
                    iQty +
                    '</td>' +
                    '<td style="text-align:right;">' +
                    fmt(iPrice) +
                    '</td>' +
                    '<td style="text-align:right;">' +
                    fmt(iGst) +
                    ' <span style="font-size:0.68rem;color:#64748B;">(' +
                    gstPctStr +
                    ')</span></td>' +
                    '<td style="text-align:right;font-weight:700;">' +
                    fmt(iLineTotal) +
                    '</td>';
                tbody.appendChild(tr);
            });
        }

        setText('invTableTotalQty', String(totalQty));
        setText('invTableTotalGst', '₹ ' + fmt(tax));
        setText('invTableTotalAmount', '₹ ' + fmt(total));

        var isSameState =
            buyerState.toLowerCase().indexOf('gujarat') !== -1 || buyerState.toLowerCase().indexOf('24-') !== -1;
        var taxHdr = document.getElementById('invTaxTypeHeader');
        if (taxHdr) taxHdr.textContent = isSameState ? 'CGST + SGST' : 'IGST';

        var taxTbody = document.getElementById('invTaxSummaryTbody');
        if (taxTbody) {
            taxTbody.innerHTML = '';
            var hsns = Object.keys(taxGroups);
            if (hsns.length === 0) hsns = ['5407'];
            hsns.forEach(function (h) {
                var grp = taxGroups[h] || { taxable: subtotal, gst: tax };
                var rPct = grp.taxable > 0 && grp.gst > 0 ? ((grp.gst / grp.taxable) * 100).toFixed(1) + '%' : 'Incl.';
                var row = document.createElement('tr');
                row.innerHTML =
                    '<td style="text-align:left;">' +
                    esc(h) +
                    '</td>' +
                    '<td style="text-align:right;">' +
                    fmt(grp.taxable) +
                    '</td>' +
                    '<td style="text-align:center;">' +
                    rPct +
                    '</td>' +
                    '<td style="text-align:right;">' +
                    fmt(grp.gst) +
                    '</td>' +
                    '<td style="text-align:right;font-weight:700;">' +
                    fmt(grp.gst) +
                    '</td>';
                taxTbody.appendChild(row);
            });
        }

        setText('invTaxableTotalVal', fmt(taxableAmount));
        setText('invTaxIgstAmt', fmt(tax));
        setText('invTaxGrandTotal', fmt(tax));
        setText(
            'invSubTotalRight',
            '₹ ' +
                fmt(subtotal) +
                (discount > 0 ? ' (-Disc ₹' + fmt(discount) + ')' : '') +
                (walletDiscount > 0 ? ' (-Wallet ₹' + fmt(walletDiscount) + ')' : '') +
                (shipping > 0 ? ' (+Ship ₹' + fmt(shipping) + ')' : '') +
                (codFee > 0 ? ' (+COD ₹' + fmt(codFee) + ')' : '') +
                (otherCharges > 0 ? ' (+Other ₹' + fmt(otherCharges) + ')' : '')
        );
        setText('invTotalRight', '₹ ' + fmt(total));
        setText('invAmountInWords', numberToIndianWords(total));
        setText(
            'invReceived',
            '₹ ' +
                fmt(paidAmount) +
                (norm && norm.isPaid ? ' (Paid via ' + norm.paymentMethod + ')' : ' (Unpaid / COD)')
        );
        setText('invBalance', '₹ ' + fmt(balanceAmount));

        // Unify #wsBillInvoiceModal to render the EXACT shared DT_PDF classic Tax Invoice (real brand logo/details, deduped address, accurate math)
        var invContainer = document.querySelector('#wsBillInvoiceModal .ws-tax-invoice-container');
        if (invContainer && window.DT_PDF && typeof window.DT_PDF.buildInvoiceHtml === 'function') {
            var renderUnified = function (seller) {
                invContainer.innerHTML = window.DT_PDF.buildInvoiceHtml(
                    window.DT_PDF.normalizeOrder(o, user),
                    seller
                );
            };
            renderUnified(window.DT_PDF.getSeller());
            if (typeof window.DT_PDF.ensureSellerLoaded === 'function') {
                window.DT_PDF.ensureSellerLoaded(renderUnified);
            }
            invContainer.style.padding = '0';
            invContainer.style.border = 'none';
            invContainer.style.background = 'transparent';
        }
        var modalHdr = document.querySelector('#wsBillInvoiceModal .ws-modal-header');
        if (modalHdr && !modalHdr.querySelector('#wsInvWaShareBtn')) {
            var btnGroup = modalHdr.querySelector('div:last-child');
            if (btnGroup) {
                var waBtn = document.createElement('button');
                waBtn.type = 'button';
                waBtn.id = 'wsInvWaShareBtn';
                waBtn.className = 'ws-btn ws-btn-sm';
                waBtn.style.cssText =
                    'display:inline-flex;align-items:center;gap:5px;font-weight:800;padding:6px 12px;font-size:0.76rem;border-radius:999px;background:#15803D;color:#FFFFFF;border:none;cursor:pointer;';
                waBtn.textContent = 'WhatsApp';
                waBtn.addEventListener('click', function () {
                    if (window.DT_PDF && typeof window.DT_PDF.shareInvoiceWhatsApp === 'function') {
                        window.DT_PDF.shareInvoiceWhatsApp(
                            window.DT_PDF.currentOrder || window._dtActiveInvoiceOrder || o,
                            window.DT_PDF.currentBuyer || window.b2bUser || {}
                        );
                    }
                });
                btnGroup.insertBefore(waBtn, btnGroup.firstChild);
            }
        }

        if (typeof window.showModal === 'function') {
            window.showModal('wsBillInvoiceModal');
        } else {
            var ov = document.getElementById('wsBillInvoiceModal');
            if (ov) {
                ov.classList.add('active');
                ov.style.setProperty('display', 'flex', 'important');
                ov.style.setProperty('opacity', '1', 'important');
                ov.style.setProperty('visibility', 'visible', 'important');
                ov.style.setProperty('pointer-events', 'auto', 'important');
                ov.style.setProperty('z-index', '2500000', 'important');
            }
        }
        var invWrap = document.querySelector('#wsBillInvoiceModal .ws-tax-invoice-wrapper');
        if (invWrap) invWrap.scrollTop = 0;
    }

    function exportRealWalletCsv(channel) {
        var wallet = window.b2bWallet || {};
        var kpis = window.b2bKpis || {};
        var user = window.b2bUser || {};
        var txns = Array.isArray(wallet.transactions) ? wallet.transactions : [];
        var bal = Number(wallet.balance || 0);
        var pend = Number(wallet.pending_payout || 0);
        var cred = Number(kpis.credit_limit || user.credit_limit || 0);

        var lines = [
            ['Transaction Ref', 'Date', 'Type', 'Particulars', 'Status', 'Amount (INR)', 'Balance After (INR)'].join(
                ','
            ),
        ];
        if (txns.length === 0) {
            lines.push(
                [
                    '"WALLET-SUMMARY"',
                    '"' + new Date().toISOString().slice(0, 10) + '"',
                    '"SUMMARY"',
                    '"Wallet Cash Balance: Rs ' +
                        bal.toFixed(2) +
                        ' | Credit Limit: Rs ' +
                        cred.toFixed(2) +
                        ' | Pending Payout: Rs ' +
                        pend.toFixed(2) +
                        '"',
                    '"Active"',
                    '"' + bal.toFixed(2) + '"',
                    '"' + bal.toFixed(2) + '"',
                ].join(',')
            );
        } else {
            txns.forEach(function (t) {
                var safeCell = function (v) {
                    return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
                };
                lines.push(
                    [
                        safeCell(t.reference || 'TXN-' + (t.id || '')),
                        safeCell(t.created_at || ''),
                        safeCell(String(t.transaction_type || t.type || 'entry').toUpperCase()),
                        safeCell(t.reference_note || t.description || 'Wallet Ledger Entry'),
                        safeCell(t.status || 'completed'),
                        safeCell(Number(t.amount || 0).toFixed(2)),
                        safeCell(Number(t.balance_after || 0).toFixed(2)),
                    ].join(',')
                );
            });
        }
        var blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download =
            'DT_Brands_' +
            String(channel || 'b2b') +
            '_Wallet_Statement_' +
            new Date().toISOString().slice(0, 10) +
            '.csv';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            if (a.parentNode) a.parentNode.removeChild(a);
            URL.revokeObjectURL(url);
        }, 800);
        if (typeof window.showWsToast === 'function') {
            window.showWsToast(
                'Real database wallet statement exported (' + txns.length + ' ledger entries).',
                'success'
            );
        }
    }

    function refreshDashboardLive(channel, opts) {
        opts = opts || {};
        channel = channel || detectChannel();
        return fetch(getEndpoint(channel) + '?action=get_dashboard&_t=' + Date.now(), {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
        })
            .then(function (r) {
                return r
                    .json()
                    .catch(function () {
                        return null;
                    })
                    .then(function (data) {
                        if (!r.ok) {
                            return {
                                success: false,
                                message: (data && (data.message || data.error)) || 'Server error (' + r.status + ') requesting credit boost.',
                            };
                        }
                        return data;
                    });
            })
            .then(function (res) {
                if (!res || !res.success) return res;
                var sigParts = computeStateParts(res);
                var nextSig = sigParts.fullSig;
                var nextAlertSig = sigParts.alertSig;
                lastSyncedLabel = new Date().toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                });
                if (hasServerBaseline && opts.quiet && lastDataSignature && nextSig === lastDataSignature) {
                    return res;
                }
                var hadPriorBaseline = hasServerBaseline;
                var changed = hadPriorBaseline && Boolean(lastDataSignature) && nextSig !== lastDataSignature;
                var changedAlert =
                    hadPriorBaseline && Boolean(lastAlertSignature) && nextAlertSig !== lastAlertSignature;
                lastDataSignature = nextSig;
                lastAlertSignature = nextAlertSig;
                hasServerBaseline = true;

                if (Array.isArray(res.orders)) window.b2bOrders = res.orders;
                if (res.user) {
                    window.b2bUser = Object.assign({}, window.b2bUser || {}, res.user, {
                        companyName:
                            res.user.business_name ||
                            res.user.companyName ||
                            res.user.name ||
                            (window.b2bUser && window.b2bUser.companyName) ||
                            '',
                        company_name: res.user.business_name || res.user.company_name || res.user.name || '',
                        gst_number: res.user.gstin || res.user.gst_number || '',
                    });
                    window.DT_CURRENT_USER = res.user;
                    window.DT_LOGGED_USER = res.user;
                    window.DT_CUSTOMER_PROFILE = res.user;
                    try {
                        localStorage.setItem('dtbrands_user', JSON.stringify(res.user));
                    } catch {
                        /* ignore localStorage unavailability */
                    }
                }
                if (res.kpis) window.b2bKpis = Object.assign({}, window.b2bKpis || {}, res.kpis);
                if (res.monthly) window.b2bMonthlyData = res.monthly;
                if (res.wallet) window.b2bWallet = res.wallet;
                if (Array.isArray(res.addresses)) {
                    window.b2bAddresses = res.addresses;
                    window.DT_SAVED_ADDRESSES = res.addresses;
                    var defBill =
                        res.addresses.find(function (a) {
                            return String(a.address_type || '').toLowerCase() === 'billing';
                        }) || res.addresses[0];
                    if (defBill && window.b2bUser) {
                        if (defBill.address_line1) {
                            window.b2bUser.address = defBill.address_line1;
                            window.b2bUser.address_line1 = defBill.address_line1;
                        }
                        if (defBill.city) window.b2bUser.city = defBill.city;
                        if (defBill.state) window.b2bUser.state = defBill.state;
                        if (defBill.pincode) window.b2bUser.pincode = defBill.pincode;
                        if (defBill.recipient_name && !window.b2bUser.business_name && !window.b2bUser.company_name) {
                            window.b2bUser.companyName = defBill.recipient_name;
                            window.b2bUser.company_name = defBill.recipient_name;
                        }
                    }
                }
                if (Array.isArray(res.tickets)) window.b2bTickets = res.tickets;
                if (res.personal_link) {
                    window.dtPersonalLink = res.personal_link;
                    window.DT_PERSONAL_LINK = res.personal_link;
                }
                if (channel === 'reseller' && Array.isArray(res.crm_customers)) {
                    window.resellerCrmContacts = res.crm_customers;
                }
                if (Array.isArray(res.products) && res.products.length > 0) {
                    window.allProducts = res.products;
                    window.shopProductsData = res.products;
                    window.catalogProducts = res.products;
                    window.products = res.products;
                }
                if (Array.isArray(res.categories)) {
                    window.allCategories = res.categories;
                }
                if (Array.isArray(res.available_categories)) {
                    window.allAvailableCategories = res.available_categories;
                }
                if (Array.isArray(res.available_subcategories || res.subcategories)) {
                    window.allSubCategories = res.available_subcategories || res.subcategories;
                }

                syncCatalogDomIfStale();
                hydrateDashboard(channel, window.b2bOrders, window.resellerCrmContacts);
                renderTickets(window.b2bTickets, channel);
                if (portalSyncFn) {
                    try {
                        portalSyncFn(res);
                    } catch {
                        /* ignore non-critical portal sync callback failure */
                    }
                }
                var catModal = document.getElementById('wsCatalogCategoryModal');
                if (catModal && catModal.classList.contains('active')) {
                    refreshActiveCategoryModalView();
                }
                if (typeof window.applyUnifiedCatalogFilterEngine === 'function') {
                    try {
                        window.applyUnifiedCatalogFilterEngine(false);
                    } catch {
                        /* ignore catalog filter refresh failure */
                    }
                }
                if (changedAlert && opts.quiet && typeof window.showWsToast === 'function') {
                    window.showWsToast('Live order, tracking & support update synced from SQL.', 'success');
                }
                try {
                    window.dispatchEvent(
                        new CustomEvent('dt:dashboard:refreshed', {
                            detail: { channel: channel, data: res, changed: changed },
                        })
                    );
                } catch (e) {
                    console.debug('DT_B2B dashboard refresh event dispatch failed:', e);
                }
                return res;
            })
            .catch(function () {
                return null;
            });
    }

    function toIstDateKey(raw) {
        if (!raw) return '';
        var s = String(raw).trim();
        var iso = s.indexOf('T') !== -1 ? s : s.replace(' ', 'T');
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
        if (!iso.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(iso) && /^\d{4}-\d{2}-\d{2}T\d{2}:/.test(iso)) {
            iso += 'Z';
        }
        var d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        try {
            var ist = new Date(d.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
            return (
                ist.getFullYear() +
                '-' +
                String(ist.getMonth() + 1).padStart(2, '0') +
                '-' +
                String(ist.getDate()).padStart(2, '0')
            );
        } catch (_e) {
            return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        }
    }

    function filterOrdersByDate(orders, rangeKey, customStart, customEnd) {
        orders = Array.isArray(orders) ? orders : [];
        if (!rangeKey || rangeKey === 'all') {
            return orders;
        }
        var nowIst;
        try {
            nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
        } catch (_e) {
            nowIst = new Date();
        }
        var fmtKey = function (dtObj) {
            return (
                dtObj.getFullYear() +
                '-' +
                String(dtObj.getMonth() + 1).padStart(2, '0') +
                '-' +
                String(dtObj.getDate()).padStart(2, '0')
            );
        };
        var todayKey = fmtKey(nowIst);
        var startKey = '';
        var endKey = '9999-12-31';

        if (rangeKey === 'today') {
            startKey = todayKey;
            endKey = todayKey;
        } else if (rangeKey === 'week') {
            var wk = new Date(nowIst.getFullYear(), nowIst.getMonth(), nowIst.getDate() - 6);
            startKey = fmtKey(wk);
            endKey = todayKey;
        } else if (rangeKey === 'month') {
            var mStart = new Date(nowIst.getFullYear(), nowIst.getMonth(), 1);
            startKey = fmtKey(mStart);
            endKey = todayKey;
        } else if (rangeKey === 'last_month') {
            var lmStart = new Date(nowIst.getFullYear(), nowIst.getMonth() - 1, 1);
            var lmEnd = new Date(nowIst.getFullYear(), nowIst.getMonth(), 0);
            startKey = fmtKey(lmStart);
            endKey = fmtKey(lmEnd);
        } else if (rangeKey === 'year') {
            startKey = nowIst.getFullYear() + '-01-01';
            endKey = nowIst.getFullYear() + '-12-31';
        } else if (rangeKey === 'custom' && customStart && customEnd) {
            startKey = String(customStart).slice(0, 10);
            endKey = String(customEnd).slice(0, 10);
        } else {
            return orders;
        }
        return orders.filter(function (o) {
            var key = toIstDateKey(o.created_at || o.date || '');
            if (!key) return true;
            return key >= startKey && key <= endKey;
        });
    }

    function syncCatalogDomIfStale() {
        var channel = detectChannel();
        var prods = (Array.isArray(window.allProducts) ? window.allProducts : []).filter(function (p) {
            if (!p) return false;
            if (
                channel === 'reseller' &&
                (String(p.selling_type || '').toLowerCase() === 'full_set' || p.is_purchasable === false)
            ) {
                return false;
            }
            return true;
        });
        var expectedSig = prods
            .map(function (p) {
                return [
                    Number(p.id),
                    String(p.category || p.category_name || ''),
                    String(p.subcategory || ''),
                    Math.round(Number(p.effective_price ?? p.price ?? p.trade_price ?? p.wholesale_price ?? 0)),
                    String(p.name || p.title || ''),
                    String(p.selling_type || 'single_piece'),
                    Number(p.wholesaler_mcq || 1),
                ].join('|');
            })
            .join(';;');
        var containers = ['wsTrendingSliderTrack', 'wsForYouSliderTrack'];
        var needsRebuild = false;
        var byId = new Map();
        prods.forEach(function (p) {
            byId.set(Number(p.id), p);
        });
        containers.forEach(function (cid) {
            var el = document.getElementById(cid);
            if (!el) return;
            var cards = el.querySelectorAll('.product-card[data-product-id], .product-card[data-id]');
            if (cards.length !== prods.length || (el.dataset.dtProdSig && el.dataset.dtProdSig !== expectedSig)) {
                needsRebuild = true;
                return;
            }
            for (var i = 0; i < cards.length; i++) {
                var cardEl = cards[i];
                var idAttr = Number(cardEl.getAttribute('data-product-id') || cardEl.getAttribute('data-id') || 0);
                var prodObj = byId.get(idAttr);
                if (!prodObj) {
                    needsRebuild = true;
                    break;
                }
                if (!el.dataset.dtProdSig) {
                    var titleNode = cardEl.querySelector('.card-name a, .card-name');
                    var domTitle = String((titleNode && titleNode.textContent) || '').trim();
                    var expectedTitle = String(prodObj.name || prodObj.title || '').trim();
                    var priceNode = cardEl.querySelector('.card-price');
                    var domPriceText = String((priceNode && priceNode.textContent) || '');
                    var domPriceNum = Number(domPriceText.replace(/[^0-9.]/g, '')) || 0;
                    var expectedPriceNum = Math.round(
                        Number(
                            prodObj.effective_price ??
                                prodObj.price ??
                                prodObj.trade_price ??
                                prodObj.wholesale_price ??
                                0
                        )
                    );
                    if (
                        (expectedTitle && domTitle !== expectedTitle) ||
                        (expectedPriceNum > 0 && domPriceNum !== expectedPriceNum)
                    ) {
                        needsRebuild = true;
                        break;
                    }
                }
            }
        });
        if (!needsRebuild) return;

        var renderCardHtml = function (p) {
            var pid = Number(p.id || 0);
            var price = Number(p.effective_price ?? p.price ?? p.trade_price ?? p.wholesale_price ?? 0);
            var oldP = Number(p.old_price || p.mrp || p.retail_price || 0);
            var img = p.image || p.primary_image || '/assets/images/placeholder-product.svg';
            var hasPhoto =
                typeof p.has_photo === 'boolean'
                    ? p.has_photo
                    : Boolean(img && img.indexOf('no-image') === -1 && img.indexOf('placeholder') === -1);
            var title = esc(p.name || p.title || 'Luxury Handloom Lot');
            var cat = esc(p.category || p.category_name || '');
            var subcat = esc(p.subcategory || '');
            var color = esc(p.color || '');
            var sellingType = String(p.selling_type || 'single_piece').toLowerCase();
            var isFullSet = sellingType === 'full_set';
            var fullSetPcs = Math.max(1, Number(p.full_set_pieces || p.wholesaler_mcq || p.moq || 1));
            var moqVal =
                channel === 'wholesale' && !isFullSet
                    ? Math.max(1, Number(p.wholesaler_mcq || p.moq || p.moq_single || 1))
                    : Math.max(1, Number(p.moq || p.moq_single || 1));
            var moqTxt = isFullSet ? 'Full Set (' + fullSetPcs + ' Pcs)' : moqVal > 0 ? 'MOQ: ' + moqVal + ' Pcs' : '';
            var isPurchasable = p.is_purchasable !== false;
            var badgeRaw = String(p.badge || '').trim();
            var badgeSlug = badgeRaw
                .toLowerCase()
                .replace(/\s+/g, '-')
                .replace(/[^a-z0-9_-]/g, '');
            var badgeHtml = badgeRaw
                ? '<span class="card-badge badge-' + esc(badgeSlug) + '">' + esc(badgeRaw) + '</span>'
                : '';
            var priceHtml =
                price > 0
                    ? '<span class="card-price">₹' + Math.round(price).toLocaleString('en-IN') + '</span>'
                    : '<span class="card-price card-price-ask">Price on request</span>';
            var oldHtml =
                price > 0 && oldP > price
                    ? '<span class="card-old-price">₹' + Math.round(oldP).toLocaleString('en-IN') + '</span>'
                    : '';

            return (
                '<article class="product-card" data-product-id="' +
                pid +
                '" data-category="' +
                cat +
                '" data-subcategory="' +
                subcat +
                '" data-price="' +
                price +
                '" data-selling-type="' +
                esc(sellingType) +
                '" role="listitem">' +
                '<div class="card-image-wrap">' +
                '<a href="/product.php?id=' +
                pid +
                '" style="display:block;width:100%;height:100%;">' +
                '<img src="' +
                esc(img) +
                '" alt="' +
                title +
                '" class="card-img' +
                (hasPhoto ? '' : ' card-img-empty') +
                '" loading="lazy" onerror="this.onerror=null;this.src=\'/assets/images/placeholder-product.svg\'">' +
                '</a>' +
                badgeHtml +
                '<button type="button" class="card-wishlist-btn" data-id="' +
                pid +
                '" onclick="event.stopPropagation();event.preventDefault();toggleWholesaleWishlist(' +
                pid +
                ', this)" aria-label="Wishlist ' +
                title +
                '" aria-pressed="false">' +
                '<svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>' +
                '</button>' +
                '<button type="button" class="card-mobile-qv-btn quick-view-btn" data-id="' +
                pid +
                '" onclick="event.stopPropagation();event.preventDefault();if(typeof window.openQV===\'function\'){window.openQV(' +
                pid +
                ');}else{openQuickOrderModal(' +
                pid +
                ');}" aria-label="Quick View ' +
                title +
                '">' +
                '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>' +
                '</button>' +
                '<div class="card-quick-view" aria-hidden="true">' +
                '<button type="button" class="quick-view-btn" data-id="' +
                pid +
                '" onclick="event.stopPropagation();event.preventDefault();if(typeof window.openQV===\'function\'){window.openQV(' +
                pid +
                ');}else{openQuickOrderModal(' +
                pid +
                ');}">Quick View</button>' +
                '</div>' +
                '<button type="button" class="card-share-btn" data-id="' +
                pid +
                '" aria-label="Share ' +
                title +
                '" title="Share ' +
                title +
                '" onclick="event.stopPropagation();event.preventDefault();if(typeof window.shareProductCard===\'function\'){window.shareProductCard(' +
                pid +
                ');}else{shareWholesaleProduct(' +
                pid +
                ');}">' +
                '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>' +
                '</button>' +
                '</div>' +
                '<div class="card-body">' +
                '<h2 class="card-name"><a href="/product.php?id=' +
                pid +
                '" style="color:inherit;text-decoration:none;">' +
                title +
                '</a></h2>' +
                '<div class="card-info-text-row">' +
                (color ? '<span class="card-colors-text">' + color + '</span>' : '') +
                (moqTxt ? '<span class="card-sizes-text">' + esc(moqTxt) + '</span>' : '') +
                '</div>' +
                '<div class="card-price-row">' +
                '<div class="card-price-stack">' +
                priceHtml +
                oldHtml +
                '</div>' +
                (isPurchasable
                    ? '<button type="button" class="card-smart-add-cart-btn" data-id="' +
                      pid +
                      '" onclick="event.stopPropagation();event.preventDefault();directAddWholesaleToCart(' +
                      pid +
                      ', this)" aria-label="Add ' +
                      title +
                      ' to Cart" title="Direct Add to Cart">' +
                      '<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>' +
                      '</button>'
                    : '') +
                '</div>' +
                '</div>' +
                '</article>'
            );
        };

        var html =
            prods.length > 0
                ? prods.map(renderCardHtml).join('')
                : '<div class="ws-empty-catalogue">No products are published yet. Add the catalogue in the admin panel and it appears here automatically.</div>';
        containers.forEach(function (cid) {
            var el = document.getElementById(cid);
            if (el) {
                el.innerHTML = html;
                el.dataset.dtProdSig = expectedSig;
            }
        });
        // Update live "View All (0)" counters inside B2B Overview cards
        document.querySelectorAll('button span, a span').forEach(function (sp) {
            if (/^View All \(\d+\)$/i.test((sp.textContent || '').trim())) {
                sp.textContent = 'View All (' + prods.length + ')';
            }
        });
    }

    function getCategoryVectorSvg(name) {
        var lower = String(name || '').toLowerCase();
        if (lower.indexOf('kurti') !== -1 || lower.indexOf('suit') !== -1 || lower.indexOf('dress') !== -1) {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/></svg>';
        }
        if (lower.indexOf('lehenga') !== -1 || lower.indexOf('bridal') !== -1 || lower.indexOf('gown') !== -1) {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/></svg>';
        }
        if (lower.indexOf('cotton') !== -1 || lower.indexOf('organza') !== -1) {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 12L2 9z"/></svg>';
        }
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>';
    }

    function getRealCatalogTaxonomy() {
        var channel = detectChannel();
        var prods = (Array.isArray(window.allProducts) ? window.allProducts : []).filter(function (p) {
            var st = String((p && p.status) || 'in_stock').toLowerCase();
            if (st === 'draft' || st === 'out_of_stock') return false;
            if (p.in_stock === false || Number(p.stock_qty ?? 1) <= 0) return false;
            if (
                channel === 'reseller' &&
                (String(p.selling_type || '').toLowerCase() === 'full_set' || p.is_purchasable === false)
            )
                return false;
            return true;
        });

        var metaCats =
            Array.isArray(window.allAvailableCategories) && window.allAvailableCategories.length > 0
                ? window.allAvailableCategories
                : Array.isArray(window.allCategories)
                  ? window.allCategories
                  : [];
        var metaSubs = Array.isArray(window.allSubCategories) ? window.allSubCategories : [];

        var catMap = {};
        var catOrder = [];

        metaCats.forEach(function (c) {
            var cname = String((c && c.name) || '').trim();
            if (!cname) return;
            var key = cname.toLowerCase();
            if (!catMap[key]) {
                catMap[key] = {
                    id: Number(c.id || 0),
                    name: cname,
                    slug: c.slug || '',
                    image: c.image || '',
                    prods: [],
                    subsByKey: {},
                    subOrder: [],
                };
                catOrder.push(catMap[key]);
            }
        });

        prods.forEach(function (p) {
            var cname = String(p.category || p.category_name || '').trim();
            var cid = Number(p.category_id || 0);
            if (!cname && cid <= 0) return;
            var key = cname.toLowerCase();
            var target =
                (key && catMap[key]) ||
                (cid > 0
                    ? catOrder.find(function (c) {
                          return c.id === cid;
                      })
                    : null);
            if (!target && cname) {
                target = {
                    id: cid,
                    name: cname,
                    slug: '',
                    image: p.image || p.primary_image || '',
                    prods: [],
                    subsByKey: {},
                    subOrder: [],
                };
                catMap[key] = target;
                catOrder.push(target);
            }
            if (!target) return;
            if (!target.image && (p.image || p.primary_image)) {
                target.image = p.image || p.primary_image;
            }
            target.prods.push(p);

            var subName = String(p.subcategory || '').trim();
            if (subName) {
                var sk = subName.toLowerCase();
                if (!target.subsByKey[sk]) {
                    target.subsByKey[sk] = { id: 0, name: subName, filter: subName, count: 0 };
                    target.subOrder.push(target.subsByKey[sk]);
                }
                target.subsByKey[sk].count += 1;
            }
        });

        // Merge explicit SQL subcategories rows (e.g. from subcategories table) that have >=1 matching product
        metaSubs.forEach(function (s) {
            var sName = String((s && s.name) || '').trim();
            if (!sName) return;
            var sCatId = Number(s.category_id || 0);
            var sCatName = String(s.category_name || '')
                .trim()
                .toLowerCase();
            var target =
                (sCatName && catMap[sCatName]) ||
                (sCatId > 0
                    ? catOrder.find(function (c) {
                          return c.id === sCatId;
                      })
                    : null);
            if (!target || target.prods.length === 0) return;
            var sk = sName.toLowerCase();
            if (!target.subsByKey[sk]) {
                var matchedCount = target.prods.filter(function (p) {
                    var hay = (
                        String(p.subcategory || '') +
                        ' ' +
                        String(p.title || p.name || '') +
                        ' ' +
                        String(p.fabric || '')
                    ).toLowerCase();
                    return hay.indexOf(sk) !== -1;
                }).length;
                if (matchedCount > 0) {
                    target.subsByKey[sk] = { id: Number(s.id || 0), name: sName, filter: sName, count: matchedCount };
                    target.subOrder.push(target.subsByKey[sk]);
                }
            }
        });

        var available = catOrder
            .filter(function (c) {
                return c.prods.length > 0;
            })
            .map(function (c) {
                return {
                    id: c.id,
                    name: c.name,
                    title: c.name,
                    slug: c.slug,
                    image: c.image,
                    count: c.prods.length,
                    subcategories: c.subOrder.filter(function (s) {
                        return s.count > 0;
                    }),
                };
            });

        return {
            categories: available,
            byName: catMap,
            totalProducts: prods.length,
        };
    }

    var currentCategoryModalParent = null;

    function fetchLiveCategoriesNow(channel) {
        channel = channel || detectChannel();
        return fetch('/api/categories.php?channel=' + encodeURIComponent(channel) + '&_t=' + Date.now(), {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
        })
            .then(function (r) {
                return r
                    .json()
                    .catch(function () {
                        return null;
                    })
                    .then(function (data) {
                        if (!r.ok) {
                            return {
                                success: false,
                                message: (data && (data.message || data.error)) || 'Server error (' + r.status + ') requesting credit boost.',
                            };
                        }
                        return data;
                    });
            })
            .then(function (res) {
                if (!res || !res.success) return res;
                if (Array.isArray(res.categories)) window.allCategories = res.categories;
                if (Array.isArray(res.available_categories)) window.allAvailableCategories = res.available_categories;
                if (Array.isArray(res.available_subcategories || res.subcategories)) {
                    window.allSubCategories = res.available_subcategories || res.subcategories;
                }
                var catModal = document.getElementById('wsCatalogCategoryModal');
                if (catModal && catModal.classList.contains('active')) {
                    refreshActiveCategoryModalView();
                }
                return res;
            })
            .catch(function () {
                return null;
            });
    }

    function refreshActiveCategoryModalView() {
        if (currentCategoryModalParent) {
            renderSubCategoriesModal(currentCategoryModalParent);
        } else {
            renderMainCategoriesModal();
        }
    }

    function renderMainCategoriesModal() {
        currentCategoryModalParent = null;
        var backBtn = document.getElementById('wsCatModalBackBtn');
        var titleElem = document.getElementById('wsCatModalHeaderTitle');
        var grid = document.getElementById('wsCatModalDynamicGrid');
        if (backBtn) backBtn.style.display = 'none';
        if (titleElem) titleElem.textContent = 'Available Categories';
        if (!grid) return;

        var tax = getRealCatalogTaxonomy();
        var cats = tax.categories;

        if (cats.length === 0) {
            grid.innerHTML =
                '<div style="grid-column:1/-1;text-align:center;padding:26px 14px;color:#64748B;">' +
                '<div style="font-weight:800;color:#111827;font-size:0.95rem;margin-bottom:4px;">No Available Categories in Stock</div>' +
                '<div style="font-size:0.78rem;">Active main categories will appear here automatically when inventory is available.</div>' +
                '</div>';
            return;
        }

        grid.innerHTML = '';
        cats.forEach(function (c) {
            var card = document.createElement('div');
            card.className = 'ws-cat-tile-card';
            card.setAttribute('role', 'button');
            card.setAttribute('tabindex', '0');
            card.dataset.catName = c.name;
            var subPreview =
                c.subcategories.length > 0
                    ? c.subcategories
                          .slice(0, 2)
                          .map(function (s) {
                              return s.name;
                          })
                          .join(', ')
                    : 'Direct Category Lots';
            var lotWord = c.count === 1 ? 'Lot' : 'Lots';
            card.innerHTML =
                '<div class="ws-cat-tile-icon-wrap">' +
                (c.image && c.image.indexOf('no-image') === -1 && c.image.indexOf('placeholder') === -1
                    ? '<img src="' +
                      esc(c.image) +
                      '" alt="' +
                      esc(c.name) +
                      '" style="width:100%;height:100%;object-fit:cover;border-radius:10px;" onerror="this.style.display=\'none\'">'
                    : getCategoryVectorSvg(c.name)) +
                '</div>' +
                '<div class="ws-cat-tile-content">' +
                '<div class="ws-cat-tile-title">' +
                esc(c.name) +
                '</div>' +
                '<div class="ws-cat-tile-meta">' +
                '<span class="ws-cat-count-pill">' +
                c.count +
                ' ' +
                lotWord +
                '</span>' +
                '<span class="ws-cat-sub-hint">' +
                esc(subPreview) +
                '</span>' +
                '</div>' +
                '</div>' +
                '<div class="ws-cat-tile-arrow"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></div>';
            card.onclick = function () {
                if (typeof window.selectWsCategory === 'function') {
                    window.selectWsCategory(c.name);
                } else if (c.subcategories.length > 0) {
                    renderSubCategoriesModal(c.name);
                }
            };
            grid.appendChild(card);
        });

        var allCard = document.createElement('div');
        allCard.className = 'ws-cat-tile-card all-cat';
        allCard.setAttribute('role', 'button');
        allCard.setAttribute('tabindex', '0');
        allCard.dataset.catName = 'All';
        allCard.innerHTML =
            '<div class="ws-cat-tile-icon-wrap">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>' +
            '</div>' +
            '<div class="ws-cat-tile-content">' +
            '<div class="ws-cat-tile-title">All Collections</div>' +
            '<div class="ws-cat-tile-meta"><span class="ws-cat-count-pill">' +
            tax.totalProducts +
            ' Available Lots</span></div>' +
            '</div>' +
            '<div class="ws-cat-tile-arrow"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></div>';
        allCard.onclick = function () {
            if (typeof window.selectWsCategory === 'function') window.selectWsCategory('All');
        };
        grid.appendChild(allCard);
    }

    function renderSubCategoriesModal(catName) {
        var tax = getRealCatalogTaxonomy();
        var target = tax.categories.find(function (c) {
            return (
                c.name.toLowerCase() ===
                String(catName || '')
                    .trim()
                    .toLowerCase()
            );
        });
        if (!target) {
            renderMainCategoriesModal();
            return;
        }
        if (!target.subcategories || target.subcategories.length === 0) {
            if (typeof window.selectWsSubCategory === 'function') {
                window.selectWsSubCategory(target.name, 'all_sub', '');
            }
            return;
        }

        currentCategoryModalParent = target.name;
        var backBtn = document.getElementById('wsCatModalBackBtn');
        var titleElem = document.getElementById('wsCatModalHeaderTitle');
        var grid = document.getElementById('wsCatModalDynamicGrid');
        if (backBtn) backBtn.style.display = 'inline-flex';
        if (titleElem) titleElem.textContent = target.name + ' Sub-Categories';
        if (!grid) return;

        grid.innerHTML = '';

        var allSub = document.createElement('div');
        allSub.className = 'ws-cat-tile-card all-cat';
        allSub.setAttribute('role', 'button');
        allSub.setAttribute('tabindex', '0');
        allSub.innerHTML =
            '<div class="ws-cat-tile-icon-wrap">' +
            getCategoryVectorSvg(target.name) +
            '</div>' +
            '<div class="ws-cat-tile-content">' +
            '<div class="ws-cat-tile-title">All ' +
            esc(target.name) +
            '</div>' +
            '<div class="ws-cat-tile-meta"><span class="ws-cat-count-pill">' +
            target.count +
            (target.count === 1 ? ' Lot' : ' Lots') +
            '</span></div>' +
            '</div>' +
            '<div class="ws-cat-tile-arrow"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></div>';
        allSub.onclick = function () {
            if (typeof window.selectWsSubCategory === 'function') {
                window.selectWsSubCategory(target.name, 'all_sub', '');
            }
        };
        grid.appendChild(allSub);

        target.subcategories.forEach(function (sub) {
            var subCard = document.createElement('div');
            subCard.className = 'ws-cat-tile-card';
            subCard.setAttribute('role', 'button');
            subCard.setAttribute('tabindex', '0');
            subCard.dataset.subName = sub.name;
            subCard.innerHTML =
                '<div class="ws-cat-tile-icon-wrap">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>' +
                '</div>' +
                '<div class="ws-cat-tile-content">' +
                '<div class="ws-cat-tile-title">' +
                esc(sub.name) +
                '</div>' +
                '<div class="ws-cat-tile-meta"><span class="ws-cat-count-pill">' +
                sub.count +
                (sub.count === 1 ? ' Lot' : ' Lots') +
                ' Available</span></div>' +
                '</div>' +
                '<div class="ws-cat-tile-arrow"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></div>';
            subCard.onclick = function () {
                if (typeof window.selectWsSubCategory === 'function') {
                    window.selectWsSubCategory(target.name, sub.filter, sub.name);
                }
            };
            grid.appendChild(subCard);
        });
    }

    function openCategoryModal(activeCategory) {
        var modal = document.getElementById('wsCatalogCategoryModal');
        if (!modal) return;
        var tax = getRealCatalogTaxonomy();
        var hasMatch =
            activeCategory &&
            activeCategory !== 'All' &&
            tax.categories.some(function (c) {
                return (
                    c.name.toLowerCase() === String(activeCategory).trim().toLowerCase() && c.subcategories.length > 0
                );
            });
        if (hasMatch) {
            renderSubCategoriesModal(activeCategory);
        } else {
            renderMainCategoriesModal();
        }
        if (typeof window.showModal === 'function') {
            window.showModal('wsCatalogCategoryModal');
        } else {
            modal.classList.add('active');
        }
        fetchLiveCategoriesNow(detectChannel());
    }

    function matchProductWithFilters(pData, cardEl, activeCat, activeSub, activePriceTier) {
        var pCat = pData
            ? String(pData.category || pData.category_name || '')
                  .trim()
                  .toLowerCase()
            : '';
        var cardCat =
            cardEl && cardEl.querySelector('.card-cat-photo-tag')
                ? cardEl.querySelector('.card-cat-photo-tag').textContent.trim().toLowerCase()
                : '';
        var pSub = pData
            ? String(pData.subcategory || '')
                  .trim()
                  .toLowerCase()
            : '';
        var pName = pData ? String(pData.name || pData.title || '').toLowerCase() : '';
        var pFabric = pData ? String(pData.fabric || '').toLowerCase() : '';
        var pWeave = pData ? String(pData.weave || '').toLowerCase() : '';
        var price = pData
            ? Number(pData.effective_price ?? pData.price ?? pData.trade_price ?? pData.wholesale_price ?? 0)
            : 0;

        var isCatMatch = false;
        var reqCat = String(activeCat || 'All')
            .trim()
            .toLowerCase();
        if (!reqCat || reqCat === 'all') {
            isCatMatch = true;
        } else if (pCat === reqCat || cardCat === reqCat) {
            isCatMatch = true;
        } else if (pData && pData.category_id && reqCat === String(pData.category_id)) {
            isCatMatch = true;
        }

        var isSubMatch = true;
        var reqSub = String(activeSub || 'all_sub')
            .trim()
            .toLowerCase();
        if (reqSub && reqSub !== 'all_sub') {
            if (pSub && pSub === reqSub) {
                isSubMatch = true;
            } else {
                var combinedText = [pSub, pName, pFabric, pWeave, pCat].join(' ');
                isSubMatch = combinedText.indexOf(reqSub) !== -1;
            }
        }

        var isPriceMatch = true;
        if (activePriceTier !== null && activePriceTier !== undefined) {
            isPriceMatch = price > 0 && price <= Number(activePriceTier);
        }

        return isCatMatch && isSubMatch && isPriceMatch;
    }

    // ═══ Order Lifecycle Smart Action Engine (Cancel / Return & Exchange / Support) ═══
    function getOrderLifecycleAction(o) {
        if (!o) return { kind: 'support', label: 'Support', category: 'Other Query', hint: '' };
        var orderKey = String(o.order_number || o.id || '').trim();
        var rawFul = String(o.fulfillment_status || o.order_status || o.status || 'processing')
            .trim()
            .toLowerCase();
        var awb = String(o.awb || o.tracking_number || '').trim();
        var isCancelled = rawFul === 'cancelled' || rawFul === 'canceled' || rawFul === 'rejected';
        var isDelivered =
            typeof o.is_delivered === 'boolean'
                ? o.is_delivered
                : rawFul === 'delivered' || rawFul === 'completed';

        if (isCancelled) {
            return {
                kind: 'support',
                label: 'Support',
                category: 'Other Query',
                hint: '',
                orderKey: orderKey,
            };
        }

        if (isDelivered) {
            var windowOpen = false;
            var hrsLeft = 0;
            if (typeof o.return_window_open === 'boolean') {
                windowOpen = o.return_window_open;
                hrsLeft = Math.max(0, Number(o.return_window_hours_left || 0));
            } else {
                var dRaw = String(o.delivered_at || o.updated_at || o.created_at || '').trim();
                if (dRaw) {
                    var iso = dRaw.includes('T')
                        ? dRaw
                        : dRaw.replace(' ', 'T') + (dRaw.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(dRaw) ? '' : 'Z');
                    var dMs = Date.parse(iso);
                    if (!Number.isNaN(dMs)) {
                        var winMs = 3 * 24 * 60 * 60 * 1000;
                        var elapsed = Date.now() - dMs;
                        if (elapsed >= -60000 && elapsed <= winMs) {
                            windowOpen = true;
                            hrsLeft = Math.max(0, Math.ceil((winMs - Math.max(0, elapsed)) / 3600000));
                        }
                    }
                }
            }
            if (windowOpen) {
                var dLeft = Math.floor(hrsLeft / 24);
                var hintTxt = dLeft >= 1 ? dLeft + 'd ' + (hrsLeft % 24) + 'h left' : hrsLeft + 'h left';
                return {
                    kind: 'return_exchange',
                    label: 'Return & Exchange',
                    category: 'Return & Exchange',
                    hint: hintTxt,
                    hoursLeft: hrsLeft,
                    orderKey: orderKey,
                };
            }
            return {
                kind: 'support',
                label: 'Support',
                category: 'Other Query',
                hint: '',
                orderKey: orderKey,
            };
        }

        var isShipped =
            typeof o.is_shipped === 'boolean'
                ? o.is_shipped
                : ['shipped', 'dispatched', 'in_transit', 'in transit', 'out_for_delivery', 'out for delivery'].includes(
                      rawFul
                  ) || Boolean(awb);
        var preShipCancelable =
            !isShipped &&
            !awb &&
            ['pending', 'confirmed', 'processing', 'packed', 'ready_to_dispatch', 'unfulfilled', 'placed', 'new'].includes(
                rawFul
            );
        var cancelOpen = false;
        var cancelMinsLeft = 0;
        if (preShipCancelable) {
            if (typeof o.cancel_window_open === 'boolean') {
                cancelOpen = o.cancel_window_open;
                cancelMinsLeft = Math.max(0, Number(o.cancel_window_mins_left || 0));
            } else {
                var cRaw = String(o.created_at || o.date || '').trim();
                if (cRaw) {
                    var cIso = cRaw.includes('T')
                        ? cRaw
                        : cRaw.replace(' ', 'T') + (cRaw.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(cRaw) ? '' : 'Z');
                    var cMs = Date.parse(cIso);
                    if (!Number.isNaN(cMs)) {
                        var cWinMs = 4 * 60 * 60 * 1000;
                        var cElapsed = Date.now() - cMs;
                        if (cElapsed >= -60000 && cElapsed <= cWinMs) {
                            cancelOpen = true;
                            cancelMinsLeft = Math.max(0, Math.ceil((cWinMs - Math.max(0, cElapsed)) / 60000));
                        }
                    }
                }
            }
        }
        if (preShipCancelable && cancelOpen) {
            var chLeft = Math.floor(cancelMinsLeft / 60);
            var cmLeft = cancelMinsLeft % 60;
            var cHint = chLeft >= 1 ? chLeft + 'h ' + cmLeft + 'm left' : Math.max(1, cmLeft) + 'm left';
            return {
                kind: 'cancel',
                label: 'Cancel Order',
                category: 'Other Query',
                hint: cHint,
                minsLeft: cancelMinsLeft,
                orderKey: orderKey,
            };
        }
        return {
            kind: 'support',
            label: 'Support',
            category: isShipped ? 'Dispatch & Tracking Related' : 'Other Query',
            hint: '',
            orderKey: orderKey,
        };
    }

    function renderOrderActionButton(o, channel, compact) {
        if (o && o.active_return && o.has_active_return) {
            var ar = o.active_return;
            var evCnt = Array.isArray(ar.evidence) ? ar.evidence.length : Number(ar.evidence_count || 0);
            var pCnt = Array.isArray(ar.evidence) ? ar.evidence.filter(function (x) { return x && x.slot !== 'unboxing_video'; }).length : 0;
            var vCnt = Array.isArray(ar.evidence) ? ar.evidence.filter(function (x) { return x && x.slot === 'unboxing_video'; }).length : 0;
            var oKeyR = esc(String(o.order_number || o.id || '').trim());
            var proofLbl = evCnt > 0 ? pCnt + 'P+' + vCnt + 'V' : String(ar.status || 'OPEN').toUpperCase();
            return (
                '<button type="button" class="dt-ord-act-btn is-return' +
                (compact ? ' is-compact' : '') +
                '" style="background:#ecfdf5;border-color:#16a34a;color:#065f46;" data-order-key="' +
                oKeyR +
                '" onclick="event.stopPropagation();window.dtViewOrderReturnProofs(this)">' +
                '<span>' + esc(ar.rma_number || 'RMA') + '</span>' +
                '<em class="dt-ord-act-hint">' + esc(proofLbl) + '</em></button>'
            );
        }
        var act = getOrderLifecycleAction(o);
        var oKeyAttr = esc(act.orderKey || '');
        var chAttr = esc(channel || detectChannel());
        var extraCls = compact ? ' is-compact' : '';
        if (act.kind === 'cancel') {
            return (
                '<button type="button" class="dt-ord-act-btn is-cancel' +
                extraCls +
                '" data-order-key="' +
                oKeyAttr +
                '" data-channel="' +
                chAttr +
                '" onclick="event.stopPropagation();window.dtHandleOrderLifecycle(this,\'cancel\')">' +
                '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="9"></circle><line x1="9" y1="9" x2="15" y2="15"></line><line x1="15" y1="9" x2="9" y2="15"></line></svg>' +
                '<span>Cancel Order</span>' +
                (act.hint ? '<em class="dt-ord-act-hint is-cancel">' + esc(act.hint) + '</em>' : '') +
                '</button>'
            );
        }
        if (act.kind === 'return_exchange') {
            return (
                '<button type="button" class="dt-ord-act-btn is-return' +
                extraCls +
                '" data-order-key="' +
                oKeyAttr +
                '" data-channel="' +
                chAttr +
                '" onclick="event.stopPropagation();window.dtHandleOrderLifecycle(this,\'return_exchange\')">' +
                '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"></polyline><polyline points="23 20 23 14 17 14"></polyline><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"></path></svg>' +
                '<span>Return &amp; Exchange</span>' +
                (act.hint ? '<em class="dt-ord-act-hint">' + esc(act.hint) + '</em>' : '') +
                '</button>'
            );
        }
        var catEsc = esc(act.category || 'Other Query');
        return (
            '<button type="button" class="dt-ord-act-btn is-support' +
            extraCls +
            '" data-order-key="' +
            oKeyAttr +
            '" data-channel="' +
            chAttr +
            '" data-category="' +
            catEsc +
            '" onclick="event.stopPropagation();window.dtHandleOrderLifecycle(this,\'support\')">' +
            '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>' +
            '<span>Support</span></button>'
        );
    }

    function openOrderSupport(orderObj, channel, category) {
        var ordNo = String((orderObj && (orderObj.order_number || orderObj.id)) || '').trim();
        var cat = category || 'Other Query';
        if (typeof window.switchWsTab === 'function') {
            window.switchWsTab('support');
        }
        setTimeout(function () {
            syncSupportOrderDropdown(window.b2bOrders);
            var sel = document.getElementById('ticketOrderId');
            if (sel && ordNo) {
                var found = Array.from(sel.options).some(function (op) {
                    return op.value === ordNo;
                });
                if (!found) {
                    var opt = document.createElement('option');
                    opt.value = ordNo;
                    opt.textContent = ordNo;
                    sel.appendChild(opt);
                }
                sel.value = ordNo;
            }
            var catSel = document.getElementById('ticketCategory');
            if (catSel && cat) {
                var matchOpt = Array.from(catSel.options).find(function (op) {
                    return String(op.value || '').toLowerCase() === String(cat).toLowerCase();
                });
                if (matchOpt) catSel.value = matchOpt.value;
            }
            var msgEl = document.getElementById('ticketMessage');
            if (msgEl) {
                try {
                    msgEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    msgEl.focus();
                } catch (_e) {}
            }
        }, 80);
    }

    function closeLifecycleModal() {
        var old = document.getElementById('dtLifecycleModalBd');
        if (old) old.remove();
    }

    function openOrderCancelModal(orderObj, channel) {
        closeLifecycleModal();
        if (!orderObj) return;
        var ordNo = String(orderObj.order_number || orderObj.id || '').trim();
        var reasons = ['Ordered by mistake', 'Changed size / color', 'Delivery time concern', 'Found better option'];
        var selectedReason = reasons[0];
        var bd = document.createElement('div');
        bd.id = 'dtLifecycleModalBd';
        bd.className = 'dt-lc-backdrop';
        bd.innerHTML =
            '<div class="dt-lc-modal" role="dialog" aria-modal="true" aria-label="Cancel Order">' +
            '<div class="dt-lc-head"><div><h4 class="dt-lc-title">Cancel Order</h4><div class="dt-lc-sub">Order #' +
            esc(ordNo) +
            ' &bull; ₹' +
            Math.round(Number(orderObj.total || orderObj.total_amount || 0)).toLocaleString('en-IN') +
            '</div></div><button type="button" class="dt-lc-close" aria-label="Close">&times;</button></div>' +
            '<div class="dt-lc-warn">Cancelling before dispatch will immediately restore stock and permanently remove this order from your panel, Admin panel, and database.</div>' +
            '<div class="dt-lc-lbl">Select Cancellation Reason</div>' +
            '<div class="dt-lc-chips">' +
            reasons
                .map(function (r, i) {
                    return (
                        '<button type="button" class="dt-lc-chip' +
                        (i === 0 ? ' is-active' : '') +
                        '" data-val="' +
                        esc(r) +
                        '">' +
                        esc(r) +
                        '</button>'
                    );
                })
                .join('') +
            '</div>' +
            '<textarea id="dtLcNote" class="dt-lc-note" rows="2" placeholder="Optional note for our team..."></textarea>' +
            '<div class="dt-lc-actions">' +
            '<button type="button" class="dt-lc-btn-ghost" id="dtLcKeep">Keep Order</button>' +
            '<button type="button" class="dt-lc-btn-danger" id="dtLcConfirmCancel">Confirm Cancel</button>' +
            '</div></div>';
        document.body.appendChild(bd);
        bd.addEventListener('click', function (e) {
            if (e.target === bd) closeLifecycleModal();
        });
        bd.querySelector('.dt-lc-close').addEventListener('click', closeLifecycleModal);
        document.getElementById('dtLcKeep').addEventListener('click', closeLifecycleModal);
        bd.querySelectorAll('.dt-lc-chip').forEach(function (c) {
            c.addEventListener('click', function () {
                bd.querySelectorAll('.dt-lc-chip').forEach(function (x) {
                    x.classList.remove('is-active');
                });
                c.classList.add('is-active');
                selectedReason = c.getAttribute('data-val') || reasons[0];
            });
        });
        document.getElementById('dtLcConfirmCancel').addEventListener('click', function () {
            var btn = this;
            var note = String((document.getElementById('dtLcNote') && document.getElementById('dtLcNote').value) || '').trim();
            btn.disabled = true;
            btn.textContent = 'Cancelling...';
            fetch('/api/orders.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: getHeaders(),
                body: JSON.stringify({
                    action: 'cancel',
                    order_id: ordNo,
                    reason: selectedReason + (note ? ' — ' + note : ''),
                    csrf_token: getCsrfToken(),
                }),
            })
                .then(function (r) {
                    return r.json().then(function (d) {
                        return { ok: r.ok, d: d };
                    });
                })
                .then(function (res) {
                    if (res.ok && res.d && res.d.success) {
                        closeLifecycleModal();
                        if (Array.isArray(window.b2bOrders)) {
                            var ordUpper = String(ordNo).toUpperCase();
                            window.b2bOrders = window.b2bOrders.filter(function (x) {
                                return String((x && (x.order_number || x.id)) || '').toUpperCase() !== ordUpper;
                            });
                            syncSupportOrderDropdown(window.b2bOrders);
                            syncOrderAndTrackingFilterCounts(window.b2bOrders);
                        }
                        if (typeof window.showWsToast === 'function') {
                            window.showWsToast(
                                res.d.message || 'Order #' + ordNo + ' cancelled and removed.',
                                'success'
                            );
                        }
                        refreshDashboardLive(channel || detectChannel(), { quiet: false });
                    } else {
                        btn.disabled = false;
                        btn.textContent = 'Confirm Cancel';
                        if (typeof window.showWsToast === 'function') {
                            window.showWsToast(
                                (res.d && (res.d.message || res.d.error)) || 'Could not cancel order.',
                                'error'
                            );
                        }
                    }
                })
                .catch(function () {
                    btn.disabled = false;
                    btn.textContent = 'Confirm Cancel';
                    if (typeof window.showWsToast === 'function') {
                        window.showWsToast('Network error cancelling order.', 'error');
                    }
                });
        });
    }

    function openOrderReturnModal(orderObj, channel) {
        closeLifecycleModal();
        if (!orderObj) return;
        var act = getOrderLifecycleAction(orderObj);
        if (typeof window.dtOpenReturnEvidenceModal === 'function') {
            window.dtOpenReturnEvidenceModal(orderObj, {
                hint: act.hint || '',
                onSubmitted: function (resData) {
                    refreshDashboardLive(channel || detectChannel(), { quiet: false });
                    if (resData && resData.ticket_code && typeof window.switchWsTab === 'function') {
                        window.switchWsTab('support');
                    }
                },
            });
            return;
        }
        var ordNo = String(orderObj.order_number || orderObj.id || '').trim();
        var act = getOrderLifecycleAction(orderObj);
        var reqType = 'Return';
        var reasons = ['Damaged / Defective Piece', 'Wrong Color / Size Received', 'Incomplete Full Set'];
        var selectedReason = reasons[0];
        var bd = document.createElement('div');
        bd.id = 'dtLifecycleModalBd';
        bd.className = 'dt-lc-backdrop';
        bd.innerHTML =
            '<div class="dt-lc-modal" role="dialog" aria-modal="true" aria-label="Return or Exchange Order">' +
            '<div class="dt-lc-head"><div><h4 class="dt-lc-title">Return &amp; Exchange</h4><div class="dt-lc-sub">Order #' +
            esc(ordNo) +
            (act.hint ? ' &bull; <strong style="color:#0f766e;">' + esc(act.hint) + '</strong>' : '') +
            '</div></div><button type="button" class="dt-lc-close" aria-label="Close">&times;</button></div>' +
            '<div class="dt-lc-toggle-row">' +
            '<button type="button" class="dt-lc-seg" data-type="Return">Return</button>' +
            '<button type="button" class="dt-lc-seg" data-type="Exchange">Exchange</button>' +
            '</div>' +
            '<div class="dt-lc-lbl">Select Reason</div>' +
            '<div class="dt-lc-chips">' +
            reasons
                .map(function (r, i) {
                    return (
                        '<button type="button" class="dt-lc-chip' +
                        (i === 0 ? ' is-active' : '') +
                        '" data-val="' +
                        esc(r) +
                        '">' +
                        esc(r) +
                        '</button>'
                    );
                })
                .join('') +
            '</div>' +
            '<textarea id="dtLcNote" class="dt-lc-note" rows="3" placeholder="Describe the issue (photos can also be shared on WhatsApp Concierge)..."></textarea>' +
            '<div class="dt-lc-actions">' +
            '<button type="button" class="dt-lc-btn-ghost" id="dtLcCancelRet">Cancel</button>' +
            '<button type="button" class="dt-lc-btn-primary" id="dtLcConfirmRet">Submit Request</button>' +
            '</div></div>';
        document.body.appendChild(bd);
        bd.addEventListener('click', function (e) {
            if (e.target === bd) closeLifecycleModal();
        });
        bd.querySelector('.dt-lc-close').addEventListener('click', closeLifecycleModal);
        document.getElementById('dtLcCancelRet').addEventListener('click', closeLifecycleModal);
        bd.querySelectorAll('.dt-lc-seg').forEach(function (s) {
            s.addEventListener('click', function () {
                bd.querySelectorAll('.dt-lc-seg').forEach(function (x) {
                    x.classList.remove('is-active');
                });
                s.classList.add('is-active');
                reqType = s.getAttribute('data-type') || 'Return';
            });
        });
        bd.querySelectorAll('.dt-lc-chip').forEach(function (c) {
            c.addEventListener('click', function () {
                bd.querySelectorAll('.dt-lc-chip').forEach(function (x) {
                    x.classList.remove('is-active');
                });
                c.classList.add('is-active');
                selectedReason = c.getAttribute('data-val') || reasons[0];
            });
        });
        document.getElementById('dtLcConfirmRet').addEventListener('click', function () {
            var btn = this;
            var note = String((document.getElementById('dtLcNote') && document.getElementById('dtLcNote').value) || '').trim();
            btn.disabled = true;
            btn.textContent = 'Submitting...';
            fetch('/api/orders.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: getHeaders(),
                body: JSON.stringify({
                    action: 'return_request',
                    order_id: ordNo,
                    request_type: reqType,
                    reason: selectedReason,
                    note: note,
                    csrf_token: getCsrfToken(),
                }),
            })
                .then(function (r) {
                    return r.json().then(function (d) {
                        return { ok: r.ok, d: d };
                    });
                })
                .then(function (res) {
                    if (res.ok && res.d && res.d.success) {
                        closeLifecycleModal();
                        if (typeof window.showWsToast === 'function') {
                            window.showWsToast(res.d.message || reqType + ' request submitted!', 'success');
                        }
                        refreshDashboardLive(channel || detectChannel(), { quiet: false });
                        if (res.d.ticket_code && typeof window.switchWsTab === 'function') {
                            window.switchWsTab('support');
                        }
                    } else {
                        btn.disabled = false;
                        btn.textContent = 'Submit Request';
                        if (typeof window.showWsToast === 'function') {
                            window.showWsToast(
                                (res.d && (res.d.message || res.d.error)) || 'Could not submit request.',
                                'error'
                            );
                        }
                    }
                })
                .catch(function () {
                    btn.disabled = false;
                    btn.textContent = 'Submit Request';
                    if (typeof window.showWsToast === 'function') {
                        window.showWsToast('Network error submitting request.', 'error');
                    }
                });
        });
    }

    window.dtViewOrderReturnProofs = function (btnEl) {
        if (!btnEl) return;
        var key = btnEl.getAttribute('data-order-key') || '';
        var ord = getOrderByKey(key);
        if (ord && ord.active_return && typeof window.dtOpenReturnProofViewer === 'function') {
            window.dtOpenReturnProofViewer(ord.active_return);
        } else if (typeof window.showWsToast === 'function') {
            window.showWsToast('Return proof details not available yet.', 'error');
        }
    };

    window.dtHandleOrderLifecycle = function (btnEl, kind) {
        if (!btnEl) return;
        var key = btnEl.getAttribute('data-order-key') || '';
        var ch = btnEl.getAttribute('data-channel') || detectChannel();
        var cat = btnEl.getAttribute('data-category') || 'Other Query';
        var ord = getOrderByKey(key);
        if (!ord) {
            if (typeof window.showWsToast === 'function') window.showWsToast('Order details not found. Please refresh.', 'error');
            return;
        }
        // Close Order Details modal if opened from inside it so modals never stack
        var detModal = document.getElementById('wsOrderDetailsModal');
        if (detModal && detModal.classList.contains('active')) {
            detModal.classList.remove('active');
        }
        if (kind === 'cancel') {
            openOrderCancelModal(ord, ch);
        } else if (kind === 'return_exchange') {
            openOrderReturnModal(ord, ch);
        } else {
            openOrderSupport(ord, ch, cat);
        }
    };

    window.DT_B2B = {
        getOrderLifecycleAction: getOrderLifecycleAction,
        renderOrderActionButton: renderOrderActionButton,
        openOrderSupport: openOrderSupport,
        openOrderCancelModal: openOrderCancelModal,
        openOrderReturnModal: openOrderReturnModal,
        renderFullWalletPassbook: renderFullWalletPassbook,
        refreshWalletLive: refreshWalletLive,
        renderSavedAddressesGrid: renderSavedAddressesGrid,
        hydrateDashboard: hydrateDashboard,
        renderTickets: renderTickets,
        submitTicket: submitTicket,
        replyTicket: replyTicket,
        resolveTicket: resolveTicket,
        submitCreditBoost: submitCreditBoost,
        calcRealAnalytics: calcRealAnalytics,
        openRealInvoiceModal: openRealInvoiceModal,
        exportRealWalletCsv: exportRealWalletCsv,
        refreshDashboardLive: refreshDashboardLive,
        setPortalSync: setPortalSync,
        filterOrdersByDate: filterOrdersByDate,
        syncCatalogDomIfStale: syncCatalogDomIfStale,
        renderTrackingView: renderTrackingView,
        classifyOrderBucket: classifyOrderBucket,
        syncOrderAndTrackingFilterCounts: syncOrderAndTrackingFilterCounts,
        syncReportCategoryPills: syncReportCategoryPills,
        matchOrderByStatusAndQuery: matchOrderByStatusAndQuery,
        matchReportOrderByCategoryAndQuery: matchReportOrderByCategoryAndQuery,
        getOrderByKey: getOrderByKey,
        showRealNotifications: showRealNotifications,
        updateNotificationBellState: updateNotificationBellState,
        startLiveSync: startLiveSync,
        getRealCatalogTaxonomy: getRealCatalogTaxonomy,
        fetchLiveCategoriesNow: fetchLiveCategoriesNow,
        renderMainCategoriesModal: renderMainCategoriesModal,
        renderSubCategoriesModal: renderSubCategoriesModal,
        openCategoryModal: openCategoryModal,
        matchProductWithFilters: matchProductWithFilters,
        syncSupportOrderDropdown: syncSupportOrderDropdown,
        syncPartnerProfileAndTaxDom: syncPartnerProfileAndTaxDom,
        validateGstinValue: validateGstinValue,
        populateIndianStatesDropdowns: populateIndianStatesDropdowns,
        selectStateOption: selectStateOption,
        findSavedAddressById: findSavedAddressById,
        applySavedAddressesState: applySavedAddressesState,
        detectChannel: detectChannel,
    };

    /* ═══ Wave 191: Unified Real-Data B2B Global Search (Reseller / Retailer / Wholesale) ═══ */
    (function initUnifiedB2bGlobalSearch() {
        var apiTimer = null;
        var apiCache = {};
        var lastQuery = '';

        function injectSearchCss() {
            if (document.getElementById('dtB2bUnifiedSearchCss')) return;
            var st = document.createElement('style');
            st.id = 'dtB2bUnifiedSearchCss';
            st.textContent =
                '#wsGlobalSearchResults{position:fixed;top:60px;left:0;right:0;max-height:min(70dvh,520px);overflow-y:auto;-webkit-overflow-scrolling:touch;background:#fffdf9;border-bottom:2px solid #d4af37;box-shadow:0 18px 46px rgba(15,12,8,0.22);z-index:10035;display:none;padding:8px 10px 14px;font-family:"Plus Jakarta Sans",Inter,-apple-system,sans-serif;}' +
                '@media(min-width:769px){#wsGlobalSearchResults{left:50%;right:auto;transform:translateX(-50%);width:min(560px,92vw);top:62px;border:1.5px solid #d4af37;border-radius:0 0 16px 16px;}}' +
                '.dt-gs-backdrop{position:fixed;inset:60px 0 0 0;background:rgba(15,12,8,0.34);backdrop-filter:blur(2px);z-index:10030;display:none;}' +
                '.dt-gs-chips{display:flex;flex-wrap:wrap;gap:6px;padding:4px 2px 6px;}' +
                '.dt-gs-chip{border:1.2px solid #e2d5b5;background:#faf5e8;color:#6b4e13;border-radius:999px;padding:6px 11px;font-size:0.72rem;font-weight:800;cursor:pointer;}' +
                '.dt-gs-group{font-size:0.63rem;font-weight:900;letter-spacing:0.07em;text-transform:uppercase;color:#8a681f;padding:9px 4px 5px;display:flex;justify-content:space-between;align-items:center;}' +
                '.dt-gs-item{display:flex;align-items:center;gap:10px;padding:9px 9px;border-radius:11px;border:1px solid #f0e8d6;background:#ffffff;margin-bottom:6px;cursor:pointer;text-decoration:none;color:#181512;transition:all 0.14s ease;}' +
                '.dt-gs-item:hover,.dt-gs-item:active{background:#faf5e8;border-color:#d4af37;}' +
                '.dt-gs-thumb{width:40px;height:48px;border-radius:8px;object-fit:cover;object-position:top center;background:#f3ede1;border:1px solid #e6dac0;flex-shrink:0;}' +
                '.dt-gs-ico{width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:0.82rem;flex-shrink:0;background:linear-gradient(135deg,#1d1710,#8a681f);color:#fef3c7;border:1.2px solid #d4af37;}' +
                '.dt-gs-ico.ord{background:#faf5e8;color:#785912;border-color:#d4af37;border-radius:10px;}' +
                '.dt-gs-title{font-size:0.80rem;font-weight:800;color:#181512;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
                '.dt-gs-sub{font-size:0.68rem;font-weight:600;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px;}' +
                '.dt-gs-pill{flex-shrink:0;font-size:0.63rem;font-weight:800;padding:3px 8px;border-radius:999px;background:#faf5e8;color:#785912;border:1px solid #e2d5b5;white-space:nowrap;}' +
                '.dt-gs-pill.ok{background:#dcfce7;color:#166534;border-color:#86efac;}' +
                '.dt-gs-pill.wa{background:#ecfdf5;color:#047857;border-color:#6ee7b7;}' +
                '.dt-gs-empty{padding:20px 12px;text-align:center;color:#64748b;font-size:0.79rem;}' +
                '.mobile-search-input-wrap{position:relative;}' +
                '.mobile-search-clear-btn{right:6px !important;}' +
                '.ws-mobile-search-overlay .mobile-search-input-field{padding-right:34px !important;}';
            document.head.appendChild(st);
        }

        function ensureBox() {
            injectSearchCss();
            var bd = document.getElementById('dtGsBackdrop');
            if (!bd) {
                bd = document.createElement('div');
                bd.id = 'dtGsBackdrop';
                bd.className = 'dt-gs-backdrop';
                bd.onclick = function () { hideBox(); };
                document.body.appendChild(bd);
            }
            var box = document.getElementById('wsGlobalSearchResults');
            if (!box) {
                box = document.createElement('div');
                box.id = 'wsGlobalSearchResults';
                box.setAttribute('role', 'listbox');
                box.setAttribute('aria-label', 'Global Search Results');
                document.body.appendChild(box);
            } else if (box.parentNode !== document.body) {
                document.body.appendChild(box);
            }
            return { box: box, bd: bd };
        }

        function hideBox() {
            var box = document.getElementById('wsGlobalSearchResults');
            var bd = document.getElementById('dtGsBackdrop');
            if (box) box.style.display = 'none';
            if (bd) bd.style.display = 'none';
        }

        function safeImg(u) {
            var s = String(u || '').trim();
            if (!s) return '/assets/images/no-image.svg';
            if (s.startsWith('/') || /^https?:\/\//i.test(s)) return s;
            return '/assets/images/no-image.svg';
        }

        function getChannel() {
            var p = String(window.location.pathname || '').toLowerCase();
            if (p.indexOf('reseller') !== -1) return 'reseller';
            if (p.indexOf('retailer') !== -1) return 'retailer';
            return 'wholesale';
        }

        function getLiveOrders() {
            if (Array.isArray(window.b2bOrders) && window.b2bOrders.length) return window.b2bOrders;
            if (Array.isArray(window.activeOrdersList) && window.activeOrdersList.length) return window.activeOrdersList;
            return [];
        }

        function getLocalProducts() {
            var out = [];
            if (Array.isArray(window.b2bCatalog)) out = window.b2bCatalog;
            else if (Array.isArray(window.allProducts)) out = window.allProducts;
            return out;
        }

        function getQuickLinks(ch) {
            var links = [
                { label: 'Orders', tab: 'orders', kw: 'order orders consignment awb track invoice' },
                { label: 'Catalog', tab: 'catalog', kw: 'catalog product saree lehenga kurti lot' },
                { label: 'Reports', tab: 'reports', kw: 'report reports gst csv export' },
                { label: 'Tracking', tab: 'tracking', kw: 'tracking track courier delhivery ship' },
                { label: 'Support', tab: 'support', kw: 'support ticket help return exchange' },
            ];
            if (ch === 'reseller') {
                links.unshift({ label: 'Customer CRM', tab: 'customers', kw: 'customer crm buyer client phone whatsapp' });
                links.splice(2, 0, { label: 'Profit Center', tab: 'profit', kw: 'profit margin earning ledger' });
            }
            links.push({ label: 'Gold Wallet', wallet: true, kw: 'wallet passbook coins balance margin payout' });
            return links;
        }

        function renderResults(rawQuery, remoteProducts, isLoadingRemote) {
            var refs = ensureBox();
            var box = refs.box;
            var bd = refs.bd;
            var ch = getChannel();
            var q = String(rawQuery || '').trim().toLowerCase();
            var quickLinks = getQuickLinks(ch);

            if (!q) {
                box.innerHTML =
                    '<div class="dt-gs-group"><span>Quick Jump</span></div>' +
                    '<div class="dt-gs-chips">' +
                    quickLinks
                        .map(function (l) {
                            var act = l.wallet ? 'dtGsOpenWallet()' : "dtGsOpenTab('" + l.tab + "')";
                            return '<button type="button" class="dt-gs-chip" onclick="' + act + '">' + esc(l.label) + '</button>';
                        })
                        .join('') +
                    '</div>';
                box.style.display = 'block';
                bd.style.display = 'block';
                return;
            }

            // 1. Real Reseller CRM Customers
            var customers = [];
            if (ch === 'reseller' && Array.isArray(window.resellerCrmContacts)) {
                customers = window.resellerCrmContacts.filter(function (c) {
                    if (!c) return false;
                    var hay = [c.name, c.mobile, c.whatsapp, c.phone, c.city, c.state, c.email, (c.tags || []).join(' ')].join(' ').toLowerCase();
                    return hay.indexOf(q) !== -1;
                });
            }

            // 2. Real D1 Orders (order_number, customer/shipping name, phone, AWB, courier, items/SKU)
            var orders = getLiveOrders().filter(function (o) {
                if (!o) return false;
                var itemsStr = Array.isArray(o.items)
                    ? o.items.map(function (it) { return [it.title, it.product_title, it.sku, it.variant_color, it.variant_size].join(' '); }).join(' ')
                    : '';
                var hay = [
                    o.order_number, o.id, o.customer_name, o.shipping_name, o.customer_phone,
                    o.shipping_phone, o.crm_customer_name, o.tracking_number, o.courier_name,
                    o.fulfillment_status, o.status, o.productName, itemsStr,
                ].join(' ').toLowerCase();
                return hay.indexOf(q) !== -1;
            });

            // 3. Real Products (local + remote D1 /api/products.php?search=)
            var seenPid = new Set();
            var prods = [];
            var allowFullSet = ch !== 'reseller';
            var pushProd = function (p) {
                if (!p) return;
                if (!allowFullSet && String(p.selling_type || '').toLowerCase() === 'full_set') return;
                var pid = Number(p.id || p.product_id || 0);
                var key = pid > 0 ? 'id:' + pid : 't:' + String(p.title || p.name || '').toLowerCase();
                if (seenPid.has(key)) return;
                seenPid.add(key);
                prods.push(p);
            };
            getLocalProducts().forEach(function (p) {
                var hay = [p.title, p.name, p.sku, p.category, p.category_name, p.fabric].join(' ').toLowerCase();
                if (hay.indexOf(q) !== -1) pushProd(p);
            });
            (Array.isArray(remoteProducts) ? remoteProducts : []).forEach(pushProd);

            // 4. Quick Jump match
            var matchedLinks = quickLinks.filter(function (l) {
                return l.label.toLowerCase().indexOf(q) !== -1 || l.kw.indexOf(q) !== -1;
            });

            var parts = [];

            if (customers.length) {
                parts.push('<div class="dt-gs-group"><span>Customers</span><span>' + customers.length + '</span></div>');
                customers.slice(0, 5).forEach(function (c) {
                    var cid = Number(c.id || 0);
                    parts.push(
                        '<div class="dt-gs-item" onclick="dtGsOpenCustomer(' + cid + ')">' +
                            '<div class="dt-gs-ico">' + esc(String(c.name || 'C').charAt(0).toUpperCase()) + '</div>' +
                            '<div style="min-width:0;flex:1;">' +
                                '<div class="dt-gs-title">' + esc(c.name || 'Customer') + '</div>' +
                                '<div class="dt-gs-sub">' + esc(c.mobile || c.whatsapp || '') + (c.city ? ' &bull; ' + esc(c.city) : '') + ' &bull; ' + (Number(c.totalOrders) || 0) + ' orders</div>' +
                            '</div>' +
                            '<span class="dt-gs-pill">Profile</span>' +
                        '</div>'
                    );
                });
            }

            if (orders.length) {
                parts.push('<div class="dt-gs-group"><span>Orders</span><span>' + orders.length + '</span></div>');
                orders.slice(0, 6).forEach(function (o) {
                    var ordNo = String(o.order_number || o.id || '').trim();
                    var ordKey = ordNo.replace(/[^A-Za-z0-9_-]/g, '');
                    var st = String(o.fulfillment_status || o.status || 'processing').replace(/_/g, ' ').toUpperCase();
                    var stOk = st.indexOf('DELIVER') !== -1;
                    var amt = Math.round(Number(o.total_amount || o.total || 0)).toLocaleString('en-IN');
                    var who = o.crm_customer_name || o.shipping_name || o.customer_name || '';
                    parts.push(
                        '<div class="dt-gs-item" onclick="dtGsOpenOrder(\'' + esc(ordKey) + '\')">' +
                            '<div class="dt-gs-ico ord">#' + '</div>' +
                            '<div style="min-width:0;flex:1;">' +
                                '<div class="dt-gs-title">#' + esc(ordNo) + (who ? ' &bull; ' + esc(who) : '') + '</div>' +
                                '<div class="dt-gs-sub">₹' + esc(amt) + (o.tracking_number ? ' &bull; AWB ' + esc(o.tracking_number) : '') + '</div>' +
                            '</div>' +
                            '<span class="dt-gs-pill' + (stOk ? ' ok' : '') + '">' + esc(st) + '</span>' +
                        '</div>'
                    );
                });
            }

            if (prods.length) {
                parts.push('<div class="dt-gs-group"><span>Products</span><span>' + prods.length + '</span></div>');
                prods.slice(0, 6).forEach(function (p) {
                    var pid = Number(p.id || p.product_id || 0);
                    var title = p.title || p.name || 'Product';
                    var img = safeImg(p.primary_image || p.image || p.img);
                    var price = Math.round(Number(p.effective_price || p[ch + '_price'] || p.reseller_price || p.retail_price || p.price || 0));
                    parts.push(
                        '<a class="dt-gs-item" href="/product.php?id=' + pid + '" onclick="dtGsCloseAll()">' +
                            '<img class="dt-gs-thumb" src="' + esc(img) + '" alt="" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" loading="lazy">' +
                            '<div style="min-width:0;flex:1;">' +
                                '<div class="dt-gs-title">' + esc(title) + '</div>' +
                                '<div class="dt-gs-sub">' + (p.sku ? 'SKU ' + esc(p.sku) + ' &bull; ' : '') + esc(p.category_name || p.category || 'Ethnic Wear') + '</div>' +
                            '</div>' +
                            '<span class="dt-gs-pill wa">' + (price > 0 ? '₹' + price.toLocaleString('en-IN') : 'View') + '</span>' +
                        '</a>'
                    );
                });
            }

            if (matchedLinks.length) {
                parts.push('<div class="dt-gs-group"><span>Pages</span></div><div class="dt-gs-chips">');
                matchedLinks.forEach(function (l) {
                    var act = l.wallet ? 'dtGsOpenWallet()' : "dtGsOpenTab('" + l.tab + "')";
                    parts.push('<button type="button" class="dt-gs-chip" onclick="' + act + '">' + esc(l.label) + '</button>');
                });
                parts.push('</div>');
            }

            if (!parts.length) {
                parts.push(
                    '<div class="dt-gs-empty">' +
                        (isLoadingRemote
                            ? 'Searching live database for "<strong>' + esc(rawQuery) + '</strong>"...'
                            : 'No results for "<strong>' + esc(rawQuery) + '</strong>". Try order #, phone, name or SKU.') +
                    '</div>'
                );
            } else if (isLoadingRemote && prods.length < 3) {
                parts.push('<div style="text-align:center;font-size:0.68rem;color:#8a681f;font-weight:700;padding:4px;">Checking live catalog...</div>');
            }

            box.innerHTML = parts.join('');
            box.style.display = 'block';
            bd.style.display = 'block';
        }

        function triggerLiveSearch(rawQuery) {
            var q = String(rawQuery || '').trim();
            lastQuery = q;
            var dClr = document.getElementById('wsGlobalSearchClear');
            var mClr = document.getElementById('wsMobileSearchClearBtn');
            if (dClr) dClr.style.display = q ? 'block' : 'none';
            if (mClr) mClr.style.display = q ? 'flex' : 'none';

            if (!q) {
                if (apiTimer) clearTimeout(apiTimer);
                renderResults('', [], false);
                return;
            }
            var qLow = q.toLowerCase();
            if (apiCache[qLow]) {
                renderResults(q, apiCache[qLow], false);
                return;
            }
            renderResults(q, [], q.length >= 2);
            if (q.length < 2) return;
            if (apiTimer) clearTimeout(apiTimer);
            apiTimer = setTimeout(function () {
                fetch('/api/products.php?search=' + encodeURIComponent(q) + '&limit=8', {
                    credentials: 'same-origin',
                    cache: 'no-store',
                })
                    .then(function (r) { return r.json().catch(function () { return null; }); })
                    .then(function (res) {
                        var list = (res && (Array.isArray(res.products) ? res.products : Array.isArray(res.data) ? res.data : [])) || [];
                        apiCache[qLow] = list;
                        if (lastQuery.toLowerCase() === qLow) {
                            renderResults(lastQuery, list, false);
                        }
                    })
                    .catch(function () {
                        if (lastQuery.toLowerCase() === qLow) renderResults(lastQuery, [], false);
                    });
            }, 220);
        }

        window.dtGsCloseAll = function () {
            hideBox();
            if (typeof window.closeMobileSearchOverlay === 'function') window.closeMobileSearchOverlay();
        };
        window.dtGsOpenTab = function (tab) {
            window.dtGsCloseAll();
            if (typeof window.switchWsTab === 'function') window.switchWsTab(tab);
        };
        window.dtGsOpenWallet = function () {
            window.dtGsCloseAll();
            if (typeof window.openFullWalletModal === 'function') window.openFullWalletModal();
        };
        window.dtGsOpenCustomer = function (cid) {
            window.dtGsCloseAll();
            if (typeof window.openCustomerProfileModal === 'function') window.openCustomerProfileModal(cid);
        };
        window.dtGsOpenOrder = function (ordKey) {
            window.dtGsCloseAll();
            if (typeof window.switchWsTab === 'function') window.switchWsTab('orders');
            var sInp = document.getElementById('wsOrdersSearchInput') || document.getElementById('ordersSearchInput');
            if (sInp && ordKey) {
                sInp.value = ordKey;
                try { sInp.dispatchEvent(new Event('input', { bubbles: true })); } catch (_e) {}
            }
            if (typeof window.openWsOrderModal === 'function' && document.getElementById('wsOrderDetailsModal')) {
                setTimeout(function () {
                    try { window.openWsOrderModal(ordKey); } catch (_e) {}
                }, 60);
            }
        };

        function installOverrides() {
            window.openMobileSearchOverlay = function () {
                var hdr = document.getElementById('wsMainHeader') || document.querySelector('.ws-header');
                if (hdr) hdr.classList.add('mobile-search-active');
                var mInp = document.getElementById('wsMobileSearchInput');
                if (mInp) {
                    setTimeout(function () { mInp.focus(); }, 60);
                    renderResults(mInp.value || '', [], false);
                }
            };
            window.closeMobileSearchOverlay = function () {
                var hdr = document.getElementById('wsMainHeader') || document.querySelector('.ws-header');
                if (hdr) hdr.classList.remove('mobile-search-active');
                var mInp = document.getElementById('wsMobileSearchInput');
                var dInp = document.getElementById('wsGlobalSearchInput');
                var mClr = document.getElementById('wsMobileSearchClearBtn');
                var dClr = document.getElementById('wsGlobalSearchClear');
                if (mInp) mInp.value = '';
                if (dInp) dInp.value = '';
                if (mClr) mClr.style.display = 'none';
                if (dClr) dClr.style.display = 'none';
                lastQuery = '';
                hideBox();
            };
            window.handleMobileSearchInput = function (val) {
                triggerLiveSearch(val);
            };
            window.handleGlobalSearch = function (val) {
                triggerLiveSearch(val);
            };
            window.clearMobileGlobalSearch = function () {
                var mInp = document.getElementById('wsMobileSearchInput');
                if (mInp) { mInp.value = ''; mInp.focus(); }
                triggerLiveSearch('');
            };
            window.clearGlobalSearch = function () {
                var dInp = document.getElementById('wsGlobalSearchInput');
                if (dInp) { dInp.value = ''; dInp.focus(); }
                triggerLiveSearch('');
            };
        }

        installOverrides();
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () {
                installOverrides();
                setTimeout(installOverrides, 0);
            });
        } else {
            setTimeout(installOverrides, 0);
        }
        document.addEventListener('keydown', function (ev) {
            if (ev.key === 'Escape') hideBox();
        });
    })();

    // Wave 196: Unified Mobile-App Shell, URL Security Hygiene, Live Sync & BFCache Guard (ALL 3 B2B Portals)
    (function initDtB2bAppShell() {
        var SENSITIVE_PARAMS = ['phone', 'mobile', 'email', 'token', 'otp', 'password', 'pwd', 'csrf', 'auth', 'secret', 'api_key', 'session', 'sid'];
        var ALLOWED_TABS = {
            overview: 1,
            orders: 1,
            reports: 1,
            tracking: 1,
            support: 1,
            customers: 1,
            profit: 1,
            recommendations: 1,
            details: 1,
            gst: 1,
            address: 1,
            trending: 1,
        };
        var lastVisibleSyncAt = Date.now();
        var isPopHandling = false;

        function scrubSensitiveUrlParams() {
            try {
                if (!window.history || !window.history.replaceState || !window.URLSearchParams) return;
                var url = new URL(window.location.href);
                var dirty = false;
                SENSITIVE_PARAMS.forEach(function (k) {
                    if (url.searchParams.has(k)) {
                        url.searchParams.delete(k);
                        dirty = true;
                    }
                });
                var t = String(url.searchParams.get('tab') || '').trim().toLowerCase();
                if (t && !ALLOWED_TABS[t]) {
                    url.searchParams.set('tab', 'overview');
                    dirty = true;
                }
                if (dirty) {
                    var cleanUrl = url.pathname + (url.searchParams.toString() ? '?' + url.searchParams.toString() : '') + (url.hash || '');
                    window.history.replaceState(null, '', cleanUrl);
                }
            } catch {}
        }

        function closeMobileChromeOverlays() {
            try {
                if (typeof window.closeWsSidebar === 'function') window.closeWsSidebar();
                if (typeof window.closeMobileSidebar === 'function') window.closeMobileSidebar();
                var sb = document.getElementById('wsSidebar');
                if (sb) sb.classList.remove('open', 'mobile-open', 'active');
                var ov = document.getElementById('wsSidebarOverlay');
                if (ov) ov.classList.remove('active', 'open');
                document.body.classList.remove('ws-sidebar-open');
                var gs = document.getElementById('wsGlobalSearchResults');
                if (gs) gs.style.display = 'none';
            } catch {}
        }

        function syncDockAriaAndUrl(tabName) {
            try {
                var clean = String(tabName || 'overview').trim().toLowerCase();
                if (!ALLOWED_TABS[clean]) return;
                document.querySelectorAll('.ws-dock-btn').forEach(function (btn) {
                    if (btn.classList.contains('active')) btn.setAttribute('aria-current', 'page');
                    else btn.removeAttribute('aria-current');
                });
                if (!isPopHandling && window.history && window.history.replaceState) {
                    var url = new URL(window.location.href);
                    var prev = String(url.searchParams.get('tab') || '').toLowerCase();
                    if (prev !== clean) {
                        if (clean === 'overview') {
                            url.searchParams.delete('tab');
                            url.searchParams.delete('order');
                        } else {
                            url.searchParams.set('tab', clean);
                            if (clean !== 'orders') url.searchParams.delete('order');
                        }
                        var nextUrl = url.pathname + (url.searchParams.toString() ? '?' + url.searchParams.toString() : '');
                        window.history.replaceState({ wsTab: clean }, '', nextUrl);
                    }
                }
            } catch {}
        }

        function installTabShellWrapper() {
            var orig = window.switchWsTab;
            if (typeof orig !== 'function' || orig.__dtWave196Wrapped) return;
            var wrapped = function (tabName) {
                var clean = String(tabName || 'overview').trim().toLowerCase();
                if (!ALLOWED_TABS[clean]) clean = 'overview';
                var ret = orig.call(this, clean);
                closeMobileChromeOverlays();
                syncDockAriaAndUrl(clean);
                try {
                    if (window.innerWidth <= 900) {
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                } catch {}
                return ret;
            };
            wrapped.__dtWave196Wrapped = true;
            window.switchWsTab = wrapped;
        }

        function triggerLivePortalSync(force) {
            try {
                var now = Date.now();
                if (!force && now - lastVisibleSyncAt < 20000) return;
                lastVisibleSyncAt = now;
                if (typeof window.initResellerApp === 'function' && window.location.pathname.indexOf('reseller') !== -1) {
                    window.initResellerApp();
                } else if (typeof window.initRetailerApp === 'function' && window.location.pathname.indexOf('retailer') !== -1) {
                    window.initRetailerApp();
                } else if (typeof window.initWholesalerApp === 'function' && window.location.pathname.indexOf('wholesale') !== -1) {
                    window.initWholesalerApp();
                }
            } catch {}
        }

        // BFCache zero-leak check: never show stale private CRM data after logout + Back button
        window.addEventListener('pageshow', function (ev) {
            if (ev && ev.persisted) {
                fetch('/api/auth.php?action=session', { credentials: 'same-origin', cache: 'no-store' })
                    .then(function (r) { return r.json(); })
                    .then(function (d) {
                        if (!d || !d.logged_in) {
                            window.location.reload();
                        } else {
                            triggerLivePortalSync(true);
                        }
                    })
                    .catch(function () {});
            }
        });

        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'visible') {
                triggerLivePortalSync(false);
            }
        });
        window.addEventListener('online', function () {
            triggerLivePortalSync(true);
        });
        window.addEventListener('popstate', function () {
            try {
                var qs = new URLSearchParams(window.location.search);
                var tab = String(qs.get('tab') || 'overview').trim().toLowerCase();
                if (!ALLOWED_TABS[tab]) tab = 'overview';
                if (typeof window.switchWsTab === 'function') {
                    isPopHandling = true;
                    window.switchWsTab(tab);
                    isPopHandling = false;
                }
            } catch {
                isPopHandling = false;
            }
        });

        scrubSensitiveUrlParams();
        installTabShellWrapper();
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () {
                scrubSensitiveUrlParams();
                installTabShellWrapper();
                setTimeout(installTabShellWrapper, 50);
            });
        } else {
            setTimeout(installTabShellWrapper, 50);
        }
    })();

    // Wave 198: Unified Wallet Submenu + Bank KYC Full-Screen Modal (ALL 3 B2B Portals)
    (function initDtWalletAndBankKyc() {
        function getPortalApiBase() {
            var p = String(window.location.pathname || '').toLowerCase();
            if (p.indexOf('wholesale') !== -1) return '/api/wholesale.php';
            if (p.indexOf('retailer') !== -1) return '/api/retailer.php';
            return '/api/reseller.php';
        }
        function getCsrfToken() {
            if (window.DT_CSRF_TOKEN) return String(window.DT_CSRF_TOKEN);
            var m = document.querySelector('meta[name="csrf-token"]');
            return m ? String(m.getAttribute('content') || '') : '';
        }
        function escHtml(s) {
            return String(s == null ? '' : s)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
        }

        window.toggleWsWalletSubmenu = function (triggerEl) {
            var grp = document.getElementById('wsWalletMenuGroup');
            if (!grp && triggerEl && triggerEl.closest) grp = triggerEl.closest('.ws-nav-group');
            if (!grp) return;
            var isOpen = grp.classList.toggle('open');
            var parentBtn = triggerEl || grp.querySelector('.ws-nav-parent');
            if (parentBtn) parentBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        };

        function ensureBankKycModal() {
            var existing = document.getElementById('dtBankKycModal');
            if (existing) return existing;
            var wrap = document.createElement('div');
            wrap.id = 'dtBankKycModal';
            wrap.className = 'dt-bk-overlay';
            wrap.setAttribute('role', 'dialog');
            wrap.setAttribute('aria-modal', 'true');
            wrap.setAttribute('aria-labelledby', 'dtBkTitle');
            wrap.innerHTML =
                '<div class="dt-bk-box">' +
                '<div class="dt-bk-header">' +
                '<div><h3 class="dt-bk-title" id="dtBkTitle">Bank Account &amp; KYC</h3>' +
                '<div class="dt-bk-sub">Verified payout bank &amp; UPI details for Wallet withdrawals</div></div>' +
                '<button type="button" class="dt-bk-close" aria-label="Close Bank KYC" onclick="closeBankKycModal()">' +
                '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>' +
                '</button></div>' +
                '<form id="dtBankKycForm" style="display:flex;flex-direction:column;flex:1;min-height:0;" onsubmit="event.preventDefault();submitBankKycForm();">' +
                '<div class="dt-bk-body">' +
                '<div class="dt-bk-status-card" id="dtBkStatusCard">' +
                '<div><div style="font-size:0.78rem;font-weight:800;color:#181512;" id="dtBkStatusTitle">Loading Bank KYC...</div>' +
                '<div style="font-size:0.72rem;color:#5c4d35;margin-top:2px;" id="dtBkStatusSub">Checking saved payout bank profile</div></div>' +
                '<span class="dt-bk-badge" id="dtBkStatusBadge" style="background:#f3ebdc;color:#6b5322;">LOADING</span>' +
                '</div>' +
                '<div class="dt-bk-section">' +
                '<div><label class="dt-bk-label" for="dtBkHolder">Account Holder Name *</label>' +
                '<input id="dtBkHolder" class="dt-bk-input" type="text" placeholder="Exact name as per bank passbook" required></div>' +
                '<div><label class="dt-bk-label" for="dtBkBankName">Bank Name *</label>' +
                '<input id="dtBkBankName" class="dt-bk-input" type="text" placeholder="e.g. HDFC Bank, SBI, ICICI" required>' +
                '<div class="dt-bk-bank-chips">' +
                ['SBI', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Bank', 'Bank of Baroda', 'PNB'].map(function (b) {
                    return '<button type="button" class="dt-bk-chip" onclick="var i=document.getElementById(\'dtBkBankName\');if(i){i.value=\'' + b + '\';i.focus();}">' + b + '</button>';
                }).join('') +
                '</div></div>' +
                '<div class="dt-bk-grid-2">' +
                '<div><label class="dt-bk-label" for="dtBkAcct">Account Number *</label>' +
                '<input id="dtBkAcct" class="dt-bk-input" type="tel" inputmode="numeric" maxlength="18" placeholder="9–18 digit account number" oninput="this.value=this.value.replace(/\\D/g,\'\')"></div>' +
                '<div><label class="dt-bk-label" for="dtBkAcctConfirm">Confirm Account Number</label>' +
                '<input id="dtBkAcctConfirm" class="dt-bk-input" type="tel" inputmode="numeric" maxlength="18" placeholder="Re-enter to verify" oninput="this.value=this.value.replace(/\\D/g,\'\')"></div>' +
                '</div>' +
                '<div class="dt-bk-grid-2">' +
                '<div><label class="dt-bk-label" for="dtBkIfsc">IFSC Code *</label>' +
                '<input id="dtBkIfsc" class="dt-bk-input" type="text" maxlength="11" placeholder="e.g. HDFC0001234" oninput="this.value=this.value.toUpperCase().replace(/[^A-Z0-9]/g,\'\')" required></div>' +
                '<div><label class="dt-bk-label" for="dtBkBranch">Branch Name (Optional)</label>' +
                '<input id="dtBkBranch" class="dt-bk-input" type="text" placeholder="e.g. Ring Road, Surat"></div>' +
                '</div>' +
                '<div><label class="dt-bk-label">Account Type</label>' +
                '<div class="ws-segmented-control" id="dtBkTypeCtrl">' +
                '<button type="button" class="ws-seg-btn active" data-bk-type="savings" onclick="setBankKycType(\'savings\')">Savings</button>' +
                '<button type="button" class="ws-seg-btn" data-bk-type="current" onclick="setBankKycType(\'current\')">Current</button>' +
                '</div></div>' +
                '<div class="dt-bk-grid-2">' +
                '<div><label class="dt-bk-label" for="dtBkUpi">UPI ID (Optional)</label>' +
                '<input id="dtBkUpi" class="dt-bk-input" type="text" placeholder="e.g. name@okaxis"></div>' +
                '<div><label class="dt-bk-label" for="dtBkPan">PAN Number (Optional)</label>' +
                '<input id="dtBkPan" class="dt-bk-input" type="text" maxlength="10" placeholder="ABCDE1234F" oninput="this.value=this.value.toUpperCase().replace(/[^A-Z0-9]/g,\'\')"></div>' +
                '</div>' +
                '<div style="font-size:0.71rem;color:#6e624d;line-height:1.4;">Your account number is stored securely and shown masked after saving. Valid details are auto-verified immediately — no admin approval required.</div>' +
                '</div></div>' +
                '<div class="dt-bk-footer">' +
                '<div id="dtBkErr" role="alert" style="display:none;padding:8px 11px;border-radius:9px;background:#fef2f2;border:1px solid #fca5a5;color:#991b1b;font-size:0.75rem;font-weight:700;"></div>' +
                '<div id="dtBkOk" role="status" style="display:none;padding:8px 11px;border-radius:9px;background:#ecfdf5;border:1px solid #6ee7b7;color:#065f46;font-size:0.75rem;font-weight:700;"></div>' +
                '<div class="dt-bk-footer-btns">' +
                '<button type="button" class="dt-bk-btn-cancel" onclick="closeBankKycModal()">Cancel</button>' +
                '<button type="submit" id="dtBkSaveBtn" class="dt-bk-btn-save">Save &amp; Verify KYC</button>' +
                '</div></div></form></div>';
            wrap.addEventListener('click', function (ev) {
                if (ev.target === wrap) window.closeBankKycModal();
            });
            document.body.appendChild(wrap);
            return wrap;
        }

        var _bkType = 'savings';
        var _bkHasSaved = false;

        window.setBankKycType = function (t) {
            _bkType = t === 'current' ? 'current' : 'savings';
            var ctrl = document.getElementById('dtBkTypeCtrl');
            if (!ctrl) return;
            ctrl.querySelectorAll('.ws-seg-btn').forEach(function (b) {
                b.classList.toggle('active', b.getAttribute('data-bk-type') === _bkType);
            });
        };

        function paintBankKycStatus(data) {
            var card = document.getElementById('dtBkStatusCard');
            var title = document.getElementById('dtBkStatusTitle');
            var sub = document.getElementById('dtBkStatusSub');
            var badge = document.getElementById('dtBkStatusBadge');
            if (!card || !title || !sub || !badge) return;
            var st = String((data && data.bank_kyc_status) || 'not_submitted').toLowerCase();
            card.classList.remove('is-verified', 'is-pending', 'is-rejected');
            if (st === 'verified') {
                card.classList.add('is-verified');
                badge.textContent = 'VERIFIED';
                badge.style.cssText = 'background:#10b981;color:#fff;';
                title.textContent = 'Bank KYC Auto-Verified';
            } else if (st === 'pending') {
                card.classList.add('is-pending');
                badge.textContent = 'PENDING';
                badge.style.cssText = 'background:#d97706;color:#fff;';
                title.textContent = 'Pending Admin Verification';
            } else if (st === 'rejected') {
                card.classList.add('is-rejected');
                badge.textContent = 'REJECTED';
                badge.style.cssText = 'background:#dc2626;color:#fff;';
                title.textContent = 'Action Required — Re-submit Bank KYC';
            } else {
                badge.textContent = 'NOT SUBMITTED';
                badge.style.cssText = 'background:#f3ebdc;color:#6b5322;';
                title.textContent = 'Add Bank Account for Fast Payouts';
            }
            if (data && data.has_bank) {
                sub.textContent = data.bank_name + ' ' + (data.account_masked || '') + ' · IFSC ' + (data.bank_ifsc || '') + (data.bank_kyc_note ? ' — ' + data.bank_kyc_note : '');
            } else {
                sub.textContent = 'Submit your bank account or UPI ID to enable wallet withdrawals.';
            }
        }

        function setBkMsg(err, ok) {
            var eEl = document.getElementById('dtBkErr');
            var oEl = document.getElementById('dtBkOk');
            if (eEl) { eEl.textContent = err || ''; eEl.style.display = err ? 'block' : 'none'; }
            if (oEl) { oEl.textContent = ok || ''; oEl.style.display = ok ? 'block' : 'none'; }
        }

        window.openBankKycModal = function () {
            var modal = ensureBankKycModal();
            setBkMsg('', '');
            modal.classList.add('active');
            modal.style.setProperty('display', 'flex', 'important');
            modal.style.setProperty('opacity', '1', 'important');
            modal.style.setProperty('visibility', 'visible', 'important');
            modal.style.setProperty('pointer-events', 'auto', 'important');
            modal.style.setProperty('z-index', '3000500', 'important');
            document.body.style.overflow = 'hidden';
            fetch(getPortalApiBase() + '?action=get_bank_kyc&_t=' + Date.now(), {
                credentials: 'same-origin',
                cache: 'no-store',
            })
                .then(function (r) { return r.json().catch(function () { return null; }); })
                .then(function (d) {
                    if (!d || !d.success || !d.bank_kyc) {
                        setBkMsg((d && d.message) || 'Please sign in to manage Bank KYC.', '');
                        return;
                    }
                    var bk = d.bank_kyc;
                    _bkHasSaved = Boolean(bk.has_bank);
                    paintBankKycStatus(bk);
                    var h = document.getElementById('dtBkHolder');
                    var bn = document.getElementById('dtBkBankName');
                    var ac = document.getElementById('dtBkAcct');
                    var acc = document.getElementById('dtBkAcctConfirm');
                    var ifsc = document.getElementById('dtBkIfsc');
                    var br = document.getElementById('dtBkBranch');
                    var upi = document.getElementById('dtBkUpi');
                    var pan = document.getElementById('dtBkPan');
                    if (h) h.value = bk.bank_account_holder || '';
                    if (bn) bn.value = bk.bank_name || '';
                    if (ac) {
                        ac.value = '';
                        ac.placeholder = bk.has_bank ? 'Saved: ' + bk.account_masked + ' (leave blank to keep)' : '9–18 digit account number';
                    }
                    if (acc) acc.value = '';
                    if (ifsc) ifsc.value = bk.bank_ifsc || '';
                    if (br) br.value = bk.bank_branch || '';
                    if (upi) upi.value = bk.bank_upi_id || '';
                    if (pan) pan.value = bk.pan || '';
                    window.setBankKycType(bk.bank_account_type || 'savings');
                })
                .catch(function () {
                    setBkMsg('Could not load Bank KYC right now. Please try again.', '');
                });
        };

        window.closeBankKycModal = function () {
            var modal = document.getElementById('dtBankKycModal');
            if (modal) {
                modal.classList.remove('active');
                modal.style.removeProperty('display');
                modal.style.removeProperty('opacity');
                modal.style.removeProperty('visibility');
                modal.style.removeProperty('pointer-events');
                modal.style.removeProperty('z-index');
            }
            var wltOpen = document.getElementById('wsFullWalletModal');
            document.body.style.overflow = wltOpen && wltOpen.classList.contains('active') ? 'hidden' : '';
        };

        window.submitBankKycForm = function () {
            var btn = document.getElementById('dtBkSaveBtn');
            var holder = String((document.getElementById('dtBkHolder') || {}).value || '').trim();
            var bankName = String((document.getElementById('dtBkBankName') || {}).value || '').trim();
            var acct = String((document.getElementById('dtBkAcct') || {}).value || '').trim();
            var acctConf = String((document.getElementById('dtBkAcctConfirm') || {}).value || '').trim();
            var ifsc = String((document.getElementById('dtBkIfsc') || {}).value || '').trim().toUpperCase();
            var branch = String((document.getElementById('dtBkBranch') || {}).value || '').trim();
            var upi = String((document.getElementById('dtBkUpi') || {}).value || '').trim();
            var pan = String((document.getElementById('dtBkPan') || {}).value || '').trim().toUpperCase();

            setBkMsg('', '');
            if (holder.length < 2 || bankName.length < 2) {
                setBkMsg('Enter Account Holder Name and Bank Name.', '');
                return;
            }
            if (!_bkHasSaved && !/^\d{9,18}$/.test(acct)) {
                setBkMsg('Enter a valid 9–18 digit Bank Account Number.', '');
                return;
            }
            if (acct && (!/^\d{9,18}$/.test(acct) || (acctConf && acct !== acctConf))) {
                setBkMsg('Check Account Number & Confirm Account Number (must match, 9–18 digits).', '');
                return;
            }
            if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
                setBkMsg('Enter a valid 11-character Indian IFSC code (e.g. HDFC0001234).', '');
                return;
            }
            if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
            var hdrs = { 'Content-Type': 'application/json' };
            var csrf = getCsrfToken();
            if (csrf) hdrs['X-CSRF-Token'] = csrf;
            fetch(getPortalApiBase(), {
                method: 'POST',
                credentials: 'same-origin',
                headers: hdrs,
                body: JSON.stringify({
                    action: 'save_bank_kyc',
                    bank_account_holder: holder,
                    bank_name: bankName,
                    bank_account_number: acct,
                    confirm_account_number: acctConf,
                    bank_ifsc: ifsc,
                    bank_branch: branch,
                    bank_upi_id: upi,
                    bank_account_type: _bkType,
                    pan: pan,
                }),
            })
                .then(function (r) { return r.json().catch(function () { return null; }); })
                .then(function (d) {
                    if (btn) { btn.disabled = false; btn.textContent = 'Save & Verify KYC'; }
                    if (!d || !d.success) {
                        setBkMsg((d && d.message) || 'Could not save Bank KYC.', '');
                        return;
                    }
                    _bkHasSaved = true;
                    paintBankKycStatus(d.bank_kyc);
                    var ac = document.getElementById('dtBkAcct');
                    var acc = document.getElementById('dtBkAcctConfirm');
                    if (ac && d.bank_kyc) {
                        ac.value = '';
                        ac.placeholder = 'Saved: ' + d.bank_kyc.account_masked + ' (leave blank to keep)';
                    }
                    if (acc) acc.value = '';
                    setBkMsg('', d.message || 'Bank KYC saved securely!');
                })
                .catch(function () {
                    if (btn) { btn.disabled = false; btn.textContent = 'Save & Verify KYC'; }
                    setBkMsg('Network error saving Bank KYC. Please retry.', '');
                });
        };

        document.addEventListener('keydown', function (ev) {
            if (ev.key === 'Escape') {
                var wm = document.getElementById('dtWalletWithdrawModal');
                if (wm && wm.classList.contains('active')) {
                    window.closeWalletWithdrawModal();
                    return;
                }
                var m = document.getElementById('dtBankKycModal');
                if (m && m.classList.contains('active')) window.closeBankKycModal();
            }
        });

        // Wave 201: Full-Screen Withdraw Amount Sheet (real D1 lock + Bank KYC auto-link + instant sync)
        var _wdMode = 'bank';
        var _wdWithdrawable = 0;
        var _wdHasBank = false;
        var _wdHasUpi = false;

        function ensureWithdrawModal() {
            var el = document.getElementById('dtWalletWithdrawModal');
            if (el) return el;
            var wrap = document.createElement('div');
            wrap.id = 'dtWalletWithdrawModal';
            wrap.className = 'dt-bk-overlay';
            wrap.setAttribute('role', 'dialog');
            wrap.setAttribute('aria-modal', 'true');
            wrap.setAttribute('aria-labelledby', 'dtWdTitle');
            wrap.innerHTML =
                '<div class="dt-bk-box" style="max-width:500px;">' +
                '<div class="dt-bk-header">' +
                '<div><h3 class="dt-bk-title" id="dtWdTitle">Withdraw Amount</h3>' +
                '<div class="dt-bk-sub">Direct payout to your verified Bank / UPI account</div></div>' +
                '<button type="button" class="dt-bk-close" aria-label="Close Withdraw" onclick="closeWalletWithdrawModal()">' +
                '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>' +
                '</button></div>' +
                '<form id="dtWdForm" style="display:flex;flex-direction:column;flex:1;min-height:0;" onsubmit="event.preventDefault();submitWalletWithdrawForm();">' +
                '<div class="dt-bk-body">' +
                '<div class="dt-wd-balance-grid">' +
                '<div><span class="dt-wd-bal-lbl">WALLET</span><span class="dt-wd-bal-val" id="dtWdBalTotal">₹0</span></div>' +
                '<div><span class="dt-wd-bal-lbl">IN HOLD</span><span class="dt-wd-bal-val" id="dtWdBalHold" style="color:#b45309;">₹0</span></div>' +
                '<div><span class="dt-wd-bal-lbl">WITHDRAWABLE</span><span class="dt-wd-bal-val" id="dtWdBalAvail" style="color:#047857;">₹0</span></div>' +
                '</div>' +
                '<div class="dt-bk-status-card" id="dtWdDestCard">' +
                '<div style="min-width:0;flex:1;"><div style="font-size:0.76rem;font-weight:800;color:#181512;" id="dtWdDestTitle">Checking Bank KYC...</div>' +
                '<div style="font-size:0.71rem;color:#5c4d35;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" id="dtWdDestSub">Loading saved payout destination</div></div>' +
                '<button type="button" class="dt-bk-chip" onclick="closeWalletWithdrawModal();openBankKycModal();" id="dtWdDestBtn">Manage</button>' +
                '</div>' +
                '<div class="dt-bk-section">' +
                '<div><label class="dt-bk-label">Payout Method</label>' +
                '<div class="ws-segmented-control" id="dtWdModeCtrl">' +
                '<button type="button" class="ws-seg-btn active" data-wd-mode="bank" onclick="setWithdrawMode(\'bank\')">Bank (IMPS/NEFT)</button>' +
                '<button type="button" class="ws-seg-btn" data-wd-mode="upi" onclick="setWithdrawMode(\'upi\')">UPI Payout</button>' +
                '</div></div>' +
                '<div><label class="dt-bk-label" for="dtWdAmount">Amount to Withdraw (₹) *</label>' +
                '<input id="dtWdAmount" class="dt-bk-input" type="number" inputmode="decimal" min="10" step="1" placeholder="Enter amount (min ₹10)" required>' +
                '<div class="dt-bk-bank-chips" id="dtWdQuickPills"></div></div>' +
                '<div><label class="dt-bk-label" for="dtWdNote">Note (Optional)</label>' +
                '<input id="dtWdNote" class="dt-bk-input" type="text" maxlength="100" placeholder="e.g. Monthly margin payout"></div>' +
                '</div></div>' +
                '<div class="dt-bk-footer">' +
                '<div id="dtWdErr" role="alert" style="display:none;padding:8px 11px;border-radius:9px;background:#fef2f2;border:1px solid #fca5a5;color:#991b1b;font-size:0.75rem;font-weight:700;"></div>' +
                '<div id="dtWdOk" role="status" style="display:none;padding:8px 11px;border-radius:9px;background:#ecfdf5;border:1px solid #6ee7b7;color:#065f46;font-size:0.75rem;font-weight:700;"></div>' +
                '<div class="dt-bk-footer-btns">' +
                '<button type="button" class="dt-bk-btn-cancel" onclick="closeWalletWithdrawModal()">Cancel</button>' +
                '<button type="submit" id="dtWdSubmitBtn" class="dt-bk-btn-save" style="display:inline-flex;align-items:center;justify-content:center;gap:6px;">' +
                '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"></path><polyline points="7 10 12 15 17 10"></polyline><path d="M5 21h14"></path></svg>' +
                '<span>Request Withdrawal</span></button>' +
                '</div></div></form>' +
                '<div id="dtWdSuccessView" class="dt-wd-success-wrap" style="display:none;"></div>' +
                '</div>';
            wrap.addEventListener('click', function (ev) {
                if (ev.target === wrap) window.closeWalletWithdrawModal();
            });
            document.body.appendChild(wrap);
            return wrap;
        }

        function setWdMsg(err, ok) {
            var e = document.getElementById('dtWdErr');
            var o = document.getElementById('dtWdOk');
            if (e) { e.textContent = err || ''; e.style.display = err ? 'block' : 'none'; }
            if (o) { o.textContent = ok || ''; o.style.display = ok ? 'block' : 'none'; }
        }

        window.setWithdrawMode = function (mode) {
            _wdMode = mode === 'upi' ? 'upi' : 'bank';
            var ctrl = document.getElementById('dtWdModeCtrl');
            if (ctrl) {
                ctrl.querySelectorAll('.ws-seg-btn').forEach(function (b) {
                    b.classList.toggle('active', b.getAttribute('data-wd-mode') === _wdMode);
                });
            }
        };

        function paintWithdrawBalance(wallet) {
            var bal = Number((wallet && wallet.balance) || 0);
            var hold = Number((wallet && wallet.pending_payout) || 0);
            _wdWithdrawable = Math.max(0, Math.round((bal - hold) * 100) / 100);
            var bt = document.getElementById('dtWdBalTotal');
            var bh = document.getElementById('dtWdBalHold');
            var ba = document.getElementById('dtWdBalAvail');
            if (bt) bt.textContent = '₹' + Math.round(bal).toLocaleString('en-IN');
            if (bh) bh.textContent = '₹' + Math.round(hold).toLocaleString('en-IN');
            if (ba) ba.textContent = '₹' + Math.floor(_wdWithdrawable).toLocaleString('en-IN');
            var qWrap = document.getElementById('dtWdQuickPills');
            if (qWrap) {
                var cands = [100, 200, 500, 1000, 2000].filter(function (v) { return v <= _wdWithdrawable; });
                var html = cands.map(function (v) {
                    return '<button type="button" class="dt-bk-chip" onclick="var i=document.getElementById(\'dtWdAmount\');if(i)i.value=\'' + v + '\';">₹' + v.toLocaleString('en-IN') + '</button>';
                }).join('');
                if (_wdWithdrawable >= 10) {
                    html += '<button type="button" class="dt-bk-chip" style="background:#1d1710;color:#fef3c7;border-color:#d4af37;" onclick="var i=document.getElementById(\'dtWdAmount\');if(i)i.value=\'' + Math.floor(_wdWithdrawable) + '\';">Max ₹' + Math.floor(_wdWithdrawable).toLocaleString('en-IN') + '</button>';
                }
                qWrap.innerHTML = html;
            }
        }

        window.openWalletWithdrawModal = function () {
            var modal = ensureWithdrawModal();
            setWdMsg('', '');
            var formEl = document.getElementById('dtWdForm');
            var succEl = document.getElementById('dtWdSuccessView');
            if (formEl) formEl.style.display = 'flex';
            if (succEl) { succEl.style.display = 'none'; succEl.innerHTML = ''; }
            var amtInp = document.getElementById('dtWdAmount');
            var noteInp = document.getElementById('dtWdNote');
            if (amtInp) amtInp.value = '';
            if (noteInp) noteInp.value = '';
            paintWithdrawBalance(window.b2bWallet || {});
            modal.classList.add('active');
            modal.style.setProperty('display', 'flex', 'important');
            modal.style.setProperty('opacity', '1', 'important');
            modal.style.setProperty('visibility', 'visible', 'important');
            modal.style.setProperty('pointer-events', 'auto', 'important');
            modal.style.setProperty('z-index', '3000500', 'important');
            document.body.style.overflow = 'hidden';

            var base = getPortalApiBase();
            Promise.all([
                fetch(base + '?action=get_wallet&_t=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json().catch(function () { return null; }); }),
                fetch(base + '?action=get_bank_kyc&_t=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json().catch(function () { return null; }); }),
            ]).then(function (res) {
                var wRes = res[0];
                var bRes = res[1];
                if (wRes && wRes.success && wRes.wallet) {
                    window.b2bWallet = wRes.wallet;
                    paintWithdrawBalance(wRes.wallet);
                    if (typeof window.renderB2bWallet === 'function') window.renderB2bWallet();
                }
                var card = document.getElementById('dtWdDestCard');
                var title = document.getElementById('dtWdDestTitle');
                var sub = document.getElementById('dtWdDestSub');
                var btn = document.getElementById('dtWdDestBtn');
                var bk = bRes && bRes.success && bRes.bank_kyc ? bRes.bank_kyc : null;
                _wdHasBank = Boolean(bk && bk.has_bank);
                _wdHasUpi = Boolean(bk && bk.bank_upi_id);
                if (card && title && sub) {
                    card.classList.remove('is-verified', 'is-pending', 'is-rejected');
                    if (_wdHasBank || _wdHasUpi) {
                        card.classList.add('is-verified');
                        title.textContent = (bk.bank_name || 'Verified Payout') + ' • ' + (bk.bank_kyc_status === 'verified' ? 'VERIFIED' : String(bk.bank_kyc_status || '').toUpperCase());
                        sub.textContent = (_wdHasBank ? (bk.account_masked + ' · ' + bk.bank_ifsc) : '') + (_wdHasUpi ? ((_wdHasBank ? ' · ' : '') + 'UPI ' + bk.bank_upi_id) : '');
                        if (btn) btn.textContent = 'Change';
                    } else {
                        card.classList.add('is-pending');
                        title.textContent = 'Bank KYC Not Added Yet';
                        sub.textContent = 'Add your Bank Account or UPI ID to withdraw funds.';
                        if (btn) btn.textContent = 'Add KYC';
                    }
                }
            }).catch(function () {});
        };

        window.closeWalletWithdrawModal = function () {
            var modal = document.getElementById('dtWalletWithdrawModal');
            if (modal) {
                modal.classList.remove('active');
                modal.style.removeProperty('display');
                modal.style.removeProperty('opacity');
                modal.style.removeProperty('visibility');
                modal.style.removeProperty('pointer-events');
                modal.style.removeProperty('z-index');
            }
            var wltOpen = document.getElementById('wsFullWalletModal');
            document.body.style.overflow = wltOpen && wltOpen.classList.contains('active') ? 'hidden' : '';
        };

        window.submitWalletWithdrawForm = function () {
            var btn = document.getElementById('dtWdSubmitBtn');
            var amt = Math.round(Number((document.getElementById('dtWdAmount') || {}).value || 0) * 100) / 100;
            var note = String((document.getElementById('dtWdNote') || {}).value || '').trim();
            setWdMsg('', '');
            if (!Number.isFinite(amt) || amt < 10) {
                setWdMsg('Minimum withdrawal amount is ₹10.', '');
                return;
            }
            if (amt > _wdWithdrawable) {
                setWdMsg('Insufficient withdrawable balance (Max ₹' + Math.floor(_wdWithdrawable).toLocaleString('en-IN') + ').', '');
                return;
            }
            if (_wdMode === 'bank' && !_wdHasBank) {
                setWdMsg('Please add your Bank Account & IFSC in Wallet → Bank KYC first.', '');
                return;
            }
            if (_wdMode === 'upi' && !_wdHasUpi) {
                setWdMsg('Please save your UPI ID in Wallet → Bank KYC first.', '');
                return;
            }
            if (btn) { btn.disabled = true; btn.textContent = 'Processing...'; }
            var reqKey = 'WLT-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
            var hdrs = { 'Content-Type': 'application/json' };
            var csrf = getCsrfToken();
            if (csrf) hdrs['X-CSRF-Token'] = csrf;
            fetch(getPortalApiBase(), {
                method: 'POST',
                credentials: 'same-origin',
                headers: hdrs,
                body: JSON.stringify({
                    action: 'wallet_withdraw_request',
                    amount: amt,
                    payout_mode: _wdMode,
                    note: note,
                    client_request_id: reqKey,
                }),
            })
                .then(function (r) { return r.json().catch(function () { return null; }); })
                .then(function (d) {
                    if (btn) { btn.disabled = false; btn.textContent = 'Request Withdrawal'; }
                    if (!d || !d.success) {
                        setWdMsg((d && (d.message || d.error)) || 'Could not submit withdrawal request.', '');
                        return;
                    }
                    if (d.wallet) {
                        window.b2bWallet = d.wallet;
                        paintWithdrawBalance(d.wallet);
                        if (typeof window.renderB2bWallet === 'function') window.renderB2bWallet();
                        if (typeof window.refreshB2bWallet === 'function') window.refreshB2bWallet();
                    }
                    var inp = document.getElementById('dtWdAmount');
                    if (inp) inp.value = '';
                    // Wave 202: Show luxury animated confirmation popup with checkmark & 24-hour message
                    var formEl = document.getElementById('dtWdForm');
                    var succEl = document.getElementById('dtWdSuccessView');
                    if (formEl && succEl) {
                        var refTxt = escHtml(d.reference || reqKey);
                        var destTxt = escHtml(d.destination || (_wdMode === 'upi' ? 'Saved UPI ID' : 'Saved Bank Account'));
                        var modeLbl = _wdMode === 'upi' ? 'UPI Payout' : 'Bank Transfer (IMPS/NEFT)';
                        formEl.style.display = 'none';
                        succEl.style.display = 'flex';
                        succEl.innerHTML =
                            '<div class="dt-wd-check-ring" aria-hidden="true">' +
                            '<svg class="dt-wd-check-svg" viewBox="0 0 52 52">' +
                            '<circle class="dt-wd-check-circle" cx="26" cy="26" r="23"></circle>' +
                            '<path class="dt-wd-check-tick" d="M15 27l7.5 7.5L38 19"></path>' +
                            '</svg></div>' +
                            '<h4 class="dt-wd-success-title">Withdrawal Request Submitted!</h4>' +
                            '<div class="dt-wd-success-amt">₹' + Math.round(amt).toLocaleString('en-IN') + '</div>' +
                            '<div class="dt-wd-success-meta">' +
                            '<div class="dt-wd-success-row"><span>Reference ID</span><strong>' + refTxt + '</strong></div>' +
                            '<div class="dt-wd-success-row"><span>Payout Mode</span><strong>' + modeLbl + '</strong></div>' +
                            '<div class="dt-wd-success-row"><span>Destination</span><strong>' + destTxt + '</strong></div>' +
                            '<div class="dt-wd-success-row"><span>Status</span><strong style="color:#059669;">Processing</strong></div>' +
                            '</div>' +
                            '<div class="dt-wd-24h-pill">' +
                            '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#b45309" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>' +
                            '<span>Your withdrawal amount will be received in your saved Bank / UPI account within <strong>24 hours</strong>.</span>' +
                            '</div>' +
                            '<div class="dt-bk-footer-btns" style="width:100%;margin-top:4px;">' +
                            '<button type="button" class="dt-bk-btn-cancel" onclick="closeWalletWithdrawModal()">View Passbook</button>' +
                            '<button type="button" class="dt-bk-btn-save" onclick="closeWalletWithdrawModal()">Done</button>' +
                            '</div>';
                    } else {
                        setWdMsg('', d.message || 'Withdrawal request submitted! Amount will be received within 24 hours.');
                    }
                })
                .catch(function () {
                    if (btn) { btn.disabled = false; btn.textContent = 'Request Withdrawal'; }
                    setWdMsg('Network error submitting withdrawal. Please retry.', '');
                });
        };
    })();
})();

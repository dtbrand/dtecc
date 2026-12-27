/**
 * admin.js — Luxury Executive Admin Dashboard & WhatsApp CRM Engine
 * DT Brand's & Jai Hanuman Tex
 */

(function () {
    'use strict';

    // ════ LIVE DATASETS & REAL DYNAMIC ENGINE (No Demo Fallbacks) ════
    let products =
        window.DT_DASH && Array.isArray(window.DT_DASH.products)
            ? window.DT_DASH.products
            : window.DT_GLOBAL_PRODS && Array.isArray(window.DT_GLOBAL_PRODS)
              ? window.DT_GLOBAL_PRODS
              : [];

    let orders =
        window.DT_DASH && Array.isArray(window.DT_DASH.orders)
            ? window.DT_DASH.orders
            : window.DT_GLOBAL_ORDERS && Array.isArray(window.DT_GLOBAL_ORDERS)
              ? window.DT_GLOBAL_ORDERS
              : [];

    let partners =
        window.DT_DASH && Array.isArray(window.DT_DASH.partners)
            ? window.DT_DASH.partners
            : window.DT_GLOBAL_PARTNERS && Array.isArray(window.DT_GLOBAL_PARTNERS)
              ? window.DT_GLOBAL_PARTNERS
              : [];

    let waLeads = window.DT_DASH && Array.isArray(window.DT_DASH.wa_leads) ? window.DT_DASH.wa_leads : [];

    function dtNormalizeWaDigits(raw) {
        const d = String(raw || '').replace(/[^0-9]/g, '');
        if (!d) return '';
        if (d.length === 10) return '91' + d;
        return d;
    }

    function dtFormatPhoneDisplay(raw) {
        const d = String(raw || '').replace(/[^0-9]/g, '');
        if (!d) return '—';
        if (d.length === 12 && d.startsWith('91')) return '+91 ' + d.slice(2);
        if (d.length === 10) return '+91 ' + d;
        return '+' + d;
    }

    function dtEsc(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function admConfirmAction(msg, onConfirm) {
        var old = document.getElementById('admInlineConfirmBox');
        if (old) old.remove();
        var el = document.createElement('div');
        el.id = 'admInlineConfirmBox';
        el.style.cssText =
            'position:fixed;inset:0;background:rgba(17,24,39,0.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';
        el.innerHTML =
            '<div style="background:#fff;border-radius:12px;max-width:390px;width:100%;border:1.5px solid #D4AF37;box-shadow:0 20px 45px rgba(0,0,0,0.3);overflow:hidden;font-family:Inter,sans-serif;">' +
            '<div style="padding:13px 18px;background:#181512;color:#D4AF37;font-weight:800;font-size:14px;">Confirm Action</div>' +
            '<div class="adm-confirm-msg" style="padding:18px;font-size:13.5px;color:#1F2937;line-height:1.5;"></div>' +
            '<div style="padding:12px 18px;display:flex;justify-content:flex-end;gap:10px;background:#F9FAFB;border-top:1px solid #E5E7EB;">' +
            '<button type="button" class="adm-btn-secondary adm-cnf-cancel">Cancel</button>' +
            '<button type="button" class="adm-btn-primary adm-cnf-ok">Confirm</button>' +
            '</div></div>';
        el.querySelector('.adm-confirm-msg').textContent = msg;
        el.querySelector('.adm-cnf-cancel').onclick = function () {
            el.remove();
        };
        el.querySelector('.adm-cnf-ok').onclick = function () {
            el.remove();
            onConfirm();
        };
        el.onclick = function (e) {
            if (e.target === el) el.remove();
        };
        document.body.appendChild(el);
    }
    window.dtShowConfirmModal = admConfirmAction;
    window.dtShowPromptModal = function (msg, defVal, onSubmit) {
        var old = document.getElementById('admInlinePromptBox');
        if (old) old.remove();
        var el = document.createElement('div');
        el.id = 'admInlinePromptBox';
        el.style.cssText =
            'position:fixed;inset:0;background:rgba(17,24,39,0.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';
        el.innerHTML =
            '<div style="background:#fff;border-radius:12px;max-width:410px;width:100%;border:1.5px solid #D4AF37;box-shadow:0 20px 45px rgba(0,0,0,0.3);overflow:hidden;font-family:Inter,sans-serif;">' +
            '<div style="padding:13px 18px;background:#181512;color:#D4AF37;font-weight:800;font-size:14px;">Input Required</div>' +
            '<div style="padding:18px;"><div class="adm-prm-msg" style="font-size:13px;color:#1F2937;margin-bottom:10px;"></div><input type="text" class="adm-form-input adm-prm-inp" style="width:100%;box-sizing:border-box;"></div>' +
            '<div style="padding:12px 18px;display:flex;justify-content:flex-end;gap:10px;background:#F9FAFB;border-top:1px solid #E5E7EB;">' +
            '<button type="button" class="adm-btn-secondary adm-prm-cancel">Cancel</button>' +
            '<button type="button" class="adm-btn-primary adm-prm-ok">Submit</button>' +
            '</div></div>';
        el.querySelector('.adm-prm-msg').textContent = msg;
        var inp = el.querySelector('.adm-prm-inp');
        inp.value = defVal || '';
        el.querySelector('.adm-prm-cancel').onclick = function () {
            el.remove();
        };
        el.querySelector('.adm-prm-ok').onclick = function () {
            var v = inp.value.trim();
            el.remove();
            if (v && typeof onSubmit === 'function') onSubmit(v);
        };
        inp.onkeydown = function (e) {
            if (e.key === 'Enter') el.querySelector('.adm-prm-ok').click();
            if (e.key === 'Escape') el.remove();
        };
        el.onclick = function (e) {
            if (e.target === el) el.remove();
        };
        document.body.appendChild(el);
        inp.focus();
    };

    // ════ INITIALIZATION ════
    document.addEventListener('DOMContentLoaded', function () {
        initSidebar();
        initTabs();
        initCharts();
        renderProductsTable();
        renderOrdersTable();
        renderPartnersTable();
        renderWhatsAppLeads();
        initSearchInputs();
        initBroadcaster();
        renderKPISparklines();
        const activeRangeBtn = document.querySelector('.adm-ref-time-pill.active');
        if (typeof window.switchAdmRefTimeRange === 'function' && dtDash() && dtDash().sales) {
            window.switchAdmRefTimeRange('1M', activeRangeBtn);
        } else {
            renderRefSalesChart();
        }

        window.addEventListener('resize', function () {
            renderRefSalesChart();
        });
    });

    // ════════════════════════════════════════════════════════════════
    //  REAL DASHBOARD SERIES (window.DT_DASH, emitted by admin/index.php)
    //  Every chart below used to draw from hardcoded arrays baked into this
    //  file, so the graphs never matched the KPI numbers above them.
    // ════════════════════════════════════════════════════════════════
    function dtDash() {
        return window.DT_DASH && typeof window.DT_DASH === 'object' ? window.DT_DASH : null;
    }

    function dtInr(n) {
        return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
    }

    /** Short axis label: 12,50,000 -> ₹12.5L. */
    function dtAxisLabel(v) {
        v = Number(v) || 0;
        if (v >= 10000000) return '₹' + (v / 10000000).toFixed(1) + 'Cr';
        if (v >= 100000) return '₹' + (v / 100000).toFixed(1) + 'L';
        if (v >= 1000) return '₹' + Math.round(v / 1000) + 'k';
        return '₹' + Math.round(v);
    }

    /** Round a peak up to a clean axis ceiling so bars never touch the top. */
    function dtNiceMax(v) {
        v = Number(v) || 0;
        if (v <= 0) return 1000;
        const mag = Math.pow(10, Math.floor(Math.log10(v)));
        return Math.max(mag, Math.ceil((v * 1.1) / mag) * mag);
    }

    /** Size a canvas for the device pixel ratio and clear it. */
    function dtPrepCanvas(canvas, height) {
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        const width = rect.width || (canvas.parentElement ? canvas.parentElement.clientWidth : 0) || 500;
        canvas.width = Math.max(1, Math.round(width * dpr));
        canvas.height = Math.max(1, Math.round(height * dpr));
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        return { ctx: ctx, width: width, height: height };
    }

    /** Honest empty state instead of inventing a shape. */
    function dtEmptyCanvas(ctx, width, height, msg) {
        ctx.clearRect(0, 0, width, height);
        ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#A8A29E';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(msg, width / 2, height / 2);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
    }

    // Which range pill is active. The old switchAdmRefTimeRange() re-rendered the
    // very same hardcoded bars for every range, so 1W, 1M and 1Y were identical.
    var admRefRange = '1M';

    function renderRefSalesChart() {
        const canvas = document.getElementById('admRefSalesChart');
        if (!canvas) return;
        const c = dtPrepCanvas(canvas, 180);
        if (!c) return;
        const ctx = c.ctx,
            width = c.width,
            height = c.height;

        const dash = dtDash();
        const series = dash && dash.sales ? dash.sales[admRefRange] : null;
        if (!series) {
            dtEmptyCanvas(ctx, width, height, 'Sales data unavailable');
            return;
        }
        if (!series.hasData) {
            dtEmptyCanvas(ctx, width, height, 'No sales recorded in this period yet');
            return;
        }

        const padLeft = 52;
        const padRight = 20;
        const padTop = 15;
        const padBottom = 25;
        const chartW = width - padLeft - padRight;
        const chartH = height - padTop - padBottom;

        const cur = series.current || [];
        const prev = series.previous || [];
        let peakVal = 0;
        cur.forEach(function (v) {
            if (Number(v) > peakVal) peakVal = Number(v);
        });
        prev.forEach(function (v) {
            if (Number(v) > peakVal) peakVal = Number(v);
        });
        const axisMax = dtNiceMax(peakVal);

        // Y-axis grid & labels scaled to the real peak. The old fixed
        // ₹0k-₹200k ladder flattened any real turnover below ₹200k to nothing.
        ctx.font = '10px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#8A681F';
        ctx.textAlign = 'right';
        for (let gi = 0; gi < 5; gi++) {
            const gy = padTop + (chartH / 4) * gi;
            ctx.fillText(dtAxisLabel(axisMax * (1 - gi / 4)), padLeft - 8, gy + 3);
            ctx.beginPath();
            ctx.setLineDash([3, 3]);
            ctx.strokeStyle = '#F0EBE0';
            ctx.lineWidth = 1;
            ctx.moveTo(padLeft, gy);
            ctx.lineTo(width - padRight, gy);
            ctx.stroke();
        }
        ctx.setLineDash([]);

        const slots = cur.length || 1;
        const slotW = chartW / slots;
        const barW = Math.max(2.5, Math.min(12, slotW * 0.34));
        const labels = series.labels || [];
        const labelEvery = Math.max(1, Math.ceil(slots / 12));

        for (let i = 0; i < slots; i++) {
            const x = padLeft + i * slotW + (slotW - (barW * 2 + 2)) / 2;
            const pv = Number(prev[i] || 0);
            const cv = Number(cur[i] || 0);

            // Previous-period bar (slate).
            const pH = axisMax > 0 ? (pv / axisMax) * chartH : 0;
            if (pH > 0.4) {
                ctx.fillStyle = '#E2E8F0';
                ctx.beginPath();
                if (ctx.roundRect) {
                    ctx.roundRect(x, padTop + chartH - pH, barW, pH, [3, 3, 0, 0]);
                } else {
                    ctx.rect(x, padTop + chartH - pH, barW, pH);
                }
                ctx.fill();
            }

            // Current-period bar. Emerald marks the genuine best bucket, which
            // used to be pinned to index 7 no matter what the data said.
            const cH = axisMax > 0 ? (cv / axisMax) * chartH : 0;
            if (cH > 0.4) {
                if (i === series.peak) {
                    ctx.fillStyle = '#16A34A';
                } else {
                    const goldGrad = ctx.createLinearGradient(0, padTop + chartH - cH, 0, padTop + chartH);
                    goldGrad.addColorStop(0, '#D4AF37');
                    goldGrad.addColorStop(1, '#8A681F');
                    ctx.fillStyle = goldGrad;
                }
                ctx.beginPath();
                if (ctx.roundRect) {
                    ctx.roundRect(x + barW + 2, padTop + chartH - cH, barW, cH, [3, 3, 0, 0]);
                } else {
                    ctx.rect(x + barW + 2, padTop + chartH - cH, barW, cH);
                }
                ctx.fill();
            }

            if (labels[i] !== undefined && i % labelEvery === 0) {
                ctx.font = '9px "Plus Jakarta Sans", sans-serif';
                ctx.fillStyle = '#A8A29E';
                ctx.textAlign = 'center';
                ctx.fillText(String(labels[i]), x + barW + 1, height - 8);
            }
        }
        ctx.textAlign = 'left';
    }

    // All three ranges are served inline in window.DT_DASH, so the pills work
    // with no network round trip. The old version fetched
    // /api/orders.php?action=analytics&range=... which ignored `range` and
    // returned lifetime totals, then re-drew the same fake chart regardless.
    window.switchAdmRefTimeRange = function (range, btn) {
        const dash = dtDash();
        if (!dash || !dash.sales || !dash.sales[range]) {
            if (window.showToast) {
                window.showToast('Sales data is not available on this page', 'error');
            }
            return;
        }

        document.querySelectorAll('.adm-ref-time-pill').forEach((p) => {
            const matchesBtn = btn ? p === btn : String(p.textContent || '').trim() === range;
            p.classList.toggle('active', matchesBtn);
        });

        admRefRange = range;
        const s = dash.sales[range];
        const words = { '1W': '7 days', '1M': '30 days', '1Y': '12 months' }[range] || range;

        const amtEl = document.querySelector('.adm-ref-sales-amt');
        if (amtEl) amtEl.textContent = dtInr(s.total);

        const growthEl = document.querySelector('.adm-ref-sales-growth');
        if (growthEl) {
            if (!s.hasData) {
                growthEl.textContent = 'No sales recorded in the last ' + words + ' yet';
            } else {
                const g = Number(s.growth) || 0;
                const sign = g >= 0 ? '+ ' : '- ';
                const arrowSvg =
                    g >= 0
                        ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="display:inline-block; vertical-align:middle; margin-right:3px;"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>'
                        : '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="display:inline-block; vertical-align:middle; margin-right:3px;"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"></polyline><polyline points="17 18 23 18 23 12"></polyline></svg>';
                growthEl.innerHTML =
                    arrowSvg +
                    sign +
                    Math.abs(g).toFixed(1) +
                    '% vs the previous ' +
                    words +
                    ' · ' +
                    s.count +
                    ' order' +
                    (s.count === 1 ? '' : 's');
            }
        }

        const capEl = document.getElementById('admRefRangeCaption');
        if (capEl) {
            capEl.textContent = 'Last ' + words + ' · ' + s.count + ' order' + (s.count === 1 ? '' : 's');
        }

        const periodEl = document.getElementById('admRefPeriodLabel');
        if (periodEl) {
            if (s.periodLabel) {
                periodEl.textContent = s.periodLabel;
            } else if (s.labels && s.labels.length) {
                periodEl.textContent = s.labels[0] + ' – ' + s.labels[s.labels.length - 1];
            }
        }

        const legPrev = document.getElementById('admRefLegPrev');
        if (legPrev) legPrev.textContent = 'Previous ' + words;
        const legCur = document.getElementById('admRefLegCur');
        if (legCur) legCur.textContent = 'Last ' + words;

        renderRefSalesChart();
    };

    function renderKPISparklines() {
        const sparkContainers = document.querySelectorAll('.adm-kpi-sparkline');
        if (!sparkContainers.length) return;

        // Realistic financial waveforms for distinct KPI metrics
        const waveProfiles = {
            up: [
                { path: 'M 2 28 C 16 26, 26 30, 40 18 C 54 8, 68 14, 88 4', endX: 88, endY: 4 },
                { path: 'M 2 26 C 14 28, 28 16, 44 18 C 58 20, 70 8, 88 3', endX: 88, endY: 3 },
                { path: 'M 2 30 C 18 20, 32 22, 48 12 C 62 6, 74 10, 88 5', endX: 88, endY: 5 },
                { path: 'M 2 24 C 16 30, 30 14, 46 16 C 60 18, 74 6, 88 2', endX: 88, endY: 2 },
            ],
            down: [
                { path: 'M 2 4 C 16 6, 28 16, 44 14 C 58 20, 72 24, 88 28', endX: 88, endY: 28 },
                { path: 'M 2 6 C 18 4, 30 20, 48 18 C 62 24, 74 22, 88 30', endX: 88, endY: 30 },
            ],
        };

        sparkContainers.forEach(function (el, idx) {
            const isUp = el.getAttribute('data-trend') !== 'down';
            const profiles = isUp ? waveProfiles.up : waveProfiles.down;
            const profile = profiles[idx % profiles.length];
            const gradId = 'kpiGrad_' + idx + '_' + (isUp ? 'up' : 'down');
            const strokeColor = isUp ? '#16A34A' : '#DC2626';
            const fillColor = isUp ? '#22C55E' : '#EF4444';

            const svgHtml =
                '<svg viewBox="0 0 92 32" width="90" height="32" style="overflow:visible; display:block;">' +
                '<defs>' +
                '<linearGradient id="' +
                gradId +
                '" x1="0" y1="0" x2="0" y2="1">' +
                '<stop offset="0%" stop-color="' +
                fillColor +
                '" stop-opacity="0.32" />' +
                '<stop offset="100%" stop-color="' +
                fillColor +
                '" stop-opacity="0.0" />' +
                '</linearGradient>' +
                '</defs>' +
                // Area fill under curve
                '<path d="' +
                profile.path +
                ' L ' +
                profile.endX +
                ' 32 L 2 32 Z" fill="url(#' +
                gradId +
                ')" stroke="none" />' +
                // Smooth curved line
                '<path d="' +
                profile.path +
                '" fill="none" stroke="' +
                strokeColor +
                '" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" />' +
                // Glowing outer pulse ring
                '<circle cx="' +
                profile.endX +
                '" cy="' +
                profile.endY +
                '" r="5.5" fill="none" stroke="' +
                strokeColor +
                '" stroke-width="1.2" opacity="0.35" />' +
                // Crisp end point dot
                '<circle cx="' +
                profile.endX +
                '" cy="' +
                profile.endY +
                '" r="3" fill="' +
                strokeColor +
                '" stroke="#FFFFFF" stroke-width="1.5" />' +
                '</svg>';

            el.innerHTML = svgHtml;
        });
    }

    // initLiveTickers() stood here. It bound to #liveUsersCount and every 4
    // seconds random-walked the number with a floor of 90 and a fallback of 142,
    // so "Live Users Online" was an animated invention with no data behind it.
    // The tile now prints the real count of orders awaiting action, and the id
    // is gone from the markup so nothing can drive it from JavaScript.

    // ════ SIDEBAR CONTROLS (DELEGATES TO adminsidebar.php) ════
    function initSidebar() {
        // Self-contained in adminsidebar.php to guarantee zero conflicting listeners
    }

    // ════ TAB ROUTING ════
    window.switchAdmTab = function (tabId) {
        if (tabId === 'catalogue' && !document.getElementById('tab-catalogue')) {
            tabId = 'products';
        }
        const targetTab = document.getElementById('tab-' + tabId);
        if (!targetTab) {
            const routeFallback = {
                overview: '/admin/',
                products: '/admin/products/',
                catalogue: '/admin/catalogue/',
                orders: '/admin/orders/',
                whatsapp: '/admin/whatsapp/',
                partners: '/admin/customers/wholesalers.php',
                customers: '/admin/customers/',
                inventory: '/admin/inventory/',
                pricing: '/admin/pricing/',
                shipping: '/admin/shipping/',
                payments: '/admin/payments/',
                marketing: '/admin/marketing/',
                reviews: '/admin/reviews/',
                reports: '/admin/reports/',
                cms: '/admin/cms/',
                media: '/admin/media/',
                notifications: '/admin/notifications/',
                users: '/admin/users/',
                settings: '/admin/settings/',
                system: '/admin/system/',
            };
            if (routeFallback[tabId]) {
                window.location.href = routeFallback[tabId];
            }
            return;
        }

        const tabs = document.querySelectorAll('.adm-tab-panel');
        const navItems = document.querySelectorAll('.adm-nav-item');
        const subnavItems = document.querySelectorAll('.adm-subnav-item');
        const dockItems = document.querySelectorAll('.adm-mobile-bottom-dock .adm-dock-item');

        tabs.forEach((tab) => tab.classList.remove('active'));
        navItems.forEach((item) => item.classList.remove('active'));
        subnavItems.forEach((item) => item.classList.remove('active'));
        dockItems.forEach((item) => item.classList.remove('active'));

        const targetNav = document.getElementById('navItem-' + tabId);
        const targetSubnav = document.getElementById('subnav-' + tabId);

        targetTab.classList.add('active');
        if (targetNav) targetNav.classList.add('active');
        if (targetSubnav) targetSubnav.classList.add('active');

        // Sync mobile bottom dock active tab
        dockItems.forEach((item) => {
            const onclick = item.getAttribute('onclick') || '';
            const href = item.getAttribute('href') || '';
            if (
                onclick.includes(tabId) ||
                (tabId === 'overview' && href.includes('admin.php')) ||
                (tabId === 'products' && href.includes('products'))
            ) {
                item.classList.add('active');
            }
        });

        // Close mobile sidebar if open
        const sidebar = document.getElementById('admSidebar');
        const backdrop = document.getElementById('admSidebarBackdrop');
        if (sidebar) sidebar.classList.remove('mobile-open');
        if (backdrop) backdrop.style.display = 'none';

        // Re-render chart if switching to overview
        if (tabId === 'overview') {
            setTimeout(renderRefSalesChart, 50);
            setTimeout(renderRevenueChart, 50);
        }

        // Scroll to top smoothly
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    function initTabs() {
        // Support hash URL like #orders, #products
        const hash = window.location.hash.replace('#', '');
        if (hash && document.getElementById('tab-' + hash)) {
            window.switchAdmTab(hash);
        }
    }

    // ════ MOBILE SEARCH BAR CONTROLS (SHOP PAGE STYLE) ════
    window.openAdmMobileSearch = function () {
        const header = document.getElementById('admHeaderMain') || document.querySelector('.adm-header');
        if (header) {
            header.classList.add('mobile-search-active');
            setTimeout(() => {
                const mobInput = document.getElementById('admMobileGlobalSearch');
                if (mobInput) mobInput.focus();
            }, 50);
        }
    };

    window.closeAdmMobileSearch = function () {
        const header = document.getElementById('admHeaderMain') || document.querySelector('.adm-header');
        if (header) {
            header.classList.remove('mobile-search-active');
            const mobInput = document.getElementById('admMobileGlobalSearch');
            if (mobInput) {
                mobInput.value = '';
                const mobClear = document.getElementById('admMobileGlobalSearchClear');
                if (mobClear) mobClear.style.display = 'none';
            }
        }
    };

    // ════ NEXT-LEVEL LIVE SEARCH ENGINE WITH AUTOCOMPLETE DROPDOWN ════
    function handleGlobalSearch(query, isMobile) {
        const targetContainer = isMobile
            ? document.getElementById('admMobileGlobalSearchResults')
            : document.getElementById('admGlobalSearchResults');

        if (!targetContainer) return;

        if (!query || query.trim().length === 0) {
            targetContainer.style.display = 'none';
            targetContainer.innerHTML = '';
            return;
        }

        const q = query.trim().toLowerCase();

        // Match Products
        const matchingProds = (products || [])
            .filter(
                (p) =>
                    (p.name && p.name.toLowerCase().includes(q)) ||
                    (p.sku && p.sku.toLowerCase().includes(q)) ||
                    (p.category && p.category.toLowerCase().includes(q)) ||
                    (p.fabric && p.fabric.toLowerCase().includes(q))
            )
            .slice(0, 4);

        // Match Orders
        const matchingOrders = (orders || [])
            .filter(
                (o) =>
                    (o.id && o.id.toLowerCase().includes(q)) ||
                    (o.customer && o.customer.toLowerCase().includes(q)) ||
                    (o.city && o.city.toLowerCase().includes(q)) ||
                    (o.status && o.status.toLowerCase().includes(q))
            )
            .slice(0, 3);

        // Match Partners / Wholesalers
        const matchingPartners = (partners || [])
            .filter(
                (pt) =>
                    (pt.name && pt.name.toLowerCase().includes(q)) ||
                    (pt.city && pt.city.toLowerCase().includes(q)) ||
                    (pt.phone && pt.phone.toLowerCase().includes(q))
            )
            .slice(0, 3);

        const totalMatches = matchingProds.length + matchingOrders.length + matchingPartners.length;

        if (totalMatches === 0) {
            targetContainer.innerHTML = `
                <div class="adm-live-search-empty">
                    <div style="margin-bottom:6px; color:#8A681F;"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></div>
                    <div style="font-weight:700; color:#181512; margin-bottom:3px;">No direct matches found for "${query}"</div>
                    <div style="font-size:11px; color:#64748B;">Try searching by Product Name (e.g. <i>Saree</i>), SKU (e.g. <i>KLN-SR-111</i>), or Order # (e.g. <i>DTB-001620</i>).</div>
                </div>
            `;
            targetContainer.style.display = 'block';
            return;
        }

        let html = `
            <div class="adm-live-search-header">
                <span style="display:inline-flex; align-items:center; gap:6px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg> Instant Live Results for "<b>${query}</b>"</span>
                <span class="adm-live-search-count-badge">${totalMatches} Result${totalMatches === 1 ? '' : 's'}</span>
            </div>
        `;

        // PRODUCTS SECTION
        if (matchingProds.length > 0) {
            html += `
                <div class="adm-live-search-group">
                    <div class="adm-live-search-group-title">
                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                        <span>Products &amp; SKUs (${matchingProds.length})</span>
                    </div>
            `;
            matchingProds.forEach((p) => {
                html += `
                    <div class="adm-live-search-item" onclick="window.selectSearchProduct('${p.id}', '${p.sku}')">
                        <img src="${p.image}" onerror="this.src='/assets/images/product1.png';" alt="${p.name}" class="adm-live-search-thumb">
                        <div class="adm-live-search-info">
                            <div class="adm-live-search-title">${p.name}</div>
                            <div class="adm-live-search-sub">
                                <span style="font-weight:700; color:#8A681F;">${p.sku}</span>
                                <span>•</span>
                                <span>${p.category}</span>
                                <span>•</span>
                                <span style="color:#15803D; font-weight:700;">₹${(p.wholesale_price || 0).toLocaleString()} (Wholesale)</span>
                            </div>
                        </div>
                        <span class="adm-live-search-badge" style="background:#DCFCE7; color:#15803D; border:1px solid #BBF7D0;">${p.stock} in Stock</span>
                    </div>
                `;
            });
            html += `</div>`;
        }

        // ORDERS SECTION
        if (matchingOrders.length > 0) {
            html += `
                <div class="adm-live-search-group">
                    <div class="adm-live-search-group-title">
                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#8A681F" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                        <span>Wholesale Orders (${matchingOrders.length})</span>
                    </div>
            `;
            matchingOrders.forEach((o) => {
                const statusColor =
                    o.status === 'Delivered' ? '#15803D' : o.status === 'Processing' ? '#B45309' : '#1D4ED8';
                const statusBg =
                    o.status === 'Delivered' ? '#DCFCE7' : o.status === 'Processing' ? '#FEF3C7' : '#EFF6FF';
                html += `
                    <div class="adm-live-search-item" onclick="window.selectSearchOrder('${o.id}')">
                        <div class="adm-live-search-avatar" style="border-radius:6px; display:inline-flex; align-items:center; justify-content:center;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                        </div>
                        <div class="adm-live-search-info">
                            <div class="adm-live-search-title">Order #${o.id} — ${o.customer}</div>
                            <div class="adm-live-search-sub">
                                <span>${o.city || 'Surat Central Depot'}</span>
                                <span>•</span>
                                <span style="font-weight:700; color:#181512;">₹${(o.amount || 0).toLocaleString()}</span>
                            </div>
                        </div>
                        <span class="adm-live-search-badge" style="background:${statusBg}; color:${statusColor}; border:1px solid ${statusColor}33;">${o.status}</span>
                    </div>
                `;
            });
            html += `</div>`;
        }

        // PARTNERS SECTION
        if (matchingPartners.length > 0) {
            html += `
                <div class="adm-live-search-group">
                    <div class="adm-live-search-group-title">
                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                        <span>Wholesalers &amp; Partners (${matchingPartners.length})</span>
                    </div>
            `;
            matchingPartners.forEach((pt) => {
                const initials = pt.name
                    ? pt.name
                          .split(' ')
                          .map((w) => w[0])
                          .join('')
                          .substring(0, 2)
                          .toUpperCase()
                    : 'PT';
                html += `
                    <div class="adm-live-search-item" onclick="window.selectSearchPartner('${pt.name}')">
                        <div class="adm-live-search-avatar">${initials}</div>
                        <div class="adm-live-search-info">
                            <div class="adm-live-search-title">${pt.name}</div>
                            <div class="adm-live-search-sub">
                                <span>${pt.city}</span>
                                <span>•</span>
                                <span>${pt.phone}</span>
                            </div>
                        </div>
                        <span class="adm-live-search-badge" style="background:#FAF5E8; color:#8A681F; border:1px solid #D4AF37;">${pt.tier || 'Verified Wholesaler'}</span>
                    </div>
                `;
            });
            html += `</div>`;
        }

        // Footer
        html += `
            <div class="adm-live-search-footer">
                <span>Click any record to navigate</span>
                <span style="color:#8A681F; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:4px;" onclick="window.executeGlobalSearch('${query}')">View Full Results <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></span>
            </div>
        `;

        targetContainer.innerHTML = html;
        targetContainer.style.display = 'block';
    }

    window.selectSearchProduct = function (prodId, sku) {
        hideAllLiveSearchResults();
        if (typeof window.switchAdmTab === 'function') {
            window.switchAdmTab('products');
            const searchBox = document.getElementById('admProdSearch');
            if (searchBox) {
                searchBox.value = sku || '';
                if (typeof filterProducts === 'function') filterProducts();
            }
        }
        if (window.showToast) window.showToast(`Navigated to Product SKU: ${sku}`);
    };

    window.selectSearchOrder = function (orderId) {
        hideAllLiveSearchResults();
        window.location.href = `/admin/orders/view.php?id=${encodeURIComponent(orderId)}`;
    };

    window.selectSearchPartner = function (partnerName) {
        hideAllLiveSearchResults();
        if (typeof window.switchAdmTab === 'function') {
            window.switchAdmTab('partners');
            const searchBox = document.getElementById('admPartnerSearch');
            if (searchBox) {
                searchBox.value = partnerName || '';
                if (typeof filterPartners === 'function') filterPartners();
            }
        }
        if (window.showToast) window.showToast(`Navigated to Partner: ${partnerName}`);
    };

    window.executeGlobalSearch = function (query) {
        hideAllLiveSearchResults();
        if (!query || !query.trim()) return;
        const q = query.trim().toLowerCase();

        // Check matching order first
        const foundOrder = (orders || []).find(
            (o) => o.id.toLowerCase().includes(q) || o.customer.toLowerCase().includes(q)
        );
        if (foundOrder) {
            window.location.href = `/admin/orders/view.php?id=${encodeURIComponent(foundOrder.id)}`;
            return;
        }

        // Check products
        const foundProd = (products || []).find(
            (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
        );
        if (foundProd) {
            if (typeof window.switchAdmTab === 'function') {
                window.switchAdmTab('products');
                const searchBox = document.getElementById('admProdSearch');
                if (searchBox) {
                    searchBox.value = query;
                    if (typeof filterProducts === 'function') filterProducts();
                }
            }
            return;
        }

        // Fallback to Orders table search
        if (typeof window.switchAdmTab === 'function') {
            window.switchAdmTab('orders');
            const searchBox = document.getElementById('admOrderSearch');
            if (searchBox) {
                searchBox.value = query;
                if (typeof filterOrders === 'function') filterOrders();
            }
        }
    };

    function hideAllLiveSearchResults() {
        const d = document.getElementById('admGlobalSearchResults');
        if (d) d.style.display = 'none';
        const md = document.getElementById('admMobileGlobalSearchResults');
        if (md) md.style.display = 'none';
    }

    // Auto-dismiss live search on click outside
    document.addEventListener('click', function (e) {
        if (!e.target.closest('#admHeaderSearchContainer') && !e.target.closest('#admMobileFullSearchBar')) {
            hideAllLiveSearchResults();
        }
    });

    // Auto-dismiss on ESC key
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            hideAllLiveSearchResults();
            if (typeof window.closeAdmMobileSearch === 'function') window.closeAdmMobileSearch();
        }
    });

    // ════ SEARCH INPUTS & 1-TAP CLEAR BUTTON ENGINE (STRICT RULE) ════
    function initSearchInputs() {
        const searchConfigs = [
            {
                inputId: 'admGlobalSearch',
                clearId: 'admGlobalSearchClear',
                handler: (q) => handleGlobalSearch(q, false),
            },
            {
                inputId: 'admMobileGlobalSearch',
                clearId: 'admMobileGlobalSearchClear',
                handler: (q) => handleGlobalSearch(q, true),
            },
            { inputId: 'admProdSearch', clearId: 'admProdSearchClear', handler: filterProducts },
            { inputId: 'admOrderSearch', clearId: 'admOrderSearchClear', handler: filterOrders },
            { inputId: 'admPartnerSearch', clearId: 'admPartnerSearchClear', handler: filterPartners },
            { inputId: 'admCustomerSearch', clearId: 'admCustomerSearchClear', handler: filterCustomers },
        ];

        searchConfigs.forEach((cfg) => {
            const input = document.getElementById(cfg.inputId);
            const clearBtn = document.getElementById(cfg.clearId);

            if (input) {
                input.addEventListener('input', function () {
                    if (clearBtn) {
                        clearBtn.style.display = this.value.trim() ? 'flex' : 'none';
                    }
                    if (typeof cfg.handler === 'function') cfg.handler(this.value.trim());
                });

                // Focus trigger to reopen if query present
                input.addEventListener('focus', function () {
                    if (this.value.trim().length > 0 && typeof cfg.handler === 'function') {
                        cfg.handler(this.value.trim());
                    }
                });

                // Enter key to execute search directly
                input.addEventListener('keydown', function (e) {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        if (typeof window.executeGlobalSearch === 'function') {
                            window.executeGlobalSearch(this.value.trim());
                        }
                    }
                });

                if (clearBtn) {
                    clearBtn.addEventListener('click', function () {
                        input.value = '';
                        clearBtn.style.display = 'none';
                        input.focus();
                        if (typeof cfg.handler === 'function') cfg.handler('');
                    });
                }
            }
        });
    }

    // ════ HIGH-DEFINITION DYNAMIC RESPONSIVE CANVAS CHARTS ════

    function renderAppCircularGauge() {
        const canvas = document.getElementById('admAppCircularGauge');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;
        const size = 110;
        canvas.width = size * dpr;
        canvas.height = size * dpr;
        canvas.style.width = size + 'px';
        canvas.style.height = size + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const cx = size / 2,
            cy = size / 2,
            r = size / 2 - 10;
        ctx.clearRect(0, 0, size, size);

        // Background track arc
        ctx.beginPath();
        ctx.arc(cx, cy, r, -Math.PI * 0.8, Math.PI * 0.8, false);
        ctx.strokeStyle = '#FAF5E8';
        ctx.lineWidth = 7.5;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Was a fixed `const progress = 0.845`, so the ring claimed 84.5% while
        // the figure printed inside it came from the real stock count.
        const dash = dtDash();
        const gauge = dash ? dash.gauge : null;
        const target = gauge && Number(gauge.target) > 0 ? Number(gauge.target) : 0;
        const progress = target > 0 ? Math.max(0, Math.min(1, Number(gauge.value) / target)) : 0;
        if (progress <= 0) return;
        const totalAngle = Math.PI * 1.6;
        const endAngle = -Math.PI * 0.8 + totalAngle * progress;

        const grad = ctx.createLinearGradient(0, 0, size, size);
        grad.addColorStop(0, '#8A681F');
        grad.addColorStop(0.5, '#D4AF37');
        grad.addColorStop(1, '#16A34A');

        ctx.beginPath();
        ctx.arc(cx, cy, r, -Math.PI * 0.8, endAngle, false);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 7.5;
        ctx.lineCap = 'round';
        ctx.stroke();
    }

    function initCharts() {
        renderAppCircularGauge();
        renderRevenueChart();
        renderCategoryDoughnut();
    }

    window.dtRenderOverviewCharts = function () {
        initCharts();
        renderRefSalesChart();
    };

    window.dtSyncAdminDatasets = function (dash) {
        if (!dash || typeof dash !== 'object') return;
        if (Array.isArray(dash.products)) products = dash.products;
        if (Array.isArray(dash.orders)) orders = dash.orders;
        if (Array.isArray(dash.partners)) partners = dash.partners;
        if (Array.isArray(dash.wa_leads)) waLeads = dash.wa_leads;
        filterProducts();
        filterOrders();
        filterPartners();
        renderWhatsAppLeads();
        const activeBtn = document.querySelector('.adm-ref-time-pill.active');
        const activeRange = (activeBtn && activeBtn.textContent.trim()) || admRefRange || '1M';
        if (typeof window.switchAdmRefTimeRange === 'function' && dash.sales && dash.sales[activeRange]) {
            window.switchAdmRefTimeRange(activeRange, activeBtn);
        }
        initCharts();
    };

    // Auto resize listener with debouncing
    let chartResizeTimer;
    window.addEventListener('resize', function () {
        clearTimeout(chartResizeTimer);
        chartResizeTimer = setTimeout(initCharts, 120);
    });

    function renderRevenueChart() {
        const canvas = document.getElementById('admRevenueChart');
        if (!canvas) return;
        const c = dtPrepCanvas(canvas, 150);
        if (!c) return;
        const ctx = c.ctx,
            w = c.width,
            h = c.height;

        // Was labels ['01'..'07'] with b2bBars [65,80,50,95,70,110,85],
        // b2cBars [40,55,35,60,45,75,55] and maxVal 120 - a fixed picture that
        // contradicted the B2B/B2C totals printed directly beneath it.
        const dash = dtDash();
        const rev = dash ? dash.revenue : null;
        if (!rev) {
            dtEmptyCanvas(ctx, w, h, 'Revenue data unavailable');
            return;
        }

        const labels = rev.labels || [];
        const b2bBars = rev.b2b || [];
        const b2cBars = rev.b2c || [];
        let peak = 0;
        b2bBars.forEach(function (v) {
            if (Number(v) > peak) peak = Number(v);
        });
        b2cBars.forEach(function (v) {
            if (Number(v) > peak) peak = Number(v);
        });
        if (!labels.length || peak <= 0) {
            dtEmptyCanvas(ctx, w, h, 'No sales in the last 7 days');
            return;
        }
        const maxVal = dtNiceMax(peak);

        const padL = 20,
            padR = 20,
            padT = 15,
            padB = 25;
        const chartW = w - padL - padR;
        const chartH = h - padT - padB;

        // Draw light horizontal dashed grid lines
        ctx.strokeStyle = '#F0ECE1';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);

        for (let i = 1; i <= 3; i++) {
            const y = padT + (chartH / 3) * i;
            ctx.beginPath();
            ctx.moveTo(padL, y);
            ctx.lineTo(w - padR, y);
            ctx.stroke();
        }
        ctx.setLineDash([]); // reset

        // Draw rounded dual bars for each day
        const slotW = chartW / labels.length;
        const barW = Math.min(10, slotW * 0.22);
        const gap = 3;

        labels.forEach((lbl, i) => {
            const centerX = padL + i * slotW + slotW / 2;
            const x1 = centerX - barW - gap / 2;
            const x2 = centerX + gap / 2;

            // B2B Gold Bar
            const barH1 = (b2bBars[i] / maxVal) * chartH;
            const y1 = h - padB - barH1;

            ctx.fillStyle = '#8A681F';
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(x1, y1, barW, barH1, [4, 4, 0, 0]) : ctx.rect(x1, y1, barW, barH1);
            ctx.fill();

            // B2C Green Bar
            const barH2 = (b2cBars[i] / maxVal) * chartH;
            const y2 = h - padB - barH2;

            ctx.fillStyle = '#15803D';
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(x2, y2, barW, barH2, [4, 4, 0, 0]) : ctx.rect(x2, y2, barW, barH2);
            ctx.fill();

            // X-axis day label
            ctx.fillStyle = '#8C8478';
            ctx.font = '10px Plus Jakarta Sans, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(lbl, centerX, h - padB + 16);
        });
    }

    function renderCategoryDoughnut() {
        const canvas = document.getElementById('admCategoryChart');
        if (!canvas) return;
        const parent = canvas.parentElement;
        const containerWidth = parent ? parent.clientWidth || parent.getBoundingClientRect().width || 280 : 280;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const dpr = window.devicePixelRatio || 1;

        const w = Math.min(340, containerWidth);
        const h = 180;
        canvas.width = Math.max(1, Math.round(w * dpr));
        canvas.height = Math.max(1, Math.round(h * dpr));
        canvas.style.width = w + 'px';
        canvas.style.height = h + 'px';
        // setTransform, not scale(): scale() compounds on every resize re-render.
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const dash = dtDash();
        const cats = dash && dash.categories && dash.categories.items ? dash.categories.items : [];
        if (!cats.length) {
            dtEmptyCanvas(ctx, w, h, 'No categories to chart yet');
            return;
        }

        const cx = w / 2;
        const cy = h / 2;

        // Helper to draw a luxury 3D glass bubble with specular highlights
        function drawLuxuryGlassBubble(
            x,
            y,
            r,
            fillGrad,
            strokeColor,
            shadowColor,
            pctText,
            labelText,
            pctColor,
            lblColor
        ) {
            ctx.save();
            ctx.shadowColor = shadowColor || 'rgba(138, 104, 31, 0.18)';
            ctx.shadowBlur = 12;
            ctx.shadowOffsetY = 4;

            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fillStyle = fillGrad;
            ctx.fill();

            ctx.lineWidth = 2;
            ctx.strokeStyle = strokeColor;
            ctx.stroke();
            ctx.restore();

            // Specular glass gloss highlight (top-left arc)
            ctx.save();
            ctx.beginPath();
            ctx.arc(x, y, r - 3, -Math.PI * 0.85, -Math.PI * 0.25);
            ctx.lineWidth = Math.max(1.5, r * 0.05);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
            ctx.stroke();
            ctx.restore();

            // Main Percentage Typography
            ctx.fillStyle = pctColor;
            ctx.font =
                '800 ' +
                (r > 45 ? '19px' : r > 30 ? '15px' : r > 22 ? '13px' : '11px') +
                ' Plus Jakarta Sans, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(pctText, x, y - (r > 28 ? 6 : 0));

            // Sub-label below percentage
            if (r > 24 && labelText) {
                ctx.fillStyle = lblColor;
                ctx.font = '700 ' + (r > 45 ? '10px' : '8.5px') + ' Plus Jakarta Sans, sans-serif';
                ctx.fillText(labelText, x, y + (r > 45 ? 11 : 9));
            }
        }

        // The four bubbles were hardcoded at 48% Sarees, 32% Kurtis, 13%
        // Lehengas and 7% Dress Materials. They now come from real sold value,
        // or from real catalogue counts when nothing has sold yet.
        const bubbleSlots = [
            {
                x: cx - 44,
                y: cy - 4,
                r: 52,
                tint: ['#FAF5E8', '#EBD8A5'],
                stroke: '#8A681F',
                shadow: 'rgba(138, 104, 31, 0.25)',
                pct: '#5A4210',
                lbl: '#8A681F',
            },
            {
                x: cx + 42,
                y: cy - 24,
                r: 38,
                tint: ['#DCFCE7', '#A7F3D0'],
                stroke: '#15803D',
                shadow: 'rgba(22, 163, 74, 0.25)',
                pct: '#15803D',
                lbl: '#16A34A',
            },
            {
                x: cx + 32,
                y: cy + 38,
                r: 27,
                tint: ['#FEF3C7', '#FDE68A'],
                stroke: '#D97706',
                shadow: 'rgba(217, 119, 6, 0.25)',
                pct: '#B45309',
                lbl: '#D97706',
            },
            {
                x: cx + 74,
                y: cy + 24,
                r: 19,
                tint: ['#F3E8FF', '#DDD6FE'],
                stroke: '#7E22CE',
                shadow: 'rgba(126, 34, 206, 0.25)',
                pct: '#6B21A8',
                lbl: '#7E22CE',
            },
        ];
        const topPct = Math.max(1, Number(cats[0].pct) || 1);

        cats.slice(0, 4).forEach(function (cat, i) {
            const s = bubbleSlots[i];
            // Rank picks the slot; the real share scales the radius within it.
            const share = Math.max(0, Number(cat.pct) || 0) / topPct;
            const r = Math.max(14, s.r * (0.6 + 0.4 * share));
            const grad = ctx.createRadialGradient(s.x - r * 0.25, s.y - r * 0.3, 2, s.x, s.y, r);
            grad.addColorStop(0, '#FFFFFF');
            grad.addColorStop(0.35, s.tint[0]);
            grad.addColorStop(1, s.tint[1]);
            const rawName = String(cat.name || '');
            const label = rawName.length > 12 ? rawName.slice(0, 11) + '…' : rawName;
            drawLuxuryGlassBubble(
                s.x,
                s.y,
                r,
                grad,
                s.stroke,
                s.shadow,
                (Number(cat.pct) || 0).toFixed(1) + '%',
                label,
                s.pct,
                s.lbl
            );
        });
    }

    // ════ PRODUCT CATALOG RENDERING & CRUD ════
    function renderProductsTable(filteredList) {
        const list = filteredList || products;
        const tbody = document.getElementById('admProductsTableBody');
        if (!tbody) return;

        if (list.length === 0) {
            tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; padding:30px; color:#8C8478;">No products found matching the criteria.</td></tr>`;
            return;
        }

        tbody.innerHTML = list
            .map((p) => {
                const badgeClass =
                    p.status === 'In Stock' ? 'success' : p.status === 'Low Stock' ? 'warning' : 'danger';
                const brand =
                    p.brand ||
                    (p.category === 'Silk Sarees' || p.category === 'Sarees'
                        ? 'DT Signature'
                        : p.category === 'Lehengas'
                          ? 'DT Couture'
                          : 'Arniya Heritage');
                const variants = p.variants || (p.color ? `Color: ${p.color}` : '3 Colors');
                const resellerPrice = p.reseller_price || Math.round(p.retail_price * 0.77);
                const rating = p.rating ? String(p.rating).replace(/[★\s]/g, '') : '5.0';

                return `
                <tr>
                    <td style="text-align:center;">
                        <input type="checkbox" class="dt-prod-row-check" onchange="if(typeof window.handleRowSelect==='function') window.handleRowSelect();" style="cursor:pointer;">
                    </td>
                    <td>
                        <div class="adm-table-prod-cell">
                            <img src="${p.image}" onerror="this.src='/assets/images/product1.png';" alt="${p.name}" class="adm-prod-thumb">
                            <div class="adm-prod-meta">
                                <a href="/admin/products/view.php?id=${p.id}" class="adm-prod-title" style="color:#181512; text-decoration:none; font-weight:700;">${p.name}</a>
                                <span class="adm-prod-sub">SKU: ${p.sku} | HSN: ${p.hsn} | Fabric: ${p.fabric}</span>
                            </div>
                        </div>
                    </td>
                    <td><strong>${p.category}</strong></td>
                    <td><span style="font-size:0.75rem; color:#8A681F; font-weight:700;">${brand}</span></td>
                    <td><span style="background:#FAF5E8; padding:2px 6px; border-radius:4px; font-size:0.72rem; font-weight:700; color:#5A4210;">${variants}</span></td>
                    <td>
                        <div style="display:flex; flex-direction:column; gap:2px;">
                            <span style="font-weight:700; color:#181512;">₹${p.retail_price.toLocaleString('en-IN')} (Retail)</span>
                            <span style="font-size:0.72rem; color:#7E22CE; font-weight:700;">₹${resellerPrice.toLocaleString('en-IN')} (Reseller)</span>
                            <span style="font-size:0.72rem; color:#8A681F; font-weight:700;">₹${p.wholesale_price.toLocaleString('en-IN')} (Wholesale)</span>
                        </div>
                    </td>
                    <td><span style="font-weight:700; background:#FAF5E8; color:#8A681F; padding:2px 8px; border-radius:6px; border:1px solid rgba(212,175,55,0.3);">${p.moq} pcs</span></td>
                    <td><strong>${p.stock} units</strong></td>
                    <td><span style="color:#D4AF37; font-weight:800; display:inline-flex; align-items:center; gap:3px;"><svg width="12" height="12" viewBox="0 0 24 24" fill="#D4AF37" stroke="#D4AF37" stroke-width="1"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg> ${Number(p.rating || rating || 5).toFixed(1)}</span></td>
                    <td><span class="adm-badge ${badgeClass}">${p.status}</span></td>
                    <td>
                        <div class="adm-action-btn-group">
                            <a href="/admin/products/view.php?id=${p.id}" class="adm-action-btn" title="View Details"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg></a>
                            <a href="/admin/products/edit.php?id=${p.id}" class="adm-action-btn" title="Edit"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg></a>
                            <button type="button" class="adm-action-btn" title="Duplicate" onclick="window.duplicateProduct(${p.id})"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg></button>
                            <button type="button" class="adm-action-btn wa" title="Share via WhatsApp" onclick="window.shareProductWhatsApp(${p.id})"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg></button>
                            <button type="button" class="adm-action-btn danger" title="Delete Product" onclick="window.deleteProduct(${p.id})"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>
                        </div>
                    </td>
                </tr>
            `;
            })
            .join('');
    }

    function filterProducts(query) {
        const catFilter = document.getElementById('admProdCatFilter')
            ? document.getElementById('admProdCatFilter').value
            : 'all';
        const brandFilter = document.getElementById('admProdBrandFilter')
            ? document.getElementById('admProdBrandFilter').value
            : 'all';
        const stockFilter = document.getElementById('admProdStockFilter')
            ? document.getElementById('admProdStockFilter').value
            : 'all';
        const q = (
            query || (document.getElementById('admProdSearch') ? document.getElementById('admProdSearch').value : '')
        ).toLowerCase();

        const filtered = products.filter((p) => {
            const brand =
                p.brand ||
                (p.category === 'Silk Sarees' || p.category === 'Sarees'
                    ? 'DT Signature'
                    : p.category === 'Lehengas'
                      ? 'DT Couture'
                      : 'Arniya Heritage');
            const matchesQuery =
                !q ||
                p.name.toLowerCase().includes(q) ||
                p.sku.toLowerCase().includes(q) ||
                p.category.toLowerCase().includes(q) ||
                (p.fabric && p.fabric.toLowerCase().includes(q));
            const matchesCat = catFilter === 'all' || p.category.toLowerCase().includes(catFilter.toLowerCase());
            const matchesBrand = brandFilter === 'all' || brand.toLowerCase().includes(brandFilter.toLowerCase());
            const matchesStock =
                stockFilter === 'all' ||
                p.status.toLowerCase().replace(' ', '') === stockFilter.toLowerCase().replace(' ', '');
            return matchesQuery && matchesCat && matchesBrand && matchesStock;
        });

        renderProductsTable(filtered);
    }

    window.filterProducts = filterProducts;

    // ════ ORDERS MANAGEMENT & WHATSAPP DISPATCH ════
    function renderOrdersTable(filteredList) {
        const list = filteredList || orders;
        const tbody = document.getElementById('admOrdersTableBody');
        if (!tbody) return;

        if (list.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:30px; color:#8C8478;">No orders found matching criteria.</td></tr>`;
            return;
        }

        const statusBadgeMap = {
            delivered: ['success', 'Delivered'],
            dispatched: ['info', 'Dispatched'],
            'in transit': ['info', 'In Transit'],
            packed: ['info', 'Packed'],
            processing: ['info', 'Processing'],
            confirmed: ['gold', 'Confirmed'],
            cancelled: ['danger', 'Cancelled'],
            unfulfilled: ['warning', 'Unfulfilled'],
            pending: ['warning', 'Pending'],
        };

        tbody.innerHTML = list
            .map((o) => {
                const rawSt = String(o.status || 'unfulfilled')
                    .toLowerCase()
                    .trim();
                const [statusClass, statusLabel] = statusBadgeMap[rawSt] || ['warning', String(o.status || 'Pending')];
                const phoneText = dtFormatPhoneDisplay(o.phone);
                const ordViewUrl = `/admin/orders/view.php?id=${encodeURIComponent(o.db_id || o.id)}`;
                return `
                <tr>
                    <td>
                        <div style="display:flex; flex-direction:column; gap:2px;">
                            <a href="${ordViewUrl}" style="color:#181512; font-size:0.86rem; font-weight:800; text-decoration:none;">#${dtEsc(o.id)}</a>
                            <span style="font-size:0.7rem; color:#8C8478;">${dtEsc(o.date)}</span>
                        </div>
                    </td>
                    <td>
                        <div style="display:flex; flex-direction:column; gap:2px;">
                            <strong>${dtEsc(o.customer)}</strong>
                            <span style="font-size:0.72rem; color:#8A681F;">${dtEsc(phoneText)}${o.city ? ' • ' + dtEsc(o.city) : ''}</span>
                        </div>
                    </td>
                    <td><span style="font-weight:700; font-size:0.75rem; background:#F8F6F0; padding:3px 8px; border-radius:6px; border:1px solid #E5E1D7;">${dtEsc(String(o.channel || 'retail').toUpperCase())}</span></td>
                    <td><span style="font-size:0.8rem; color:#3B352E;">${dtEsc(o.items)}</span></td>
                    <td><strong>₹${Number(o.total || 0).toLocaleString('en-IN')}</strong> <br><span style="font-size:0.68rem; color:#15803D;">${dtEsc(o.payment)}</span></td>
                    <td><span class="adm-badge ${statusClass}">${dtEsc(statusLabel)}</span></td>
                    <td>
                        <div class="adm-action-btn-group">
                            <a class="adm-action-btn" title="Open Order Details" href="${ordViewUrl}">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                            </a>
                            <button class="adm-action-btn wa" title="Send WhatsApp Status Alert" onclick="window.sendOrderWhatsApp('${dtEsc(o.id)}')">
                                <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                            </button>
                            <button class="adm-action-btn" title="View & Print GST Invoice" onclick="window.openInvoiceModal('${dtEsc(o.id)}')">
                                <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
            })
            .join('');
    }

    function filterOrders(query) {
        const channel = document.getElementById('admOrderChannelFilter')
            ? document.getElementById('admOrderChannelFilter').value
            : 'all';
        const status = document.getElementById('admOrderStatusFilter')
            ? document.getElementById('admOrderStatusFilter').value
            : 'all';
        const q = (
            query || (document.getElementById('admOrderSearch') ? document.getElementById('admOrderSearch').value : '')
        ).toLowerCase();

        const filtered = orders.filter((o) => {
            const ordId = String(o.id || '').toLowerCase();
            const cust = String(o.customer || '').toLowerCase();
            const ph = String(o.phone || '').toLowerCase();
            const ordChan = String(o.channel || '').toLowerCase();
            const ordSt = String(o.status || '')
                .toLowerCase()
                .replace(/\s+/g, '');
            const normChan = channel.toLowerCase();
            const normSt = status.toLowerCase().replace(/\s+/g, '');

            const matchesQuery = !q || ordId.includes(q) || cust.includes(q) || ph.includes(q);
            const matchesChannel =
                normChan === 'all' ||
                ordChan.includes(normChan) ||
                (normChan === 'b2c shop' && (ordChan === 'retail' || ordChan === 'b2c'));
            const matchesStatus =
                normSt === 'all' ||
                ordSt === normSt ||
                (normSt === 'intransit' && (ordSt === 'dispatched' || ordSt === 'intransit')) ||
                (normSt === 'confirmed' && (ordSt === 'processing' || ordSt === 'confirmed')) ||
                (normSt === 'packed' && (ordSt === 'processing' || ordSt === 'packed'));
            return matchesQuery && matchesChannel && matchesStatus;
        });

        renderOrdersTable(filtered);
    }

    window.filterOrders = filterOrders;

    // ════ PARTNERS & WHOLESALER KYC RENDERING ════
    function renderPartnersTable(filteredList) {
        const list = filteredList || partners;
        const tbody = document.getElementById('admPartnersTableBody');
        if (!tbody) return;

        tbody.innerHTML = list
            .map((p) => {
                const kycClass = p.kyc === 'Verified' ? 'success' : 'warning';
                return `
                <tr>
                    <td><strong>${p.id}</strong></td>
                    <td>
                        <div style="display:flex; flex-direction:column; gap:2px;">
                            <strong style="color:#181512;">${dtEsc(p.name)}</strong>
                            <span style="font-size:0.72rem; color:#8A681F;">${dtEsc(dtFormatPhoneDisplay(p.phone))}</span>
                        </div>
                    </td>
                    <td><span style="font-weight:700; color:#181512;">${p.type}</span></td>
                    <td><span style="background:#FAF5E8; color:#8A681F; padding:2px 8px; border-radius:6px; font-weight:700; border:1px solid rgba(212,175,55,0.3);">${p.tier}</span></td>
                    <td><code style="font-size:0.75rem; background:#F2EFE8; padding:2px 6px; border-radius:4px;">${p.gst}</code></td>
                    <td><strong>${p.total_spend}</strong> (${p.orders_count} orders)</td>
                    <td><span class="adm-badge ${kycClass}">${p.kyc}</span></td>
                    <td>
                        <div class="adm-action-btn-group">
                            <button class="adm-action-btn wa" title="Chat on WhatsApp" onclick="window.openDirectWhatsApp('${p.phone}', 'Hello ${p.name}, regarding your DT Brand partner account...')">
                                <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2" fill="none"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                            </button>
                            ${p.kyc === 'Pending KYC' ? `<button class="adm-action-btn" title="Approve KYC" style="color:#15803D;" onclick="window.approveKYC('${p.id}')"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg></button>` : ''}
                        </div>
                    </td>
                </tr>
            `;
            })
            .join('');
    }

    function filterPartners(query) {
        const q = (
            query ||
            (document.getElementById('admPartnerSearch') ? document.getElementById('admPartnerSearch').value : '')
        ).toLowerCase();
        const filtered = partners.filter(
            (p) =>
                !q ||
                p.name.toLowerCase().includes(q) ||
                p.phone.includes(q) ||
                p.id.toLowerCase().includes(q) ||
                p.type.toLowerCase().includes(q)
        );
        renderPartnersTable(filtered);
    }
    window.filterPartners = filterPartners;

    function filterCustomers(query) {
        // Customer directory filter
        const q = (query || '').toLowerCase();
        const rows = document.querySelectorAll('#admCustomersTableBody tr');
        rows.forEach((r) => {
            const text = r.textContent.toLowerCase();
            r.style.display = !q || text.includes(q) ? '' : 'none';
        });
    }
    window.filterCustomers = filterCustomers;

    // ════ WHATSAPP CRM LEADS & BROADCASTER ════
    function renderWhatsAppLeads() {
        const container = document.getElementById('admWaLeadsList');
        if (!container) return;

        if (!waLeads || !waLeads.length) {
            container.innerHTML =
                '<div style="text-align:center; padding:26px 14px; color:#64748B; font-size:0.84rem;">No registered customer WhatsApp inquiries yet. Trade registrations and buyer inquiries will appear here live.</div>';
            return;
        }

        container.innerHTML = waLeads
            .map((lead) => {
                const initial = (lead.name || 'L').charAt(0).toUpperCase();
                return `
                <div class="adm-wa-lead-item" onclick="window.openDirectWhatsApp('${lead.phone}', 'Hello ${lead.name}, regarding your inquiry with DT Brand...')">
                    <div class="adm-wa-lead-left">
                        <div class="adm-wa-avatar">${initial}</div>
                        <div class="adm-wa-lead-meta">
                            <span class="adm-wa-lead-name">${dtEsc(lead.name)} <small style="color:#8A681F;">${dtEsc(dtFormatPhoneDisplay(lead.phone))}</small></span>
                            <span class="adm-wa-lead-inquiry">${dtEsc(lead.inquiry)}</span>
                        </div>
                    </div>
                    <div style="display:flex; flex-direction:column; align-items:flex-end; gap:4px;">
                        <span class="adm-badge gold" style="font-size:0.64rem;">${lead.tag}</span>
                        <span style="font-size:0.68rem; color:#8C8478;">${lead.time}</span>
                    </div>
                </div>
            `;
            })
            .join('');
    }

    window.moderateTabReview = function (id, status, btn) {
        const rid = Number(id) || 0;
        if (rid <= 0) return;
        if (btn) btn.disabled = true;
        const csrf =
            window.DT_ADMIN_CSRF_TOKEN ||
            window.DT_CSRF_TOKEN ||
            document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
            '';
        const reqHeaders = { 'Content-Type': 'application/json' };
        if (csrf) reqHeaders['X-CSRF-Token'] = csrf;
        fetch('/api/reviews.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: reqHeaders,
            body: JSON.stringify({ action: 'update_status', id: rid, status: status || 'approved' }),
        })
            .then(function (r) {
                return r.json().catch(function () {
                    return {};
                });
            })
            .then(function (res) {
                if (res && res.success) {
                    if (typeof window.showToast === 'function')
                        window.showToast('Review status updated to ' + (status || 'approved') + '.');
                    const row = btn ? btn.closest('tr') : null;
                    if (row) {
                        const badge = row.querySelector('.adm-badge');
                        if (badge) {
                            badge.className =
                                'adm-badge ' +
                                (status === 'approved' ? 'success' : status === 'rejected' ? 'danger' : 'warning');
                            badge.textContent = (status || 'approved').replace(/^[a-z]/, function (c) {
                                return c.toUpperCase();
                            });
                        }
                    }
                    if (typeof window.dtRefreshLiveDashboard === 'function')
                        window.dtRefreshLiveDashboard({ quiet: true });
                } else {
                    if (typeof window.showToast === 'function')
                        window.showToast(res && res.message ? res.message : 'Could not update review.');
                }
            })
            .catch(function () {
                if (typeof window.showToast === 'function') window.showToast('Network error updating review.');
            })
            .finally(function () {
                if (btn) btn.disabled = false;
            });
    };

    function initBroadcaster() {
        const templateSelect = document.getElementById('admBroadcastTemplate');
        const msgTextarea = document.getElementById('admBroadcastMessage');
        const previewBox = document.getElementById('admBroadcastPreview');
        const originShop = (window.location && window.location.origin ? window.location.origin : '') + '/shop/';

        const templates = {
            catalogue:
                "*DT BRAND'S LUXURY ETHNIC FRESH CATALOGUE*\n\nDear {Name},\nExplore our latest Pure Silk Sarees & Designer Lehengas crafted for premium festive collections.\n\n*View & Order Online:* " +
                originShop +
                '\n\n_Special Wholesale & VIP Member Pricing Available!_',
            festive:
                '*EXCLUSIVE FESTIVE BONANZA — 40% OFF*\n\nNamaste {Name},\nStock up your boutique with high-margin Silk Sarees & Sharara Suits before wedding season rush.\n\n*Wholesale MOQ:* Only 8 pcs\n*Dispatch:* 24 Hours Express',
            wholesale_drop:
                '*WHOLESALE BULK LOT PRICE DROP ALERT*\n\nDear Partner,\nPrices on Chanderi & Dola Silk lots reduced by up to ₹250/pc for 30+ pc lots.\n\nReply YES to receive full PDF Catalogue with HSN codes.',
        };

        if (templateSelect && msgTextarea && previewBox) {
            templateSelect.addEventListener('change', function () {
                const key = this.value;
                if (templates[key]) {
                    msgTextarea.value = templates[key];
                    updatePreview();
                }
            });

            msgTextarea.addEventListener('input', updatePreview);

            function updatePreview() {
                let text = msgTextarea.value || '';
                text = text.replace('{Name}', 'Customer Name');
                previewBox.innerHTML = text
                    .replace(/\n/g, '<br>')
                    .replace(/\*(.*?)\*/g, '<strong>$1</strong>')
                    .replace(/_(.*?)_/g, '<em>$1</em>');
            }
        }
    }

    // ════ MODALS & POPUPS ════
    window.openAddProductModal = function () {
        document.getElementById('admProductModalTitle').textContent = 'Add New Ethnic Product';
        document.getElementById('admProductId').value = '';
        document.getElementById('admProductName').value = '';
        document.getElementById('admProductSku').value = 'KLN-SR-' + Math.floor(100 + Math.random() * 900);
        document.getElementById('admProductHsn').value = '5007';
        document.getElementById('admProductCategory').value = 'Sarees';
        document.getElementById('admProductRetailPrice').value = '';
        document.getElementById('admProductWholesalePrice').value = '';
        document.getElementById('admProductMoq').value = '8';
        document.getElementById('admProductStock').value = '50';
        document.getElementById('admProductFabric').value = 'Pure Silk';
        document.getElementById('admProductStatus').value = 'In Stock';

        document.getElementById('admProductModal').classList.add('open');
    };

    window.openEditProductModal = function (id) {
        const prod = products.find((p) => Number(p.id) === Number(id));
        if (!prod) return;

        document.getElementById('admProductModalTitle').textContent = 'Edit Product — ' + prod.name;
        document.getElementById('admProductId').value = prod.id;
        document.getElementById('admProductName').value = prod.name || '';
        document.getElementById('admProductSku').value = prod.sku || '';
        document.getElementById('admProductHsn').value = prod.hsn || '5007';
        document.getElementById('admProductCategory').value = prod.category || 'Sarees';
        document.getElementById('admProductRetailPrice').value = prod.retail_price || 0;
        document.getElementById('admProductWholesalePrice').value = prod.wholesale_price || 0;
        document.getElementById('admProductMoq').value = prod.moq || 1;
        document.getElementById('admProductStock').value = prod.stock || 0;
        document.getElementById('admProductFabric').value = prod.fabric || '';
        document.getElementById('admProductStatus').value = prod.status || 'In Stock';

        document.getElementById('admProductModal').classList.add('open');
    };

    window.closeAdmModal = function (modalId) {
        const modal = document.getElementById(modalId);
        if (modal) modal.classList.remove('open');
    };

    window.saveProductForm = function (e) {
        e.preventDefault();
        const id = document.getElementById('admProductId').value;
        const name = document.getElementById('admProductName').value.trim();
        const sku = document.getElementById('admProductSku').value.trim();
        const hsn = document.getElementById('admProductHsn').value.trim();
        const category = document.getElementById('admProductCategory').value;
        const retail = parseInt(document.getElementById('admProductRetailPrice').value, 10) || 0;
        const wholesale = parseInt(document.getElementById('admProductWholesalePrice').value, 10) || 0;
        const moq = parseInt(document.getElementById('admProductMoq').value, 10) || 8;
        const stock = parseInt(document.getElementById('admProductStock').value, 10) || 0;
        const fabric = document.getElementById('admProductFabric').value.trim();
        const statusLabel = document.getElementById('admProductStatus').value;
        const dbStatus =
            statusLabel === 'Out of Stock' ? 'out_of_stock' : statusLabel === 'Low Stock' ? 'low_stock' : 'in_stock';

        const payload = {
            action: id ? 'update' : 'create',
            id: id ? Number(id) : undefined,
            title: name,
            name: name,
            sku: sku,
            hsn_code: hsn,
            category: category,
            retail_price: retail,
            wholesale_price: wholesale,
            reseller_price: wholesale > 0 ? wholesale + 200 : retail,
            moq: moq,
            stock_qty: stock,
            fabric: fabric,
            status: dbStatus,
        };

        fetch('/api/products.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        })
            .then(function (r) {
                return r
                    .json()
                    .catch(function () {
                        return {};
                    })
                    .then(function (d) {
                        return { ok: r.ok, d: d };
                    });
            })
            .then(function (res) {
                if (!res.ok || !res.d || !res.d.success) {
                    window.showToast(res.d && res.d.message ? res.d.message : 'Failed to save product in database.');
                    return;
                }
                const saved = res.d.product || {};
                const row = {
                    id: Number(saved.id || id || Date.now()),
                    sku: saved.sku || sku,
                    hsn: saved.hsn_code || hsn,
                    name: saved.title || saved.name || name,
                    category: saved.category_name || category,
                    retail_price: Number(saved.retail_price ?? retail),
                    wholesale_price: Number(saved.wholesale_price ?? wholesale),
                    reseller_price: Number(saved.reseller_price ?? wholesale + 200),
                    moq: Number(saved.moq ?? moq),
                    stock: Number(saved.stock_qty ?? stock),
                    image: saved.primary_image || '/assets/images/no-image.svg',
                    fabric: saved.fabric || fabric,
                    status: stock <= 0 ? 'Out of Stock' : statusLabel,
                };
                if (id) {
                    const idx = products.findIndex((prod) => Number(prod.id) === Number(id));
                    if (idx >= 0) products[idx] = Object.assign({}, products[idx], row);
                } else {
                    products.unshift(row);
                }
                window.showToast(res.d.message || 'Product saved to database: ' + name);
                window.closeAdmModal('admProductModal');
                renderProductsTable();
            })
            .catch(function () {
                window.showToast('Network error while saving product.');
            });
    };

    window.deleteProduct = function (id) {
        admConfirmAction(
            'Are you sure you want to permanently remove this product from the database catalog?',
            function () {
                fetch('/api/products.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'delete', id: Number(id) }),
                })
                    .then(function (r) {
                        return r.json().then(function (res) {
                            return { status: r.status, res: res };
                        });
                    })
                    .then(function (out) {
                        var res = out.res;
                        if (out.status === 409 || (res && res.error === 'dependency_conflict')) {
                            admConfirmAction(
                                'This product has historical orders or ledger records so it cannot be hard-deleted. Archive it as Draft (hide from storefront safely)?',
                                function () {
                                    fetch('/api/products.php', {
                                        method: 'POST',
                                        credentials: 'same-origin',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ action: 'archive', id: Number(id) }),
                                    })
                                        .then(function (r2) {
                                            return r2.json();
                                        })
                                        .then(function (d2) {
                                            if (d2 && d2.success) {
                                                products = products.map((p) =>
                                                    Number(p.id) === Number(id) ? Object.assign({}, p, { status: 'draft' }) : p
                                                );
                                                renderProductsTable();
                                                window.showToast('Product archived safely as Draft.');
                                            } else {
                                                window.showToast((d2 && d2.message) || 'Could not archive product.');
                                            }
                                        });
                                }
                            );
                            return;
                        }
                        if (!res || !res.success) {
                            window.showToast(res && res.message ? res.message : 'Failed to delete product.');
                            return;
                        }
                        products = products.filter((p) => Number(p.id) !== Number(id));
                        renderProductsTable();
                        window.showToast(res.message || 'Product removed from live database.');
                    })
                    .catch(function () {
                        window.showToast('Network error while deleting product.');
                    });
            }
        );
    };

    window.approveKYC = function (partnerId) {
        const partner = partners.find(
            (p) => String(p.id) === String(partnerId) || Number(p.raw_id) === Number(partnerId)
        );
        if (!partner) return;
        const dbId = Number(partner.raw_id || String(partner.id).replace(/[^0-9]/g, ''));
        fetch('/api/customers.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'update_status', id: dbId, status: 'active' }),
        })
            .then(function (r) {
                return r.json();
            })
            .then(function (res) {
                if (!res || !res.success) {
                    window.showToast(res && res.message ? res.message : 'Failed to approve KYC in database.');
                    return;
                }
                partner.kyc = 'Verified';
                renderPartnersTable();
                window.showToast(`Partner KYC Approved in database for ${partner.name}!`);
            })
            .catch(function () {
                window.showToast('Network error approving partner KYC.');
            });
    };

    // ════ WHATSAPP ACTIONS ════
    window.openDirectWhatsApp = function (phone, msg) {
        const cleanPhone = dtNormalizeWaDigits(phone);
        if (!cleanPhone) {
            window.showToast('No phone number on file for this customer.');
            return;
        }
        const encoded = encodeURIComponent(msg || 'Hello from DT Brand Admin');
        window.open(`https://wa.me/${cleanPhone}?text=${encoded}`, '_blank');
    };

    window.sendOrderWhatsApp = function (orderId) {
        const order = orders.find((o) => o.id === orderId);
        if (!order) return;

        const msg = `*DT BRAND'S ORDER UPDATE — ${order.id}*\n\nNamaste ${order.customer},\nYour order for *${order.items}* (Total: ₹${order.total.toLocaleString('en-IN')}) is now *${order.status}*.\n\n*Tracking:* ${order.tracking}\n\nThank you for choosing DT Brand's Heritage Luxury.`;
        window.openDirectWhatsApp(order.phone, msg);
    };

    // An earlier window.shareProductWhatsApp stood here. It read the demo
    // `products` array at the top of this file, so it shared invented prices and
    // MOQs for any id that happened to match a sample row and did nothing for a
    // real product id. It was shadowed by the definition further down anyway.
    // The surviving one fetches the product from /api/products.php.

    window.launchBroadcast = function () {
        const rawAud = (document.getElementById('admBroadcastAudience')?.value || 'all').toLowerCase();
        const audienceMap = { wholesalers: 'wholesale', resellers: 'reseller', vip: 'retail', all: 'all' };
        const audience = audienceMap[rawAud] || rawAud;
        const message = (document.getElementById('admBroadcastMessage')?.value || '').trim();
        const templateKey = document.getElementById('admBroadcastTemplate')?.value || 'dt_festive_alert';
        if (!message) {
            window.showToast('Please enter a broadcast message before sending.');
            return;
        }
        window.showToast('Queuing WhatsApp Broadcast campaign...');
        fetch('/api/whatsapp.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'broadcast',
                audience: audience,
                message: message,
                template_key: templateKey,
            }),
        })
            .then(function (r) {
                return r.json();
            })
            .then(function (res) {
                if (!res || !res.success) {
                    window.showToast(
                        res && (res.error || res.message) ? res.error || res.message : 'Broadcast failed.'
                    );
                    return;
                }
                const cnt = res.recipients_count ?? res.recipient_count ?? 0;
                const cmp = res.campaign_id ? ` (${res.campaign_id})` : '';
                window.showToast(`Broadcast queued${cmp} to ${cnt} verified contact(s).`);
            })
            .catch(function () {
                window.showToast('Network error launching WhatsApp broadcast.');
            });
    };

    window.saveAdminStoreSettings = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        const btn = document.getElementById('admSaveStoreSettingsBtn');
        const settings = {
            site_name: document.getElementById('admSetSiteName')?.value.trim() || '',
            store_title: document.getElementById('admSetSiteName')?.value.trim() || '',
            company_gstin: document.getElementById('admSetGstin')?.value.trim() || '',
            company_address: document.getElementById('admSetAddress')?.value.trim() || '',
            whatsapp_number: document.getElementById('admSetWhatsapp')?.value.trim() || '',
            support_email: document.getElementById('admSetEmail')?.value.trim() || '',
        };
        if (btn) btn.disabled = true;
        const csrf =
            window.DT_ADMIN_CSRF_TOKEN ||
            window.DT_CSRF_TOKEN ||
            document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
            '';
        const reqHeaders = { 'Content-Type': 'application/json' };
        if (csrf) reqHeaders['X-CSRF-Token'] = csrf;
        fetch('/api/settings.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: reqHeaders,
            body: JSON.stringify({ action: 'save', settings: settings }),
        })
            .then(function (r) {
                return r
                    .json()
                    .catch(function () {
                        return {};
                    })
                    .then(function (d) {
                        return { ok: r.ok, d: d };
                    });
            })
            .then(function (res) {
                if (btn) btn.disabled = false;
                if (!res.ok || !res.d || !res.d.success) {
                    window.showToast(res.d && res.d.message ? res.d.message : 'Failed to save settings.');
                    return;
                }
                window.showToast(res.d.message || 'Store settings saved to SQL database.');
                if (typeof window.dtRefreshLiveDashboard === 'function') window.dtRefreshLiveDashboard({ quiet: true });
            })
            .catch(function () {
                if (btn) btn.disabled = false;
                window.showToast('Network error saving settings.');
            });
        return false;
    };

    window.triggerDashboardDbBackup = function (btn) {
        if (btn) btn.disabled = true;
        window.showToast('Creating real SQL backup snapshot...');
        const body = new URLSearchParams({ action: 'create' });
        fetch('/api/system/backup.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: body.toString(),
        })
            .then(function (r) {
                return r
                    .json()
                    .catch(function () {
                        return {};
                    })
                    .then(function (d) {
                        return { ok: r.ok, d: d };
                    });
            })
            .then(function (res) {
                if (btn) btn.disabled = false;
                if (!res.ok || !res.d || !res.d.success) {
                    window.showToast(res.d && res.d.message ? res.d.message : 'Backup failed.');
                    return;
                }
                window.showToast(res.d.message || 'Snapshot created: ' + res.d.name);
            })
            .catch(function () {
                if (btn) btn.disabled = false;
                window.showToast('Network error creating database snapshot.');
            });
    };

    // ════ INVOICE MODAL ════
    window.openInvoiceModal = function (orderId) {
        const order = orders.find((o) => o.id === orderId);
        if (!order) return;

        document.getElementById('invOrderNumber').textContent = order.id;
        document.getElementById('invOrderDate').textContent = order.date;
        document.getElementById('invCustomerName').textContent = order.customer;
        document.getElementById('invCustomerPhone').textContent = dtFormatPhoneDisplay(order.phone);
        document.getElementById('invCustomerCity').textContent = order.city;
        document.getElementById('invItemDesc').textContent = order.items;
        document.getElementById('invItemTotal').textContent = '₹' + order.total.toLocaleString('en-IN');
        document.getElementById('invGrandTotal').textContent = '₹' + order.total.toLocaleString('en-IN');

        document.getElementById('admInvoiceModal').classList.add('open');
    };

    // ════ EXPORT TO CSV ════
    window.exportTableToCSV = function (type) {
        let csv = '';
        let filename = `${type}_report_${Date.now()}.csv`;

        if (type === 'products') {
            csv = 'ID,SKU,Name,Category,RetailPrice,WholesalePrice,MOQ,Stock,Status\n';
            products.forEach((p) => {
                csv += `"${p.id}","${p.sku}","${p.name}","${p.category}",${p.retail_price},${p.wholesale_price},${p.moq},${p.stock},"${p.status}"\n`;
            });
        } else if (type === 'orders') {
            csv = 'OrderID,Date,Customer,Phone,Channel,Items,Total,Payment,Status,Tracking\n';
            orders.forEach((o) => {
                csv += `"${o.id}","${o.date}","${o.customer}","${o.phone}","${o.channel}","${o.items}",${o.total},"${o.payment}","${o.status}","${o.tracking}"\n`;
            });
        }

        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        window.showToast(`Exported ${filename} successfully!`);
    };

    // ════ UNIVERSAL MODULE TABLE FILTER & SEARCH ════
    window.filterModuleTable = function (query, _type) {
        const activePanel = document.querySelector('.adm-tab-panel.active');
        const table =
            (activePanel && activePanel.querySelector('.adm-table, .adm-ref-table')) ||
            document.querySelector('.adm-table') ||
            document.getElementById('moduleDataTable');
        if (!table) return;
        const rows = table.querySelectorAll('tbody tr');
        const q = (query || '').toLowerCase().trim();

        rows.forEach((row) => {
            if (q === 'all' || !q) {
                row.style.display = '';
                return;
            }
            const text = row.textContent.toLowerCase();
            row.style.display = text.includes(q) ? '' : 'none';
        });
    };

    window.exportCurrentTable = function (customName) {
        const activePanel = document.querySelector('.adm-tab-panel.active');
        const table =
            (activePanel && activePanel.querySelector('.adm-table, .adm-ref-table')) ||
            document.querySelector('.adm-table');
        if (!table) {
            window.showToast('No table data available to export.');
            return;
        }
        let csv = [];
        const rows = table.querySelectorAll('tr');
        rows.forEach((r) => {
            if (r.style.display === 'none') return;
            let rowData = [];
            const cols = r.querySelectorAll('th, td');
            cols.forEach((c) => {
                let text = c.innerText.replace(/"/g, '""').replace(/\n/g, ' ').trim();
                rowData.push(`"${text}"`);
            });
            csv.push(rowData.join(','));
        });

        const csvContent = csv.join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        const filename = (customName || 'dt_brand_admin_export') + '_' + Date.now() + '.csv';
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        window.showToast(`Exported ${filename} successfully!`);
    };

    // ════ COMMAND PALETTE (CTRL+K / CMD+K) ════
    document.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            if (window.DT_EDGE_CMD_ACTIVE) return;
            e.preventDefault();
            const searchInput = document.getElementById('admGlobalSearch');
            if (searchInput) {
                searchInput.focus();
                searchInput.select();
                window.showToast('Global search focused. Type to navigate...');
            }
        }
    });

    // ════ GLOBAL QUICK MODAL HELPER ════
    window.openUniversalModal = function (title, bodyHtml) {
        let modal = document.getElementById('admUniversalModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'admUniversalModal';
            modal.className = 'adm-modal-overlay';
            modal.innerHTML = `
                <div class="adm-modal-card" style="max-width:600px; animation:admScaleIn 0.2s cubic-bezier(0.16,1,0.3,1);">
                    <div class="adm-modal-header">
                        <h3 class="adm-modal-title" id="admUniversalModalTitle"></h3>
                        <button type="button" class="adm-modal-close" onclick="window.closeUniversalModal()"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                    </div>
                    <div class="adm-modal-body" id="admUniversalModalBody" style="padding:20px;"></div>
                </div>
            `;
            document.body.appendChild(modal);
            modal.addEventListener('click', function (e) {
                if (e.target === modal) window.closeUniversalModal();
            });
        }
        document.getElementById('admUniversalModalTitle').innerHTML = title;
        document.getElementById('admUniversalModalBody').innerHTML = bodyHtml;
        modal.classList.add('open');
    };

    window.closeUniversalModal = function () {
        const modal = document.getElementById('admUniversalModal');
        if (modal) modal.classList.remove('open');
    };

    // ════ TOAST SYSTEM ════
    window.showToast = function (msg) {
        let box = document.getElementById('admToastBox');
        if (!box) {
            box = document.createElement('div');
            box.id = 'admToastBox';
            box.className = 'adm-toast-box';
            document.body.appendChild(box);
        }

        const toast = document.createElement('div');
        toast.className = 'adm-toast';
        toast.innerHTML = `<span style="display:inline-flex; align-items:center; color:#8A681F;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span> <span>${msg}</span>`;
        box.appendChild(toast);

        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(10px)';
            toast.style.transition = 'all 0.25s ease';
            setTimeout(() => toast.remove(), 250);
        }, 2800);
    };

    // ════ PRODUCT ACTIONS ════
    // These three used to be demo stubs. shareProductWhatsApp sent one hardcoded
    // title ("Kanjivaram Pure Silk Gold Zari Saree") for every product, pointing
    // at /product.php - a path that does not exist -
    // and fell back to product id 101 when no id was passed. duplicateProduct
    // only navigated to add.php?duplicated_from=... (nothing reads that) and
    // archiveProduct said "archived successfully" without touching the database.
    window.shareProductWhatsApp = function (id) {
        var pid = Number(id) || 0;
        if (pid <= 0) return;
        fetch('/api/products.php?id=' + encodeURIComponent(pid))
            .then(function (res) {
                return res.json();
            })
            .then(function (data) {
                if (!data || !data.success || !data.product) {
                    if (typeof window.showToast === 'function')
                        window.showToast('That product could not be loaded, so nothing was shared.');
                    return;
                }
                var p = data.product;
                var lines = ["*DT BRAND'S — " + (p.name || p.title || 'Product') + '*'];
                if (p.sku) lines.push('SKU: ' + p.sku);
                if (p.category) lines.push('Category: ' + p.category);
                if (p.fabric) lines.push('Fabric: ' + p.fabric);
                if (Number(p.retail_price) > 0)
                    lines.push('Retail: ₹' + Number(p.retail_price).toLocaleString('en-IN'));
                if (Number(p.wholesale_price) > 0) {
                    lines.push(
                        'Wholesale: ₹' +
                            Number(p.wholesale_price).toLocaleString('en-IN') +
                            '/pc' +
                            (Number(p.moq) > 0 ? ' (MOQ ' + Number(p.moq) + ' pcs)' : '')
                    );
                }
                lines.push('', window.location.origin + '/product.php?id=' + pid);
                window.open('https://api.whatsapp.com/send?text=' + encodeURIComponent(lines.join('\n')), '_blank');
            })
            .catch(function () {
                if (typeof window.showToast === 'function') window.showToast('Network error - nothing was shared.');
            });
    };

    window.duplicateProduct = function (id) {
        var pid = Number(id) || 0;
        if (pid <= 0) return;
        if (typeof window.showToast === 'function') window.showToast('Duplicating product in the database...');
        fetch('/api/products.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'action=duplicate&id=' + encodeURIComponent(pid),
        })
            .then(function (res) {
                return res.json();
            })
            .then(function (data) {
                if (data && data.success) {
                    if (typeof window.showToast === 'function') window.showToast('Duplicated. Reloading...');
                    setTimeout(function () {
                        window.location.reload();
                    }, 500);
                } else {
                    if (typeof window.showToast === 'function')
                        window.showToast('Could not duplicate: ' + ((data && data.message) || 'unknown error'));
                }
            })
            .catch(function () {
                if (typeof window.showToast === 'function')
                    window.showToast('Network error while duplicating the product.');
            });
    };

    window.archiveProduct = function (id) {
        var pid = Number(id) || 0;
        if (pid <= 0) return;
        // The products table has no "archived" state; draft is the one that
        // takes a product off the storefront while keeping the row.
        admConfirmAction('Move this product to draft so it no longer appears on the storefront?', function () {
            fetch('/api/products.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: 'action=toggle_status&id=' + encodeURIComponent(pid) + '&status=draft',
            })
                .then(function (res) {
                    return res.json();
                })
                .then(function (data) {
                    if (data && data.success) {
                        if (typeof window.showToast === 'function') window.showToast('Product moved to draft.');
                        setTimeout(function () {
                            window.location.reload();
                        }, 500);
                    } else {
                        if (typeof window.showToast === 'function')
                            window.showToast('Could not archive: ' + ((data && data.message) || 'unknown error'));
                    }
                })
                .catch(function () {
                    if (typeof window.showToast === 'function')
                        window.showToast('Network error while archiving the product.');
                });
        });
    };
})();

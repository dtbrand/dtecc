<?php
/**
 * Shared/compare.php — Role-Safe Storefront Product Comparison Bar & Modal
 * DT Brand's & Jai Hanuman Tex
 */
?>
<div id="dtCompareDock" style="display:none; position:fixed; bottom:18px; right:18px; z-index:1150; background:#181512; color:#FAF5E8; border:1.5px solid #D4AF37; border-radius:14px; padding:10px 14px; box-shadow:0 14px 32px rgba(24,21,18,0.34); align-items:center; gap:12px; max-width:92vw; font-family:'Inter',sans-serif;">
    <span id="dtCompareDockText" style="font-size:0.8rem; font-weight:700; color:#E6CA65;">0 selected to compare</span>
    <button type="button" id="dtCompareOpenBtn" class="dt-btn dt-btn-gold" style="padding:6px 12px; font-size:0.76rem; font-weight:800; border-radius:8px; cursor:pointer;" onclick="window.dtOpenCompareModal()">Compare Now</button>
    <button type="button" id="dtCompareClearBtn" style="background:transparent; border:1px solid rgba(250,245,232,0.3); color:#FAF5E8; border-radius:8px; padding:5px 9px; font-size:0.72rem; cursor:pointer;" onclick="window.dtClearCompare()">Clear</button>
</div>

<div id="dtCompareModal" role="dialog" aria-modal="true" aria-labelledby="dtCompareModalTitle" style="display:none; position:fixed; inset:0; z-index:2200; background:rgba(24,21,18,0.78); backdrop-filter:blur(6px); align-items:center; justify-content:center; padding:16px;">
    <div style="background:#FFFFFF; border:1.5px solid #D4AF37; border-radius:16px; max-width:860px; width:100%; max-height:88vh; overflow:auto; box-shadow:0 24px 60px rgba(0,0,0,0.3); font-family:'Inter',sans-serif;">
        <div style="display:flex; align-items:center; justify-content:space-between; padding:16px 20px; border-bottom:1px solid #EAE5D9; background:#FAF5E8;">
            <h2 id="dtCompareModalTitle" style="margin:0; font-size:1.05rem; font-weight:800; color:#181512;">Compare Ensembles</h2>
            <button type="button" id="dtCompareCloseBtn" aria-label="Close comparison" style="width:32px; height:32px; border-radius:8px; border:1px solid #D4AF37; background:#FFFFFF; color:#181512; font-weight:800; cursor:pointer;" onclick="window.dtCloseCompareModal()">&times;</button>
        </div>
        <div id="dtCompareBody" style="padding:18px 20px; overflow-x:auto;"></div>
    </div>
</div>

<script>
(function () {
    'use strict';
    var COMPARE_KEY = 'dtbrands_compare';
    var MAX_COMPARE = 3;
    var lastFocusedEl = null;

    function escCmp(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function readIds() {
        try {
            var raw = JSON.parse(localStorage.getItem(COMPARE_KEY) || '[]');
            return Array.isArray(raw) ? raw.map(function (x) { return Number(x); }).filter(Boolean) : [];
        } catch (e) {
            return [];
        }
    }

    function resolveAuthorizedProducts() {
        var catalog = Array.isArray(window.allProducts) ? window.allProducts : [];
        var ids = readIds();
        if (catalog.length > 0) {
            ids = ids.filter(function (id) {
                return catalog.some(function (p) { return p && Number(p.id) === id; });
            });
            try { localStorage.setItem(COMPARE_KEY, JSON.stringify(ids)); } catch (e) {}
        }
        return ids.map(function (id) {
            return catalog.find(function (p) { return p && Number(p.id) === id; });
        }).filter(Boolean);
    }

    window.dtSyncCompareUI = function () {
        var items = resolveAuthorizedProducts();
        var ids = readIds();
        var dock = document.getElementById('dtCompareDock');
        var dockTxt = document.getElementById('dtCompareDockText');
        if (dock && dockTxt) {
            if (items.length > 0) {
                dock.style.display = 'flex';
                dockTxt.textContent = items.length + ' / ' + MAX_COMPARE + ' selected to compare';
            } else {
                dock.style.display = 'none';
            }
        }
        document.querySelectorAll('.dt-compare-btn[data-id]').forEach(function (btn) {
            var active = ids.indexOf(Number(btn.getAttribute('data-id'))) !== -1;
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
            btn.textContent = active ? 'Comparing ✓' : 'Compare';
        });
    };

    window.dtToggleCompare = function (productId) {
        var pid = Number(productId) || 0;
        if (!pid) return;
        var ids = readIds();
        var idx = ids.indexOf(pid);
        if (idx !== -1) {
            ids.splice(idx, 1);
        } else {
            if (ids.length >= MAX_COMPARE) {
                if (typeof window.showLuxuryToast === 'function') {
                    window.showLuxuryToast('Maximum ' + MAX_COMPARE + ' products can be compared at once.', 'warning');
                }
                return;
            }
            ids.push(pid);
        }
        try { localStorage.setItem(COMPARE_KEY, JSON.stringify(ids)); } catch (e) {}
        window.dtSyncCompareUI();
    };

    window.dtClearCompare = function () {
        try { localStorage.removeItem(COMPARE_KEY); } catch (e) {}
        window.dtSyncCompareUI();
        window.dtCloseCompareModal();
    };

    window.dtOpenCompareModal = function () {
        var modal = document.getElementById('dtCompareModal');
        var body = document.getElementById('dtCompareBody');
        if (!modal || !body) return;
        var items = resolveAuthorizedProducts();
        if (!items.length) {
            body.innerHTML = '<p style="margin:0;color:#64748B;">Select 2–3 products from the catalog to compare their specifications and pricing.</p>';
        } else {
            var rows = [
                ['SKU', function (p) { return escCmp(p.sku || '—'); }],
                ['Category', function (p) { return escCmp(p.category || p.category_name || '—'); }],
                ['Fabric', function (p) { return escCmp(p.fabric || '—'); }],
                ['Rate', function (p) {
                    var pr = Number(p.effective_price || p.price || 0);
                    return pr > 0 ? '₹' + Math.round(pr).toLocaleString('en-IN') : 'Price on request';
                }],
                ['Selling Mode', function (p) {
                    return p.selling_type === 'full_set'
                        ? 'Full Set (' + (p.full_set_pieces || 1) + ' pcs)'
                        : Number(p.wholesaler_mcq || 1) > 1
                          ? 'Single Piece (MCQ ' + p.wholesaler_mcq + ')'
                          : 'Single Piece';
                }],
                ['Colours / Sizes', function (p) {
                    var c = Array.isArray(p.colors) && p.colors.length ? p.colors.join(', ') : (p.color || '—');
                    var s = Array.isArray(p.size) && p.size.length ? p.size.join(', ') : 'Free Size';
                    return escCmp(c + ' | ' + s);
                }],
                ['Availability', function (p) { return p.in_stock !== false ? '<span style="color:#15803D;font-weight:700;">In Stock</span>' : '<span style="color:#991B1B;font-weight:700;">Out of Stock</span>'; }]
            ];
            var html = '<table style="width:100%;border-collapse:collapse;font-size:0.84rem;"><thead><tr><th style="text-align:left;padding:10px;border-bottom:1.5px solid #EAE5D9;color:#64748B;">Feature</th>';
            items.forEach(function (p) {
                html += '<th style="text-align:left;padding:10px;border-bottom:1.5px solid #EAE5D9;min-width:170px;">' +
                    '<a href="/product.php?id=' + Number(p.id) + '" style="color:#181512;text-decoration:none;font-weight:800;">' + escCmp(p.name || p.title || '') + '</a>' +
                    '</th>';
            });
            html += '</tr></thead><tbody>';
            rows.forEach(function (r) {
                html += '<tr><td style="padding:10px;border-bottom:1px solid #F1ECE1;font-weight:700;color:#5A4210;">' + r[0] + '</td>';
                items.forEach(function (p) {
                    html += '<td style="padding:10px;border-bottom:1px solid #F1ECE1;">' + r[1](p) + '</td>';
                });
                html += '</tr>';
            });
            html += '</tbody></table>';
            body.innerHTML = html;
        }
        lastFocusedEl = document.activeElement;
        modal.style.display = 'flex';
        var closeBtn = document.getElementById('dtCompareCloseBtn');
        if (closeBtn) closeBtn.focus();
    };

    window.dtCloseCompareModal = function () {
        var modal = document.getElementById('dtCompareModal');
        if (modal) modal.style.display = 'none';
        if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
            lastFocusedEl.focus();
            lastFocusedEl = null;
        }
    };

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            var modal = document.getElementById('dtCompareModal');
            if (modal && modal.style.display === 'flex') window.dtCloseCompareModal();
        }
    });

    document.addEventListener('DOMContentLoaded', window.dtSyncCompareUI);
    if (document.readyState !== 'loading') window.dtSyncCompareUI();
})();
</script>

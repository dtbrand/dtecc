/**
 * products.js — DT Brand's & Jai Hanuman Tex Products Suite Master JavaScript Engine
 * Zero Raw Dialogs Standard | 100% Styled Modal Dialogs | AJAX Catalog CRUD
 */

(function () {
    'use strict';

    const DTProducts = {
        csrfToken: window.DT_ADMIN_CSRF_TOKEN || '',

        // ── Toast Notification Helper ──
        showToast: function (msg, type = 'info') {
            if (typeof window.showToast === 'function') {
                window.showToast(msg, type);
                return;
            }
            let toastBox = document.getElementById('dtGlobalToastBox');
            if (!toastBox) {
                toastBox = document.createElement('div');
                toastBox.id = 'dtGlobalToastBox';
                toastBox.style.cssText =
                    'position:fixed; bottom:24px; right:24px; z-index:99999; display:flex; flex-direction:column; gap:8px; pointer-events:none;';
                document.body.appendChild(toastBox);
            }
            const toast = document.createElement('div');
            const bg = type === 'error' ? '#DC2626' : type === 'success' ? '#15803D' : '#8A681F';
            toast.style.cssText = `background:${bg}; color:#FFF; padding:10px 16px; border-radius:6px; font-size:13px; font-weight:700; box-shadow:0 4px 14px rgba(0,0,0,0.25); opacity:0; transform:translateY(10px); transition:all 0.25s ease; pointer-events:auto; font-family:'Inter', sans-serif; display:flex; align-items:center; gap:8px;`;
            toast.innerHTML = `<span>${msg}</span>`;
            toastBox.appendChild(toast);
            requestAnimationFrame(() => {
                toast.style.opacity = '1';
                toast.style.transform = 'translateY(0)';
            });
            setTimeout(() => {
                toast.style.opacity = '0';
                toast.style.transform = 'translateY(-10px)';
                setTimeout(() => toast.remove(), 250);
            }, 3500);
        },

        // ── Styled Modal Confirmation System (ZERO Raw confirm()) ──
        confirmModal: function (title, message, onConfirm, confirmBtnText = 'Confirm Action', isDestructive = true) {
            let modal = document.getElementById('dtDynamicConfirmModal');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'dtDynamicConfirmModal';
                modal.className = 'dt-modal-backdrop';
                modal.style.cssText =
                    'position:fixed;inset:0;background:rgba(24,21,18,0.68);backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;z-index:2147483000;padding:16px;box-sizing:border-box;';
                modal.innerHTML = `
                    <div class="dt-modal-dialog" style="background:#fff;border-radius:12px;width:94vw;max-width:480px;max-height:90vh;overflow:hidden;box-shadow:0 24px 48px rgba(0,0,0,0.35);border:1.5px solid #D4AF37;">
                        <div class="dt-modal-header" style="background:linear-gradient(135deg,#261C0E 0%,#3A2C12 45%,#18120A 100%);color:#fff;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #D4AF37;">
                            <div class="dt-modal-title" id="dtConfirmModalTitle" style="font-size:14.5px;font-weight:800;display:flex;align-items:center;gap:8px;color:#fff;">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                                    <line x1="12" y1="9" x2="12" y2="13"></line>
                                    <line x1="12" y1="17" x2="12.01" y2="17"></line>
                                </svg>
                                <span id="dtConfirmTitleText">Confirm Action</span>
                            </div>
                            <button type="button" class="dt-modal-close" onclick="DTProducts.closeConfirmModal()" style="background:none;border:none;color:#fff;font-size:22px;cursor:pointer;line-height:1;padding:0 4px;">&times;</button>
                        </div>
                        <div class="dt-modal-body" id="dtConfirmModalBody" style="padding:18px;font-size:13.5px;color:#1F2937;line-height:1.55;background:#fff;">
                            Are you sure you want to proceed with this operation?
                        </div>
                        <div class="dt-modal-footer" style="background:#F8FAFC;padding:12px 18px;display:flex;justify-content:flex-end;align-items:center;gap:8px;border-top:1px solid #E2E8F0;">
                            <button type="button" class="dt-btn-pale" onclick="DTProducts.closeConfirmModal()" style="height:34px;padding:0 14px;font-size:12px;background:#FAF5E8;color:#5B491F;border:1px solid #D4AF37;border-radius:7px;font-weight:700;cursor:pointer;">Cancel</button>
                            <button type="button" id="dtConfirmModalBtn" class="dt-btn-gold" style="height:34px;padding:0 16px;font-size:12px;border-radius:7px;font-weight:800;cursor:pointer;">
                                Confirm
                            </button>
                        </div>
                    </div>
                `;
                modal.addEventListener('click', function (ev) {
                    if (ev.target === modal) DTProducts.closeConfirmModal();
                });
                document.body.appendChild(modal);
            }

            document.getElementById('dtConfirmTitleText').textContent = title || 'Confirm Action';
            document.getElementById('dtConfirmModalBody').textContent =
                message || 'Are you sure you want to perform this action?';

            const btn = document.getElementById('dtConfirmModalBtn');
            btn.textContent = confirmBtnText;
            if (isDestructive) {
                btn.className = 'dt-btn-crimson';
            } else {
                btn.className = 'dt-btn-gold';
            }

            btn.onclick = function () {
                DTProducts.closeConfirmModal();
                if (typeof onConfirm === 'function') {
                    onConfirm();
                }
            };

            modal.style.display = 'flex';
        },

        closeConfirmModal: function () {
            const modal = document.getElementById('dtDynamicConfirmModal');
            if (modal) {
                modal.style.display = 'none';
            }
        },

        // ── Admin Fetch Wrapper ──
        adminFetch: async function (url, options = {}) {
            const csrf =
                DTProducts.csrfToken ||
                window.DT_ADMIN_CSRF_TOKEN ||
                window.DT_CSRF_TOKEN ||
                document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
                '';
            const headers = new Headers(options.headers || {});
            if (csrf) {
                headers.set('X-CSRF-Token', csrf);
            }
            if (!headers.has('Content-Type')) {
                headers.set('Content-Type', 'application/x-www-form-urlencoded');
            }
            return fetch(url, { credentials: 'same-origin', ...options, headers });
        },

        // ── Helper: Describe historical dependencies clearly ──
        formatDependencyNote: function (data) {
            const b = data && data.dependency_breakdown;
            if (!b || typeof b !== 'object') return 'historical orders or inventory/price records';
            const parts = [];
            if (Number(b.orders || 0) > 0) parts.push(`${b.orders} order item(s)`);
            if (Number(b.inventory_ledger || 0) > 0) parts.push(`${b.inventory_ledger} inventory ledger entry(ies)`);
            if (Number(b.reservations || 0) > 0) parts.push(`${b.reservations} reservation(s)`);
            if (Number(b.price_history || 0) > 0) parts.push(`${b.price_history} price log(s)`);
            return parts.length ? parts.join(', ') : `${data.dependency_count || 0} linked record(s)`;
        },

        // ── Live Zero-Reload Hub Metric & Tab Count Sync ──
        recomputeHubMetrics: function () {
            const tbody = document.getElementById('wpProductsTableBody');
            if (!tbody) return;
            const rows = Array.from(tbody.querySelectorAll('tr[id^="row-prod-"]'));
            let total = rows.length;
            let pubCount = 0;
            let draftCount = 0;
            let lowCount = 0;
            let outCount = 0;
            let featCount = 0;
            let bestCount = 0;
            let newArrCount = 0;
            let totalUnits = 0;
            let totalVal = 0;
            let lowLots = 0;

            rows.forEach((r) => {
                const st = (r.getAttribute('data-status') || '').toLowerCase();
                const stockAttr = (r.getAttribute('data-stock') || '').toLowerCase();
                let qty = Number(r.getAttribute('data-stock-qty'));
                if (!isFinite(qty)) {
                    const m = (r.querySelector('.column-stock')?.textContent || '').match(/\((\d+)\)/);
                    qty = m ? Number(m[1]) : 0;
                }
                let wp = Number(r.getAttribute('data-wholesale'));
                if (!isFinite(wp)) {
                    const pm = (r.querySelector('.column-price')?.textContent || '').match(/Whl:\s*₹?([\d,]+)/i);
                    wp = pm ? Number(pm[1].replace(/,/g, '')) : 0;
                }
                totalUnits += Math.max(0, qty);
                totalVal += Math.max(0, qty) * Math.max(0, wp);
                if (st.includes('draft')) draftCount++;
                else pubCount++;
                if (stockAttr.includes('out') || qty <= 0) {
                    outCount++;
                    lowLots++;
                } else if (stockAttr.includes('low') || qty <= 5) {
                    lowCount++;
                    lowLots++;
                }
                if (r.getAttribute('data-featured') === '1') featCount++;
                if (r.getAttribute('data-bestseller') === '1') bestCount++;
                if (r.getAttribute('data-new-arrival') === '1') newArrCount++;
            });

            const setText = (id, txt) => {
                const el = document.getElementById(id);
                if (el) el.textContent = txt;
            };
            setText('prodTotalBadge', total + ' Total');
            setText('prodKpiSkus', total + ' SKUs');
            setText('prodKpiValuation', '₹' + Math.round(totalVal).toLocaleString('en-IN'));
            setText('prodKpiUnits', totalUnits.toLocaleString('en-IN') + ' Units');
            setText('prodKpiLowStock', lowLots + ' Lots');

            document.querySelectorAll('.wp-subsubsub a').forEach((a) => {
                const t = (a.textContent || '').toLowerCase();
                const sp = a.querySelector('.count');
                if (!sp) return;
                if (t.indexOf('all') === 0) sp.textContent = '(' + total + ')';
                else if (t.indexOf('published') !== -1) sp.textContent = '(' + pubCount + ')';
                else if (t.indexOf('draft') !== -1) sp.textContent = '(' + draftCount + ')';
                else if (t.indexOf('low stock') !== -1) sp.textContent = '(' + lowCount + ')';
                else if (t.indexOf('out of stock') !== -1) sp.textContent = '(' + outCount + ')';
                else if (t.indexOf('featured') !== -1) sp.textContent = '(' + featCount + ')';
                else if (t.indexOf('best sellers') !== -1) sp.textContent = '(' + bestCount + ')';
                else if (t.indexOf('new arrivals') !== -1) sp.textContent = '(' + newArrCount + ')';
            });

            document
                .querySelectorAll('#admNavProductsBadge, #admNavAllProductsBadge, .adm-nav-prod-count')
                .forEach((el) => {
                    el.textContent = String(total);
                });
            if (typeof window.syncAllProductsBadges === 'function') {
                window.syncAllProductsBadges(total);
            }

            if (total === 0) {
                tbody.innerHTML =
                    '<tr><td colspan="11" style="padding:36px 16px;text-align:center;color:#64748B;font-size:12.5px;font-weight:600;">No products in catalog yet.</td></tr>';
                const grid = document.getElementById('productGridView');
                if (grid) {
                    grid.innerHTML =
                        '<div style="grid-column:1/-1;padding:36px 16px;text-align:center;color:#64748B;font-size:12.5px;font-weight:600;">No products available in catalog.</div>';
                }
            }
        },

        // ── Flip Row Draft / Published Live Without Reload ──
        setRowDraftState: function (prodId, isDraft) {
            const row = document.getElementById('row-prod-' + prodId);
            if (!row) return;
            const isFeat = row.getAttribute('data-featured') === '1';
            row.setAttribute('data-status', isDraft ? 'Draft' : isFeat ? 'Featured' : 'Published');
            const titleStrong = row.querySelector('.column-name strong');
            if (titleStrong) {
                const oldTag = titleStrong.querySelector('.dt-draft-pill');
                if (oldTag) oldTag.remove();
                titleStrong.querySelectorAll('span').forEach((sp) => {
                    if ((sp.textContent || '').includes('Draft')) sp.remove();
                });
                if (isDraft) {
                    const tag = document.createElement('span');
                    tag.className = 'dt-draft-pill';
                    tag.style.cssText = 'font-size:10px;color:#64748B;margin-left:4px;';
                    tag.textContent = '— Draft';
                    titleStrong.appendChild(tag);
                }
            }
            const toggleLink = Array.from(row.querySelectorAll('.row-actions a')).find((a) => {
                const tx = (a.textContent || '').trim().toLowerCase();
                return tx === 'archive' || tx === 'publish';
            });
            if (toggleLink) {
                const titleTxt = (row.querySelector('.row-title')?.textContent || '').trim();
                const safeTitle = titleTxt.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                const rowDomId = 'row-prod-' + prodId;
                toggleLink.textContent = isDraft ? 'Publish' : 'Archive';
                toggleLink.style.color = isDraft ? '#15803D' : '#92400E';
                toggleLink.setAttribute(
                    'onclick',
                    `${isDraft ? 'restoreProductRow' : 'archiveProductRow'}('${rowDomId}', '${safeTitle}'); return false;`
                );
            }
            const dateStrong = row.querySelector('.column-date strong');
            if (dateStrong) dateStrong.textContent = isDraft ? 'Draft' : 'Published';
        },

        // ── Smoothly Remove Product Nodes Live Without Reload ──
        removeProductNodes: function (prodId) {
            const idStr = String(prodId || '')
                .replace('row-prod-', '')
                .replace('card-prod-', '');
            const row = document.getElementById('row-prod-' + idStr);
            const card = document.getElementById('card-prod-' + idStr);
            if (row) {
                row.style.transition = 'opacity 0.18s ease, transform 0.18s ease';
                row.style.opacity = '0';
                row.style.transform = 'translateX(-12px)';
                setTimeout(() => {
                    row.remove();
                    DTProducts.recomputeHubMetrics();
                }, 180);
            }
            if (card) {
                card.style.transition = 'opacity 0.18s ease, transform 0.18s ease';
                card.style.opacity = '0';
                card.style.transform = 'scale(0.95)';
                setTimeout(() => card.remove(), 180);
            }
            if (!row && !card) DTProducts.recomputeHubMetrics();
        },

        // ── Reset Selection Controls ──
        resetSelectionControls: function () {
            document.querySelectorAll('.wp-row-check, .wp-row-checkbox').forEach((cb) => {
                cb.checked = false;
            });
            document.querySelectorAll('#wpProductsTable thead input[type="checkbox"]').forEach((m) => {
                m.checked = false;
            });
            const sel = document.getElementById('wpBulkActionSelect');
            if (sel) sel.value = '';
        },

        // ── Archive (Hide from Storefront safely as Draft — ZERO Reload) ──
        archiveProduct: function (rowId, productName) {
            const prodId = String(rowId || '')
                .replace('row-prod-', '')
                .replace('card-prod-', '');
            if (!prodId) return;
            DTProducts.showToast(`Archiving "${productName || '#' + prodId}"...`, 'info');
            DTProducts.adminFetch('/api/products.php', {
                method: 'POST',
                body: 'action=archive&id=' + encodeURIComponent(prodId),
            })
                .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
                .then(({ ok, data }) => {
                    if (ok && data && data.success) {
                        DTProducts.setRowDraftState(prodId, true);
                        DTProducts.recomputeHubMetrics();
                        DTProducts.showToast(
                            `"${productName || 'Product #' + prodId}" moved to Draft & hidden from storefront.`,
                            'success'
                        );
                    } else {
                        DTProducts.showToast((data && data.message) || 'Could not archive product.', 'error');
                    }
                })
                .catch(() => {
                    DTProducts.showToast('Network error while archiving product.', 'error');
                });
        },

        // ── Restore / Publish Draft Product Live — ZERO Reload ──
        restoreProduct: function (rowId, productName) {
            const prodId = String(rowId || '')
                .replace('row-prod-', '')
                .replace('card-prod-', '');
            if (!prodId) return;
            DTProducts.showToast(`Publishing "${productName || '#' + prodId}"...`, 'info');
            DTProducts.adminFetch('/api/products.php', {
                method: 'POST',
                body: 'action=restore&id=' + encodeURIComponent(prodId),
            })
                .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
                .then(({ ok, data }) => {
                    if (ok && data && data.success) {
                        DTProducts.setRowDraftState(prodId, false);
                        DTProducts.recomputeHubMetrics();
                        DTProducts.showToast(
                            `"${productName || 'Product #' + prodId}" is now live on storefront!`,
                            'success'
                        );
                    } else {
                        DTProducts.showToast((data && data.message) || 'Could not publish product.', 'error');
                    }
                })
                .catch(() => {
                    DTProducts.showToast('Network error while publishing product.', 'error');
                });
        },

        // ── Trash / Direct Permanent Delete (ZERO Reload, NO Archive Popup) ──
        trashProduct: function (rowId, productName) {
            const prodId = String(rowId || '')
                .replace('row-prod-', '')
                .replace('card-prod-', '');
            if (!prodId) return;
            DTProducts.confirmModal(
                'Delete Product Permanently',
                `Delete "${productName}" directly from the database and storefront? (Past order invoices stay safely preserved.)`,
                function () {
                    DTProducts.showToast(`Deleting "${productName}"...`, 'info');
                    DTProducts.adminFetch('/api/products.php', {
                        method: 'POST',
                        body: 'action=delete&permanent=1&force=1&id=' + encodeURIComponent(prodId),
                    })
                        .then((res) => res.json().then((data) => ({ ok: res.ok, status: res.status, data })))
                        .then(({ ok, data }) => {
                            if (ok && data && data.success) {
                                DTProducts.removeProductNodes(prodId);
                                DTProducts.showToast(`"${productName}" permanently deleted.`, 'success');
                            } else {
                                DTProducts.showToast((data && data.message) || 'Failed to delete product.', 'error');
                            }
                        })
                        .catch(() => {
                            DTProducts.showToast(
                                'Network error while deleting product. No changes were saved.',
                                'error'
                            );
                        });
                },
                'Delete Permanently',
                true
            );
        },

        // ── Duplicate Product Row — ZERO Reload when hydrator supports it ──
        duplicateProduct: function (rowId) {
            const prodId = String(rowId || '')
                .replace('row-prod-', '')
                .replace('card-prod-', '');
            DTProducts.showToast('Duplicating product in catalog...', 'info');

            DTProducts.adminFetch('/api/products.php', {
                method: 'POST',
                body: 'action=duplicate&id=' + encodeURIComponent(prodId),
            })
                .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
                .then(({ ok, data }) => {
                    if (ok && data && data.success) {
                        DTProducts.showToast('Product cloned as Draft!', 'success');
                        if (typeof window.dtReloadProductsHub === 'function') {
                            window.dtReloadProductsHub();
                        } else {
                            setTimeout(() => window.location.reload(), 300);
                        }
                    } else {
                        DTProducts.showToast(
                            'Error duplicating: ' + ((data && data.message) || 'Unknown error'),
                            'error'
                        );
                    }
                })
                .catch(() => {
                    DTProducts.showToast('Network error while duplicating product', 'error');
                });
        },

        // ── Bulk Archive (Hide as Draft — ZERO Reload) ──
        bulkArchive: function (ids, onDone) {
            if (!ids || ids.length === 0) {
                DTProducts.showToast('No products selected to archive.', 'info');
                return;
            }
            DTProducts.confirmModal(
                'Archive Selected Products',
                `Move ${ids.length} selected product(s) to Draft so they are hidden from the storefront?`,
                function () {
                    DTProducts.showToast(`Archiving ${ids.length} product(s)...`, 'info');
                    DTProducts.adminFetch('/api/products.php', {
                        method: 'POST',
                        body: 'action=bulk_delete&permanent=0&ids=' + encodeURIComponent(ids.join(',')),
                    })
                        .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
                        .then(({ ok, data }) => {
                            if (ok && data && data.success) {
                                ids.forEach((id) => DTProducts.setRowDraftState(id, true));
                                DTProducts.resetSelectionControls();
                                DTProducts.recomputeHubMetrics();
                                DTProducts.showToast(data.message || `Archived ${ids.length} product(s).`, 'success');
                                if (typeof onDone === 'function') onDone(data);
                            } else {
                                DTProducts.showToast((data && data.message) || 'Bulk archive failed.', 'error');
                            }
                        })
                        .catch(() => DTProducts.showToast('Network error on bulk archive.', 'error'));
                },
                `Archive ${ids.length} Product(s)`,
                false
            );
        },

        // ── Bulk Delete Products (Direct Force Delete — ZERO Reload) ──
        bulkDelete: function (ids, onDone) {
            if (!ids || ids.length === 0) {
                DTProducts.showToast('No products selected for deletion.', 'info');
                return;
            }
            DTProducts.confirmModal(
                'Delete Selected Products',
                `Permanently delete ${ids.length} selected product(s) directly from the database and storefront? (Past order invoices stay safely preserved.)`,
                function () {
                    DTProducts.showToast(`Deleting ${ids.length} product(s)...`, 'info');
                    DTProducts.adminFetch('/api/products.php', {
                        method: 'POST',
                        body: 'action=bulk_delete&permanent=1&force=1&ids=' + encodeURIComponent(ids.join(',')),
                    })
                        .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
                        .then(({ ok, data }) => {
                            if (ok && data && data.success) {
                                const delIds =
                                    Array.isArray(data.deleted_ids) && data.deleted_ids.length ? data.deleted_ids : ids;
                                delIds.forEach((id) => DTProducts.removeProductNodes(id));
                                DTProducts.resetSelectionControls();
                                DTProducts.showToast(
                                    data.message || `Permanently deleted ${delIds.length} product(s).`,
                                    'success'
                                );
                                if (typeof onDone === 'function') onDone(data);
                            } else {
                                DTProducts.showToast((data && data.message) || 'Bulk delete failed.', 'error');
                            }
                        })
                        .catch(() => {
                            DTProducts.showToast('Network error on bulk delete.', 'error');
                        });
                },
                `Delete ${ids.length} Product(s)`,
                true
            );
        },

        // ── Toggle Featured Status ──
        toggleFeatured: function (btn, rowId, productName) {
            const prodId = rowId.replace('row-prod-', '');
            const isCurrentlyActive = btn.classList.contains('active');
            const newFeaturedVal = isCurrentlyActive ? 0 : 1;

            btn.classList.toggle('active');

            DTProducts.adminFetch('/api/products.php', {
                method: 'POST',
                body: 'action=quick_edit&id=' + encodeURIComponent(prodId) + '&is_featured=' + newFeaturedVal,
            })
                .then((res) => res.json())
                .then((data) => {
                    if (data.success) {
                        const statusText = newFeaturedVal ? 'marked as Featured' : 'removed from Featured';
                        DTProducts.showToast(`"${productName}" ${statusText}.`, 'success');
                    } else {
                        btn.classList.toggle('active');
                        DTProducts.showToast(data.message || 'Failed to update featured status.', 'error');
                    }
                })
                .catch(() => {
                    DTProducts.showToast('Could not save featured status. Please retry.', 'error');
                });
        },

        // ── WhatsApp B2B Wholesale Share ──
        shareWhatsApp: function (productName, sku, wholesaleRate) {
            const message = encodeURIComponent(
                `*DT BRAND'S & JAI HANUMAN TEX — WHOLESALE INQUIRY*\n\n` +
                    `*Product:* ${productName}\n` +
                    `*SKU:* ${sku}\n` +
                    `*Wholesale Rate:* ${wholesaleRate}/pc\n\n` +
                    `Please send catalog details and minimum lot MOQ availability.`
            );
            window.open(`https://api.whatsapp.com/send?phone=917046363528&text=${message}`, '_blank');
        },

        // ── Quick Edit Price ──
        quickUpdatePrice: function (prodId, newPrice, onDone) {
            DTProducts.adminFetch('/api/products.php', {
                method: 'POST',
                body: `action=quick_edit&id=${encodeURIComponent(prodId)}&retail_price=${encodeURIComponent(newPrice)}`,
            })
                .then((res) => res.json())
                .then((data) => {
                    if (data.success) {
                        DTProducts.showToast('Price updated successfully!', 'success');
                        if (onDone) onDone(data);
                    } else {
                        DTProducts.showToast(data.message || 'Price update failed', 'error');
                    }
                });
        },

        // ── Quick Adjust Stock ──
        adjustStock: function (prodId, delta, reason, onDone) {
            DTProducts.adminFetch('/api/products.php', {
                method: 'POST',
                body: `action=adjust_stock&id=${encodeURIComponent(prodId)}&delta=${encodeURIComponent(delta)}&reason=${encodeURIComponent(reason || 'Admin Quick Adjust')}`,
            })
                .then((res) => res.json())
                .then((data) => {
                    if (data.success) {
                        DTProducts.showToast(`Stock adjusted by ${delta > 0 ? '+' : ''}${delta} units`, 'success');
                        if (onDone) onDone(data);
                    } else {
                        DTProducts.showToast(data.message || 'Stock adjustment failed', 'error');
                    }
                });
        },

        init: function () {
            // Expose globally for legacy scripts
            window.trashProductRow = function (rowId, productName) {
                DTProducts.trashProduct(rowId, productName);
            };
            window.archiveProductRow = function (rowId, productName) {
                DTProducts.archiveProduct(rowId, productName);
            };
            window.restoreProductRow = function (rowId, productName) {
                DTProducts.restoreProduct(rowId, productName);
            };
            window.duplicateProductRow = function (rowId) {
                DTProducts.duplicateProduct(rowId);
            };
            window.shareProductWhatsApp = function (name, sku, rate) {
                DTProducts.shareWhatsApp(name, sku, rate);
            };
            window.toggleFeaturedProduct = function (btn, rowId, productName) {
                DTProducts.toggleFeatured(btn, rowId, productName);
            };
        },
    };

    window.DTProducts = DTProducts;
    document.addEventListener('DOMContentLoaded', function () {
        DTProducts.init();
    });
})();

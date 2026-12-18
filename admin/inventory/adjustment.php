<?php
/* DT admin access guard */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) { require_once $__dtg; } elseif (is_file(__DIR__ . '/../includes/adminguard.php')) { require_once __DIR__ . '/../includes/adminguard.php'; }

/**
 * adjustment.php - DT Brand's Admin Inventory Stock Reconciliation
 * DT Brand's & Jai Hanuman Tex
 */
require_once __DIR__ . '/../../src/ProductCatalog.php';
require_once __DIR__ . '/../../src/Database.php';

use DTBrand\ProductCatalog;

$page_title = "Inventory Stock Reconciliation";
$active_nav = "inventory";
$active_subnav = "adjustment";
$products = ProductCatalog::getAll(true);
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Inventory Stock Reconciliation - DT Brand's Admin</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?php echo time(); ?>">
    <style>
        .dt-stock-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 16px;
        }
        @media (max-width: 768px) {
            .dt-stock-grid {
                grid-template-columns: 1fr;
            }
        }
    </style>
</head>
<body>
<div class="adm-layout">
    <?php include_once __DIR__ . '/../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../includes/adminheader.php'; ?>
        <main class="adm-content">
            <div class="adm-page-head" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
                <div class="adm-page-title-group">
                    <h1 class="adm-page-title" style="display:flex; align-items:center; gap:8px; margin:0;">
                        <span>Inventory Stock Reconciliation</span>
                        <span class="adm-badge gold" style="font-size:0.68rem;">Depot Physical Audit</span>
                    </h1>
                    <p class="adm-page-subtitle" style="margin:4px 0 0 0; color:#64748B; font-size:0.82rem;">Manually balance and reconcile SKU inventory levels following physical warehouse cycle counts.</p>
                </div>
                <div class="adm-page-actions" style="display:flex; gap:8px;">
                    <a href="/admin/inventory/" class="dt-btn dt-btn-pale" style="text-decoration:none; height:32px; font-size:12px; font-weight:700; display:inline-flex; align-items:center; gap:6px;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
                        <span>Inventory Depot</span>
                    </a>
                </div>
            </div>

            <!-- Submodule Navigation -->
            <?php include_once __DIR__ . '/components/nav.php'; ?>

            <!-- Adjustment Entry Form Card -->
            <div class="adm-card" style="max-width:800px;">
                <div class="adm-card-head" style="display:flex; justify-content:space-between; align-items:center;">
                    <h3 class="adm-card-title"><span style="display:inline-flex; align-items:center; gap:6px;"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect><path d="M9 14l2 2 4-4"></path></svg>Physical Stock Audit Form</span></h3>
                    <span class="adm-badge" style="background:#FAF5E8; color:#8A681F; border:1px solid #D4AF37; font-weight:800; font-size:11.5px;">Direct DB Reconciliation</span>
                </div>
                <form id="stockAdjustmentForm" onsubmit="handleStockAdjustment(event)" style="padding:18px 20px;">
                    <div class="dt-stock-grid">
                        <div class="adm-form-group">
                            <label class="adm-form-label" style="font-weight:700; font-size:0.75rem; color:#181512; margin-bottom:4px; display:block;">Select Saree SKU / Product *</label>
                            <select id="adjustProductSelect" class="adm-form-select" required style="width:100%; height:38px; border:1.5px solid #EAE5D9; border-radius:8px; font-weight:600; padding:0 10px;">
                                <?php foreach ($products as $p): ?>
                                    <option value="<?= $p['id'] ?>" data-sku="<?= htmlspecialchars($p['sku'] ?? '') ?>" data-title="<?= htmlspecialchars($p['title'] ?? '') ?>">
                                        <?= htmlspecialchars($p['sku'] ?? 'SKU') ?> — <?= htmlspecialchars($p['title'] ?? 'Product') ?> (Avail: <?= $p['stock_qty'] ?? 0 ?>)
                                    </option>
                                <?php endforeach; ?>
                            </select>
                        </div>
                        <div class="adm-form-group">
                            <label class="adm-form-label" style="font-weight:700; font-size:0.75rem; color:#181512; margin-bottom:4px; display:block;">Select Variant / Colorway</label>
                            <select id="adjustVariantSelect" class="adm-form-select" style="width:100%; height:38px; border:1.5px solid #EAE5D9; border-radius:8px; font-weight:600; padding:0 10px;">
                                <option value="">Parent SKU (No Variants)</option>
                            </select>
                        </div>
                        <div class="adm-form-group">
                            <label class="adm-form-label" style="font-weight:700; font-size:0.75rem; color:#181512; margin-bottom:4px; display:block;">Adjustment Quantity (+ or -) *</label>
                            <input type="number" id="adjustQty" class="adm-form-input" value="" placeholder="e.g. +5 or -3" required style="width:100%; height:38px; border:1.5px solid #EAE5D9; border-radius:8px; font-weight:700; padding:0 12px; box-sizing:border-box;">
                        </div>
                        <div class="adm-form-group">
                            <label class="adm-form-label" style="font-weight:700; font-size:0.75rem; color:#181512; margin-bottom:4px; display:block;">Warehouse Depot *</label>
                            <select id="adjustDepotSelect" class="adm-form-select" required style="width:100%; height:38px; border:1.5px solid #EAE5D9; border-radius:8px; font-weight:600; padding:0 10px;">
                                <option value="">-- Select Warehouse Depot --</option>
                                <option value="SURAT-RING-ROAD">Surat Central Handloom Depot (Ring Road)</option>
                                <option value="VARANASI-HUB">Varanasi Silk Sourcing Warehouse</option>
                                <option value="BHIWANDI-WEST">Bhiwandi Western Hub</option>
                            </select>
                        </div>
                        <div class="adm-form-group" style="grid-column:1 / -1;">
                            <label class="adm-form-label" style="font-weight:700; font-size:0.75rem; color:#181512; margin-bottom:4px; display:block;">Audit Reason / Observation Note *</label>
                            <input type="text" id="adjustReasonInput" class="adm-form-input" value="" placeholder="Describe physical count finding, damage, or bin reconciliation (min 5 chars)" minlength="5" required style="width:100%; height:38px; border:1.5px solid #EAE5D9; border-radius:8px; font-weight:600; padding:0 12px; box-sizing:border-box;">
                        </div>
                    </div>

                    <div style="margin-top:20px; display:flex; justify-content:flex-end; gap:10px;">
                        <a href="/admin/inventory/" class="dt-btn dt-btn-pale" style="text-decoration:none;">Cancel</a>
                        <button type="submit" id="adjustSubmitBtn" class="dt-btn dt-btn-gold" style="display:inline-flex; align-items:center; gap:6px;">
                            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#111827" stroke-width="2.8"><polyline points="20 6 9 17 4 12"></polyline></svg>
                            <span>Save &amp; Reconcile Stock</span>
                        </button>
                    </div>
                </form>
            </div>
        </main>
        <?php include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>

<script>
const dtAdjustVariantsMap = <?= json_encode(array_reduce($products, static function ($acc, $prod) {
    $pid = (int)($prod['id'] ?? 0);
    if ($pid > 0 && !empty($prod['variants']) && is_array($prod['variants'])) {
        $acc[$pid] = array_values(array_map(static fn($v) => [
            'id' => (int)($v['id'] ?? 0),
            'label' => trim((string)($v['color_name'] ?? $v['color'] ?? '') . ' / ' . (string)($v['size_name'] ?? $v['size'] ?? '')),
            'sku' => (string)($v['sku'] ?? ''),
            'stock_qty' => (int)($v['stock_qty'] ?? 0),
        ], $prod['variants']));
    }
    return $acc;
}, []), JSON_UNESCAPED_SLASHES) ?>;

function syncAdjustVariantOptions() {
    const prodSel = document.getElementById('adjustProductSelect');
    const varSel = document.getElementById('adjustVariantSelect');
    if (!prodSel || !varSel) return;
    const pid = String(prodSel.value || '');
    const list = dtAdjustVariantsMap[pid] || [];
    varSel.innerHTML = '';
    if (list.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'Parent SKU (No Variants Configured)';
        varSel.appendChild(opt);
    } else {
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = '-- Select Required Variant --';
        varSel.appendChild(placeholder);
        list.forEach((v) => {
            const opt = document.createElement('option');
            opt.value = String(v.id);
            opt.textContent = `${v.sku || ('#' + v.id)} — ${v.label || 'Variant'} (Avail: ${v.stock_qty})`;
            varSel.appendChild(opt);
        });
    }
}
document.addEventListener('DOMContentLoaded', () => {
    syncAdjustVariantOptions();
    const ps = document.getElementById('adjustProductSelect');
    if (ps) ps.addEventListener('change', syncAdjustVariantOptions);
});

let dtAdjustSubmitting = false;
let dtAdjustAttemptIdem = '';
function nextAdjustIdempotencyKey() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `ADJ-${crypto.randomUUID()}`;
    }
    return `ADJ-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function handleStockAdjustment(e) {
    e.preventDefault();
    if (dtAdjustSubmitting) return;
    const select = document.getElementById('adjustProductSelect');
    const id = select ? select.value : '';
    const selectedOpt = select ? select.options[select.selectedIndex] : null;
    const title = selectedOpt ? (selectedOpt.getAttribute('data-title') || 'Product') : 'Product';
    const variantsForSku = dtAdjustVariantsMap[String(id)] || [];
    const varSel = document.getElementById('adjustVariantSelect');
    const variantId = varSel ? varSel.value.trim() : '';
    if (variantsForSku.length > 0 && !variantId) {
        if (typeof window.showToast === 'function') {
            window.showToast('Please select the exact product variant being reconciled.', 'error');
        }
        return;
    }

    const rawQty = document.getElementById('adjustQty').value;
    const qty = Number(rawQty);
    if (!Number.isInteger(qty) || qty === 0) {
        if (typeof window.showToast === 'function') {
            window.showToast('Please enter a non-zero integer adjustment quantity.', 'error');
        }
        return;
    }
    const depot = document.getElementById('adjustDepotSelect').value.trim();
    const reason = document.getElementById('adjustReasonInput').value.trim();
    if (!depot || reason.length < 5) {
        if (typeof window.showToast === 'function') {
            window.showToast('Warehouse depot and an audit reason (min 5 chars) are required.', 'error');
        }
        return;
    }
    if (!dtAdjustAttemptIdem) {
        dtAdjustAttemptIdem = nextAdjustIdempotencyKey();
    }

    const csrfToken = (typeof window.getCsrfToken === 'function' ? window.getCsrfToken() : '') || (document.querySelector('meta[name="csrf-token"]')?.content || '');
    const params = new URLSearchParams();
    params.append('action', 'adjust_stock');
    params.append('id', id);
    if (variantId) params.append('variant_id', variantId);
    params.append('adjustment', String(qty));
    params.append('reason', `${reason} [${depot}]`);
    params.append('depot', depot);
    params.append('movement_type', 'adjustment');
    params.append('idempotency_key', dtAdjustAttemptIdem);
    if (csrfToken) params.append('csrf_token', csrfToken);

    const btn = document.getElementById('adjustSubmitBtn');
    dtAdjustSubmitting = true;
    if (btn) btn.disabled = true;

    const headers = csrfToken ? { 'X-CSRF-Token': csrfToken } : {};
    const fetcher = window.dtAdminFetch || fetch;
    fetcher('/api/products.php', { method: 'POST', headers, body: params, credentials: 'same-origin' })
        .then(async res => {
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data || !data.success) {
                throw new Error((data && data.message) || `Failed to save stock reconciliation (HTTP ${res.status}).`);
            }
            dtAdjustAttemptIdem = '';
            if (typeof window.showToast === 'function') {
                window.showToast(`Stock reconciled (${qty > 0 ? '+' : ''}${qty} pcs) for "${title}" in inventory ledger.`);
            }
            setTimeout(() => {
                window.location.href = '/admin/inventory/ledger.php';
            }, 600);
        })
        .catch(err => {
            if (typeof window.showToast === 'function') {
                window.showToast(err && err.message ? err.message : 'Network error reconciling stock.', 'error');
            }
        })
        .finally(() => {
            dtAdjustSubmitting = false;
            if (btn) btn.disabled = false;
        });
}
</script>
<script src="/admin/assets/js/admin.js?v=<?php echo time(); ?>"></script>
</body>
</html>

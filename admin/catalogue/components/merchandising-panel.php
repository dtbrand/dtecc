<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * merchandising-panel.php — Live Visual Merchandising, Product Pinning & Sorting Rules Component
 * DT Brand's & Jai Hanuman Tex
 */
require_once dirname(__DIR__, 3) . '/src/ProductCatalog.php';
$merchCats = \DTBrand\ProductCatalog::getCategories();
$merchProds = array_slice(\DTBrand\ProductCatalog::getAll(true), 0, 12);
$display_cat_name = isset($cat_name) && !empty($cat_name) ? $cat_name : (!empty($merchCats[0]['name']) ? (string)$merchCats[0]['name'] : 'All Categories');
?>
<div class="dt-cat-card">
    <div class="dt-cat-card-header">
        <h3 class="dt-cat-card-title">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="#8A681F" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
            <span id="merchHeaderTitle">Visual Merchandising: <?php echo htmlspecialchars($display_cat_name); ?> (Position Priority)</span>
        </h3>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
            <select id="merchCategorySelect" class="wp-select dt-toolbar-select" onchange="if(window.DT_CATALOGUE && window.DT_CATALOGUE.filterMerchByCategory) { window.DT_CATALOGUE.filterMerchByCategory(this); } else if(this.value) { window.location.href = '/admin/catalogue/categories/view.php?id=' + this.value; }" style="height:28px; font-size:11.5px; max-width:220px;">
                <option value="all" <?= ($display_cat_name === 'All Categories') ? 'selected' : '' ?>>All Catalog Categories</option>
                <?php if (!empty($merchCats)): ?>
                    <?php foreach ($merchCats as $mc): ?>
                        <?php $mcName = (string)($mc['name'] ?? ''); $mcId = (int)($mc['id'] ?? 0); $mcCnt = (int)($mc['products_count'] ?? 0); ?>
                        <option value="<?= $mcId ?>" data-cat-name="<?= htmlspecialchars($mcName) ?>" <?= ($display_cat_name === $mcName) ? 'selected' : '' ?>><?= htmlspecialchars($mcName) ?> (<?= $mcCnt ?> SKUs)</option>
                    <?php endforeach; ?>
                <?php endif; ?>
            </select>
            <button type="button" id="merchSaveBtn" class="dt-btn-action-sm gold" onclick="window.dtSaveMerchandising(document.getElementById('merchCategorySelect')?.selectedOptions?.[0]?.dataset?.catName || '<?php echo htmlspecialchars(addslashes($display_cat_name), ENT_QUOTES, 'UTF-8'); ?>')" style="height:28px; padding:0 12px; font-size:11px;">Save Merchandising</button>
        </div>
    </div>
<script>
window.dtSaveMerchandising = function(catName) {
    var items = Array.from(document.querySelectorAll('#dtMerchGrid .dt-merch-item')).map(function(card, idx) {
        var posSel = card.querySelector('.dt-merch-pos-select');
        return {
            id: Number(card.dataset.productId || 0) || card.id,
            title: (card.querySelector('strong')?.textContent || '').trim(),
            position: posSel ? Number(posSel.value) : (idx + 1),
            pinned: card.classList.contains('is-pinned'),
            hidden: card.classList.contains('is-hidden')
        };
    });
    var csrf = window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
    var headers = { 'Content-Type': 'application/json' };
    if (csrf) headers['X-CSRF-Token'] = csrf;
    fetch('/api/content.php', {
        method: 'POST',
        credentials: 'same-origin',
        headers: headers,
        body: JSON.stringify({ action: 'save_merchandising', category: catName || 'default', items: items })
    })
    .then(async function(r) { return { ok: r.ok, status: r.status, res: await r.json().catch(function() { return {}; }) }; })
    .then(function(out) {
        if (!out.ok || !out.res || !out.res.success) {
            if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast((out.res && (out.res.message || out.res.error)) || 'Failed to save merchandising.');
            return;
        }
        if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast(out.res.message || 'Merchandising order saved!');
    })
    .catch(function() { if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast('Network error saving merchandising.'); });
};
</script>

    <div style="padding:16px;">
        <div class="dt-merch-grid" id="dtMerchGrid">
            <?php if (!empty($merchProds)): ?>
                <?php $mTotal = count($merchProds); foreach ($merchProds as $mIdx => $mp): ?>
                    <?php
                        $mId = (int)($mp['id'] ?? ($mIdx + 1));
                        $mTitle = (string)($mp['title'] ?? $mp['name'] ?? 'Product');
                        $mWs = (float)($mp['wholesale_price'] ?? 0);
                        $mImg = (string)($mp['primary_image'] ?? '/assets/images/product1.webp');
                        $mPos = $mIdx + 1;
                        $isPinned = !empty($mp['is_featured']);
                    ?>
                    <div class="dt-merch-item <?= $isPinned ? 'is-pinned' : '' ?>" id="merch-item-<?= $mId ?>" data-product-id="<?= $mId ?>">
                        <span class="dt-merch-rank-badge">#<?= $mPos ?><?= $isPinned ? ' PINNED' : '' ?></span>
                        <img src="<?= htmlspecialchars($mImg) ?>" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" class="dt-merch-img" alt="<?= htmlspecialchars($mTitle) ?>">
                        <strong style="font-size:12px; color:#181512; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"><?= htmlspecialchars($mTitle) ?></strong>
                        <div style="font-size:11px; color:#15803D; font-weight:700; margin:2px 0;">₹<?= number_format($mWs) ?> <small style="color:#64748b;">(Wholesale)</small></div>
                        <div class="dt-merch-ctrls">
                            <select class="dt-merch-pos-select" title="Display position">
                                <?php for ($posOpt = 1; $posOpt <= $mTotal; $posOpt++): ?>
                                    <option value="<?= $posOpt ?>" <?= $posOpt === $mPos ? 'selected' : '' ?>>Pos <?= $posOpt ?></option>
                                <?php endfor; ?>
                            </select>
                            <button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_MERCH.togglePin(this, 'merch-item-<?= $mId ?>', '<?= htmlspecialchars(addslashes($mTitle), ENT_QUOTES, 'UTF-8') ?>')" style="height:22px; padding:0 6px; font-size:10px;">
                                <span><?= $isPinned ? 'Pinned' : 'Pin' ?></span>
                            </button>
                            <button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_MERCH.toggleHide(this, 'merch-item-<?= $mId ?>', '<?= htmlspecialchars(addslashes($mTitle), ENT_QUOTES, 'UTF-8') ?>')" style="height:22px; padding:0 5px; font-size:10px;" title="Toggle visibility">
                                <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                            </button>
                        </div>
                    </div>
                <?php endforeach; ?>
            <?php else: ?>
                <div style="grid-column:1 / -1; text-align:center; padding:24px; color:#64748B;">No catalog products available to merchandise yet.</div>
            <?php endif; ?>
        </div>
    </div>
</div>

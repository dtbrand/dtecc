<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * category-card.php — Visual Category Card Component
 * DT Brand's & Jai Hanuman Tex
 */
?>
<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * category-card.php — Visual Category Card Component
 * DT Brand's & Jai Hanuman Tex
 */
require_once __DIR__ . '/../../../src/ProductCatalog.php';
require_once __DIR__ . '/../../../src/Database.php';

$cardCats = \DTBrand\ProductCatalog::getCategoriesWithDetails();
$subCounts = [];
try {
    foreach (\DTBrand\Database::query('SELECT category_id, COUNT(*) AS cnt FROM subcategories GROUP BY category_id') as $r) {
        $subCounts[(int)($r['category_id'] ?? 0)] = (int)($r['cnt'] ?? 0);
    }
} catch (\Throwable $e) {}
?>
<div class="dt-coll-grid" id="featuredCatGrid">
    <?php foreach (array_slice($cardCats, 0, 8) as $idx => $fc): ?>
        <?php
        $fcId = (int)($fc['id'] ?? ($idx + 1));
        $fcName = (string)($fc['name'] ?? 'Category');
        $fcImg = !empty($fc['image']) ? (string)$fc['image'] : ('/assets/images/product' . (($idx % 6) + 1) . '.png');
        $fcSkus = (int)($fc['products_count'] ?? 0);
        $fcSubs = (int)($subCounts[$fcId] ?? 0);
        $fcFeatured = !isset($fc['is_featured']) || !empty($fc['is_featured']);
        ?>
        <div class="dt-coll-card" data-cat-id="<?= $fcId ?>">
            <img src="<?= htmlspecialchars($fcImg) ?>" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" class="dt-coll-banner" alt="<?= htmlspecialchars($fcName) ?>">
            <div class="dt-coll-body">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                    <h4 style="margin:0 0 4px 0; font-size:13.5px; font-weight:800; color:#181512;"><?= htmlspecialchars($fcName) ?></h4>
                    <span class="dt-badge <?= $fcFeatured ? 'gold' : 'blue' ?>"><?= $fcFeatured ? 'Featured' : 'Standard' ?></span>
                </div>
                <p style="font-size:11px; color:#64748b; margin:0 0 10px 0;"><?= $fcSkus ?> Active SKUs • <?= $fcSubs ?> Subcategories</p>
                <div style="margin-top:auto; display:flex; gap:6px;">
                    <a href="/admin/catalogue/categories/view.php?id=<?= $fcId ?>" class="dt-btn-action-sm pale-gold" style="flex:1; height:26px; font-size:11px; justify-content:center; text-decoration:none;">View Details</a>
                    <a href="/admin/catalogue/categories/edit.php?id=<?= $fcId ?>" class="dt-btn-action-sm gold" style="flex:1; height:26px; font-size:11px; justify-content:center; text-decoration:none;">Edit</a>
                </div>
            </div>
        </div>
    <?php endforeach; ?>
</div>

<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * collection-table.php — Collections List Table Component
 * DT Brand's & Jai Hanuman Tex
 */
require_once __DIR__ . '/../../../src/Database.php';

$collectionsList = [];
try {
    $collectionsList = \DTBrand\Database::query('SELECT * FROM curated_collections ORDER BY display_order ASC, id ASC');
} catch (\Throwable $e) {
    $collectionsList = [];
}
$activeColCount = count(array_filter($collectionsList, function ($c) {
    return strtolower((string)($c['status'] ?? 'active')) === 'active';
}));
?>
<div class="dt-cat-card">
    <div class="dt-cat-card-header">
        <h3 class="dt-cat-card-title">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#8A681F" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
            <span id="collHeaderTitle">Curated Collections (<?= count($collectionsList) ?> Total • <?= $activeColCount ?> Active)</span>
        </h3>
        <div style="display:flex; gap:6px; align-items:center;">
            <a href="/admin/catalogue/collections/add.php" class="dt-btn-action-sm gold" style="height:28px; padding:0 12px; font-size:11px;">
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.8"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                <span>Add Collection</span>
            </a>
        </div>
    </div>

    <div class="dt-cat-table-wrap">
        <table class="dt-cat-table" id="collListTable">
            <thead>
                <tr>
                    <th style="width:30px; text-align:center;"><input type="checkbox" onchange="window.DT_CATALOGUE.toggleSelectAll(this, 'coll-row-chk')" style="cursor:pointer;"></th>
                    <th style="width:50px;">Banner</th>
                    <th>Collection Name</th>
                    <th>Slug</th>
                    <th>Assigned Products</th>
                    <th>Featured</th>
                    <th>Schedule</th>
                    <th>Status</th>
                    <th style="text-align:right;">Actions</th>
                </tr>
            </thead>
            <tbody>
                <?php if (empty($collectionsList)): ?>
                    <tr>
                        <td colspan="9" style="padding:24px; text-align:center; color:#64748B;">
                            No curated collections found in database. Click <strong>+ Add Collection</strong> to create your first curated assortment.
                        </td>
                    </tr>
                <?php else: ?>
                    <?php foreach ($collectionsList as $idx => $col): ?>
                        <?php
                        $cid = (int)($col['id'] ?? ($idx + 1));
                        $ctitle = (string)($col['title'] ?? 'Collection');
                        $cslug = (string)($col['slug'] ?? '');
                        $cdesc = (string)($col['tagline'] ?? $col['description'] ?? 'Curated Catalogue Line');
                        $cimg = !empty($col['image_url']) ? (string)$col['image_url'] : '/assets/images/no-image.svg';
                        $pids = json_decode((string)($col['product_ids_json'] ?? '[]'), true);
                        $skuCount = is_array($pids) ? count($pids) : 0;
                        $cfeatured = !empty($col['is_featured']);
                        $cstatus = strtolower((string)($col['status'] ?? 'active')) === 'active' ? 'active' : 'inactive';
                        $startD = (string)($col['start_date'] ?? '');
                        $endD = (string)($col['end_date'] ?? '');
                        $sched = ($startD !== '' || $endD !== '') ? trim($startD . ($endD !== '' ? ' – ' . $endD : ' onwards')) : 'All Season';
                        ?>
                        <tr id="coll-row-<?= $cid ?>" data-coll-id="<?= $cid ?>" data-status="<?= $cstatus ?>">
                            <td style="text-align:center;"><input type="checkbox" class="coll-row-chk" value="<?= $cid ?>"></td>
                            <td><img src="<?= htmlspecialchars($cimg) ?>" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" style="width:40px; height:28px; border-radius:3px; object-fit:cover; border:1px solid #e2e8f0;"></td>
                            <td>
                                <a href="/admin/catalogue/collections/view.php?id=<?= $cid ?>" style="font-weight:700; color:#181512; text-decoration:none; font-size:12.5px;"><?= htmlspecialchars($ctitle) ?></a>
                                <div style="font-size:11px; color:#64748b;"><?= htmlspecialchars($cdesc) ?></div>
                            </td>
                            <td><code style="font-size:11px; background:#f1f5f9; padding:2px 5px; border-radius:3px;"><?= htmlspecialchars($cslug) ?></code></td>
                            <td><strong><?= $skuCount ?> SKUs</strong></td>
                            <td><button type="button" class="dt-badge <?= $cfeatured ? 'gold' : 'blue' ?>" style="border:none; cursor:pointer;" onclick="window.DT_COLLECTIONS.toggleFeatured(this, <?= $cid ?>, '<?= htmlspecialchars(addslashes($ctitle), ENT_QUOTES, 'UTF-8') ?>')"><?= $cfeatured ? 'Featured' : 'Standard' ?></button></td>
                            <td><small style="color:#64748b;"><?= htmlspecialchars($sched) ?></small></td>
                            <td><span class="dt-badge <?= $cstatus === 'active' ? 'green' : 'red' ?>"><?= $cstatus === 'active' ? 'Active' : 'Inactive' ?></span></td>
                            <td style="text-align:right;">
                                <div style="display:inline-flex; gap:4px;">
                                    <a href="/admin/catalogue/collections/view.php?id=<?= $cid ?>" class="dt-btn-action-sm pale-gold" style="height:24px; padding:0 8px; font-size:11px;">View</a>
                                    <a href="/admin/catalogue/collections/edit.php?id=<?= $cid ?>" class="dt-btn-action-sm pale-gold" style="height:24px; padding:0 8px; font-size:11px;">Edit</a>
                                    <button type="button" class="dt-btn-action-sm danger" onclick="window.DT_CATALOGUE.deleteRow('coll-row-<?= $cid ?>', '<?= htmlspecialchars(addslashes($ctitle), ENT_QUOTES, 'UTF-8') ?>')" style="height:24px; padding:0 6px;" title="Delete Collection">
                                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                                    </button>
                                </div>
                            </td>
                        </tr>
                    <?php endforeach; ?>
                <?php endif; ?>
            </tbody>
        </table>
    </div>
</div>

<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * hierarchy-tree.php — Category Hierarchy Tree Component
 * DT Brand's & Jai Hanuman Tex
 */
require_once __DIR__ . '/../../../src/ProductCatalog.php';
require_once __DIR__ . '/../../../src/Database.php';

$treeCats = \DTBrand\ProductCatalog::getCategoriesWithDetails();
$treeSubsByCat = [];
try {
    $allSubsTree = \DTBrand\Database::query('SELECT * FROM subcategories ORDER BY display_order ASC, id ASC');
    foreach ($allSubsTree as $sc) {
        $cid = (int)($sc['category_id'] ?? 0);
        if (!isset($treeSubsByCat[$cid])) $treeSubsByCat[$cid] = [];
        $treeSubsByCat[$cid][] = $sc;
    }
} catch (\Throwable $e) {}
?>
<div class="dt-tree-container">
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; padding-bottom:10px; border-bottom:1px solid #e2e8f0; flex-wrap:wrap; gap:8px;">
        <div>
            <h3 style="font-size:14px; font-weight:800; color:#181512; margin:0;">Master Category Tree &amp; Taxonomy</h3>
            <p style="font-size:11.5px; color:#64748b; margin:2px 0 0 0;">Drag &amp; reorder parent and child categories. Real-time product counts linked.</p>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_HIERARCHY.expandAll()" style="height:26px; padding:0 10px; font-size:11px;">Expand All</button>
            <button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_HIERARCHY.collapseAll()" style="height:26px; padding:0 10px; font-size:11px;">Collapse All</button>
        </div>
    </div>

    <ul class="dt-tree-root" id="hierarchyTreeRoot">
        <?php foreach ($treeCats as $idx => $tc): ?>
            <?php
            $cid = (int)($tc['id'] ?? ($idx + 1));
            $cname = (string)($tc['name'] ?? 'Category');
            $cimg = !empty($tc['image']) ? (string)$tc['image'] : ('/assets/images/product' . (($idx % 6) + 1) . '.png');
            $cskus = (int)($tc['products_count'] ?? 0);
            $cactive = strtolower((string)($tc['status'] ?? 'active')) === 'active';
            $cfeat = !empty($tc['is_featured']);
            $childSubs = $treeSubsByCat[$cid] ?? [];
            $nodeDomId = 'node-cat-' . $cid;
            $childBoxId = 'children-cat-' . $cid;
            ?>
            <li class="dt-tree-node" id="<?= $nodeDomId ?>" data-cat-id="<?= $cid ?>" style="<?= $idx > 0 ? 'margin-top:10px;' : '' ?>">
                <div class="dt-tree-item level-0">
                    <div class="dt-tree-left" style="display:flex; align-items:center; gap:10px;">
                        <span class="dt-tree-drag-handle" title="Drag to reorder with mouse">
                            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="9" cy="6" r="1.5"></circle><circle cx="15" cy="6" r="1.5"></circle><circle cx="9" cy="12" r="1.5"></circle><circle cx="15" cy="12" r="1.5"></circle><circle cx="9" cy="18" r="1.5"></circle><circle cx="15" cy="18" r="1.5"></circle></svg>
                        </span>
                        <button type="button" class="dt-tree-toggle" onclick="window.DT_HIERARCHY.toggleNode(this, '<?= $childBoxId ?>')">−</button>
                        <img src="<?= htmlspecialchars($cimg) ?>" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" style="width:26px; height:26px; border-radius:4px; object-fit:cover;">
                        <div>
                            <a href="/admin/catalogue/categories/view.php?id=<?= $cid ?>" style="color:#181512; text-decoration:none; font-size:12.5px; font-weight:700;"><?= htmlspecialchars($cname) ?></a>
                            <?php if ($cfeat): ?><span class="dt-badge gold" style="font-size:9.5px; margin-left:6px;">Featured</span><?php endif; ?>
                        </div>
                    </div>
                    <div class="dt-tree-actions" style="display:flex; align-items:center; gap:8px;">
                        <span class="dt-badge green"><?= $cskus ?> SKUs</span>
                        <span class="dt-badge <?= $cactive ? 'blue' : 'red' ?>"><?= $cactive ? 'Active' : 'Inactive' ?></span>
                        <button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_HIERARCHY.moveUp('<?= $nodeDomId ?>')" title="Move Up" style="height:24px; padding:0 6px;">
                            <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"></polyline></svg>
                        </button>
                        <button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_HIERARCHY.moveDown('<?= $nodeDomId ?>')" title="Move Down" style="height:24px; padding:0 6px;">
                            <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
                        </button>
                        <a href="/admin/catalogue/categories/edit.php?id=<?= $cid ?>" class="dt-btn-action-sm pale-gold" style="height:24px; padding:0 8px; font-size:11px;">Edit</a>
                    </div>
                </div>

                <?php if (!empty($childSubs)): ?>
                    <ul class="dt-tree-children" id="<?= $childBoxId ?>">
                        <?php foreach ($childSubs as $sub): ?>
                            <?php
                            $sid = (int)($sub['id'] ?? 0);
                            $sname = (string)($sub['name'] ?? 'Subcategory');
                            $simg = !empty($sub['image']) ? (string)$sub['image'] : $cimg;
                            $snodeId = 'node-subcat-' . $sid;
                            ?>
                            <li class="dt-tree-node" id="<?= $snodeId ?>" data-subcat-id="<?= $sid ?>" data-cat-id="<?= $cid ?>">
                                <div class="dt-tree-item level-1">
                                    <div class="dt-tree-left" style="display:flex; align-items:center; gap:8px;">
                                        <span class="dt-tree-drag-handle" title="Drag to reorder with mouse">
                                            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="9" cy="6" r="1.5"></circle><circle cx="15" cy="6" r="1.5"></circle><circle cx="9" cy="12" r="1.5"></circle><circle cx="15" cy="12" r="1.5"></circle><circle cx="9" cy="18" r="1.5"></circle><circle cx="15" cy="18" r="1.5"></circle></svg>
                                        </span>
                                        <img src="<?= htmlspecialchars($simg) ?>" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" style="width:22px; height:22px; border-radius:3px; object-fit:cover;">
                                        <span style="font-weight:600; font-size:12px;"><?= htmlspecialchars($sname) ?></span>
                                    </div>
                                    <div class="dt-tree-actions" style="display:flex; align-items:center; gap:6px;">
                                        <button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_HIERARCHY.moveUp('<?= $snodeId ?>')" title="Move Up" style="height:22px; padding:0 5px;">
                                            <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"></polyline></svg>
                                        </button>
                                        <button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_HIERARCHY.moveDown('<?= $snodeId ?>')" title="Move Down" style="height:22px; padding:0 5px;">
                                            <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
                                        </button>
                                        <a href="/admin/catalogue/subcategories/edit.php?id=<?= $sid ?>" class="dt-btn-action-sm pale-gold" style="height:22px; padding:0 6px; font-size:10.5px;">Edit</a>
                                    </div>
                                </div>
                            </li>
                        <?php endforeach; ?>
                    </ul>
                <?php endif; ?>
            </li>
        <?php endforeach; ?>
    </ul>
</div>

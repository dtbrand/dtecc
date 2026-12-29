<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * subcategories/edit.php — Edit Subcategory
 * DT Brand's & Jai Hanuman Tex
 */
$page_title = "Edit Subcategory";
$active_nav = "catalogue";
$active_subnav = "subcategories";
require_once __DIR__ . '/../../../src/Database.php';

use DTBrand\Database;

$is_subcategory_form = true;
$subcat_id = isset($_GET['id']) ? intval($_GET['id']) : 0;
$dbSub = null;
if ($subcat_id > 0) {
    try {
        $dbSub = Database::fetchOne(
            'SELECT s.*, c.name AS parent_name FROM subcategories s LEFT JOIN categories c ON s.category_id = c.id WHERE s.id = ? LIMIT 1',
            [$subcat_id]
        );
    } catch (\Throwable $e) {
        $dbSub = null;
    }
}
$category_data = [
    'id' => $dbSub ? (int)$dbSub['id'] : $subcat_id,
    'name' => $dbSub ? (string)$dbSub['name'] : '',
    'slug' => $dbSub ? (string)($dbSub['slug'] ?? '') : '',
    'parent' => $dbSub ? (string)($dbSub['parent_name'] ?? '') : '',
    'parent_id' => $dbSub ? (int)($dbSub['category_id'] ?? 0) : 0,
    'desc' => $dbSub ? (string)($dbSub['description'] ?? '') : '',
    'short_desc' => '',
    'image' => $dbSub && !empty($dbSub['image']) ? (string)$dbSub['image'] : '/assets/images/no-image.svg',
    'banner' => $dbSub && !empty($dbSub['banner_image']) ? (string)$dbSub['banner_image'] : '/assets/images/product2.webp',
    'display_style' => $dbSub && !empty($dbSub['display_style']) ? (string)$dbSub['display_style'] : 'grid',
    'active' => (!$dbSub || strtolower((string)($dbSub['status'] ?? 'active')) === 'active') ? 1 : 0,
    'featured' => ($dbSub && !empty($dbSub['is_featured'])) ? 1 : 0,
    'show_menu' => 1,
    'show_home' => 0,
    'show_search' => 1,
    'show_filters' => 1
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Edit Subcategory — DT Brand's Catalogue</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/products/assets/css/wordpress-style.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/catalogue/assets/css/catalogue.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/catalogue/assets/css/categories.css?v=<?php echo time(); ?>">
</head>
<body>
<div class="adm-layout">
    <?php include_once __DIR__ . '/../../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../../includes/adminheader.php'; ?>
        <main class="adm-content" style="padding: 14px 18px; width: 100%; max-width: 100%; box-sizing: border-box;">

            <div class="wp-heading-wrap" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                <div>
                    <h1 class="wp-heading-inline" style="font-size:20px; font-weight:800; color:#181512; margin:0;">Edit Subcategory: <?php echo htmlspecialchars($category_data['name']); ?></h1>
                    <p style="font-size:12px; color:#64748b; margin:2px 0 0 0;">Parent Category: <strong><?php echo htmlspecialchars($category_data['parent']); ?></strong></p>
                </div>
            </div>

            <?php include_once __DIR__ . '/../components/category-form.php'; ?>

        </main>
        <?php include_once __DIR__ . '/../../includes/adminfooter.php'; ?>
    </div>
</div>

<script src="/admin/catalogue/assets/js/catalogue.js?v=<?php echo time(); ?>"></script>
<script src="/admin/catalogue/assets/js/categories.js?v=<?php echo time(); ?>"></script>
</body>
</html>

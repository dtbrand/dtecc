<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * collections/edit.php — Edit Collection
 * DT Brand's & Jai Hanuman Tex
 */
$page_title = "Edit Collection";
$active_nav = "catalogue";
$active_subnav = "collections";
require_once __DIR__ . '/../../../src/Database.php';

$coll_id = isset($_GET['id']) ? intval($_GET['id']) : 0;
$dbColl = null;
if ($coll_id > 0) {
    try {
        $dbColl = \DTBrand\Database::fetchOne('SELECT * FROM curated_collections WHERE id = ? LIMIT 1', [$coll_id]);
    } catch (\Throwable $e) {
        $dbColl = null;
    }
}
if (!$dbColl) {
    try {
        $dbColl = \DTBrand\Database::fetchOne('SELECT * FROM curated_collections ORDER BY id ASC LIMIT 1');
    } catch (\Throwable $e) {
        $dbColl = null;
    }
}

$collection = $dbColl ? [
    'id' => (int)$dbColl['id'],
    'title' => (string)($dbColl['title'] ?? ''),
    'slug' => (string)($dbColl['slug'] ?? ''),
    'desc' => (string)($dbColl['description'] ?? ''),
    'tagline' => (string)($dbColl['tagline'] ?? ''),
    'image_url' => (string)($dbColl['image_url'] ?? '/assets/images/product1.webp'),
    'product_ids_json' => (string)($dbColl['product_ids_json'] ?? '[]'),
    'start_date' => (string)($dbColl['start_date'] ?? ''),
    'end_date' => (string)($dbColl['end_date'] ?? ''),
    'active' => strtolower((string)($dbColl['status'] ?? 'active')) === 'active' ? 1 : 0,
    'featured' => !empty($dbColl['is_featured']) ? 1 : 0,
] : [
    'id' => $coll_id,
    'title' => '',
    'slug' => '',
    'desc' => '',
    'tagline' => '',
    'image_url' => '/assets/images/product1.webp',
    'product_ids_json' => '[]',
    'start_date' => '',
    'end_date' => '',
    'active' => 1,
    'featured' => 0,
];
$coll_id = (int)$collection['id'];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Edit Collection: <?php echo htmlspecialchars($collection['title']); ?> — DT Brand's</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/products/assets/css/wordpress-style.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/catalogue/assets/css/catalogue.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/catalogue/assets/css/categories.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/catalogue/assets/css/collections.css?v=<?php echo time(); ?>">
</head>
<body>
<div class="adm-layout">
    <?php include_once __DIR__ . '/../../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../../includes/adminheader.php'; ?>
        <main class="adm-content" style="padding: 14px 18px; width: 100%; max-width: 100%; box-sizing: border-box;">

            <div class="wp-heading-wrap" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                <div>
                    <h1 class="wp-heading-inline" style="font-size:20px; font-weight:800; color:#181512; margin:0;">Edit Collection: <?php echo htmlspecialchars($collection['title']); ?></h1>
                    <p style="font-size:12px; color:#64748b; margin:2px 0 0 0;">Manage products and promotional schedule for this curated collection.</p>
                </div>
                <div style="display:flex; gap:6px;">
                    <a href="/admin/catalogue/collections/view.php?id=<?php echo $coll_id; ?>" class="dt-btn-action-sm pale-gold" style="height:30px; padding:0 12px; font-size:11.5px;">View Live</a>
                    <a href="/admin/catalogue/collections/" class="dt-btn-action-sm pale-gold" style="height:30px; padding:0 10px; font-size:11.5px;">Back to Collections</a>
                </div>
            </div>

            <?php include_once __DIR__ . '/../components/collection-form.php'; ?>

        </main>
        <?php include_once __DIR__ . '/../../includes/adminfooter.php'; ?>
    </div>
</div>

<script src="/admin/catalogue/assets/js/catalogue.js?v=<?php echo time(); ?>"></script>
<script src="/admin/catalogue/assets/js/categories.js?v=<?php echo time(); ?>"></script>
<script src="/admin/catalogue/assets/js/collections.js?v=<?php echo time(); ?>"></script>
</body>
</html>

<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * collections/view.php — View Collection Details with Master Styles
 * DT Brand's & Jai Hanuman Tex
 */
$page_title = "Collection View";
$active_nav = "catalogue";
$active_subnav = "collections";
require_once __DIR__ . '/../../../src/Database.php';
use DTBrand\Database;

$coll_id = isset($_GET['id']) ? intval($_GET['id']) : 0;
$coll = null;
$pdoCol = Database::getConnection();
if ($pdoCol !== null && !Database::isMockMode() && $coll_id > 0) {
    try {
        $rows = Database::query('SELECT * FROM curated_collections WHERE id = ? LIMIT 1', [$coll_id]);
        if (!empty($rows)) {
            $row = $rows[0];
            $pids = json_decode((string)($row['product_ids_json'] ?? '[]'), true);
            $pidInts = is_array($pids) ? array_values(array_filter(array_map('intval', $pids))) : [];
            $valSum = 0;
            if (!empty($pidInts)) {
                $ph = implode(',', array_fill(0, count($pidInts), '?'));
                $pRows = Database::query("SELECT wholesale_price, stock_qty FROM products WHERE id IN ($ph)", $pidInts);
                foreach ($pRows as $pr) {
                    $valSum += ((int)($pr['stock_qty'] ?? 0) * (float)($pr['wholesale_price'] ?? 0));
                }
            }
            $valTxt = $valSum >= 100000 ? ('₹' . number_format($valSum / 100000, 2) . ' L') : ('₹' . number_format($valSum));
            $startD = (string)($row['start_date'] ?? '');
            $endD = (string)($row['end_date'] ?? '');
            $sched = ($startD !== '' || $endD !== '') ? trim($startD . ($endD !== '' ? ' – ' . $endD : ' onwards')) : ucfirst((string)($row['status'] ?? 'active'));
            $coll = [
                'title' => (string)($row['title'] ?? 'Collection'),
                'slug' => (string)($row['slug'] ?? ''),
                'skus' => count($pidInts) . ' SKUs',
                'schedule' => $sched,
                'status_sub' => (string)($row['description'] ?? 'Curated Catalogue Line'),
                'valuation' => $valTxt,
                'views' => '—',
                'growth' => 'view tracking not wired',
                'image' => (string)($row['image_url'] ?? '/assets/images/product1.webp'),
            ];
        }
    } catch (\Throwable $e) {}
}
if ($coll === null) {
    $coll = [
        'title' => 'Curated Collection #' . $coll_id,
        'slug' => '',
        'skus' => '0 SKUs',
        'schedule' => 'All Season',
        'status_sub' => 'No active curated collection matched',
        'valuation' => '₹0',
        'views' => '—',
        'growth' => 'view tracking not wired',
        'image' => '/assets/images/product1.webp',
    ];
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Collection Details: <?php echo htmlspecialchars($coll['title']); ?> — DT Brand's</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/products/assets/css/wordpress-style.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/catalogue/assets/css/catalogue.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/catalogue/assets/css/collections.css?v=<?php echo time(); ?>">
    <link rel="stylesheet" href="/admin/catalogue/assets/css/merchandising.css?v=<?php echo time(); ?>">
</head>
<body>
<div class="adm-layout">
    <?php include_once __DIR__ . '/../../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../../includes/adminheader.php'; ?>
        <main class="adm-content" style="padding: 14px 18px; width: 100%; max-width: 100%; box-sizing: border-box;">

            <div class="wp-heading-wrap" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                <div style="display:flex; align-items:center; gap:12px;">
                    <img src="<?php echo htmlspecialchars($coll['image']); ?>" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" style="width:48px; height:48px; border-radius:6px; object-fit:cover; border:1px solid #D4AF37;">
                    <div>
                        <h1 class="wp-heading-inline" style="font-size:20px; font-weight:800; color:#181512; margin:0;"><?php echo htmlspecialchars($coll['title']); ?></h1>
                        <div style="font-size:11.5px; color:#64748b; margin-top:2px;">
                            <?php echo htmlspecialchars($coll['skus']); ?> Assigned • <?php echo htmlspecialchars($coll['status_sub']); ?> •
                            Slug: <code>/collection/<?php echo htmlspecialchars($coll['slug']); ?></code>
                        </div>
                    </div>
                </div>
                <div style="display:flex; gap:6px;">
                    <a href="/admin/catalogue/collections/edit.php?id=<?php echo $coll_id; ?>" class="dt-btn-action-sm gold" style="height:30px; padding:0 12px; font-size:11.5px;">Edit Collection</a>
                    <a href="/admin/catalogue/collections/" class="dt-btn-action-sm pale-gold" style="height:30px; padding:0 10px; font-size:11.5px;">Back to Collections</a>
                </div>
            </div>

            <!-- Mini KPI Cards for Collection -->
            <div class="dt-cat-kpi-grid">
                <div class="dt-cat-kpi-card">
                    <div class="dt-cat-kpi-meta">
                        <div class="dt-cat-kpi-label">ASSIGNED PRODUCTS</div>
                        <div class="dt-cat-kpi-val"><?php echo htmlspecialchars($coll['skus']); ?></div>
                        <div class="dt-cat-kpi-sub" style="color:#15803D;">Ready Stock in Surat Depot</div>
                    </div>
                </div>
                <div class="dt-cat-kpi-card">
                    <div class="dt-cat-kpi-meta">
                        <div class="dt-cat-kpi-label">CAMPAIGN SCHEDULE</div>
                        <div class="dt-cat-kpi-val" style="font-size:13.5px; font-weight:800; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"><?php echo htmlspecialchars($coll['schedule']); ?></div>
                        <div class="dt-cat-kpi-sub" style="color:#1D4ED8;">Active Live Promotion</div>
                    </div>
                </div>
                <div class="dt-cat-kpi-card">
                    <div class="dt-cat-kpi-meta">
                        <div class="dt-cat-kpi-label">COLLECTION VALUATION</div>
                        <div class="dt-cat-kpi-val"><?php echo htmlspecialchars($coll['valuation']); ?></div>
                        <div class="dt-cat-kpi-sub" style="color:#8A681F;">Wholesale Lot Value</div>
                    </div>
                </div>
                <div class="dt-cat-kpi-card">
                    <div class="dt-cat-kpi-meta">
                        <div class="dt-cat-kpi-label">PAGE VIEWS (30 DAYS)</div>
                        <div class="dt-cat-kpi-val"><?php echo htmlspecialchars($coll['views']); ?></div>
                        <div class="dt-cat-kpi-sub" style="color:#15803D;">▲ <?php echo htmlspecialchars($coll['growth']); ?></div>
                    </div>
                </div>
            </div>

            <!-- Linked Merchandising Section -->
            <?php
            $cat_name = $coll['title'];
            include_once __DIR__ . '/../components/merchandising-panel.php';
            ?>

            <!-- SEO Preview Section -->
            <?php
            $cat = [
                'name' => $coll['title'],
                'slug' => $coll['slug']
            ];
            include_once __DIR__ . '/../components/seo-panel.php';
            ?>

        </main>
        <?php include_once __DIR__ . '/../../includes/adminfooter.php'; ?>
    </div>
</div>

<script src="/admin/catalogue/assets/js/catalogue.js?v=<?php echo time(); ?>"></script>
<script src="/admin/catalogue/assets/js/collections.js?v=<?php echo time(); ?>"></script>
</body>
</html>

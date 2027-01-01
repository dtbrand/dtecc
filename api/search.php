<?php
/**
 * api/search.php — Live High-Speed Predictive Autocomplete & Faceted Search API
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/../src/Auth.php';

use DTBrand\Database;
use DTBrand\ProductCatalog;
use DTBrand\Auth;

Auth::initSession();
$authContext = Auth::resolveVerifiedUserRole();
$currentUser = $authContext['user'];
$userRole = $authContext['role'];

$q = trim($_GET['q'] ?? ($_GET['query'] ?? ($_GET['search'] ?? '')));
$category = trim($_GET['category'] ?? ($_GET['cat'] ?? ''));

$results = [
    'query' => $q,
    'total' => 0,
    'categories' => [],
    'products' => [],
    'suggestions' => []
];

// 1. Fetch matching categories
$pdo = Database::getConnection();
if ($pdo !== null && !Database::isMockMode()) {
    try {
        if (!empty($q)) {
            $catStmt = $pdo->prepare("SELECT id, name, slug, image, products_count FROM categories WHERE name LIKE ? OR description LIKE ? LIMIT 5");
            $catStmt->execute(["%$q%", "%$q%"]);
            $results['categories'] = $catStmt->fetchAll(\PDO::FETCH_ASSOC);
        } else {
            $catStmt = $pdo->query("SELECT id, name, slug, image, products_count FROM categories ORDER BY display_order ASC LIMIT 6");
            $results['categories'] = $catStmt->fetchAll(\PDO::FETCH_ASSOC);
        }
    } catch (\Exception $e) {}
}

// 2. Fetch matching products or trending products if q is empty
$all = ProductCatalog::getForRole($userRole);
$matchedProducts = [];

$searchTokens = [];
if (!empty($q)) {
    $normalizedQ = strtolower($q);
    $normalizedQ = str_replace(['sarees', 'lehengas', 'gowns', 'kurtis'], ['saree', 'lehenga', 'gown', 'kurti'], $normalizedQ);
    $searchTokens = array_values(array_filter(preg_split('/[\s,\-\+]+/', $normalizedQ), fn($t) => strlen($t) > 0));
}

foreach ($all as $p) {
    if (!empty($category) && strtolower($category) !== 'all') {
        $pCat = strtolower($p['category'] ?? ($p['category_name'] ?? ''));
        $targetCat = strtolower($category);
        $targetCat = str_replace(['sarees', 'lehengas', 'gowns', 'kurtis'], ['saree', 'lehenga', 'gown', 'kurti'], $targetCat);
        if ($pCat !== $targetCat && strpos($pCat, $targetCat) === false && strpos($targetCat, $pCat) === false) {
            continue;
        }
    }

    if (!empty($searchTokens)) {
        $pTitle = strtolower($p['title'] ?? ($p['name'] ?? ''));
        $pSku = strtolower($p['sku'] ?? '');
        $pCat = strtolower($p['category'] ?? ($p['category_name'] ?? ''));
        $pSub = strtolower($p['sub_category'] ?? ($p['subcategory'] ?? ''));
        $pFabric = strtolower($p['fabric'] ?? '');
        $pColor = strtolower($p['color'] ?? '');
        $pDesc = strtolower($p['description'] ?? '');

        // Build comprehensive search corpus including synonyms like banarasi <-> varanasi, silk, zari, katan, kadwa
        $corpus = "{$pTitle} {$pSku} {$pCat} {$pSub} {$pFabric} {$pColor} {$pDesc}";
        if (strpos($corpus, 'varanasi') !== false || strpos($corpus, 'kadwa') !== false || strpos($corpus, 'katan') !== false) {
            $corpus .= ' banarasi banaras';
        }
        if (strpos($corpus, 'kanjivaram') !== false || strpos($corpus, 'brocade') !== false) {
            $corpus .= ' kanchipuram zari silk';
        }
        if (strpos($corpus, 'paithani') !== false) {
            $corpus .= ' yeola silk maharashtra';
        }

        // Token match: check how many tokens match
        $matchedCount = 0;
        foreach ($searchTokens as $token) {
            $tokenBase = (strlen($token) > 3 && substr($token, -1) === 's') ? substr($token, 0, -1) : $token;
            if (strpos($corpus, $token) !== false || strpos($corpus, $tokenBase) !== false) {
                $matchedCount++;
            }
        }

        $minRequired = count($searchTokens) === 1 ? 1 : max(1, (int)ceil(count($searchTokens) * 0.5));
        if ($matchedCount < $minRequired) {
            continue;
        }
    }

    $pName = (string)($p['title'] ?? ($p['name'] ?? ''));
    $pPrice = (float)($p['effective_price'] ?? ($p['price'] ?? 0));
    $rawOldPrice = $p['base_price'] ?? ($p['old_price'] ?? ($p['mrp'] ?? null));
    $pOldPrice = ($rawOldPrice !== null && is_numeric($rawOldPrice)) ? (float)$rawOldPrice : 0.0;
    $pDiscPct = ($pOldPrice > $pPrice && $pOldPrice > 0) ? (int)round((($pOldPrice - $pPrice) / $pOldPrice) * 100) : 0;
    $pImg = !empty($p['image']) ? $p['image'] : (!empty($p['images'][0]) ? $p['images'][0] : '/assets/images/no-image.svg');

    $isTradeUser = in_array($userRole, ['admin', 'wholesale'], true);
    $wsPrice = ($isTradeUser && isset($p['wholesale_price'])) ? (float)$p['wholesale_price'] : null;
    $pRating = (isset($p['rating']) && is_numeric($p['rating'])) ? (float)$p['rating'] : null;
    $pStockQty = (array_key_exists('stock_qty', $p) && $p['stock_qty'] !== null && is_numeric($p['stock_qty']))
        ? (int)$p['stock_qty']
        : null;
    $pInStock = array_key_exists('in_stock', $p)
        ? (bool)$p['in_stock']
        : ($pStockQty !== null ? $pStockQty > 0 : null);

    $matchedProducts[] = [
        'id' => (int)$p['id'],
        'sku' => (string)($p['sku'] ?? ''),
        'title' => $pName,
        'name' => $pName,
        'category' => (string)($p['category'] ?? ($p['category_name'] ?? '')),
        'sub_category' => (string)($p['sub_category'] ?? ($p['subcategory'] ?? '')),
        'fabric' => (string)($p['fabric'] ?? ''),
        'color' => (string)($p['color'] ?? ''),
        'price' => $pPrice,
        'old_price' => $pOldPrice,
        'discount_pct' => $pDiscPct,
        'wholesale_price' => $wsPrice,
        'image' => $pImg,
        'has_photo' => !empty($p['has_photo']) || !empty($p['image']),
        'badge' => (string)($p['badge'] ?? ''),
        'rating' => $pRating,
        'in_stock' => $pInStock,
        'stock_qty' => $userRole === 'admin' ? $pStockQty : null,
        'url' => '/product.php?id=' . (int)$p['id']
    ];
}

$results['products'] = array_slice($matchedProducts, 0, 15);
$results['total'] = count($matchedProducts);

// 3. Derive predictive & trending query suggestions truthfully from authorized catalog
$trendingTags = [];
foreach ($all as $p) {
    $t = trim((string)($p['title'] ?? ($p['name'] ?? '')));
    if ($t !== '' && !in_array($t, $trendingTags, true)) {
        $trendingTags[] = $t;
    }
    if (count($trendingTags) >= 10) {
        break;
    }
}
if (empty($trendingTags)) {
    foreach ($results['categories'] as $c) {
        $cn = trim((string)($c['name'] ?? ''));
        if ($cn !== '' && !in_array($cn, $trendingTags, true)) {
            $trendingTags[] = $cn;
        }
        if (count($trendingTags) >= 6) {
            break;
        }
    }
}

$suggestions = [];
if (!empty($q)) {
    foreach ($results['categories'] as $c) {
        $suggestions[] = $c['name'];
    }
    foreach ($matchedProducts as $p) {
        $suggestions[] = $p['title'];
        if (!empty($p['fabric']) && !in_array($p['fabric'] . ' Sarees', $suggestions)) {
            $suggestions[] = $p['fabric'] . ' Sarees';
        }
    }
    $results['suggestions'] = array_values(array_unique(array_slice($suggestions, 0, 8)));
} else {
    $results['suggestions'] = $trendingTags;
}
$results['trending'] = $trendingTags;

echo json_encode([
    'success' => true,
    'data' => $results,
    'results' => $results
], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
exit;

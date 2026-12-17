<?php
declare(strict_types=1);

/**
 * api/pricing.php — Pricing & Price History Audit REST API
 * Master Specification V2 — Section 40, 41, 42, 43
 *
 * DT Brand's & Jai Hanuman Tex
 *
 * STRICT SECURITY: Price History and internal cost data are strictly restricted
 * to authenticated administrators. Non-admin calls are immediately rejected (HTTP 401/403).
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/PriceHistoryManager.php';
require_once __DIR__ . '/../src/Money.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\PriceHistoryManager;
use DTBrand\Auth;

header('Content-Type: application/json; charset=utf-8');

try {
    Auth::initSession();

    $action = trim((string)($_REQUEST['action'] ?? 'history'));
    dt_api_require_permission('products', $action === 'record' ? 'edit' : 'view');
    if ($action === 'record') {
        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
            http_response_code(405);
            echo json_encode(['success' => false, 'error' => 'POST required.']);
            exit;
        }
        dt_api_require_csrf();
    }

    $manager = PriceHistoryManager::getInstance();
    if ($action === 'matrix' || $action === 'tiers') {
        $pdo = \DTBrand\Database::getConnection();
        if ($pdo === null || \DTBrand\Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'source_state' => 'UNAVAILABLE', 'error' => 'Database unavailable.'], JSON_PRETTY_PRINT);
            exit;
        }
        $cats = $pdo->query("SELECT * FROM categories WHERE status = 'active' ORDER BY display_order ASC")->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        $prods = $pdo->query('SELECT * FROM products ORDER BY id ASC')->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        $coupons = $pdo->query("SELECT * FROM coupons WHERE status = 'active' ORDER BY id DESC")->fetchAll(\PDO::FETCH_ASSOC) ?: [];

        $matrix = [];
        foreach ($cats as $cat) {
            $cName = (string)($cat['name'] ?? '');
            $cSlug = (string)($cat['slug'] ?? '');
            $cProds = array_values(array_filter($prods, static function ($p) use ($cName, $cSlug) {
                $pCat = strtolower((string)($p['category_name'] ?? ''));
                $pSlug = strtolower((string)($p['category_slug'] ?? ''));
                return ($cName !== '' && $pCat === strtolower($cName)) || ($cSlug !== '' && ($pSlug === strtolower($cSlug) || $pCat === strtolower($cSlug)));
            }));
            $cnt = count($cProds);
            $avgMrp = $cnt > 0 ? round(array_sum(array_map(static fn($p) => (float)($p['mrp'] ?? ($p['retail_price'] ?? 0)), $cProds)) / $cnt) : 0;
            $avgRetail = $cnt > 0 ? round(array_sum(array_map(static fn($p) => (float)($p['retail_price'] ?? 0), $cProds)) / $cnt) : 0;
            $avgReseller = $cnt > 0 ? round(array_sum(array_map(static fn($p) => (float)($p['reseller_price'] ?? 0), $cProds)) / $cnt) : 0;
            $avgWholesale = $cnt > 0 ? round(array_sum(array_map(static fn($p) => (float)($p['wholesale_price'] ?? 0), $cProds)) / $cnt) : 0;
            $marginPct = ($avgRetail > 0 && $avgWholesale > 0) ? round((($avgRetail - $avgWholesale) / $avgRetail) * 100, 1) : 0;
            $matrix[] = [
                'category_id' => (int)($cat['id'] ?? 0),
                'category' => $cName,
                'category_name' => $cName,
                'slug' => $cSlug,
                'sku_count' => $cnt,
                'products_count' => $cnt,
                'avg_mrp' => $avgMrp,
                'avg_retail' => $avgRetail,
                'avg_reseller' => $avgReseller,
                'avg_wholesale' => $avgWholesale,
                'avg_full_set' => null,
                'bulk_bale_price' => null,
                'margin_pct' => $marginPct,
            ];
        }

        echo json_encode([
            'success' => true,
            'matrix' => $matrix,
            'bands' => $matrix,
            'coupons' => $coupons,
            'active_coupons' => $coupons,
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
        exit;
    }

    if ($action === 'history') {
        $page = (int)($_GET['page'] ?? 1);
        $limit = (int)($_GET['limit'] ?? 25);
        $filters = [
            'product_id' => !empty($_GET['product_id']) ? (int)$_GET['product_id'] : null,
            'role_tier' => !empty($_GET['role_tier']) ? trim((string)$_GET['role_tier']) : null,
            'product_type' => !empty($_GET['product_type']) ? trim((string)$_GET['product_type']) : null,
            'search' => !empty($_GET['search']) ? trim((string)$_GET['search']) : null
        ];

        $data = $manager->getAllHistory($filters, $page, $limit);
        echo json_encode([
            'success' => true,
            'data' => $data
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
        exit;
    }

    if ($action === 'summary') {
        $stats = $manager->getSummaryStats();
        echo json_encode([
            'success' => true,
            'stats' => $stats
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
        exit;
    }

    if ($action === 'product_history') {
        $productId = (int)($_GET['product_id'] ?? 0);
        if ($productId <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'Missing or invalid product_id'], JSON_PRETTY_PRINT);
            exit;
        }

        $limit = (int)($_GET['limit'] ?? 50);
        $history = $manager->getHistoryForProduct($productId, $limit);
        echo json_encode([
            'success' => true,
            'product_id' => $productId,
            'history' => $history
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
        exit;
    }

    if ($action === 'record') {
        http_response_code(410);
        echo json_encode(['success' => false, 'error' => 'Price history must be recorded by the product update service.']);
        exit;
    }

    http_response_code(400);
    echo json_encode(['success' => false, 'error' => "Unknown action '{$action}'"], JSON_PRETTY_PRINT);

} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/pricing.php');
}

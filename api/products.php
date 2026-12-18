<?php
/**
 * api/products.php — High-Performance Product Catalog REST API & Real Database CRUD Engine
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/cors.php';
cors_json();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\ProductCatalog;
use DTBrand\Auth;

try {

    // ── Session init for role-based pricing (Section 12, 14, 32, 33) ──
    Auth::initSession();
    $currentUser = Auth::getCurrentUser() ?? ($_SESSION['user'] ?? null);
    $sessionRole = strtolower(trim((string)($currentUser['type'] ?? ($currentUser['role'] ?? ''))));
    $requestedRole = strtolower(trim((string)($_REQUEST['role'] ?? ($_REQUEST['channel'] ?? ''))));
    if ($requestedRole === 'wholesaler') { $requestedRole = 'wholesale'; }
    if ($requestedRole === 'retail') { $requestedRole = 'customer'; }

    $isAdmin = !empty($_SESSION['admin_logged_in']) || !empty($_SESSION['admin_user']);
    if ($isAdmin) {
        $userRole = in_array($requestedRole, ['wholesale', 'retailer', 'reseller', 'customer', 'guest'], true) ? $requestedRole : 'admin';
    } elseif (!empty($currentUser['id'])) {
        $uid = (int)$currentUser['id'];
        $db = \DTBrand\Database::getConnection();
        $verified = null;
        if ($db !== null && !\DTBrand\Database::isMockMode()) {
            try {
                $uStmt = $db->prepare("SELECT type, status FROM customers WHERE id = ? LIMIT 1");
                $uStmt->execute([$uid]);
                $uRow = $uStmt->fetch(\PDO::FETCH_ASSOC);
                if (!$uRow || strtolower(trim((string)($uRow['status'] ?? ''))) !== 'active') {
                    unset($_SESSION['user'], $_SESSION['user_type']);
                    $verified = 'guest';
                } else {
                    $dbType = strtolower(trim((string)($uRow['type'] ?? '')));
                    $verified = ($dbType === 'wholesale' || $dbType === 'wholesaler')
                        ? 'wholesale'
                        : (($dbType === 'retailer' || $dbType === 'reseller') ? $dbType : 'customer');
                    $_SESSION['user']['type'] = $dbType;
                    $_SESSION['user_type'] = $dbType;
                }
            } catch (\Throwable $e) {
                $verified = 'guest';
            }
        }
        if ($verified === null) {
            $verified = ($sessionRole === 'wholesale' || $sessionRole === 'wholesaler') ? 'wholesale' : (($sessionRole === 'retailer' || $sessionRole === 'reseller') ? $sessionRole : 'customer');
        }
        $userRole = $verified;
    } elseif ($sessionRole !== '') {
        $verified = ($sessionRole === 'wholesale' || $sessionRole === 'wholesaler') ? 'wholesale' : (($sessionRole === 'retailer' || $sessionRole === 'reseller') ? $sessionRole : 'customer');
        $userRole = $verified;
    } else {
        $userRole = 'guest';
    }
    $isTradeRole = ($userRole === 'admin' || $userRole === 'wholesale' || $userRole === 'retailer');

    // Strict Role-Price Masking Helper (Section 7, 8, 12, 32: Zero Role-Price Leakage)
    $maskRolePrices = static function(array &$item, string $role, bool $isAdminUser) {
        ProductCatalog::maskRolePrices($item, $role, $isAdminUser);
    };

    // ── 1. WRITE ACTIONS (POST / PUT / DELETE) ──
    if ($method === 'POST' || $method === 'PUT' || $method === 'DELETE') {
        // Admin-only. GET reads stay public because the storefront quickview and
        // smart-share modals fetch /api/products.php?id=… (assets/js/modals.js),
        // but every write caller lives under /admin/ — the product form, the
        // product list, bulk actions and the five inventory screens.
        //
        // This block had no authentication, so any visitor could create, edit,
        // duplicate, bulk-delete or re-price the entire catalogue, and
        // action=adjust_stock let them rewrite stock levels at will.
        dt_api_require_admin('change the product catalogue');
        $verifiedAdmin = dt_api_current_admin();
        $verifiedOperator = trim((string)($verifiedAdmin['name'] ?? ($verifiedAdmin['email'] ?? 'Admin')));

        $rawInput = file_get_contents('php://input');
        $jsonData = json_decode($rawInput, true) ?: [];
        $data = array_merge($_POST, $jsonData);

        $action = strtolower(trim((string)($data['action'] ?? ($method === 'DELETE' ? 'delete' : 'create'))));
        $targetId = (int)($data['id'] ?? ($_GET['id'] ?? 0));

        // Create Product
        if ($action === 'create') {
            $res = ProductCatalog::create($data);
            if ($res['success']) {
                http_response_code(201);
                echo json_encode($res, JSON_PRETTY_PRINT);
            } else {
                http_response_code(400);
                echo json_encode($res, JSON_PRETTY_PRINT);
            }
            exit;
        }

        // Update / Quick Edit Product
        if ($action === 'update' || $action === 'quick_edit') {
            if ($targetId <= 0) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Product ID is required for update.'], JSON_PRETTY_PRINT);
                exit;
            }
            $res = ProductCatalog::update($targetId, $data);
            if (empty($res['success'])) {
                http_response_code((int)($res['http_status'] ?? 400));
            }
            echo json_encode($res, JSON_PRETTY_PRINT);
            exit;
        }

        // Adjust Stock (Integer Non-Zero Delta with Verified Operator, DT-098 / DT-112)
        if ($action === 'adjust_stock') {
            if ($targetId <= 0) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Product ID is required for stock adjustment.'], JSON_PRETTY_PRINT);
                exit;
            }
            $rawDelta = $data['adjustment'] ?? ($data['delta'] ?? null);
            if ($rawDelta === null || $rawDelta === '' || !is_numeric($rawDelta) || floor((float)$rawDelta) != (float)$rawDelta) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Stock delta/adjustment must be a non-zero whole integer.'], JSON_PRETTY_PRINT);
                exit;
            }
            $delta = (int)$rawDelta;
            $reason = trim((string)($data['reason'] ?? ''));
            $depot = trim((string)($data['depot'] ?? ($data['location'] ?? '')));
            $movementType = trim((string)($data['movement_type'] ?? ''));
            $lowerMove = strtolower($movementType);
            if (($lowerMove === 'inward' || $depot !== '') && strlen($reason) < 3) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'A descriptive reason / consignment source (min 3 characters) is required for inward or depot movements.'], JSON_PRETTY_PRINT);
                exit;
            }
            if ($depot !== '' && stripos($reason, $depot) === false) {
                $reason .= ' [' . substr($depot, 0, 60) . ']';
            }
            $rawIdem = trim((string)($data['idempotency_key'] ?? ($_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? '')));
            $cleanIdem = preg_replace('/[^a-zA-Z0-9_:-]/', '', $rawIdem);
            $ref = trim((string)($data['reference_id'] ?? ($data['ref'] ?? '')));
            if ($cleanIdem !== '' && strlen($cleanIdem) >= 6) {
                $ref = 'idem:' . substr($cleanIdem, 0, 64);
            }
            $variantId = !empty($data['variant_id']) ? (int)$data['variant_id'] : null;
            $expectedVersion = (isset($data['expected_version']) && is_numeric($data['expected_version'])) ? (int)$data['expected_version'] : null;

            $res = ProductCatalog::adjustStock($targetId, $delta, $reason, $verifiedOperator, $variantId, $ref, $movementType, $expectedVersion);
            if (empty($res['success'])) {
                http_response_code((int)($res['http_status'] ?? 400));
            }
            echo json_encode($res, JSON_PRETTY_PRINT);
            exit;
        }

        // Duplicate Product (Atomic Draft Clone, DT-104)
        if ($action === 'duplicate') {
            if ($targetId <= 0) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Product ID is required for duplication.'], JSON_PRETTY_PRINT);
                exit;
            }
            $copyStock = !empty($data['copy_stock']);
            $res = ProductCatalog::duplicate($targetId, $copyStock);
            http_response_code((int)($res['http_status'] ?? (!empty($res['success']) ? 201 : 400)));
            echo json_encode($res, JSON_PRETTY_PRINT);
            exit;
        }

        // Archive / Trash / Delete Product (DT-103)
        if ($action === 'archive' || $action === 'trash') {
            if ($targetId <= 0) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Product ID is required for archive.'], JSON_PRETTY_PRINT);
                exit;
            }
            $res = ProductCatalog::archive($targetId);
            http_response_code((int)($res['http_status'] ?? (!empty($res['success']) ? 200 : 400)));
            echo json_encode($res, JSON_PRETTY_PRINT);
            exit;
        }

        if ($action === 'delete') {
            if ($targetId <= 0) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Product ID is required for deletion.'], JSON_PRETTY_PRINT);
                exit;
            }
            $permanent = !array_key_exists('permanent', $data) ? true : !empty($data['permanent']);
            $res = ProductCatalog::deleteWithReport($targetId, $permanent);
            http_response_code((int)($res['http_status'] ?? (!empty($res['success']) ? 200 : 400)));
            echo json_encode($res, JSON_PRETTY_PRINT);
            exit;
        }

        // Bulk Delete Products (honest per-row affected count & dependency guard, DT-103)
        if ($action === 'bulk_delete') {
            $ids = $data['ids'] ?? [];
            if (is_string($ids)) {
                $ids = array_filter(array_map('trim', explode(',', $ids)));
            }
            if (!is_array($ids) || empty($ids)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'List of product IDs required.'], JSON_PRETTY_PRINT);
                exit;
            }
            $permanent = !array_key_exists('permanent', $data) ? true : !empty($data['permanent']);
            $count = ProductCatalog::bulkDelete($ids, $permanent);
            echo json_encode(['success' => true, 'affected_count' => $count, 'deleted_count' => $count, 'message' => "Processed {$count} product(s) cleanly."], JSON_PRETTY_PRINT);
            exit;
        }

        // Bulk Update Products
        if ($action === 'bulk_update') {
            $ids = $data['ids'] ?? [];
            if (is_string($ids)) {
                $ids = array_filter(array_map('trim', explode(',', $ids)));
            }
            if (!is_array($ids) || empty($ids)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'List of product IDs required for bulk update.'], JSON_PRETTY_PRINT);
                exit;
            }
            $count = ProductCatalog::bulkUpdate($ids, $data);
            echo json_encode(['success' => true, 'affected_count' => $count, 'message' => "Successfully updated {$count} products in database."], JSON_PRETTY_PRINT);
            exit;
        }

        // Toggle Status
        if ($action === 'toggle_status') {
            if ($targetId <= 0 || empty($data['status'])) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Product ID and new status required.'], JSON_PRETTY_PRINT);
                exit;
            }
            $ok = ProductCatalog::updateStatus($targetId, trim((string)$data['status']));
            echo json_encode(['success' => $ok, 'id' => $targetId, 'status' => $data['status']], JSON_PRETTY_PRINT);
            exit;
        }

        // Reject unknown mutation action explicitly instead of falling through to public GET list (DT-115)
        http_response_code(400);
        echo json_encode([
            'success' => false,
            'error' => 'unknown_action',
            'message' => "Unknown product mutation action '{$action}'."
        ], JSON_PRETTY_PRINT);
        exit;
    }

    // ── 2. READ ACTIONS (GET) ──
    $getAction = strtolower(trim((string)($_GET['action'] ?? '')));
    if (in_array($getAction, ['create', 'update', 'quick_edit', 'adjust_stock', 'duplicate', 'delete', 'trash', 'archive', 'bulk_delete', 'bulk_update', 'toggle_status'], true)) {
        http_response_code(405);
        echo json_encode([
            'success' => false,
            'error' => 'method_not_allowed',
            'message' => "Product mutation action '{$getAction}' requires POST/PUT/DELETE with CSRF token."
        ], JSON_PRETTY_PRINT);
        exit;
    }
    $id = isset($_GET['id']) ? (int)$_GET['id'] : 0;
    $sku = isset($_GET['sku']) ? trim($_GET['sku']) : '';
    $category = isset($_GET['category']) ? trim($_GET['category']) : '';
    $fabric = isset($_GET['fabric']) ? trim($_GET['fabric']) : '';
    $colorParam = isset($_GET['color']) ? trim((string)$_GET['color']) : '';
    $sizeParam = isset($_GET['size']) ? trim((string)$_GET['size']) : '';
    $sellingTypeParam = isset($_GET['selling_type']) ? trim((string)$_GET['selling_type']) : '';
    $search = isset($_GET['search']) ? trim($_GET['search']) : '';
    $minPrice = isset($_GET['min_price']) ? (float)$_GET['min_price'] : 0;
    $maxPrice = isset($_GET['max_price']) ? (float)$_GET['max_price'] : 0;
    $sort = isset($_GET['sort']) ? trim($_GET['sort']) : 'recommended';
    $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 50;

    // Single product by ID
    if ($id > 0) {
        $product = ProductCatalog::getById($id);
        if ($product && (!$isAdmin && ($product['status'] ?? '') === 'draft')) {
            $product = null;
        }
        if ($product) {
            // Apply role-based price filtering using centralized resolver
            $priceDisplay = ProductCatalog::getPriceDisplay($product, $userRole);

            if (!$priceDisplay['is_purchasable'] && !$isAdmin) {
                http_response_code(403);
                echo json_encode([
                    'success' => false,
                    'code' => 'B2B_WHOLESALE_ONLY',
                    'message' => 'Full Set products are exclusively available to verified Retailers and Wholesalers.'
                ], JSON_PRETTY_PRINT);
                exit;
            }

            $product['price'] = $priceDisplay['effective_price'];
            $product['base_price'] = $priceDisplay['base_price'];
            $product['sale_price'] = $priceDisplay['sale_price'];
            $product['show_sale'] = $priceDisplay['show_sale'];
            $product['price_label'] = $priceDisplay['price_label'];
            $product['effective_price'] = $priceDisplay['effective_price'];
            $product['is_purchasable'] = $priceDisplay['is_purchasable'];

            // Hide unauthorized prices according to Master Price Matrix
            $maskRolePrices($product, $userRole, $isAdmin);

            $recommendations = ProductCatalog::getRecommendations($id, 4);
            echo json_encode([
                'success' => true,
                'product' => $product,
                'recommendations' => $recommendations
            ], JSON_PRETTY_PRINT);
            exit;
        } else {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Product not found.'], JSON_PRETTY_PRINT);
            exit;
        }
    }

    // Single product by SKU
    if (!empty($sku)) {
        $product = ProductCatalog::getBySku($sku);
        if ($product && (!$isAdmin && ($product['status'] ?? '') === 'draft')) {
            $product = null;
        }
        if ($product) {
            // Apply role-based price filtering using centralized resolver
            $priceDisplay = ProductCatalog::getPriceDisplay($product, $userRole);

            if (!$priceDisplay['is_purchasable'] && !$isAdmin) {
                http_response_code(403);
                echo json_encode([
                    'success' => false,
                    'code' => 'B2B_WHOLESALE_ONLY',
                    'message' => 'Full Set products are exclusively available to verified Retailers and Wholesalers.'
                ], JSON_PRETTY_PRINT);
                exit;
            }

            $product['price'] = $priceDisplay['effective_price'];
            $product['base_price'] = $priceDisplay['base_price'];
            $product['sale_price'] = $priceDisplay['sale_price'];
            $product['show_sale'] = $priceDisplay['show_sale'];
            $product['price_label'] = $priceDisplay['price_label'];
            $product['effective_price'] = $priceDisplay['effective_price'];
            $product['is_purchasable'] = $priceDisplay['is_purchasable'];

            // Hide unauthorized prices according to Master Price Matrix
            $maskRolePrices($product, $userRole, $isAdmin);

            echo json_encode(['success' => true, 'product' => $product], JSON_PRETTY_PRINT);
            exit;
        } else {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Product SKU not found.'], JSON_PRETTY_PRINT);
            exit;
        }
    }

    // Query list
    $criteria = [];
    if (!empty($category) && strtolower($category) !== 'all') {
        $criteria['category'] = $category;
    }
    $brandParam = trim((string)($_GET['brand'] ?? ''));
    if (!empty($brandParam) && strtolower($brandParam) !== 'all') {
        $criteria['brand'] = $brandParam;
    }
    if (!empty($fabric)) {
        $criteria['fabric'] = $fabric;
    }
    if ($colorParam !== '') {
        $criteria['color'] = $colorParam;
    }
    if ($sizeParam !== '') {
        $criteria['size'] = $sizeParam;
    }
    if ($sellingTypeParam !== '') {
        $criteria['selling_type'] = $sellingTypeParam;
    }
    if (!empty($search)) {
        $criteria['search'] = $search;
    }
    if ($minPrice > 0) {
        $criteria['min_price'] = $minPrice;
    }
    if ($maxPrice > 0) {
        $criteria['max_price'] = $maxPrice;
    }

    $criteria['role'] = $userRole;
    $products = ProductCatalog::filter($criteria);

    // Completely omit full_set products for non-trade roles (Guest, Customer, Reseller)
    if (!$isTradeRole) {
        $products = array_values(array_filter($products, function($p) {
            return ($p['selling_type'] ?? 'single_piece') !== 'full_set';
        }));
    }

    // Apply role-based price filtering using centralized resolver
    $products = array_map(function($p) use ($userRole, $isAdmin, $maskRolePrices) {
        $priceDisplay = ProductCatalog::getPriceDisplay($p, $userRole);

        $p['price'] = $priceDisplay['effective_price'];
        $p['base_price'] = $priceDisplay['base_price'];
        $p['sale_price'] = $priceDisplay['sale_price'];
        $p['show_sale'] = $priceDisplay['show_sale'];
        $p['price_label'] = $priceDisplay['price_label'];
        $p['effective_price'] = $priceDisplay['effective_price'];
        $p['is_purchasable'] = $priceDisplay['is_purchasable'];

        $maskRolePrices($p, $userRole, $isAdmin);

        return $p;
    }, $products);

    // Apply sorting on role-resolved visible effective price (never nulled retail_price)
    if ($sort === 'price_asc') {
        usort($products, fn($a, $b) => ((float)($a['effective_price'] ?? ($a['price'] ?? 0))) <=> ((float)($b['effective_price'] ?? ($b['price'] ?? 0))));
    } elseif ($sort === 'price_desc') {
        usort($products, fn($a, $b) => ((float)($b['effective_price'] ?? ($b['price'] ?? 0))) <=> ((float)($a['effective_price'] ?? ($a['price'] ?? 0))));
    } elseif ($sort === 'discount') {
        usort($products, fn($a, $b) => ($b['discount'] ?? 0) <=> ($a['discount'] ?? 0));
    } elseif ($sort === 'newest') {
        usort($products, fn($a, $b) => $b['id'] <=> $a['id']);
    }

    if ($limit > 0) {
        $products = array_slice($products, 0, $limit);
    }

    echo json_encode([
        'success' => true,
        'count' => count($products),
        'categories' => ProductCatalog::getCategoriesWithDetails(),
        'products' => $products
    ], JSON_PRETTY_PRINT);

} catch (\Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'message' => 'Server Error: ' . $e->getMessage()
    ], JSON_PRETTY_PRINT);
}


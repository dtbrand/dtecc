<?php
/**
 * tests/test_v14_commerce_invariants.php
 * Comprehensive V14 Core Commerce Invariants & Multi-Process Concurrency Suite
 * Covers C01-C16: Sparse Matrices, Weighted MCQ, Assortment Paise Quotes,
 * Cross-Line Stock Validation, Role Masking (DT-054), Idempotency Replay & 409 Conflict,
 * Hold Expiry, Cancellation Restock, Single-Restock QC RMA, Capture-Capped Refunds,
 * Saved Address Ownership IDOR, and Multi-Process MariaDB Contention.
 */

require_once __DIR__ . '/../vendor/autoload.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/PricingCalculator.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/../src/CartManager.php';
require_once __DIR__ . '/../src/CheckoutManager.php';
require_once __DIR__ . '/../src/OrderManager.php';
require_once __DIR__ . '/../src/PaymentManager.php';

use DTBrand\Auth;
use DTBrand\CartManager;
use DTBrand\CheckoutManager;
use DTBrand\Database;
use DTBrand\OrderManager;
use DTBrand\PaymentManager;
use DTBrand\ProductCatalog;

if (session_status() === PHP_SESSION_NONE && !headers_sent()) {
    @session_start();
}

$passed = 0;
$failed = 0;

function v14_assert(bool $cond, string $label, string $detail = ''): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  [PASS] {$label}\n";
    } else {
        $failed++;
        echo "  [FAIL] {$label}" . ($detail !== '' ? " ({$detail})" : '') . "\n";
    }
}

// Handle child worker invocation for multi-process MariaDB contention test
if (!empty($argv[1]) && $argv[1] === '--race-child') {
    $prodId = (int)($argv[2] ?? 0);
    $varId  = (int)($argv[3] ?? 0);
    $custId = (int)($argv[4] ?? 0);
    $role   = (string)($argv[5] ?? 'wholesale');
    $idem   = (string)($argv[6] ?? 'race');

    $_SESSION['user'] = [
        'id'    => $custId,
        'name'  => 'Race Buyer ' . $custId,
        'phone' => '98980000' . str_pad((string)($custId % 100), 2, '0', STR_PAD_LEFT),
        'type'  => $role,
        'role'  => $role,
    ];
    unset($_SESSION['admin_logged_in']);

    // Slight stagger sync on start timestamp if provided
    $syncAt = (float)($argv[7] ?? 0);
    if ($syncAt > microtime(true)) {
        usleep((int)max(0, ($syncAt - microtime(true)) * 1000000));
    }

    $res = CheckoutManager::processCheckout([
        'customer_id'      => $custId,
        'customer_name'    => 'Race Buyer ' . $custId,
        'customer_phone'   => '98980000' . str_pad((string)($custId % 100), 2, '0', STR_PAD_LEFT),
        'channel'          => $role,
        'shipping_address' => 'Ring Road Textile Market, Surat',
        'shipping_city'    => 'Surat',
        'shipping_state'   => 'Gujarat',
        'shipping_pincode' => '395002',
        'payment_method'   => 'razorpay',
        'items'            => [
            $role === 'wholesale'
                ? ['id' => $prodId, 'quantity' => 1]
                : ['id' => $prodId, 'variant_id' => $varId, 'color' => 'Green', 'size' => 'X', 'quantity' => 1]
        ],
    ], $idem);

    echo json_encode([
        'success'      => !empty($res['success']),
        'order_number' => $res['order_number'] ?? null,
        'http_status'  => $res['http_status'] ?? null,
        'error'        => $res['error'] ?? ($res['message'] ?? null),
    ]);
    exit(0);
}

echo "\n========================================================================\n";
echo "   V14 CORE COMMERCE INVARIANTS & MULTI-PROCESS CONCURRENCY SUITE\n";
echo "========================================================================\n\n";

// ----------------------------------------------------------------------------
// PART 1: In-Memory SQLite Schema Matching Production + V14 Migrations
// ----------------------------------------------------------------------------
$sqlite = new PDO('sqlite::memory:', null, null, [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);
$schemaSql = file_get_contents(__DIR__ . '/../cloudflare/schema.sql');
$sqlite->exec((string)$schemaSql);
Database::setPdo($sqlite, false);

// Seed Fixture Users, Addresses, Products, Sparse & Weighted Variants, Coupons
$sqlite->exec("
    INSERT INTO customers (id, name, business_name, phone, email, password_hash, type, tier, status, kyc_status, total_orders, lifetime_spend)
    VALUES
        (101, 'Asha Buyer', '', '9876500001', 'asha@test.in', 'hash', 'customer', 'Standard', 'active', 'verified', 0, 0),
        (102, 'Meera Boutique', 'Meera Boutique', '9876500002', 'meera@test.in', 'hash', 'retailer', 'Silver', 'active', 'verified', 0, 0),
        (103, 'Kiran Reseller', 'Kiran Reseller', '9876500003', 'kiran@test.in', 'hash', 'reseller', 'Standard', 'active', 'verified', 0, 0),
        (104, 'Surat Looms Hub', 'Surat Looms Hub', '9876500004', 'surat@test.in', 'hash', 'wholesale', 'Gold', 'active', 'verified', 0, 0),
        (105, 'Pending Wholesale', 'Pending Wholesale', '9876500005', 'pend@test.in', 'hash', 'wholesale', 'Standard', 'pending', 'pending', 0, 0);

    INSERT INTO addresses (id, customer_id, address_type, recipient_name, phone, address_line1, city, state, pincode, is_default)
    VALUES
        (201, 101, 'home', 'Asha Buyer', '9876500001', '10 Athwa Lines', 'Surat', 'Gujarat', '395007', 1),
        (202, 102, 'work', 'Meera Boutique', '9876500002', '22 textile Plaza', 'Ahmedabad', 'Gujarat', '380001', 1);

    -- Fixture A: Sparse Color/Size Matrix as Full Set + Fixture Variant Stock (4,3,6,1,8 = 22)
    INSERT INTO products (id, sku, title, slug, category_id, category_name, primary_image, mrp, retail_price, customer_price, wholesale_price, reseller_price, full_set_retailer_price, full_set_wholesale_price, stock_qty, moq_single, moq_full_set, selling_type, status, colors_json, sizes_json)
    VALUES
        (501, 'DEMO-FS-501', 'Fixture A Sparse Zari Full Set', 'fixture-a-full-set', 1, 'Silk Sarees', '/assets/images/product1.png', 700, 369, 499, 349, 399, 369, 349, 22, 1, 5, 'full_set', 'in_stock', '[\"Red\",\"Green\"]', '[\"S\",\"X\",\"XXL\"]'),
        (502, 'DEMO-SP-502', 'Fixture B Sparse Single Piece', 'fixture-b-single-piece', 1, 'Silk Sarees', '/assets/images/product2.png', 700, 369, 499, 349, 399, 369, 349, 22, 1, 5, 'single_piece', 'in_stock', '[\"Red\",\"Green\"]', '[\"S\",\"X\",\"XXL\"]'),
        (503, 'DEMO-WT-503', 'Fixture C Weighted MCQ Set', 'fixture-c-weighted-mcq', 1, 'Silk Sarees', '/assets/images/product3.png', 700, 360, 480, 340, 390, 360, 340, 30, 1, 6, 'single_piece', 'in_stock', '[\"Maroon\"]', '[\"S\",\"M\",\"L\",\"XL\",\"XXL\"]');

    -- Product 501 Sparse Variants: Red/S does NOT exist!
    INSERT INTO product_variants (id, product_id, color_name, size_name, sku, stock_qty, retail_price, wholesale_price, reseller_price, customer_price, mcq_ratio, status)
    VALUES
        (5001, 501, 'Red', 'X', 'DEMO-R-X', 4, 369, 349, 399, 499, 1, 'active'),
        (5002, 501, 'Red', 'XXL', 'DEMO-R-XXL', 3, 389, 369, 419, 519, 1, 'active'),
        (5003, 501, 'Green', 'S', 'DEMO-G-S', 6, 359, 339, 389, 489, 1, 'active'),
        (5004, 501, 'Green', 'X', 'DEMO-G-X', 1, 369, 349, 399, 499, 1, 'active'),
        (5005, 501, 'Green', 'XXL', 'DEMO-G-XXL', 8, 379, 359, 409, 509, 1, 'active');

    -- Product 502 Same Sparse Matrix as Single Piece
    INSERT INTO product_variants (id, product_id, color_name, size_name, sku, stock_qty, retail_price, wholesale_price, reseller_price, customer_price, mcq_ratio, status)
    VALUES
        (5101, 502, 'Red', 'X', 'SP-R-X', 4, 369, 349, 399, 499, 1, 'active'),
        (5102, 502, 'Red', 'XXL', 'SP-R-XXL', 3, 389, 369, 419, 519, 1, 'active'),
        (5103, 502, 'Green', 'S', 'SP-G-S', 6, 359, 339, 389, 489, 1, 'active'),
        (5104, 502, 'Green', 'X', 'SP-G-X', 1, 369, 349, 399, 499, 1, 'active'),
        (5105, 502, 'Green', 'XXL', 'SP-G-XXL', 8, 379, 359, 409, 509, 1, 'active');

    -- Product 503 Weighted MCQ Ratio (S:1, M:2, L:2, XL:1 = 6; XXL:1 inactive -> excluded!)
    INSERT INTO product_variants (id, product_id, color_name, size_name, sku, stock_qty, retail_price, wholesale_price, reseller_price, customer_price, mcq_ratio, status)
    VALUES
        (5201, 503, 'Maroon', 'S', 'WT-M-S', 5, 360, 340, 390, 480, 1, 'active'),
        (5202, 503, 'Maroon', 'M', 'WT-M-M', 6, 380, 350, 400, 500, 2, 'active'),
        (5203, 503, 'Maroon', 'L', 'WT-M-L', 6, 400, 360, 410, 520, 2, 'active'),
        (5204, 503, 'Maroon', 'XL', 'WT-M-XL', 4, 420, 370, 420, 540, 1, 'active'),
        (5205, 503, 'Maroon', 'XXL', 'WT-M-XXL', 10, 440, 380, 430, 560, 1, 'inactive');
");

echo "1. Testing Sparse Variant Arithmetic, Weighted MCQ & Role Leakage Matrix...\n";
ProductCatalog::invalidateCache();
$p501Wholesale = ProductCatalog::getById(501);
$p501Retailer  = ProductCatalog::getById(501);
$p501Guest     = ProductCatalog::getById(501);
$p503Guest     = ProductCatalog::getById(503);
$p503Reseller  = ProductCatalog::getById(503);
if ($p501Wholesale) { ProductCatalog::maskRolePrices($p501Wholesale, 'wholesale'); }
if ($p501Retailer)  { ProductCatalog::maskRolePrices($p501Retailer, 'retailer'); }
if ($p501Guest)     { ProductCatalog::maskRolePrices($p501Guest, 'guest'); }
if ($p503Guest)     { ProductCatalog::maskRolePrices($p503Guest, 'guest'); }
if ($p503Reseller)  { ProductCatalog::maskRolePrices($p503Reseller, 'reseller'); }

$qWs1 = ProductCatalog::calculateAssortmentQuote($p501Wholesale, 'wholesale', 1, true);
$qRet1 = ProductCatalog::calculateAssortmentQuote($p501Retailer, 'retailer', 1, true);
$qWs2 = ProductCatalog::calculateAssortmentQuote($p501Wholesale, 'wholesale', 2, true);
$q503Ws = ProductCatalog::calculateAssortmentQuote($p503Guest, 'wholesale', 1, true);

v14_assert($qWs1['valid'] === true && (int)$qWs1['total_pieces'] === 5 && (float)$qWs1['total_price'] === 1765.00, 'T13-018: Sparse Full Set Wholesale quote = 5 pcs / ₹1,765.00', json_encode($qWs1));
v14_assert($qRet1['valid'] === true && (int)$qRet1['total_pieces'] === 5 && (float)$qRet1['total_price'] === 1865.00, 'T13-019: Sparse Full Set Retailer quote = 5 pcs / ₹1,865.00', json_encode($qRet1));
v14_assert($qWs2['valid'] === false && stripos($qWs2['reason'], 'Green') !== false, 'T13-020: Full Set x2 blocked because Green/X stock=1', json_encode($qWs2));
v14_assert((int)($p503Guest['wholesaler_mcq'] ?? 0) === 6 && $q503Ws['valid'] === true && (int)$q503Ws['total_pieces'] === 6, 'Weighted MCQ skips inactive variant and computes sum(mcq_ratio)=6 pcs', json_encode(['mcq' => $p503Guest['wholesaler_mcq'] ?? null, 'quote' => $q503Ws]));

// DT-054 Zero Cross-Role Price Leakage on Product + Variants
$vGuest = $p503Guest['variants'][0] ?? [];
$vRes   = $p503Reseller['variants'][0] ?? [];
v14_assert(
    !array_key_exists('tier_prices', $p503Guest) &&
    ($p503Guest['wholesale_price'] ?? null) === null &&
    ($vGuest['wholesale_price'] ?? null) === null &&
    ($vRes['wholesale_price'] ?? null) === null &&
    ($vRes['retail_price'] ?? null) === null &&
    empty($p501Guest['is_purchasable']),
    'DT-054: Zero tier_prices/wholesale/retailer leaks to guest or reseller across product & variant rows'
);

// Nonexistent sparse combo Red/S and disabled Maroon/XXL rejected
$cartMissing = CartManager::validateAndRecalculateCart([['id' => 502, 'color' => 'Red', 'size' => 'S', 'quantity' => 1]], 'customer');
$cartDisabled = CartManager::validateAndRecalculateCart([['id' => 503, 'variant_id' => 5205, 'quantity' => 1]], 'customer');
$cartCustomer2 = CartManager::validateAndRecalculateCart([['id' => 502, 'color' => 'Green', 'size' => 'S', 'quantity' => 2]], 'customer');
v14_assert(empty($cartMissing['success']) && empty($cartDisabled['success']), 'Sparse Cart rejects nonexistent Red/S and disabled Maroon/XXL');
v14_assert(!empty($cartCustomer2['success']) && (float)$cartCustomer2['subtotal'] === 978.00, 'Customer 2x Green/S = ₹978.00 exact variant rate');

// Cross-line oversell & stale quoted_unit_price warning
$cartCrossOversell = CartManager::validateAndRecalculateCart([
    ['id' => 502, 'variant_id' => 5104, 'quantity' => 1],
    ['id' => 502, 'color' => 'Green', 'size' => 'X', 'quantity' => 1],
], 'customer');
$cartStaleQuote = CartManager::validateAndRecalculateCart([
    ['id' => 502, 'variant_id' => 5103, 'quantity' => 1, 'quoted_unit_price' => 450.00],
], 'customer');
v14_assert(empty($cartCrossOversell['success']), 'Cross-line duplicate variant demand 1+1 > 1 fails stock check');
v14_assert(!empty($cartStaleQuote['success']) && !empty($cartStaleQuote['warnings']), 'Stale client quoted_unit_price triggers server price change warning');

// ----------------------------------------------------------------------------
// PART 2: Checkout Security, Address IDOR, Hold/Idempotency/409, Cancel, RMA QC, Refund Cap
// ----------------------------------------------------------------------------
echo "\n2. Testing Checkout Security, Idempotency Replay/409, Cancel Restock, RMA QC & Refunds...\n";

// Pending B2B account blocked from checkout (403)
$_SESSION['user'] = ['id' => 105, 'name' => 'Pending Wholesale', 'phone' => '9876500005', 'type' => 'wholesale'];
$pendingCheckout = CheckoutManager::processCheckout([
    'customer_id' => 105, 'customer_name' => 'Pending Wholesale', 'customer_phone' => '9876500005',
    'channel' => 'wholesale', 'items' => [['id' => 501, 'quantity' => 1]]
]);
v14_assert(empty($pendingCheckout['success']) && (int)($pendingCheckout['http_status'] ?? 0) === 403, 'Pending KYC B2B user blocked at checkout (403)');

// Customer 101 trying to use Retailer 102's shipping_address_id = 202 blocked (403 IDOR)
$_SESSION['user'] = ['id' => 101, 'name' => 'Asha Buyer', 'phone' => '9876500001', 'type' => 'customer'];
$idorAddr = CheckoutManager::processCheckout([
    'customer_id' => 101, 'customer_name' => 'Asha Buyer', 'customer_phone' => '9876500001',
    'shipping_address_id' => 202, 'items' => [['id' => 502, 'variant_id' => 5103, 'quantity' => 1]]
]);
v14_assert(empty($idorAddr['success']) && (int)($idorAddr['http_status'] ?? 0) === 403, 'Saved address IDOR blocked across customers (403)');

// Guest/Reseller blocked from Full Set checkout (403)
$_SESSION['user'] = ['id' => 103, 'name' => 'Kiran Reseller', 'phone' => '9876500003', 'type' => 'reseller'];
$resFullSet = CheckoutManager::processCheckout([
    'customer_id' => 103, 'customer_name' => 'Kiran Reseller', 'customer_phone' => '9876500003',
    'shipping_address' => '22 Textile Plaza', 'shipping_city' => 'Surat', 'shipping_state' => 'Gujarat', 'shipping_pincode' => '395002',
    'channel' => 'wholesale', 'items' => [['id' => 501, 'quantity' => 1]]
]);
v14_assert(empty($resFullSet['success']) && (int)($resFullSet['http_status'] ?? 0) === 403, 'Reseller blocked from Full Set even with tampered channel=wholesale (403)', json_encode($resFullSet));

// Wholesale Checkout consumes Green/X (1->0), Idempotency Replay succeeds after stock=0, Altered Payload -> 409 Conflict!
$_SESSION['user'] = ['id' => 104, 'name' => 'Surat Looms Hub', 'phone' => '9876500004', 'type' => 'wholesale'];
$wsOrderRes = CheckoutManager::processCheckout([
    'customer_id' => 104, 'customer_name' => 'Surat Looms Hub', 'customer_phone' => '9876500004',
    'channel' => 'wholesale', 'shipping_address' => 'Surat Depot Road', 'shipping_city' => 'Surat', 'shipping_state' => 'Gujarat', 'shipping_pincode' => '395002',
    'payment_method' => 'razorpay', 'gst_rate' => 0.0, 'items' => [['id' => 501, 'quantity' => 1]]
], 'idem-ws-fs-501');
$wsOrdNum = (string)($wsOrderRes['order_number'] ?? '');
$gxAfterWs = (int)$sqlite->query("SELECT stock_qty FROM product_variants WHERE id = 5004")->fetchColumn();
$p501AfterWs = (int)$sqlite->query("SELECT stock_qty FROM products WHERE id = 501")->fetchColumn();

$wsReplayRes = CheckoutManager::processCheckout([
    'customer_id' => 104, 'customer_name' => 'Surat Looms Hub', 'customer_phone' => '9876500004',
    'channel' => 'wholesale', 'shipping_address' => 'Surat Depot Road', 'shipping_city' => 'Surat', 'shipping_state' => 'Gujarat', 'shipping_pincode' => '395002',
    'payment_method' => 'razorpay', 'gst_rate' => 0.0, 'items' => [['id' => 501, 'quantity' => 1]]
], 'idem-ws-fs-501');

$wsConflictRes = CheckoutManager::processCheckout([
    'customer_id' => 104, 'customer_name' => 'Surat Looms Hub', 'customer_phone' => '9876500004',
    'channel' => 'wholesale', 'shipping_address' => 'Surat Depot Road', 'shipping_city' => 'Surat', 'shipping_state' => 'Gujarat', 'shipping_pincode' => '395002',
    'payment_method' => 'razorpay', 'gst_rate' => 0.0, 'items' => [['id' => 503, 'quantity' => 6]]
], 'idem-ws-fs-501');

v14_assert(
    !empty($wsOrderRes['success']) && $gxAfterWs === 0 && $p501AfterWs === 17 &&
    !empty($wsReplayRes['success']) && ($wsReplayRes['order_number'] ?? '') === $wsOrdNum &&
    empty($wsConflictRes['success']) && (int)($wsConflictRes['http_status'] ?? 0) === 409,
    'Full Set atomic deduction (22->17, Green/X 1->0), post-exhaustion idempotent replay & 409 conflict pass',
    json_encode(['o' => $wsOrderRes, 'gx' => $gxAfterWs, 'p501' => $p501AfterWs, 'rep' => $wsReplayRes, 'conf' => $wsConflictRes])
);

// Weighted MCQ Single Piece order by Wholesale deducts S:-1, M:-2, L:-2, XL:-1 (=6 pcs)
$mcqOrder = CheckoutManager::processCheckout([
    'customer_id' => 104, 'customer_name' => 'Surat Looms Hub', 'customer_phone' => '9876500004',
    'channel' => 'wholesale', 'shipping_address' => 'Surat Depot Road', 'shipping_city' => 'Surat', 'shipping_state' => 'Gujarat', 'shipping_pincode' => '395002',
    'payment_method' => 'cod', 'items' => [['id' => 503, 'quantity' => 6]]
], 'idem-mcq-503');
$wtStocks = $sqlite->query("SELECT id, stock_qty FROM product_variants WHERE product_id = 503 ORDER BY id ASC")->fetchAll(PDO::FETCH_KEY_PAIR);
v14_assert(
    !empty($mcqOrder['success']) &&
    (int)$wtStocks[5201] === 4 && (int)$wtStocks[5202] === 4 &&
    (int)$wtStocks[5203] === 4 && (int)$wtStocks[5204] === 3 && (int)$wtStocks[5205] === 10,
    'Wholesale weighted MCQ deducts S:1, M:2, L:2, XL:1 cleanly and leaves inactive XXL untouched'
);

// Cancel Wholesale Full Set order restores stock_reservations (Green/X 0->1, Parent 17->22) & repeat cancel is idempotent
$cancelRes1 = OrderManager::cancelOrder($wsOrdNum, 'Buyer cancelled before dispatch', 'Admin');
$cancelRes2 = OrderManager::cancelOrder($wsOrdNum, 'Repeat cancel', 'Admin');
$gxRestored = (int)$sqlite->query("SELECT stock_qty FROM product_variants WHERE id = 5004")->fetchColumn();
$p501Restored = (int)$sqlite->query("SELECT stock_qty FROM products WHERE id = 501")->fetchColumn();
v14_assert(
    !empty($cancelRes1['success']) && !empty($cancelRes2['already_cancelled']) && $gxRestored === 1 && $p501Restored === 22,
    'Order cancel restores all 5 Full Set variant reservations atomically (0->1) and repeat cancel does not double-restock',
    json_encode(['c1' => $cancelRes1, 'c2' => $cancelRes2, 'gx' => $gxRestored, 'p501' => $p501Restored])
);

// Expire stale unpaid hold >30m restores stock
$_SESSION['user'] = ['id' => 101, 'name' => 'Asha Buyer', 'phone' => '9876500001', 'type' => 'customer'];
$staleHoldOrder = OrderManager::createOrder([
    'customer_id' => 101, 'customer_name' => 'Asha Buyer', 'customer_phone' => '9876500001',
    'channel' => 'customer', 'payment_method' => 'razorpay', 'payment_status' => 'pending',
    'items' => [['id' => 502, 'variant_id' => 5104, 'quantity' => 1]]
]);
$sqlite->prepare("UPDATE stock_reservations SET expires_at = ? WHERE order_number = ?")->execute([date('Y-m-d H:i:s', time() - 120), $staleHoldOrder['order_number'] ?? '']);
$expRes = OrderManager::expirePendingReservations(date('Y-m-d H:i:s'));
$spGxAfterExp = (int)$sqlite->query("SELECT stock_qty FROM product_variants WHERE id = 5104")->fetchColumn();
v14_assert(
    !empty($staleHoldOrder['success']) && !empty($expRes['success']) && (int)($expRes['expired_orders'] ?? 0) >= 1 && $spGxAfterExp === 1,
    'Unpaid reservation expiry releases held stock back to variant (Green/X 0->1)',
    json_encode(['ord' => $staleHoldOrder, 'exp' => $expRes, 'gx' => $spGxAfterExp])
);

// Return Inspection Single-Restock & Damaged Non-Restock
$sqlite->exec("
    INSERT INTO orders (id, order_number, customer_id, customer_name, customer_phone, channel, subtotal, total_amount, payment_status, fulfillment_status)
    VALUES (8801, 'DT-ORD-RMA88', 101, 'Asha Buyer', '9876500001', 'retail', 1000, 1000, 'paid', 'delivered');
    INSERT INTO order_items (id, order_id, product_id, variant_id, product_title, sku, unit_price, quantity, total_price)
    VALUES (88011, 8801, 502, 5103, 'Fixture B', 'SP-G-S', 500, 2, 1000);
    INSERT INTO returns (id, order_number, order_item_id, return_qty, customer_phone, reason, refund_amount, status)
    VALUES
        (881, 'DT-ORD-RMA88', 88011, 2, '9876500001', 'Exchange', 1000, 'received'),
        (882, 'DT-ORD-RMA88', 88011, 1, '9876500001', 'Damaged', 500, 'received');
");
$beforeRmaStock = (int)$sqlite->query("SELECT stock_qty FROM product_variants WHERE id = 5103")->fetchColumn();
$qcRestock1 = OrderManager::processReturnInspection(881, 'restock', 'QC Lead', 'Good condition');
$qcRestock2 = OrderManager::processReturnInspection(881, 'restock', 'QC Lead', 'Duplicate attempt');
$afterRmaStock = (int)$sqlite->query("SELECT stock_qty FROM product_variants WHERE id = 5103")->fetchColumn();
$qcDamaged = OrderManager::processReturnInspection(882, 'damaged', 'QC Lead', 'Torn border');
$afterDamagedStock = (int)$sqlite->query("SELECT stock_qty FROM product_variants WHERE id = 5103")->fetchColumn();

v14_assert(
    !empty($qcRestock1['success']) && empty($qcRestock2['success']) && (int)($qcRestock2['http_status'] ?? 0) === 409 &&
    $afterRmaStock === ($beforeRmaStock + 2) && !empty($qcDamaged['success']) && $afterDamagedStock === $afterRmaStock,
    'RMA QC restock increments stock exactly once (409 on duplicate) & damaged disposition never restocks'
);

// Payment Refunds Capture Cap (Paise) + Idempotency
$refA = PaymentManager::recordRefund('DT-ORD-RMA88', 300.00, 'RMA88-REF-1', 'razorpay', 'Partial refund');
$refDup = PaymentManager::recordRefund('DT-ORD-RMA88', 300.00, 'RMA88-REF-1', 'razorpay', 'Partial replay');
$refOver = PaymentManager::recordRefund('DT-ORD-RMA88', 701.00, 'RMA88-REF-OVER', 'razorpay', 'Over cap');
$refB = PaymentManager::recordRefund('DT-ORD-RMA88', 700.00, 'RMA88-REF-2', 'razorpay', 'Final refund');
v14_assert(
    !empty($refA['success']) && (int)($refA['remaining_paise'] ?? -1) === 70000 &&
    !empty($refDup['success']) && !empty($refDup['idempotent_replay']) &&
    empty($refOver['success']) && in_array((int)($refOver['http_status'] ?? 0), [400, 409, 422], true) &&
    !empty($refB['success']) && ($refB['payment_status'] ?? '') === 'refunded' && (int)($refB['remaining_paise'] ?? -1) === 0,
    'PaymentManager::recordRefund enforces integer-paise capture cap & duplicate refund_reference idempotency',
    json_encode(['A' => $refA, 'Dup' => $refDup, 'Over' => $refOver, 'B' => $refB])
);

// ----------------------------------------------------------------------------
// PART 3: Real Multi-Process Contention on MariaDB (dtbrand_testrun)
// ----------------------------------------------------------------------------
echo "\n3. Testing Real Multi-Process Contention on MariaDB (127.0.0.1:3307/dtbrand_testrun)...\n";
putenv('DB_HOST=127.0.0.1');
putenv('DB_PORT=3307');
putenv('DB_NAME=dtbrand_testrun');
putenv('DB_USER=root');
putenv('DB_PASS=');
Database::reset();
Database::setPdo(null, false);
// Force Database::reset() again so self::$attempted is false and next getConnection() dials MariaDB
Database::reset();

try {
    $maria = Database::getConnection();
    if (!$maria || Database::isMockMode()) {
        throw new \RuntimeException('MariaDB testrun connection unavailable.');
    }

    // Seed clean disposable race fixture in dtbrand_testrun
    $maria->exec("DELETE FROM stock_reservations WHERE sku LIKE 'RACE-V14%'");
    $maria->exec("DELETE FROM inventory_ledger WHERE sku LIKE 'RACE-V14%'");
    $maria->exec("DELETE FROM order_idempotency WHERE idempotency_key LIKE 'race-v14-%'");
    $maria->exec("DELETE oi FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.customer_id IN (9901, 9902)");
    $maria->exec("DELETE FROM payment_transactions WHERE order_number IN (SELECT order_number FROM orders WHERE customer_id IN (9901, 9902))");
    $maria->exec("DELETE FROM orders WHERE customer_id IN (9901, 9902)");
    $maria->exec("DELETE FROM product_variants WHERE sku LIKE 'RACE-V14%'");
    $maria->exec("DELETE FROM products WHERE sku = 'RACE-V14-FS'");
    $maria->exec("DELETE FROM customers WHERE id IN (9901, 9902)");

    $maria->exec("
        INSERT INTO customers (id, name, business_name, phone, email, password_hash, type, status)
        VALUES
            (9901, 'Race Buyer 9901', 'Race B2B', '9898000001', 'r9901@test.in', 'hash', 'wholesale', 'active'),
            (9902, 'Race Buyer 9902', 'Race Retail', '9898000002', 'r9902@test.in', 'hash', 'wholesale', 'active');
        INSERT INTO products (sku, title, slug, category_id, category_name, primary_image, mrp, retail_price, customer_price, wholesale_price, reseller_price, full_set_retailer_price, full_set_wholesale_price, stock_qty, moq_single, moq_full_set, selling_type, status)
        VALUES ('RACE-V14-FS', 'Concurrent Race Full Set', 'concurrent-race-fs', 1, 'Silk Sarees', '/assets/images/product1.png', 700, 369, 499, 349, 399, 369, 349, 22, 1, 5, 'full_set', 'in_stock');
    ");
    $raceProdId = (int)$maria->lastInsertId();
    $maria->exec("
        INSERT INTO product_variants (product_id, color_name, size_name, sku, stock_qty, retail_price, wholesale_price, reseller_price, customer_price, mcq_ratio, status)
        VALUES
            ({$raceProdId}, 'Red', 'X', 'RACE-V14-R-X', 4, 369, 349, 399, 499, 1, 'active'),
            ({$raceProdId}, 'Red', 'XXL', 'RACE-V14-R-XXL', 3, 389, 369, 419, 519, 1, 'active'),
            ({$raceProdId}, 'Green', 'S', 'RACE-V14-G-S', 6, 359, 339, 389, 489, 1, 'active'),
            ({$raceProdId}, 'Green', 'X', 'RACE-V14-G-X', 1, 369, 349, 399, 499, 1, 'active'),
            ({$raceProdId}, 'Green', 'XXL', 'RACE-V14-G-XXL', 8, 379, 359, 409, 509, 1, 'active');
    ");
    $gxVarId = (int)$maria->lastInsertId() - 1; // Green/X is second-to-last insert

    $syncAt = microtime(true) + 0.35;
    $script = __FILE__;
    $cmd1 = sprintf('php %s --race-child %d %d 9901 wholesale race-v14-1 %.6f', escapeshellarg($script), $raceProdId, $gxVarId, $syncAt);
    $cmd2 = sprintf('php %s --race-child %d %d 9902 wholesale race-v14-2 %.6f', escapeshellarg($script), $raceProdId, $gxVarId, $syncAt);

    $envMap = array_merge($_ENV, [
        'DB_HOST' => '127.0.0.1',
        'DB_PORT' => '3307',
        'DB_NAME' => 'dtbrand_testrun',
        'DB_USER' => 'root',
        'DB_PASS' => '',
        'PATH'    => getenv('PATH'),
    ]);
    $p1 = proc_open($cmd1, [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes1, dirname(__DIR__), $envMap);
    $p2 = proc_open($cmd2, [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes2, dirname(__DIR__), $envMap);
    fclose($pipes1[0]);
    fclose($pipes2[0]);

    $out1 = stream_get_contents($pipes1[1]);
    $err1 = stream_get_contents($pipes1[2]);
    $out2 = stream_get_contents($pipes2[1]);
    $err2 = stream_get_contents($pipes2[2]);
    fclose($pipes1[1]); fclose($pipes1[2]);
    fclose($pipes2[1]); fclose($pipes2[2]);
    proc_close($p1);
    proc_close($p2);

    $r1 = json_decode((string)$out1, true) ?: [];
    $r2 = json_decode((string)$out2, true) ?: [];
    $winCount = (!empty($r1['success']) ? 1 : 0) + (!empty($r2['success']) ? 1 : 0);
    $lossCount = (empty($r1['success']) ? 1 : 0) + (empty($r2['success']) ? 1 : 0);

    $postStocks = $maria->query("SELECT sku, stock_qty FROM product_variants WHERE product_id = {$raceProdId}")->fetchAll(PDO::FETCH_KEY_PAIR);
    $postProdStock = (int)$maria->query("SELECT stock_qty FROM products WHERE id = {$raceProdId}")->fetchColumn();
    $resRowsCount = (int)$maria->query("SELECT COUNT(*) FROM stock_reservations WHERE product_id = {$raceProdId} AND status IN ('held','consumed')")->fetchColumn();

    v14_assert(
        $winCount === 1 && $lossCount === 1 &&
        $postProdStock === 17 &&
        (int)($postStocks['RACE-V14-R-X'] ?? -1) === 3 &&
        (int)($postStocks['RACE-V14-R-XXL'] ?? -1) === 2 &&
        (int)($postStocks['RACE-V14-G-S'] ?? -1) === 5 &&
        (int)($postStocks['RACE-V14-G-X'] ?? -1) === 0 &&
        (int)($postStocks['RACE-V14-G-XXL'] ?? -1) === 7 &&
        $resRowsCount === 5,
        'MariaDB real multi-process contention allows strictly 1 winner & rolls back loser atomically (Green/X=0, rest -1, reservations=5)',
        json_encode(['r1' => $r1, 'r2' => $r2, 'err1' => $err1, 'err2' => $err2, 'postStocks' => $postStocks, 'postProd' => $postProdStock, 'res' => $resRowsCount])
    );

    // Cleanup synthetic race rows in dtbrand_testrun
    $maria->exec("DELETE FROM stock_reservations WHERE product_id = {$raceProdId}");
    $maria->exec("DELETE FROM inventory_ledger WHERE product_id = {$raceProdId}");
    $maria->exec("DELETE FROM order_idempotency WHERE idempotency_key LIKE 'race-v14-%'");
    $maria->exec("DELETE oi FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.customer_id IN (9901, 9902)");
    $maria->exec("DELETE FROM payment_transactions WHERE order_number IN (SELECT order_number FROM orders WHERE customer_id IN (9901, 9902))");
    $maria->exec("DELETE FROM orders WHERE customer_id IN (9901, 9902)");
    $maria->exec("DELETE FROM product_variants WHERE product_id = {$raceProdId}");
    $maria->exec("DELETE FROM products WHERE id = {$raceProdId}");
    $maria->exec("DELETE FROM customers WHERE id IN (9901, 9902)");
} catch (\Throwable $me) {
    v14_assert(false, 'MariaDB multi-process concurrency setup/run', $me->getMessage());
}

echo "\n═══════════════════════════════════════════════════════════\n";
echo "V14 COMMERCE & CONCURRENCY SUMMARY: {$passed} Passed, {$failed} Failed\n";
echo "═══════════════════════════════════════════════════════════\n";
exit($failed > 0 ? 1 : 0);

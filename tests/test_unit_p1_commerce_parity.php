<?php
declare(strict_types=1);

/**
 * tests/test_unit_p1_commerce_parity.php
 * Slice P1-1 Verification Suite (isolated pdo_sqlite + subprocess checks)
 * Verifies: DT-012, DT-013, DT-014, DT-016, DT-054, Owner Decision A2
 */

require_once __DIR__ . '/../config/session.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/../src/CartManager.php';

use DTBrand\CartManager;
use DTBrand\Database;
use DTBrand\ProductCatalog;

$passed = 0;
$failed = 0;

function p11_assert(bool $cond, string $label): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  [PASS] {$label}\n";
    } else {
        $failed++;
        echo "  [FAIL] {$label}\n";
    }
}

$tmpDb = tempnam(sys_get_temp_dir(), 'dt_p11_db_') . '.sqlite';
if (file_exists($tmpDb)) {
    @unlink($tmpDb);
}

$pdo = new PDO('sqlite:' . $tmpDb);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->exec("
    CREATE TABLE categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        status TEXT DEFAULT 'active',
        display_order INTEGER DEFAULT 0
    );
    CREATE TABLE products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        name TEXT NULL,
        slug TEXT NOT NULL UNIQUE,
        sku TEXT NOT NULL UNIQUE,
        category_id INTEGER DEFAULT 1,
        category TEXT DEFAULT 'Silk Sarees',
        category_name TEXT DEFAULT 'Silk Sarees',
        fabric TEXT DEFAULT 'Silk',
        mrp REAL DEFAULT 5000,
        retail_price REAL DEFAULT 4000,
        customer_price REAL DEFAULT 4000,
        wholesale_price REAL DEFAULT 2500,
        reseller_price REAL DEFAULT 3200,
        sale_price REAL DEFAULT 0,
        full_set_retailer_price REAL NULL,
        full_set_wholesale_price REAL NULL,
        selling_type TEXT DEFAULT 'single_piece',
        moq_single INTEGER DEFAULT 1,
        moq_full_set INTEGER DEFAULT 2,
        stock_qty INTEGER DEFAULT 50,
        primary_image TEXT DEFAULT '/assets/images/no-image.svg',
        gallery_json TEXT NULL,
        colors TEXT NULL,
        size TEXT NULL,
        status TEXT DEFAULT 'in_stock',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE product_media (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        media_type TEXT DEFAULT 'image',
        url TEXT NOT NULL,
        image_url TEXT NULL,
        is_primary INTEGER DEFAULT 0,
        sort_order INTEGER DEFAULT 0
    );
    CREATE TABLE product_colors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        hex_code TEXT DEFAULT '#8A681F',
        status TEXT DEFAULT 'active'
    );
    CREATE TABLE product_sizes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        sort_order INTEGER DEFAULT 1,
        status TEXT DEFAULT 'active'
    );
    CREATE TABLE product_variants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        color_id INTEGER NULL,
        color_name TEXT NULL,
        size_id INTEGER NULL,
        size_name TEXT NULL,
        sku TEXT NULL,
        stock_qty INTEGER DEFAULT 10,
        mrp REAL NULL,
        price REAL NULL,
        retail_price REAL NULL,
        wholesale_price REAL NULL,
        reseller_price REAL NULL,
        status TEXT DEFAULT 'active'
    );
    CREATE TABLE reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        rating INTEGER DEFAULT 5,
        status TEXT DEFAULT 'approved',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE product_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        rating INTEGER DEFAULT 5,
        status TEXT DEFAULT 'approved',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT UNIQUE,
        email TEXT,
        password_hash TEXT,
        type TEXT DEFAULT 'retail',
        tier TEXT DEFAULT 'Standard',
        kyc_status TEXT DEFAULT 'unverified',
        status TEXT DEFAULT 'active',
        city TEXT DEFAULT '',
        state TEXT DEFAULT '',
        gstin TEXT DEFAULT '',
        pan TEXT DEFAULT '',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        last_login TEXT NULL
    );
    DROP TABLE IF EXISTS personal_links;
    CREATE TABLE personal_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL UNIQUE,
        code TEXT NOT NULL UNIQUE,
        title TEXT NULL,
        channel TEXT DEFAULT 'customer',
        is_private INTEGER DEFAULT 1,
        access_pin_hash TEXT NULL,
        status TEXT DEFAULT 'active',
        clicks_count INTEGER DEFAULT 0,
        signups_count INTEGER DEFAULT 0,
        orders_count INTEGER DEFAULT 0,
        revenue_generated REAL DEFAULT 0.0,
        last_visited_at TEXT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE coupons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        discount_type TEXT DEFAULT 'percentage',
        discount_value REAL DEFAULT 10,
        min_order_amount REAL DEFAULT 0,
        usage_limit INTEGER NULL,
        used_count INTEGER DEFAULT 0,
        status TEXT DEFAULT 'active'
    );
    CREATE TABLE settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key_name TEXT UNIQUE,
        value TEXT NULL,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
");

$pdo->exec("
    INSERT INTO categories (id, name, slug, status) VALUES (1, 'Silk Sarees', 'silk-sarees', 'active');
    INSERT INTO product_colors (id, name) VALUES (1, 'Crimson'), (2, 'Emerald');
    INSERT INTO product_sizes (id, name) VALUES (1, 'Free Size');
    INSERT INTO products (id, title, name, slug, sku, mrp, retail_price, customer_price, wholesale_price, reseller_price, full_set_retailer_price, full_set_wholesale_price, selling_type, stock_qty, colors, size, status) VALUES
        (1, 'Bridal Full Set Catalogue', 'Bridal Full Set Catalogue', 'bridal-full-set', 'SET-001', 10000, 7000, 7000, 4800, 6000, 6500, 4500, 'full_set', 50, '[\"Crimson\",\"Emerald\"]', '[\"Free Size\"]', 'in_stock'),
        (2, 'Single Piece Silk High', 'Single Piece Silk High', 'single-silk-high', 'SNG-002', 6000, 4500, 4800, 3200, 3600, NULL, NULL, 'single_piece', 50, '[\"Crimson\",\"Emerald\"]', '[\"Free Size\"]', 'in_stock'),
        (3, 'Single Piece Silk Low', 'Single Piece Silk Low', 'single-silk-low', 'SNG-003', 3000, 2200, 1900, 1400, 1650, NULL, NULL, 'single_piece', 30, '[\"Crimson\"]', '[\"Free Size\"]', 'in_stock');
    INSERT INTO product_variants (id, product_id, color_id, color_name, size_id, size_name, sku, stock_qty, status) VALUES
        (101, 1, 1, 'Crimson', 1, 'Free Size', 'SET-001-C', 5, 'active'),
        (102, 1, 2, 'Emerald', 1, 'Free Size', 'SET-001-E', 5, 'inactive'),
        (201, 2, 1, 'Crimson', 1, 'Free Size', 'SNG-002-C', 10, 'active'),
        (202, 2, 2, 'Emerald', 1, 'Free Size', 'SNG-002-E', 0, 'active'),
        (301, 3, 1, 'Crimson', 1, 'Free Size', 'SNG-003-C', 15, 'active');
    INSERT INTO customers (id, name, phone, email, type, status) VALUES
        (7, 'Buyer', '+91 9000000007', 'buyer7@example.com', 'retail', 'active');
");

Database::setPdo($pdo, false);
ProductCatalog::invalidateCache();

echo "Running P1-1 Commerce, Cart, Role Pricing & Parity Tests...\n";

// 1. DT-012 & A2: Full Set incomplete / inactive / stock blocking + no client lot_type coercion
$fsGuest = CartManager::validateAndRecalculateCart([['id' => 1, 'qty' => 1, 'lot_type' => 'full_set']], 'guest');
p11_assert(!$fsGuest['success'], 'DT-012: Guest rejected from ordering Full Set');

$fsInactive = CartManager::validateAndRecalculateCart([['id' => 1, 'qty' => 1, 'lot_type' => 'full_set']], 'wholesale');
p11_assert(
    !$fsInactive['success'] && stripos(implode(' ', $fsInactive['errors']), 'incomplete') !== false,
    'A2/DT-012: Wholesaler blocked from ordering Full Set when one assortment variant is inactive'
);

$pdo->exec("UPDATE product_variants SET status = 'active', stock_qty = 1 WHERE id = 102");
ProductCatalog::invalidateCache();
$fsLowVar = CartManager::validateAndRecalculateCart([['id' => 1, 'qty' => 2, 'lot_type' => 'full_set']], 'wholesale');
p11_assert(
    !$fsLowVar['success'] && stripos(implode(' ', $fsLowVar['errors']), 'incomplete') !== false,
    'A2/DT-012: Wholesaler blocked from ordering 2 Full Sets when a variant lacks 2 pcs'
);

$pdo->exec("UPDATE product_variants SET stock_qty = 5 WHERE id = 102");
ProductCatalog::invalidateCache();
$fsValid = CartManager::validateAndRecalculateCart([['id' => 1, 'qty' => 1, 'lot_type' => 'full_set']], 'wholesale');
p11_assert(
    $fsValid['success'] && (int)$fsValid['items'][0]['full_set_pieces'] === 2 && (float)$fsValid['items'][0]['set_price'] === 9000.0,
    'DT-012: Complete Full Set passes for wholesale when all assortment variants are active & stocked'
);

$spoofLot = CartManager::validateAndRecalculateCart([['id' => 3, 'qty' => 1, 'lot_type' => 'full_set']], 'wholesale');
p11_assert(!$spoofLot['success'] && stripos(implode(' ', $spoofLot['errors']), 'Single Piece only') !== false, 'DT-012: Rejects client lot_type=full_set override on single_piece product');

// Variant strict resolution + MCQ component check
$badVariant = CartManager::validateAndRecalculateCart([['id' => 2, 'qty' => 1, 'color' => 'Royal Blue', 'size' => 'XXL']], 'customer');
p11_assert(!$badVariant['success'] && stripos(implode(' ', $badVariant['errors']), 'does not exist') !== false, 'DT-012: Rejects non-existent variant without falling back to aggregate stock_qty');

$oosVariant = CartManager::validateAndRecalculateCart([['id' => 2, 'qty' => 1, 'color' => 'Emerald', 'size' => 'Free Size']], 'customer');
p11_assert(!$oosVariant['success'] && stripos(implode(' ', $oosVariant['errors']), 'out of stock') !== false, 'DT-012: Rejects out-of-stock selected variant (Emerald stock 0)');

$incompleteMcq = CartManager::validateAndRecalculateCart([['id' => 2, 'qty' => 2, 'color' => 'Crimson', 'size' => 'Free Size']], 'wholesale');
p11_assert(!$incompleteMcq['success'] && stripos(implode(' ', $incompleteMcq['errors']), 'incomplete') !== false, 'A2/DT-012: Wholesaler MCQ blocked when assortment variant Emerald has 0 stock');

$okSingle = CartManager::validateAndRecalculateCart([['id' => 2, 'qty' => 2, 'color' => 'Crimson', 'size' => 'Free Size']], 'customer');
p11_assert($okSingle['success'] && (float)$okSingle['subtotal'] === 9600.0, 'DT-012: Valid active variant single-piece order succeeds cleanly');

$guestNoVar = CartManager::validateAndRecalculateCart([['id' => 2, 'qty' => 1]], 'customer');
p11_assert(!$guestNoVar['success'] && stripos(implode(' ', $guestNoVar['errors']), 'does not exist') !== false, 'DT-012: Multi-variant product still rejects omitted variant for retail customer');

$pdo->exec("UPDATE product_variants SET stock_qty = 10 WHERE id = 202");
ProductCatalog::invalidateCache();
$wsMcqApiOk = CartManager::validateAndRecalculateCart([['id' => 2, 'qty' => 2, 'lot_type' => 'single']], 'wholesale');
$wsMcqUiOk = CartManager::validateAndRecalculateCart([['id' => 2, 'qty' => 2, 'color' => 'All Colors (2)', 'size' => 'All Sizes (1)', 'lot_type' => 'single']], 'wholesale');
$wsMcqBadVar = CartManager::validateAndRecalculateCart([['id' => 2, 'qty' => 2, 'color' => 'Royal Blue', 'size' => 'XXL', 'lot_type' => 'single']], 'wholesale');
p11_assert(
    $wsMcqApiOk['success']
    && (float)$wsMcqApiOk['subtotal'] === 6400.0
    && $wsMcqUiOk['success']
    && (float)$wsMcqUiOk['subtotal'] === 6400.0
    && !$wsMcqBadVar['success']
    && stripos(implode(' ', $wsMcqBadVar['errors']), 'does not exist') !== false,
    'DT-012: Wholesale MCQ assortment lot (omitted or All Colors/Sizes) succeeds while invalid explicit variant fails'
);

// 2. DT-014: ProductCatalog::maskRolePrices + sort after mask + Worker utils parity
$guestProd = ProductCatalog::getById(2);
ProductCatalog::maskRolePrices($guestProd, 'guest', false);
p11_assert(
    $guestProd['trade_price'] === null
    && $guestProd['wholesale_price'] === null
    && $guestProd['retail_price'] === null
    && $guestProd['boutique_margin'] === null,
    'DT-014: maskRolePrices sets trade_price, retail_price, wholesale_price, boutique_margin to null for guest'
);

$wsProd = ProductCatalog::getById(2);
ProductCatalog::maskRolePrices($wsProd, 'wholesale', false);
p11_assert(
    $wsProd['retail_price'] === null
    && $wsProd['effective_retail_price'] === null
    && $wsProd['boutique_margin'] === null
    && $wsProd['reseller_margin'] === null
    && $wsProd['trade_price'] === null
    && (float)$wsProd['wholesale_price'] === 3200.0,
    'DT-014: maskRolePrices strips residual retail/margin fields for wholesale while keeping wholesale_price'
);

// Helper subprocess to invoke PHP files cleanly against SQLite
function run_p11_api(string $relPath, string $sqlitePath, array $opts = []): array
{
    $root = str_replace('\\', '/', realpath(__DIR__ . '/..'));
    $target = $root . '/' . ltrim($relPath, '/');
    $sqliteVar = var_export($sqlitePath, true);
    $sessionVar = var_export($opts['session'] ?? [], true);
    $getVar = var_export($opts['get'] ?? [], true);
    $postVar = var_export($opts['post'] ?? [], true);
    $methodVar = var_export($opts['method'] ?? 'GET', true);
    $optsIpVar = var_export($opts['ip'] ?? '127.0.0.1', true);

    $script = <<<PHP
<?php
\$_SERVER['REQUEST_METHOD'] = {$methodVar};
\$_SERVER['REMOTE_ADDR'] = {$optsIpVar};
\$_SERVER['HTTP_HOST'] = 'localhost';
\$_SERVER['DOCUMENT_ROOT'] = '{$root}';
\$_GET = {$getVar};
\$_POST = {$postVar};
\$_REQUEST = array_merge(\$_GET, \$_POST);
\$_SESSION = {$sessionVar};
require_once '{$root}/config/session.php';
require_once '{$root}/src/Database.php';
\$sqlite = new PDO('sqlite:' . {$sqliteVar});
\$sqlite->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
\\DTBrand\\Database::setPdo(\$sqlite, false);
register_shutdown_function(function() {
    \$body = ob_get_clean();
    \$status = http_response_code();
    echo '__P11_SPLIT__' . json_encode(['status' => (\$status && \$status > 0) ? (int)\$status : 200, 'body' => \$body]);
});
ob_start();
require '{$target}';
PHP;
    $tmp = tempnam(sys_get_temp_dir(), 'dt_p11_') . '.php';
    file_put_contents($tmp, $script);
    $out = shell_exec('php ' . escapeshellarg($tmp) . ' 2>&1');
    @unlink($tmp);
    $parts = explode('__P11_SPLIT__', (string)$out);
    if (count($parts) >= 2) {
        $meta = json_decode($parts[1], true) ?: [];
        $body = (string)($meta['body'] ?? '');
        return ['status' => (int)($meta['status'] ?? 200), 'body' => $body, 'json' => json_decode($body, true)];
    }
    return ['status' => 0, 'body' => (string)$out, 'json' => null];
}

// Subprocess sort test on api/products.php
$sortAsc = run_p11_api('api/products.php', $tmpDb, ['get' => ['sort' => 'price_asc']]);
$sortedIds = array_map(static fn($x) => (int)($x['id'] ?? 0), $sortAsc['json']['products'] ?? []);
p11_assert($sortAsc['status'] === 200 && $sortedIds === [3, 2], 'DT-014: api/products.php sort=price_asc orders by visible effective price [3 (1900), 2 (4800)]');

// 3. DT-016: api/auth.php?action=me + api/auth/index.php parity
$meAnon = run_p11_api('api/auth.php', $tmpDb, ['get' => ['action' => 'me']]);
p11_assert(
    $meAnon['status'] === 200
    && !empty($meAnon['json']['success'])
    && $meAnon['json']['authenticated'] === false
    && !empty($meAnon['json']['csrf_token']),
    'DT-016: api/auth.php?action=me returns success + csrf_token for unauthenticated callers'
);

$meAuth = run_p11_api('api/auth.php', $tmpDb, [
    'get' => ['action' => 'me'],
    'session' => ['user_logged_in' => true, 'user' => ['id' => 7, 'name' => 'Buyer', 'type' => 'retail', 'status' => 'active']],
]);
p11_assert(
    $meAuth['status'] === 200
    && !empty($meAuth['json']['success'])
    && $meAuth['json']['authenticated'] === true,
    'DT-016: api/auth.php?action=me returns authenticated user payload cleanly (got status=' . $meAuth['status'] . ' body=' . substr(trim((string)$meAuth['body']), 0, 120) . ')'
);

$idxB2bReg = run_p11_api('api/auth/index.php', $tmpDb, [
    'method' => 'POST',
    'ip' => '198.51.100.' . random_int(10, 240),
    'post' => [
        'action' => 'register',
        'name' => 'Test Mill',
        'phone' => '9876543211',
        'password' => 'SecretPass123',
        'type' => 'wholesale',
    ],
]);
p11_assert(
    $idxB2bReg['status'] === 201
    && !empty($idxB2bReg['json']['pending_approval'])
    && empty($idxB2bReg['json']['csrf_token']),
    'DT-016/A2: api/auth/index.php enforces pending KYC status (201) on B2B registration without active session (got status=' . $idxB2bReg['status'] . ' body=' . substr(trim((string)$idxB2bReg['body']), 0, 120) . ')'
);

// 4. DT-054: Guest rendering of wholesale.php / retailer.php / reseller.php must not leak B2B allProducts
foreach (['wholesale.php', 'retailer.php', 'reseller.php'] as $b2bPage) {
    $rendered = run_p11_api($b2bPage, $tmpDb, ['method' => 'GET']);
    $hasEmptyAll = strpos($rendered['body'], 'window.allProducts = [];') !== false;
    $hasWsJsonEmpty = strpos($rendered['body'], 'id="ws-catalog-data">[]<') !== false;
    p11_assert(
        $hasEmptyAll && $hasWsJsonEmpty,
        "DT-054: {$b2bPage} serves empty catalog data to unauthenticated guests"
    );
}

// 5. DT-012/DT-013/DT-014/DT-054 static JS checks on Worker files
$apiHandlersSrc = (string)file_get_contents(__DIR__ . '/../cloudflare/lib/api-handlers.js');
$workerSrc = (string)file_get_contents(__DIR__ . '/../cloudflare/worker.js');
$utilsSrc = str_replace(["\r\n", "\r"], "\n", (string)file_get_contents(__DIR__ . '/../cloudflare/lib/utils.js'));
p11_assert(
    strpos($apiHandlersSrc, 'sold as Single Piece only') !== false
    && strpos($apiHandlersSrc, 'calculateAssortmentQuote') !== false
    && strpos($apiHandlersSrc, 'isWholesaleAssortmentLot') !== false
    && strpos($utilsSrc, 'is incomplete') !== false,
    'DT-012: Worker validateAndPriceCartOrOrderItems enforces Full Set & MCQ assortment integrity'
);
$cartRoutes = (string)file_get_contents(__DIR__ . '/../cloudflare/lib/routes/storefront-cart.js');
p11_assert(
    str_contains($apiHandlersSrc, "from './routes/storefront-cart.js'")
    && str_contains($apiHandlersSrc, 'await handleStorefrontCartRoutes(')
    && str_contains($cartRoutes, "path === '/api/cart.php'")
    && str_contains($cartRoutes, "action === 'merge'")
    && str_contains($cartRoutes, "action === 'update'")
    && str_contains($cartRoutes, "action === 'remove'")
    && str_contains($cartRoutes, 'FROM cart_items')
    && str_contains($cartRoutes, 'DELETE FROM cart_items')
    && str_contains($cartRoutes, 'INSERT INTO cart_items'),
    'DT-013: Worker /api/cart.php implements full cart_items CRUD persistence'
);
p11_assert(
    strpos($utilsSrc, "delete out.trade_price;\n        if (sellingType === 'full_set')") !== false
    && strpos($workerSrc, 'window.b2bAccessRequired =') !== false
    && strpos($workerSrc, 'window\\.allProducts\\s*=\\s*\\[') !== false,
    'DT-014/DT-054: Worker utils mask role margins and worker.js scrubs static allProducts for unauthorized B2B routes'
);

Database::setPdo(null, false);
@unlink($tmpDb);

echo "\nP1-1 Summary: {$passed} PASSED, {$failed} FAILED\n";
exit($failed > 0 ? 1 : 0);

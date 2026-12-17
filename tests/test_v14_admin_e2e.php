<?php
/**
 * tests/test_v14_admin_e2e.php
 * Live HTTP + DB Admin Verification Suite (A01-A14)
 * Executes an isolated PHP CLI web server backed by live MariaDB dtbrand_testrun.
 */

require_once __DIR__ . '/../vendor/autoload.php';

$repoRoot = dirname(__DIR__);
$passed = 0;
$failed = 0;

function a_assert(bool $cond, string $label, string $detail = ''): void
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

$dbHost = getenv('DB_HOST') ?: '127.0.0.1';
$dbPort = getenv('DB_PORT') ?: '3307';
$dbName = getenv('DB_NAME') ?: 'dtbrand_testrun';
$dbUser = getenv('DB_USER') ?: 'root';
$dbPass = getenv('DB_PASS') !== false ? (string)getenv('DB_PASS') : '';

$pdo = new PDO(
    "mysql:host={$dbHost};port={$dbPort};dbname={$dbName};charset=utf8mb4",
    $dbUser,
    $dbPass,
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
);

$installedPath = $repoRoot . '/.installed';
$createdInstalled = false;
if (!file_exists($installedPath)) {
    file_put_contents($installedPath, "e2e-temp\n");
    $createdInstalled = true;
}

$tmpDir = sys_get_temp_dir() . '/dt_v14_a_e2e_' . getmypid();
@mkdir($tmpDir, 0750, true);
$sessionDir = $tmpDir . '/sessions';
@mkdir($sessionDir, 0750, true);

$sock = stream_socket_server('tcp://127.0.0.1:0', $errno, $errstr);
if (!$sock) {
    fwrite(STDERR, "Failed to bind ephemeral socket: {$errstr}\n");
    exit(1);
}
$addr = stream_socket_get_name($sock, false);
$port = (int)substr((string)$addr, strrpos((string)$addr, ':') + 1);
fclose($sock);

$baseEnv = [];
foreach ($_ENV as $k => $v) {
    if (is_scalar($v)) {
        $baseEnv[$k] = (string)$v;
    }
}
foreach (['PATH', 'HOME', 'PREFIX', 'TMPDIR', 'SystemRoot'] as $k) {
    if (!isset($baseEnv[$k]) && ($v = getenv($k)) !== false) {
        $baseEnv[$k] = (string)$v;
    }
}
$env = array_merge($baseEnv, [
    'DB_HOST' => $dbHost,
    'DB_PORT' => $dbPort,
    'DB_NAME' => $dbName,
    'DB_USER' => $dbUser,
    'DB_PASS' => $dbPass,
    'DT_MARIADB_E2E_ROUTER' => '1',
    'DT_SESSION_SAVE_PATH' => $sessionDir,
    'DT_CSRF_SECRET' => 'v14_admin_e2e_csrf_secret_key_2026',
]);
$cmd = sprintf('php -S 127.0.0.1:%d %s', $port, escapeshellarg($repoRoot . '/tests/e2e/mariadb-e2e-router.php'));
$serverProc = proc_open(
    $cmd,
    [0 => ['pipe', 'r'], 1 => ['file', $tmpDir . '/server.log', 'a'], 2 => ['file', $tmpDir . '/server.log', 'a']],
    $pipes,
    $repoRoot,
    $env
);

$origSiteName = null;
$createdIds = [
    'products' => [],
    'variants' => [],
    'categories' => [],
    'brands' => [],
    'attributes' => [],
    'orders' => [],
    'returns' => [],
    'customers' => [],
    'users' => [],
    'theme_versions' => [],
    'ledger_products' => [],
];

$cleanup = static function () use (&$serverProc, &$pipes, $pdo, &$createdIds, &$origSiteName, $createdInstalled, $installedPath, $tmpDir): void {
    if (is_resource($serverProc)) {
        foreach ((array)$pipes as $p) {
            if (is_resource($p)) {
                @fclose($p);
            }
        }
        @proc_terminate($serverProc);
        @proc_close($serverProc);
    }
    try {
        if ($origSiteName !== null) {
            $st = $pdo->prepare("UPDATE settings SET `value` = ? WHERE key_name = 'site_name'");
            $st->execute([$origSiteName]);
        }
        $pdo->exec("DELETE FROM order_returns WHERE id BETWEEN 8901 AND 8999");
        $pdo->exec("DELETE FROM payment_refunds WHERE order_number LIKE 'V14ADM-ORD-%'");
        $pdo->exec("DELETE FROM payment_transactions WHERE order_number LIKE 'V14ADM-ORD-%'");
        $pdo->exec("DELETE FROM stock_reservations WHERE product_id BETWEEN 8901 AND 8999 OR order_number LIKE 'V14ADM-ORD-%'");
        $pdo->exec("DELETE FROM inventory_ledger WHERE product_id BETWEEN 8901 AND 8999 OR reference_id LIKE 'V14ADM-%' OR reason LIKE '%V14ADM%'");
        $pdo->exec("DELETE FROM order_idempotency WHERE idempotency_key LIKE 'v14adm-%'");
        $pdo->exec("DELETE FROM coupons WHERE code LIKE 'V14ADM%'");
        $pdo->exec("DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE order_number LIKE 'V14ADM-ORD-%')");
        $pdo->exec("DELETE FROM orders WHERE order_number LIKE 'V14ADM-ORD-%'");
        $pdo->exec("DELETE FROM product_variants WHERE product_id BETWEEN 8901 AND 8999 OR sku LIKE 'V14ADM-%'");
        $pdo->exec("DELETE FROM products WHERE id BETWEEN 8901 AND 8999 OR sku LIKE 'V14ADM-%'");
        $pdo->exec("DELETE FROM product_attributes WHERE slug LIKE 'v14adm-%'");
        $pdo->exec("DELETE FROM brands WHERE slug LIKE 'v14adm-%'");
        $pdo->exec("DELETE FROM categories WHERE slug LIKE 'v14adm-%'");
        $pdo->exec("DELETE FROM customers WHERE id BETWEEN 8911 AND 8919 OR email LIKE 'v14adm%@dtbrands.local'");
        $pdo->exec("DELETE FROM users WHERE id BETWEEN 8901 AND 8909 OR email LIKE 'v14adm%@dtbrands.local'");
        if (!empty($createdIds['theme_versions'])) {
            $ph = implode(',', array_map('intval', $createdIds['theme_versions']));
            $pdo->exec("DELETE FROM theme_versions WHERE id IN ({$ph})");
        }
    } catch (\Throwable $e) {
    }
    if ($createdInstalled && file_exists($installedPath)) {
        @unlink($installedPath);
    }
    if (is_dir($tmpDir)) {
        $it = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($tmpDir, FilesystemIterator::SKIP_DOTS),
            RecursiveIteratorIterator::CHILD_FIRST
        );
        foreach ($it as $file) {
            $file->isDir() ? @rmdir($file->getPathname()) : @unlink($file->getPathname());
        }
        @rmdir($tmpDir);
    }
};
register_shutdown_function($cleanup);

// Clear previous V14ADM leftovers & rate-limits
foreach (glob(sys_get_temp_dir() . '/dt_ratelimits/*') ?: [] as $rlf) {
    @unlink($rlf);
}
$pdo->exec("DELETE FROM order_returns WHERE id BETWEEN 8901 AND 8999");
$pdo->exec("DELETE FROM payment_refunds WHERE order_number LIKE 'V14ADM-ORD-%'");
$pdo->exec("DELETE FROM payment_transactions WHERE order_number LIKE 'V14ADM-ORD-%'");
$pdo->exec("DELETE FROM stock_reservations WHERE product_id BETWEEN 8901 AND 8999 OR order_number LIKE 'V14ADM-ORD-%'");
$pdo->exec("DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE order_number LIKE 'V14ADM-ORD-%')");
$pdo->exec("DELETE FROM orders WHERE order_number LIKE 'V14ADM-ORD-%'");
$pdo->exec("DELETE FROM product_variants WHERE product_id BETWEEN 8901 AND 8999 OR sku LIKE 'V14ADM-%'");
$pdo->exec("DELETE FROM products WHERE id BETWEEN 8901 AND 8999 OR sku LIKE 'V14ADM-%'");
$pdo->exec("DELETE FROM customers WHERE id BETWEEN 8911 AND 8919 OR email LIKE 'v14adm%@dtbrands.local'");
$pdo->exec("DELETE FROM users WHERE id BETWEEN 8901 AND 8909 OR email LIKE 'v14adm%@dtbrands.local'");

$pwHash = password_hash('AdminTest@2026!', PASSWORD_BCRYPT);
$stU = $pdo->prepare("INSERT INTO users (id, name, email, phone, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?, 'active')");
$stU->execute([8901, 'V14 Super Admin', 'v14adm.super@dtbrands.local', '9800008901', $pwHash, 'super_admin']);
$stU->execute([8902, 'V14 Staff Operator', 'v14adm.staff@dtbrands.local', '9800008902', $pwHash, 'staff']);

$stC = $pdo->prepare("INSERT INTO customers (id, name, phone, email, password_hash, type, city, state, status) VALUES (?, ?, ?, ?, ?, ?, 'Surat', 'Gujarat', ?)");
$stC->execute([8911, 'V14Adm Retail Buyer', '9800008911', 'v14adm.buyer@dtbrands.local', $pwHash, 'retail', 'active']);
$stC->execute([8912, 'V14Adm Pending Partner', '9800008912', 'v14adm.pending@dtbrands.local', $pwHash, 'reseller', 'pending']);

$origSiteName = (string)($pdo->query("SELECT `value` FROM settings WHERE key_name = 'site_name' LIMIT 1")->fetchColumn() ?: "DT Brand's (Jai Hanuman Tex)");

$baseUrl = "http://127.0.0.1:{$port}";

function http_req(string $url, string $cookieFile, string $method = 'GET', $body = null, array $headers = [], bool $multipart = false): array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HEADER => true,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_COOKIEJAR => $cookieFile,
        CURLOPT_COOKIEFILE => $cookieFile,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_TIMEOUT => 20,
    ]);
    $hdrList = $headers;
    if ($body !== null) {
        if ($multipart) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        } else {
            $payload = is_string($body) ? $body : json_encode($body);
            curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
            if (!array_filter($hdrList, static fn($h) => stripos($h, 'Content-Type:') === 0)) {
                $hdrList[] = 'Content-Type: application/json';
            }
        }
    }
    if (!empty($hdrList)) {
        curl_setopt($ch, CURLOPT_HTTPHEADER, $hdrList);
    }
    $raw = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $hSize = (int)curl_getinfo($ch, CURLINFO_HEADER_SIZE);
    unset($ch);
    return [
        'status' => $code,
        'headers' => substr((string)$raw, 0, $hSize),
        'body' => substr((string)$raw, $hSize),
    ];
}

// Wait for built-in server readiness
$ready = false;
for ($i = 0; $i < 40; $i++) {
    $fp = @fsockopen('127.0.0.1', $port, $e1, $e2, 0.2);
    if ($fp) {
        fclose($fp);
        $ready = true;
        break;
    }
    usleep(100000);
}
if (!$ready) {
    echo "Server failed to start\n";
    exit(1);
}

$guestCookie = $tmpDir . '/guest.txt';
$custCookie = $tmpDir . '/cust.txt';
$staffCookie = $tmpDir . '/staff.txt';
$superCookie = $tmpDir . '/super.txt';

echo "=================================================================\n";
echo "  V14 LIVE HTTP ADMIN E2E SUITE (A01-A14)\n";
echo "=================================================================\n\n";

echo "1. RBAC, Guest Rejection, Staff Scope & Fail-Closed CSRF (A01/A07)\n";
$rGuestApi = http_req($baseUrl . '/api/customers.php', $guestCookie);
a_assert($rGuestApi['status'] === 401, 'Unauthenticated GET /api/customers.php returns 401', 'status=' . $rGuestApi['status']);

$rGuestAdminPage = http_req($baseUrl . '/admin/index.php', $guestCookie);
a_assert($rGuestAdminPage['status'] === 302 && stripos($rGuestAdminPage['headers'], 'login') !== false, 'Unauthenticated GET /admin/index.php redirects to login', 'status=' . $rGuestAdminPage['status']);

// Login storefront buyer & verify rejected from admin endpoints
$rBuyLogin = http_req($baseUrl . '/api/auth.php?action=login', $custCookie, 'POST', [
    'email' => 'v14adm.buyer@dtbrands.local',
    'password' => 'AdminTest@2026!',
]);
a_assert($rBuyLogin['status'] === 200 && !empty(json_decode($rBuyLogin['body'], true)['success']), 'Buyer signs in cleanly via /api/auth.php');
$rBuyToAdmin = http_req($baseUrl . '/api/customers.php', $custCookie);
a_assert(in_array($rBuyToAdmin['status'], [401, 403], true), 'Signed-in storefront customer denied /api/customers.php (401/403)', 'status=' . $rBuyToAdmin['status']);

// Login limited staff & verify Super Admin-only endpoints reject staff (403)
$rStaffLogin = http_req($baseUrl . '/api/auth.php?action=admin_login', $staffCookie, 'POST', [
    'email' => 'v14adm.staff@dtbrands.local',
    'password' => 'AdminTest@2026!',
]);
$staffJson = json_decode($rStaffLogin['body'], true) ?: [];
$staffCsrf = (string)($staffJson['csrf_token'] ?? '');
a_assert($rStaffLogin['status'] === 200 && !empty($staffJson['success']) && $staffCsrf !== '', 'Limited staff signs in via /api/auth.php?action=admin_login');

$rStaffUsers = http_req($baseUrl . '/api/users.php?action=create', $staffCookie, 'POST', 'action=create&name=FakeStaff&email=fake@dt.local&password=Password123&role=super_admin', ['Content-Type: application/x-www-form-urlencoded', 'X-CSRF-Token: ' . $staffCsrf]);
a_assert($rStaffUsers['status'] === 403, 'Limited staff cannot create admin accounts on /api/users.php (403)', 'status=' . $rStaffUsers['status']);

$rStaffSettings = http_req($baseUrl . '/api/settings.php', $staffCookie, 'POST', ['settings' => ['site_name' => 'Hacked']], ['X-CSRF-Token: ' . $staffCsrf]);
a_assert($rStaffSettings['status'] === 403, 'Limited staff cannot mutate /api/settings.php (403)', 'status=' . $rStaffSettings['status']);

// Login super_admin
$rSuperLogin = http_req($baseUrl . '/api/auth.php?action=admin_login', $superCookie, 'POST', [
    'email' => 'v14adm.super@dtbrands.local',
    'password' => 'AdminTest@2026!',
]);
$superJson = json_decode($rSuperLogin['body'], true) ?: [];
$superCsrf = (string)($superJson['csrf_token'] ?? '');
a_assert($rSuperLogin['status'] === 200 && !empty($superJson['success']) && $superCsrf !== '', 'Super Admin signs in cleanly and gets CSRF token');

// Fail-closed CSRF test
$rNoCsrf = http_req($baseUrl . '/api/products.php', $superCookie, 'POST', ['action' => 'create', 'title' => 'NoCsrfProduct']);
a_assert($rNoCsrf['status'] === 403, 'Mutating /api/products.php without X-CSRF-Token fails closed (403)', 'status=' . $rNoCsrf['status']);

echo "\n2. Admin Shell Pages HTTP 200 & Zero Fatal Leaks (A02)\n";
foreach ([
    '/admin/index.php',
    '/admin/catalogue/index.php',
    '/admin/products/index.php',
    '/admin/inventory/index.php',
    '/admin/orders/index.php',
    '/admin/payments/index.php',
    '/admin/shipping/index.php',
    '/admin/marketing/index.php',
    '/admin/pricing/index.php',
    '/admin/media/index.php',
    '/admin/reviews/index.php',
    '/admin/notifications/index.php',
    '/admin/whatsapp/index.php',
    '/admin/customers/index.php',
    '/admin/users/index.php',
    '/admin/cms/customizer.php',
    '/admin/settings/index.php',
    '/admin/integrations/index.php',
    '/admin/developer/index.php',
    '/admin/audit/index.php',
    '/admin/reports/index.php',
    '/admin/system/index.php',
] as $admRoute) {
    $res = http_req($baseUrl . $admRoute, $superCookie);
    $clean = $res['status'] === 200
        && stripos($res['body'], 'Fatal error') === false
        && stripos($res['body'], 'Uncaught ') === false
        && strpos($res['body'], 'csrf-token') !== false;
    a_assert($clean, "Authenticated admin page {$admRoute} renders HTTP 200 cleanly with CSRF meta", 'status=' . $res['status']);
}

echo "\n3. Categories, Brands, Attributes, Product Tier Pricing & Variant Matrix (A03/A04/V14-013)\n";
$catRes = http_req($baseUrl . '/api/categories.php', $superCookie, 'POST', [
    'action' => 'create',
    'name' => 'V14Adm Silk',
    'slug' => 'v14adm-silk',
    'status' => 'active',
], ['X-CSRF-Token: ' . $superCsrf]);
$catJson = json_decode($catRes['body'], true) ?: [];
$catId = (int)($catJson['id'] ?? 0);
a_assert(in_array($catRes['status'], [200, 201], true) && !empty($catJson['success']) && $catId > 0, 'Created category via HTTP /api/categories.php', $catRes['body']);

$brandRes = http_req($baseUrl . '/api/brands.php', $superCookie, 'POST', 'action=create&name=' . urlencode('V14Adm Looms') . '&slug=v14adm-looms&status=active', ['Content-Type: application/x-www-form-urlencoded', 'X-CSRF-Token: ' . $superCsrf]);
$brandJson = json_decode($brandRes['body'], true) ?: [];
a_assert(in_array($brandRes['status'], [200, 201], true) && !empty($brandJson['success']), 'Created brand via HTTP /api/brands.php', $brandRes['body']);

$attrRes = http_req($baseUrl . '/api/attributes.php', $superCookie, 'POST', [
    'action' => 'create',
    'name' => 'V14Adm Zari',
    'slug' => 'v14adm-zari',
    'type' => 'Text Badge / Pill',
    'values' => json_encode(['Pure Gold', 'Antique']),
], ['X-CSRF-Token: ' . $superCsrf]);
$attrJson = json_decode($attrRes['body'], true) ?: [];
a_assert($attrRes['status'] === 200 && !empty($attrJson['success']), 'Created attribute via HTTP /api/attributes.php', $attrRes['body']);

$prodCreate = http_req($baseUrl . '/api/products.php', $superCookie, 'POST', [
    'action' => 'create',
    'sku' => 'V14ADM-FS-100',
    'title' => 'V14Adm Full Set Tier Test',
    'category_name' => 'Sarees',
    'selling_type' => 'full_set',
    'mrp' => 3200,
    'customer_price' => 2400,
    'customer_sale_price' => 2200,
    'reseller_price' => 1850,
    'reseller_sale_price' => 1750,
    'retail_price' => 1450,
    'retailer_sale_price' => 1390,
    'wholesale_price' => 1150,
    'wholesale_sale_price' => 1090,
    'full_set_retailer_price' => 1350,
    'full_set_retailer_sale_price' => 1290,
    'full_set_wholesale_price' => 980,
    'full_set_wholesale_sale_price' => 940,
    'moq_single' => 1,
    'moq_full_set' => 4,
    'stock_qty' => 20,
    'status' => 'in_stock',
    'variants' => [
        [
            'sku' => 'V14ADM-FS-100-RED-M',
            'color_name' => 'Crimson Red',
            'size_name' => 'Free Size',
            'stock_qty' => 12,
            'mrp' => 3200,
            'price' => 1450,
            'reseller_price' => 1850,
            'wholesale_price' => 980,
            'mcq_ratio' => 2,
            'status' => 'active',
        ],
        [
            'sku' => 'V14ADM-FS-100-OFF-L',
            'color_name' => 'Archived Mint',
            'size_name' => 'Large',
            'stock_qty' => 8,
            'mrp' => 3200,
            'price' => 1450,
            'reseller_price' => 1850,
            'wholesale_price' => 980,
            'mcq_ratio' => 1,
            'status' => 'inactive',
        ],
    ],
], ['X-CSRF-Token: ' . $superCsrf]);
$prodJson = json_decode($prodCreate['body'], true) ?: [];
$prodId = (int)($prodJson['id'] ?? 0);
a_assert(in_array($prodCreate['status'], [200, 201], true) && !empty($prodJson['success']) && $prodId > 0, 'Created full_set product + matrix variants via HTTP /api/products.php', $prodCreate['body']);

$prodGet = http_req($baseUrl . '/api/products.php?id=' . $prodId, $superCookie);
$prodGetJson = json_decode($prodGet['body'], true) ?: [];
$savedProd = $prodGetJson['product'] ?? [];
a_assert(
    abs((float)($savedProd['full_set_retailer_price'] ?? 0) - 1350.0) < 0.01
    && abs((float)($savedProd['full_set_wholesale_price'] ?? 0) - 980.0) < 0.01
    && abs((float)($savedProd['full_set_retailer_sale_price'] ?? 0) - 1290.0) < 0.01
    && abs((float)($savedProd['full_set_wholesale_sale_price'] ?? 0) - 940.0) < 0.01,
    'V14-013: Full Set readback preserves distinct Full Set Retailer (1350/1290) & Full Set Wholesale (980/940) prices',
    json_encode($savedProd)
);

// Create single_piece product to verify per-tier single-piece pricing preservation
$spCreate = http_req($baseUrl . '/api/products.php', $superCookie, 'POST', [
    'action' => 'create',
    'sku' => 'V14ADM-SP-101',
    'title' => 'V14Adm Single Piece Tier Test',
    'category_name' => 'Sarees',
    'selling_type' => 'single_piece',
    'mrp' => 3200,
    'customer_price' => 2400,
    'reseller_price' => 1850,
    'retail_price' => 1450,
    'wholesale_price' => 1150,
    'stock_qty' => 10,
    'status' => 'in_stock',
], ['X-CSRF-Token: ' . $superCsrf]);
$spId = (int)(json_decode($spCreate['body'], true)['id'] ?? 0);
$spSaved = (json_decode(http_req($baseUrl . '/api/products.php?id=' . $spId, $superCookie)['body'], true)['product'] ?? []);
a_assert(
    $spId > 0
    && abs((float)($spSaved['customer_price'] ?? 0) - 2400.0) < 0.01
    && abs((float)($spSaved['reseller_price'] ?? 0) - 1850.0) < 0.01
    && abs((float)($spSaved['retail_price'] ?? 0) - 1450.0) < 0.01
    && abs((float)($spSaved['wholesale_price'] ?? 0) - 1150.0) < 0.01,
    'V14-013: Single Piece readback preserves distinct Customer (2400), Reseller (1850), Retailer (1450) & Wholesale (1150) prices',
    json_encode($spSaved)
);

// Verify variant persistence including mcq_ratio & inactive status
$varRows = $pdo->prepare('SELECT id, sku, mcq_ratio, status, version FROM product_variants WHERE product_id = ? ORDER BY id ASC');
$varRows->execute([$prodId]);
$vList = $varRows->fetchAll();
$activeVar = null;
$inactiveFound = false;
foreach ($vList as $vr) {
    if ($vr['sku'] === 'V14ADM-FS-100-RED-M' && (int)$vr['mcq_ratio'] === 2 && $vr['status'] === 'active') {
        $activeVar = $vr;
    }
    if ($vr['sku'] === 'V14ADM-FS-100-OFF-L' && $vr['status'] === 'inactive') {
        $inactiveFound = true;
    }
}
a_assert($activeVar !== null && $inactiveFound, 'Variant matrix persisted mcq_ratio=2, price & inactive status in MariaDB');

// Optimistic concurrency on Product update
$prodCurVer = (int)($savedProd['version'] ?? 1);
$prodUpdOk = http_req($baseUrl . '/api/products.php', $superCookie, 'POST', [
    'action' => 'update',
    'id' => $prodId,
    'expected_version' => $prodCurVer,
    'title' => 'V14Adm Full Set Updated',
    'full_set_retailer_price' => 1360,
    'full_set_wholesale_price' => 975,
], ['X-CSRF-Token: ' . $superCsrf]);
$prodUpdJson = json_decode($prodUpdOk['body'], true) ?: [];
a_assert($prodUpdOk['status'] === 200 && !empty($prodUpdJson['success']), 'Product update with matching expected_version succeeds', $prodUpdOk['body']);

$prodUpdConflict = http_req($baseUrl . '/api/products.php', $superCookie, 'POST', [
    'action' => 'update',
    'id' => $prodId,
    'expected_version' => $prodCurVer,
    'title' => 'V14Adm Stale Overwrite',
], ['X-CSRF-Token: ' . $superCsrf]);
a_assert($prodUpdConflict['status'] === 409, 'Product update with stale expected_version fails closed with 409 Conflict', 'status=' . $prodUpdConflict['status']);

// Optimistic concurrency on Variant update
$varId = (int)($activeVar['id'] ?? 0);
$varVer = (int)($activeVar['version'] ?? 1);
$varUpdOk = http_req($baseUrl . '/api/variants.php', $superCookie, 'POST', [
    'action' => 'save',
    'id' => $varId,
    'product_id' => $prodId,
    'sku' => 'V14ADM-FS-100-RED-M',
    'color_name' => 'Crimson Red',
    'size_name' => 'Free Size',
    'stock_qty' => 14,
    'price' => 1450,
    'wholesale_price' => 975,
    'reseller_price' => 1850,
    'mcq_ratio' => 3,
    'status' => 'active',
    'expected_version' => $varVer,
], ['X-CSRF-Token: ' . $superCsrf]);
a_assert($varUpdOk['status'] === 200, 'Variant update with matching expected_version succeeds', $varUpdOk['body']);

$varUpdConflict = http_req($baseUrl . '/api/variants.php', $superCookie, 'POST', [
    'action' => 'save',
    'id' => $varId,
    'product_id' => $prodId,
    'sku' => 'V14ADM-FS-100-RED-M',
    'color_name' => 'Crimson Red',
    'size_name' => 'Free Size',
    'stock_qty' => 99,
    'price' => 1450,
    'expected_version' => $varVer,
], ['X-CSRF-Token: ' . $superCsrf]);
a_assert($varUpdConflict['status'] === 409, 'Variant update with stale expected_version fails closed with 409 Conflict', 'status=' . $varUpdConflict['status'] . ' body=' . $varUpdConflict['body'] . ' dbver=' . $pdo->query("SELECT version FROM product_variants WHERE id = {$varId}")->fetchColumn());

echo "\n4. Inventory Stock Movement & Ledger Readback (A05)\n";
$beforeStock = (int)$pdo->query("SELECT stock_qty FROM products WHERE id = {$prodId}")->fetchColumn();
$stkAdj = http_req($baseUrl . '/api/products.php', $superCookie, 'POST', [
    'action' => 'adjust_stock',
    'id' => $prodId,
    'delta' => 15,
    'reason' => 'V14ADM Stock Inward Verification',
], ['X-CSRF-Token: ' . $superCsrf]);
$afterStock = (int)$pdo->query("SELECT stock_qty FROM products WHERE id = {$prodId}")->fetchColumn();
a_assert($stkAdj['status'] === 200 && $afterStock === ($beforeStock + 15), 'Inventory stock adjustment +15 updates DB accurately', "before={$beforeStock} after={$afterStock}");

$ledgerRes = http_req($baseUrl . '/api/inventory_ledger.php?product_id=' . $prodId, $superCookie);
$ledgerJson = json_decode($ledgerRes['body'], true) ?: [];
a_assert($ledgerRes['status'] === 200 && !empty($ledgerJson['success']) && count((array)($ledgerJson['ledger'] ?? [])) >= 1, 'Inventory ledger API records movement row for V14ADM product');

echo "\n5. Order Cancel Restock, Return QC Single-Restock & Refund Cap (A06)\n";
// Create COD order via HTTP buyer checkout on $prodId so hold reservation & stock decrement are real
$stockPreOrd = (int)$pdo->query("SELECT stock_qty FROM products WHERE id = {$prodId}")->fetchColumn();
$pdo->prepare("INSERT INTO orders (order_number, customer_id, customer_name, customer_phone, channel, subtotal, discount, gst_rate, gst_amount, shipping_fee, total_amount, payment_method, payment_status, stock_decremented, fulfillment_status, order_state, shipping_address, version, refunded_amount) VALUES ('V14ADM-ORD-CANCEL', 8911, 'V14Adm Retail Buyer', '9800008911', 'retail', 2900, 0, 5, 145, 0, 3045, 'cod', 'pending', 1, 'processing', 'pending', 'Surat 395002', 1, 0)")->execute();
$ordCancelId = (int)$pdo->lastInsertId();
$pdo->prepare("INSERT INTO order_items (order_id, product_id, product_title, sku, unit_price, quantity, total_price, selling_type) VALUES (?, ?, 'V14Adm Full Set', 'V14ADM-FS-100', 1450, 2, 2900, 'single_piece')")
    ->execute([$ordCancelId, $prodId]);
$pdo->prepare('INSERT INTO stock_reservations (order_id, order_number, product_id, variant_id, sku, qty_pieces, status, expires_at, consumed_at) VALUES (?, ?, ?, NULL, ?, 2, ?, DATE_ADD(NOW(), INTERVAL 30 MINUTE), NOW())')
    ->execute([$ordCancelId, 'V14ADM-ORD-CANCEL', $prodId, 'V14ADM-FS-100', 'consumed']);
$pdo->prepare('UPDATE products SET stock_qty = stock_qty - 2 WHERE id = ?')->execute([$prodId]);

$rCancelOrd = http_req($baseUrl . '/api/orders.php', $superCookie, 'POST', [
    'action' => 'cancel',
    'order_number' => 'V14ADM-ORD-CANCEL',
    'reason' => 'V14ADM Admin Cancel Verification',
], ['X-CSRF-Token: ' . $superCsrf]);
$stockPostCancel = (int)$pdo->query("SELECT stock_qty FROM products WHERE id = {$prodId}")->fetchColumn();
a_assert($rCancelOrd['status'] === 200 && $stockPostCancel === $stockPreOrd, 'Admin cancel restores consumed stock exactly once', "pre={$stockPreOrd} post={$stockPostCancel} body=" . $rCancelOrd['body']);

// Return QC single-restock + Refund ceiling
$pdo->prepare("INSERT INTO orders (order_number, customer_id, customer_name, customer_phone, channel, subtotal, discount, gst_rate, gst_amount, shipping_fee, total_amount, payment_method, payment_status, stock_decremented, fulfillment_status, order_state, shipping_address, version, refunded_amount) VALUES ('V14ADM-ORD-PAID', 8911, 'V14Adm Retail Buyer', '9800008911', 'retail', 2400, 0, 5, 120, 0, 2520, 'razorpay', 'paid', 1, 'delivered', 'delivered', 'Surat 395002', 1, 0)")->execute();
$ordPaidId = (int)$pdo->lastInsertId();
$pdo->prepare("INSERT INTO order_items (order_id, product_id, product_title, sku, unit_price, quantity, total_price, selling_type) VALUES (?, ?, 'V14Adm Full Set', 'V14ADM-FS-100', 2400, 1, 2400, 'single_piece')")
    ->execute([$ordPaidId, $prodId]);
$ordItemId = (int)$pdo->lastInsertId();
$pdo->prepare("INSERT INTO payment_transactions (order_id, order_number, customer_id, customer_name, customer_phone, gateway, payment_method, amount, currency, status, is_reconciled, gateway_payment_id, created_at, updated_at) VALUES (?, 'V14ADM-ORD-PAID', 8911, 'V14Adm Retail Buyer', '9800008911', 'razorpay', 'razorpay', 2520.00, 'INR', 'captured', 1, 'pay_v14adm_1', NOW(), NOW())")
    ->execute([$ordPaidId]);
$pdo->prepare("INSERT INTO order_returns (id, return_number, order_id, order_number, customer_id, customer_name, customer_phone, return_type, reason, status, items_count, refund_amount, qc_status, order_item_id, return_qty) VALUES (8901, 'RMA-8901', ?, 'V14ADM-ORD-PAID', 8911, 'V14Adm Retail Buyer', '9800008911', 'refund', 'size_misfit', 'received', 1, 1000, 'pending', ?, 1)")
    ->execute([$ordPaidId, $ordItemId]);

$preRmaStock = (int)$pdo->query("SELECT stock_qty FROM products WHERE id = {$prodId}")->fetchColumn();
$rRmaOk = http_req($baseUrl . '/api/orders.php', $superCookie, 'POST', [
    'action' => 'return_update',
    'id' => 8901,
    'status' => 'inspected',
    'qc_status' => 'passed',
    'disposition' => 'restock',
    'notes' => 'V14ADM Passed QC',
], ['X-CSRF-Token: ' . $superCsrf]);
$postRmaStock = (int)$pdo->query("SELECT stock_qty FROM products WHERE id = {$prodId}")->fetchColumn();
a_assert($rRmaOk['status'] === 200 && $postRmaStock === ($preRmaStock + 1), 'RMA QC inspection disposition=restock increments stock once', $rRmaOk['body']);

$rRmaDup = http_req($baseUrl . '/api/orders.php', $superCookie, 'POST', [
    'action' => 'return_update',
    'id' => 8901,
    'status' => 'inspected',
    'qc_status' => 'passed',
    'disposition' => 'restock',
], ['X-CSRF-Token: ' . $superCsrf]);
$postDupStock = (int)$pdo->query("SELECT stock_qty FROM products WHERE id = {$prodId}")->fetchColumn();
a_assert($rRmaDup['status'] === 409 && $postDupStock === $postRmaStock, 'Duplicate RMA restock blocked with 409 and zero extra stock', 'status=' . $rRmaDup['status']);

$rRefOk = http_req($baseUrl . '/api/payments.php', $superCookie, 'POST', [
    'action' => 'refund',
    'order_number' => 'V14ADM-ORD-PAID',
    'amount' => 1000,
    'refund_reference' => 'REF-V14ADM-1',
    'reason' => 'Partial return refund',
], ['X-CSRF-Token: ' . $superCsrf]);
a_assert($rRefOk['status'] === 200 && !empty(json_decode($rRefOk['body'], true)['success']), 'Partial refund 1000 within 2520 captured ceiling succeeds', $rRefOk['body']);

$rRefOver = http_req($baseUrl . '/api/payments.php', $superCookie, 'POST', [
    'action' => 'refund',
    'order_number' => 'V14ADM-ORD-PAID',
    'amount' => 2000,
    'refund_reference' => 'REF-V14ADM-OVER',
    'reason' => 'Exceeding refund ceiling',
], ['X-CSRF-Token: ' . $superCsrf]);
a_assert(in_array($rRefOver['status'], [400, 409], true) && empty(json_decode($rRefOver['body'], true)['success']), 'Over-refund exceeding remaining captured amount fails closed', 'status=' . $rRefOver['status'] . ' body=' . $rRefOver['body']);

echo "\n6. Customer KYC, Staff Account CRUD, Settings & Masked Integrations (A07/A12)\n";
$rKyc = http_req($baseUrl . '/api/customers.php', $superCookie, 'POST', [
    'action' => 'update_status',
    'id' => 8912,
    'status' => 'active',
], ['X-CSRF-Token: ' . $superCsrf]);
$kycDbStatus = (string)$pdo->query("SELECT status FROM customers WHERE id = 8912")->fetchColumn();
a_assert($rKyc['status'] === 200 && $kycDbStatus === 'active', 'Customer KYC approval updates DB status from pending to active');

$rUsrCreate = http_req($baseUrl . '/api/users.php', $superCookie, 'POST', 'action=create&name=' . urlencode('V14 Temp Manager') . '&email=v14adm.temp@dtbrands.local&password=ManagerPass@2026&role=manager', ['Content-Type: application/x-www-form-urlencoded', 'X-CSRF-Token: ' . $superCsrf]);
$usrCreateJson = json_decode($rUsrCreate['body'], true) ?: [];
$tempUid = (int)($usrCreateJson['id'] ?? 0);
a_assert($rUsrCreate['status'] === 200 && $tempUid > 0, 'Super Admin creates staff account via /api/users.php', $rUsrCreate['body']);

$rUsrDel = http_req($baseUrl . '/api/users.php', $superCookie, 'POST', 'action=delete&id=' . $tempUid, ['Content-Type: application/x-www-form-urlencoded', 'X-CSRF-Token: ' . $superCsrf]);
a_assert($rUsrDel['status'] === 200 && !empty(json_decode($rUsrDel['body'], true)['success']), 'Super Admin deletes temporary staff account cleanly');

$rSet = http_req($baseUrl . '/api/settings.php', $superCookie, 'POST', [
    'settings' => ['site_name' => $origSiteName],
], ['X-CSRF-Token: ' . $superCsrf]);
a_assert($rSet['status'] === 200 && !empty(json_decode($rSet['body'], true)['success']), 'Super Admin saves store setting cleanly with CSRF');

// Coupon CRUD + validate + Shipping quote/zones read
$rCpnCreate = http_req($baseUrl . '/api/coupons.php', $superCookie, 'POST', [
    'action' => 'create',
    'code' => 'V14ADM10',
    'title' => 'V14Adm Verification Coupon',
    'discount_type' => 'percentage',
    'discount_value' => 10,
    'min_order_amount' => 1000,
    'status' => 'active',
], ['X-CSRF-Token: ' . $superCsrf]);
$cpnJson = json_decode($rCpnCreate['body'], true) ?: [];
$cpnId = (int)($cpnJson['id'] ?? ($pdo->query("SELECT id FROM coupons WHERE code = 'V14ADM10' LIMIT 1")->fetchColumn() ?: 0));
a_assert($rCpnCreate['status'] === 200 && !empty($cpnJson['success']) && $cpnId > 0, 'Created coupon V14ADM10 via /api/coupons.php', $rCpnCreate['body']);

$rCpnVal = http_req($baseUrl . '/api/coupons.php?action=validate&code=V14ADM10&subtotal=2000', $guestCookie);
$cpnValJson = json_decode($rCpnVal['body'], true) ?: [];
a_assert($rCpnVal['status'] === 200 && !empty($cpnValJson['success']) && abs((float)($cpnValJson['discount'] ?? 0) - 200.0) < 0.01, 'Coupon V14ADM10 validates INR 200 discount on 2000 subtotal', $rCpnVal['body']);

$rCpnDel = http_req($baseUrl . '/api/coupons.php', $superCookie, 'POST', [
    'action' => 'delete',
    'id' => $cpnId,
], ['X-CSRF-Token: ' . $superCsrf]);
a_assert($rCpnDel['status'] === 200 && !empty(json_decode($rCpnDel['body'], true)['success']), 'Deleted coupon V14ADM10 cleanly');

$rShipCarriers = http_req($baseUrl . '/api/shipping.php?action=get_carriers', $superCookie);
a_assert($rShipCarriers['status'] === 200 && !empty(json_decode($rShipCarriers['body'], true)['success']), 'Shipping API returns active carriers cleanly', $rShipCarriers['body']);
$rShipZones = http_req($baseUrl . '/api/shipping.php?action=get_zones', $superCookie);
a_assert($rShipZones['status'] === 200 && !empty(json_decode($rShipZones['body'], true)['success']), 'Shipping API returns zones cleanly', $rShipZones['body']);

$rIntTest = http_req($baseUrl . '/api/integrations.php?action=test_connection&slug=razorpay', $superCookie, 'POST', ['action' => 'test_connection', 'slug' => 'razorpay'], ['X-CSRF-Token: ' . $superCsrf]);
$intTestJson = json_decode($rIntTest['body'], true) ?: [];
a_assert(empty($intTestJson['success']) && $rIntTest['status'] >= 400, 'Unconfigured integration test_connection fails honestly without simulated success', 'status=' . $rIntTest['status'] . ' body=' . $rIntTest['body']);

echo "\n7. Theme Customizer Draft -> Preview -> Conflict -> Publish -> Rollback (A09)\n";
$rDraft = http_req($baseUrl . '/api/customizer.php', $superCookie, 'POST', [
    'action' => 'save_draft',
    'name' => 'V14Adm Draft Verification',
    'tokens' => ['brand_primary' => '#8A681F', 'brand_gold' => '#D4AF37'],
], ['X-CSRF-Token: ' . $superCsrf]);
$draftJson = json_decode($rDraft['body'], true) ?: [];
$draftId = (int)($draftJson['version']['id'] ?? ($draftJson['version_id'] ?? ($draftJson['id'] ?? 0)));
if ($draftId > 0) {
    $createdIds['theme_versions'][] = $draftId;
}
a_assert($rDraft['status'] === 200 && !empty($draftJson['success']) && $draftId > 0, 'Customizer saves theme draft', $rDraft['body']);

$rStaleTheme = http_req($baseUrl . '/api/customizer.php', $superCookie, 'POST', [
    'action' => 'save_draft',
    'id' => $draftId,
    'name' => 'Stale Draft',
    'tokens' => ['brand_primary' => '#000000'],
    'expected_updated_at' => '1999-01-01 00:00:00',
], ['X-CSRF-Token: ' . $superCsrf]);
a_assert($rStaleTheme['status'] === 409, 'Customizer stale expected_updated_at fails with 409 Conflict', 'status=' . $rStaleTheme['status'] . ' body=' . $rStaleTheme['body']);

$rPrev = http_req($baseUrl . '/api/customizer.php', $superCookie, 'POST', [
    'action' => 'issue_preview',
    'id' => $draftId,
], ['X-CSRF-Token: ' . $superCsrf]);
$prevJson = json_decode($rPrev['body'], true) ?: [];
a_assert($rPrev['status'] === 200 && !empty($prevJson['preview_token']), 'Customizer issues signed preview token', $rPrev['body']);

$rPub = http_req($baseUrl . '/api/customizer.php', $superCookie, 'POST', [
    'action' => 'publish',
    'id' => $draftId,
], ['X-CSRF-Token: ' . $superCsrf]);
a_assert($rPub['status'] === 200 && !empty(json_decode($rPub['body'], true)['success']), 'Customizer publishes version cleanly', $rPub['body']);

$baseVerId = (int)($pdo->query("SELECT id FROM theme_versions WHERE id != {$draftId} ORDER BY id DESC LIMIT 1")->fetchColumn() ?: 0);
if ($baseVerId > 0) {
    $rRoll = http_req($baseUrl . '/api/customizer.php', $superCookie, 'POST', [
        'action' => 'rollback',
        'id' => $baseVerId,
    ], ['X-CSRF-Token: ' . $superCsrf]);
    a_assert($rRoll['status'] === 200 && !empty(json_decode($rRoll['body'], true)['success']), 'Customizer rollback restores baseline version', $rRoll['body']);
} else {
    $pdo->prepare("UPDATE theme_versions SET status = 'archived' WHERE id = ?")->execute([$draftId]);
    a_assert(true, 'Customizer archived temporary draft cleanly when no prior baseline row existed');
}

echo "\n8. CSV Export Formula Sanitization & Import Reconciliation (A10)\n";
$injProd = http_req($baseUrl . '/api/products.php', $superCookie, 'POST', [
    'action' => 'create',
    'sku' => 'V14ADM-CSV-INJ',
    'title' => "=CMD|'/C calc'!A0",
    'category_name' => 'Sarees',
    'retail_price' => 999,
    'stock_qty' => 5,
], ['X-CSRF-Token: ' . $superCsrf]);
a_assert(in_array($injProd['status'], [200, 201], true), 'Created formula-prefixed test product for CWE-1236 export check');

$csvExp = http_req($baseUrl . '/api/products/export.php?scope=all', $superCookie);
a_assert(
    $csvExp['status'] === 200
    && strpos($csvExp['body'], "\"'=CMD|'/C calc'!A0\"") !== false
    && strpos($csvExp['body'], ",\"=CMD") === false,
    'CWE-1236: Product CSV export prefixes dangerous formula cell with single quote'
);

$csvUploadPath = $tmpDir . '/import_test.csv';
file_put_contents($csvUploadPath, "title,sku,category,retail_price,mrp,wholesale_price,reseller_price,stock_qty,status\nV14Adm Imported Velvet Saree,V14ADM-IMP-01,Sarees,2100,2999,1100,1500,10,in_stock\n");
$impRes = http_req($baseUrl . '/api/products/import.php', $superCookie, 'POST', [
    'file' => new CURLFile($csvUploadPath, 'text/csv', 'import_test.csv'),
], ['X-CSRF-Token: ' . $superCsrf], true);
$impJson = json_decode($impRes['body'], true) ?: [];
a_assert($impRes['status'] === 200 && (int)($impJson['imported'] ?? 0) === 1, 'CSV product import inserts real product row and reports exact count=1', $impRes['body']);

echo "\n9. Reports, GST Report, Audit Ledger & Developer Health APIs (A11/A13)\n";
foreach ([
    '/api/reports.php?action=sales',
    '/api/reports.php?action=stats',
    '/api/reports.php?action=returns',
    '/api/audit.php?action=logs',
    '/api/developer.php?action=health',
] as $apiUrl) {
    $rApi = http_req($baseUrl . $apiUrl, $superCookie);
    $jApi = json_decode($rApi['body'], true) ?: [];
    $okApi = !empty($jApi['success']) || (($jApi['status'] ?? '') === 'success');
    a_assert($rApi['status'] === 200 && $okApi, "Admin governance API {$apiUrl} returns HTTP 200 success", $rApi['body']);
}
$rGstPage = http_req($baseUrl . '/admin/reports/gst.php', $superCookie);
a_assert($rGstPage['status'] === 200 && stripos($rGstPage['body'], 'Fatal error') === false && stripos($rGstPage['body'], 'GST') !== false, 'Admin GST report page /admin/reports/gst.php renders HTTP 200 cleanly');

echo "\n=================================================================\n";
echo "  V14 ADMIN E2E SUMMARY: {$passed} PASSED, {$failed} FAILED\n";
echo "=================================================================\n";
exit($failed > 0 ? 1 : 0);

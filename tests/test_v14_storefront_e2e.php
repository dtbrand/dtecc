<?php
/**
 * tests/test_v14_storefront_e2e.php
 * Live HTTP + DOM + DB Storefront & Portal E2E Verification Suite (S01-S10)
 * Executes an isolated PHP CLI web server backed by live MariaDB dtbrand_testrun.
 */

require_once __DIR__ . '/../vendor/autoload.php';

$root = dirname(__DIR__, 2);
$repoRoot = dirname(__DIR__);
$passed = 0;
$failed = 0;

function s_assert(bool $cond, string $label, string $detail = ''): void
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

// Track whether .installed existed before test run
$installedPath = $repoRoot . '/.installed';
$createdInstalled = false;
if (!file_exists($installedPath)) {
    file_put_contents($installedPath, "e2e-temp\n");
    $createdInstalled = true;
}

$tmpDir = sys_get_temp_dir() . '/dt_v14_s_e2e_' . getmypid();
@mkdir($tmpDir, 0750, true);
$sessionDir = $tmpDir . '/sessions';
@mkdir($sessionDir, 0750, true);

// Pick a free ephemeral localhost port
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
    'DT_CSRF_SECRET' => 'v14_e2e_test_csrf_secret_key_2026',
]);
$cmd = sprintf('php -S 127.0.0.1:%d %s', $port, escapeshellarg($repoRoot . '/tests/e2e/mariadb-e2e-router.php'));
$serverProc = proc_open(
    $cmd,
    [0 => ['pipe', 'r'], 1 => ['file', $tmpDir . '/server.log', 'a'], 2 => ['file', $tmpDir . '/server.log', 'a']],
    $pipes,
    $repoRoot,
    $env
);

$cleanup = static function () use (&$serverProc, &$pipes, $pdo, $createdInstalled, $installedPath, $tmpDir): void {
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
        $pdo->exec("DELETE FROM stock_alerts WHERE product_id IN (8801, 8802, 8803)");
        $pdo->exec("DELETE FROM stock_reservations WHERE product_id IN (8801, 8802, 8803)");
        $pdo->exec("DELETE FROM order_idempotency WHERE customer_id IN (8811, 8812, 8813, 8814)");
        $pdo->exec("DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE customer_id IN (8811, 8812, 8813, 8814))");
        $pdo->exec("DELETE FROM orders WHERE customer_id IN (8811, 8812, 8813, 8814)");
        $pdo->exec("DELETE FROM personal_links WHERE code = 'v14-pin-test'");
        $pdo->exec("DELETE FROM wishlist_items WHERE customer_id IN (8811, 8812, 8813, 8814)");
        $pdo->exec("DELETE FROM cart_items WHERE customer_id IN (8811, 8812, 8813, 8814)");
        $pdo->exec("DELETE FROM addresses WHERE id IN (8821, 8822)");
        $pdo->exec("DELETE FROM customers WHERE id BETWEEN 8811 AND 8819");
        $pdo->exec("DELETE FROM product_variants WHERE id BETWEEN 8831 AND 8839");
        $pdo->exec("DELETE FROM products WHERE id IN (8801, 8802, 8803)");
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

// Seed deterministic V14 storefront fixtures
$pdo->exec("DELETE FROM stock_alerts WHERE product_id IN (8801, 8802, 8803)");
$pdo->exec("DELETE FROM product_variants WHERE id BETWEEN 8831 AND 8839");
$pdo->exec("DELETE FROM products WHERE id IN (8801, 8802, 8803)");
$pdo->exec("DELETE FROM addresses WHERE id IN (8821, 8822)");
$pdo->exec("DELETE FROM customers WHERE id BETWEEN 8811 AND 8819");
$pdo->exec("DELETE FROM personal_links WHERE code = 'v14-pin-test'");
foreach (glob(sys_get_temp_dir() . '/dt_ratelimits/*') ?: [] as $rlf) {
    @unlink($rlf);
}

$pdo->exec("
    INSERT INTO products (id, sku, title, slug, category_id, category_name, fabric, mrp, customer_price, reseller_price, retail_price, wholesale_price, selling_type, stock_qty, status, primary_image) VALUES
        (8801, 'V14-SP-01', 'V14 Sparse Banarasi Silk', 'v14-sparse-banarasi', 1, 'Sarees', 'Banarasi Silk', 2500, 1200, 950, 800, 650, 'single_piece', 7, 'in_stock', '/assets/images/no-image.svg'),
        (8802, 'V14-FS-01', 'V14 Full Set Heritage Box', 'v14-full-set-box', 1, 'Sarees', 'Pure Silk', 3000, 0, 0, 0, 500, 'full_set', 6, 'in_stock', '/assets/images/no-image.svg'),
        (8803, 'V14-OOS-01', 'V14 Restock Alert Saree', 'v14-restock-alert', 1, 'Sarees', 'Organza', 2200, 1500, 1200, 1000, 850, 'single_piece', 0, 'out_of_stock', '/assets/images/no-image.svg');
    UPDATE products SET full_set_retailer_price = 600, full_set_wholesale_price = 500 WHERE id = 8802;
");
$pdo->exec("
    INSERT INTO product_variants (id, product_id, sku, color_name, size_name, stock_qty, status, mcq_ratio, retail_price, retailer_price, wholesale_price, full_set_retailer_price, full_set_wholesale_price) VALUES
        (8831, 8801, 'V14-SP-01-RED-X', 'Red', 'X', 4, 'active', 1, 800, 800, 650, 0, 0),
        (8832, 8801, 'V14-SP-01-GRN-S', 'Green', 'S', 3, 'active', 1, 800, 800, 650, 0, 0),
        (8833, 8801, 'V14-SP-01-RED-S-OFF', 'Red', 'S', 5, 'inactive', 1, 800, 800, 650, 0, 0),
        (8834, 8802, 'V14-FS-01-RED-M', 'Red', 'M', 3, 'active', 1, 600, 600, 500, 600, 500),
        (8835, 8802, 'V14-FS-01-BLU-L', 'Blue', 'L', 2, 'active', 2, 600, 600, 500, 600, 500);
");

$pwHash = password_hash('TestPass@2026!', PASSWORD_BCRYPT);
$stC = $pdo->prepare("INSERT INTO customers (id, name, phone, email, password_hash, type, city, state, status) VALUES (?, ?, ?, ?, ?, ?, 'Surat', 'Gujarat', ?)");
$stC->execute([8811, 'E2E Retail Customer', '9800008811', 'e2e.cust@dtbrands.local', $pwHash, 'retail', 'active']);
$stC->execute([8812, 'E2E Reseller Partner', '9800008812', 'e2e.resell@dtbrands.local', $pwHash, 'reseller', 'active']);
$stC->execute([8813, 'E2E Retailer Boutique', '9800008813', 'e2e.retailer@dtbrands.local', $pwHash, 'retailer', 'active']);
$stC->execute([8814, 'E2E Wholesale Loom', '9800008814', 'e2e.ws@dtbrands.local', $pwHash, 'wholesale', 'active']);
$stC->execute([8815, 'E2E Pending KYC', '9800008815', 'e2e.pend@dtbrands.local', $pwHash, 'wholesale', 'pending']);
$stC->execute([8816, 'E2E Active To Suspend', '9800008816', 'e2e.susp@dtbrands.local', $pwHash, 'reseller', 'active']);

$pdo->exec("
    INSERT INTO addresses (id, customer_id, address_type, recipient_name, phone, address_line1, city, state, pincode, is_default) VALUES
        (8821, 8811, 'home', 'E2E Retail Customer', '9800008811', '21 Textile Plaza', 'Surat', 'Gujarat', '395002', 1),
        (8822, 8812, 'office', 'E2E Reseller Partner', '9800008812', '42 Ring Road', 'Surat', 'Gujarat', '395003', 1);
");
$pinHash = password_hash('4321', PASSWORD_BCRYPT);
$stL = $pdo->prepare("INSERT INTO personal_links (customer_id, code, title, access_pin_hash, status) VALUES (8812, 'v14-pin-test', 'E2E Private Edit', ?, 'active')");
$stL->execute([$pinHash]);

$baseUrl = "http://127.0.0.1:{$port}";

function http_req(string $url, string $cookieFile, string $method = 'GET', $body = null, array $headers = []): array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HEADER => true,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_COOKIEJAR => $cookieFile,
        CURLOPT_COOKIEFILE => $cookieFile,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_TIMEOUT => 15,
    ]);
    $hdrList = $headers;
    if ($body !== null) {
        $payload = is_string($body) ? $body : json_encode($body);
        curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
        if (!array_filter($hdrList, static fn($h) => stripos($h, 'Content-Type:') === 0)) {
            $hdrList[] = 'Content-Type: application/json';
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
$resellerCookie = $tmpDir . '/reseller.txt';
$retailerCookie = $tmpDir . '/retailer.txt';
$wsCookie = $tmpDir . '/ws.txt';
$pendCookie = $tmpDir . '/pend.txt';
$suspCookie = $tmpDir . '/susp.txt';

echo "1. S01/S02/S10: Storefront Routes, Tokens, PWA, Responsive & Clean Rendering...\n";
$publicRoutes = ['/', '/shop.php', '/product.php?id=8801', '/cart.php', '/checkout.php', '/wishlist.php', '/account.php', '/track.php'];
foreach ($publicRoutes as $rt) {
    $res = http_req($baseUrl . $rt, $guestCookie);
    $hasPhpErr = preg_match('/\b(Fatal error|Parse error|Warning:|Notice:|Uncaught)\b/i', $res['body']) === 1;
    $hasZoomLock = preg_match('/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?(?![0-9])/i', $res['body']) === 1;
    $hasManifest = str_contains($res['body'], 'manifest.json');
    s_assert($res['status'] === 200 && !$hasPhpErr && !$hasZoomLock && $hasManifest, "Public route {$rt} returns 200 cleanly (no PHP errors, zoom-safe, manifest linked)");
}
$manifestRes = http_req($baseUrl . '/manifest.json', $guestCookie);
$manifestJson = json_decode($manifestRes['body'], true);
s_assert($manifestRes['status'] === 200 && ($manifestJson['theme_color'] ?? '') === '#8A681F', 'manifest.json serves approved DT Brand tokens');

$shopHtml = http_req($baseUrl . '/shop.php', $guestCookie)['body'];
s_assert(str_contains($shopHtml, 'id="dtCompareModal"') && str_contains($shopHtml, 'role="dialog"') && str_contains($shopHtml, 'aria-modal="true"'), 'S05: Accessible Compare modal dialog rendered on shop.php');

echo "\n2. S03/S09: Role-Safe Catalog/Search, Paired Variant Filter & Stock Alerts...\n";
$guestProds = json_decode(http_req($baseUrl . '/api/products.php', $guestCookie)['body'], true);
$guestLeaks = 0;
$guestHasFs = false;
foreach (($guestProds['products'] ?? []) as $gp) {
    if (($gp['selling_type'] ?? '') === 'full_set') $guestHasFs = true;
    foreach (['wholesale_price', 'retail_price', 'reseller_price', 'trade_price', 'full_set_wholesale_price', 'full_set_retailer_price'] as $k) {
        if (isset($gp[$k]) && $gp[$k] !== null) $guestLeaks++;
    }
}
s_assert($guestLeaks === 0 && !$guestHasFs, 'Guest /api/products.php masks all private trade prices & excludes Full Set (0 leaks)');

$pairFail = json_decode(http_req($baseUrl . '/api/products.php?color=Red&size=S', $guestCookie)['body'], true);
$pairFailIds = array_map(static fn($x) => (int)($x['id'] ?? 0), $pairFail['products'] ?? []);
$pairPass = json_decode(http_req($baseUrl . '/api/products.php?color=Green&size=S', $guestCookie)['body'], true);
$pairPassIds = array_map(static fn($x) => (int)($x['id'] ?? 0), $pairPass['products'] ?? []);
s_assert(!in_array(8801, $pairFailIds, true) && in_array(8801, $pairPassIds, true), 'T13-055: Paired color+size filter excludes inactive (Red,S) and matches active (Green,S)');

$pdpOosHtml = http_req($baseUrl . '/product.php?id=8803', $guestCookie)['body'];
preg_match('/name="csrf_token"\s+content="([^"]+)"|DT_CSRF_TOKEN\s*=\s*"([^"]+)"/', $pdpOosHtml, $mCsrf);
$guestCsrf = $mCsrf[1] ?: ($mCsrf[2] ?? '');
$alertUnauthList = http_req($baseUrl . '/api/stock_alerts.php?action=list', $guestCookie);
s_assert($alertUnauthList['status'] === 401, 'S09: Unauthenticated GET /api/stock_alerts.php denies with 401');

$alertCreate = http_req($baseUrl . '/api/stock_alerts.php', $guestCookie, 'POST', [
    'action' => 'subscribe',
    'product_id' => 8803,
    'phone' => '9812345678',
    'csrf_token' => $guestCsrf,
], ['X-CSRF-Token: ' . $guestCsrf]);
$alertJson = json_decode($alertCreate['body'], true);
$alertRow = $pdo->query("SELECT id, product_id, contact_phone, status FROM stock_alerts WHERE product_id = 8803 LIMIT 1")->fetch();
s_assert(($alertJson['success'] ?? false) === true && !empty($alertRow['id']) && $alertRow['status'] === 'pending', 'S09: Back-in-stock alert persists real row to MariaDB stock_alerts');

echo "\n3. S04/S05/S08: Auth Roles, Pending KYC, Portal Scoping, Wishlist CSRF & Session Revocation...\n";
$pendLogin = http_req($baseUrl . '/api/auth.php?action=login', $pendCookie, 'POST', ['phone' => '9800008815', 'password' => 'TestPass@2026!']);
s_assert($pendLogin['status'] === 403, 'Pending B2B login denied with 403');

$custLogin = json_decode(http_req($baseUrl . '/api/auth.php?action=login', $custCookie, 'POST', ['phone' => '9800008811', 'password' => 'TestPass@2026!'])['body'], true);
$resellLogin = json_decode(http_req($baseUrl . '/api/auth.php?action=login', $resellerCookie, 'POST', ['phone' => '9800008812', 'password' => 'TestPass@2026!'])['body'], true);
$retLogin = json_decode(http_req($baseUrl . '/api/auth.php?action=login', $retailerCookie, 'POST', ['phone' => '9800008813', 'password' => 'TestPass@2026!'])['body'], true);
$wsLogin = json_decode(http_req($baseUrl . '/api/auth.php?action=login', $wsCookie, 'POST', ['phone' => '9800008814', 'password' => 'TestPass@2026!'])['body'], true);
$suspLogin = json_decode(http_req($baseUrl . '/api/auth.php?action=login', $suspCookie, 'POST', ['phone' => '9800008816', 'password' => 'TestPass@2026!'])['body'], true);

s_assert(
    !empty($custLogin['success']) && !empty($resellLogin['success']) && !empty($retLogin['success']) && !empty($wsLogin['success']) && !empty($suspLogin['success']),
    'All 4 active role tiers + pre-suspend actor authenticate cleanly via /api/auth.php'
);

$custCsrf = (string)($custLogin['csrf_token'] ?? '');
$resellCsrf = (string)($resellLogin['csrf_token'] ?? '');

// Role product pricing visibility checks
$wsProds = json_decode(http_req($baseUrl . '/api/products.php', $wsCookie)['body'], true);
$wsFs = null;
foreach (($wsProds['products'] ?? []) as $wp) {
    if ((int)$wp['id'] === 8802) $wsFs = $wp;
}
s_assert($wsFs !== null && (int)($wsFs['full_set_pieces'] ?? 0) === 3 && (float)($wsFs['effective_price'] ?? 0) == 500.0 && ($wsFs['full_set_retailer_price'] ?? null) === null, 'Wholesale sees Full Set (pieces=3, rate=500) with retailer rate masked');

$retHtml = http_req($baseUrl . '/retailer.php', $retailerCookie)['body'];
$retDeniedResell = http_req($baseUrl . '/retailer.php', $resellerCookie)['body'];
s_assert(str_contains($retHtml, 'window.b2bRoleMismatch = false') && str_contains($retDeniedResell, 'window.b2bRoleMismatch = true'), 'Retailer portal grants verified retailer (mismatch=false) and gates reseller (mismatch=true)');

// Mid-session DB suspension check (T13-068)
$pdo->exec("UPDATE customers SET status = 'suspended' WHERE id = 8816");
$afterSuspSearch = json_decode(http_req($baseUrl . '/api/search.php?q=Banarasi', $suspCookie)['body'], true);
$suspSpPrice = null;
foreach (($afterSuspSearch['data']['products'] ?? []) as $sp) {
    if ((int)$sp['id'] === 8801) $suspSpPrice = (float)($sp['price'] ?? 0);
}
$suspPortalHtml = http_req($baseUrl . '/reseller.php', $suspCookie)['body'];
s_assert($suspSpPrice === 1200.0 && str_contains($suspPortalHtml, 'Partner'), 'T13-068: Suspended mid-session reseller session revoked to guest price (1200) & denied portal');

// Wishlist CSRF protection & persistence
$wlNoCsrf = http_req($baseUrl . '/api/wishlist.php', $custCookie, 'POST', ['action' => 'add', 'product_id' => 8801]);
$wlWithCsrf = http_req($baseUrl . '/api/wishlist.php', $custCookie, 'POST', ['action' => 'add', 'product_id' => 8801, 'csrf_token' => $custCsrf], ['X-CSRF-Token: ' . $custCsrf]);
s_assert($wlNoCsrf['status'] === 403 && $wlWithCsrf['status'] === 200, 'S05: /api/wishlist.php rejects missing CSRF (403) and saves with valid CSRF (200)');

echo "\n4. S06/S07: Checkout IDOR, Idempotency Replay/409 Conflict, Track & Cancel Stock Restore...\n";
$idorOrder = http_req($baseUrl . '/api/orders.php?action=create', $custCookie, 'POST', [
    'action' => 'create',
    'shipping_address_id' => 8822, // owned by 8812 reseller!
    'payment_method' => 'cod',
    'items' => [['product_id' => 8801, 'variant_id' => 8832, 'color' => 'Green', 'size' => 'S', 'qty' => 1]],
    'csrf_token' => $custCsrf,
], ['X-CSRF-Token: ' . $custCsrf, 'X-Idempotency-Key: v14-e2e-idor-1']);
s_assert($idorOrder['status'] === 403, 'S06: Cross-user saved address checkout rejected with 403');

$idemKey = 'v14-e2e-idem-' . bin2hex(random_bytes(4));
$ordPayload = [
    'action' => 'create',
    'shipping_address_id' => 8821,
    'payment_method' => 'cod',
    'items' => [['product_id' => 8801, 'variant_id' => 8832, 'color' => 'Green', 'size' => 'S', 'qty' => 1]],
    'csrf_token' => $custCsrf,
];
$ord1 = http_req($baseUrl . '/api/orders.php?action=create', $custCookie, 'POST', $ordPayload, ['X-CSRF-Token: ' . $custCsrf, 'X-Idempotency-Key: ' . $idemKey]);
$ord1Json = json_decode($ord1['body'], true);
$ord1Id = (int)($ord1Json['order']['id'] ?? ($ord1Json['order_id'] ?? 0));
$ord1No = (string)($ord1Json['order']['order_number'] ?? ($ord1Json['order_number'] ?? ''));
$stkAfter1 = (int)$pdo->query("SELECT stock_qty FROM product_variants WHERE id = 8832")->fetchColumn();
$ord2 = http_req($baseUrl . '/api/orders.php?action=create', $custCookie, 'POST', $ordPayload, ['X-CSRF-Token: ' . $custCsrf, 'X-Idempotency-Key: ' . $idemKey]);
$ord2Json = json_decode($ord2['body'], true);
$ord2Id = (int)($ord2Json['order']['id'] ?? ($ord2Json['order_id'] ?? 0));
$stkAfter2 = (int)$pdo->query("SELECT stock_qty FROM product_variants WHERE id = 8832")->fetchColumn();

$conflictPayload = $ordPayload;
$conflictPayload['items'][0]['qty'] = 2;
$ordConflict = http_req($baseUrl . '/api/orders.php?action=create', $custCookie, 'POST', $conflictPayload, ['X-CSRF-Token: ' . $custCsrf, 'X-Idempotency-Key: ' . $idemKey]);

s_assert($ord1['status'] >= 200 && $ord1['status'] < 300 && $ord1Id > 0 && $stkAfter1 === 2 && $ord2Id === $ord1Id && $stkAfter2 === 2, 'S06: Checkout creates order, decrements variant 3->2, and replays idempotently without double-deduction', "ord1={$ord1['status']}:id={$ord1Id}:stk1={$stkAfter1}, ord2={$ord2['status']}:id={$ord2Id}:stk2={$stkAfter2} body1=" . substr($ord1['body'], 0, 200) . " body2=" . substr($ord2['body'], 0, 200));
s_assert($ordConflict['status'] === 409, 'S06: Reused idempotency key with altered payload returns 409 Conflict');

// Track order verification
$trkBad = http_req($baseUrl . '/track.php?order_number=' . urlencode($ord1No) . '&phone=9999999999', $guestCookie)['body'];
$trkOk = http_req($baseUrl . '/track.php?order_number=' . urlencode($ord1No) . '&phone=9800008811', $guestCookie)['body'];
s_assert(str_contains($trkBad, 'No matching order') && str_contains($trkOk, $ord1No), 'S07: /track.php enforces phone binding and renders live order timeline');

// Cross-user cancel deny + owner cancel stock restore
$cancelWrong = http_req($baseUrl . '/api/orders.php', $resellerCookie, 'POST', [
    'action' => 'cancel',
    'id' => $ord1Id,
    'reason' => 'Not mine',
    'csrf_token' => $resellCsrf,
], ['X-CSRF-Token: ' . $resellCsrf]);
$cancelRight = http_req($baseUrl . '/api/orders.php', $custCookie, 'POST', [
    'action' => 'cancel',
    'id' => $ord1Id,
    'reason' => 'Buyer changed mind',
    'csrf_token' => $custCsrf,
], ['X-CSRF-Token: ' . $custCsrf]);
$stkRestored = (int)$pdo->query("SELECT stock_qty FROM product_variants WHERE id = 8832")->fetchColumn();
s_assert($cancelWrong['status'] === 403 && $cancelRight['status'] === 200 && $stkRestored === 3, 'S07: Owned cancel restores variant stock 2->3 while cross-user cancel returns 403', "wrong={$cancelWrong['status']} right={$cancelRight['status']} stk={$stkRestored} body=" . substr($cancelRight['body'], 0, 200));

echo "\n5. S08: Private Personal Link PIN Gate & Unlock...\n";
$sPage = http_req($baseUrl . '/s.php?code=v14-pin-test', $guestCookie);
$sBadPin = http_req($baseUrl . '/api/auth.php?action=verify_personal_link', $guestCookie, 'POST', ['code' => 'v14-pin-test', 'pin' => '9999']);
$sOkPin = http_req($baseUrl . '/api/auth.php?action=verify_personal_link', $guestCookie, 'POST', ['code' => 'v14-pin-test', 'pin' => '4321']);
$sOkJson = json_decode($sOkPin['body'], true);
s_assert($sPage['status'] === 200 && str_contains($sPage['headers'], 'noindex') && $sBadPin['status'] >= 400 && !empty($sOkJson['success']), 'S08: s.php PIN gate sends noindex, rejects wrong PIN, and unlocks with valid PIN');

echo "\nStorefront V14 E2E Summary: {$passed} PASSED, {$failed} FAILED\n";
exit($failed > 0 ? 1 : 0);

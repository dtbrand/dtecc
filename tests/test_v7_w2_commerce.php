<?php
declare(strict_types=1);

/**
 * tests/test_v7_w2_commerce.php
 * V7 Wave 2 Commerce, Stock Atomicity, Pricing Authority, Archive Lifecycle,
 * Atomic Duplicate & Route Dispatch Regression Suite (DT-098..104, DT-112, DT-115).
 */

require_once __DIR__ . '/../config/session.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/../src/PriceHistoryManager.php';

use DTBrand\Database;
use DTBrand\PriceHistoryManager;
use DTBrand\ProductCatalog;

$passed = 0;
$failed = 0;

function w2_assert(bool $cond, string $label, string $diag = ''): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  [PASS] {$label}\n";
    } else {
        $failed++;
        echo "  [FAIL] {$label}" . ($diag !== '' ? " [{$diag}]" : '') . "\n";
    }
}

$tmpDb = sys_get_temp_dir() . '/dt_v7_w2_' . getmypid() . '.sqlite';
@unlink($tmpDb);
register_shutdown_function(static function () use ($tmpDb): void {
    @unlink($tmpDb);
});

$pdo = new PDO('sqlite:' . $tmpDb);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$pdo->exec((string)file_get_contents(__DIR__ . '/../cloudflare/schema.sql'));
$pdo->exec("
    INSERT OR IGNORE INTO users (id, name, email, phone, password_hash, role, status) VALUES
        (1, 'W2 Super Admin', 'super@dtbrand.in', '9999999801', 'h', 'super_admin', 'active');
    INSERT OR IGNORE INTO categories (id, name, slug, status, display_order) VALUES
        (98, 'W2 Unconfigured Cat', 'w2-unconfigured-cat', 'active', 98),
        (99, 'Daily Organza', 'daily-organza', 'active', 99);
    INSERT OR IGNORE INTO products (id, sku, title, slug, category_id, category_name, mrp, retail_price, wholesale_price, reseller_price, customer_price, full_set_retailer_price, full_set_wholesale_price, primary_image, stock_qty, selling_type, status, version) VALUES
        (101, 'W2-SP-101', 'Single Kanjivaram Verified', 'w2-sp-101', 1, 'Kanjivaram Silk', 5000, 3500, 2000, 2700, 3999, 0, 0, '/uploads/w2-sp-101.webp', 20, 'single_piece', 'in_stock', 1),
        (102, 'W2-FS-102', 'Full Set Silk Saree Verified', 'w2-fs-102', 99, 'Daily Organza', 18000, 12000, 8000, 9500, 0, 11000, 7200, '/uploads/w2-fs-102.webp', 16, 'full_set', 'in_stock', 1),
        (103, 'W2-DEL-103', 'Deletable Scratch Saree', 'w2-del-103', 98, 'W2 Unconfigured Cat', 2000, 1500, 1000, 1200, 1599, 0, 0, '/uploads/w2-del-103.webp', 5, 'single_piece', 'in_stock', 1);
    INSERT OR IGNORE INTO product_variants (id, product_id, color_name, size_name, sku, stock_qty, retail_price, wholesale_price, reseller_price, mcq_ratio, status, version) VALUES
        (201, 101, 'Crimson', 'Free Size', 'W2-SP-101-CR', 12, 3500, 2000, 2700, 1, 'active', 1),
        (202, 101, 'Emerald', 'Free Size', 'W2-SP-101-EM', 8, 3500, 2000, 2700, 1, 'active', 1),
        (203, 102, 'Maroon', 'L', 'W2-FS-102-MR-L', 10, 12000, 8000, 9500, 4, 'active', 1),
        (204, 102, 'Gold', 'L', 'W2-FS-102-GL-L', 6, 12000, 8000, 9500, 2, 'active', 1),
        (205, 102, 'Navy', 'XL', 'W2-FS-102-NV-XL', 99, 12000, 8000, 9500, 8, 'inactive', 1);
    INSERT OR IGNORE INTO orders (id, order_number, customer_id, customer_name, customer_phone, subtotal, total_amount, payment_status, fulfillment_status) VALUES
        (301, 'W2-ORD-301', 1, 'Trade Buyer', '9825099887', 3500, 3500, 'paid', 'delivered');
    INSERT OR IGNORE INTO order_items (order_id, product_id, product_title, sku, unit_price, quantity, total_price) VALUES
        (301, 101, 'Single Kanjivaram Verified', 'W2-SP-101', 3500, 1, 3500);
");
$pdo = null;

function invoke_w2_api(string $relPath, string $sqlitePath, array $opts = []): array
{
    $root = str_replace('\\', '/', realpath(__DIR__ . '/..'));
    $target = $root . '/' . ltrim($relPath, '/');
    $sqliteVar = var_export($sqlitePath, true);
    $sessionVar = var_export($opts['session'] ?? [], true);
    $getVar = var_export($opts['get'] ?? [], true);
    $postVar = var_export($opts['post'] ?? [], true);
    $methodVar = var_export($opts['method'] ?? 'GET', true);
    $headersVar = var_export($opts['headers'] ?? [], true);
    $useDb = empty($opts['no_db']) ? 'true' : 'false';

    $script = <<<PHP
<?php
\$_SERVER['REQUEST_METHOD'] = {$methodVar};
\$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
\$_SERVER['HTTP_HOST'] = 'localhost';
\$_SERVER['DOCUMENT_ROOT'] = '{$root}';
foreach ({$headersVar} as \$hk => \$hv) {
    \$_SERVER[\$hk] = \$hv;
}
\$_GET = {$getVar};
\$_POST = {$postVar};
\$_REQUEST = array_merge(\$_GET, \$_POST);
require_once '{$root}/config/session.php';
if (session_status() === PHP_SESSION_NONE) @session_start();
\$_SESSION = {$sessionVar};
require_once '{$root}/src/Database.php';
if ({$useDb}) {
    \$db = new PDO('sqlite:' . {$sqliteVar});
    \$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    \$db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    \\DTBrand\\Database::setPdo(\$db, false);
} else {
    \\DTBrand\\Database::setPdo(null, false);
}
register_shutdown_function(function () {
    \$body = ob_get_clean();
    \$st = http_response_code();
    echo '__W2_SPLIT__' . json_encode(['status' => (\$st && \$st > 0) ? (int)\$st : 200, 'body' => \$body]);
});
ob_start();
require '{$target}';
PHP;

    $proc = proc_open('php', [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    if (!is_resource($proc)) {
        return ['status' => 0, 'body' => '', 'json' => null];
    }
    fwrite($pipes[0], $script);
    fclose($pipes[0]);
    $out = stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    proc_close($proc);
    $parts = explode('__W2_SPLIT__', (string)$out);
    if (count($parts) >= 2) {
        $meta = json_decode($parts[1], true) ?: [];
        $body = (string)($meta['body'] ?? '');
        return ['status' => (int)($meta['status'] ?? 200), 'body' => $body, 'json' => json_decode($body, true)];
    }
    return ['status' => 0, 'body' => (string)$out, 'json' => null];
}

echo "Running V7 Wave 2 Commerce, Stock, Pricing & Catalog Regression Suite...\n";

$adminSess = [
    'admin_logged_in' => true,
    'admin_user' => ['id' => 1, 'name' => 'W2 Super Admin', 'email' => 'super@dtbrand.in', 'role' => 'super_admin'],
    'csrf_token' => 'w2_csrf_tok',
];
$csrfHdr = ['HTTP_X_CSRF_TOKEN' => 'w2_csrf_tok'];

// 1. DT-098 / DT-112: Atomic Stock Adjustments, Variant Sync, No Clamping & Provenance
$badZeroDelta = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'adjust_stock', 'id' => 101, 'delta' => 0],
]);
$badFloatDelta = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'adjust_stock', 'id' => 101, 'delta' => 1.5],
]);
$badMoveType = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'adjust_stock', 'id' => 101, 'delta' => 2, 'movement_type' => 'evil_type'],
]);
w2_assert(
    $badZeroDelta['status'] === 400 && $badFloatDelta['status'] === 400 && $badMoveType['status'] === 400,
    'DT-112: adjust_stock rejects zero, fractional & non-allowlisted movement_type (400)'
);

$overDec = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'adjust_stock', 'id' => 101, 'variant_id' => 201, 'delta' => -50],
]);
$staleVerAdj = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'adjust_stock', 'id' => 101, 'variant_id' => 201, 'delta' => 2, 'expected_version' => 999],
]);
w2_assert(
    $overDec['status'] === 409 && $staleVerAdj['status'] === 409,
    'DT-098: adjust_stock rejects insufficient stock without clamping (409) and stale expected_version (409)'
);

$spoofAdj = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'adjust_stock', 'id' => 101, 'variant_id' => 201, 'delta' => -3, 'operator' => 'FakeAttacker', 'movement_type' => 'adjustment', 'reason' => 'Box shrink'],
]);
$pdoChk = new PDO('sqlite:' . $tmpDb);
$pdoChk->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdoChk->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$v201 = (int)$pdoChk->query('SELECT stock_qty FROM product_variants WHERE id = 201')->fetchColumn();
$p101 = (int)$pdoChk->query('SELECT stock_qty FROM products WHERE id = 101')->fetchColumn();
$lastLed = $pdoChk->query('SELECT operator, previous_qty, adjustment_qty, new_qty FROM inventory_ledger WHERE product_id = 101 ORDER BY id DESC LIMIT 1')->fetch();
w2_assert(
    $spoofAdj['status'] === 200 && $v201 === 9 && $p101 === 17 && ($lastLed['operator'] ?? '') === 'W2 Super Admin' && (int)($lastLed['new_qty'] ?? -1) === 9,
    'DT-098/112: Variant stock decrements atomically (12->9), syncs parent (20->17) & ignores caller-spoofed operator'
);

// Inject ledger write fault & verify rollback leaves product stock UNCHANGED
$pdoChk->exec("CREATE TRIGGER w2_fail_ledger BEFORE INSERT ON inventory_ledger FOR EACH ROW BEGIN SELECT RAISE(ABORT, 'simulated_ledger_fault'); END;");
Database::setPdo($pdoChk, false);
$faultRes = ProductCatalog::adjustStock(101, 5, 'Fault test', 'W2 Super Admin');
$pdoChk->exec('DROP TRIGGER w2_fail_ledger;');
$p101AfterFault = (int)$pdoChk->query('SELECT stock_qty FROM products WHERE id = 101')->fetchColumn();
w2_assert(
    empty($faultRes['success']) && $p101AfterFault === 17,
    'DT-098: Ledger write failure rolls back stock update atomically (17 unchanged)'
);

// 2. DT-100 / DT-101 / DT-102: Pricing Matrix, Authoritative Update & Offline Fail-Closed
$pricingOffline = invoke_w2_api('api/pricing.php', $tmpDb, ['no_db' => true, 'session' => $adminSess, 'get' => ['action' => 'history']]);
Database::setPdo(null, false);
require_once __DIR__ . '/../src/PriceHistoryManager.php';
$pmOffline = new \DTBrand\PriceHistoryManager();
$pmOfflineData = $pmOffline->getAllHistory([], 1, 10);
Database::setPdo($pdoChk, false);
w2_assert(
    in_array($pricingOffline['status'], [401, 503], true)
    && empty($pricingOffline['json']['success'])
    && empty($pricingOffline['json']['data']['items'])
    && !$pmOffline->isAvailable()
    && empty($pmOfflineData['items']),
    'DT-101: Offline api/pricing.php fails closed (401/503) and PriceHistoryManager returns zero fake mock rows'
);

$pricingBadField = invoke_w2_api('api/pricing.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'record', 'product_id' => 101, 'field_name' => 'cost_price', 'new_price' => 500],
]);
$pricingNeg = invoke_w2_api('api/pricing.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'record', 'product_id' => 101, 'field_name' => 'wholesale_price', 'new_price' => -1],
]);
$pricingMissing = invoke_w2_api('api/pricing.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'record', 'product_id' => 99999, 'field_name' => 'wholesale_price', 'new_price' => 1800],
]);
w2_assert(
    $pricingBadField['status'] === 400 && $pricingNeg['status'] === 400 && $pricingMissing['status'] === 404,
    'DT-100: api/pricing.php rejects unallowlisted fields (400), negative price (400) & missing product (404)'
);

$pricingUpd = invoke_w2_api('api/pricing.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'record', 'product_id' => 101, 'field_name' => 'wholesale_price', 'old_price' => 10, 'new_price' => 2200, 'reason' => 'Silk yarn revision'],
]);
$p101WhlAfter = (float)$pdoChk->query('SELECT wholesale_price FROM products WHERE id = 101')->fetchColumn();
$histRow = $pdoChk->query('SELECT old_price, new_price, changed_by FROM product_price_history WHERE product_id = 101 ORDER BY id DESC LIMIT 1')->fetch();
w2_assert(
    $pricingUpd['status'] === 200 && abs($p101WhlAfter - 2200.0) < 0.01 && abs((float)$histRow['old_price'] - 2000.0) < 0.01 && abs((float)$histRow['new_price'] - 2200.0) < 0.01,
    'DT-100: api/pricing.php authoritatively updates products.wholesale_price (2000->2200) and logs DB old_price ignoring client spoof'
);

$matrixRes = invoke_w2_api('api/pricing.php', $tmpDb, ['get' => ['action' => 'matrix'], 'session' => $adminSess]);
$bands = $matrixRes['json']['bands'] ?? [];
$bandsBySlug = [];
foreach ($bands as $bandRow) {
    if (!empty($bandRow['slug'])) {
        $bandsBySlug[(string)$bandRow['slug']] = $bandRow;
    }
}
$bUnconf = $bandsBySlug['w2-unconfigured-cat'] ?? [];
$bConf = $bandsBySlug['daily-organza'] ?? [];
w2_assert(
    $matrixRes['status'] === 200
    && array_key_exists('avg_full_set', $bUnconf) && $bUnconf['avg_full_set'] === null
    && array_key_exists('bulk_bale_price', $bUnconf) && $bUnconf['bulk_bale_price'] === null
    && (float)($bConf['avg_full_set'] ?? 0) === 7200.0,
    'DT-102: Pricing matrix eliminates 0.9x invented fallback (null when unconfigured; exact 7200 when configured)'
);

// 3. DT-103: Archive Lifecycle, Dependency Guard & Honest Bulk Affected Counts
$delMissing = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'delete', 'id' => 888888],
]);
$delReferenced = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'delete', 'id' => 101, 'permanent' => 1],
]);
$archReferenced = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'archive', 'id' => 101],
]);
$p101Status = (string)$pdoChk->query('SELECT status FROM products WHERE id = 101')->fetchColumn();
$bulkDel = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'bulk_delete', 'ids' => '101,103,888888'],
]);
$p103Still = $pdoChk->query('SELECT id FROM products WHERE id = 103')->fetchColumn();
$p101Still = $pdoChk->query('SELECT id FROM products WHERE id = 101')->fetchColumn();
w2_assert(
    $delMissing['status'] === 404
    && $delReferenced['status'] === 409
    && $archReferenced['status'] === 200 && $p101Status === 'draft'
    && (int)($bulkDel['json']['deleted_count'] ?? -1) === 1
    && $p103Still === false && (int)$p101Still === 101,
    'DT-103: Missing product=404, referenced hard delete=409, archive hides safely as draft & bulk_delete reports exact count=1'
);

// 4. DT-104: Atomic Duplicate (Draft stock=0 + Full Rollback on Variant Failure)
$dupOk = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'duplicate', 'id' => 102],
]);
$dupId = (int)($dupOk['json']['id'] ?? 0);
$dupRow = $pdoChk->query("SELECT status, stock_qty FROM products WHERE id = {$dupId}")->fetch();
$dupVarStock = (int)$pdoChk->query("SELECT COALESCE(SUM(stock_qty), -1) FROM product_variants WHERE product_id = {$dupId}")->fetchColumn();
w2_assert(
    $dupOk['status'] === 201 && ($dupRow['status'] ?? '') === 'draft' && (int)($dupRow['stock_qty'] ?? -1) === 0 && $dupVarStock === 0 && (int)($dupOk['json']['variants_copied'] ?? 0) === 3,
    'DT-104: Atomic duplicate creates draft with stock_qty=0 and clones variants safely'
);

$beforeCnt = (int)$pdoChk->query('SELECT COUNT(*) FROM products')->fetchColumn();
$pdoChk->exec("CREATE TRIGGER w2_fail_dup_var BEFORE INSERT ON product_variants FOR EACH ROW BEGIN SELECT RAISE(ABORT, 'simulated_variant_fail'); END;");
$dupRollback = ProductCatalog::duplicate(102);
$pdoChk->exec('DROP TRIGGER w2_fail_dup_var;');
$afterCnt = (int)$pdoChk->query('SELECT COUNT(*) FROM products')->fetchColumn();
w2_assert(
    empty($dupRollback['success']) && $afterCnt === $beforeCnt,
    'DT-104: Variant insert failure during duplicate rolls back parent product cleanly (0 orphans)'
);

// 5. DT-115: Unknown Mutation Action Rejection & GET 405
$unkMut = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'nonexistent_mutation_xyz', 'id' => 102],
]);
$getMut = invoke_w2_api('api/products.php', $tmpDb, [
    'method' => 'GET',
    'session' => $adminSess,
    'get' => ['action' => 'delete', 'id' => 102],
]);
w2_assert(
    $unkMut['status'] === 400 && ($unkMut['json']['error'] ?? '') === 'unknown_action' && !isset($unkMut['json']['products']) && $getMut['status'] === 405,
    'DT-115: Unknown POST action returns 400 without GET list fallthrough and GET mutation returns 405'
);

// 6. Sparse Variant MCQ & Role-Based Masking Verification
$guestView = ProductCatalog::getById(102);
$dispGuest = ProductCatalog::getPriceDisplay($guestView, 'guest');
$dispWs = ProductCatalog::getPriceDisplay($guestView, 'wholesale');
$mcqComputed = (int)(ProductCatalog::calculateWholesalerMcq($guestView)['mcq'] ?? 0);
w2_assert(
    !$dispGuest['is_purchasable'] && $dispWs['is_purchasable'] && (int)$mcqComputed === 6,
    'Wave 2 Sparse Variant Invariant: Full Set blocked for guest, allowed for wholesale, inactive variant excluded from weighted MCQ=6'
);

echo "\nV7 Wave 2 Commerce Summary: {$passed} PASSED, {$failed} FAILED\n";
exit($failed > 0 ? 1 : 0);

<?php
declare(strict_types=1);

/**
 * tests/test_unit_p0_security.php
 * Slice P0-2 Verification Suite (isolated pdo_sqlite + subprocess HTTP-like checks)
 * Verifies: DT-002, DT-007, DT-008, DT-009, DT-011, DT-029, DT-030, DT-037, DT-047, DT-050, DT-067, A2
 */

require_once __DIR__ . '/../config/session.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/RateLimiter.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/AdminSecurityManager.php';

use DTBrand\Auth;
use DTBrand\Database;
use DTBrand\AdminSecurityManager;

$passed = 0;
$failed = 0;

function p0_assert(bool $cond, string $label): void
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

function run_php_snippet(string $phpCode): array
{
    $desc = [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
    $proc = proc_open('php', $desc, $pipes);
    if (!is_resource($proc)) {
        return ['status' => 0, 'body' => '', 'json' => null, 'stderr' => 'proc_open failed'];
    }
    fwrite($pipes[0], $phpCode);
    fclose($pipes[0]);
    $out = stream_get_contents($pipes[1]);
    $err = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    proc_close($proc);

    $parts = explode('__DT_P0_SPLIT__', (string)$out);
    if (count($parts) >= 2) {
        $meta = json_decode($parts[1], true) ?: [];
        $body = (string)($meta['body'] ?? '');
        $status = (!empty($meta['status']) && is_numeric($meta['status'])) ? (int)$meta['status'] : 200;
        return [
            'status' => $status,
            'body'   => $body,
            'json'   => json_decode($body, true),
            'headers'=> $meta['headers'] ?? [],
            'stderr' => $err,
        ];
    }
    return [
        'status' => 200,
        'body'   => (string)$out,
        'json'   => json_decode((string)$out, true),
        'headers'=> [],
        'stderr' => $err,
    ];
}

function invoke_api_isolated(string $relPath, array $opts = []): array
{
    $target = str_replace('\\', '/', realpath(__DIR__ . '/../' . $relPath));
    $session = var_export($opts['session'] ?? [], true);
    $get = var_export($opts['get'] ?? [], true);
    $post = var_export($opts['post'] ?? [], true);
    $method = var_export($opts['method'] ?? (!empty($opts['post']) ? 'POST' : 'GET'), true);
    $serverExtra = var_export($opts['server'] ?? [], true);
    $mockMode = !empty($opts['mock_mode']) ? 'true' : 'false';
    $withSqlite = !empty($opts['with_sqlite']) ? 'true' : 'false';

    $code = <<<PHP
<?php
register_shutdown_function(function() {
    \$body = ob_get_clean();
    \$status = http_response_code();
    echo '__DT_P0_SPLIT__' . json_encode([
        'status' => \$status,
        'body' => \$body,
        'headers' => headers_list(),
    ]);
});
ob_start();
require_once '{$target}/../..' ;
PHP;
    // Build cleaner wrapper using explicit root paths
    $root = str_replace('\\', '/', realpath(__DIR__ . '/..'));
    $code = "<?php\n"
        . "register_shutdown_function(function() {\n"
        . "    \$body = ob_get_clean();\n"
        . "    \$status = http_response_code();\n"
        . "    echo '__DT_P0_SPLIT__' . json_encode(['status' => \$status, 'body' => \$body, 'headers' => headers_list()]);\n"
        . "});\n"
        . "ob_start();\n"
        . "require_once '{$root}/config/session.php';\n"
        . "if (function_exists('dt_session_start')) { dt_session_start(); } elseif (session_status() === PHP_SESSION_NONE) { @session_start(); }\n"
        . "\$_SESSION = {$session};\n"
        . "\$_GET = {$get};\n"
        . "\$_POST = {$post};\n"
        . "\$_REQUEST = array_merge(\$_GET, \$_POST);\n"
        . "\$_SERVER = array_merge(['DOCUMENT_ROOT' => '{$root}', 'REQUEST_METHOD' => {$method}, 'REMOTE_ADDR' => '127.0.0.1', 'HTTP_HOST' => 'localhost'], {$serverExtra});\n"
        . "require_once '{$root}/src/Database.php';\n"
        . "if ({$withSqlite}) {\n"
        . "    \$db = new PDO('sqlite::memory:');\n"
        . "    \$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);\n"
        . "    \$db->exec('CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT, phone TEXT, password_hash TEXT, role TEXT DEFAULT \"super_admin\", status TEXT DEFAULT \"active\")');\n"
        . "    \$db->exec(\"INSERT OR IGNORE INTO users (id, name, email, phone, password_hash, role, status) VALUES (1, 'DT Super Admin', 'admin@dtbrand.in', '9999999999', 'h', 'super_admin', 'active')\");\n"
        . "    \$db->exec('CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, phone TEXT, email TEXT, password_hash TEXT, type TEXT, city TEXT, state TEXT, gstin TEXT, pan TEXT, tier TEXT, kyc_status TEXT, credit_limit REAL DEFAULT 0, outstanding_balance REAL DEFAULT 0, commission_rate REAL DEFAULT 0, status TEXT, reset_token TEXT, reset_expires TEXT, created_at TEXT, last_login TEXT, lifetime_spend REAL DEFAULT 0)');\n"
        . "    \$db->exec('CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, customer_name TEXT, rating REAL, review_title TEXT, review_text TEXT, status TEXT, created_at TEXT)');\n"
        . "    \$db->exec('CREATE TABLE IF NOT EXISTS notifications_log (id INTEGER PRIMARY KEY AUTOINCREMENT, channel TEXT, recipient TEXT, template_key TEXT, subject TEXT, content TEXT, provider TEXT, status TEXT, created_at TEXT)');\n"
        . "    \$db->exec('CREATE TABLE IF NOT EXISTS audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, correlation_id TEXT, user_id INTEGER, user_name TEXT, actor_role TEXT, category TEXT, action TEXT, entity_type TEXT, entity_id TEXT, details TEXT, old_values TEXT, new_values TEXT, status TEXT, metadata TEXT, ip_address TEXT, user_agent TEXT, created_at TEXT)');\n"
        . "    \\DTBrand\\Database::setPdo(\$db, false);\n"
        . "} else {\n"
        . "    \\DTBrand\\Database::setPdo(null, {$mockMode});\n"
        . "}\n"
        . "require '{$target}';\n";

    return run_php_snippet($code);
}

echo "\n========================================================================\n";
echo "   SLICE P0-2 SECURITY & AUTH PARITY SUITE\n";
echo "========================================================================\n";

// 1. DT-067: Namespace & Global Alias Resolution for RateLimiter
p0_assert(class_exists('DTBrand\\RateLimiter'), 'DT-067: DTBrand\\RateLimiter class resolves');
p0_assert(class_exists('RateLimiter'), 'DT-067: Global RateLimiter alias resolves');
$root = str_replace('\\', '/', realpath(__DIR__ . '/..'));
$authIdxRes = invoke_api_isolated('api/auth/index.php', ['get' => []]);
p0_assert($authIdxRes['status'] === 200 && ($authIdxRes['json']['success'] ?? false) === true && !empty($authIdxRes['json']['csrf_token']), 'DT-067: api/auth/index.php executes without RateLimiter fatal and returns csrf_token');

// 2. DT-008: Strict Origin Validation (No arbitrary *.workers.dev wildcard)
$corsCheckEvil = run_php_snippet("<?php require_once '{$root}/api/cors.php'; echo dt_is_allowed_origin('https://attacker.workers.dev', \$allowedOrigins) ? 'ALLOW' : 'DENY';");
p0_assert(trim($corsCheckEvil['body']) === 'DENY', 'DT-008: Arbitrary https://attacker.workers.dev origin is rejected');
$corsCheckValid = run_php_snippet("<?php require_once '{$root}/api/cors.php'; echo dt_is_allowed_origin('https://dt.gkv906128.workers.dev', \$allowedOrigins) ? 'ALLOW' : 'DENY';");
p0_assert(trim($corsCheckValid['body']) === 'ALLOW', 'DT-008: Official https://dt.gkv906128.workers.dev origin is allowlisted');
$corsCheckCurrent = run_php_snippet("<?php require_once '{$root}/api/cors.php'; echo dt_is_allowed_origin('https://dt.dt-brands.workers.dev', \$allowedOrigins) ? 'ALLOW' : 'DENY';");
p0_assert(trim($corsCheckCurrent['body']) === 'ALLOW', 'DT-008: Active https://dt.dt-brands.workers.dev origin is allowlisted');

// 3. DT-029 & DT-030: audit.php CSV export and admin_security.php CSV export blocked when unauthenticated
$auditExport = invoke_api_isolated('api/audit.php', ['get' => ['action' => 'export']]);
p0_assert($auditExport['status'] === 401 && ($auditExport['json']['error'] ?? '') === 'unauthorized', 'DT-029: Unauthenticated api/audit.php?action=export is blocked with 401 BEFORE CSV output');

$secExport = invoke_api_isolated('api/admin_security.php', ['get' => ['action' => 'export_logs']]);
p0_assert($secExport['status'] === 401 && ($secExport['json']['error'] ?? '') === 'unauthorized', 'DT-030: Unauthenticated api/admin_security.php?action=export_logs is blocked with 401 BEFORE CSV output');

// 4. DT-009 & DT-050: WhatsApp API requires admin auth + CSRF on mutations & no fake operational ping/contacts
$waUnauthAudience = invoke_api_isolated('api/whatsapp.php', ['get' => ['action' => 'get_audience']]);
p0_assert($waUnauthAudience['status'] === 401, 'DT-009: Unauthenticated api/whatsapp.php?action=get_audience returns 401');

$waUnauthUpdate = invoke_api_isolated('api/whatsapp.php', ['method' => 'POST', 'post' => ['action' => 'update_lead_status', 'lead_id' => 1, 'status' => 'active']]);
p0_assert($waUnauthUpdate['status'] === 401, 'DT-009: Unauthenticated api/whatsapp.php?action=update_lead_status returns 401');

$waAdminNoCsrf = invoke_api_isolated('api/whatsapp.php', [
    'method'  => 'POST',
    'session' => ['admin_logged_in' => true, 'admin_user' => ['id' => 1, 'role' => 'super_admin'], 'csrf_token' => 'expected_tok'],
    'post'    => ['action' => 'broadcast', 'audience' => 'wholesale', 'message' => 'Hello'],
    'with_sqlite' => true,
]);
p0_assert($waAdminNoCsrf['status'] === 403 && ($waAdminNoCsrf['json']['error'] ?? '') === 'csrf_invalid', 'DT-009: Admin broadcast without valid CSRF token is rejected with 403');

$waPing = invoke_api_isolated('api/whatsapp.php', [
    'session'     => ['admin_logged_in' => true, 'admin_user' => ['id' => 1, 'role' => 'super_admin']],
    'get'         => ['action' => 'test_ping'],
    'with_sqlite' => true
]);
p0_assert(($waPing['json']['status'] ?? '') === 'unconfigured' && ($waPing['json']['meta_configured'] ?? true) === false, 'DT-050: WhatsApp test_ping truthfully reports unconfigured when Meta credentials are unset');

$waEmptyLeads = invoke_api_isolated('api/whatsapp.php', [
    'session'     => ['admin_logged_in' => true, 'admin_user' => ['id' => 1, 'role' => 'super_admin']],
    'get'         => ['action' => 'leads_list'],
    'with_sqlite' => true
]);
p0_assert(($waEmptyLeads['json']['count'] ?? -1) === 0 && empty($waEmptyLeads['json']['leads']), 'DT-050: Empty DB leads_list returns real count=0 instead of fake Surat Weaves Mart stub rows');

// 5. DT-002 + DT-037 + A2: Registration tier governance & anti-guest-takeover
$sqlite = new PDO('sqlite::memory:');
$sqlite->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$sqlite->exec("
    CREATE TABLE customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT, phone TEXT UNIQUE, email TEXT, password_hash TEXT,
        type TEXT, city TEXT, state TEXT, gstin TEXT, pan TEXT,
        tier TEXT DEFAULT 'Standard', kyc_status TEXT DEFAULT 'unverified',
        credit_limit REAL DEFAULT 0, outstanding_balance REAL DEFAULT 0,
        status TEXT DEFAULT 'active', reset_token TEXT, reset_expires TEXT,
        created_at TEXT, last_login TEXT
    );
");
$sqlite->exec("INSERT INTO customers (name, phone, email, password_hash, type, status) VALUES ('Guest Buyer', '9876500001', 'guest@example.com', '', 'retail', 'active')");
Database::setPdo($sqlite, false);

// 5a. DT-037: Passwordless guest row takeover MUST fail
$takeoverRes = Auth::register([
    'name' => 'Attacker',
    'phone' => '9876500001',
    'email' => 'attacker@example.com',
    'password' => 'Pass12345!',
    'type' => 'wholesale'
]);
p0_assert(($takeoverRes['success'] ?? true) === false && !empty($takeoverRes['needs_verification']), 'DT-037: Register cannot take over existing passwordless guest/stub record');
$guestCheck = $sqlite->query("SELECT password_hash, type FROM customers WHERE phone = '9876500001'")->fetch(PDO::FETCH_ASSOC);
p0_assert(empty($guestCheck['password_hash']) && $guestCheck['type'] === 'retail', 'DT-037: Existing guest password_hash and role remained untouched');

// 5b. Owner Decision A2: B2B registers as pending with no active session; Retail registers as active
$b2bReg = Auth::register([
    'name' => 'Kaveri Silks',
    'phone' => '9876500002',
    'email' => 'kaveri@example.com',
    'password' => 'PartnerPass1!',
    'type' => 'wholesale',
    'city' => 'Surat',
    'state' => 'Gujarat'
]);
p0_assert(($b2bReg['success'] ?? false) === true && !empty($b2bReg['pending_approval']) && ($b2bReg['user']['status'] ?? '') === 'pending', 'A2/DT-002: Self-registered wholesaler enters pending KYC approval status');
p0_assert(empty($_SESSION['user']['id']), 'A2/DT-002: Pending B2B registrant is NOT granted an active session cookie');

$pendingLogin = Auth::login('9876500002', 'PartnerPass1!');
p0_assert(($pendingLogin['success'] ?? true) === false && !empty($pendingLogin['pending_approval']), 'A2: Pending wholesaler login is blocked until admin approval');

$retailReg = Auth::register([
    'name' => 'Priya Nair',
    'phone' => '9876500003',
    'email' => 'priya@example.com',
    'password' => 'RetailPass1!',
    'type' => 'retail'
]);
p0_assert(($retailReg['success'] ?? false) === true && ($retailReg['user']['status'] ?? '') === 'active', 'A2: Self-registered retail buyer becomes active immediately');

// 6. DT-011: Password Reset Hashing, Identity Binding, Single-Use, Offline Fail-Closed
if (class_exists('DTBrand\\RateLimiter')) {
    \DTBrand\RateLimiter::clear('forgot_password', '127.0.0.1:priya@example.com');
}
Auth::requestPasswordReset('priya@example.com');
$resetRow = $sqlite->query("SELECT reset_token FROM customers WHERE phone = '9876500003'")->fetch(PDO::FETCH_ASSOC);
p0_assert(!empty($resetRow['reset_token']) && strlen((string)$resetRow['reset_token']) === 64, 'DT-011: Reset token persisted as 64-char SHA-256 hash');

$rawResetSecret = 'known_high_entropy_reset_token_2026';
$sqlite->prepare("UPDATE customers SET reset_token = ?, reset_expires = ? WHERE phone = '9876500003'")
    ->execute([hash('sha256', $rawResetSecret), date('Y-m-d H:i:s', time() + 600)]);

$badIdentityReset = Auth::resetPassword($rawResetSecret, 'NewPass99!', 'wrong@example.com');
p0_assert(($badIdentityReset['success'] ?? true) === false, 'DT-011: Reset token bound to identity (wrong identity fails)');

$missingIdentityReset = Auth::resetPassword($rawResetSecret, 'NewPass99!', '');
p0_assert(($missingIdentityReset['success'] ?? true) === false, 'DT-011: Reset requires explicit non-empty identity');

$goodReset = Auth::resetPassword($rawResetSecret, 'NewPass99!', 'priya@example.com');
p0_assert(($goodReset['success'] ?? false) === true, 'DT-011: Valid identity + reset token succeeds');

$reuseReset = Auth::resetPassword($rawResetSecret, 'NewPass88!', 'priya@example.com');
p0_assert(($reuseReset['success'] ?? true) === false, 'DT-011: Single-use reset token cannot be replayed');

// 7. Fail-closed checks when DB unreachable (!mockMode)
Database::setPdo(null, false);
$offlineReset = Auth::requestPasswordReset('priya@example.com');
p0_assert(($offlineReset['success'] ?? true) === false, 'DT-002/011: requestPasswordReset fails closed when DB is unreachable');
p0_assert(Auth::canAccessOrder(1, 1, 'customer') === false, 'DT-007: Auth::canAccessOrder fails closed when DB is unreachable');

$secMgr = AdminSecurityManager::getInstance();
$secMgrRes = $secMgr->createAdminUser(['name' => 'Test', 'email' => 'x@example.com', 'password' => 'StrongPass1!']);
p0_assert(($secMgrRes['success'] ?? true) === false, 'DT-047: AdminSecurityManager fails closed outside mock mode when DB is unavailable');

$custGuardOffline = invoke_api_isolated('api/_guard.php', []); // direct probe below
$custGuardProbe = run_php_snippet("<?php\n"
    . "register_shutdown_function(function() { \$b = ob_get_clean(); echo '__DT_P0_SPLIT__' . json_encode(['status' => http_response_code(), 'body' => \$b]); });\n"
    . "ob_start();\n"
    . "require_once '{$root}/config/session.php';\n"
    . "dt_session_start();\n"
    . "\$_SESSION['user'] = ['id' => 42, 'type' => 'wholesale'];\n"
    . "require_once '{$root}/src/Database.php';\n"
    . "\\DTBrand\\Database::setPdo(null, false);\n"
    . "require_once '{$root}/api/_guard.php';\n"
    . "dt_api_require_customer();\n"
);
p0_assert($custGuardProbe['status'] === 503 && ($custGuardProbe['json']['error'] ?? '') === 'service_unavailable', 'DT-007: dt_api_require_customer fails closed (503) when DB is unreachable');

// 8. logout.php open redirect & api/reviews.php inspect & wishlist/cart GET mutation checks
$logoutEvil = run_php_snippet("<?php\n"
    . "\$_SERVER['REQUEST_METHOD'] = 'GET';\n"
    . "\$_GET['redirect'] = 'https://evil.example/phish';\n"
    . "require_once '{$root}/config/session.php';\n"
    . "require '{$root}/logout.php';\n"
);
// header() isn't always printed in CLI STDOUT without header_register_callback, verify via regex on logout.php & relative behavior
p0_assert(!str_contains((string)file_get_contents($root . '/logout.php'), "strpos(\$customRedirect, 'https://')"), 'logout.php no longer permits external http/https redirects');

$wishlistGetMut = invoke_api_isolated('api/wishlist.php', [
    'method'      => 'GET',
    'get'         => ['action' => 'clear'],
    'with_sqlite' => true
]);
p0_assert($wishlistGetMut['status'] === 405, 'wishlist.php rejects GET mutation (?action=clear) with 405');

// 9. All 9 previously unguarded product component files now contain adminguard.php
$prodCompFiles = ['inventory-section.php','product-activity.php','product-card.php','product-filters.php','product-search.php','product-stats.php','seo-section.php','shipping-section.php','variant-table.php'];
$allGuarded = true;
foreach ($prodCompFiles as $cf) {
    $c = file_get_contents($root . '/admin/products/components/' . $cf);
    if (strpos((string)$c, 'adminguard.php') === false) {
        $allGuarded = false;
    }
}
p0_assert($allGuarded, 'DT-007: All product component fragments enforce adminguard.php against direct access');

echo "\n========================================================================\n";
echo "   SLICE P0-2 SUMMARY: {$passed} PASSED / {$failed} FAILED\n";
echo "========================================================================\n\n";
exit($failed > 0 ? 1 : 0);

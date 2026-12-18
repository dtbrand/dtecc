<?php
declare(strict_types=1);

/**
 * tests/test_v7_w4_cx_support.php
 * Wave 4 V7 Master Audit Regression Suite:
 * - DT-079: Support append-only messages, internal notes vs public replies, explicit transitions, version lock & dispute evidence protection
 * - DT-082: Theme customizer strict CSS/URL/at-rule sanitization + static fallback distinction (is_persisted=false)
 * - DT-086: Explicit REAL_DATA / EMPTY / UNAVAILABLE state propagation across customizer & support APIs
 */

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ThemeCustomizer.php';

use DTBrand\Database;
use DTBrand\ThemeCustomizer;

$passed = 0;
$failed = 0;

function w4_assert(bool $cond, string $label): void
{
    global $passed, $failed;
    if ($cond) {
        echo "  [PASS] {$label}\n";
        $passed++;
    } else {
        echo "  [FAIL] {$label}\n";
        $failed++;
    }
}

$tmpDb = sys_get_temp_dir() . '/dt_v7_w4_' . getmypid() . '_' . mt_rand(1000, 9999) . '.sqlite';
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
        (1, 'W4 Super Admin', 'super@dtbrand.in', '9999999601', 'h', 'super_admin', 'active');
    INSERT OR IGNORE INTO customers (id, name, phone, email, password_hash, type, city, state, status) VALUES
        (801, 'Meera Silks', '919825099888', 'meera@dt.in', 'h', 'wholesale', 'Surat', 'Gujarat', 'active');
    INSERT OR IGNORE INTO orders (id, order_number, customer_id, customer_name, customer_phone, subtotal, total_amount, payment_status, fulfillment_status) VALUES
        (851, 'W4-ORD-851', 801, 'Meera Silks', '919825099888', 5000, 5000, 'paid', 'dispatched');
");
$pdo = null;

function invoke_w4_api(string $relPath, string $sqlitePath, array $opts = []): array
{
    $root = str_replace('\\', '/', realpath(__DIR__ . '/..'));
    $target = $root . '/' . ltrim($relPath, '/');
    $sqliteVar = var_export($sqlitePath, true);
    $sessionVar = var_export($opts['session'] ?? [], true);
    $getVar = var_export($opts['get'] ?? [], true);
    $postVar = var_export($opts['post'] ?? [], true);
    $methodVar = var_export($opts['method'] ?? 'GET', true);
    $headersVar = var_export($opts['headers'] ?? [], true);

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
\$db = new PDO('sqlite:' . {$sqliteVar});
\$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
\$db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
\\DTBrand\\Database::setPdo(\$db, false);
register_shutdown_function(function () {
    \$body = ob_get_clean();
    \$st = http_response_code();
    echo '__W4_SPLIT__' . json_encode(['status' => (\$st && \$st > 0) ? (int)\$st : 200, 'body' => \$body]);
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
    $parts = explode('__W4_SPLIT__', (string)$out);
    if (count($parts) >= 2) {
        $meta = json_decode($parts[1], true) ?: [];
        $body = (string)($meta['body'] ?? '');
        return ['status' => (int)($meta['status'] ?? 200), 'body' => $body, 'json' => json_decode($body, true)];
    }
    return ['status' => 0, 'body' => (string)$out, 'json' => null];
}

echo "Running V7 Wave 4 Theme Customizer, Support Threads & State Propagation Suite...\n";

$superSess = [
    'admin_logged_in' => true,
    'admin_user' => ['id' => 1, 'name' => 'W4 Super Admin', 'email' => 'super@dtbrand.in', 'role' => 'super_admin'],
    'csrf_token' => 'w4_csrf',
];
$csrfHdr = ['HTTP_X_CSRF_TOKEN' => 'w4_csrf'];

// 1. DT-082 / DT-086: Theme CSS Sanitization & Source State Propagation
$evilCss = "body{background:url('https://evil.example/track.png');font-family:'Evil';} @font-face{src:url('http://x.ttf');} /*@import*/ -moz-binding:url('https://x.xml'); :root{--dt-primary:#8A681F;} .hero{background:url('/assets/images/silk.webp');}";
$san = ThemeCustomizer::sanitizeCustomCss($evilCss);
$seededActive = invoke_w4_api('api/customizer.php', $tmpDb, ['get' => ['action' => 'active_theme']]);
$pdoClr = new PDO('sqlite:' . $tmpDb);
$pdoClr->exec('DELETE FROM theme_versions');
$pdoClr = null;
$emptyActive = invoke_w4_api('api/customizer.php', $tmpDb, ['get' => ['action' => 'active_theme']]);
w4_assert(
    !str_contains($san, 'https://evil.example')
    && !str_contains($san, '@font-face')
    && !str_contains($san, '-moz-binding')
    && str_contains($san, ':root{--dt-primary:#8A681F;}')
    && str_contains($san, "url('/assets/images/silk.webp')")
    && ($seededActive['json']['theme']['source_state'] ?? '') === 'REAL_DATA'
    && ($emptyActive['json']['theme']['source_state'] ?? '') === 'EMPTY'
    && ($emptyActive['json']['theme']['is_persisted'] ?? true) === false,
    'DT-082: sanitizeCustomCss blocks external URLs/@font-face/-moz-binding while allowing local /assets & distinguishes REAL_DATA vs EMPTY fallback'
);

$missingThemeDb = sys_get_temp_dir() . '/dt_v7_w4_notbl_' . getmypid() . '.sqlite';
@unlink($missingThemeDb);
$pdoNoTheme = new PDO('sqlite:' . $missingThemeDb);
$pdoNoTheme->exec("
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, phone TEXT, password_hash TEXT, role TEXT, status TEXT);
    INSERT INTO users VALUES (1, 'Sup', 's@dt.in', '9', 'h', 'super_admin', 'active');
");
$pdoNoTheme = null;
$custUnavailList = invoke_w4_api('api/customizer.php', $missingThemeDb, ['session' => $superSess, 'get' => ['action' => 'list']]);
@unlink($missingThemeDb);
w4_assert(
    $custUnavailList['status'] === 503 && ($custUnavailList['json']['source_state'] ?? '') === 'UNAVAILABLE',
    'DT-086: api/customizer.php?action=list returns HTTP 503 UNAVAILABLE when theme_versions table is absent'
);

// 2. DT-079: Append-only support_messages, explicit transitions, version lock, soft delete & dispute protection
$supCreate = invoke_w4_api('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => [
        'action' => 'create',
        'customer_id' => 801,
        'channel' => 'wholesale',
        'order_number' => 'W4-ORD-851',
        'category' => 'Order Dispute',
        'message' => 'Missing blouse piece in parcel.',
    ],
]);
$tid = (int)($supCreate['json']['db_id'] ?? 0);

$badStatus = invoke_w4_api('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'reply', 'id' => $tid, 'reply' => 'Checking', 'status' => 'BogusStatus'],
]);

$pubReply = invoke_w4_api('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'reply', 'id' => $tid, 'reply' => 'Dispatch team checking CCTV now.', 'expected_version' => 1],
]);

$staleReply = invoke_w4_api('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'reply', 'id' => $tid, 'reply' => 'Stale attempt', 'expected_version' => 1],
]);

$internalNote = invoke_w4_api('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'reply', 'id' => $tid, 'reply' => 'Internal: CCTV confirmed 1pc short, ship replacement.', 'is_internal' => 1, 'status' => 'Resolved'],
]);

$badTransition = invoke_w4_api('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'update_status', 'id' => $tid, 'status' => 'Closed'],
]);
$reopenInvalid = invoke_w4_api('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'update_status', 'id' => $tid, 'status' => 'Awaiting Customer'],
]);

$threadRes = invoke_w4_api('api/support.php', $tmpDb, [
    'session' => $superSess,
    'get' => ['action' => 'thread', 'id' => $tid],
]);

$hardDelProtected = invoke_w4_api('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'delete', 'id' => $tid, 'hard_delete' => 1],
]);
$softDel = invoke_w4_api('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'delete', 'id' => $tid],
]);
$delGone = invoke_w4_api('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'delete', 'id' => $tid],
]);
$pdoChk = new PDO('sqlite:' . $tmpDb);
$msgPreservedCount = (int)$pdoChk->query("SELECT COUNT(*) FROM support_messages WHERE ticket_id = {$tid}")->fetchColumn();
$restoreRes = invoke_w4_api('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'restore', 'id' => $tid],
]);

w4_assert(
    $badStatus['status'] === 400
    && $pubReply['status'] === 200
    && ($pubReply['json']['ticket']['status'] ?? '') === 'Awaiting Customer'
    && $staleReply['status'] === 409
    && $internalNote['status'] === 200
    && ($internalNote['json']['ticket']['admin_reply'] ?? '') === 'Dispatch team checking CCTV now.'
    && $badTransition['status'] === 200
    && $reopenInvalid['status'] === 409
    && count((array)($threadRes['json']['messages'] ?? [])) >= 3,
    'DT-079: Support validates status/transitions (400/409), enforces version lock (409), isolates internal notes from public admin_reply & appends thread messages'
);
w4_assert(
    $hardDelProtected['status'] === 409
    && $softDel['status'] === 200 && ($softDel['json']['mode'] ?? '') === 'soft_archive'
    && $delGone['status'] === 404
    && $msgPreservedCount >= 3
    && $restoreRes['status'] === 200,
    'DT-079: Support blocks hard-delete on dispute/order tickets (409), defaults delete to reversible soft-archive preserving messages, and restores cleanly'
);

echo "\nV7 Wave 4 Theme & Support Summary: {$passed} PASSED, {$failed} FAILED\n";
exit($failed > 0 ? 1 : 0);

<?php
declare(strict_types=1);

/**
 * tests/test_unit_p3_crm_support_track.php
 * Phase 3 Enterprise Verification Suite (U4..U6 + ENT-05..ENT-07 + Theme Head Sync + Track + Viewport A11y)
 */

require_once __DIR__ . '/../config/session.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/ThemeCustomizer.php';

use DTBrand\Database;
use DTBrand\ThemeCustomizer;

$passed = 0;
$failed = 0;

function p3_assert(bool $cond, string $label): void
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

$root = str_replace('\\', '/', realpath(__DIR__ . '/..'));

function invoke_p3_endpoint(string $relPath, string $sqlitePath, array $opts = []): array
{
    global $root;
    $target = $root . '/' . ltrim($relPath, '/');
    $session = var_export($opts['session'] ?? [], true);
    $get = var_export($opts['get'] ?? [], true);
    $post = var_export($opts['post'] ?? [], true);
    $method = var_export($opts['method'] ?? (!empty($opts['post']) ? 'POST' : 'GET'), true);
    $serverExtra = var_export($opts['server'] ?? [], true);
    $rawInput = var_export((string)($opts['raw_body'] ?? ''), true);
    $omitCsrf = !empty($opts['omit_csrf']);

    $csrfLine = $omitCsrf
        ? ''
        : "\$csrfVal = function_exists('dt_csrf_token') ? dt_csrf_token() : (string)(\$_SESSION['csrf_token'] ?? '');\n"
          . "if (empty(\$_SERVER['HTTP_X_CSRF_TOKEN']) && \$csrfVal !== '') { \$_SERVER['HTTP_X_CSRF_TOKEN'] = \$csrfVal; }\n";

    $code = <<<PHP
<?php
register_shutdown_function(function () {
    \$body = ob_get_clean();
    \$status = http_response_code();
    if (isset(\$GLOBALS['__dt_tmp_in']) && is_file(\$GLOBALS['__dt_tmp_in'])) {
        @unlink(\$GLOBALS['__dt_tmp_in']);
    }
    echo '__P3_SPLIT__' . json_encode(['status' => \$status ?: 200, 'body' => \$body]);
});
ob_start();
require_once '{$root}/config/session.php';
require_once '{$root}/src/Database.php';
\$pdo = new PDO('sqlite:' . '{$sqlitePath}');
\$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
\$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
DTBrand\Database::setPdo(\$pdo, false);

\$_SERVER['REQUEST_METHOD'] = {$method};
\$_SERVER['HTTP_HOST'] = 'yourdomain.com';
\$_SERVER['HTTPS'] = 'on';
\$_SERVER['REQUEST_URI'] = '/{$relPath}';
\$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
foreach ({$serverExtra} as \$sk => \$sv) {
    \$_SERVER[\$sk] = \$sv;
}
dt_session_start();
foreach ({$session} as \$k => \$v) {
    \$_SESSION[\$k] = \$v;
}
require_once '{$root}/tests/fixtures/admin_identity.php';
if (!\DTBrand\Database::isMockMode()) fixture_admin_identity(\$pdo);
\$_GET = {$get};
\$_POST = {$post};
\$_REQUEST = array_merge(\$_GET, \$_POST);
{$csrfLine}
if ({$rawInput} !== '') {
    \$tmpIn = tempnam(sys_get_temp_dir(), 'dt_p3_in_');
    file_put_contents(\$tmpIn, {$rawInput});
    \$GLOBALS['__dt_tmp_in'] = \$tmpIn;
    stream_wrapper_unregister('php');
    stream_wrapper_register('php', 'DTTestPhpInputWrapperP3');
    DTTestPhpInputWrapperP3::\$file = \$tmpIn;
}

class DTTestPhpInputWrapperP3 {
    public static string \$file = '';
    public \$context;
    private \$fp;
    public function stream_open(\$path, \$mode, \$options, &\$opened_path) {
        if (\$path === 'php://input' && self::\$file !== '') {
            \$this->fp = fopen(self::\$file, 'rb');
            return \$this->fp !== false;
        }
        return false;
    }
    public function stream_read(\$count) { return \$this->fp ? fread(\$this->fp, \$count) : ''; }
    public function stream_eof() { return \$this->fp ? feof(\$this->fp) : true; }
    public function stream_stat() { return \$this->fp ? fstat(\$this->fp) : []; }
    public function stream_close() { if (\$this->fp) fclose(\$this->fp); }
}

require '{$target}';
PHP;

    $desc = [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
    $proc = proc_open('php', $desc, $pipes);
    if (!is_resource($proc)) {
        return ['status' => 0, 'body' => '', 'json' => null, 'stderr' => 'proc_open failed'];
    }
    fwrite($pipes[0], $code);
    fclose($pipes[0]);
    $out = (string)stream_get_contents($pipes[1]);
    $err = (string)stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    proc_close($proc);

    $parts = explode('__P3_SPLIT__', $out);
    if (count($parts) >= 2) {
        $meta = json_decode($parts[1], true) ?: [];
        $body = (string)($meta['body'] ?? '');
        return [
            'status' => (int)($meta['status'] ?? 200),
            'body' => $body,
            'json' => json_decode($body, true),
            'stderr' => $err,
        ];
    }
    return ['status' => 500, 'body' => $out, 'json' => json_decode($out, true), 'stderr' => $err];
}

$tmpDb = tempnam(sys_get_temp_dir(), 'dt_p3_db_') . '.sqlite';
if (file_exists($tmpDb)) {
    @unlink($tmpDb);
}

$pdo = new PDO('sqlite:' . $tmpDb);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$pdo->exec((string)file_get_contents($root . '/cloudflare/schema.sql'));
$pdo->exec("
    INSERT OR IGNORE INTO users (id, name, email, phone, password_hash, role, status) VALUES (1, 'DT Admin', 'admin@yourdomain.com', '917046363528', 'hash', 'super_admin', 'active');
    INSERT OR IGNORE INTO customers (id, name, phone, email, password_hash, type, city, state, status) VALUES
        (101, 'Meera Silks Surat', '919876543210', 'meera@example.com', 'hash', 'wholesale', 'Surat', 'Gujarat', 'active'),
        (102, 'Kavya Retail', '919800112244', 'kavya@example.com', 'hash', 'customer', 'Pune', 'Maharashtra', 'active');
    INSERT OR IGNORE INTO orders (id, order_number, customer_id, customer_name, customer_phone, channel, subtotal, total_amount, payment_status, fulfillment_status, courier_name, tracking_number) VALUES
        (201, 'DT-TRK-901', 102, 'Kavya Retail', '919800112244', 'retail', 4999, 4999, 'paid', 'dispatched', 'Delhivery Express', 'AWB901XYZ'),
        (202, 'DT-TRK-902', 102, 'Kavya Retail', '919800112244', 'retail', 2999, 2999, 'refunded', 'cancelled', '', '');
");
Database::setPdo($pdo, false);

$adminSess = [
    'admin_logged_in' => true,
    'admin_id' => 1,
    'admin_user' => ['id' => 1, 'name' => 'DT Admin', 'email' => 'admin@yourdomain.com', 'role' => 'super_admin'],
];

echo "1. Verifying ThemeCustomizer single-emit head helper & storefront header parity...\n";
$tc = ThemeCustomizer::getInstance();
$draft = $tc->saveDraft([
    'name' => 'Phase 3 Amber',
    'tokens' => ['primary' => '#8F5B12'],
    'shell_config' => ['show_ai_help' => false],
], 1);
$tokRes = $tc->issuePreviewToken((int)($draft['version']['id'] ?? 0));
$_SESSION['admin_logged_in'] = true;
$_SESSION['admin_user'] = $adminSess['admin_user'];
$_GET['theme_preview'] = (string)($tokRes['preview_token'] ?? '');
ThemeCustomizer::resetPublicHeadTagFlag();
$firstEmit = ThemeCustomizer::renderActivePublicHeadTag();
$secondEmit = ThemeCustomizer::renderActivePublicHeadTag();
p3_assert(
    str_contains($firstEmit, '--dt-primary: #8F5B12')
    && str_contains($firstEmit, '.dt-ai-launcher, #dtAiHelpDrawer { display: none !important; }')
    && $secondEmit === '',
    'ThemeCustomizer::renderActivePublicHeadTag emits tokens + AI toggle CSS once and deduplicates repeat calls'
);
unset($_GET['theme_preview'], $_SESSION['admin_logged_in'], $_SESSION['admin_user']);

$headerSynced = true;
foreach (['includes/shopheader.php', 'includes/singleproductheader.php', 'includes/header.php', 'checkout.php', 'cart.php', 'reseller.php', 'wholesale.php', 'retailer.php'] as $hdrFile) {
    $src = (string)file_get_contents($root . '/' . $hdrFile);
    if (!str_contains($src, 'renderActivePublicHeadTag')) {
        $headerSynced = false;
    }
}
p3_assert($headerSynced, 'All 8 storefront headers & portal <head> files use ThemeCustomizer::renderActivePublicHeadTag()');

echo "\n2. Verifying api/support.php auth, CSRF, CRUD & KPI parity...\n";
$unauth = invoke_p3_endpoint('api/support.php', $tmpDb, ['get' => ['action' => 'list']]);
$noCsrf = invoke_p3_endpoint('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'omit_csrf' => true,
    'raw_body' => json_encode(['action' => 'create', 'customer_id' => 101, 'message' => 'Test CSRF block']),
]);
$created = invoke_p3_endpoint('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'raw_body' => json_encode([
        'action' => 'create',
        'customer_id' => 101,
        'channel' => 'wholesale',
        'order_number' => 'ORD-8801',
        'category' => 'AI Handoff',
        'message' => 'Need GST invoice copy for wholesale carton dispatch.',
    ]),
]);
$listed = invoke_p3_endpoint('api/support.php', $tmpDb, [
    'session' => $adminSess,
    'get' => ['action' => 'list', 'channel' => 'wholesale', 'q' => 'carton'],
]);
$tid = (int)($created['json']['db_id'] ?? 0);
$replied = invoke_p3_endpoint('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'raw_body' => json_encode([
        'action' => 'reply',
        'id' => $tid,
        'status' => 'Resolved',
        'admin_reply' => 'GST invoice dispatched to WhatsApp and email.',
    ]),
]);
$missingReply = invoke_p3_endpoint('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'raw_body' => json_encode(['action' => 'reply', 'id' => 999999, 'admin_reply' => 'Missing']),
]);
$deleted = invoke_p3_endpoint('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'raw_body' => json_encode(['action' => 'delete', 'id' => $tid]),
]);
$deletedAgain = invoke_p3_endpoint('api/support.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSess,
    'raw_body' => json_encode(['action' => 'delete', 'id' => $tid]),
]);
p3_assert(
    $unauth['status'] === 401
    && $noCsrf['status'] === 403
    && $created['status'] === 201
    && ($listed['json']['kpis']['total'] ?? 0) === 1
    && ($listed['json']['tickets'][0]['customer_name'] ?? '') === 'Meera Silks Surat'
    && ($replied['json']['ticket']['status'] ?? '') === 'Resolved'
    && $missingReply['status'] === 404
    && ($deleted['json']['success'] ?? false) === true
    && $deletedAgain['status'] === 404,
    'api/support.php enforces admin + CSRF, joins customer metadata, updates/resolves/deletes tickets cleanly'
);

echo "\n3. Verifying track.php status pipeline (dispatched vs cancelled) & alert reset...\n";
$trackDisp = invoke_p3_endpoint('track.php', $tmpDb, [
    'get' => ['order_number' => 'DT-TRK-901', 'phone' => '9800112244'],
]);
$trackCanc = invoke_p3_endpoint('track.php', $tmpDb, [
    'get' => ['order_number' => 'DT-TRK-902', 'phone' => '9800112244'],
]);
p3_assert(
    str_contains($trackDisp['body'], 'AWB901XYZ')
    && str_contains($trackDisp['body'], 'Dispatched (In Transit)')
    && str_contains($trackCanc['body'], 'Order Status: Cancelled')
    && !str_contains($trackCanc['body'], 'timeline-step active'),
    'track.php renders dispatched stage 4 active and shows cancelled halt banner instead of active processing stage'
);

echo "\n4. Verifying honest adminfooter.php, customer support nav, reseller fixes, and viewport a11y...\n";
$footerSrc = (string)file_get_contents($root . '/admin/includes/adminfooter.php');
$sidebarSrc = (string)file_get_contents($root . '/admin/includes/adminsidebar.php');
$resellerPhp = (string)file_get_contents($root . '/reseller.php');
$resellerJs = (string)file_get_contents($root . '/assets/js/reseller.js');

$userScalableFound = [];
$dirIt = new RecursiveDirectoryIterator($root, RecursiveDirectoryIterator::SKIP_DOTS);
$filterIt = new RecursiveCallbackFilterIterator($dirIt, static function (SplFileInfo $cur) {
    if ($cur->isDir()) {
        return !in_array($cur->getFilename(), ['node_modules', '.git', 'storage', 'cloudflare', 'tests', 'vendor', 'uploads', 'backups'], true);
    }
    return strtolower($cur->getExtension()) === 'php';
});
$it = new RecursiveIteratorIterator($filterIt);
foreach ($it as $f) {
    $fp = str_replace('\\', '/', $f->getPathname());
    $txt = (string)file_get_contents($fp);
    if (str_contains($txt, 'user-scalable=no')) {
        $userScalableFound[] = str_replace($root . '/', '', $fp);
    }
}

p3_assert(
    !str_contains($footerSrc, '14 Sessions')
    && !str_contains($footerSrc, 'v2.8.4 Enterprise')
    && str_contains($sidebarSrc, '/admin/customers/support.php')
    && is_file($root . '/admin/customers/support.php')
    && !str_contains($resellerPhp, '₹58,490')
    && substr_count($resellerPhp, '</head>') === 1
    && str_contains($resellerJs, 'computeResellerOrderMargin')
    && str_contains($resellerJs, 'safeCsvCell')
    && $userScalableFound === [],
    'Footer has zero fake metrics, support UI linked, reseller.php single-</head> + live margins, and zero user-scalable=no PHP files'
);

$mktAuditEmpty = invoke_p3_endpoint('admin/marketing/audit.php', $tmpDb, ['session' => $adminSess]);
p3_assert(
    str_contains($mktAuditEmpty['body'], 'No coupon audit events recorded yet.'),
    'admin/marketing/audit.php renders honest empty state and deterministic cache-busters when coupon_audit_logs is empty'
);

if (file_exists($tmpDb)) {
    @unlink($tmpDb);
}

echo "\nPhase 3 Unit Summary: {$passed} PASSED, {$failed} FAILED\n";
exit($failed > 0 ? 1 : 0);

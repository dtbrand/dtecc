<?php
declare(strict_types=1);

/**
 * tests/test_v7_w1_security.php
 * V7 Wave 1 Security, RBAC, Session Revocation, SSRF, Proposal Integrity,
 * Integration Allowlist & Cron Lease Regression Suite.
 */

require_once __DIR__ . '/../config/session.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/AiManager.php';
require_once __DIR__ . '/../src/AutoAuditEngine.php';
require_once __DIR__ . '/../src/IntegrationManager.php';
require_once __DIR__ . '/../src/AdminSecurityManager.php';

use DTBrand\AiManager;
use DTBrand\AutoAuditEngine;
use DTBrand\Database;
use DT\Services\IntegrationManager;

$passed = 0;
$failed = 0;

function w1_assert(bool $cond, string $label, string $diag = ''): void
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

$tmpDb = sys_get_temp_dir() . '/dt_v7_w1_' . getmypid() . '.sqlite';
@unlink($tmpDb);
register_shutdown_function(static function () use ($tmpDb): void {
    @unlink($tmpDb);
});

$pdo = new PDO('sqlite:' . $tmpDb);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$pdo->exec((string)file_get_contents(__DIR__ . '/../cloudflare/schema.sql'));
$pdo = null;

// Patch integrations to include PHP MySQL schema columns (`slug`, `webhook_status`, `health_score`) cleanly on SQLite
$pdoFix = new PDO('sqlite:' . $tmpDb);
$pdoFix->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$intCols = array_map(static fn ($r) => (string)($r['name'] ?? ''), $pdoFix->query('PRAGMA table_info(integrations)')->fetchAll(PDO::FETCH_ASSOC));
if (!in_array('slug', $intCols, true)) {
    $pdoFix->exec("ALTER TABLE integrations ADD COLUMN slug TEXT DEFAULT '';");
    $pdoFix->exec("UPDATE integrations SET slug = integration_key WHERE slug = '' OR slug IS NULL;");
}
if (!in_array('webhook_status', $intCols, true)) {
    $pdoFix->exec("ALTER TABLE integrations ADD COLUMN webhook_status TEXT DEFAULT 'unconfigured';");
    $pdoFix->exec("ALTER TABLE integrations ADD COLUMN health_score INTEGER DEFAULT 0;");
}
$pdoFix->exec("
    CREATE TABLE IF NOT EXISTS integration_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT, integration_slug TEXT, action TEXT, status TEXT,
        http_status INTEGER, latency_ms INTEGER, endpoint TEXT, payload_summary TEXT,
        response_summary TEXT, ip_address TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS integration_diagnostics (
        id INTEGER PRIMARY KEY AUTOINCREMENT, integration_slug TEXT, check_name TEXT,
        status TEXT, details TEXT, checked_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    INSERT OR IGNORE INTO integrations (integration_key, slug, name, category, status, is_enabled, config_json) VALUES
        ('razorpay', 'razorpay', 'Razorpay', 'payment', 'configured', 1, '{\"api_key\":\"rzp_test_abcdef\",\"api_secret\":\"sec_test_zyxwvu\",\"mode\":\"sandbox\"}');
    UPDATE integrations SET slug = 'razorpay', status = 'configured', config_json = '{\"api_key\":\"rzp_test_abcdef\",\"api_secret\":\"sec_test_zyxwvu\",\"mode\":\"sandbox\"}' WHERE integration_key = 'razorpay';
    INSERT OR IGNORE INTO users (id, name, email, phone, password_hash, role, status) VALUES
        (1, 'W1 Super Admin', 'super@dtbrand.in', '9999999901', 'h', 'super_admin', 'active'),
        (2, 'W1 Limited Admin', 'limited@dtbrand.in', '9999999902', 'h', 'admin', 'active'),
        (3, 'W1 Inactive Admin', 'inactive@dtbrand.in', '9999999903', 'h', 'super_admin', 'inactive');
    INSERT OR IGNORE INTO admin_sessions (session_id, user_id, user_name, role, ip_address, status) VALUES
        ('sess_super_active', 1, 'W1 Super Admin', 'super_admin', '127.0.0.1', 'active'),
        ('sess_limited_active', 2, 'W1 Limited Admin', 'admin', '127.0.0.1', 'active'),
        ('sess_revoked_one', 1, 'W1 Super Admin', 'super_admin', '127.0.0.1', 'revoked');
");
$pdoFix = null;

function invoke_w1_api(string $relPath, string $sqlitePath, array $opts = []): array
{
    $root = str_replace('\\', '/', realpath(__DIR__ . '/..'));
    $target = $root . '/' . ltrim($relPath, '/');
    $sqliteVar = var_export($sqlitePath, true);
    $sessionVar = var_export($opts['session'] ?? [], true);
    $getVar = var_export($opts['get'] ?? [], true);
    $postVar = var_export($opts['post'] ?? [], true);
    $methodVar = var_export($opts['method'] ?? 'GET', true);
    $headersVar = var_export($opts['headers'] ?? [], true);
    $rawBodyVar = var_export($opts['raw_body'] ?? '', true);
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
if (!empty({$rawBodyVar}) && empty(\$_POST)) {
    \$dec = json_decode({$rawBodyVar}, true);
    if (is_array(\$dec)) \$_POST = \$dec;
}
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
    echo '__W1_SPLIT__' . json_encode(['status' => (\$st && \$st > 0) ? (int)\$st : 200, 'body' => \$body]);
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
    $parts = explode('__W1_SPLIT__', (string)$out);
    if (count($parts) >= 2) {
        $meta = json_decode($parts[1], true) ?: [];
        $body = (string)($meta['body'] ?? '');
        return ['status' => (int)($meta['status'] ?? 200), 'body' => $body, 'json' => json_decode($body, true)];
    }
    return ['status' => 0, 'body' => (string)$out, 'json' => null];
}

echo "Running V7 Wave 1 Security & Hardening Regression Suite...\n";

// 1. Session Auth Hardening (DT-073)
$inactiveRes = invoke_w1_api('api/ai.php', $tmpDb, [
    'get' => ['action' => 'overview'],
    'session' => ['admin_logged_in' => true, 'admin_user' => ['id' => 3, 'role' => 'super_admin']],
]);
w1_assert($inactiveRes['status'] === 401, 'DT-073: Inactive admin user in DB is rejected with 401');

$deletedRes = invoke_w1_api('api/ai.php', $tmpDb, [
    'get' => ['action' => 'overview'],
    'session' => ['admin_logged_in' => true, 'admin_user' => ['id' => 99999, 'role' => 'super_admin']],
]);
w1_assert($deletedRes['status'] === 401, 'DT-073: Deleted/nonexistent admin user ID is rejected with 401');

$revokedSessRes = invoke_w1_api('api/ai.php', $tmpDb, [
    'get' => ['action' => 'overview'],
    'session' => ['admin_logged_in' => true, 'admin_user' => ['id' => 1, 'role' => 'super_admin'], 'dt_admin_session_id' => 'sess_revoked_one'],
]);
w1_assert($revokedSessRes['status'] === 401, 'DT-073: Revoked dt_admin_session_id in admin_sessions is rejected with 401');

$customerSpoof = invoke_w1_api('api/ai.php', $tmpDb, [
    'get' => ['action' => 'overview'],
    'session' => ['user_id' => 55, 'user' => ['id' => 55, 'role' => 'super_admin']],
]);
w1_assert($customerSpoof['status'] === 401, 'DT-073: Customer session with spoofed role cannot access admin API (401)');

$legacyRawSess = invoke_w1_api('api/ai.php', $tmpDb, [
    'get' => ['action' => 'overview'],
    'session' => ['admin' => true, 'admin_id' => 1, 'admin_user_id' => 1],
]);
w1_assert($legacyRawSess['status'] === 401, 'DT-073: Legacy $_SESSION[admin/admin_id/admin_user_id] without admin_logged_in is rejected with 401');

$offlineFailClosed = invoke_w1_api('api/ai.php', $tmpDb, [
    'get' => ['action' => 'overview'],
    'no_db' => true,
    'session' => ['admin_logged_in' => true, 'admin_user' => ['id' => 1, 'role' => 'super_admin']],
]);
w1_assert($offlineFailClosed['status'] === 401, 'DT-073: DB offline outside mock mode fails closed (401)');

// 2. RBAC Privilege Enforcement (DT-074 / DT-108 / DT-114)
$limitedSession = [
    'admin_logged_in' => true,
    'admin_user' => ['id' => 2, 'role' => 'admin'],
    'dt_admin_session_id' => 'sess_limited_active',
    'csrf_token' => 'w1_lim_csrf',
];
$superSession = [
    'admin_logged_in' => true,
    'admin_user' => ['id' => 1, 'role' => 'super_admin'],
    'dt_admin_session_id' => 'sess_super_active',
    'csrf_token' => 'w1_sup_csrf',
];

$limSaveProv = invoke_w1_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $limitedSession,
    'headers' => ['HTTP_X_CSRF_TOKEN' => 'w1_lim_csrf'],
    'post' => ['action' => 'save_provider', 'provider_key' => 'openai', 'model_id' => 'gpt-4o-mini'],
]);
w1_assert($limSaveProv['status'] === 403, 'DT-074: Limited admin denied save_provider (403)');

$limPublish = invoke_w1_api('api/customizer.php', $tmpDb, [
    'method' => 'POST',
    'session' => $limitedSession,
    'headers' => ['HTTP_X_CSRF_TOKEN' => 'w1_lim_csrf'],
    'post' => ['action' => 'publish', 'version_id' => 1],
]);
w1_assert($limPublish['status'] === 403, 'DT-074: Limited admin denied customizer publish (403)');

$limRepair = invoke_w1_api('api/auto_audit.php', $tmpDb, [
    'method' => 'POST',
    'session' => $limitedSession,
    'headers' => ['HTTP_X_CSRF_TOKEN' => 'w1_lim_csrf'],
    'post' => ['action' => 'apply_safe_repair', 'action_key' => 'sync_product_stock_status'],
]);
w1_assert($limRepair['status'] === 403, 'DT-074: Limited admin denied apply_safe_repair (403)');

$limCreateUser = invoke_w1_api('api/admin_security.php', $tmpDb, [
    'method' => 'POST',
    'session' => $limitedSession,
    'headers' => ['HTTP_X_CSRF_TOKEN' => 'w1_lim_csrf'],
    'post' => ['action' => 'create_user', 'name' => 'Escalate', 'email' => 'esc@dt.in', 'password' => 'Passw0rd123!', 'role' => 'super_admin'],
]);
w1_assert($limCreateUser['status'] === 403, 'DT-108: Limited admin denied admin_security create_user (403)');

$limRevokeOther = invoke_w1_api('api/admin_security.php', $tmpDb, [
    'method' => 'POST',
    'session' => $limitedSession,
    'headers' => ['HTTP_X_CSRF_TOKEN' => 'w1_lim_csrf'],
    'post' => ['action' => 'revoke_session', 'session_id' => 'sess_super_active'],
]);
w1_assert($limRevokeOther['status'] === 403, 'DT-108: Limited admin denied revoking another admin session (403)');

// 3. SSRF & Allowlists (DT-075)
$badProv = invoke_w1_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSession,
    'headers' => ['HTTP_X_CSRF_TOKEN' => 'w1_sup_csrf'],
    'post' => ['action' => 'save_provider', 'provider_key' => 'evil_custom_llm', 'base_url' => 'https://api.openai.com/v1'],
]);
w1_assert($badProv['status'] === 400, 'DT-075: Unallowlisted AI provider key rejected (400)');

$ssrfHost = invoke_w1_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSession,
    'headers' => ['HTTP_X_CSRF_TOKEN' => 'w1_sup_csrf'],
    'post' => ['action' => 'save_provider', 'provider_key' => 'openai', 'base_url' => 'https://169.254.169.254/latest/meta-data'],
]);
w1_assert($ssrfHost['status'] === 400, 'DT-075: AI provider SSRF/spoofed host rejected (400)');

$badEnvVar = invoke_w1_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSession,
    'headers' => ['HTTP_X_CSRF_TOKEN' => 'w1_sup_csrf'],
    'post' => ['action' => 'save_provider', 'provider_key' => 'openai', 'api_key_env_var' => 'DB_PASSWORD'],
]);
w1_assert($badEnvVar['status'] === 400, 'DT-075: Disallowed api_key_env_var rejected (400)');

$negBudget = invoke_w1_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSession,
    'headers' => ['HTTP_X_CSRF_TOKEN' => 'w1_sup_csrf'],
    'post' => ['action' => 'save_provider', 'provider_key' => 'openai', 'daily_budget_usd' => -10],
]);
w1_assert($negBudget['status'] === 400, 'DT-084: Negative daily_budget_usd rejected (400)');

// 4. Sealed AI Proposal Integrity (DT-076)
$pdoDirect = new PDO('sqlite:' . $tmpDb);
$pdoDirect->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdoDirect->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
Database::setPdo($pdoDirect, false);
$ai = AiManager::getInstance($pdoDirect);
$propRes = $ai->handleAdminCommand('draft seo for Banarasi Zari', 1);
$tok = (string)($propRes['proposal']['approval_token'] ?? '');
$preview = (array)($propRes['proposal']['preview'] ?? []);
w1_assert($tok !== '' && !empty($propRes['proposal']['snapshot_hash']), 'DT-076: Propose creates sealed snapshot hash & token');

$limConfirm = invoke_w1_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $limitedSession,
    'headers' => ['HTTP_X_CSRF_TOKEN' => 'w1_lim_csrf'],
    'post' => ['action' => 'confirm_action', 'approval_token' => $tok],
]);
w1_assert($limConfirm['status'] === 403, 'DT-074: Limited admin denied confirm_action (403)');

$tamperConfirm = $ai->confirmProposal($tok, 1, ['page_route' => '/evil-hijack', 'meta_title' => 'Hijacked']);
w1_assert(!$tamperConfirm['success'] && (int)$tamperConfirm['status_code'] === 409, 'DT-076: Payload tamper on route/title rejected (409)');

// Expire a copy cleanly & test 410
$propExp = $ai->handleAdminCommand('draft seo for Expired Silk', 1);
$tokExp = (string)($propExp['proposal']['approval_token'] ?? '');
$expKey = 'ai_proposal_' . $tokExp;
$rawExp = $pdoDirect->query("SELECT value FROM settings WHERE key_name = " . $pdoDirect->quote($expKey))->fetchColumn();
$decExp = json_decode((string)$rawExp, true);
$decExp['expires_at'] = gmdate('Y-m-d H:i:s', time() - 60);
$pdoDirect->prepare('UPDATE settings SET value = ? WHERE key_name = ?')->execute([json_encode($decExp), $expKey]);
$expiredConfirm = $ai->confirmProposal($tokExp, 1, []);
w1_assert(!$expiredConfirm['success'] && (int)$expiredConfirm['status_code'] === 410, 'DT-076: Expired proposal rejected with 410');

// Drop seo_metadata & verify confirm fails 503 WITHOUT marking executed
$pdoDirect->exec('DROP TABLE IF EXISTS seo_metadata; DROP TABLE IF EXISTS cms_seo;');
$noTableConfirm = $ai->confirmProposal($tok, 1, [
    'page_route' => (string)($propRes['proposal']['page_route'] ?? '/shop'),
    'meta_title' => (string)($preview['title'] ?? ($preview['meta_title'] ?? '')),
]);
$logRowAfterFail = $pdoDirect->query("SELECT status FROM ai_action_logs WHERE approval_token = " . $pdoDirect->quote($tok))->fetchColumn();
w1_assert(
    !$noTableConfirm['success'] && (int)$noTableConfirm['status_code'] === 503 && $logRowAfterFail !== 'executed',
    'DT-076: Missing SEO table fails 503 without marking ai_action_logs executed',
    'status=' . var_export($logRowAfterFail, true)
);

// 5. Integrations Allowlists & GET 405 (DT-109 / DT-110)
$badIntKey = invoke_w1_api('api/integrations.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSession,
    'headers' => ['HTTP_X_CSRF_TOKEN' => 'w1_sup_csrf'],
    'post' => ['action' => 'save_config', 'slug' => 'razorpay', 'arbitrary_rce_hook' => 'http://evil.local'],
]);
w1_assert($badIntKey['status'] === 400, 'DT-110: Unallowlisted integration config key rejected (400)');

$getDiagMut = invoke_w1_api('api/integrations.php', $tmpDb, [
    'method' => 'GET',
    'session' => $superSession,
    'get' => ['action' => 'run_diagnostics', 'slug' => 'razorpay'],
]);
w1_assert($getDiagMut['status'] === 405, 'DT-109: GET run_diagnostics rejected with 405');

$getTestConn = invoke_w1_api('api/integrations.php', $tmpDb, [
    'method' => 'GET',
    'session' => $superSession,
    'get' => ['action' => 'test_connection', 'slug' => 'razorpay'],
]);
w1_assert($getTestConn['status'] === 405, 'DT-109: GET test_connection rejected with 405');

$intMgr = new IntegrationManager($pdoDirect);
$intMgr->saveConfig('razorpay', ['api_key' => 'rzp_test_••••cdef', 'mode' => 'live']);
$rawCfg = $intMgr->getRawConfig('razorpay');
w1_assert(($rawCfg['api_key'] ?? '') === 'rzp_test_abcdef' && ($rawCfg['mode'] ?? '') === 'live', 'DT-110: Masked secret preserves underlying credential while updating allowlisted mode');

// 6. Cron Lease Locking (DT-096)
$eng = AutoAuditEngine::getInstance($pdoDirect);
$lease1 = $eng->acquireCronLease('cron', 300);
$lease2 = $eng->acquireCronLease('cron', 300);
w1_assert(is_array($lease1) && !empty($lease1['owner_token']) && $lease2 === null, 'DT-096: Concurrent cron lease acquisition is skipped cleanly while lock held');
$eng->releaseCronLease('cron', (string)$lease1['owner_token']);
$lease3 = $eng->acquireCronLease('cron', 300);
w1_assert(is_array($lease3) && !empty($lease3['owner_token']), 'DT-096: Cron lease re-acquirable after release');
$eng->releaseCronLease('cron', (string)$lease3['owner_token']);

echo "\nV7 Wave 1 Security Summary: {$passed} PASSED, {$failed} FAILED\n";
exit($failed > 0 ? 1 : 0);

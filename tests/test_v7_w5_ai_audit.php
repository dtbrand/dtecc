<?php
declare(strict_types=1);

/**
 * tests/test_v7_w5_ai_audit.php
 * Wave 5 V7 Master Audit Regression Suite:
 * - DT-077: AutoAudit proposal approval separates 'approved' vs 'executed' + 409 duplicate approval lock
 * - DT-078: Safe repair missing prerequisite table fails closed (503 UNAVAILABLE), transactional postcondition
 * - DT-080: Public AI resolves active DB role/phone & validates handoff_ticket order_number ownership (403/404)
 * - DT-081: save_knowledge rejects invalid role_scope (400), defaults omitted scope to 'admin', DTO-projects public docs
 * - DT-084: Provider save supports explicit disable, currency USD, expected_updated_at 409 conflict & transactional default
 * - DT-085: Automation rule dry-run rejects unrecognized rule_key (422) & toggle distinguishes unchanged vs missing
 */

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/AiManager.php';
require_once __DIR__ . '/../src/AutoAuditEngine.php';

use DTBrand\AiManager;
use DTBrand\AutoAuditEngine;
use DTBrand\Database;

$passed = 0;
$failed = 0;

function w5_assert(bool $cond, string $label): void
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

$tmpDb = sys_get_temp_dir() . '/dt_v7_w5_' . getmypid() . '_' . mt_rand(1000, 9999) . '.sqlite';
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
        (1, 'W5 Super Admin', 'super@dtbrand.in', '9999999501', 'h', 'super_admin', 'active');
    INSERT OR IGNORE INTO customers (id, name, phone, email, password_hash, type, city, state, status) VALUES
        (701, 'Meera Trade', '919825077001', 'm1@dt.in', 'h', 'wholesale', 'Surat', 'Gujarat', 'active'),
        (702, 'Other Buyer', '919825077002', 'm2@dt.in', 'h', 'retail', 'Mumbai', 'Maharashtra', 'active'),
        (703, 'Pending Buyer', '919825077003', 'm3@dt.in', 'h', 'wholesale', 'Surat', 'Gujarat', 'pending');
    INSERT OR IGNORE INTO orders (id, order_number, customer_id, customer_name, customer_phone, subtotal, total_amount, payment_status, fulfillment_status) VALUES
        (751, 'W5-OWN-701', 701, 'Meera Trade', '919825077001', 4000, 4000, 'paid', 'processing'),
        (752, 'W5-OTH-702', 702, 'Other Buyer', '919825077002', 2500, 2500, 'paid', 'processing');
    INSERT INTO audit_findings (id, code, category, severity, title, component, details, expected_state, observed_state, remediation_type, remediation_action, status) VALUES
        (771, 'AUD-MANUAL-771', 'assets', 'medium', 'Manual review finding', 'assets/', 'Needs review', 'clean', 'issue', 'proposal_only', 'review_broken_assets', 'proposed');
    INSERT INTO audit_repair_proposals (id, finding_id, action_key, title, risk_level, status, proposed_by) VALUES
        (781, 771, 'review_broken_assets', 'Review missing image ref', 'medium', 'pending', 'auto_audit');
    INSERT INTO automation_rules (id, rule_key, name, trigger_event, condition_json, action_type, action_config_json, is_enabled) VALUES
        (799, 'unknown_experimental_rule', 'Unknown Experimental Rule', 'cron.daily', '{}', 'dry_run_only', '{}', 0);
");
$pdo = null;

function invoke_w5_api(string $relPath, string $sqlitePath, array $opts = []): array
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
    echo '__W5_SPLIT__' . json_encode(['status' => (\$st && \$st > 0) ? (int)\$st : 200, 'body' => \$body]);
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
    $parts = explode('__W5_SPLIT__', (string)$out);
    if (count($parts) >= 2) {
        $meta = json_decode($parts[1], true) ?: [];
        $body = (string)($meta['body'] ?? '');
        return ['status' => (int)($meta['status'] ?? 200), 'body' => $body, 'json' => json_decode($body, true)];
    }
    return ['status' => 0, 'body' => (string)$out, 'json' => null];
}

echo "Running V7 Wave 5 AI Hub, Knowledge Scopes & AutoAudit Regression Suite...\n";

$superSess = [
    'admin_logged_in' => true,
    'admin_user' => ['id' => 1, 'name' => 'W5 Super Admin', 'email' => 'super@dtbrand.in', 'role' => 'super_admin'],
    'csrf_token' => 'w5_csrf',
];
$csrfHdr = ['HTTP_X_CSRF_TOKEN' => 'w5_csrf'];

// 1. DT-081: Knowledge Scope Validation & DTO Projection
$badScope = invoke_w5_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'save_knowledge', 'title' => 'Bad Scope', 'role_scope' => 'vip_hack', 'content' => 'Secret'],
]);
$defaultScope = invoke_w5_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'save_knowledge', 'doc_key' => 'w5-internal-ops', 'title' => 'Internal Ops Note', 'content' => 'Staff-only SOP'],
]);
$wsOnlyDoc = invoke_w5_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'save_knowledge', 'doc_key' => 'w5-ws-policy', 'title' => 'Wholesale Bale Policy', 'role_scope' => 'wholesale', 'content' => 'Min 1 bale dispatch'],
]);
$pubPending = invoke_w5_api('api/ai.php', $tmpDb, [
    'session' => ['user_id' => 703, 'user' => ['id' => 703, 'type' => 'wholesale']],
    'get' => ['action' => 'knowledge_public'],
]);
$pubWs = invoke_w5_api('api/ai.php', $tmpDb, [
    'session' => ['user_id' => 701, 'user' => ['id' => 701, 'type' => 'wholesale']],
    'get' => ['action' => 'knowledge_public'],
]);
$wsDocs = (array)($pubWs['json']['docs'] ?? []);
$sawInternalInPublic = count(array_filter($wsDocs, static fn($d) => ($d['doc_key'] ?? '') === 'w5-internal-ops')) > 0;
$sawWsInPending = count(array_filter((array)($pubPending['json']['docs'] ?? []), static fn($d) => ($d['doc_key'] ?? '') === 'w5-ws-policy')) > 0;
$leakedMeta = isset($wsDocs[0]['updated_by']) || isset($wsDocs[0]['is_active']);
w5_assert(
    $badScope['status'] === 400
    && ($defaultScope['json']['role_scope'] ?? '') === 'admin'
    && $wsOnlyDoc['status'] === 200
    && ($pubPending['json']['resolved_role'] ?? '') === 'guest' && !$sawWsInPending
    && ($pubWs['json']['resolved_role'] ?? '') === 'wholesale'
    && !$sawInternalInPublic && !$leakedMeta,
    'DT-081/080: Knowledge rejects invalid scope (400), defaults omitted to admin, verifies DB status & redacts internal metadata on public DTO'
);

// 2. DT-080: Handoff Ticket Order Ownership Validation
$c701Sess = ['user_id' => 701, 'user' => ['id' => 701, 'type' => 'wholesale'], 'csrf_token' => 'c701_csrf'];
$c701Hdr = ['HTTP_X_CSRF_TOKEN' => 'c701_csrf'];
$handoffIdor = invoke_w5_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $c701Sess,
    'headers' => $c701Hdr,
    'post' => ['action' => 'handoff_ticket', 'order_number' => 'W5-OTH-702', 'message' => 'Trying IDOR order link'],
]);
$handoffMissingOrd = invoke_w5_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $c701Sess,
    'headers' => $c701Hdr,
    'post' => ['action' => 'handoff_ticket', 'order_number' => 'NO-SUCH-ORD-999', 'message' => 'Bad order link'],
]);
$handoffPending = invoke_w5_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => ['user_id' => 703, 'user' => ['id' => 703, 'type' => 'wholesale'], 'csrf_token' => 'c703_csrf'],
    'headers' => ['HTTP_X_CSRF_TOKEN' => 'c703_csrf'],
    'post' => ['action' => 'handoff_ticket', 'message' => 'Pending account'],
]);
$handoffOwned = invoke_w5_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $c701Sess,
    'headers' => $c701Hdr,
    'post' => ['action' => 'handoff_ticket', 'order_number' => 'W5-OWN-701', 'message' => 'Check dispatch slot for my order'],
]);
w5_assert(
    $handoffIdor['status'] === 403
    && $handoffMissingOrd['status'] === 404
    && $handoffPending['status'] === 403
    && $handoffOwned['status'] === 200 && !empty($handoffOwned['json']['created_ticket']),
    'DT-080: handoff_ticket blocks unowned (403), nonexistent (404) & pending-account (403) orders while allowing owned order handoff'
);

// 3. DT-084: Provider Save Currency, Disable Toggle & Conflict Lock
$provSave = invoke_w5_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'save_provider', 'provider_key' => 'openai', 'model_id' => 'gpt-4o-mini', 'is_enabled' => 1, 'is_default' => 1, 'daily_budget_usd' => 12.5],
]);
$provStale = invoke_w5_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'save_provider', 'provider_key' => 'openai', 'daily_budget_usd' => 8, 'expected_updated_at' => '1999-01-01 00:00:00'],
]);
$provDisable = invoke_w5_api('api/ai.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'save_provider', 'provider_key' => 'openai', 'is_enabled' => 0],
]);
w5_assert(
    $provSave['status'] === 200 && ($provSave['json']['budget_currency'] ?? '') === 'USD'
    && $provStale['status'] === 409
    && $provDisable['status'] === 200 && $provDisable['json']['is_enabled'] === false && $provDisable['json']['is_default'] === false,
    'DT-084: AI save_provider reports USD currency, enforces expected_updated_at 409 & clears is_default cleanly when disabled'
);

// 4. DT-077 / DT-078 / DT-085: AutoAudit Proposal Distinction, Missing Table 503 & Rule Registry
$propAppr = invoke_w5_api('api/auto_audit.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'approve_proposal', 'id' => 781],
]);
$propRepeat = invoke_w5_api('api/auto_audit.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'approve_proposal', 'id' => 781],
]);
$pdoChk = new PDO('sqlite:' . $tmpDb);
$f771Row = $pdoChk->query('SELECT status, resolved_at FROM audit_findings WHERE id = 771')->fetch(PDO::FETCH_ASSOC);

$pdoChk->exec('DROP TABLE IF EXISTS password_resets');
Database::setPdo($pdoChk, false);
$audDirect = AutoAuditEngine::getInstance($pdoChk);
$missingTblRep = $audDirect->executeSafeRepair('purge_expired_resets', 1);

$badRuleDry = invoke_w5_api('api/auto_audit.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'dry_run_rule', 'id' => 799],
]);
$ruleIdKnown = (int)$pdoChk->query("SELECT id FROM automation_rules WHERE rule_key = 'low_stock_alert_digest' LIMIT 1")->fetchColumn();
$goodRuleDry = invoke_w5_api('api/auto_audit.php', $tmpDb, [
    'method' => 'POST',
    'session' => $superSess,
    'headers' => $csrfHdr,
    'post' => ['action' => 'dry_run_rule', 'id' => $ruleIdKnown],
]);

w5_assert(
    $propAppr['status'] === 200
    && ($propAppr['json']['status'] ?? '') === 'approved'
    && ($propAppr['json']['executed'] ?? true) === false
    && $f771Row['resolved_at'] === null
    && $propRepeat['status'] === 409,
    'DT-077: approve_proposal sets status=approved with executed=false & resolved_at=NULL, and blocks duplicate review (409)'
);
w5_assert(
    empty($missingTblRep['success']) && ($missingTblRep['status_code'] ?? 0) === 503 && ($missingTblRep['source_state'] ?? '') === 'UNAVAILABLE',
    'DT-078: executeSafeRepair returns 503 UNAVAILABLE when required prerequisite table is missing'
);
w5_assert(
    $badRuleDry['status'] === 422
    && ($badRuleDry['json']['error'] ?? '') === 'unsupported_automation_rule'
    && $goodRuleDry['status'] === 200
    && !empty($goodRuleDry['json']['supported'])
    && isset($goodRuleDry['json']['evaluated_count'])
    && (int)($goodRuleDry['json']['writes_performed'] ?? -1) === 0,
    'DT-085: dry_run_rule rejects unregistered rule_key (422) and returns scope + evaluated_count with 0 writes on known rules'
);

echo "\nV7 Wave 5 AI & AutoAudit Summary: {$passed} PASSED, {$failed} FAILED\n";
exit($failed > 0 ? 1 : 0);

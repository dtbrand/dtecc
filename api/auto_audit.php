<?php
declare(strict_types=1);

/**
 * api/auto_audit.php — Continuous AI Health Audit, Controlled Safe Repair & Automation API
 * DT Brand's & Jai Hanuman Tex (U10 / AUD-AI-01..AUD-AI-02 & U11 / AUTO-01)
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/_guard.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/AutoAuditEngine.php';

use DTBrand\AutoAuditEngine;
use DTBrand\Database;

$adminActor = dt_api_require_admin('access AI Auto Audit & Repair Center', false);
$adminId = (int)$adminActor['id'];

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$raw = file_get_contents('php://input');
$jsonBody = json_decode((string)$raw, true);
$data = is_array($jsonBody) ? $jsonBody : (!empty($_POST) ? $_POST : $_GET);
$action = strtolower(trim((string)($data['action'] ?? ($_GET['action'] ?? 'overview'))));

$writeActions = ['run_audit', 'apply_safe_repair', 'approve_proposal', 'reject_proposal', 'toggle_rule', 'dry_run_rule'];
if (in_array($action, $writeActions, true)) {
    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'POST required for auto-audit mutations.']);
        exit;
    }
    dt_api_require_csrf(null, is_array($jsonBody) ? $jsonBody : null);
}

$applyRepairs = ($action === 'run_audit' && !empty($data['apply_safe_repairs']));
if ($action === 'apply_safe_repair' || $applyRepairs) {
    dt_api_require_permission('auto_audit', 'edit', 'apply safe automated repair', false);
} elseif (in_array($action, ['approve_proposal', 'reject_proposal'], true)) {
    dt_api_require_permission('auto_audit', 'approve', 'approve or reject audit proposal', false);
} elseif ($action === 'toggle_rule') {
    dt_api_require_permission('auto_audit', 'publish', 'toggle automation rules', false);
} elseif (in_array($action, ['overview', 'run_audit', 'dry_run_rule'], true)) {
    dt_api_require_permission('auto_audit', 'view', 'view or dry-run system audit', false);
}

$pdo = Database::getConnection();
if ($pdo === null || Database::isMockMode()) {
    http_response_code(503);
    echo json_encode(['success' => false, 'source_state' => 'UNAVAILABLE', 'message' => 'Database unavailable for Auto Audit.']);
    exit;
}

$engine = AutoAuditEngine::getInstance($pdo);

switch ($action) {
    case 'overview':
        echo json_encode($engine->getOverview());
        break;

    case 'run_audit':
        $res = $engine->runAudit('manual', !empty($data['apply_safe_repairs']), $adminId);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'apply_safe_repair':
        $res = $engine->executeSafeRepair((string)($data['action_key'] ?? ''), $adminId);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'approve_proposal':
    case 'reject_proposal':
        $decision = $action === 'approve_proposal' ? 'approved' : 'rejected';
        $execNow = $action === 'approve_proposal' && !empty($data['execute']);
        $res = $engine->reviewProposal((int)($data['id'] ?? 0), $decision, $adminId, $execNow);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'toggle_rule':
        $res = $engine->toggleAutomationRule((int)($data['id'] ?? 0), !empty($data['is_enabled']));
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'dry_run_rule':
        $res = $engine->dryRunAutomationRule((int)($data['id'] ?? 0));
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    default:
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Unknown auto_audit action.']);
}

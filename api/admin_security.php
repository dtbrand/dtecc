<?php
/**
 * api/admin_security.php — DT Brand's & Jai Hanuman Tex Admin Security & Roles REST API
 * Section 34: Admin Users / Roles / Permissions
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/_guard.php';
require_once __DIR__ . '/../src/AdminSecurityManager.php';

use DTBrand\AdminSecurityManager;

// Enforce active admin authentication BEFORE any CSV export or security API query
$adminActor = dt_api_require_admin('access security intelligence', false);

$manager = AdminSecurityManager::getInstance();
$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$rawInput = file_get_contents('php://input');
$jsonInput = is_string($rawInput) ? json_decode($rawInput, true) : null;
$postData = is_array($jsonInput) ? $jsonInput : $_POST;
$action = isset($_GET['action']) ? strtolower(trim((string)$_GET['action'])) : (isset($postData['action']) ? strtolower(trim((string)$postData['action'])) : 'overview');

$sessionRole = strtolower(trim((string)$adminActor['role']));
$adminName = trim((string)($adminActor['name'] ?: $adminActor['email']));
$currentAdminId = (int)$adminActor['id'];

// For CSV log export action (requires system:view_logs permission)
if ($action === 'export_logs') {
    dt_api_require_permission('system', 'view_logs', 'export security audit logs', false);
    $type = isset($_GET['type']) ? strtolower(trim($_GET['type'])) : 'login';
    $csv = $manager->exportAuditCsv($type);
    $filename = "security_{$type}_audit_" . date('Ymd_His') . ".csv";

    if (!headers_sent()) {
        header('Content-Type: text/csv; charset=utf-8');
        header("Content-Disposition: attachment; filename=\"{$filename}\"");
        header('Cache-Control: max-age=0, no-cache, must-revalidate, proxy-revalidate');
    }
    echo $csv;
    exit;
}

if (!headers_sent()) {
    header('Content-Type: application/json; charset=utf-8');
}

$mutatingSecurityActions = ['create_user', 'update_user', 'toggle_user_status', 'reset_password', 'delete_user', 'save_permissions', 'revoke_session', 'revoke_all_other_sessions'];
if (in_array($action, $mutatingSecurityActions, true)) {
    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'POST required.']);
        exit;
    }
    dt_api_require_csrf(null, $postData);
}

$superAdminOnlyActions = ['create_user', 'update_user', 'toggle_user_status', 'reset_password', 'delete_user', 'save_permissions'];
if (in_array($action, $superAdminOnlyActions, true)) {
    dt_api_require_permission('users', 'manage_users', 'manage administrative staff accounts', false);
} elseif (in_array($action, ['sessions', 'login_audit', 'security_events'], true)) {
    dt_api_require_permission('system', 'view_logs', 'inspect security logs and sessions', false);
} elseif (in_array($action, ['overview', 'stats', 'users', 'roles', 'role_permissions', 'permissions', 'revoke_session', 'revoke_all_other_sessions'], true)) {
    dt_api_require_permission('users', 'view', 'view administrative security settings', false);
}

try {
    switch ($action) {
        case 'overview':
        case 'stats':
            $overview = $manager->getSecurityOverview();
            echo json_encode(['success' => true, 'action' => $action, 'data' => $overview]);
            break;

        case 'users':
            $users = $manager->getAdminUsers();
            echo json_encode(['success' => true, 'action' => $action, 'count' => count($users), 'data' => $users]);
            break;

        case 'create_user':
            $res = $manager->createAdminUser($postData, $adminName);
            echo json_encode($res);
            break;

        case 'update_user':
            $id = (int)($postData['id'] ?? ($postData['user_id'] ?? 0));
            $res = $manager->updateAdminUser($id, $postData, $adminName);
            echo json_encode($res);
            break;

        case 'toggle_user_status':
            $id = (int)($postData['id'] ?? ($postData['user_id'] ?? 0));
            $res = $manager->toggleUserStatus($id, $adminName);
            echo json_encode($res);
            break;

        case 'reset_password':
            $id = (int)($postData['id'] ?? ($postData['user_id'] ?? 0));
            $newPass = (string)($postData['password'] ?? ($postData['new_password'] ?? ''));
            $res = $manager->resetUserPassword($id, $newPass, $adminName);
            echo json_encode($res);
            break;

        case 'delete_user':
            $id = (int)($postData['id'] ?? ($postData['user_id'] ?? 0));
            if ($id === $currentAdminId) {
                echo json_encode(['success' => false, 'message' => 'You cannot delete your own active administrator account.']);
                break;
            }
            $res = $manager->deleteAdminUser($id, $adminName);
            echo json_encode($res);
            break;

        case 'roles':
            $roles = $manager->getRoles();
            echo json_encode(['success' => true, 'action' => $action, 'data' => $roles]);
            break;

        case 'role_permissions':
            $roleSlug = strtolower(trim((string)($_GET['role'] ?? $postData['role'] ?? 'admin')));
            $perms = $manager->getRolePermissions($roleSlug);
            echo json_encode(['success' => true, 'action' => $action, 'role' => $roleSlug, 'data' => $perms]);
            break;

        case 'save_permissions':
            $roleSlug = strtolower(trim((string)($postData['role'] ?? '')));
            $rawMatrix = $postData['permissions'] ?? [];
            if (is_string($rawMatrix)) {
                $rawMatrix = json_decode($rawMatrix, true) ?: [];
            }
            $res = $manager->saveRolePermissions($roleSlug, (array)$rawMatrix, $adminName);
            echo json_encode($res);
            break;

        case 'permissions':
            $all = $manager->getAllPermissions();
            echo json_encode(['success' => true, 'action' => $action, 'data' => $all]);
            break;

        case 'sessions':
            $targetUserId = $manager->hasPermission($sessionRole, 'users', 'manage_users') ? null : $currentAdminId;
            $sessions = $manager->getActiveSessions($targetUserId);
            echo json_encode(['success' => true, 'action' => $action, 'count' => count($sessions), 'data' => $sessions]);
            break;

        case 'revoke_session':
            $sessionId = trim((string)($postData['session_id'] ?? ''));
            if ($sessionId === '') {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Session identifier required.']);
                break;
            }
            $ownerId = $manager->getSessionOwnerId($sessionId);
            if ($ownerId === null || $ownerId !== $currentAdminId) {
                dt_api_require_permission('users', 'manage_users', 'revoke another administrator session', false);
            }
            $ok = $manager->revokeSession($sessionId, $adminName);
            if (!$ok) {
                http_response_code(404);
            }
            echo json_encode(['success' => $ok, 'message' => $ok ? 'Session successfully terminated.' : 'Active session not found or already revoked.']);
            break;

        case 'revoke_all_other_sessions':
            $currentSessId = (string)($_SESSION['dt_admin_session_id'] ?? session_id());
            $count = $manager->revokeAllOtherSessions($currentAdminId, $currentSessId, $adminName);
            echo json_encode(['success' => true, 'revoked_count' => $count, 'message' => "Successfully terminated {$count} other active session(s)."]);
            break;

        case 'login_audit':
            $logins = $manager->getLoginAudit($_GET);
            $loginStats = $manager->getLoginStats();
            echo json_encode(['success' => true, 'action' => $action, 'stats' => $loginStats, 'data' => $logins]);
            break;

        case 'security_events':
            $events = $manager->getSecurityEvents($_GET);
            echo json_encode(['success' => true, 'action' => $action, 'count' => count($events), 'data' => $events]);
            break;

        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'invalid_action', 'message' => "Unsupported action '{$action}'."]);
            break;
    }
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/admin_security.php');
}

<?php
declare(strict_types=1);

/**
 * api/ai.php — Multi-Provider AI Command Center, Storefront Help & Copy API
 * DT Brand's & Jai Hanuman Tex (U9 / AI-01..AI-12 & DT-051)
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/_guard.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/AiManager.php';

use DTBrand\AiManager;
use DTBrand\Auth;
use DTBrand\Database;

Auth::initSession();

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$raw = file_get_contents('php://input');
$jsonBody = json_decode((string)$raw, true);
$data = is_array($jsonBody) ? $jsonBody : (!empty($_POST) ? $_POST : $_GET);
$action = strtolower(trim((string)($data['action'] ?? ($_GET['action'] ?? 'help_chat'))));

$ai = AiManager::getInstance();

/**
 * Resolve verified active customer role & phone from DB (never trust stale session roles).
 *
 * @return array{role: string, customer_id: int, phone: string}
 */
function dt_ai_resolve_public_actor(bool $isAdmin, ?array $user, ?\PDO $pdo): array
{
    if ($isAdmin) {
        return ['role' => 'admin', 'customer_id' => 0, 'phone' => ''];
    }
    $customerId = !empty($user['id']) ? (int)$user['id'] : 0;
    if ($customerId <= 0) {
        return ['role' => 'guest', 'customer_id' => 0, 'phone' => ''];
    }
    if ($pdo === null || Database::isMockMode()) {
        return ['role' => 'guest', 'customer_id' => $customerId, 'phone' => ''];
    }
    try {
        $st = $pdo->prepare('SELECT id, type, phone, status FROM customers WHERE id = ? LIMIT 1');
        $st->execute([$customerId]);
        $crow = $st->fetch(\PDO::FETCH_ASSOC);
        if (is_array($crow) && strtolower(trim((string)($crow['status'] ?? ''))) === 'active') {
            $t = strtolower(trim((string)($crow['type'] ?? 'retail')));
            $resolvedRole = in_array($t, ['wholesale', 'reseller', 'retailer'], true) ? $t : 'retail';
            return [
                'role' => $resolvedRole,
                'customer_id' => (int)$crow['id'],
                'phone' => (string)($crow['phone'] ?? ''),
            ];
        }
    } catch (\Throwable $e) {
        error_log('dt_ai_resolve_public_actor DB check failed: ' . $e->getMessage());
    }
    return ['role' => 'guest', 'customer_id' => $customerId, 'phone' => ''];
}

// 1. Public Storefront / Role-Scoped Read & Help Endpoints
if (in_array($action, ['knowledge_public', 'help_chat', 'handoff_ticket', 'chat_history', 'clear_chat'], true)) {
    $isAdmin = dt_api_is_admin();
    $user = Auth::getCurrentUser();
    $pdoPublic = Database::getConnection();
    $actor = dt_ai_resolve_public_actor($isAdmin, $user, $pdoPublic);
    $role = $actor['role'];
    $customerId = $actor['customer_id'];
    $sessionKey = $isAdmin
        ? ('adm_' . (int)($_SESSION['admin_user']['id'] ?? 0))
        : ($customerId > 0 ? ('cust_' . $customerId) : ('sess_' . substr(hash('sha256', (string)session_id()), 0, 24)));

    if ($action === 'chat_history') {
        $hist = $ai->getChatHistory($sessionKey, 60);
        echo json_encode($hist + ['resolved_role' => $role], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    if ($action === 'knowledge_public') {
        if ($pdoPublic === null || Database::isMockMode() || !$ai->hasKnowledgeStorage()) {
            http_response_code(503);
            echo json_encode([
                'success' => false,
                'source_state' => 'UNAVAILABLE',
                'message' => 'Knowledge base storage unavailable.',
            ]);
            exit;
        }
        $docs = $ai->getKnowledgeDocs($role);
        echo json_encode([
            'success' => true,
            'source_state' => count($docs) > 0 ? 'REAL_DATA' : 'EMPTY',
            'resolved_role' => $role,
            'kill_switch' => $ai->isKillSwitchActive(),
            'docs' => $docs,
        ]);
        exit;
    }

    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'POST required for AI assistant actions.']);
        exit;
    }
    dt_api_require_csrf(null, is_array($jsonBody) ? $jsonBody : null);

    if ($action === 'clear_chat') {
        $clr = $ai->clearChatHistory($sessionKey);
        echo json_encode($clr, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    if ($action === 'help_chat') {
        $res = $ai->handleStorefrontHelp((string)($data['message'] ?? ''), [
            'role' => $role,
            'customer_id' => $customerId,
            'session_key' => $sessionKey,
            'attachment_name' => trim((string)($data['attachment_name'] ?? '')),
            'attachment_type' => trim((string)($data['attachment_type'] ?? '')),
            'language' => trim((string)($data['language'] ?? '')),
            'channel' => trim((string)($data['channel'] ?? 'storefront')) ?: 'storefront',
        ]);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    if ($action === 'handoff_ticket') {
        $msg = trim((string)($data['message'] ?? ''));
        if ($msg === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Please enter support details before creating a ticket.']);
            exit;
        }
        $pdo = $pdoPublic;
        if (!$isAdmin && $customerId <= 0) {
            echo json_encode([
                'success' => true,
                'created_ticket' => false,
                'wa_url' => 'https://api.whatsapp.com/send?phone=917046363528&text=' . rawurlencode("Namaste DT Brands Support: {$msg}"),
                'message' => 'Please continue via our official WhatsApp concierge or sign in at /account.php to save a tracked support ticket.',
            ]);
            exit;
        }
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'source_state' => 'UNAVAILABLE', 'message' => 'Support database is unavailable.']);
            exit;
        }
        if (!$isAdmin && $role === 'guest') {
            http_response_code(403);
            echo json_encode(['success' => false, 'error' => 'account_not_active', 'message' => 'Active account verification required before creating a tracked support ticket.']);
            exit;
        }
        $orderNo = trim((string)($data['order_number'] ?? ''));
        if ($orderNo !== '' && strcasecmp($orderNo, 'General') !== 0 && !$isAdmin) {
            $ost = $pdo->prepare('SELECT id, customer_id, customer_phone FROM orders WHERE order_number = ? LIMIT 1');
            $ost->execute([$orderNo]);
            $orow = $ost->fetch(\PDO::FETCH_ASSOC);
            if (!$orow) {
                http_response_code(404);
                echo json_encode(['success' => false, 'error' => 'order_not_found', 'message' => 'Referenced order number was not found.']);
                exit;
            }
            $ordCust = (int)($orow['customer_id'] ?? 0);
            $ordDigits = preg_replace('/\D+/', '', (string)($orow['customer_phone'] ?? ''));
            $actDigits = preg_replace('/\D+/', '', $actor['phone']);
            $ordLast10 = strlen((string)$ordDigits) > 10 ? substr((string)$ordDigits, -10) : (string)$ordDigits;
            $actLast10 = strlen((string)$actDigits) > 10 ? substr((string)$actDigits, -10) : (string)$actDigits;
            $phoneOwned = ($ordLast10 !== '' && $actLast10 !== '' && hash_equals($ordLast10, $actLast10));
            if ($ordCust !== $customerId && !$phoneOwned) {
                http_response_code(403);
                echo json_encode(['success' => false, 'error' => 'forbidden_order_reference', 'message' => 'You cannot link another customer order to this support ticket.']);
                exit;
            }
        }
        $code = 'TKT-' . strtoupper(bin2hex(random_bytes(4)));
        $st = $pdo->prepare("INSERT INTO support_tickets (ticket_code, customer_id, channel, order_number, category, message, status) VALUES (?, ?, ?, ?, ?, ?, 'In Progress')");
        $st->execute([$code, $customerId, $role, $orderNo, 'AI Concierge Handoff', $msg]);
        $newTid = (int)$pdo->lastInsertId();
        try {
            $pdo->prepare('INSERT INTO support_messages (ticket_id, sender_role, sender_id, sender_name, message, is_internal, delivery_status) VALUES (?, ?, ?, ?, ?, 0, ?)')
                ->execute([$newTid, 'customer', $customerId, 'Customer #' . $customerId, $msg, 'received']);
        } catch (\Throwable $e) {
            // Optional table on legacy fixture
        }
        echo json_encode([
            'success' => true,
            'created_ticket' => true,
            'db_id' => $newTid,
            'ticket_code' => $code,
            'wa_url' => 'https://api.whatsapp.com/send?phone=917046363528&text=' . rawurlencode("Ticket {$code}: {$msg}"),
            'message' => "Support ticket {$code} logged for team follow-up.",
        ]);
        exit;
    }
}

// 2. All Other AI Endpoints Require Active Admin Session, Granular Permission & CSRF on Writes
$adminActor = dt_api_require_admin('access AI Command Center', false);
$adminId = (int)$adminActor['id'];

$writeActions = ['save_provider', 'test_provider', 'toggle_kill_switch', 'save_knowledge', 'delete_knowledge', 'admin_chat', 'confirm_action', 'generate_copy'];
if (in_array($action, $writeActions, true)) {
    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'POST required for this AI operation.']);
        exit;
    }
    dt_api_require_csrf(null, is_array($jsonBody) ? $jsonBody : null);
}

$permMap = [
    'overview'           => ['ai', 'view'],
    'providers'          => ['ai', 'view'],
    'knowledge_list'     => ['ai', 'view'],
    'logs'               => ['ai', 'view'],
    'admin_chat'         => ['ai', 'create'],
    'generate_copy'      => ['ai', 'create'],
    'save_knowledge'     => ['ai', 'edit'],
    'delete_knowledge'   => ['ai', 'delete'],
    'confirm_action'     => ['ai', 'approve'],
    'save_provider'      => ['ai', 'manage_integrations'],
    'test_provider'      => ['ai', 'manage_integrations'],
    'toggle_kill_switch' => ['ai', 'manage_integrations'],
];
if (isset($permMap[$action])) {
    dt_api_require_permission($permMap[$action][0], $permMap[$action][1], 'perform AI action: ' . $action, false);
}

switch ($action) {
    case 'overview':
    case 'providers':
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'source_state' => 'UNAVAILABLE', 'message' => 'Database unavailable.']);
            exit;
        }
        echo json_encode([
            'success' => true,
            'source_state' => 'REAL_DATA',
            'kill_switch' => $ai->isKillSwitchActive(),
            'providers' => $ai->getProviders(false),
            'knowledge_docs' => $ai->getKnowledgeDocs('admin'),
            'logs' => $ai->getRecentLogs(30),
        ]);
        break;

    case 'save_provider':
        $res = $ai->saveProvider($data, $adminId);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'test_provider':
        $res = $ai->testProvider((string)($data['provider_key'] ?? ''));
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'toggle_kill_switch':
        $res = $ai->setKillSwitch(!empty($data['active']), $adminId);
        echo json_encode($res);
        break;

    case 'knowledge_list':
        if (!$ai->hasKnowledgeStorage()) {
            http_response_code(503);
            echo json_encode(['success' => false, 'source_state' => 'UNAVAILABLE', 'message' => 'Knowledge docs storage unavailable.']);
            exit;
        }
        $docs = $ai->getKnowledgeDocs('admin');
        echo json_encode(['success' => true, 'source_state' => count($docs) > 0 ? 'REAL_DATA' : 'EMPTY', 'docs' => $docs]);
        break;

    case 'save_knowledge':
        $res = $ai->saveKnowledgeDoc($data, $adminId);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'delete_knowledge':
        $res = $ai->deleteKnowledgeDoc((int)($data['id'] ?? 0));
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'admin_chat':
        $res = $ai->handleAdminCommand((string)($data['prompt'] ?? ($data['message'] ?? '')), $adminId);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        break;

    case 'confirm_action':
        $res = $ai->confirmProposal((string)($data['approval_token'] ?? ''), $adminId, $data);
        if (!empty($res['status_code'])) {
            http_response_code((int)$res['status_code']);
        }
        echo json_encode($res);
        break;

    case 'generate_copy':
        $res = $ai->generateCopy(
            (string)($data['kind'] ?? 'seo'),
            (string)($data['name'] ?? ''),
            (string)($data['slug'] ?? ''),
            is_array($data['extra'] ?? null) ? $data['extra'] : []
        );
        echo json_encode($res, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        break;

    case 'logs':
        echo json_encode(['success' => true, 'logs' => $ai->getRecentLogs((int)($_GET['limit'] ?? 50))]);
        break;

    default:
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Unknown AI action.']);
}

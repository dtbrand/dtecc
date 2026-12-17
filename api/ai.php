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

// 1. Public Storefront / Role-Scoped Read & Help Endpoints
if (in_array($action, ['knowledge_public', 'help_chat', 'handoff_ticket'], true)) {
    if ($action === 'knowledge_public') {
        $isAdmin = dt_api_is_admin();
        $user = Auth::getCurrentUser();
        $role = $isAdmin ? 'admin' : strtolower(trim((string)($user['type'] ?? 'guest')));
        if ($role === 'customer') {
            $role = 'retail';
        }
        echo json_encode([
            'success' => true,
            'kill_switch' => $ai->isKillSwitchActive(),
            'docs' => $ai->getKnowledgeDocs($role),
        ]);
        exit;
    }

    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'POST required for AI assistant actions.']);
        exit;
    }
    dt_api_require_csrf(null, is_array($jsonBody) ? $jsonBody : null);

    $isAdmin = dt_api_is_admin();
    $user = Auth::getCurrentUser();
    $customerId = !empty($user['id']) ? (int)$user['id'] : 0;
    $role = $isAdmin ? 'admin' : 'guest';
    if (!$isAdmin && $customerId > 0) {
        $pdo = Database::getConnection();
        $role = 'retail';
        if ($pdo !== null && !Database::isMockMode()) {
            $st = $pdo->prepare('SELECT type, status FROM customers WHERE id = ? LIMIT 1');
            $st->execute([$customerId]);
            $crow = $st->fetch(\PDO::FETCH_ASSOC);
            if ($crow && strtolower((string)($crow['status'] ?? '')) === 'active') {
                $t = strtolower(trim((string)($crow['type'] ?? 'retail')));
                $role = in_array($t, ['wholesale', 'reseller', 'retailer'], true) ? $t : 'retail';
            }
        }
    }

    if ($action === 'help_chat') {
        $res = $ai->handleStorefrontHelp((string)($data['message'] ?? ''), [
            'role' => $role,
            'customer_id' => $customerId,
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
        $pdo = Database::getConnection();
        if ($customerId <= 0) {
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
            echo json_encode(['success' => false, 'message' => 'Support database is unavailable.']);
            exit;
        }
        $orderNumber = trim((string)($data['order_number'] ?? ''));
        if ($orderNumber !== '') {
            $order = $pdo->prepare('SELECT 1 FROM orders WHERE order_number = ? AND customer_id = ? LIMIT 1');
            $order->execute([$orderNumber, $customerId]);
            if (!$order->fetchColumn()) {
                http_response_code(404);
                echo json_encode(['success' => false, 'message' => 'Accessible order not found.']);
                exit;
            }
        }
        $code = 'TKT-' . strtoupper(bin2hex(random_bytes(4)));
        $st = $pdo->prepare('INSERT INTO support_tickets (ticket_code, customer_id, channel, order_number, category, message, status) VALUES (?, ?, ?, ?, ?, ?, ?)');
        $st->execute([$code, $customerId, $role, $orderNumber, 'AI Concierge Handoff', $msg, 'Open']);
        echo json_encode([
            'success' => true,
            'created_ticket' => true,
            'ticket_code' => $code,
            'wa_url' => 'https://api.whatsapp.com/send?phone=917046363528&text=' . rawurlencode("Ticket {$code}: {$msg}"),
            'message' => "Support ticket {$code} logged for team follow-up.",
        ]);
        exit;
    }
}

// 2. All Other AI Endpoints Require Admin Session + CSRF on Writes
dt_api_require_admin('access AI Command Center', false);
$adminId = (int)\DTBrand\AdminIdentity::current()['id'];

$writeActions = ['save_provider', 'test_provider', 'toggle_kill_switch', 'save_knowledge', 'delete_knowledge', 'admin_chat', 'confirm_action', 'generate_copy'];
dt_api_require_permission('system', 'manage_settings');
if (in_array($action, $writeActions, true)) {
    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'POST required for this AI operation.']);
        exit;
    }
    dt_api_require_csrf(null, is_array($jsonBody) ? $jsonBody : null);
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
        echo json_encode(['success' => true, 'docs' => $ai->getKnowledgeDocs('admin')]);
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

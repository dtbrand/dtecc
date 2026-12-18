<?php
declare(strict_types=1);

/**
 * api/support.php — Admin Customer Support Tickets API
 * DT Brand's & Jai Hanuman Tex (ENT-07 / Customer CRM & AI Handoff Support Desk)
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/_guard.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';
require_once __DIR__ . '/../src/AuditManager.php';
require_once __DIR__ . '/_b2b_helpers.php';

use DTBrand\AuditManager;
use DTBrand\Auth;
use DTBrand\Database;

Auth::initSession();
$adminActor = dt_api_require_admin('manage customer support tickets', false);

$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$raw = file_get_contents('php://input');
$jsonBody = json_decode((string)$raw, true);
$data = is_array($jsonBody) ? $jsonBody : (!empty($_POST) ? $_POST : $_GET);
$action = strtolower(trim((string)($data['action'] ?? ($_GET['action'] ?? 'list'))));

$writeActions = ['reply', 'update_status', 'delete', 'archive', 'restore', 'create'];
if (in_array($action, $writeActions, true)) {
    if ($method !== 'POST') {
        http_response_code(405);
        echo json_encode(['success' => false, 'message' => 'POST required for support ticket mutations.']);
        exit;
    }
    dt_api_require_csrf(null, is_array($jsonBody) ? $jsonBody : null);
}

$supportPerms = [
    'list'          => ['support', 'view'],
    'detail'        => ['support', 'view'],
    'thread'        => ['support', 'view'],
    'create'        => ['support', 'create'],
    'reply'         => ['support', 'edit'],
    'update_status' => ['support', 'edit'],
    'archive'       => ['support', 'edit'],
    'restore'       => ['support', 'edit'],
    'delete'        => ['support', 'delete'],
];
if (isset($supportPerms[$action])) {
    dt_api_require_permission($supportPerms[$action][0], $supportPerms[$action][1], 'support ticket action: ' . $action, false);
}

$pdo = Database::getConnection();
if ($pdo === null || Database::isMockMode()) {
    http_response_code(503);
    echo json_encode([
        'success' => false,
        'source_state' => 'UNAVAILABLE',
        'message' => 'Support ticket database is unavailable.',
    ]);
    exit;
}

dt_b2b_ensure_extra_tables($pdo);
$adminId = (int)$adminActor['id'];
$adminName = trim((string)($adminActor['name'] ?? ($adminActor['email'] ?? 'Support Admin'))) ?: 'Support Admin';
$allowedStatuses = ['In Progress', 'Awaiting Customer', 'Resolved', 'Closed'];
$allowedTransitions = [
    'In Progress'       => ['In Progress', 'Awaiting Customer', 'Resolved', 'Closed'],
    'Awaiting Customer' => ['In Progress', 'Awaiting Customer', 'Resolved', 'Closed'],
    'Resolved'          => ['In Progress', 'Resolved', 'Closed'],
    'Closed'            => ['In Progress', 'Closed'],
];

$supportCols = [];
try {
    $drv = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
    $cRows = $drv === 'sqlite'
        ? $pdo->query('PRAGMA table_info("support_tickets")')->fetchAll(\PDO::FETCH_ASSOC)
        : $pdo->query('SHOW COLUMNS FROM `support_tickets`')->fetchAll(\PDO::FETCH_ASSOC);
    foreach ($cRows ?: [] as $cr) {
        $supportCols[strtolower((string)($cr['name'] ?? ($cr['Field'] ?? '')))] = true;
    }
} catch (\Throwable $e) {
    $supportCols = [];
}
$hasDeletedCol = isset($supportCols['deleted_at']);
$hasArchivedCol = isset($supportCols['is_archived']);
$hasVersionCol = isset($supportCols['version']);
$hasAssignedCol = isset($supportCols['assigned_admin_id']);
$hasMsgTable = false;
try {
    $drv = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
    if ($drv === 'sqlite') {
        $hasMsgTable = (int)$pdo->query("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='support_messages'")->fetchColumn() > 0;
    } else {
        $hasMsgTable = (int)$pdo->query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'support_messages'")->fetchColumn() > 0;
    }
} catch (\Throwable $e) {
    $hasMsgTable = false;
}

$activeWhere = [];
if ($hasDeletedCol) {
    $activeWhere[] = 't.deleted_at IS NULL';
}
$includeArchived = !empty($_GET['include_archived']) || !empty($data['include_archived']);
if ($hasArchivedCol && !$includeArchived) {
    $activeWhere[] = 'COALESCE(t.is_archived, 0) = 0';
}
$activeWhereSql = !empty($activeWhere) ? ('WHERE ' . implode(' AND ', $activeWhere)) : '';

switch ($action) {
    case 'list':
        $filterStatus = trim((string)($_GET['status'] ?? ($data['status'] ?? 'all')));
        $filterChannel = strtolower(trim((string)($_GET['channel'] ?? ($data['channel'] ?? 'all'))));
        $searchQ = strtolower(trim((string)($_GET['q'] ?? ($data['q'] ?? ''))));

        try {
            $selExtra = ($hasVersionCol ? ', COALESCE(t.version, 1) AS version' : ', 1 AS version')
                . ($hasAssignedCol ? ', t.assigned_admin_id' : ', NULL AS assigned_admin_id')
                . ($hasArchivedCol ? ', COALESCE(t.is_archived, 0) AS is_archived' : ', 0 AS is_archived');
            $stmt = $pdo->query("
                SELECT t.id, t.ticket_code, t.customer_id, t.channel, t.order_number,
                       t.category, t.message, t.status, t.admin_reply{$selExtra}, t.created_at, t.updated_at,
                       COALESCE(c.name, 'Storefront Buyer') AS customer_name,
                       COALESCE(c.phone, '') AS customer_phone,
                       COALESCE(c.email, '') AS customer_email,
                       COALESCE(c.type, t.channel) AS customer_type
                FROM support_tickets t
                LEFT JOIN customers c ON c.id = t.customer_id
                {$activeWhereSql}
                ORDER BY t.id DESC
                LIMIT 250
            ");
            $allRows = $stmt ? ($stmt->fetchAll(\PDO::FETCH_ASSOC) ?: []) : [];
        } catch (\Throwable $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'source_state' => 'UNAVAILABLE', 'message' => 'Could not load support tickets.']);
            exit;
        }

        $totalCount = count($allRows);
        $openCount = 0;
        $resolvedCount = 0;
        $aiHandoffCount = 0;
        $filtered = [];

        foreach ($allRows as $row) {
            $stLower = strtolower(trim((string)($row['status'] ?? 'In Progress')));
            $chLower = strtolower(trim((string)($row['channel'] ?? 'wholesale')));
            $catLower = strtolower(trim((string)($row['category'] ?? '')));
            if ($stLower === 'resolved' || $stLower === 'closed') {
                $resolvedCount++;
            } else {
                $openCount++;
            }
            if ($chLower === 'storefront' || strpos($catLower, 'ai') !== false || strpos($catLower, 'handoff') !== false) {
                $aiHandoffCount++;
            }

            if ($filterStatus !== '' && strtolower($filterStatus) !== 'all' && $stLower !== strtolower($filterStatus)) {
                continue;
            }
            if ($filterChannel !== '' && $filterChannel !== 'all' && $chLower !== $filterChannel) {
                continue;
            }
            if ($searchQ !== '') {
                $hay = strtolower(implode(' ', [
                    (string)($row['ticket_code'] ?? ''),
                    (string)($row['order_number'] ?? ''),
                    (string)($row['category'] ?? ''),
                    (string)($row['message'] ?? ''),
                    (string)($row['admin_reply'] ?? ''),
                    (string)($row['customer_name'] ?? ''),
                    (string)($row['customer_phone'] ?? ''),
                    (string)($row['customer_email'] ?? ''),
                ]));
                if (strpos($hay, $searchQ) === false) {
                    continue;
                }
            }

            $row['id'] = (int)$row['id'];
            $row['customer_id'] = (int)$row['customer_id'];
            $row['version'] = (int)($row['version'] ?? 1);
            $filtered[] = $row;
        }

        echo json_encode([
            'success' => true,
            'source_state' => $totalCount === 0 ? 'EMPTY' : 'REAL_DATA',
            'tickets' => $filtered,
            'kpis' => [
                'total' => $totalCount,
                'open_count' => $openCount,
                'resolved_count' => $resolvedCount,
                'ai_handoff_count' => $aiHandoffCount,
            ],
        ]);
        break;

    case 'detail':
    case 'thread':
        $tid = (int)($_GET['id'] ?? ($data['id'] ?? ($data['ticket_id'] ?? 0)));
        if ($tid <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid ticket id is required.']);
            exit;
        }
        $notDel = $hasDeletedCol ? ' AND t.deleted_at IS NULL' : '';
        $st = $pdo->prepare("
            SELECT t.*, COALESCE(c.name, 'Storefront Buyer') AS customer_name, COALESCE(c.phone, '') AS customer_phone
            FROM support_tickets t
            LEFT JOIN customers c ON c.id = t.customer_id
            WHERE t.id = ?{$notDel} LIMIT 1
        ");
        $st->execute([$tid]);
        $tkt = $st->fetch(\PDO::FETCH_ASSOC);
        if (!$tkt) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Support ticket not found.']);
            exit;
        }
        $messages = [];
        if ($hasMsgTable) {
            $mst = $pdo->prepare('SELECT * FROM support_messages WHERE ticket_id = ? ORDER BY id ASC');
            $mst->execute([$tid]);
            $messages = $mst->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        }
        if (empty($messages) && trim((string)($tkt['message'] ?? '')) !== '') {
            $messages[] = [
                'id' => 0,
                'ticket_id' => $tid,
                'sender_role' => 'customer',
                'sender_id' => (int)($tkt['customer_id'] ?? 0),
                'sender_name' => (string)($tkt['customer_name'] ?? 'Customer'),
                'message' => (string)$tkt['message'],
                'is_internal' => 0,
                'delivery_status' => 'received',
                'created_at' => (string)($tkt['created_at'] ?? ''),
            ];
        }
        echo json_encode([
            'success' => true,
            'ticket' => $tkt,
            'messages' => $messages,
        ]);
        break;

    case 'reply':
    case 'update_status':
        $tid = (int)($data['id'] ?? ($data['ticket_id'] ?? 0));
        if ($tid <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid ticket id is required.']);
            exit;
        }

        $notDel = $hasDeletedCol ? ' AND deleted_at IS NULL' : '';
        $chk = $pdo->prepare("SELECT * FROM support_tickets WHERE id = ?{$notDel} LIMIT 1");
        $chk->execute([$tid]);
        $existing = $chk->fetch(\PDO::FETCH_ASSOC);
        if (!$existing) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Support ticket not found.']);
            exit;
        }

        $currentStatus = trim((string)($existing['status'] ?? 'In Progress')) ?: 'In Progress';
        $isInternal = !empty($data['is_internal']);
        $replyText = trim((string)($data['admin_reply'] ?? ($data['reply'] ?? ($data['message'] ?? ''))));
        if ($action === 'reply' && $replyText === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Reply message is required.']);
            exit;
        }

        $hasExplicitStatus = isset($data['status']) && trim((string)$data['status']) !== '';
        if ($hasExplicitStatus) {
            $nextStatus = trim((string)$data['status']);
            if (!in_array($nextStatus, $allowedStatuses, true)) {
                http_response_code(400);
                echo json_encode([
                    'success' => false,
                    'error' => 'invalid_status',
                    'allowed_statuses' => $allowedStatuses,
                    'message' => "Invalid ticket status '{$nextStatus}'.",
                ]);
                exit;
            }
        } elseif ($action === 'update_status') {
            http_response_code(400);
            echo json_encode(['success' => false, 'error' => 'status_required', 'message' => 'Explicit status is required for update_status.']);
            exit;
        } else {
            // Replies preserve existing status or advance In Progress -> Awaiting Customer without silently closing
            $nextStatus = $isInternal ? $currentStatus : ($currentStatus === 'In Progress' ? 'Awaiting Customer' : $currentStatus);
        }

        $allowedNext = $allowedTransitions[$currentStatus] ?? $allowedStatuses;
        if ($nextStatus !== $currentStatus && !in_array($nextStatus, $allowedNext, true)) {
            http_response_code(409);
            echo json_encode([
                'success' => false,
                'error' => 'invalid_status_transition',
                'current_status' => $currentStatus,
                'requested_status' => $nextStatus,
                'message' => "Invalid ticket status transition from '{$currentStatus}' to '{$nextStatus}'.",
            ]);
            exit;
        }

        $expectedVersion = (isset($data['expected_version']) && is_numeric($data['expected_version'])) ? (int)$data['expected_version'] : null;
        $currentVersion = (int)($existing['version'] ?? 1);
        if ($expectedVersion !== null && $expectedVersion !== $currentVersion) {
            http_response_code(409);
            echo json_encode([
                'success' => false,
                'error' => 'version_conflict',
                'current_version' => $currentVersion,
                'message' => 'Ticket changed concurrently; reload before updating.',
            ]);
            exit;
        }

        $finalReply = ($replyText !== '' && !$isInternal) ? $replyText : (string)($existing['admin_reply'] ?? '');
        $assignedId = isset($data['assigned_admin_id']) && (int)$data['assigned_admin_id'] > 0
            ? (int)$data['assigned_admin_id']
            : ($existing['assigned_admin_id'] ?? null);

        $startedTx = false;
        if (!$pdo->inTransaction()) {
            $pdo->beginTransaction();
            $startedTx = true;
        }
        try {
            $sets = ['admin_reply = ?', 'status = ?', 'updated_at = CURRENT_TIMESTAMP'];
            $params = [$finalReply, $nextStatus];
            if ($hasAssignedCol) {
                $sets[] = 'assigned_admin_id = ?';
                $params[] = $assignedId;
            }
            if ($hasVersionCol) {
                $sets[] = 'version = COALESCE(version, 1) + 1';
            }
            $where = 'id = ?' . $notDel;
            $params[] = $tid;
            if ($hasVersionCol && $expectedVersion !== null) {
                $where .= ' AND COALESCE(version, 1) = ?';
                $params[] = $expectedVersion;
            }
            $upd = $pdo->prepare('UPDATE support_tickets SET ' . implode(', ', $sets) . ' WHERE ' . $where);
            foreach ($params as $pIdx => $pVal) {
                $pType = is_int($pVal) ? \PDO::PARAM_INT : ($pVal === null ? \PDO::PARAM_NULL : \PDO::PARAM_STR);
                $upd->bindValue($pIdx + 1, $pVal, $pType);
            }
            $upd->execute();
            if ($upd->rowCount() <= 0) {
                if ($startedTx && $pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                http_response_code(409);
                echo json_encode(['success' => false, 'error' => 'version_conflict', 'message' => 'Concurrent ticket modification detected.']);
                exit;
            }

            if ($replyText !== '' && $hasMsgTable) {
                $msgStmt = $pdo->prepare('INSERT INTO support_messages (ticket_id, sender_role, sender_id, sender_name, message, is_internal, delivery_status) VALUES (?, ?, ?, ?, ?, ?, ?)');
                $msgStmt->execute([
                    $tid,
                    'admin',
                    $adminId,
                    $adminName,
                    $replyText,
                    $isInternal ? 1 : 0,
                    $isInternal ? 'internal_note' : 'recorded',
                ]);
            }
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->commit();
            }
        } catch (\Throwable $e) {
            if ($startedTx && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Failed to persist support ticket update.']);
            exit;
        }

        try {
            AuditManager::getInstance()->log([
                'category' => 'order',
                'action' => $isInternal ? 'internal_note_support_ticket' : 'reply_support_ticket',
                'entity_type' => 'support_tickets',
                'entity_id' => (string)$existing['ticket_code'],
                'admin_id' => $adminId,
                'status' => 'success',
                'old_values' => ['status' => $currentStatus, 'version' => $currentVersion],
                'new_values' => ['status' => $nextStatus, 'is_internal' => $isInternal ? 1 : 0],
                'details' => $isInternal ? 'Appended internal support note' : "Status updated to {$nextStatus}",
            ]);
        } catch (\Throwable $e) {
            error_log('Support ticket audit failed: ' . $e->getMessage());
        }

        $refetch = $pdo->prepare("
            SELECT t.*, COALESCE(c.name, 'Storefront Buyer') AS customer_name, COALESCE(c.phone, '') AS customer_phone
            FROM support_tickets t
            LEFT JOIN customers c ON c.id = t.customer_id
            WHERE t.id = ? LIMIT 1
        ");
        $refetch->execute([$tid]);
        $updated = $refetch->fetch(\PDO::FETCH_ASSOC);
        if (!$updated) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Updated ticket could not be reloaded.']);
            exit;
        }
        $updated['id'] = (int)$updated['id'];
        $messages = [];
        if ($hasMsgTable) {
            $mst = $pdo->prepare('SELECT * FROM support_messages WHERE ticket_id = ? ORDER BY id ASC');
            $mst->execute([$tid]);
            $messages = $mst->fetchAll(\PDO::FETCH_ASSOC) ?: [];
        }

        echo json_encode([
            'success' => true,
            'ticket' => $updated,
            'messages' => $messages,
            'is_internal' => $isInternal,
            'message' => "Ticket {$existing['ticket_code']} updated cleanly ({$nextStatus}).",
        ]);
        break;

    case 'archive':
        $tid = (int)($data['id'] ?? ($data['ticket_id'] ?? 0));
        if ($tid <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid ticket id is required.']);
            exit;
        }
        $notDel = $hasDeletedCol ? ' AND deleted_at IS NULL' : '';
        $chk = $pdo->prepare("SELECT id, ticket_code, status FROM support_tickets WHERE id = ?{$notDel} LIMIT 1");
        $chk->execute([$tid]);
        $existing = $chk->fetch(\PDO::FETCH_ASSOC);
        if (!$existing) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Support ticket not found.']);
            exit;
        }
        if ($hasArchivedCol) {
            $pdo->prepare('UPDATE support_tickets SET is_archived = 1, archived_at = CURRENT_TIMESTAMP, archived_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
                ->execute([$adminId, $tid]);
        } else {
            $pdo->prepare("UPDATE support_tickets SET status = 'Closed', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
                ->execute([$tid]);
        }
        echo json_encode([
            'success' => true,
            'archived_id' => $tid,
            'message' => "Support ticket {$existing['ticket_code']} archived safely.",
        ]);
        break;

    case 'restore':
        $tid = (int)($data['id'] ?? ($data['ticket_id'] ?? 0));
        if ($tid <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid ticket id is required.']);
            exit;
        }
        $chk = $pdo->prepare('SELECT id, ticket_code FROM support_tickets WHERE id = ? LIMIT 1');
        $chk->execute([$tid]);
        $existing = $chk->fetch(\PDO::FETCH_ASSOC);
        if (!$existing) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Support ticket not found.']);
            exit;
        }
        $sets = ['updated_at = CURRENT_TIMESTAMP'];
        if ($hasArchivedCol) {
            $sets[] = 'is_archived = 0';
            $sets[] = 'archived_at = NULL';
        }
        if ($hasDeletedCol) {
            $sets[] = 'deleted_at = NULL';
        }
        $pdo->prepare('UPDATE support_tickets SET ' . implode(', ', $sets) . ' WHERE id = ?')->execute([$tid]);
        echo json_encode([
            'success' => true,
            'restored_id' => $tid,
            'message' => "Support ticket {$existing['ticket_code']} restored.",
        ]);
        break;

    case 'delete':
        $tid = (int)($data['id'] ?? ($data['ticket_id'] ?? 0));
        if ($tid <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid ticket id is required.']);
            exit;
        }

        $notDel = $hasDeletedCol ? ' AND deleted_at IS NULL' : '';
        $chk = $pdo->prepare("SELECT id, ticket_code, order_number, category, status FROM support_tickets WHERE id = ?{$notDel} LIMIT 1");
        $chk->execute([$tid]);
        $existing = $chk->fetch(\PDO::FETCH_ASSOC);
        if (!$existing) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Support ticket not found.']);
            exit;
        }

        $hardDelete = !empty($data['hard_delete']) || !empty($data['permanent']);
        if ($hardDelete) {
            $ordNo = trim((string)($existing['order_number'] ?? ''));
            $catLower = strtolower((string)($existing['category'] ?? ''));
            $hasLinkedOrder = false;
            if ($ordNo !== '' && strcasecmp($ordNo, 'General') !== 0) {
                $oChk = $pdo->prepare('SELECT id FROM orders WHERE order_number = ? LIMIT 1');
                $oChk->execute([$ordNo]);
                $hasLinkedOrder = (bool)$oChk->fetchColumn();
            }
            $isProtectedDispute = $hasLinkedOrder || str_contains($catLower, 'dispute') || str_contains($catLower, 'refund') || str_contains($catLower, 'return');
            if ($isProtectedDispute) {
                http_response_code(409);
                echo json_encode([
                    'success' => false,
                    'error' => 'dispute_evidence_protected',
                    'message' => 'Dispute/order-linked ticket evidence cannot be permanently deleted; use archive instead.',
                ]);
                exit;
            }
            $pdo->prepare('DELETE FROM support_tickets WHERE id = ?')->execute([$tid]);
            $deleteMode = 'permanent';
        } elseif ($hasDeletedCol) {
            $sets = ['deleted_at = CURRENT_TIMESTAMP', 'updated_at = CURRENT_TIMESTAMP'];
            if ($hasArchivedCol) {
                $sets[] = 'is_archived = 1';
                $sets[] = 'archived_at = COALESCE(archived_at, CURRENT_TIMESTAMP)';
                $sets[] = 'archived_by = COALESCE(archived_by, ?)';
                $pdo->prepare('UPDATE support_tickets SET ' . implode(', ', $sets) . ' WHERE id = ?')->execute([$adminId, $tid]);
            } else {
                $pdo->prepare('UPDATE support_tickets SET ' . implode(', ', $sets) . ' WHERE id = ?')->execute([$tid]);
            }
            $deleteMode = 'soft_archive';
        } else {
            $pdo->prepare('DELETE FROM support_tickets WHERE id = ?')->execute([$tid]);
            $deleteMode = 'permanent';
        }

        try {
            AuditManager::getInstance()->log([
                'category' => 'order',
                'action' => $deleteMode === 'soft_archive' ? 'archive_delete_support_ticket' : 'delete_support_ticket',
                'entity_type' => 'support_tickets',
                'entity_id' => (string)$existing['ticket_code'],
                'admin_id' => $adminId,
                'status' => 'success',
                'details' => "Support ticket {$existing['ticket_code']} removed via {$deleteMode}",
            ]);
        } catch (\Throwable $e) {
            error_log('Support ticket delete audit failed: ' . $e->getMessage());
        }

        echo json_encode([
            'success' => true,
            'deleted_id' => $tid,
            'mode' => $deleteMode,
            'message' => $deleteMode === 'soft_archive'
                ? "Support ticket {$existing['ticket_code']} soft-archived cleanly (conversation evidence preserved)."
                : "Support ticket {$existing['ticket_code']} deleted.",
        ]);
        break;

    case 'create':
        $cid = (int)($data['customer_id'] ?? 0);
        $channel = strtolower(trim((string)($data['channel'] ?? 'wholesale'))) ?: 'wholesale';
        $orderNo = trim((string)($data['order_number'] ?? ''));
        $cat = trim((string)($data['category'] ?? 'General Query')) ?: 'General Query';
        $msg = trim((string)($data['message'] ?? ''));
        if ($cid <= 0 || $msg === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid customer_id and ticket message are required.']);
            exit;
        }
        $created = dt_b2b_create_ticket($pdo, $cid, $channel, $orderNo, $cat, $msg);
        if (empty($created['success'])) {
            http_response_code(400);
        } else {
            http_response_code(201);
        }
        echo json_encode($created);
        break;

    default:
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Unknown support action.']);
        break;
}

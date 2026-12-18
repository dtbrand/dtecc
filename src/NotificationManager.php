<?php
namespace DTBrand;

use PDO;
use Exception;

/**
 * NotificationManager — Central Multi-Channel Notification Engine
 * Section 31 (Notification Admin)
 * DT Brand's & Jai Hanuman Tex
 */
class NotificationManager
{
    /** @var array<int, array<string, mixed>> Legacy property kept empty; runtime mocks disabled. */
    private static array $mockTemplates = [];
    /** @var array<int, array<string, mixed>> Legacy property kept empty; runtime mocks disabled. */
    private static array $mockLogs = [];
    /** @var array<string, array<string, mixed>> Legacy property kept empty; runtime mocks disabled. */
    private static array $mockProviders = [];
    private static bool $initialized = true;

    /**
     * Retained for compatibility; never seeds mock templates, logs, or providers.
     */
    public static function initMockDataIfNeeded(): void
    {
        self::$mockTemplates = [];
        self::$mockLogs = [];
        self::$mockProviders = [];
        self::$initialized = true;
    }

    /**
     * Reset in-memory state cleanly (no fake data).
     */
    public static function resetMockData(): void
    {
        self::$mockTemplates = [];
        self::$mockLogs = [];
        self::$mockProviders = [];
        self::$initialized = true;
    }

    /**
     * Check whether a table exists across SQLite and MySQL.
     */
    private static function tableExists(PDO $db, string $table): bool
    {
        if (!preg_match('/^[a-zA-Z0-9_]+$/', $table)) {
            return false;
        }
        try {
            $driver = (string)$db->getAttribute(PDO::ATTR_DRIVER_NAME);
            if ($driver === 'sqlite') {
                $stmt = $db->prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1");
                $stmt->execute([$table]);
                return (bool)$stmt->fetchColumn();
            }
            $stmt = $db->prepare('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1');
            $stmt->execute([$table]);
            return (bool)$stmt->fetchColumn();
        } catch (\Throwable $e) {
            return false;
        }
    }

    /**
     * Inspect table columns across SQLite and MySQL without running runtime DDL.
     *
     * @return array<int, string>
     */
    private static function getTableColumns(PDO $db, string $table): array
    {
        if (!preg_match('/^[a-zA-Z0-9_]+$/', $table)) {
            return [];
        }
        try {
            $driver = (string)$db->getAttribute(PDO::ATTR_DRIVER_NAME);
            if ($driver === 'sqlite') {
                $stmt = $db->query("PRAGMA table_info(`$table`)");
                if ($stmt === false) {
                    return [];
                }
                $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
                return array_values(array_filter(array_map(static fn($r) => (string)($r['name'] ?? ''), $rows)));
            }
            $stmt = $db->query("SHOW COLUMNS FROM `$table`");
            if ($stmt === false) {
                return [];
            }
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
            return array_values(array_filter(array_map(static fn($r) => (string)($r['Field'] ?? ''), $rows)));
        } catch (\Throwable $e) {
            return [];
        }
    }

    /**
     * Detect whether real external credentials exist for a notification channel/provider.
     */
    private static function isProviderConfigured(PDO $db, string $channel, ?string $providerKey = null): bool
    {
        $resolvedKey = $providerKey ?: self::getDefaultProviderForChannel($channel);

        if (self::tableExists($db, 'notification_providers')) {
            try {
                $cols = self::getTableColumns($db, 'notification_providers');
                $stmt = $db->prepare('SELECT * FROM notification_providers WHERE provider_key = ? LIMIT 1');
                $stmt->execute([$resolvedKey]);
                $row = $stmt->fetch(PDO::FETCH_ASSOC);
                if (is_array($row)) {
                    $enabled = !in_array('is_enabled', $cols, true) || !empty($row['is_enabled']);
                    $cfgRaw = (string)($row['config_json'] ?? '');
                    if ($enabled && $cfgRaw !== '' && $cfgRaw !== '{}') {
                        $decoded = json_decode($cfgRaw, true);
                        if (is_array($decoded)) {
                            foreach ($decoded as $val) {
                                $s = trim((string)$val);
                                if ($s !== '' && !str_contains($s, '••••') && stripos($s, 'replace') === false && stripos($s, 'yourdomain.com') === false) {
                                    return true;
                                }
                            }
                        }
                    }
                }
            } catch (\Throwable $e) {
                // Fall through to env check
            }
        }

        return match ($channel) {
            'whatsapp' => trim((string)(getenv('WA_ACCESS_TOKEN') ?: '')) !== ''
                && trim((string)(getenv('WA_PHONE_NUMBER_ID') ?: '')) !== '',
            'email' => trim((string)(getenv('SMTP_HOST') ?: '')) !== ''
                && trim((string)(getenv('SMTP_USER') ?: '')) !== '',
            'sms' => trim((string)(getenv('MSG91_AUTH_KEY') ?: '')) !== '',
            'push' => trim((string)(getenv('FCM_SERVER_KEY') ?: '')) !== '',
            default => false,
        };
    }

    /**
     * Check whether recipient has opted out (STOP / opt-out status) before dispatch or retry.
     */
    private static function isRecipientOptedOut(PDO $db, string $channel, string $recipient): bool
    {
        $ch = strtolower(trim($channel));
        $rec = trim($recipient);
        if ($rec === '') {
            return false;
        }
        $digits = preg_replace('/\D+/', '', $rec);
        $last10 = strlen((string)$digits) > 10 ? substr((string)$digits, -10) : (string)$digits;

        if (($ch === 'whatsapp' || $ch === 'sms') && $last10 !== '' && self::tableExists($db, 'wa_conversations')) {
            try {
                $stmt = $db->prepare('SELECT opt_in_status FROM wa_conversations WHERE phone = ? OR phone LIKE ? ORDER BY id DESC LIMIT 1');
                $stmt->execute([$rec, '%' . $last10]);
                $row = $stmt->fetch(PDO::FETCH_ASSOC);
                if (is_array($row) && strtolower(trim((string)($row['opt_in_status'] ?? ''))) === 'opted_out') {
                    return true;
                }
            } catch (\Throwable $e) {
                // Ignore schema differences
            }
        }
        return false;
    }

    // ─────────────────────────────────────────────────────────────
    // 1. TEMPLATES STUDIO & VARIABLE SUBSTITUTION
    // ─────────────────────────────────────────────────────────────

    /**
     * Get templates strictly from the database (returns [] if unavailable or empty).
     */
    public static function getTemplates(array $filters = []): array
    {
        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'notification_templates')) {
            return [];
        }

        try {
            $cols = self::getTableColumns($db, 'notification_templates');
            $where = [];
            $params = [];

            if (!empty($filters['channel']) && $filters['channel'] !== 'all' && in_array('channel', $cols, true)) {
                $where[] = 'channel = ?';
                $params[] = (string)$filters['channel'];
            }
            if (!empty($filters['category']) && $filters['category'] !== 'all' && in_array('category', $cols, true)) {
                $where[] = 'category = ?';
                $params[] = (string)$filters['category'];
            }
            if (!empty($filters['active_only']) && in_array('is_active', $cols, true)) {
                $where[] = 'is_active = 1';
            }
            if (!empty($filters['search'])) {
                $term = '%' . trim((string)$filters['search']) . '%';
                $searchParts = [];
                foreach (['title', 'template_key', 'content', 'body'] as $c) {
                    if (in_array($c, $cols, true)) {
                        $searchParts[] = "`$c` LIKE ?";
                        $params[] = $term;
                    }
                }
                if (!empty($searchParts)) {
                    $where[] = '(' . implode(' OR ', $searchParts) . ')';
                }
            }

            $whereSql = !empty($where) ? 'WHERE ' . implode(' AND ', $where) : '';
            $stmt = $db->prepare("SELECT * FROM notification_templates $whereSql ORDER BY id ASC");
            $stmt->execute($params);
            return $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
        } catch (\Throwable $e) {
            error_log('NotificationManager::getTemplates error: ' . $e->getMessage());
            return [];
        }
    }

    /**
     * Get single template by unique key strictly from the database.
     */
    public static function getTemplateByKey(string $key): ?array
    {
        if (trim($key) === '') {
            return null;
        }
        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'notification_templates')) {
            return null;
        }

        try {
            $stmt = $db->prepare('SELECT * FROM notification_templates WHERE template_key = ? LIMIT 1');
            $stmt->execute([trim($key)]);
            $res = $stmt->fetch(PDO::FETCH_ASSOC);
            return is_array($res) ? $res : null;
        } catch (\Throwable $e) {
            error_log('NotificationManager::getTemplateByKey error: ' . $e->getMessage());
            return null;
        }
    }

    /**
     * Save or update notification template in the database (SQLite + MySQL compatible).
     */
    public static function saveTemplate(array $data): bool
    {
        $key = trim((string)($data['template_key'] ?? ''));
        $title = trim((string)($data['title'] ?? ''));
        $channel = trim((string)($data['channel'] ?? 'whatsapp'));
        $content = trim((string)($data['content'] ?? ($data['body'] ?? '')));

        if ($key === '' || $title === '' || $content === '') {
            return false;
        }

        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'notification_templates')) {
            return false;
        }

        $subject = !empty($data['subject']) ? trim((string)$data['subject']) : null;
        $category = !empty($data['category']) ? trim((string)$data['category']) : 'Transactional';
        $vars = is_array($data['variables_json'] ?? null)
            ? json_encode($data['variables_json'])
            : (string)($data['variables_json'] ?? '[]');
        $isActive = isset($data['is_active']) ? (int)$data['is_active'] : 1;
        $metaId = !empty($data['meta_template_id']) ? trim((string)$data['meta_template_id']) : null;
        $dltId = !empty($data['dlt_template_id']) ? trim((string)$data['dlt_template_id']) : null;
        $now = date('Y-m-d H:i:s');

        try {
            $cols = self::getTableColumns($db, 'notification_templates');
            $check = $db->prepare('SELECT id FROM notification_templates WHERE template_key = ? LIMIT 1');
            $check->execute([$key]);
            $existingId = $check->fetchColumn();

            $payload = [
                'channel' => $channel,
                'title' => $title,
                'subject' => $subject,
                'category' => $category,
                'content' => $content,
                'body' => $content,
                'variables_json' => $vars,
                'is_active' => $isActive,
                'status' => $isActive ? 'active' : 'inactive',
                'meta_template_id' => $metaId,
                'dlt_template_id' => $dltId,
                'updated_at' => $now,
            ];

            if ($existingId) {
                $sets = [];
                $vals = [];
                foreach ($payload as $col => $val) {
                    if (in_array($col, $cols, true)) {
                        $sets[] = "`$col` = ?";
                        $vals[] = $val;
                    }
                }
                if (empty($sets)) {
                    return false;
                }
                $vals[] = (int)$existingId;
                $stmt = $db->prepare('UPDATE notification_templates SET ' . implode(', ', $sets) . ' WHERE id = ?');
                return $stmt->execute($vals);
            }

            $payload['template_key'] = $key;
            $payload['created_at'] = $now;
            $insertCols = [];
            $placeholders = [];
            $vals = [];
            foreach ($payload as $col => $val) {
                if (in_array($col, $cols, true)) {
                    $insertCols[] = "`$col`";
                    $placeholders[] = '?';
                    $vals[] = $val;
                }
            }
            if (empty($insertCols)) {
                return false;
            }
            $stmt = $db->prepare(
                'INSERT INTO notification_templates (' . implode(', ', $insertCols) . ') VALUES (' . implode(', ', $placeholders) . ')'
            );
            return $stmt->execute($vals);
        } catch (\Throwable $e) {
            error_log('NotificationManager::saveTemplate error: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Delete template by ID from database. Fails closed if missing or offline.
     */
    public static function deleteTemplate(int $id): bool
    {
        if ($id <= 0) {
            return false;
        }

        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'notification_templates')) {
            return false;
        }

        try {
            $check = $db->prepare('SELECT id FROM notification_templates WHERE id = ? LIMIT 1');
            $check->execute([$id]);
            if (!$check->fetchColumn()) {
                return false;
            }
            $stmt = $db->prepare('DELETE FROM notification_templates WHERE id = ?');
            $stmt->execute([$id]);
            return $stmt->rowCount() > 0;
        } catch (\Throwable $e) {
            error_log('NotificationManager::deleteTemplate error: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Safe variable substitution (supports {{variable}} and {variable}).
     */
    public static function renderTemplate(string $templateText, array $variables): string
    {
        $rendered = $templateText;
        foreach ($variables as $k => $v) {
            $val = is_scalar($v) ? (string)$v : (string)json_encode($v);
            $rendered = str_replace(['{{' . $k . '}}', '{' . $k . '}'], $val, $rendered);
        }
        return $rendered;
    }

    // ─────────────────────────────────────────────────────────────
    // 2. DISPATCH, LOGS & RETRY ENGINE
    // ─────────────────────────────────────────────────────────────

    /**
     * Dispatch or queue notification across channel with honest status reporting.
     */
    public static function sendNotification(
        string $channel,
        string $recipient,
        string $templateKeyOrContent,
        array $variables = [],
        array $options = []
    ): array {
        $t0 = microtime(true);
        $now = date('Y-m-d H:i:s');
        $recipient = trim($recipient);

        $template = self::getTemplateByKey($templateKeyOrContent);
        $subject = $options['subject'] ?? null;
        if ($template) {
            $content = self::renderTemplate((string)($template['content'] ?? ''), $variables);
            $templateKey = (string)($template['template_key'] ?? $templateKeyOrContent);
            if (!empty($template['subject']) && empty($subject)) {
                $subject = self::renderTemplate((string)$template['subject'], $variables);
            }
        } else {
            $content = self::renderTemplate($templateKeyOrContent, $variables);
            $templateKey = $options['template_key'] ?? null;
        }

        $recipientName = (string)($options['recipient_name'] ?? ($variables['customer_name'] ?? ($variables['merchant_name'] ?? 'Buyer')));
        $orderId = isset($options['order_id'])
            ? (int)$options['order_id']
            : (isset($variables['order_no']) ? (int)preg_replace('/[^0-9]/', '', (string)$variables['order_no']) : null);
        $provider = (string)($options['provider'] ?? self::getDefaultProviderForChannel($channel));

        $db = Database::getConnection();
        if ($db === null || Database::isMockMode()) {
            return [
                'success' => false,
                'log_id' => null,
                'message_id' => null,
                'status' => 'unavailable',
                'channel' => $channel,
                'rendered_message' => $content,
                'error' => 'Notifications database unavailable.'
            ];
        }

        $isTestMode = !empty($options['is_test']);
        $isInvalidRecipient = (!empty($options['simulate_fail']) || $recipient === '' || str_contains($recipient, '0000000000'));
        $isOptedOut = !$isInvalidRecipient && self::isRecipientOptedOut($db, $channel, $recipient);
        $isConfigured = !$isInvalidRecipient && !$isOptedOut && self::isProviderConfigured($db, $channel, $provider);

        if ($isInvalidRecipient) {
            $status = 'failed';
            $errorMsg = 'Destination address invalid or rejected.';
            $success = false;
        } elseif ($isOptedOut) {
            $status = 'failed';
            $errorMsg = 'Recipient opted out of notifications (STOP suppressed).';
            $success = false;
        } elseif (!$isConfigured) {
            $status = 'unconfigured';
            $errorMsg = 'Provider gateway credentials are not configured; external dispatch was not sent.';
            $success = false;
        } else {
            $status = 'queued';
            $errorMsg = null;
            $success = true;
        }

        $elapsedMs = (int)max(1, round((microtime(true) - $t0) * 1000));
        $logId = null;

        if (self::tableExists($db, 'notification_logs')) {
            try {
                $cols = self::getTableColumns($db, 'notification_logs');
                $candidate = [
                    'channel' => $channel,
                    'recipient' => $recipient,
                    'recipient_name' => $recipientName,
                    'template_key' => $templateKey,
                    'subject' => $subject,
                    'message' => $content,
                    'order_id' => $orderId,
                    'status' => $status,
                    'provider' => $provider,
                    'provider_msg_id' => null,
                    'error_message' => $errorMsg,
                    'retry_count' => 0,
                    'last_retry_at' => null,
                    'metadata_json' => json_encode([
                        'configured' => $isConfigured,
                        'opted_out' => $isOptedOut,
                        'mode' => $isTestMode ? 'test' : 'dispatch',
                        'elapsed_ms' => $elapsedMs,
                    ]),
                    'queued_at' => $now,
                    'sent_at' => null,
                    'delivered_at' => null,
                ];
                $insertCols = [];
                $placeholders = [];
                $vals = [];
                foreach ($candidate as $col => $val) {
                    if (in_array($col, $cols, true)) {
                        $insertCols[] = "`$col`";
                        $placeholders[] = '?';
                        $vals[] = $val;
                    }
                }
                if (!empty($insertCols)) {
                    $stmt = $db->prepare(
                        'INSERT INTO notification_logs (' . implode(', ', $insertCols) . ') VALUES (' . implode(', ', $placeholders) . ')'
                    );
                    $stmt->execute($vals);
                    $logId = (int)$db->lastInsertId();
                }
            } catch (\Throwable $e) {
                error_log('NotificationManager::sendNotification error: ' . $e->getMessage());
                return [
                    'success' => false,
                    'log_id' => null,
                    'message_id' => null,
                    'status' => 'unavailable',
                    'channel' => $channel,
                    'rendered_message' => $content,
                    'error' => 'Failed to persist notification dispatch log.'
                ];
            }
        }

        return [
            'success' => $success,
            'log_id' => $logId,
            'message_id' => null,
            'mode' => $isTestMode ? 'test' : 'dispatch',
            'status' => $status,
            'channel' => $channel,
            'rendered_message' => $content,
            'error' => $errorMsg
        ];
    }

    /**
     * Get delivery logs strictly from database (returns [] if unavailable or empty).
     */
    public static function getLogs(array $filters = []): array
    {
        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'notification_logs')) {
            return [];
        }

        try {
            $cols = self::getTableColumns($db, 'notification_logs');
            $where = [];
            $params = [];

            if (!empty($filters['channel']) && $filters['channel'] !== 'all' && in_array('channel', $cols, true)) {
                $where[] = 'channel = ?';
                $params[] = (string)$filters['channel'];
            }
            if (!empty($filters['status']) && $filters['status'] !== 'all' && in_array('status', $cols, true)) {
                $where[] = 'status = ?';
                $params[] = (string)$filters['status'];
            }
            if (!empty($filters['recipient']) && in_array('recipient', $cols, true)) {
                $where[] = 'recipient LIKE ?';
                $params[] = '%' . trim((string)$filters['recipient']) . '%';
            }
            if (!empty($filters['search'])) {
                $term = '%' . trim((string)$filters['search']) . '%';
                $searchParts = [];
                foreach (['recipient', 'recipient_name', 'message', 'subject'] as $c) {
                    if (in_array($c, $cols, true)) {
                        $searchParts[] = "`$c` LIKE ?";
                        $params[] = $term;
                    }
                }
                if (!empty($searchParts)) {
                    $where[] = '(' . implode(' OR ', $searchParts) . ')';
                }
            }

            $limit = isset($filters['limit']) ? max(1, min(200, (int)$filters['limit'])) : 100;
            $offset = isset($filters['offset']) ? max(0, (int)$filters['offset']) : 0;
            $whereSql = !empty($where) ? 'WHERE ' . implode(' AND ', $where) : '';

            $stmt = $db->prepare("SELECT * FROM notification_logs $whereSql ORDER BY id DESC LIMIT $limit OFFSET $offset");
            $stmt->execute($params);
            return $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
        } catch (\Throwable $e) {
            error_log('NotificationManager::getLogs error: ' . $e->getMessage());
            return [];
        }
    }

    /**
     * Get failed messages for dead-letter queue.
     */
    public static function getFailedMessages(array $filters = []): array
    {
        $filters['status'] = 'failed';
        return self::getLogs($filters);
    }

    /**
     * Retry a failed message honestly without fabricating delivery confirmation.
     */
    public static function retryMessage(int $logId): array
    {
        if ($logId <= 0) {
            return ['success' => false, 'status' => 'invalid', 'message' => 'Invalid message ID'];
        }

        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'notification_logs')) {
            return ['success' => false, 'status' => 'unavailable', 'message' => 'Notifications database unavailable'];
        }

        try {
            $check = $db->prepare('SELECT * FROM notification_logs WHERE id = ? LIMIT 1');
            $check->execute([$logId]);
            $row = $check->fetch(PDO::FETCH_ASSOC);
            if (!is_array($row)) {
                return ['success' => false, 'status' => 'not_found', 'message' => 'Log record not found'];
            }

            $curStatus = strtolower(trim((string)($row['status'] ?? '')));
            if (!in_array($curStatus, ['failed', 'unconfigured'], true)) {
                return [
                    'success' => false,
                    'log_id' => $logId,
                    'status' => 'ineligible',
                    'current_status' => $curStatus,
                    'message' => "Notification #{$logId} has status '{$curStatus}' and is not eligible for retry."
                ];
            }

            $retryCount = (int)($row['retry_count'] ?? 0);
            if ($retryCount >= 5) {
                return [
                    'success' => false,
                    'log_id' => $logId,
                    'status' => 'max_retries_exceeded',
                    'retry_count' => $retryCount,
                    'message' => "Notification #{$logId} exceeded maximum retry attempts (5)."
                ];
            }

            $channel = (string)($row['channel'] ?? 'whatsapp');
            $recipient = (string)($row['recipient'] ?? '');
            if (self::isRecipientOptedOut($db, $channel, $recipient)) {
                return [
                    'success' => false,
                    'log_id' => $logId,
                    'status' => 'opted_out',
                    'message' => 'Cannot retry: recipient opted out of notifications.'
                ];
            }

            $provider = isset($row['provider']) ? (string)$row['provider'] : null;
            $configured = self::isProviderConfigured($db, $channel, $provider);
            $now = date('Y-m-d H:i:s');
            $cols = self::getTableColumns($db, 'notification_logs');

            $newStatus = $configured ? 'queued' : 'unconfigured';
            $errorMsg = $configured ? null : 'Provider gateway credentials are not configured.';

            $sets = ['status = ?'];
            $params = [$newStatus];
            if (in_array('retry_count', $cols, true)) {
                $sets[] = 'retry_count = COALESCE(retry_count, 0) + 1';
            }
            if (in_array('last_retry_at', $cols, true)) {
                $sets[] = 'last_retry_at = ?';
                $params[] = $now;
            }
            if (in_array('queued_at', $cols, true) && $configured) {
                $sets[] = 'queued_at = ?';
                $params[] = $now;
            }
            if (in_array('sent_at', $cols, true)) {
                $sets[] = 'sent_at = NULL';
            }
            if (in_array('error_message', $cols, true)) {
                $sets[] = 'error_message = ?';
                $params[] = $errorMsg;
            }

            $params[] = $logId;
            $stmt = $db->prepare("UPDATE notification_logs SET " . implode(', ', $sets) . " WHERE id = ? AND LOWER(status) IN ('failed', 'unconfigured')");
            $stmt->execute($params);
            if ($stmt->rowCount() <= 0) {
                return [
                    'success' => false,
                    'log_id' => $logId,
                    'status' => 'ineligible',
                    'message' => "Notification #{$logId} state changed concurrently; retry aborted."
                ];
            }

            return [
                'success' => $configured,
                'log_id' => $logId,
                'status' => $newStatus,
                'message' => $configured
                    ? 'Message re-queued for gateway delivery.'
                    : 'Cannot redeliver: provider gateway credentials are not configured.'
            ];
        } catch (\Throwable $e) {
            error_log('NotificationManager::retryMessage error: ' . $e->getMessage());
            return ['success' => false, 'status' => 'unavailable', 'message' => 'Retry failed due to database error'];
        }
    }

    /**
     * Batch retry failed messages (deduplicated, eligible states only).
     */
    public static function batchRetry(array $logIds): array
    {
        $db = Database::getConnection();
        if ($db === null || Database::isMockMode()) {
            return ['success' => false, 'recovered_count' => 0, 'status' => 'unavailable', 'message' => 'Notifications database unavailable'];
        }

        $uniqueIds = array_values(array_unique(array_filter(array_map('intval', $logIds), static fn($v) => $v > 0)));
        if (empty($uniqueIds)) {
            return ['success' => false, 'recovered_count' => 0, 'attempted_count' => 0, 'skipped_count' => 0, 'status' => 'invalid', 'message' => 'At least one valid log ID is required.'];
        }

        $recovered = 0;
        $skipped = 0;
        $attempted = count($uniqueIds);
        $recoveredIds = [];
        $skippedReasons = [];
        foreach ($uniqueIds as $intId) {
            $res = self::retryMessage($intId);
            if (!empty($res['success'])) {
                $recovered++;
                $recoveredIds[] = $intId;
            } else {
                $skipped++;
                $skippedReasons[$intId] = (string)($res['status'] ?? 'failed');
            }
        }
        return [
            'success' => $recovered > 0,
            'recovered_count' => $recovered,
            'attempted_count' => $attempted,
            'skipped_count' => $skipped,
            'recovered_ids' => $recoveredIds,
            'skipped_reasons' => $skippedReasons,
            'status' => $recovered > 0 ? 'queued' : (count($uniqueIds) > 0 && count(array_unique(array_values($skippedReasons))) === 1 ? reset($skippedReasons) : 'ineligible'),
            'message' => $recovered > 0
                ? "$recovered message(s) queued for redelivery ($skipped skipped)."
                : 'No messages queued (ineligible status, opted out, missing records, or unconfigured provider credentials).'
        ];
    }

    // ─────────────────────────────────────────────────────────────
    // 3. PROVIDER HEALTH & MANDATORY SECRET MASKING
    // ─────────────────────────────────────────────────────────────

    /**
     * Get all configured providers with mandatory secret masking (returns [] if DB empty/offline).
     */
    public static function getProviders(): array
    {
        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'notification_providers')) {
            return [];
        }

        try {
            $stmt = $db->query('SELECT * FROM notification_providers ORDER BY id ASC');
            $providers = $stmt ? ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: []) : [];
        } catch (\Throwable $e) {
            error_log('NotificationManager::getProviders error: ' . $e->getMessage());
            return [];
        }

        foreach ($providers as &$p) {
            if (isset($p['config_json'])) {
                $p['config_json'] = self::maskSecretsInJson((string)$p['config_json']);
            }
        }
        unset($p);

        return $providers;
    }

    /**
     * Mask sensitive keys in config JSON.
     */
    public static function maskSecretsInJson(string $jsonStr): string
    {
        $arr = json_decode($jsonStr, true);
        if (!is_array($arr)) {
            return '{}';
        }

        $secretKeys = ['password', 'access_token', 'auth_key', 'server_key', 'api_secret', 'secret', 'token', 'private_key'];
        foreach ($arr as $k => $v) {
            if (in_array(strtolower((string)$k), $secretKeys, true)) {
                $arr[$k] = '••••••••••••••••';
            }
        }
        return json_encode($arr) ?: '{}';
    }

    /**
     * Check provider readiness using real measured timing (zero fabricated mt_rand latency).
     */
    public static function testProvider(string $providerKey): array
    {
        $t0 = microtime(true);
        $providerKey = trim($providerKey);
        if ($providerKey === '') {
            return [
                'success' => false,
                'provider_key' => '',
                'status' => 'invalid',
                'latency_ms' => 0,
                'message' => 'Provider key required.'
            ];
        }

        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'notification_providers')) {
            return [
                'success' => false,
                'provider_key' => $providerKey,
                'status' => 'unavailable',
                'latency_ms' => (int)max(1, round((microtime(true) - $t0) * 1000)),
                'message' => 'Notifications database unavailable.'
            ];
        }

        try {
            $stmt = $db->prepare('SELECT * FROM notification_providers WHERE provider_key = ? LIMIT 1');
            $stmt->execute([$providerKey]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            $elapsedMs = (int)max(1, round((microtime(true) - $t0) * 1000));

            if (!is_array($row)) {
                return [
                    'success' => false,
                    'provider_key' => $providerKey,
                    'status' => 'unconfigured',
                    'latency_ms' => $elapsedMs,
                    'message' => 'Provider record not found.'
                ];
            }

            $channel = (string)($row['channel'] ?? 'whatsapp');
            $isEnabled = !array_key_exists('is_enabled', $row) || !empty($row['is_enabled']);
            $hasCreds = self::isProviderConfigured($db, $channel, $providerKey);
            $now = date('Y-m-d H:i:s');

            if (!$isEnabled) {
                $status = 'disabled';
                $msg = 'Provider is disabled in notification settings.';
                $success = false;
            } elseif (!$hasCreds) {
                $status = 'unconfigured';
                $msg = 'Provider gateway credentials are not configured.';
                $success = false;
            } else {
                $status = 'configured';
                $msg = "Provider configuration verified in database ({$elapsedMs}ms); external live endpoint not probed.";
                $success = true;
            }

            $cols = self::getTableColumns($db, 'notification_providers');
            $sets = [];
            $vals = [];
            if (in_array('last_health_check', $cols, true)) {
                $sets[] = 'last_health_check = ?';
                $vals[] = $now;
            }
            if (in_array('latency_ms', $cols, true)) {
                $sets[] = 'latency_ms = ?';
                $vals[] = $elapsedMs;
            }
            if (in_array('status', $cols, true)) {
                $sets[] = 'status = ?';
                $vals[] = $status;
            }
            if (in_array('last_error', $cols, true)) {
                $sets[] = 'last_error = ?';
                $vals[] = $success ? null : $msg;
            }
            if (!empty($sets)) {
                $vals[] = $providerKey;
                $upd = $db->prepare('UPDATE notification_providers SET ' . implode(', ', $sets) . ' WHERE provider_key = ?');
                $upd->execute($vals);
            }

            return [
                'success' => $success,
                'provider_key' => $providerKey,
                'status' => $status,
                'db_ready' => true,
                'credentials_configured' => $hasCreds,
                'external_probe' => false,
                'latency_ms' => $elapsedMs,
                'message' => $msg
            ];
        } catch (\Throwable $e) {
            error_log('NotificationManager::testProvider error: ' . $e->getMessage());
            return [
                'success' => false,
                'provider_key' => $providerKey,
                'status' => 'unavailable',
                'latency_ms' => (int)max(1, round((microtime(true) - $t0) * 1000)),
                'message' => 'Provider health check failed.'
            ];
        }
    }

    /**
     * Get aggregate statistics strictly from database (zeros when empty or offline).
     */
    public static function getNotificationStats(): array
    {
        $empty = [
            'source_state' => 'UNAVAILABLE',
            'total_dispatched' => 0,
            'dispatched_today' => 0,
            'delivery_rate' => 0.0,
            'failed_count' => 0,
            'active_templates' => 0,
            'active_providers' => 0,
            'channels' => [
                'whatsapp' => 0,
                'email' => 0,
                'sms' => 0,
                'push' => 0
            ]
        ];

        $db = Database::getConnection();
        if ($db === null || Database::isMockMode()) {
            return $empty;
        }

        try {
            $tplCount = 0;
            if (self::tableExists($db, 'notification_templates')) {
                $tplCols = self::getTableColumns($db, 'notification_templates');
                $tplWhere = in_array('is_active', $tplCols, true) ? 'WHERE is_active = 1' : '';
                $tplCount = (int)$db->query("SELECT COUNT(*) FROM notification_templates $tplWhere")->fetchColumn();
            }

            $provCount = 0;
            if (self::tableExists($db, 'notification_providers')) {
                $provCols = self::getTableColumns($db, 'notification_providers');
                $provWhere = in_array('is_enabled', $provCols, true) ? 'WHERE is_enabled = 1' : '';
                $provCount = (int)$db->query("SELECT COUNT(*) FROM notification_providers $provWhere")->fetchColumn();
            }

            $total = 0;
            $dispatchedToday = 0;
            $delivered = 0;
            $failed = 0;
            $wa = 0;
            $email = 0;
            $sms = 0;
            $push = 0;

            if (self::tableExists($db, 'notification_logs')) {
                $todayStart = date('Y-m-d 00:00:00');
                $stmt = $db->prepare("
                    SELECT
                        COUNT(*) AS total,
                        SUM(CASE WHEN sent_at >= ? THEN 1 ELSE 0 END) AS dispatched_today,
                        SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
                        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
                        SUM(CASE WHEN channel = 'whatsapp' THEN 1 ELSE 0 END) AS wa_count,
                        SUM(CASE WHEN channel = 'email' THEN 1 ELSE 0 END) AS email_count,
                        SUM(CASE WHEN channel = 'sms' THEN 1 ELSE 0 END) AS sms_count,
                        SUM(CASE WHEN channel = 'push' THEN 1 ELSE 0 END) AS push_count
                    FROM notification_logs
                ");
                $stmt->execute([$todayStart]);
                $row = $stmt->fetch(PDO::FETCH_ASSOC) ?: [];
                $total = (int)($row['total'] ?? 0);
                $dispatchedToday = (int)($row['dispatched_today'] ?? 0);
                $delivered = (int)($row['delivered'] ?? 0);
                $failed = (int)($row['failed'] ?? 0);
                $wa = (int)($row['wa_count'] ?? 0);
                $email = (int)($row['email_count'] ?? 0);
                $sms = (int)($row['sms_count'] ?? 0);
                $push = (int)($row['push_count'] ?? 0);
            }

            $rate = $total > 0 ? round(($delivered / $total) * 100, 1) : 0.0;
            $sourceState = ($total > 0 || $tplCount > 0 || $provCount > 0) ? 'REAL_DATA' : 'EMPTY';

            return [
                'source_state' => $sourceState,
                'total_dispatched' => $total,
                'dispatched_today' => $dispatchedToday,
                'delivery_rate' => $rate,
                'failed_count' => $failed,
                'active_templates' => $tplCount,
                'active_providers' => $provCount,
                'channels' => [
                    'whatsapp' => $wa,
                    'email' => $email,
                    'sms' => $sms,
                    'push' => $push
                ]
            ];
        } catch (\Throwable $e) {
            error_log('NotificationManager::getNotificationStats error: ' . $e->getMessage());
            return $empty;
        }
    }

    private static function getDefaultProviderForChannel(string $channel): string
    {
        return match ($channel) {
            'email' => 'smtp_mail',
            'sms' => 'msg91_sms',
            'push' => 'fcm_push',
            default => 'whatsapp_cloud',
        };
    }
}

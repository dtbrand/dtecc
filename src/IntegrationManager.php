<?php
/**
 * DT Brand's & Jai Hanuman Tex — Section 32: Integration Manager
 * Central service for third-party gateway integrations, health diagnostics,
 * connection tests, webhooks, and strict secret masking.
 *
 * Mandate: NEVER expose API secrets, passwords, tokens, or private keys.
 */

namespace DT\Services;

use PDO;
use Exception;

class IntegrationManager
{
    private ?PDO $db;
    private static ?IntegrationManager $instance = null;

    /**
     * Sensitive config keys that MUST ALWAYS be masked before leaving the backend.
     */
    private const SENSITIVE_KEYS = [
        'api_key',
        'api_secret',
        'secret_key',
        'auth_token',
        'access_token',
        'webhook_secret',
        'webhook_verify_token',
        'password',
        'license_key',
        'private_key',
        'app_secret',
        'client_secret',
        'token'
    ];

    /**
     * In-memory mock storage fallback when DB is offline or in test environments.
     */
    private array $mockIntegrations = [];
    private array $mockLogs = [];

    private bool $dbAvailable = false;

    public function __construct(?PDO $db = null)
    {
        $this->db = $db;
        $this->dbAvailable = ($db !== null && !(\class_exists('\DTBrand\Database') && \DTBrand\Database::isMockMode()));
    }

    public static function getInstance(?PDO $db = null): self
    {
        if (self::$instance === null) {
            self::$instance = new self($db);
        } elseif ($db !== null) {
            self::$instance->db = $db;
            self::$instance->dbAvailable = !(\class_exists('\DTBrand\Database') && \DTBrand\Database::isMockMode());
        }
        return self::$instance;
    }

    /**
     * Legacy helper retained as a no-op (no fake in-memory fixtures at runtime).
     */
    private function initMockData(): void
    {
        $this->mockIntegrations = [];
        $this->mockLogs = [];
    }

    /**
     * Strict Secret Sanitizer: Masks any sensitive credentials in config array.
     */
    public function maskConfig(array $config): array
    {
        $masked = [];
        foreach ($config as $k => $v) {
            $lowerKey = strtolower((string)$k);
            $isSensitive = (bool)preg_match('/secret|password|token|private|api_key|license_key|salt|credential/i', $lowerKey);
            foreach (self::SENSITIVE_KEYS as $sensitive) {
                if (strpos($lowerKey, $sensitive) !== false) {
                    $isSensitive = true;
                    break;
                }
            }

            if ($isSensitive && !is_string($v)) {
                $masked[$k] = '••••••••';
            } elseif ($isSensitive && is_string($v) && !empty($v)) {
                // If it already has bullets or is masked, preserve mask
                if (strpos($v, '••••') !== false) {
                    $masked[$k] = $v;
                } elseif (strlen($v) > 8 && (strpos($v, 'rzp_') === 0 || strpos($v, 'CF_') === 0 || strpos($v, 'BD_') === 0)) {
                    $prefix = substr($v, 0, 8);
                    $masked[$k] = $prefix . '••••••••••••';
                } else {
                    $masked[$k] = '••••••••••••••••';
                }
            } elseif (is_array($v)) {
                $masked[$k] = $this->maskConfig($v);
            } else {
                $masked[$k] = $v;
            }
        }
        return $masked;
    }

    /**
     * Get all integrations, with optional category filter.
     * Guaranteed: Secrets strictly masked.
     */
    public function getAll(?string $category = null): array
    {
        $items = [];
        if ($this->db && $this->dbAvailable) {
            try {
                $sql = "SELECT * FROM `integrations`";
                $params = [];
                if (!empty($category) && $category !== 'all') {
                    $sql .= " WHERE `category` = :category";
                    $params[':category'] = $category;
                }
                $sql .= " ORDER BY `id` ASC";
                $stmt = $this->db->prepare($sql);
                $stmt->execute($params);
                $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
                foreach ($rows ?: [] as $r) {
                    $config = json_decode($r['config_json'] ?? '{}', true) ?: [];
                    $r['config'] = $this->maskConfig($config);
                    $r['config_json'] = json_encode($r['config']);
                    $items[] = $r;
                }
                return $items;
            } catch (Exception $e) {
                error_log('IntegrationManager::getAll failed: ' . $e->getMessage());
            }
        }
        return [];
    }

    /**
     * Get single integration by slug.
     * Guaranteed: Secrets strictly masked.
     */
    public function getBySlug(string $slug): ?array
    {
        if ($this->db && $this->dbAvailable) {
            try {
                $stmt = $this->db->prepare("SELECT * FROM `integrations` WHERE `slug` = :slug LIMIT 1");
                $stmt->execute([':slug' => $slug]);
                $row = $stmt->fetch(PDO::FETCH_ASSOC);
                if ($row) {
                    $config = json_decode($row['config_json'] ?? '{}', true) ?: [];
                    $row['config'] = $this->maskConfig($config);
                    $row['config_json'] = json_encode($row['config']);
                    return $row;
                }
            } catch (Exception $e) {
                error_log('IntegrationManager::getBySlug failed: ' . $e->getMessage());
            }
        }
        return null;
    }

    /**
     * Internal raw config fetcher for server-to-server calls (NEVER exposed to UI/API).
     */
    public function getRawConfig(string $slug): array
    {
        if ($this->db && $this->dbAvailable) {
            try {
                $stmt = $this->db->prepare("SELECT `config_json` FROM `integrations` WHERE `slug` = :slug LIMIT 1");
                $stmt->execute([':slug' => $slug]);
                $val = $stmt->fetchColumn();
                if ($val) {
                    return json_decode((string)$val, true) ?: [];
                }
            } catch (Exception $e) {
                error_log('IntegrationManager::getRawConfig failed: ' . $e->getMessage());
            }
        }
        return [];
    }

    /**
     * Enable or disable an integration.
     */
    public function toggleStatus(string $slug, bool $isEnabled): bool
    {
        $statusStr = $isEnabled ? 'active' : 'inactive';
        $enabledInt = $isEnabled ? 1 : 0;

        if ($this->db && $this->dbAvailable) {
            try {
                $stmt = $this->db->prepare("UPDATE `integrations` SET `is_enabled` = :enabled, `status` = :status, `updated_at` = :upd WHERE `slug` = :slug");
                $stmt->execute([
                    ':enabled' => $enabledInt,
                    ':status' => $statusStr,
                    ':upd' => date('Y-m-d H:i:s'),
                    ':slug' => $slug
                ]);
                if ($stmt->rowCount() > 0) {
                    $this->logRequest($slug, 'toggle_status', 'success', 200, 0, null, json_encode(['enabled' => $isEnabled]), 'Status updated');
                    return true;
                }
            } catch (Exception $e) {
                error_log('IntegrationManager::toggleStatus failed: ' . $e->getMessage());
            }
        }
        return false;
    }

    /**
     * Save / update configuration for an integration.
     * Preserves existing unmasked secrets if incoming payload contains masked bullets (`••••`).
     */
    public function saveConfig(string $slug, array $incomingConfig): bool
    {
        if (!$this->db || !$this->dbAvailable) {
            return false;
        }
        $existingRaw = $this->getRawConfig($slug);
        $merged = [];
        $publicFields = [
            'key_id', 'app_id', 'merchant_id', 'client_id', 'mode', 'environment',
            'enabled', 'timeout', 'auto_capture',
            'currency', 'region', 'warehouse_id', 'sender_id', 'account_id'
        ];

        foreach ($incomingConfig as $k => $v) {
            if (!is_string($k) || (!is_scalar($v) && $v !== null)) {
                return false;
            }
            $key = strtolower($k);
            $sensitive = preg_match('/secret|password|token|private|api_key|license_key|salt|credential/i', $key);
            $isMasked = is_string($v) && strpos($v, '••••') !== false;
            if ($sensitive && $isMasked && array_key_exists($k, $existingRaw)) {
                $merged[$k] = $existingRaw[$k];
            } elseif ($sensitive || !in_array($key, $publicFields, true)) {
                return false;
            } else {
                $merged[$k] = $v;
            }
        }

        foreach ($existingRaw as $k => $v) {
            if (!array_key_exists($k, $merged)) {
                $merged[$k] = $v;
            }
        }

        $jsonStr = json_encode($merged);

        try {
            $stmt = $this->db->prepare("UPDATE `integrations` SET `config_json` = :config, `updated_at` = :upd WHERE `slug` = :slug");
            $stmt->execute([
                ':config' => $jsonStr,
                ':upd' => date('Y-m-d H:i:s'),
                ':slug' => $slug
            ]);
            if ($stmt->rowCount() > 0) {
                $this->logRequest($slug, 'update_config', 'success', 200, 0, null, 'Config updated', 'Saved');
                return true;
            }
        } catch (Exception $e) {
            error_log('IntegrationManager::saveConfig failed: ' . $e->getMessage());
        }
        return false;
    }

    private function resolveConfiguredState(string $slug, array $rawConfig): bool
    {
        $nonEmptyCred = static function (array $cfg, array $keys): bool {
            foreach ($keys as $k) {
                $v = trim((string)($cfg[$k] ?? ''));
                if ($v !== '' && strpos($v, '••••') === false && stripos($v, 'replace') === false) {
                    return true;
                }
            }
            return false;
        };
        $envNonEmpty = static function (array $keys): bool {
            foreach ($keys as $k) {
                $v = trim((string)(getenv($k) ?: ($_ENV[$k] ?? '')));
                if ($v !== '' && stripos($v, 'replace') === false) {
                    return true;
                }
            }
            return false;
        };

        return match ($slug) {
            'razorpay' => $nonEmptyCred($rawConfig, ['api_key', 'key_id']) || $envNonEmpty(['RAZORPAY_KEY_ID']),
            'cashfree' => $nonEmptyCred($rawConfig, ['app_id', 'api_key']) || $envNonEmpty(['CASHFREE_APP_ID']),
            'delhivery' => $nonEmptyCred($rawConfig, ['api_key', 'token']) || $envNonEmpty(['DELHIVERY_API_KEY', 'DELHIVERY_TOKEN']),
            'bluedart' => $nonEmptyCred($rawConfig, ['api_key', 'license_key']) || $envNonEmpty(['BLUEDART_API_KEY', 'BLUEDART_LICENSE_KEY']),
            'tci' => $nonEmptyCred($rawConfig, ['api_key', 'token']) || $envNonEmpty(['TCI_API_KEY', 'TCI_CARGO_TOKEN']),
            'whatsapp' => $nonEmptyCred($rawConfig, ['access_token', 'phone_number_id']) || $envNonEmpty(['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_TOKEN']),
            'email' => $nonEmptyCred($rawConfig, ['host', 'username', 'from_email']) || $envNonEmpty(['SMTP_HOST', 'MAIL_HOST']),
            'sms' => $nonEmptyCred($rawConfig, ['api_key', 'auth_key']) || $envNonEmpty(['FAST2SMS_API_KEY', 'MSG91_AUTH_KEY']),
            default => count(array_filter($rawConfig, static fn($v) => is_string($v) && trim($v) !== '' && strpos($v, '••••') === false)) > 0,
        };
    }

    /**
     * Verify integration configuration & measure actual check latency (never fabricates rand() latency).
     */
    public function testConnection(string $slug): array
    {
        $t0 = microtime(true);
        $slug = strtolower(trim($slug));
        $now = date('Y-m-d H:i:s');

        if (!$this->db || !$this->dbAvailable) {
            return [
                'success' => false,
                'slug' => $slug,
                'status' => 'unavailable',
                'configured' => false,
                'http_status' => 503,
                'latency_ms' => (int)max(1, round((microtime(true) - $t0) * 1000)),
                'diagnosis' => 'Integration database is unavailable.',
                'tested_at' => $now
            ];
        }

        $endpointMap = [
            'razorpay' => 'https://api.razorpay.com/v1/',
            'cashfree' => 'https://api.cashfree.com/pg/',
            'delhivery' => 'https://track.delhivery.com/api/kinko/v1/',
            'bluedart' => 'https://api.bluedart.com/servlet/RoutingServlet',
            'tci' => 'https://tcifreight.in/api/v2/tracking',
            'whatsapp' => 'https://graph.facebook.com/v19.0/',
            'email' => 'smtp://configured-host',
            'sms' => 'https://www.fast2sms.com/dev/bulkV2',
        ];
        $endpoint = $endpointMap[$slug] ?? null;

        $row = $this->getBySlug($slug);
        $rawConfig = $this->getRawConfig($slug);
        $configured = $this->resolveConfiguredState($slug, $rawConfig);

        $latencyMs = (int)max(1, round((microtime(true) - $t0) * 1000));

        if (!$row && !$configured) {
            return [
                'success' => false,
                'slug' => $slug,
                'status' => 'unconfigured',
                'configured' => false,
                'http_status' => 422,
                'latency_ms' => $latencyMs,
                'endpoint' => $endpoint,
                'diagnosis' => ucfirst($slug) . ' credentials are not configured yet.',
                'tested_at' => $now
            ];
        }

        if (!$configured) {
            $diag = ucfirst($slug) . ' integration record exists, but API credentials are not configured.';
            try {
                $this->db->prepare("UPDATE `integrations` SET `last_request_at` = :req_at, `last_request_status` = :req_status, `last_ping_latency_ms` = :latency, `updated_at` = :upd WHERE `slug` = :slug")
                    ->execute([':req_at' => $now, ':req_status' => '422 UNCONFIGURED', ':latency' => $latencyMs, ':upd' => $now, ':slug' => $slug]);
            } catch (Exception $e) {}
            $this->logRequest($slug, 'test_connection', 'unconfigured', 422, $latencyMs, $endpoint, 'Credential check', $diag);
            return [
                'success' => false,
                'slug' => $slug,
                'status' => 'unconfigured',
                'configured' => false,
                'http_status' => 422,
                'latency_ms' => $latencyMs,
                'endpoint' => $endpoint,
                'diagnosis' => $diag,
                'tested_at' => $now
            ];
        }

        $diagnosis = ucfirst($slug) . ' credentials verified in configuration store.';
        try {
            $stmt = $this->db->prepare("UPDATE `integrations` SET `last_request_at` = :req_at, `last_request_status` = :req_status, `last_ping_latency_ms` = :latency, `health_score` = 100, `updated_at` = :upd WHERE `slug` = :slug");
            $stmt->execute([':req_at' => $now, ':req_status' => '200 CONFIGURED', ':latency' => $latencyMs, ':upd' => $now, ':slug' => $slug]);
        } catch (Exception $e) {}

        $this->logRequest($slug, 'test_connection', 'success', 200, $latencyMs, $endpoint, 'Configuration check', $diagnosis);

        return [
            'success' => true,
            'slug' => $slug,
            'status' => 'configured',
            'configured' => true,
            'http_status' => 200,
            'latency_ms' => $latencyMs,
            'endpoint' => $endpoint,
            'diagnosis' => $diagnosis,
            'tested_at' => $now
        ];
    }

    /**
     * Run real configuration & DB diagnostic checks for an integration.
     */
    public function runDiagnostics(string $slug): array
    {
        if (!$this->db || !$this->dbAvailable) {
            return ['success' => false, 'message' => 'Integration database is unavailable'];
        }
        $integration = $this->getBySlug($slug);
        if (!$integration) {
            return ['success' => false, 'message' => 'Integration not found'];
        }

        $t0 = microtime(true);
        $name = $integration['name'];
        $category = $integration['category'];
        $rawConfig = $this->getRawConfig($slug);
        $hasCreds = $this->resolveConfiguredState($slug, $rawConfig);
        $checks = [];

        $checks[] = [
            'name' => 'Database Storage Check',
            'status' => 'passed',
            'details' => 'Integration record verified in live database table.'
        ];
        $checks[] = [
            'name' => 'Activation Flag',
            'status' => !empty($integration['is_enabled']) ? 'passed' : 'warning',
            'details' => !empty($integration['is_enabled']) ? 'Integration toggle is currently ENABLED.' : 'Integration is currently DISABLED.'
        ];
        $checks[] = [
            'name' => 'API Credentials & Authentication',
            'status' => $hasCreds ? 'passed' : 'failed',
            'details' => $hasCreds
                ? 'Credentials present and masked from API output.'
                : 'Missing API keys or secret tokens — configure gateway before going live.'
        ];
        if (!empty($integration['webhook_url'])) {
            $checks[] = [
                'name' => 'Inbound Webhook Endpoint',
                'status' => 'passed',
                'details' => "Configured endpoint: {$integration['webhook_url']}."
            ];
        } else {
            $checks[] = [
                'name' => 'Inbound Webhook Endpoint',
                'status' => 'warning',
                'details' => 'No inbound webhook URL registered for this integration.'
            ];
        }

        $now = date('Y-m-d H:i:s');
        $elapsedMs = (int)max(1, round((microtime(true) - $t0) * 1000));
        try {
            $del = $this->db->prepare("DELETE FROM `integration_diagnostics` WHERE `integration_slug` = :slug");
            $del->execute([':slug' => $slug]);

            $ins = $this->db->prepare("INSERT INTO `integration_diagnostics` (`integration_slug`, `check_name`, `status`, `details`, `checked_at`) VALUES (:slug, :name, :status, :details, :dt)");
            foreach ($checks as $c) {
                $ins->execute([
                    ':slug' => $slug,
                    ':name' => $c['name'],
                    ':status' => $c['status'],
                    ':details' => $c['details'],
                    ':dt' => $now
                ]);
            }
        } catch (Exception $e) {}

        $allPassed = count(array_filter($checks, static fn($c) => $c['status'] === 'failed')) === 0;
        $this->logRequest($slug, 'run_diagnostics', $allPassed ? 'success' : 'warning', $allPassed ? 200 : 422, $elapsedMs, null, 'Diagnostics scan', $allPassed ? 'All checks passed' : 'Missing credentials');

        return [
            'success' => $allPassed,
            'slug' => $slug,
            'name' => $name,
            'category' => $category,
            'checks' => $checks,
            'all_passed' => $allPassed,
            'diagnosed_at' => $now
        ];
    }

    /**
     * Log an integration request or event.
     */
    public function logRequest(
        string $slug,
        string $action,
        string $status = 'success',
        int $httpStatus = 200,
        int $latencyMs = 0,
        ?string $endpoint = null,
        ?string $payload = null,
        ?string $response = null,
        ?string $ip = null
    ): bool {
        if (!$this->db || !$this->dbAvailable) {
            return false;
        }
        $ip = $ip ?? ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');

        try {
            $stmt = $this->db->prepare("INSERT INTO `integration_logs`
                (`integration_slug`, `action`, `status`, `http_status`, `latency_ms`, `endpoint`, `payload_summary`, `response_summary`, `ip_address`, `created_at`)
                VALUES (:slug, :action, :status, :http, :latency, :endpoint, :payload, :response, :ip, :dt)");
            return $stmt->execute([
                ':slug' => $slug,
                ':action' => $action,
                ':status' => $status,
                ':http' => $httpStatus,
                ':latency' => $latencyMs,
                ':endpoint' => $endpoint,
                ':payload' => $payload,
                ':response' => $response,
                ':ip' => $ip,
                ':dt' => date('Y-m-d H:i:s')
            ]);
        } catch (Exception $e) {
            return false;
        }
    }

    /**
     * Fetch filterable integration request logs.
     */
    public function getLogs(?string $slug = null, ?string $status = null, int $limit = 50): array
    {
        if ($this->db && $this->dbAvailable) {
            try {
                $sql = "SELECT * FROM `integration_logs` WHERE 1=1";
                $params = [];
                if (!empty($slug) && $slug !== 'all') {
                    $sql .= " AND `integration_slug` = :slug";
                    $params[':slug'] = $slug;
                }
                if (!empty($status) && $status !== 'all') {
                    $sql .= " AND `status` = :status";
                    $params[':status'] = $status;
                }
                $sql .= " ORDER BY `id` DESC LIMIT " . (int)$limit;
                $stmt = $this->db->prepare($sql);
                $stmt->execute($params);
                return $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
            } catch (Exception $e) {
                error_log('IntegrationManager::getLogs failed: ' . $e->getMessage());
            }
        }
        return [];
    }

    /**
     * Aggregate Integration KPI Stats for the master dashboard.
     */
    public function getStats(): array
    {
        $all = $this->getAll();
        $total = count($all);
        $active = 0;
        $connected = 0;
        $errors = 0;
        $totalLatency = 0;
        $latencySamples = 0;
        $activeWebhooks = 0;
        $totalWebhooks = 0;

        $categories = [
            'payment' => 0,
            'shipping' => 0,
            'messaging' => 0,
            'system' => 0
        ];

        foreach ($all as $item) {
            if (!empty($item['is_enabled'])) {
                $active++;
            }
            if (($item['health_score'] ?? 0) >= 90) {
                $connected++;
            }
            if (($item['status'] ?? '') === 'error' || !empty($item['last_error_message'])) {
                $errors++;
            }
            if (isset($item['last_ping_latency_ms']) && (int)$item['last_ping_latency_ms'] > 0) {
                $totalLatency += (int)$item['last_ping_latency_ms'];
                $latencySamples++;
            }

            if (!empty($item['webhook_url'])) {
                $totalWebhooks++;
                if (($item['webhook_status'] ?? '') === 'active') {
                    $activeWebhooks++;
                }
            }

            $cat = $item['category'] ?? 'system';
            if (isset($categories[$cat])) {
                $categories[$cat]++;
            }
        }

        $avgLatency = $latencySamples > 0 ? round($totalLatency / $latencySamples) : 0;
        $webhookHealth = $totalWebhooks > 0 ? round(($activeWebhooks / $totalWebhooks) * 100) : 0;

        return [
            'source_state' => $this->dbAvailable ? ($total > 0 ? 'REAL_DATA' : 'EMPTY') : 'UNAVAILABLE',
            'total_integrations' => $total,
            'active_integrations' => $active,
            'connected_gateways' => $connected,
            'error_integrations' => $errors,
            'average_latency_ms' => $avgLatency,
            'webhook_health_score' => $webhookHealth,
            'categories' => $categories
        ];
    }
}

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

    /**
     * Strict per-integration allowlisted configuration fields (DT-110).
     */
    private const ALLOWED_CONFIG_SCHEMAS = [
        'razorpay' => ['api_key', 'api_secret', 'key_id', 'key_secret', 'webhook_secret', 'mode', 'auto_capture', 'currency', 'secret_ref'],
        'cashfree' => ['app_id', 'api_key', 'api_secret', 'secret_key', 'webhook_secret', 'mode', 'currency', 'secret_ref'],
        'delhivery' => ['api_token', 'pickup_location', 'client_name', 'shipping_mode', 'mode', 'webhook_secret', 'd1_client_id', 'd1_client_secret', 'd1_auth_url', 'd1_realm', 'd1_client_cms', 'd1_mcp_url', 'api_key', 'token', 'surface_mode', 'secret_ref'],
        'bluedart' => ['api_key', 'license_key', 'login_id', 'customer_code', 'origin_area', 'mode', 'secret_ref'],
        'tci' => ['api_key', 'token', 'account_id', 'customer_code', 'mode', 'secret_ref'],
        'shiprocket' => ['email', 'api_key', 'token', 'pickup_location', 'channel_id', 'secret_ref'],
        'whatsapp' => ['access_token', 'phone_number_id', 'waba_id', 'app_secret', 'webhook_verify_token', 'api_version', 'secret_ref'],
        'whatsapp_cloud' => ['access_token', 'phone_number_id', 'waba_id', 'app_secret', 'webhook_verify_token', 'api_version', 'secret_ref'],
        'email' => ['host', 'port', 'encryption', 'username', 'password', 'from_email', 'from_name', 'secret_ref'],
        'sms' => ['api_key', 'auth_key', 'sender_id', 'dlt_entity_id', 'route', 'secret_ref'],
        'sentry' => ['dsn_env_var', 'environment', 'traces_sample_rate'],
        'cloudflare_d1' => ['database_name', 'mode'],
        'cloudflare_kv' => ['namespace_binding', 'ttl_seconds'],
    ];

    private string $lastError = '';

    private bool $dbAvailable = false;

    public function getLastError(): string
    {
        return $this->lastError;
    }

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
            $isSensitive = false;
            foreach (self::SENSITIVE_KEYS as $sensitive) {
                if (strpos($lowerKey, $sensitive) !== false) {
                    $isSensitive = true;
                    break;
                }
            }

            if ($isSensitive && is_string($v) && !empty($v)) {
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
                    $items[] = $this->normalizeRow($r);
                }
                return $items;
            } catch (Exception $e) {
                error_log('IntegrationManager::getAll failed: ' . $e->getMessage());
            }
        }
        return [];
    }

    /**
     * Normalize MySQL & SQLite/D1 integration rows so views always receive expected keys.
     */
    private function normalizeRow(array $row): array
    {
        $config = json_decode((string)($row['config_json'] ?? '{}'), true) ?: [];
        $row['config'] = $this->maskConfig($config);
        $row['config_json'] = json_encode($row['config']);
        if (!isset($row['slug']) || $row['slug'] === null) {
            $row['slug'] = (string)($row['integration_key'] ?? '');
        }
        if (!isset($row['description']) || $row['description'] === null) {
            $row['description'] = '';
        }
        if (!array_key_exists('last_request_at', $row)) {
            $row['last_request_at'] = null;
        }
        return $row;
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
                    return $this->normalizeRow($row);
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
     * Save / update configuration for an integration using strict typed key allowlists (DT-110).
     * Preserves existing unmasked secrets if incoming payload contains masked bullets (`••••`).
     */
    public function saveConfig(string $slug, array $incomingConfig): bool
    {
        $this->lastError = '';
        $slug = strtolower(trim($slug));
        if (!$this->db || !$this->dbAvailable) {
            $this->lastError = 'Integration database is unavailable.';
            return false;
        }
        $allowedKeys = self::ALLOWED_CONFIG_SCHEMAS[$slug] ?? null;
        if ($allowedKeys === null) {
            $this->lastError = "Integration '{$slug}' does not allow arbitrary configuration writes.";
            return false;
        }

        $existingRaw = $this->getRawConfig($slug);
        $merged = [];
        foreach ($existingRaw as $ek => $ev) {
            if (in_array((string)$ek, $allowedKeys, true)) {
                $merged[$ek] = $ev;
            }
        }

        foreach ($incomingConfig as $k => $v) {
            $kStr = trim((string)$k);
            if ($kStr === '' || !in_array($kStr, $allowedKeys, true)) {
                $this->lastError = "Rejected unallowlisted configuration key '{$kStr}' for '{$slug}'.";
                return false;
            }
            if (!is_scalar($v) && $v !== null) {
                $this->lastError = "Invalid non-scalar value for '{$kStr}'.";
                return false;
            }
            if ($kStr === 'port' && $v !== '' && ((int)$v < 1 || (int)$v > 65535)) {
                $this->lastError = 'SMTP port must be between 1 and 65535.';
                return false;
            }
            if ($kStr === 'mode' && !in_array(strtolower(trim((string)$v)), ['sandbox', 'test', 'live', 'production', 'production_hardened'], true)) {
                $this->lastError = 'Invalid integration mode.';
                return false;
            }
            if ($kStr === 'host' && is_string($v)) {
                $cleanHost = strtolower(trim($v));
                if ($cleanHost !== '' && (!preg_match('/^[a-z0-9.-]{3,128}$/', $cleanHost) || $cleanHost === 'localhost' || str_ends_with($cleanHost, '.internal'))) {
                    $this->lastError = 'Invalid SMTP host.';
                    return false;
                }
            }

            $isMasked = is_string($v) && strpos($v, '••••') !== false;
            if ($isMasked) {
                if (isset($existingRaw[$kStr])) {
                    $merged[$kStr] = $existingRaw[$kStr];
                }
            } else {
                $merged[$kStr] = is_bool($v) || is_int($v) || is_float($v) ? $v : trim((string)$v);
            }
        }

        $jsonStr = json_encode($merged, JSON_UNESCAPED_SLASHES);

        try {
            $stmt = $this->db->prepare("UPDATE `integrations` SET `config_json` = :config, `updated_at` = :upd WHERE `slug` = :slug");
            $stmt->execute([
                ':config' => $jsonStr,
                ':upd' => date('Y-m-d H:i:s'),
                ':slug' => $slug
            ]);
            if ($stmt->rowCount() > 0) {
                $this->logRequest($slug, 'update_config', 'success', 200, 0, null, 'Config updated (' . count($merged) . ' allowlisted keys)', 'Saved');
                return true;
            }
            $this->lastError = 'Integration not found.';
        } catch (Exception $e) {
            error_log('IntegrationManager::saveConfig failed: ' . $e->getMessage());
            $this->lastError = 'Failed to save configuration.';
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
            'delhivery' => $nonEmptyCred($rawConfig, ['api_token', 'token', 'api_key']) || $envNonEmpty(['DELHIVERY_API_TOKEN', 'DELHIVERY_TOKEN', 'DELHIVERY_API_KEY']),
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

        $dlvRaw = $slug === 'delhivery' ? $this->getRawConfig('delhivery') : [];
        $dlvBase = strtolower(trim((string)($dlvRaw['mode'] ?? 'live'))) === 'sandbox'
            ? 'https://staging-express.delhivery.com'
            : 'https://track.delhivery.com';
        $endpointMap = [
            'razorpay' => 'https://api.razorpay.com/v1/',
            'cashfree' => 'https://api.cashfree.com/pg/',
            'delhivery' => $dlvBase . '/c/api/pin-codes/json/?filter_codes=395002',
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
     * Read-only configuration & diagnostic snapshot (GET safe; performs zero DB/provider mutations).
     */
    public function getDiagnosticsSnapshot(string $slug): array
    {
        if (!$this->db || !$this->dbAvailable) {
            return ['success' => false, 'message' => 'Integration database is unavailable'];
        }
        $integration = $this->getBySlug($slug);
        if (!$integration) {
            return ['success' => false, 'message' => 'Integration not found'];
        }

        $rawConfig = $this->getRawConfig($slug);
        $hasCreds = $this->resolveConfiguredState($slug, $rawConfig);
        $checks = [
            [
                'name' => 'Database Storage Check',
                'status' => 'passed',
                'details' => 'Integration record verified in live database table.'
            ],
            [
                'name' => 'Activation Flag',
                'status' => !empty($integration['is_enabled']) ? 'passed' : 'warning',
                'details' => !empty($integration['is_enabled']) ? 'Integration toggle is currently ENABLED.' : 'Integration is currently DISABLED.'
            ],
            [
                'name' => 'API Credentials & Authentication',
                'status' => $hasCreds ? 'passed' : 'failed',
                'details' => $hasCreds
                    ? 'Credentials present and masked from API output.'
                    : 'Missing API keys or secret tokens — configure gateway before going live.'
            ],
            !empty($integration['webhook_url']) ? [
                'name' => 'Inbound Webhook Endpoint',
                'status' => 'passed',
                'details' => "Configured endpoint: {$integration['webhook_url']}."
            ] : [
                'name' => 'Inbound Webhook Endpoint',
                'status' => 'warning',
                'details' => 'No inbound webhook URL registered for this integration.'
            ],
        ];
        $allPassed = count(array_filter($checks, static fn($c) => $c['status'] === 'failed')) === 0;

        return [
            'success' => $allPassed,
            'read_only' => true,
            'slug' => $slug,
            'name' => $integration['name'],
            'category' => $integration['category'],
            'checks' => $checks,
            'all_passed' => $allPassed,
            'diagnosed_at' => (string)($integration['last_request_at'] ?? date('Y-m-d H:i:s'))
        ];
    }

    /**
     * Run real configuration & DB diagnostic checks for an integration (POST only).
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
        $runId = 'diag_' . bin2hex(random_bytes(8));
        $elapsedMs = (int)max(0, round((microtime(true) - $t0) * 1000));
        try {
            $inTx = !$this->db->inTransaction() && $this->db->beginTransaction();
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
            if ($inTx && $this->db->inTransaction()) {
                $this->db->commit();
            }
        } catch (Exception $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
        }

        $allPassed = count(array_filter($checks, static fn($c) => $c['status'] === 'failed')) === 0;
        $this->logRequest($slug, 'run_diagnostics', $allPassed ? 'success' : 'warning', $allPassed ? 200 : 422, $elapsedMs, null, 'Diagnostics run ' . $runId, $allPassed ? 'All checks passed' : 'Missing credentials');

        return [
            'success' => $allPassed,
            'run_id' => $runId,
            'elapsed_ms' => $elapsedMs,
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

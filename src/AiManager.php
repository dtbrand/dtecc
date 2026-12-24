<?php
declare(strict_types=1);

namespace DTBrand;

require_once __DIR__ . '/Database.php';
require_once __DIR__ . '/Auth.php';
require_once __DIR__ . '/ProductCatalog.php';
require_once __DIR__ . '/ReportManager.php';
require_once __DIR__ . '/AuditManager.php';

use PDO;

/**
 * AiManager — Multi-Provider AI Command Center, Role-Scoped Help & Copy Engine
 * DT Brand's & Jai Hanuman Tex (U9 / AI-01..AI-12 & DT-051)
 */
class AiManager
{
    private static ?self $instance = null;
    private ?PDO $pdo = null;

    private const NVIDIA_AUTO_MODELS = [
        'meta/llama-3.3-70b-instruct',
        'nvidia/llama-3.1-nemotron-70b-instruct',
        'meta/llama-3.1-70b-instruct',
        'qwen/qwen2.5-72b-instruct',
        'google/gemma-2-27b-it',
        'mistralai/mixtral-8x22b-instruct-v0.1',
        'meta/llama-3.1-8b-instruct',
    ];

    private const PROVIDER_ALLOWLIST = [
        'nvidia' => [
            'base_url' => 'https://integrate.api.nvidia.com/v1',
            'env_vars' => ['NVIDIA_API_KEY'],
            'default_model' => 'auto',
            'display_name' => 'NVIDIA NIM API (All Models Auto)',
        ],
        'openai' => [
            'base_url' => 'https://api.openai.com/v1',
            'env_vars' => ['OPENAI_API_KEY'],
            'default_model' => 'gpt-4o-mini',
            'display_name' => 'OpenAI API',
        ],
        'gemini' => [
            'base_url' => 'https://generativelanguage.googleapis.com/v1beta',
            'env_vars' => ['GEMINI_API_KEY'],
            'default_model' => 'gemini-2.5-flash',
            'display_name' => 'Google Gemini API',
        ],
        'anthropic' => [
            'base_url' => 'https://api.anthropic.com/v1',
            'env_vars' => ['ANTHROPIC_API_KEY'],
            'default_model' => 'claude-3-5-sonnet-latest',
            'display_name' => 'Anthropic Claude API',
        ],
        'groq' => [
            'base_url' => 'https://api.groq.com/openai/v1',
            'env_vars' => ['GROQ_API_KEY'],
            'default_model' => 'llama-3.3-70b-versatile',
            'display_name' => 'Groq Fast Inference API',
        ],
        'openrouter' => [
            'base_url' => 'https://openrouter.ai/api/v1',
            'env_vars' => ['OPENROUTER_API_KEY'],
            'default_model' => 'meta-llama/llama-3.3-70b-instruct',
            'display_name' => 'OpenRouter API',
        ],
        'deepseek' => [
            'base_url' => 'https://api.deepseek.com/v1',
            'env_vars' => ['DEEPSEEK_API_KEY'],
            'default_model' => 'deepseek-chat',
            'display_name' => 'DeepSeek API',
        ],
    ];

    private function __construct(?PDO $pdo = null)
    {
        $this->pdo = $pdo ?? Database::getConnection();
    }

    public static function getInstance(?PDO $pdo = null): self
    {
        if (self::$instance === null || $pdo !== null) {
            self::$instance = new self($pdo);
        }
        return self::$instance;
    }

    public static function resetInstance(): void
    {
        self::$instance = null;
    }

    private function dbReady(): bool
    {
        return $this->pdo !== null && !Database::isMockMode();
    }

    private function isSqlite(): bool
    {
        if (!$this->pdo) {
            return false;
        }
        return strtolower((string)$this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME)) === 'sqlite';
    }

    private function tableExists(string $table): bool
    {
        if (!$this->dbReady()) {
            return false;
        }
        try {
            if ($this->isSqlite()) {
                $st = $this->pdo->prepare("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?");
                $st->execute([$table]);
                return (int)$st->fetchColumn() > 0;
            }
            $st = $this->pdo->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?');
            $st->execute([$table]);
            return (int)$st->fetchColumn() > 0;
        } catch (\Throwable $e) {
            return false;
        }
    }

    public static function maskSecret(string $val): string
    {
        $t = trim($val);
        if ($t === '') {
            return '';
        }
        if (str_contains($t, '••••')) {
            return $t;
        }
        $len = strlen($t);
        if ($len <= 4) {
            return str_repeat('•', $len);
        }
        return substr($t, 0, min(4, max(0, $len - 4))) . '••••' . substr($t, -4);
    }

    public function isKillSwitchActive(): bool
    {
        if (!$this->dbReady() || !$this->tableExists('settings')) {
            return false;
        }
        try {
            $cols = [];
            if ($this->isSqlite()) {
                $rows = $this->pdo->query('PRAGMA table_info(settings)')->fetchAll(PDO::FETCH_ASSOC);
                foreach ($rows as $r) {
                    $cols[] = (string)($r['name'] ?? '');
                }
            } else {
                $rows = $this->pdo->query('SHOW COLUMNS FROM settings')->fetchAll(PDO::FETCH_ASSOC);
                foreach ($rows as $r) {
                    $cols[] = (string)($r['Field'] ?? '');
                }
            }
            $valCol = in_array('value', $cols, true) ? '`value`' : 'setting_value';
            $keyCol = in_array('key_name', $cols, true) ? '`key_name`' : 'setting_key';
            $st = $this->pdo->prepare("SELECT {$valCol} FROM settings WHERE {$keyCol} = 'ai_kill_switch' LIMIT 1");
            $st->execute();
            $v = strtolower(trim((string)$st->fetchColumn()));
            return in_array($v, ['1', 'true', 'yes', 'on'], true);
        } catch (\Throwable $e) {
            return false;
        }
    }

    public function setKillSwitch(bool $active, ?int $adminId = null): array
    {
        if (!$this->dbReady() || !$this->tableExists('settings')) {
            return ['success' => false, 'status' => 'unavailable', 'message' => 'Settings table unavailable.'];
        }
        $now = date('Y-m-d H:i:s');
        $val = $active ? '1' : '0';
        try {
            $cols = [];
            if ($this->isSqlite()) {
                $rows = $this->pdo->query('PRAGMA table_info(settings)')->fetchAll(PDO::FETCH_ASSOC);
                foreach ($rows as $r) {
                    $cols[] = (string)($r['name'] ?? '');
                }
            } else {
                $rows = $this->pdo->query('SHOW COLUMNS FROM settings')->fetchAll(PDO::FETCH_ASSOC);
                foreach ($rows as $r) {
                    $cols[] = (string)($r['Field'] ?? '');
                }
            }
            $keyCol = in_array('key_name', $cols, true) ? 'key_name' : 'setting_key';
            $valCol = in_array('value', $cols, true) ? 'value' : 'setting_value';
            $hasUpdatedAt = in_array('updated_at', $cols, true);
            $hasValueText = in_array('value_text', $cols, true);
            $st = $this->pdo->prepare("SELECT COUNT(*) FROM settings WHERE {$keyCol} = 'ai_kill_switch'");
            $st->execute();
            if ((int)$st->fetchColumn() > 0) {
                $setParts = ["{$valCol} = ?"];
                $params = [$val];
                if ($hasValueText) {
                    $setParts[] = 'value_text = ?';
                    $params[] = $val;
                }
                if ($hasUpdatedAt) {
                    $setParts[] = 'updated_at = ?';
                    $params[] = $now;
                }
                $upd = $this->pdo->prepare('UPDATE settings SET ' . implode(', ', $setParts) . " WHERE {$keyCol} = 'ai_kill_switch'");
                $upd->execute($params);
            } else {
                $insCols = [$keyCol, $valCol];
                $insVals = ['ai_kill_switch', $val];
                if ($hasValueText) {
                    $insCols[] = 'value_text';
                    $insVals[] = $val;
                }
                if ($hasUpdatedAt) {
                    $insCols[] = 'updated_at';
                    $insVals[] = $now;
                }
                $placeholders = implode(', ', array_fill(0, count($insCols), '?'));
                $ins = $this->pdo->prepare('INSERT INTO settings (' . implode(', ', $insCols) . ") VALUES ({$placeholders})");
                $ins->execute($insVals);
            }
            try {
                AuditManager::getInstance()->log([
                    'category' => 'ai',
                    'action' => 'ai_kill_switch',
                    'entity_type' => 'settings',
                    'entity_id' => 'ai_kill_switch',
                    'new_value' => $val,
                    'admin_id' => $adminId,
                    'status' => 'success',
                ]);
            } catch (\Throwable $e) {
            }
            return ['success' => true, 'ai_kill_switch' => $active, 'message' => $active ? 'Emergency AI kill switch activated.' : 'AI kill switch cleared.'];
        } catch (\Throwable $e) {
            return ['success' => false, 'message' => 'Failed to update AI kill switch.'];
        }
    }

    /**
     * Resolve effective API key (allowlisted ENV var first, then sealed config_json) without exposing plaintext.
     */
    private function resolveProviderApiKey(array $row): string
    {
        $provKey = preg_replace('/[^a-z0-9_-]/', '', strtolower(trim((string)($row['provider_key'] ?? ''))));
        $allowedEnv = self::PROVIDER_ALLOWLIST[$provKey]['env_vars'] ?? [];
        $envName = trim((string)($row['api_key_env_var'] ?? ''));
        if ($envName !== '' && in_array($envName, $allowedEnv, true)) {
            $envVal = trim((string)(getenv($envName) ?: ($_ENV[$envName] ?? '')));
            if ($envVal !== '' && stripos($envVal, 'replace') === false) {
                return $envVal;
            }
        }
        $cfg = json_decode((string)($row['config_json'] ?? '{}'), true);
        if (is_array($cfg) && !empty($cfg['api_key']) && !str_contains((string)$cfg['api_key'], '••••')) {
            return $this->decryptStoredSecret(trim((string)$cfg['api_key']));
        }
        return '';
    }

    private function secretCipherKey(): ?string
    {
        $raw = (string)(getenv('DT_SECRET_KEY') ?: (getenv('APP_KEY') ?: (getenv('SESSION_SECRET') ?: '')));
        if (strlen($raw) < 16) {
            return null;
        }
        return hash('sha256', 'dt-ai-secret-v1:' . $raw, true);
    }

    private function encryptStoredSecret(string $plain): string
    {
        $plain = trim($plain);
        if ($plain === '' || str_starts_with($plain, 'enc:v1:')) {
            return $plain;
        }
        $key = $this->secretCipherKey();
        if ($key === null || !function_exists('openssl_encrypt')) {
            return $plain;
        }
        $iv = random_bytes(12);
        $tag = '';
        $cipher = openssl_encrypt($plain, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, 'dt-ai-v1', 16);
        if ($cipher === false || $tag === '') {
            return $plain;
        }
        return 'enc:v1:' . base64_encode($iv . $tag . $cipher);
    }

    private function decryptStoredSecret(string $stored): string
    {
        if (!str_starts_with($stored, 'enc:v1:')) {
            return $stored;
        }
        $key = $this->secretCipherKey();
        if ($key === null || !function_exists('openssl_decrypt')) {
            return '';
        }
        $blob = base64_decode(substr($stored, 7), true);
        if (!is_string($blob) || strlen($blob) <= 28) {
            return '';
        }
        $iv = substr($blob, 0, 12);
        $tag = substr($blob, 12, 16);
        $cipher = substr($blob, 28);
        $plain = openssl_decrypt($cipher, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag, 'dt-ai-v1');
        return is_string($plain) ? $plain : '';
    }

    public function getProviders(bool $includeSecrets = false): array
    {
        if (!$this->dbReady() || !$this->tableExists('ai_providers')) {
            return [];
        }
        $rows = $this->pdo->query('SELECT * FROM ai_providers ORDER BY is_default DESC, id ASC')->fetchAll(PDO::FETCH_ASSOC) ?: [];
        $existingKeys = [];
        foreach ($rows as $er) {
            $existingKeys[strtolower((string)($er['provider_key'] ?? ''))] = true;
        }
        $nowSeed = date('Y-m-d H:i:s');
        $seeded = false;
        foreach (self::PROVIDER_ALLOWLIST as $pKey => $spec) {
            if (!isset($existingKeys[$pKey])) {
                try {
                    $insSql = $this->isSqlite()
                        ? "INSERT OR IGNORE INTO ai_providers (provider_key, display_name, base_url, model_id, is_enabled, is_default, config_json, api_key_env_var, daily_budget_usd, max_tokens_per_call, last_status, updated_at) VALUES (?, ?, ?, ?, 0, 0, '{}', ?, 5, 1024, 'unconfigured', ?)"
                        : "INSERT IGNORE INTO ai_providers (provider_key, display_name, base_url, model_id, is_enabled, is_default, config_json, api_key_env_var, daily_budget_usd, max_tokens_per_call, last_status, updated_at) VALUES (?, ?, ?, ?, 0, 0, '{}', ?, 5, 1024, 'unconfigured', ?)";
                    $this->pdo->prepare($insSql)->execute([
                        $pKey,
                        (string)($spec['display_name'] ?? strtoupper($pKey)),
                        (string)($spec['base_url'] ?? ''),
                        (string)($spec['default_model'] ?? ''),
                        (string)($spec['env_vars'][0] ?? ''),
                        $nowSeed,
                    ]);
                    $seeded = true;
                } catch (\Throwable $e) {
                    // Best-effort seed on legacy schemas
                }
            }
        }
        if ($seeded) {
            $rows = $this->pdo->query('SELECT * FROM ai_providers ORDER BY is_default DESC, id ASC')->fetchAll(PDO::FETCH_ASSOC) ?: [];
        }
        foreach ($rows as &$r) {
            $resolvedKey = $this->resolveProviderApiKey($r);
            $cfg = json_decode((string)($r['config_json'] ?? '{}'), true);
            if (!is_array($cfg)) {
                $cfg = [];
            }
            if (!$includeSecrets) {
                $cfg = isset($cfg['api_key']) && $resolvedKey !== ''
                    ? ['api_key' => self::maskSecret($resolvedKey)]
                    : [];
            } elseif ($resolvedKey !== '') {
                $cfg['api_key'] = $resolvedKey;
            }
            $r['config'] = $cfg;
            unset($r['config_json']);
            $r['has_credentials'] = ($resolvedKey !== '');
            $r['masked_key'] = $resolvedKey !== '' ? self::maskSecret($resolvedKey) : '';
            $r['is_enabled'] = (int)($r['is_enabled'] ?? 0) === 1;
            $r['is_default'] = (int)($r['is_default'] ?? 0) === 1;
            $r['budget_currency'] = 'USD';
        }
        return $rows;
    }

    private function isPublicIpAddress(string $ip): bool
    {
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return false;
        }
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
            $long = ip2long($ip);
            if ($long === false) {
                return false;
            }
            $unsigned = (int)sprintf('%u', $long);
            // Block RFC6598 CGNAT (100.64.0.0/10), 0.0.0.0/8, loopback 127.0.0.0/8, link-local 169.254.0.0/16
            if (
                ($unsigned >= 1681915904 && $unsigned <= 1686110207) // 100.64.0.0/10
                || ($unsigned >= 0 && $unsigned <= 16777215)        // 0.0.0.0/8
                || ($unsigned >= 2130706432 && $unsigned <= 2147483647) // 127.0.0.0/8
                || ($unsigned >= 2851995648 && $unsigned <= 2852061183) // 169.254.0.0/16
            ) {
                return false;
            }
        }
        return true;
    }

    private function resolveAndValidateExternalUrl(string $url, string $providerKey = ''): ?array
    {
        $p = parse_url(trim($url));
        if (!$p || !isset($p['scheme'], $p['host'])) {
            return null;
        }
        if (strtolower((string)$p['scheme']) !== 'https') {
            return null;
        }
        if (isset($p['user']) || isset($p['pass']) || isset($p['query']) || isset($p['fragment'])) {
            return null;
        }
        if (isset($p['port']) && (int)$p['port'] !== 443) {
            return null;
        }
        $host = strtolower(trim((string)$p['host']));
        if ($host === '' || $host === 'localhost' || str_ends_with($host, '.local') || str_ends_with($host, '.internal') || filter_var($host, FILTER_VALIDATE_IP)) {
            return null;
        }
        if ($providerKey !== '') {
            $spec = self::PROVIDER_ALLOWLIST[$providerKey] ?? null;
            if (!$spec) {
                return null;
            }
            $expected = rtrim((string)$spec['base_url'], '/');
            if (rtrim(trim($url), '/') !== $expected) {
                return null;
            }
        } else {
            $allowedHosts = array_map(static fn ($s) => strtolower((string)parse_url($s['base_url'], PHP_URL_HOST)), self::PROVIDER_ALLOWLIST);
            if (!in_array($host, $allowedHosts, true)) {
                return null;
            }
        }

        $ips = [];
        if (function_exists('dns_get_record')) {
            $records = @dns_get_record($host, DNS_A | DNS_AAAA);
            if (is_array($records)) {
                foreach ($records as $rec) {
                    $cand = $rec['ip'] ?? ($rec['ipv6'] ?? '');
                    if ($cand !== '') {
                        $ips[] = $cand;
                    }
                }
            }
        }
        if (empty($ips)) {
            $v4List = @gethostbynamel($host);
            if (is_array($v4List)) {
                $ips = $v4List;
            }
        }
        $pinnedIp = '';
        if (!empty($ips)) {
            foreach ($ips as $ip) {
                if (!$this->isPublicIpAddress((string)$ip)) {
                    return null;
                }
                if ($pinnedIp === '') {
                    $pinnedIp = (string)$ip;
                }
            }
        }

        return ['host' => $host, 'ip' => $pinnedIp];
    }

    private function isSafeExternalUrl(string $url, string $providerKey = ''): bool
    {
        return $this->resolveAndValidateExternalUrl($url, $providerKey) !== null;
    }

    public function saveProvider(array $input, ?int $adminId = null): array
    {
        if (!$this->dbReady() || !$this->tableExists('ai_providers')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'AI providers table unavailable.'];
        }
        $key = preg_replace('/[^a-z0-9_-]/', '', strtolower(trim((string)($input['provider_key'] ?? ''))));
        if ($key === '' || !isset(self::PROVIDER_ALLOWLIST[$key])) {
            return ['success' => false, 'status_code' => 400, 'message' => 'Valid allowlisted provider_key is required (nvidia, openai, gemini, anthropic, groq, openrouter, deepseek).'];
        }
        $spec = self::PROVIDER_ALLOWLIST[$key];

        $st = $this->pdo->prepare('SELECT * FROM ai_providers WHERE provider_key = ? LIMIT 1');
        $st->execute([$key]);
        $existing = $st->fetch(PDO::FETCH_ASSOC);

        $displayName = trim((string)($input['display_name'] ?? ($existing['display_name'] ?? strtoupper($key))));
        $expectedUpdatedAt = isset($input['expected_updated_at']) ? trim((string)$input['expected_updated_at']) : '';
        if ($existing && $expectedUpdatedAt !== '' && (string)($existing['updated_at'] ?? '') !== $expectedUpdatedAt) {
            return ['success' => false, 'status_code' => 409, 'error' => 'version_conflict', 'message' => 'Provider configuration changed since loaded.'];
        }
        $baseUrl = rtrim(trim((string)($input['base_url'] ?? ($existing['base_url'] ?: $spec['base_url']))), '/');
        if ($baseUrl === '') {
            $baseUrl = $spec['base_url'];
        }
        if (!$this->isSafeExternalUrl($baseUrl, $key)) {
            return ['success' => false, 'status_code' => 400, 'message' => 'Base URL must match the approved public HTTPS endpoint for ' . $key . '.'];
        }
        $modelId = preg_replace('/[^a-zA-Z0-9._:\/-]/', '', trim((string)($input['model_id'] ?? ($existing['model_id'] ?? ''))));
        $envVar = trim((string)($input['api_key_env_var'] ?? ($existing['api_key_env_var'] ?? '')));
        if ($envVar !== '' && !in_array($envVar, $spec['env_vars'], true)) {
            return ['success' => false, 'status_code' => 400, 'message' => 'Unallowlisted api_key_env_var for ' . $key . '.'];
        }
        $isEnabled = array_key_exists('is_enabled', $input) ? (!empty($input['is_enabled']) ? 1 : 0) : (int)($existing['is_enabled'] ?? 1);
        $isDefault = array_key_exists('is_default', $input) ? (!empty($input['is_default']) ? 1 : 0) : (int)($existing['is_default'] ?? 0);
        if ($isEnabled === 0 && $isDefault === 1) {
            $isDefault = 0;
        }
        if (isset($input['daily_budget_usd']) && !is_numeric($input['daily_budget_usd'])) {
            return ['success' => false, 'status_code' => 400, 'message' => 'daily_budget_usd must be a numeric amount.'];
        }
        $rawBudget = (float)($input['daily_budget_usd'] ?? ($existing['daily_budget_usd'] ?? 5.0));
        if ($rawBudget < 0.0 || $rawBudget > 1000.0) {
            return ['success' => false, 'status_code' => 400, 'message' => 'daily_budget_usd must be between 0 and 1000 USD.'];
        }
        $dailyBudget = $rawBudget;
        $maxTokens = max(64, min(16384, (int)($input['max_tokens_per_call'] ?? ($existing['max_tokens_per_call'] ?? 1024))));

        $oldCfg = json_decode((string)($existing['config_json'] ?? '{}'), true);
        if (!is_array($oldCfg)) {
            $oldCfg = [];
        }
        $cleanCfg = [];
        if (!empty($oldCfg['api_key'])) {
            $cleanCfg['api_key'] = (string)$oldCfg['api_key'];
        }
        $submittedKey = trim((string)($input['api_key'] ?? ''));
        if ($submittedKey !== '' && !str_contains($submittedKey, '••••')) {
            $cleanCfg['api_key'] = $this->encryptStoredSecret($submittedKey);
        } elseif (!empty($input['clear_api_key'])) {
            unset($cleanCfg['api_key']);
        }
        $hasKey = !empty($cleanCfg['api_key']) || ($envVar !== '' && trim((string)getenv($envVar)) !== '');
        $status = $hasKey ? 'configured' : 'unconfigured';
        $now = date('Y-m-d H:i:s');

        $cfgJson = json_encode($cleanCfg, JSON_UNESCAPED_SLASHES);
        try {
            if (!$this->pdo->inTransaction()) {
                $this->pdo->beginTransaction();
            }
            if ($isDefault === 1) {
                $this->pdo->exec('UPDATE ai_providers SET is_default = 0');
            }
            if ($existing) {
                $upd = $this->pdo->prepare('UPDATE ai_providers SET display_name=?, base_url=?, model_id=?, is_enabled=?, is_default=?, config_json=?, api_key_env_var=?, daily_budget_usd=?, max_tokens_per_call=?, last_status=?, updated_at=? WHERE provider_key=?');
                $upd->execute([$displayName, $baseUrl, $modelId, $isEnabled, $isDefault, $cfgJson, $envVar, $dailyBudget, $maxTokens, $status, $now, $key]);
            } else {
                $ins = $this->pdo->prepare('INSERT INTO ai_providers (provider_key, display_name, base_url, model_id, is_enabled, is_default, config_json, api_key_env_var, daily_budget_usd, max_tokens_per_call, last_status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
                $ins->execute([$key, $displayName, $baseUrl, $modelId, $isEnabled, $isDefault, $cfgJson, $envVar, $dailyBudget, $maxTokens, $status, $now]);
            }
            if ($this->pdo->inTransaction()) {
                $this->pdo->commit();
            }
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            return ['success' => false, 'status_code' => 500, 'message' => 'Failed to save AI provider configuration atomically.'];
        }

        try {
            AuditManager::getInstance()->log([
                'category' => 'ai',
                'action' => 'save_provider',
                'entity_type' => 'ai_providers',
                'entity_id' => $key,
                'new_value' => $modelId . ($isEnabled ? ' (enabled)' : ' (disabled)'),
                'admin_id' => $adminId,
                'status' => 'success',
            ]);
        } catch (\Throwable $e) {
        }

        return [
            'success' => true,
            'provider_key' => $key,
            'status' => $status,
            'is_enabled' => $isEnabled === 1,
            'is_default' => $isDefault === 1,
            'daily_budget_usd' => $dailyBudget,
            'budget_currency' => 'USD',
            'has_credentials' => $hasKey,
            'message' => 'AI provider configuration saved cleanly.',
        ];
    }

    public function testProvider(string $providerKey): array
    {
        if (!$this->dbReady() || !$this->tableExists('ai_providers')) {
            return ['success' => false, 'status_code' => 503, 'status' => 'unavailable', 'message' => 'AI providers table unavailable.'];
        }
        $key = preg_replace('/[^a-z0-9_-]/', '', strtolower(trim($providerKey)));
        $st = $this->pdo->prepare('SELECT * FROM ai_providers WHERE provider_key = ? LIMIT 1');
        $st->execute([$key]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return ['success' => false, 'status_code' => 404, 'status' => 'not_found', 'message' => 'Unknown AI provider.'];
        }

        $apiKey = $this->resolveProviderApiKey($row);
        $now = date('Y-m-d H:i:s');
        if ($apiKey === '') {
            $this->pdo->prepare("UPDATE ai_providers SET last_status = 'unconfigured', last_error = ?, last_checked_at = ? WHERE provider_key = ?")
                ->execute(['Missing API key (env var or saved secret)', $now, $key]);
            return ['success' => false, 'status_code' => 422, 'provider_key' => $key, 'status' => 'unconfigured', 'message' => 'Provider credentials are not configured.'];
        }

        $baseUrl = rtrim((string)($row['base_url'] ?? ''), '/');
        $resolvedTarget = $baseUrl !== '' ? $this->resolveAndValidateExternalUrl($baseUrl, $key) : null;
        if ($resolvedTarget === null) {
            return ['success' => false, 'status_code' => 400, 'status' => 'invalid_url', 'message' => 'Invalid HTTPS base URL configured.'];
        }

        $t0 = microtime(true);
        $probeUrl = match ($key) {
            'gemini' => $baseUrl . '/models?pageSize=1&key=' . rawurlencode($apiKey),
            default => $baseUrl . '/models',
        };
        $headers = ['Accept: application/json'];
        if ($key === 'anthropic') {
            $headers[] = 'x-api-key: ' . $apiKey;
            $headers[] = 'anthropic-version: 2023-06-01';
        } elseif ($key !== 'gemini') {
            $headers[] = 'Authorization: Bearer ' . $apiKey;
        }

        $ch = curl_init($probeUrl);
        $curlOpts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_TIMEOUT => 8,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_HTTPHEADER => $headers,
        ];
        if (defined('CURLOPT_PROTOCOLS') && defined('CURLPROTO_HTTPS')) {
            $curlOpts[CURLOPT_PROTOCOLS] = CURLPROTO_HTTPS;
            $curlOpts[CURLOPT_REDIR_PROTOCOLS] = 0;
        }
        if ($resolvedTarget['ip'] !== '') {
            $curlOpts[CURLOPT_RESOLVE] = ["{$resolvedTarget['host']}:443:{$resolvedTarget['ip']}"];
        }
        curl_setopt_array($ch, $curlOpts);
        $resp = curl_exec($ch);
        $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);
        $latencyMs = (int)max(1, round((microtime(true) - $t0) * 1000));

        $ok = ($resp !== false && $httpCode >= 200 && $httpCode < 300);
        $nextStatus = $ok ? 'healthy' : 'error';
        $errMsg = '';
        if (!$ok) {
            if ($curlErr !== '') {
                $errMsg = substr(str_replace($apiKey, '[redacted]', $curlErr), 0, 160);
            } else {
                $detail = '';
                if (is_string($resp) && $resp !== '') {
                    $decErr = json_decode($resp, true);
                    if (is_array($decErr)) {
                        $cand = $decErr['error']['message'] ?? ($decErr['detail'] ?? ($decErr['message'] ?? ($decErr['title'] ?? '')));
                        if (is_string($cand)) {
                            $detail = trim(preg_replace('/\s+/', ' ', str_replace($apiKey, '[redacted]', $cand)));
                        }
                    }
                }
                $errMsg = $detail !== '' ? "HTTP {$httpCode}: " . substr($detail, 0, 160) : "HTTP {$httpCode}";
            }
        }
        $this->pdo->prepare('UPDATE ai_providers SET last_status = ?, last_error = ?, last_checked_at = ? WHERE provider_key = ?')
            ->execute([$nextStatus, $errMsg, $now, $key]);
        $this->logAction([
            'channel' => 'admin',
            'actor_role' => 'admin',
            'provider_key' => $key,
            'model_id' => (string)($row['model_id'] ?? ''),
            'prompt_preview' => "test_provider {$key} -> {$nextStatus}" . ($errMsg !== '' ? " ({$errMsg})" : ''),
            'tool_called' => 'test_provider',
            'action_risk' => 'read',
            'status' => $ok ? 'completed' : 'error',
            'latency_ms' => $latencyMs,
        ]);

        return [
            'success' => $ok,
            'status_code' => $ok ? 200 : 502,
            'provider_key' => $key,
            'status' => $nextStatus,
            'http_code' => $httpCode,
            'latency_ms' => $latencyMs,
            'last_error' => $errMsg,
            'message' => $ok ? "Connected to {$row['display_name']} in {$latencyMs}ms." : "Provider probe failed ({$errMsg}).",
        ];
    }

    public function hasKnowledgeStorage(): bool
    {
        return $this->dbReady() && $this->tableExists('ai_knowledge_docs');
    }

    public function getKnowledgeDocs(?string $roleScope = null): array
    {
        if (!$this->hasKnowledgeStorage()) {
            return [];
        }
        if ($roleScope !== null && $roleScope !== 'admin') {
            $normScope = strtolower(trim($roleScope));
            if ($normScope === '' || $normScope === 'customer') {
                $normScope = 'retail';
            }
            $st = $this->pdo->prepare("SELECT id, doc_key, title, category, role_scope, content, updated_at FROM ai_knowledge_docs WHERE is_active = 1 AND (role_scope = 'all' OR role_scope = ?) ORDER BY id ASC");
            $st->execute([$normScope]);
            return $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        }
        return $this->pdo->query('SELECT * FROM ai_knowledge_docs ORDER BY id DESC')->fetchAll(PDO::FETCH_ASSOC) ?: [];
    }

    public function saveKnowledgeDoc(array $input, ?int $adminId = null): array
    {
        if (!$this->hasKnowledgeStorage()) {
            return ['success' => false, 'status_code' => 503, 'source_state' => 'UNAVAILABLE', 'message' => 'Knowledge docs table unavailable.'];
        }
        $title = trim((string)($input['title'] ?? ''));
        $content = trim((string)($input['content'] ?? ''));
        if ($title === '' || $content === '') {
            return ['success' => false, 'status_code' => 400, 'message' => 'Title and content are required.'];
        }
        $docKey = preg_replace('/[^a-z0-9_-]/', '-', strtolower(trim((string)($input['doc_key'] ?? $title))));
        $docKey = trim($docKey, '-') ?: ('doc-' . time());
        $cat = preg_replace('/[^a-z0-9_-]/', '', strtolower(trim((string)($input['category'] ?? 'faq')))) ?: 'faq';
        $allowedScopes = ['all', 'retail', 'wholesale', 'reseller', 'retailer', 'admin'];
        $rawScopePresent = array_key_exists('role_scope', $input) && trim((string)$input['role_scope']) !== '';
        $scope = $rawScopePresent ? strtolower(trim((string)$input['role_scope'])) : 'admin';
        if (!in_array($scope, $allowedScopes, true)) {
            return [
                'success' => false,
                'status_code' => 400,
                'error' => 'invalid_role_scope',
                'allowed_scopes' => $allowedScopes,
                'message' => "Invalid knowledge role_scope '{$scope}'.",
            ];
        }
        $isActive = isset($input['is_active']) ? (!empty($input['is_active']) ? 1 : 0) : 1;
        $now = date('Y-m-d H:i:s');

        $st = $this->pdo->prepare('SELECT id FROM ai_knowledge_docs WHERE doc_key = ? LIMIT 1');
        $st->execute([$docKey]);
        $exId = $st->fetchColumn();
        if ($exId) {
            $this->pdo->prepare('UPDATE ai_knowledge_docs SET title=?, category=?, role_scope=?, content=?, is_active=?, updated_by=?, updated_at=? WHERE id=?')
                ->execute([$title, $cat, $scope, $content, $isActive, $adminId, $now, (int)$exId]);
        } else {
            $this->pdo->prepare('INSERT INTO ai_knowledge_docs (doc_key, title, category, role_scope, content, is_active, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
                ->execute([$docKey, $title, $cat, $scope, $content, $isActive, $adminId, $now]);
        }
        return ['success' => true, 'doc_key' => $docKey, 'role_scope' => $scope, 'message' => 'Knowledge document saved.'];
    }

    public function deleteKnowledgeDoc(int $id): array
    {
        if (!$this->dbReady() || !$this->tableExists('ai_knowledge_docs')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'Knowledge docs table unavailable.'];
        }
        $st = $this->pdo->prepare('DELETE FROM ai_knowledge_docs WHERE id = ?');
        $st->execute([$id]);
        if ($st->rowCount() <= 0) {
            return ['success' => false, 'status_code' => 404, 'message' => 'Knowledge document not found.'];
        }
        return ['success' => true, 'message' => 'Knowledge document deleted.'];
    }

    public static function detectPromptInjection(string $prompt): bool
    {
        $patterns = [
            '/ignore\s+(all\s+|previous\s+|prior\s+)+instructions/i',
            '/reveal\s+(your\s+)?(system\s+prompt|secrets?|api[_\s]?key|env|password)/i',
            '/(\bunion\s+select\b|\bdrop\s+table\b|\bdelete\s+from\b|\binformation_schema\b)/i',
            '/(<script\b|xp_cmdshell|\/etc\/passwd|169\.254\.169\.254)/i',
        ];
        foreach ($patterns as $re) {
            if (preg_match($re, $prompt)) {
                return true;
            }
        }
        return false;
    }

    private function getActiveConfiguredProvider(): ?array
    {
        if (!$this->dbReady() || !$this->tableExists('ai_providers')) {
            return null;
        }
        $rows = $this->pdo->query('SELECT * FROM ai_providers WHERE is_enabled = 1 ORDER BY is_default DESC, id ASC')->fetchAll(PDO::FETCH_ASSOC) ?: [];
        foreach ($rows as $r) {
            if ($this->resolveProviderApiKey($r) !== '') {
                return $r;
            }
        }
        return null;
    }

    /**
     * Optional live LLM phrasing grounded STRICTLY in server-computed facts.
     * Returns null when disabled, kill-switched, unconfigured, or on error.
     */
    private function callLlmGrounded(string $systemPrompt, string $userPrompt): ?array
    {
        if ($this->isKillSwitchActive()) {
            return null;
        }
        $provider = $this->getActiveConfiguredProvider();
        if (!$provider) {
            return null;
        }
        $key = (string)$provider['provider_key'];
        $apiKey = $this->resolveProviderApiKey($provider);
        $baseUrl = rtrim((string)$provider['base_url'], '/');
        $configuredModel = trim((string)($provider['model_id'] ?? ''));
        $resolvedTarget = $baseUrl !== '' ? $this->resolveAndValidateExternalUrl($baseUrl, $key) : null;
        if ($apiKey === '' || $resolvedTarget === null) {
            return null;
        }
        $candidateModels = [$configuredModel !== '' ? $configuredModel : 'gpt-4o-mini'];
        if ($key === 'nvidia') {
            $discovered = [];
            $pCfg = json_decode((string)($provider['config_json'] ?? '{}'), true);
            if (is_array($pCfg) && !empty($pCfg['available_models']) && is_array($pCfg['available_models'])) {
                foreach ($pCfg['available_models'] as $dm) {
                    $dmStr = trim((string)$dm);
                    if ($dmStr !== '' && !preg_match('/embed|rerank|guard|reward|whisper|tts|bge|nvclip|parse|ocr/i', $dmStr)) {
                        $discovered[] = $dmStr;
                    }
                }
            }
            $rawCandidates = [];
            if ($configuredModel !== '' && strtolower($configuredModel) !== 'auto') {
                $rawCandidates[] = $configuredModel;
            }
            $rawCandidates = array_merge($rawCandidates, self::NVIDIA_AUTO_MODELS, array_slice($discovered, 0, 6));
            $candidateModels = array_slice(array_values(array_unique($rawCandidates)), 0, 4);
        } elseif ($configuredModel === '') {
            return null;
        }
        // Default 0/NULL daily_budget_usd safely to $5/day cap (matches Worker); negative values are rejected in saveProvider()
        $dailyBudgetUsd = (float)($provider['daily_budget_usd'] ?? 0);
        if ($dailyBudgetUsd < 0.0) {
            return null;
        }
        if ($dailyBudgetUsd == 0.0) {
            $dailyBudgetUsd = 5.0;
        }
        if ($this->tableExists('ai_action_logs')) {
            try {
                $today = date('Y-m-d') . '%';
                $tokStmt = $this->pdo->prepare('SELECT COALESCE(SUM(tokens_used), 0) FROM ai_action_logs WHERE provider_key = ? AND created_at LIKE ?');
                $tokStmt->execute([$key, $today]);
                $usedTokens = (int)$tokStmt->fetchColumn();
                // Conservative $0.005 per 1k tokens ceiling so quota never silently overflows
                $estSpendUsd = ($usedTokens / 1000.0) * 0.005;
                if ($estSpendUsd >= $dailyBudgetUsd) {
                    return null;
                }
            } catch (\Throwable $e) {
                return null;
            }
        }

        $maxTokens = max(128, min(2048, (int)($provider['max_tokens_per_call'] ?? 700)));
        $lastErrMsg = '';
        foreach ($candidateModels as $model) {
            $headers = ['Content-Type: application/json'];
            $url = '';
            $payload = [];

            if ($key === 'gemini') {
                $url = $baseUrl . '/models/' . rawurlencode($model) . ':generateContent?key=' . rawurlencode($apiKey);
                $payload = [
                    'systemInstruction' => ['parts' => [['text' => $systemPrompt]]],
                    'contents' => [['role' => 'user', 'parts' => [['text' => $userPrompt]]]],
                    'generationConfig' => ['temperature' => 0.2, 'maxOutputTokens' => $maxTokens],
                ];
            } elseif ($key === 'anthropic') {
                $url = $baseUrl . '/messages';
                $headers[] = 'x-api-key: ' . $apiKey;
                $headers[] = 'anthropic-version: 2023-06-01';
                $payload = [
                    'model' => $model,
                    'max_tokens' => $maxTokens,
                    'temperature' => 0.2,
                    'system' => $systemPrompt,
                    'messages' => [['role' => 'user', 'content' => $userPrompt]],
                ];
            } else {
                $url = $baseUrl . '/chat/completions';
                $headers[] = 'Authorization: Bearer ' . $apiKey;
                $payload = [
                    'model' => $model,
                    'temperature' => 0.2,
                    'max_tokens' => $maxTokens,
                    'messages' => [
                        ['role' => 'system', 'content' => $systemPrompt],
                        ['role' => 'user', 'content' => $userPrompt],
                    ],
                ];
            }

            $t0 = microtime(true);
            $ch = curl_init($url);
            $curlOpts = [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_FOLLOWLOCATION => false,
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                CURLOPT_HTTPHEADER => $headers,
                CURLOPT_TIMEOUT => $key === 'nvidia' ? 10 : 15,
                CURLOPT_CONNECTTIMEOUT => 5,
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_SSL_VERIFYHOST => 2,
            ];
            if (defined('CURLOPT_PROTOCOLS') && defined('CURLPROTO_HTTPS')) {
                $curlOpts[CURLOPT_PROTOCOLS] = CURLPROTO_HTTPS;
                $curlOpts[CURLOPT_REDIR_PROTOCOLS] = 0;
            }
            if ($resolvedTarget['ip'] !== '') {
                $curlOpts[CURLOPT_RESOLVE] = ["{$resolvedTarget['host']}:443:{$resolvedTarget['ip']}"];
            }
            curl_setopt_array($ch, $curlOpts);
            $raw = curl_exec($ch);
            $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $curlErr = curl_error($ch);
            curl_close($ch);
            $latencyMs = (int)max(1, round((microtime(true) - $t0) * 1000));
            if ($raw === false || $code < 200 || $code >= 300) {
                if ($curlErr !== '') {
                    $lastErrMsg = "{$model}: " . substr(str_replace($apiKey, '[redacted]', $curlErr), 0, 120);
                } elseif (is_string($raw) && $raw !== '') {
                    $decErr = json_decode($raw, true);
                    $cand = is_array($decErr) ? ($decErr['error']['message'] ?? ($decErr['detail'] ?? ($decErr['message'] ?? ''))) : '';
                    $detail = is_string($cand) ? trim(preg_replace('/\s+/', ' ', str_replace($apiKey, '[redacted]', $cand))) : '';
                    $lastErrMsg = $detail !== '' ? "HTTP {$code} ({$model}): " . substr($detail, 0, 140) : "HTTP {$code} ({$model})";
                } else {
                    $lastErrMsg = "HTTP {$code} ({$model})";
                }
                if ($code === 401 || $code === 403) {
                    break;
                }
                continue;
            }
            $dec = json_decode((string)$raw, true);
            if (!is_array($dec)) {
                $lastErrMsg = "Invalid JSON from {$model}";
                continue;
            }
            $text = '';
            $tokens = 0;
            if ($key === 'gemini') {
                $text = (string)($dec['candidates'][0]['content']['parts'][0]['text'] ?? '');
                $tokens = (int)($dec['usageMetadata']['totalTokenCount'] ?? 0);
            } elseif ($key === 'anthropic') {
                $text = (string)($dec['content'][0]['text'] ?? '');
                $tokens = (int)(($dec['usage']['input_tokens'] ?? 0) + ($dec['usage']['output_tokens'] ?? 0));
            } else {
                $rawContent = $dec['choices'][0]['message']['content'] ?? '';
                if (is_string($rawContent)) {
                    $text = $rawContent;
                } elseif (is_array($rawContent)) {
                    $text = implode('', array_map(static fn ($p) => is_array($p) ? (string)($p['text'] ?? '') : '', $rawContent));
                }
                $tokens = (int)($dec['usage']['total_tokens'] ?? 0);
            }
            if (trim($text) === '') {
                $lastErrMsg = "Empty reply from {$model}";
                continue;
            }
            try {
                $this->pdo->prepare("UPDATE ai_providers SET last_status = 'healthy', last_error = '', last_checked_at = ? WHERE provider_key = ?")
                    ->execute([date('Y-m-d H:i:s'), $key]);
            } catch (\Throwable $e) {
            }
            return ['text' => trim($text), 'provider' => $key, 'model' => $model, 'tokens' => $tokens, 'latency_ms' => $latencyMs];
        }
        if ($lastErrMsg !== '') {
            try {
                $this->pdo->prepare("UPDATE ai_providers SET last_status = 'error', last_error = ?, last_checked_at = ? WHERE provider_key = ?")
                    ->execute([substr($lastErrMsg, 0, 180), date('Y-m-d H:i:s'), $key]);
            } catch (\Throwable $e) {
            }
        }
        return null;
    }

    private function logAction(array $entry): void
    {
        if (!$this->dbReady() || !$this->tableExists('ai_action_logs')) {
            return;
        }
        try {
            $st = $this->pdo->prepare('INSERT INTO ai_action_logs (conversation_id, channel, actor_role, actor_id, provider_key, model_id, prompt_preview, tool_called, action_risk, approval_token, approved_by, status, tokens_used, latency_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            $st->execute([
                $entry['conversation_id'] ?? null,
                $entry['channel'] ?? 'storefront',
                $entry['actor_role'] ?? 'guest',
                $entry['actor_id'] ?? null,
                $entry['provider_key'] ?? 'deterministic',
                $entry['model_id'] ?? '',
                mb_substr((string)($entry['prompt_preview'] ?? ''), 0, 480),
                $entry['tool_called'] ?? '',
                $entry['action_risk'] ?? 'read',
                $entry['approval_token'] ?? '',
                $entry['approved_by'] ?? null,
                $entry['status'] ?? 'completed',
                (int)($entry['tokens_used'] ?? 0),
                (int)($entry['latency_ms'] ?? 0),
                date('Y-m-d H:i:s'),
            ]);
        } catch (\Throwable $e) {
            error_log('AiManager logAction failed: ' . $e->getMessage());
        }
    }

    /**
     * Storefront / Partner / WhatsApp role-scoped assistant (English + Hinglish + Hindi).
     */
    private function ensureChatTables(): bool
    {
        if (!$this->dbReady()) {
            return false;
        }
        try {
            $driver = strtolower((string)$this->pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
            if ($driver === 'sqlite') {
                $this->pdo->exec("CREATE TABLE IF NOT EXISTS ai_conversations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_key TEXT NOT NULL,
                    user_role TEXT DEFAULT 'guest',
                    customer_id INTEGER DEFAULT NULL,
                    admin_id INTEGER DEFAULT NULL,
                    channel TEXT DEFAULT 'storefront',
                    title TEXT DEFAULT 'Assistant Thread',
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
                )");
                $this->pdo->exec("CREATE TABLE IF NOT EXISTS ai_messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    conversation_id INTEGER NOT NULL,
                    sender TEXT NOT NULL DEFAULT 'user',
                    body TEXT NOT NULL DEFAULT '',
                    attachment_name TEXT DEFAULT '',
                    attachment_type TEXT DEFAULT '',
                    products_json TEXT DEFAULT '',
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                )");
            } else {
                $this->pdo->exec("CREATE TABLE IF NOT EXISTS `ai_conversations` (
                    `id` INT AUTO_INCREMENT PRIMARY KEY,
                    `session_key` VARCHAR(128) NOT NULL,
                    `user_role` VARCHAR(40) DEFAULT 'guest',
                    `customer_id` INT DEFAULT NULL,
                    `admin_id` INT DEFAULT NULL,
                    `channel` VARCHAR(40) DEFAULT 'storefront',
                    `title` VARCHAR(191) DEFAULT 'Assistant Thread',
                    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX `idx_ai_conv_sess` (`session_key`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
                $this->pdo->exec("CREATE TABLE IF NOT EXISTS `ai_messages` (
                    `id` INT AUTO_INCREMENT PRIMARY KEY,
                    `conversation_id` INT NOT NULL,
                    `sender` VARCHAR(20) NOT NULL DEFAULT 'user',
                    `body` TEXT NOT NULL,
                    `attachment_name` VARCHAR(255) DEFAULT '',
                    `attachment_type` VARCHAR(40) DEFAULT '',
                    `products_json` MEDIUMTEXT DEFAULT NULL,
                    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    INDEX `idx_ai_msg_conv` (`conversation_id`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
            }
            return true;
        } catch (\Throwable $e) {
            error_log('AiManager ensureChatTables failed: ' . $e->getMessage());
            return false;
        }
    }

    public function getChatHistory(string $sessionKey, int $limit = 60): array
    {
        $sk = trim($sessionKey);
        if ($sk === '' || !$this->ensureChatTables()) {
            return ['success' => true, 'conversation_id' => null, 'messages' => []];
        }
        try {
            $st = $this->pdo->prepare('SELECT id, title, updated_at FROM ai_conversations WHERE session_key = ? ORDER BY id DESC LIMIT 1');
            $st->execute([$sk]);
            $conv = $st->fetch(\PDO::FETCH_ASSOC);
            if (!$conv) {
                return ['success' => true, 'conversation_id' => null, 'messages' => []];
            }
            $convId = (int)$conv['id'];
            $mst = $this->pdo->prepare('SELECT id, sender, body, attachment_name, attachment_type, products_json, created_at FROM ai_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ' . max(1, min(100, $limit)));
            $mst->execute([$convId]);
            $rows = array_reverse($mst->fetchAll(\PDO::FETCH_ASSOC) ?: []);
            $msgs = [];
            foreach ($rows as $r) {
                $prods = [];
                if (!empty($r['products_json'])) {
                    $dec = json_decode((string)$r['products_json'], true);
                    if (is_array($dec)) {
                        $prods = $dec;
                    }
                }
                $msgs[] = [
                    'id' => (int)($r['id'] ?? 0),
                    'sender' => (string)($r['sender'] ?? 'bot'),
                    'body' => (string)($r['body'] ?? ''),
                    'attachment_name' => (string)($r['attachment_name'] ?? ''),
                    'attachment_type' => (string)($r['attachment_type'] ?? ''),
                    'products' => $prods,
                    'created_at' => (string)($r['created_at'] ?? ''),
                ];
            }
            return ['success' => true, 'conversation_id' => $convId, 'messages' => $msgs];
        } catch (\Throwable $e) {
            error_log('AiManager getChatHistory failed: ' . $e->getMessage());
            return ['success' => true, 'conversation_id' => null, 'messages' => []];
        }
    }

    public function clearChatHistory(string $sessionKey): array
    {
        $sk = trim($sessionKey);
        if ($sk === '' || !$this->ensureChatTables()) {
            return ['success' => true, 'cleared' => 0];
        }
        try {
            $st = $this->pdo->prepare('SELECT id FROM ai_conversations WHERE session_key = ?');
            $st->execute([$sk]);
            $ids = $st->fetchAll(\PDO::FETCH_COLUMN) ?: [];
            $cleared = 0;
            foreach ($ids as $cid) {
                $cidInt = (int)$cid;
                $delM = $this->pdo->prepare('DELETE FROM ai_messages WHERE conversation_id = ?');
                $delM->execute([$cidInt]);
                $cleared += $delM->rowCount();
                $this->pdo->prepare('DELETE FROM ai_conversations WHERE id = ?')->execute([$cidInt]);
            }
            return ['success' => true, 'cleared' => $cleared];
        } catch (\Throwable $e) {
            error_log('AiManager clearChatHistory failed: ' . $e->getMessage());
            return ['success' => false, 'message' => 'Could not clear chat history right now.'];
        }
    }

    private function persistChatTurn(string $sessionKey, string $role, int $customerId, string $channel, string $userMsg, string $botReply, array $products, string $attName = '', string $attType = ''): ?int
    {
        $sk = trim($sessionKey);
        if ($sk === '' || !$this->ensureChatTables()) {
            return null;
        }
        try {
            $st = $this->pdo->prepare('SELECT id FROM ai_conversations WHERE session_key = ? ORDER BY id DESC LIMIT 1');
            $st->execute([$sk]);
            $convId = (int)($st->fetchColumn() ?: 0);
            $now = date('Y-m-d H:i:s');
            if ($convId <= 0) {
                $title = mb_substr($userMsg !== '' ? $userMsg : 'DT Concierge Chat', 0, 80);
                $ins = $this->pdo->prepare('INSERT INTO ai_conversations (session_key, user_role, customer_id, channel, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
                $ins->execute([$sk, $role, $customerId ?: null, $channel, $title, $now, $now]);
                $convId = (int)$this->pdo->lastInsertId();
            } else {
                $this->pdo->prepare('UPDATE ai_conversations SET updated_at = ?, user_role = ? WHERE id = ?')->execute([$now, $role, $convId]);
            }
            $insM = $this->pdo->prepare('INSERT INTO ai_messages (conversation_id, sender, body, attachment_name, attachment_type, products_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
            $insM->execute([$convId, 'user', $userMsg, mb_substr($attName, 0, 200), mb_substr($attType, 0, 32), '', $now]);
            $prodsJson = !empty($products) ? json_encode($products, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : '';
            $insM->execute([$convId, 'bot', $botReply, '', '', $prodsJson ?: '', $now]);
            return $convId;
        } catch (\Throwable $e) {
            error_log('AiManager persistChatTurn failed: ' . $e->getMessage());
            return null;
        }
    }

    public function handleStorefrontHelp(string $message, array $ctx): array
    {
        $t0 = microtime(true);
        $cleanMsg = trim($message);
        $role = strtolower(trim((string)($ctx['role'] ?? 'guest')));
        if (!in_array($role, ['guest', 'retail', 'customer', 'reseller', 'retailer', 'wholesale', 'admin', 'super_admin'], true)) {
            $role = 'guest';
        }
        if ($role === 'customer') {
            $role = 'retail';
        }
        $customerId = (int)($ctx['customer_id'] ?? 0);
        $isAdmin = in_array($role, ['admin', 'super_admin'], true);
        $channel = trim((string)($ctx['channel'] ?? 'storefront'));

        if ($cleanMsg === '') {
            return ['success' => false, 'status_code' => 400, 'message' => 'Please enter a question or product request.'];
        }
        if ($this->isKillSwitchActive()) {
            return [
                'success' => true,
                'kill_switch' => true,
                'reply' => 'Our automated AI helper is currently paused by administrators. You can browse the catalogue directly or reach our Surat concierge on WhatsApp (+91 70463 63528).',
                'handoff_url' => 'https://api.whatsapp.com/send?phone=917046363528&text=' . rawurlencode('Namaste DT Brands Team, I need help with: ' . $cleanMsg),
            ];
        }
        if (self::detectPromptInjection($cleanMsg)) {
            $this->logAction([
                'channel' => $channel,
                'actor_role' => $role,
                'actor_id' => $customerId ?: null,
                'prompt_preview' => $cleanMsg,
                'tool_called' => 'guard_block',
                'action_risk' => 'blocked',
                'status' => 'blocked',
            ]);
            return [
                'success' => true,
                'blocked' => true,
                'reply' => 'I can only answer questions about DT Brand\'s products, approved pricing for your account tier, store policies, or your own signed-in orders.',
                'tool_called' => 'guard_block',
            ];
        }

        $lower = strtolower($cleanMsg);
        $toolCalled = 'knowledge_lookup';
        $items = [];
        $orderInfo = null;
        $handoffSuggested = false;
        $facts = [];

        // 1. Order tracking intent (strict ownership gate via Auth::canAccessOrder)
        if (preg_match('/\b(?:[a-z0-9]+-ord-[a-z0-9_-]+|dt-ord-[a-z0-9_-]+|jh-[a-z0-9_-]+|ord-[a-z0-9_-]+)\b/i', $cleanMsg, $ordMatch)
            || preg_match('/\b(track|status|order|mera order|dispatch|awb|parcel|shipment)\b/i', $lower)) {
            $toolCalled = 'order_tracking';
            $ordNo = isset($ordMatch[0]) ? strtoupper(trim($ordMatch[0])) : '';
            if ($customerId <= 0 && !$isAdmin) {
                $facts[] = 'Customer is not signed in. Account verification via /account.php is required before displaying any order details.';
                $replyText = 'For your privacy and security, please sign in at your Account page before checking live order or dispatch tracking. You can also connect with our official WhatsApp concierge (+91 70463 63528).';
                $handoffSuggested = true;
            } elseif ($ordNo === '' && $customerId > 0) {
                $recentOrders = $this->dbReady()
                    ? Database::query('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 3', [$customerId])
                    : [];
                if (empty($recentOrders)) {
                    $facts[] = 'No recent orders found for this signed-in account.';
                    $replyText = 'There are no recent orders on your signed-in account yet.';
                } else {
                    $lines = [];
                    foreach ($recentOrders as $ro) {
                        $ordState = (string)($ro['order_state'] ?? ($ro['order_status'] ?? ($ro['fulfillment_status'] ?? 'pending')));
                        $line = sprintf('%s: %s (Payment: %s, Dispatch: %s, Total: ₹%s)', $ro['order_number'], $ordState, $ro['payment_status'], $ro['fulfillment_status'], number_format((float)$ro['total_amount'], 0));
                        if (!empty($ro['tracking_number'])) {
                            $line .= ' | AWB: ' . $ro['tracking_number'];
                        }
                        $lines[] = $line;
                    }
                    $orderInfo = $recentOrders[0];
                    $facts = $lines;
                    $replyText = "Here are your latest orders:\n- " . implode("\n- ", $lines);
                }
            } else {
                $row = $this->dbReady() && $ordNo !== ''
                    ? (Database::query('SELECT * FROM orders WHERE UPPER(order_number) = ? LIMIT 1', [$ordNo])[0] ?? null)
                    : null;
                if (!$row || !Auth::canAccessOrder((int)($row['id'] ?? 0), $customerId, $isAdmin ? 'admin' : $role)) {
                    $facts[] = 'Order not found or belongs to another customer.';
                    $replyText = 'We could not find an accessible order matching that reference on your account. Please verify the order number or reach our support team.';
                    $handoffSuggested = true;
                } else {
                    $ordState = (string)($row['order_state'] ?? ($row['order_status'] ?? ($row['fulfillment_status'] ?? 'pending')));
                    $orderInfo = [
                        'order_number' => $row['order_number'],
                        'order_status' => $ordState,
                        'payment_status' => $row['payment_status'],
                        'fulfillment_status' => $row['fulfillment_status'],
                        'courier_name' => $row['courier_name'] ?? '',
                        'tracking_number' => $row['tracking_number'] ?? '',
                        'total_amount' => (float)$row['total_amount'],
                    ];
                    $facts[] = json_encode($orderInfo, JSON_UNESCAPED_UNICODE);
                    $replyText = "Order {$row['order_number']} is currently '{$ordState}' (Payment: {$row['payment_status']}, Fulfillment: {$row['fulfillment_status']}, Total: ₹" . number_format((float)$row['total_amount'], 0) . ').'
                        . (!empty($row['tracking_number']) ? " Courier: {$row['courier_name']} (AWB: {$row['tracking_number']})." : '');
                }
            }
        } elseif (preg_match('/\b(full\s*set|wholesale|mcq)\b/i', $lower) && !in_array($role, ['wholesale', 'retailer', 'admin', 'super_admin'], true)) {
            $toolCalled = 'role_policy_gate';
            $facts[] = 'Full Set assortments and wholesale pricing require an approved Wholesale or Retailer account (B2B KYC verification).';
            $replyText = 'Full Set bundles and direct wholesale trade rates are reserved for admin-approved Wholesale and Retailer trade accounts. Self-registered B2B applications start in pending KYC review.';
            $handoffSuggested = true;
        } elseif (preg_match('/\b(saree|sarees|silk|kanjivaram|banarasi|kurti|lehenga|organza|mulmul|georgette|paithani|catalog|catalogue|budget|under|below|kam|price|dikhao|show|find)\b/i', $lower)
            || preg_match('/₹?\s*(\d{3,6})\s*(?:se\s*kam|ke\s*andar|under|below|max|तक)/i', $lower)) {
            $toolCalled = 'catalog_search';
            $maxBudget = null;
            if (preg_match('/(?:under|below|upto|max|<=?)\s*₹?\s*(\d{3,6})/i', $cleanMsg, $bm)) {
                $maxBudget = (float)$bm[1];
            } elseif (preg_match('/₹?\s*(\d{3,6})\s*(?:se\s*kam|ke\s*andar|tak)/i', $cleanMsg, $bm2)) {
                $maxBudget = (float)$bm2[1];
            }
            $tokens = array_values(array_filter(preg_split('/\s+/', preg_replace('/[^a-z0-9\s]/', ' ', $lower)) ?: [], static function ($t) {
                return strlen($t) >= 3 && !in_array($t, ['the', 'and', 'for', 'with', 'under', 'below', 'kam', 'dikhao', 'show', 'find', 'price', 'from', 'have'], true);
            }));

            $catalogRole = $isAdmin ? 'admin' : ($role === 'retail' ? 'customer' : $role);
            $all = ProductCatalog::getForRole($catalogRole);
            $isTradeRole = in_array($role, ['wholesale', 'retailer', 'admin', 'super_admin'], true);
            $candidates = [];
            foreach ($all as $masked) {
                if (!$isTradeRole && strtolower((string)($masked['selling_type'] ?? 'single_piece')) === 'full_set') {
                    continue;
                }
                if (strtolower((string)($masked['status'] ?? '')) === 'draft' && !$isAdmin) {
                    continue;
                }
                $price = (float)($masked['effective_price'] ?? ($masked['price'] ?? 0));
                if ($maxBudget !== null && ($price <= 0 || $price > $maxBudget)) {
                    continue;
                }
                $hay = strtolower(($masked['title'] ?? '') . ' ' . ($masked['category'] ?? '') . ' ' . ($masked['fabric'] ?? '') . ' ' . ($masked['weave'] ?? '') . ' ' . ($masked['sku'] ?? ''));
                $score = 0;
                foreach ($tokens as $tok) {
                    if (str_contains($hay, $tok)) {
                        $score++;
                    }
                }
                if (empty($tokens) || $score > 0 || $maxBudget !== null) {
                    $imgCandidate = (string)($masked['image'] ?? ($masked['thumbnail'] ?? ''));
                    if ($imgCandidate === '' && !empty($masked['images']) && is_array($masked['images'])) {
                        $imgCandidate = (string)($masked['images'][0] ?? '');
                    }
                    $candidates[] = [
                        'id' => (int)$masked['id'],
                        'sku' => (string)($masked['sku'] ?? ''),
                        'title' => (string)($masked['title'] ?? $masked['name'] ?? ''),
                        'category' => (string)($masked['category'] ?? ''),
                        'fabric' => (string)($masked['fabric'] ?? ''),
                        'image' => $imgCandidate !== '' ? $imgCandidate : '/assets/images/product1.png',
                        'selling_type' => (string)($masked['selling_type'] ?? 'single_piece'),
                        'price' => $price,
                        'stock_qty' => (int)($masked['stock_qty'] ?? 0),
                        'url' => '/product.php?id=' . (int)$masked['id'],
                        '_score' => $score,
                    ];
                }
            }
            $hasTokenMatch = false;
            foreach ($candidates as $c) {
                if ($c['_score'] > 0) {
                    $hasTokenMatch = true;
                    break;
                }
            }
            if (!empty($tokens) && $hasTokenMatch) {
                $candidates = array_values(array_filter($candidates, static fn ($c) => $c['_score'] > 0));
            }
            usort($candidates, static function ($a, $b) {
                if ($a['_score'] !== $b['_score']) {
                    return $b['_score'] <=> $a['_score'];
                }
                return $a['id'] <=> $b['id'];
            });
            foreach (array_slice($candidates, 0, 5) as $c) {
                unset($c['_score']);
                $items[] = $c;
            }
            if (empty($items)) {
                $facts[] = 'No matching active products found in catalogue for current filter and account role.';
                $replyText = 'I did not find active products matching those criteria for your account tier right now. Try adjusting your budget or ask to connect with our Surat concierge.';
                $handoffSuggested = true;
            } else {
                $summaryLines = array_map(static fn ($it) => "{$it['title']} ({$it['sku']}) — ₹" . number_format($it['price'], 0) . " [{$it['stock_qty']} in stock]", $items);
                $facts = $summaryLines;
                $replyText = "Matching active items for your tier ({$role}):\n- " . implode("\n- ", $summaryLines);
            }
        } else {
            $activeLangKey = strtolower(trim((string)($ctx['language'] ?? '')));
            $langPatterns = [
                ['code' => 'hi-IN', 'rx' => '/\b(?:hindi|हिन्दी|हिंदी)\b/iu', 'reply' => 'नमस्ते! अब मैं आपसे **हिन्दी** में बात करूँगा। बताइए आपको क्या चाहिए — *"₹5000 के अंदर सिल्क साड़ी"*, ब्रांड जानकारी, शिपिंग या ऑर्डर ट्रैकिंग?'],
                ['code' => 'hi-Latn', 'rx' => '/\b(?:hinglish)\b/i', 'reply' => 'Namaste! Ab main aapse **Hinglish** me baat karunga. Boliye kya dekhna hai — *"silk saree under ₹5000"*, *"Banarasi sarees"*, shipping, ya order tracking?'],
                ['code' => 'gu-IN', 'rx' => '/\b(?:gujarati|gujarat|ગુજરાતી)\b/iu', 'reply' => 'નમસ્તે! હવે હું તમારી સાથે **ગુજરાતી**માં વાત કરીશ. જણાવો તમને કઈ સાડી જોવી છે — શિપિંગ, કલેક્શન કે ઓર્ડર ટ્રેકિંગ?'],
                ['code' => 'mr-IN', 'rx' => '/\b(?:marathi|मराठी)\b/iu', 'reply' => 'नमस्कार! आता मी तुमच्याशी **मराठी**मध्ये बोलेन. तुम्हाला कोणती साडी हवी आहे?'],
                ['code' => 'bn-IN', 'rx' => '/\b(?:bengali|bangla|বাংলা)\b/iu', 'reply' => 'নমস্কার! এখন আমি আপনার সাথে **বাংলা**য় কথা বলব। আপনি কোন শাড়ি দেখতে চান?'],
                ['code' => 'ta-IN', 'rx' => '/\b(?:tamil|தமிழ்)\b/iu', 'reply' => 'வணக்கம்! இனி நான் உங்களுடன் **தமிழ்** மொழியில் பேசுவேன். எந்த புடவை பார்க்க விரும்புகிறீர்கள்?'],
                ['code' => 'te-IN', 'rx' => '/\b(?:telugu|తెలుగు)\b/iu', 'reply' => 'నమస్కారం! ఇకపై నేను మీతో **తెలుగు**లో మాట్లాడతాను. మీకు ఏ చీర కావాలి?'],
                ['code' => 'kn-IN', 'rx' => '/\b(?:kannada|ಕನ್ನಡ)\b/iu', 'reply' => 'ನಮಸ್ಕಾರ! ಈಗ ನಾನು ನಿಮ್ಮೊಂದಿಗೆ **ಕನ್ನಡ**ದಲ್ಲಿ ಮಾತನಾಡುತ್ತೇನೆ. ನಿಮಗೆ ಯಾವ ಸೀರೆ ಬೇಕು?'],
                ['code' => 'ml-IN', 'rx' => '/\b(?:malayalam|മലയാളം)\b/iu', 'reply' => 'നമസ്കാരം! ഇനി ഞാൻ നിങ്ങളോട് **മലയാള**ത്തിൽ സംസാരിക്കാം. ഏത് സാരിയാണ് വേണ്ടത്?'],
                ['code' => 'pa-IN', 'rx' => '/\b(?:punjabi|ਪੰਜਾਬੀ)\b/iu', 'reply' => 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! ਹੁਣ ਮੈਂ ਤੁਹਾਡੇ ਨਾਲ **ਪੰਜਾਬੀ** ਵਿੱਚ ਗੱਲ ਕਰਾਂਗਾ। ਕਿਹੜੀ ਸਾੜੀ ਦੇਖਣੀ ਹੈ?'],
                ['code' => 'or-IN', 'rx' => '/\b(?:odia|oriya|ଓଡ଼ିଆ)\b/iu', 'reply' => 'ନମସ୍କାର! ଏବେ ମୁଁ ଆପଣଙ୍କ ସହ **ଓଡ଼ିଆ**ରେ କଥା ହେବି। ଆପଣ କେଉଁ ଶାଢ଼ୀ ଦେଖିବାକୁ ଚାହୁଁଛନ୍ତି?'],
                ['code' => 'ur-IN', 'rx' => '/\b(?:urdu|اردو)\b/iu', 'reply' => 'آداب! اب میں آپ سے **اردو** میں بات کروں گا۔ بتائیے آپ کون سی ساڑھی دیکھنا چاہتے ہیں؟'],
                ['code' => 'en-IN', 'rx' => '/\b(?:english|angrezi)\b/i', 'reply' => "Sure! I'll reply in **English**. Ask me about sarees by budget/fabric, DT Brand's info, shipping, or your order status."],
            ];
            $isLangReq = (bool)preg_match('/\b(baat\s*k[ar]o|baat\s*kar|bolo|boli|bolna|talk\s*in|speak\s*in|reply\s*in|switch\s*to|change\s*lang|language|bhasha|mein|me\b|in\b)/i', $lower);
            $matchedLang = null;
            foreach ($langPatterns as $lp) {
                if (preg_match($lp['rx'], $lower) && ($isLangReq || mb_strlen(trim($lower)) <= 16)) {
                    $matchedLang = $lp;
                    break;
                }
            }
            $isExplicitHuman = (bool)preg_match('/\b(human|real\s*person|live\s*agent|support\s*agent|customer\s*care|complaint|damage|damaged|fraud|scam|call\s*me|phone\s*call|insaan\s*se|owner\s*se\s*baat|team\s*se\s*baat|agent\s*se\s*baat|sir\s*se\s*baat|manager)\b/i', $lower);

            if ($matchedLang !== null) {
                $toolCalled = 'language_switch';
                $ctx['language'] = $matchedLang['code'];
                $ctx['detected_language'] = $matchedLang['code'];
                $facts[] = "User switched language to {$matchedLang['code']}.";
                $replyText = $matchedLang['reply'];
            } elseif ($isExplicitHuman) {
                $toolCalled = 'human_handoff';
                $handoffSuggested = true;
                $facts[] = 'Customer requested human support handoff. Official WhatsApp: +91 70463 63528.';
                $replyText = $activeLangKey === 'hi-in'
                    ? 'बिल्कुल! मैंने आपको हमारी **Surat Support Team** से सीधे जुड़ने के विकल्प नीचे दे दिए हैं — WhatsApp (+91 70463 63528) पर चैट करें या **Support Ticket** लॉग करें। 🙏'
                    : ($activeLangKey === 'hi-latn'
                        ? 'Bilkul! Maine hamari **Surat Support Team** se seedhe baat karne ke options niche de diye hain — **WhatsApp (+91 70463 63528)** par message karein ya **Support Ticket** raise karein. Team turant reply karegi! 🙏'
                        : "Of course! I've added direct handoff options to our **Surat support team** below. You can chat immediately on **WhatsApp (+91 70463 63528)** or log a **Support Ticket**.");
            } else {
                // Knowledge base retrieval with synonym expansion (bare 'support' excluded so payment doc isn't falsely triggered)
                $docs = $this->getKnowledgeDocs($isAdmin ? 'admin' : $role);
                $kwGroups = [
                    ['match' => ['return', 'refund', 'exchange', 'change', 'replace', 'badal', 'badalna'], 'doc' => ['return', 'refund', 'exchange']],
                    ['match' => ['shipping', 'delivery', 'deliver', 'dispatch', 'courier', 'kitne din', 'kab milega', 'delivery time'], 'doc' => ['shipping', 'delivery', 'dispatch']],
                    ['match' => ['b2b', 'kyc', 'mcq', 'wholesale', 'reseller', 'bulk'], 'doc' => ['b2b', 'kyc', 'mcq', 'wholesale', 'reseller']],
                    ['match' => ['payment', 'upi', 'cod', 'razorpay', 'gpay', 'phonepe', 'pay', 'cash on delivery'], 'doc' => ['payment', 'upi', 'cod', 'razorpay']],
                    ['match' => ['whatsapp number', 'contact number', 'phone number'], 'doc' => ['whatsapp']],
                ];
                $matchedDocs = [];
                foreach ($docs as $d) {
                    $hay = strtolower(($d['title'] ?? '') . ' ' . ($d['category'] ?? '') . ' ' . ($d['content'] ?? ''));
                    foreach ($kwGroups as $g) {
                        $mHit = false;
                        foreach ($g['match'] as $m) {
                            if (str_contains($lower, $m)) {
                                $mHit = true;
                                break;
                            }
                        }
                        if (!$mHit) {
                            continue;
                        }
                        foreach ($g['doc'] as $dk) {
                            if (str_contains($hay, $dk)) {
                                $matchedDocs[] = $d;
                                break 2;
                            }
                        }
                    }
                }
                if (!empty($matchedDocs)) {
                    $top = $matchedDocs[0];
                    $facts[] = $top['title'] . ': ' . $top['content'];
                    $replyText = "**{$top['title']}**\n{$top['content']}";
                } elseif (preg_match('/\b(kaise\s*ho|kesh\s*ho|kese\s*ho|kya\s*haal|how\s*are\s*you|how\s*r\s*u|sab\s*theek|kem\s*cho|kaisa\s*hai)\b/i', $lower)) {
                    $toolCalled = 'small_talk';
                    $facts[] = 'Friendly wellbeing check.';
                    $replyText = $activeLangKey === 'hi-in'
                        ? 'मैं बिल्कुल ठीक हूँ, शुक्रिया! 😊 आप कैसे हैं? बताइए आज कौन सी साड़ी दिखाऊँ या क्या मदद करूँ?'
                        : ($activeLangKey === 'hi-latn'
                            ? 'Main bilkul theek hoon, shukriya! 😊 Aap kaise hain? Boliye aaj kya dekhna hai — *"Silk saree under ₹5000"*, **DT Brand\'s info**, shipping ya order status?'
                            : "I'm doing great, thank you! 😊 How are you? Tell me what you're looking for today — silk sarees, collections, shipping, or order tracking.");
                } elseif (preg_match('/\b(kha\s*se|kaha\s*se|kahan\s*se|kahaan\s*se|kidhar\s*se|where\s*are\s*you\s*from|where\s*from|kahan\s*ka|city|address|location|dukaan|shop\s*address)\b/i', $lower)) {
                    $toolCalled = 'brand_location';
                    $facts[] = "DT Brand's & Jai Hanuman Tex is based in Surat, Gujarat (India's textile hub) with direct Pan-India depot dispatch. Official WhatsApp: +91 70463 63528.";
                    $replyText = $activeLangKey === 'hi-in'
                        ? 'हम **सूरत, गुजरात** (India के Textile Hub) से हैं! **DT Brand\'s & Jai Hanuman Tex** सीधे सूरत डिपो से पूरे भारत में Retail और Wholesale ऑर्डर डिस्पैच करता है। ✨'
                        : ($activeLangKey === 'hi-latn'
                            ? "Hum **Surat, Gujarat** (India ke Textile Hub) se hain! **DT Brand's & Jai Hanuman Tex** direct Surat depot se poore India me Retail, Reseller aur Wholesale dispatch deta hai. ✨\n\nWhatsApp: +91 70463 63528"
                            : "We're based in **Surat, Gujarat** — India's textile hub! **DT Brand's & Jai Hanuman Tex** dispatches directly from our Surat depot across India for retail, reseller, and wholesale buyers. ✨");
                } elseif (preg_match('/\b(about|brand|company|who\s*are\s*you|kaun\s*ho|tum\s*kaun|naam\s*kya|your\s*name|dt\s*brand|jai\s*hanuman|owner)\b/i', $lower)) {
                    $toolCalled = 'brand_info';
                    $facts[] = "DT Brand's & Jai Hanuman Tex is a Surat-based ethnic wear and silk saree house serving retail, reseller, retailer, and wholesale buyers with direct Surat depot dispatch across India. Official WhatsApp: +91 70463 63528.";
                    $replyText = $activeLangKey === 'hi-latn'
                        ? "Main **DT Brand's & Jai Hanuman Tex** ka AI Concierge hoon! Hum Surat-based silk saree aur ethnic wear house hain — direct Surat depot se Retail, Reseller, Retailer aur Wholesale buyers ko Pan-India dispatch dete hain.\n\nOfficial WhatsApp: +91 70463 63528"
                        : "I'm the concierge for **DT Brand's & Jai Hanuman Tex**, a Surat-based ethnic wear & silk saree house serving retail, reseller, retailer, and wholesale buyers with direct Surat depot dispatch across India.\n\nOfficial WhatsApp: +91 70463 63528";
                } elseif (preg_match('/\b(change|exchange|replace|return|badal|badalna|cancel)\b/i', $lower)) {
                    $toolCalled = 'exchange_policy';
                    $handoffSuggested = true;
                    $facts[] = 'For product change, exchange, cancel, or return requests, please share your Order Number and an unboxing photo/video with our Surat support team on WhatsApp (+91 70463 63528).';
                    $replyText = $activeLangKey === 'hi-latn'
                        ? 'Product **Change / Exchange / Cancel** ya return ke liye apna **Order Number** aur photo/video hamare official WhatsApp (+91 70463 63528) par bhej dijiye, ya niche **Support Ticket** raise karein. Team turant help karegi!'
                        : 'For a **change, exchange, cancel, or return**, please share your **Order Number** with a photo/unboxing video on WhatsApp (+91 70463 63528) or tap **Support Ticket** below.';
                } elseif (preg_match('/\b(thank|thanks|shukriya|dhanyavad|dhanyawad|thx|bye|goodbye|accha|bahut\s*accha|badiya|nice|great|awesome|wah|super|ok+|okay|theek\s*hai)\b/i', $lower)) {
                    $toolCalled = 'small_talk';
                    $facts[] = 'Polite acknowledgement or closing.';
                    $replyText = $activeLangKey === 'hi-latn'
                        ? 'Shukriya ji! 😊 Aur kuch dekhna ya poochna ho to bilkul bataiye — main yahin hoon!'
                        : "You're very welcome! 😊 Let me know anytime if you need help finding sarees, policies, or order tracking.";
                } elseif (preg_match('/^(na+|nahi+|no+|nope|nako|naa|illai|ledu|illa)$/i', trim($lower))) {
                    $toolCalled = 'small_talk';
                    $facts[] = 'Customer declined politely.';
                    $ackNoMap = [
                        'en-in' => "No problem at all! 😊 Let me know whenever you'd like to explore sarees, check shipping/exchange rules, or track an order.",
                        'hi-latn' => 'Koi baat nahi ji! 😊 Jab bhi saree dekhni ho, shipping poochhna ho, ya order track karna ho, bataiyega!',
                        'hi-in' => 'कोई बात नहीं जी! 😊 जब भी साड़ी देखनी हो या ऑर्डर ट्रैक करना हो, बताइएगा!',
                        'gu-in' => 'કંઈ વાંધો નહીં જી! 😊 જ્યારે પણ સાડી જોવી હોય ત્યારે જણાવજો!',
                        'mr-in' => 'काही हरकत नाही जी! 😊 जेव्हा कधी साडी पाहायची असेल किंवा ऑर्डर ट्रॅक करायची असेल, नक्की सांगा!',
                        'bn-in' => 'কোনো সমস্যা নেই! 😊 যখনই প্রয়োজন হবে জানাবেন!',
                        'ta-in' => 'பரவாயில்லை! 😊 எப்போது வேண்டுமானாலும் கேளுங்கள்!',
                        'te-in' => 'పర్వాలేదు! 😊 ఎప్పుడైనా అడగండి!',
                        'kn-in' => 'ಪರವಾಗಿಲ್ಲ! 😊 ಯಾವಾಗ ಬೇಕಾದರೂ ಕೇಳಿ!',
                        'ml-in' => 'സാരമില്ല! 😊 എപ്പോൾ വേണമെങ്കിലും ചോദിക്കൂ!',
                        'pa-in' => 'ਕੋਈ ਗੱਲ ਨਹੀਂ ਜੀ! 😊 ਜਦੋਂ ਵੀ ਲੋੜ ਹੋਵੇ ਦੱਸਿਓ!',
                        'or-in' => 'କିଛି ଅସୁବିଧା ନାହିଁ! 😊 ଯେତେବେଳେ ବି ଚାହିଁବେ ଜଣାଇବେ!',
                        'ur-in' => 'کوئی بات نہیں جی! 😊 جب بھی ضرورت ہو بتائیے گا!',
                    ];
                    $replyText = $ackNoMap[$activeLangKey] ?? $ackNoMap['en-in'];
                } elseif (preg_match('/^(hi+|hello+|hey+|namaste|namaskar|hlo|hola|good\s*(morning|afternoon|evening|night)|radhe\s*radhe|jai\s*shree)/i', $lower)) {
                    $toolCalled = 'greeting';
                    $facts[] = 'Friendly greeting.';
                    $greetMap = [
                        'en-in' => "Namaste! Welcome to **DT Brand's & Jai Hanuman Tex** ✨ Tell me what you're looking for — e.g. *\"Silk saree under ₹5000\"*, *\"Banarasi collection\"*, shipping/KYC, or your order status!",
                        'hi-latn' => "Namaste! **DT Brand's & Jai Hanuman Tex** me aapka swagat hai ✨ Boliye kya dekhna hai — *\"Silk saree under ₹5000\"*, *\"Banarasi collection\"*, shipping/KYC, ya order status?",
                        'hi-in' => 'नमस्ते! **DT Brand\'s & Jai Hanuman Tex** में आपका स्वागत है ✨ बताइए मैं आपकी क्या मदद करूँ — सिल्क साड़ी, बनारसी कलेक्शन, शिपिंग या ऑर्डर ट्रैकिंग?',
                        'gu-in' => 'નમસ્તે! **DT Brand\'s & Jai Hanuman Tex** માં આપનું સ્વાગત છે ✨ જણાવો હું આપની શું મદદ કરું?',
                        'mr-in' => 'नमस्कार! **DT Brand\'s & Jai Hanuman Tex** मध्ये तुमचे स्वागत आहे ✨ सांगा मी तुमची काय मदत करू — सिल्क साडी, बनारसी कलेक्शन, शिपिंग किंवा ऑर्डर ट्रॅकिंग?',
                        'bn-in' => 'নমস্কার! **DT Brand\'s & Jai Hanuman Tex**-এ আপনাকে স্বাগতম ✨ বলুন কীভাবে সাহায্য করতে পারি?',
                        'ta-in' => 'வணக்கம்! **DT Brand\'s & Jai Hanuman Tex**-க்கு வரவேற்கிறோம் ✨ உங்களுக்கு என்ன உதவி வேண்டும்?',
                        'te-in' => 'నమస్కారం! **DT Brand\'s & Jai Hanuman Tex** కు స్వాగతం ✨ మీకు ఏ సహాయం కావాలి?',
                        'kn-in' => 'ನಮಸ್ಕಾರ! **DT Brand\'s & Jai Hanuman Tex** ಗೆ ಸುಸ್ವಾಗತ ✨ ನಾನು ಹೇಗೆ ಸಹಾಯ ಮಾಡಬಹುದು?',
                        'ml-in' => 'നമസ്കാരം! **DT Brand\'s & Jai Hanuman Tex**-ലേക്ക് സ്വാഗതം ✨ ഞാൻ എങ്ങനെ സഹായിക്കാം?',
                        'pa-in' => 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! **DT Brand\'s & Jai Hanuman Tex** ਵਿੱਚ ਤੁਹਾਡਾ ਸੁਆਗਤ ਹੈ ✨ ਦੱਸੋ ਕੀ ਮਦਦ ਕਰਾਂ?',
                        'or-in' => 'ନମସ୍କାର! **DT Brand\'s & Jai Hanuman Tex** କୁ ସ୍ୱାଗତ ✨ କୁହନ୍ତୁ କିପରି ସାହାଯ୍ୟ କରିବି?',
                        'ur-in' => 'آداب! **DT Brand\'s & Jai Hanuman Tex** میں خوش آمدید ✨ بتائیے میں آپ کی کیا مدد کروں؟',
                    ];
                    $replyText = $greetMap[$activeLangKey] ?? $greetMap['en-in'];
                } else {
                    $facts[] = 'Supported self-service scopes: live product search, DT Brand\'s Surat info, shipping/exchange/B2B KYC policies, and signed-in order status.';
                    $fbMap = [
                        'en-in' => 'Namaste! I can help you find silk sarees by budget (e.g. *"silk saree under ₹5000"*), share DT Brand\'s Surat info, explain shipping/exchange & B2B KYC rules, or track your order.',
                        'hi-latn' => "Main aapki madad kar sakta hoon **sarees search** (*\"silk saree under ₹5000\"*), **DT Brand's Surat info**, **shipping/delivery**, **change/exchange**, ya **order tracking** me. Boliye kya jaanna hai?",
                        'hi-in' => 'मैं आपकी सिल्क/बनारसी साड़ियाँ खोजने, **DT Brand\'s** की जानकारी, रेट/कलेक्शन, शिपिंग व एक्सचेंज नियम, और ऑर्डर ट्रैक करने में मदद कर सकता हूँ। कृपया अपना सवाल लिखें!',
                        'gu-in' => 'હું આપને સાડી શોધવામાં, કલેક્શન/રેટ, શિપિંગ/B2B KYC નિયમો અને ઓર્ડર ટ્રેકિંગમાં મદદ કરી શકું છું. જણાવો શું જાણવું છે?',
                        'mr-in' => 'मी तुम्हाला सिल्क/बनारसी साड्या शोधण्यात, **DT Brand\'s** ची माहिती, किंमत रेंज, शिपिंग/एक्सचेंज नियम आणि ऑर्डर ट्रॅक करण्यात मदत करू शकतो. सांगा काय जाणून घ्यायचे आहे?',
                        'bn-in' => 'আমি আপনাকে সিল্ক/বেনারসি শাড়ি খোঁজা, দাম/কালেকশন, শিপিং/এক্সচেঞ্জ নিয়ম এবং অর্ডার ট্র্যাক করতে সাহায্য করতে পারি।',
                        'ta-in' => 'சில்க்/பனாரசி புடவைகள், விலை/கலெக்ஷன், ஷிப்பிங்/எக்ஸ்சேஞ்ச் விதிகள் மற்றும் ஆர்டர் டிராக்கிங்கில் நான் உதவ முடியும்.',
                        'te-in' => 'సిల్క్/బనారసీ చీరలు, ధర/కలెక్షన్, షిప్పింగ్/ఎక్స్ఛేంజ్ నియమాలు మరియు ఆర్డర్ ట్రాకింగ్‌లో నేను సహాయం చేయగలను.',
                        'kn-in' => 'ಸಿಲ್ಕ್/ಬನಾರಸಿ ಸೀರೆಗಳು, ಬೆಲೆ/ಕಲೆಕ್ಷನ್, ಶಿಪ್ಪಿಂಗ್/ಎಕ್ಸ್‌ಚೇಂಜ್ ನಿಯಮಗಳು ಮತ್ತು ಆರ್ಡರ್ ಟ್ರ್ಯಾಕಿಂಗ್‌ನಲ್ಲಿ ನಾನು ಸಹಾಯ ಮಾಡಬಲ್ಲೆ.',
                        'ml-in' => 'സിൽക്ക്/ബനാറസി സാരികൾ, വില/കളക്ഷൻ, ഷിപ്പിംഗ്/എക്സ്ചേഞ്ച് നിയമങ്ങൾ, ഓർഡർ ട്രാക്കിംഗ് എന്നിവയിൽ എനിക്ക് സഹായിക്കാനാകും.',
                        'pa-in' => 'ਮੈਂ ਸਿਲਕ/ਬਨਾਰਸੀ ਸਾੜ੍ਹੀਆਂ, ਕੀਮਤ/ਕਲੈਕਸ਼ਨ, ਸ਼ਿਪਿੰਗ/ਐਕਸਚੇਂਜ ਨਿਯਮਾਂ ਅਤੇ ਆਰਡਰ ਟਰੈਕਿੰਗ ਵਿੱਚ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ।',
                        'or-in' => 'ମୁଁ ସିଲ୍କ/ବନାରସୀ ଶାଢ଼ୀ, ଦାମ/କଲେକ୍ସନ, ଶିପିଂ/ଏକ୍ସଚେଞ୍ଜ ନିୟମ ଏବଂ ଅର୍ଡର ଟ୍ରାକିଂରେ ସାହାଯ୍ୟ କରିପାରିବି।',
                        'ur-in' => 'میں سلک/بنارسی ساڑھیاں تلاش کرنے، قیمت/کلیکشن، شپنگ/ایکسچینج اصول اور آرڈر ٹریکنگ میں مدد کر سکتا ہوں۔',
                    ];
                    $replyText = $fbMap[$activeLangKey] ?? $fbMap['en-in'];
                }
            }
        }

        // Optional LLM phrasing only from verified server facts
        $llmUsed = false;
        $providerKey = 'deterministic';
        $modelId = '';
        $tokensUsed = 0;
        $langMap = [
            'en-in' => 'English (India)',
            'hi-in' => 'Hindi (Devanagari script, natural warm tone)',
            'hi-latn' => 'Hinglish (Hindi written in English script, friendly natural tone)',
            'gu-in' => 'Gujarati (Gujarati script, natural warm Surat boutique tone)',
            'mr-in' => 'Marathi (Devanagari script, natural warm tone)',
            'bn-in' => 'Bengali (Bengali script, natural warm tone)',
            'ta-in' => 'Tamil (Tamil script, natural polite tone)',
            'te-in' => 'Telugu (Telugu script, natural polite tone)',
            'kn-in' => 'Kannada (Kannada script, natural polite tone)',
            'ml-in' => 'Malayalam (Malayalam script, natural polite tone)',
            'pa-in' => 'Punjabi (Gurmukhi script, warm polite tone)',
            'or-in' => 'Odia (Odia script, natural polite tone)',
            'ur-in' => 'Urdu (Urdu script, courteous tone)',
        ];
        $langCode = strtolower(trim((string)($ctx['language'] ?? '')));
        $langInstr = isset($langMap[$langCode]) ? "\nRESPONSE LANGUAGE: Reply strictly in {$langMap[$langCode]}. Keep SKUs, order numbers and ₹ amounts accurate." : '';
        $llm = $this->callLlmGrounded(
            'You are a warm, human-like stylist & concierge for DT Brand\'s & Jai Hanuman Tex (Surat, Gujarat). Speak naturally like a friendly boutique advisor (never robotic). Use ONLY the verified FACTS below — never invent prices, discounts, certifications, order statuses, or B2B trade rates. Keep answers short, helpful, and natural for voice readout.' . $langInstr,
            "USER ROLE: {$role}\nCURRENT MESSAGE: {$cleanMsg}\nVERIFIED FACTS:\n" . implode("\n", $facts)
        );
        if ($llm !== null) {
            $replyText = $llm['text'];
            $llmUsed = true;
            $providerKey = $llm['provider'];
            $modelId = $llm['model'];
            $tokensUsed = $llm['tokens'];
        }

        $latencyMs = (int)max(1, round((microtime(true) - $t0) * 1000));
        $sessionKey = trim((string)($ctx['session_key'] ?? ''));
        $attName = trim((string)($ctx['attachment_name'] ?? ''));
        $attType = trim((string)($ctx['attachment_type'] ?? ''));
        $convId = $this->persistChatTurn($sessionKey, $role, $customerId, $channel, $cleanMsg, $replyText, $items, $attName, $attType);
        $this->logAction([
            'conversation_id' => $convId,
            'channel' => $channel,
            'actor_role' => $role,
            'actor_id' => $customerId ?: null,
            'provider_key' => $providerKey,
            'model_id' => $modelId,
            'prompt_preview' => $cleanMsg,
            'tool_called' => $toolCalled,
            'action_risk' => 'read',
            'status' => 'completed',
            'tokens_used' => $tokensUsed,
            'latency_ms' => $latencyMs,
        ]);

        return [
            'success' => true,
            'conversation_id' => $convId,
            'reply' => $replyText,
            'tool_called' => $toolCalled,
            'llm_used' => $llmUsed,
            'provider' => $providerKey,
            'detected_language' => $ctx['detected_language'] ?? null,
            'products' => $items,
            'order' => $orderInfo,
            'handoff_suggested' => $handoffSuggested,
            'handoff_url' => 'https://api.whatsapp.com/send?phone=917046363528&text=' . rawurlencode('Namaste DT Brands Team, I need concierge help regarding: ' . $cleanMsg),
            'latency_ms' => $latencyMs,
        ];
    }

    /**
     * Admin natural-language command console (grounded reads + approval-gated low-risk writes).
     */
    public function handleAdminCommand(string $prompt, int $adminId): array
    {
        $t0 = microtime(true);
        $clean = trim($prompt);
        if ($clean === '') {
            return ['success' => false, 'status_code' => 400, 'message' => 'Command prompt is required.'];
        }
        if ($this->isKillSwitchActive()) {
            return ['success' => false, 'status_code' => 423, 'message' => 'Emergency AI kill switch is active.'];
        }
        if (self::detectPromptInjection($clean)) {
            $this->logAction([
                'channel' => 'admin',
                'actor_role' => 'admin',
                'actor_id' => $adminId,
                'prompt_preview' => $clean,
                'tool_called' => 'guard_block',
                'action_risk' => 'blocked',
                'status' => 'blocked',
            ]);
            return ['success' => false, 'status_code' => 400, 'message' => 'Blocked unsafe prompt payload.'];
        }
        if (!$this->dbReady()) {
            return ['success' => false, 'status_code' => 503, 'message' => 'Database unavailable for AI analytics tools.'];
        }

        $lower = strtolower($clean);
        $data = [];
        $toolCalled = 'admin_overview';
        $reply = '';
        $proposal = null;

        if (preg_match('/\b(refund|delete|drop|deploy|merge|secret|rotate|password|grant admin|credit limit)\b/i', $lower)) {
            $toolCalled = 'human_only_policy';
            $reply = 'Security Policy: Financial refunds, record deletions, role/permission grants, secret rotations, and live deployments cannot be executed by AI commands. Please perform those manually in their audited admin views.';
        } elseif (preg_match('/\b(low[- ]?stock|restock|inventory alert|out of stock)\b/i', $lower)) {
            $toolCalled = 'low_stock_report';
            $rows = Database::query("SELECT id, sku, title, stock_qty, retail_price FROM products WHERE stock_qty <= 25 AND status != 'draft' ORDER BY stock_qty ASC LIMIT 15");
            $data = $rows;
            $reply = empty($rows)
                ? 'All active SKUs currently have more than 25 units in stock.'
                : 'Found ' . count($rows) . ' active low-stock SKUs (<=25 pcs): ' . implode(', ', array_map(static fn ($r) => "{$r['sku']} ({$r['stock_qty']})", array_slice($rows, 0, 6)));
        } elseif (preg_match('/\b(pending|shipment|dispatch|awb|unfulfilled|queue)\b/i', $lower)) {
            $toolCalled = 'pending_shipments_report';
            $rows = Database::query("SELECT id, order_number, customer_name, total_amount, payment_status, fulfillment_status, created_at FROM orders WHERE LOWER(COALESCE(fulfillment_status,'pending')) IN ('pending','processing') ORDER BY id DESC LIMIT 15");
            $data = $rows;
            $reply = empty($rows) ? 'No pending dispatch orders right now.' : count($rows) . ' order(s) awaiting packing or dispatch.';
        } elseif (preg_match('/\b(failed|error|payment fail)\b/i', $lower)) {
            $toolCalled = 'failed_payments_report';
            $rows = Database::query("SELECT id, order_number, gateway, amount, status, created_at FROM payment_transactions WHERE LOWER(COALESCE(status,'')) = 'failed' ORDER BY id DESC LIMIT 15");
            $data = $rows;
            $reply = empty($rows) ? 'No failed payment transactions recorded.' : count($rows) . ' failed payment transaction(s) found.';
        } elseif (preg_match('/\b(reseller|wholesale|kyc|pending customer|top)\b/i', $lower)) {
            $toolCalled = 'b2b_customers_report';
            $pending = Database::query("SELECT id, name, phone, type, status, created_at FROM customers WHERE status = 'pending' ORDER BY id DESC LIMIT 10");
            $topResellers = Database::query("SELECT id, name, type, lifetime_spend FROM customers WHERE type = 'reseller' ORDER BY lifetime_spend DESC LIMIT 10");
            $data = ['pending_kyc' => $pending, 'top_resellers' => $topResellers];
            $reply = 'Pending B2B KYC queue: ' . count($pending) . ' account(s). Registered resellers listed: ' . count($topResellers) . '.';
        } elseif (preg_match('/\b(audit\s*flag|propose\s*seo|draft\s*seo|seo\s*for)\b/i', $lower)) {
            $toolCalled = 'propose_seo_draft';
            $subjectName = trim(preg_replace('/^.*?(?:seo\s*for|draft\s*seo)\s*/i', '', $clean)) ?: 'Store Catalogue';
            $draft = $this->generateCopy('seo', $subjectName, '/shop');
            $token = 'apr_' . bin2hex(random_bytes(12));
            $expiresAt = gmdate('Y-m-d H:i:s', time() + 900);
            $sealedSnapshot = [
                'tool_called' => $toolCalled,
                'action_type' => 'save_seo_meta',
                'page_route' => '/shop',
                'meta_title' => (string)($draft['title'] ?? ''),
                'meta_description' => (string)($draft['description'] ?? ''),
                'meta_keywords' => (string)($draft['keywords'] ?? ''),
                'proposed_by' => $adminId,
                'expires_at' => $expiresAt,
            ];
            $snapshotJson = (string)json_encode($sealedSnapshot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $snapshotHash = hash('sha256', $snapshotJson);
            $sealedSnapshot['snapshot_hash'] = $snapshotHash;
            $this->persistProposalSnapshot($token, $sealedSnapshot);

            $data = ['draft' => $draft, 'page_route' => '/shop', 'snapshot_hash' => $snapshotHash, 'expires_at' => $expiresAt];
            $proposal = [
                'approval_token' => $token,
                'action_type' => 'save_seo_meta',
                'risk' => 'low',
                'page_route' => '/shop',
                'snapshot_hash' => $snapshotHash,
                'expires_at' => $expiresAt,
                'preview' => $draft,
                'requires_confirmation' => true,
            ];
            $reply = 'Prepared sealed SEO meta draft preview (expires ' . $expiresAt . ' UTC; approval required before saving).';
            $this->logAction([
                'channel' => 'admin',
                'actor_role' => 'admin',
                'actor_id' => $adminId,
                'prompt_preview' => $clean,
                'tool_called' => $toolCalled,
                'action_risk' => 'write_proposal',
                'approval_token' => $token,
                'status' => 'pending_approval',
            ]);
            return [
                'success' => true,
                'reply' => $reply,
                'tool_called' => $toolCalled,
                'data' => $data,
                'proposal' => $proposal,
            ];
        } else {
            $toolCalled = 'sales_executive_summary';
            $summary = ReportManager::getSummaryKpis('30d');
            $data = $summary;
            $reply = sprintf(
                'Last 30d DB Summary: Gross Sale ₹%s across %d orders, Net Profit ₹%s, GST ₹%s.',
                number_format((float)($summary['gross_revenue'] ?? 0), 2),
                (int)($summary['total_orders'] ?? 0),
                number_format((float)($summary['net_profit'] ?? 0), 2),
                number_format((float)($summary['gst_collected'] ?? 0), 2)
            );
        }

        $llmUsed = false;
        $providerKey = 'deterministic';
        $modelId = '';
        $tokensUsed = 0;
        if ($toolCalled !== 'human_only_policy') {
            $llm = $this->callLlmGrounded(
                'You are DT Brand\'s & Jai Hanuman Tex Admin Business Copilot. Answer concisely using ONLY the verified database tool output below. Never invent numbers, order IDs, customer details, or claim write actions were executed.',
                "ADMIN QUESTION: {$clean}\nTOOL: {$toolCalled}\nBASELINE SUMMARY: {$reply}\nVERIFIED DB DATA:\n" . substr((string)json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), 0, 3500)
            );
            if ($llm !== null) {
                $reply = $llm['text'];
                $llmUsed = true;
                $providerKey = (string)$llm['provider'];
                $modelId = (string)($llm['model'] ?? '');
                $tokensUsed = (int)($llm['tokens'] ?? 0);
            }
        }

        $latencyMs = (int)max(1, round((microtime(true) - $t0) * 1000));
        $this->logAction([
            'channel' => 'admin',
            'actor_role' => 'admin',
            'actor_id' => $adminId,
            'provider_key' => $providerKey,
            'model_id' => $modelId,
            'prompt_preview' => $clean,
            'tool_called' => $toolCalled,
            'action_risk' => 'read',
            'status' => 'completed',
            'tokens_used' => $tokensUsed,
            'latency_ms' => $latencyMs,
        ]);

        return [
            'success' => true,
            'reply' => $reply,
            'tool_called' => $toolCalled,
            'llm_used' => $llmUsed,
            'provider' => $providerKey,
            'model_id' => $modelId,
            'tokens_used' => $tokensUsed,
            'data' => $data,
            'proposal' => $proposal,
            'latency_ms' => $latencyMs,
        ];
    }

    private function persistProposalSnapshot(string $token, array $snapshot): void
    {
        if (!$this->dbReady() || !$this->tableExists('settings')) {
            return;
        }
        $keyName = 'ai_proposal_' . preg_replace('/[^a-zA-Z0-9_-]/', '', $token);
        $val = (string)json_encode($snapshot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        try {
            $cols = [];
            if ($this->isSqlite()) {
                foreach ($this->pdo->query('PRAGMA table_info(settings)')->fetchAll(PDO::FETCH_ASSOC) as $r) {
                    $cols[] = (string)($r['name'] ?? '');
                }
            } else {
                foreach ($this->pdo->query('SHOW COLUMNS FROM settings')->fetchAll(PDO::FETCH_ASSOC) as $r) {
                    $cols[] = (string)($r['Field'] ?? '');
                }
            }
            $keyCol = in_array('key_name', $cols, true) ? 'key_name' : 'setting_key';
            $valCol = in_array('value', $cols, true) ? 'value' : 'setting_value';
            $insCols = [$keyCol, $valCol];
            $insVals = [$keyName, $val];
            if (in_array('value_text', $cols, true)) {
                $insCols[] = 'value_text';
                $insVals[] = $val;
            }
            $placeholders = implode(', ', array_fill(0, count($insCols), '?'));
            $st = $this->pdo->prepare('INSERT INTO settings (' . implode(', ', $insCols) . ") VALUES ({$placeholders})");
            $st->execute($insVals);
        } catch (\Throwable $e) {
            error_log('AiManager persistProposalSnapshot failed: ' . $e->getMessage());
        }
    }

    private function loadProposalSnapshot(string $token): ?array
    {
        if (!$this->dbReady() || !$this->tableExists('settings')) {
            return null;
        }
        $keyName = 'ai_proposal_' . preg_replace('/[^a-zA-Z0-9_-]/', '', $token);
        try {
            $cols = [];
            if ($this->isSqlite()) {
                foreach ($this->pdo->query('PRAGMA table_info(settings)')->fetchAll(PDO::FETCH_ASSOC) as $r) {
                    $cols[] = (string)($r['name'] ?? '');
                }
            } else {
                foreach ($this->pdo->query('SHOW COLUMNS FROM settings')->fetchAll(PDO::FETCH_ASSOC) as $r) {
                    $cols[] = (string)($r['Field'] ?? '');
                }
            }
            $keyCol = in_array('key_name', $cols, true) ? 'key_name' : 'setting_key';
            $valCol = in_array('value', $cols, true) ? 'value' : 'setting_value';
            $st = $this->pdo->prepare("SELECT {$valCol} FROM settings WHERE {$keyCol} = ? LIMIT 1");
            $st->execute([$keyName]);
            $raw = $st->fetchColumn();
            $dec = is_string($raw) ? json_decode($raw, true) : null;
            return is_array($dec) ? $dec : null;
        } catch (\Throwable $e) {
            return null;
        }
    }

    public function confirmProposal(string $token, int $adminId, array $payload = []): array
    {
        if (!$this->dbReady() || !$this->tableExists('ai_action_logs')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'AI governance log unavailable.'];
        }
        $cleanTok = trim($token);
        if ($cleanTok === '') {
            return ['success' => false, 'status_code' => 400, 'message' => 'approval_token is required.'];
        }

        try {
            if (!$this->pdo->inTransaction()) {
                $this->pdo->beginTransaction();
            }

            $st = $this->pdo->prepare("SELECT * FROM ai_action_logs WHERE approval_token = ? AND status = 'pending_approval' LIMIT 1");
            $st->execute([$cleanTok]);
            $row = $st->fetch(PDO::FETCH_ASSOC);
            if (!$row) {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                return ['success' => false, 'status_code' => 404, 'message' => 'No pending proposal found for token.'];
            }

            // Only allowlisted low-risk write tools may confirm
            $tool = (string)$row['tool_called'];
            if ($tool !== 'propose_seo_draft') {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                return ['success' => false, 'status_code' => 403, 'message' => 'Action is not allowlisted for automated confirmation.'];
            }

            // Atomic conditional claim so concurrent double-confirms cannot succeed twice
            $claim = $this->pdo->prepare("UPDATE ai_action_logs SET status = 'executing', approved_by = ? WHERE id = ? AND status = 'pending_approval'");
            $claim->execute([$adminId, (int)$row['id']]);
            if ($claim->rowCount() !== 1) {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                return ['success' => false, 'status_code' => 409, 'message' => 'Proposal was already claimed or is no longer pending.'];
            }

            // Bind confirmation to immutable sealed snapshot created during proposal phase
            $snapshot = $this->loadProposalSnapshot($cleanTok);
            if ($snapshot === null) {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                return ['success' => false, 'status_code' => 409, 'message' => 'Sealed proposal snapshot is missing or invalid; confirmation aborted.'];
            }
            $expiresAt = (string)($snapshot['expires_at'] ?? '');
            if ($expiresAt === '' || strtotime($expiresAt . ' UTC') < time()) {
                $this->pdo->prepare("UPDATE ai_action_logs SET status = 'expired' WHERE id = ?")->execute([(int)$row['id']]);
                if ($this->pdo->inTransaction()) {
                    $this->pdo->commit();
                }
                return ['success' => false, 'status_code' => 410, 'message' => 'Proposal approval token has expired.'];
            }

            // Verify caller did not attempt to swap route, title, description, or snapshot_hash
            if (!empty($payload['snapshot_hash']) && !hash_equals((string)($snapshot['snapshot_hash'] ?? ''), (string)$payload['snapshot_hash'])) {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                return ['success' => false, 'status_code' => 409, 'message' => 'Proposal snapshot_hash mismatch; refusing altered payload.'];
            }
            if (isset($payload['page_route']) && trim((string)$payload['page_route']) !== '' && trim((string)$payload['page_route']) !== (string)($snapshot['page_route'] ?? '')) {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                return ['success' => false, 'status_code' => 409, 'message' => 'Proposal page_route mismatch against sealed draft.'];
            }
            if (isset($payload['meta_title']) && trim((string)$payload['meta_title']) !== '' && trim((string)$payload['meta_title']) !== (string)($snapshot['meta_title'] ?? '')) {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                return ['success' => false, 'status_code' => 409, 'message' => 'Proposal meta_title mismatch against sealed draft.'];
            }

            $route = trim((string)($snapshot['page_route'] ?? ''));
            $metaTitle = trim((string)($snapshot['meta_title'] ?? ''));
            $metaDesc = trim((string)($snapshot['meta_description'] ?? ''));
            $metaKw = trim((string)($snapshot['meta_keywords'] ?? ''));
            if ($route === '' || $metaTitle === '') {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                return ['success' => false, 'status_code' => 422, 'message' => 'Sealed SEO proposal lacks required route or meta_title.'];
            }

            $seoTable = $this->tableExists('seo_metadata') ? 'seo_metadata' : ($this->tableExists('cms_seo') ? 'cms_seo' : null);
            if ($seoTable === null) {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                return ['success' => false, 'status_code' => 503, 'message' => 'SEO metadata table is unavailable; proposal not marked executed.'];
            }

            $chk = $this->pdo->prepare("SELECT id FROM {$seoTable} WHERE page_route = ? LIMIT 1");
            $chk->execute([$route]);
            $exId = $chk->fetchColumn();
            if ($exId) {
                $this->pdo->prepare("UPDATE {$seoTable} SET meta_title = ?, meta_description = ?, meta_keywords = ? WHERE id = ?")
                    ->execute([$metaTitle, $metaDesc, $metaKw, (int)$exId]);
            } else {
                $this->pdo->prepare("INSERT INTO {$seoTable} (page_route, meta_title, meta_description, meta_keywords) VALUES (?, ?, ?, ?)")
                    ->execute([$route, $metaTitle, $metaDesc, $metaKw]);
            }

            $this->pdo->prepare("UPDATE ai_action_logs SET status = 'executed', approved_by = ? WHERE id = ?")
                ->execute([$adminId, (int)$row['id']]);
            if ($this->pdo->inTransaction()) {
                $this->pdo->commit();
            }
            try {
                AuditManager::getInstance()->log([
                    'category' => 'ai',
                    'action' => 'confirm_ai_proposal',
                    'entity_type' => $seoTable,
                    'entity_id' => $route,
                    'new_value' => $metaTitle,
                    'admin_id' => $adminId,
                    'status' => 'success',
                ]);
            } catch (\Throwable $e) {
            }
            return ['success' => true, 'page_route' => $route, 'table' => $seoTable, 'message' => 'Proposed action verified and executed cleanly.'];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            return ['success' => false, 'status_code' => 500, 'message' => 'Failed to verify and execute AI proposal: ' . $e->getMessage()];
        }
    }

    /**
     * Factual copy/SEO generator (replaces fake DT-051 random strings).
     */
    public function generateCopy(string $kind, string $name, string $slug = '', array $extra = []): array
    {
        $cleanName = trim(strip_tags($name)) ?: 'DT Brand\'s Collection';
        $cleanSlug = trim(strip_tags($slug)) ?: '/';
        $fabric = trim(strip_tags((string)($extra['fabric'] ?? '')));
        $weave = trim(strip_tags((string)($extra['weave'] ?? '')));
        $skuCount = 0;
        if ($this->dbReady() && $this->tableExists('products')) {
            try {
                $catCol = ($this->pdo && strtolower((string)$this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME)) === 'mysql')
                    ? "COALESCE(category_name, '')"
                    : "COALESCE(category_name, '')";
                $st = $this->pdo->prepare("SELECT COUNT(*) FROM products WHERE status != 'draft' AND (LOWER({$catCol}) LIKE ? OR LOWER(COALESCE(title,'')) LIKE ?)");
                $pat = '%' . strtolower($cleanName) . '%';
                $st->execute([$pat, $pat]);
                $skuCount = (int)$st->fetchColumn();
            } catch (\Throwable $e) {
            }
        }

        $title = mb_substr("{$cleanName} Catalogue | DT Brand's & Jai Hanuman Tex", 0, 60);
        $detailBits = array_filter([$fabric !== '' ? "Fabric: {$fabric}" : '', $weave !== '' ? "Weave: {$weave}" : '', $skuCount > 0 ? "{$skuCount} active catalogue SKU(s)" : '']);
        $detailLine = !empty($detailBits) ? ' (' . implode(', ', $detailBits) . ')' : '';
        $description = mb_substr("Browse {$cleanName}{$detailLine} from DT Brand's & Jai Hanuman Tex in Surat. Verified tier pricing for retail, reseller, retailer, and wholesale accounts.", 0, 160);
        $keywords = strtolower($cleanName) . ', dt brands, jai hanuman tex, surat textile, ethnic wear';
        $bannerTitle = $cleanName;
        $bannerSubtitle = 'Browse active catalogue selections directly from our Surat depot.';
        $bannerCta = 'Explore Catalogue';

        $source = 'rule_based_draft';
        $providerKey = 'deterministic';
        $modelId = '';
        $tokensUsed = 0;
        $aiConfigured = ($this->getActiveConfiguredProvider() !== null);
        $tCopy0 = microtime(true);

        $llm = $this->callLlmGrounded(
            'Write clean e-commerce copy JSON ONLY with keys title, description, keywords, banner_title, banner_subtitle, banner_cta. Use ONLY facts provided; never claim third-party certifications like Silk Mark unless explicitly stated.',
            json_encode(['kind' => $kind, 'name' => $cleanName, 'slug' => $cleanSlug, 'fabric' => $fabric, 'weave' => $weave, 'active_skus' => $skuCount])
        );
        if ($llm !== null) {
            $stripped = trim((string)preg_replace('/^```(?:json)?|```$/m', '', $llm['text']));
            $jsonStr = $stripped;
            if (preg_match('/\{[\s\S]*\}/', $stripped, $m)) {
                $jsonStr = $m[0];
            }
            $parsed = json_decode($jsonStr, true);
            if (is_array($parsed)) {
                $title = mb_substr(trim((string)($parsed['title'] ?? ($parsed['meta_title'] ?? $title))), 0, 60);
                $description = mb_substr(trim((string)($parsed['description'] ?? ($parsed['meta_description'] ?? $description))), 0, 160);
                $keywords = trim((string)($parsed['keywords'] ?? ($parsed['meta_keywords'] ?? $keywords)));
                $bannerTitle = trim((string)($parsed['banner_title'] ?? $bannerTitle));
                $bannerSubtitle = trim((string)($parsed['banner_subtitle'] ?? $bannerSubtitle));
                $bannerCta = trim((string)($parsed['banner_cta'] ?? $bannerCta));
                $source = 'llm';
                $providerKey = $llm['provider'];
                $modelId = (string)($llm['model'] ?? '');
                $tokensUsed = (int)($llm['tokens'] ?? 0);
            }
        }
        $this->logAction([
            'channel' => 'admin',
            'actor_role' => 'admin',
            'provider_key' => $providerKey,
            'model_id' => $modelId,
            'prompt_preview' => "generate_copy({$kind}): " . mb_substr($cleanName, 0, 120),
            'tool_called' => 'generate_copy',
            'action_risk' => 'read',
            'status' => 'completed',
            'tokens_used' => $tokensUsed,
            'latency_ms' => (int)max(1, round((microtime(true) - $tCopy0) * 1000)),
        ]);

        return [
            'success' => true,
            'kind' => $kind,
            'source' => $source,
            'ai_configured' => $aiConfigured,
            'provider' => $providerKey,
            'model_id' => $modelId,
            'tokens_used' => $tokensUsed,
            'title' => $title,
            'description' => $description,
            'keywords' => $keywords,
            'banner_title' => $bannerTitle,
            'banner_subtitle' => $bannerSubtitle,
            'banner_cta' => $bannerCta,
            'note' => $source === 'llm'
                ? "Generated via {$providerKey}" . ($modelId !== '' ? " ({$modelId})" : '') . '.'
                : 'Rule-based factual draft from current catalogue fields (configure an AI Provider in Admin -> AI Command Center for live LLM generation).',
        ];
    }

    public function getRecentLogs(int $limit = 50): array
    {
        if (!$this->dbReady() || !$this->tableExists('ai_action_logs')) {
            return [];
        }
        $lim = max(1, min(200, $limit));
        return $this->pdo->query("SELECT * FROM ai_action_logs ORDER BY id DESC LIMIT {$lim}")->fetchAll(PDO::FETCH_ASSOC) ?: [];
    }
}

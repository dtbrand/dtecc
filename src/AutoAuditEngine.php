<?php
declare(strict_types=1);

namespace DTBrand;

require_once __DIR__ . '/Database.php';
require_once __DIR__ . '/ThemeCustomizer.php';
require_once __DIR__ . '/AuditManager.php';

use PDO;

/**
 * AutoAuditEngine — Continuous System Verification, Controlled Safe Auto-Repair & Automation Rules
 * DT Brand's & Jai Hanuman Tex (U10 / AUD-AI-01..AUD-AI-02 & U11 / AUTO-01)
 */
class AutoAuditEngine
{
    private static ?self $instance = null;
    private ?PDO $pdo = null;

    private const SAFE_REPAIR_ACTIONS = [
        'sync_product_stock_status',
        'purge_expired_resets',
        'purge_expired_rate_limits',
        'requeue_eligible_webhook',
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

    private function tableExists(string $table): bool
    {
        if (!$this->dbReady()) {
            return false;
        }
        try {
            $drv = strtolower((string)$this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME));
            if ($drv === 'sqlite') {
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

    /**
     * Execute comprehensive health & integrity scan without fabricating "100% healthy".
     */
    public function runAudit(string $triggerSource = 'manual', bool $applySafeRepairs = false, ?int $adminId = null): array
    {
        $startedAt = date('Y-m-d H:i:s');
        $runUid = 'aud_' . date('YmdHis') . '_' . bin2hex(random_bytes(3));
        $checked = 0;
        $passed = 0;
        $failed = 0;
        $skipped = 0;
        $findings = [];
        $repairsExecuted = [];

        if (!$this->dbReady()) {
            return [
                'success' => false,
                'status_code' => 503,
                'overall_health' => 'unavailable',
                'checked_count' => 0,
                'passed_count' => 0,
                'failed_count' => 1,
                'skipped_count' => 8,
                'message' => 'Audit aborted cleanly: primary database connection is unavailable.',
            ];
        }

        // Check 1: Required schema tables exist
        $checked++;
        $requiredTables = ['products', 'orders', 'customers', 'audit_runs', 'audit_findings', 'audit_repair_proposals', 'wa_conversations', 'theme_versions', 'ai_providers'];
        $missingTbls = array_values(array_filter($requiredTables, fn ($t) => !$this->tableExists($t)));
        if (empty($missingTbls)) {
            $passed++;
        } else {
            $failed++;
            $findings[] = [
                'code' => 'AUD-SCHEMA-01',
                'category' => 'schema',
                'severity' => 'critical',
                'title' => 'Missing required platform database tables',
                'component' => implode(', ', $missingTbls),
                'details' => 'Run pending SQL migrations rather than creating tables at runtime.',
                'expected_state' => 'All parity tables present',
                'observed_state' => 'Missing: ' . implode(', ', $missingTbls),
                'remediation_type' => 'manual',
                'remediation_action' => 'run_migrations',
            ];
        }

        // Check 2: Product stock_qty vs status consistency (safe deterministic repair candidate)
        $checked++;
        $stockMismatchCnt = 0;
        $lowStockCnt = 0;
        if ($this->tableExists('products')) {
            $stockMismatchCnt = (int)$this->pdo->query("SELECT COUNT(*) FROM products WHERE (stock_qty <= 0 AND status = 'in_stock') OR (stock_qty > 0 AND status = 'out_of_stock')")->fetchColumn();
            $lowStockCnt = (int)$this->pdo->query("SELECT COUNT(*) FROM products WHERE stock_qty <= 25 AND status != 'draft'")->fetchColumn();
            if ($stockMismatchCnt === 0) {
                $passed++;
            } else {
                $failed++;
                $findings[] = [
                    'code' => 'AUD-STOCK-SYNC',
                    'category' => 'inventory',
                    'severity' => 'medium',
                    'title' => 'Product stock status out of sync with numeric stock_qty',
                    'component' => 'products',
                    'details' => "{$stockMismatchCnt} SKU(s) have stock_qty vs status mismatch.",
                    'expected_state' => '0 mismatches',
                    'observed_state' => "{$stockMismatchCnt} mismatched rows",
                    'remediation_type' => 'auto_safe',
                    'remediation_action' => 'sync_product_stock_status',
                ];
            }
            if ($lowStockCnt > 0) {
                $findings[] = [
                    'code' => 'AUD-LOW-STOCK',
                    'category' => 'inventory',
                    'severity' => 'low',
                    'title' => 'SKUs at or below safety threshold (25 units)',
                    'component' => 'admin/inventory/low-stock.php',
                    'details' => "{$lowStockCnt} active SKU(s) have <= 25 units available.",
                    'expected_state' => '> 25 units',
                    'observed_state' => "{$lowStockCnt} low stock SKU(s)",
                    'remediation_type' => 'proposal_only',
                    'remediation_action' => 'review_low_stock_restock',
                ];
            }
        } else {
            $skipped++;
        }

        // Check 3: Failed webhooks backlog
        $checked++;
        if ($this->tableExists('webhook_events')) {
            $failedWebhooks = (int)$this->pdo->query("SELECT COUNT(*) FROM webhook_events WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts, 0) < 3")->fetchColumn();
            if ($failedWebhooks === 0) {
                $passed++;
            } else {
                $failed++;
                $findings[] = [
                    'code' => 'AUD-WEBHOOK-FAIL',
                    'category' => 'integrations',
                    'severity' => 'high',
                    'title' => 'Failed inbound webhook events eligible for retry',
                    'component' => 'webhook_events',
                    'details' => "{$failedWebhooks} failed webhook event(s) with attempts < 3.",
                    'expected_state' => '0 pending retries',
                    'observed_state' => "{$failedWebhooks} failed",
                    'remediation_type' => 'auto_safe',
                    'remediation_action' => 'requeue_eligible_webhook',
                ];
            }
        } else {
            $skipped++;
        }

        // Check 4: Expired password resets & stale rate limits cleanup
        $checked++;
        $staleResets = 0;
        if ($this->tableExists('password_resets')) {
            $nowStr = date('Y-m-d H:i:s');
            $st = $this->pdo->prepare('SELECT COUNT(*) FROM password_resets WHERE expires_at < ?');
            $st->execute([$nowStr]);
            $staleResets = (int)$st->fetchColumn();
            if ($staleResets === 0) {
                $passed++;
            } else {
                $failed++;
                $findings[] = [
                    'code' => 'AUD-EXPIRED-RESETS',
                    'category' => 'security',
                    'severity' => 'low',
                    'title' => 'Expired password reset tokens awaiting purge',
                    'component' => 'password_resets',
                    'details' => "{$staleResets} expired reset token row(s) can be safely purged.",
                    'expected_state' => '0 expired rows',
                    'observed_state' => "{$staleResets} expired",
                    'remediation_type' => 'auto_safe',
                    'remediation_action' => 'purge_expired_resets',
                ];
            }
        } else {
            $skipped++;
        }

        // Check 5: Pending B2B KYC queue (proposal / human review only)
        $checked++;
        if ($this->tableExists('customers')) {
            $pendingKyc = (int)$this->pdo->query("SELECT COUNT(*) FROM customers WHERE LOWER(COALESCE(status,'')) = 'pending'")->fetchColumn();
            if ($pendingKyc === 0) {
                $passed++;
            } else {
                $passed++; // informational alert, not system defect
                $findings[] = [
                    'code' => 'AUD-KYC-QUEUE',
                    'category' => 'b2b',
                    'severity' => 'low',
                    'title' => 'B2B trade registrations awaiting manual KYC review',
                    'component' => 'admin/customers/pending.php',
                    'details' => "{$pendingKyc} account(s) in pending approval state (human review required).",
                    'expected_state' => 'Reviewed by staff',
                    'observed_state' => "{$pendingKyc} pending",
                    'remediation_type' => 'manual',
                    'remediation_action' => 'human_kyc_review',
                ];
            }
        } else {
            $skipped++;
        }

        // Check 6: Storefront local asset & include health
        $checked++;
        $assetScan = ThemeCustomizer::getInstance($this->pdo)->scanAssetsHealth();
        $brokenAssets = count($assetScan['broken_refs'] ?? []);
        if ($brokenAssets === 0) {
            $passed++;
        } else {
            $failed++;
            $findings[] = [
                'code' => 'AUD-BROKEN-ASSETS',
                'category' => 'assets',
                'severity' => 'medium',
                'title' => 'Broken local storefront asset references detected',
                'component' => 'assets/',
                'details' => json_encode($assetScan['broken_refs']),
                'expected_state' => '0 missing local assets',
                'observed_state' => "{$brokenAssets} missing refs",
                'remediation_type' => 'proposal_only',
                'remediation_action' => 'review_broken_assets',
            ];
        }

        // Check 7: Installer lockdown & critical .htaccess rules
        $checked++;
        $root = realpath(__DIR__ . '/..') ?: (__DIR__ . '/..');
        $ht = is_file($root . '/.htaccess') ? (string)file_get_contents($root . '/.htaccess') : '';
        $inst = is_file($root . '/install.php') ? (string)file_get_contents($root . '/install.php') : '';
        if (str_contains($inst, 'http_response_code(403)') && str_contains($ht, 'install\\.php')) {
            $passed++;
        } else {
            $failed++;
            $findings[] = [
                'code' => 'AUD-SEC-LOCKDOWN',
                'category' => 'security',
                'severity' => 'critical',
                'title' => 'Installer lockdown or .htaccess rule missing',
                'component' => 'install.php; .htaccess',
                'details' => 'Ensure install.php returns 403 and .htaccess denies install.php.',
                'expected_state' => 'HTTP 403 + Apache deny',
                'observed_state' => 'Missing rule',
                'remediation_type' => 'manual',
                'remediation_action' => 'lock_installer',
            ];
        }

        // Check 8: Cron / Integration visibility
        $checked++;
        if ($this->tableExists('ai_providers')) {
            $unconfCount = (int)$this->pdo->query("SELECT COUNT(*) FROM ai_providers WHERE last_status = 'unconfigured'")->fetchColumn();
            $passed++;
            if ($unconfCount > 0) {
                $findings[] = [
                    'code' => 'AUD-PROVIDERS-UNCONF',
                    'category' => 'integrations',
                    'severity' => 'low',
                    'title' => 'External AI providers currently unconfigured (using grounded deterministic fallback)',
                    'component' => 'admin/ai/',
                    'details' => "{$unconfCount} AI provider(s) lack live API keys.",
                    'expected_state' => 'Explicit status reported',
                    'observed_state' => "{$unconfCount} unconfigured",
                    'remediation_type' => 'manual',
                    'remediation_action' => 'configure_api_keys',
                ];
            }
        } else {
            $skipped++;
        }

        // Apply ONLY allowlisted deterministic safe repairs if explicitly requested
        if ($applySafeRepairs) {
            foreach ($findings as &$f) {
                if (($f['remediation_type'] ?? '') === 'auto_safe' && in_array((string)($f['remediation_action'] ?? ''), self::SAFE_REPAIR_ACTIONS, true)) {
                    $rep = $this->executeSafeRepair((string)$f['remediation_action'], $adminId);
                    if (!empty($rep['success'])) {
                        $f['status'] = 'auto_repaired';
                        $repairsExecuted[] = $rep;
                    }
                }
            }
            unset($f);
        }

        $hasCritical = false;
        foreach ($findings as $f) {
            if (($f['severity'] ?? '') === 'critical' && ($f['status'] ?? 'open') === 'open') {
                $hasCritical = true;
            }
        }
        $overall = $hasCritical ? 'degraded' : ($failed > 0 ? 'attention' : 'healthy');
        $completedAt = date('Y-m-d H:i:s');

        $runId = 0;
        if ($this->tableExists('audit_runs')) {
            $this->pdo->prepare('INSERT INTO audit_runs (run_uid, trigger_source, status, overall_health, checked_count, passed_count, failed_count, skipped_count, summary_json, started_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
                ->execute([$runUid, $triggerSource, 'completed', $overall, $checked, $passed, $failed, $skipped, json_encode(['repairs_executed' => count($repairsExecuted)]), $startedAt, $completedAt]);
            $runId = (int)$this->pdo->lastInsertId();
        }

        if ($this->tableExists('audit_findings')) {
            foreach ($findings as $f) {
                $status = (string)($f['status'] ?? (($f['remediation_type'] === 'proposal_only') ? 'proposed' : 'open'));
                $this->pdo->prepare('INSERT INTO audit_findings (run_id, code, category, severity, title, component, details, expected_state, observed_state, remediation_type, remediation_action, status, first_seen_at, last_seen_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
                    ->execute([
                        $runId ?: null,
                        $f['code'],
                        $f['category'],
                        $f['severity'],
                        $f['title'],
                        $f['component'],
                        $f['details'],
                        $f['expected_state'],
                        $f['observed_state'],
                        $f['remediation_type'],
                        $f['remediation_action'],
                        $status,
                        $completedAt,
                        $completedAt,
                        $status === 'auto_repaired' ? $completedAt : null,
                    ]);
                $findingId = (int)$this->pdo->lastInsertId();
                if ($this->tableExists('audit_repair_proposals') && $status === 'proposed') {
                    $this->pdo->prepare('INSERT INTO audit_repair_proposals (finding_id, action_key, title, risk_level, payload_json, before_state_json, status, proposed_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
                        ->execute([
                            $findingId ?: null,
                            $f['remediation_action'],
                            $f['title'],
                            $f['severity'],
                            json_encode(['component' => $f['component']]),
                            json_encode(['observed' => $f['observed_state']]),
                            'pending',
                            'auto_audit',
                            $completedAt,
                        ]);
                }
            }
        }

        return [
            'success' => true,
            'run_uid' => $runUid,
            'run_id' => $runId,
            'overall_health' => $overall,
            'checked_count' => $checked,
            'passed_count' => $passed,
            'failed_count' => $failed,
            'skipped_count' => $skipped,
            'findings' => $findings,
            'repairs_executed' => $repairsExecuted,
            'completed_at' => $completedAt,
        ];
    }

    private const SAFE_REPAIR_REQUIREMENTS = [
        'sync_product_stock_status' => 'products',
        'purge_expired_resets' => 'password_resets',
        'purge_expired_rate_limits' => 'rate_limits',
        'requeue_eligible_webhook' => 'webhook_events',
    ];

    private const KNOWN_AUTOMATION_RULES = [
        'daily_health_watchdog' => ['table' => 'audit_runs', 'description' => 'Daily System & Data Integrity Audit'],
        'low_stock_alert_digest' => ['table' => 'products', 'description' => 'Active low-stock SKU selector'],
        'b2b_pending_review_alert' => ['table' => 'customers', 'description' => 'Pending B2B KYC queue selector'],
        'daily_db_integrity_audit' => ['table' => 'audit_runs', 'description' => 'Daily read-only integrity audit summary'],
    ];

    /**
     * Strictly allowlisted idempotent safe remediation actions with precondition + transactional postcondition.
     */
    public function executeSafeRepair(string $actionKey, ?int $adminId = null): array
    {
        if (!$this->dbReady()) {
            return ['success' => false, 'status_code' => 503, 'source_state' => 'UNAVAILABLE', 'message' => 'Database unavailable.'];
        }
        if (!in_array($actionKey, self::SAFE_REPAIR_ACTIONS, true)) {
            return ['success' => false, 'status_code' => 403, 'message' => 'Action is not allowlisted for automated safe repair; human approval required.'];
        }

        $reqTable = self::SAFE_REPAIR_REQUIREMENTS[$actionKey] ?? '';
        if ($reqTable !== '' && !$this->tableExists($reqTable)) {
            return [
                'success' => false,
                'status_code' => 503,
                'source_state' => 'UNAVAILABLE',
                'action_key' => $actionKey,
                'missing_table' => $reqTable,
                'message' => "Required table '{$reqTable}' is unavailable for safe repair '{$actionKey}'.",
            ];
        }

        $affected = 0;
        $before = [];
        $after = [];
        $startedTx = false;

        try {
            if (!$this->pdo->inTransaction()) {
                $this->pdo->beginTransaction();
                $startedTx = true;
            }

            if ($actionKey === 'sync_product_stock_status') {
                $before['mismatched'] = (int)$this->pdo->query("SELECT COUNT(*) FROM products WHERE (stock_qty <= 0 AND status = 'in_stock') OR (stock_qty > 0 AND status = 'out_of_stock')")->fetchColumn();
                $st1 = $this->pdo->prepare("UPDATE products SET status = 'out_of_stock' WHERE stock_qty <= 0 AND status = 'in_stock'");
                $st1->execute();
                $st2 = $this->pdo->prepare("UPDATE products SET status = 'in_stock' WHERE stock_qty > 0 AND status = 'out_of_stock'");
                $st2->execute();
                $affected = $st1->rowCount() + $st2->rowCount();
                $after['mismatched'] = (int)$this->pdo->query("SELECT COUNT(*) FROM products WHERE (stock_qty <= 0 AND status = 'in_stock') OR (stock_qty > 0 AND status = 'out_of_stock')")->fetchColumn();
            } elseif ($actionKey === 'purge_expired_resets') {
                $now = date('Y-m-d H:i:s');
                $c = $this->pdo->prepare('SELECT COUNT(*) FROM password_resets WHERE expires_at < ?');
                $c->execute([$now]);
                $before['expired'] = (int)$c->fetchColumn();
                $d = $this->pdo->prepare('DELETE FROM password_resets WHERE expires_at < ?');
                $d->execute([$now]);
                $affected = $d->rowCount();
                $cAfter = $this->pdo->prepare('SELECT COUNT(*) FROM password_resets WHERE expires_at < ?');
                $cAfter->execute([$now]);
                $after['expired'] = (int)$cAfter->fetchColumn();
            } elseif ($actionKey === 'purge_expired_rate_limits') {
                $cutoff = time() - 3600;
                $c = $this->pdo->prepare('SELECT COUNT(*) FROM rate_limits WHERE window_start < ?');
                $c->execute([$cutoff]);
                $before['stale'] = (int)$c->fetchColumn();
                $d = $this->pdo->prepare('DELETE FROM rate_limits WHERE window_start < ?');
                $d->execute([$cutoff]);
                $affected = $d->rowCount();
                $cAfter = $this->pdo->prepare('SELECT COUNT(*) FROM rate_limits WHERE window_start < ?');
                $cAfter->execute([$cutoff]);
                $after['stale'] = (int)$cAfter->fetchColumn();
            } elseif ($actionKey === 'requeue_eligible_webhook') {
                $before['failed'] = (int)$this->pdo->query("SELECT COUNT(*) FROM webhook_events WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3")->fetchColumn();
                $u = $this->pdo->prepare("UPDATE webhook_events SET status = 'pending' WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3");
                $u->execute();
                $affected = $u->rowCount();
                $after['failed'] = (int)$this->pdo->query("SELECT COUNT(*) FROM webhook_events WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3")->fetchColumn();
            }

            if ($startedTx && $this->pdo->inTransaction()) {
                $this->pdo->commit();
            }
        } catch (\Throwable $e) {
            if ($startedTx && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            return [
                'success' => false,
                'status_code' => 500,
                'action_key' => $actionKey,
                'message' => 'Safe repair aborted due to SQL failure.',
            ];
        }

        $auditRecorded = false;
        try {
            AuditManager::getInstance()->log([
                'category' => 'system',
                'action' => 'auto_safe_repair_' . $actionKey,
                'entity_type' => 'audit_repair',
                'entity_id' => $actionKey,
                'old_value' => json_encode($before),
                'new_value' => json_encode($after),
                'admin_id' => $adminId,
                'status' => 'success',
            ]);
            $auditRecorded = true;
        } catch (\Throwable $e) {
            error_log('AutoAudit safe repair audit failed: ' . $e->getMessage());
        }

        return [
            'success' => true,
            'action_key' => $actionKey,
            'affected' => $affected,
            'before' => $before,
            'after' => $after,
            'audit_recorded' => $auditRecorded,
            'message' => "Safe repair {$actionKey} completed ({$affected} record(s)).",
        ];
    }

    public function getOverview(): array
    {
        if (!$this->dbReady()) {
            return ['success' => false, 'status_code' => 503, 'source_state' => 'UNAVAILABLE', 'message' => 'Database unavailable.'];
        }
        $runs = $this->tableExists('audit_runs') ? ($this->pdo->query('SELECT * FROM audit_runs ORDER BY id DESC LIMIT 10')->fetchAll(PDO::FETCH_ASSOC) ?: []) : [];
        $findings = $this->tableExists('audit_findings') ? ($this->pdo->query('SELECT * FROM audit_findings ORDER BY id DESC LIMIT 30')->fetchAll(PDO::FETCH_ASSOC) ?: []) : [];
        $proposals = $this->tableExists('audit_repair_proposals') ? ($this->pdo->query('SELECT * FROM audit_repair_proposals ORDER BY id DESC LIMIT 20')->fetchAll(PDO::FETCH_ASSOC) ?: []) : [];
        $rules = $this->tableExists('automation_rules') ? ($this->pdo->query('SELECT * FROM automation_rules ORDER BY id ASC')->fetchAll(PDO::FETCH_ASSOC) ?: []) : [];

        return [
            'success' => true,
            'source_state' => empty($runs) ? 'EMPTY' : 'REAL_DATA',
            'runs' => $runs,
            'findings' => $findings,
            'proposals' => $proposals,
            'automation_rules' => $rules,
        ];
    }

    public function reviewProposal(int $proposalId, string $decision, int $adminId, bool $executeAllowlisted = false): array
    {
        if (!$this->dbReady() || !$this->tableExists('audit_repair_proposals')) {
            return ['success' => false, 'status_code' => 503, 'source_state' => 'UNAVAILABLE', 'message' => 'Proposals table unavailable.'];
        }
        if (!in_array($decision, ['approved', 'rejected'], true)) {
            return ['success' => false, 'status_code' => 400, 'message' => 'Invalid proposal decision.'];
        }
        $st = $this->pdo->prepare('SELECT * FROM audit_repair_proposals WHERE id = ? LIMIT 1');
        $st->execute([$proposalId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return ['success' => false, 'status_code' => 404, 'message' => 'Proposal not found.'];
        }
        $curStatus = strtolower(trim((string)($row['status'] ?? 'pending')));
        if ($curStatus !== 'pending') {
            return [
                'success' => false,
                'status_code' => 409,
                'error' => 'proposal_already_reviewed',
                'current_status' => $curStatus,
                'message' => "Proposal #{$proposalId} has already been '{$curStatus}'.",
            ];
        }

        $now = date('Y-m-d H:i:s');
        $actionKey = trim((string)($row['action_key'] ?? ''));

        if ($decision === 'rejected') {
            $upd = $this->pdo->prepare("UPDATE audit_repair_proposals SET status = 'rejected', approved_by = ?, executed_at = NULL WHERE id = ? AND LOWER(status) = 'pending'");
            $upd->execute([$adminId, $proposalId]);
            if ($upd->rowCount() <= 0) {
                return ['success' => false, 'status_code' => 409, 'error' => 'proposal_already_reviewed', 'message' => 'Proposal state changed concurrently.'];
            }
            if (!empty($row['finding_id']) && $this->tableExists('audit_findings')) {
                $this->pdo->prepare("UPDATE audit_findings SET status = 'dismissed', resolved_at = ? WHERE id = ?")->execute([$now, (int)$row['finding_id']]);
            }
            return ['success' => true, 'status' => 'rejected', 'executed' => false, 'message' => "Proposal #{$proposalId} rejected."];
        }

        // Approval NEVER claims executed or sets resolved_at unless an allowlisted handler is explicitly executed and succeeds
        if ($executeAllowlisted && in_array($actionKey, self::SAFE_REPAIR_ACTIONS, true)) {
            $rep = $this->executeSafeRepair($actionKey, $adminId);
            if (empty($rep['success'])) {
                $this->pdo->prepare("UPDATE audit_repair_proposals SET status = 'failed', approved_by = ? WHERE id = ? AND LOWER(status) = 'pending'")
                    ->execute([$adminId, $proposalId]);
                return [
                    'success' => false,
                    'status_code' => (int)($rep['status_code'] ?? 500),
                    'status' => 'failed',
                    'executed' => false,
                    'message' => (string)($rep['message'] ?? 'Repair execution failed.'),
                ];
            }
            $upd = $this->pdo->prepare("UPDATE audit_repair_proposals SET status = 'executed', approved_by = ?, executed_at = ? WHERE id = ? AND LOWER(status) = 'pending'");
            $upd->execute([$adminId, $now, $proposalId]);
            if (!empty($row['finding_id']) && $this->tableExists('audit_findings')) {
                $this->pdo->prepare("UPDATE audit_findings SET status = 'auto_repaired', resolved_at = ? WHERE id = ?")->execute([$now, (int)$row['finding_id']]);
            }
            return ['success' => true, 'status' => 'executed', 'executed' => true, 'repair' => $rep, 'message' => "Proposal #{$proposalId} approved and executed."];
        }

        $upd = $this->pdo->prepare("UPDATE audit_repair_proposals SET status = 'approved', approved_by = ?, executed_at = NULL WHERE id = ? AND LOWER(status) = 'pending'");
        $upd->execute([$adminId, $proposalId]);
        if ($upd->rowCount() <= 0) {
            return ['success' => false, 'status_code' => 409, 'error' => 'proposal_already_reviewed', 'message' => 'Proposal state changed concurrently.'];
        }
        if (!empty($row['finding_id']) && $this->tableExists('audit_findings')) {
            $this->pdo->prepare("UPDATE audit_findings SET status = 'approved', resolved_at = NULL WHERE id = ?")->execute([(int)$row['finding_id']]);
        }
        return [
            'success' => true,
            'status' => 'approved',
            'executed' => false,
            'finding_resolved' => false,
            'message' => "Proposal #{$proposalId} approved (awaiting execution/human verification).",
        ];
    }

    public function toggleAutomationRule(int $ruleId, bool $enabled): array
    {
        if (!$this->dbReady() || !$this->tableExists('automation_rules')) {
            return ['success' => false, 'status_code' => 503, 'source_state' => 'UNAVAILABLE', 'message' => 'automation_rules unavailable.'];
        }
        $chk = $this->pdo->prepare('SELECT id, rule_key, is_enabled FROM automation_rules WHERE id = ? LIMIT 1');
        $chk->execute([$ruleId]);
        $rule = $chk->fetch(PDO::FETCH_ASSOC);
        if (!$rule) {
            return ['success' => false, 'status_code' => 404, 'message' => 'Automation rule not found.'];
        }
        $targetInt = $enabled ? 1 : 0;
        if ((int)($rule['is_enabled'] ?? 0) === $targetInt) {
            return ['success' => true, 'is_enabled' => $enabled, 'unchanged' => true, 'message' => 'Automation rule already in requested state.'];
        }
        $st = $this->pdo->prepare('UPDATE automation_rules SET is_enabled = ?, updated_at = ? WHERE id = ?');
        $st->execute([$targetInt, date('Y-m-d H:i:s'), $ruleId]);
        return ['success' => true, 'is_enabled' => $enabled, 'unchanged' => false, 'message' => 'Automation rule state updated.'];
    }

    public function dryRunAutomationRule(int $ruleId): array
    {
        if (!$this->dbReady() || !$this->tableExists('automation_rules')) {
            return ['success' => false, 'status_code' => 503, 'source_state' => 'UNAVAILABLE', 'message' => 'automation_rules unavailable.'];
        }
        $st = $this->pdo->prepare('SELECT * FROM automation_rules WHERE id = ? LIMIT 1');
        $st->execute([$ruleId]);
        $rule = $st->fetch(PDO::FETCH_ASSOC);
        if (!$rule) {
            return ['success' => false, 'status_code' => 404, 'message' => 'Automation rule not found.'];
        }
        $key = (string)($rule['rule_key'] ?? '');
        if (!isset(self::KNOWN_AUTOMATION_RULES[$key])) {
            return [
                'success' => false,
                'status_code' => 422,
                'error' => 'unsupported_automation_rule',
                'dry_run' => true,
                'supported' => false,
                'rule_key' => $key,
                'message' => "Automation rule '{$key}' is not in the supported rule registry.",
            ];
        }
        $reqTable = self::KNOWN_AUTOMATION_RULES[$key]['table'];
        if (!$this->tableExists($reqTable)) {
            return [
                'success' => false,
                'status_code' => 503,
                'source_state' => 'UNAVAILABLE',
                'rule_key' => $key,
                'message' => "Required table '{$reqTable}' unavailable for dry-run evaluation.",
            ];
        }
        $evaluated = 0;
        $affectedEstimate = 0;
        $scope = 'unknown';
        if ($key === 'low_stock_alert_digest') {
            $scope = 'active_products_low_stock';
            $evaluated = (int)$this->pdo->query("SELECT COUNT(*) FROM products WHERE status != 'draft'")->fetchColumn();
            $affectedEstimate = (int)$this->pdo->query("SELECT COUNT(*) FROM products WHERE stock_qty <= 25 AND status != 'draft'")->fetchColumn();
        } elseif ($key === 'b2b_pending_review_alert') {
            $scope = 'pending_b2b_customers';
            $evaluated = (int)$this->pdo->query('SELECT COUNT(*) FROM customers')->fetchColumn();
            $affectedEstimate = (int)$this->pdo->query("SELECT COUNT(*) FROM customers WHERE LOWER(COALESCE(status,'')) = 'pending'")->fetchColumn();
        } elseif ($key === 'daily_db_integrity_audit' || $key === 'daily_health_watchdog') {
            $scope = 'audit_runs_history';
            $evaluated = (int)$this->pdo->query('SELECT COUNT(*) FROM audit_runs')->fetchColumn();
            $affectedEstimate = 8;
        }
        return [
            'success' => true,
            'dry_run' => true,
            'supported' => true,
            'rule_key' => $key,
            'scope' => $scope,
            'evaluated_count' => $evaluated,
            'would_target_records' => $affectedEstimate,
            'writes_performed' => 0,
            'message' => "Dry-run evaluated {$key} ({$evaluated} checked, {$affectedEstimate} matching; 0 writes).",
        ];
    }

    private function resolveSettingsColumns(): ?array
    {
        if (!$this->dbReady() || !$this->tableExists('settings')) {
            return null;
        }
        try {
            $cols = [];
            $driver = strtolower((string)$this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME));
            if ($driver === 'sqlite') {
                foreach ($this->pdo->query('PRAGMA table_info(settings)')->fetchAll(PDO::FETCH_ASSOC) as $r) {
                    $cols[] = (string)($r['name'] ?? '');
                }
            } else {
                foreach ($this->pdo->query('SHOW COLUMNS FROM settings')->fetchAll(PDO::FETCH_ASSOC) as $r) {
                    $cols[] = (string)($r['Field'] ?? '');
                }
            }
            $keyCol = in_array('key_name', $cols, true) ? 'key_name' : (in_array('setting_key', $cols, true) ? 'setting_key' : '');
            $valCol = in_array('value', $cols, true) ? 'value' : (in_array('setting_value', $cols, true) ? 'setting_value' : '');
            if ($keyCol === '' || $valCol === '') {
                return null;
            }
            return [
                'keyCol' => $keyCol,
                'valCol' => $valCol,
                'hasValueText' => in_array('value_text', $cols, true),
                'driver' => $driver,
            ];
        } catch (\Throwable $e) {
            return null;
        }
    }

    private function upsertSettingValue(array $meta, string $keyName, string $jsonValue): void
    {
        $k = $meta['keyCol'];
        $v = $meta['valCol'];
        $st = $this->pdo->prepare("SELECT COUNT(*) FROM settings WHERE {$k} = ?");
        $st->execute([$keyName]);
        $exists = ((int)$st->fetchColumn()) > 0;
        if ($exists) {
            $sets = ["{$v} = ?"];
            $vals = [$jsonValue];
            if (!empty($meta['hasValueText'])) {
                $sets[] = 'value_text = ?';
                $vals[] = $jsonValue;
            }
            $vals[] = $keyName;
            $this->pdo->prepare('UPDATE settings SET ' . implode(', ', $sets) . " WHERE {$k} = ?")->execute($vals);
        } else {
            $insCols = [$k, $v];
            $insVals = [$keyName, $jsonValue];
            if (!empty($meta['hasValueText'])) {
                $insCols[] = 'value_text';
                $insVals[] = $jsonValue;
            }
            $placeholders = implode(', ', array_fill(0, count($insCols), '?'));
            $this->pdo->prepare('INSERT INTO settings (' . implode(', ', $insCols) . ") VALUES ({$placeholders})")->execute($insVals);
        }
    }

    public function acquireCronLease(string $source = 'cron', int $ttlSeconds = 300): ?array
    {
        if (!$this->dbReady()) {
            return null;
        }
        $ttl = max(30, min(3600, $ttlSeconds));
        $now = time();
        $owner = bin2hex(random_bytes(12));
        $driver = strtolower((string)$this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME));
        $mysqlLocked = false;
        if ($driver === 'mysql') {
            $lck = $this->pdo->prepare("SELECT GET_LOCK('dt_brand_cron_audit', 0)");
            $lck->execute();
            $got = (int)$lck->fetchColumn();
            if ($got !== 1) {
                return null;
            }
            $mysqlLocked = true;
        }

        $meta = $this->resolveSettingsColumns();
        if ($meta === null) {
            return [
                'owner_token' => $owner,
                'source' => $source,
                'acquired_at' => gmdate('Y-m-d H:i:s', $now),
                'expires_at' => gmdate('Y-m-d H:i:s', $now + $ttl),
                'mysql_locked' => $mysqlLocked,
            ];
        }

        $startedTx = false;
        try {
            if (!$this->pdo->inTransaction()) {
                $this->pdo->beginTransaction();
                $startedTx = true;
            }
            $k = $meta['keyCol'];
            $v = $meta['valCol'];
            $st = $this->pdo->prepare("SELECT {$v} FROM settings WHERE {$k} = 'dt_cron_audit_lease' LIMIT 1");
            $st->execute();
            $raw = $st->fetchColumn();
            $cur = is_string($raw) ? json_decode($raw, true) : null;
            if (is_array($cur) && !empty($cur['owner_token']) && (int)($cur['expires_ts'] ?? 0) > $now) {
                if ($startedTx && $this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                if ($mysqlLocked) {
                    $this->pdo->query("SELECT RELEASE_LOCK('dt_brand_cron_audit')");
                }
                return null;
            }
            $lease = [
                'owner_token' => $owner,
                'source' => $source,
                'pid' => function_exists('getmypid') ? (int)getmypid() : 0,
                'acquired_at' => gmdate('Y-m-d H:i:s', $now),
                'expires_at' => gmdate('Y-m-d H:i:s', $now + $ttl),
                'expires_ts' => $now + $ttl,
            ];
            $this->upsertSettingValue($meta, 'dt_cron_audit_lease', (string)json_encode($lease));
            if ($startedTx && $this->pdo->inTransaction()) {
                $this->pdo->commit();
            }
            $lease['mysql_locked'] = $mysqlLocked;
            return $lease;
        } catch (\Throwable $e) {
            if ($startedTx && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            if ($mysqlLocked) {
                try {
                    $this->pdo->query("SELECT RELEASE_LOCK('dt_brand_cron_audit')");
                } catch (\Throwable $ignored) {
                }
            }
            return null;
        }
    }

    public function recordCronHeartbeat(string $source, array $result, bool $appliedRepairs = false): void
    {
        $meta = $this->resolveSettingsColumns();
        if ($meta === null) {
            return;
        }
        try {
            $payload = [
                'source' => $source,
                'last_run_at' => gmdate('Y-m-d H:i:s'),
                'run_uid' => (string)($result['run_uid'] ?? ''),
                'overall_health' => (string)($result['overall_health'] ?? 'unknown'),
                'repairs_applied' => $appliedRepairs ? (int)($result['repairs_executed'] ?? count((array)($result['repairs'] ?? []))) : 0,
                'read_only' => !$appliedRepairs,
            ];
            $this->upsertSettingValue($meta, 'dt_cron_audit_heartbeat', (string)json_encode($payload));
        } catch (\Throwable $e) {
            error_log('AutoAuditEngine heartbeat failed: ' . $e->getMessage());
        }
    }

    public function releaseCronLease(string $source = 'cron', string $ownerToken = ''): void
    {
        if (!$this->dbReady()) {
            return;
        }
        try {
            $meta = $this->resolveSettingsColumns();
            if ($meta !== null) {
                $k = $meta['keyCol'];
                $v = $meta['valCol'];
                $st = $this->pdo->prepare("SELECT {$v} FROM settings WHERE {$k} = 'dt_cron_audit_lease' LIMIT 1");
                $st->execute();
                $raw = $st->fetchColumn();
                $cur = is_string($raw) ? json_decode($raw, true) : null;
                if (is_array($cur) && ($ownerToken === '' || hash_equals((string)($cur['owner_token'] ?? ''), $ownerToken))) {
                    $this->upsertSettingValue($meta, 'dt_cron_audit_lease', (string)json_encode([
                        'owner_token' => '',
                        'source' => $source,
                        'released_at' => gmdate('Y-m-d H:i:s'),
                        'expires_ts' => 0,
                    ]));
                }
            }
            $driver = strtolower((string)$this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME));
            if ($driver === 'mysql') {
                $this->pdo->query("SELECT RELEASE_LOCK('dt_brand_cron_audit')");
            }
        } catch (\Throwable $e) {
            error_log('AutoAuditEngine releaseCronLease failed: ' . $e->getMessage());
        }
    }
}

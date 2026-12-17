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

    /**
     * Strictly allowlisted idempotent safe remediation actions with before/after snapshot.
     */
    public function executeSafeRepair(string $actionKey, ?int $adminId = null): array
    {
        if (!$this->dbReady()) {
            return ['success' => false, 'status_code' => 503, 'message' => 'Database unavailable.'];
        }
        if (!in_array($actionKey, self::SAFE_REPAIR_ACTIONS, true)) {
            return ['success' => false, 'status_code' => 403, 'message' => 'Action is not allowlisted for automated safe repair; human approval required.'];
        }

        $requiredTable = [
            'sync_product_stock_status' => 'products', 'purge_expired_resets' => 'password_resets',
            'purge_expired_rate_limits' => 'rate_limits', 'requeue_eligible_webhook' => 'webhook_events',
        ][$actionKey] ?? null;
        if ($requiredTable === null || !$this->tableExists($requiredTable)) {
            return ['success' => false, 'status_code' => 503, 'message' => 'Repair prerequisite is unavailable.'];
        }
        $affected = 0;
        $before = [];
        $after = [];

        if ($actionKey === 'sync_product_stock_status' && $this->tableExists('products')) {
            $before['mismatched'] = (int)$this->pdo->query("SELECT COUNT(*) FROM products WHERE (stock_qty <= 0 AND status = 'in_stock') OR (stock_qty > 0 AND status = 'out_of_stock')")->fetchColumn();
            $st1 = $this->pdo->prepare("UPDATE products SET status = 'out_of_stock' WHERE stock_qty <= 0 AND status = 'in_stock'");
            $st1->execute();
            $st2 = $this->pdo->prepare("UPDATE products SET status = 'in_stock' WHERE stock_qty > 0 AND status = 'out_of_stock'");
            $st2->execute();
            $affected = $st1->rowCount() + $st2->rowCount();
            $after['mismatched'] = (int)$this->pdo->query("SELECT COUNT(*) FROM products WHERE (stock_qty <= 0 AND status = 'in_stock') OR (stock_qty > 0 AND status = 'out_of_stock')")->fetchColumn();
        } elseif ($actionKey === 'purge_expired_resets' && $this->tableExists('password_resets')) {
            $now = date('Y-m-d H:i:s');
            $c = $this->pdo->prepare('SELECT COUNT(*) FROM password_resets WHERE expires_at < ?');
            $c->execute([$now]);
            $before['expired'] = (int)$c->fetchColumn();
            $d = $this->pdo->prepare('DELETE FROM password_resets WHERE expires_at < ?');
            $d->execute([$now]);
            $affected = $d->rowCount();
            $c->execute([$now]);
            $after['expired'] = (int)$c->fetchColumn();
        } elseif ($actionKey === 'purge_expired_rate_limits' && $this->tableExists('rate_limits')) {
            $cutoff = time() - 3600;
            $c = $this->pdo->prepare('SELECT COUNT(*) FROM rate_limits WHERE window_start < ?');
            $c->execute([$cutoff]);
            $before['stale'] = (int)$c->fetchColumn();
            $d = $this->pdo->prepare('DELETE FROM rate_limits WHERE window_start < ?');
            $d->execute([$cutoff]);
            $affected = $d->rowCount();
            $c->execute([$cutoff]);
            $after['stale'] = (int)$c->fetchColumn();
        } elseif ($actionKey === 'requeue_eligible_webhook' && $this->tableExists('webhook_events')) {
            $before['failed'] = (int)$this->pdo->query("SELECT COUNT(*) FROM webhook_events WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3")->fetchColumn();
            $u = $this->pdo->prepare("UPDATE webhook_events SET status = 'pending' WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3");
            $u->execute();
            $affected = $u->rowCount();
            $after['failed'] = (int)$this->pdo->query("SELECT COUNT(*) FROM webhook_events WHERE LOWER(COALESCE(status,'')) = 'failed' AND COALESCE(attempts,0) < 3")->fetchColumn();
        }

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
        } catch (\Throwable $e) {
        }

        return ['success' => true, 'action_key' => $actionKey, 'affected' => $affected, 'before' => $before, 'after' => $after, 'message' => "Safe repair {$actionKey} completed ({$affected} record(s))."];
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

    public function reviewProposal(int $proposalId, string $decision, int $adminId): array
    {
        if (!$this->dbReady() || !$this->tableExists('audit_repair_proposals')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'Proposals table unavailable.'];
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
        if ($row['status'] !== 'pending') {
            return ['success' => false, 'status_code' => 409, 'message' => 'Proposal has already been reviewed.'];
        }
        // Approval records a decision. Execution and verification are separate operations.
        $update = $this->pdo->prepare('UPDATE audit_repair_proposals SET status = ?, approved_by = ?, executed_at = NULL WHERE id = ? AND status = ?');
        $update->execute([$decision, $adminId, $proposalId, 'pending']);
        if ($update->rowCount() !== 1) {
            return ['success' => false, 'status_code' => 409, 'message' => 'Proposal changed concurrently.'];
        }
        return ['success' => true, 'status' => $decision, 'message' => "Proposal #{$proposalId} marked {$decision}."];

    }

    public function toggleAutomationRule(int $ruleId, bool $enabled): array
    {
        if (!$this->dbReady() || !$this->tableExists('automation_rules')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'automation_rules unavailable.'];
        }
        $st = $this->pdo->prepare('UPDATE automation_rules SET is_enabled = ?, updated_at = ? WHERE id = ?');
        $st->execute([$enabled ? 1 : 0, date('Y-m-d H:i:s'), $ruleId]);
        if ($st->rowCount() <= 0) {
            return ['success' => false, 'status_code' => 404, 'message' => 'Automation rule not found.'];
        }
        return ['success' => true, 'is_enabled' => $enabled, 'message' => 'Automation rule state updated.'];
    }

    public function dryRunAutomationRule(int $ruleId): array
    {
        if (!$this->dbReady() || !$this->tableExists('automation_rules')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'automation_rules unavailable.'];
        }
        $st = $this->pdo->prepare('SELECT * FROM automation_rules WHERE id = ? LIMIT 1');
        $st->execute([$ruleId]);
        $rule = $st->fetch(PDO::FETCH_ASSOC);
        if (!$rule) {
            return ['success' => false, 'status_code' => 404, 'message' => 'Automation rule not found.'];
        }
        $affectedEstimate = 0;
        $key = (string)$rule['rule_key'];
        if ($key === 'low_stock_alert_digest' && $this->tableExists('products')) {
            $affectedEstimate = (int)$this->pdo->query("SELECT COUNT(*) FROM products WHERE stock_qty <= 25 AND status != 'draft'")->fetchColumn();
        } elseif ($key === 'b2b_pending_review_alert' && $this->tableExists('customers')) {
            $affectedEstimate = (int)$this->pdo->query("SELECT COUNT(*) FROM customers WHERE LOWER(COALESCE(status,'')) = 'pending'")->fetchColumn();
        }
        if (($key === 'low_stock_alert_digest' && !$this->tableExists('products')) ||
            ($key === 'b2b_pending_review_alert' && !$this->tableExists('customers')) ||
            !in_array($key, ['low_stock_alert_digest', 'b2b_pending_review_alert'], true)) {
            return ['success' => false, 'status_code' => 422, 'message' => 'Rule or required data is unavailable.'];
        }
        return [
            'success' => true,
            'dry_run' => true,
            'rule_key' => $key,
            'would_target_records' => $affectedEstimate,
            'message' => "Dry-run evaluated {$key}: {$affectedEstimate} matching record(s). No external notifications or writes performed.",
        ];
    }
}

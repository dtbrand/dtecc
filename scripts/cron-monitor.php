<?php
declare(strict_types=1);

/**
 * scripts/cron-monitor.php — Scheduled Auto Audit & Cron Health Runner (CLI Only)
 * DT Brand's & Jai Hanuman Tex (U10 / AUD-AI-01)
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("Forbidden\n");
}

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/AutoAuditEngine.php';

use DTBrand\AutoAuditEngine;
use DTBrand\Database;

$pdo = Database::getConnection();
if ($pdo === null || Database::isMockMode()) {
    fwrite(STDERR, "[CRON] Database unavailable — skipped audit cleanly without fabricating status.\n");
    exit(2);
}

$applySafe = in_array('--safe-repair', $argv ?? [], true);
$engine = AutoAuditEngine::getInstance($pdo);
$lease = $engine->acquireCronLease('cron', 300);
if ($lease === null) {
    fwrite(STDOUT, "[CRON] Lease active — skipped overlapping audit cleanly.\n");
    exit(0);
}

$result = ['success' => false, 'message' => 'Audit aborted'];
try {
    $result = $engine->runAudit('cron', $applySafe, null);
    $engine->recordCronHeartbeat('cron', $result, $applySafe);
} finally {
    $engine->releaseCronLease('cron', (string)($lease['owner_token'] ?? ''));
}

echo "=== DT Brand's Scheduled Audit & Cron Watchdog ===\n";
echo sprintf(
    "Run UID: %s | Overall Health: %s | Checked: %d | Passed: %d | Attention/Failed: %d | Skipped: %d\n",
    (string)($result['run_uid'] ?? 'none'),
    strtoupper((string)($result['overall_health'] ?? 'unknown')),
    (int)($result['checked_count'] ?? 0),
    (int)($result['passed_count'] ?? 0),
    (int)($result['failed_count'] ?? 0),
    (int)($result['skipped_count'] ?? 0)
);
exit(!empty($result['success']) ? 0 : 1);

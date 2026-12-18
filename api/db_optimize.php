<?php
/**
 * api/db_optimize.php — Optimize every table in the current database
 * DT Brand's & Jai Hanuman Tex
 *
 * Backs the "Optimize Tables" button on admin/system/database.php, which used
 * to toast "All N tables optimized & defragmented" without touching MySQL.
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\Database;

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    http_response_code(405);
    header('Allow: POST, OPTIONS');
    echo json_encode(['success' => false, 'message' => 'Table optimization requires a POST request with a valid admin CSRF token.']);
    exit;
}

dt_api_require_admin('optimize database tables');
dt_api_require_csrf();
dt_api_require_permission('system', 'manage_settings', 'optimize database tables', false);

$sessionRole = strtolower((string)($_SESSION['admin_user']['role'] ?? ''));
if ($sessionRole !== 'super_admin') {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => 'Only a Super Admin may run table optimization.']);
    exit;
}

$pdo = Database::getConnection();
if ($pdo === null || Database::isMockMode()) {
    http_response_code(503);
    echo json_encode(['success' => false, 'source_state' => 'UNAVAILABLE', 'message' => 'Database unreachable — nothing was optimized.']);
    exit;
}

try {
    $t0 = microtime(true);
    $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
    if ($driver === 'sqlite') {
        $tables = $pdo->query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC")->fetchAll(\PDO::FETCH_COLUMN) ?: [];
        $pdo->exec('PRAGMA optimize');
        $elapsedMs = (int)max(0, round((microtime(true) - $t0) * 1000));
        $perTable = array_map(static fn($tbl) => [
            'table' => (string)$tbl,
            'status' => 'not_applicable_sqlite_pragma_optimize',
            'supported' => false,
            'message' => 'SQLite query planner statistics only; per-table defragmentation is not applicable.',
        ], $tables);
        echo json_encode([
            'success' => true,
            'operation' => 'sqlite_pragma_optimize',
            'optimized' => 0,
            'optimized_count' => 0,
            'skipped_count' => count($tables),
            'failed_count' => 0,
            'total' => count($tables),
            'inventoried_count' => count($tables),
            'elapsed_ms' => $elapsedMs,
            'results' => $perTable,
            'details' => ['SQLite PRAGMA optimize executed across planner; per-table optimize not supported (0 tables defragmented).'],
            'message' => 'SQLite PRAGMA optimize completed across planner (' . count($tables) . ' tables inventoried; per-table defragmentation N/A).',
        ]);
        exit;
    }

    $tables = $pdo->query('SHOW TABLES')->fetchAll(\PDO::FETCH_COLUMN) ?: [];
    $details = [];
    $results = [];
    $optimized = 0;
    $skipped = 0;
    $failed = 0;
    foreach ($tables as $table) {
        $safe = (string)$table;
        if (!preg_match('/^[a-zA-Z0-9_]+$/', $safe)) {
            $details[] = 'skipped_invalid_identifier';
            $skipped++;
            $results[] = ['table' => $safe, 'status' => 'skipped_invalid_identifier', 'supported' => false];
            continue;
        }
        try {
            $stmt = $pdo->query("OPTIMIZE TABLE `{$safe}`");
            $rows = [];
            if ($stmt) {
                do {
                    $chunk = $stmt->fetchAll(\PDO::FETCH_ASSOC);
                    if (!empty($chunk)) {
                        $rows = array_merge($rows, $chunk);
                    }
                } while ($stmt->nextRowset());
                $stmt->closeCursor();
            }
            $hasError = false;
            $hasOk = false;
            $notes = [];
            foreach ($rows as $row) {
                $msgType = strtolower((string)($row['Msg_type'] ?? ''));
                $msgText = (string)($row['Msg_text'] ?? '');
                if ($msgText !== '') {
                    $notes[] = ($msgType !== '' ? $msgType . ': ' : '') . $msgText;
                }
                if ($msgType === 'error') {
                    $hasError = true;
                } elseif ($msgType === 'status' && (strcasecmp($msgText, 'OK') === 0 || stripos($msgText, 'already up to date') !== false)) {
                    $hasOk = true;
                }
            }
            $summaryNote = implode(' | ', $notes) ?: 'no_status_returned';
            if ($hasError || !$hasOk) {
                $isUnsupported = stripos($summaryNote, 'does not support') !== false;
                if ($isUnsupported && !$hasError) {
                    $skipped++;
                    $results[] = ['table' => $safe, 'status' => 'skipped_unsupported', 'supported' => false, 'detail' => $summaryNote];
                    $details[] = $safe . ': skipped (' . $summaryNote . ')';
                } else {
                    $failed++;
                    $results[] = ['table' => $safe, 'status' => 'failed', 'supported' => true, 'detail' => $summaryNote];
                    $details[] = $safe . ': FAILED (' . $summaryNote . ')';
                }
            } else {
                $optimized++;
                $results[] = ['table' => $safe, 'status' => 'optimized', 'supported' => true, 'detail' => $summaryNote];
                $details[] = $safe . ': ' . $summaryNote;
            }
        } catch (\Throwable $e) {
            $failed++;
            $results[] = ['table' => $safe, 'status' => 'failed', 'supported' => false, 'detail' => $e->getMessage()];
            $details[] = $safe . ': FAILED';
        }
    }
    $elapsedMs = (int)max(0, round((microtime(true) - $t0) * 1000));
    $allClean = ($failed === 0 && $optimized > 0);
    if (!$allClean && $failed > 0) {
        http_response_code(500);
    }
    echo json_encode([
        'success' => $allClean,
        'operation' => 'mysql_optimize_table',
        'partial_failure' => $failed > 0,
        'optimized' => $optimized,
        'optimized_count' => $optimized,
        'skipped_count' => $skipped,
        'failed_count' => $failed,
        'total' => count($tables),
        'inventoried_count' => count($tables),
        'elapsed_ms' => $elapsedMs,
        'results' => $results,
        'details' => $details,
        'message' => "Optimized {$optimized}, skipped {$skipped}, failed {$failed} of " . count($tables) . " tables.",
    ]);
} catch (\Throwable $e) {
    dt_api_error_response($e, 500, 'api/db_optimize.php');
}
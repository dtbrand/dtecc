<?php
declare(strict_types=1);

/**
 * tests/test_unit_p1_migrations_and_ci.php
 * Slice P1-4 Verification Suite (Migrations, Schema Parity, No Demo Fixtures, CI & Docs)
 * Covers: DT-021, DT-022, DT-023, DT-024, DT-026
 */

$passed = 0;
$failed = 0;

function p14_assert(bool $cond, string $label): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  [PASS] {$label}\n";
    } else {
        $failed++;
        echo "  [FAIL] {$label}\n";
    }
}

$root = str_replace('\\', '/', realpath(__DIR__ . '/..'));

echo "1. Verifying Hardened Migration Runner (DT-022)...\n";
require_once $root . '/database/migrate.php';

$tmpMigDir = sys_get_temp_dir() . '/dt_p14_migs_' . bin2hex(random_bytes(4));
mkdir($tmpMigDir, 0777, true);
file_put_contents($tmpMigDir . '/001_init.sql', "CREATE TABLE test_tbl (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);");

$migPdo = new PDO('sqlite::memory:');
$migPdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

$runner = new DatabaseMigrationRunner($tmpMigDir, '');
$runner->setPDO($migPdo);
$res1 = $runner->runMigrations(true);
$statusRows = $runner->status();
p14_assert(
    ($res1['status'] ?? '') === 'success'
    && ($res1['executed'][0]['status'] ?? '') === 'EXECUTED_SUCCESSFULLY'
    && !empty($res1['executed'][0]['checksum'])
    && ($statusRows[0]['status'] ?? '') === 'APPLIED',
    'Migration runner executes valid SQL and persists SHA-256 checksums'
);

// Modifying already-applied migration triggers CHECKSUM_MISMATCH fail-closed
file_put_contents($tmpMigDir . '/001_init.sql', "CREATE TABLE test_tbl (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, extra TEXT);");
$resDrift = $runner->runMigrations(true);
p14_assert(
    ($resDrift['status'] ?? '') === 'error'
    && str_contains((string)($resDrift['message'] ?? ''), 'Checksum mismatch'),
    'Migration runner halts on checksum mismatch for already-applied file'
);

// Restore clean 001 and add broken 002 to verify halt-on-first-error (no continuing past errors)
file_put_contents($tmpMigDir . '/001_init.sql', "CREATE TABLE test_tbl (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);");
file_put_contents($tmpMigDir . '/002_bad.sql', "CREATE TABLE broken SYNTAX_ERROR_HERE;");
file_put_contents($tmpMigDir . '/003_never.sql', "CREATE TABLE never_created (id INTEGER PRIMARY KEY);");
$resFail = $runner->runMigrations(true);
$hasNever = (int)$migPdo->query("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='never_created'")->fetchColumn();
p14_assert(
    ($resFail['status'] ?? '') === 'error' && $hasNever === 0,
    'Migration runner stops immediately on SQL error without applying subsequent migrations'
);

foreach (glob($tmpMigDir . '/*.sql') ?: [] as $f) {
    @unlink($f);
}
@rmdir($tmpMigDir);

echo "\n2. Verifying No Runtime DDL in PHP Request Paths (DT-022)...\n";
$stripPhpComments = static function (string $src): string {
    $out = '';
    foreach (token_get_all($src) as $tok) {
        if (is_array($tok)) {
            if ($tok[0] === T_COMMENT || $tok[0] === T_DOC_COMMENT) {
                continue;
            }
            $out .= $tok[1];
        } else {
            $out .= $tok;
        }
    }
    return $out;
};
$cartMgr = $stripPhpComments((string)file_get_contents($root . '/src/CartManager.php'));
$b2bHelpers = $stripPhpComments((string)file_get_contents($root . '/api/_b2b_helpers.php'));
$cmsIndex = $stripPhpComments((string)file_get_contents($root . '/admin/cms/index.php'));
$revMgr = $stripPhpComments((string)file_get_contents($root . '/src/ReviewManager.php'));
$devMgr = $stripPhpComments((string)file_get_contents($root . '/src/DeveloperManager.php'));

p14_assert(
    !str_contains($cartMgr, 'ALTER TABLE')
    && !str_contains($cartMgr, 'CREATE TABLE')
    && !str_contains($b2bHelpers, 'CREATE TABLE')
    && !str_contains($cmsIndex, 'INSERT INTO cms_pages')
    && !str_contains($revMgr, 'CREATE TABLE')
    && !str_contains($revMgr, 'ALTER TABLE')
    && !str_contains($devMgr, 'CREATE TABLE'),
    'Zero runtime CREATE/ALTER DDL or runtime CMS INSERT inside CartManager, ReviewManager, DeveloperManager, _b2b_helpers, or admin/cms/index.php'
);

echo "\n3. Verifying D1 & MySQL Parity Schema and Separated Demo Seeds (DT-021, DT-023)...\n";
$d1Schema = (string)file_get_contents($root . '/cloudflare/schema.sql');
$parityMig = (string)file_get_contents($root . '/database/migrations/2026_09_18_000001_schema_parity_and_audit_cleanup.sql');
$demoSeed = (string)file_get_contents($root . '/database/seeds/demo_fixtures.sql');
$mig09 = (string)file_get_contents($root . '/database/migrations/2026_09_12_000009_create_returns_and_reports_tables.sql');
$mig16 = (string)file_get_contents($root . '/database/migrations/2026_09_16_000001_schema_sync_variants_sizes_and_content.sql');
$mig13 = (string)file_get_contents($root . '/database/migrations/2026_09_12_000013_create_developer_and_webhook_queue_tables.sql');
$mig08 = (string)file_get_contents($root . '/database/migrations/2026_09_12_000008_create_integrations_admin_tables.sql');
$mig07 = (string)file_get_contents($root . '/database/migrations/2026_09_12_000007_create_notifications_admin_tables.sql');
$seederPhp = (string)file_get_contents($root . '/database/seeders/DatabaseSeeder.php');

p14_assert(
    str_contains($d1Schema, 'billing_address TEXT')
    && str_contains($d1Schema, 'billing_firm TEXT')
    && str_contains($d1Schema, 'billing_gstin TEXT')
    && str_contains($d1Schema, 'qc_status TEXT')
    && str_contains($d1Schema, 'CREATE TABLE IF NOT EXISTS personal_links')
    && str_contains($d1Schema, 'CREATE TABLE IF NOT EXISTS support_tickets')
    && str_contains($d1Schema, 'CREATE TABLE IF NOT EXISTS review_audit_logs')
    && str_contains($d1Schema, 'CREATE TABLE IF NOT EXISTS webhook_events')
    && str_contains($parityMig, 'billing_address')
    && str_contains($parityMig, 'qc_status')
    && str_contains($parityMig, 'personal_links')
    && str_contains($parityMig, 'review_audit_logs'),
    'MySQL migration 2026_09_18 and cloudflare/schema.sql define aligned billing, returns QC, B2B, and audit tables'
);

// Execute cloudflare/schema.sql in fresh in-memory SQLite to prove valid D1 DDL
$d1Pdo = new PDO('sqlite::memory:');
$d1Pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$d1Pdo->exec($d1Schema);
$d1ReviewCnt = (int)$d1Pdo->query('SELECT COUNT(*) FROM reviews')->fetchColumn();
$d1OrderCnt = (int)$d1Pdo->query('SELECT COUNT(*) FROM orders')->fetchColumn();
p14_assert(
    $d1ReviewCnt === 0 && $d1OrderCnt === 0,
    'cloudflare/schema.sql executes cleanly in SQLite with 0 demo reviews and 0 fake orders'
);

p14_assert(
    !str_contains($mig16, 'Priya Sharma')
    && !str_contains($mig16, 'Spam Bot 99')
    && !str_contains($mig09, 'RET-2026-001')
    && !str_contains($mig13, 'evt_rzp_01')
    && !str_contains($mig13, 'job_wa_901')
    && !str_contains($mig08, 'yourdomain.com')
    && !str_contains($mig07, 'dt-brands-arniya')
    && !str_contains($seederPhp, 'DtBrand@Admin2026')
    && str_contains($demoSeed, 'Sample Buyer 1'),
    'Production migrations and DatabaseSeeder remove invented reviews, fake returns/orders, and hardcoded admin credentials into demo_fixtures.sql'
);

echo "\n4. Verifying CI Gates & Repository Metadata (DT-024, DT-026)...\n";
$ciYml = (string)file_get_contents($root . '/.github/workflows/ci.yml');
$composer = (string)file_get_contents($root . '/composer.json');
$pkg = (string)file_get_contents($root . '/package.json');
$readme = (string)file_get_contents($root . '/README.md');
$arch = (string)file_get_contents($root . '/ARCHITECTURE.md');

p14_assert(
    !str_contains($ciYml, '|| true')
    && str_contains($ciYml, 'pdo_sqlite')
    && str_contains($ciYml, 'test_unit_p1_zero_fake_admin.php')
    && str_contains($ciYml, 'test_unit_p2_enterprise.php')
    && str_contains($ciYml, 'test_unit_p3_crm_support_track.php')
    && str_contains($ciYml, 'cloudflare/worker.js')
    && str_contains($ciYml, 'cloudflare/lib/phase2-handlers.js')
    && str_contains($ciYml, 'test_worker_p2_parity.mjs'),
    'DT-024: .github/workflows/ci.yml removes all || true error masking and enables SQLite + Worker/Phase 2-3 gates'
);
$deploySync = (string)file_get_contents($root . '/scripts/deploy_triple_sync.py');
$pkgArtifact = (string)file_get_contents($root . '/scripts/package-artifact.php');
preg_match('/SYNC_DIRECTORIES\s*=\s*\[(.*?)\]/s', $deploySync, $mSyncDirs);
preg_match('/SYNC_ROOT_FILES\s*=\s*\[(.*?)\]/s', $deploySync, $mSyncRoots);
$syncDirsBlock = $mSyncDirs[1] ?? '';
$syncRootsBlock = $mSyncRoots[1] ?? '';
p14_assert(
    $syncDirsBlock !== '' && $syncRootsBlock !== ''
    && !str_contains($syncDirsBlock, "'tests'")
    && !str_contains($syncRootsBlock, "'install.php'")
    && !str_contains($syncRootsBlock, "'dt_install_direct.php'")
    && !str_contains($syncRootsBlock, "'test_master_spec.php'")
    && !str_contains($syncRootsBlock, "'.installed'")
    && str_contains($deploySync, "'.zip'")
    && str_contains($pkgArtifact, "'zip'")
    && str_contains($pkgArtifact, "'cloudflare'")
    && str_contains($pkgArtifact, "'SECURITY_AUDIT_2026-12-09.md'")
    && str_contains($pkgArtifact, "'storage/sessions'")
    && str_contains($pkgArtifact, "'.phpunit-cache'"),
    'Release scripts exclude tests, legacy installers/flags, .zip archives, Cloudflare Worker tree, and local audit notes'
);
p14_assert(
    is_file($root . '/tests/e2e/ci-router.php')
    && str_contains($ciYml, 'tests/e2e/ci-router.php')
    && str_contains($ciYml, 'DT_CI_E2E_ROUTER=1'),
    'Self-contained CI Playwright router is present and wired into ci.yml when PLAYWRIGHT_BASE_URL is unset'
);
p14_assert(
    !str_contains($composer, 'arniya')
    && !str_contains($composer, 'yourdomain.com')
    && !str_contains($pkg, 'arniya')
    && !str_contains($readme, 'u602484543_demodt121')
    && !str_contains($readme, 'DtBrand@Admin2026')
    && !str_contains($readme, 'dtbrand-storefront.git')
    && !str_contains($arch, 'yourdomain.com')
    && (str_contains($readme, 'https://github.com/dtbrand/dt.git') || str_contains($readme, 'https://github.com/dtbrand/dtecc.git')),
    'DT-026: composer.json, package.json, README.md, and ARCHITECTURE.md use current DT Brand metadata without stale Arniya/credential refs'
);

echo "\n═══════════════════════════════════════════════════════════\n";
echo "P1-4 Summary: {$passed} PASSED, {$failed} FAILED\n";
echo "═══════════════════════════════════════════════════════════\n";
exit($failed > 0 ? 1 : 0);

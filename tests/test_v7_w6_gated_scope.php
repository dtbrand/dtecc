<?php
declare(strict_types=1);

/**
 * tests/test_v7_w6_gated_scope.php
 * Wave 6 V7 Master Audit Suite:
 * Confirms unapproved Extension/gated ERP, Procurement, Manufacturing, HR, Multi-Branch,
 * Marketplace & Extension Marketplace modules remain absent/gated without
 * half-wired routes, and verifies existing B2B wallet ledger balance-lock safety (ENT-19-S03).
 */

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../api/_b2b_helpers.php';

$passed = 0;
$failed = 0;

function w6_assert(bool $cond, string $label): void
{
    global $passed, $failed;
    if ($cond) {
        echo "  [PASS] {$label}\n";
        $passed++;
    } else {
        echo "  [FAIL] {$label}\n";
        $failed++;
    }
}

$root = str_replace('\\', '/', realpath(__DIR__ . '/..'));

echo "Running V7 Wave 6 Extension / Gated Scope Verification Suite...\n";

// 1. Verify unapproved Extension directories/endpoints do not exist half-wired
$forbiddenPaths = [
    'admin/procurement',
    'admin/manufacturing',
    'admin/qc',
    'admin/hr',
    'admin/payroll',
    'admin/franchise',
    'admin/marketplace',
    'admin/extensions',
    'api/procurement.php',
    'api/manufacturing.php',
    'api/payroll.php',
    'api/marketplace.php',
    'manifest.webmanifest',
];
$exposedExt = array_values(array_filter($forbiddenPaths, static fn($p) => file_exists($root . '/' . $p)));
w6_assert($exposedExt === [], 'Wave 6: Zero half-wired unapproved extension directories/routes exist');

// The storefront now ships a service worker. Require its complete wiring and network-only exclusions.
$manifest = json_decode((string)file_get_contents($root . '/manifest.json'), true);
$sw = (string)file_get_contents($root . '/sw.js');
$storefront = (string)file_get_contents($root . '/assets/js/dt-storefront-live.js');
$worker = (string)file_get_contents($root . '/cloudflare/worker.js');
$assets = (string)file_get_contents($root . '/cloudflare/prepare-assets.mjs');
w6_assert(
    ($manifest['scope'] ?? null) === '/' && ($manifest['start_url'] ?? null) === '/'
    && str_contains($storefront, "serviceWorker.register('/sw.js', { scope: '/' })")
    && str_contains($storefront, 'registerPwaServiceWorker();')
    && str_contains($assets, "'sw.js'") && str_contains($assets, "'manifest.json'")
    && str_contains($worker, "path === '/sw.js'") && str_contains($worker, "path === '/manifest.json'")
    && str_contains($sw, "self.addEventListener('fetch'"),
    'Storefront service worker has a manifest, registration, asset bundle and serving routes'
);
w6_assert(
    str_contains($sw, "if (req.method !== 'GET') return;")
    && str_contains($sw, 'if (url.origin !== self.location.origin) return;')
    && preg_match("~if\s*\(url\.pathname\.startsWith\('/api/'\)\s*\|\|\s*url\.pathname\.startsWith\('/admin'\)[^{}]*\)\s*\{\s*return;~", $sw) === 1,
    'Storefront service worker leaves non-GET, cross-origin, API and admin requests on the network'
);

// 2. Verify sidebar has zero unapproved ERP/HR/Procurement/Marketplace links
$sidebar = (string)file_get_contents($root . '/admin/includes/adminsidebar.php');
w6_assert(
    !preg_match('/href="\/admin\/(?:procurement|manufacturing|payroll|attendance|marketplace|extensions|franchise)/i', $sidebar),
    'Wave 6: adminsidebar.php exposes no unapproved ERP/HR/Procurement/Marketplace links'
);

// 3. Verify api/db_sync.php fails closed with 403 in both PHP & Worker specs
$proc = proc_open('php -r "require \'' . $root . '/api/db_sync.php\';"', [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
$dbSyncOut = stream_get_contents($pipes[1]);
fclose($pipes[0]);
fclose($pipes[1]);
fclose($pipes[2]);
proc_close($proc);
$dbSyncJson = json_decode((string)$dbSyncOut, true) ?: [];
w6_assert(($dbSyncJson['error'] ?? '') === 'forbidden', 'Wave 6: api/db_sync.php remains permanently locked (403)');

// 4. Verify ENT-19-S03 B2B wallet ledger withdraws enforce available = balance - pending_payout atomically
$tmpDb = sys_get_temp_dir() . '/dt_v7_w6_' . getmypid() . '.sqlite';
@unlink($tmpDb);
register_shutdown_function(static function () use ($tmpDb): void {
    @unlink($tmpDb);
});
$pdo = new PDO('sqlite:' . $tmpDb);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
$pdo->exec((string)file_get_contents($root . '/cloudflare/schema.sql'));
$pdo->exec("
    CREATE TABLE IF NOT EXISTS wallets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id INTEGER NOT NULL UNIQUE,
        balance REAL DEFAULT 0.00,
        pending_payout REAL DEFAULT 0.00,
        lifetime_earned REAL DEFAULT 0.00
    );
    DROP TABLE IF EXISTS wallet_transactions;
    CREATE TABLE wallet_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        wallet_id INTEGER DEFAULT NULL,
        customer_id INTEGER NOT NULL,
        type TEXT DEFAULT 'credit',
        transaction_type TEXT DEFAULT 'credit',
        amount REAL NOT NULL,
        balance_after REAL DEFAULT 0.00,
        reference TEXT DEFAULT '',
        reference_note TEXT DEFAULT '',
        description TEXT DEFAULT '',
        order_id INTEGER DEFAULT NULL,
        status TEXT DEFAULT 'pending',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO wallets (id, customer_id, balance, pending_payout, lifetime_earned) VALUES (1, 601, 1000.00, 0.00, 1000.00);
");

$w1 = dt_b2b_submit_wallet_request($pdo, 601, 'withdraw', 700.00, 'First payout request');
$w2 = dt_b2b_submit_wallet_request($pdo, 601, 'withdraw', 500.00, 'Overdraft second payout request');
$top = dt_b2b_submit_wallet_request($pdo, 601, 'topup', 2500.00, 'RTGS topup claim');
$balAfter = (float)$pdo->query('SELECT balance FROM wallets WHERE customer_id = 601')->fetchColumn();
$pendAfter = (float)$pdo->query('SELECT pending_payout FROM wallets WHERE customer_id = 601')->fetchColumn();
w6_assert(
    !empty($w1['success']) && empty($w2['success']) && !empty($top['success']) && $balAfter === 1000.0 && $pendAfter === 700.0,
    'ENT-19-S03: Wallet ledger locks pending_payout (blocks ₹500 double-withdraw against ₹300 free) and keeps top-up claim pending without self-credit'
);

echo "\nV7 Wave 6 Gated Scope Summary: {$passed} PASSED, {$failed} FAILED\n";
exit($failed > 0 ? 1 : 0);

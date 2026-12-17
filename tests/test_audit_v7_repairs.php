<?php
declare(strict_types=1);

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/AdminIdentity.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/../src/AutoAuditEngine.php';
require_once __DIR__ . '/../src/AiManager.php';

use DTBrand\AdminIdentity;
use DTBrand\Database;
use DTBrand\ProductCatalog;

$db = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->exec("
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, role TEXT, status TEXT);
    CREATE TABLE admin_roles (slug TEXT PRIMARY KEY);
    CREATE TABLE admin_sessions (session_id TEXT PRIMARY KEY, user_id INTEGER, status TEXT);
    CREATE TABLE admin_role_permissions (role_slug TEXT, module TEXT, action TEXT);
    CREATE TABLE products (id INTEGER PRIMARY KEY, sku TEXT, stock_qty INTEGER, status TEXT);
    CREATE TABLE product_variants (id INTEGER PRIMARY KEY, product_id INTEGER, sku TEXT, stock_qty INTEGER);
    CREATE TABLE inventory_ledger (product_id INTEGER, variant_id INTEGER, sku TEXT, movement_type TEXT,
        previous_qty INTEGER, adjustment_qty INTEGER, new_qty INTEGER, reason TEXT, reference_id TEXT,
        operator TEXT, created_at TEXT);
    INSERT INTO users VALUES (1, 'Staff', 'staff@example.invalid', 'manager', 'active');
    INSERT INTO admin_roles VALUES ('manager');
    INSERT INTO admin_role_permissions VALUES ('manager', 'products', 'view');
    INSERT INTO products VALUES (1, 'P1', 10, 'in_stock'), (2, 'P2', 5, 'in_stock');
    INSERT INTO product_variants VALUES (11, 2, 'P2-V1', 5);
");
Database::setPdo($db);
session_start();
$_SESSION['admin_logged_in'] = true;
$_SESSION['admin_user'] = ['id' => 1, 'role' => 'super_admin'];
$_SESSION['admin_auth_at'] = time();
$db->prepare("INSERT INTO admin_sessions VALUES (?, 1, 'active')")->execute([session_id()]);
$checks = 0;
function check(bool $condition, string $label): void
{
    global $checks;
    if (!$condition) {
        throw new RuntimeException($label);
    }
    $checks++;
}
check(AdminIdentity::current()['role'] === 'manager', 'Database role is authoritative');
check(AdminIdentity::allows('products', 'view') && !AdminIdentity::allows('products', 'edit'), 'Permissions are scoped');
$db->exec("UPDATE admin_sessions SET status = 'revoked'");
check(AdminIdentity::current() === null, 'Revoked session denied');
$db->exec("UPDATE admin_sessions SET status = 'active'; UPDATE users SET status = 'inactive'");
check(AdminIdentity::current() === null, 'Inactive staff denied');
$db->exec("UPDATE users SET status = 'active'");
$_SESSION['admin_auth_at'] = time() - 28801;
check(AdminIdentity::current() === null, 'Expired session denied');
check(ProductCatalog::adjustStock(1, 2, 'Receipt', 'Staff')['success'], 'Product adjustment succeeds');
check((int)$db->query('SELECT stock_qty FROM products WHERE id = 1')->fetchColumn() === 12, 'Product balance persisted');
check(!ProductCatalog::adjustStock(1, -13, 'Dispatch', 'Staff')['success'], 'Negative balance rejected');
check(!ProductCatalog::adjustStock(2, 1, 'Receipt', 'Staff')['success'], 'Variant selection required');
check(!ProductCatalog::adjustStock(1, 1, 'Receipt', 'Staff', 11)['success'], 'Foreign variant rejected');
check(ProductCatalog::adjustStock(2, -2, 'Dispatch', 'Staff', 11)['success'], 'Variant adjustment succeeds');
check((int)$db->query('SELECT stock_qty FROM product_variants WHERE id = 11')->fetchColumn() === 3, 'Variant balance persisted');
check((int)$db->query('SELECT stock_qty FROM products WHERE id = 2')->fetchColumn() === 3, 'Aggregate balance persisted');
$db->exec("CREATE TRIGGER reject_ledger BEFORE INSERT ON inventory_ledger BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
check(!ProductCatalog::adjustStock(2, 1, 'Receipt', 'Staff', 11)['success'], 'Ledger failure rejects adjustment');
check((int)$db->query('SELECT stock_qty FROM product_variants WHERE id = 11')->fetchColumn() === 3 &&
    (int)$db->query('SELECT stock_qty FROM products WHERE id = 2')->fetchColumn() === 3, 'Ledger failure rolls back both balances');
check(ProductCatalog::delete(1), 'Archive succeeds');
check($db->query('SELECT status FROM products WHERE id = 1')->fetchColumn() === 'draft', 'Archive preserves product');
$db->exec("
    CREATE TABLE audit_repair_proposals (id INTEGER PRIMARY KEY, finding_id INTEGER, status TEXT, approved_by INTEGER, executed_at TEXT);
    CREATE TABLE audit_findings (id INTEGER PRIMARY KEY, status TEXT, resolved_at TEXT);
    INSERT INTO audit_findings VALUES (1, 'open', NULL);
    INSERT INTO audit_repair_proposals VALUES (1, 1, 'pending', NULL, NULL);
    CREATE TABLE ai_providers (provider_key TEXT PRIMARY KEY);
");
$audit = \DTBrand\AutoAuditEngine::getInstance($db);
check($audit->reviewProposal(1, 'approved', 1)['status'] === 'approved', 'Approval records a decision');
check($db->query('SELECT resolved_at FROM audit_findings WHERE id = 1')->fetchColumn() === null, 'Approval does not resolve a finding');
check($db->query('SELECT executed_at FROM audit_repair_proposals WHERE id = 1')->fetchColumn() === null, 'Approval does not claim execution');
check(($audit->reviewProposal(1, 'approved', 1)['status_code'] ?? 0) === 409, 'Repeated approval rejected');
check(empty($audit->executeSafeRepair('purge_expired_resets')['success']), 'Missing repair prerequisite rejected');
$ai = \DTBrand\AiManager::getInstance($db);
check(empty($ai->saveProvider(['provider_key' => 'openai', 'base_url' => 'https://example.com/v1'])['success']), 'Unapproved provider destination rejected');
check(empty($ai->saveProvider(['provider_key' => 'openai', 'base_url' => 'https://api.openai.com/v1', 'api_key_env_var' => 'DB_PASSWORD'])['success']), 'Unapproved secret reference rejected');
$db->exec("
    ALTER TABLE products ADD COLUMN retail_price REAL DEFAULT 100;
    CREATE TABLE product_price_history (product_id INTEGER, product_type TEXT, role_tier TEXT, field_name TEXT,
        old_price REAL, new_price REAL, currency TEXT, changed_by TEXT, changed_by_id INTEGER, change_reason TEXT, created_at TEXT);
");
ProductCatalog::invalidateCache();
check(ProductCatalog::update(1, ['retail_price' => 120])['success'], 'Price update succeeds');
check((int)$db->query('SELECT new_price FROM product_price_history')->fetchColumn() === 120, 'Price history persisted');
$db->exec("CREATE TRIGGER reject_price_history BEFORE INSERT ON product_price_history BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
check(!ProductCatalog::update(1, ['retail_price' => 140])['success'], 'Price update fails when history cannot be written');
check((int)$db->query('SELECT retail_price FROM products WHERE id = 1')->fetchColumn() === 120, 'Price update rolled back');
$db->exec("
    CREATE TABLE ai_bound_proposals (token TEXT PRIMARY KEY, actor_id INTEGER, payload TEXT, expires_at INTEGER, status TEXT);
    CREATE TABLE seo_metadata (id INTEGER PRIMARY KEY, page_route TEXT UNIQUE, meta_title TEXT, meta_description TEXT, meta_keywords TEXT);
");
$proposal = ['page_route' => '/shop', 'meta_title' => 'Approved title', 'meta_description' => 'Description', 'meta_keywords' => 'textile'];
$insert = $db->prepare('INSERT INTO ai_bound_proposals VALUES (?, ?, ?, ?, ?)');
$insert->execute(['valid', 1, json_encode($proposal), time() + 60, 'pending']);
$insert->execute(['expired', 1, json_encode($proposal), time() - 1, 'pending']);
check(!$ai->confirmProposal('valid', 2)['success'], 'Other actor cannot claim proposal');
check(!$ai->confirmProposal('expired', 1)['success'], 'Expired proposal rejected');
check($ai->confirmProposal('valid', 1, ['page_route' => '/other', 'meta_title' => 'Injected'])['success'], 'Bound proposal published');
check($db->query('SELECT meta_title FROM seo_metadata')->fetchColumn() === 'Approved title', 'Caller payload ignored');
check(!$ai->confirmProposal('valid', 1)['success'], 'Replay rejected');
session_destroy();
echo "Passed {$checks} isolated checks.\n";

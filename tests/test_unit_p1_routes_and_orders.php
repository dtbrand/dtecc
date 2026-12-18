<?php
declare(strict_types=1);

/**
 * tests/test_unit_p1_routes_and_orders.php
 * Slice P1-2 Verification Suite (isolated pdo_sqlite + subprocess HTTP-like checks)
 * Verifies: DT-017, DT-018, DT-019, DT-020, DT-052, DT-059, DT-060, DT-061, DT-062
 */

$passed = 0;
$failed = 0;

function p12_assert(bool $cond, string $label): void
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

$tmpDb = tempnam(sys_get_temp_dir(), 'dt_p12_db_') . '.sqlite';
if (file_exists($tmpDb)) {
    @unlink($tmpDb);
}

$pdo = new PDO('sqlite:' . $tmpDb);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->exec("
    CREATE TABLE categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        status TEXT DEFAULT 'active',
        display_order INTEGER DEFAULT 0
    );
    CREATE TABLE products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        name TEXT NULL,
        slug TEXT NOT NULL UNIQUE,
        sku TEXT NOT NULL UNIQUE,
        category_id INTEGER DEFAULT 1,
        category TEXT DEFAULT 'Silk Sarees',
        category_name TEXT DEFAULT 'Silk Sarees',
        fabric TEXT DEFAULT 'Pure Silk',
        mrp REAL DEFAULT 5000,
        retail_price REAL DEFAULT 4000,
        customer_price REAL DEFAULT 4000,
        wholesale_price REAL DEFAULT 2500,
        reseller_price REAL DEFAULT 3200,
        stock_qty INTEGER DEFAULT 25,
        reviews_count INTEGER DEFAULT 0,
        status TEXT DEFAULT 'in_stock'
    );
    CREATE TABLE product_variants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        sku TEXT NULL,
        color TEXT NULL,
        size TEXT NULL,
        stock_qty INTEGER DEFAULT 10,
        status TEXT DEFAULT 'active'
    );
    CREATE TABLE customers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT DEFAULT '',
        type TEXT DEFAULT 'retail',
        status TEXT DEFAULT 'active',
        city TEXT DEFAULT 'Surat',
        state TEXT DEFAULT 'Gujarat',
        credit_limit REAL DEFAULT 0,
        lifetime_spend REAL DEFAULT 0,
        total_orders INTEGER DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_number TEXT NOT NULL UNIQUE,
        customer_id INTEGER DEFAULT 0,
        customer_name TEXT NOT NULL,
        customer_phone TEXT NOT NULL,
        customer_email TEXT DEFAULT '',
        shipping_address TEXT DEFAULT '',
        city TEXT DEFAULT '',
        state TEXT DEFAULT '',
        pincode TEXT DEFAULT '',
        billing_address TEXT DEFAULT '',
        billing_firm TEXT DEFAULT '',
        billing_gstin TEXT DEFAULT '',
        channel TEXT DEFAULT 'retail',
        subtotal REAL NOT NULL DEFAULT 0,
        discount REAL DEFAULT 0,
        gst_amount REAL DEFAULT 0,
        shipping_fee REAL DEFAULT 0,
        total_amount REAL NOT NULL DEFAULT 0,
        payment_method TEXT DEFAULT 'upi',
        payment_status TEXT DEFAULT 'pending',
        fulfillment_status TEXT DEFAULT 'processing',
        order_status TEXT DEFAULT 'processing',
        tracking_number TEXT DEFAULT '',
        courier_name TEXT DEFAULT '',
        utr_reference TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        product_title TEXT NOT NULL,
        sku TEXT NOT NULL,
        unit_price REAL NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        total_price REAL NOT NULL
    );
    CREATE TABLE order_status_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        previous_status TEXT NULL,
        new_status TEXT NOT NULL,
        comment TEXT NULL,
        updated_by TEXT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE returns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_number TEXT NOT NULL,
        customer_phone TEXT DEFAULT '',
        reason TEXT NOT NULL,
        refund_amount REAL DEFAULT 0,
        status TEXT DEFAULT 'requested',
        qc_status TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE inventory_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        sku TEXT DEFAULT '',
        delta INTEGER NOT NULL DEFAULT 0,
        movement_type TEXT DEFAULT 'inward',
        adjustment_qty INTEGER DEFAULT 0,
        previous_qty INTEGER DEFAULT 0,
        new_qty INTEGER DEFAULT 0,
        reason TEXT DEFAULT '',
        reference_id TEXT DEFAULT '',
        operator TEXT DEFAULT 'Admin',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE whatsapp_campaigns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        segment TEXT DEFAULT 'all',
        message TEXT NOT NULL,
        recipients_count INTEGER DEFAULT 0,
        status TEXT DEFAULT 'queued',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE notification_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        template_key TEXT NOT NULL UNIQUE,
        channel TEXT DEFAULT 'whatsapp',
        category TEXT DEFAULT 'utility',
        title TEXT NOT NULL,
        subject TEXT DEFAULT '',
        content TEXT NOT NULL,
        status TEXT DEFAULT 'active'
    );
    CREATE TABLE notifications_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel TEXT NOT NULL,
        recipient TEXT NOT NULL,
        template_key TEXT DEFAULT '',
        subject TEXT DEFAULT '',
        content TEXT DEFAULT '',
        provider TEXT DEFAULT 'manual',
        status TEXT DEFAULT 'queued',
        error_message TEXT DEFAULT '',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE payment_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER DEFAULT NULL,
        order_number TEXT NOT NULL,
        customer_name TEXT DEFAULT '',
        customer_phone TEXT DEFAULT '',
        gateway TEXT NOT NULL,
        payment_method TEXT DEFAULT 'upi',
        amount REAL NOT NULL,
        currency TEXT DEFAULT 'INR',
        status TEXT DEFAULT 'pending',
        gateway_order_id TEXT DEFAULT '',
        gateway_payment_id TEXT DEFAULT '',
        utr_reference TEXT DEFAULT '',
        ip_address TEXT DEFAULT '',
        payload_json TEXT DEFAULT '{}',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE payment_gateways (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        gateway_key TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        is_active INTEGER DEFAULT 1,
        is_test_mode INTEGER DEFAULT 0,
        config_json TEXT DEFAULT '{}'
    );
    CREATE TABLE coupons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        discount_type TEXT DEFAULT 'percentage',
        discount_value REAL NOT NULL,
        min_order_value REAL DEFAULT 0,
        min_order_amount REAL DEFAULT 0,
        max_discount REAL DEFAULT 0,
        usage_limit INTEGER DEFAULT 100,
        per_user_limit INTEGER DEFAULT 1,
        used_count INTEGER DEFAULT 0,
        channel TEXT DEFAULT 'all',
        status TEXT DEFAULT 'active',
        starts_at TEXT NULL,
        expires_at TEXT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE coupon_usages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        coupon_code TEXT NOT NULL,
        order_number TEXT NOT NULL,
        customer_name TEXT DEFAULT '',
        customer_phone TEXT DEFAULT '',
        order_subtotal REAL DEFAULT 0,
        discount_amount REAL DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE coupon_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        coupon_code TEXT NOT NULL,
        action TEXT NOT NULL,
        actor TEXT DEFAULT 'Admin',
        details TEXT DEFAULT '',
        coupon_id INTEGER DEFAULT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE shipping_zones (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        zone_code TEXT DEFAULT 'zone_a',
        zone_name TEXT DEFAULT 'Zone A',
        name TEXT DEFAULT 'Zone A',
        state_names TEXT DEFAULT 'Gujarat',
        states TEXT DEFAULT 'Gujarat',
        city_names TEXT DEFAULT 'Surat',
        pincode_prefixes TEXT DEFAULT '39',
        base_rate REAL DEFAULT 40,
        per_unit_rate REAL DEFAULT 20,
        free_threshold REAL DEFAULT 999,
        free_above REAL DEFAULT 999,
        sla TEXT DEFAULT '2 Days',
        is_active INTEGER DEFAULT 1
    );
    CREATE TABLE shipping_exceptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_number TEXT NULL,
        awb_number TEXT NULL,
        carrier TEXT DEFAULT 'Delhivery',
        status TEXT DEFAULT 'PENDING',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE shipping_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT NULL,
        carrier TEXT NULL,
        awb_number TEXT NULL,
        order_number TEXT NULL,
        admin_user TEXT NULL,
        ip_address TEXT NULL,
        details TEXT NULL,
        status_code INTEGER DEFAULT 200,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NULL,
        action TEXT NULL,
        entity_type TEXT NULL,
        entity_id TEXT NULL,
        old_value TEXT NULL,
        new_value TEXT NULL,
        status TEXT NULL,
        description TEXT NULL,
        admin_id INTEGER NULL,
        ip_address TEXT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key_name TEXT NOT NULL UNIQUE,
        value TEXT NULL,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone TEXT DEFAULT '',
        password_hash TEXT DEFAULT '',
        role TEXT DEFAULT 'super_admin',
        status TEXT DEFAULT 'active'
    );
");

$pdo->exec("
    INSERT INTO users (id, name, email, phone, password_hash, role, status) VALUES
        (1, 'DT Super Admin', 'admin@dtbrand.in', '9999999999', 'h', 'super_admin', 'active'),
        (2, 'Staff Admin', 'staff@dtbrand.in', '9999999998', 'h', 'admin', 'active');
    INSERT INTO categories (id, name, slug, status, display_order) VALUES (1, 'Silk Sarees', 'silk-sarees', 'active', 1);
    INSERT INTO products (id, title, name, slug, sku, category_id, category, category_name, mrp, retail_price, customer_price, wholesale_price, reseller_price, stock_qty, status)
        VALUES (10, 'Royal Kanjivaram Silk', 'Royal Kanjivaram Silk', 'royal-kanjivaram', 'KNJ-501', 1, 'Silk Sarees', 'Silk Sarees', 6000, 4500, 4500, 2800, 3500, 12, 'in_stock');
    INSERT INTO customers (id, name, phone, email, type, status, city, state) VALUES
        (1, 'Ramesh Tex Wholesale', '9898011122', 'ramesh@example.com', 'wholesale', 'active', 'Surat', 'Gujarat'),
        (2, 'Kiran Boutique Pending', '9898022233', 'kiran@example.com', 'retailer', 'pending', 'Jaipur', 'Rajasthan');
    INSERT INTO orders (id, order_number, customer_id, customer_name, customer_phone, shipping_address, city, state, pincode, channel, subtotal, gst_amount, total_amount, payment_method, payment_status, fulfillment_status, order_status)
        VALUES (501, 'DT-ORD-501', 1, 'Ramesh Tex Wholesale', '9898011122', 'Plot 12, Surat', 'Surat', 'Gujarat', '395002', 'wholesale', 5600, 280, 5880, 'upi', 'pending', 'processing', 'processing');
    INSERT INTO order_items (id, order_id, product_id, product_title, sku, unit_price, quantity, total_price)
        VALUES (1, 501, 10, 'Royal Kanjivaram Silk', 'KNJ-501', 2800, 2, 5600);
    INSERT INTO returns (id, order_number, customer_phone, reason, refund_amount, status)
        VALUES (1, 'DT-ORD-501', '9898011122', 'shade_mismatch', 2800, 'requested');
    INSERT INTO inventory_ledger (id, product_id, sku, delta, movement_type, adjustment_qty, previous_qty, new_qty, reason, reference_id)
        VALUES (1, 10, 'KNJ-501', 12, 'inward', 12, 0, 12, 'Opening depot lot', 'LOT-10');
    INSERT INTO whatsapp_campaigns (id, title, segment, message, recipients_count, status)
        VALUES (1, 'Wedding Blast', 'wholesale', 'New wedding sarees live.', 1, 'queued');
    INSERT INTO notification_templates (id, template_key, channel, category, title, subject, content, status)
        VALUES (1, 'dt_dispatch_wa', 'whatsapp', 'utility', 'Dispatch Alert', 'dt_dispatch_v1', 'Dispatched {{order_no}}', 'active');
    INSERT INTO notifications_log (id, channel, recipient, template_key, subject, content, status)
        VALUES (1, 'whatsapp', '919898011122', 'dt_dispatch_wa', 'Dispatch', 'Sent alert', 'queued');
    INSERT INTO payment_transactions (id, order_id, order_number, customer_name, customer_phone, gateway, payment_method, amount, status, utr_reference)
        VALUES (1, 501, 'DT-ORD-501', 'Ramesh Tex Wholesale', '9898011122', 'direct_upi', 'upi', 5880, 'pending', '412345678901');
    INSERT INTO coupons (id, code, title, discount_type, discount_value, usage_limit, status, expires_at)
        VALUES (1, 'SILK10', 'Silk 10%', 'percentage', 10, 50, 'active', '2026-12-31 23:59:59');
    INSERT INTO coupon_usages (id, coupon_code, order_number, customer_name, customer_phone, order_subtotal, discount_amount)
        VALUES (1, 'SILK10', 'DT-ORD-501', 'Ramesh Tex Wholesale', '9898011122', 5600, 560);
    INSERT INTO shipping_zones (id, zone_code, zone_name, name, state_names, states, city_names, pincode_prefixes, base_rate, per_unit_rate, free_threshold, free_above, sla, is_active)
        VALUES (1, 'zone_a', 'Zone A — Surat', 'Zone A — Surat', 'Gujarat', 'Gujarat', 'Surat', '39', 40, 20, 999, 999, '24-48h', 1);
    INSERT INTO shipping_exceptions (id, order_number, awb_number, carrier, status)
        VALUES (1, 'DT-ORD-501', 'AWB-9901', 'Delhivery', 'PENDING');
    INSERT INTO shipping_audit_logs (id, event_type, carrier, awb_number, order_number, admin_user, details, status_code)
        VALUES (1, 'LABEL_GENERATED', 'Delhivery', 'AWB-9901', 'DT-ORD-501', 'Admin', 'Generated label', 200);
");
$pdo = null;

function invoke_p12_api(string $relPath, string $sqlitePath, array $opts = []): array
{
    $root = str_replace('\\', '/', realpath(__DIR__ . '/..'));
    $target = $root . '/' . ltrim($relPath, '/');
    $sqliteVar = var_export($sqlitePath, true);
    $sessionVar = var_export($opts['session'] ?? [], true);
    $getVar = var_export($opts['get'] ?? [], true);
    $postVar = var_export($opts['post'] ?? [], true);
    $methodVar = var_export($opts['method'] ?? 'GET', true);
    $headersVar = var_export($opts['headers'] ?? [], true);
    $mockMode = !empty($opts['mock_mode']) ? 'true' : 'false';

    $script = <<<PHP
<?php
\$_SERVER['REQUEST_METHOD'] = {$methodVar};
\$_SERVER['REMOTE_ADDR'] = '127.0.0.1';
\$_SERVER['HTTP_HOST'] = 'localhost';
\$_SERVER['DOCUMENT_ROOT'] = '{$root}';
foreach ({$headersVar} as \$hk => \$hv) {
    \$_SERVER[\$hk] = \$hv;
}
\$_GET = {$getVar};
\$_POST = {$postVar};
\$_REQUEST = array_merge(\$_GET, \$_POST);
\$_SESSION = {$sessionVar};

require_once '{$root}/config/session.php';
dt_session_start();

require_once '{$root}/src/Database.php';
\$sqlite = new PDO('sqlite:' . {$sqliteVar});
\$sqlite->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
\\DTBrand\\Database::setPdo(\$sqlite, {$mockMode});

register_shutdown_function(function() {
    \$body = ob_get_clean();
    \$status = http_response_code();
    echo '__P12_SPLIT__' . json_encode([
        'status' => (\$status !== false && \$status > 0) ? (int)\$status : 200,
        'body' => \$body,
    ]);
});
ob_start();
require '{$target}';
PHP;

    $tmpScript = tempnam(sys_get_temp_dir(), 'dt_p12_run_') . '.php';
    file_put_contents($tmpScript, $script);
    $out = shell_exec('php ' . escapeshellarg($tmpScript) . ' 2>&1');
    @unlink($tmpScript);

    $parts = explode('__P12_SPLIT__', (string)$out);
    if (count($parts) >= 2) {
        $meta = json_decode($parts[1], true) ?: [];
        $body = (string)($meta['body'] ?? '');
        return [
            'status' => (int)($meta['status'] ?? 200),
            'body' => $body,
            'json' => json_decode($body, true),
            'raw' => $out,
        ];
    }
    return ['status' => 0, 'body' => (string)$out, 'json' => null, 'raw' => $out];
}

$adminSession = [
    'admin_logged_in' => true,
    'admin_user' => ['id' => 1, 'name' => 'Super Admin', 'email' => 'admin@dtbrand.in', 'role' => 'super_admin'],
    'csrf_token' => 'p12_test_csrf_token_abc',
];
$csrfHeader = ['HTTP_X_CSRF_TOKEN' => 'p12_test_csrf_token_abc'];

echo "Running P1-2 API Routes, Orders, WhatsApp, Inventory & Admin Tests...\n";

// 1. Orders analytics, returns_list, save_notes, update_address, return_update
$rAna = invoke_p12_api('api/orders.php', $tmpDb, ['get' => ['action' => 'analytics', 'range' => '1M'], 'session' => $adminSession]);
p12_assert($rAna['status'] === 200 && !empty($rAna['json']['success']) && (float)($rAna['json']['total_sales'] ?? 0) === 5880.0, 'api/orders.php GET analytics runs on SQLite and computes real total_sales (5880)');

$rRetAnon = invoke_p12_api('api/orders.php', $tmpDb, ['get' => ['action' => 'returns_list']]);
p12_assert(in_array($rRetAnon['status'], [401, 403], true), 'api/orders.php GET returns_list denies unauthenticated callers');

$rRetAdmin = invoke_p12_api('api/orders.php', $tmpDb, ['get' => ['action' => 'returns_list'], 'session' => $adminSession]);
p12_assert($rRetAdmin['status'] === 200 && !empty($rRetAdmin['json']['returns'][0]['order_number']), 'api/orders.php GET returns_list returns DB RMA records for admin');

$rNotesNoCsrf = invoke_p12_api('api/orders.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'post' => ['action' => 'save_notes', 'order_id' => 'DT-ORD-501', 'notes' => 'Test']]);
p12_assert($rNotesNoCsrf['status'] === 403, 'api/orders.php POST save_notes enforces CSRF token (403 without token)');

$rNotes404 = invoke_p12_api('api/orders.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'save_notes', 'order_id' => 'NO-SUCH-ORD', 'notes' => 'Test']]);
p12_assert($rNotes404['status'] === 404, 'api/orders.php POST save_notes returns 404 for unknown order');

$rNotesOk = invoke_p12_api('api/orders.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'save_notes', 'order_id' => 'DT-ORD-501', 'notes' => [['text' => 'Dispatch via VRL']]]]);
p12_assert($rNotesOk['status'] === 200 && !empty($rNotesOk['json']['success']), 'api/orders.php POST save_notes persists notes on real order');

$rAddr404 = invoke_p12_api('api/orders.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'update_address', 'order_id' => 'NO-SUCH-ORD', 'shipping_address' => 'New Addr']]);
p12_assert($rAddr404['status'] === 404, 'api/orders.php POST update_address returns 404 for unknown order');

$rAddrOk = invoke_p12_api('api/orders.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSession,
    'headers' => $csrfHeader,
    'post' => [
        'action' => 'update_address',
        'order_id' => 'DT-ORD-501',
        'customer_name' => 'Ramesh Exports',
        'customer_phone' => '9898011199',
        'shipping_address' => 'Godown 9, Ring Road, Surat - 395002',
        'billing_address' => 'Shop 18, Textile Market, Surat - 395002',
        'billing_firm' => 'Ramesh Silk LLP',
        'billing_gstin' => '24ABCDE1234F1Z5',
    ],
]);
$verifyPdo = new PDO('sqlite:' . $tmpDb);
$ordAfter = $verifyPdo->query("SELECT customer_name, shipping_address, billing_address, billing_firm, billing_gstin, notes FROM orders WHERE id = 501")->fetch(PDO::FETCH_ASSOC);
p12_assert(
    $rAddrOk['status'] === 200
    && ($ordAfter['shipping_address'] ?? '') === 'Godown 9, Ring Road, Surat - 395002'
    && ($ordAfter['billing_gstin'] ?? '') === '24ABCDE1234F1Z5'
    && str_contains((string)($ordAfter['notes'] ?? ''), 'Dispatch via VRL'),
    'api/orders.php update_address & save_notes persist shipping, billing GSTIN, firm, and notes in SQLite/SQL'
);

$rRetUp404 = invoke_p12_api('api/orders.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'return_update', 'id' => 999, 'status' => 'approved']]);
p12_assert($rRetUp404['status'] === 404, 'api/orders.php POST return_update returns 404 for unknown RMA ID');

$rRetUpOk = invoke_p12_api('api/orders.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'return_update', 'rma_number' => 'RMA-1001', 'status' => 'approved', 'qc_status' => 'QC Passed']]);
$retAfter = $verifyPdo->query("SELECT status, qc_status FROM returns WHERE id = 1")->fetch(PDO::FETCH_ASSOC);
p12_assert($rRetUpOk['status'] === 200 && ($retAfter['status'] ?? '') === 'approved' && ($retAfter['qc_status'] ?? '') === 'QC Passed', 'api/orders.php POST return_update updates RMA status & qc_status by rma_number');

// 2. WhatsApp Studio & template persistence
$rWaAnon = invoke_p12_api('api/whatsapp.php', $tmpDb, ['get' => ['action' => 'studio']]);
p12_assert(in_array($rWaAnon['status'], [401, 403], true), 'api/whatsapp.php GET studio denies unauthenticated callers');

$rWaStudio = invoke_p12_api('api/whatsapp.php', $tmpDb, ['get' => ['action' => 'studio'], 'session' => $adminSession]);
p12_assert(
    $rWaStudio['status'] === 200
    && !empty($rWaStudio['json']['success'])
    && (int)($rWaStudio['json']['counts']['total_contacts'] ?? -1) === 2
    && (int)($rWaStudio['json']['counts']['pending_contacts'] ?? -1) === 1
    && count($rWaStudio['json']['campaigns'] ?? []) === 1
    && count($rWaStudio['json']['templates'] ?? []) === 1
    && count($rWaStudio['json']['logs'] ?? []) === 1
    && ($rWaStudio['json']['gateway']['meta_configured'] ?? true) === false,
    'api/whatsapp.php GET studio returns real DB counts, leads, campaigns, templates, logs, and honest unconfigured Meta state'
);

$rWaTpl = invoke_p12_api('api/whatsapp.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSession,
    'headers' => $csrfHeader,
    'post' => ['action' => 'save_template', 'template_key' => 'dt_new_tpl', 'title' => 'Festive Catalog', 'category' => 'marketing', 'content' => 'Hello {{name}}'],
]);
$tplCnt = (int)$verifyPdo->query("SELECT COUNT(*) FROM notification_templates WHERE template_key = 'dt_new_tpl'")->fetchColumn();
p12_assert($rWaTpl['status'] === 200 && $tplCnt === 1 && !str_contains((string)($rWaTpl['json']['message'] ?? ''), 'synchronized with Meta'), 'api/whatsapp.php POST save_template persists in DB without fake Meta sync claim');

// 3. Inventory ledger endpoint
$rInvAnon = invoke_p12_api('api/inventory_ledger.php', $tmpDb, []);
p12_assert(in_array($rInvAnon['status'], [401, 403], true), 'api/inventory_ledger.php denies unauthenticated callers');

$rInvMock = invoke_p12_api('api/inventory_ledger.php', $tmpDb, ['session' => $adminSession, 'mock_mode' => true]);
p12_assert(in_array($rInvMock['status'], [401, 503], true), 'api/inventory_ledger.php fails closed with 401/503 in offline/mock mode');

$rInvOk = invoke_p12_api('api/inventory_ledger.php', $tmpDb, ['session' => $adminSession]);
p12_assert(
    $rInvOk['status'] === 200
    && count($rInvOk['json']['ledger'] ?? []) === 1
    && (int)($rInvOk['json']['total_skus'] ?? 0) === 1
    && count($rInvOk['json']['low_stock'] ?? []) === 1,
    'api/inventory_ledger.php returns real ledger rows, total_skus, and low_stock items'
);

// 4. Shipping, Coupons, Reports, Payments, Pricing action parity & zero-mock hardening
$rShipZones = invoke_p12_api('api/shipping.php', $tmpDb, ['get' => ['action' => 'zones'], 'session' => $adminSession]);
$rShipRates = invoke_p12_api('api/shipping.php', $tmpDb, ['get' => ['action' => 'rates'], 'session' => $adminSession]);
$rShipEx = invoke_p12_api('api/shipping.php', $tmpDb, ['get' => ['action' => 'exceptions'], 'session' => $adminSession]);
$rShipAudit = invoke_p12_api('api/shipping.php', $tmpDb, ['get' => ['action' => 'audit_logs'], 'session' => $adminSession]);
p12_assert(
    !empty($rShipZones['json']['zones'])
    && !empty($rShipRates['json']['rates'])
    && !empty($rShipEx['json']['exceptions'])
    && !empty($rShipAudit['json']['audit_logs'])
    && !empty($rShipAudit['json']['logs']),
    'api/shipping.php supports zones, rates, exceptions, and audit_logs action aliases'
);

$rCoupOffline = invoke_p12_api('api/coupons.php', $tmpDb, ['get' => ['action' => 'get_all'], 'session' => $adminSession, 'mock_mode' => true]);
p12_assert($rCoupOffline['status'] === 503 && !str_contains($rCoupOffline['body'], 'FESTIVE25'), 'api/coupons.php fails closed 503 when DB unavailable (no FESTIVE25/Meera Ben mock)');

$rCoupUsage = invoke_p12_api('api/coupons.php', $tmpDb, ['get' => ['action' => 'usage'], 'session' => $adminSession]);
$rCoupExtend = invoke_p12_api('api/coupons.php', $tmpDb, ['method' => 'POST', 'session' => $adminSession, 'headers' => $csrfHeader, 'post' => ['action' => 'extend', 'id' => 1, 'days' => 15, 'add_limit' => 25]]);
p12_assert(
    $rCoupUsage['status'] === 200
    && count($rCoupUsage['json']['usage'] ?? []) === 1
    && count($rCoupUsage['json']['usages'] ?? []) === 1
    && $rCoupExtend['status'] === 200
    && !empty($rCoupExtend['json']['expires_at']),
    'api/coupons.php supports action=usage alias and SQLite-compatible extend action'
);

$rRepGst = invoke_p12_api('api/reports.php', $tmpDb, ['get' => ['action' => 'data', 'type' => 'gst'], 'session' => $adminSession]);
p12_assert(
    $rRepGst['status'] === 200
    && ($rRepGst['json']['action'] ?? '') === 'data'
    && !empty($rRepGst['json']['hsn_breakdown'][0]['hsn_code'])
    && (float)($rRepGst['json']['summary']['gross_sales'] ?? 0) === 5880.0,
    'api/reports.php GET action=data&type=gst returns real summary & HSN breakdown'
);

$rPayTx = invoke_p12_api('api/payments.php', $tmpDb, ['get' => ['action' => 'transactions'], 'session' => $adminSession]);
p12_assert($rPayTx['status'] === 200 && count($rPayTx['json']['transactions'] ?? []) === 1, 'api/payments.php GET transactions returns real payment ledger for admin');

$rPayApprove = invoke_p12_api('api/payments.php', $tmpDb, [
    'method' => 'POST',
    'session' => $adminSession,
    'headers' => $csrfHeader,
    'post' => ['action' => 'approve_utr', 'transaction_id' => 1, 'order_number' => 'DT-ORD-501', 'utr_ref' => '412345678901'],
]);
$payOrderRow = $verifyPdo->query("SELECT payment_status FROM orders WHERE id = 501")->fetch(PDO::FETCH_ASSOC);
$payTxRow = $verifyPdo->query("SELECT status FROM payment_transactions WHERE id = 1")->fetch(PDO::FETCH_ASSOC);
$prodStockAfter = (int)$verifyPdo->query("SELECT stock_qty FROM products WHERE id = 10")->fetchColumn();
p12_assert(
    $rPayApprove['status'] === 200
    && ($payOrderRow['payment_status'] ?? '') === 'paid'
    && ($payTxRow['status'] ?? '') === 'captured'
    && $prodStockAfter === 10,
    'api/payments.php POST approve_utr marks order paid, captures tx, and decrements product stock'
);

$rPriceMatrix = invoke_p12_api('api/pricing.php', $tmpDb, ['get' => ['action' => 'matrix'], 'session' => $adminSession]);
p12_assert(
    $rPriceMatrix['status'] === 200
    && !empty($rPriceMatrix['json']['bands'][0]['category'])
    && (int)($rPriceMatrix['json']['bands'][0]['sku_count'] ?? 0) === 1
    && count($rPriceMatrix['json']['coupons'] ?? []) === 1,
    'api/pricing.php GET action=matrix returns bands, matrix, and coupons'
);

// 5. DT-052, DT-059, DeveloperManager webhook path static verification
$root = __DIR__ . '/..';
$orderViewJs = (string)file_get_contents($root . '/admin/orders/assets/js/order-view.js');
$orderAddrPhp = (string)file_get_contents($root . '/admin/orders/components/order-address.php');
$devMgrPhp = (string)file_get_contents($root . '/src/DeveloperManager.php');
$adminIdx = (string)file_get_contents($root . '/admin/index.php');
$edgeBridge = (string)file_get_contents($root . '/cloudflare/admin-edge-bridge.js');
$admHeader = (string)file_get_contents($root . '/admin/includes/adminheader.php');
$admSidebar = (string)file_get_contents($root . '/admin/includes/adminsidebar.php');
$prodCard = (string)file_get_contents($root . '/admin/products/components/product-card.php');

$addrFnSlicePos = strpos($orderViewJs, 'openAddressEditModal');
$addrFnSlice = $addrFnSlicePos !== false ? substr($orderViewJs, $addrFnSlicePos, 4500) : '';
p12_assert(
    !str_contains($orderViewJs, 'DTB-001620')
    && !str_contains($addrFnSlice, '24AAECJ1928K1Z5')
    && !str_contains($orderViewJs, 'Wholesale Consignee (Surat Depot)')
    && !str_contains($orderAddrPhp, 'DTB-001620')
    && !str_contains($orderAddrPhp, '24AAECJ1928K1Z5'),
    'order-view.js address modal/save and order-address.php contain zero hardcoded DTB-001620/buyer GSTIN/Surat fallback constants'
);
p12_assert(
    !str_contains($devMgrPhp, 'yourdomain.com/api/whatsapp/webhook.php')
    && !str_contains($adminIdx, '/admin/reviews/view.php')
    && !str_contains($edgeBridge, '/admin/reviews/view.php')
    && !str_contains($admHeader, '/Shared/Asset/')
    && !str_contains($admSidebar, '/Shared/Asset/')
    && !str_contains($prodCard, '/Shared/Asset/'),
    'DT-052 & DeveloperManager: broken review links, Shared/Asset paths, and invalid webhook URL removed'
);

$verifyPdo = null;
@unlink($tmpDb);

echo "\nP1-2 Summary: {$passed} PASSED, {$failed} FAILED\n";
exit($failed > 0 ? 1 : 0);

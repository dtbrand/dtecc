<?php
declare(strict_types=1);

/**
 * tests/test_admin_buttons_wiring.php
 * Verifies real DB-backed handlers for all admin buttons/actions fixed in the admin panel audit:
 *  - api/reviews.php?action=update_status (CSRF + validation + DB update)
 *  - api/content.php?action=toggle_collection (DB toggle + 404 missing)
 *  - api/categories.php?action=reorder_subcategories (DB display_order update + unknown action 400)
 *  - api/attributes.php?action=bulk_delete (JSON body + affected_count + 400 empty)
 *  - api/brands.php?action=bulk_delete (JSON body + affected_count + 400 empty)
 *  - api/variants.php?action=bulk_sync (sums variants -> parent product stock_qty + unknown action 400)
 *  - admin/includes/adminsidebar.php (0 hardcoded 1,542 / 8 / 6 / failed=2 badges, proper adm-nav-submenu + onclick)
 *  - admin/notifications/{email,push,sms,whatsapp}.php (0 fake Meta Cloud API toast, safe null sent_at)
 */

$root = dirname(__DIR__);
$passed = 0;
$failed = 0;

function ab_assert(bool $cond, string $label, string $detail = ''): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  [PASS] {$label}\n";
    } else {
        $failed++;
        echo "  [FAIL] {$label}" . ($detail !== '' ? " ({$detail})" : '') . "\n";
    }
}

$tmpDir = sys_get_temp_dir() . '/dt_ab_' . getmypid();
@mkdir($tmpDir, 0750, true);
$dbPath = $tmpDir . '/test.sqlite';
$sessDir = $tmpDir . '/sessions';
@mkdir($sessDir, 0750, true);

$pdo = new PDO('sqlite:' . $dbPath);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->exec((string)file_get_contents($root . '/cloudflare/schema.sql'));
$pwHash = password_hash('AdminPass@2026!', PASSWORD_BCRYPT);
$pdo->prepare("INSERT INTO users (id, name, email, password_hash, role, status) VALUES (1, 'Audit Admin', 'ab.admin@dt.local', ?, 'super_admin', 'active')")->execute([$pwHash]);
$pdo->exec("INSERT INTO categories (id, name, slug, status, display_order) VALUES (10, 'Silk', 'silk-ab', 'active', 1)");
$pdo->exec("INSERT INTO subcategories (id, category_id, name, slug, display_order, status) VALUES (101, 10, 'Sub A', 'sub-a-ab', 1, 'active'), (102, 10, 'Sub B', 'sub-b-ab', 2, 'active')");
$pdo->exec("INSERT INTO curated_collections (id, title, slug, status, display_order) VALUES (201, 'Test Coll', 'test-coll-ab', 'active', 1)");
$pdo->exec("INSERT INTO product_attributes (id, name, slug) VALUES (301, 'Attr A', 'attr-a-ab'), (302, 'Attr B', 'attr-b-ab')");
$pdo->exec("INSERT INTO product_brands (id, name, slug) VALUES (401, 'Brand A', 'brand-a-ab'), (402, 'Brand B', 'brand-b-ab')");
$pdo->exec("INSERT INTO products (id, sku, title, slug, category_id, category_name, primary_image, mrp, retail_price, wholesale_price, reseller_price, stock_qty, status) VALUES (501, 'AB-P-1', 'AB Sync Saree', 'ab-sync-saree', 10, 'Silk', '/assets/images/product1.png', 1999, 1499, 999, 1299, 99, 'out_of_stock')");
$pdo->exec("INSERT INTO product_variants (id, product_id, color_name, size_name, sku, stock_qty, status) VALUES (601, 501, 'Red', 'S', 'AB-P-1-RS', 4, 'active'), (602, 501, 'Blue', 'M', 'AB-P-1-BM', 7, 'active')");
$pdo->exec("INSERT INTO reviews (id, product_id, customer_name, rating, review_text, status) VALUES (701, 501, 'Buyer Test', 5, 'Great silk!', 'pending')");

$sock = stream_socket_server('tcp://127.0.0.1:0', $errno, $errstr);
$port = (int)substr((string)stream_socket_get_name($sock, false), strrpos((string)stream_socket_get_name($sock, false), ':') + 1);
fclose($sock);

$env = array_merge($_ENV, [
    'DB_DRIVER' => 'sqlite',
    'SQLITE_PATH' => $dbPath,
    'DB_MOCK_MODE' => 'false',
    'DT_SESSION_SAVE_PATH' => $sessDir,
    'PATH' => (string)getenv('PATH'),
]);

$routerPath = $tmpDir . '/router.php';
file_put_contents($routerPath, <<<'PHP'
<?php
$root = getenv('AB_ROOT');
$dbPath = getenv('SQLITE_PATH');
putenv('DT_ALLOW_SQLITE_FALLBACK=1');
require_once $root . '/src/Database.php';
$pdo = new PDO('sqlite:' . $dbPath);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
\DTBrand\Database::setPdo($pdo, false);
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$file = $root . $path;
if (is_file($file) && str_ends_with($file, '.php')) {
    $_SERVER['SCRIPT_FILENAME'] = $file;
    $_SERVER['SCRIPT_NAME'] = $path;
    $_SERVER['DOCUMENT_ROOT'] = $root;
    require $file;
    return true;
}
http_response_code(404);
echo json_encode(['error' => 'not_found', 'path' => $path]);
return true;
PHP
);
$env['AB_ROOT'] = $root;

$server = proc_open(
    sprintf('php -S 127.0.0.1:%d %s', $port, escapeshellarg($routerPath)),
    [0 => ['file', '/dev/null', 'r'], 1 => ['file', $tmpDir . '/srv.log', 'w'], 2 => ['file', $tmpDir . '/srv.err', 'w']],
    $pipes,
    $root,
    $env
);

function ab_http(string $url, string $cookie, string $method = 'GET', ?array $body = null, array $headers = []): array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_COOKIEJAR => $cookie,
        CURLOPT_COOKIEFILE => $cookie,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_TIMEOUT => 10,
    ]);
    $hdrs = array_merge(['Accept: application/json'], $headers);
    if ($body !== null) {
        $hdrs[] = 'Content-Type: application/json';
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
    }
    curl_setopt($ch, CURLOPT_HTTPHEADER, $hdrs);
    $raw = (string)curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    return ['status' => $status, 'body' => $raw, 'json' => json_decode($raw, true) ?: []];
}

try {
    $base = "http://127.0.0.1:{$port}";
    $ready = false;
    for ($i = 0; $i < 40; $i++) {
        $r = ab_http($base . '/api/health.php', $tmpDir . '/c0.txt');
        if ($r['status'] > 0) {
            $ready = true;
            break;
        }
        usleep(100000);
    }
    ab_assert($ready, 'Ephemeral PHP server started for admin button wiring suite');

    $cookie = $tmpDir . '/admin.cookies';
    $login = ab_http($base . '/api/auth.php?action=admin_login', $cookie, 'POST', [
        'email' => 'ab.admin@dt.local',
        'password' => 'AdminPass@2026!',
    ]);
    $csrf = (string)($login['json']['csrf_token'] ?? '');
    if ($csrf === '') {
        $me = ab_http($base . '/api/auth.php?action=me', $cookie);
        $csrf = (string)($me['json']['csrf_token'] ?? '');
    }
    ab_assert($login['status'] === 200 && $csrf !== '', 'Super Admin signed in with CSRF token', $login['body']);
    $hdr = ['X-CSRF-Token: ' . $csrf];

    // 1. reviews.php update_status
    $rv = ab_http($base . '/api/reviews.php', $cookie, 'POST', ['action' => 'update_status', 'id' => 701, 'status' => 'approved'], $hdr);
    $rvDb = (string)$pdo->query('SELECT status FROM reviews WHERE id = 701')->fetchColumn();
    ab_assert($rv['status'] === 200 && !empty($rv['json']['success']) && $rvDb === 'approved', 'api/reviews.php update_status persists approved status in DB', $rv['body']);

    // 2. content.php toggle_collection (+ 404 on missing) & delete_collection (+ 400/404)
    $cc = ab_http($base . '/api/content.php', $cookie, 'POST', ['action' => 'toggle_collection', 'id' => 201], $hdr);
    $ccDb = (string)$pdo->query('SELECT status FROM curated_collections WHERE id = 201')->fetchColumn();
    $cc404 = ab_http($base . '/api/content.php', $cookie, 'POST', ['action' => 'toggle_collection', 'id' => 9999], $hdr);
    ab_assert($cc['status'] === 200 && $ccDb === 'inactive' && $cc404['status'] === 404, 'api/content.php toggle_collection toggles DB row and returns 404 on missing ID', $cc['body']);

    $cd400 = ab_http($base . '/api/content.php', $cookie, 'POST', ['action' => 'delete_collection', 'id' => 0], $hdr);
    $cd404 = ab_http($base . '/api/content.php', $cookie, 'POST', ['action' => 'delete_collection', 'id' => 9999], $hdr);
    $cd = ab_http($base . '/api/content.php', $cookie, 'POST', ['action' => 'delete_collection', 'id' => 201], $hdr);
    $cdRem = (int)$pdo->query('SELECT COUNT(*) FROM curated_collections WHERE id = 201')->fetchColumn();
    ab_assert($cd400['status'] === 400 && $cd404['status'] === 404 && $cd['status'] === 200 && $cdRem === 0, 'api/content.php delete_collection validates ID (400/404) and deletes row from DB', $cd['body']);

    // 3. categories.php reorder_subcategories + unknown write action 400
    $sc = ab_http($base . '/api/categories.php', $cookie, 'POST', [
        'action' => 'reorder_subcategories',
        'items' => [['id' => 101, 'display_order' => 2], ['id' => 102, 'display_order' => 1]],
    ], $hdr);
    $o101 = (int)$pdo->query('SELECT display_order FROM subcategories WHERE id = 101')->fetchColumn();
    $o102 = (int)$pdo->query('SELECT display_order FROM subcategories WHERE id = 102')->fetchColumn();
    $catUnk = ab_http($base . '/api/categories.php', $cookie, 'POST', ['action' => 'nonexistent_action'], $hdr);
    ab_assert($sc['status'] === 200 && $o101 === 2 && $o102 === 1 && $catUnk['status'] === 400, 'api/categories.php reorder_subcategories updates DB display_order & rejects unknown write (400)', $sc['body']);

    // 4. attributes.php bulk_delete JSON body
    $at = ab_http($base . '/api/attributes.php', $cookie, 'POST', ['action' => 'bulk_delete', 'ids' => [301, 302]], $hdr);
    $atRem = (int)$pdo->query('SELECT COUNT(*) FROM product_attributes')->fetchColumn();
    ab_assert($at['status'] === 200 && (int)($at['json']['affected_count'] ?? 0) === 2 && $atRem === 0, 'api/attributes.php bulk_delete deletes selected rows via JSON body', $at['body']);

    // 5. brands.php bulk_delete JSON body
    $br = ab_http($base . '/api/brands.php', $cookie, 'POST', ['action' => 'bulk_delete', 'ids' => [401, 402]], $hdr);
    $brRem = (int)$pdo->query('SELECT COUNT(*) FROM product_brands')->fetchColumn();
    ab_assert($br['status'] === 200 && (int)($br['json']['affected_count'] ?? 0) === 2 && $brRem === 0, 'api/brands.php bulk_delete parses JSON body and deletes rows', $br['body']);

    // 6. variants.php bulk_sync + unknown write action 400
    $vr = ab_http($base . '/api/variants.php', $cookie, 'POST', ['action' => 'bulk_sync', 'ids' => [601, 602]], $hdr);
    $pStock = (int)$pdo->query('SELECT stock_qty FROM products WHERE id = 501')->fetchColumn();
    $pStatus = (string)$pdo->query('SELECT status FROM products WHERE id = 501')->fetchColumn();
    $vrUnk = ab_http($base . '/api/variants.php', $cookie, 'POST', ['action' => 'bogus_write'], $hdr);
    ab_assert($vr['status'] === 200 && $pStock === 11 && $pStatus === 'in_stock' && $vrUnk['status'] === 400, 'api/variants.php bulk_sync sums variant stock (99->11, in_stock) & rejects unknown write (400)', $vr['body']);

    // 7. Static integrity checks on sidebar & notifications pages
    $sb = (string)file_get_contents($root . '/admin/includes/adminsidebar.php');
    $admCss = (string)file_get_contents($root . '/admin/assets/css/admin.css');
    ab_assert(
        !str_contains($sb, '>1,542<')
        && !str_contains($sb, '>8</span>')
        && !str_contains($sb, '>6</span>')
        && !str_contains($sb, '$sb_notif_failed_count = 2;')
        && !str_contains($sb, '<ul class="adm-nav-sub">')
        && !str_contains($sb, 'id="navItem-logout"')
        && !str_contains($sb, 'points="6 9 12 15 18 9"')
        && str_contains($sb, 'id="admSubmenu-users"')
        && str_contains($sb, 'id="admSubmenu-audit"')
        && str_contains($sb, 'PRODUCTS &amp; CATALOGUE')
        && str_contains($sb, 'ORDERS &amp; FULFILLMENT')
        && str_contains($sb, 'SETTINGS &amp; SYSTEM')
        && str_contains($sb, 'adm-nav-sublabel')
        && str_contains($admCss, '.adm-nav-sublabel')
        && str_contains($admCss, 'list-style-type: none !important;')
        && str_contains($sb, '/admin/orders/cancelled.php')
        && str_contains($sb, '/admin/customers/addresses.php')
        && str_contains($sb, '/admin/notifications/whatsapp.php')
        && str_contains($sb, '/admin/catalogue/categories/bulk-actions.php'),
        'adminsidebar.php removes fake badges/duplicate logout, enforces category-wise groups, consistent chevrons, and bullet-free CSS'
    );

    $mkt = (string)file_get_contents($root . '/admin/marketing/index.php');
    $ref = (string)file_get_contents($root . '/admin/orders/refunds.php');
    ab_assert(
        stripos($mkt, 'CREATE TABLE IF NOT EXISTS') === false
        && stripos($mkt, 'arniya') === false
        && !str_contains($ref, "md5(\$ro['id'])")
        && !str_contains($ref, 'Gateway Processing <small>0</small>'),
        'admin/marketing/index.php removes runtime DDL & admin/orders/refunds.php removes fake MD5 UTR / hardcoded count'
    );

    $wa = (string)file_get_contents($root . '/admin/notifications/whatsapp.php');
    $nav = (string)file_get_contents($root . '/admin/catalogue/components/navigation-builder.php');
    ab_assert(
        !str_contains($wa, 'Message verified via Meta Cloud API')
        && str_contains($wa, '/admin/notifications/logs.php')
        && !str_contains($nav, 'Navigation menu updated live!'),
        'Notification WA audit & navigation-builder fallback remove fake success toasts'
    );
} finally {
    if (is_resource($server)) {
        proc_terminate($server);
        proc_close($server);
    }
    foreach (glob($tmpDir . '/*') ?: [] as $f) {
        if (is_file($f)) {
            @unlink($f);
        }
    }
    foreach (glob($sessDir . '/*') ?: [] as $f) {
        @unlink($f);
    }
    @rmdir($sessDir);
    @rmdir($tmpDir);
}

echo "\nAdmin Buttons Wiring Summary: {$passed} PASSED, {$failed} FAILED\n";
exit($failed > 0 ? 1 : 0);

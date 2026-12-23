<?php
/**
 * api/content.php — Storefront Dynamic Content & Marketing Hydration API
 * DT Brand's & Jai Hanuman Tex
 *
 * Central public REST endpoint powering dynamic storefront rendering:
 * - Homepage layout & sections
 * - Hero sliders & promotional banners
 * - Announcements marquee
 * - Curated collections & pinned product lists
 * - SEO metadata & OpenGraph tags
 * - Reseller / WhatsApp share templates with placeholder resolution
 * - Social channels & official WhatsApp concierge
 */

declare(strict_types=1);

require_once __DIR__ . '/cors.php';
cors_preflight();
cors_headers();

if (!headers_sent()) {
    header('Content-Type: application/json; charset=UTF-8');
}

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ContentManager.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/_guard.php';

use DTBrand\ContentManager;
use DTBrand\Database;

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$rawInput = $method === 'GET' ? '' : (string)file_get_contents('php://input');
$jsonBody = $rawInput !== '' ? (json_decode($rawInput, true) ?: []) : [];
$postData = array_merge($_POST, is_array($jsonBody) ? $jsonBody : []);
$action = trim((string)($postData['action'] ?? ($_GET['action'] ?? 'homepage')));

if ($method === 'POST' || $method === 'PUT' || $method === 'DELETE') {
    dt_api_require_admin('manage storefront content and merchandising');
    $pdo = Database::getConnection();
    if ($pdo === null || Database::isMockMode()) {
        http_response_code(503);
        echo json_encode(['success' => false, 'message' => 'Database unavailable — content changes require live MariaDB.']);
        exit;
    }

    try {
        switch ($action) {
            case 'save_banner':
            case 'create_banner':
            case 'update_banner':
            case 'create_slide':
                $bid = ($action === 'create_banner' || $action === 'create_slide') ? 0 : (int)($postData['id'] ?? 0);
                $title = trim((string)($postData['title'] ?? ''));
                if ($title === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Banner title is required.']);
                    exit;
                }
                $subtitle = trim((string)($postData['subtitle'] ?? ''));
                $ctaText = trim((string)($postData['cta_text'] ?? ($postData['button_text'] ?? ($postData['cta'] ?? 'Explore'))));
                $ctaLink = trim((string)($postData['cta_link'] ?? ($postData['link_url'] ?? ($postData['link'] ?? '/shop'))));
                $placement = $action === 'create_slide' ? 'hero' : trim((string)($postData['placement'] ?? ($postData['slot'] ?? 'hero')));
                $deskImg = trim((string)($postData['image'] ?? ($postData['image_url'] ?? ($postData['desk_img'] ?? '/assets/images/product1.png'))));
                $mobImg = trim((string)($postData['image_mobile'] ?? ($postData['image_mobile_url'] ?? ($postData['mobile_img'] ?? $deskImg))));
                $priority = max(0, (int)($postData['display_order'] ?? ($postData['priority'] ?? 1)));
                $rawStatus = strtolower(trim((string)($postData['status'] ?? 'active')));
                $status = (strpos($rawStatus, 'inactive') !== false || strpos($rawStatus, 'draft') !== false || strpos($rawStatus, 'hidden') !== false) ? 'inactive' : 'active';

                if ($bid > 0) {
                    $st = $pdo->prepare("UPDATE banners SET title=?, subtitle=?, cta_text=?, cta_link=?, cta_url=?, placement=?, image=?, image_url=?, image_mobile=?, display_order=?, status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?");
                    $st->execute([$title, $subtitle, $ctaText, $ctaLink, $ctaLink, $placement, $deskImg, $deskImg, $mobImg, $priority, $status, $bid]);
                } else {
                    $st = $pdo->prepare("INSERT INTO banners (banner_type, placement, title, subtitle, cta_text, cta_link, cta_url, image, image_url, image_mobile, status, display_order, created_at, updated_at) VALUES ('hero', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)");
                    $st->execute([$placement, $title, $subtitle, $ctaText, $ctaLink, $ctaLink, $deskImg, $deskImg, $mobImg, $status, $priority]);
                    $bid = (int)$pdo->lastInsertId();
                }
                echo json_encode(['success' => true, 'id' => $bid, 'message' => 'Banner saved live to database.']);
                exit;

            case 'toggle_banner':
                $bid = (int)($postData['id'] ?? 0);
                if ($bid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid banner ID required.']);
                    exit;
                }
                $cur = $pdo->prepare("SELECT status FROM banners WHERE id = ? LIMIT 1");
                $cur->execute([$bid]);
                $row = $cur->fetch(\PDO::FETCH_ASSOC);
                if (!$row) {
                    http_response_code(404);
                    echo json_encode(['success' => false, 'message' => 'Banner not found.']);
                    exit;
                }
                $next = isset($postData['status']) && in_array($postData['status'], ['active', 'inactive'], true)
                    ? (string)$postData['status']
                    : ($row['status'] === 'active' ? 'inactive' : 'active');
                $pdo->prepare("UPDATE banners SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")->execute([$next, $bid]);
                echo json_encode(['success' => true, 'id' => $bid, 'status' => $next, 'message' => 'Banner status set to ' . $next . '.']);
                exit;

            case 'toggle_status':
                $tid = (int)($postData['id'] ?? 0);
                if ($tid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid record ID required.']);
                    exit;
                }
                $target = strtolower(trim((string)($postData['target'] ?? 'banner')));
                $tbl = $target === 'announcement' ? 'announcements' : ($target === 'collection' ? 'curated_collections' : 'banners');
                $cur = $pdo->prepare("SELECT status FROM `{$tbl}` WHERE id = ? LIMIT 1");
                $cur->execute([$tid]);
                $row = $cur->fetch(\PDO::FETCH_ASSOC);
                if (!$row) {
                    http_response_code(404);
                    echo json_encode(['success' => false, 'message' => 'Record not found.']);
                    exit;
                }
                $next = isset($postData['status']) && in_array($postData['status'], ['active', 'inactive'], true)
                    ? (string)$postData['status']
                    : ((string)($row['status'] ?? 'active') === 'active' ? 'inactive' : 'active');
                $pdo->prepare("UPDATE `{$tbl}` SET status = ? WHERE id = ?")->execute([$next, $tid]);
                echo json_encode(['success' => true, 'id' => $tid, 'status' => $next, 'message' => 'Status updated to ' . $next . '.']);
                exit;

            case 'create_announcement':
                $msg = trim((string)($postData['message'] ?? ''));
                if ($msg === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Announcement message is required.']);
                    exit;
                }
                $pdo->prepare("INSERT INTO announcements (title, message, link_url, bg_color, text_color, placement, status, display_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
                    ->execute([
                        trim((string)($postData['title'] ?? '')),
                        $msg,
                        trim((string)($postData['link_url'] ?? '/shop')),
                        trim((string)($postData['bg_color'] ?? '#8A681F')),
                        trim((string)($postData['text_color'] ?? '#FFFFFF')),
                        trim((string)($postData['placement'] ?? 'top_bar')),
                        trim((string)($postData['status'] ?? 'active')),
                        (int)($postData['display_order'] ?? 1),
                    ]);
                echo json_encode(['success' => true, 'id' => (int)$pdo->lastInsertId(), 'message' => 'Announcement saved.']);
                exit;

            case 'toggle_announcement':
                $aid = (int)($postData['id'] ?? 0);
                if ($aid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid announcement ID required.']);
                    exit;
                }
                $cur = $pdo->prepare("SELECT status FROM announcements WHERE id = ? LIMIT 1");
                $cur->execute([$aid]);
                $row = $cur->fetch(\PDO::FETCH_ASSOC);
                if (!$row) {
                    http_response_code(404);
                    echo json_encode(['success' => false, 'message' => 'Announcement not found.']);
                    exit;
                }
                $next = ((string)($row['status'] ?? 'active') === 'active') ? 'inactive' : 'active';
                $pdo->prepare("UPDATE announcements SET status = ? WHERE id = ?")->execute([$next, $aid]);
                echo json_encode(['success' => true, 'id' => $aid, 'status' => $next, 'message' => 'Announcement marked ' . $next . '.']);
                exit;

            case 'delete_announcement':
                $aid = (int)($postData['id'] ?? 0);
                if ($aid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid announcement ID required.']);
                    exit;
                }
                $pdo->prepare("DELETE FROM announcements WHERE id = ?")->execute([$aid]);
                echo json_encode(['success' => true, 'id' => $aid, 'message' => 'Announcement deleted.']);
                exit;

            case 'create_collection':
                $cTitle = trim((string)($postData['title'] ?? ''));
                if ($cTitle === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Collection title is required.']);
                    exit;
                }
                $cSlug = strtolower(trim((string)preg_replace('/[^a-z0-9]+/i', '-', (string)($postData['slug'] ?? $cTitle)), '-')) ?: ('col-' . time());
                $cIds = $postData['product_ids_json'] ?? json_encode($postData['product_ids'] ?? []);
                $pdo->prepare("INSERT INTO curated_collections (title, slug, description, image_url, product_ids_json, status, display_order) VALUES (?, ?, ?, ?, ?, ?, ?)")
                    ->execute([
                        $cTitle,
                        $cSlug,
                        trim((string)($postData['description'] ?? '')),
                        trim((string)($postData['image_url'] ?? '/assets/images/product1.png')),
                        is_string($cIds) ? $cIds : '[]',
                        trim((string)($postData['status'] ?? 'active')),
                        (int)($postData['display_order'] ?? 1),
                    ]);
                echo json_encode(['success' => true, 'id' => (int)$pdo->lastInsertId(), 'slug' => $cSlug, 'message' => 'Collection created.']);
                exit;

            case 'create_section':
                $sTitle = trim((string)($postData['title'] ?? ''));
                $sKey = strtolower(trim((string)preg_replace('/[^a-z0-9_]+/i', '_', (string)($postData['section_key'] ?? $sTitle)), '_')) ?: ('sec_' . time());
                $pdo->prepare("INSERT INTO homepage_sections (section_key, title, subtitle, display_order, is_active) VALUES (?, ?, ?, ?, 1)")
                    ->execute([$sKey, $sTitle !== '' ? $sTitle : $sKey, trim((string)($postData['subtitle'] ?? '')), (int)($postData['display_order'] ?? 1)]);
                echo json_encode(['success' => true, 'id' => (int)$pdo->lastInsertId(), 'message' => 'Homepage section created.']);
                exit;

            case 'toggle_active':
                $sid = (int)($postData['id'] ?? 0);
                if ($sid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid section ID required.']);
                    exit;
                }
                $nextActive = ((string)($postData['current_active'] ?? '1') === '1') ? 0 : 1;
                $pdo->prepare("UPDATE homepage_sections SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")->execute([$nextActive, $sid]);
                echo json_encode(['success' => true, 'id' => $sid, 'is_active' => $nextActive, 'message' => 'Section visibility updated.']);
                exit;

            case 'save_orders':
                $orders = $postData['order'] ?? [];
                if (is_array($orders)) {
                    foreach ($orders as $secId => $ordVal) {
                        $sid = (int)$secId;
                        if ($sid > 0) {
                            $pdo->prepare("UPDATE homepage_sections SET display_order = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")->execute([max(0, (int)$ordVal), $sid]);
                        }
                    }
                }
                echo json_encode(['success' => true, 'message' => 'Homepage section order saved.']);
                exit;

            case 'create_template':
                $tTitle = trim((string)($postData['title'] ?? 'Template'));
                $tKey = strtolower(trim((string)preg_replace('/[^a-z0-9_-]+/i', '-', (string)($postData['template_key'] ?? $tTitle)), '-')) ?: ('tpl-' . time());
                $pdo->prepare("INSERT INTO share_templates (template_key, channel, title, content_body, status) VALUES (?, ?, ?, ?, ?)")
                    ->execute([$tKey, trim((string)($postData['channel'] ?? 'whatsapp')), $tTitle, (string)($postData['content_body'] ?? ($postData['content'] ?? '')), trim((string)($postData['status'] ?? 'active'))]);
                echo json_encode(['success' => true, 'id' => (int)$pdo->lastInsertId(), 'template_key' => $tKey, 'message' => 'Share template created.']);
                exit;

            case 'delete_template':
                $tid = (int)($postData['id'] ?? 0);
                if ($tid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid template ID required.']);
                    exit;
                }
                $pdo->prepare("DELETE FROM share_templates WHERE id = ?")->execute([$tid]);
                echo json_encode(['success' => true, 'id' => $tid, 'message' => 'Share template deleted.']);
                exit;

            case 'create_channel':
                $pdo->prepare("INSERT INTO social_channels (platform, title, handle, url, display_order, status) VALUES (?, ?, ?, ?, ?, 'active')")
                    ->execute([
                        trim((string)($postData['platform'] ?? 'whatsapp')),
                        trim((string)($postData['title'] ?? 'Channel')),
                        trim((string)($postData['handle'] ?? '')),
                        trim((string)($postData['url'] ?? '')),
                        (int)($postData['display_order'] ?? 1),
                    ]);
                echo json_encode(['success' => true, 'id' => (int)$pdo->lastInsertId(), 'message' => 'Social channel added.']);
                exit;

            case 'delete_channel':
                $cid = (int)($postData['id'] ?? 0);
                if ($cid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid channel ID required.']);
                    exit;
                }
                $pdo->prepare("DELETE FROM social_channels WHERE id = ?")->execute([$cid]);
                echo json_encode(['success' => true, 'id' => $cid, 'message' => 'Social channel deleted.']);
                exit;

            case 'add_product':
            case 'remove_product':
                $pid = (int)($postData['product_id'] ?? ($postData['id'] ?? 0));
                $cType = strtolower(trim((string)($postData['type'] ?? 'featured')));
                $colMap = ['featured' => 'is_featured', 'bestseller' => 'is_bestseller', 'new_arrival' => 'is_new_arrival', 'trending' => 'is_featured'];
                $col = $colMap[$cType] ?? 'is_featured';
                if ($pid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid product_id required.']);
                    exit;
                }
                $val = $action === 'add_product' ? 1 : 0;
                $pdo->prepare("UPDATE products SET `{$col}` = ? WHERE id = ?")->execute([$val, $pid]);
                echo json_encode(['success' => true, 'product_id' => $pid, 'type' => $cType, 'pinned' => $val, 'message' => $val === 1 ? "Product #{$pid} pinned to {$cType} reel." : "Product #{$pid} removed from {$cType} reel."]);
                exit;

            case 'delete_banner':
            case 'delete_slide':
                $bid = (int)($postData['id'] ?? 0);
                if ($bid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid banner ID required.']);
                    exit;
                }
                $pdo->prepare("DELETE FROM banners WHERE id = ?")->execute([$bid]);
                echo json_encode(['success' => true, 'id' => $bid, 'message' => 'Banner deleted from database.']);
                exit;

            case 'reorder_slide':
                $bid = (int)($postData['id'] ?? 0);
                $ord = max(0, (int)($postData['display_order'] ?? 0));
                if ($bid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid slide ID required.']);
                    exit;
                }
                $pdo->prepare("UPDATE banners SET display_order = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")->execute([$ord, $bid]);
                echo json_encode(['success' => true, 'id' => $bid, 'display_order' => $ord, 'message' => 'Slide order updated in database.']);
                exit;

            case 'reorder_banners':
                $orderIds = $postData['order'] ?? [];
                if (is_string($orderIds)) { $orderIds = json_decode($orderIds, true) ?: []; }
                foreach (array_values((array)$orderIds) as $idx => $idVal) {
                    $pdo->prepare("UPDATE banners SET display_order = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")->execute([$idx + 1, (int)$idVal]);
                }
                echo json_encode(['success' => true, 'message' => 'Banner sequence updated in database.']);
                exit;

            case 'toggle_section':
                $sid = (int)($postData['id'] ?? 0);
                if ($sid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid section ID required.']);
                    exit;
                }
                $isActive = !empty($postData['is_active']) ? 1 : 0;
                $pdo->prepare("UPDATE homepage_sections SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")->execute([$isActive, $sid]);
                echo json_encode(['success' => true, 'id' => $sid, 'is_active' => $isActive, 'message' => 'Homepage section updated live.']);
                exit;

            case 'reorder_sections':
                $sections = $postData['sections'] ?? [];
                if (is_string($sections)) { $sections = json_decode($sections, true) ?: []; }
                $pdo->beginTransaction();
                foreach ((array)$sections as $idx => $sec) {
                    $sid = (int)($sec['id'] ?? 0);
                    if ($sid <= 0) continue;
                    $active = !empty($sec['is_active']) ? 1 : 0;
                    $ord = (int)($sec['display_order'] ?? ($idx + 1));
                    $pdo->prepare("UPDATE homepage_sections SET display_order = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")->execute([$ord, $active, $sid]);
                }
                $pdo->commit();
                echo json_encode(['success' => true, 'message' => 'Homepage layout sequence saved to MariaDB.']);
                exit;

            case 'save_seo':
                $route = trim((string)($postData['page_route'] ?? ($postData['slug'] ?? '/')));
                $title = trim((string)($postData['meta_title'] ?? ''));
                $desc = trim((string)($postData['meta_description'] ?? ''));
                $kw = trim((string)($postData['meta_keywords'] ?? ''));
                if ($route === '') { $route = '/'; }
                $ex = $pdo->prepare("SELECT id FROM seo_metadata WHERE page_route = ? LIMIT 1");
                $ex->execute([$route]);
                $rowId = $ex->fetchColumn();
                if ($rowId) {
                    $pdo->prepare("UPDATE seo_metadata SET meta_title=?, meta_description=?, meta_keywords=?, og_title=?, og_description=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
                        ->execute([$title, $desc, $kw, $title, $desc, (int)$rowId]);
                } else {
                    $pdo->prepare("INSERT INTO seo_metadata (page_route, meta_title, meta_description, meta_keywords, og_title, og_description, updated_at) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)")
                        ->execute([$route, $title, $desc, $kw, $title, $desc]);
                }
                echo json_encode(['success' => true, 'page_route' => $route, 'message' => 'SEO metadata saved to database.']);
                exit;

            case 'save_menu':
                $items = $postData['items'] ?? [];
                if (is_string($items)) { $items = json_decode($items, true) ?: []; }
                $jsonVal = json_encode(array_values((array)$items), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
                if ($driver === 'sqlite') {
                    $pdo->prepare("INSERT INTO settings (`key_name`, `value`) VALUES ('store_navigation_menu', ?) ON CONFLICT(`key_name`) DO UPDATE SET `value` = excluded.`value`")->execute([$jsonVal]);
                } else {
                    $pdo->prepare("INSERT INTO settings (`key_name`, `value`) VALUES ('store_navigation_menu', ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)")->execute([$jsonVal]);
                }
                echo json_encode(['success' => true, 'count' => count((array)$items), 'message' => 'Navigation menu saved live to database.']);
                exit;

            case 'save_merchandising':
                $catKey = preg_replace('/[^a-z0-9_-]/i', '_', (string)($postData['category'] ?? 'default'));
                $items = $postData['items'] ?? [];
                $jsonVal = json_encode($items, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                $settingKey = 'merchandising_order_' . strtolower($catKey);
                $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
                if ($driver === 'sqlite') {
                    $pdo->prepare("INSERT INTO settings (`key_name`, `value`) VALUES (?, ?) ON CONFLICT(`key_name`) DO UPDATE SET `value` = excluded.`value`")->execute([$settingKey, $jsonVal]);
                } else {
                    $pdo->prepare("INSERT INTO settings (`key_name`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)")->execute([$settingKey, $jsonVal]);
                }
                echo json_encode(['success' => true, 'message' => 'Merchandising positions & pins saved to database.']);
                exit;

            case 'save_cms_page':
                $slug = trim((string)($postData['slug'] ?? ''));
                $title = trim((string)($postData['title'] ?? ''));
                $content = (string)($postData['content'] ?? '');
                $status = in_array(strtolower((string)($postData['status'] ?? 'published')), ['draft', 'published', 'archived'], true)
                    ? strtolower((string)$postData['status']) : 'published';
                if ($slug === '' || $title === '') {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'CMS slug and title are required.']);
                    exit;
                }
                $ex = $pdo->prepare("SELECT id FROM cms_pages WHERE slug = ? LIMIT 1");
                $ex->execute([$slug]);
                $cid = $ex->fetchColumn();
                if ($cid) {
                    $pdo->prepare("UPDATE cms_pages SET title=?, content=?, status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")->execute([$title, $content, $status, (int)$cid]);
                } else {
                    $pdo->prepare("INSERT INTO cms_pages (slug, title, content, status, created_at, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)")->execute([$slug, $title, $content, $status]);
                }
                echo json_encode(['success' => true, 'slug' => $slug, 'message' => 'CMS page "' . $title . '" saved live.']);
                exit;

            case 'toggle_collection':
                $cid = (int)($postData['id'] ?? 0);
                if ($cid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid collection ID required.']);
                    exit;
                }
                $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
                $cols = [];
                $colRows = $driver === 'sqlite'
                    ? $pdo->query("PRAGMA table_info('curated_collections')")->fetchAll(\PDO::FETCH_ASSOC)
                    : $pdo->query("SHOW COLUMNS FROM `curated_collections`")->fetchAll(\PDO::FETCH_ASSOC);
                foreach ($colRows ?: [] as $cr) {
                    $cols[] = strtolower((string)($cr['name'] ?? ($cr['Field'] ?? '')));
                }
                $hasIsActive = in_array('is_active', $cols, true);
                $hasStatus = in_array('status', $cols, true);
                if (!$hasIsActive && !$hasStatus) {
                    http_response_code(503);
                    echo json_encode(['success' => false, 'message' => 'curated_collections table unavailable.']);
                    exit;
                }
                $cur = $pdo->prepare('SELECT * FROM curated_collections WHERE id = ? LIMIT 1');
                $cur->execute([$cid]);
                $row = $cur->fetch(\PDO::FETCH_ASSOC);
                if (!$row) {
                    http_response_code(404);
                    echo json_encode(['success' => false, 'message' => 'Collection not found.']);
                    exit;
                }
                $hasUpdatedAt = in_array('updated_at', $cols, true);
                $updAtSql = $hasUpdatedAt ? ', updated_at = CURRENT_TIMESTAMP' : '';
                if ($hasIsActive) {
                    $nextInt = !empty($row['is_active']) ? 0 : 1;
                    $nextStatus = $nextInt === 1 ? 'active' : 'inactive';
                    if ($hasStatus) {
                        $pdo->prepare("UPDATE curated_collections SET is_active = ?, status = ?{$updAtSql} WHERE id = ?")->execute([$nextInt, $nextStatus, $cid]);
                    } else {
                        $pdo->prepare("UPDATE curated_collections SET is_active = ?{$updAtSql} WHERE id = ?")->execute([$nextInt, $cid]);
                    }
                } else {
                    $nextStatus = strtolower((string)($row['status'] ?? 'active')) === 'active' ? 'inactive' : 'active';
                    $nextInt = $nextStatus === 'active' ? 1 : 0;
                    $pdo->prepare("UPDATE curated_collections SET status = ?{$updAtSql} WHERE id = ?")->execute([$nextStatus, $cid]);
                }
                echo json_encode([
                    'success' => true,
                    'id' => $cid,
                    'is_active' => $nextInt,
                    'status' => $nextStatus,
                    'message' => 'Collection status set to ' . $nextStatus . '.',
                ]);
                exit;

            case 'delete_collection':
                $cid = (int)($postData['id'] ?? 0);
                if ($cid <= 0) {
                    http_response_code(400);
                    echo json_encode(['success' => false, 'message' => 'Valid collection ID required.']);
                    exit;
                }
                $chk = $pdo->prepare('SELECT id FROM curated_collections WHERE id = ? LIMIT 1');
                $chk->execute([$cid]);
                if (!$chk->fetchColumn()) {
                    http_response_code(404);
                    echo json_encode(['success' => false, 'message' => 'Collection not found.']);
                    exit;
                }
                $pdo->prepare('DELETE FROM curated_collections WHERE id = ?')->execute([$cid]);
                echo json_encode([
                    'success' => true,
                    'id' => $cid,
                    'message' => 'Collection deleted.',
                ]);
                exit;

            case 'publish_all_cms':
                $pdo->exec("UPDATE cms_pages SET status = 'published', updated_at = CURRENT_TIMESTAMP");
                echo json_encode(['success' => true, 'message' => 'All CMS pages synchronized and published live.']);
                exit;

            default:
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Unsupported content write action: ' . $action]);
                exit;
        }
    } catch (\Throwable $e) {
        if ($pdo->inTransaction()) { $pdo->rollBack(); }
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => $e->getMessage()]);
        exit;
    }
}

try {
    switch ($action) {
        case 'homepage':
            $sections = ContentManager::getHomepageSections(true);
            $banners = ContentManager::getBanners(true, 'hero');
            $promoBanners = ContentManager::getBanners(true, 'promo_strip');
            $announcements = ContentManager::getAnnouncements(true, 'topbar');
            $collections = ContentManager::getCuratedCollections(true);
            $featuredProducts = ContentManager::getCuratedProducts('featured', true);
            $bestSellers = ContentManager::getCuratedProducts('bestseller', true);
            $newArrivals = ContentManager::getCuratedProducts('new_arrival', true);
            $seo = ContentManager::getSeoMetadata('/');
            $socials = ContentManager::getSocialChannels(true);

            echo json_encode([
                'success' => true,
                'data' => [
                    'sections' => $sections,
                    'hero_banners' => $banners,
                    'promo_banners' => $promoBanners,
                    'announcements' => $announcements,
                    'collections' => $collections,
                    'curated_products' => [
                        'featured' => $featuredProducts,
                        'bestseller' => $bestSellers,
                        'new_arrival' => $newArrivals,
                    ],
                    'seo' => $seo,
                    'social_channels' => $socials,
                ],
                'timestamp' => time()
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'banners':
            $placement = isset($_GET['placement']) && $_GET['placement'] !== '' ? (string)$_GET['placement'] : null;
            $includeAll = !empty($_GET['all']) || !empty($_GET['include_inactive']);
            $activeOnly = ($includeAll && dt_api_is_admin()) ? false : true;
            $banners = ContentManager::getBanners($activeOnly, $placement);
            echo json_encode([
                'success' => true,
                'placement' => $placement ?? 'all',
                'count' => count($banners),
                'banners' => $banners
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'sliders':
            $includeAll = !empty($_GET['all']) || !empty($_GET['include_inactive']);
            $activeOnly = ($includeAll && dt_api_is_admin()) ? false : true;
            $sliders = ContentManager::getHeroSliders($activeOnly);
            echo json_encode([
                'success' => true,
                'count' => count($sliders),
                'sliders' => $sliders
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'sections':
            $sections = ContentManager::getHomepageSections(true);
            echo json_encode([
                'success' => true,
                'count' => count($sections),
                'sections' => $sections
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'collections':
            $slug = trim((string)($_GET['slug'] ?? ''));
            if ($slug !== '') {
                $collection = ContentManager::getCuratedCollectionBySlug($slug);
                if (!$collection) {
                    http_response_code(404);
                    echo json_encode(['success' => false, 'error' => 'Collection not found'], JSON_UNESCAPED_SLASHES);
                    exit;
                }
                echo json_encode(['success' => true, 'collection' => $collection], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            } else {
                $collections = ContentManager::getCuratedCollections(true);
                echo json_encode([
                    'success' => true,
                    'count' => count($collections),
                    'collections' => $collections
                ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            }
            break;

        case 'curated_products':
            $listType = trim((string)($_GET['type'] ?? 'featured'));
            $products = ContentManager::getCuratedProducts($listType, true);
            echo json_encode([
                'success' => true,
                'type' => $listType,
                'count' => count($products),
                'products' => $products
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'announcements':
            $placement = trim((string)($_GET['placement'] ?? 'topbar'));
            $announcements = ContentManager::getAnnouncements(true, $placement);
            echo json_encode([
                'success' => true,
                'placement' => $placement,
                'count' => count($announcements),
                'announcements' => $announcements
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'seo':
            $pageRoute = trim((string)($_GET['route'] ?? '/'));
            $seo = ContentManager::getSeoMetadata($pageRoute);
            echo json_encode([
                'success' => true,
                'route' => $pageRoute,
                'seo' => $seo
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'share_template':
            $templateKey = trim((string)($_GET['key'] ?? 'reseller_product_card'));
            $template = ContentManager::getShareTemplateByKey($templateKey);
            if (!$template) {
                http_response_code(404);
                echo json_encode(['success' => false, 'error' => 'Share template not found'], JSON_UNESCAPED_SLASHES);
                exit;
            }

            // Optional placeholder replacements
            $__cntBase = rtrim((string)(getenv('APP_URL') ?: ''), '/');
            if ($__cntBase === '' && !empty($_SERVER['HTTP_HOST'])) {
                $__cntProto = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https://' : 'http://';
                $__cntBase = $__cntProto . $_SERVER['HTTP_HOST'];
            }
            $vars = [
                'product_title' => (string)($_GET['product_title'] ?? 'Banarasi Silk Saree'),
                'mrp' => (string)($_GET['mrp'] ?? '3499'),
                'reseller_price' => (string)($_GET['reseller_price'] ?? '1899'),
                'reseller_margin' => (string)($_GET['reseller_margin'] ?? '1600'),
                'shop_url' => (string)($_GET['shop_url'] ?? (($__cntBase !== '' ? $__cntBase : '') . '/shop')),
                'order_link' => (string)($_GET['order_link'] ?? (($__cntBase !== '' ? $__cntBase : '') . '/shop?ref=reseller')),
                'phone' => (string)($_GET['phone'] ?? '+91 70463 63528'),
            ];

            $rendered = ContentManager::renderShareTemplate($template['content_body'] ?? '', $vars);

            echo json_encode([
                'success' => true,
                'template' => $template,
                'rendered' => $rendered,
                'whatsapp_url' => 'https://api.whatsapp.com/send?text=' . rawurlencode($rendered)
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        case 'social_links':
            $socials = ContentManager::getSocialChannels(true);
            echo json_encode([
                'success' => true,
                'count' => count($socials),
                'channels' => $socials
            ], JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
            break;

        default:
            http_response_code(400);
            echo json_encode([
                'success' => false,
                'error' => 'Invalid action parameter',
                'supported_actions' => [
                    'homepage', 'banners', 'sliders', 'sections',
                    'collections', 'curated_products', 'announcements',
                    'seo', 'share_template', 'social_links'
                ]
            ], JSON_UNESCAPED_SLASHES);
            break;
    }
} catch (\Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Server error: ' . $e->getMessage()
    ], JSON_UNESCAPED_SLASHES);
}

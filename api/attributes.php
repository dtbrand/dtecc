<?php
/**
 * api/attributes.php — Product Attributes & Taxonomies REST API Engine
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/cors.php';
cors_json();

require_once __DIR__ . '/../src/Database.php';
use DTBrand\Database;

$rawInput = file_get_contents('php://input');
$jsonBody = json_decode($rawInput, true);
$data = is_array($jsonBody) ? array_merge($_POST, $jsonBody) : $_POST;

$action = $data['action'] ?? ($_POST['action'] ?? ($_GET['action'] ?? 'list'));

// Creating, renaming or deleting an attribute mutates the shared product
// taxonomy, so it is admin-only. Reading the list stays public so storefront
// filters keep working. Before this guard existed, any visitor could POST to
// this endpoint and rewrite or wipe the taxonomy.
require_once __DIR__ . '/_guard.php';
if ($_SERVER['REQUEST_METHOD'] !== 'GET' || in_array($action, ['create', 'update', 'delete', 'bulk_delete', 'add_term', 'remove_term'], true)) {
    dt_api_require_admin('change product attributes');
}

// Handle CREATE Attribute
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'create') {
    $name = trim($data['name'] ?? '');
    if (empty($name)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Attribute name is required']);
        exit;
    }

    $slug = trim($data['slug'] ?? '') ?: strtolower(preg_replace('/[^a-zA-Z0-9]+/', '-', $name));
    $type = trim($data['type'] ?? 'Text Badge / Pill');
    $values = trim($data['values'] ?? '[]');

    $db = Database::getConnection();
    if ($db !== null && !Database::isMockMode()) {
        try {
            $driver = strtolower((string)$db->getAttribute(\PDO::ATTR_DRIVER_NAME));
            if ($driver === 'sqlite') {
                $db->exec("CREATE TABLE IF NOT EXISTS product_attributes (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    slug TEXT NOT NULL UNIQUE,
                    type TEXT DEFAULT 'Text Badge / Pill',
                    values_json TEXT NULL,
                    status TEXT DEFAULT 'active',
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
                )");
                $stmt = $db->prepare("INSERT INTO product_attributes (name, slug, type, values_json) VALUES (?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET name = excluded.name, type = excluded.type, values_json = excluded.values_json");
            } else {
                $db->exec("CREATE TABLE IF NOT EXISTS product_attributes (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    name VARCHAR(150) NOT NULL,
                    slug VARCHAR(150) NOT NULL UNIQUE,
                    type VARCHAR(100) DEFAULT 'Text Badge / Pill',
                    values_json TEXT NULL,
                    status ENUM('active','inactive') NOT NULL DEFAULT 'active',
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;");
                try {
                    $colChk = $db->query("SHOW COLUMNS FROM `product_attributes` LIKE 'values_json'")->fetch();
                    if (!$colChk) {
                        $db->exec("ALTER TABLE `product_attributes` ADD COLUMN `values_json` TEXT NULL AFTER `type`");
                    }
                    $db->exec("ALTER TABLE `product_attributes` MODIFY COLUMN `type` VARCHAR(100) NOT NULL DEFAULT 'Text Badge / Pill'");
                } catch (\Throwable $ignoreAlt) {
                }
                $stmt = $db->prepare("INSERT INTO product_attributes (name, slug, type, values_json) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name), type = VALUES(type), values_json = VALUES(values_json)");
            }
            $stmt->execute([$name, $slug, $type, $values]);
            $newId = (int)$db->lastInsertId();

            echo json_encode(['success' => true, 'message' => "Attribute '{$name}' saved successfully in database", 'id' => $newId]);
            exit;
        } catch (\Exception $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Database error: ' . $e->getMessage()]);
            exit;
        }
    }

    http_response_code(503);
    echo json_encode(['success' => false, 'error' => 'database_unavailable', 'message' => 'The database is unreachable, so the attribute was not saved.']);
    exit;
}

// Handle UPDATE Attribute
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'update') {
    $id = (int)($data['id'] ?? 0);
    $name = trim($data['name'] ?? '');
    $slug = trim($data['slug'] ?? '');
    $type = trim($data['type'] ?? '');

    $db = Database::getConnection();
    if ($db !== null && !Database::isMockMode()) {
        try {
            $attrFields = [];
            $attrParams = [];
            if ($name !== '') { $attrFields[] = "`name` = ?"; $attrParams[] = $name; }
            if ($slug !== '') { $attrFields[] = "`slug` = ?"; $attrParams[] = $slug; }
            if ($type !== '') { $attrFields[] = "`type` = ?"; $attrParams[] = $type; }
            if (!empty($attrFields)) {
                $attrParams[] = $id;
                $stmt = $db->prepare("UPDATE product_attributes SET " . implode(', ', $attrFields) . " WHERE id = ?");
                $stmt->execute($attrParams);
            }
            echo json_encode(['success' => true, 'message' => 'Attribute updated successfully', 'id' => $id]);
            exit;
        } catch (\Exception $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Database error: ' . $e->getMessage()]);
            exit;
        }
    }
    echo json_encode(['success' => false, 'error' => 'database_unavailable', 'message' => 'The database is unreachable, so the attribute was not updated.']);
    exit;
}

// Handle BULK DELETE Attributes
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'bulk_delete') {
    $rawIds = $data['ids'] ?? [];
    if (is_string($rawIds)) {
        $rawIds = explode(',', $rawIds);
    }
    $ids = array_values(array_unique(array_filter(array_map('intval', is_array($rawIds) ? $rawIds : []), static fn(int $v): bool => $v > 0)));
    if (empty($ids)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Select at least one valid attribute ID.']);
        exit;
    }
    $db = Database::getConnection();
    if ($db === null || Database::isMockMode()) {
        http_response_code(503);
        echo json_encode(['success' => false, 'error' => 'database_unavailable', 'message' => 'The database is unreachable, so attributes were not deleted.']);
        exit;
    }
    try {
        $ph = implode(',', array_fill(0, count($ids), '?'));
        $stmt = $db->prepare("DELETE FROM product_attributes WHERE id IN ({$ph})");
        $stmt->execute($ids);
        $affected = $stmt->rowCount();
        echo json_encode([
            'success' => $affected > 0,
            'affected_count' => $affected,
            'message' => $affected > 0 ? "Deleted {$affected} attribute(s)." : 'No matching attributes found to delete.',
        ]);
        exit;
    } catch (\Throwable $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Database error: ' . $e->getMessage()]);
        exit;
    }
}

// Handle DELETE Attribute
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'delete') {
    $id = (int)($data['id'] ?? 0);
    $db = Database::getConnection();
    if ($db !== null && !Database::isMockMode()) {
        try {
            $stmt = $db->prepare("DELETE FROM product_attributes WHERE id = ?");
            $stmt->execute([$id]);
            echo json_encode(['success' => true, 'message' => 'Attribute deleted successfully', 'id' => $id]);
            exit;
        } catch (\Exception $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Database error: ' . $e->getMessage()]);
            exit;
        }
    }
    echo json_encode(['success' => false, 'error' => 'database_unavailable', 'message' => 'The database is unreachable, so the attribute was not deleted.']);
    exit;
}

// Terms live inside the attribute's values_json column as
// [{"name":"Crimson Red","hex":"#991b1b"}, …]. Add/remove rewrite that JSON.
$db = Database::getConnection();
if ($_SERVER['REQUEST_METHOD'] === 'POST' && ($action === 'add_term' || $action === 'remove_term')) {
    $id = (int)($data['id'] ?? 0);
    if ($id <= 0) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Attribute id is required']);
        exit;
    }
    if ($db === null || Database::isMockMode()) {
        http_response_code(503);
        echo json_encode(['success' => false, 'error' => 'database_unavailable', 'message' => 'The database is unreachable, so the term was not changed.']);
        exit;
    }

    try {
        $row = Database::fetchOne('SELECT values_json FROM product_attributes WHERE id = ? LIMIT 1', [$id]);
        if (!$row) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'No attribute found with id ' . $id . '.']);
            exit;
        }
        $terms = json_decode((string)($row['values_json'] ?? '[]'), true);
        if (!is_array($terms)) {
            $terms = [];
        }

        if ($action === 'add_term') {
            $termName = trim((string)($data['term_name'] ?? ''));
            if ($termName === '') {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Term name is required.']);
                exit;
            }
            $hex = trim((string)($data['hex'] ?? ''));
            // A term may be a swatch (hex) or a plain value — both are valid.
            $terms[] = ['name' => $termName, 'hex' => $hex !== '' ? $hex : null];
            $msg = 'Term "' . $termName . '" added.';
        } else {
            $termName = trim((string)($data['term_name'] ?? ''));
            $hex = trim((string)($data['hex'] ?? ''));
            $before = count($terms);
            $terms = array_values(array_filter($terms, static function (array $t) use ($termName, $hex): bool {
                $sameName = strcasecmp((string)($t['name'] ?? ''), $termName) === 0;
                $sameHex = $hex === '' || strcasecmp((string)($t['hex'] ?? ''), $hex) === 0;
                return !($sameName && $sameHex);
            }));
            if (count($terms) === $before) {
                http_response_code(404);
                echo json_encode(['success' => false, 'message' => 'No matching term found to remove.']);
                exit;
            }
            $msg = 'Term removed.';
        }

        $stmt = $db->prepare('UPDATE product_attributes SET values_json = ? WHERE id = ?');
        $stmt->execute([json_encode($terms, JSON_UNESCAPED_UNICODE), $id]);
        echo json_encode(['success' => true, 'id' => $id, 'terms' => $terms, 'message' => $msg]);
    } catch (\Throwable $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Database error: ' . $e->getMessage()]);
    }
    exit;
}

// Handle LIST
$db = Database::getConnection();
$list = [];
if ($db !== null && !Database::isMockMode()) {
    try {
        $rows = Database::query("SELECT * FROM product_attributes ORDER BY id ASC");
        if (!empty($rows)) {
            $list = $rows;
        }
    } catch (\Exception $e) {}
}

echo json_encode(['success' => true, 'count' => count($list), 'data' => $list]);

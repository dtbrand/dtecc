<?php
/**
 * api/variants.php — High-Performance Product Variants REST API & Real Database CRUD Engine
 * DT Brand's & Jai Hanuman Tex
 */

require_once __DIR__ . '/cors.php';
cors_json();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/_guard.php';

function dt_variants_columns(\PDO $pdo): array
{
    static $cache = [];
    $key = spl_object_id($pdo);
    if (isset($cache[$key])) {
        return $cache[$key];
    }
    $cols = [];
    try {
        if ($pdo->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite') {
            $rows = $pdo->query("PRAGMA table_info('product_variants')")->fetchAll(\PDO::FETCH_ASSOC);
            foreach ($rows as $r) {
                if (!empty($r['name'])) {
                    $cols[] = strtolower((string)$r['name']);
                }
            }
        } else {
            $rows = $pdo->query("SHOW COLUMNS FROM `product_variants`")->fetchAll(\PDO::FETCH_ASSOC);
            foreach ($rows as $r) {
                if (!empty($r['Field'])) {
                    $cols[] = strtolower((string)$r['Field']);
                }
            }
        }
    } catch (\Throwable $e) {}
    return $cache[$key] = $cols;
}

use DTBrand\Database;

try {
    // ── 1. WRITE ACTIONS (POST / PUT / DELETE) ──
    if ($method === 'POST' || $method === 'PUT' || $method === 'DELETE') {
        dt_api_require_admin('manage product variants');

        $rawInput = file_get_contents('php://input');
        $jsonData = json_decode($rawInput, true) ?: [];
        $data = !empty($jsonData) ? $jsonData : $_POST;

        $action = $data['action'] ?? ($_GET['action'] ?? 'save');
        $pdo = Database::getConnection();

        if ($pdo === null && !Database::isMockMode()) {
            http_response_code(500);
            echo json_encode([
                'success' => false,
                'error' => 'Database connection unavailable'
            ]);
            exit;
        }

        // ── ACTION: GENERATE MATRIX (Colors x Sizes) ──
        if ($action === 'generate_matrix') {
            $productId = (int)($data['product_id'] ?? 0);
            $colorIds = is_array($data['color_ids'] ?? null) ? $data['color_ids'] : [];
            $sizeIds = is_array($data['size_ids'] ?? null) ? $data['size_ids'] : [];
            $basePrice = (float)($data['base_price'] ?? 0);
            $baseMrp = (float)($data['base_mrp'] ?? ($basePrice * 1.5));
            $baseStock = (int)($data['base_stock'] ?? 10);
            $baseWholesale = (float)($data['base_wholesale_price'] ?? ($basePrice * 0.85));
            $baseReseller = (float)($data['base_reseller_price'] ?? ($basePrice * 0.90));

            if ($productId <= 0) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Invalid product_id']);
                exit;
            }

            if (empty($colorIds)) $colorIds = [null];
            if (empty($sizeIds)) $sizeIds = [null];

            $createdCount = 0;
            $colorsLookup = [];
            $sizesLookup = [];

            if ($pdo !== null) {
                $cRows = $pdo->query("SELECT id, name FROM product_colors")->fetchAll();
                foreach ($cRows as $r) $colorsLookup[$r['id']] = $r['name'];

                $sRows = $pdo->query("SELECT id, name FROM product_sizes")->fetchAll();
                foreach ($sRows as $r) $sizesLookup[$r['id']] = $r['name'];

                $pRow = $pdo->query("SELECT sku FROM products WHERE id = " . (int)$productId)->fetch();
                $baseSku = $pRow['sku'] ?? 'PROD' . $productId;

                $pvCols = dt_variants_columns($pdo);
                $isSqlite = $pdo->getAttribute(\PDO::ATTR_DRIVER_NAME) === 'sqlite';
                $mcqRatio = max(1, (int)($data['mcq_ratio'] ?? 1));
                $hasMcqCol = in_array('mcq_ratio', $pvCols, true);
                $hasMrpCol = in_array('mrp', $pvCols, true);

                $baseColDefs = [
                    'product_id', 'color_id', 'color_name', 'size_id', 'size_name',
                    'sku', 'stock_qty', 'mrp', 'price', 'wholesale_price', 'reseller_price', 'status'
                ];
                $insCols = array_values(array_filter($baseColDefs, static fn(string $c): bool => empty($pvCols) || in_array($c, $pvCols, true)));
                if ($hasMcqCol && !in_array('mcq_ratio', $insCols, true)) {
                    $insCols[] = 'mcq_ratio';
                }
                $phList = implode(', ', array_fill(0, count($insCols), '?'));
                $colList = implode(', ', $insCols);
                $dupSet = $isSqlite
                    ? ['stock_qty = excluded.stock_qty', 'price = excluded.price']
                    : ['stock_qty = VALUES(stock_qty)', 'price = VALUES(price)'];
                if ($hasMrpCol) {
                    $dupSet[] = $isSqlite ? 'mrp = excluded.mrp' : 'mrp = VALUES(mrp)';
                }
                if ($hasMcqCol) {
                    $dupSet[] = $isSqlite ? 'mcq_ratio = excluded.mcq_ratio' : 'mcq_ratio = VALUES(mcq_ratio)';
                }
                $upsertSql = $isSqlite
                    ? "INSERT INTO product_variants ({$colList}) VALUES ({$phList}) ON CONFLICT(sku) DO UPDATE SET " . implode(', ', $dupSet)
                    : "INSERT INTO product_variants ({$colList}) VALUES ({$phList}) ON DUPLICATE KEY UPDATE " . implode(', ', $dupSet);
                $stmt = $pdo->prepare($upsertSql);

                foreach ($colorIds as $cId) {
                    foreach ($sizeIds as $sId) {
                        $cName = $cId ? ($colorsLookup[$cId] ?? null) : null;
                        $sName = $sId ? ($sizesLookup[$sId] ?? null) : null;
                        $vSku = $baseSku . ($cId ? '-' . ($cName ? strtoupper(substr($cName, 0, 3)) : $cId) : '') . ($sId ? '-' . ($sName ? strtoupper(substr($sName, 0, 2)) : $sId) : '-' . uniqid());
                        $rowMap = [
                            'product_id' => $productId,
                            'color_id' => $cId ?: null,
                            'color_name' => $cName,
                            'size_id' => $sId ?: null,
                            'size_name' => $sName,
                            'sku' => $vSku,
                            'stock_qty' => $baseStock,
                            'mrp' => $baseMrp,
                            'price' => $basePrice,
                            'wholesale_price' => $baseWholesale,
                            'reseller_price' => $baseReseller,
                            'status' => 'active',
                            'mcq_ratio' => $mcqRatio,
                        ];
                        $params = array_map(static fn(string $c) => $rowMap[$c], $insCols);
                        $stmt->execute($params);
                        $createdCount++;
                    }
                }
            }

            echo json_encode([
                'success' => true,
                'message' => "Generated {$createdCount} variants in matrix",
                'count' => $createdCount
            ]);
            exit;
        }

        // ── ACTION: SAVE / CREATE SINGLE VARIANT ──
        if ($action === 'create' || $action === 'save') {
            $id = (int)($data['id'] ?? 0);
            $productId = (int)($data['product_id'] ?? 0);
            $colorId = !empty($data['color_id']) ? (int)$data['color_id'] : null;
            $colorName = trim($data['color_name'] ?? '');
            $sizeId = !empty($data['size_id']) ? (int)$data['size_id'] : null;
            $sizeName = trim($data['size_name'] ?? '');
            $sku = trim($data['sku'] ?? '');
            $stockQty = (int)($data['stock_qty'] ?? 10);
            $price = (float)($data['price'] ?? 0);
            $mrp = (float)($data['mrp'] ?? 0);
            $wholesalePrice = (float)($data['wholesale_price'] ?? 0);
            $resellerPrice = (float)($data['reseller_price'] ?? 0);
            $image = trim($data['image'] ?? '');
            $statusRaw = strtolower(trim((string)($data['status'] ?? 'active')));
            $status = in_array($statusRaw, ['active', 'inactive'], true) ? $statusRaw : 'active';
            $mcqRatio = max(1, (int)($data['mcq_ratio'] ?? 1));
            $expectedVersion = isset($data['expected_version']) && $data['expected_version'] !== ''
                ? (int)$data['expected_version']
                : (isset($data['version']) && $data['version'] !== '' ? (int)$data['version'] : null);

            if ($productId <= 0) {
                http_response_code(400);
                echo json_encode(['success' => false, 'error' => 'Valid product_id is required']);
                exit;
            }

            if ($id > 0 && $pdo !== null) {
                $pvCols = dt_variants_columns($pdo);
                $hasVersion = in_array('version', $pvCols, true);
                if ($hasVersion && $expectedVersion !== null) {
                    $verStmt = $pdo->prepare("SELECT version FROM product_variants WHERE id = ? AND product_id = ? LIMIT 1");
                    $verStmt->execute([$id, $productId]);
                    $curVer = $verStmt->fetchColumn();
                    if ($curVer === false) {
                        http_response_code(404);
                        echo json_encode(['success' => false, 'error' => 'Variant not found']);
                        exit;
                    }
                    if ((int)$curVer !== $expectedVersion) {
                        http_response_code(409);
                        echo json_encode(['success' => false, 'error' => 'conflict', 'message' => 'Variant was modified concurrently. Refresh and retry.', 'current_version' => (int)$curVer]);
                        exit;
                    }
                }
                $baseFields = [
                    'color_id' => $colorId,
                    'color_name' => $colorName,
                    'size_id' => $sizeId,
                    'size_name' => $sizeName,
                    'sku' => $sku,
                    'stock_qty' => $stockQty,
                    'mrp' => $mrp,
                    'price' => $price,
                    'wholesale_price' => $wholesalePrice,
                    'reseller_price' => $resellerPrice,
                    'image' => $image,
                    'status' => $status,
                ];
                $setPairs = [];
                $params = [];
                foreach ($baseFields as $colName => $colVal) {
                    if (empty($pvCols) || in_array($colName, $pvCols, true)) {
                        $setPairs[] = "{$colName} = ?";
                        $params[] = $colVal;
                    }
                }
                $optPriceCols = [
                    'retail_price', 'customer_price', 'customer_sale_price',
                    'retailer_sale_price', 'wholesale_sale_price', 'reseller_sale_price'
                ];
                foreach ($optPriceCols as $oc) {
                    if (array_key_exists($oc, $data) && in_array($oc, $pvCols, true)) {
                        $setPairs[] = "{$oc} = ?";
                        $params[] = ($data[$oc] === null || $data[$oc] === '') ? null : (float)$data[$oc];
                    }
                }
                if (in_array('mcq_ratio', $pvCols, true)) {
                    $setPairs[] = 'mcq_ratio = ?';
                    $params[] = $mcqRatio;
                }
                if ($hasVersion) {
                    $setPairs[] = 'version = COALESCE(version, 1) + 1';
                }
                $whereSql = ($hasVersion && $expectedVersion !== null)
                    ? 'WHERE id = ? AND product_id = ? AND COALESCE(version, 1) = ?'
                    : 'WHERE id = ? AND product_id = ?';
                $params[] = $id;
                $params[] = $productId;
                if ($hasVersion && $expectedVersion !== null) {
                    $params[] = $expectedVersion;
                }
                $stmt = $pdo->prepare("UPDATE product_variants SET " . implode(', ', $setPairs) . " {$whereSql}");
                $stmt->execute($params);
                if ($hasVersion && $expectedVersion !== null && $stmt->rowCount() < 1) {
                    http_response_code(409);
                    echo json_encode(['success' => false, 'error' => 'conflict', 'message' => 'Concurrent update detected.']);
                    exit;
                }
            } elseif ($pdo !== null) {
                $pvCols = dt_variants_columns($pdo);
                if (empty($sku)) {
                    $sku = 'VAR-' . $productId . '-' . time();
                }
                $baseInsMap = [
                    'product_id' => $productId,
                    'color_id' => $colorId,
                    'color_name' => $colorName,
                    'size_id' => $sizeId,
                    'size_name' => $sizeName,
                    'sku' => $sku,
                    'stock_qty' => $stockQty,
                    'mrp' => $mrp,
                    'price' => $price,
                    'wholesale_price' => $wholesalePrice,
                    'reseller_price' => $resellerPrice,
                    'image' => $image,
                    'status' => $status,
                ];
                $insCols = [];
                $params = [];
                foreach ($baseInsMap as $colName => $colVal) {
                    if (empty($pvCols) || in_array($colName, $pvCols, true)) {
                        $insCols[] = $colName;
                        $params[] = $colVal;
                    }
                }
                $optPriceCols = [
                    'retail_price', 'customer_price', 'customer_sale_price',
                    'retailer_sale_price', 'wholesale_sale_price', 'reseller_sale_price'
                ];
                foreach ($optPriceCols as $oc) {
                    if (array_key_exists($oc, $data) && in_array($oc, $pvCols, true)) {
                        $insCols[] = $oc;
                        $params[] = ($data[$oc] === null || $data[$oc] === '') ? null : (float)$data[$oc];
                    }
                }
                if (in_array('mcq_ratio', $pvCols, true)) {
                    $insCols[] = 'mcq_ratio';
                    $params[] = $mcqRatio;
                }
                $stmt = $pdo->prepare("
                    INSERT INTO product_variants (" . implode(', ', $insCols) . ")
                    VALUES (" . implode(', ', array_fill(0, count($insCols), '?')) . ")
                ");
                $stmt->execute($params);
                $id = (int)$pdo->lastInsertId();
            }

            echo json_encode([
                'success' => true,
                'message' => 'Variant saved successfully',
                'variant_id' => $id
            ]);
            exit;
        }

        // ── ACTION: DELETE VARIANT ──
        if ($action === 'delete' || $method === 'DELETE') {
            $id = (int)($data['id'] ?? ($_GET['id'] ?? 0));
            if ($id > 0 && $pdo !== null) {
                $stmt = $pdo->prepare("DELETE FROM product_variants WHERE id = ?");
                $stmt->execute([$id]);
            }
            echo json_encode([
                'success' => true,
                'message' => 'Variant deleted successfully'
            ]);
            exit;
        }

        // ── ACTION: BULK STOCK / PRICE UPDATE ──
        if ($action === 'bulk_update') {
            $updates = is_array($data['variants'] ?? null) ? $data['variants'] : [];
            $updated = 0;
            if ($pdo !== null && !empty($updates)) {
                $pvCols = dt_variants_columns($pdo);
                $hasMrp = in_array('mrp', $pvCols, true);
                $stmt = $pdo->prepare(
                    $hasMrp
                        ? 'UPDATE product_variants SET price = ?, mrp = ?, stock_qty = ? WHERE id = ?'
                        : 'UPDATE product_variants SET price = ?, stock_qty = ? WHERE id = ?'
                );
                foreach ($updates as $u) {
                    $vId = (int)($u['id'] ?? 0);
                    if ($vId > 0) {
                        $stmt->execute(
                            $hasMrp
                                ? [(float)($u['price'] ?? 0), (float)($u['mrp'] ?? 0), (int)($u['stock_qty'] ?? 0), $vId]
                                : [(float)($u['price'] ?? 0), (int)($u['stock_qty'] ?? 0), $vId]
                        );
                        $updated++;
                    }
                }
            }
            echo json_encode([
                'success' => true,
                'message' => "Updated {$updated} variants in bulk",
                'updated' => $updated
            ]);
            exit;
        }

        // ── ACTION: BULK SYNC PARENT STOCK FROM VARIANTS ──
        if ($action === 'bulk_sync') {
            $rawIds = $data['ids'] ?? [];
            if (is_string($rawIds)) {
                $rawIds = explode(',', $rawIds);
            }
            $ids = array_values(array_unique(array_filter(array_map('intval', is_array($rawIds) ? $rawIds : []), static fn(int $v): bool => $v > 0)));
            if (empty($ids)) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Select at least one valid variant ID to sync.']);
                exit;
            }
            if ($pdo === null || Database::isMockMode()) {
                http_response_code(503);
                echo json_encode(['success' => false, 'message' => 'Database unavailable — variant stock sync aborted.']);
                exit;
            }
            $ph = implode(',', array_fill(0, count($ids), '?'));
            $pStmt = $pdo->prepare("SELECT DISTINCT product_id FROM product_variants WHERE id IN ({$ph})");
            $pStmt->execute($ids);
            $prodIds = array_values(array_filter(array_map('intval', $pStmt->fetchAll(\PDO::FETCH_COLUMN) ?: []), static fn(int $v): bool => $v > 0));
            if (empty($prodIds)) {
                http_response_code(404);
                echo json_encode(['success' => false, 'message' => 'No matching variants found in database.']);
                exit;
            }
            $pdo->beginTransaction();
            $sumStmt = $pdo->prepare('SELECT COALESCE(SUM(stock_qty), 0) FROM product_variants WHERE product_id = ?');
            $updProd = $pdo->prepare("UPDATE products SET stock_qty = ?, status = CASE WHEN LOWER(COALESCE(status, '')) = 'draft' THEN status WHEN ? > 0 THEN 'in_stock' ELSE 'out_of_stock' END WHERE id = ?");
            $syncedProducts = [];
            foreach ($prodIds as $pid) {
                $sumStmt->execute([$pid]);
                $totalQty = max(0, (int)$sumStmt->fetchColumn());
                $updProd->execute([$totalQty, $totalQty, $pid]);
                $syncedProducts[] = ['product_id' => $pid, 'stock_qty' => $totalQty];
            }
            $pdo->commit();
            echo json_encode([
                'success' => true,
                'synced_variants' => count($ids),
                'synced_products' => count($syncedProducts),
                'products' => $syncedProducts,
                'message' => 'Synced ' . count($syncedProducts) . ' parent product balance(s) from live variant totals.'
            ]);
            exit;
        }

        http_response_code(400);
        echo json_encode([
            'success' => false,
            'error' => 'unsupported_action',
            'message' => "Unsupported variant write action '{$action}'."
        ]);
        exit;
    }

    // ── 2. READ ACTION (GET) ──
    $productId = isset($_GET['product_id']) ? (int)$_GET['product_id'] : (isset($_GET['id']) ? (int)$_GET['id'] : 0);
    $pdo = Database::getConnection();

    if ($pdo !== null && !Database::isMockMode()) {
        if ($productId > 0) {
            $stmt = $pdo->prepare("
                SELECT v.*, c.hex_code as color_hex, s.sort_order as size_sort
                FROM product_variants v
                LEFT JOIN product_colors c ON v.color_id = c.id
                LEFT JOIN product_sizes s ON v.size_id = s.id
                WHERE v.product_id = ?
                ORDER BY v.id ASC
            ");
            $stmt->execute([$productId]);
            $variants = $stmt->fetchAll() ?: [];
        } else {
            $stmt = $pdo->query("
                SELECT v.*, p.title as product_title, c.hex_code as color_hex
                FROM product_variants v
                LEFT JOIN products p ON v.product_id = p.id
                LEFT JOIN product_colors c ON v.color_id = c.id
                ORDER BY v.product_id DESC, v.id ASC
                LIMIT 100
            ");
            $variants = $stmt->fetchAll() ?: [];
        }
    } else {
        $variants = [];
    }

    echo json_encode([
        'success' => true,
        'count' => count($variants),
        'variants' => $variants
    ], JSON_PRETTY_PRINT);
    exit;

} catch (\Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Variant operation failed: ' . $e->getMessage()
    ]);
    exit;
}

<?php
declare(strict_types=1);

namespace DTBrand;

require_once __DIR__ . '/Database.php';
require_once __DIR__ . '/Money.php';

/**
 * src/PriceHistoryManager.php — Enterprise Price History Audit & Volatility Tracker
 * Master Specification V2 — Section 43: Price History Audit Standard
 *
 * Rules:
 * 1. Tracks every price change across Single Piece & Full Set role tiers.
 * 2. Strict Security Isolation: Strictly internal audit data — NEVER exposed to customers/guests.
 * 3. Supports live MySQL persistence with seamless mock fallback.
 */
class PriceHistoryManager
{
    private static ?self $instance = null;
    private ?\PDO $pdo;
    private bool $isMockMode;

    /**
     * In-memory mock ledger for fallback or testing environments.
     */
    private static array $mockLedger = [];

    public function __construct(?\PDO $pdo = null)
    {
        $this->pdo = $pdo ?? Database::getConnection();
        $this->isMockMode = ($pdo === null && Database::isMockMode());

        if ($this->isMockMode && empty(self::$mockLedger)) {
            $this->seedInitialMockHistory();
        }
    }

    public static function getInstance(): self
    {
        if (self::$instance === null) {
            self::$instance = new self();
        }
        return self::$instance;
    }

    public function isAvailable(): bool
    {
        return $this->pdo !== null && !Database::isMockMode();
    }

    private function isSqlite(): bool
    {
        if ($this->pdo === null) {
            return false;
        }
        return strtolower((string)$this->pdo->getAttribute(\PDO::ATTR_DRIVER_NAME)) === 'sqlite';
    }

    private function tableExists(string $table): bool
    {
        if ($this->pdo === null) {
            return false;
        }
        try {
            if ($this->isSqlite()) {
                $st = $this->pdo->prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1");
                $st->execute([$table]);
                return (bool)$st->fetchColumn();
            }
            $st = $this->pdo->prepare('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1');
            $st->execute([$table]);
            return (bool)$st->fetchColumn();
        } catch (\Throwable $e) {
            return false;
        }
    }

    private function tableHasColumn(string $table, string $column): bool
    {
        if ($this->pdo === null) {
            return false;
        }
        try {
            if ($this->isSqlite()) {
                $rows = $this->pdo->query("PRAGMA table_info({$table})")->fetchAll(\PDO::FETCH_ASSOC);
                foreach ($rows as $r) {
                    if (($r['name'] ?? '') === $column) {
                        return true;
                    }
                }
                return false;
            }
            $st = $this->pdo->prepare('SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1');
            $st->execute([$table, $column]);
            return (bool)$st->fetchColumn();
        } catch (\Throwable $e) {
            return false;
        }
    }

    /**
     * Security Guard: Ensure caller is authorized admin.
     * Price History is CONFIDENTIAL INTERNAL AUDIT DATA (Section 43).
     */
    public static function assertAdminAccess(?array $user = null): bool
    {
        $adminLogged = !empty($_SESSION['admin_logged_in']) || !empty($_SESSION['admin_user']);
        $role = strtolower(trim((string)($user['role'] ?? ($user['type'] ?? ($_SESSION['user']['role'] ?? '')))));

        if ($adminLogged || $role === 'admin' || $role === 'superadmin') {
            return true;
        }

        throw new \RuntimeException("Access Denied: Price history audit records are strictly restricted to authorized administrators.");
    }

    /**
     * Record a single price change event.
     */
    public function recordChange(
        int $productId,
        string $productType,
        string $roleTier,
        string $fieldName,
        ?float $oldPrice,
        float $newPrice,
        string $changedBy = 'admin',
        ?int $changedById = null,
        ?string $reason = null
    ): bool {
        // Only record if there is an actual change
        if ($oldPrice !== null && abs($oldPrice - $newPrice) < 0.001) {
            return false;
        }

        $cleanProductType = in_array(strtolower($productType), ['full_set', 'fullset', 'set'], true) ? 'full_set' : 'single_piece';
        $cleanRoleTier = strtolower(trim($roleTier));
        if ($cleanRoleTier === '') {
            $cleanRoleTier = 'all';
        }

        $oldMoney = $oldPrice !== null ? Money::fromDecimal($oldPrice)->toDecimal() : null;
        $newMoney = Money::fromDecimal($newPrice)->toDecimal();

        if ($this->pdo === null) {
            if ($this->isMockMode) {
                self::$mockLedger[] = [
                    'id' => count(self::$mockLedger) + 1,
                    'product_id' => $productId,
                    'product_type' => $cleanProductType,
                    'role_tier' => $cleanRoleTier,
                    'field_name' => $fieldName,
                    'old_price' => $oldMoney,
                    'new_price' => $newMoney,
                    'currency' => 'INR',
                    'changed_by' => $changedBy,
                    'changed_by_id' => $changedById,
                    'change_reason' => $reason,
                    'created_at' => date('Y-m-d H:i:s')
                ];
                return true;
            }
            return false;
        }

        if ($this->isMockMode) {
            self::$mockLedger[] = [
                'id' => count(self::$mockLedger) + 1,
                'product_id' => $productId,
                'product_type' => $cleanProductType,
                'role_tier' => $cleanRoleTier,
                'field_name' => $fieldName,
                'old_price' => $oldMoney,
                'new_price' => $newMoney,
                'currency' => 'INR',
                'changed_by' => $changedBy,
                'changed_by_id' => $changedById,
                'change_reason' => $reason,
                'created_at' => date('Y-m-d H:i:s')
            ];
            return true;
        }

        try {
            $nowExpr = $this->isSqlite() ? "datetime('now')" : 'NOW()';
            $sql = "INSERT INTO `product_price_history`
                (`product_id`, `product_type`, `role_tier`, `field_name`, `old_price`, `new_price`, `currency`, `changed_by`, `changed_by_id`, `change_reason`, `created_at`)
                VALUES (?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, {$nowExpr})";
            $stmt = $this->pdo->prepare($sql);
            return $stmt->execute([
                $productId,
                $cleanProductType,
                $cleanRoleTier,
                $fieldName,
                $oldMoney,
                $newMoney,
                $changedBy,
                $changedById,
                $reason
            ]);
        } catch (\PDOException $e) {
            error_log("[PRICE HISTORY ERROR] Failed to record price change: " . $e->getMessage());
            return false;
        }
    }

    /**
     * Authoritatively update a product tier/price field and record price history in one transaction (DT-100 / DT-101).
     */
    public function recordAuthoritativePriceUpdate(
        int $productId,
        string $fieldName,
        float $newPrice,
        string $changedBy,
        ?int $changedById,
        string $reason = '',
        ?string $productType = null,
        ?string $roleTier = null
    ): array {
        $fieldMap = [
            'mrp' => ['role' => 'all', 'type' => 'single_piece'],
            'price' => ['role' => 'customer', 'type' => 'single_piece'],
            'sale_price' => ['role' => 'customer', 'type' => 'single_piece'],
            'customer_price' => ['role' => 'customer', 'type' => 'single_piece'],
            'customer_sale_price' => ['role' => 'customer', 'type' => 'single_piece'],
            'retail_price' => ['role' => 'retailer', 'type' => 'single_piece'],
            'retailer_price' => ['role' => 'retailer', 'type' => 'single_piece'],
            'retailer_sale_price' => ['role' => 'retailer', 'type' => 'single_piece'],
            'reseller_price' => ['role' => 'reseller', 'type' => 'single_piece'],
            'reseller_sale_price' => ['role' => 'reseller', 'type' => 'single_piece'],
            'wholesale_price' => ['role' => 'wholesale', 'type' => 'single_piece'],
            'wholesale_sale_price' => ['role' => 'wholesale', 'type' => 'single_piece'],
            'full_set_retailer_price' => ['role' => 'retailer', 'type' => 'full_set'],
            'full_set_retailer_sale_price' => ['role' => 'retailer', 'type' => 'full_set'],
            'full_set_wholesale_price' => ['role' => 'wholesale', 'type' => 'full_set'],
            'full_set_wholesale_sale_price' => ['role' => 'wholesale', 'type' => 'full_set'],
        ];
        $field = trim($fieldName);
        if ($productId <= 0 || !isset($fieldMap[$field])) {
            return ['success' => false, 'status_code' => 400, 'error' => 'Invalid product_id or unallowlisted price field_name.'];
        }
        if (!is_finite($newPrice) || $newPrice < 0.0) {
            return ['success' => false, 'status_code' => 400, 'error' => 'new_price must be a non-negative finite monetary value.'];
        }
        if ($this->isMockMode || $this->pdo === null || !$this->tableExists('products') || !$this->tableExists('product_price_history')) {
            return ['success' => false, 'status_code' => 503, 'error' => 'Pricing database or history ledger is unavailable.'];
        }

        $cleanType = $productType !== null && in_array(strtolower($productType), ['full_set', 'fullset', 'set'], true)
            ? 'full_set'
            : $fieldMap[$field]['type'];
        $cleanRole = ($roleTier !== null && trim($roleTier) !== '') ? strtolower(trim($roleTier)) : $fieldMap[$field]['role'];
        $newMoney = Money::fromDecimal($newPrice)->toDecimal();
        $newFloat = (float)$newMoney;
        $startedTx = false;

        try {
            if (!$this->pdo->inTransaction()) {
                $this->pdo->beginTransaction();
                $startedTx = true;
            }
            $st = $this->pdo->prepare('SELECT * FROM products WHERE id = ? LIMIT 1');
            $st->execute([$productId]);
            $prod = $st->fetch(\PDO::FETCH_ASSOC);
            if (!$prod) {
                if ($startedTx && $this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                return ['success' => false, 'status_code' => 404, 'error' => 'Product not found.'];
            }
            if (!array_key_exists($field, $prod) && !$this->tableHasColumn('products', $field)) {
                if ($startedTx && $this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                return ['success' => false, 'status_code' => 400, 'error' => "Field '{$field}' is not present on products table."];
            }

            $oldRaw = $prod[$field] ?? null;
            $oldVal = ($oldRaw !== null && $oldRaw !== '') ? (float)$oldRaw : null;
            if ($oldVal !== null && abs($oldVal - $newFloat) < 0.001) {
                if ($startedTx && $this->pdo->inTransaction()) {
                    $this->pdo->commit();
                }
                return [
                    'success' => true,
                    'status_code' => 200,
                    'changed' => false,
                    'no_op' => true,
                    'product_id' => $productId,
                    'field_name' => $field,
                    'old_price' => $oldVal,
                    'new_price' => $newFloat,
                    'message' => 'No price change detected.',
                ];
            }

            $hasVer = $this->tableHasColumn('products', 'version');
            $verClause = $hasVer ? ', version = COALESCE(version, 1) + 1' : '';
            $upd = $this->pdo->prepare("UPDATE products SET `{$field}` = ?{$verClause} WHERE id = ?");
            $upd->execute([$newFloat, $productId]);

            $nowExpr = $this->isSqlite() ? "datetime('now')" : 'NOW()';
            $oldMoney = $oldVal !== null ? Money::fromDecimal($oldVal)->toDecimal() : null;
            $hist = $this->pdo->prepare(
                "INSERT INTO `product_price_history`
                (`product_id`, `product_type`, `role_tier`, `field_name`, `old_price`, `new_price`, `currency`, `changed_by`, `changed_by_id`, `change_reason`, `created_at`)
                VALUES (?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, {$nowExpr})"
            );
            $okHist = $hist->execute([
                $productId,
                $cleanType,
                $cleanRole,
                $field,
                $oldMoney,
                $newMoney,
                trim($changedBy) !== '' ? $changedBy : 'Admin',
                $changedById,
                trim($reason) !== '' ? $reason : 'Authoritative admin price update',
            ]);
            if (!$okHist) {
                throw new \RuntimeException('Failed to persist price history ledger row.');
            }
            if ($startedTx && $this->pdo->inTransaction()) {
                $this->pdo->commit();
            }
            return [
                'success' => true,
                'status_code' => 200,
                'changed' => true,
                'no_op' => false,
                'product_id' => $productId,
                'field_name' => $field,
                'role_tier' => $cleanRole,
                'product_type' => $cleanType,
                'old_price' => $oldVal,
                'new_price' => $newFloat,
                'message' => 'Price updated and logged cleanly in audit ledger.',
            ];
        } catch (\Throwable $e) {
            if ($startedTx && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            return ['success' => false, 'status_code' => 500, 'error' => 'Price update transaction failed cleanly: ' . $e->getMessage()];
        }
    }

    /**
     * Record batch price modifications when a product or variant is saved.
     * Automatically compares old price dictionary vs new price dictionary.
     */
    public function recordBatchChanges(
        int $productId,
        string $productType,
        array $oldPrices,
        array $newPrices,
        string $changedBy = 'admin',
        ?int $changedById = null,
        ?string $reason = null
    ): int {
        $trackedFields = [
            'mrp' => 'all',
            'price' => 'customer',
            'sale_price' => 'customer',
            'customer_price' => 'customer',
            'customer_sale_price' => 'customer',
            'retail_price' => 'retailer',
            'retailer_price' => 'retailer',
            'retailer_sale_price' => 'retailer',
            'reseller_price' => 'reseller',
            'reseller_sale_price' => 'reseller',
            'wholesale_price' => 'wholesale',
            'wholesale_sale_price' => 'wholesale',
            'wholesale_moq4_price' => 'wholesale',
            'wholesale_moq8_price' => 'wholesale',
            'full_set_retailer_price' => 'retailer',
            'full_set_retailer_sale_price' => 'retailer',
            'full_set_wholesale_price' => 'wholesale',
            'full_set_wholesale_sale_price' => 'wholesale'
        ];

        $recordedCount = 0;
        foreach ($trackedFields as $field => $role) {
            if (isset($newPrices[$field])) {
                $newVal = (float)$newPrices[$field];
                $oldVal = isset($oldPrices[$field]) && $oldPrices[$field] !== '' && $oldPrices[$field] !== null ? (float)$oldPrices[$field] : null;

                if ($oldVal === null || abs($oldVal - $newVal) >= 0.001) {
                    $ok = $this->recordChange(
                        $productId,
                        $productType,
                        $role,
                        $field,
                        $oldVal,
                        $newVal,
                        $changedBy,
                        $changedById,
                        $reason
                    );
                    if ($ok) {
                        $recordedCount++;
                    }
                }
            }
        }
        return $recordedCount;
    }

    /**
     * Get price history for a specific product.
     */
    public function getHistoryForProduct(int $productId, int $limit = 50): array
    {
        if ($this->pdo === null && !$this->isMockMode) {
            return [];
        }
        if ($this->isMockMode) {
            $filtered = array_filter(self::$mockLedger, fn($row) => (int)$row['product_id'] === $productId);
            usort($filtered, fn($a, $b) => strcmp($b['created_at'], $a['created_at']));
            return array_slice(array_values($filtered), 0, $limit);
        }

        try {
            $sql = "SELECT h.*, p.title AS product_name, p.sku AS product_sku
                    FROM `product_price_history` h
                    LEFT JOIN `products` p ON p.id = h.product_id
                    WHERE h.product_id = ?
                    ORDER BY h.created_at DESC, h.id DESC
                    LIMIT ?";
            $stmt = $this->pdo->prepare($sql);
            $stmt->bindValue(1, $productId, \PDO::PARAM_INT);
            $stmt->bindValue(2, $limit, \PDO::PARAM_INT);
            $stmt->execute();
            return $stmt->fetchAll(\PDO::FETCH_ASSOC);
        } catch (\PDOException $e) {
            error_log("[PRICE HISTORY ERROR] Failed to fetch product history: " . $e->getMessage());
            return [];
        }
    }

    /**
     * Get paginated and filtered price history ledger.
     */
    public function getAllHistory(array $filters = [], int $page = 1, int $limit = 25): array
    {
        $page = max(1, $page);
        $limit = max(1, min(100, $limit));
        $offset = ($page - 1) * $limit;

        if ($this->pdo === null && !$this->isMockMode) {
            return [
                'items' => [],
                'total_items' => 0,
                'total_pages' => 0,
                'current_page' => $page,
                'limit' => $limit
            ];
        }

        if ($this->isMockMode) {
            $rows = self::$mockLedger;

            if (!empty($filters['product_id'])) {
                $rows = array_filter($rows, fn($r) => (int)$r['product_id'] === (int)$filters['product_id']);
            }
            if (!empty($filters['role_tier']) && $filters['role_tier'] !== 'all') {
                $rows = array_filter($rows, fn($r) => $r['role_tier'] === $filters['role_tier']);
            }
            if (!empty($filters['product_type']) && $filters['product_type'] !== 'all') {
                $rows = array_filter($rows, fn($r) => $r['product_type'] === $filters['product_type']);
            }
            if (!empty($filters['search'])) {
                $q = strtolower(trim($filters['search']));
                $rows = array_filter($rows, fn($r) =>
                    str_contains(strtolower($r['field_name']), $q) ||
                    str_contains(strtolower($r['changed_by']), $q) ||
                    str_contains(strtolower($r['change_reason'] ?? ''), $q)
                );
            }

            usort($rows, fn($a, $b) => strcmp($b['created_at'], $a['created_at']));
            $total = count($rows);
            $slice = array_slice(array_values($rows), $offset, $limit);

            return [
                'items' => $slice,
                'total_items' => $total,
                'total_pages' => (int)ceil($total / $limit),
                'current_page' => $page,
                'limit' => $limit
            ];
        }

        try {
            $where = ['1=1'];
            $params = [];

            if (!empty($filters['product_id'])) {
                $where[] = "h.product_id = ?";
                $params[] = (int)$filters['product_id'];
            }
            if (!empty($filters['role_tier']) && $filters['role_tier'] !== 'all') {
                $where[] = "h.role_tier = ?";
                $params[] = $filters['role_tier'];
            }
            if (!empty($filters['product_type']) && $filters['product_type'] !== 'all') {
                $where[] = "h.product_type = ?";
                $params[] = $filters['product_type'];
            }
            if (!empty($filters['search'])) {
                $where[] = "(p.title LIKE ? OR p.sku LIKE ? OR h.field_name LIKE ? OR h.changed_by LIKE ? OR h.change_reason LIKE ?)";
                $s = '%' . trim($filters['search']) . '%';
                $params[] = $s; $params[] = $s; $params[] = $s; $params[] = $s; $params[] = $s;
            }

            $whereSql = implode(' AND ', $where);

            // Count total
            $countStmt = $this->pdo->prepare("SELECT COUNT(*) FROM `product_price_history` h LEFT JOIN `products` p ON p.id = h.product_id WHERE {$whereSql}");
            $countStmt->execute($params);
            $total = (int)$countStmt->fetchColumn();

            // Fetch items
            $sql = "SELECT h.*, p.title AS product_name, p.sku AS product_sku
                    FROM `product_price_history` h
                    LEFT JOIN `products` p ON p.id = h.product_id
                    WHERE {$whereSql}
                    ORDER BY h.created_at DESC, h.id DESC
                    LIMIT ? OFFSET ?";
            $stmt = $this->pdo->prepare($sql);

            $bindIdx = 1;
            foreach ($params as $param) {
                $stmt->bindValue($bindIdx++, $param);
            }
            $stmt->bindValue($bindIdx++, $limit, \PDO::PARAM_INT);
            $stmt->bindValue($bindIdx++, $offset, \PDO::PARAM_INT);
            $stmt->execute();
            $items = $stmt->fetchAll(\PDO::FETCH_ASSOC);

            return [
                'items' => $items,
                'total_items' => $total,
                'total_pages' => (int)ceil($total / $limit),
                'current_page' => $page,
                'limit' => $limit
            ];
        } catch (\PDOException $e) {
            error_log("[PRICE HISTORY ERROR] Failed to fetch price history ledger: " . $e->getMessage());
            return [
                'items' => [],
                'total_items' => 0,
                'total_pages' => 1,
                'current_page' => 1,
                'limit' => $limit
            ];
        }
    }

    /**
     * Get aggregate statistics for Price History KPI Ribbon.
     */
    public function getSummaryStats(): array
    {
        if ($this->pdo === null && !$this->isMockMode) {
            return [
                'total_adjustments' => 0,
                'recent_30d_adjustments' => 0,
                'products_impacted' => 0,
                'role_tiers_tracked' => 5,
                'currency' => 'INR'
            ];
        }

        if ($this->isMockMode) {
            $total = count(self::$mockLedger);
            $uniqueProds = count(array_unique(array_column(self::$mockLedger, 'product_id')));
            return [
                'total_adjustments' => $total,
                'recent_30d_adjustments' => $total,
                'products_impacted' => $uniqueProds,
                'role_tiers_tracked' => 5,
                'currency' => 'INR'
            ];
        }

        try {
            $cutoffExpr = $this->isSqlite() ? "datetime('now', '-30 days')" : 'DATE_SUB(NOW(), INTERVAL 30 DAY)';
            $stats = [
                'total_adjustments' => (int)$this->pdo->query("SELECT COUNT(*) FROM `product_price_history`")->fetchColumn(),
                'recent_30d_adjustments' => (int)$this->pdo->query("SELECT COUNT(*) FROM `product_price_history` WHERE created_at >= {$cutoffExpr}")->fetchColumn(),
                'products_impacted' => (int)$this->pdo->query("SELECT COUNT(DISTINCT product_id) FROM `product_price_history`")->fetchColumn(),
                'role_tiers_tracked' => 5,
                'currency' => 'INR'
            ];
            return $stats;
        } catch (\PDOException $e) {
            return [
                'total_adjustments' => 0,
                'recent_30d_adjustments' => 0,
                'products_impacted' => 0,
                'role_tiers_tracked' => 5,
                'currency' => 'INR'
            ];
        }
    }

    /**
     * Seed initial mock history for high-fidelity demonstration.
     */
    private function seedInitialMockHistory(): void
    {
        self::$mockLedger = [
            [
                'id' => 1,
                'product_id' => 1,
                'product_type' => 'single_piece',
                'role_tier' => 'wholesale',
                'field_name' => 'wholesale_price',
                'old_price' => '1250.00',
                'new_price' => '1150.00',
                'currency' => 'INR',
                'changed_by' => 'Gautam (Admin)',
                'changed_by_id' => 1,
                'change_reason' => 'B2B Wholesale volume discount for Festive Season',
                'created_at' => date('Y-m-d H:i:s', strtotime('-2 hours'))
            ],
            [
                'id' => 2,
                'product_id' => 1,
                'product_type' => 'single_piece',
                'role_tier' => 'reseller',
                'field_name' => 'reseller_price',
                'old_price' => '1399.00',
                'new_price' => '1299.00',
                'currency' => 'INR',
                'changed_by' => 'Gautam (Admin)',
                'changed_by_id' => 1,
                'change_reason' => 'Reseller margin enhancement',
                'created_at' => date('Y-m-d H:i:s', strtotime('-4 hours'))
            ],
            [
                'id' => 3,
                'product_id' => 2,
                'product_type' => 'full_set',
                'role_tier' => 'wholesale',
                'field_name' => 'full_set_wholesale_price',
                'old_price' => '9500.00',
                'new_price' => '8999.00',
                'currency' => 'INR',
                'changed_by' => 'System Engine',
                'changed_by_id' => null,
                'change_reason' => 'Master bale lot rate revision based on raw silk index',
                'created_at' => date('Y-m-d H:i:s', strtotime('-1 day'))
            ],
            [
                'id' => 4,
                'product_id' => 3,
                'product_type' => 'single_piece',
                'role_tier' => 'customer',
                'field_name' => 'customer_sale_price',
                'old_price' => '2499.00',
                'new_price' => '2199.00',
                'currency' => 'INR',
                'changed_by' => 'Sunil (Operations)',
                'changed_by_id' => 2,
                'change_reason' => 'End of Season clearance markdown',
                'created_at' => date('Y-m-d H:i:s', strtotime('-2 days'))
            ]
        ];
    }
}

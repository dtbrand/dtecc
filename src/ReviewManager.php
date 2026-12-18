<?php
namespace DTBrand;

use PDO;
use Exception;

/**
 * ReviewManager — Central Customer Reviews & Moderation Engine
 * Section 30 (Reviews Admin)
 * DT Brand's & Jai Hanuman Tex
 */
class ReviewManager
{
    /** @var array<int, array<string, mixed>> Legacy property kept empty; runtime mocks disabled. */
    private static array $mockReviews = [];
    /** @var array<int, array<string, mixed>> Legacy property kept empty; runtime mocks disabled. */
    private static array $mockAuditLogs = [];
    private static bool $initialized = true;

    /**
     * Retained for backwards compatibility; never seeds mock reviews at runtime.
     */
    public static function initMockDataIfNeeded(): void
    {
        self::$mockReviews = [];
        self::$mockAuditLogs = [];
        self::$initialized = true;
    }

    /**
     * Reset in-memory state cleanly (no fake seed data).
     */
    public static function resetMockData(): void
    {
        self::$mockReviews = [];
        self::$mockAuditLogs = [];
        self::$initialized = true;
    }

    /**
     * Inspect table columns across SQLite and MySQL without running runtime DDL.
     *
     * @return array<int, string>
     */
    private static function getTableColumns(PDO $db, string $table): array
    {
        if (!preg_match('/^[a-zA-Z0-9_]+$/', $table)) {
            return [];
        }
        try {
            $driver = (string)$db->getAttribute(PDO::ATTR_DRIVER_NAME);
            if ($driver === 'sqlite') {
                $stmt = $db->query("PRAGMA table_info(`$table`)");
                if ($stmt === false) {
                    return [];
                }
                $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
                return array_values(array_filter(array_map(static fn($r) => (string)($r['name'] ?? ''), $rows)));
            }
            $stmt = $db->query("SHOW COLUMNS FROM `$table`");
            if ($stmt === false) {
                return [];
            }
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
            return array_values(array_filter(array_map(static fn($r) => (string)($r['Field'] ?? ''), $rows)));
        } catch (\Throwable $e) {
            return [];
        }
    }

    /**
     * Check whether a table exists in the connected SQLite or MySQL database.
     */
    private static function tableExists(PDO $db, string $table): bool
    {
        if (!preg_match('/^[a-zA-Z0-9_]+$/', $table)) {
            return false;
        }
        try {
            $driver = (string)$db->getAttribute(PDO::ATTR_DRIVER_NAME);
            if ($driver === 'sqlite') {
                $stmt = $db->prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1");
                $stmt->execute([$table]);
                return (bool)$stmt->fetchColumn();
            }
            $stmt = $db->prepare('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1');
            $stmt->execute([$table]);
            return (bool)$stmt->fetchColumn();
        } catch (\Throwable $e) {
            return false;
        }
    }

    /**
     * Get reviews with flexible filters (strictly DB-backed; returns [] if offline or empty).
     *
     * @param array $filters ['status', 'product_id', 'rating', 'search', 'verified_only', 'limit', 'offset', 'sort']
     * @return array
     */
    public static function getReviews(array $filters = []): array
    {
        $db = Database::getConnection();
        if ($db === null || Database::isMockMode()) {
            return [];
        }

        try {
            if (!self::tableExists($db, 'reviews')) {
                return [];
            }
            $revCols = self::getTableColumns($db, 'reviews');
            $prodCols = self::tableExists($db, 'products') ? self::getTableColumns($db, 'products') : [];

            $where = [];
            $params = [];

            if (!empty($filters['status']) && $filters['status'] !== 'all' && in_array('status', $revCols, true)) {
                if (is_array($filters['status']) && count($filters['status']) > 0) {
                    $placeholders = implode(',', array_fill(0, count($filters['status']), '?'));
                    $where[] = "r.status IN ($placeholders)";
                    foreach ($filters['status'] as $st) {
                        $params[] = (string)$st;
                    }
                } elseif (!is_array($filters['status'])) {
                    $where[] = 'r.status = ?';
                    $params[] = (string)$filters['status'];
                }
            }

            if (!empty($filters['product_id']) && (int)$filters['product_id'] > 0 && in_array('product_id', $revCols, true)) {
                $where[] = 'r.product_id = ?';
                $params[] = (int)$filters['product_id'];
            }

            if (!empty($filters['rating']) && (int)$filters['rating'] > 0 && in_array('rating', $revCols, true)) {
                $where[] = 'r.rating = ?';
                $params[] = (int)$filters['rating'];
            }

            if (!empty($filters['verified_only']) && in_array('verified_buyer', $revCols, true)) {
                $where[] = 'r.verified_buyer = 1';
            }

            if (!empty($filters['search'])) {
                $q = '%' . trim((string)$filters['search']) . '%';
                $searchCols = [];
                foreach (['customer_name', 'review_title', 'review_text', 'comment', 'city'] as $col) {
                    if (in_array($col, $revCols, true)) {
                        $searchCols[] = "r.`$col` LIKE ?";
                        $params[] = $q;
                    }
                }
                if (!empty($prodCols) && in_array('title', $prodCols, true)) {
                    $searchCols[] = 'p.title LIKE ?';
                    $params[] = $q;
                }
                if (!empty($searchCols)) {
                    $where[] = '(' . implode(' OR ', $searchCols) . ')';
                }
            }

            $whereSql = !empty($where) ? 'WHERE ' . implode(' AND ', $where) : '';

            $sortSql = 'ORDER BY r.id DESC';
            if (!empty($filters['sort'])) {
                switch ($filters['sort']) {
                    case 'id_asc':
                        $sortSql = 'ORDER BY r.id ASC';
                        break;
                    case 'rating_desc':
                        $sortSql = 'ORDER BY r.rating DESC, r.id DESC';
                        break;
                    case 'rating_asc':
                        $sortSql = 'ORDER BY r.rating ASC, r.id DESC';
                        break;
                    case 'created_asc':
                        $sortSql = in_array('created_at', $revCols, true)
                            ? 'ORDER BY r.created_at ASC'
                            : 'ORDER BY r.id ASC';
                        break;
                    default:
                        $sortSql = 'ORDER BY r.id DESC';
                        break;
                }
            }

            $limit = isset($filters['limit']) ? max(1, min(500, (int)$filters['limit'])) : 100;
            $offset = isset($filters['offset']) ? max(0, (int)$filters['offset']) : 0;

            if (!empty($prodCols)) {
                $titleSel = in_array('title', $prodCols, true) ? 'p.title AS product_title' : "'' AS product_title";
                $skuSel = in_array('sku', $prodCols, true) ? 'p.sku AS product_sku' : "'' AS product_sku";
                $hasCust = in_array('customer_price', $prodCols, true);
                $hasRetail = in_array('retail_price', $prodCols, true);
                if ($hasCust && $hasRetail) {
                    $priceSel = 'COALESCE(NULLIF(p.customer_price, 0), p.retail_price, 0) AS product_price';
                } elseif ($hasCust) {
                    $priceSel = 'COALESCE(p.customer_price, 0) AS product_price';
                } elseif ($hasRetail) {
                    $priceSel = 'COALESCE(p.retail_price, 0) AS product_price';
                } else {
                    $priceSel = '0 AS product_price';
                }
                $sql = "SELECT r.*, $titleSel, $skuSel, $priceSel
                        FROM reviews r
                        LEFT JOIN products p ON p.id = r.product_id
                        $whereSql
                        $sortSql
                        LIMIT $limit OFFSET $offset";
            } else {
                $sql = "SELECT r.* FROM reviews r $whereSql $sortSql LIMIT $limit OFFSET $offset";
            }

            $stmt = $db->prepare($sql);
            $stmt->execute($params);
            return $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
        } catch (\Throwable $e) {
            error_log('ReviewManager::getReviews error: ' . $e->getMessage());
            return [];
        }
    }

    /**
     * Get single review by ID from the database.
     */
    public static function getReviewById(int $id): ?array
    {
        if ($id <= 0) {
            return null;
        }

        $db = Database::getConnection();
        if ($db === null || Database::isMockMode()) {
            return null;
        }

        try {
            if (!self::tableExists($db, 'reviews')) {
                return null;
            }
            $hasProducts = self::tableExists($db, 'products');
            if ($hasProducts) {
                $prodCols = self::getTableColumns($db, 'products');
                $hasCust = in_array('customer_price', $prodCols, true);
                $hasRetail = in_array('retail_price', $prodCols, true);
                $priceSel = ($hasCust && $hasRetail)
                    ? 'COALESCE(NULLIF(p.customer_price, 0), p.retail_price, 0) AS product_price'
                    : ($hasRetail ? 'COALESCE(p.retail_price, 0) AS product_price' : '0 AS product_price');
                $stmt = $db->prepare("SELECT r.*, p.title AS product_title, p.sku AS product_sku, $priceSel
                                      FROM reviews r
                                      LEFT JOIN products p ON p.id = r.product_id
                                      WHERE r.id = ? LIMIT 1");
            } else {
                $stmt = $db->prepare('SELECT r.* FROM reviews r WHERE r.id = ? LIMIT 1');
            }
            $stmt->execute([$id]);
            $res = $stmt->fetch(PDO::FETCH_ASSOC);
            return is_array($res) ? $res : null;
        } catch (\Throwable $e) {
            error_log('ReviewManager::getReviewById error: ' . $e->getMessage());
            return null;
        }
    }

    /**
     * Empty zero-state statistics when no reviews exist or DB is unavailable.
     */
    private static function emptyStats(): array
    {
        return [
            'total' => 0,
            'total_reviews' => 0,
            'pending' => 0,
            'approved' => 0,
            'rejected' => 0,
            'flagged' => 0,
            'avg_rating' => 0.0,
            'average_rating' => 0.0,
            'five_star' => 0,
            'verified_percentage' => 0.0,
            'replied_count' => 0,
        ];
    }

    /**
     * Get aggregated review metrics and statistics strictly from DB.
     */
    public static function getReviewStats(): array
    {
        $db = Database::getConnection();
        if ($db === null || Database::isMockMode()) {
            return self::emptyStats();
        }

        try {
            if (!self::tableExists($db, 'reviews')) {
                return self::emptyStats();
            }
            $revCols = self::getTableColumns($db, 'reviews');
            $hasStatus = in_array('status', $revCols, true);
            $hasVerified = in_array('verified_buyer', $revCols, true);
            $hasReply = in_array('store_reply', $revCols, true);

            $pendingExpr = $hasStatus ? "SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END)" : '0';
            $approvedExpr = $hasStatus ? "SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END)" : 'COUNT(*)';
            $rejectedExpr = $hasStatus ? "SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END)" : '0';
            $flaggedExpr = $hasStatus ? "SUM(CASE WHEN status = 'flagged' THEN 1 ELSE 0 END)" : '0';
            $avgExpr = $hasStatus ? "AVG(CASE WHEN status = 'approved' THEN rating ELSE NULL END)" : 'AVG(rating)';
            $fiveExpr = $hasStatus ? "SUM(CASE WHEN rating = 5 AND status = 'approved' THEN 1 ELSE 0 END)" : 'SUM(CASE WHEN rating = 5 THEN 1 ELSE 0 END)';
            $verExpr = $hasVerified ? 'SUM(CASE WHEN verified_buyer = 1 THEN 1 ELSE 0 END)' : '0';
            $repExpr = $hasReply ? "SUM(CASE WHEN store_reply IS NOT NULL AND TRIM(store_reply) != '' THEN 1 ELSE 0 END)" : '0';

            $stmt = $db->query("
                SELECT
                    COUNT(*) AS total,
                    $pendingExpr AS pending,
                    $approvedExpr AS approved,
                    $rejectedExpr AS rejected,
                    $flaggedExpr AS flagged,
                    $avgExpr AS avg_rating,
                    $fiveExpr AS five_star,
                    $verExpr AS verified_count,
                    $repExpr AS replied_count
                FROM reviews
            ");
            $row = $stmt ? $stmt->fetch(PDO::FETCH_ASSOC) : null;
            if (!$row || (int)($row['total'] ?? 0) === 0) {
                return self::emptyStats();
            }

            $total = (int)$row['total'];
            $verified = (int)($row['verified_count'] ?? 0);
            $avgRating = $row['avg_rating'] !== null ? round((float)$row['avg_rating'], 1) : 0.0;
            return [
                'total' => $total,
                'total_reviews' => $total,
                'pending' => (int)($row['pending'] ?? 0),
                'approved' => (int)($row['approved'] ?? 0),
                'rejected' => (int)($row['rejected'] ?? 0),
                'flagged' => (int)($row['flagged'] ?? 0),
                'avg_rating' => $avgRating,
                'average_rating' => $avgRating,
                'five_star' => (int)($row['five_star'] ?? 0),
                'verified_percentage' => round(($verified / $total) * 100, 1),
                'replied_count' => (int)($row['replied_count'] ?? 0),
            ];
        } catch (\Throwable $e) {
            error_log('ReviewManager::getReviewStats error: ' . $e->getMessage());
            return self::emptyStats();
        }
    }

    /**
     * Moderate a single review (approve, reject, flag, pending). Fails closed on missing ID or offline DB.
     */
    public static function moderateReview(
        int $id,
        string $status,
        string $admin = 'admin',
        string $reason = '',
        ?string $ip = null,
        ?string $ua = null
    ): bool {
        if ($id <= 0) {
            return false;
        }

        $validStatuses = ['pending', 'approved', 'rejected', 'flagged'];
        if (!in_array($status, $validStatuses, true)) {
            return false;
        }

        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'reviews')) {
            return false;
        }

        $now = date('Y-m-d H:i:s');
        $ip = $ip ?? ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');
        $ua = $ua ?? ($_SERVER['HTTP_USER_AGENT'] ?? 'Admin Panel');

        try {
            $check = $db->prepare('SELECT id FROM reviews WHERE id = ? LIMIT 1');
            $check->execute([$id]);
            if (!$check->fetchColumn()) {
                return false;
            }

            $revCols = self::getTableColumns($db, 'reviews');
            $sets = ['status = ?'];
            $params = [$status];

            if (in_array('moderated_by', $revCols, true)) {
                $sets[] = 'moderated_by = ?';
                $params[] = $admin;
            }
            if (in_array('moderated_at', $revCols, true)) {
                $sets[] = 'moderated_at = ?';
                $params[] = $now;
            }
            if (in_array('moderation_notes', $revCols, true)) {
                $sets[] = 'moderation_notes = ?';
                $params[] = $reason;
            }
            if (in_array('flag_reason', $revCols, true) && $status === 'flagged') {
                $sets[] = 'flag_reason = ?';
                $params[] = $reason;
            }
            if (in_array('updated_at', $revCols, true)) {
                $sets[] = 'updated_at = ?';
                $params[] = $now;
            }

            $params[] = $id;
            $stmt = $db->prepare('UPDATE reviews SET ' . implode(', ', $sets) . ' WHERE id = ?');
            $stmt->execute($params);

            self::logAudit($id, $status, $admin, "Status changed to '$status'. Reason: $reason", $ip, $ua);
            return true;
        } catch (\Throwable $e) {
            error_log('ReviewManager::moderateReview error: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Batch moderate multiple reviews at once.
     */
    public static function batchModerate(array $ids, string $status, string $admin = 'admin', string $reason = ''): int
    {
        $count = 0;
        foreach ($ids as $rawId) {
            $id = (int)$rawId;
            if ($id > 0 && self::moderateReview($id, $status, $admin, $reason)) {
                $count++;
            }
        }
        return $count;
    }

    /**
     * Save an official brand/store reply to a customer review.
     */
    public static function saveStoreReply(
        int $id,
        string $reply,
        string $admin = 'admin',
        ?string $ip = null,
        ?string $ua = null
    ): bool {
        if ($id <= 0) {
            return false;
        }
        $reply = trim($reply);
        if ($reply === '') {
            return false;
        }

        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'reviews')) {
            return false;
        }

        $now = date('Y-m-d H:i:s');
        $ip = $ip ?? ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');
        $ua = $ua ?? ($_SERVER['HTTP_USER_AGENT'] ?? 'Admin Panel');

        try {
            $check = $db->prepare('SELECT id FROM reviews WHERE id = ? LIMIT 1');
            $check->execute([$id]);
            if (!$check->fetchColumn()) {
                return false;
            }

            $revCols = self::getTableColumns($db, 'reviews');
            if (!in_array('store_reply', $revCols, true)) {
                return false;
            }

            $sets = ['store_reply = ?'];
            $params = [$reply];
            if (in_array('store_replied_at', $revCols, true)) {
                $sets[] = 'store_replied_at = ?';
                $params[] = $now;
            }
            if (in_array('store_replied_by', $revCols, true)) {
                $sets[] = 'store_replied_by = ?';
                $params[] = $admin;
            }
            if (in_array('updated_at', $revCols, true)) {
                $sets[] = 'updated_at = ?';
                $params[] = $now;
            }

            $params[] = $id;
            $stmt = $db->prepare('UPDATE reviews SET ' . implode(', ', $sets) . ' WHERE id = ?');
            $stmt->execute($params);

            self::logAudit($id, 'replied', $admin, 'Published store reply: ' . mb_substr($reply, 0, 80) . '...', $ip, $ua);
            return true;
        } catch (\Throwable $e) {
            error_log('ReviewManager::saveStoreReply error: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Delete a review permanently with audit logging. Fails closed if nonexistent or offline DB.
     */
    public static function deleteReview(
        int $id,
        string $admin = 'admin',
        string $reason = '',
        ?string $ip = null,
        ?string $ua = null
    ): bool {
        if ($id <= 0) {
            return false;
        }

        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'reviews')) {
            return false;
        }

        $ip = $ip ?? ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');
        $ua = $ua ?? ($_SERVER['HTTP_USER_AGENT'] ?? 'Admin Panel');

        try {
            $check = $db->prepare('SELECT id FROM reviews WHERE id = ? LIMIT 1');
            $check->execute([$id]);
            if (!$check->fetchColumn()) {
                return false;
            }

            $stmt = $db->prepare('DELETE FROM reviews WHERE id = ?');
            $stmt->execute([$id]);
            if ($stmt->rowCount() <= 0) {
                return false;
            }

            self::logAudit($id, 'deleted', $admin, "Review deleted permanently. Reason: $reason", $ip, $ua);
            return true;
        } catch (\Throwable $e) {
            error_log('ReviewManager::deleteReview error: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Create review in the database with customer ownership protection.
     *
     * @throws Exception When text is empty or database persistence fails.
     */
    public static function createReview(array $data, bool $isAdmin = false): array
    {
        $productId = (int)($data['product_id'] ?? 0);
        $name = trim((string)($data['customer_name'] ?? ($data['name'] ?? 'Verified Buyer')));
        $email = trim((string)($data['customer_email'] ?? ($data['email'] ?? '')));
        $phone = trim((string)($data['customer_phone'] ?? ($data['phone'] ?? '')));
        $city = trim((string)($data['city'] ?? 'India'));
        $rating = max(1, min(5, (int)($data['rating'] ?? 5)));
        $title = trim((string)($data['review_title'] ?? ($data['title'] ?? '')));
        $text = trim((string)($data['review_text'] ?? ($data['text'] ?? ($data['comment'] ?? ''))));

        if ($text === '') {
            throw new Exception('Review text cannot be empty.');
        }

        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'reviews')) {
            throw new Exception('Reviews database unavailable.');
        }

        // Authorization rule: Non-admin submissions MUST be pending and verified_buyer cannot be spoofed
        $status = $isAdmin ? (string)($data['status'] ?? 'approved') : 'pending';
        $verifiedBuyer = $isAdmin ? (int)($data['verified_buyer'] ?? 1) : 0;
        $customerId = $isAdmin ? (!empty($data['customer_id']) ? (int)$data['customer_id'] : null) : null;
        $now = date('Y-m-d H:i:s');

        $record = [
            'id' => 0,
            'product_id' => $productId,
            'product_title' => $data['product_title'] ?? "Product #$productId",
            'customer_id' => $customerId,
            'customer_name' => $name ?: 'Customer',
            'customer_email' => $email,
            'customer_phone' => $phone,
            'city' => $city,
            'rating' => $rating,
            'review_title' => $title,
            'review_text' => $text,
            'comment' => $text,
            'images_json' => is_array($data['images_json'] ?? null)
                ? json_encode($data['images_json'])
                : (string)($data['images_json'] ?? '[]'),
            'verified_buyer' => $verifiedBuyer,
            'status' => $status,
            'store_reply' => null,
            'store_replied_at' => null,
            'store_replied_by' => null,
            'moderated_by' => $isAdmin ? 'admin' : null,
            'moderated_at' => $isAdmin ? $now : null,
            'moderation_notes' => null,
            'flag_reason' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ];

        $revCols = self::getTableColumns($db, 'reviews');
        $candidateCols = [
            'product_id' => $record['product_id'],
            'customer_id' => $record['customer_id'],
            'customer_name' => $record['customer_name'],
            'customer_email' => $record['customer_email'],
            'customer_phone' => $record['customer_phone'],
            'city' => $record['city'],
            'rating' => $record['rating'],
            'review_title' => $record['review_title'],
            'review_text' => $record['review_text'],
            'comment' => $record['comment'],
            'images_json' => $record['images_json'],
            'verified_buyer' => $record['verified_buyer'],
            'status' => $record['status'],
            'moderated_by' => $record['moderated_by'],
            'moderated_at' => $record['moderated_at'],
            'created_at' => $now,
            'updated_at' => $now,
        ];

        $insertCols = [];
        $placeholders = [];
        $values = [];
        foreach ($candidateCols as $col => $val) {
            if (in_array($col, $revCols, true)) {
                $insertCols[] = "`$col`";
                $placeholders[] = '?';
                $values[] = $val;
            }
        }

        if (empty($insertCols)) {
            throw new Exception('Reviews schema is incompatible.');
        }

        $stmt = $db->prepare(
            'INSERT INTO reviews (' . implode(', ', $insertCols) . ') VALUES (' . implode(', ', $placeholders) . ')'
        );
        $stmt->execute($values);
        $record['id'] = (int)$db->lastInsertId();

        return $record;
    }

    /**
     * Log moderation event to review_audit_logs when the migrated table exists (no runtime DDL).
     */
    public static function logAudit(
        int $reviewId,
        string $action,
        string $performedBy = 'admin',
        string $details = '',
        ?string $ip = null,
        ?string $ua = null
    ): bool {
        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'review_audit_logs')) {
            return false;
        }

        $now = date('Y-m-d H:i:s');
        $ip = $ip ?? ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');
        $ua = $ua ?? ($_SERVER['HTTP_USER_AGENT'] ?? 'Console');

        try {
            $stmt = $db->prepare('
                INSERT INTO review_audit_logs (review_id, action, performed_by, ip_address, user_agent, details, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            ');
            $stmt->execute([$reviewId, $action, $performedBy, $ip, $ua, $details, $now]);
            return true;
        } catch (\Throwable $e) {
            error_log('ReviewManager::logAudit error: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Get review audit logs strictly from the database (returns [] if unavailable or empty).
     */
    public static function getAuditLogs(int $limit = 50, ?int $reviewId = null): array
    {
        $db = Database::getConnection();
        if ($db === null || Database::isMockMode() || !self::tableExists($db, 'review_audit_logs')) {
            return [];
        }

        try {
            $where = '';
            $params = [];
            if ($reviewId !== null && $reviewId > 0) {
                $where = 'WHERE a.review_id = ?';
                $params[] = $reviewId;
            }

            $limit = max(1, min(200, $limit));
            $hasReviews = self::tableExists($db, 'reviews');
            $hasProducts = self::tableExists($db, 'products');
            if ($hasReviews && $hasProducts) {
                $revCols = self::getTableColumns($db, 'reviews');
                $titleSel = in_array('review_title', $revCols, true) ? 'r.review_title' : "'' AS review_title";
                $sql = "SELECT a.*, r.customer_name, $titleSel, r.rating, p.title AS product_title
                        FROM review_audit_logs a
                        LEFT JOIN reviews r ON r.id = a.review_id
                        LEFT JOIN products p ON p.id = r.product_id
                        $where
                        ORDER BY a.id DESC
                        LIMIT $limit";
            } else {
                $sql = "SELECT a.* FROM review_audit_logs a $where ORDER BY a.id DESC LIMIT $limit";
            }

            $stmt = $db->prepare($sql);
            $stmt->execute($params);
            return $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
        } catch (\Throwable $e) {
            error_log('ReviewManager::getAuditLogs error: ' . $e->getMessage());
            return [];
        }
    }
}

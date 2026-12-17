<?php
declare(strict_types=1);

namespace DTBrand;

require_once __DIR__ . '/Database.php';

final class AdminIdentity
{
    private const MAX_SESSION_AGE = 28800;

    /** Resolve the current staff identity from the active account and session ledger. */
    public static function current(): ?array
    {
        if (session_status() !== PHP_SESSION_ACTIVE) {
            return null;
        }
        $id = (int)($_SESSION['admin_user']['id'] ?? 0);
        $issued = (int)($_SESSION['admin_auth_at'] ?? 0);
        if (($_SESSION['admin_logged_in'] ?? false) !== true || $id <= 0 ||
            $issued <= 0 || $issued > time() || time() - $issued >= self::MAX_SESSION_AGE) {
            return null;
        }
        $pdo = Database::getConnection();
        if ($pdo === null || Database::isMockMode()) {
            return null;
        }
        try {
            $stmt = $pdo->prepare(
                "SELECT u.id, u.name, u.email, u.role FROM users u
                 JOIN admin_roles r ON r.slug = u.role
                 JOIN admin_sessions s ON s.user_id = u.id
                 WHERE u.id = ? AND u.status = 'active' AND s.session_id = ?
                   AND s.status = 'active' LIMIT 1"
            );
            $stmt->execute([$id, session_id()]);
            $row = $stmt->fetch(\PDO::FETCH_ASSOC);
            return $row ?: null;
        } catch (\Throwable $e) {
            error_log('Admin identity lookup failed: ' . $e->getMessage());
            return null;
        }
    }

    public static function allows(string $module, string $action): bool
    {
        $identity = self::current();
        if ($identity === null) {
            return false;
        }
        if ($identity['role'] === 'super_admin') {
            return true;
        }
        try {
            $stmt = Database::getConnection()->prepare(
                'SELECT 1 FROM admin_role_permissions WHERE role_slug = ? AND module = ? AND action = ? LIMIT 1'
            );
            $stmt->execute([$identity['role'], $module, $action]);
            return (bool)$stmt->fetchColumn();
        } catch (\Throwable $e) {
            return false;
        }
    }
}

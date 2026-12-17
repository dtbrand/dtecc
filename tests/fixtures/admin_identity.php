<?php
declare(strict_types=1);

/** Install an authenticated staff identity into a disposable SQLite test fixture. */
function fixture_admin_identity(PDO $db): void
{
    if (empty($_SESSION['admin_logged_in']) || empty($_SESSION['admin_user']['id'])) {
        return;
    }
    $staff = $_SESSION['admin_user'];
    $db->exec("
        CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, password_hash TEXT, role TEXT, status TEXT);
        CREATE TABLE IF NOT EXISTS admin_roles (slug TEXT PRIMARY KEY, name TEXT);
        CREATE TABLE IF NOT EXISTS admin_sessions (session_id TEXT PRIMARY KEY, user_id INTEGER, status TEXT);
        CREATE TABLE IF NOT EXISTS admin_role_permissions (role_slug TEXT, module TEXT, action TEXT);
    ");
    $role = (string)($staff['role'] ?? 'admin');
    $db->prepare('INSERT OR REPLACE INTO users (id, name, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?)')
        ->execute([(int)$staff['id'], $staff['name'] ?? 'Test Staff', $staff['email'] ?? 'staff@example.invalid', 'fixture', $role, 'active']);
    $db->prepare('INSERT OR IGNORE INTO admin_roles (slug, name) VALUES (?, ?)')->execute([$role, $role]);
    $db->prepare("INSERT OR REPLACE INTO admin_sessions (session_id, user_id, status) VALUES (?, ?, 'active')")
        ->execute([session_id(), (int)$staff['id']]);
    $_SESSION['admin_auth_at'] = time();
}

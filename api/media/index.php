<?php
/**
 * api/media/index.php — Media Library Listing & Upload Endpoint
 * DT Brand's & Jai Hanuman Tex
 */

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
    require_once __DIR__ . '/../cors.php';
    cors_json();
    require_once __DIR__ . '/../_guard.php';
    dt_api_require_admin('list media');

    $files = [];
    $seen = [];
    $uploadDir = dirname(__DIR__, 2) . '/assets/images/uploads';
    if (is_dir($uploadDir)) {
        foreach (scandir($uploadDir) ?: [] as $fname) {
            if ($fname === '.' || $fname === '..' || str_starts_with($fname, '.')) {
                continue;
            }
            $full = $uploadDir . '/' . $fname;
            if (!is_file($full)) {
                continue;
            }
            $ext = strtolower(pathinfo($fname, PATHINFO_EXTENSION));
            if (!in_array($ext, ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'mp4', 'pdf'], true)) {
                continue;
            }
            $seen[$fname] = true;
            $files[] = [
                'file_key' => $fname,
                'filename' => $fname,
                'url' => '/assets/images/uploads/' . rawurlencode($fname),
                'public_url' => '/assets/images/uploads/' . rawurlencode($fname),
                'size_bytes' => @filesize($full) ?: 0,
                'mime_type' => $ext === 'mp4' ? 'video/mp4' : ($ext === 'pdf' ? 'application/pdf' : 'image/' . ($ext === 'jpg' ? 'jpeg' : $ext)),
                'updated_at' => date('Y-m-d H:i:s', @filemtime($full) ?: time()),
            ];
        }
    }

    try {
        require_once __DIR__ . '/../../src/Database.php';
        $pdo = \DTBrand\Database::getConnection();
        if ($pdo !== null && !\DTBrand\Database::isMockMode()) {
            $driver = strtolower((string)$pdo->getAttribute(\PDO::ATTR_DRIVER_NAME));
            $hasTable = $driver === 'sqlite'
                ? (int)$pdo->query("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='media_files'")->fetchColumn() > 0
                : (int)$pdo->query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='media_files'")->fetchColumn() > 0;
            if ($hasTable) {
                $rows = $pdo->query("SELECT * FROM media_files ORDER BY id DESC LIMIT 200")->fetchAll(\PDO::FETCH_ASSOC);
                foreach ($rows ?: [] as $r) {
                    $name = (string)($r['filename'] ?? $r['file_key'] ?? '');
                    if ($name !== '' && isset($seen[$name])) {
                        continue;
                    }
                    $files[] = $r;
                }
            }
        }
    } catch (\Throwable $e) {
        // Keep disk-scanned files available if optional media_files table is unavailable
    }

    usort($files, static function (array $a, array $b): int {
        $ta = strtotime((string)($a['updated_at'] ?? $a['created_at'] ?? '')) ?: (int)($a['id'] ?? 0);
        $tb = strtotime((string)($b['updated_at'] ?? $b['created_at'] ?? '')) ?: (int)($b['id'] ?? 0);
        return $tb <=> $ta;
    });

    echo json_encode(['success' => true, 'files' => $files], JSON_UNESCAPED_SLASHES);
    exit;
}

require_once __DIR__ . '/../upload.php';

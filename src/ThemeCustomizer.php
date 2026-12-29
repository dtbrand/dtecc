<?php
declare(strict_types=1);

namespace DTBrand;

require_once __DIR__ . '/Database.php';
require_once __DIR__ . '/AuditManager.php';

use PDO;

/**
 * ThemeCustomizer — Schema-Validated Storefront & Admin Customizer + Asset Scanner
 * DT Brand's & Jai Hanuman Tex (U7 / CUSTOM-01 & PERF-01)
 */
class ThemeCustomizer
{
    private static ?self $instance = null;
    private static bool $publicHeadTagEmitted = false;
    private ?PDO $pdo = null;

    public const DEFAULT_TOKENS = [
        'primary' => '#8A681F',
        'accent' => '#D4AF37',
        'obsidian' => '#181512',
        'cream' => '#FAF5E8',
        'ink' => '#111827',
        'muted' => '#64748B',
        'radius_px' => 10,
        'font_body' => 'Inter',
        'font_heading' => 'Cinzel',
    ];

    public const DEFAULT_SECTIONS = [
        'hero',
        'categories',
        'bestsellers',
        'full_sets',
        'collections',
        'trust_pillars',
    ];

    public const DEFAULT_SHELL = [
        'announcement_bar' => 'Free Pan-India Shipping on Retail Orders Above ₹1,999 — Direct Surat Loom Rates',
        'show_ai_help' => true,
        'compact_mobile_nav' => true,
    ];

    private const ALLOWED_FONTS_BODY = ['Inter', 'Plus Jakarta Sans', 'Roboto', 'system-ui'];
    private const ALLOWED_FONTS_HEADING = ['Cinzel', 'Playfair Display', 'Plus Jakarta Sans', 'Inter'];
    private const ALLOWED_SECTIONS = ['hero', 'categories', 'bestsellers', 'full_sets', 'collections', 'trust_pillars', 'announcements'];

    private function __construct(?PDO $pdo = null)
    {
        $this->pdo = $pdo ?? Database::getConnection();
    }

    public static function getInstance(?PDO $pdo = null): self
    {
        if (self::$instance === null || $pdo !== null) {
            self::$instance = new self($pdo);
        }
        return self::$instance;
    }

    public static function resetInstance(): void
    {
        self::$instance = null;
    }

    private function dbReady(): bool
    {
        return $this->pdo !== null && !Database::isMockMode();
    }

    private function tableExists(string $table): bool
    {
        if (!$this->dbReady()) {
            return false;
        }
        try {
            $drv = strtolower((string)$this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME));
            if ($drv === 'sqlite') {
                $st = $this->pdo->prepare("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?");
                $st->execute([$table]);
                return (int)$st->fetchColumn() > 0;
            }
            $st = $this->pdo->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?');
            $st->execute([$table]);
            return (int)$st->fetchColumn() > 0;
        } catch (\Throwable $e) {
            return false;
        }
    }

    public static function sanitizeTokens(array $raw): array
    {
        $out = self::DEFAULT_TOKENS;
        foreach (['primary', 'accent', 'obsidian', 'cream', 'ink', 'muted'] as $colorKey) {
            $cand = strtoupper(trim((string)($raw[$colorKey] ?? '')));
            if (preg_match('/^#[0-9A-F]{6}$/', $cand)) {
                $out[$colorKey] = $cand;
            }
        }
        if (isset($raw['radius_px'])) {
            $out['radius_px'] = max(0, min(24, (int)$raw['radius_px']));
        }
        if (!empty($raw['font_body']) && in_array((string)$raw['font_body'], self::ALLOWED_FONTS_BODY, true)) {
            $out['font_body'] = (string)$raw['font_body'];
        }
        if (!empty($raw['font_heading']) && in_array((string)$raw['font_heading'], self::ALLOWED_FONTS_HEADING, true)) {
            $out['font_heading'] = (string)$raw['font_heading'];
        }
        return $out;
    }

    public static function sanitizeSections(array $raw): array
    {
        $clean = [];
        foreach ($raw as $s) {
            $k = strtolower(trim((string)$s));
            if (in_array($k, self::ALLOWED_SECTIONS, true) && !in_array($k, $clean, true)) {
                $clean[] = $k;
            }
        }
        return !empty($clean) ? $clean : self::DEFAULT_SECTIONS;
    }

    public static function sanitizeShellConfig(array $raw): array
    {
        $out = self::DEFAULT_SHELL;
        if (isset($raw['announcement_bar'])) {
            $out['announcement_bar'] = mb_substr(trim(strip_tags((string)$raw['announcement_bar'])), 0, 220);
        }
        if (array_key_exists('show_ai_help', $raw)) {
            $out['show_ai_help'] = !empty($raw['show_ai_help']);
        }
        if (array_key_exists('compact_mobile_nav', $raw)) {
            $out['compact_mobile_nav'] = !empty($raw['compact_mobile_nav']);
        }
        return $out;
    }

    /**
     * Strip executable HTML/JS/CSS-expression vectors and arbitrary external URLs/at-rules.
     */
    public static function sanitizeCustomCss(string $css): string
    {
        $s = str_replace("\0", '', $css);
        $s = preg_replace('/<\/?\s*style\b[^>]*>/i', '', $s) ?? '';
        $s = preg_replace('/<\/?\s*script\b[^>]*>[\s\S]*?<\/\s*script\s*>/i', '', $s) ?? '';
        $s = strip_tags($s);
        // Remove comments that could split dangerous keywords, then strip CSS escape obfuscations for control chars
        $s = preg_replace('/\/\*[\s\S]*?\*\//', '', $s) ?? '';
        $s = preg_replace('/@(?:import|font-face|charset|namespace)\b[^;]*(?:;|$)/i', '/*blocked*/', $s) ?? '';
        $s = preg_replace('/(?:expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding\s*:)/i', '/*blocked*/', $s) ?? '';
        // Only allow local relative /assets/... image URLs; block arbitrary external URLs & data: URIs
        $s = preg_replace_callback(
            '/url\s*\(\s*([^)]*)\s*\)/i',
            static function (array $m): string {
                $inner = trim($m[1], " \t\n\r\"'");
                if (preg_match('/^\/assets\/[a-zA-Z0-9._\-\/]+$/', $inner) && !str_contains($inner, '..')) {
                    return "url('{$inner}')";
                }
                return '/*blocked-url*/';
            },
            $s
        ) ?? '';
        return mb_substr(trim($s), 0, 8000);
    }

    private function hydrateVersionRow(array $row): array
    {
        $row['id'] = (int)($row['id'] ?? 0);
        $tokens = json_decode((string)($row['tokens_json'] ?? '{}'), true);
        $sections = json_decode((string)($row['sections_json'] ?? '[]'), true);
        $shell = json_decode((string)($row['shell_config_json'] ?? '{}'), true);
        $row['tokens'] = self::sanitizeTokens(is_array($tokens) ? $tokens : []);
        $row['sections'] = self::sanitizeSections(is_array($sections) ? $sections : []);
        $row['shell_config'] = self::sanitizeShellConfig(is_array($shell) ? $shell : []);
        $row['custom_css'] = self::sanitizeCustomCss((string)($row['custom_css'] ?? ''));
        unset($row['tokens_json'], $row['sections_json'], $row['shell_config_json'], $row['preview_token_hash']);
        return $row;
    }

    public function getActiveTheme(?string $previewToken = null, bool $isAdminCaller = false): array
    {
        $fallback = [
            'id' => 0,
            'version_code' => 'default-baseline',
            'name' => 'Heritage Gold Sovereign (Default)',
            'status' => 'static_fallback',
            'source_state' => 'EMPTY',
            'is_persisted' => false,
            'tokens' => self::DEFAULT_TOKENS,
            'sections' => self::DEFAULT_SECTIONS,
            'shell_config' => self::DEFAULT_SHELL,
            'custom_css' => '',
            'is_preview' => false,
        ];

        if (!$this->dbReady() || !$this->tableExists('theme_versions')) {
            $fallback['source_state'] = 'UNAVAILABLE';
            return $fallback;
        }

        if ($isAdminCaller && $previewToken !== null && trim($previewToken) !== '') {
            $hash = hash('sha256', trim($previewToken));
            $pst = $this->pdo->prepare("SELECT * FROM theme_versions WHERE preview_token_hash = ? AND status = 'draft' LIMIT 1");
            $pst->execute([$hash]);
            $prow = $pst->fetch(PDO::FETCH_ASSOC);
            if ($prow) {
                $res = $this->hydrateVersionRow($prow);
                $res['is_preview'] = true;
                $res['source_state'] = 'REAL_DATA';
                $res['is_persisted'] = true;
                return $res;
            }
        }

        $st = $this->pdo->query("SELECT * FROM theme_versions WHERE status = 'published' ORDER BY id DESC LIMIT 1");
        $row = $st ? $st->fetch(PDO::FETCH_ASSOC) : false;
        if (!$row) {
            return $fallback;
        }
        $res = $this->hydrateVersionRow($row);
        $res['is_preview'] = false;
        $res['source_state'] = 'REAL_DATA';
        $res['is_persisted'] = true;
        return $res;
    }

    public function listVersions(): array
    {
        if (!$this->dbReady() || !$this->tableExists('theme_versions')) {
            return [];
        }
        $rows = $this->pdo->query('SELECT * FROM theme_versions ORDER BY id DESC LIMIT 30')->fetchAll(PDO::FETCH_ASSOC) ?: [];
        return array_map(fn ($r) => $this->hydrateVersionRow($r), $rows);
    }

    public function hasThemeStorage(): bool
    {
        return $this->dbReady() && $this->tableExists('theme_versions');
    }

    public function saveDraft(array $input, int $adminId, ?string $expectedUpdatedAt = null): array
    {
        if (!$this->dbReady() || !$this->tableExists('theme_versions')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'theme_versions table unavailable.'];
        }
        $id = (int)($input['id'] ?? 0);
        $name = trim(strip_tags((string)($input['name'] ?? 'Custom Draft Theme'))) ?: 'Custom Draft Theme';
        $tokens = self::sanitizeTokens(is_array($input['tokens'] ?? null) ? $input['tokens'] : []);
        $sections = self::sanitizeSections(is_array($input['sections'] ?? null) ? $input['sections'] : []);
        $shell = self::sanitizeShellConfig(is_array($input['shell_config'] ?? null) ? $input['shell_config'] : []);
        $css = self::sanitizeCustomCss((string)($input['custom_css'] ?? ''));
        $now = date('Y-m-d H:i:s');

        if ($id > 0) {
            $chk = $this->pdo->prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1');
            $chk->execute([$id]);
            $existing = $chk->fetch(PDO::FETCH_ASSOC);
            if ($existing) {
                if ($expectedUpdatedAt !== null && $expectedUpdatedAt !== '' && (string)($existing['updated_at'] ?? '') !== $expectedUpdatedAt) {
                    return ['success' => false, 'status_code' => 409, 'error' => 'stale_version_conflict', 'message' => 'Theme version changed since loaded. Reload before saving.', 'current_updated_at' => $existing['updated_at']];
                }
                if (($existing['status'] ?? '') === 'draft') {
                    $this->pdo->prepare('UPDATE theme_versions SET name=?, tokens_json=?, sections_json=?, shell_config_json=?, custom_css=?, updated_at=? WHERE id=?')
                        ->execute([$name, json_encode($tokens), json_encode($sections), json_encode($shell), $css, $now, $id]);
                    $chk->execute([$id]);
                    return ['success' => true, 'version' => $this->hydrateVersionRow($chk->fetch(PDO::FETCH_ASSOC)), 'message' => 'Draft updated cleanly.'];
                }
            }
        }

        $code = 'v-' . date('Ymd-His') . '-' . bin2hex(random_bytes(2));
        $this->pdo->prepare("INSERT INTO theme_versions (version_code, name, status, tokens_json, sections_json, shell_config_json, custom_css, created_by, created_at, updated_at) VALUES (?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?)")
            ->execute([$code, $name, json_encode($tokens), json_encode($sections), json_encode($shell), $css, $adminId, $now, $now]);
        $newId = (int)$this->pdo->lastInsertId();
        $row = $this->pdo->query("SELECT * FROM theme_versions WHERE id = {$newId}")->fetch(PDO::FETCH_ASSOC);
        return ['success' => true, 'version' => $this->hydrateVersionRow($row ?: []), 'message' => "Created draft {$code}."];
    }

    public function issuePreviewToken(int $versionId): array
    {
        if (!$this->dbReady() || !$this->tableExists('theme_versions')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'Database unavailable.'];
        }
        $chk = $this->pdo->prepare("SELECT id, status FROM theme_versions WHERE id = ? AND status = 'draft' LIMIT 1");
        $chk->execute([$versionId]);
        if (!$chk->fetchColumn()) {
            return ['success' => false, 'status_code' => 404, 'message' => 'Draft version not found.'];
        }
        $plain = 'prev_' . bin2hex(random_bytes(16));
        $this->pdo->prepare('UPDATE theme_versions SET preview_token_hash = ? WHERE id = ?')->execute([hash('sha256', $plain), $versionId]);
        return ['success' => true, 'preview_token' => $plain, 'preview_url' => '/?theme_preview=' . urlencode($plain)];
    }

    public function publishVersion(int $versionId, int $adminId): array
    {
        if (!$this->dbReady() || !$this->tableExists('theme_versions')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'Database unavailable.'];
        }
        $st = $this->pdo->prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1');
        $st->execute([$versionId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return ['success' => false, 'status_code' => 404, 'message' => 'Theme version not found.'];
        }

        $now = date('Y-m-d H:i:s');
        $this->pdo->beginTransaction();
        try {
            $this->pdo->exec("UPDATE theme_versions SET status = 'archived' WHERE status = 'published'");
            $this->pdo->prepare("UPDATE theme_versions SET status = 'published', published_by = ?, published_at = ?, updated_at = ? WHERE id = ?")
                ->execute([$adminId, $now, $now, $versionId]);
            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            return ['success' => false, 'status_code' => 500, 'message' => 'Publish failed: ' . $e->getMessage()];
        }

        try {
            AuditManager::getInstance()->log([
                'category' => 'cms',
                'action' => 'publish_theme',
                'entity_type' => 'theme_versions',
                'entity_id' => (string)$row['version_code'],
                'admin_id' => $adminId,
                'status' => 'success',
            ]);
        } catch (\Throwable $e) {
        }

        $st->execute([$versionId]);
        return ['success' => true, 'version' => $this->hydrateVersionRow($st->fetch(PDO::FETCH_ASSOC)), 'message' => "Published theme {$row['version_code']} live."];
    }

    public function rollbackVersion(int $versionId, int $adminId): array
    {
        return $this->publishVersion($versionId, $adminId);
    }

    public function exportBundle(int $versionId): array
    {
        if (!$this->dbReady() || !$this->tableExists('theme_versions')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'Database unavailable.'];
        }
        $st = $this->pdo->prepare('SELECT * FROM theme_versions WHERE id = ? LIMIT 1');
        $st->execute([$versionId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return ['success' => false, 'status_code' => 404, 'message' => 'Theme version not found.'];
        }
        $hydrated = $this->hydrateVersionRow($row);
        return [
            'success' => true,
            'schema_version' => 'dt_theme_v1',
            'bundle' => [
                'name' => $hydrated['name'],
                'tokens' => $hydrated['tokens'],
                'sections' => $hydrated['sections'],
                'shell_config' => $hydrated['shell_config'],
                'custom_css' => $hydrated['custom_css'],
            ],
        ];
    }

    public function importBundle(array $bundle, int $adminId, bool $dryRun = true): array
    {
        if (!isset($bundle['tokens']) || !is_array($bundle['tokens'])) {
            return ['success' => false, 'status_code' => 422, 'message' => 'Invalid theme bundle: tokens object is required.'];
        }
        $cleanTokens = self::sanitizeTokens($bundle['tokens']);
        $cleanSections = self::sanitizeSections(is_array($bundle['sections'] ?? null) ? $bundle['sections'] : []);
        $cleanShell = self::sanitizeShellConfig(is_array($bundle['shell_config'] ?? null) ? $bundle['shell_config'] : []);
        $cleanCss = self::sanitizeCustomCss((string)($bundle['custom_css'] ?? ''));

        if ($dryRun) {
            return [
                'success' => true,
                'dry_run' => true,
                'validated_preview' => [
                    'name' => trim(strip_tags((string)($bundle['name'] ?? 'Imported Theme'))) ?: 'Imported Theme',
                    'tokens' => $cleanTokens,
                    'sections' => $cleanSections,
                    'shell_config' => $cleanShell,
                    'custom_css_bytes' => strlen($cleanCss),
                ],
                'message' => 'Bundle schema validated cleanly (dry-run; no DB rows created).',
            ];
        }

        return $this->saveDraft([
            'name' => (string)($bundle['name'] ?? 'Imported Theme'),
            'tokens' => $cleanTokens,
            'sections' => $cleanSections,
            'shell_config' => $cleanShell,
            'custom_css' => $cleanCss,
        ], $adminId);
    }

    public function getDashboardConfig(int $adminId, string $roleName = 'super_admin'): array
    {
        $defaultLayout = ['kpi_ribbon', 'sales_analytics', 'store_performance', 'recent_orders', 'low_stock_radar', 'system_health'];
        if (!$this->dbReady() || !$this->tableExists('user_dashboard_config')) {
            return ['layout' => $defaultLayout, 'saved_views' => []];
        }
        $st = $this->pdo->prepare('SELECT * FROM user_dashboard_config WHERE admin_id = ? AND role_name = ? LIMIT 1');
        $st->execute([$adminId, $roleName]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            return ['layout' => $defaultLayout, 'saved_views' => []];
        }
        $layout = json_decode((string)($row['layout_json'] ?? '[]'), true);
        $views = json_decode((string)($row['saved_views_json'] ?? '{}'), true);
        return [
            'layout' => is_array($layout) && !empty($layout) ? $layout : $defaultLayout,
            'saved_views' => is_array($views) ? $views : [],
            'updated_at' => $row['updated_at'] ?? '',
        ];
    }

    public function saveDashboardConfig(int $adminId, string $roleName, array $layout, array $savedViews = []): array
    {
        if (!$this->dbReady() || !$this->tableExists('user_dashboard_config')) {
            return ['success' => false, 'status_code' => 503, 'message' => 'user_dashboard_config table unavailable.'];
        }
        $allowedWidgets = ['kpi_ribbon', 'sales_analytics', 'store_performance', 'recent_orders', 'low_stock_radar', 'system_health'];
        $cleanLayout = array_values(array_unique(array_filter(array_map('strval', $layout), static fn ($w) => in_array($w, $allowedWidgets, true))));
        if (empty($cleanLayout)) {
            $cleanLayout = $allowedWidgets;
        }
        $now = date('Y-m-d H:i:s');
        $st = $this->pdo->prepare('SELECT id FROM user_dashboard_config WHERE admin_id = ? AND role_name = ? LIMIT 1');
        $st->execute([$adminId, $roleName]);
        $ex = $st->fetchColumn();
        if ($ex) {
            $this->pdo->prepare('UPDATE user_dashboard_config SET layout_json=?, saved_views_json=?, updated_at=? WHERE id=?')
                ->execute([json_encode($cleanLayout), json_encode($savedViews), $now, (int)$ex]);
        } else {
            $this->pdo->prepare('INSERT INTO user_dashboard_config (admin_id, role_name, layout_json, saved_views_json, updated_at) VALUES (?, ?, ?, ?, ?)')
                ->execute([$adminId, $roleName, json_encode($cleanLayout), json_encode($savedViews), $now]);
        }
        return ['success' => true, 'layout' => $cleanLayout, 'message' => 'Dashboard widget layout saved.'];
    }

    /**
     * Read-only asset & performance scanner (PERF-01).
     */
    public function scanAssetsHealth(): array
    {
        $root = realpath(__DIR__ . '/..') ?: (__DIR__ . '/..');
        $pages = ['index.php', 'shop.php', 'product.php', 'account.php', 'checkout.php', 'admin/index.php'];
        $brokenRefs = [];
        $checkedRefs = 0;

        foreach ($pages as $rel) {
            $fp = $root . '/' . $rel;
            if (!is_file($fp)) {
                continue;
            }
            $txt = (string)file_get_contents($fp);
            if (preg_match_all('/(?:src|href)=["\'](\/assets\/[^"\'?#]+)/i', $txt, $m)) {
                foreach (array_unique($m[1]) as $assetPath) {
                    $checkedRefs++;
                    if (!is_file($root . $assetPath)) {
                        $brokenRefs[] = ['page' => $rel, 'asset' => $assetPath];
                    }
                }
            }
        }

        $oversizedAssets = [];
        $totalAssets = 0;
        $assetRoot = $root . '/assets';
        if (is_dir($assetRoot)) {
            $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($assetRoot, \FilesystemIterator::SKIP_DOTS));
            foreach ($it as $fileInfo) {
                if (!$fileInfo->isFile()) {
                    continue;
                }
                $totalAssets++;
                $size = $fileInfo->getSize();
                $ext = strtolower($fileInfo->getExtension());
                if (in_array($ext, ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif'], true) && $size > 512000) {
                    $relPath = str_replace('\\', '/', substr($fileInfo->getPathname(), strlen($root)));
                    $oversizedAssets[] = ['path' => $relPath, 'size_kb' => round($size / 1024, 1)];
                }
            }
        }

        return [
            'success' => true,
            'checked_refs' => $checkedRefs,
            'broken_refs' => $brokenRefs,
            'total_assets_scanned' => $totalAssets,
            'oversized_images' => array_slice($oversizedAssets, 0, 25),
            'scanned_at' => date('Y-m-d H:i:s'),
        ];
    }

    public static function resetPublicHeadTagFlag(): void
    {
        self::$publicHeadTagEmitted = false;
    }

    public static function renderActivePublicHeadTag(bool $force = false): string
    {
        if (self::$publicHeadTagEmitted && !$force) {
            return '';
        }
        self::$publicHeadTagEmitted = true;
        try {
            $isAdmPreview = !empty($_SESSION['admin_logged_in']) || !empty($_SESSION['admin_user']['id']);
            $previewTok = isset($_GET['theme_preview']) ? (string)$_GET['theme_preview'] : null;
            return self::getInstance()->renderPublicCssTag($previewTok, $isAdmPreview);
        } catch (\Throwable $e) {
            return '';
        }
    }

    public function renderPublicCssTag(?string $previewToken = null, bool $isAdmin = false): string
    {
        $theme = $this->getActiveTheme($previewToken, $isAdmin);
        $t = $theme['tokens'] ?? self::DEFAULT_TOKENS;
        $shell = is_array($theme['shell_config'] ?? null) ? $theme['shell_config'] : self::DEFAULT_SHELL;
        $showAiHelp = !array_key_exists('show_ai_help', $shell) || !empty($shell['show_ai_help']);
        $css = sprintf(
            ":root { --dt-primary: %s; --dt-accent: %s; --dt-obsidian: %s; --dt-cream: %s; --dt-ink: %s; --dt-muted: %s; --dt-radius: %dpx; --dt-font-body: '%s', sans-serif; --dt-font-heading: '%s', serif; }",
            $t['primary'],
            $t['accent'],
            $t['obsidian'],
            $t['cream'],
            $t['ink'],
            $t['muted'],
            (int)$t['radius_px'],
            addslashes((string)$t['font_body']),
            addslashes((string)$t['font_heading'])
        );
        if (!empty($theme['custom_css'])) {
            $css .= "\n" . $theme['custom_css'];
        }
        if (!$showAiHelp) {
            $css .= "\nhtml body .dt-ai-launcher, html body #dtAiHelpDrawer { display: none !important; }";
        }
        return '<style id="dtCustomizerThemeTokens"' . ($showAiHelp ? '' : ' data-dt-ai-help-disabled="true"') . '>' . $css . '</style>';
    }
}

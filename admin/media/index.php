<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * admin/media/index.php — DT Brand's Luxury Media Studio & Asset Library
 * DT Brand's & Jai Hanuman Tex
 */
$page_title = "Media Library & Studio";
$active_nav = "media";

$assetsRoot = __DIR__ . '/../../assets/images';
$uploadsDir = $assetsRoot . '/uploads';
$initialItems = [];
$seenKeys = [];

$scanFolder = function (string $dir, string $urlPrefix, string $source) use (&$initialItems, &$seenKeys): void {
    if (!is_dir($dir)) return;
    $allowed = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'svg', 'mp4', 'webm', 'mov', 'pdf'];
    foreach (scandir($dir) ?: [] as $f) {
        if ($f === '.' || $f === '..' || str_starts_with($f, '.')) continue;
        $full = $dir . '/' . $f;
        if (!is_file($full)) continue;
        $ext = strtolower((string)pathinfo($f, PATHINFO_EXTENSION));
        if (!in_array($ext, $allowed, true)) continue;
        $dedup = $source . ':' . $f;
        if (isset($seenKeys[$dedup])) continue;
        $seenKeys[$dedup] = true;
        $mtime = (int)(@filemtime($full) ?: 0);
        $size = (int)(@filesize($full) ?: 0);
        $isVideo = in_array($ext, ['mp4', 'webm', 'mov'], true);
        $initialItems[] = [
            'file_key' => $source === 'upload' ? $f : $f,
            'name' => $f,
            'url' => $urlPrefix . rawurlencode($f),
            'size' => $size,
            'ext' => $ext,
            'kind' => $isVideo ? 'video' : ($ext === 'pdf' ? 'file' : 'image'),
            'source' => $source,
            'mtime' => $mtime,
            'updated_at' => $mtime > 0 ? date('c', $mtime) : '',
            'deletable' => $source === 'upload',
        ];
    }
};

$scanFolder($uploadsDir, '/assets/images/uploads/', 'upload');
$scanFolder($assetsRoot, '/assets/images/', 'library');

// Sort strictly latest first
usort($initialItems, static function (array $a, array $b): int {
    return ($b['mtime'] <=> $a['mtime']) ?: strcmp($a['name'], $b['name']);
});

$totalBytes = 0;
$uploadCount = 0;
$videoCount = 0;
foreach ($initialItems as $it) {
    $totalBytes += (int)$it['size'];
    if ($it['source'] === 'upload') $uploadCount++;
    if ($it['kind'] === 'video') $videoCount++;
}
$totalAssetsCount = count($initialItems);
$storageFormatted = $totalBytes >= 1048576
    ? number_format($totalBytes / 1048576, 2) . ' MB'
    : number_format($totalBytes / 1024, 1) . ' KB';
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Media Library &amp; Studio — DT Brand's Admin</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?php echo time(); ?>">
    <style>
        .ml-shell { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
        .ml-upload-zone {
            position: relative;
            border: 2px dashed rgba(212, 175, 55, 0.72);
            border-radius: 16px;
            background: linear-gradient(135deg, #181512 0%, #241e18 55%, #2f261b 100%);
            color: #faf5e8;
            padding: 20px 22px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 14px;
            cursor: pointer;
            transition: transform 0.16s ease, box-shadow 0.2s ease, border-color 0.2s ease;
            box-shadow: 0 10px 28px rgba(24, 21, 18, 0.16);
        }
        .ml-upload-zone:hover, .ml-upload-zone.is-drag {
            border-color: #f0d77b;
            transform: translateY(-1px);
            box-shadow: 0 14px 32px rgba(184, 134, 11, 0.24);
        }
        .ml-upload-left { display: flex; align-items: center; gap: 14px; min-width: 0; flex: 1 1 260px; }
        .ml-upload-icon {
            width: 48px; height: 48px; border-radius: 12px; flex-shrink: 0;
            background: linear-gradient(135deg, #b8860b 0%, #d4af37 55%, #f0d77b 100%);
            color: #181512; display: flex; align-items: center; justify-content: center;
            box-shadow: 0 4px 14px rgba(212, 175, 55, 0.35);
        }
        .ml-upload-title { font-size: 1rem; font-weight: 800; color: #fffdf7; letter-spacing: -0.01em; margin: 0 0 3px; }
        .ml-upload-sub { font-size: 0.77rem; color: #d6ccba; margin: 0; line-height: 1.4; }
        .ml-upload-queue { display: flex; flex-direction: column; gap: 8px; }
        .ml-queue-item {
            display: flex; flex-direction: column; gap: 6px;
            padding: 10px 14px; border-radius: 10px; font-size: 0.8rem; font-weight: 600;
            background: #fffdf7; border: 1px solid #e6d7ae; color: #181512;
        }
        .ml-queue-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
        .ml-queue-meta { font-size: 0.71rem; color: #705114; font-weight: 700; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .ml-queue-bar {
            width: 100%; height: 6px; border-radius: 999px; background: #efe6cd; overflow: hidden;
        }
        .ml-queue-bar > span {
            display: block; height: 100%; width: 0%; border-radius: 999px;
            background: linear-gradient(90deg, #b8860b 0%, #e6ca65 55%, #16a34a 100%);
            transition: width 0.2s ease;
        }
        .ml-queue-item.ok { background: #f0fdf4; border-color: #86efac; color: #166534; }
        .ml-queue-item.ok .ml-queue-bar > span { width: 100% !important; background: #16a34a; }
        .ml-queue-item.err { background: #fef2f2; border-color: #fca5a5; color: #991b1b; }
        .ml-queue-badge {
            display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 999px;
            font-size: 0.65rem; font-weight: 800; letter-spacing: 0.03em; text-transform: uppercase;
            background: #181512; color: #f6e3a2;
        }

        .ml-toolbar {
            display: flex; flex-direction: column; gap: 12px;
            background: #ffffff; border: 1px solid #e8e2d5; border-radius: 14px; padding: 14px 16px;
            box-shadow: 0 2px 10px rgba(24, 21, 18, 0.04);
        }
        .ml-toolbar-top { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; }
        .ml-search-wrap { position: relative; flex: 1 1 240px; min-width: min(100%, 200px); }
        .ml-search-wrap svg { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: #8a681f; pointer-events: none; }
        .ml-search {
            width: 100%; height: 38px; box-sizing: border-box;
            border: 1.5px solid #e2dac8; border-radius: 10px; padding: 0 12px 0 36px;
            font-size: 0.83rem; font-weight: 600; color: #181512; background: #fcfbf8;
        }
        .ml-search:focus { outline: none; border-color: #d4af37; background: #ffffff; box-shadow: 0 0 0 3px rgba(212, 175, 55, 0.14); }
        .ml-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .ml-select {
            height: 38px; border: 1.5px solid #e2dac8; border-radius: 10px; padding: 0 10px;
            font-size: 0.8rem; font-weight: 700; color: #181512; background: #fcfbf8; cursor: pointer;
        }
        .ml-view-toggle { display: inline-flex; border: 1.5px solid #e2dac8; border-radius: 10px; overflow: hidden; background: #fcfbf8; }
        .ml-view-btn {
            height: 35px; padding: 0 10px; border: none; background: transparent; color: #64748b;
            cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
        }
        .ml-view-btn.active { background: #181512; color: #f0d77b; }

        .ml-pills { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
        .ml-pill {
            display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px;
            border-radius: 999px; border: 1px solid #e5dfd0; background: #faf8f4;
            color: #4b463e; font-size: 0.76rem; font-weight: 700; cursor: pointer; transition: all 0.15s ease;
        }
        .ml-pill:hover { border-color: #d4af37; color: #705114; }
        .ml-pill.active {
            background: linear-gradient(135deg, #181512 0%, #2c2419 100%);
            border-color: #b8860b; color: #f6e3a2;
        }
        .ml-pill-count {
            font-size: 0.68rem; font-weight: 800; padding: 1px 6px; border-radius: 999px;
            background: rgba(138, 104, 31, 0.12); color: #705114;
        }
        .ml-pill.active .ml-pill-count { background: rgba(240, 215, 123, 0.2); color: #f6e3a2; }

        .ml-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(min(100%, 205px), 1fr));
            gap: 14px;
        }
        .ml-card {
            background: #ffffff; border: 1.5px solid #ebe5d8; border-radius: 14px; overflow: hidden;
            display: flex; flex-direction: column; transition: transform 0.18s ease, box-shadow 0.2s ease, border-color 0.2s ease;
            box-shadow: 0 2px 8px rgba(24, 21, 18, 0.04); min-width: 0;
        }
        .ml-card:hover { transform: translateY(-3px); border-color: #d4af37; box-shadow: 0 12px 26px rgba(138, 104, 31, 0.14); }
        .ml-card.is-fresh { border-color: #16a34a; box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.16); }
        .ml-thumb {
            position: relative; width: 100%; aspect-ratio: 4 / 3; background: #181512; overflow: hidden; cursor: pointer;
        }
        .ml-thumb img, .ml-thumb video {
            width: 100%; height: 100%; object-fit: cover; object-position: top center; display: block;
            transition: transform 0.28s ease;
        }
        .ml-card:hover .ml-thumb img { transform: scale(1.04); }
        .ml-badges-top {
            position: absolute; top: 8px; left: 8px; right: 8px;
            display: flex; justify-content: space-between; align-items: center; gap: 6px; pointer-events: none;
        }
        .ml-tag {
            font-size: 0.62rem; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase;
            padding: 3px 7px; border-radius: 6px; backdrop-filter: blur(6px);
        }
        .ml-tag.ext { background: rgba(24, 21, 18, 0.78); color: #f6e3a2; border: 1px solid rgba(212, 175, 55, 0.45); }
        .ml-tag.new { background: #16a34a; color: #ffffff; }
        .ml-tag.src { background: rgba(255, 255, 255, 0.9); color: #705114; }
        .ml-body { padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 7px; flex: 1; }
        .ml-name {
            font-size: 0.8rem; font-weight: 800; color: #181512;
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .ml-meta { font-size: 0.69rem; color: #64748b; font-weight: 600; display: flex; justify-content: space-between; gap: 6px; }
        .ml-link-row {
            display: flex; align-items: center; gap: 4px; background: #faf8f4; border: 1px solid #e7e0d2;
            border-radius: 7px; padding: 4px 6px;
        }
        .ml-link-input {
            border: none; background: transparent; font-size: 0.68rem; font-family: ui-monospace, SFMono-Regular, monospace;
            color: #475569; width: 100%; min-width: 0; outline: none;
        }
        .ml-actions { display: flex; gap: 6px; margin-top: auto; flex-wrap: wrap; }
        .ml-btn {
            flex: 1 1 auto; height: 29px; padding: 0 8px; border-radius: 7px; font-size: 0.71rem; font-weight: 700;
            display: inline-flex; align-items: center; justify-content: center; gap: 4px;
            cursor: pointer; text-decoration: none; border: 1px solid transparent; transition: all 0.14s ease;
        }
        .ml-btn.copy { background: #faf5e8; border-color: #d4af37; color: #705114; }
        .ml-btn.copy:hover { background: #d4af37; color: #181512; }
        .ml-btn.view { background: #181512; color: #f6e3a2; }
        .ml-btn.view:hover { background: #2c2419; }
        .ml-btn.del { background: #fef2f2; border-color: #fecaca; color: #b91c1c; flex: 0 0 auto; padding: 0 8px; }
        .ml-btn.del:hover { background: #dc2626; color: #ffffff; border-color: #dc2626; }

        .ml-list { display: flex; flex-direction: column; gap: 8px; }
        .ml-list .ml-card { flex-direction: row; align-items: center; padding: 8px 12px; gap: 12px; }
        .ml-list .ml-thumb { width: 76px; height: 56px; aspect-ratio: auto; border-radius: 8px; flex-shrink: 0; }
        .ml-list .ml-badges-top { display: none; }
        .ml-list .ml-body { padding: 0; flex-direction: row; align-items: center; flex-wrap: wrap; gap: 10px; }
        .ml-list .ml-name { min-width: 150px; flex: 1 1 160px; }
        .ml-list .ml-meta { min-width: 120px; }
        .ml-list .ml-link-row { flex: 1 1 200px; max-width: 340px; }
        .ml-list .ml-actions { margin-top: 0; flex-wrap: nowrap; }

        .ml-empty {
            grid-column: 1 / -1; text-align: center; padding: 48px 20px;
            background: #ffffff; border: 1.5px dashed #dcd4c3; border-radius: 14px; color: #64748b;
        }
        .ml-modal-bg {
            display: none; position: fixed; inset: 0; z-index: 100000;
            background: rgba(15, 13, 10, 0.78); backdrop-filter: blur(6px);
            align-items: center; justify-content: center; padding: 16px;
        }
        .ml-modal-bg.open { display: flex; }
        .ml-modal {
            background: #ffffff; border: 1.5px solid #d4af37; border-radius: 16px;
            width: 100%; max-width: 820px; max-height: 92vh; overflow-y: auto;
            display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
            box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
        }
        .ml-modal-stage {
            background: #12100d; display: flex; align-items: center; justify-content: center;
            min-height: 260px; max-height: 75vh; padding: 12px;
        }
        .ml-modal-stage img, .ml-modal-stage video { max-width: 100%; max-height: 70vh; border-radius: 8px; object-fit: contain; }
        .ml-modal-info { padding: 20px; display: flex; flex-direction: column; gap: 12px; }
        .ml-modal-row { display: flex; justify-content: space-between; font-size: 0.78rem; padding: 6px 0; border-bottom: 1px solid #f1ede3; }
        @media (max-width: 720px) {
            .ml-modal { grid-template-columns: 1fr; }
            .ml-list .ml-card { flex-direction: column; align-items: stretch; }
            .ml-list .ml-thumb { width: 100%; height: 140px; }
            .ml-list .ml-body { flex-direction: column; align-items: stretch; }
        }
    </style>
</head>
<body>
<div class="adm-layout">
    <?php include_once __DIR__ . '/../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../includes/adminheader.php'; ?>
        <main class="adm-content">
            <div class="ml-shell">
                <div class="adm-page-head" style="margin-bottom:0;">
                    <div class="adm-page-title-group">
                        <h1 class="adm-page-title">
                            <span>Media Library &amp; Studio</span>
                            <span class="adm-badge gold" id="mlHeaderBadge"><?= $totalAssetsCount ?> Files</span>
                        </h1>
                        <p class="adm-page-subtitle">Latest uploads appear first automatically with instant direct links, smart filters, and WebP auto-optimization.</p>
                    </div>
                    <div class="adm-page-actions" style="display:flex; gap:8px; flex-wrap:wrap;">
                        <a href="/admin/media/gallery.php" class="dt-btn dt-btn-pale" style="text-decoration:none;">Folders</a>
                        <a href="/admin/media/upload.php" class="dt-btn dt-btn-gold" style="text-decoration:none;">Full Uploader</a>
                    </div>
                </div>

                <!-- Live Real-Time KPIs -->
                <div class="adm-kpi-grid" style="margin-bottom:0;">
                    <div class="adm-kpi-card">
                        <div class="adm-kpi-top"><span class="adm-kpi-label">Total Media</span></div>
                        <div class="adm-kpi-val" id="mlKpiTotal"><?= $totalAssetsCount ?></div>
                        <div class="adm-kpi-bottom"><span class="adm-kpi-delta up">Images, Videos &amp; Assets</span></div>
                    </div>
                    <div class="adm-kpi-card">
                        <div class="adm-kpi-top"><span class="adm-kpi-label">Uploaded Live</span></div>
                        <div class="adm-kpi-val" id="mlKpiUploads"><?= $uploadCount ?></div>
                        <div class="adm-kpi-bottom"><span class="adm-kpi-delta up">Sorted Latest First</span></div>
                    </div>
                    <div class="adm-kpi-card">
                        <div class="adm-kpi-top"><span class="adm-kpi-label">Videos</span></div>
                        <div class="adm-kpi-val" id="mlKpiVideos"><?= $videoCount ?></div>
                        <div class="adm-kpi-bottom"><span class="adm-kpi-delta up">MP4 / WebM / MOV</span></div>
                    </div>
                    <div class="adm-kpi-card">
                        <div class="adm-kpi-top"><span class="adm-kpi-label">Storage Used</span></div>
                        <div class="adm-kpi-val" id="mlKpiSize"><?= $storageFormatted ?></div>
                        <div class="adm-kpi-bottom"><span class="adm-kpi-delta up">Auto-Optimized WebP</span></div>
                    </div>
                </div>

                <!-- Inline Instant Drag & Drop Upload Zone -->
                <div class="ml-upload-zone" id="mlDropZone" role="button" tabindex="0" aria-label="Upload photos or videos">
                    <div class="ml-upload-left">
                        <div class="ml-upload-icon">
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                        </div>
                        <div>
                            <h2 class="ml-upload-title">Drop Photos or Videos Here — Appears Instantly at Top</h2>
                            <p class="ml-upload-sub">Photos auto-compress to crisp WebP. Videos (MP4, WebM, MOV) up to 200 MB stream in fast parallel 6 MB chunks with instant Range 206 playback (500 MB when R2 is bound).</p>
                        </div>
                    </div>
                    <button type="button" class="dt-btn dt-btn-gold" id="mlPickBtn" style="height:40px; padding:0 18px; font-size:0.84rem; font-weight:800;">
                        Select Files
                    </button>
                    <input type="file" id="mlFileInput" hidden multiple accept="image/*,video/mp4,video/webm,video/quicktime">
                </div>
                <div class="ml-upload-queue" id="mlUploadQueue"></div>

                <!-- Search, Filter Pills, Sort & Grid/List Bar -->
                <div class="ml-toolbar">
                    <div class="ml-toolbar-top">
                        <div class="ml-search-wrap">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                            <input type="search" id="mlSearch" class="ml-search" placeholder="Search by filename, format, or URL...">
                        </div>
                        <div class="ml-controls">
                            <select id="mlSort" class="ml-select" aria-label="Sort media">
                                <option value="newest">Sort: Latest First</option>
                                <option value="oldest">Sort: Oldest First</option>
                                <option value="largest">Sort: Largest Size</option>
                                <option value="smallest">Sort: Smallest Size</option>
                                <option value="name">Sort: Name (A–Z)</option>
                            </select>
                            <div class="ml-view-toggle" role="group" aria-label="View layout">
                                <button type="button" class="ml-view-btn active" id="mlViewGrid" title="Grid View">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                </button>
                                <button type="button" class="ml-view-btn" id="mlViewList" title="List View">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                                </button>
                            </div>
                        </div>
                    </div>
                    <div class="ml-pills" id="mlFilterPills">
                        <button type="button" class="ml-pill active" data-filter="all">All <span class="ml-pill-count" id="mlCntAll">0</span></button>
                        <button type="button" class="ml-pill" data-filter="upload">Uploads <span class="ml-pill-count" id="mlCntUpload">0</span></button>
                        <button type="button" class="ml-pill" data-filter="image">Images <span class="ml-pill-count" id="mlCntImage">0</span></button>
                        <button type="button" class="ml-pill" data-filter="video">Videos <span class="ml-pill-count" id="mlCntVideo">0</span></button>
                        <button type="button" class="ml-pill" data-filter="webp">WebP <span class="ml-pill-count" id="mlCntWebp">0</span></button>
                        <button type="button" class="ml-pill" data-filter="pngjpg">PNG / JPG <span class="ml-pill-count" id="mlCntPngJpg">0</span></button>
                    </div>
                </div>

                <!-- Media Grid / List -->
                <div class="ml-grid" id="mlGrid"></div>
            </div>
        </main>
        <?php include_once __DIR__ . '/../includes/adminfooter.php'; ?>
    </div>
</div>

<!-- Lightbox Inspector Modal -->
<div class="ml-modal-bg" id="mlModalBg" role="dialog" aria-modal="true" aria-label="Media preview">
    <div class="ml-modal">
        <div class="ml-modal-stage" id="mlModalStage"></div>
        <div class="ml-modal-info">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                <h3 id="mlModalName" style="margin:0; font-size:0.95rem; font-weight:800; color:#181512; word-break:break-all;"></h3>
                <button type="button" id="mlModalClose" style="border:none; background:#faf5e8; color:#705114; width:30px; height:30px; border-radius:8px; font-size:18px; cursor:pointer; flex-shrink:0;">&times;</button>
            </div>
            <div>
                <div class="ml-modal-row"><span style="color:#64748b;">Format</span><strong id="mlModalExt"></strong></div>
                <div class="ml-modal-row"><span style="color:#64748b;">File Size</span><strong id="mlModalSize"></strong></div>
                <div class="ml-modal-row"><span style="color:#64748b;">Source</span><strong id="mlModalSrc"></strong></div>
                <div class="ml-modal-row"><span style="color:#64748b;">Updated</span><strong id="mlModalDate"></strong></div>
            </div>
            <div>
                <label style="font-size:0.7rem; font-weight:800; color:#8a681f; text-transform:uppercase; display:block; margin-bottom:4px;">Direct Public Link</label>
                <input type="text" id="mlModalUrl" readonly style="width:100%; box-sizing:border-box; padding:8px 10px; border:1.5px solid #e2dac8; border-radius:8px; font-size:0.74rem; font-family:ui-monospace,monospace; background:#faf8f4;">
            </div>
            <div style="display:flex; flex-direction:column; gap:8px; margin-top:auto;">
                <button type="button" class="dt-btn dt-btn-gold" id="mlModalCopyFull" style="width:100%; justify-content:center;">Copy Full URL</button>
                <div style="display:flex; gap:8px;">
                    <a id="mlModalOpen" target="_blank" rel="noopener" class="dt-btn dt-btn-pale" style="flex:1; justify-content:center; text-decoration:none;">Open</a>
                    <button type="button" id="mlModalDelete" class="ml-btn del" style="flex:1; height:36px;">Delete</button>
                </div>
            </div>
        </div>
    </div>
</div>

<script src="/admin/assets/js/media-optimizer.js?v=<?php echo time(); ?>"></script>
<script>
(function () {
    'use strict';
    let ALL_ITEMS = <?php echo json_encode($initialItems, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE); ?>;
    let ACTIVE_FILTER = 'all';
    let ACTIVE_SORT = 'newest';
    let ACTIVE_QUERY = '';
    let ACTIVE_MODAL_ITEM = null;
    const FRESH_URLS = new Set();

    function esc(v) {
        return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function fmtBytes(b) {
        const n = Number(b || 0);
        if (!n) return '—';
        if (n >= 1048576) return (n / 1048576).toFixed(2) + ' MB';
        return Math.max(1, Math.round(n / 1024)) + ' KB';
    }
    function fullUrl(u) {
        if (!u) return '';
        if (/^https?:\/\//i.test(u)) return u;
        return window.location.origin + (u.startsWith('/') ? u : '/' + u);
    }
    function notify(msg, type) {
        if (typeof window.showToast === 'function') window.showToast(msg, type || 'info');
        else console.log(msg);
    }
    function getCsrf() {
        return window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || (document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '');
    }
    function normalizeApiItem(f) {
        const url = String(f.public_url || f.url || '');
        const key = String(f.file_key || f.filename || f.name || '');
        const name = String(f.filename || f.name || key || 'media');
        const ext = String(f.ext || (name.includes('.') ? name.split('.').pop() : (f.mime_type || '').split('/').pop()) || 'img').toLowerCase().replace(/[^a-z0-9]/g, '');
        const mime = String(f.mime_type || f.mime || '').toLowerCase();
        const isVideo = mime.startsWith('video/') || ['mp4', 'webm', 'mov'].includes(ext);
        const rawDate = f.updated_at || f.created_at || '';
        const ts = rawDate ? (Date.parse(String(rawDate).replace(' ', 'T')) || 0) : 0;
        return {
            file_key: key || name,
            name: name,
            url: url,
            size: Number(f.size_bytes || f.size || 0),
            ext: ext,
            kind: isVideo ? 'video' : (ext === 'pdf' ? 'file' : 'image'),
            source: 'upload',
            backend: String(f.storage_backend || ''),
            mtime: ts ? Math.floor(ts / 1000) : (Number(f.id || 0) ? Math.floor(Date.now() / 1000) + Number(f.id) : 0),
            updated_at: rawDate,
            deletable: true
        };
    }

    function copyText(text, label) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => notify(label || 'Link copied!', 'success')).catch(() => notify('Copy failed — select link manually.', 'error'));
        } else {
            notify(text, 'info');
        }
    }

    function updateCounts() {
        const total = ALL_ITEMS.length;
        const uploads = ALL_ITEMS.filter(i => i.source === 'upload').length;
        const images = ALL_ITEMS.filter(i => i.kind === 'image').length;
        const videos = ALL_ITEMS.filter(i => i.kind === 'video').length;
        const webp = ALL_ITEMS.filter(i => i.ext === 'webp').length;
        const pngjpg = ALL_ITEMS.filter(i => ['png', 'jpg', 'jpeg'].includes(i.ext)).length;
        const bytes = ALL_ITEMS.reduce((sum, i) => sum + Number(i.size || 0), 0);

        const setT = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        setT('mlHeaderBadge', total + ' Files');
        setT('mlKpiTotal', String(total));
        setT('mlKpiUploads', String(uploads));
        setT('mlKpiVideos', String(videos));
        setT('mlKpiSize', fmtBytes(bytes));
        setT('mlCntAll', String(total));
        setT('mlCntUpload', String(uploads));
        setT('mlCntImage', String(images));
        setT('mlCntVideo', String(videos));
        setT('mlCntWebp', String(webp));
        setT('mlCntPngJpg', String(pngjpg));
    }

    function getFilteredSorted() {
        const q = ACTIVE_QUERY.trim().toLowerCase();
        const list = ALL_ITEMS.filter(i => {
            if (ACTIVE_FILTER === 'upload' && i.source !== 'upload') return false;
            if (ACTIVE_FILTER === 'image' && i.kind !== 'image') return false;
            if (ACTIVE_FILTER === 'video' && i.kind !== 'video') return false;
            if (ACTIVE_FILTER === 'webp' && i.ext !== 'webp') return false;
            if (ACTIVE_FILTER === 'pngjpg' && !['png', 'jpg', 'jpeg'].includes(i.ext)) return false;
            if (q && !(i.name.toLowerCase().includes(q) || i.url.toLowerCase().includes(q) || i.ext.toLowerCase().includes(q))) return false;
            return true;
        });
        list.sort((a, b) => {
            if (ACTIVE_SORT === 'oldest') return (a.mtime || 0) - (b.mtime || 0);
            if (ACTIVE_SORT === 'largest') return (b.size || 0) - (a.size || 0);
            if (ACTIVE_SORT === 'smallest') return (a.size || 0) - (b.size || 0);
            if (ACTIVE_SORT === 'name') return a.name.localeCompare(b.name);
            return (b.mtime || 0) - (a.mtime || 0);
        });
        return list;
    }

    function render() {
        updateCounts();
        const grid = document.getElementById('mlGrid');
        if (!grid) return;
        const rows = getFilteredSorted();
        if (rows.length === 0) {
            grid.innerHTML = '<div class="ml-empty"><strong>No matching media files found.</strong><br><span style="font-size:0.8rem;">Try another filter or drop a photo/video above to upload instantly.</span></div>';
            return;
        }
        grid.innerHTML = rows.map((item, idx) => {
            const abs = fullUrl(item.url);
            const isFresh = FRESH_URLS.has(item.url);
            const dateLabel = item.updated_at ? new Date(String(item.updated_at).replace(' ', 'T')).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—';
            const thumb = item.kind === 'video'
                ? '<video src="' + esc(item.url) + '" muted playsinline preload="metadata"></video>'
                : '<img src="' + esc(item.url) + '" loading="lazy" alt="' + esc(item.name) + '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';">';
            return (
                '<article class="ml-card' + (isFresh ? ' is-fresh' : '') + '" data-idx="' + idx + '">' +
                    '<div class="ml-thumb" data-open="' + esc(item.url) + '">' +
                        thumb +
                        '<div class="ml-badges-top">' +
                            '<span class="ml-tag ext">' + esc((item.ext || 'FILE').toUpperCase()) + '</span>' +
                            (isFresh ? '<span class="ml-tag new">NEW</span>' : (item.source === 'upload' ? '<span class="ml-tag src">UPLOAD</span>' : '')) +
                        '</div>' +
                    '</div>' +
                    '<div class="ml-body">' +
                        '<div class="ml-name" title="' + esc(item.name) + '">' + esc(item.name) + '</div>' +
                        '<div class="ml-meta"><span>' + esc(fmtBytes(item.size)) + '</span><span>' + esc(dateLabel) + '</span></div>' +
                        '<div class="ml-link-row">' +
                            '<input type="text" class="ml-link-input" readonly value="' + esc(abs) + '" onclick="this.select();">' +
                        '</div>' +
                        '<div class="ml-actions">' +
                            '<button type="button" class="ml-btn copy" data-copy="' + esc(abs) + '">Copy Link</button>' +
                            '<a href="' + esc(item.url) + '" target="_blank" rel="noopener" class="ml-btn view">View</a>' +
                            (item.deletable ? '<button type="button" class="ml-btn del" data-del="' + esc(item.file_key) + '" title="Delete permanently">Del</button>' : '') +
                        '</div>' +
                    '</div>' +
                '</article>'
            );
        }).join('');

        grid.querySelectorAll('[data-copy]').forEach(btn => {
            btn.addEventListener('click', () => copyText(btn.getAttribute('data-copy'), 'Direct link copied!'));
        });
        grid.querySelectorAll('[data-open]').forEach(el => {
            el.addEventListener('click', () => {
                const found = ALL_ITEMS.find(x => x.url === el.getAttribute('data-open'));
                if (found) openModal(found);
            });
        });
        grid.querySelectorAll('[data-del]').forEach(btn => {
            btn.addEventListener('click', () => deleteItem(btn.getAttribute('data-del'), btn));
        });
    }

    function openModal(item) {
        ACTIVE_MODAL_ITEM = item;
        const stage = document.getElementById('mlModalStage');
        stage.innerHTML = item.kind === 'video'
            ? '<video src="' + esc(item.url) + '" controls autoplay playsinline></video>'
            : '<img src="' + esc(item.url) + '" alt="' + esc(item.name) + '">';
        document.getElementById('mlModalName').textContent = item.name;
        document.getElementById('mlModalExt').textContent = (item.ext || 'file').toUpperCase();
        document.getElementById('mlModalSize').textContent = fmtBytes(item.size);
        document.getElementById('mlModalSrc').textContent = item.backend
            ? (typeof window.dtStorageBackendLabel === 'function' ? window.dtStorageBackendLabel(item.backend) : item.backend)
            : (item.source === 'upload' ? 'Uploaded Media' : 'Asset Library');
        document.getElementById('mlModalDate').textContent = item.updated_at ? new Date(String(item.updated_at).replace(' ', 'T')).toLocaleString('en-IN') : '—';
        document.getElementById('mlModalUrl').value = fullUrl(item.url);
        document.getElementById('mlModalOpen').href = item.url;
        const delBtn = document.getElementById('mlModalDelete');
        delBtn.style.display = item.deletable ? 'inline-flex' : 'none';
        document.getElementById('mlModalBg').classList.add('open');
    }
    function closeModal() {
        document.getElementById('mlModalBg').classList.remove('open');
        document.getElementById('mlModalStage').innerHTML = '';
        ACTIVE_MODAL_ITEM = null;
    }

    async function deleteItem(fileKey, btn) {
        if (!fileKey || !confirm('Permanently delete "' + fileKey + '" from storage?')) return;
        if (btn) btn.disabled = true;
        try {
            const res = await fetch('/api/media/delete.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
                body: JSON.stringify({ file_key: fileKey, filename: fileKey })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data || data.success === false) {
                throw new Error((data && data.message) || 'Delete failed.');
            }
            ALL_ITEMS = ALL_ITEMS.filter(x => x.file_key !== fileKey && x.name !== fileKey);
            if (ACTIVE_MODAL_ITEM && (ACTIVE_MODAL_ITEM.file_key === fileKey || ACTIVE_MODAL_ITEM.name === fileKey)) {
                closeModal();
            }
            notify('Media file deleted.', 'success');
            render();
        } catch (err) {
            notify(err.message || 'Could not delete file.', 'error');
            if (btn) btn.disabled = false;
        }
    }

    async function handleUploadFiles(fileList) {
        const files = Array.from(fileList || []).filter(Boolean);
        if (!files.length) return;
        const queue = document.getElementById('mlUploadQueue');
        const rows = files.map(function (file) {
            const row = document.createElement('div');
            row.className = 'ml-queue-item';
            row.innerHTML =
                '<div class="ml-queue-top">' +
                    '<span class="ml-queue-title">Queued ' + esc(file.name) + ' (' + esc(fmtBytes(file.size)) + ')...</span>' +
                    '<span class="ml-queue-meta"><span class="ml-queue-pct">0%</span></span>' +
                '</div>' +
                '<div class="ml-queue-bar"><span></span></div>';
            queue.prepend(row);
            return row;
        });

        async function runOne(file, idx) {
            const row = rows[idx];
            const titleEl = row.querySelector('.ml-queue-title');
            const metaEl = row.querySelector('.ml-queue-meta');
            const barFill = row.querySelector('.ml-queue-bar > span');

            function onProg(p) {
                if (barFill) barFill.style.width = Math.max(2, Number(p.pct || 0)) + '%';
                const spd = p.speedBps && typeof window.dtFormatSpeed === 'function' ? ' • ' + window.dtFormatSpeed(p.speedBps) : '';
                const eta = p.etaSec > 0 && p.phase === 'uploading' ? ' • ~' + p.etaSec + 's' : '';
                if (titleEl) titleEl.textContent = (p.message || 'Uploading...') + ' — ' + file.name;
                if (metaEl) metaEl.textContent = Number(p.pct || 0) + '%' + spd + eta;
            }
            function onDone(result) {
                const payload = result.payload;
                const opt = result.opt || { file: file, originalSize: file.size, optimizedSize: file.size, savedPct: 0, optimized: false };
                const mediaMeta = result.meta || null;
                const newUrl = payload.url || payload.public_url;
                const newItem = normalizeApiItem({
                    file_key: payload.file_key || payload.filename || file.name,
                    filename: payload.filename || (opt.file && opt.file.name) || file.name,
                    public_url: newUrl,
                    size_bytes: payload.size || payload.size_bytes || (opt.file && opt.file.size) || file.size,
                    mime_type: payload.mime || payload.mime_type || payload.content_type || (opt.file && opt.file.type) || file.type,
                    storage_backend: payload.storage_backend || '',
                    updated_at: new Date().toISOString()
                });
                newItem.mtime = Math.floor(Date.now() / 1000) + 1;
                FRESH_URLS.add(newUrl);
                ALL_ITEMS = [newItem, ...ALL_ITEMS.filter(x => x.url !== newUrl)];
                ACTIVE_FILTER = 'all';
                ACTIVE_SORT = 'newest';
                document.querySelectorAll('.ml-pill').forEach(p => p.classList.toggle('active', p.dataset.filter === 'all'));
                document.getElementById('mlSort').value = 'newest';
                render();

                const optText = opt.optimized && opt.savedPct > 0
                    ? ' • Saved ' + opt.savedPct + '% (' + fmtBytes(opt.originalSize) + ' → ' + fmtBytes(opt.optimizedSize) + ')'
                    : (mediaMeta && mediaMeta.label ? ' • ' + mediaMeta.label : '');
                const backendText = payload.storage_backend && typeof window.dtStorageBackendLabel === 'function'
                    ? window.dtStorageBackendLabel(payload.storage_backend)
                    : (payload.chunked ? 'Chunked KV' : 'Uploaded');
                row.className = 'ml-queue-item ok';
                row.innerHTML =
                    '<div class="ml-queue-top">' +
                        '<span><strong>Uploaded:</strong> ' + esc(newItem.name) + ' <span class="ml-queue-badge">' + esc(backendText) + '</span>' + esc(optText) + '</span>' +
                        '<button type="button" class="ml-btn copy" style="flex:0 0 auto; padding:0 12px;">Copy Link</button>' +
                    '</div>' +
                    '<div class="ml-queue-bar"><span style="width:100%;"></span></div>';
                row.querySelector('button').addEventListener('click', () => copyText(fullUrl(newUrl), 'Direct link copied!'));
                notify('Uploaded ' + newItem.name + optText, 'success');
            }
            function onErr(err) {
                row.className = 'ml-queue-item err';
                row.innerHTML =
                    '<div class="ml-queue-top"><span><strong>Failed:</strong> ' + esc(file.name) + ' — ' + esc((err && err.message) || 'Upload error') + '</span></div>';
                notify((err && err.message) || 'Upload failed.', 'error');
            }
            return { onProg, onDone, onErr };
        }

        if (typeof window.dtSmartUploadBatch === 'function') {
            const hooks = await Promise.all(files.map(runOne));
            await window.dtSmartUploadBatch(files, {
                batchConcurrency: 3,
                csrfToken: getCsrf(),
                onFileStart: function (file, idx) { hooks[idx].onProg({ pct: 2, message: 'Starting fast upload...' }); },
                onFileProgress: function (file, idx, p) { hooks[idx].onProg(p); },
                onFileDone: function (file, idx, res) { hooks[idx].onDone(res); },
                onFileError: function (file, idx, err) { hooks[idx].onErr(err); },
            });
            return;
        }

        const hooks = await Promise.all(files.map(runOne));
        let nextIdx = 0;
        const pool = Math.min(3, files.length);
        await Promise.all(Array.from({ length: pool }, async function () {
            while (nextIdx < files.length) {
                const idx = nextIdx++;
                const file = files[idx];
                try {
                    let result = null;
                    if (typeof window.dtSmartUploadMedia === 'function') {
                        result = await window.dtSmartUploadMedia(file, { csrfToken: getCsrf(), onProgress: hooks[idx].onProg });
                    } else {
                        const opt = typeof window.dtOptimizeMediaFile === 'function'
                            ? await window.dtOptimizeMediaFile(file)
                            : { file: file, originalSize: file.size, optimizedSize: file.size, savedPct: 0, optimized: false };
                        const fd = new FormData();
                        fd.append('file', opt.file || file);
                        const res = await fetch('/api/upload.php', {
                            method: 'POST',
                            credentials: 'same-origin',
                            headers: getCsrf() ? { 'X-CSRF-Token': getCsrf() } : {},
                            body: fd
                        });
                        const payload = await res.json().catch(() => ({}));
                        if (!res.ok || !payload || !payload.success || !(payload.url || payload.public_url)) {
                            throw new Error((payload && payload.message) || ('Upload failed (HTTP ' + res.status + ')'));
                        }
                        result = { payload, opt, meta: null };
                    }
                    hooks[idx].onDone(result);
                } catch (err) {
                    hooks[idx].onErr(err);
                }
            }
        }));
    }

    async function hydrateLiveMedia() {
        try {
            const res = await fetch('/api/media/index.php', { credentials: 'same-origin', cache: 'no-store' });
            if (!res.ok) return;
            const data = await res.json().catch(() => null);
            if (!data || !data.success || !Array.isArray(data.files)) return;
            // Replace with real live API/D1 list so deleted files never reappear
            ALL_ITEMS = data.files.map(normalizeApiItem).filter(it => Boolean(it.url));
            render();
        } catch { /* keep current items if offline */ }
        finally { if (typeof window.dtMarkLiveReady === 'function') window.dtMarkLiveReady(); }
    }

    document.addEventListener('DOMContentLoaded', function () {
        if (!document.documentElement.classList.contains('dt-live-loading')) {
            render();
        }
        hydrateLiveMedia();

        const zone = document.getElementById('mlDropZone');
        const input = document.getElementById('mlFileInput');
        document.getElementById('mlPickBtn').addEventListener('click', e => { e.stopPropagation(); input.click(); });
        zone.addEventListener('click', () => input.click());
        zone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
        input.addEventListener('change', () => { if (input.files.length) { handleUploadFiles(input.files); input.value = ''; } });
        ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.add('is-drag'); }));
        ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.remove('is-drag'); }));
        zone.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length) handleUploadFiles(e.dataTransfer.files); });

        document.getElementById('mlSearch').addEventListener('input', e => { ACTIVE_QUERY = e.target.value; render(); });
        document.getElementById('mlSort').addEventListener('change', e => { ACTIVE_SORT = e.target.value; render(); });
        document.querySelectorAll('.ml-pill').forEach(pill => {
            pill.addEventListener('click', () => {
                ACTIVE_FILTER = pill.dataset.filter;
                document.querySelectorAll('.ml-pill').forEach(p => p.classList.toggle('active', p === pill));
                render();
            });
        });

        const grid = document.getElementById('mlGrid');
        const vGrid = document.getElementById('mlViewGrid');
        const vList = document.getElementById('mlViewList');
        vGrid.addEventListener('click', () => { grid.className = 'ml-grid'; vGrid.classList.add('active'); vList.classList.remove('active'); });
        vList.addEventListener('click', () => { grid.className = 'ml-list'; vList.classList.add('active'); vGrid.classList.remove('active'); });

        document.getElementById('mlModalClose').addEventListener('click', closeModal);
        document.getElementById('mlModalBg').addEventListener('click', e => { if (e.target.id === 'mlModalBg') closeModal(); });
        document.getElementById('mlModalCopyFull').addEventListener('click', () => copyText(document.getElementById('mlModalUrl').value, 'Full URL copied!'));
        document.getElementById('mlModalDelete').addEventListener('click', () => { if (ACTIVE_MODAL_ITEM) deleteItem(ACTIVE_MODAL_ITEM.file_key, document.getElementById('mlModalDelete')); });
        document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
    });
})();
</script>
<script src="/admin/assets/js/admin.js?v=<?php echo time(); ?>"></script>
</body>
</html>

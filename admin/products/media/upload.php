<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * media/upload.php — Real media upload screen
 * DT Brand's & Jai Hanuman Tex
 *
 * The previous version fired a hardcoded "4 files uploaded successfully!"
 * toast on file selection and stored nothing. It now streams each selected
 * file to /api/upload.php — the admin-guarded endpoint that validates MIME
 * type, enforces size limits and writes under assets/images/uploads/ — and
 * shows the real per-file result.
 */
$page_title = "Upload Media";
$active_nav = "products";
$active_subnav = "media";
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Upload Media — DT Brand's Admin</title>
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/admin/assets/css/admin.css?v=<?php echo time(); ?>">
    <style>
    .upload-result { font-size: 12px; padding: 6px 10px; border-radius: 4px; margin-top: 6px; }
    .upload-result.ok { background: #DCFCE7; color: #15803D; }
    .upload-result.err { background: #FEE2E2; color: #B91C1C; }
    </style>
</head>
<body>
<div class="adm-layout">
    <?php include_once __DIR__ . '/../../includes/adminsidebar.php'; ?>
    <div class="adm-main">
        <?php include_once __DIR__ . '/../../includes/adminheader.php'; ?>
        <main class="adm-content">
            <div class="dt-prod-header">
                <div class="dt-prod-title-group">
                    <h1><span>Upload High-Res Media</span></h1>
                </div>
                <div class="dt-prod-actions">
                    <a href="/admin/products/media/" class="dt-btn dt-btn-pale" style="height:32px; padding:0 12px; font-size:12px; display:inline-flex; align-items:center; gap:6px;">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                        <span>Back to Media Library</span>
                    </a>
                </div>
            </div>
            <div class="adm-card">
                <div class="dt-dropzone" id="dropzone" style="padding:40px 20px; border:2px dashed #D4AF37; border-radius:8px; text-align:center; cursor:pointer;" onclick="document.getElementById('mFile').click()">
                    <div style="margin-bottom:8px; display:flex; justify-content:center;">
                        <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                    </div>
                    <h3>Click to choose photos or videos (or drop them here)</h3>
                    <p style="font-size:0.8rem; color:#7A7266; margin-top:4px;">Supported: WebP, PNG, JPG, AVIF, GIF, MP4, WebM, MOV. Photos auto-optimize to crisp WebP before upload (no app-level size cap; 24 MB KV limit without R2).</p>
                    <input type="file" id="mFile" style="display:none;" multiple accept="image/*,video/mp4,video/webm,video/quicktime">
                </div>
                <div id="uploadResults" style="margin-top:14px;"></div>
            </div>
        </main>
        <?php include_once __DIR__ . '/../../includes/adminfooter.php'; ?>
    </div>
</div>
<script>
const dropzone = document.getElementById('dropzone');
const input = document.getElementById('mFile');
const results = document.getElementById('uploadResults');

['dragover', 'dragenter'].forEach(ev => dropzone.addEventListener(ev, e => {
    e.preventDefault();
    dropzone.style.background = '#FAF5E8';
}));
['dragleave', 'drop'].forEach(ev => dropzone.addEventListener(ev, e => {
    e.preventDefault();
    dropzone.style.background = '';
}));
dropzone.addEventListener('drop', e => {
    if (e.dataTransfer && e.dataTransfer.files.length) {
        handleFiles(e.dataTransfer.files);
    }
});
input.addEventListener('change', () => {
    if (input.files.length) { handleFiles(input.files); input.value = ''; }
});

function handleFiles(fileList) {
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) return;
    if (typeof window.dtSmartUploadBatch === 'function') {
        const rows = files.map(createUploadRow);
        window.dtSmartUploadBatch(files, {
            batchConcurrency: 3,
            csrfToken: window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || '',
            onFileStart: function (file, idx) {
                rows[idx].textContent = 'Starting fast upload: ' + file.name + '...';
            },
            onFileProgress: function (file, idx, p) {
                const spd = p && p.speedBps && typeof window.dtFormatSpeed === 'function' ? ' • ' + window.dtFormatSpeed(p.speedBps) : '';
                const eta = p && p.etaSec > 0 && p.phase === 'uploading' ? ' • ~' + p.etaSec + 's' : '';
                rows[idx].textContent = (p && p.message ? p.message : 'Uploading') + ': ' + file.name + ' (' + Math.round((p && p.pct) || 0) + '%' + spd + eta + ')';
            },
            onFileDone: function (file, idx, res) {
                finishUploadRow(rows[idx], file, (res && res.payload) || {}, (res && res.opt) || {});
            },
            onFileError: function (file, idx, err) {
                rows[idx].className = 'upload-result err';
                rows[idx].textContent = 'Failed: ' + file.name + ' — ' + ((err && err.message) || 'network error, retry');
            },
        });
        return;
    }
    files.forEach(file => uploadOne(file));
}

function createUploadRow(file) {
    const row = document.createElement('div');
    row.className = 'upload-result';
    row.textContent = 'Queued: ' + file.name + '...';
    results.prepend(row);
    return row;
}

function finishUploadRow(row, file, data, opt) {
    const fmt = typeof window.dtFormatBytes === 'function' ? window.dtFormatBytes : (b => Math.round(b / 1024) + ' KB');
    const url = data.url || data.public_url || '';
    const note = opt && opt.optimized && opt.savedPct > 0
        ? ' [Optimized ' + fmt(opt.originalSize) + ' -> ' + fmt(opt.optimizedSize) + ', -' + opt.savedPct + '%]'
        : (data.optimized && data.saved_percent > 0 ? ' [Optimized -' + data.saved_percent + '%]' : '');
    const backend = data.storage_backend && typeof window.dtStorageBackendLabel === 'function'
        ? ' [' + window.dtStorageBackendLabel(data.storage_backend) + ']'
        : '';
    row.className = 'upload-result ok';
    row.textContent = 'Uploaded: ' + file.name + backend + note + ' -> ' + url;
}

async function uploadOne(file) {
    const row = createUploadRow(file);
    try {
        if (typeof window.dtSmartUploadMedia === 'function') {
            const res = await window.dtSmartUploadMedia(file, {
                csrfToken: window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || '',
                onProgress: function (p) {
                    const spd = p && p.speedBps && typeof window.dtFormatSpeed === 'function' ? ' • ' + window.dtFormatSpeed(p.speedBps) : '';
                    row.textContent = (p && p.message ? p.message : 'Uploading') + ': ' + file.name + ' (' + Math.round((p && p.pct) || 0) + '%' + spd + ')';
                }
            });
            finishUploadRow(row, file, res.payload || {}, res.opt || {});
            return;
        }
        const opt = typeof window.dtOptimizeMediaFile === 'function'
            ? await window.dtOptimizeMediaFile(file)
            : { file: file, originalSize: file.size, optimizedSize: file.size, savedPct: 0, optimized: false };
        const fd = new FormData();
        fd.append('file', opt.file || file);
        const r = await fetch('/api/upload.php', { method: 'POST', body: fd, credentials: 'same-origin' });
        const data = await r.json().catch(() => ({}));
        if (r.ok && data && data.success) {
            finishUploadRow(row, file, data, opt);
        } else {
            row.className = 'upload-result err';
            row.textContent = 'Failed: ' + file.name + ' — ' + ((data && data.message) || ('HTTP ' + r.status));
        }
    } catch (err) {
        row.className = 'upload-result err';
        row.textContent = 'Failed: ' + file.name + ' — ' + ((err && err.message) || 'network error, retry');
    }
}
</script>
<script src="/admin/assets/js/media-optimizer.js?v=<?php echo time(); ?>"></script>
<script src="/admin/assets/js/admin.js?v=<?php echo time(); ?>"></script>
</body>
</html>
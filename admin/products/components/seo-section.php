<?php
/* DT admin access guard */ $__dtg = ($_SERVER['DOCUMENT_ROOT'] ?? '') . '/admin/includes/adminguard.php'; if (is_file($__dtg)) { require_once $__dtg; } elseif (is_file(__DIR__ . '/../../includes/adminguard.php')) { require_once __DIR__ . '/../../includes/adminguard.php'; } else { http_response_code(403); exit; }
?>
<?php
/**
 * seo-section.php — SEO Fields & Google Search Snippet Preview
 */
?>
<div class="dt-form-section">
    <div class="dt-form-sec-head">
        <h3 class="dt-form-sec-title" style="display:flex; align-items:center; gap:8px;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
            <span>Search Engine Optimization (SEO)</span>
        </h3>
    </div>
    <div class="dt-form-sec-body">
        <div class="adm-form-grid">
            <div class="adm-form-group full">
                <label class="adm-form-label">SEO Meta Title</label>
                <input type="text" id="pFormSeoTitle" class="adm-form-input" placeholder="e.g. Pure Silk Sarees Online - Surat Weaving | DT Brand's" oninput="window.updateGoogleSeoPreview()">
            </div>
            <div class="adm-form-group full">
                <label class="adm-form-label">Meta Description</label>
                <textarea id="pFormSeoDesc" class="adm-form-textarea" rows="2" placeholder="Handcrafted pure silk sarees woven with authentic zari border. Order wholesale lots or single pieces directly from Surat mills." oninput="window.updateGoogleSeoPreview()"></textarea>
            </div>
            <div class="adm-form-group">
                <label class="adm-form-label">URL Slug</label>
                <input type="text" id="pFormSlug" class="adm-form-input" placeholder="kanjivaram-pure-silk-saree" oninput="window.updateGoogleSeoPreview()">
            </div>
            <div class="adm-form-group">
                <label class="adm-form-label">Focus Keywords</label>
                <input type="text" class="adm-form-input" placeholder="pure silk saree, wholesale surat, banarasi zari">
            </div>
        </div>

        <div style="margin-top:16px;">
            <label class="adm-form-label" style="margin-bottom:6px; display:block;">Google Search Snippet Preview</label>
            <div class="dt-google-snippet">
                <?php
                    $__sSecBase = rtrim((string)(getenv('APP_URL') ?: ''), '/');
                    if ($__sSecBase === '' && !empty($_SERVER['HTTP_HOST'])) {
                        $__sSecProto = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https://' : 'http://';
                        $__sSecBase = $__sSecProto . $_SERVER['HTTP_HOST'];
                    }
                ?>
                <div class="dt-google-url" id="dtGoogleUrlPreview"><?= htmlspecialchars(($__sSecBase !== '' ? $__sSecBase : '') . '/product/kanjivaram-pure-silk-saree') ?></div>
                <div class="dt-google-title" id="dtGoogleTitlePreview">Kanjivaram Pure Silk Gold Zari Saree | DT Brand's Luxury Ethnic</div>
                <div class="dt-google-desc" id="dtGoogleDescPreview">Handcrafted pure silk sarees woven with authentic zari border. Order wholesale lots or single pieces directly from Surat mills.</div>
            </div>
        </div>
    </div>
</div>

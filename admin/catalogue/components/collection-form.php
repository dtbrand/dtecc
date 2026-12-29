<?php
/* DT admin access guard (auto-inserted) */ $__dtg = $_SERVER['DOCUMENT_ROOT'] . '/admin/includes/adminguard.php'; if (is_file($__dtg)) require_once $__dtg;

/**
 * collection-form.php — Collection Create/Edit & Product Assignment Form
 * DT Brand's & Jai Hanuman Tex
 */
require_once __DIR__ . '/../../../src/ProductCatalog.php';

$collection = (isset($collection) && is_array($collection)) ? $collection : [];
$is_edit = !empty($collection);
$c_id = isset($collection['id']) ? (int)$collection['id'] : (isset($coll_id) ? (int)$coll_id : 0);
$c_title = isset($collection['title']) ? (string)$collection['title'] : '';
$c_slug = isset($collection['slug']) ? (string)$collection['slug'] : '';
$c_desc = isset($collection['desc']) ? (string)$collection['desc'] : (string)($collection['description'] ?? '');
$c_tagline = isset($collection['tagline']) ? (string)$collection['tagline'] : '';
$c_start = (isset($collection['start_date']) && !empty($collection['start_date'])) ? (string)$collection['start_date'] : '';
$c_end = isset($collection['end_date']) ? (string)$collection['end_date'] : '';
$c_active = isset($collection['active']) ? (!empty($collection['active'])) : true;
$c_featured = isset($collection['featured']) ? (!empty($collection['featured'])) : false;
$c_img = !empty($collection['image_url']) ? (string)$collection['image_url'] : '/assets/images/product1.webp';

$assignedIds = [];
if (!empty($collection['product_ids_json'])) {
    $dec = json_decode((string)$collection['product_ids_json'], true);
    if (is_array($dec)) $assignedIds = array_map('intval', $dec);
} elseif (!empty($collection['product_ids']) && is_array($collection['product_ids'])) {
    $assignedIds = array_map('intval', $collection['product_ids']);
}
$catalogProds = \DTBrand\ProductCatalog::getAll(true);
$assignedProdsList = array_values(array_filter($catalogProds, function ($p) use ($assignedIds) {
    return in_array((int)($p['id'] ?? 0), $assignedIds, true);
}));
?>
<form id="collEditForm" onsubmit="return window.DT_COLLECTIONS.saveCollectionForm(event)" class="dt-form-grid">
    <input type="hidden" id="collId" value="<?= $c_id ?>">
    <input type="hidden" id="collImageUrl" value="<?= htmlspecialchars($c_img) ?>">
    <div>
        <div class="dt-form-card">
            <h4 class="dt-form-card-title">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#8A681F" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                <span>Collection Details</span>
            </h4>

            <div class="dt-form-group">
                <label class="dt-form-label" for="collTitle">Collection Title <span style="color:#DC2626;">*</span></label>
                <input type="text" id="collTitle" class="dt-form-input" required value="<?php echo htmlspecialchars($c_title); ?>" placeholder="e.g. Surat Heritage Silk Festival" oninput="window.DT_CATALOGUE.generateSlug('collTitle', 'collSlug')">
            </div>

            <div class="dt-2col-responsive">
                <div class="dt-form-group">
                    <label class="dt-form-label" for="collSlug">URL Slug</label>
                    <input type="text" id="collSlug" class="dt-form-input" value="<?php echo htmlspecialchars($c_slug); ?>" placeholder="e.g. surat-heritage-silk">
                </div>
                <div class="dt-form-group">
                    <label class="dt-form-label" for="collTagline">Subtitle / Tagline</label>
                    <input type="text" id="collTagline" class="dt-form-input" value="<?php echo htmlspecialchars($c_tagline); ?>" placeholder="e.g. Exclusive Festive Wholesale Line">
                </div>
            </div>

            <div class="dt-form-group">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px; gap:8px; flex-wrap:wrap;">
                    <label class="dt-form-label" for="collDesc" style="margin-bottom:0;">Description &amp; Highlights</label>
                    <button type="button" class="dt-btn-action-sm pale-gold" onclick="window.DT_CATALOGUE.generateAiCategoryDesc('collDesc', document.getElementById('collTitle').value)" style="height:22px; padding:0 8px; font-size:10.5px;" title="AI Auto-Generate Collection Narrative">
                        <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="#8A681F" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                        <span>AI Write Narrative</span>
                    </button>
                </div>
                <textarea id="collDesc" class="dt-form-textarea" rows="3" placeholder="Collection narrative and merchandising focus..."><?php echo htmlspecialchars($c_desc); ?></textarea>
            </div>
        </div>

        <!-- Product Assignment Dual-Box Section -->
        <div class="dt-form-card">
            <h4 class="dt-form-card-title">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                <span>Assigned Products</span>
            </h4>

            <div class="dt-assign-wrap">
                <!-- Available Catalog Products -->
                <div>
                    <label class="dt-form-label">Available Catalog SKUs (Click to Add)</label>
                    <div class="dt-assign-box" id="availProductsList">
                        <?php foreach ($catalogProds as $cp): ?>
                            <?php
                            $cpId = (int)($cp['id'] ?? 0);
                            $cpName = (string)($cp['name'] ?? $cp['title'] ?? 'Product');
                            $cpSku = (string)($cp['sku'] ?? 'SKU-' . $cpId);
                            $cpPrice = '₹' . number_format((float)($cp['wholesale_price'] ?? $cp['price'] ?? 0));
                            $cpImg = !empty($cp['primary_image']) ? (string)$cp['primary_image'] : '/assets/images/no-image.svg';
                            ?>
                            <div class="dt-assign-item" data-prod-id="<?= $cpId ?>" onclick="window.DT_COLLECTIONS.addProductToCollection(<?= $cpId ?>, '<?= htmlspecialchars(addslashes($cpName), ENT_QUOTES, 'UTF-8') ?>', '<?= htmlspecialchars(addslashes($cpSku), ENT_QUOTES, 'UTF-8') ?>', '<?= htmlspecialchars(addslashes($cpPrice), ENT_QUOTES, 'UTF-8') ?>', '<?= htmlspecialchars(addslashes($cpImg), ENT_QUOTES, 'UTF-8') ?>')">
                                <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                                    <img src="<?= htmlspecialchars($cpImg) ?>" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" style="width:28px; height:28px; border-radius:4px; object-fit:cover; flex-shrink:0;">
                                    <div style="min-width:0;">
                                        <strong style="display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"><?= htmlspecialchars($cpName) ?></strong>
                                        <div style="font-size:10px; color:#64748b;"><?= htmlspecialchars($cpSku) ?> • <?= htmlspecialchars($cpPrice) ?></div>
                                    </div>
                                </div>
                                <button type="button" class="dt-btn-action-sm pale-gold" style="height:20px; padding:0 6px; font-size:10px; flex-shrink:0;">+ Add</button>
                            </div>
                        <?php endforeach; ?>
                        <?php if (empty($catalogProds)): ?>
                            <div style="padding:12px; font-size:11.5px; color:#64748B;">No catalog products loaded yet.</div>
                        <?php endif; ?>
                    </div>
                </div>

                <!-- Assigned to Collection -->
                <div>
                    <label class="dt-form-label">Products in Collection</label>
                    <div class="dt-assign-box" id="assignedProductsList">
                        <?php foreach ($assignedProdsList as $ap): ?>
                            <?php
                            $apId = (int)($ap['id'] ?? 0);
                            $apName = (string)($ap['name'] ?? $ap['title'] ?? 'Product');
                            $apSku = (string)($ap['sku'] ?? 'SKU-' . $apId);
                            $apPrice = '₹' . number_format((float)($ap['wholesale_price'] ?? $ap['price'] ?? 0));
                            $apImg = !empty($ap['primary_image']) ? (string)$ap['primary_image'] : '/assets/images/no-image.svg';
                            ?>
                            <div class="dt-assign-item" id="assigned-prod-<?= $apId ?>" data-prod-id="<?= $apId ?>">
                                <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                                    <img src="<?= htmlspecialchars($apImg) ?>" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" style="width:28px; height:28px; border-radius:4px; object-fit:cover; flex-shrink:0;">
                                    <div style="min-width:0;">
                                        <strong><?= htmlspecialchars($apName) ?></strong>
                                        <div style="font-size:10px; color:#64748b;"><?= htmlspecialchars($apSku) ?> • <?= htmlspecialchars($apPrice) ?></div>
                                    </div>
                                </div>
                                <button type="button" class="dt-btn-action-sm danger" onclick="window.DT_COLLECTIONS.removeProductFromCollection('assigned-prod-<?= $apId ?>', '<?= htmlspecialchars(addslashes($apName), ENT_QUOTES, 'UTF-8') ?>')" style="height:22px; padding:0 6px; font-size:10px; flex-shrink:0;">Remove</button>
                            </div>
                        <?php endforeach; ?>
                        <?php if (empty($assignedProdsList)): ?>
                            <div class="dt-assign-empty" style="padding:14px; text-align:center; font-size:11.5px; color:#64748B;">Click products on the left to assign them to this collection.</div>
                        <?php endif; ?>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <!-- Right Settings Column -->
    <div>
        <div class="dt-form-card">
            <h4 class="dt-form-card-title">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                <span>Collection Scheduling &amp; Media</span>
            </h4>

            <div class="dt-form-group">
                <label class="dt-form-label">Collection Banner Image</label>
                <div class="dt-upload-zone" onclick="document.getElementById('collBannerUpload').click()" style="padding:10px;">
                    <img id="collBannerPreview" src="<?= htmlspecialchars($c_img) ?>" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" style="width:100%; height:70px; object-fit:cover; border-radius:4px; margin-bottom:6px; display:block;">
                    <input type="file" id="collBannerUpload" accept="image/*" style="display:none;" onchange="window.DT_CATALOGUE.previewImage(this, 'collBannerPreview', 'collImageUrl')">
                    <span style="font-size:11px; font-weight:700; color:#8A681F;">Upload Collection Banner</span>
                </div>
            </div>

            <div class="dt-form-group">
                <label class="dt-form-label" for="collStartDate">Start Date</label>
                <input type="date" id="collStartDate" class="dt-form-input" value="<?php echo htmlspecialchars($c_start); ?>">
            </div>

            <div class="dt-form-group">
                <label class="dt-form-label" for="collEndDate">End Date (Optional)</label>
                <input type="date" id="collEndDate" class="dt-form-input" value="<?php echo htmlspecialchars($c_end); ?>">
            </div>

            <div style="display:flex; flex-direction:column; gap:8px; margin:14px 0;">
                <label style="display:flex; align-items:center; gap:8px; font-size:12px; font-weight:600; cursor:pointer;">
                    <input type="checkbox" id="collActiveChk" <?php echo $c_active ? 'checked' : ''; ?> style="width:15px; height:15px;">
                    <span>Active Live</span>
                </label>
                <label style="display:flex; align-items:center; gap:8px; font-size:12px; font-weight:600; cursor:pointer;">
                    <input type="checkbox" id="collFeaturedChk" <?php echo $c_featured ? 'checked' : ''; ?> style="width:15px; height:15px;">
                    <span>Featured in Home Ribbon</span>
                </label>
            </div>

            <button type="submit" class="dt-btn-action-sm gold" style="width:100%; height:34px; justify-content:center; font-size:12px; margin-bottom:8px;">
                <span>Save Collection</span>
            </button>
            <a href="/admin/catalogue/collections/" class="dt-btn-action-sm pale-gold" style="width:100%; height:32px; justify-content:center; font-size:11.5px; text-decoration:none;">
                <span>Cancel</span>
            </a>
        </div>
    </div>
</form>

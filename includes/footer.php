<?php
/**
 * includes/footer.php — Master Luxury Desktop & Mobile Footer
 * DT Brand's & Jai Hanuman Tex — Surat Handloom Atelier
 */
$footerShowroom = 'Ring Road, Surat Textile Market, Surat, Gujarat 395002';
$footerPhone = '+91 70463 63528';
$footerEmail = '';

if (class_exists('\DTBrand\Database')) {
    try {
        $ftRows = \DTBrand\Database::query('SELECT key_name, `value` FROM settings WHERE key_name IN ("contact_showroom_address", "contact_whatsapp_hotline", "contact_support_email")');
        foreach ($ftRows as $fr) {
            $fv = trim((string)$fr['value']);
            if ($fv !== '') {
                if ($fr['key_name'] === 'contact_showroom_address') $footerShowroom = $fv;
                if ($fr['key_name'] === 'contact_whatsapp_hotline') $footerPhone = $fv;
                if ($fr['key_name'] === 'contact_support_email') $footerEmail = $fv;
            }
        }
    } catch (\Throwable $e) {}
}
$footerCleanPhone = preg_replace('/[^0-9]/', '', $footerPhone) ?: '917046363528';
?>
<link rel="stylesheet" href="/assets/css/footer.css?v=<?= @filemtime(__DIR__ . '/../assets/css/footer.css') ?: '3.3.0' ?>">
<footer class="dt-master-footer" id="dtMasterFooter">
    <!-- ════ TOP LUXURY TRUST USP RIBBON (1-Line Pure CSS Seamless Marquee) ════ -->
    <div class="dt-footer-perks-ribbon">
        <div class="dt-footer-perks-marquee">
            <!-- Group 1 -->
            <div class="dt-footer-perks-group">
                <div class="dt-footer-perk-card">
                    <div class="dt-perk-icon-wrap">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path>
                        </svg>
                    </div>
                    <div class="dt-perk-text">
                        <h4 class="dt-perk-title">Direct Surat Loom Pricing</h4>
                        <p class="dt-perk-desc">Direct mill manufacturing rates</p>
                    </div>
                </div>

                <div class="dt-footer-perk-card">
                    <div class="dt-perk-icon-wrap">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                        </svg>
                    </div>
                    <div class="dt-perk-text">
                        <h4 class="dt-perk-title">100% Certified Handlooms</h4>
                        <p class="dt-perk-desc">Tested gold zari &amp; pure fabrics</p>
                    </div>
                </div>

                <div class="dt-footer-perk-card">
                    <div class="dt-perk-icon-wrap">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <rect x="1" y="3" width="15" height="13"></rect>
                            <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>
                            <circle cx="5.5" cy="18.5" r="2.5"></circle>
                            <circle cx="18.5" cy="18.5" r="2.5"></circle>
                        </svg>
                    </div>
                    <div class="dt-perk-text">
                        <h4 class="dt-perk-title">Pan-India Insured Dispatch</h4>
                        <p class="dt-perk-desc">Express courier to all pin codes</p>
                    </div>
                </div>

                <div class="dt-footer-perk-card">
                    <div class="dt-perk-icon-wrap">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
                        </svg>
                    </div>
                    <div class="dt-perk-text">
                        <h4 class="dt-perk-title">VIP WhatsApp Concierge</h4>
                        <p class="dt-perk-desc">Live styling advice &amp; custom quotes</p>
                    </div>
                </div>
            </div>

            <!-- Group 2 (Clone for infinite seamless 60fps marquee loop) -->
            <div class="dt-footer-perks-group" aria-hidden="true">
                <div class="dt-footer-perk-card">
                    <div class="dt-perk-icon-wrap">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path>
                        </svg>
                    </div>
                    <div class="dt-perk-text">
                        <h4 class="dt-perk-title">Direct Surat Loom Pricing</h4>
                        <p class="dt-perk-desc">Direct mill manufacturing rates</p>
                    </div>
                </div>

                <div class="dt-footer-perk-card">
                    <div class="dt-perk-icon-wrap">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                        </svg>
                    </div>
                    <div class="dt-perk-text">
                        <h4 class="dt-perk-title">100% Certified Handlooms</h4>
                        <p class="dt-perk-desc">Tested gold zari &amp; pure fabrics</p>
                    </div>
                </div>

                <div class="dt-footer-perk-card">
                    <div class="dt-perk-icon-wrap">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <rect x="1" y="3" width="15" height="13"></rect>
                            <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>
                            <circle cx="5.5" cy="18.5" r="2.5"></circle>
                            <circle cx="18.5" cy="18.5" r="2.5"></circle>
                        </svg>
                    </div>
                    <div class="dt-perk-text">
                        <h4 class="dt-perk-title">Pan-India Insured Dispatch</h4>
                        <p class="dt-perk-desc">Express courier to all pin codes</p>
                    </div>
                </div>

                <div class="dt-footer-perk-card">
                    <div class="dt-perk-icon-wrap">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
                        </svg>
                    </div>
                    <div class="dt-perk-text">
                        <h4 class="dt-perk-title">VIP WhatsApp Concierge</h4>
                        <p class="dt-perk-desc">Live styling advice &amp; custom quotes</p>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <!-- ════ MAIN 4-COLUMN BRAND GRID ════ -->
    <div class="dt-footer-container">
        <div class="dt-footer-grid">
            <!-- Col 1: Brand Heritage & Atelier -->
            <div class="dt-footer-col brand-col">
                <div class="dt-footer-brand-wrap">
                    <a href="/" class="dt-footer-logo-link">
                        <span class="dt-footer-logo-main">DT BRAND'S</span>
                        <span class="dt-footer-logo-sub">JAI HANUMAN TEX &bull; SURAT</span>
                    </a>
                    <p class="dt-footer-desc">
                        Surat's foremost ethnic manufacturing atelier. Weaving timeless royal Banarasi, Kanjivaram, and Paithani handlooms alongside contemporary designer kurti sets and bridal ensembles with authentic tested zari.
                    </p>
                </div>
                
                <div class="dt-footer-trust-badges">
                    <span class="dt-trust-tag">
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 2l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"></path></svg>
                        <span>Silk Mark Certified</span>
                    </span>
                    <span class="dt-trust-tag">
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M3 21h18M3 7v14M21 7v14M6 7V3h12v4"></path></svg>
                        <span>Surat Mill Direct</span>
                    </span>
                </div>

                <!-- Social Follow Icons -->
                <div class="dt-footer-socials">
                    <a href="https://wa.me/917046363528" target="_blank" rel="noopener noreferrer" class="dt-social-link wa" aria-label="Official WhatsApp">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12c0 1.95.56 3.77 1.53 5.31L2 22l4.82-1.5C8.32 21.46 10.1 22 12 22c5.52 0 10-4.48 10-10S17.52 2 12 2zm5.42 14.19c-.23.64-1.32 1.25-1.84 1.32-.48.06-1.1.1-3.23-.78-2.56-1.06-4.22-3.66-4.35-3.83-.13-.17-1.04-1.38-1.04-2.63 0-1.25.66-1.86.89-2.12.23-.26.51-.32.68-.32.17 0 .34 0 .49.01.16.01.37-.06.58.44.22.53.75 1.83.82 1.96.07.13.11.29.02.47-.09.18-.14.29-.27.45-.13.16-.28.36-.4.48-.13.13-.26.28-.11.54.15.26.67 1.11 1.44 1.79.99.88 1.82 1.16 2.08 1.29.26.13.41.11.56-.06.15-.17.65-.76.82-1.02.17-.26.34-.22.58-.13.24.09 1.52.72 1.78.85.26.13.43.19.49.3.06.11.06.66-.17 1.3z"/></svg>
                    </a>
                    <a href="https://instagram.com" target="_blank" rel="noopener noreferrer" class="dt-social-link ig" aria-label="Instagram">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line></svg>
                    </a>
                    <a href="https://facebook.com" target="_blank" rel="noopener noreferrer" class="dt-social-link fb" aria-label="Facebook">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path></svg>
                    </a>
                    <a href="https://youtube.com" target="_blank" rel="noopener noreferrer" class="dt-social-link yt" aria-label="YouTube">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z"></path><polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" fill="#181512"></polygon></svg>
                    </a>
                </div>
            </div>

            <!-- Col 2: Royal Collections (Real Category & Sub-Category Mapping) -->
            <?php
            $realCategories = [];
            if (class_exists('\DTBrand\ProductCatalog')) {
                $realCategories = \DTBrand\ProductCatalog::getCategoriesWithDetails();
            }
            if (empty($realCategories)) {
                $realCategories = [
                    ['name' => 'Designer Kurti Sets', 'slug' => 'kurti', 'sub' => 'Anarkali & Straight', 'products_count' => 0],
                    ['name' => 'Banarasi Kadwa Weaves', 'slug' => 'banarasi-silk', 'sub' => 'Katan & Georgette', 'products_count' => 0],
                    ['name' => 'Kanjivaram Silk Sarees', 'slug' => 'kanjivaram-silk', 'sub' => 'Korvai Pure Zari', 'products_count' => 0],
                    ['name' => 'Yeola Paithani Handlooms', 'slug' => 'paithani-handloom', 'sub' => 'Muniya & Peacock Border', 'products_count' => 0],
                    ['name' => 'Chanderi & Organza Tissue', 'slug' => 'chanderi-silk', 'sub' => 'Pastel Floral Zari', 'products_count' => 0],
                    ['name' => 'Bridal & Festive Lehengas', 'slug' => 'bridal-lehengas', 'sub' => 'Velvet & Zardozi', 'products_count' => 0],
                    ['name' => 'Patola Silk Heritage', 'slug' => 'patola-heritage', 'sub' => 'Double Ikat Weaves', 'products_count' => 0],
                ];
            }
            ?>
            <div class="dt-footer-col dt-footer-accordion">
                <button type="button" class="dt-footer-acc-head" onclick="toggleDtFooterAcc(this)" aria-expanded="false">
                    <span class="dt-footer-title-text">
                        <span class="dt-acc-title-main">Royal Collections</span>
                        <span class="dt-footer-title-line"></span>
                    </span>
                    <svg class="dt-acc-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#D4AF37" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                </button>
                <div class="dt-footer-acc-body">
                    <ul class="dt-footer-links">
                        <?php 
                        $catLimit = 7;
                        $i = 0;
                        foreach ($realCategories as $rc): 
                            if ($i >= $catLimit) break;
                            $cName = $rc['name'] ?? '';
                            if ($cName === '' || strtolower($cName) === 'all') continue;
                            $cSub = !empty($rc['sub']) ? $rc['sub'] : (!empty($rc['description']) ? $rc['description'] : '');
                            $cCount = (int)($rc['products_count'] ?? 0);
                            $i++;
                        ?>
                        <li>
                            <a href="/shop.php?category=<?= urlencode($cName) ?>">
                                <span class="dt-sub-label">
                                    <span class="dt-sub-dot"></span>
                                    <span class="dt-cat-name"><?= htmlspecialchars($cName) ?></span>
                                    <?php if (!empty($cSub)): ?>
                                    <span class="dt-subcat-hint">• <?= htmlspecialchars($cSub) ?></span>
                                    <?php endif; ?>
                                </span>
                                <?php if ($cCount > 0): ?>
                                <span class="dt-cat-badge"><?= $cCount ?></span>
                                <?php else: ?>
                                <svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                                <?php endif; ?>
                            </a>
                        </li>
                        <?php endforeach; ?>
                        <li>
                            <a href="/shop.php" class="dt-view-all-link">
                                <span class="dt-sub-label"><span class="dt-sub-dot gold"></span>Browse All 2026 Collections</span>
                                <svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                            </a>
                        </li>
                    </ul>
                </div>
            </div>

            <!-- Col 3: Business, Reseller & Wholesale (Mobile Accordion) -->
            <div class="dt-footer-col dt-footer-accordion">
                <button type="button" class="dt-footer-acc-head" onclick="toggleDtFooterAcc(this)" aria-expanded="false">
                    <span class="dt-footer-title-text">
                        <span class="dt-acc-title-main">B2B &amp; Partner Desk</span>
                        <span class="dt-footer-title-line"></span>
                    </span>
                    <svg class="dt-acc-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#D4AF37" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                </button>
                <div class="dt-footer-acc-body">
                    <ul class="dt-footer-links">
                        <li>
                            <a href="/wholesale.php">
                                <span class="dt-sub-label"><span class="dt-sub-dot"></span>Wholesale B2B Catalog</span>
                                <svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                            </a>
                        </li>
                        <li>
                            <a href="/reseller.php">
                                <span class="dt-sub-label"><span class="dt-sub-dot"></span>Zero-Investment Reseller Hub</span>
                                <svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                            </a>
                        </li>
                        <li>
                            <a href="/retailer.php">
                                <span class="dt-sub-label"><span class="dt-sub-dot"></span>Boutique &amp; Retailer Portal</span>
                                <svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                            </a>
                        </li>
                        <li>
                            <a href="/wholesale.php#bale-pricing">
                                <span class="dt-sub-label"><span class="dt-sub-dot"></span>Bale Lot Volume Slab Rates</span>
                                <svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                            </a>
                        </li>
                        <li>
                            <a href="/account.php">
                                <span class="dt-sub-label"><span class="dt-sub-dot"></span>Partner Account Login</span>
                                <svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                            </a>
                        </li>
                        <li>
                            <a href="/track.php">
                                <span class="dt-sub-label"><span class="dt-sub-dot"></span>Live Order &amp; Dispatch Tracking</span>
                                <svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                            </a>
                        </li>
                        <li>
                            <a href="/shipping.php">
                                <span class="dt-sub-label"><span class="dt-sub-dot"></span>GST Billing &amp; Transport Logistics</span>
                                <svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                            </a>
                        </li>
                        <li>
                            <a href="https://wa.me/917046363528?text=Hello%20DT%20Brand%20Team,%20I%20want%20to%20register%20as%20a%20wholesale%20buyer." target="_blank" rel="noopener noreferrer" class="dt-view-all-link">
                                <span class="dt-sub-label"><span class="dt-sub-dot gold"></span>Request Mill Dealership</span>
                                <svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                            </a>
                        </li>
                    </ul>
                </div>
            </div>

            <!-- Col 4: Atelier Concierge & Direct Contact (Mobile Accordion) -->
            <div class="dt-footer-col contact-col dt-footer-accordion">
                <button type="button" class="dt-footer-acc-head" onclick="toggleDtFooterAcc(this)" aria-expanded="false">
                    <span class="dt-footer-title-text">
                        <span class="dt-acc-title-main">Atelier Concierge</span>
                        <span class="dt-footer-title-line"></span>
                    </span>
                    <svg class="dt-acc-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#D4AF37" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                </button>
                <div class="dt-footer-acc-body">
                    <div class="dt-footer-contact-list">
                        <a href="https://maps.google.com/?q=Surat+Textile+Market+Ring+Road+Surat+Gujarat" target="_blank" rel="noopener noreferrer" class="dt-contact-card">
                            <div class="dt-contact-icon-box">
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#D4AF37" stroke-width="2.2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                            </div>
                            <div class="dt-contact-text">
                                <strong class="dt-contact-label">Manufacturing Atelier</strong>
                                <span class="dt-contact-val"><?= htmlspecialchars($footerShowroom) ?></span>
                            </div>
                            <svg class="dt-contact-arrow" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </a>

                        <a href="tel:+<?= htmlspecialchars($footerCleanPhone) ?>" class="dt-contact-card">
                            <div class="dt-contact-icon-box">
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#D4AF37" stroke-width="2.2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                            </div>
                            <div class="dt-contact-text">
                                <strong class="dt-contact-label">Helpline Desk</strong>
                                <span class="dt-contact-val highlight"><?= htmlspecialchars($footerPhone) ?></span>
                            </div>
                            <span class="dt-call-badge">Call Now</span>
                        </a>

                        <?php if ($footerEmail !== '' && stripos($footerEmail, 'yourdomain.com') === false): ?>
                        <a href="mailto:<?= htmlspecialchars($footerEmail) ?>" class="dt-contact-card">
                            <div class="dt-contact-icon-box">
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#D4AF37" stroke-width="2.2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                            </div>
                            <div class="dt-contact-text">
                                <strong class="dt-contact-label">Official Email</strong>
                                <span class="dt-contact-val"><?= htmlspecialchars($footerEmail) ?></span>
                            </div>
                            <svg class="dt-contact-arrow" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </a>
                        <?php endif; ?>
                    </div>

                    <a href="https://wa.me/<?= htmlspecialchars($footerCleanPhone) ?>?text=<?= urlencode('Hello DT Brand Stylist, I need assistance with catalog products.') ?>" target="_blank" rel="noopener noreferrer" class="dt-btn dt-btn-emerald dt-footer-wa-btn">
                        <div class="dt-wa-btn-icon">
                            <svg viewBox="0 0 24 24" width="20" height="20" fill="#FFFFFF"><path d="M12 2C6.48 2 2 6.48 2 12c0 1.95.56 3.77 1.53 5.31L2 22l4.82-1.5C8.32 21.46 10.1 22 12 22c5.52 0 10-4.48 10-10S17.52 2 12 2zm5.42 14.19c-.23.64-1.32 1.25-1.84 1.32-.48.06-1.1.1-3.23-.78-2.56-1.06-4.22-3.66-4.35-3.83-.13-.17-1.04-1.38-1.04-2.63 0-1.25.66-1.86.89-2.12.23-.26.51-.32.68-.32.17 0 .34 0 .49.01.16.01.37-.06.58.44.22.53.75 1.83.82 1.96.07.13.11.29.02.47-.09.18-.14.29-.27.45-.13.16-.28.36-.4.48-.13.13-.26.28-.11.54.15.26.67 1.11 1.44 1.79.99.88 1.82 1.16 2.08 1.29.26.13.41.11.56-.06.15-.17.65-.76.82-1.02.17-.26.34-.22.58-.13.24.09 1.52.72 1.78.85.26.13.43.19.49.3.06.11.06.66-.17 1.3z"/></svg>
                        </div>
                        <span class="dt-wa-btn-label">Chat with Master Stylist</span>
                        <span class="dt-wa-live-pill"><span class="dt-wa-live-dot"></span> LIVE</span>
                    </a>
                </div>
            </div>
        </div>

        <!-- ════ BOTTOM COPYRIGHT & PAYMENT STRIP ════ -->
        <div class="dt-footer-bottom-strip">
            <div class="dt-footer-bottom-flex">
                <p class="dt-footer-copy">
                    &copy; <?= date('Y') ?> <strong>DT Brand's &bull; Jai Hanuman Tex</strong>. All rights reserved. Direct Surat Handloom Manufacturer.
                </p>

                <div class="dt-footer-bottom-links">
                    <a href="/privacy.php">Privacy Policy</a>
                    <span class="dt-sep">&bull;</span>
                    <a href="/terms.php">Terms of Wholesale</a>
                    <span class="dt-sep">&bull;</span>
                    <a href="/track.php">Track Order</a>
                    <span class="dt-sep">&bull;</span>
                    <a href="/shipping.php">Shipping &amp; Logistics</a>
                    <span class="dt-sep">&bull;</span>
                    <a href="/contact.php">Contact Atelier</a>
                </div>

                <div class="dt-footer-pay-badges">
                    <span class="dt-pay-pill"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>256-bit SSL</span>
                    <span class="dt-pay-pill"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path></svg>UPI</span>
                    <span class="dt-pay-pill"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>Cards</span>
                    <span class="dt-pay-pill"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><line x1="2" y1="20" x2="22" y2="20"></line><line x1="12" y1="2" x2="2" y2="7"></line><line x1="12" y1="2" x2="22" y2="7"></line><line x1="2" y1="7" x2="22" y2="7"></line><line x1="6" y1="10" x2="6" y2="17"></line><line x1="10" y1="10" x2="10" y2="17"></line><line x1="14" y1="10" x2="14" y2="17"></line><line x1="18" y1="10" x2="18" y2="17"></line></svg>NetBanking</span>
                </div>
            </div>
        </div>
    </div>

    <!-- ════ MOBILE ACCORDION INTERACTION ENGINE ════ -->
    <script>
    function toggleDtFooterAcc(btn) {
        if (window.innerWidth > 1024) return;
        var col = btn.closest('.dt-footer-accordion');
        if (!col) return;
        var isOpen = col.classList.contains('is-open');
        
        // Optional: close other accordions for sleek single-open behavior on mobile
        var allAccs = document.querySelectorAll('.dt-footer-accordion');
        allAccs.forEach(function(item) {
            if (item !== col) {
                item.classList.remove('is-open');
                var h = item.querySelector('.dt-footer-acc-head');
                if (h) h.setAttribute('aria-expanded', 'false');
            }
        });

        col.classList.toggle('is-open', !isOpen);
        btn.setAttribute('aria-expanded', !isOpen ? 'true' : 'false');
    }
    </script>
    <script src="/assets/js/dt-footer-live.js?v=<?= @filemtime(__DIR__ . '/../assets/js/dt-footer-live.js') ?: '1.0.0' ?>" defer></script>
</footer>
<?php if (is_file(__DIR__ . '/ai_help_widget.php')) { include_once __DIR__ . '/ai_help_widget.php'; } ?>

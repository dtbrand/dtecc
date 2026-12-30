<?php
/**
 * index.php — DT Brand's & Jai Hanuman Tex — Premium Ethnic E-Commerce Homepage
 * ─────────────────────────────────────────────────────────────────────────────
 * INSTALL GUARD: Redirects to installer if site has not been set up yet.
 */

// ─── INSTALL GUARD ─────────────────────────────────────────────────────────
if (!file_exists(__DIR__ . '/.installed')) {
    header('Location: install.php');
    exit;
}
// ───────────────────────────────────────────────────────────────────────────

require_once __DIR__ . '/src/ProductCatalog.php';
require_once __DIR__ . '/src/Database.php';
require_once __DIR__ . '/src/Auth.php';

use DTBrand\ProductCatalog;
use DTBrand\Database;
use DTBrand\Auth;

// ── Dynamic Database-First Catalog Loader with Verified Live DB Role ──
$authContext = Auth::resolveVerifiedUserRole();
$currentUser = $authContext['user'];
$currentUserRole = $authContext['role'];

$products = ProductCatalog::getForRole($currentUserRole);

$dbCategories = [];
$dbApprovedReviews = [];
$db = Database::getConnection();
if ($db !== null && !Database::isMockMode()) {
    try {
        $dbCategories = Database::query("SELECT * FROM categories WHERE status = 'active' ORDER BY display_order ASC");
    } catch (\Exception $e) {}
    try {
        $dbApprovedReviews = Database::query("SELECT r.*, p.title AS product_title FROM reviews r LEFT JOIN products p ON p.id = r.product_id WHERE r.status = 'approved' ORDER BY r.id DESC LIMIT 6");
    } catch (\Exception $e) {}
}
$csrfToken = Auth::generateCsrfToken();

$categoriesList = [];
$categoriesDetails = ProductCatalog::getCategoriesWithDetails();
if (!empty($dbCategories)) {
    foreach ($dbCategories as $idx => $c) {
        $cName = $c['name'];
        $cCount = count(ProductCatalog::filter(['category' => $cName, 'role' => $currentUserRole]));
        $rawImg = trim((string)($c['image'] ?? ''));
        $isMissingAsset = ($rawImg === '' || preg_match('#/(category-sarees|hero-banner)\.png$#i', $rawImg) || (strpos($rawImg, '/assets/') === 0 && !is_file(__DIR__ . $rawImg)));
        if ($isMissingAsset) {
            $detailMatch = null;
            foreach ($categoriesDetails as $cd) {
                if (strcasecmp((string)($cd['name'] ?? ''), $cName) === 0 && !empty($cd['img'])) {
                    $detailMatch = $cd['img'];
                    break;
                }
            }
            $rawImg = $detailMatch ?: ('/assets/images/product' . (($idx % 8) + 1) . '.png');
        }
        $categoriesList[] = [
            'name' => $cName,
            'slug' => $c['slug'] ?? strtolower(str_replace(' ', '-', $cName)),
            'count' => $cCount . ($cCount === 1 ? ' Design' : ' Designs'),
            'img' => $rawImg,
            'price_from' => 'Direct Surat Wholesale',
            'badge' => 'Verified Mill',
            'tagline' => !empty($c['description']) ? (strlen($c['description']) > 40 ? substr($c['description'], 0, 40) . '...' : $c['description']) : 'Authentic Collection'
        ];
    }
}

if (empty($categoriesList)) {
    $fallbackCats = ProductCatalog::getCategories();
    foreach ($fallbackCats as $idx => $cName) {
        $cCount = count(ProductCatalog::filter(['category' => $cName, 'role' => $currentUserRole]));
        $categoriesList[] = [
            'name' => $cName,
            'slug' => strtolower(str_replace(' ', '-', $cName)),
            'count' => $cCount . ($cCount === 1 ? ' Design' : ' Designs'),
            'img' => '/assets/images/product' . (($idx % 8) + 1) . '.png',
            'price_from' => 'Direct Surat Wholesale',
            'badge' => 'Verified Mill',
            'tagline' => 'Handcrafted Authentic Weaves'
        ];
    }
}

$total_products = count($products);
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="description" content="Shop direct from Surat manufacturers — sarees, kurtis, lehengas, suits, reseller margins & wholesale lots at DT Brand's." />
    <title>DT Brand's — Premium Ethnic Wear, Reseller & Wholesale Hub</title>

    <?php
        $__idxEnvUrl = rtrim((string)(getenv('APP_URL') ?: ''), '/');
        if ($__idxEnvUrl !== '' && stripos($__idxEnvUrl, 'yourdomain.com') === false) {
            $__idxOrigin = $__idxEnvUrl;
        } else {
            $__idxHost = trim((string)($_SERVER['HTTP_HOST'] ?? ''));
            $__idxOrigin = ($__idxHost !== '' && preg_match('/^[a-zA-Z0-9.\-:\[\]]+$/', $__idxHost)) ? ('https://' . $__idxHost) : '';
        }
        $__idxOriginAttr = htmlspecialchars($__idxOrigin, ENT_QUOTES, 'UTF-8');
        $__idxOriginJson = json_encode($__idxOrigin . '/', JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
        $__idxLogoJson = json_encode($__idxOrigin . '/assets/images/logo.png', JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
        $__idxSearchJson = json_encode($__idxOrigin . '/shop?q={search_term_string}', JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
    ?>
    <!-- ════ OPEN GRAPH & SOCIAL PREVIEW ENGINE ════ -->
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="DT Brand's &amp; Jai Hanuman Tex">
    <meta property="og:title" content="DT Brand's — Direct Surat Handloom Ethnic Wear Manufacturer">
    <meta property="og:description" content="Shop direct from Surat weavers & manufacturers — sarees, kurtis, lehengas, suits, reseller margins & wholesale lots at DT Brand's.">
    <meta property="og:url" content="<?= $__idxOriginAttr ?>/">
    <meta property="og:image" content="<?= $__idxOriginAttr ?>/assets/images/logo.png">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="DT Brand's — Direct Surat Handloom Ethnic Wear Manufacturer">
    <meta name="twitter:description" content="Shop direct from Surat weavers & manufacturers — sarees, kurtis, lehengas, suits, reseller margins & wholesale lots at DT Brand's.">

    <!-- ════ SCHEMA.ORG RICH SNIPPET STRUCTURED DATA ════ -->
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "ClothingStore",
      "name": "DT Brand's & Jai Hanuman Tex",
      "url": <?= $__idxOriginJson ?>,
      "logo": <?= $__idxLogoJson ?>,
      "description": "Direct Surat Handloom Ethnic Wear Manufacturer, Wholesaler and Reseller Hub.",
      "telephone": "+91-70463-63528",
      "priceRange": "₹₹",
      "address": {
        "@type": "PostalAddress",
        "addressLocality": "Surat",
        "addressRegion": "Gujarat",
        "addressCountry": "IN"
      },
      "potentialAction": {
        "@type": "SearchAction",
        "target": <?= $__idxSearchJson ?>,
        "query-input": "required name=search_term_string"
      }
    }
    </script>

    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet" media="print" onload="this.media='all'" />

    <link rel="manifest" href="/manifest.json?v=5">
    <meta name="theme-color" content="#14110E">
    <link rel="apple-touch-icon" href="/assets/images/icon-192.png?v=3">
    <meta name="csrf-token" content="<?= htmlspecialchars($csrfToken, ENT_QUOTES, 'UTF-8') ?>">
    <link rel="stylesheet" href="/assets/css/home.css?v=<?php echo @filemtime(__DIR__ . '/assets/css/home.css') ?: '3.2.1'; ?>">
    <style>
        body { font-family: 'Inter', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility; letter-spacing: -0.011em; }
    </style>

    <!-- ════════════ GLOBAL DATA BOOTSTRAP ════════════ -->
    <script>
        window.DT_CSRF_TOKEN = <?= json_encode($csrfToken, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;
        window.DT_CURRENT_USER = <?= json_encode($currentUser ? ['id' => (int)$currentUser['id'], 'name' => (string)($currentUser['name'] ?? ''), 'type' => $currentUserRole] : null, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;
        window.currentUserRole = <?= json_encode($currentUserRole, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>;
        window.isWholesaleUser = <?= $currentUserRole === 'wholesale' ? 'true' : 'false' ?>;
        window.shopProductsData = <?php echo json_encode(array_values($products), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT); ?>;
        window.allProducts = window.shopProductsData;
        <?php $GLOBALS['dt_all_products_bootstrapped'] = true; ?>
        window.catalogProducts = window.allProducts;
        window.products = window.allProducts;
        window.allCategories = <?php echo json_encode($categoriesDetails); ?>;
        window.openQuickView = function(id) { if(typeof window.openQV === 'function') window.openQV(id); };
        window.openQuickViewModal = function(id) { if(typeof window.openQV === 'function') window.openQV(id); };
    </script>
</head>
<body>

<!-- ════════════ SECTION 1: EXISTING HEADER PARTIAL ════════════ -->
<?php include_once __DIR__ . '/includes/shopheader.php'; ?>

<div class="page-wrapper">

    <!-- ════════════ SECTION 1.5: COYU LUXURY HERO VIDEO BANNER SLIDER ════════════ -->
    <section class="coyu-hero-video-section" aria-label="Featured Collection Banner">
        <div class="coyu-hero-video-container">
            <div class="coyu-video-slider" id="coyuHeroVideoSlider">
                <div class="coyu-video-track">

                    <!-- Slide 1: Primary Brand Showcase -->
                    <div class="coyu-video-slide active" data-slide-index="0">
                        <div class="coyu-video-slide-media">
                            <img src="/assets/images/product1.png" alt="Curated Fresh Always on Trend" class="coyu-video-poster" fetchpriority="high" decoding="async" />
                        </div>
                        <div class="coyu-video-overlay"></div>
                        <div class="coyu-slide-content">
                            <span class="coyu-slide-badge"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>NEW ARRIVALS 2026</span>
                            <h1 class="coyu-slide-slogan">Curated. Fresh. Always on Trend.</h1>
                            <p class="coyu-slide-sub">Direct Surat Mill Weaves • Pure Silk, Handloom Korvai & Festive Craftsmanship</p>
                            <div class="coyu-slide-cta-row">
                                <a href="/shop" class="coyu-slide-cta-primary">
                                    <span>Explore Collection</span>
                                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                                </a>
                                <button type="button" class="coyu-slide-cta-secondary" onclick="if(typeof window.openReelsModal==='function') window.openReelsModal(0);">
                                    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                                    <span>Watch Live Draping</span>
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- Slide 2: Surat Wholesale & Reseller Advantage -->
                    <div class="coyu-video-slide" data-slide-index="1">
                        <div class="coyu-video-slide-media">
                            <img src="/assets/images/product2.png" alt="Surat Mill Factory Rates" class="coyu-video-poster" loading="lazy" decoding="async" />
                        </div>
                        <div class="coyu-video-overlay"></div>
                        <div class="coyu-slide-content">
                            <span class="coyu-slide-badge"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>FACTORY DIRECT B2B</span>
                            <h2 class="coyu-slide-slogan">Surat Factory Rates. Zero Middlemen.</h2>
                            <p class="coyu-slide-sub">Wholesale Single Saree & Bulk Booking • Resell with 40%+ Profit Margins</p>
                            <div class="coyu-slide-cta-row">
                                <a href="/reseller" class="coyu-slide-cta-primary">
                                    <span>Start Reselling</span>
                                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                                </a>
                                <a href="https://api.whatsapp.com/send?phone=917046363528&text=Namaste%20DT%20Brand%2C%20I%20want%20to%20place%20a%20Wholesale%20order" target="_blank" rel="noopener noreferrer" class="coyu-slide-cta-secondary" style="background:#15803D;border-color:#16A34A;">
                                    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2z"/></svg>
                                    <span>WhatsApp Orders</span>
                                </a>
                            </div>
                        </div>
                    </div>

                </div>

                <!-- Desktop Prev / Next Nav Arrows -->
                <button type="button" class="coyu-slider-arrow prev" aria-label="Previous Slide">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="15 18 9 12 15 6"></polyline></svg>
                </button>
                <button type="button" class="coyu-slider-arrow next" aria-label="Next Slide">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </button>

                <!-- Sound Mute/Unmute Toggle -->
                <button type="button" class="coyu-sound-toggle" aria-label="Toggle Video Audio" title="Toggle Sound">
                    <svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>
                </button>

                <!-- Slider Indicators / Progress Bars -->
                <div class="coyu-slider-indicators">
                    <div class="coyu-indicator-bar active" data-index="0"><div class="coyu-indicator-fill"></div></div>
                    <div class="coyu-indicator-bar" data-index="1"><div class="coyu-indicator-fill"></div></div>
                </div>
            </div>
        </div>
    </section>

    <!-- ════════════ SECTION 2: QUICK ACCESS BAR (COYU ROUNDED OVERLAP CARD SHEET) ════════════ -->
    <section class="home-quick-access-section" aria-label="Quick Access">
        <div class="home-section-container">
            <div class="quick-access-grid">
                <a href="#section-trending" class="quick-card card-shop" onclick="var t=document.getElementById('section-trending');if(t){t.scrollIntoView({behavior:'smooth'});return false;}window.location.href='/shop';return false;">
                    <div class="quick-card-icon-wrap icon-shop">
                        <svg viewBox="0 0 24 24" class="quick-card-svg"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                    </div>
                    <div class="quick-card-info">
                        <span class="quick-card-badge badge-shop">Storefront</span>
                        <h3 class="quick-card-title">Shop Collection</h3>
                        <p class="quick-card-sub" id="quickShopSub">Latest 2026 Ethnic Wear</p>
                    </div>
                    <span class="quick-card-arrow" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </span>
                </a>

                <a href="/reseller" class="quick-card card-reseller">
                    <div class="quick-card-icon-wrap icon-reseller">
                        <svg viewBox="0 0 24 24" class="quick-card-svg"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                    </div>
                    <div class="quick-card-info">
                        <span class="quick-card-badge badge-reseller">Zero Investment</span>
                        <h3 class="quick-card-title">Start Reselling</h3>
                        <p class="quick-card-sub" id="quickResellerSub">Earn Margins on WhatsApp</p>
                    </div>
                    <span class="quick-card-arrow" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </span>
                </a>

                <a href="/wholesale" class="quick-card card-wholesale">
                    <div class="quick-card-icon-wrap icon-wholesale">
                        <svg viewBox="0 0 24 24" class="quick-card-svg"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                    </div>
                    <div class="quick-card-info">
                        <span class="quick-card-badge badge-wholesale">Factory Rates</span>
                        <h3 class="quick-card-title">Buy Wholesale</h3>
                        <p class="quick-card-sub" id="quickWholesaleSub">Bulk Lots & Quantity Slabs</p>
                    </div>
                    <span class="quick-card-arrow" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </span>
                </a>

                <a href="#section-deals" class="quick-card card-offers" onclick="var d=document.getElementById('section-deals');if(d&&d.style.display!=='none'){d.scrollIntoView({behavior:'smooth'});return false;}window.location.href='/shop.php?sort=discount';return false;">
                    <div class="quick-card-icon-wrap icon-offers">
                        <svg viewBox="0 0 24 24" class="quick-card-svg"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
                    </div>
                    <div class="quick-card-info">
                        <span class="quick-card-badge badge-offers" id="quickOffersBadge">Special Offers</span>
                        <h3 class="quick-card-title">Special Offers</h3>
                        <p class="quick-card-sub" id="quickOffersSub">Live Flash Deals</p>
                    </div>
                    <span class="quick-card-arrow" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </span>
                </a>
            </div>
        </div>
    </section>

    <!-- ════════════ SECTION 5: SHOP BY CATEGORY (SMART LUXURY SCROLL RAIL) ════════════ -->
    <section class="home-section home-category-section" id="section-categories">
        <div class="home-section-container">
            <div class="home-section-header home-cat-section-header">
                <div>
                    <span class="home-section-tag"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>CURATED ETHNIC COLLECTIONS</span>
                    <h2 class="home-section-title">Shop By Category</h2>
                </div>
                <div class="home-cat-header-actions">
                    <!-- Carousel Navigation Controls -->
                    <div class="home-cat-arrows-group">
                        <button type="button" class="home-cat-scroll-arrow prev" id="catScrollPrevBtn" onclick="if(typeof scrollCatRail==='function') scrollCatRail(-1);" aria-label="Previous categories">
                            <svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"></polyline></svg>
                        </button>
                        <button type="button" class="home-cat-scroll-arrow next" id="catScrollNextBtn" onclick="if(typeof scrollCatRail==='function') scrollCatRail(1);" aria-label="Next categories">
                            <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </button>
                    </div>
                </div>
            </div>

            <!-- Smart Horizontal Scroll Rail -->
            <div class="home-cat-carousel-wrap">
                <div class="home-cat-scroll-track" id="homeCatScrollTrack">
                    <?php foreach ($categoriesList as $cat): ?>
                    <article class="home-cat-card" onclick="window.location.href='/shop.php?category=<?= urlencode($cat['name']) ?>';" role="button" tabindex="0">
                        <div class="home-cat-card-img-wrap">
                            <img src="<?= $cat['img'] ?>" alt="<?= $cat['name'] ?>" loading="lazy" class="home-cat-card-img" />
                        </div>
                        <div class="home-cat-card-body">
                            <h3 class="home-cat-card-name"><?= $cat['name'] ?></h3>
                            <p class="home-cat-card-tagline"><?= $cat['tagline'] ?? 'Exclusive Collection' ?></p>
                            <div class="home-cat-card-footer">
                                <span class="home-cat-card-count"><?= $cat['count'] ?></span>
                                <span class="home-cat-explore-btn">Explore &rsaquo;</span>
                            </div>
                        </div>
                    </article>
                    <?php endforeach; ?>
                </div>

                <!-- Custom Scroll Progress Bar -->
                <div class="home-cat-scrollbar-track" id="homeCatScrollbarTrack">
                    <div class="home-cat-scrollbar-thumb" id="homeCatScrollbarThumb"></div>
                </div>
            </div>
        </div>
    </section>

    <!-- ════════════ SECTION 6: TRENDING NOW (MAIN STOREFRONT LISTING) ════════════ -->
    <?php if (!empty($products)): ?>
    <section class="home-section home-trending-section" id="section-trending">
        <div class="home-section-container">
            <div class="home-section-header home-trending-section-header">
                <div class="trending-header-copy">
                    <span class="home-section-tag trending-tag"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 3z"></path></svg>HOTTEST PICKS</span>
                    <h2 class="home-section-title">Trending Now</h2>
                    <p class="trending-section-subtitle">Handpicked weaves loved this week</p>
                </div>
                <div class="home-trending-header-actions">
                    <!-- Carousel Navigation Controls -->
                    <div class="home-trending-arrows-group">
                        <button type="button" class="trending-scroll-arrow prev" id="trendingScrollPrevBtn" onclick="if(typeof scrollTrendingRail==='function') scrollTrendingRail(-1);" aria-label="Previous products">
                            <svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"></polyline></svg>
                        </button>
                        <button type="button" class="trending-scroll-arrow next" id="trendingScrollNextBtn" onclick="if(typeof scrollTrendingRail==='function') scrollTrendingRail(1);" aria-label="Next products">
                            <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </button>
                    </div>
                    <a href="/shop.php?sort=trending" class="trending-view-all-pill" aria-label="Explore all trending products">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                    </a>
                </div>
            </div>

            <!-- Products 1-Line Continuous Rail -->
            <div class="trending-rail-container">
                <div class="products-grid products-scroll-rail" id="productsGrid" role="list">
            <?php foreach ($products as $p): ?>
            <?php
                $badge_class = !empty($p['badge']) ? 'badge-'.strtolower(preg_replace('/[^a-z0-9]/', '', $p['badge'])) : '';
                $pCols = !empty($p['colors']) ? $p['colors'] : [$p['color']];
                $pSizes = !empty($p['size']) ? $p['size'] : ['Free Size'];
                $pImg = !empty($p['image']) ? (string)$p['image'] : ProductCatalog::NO_IMAGE;
            ?>
            <article class="product-card" role="listitem" data-product-id="<?= $p['id'] ?>" data-sku="<?= htmlspecialchars((string)($p['sku'] ?? '')) ?>" data-selling-type="<?= htmlspecialchars((string)($p['selling_type'] ?? 'single_piece')) ?>" data-is-featured="<?= !empty($p['is_featured']) ? '1' : '0' ?>" data-is-bestseller="<?= !empty($p['is_bestseller']) ? '1' : '0' ?>" data-is-new-arrival="<?= !empty($p['is_new_arrival']) ? '1' : '0' ?>" data-category="<?= htmlspecialchars($p['category']) ?>" data-subcategory="<?= htmlspecialchars((string)($p['sub_category'] ?? ($p['subcategory'] ?? ''))) ?>" data-price="<?= $p['price'] ?>" data-color="<?= htmlspecialchars($p['color']) ?>" data-size="<?= htmlspecialchars(implode(',', $pSizes)) ?>" data-fabric="<?= htmlspecialchars((string)($p['fabric'] ?? '')) ?>" data-stock="<?= !empty($p['in_stock']) ? 'In Stock' : 'Pre-Order' ?>" data-discount="<?= $p['discount'] ?>">
                <div class="card-image-wrap">
                    <a href="/product.php?id=<?= $p['id'] ?>" style="display:block;width:100%;height:100%;">
                        <img src="<?= htmlspecialchars($pImg) ?>" alt="<?= htmlspecialchars($p['name']) ?>" class="card-img" loading="lazy" onerror="this.onerror=null; this.src='/assets/images/no-image.svg';" />
                    </a>

                    <?php if (!empty($p['badge'])): ?>
                    <span class="card-badge <?= $badge_class ?>"><?= htmlspecialchars($p['badge']) ?></span>
                    <?php endif; ?>

                    <button class="card-wishlist-btn" data-id="<?= $p['id'] ?>" aria-label="Wishlist <?= htmlspecialchars($p['name']) ?>" onclick="event.preventDefault();event.stopPropagation();if(typeof window.dtToggleWishlist==='function'){window.dtToggleWishlist(<?= $p['id'] ?>);}else if(typeof window.toggleWishlistProduct==='function'){window.toggleWishlistProduct(<?= $p['id'] ?>);}">
                        <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
                    </button>

                    <button type="button" class="card-mobile-qv-btn quick-view-btn" data-id="<?= (int)$p['id'] ?>" aria-label="Quick View" onclick="openQuickViewModal(<?= (int)$p['id'] ?>)">
                        <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                    </button>

                    <div class="card-quick-view" aria-hidden="true">
                        <button type="button" class="quick-view-btn" data-id="<?= (int)$p['id'] ?>" onclick="openQuickViewModal(<?= (int)$p['id'] ?>)">Quick View</button>
                    </div>

                    <!-- 1-Tap Share Button (Opens SmartShare) -->
                    <button type="button" class="card-share-btn" data-id="<?= $p['id'] ?>" aria-label="Share <?= htmlspecialchars($p['name']) ?>" title="Share on WhatsApp" onclick="event.stopPropagation();event.preventDefault();if(typeof window.shareProductCard==='function'){window.shareProductCard(<?= $p['id'] ?>);}">
                        <svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                    </button>

                    <span class="card-cat-photo-tag"><?= htmlspecialchars($p['category']) ?></span>
                </div>

                <div class="card-body">
                    <div class="card-sku-rating-row">
                        <span class="card-sku-text"><?= $p['sku'] ?></span>
                        <span class="card-rating-badge" style="display:inline-flex; align-items:center; gap:4px;"><svg width="10" height="10" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><span><?= number_format($p['rating'], 1) ?> (<?= $p['reviews_count'] ?>)</span></span>
                    </div>

                    <h3 class="card-name">
                        <a href="/product.php?id=<?= $p['id'] ?>">
                            <?= htmlspecialchars($p['name']) ?>
                        </a>
                    </h3>

                    <div class="card-info-text-row">
                        <span class="card-colors-text"><?= count($pCols) ?> <?= count($pCols) === 1 ? 'Colour' : 'Colours' ?></span>
                        <span class="card-sizes-text"><?= htmlspecialchars(implode(', ', $pSizes)) ?></span>
                    </div>

                    <div class="card-price-row">
                        <span class="card-price">₹<?= number_format($p['price']) ?></span>
                        <?php if (!empty($p['old_price'])): ?>
                        <span class="card-old-price">₹<?= number_format($p['old_price']) ?></span>
                        <?php endif; ?>
                        <?php if (!empty($p['discount'])): ?>
                        <span class="card-price-discount"><?= $p['discount'] ?>% OFF</span>
                        <?php endif; ?>
                    </div>

                    <div class="card-btn-row">
                        <button type="button" class="card-add-cart-btn" data-id="<?= $p['id'] ?>" onclick="event.preventDefault();event.stopPropagation();if(typeof window.dtAddToCart==='function'){window.dtAddToCart(<?= $p['id'] ?>);}else if(typeof window.addToCart==='function'){window.addToCart(<?= $p['id'] ?>,1);}">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                            <span>Add to Cart</span>
                        </button>
                    </div>
                </div>
            </article>
            <?php endforeach; ?>
            </div>
        </div>
    </section>
    <?php endif; /* end Trending Now */ ?>

    <!-- ════════════ SECTION 11: DEAL OF THE DAY (WITH COUNTDOWN) ════════════ -->
    <?php
    $dealProducts = array_filter($products, function($p){ return !empty($p['discount']) && (int)$p['discount'] > 0; });
    if (empty($dealProducts)) $dealProducts = $products;
    $dealProducts = array_values($dealProducts);
    ?>
    <?php if (!empty($dealProducts)): ?>
    <section class="home-section home-deals-section" id="section-deals">
        <div class="home-section-container">
            <div class="home-deal-header">
                <div class="deal-header-left">
                    <span class="home-section-tag deal-tag"><span class="deal-live-dot" aria-hidden="true"></span><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>LIMITED TIME FLASH SALE</span>
                    <h2 class="home-section-title deal-section-title">Deal of the Day — Live Flash Offers</h2>
                    <p class="deal-section-subtitle">Handpicked Surat heirloom weaves at limited-window atelier flash pricing</p>
                </div>
                <div class="deal-header-actions">
                    <div class="deal-countdown-box" id="dealCountdownBox">
                        <span class="countdown-label">Ends in</span>
                        <div class="countdown-digits">
                            <span class="cd-box"><strong id="cdHours">08</strong><small>hrs</small></span>
                            <span class="cd-sep">:</span>
                            <span class="cd-box"><strong id="cdMins">45</strong><small>mins</small></span>
                            <span class="cd-sep">:</span>
                            <span class="cd-box"><strong id="cdSecs">20</strong><small>secs</small></span>
                        </div>
                    </div>
                    <div class="deal-slider-arrows">
                        <button type="button" class="deal-nav-arrow deal-nav-prev dt-btn dt-btn-pale" id="dealScrollPrevBtn" onclick="if(typeof scrollDealsRail==='function') scrollDealsRail(-1);" aria-label="Previous deals"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg></button>
                        <button type="button" class="deal-nav-arrow deal-nav-next dt-btn dt-btn-pale" id="dealScrollNextBtn" onclick="if(typeof scrollDealsRail==='function') scrollDealsRail(1);" aria-label="Next deals"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></button>
                    </div>
                </div>
            </div>

            <!-- 1 Line Continuous Scroll on Desktop / Smooth 2-Row Rail on Mobile -->
            <div class="home-deals-grid" id="homeDealsGrid">
                <?php foreach (array_slice($dealProducts, 0, 10) as $p):
                    $dealPrice = (float)($p['price'] ?? 0);
                    $dealMrp = (float)($p['old_price'] ?? 0);
                    $dealSavings = max(0, $dealMrp - $dealPrice);
                    $dealStockQty = (int)($p['stock_qty'] ?? ($p['stock_quantity'] ?? 12));
                    if ($dealStockQty <= 0 && !empty($p['in_stock'])) { $dealStockQty = 8; }
                    $dealFillPct = $dealStockQty <= 5 ? 86 : ($dealStockQty <= 15 ? 68 : ($dealStockQty <= 40 ? 48 : 34));
                    $dealLeftLabel = $dealStockQty <= 10 ? "Only {$dealStockQty} left" : ($dealStockQty <= 30 ? "Fast moving · {$dealStockQty} left" : "{$dealStockQty} in stock");
                ?>
                <div class="home-deal-card" data-product-id="<?= (int)$p['id'] ?>">
                    <div class="deal-card-img-wrap">
                        <span class="deal-card-badge-top">SAVE <?= (int)$p['discount'] ?>%</span>
                        <a href="/product.php?id=<?= (int)$p['id'] ?>" class="deal-card-img-link">
                            <img src="<?= htmlspecialchars((string)$p['image']) ?>" alt="<?= htmlspecialchars((string)$p['name']) ?>" class="deal-card-img" loading="lazy" />
                        </a>
                        <?php if (!empty($p['rating'])): ?>
                        <span class="deal-img-rating-pill" aria-label="Rating <?= htmlspecialchars((string)$p['rating']) ?>">
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="#D4AF37" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                            <span><?= htmlspecialchars((string)$p['rating']) ?></span>
                        </span>
                        <?php endif; ?>
                        <button type="button" class="deal-card-qv-btn" onclick="event.preventDefault();event.stopPropagation();if(typeof window.openQV==='function'){window.openQV(<?= (int)$p['id'] ?>);}" aria-label="Quick view <?= htmlspecialchars((string)$p['name']) ?>" title="Quick View">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                        </button>
                        <button type="button" class="deal-card-wish-btn card-wishlist-btn" data-id="<?= (int)$p['id'] ?>" onclick="event.preventDefault();event.stopPropagation();if(typeof window.dtToggleWishlist==='function'){window.dtToggleWishlist(<?= (int)$p['id'] ?>);}else if(typeof window.toggleWishlistProduct==='function'){window.toggleWishlistProduct(<?= (int)$p['id'] ?>);}" aria-label="Add to wishlist">
                            <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
                        </button>
                    </div>
                    <div class="deal-card-body">
                        <div class="deal-sku-row">
                            <span class="deal-sku-text"><?= htmlspecialchars((string)$p['sku']) ?></span>
                            <?php if ($dealSavings > 0): ?>
                            <span class="deal-save-chip">Save ₹<?= number_format($dealSavings) ?></span>
                            <?php endif; ?>
                        </div>
                        <h4 class="deal-card-title">
                            <a href="/product.php?id=<?= (int)$p['id'] ?>"><?= htmlspecialchars((string)$p['name']) ?></a>
                        </h4>
                        <div class="deal-card-prices">
                            <span class="deal-sale-price">₹<?= number_format($dealPrice) ?></span>
                            <?php if ($dealMrp > $dealPrice): ?>
                            <span class="deal-mrp">₹<?= number_format($dealMrp) ?></span>
                            <?php endif; ?>
                        </div>
                        <div class="deal-stock-bar-wrap">
                            <div class="deal-stock-track">
                                <div class="deal-stock-bar" style="width: <?= $dealFillPct ?>%;"></div>
                            </div>
                            <span class="deal-stock-text"><span class="deal-stock-dot"></span><?= htmlspecialchars($dealLeftLabel) ?></span>
                        </div>
                        <button type="button" class="deal-btn-claim card-add-cart-btn" data-id="<?= (int)$p['id'] ?>" onclick="event.preventDefault();event.stopPropagation();if(typeof window.dtAddToCart==='function'){window.dtAddToCart(<?= (int)$p['id'] ?>);}else if(typeof window.addToCart==='function'){window.addToCart(<?= (int)$p['id'] ?>,1);}">
                            <svg class="deal-btn-bag" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                            <span>Claim Deal</span>
                            <svg class="deal-btn-arrow" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </button>
                    </div>
                </div>
                <?php endforeach; ?>
            </div>
            <div class="deal-rail-footer">
                <div class="deal-rail-progress" aria-hidden="true">
                    <div class="deal-rail-progress-fill" id="dealRailProgressFill"></div>
                </div>
                <a href="/shop.php?sort=discount" class="deal-view-all-link">Explore All Deals <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></a>
            </div>
        </div>
    </section>
    <?php endif; ?>

    <!-- ════════════ SECTION 19: COLLECTION BANNERS ════════════ -->
    <section class="home-section" id="section-collections">
        <div class="home-section-container">
            <div class="home-section-header">
                <div>
                    <span class="home-section-tag"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>EDITORIAL CURATIONS</span>
                    <h2 class="home-section-title">Signature Collections</h2>
                </div>
            </div>

            <div class="collections-banner-grid">
                <div class="col-banner-card col-bridal" onclick="window.location.href='/shop.php?category=Lehengas';">
                    <div class="col-banner-content">
                        <span class="col-tag">BRIDAL COUTURE</span>
                        <h3 class="col-title">Royal Velvet & Zardozi Lehengas</h3>
                        <span class="col-link">Explore Bridal <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle; margin-left:4px;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></span>
                    </div>
                </div>

                <div class="col-banner-card col-festive" onclick="window.location.href='/shop.php?category=Sarees';">
                    <div class="col-banner-content">
                        <span class="col-tag">FESTIVE SILKS</span>
                        <h3 class="col-title">Heritage Banarasi & Kanjivaram</h3>
                        <span class="col-link">Explore Silks <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle; margin-left:4px;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></span>
                    </div>
                </div>

                <div class="col-banner-card col-party" onclick="window.location.href='/shop.php?category=Kurtis';">
                    <div class="col-banner-content">
                        <span class="col-tag">PARTY WEAR</span>
                        <h3 class="col-title">Anarkali & Sharara Sets</h3>
                        <span class="col-link">Explore Kurtis <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle; margin-left:4px;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></span>
                    </div>
                </div>
            </div>
        </div>
    </section>

    <!-- ════════════ SECTION 20: RECOMMENDED FOR YOU (2-LINE HORIZONTAL SCROLL) ════════════ -->
    <?php if (!empty($products)): ?>
    <section class="home-section rec-section" id="section-recommended">
        <div class="home-section-container">
            <!-- Luxury Section Header with Badges, Subtitle and Controls -->
            <div class="rec-section-header">
                <div class="rec-header-titles">
                    <div class="rec-ai-badge-wrap">
                        <span class="rec-ai-badge"><span class="rec-sparkle"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span> AI PERSONALIZED PICKS</span>
                        <span class="rec-match-pill">● Live Personalized</span>
                    </div>
                    <h2 class="home-section-title rec-title" id="recommendedTitle">Recommended For You</h2>
                    <p class="rec-subtitle">Tailored ethnic collections curated from Surat looms based on your browsing & boutique trends.</p>
                </div>

                <div class="rec-header-controls">
                    <div class="rec-nav-arrows">
                        <button type="button" class="rec-refresh-btn" id="recRefreshBtn" onclick="if(typeof window.refreshDiscoveryFeed==='function')window.refreshDiscoveryFeed();" aria-label="Refresh fresh picks">
                            <svg viewBox="0 0 24 24" fill="none" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
                            <span>Fresh Picks</span>
                        </button>
                        <button type="button" class="rec-arrow-btn rec-prev-arrow" onclick="window.slideRecommended(-1)" aria-label="Previous Recommendations">
                            <svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"></polyline></svg>
                        </button>
                        <button type="button" class="rec-arrow-btn rec-next-arrow" onclick="window.slideRecommended(1)" aria-label="Next Recommendations">
                            <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </button>
                    </div>
                </div>
            </div>

            <!-- Category Filter Pills Bar -->
            <div class="rec-filter-pills-bar">
                <button type="button" class="rec-filter-pill active" id="recAllPicksBtn" onclick="window.filterRecommendedCategory('All', this)"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>All Picks (<span id="recAllPicksCount"><?= count($products) ?></span>)</button>
                <?php foreach ($categoriesList as $catItem): ?>
                <button type="button" class="rec-filter-pill" onclick="window.filterRecommendedCategory('<?= htmlspecialchars($catItem['name']) ?>', this)"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"></path></svg><?= htmlspecialchars($catItem['name']) ?></button>
                <?php endforeach; ?>
            </div>

            <!-- 2-Line Horizontal Scrolling Multi-Row Track (Desktop: 5 per row, Mobile: 2 per row) -->
            <div class="rec-scroll-wrap" id="recScrollWrap">
                <div class="rec-scroll-track" id="recommendedGrid">
                    <?php
                    // Duplicate products for rich continuous 2-row multi-page scroll
                    $allRecProducts = array_merge($products, $products);
                    foreach ($allRecProducts as $idx => $p):
                        $aiScore = 95 + ($idx % 5);
                        $profit = !empty($p['reseller_profit']) ? $p['reseller_profit'] : round($p['price'] * 0.4);
                        $oldP = !empty($p['old_price']) ? $p['old_price'] : round($p['price'] * 1.5);
                        $disc = !empty($p['discount']) ? $p['discount'] : round((($oldP - $p['price']) / $oldP) * 100);
                        $rating = !empty($p['rating']) ? $p['rating'] : '4.9';
                        $reviews = !empty($p['reviews_count']) ? $p['reviews_count'] : 84;
                    ?>
                    <article class="rec-card" data-category="<?= htmlspecialchars($p['category']) ?>" data-product-id="<?= $p['id'] ?>">
                        <!-- Pure Luxury Image Showcase with Badges & Action Overlays -->
                        <div class="rec-img-wrap">
                            <a href="/product.php?id=<?= $p['id'] ?>" class="rec-img-link" title="<?= htmlspecialchars($p['name']) ?>">
                                <img src="<?= $p['image'] ?>" alt="<?= htmlspecialchars($p['name']) ?>" class="rec-card-img" loading="lazy" />
                            </a>

                            <!-- AI Match & Discount Badges -->
                            <div class="rec-badges-top">
                                <span class="rec-badge-ai"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><?= $aiScore ?>% Match</span>
                                <span class="rec-badge-disc"><?= $disc ?>% OFF</span>
                            </div>

                            <!-- Quick Action Buttons Overlay -->
                            <div class="rec-overlay-actions">
                                <button type="button" class="rec-action-btn rec-wishlist-btn card-wishlist-btn" data-id="<?= $p['id'] ?>" onclick="event.preventDefault();event.stopPropagation();if(typeof window.dtToggleWishlist==='function'){window.dtToggleWishlist(<?= $p['id'] ?>);}else if(typeof window.toggleWishlistProduct==='function'){window.toggleWishlistProduct(<?= $p['id'] ?>);}" aria-label="Add to Wishlist" title="Add to Wishlist">
                                    <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
                                </button>
                                <button type="button" class="rec-action-btn rec-quickview-btn" onclick="if(typeof openQuickView==='function'){openQuickView(<?= $p['id'] ?>);}else{window.location.href='/product.php?id=<?= $p['id'] ?>';} event.stopPropagation();" aria-label="Quick View" title="Quick View">
                                    <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                                </button>
                            </div>
                        </div>

                        <div class="rec-card-body">
                            <div class="rec-card-meta">
                                <span class="rec-card-cat"><?= htmlspecialchars($p['category']) ?></span>
                                <span class="rec-card-rating">
                                    <svg width="10" height="10" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                                    <?= number_format((float)$rating, 1) ?> (<?= (int)$reviews ?>)
                                </span>
                            </div>
                            <h3 class="rec-card-title">
                                <a href="/product.php?id=<?= $p['id'] ?>"><?= htmlspecialchars($p['name']) ?></a>
                            </h3>
                            <div class="rec-card-price-row">
                                <span class="rec-card-price">₹<?= number_format((float)$p['price']) ?></span>
                                <?php if ($oldP > (float)$p['price']): ?>
                                <span class="rec-card-mrp">₹<?= number_format((float)$oldP) ?></span>
                                <?php endif; ?>
                            </div>
                            <button type="button" class="rec-card-add-btn card-add-cart-btn" data-id="<?= $p['id'] ?>" onclick="event.preventDefault();event.stopPropagation();if(typeof window.dtAddToCart==='function'){window.dtAddToCart(<?= $p['id'] ?>);}else if(typeof window.addToCart==='function'){window.addToCart(<?= $p['id'] ?>,1);}">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                                <span>Add to Cart</span>
                            </button>
                        </div>
                    </article>
                    <?php endforeach; ?>
                </div>
            </div>

            <!-- Scroll Progress Track Indicator -->
            <div class="rec-scrollbar-track" id="recScrollbarTrack">
                <div class="rec-scrollbar-thumb" id="recScrollbarThumb"></div>
            </div>
        </div>
    </section>
    <?php endif; /* end Recommended For You */ ?>

    <!-- ════════════ SECTION 21: RECENTLY VIEWED ════════════ -->
    <section class="home-section" id="section-recently-viewed" style="display:none;">
        <div class="home-section-container">
            <div class="home-section-header">
                <div>
                    <span class="home-section-tag"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>BROWSING HISTORY</span>
                    <h2 class="home-section-title">Recently Viewed Products</h2>
                </div>
                <div class="home-section-actions" style="display:flex; align-items:center; gap:12px;">
                    <button type="button" class="home-section-sub-link" onclick="if(typeof window.clearRecentlyViewed==='function') window.clearRecentlyViewed();" style="background:none; border:none; color:var(--dark-gold, #8A681F); font-size:0.80rem; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:4px; text-decoration:underline;"><span>Clear History</span><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                    <div class="rv-scroll-nav-btns" style="display:flex; gap:6px;">
                        <button type="button" class="rv-nav-btn rv-prev-btn" onclick="window.slideRecentlyViewed(-1)" aria-label="Previous Recently Viewed">
                            <svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"></polyline></svg>
                        </button>
                        <button type="button" class="rv-nav-btn rv-next-btn" onclick="window.slideRecentlyViewed(1)" aria-label="Next Recently Viewed">
                            <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </button>
                    </div>
                </div>
            </div>

            <div class="recently-viewed-rail-wrap">
                <div class="recently-viewed-track" id="recentlyViewedTrack">
                    <!-- Dynamically populated from localStorage via JS -->
                </div>
            </div>
            <div class="rv-scrollbar-track" id="rvScrollbarTrack">
                <div class="rv-scrollbar-thumb" id="rvScrollbarThumb"></div>
            </div>
        </div>
    </section>

    <!-- ════════════ SECTION 26: VERIFIED BUYER FEEDBACK (1-LINE HORIZONTAL SCROLL) ════════════ -->
    <section class="home-section section-reviews-luxury" id="section-reviews">
        <div class="home-section-container">
            <div class="home-section-header rev-header-flex">
                <div>
                    <span class="home-section-tag rev-section-tag">
                        <svg viewBox="0 0 24 24" class="tag-live-icon"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                        VERIFIED BUYER FEEDBACK
                    </span>
                    <h2 class="home-section-title">What Our Customers, Resellers & Wholesalers Say</h2>
                    <p class="home-section-desc">Over 50,000+ verified buyers across India rate us 4.9/5 stars for authenticity, margin & express speed.</p>
                </div>

                <div class="rev-header-controls">
                    <!-- Tab Filter Navigation -->
                    <div class="reviews-tab-nav">
                        <button type="button" class="rev-tab-pill active" onclick="switchReviewTab('customers', this)">
                            <span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>Retail Boutiques & Shops</span>
                        </button>
                        <button type="button" class="rev-tab-pill" onclick="switchReviewTab('resellers', this)">
                            <span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>Reseller Partners</span>
                        </button>
                        <button type="button" class="rev-tab-pill" onclick="switchReviewTab('wholesale', this)">
                            <span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4L2 8z"></path></svg>Wholesale Boutiques</span>
                        </button>
                    </div>

                    <!-- 1-Tap Navigation Arrows -->
                    <div class="rev-nav-arrows">
                        <button type="button" class="rev-arrow-btn dt-btn dt-btn-pale" onclick="slideReviews('left')" aria-label="Previous Reviews" style="display:inline-flex; align-items:center; justify-content:center;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg></button>
                        <button type="button" class="rev-arrow-btn dt-btn dt-btn-pale" onclick="slideReviews('right')" aria-label="Next Reviews" style="display:inline-flex; align-items:center; justify-content:center;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></button>
                    </div>
                </div>
            </div>

            <!-- 1-Line Scrolling Tracks Container -->
            <div class="reviews-track-wrap">
                <!-- Retailer & Boutique Reviews Track (1-Line) -->
                <div class="reviews-track active" id="tab-reviews-customers">
                    <?php foreach ($dbApprovedReviews as $revRow):
                        $revName = trim((string)($revRow['customer_name'] ?? 'Verified Buyer'));
                        $revCity = trim((string)($revRow['city'] ?? 'India'));
                        $revRating = max(1, min(5, (int)($revRow['rating'] ?? 5)));
                        $revText = trim((string)($revRow['review_text'] ?? ''));
                        $revProd = trim((string)($revRow['product_title'] ?? 'DT Brand Ethnic Collection'));
                        $revWords = preg_split('/\s+/', preg_replace('/[^A-Za-z\s]/', '', $revName));
                        $revInit = strtoupper(substr($revWords[0] ?? 'D', 0, 1) . substr($revWords[1] ?? ($revWords[0][1] ?? 'T'), 0, 1));
                    ?>
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><?php for ($si = 0; $si < $revRating; $si++): ?><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><?php endfor; ?></span>
                                <span class="rev-score-badge"><?= number_format((float)$revRating, 1) ?></span>
                            </div>
                            <span class="rev-verified-badge rev-badge-retailer">
                                <svg viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                                <?= !empty($revRow['verified_buyer']) ? 'Verified Purchase' : 'Verified Buyer' ?>
                            </span>
                        </div>
                        <div class="rev-product-pill">
                            <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                            <span><?= htmlspecialchars($revProd) ?></span>
                        </div>
                        <div class="rev-text-wrap">
                            <p class="rev-text">"<?= htmlspecialchars($revText) ?>"</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>
                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-gold"><?= htmlspecialchars($revInit) ?></div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name"><?= htmlspecialchars($revName) ?></h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg><?= htmlspecialchars($revCity) ?> • Verified Storefront Review</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>
                    <?php endforeach; ?>
                    <!-- Retailer 1: Home Boutique -->
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>
                                <span class="rev-score-badge">5.0</span>
                            </div>
                            <span class="rev-verified-badge rev-badge-retailer">
                                <svg viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
                                Home Boutique
                            </span>
                        </div>

                        <div class="rev-product-pill">
                            <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                            <span>Small Batch 4pc Trial Lot • Silk Sarees</span>
                        </div>

                        <div class="rev-text-wrap">
                            <p class="rev-text">"I run a home boutique in Mumbai. DT Brand's 4-piece low MOQ lots let me curate fresh Surat silk sarees every 10 days without blocking huge capital. My boutique clients are thrilled with the rich zari finish!"</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>

                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-gold">PS</div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name">Pooja Sharma</h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>Mumbai • Owner, Pooja Designer Home Boutique</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>

                    <!-- Retailer 2: Small Shop Owner -->
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>
                                <span class="rev-score-badge">5.0</span>
                            </div>
                            <span class="rev-verified-badge rev-badge-retailer">
                                <svg viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
                                Small Shop Owner
                            </span>
                        </div>

                        <div class="rev-product-pill">
                            <svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                            <span>100% GST ITC Invoices • Direct Surat Rates</span>
                        </div>

                        <div class="rev-text-wrap">
                            <p class="rev-text">"Opening our small saree shop in Ahmedabad was made completely hassle-free with DT Brand. Authentic manufacturer pricing, fast 48-hour door delivery, and genuine GST ITC bills for full input tax credit."</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>

                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-amber">AP</div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name">Ananya Patel</h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>Ahmedabad • Owner, Ananya Ethnic Wear Shop</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>

                    <!-- Retailer 3: Boutique Designer -->
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>
                                <span class="rev-score-badge">5.0</span>
                            </div>
                            <span class="rev-verified-badge rev-badge-retailer">
                                <svg viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
                                Boutique Designer
                            </span>
                        </div>

                        <div class="rev-product-pill">
                            <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                            <span>Mix & Match Lots • Bridal Velvet Lehengas</span>
                        </div>

                        <div class="rev-text-wrap">
                            <p class="rev-text">"We stock bridal lehengas and festive kurti sets for our boutique clients. The craftsmanship and heavy zardozi embroidery are flawless. 9 out of 10 walk-in customers buy on their first visit!"</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>

                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-emerald">RK</div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name">Ritu Kapoor</h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>Delhi • Founder, Ritu Bridal Studio & Boutique</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>

                    <!-- Retailer 4: Town Retail Shop -->
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>
                                <span class="rev-score-badge">5.0</span>
                            </div>
                            <span class="rev-verified-badge rev-badge-retailer">
                                <svg viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
                                Town Retail Shop
                            </span>
                        </div>

                        <div class="rev-product-pill">
                            <svg viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 8"/></svg>
                            <span>Express Courier • Door Counter Delivery</span>
                        </div>

                        <div class="rev-text-wrap">
                            <p class="rev-text">"For our town retail counter, ordering 8 to 16 sarees weekly has doubled our profit margins. The packaging is sturdy with zero damage, and the margin gives us a huge edge over local traders."</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>

                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-indigo">MS</div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name">Meenakshi Sundaram</h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>Chennai • Owner, Sri Meenakshi Retail Silks</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>

                    <!-- Retailer 5: Home Studio Seller -->
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>
                                <span class="rev-score-badge">5.0</span>
                            </div>
                            <span class="rev-verified-badge rev-badge-retailer">
                                <svg viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
                                Home Studio Seller
                            </span>
                        </div>

                        <div class="rev-product-pill">
                            <svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                            <span>HD Draping Videos • Advance Client Bookings</span>
                        </div>

                        <div class="rev-text-wrap">
                            <p class="rev-text">"As a home boutique seller, having HD model draping videos and zero-watermark photos lets me take advance pre-orders effortlessly. DT Brand is our most reliable sourcing partner."</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>

                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-purple">SM</div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name">Shreya Mukherjee</h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>Kolkata • Owner, Shreya Boutique & Studio</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>
                </div>

                <!-- Reseller Reviews Track (1-Line) -->
                <div class="reviews-track" id="tab-reviews-resellers" style="display:none;">
                    <!-- Reseller 1 -->
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>
                                <span class="rev-score-badge">5.0</span>
                            </div>
                            <span class="rev-verified-badge rev-badge-reseller">
                                <svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                Top Reseller
                            </span>
                        </div>

                        <div class="rev-product-pill rev-pill-profit">
                            <svg viewBox="0 0 24 24"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path></svg>
                            <span>Monthly Margin: ₹48,200 Pure Profit</span>
                        </div>

                        <div class="rev-text-wrap">
                            <p class="rev-text">"I started reselling DT Brand's sarees on WhatsApp 4 months ago. Last month I earned ₹48,200 pure margin! Customers love the unbranded white-label packaging."</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>

                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-emerald">SM</div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name">Sunita Mehta</h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>Pune • WhatsApp Reseller (₹48k/mo)</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>

                    <!-- Reseller 2 -->
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>
                                <span class="rev-score-badge">5.0</span>
                            </div>
                            <span class="rev-verified-badge rev-badge-reseller">
                                <svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                Top Reseller
                            </span>
                        </div>

                        <div class="rev-product-pill rev-pill-profit">
                            <svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                            <span>1-Tap Social Smart Share</span>
                        </div>

                        <div class="rev-text-wrap">
                            <p class="rev-text">"1-tap WhatsApp sharing makes it effortless. The photos have zero watermarks, so my clients believe I stock everything in my own boutique."</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>

                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-rose">KG</div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name">Kavita Gupta</h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>Jaipur • Instagram Boutique Owner</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>

                    <!-- Reseller 3 -->
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>
                                <span class="rev-score-badge">5.0</span>
                            </div>
                            <span class="rev-verified-badge rev-badge-reseller">
                                <svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                Top Reseller
                            </span>
                        </div>

                        <div class="rev-product-pill rev-pill-profit">
                            <svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
                            <span>Weekly Direct Bank Payouts</span>
                        </div>

                        <div class="rev-text-wrap">
                            <p class="rev-text">"Payouts are credited directly to my bank account every Monday without fail. I have made over ₹1.4 Lakh total profit in 6 months."</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>

                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-cyan">DN</div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name">Deepa Nair</h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>Kochi • Verified Reseller</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>

                    <!-- Reseller 4 -->
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>
                                <span class="rev-score-badge">5.0</span>
                            </div>
                            <span class="rev-verified-badge rev-badge-reseller">
                                <svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                Top Reseller
                            </span>
                        </div>

                        <div class="rev-product-pill rev-pill-profit">
                            <svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                            <span>HD Live Video Reels Media</span>
                        </div>

                        <div class="rev-text-wrap">
                            <p class="rev-text">"High-definition video reels and model draping clips help me close 8-10 saree orders every single day on Facebook Marketplace."</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>

                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-gold">PV</div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name">Preeti Verma</h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>Lucknow • Social Seller</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>
                </div>

                <!-- Wholesale Reviews Track (1-Line) -->
                <div class="reviews-track" id="tab-reviews-wholesale" style="display:none;">
                    <!-- Wholesale 1 -->
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>
                                <span class="rev-score-badge">5.0</span>
                            </div>
                            <span class="rev-verified-badge rev-badge-wholesale">
                                <svg viewBox="0 0 24 24"><path d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>
                                Wholesale Buyer
                            </span>
                        </div>

                        <div class="rev-product-pill rev-pill-b2b">
                            <svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                            <span>Monthly 100+ Pieces Lot • GST Invoices</span>
                        </div>

                        <div class="rev-text-wrap">
                            <p class="rev-text">"We order 50–100 pieces monthly for our 3 retail boutiques in Hyderabad. The tiered volume slabs save us over 20% compared to local middleman traders."</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>

                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-indigo">VR</div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name">Venkatesh Rao</h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>Hyderabad • Retail Showroom Chain</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>

                    <!-- Wholesale 2 -->
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>
                                <span class="rev-score-badge">5.0</span>
                            </div>
                            <span class="rev-verified-badge rev-badge-wholesale">
                                <svg viewBox="0 0 24 24"><path d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>
                                Wholesale Buyer
                            </span>
                        </div>

                        <div class="rev-product-pill rev-pill-b2b">
                            <svg viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/></svg>
                            <span>Pan-India Transport Parcel Delivery</span>
                        </div>

                        <div class="rev-text-wrap">
                            <p class="rev-text">"Best factory pricing straight from the Surat loom. GST billing is prompt, and transit parcel delivery to Kolkata is 100% insured and reliable."</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>

                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-amber">MS</div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name">Mukesh Shah</h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>Surat & Kolkata • Textile Trader</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>

                    <!-- Wholesale 3 -->
                    <div class="review-card">
                        <div class="rev-card-top">
                            <div class="rev-stars-box">
                                <span class="rev-stars" style="display:inline-flex; align-items:center; gap:2px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><svg width="13" height="13" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg></span>
                                <span class="rev-score-badge">5.0</span>
                            </div>
                            <span class="rev-verified-badge rev-badge-wholesale">
                                <svg viewBox="0 0 24 24"><path d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>
                                Wholesale Buyer
                            </span>
                        </div>

                        <div class="rev-product-pill rev-pill-b2b">
                            <svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
                            <span>Low MOQ Trial Packs (4-8 Pcs)</span>
                        </div>

                        <div class="rev-text-wrap">
                            <p class="rev-text">"Mix & match catalog trial lots allow us to test trending bridal colors with zero inventory risk. Our boutique sales doubled within 90 days."</p>
                            <button type="button" class="rev-read-more-btn" onclick="toggleReviewCard(this)"><span>... Read Full</span> <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg></button>
                        </div>

                        <div class="rev-author-row">
                            <div class="rev-avatar rev-av-purple">SD</div>
                            <div class="rev-author-meta">
                                <h5 class="rev-name">Sangeeta Deshmukh</h5>
                                <span class="rev-location"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:3px;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>Nagpur, Maharashtra • Boutique Owner</span>
                            </div>
                            <div class="rev-quote-watermark"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" opacity="0.25"><path d="M6 17h3l2-4V7H5v6h3l-2 4zm8 0h3l2-4V7h-6v6h3l-2 4z"/></svg></div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Real-Time Progress Scrollbar -->
            <div class="rev-scrollbar-track" id="revScrollbarTrack">
                <div class="rev-scrollbar-thumb" id="revScrollbarThumb"></div>
            </div>
        </div>
    </section>

    <!-- ════════════ SECTION 29: INSTAGRAM REELS & VIDEO FEED ════════════ -->
    <?php
    $isRealReelVid = static function ($u): bool {
        if (is_array($u)) $u = $u['src'] ?? ($u['url'] ?? ($u['video'] ?? ($u['embed'] ?? '')));
        $s = trim((string)$u);
        if ($s === '' || preg_match('/^(null|undefined|none|false|\[\]|\{\})$/i', $s)) return false;
        if (preg_match('/no-image/i', $s)) return false;
        if (preg_match('/\.(jpe?g|png|webp|gif|svg|avif|bmp|ico)(\?|#|$)/i', $s)) return false;
        return (bool)preg_match('/^(\/|https?:\/\/|data:video\/)/i', $s);
    };
    $firstRealReelSrc = static function (array $rp, string $field, string $single) use ($isRealReelVid): string {
        $list = !empty($rp[$field]) && is_array($rp[$field]) ? $rp[$field] : [];
        if (!empty($rp[$single])) $list[] = $rp[$single];
        foreach ($list as $item) {
            if ($isRealReelVid($item)) {
                return is_array($item) ? trim((string)($item['src'] ?? $item['url'] ?? $item['video'] ?? $item['embed'] ?? '')) : trim((string)$item);
            }
        }
        return '';
    };
    $homeReelProducts = array_values(array_filter($products, static function ($rp) use ($firstRealReelSrc) {
        return $firstRealReelSrc($rp, 'videos', 'video') !== ''
            || $firstRealReelSrc($rp, 'embeds', 'embed') !== ''
            || $firstRealReelSrc($rp, 'embed_links', 'embed') !== '';
    }));
    ?>
    <section class="home-section section-reels-luxury" id="section-reels"<?php echo empty($homeReelProducts) ? ' style="display:none;"' : ''; ?>>
        <div class="home-section-container">
            <div class="home-section-header reels-header-flex">
                <div>
                    <span class="home-section-tag reels-section-tag">
                        <svg viewBox="0 0 24 24" class="tag-live-icon"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                        REAL PRODUCT VIDEOS
                    </span>
                    <h2 class="home-section-title">Watch Live Draping & Craftsmanship</h2>
                    <p class="home-section-desc">Experience 100% authentic silk luster, zari shine, and model draping before you buy.</p>
                </div>

                <div class="reels-header-controls">
                    <button type="button" class="reels-open-all-btn dt-btn dt-btn-gold" onclick="if(typeof window.openReelsModal==='function') window.openReelsModal(0);">
                        <span>Watch Full Reels</span>
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                    </button>
                    <!-- 1-Tap Navigation Arrows -->
                    <div class="reels-nav-arrows">
                        <button type="button" class="reels-arrow-btn dt-btn dt-btn-pale" onclick="scrollReelsRail(-1)" aria-label="Previous Reels" style="display:inline-flex; align-items:center; justify-content:center;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg></button>
                        <button type="button" class="reels-arrow-btn dt-btn dt-btn-pale" onclick="scrollReelsRail(1)" aria-label="Next Reels" style="display:inline-flex; align-items:center; justify-content:center;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></button>
                    </div>
                </div>
            </div>

            <!-- 1-Line Reels Scrolling Rail Wrapper -->
            <div class="reels-track-wrap">
                <div class="home-reels-strip" id="homeReelsTrack">
                    <?php foreach ($homeReelProducts as $rIdx => $rp):
                        $rImg = (!empty($rp['image']) && $rp['image'] !== '/assets/images/no-image.svg')
                            ? $rp['image'] : (!empty($rp['images'][0]) ? $rp['images'][0] : '/assets/images/no-image.svg');
                        $rVidSrc = $firstRealReelSrc($rp, 'videos', 'video');
                        $rIsDirectVid = $rVidSrc !== '' && preg_match('/\.(mp4|webm|mov|m4v|ogv|ogg)(\?|#|$)|^data:video\//i', $rVidSrc);
                        $rName = trim((string)($rp['name'] ?? $rp['title'] ?? ''));
                        $rFabric = trim((string)($rp['fabric'] ?? ''));
                        $rCat = trim((string)($rp['category'] ?? ''));
                        $rPrice = (float)($rp['effective_customer_price'] ?? $rp['price'] ?? $rp['customer_price'] ?? 0);
                        $rReviews = (int)($rp['reviews_count'] ?? 0);
                    ?>
                    <div class="home-reel-card" data-product-id="<?php echo (int)$rp['id']; ?>" onclick="if(typeof window.openReelByProductId==='function'){window.openReelByProductId(<?php echo (int)$rp['id']; ?>);}else if(typeof window.openReelsModal==='function'){window.openReelsModal(<?php echo (int)$rIdx; ?>);}" role="button" tabindex="0">
                        <div class="reel-media-box">
                            <?php if ($rIsDirectVid): ?>
                            <video src="<?php echo htmlspecialchars($rVidSrc); ?>"<?php echo $rImg !== '/assets/images/no-image.svg' ? ' poster="' . htmlspecialchars($rImg) . '"' : ''; ?> class="reel-img reel-cover-video" muted playsinline webkit-playsinline loop preload="metadata"></video>
                            <?php else: ?>
                            <img src="<?php echo htmlspecialchars($rImg); ?>" alt="<?php echo htmlspecialchars($rName); ?>" class="reel-img" loading="lazy"<?php echo $rImg === '/assets/images/no-image.svg' ? ' style="opacity:.45;"' : ''; ?> />
                            <?php endif; ?>
                            <div class="reel-top-bar">
                                <span class="reel-live-tag"><span class="reel-pulse-dot"></span> <?php echo $rIsDirectVid ? 'VIDEO' : 'LIVE VIDEO'; ?></span>
                                <?php if ($rReviews > 0): ?>
                                <span class="reel-views-pill">
                                    <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                                    <?php echo number_format($rReviews); ?>
                                </span>
                                <?php endif; ?>
                            </div>
                            <div class="reel-center-play">
                                <div class="reel-play-btn">
                                    <svg viewBox="0 0 24 24" class="reel-play-svg"><polygon points="6 3 20 12 6 21 6 3"></polygon></svg>
                                </div>
                            </div>
                            <div class="reel-info-overlay">
                                <h4 class="reel-title"><?php echo htmlspecialchars($rName !== '' ? $rName : 'DT Brand\'s Attire'); ?></h4>
                                <div class="reel-meta-row">
                                    <?php $rMeta = $rFabric !== '' ? $rFabric : $rCat; ?>
                                    <?php if ($rMeta !== ''): ?>
                                    <span class="reel-fabric"><?php echo htmlspecialchars($rMeta); ?></span>
                                    <?php endif; ?>
                                    <span class="reel-price"><?php echo $rPrice > 0 ? '₹' . number_format($rPrice) : 'Price on request'; ?></span>
                                </div>
                            </div>
                        </div>
                    </div>
                    <?php endforeach; ?>
                </div>
            </div>

            <!-- Real-Time Progress Scrollbar -->
            <div class="reels-scrollbar-track" id="reelsScrollbarTrack">
                <div class="reels-scrollbar-thumb" id="reelsScrollbarThumb"></div>
            </div>
        </div>
    </section>

    <!-- ════════════ SECTION 30: WHATSAPP CONCIERGE CTA ════════════ -->
    <section class="home-wa-concierge-section">
        <div class="home-section-container">
            <div class="home-wa-card">
                <div class="home-wa-left">
                    <div class="home-wa-icon-large">
                        <svg viewBox="0 0 24 24" width="36" height="36" fill="#FFFFFF"><path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2z"></path></svg>
                    </div>
                    <div>
                        <h3 class="home-wa-title">Need Styling Advice, Reseller Support or Wholesale Quotes?</h3>
                        <p class="home-wa-sub">Our fashion stylists and B2B managers are available live on WhatsApp.</p>
                    </div>
                </div>
                <div class="home-wa-right">
                    <a href="https://api.whatsapp.com/send?phone=917046363528&text=Hi%2C%20I%20would%20like%20to%20know%20more%20about%20DT%20Brand%20products%2C%20reselling%20and%20wholesale." target="_blank" class="home-wa-btn">
                        <span>Chat on WhatsApp</span>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                    </a>
                </div>
            </div>
        </div>
    </section>

    <!-- ════════════ SECTION 30.5: MASTER LUXURY DESIGNER FOOTER ════════════ -->
    <?php include_once __DIR__ . '/includes/footer.php'; ?>

</div><!-- /.page-wrapper -->

<!-- ════════════ SECTION 31: SMART ANIMATED MOBILE BOTTOM FOOTER ════════════ -->
<?php include_once __DIR__ . '/includes/homebottomfooter.php'; ?>

<!-- ════════════ MASTER MODAL SYSTEM INTEGRATIONS ════════════ -->
<!-- ════ GLOBAL REAL-TIME CART & WISHLIST SYNC ENGINE ════ -->
<script src="/assets/js/dt-cart-sync.js?v=<?= @filemtime(__DIR__ . '/assets/js/dt-cart-sync.js') ?: '3.3.0' ?>"></script>

<?php include_once __DIR__ . '/Shared/quickview.php'; ?>
<?php include_once __DIR__ . '/Shared/smartshare.php'; ?>
<?php include_once __DIR__ . '/Shared/reels.php'; ?>
<?php include_once __DIR__ . '/Shared/cart.php'; ?>
<?php include_once __DIR__ . '/Shared/wishlist.php'; ?>
<?php include_once __DIR__ . '/Shared/checkout.php'; ?>


<div class="toast-container" id="toastContainer" aria-live="assertive" aria-atomic="true"></div>

<!-- ════════════ MASTER ENGINE SCRIPT ════════════ -->
<script src="/assets/js/home.js?v=<?= @filemtime(__DIR__ . '/assets/js/home.js') ?: '3.3.0' ?>"></script>
<script src="/assets/js/dt-storefront-live.js?v=<?= @filemtime(__DIR__ . '/assets/js/dt-storefront-live.js') ?: '3.3.0' ?>"></script>

</body>
</html>

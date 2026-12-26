<?php
/**
 * reseller.php — Luxury DT Brand's B2B Reseller Dashboard
 * Clean Modern TailAdmin Sizing & Layout + 100% Signature Heritage Gold Brand Colors
 *
 * Brand Color System:
 * - Primary Gold: #8A681F
 * - Radiant Accent Gold: #C5A859 / #D4AF37
 * - Deep Bronze Gold: #5A4210 / #705114
 * - Pale Gold Background: #FAF5E8 / #FDFBF7
 * - Obsidian Dark: #14110E / #0F172A
 */

require_once __DIR__ . '/src/ProductCatalog.php';
require_once __DIR__ . '/src/OrderManager.php';
require_once __DIR__ . '/src/CustomerManager.php';
require_once __DIR__ . '/src/Database.php';
require_once __DIR__ . '/src/Auth.php';
require_once __DIR__ . '/api/_b2b_helpers.php';

use DTBrand\ProductCatalog;
use DTBrand\OrderManager;
use DTBrand\CustomerManager;
use DTBrand\Database;
use DTBrand\Auth;

Auth::initSession();
$csrfToken = Auth::generateCsrfToken();
$resAuthContext = Auth::resolveVerifiedUserRole();
$currentUser = $resAuthContext['user'];
$isAdminUser = $resAuthContext['is_admin'];
$b2bRoleMismatch = false;
$dbUser = null;
$realOrders = [];
$crmContacts = [];
$walletData = ['balance' => 0.0, 'pending_payout' => 0.0, 'lifetime_earned' => 0.0, 'transactions' => []];
$realKpis = [
    'total_orders' => 0,
    'lifetime_spend' => 0.0,
    'total_earnings' => 0.0,
    'pending_orders' => 0,
    'tier' => 'Verified Reseller Partner',
    'commission_rate' => 15.0
];

if ($currentUser && !empty($currentUser['id'])) {
    $dbUser = CustomerManager::getById((int)$currentUser['id']);
    $rawRole = strtolower(trim((string)($dbUser['type'] ?? ($currentUser['type'] ?? ''))));
    $dbStatus = strtolower(trim((string)($dbUser['status'] ?? ($currentUser['status'] ?? 'active'))));
    if (!$isAdminUser && ($rawRole !== 'reseller' || $dbStatus !== 'active')) {
        $b2bRoleMismatch = true;
        $dbUser = null;
        $currentUser = null;
    } else {
        $pdo = Database::getConnection();
        if ($pdo !== null && !Database::isMockMode()) {
            try {
                $userPhone = $currentUser['phone'] ?? ($dbUser['phone'] ?? '');
                $realOrders = dt_b2b_enrich_orders(OrderManager::getByCustomerOrPhone((int)$currentUser['id'], (string)$userPhone));
                $walletData = dt_b2b_get_wallet($pdo, (int)$currentUser['id']);

                try {
                    $crmStmt = $pdo->prepare("SELECT id, name, phone AS mobile, phone AS whatsapp, email, city, state, pincode, address, notes, next_followup_at, status, created_at, updated_at FROM reseller_customers WHERE reseller_id = ? ORDER BY updated_at DESC, id DESC LIMIT 200");
                    $crmStmt->execute([(int)$currentUser['id']]);
                    $crmContacts = $crmStmt->fetchAll(\PDO::FETCH_ASSOC) ?: [];
                    foreach ($crmContacts as &$cc) {
                        $cc['id'] = (int)$cc['id'];
                        $decodedNotes = json_decode((string)($cc['notes'] ?? ''), true);
                        $cc['notes'] = is_array($decodedNotes) ? ($decodedNotes['notes'] ?? []) : [];
                        $cc['followups'] = is_array($decodedNotes) ? ($decodedNotes['followups'] ?? []) : [];
                        $cc['tags'] = is_array($decodedNotes) ? ($decodedNotes['tags'] ?? ['Regular']) : ['Regular'];
                    }
                    unset($cc);
                } catch (\Throwable $crmEx) {
                    $crmContacts = [];
                }

                $spend = 0.0;
                $pending = 0;
                $commRate = (float)($dbUser['commission_rate'] ?? 15.0);
                if ($commRate <= 0) $commRate = 15.0;

                foreach ($realOrders as &$ro) {
                    $amt = (float)($ro['total_amount'] ?? ($ro['total'] ?? 0));
                    $spend += $amt;
                    $ro['channel'] = 'reseller';
                    $ro['estimated_margin'] = round($amt * ($commRate / 100), 2);
                    $st = strtolower((string)($ro['fulfillment_status'] ?? ($ro['status'] ?? '')));
                    if (in_array($st, ['pending', 'processing', 'unfulfilled', 'in_transit', 'dispatched', 'shipped'], true)) {
                        $pending++;
                    }
                }
                unset($ro);

                $realKpis['total_orders'] = count($realOrders);
                $realKpis['lifetime_spend'] = round($spend, 2);
                $realKpis['total_earnings'] = round($spend * ($commRate / 100), 2);
                $realKpis['pending_orders'] = $pending;
                $realKpis['tier'] = !empty($dbUser['tier']) ? $dbUser['tier'] : 'Verified Reseller Partner';
                $realKpis['commission_rate'] = $commRate;
            } catch (\Throwable $e) {
                error_log('Reseller orders loading error: ' . $e->getMessage());
            }
        }
    }
}
$walletCashBalance = (float)($walletData['balance'] ?? 0.0);

$activeUserName = $dbUser['name'] ?? ($currentUser['name'] ?? 'Reseller Partner');
$activeUserEmail = $dbUser['email'] ?? ($currentUser['email'] ?? '');
$activeUserPhone = $dbUser['phone'] ?? ($currentUser['phone'] ?? '');
$activeUserPhoneDigits = preg_replace('/\D+/', '', (string)$activeUserPhone);
if (strlen($activeUserPhoneDigits) > 10) {
    $activeUserPhoneDigits = substr($activeUserPhoneDigits, -10);
}
if (empty($activeUserEmail) || preg_match('/^\d+$/', $activeUserEmail)) {
    $activeUserEmail = !empty($activeUserPhoneDigits) ? ($activeUserPhoneDigits . '@dtbrands.in') : 'reseller@dtbrands.in';
}
$activeUserGstin = $dbUser['gstin'] ?? ($currentUser['gstin'] ?? '');
$activeUserPan = $dbUser['pan'] ?? ($currentUser['pan'] ?? '');
$activeUserCity = !empty($dbUser['city']) ? $dbUser['city'] : (!empty($currentUser['city']) ? $currentUser['city'] : 'Surat');
$activeUserState = !empty($dbUser['state']) ? $dbUser['state'] : (!empty($currentUser['state']) ? $currentUser['state'] : 'Gujarat');
$activeUserCompanyName = !empty($dbUser['company_name']) ? $dbUser['company_name'] : (!empty($dbUser['business_name']) ? $dbUser['business_name'] : (!empty($dbUser['name']) ? $dbUser['name'] : (!empty($currentUser['companyName']) ? $currentUser['companyName'] : $activeUserName)));
$activeUserAddress = !empty($dbUser['address']) ? $dbUser['address'] : (!empty($dbUser['address_line1']) ? $dbUser['address_line1'] : 'Commercial Reseller Hub Address');
$activeUserPincode = !empty($dbUser['pincode']) ? $dbUser['pincode'] : '395002';
$activeUserTier = $realKpis['tier'];

// ── Real Customer Addresses from addresses table ──
$userSavedAddresses = [];
if (!empty($currentUser['id'])) {
    try {
        $userSavedAddresses = Auth::getCustomerAddresses((int)$currentUser['id']);
    } catch (\Throwable $e) {
        $userSavedAddresses = [];
    }
}
// Automatically sync billing variables with up-to-date primary registered billing address
if (!empty($userSavedAddresses)) {
    foreach ($userSavedAddresses as $sa) {
        if (($sa['address_type'] ?? '') === 'billing') {
            if (!empty($sa['recipient_name'])) $activeUserCompanyName = $sa['recipient_name'];
            if (!empty($sa['address_line1']))  $activeUserAddress = $sa['address_line1'];
            if (!empty($sa['city']))          $activeUserCity = $sa['city'];
            if (!empty($sa['state']))         $activeUserState = $sa['state'];
            if (!empty($sa['pincode']))       $activeUserPincode = $sa['pincode'];
            if (!empty($sa['phone'])) {
                $activeUserPhone = $sa['phone'];
                $activeUserPhoneDigits = preg_replace('/\D+/', '', (string)$activeUserPhone);
                if (strlen($activeUserPhoneDigits) > 10) $activeUserPhoneDigits = substr($activeUserPhoneDigits, -10);
            }
            break;
        }
    }
}

// Real dynamic KPI and order variables for reseller
$totalOrders = count($realOrders);
$lifetimeSpend = (float)$realKpis['lifetime_spend'];
$totalEarnings = (float)$realKpis['total_earnings'];
$pendingOrders = (int)$realKpis['pending_orders'];
$creditLimit = (float)($dbUser['credit_limit'] ?? 0);
$outstandingBalance = (float)($dbUser['outstanding_balance'] ?? 0);
$availableBalance = max(0, $creditLimit - $outstandingBalance);
$totalCoins = (int)floor($lifetimeSpend / 100);

$totalUnits = 0;
$shippedCount = 0;
$deliveredCount = 0;
$processingCount = 0;
foreach ($realOrders as $ro) {
    $totalUnits += (int)($ro['items_count'] ?? 1);
    $st = strtolower((string)($ro['status'] ?? ''));
    if (in_array($st, ['delivered', 'completed'], true)) {
        $deliveredCount++;
    } elseif (in_array($st, ['shipped', 'in_transit', 'in transit', 'dispatched'], true)) {
        $shippedCount++;
    } else {
        $processingCount++;
    }
}

$tierName = $totalOrders >= 50 ? 'Tier 2: Silver Partner' : 'Tier 1: Active Reseller';
$tierRemaining = max(0, 50 - $totalOrders);
$targetQuota = 250000;
$targetAchieved = $lifetimeSpend;
$targetRemaining = max(0, $targetQuota - $targetAchieved);
$gaugePercent = $targetQuota > 0 ? min(100, round(($targetAchieved / $targetQuota) * 100, 2)) : 0;
$gaugeOffset = round(251 - (251 * ($gaugePercent / 100)));
$avgOrderValue = $totalOrders > 0 ? round($lifetimeSpend / $totalOrders) : 0;
$gstInputCredit = round($lifetimeSpend * 0.05);

// Dynamic tip coordinates on the semi-circular arc (radius 80, center at 100, 100)
$gaugeRad = M_PI * (1.0 - ($gaugePercent / 100.0));
$gaugeTipCx = round(100 + 80 * cos($gaugeRad), 1);
$gaugeTipCy = round(100 - 80 * sin($gaugeRad), 1);

// Real 12-Month Sales & Units Aggregation
$monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
$monthlySales = array_fill(0, 12, 0.0);
$monthlyUnits = array_fill(0, 12, 0);

if (!empty($realOrders)) {
    foreach ($realOrders as $ro) {
        $od = $ro['date'] ?? ($ro['created_at'] ?? '');
        if (!empty($od)) {
            $ts = strtotime($od);
            if ($ts !== false && (int)date('Y', $ts) === (int)date('Y')) {
                $mIdx = (int)date('n', $ts) - 1;
                $monthlySales[$mIdx] += (float)($ro['total_amount'] ?? 0);
                $monthlyUnits[$mIdx] += (int)($ro['items_count'] ?? 1);
            }
        }
    }
}

$chartXCoords = [40, 86, 132, 178, 224, 270, 316, 362, 408, 454, 500, 546];
$chartMaxVal = !empty($monthlySales) ? max($monthlySales) : 0.0;
$chartPoints = [];
if ($chartMaxVal <= 0) {
    for ($ci = 0; $ci < 12; $ci++) {
        $chartPoints[] = ['x' => $chartXCoords[$ci], 'y' => 158];
    }
    $initialChartLine = 'M 40,158 L 546,158';
    $initialChartArea = 'M 40,158 L 546,158 L 546,158 L 40,158 Z';
} else {
    $scaleMax = max(100000.0, ceil($chartMaxVal / 50000.0) * 50000.0);
    for ($ci = 0; $ci < 12; $ci++) {
        $cyVal = round(158 - (($monthlySales[$ci] / $scaleMax) * 138));
        $chartPoints[] = ['x' => $chartXCoords[$ci], 'y' => $cyVal];
    }
    $ptStrs = array_map(static fn($p) => "{$p['x']},{$p['y']}", $chartPoints);
    $initialChartLine = 'M ' . implode(' L ', $ptStrs);
    $initialChartArea = $initialChartLine . ' L 546,158 L 40,158 Z';
}

$isResellerAuthorized = $isAdminUser || ($currentUser !== null && !$b2bRoleMismatch);

/*
 * B2B catalogue, read straight from the products table (strictly gated to authorized reseller/admin sessions).
 */
$catalogProducts = [];
foreach (($isResellerAuthorized ? ProductCatalog::getForRole('reseller') : []) as $dp) {
    if (($dp['selling_type'] ?? 'single_piece') === 'full_set') {
        continue;
    }
    $saleDisc = (float)($dp['sale_discount'] ?? ($dp['sale_price'] ?? 0));

    // Use centralized price resolver for Reseller role
    $priceDisplay = ProductCatalog::getPriceDisplay($dp, 'reseller');
    if (empty($priceDisplay['is_purchasable'])) {
        continue;
    }
    $resellerPrice = $priceDisplay['effective_price'];
    $origMrp = (float)($dp['mrp'] ?? ($dp['old_price'] ?? 0));
    $origRetail = (float)($dp['retail_price'] ?? 0);
    $baseReseller = (float)($priceDisplay['base_price'] ?? 0);
    $custPrice = (float)($dp['effective_customer_price'] ?? ($dp['customer_price'] ?? $resellerPrice));
    $oldPrice = $origMrp > $resellerPrice
        ? $origMrp
        : ($baseReseller > $resellerPrice
            ? $baseReseller
            : ($origRetail > $resellerPrice
                ? $origRetail
                : ($custPrice > $resellerPrice ? $custPrice : ($origMrp > 0 ? $origMrp : $origRetail))));
    $resellerMargin = max(0, $custPrice - $resellerPrice);
    $colors  = array_values(array_filter(array_map('strval', (array)($dp['colors'] ?? [])), static fn($c) => trim($c) !== ''));
    $sizes   = array_values(array_filter(array_map('strval', (array)($dp['size'] ?? [])), static fn($s) => trim($s) !== ''));

    // Real lot sizes from the moq_* columns.
    $lotParts = [];
    foreach (['single' => 'Single', 'half_set' => 'Half set', 'full_set' => 'Full set', 'master_bale' => 'Master bale'] as $lotKey => $lotLabel) {
        $lotQty = (int)($dp['moq_lots'][$lotKey] ?? 0);
        if ($lotQty > 0) {
            $lotParts[] = $lotLabel . ': ' . $lotQty . ' pcs' . ($resellerPrice > 0 ? ' @ Rs ' . number_format($resellerPrice) . '/pc' : '');
        }
    }

    $catalogProducts[] = [
        'id'              => (int)($dp['id'] ?? 0),
        'sku'             => (string)($dp['sku'] ?? ''),
        'hsn'             => '',
        'name'            => (string)($dp['name'] ?? ''),
        'slug'            => (string)($dp['slug'] ?? ''),
        'category'        => (string)($dp['category'] ?? ''),
        'mrp'             => $origMrp,
        'old_price'       => $oldPrice,
        'retail_price'    => $origRetail > 0 ? $origRetail : $resellerPrice,
        'trade_price'     => $resellerPrice,
        'customer_price'  => $custPrice,
        'reseller_price'  => $resellerPrice,
        'reseller_margin' => $resellerMargin,
        'price'           => $resellerPrice,
        'effective_price' => $resellerPrice,
        'selling_type'    => (string)($dp['selling_type'] ?? 'single_piece'),
        'is_purchasable'  => true,
        'base_price'      => $priceDisplay['base_price'],
        'sale_price'      => $priceDisplay['sale_price'],
        'show_sale'       => $priceDisplay['show_sale'],
        'price_label'     => $priceDisplay['price_label'],
        'sale_discount'   => $saleDisc,
        'moq'             => (int)($dp['moq'] ?? 0),
        'moq_lots'        => (array)($dp['moq_lots'] ?? []),
        'image'           => (string)($dp['image'] ?? ProductCatalog::NO_IMAGE),
        'has_photo'       => !empty($dp['has_photo']),
        'gallery'         => (array)($dp['gallery'] ?? []),
        'videos'          => (array)($dp['videos'] ?? []),
        'has_video'       => !empty($dp['has_video']),
        'badge'           => (string)($dp['badge'] ?? ''),
        'color'           => $colors !== [] ? implode(', ', $colors) : '',
        'colors'          => $colors,
        'size'            => $sizes,
        'fabric'          => (string)($dp['fabric'] ?? ''),
        'description'     => (string)($dp['description'] ?? ''),
        'stock_qty'       => (int)($dp['stock_qty'] ?? 0),
        'in_stock'        => !empty($dp['in_stock']),
        'status'          => (string)($dp['status'] ?? ''),
        'tier_prices'     => implode(' | ', $lotParts)
    ];
}
$catalogHasProducts = $catalogProducts !== [];
?>
<!DOCTYPE html>
<html lang="en">
<head>

    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Reseller B2B Dashboard — DT Brand's Couture</title>

    <link rel="manifest" href="/manifest.json">
    <meta name="theme-color" content="#8A681F">
    <meta name="csrf-token" content="<?= htmlspecialchars($csrfToken, ENT_QUOTES, 'UTF-8') ?>">

    <!-- Google Fonts -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" media="print" onload="this.media='all'">

    <link rel="stylesheet" href="/assets/css/reseller.css?v=<?= @filemtime(__DIR__ . '/assets/css/reseller.css') ?: '3.2.1' ?>">
    <style>
        body { font-family: 'Inter', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility; letter-spacing: -0.011em; }
    </style>

    <!-- ════════════ GLOBAL PRODUCTS & REAL USER BOOTSTRAP ════════════ -->
    <script>
        window.DT_CSRF_TOKEN = <?= json_encode($csrfToken, JSON_UNESCAPED_SLASHES) ?>;
        window.b2bRoleMismatch = <?= json_encode($b2bRoleMismatch) ?>;
        window.b2bWallet = <?= json_encode($walletData, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
        window.resellerCrmContacts = <?= json_encode($crmContacts, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
        window.allProducts = <?php echo json_encode(isset($catalogProducts) ? $catalogProducts : (isset($products) ? $products : [])); ?>;
        window.catalogProducts = window.allProducts;
        window.products = window.allProducts;
        window.openQuickView = function(id) { if(typeof window.openQV === 'function') window.openQV(id); };
        window.openQuickViewModal = function(id) { if(typeof window.openQV === 'function') window.openQV(id); };
    </script>

    <style>
        .ws-smart-input-wrap svg,
        svg.ws-smart-input-icon {
            width: 16px !important;
            height: 16px !important;
            max-width: 16px !important;
            max-height: 16px !important;
            fill: none !important;
            stroke: #8A681F !important;
            stroke-width: 2 !important;
            position: absolute !important;
            left: 11px !important;
            top: 50% !important;
            transform: translateY(-50%) !important;
            pointer-events: none !important;
            z-index: 2 !important;
            display: inline-block !important;
            flex-shrink: 0 !important;
        }
        .ws-smart-input-wrap textarea + svg,
        .ws-smart-input-wrap svg[style*="top"] {
            top: 12px !important;
            transform: none !important;
        }
        .ws-modal-luxury-icon-badge svg {
            width: 20px !important;
            height: 20px !important;
            max-width: 20px !important;
            max-height: 20px !important;
            fill: none !important;
            stroke: #FFFFFF !important;
            stroke-width: 2.2 !important;
            display: inline-block !important;
        }
        .ws-modal-luxury-box svg {
            box-sizing: content-box !important;
        }
        .ws-input-clear-btn {
            position: absolute !important;
            right: 9px !important;
            top: 50% !important;
            transform: translateY(-50%) !important;
            width: 20px !important;
            height: 20px !important;
            border-radius: 50% !important;
            background: #E8E0D0 !important;
            color: #69562A !important;
            border: none !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            font-size: 11px !important;
            font-weight: 800 !important;
            cursor: pointer !important;
            opacity: 0 !important;
            pointer-events: none !important;
            transition: all 0.18s ease !important;
            z-index: 3 !important;
            padding: 0 !important;
            line-height: 1 !important;
        }
        .ws-smart-input-wrap.has-value .ws-input-clear-btn,
        .ws-input-clear-btn.visible {
            opacity: 0.8 !important;
            pointer-events: auto !important;
        }
        .ws-input-clear-btn:hover {
            opacity: 1 !important;
            background: #8A681F !important;
            color: #FFFFFF !important;
            transform: translateY(-50%) scale(1.1) !important;
        }
    </style>

    <!-- ════════════ GLOBAL PRODUCTS & MODAL ENGINE BOOTSTRAP ════════════ -->
    <script>
        window.allProducts = <?php echo json_encode(isset($catalogProducts) ? $catalogProducts : (isset($products) ? $products : [])); ?>;
        window.catalogProducts = window.allProducts;
        window.products = window.allProducts;
        window.openQuickView = function(id) { if(typeof window.openQV === 'function') window.openQV(id); };
        window.openQuickViewModal = function(id) { if(typeof window.openQV === 'function') window.openQV(id); };
    </script>
<?php
if (is_file(__DIR__ . '/src/ThemeCustomizer.php')) {
    require_once __DIR__ . '/src/ThemeCustomizer.php';
    echo \DTBrand\ThemeCustomizer::renderActivePublicHeadTag();
}
?>
</head>
<body>

    <!-- ═══ Mobile Sidebar Backdrop ═══ -->
    <div class="ws-sidebar-backdrop" id="wsSidebarBackdrop" onclick="toggleSidebar(false)"></div>

    <!-- ═══ Modern Clean Top Header (TailAdmin Style with Gold Brand Theme & Shop Page Mobile Search) ═══ -->
    <header class="ws-header" id="wsMainHeader">
        <!-- Normal Header View (Desktop & Mobile Initial View) -->
        <div class="ws-header-normal-view" id="wsHeaderNormalView">
            <div class="ws-header-left">
                <button class="ws-menu-toggle-btn" id="wsMenuToggleBtn" onclick="toggleSidebar()" aria-label="Toggle Menu">
                    <svg viewBox="0 0 24 24"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
                </button>

                <!-- Mobile Brand Title (Center/Left) -->
                <div class="ws-mobile-header-brand">
                    <span class="ws-mob-logo-text">DT BRAND'S B2B</span>
                </div>
            </div>

            <div class="ws-header-right">
                <!-- Mobile Search Icon Trigger Button (Shown on mobile only, like Shop Page Header) -->
                <button class="ws-hdr-icon-btn mobile-search-trigger-btn" id="wsMobileSearchTriggerBtn" onclick="openMobileSearchOverlay()" aria-label="Open Search" title="Search">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="11" cy="11" r="8"></circle>
                        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                    </svg>
                </button>

                <!-- Wishlist Button -->
                <button class="ws-hdr-icon-btn" id="headerWishlistBtn" title="Reseller Wishlist" onclick="if(typeof window.openWishlistDrawer==='function'){window.openWishlistDrawer();}else if(typeof window.openWishlist==='function'){window.openWishlist();}" aria-label="Reseller Wishlist">
                    <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
                    <span class="ws-hdr-badge" id="headerWishlistBadge" style="display:none;">0</span>
                </button>

                <!-- Cart Button -->
                <button class="ws-hdr-icon-btn" id="headerCartBtn" title="Reseller Cart" onclick="if(typeof window.openCartDrawer==='function'){window.openCartDrawer();}else if(typeof window.openCart==='function'){window.openCart();}" aria-label="Reseller Cart">
                    <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                    <span class="ws-hdr-badge gold" id="headerCartBadge" style="display:none;">0</span>
                </button>

                <!-- Notifications Bell -->
                <button class="ws-hdr-icon-btn" title="Notifications" onclick="openResellerNotificationsModal()">
                    <svg viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                    <span class="ws-notif-dot" style="display:none;"></span>
                </button>

                <!-- User Profile Pill -->
                <div class="ws-user-profile-btn" onclick="switchWsTab('details')" title="Reseller Profile">
                    <img src="/assets/images/profile.png" alt="User" class="ws-user-avatar-img" id="headerUserAvatar" loading="lazy" decoding="async">
                    <div class="ws-user-name-text">
                        <span id="headerUserName"><?= htmlspecialchars($activeUserName) ?></span>
                        <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg>
                    </div>
                </div>
            </div>
        </div>

        <!-- ═══ Mobile Full-Header Search Bar Overlay (Exact Shop Page Style & Rules) ═══ -->
        <div class="mobile-full-search-bar ws-mobile-search-overlay" id="wsMobileFullSearchBar">
            <div class="mobile-search-input-wrap">
                <svg class="mobile-search-left-icon" viewBox="0 0 24 24">
                    <circle cx="11" cy="11" r="8"></circle>
                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                <input
                    type="text"
                    class="mobile-search-input-field"
                    id="wsMobileSearchInput"
                    placeholder="Search customers, orders, SKU, phone..."
                    autocomplete="off"
                    oninput="handleGlobalSearch(this.value); handleMobileSearchInput(this.value);"
                    aria-label="Search dashboard items"
                >
                <button type="button" class="mobile-search-clear-btn" id="wsMobileSearchClearBtn" onclick="clearMobileGlobalSearch()" aria-label="Clear search">
                    <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
                <button type="button" class="mobile-search-submit-icon-btn ws-search-action-btn" id="wsMobileSearchSubmitIconBtn" aria-label="Search">
                    <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                </button>
            </div>

            <!-- Right Close Button (Closes mobile search overlay) -->
            <button type="button" class="mobile-search-close-btn" id="wsMobileSearchCloseBtn" onclick="closeMobileSearchOverlay()" aria-label="Close search">
                <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
        </div>
    </header>

    <!-- ═══ Main App Layout Grid ═══ -->
    <div class="ws-app-layout">

        <!-- ── Left Sidebar Navigation (TailAdmin Style with Gold Theme) ── -->
        <aside class="ws-sidebar" id="wsSidebar">
            <div class="ws-sidebar-brand-box">
                <a href="/reseller.php" style="display:flex; align-items:center; text-decoration:none;">
                    <img src="/assets/images/logo.png" onerror="this.onerror=null; this.src='/assets/images/no-image.svg';" alt="DT Brand's" class="ws-brand-img-logo" style="height:36px; width:auto; max-width:150px; object-fit:contain;">
                </a>
                <button class="ws-sidebar-close-btn" onclick="toggleSidebar(false)" aria-label="Close Menu"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
            </div>

            <!-- VIP Reseller User Card in Sidebar (Pinned, never clips under brand bar) -->
            <div class="ws-side-user-card" onclick="switchWsTab('details'); toggleSidebar(false);" style="margin: 8px 8px 4px; padding: 7px 9px; background: linear-gradient(135deg, #FAF5E8 0%, #FFFFFF 100%); border: 1.2px solid rgba(212,175,55,0.35); border-radius: 9px; display: flex; align-items: center; gap: 8px; cursor: pointer; box-shadow: 0 2px 6px rgba(138,104,31,0.06); flex-shrink: 0;">
                <img src="/assets/images/profile.png" alt="User" style="width: 28px; height: 28px; border-radius: 50%; border: 1.5px solid var(--ws-gold-primary); object-fit: cover; flex-shrink: 0;" loading="lazy" decoding="async">
                <div style="flex: 1; min-width: 0;">
                    <div style="font-size: 0.76rem; font-weight: 800; color: #1C1917; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" id="sideUserName"><?= htmlspecialchars($activeUserName) ?></div>
                    <div style="font-size: 0.60rem; font-weight: 700; color: #8A681F; display: flex; align-items: center; gap: 2px;">
                        <span><svg width="12" height="12" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="2" style="vertical-align:-1px; margin-right:3px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>Verified Reseller</span>
                    </div>
                </div>
                <span style="font-size: 0.58rem; font-weight: 800; background: #DCFCE7; color: #15803D; padding: 2px 5px; border-radius: 6px; border: 1px solid #BBF7D0; flex-shrink: 0;">Tier 1</span>
            </div>

            <div class="ws-sidebar-scroll">

                <div class="ws-nav-category">MENU</div>
                <ul class="ws-nav-list">
                    <li>
                        <a class="ws-nav-item active" onclick="switchWsTab('overview')">
                            <svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                            <span>Dashboard</span>
                        </a>
                    </li>
                    <li>
                        <a class="ws-nav-item" onclick="switchWsTab('orders')">
                            <svg viewBox="0 0 24 24"><line x1="16.5" y1="9.4" x2="7.5" y2="4.21"></line><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                            <span>Orders</span>
                            <span class="ws-nav-badge" id="navOrdersCount"><?= $totalOrders ?></span>
                        </a>
                    </li>
                    <li>
                        <a class="ws-nav-item" onclick="switchWsTab('reports')">
                            <svg viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
                            <span>Reports</span>
                            <span class="ws-nav-badge gold">NEW</span>
                        </a>
                    </li>
                    <li>
                        <a class="ws-nav-item" id="sidebarNavCatalog" onclick="openWsCatalogCategoryModal()" style="cursor:pointer;">
                            <svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                            <span>Catalog</span>
                            <span class="ws-nav-badge gold" style="font-size:0.62rem; padding:2px 5px; letter-spacing:0.3px;">SELECT</span>
                        </a>
                    </li>
                    <li>
                        <a class="ws-nav-item" onclick="switchWsTab('tracking')">
                            <svg viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                            <span>Live Tracking</span>
                        </a>
                    </li>
                    <li>
                        <a class="ws-nav-item" onclick="switchWsTab('support')">
                            <svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                            <span>Support Desk</span>
                        </a>
                    </li>
                </ul>

                <div class="ws-nav-category">RESELLER CRM & PROFIT</div>
                <ul class="ws-nav-list">
                    <li>
                        <a class="ws-nav-item" onclick="switchWsTab('customers')">
                            <svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                            <span>Customers</span>
                            <span class="ws-nav-badge gold" id="navCustomersCount"><?= count($crmContacts) ?></span>
                        </a>
                    </li>
                    <li>
                        <a class="ws-nav-item" onclick="openResellerQuickOrderDrawer()">
                            <svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                            <span>Quick Order</span>
                            <span class="ws-nav-badge" style="background:#10B981; color:#FFFFFF;">FAST</span>
                        </a>
                    </li>
                    <li>
                        <a class="ws-nav-item" onclick="switchWsTab('profit')">
                            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>
                            <span>Profit Center</span>
                        </a>
                    </li>
                    <li>
                        <a class="ws-nav-item" onclick="switchWsTab('followups')">
                            <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                            <span>Customers Follow-up</span>
                            <span class="ws-nav-badge" id="navFollowupsDueBadge" style="background:#EF4444; color:#FFFFFF; display:none;">0</span>
                        </a>
                    </li>
                    <li>
                        <a class="ws-nav-item" onclick="switchWsTab('recommendations')">
                            <svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                            <span>Recommendations</span>
                        </a>
                    </li>
                </ul>

                <div class="ws-nav-category">SETTINGS</div>
                <ul class="ws-nav-list">
                    <li>
                        <a class="ws-nav-item" onclick="switchWsTab('details')">
                            <svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                            <span>My Profile</span>
                        </a>
                    </li>
                    <li>
                        <a class="ws-nav-item" onclick="switchWsTab('gst')">
                            <svg viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                            <span>GST Profile</span>
                        </a>
                    </li>
                    <li>
                        <a class="ws-nav-item" onclick="switchWsTab('address')">
                            <svg viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                            <span>Address Book</span>
                        </a>
                    </li>
                </ul>
            </div>

            <div class="ws-sidebar-footer">
                <button class="ws-logout-btn" onclick="handleWholesalerLogout()">
                    <svg style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2.2;" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                    <span>Sign Out</span>
                </button>
            </div>
        </aside>

        <!-- ── Main Content Container ── -->
        <main class="ws-main-content">

            <!-- ═══════════════════════════════════════
                 TAB 1: OVERVIEW DASHBOARD (TAILADMIN SIZES WITH HERITAGE GOLD)
            ═══════════════════════════════════════ -->
            <section class="ws-tab-pane active" id="tabPaneOverview">

                <!-- Top 4 Primary Metric Stat Cards (3D Frosted Glass Palette with Animated SVGs) -->
                <div class="ws-metric-cards-grid">

                    <!-- Metric Card 1: Account Tier (Interactive VIP Tier Roadmap Modal Trigger) -->
                    <div class="ws-stat-box" onclick="openVipTierModal()" style="cursor:pointer; position:relative;" title="Tap to view VIP Tier Roadmap">
                        <!-- Left Corner 3D Diagonal Tircha Tag -->
                        <div class="ws-tier-ribbon-tag non-vip" id="wsTierRibbonTag">
                            <span id="wsTierRibbonText"><?= $totalOrders >= 50 ? 'TIER 2 VIP' : 'NON VIP' ?></span>
                        </div>

                        <div class="ws-stat-head-row" style="padding-left:14px;">
                            <div class="ws-stat-label" id="statLabel1">B2B Account Tier</div>
                            <div class="ws-stat-ico-wrap tier">
                                <svg class="ws-anim-stat-ico crown" viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z" fill="#D4AF37" stroke="#92400E" stroke-width="1.2" stroke-linejoin="round"></path><circle cx="12" cy="3" r="1.5" fill="#F59E0B"></circle><circle cx="4" cy="4" r="1.2" fill="#F59E0B"></circle><circle cx="20" cy="4" r="1.2" fill="#F59E0B"></circle></svg>
                            </div>
                        </div>
                        <div class="ws-stat-val-row">
                            <div class="ws-stat-val-num" id="statVal1" style="color:var(--ws-gold-primary); font-family:var(--ws-font-serif);"><?= $totalOrders >= 50 ? 'Tier 2' : 'Tier 1' ?></div>
                            <div style="display:flex; align-items:center; gap:5px;">
                                <div class="ws-roadmap-link-wrap" onclick="event.stopPropagation(); openVipTierModal();" title="View VIP Roadmap">
                                    <span class="ws-roadmap-link-text">Roadmap <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle;"><polyline points="9 18 15 12 9 6"></polyline></svg></span>
                                    <div class="ws-roadmap-running-line"></div>
                                </div>
                                <span class="ws-trend-pill up" id="statPill1"><?= $totalOrders ?> / 50 Orders</span>
                            </div>
                        </div>
                    </div>

                    <!-- Metric Card 2: Orders -->
                    <div class="ws-stat-box">
                        <div class="ws-stat-head-row">
                            <div class="ws-stat-label" id="statLabel2">Total Orders</div>
                            <div class="ws-stat-ico-wrap orders">
                                <svg class="ws-anim-stat-ico box" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#2563EB" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="16.5" y1="9.4" x2="7.5" y2="4.21"></line><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                            </div>
                        </div>
                        <div class="ws-stat-val-row">
                            <div class="ws-stat-val-num" id="statVal2"><?= $totalOrders ?></div>
                            <span class="ws-trend-pill up" id="statPill2"><?= $pendingOrders ?> In Progress</span>
                        </div>
                    </div>

                    <!-- Metric Card 3: Total Quantity -->
                    <div class="ws-stat-box">
                        <div class="ws-stat-head-row">
                            <div class="ws-stat-label" id="statLabel3">Total Quantity (Units)</div>
                            <div class="ws-stat-ico-wrap qty">
                                <svg class="ws-anim-stat-ico stack" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#10B981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>
                            </div>
                        </div>
                        <div class="ws-stat-val-row">
                            <div class="ws-stat-val-num" id="statVal3"><?= number_format($totalUnits) ?> <span style="font-size:0.85rem; font-weight:700; color:var(--ws-text-muted);">Pcs</span></div>
                            <span class="ws-trend-pill up" id="statPill3"><?= $totalOrders ?> Consignments</span>
                        </div>
                    </div>

                    <!-- Metric Card 4: Total Revenue Turnover -->
                    <div class="ws-stat-box">
                        <div class="ws-stat-head-row">
                            <div class="ws-stat-label" id="statLabel4">Total B2B Turnover</div>
                            <div class="ws-stat-ico-wrap turnover">
                                <svg class="ws-anim-stat-ico turnover" viewBox="0 0 24 24" width="18" height="18" fill="none"><circle cx="12" cy="12" r="9" fill="#F59E0B" fill-opacity="0.2" stroke="#D97706" stroke-width="1.5"></circle><path d="M10 8h4M10 11h3.5M10 8v8M12.5 11c1.4 0 1.8 1 1.8 1.8s-.4 1.8-1.8 1.8h-2.5" stroke="#78350F" stroke-width="1.4" stroke-linecap="round"></path></svg>
                            </div>
                        </div>
                        <div class="ws-stat-val-row">
                            <div class="ws-stat-val-num" id="statVal4" style="color:var(--ws-gold-primary);">₹<?= number_format($lifetimeSpend) ?></div>
                            <span class="ws-trend-pill up" id="statPill4">Gross Volume</span>
                        </div>
                    </div>

                </div>

                <!-- ── Modern Frosted Gold Glassy Animated B2B Wallet & Coins Strip ── -->
                <div class="ws-wallet-strip" onclick="openFullWalletModal()" style="cursor:pointer;" title="Click to view Gold Wallet & Passbook">
                    <!-- Left Corner Micro 3D Diagonal Tircha Tag -->
                    <div class="ws-wallet-ribbon-tag">
                        <span><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-1px; margin-right:4px;"><rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="M7 15h0M2 10h20"></path></svg>WALLET</span>
                    </div>

                    <!-- Left: Total Balance & Total Coins Metrics (Frosted Gold Glass Styling) -->
                    <div class="ws-wallet-metrics-group">
                        <!-- Metric 1: Total Balance -->
                        <div class="ws-wallet-metric-item">
                            <div class="ws-wallet-icon-wrapper">
                                <svg class="ws-anim-wallet-svg" viewBox="0 0 28 28" fill="none">
                                    <defs>
                                        <linearGradient id="wsGoldLeather" x1="0%" y1="0%" x2="100%" y2="100%">
                                            <stop offset="0%" stop-color="#D4AF37"/>
                                            <stop offset="60%" stop-color="#AA8222"/>
                                            <stop offset="100%" stop-color="#785912"/>
                                        </linearGradient>
                                        <linearGradient id="wsGoldCoinShine" x1="0%" y1="0%" x2="100%" y2="100%">
                                            <stop offset="0%" stop-color="#FFFBEB"/>
                                            <stop offset="50%" stop-color="#FCD34D"/>
                                            <stop offset="100%" stop-color="#D97706"/>
                                        </linearGradient>
                                    </defs>
                                    <!-- Money Bills peeking from top -->
                                    <path d="M7 6V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v2" stroke="#10B981" stroke-width="1.8" fill="rgba(16,185,129,0.2)" stroke-linecap="round"/>
                                    <path d="M9 4.5h8" stroke="#10B981" stroke-width="1.2" stroke-linecap="round"/>
                                    <!-- Wallet main body -->
                                    <rect x="3" y="6" width="22" height="17" rx="3.5" fill="url(#wsGoldLeather)" stroke="#8A681F" stroke-width="1.2"/>
                                    <!-- Wallet inner fold line -->
                                    <path d="M3 10.5h22" stroke="rgba(255,255,255,0.35)" stroke-width="1"/>
                                    <!-- Wallet side clasp / flap -->
                                    <path d="M16 11.5h6.5a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5H16a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2z" fill="#785912" stroke="#D4AF37" stroke-width="1.2"/>
                                    <!-- Golden clasp coin button -->
                                    <circle cx="20.5" cy="14.5" r="1.6" fill="url(#wsGoldCoinShine)" stroke="#FFFFFF" stroke-width="0.8"/>
                                </svg>
                            </div>
                            <div class="ws-wallet-metric-content">
                                <span class="ws-wallet-metric-label">Total Balance</span>
                                <span class="ws-wallet-metric-value" id="walletAvailableBalance">₹<?= number_format($availableBalance) ?></span>
                            </div>
                        </div>

                        <!-- Metric 2: Total Coins -->
                        <div class="ws-wallet-metric-item">
                            <div class="ws-wallet-icon-wrapper coin">
                                <svg class="ws-anim-coin-svg" viewBox="0 0 28 28" fill="none">
                                    <defs>
                                        <linearGradient id="wsCoinGradDirect" x1="0%" y1="0%" x2="100%" y2="100%">
                                            <stop offset="0%" stop-color="#FFFBEB"/>
                                            <stop offset="50%" stop-color="#FCD34D"/>
                                            <stop offset="100%" stop-color="#D97706"/>
                                        </linearGradient>
                                    </defs>
                                    <!-- Outer Golden Coin Ring -->
                                    <circle cx="14" cy="14" r="11" fill="url(#wsCoinGradDirect)" stroke="#8A681F" stroke-width="1.4"/>
                                    <!-- Inner Star/Coin Ring Pattern -->
                                    <circle cx="14" cy="14" r="8.5" stroke="#FFFFFF" stroke-opacity="0.85" stroke-dasharray="2 1.5" stroke-width="1"/>
                                    <!-- Centered Rupee / Silk Emblem -->
                                    <path d="M11 10h6M11 13h5M11 10v7M14 13c1.8 0 2.4 1.4 2.4 2.4s-.8 2-2.4 2h-3" stroke="#78350F" stroke-width="1.6" stroke-linecap="round"/>
                                </svg>
                            </div>
                            <div class="ws-wallet-metric-content">
                                <span class="ws-wallet-metric-label">Total Coins</span>
                                <span class="ws-wallet-metric-value gold" id="walletTotalCoins"><?= number_format($totalCoins) ?></span>
                            </div>
                        </div>
                    </div>

                    <!-- Right: Small Styled View Button -->
                    <div class="ws-wallet-strip-actions">
                        <button type="button" class="ws-btn ws-btn-wallet-view-sm" onclick="event.stopPropagation();openFullWalletModal();">
                            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                            <span>View</span>
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </button>
                    </div>
                </div>

                <!-- My Private Personal Link & Storefront Pass -->
                <div id="dtPersonalLinkB2bSlot" data-dt-personal-link-root="b2b" style="margin: 14px 0 18px;"></div>

                <!-- Middle Analytics Grid (Monthly Sales Bar Chart + Target Gauge) -->
                <div class="ws-analytics-grid">

                    <!-- Left: Monthly Sales Zigzag Line & Spline Area Chart (Luxury Style) -->
                    <div class="ws-analytics-card">
                        <div class="ws-card-top-bar" style="margin-bottom: 12px;">
                            <div>
                                <h3 id="chartTitle" style="margin:0; font-family:var(--ws-font-serif); font-size:1.02rem; color:var(--ws-gold-primary); font-weight:800;">Monthly Sales Trend</h3>
                                <p style="font-size:0.72rem; color:var(--ws-text-muted); margin-top:2px;" id="chartSubtitle">Consignment units & reseller turnover</p>
                            </div>
                            <div class="ws-chart-type-pill">
                                <button class="ws-chart-type-btn active" id="btnChartZigzag" onclick="switchSalesChartStyle('zigzag', this)">Zigzag</button>
                                <button class="ws-chart-type-btn" id="btnChartSmooth" onclick="switchSalesChartStyle('smooth', this)">Smooth</button>
                            </div>
                        </div>

                        <!-- Live Tooltip Display -->
                        <div class="ws-chart-tooltip" id="chartLiveTooltip">
                            <span class="ws-chart-tooltip-dot"></span>
                            <span id="chartTooltipText">Aug (Current): ₹<?= number_format($lifetimeSpend) ?> • <?= number_format($totalUnits) ?> Pcs</span>
                        </div>

                        <div class="ws-chart-wrapper" id="salesChartMainWrapper">
                            <div class="ws-chart-svg-container">
                                <!-- Y Axis Labels -->
                                <div class="ws-chart-y-axis">
                                    <span>400k</span>
                                    <span>300k</span>
                                    <span>200k</span>
                                    <span>100k</span>
                                    <span>0k</span>
                                </div>

                                <svg class="ws-chart-svg" viewBox="0 0 600 170" preserveAspectRatio="none" style="padding-left: 34px;">
                                    <defs>
                                        <!-- Gold Gradient for the Line -->
                                        <linearGradient id="wsGoldLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                                            <stop offset="0%" stop-color="#8A681F" />
                                            <stop offset="35%" stop-color="#C5A859" />
                                            <stop offset="70%" stop-color="#D4AF37" />
                                            <stop offset="100%" stop-color="#6F5218" />
                                        </linearGradient>

                                        <!-- Translucent Gold Area Fill Gradient -->
                                        <linearGradient id="wsGoldAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                                            <stop offset="0%" stop-color="#C5A859" stop-opacity="0.45" />
                                            <stop offset="60%" stop-color="#8A681F" stop-opacity="0.15" />
                                            <stop offset="100%" stop-color="#8A681F" stop-opacity="0.01" />
                                        </linearGradient>
                                    </defs>

                                    <!-- Horizontal Dashed Grid Lines (Clean 400k to 0k Range) -->
                                    <line class="ws-chart-gridline" x1="0" y1="20" x2="600" y2="20" />
                                    <line class="ws-chart-gridline" x1="0" y1="55" x2="600" y2="55" />
                                    <line class="ws-chart-gridline" x1="0" y1="90" x2="600" y2="90" />
                                    <line class="ws-chart-gridline" x1="0" y1="125" x2="600" y2="125" />
                                    <line class="ws-chart-gridline" x1="0" y1="158" x2="600" y2="158" />

                                    <!-- Dynamic Sales Area Fill -->
                                    <path class="ws-chart-zigzag-area" id="svgAreaPath"
                                          d="<?= htmlspecialchars($initialChartArea) ?>" />

                                    <!-- Dynamic Sales Line Stroke -->
                                    <path class="ws-chart-zigzag-line" id="svgLinePath"
                                          d="<?= htmlspecialchars($initialChartLine) ?>" />

                                    <!-- 12 Month Interactive Nodes (Dynamically Placed) -->
                                    <?php foreach ($chartPoints as $pi => $pt): ?>
                                    <circle class="ws-chart-node<?= $pi === 7 ? ' active' : '' ?>" cx="<?= $pt['x'] ?>" cy="<?= $pt['y'] ?>" onmouseover="showChartNodeTooltip(<?= $pi ?>)" onclick="showChartNodeTooltip(<?= $pi ?>)" />
                                    <?php endforeach; ?>
                                </svg>
                            </div>

                            <!-- X Axis Month Labels -->
                            <div class="ws-chart-x-axis">
                                <span onmouseover="showChartNodeTooltip(0)" onclick="showChartNodeTooltip(0)">Jan</span>
                                <span onmouseover="showChartNodeTooltip(1)" onclick="showChartNodeTooltip(1)">Feb</span>
                                <span onmouseover="showChartNodeTooltip(2)" onclick="showChartNodeTooltip(2)">Mar</span>
                                <span onmouseover="showChartNodeTooltip(3)" onclick="showChartNodeTooltip(3)">Apr</span>
                                <span onmouseover="showChartNodeTooltip(4)" onclick="showChartNodeTooltip(4)">May</span>
                                <span onmouseover="showChartNodeTooltip(5)" onclick="showChartNodeTooltip(5)">Jun</span>
                                <span onmouseover="showChartNodeTooltip(6)" onclick="showChartNodeTooltip(6)">Jul</span>
                                <span class="active" onmouseover="showChartNodeTooltip(7)" onclick="showChartNodeTooltip(7)">Aug</span>
                                <span onmouseover="showChartNodeTooltip(8)" onclick="showChartNodeTooltip(8)">Sep</span>
                                <span onmouseover="showChartNodeTooltip(9)" onclick="showChartNodeTooltip(9)">Oct</span>
                                <span onmouseover="showChartNodeTooltip(10)" onclick="showChartNodeTooltip(10)">Nov</span>
                                <span onmouseover="showChartNodeTooltip(11)" onclick="showChartNodeTooltip(11)">Dec</span>
                            </div>
                        </div>
                    </div>

                    <!-- Right: Semi-Circular Target Gauge (Royal Gold Arc & Animated Glow) -->
                    <div class="ws-analytics-card">
                        <div class="ws-card-top-bar" style="margin-bottom: 8px;">
                            <div>
                                <h3 style="margin:0; font-family:var(--ws-font-serif); font-size:1.02rem; color:var(--ws-gold-primary); font-weight:800;">Reseller Target</h3>
                                <p style="font-size:0.72rem; color:var(--ws-text-muted); margin-top:2px;">Monthly resale target & profit velocity</p>
                            </div>
                            <span class="ws-trend-pill up"><?= $gaugePercent ?>% Quota</span>
                        </div>

                        <div class="ws-gauge-wrap">
                            <svg class="ws-gauge-svg" viewBox="0 0 200 110">
                                <defs>
                                    <linearGradient id="goldGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                                        <stop offset="0%" stop-color="#8A681F"/>
                                        <stop offset="35%" stop-color="#C5A859"/>
                                        <stop offset="70%" stop-color="#D4AF37"/>
                                        <stop offset="100%" stop-color="#FFE082"/>
                                    </linearGradient>
                                    <filter id="gaugeGlow" x="-20%" y="-20%" width="140%" height="140%">
                                        <feGaussianBlur stdDeviation="4" result="blur" />
                                        <feComposite in="SourceGraphic" in2="blur" operator="over" />
                                    </filter>
                                </defs>
                                <path class="ws-gauge-bg-arc" d="M 20 100 A 80 80 0 0 1 180 100"></path>
                                <path class="ws-gauge-fill-arc" id="targetGaugeFill" d="M 20 100 A 80 80 0 0 1 180 100" style="stroke-dashoffset: <?= $gaugeOffset ?>;"></path>
                                <!-- Glowing Leading Indicator Circle on Arc Tip -->
                                <circle id="targetGaugeIndicatorGlow" cx="<?= $gaugeTipCx ?>" cy="<?= $gaugeTipCy ?>" r="6" fill="#FFE082" stroke="#8A681F" stroke-width="2.5" filter="url(#gaugeGlow)" style="<?= $gaugePercent > 0 ? '' : 'opacity:0;' ?>" />
                                <circle id="targetGaugeIndicatorDot" cx="<?= $gaugeTipCx ?>" cy="<?= $gaugeTipCy ?>" r="2.5" fill="#FFFFFF" style="<?= $gaugePercent > 0 ? '' : 'opacity:0;' ?>" />
                            </svg>
                            <div class="ws-gauge-center-text" id="targetGaugeVal"><?= $gaugePercent ?>%</div>
                            <div class="ws-gauge-badge" id="targetGaugeBadge">
                                <svg style="width:12px;height:12px;stroke:currentColor;fill:none;stroke-width:2.5;" viewBox="0 0 24 24"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>
                                <span><?= $totalOrders > 0 ? ($totalOrders . ' Verified Orders') : 'Target Tracking' ?></span>
                            </div>
                            <p class="ws-gauge-desc" id="targetGaugeDesc">
                                <?= $totalOrders > 0 ? ('You achieved <strong>₹' . number_format($targetAchieved) . '</strong> in resale orders. Just <strong>₹' . number_format($targetRemaining) . '</strong> left to complete ' . htmlspecialchars($tierName) . ' quota!') : 'You have not placed any orders yet. Place your first order to start target tracking!' ?>
                            </p>
                        </div>

                        <div class="ws-gauge-stats-row">
                            <div class="ws-gauge-stat-pill">
                                <div class="ws-g-stat-label">Target</div>
                                <div class="ws-g-stat-val" id="gStatTarget" style="color:var(--ws-danger);">₹2.50L</div>
                            </div>
                            <div class="ws-gauge-stat-pill">
                                <div class="ws-g-stat-label">Achieved</div>
                                <div class="ws-g-stat-val" id="gStatRevenue" style="color:var(--ws-success);">₹<?= number_format($targetAchieved) ?></div>
                            </div>
                            <div class="ws-gauge-stat-pill">
                                <div class="ws-g-stat-label">Velocity</div>
                                <div class="ws-g-stat-val" id="gStatToday" style="color:var(--ws-gold-primary);">₹<?= $totalOrders > 0 ? number_format(round($lifetimeSpend / 30)) : '0' ?>/d</div>
                            </div>
                        </div>
                    </div>

                </div>

                <!-- ── Full Comprehensive Statistics & Analytics Card ── -->
                <div class="ws-statistics-card">
                    <div class="ws-section-header" style="margin-bottom:0;">
                        <div class="ws-sec-title-box">
                            <h3 id="statsMainTitle">Statistics & Performance Analytics</h3>
                            <p id="statsSubtitle"><?= $totalOrders > 0 ? "Weekly Reseller Sales, Profit Margins & Customer Delivery Performance" : "Zero active reseller consignments recorded. Place stock orders from the live catalog." ?></p>
                        </div>

                        <div class="ws-sec-actions-row">
                            <div class="ws-segmented-control">
                                <button class="ws-seg-btn active" id="statBtnOverview" onclick="setOverviewFilter('overview', this)">Overview</button>
                                <button class="ws-seg-btn" id="statBtnSales" onclick="setOverviewFilter('sales', this)">Sales</button>
                                <button class="ws-seg-btn" id="statBtnRevenue" onclick="setOverviewFilter('revenue', this)">Revenue</button>
                            </div>
                            <div class="ws-date-range-pill" id="dateRangeBtn" onclick="openDateRangePicker()">
                                <svg class="ws-ico gold" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                                <span id="selectedDateRangeLabel">Current Cycle</span>
                                <svg style="width:12px;height:12px;stroke:currentColor;fill:none;stroke-width:2;margin-left:2px;" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg>
                            </div>
                        </div>
                    </div>

                    <!-- 3-Column Multi-Dimensional Analytics Grid -->
                    <div class="ws-stats-grid" id="statsDynamicContent">

                        <!-- Column 1: Category Volume Mix & Target Fulfillment -->
                        <div>
                            <div class="ws-stats-col-title">
                                <span id="catBreakdownTitle"><svg class="ws-ico gold" style="margin-right:5px;" viewBox="0 0 24 24"><path d="M20.38 3.46L16 2 12 5.5 8 2l-4.38 1.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"></path></svg> Category Resale Breakdown</span>
                            </div>
                            <div class="ws-cat-prog-list" id="catProgList">
                                <div class="ws-cat-prog-item">
                                    <div class="ws-cat-prog-header">
                                        <span class="ws-cat-prog-name"><?= $totalOrders > 0 ? 'All Recorded Categories' : 'No Category Orders Yet' ?></span>
                                        <span class="ws-cat-prog-val">₹<?= number_format($lifetimeSpend) ?> (<?= $totalOrders > 0 ? '100%' : '0%' ?>)</span>
                                    </div>
                                    <div class="ws-cat-prog-track">
                                        <div class="ws-cat-prog-fill" style="width: <?= $totalOrders > 0 ? '100%' : '0%' ?>;"></div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Column 2: Key Operational Metrics (KPIs) -->
                        <div>
                            <div class="ws-stats-col-title">
                                <span><svg class="ws-ico gold" style="margin-right:5px;" viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg> Key Reseller Performance (KPIs)</span>
                            </div>
                            <div class="ws-kpi-grid" id="kpiGrid">
                                <div class="ws-kpi-box">
                                    <div class="ws-kpi-label">Avg. Reseller Margin</div>
                                    <div class="ws-kpi-num"><?= $realKpis['commission_rate'] ?? 15 ?>%</div>
                                    <div class="ws-kpi-sub"><?= $totalOrders > 0 ? '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;" aria-hidden="true"><line x1="12" y1="19" x2="12" y2="5"></line><polyline points="5 12 12 5 19 12"></polyline></svg> Direct Atelier Margins' : '15% Standard Margin' ?></div>
                                </div>
                                <div class="ws-kpi-box">
                                    <div class="ws-kpi-label">Orders Dispatched</div>
                                    <div class="ws-kpi-num"><?= $totalOrders > 0 ? (($deliveredCount + $shippedCount) . ' / ' . $totalOrders) : '0 Dispatched' ?></div>
                                    <div class="ws-kpi-sub"><svg class="ws-ico gold ws-ico-sm" viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg> Express Customer Dispatch</div>
                                </div>
                                <div class="ws-kpi-box">
                                    <div class="ws-kpi-label">Total Resale Earned</div>
                                    <div class="ws-kpi-num">₹<?= number_format($totalEarnings) ?></div>
                                    <div class="ws-kpi-sub"><svg class="ws-ico gold ws-ico-sm" viewBox="0 0 24 24"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path><polyline points="16 6 12 2 8 6"></polyline><line x1="12" y1="2" x2="12" y2="15"></line></svg> <?= $totalOrders ?> Orders Realized</div>
                                </div>
                                <div class="ws-kpi-box">
                                    <div class="ws-kpi-label">Fulfillment Rate</div>
                                    <div class="ws-kpi-num"><?= $totalOrders > 0 ? (round((($deliveredCount + $shippedCount) / $totalOrders) * 100, 1) . '%') : '0%' ?></div>
                                    <div class="ws-kpi-sub"><svg class="ws-ico gold ws-ico-sm" viewBox="0 0 24 24"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg> <?= $totalOrders ?> Consignments Recorded</div>
                                </div>
                            </div>
                        </div>

                        <!-- Column 3: VIP Tier Roadmap Milestone -->
                        <div>
                            <div class="ws-stats-col-title">
                                <span><svg class="ws-ico gold" style="margin-right:5px;" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle></svg> VIP Tier Milestone</span>
                            </div>
                            <div class="ws-tier-status-box" style="padding:14px; display:flex; flex-direction:column; justify-content:space-between; background:linear-gradient(135deg, #FFFFFF 0%, #FEFAF0 100%); border:1.5px solid rgba(212,175,55,0.45); border-radius:12px;">
                                <div>
                                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                                        <span class="ws-tier-badge active" id="statsMilestoneBadge" style="font-size:0.60rem; font-weight:800;"><?= $tierName ?></span>
                                        <span id="statsMilestoneOrders" style="font-size:0.66rem; font-weight:800; color:#15803D;"><?= $totalOrders ?> / 50 Orders</span>
                                    </div>
                                    <h4 id="statsMilestoneVal" style="font-size:1.10rem; font-weight:900; color:var(--ws-text-main); margin:0 0 6px; font-family:var(--ws-font-serif); letter-spacing:0.2px;">
                                        <?= $tierName ?>
                                    </h4>
                                    <!-- Progress Bar -->
                                    <div style="height:6px; background:#F1ECE1; border-radius:4px; overflow:hidden; margin-bottom:8px;">
                                        <div id="statsMilestoneBar" style="height:100%; width:<?= min(100, round(($totalOrders / 50) * 100)) ?>%; background:linear-gradient(90deg, #10B981, #059669); border-radius:4px;"></div>
                                    </div>
                                    <p id="statsMilestoneDesc" style="font-size:0.73rem; color:#57534E; line-height:1.35; margin:0;">
                                        Complete <strong><?= $tierRemaining ?> more orders</strong> to automatically unlock <strong>Tier 2: Silver Reseller</strong> with an extra +3% margin rebate!
                                    </p>
                                </div>

                                <button class="ws-btn ws-btn-primary ws-btn-sm" style="margin-top:10px; width:100%; justify-content:center;" onclick="openVipTierModal()">
                                    <svg class="ws-ico" style="stroke:#FFFFFF;margin-right:4px;" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg> View VIP Roadmap
                                </button>
                            </div>
                        </div>

                    </div>
                </div>

                <!-- Trending Catalog Carousel (Matches Shop Page Product Cards) -->
                <div class="ws-card">
                    <div class="ws-card-header">
                        <div class="ws-card-title-group" style="display:flex; align-items:center; gap:8px;">
                            <div style="width:32px; height:32px; border-radius:9px; background:linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%); border:1.5px solid rgba(217, 119, 6, 0.35); display:flex; align-items:center; justify-content:center; flex-shrink:0; box-shadow:0 2px 6px rgba(217,119,6,0.15);">
                                <svg class="ws-anim-flame-star" style="width:17px; height:17px;" viewBox="0 0 24 24" fill="none">
                                    <path d="M12 2l2.4 5.2 5.6.8-4 4 1 5.6-5-2.8-5 2.8 1-5.6-4-4 5.6-.8L12 2z" fill="url(#goldStarGradCatalog)" stroke="#B45309" stroke-width="1.2" stroke-linejoin="round"></path>
                                    <defs>
                                        <linearGradient id="goldStarGradCatalog" x1="0%" y1="0%" x2="100%" y2="100%">
                                            <stop offset="0%" stop-color="#FDE047"/>
                                            <stop offset="50%" stop-color="#F59E0B"/>
                                            <stop offset="100%" stop-color="#D97706"/>
                                        </linearGradient>
                                    </defs>
                                </svg>
                            </div>
                            <h3 style="font-family:var(--ws-font-serif); font-size:clamp(1.02rem, 1.8vw, 1.18rem); font-weight:800; color:var(--ws-text-main); margin:0; letter-spacing:0.2px;">
                                Trending Catalog
                            </h3>
                        </div>
                        <button class="ws-btn ws-btn-secondary ws-btn-sm" onclick="switchWsTab('trending')" style="font-weight:800; display:inline-flex; align-items:center; gap:4px;">
                            <span>View All (<?= count($catalogProducts) ?>)</span>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                        </button>
                    </div>

                    <div class="ws-slider-wrap">
                        <button class="ws-slider-nav-btn prev" onclick="slideTrendingProducts(-1)" aria-label="Previous"><svg style="width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2.5;" viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"></polyline></svg></button>
                        <div class="ws-slider-track" id="wsTrendingSliderTrack">
                            <?php foreach ($catalogProducts as $prod):
                                $badge_raw = $prod['badge'] ?? 'Bestseller';
                                $badge_slug = strtolower(preg_replace('/[^a-z0-9_-]/i', '', str_replace(' ', '-', (string)$badge_raw)));
                                // Guarded: retail_price is 0 for a product still awaiting pricing, and
                                // dividing by it threw DivisionByZeroError and blanked the dashboard.
                                $cardPrice = (float)($prod['effective_price'] ?? ($prod['reseller_price'] ?? ($prod['price'] ?? 0)));
                                $strikeVal = max((float)($prod['old_price'] ?? 0), (float)($prod['retail_price'] ?? 0));
                                $margin_pct = ($strikeVal > 0 && $cardPrice > 0 && $strikeVal > $cardPrice)
                                    ? (int)round((($strikeVal - $cardPrice) / $strikeVal) * 100)
                                    : 0;
                            ?>
                            <article class="product-card" data-product-id="<?= $prod['id'] ?>" data-selling-type="<?= htmlspecialchars((string)($prod['selling_type'] ?? 'single_piece')) ?>" role="listitem">
                                <div class="card-image-wrap">
                                    <a href="/product.php?id=<?= $prod['id'] ?>" style="display:block;width:100%;height:100%;">
                                        <!-- The onerror swap to product1.png is gone: a product with no photo
                                             used to display another product's saree as if it were its own. -->
                                        <img src="<?= htmlspecialchars($prod['image']) ?>" alt="<?= htmlspecialchars($prod['name']) ?>" class="card-img<?= empty($prod['has_photo']) ? ' card-img-empty' : '' ?>" loading="lazy">
                                    </a>
                                    <?php if (!empty($prod['badge'])): ?>
                                    <span class="card-badge badge-<?= $badge_slug ?>"><?= htmlspecialchars($prod['badge']) ?></span>
                                    <?php endif; ?>
                                    <!-- Wishlist Button -->
                                    <button type="button" class="card-wishlist-btn" data-id="<?= $prod['id'] ?>" onclick="event.stopPropagation();event.preventDefault();toggleWholesaleWishlist(<?= $prod['id'] ?>, this)" aria-label="Wishlist <?= htmlspecialchars($prod['name']) ?>" aria-pressed="false">
                                        <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
                                    </button>

                                    <!-- Mobile Quick View Button -->
                                    <button type="button" class="card-mobile-qv-btn quick-view-btn" data-id="<?= $prod['id'] ?>" onclick="event.stopPropagation();event.preventDefault();if(typeof window.openQV==='function'){window.openQV(<?= $prod['id'] ?>);}else{openQuickOrderModal(<?= htmlspecialchars(json_encode($prod)) ?>);}" aria-label="Quick View <?= htmlspecialchars($prod['name']) ?>">
                                        <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                                    </button>

                                    <!-- Desktop Quick View Overlay -->
                                    <div class="card-quick-view" aria-hidden="true">
                                        <button type="button" class="quick-view-btn" data-id="<?= $prod['id'] ?>" onclick="event.stopPropagation();event.preventDefault();if(typeof window.openQV==='function'){window.openQV(<?= $prod['id'] ?>);}else{openQuickOrderModal(<?= htmlspecialchars(json_encode($prod)) ?>);}">Quick View</button>
                                    </div>

                                    <!-- Share Button on Photo (Directly Above Category Tag) -->
                                    <button type="button" class="card-share-btn" data-id="<?= $prod['id'] ?>" aria-label="Share <?= htmlspecialchars($prod['name']) ?>" title="Share <?= htmlspecialchars($prod['name']) ?>" onclick="event.stopPropagation();event.preventDefault();if(typeof window.shareProductCard==='function'){shareProductCard(<?= $prod['id'] ?>);}else{shareWholesaleProduct(<?= htmlspecialchars(json_encode($prod)) ?>);}">
                                        <svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                                    </button>
                                    <?php if ($prod['category'] !== ''): ?>
                                    <span class="card-cat-photo-tag"><?= htmlspecialchars($prod['category']) ?></span>
                                    <?php endif; ?>
                                </div>
                                <div class="card-body">
                                    <h2 class="card-name">
                                        <a href="/product.php?id=<?= $prod['id'] ?>" style="color:inherit;text-decoration:none;">
                                            <?= htmlspecialchars($prod['name']) ?>
                                        </a>
                                    </h2>
                                    <div class="card-info-text-row">
                                        <?php if ($prod['color'] !== ''): ?>
                                        <span class="card-colors-text"><?= htmlspecialchars($prod['color']) ?></span>
                                        <?php endif; ?>
                                        <?php if (!empty($prod['moq'])): ?>
                                        <span class="card-sizes-text">MOQ: <?= (int)$prod['moq'] ?> Pcs</span>
                                        <?php elseif ($prod['size'] !== []): ?>
                                        <span class="card-sizes-text"><?= htmlspecialchars(implode(', ', $prod['size'])) ?></span>
                                        <?php endif; ?>
                                    </div>
                                    <div class="card-price-row">
                                        <div class="card-price-stack">
                                            <?php if ($cardPrice > 0): ?>
                                            <span class="card-price">₹<?= number_format($cardPrice) ?></span>
                                            <?php else: ?>
                                            <!-- Rs 0 used to be printed as a real price. -->
                                            <span class="card-price card-price-ask">Price on request</span>
                                            <?php endif; ?>
                                            <?php if ($cardPrice > 0 && $strikeVal > $cardPrice): ?>
                                            <span class="card-old-price">₹<?= number_format($strikeVal) ?></span>
                                            <?php endif; ?>
                                        </div>
                                        <!-- Direct Add to Cart '+' Button next to Sale Price -->
                                        <button type="button" class="card-smart-add-cart-btn" data-id="<?= $prod['id'] ?>" onclick="event.stopPropagation();event.preventDefault();directAddWholesaleToCart(<?= htmlspecialchars(json_encode($prod)) ?>, this)" aria-label="Add <?= htmlspecialchars($prod['name']) ?> to Cart" title="Direct Add to Cart">
                                            <svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                                        </button>
                                    </div>
                                </div>
                            </article>
                            <?php endforeach; ?>
                            <?php if (!$catalogHasProducts): ?>
                            <!-- Nothing is invented here any more, so an empty catalogue has to say so. -->
                            <div class="ws-empty-catalogue">No products are published yet. Add the catalogue in the admin panel and it appears here automatically.</div>
                            <?php endif; ?>
                        </div>
                        <button class="ws-slider-nav-btn next" onclick="slideTrendingProducts(1)" aria-label="Next"><svg style="width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2.5;" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg></button>
                    </div>
                </div>

                <!-- Recent Orders Snapshot -->
                <div class="ws-card">
                    <div class="ws-card-header">
                        <div class="ws-card-title-group" style="display:flex; align-items:center; gap:8px;">
                            <div style="width:32px; height:32px; border-radius:9px; background:linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%); border:1.5px solid rgba(217, 119, 6, 0.35); display:flex; align-items:center; justify-content:center; flex-shrink:0; box-shadow:0 2px 6px rgba(217,119,6,0.15);">
                                <svg style="width:17px; height:17px; stroke:#B45309; fill:none; stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round;" viewBox="0 0 24 24"><line x1="16.5" y1="9.4" x2="7.5" y2="4.21"></line><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                            </div>
                            <h3 style="font-family:var(--ws-font-serif); font-size:clamp(1.02rem, 1.8vw, 1.18rem); font-weight:800; color:var(--ws-text-main); margin:0; letter-spacing:0.2px;">
                                Recent Dispatches
                            </h3>
                        </div>
                        <button class="ws-btn ws-btn-secondary ws-btn-sm" onclick="switchWsTab('orders')" style="font-weight:800; display:inline-flex; align-items:center; gap:4px;">
                            <span>Full Order Book</span>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                        </button>
                    </div>

                    <div id="overviewOrdersContainer">
                        <!-- Populated by JS -->
                    </div>
                </div>

            </section>


            <!-- ═══════════════════════════════════════
                 TAB 2: MY DETAILS
            ═══════════════════════════════════════ -->
            <section class="ws-tab-pane" id="tabPaneDetails">
                <div class="ws-card">
                    <div class="ws-card-header">
                        <div class="ws-card-title-group">
                            <h3>Profile Edit</h3>
                        </div>
                    </div>

                    <form id="wsDetailsForm" onsubmit="return handleSaveWholesalerDetails(event)">
                        <div class="ws-form-grid">

                            <div class="ws-form-group">
                                <label class="ws-label" for="wsProfName">Full Name / Authorized Rep <span class="req">*</span></label>
                                <input type="text" id="wsProfName" class="ws-input" placeholder="Enter Full Name" value="<?= htmlspecialchars($activeUserName) ?>" required>
                            </div>

                            <div class="ws-form-group">
                                <label class="ws-label" for="wsProfPhone">WhatsApp Mobile Number <span class="req">*</span></label>
                                <div class="ws-phone-wrap">
                                    <div class="ws-phone-prefix"><img src="https://flagcdn.com/w40/in.png" alt="India" style="width:16px; height:11px; object-fit:cover; border-radius:2px; vertical-align:middle; margin-right:4px;">+91</div>
                                    <input type="tel" id="wsProfPhone" class="ws-input ws-phone-input" placeholder="10-digit mobile number" maxlength="10" value="<?= htmlspecialchars($activeUserPhoneDigits) ?>" required>
                                </div>
                            </div>

                            <div class="ws-form-group">
                                <label class="ws-label" for="wsProfEmail">Registered Business Email <span class="req">*</span></label>
                                <input type="email" id="wsProfEmail" class="ws-input" placeholder="business@example.com" value="<?= htmlspecialchars($activeUserEmail) ?>" required>
                            </div>

                            <div class="ws-form-group">
                                <label class="ws-label">Account Role Designation</label>
                                <input type="text" class="ws-input" value="Reseller B2B VIP Tier" disabled>
                            </div>

                        </div>

                        <div style="margin-top: 14px; padding-top: 14px; border-top: 1px dashed var(--ws-border);">
                            <h4 style="font-size:0.95rem; font-weight:700; color:var(--ws-gold-primary); margin-bottom:10px;">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-2px; margin-right:4px;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>Change Password (Leave blank to keep current)
                            </h4>
                            <div class="ws-form-grid">
                                <div class="ws-form-group">
                                    <label class="ws-label" for="wsCurrentPass">Current Password</label>
                                    <input type="password" id="wsCurrentPass" class="ws-input" placeholder="Enter current password">
                                </div>
                                <div class="ws-form-group">
                                    <label class="ws-label" for="wsNewPass">New Password</label>
                                    <input type="password" id="wsNewPass" class="ws-input" placeholder="Minimum 6 characters">
                                </div>
                            </div>
                        </div>

                        <div class="ws-btn-group">
                            <button type="submit" class="ws-btn ws-btn-primary">
                                Save Profile Changes
                            </button>
                        </div>
                    </form>
                </div>
            </section>


            <!-- ═══════════════════════════════════════
                 TAB 3: GST / NON-GST PROFILE
            ═══════════════════════════════════════ -->
            <section class="ws-tab-pane" id="tabPaneGst">
                <div class="ws-card">
                    <div class="ws-card-header">
                        <div class="ws-card-title-group">
                            <h3>GST & Business Tax Configuration</h3>
                        </div>
                    </div>

                    <!-- GST Type Selector Cards -->
                    <div class="ws-gst-selector-grid">
                        <div class="ws-gst-option-card<?= !empty($activeUserGstin) ? ' selected' : '' ?>" id="gstCardGst" onclick="selectGstMode('gst')">
                            <div class="ws-radio-dot"></div>
                            <div>
                                <strong style="font-size:0.88rem; color:var(--ws-text-main);">Registered with GST (Input Tax Credit)</strong>
                                <p style="font-size:0.75rem; color:var(--ws-text-muted); margin-top:2px;">Get official GSTR-1 compliant tax invoices for input tax credit.</p>
                            </div>
                        </div>

                        <div class="ws-gst-option-card<?= empty($activeUserGstin) ? ' selected' : '' ?>" id="gstCardNonGst" onclick="selectGstMode('non_gst')">
                            <div class="ws-radio-dot"></div>
                            <div>
                                <strong style="font-size:0.88rem; color:var(--ws-text-main);">Unregistered / Non-GST Trader</strong>
                                <p style="font-size:0.75rem; color:var(--ws-text-muted); margin-top:2px;">Reseller bills issued under composition or trader exempt threshold.</p>
                            </div>
                        </div>
                    </div>

                    <form id="wsGstForm" onsubmit="handleSaveGstProfile(event)">
                        <div class="ws-form-grid">

                            <div class="ws-form-group full" id="wsCompanyNameFieldWrap" style="<?= empty($activeUserGstin) ? 'display:none;' : '' ?>">
                                <label class="ws-label" for="wsCompanyName">Registered Legal Trade Name / Firm Name <span class="req">*</span></label>
                                <input type="text" id="wsCompanyName" class="ws-input" placeholder="Enter Registered Business / Enterprise Name" value="<?= htmlspecialchars($activeUserCompanyName) ?>" <?= !empty($activeUserGstin) ? 'required' : '' ?>>
                            </div>

                            <div class="ws-form-group full" id="gstNumberFieldWrap" style="<?= empty($activeUserGstin) ? 'display:none;' : '' ?>">
                                <label class="ws-label" for="wsGstNumber">
                                    <span>15-Character GSTIN Number <span class="req">*</span></span>
                                    <span id="gstStateDetectTag" style="font-size:0.72rem; color:var(--ws-gold-primary); font-weight:700;">Format: 15-Digit GSTIN</span>
                                </label>
                                <input type="text" id="wsGstNumber" class="ws-input" placeholder="24AAAAA0000A1Z5" maxlength="15" value="<?= htmlspecialchars($activeUserGstin) ?>" style="text-transform:uppercase; font-family:monospace; letter-spacing:0.08em;" oninput="validateGstinInput(this)">
                            </div>

                            <div class="ws-form-group full" id="nonGstNoticeWrap" style="<?= !empty($activeUserGstin) ? 'display:none;' : 'display:block;' ?>">
                                <div style="padding:12px 14px; background:#F8FAFC; border:1.5px solid #E2E8F0; border-radius:8px; font-size:0.80rem; color:#475569; line-height:1.4;">
                                    <strong style="color:#0F172A; display:inline-flex; align-items:center; gap:6px; margin-bottom:4px;"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg><span>Unregistered / Non-GST Mode Active</span></strong>
                                    No registered company name or GSTIN number is required. Orders will be processed under your personal account.
                                </div>
                            </div>

                        </div>

                        <div class="ws-btn-group">
                            <button type="submit" class="ws-btn ws-btn-primary">
                                Save Tax Profile
                            </button>
                        </div>
                    </form>
                </div>
            </section>


            <!-- ═══════════════════════════════════════
                 TAB 4: MY ADDRESS BOOK (BILLING & DISPATCH HUBS)
            ═══════════════════════════════════════ -->
            <section class="ws-tab-pane" id="tabPaneAddress">
                <div class="ws-card" style="padding: clamp(14px, 3vw, 22px);">
                    <div class="ws-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding-bottom:12px; margin-bottom:12px; border-bottom:1px solid rgba(212,175,55,0.25);">
                        <div class="ws-card-title-group" style="display:flex; align-items:center; gap:8px;">
                            <h3 style="margin:0; font-size:clamp(1.05rem, 3vw, 1.2rem); font-weight:900; color:var(--ws-text-main); font-family:var(--ws-font-serif);">
                                Address Book
                            </h3>
                            <span id="wsAddressCountBadge" style="background:linear-gradient(135deg, #FEF3C7, #FDE68A); border:1px solid rgba(217,119,6,0.35); color:#92400E; font-size:0.75rem; font-weight:800; padding:2px 8px; border-radius:12px;">
                                <?= count($userSavedAddresses) ?>
                            </span>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span class="ws-status-badge delivered" style="font-size:0.70rem; padding:4px 9px; font-weight:800; border-radius:6px; flex-shrink:0;">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="2" style="vertical-align:-1px; margin-right:3px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>GST Verified Dispatch
                            </span>
                            <button type="button" class="dt-btn-gold" onclick="openAddAddressModal()" style="font-size:0.75rem; padding:6px 14px; font-weight:800; border-radius:8px; display:inline-flex; align-items:center; gap:5px; cursor:pointer; box-shadow:0 2px 6px rgba(184,134,11,0.25);">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                                <span>Add Address</span>
                            </button>
                        </div>
                    </div>
                    <p style="margin:0 0 16px 0; font-size:0.78rem; color:var(--ws-text-muted);">
                        Verified GST billing headquarters, default transport destinations, and warehouse hubs.
                    </p>

                    <!-- Dynamic Saved Address Cards Grid (Renders ALL User Addresses from Database) -->
                    <div id="wsUserAddressListContainer" style="display:grid; grid-template-columns:repeat(auto-fit, minmax(min(290px, 100%), 1fr)); gap:16px; margin-bottom:20px;">
                        <?php if (empty($userSavedAddresses)): ?>
                            <!-- Fallback Initial Billing Card -->
                            <div style="background:linear-gradient(145deg, #FFFCF7 0%, #FAF5E8 100%); border:1.5px solid rgba(212,175,55,0.45); border-radius:14px; padding:16px; position:relative; box-shadow:0 3px 12px rgba(180,83,9,0.06); display:flex; flex-direction:column; justify-content:space-between; gap:12px;">
                                <div>
                                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
                                        <span style="font-size:0.68rem; font-weight:800; background:linear-gradient(135deg, #FEF3C7, #FDE68A); color:#92400E; padding:3px 8px; border-radius:6px; border:1px solid rgba(217,119,6,0.3); text-transform:uppercase; letter-spacing:0.3px; display:inline-flex; align-items:center; gap:4px;">
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>Registered GST Billing Address
                                        </span>
                                        <span style="font-size:0.65rem; font-weight:800; background:#FAF5E8; color:#8A681F; border:1px solid #D4AF37; padding:2px 7px; border-radius:5px;">Official Invoicing</span>
                                    </div>
                                    <div style="font-weight:800; font-size:0.95rem; color:var(--ws-text-main); margin-bottom:4px;" id="addrPreviewBillingComp"><?= htmlspecialchars($activeUserCompanyName) ?></div>
                                    <div style="font-size:0.78rem; color:var(--ws-text-muted); line-height:1.45;" id="addrPreviewBillingFull">
                                        <?= htmlspecialchars($activeUserAddress) ?><br>
                                        <?= htmlspecialchars($activeUserCity ?: 'Surat') ?>, <?= htmlspecialchars($activeUserState ?: 'Gujarat') ?> - <?= htmlspecialchars($activeUserPincode ?: '395002') ?><?= !empty($activeUserGstin) ? ' (GSTIN: <strong>' . htmlspecialchars($activeUserGstin) . '</strong>)' : '' ?>
                                    </div>
                                    <div style="font-size:0.74rem; font-weight:700; color:var(--ws-gold-primary); margin-top:8px; display:flex; align-items:center; gap:5px;" id="addrPreviewBillingAttn">
                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                                        <span>Attn: <?= htmlspecialchars($activeUserName) ?> (+91 <?= htmlspecialchars($activeUserPhoneDigits ?: '917046363528') ?>)</span>
                                    </div>
                                </div>
                                <div style="padding-top:10px; border-top:1px solid rgba(212,175,55,0.2); display:flex; align-items:center; gap:8px;">
                                    <button type="button" onclick="openEditMainAddressModal()" class="dt-btn-pale" style="font-size:0.74rem; padding:5px 12px; font-weight:800; border-radius:8px; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                                        <span>Edit Billing Details</span>
                                    </button>
                                </div>
                            </div>
                        <?php else: ?>
                            <?php
                            $hasBillingRendered = false;
                            foreach ($userSavedAddresses as $addr):
                                $aId = (int)($addr['id'] ?? 0);
                                $aType = strtolower((string)($addr['address_type'] ?? 'shipping'));
                                $aDef = !empty($addr['is_default']);
                                $isBillRaw = ($aType === 'billing') || ($aDef && ($aType === 'work' || empty($aType)));
                                if ($isBillRaw && !$hasBillingRendered) {
                                    $isBill = true;
                                    $hasBillingRendered = true;
                                } else {
                                    $isBill = false;
                                }
                                $isWh = ($aType === 'warehouse');
                                $isDefShip = $aDef && !$isBill;

                                $rName = trim((string)($addr['recipient_name'] ?? ''));
                                if ($rName === '') $rName = $activeUserCompanyName ?: 'Valued Partner';
                                $aPhone = trim((string)($addr['phone'] ?? ''));
                                $aLine1 = trim((string)($addr['address_line1'] ?? ''));
                                $aLine2 = trim((string)($addr['address_line2'] ?? ''));
                                $aCity  = trim((string)($addr['city'] ?? 'Surat'));
                                $aState = trim((string)($addr['state'] ?? 'Gujarat'));
                                $aPin   = trim((string)($addr['pincode'] ?? '395002'));

                                $cardJson = htmlspecialchars(json_encode([
                                    'id' => $aId,
                                    'recipient_name' => $rName,
                                    'phone' => $aPhone,
                                    'address_line1' => $aLine1,
                                    'address_line2' => $aLine2,
                                    'city' => $aCity,
                                    'state' => $aState,
                                    'pincode' => $aPin,
                                    'address_type' => $aType,
                                    'is_default' => $aDef ? 1 : 0
                                ]), ENT_QUOTES, 'UTF-8');

                                if ($isBill) {
                                    $cBg = 'linear-gradient(145deg, #FFFCF7 0%, #FAF5E8 100%)';
                                    $cBorder = 'rgba(212,175,55,0.45)';
                                    $cShadow = '0 3px 12px rgba(180,83,9,0.06)';
                                } elseif ($isDefShip) {
                                    $cBg = 'linear-gradient(145deg, #F0FDF4 0%, #FFFFFF 100%)';
                                    $cBorder = '#86EFAC';
                                    $cShadow = '0 3px 12px rgba(22,163,74,0.06)';
                                } elseif ($isWh) {
                                    $cBg = 'linear-gradient(145deg, #F0F9FF 0%, #FFFFFF 100%)';
                                    $cBorder = '#BAE6FD';
                                    $cShadow = '0 3px 12px rgba(2,132,199,0.05)';
                                } else {
                                    $cBg = 'linear-gradient(145deg, #FFFFFF 0%, #F8FAFC 100%)';
                                    $cBorder = '#E2E8F0';
                                    $cShadow = '0 3px 12px rgba(0,0,0,0.03)';
                                }
                            ?>
                            <div class="ws-user-address-card" id="wsUserAddrCard-<?= $aId ?>" style="background:<?= $cBg ?>; border:1.5px solid <?= $cBorder ?>; border-radius:14px; padding:16px; position:relative; box-shadow:<?= $cShadow ?>; display:flex; flex-direction:column; justify-content:space-between; gap:12px;">
                                <div>
                                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:10px; padding-bottom:8px; border-bottom:1px dashed <?= $isBill ? 'rgba(212,175,55,0.35)' : '#E2E8F0' ?>;">
                                        <?php if ($isBill): ?>
                                            <span style="font-size:0.68rem; font-weight:800; background:linear-gradient(135deg, #FEF3C7, #FDE68A); color:#92400E; padding:3px 8px; border-radius:6px; border:1px solid rgba(217,119,6,0.3); text-transform:uppercase; letter-spacing:0.3px; display:inline-flex; align-items:center; gap:4px;">
                                                <svg width="12" height="12" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                                                <span>Registered GST Billing Address</span>
                                            </span>
                                            <span style="font-size:0.62rem; font-weight:800; background:#FAF5E8; color:#8A681F; border:1px solid #D4AF37; padding:2px 7px; border-radius:5px;">Official Invoicing</span>
                                        <?php elseif ($isDefShip): ?>
                                            <span style="font-size:0.68rem; font-weight:800; background:#DCFCE7; color:#15803D; padding:3px 8px; border-radius:6px; border:1px solid #86EFAC; text-transform:uppercase; letter-spacing:0.3px; display:inline-flex; align-items:center; gap:4px;">
                                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                                                <span>Default Shipping Destination</span>
                                            </span>
                                            <span style="font-size:0.62rem; font-weight:800; background:#DCFCE7; color:#15803D; border:1px solid #BBF7D0; padding:2px 7px; border-radius:5px;">Primary Dispatch</span>
                                        <?php elseif ($isWh): ?>
                                            <span style="font-size:0.68rem; font-weight:800; background:#E0F2FE; color:#0369A1; padding:3px 8px; border-radius:6px; border:1px solid #BAE6FD; text-transform:uppercase; letter-spacing:0.3px; display:inline-flex; align-items:center; gap:4px;">
                                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                                                <span>Warehouse / Godown Hub</span>
                                            </span>
                                        <?php else: ?>
                                            <span style="font-size:0.68rem; font-weight:800; background:#F1F5F9; color:#475569; padding:3px 8px; border-radius:6px; border:1px solid #CBD5E1; text-transform:uppercase; letter-spacing:0.3px; display:inline-flex; align-items:center; gap:4px;">
                                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                                                <span>Secondary Delivery Address</span>
                                            </span>
                                        <?php endif; ?>
                                    </div>

                                    <div style="font-weight:800; font-size:0.95rem; color:var(--ws-text-main); margin-bottom:4px;"><?= htmlspecialchars($rName) ?></div>
                                    <div style="font-size:0.80rem; color:var(--ws-text-muted); line-height:1.45;">
                                        <?= htmlspecialchars($aLine1) ?>
                                        <?php if ($aLine2 !== ''): ?><br><?= htmlspecialchars($aLine2) ?><?php endif; ?><br>
                                        <strong><?= htmlspecialchars($aCity . ', ' . $aState . ' — ' . $aPin) ?></strong>
                                    </div>
                                    <?php if ($aPhone !== ''): ?>
                                        <div style="margin-top:6px; font-size:0.75rem; color:<?= $isBill ? 'var(--ws-gold-primary)' : ($isWh ? '#0369A1' : '#475569') ?>; font-weight:700; display:flex; align-items:center; gap:5px;">
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                                            <span>Phone: <?= htmlspecialchars($aPhone) ?></span>
                                        </div>
                                    <?php endif; ?>
                                    <?php if ($isBill && !empty($activeUserGstin)): ?>
                                        <div style="margin-top:6px; font-size:0.73rem; background:rgba(212,175,55,0.12); padding:3px 8px; border-radius:5px; border:1px solid rgba(212,175,55,0.3); display:inline-flex; align-items:center; gap:5px; color:#705114;">
                                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                            <span>GSTIN: <strong><?= htmlspecialchars($activeUserGstin) ?></strong></span>
                                        </div>
                                    <?php endif; ?>
                                </div>

                                <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px; padding-top:10px; border-top:1px solid <?= $isBill ? 'rgba(212,175,55,0.2)' : '#F1F5F9' ?>;">
                                    <?php if ($isBill): ?>
                                        <button type="button" onclick="openEditMainAddressModal(<?= $aId ?>)" class="dt-btn-pale" style="font-size:0.72rem; padding:4px 10px; font-weight:800; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                                            <span>Edit Details</span>
                                        </button>
                                    <?php else: ?>
                                        <button type="button" onclick='openEditUserAddressModal(<?= $cardJson ?>)' class="dt-btn-pale" style="font-size:0.72rem; padding:4px 10px; font-weight:800; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                                            <span>Edit</span>
                                        </button>
                                        <?php if (!$isDefShip): ?>
                                            <button type="button" onclick="setUserDefaultShipping(<?= $aId ?>)" class="dt-btn-pale" style="font-size:0.70rem; padding:4px 8px; font-weight:800; color:#15803D; border-color:#86EFAC; background:#F0FDF4; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                                <span>Set Default Shipping</span>
                                            </button>
                                        <?php endif; ?>
                                        <button type="button" onclick="deleteUserAddress(<?= $aId ?>)" style="font-size:0.70rem; padding:4px 8px; font-weight:700; color:#DC2626; border:1px solid #FECACA; background:#FEF2F2; border-radius:6px; cursor:pointer; display:inline-flex; align-items:center; gap:4px;">
                                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                                            <span>Delete</span>
                                        </button>
                                    <?php endif; ?>
                                </div>
                            </div>
                            <?php endforeach; ?>
                        <?php endif; ?>
                    </div>

                    <!-- COLLAPSIBLE EDIT FORM CONTAINER (HIDDEN BY DEFAULT!) -->
                    <div id="wsAddressEditDrawer" style="display:none; margin-top:10px;">
                        <form id="wsAddressForm" onsubmit="handleSaveAddress(event)">

                            <!-- ════ FORM 1: EDIT MAIN REGISTERED BILLING ADDRESS ════ -->
                            <div id="wsMainAddressSectionWrap" style="display:none; background:#FAF8F4; border:1.5px solid var(--ws-gold-border); border-radius:14px; padding:18px; margin-bottom:18px; box-shadow:0 4px 14px rgba(217,119,6,0.08);">
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; padding-bottom:10px; border-bottom:1px solid rgba(212,175,55,0.3);">
                                    <div style="display:flex; align-items:center; gap:8px;">
                                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--ws-gold-primary)" stroke-width="2.2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
                                        <h4 style="font-size:0.95rem; font-weight:800; color:var(--ws-gold-primary); margin:0; font-family:var(--ws-font-serif);">
                                            Edit Billing Address
                                        </h4>
                                    </div>
                                    <button type="button" onclick="closeEditAddressDrawer()" aria-label="Close" style="background:transparent; border:none; color:var(--ws-text-muted); cursor:pointer; display:inline-flex; align-items:center; justify-content:center; padding:4px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                                </div>

                                <div class="ws-form-grid">
                                    <div class="ws-form-group">
                                        <label class="ws-label" for="wsMainCompName">Business / Firm / Company Name <span class="req">*</span></label>
                                        <input type="text" id="wsMainCompName" class="ws-input" placeholder="Enter Registered Business Name" value="<?= htmlspecialchars($activeUserCompanyName) ?>">
                                    </div>

                                    <div class="ws-form-group">
                                        <label class="ws-label" for="wsMainContactPhone">Registered Contact Phone <span class="req">*</span></label>
                                        <input type="tel" id="wsMainContactPhone" class="ws-input" placeholder="10-digit mobile number" value="<?= htmlspecialchars($activeUserPhoneDigits) ?>">
                                    </div>

                                    <div class="ws-form-group full">
                                        <label class="ws-label" for="wsFullAddress">Registered Shop / Office / Market Address <span class="req">*</span></label>
                                        <textarea id="wsFullAddress" class="ws-textarea" placeholder="Shop No, Building Name, Textile Market, Street, Landmark"><?= htmlspecialchars($activeUserAddress) ?></textarea>
                                    </div>

                                    <div class="ws-form-group">
                                        <label class="ws-label" for="wsCity">City / District <span class="req">*</span></label>
                                        <input type="text" id="wsCity" class="ws-input" placeholder="e.g. Surat" value="<?= htmlspecialchars($activeUserCity ?: 'Surat') ?>">
                                    </div>

                                    <div class="ws-form-group">
                                        <label class="ws-label" for="wsStateSelect">State / UT (India) <span class="req">*</span></label>
                                        <select id="wsStateSelect" class="ws-select">
                                            <option value="Gujarat"<?= ($activeUserState === 'Gujarat') ? ' selected' : '' ?>>Gujarat (24)</option>
                                            <option value="Maharashtra"<?= ($activeUserState === 'Maharashtra') ? ' selected' : '' ?>>Maharashtra (27)</option>
                                            <option value="Rajasthan"<?= ($activeUserState === 'Rajasthan') ? ' selected' : '' ?>>Rajasthan (08)</option>
                                            <option value="Delhi"<?= ($activeUserState === 'Delhi') ? ' selected' : '' ?>>Delhi (07)</option>
                                            <option value="Uttar Pradesh"<?= ($activeUserState === 'Uttar Pradesh') ? ' selected' : '' ?>>Uttar Pradesh (09)</option>
                                            <option value="Madhya Pradesh"<?= ($activeUserState === 'Madhya Pradesh') ? ' selected' : '' ?>>Madhya Pradesh (23)</option>
                                            <option value="Karnataka"<?= ($activeUserState === 'Karnataka') ? ' selected' : '' ?>>Karnataka (29)</option>
                                            <option value="Tamil Nadu"<?= ($activeUserState === 'Tamil Nadu') ? ' selected' : '' ?>>Tamil Nadu (33)</option>
                                            <option value="Telangana"<?= ($activeUserState === 'Telangana') ? ' selected' : '' ?>>Telangana (36)</option>
                                            <option value="West Bengal"<?= ($activeUserState === 'West Bengal') ? ' selected' : '' ?>>West Bengal (19)</option>
                                            <option value="Other States">Other Indian State / UT</option>
                                        </select>
                                    </div>

                                    <div class="ws-form-group">
                                        <label class="ws-label" for="wsPincode">6-Digit PIN Code <span class="req">*</span></label>
                                        <input type="text" id="wsPincode" class="ws-input" placeholder="395002" maxlength="6" pattern="[0-9]{6}" value="<?= htmlspecialchars($activeUserPincode ?: '395002') ?>">
                                    </div>
                                </div>
                            </div>

                            <!-- ════ FORM 2: EDIT DELIVERY & SHIPPING DISPATCH HUB ════ -->
                            <div id="wsDispatchSectionWrap" style="display:none; background:#FFFFFF; border:1.5px solid var(--ws-border); border-radius:14px; padding:18px; margin-bottom:18px; box-shadow:0 4px 14px rgba(0,0,0,0.04);">
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; padding-bottom:10px; border-bottom:1px solid var(--ws-border);">
                                    <div style="display:flex; align-items:center; gap:8px;">
                                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--ws-gold-primary)" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                                        <h4 style="font-size:0.95rem; font-weight:800; color:var(--ws-text-main); margin:0; font-family:var(--ws-font-serif);">
                                            Edit Delivery Address
                                        </h4>
                                    </div>
                                    <button type="button" onclick="closeEditAddressDrawer()" aria-label="Close" style="background:transparent; border:none; color:var(--ws-text-muted); cursor:pointer; display:inline-flex; align-items:center; justify-content:center; padding:4px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                                </div>

                                <!-- Smart Toggle Checkbox Option: Same as Billing Address -->
                                <div style="background:linear-gradient(135deg, #FEFBF4 0%, #FAF5E8 100%); border:1.5px solid rgba(212,175,55,0.4); border-radius:12px; padding:12px 16px; margin-bottom:14px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
                                    <label style="display:flex; align-items:center; gap:10px; cursor:pointer; margin:0; user-select:none;">
                                        <input type="checkbox" id="wsSameAsBillingCheckbox" onchange="toggleSameAsBillingAddress(this.checked)" checked style="width:18px; height:18px; accent-color:var(--ws-gold-primary); cursor:pointer;">
                                        <div>
                                            <span style="font-size:0.86rem; font-weight:800; color:var(--ws-text-main);">Shipping / Delivery Address is SAME as Registered Billing Address</span>
                                            <div style="font-size:0.72rem; color:var(--ws-text-muted);">Consignments will be dispatched directly to your primary registered address.</div>
                                        </div>
                                    </label>
                                    <span style="font-size:0.72rem; font-weight:800; background:#DCFCE7; color:#15803D; padding:3px 8px; border-radius:6px; border:1px solid #BBF7D0;" id="wsSameAddressStatusPill"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.5" style="vertical-align:-1px; margin-right:3px;"><polyline points="20 6 9 17 4 12"></polyline></svg>Default Active</span>
                                </div>

                                <!-- Notice when "Same as Billing" is selected (Form is hidden!) -->
                                <div id="wsSameAddressNotice" style="display:block; background:#FAF8F4; border:1px dashed var(--ws-gold-border); border-radius:10px; padding:14px 16px; text-align:center;">
                                    <p style="margin:0; font-size:0.82rem; color:var(--ws-text-sub); font-weight:600;">
                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.5" style="vertical-align:-2px; margin-right:4px;"><polyline points="20 6 9 17 4 12"></polyline></svg>Dispatch destination is set to your <strong>Registered Business Address</strong>.
                                    </p>
                                    <button type="button" onclick="document.getElementById('wsSameAsBillingCheckbox').checked = false; toggleSameAsBillingAddress(false);" style="margin-top:8px; background:transparent; border:none; color:var(--ws-gold-primary); font-size:0.78rem; font-weight:800; cursor:pointer; text-decoration:underline;">+ Specify a different Godown / Warehouse / Transport Hub</button>
                                </div>

                                <!-- Custom Shipping & Dispatch Address Form -->
                                <div id="wsCustomShippingFormWrap" style="display:none; margin-top:14px;">
                                    <div class="ws-form-grid">
                                        <div class="ws-form-group">
                                            <label class="ws-label" for="wsShipWarehouseName">Warehouse / Hub Name <span class="req">*</span></label>
                                            <input type="text" id="wsShipWarehouseName" class="ws-input" placeholder="e.g. Ring Road Godown Hub #4">
                                        </div>

                                        <div class="ws-form-group">
                                            <label class="ws-label" for="wsShipReceiverPhone">Receiver / Gate Phone <span class="req">*</span></label>
                                            <input type="tel" id="wsShipReceiverPhone" class="ws-input" placeholder="10-digit mobile number">
                                        </div>

                                        <div class="ws-form-group full">
                                            <label class="ws-label" for="wsShipAddress">Detailed Godown Address & Landmark <span class="req">*</span></label>
                                            <textarea id="wsShipAddress" class="ws-textarea" placeholder="Gate No, Plot No, Transport Nagar, Street, Landmark"></textarea>
                                        </div>

                                        <div class="ws-form-group">
                                            <label class="ws-label" for="wsShipCity">City / District <span class="req">*</span></label>
                                            <input type="text" id="wsShipCity" class="ws-input" placeholder="e.g. Surat / Ahmedabad">
                                        </div>

                                        <div class="ws-form-group">
                                            <label class="ws-label" for="wsShipStateSelect">State / UT (India) <span class="req">*</span></label>
                                            <select id="wsShipStateSelect" class="ws-select">
                                                <option value="Gujarat">Gujarat (24)</option>
                                                <option value="Maharashtra">Maharashtra (27)</option>
                                                <option value="Rajasthan">Rajasthan (08)</option>
                                                <option value="Delhi">Delhi (07)</option>
                                                <option value="Uttar Pradesh">Uttar Pradesh (09)</option>
                                                <option value="Madhya Pradesh">Madhya Pradesh (23)</option>
                                                <option value="Karnataka">Karnataka (29)</option>
                                                <option value="Tamil Nadu">Tamil Nadu (33)</option>
                                                <option value="Telangana">Telangana (36)</option>
                                                <option value="West Bengal">West Bengal (19)</option>
                                                <option value="Other States">Other Indian State / UT</option>
                                            </select>
                                        </div>

                                        <div class="ws-form-group">
                                            <label class="ws-label" for="wsShipPincode">6-Digit PIN Code <span class="req">*</span></label>
                                            <input type="text" id="wsShipPincode" class="ws-input" placeholder="395002" maxlength="6" pattern="[0-9]{6}">
                                        </div>

                                        <div class="ws-form-group full">
                                            <label class="ws-label" for="wsShipTransporter">Preferred Transporter / Logistics Hub (Optional)</label>
                                            <input type="text" id="wsShipTransporter" class="ws-input" placeholder="e.g. Surat Ring Road Goods Transport, BlueDart Air, V-Trans Cargo">
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <!-- Action Buttons: Save or Cancel -->
                            <div style="display:flex; justify-content:flex-end; align-items:center; gap:10px; margin-top:14px;">
                                <button type="button" class="ws-btn" onclick="closeEditAddressDrawer()" style="background:#FAF5E8; border:1px solid #D4AF37; color:#705114; font-weight:700; border-radius:8px; padding:0 18px; height:40px; cursor:pointer; font-size:0.85rem; transition:all 0.2s ease;">
                                    Cancel
                                </button>
                                <button type="submit" id="wsBtnSaveAddress" class="dt-btn-gold" style="display:inline-flex; align-items:center; justify-content:center; gap:8px; height:40px; padding:0 22px; border-radius:8px; background:linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%); border:1px solid #8A681F; color:#111827; font-weight:800; font-size:0.86rem; cursor:pointer; box-shadow:inset 0 1px 0 rgba(255,255,255,0.4), 0 2px 8px rgba(184,134,11,0.35); transition:all 0.2s ease;">
                                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#111827" stroke-width="2.2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
                                    <span>Save Address</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            </section>


            <!-- ═══════════════════════════════════════
                 TAB 5: ORDER LIST
            ═══════════════════════════════════════ -->
            <section class="ws-tab-pane" id="tabPaneOrders">
                <div class="ws-card">
                    <div class="ws-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                        <div class="ws-card-title-group" style="display:flex; align-items:center; gap:8px;">
                            <div style="width:32px; height:32px; border-radius:9px; background:linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%); border:1.5px solid rgba(217, 119, 6, 0.35); display:flex; align-items:center; justify-content:center; flex-shrink:0; box-shadow:0 2px 6px rgba(217,119,6,0.15);">
                                <svg class="ws-anim-stat-ico box" style="width:17px; height:17px;" viewBox="0 0 24 24" fill="none" stroke="#B45309" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <line x1="16.5" y1="9.4" x2="7.5" y2="4.21"></line>
                                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                                    <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                                    <line x1="12" y1="22.08" x2="12" y2="12"></line>
                                </svg>
                            </div>
                            <h3 style="font-family:var(--ws-font-serif); font-size:clamp(1.05rem, 1.8vw, 1.25rem); font-weight:800; color:var(--ws-text-main); margin:0; letter-spacing:0.2px;">
                                Reseller Orders
                            </h3>
                        </div>
                        <a href="/shop.php" class="ws-btn-new-order">
                            <span class="ws-new-order-icon-badge">
                                <svg class="ws-anim-plus-bounce" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                                    <line x1="12" y1="5" x2="12" y2="19"></line>
                                    <line x1="5" y1="12" x2="19" y2="12"></line>
                                </svg>
                            </span>
                            <span>New Order</span>
                        </a>
                    </div>

                    <!-- Search & Filter Controls -->
                    <div class="ws-filter-controls-row">
                        <!-- Status Filter Pills (1-Line Horizontal Scroll) -->
                        <div class="ws-orders-filter-btns">
                            <button class="ws-rep-filter-btn active" onclick="setOrderStatusFilter('all', this)">All Orders (<?= $totalOrders ?>)</button>
                            <button class="ws-rep-filter-btn" onclick="setOrderStatusFilter('Shipped', this)">Shipped (<?= $shippedCount ?>)</button>
                            <button class="ws-rep-filter-btn" onclick="setOrderStatusFilter('Delivered', this)">Delivered (<?= $deliveredCount ?>)</button>
                            <button class="ws-rep-filter-btn" onclick="setOrderStatusFilter('Processing', this)">Processing (<?= $processingCount ?>)</button>
                        </div>

                        <!-- Search Bar -->
                        <div class="ws-luxury-search-wrap">
                            <svg class="ws-luxury-search-icon" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                            <input type="text" id="wsOrdersSearchInput" class="ws-luxury-search-input" placeholder="Search Order ID, Product, Courier, AWB..." oninput="filterOrdersTable()">
                            <button type="button" class="ws-luxury-search-clear" id="wsOrdersSearchClear" onclick="clearOrdersSearch()" aria-label="Clear Search"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                            <button type="button" class="ws-search-action-btn" aria-label="Search">
                                <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                            </button>
                        </div>
                    </div>

                    <!-- Desktop Orders Table -->
                    <div class="ws-table-container">
                        <table class="ws-table">
                            <thead>
                                <tr>
                                    <th>Order ID</th>
                                    <th>Date</th>
                                    <th>Product / Lot Details</th>
                                    <th>Qty</th>
                                    <th>Total Amount</th>
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody id="wsOrdersTbody">
                                <!-- Populated dynamically by JS -->
                            </tbody>
                        </table>
                    </div>

                    <!-- Mobile Orders Card Feed -->
                    <div class="ws-mobile-order-cards" id="wsMobileOrdersCards">
                        <!-- Populated dynamically by JS -->
                    </div>
                </div>
            </section>


            <!-- ═══════════════════════════════════════
                 TAB 6: REPORTS & EXPORT
            ═══════════════════════════════════════ -->
            <section class="ws-tab-pane" id="tabPaneReports">
                <!-- Top 4 KPI Summary Cards for Reports -->
                <div class="ws-report-kpis-grid">
                    <div class="ws-kpi-box">
                        <div class="ws-kpi-label">Total Invoiced Turnover</div>
                        <div class="ws-kpi-num" id="repKpiTurnover" style="color:var(--ws-gold-primary);">₹<?= number_format($lifetimeSpend) ?></div>
                        <div class="ws-kpi-sub">100% Cleared GST Invoices</div>
                    </div>
                    <div class="ws-kpi-box">
                        <div class="ws-kpi-label">Input Tax Credit (ITC)</div>
                        <div class="ws-kpi-num" id="repKpiItc" style="color:#10B981;">₹<?= number_format($gstInputCredit) ?></div>
                        <div class="ws-kpi-sub">GSTR-2B Reconciled (5% GST)</div>
                    </div>
                    <div class="ws-kpi-box">
                        <div class="ws-kpi-label">Total Units Procured</div>
                        <div class="ws-kpi-num" id="repKpiUnits"><?= number_format($totalUnits) ?> Pcs</div>
                        <div class="ws-kpi-sub"><?= $totalOrders ?> Reseller Consignments</div>
                    </div>
                    <div class="ws-kpi-box">
                        <div class="ws-kpi-label">Avg. Consignment Value</div>
                        <div class="ws-kpi-num" id="repKpiAvg">₹<?= number_format($avgOrderValue) ?></div>
                        <div class="ws-kpi-sub">Tier 1 Volume Margin Rates</div>
                    </div>
                </div>

                <div class="ws-card">
                    <div class="ws-card-header" style="flex-wrap:wrap; gap:12px; align-items:center;">
                        <div class="ws-card-title-group">
                            <h3>B2B Reseller Procurement Reports</h3>
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                            <button class="ws-btn ws-btn-secondary ws-btn-sm" onclick="exportReportsToCsv()">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>Export CSV
                            </button>
                            <button class="ws-btn ws-btn-primary ws-btn-sm" onclick="printWholesaleReport()">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block; vertical-align:middle;"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg> <span>Print Report</span>
                            </button>
                        </div>
                    </div>

                    <!-- Filter Pills & Luxury Search Bar -->
                    <div class="ws-filter-controls-row">
                        <div class="ws-filter-pill-group" style="display:flex; gap:6px; flex-wrap:nowrap; overflow-x:auto;">
                            <button class="ws-rep-filter-btn active" onclick="filterReportsByCategory('all', this)">All Categories</button>
                            <button class="ws-rep-filter-btn" onclick="filterReportsByCategory('saree', this)">Sarees</button>
                            <button class="ws-rep-filter-btn" onclick="filterReportsByCategory('lehenga', this)">Lehengas</button>
                            <button class="ws-rep-filter-btn" onclick="filterReportsByCategory('kurti', this)">Kurtis</button>
                            <button class="ws-rep-filter-btn" onclick="filterReportsByCategory('fabric', this)">Fabrics</button>
                        </div>
                        <div class="ws-luxury-search-wrap">
                            <svg class="ws-luxury-search-icon" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                            <input type="text" id="reportSearchInput" class="ws-luxury-search-input" placeholder="Search consignment, HSN, SKU, lot..." oninput="handleReportSearch(this.value)">
                            <button type="button" class="ws-luxury-search-clear" id="reportSearchClear" onclick="clearReportSearch()" aria-label="Clear Search"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                            <button type="button" class="ws-search-action-btn" aria-label="Search">
                                <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                            </button>
                        </div>
                    </div>

                    <!-- Desktop Reports Table View -->
                    <div class="ws-table-container">
                        <table class="ws-table">
                            <thead>
                                <tr>
                                    <th>Consignment</th>
                                    <th>Date</th>
                                    <th>HSN</th>
                                    <th>Product / Lot Details</th>
                                    <th>Qty</th>
                                    <th>Taxable Value</th>
                                    <th>GST (5%)</th>
                                    <th>Net Total</th>
                                    <th>Payment Mode</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody id="wsReportsTbody">
                                <!-- Populated dynamically by JS -->
                            </tbody>
                        </table>
                    </div>

                    <!-- Mobile Responsive Reports Card Feed -->
                    <div class="ws-mobile-reports-cards" id="wsMobileReportsCards">
                        <!-- Populated dynamically by JS -->
                    </div>
                </div>
            </section>


            <!-- ═══════════════════════════════════════
                 TAB 7: LIVE SHIPMENT & CONSIGNMENT TRACKING
            ═══════════════════════════════════════ -->
            <section class="ws-tab-pane" id="tabPaneTracking">
                <div class="ws-card">
                    <div class="ws-card-header" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                        <div class="ws-card-title-group">
                            <h3 style="margin:0; font-size:1.05rem;">Live Consignment Tracking</h3>
                        </div>
                        <span class="ws-status-badge" id="trackHeaderBadge" style="white-space:nowrap; font-size:0.75rem;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-1px; margin-right:4px;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>Live SQL Sync</span>
                    </div>

                    <!-- Active Tracking Hero Visual Card -->
                    <div id="wsActiveTrackHero" style="background:#FAF8F4; border:1.5px solid var(--ws-gold-border); border-radius:12px; padding:18px; margin-bottom:20px; box-shadow:0 4px 16px rgba(138,104,31,0.08);">
                        <!-- Injected dynamically by JS for active consignment -->
                    </div>

                    <!-- All Consignments Selector Section -->
                    <div style="margin-top:24px; padding-top:18px; border-top:1.5px solid var(--ws-border);">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
                            <h4 style="font-size:0.95rem; font-weight:800; color:var(--ws-text-main); font-family:var(--ws-font-serif); margin:0;">
                                Select Consignment to Track
                            </h4>
                            <div class="ws-filter-pill-group" style="display:flex; gap:6px; flex-wrap:nowrap; overflow-x:auto;">
                                <button class="ws-rep-filter-btn active" onclick="filterTrackingOrders('all', this)">All (<?= $totalOrders ?>)</button>
                                <button class="ws-rep-filter-btn" onclick="filterTrackingOrders('shipped', this)">In Transit (<?= $shippedCount ?>)</button>
                                <button class="ws-rep-filter-btn" onclick="filterTrackingOrders('delivered', this)">Delivered (<?= $deliveredCount ?>)</button>
                                <button class="ws-rep-filter-btn" onclick="filterTrackingOrders('processing', this)">Processing (<?= $processingCount ?>)</button>
                            </div>
                        </div>

                        <!-- Orders Grid for Tracking -->
                        <div class="ws-track-orders-grid" id="wsTrackingOrdersGrid">
                            <!-- Populated dynamically by JS -->
                        </div>
                    </div>
                </div>
            </section>


            <!-- ═══════════════════════════════════════
                 TAB 8: SUPPORT & TICKETS
            ═══════════════════════════════════════ -->
            <section class="ws-tab-pane" id="tabPaneSupport">
                <div class="dt-sup-shell">
                    <div class="dt-sup-header">
                        <div>
                            <h3 class="dt-sup-title">Reseller Concierge &amp; Support</h3>
                            <p class="dt-sup-sub"><span class="dt-sup-live-dot"></span><span>Real-time sync with Admin Support Desk &bull; Auto-updates every 15s</span></p>
                        </div>
                        <div class="dt-sup-head-actions">
                            <button type="button" class="dt-sup-refresh-btn" onclick="if(window.DT_B2B&&window.DT_B2B.refreshDashboardLive){window.DT_B2B.refreshDashboardLive('reseller',{quiet:false});}">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                                <span>Refresh</span>
                            </button>
                            <a id="wsConciergeWaBtn" href="https://api.whatsapp.com/send?phone=917046363528&text=Hi%20DT%20Brand%27s%2C%20I%20am%20a%20registered%20Reseller%20and%20require%20support" target="_blank" rel="noopener noreferrer" class="dt-sup-wa-pill">
                                <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M17.472 14.382c-.301-.15-1.78-.879-2.056-.979-.275-.1-.475-.15-.675.15-.2.3-.775.979-.95 1.179-.175.2-.35.225-.65.075-.3-.15-1.267-.467-2.414-1.49-1.049-.935-1.758-2.09-1.963-2.44-.205-.35-.022-.54.128-.69.135-.135.301-.35.451-.525.15-.175.2-.3.3-.5.1-.2.05-.375-.025-.525-.075-.15-.675-1.628-.925-2.228-.244-.585-.492-.505-.675-.515-.175-.01-.375-.01-.575-.01-.2 0-.525.075-.8.375s-1.05 1.028-1.05 2.505 1.075 2.905 1.225 3.105c.15.2 2.115 3.23 5.125 4.53 3.01 1.3 3.01.867 3.56.817.55-.05 1.78-.727 2.03-1.428.25-.7.25-1.3.175-1.428-.075-.128-.275-.203-.575-.353z"/><path d="M12 2C6.477 2 2 6.477 2 12c0 1.891.524 3.662 1.435 5.176L2 22l4.981-1.307C8.423 21.536 10.155 22 12 22c5.523 0 10-4.477 10-10S17.523 2 12 2zm0 18c-1.63 0-3.14-.492-4.407-1.336l-.316-.209-2.955.775.789-2.88-.228-.363C3.965 14.675 3.5 13.385 3.5 12c0-4.687 3.813-8.5 8.5-8.5s8.5 3.813 8.5 8.5-3.813 8.5-8.5 8.5z"/></svg>
                                <span>WhatsApp Concierge</span>
                            </a>
                        </div>
                    </div>

                    <div class="dt-sup-kpis" id="wsSupportKpis">
                        <div class="dt-sup-kpi"><span class="dt-sup-kpi-val">0</span><span class="dt-sup-kpi-lbl">Total</span></div>
                        <div class="dt-sup-kpi is-open"><span class="dt-sup-kpi-val">0</span><span class="dt-sup-kpi-lbl">Open</span></div>
                        <div class="dt-sup-kpi is-await"><span class="dt-sup-kpi-val">0</span><span class="dt-sup-kpi-lbl">Awaiting You</span></div>
                        <div class="dt-sup-kpi is-done"><span class="dt-sup-kpi-val">0</span><span class="dt-sup-kpi-lbl">Resolved</span></div>
                    </div>

                    <div class="dt-sup-grid">
                        <div class="dt-sup-form-card">
                            <div class="dt-sup-panel-head">
                                <h4 class="dt-sup-panel-title">
                                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                                    <span>Create Support Ticket</span>
                                </h4>
                            </div>
                            <form id="wsTicketForm" onsubmit="handleCreateTicket(event)">
                                <div class="ws-form-group">
                                    <label class="ws-label" for="ticketOrderId">Related Order ID <span class="req">*</span></label>
                                    <select id="ticketOrderId" class="ws-select" required>
                                        <option value="General Inquiry">General / Custom Catalog Inquiry</option>
                                    </select>
                                </div>
                                <div class="ws-form-group">
                                    <label class="ws-label" for="ticketCategory">Issue Category <span class="req">*</span></label>
                                    <select id="ticketCategory" class="ws-select" required>
                                        <option value="Logistics & Dispatch">Logistics &amp; Dispatch Inquiry</option>
                                        <option value="Bulk Pricing Negotiation">Bulk Lot Pricing &amp; Discount Enquiry</option>
                                        <option value="GST Tax Invoice Issue">GST Input Tax Credit Invoice Query</option>
                                        <option value="Quality Inspection">Sample &amp; Quality Assurance Query</option>
                                        <option value="Order Return / Exchange">Return / Exchange Assistance</option>
                                    </select>
                                </div>
                                <div class="ws-form-group">
                                    <label class="ws-label" for="ticketMessage">Detailed Issue Narrative <span class="req">*</span></label>
                                    <textarea id="ticketMessage" class="ws-textarea" required placeholder="Describe your inquiry or order feedback in detail..."></textarea>
                                </div>
                                <button type="submit" class="ws-btn ws-btn-primary" style="width:100%; height:44px; font-size:0.88rem; font-weight:800; justify-content:center; border-radius:999px; display:inline-flex; align-items:center; gap:8px;">
                                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                                    <span>Submit Support Ticket</span>
                                </button>
                            </form>
                        </div>

                        <div>
                            <div class="dt-sup-panel-head">
                                <h4 class="dt-sup-panel-title">
                                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
                                    <span>Support Ticket History</span>
                                </h4>
                            </div>
                            <div class="dt-sup-filters" id="wsSupportFilterRow"></div>
                            <div class="ws-ticket-list" id="wsTicketList"></div>
                        </div>
                    </div>
                </div>
            </section>


            <!-- ═══════════════════════════════════════
                 TAB 9: TRENDING CATALOG (FULL VIEW)
            ═══════════════════════════════════════ -->
            <section class="ws-tab-pane" id="tabPaneTrending">
                <!-- ═══ Check / Procure By Price Smart Box Slider Section ═══ -->
                <div class="ws-card">
                    <div class="ws-card-header">
                        <div class="ws-card-title-group" style="display:flex; align-items:center; gap:8px;">
                            <div class="ws-header-icon-badge" style="width:34px; height:34px; border-radius:10px; background:linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%); border:1.5px solid rgba(217, 119, 6, 0.35); display:flex; align-items:center; justify-content:center; flex-shrink:0; box-shadow:0 2px 8px rgba(217,119,6,0.18);">
                                <svg class="ws-anim-flame-star" style="width:18px; height:18px;" viewBox="0 0 24 24" fill="none">
                                    <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" fill="url(#priceTagGoldGrad)" stroke="#B45309" stroke-width="1.6" stroke-linejoin="round"></path>
                                    <circle cx="7" cy="7" r="1.5" fill="#FFFFFF"></circle>
                                    <defs>
                                        <linearGradient id="priceTagGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                            <stop offset="0%" stop-color="#FDE047"/>
                                            <stop offset="50%" stop-color="#F59E0B"/>
                                            <stop offset="100%" stop-color="#D97706"/>
                                        </linearGradient>
                                    </defs>
                                </svg>
                            </div>
                            <h3 class="ws-anim-shimmer-title" style="font-family:var(--ws-font-serif); font-size:clamp(0.95rem, 1.6vw, 1.15rem); font-weight:900; margin:0; letter-spacing:0.2px;">
                                Procure By Price Store
                            </h3>
                        </div>
                    </div>

                    <div class="ws-price-slider-wrap">
                        <button class="ws-slider-nav-btn prev" onclick="slidePriceBoxes(-1)" aria-label="Previous"><svg style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2.5;" viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"></polyline></svg></button>
                        <div class="ws-price-slider-track" id="wsPriceSliderTrack">

                            <!-- Tier 1: Under ₹300 -->
                            <div class="ws-price-box-card" onclick="filterByPriceTier(300, this)" role="button" tabindex="0">
                                <div class="ws-price-box-icon-wrap">
                                    <svg style="width:18px;height:18px;stroke:#B45309;fill:none;stroke-width:2;" viewBox="0 0 24 24">
                                        <path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4 4 0 0 0 0-8"></path>
                                    </svg>
                                </div>
                                <div class="ws-price-box-val">Under ₹300</div>
                            </div>

                            <!-- Tier 2: Under ₹500 -->
                            <div class="ws-price-box-card" onclick="filterByPriceTier(500, this)" role="button" tabindex="0">
                                <div class="ws-price-box-icon-wrap">
                                    <svg style="width:18px;height:18px;stroke:#B45309;fill:none;stroke-width:2;" viewBox="0 0 24 24">
                                        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
                                    </svg>
                                </div>
                                <div class="ws-price-box-val">Under ₹500</div>
                            </div>

                            <!-- Tier 3: Under ₹800 -->
                            <div class="ws-price-box-card" onclick="filterByPriceTier(800, this)" role="button" tabindex="0">
                                <div class="ws-price-box-icon-wrap">
                                    <svg style="width:18px;height:18px;stroke:#B45309;fill:none;stroke-width:2;" viewBox="0 0 24 24">
                                        <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 3z"></path>
                                    </svg>
                                </div>
                                <div class="ws-price-box-val">Under ₹800</div>
                            </div>

                            <!-- Tier 4: Under ₹1,000 -->
                            <div class="ws-price-box-card" onclick="filterByPriceTier(1000, this)" role="button" tabindex="0">
                                <div class="ws-price-box-icon-wrap">
                                    <svg style="width:18px;height:18px;stroke:#B45309;fill:none;stroke-width:2;" viewBox="0 0 24 24">
                                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                                    </svg>
                                </div>
                                <div class="ws-price-box-val">Under ₹1,000</div>
                            </div>

                            <!-- Tier 5: Under ₹1,500 -->
                            <div class="ws-price-box-card" onclick="filterByPriceTier(1500, this)" role="button" tabindex="0">
                                <div class="ws-price-box-icon-wrap">
                                    <svg style="width:18px;height:18px;stroke:#B45309;fill:none;stroke-width:2;" viewBox="0 0 24 24">
                                        <path d="M6 3h12l4 6-10 12L2 9z"></path>
                                        <path d="M11 3L8 9l4 12 4-12-3-6"></path>
                                        <path d="M2 9h20"></path>
                                    </svg>
                                </div>
                                <div class="ws-price-box-val">Under ₹1,500</div>
                            </div>

                            <!-- Tier 6: Under ₹2,000 -->
                            <div class="ws-price-box-card" onclick="filterByPriceTier(2000, this)" role="button" tabindex="0">
                                <div class="ws-price-box-icon-wrap">
                                    <svg style="width:18px;height:18px;stroke:#B45309;fill:none;stroke-width:2;" viewBox="0 0 24 24">
                                        <path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"></path>
                                    </svg>
                                </div>
                                <div class="ws-price-box-val">Under ₹2,000</div>
                            </div>

                        </div>
                        <button class="ws-slider-nav-btn next" onclick="slidePriceBoxes(1)" aria-label="Next"><svg style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2.5;" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg></button>
                    </div>
                </div>

                <!-- ═══ For You Product Grid (Below Price Filter) ═══ -->
                <div class="ws-card" style="margin-top:8px;">
                    <div class="ws-card-header" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
                        <div class="ws-card-title-group" style="display:flex; align-items:center; gap:8px;">
                            <div class="ws-header-icon-badge" style="width:32px; height:32px; border-radius:9px; background:linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%); border:1.5px solid rgba(217, 119, 6, 0.35); display:flex; align-items:center; justify-content:center; flex-shrink:0; box-shadow:0 2px 6px rgba(217,119,6,0.15);">
                                <svg class="ws-anim-flame-star" style="width:17px; height:17px;" viewBox="0 0 24 24" fill="none">
                                    <path d="M12 2l2.4 5.2 5.6.8-4 4 1 5.6-5-2.8-5 2.8 1-5.6-4-4 5.6-.8L12 2z" fill="url(#goldStarGradForYou)" stroke="#B45309" stroke-width="1.2" stroke-linejoin="round"></path>
                                    <defs>
                                        <linearGradient id="goldStarGradForYou" x1="0%" y1="0%" x2="100%" y2="100%">
                                            <stop offset="0%" stop-color="#FDE047"/>
                                            <stop offset="50%" stop-color="#F59E0B"/>
                                            <stop offset="100%" stop-color="#D97706"/>
                                        </linearGradient>
                                    </defs>
                                </svg>
                            </div>
                            <h3 class="ws-anim-shimmer-title" id="wsCatalogMainTitle" style="font-family:var(--ws-font-serif); font-size:clamp(0.95rem, 1.6vw, 1.15rem); font-weight:900; margin:0; letter-spacing:0.2px;">
                                For You
                            </h3>
                        </div>

                        <!-- 1-Tap Category Selector Modal Trigger Button -->
                        <button type="button" onclick="openWsCatalogCategoryModal()" class="ws-cat-picker-btn" style="background:linear-gradient(135deg, #FEF3C7, #FDE68A); border:1px solid rgba(180,83,9,0.3); color:#92400E; font-size:0.75rem; font-weight:800; padding:4px 10px; border-radius:20px; display:inline-flex; align-items:center; gap:5px; cursor:pointer; box-shadow:0 2px 6px rgba(217,119,6,0.12); transition:all 0.2s ease;">
                            <svg viewBox="0 0 24 24" style="width:12px;height:12px;stroke:currentColor;fill:none;stroke-width:2.4;"><path d="M4 6h16M7 12h10M10 18h4"/></svg>
                            <span id="wsCatPickerBtnLabel">All Categories ▾</span>
                        </button>
                    </div>

                    <!-- Active Combined Filter Status Banner (Category + Sub-Category + Price Store) -->
                    <div id="wsActiveCategoryFilterBar" class="ws-active-cat-bar" style="display:none; margin-bottom:10px; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; background:linear-gradient(135deg, #FFFBEB, #FEF3C7); border:1px solid rgba(217,119,6,0.25); border-radius:10px; padding:6px 12px;">
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <span id="wsFilterCategoryPill" style="display:none; background:#B45309; color:#FFF; padding:2px 8px; border-radius:12px; font-size:0.72rem; font-weight:800; align-items:center; gap:5px;">
                                <span id="wsActiveCatName">Kurtis</span>
                                <span onclick="event.stopPropagation(); clearCategoryOnlyFilter();" style="cursor:pointer; display:inline-flex; align-items:center;" title="Remove Category"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></span>
                            </span>
                            <span id="wsFilterSubCategoryPill" style="display:none; background:linear-gradient(135deg, #F59E0B, #D97706); color:#FFF; padding:2px 8px; border-radius:12px; font-size:0.72rem; font-weight:800; align-items:center; gap:5px;">
                                <span id="wsActiveSubCatName">Sharara Sets</span>
                                <span onclick="event.stopPropagation(); clearSubCategoryOnlyFilter();" style="cursor:pointer; display:inline-flex; align-items:center;" title="Remove Sub-Category"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></span>
                            </span>
                            <span id="wsFilterPricePill" style="display:none; background:linear-gradient(135deg, #D97706, #B45309); color:#FFF; padding:2px 8px; border-radius:12px; font-size:0.72rem; font-weight:800; align-items:center; gap:5px;">
                                <span id="wsActivePriceName">Under ₹1,000</span>
                                <span onclick="event.stopPropagation(); clearPriceOnlyFilter();" style="cursor:pointer; display:inline-flex; align-items:center;" title="Remove Price Filter"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></span>
                            </span>
                            <span id="wsActiveCatCount" style="font-size:0.72rem; color:#78350F; font-weight:800;">(5 Lots Available)</span>
                        </div>
                        <button type="button" onclick="clearAllCatalogFilters()" style="background:transparent; border:none; color:#B45309; font-size:0.74rem; font-weight:800; cursor:pointer; text-decoration:underline; padding:0; display:inline-flex; align-items:center; gap:3px;"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>Clear All</button>
                    </div>

                    <div class="ws-master-catalog-grid" id="wsForYouSliderTrack">
                        <?php foreach ($catalogProducts as $prod):
                            $badge_raw = $prod['badge'] ?? 'Bestseller';
                            $badge_slug = strtolower(preg_replace('/[^a-z0-9_-]/i', '', str_replace(' ', '-', (string)$badge_raw)));
                            // Guarded: retail_price is 0 for a product still awaiting pricing, and
                            // dividing by it threw DivisionByZeroError and blanked the dashboard.
                            $cardPrice = (float)($prod['effective_price'] ?? ($prod['reseller_price'] ?? ($prod['price'] ?? 0)));
                            $strikeVal = max((float)($prod['old_price'] ?? 0), (float)($prod['retail_price'] ?? 0));
                            $margin_pct = ($strikeVal > 0 && $cardPrice > 0 && $strikeVal > $cardPrice)
                                ? (int)round((($strikeVal - $cardPrice) / $strikeVal) * 100)
                                : 0;
                        ?>
                        <article class="product-card" data-product-id="<?= $prod['id'] ?>" data-selling-type="<?= htmlspecialchars((string)($prod['selling_type'] ?? 'single_piece')) ?>" role="listitem">
                            <div class="card-image-wrap">
                                <a href="/product.php?id=<?= $prod['id'] ?>" style="display:block;width:100%;height:100%;">
                                    <!-- The onerror swap to product1.png is gone: a product with no photo
                                         used to display another product's saree as if it were its own. -->
                                    <img src="<?= htmlspecialchars($prod['image']) ?>" alt="<?= htmlspecialchars($prod['name']) ?>" class="card-img<?= empty($prod['has_photo']) ? ' card-img-empty' : '' ?>" loading="lazy">
                                </a>

                                <!-- Status Badge -->
                                <?php if (!empty($prod['badge'])): ?>
                                <span class="card-badge badge-<?= $badge_slug ?>"><?= htmlspecialchars($prod['badge']) ?></span>
                                <?php endif; ?>

                                <!-- Wishlist Button -->
                                <button type="button" class="card-wishlist-btn" data-id="<?= $prod['id'] ?>" onclick="event.stopPropagation();event.preventDefault();toggleWholesaleWishlist(<?= $prod['id'] ?>, this)" aria-label="Wishlist <?= htmlspecialchars($prod['name']) ?>" aria-pressed="false">
                                    <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
                                </button>

                                <!-- Mobile Quick View Button -->
                                <button type="button" class="card-mobile-qv-btn quick-view-btn" data-id="<?= $prod['id'] ?>" onclick="event.stopPropagation();event.preventDefault();if(typeof window.openQV==='function'){window.openQV(<?= $prod['id'] ?>);}else{openQuickOrderModal(<?= htmlspecialchars(json_encode($prod)) ?>);}" aria-label="Quick View <?= htmlspecialchars($prod['name']) ?>">
                                    <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                                </button>

                                <!-- Desktop Quick View Overlay -->
                                <div class="card-quick-view" aria-hidden="true">
                                    <button type="button" class="quick-view-btn" data-id="<?= $prod['id'] ?>" onclick="event.stopPropagation();event.preventDefault();if(typeof window.openQV==='function'){window.openQV(<?= $prod['id'] ?>);}else{openQuickOrderModal(<?= htmlspecialchars(json_encode($prod)) ?>);}">Quick View</button>
                                </div>

                                <!-- Share Button on Photo (Directly Above Category Tag) -->
                                <button type="button" class="card-share-btn" data-id="<?= $prod['id'] ?>" aria-label="Share <?= htmlspecialchars($prod['name']) ?>" title="Share <?= htmlspecialchars($prod['name']) ?>" onclick="event.stopPropagation();event.preventDefault();if(typeof window.shareProductCard==='function'){shareProductCard(<?= $prod['id'] ?>);}else{shareWholesaleProduct(<?= htmlspecialchars(json_encode($prod)) ?>);}">
                                    <svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                                </button>

                                <!-- Category Box on Photo Bottom-Right Corner -->
                                <?php if ($prod['category'] !== ''): ?>
                                <span class="card-cat-photo-tag"><?= htmlspecialchars($prod['category']) ?></span>
                                <?php endif; ?>
                            </div>

                            <div class="card-body">
                                <!-- Product Title -->
                                <h2 class="card-name">
                                    <a href="/product.php?id=<?= $prod['id'] ?>" style="color:inherit;text-decoration:none;">
                                        <?= htmlspecialchars($prod['name']) ?>
                                    </a>
                                </h2>

                                <!-- Clean Text Info Row: Available Colors & Sizes -->
                                <div class="card-info-text-row">
                                    <?php if ($prod['color'] !== ''): ?>
                                    <span class="card-colors-text"><?= htmlspecialchars($prod['color']) ?></span>
                                    <?php endif; ?>
                                    <?php if (!empty($prod['moq'])): ?>
                                    <span class="card-sizes-text">MOQ: <?= (int)$prod['moq'] ?> Pcs</span>
                                    <?php elseif ($prod['size'] !== []): ?>
                                    <span class="card-sizes-text"><?= htmlspecialchars(implode(', ', $prod['size'])) ?></span>
                                    <?php endif; ?>
                                </div>

                                <div class="card-price-row">
                                    <div class="card-price-stack">
                                        <?php if ($cardPrice > 0): ?>
                                        <span class="card-price">₹<?= number_format($cardPrice) ?></span>
                                        <?php else: ?>
                                        <!-- Rs 0 used to be printed as a real price. -->
                                        <span class="card-price card-price-ask">Price on request</span>
                                        <?php endif; ?>
                                        <?php if ($cardPrice > 0 && $strikeVal > $cardPrice): ?>
                                        <span class="card-old-price">₹<?= number_format($strikeVal) ?></span>
                                        <?php endif; ?>
                                    </div>
                                    <!-- Direct Add to Cart '+' Button next to Sale Price -->
                                    <button type="button" class="card-smart-add-cart-btn" data-id="<?= $prod['id'] ?>" onclick="event.stopPropagation();event.preventDefault();directAddWholesaleToCart(<?= htmlspecialchars(json_encode($prod)) ?>, this)" aria-label="Add <?= htmlspecialchars($prod['name']) ?> to Cart" title="Direct Add to Cart">
                                        <svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                                    </button>
                                </div>
                            </div>
                        </article>
                        <?php endforeach; ?>
                        <?php if (!$catalogHasProducts): ?>
                        <!-- Nothing is invented here any more, so an empty catalogue has to say so. -->
                        <div class="ws-empty-catalogue">No products are published yet. Add the catalogue in the admin panel and it appears here automatically.</div>
                        <?php endif; ?>
                    </div>
                </div>
            </section>


            <!-- ═══════════════════════════════════════════
                 TAB 10: RESELLER CUSTOMERS CRM DIRECTORY
            ═══════════════════════════════════════════ -->
            <section class="ws-tab-pane" id="tabPaneCustomers">
                <div class="ws-card">
                    <div class="ws-card-header">
                        <div class="ws-card-title-group">
                            <h2 class="ws-card-title" style="font-family:var(--ws-font-serif); font-size:1.15rem; font-weight:900; margin:0; color:var(--ws-gold-primary);">
                                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--ws-gold-primary)" stroke-width="2.2" style="display:inline-block; vertical-align:middle; margin-right:6px;"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>Reseller Customers CRM Directory
                            </h2>
                            <p class="ws-card-subtitle" style="font-size:0.75rem; color:var(--ws-text-muted); margin-top:2px;">
                                Manage customer profiles, lifetime purchase history, margin profits, tags, and 1-tap reorders
                            </p>
                        </div>
                        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                            <button class="ws-btn ws-btn-secondary ws-btn-sm" onclick="exportCustomersCSV()">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>Export CSV
                            </button>
                            <button class="ws-btn ws-btn-secondary ws-btn-sm" onclick="openSavedFiltersModal('customers')">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>Saved Filters
                            </button>
                            <button class="ws-btn ws-btn-primary ws-btn-sm" onclick="openAddCustomerModal()">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#FFFFFF" stroke-width="2.5" style="margin-right:4px;"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>Add New Customer
                            </button>
                        </div>
                    </div>

                    <!-- CRM KPI Cards -->
                    <div class="crm-kpi-grid">
                        <div class="crm-kpi-card">
                            <div>
                                <div class="crm-kpi-val" id="crmTotalCustomersCount">12</div>
                                <div class="crm-kpi-label">Total Customers</div>
                            </div>
                            <div class="crm-kpi-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg></div>
                        </div>
                        <div class="crm-kpi-card">
                            <div>
                                <div class="crm-kpi-val gold" id="crmVipCustomersCount">0</div>
                                <div class="crm-kpi-label">VIP Customers</div>
                            </div>
                            <div class="crm-kpi-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#B45309" stroke-width="2"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14v2H5v-2z"></path></svg></div>
                        </div>
                        <div class="crm-kpi-card">
                            <div>
                                <div class="crm-kpi-val" id="crmRepeatRateVal">0%</div>
                                <div class="crm-kpi-label">Repeat Purchase Rate</div>
                            </div>
                            <div class="crm-kpi-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#059669" stroke-width="2"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg></div>
                        </div>
                        <div class="crm-kpi-card">
                            <div>
                                <div class="crm-kpi-val" style="color:#EF4444;" id="crmFollowupsDueVal">0</div>
                                <div class="crm-kpi-label">Follow-ups Due Today</div>
                            </div>
                            <div class="crm-kpi-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#DC2626" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg></div>
                        </div>
                    </div>

                    <!-- Bulk Action Bar -->
                    <div class="crm-bulk-bar" id="crmBulkActionBar">
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span style="font-size:0.80rem; font-weight:700;"><span id="crmSelectedCount">0</span> Customers Selected</span>
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                            <button class="ws-btn ws-btn-secondary ws-btn-sm" onclick="bulkAddTagToCustomers()" style="color:#111; background:#FFF; display:inline-flex; align-items:center; gap:5px;">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
                                <span>Add Tag</span>
                            </button>
                            <button class="ws-btn ws-btn-secondary ws-btn-sm" onclick="bulkWhatsAppCustomers()" style="color:#FFF; background:#15803D; display:inline-flex; align-items:center; gap:5px;">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                <span>WhatsApp</span>
                            </button>
                            <button class="ws-btn ws-btn-secondary ws-btn-sm" onclick="exportSelectedCustomersCSV()" style="color:#111; background:#FFF; display:inline-flex; align-items:center; gap:5px;">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                                <span>Export</span>
                            </button>
                            <button class="ws-btn ws-btn-secondary ws-btn-sm" onclick="clearCustomerSelection()" style="color:#FFF; background:#4B5563; display:inline-flex; align-items:center; gap:5px;">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                                <span>Cancel</span>
                            </button>
                        </div>
                    </div>

                    <!-- Filter Controls Row (Tags, Search, State) -->
                    <div class="ws-filter-controls-row">
                        <div class="ws-filter-pills ws-1line-scroll" id="customerTagFilterPills">
                            <button class="ws-filter-pill active" onclick="filterCustomersByTag('all', this)">All Customers</button>
                            <button class="ws-filter-pill" onclick="filterCustomersByTag('VIP', this)">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14v2H5v-2z"></path></svg>
                                <span>VIP</span>
                            </button>
                            <button class="ws-filter-pill" onclick="filterCustomersByTag('REPEAT', this)">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
                                <span>Repeat</span>
                            </button>
                            <button class="ws-filter-pill" onclick="filterCustomersByTag('NEW', this)">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                                <span>New</span>
                            </button>
                            <button class="ws-filter-pill" onclick="filterCustomersByTag('HIGH VALUE', this)">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3h12l4 6-10 12L2 9z"></path></svg>
                                <span>High Value</span>
                            </button>
                            <button class="ws-filter-pill" onclick="filterCustomersByTag('FOLLOW-UP', this)">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                <span>Follow-up</span>
                            </button>
                            <button class="ws-filter-pill" onclick="filterCustomersByTag('INACTIVE', this)">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg>
                                <span>Inactive</span>
                            </button>
                        </div>

                        <div class="ws-luxury-search-wrap">
                            <svg class="ws-luxury-search-icon" viewBox="0 0 24 24">
                                <circle cx="11" cy="11" r="8"></circle>
                                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                            </svg>
                            <input type="text" id="customerSearchInput" class="ws-luxury-search-input" placeholder="Search by name, phone, city..." oninput="handleCustomerSearch(this.value)" autocomplete="off">
                            <button class="ws-luxury-search-clear" id="customerSearchClear" onclick="clearCustomerSearch()" aria-label="Clear Search"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                        </div>
                    </div>

                    <!-- Customers Directory Table -->
                    <div class="ws-table-container">
                        <table class="ws-orders-table" id="crmCustomersTable">
                            <thead>
                                <tr>
                                    <th style="width:36px;"><input type="checkbox" id="crmSelectAllCheckbox" onchange="toggleSelectAllCustomers(this.checked)"></th>
                                    <th>Customer Name & Contact</th>
                                    <th>Location</th>
                                    <th>Tags</th>
                                    <th style="text-align:right;">Orders</th>
                                    <th style="text-align:right;">Total Spend</th>
                                    <th style="text-align:right;">Reseller Profit</th>
                                    <th style="text-align:center;">Last Order</th>
                                    <th style="text-align:center;">Actions</th>
                                </tr>
                            </thead>
                            <tbody id="crmCustomersTbody">
                                <!-- Populated dynamically by JS -->
                            </tbody>
                        </table>
                    </div>

                    <!-- Mobile Customers Card Grid -->
                    <div class="ws-mobile-orders-list" id="crmCustomersMobileList">
                        <!-- Populated dynamically by JS on Mobile -->
                    </div>
                </div>
            </section>

            <!-- ═══════════════════════════════════════════
                 TAB 11: RESELLER PROFIT CENTER & MARGINS
            ═══════════════════════════════════════════ -->
            <section class="ws-tab-pane" id="tabPaneProfit">
                <div class="ws-card">
                    <div class="ws-card-header">
                        <div class="ws-card-title-group" style="display:flex; align-items:center; gap:10px;">
                            <div class="crm-kpi-icon" style="width:36px; height:36px; border-radius:10px; flex-shrink:0;">
                                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#8A681F" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                                    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline>
                                    <polyline points="17 6 23 6 23 12"></polyline>
                                </svg>
                            </div>
                            <div>
                                <h2 class="ws-card-title" style="font-family:var(--ws-font-serif); font-size:1.18rem; font-weight:900; margin:0; color:var(--ws-gold-primary); letter-spacing:0.3px;">
                                    Profit Center
                                </h2>
                                <p class="ws-card-subtitle" style="font-size:0.76rem; font-weight:600; color:#78716C; margin-top:2px; display:inline-flex; align-items:center; gap:6px;">
                                    <span style="display:inline-block; width:6px; height:6px; border-radius:50%; background:#10B981; box-shadow:0 0 6px rgba(16,185,129,0.6);"></span>
                                    <span>Track net earnings</span>
                                </p>
                            </div>
                        </div>
                        <div style="display:flex; gap:8px;">
                            <button class="ws-btn ws-btn-secondary ws-btn-sm" onclick="exportProfitLedgerCSV()">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>Export Profit Ledger
                            </button>
                        </div>
                    </div>

                    <!-- Profit Summary Cards -->
                    <div class="crm-kpi-grid">
                        <div class="crm-kpi-card">
                            <div>
                                <div class="crm-kpi-val gold" id="profitTotalRealized">₹0</div>
                                <div class="crm-kpi-label">Total Realized Profit</div>
                            </div>
                            <div class="crm-kpi-icon">
                                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#8A681F" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M6 3h12M6 8h9M6 3v9.5c3.5 0 6-1 6-4.75S9.5 3 6 3M10.5 12.5L16.5 21"></path>
                                </svg>
                            </div>
                        </div>
                        <div class="crm-kpi-card">
                            <div>
                                <div class="crm-kpi-val" style="color:#10B981;" id="profitMonthVal">₹0</div>
                                <div class="crm-kpi-label">Profit This Month</div>
                            </div>
                            <div class="crm-kpi-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#10B981" stroke-width="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg></div>
                        </div>
                        <div class="crm-kpi-card">
                            <div>
                                <div class="crm-kpi-val" style="color:#3B82F6;" id="profitWeekVal">₹0</div>
                                <div class="crm-kpi-label">Profit This Week</div>
                            </div>
                            <div class="crm-kpi-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#3B82F6" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg></div>
                        </div>
                        <div class="crm-kpi-card">
                            <div>
                                <div class="crm-kpi-val" style="color:#F59E0B;" id="profitPendingVal">₹0</div>
                                <div class="crm-kpi-label">In-Transit / Pending Profit</div>
                            </div>
                            <div class="crm-kpi-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#F59E0B" stroke-width="2"><path d="M5 22h14M5 2h14M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"></path></svg></div>
                        </div>
                    </div>

                    <!-- Profit Ledger Table -->
                    <div class="ws-table-container">
                        <table class="ws-orders-table" id="crmProfitTable">
                            <thead>
                                <tr>
                                    <th>Order ID</th>
                                    <th>Customer</th>
                                    <th style="text-align:center;">Qty</th>
                                    <th style="text-align:right;">Customer Price</th>
                                    <th style="text-align:right;">Reseller Cost</th>
                                    <th style="text-align:right;">Net Profit</th>
                                    <th style="text-align:center;">Margin %</th>
                                    <th style="text-align:center;">Status</th>
                                    <th style="text-align:center;">Date</th>
                                </tr>
                            </thead>
                            <tbody id="crmProfitTbody">
                                <!-- Populated dynamically by JS -->
                            </tbody>
                        </table>
                    </div>
                    <div class="ws-mobile-orders-list" id="crmProfitMobileList"></div>
                </div>
            </section>

            <!-- ═══════════════════════════════════════════
                 TAB 12: CUSTOMER FOLLOW-UPS & ENGAGEMENT
            ═══════════════════════════════════════════ -->
            <section class="ws-tab-pane" id="tabPaneFollowups">
                <div class="ws-card ws-followup-card-container">
                    <!-- Top Title Header Bar -->
                    <div class="ws-card-header ws-followup-header">
                        <div class="ws-card-title-group">
                            <div class="ws-followup-title-wrap">
                                <div class="ws-followup-badge-icon">
                                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:22px!important;height:22px!important;max-width:22px!important;max-height:22px!important;display:inline-block!important;flex-shrink:0!important;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                                </div>
                                <div>
                                    <h2 class="ws-card-title ws-followup-main-title">
                                        Customer Follow-ups & Reminders
                                    </h2>
                                    <p class="ws-card-subtitle ws-followup-main-subtitle">
                                        Scheduled buyer touchpoints, WhatsApp catalog alerts & repeat order check-ins
                                    </p>
                                </div>
                            </div>
                        </div>
                        <div class="ws-followup-header-actions">
                            <button class="ws-btn-luxury-save" onclick="openScheduleFollowupModal()" style="height:42px; padding:0 20px;">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;display:inline-block!important;flex-shrink:0!important;"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                                <span>Schedule Follow-up</span>
                            </button>
                        </div>
                    </div>

                    <!-- 4-Card Follow-up KPI Stats Strip -->
                    <div class="ws-followup-kpi-grid">
                        <div class="ws-followup-kpi-card active-filter" id="kpiCardAll" onclick="filterFollowups('all')">
                            <div class="ws-followup-kpi-icon gold">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:20px!important;height:20px!important;display:inline-block!important;flex-shrink:0!important;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                            </div>
                            <div class="ws-followup-kpi-info">
                                <span class="ws-followup-kpi-num" id="statFollowupsTotal">0</span>
                                <span class="ws-followup-kpi-label">All Follow-ups</span>
                            </div>
                        </div>
                        <div class="ws-followup-kpi-card" id="kpiCardPending" onclick="filterFollowups('pending')">
                            <div class="ws-followup-kpi-icon amber">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:20px!important;height:20px!important;display:inline-block!important;flex-shrink:0!important;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                            </div>
                            <div class="ws-followup-kpi-info">
                                <span class="ws-followup-kpi-num" id="statFollowupsPending">0</span>
                                <span class="ws-followup-kpi-label">Pending</span>
                            </div>
                        </div>
                        <div class="ws-followup-kpi-card" id="kpiCardToday" onclick="filterFollowups('today')">
                            <div class="ws-followup-kpi-icon rose">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:20px!important;height:20px!important;display:inline-block!important;flex-shrink:0!important;"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                            </div>
                            <div class="ws-followup-kpi-info">
                                <span class="ws-followup-kpi-num" id="statFollowupsToday">0</span>
                                <span class="ws-followup-kpi-label">Due Today</span>
                            </div>
                        </div>
                        <div class="ws-followup-kpi-card" id="kpiCardCompleted" onclick="filterFollowups('completed')">
                            <div class="ws-followup-kpi-icon emerald">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:20px!important;height:20px!important;display:inline-block!important;flex-shrink:0!important;"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                            </div>
                            <div class="ws-followup-kpi-info">
                                <span class="ws-followup-kpi-num" id="statFollowupsCompleted">0</span>
                                <span class="ws-followup-kpi-label">Completed</span>
                            </div>
                        </div>
                    </div>

                    <!-- Search and Filter Controls -->
                    <div class="ws-followup-controls-bar">
                        <div class="ws-smart-search-wrap">
                            <svg class="ws-smart-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:12px!important;top:50%!important;transform:translateY(-50%)!important;pointer-events:none!important;display:inline-block!important;"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                            <input type="text" id="followupSearchInput" class="ws-smart-search-input" placeholder="Search follow-ups by customer name, note, mobile..." oninput="handleFollowupSearch(this.value)">
                            <button type="button" class="ws-input-clear-btn" id="followupSearchClear" onclick="clearFollowupSearch()" title="Clear" aria-label="Clear"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                        </div>
                        <div class="ws-filter-pills" id="followupFilterPills">
                            <button class="ws-filter-pill active" onclick="filterFollowups('all', this)">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:13px!important;height:13px!important;display:inline-block!important;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line></svg>
                                <span>All</span>
                                <span class="ws-pill-count" id="badgeCountAll">0</span>
                            </button>
                            <button class="ws-filter-pill" onclick="filterFollowups('pending', this)">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:13px!important;height:13px!important;display:inline-block!important;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                <span>Pending</span>
                                <span class="ws-pill-count" id="badgeCountPending">0</span>
                            </button>
                            <button class="ws-filter-pill" onclick="filterFollowups('today', this)">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:13px!important;height:13px!important;display:inline-block!important;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                <span>Due Today</span>
                                <span class="ws-pill-count danger" id="badgeCountToday">0</span>
                            </button>
                            <button class="ws-filter-pill" onclick="filterFollowups('completed', this)">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:13px!important;height:13px!important;display:inline-block!important;"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                <span>Completed</span>
                                <span class="ws-pill-count success" id="badgeCountCompleted">0</span>
                            </button>
                        </div>
                    </div>

                    <!-- Follow-ups Desktop Table -->
                    <div class="ws-table-container ws-followup-table-wrap">
                        <table class="ws-orders-table" id="crmFollowupsTable">
                            <thead>
                                <tr>
                                    <th style="min-width:140px;">Scheduled Date</th>
                                    <th style="min-width:180px;">Customer Profile</th>
                                    <th style="min-width:140px;">Mobile / WhatsApp</th>
                                    <th style="min-width:240px;">Follow-up Note & Task</th>
                                    <th style="text-align:center; min-width:100px;">Status</th>
                                    <th style="text-align:center; min-width:170px;">Actions</th>
                                </tr>
                            </thead>
                            <tbody id="crmFollowupsTbody">
                                <!-- Populated dynamically by JS -->
                            </tbody>
                        </table>
                    </div>

                    <!-- Follow-ups Mobile VIP Cards List -->
                    <div class="ws-mobile-followups-list" id="crmFollowupsMobileList">
                        <!-- Injected dynamically on Mobile -->
                    </div>
                </div>
            </section>

            <!-- ═══════════════════════════════════════════
                 TAB 13: SMART RECOMMENDATIONS CENTER
            ═══════════════════════════════════════════ -->
            <section class="ws-tab-pane" id="tabPaneRecommendations">
                <div class="ws-card ws-rec-main-card">

                    <!-- Luxury Ambient Header Bar -->
                    <div class="ws-rec-header-banner">
                        <div class="ws-rec-header-left">
                            <div class="ws-rec-icon-glow">
                                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
                                </svg>
                            </div>
                            <div>
                                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                    <h2 class="ws-rec-title">Reseller Smart Recommendation Center</h2>
                                    <span class="ws-rec-live-badge">
                                        <span class="ws-rec-pulse-dot"></span>
                                        AI Match Engine
                                    </span>
                                </div>
                                <p class="ws-rec-subtitle">
                                    AI-powered catalog matching tailored to your buyers' purchase history, boutique tastes & high margin profit yields
                                </p>
                            </div>
                        </div>
                    </div>

                    <!-- Customer Selector & Real-Time Buyer Persona Box -->
                    <div class="ws-rec-customer-box">
                        <div class="ws-rec-select-header">
                            <div style="display:flex; align-items:center; gap:8px;">
                                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--ws-gold-primary)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                                    <circle cx="12" cy="7" r="4"></circle>
                                </svg>
                                <label for="recommendationCustomerSelect" class="ws-rec-select-label">Select Target Buyer for Tailored Recommendations</label>
                            </div>
                            <span class="ws-rec-select-hint">Personalized WhatsApp Pitch</span>
                        </div>

                        <div class="ws-rec-select-row">
                            <div class="ws-rec-dropdown-wrap">
                                <select id="recommendationCustomerSelect" class="ws-rec-select" onchange="generateCustomerRecommendations(this.value)">
                                    <option value="">-- Choose Customer --</option>
                                </select>
                                <svg class="ws-rec-dropdown-arrow" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2">
                                    <polyline points="6 9 12 15 18 9"></polyline>
                                </svg>
                            </div>
                        </div>

                        <!-- Dynamic Customer Persona & Insights Bar -->
                        <div class="ws-rec-persona-bar" id="recommendationCustomerInsightBar">
                            <!-- Populated dynamically by JS -->
                        </div>
                    </div>

                    <!-- Auto-sized Smart Recommendations Grid -->
                    <div class="ws-recommendations-grid" id="recommendationsProductGrid">
                        <!-- Populated dynamically by JS with next-level responsive luxury cards -->
                    </div>
                </div>
            </section>

        </main>
    </div>

    <!-- ═══ Mobile Floating Bottom App Dock ═══ -->
    <nav class="ws-mobile-dock" id="wsMobileDock" aria-label="Mobile Navigation">
        <button class="ws-dock-btn active" id="dockBtnOverview" onclick="switchWsTab('overview')">
            <svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
            <span>Overview</span>
        </button>
        <button class="ws-dock-btn" id="dockBtnOrders" onclick="switchWsTab('orders')">
            <svg viewBox="0 0 24 24"><line x1="16.5" y1="9.4" x2="7.5" y2="4.21"></line><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
            <span>Orders</span>
        </button>
        <button class="ws-dock-btn" id="dockBtnTrending" onclick="switchWsTab('trending'); openWsCatalogCategoryModal();">
            <svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
            <span>Catalog</span>
        </button>
        <button class="ws-dock-btn" id="dockBtnReports" onclick="switchWsTab('reports')">
            <svg viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
            <span>Reports</span>
        </button>
        <button class="ws-dock-btn" id="dockBtnCart" onclick="if(typeof window.openCartDrawer==='function'){window.openCartDrawer();}else if(typeof window.openCart==='function'){window.openCart();}" aria-label="Shopping Cart">
            <div style="position:relative; display:inline-flex;">
                <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                <span class="ws-dock-cart-badge" id="wsDockCartBadge" style="display:none;">0</span>
            </div>
            <span>Cart</span>
        </button>
    </nav>

    <!-- ═══════════════════════════════════════════
         SMART RESELLER CATEGORY & SUB-CATEGORY POPUP MODAL
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="wsCatalogCategoryModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeWsCatalogCategoryModal();">
        <div class="ws-modal-box ws-cat-modal-box" style="max-width: 620px; border-radius: 20px; background: linear-gradient(165deg, #FFFFFF 0%, #FDFBF7 100%); border: 1.5px solid rgba(180, 83, 9, 0.28); box-shadow: 0 20px 60px rgba(0,0,0,0.22), 0 0 0 1px rgba(212, 175, 55, 0.25);">

            <div class="ws-modal-header" style="padding: 14px 18px 12px; border-bottom: 1px solid rgba(180, 83, 9, 0.15); background: linear-gradient(135deg, #FEFBF4 0%, #FAF5E8 100%); border-radius: 18px 18px 0 0; display:flex; align-items:center; justify-content:space-between;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <button id="wsCatModalBackBtn" onclick="renderMainCategoriesInModal()" type="button" style="display:none; background:rgba(180,83,9,0.1); border:1px solid rgba(180,83,9,0.25); color:#92400E; font-size:0.72rem; font-weight:800; padding:4px 8px; border-radius:8px; cursor:pointer;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-right:3px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>Main</button>
                    <div id="wsCatModalIconWrap" style="width:34px; height:34px; border-radius:10px; background:linear-gradient(135deg, #FEF3C7, #FDE68A); border:1.5px solid rgba(217,119,6,0.4); display:flex; align-items:center; justify-content:center; box-shadow:0 3px 8px rgba(217,119,6,0.18);">
                        <svg style="width:17px; height:17px;" viewBox="0 0 24 24" fill="none">
                            <path d="M12 2l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-7z" fill="url(#catModalGoldGrad)" stroke="#B45309" stroke-width="1.2"/>
                            <defs>
                                <linearGradient id="catModalGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                    <stop offset="0%" stop-color="#FDE047"/>
                                    <stop offset="50%" stop-color="#F59E0B"/>
                                    <stop offset="100%" stop-color="#D97706"/>
                                </linearGradient>
                            </defs>
                        </svg>
                    </div>
                    <h3 id="wsCatModalHeaderTitle" style="font-family:var(--ws-font-serif); font-size:1.02rem; font-weight:900; color:#1E1B18; margin:0; letter-spacing:0.2px;">
                        Select Category
                    </h3>
                </div>
                <button class="ws-modal-close-btn" onclick="closeWsCatalogCategoryModal()" aria-label="Close Modal" style="font-size:1.4rem; color:#92400E; width:30px; height:30px; border-radius:50%; background:rgba(180,83,9,0.08); border:none; display:flex; align-items:center; justify-content:center; cursor:pointer;">&times;</button>
            </div>

            <div class="ws-modal-body" style="padding: 14px 18px 18px;">
                <div class="ws-cat-modal-grid" id="wsCatModalDynamicGrid">
                    <!-- Rendered dynamically by JS -->
                </div>
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         SMART EDIT MAIN REGISTERED BILLING ADDRESS MODAL
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="wsEditMainAddressModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeEditMainAddressModal();">
        <div class="ws-modal-box" style="max-width: 560px; max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; border-radius: 18px; background:#FFFFFF; border: 1.5px solid rgba(180, 83, 9, 0.28); box-shadow: 0 20px 60px rgba(0,0,0,0.22);">

            <div class="ws-modal-header" style="padding: 14px 18px; border-bottom: 1px solid rgba(180, 83, 9, 0.15); background: linear-gradient(135deg, #FEFBF4 0%, #FAF5E8 100%); border-radius: 16px 16px 0 0; display:flex; align-items:center; justify-content:space-between; flex-shrink: 0;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <div style="width:34px; height:34px; border-radius:10px; background:linear-gradient(135deg, #FEF3C7, #FDE68A); border:1.5px solid rgba(217,119,6,0.4); display:flex; align-items:center; justify-content:center;">
                        <svg style="width:17px; height:17px;" viewBox="0 0 24 24" fill="none" stroke="#B45309" stroke-width="2.2">
                            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle>
                        </svg>
                    </div>
                    <div>
                        <h3 style="font-family:var(--ws-font-serif); font-size:1.02rem; font-weight:900; color:#1E1B18; margin:0;">
                            Edit Registered Main Address
                        </h3>
                        <div style="font-size:0.70rem; color:var(--ws-text-muted);">GST Invoicing & Primary Business Premises</div>
                    </div>
                </div>
                <button class="ws-modal-close-btn" onclick="closeEditMainAddressModal()" aria-label="Close Modal" style="font-size:1.4rem; color:#92400E; width:30px; height:30px; border-radius:50%; background:rgba(180,83,9,0.08); border:none; display:flex; align-items:center; justify-content:center; cursor:pointer;">&times;</button>
            </div>

            <form onsubmit="handleSaveMainAddressForm(event)" style="display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden; margin: 0;">
                <input type="hidden" id="wsMainEditAddressId" value="">
                <div style="overflow-y: auto; flex: 1; padding: 16px 20px; max-height: calc(90vh - 135px);">
                    <div class="ws-form-grid">

                        <div class="ws-form-group">
                            <label class="ws-label" for="wsMainEditCompName">Business / Company Name <span class="req">*</span></label>
                            <input type="text" id="wsMainEditCompName" class="ws-input" required placeholder="Enter Registered Business Name">
                        </div>

                        <div class="ws-form-group">
                            <label class="ws-label" for="wsMainEditGstNumber">GSTIN (Tax ID)</label>
                            <input type="text" id="wsMainEditGstNumber" class="ws-input" maxlength="15" style="text-transform:uppercase;" placeholder="24AAAAA0000A1Z5">
                        </div>

                        <div class="ws-form-group full">
                            <label class="ws-label" for="wsMainEditAddress">Registered Street Address & Market <span class="req">*</span></label>
                            <textarea id="wsMainEditAddress" class="ws-textarea" required placeholder="Shop No, Building Name, Textile Market, Street, Landmark"></textarea>
                        </div>

                        <div class="ws-form-group">
                            <label class="ws-label" for="wsMainEditCity">City / District <span class="req">*</span></label>
                            <input type="text" id="wsMainEditCity" class="ws-input" required placeholder="e.g. Surat">
                        </div>

                        <div class="ws-form-group">
                            <label class="ws-label" for="wsMainEditState">State / UT <span class="req">*</span></label>
                            <select id="wsMainEditState" class="ws-select" required>
                                <option value="Gujarat">Gujarat (24)</option>
                                <option value="Maharashtra">Maharashtra (27)</option>
                                <option value="Rajasthan">Rajasthan (08)</option>
                                <option value="Delhi">Delhi (07)</option>
                                <option value="Uttar Pradesh">Uttar Pradesh (09)</option>
                                <option value="Madhya Pradesh">Madhya Pradesh (23)</option>
                                <option value="Karnataka">Karnataka (29)</option>
                                <option value="Tamil Nadu">Tamil Nadu (33)</option>
                                <option value="Telangana">Telangana (36)</option>
                                <option value="West Bengal">West Bengal (19)</option>
                                <option value="Other States">Other Indian State / UT</option>
                            </select>
                        </div>

                        <div class="ws-form-group">
                            <label class="ws-label" for="wsMainEditPincode">6-Digit PIN Code <span class="req">*</span></label>
                            <input type="text" id="wsMainEditPincode" class="ws-input" required maxlength="6" pattern="[0-9]{6}" placeholder="395002">
                        </div>

                        <div class="ws-form-group">
                            <label class="ws-label" for="wsMainEditContactPhone">Contact Mobile <span class="req">*</span></label>
                            <input type="tel" id="wsMainEditContactPhone" class="ws-input" required placeholder="10-digit phone">
                        </div>

                    </div>
                </div>

                <div style="display:flex; justify-content:flex-end; align-items:center; gap:10px; padding: 12px 20px; background:#FAF8F4; border-top: 1.5px solid rgba(212,175,55,0.3); border-radius: 0 0 16px 16px; flex-shrink: 0;">
                    <button type="button" class="ws-btn dt-btn-pale" onclick="closeEditMainAddressModal()" style="padding: 0 18px; height: 40px; font-size: 0.85rem;">
                        Cancel
                    </button>
                    <button type="submit" id="wsBtnSaveMainAddress" class="dt-btn-gold" style="display:inline-flex; align-items:center; justify-content:center; gap:8px; height:40px; padding:0 22px; border-radius:8px; font-weight:800; font-size:0.86rem; cursor:pointer;">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#111827" stroke-width="2.2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
                        <span>Save Billing Address</span>
                    </button>
                </div>
            </form>

        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         SMART ADD / EDIT DELIVERY OR WAREHOUSE ADDRESS MODAL
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="wsUserAddressModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeUserAddressModal();">
        <div class="ws-modal-box" style="max-width: 560px; max-height: 90vh; display: flex; flex-direction: column; overflow: hidden; border-radius: 18px; background:#FFFFFF; border: 1.5px solid rgba(180, 83, 9, 0.28); box-shadow: 0 20px 60px rgba(0,0,0,0.22);">

            <div class="ws-modal-header" style="padding: 14px 18px; border-bottom: 1px solid rgba(180, 83, 9, 0.15); background: linear-gradient(135deg, #FEFBF4 0%, #FAF5E8 100%); border-radius: 16px 16px 0 0; display:flex; align-items:center; justify-content:space-between; flex-shrink: 0;">
                <div style="display:flex; align-items:center; gap:10px;">
                    <div style="width:34px; height:34px; border-radius:10px; background:linear-gradient(135deg, #FEF3C7, #FDE68A); border:1.5px solid rgba(217,119,6,0.4); display:flex; align-items:center; justify-content:center;">
                        <svg style="width:17px; height:17px;" viewBox="0 0 24 24" fill="none" stroke="#B45309" stroke-width="2.2">
                            <rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle>
                        </svg>
                    </div>
                    <div>
                        <h3 style="font-family:var(--ws-font-serif); font-size:1.02rem; font-weight:900; color:#1E1B18; margin:0;" id="wsUserAddrModalTitle">
                            Add / Edit Delivery Address
                        </h3>
                        <div style="font-size:0.70rem; color:var(--ws-text-muted);">Warehouse hubs, storefront godowns & dispatch destinations</div>
                    </div>
                </div>
                <button class="ws-modal-close-btn" onclick="closeUserAddressModal()" aria-label="Close Modal" style="font-size:1.4rem; color:#92400E; width:30px; height:30px; border-radius:50%; background:rgba(180,83,9,0.08); border:none; display:flex; align-items:center; justify-content:center; cursor:pointer;">&times;</button>
            </div>

            <form onsubmit="handleSaveUserAddressForm(event)" style="display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden; margin: 0;">
                <input type="hidden" id="wsUserAddrId" value="">
                <div style="overflow-y: auto; flex: 1; padding: 16px 20px; max-height: calc(90vh - 135px);">
                    <div class="ws-form-grid">

                        <div class="ws-form-group">
                            <label class="ws-label" for="wsUserAddrType">Address Classification <span class="req">*</span></label>
                            <select id="wsUserAddrType" class="ws-select" required>
                                <option value="shipping">Delivery Destination / Secondary Shop</option>
                                <option value="warehouse">Warehouse / Godown Transport Hub</option>
                            </select>
                        </div>

                        <div class="ws-form-group">
                            <label class="ws-label" for="wsUserAddrRecipient">Destination / Hub Name <span class="req">*</span></label>
                            <input type="text" id="wsUserAddrRecipient" class="ws-input" required placeholder="e.g. Surat Hub or Storefront Delivery">
                        </div>

                        <div class="ws-form-group">
                            <label class="ws-label" for="wsUserAddrPhone">Receiver / Gate Phone <span class="req">*</span></label>
                            <input type="tel" id="wsUserAddrPhone" class="ws-input" required placeholder="10-digit mobile number">
                        </div>

                        <div class="ws-form-group full">
                            <label class="ws-label" for="wsUserAddrLine1">Detailed Street Address & Market <span class="req">*</span></label>
                            <textarea id="wsUserAddrLine1" class="ws-textarea" required placeholder="Gate No, Plot No, Transport Nagar, Street, Landmark"></textarea>
                        </div>

                        <div class="ws-form-group full">
                            <label class="ws-label" for="wsUserAddrLine2">Preferred Transporter / Logistics Note</label>
                            <input type="text" id="wsUserAddrLine2" class="ws-input" placeholder="e.g. DTDC, Surat Ring Road Transporter, BlueDart Hub">
                        </div>

                        <div class="ws-form-group">
                            <label class="ws-label" for="wsUserAddrCity">City / District <span class="req">*</span></label>
                            <input type="text" id="wsUserAddrCity" class="ws-input" required placeholder="e.g. Surat">
                        </div>

                        <div class="ws-form-group">
                            <label class="ws-label" for="wsUserAddrState">State / UT <span class="req">*</span></label>
                            <select id="wsUserAddrState" class="ws-select" required>
                                <option value="Gujarat">Gujarat (24)</option>
                                <option value="Maharashtra">Maharashtra (27)</option>
                                <option value="Rajasthan">Rajasthan (08)</option>
                                <option value="Delhi">Delhi (07)</option>
                                <option value="Uttar Pradesh">Uttar Pradesh (09)</option>
                                <option value="Madhya Pradesh">Madhya Pradesh (23)</option>
                                <option value="Karnataka">Karnataka (29)</option>
                                <option value="Tamil Nadu">Tamil Nadu (33)</option>
                                <option value="Telangana">Telangana (36)</option>
                                <option value="West Bengal">West Bengal (19)</option>
                                <option value="Other States">Other Indian State / UT</option>
                            </select>
                        </div>

                        <div class="ws-form-group">
                            <label class="ws-label" for="wsUserAddrPincode">6-Digit PIN Code <span class="req">*</span></label>
                            <input type="text" id="wsUserAddrPincode" class="ws-input" required maxlength="6" pattern="[0-9]{6}" placeholder="395002">
                        </div>

                        <div class="ws-form-group full" style="display:flex; align-items:center; gap:8px; margin-top:4px;">
                            <label style="display:inline-flex; align-items:center; gap:8px; cursor:pointer; margin:0; font-size:0.84rem; font-weight:700; color:var(--ws-text-main);">
                                <input type="checkbox" id="wsUserAddrIsDefault" style="width:16px; height:16px; accent-color:var(--ws-gold-primary); cursor:pointer;">
                                <span>Set as Default Shipping Destination</span>
                            </label>
                        </div>

                    </div>
                </div>

                <div style="display:flex; justify-content:flex-end; align-items:center; gap:10px; padding: 12px 20px; background:#FAF8F4; border-top: 1.5px solid rgba(212,175,55,0.3); border-radius: 0 0 16px 16px; flex-shrink: 0;">
                    <button type="button" class="ws-btn dt-btn-pale" onclick="closeUserAddressModal()" style="padding: 0 18px; height: 40px; font-size: 0.85rem;">
                        Cancel
                    </button>
                    <button type="submit" id="wsBtnSaveUserAddrModal" class="dt-btn-gold" style="display:inline-flex; align-items:center; justify-content:center; gap:8px; height:40px; padding:0 22px; border-radius:8px; font-weight:800; font-size:0.86rem; cursor:pointer;">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#111827" stroke-width="2.2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
                        <span>Save Address</span>
                    </button>
                </div>
            </form>

        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL 1: FULL ORDER DETAILS MODAL
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="wsOrderDetailsModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeOrderDetailsModal();">
        <div class="ws-modal-box" style="max-width: 620px;">
            <div class="ws-modal-header">
                <h3 class="ws-modal-title">
                    <svg style="width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:2.2;" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                    <span id="modalOrderTitle">Reseller Order Details</span>
                </h3>
                <button class="ws-modal-close-btn" onclick="closeOrderDetailsModal()" aria-label="Close Modal">&times;</button>
            </div>
            <div class="ws-modal-body" id="modalOrderBody">
                <!-- Injected dynamically by JS -->
            </div>
            <div class="ws-modal-footer" id="modalOrderFooter">
                <!-- Action buttons placed cleanly here so they are NEVER cut off -->
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL 2: PRINTABLE GST B2B TAX INVOICE
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="wsBillInvoiceModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeBillInvoiceModal();">
        <div class="ws-modal-box" style="max-width: 820px; padding: 0; background: #FFFFFF; border-radius: 14px; overflow: hidden; border: 1.5px solid rgba(138, 104, 31, 0.35);">
            <div class="ws-modal-header" style="padding: 12px 18px; background: #FAF8F4; border-bottom: 1px solid #E5E7EB; display: flex; align-items: center; justify-content: space-between;">
                <div style="display: flex; align-items: center; gap: 8px;">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#8A681F" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                    <h3 class="ws-modal-title" style="margin: 0; font-size: 0.95rem; font-weight: 800; color: #1F2937;">
                        <span>GST B2B Tax Invoice</span>
                    </h3>
                </div>
                <div style="display:flex; gap:10px; align-items:center;">
                    <button class="ws-btn ws-btn-primary ws-btn-sm" onclick="downloadCurrentInvoicePdf()" style="display:inline-flex; align-items:center; gap:6px; font-weight:700; padding:6px 14px; font-size:0.76rem;">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                        <span>Download PDF</span>
                    </button>
                    <button class="ws-btn ws-btn-secondary ws-btn-sm" onclick="printInvoiceSheet()" style="display:inline-flex; align-items:center; gap:6px; font-weight:700; padding:6px 14px; font-size:0.76rem;">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>
                        <span>Print A4</span>
                    </button>
                    <button class="ws-modal-close-btn" onclick="closeBillInvoiceModal()" aria-label="Close Modal" style="font-size: 1.4rem; color: #6B7280; width: 28px; height: 28px;">&times;</button>
                </div>
            </div>

            <div class="ws-tax-invoice-wrapper">
                <div class="ws-tax-invoice-container" id="invoicePrintArea">
                    <!-- Title Header -->
                    <div class="ws-ti-title-header">Tax Invoice</div>

                    <?php
                        require_once __DIR__ . '/includes/seller_identity.php';
                        $dtSeller = dt_seller_identity();
                    ?>
                    <!-- Top Seller Box: DT Brand's Logo, Address, Contact & Email -->
                    <div class="ws-ti-top-seller-box">
                        <div class="ws-ti-seller-brand">
                            <!-- DT Brand's Monogram Logo Emblem -->
                            <div style="display:flex; align-items:center; gap:8px;">
                                <svg viewBox="0 0 155 48" style="height:42px; width:auto;">
                                    <defs>
                                        <linearGradient id="dtBrandGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                            <stop offset="0%" stop-color="#8A681F"/>
                                            <stop offset="50%" stop-color="#B45309"/>
                                            <stop offset="100%" stop-color="#78350F"/>
                                        </linearGradient>
                                    </defs>
                                    <rect x="4" y="6" width="32" height="36" rx="5" stroke="url(#dtBrandGoldGrad)" stroke-width="2.6" fill="none"/>
                                    <text x="20" y="30" text-anchor="middle" font-family="'Cinzel', serif, Georgia" font-size="14" font-weight="900" fill="#B45309">DT</text>
                                    <text x="44" y="25" font-family="'Cinzel', serif, Georgia" font-size="16" font-weight="900" fill="#1E1B18" letter-spacing="0.6">DT Brand's</text>
                                    <text x="44" y="37" font-family="sans-serif" font-size="6.5" font-weight="700" fill="#8A681F" letter-spacing="1.1">JAI HANUMAN TEX</text>
                                </svg>
                            </div>
                            <div class="ws-ti-seller-info">
                                <h3><?= htmlspecialchars($dtSeller['name'], ENT_QUOTES, 'UTF-8') ?></h3>
                                <p>
                                    <?= nl2br(htmlspecialchars($dtSeller['address'], ENT_QUOTES, 'UTF-8')) ?><br>
                                    Phone: <strong><?= htmlspecialchars($dtSeller['phone'], ENT_QUOTES, 'UTF-8') ?></strong><br>
                                    State: <strong><?= htmlspecialchars($dtSeller['state'], ENT_QUOTES, 'UTF-8') ?></strong>
                                    <?php if ($dtSeller['gstin'] !== ''): ?><br>GSTIN: <strong><?= htmlspecialchars($dtSeller['gstin'], ENT_QUOTES, 'UTF-8') ?></strong><?php endif; ?>
                                </p>
                            </div>
                        </div>
                        <div class="ws-ti-seller-meta">
                            <?php if ($dtSeller['email'] !== ''): ?>Email: <strong><?= htmlspecialchars($dtSeller['email'], ENT_QUOTES, 'UTF-8') ?></strong><?php endif; ?>
                        </div>
                    </div>

                    <!-- 2-Column Grid for Bill To & Invoice Details -->
                    <div class="ws-ti-grid-2col">
                        <!-- Left: Bill To -->
                        <div class="ws-ti-cell-billto">
                            <div class="ws-ti-cell-header">Bill To:</div>
                            <div id="invBillToBody" style="line-height:1.42;">
                                <strong id="invBuyerName"><?= htmlspecialchars($currentUser['name'] ?? 'Buyer Partner') ?></strong><br>
                                <span id="invBuyerCompany"><?= htmlspecialchars($currentUser['company_name'] ?? 'Buyer Enterprise') ?></span><br>
                                <span id="invBuyerAddress"><?= htmlspecialchars($currentUser['address'] ?? 'Primary Business Address') ?></span><br>
                                City: <span id="invBuyerCity"><?= htmlspecialchars($currentUser['city'] ?? 'Surat') ?></span><br>
                                States : <span id="invBuyerState"><?= htmlspecialchars($currentUser['state'] ?? 'Gujarat') ?></span><br>
                                PIN code: <span id="invBuyerPin"><?= htmlspecialchars($currentUser['pincode'] ?? '395002') ?></span><br>
                                M/n :- <span id="invBuyerAltPhone"><?= htmlspecialchars($currentUser['phone'] ?? '917046363528') ?></span><br>
                                Contact No: <strong id="invBuyerPhone"><?= htmlspecialchars($activeUserPhone ?: '917046363528') ?></strong> &nbsp;&nbsp;&nbsp; GSTIN Number: <strong id="invBuyerGst"><?= !empty($activeUserGstin) ? htmlspecialchars($activeUserGstin) : 'Unregistered / Exempt' ?></strong><br>
                                State: <strong id="invBuyerStateCode"><?= htmlspecialchars($activeUserState ?: '24-Gujarat') ?></strong>
                            </div>
                        </div>

                        <!-- Right: Invoice Details -->
                        <div class="ws-ti-cell-invmeta">
                            <div class="ws-ti-cell-header">Invoice Details:</div>
                            <div style="line-height:1.5;">
                                No: <strong id="invNum">-</strong><br>
                                Date: <strong id="invDate"><?= date('d-m-Y') ?></strong><br>
                                Place of Supply: <strong id="invPlaceOfSupply"><?= htmlspecialchars($activeUserState ?: '24-Gujarat') ?></strong>
                            </div>
                        </div>
                    </div>

                    <!-- Ship To Box -->
                    <div class="ws-ti-shipto-box">
                        <div class="ws-ti-cell-header">Ship To:</div>
                        <div id="invShipToBody" style="line-height:1.4;">
                            <strong id="invShipCompany"><?= htmlspecialchars($currentUser['company_name'] ?? 'Buyer Enterprise') ?></strong><br>
                            <span id="invShipAddress"><?= htmlspecialchars($currentUser['address'] ?? 'Standard Surface Transport Hub') ?></span><br>
                            <span id="invShipCityPin"><?= htmlspecialchars(($currentUser['city'] ?? 'Surat') . ' - ' . ($currentUser['pincode'] ?? '395002')) ?></span><br>
                            Number : <span id="invShipPhone"><?= htmlspecialchars($currentUser['phone'] ?? '917046363528') ?></span>
                        </div>
                    </div>

                    <!-- Items Table -->
                    <table class="ws-ti-items-table">
                        <thead>
                            <tr>
                                <th style="width:30px; text-align:center;">#</th>
                                <th style="text-align:left;">Item Name</th>
                                <th style="width:75px; text-align:center;">HSN/ SAC</th>
                                <th style="width:65px; text-align:right;">Quantity</th>
                                <th style="width:85px; text-align:right;">Price/ Unit (₹)</th>
                                <th style="width:105px; text-align:right;">GST(₹)</th>
                                <th style="width:100px; text-align:right;">Amount(₹)</th>
                            </tr>
                        </thead>
                        <tbody id="invItemsTbody">
                            <!-- Injected dynamically by JS -->
                        </tbody>
                        <tfoot>
                            <tr class="ws-ti-total-row">
                                <td colspan="2" style="font-weight:800; text-align:left; padding-left:12px;">Total</td>
                                <td></td>
                                <td style="text-align:right; font-weight:800;" id="invTableTotalQty">-</td>
                                <td></td>
                                <td style="text-align:right; font-weight:800;" id="invTableTotalGst">-</td>
                                <td style="text-align:right; font-weight:800;" id="invTableTotalAmount">-</td>
                            </tr>
                        </tfoot>
                    </table>

                    <!-- Bottom Split: Tax Summary on Left, Calculation on Right -->
                    <div class="ws-ti-bottom-split">
                        <!-- Left Column: Tax Summary -->
                        <div class="ws-ti-tax-summary-col">
                            <div class="ws-ti-tax-summary-title">Tax Summary:</div>
                            <table class="ws-ti-tax-subtable">
                                <thead>
                                    <tr>
                                        <th rowspan="2" style="text-align:left; vertical-align:middle;">HSN/ SAC</th>
                                        <th rowspan="2" style="text-align:right; vertical-align:middle;">Taxable Amount (₹)</th>
                                        <th colspan="2" style="text-align:center;" id="invTaxTypeHeader">IGST</th>
                                        <th rowspan="2" style="text-align:right; vertical-align:middle;">Total Tax(₹)</th>
                                    </tr>
                                    <tr>
                                        <th style="font-size:9px;">Rate (%)</th>
                                        <th style="font-size:9px;">Amt (₹)</th>
                                    </tr>
                                </thead>
                                <tbody id="invTaxSummaryTbody">
                                    <!-- Injected dynamically -->
                                </tbody>
                                <tfoot>
                                    <tr style="font-weight:800; background:#FAFAFA;">
                                        <td style="text-align:left;">TOTAL</td>
                                        <td style="text-align:right;" id="invTaxableTotalVal">29,845.00</td>
                                        <td></td>
                                        <td style="text-align:right;" id="invTaxIgstAmt">1,492.25</td>
                                        <td style="text-align:right;" id="invTaxGrandTotal">1,492.25</td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>

                        <!-- Right Column: Net Calculation & Amount In Words -->
                        <div class="ws-ti-net-calc-col">
                            <div class="ws-ti-calc-row">
                                <span>Sub Total</span>
                                <span>: <strong id="invSubTotalRight">-</strong></span>
                            </div>
                            <div class="ws-ti-calc-row" style="background:#FAFAFA; font-weight:800;">
                                <span>Total</span>
                                <span>: <strong id="invTotalRight">-</strong></span>
                            </div>
                            <div class="ws-ti-words-box">
                                <div style="font-weight:700; color:#374151; font-size:10px;">Invoice Amount In Words :</div>
                                <div id="invAmountInWords" style="font-weight:600; color:#111827; margin-top:2px; font-size:10px;">
                                    -
                                </div>
                            </div>
                            <div class="ws-ti-calc-row">
                                <span>Received</span>
                                <span>: <span id="invReceived">₹ 0.00</span></span>
                            </div>
                            <div class="ws-ti-calc-row" style="border-bottom:none; font-weight:800;">
                                <span>Balance</span>
                                <span>: <strong id="invBalance">-</strong></span>
                            </div>
                        </div>
                    </div>

                    <!-- Terms And Conditions -->
                    <div class="ws-ti-terms-row">
                        <strong>Terms And Conditions:</strong>
                        <div style="color:#4B5563; margin-top:2px;">Thank you for doing business with us.</div>
                    </div>

                    <!-- Footer: Authorized Signature Box -->
                    <div class="ws-ti-footer-sign-row" style="display:flex; justify-content:flex-end; padding:10px 14px 12px;">
                        <div class="ws-ti-sign-box">
                            <div style="font-weight:800; font-size:11px; margin-bottom:8px;">For <?= htmlspecialchars($dtSeller['name'], ENT_QUOTES, 'UTF-8') ?>:</div>
                            <!-- Vector Signature Emblem -->
                            <div style="height:32px; display:flex; align-items:center; justify-content:center;">
                                <svg viewBox="0 0 100 35" style="width:78px; height:28px;">
                                    <path d="M5 25 Q 20 5, 35 22 T 60 12 Q 75 30, 95 15" stroke="#1E293B" stroke-width="1.8" fill="none" stroke-linecap="round"/>
                                    <path d="M22 28 Q 50 32, 85 24" stroke="#1E293B" stroke-width="1.2" fill="none"/>
                                </svg>
                            </div>
                            <div style="font-size:10px; color:#4B5563; margin-top:4px; border-top:1px dashed #9CA3AF; padding-top:2px;">Authorized Signatory</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL 2.5: FORMAL PRINTABLE RESELLER PROCUREMENT AUDIT REPORT
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="wsPrintableAuditReportModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closePrintableAuditReportModal();">
        <div class="ws-modal-box" style="max-width: 820px;">
            <div class="ws-modal-header">
                <h3 class="ws-modal-title">
                    <span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-2px; margin-right:4px;"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>Reseller B2B Sales & Procurement Audit Statement</span>
                </h3>
                <div style="display:flex; gap:8px; align-items:center;">
                    <button class="ws-btn ws-btn-primary ws-btn-sm" onclick="downloadAuditReportPdf()" style="display:inline-flex; align-items:center; gap:6px;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg><span>Download PDF</span>
                    </button>
                    <button class="ws-btn ws-btn-secondary ws-btn-sm" onclick="printAuditReportClean()">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-2px; margin-right:4px;"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>Print Statement
                    </button>
                    <button class="ws-modal-close-btn" onclick="closePrintableAuditReportModal()" aria-label="Close Modal">&times;</button>
                </div>
            </div>
            <div class="ws-modal-body">
                <div class="ws-invoice-sheet" id="wsPrintableAuditSheet">
                    <div class="ws-inv-header">
                        <div class="ws-inv-brand">
                            <h2>DT BRAND'S B2B</h2>
                            <p><strong>DT Brand's Reseller Procurement & Logistics Ledger</strong><br>
                            Surat Silk Cluster, Ring Road, Surat, Gujarat - 395002<br>
                            GSTIN: 24AABCK4820P1Z8 | Input Tax Credit (ITC) Reconciled</p>
                        </div>
                        <div class="ws-inv-meta">
                            <p><strong>PROCUREMENT AUDIT</strong></p>
                            <p>Fiscal Cycle: <strong>FY 2026-27</strong></p>
                            <p>Tax Compliance: <span style="color:#10B981; font-weight:700;">100% GSTR-1 Verified</span></p>
                        </div>
                    </div>

                    <div style="background:#FAF8F4; border:1px solid var(--ws-border); border-radius:8px; padding:12px; margin-bottom:14px; font-size:0.80rem;" id="auditReportBuyerInfo">
                        <!-- Populated by JS -->
                    </div>

                    <div class="ws-inv-items-table-wrap">
                        <table class="ws-inv-table">
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Consignment ID</th>
                                    <th>Date</th>
                                    <th>HSN</th>
                                    <th>Product Details</th>
                                    <th>Qty</th>
                                    <th>Taxable Base</th>
                                    <th>GST (5%)</th>
                                    <th>Net Total</th>
                                    <th>Payment Instrument</th>
                                </tr>
                            </thead>
                            <tbody id="auditReportTbody">
                                <!-- Populated dynamically by JS -->
                            </tbody>
                        </table>
                    </div>

                    <div class="ws-inv-totals-box">
                        <div class="ws-inv-tot-row">
                            <span>Total Procured Units:</span>
                            <strong id="auditTotalQty"><?= $totalUnits > 0 ? ($totalUnits . ' Pcs') : '0 Pcs' ?></strong>
                        </div>
                        <div class="ws-inv-tot-row">
                            <span>Total Taxable Base:</span>
                            <strong id="auditTotalSub">₹<?= number_format(round($lifetimeSpend * 0.95)) ?></strong>
                        </div>
                        <div class="ws-inv-tot-row">
                            <span>Total GST ITC (5%):</span>
                            <strong id="auditTotalTax" style="color:#10B981;">₹<?= number_format($gstInputCredit) ?></strong>
                        </div>
                        <div class="ws-inv-tot-row grand">
                            <span>Total Settled Procurement:</span>
                            <span id="auditTotalGrand">₹<?= number_format($lifetimeSpend) ?></span>
                        </div>
                    </div>

                    <div class="ws-inv-footer-note">
                        <div>
                            <p>Certified B2B reseller statement generated for statutory tax filing & ledger accounting.</p>
                            <p>All textiles dispatched comply with Surat Silk Weaver Guild certified standards.</p>
                        </div>
                        <div style="text-align:center;">
                            <div style="width:120px; border-bottom:1.5px solid var(--ws-gold-primary); margin-bottom:4px;"></div>
                            <strong>Chief Logistics Officer</strong><br>
                            DT Brand's B2B Hub
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL 2.7: FULL B2B RESELLER GOLD WALLET & PASSBOOK
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="wsFullWalletModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeFullWalletModal();">
        <div class="ws-modal-box" style="max-width: 640px;">
            <div class="ws-modal-header">
                <div style="display:flex; align-items:center; gap:8px;">
                    <button class="ws-modal-close-btn" onclick="closeFullWalletModal()" aria-label="Back" title="Back" style="width:30px; height:30px;">
                        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
                    </button>
                    <h3 class="ws-modal-title" style="margin:0; font-size:0.95rem;">
                        <span>Gold Wallet & Passbook</span>
                    </h3>
                </div>
                <button class="ws-modal-close-btn" onclick="closeFullWalletModal()" aria-label="Close Modal" style="width:30px; height:30px;">&times;</button>
            </div>
            <div class="ws-modal-body">
                <!-- Dual Balance Cards Grid -->
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:14px;">
                    <!-- Available Balance Card -->
                    <div class="ws-full-wallet-card">
                        <div class="ws-full-card-top">
                            <div class="ws-full-card-badge">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"></path><path d="M15 10h5a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2v0a2 2 0 0 1 2-2z"></path><circle cx="18" cy="12" r="1"></circle></svg>
                                <span>Available Balance</span>
                            </div>
                            <span class="ws-full-card-pill">Active</span>
                        </div>
                        <div class="ws-full-card-val" id="fullModalWalletBal">₹<?= number_format($availableBalance) ?></div>
                    </div>

                    <!-- Silk Reward Coins Card -->
                    <div class="ws-full-wallet-card coin">
                        <div class="ws-full-card-top">
                            <div class="ws-full-card-badge coin">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none"><circle cx="12" cy="12" r="9" fill="#F59E0B" stroke="#D97706" stroke-width="1.2"></circle><circle cx="12" cy="12" r="6.5" stroke="#FFFFFF" stroke-dasharray="2 1" stroke-width="0.8"></circle><path d="M10 8h4M10 11h3.5M10 8v8M12.5 11c1.4 0 1.8 1 1.8 1.8s-.4 1.8-1.8 1.8h-2.5" stroke="#78350F" stroke-width="1.3" stroke-linecap="round"></path></svg>
                                <span>Silk Coins</span>
                            </div>
                            <span class="ws-full-card-pill coin">50 Coins = ₹1</span>
                        </div>
                        <div class="ws-full-card-val gold" id="fullModalCoinsBal"><?= number_format($totalCoins) ?> Coins</div>
                        <div class="ws-full-card-sub">Worth <strong>₹<?= number_format((int)floor($totalCoins / 50)) ?></strong> Cash Discount</div>
                    </div>
                </div>

                <!-- Passbook / Statement Table -->
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <h4 style="font-size:0.86rem; font-weight:800; color:var(--ws-text-main); margin:0; font-family:var(--ws-font-serif); display:flex; align-items:center; gap:6px;">
                        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="var(--ws-gold-primary)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                        <span>Recent Passbook Transactions</span>
                    </h4>
                </div>
                <div id="wsFullWalletTxnList" style="border:1.5px solid var(--ws-border); border-radius:10px; overflow:hidden; background:#FFFFFF; box-shadow:0 2px 8px rgba(0,0,0,0.03);">
                    <?php if (empty($b2bOrders)): ?>
                        <div style="text-align:center; padding:24px 12px; font-size:0.82rem; color:var(--ws-text-muted);">
                            No wallet ledger deductions recorded yet. Available balance: ₹<?= number_format($availableBalance) ?>.
                        </div>
                    <?php else: ?>
                        <?php foreach (array_slice($b2bOrders, 0, 4) as $ord): ?>
                            <div class="ws-txn-row">
                                <div class="ws-txn-icon-wrap red">
                                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="19" x2="12" y2="5"></line><polyline points="5 12 12 5 19 12"></polyline></svg>
                                </div>
                                <div class="ws-txn-info">
                                    <strong>Order Deduction #<?= htmlspecialchars($ord['id']) ?></strong>
                                    <span><?= htmlspecialchars($ord['date']) ?> • <?= htmlspecialchars($ord['qty']) ?> Pcs <?= htmlspecialchars($ord['productName']) ?></span>
                                </div>
                                <div class="ws-txn-amt">
                                    <strong style="color:#DC2626;">-₹<?= number_format($ord['total']) ?></strong>
                                    <span class="ws-txn-badge red"><?= htmlspecialchars($ord['payment'] ?? 'Debited') ?></span>
                                </div>
                            </div>
                        <?php endforeach; ?>
                    <?php endif; ?>
                </div>
            </div>
            <div class="ws-modal-footer" style="display:grid; grid-template-columns:1fr 1fr; gap:10px; padding:12px 16px; background:#FFFFFF; border-top:1.5px solid var(--ws-border);">
                <!-- Button 1: Download Statement -->
                <button class="ws-btn ws-btn-primary" style="height:42px; justify-content:center; font-size:0.78rem; font-weight:800; padding:0 10px;" onclick="downloadWalletStatement()">
                    <svg class="ws-anim-dl-icon" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:6px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                    <span>Download Statement</span>
                </button>

                <!-- Button 2: Withdraw Balance -->
                <button class="ws-btn ws-btn-secondary" style="height:42px; justify-content:center; font-size:0.78rem; font-weight:800; padding:0 10px; border:1.5px solid rgba(197, 168, 89, 0.6); color:var(--ws-gold-primary); background:linear-gradient(135deg, #FFFFFF 0%, #FEF3C7 100%);" onclick="requestWalletWithdrawal()">
                    <svg class="ws-anim-withdraw-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:6px;"><rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="M12 9v6M9 12h6"></path><path d="M16 8l3-3M19 8V5h-3"></path></svg>
                    <span>Withdraw Balance</span>
                </button>
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL 2.75: VIP TIER ROADMAP & BENEFITS
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="wsVipTierModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeVipTierModal();">
        <div class="ws-modal-box" style="max-width: 540px;">
            <div class="ws-modal-header">
                <div style="display:flex; align-items:center; gap:6px;">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z" fill="#D4AF37" stroke="#92400E" stroke-width="1.2" stroke-linejoin="round"></path><circle cx="12" cy="3" r="1.5" fill="#F59E0B"></circle><circle cx="4" cy="4" r="1.2" fill="#F59E0B"></circle><circle cx="20" cy="4" r="1.2" fill="#F59E0B"></circle></svg>
                    <h3 class="ws-modal-title" style="margin:0; font-size:0.92rem; font-weight:800;">
                        <span>VIP Account Tier Roadmap</span>
                    </h3>
                </div>
                <button class="ws-modal-close-btn" onclick="closeVipTierModal()" aria-label="Close Modal" style="width:28px; height:28px;">&times;</button>
            </div>
            <div class="ws-modal-body" style="padding:14px 16px;">
                <!-- Current Active Tier Card -->
                <div style="background:linear-gradient(135deg, #FFFFFF 0%, #FEFAF0 100%); border:1.5px solid rgba(212,175,55,0.55); border-radius:12px; padding:12px 14px; margin-bottom:12px; box-shadow:0 4px 14px rgba(180,140,40,0.08);">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                        <span style="font-size:0.65rem; font-weight:800; text-transform:uppercase; color:#8A681F; letter-spacing:0.5px;">Current Active Tier</span>
                        <span class="ws-txn-badge green" id="vipTierOrdersBadge" style="font-size:0.58rem; font-weight:800;"><?= $totalOrders ?> / 50 Orders Completed</span>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
                        <svg viewBox="0 0 24 24" width="22" height="22" fill="none"><circle cx="12" cy="12" r="9" fill="#10B981" fill-opacity="0.15" stroke="#10B981" stroke-width="1.5"></circle><path d="M9 12l2 2 4-4" stroke="#10B981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>
                        <div id="vipTierActiveTitle" style="font-size:1.15rem; font-weight:900; color:#16130F; letter-spacing:0.2px;">
                            <?= htmlspecialchars($tierName) ?>
                        </div>
                    </div>
                    <div id="vipTierProgressMsg" style="font-size:0.72rem; color:#57534E; margin-bottom:8px; line-height:1.3;">
                        <?php if ($tierRemaining > 0): ?>
                        Complete <strong><?= $tierRemaining ?> more <?= $tierRemaining === 1 ? 'order' : 'orders' ?></strong> to automatically unlock <strong>Tier 2: Silver</strong> with an extra margin rebate!
                        <?php else: ?>
                        Unlocked <strong>Tier 2: Silver</strong> benefits with extra reseller margin rebate!
                        <?php endif; ?>
                    </div>
                    <!-- Progress Bar -->
                    <div style="height:6px; background:#F1ECE1; border-radius:4px; overflow:hidden;">
                        <div id="vipTierProgressBar" style="height:100%; width:<?= min(100, round(($totalOrders / 50) * 100)) ?>%; background:linear-gradient(90deg, #10B981, #059669); border-radius:4px;"></div>
                    </div>
                </div>

                <!-- 5-Tier Level Cards List with Real Vector SVGs -->
                <div style="display:flex; flex-direction:column; gap:8px;">
                    <!-- Tier 1: Non VIP -->
                    <div class="ws-tier-card active">
                        <div class="ws-tier-card-left">
                            <div class="ws-tier-icon-wrap green">
                                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#15803D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                            </div>
                            <div class="ws-tier-info">
                                <strong>Tier 1: Non-VIP (1 to 50 Orders)</strong>
                            </div>
                        </div>
                        <span class="ws-tier-badge active">ACTIVE</span>
                    </div>

                    <!-- Tier 2: Silver (50 to 250 Orders) -->
                    <div class="ws-tier-card">
                        <div class="ws-tier-card-left">
                            <div class="ws-tier-icon-wrap silver">
                                <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><circle cx="12" cy="12" r="9" fill="#94A3B8" fill-opacity="0.2" stroke="#64748B" stroke-width="1.5"></circle><polygon points="12 6 13.8 9.6 17.8 10.2 14.9 13 15.6 17 12 15.1 8.4 17 9.1 13 6.2 10.2 10.2 9.6" fill="#64748B"></polygon></svg>
                            </div>
                            <div class="ws-tier-info">
                                <strong>Tier 2: Silver (50 to 250 Orders)</strong>
                            </div>
                        </div>
                        <span class="ws-tier-badge silver">50–250 ORDERS</span>
                    </div>

                    <!-- Tier 3: Gold (250 to 450 Orders) -->
                    <div class="ws-tier-card">
                        <div class="ws-tier-card-left">
                            <div class="ws-tier-icon-wrap gold">
                                <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><circle cx="12" cy="12" r="9" fill="#F59E0B" fill-opacity="0.2" stroke="#D97706" stroke-width="1.5"></circle><path d="M7 15l2-6 3 3 3-3 2 6H7z" fill="#D97706"></path><circle cx="12" cy="7" r="1.5" fill="#B45309"></circle></svg>
                            </div>
                            <div class="ws-tier-info">
                                <strong>Tier 3: Gold (250 to 450 Orders)</strong>
                            </div>
                        </div>
                        <span class="ws-tier-badge gold">250–450 ORDERS</span>
                    </div>

                    <!-- Tier 4: Diamond (450 to 800 Orders) -->
                    <div class="ws-tier-card">
                        <div class="ws-tier-card-left">
                            <div class="ws-tier-icon-wrap diamond">
                                <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><polygon points="6 3 18 3 22 9 12 22 2 9" stroke="#0284C7" stroke-width="1.5" fill="#38BDF8" fill-opacity="0.3"></polygon><line x1="2" y1="9" x2="22" y2="9" stroke="#0284C7" stroke-width="1.2"></line><line x1="12" y1="22" x2="6" y2="9" stroke="#0284C7" stroke-width="1.2"></line><line x1="12" y1="22" x2="18" y2="9" stroke="#0284C7" stroke-width="1.2"></line></svg>
                            </div>
                            <div class="ws-tier-info">
                                <strong>Tier 4: Diamond (450 to 800 Orders)</strong>
                            </div>
                        </div>
                        <span class="ws-tier-badge diamond">450–800 ORDERS</span>
                    </div>

                    <!-- Tier 5: Platinum Smart (800+ Orders) -->
                    <div class="ws-tier-card" style="background:linear-gradient(135deg, #FFFDF7 0%, #FDF7E7 100%); border-color:rgba(212,175,55,0.6);">
                        <div class="ws-tier-card-left">
                            <div class="ws-tier-icon-wrap platinum">
                                <svg viewBox="0 0 24 24" width="18" height="18" fill="none"><polygon points="12 2 2 9 12 22 22 9" stroke="#D4AF37" stroke-width="1.5" fill="#F59E0B" fill-opacity="0.3"></polygon><line x1="2" y1="9" x2="22" y2="9" stroke="#D4AF37" stroke-width="1.2"></line><line x1="12" y1="22" x2="12" y2="22" stroke="#D4AF37" stroke-width="1.2"></line></svg>
                            </div>
                            <div class="ws-tier-info">
                                <strong style="color:#8A681F;">Tier 5: Platinum Smart (800+ Orders)</strong>
                            </div>
                        </div>
                        <span class="ws-tier-badge platinum">TOP TIER (800+)</span>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL 2.8: RESELLER WALLET TOP-UP & RECHARGE
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="wsWalletTopupModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeWalletTopupModal();">
        <div class="ws-modal-box" style="max-width: 480px;">
            <div class="ws-modal-header">
                <h3 class="ws-modal-title">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--ws-gold-primary)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:6px;"><rect x="2" y="5" width="20" height="14" rx="3"></rect><line x1="2" y1="10" x2="22" y2="10"></line></svg>
                    <span>Top-Up B2B Prepaid Wallet</span>
                </h3>
                <button class="ws-modal-close-btn" onclick="closeWalletTopupModal()" aria-label="Close Modal">&times;</button>
            </div>
            <div class="ws-modal-body">
                <div style="background:#FAF8F4; border:1.5px solid var(--ws-gold-border); border-radius:10px; padding:14px; margin-bottom:16px;">
                    <div style="font-size:0.72rem; color:var(--ws-text-muted); text-transform:uppercase; font-weight:700;">Current Available Cash Balance</div>
                    <div style="font-size:1.35rem; font-weight:900; color:var(--ws-gold-primary); font-family:var(--ws-font-serif); margin-top:2px;" id="modalCurrentWalletBal">₹<?= number_format($walletCashBalance) ?></div>
                </div>

                <label class="ws-label">Select Instant Top-Up Amount</label>
                <div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:8px; margin-bottom:14px;">
                    <button type="button" class="ws-btn ws-btn-secondary" onclick="setTopupAmount(25000, this)">+ ₹25,000</button>
                    <button type="button" class="ws-btn ws-btn-secondary active" onclick="setTopupAmount(50000, this)">+ ₹50,000 (Popular)</button>
                    <button type="button" class="ws-btn ws-btn-secondary" onclick="setTopupAmount(100000, this)">+ ₹1,00,000</button>
                    <button type="button" class="ws-btn ws-btn-secondary" onclick="setTopupAmount(250000, this)">+ ₹2,50,000</button>
                </div>

                <div class="ws-form-group">
                    <label class="ws-label" for="wsTopupAmountInput">Or Enter Custom Amount (₹) <span class="req">*</span></label>
                    <input type="number" id="wsTopupAmountInput" class="ws-input" value="50000" min="5000" step="1000" required>
                </div>

                <div class="ws-form-group">
                    <label class="ws-label">Payment Channel</label>
                    <div style="display:flex; flex-direction:column; gap:6px;">
                        <label style="display:flex; align-items:center; gap:8px; font-size:0.82rem; color:var(--ws-text-main); cursor:pointer;">
                            <input type="radio" name="topupChannel" value="rtgs" checked>
                            <strong>Instant RTGS / NEFT / Net Banking (No Charges)</strong>
                        </label>
                        <label style="display:flex; align-items:center; gap:8px; font-size:0.82rem; color:var(--ws-text-main); cursor:pointer;">
                            <input type="radio" name="topupChannel" value="upi">
                            <strong>Corporate UPI QR (Instant Credit)</strong>
                        </label>
                    </div>
                </div>
            </div>
            <div class="ws-modal-footer">
                <button class="ws-btn ws-btn-primary" style="width:100%; height:42px; font-weight:800; justify-content:center;" onclick="handleProcessWalletTopup()">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:6px;"><polyline points="20 6 9 17 4 12"></polyline></svg>
                    <span>Proceed to Secure Top-Up</span>
                </button>
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL 3: ROLE GATE ACCESS CONTROL
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="wsRoleGateModal" role="dialog" aria-modal="true">
        <div class="ws-modal-box" style="max-width: 440px;">
            <div class="ws-gate-box">
                <div class="ws-gate-icon">
                    <svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                </div>
                <h3>Reseller Authentication Gate</h3>
                <p>This portal is exclusively authorized for verified <strong>Reseller B2B Members</strong>. Please sign in with your registered reseller account to access bulk tier pricing, order tracking, and GST invoicing.</p>

                <div style="display:flex; flex-direction:column; gap:10px;">
                    <a href="/account.php?tab=login&role=reseller" class="ws-btn ws-btn-primary" style="text-decoration:none; justify-content:center;">
                        <span>Sign In to Reseller Portal</span>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </a>
                    <a href="https://api.whatsapp.com/send?phone=917046363528&text=Namaste+DT+Brands%2C+I+want+to+activate+my+Reseller+B2B+Partner+Account" target="_blank" class="ws-btn ws-btn-emerald" style="text-decoration:none; justify-content:center;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                        <span>1-Click WhatsApp B2B Verification</span>
                    </a>
                    <a href="/account.php?tab=register&role=reseller" class="ws-btn ws-btn-secondary" style="text-decoration:none; justify-content:center;">
                        Register as New Reseller
                    </a>
                    <a href="/shop.php" style="font-size:0.78rem; color:var(--ws-text-muted); text-decoration:none; margin-top:4px; text-align:center;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="margin-right:4px;"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>Return to Retail Store
                    </a>
                </div>
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL 4: INTERACTIVE DATE RANGE CALENDAR PICKER
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="wsDateRangeModal" role="dialog" aria-modal="true" style="z-index: 2100000;" onclick="if(event.target===this) closeDateRangeModal();">
        <div class="ws-modal-box" style="max-width: 480px;">
            <div class="ws-modal-header">
                <div class="ws-modal-title">
                    <svg class="ws-ico gold" style="width:18px;height:18px;margin-right:6px;" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                    Filter Analytics Date Range
                </div>
                <button class="ws-modal-close-btn" onclick="closeDateRangeModal()" aria-label="Close"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
            </div>
            <div class="ws-modal-body" style="padding: 16px 20px;">
                <div style="font-size:0.78rem; font-weight:700; color:var(--ws-text-muted); text-transform:uppercase; letter-spacing:0.05em; margin-bottom:8px;">
                    Quick Presets:
                </div>
                <div style="display: flex; flex-direction: column; gap: 8px;" id="datePresetButtons">
                    <button class="ws-btn ws-btn-secondary" style="justify-content: space-between; padding: 10px 14px; font-size: 0.84rem;" onclick="applyDatePreset('today', 'Today')">
                        <span><svg class="ws-ico gold ws-ico-sm" style="margin-right:5px;" viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg> <strong>Today</strong></span>
                        <span style="font-size:0.74rem; color:var(--ws-text-muted);"><?= date('d M Y') ?></span>
                    </button>
                    <button class="ws-btn ws-btn-secondary" style="justify-content: space-between; padding: 10px 14px; font-size: 0.84rem;" onclick="applyDatePreset('week', 'Last 7 Days')">
                        <span><svg class="ws-ico gold ws-ico-sm" style="margin-right:5px;" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg> <strong>This Week</strong></span>
                        <span style="font-size:0.74rem; color:var(--ws-text-muted);"><?= date('d M', strtotime('-6 days')) ?> – <?= date('d M Y') ?></span>
                    </button>
                    <button class="ws-btn ws-btn-secondary" style="justify-content: space-between; padding: 10px 14px; font-size: 0.84rem;" onclick="applyDatePreset('month', 'This Month')">
                        <span><svg class="ws-ico gold ws-ico-sm" style="margin-right:5px;" viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg> <strong>This Month</strong></span>
                        <span style="font-size:0.74rem; color:var(--ws-text-muted);"><?= date('F Y') ?> (Live)</span>
                    </button>
                    <button class="ws-btn ws-btn-secondary" style="justify-content: space-between; padding: 10px 14px; font-size: 0.84rem;" onclick="applyDatePreset('last_month', 'Last Month')">
                        <span><svg class="ws-ico gold ws-ico-sm" style="margin-right:5px;" viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg> <strong>Last Month</strong></span>
                        <span style="font-size:0.74rem; color:var(--ws-text-muted);"><?= date('F Y', strtotime('first day of last month')) ?></span>
                    </button>
                    <button class="ws-btn ws-btn-primary" style="justify-content: space-between; padding: 10px 14px; font-size: 0.84rem;" onclick="applyDatePreset('all', 'Current Cycle')">
                        <span><svg class="ws-ico gold ws-ico-sm" style="margin-right:5px;" viewBox="0 0 24 24"><polygon points="2 4 5 18 19 18 22 4 16 11 12 2 8 11 2 4"></polygon></svg> <strong>All Live Cycle</strong></span>
                        <span style="font-size:0.74rem; color:var(--ws-gold-light);">FY <?= date('Y') ?>-<?= ((int)date('y') + 1) ?></span>
                    </button>
                </div>

                <!-- Custom Calendar Date Pickers -->
                <div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--ws-border);">
                    <div style="font-size: 0.78rem; font-weight: 700; color: var(--ws-text-main); margin-bottom: 8px;">
                        Custom Calendar Range:
                    </div>
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                        <div>
                            <label style="font-size: 0.70rem; font-weight:600; color: var(--ws-text-muted); display: block; margin-bottom: 3px;">Start Date</label>
                            <input type="date" id="customStartDate" value="<?= date('Y-m-d', strtotime('-30 days')) ?>" class="ws-input" style="height: 38px; font-size: 0.80rem;">
                        </div>
                        <div>
                            <label style="font-size: 0.70rem; font-weight:600; color: var(--ws-text-muted); display: block; margin-bottom: 3px;">End Date</label>
                            <input type="date" id="customEndDate" value="<?= date('Y-m-d') ?>" class="ws-input" style="height: 38px; font-size: 0.80rem;">
                        </div>
                    </div>
                    <button class="ws-btn ws-btn-primary" style="width: 100%; margin-top: 10px; height: 38px; font-size: 0.82rem;" onclick="applyCustomDateRange()">
                        <svg class="ws-ico" style="stroke:#FFFFFF;margin-right:4px;" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"></polyline></svg> Apply Calendar Filter
                    </button>
                </div>
            </div>
            <div class="ws-modal-footer">
                <button class="ws-btn ws-btn-secondary ws-btn-full" onclick="closeDateRangeModal()">
                    Close
                </button>
            </div>
        </div>
    </div>

    <!-- ── Toast Notifications ── -->
    <div class="ws-toast-container" id="wsToastContainer"></div>


    <!-- Catalog Products Data (PHP-injected; initWholesalerApp reads this into window.allProducts) -->
    <script type="application/json" id="ws-catalog-data"><?php
        /*
         * This payload overwrites window.allProducts, so it has to carry the same
         * honest rows the cards above render. It used to rewrite every product on
         * the way out: rating 4.9 for products with no reviews at all, colour
         * "Standard", fabric "Pure Silk", in_stock always true, an invented
         * "SKU-<id>", HSN 5007 (the products table has no hsn column) and a
         * fabricated lot ladder ("MOQ: n Pcs Lot", "2x Lot", "5x Lot") that the
         * firm does not quote. It also dropped wholesale_price, retail_price,
         * moq_lots and tier_prices, which the quick-order, cart and share paths
         * read - so those printed "undefined" or fell back to their own guesses.
         * Only old_price and discount are derived here; every other key is the
         * row built at the top of this file straight from the products table.
         */
        $wsPayload = [];
        $wsRows = (isset($catalogProducts) && is_array($catalogProducts)) ? $catalogProducts : [];
        foreach ($wsRows as $wsRow) {
            $wsMrp = (float)($wsRow['mrp'] ?? 0);
            $wsRt = (float)($wsRow['retail_price'] ?? 0);
            $wsCust = (float)($wsRow['customer_price'] ?? 0);
            $wsRes = (float)($wsRow['effective_price'] ?? ($wsRow['reseller_price'] ?? ($wsRow['price'] ?? 0)));
            $wsOld = (float)($wsRow['old_price'] ?? 0);
            if ($wsOld <= $wsRes) {
                $wsOld = $wsMrp > $wsRes ? $wsMrp : ($wsRt > $wsRes ? $wsRt : ($wsCust > $wsRes ? $wsCust : ($wsMrp > 0 ? $wsMrp : $wsRt)));
            }
            $wsRow['old_price'] = $wsOld;
            $wsRow['discount']  = ($wsOld > 0 && $wsRes > 0 && $wsOld > $wsRes)
                ? (int)round((($wsOld - $wsRes) / $wsOld) * 100)
                : 0;
            $wsPayload[] = $wsRow;
        }
        echo json_encode($wsPayload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    ?></script>

    <!-- ═══════════════════════════════════════════
         JAVASCRIPT CONTROLLER & STATE ENGINE
         reseller.js is loaded ONCE at the end of <body> (see below), after the
         cart/checkout/quickview partials exist. It used to be loaded here as
         well with a different query string, so the browser fetched and ran the
         whole file twice and every listener was bound twice.
    ═══════════════════════════════════════════ -->

    <!-- ════════════ CART DRAWER PARTIAL ════════════ -->
    <?php include_once __DIR__ . '/Shared/cart.php'; ?>

    <!-- ════════════ CHECKOUT MODAL PARTIAL ════════════ -->
    <?php include_once __DIR__ . '/Shared/checkout.php'; ?>

    <!-- ════════════ QUICK VIEW PARTIAL ════════════ -->
    <?php include_once __DIR__ . '/Shared/quickview.php'; ?>

    <!-- ════════════ SMART WHATSAPP SHARE MODAL ════════════ -->
    <?php include_once __DIR__ . '/Shared/smartshare.php'; ?>

    <!-- ════════════ WISHLIST PARTIAL ════════════ -->
    <?php include_once __DIR__ . '/Shared/wishlist.php'; ?>

    <!-- ════════════ RESELLER DRAWER GLOBAL BRIDGE ════════════ -->
    <script>
    (function() {
        // Make sure all drawer functions are globally accessible from product card buttons
        var attempts = 0;
        function wireDrawers() {
            attempts++;
            var allOk = true;

            // openWishlistDrawer bridge
            if (typeof window.openWishlistDrawer !== 'function') {
                var wdBackdrop = document.getElementById('wishlistDrawerBackdrop');
                if (wdBackdrop) {
                    window.openWishlistDrawer = function() { wdBackdrop.classList.add('active'); };
                } else { allOk = false; }
            }

            // openCartDrawer bridge
            if (typeof window.openCartDrawer !== 'function') {
                var cdBackdrop = document.getElementById('cartDrawerBackdrop');
                if (cdBackdrop) {
                    window.openCartDrawer = function() { cdBackdrop.classList.add('active'); };
                } else { allOk = false; }
            }

            // openQV / openQuickView bridge
            if (typeof window.openQV !== 'function') {
                var qvOverlay = document.getElementById('quickViewOverlay');
                if (qvOverlay) {
                    // openQV should already be defined by quickview.php; retry
                    allOk = false;
                }
            }

            // Expose directAddWholesaleToCart if missed by IIFE export
            if (typeof window.directAddWholesaleToCart !== 'function' && typeof directAddWholesaleToCart === 'function') {
                window.directAddWholesaleToCart = directAddWholesaleToCart;
            }

            // Expose toggleWholesaleWishlist if missed
            if (typeof window.toggleWholesaleWishlist !== 'function' && typeof toggleWholesaleWishlist === 'function') {
                window.toggleWholesaleWishlist = toggleWholesaleWishlist;
            }

            // Expose openQuickOrderModal if missed
            if (typeof window.openQuickOrderModal !== 'function' && typeof openQuickOrderModal === 'function') {
                window.openQuickOrderModal = openQuickOrderModal;
            }

            // Expose shareWholesaleProduct if missed
            if (typeof window.shareWholesaleProduct !== 'function' && typeof shareWholesaleProduct === 'function') {
                window.shareWholesaleProduct = shareWholesaleProduct;
            }

            // Wishlist: badge sync
            if (typeof window.updateWholesaleWishlistBadge === 'function') window.updateWholesaleWishlistBadge();
            if (typeof window.updateWholesaleCartBadge === 'function') window.updateWholesaleCartBadge();

            if (!allOk && attempts < 20) {
                setTimeout(wireDrawers, 150);
            }
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', wireDrawers);
        } else {
            wireDrawers();
        }
    })();
    </script>


    <!-- ═══════════════════════════════════════════
         MODAL CRM 1: COMPREHENSIVE CUSTOMER PROFILE
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="resellerCustomerProfileModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeCustomerProfileModal();">
        <div class="ws-modal-box" style="max-width: 900px; max-height: 90vh; display: flex; flex-direction: column;">
            <div class="ws-modal-header" style="background:#FAF8F4; border-bottom:1px solid var(--ws-border);">
                <h3 class="ws-modal-title" style="display:flex; align-items:center; gap:8px;">
                    <span>Customer Profile & CRM 360°</span>
                </h3>
                <button class="ws-modal-close-btn" onclick="closeCustomerProfileModal()">&times;</button>
            </div>

            <div class="ws-modal-body" style="padding: 16px; overflow-y: auto;">
                <!-- Profile Hero -->
                <div class="crm-profile-hero" id="crmProfileHero">
                    <!-- Injected dynamically by JS -->
                </div>

                <!-- 1-Tap Action Ribbon -->
                <div class="crm-action-ribbon" id="crmProfileActionRibbon" style="margin-bottom: 16px;">
                    <!-- Injected dynamically by JS -->
                </div>

                <!-- Navigation Tabs -->
                <div class="crm-profile-nav" id="crmProfileNav">
                    <button class="crm-profile-tab active" onclick="switchProfileTab('orders', this)">Order History</button>
                    <button class="crm-profile-tab" onclick="switchProfileTab('products', this)">Purchased Products</button>
                    <button class="crm-profile-tab" onclick="switchProfileTab('recommended', this)">Recommended</button>
                    <button class="crm-profile-tab" onclick="switchProfileTab('ledger', this)">Profit & Ledger</button>
                    <button class="crm-profile-tab" onclick="switchProfileTab('notes', this)">Notes (<span id="profNotesBadge">0</span>)</button>
                    <button class="crm-profile-tab" onclick="switchProfileTab('followups', this)" style="display:inline-flex; align-items:center; gap:5px;">
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                        <span>Follow-ups (<span id="profFollowupsBadge">0</span>)</span>
                    </button>
                    <button class="crm-profile-tab" onclick="switchProfileTab('timeline', this)">Activity Timeline</button>
                </div>

                <!-- Tab Content Containers -->
                <div id="profTab-orders" class="crm-prof-tab-content">
                    <div id="profOrdersList" style="display:flex; flex-direction:column; gap:8px;"></div>
                </div>

                <div id="profTab-products" class="crm-prof-tab-content" style="display:none;">
                    <div id="profProductsList" class="ws-catalog-grid" style="grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));"></div>
                </div>

                <div id="profTab-recommended" class="crm-prof-tab-content" style="display:none;">
                    <div id="profRecommendedList" class="ws-catalog-grid" style="grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));"></div>
                </div>

                <div id="profTab-ledger" class="crm-prof-tab-content" style="display:none;">
                    <div id="profLedgerContent"></div>
                </div>

                <div id="profTab-notes" class="crm-prof-tab-content" style="display:none;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                        <span style="font-size:0.80rem; font-weight:800;">Customer Notes History</span>
                        <button class="ws-btn ws-btn-primary ws-btn-sm" onclick="openAddNoteModal(currentActiveProfileCustomer.id)">+ Add Note</button>
                    </div>
                    <div id="profNotesList" style="display:flex; flex-direction:column; gap:8px;"></div>
                </div>

                <div id="profTab-followups" class="crm-prof-tab-content" style="display:none;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                        <span style="font-size:0.80rem; font-weight:800;">Customer Follow-up Tasks</span>
                        <button class="ws-btn ws-btn-primary ws-btn-sm" onclick="openScheduleFollowupModal(currentActiveProfileCustomer.id)">+ Add Follow-up</button>
                    </div>
                    <div id="profFollowupsList" style="display:flex; flex-direction:column; gap:8px;"></div>
                </div>

                <div id="profTab-timeline" class="crm-prof-tab-content" style="display:none;">
                    <div class="crm-timeline" id="profTimelineList"></div>
                </div>
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL CRM 2: ADD / EDIT CUSTOMER MODAL
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="resellerAddCustomerModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeAddCustomerModal();">
        <div class="ws-modal-box ws-modal-luxury-box">
            <div class="ws-modal-luxury-header">
                <div class="ws-modal-luxury-title-wrap">
                    <div class="ws-modal-luxury-icon-badge">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:20px!important;height:20px!important;max-width:20px!important;max-height:20px!important;display:inline-block!important;flex-shrink:0!important;"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><line x1="20" y1="8" x2="20" y2="14"></line><line x1="23" y1="11" x2="17" y2="11"></line></svg>
                    </div>
                    <div>
                        <h3 class="ws-modal-luxury-title" id="addCustomerModalTitle">
                            <span>Add New Customer</span>
                        </h3>
                        <div class="ws-modal-luxury-subtitle">Customer profile for 1-tap WhatsApp sharing & orders</div>
                    </div>
                </div>
                <button type="button" class="ws-modal-luxury-close" onclick="closeAddCustomerModal()" title="Close"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
            </div>
            <form onsubmit="event.preventDefault(); handleSaveCustomerSubmit();" style="display: flex; flex-direction: column; height: 100%;">
                <input type="hidden" id="custFormId">
                <div class="ws-modal-luxury-body">

                    <!-- Section 1: Contact Information -->
                    <div class="ws-smart-form-section">
                        <div class="ws-smart-section-header">
                            <span class="ws-smart-section-title">
                                <svg width="13" height="13" viewBox="0 0 24 24" stroke="#8A681F" fill="none" stroke-width="2.5" style="width:13px!important;height:13px!important;display:inline-block!important;flex-shrink:0!important;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                                1. Personal & Contact Details
                            </span>
                        </div>

                        <div class="ws-smart-grid-2" style="margin-bottom:10px;">
                            <div>
                                <label class="ws-smart-label">Full Name <span style="color:#EF4444;">*</span></label>
                                <div class="ws-smart-input-wrap">
                                    <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                                    <input type="text" id="custFormName" class="ws-smart-input" placeholder="e.g. Rahul Sharma" required oninput="handleSmartInputChange(this)">
                                    <button type="button" class="ws-input-clear-btn" onclick="clearSmartInput('custFormName')" title="Clear" aria-label="Clear"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                                </div>
                            </div>
                            <div>
                                <label class="ws-smart-label">Mobile Number <span style="color:#EF4444;">*</span></label>
                                <div class="ws-smart-input-wrap">
                                    <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                                    <input type="tel" id="custFormMobile" class="ws-smart-input" placeholder="10-digit mobile" required maxlength="10" oninput="this.value=this.value.replace(/[^0-9]/g,''); handleSmartInputChange(this)">
                                    <button type="button" class="ws-input-clear-btn" onclick="clearSmartInput('custFormMobile')" title="Clear" aria-label="Clear"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                                </div>
                            </div>
                        </div>

                        <div class="ws-smart-grid-2">
                            <div>
                                <label class="ws-smart-label">
                                    <span>WhatsApp Number</span>
                                    <button type="button" id="btnCustSyncWhatsapp" class="ws-quick-action-link" onclick="setCustWhatsappSame()" title="Auto-copy Mobile Number" style="display:inline-flex; align-items:center; gap:3px;">
                                        <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                        <span>Same as Mobile</span>
                                    </button>
                                </label>
                                <div class="ws-smart-input-wrap">
                                    <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#25D366" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                                    <input type="tel" id="custFormWhatsapp" class="ws-smart-input" placeholder="WhatsApp number" maxlength="10" oninput="this.value=this.value.replace(/[^0-9]/g,''); handleSmartInputChange(this)">
                                    <button type="button" class="ws-input-clear-btn" onclick="clearSmartInput('custFormWhatsapp')" title="Clear" aria-label="Clear"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                                </div>
                            </div>
                            <div>
                                <label class="ws-smart-label">Email Address <span style="font-size:0.65rem; color:#94A3B8; text-transform:none; font-weight:600;">(Optional)</span></label>
                                <div class="ws-smart-input-wrap">
                                    <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                                    <input type="email" id="custFormEmail" class="ws-smart-input" placeholder="customer@example.com" oninput="handleSmartInputChange(this)">
                                    <button type="button" class="ws-input-clear-btn" onclick="clearSmartInput('custFormEmail')" title="Clear" aria-label="Clear"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- Section 2: Delivery & Shipping Address -->
                    <div class="ws-smart-form-section">
                        <div class="ws-smart-section-header">
                            <span class="ws-smart-section-title">
                                <svg width="13" height="13" viewBox="0 0 24 24" stroke="#8A681F" fill="none" stroke-width="2.5" style="width:13px!important;height:13px!important;display:inline-block!important;flex-shrink:0!important;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                                2. Shipping & Delivery Address
                            </span>
                        </div>

                        <div style="margin-bottom:10px;">
                            <label class="ws-smart-label">Flat, Building, Street Area</label>
                            <div class="ws-smart-input-wrap">
                                <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
                                <input type="text" id="custFormAddress" class="ws-smart-input" placeholder="Flat / Shop No., Building, Road, Landmark..." oninput="handleSmartInputChange(this)">
                                <button type="button" class="ws-input-clear-btn" onclick="clearSmartInput('custFormAddress')" title="Clear" aria-label="Clear"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                            </div>
                        </div>

                        <div class="ws-smart-grid-3">
                            <div>
                                <label class="ws-smart-label">City</label>
                                <div class="ws-smart-input-wrap">
                                    <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="22" x2="9" y2="22.01"></line><line x1="15" y1="22" x2="15" y2="22.01"></line></svg>
                                    <input type="text" id="custFormCity" class="ws-smart-input" placeholder="e.g. Surat" oninput="handleSmartInputChange(this)">
                                    <button type="button" class="ws-input-clear-btn" onclick="clearSmartInput('custFormCity')" title="Clear" aria-label="Clear"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                                </div>
                            </div>
                            <div>
                                <label class="ws-smart-label">State</label>
                                <div class="ws-smart-input-wrap">
                                    <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"></polygon><line x1="8" y1="2" x2="8" y2="18"></line><line x1="16" y1="6" x2="16" y2="22"></line></svg>
                                    <input type="text" id="custFormState" class="ws-smart-input" placeholder="e.g. Gujarat" oninput="handleSmartInputChange(this)">
                                    <button type="button" class="ws-input-clear-btn" onclick="clearSmartInput('custFormState')" title="Clear" aria-label="Clear"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                                </div>
                            </div>
                            <div>
                                <label class="ws-smart-label">Pincode</label>
                                <div class="ws-smart-input-wrap">
                                    <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path></svg>
                                    <input type="text" id="custFormPincode" class="ws-smart-input" placeholder="395002" maxlength="6" oninput="this.value=this.value.replace(/[^0-9]/g,''); handleSmartPinAutoFill(this.value); handleSmartInputChange(this)">
                                    <button type="button" class="ws-input-clear-btn" onclick="clearSmartInput('custFormPincode')" title="Clear" aria-label="Clear"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- Section 3: Smart Tags & Segmentation -->
                    <div class="ws-smart-form-section">
                        <div class="ws-smart-section-header">
                            <span class="ws-smart-section-title">
                                <svg width="13" height="13" viewBox="0 0 24 24" stroke="#8A681F" fill="none" stroke-width="2.5" style="width:13px!important;height:13px!important;display:inline-block!important;flex-shrink:0!important;"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
                                3. Customer Tags & Segmentation
                            </span>
                            <span style="font-size:0.65rem; color:#8C8072; font-weight:700;">Tap chips to toggle</span>
                        </div>

                        <div class="ws-smart-input-wrap">
                            <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
                            <input type="text" id="custFormTags" class="ws-smart-input" placeholder="e.g. VIP, REPEAT, BRIDAL" oninput="syncCustTagChips(); handleSmartInputChange(this)">
                            <button type="button" class="ws-input-clear-btn" onclick="clearSmartInput('custFormTags'); syncCustTagChips();" title="Clear" aria-label="Clear"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                        </div>

                        <div class="ws-smart-chips-wrap" id="custSmartTagChips">
                            <span class="ws-smart-chip" onclick="toggleCustTagChip(this, 'VIP')"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block; vertical-align:middle; margin-right:3px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>VIP</span>
                            <span class="ws-smart-chip" onclick="toggleCustTagChip(this, 'REPEAT')">Repeat</span>
                            <span class="ws-smart-chip" onclick="toggleCustTagChip(this, 'BRIDAL')">Bridal</span>
                            <span class="ws-smart-chip" onclick="toggleCustTagChip(this, 'WHOLESALE')">Wholesale</span>
                            <span class="ws-smart-chip" onclick="toggleCustTagChip(this, 'RETAIL')">Retail</span>
                            <span class="ws-smart-chip" onclick="toggleCustTagChip(this, 'HIGH VALUE')">High Value</span>
                            <span class="ws-smart-chip" onclick="toggleCustTagChip(this, 'SURAT LOCAL')">Surat Local</span>
                        </div>
                    </div>

                    <!-- Section 4: Notes & Preferences -->
                    <div class="ws-smart-form-section">
                        <div class="ws-smart-section-header">
                            <span class="ws-smart-section-title">
                                <svg width="13" height="13" viewBox="0 0 24 24" stroke="#8A681F" fill="none" stroke-width="2.5" style="width:13px!important;height:13px!important;display:inline-block!important;flex-shrink:0!important;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                                4. Reseller Notes & Preferences
                            </span>
                        </div>

                        <div class="ws-smart-input-wrap">
                            <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:12px!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                            <textarea id="custFormNotes" class="ws-smart-textarea" style="height:62px;" placeholder="Customer fabric preference, favorite colors, order frequency..."></textarea>
                        </div>

                        <div class="ws-note-prompts-wrap">
                            <span class="ws-note-prompt-pill" onclick="insertCustNotePrompt('Prefers Pure Silk & Jacquard sarees')">+ Silk Preference</span>
                            <span class="ws-note-prompt-pill" onclick="insertCustNotePrompt('Orders monthly for boutique')">+ Boutique Buyer</span>
                            <span class="ws-note-prompt-pill" onclick="insertCustNotePrompt('Requires fast express shipping')">+ Fast Dispatch</span>
                            <span class="ws-note-prompt-pill" onclick="insertCustNotePrompt('Send new catalog every Friday')">+ Catalog Request</span>
                        </div>
                    </div>

                </div>

                <!-- Footer -->
                <div class="ws-modal-luxury-footer">
                    <button type="button" class="ws-btn-luxury-cancel" onclick="closeAddCustomerModal()">Cancel</button>
                    <button type="submit" class="ws-btn-luxury-save">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;display:inline-block!important;flex-shrink:0!important;"><polyline points="20 6 9 17 4 12"></polyline></svg>
                        <span>Save Customer</span>
                    </button>
                </div>
            </form>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL CRM 3: QUICK ORDER DRAWER & FLOW
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="resellerQuickOrderDrawer" role="dialog" aria-modal="true" onclick="if(event.target===this) closeResellerQuickOrderDrawer();">
        <div class="ws-modal-box ws-modal-luxury-box" style="max-width: 580px;">
            <div class="ws-modal-luxury-header">
                <div class="ws-modal-luxury-title-wrap">
                    <div class="ws-modal-luxury-icon-badge" style="background: linear-gradient(135deg, #10B981 0%, #059669 100%);">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:20px!important;height:20px!important;max-width:20px!important;max-height:20px!important;display:inline-block!important;flex-shrink:0!important;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                    </div>
                    <div>
                        <h3 class="ws-modal-luxury-title">
                            <span><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-2px; margin-right:4px;"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path></svg>Reseller Quick Order Flow</span>
                        </h3>
                        <div class="ws-modal-luxury-subtitle">Instant 1-tap customer ordering & net margin calculation</div>
                    </div>
                </div>
                <button type="button" class="ws-modal-luxury-close" onclick="closeResellerQuickOrderDrawer()" title="Close">&times;</button>
            </div>
            <form onsubmit="event.preventDefault(); handleQuickOrderSubmit();" style="display:flex; flex-direction:column; height:100%;">
                <div class="ws-modal-luxury-body">
                    <!-- Step 1: Customer Selection with Smart Search & + New Customer Button -->
                    <div class="ws-smart-form-section">
                        <div class="ws-smart-section-header" style="display:flex; justify-content:space-between; align-items:center;">
                            <span class="ws-smart-section-title">
                                <svg width="13" height="13" viewBox="0 0 24 24" stroke="#8A681F" fill="none" stroke-width="2.5" style="width:13px!important;height:13px!important;display:inline-block!important;flex-shrink:0!important;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                                1. Select Customer
                            </span>
                            <span class="ws-qo-hint" style="font-size:0.70rem; color:var(--ws-text-muted);">Search by Name or Mobile</span>
                        </div>

                        <!-- Customer Search Row + Add New Button -->
                        <div class="ws-qo-cust-search-row" id="qoCustSearchRow">
                            <div class="ws-qo-search-wrap">
                                <svg class="ws-qo-search-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#8A681F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <circle cx="11" cy="11" r="8"></circle>
                                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                                </svg>
                                <input type="text" id="qoCustomerSearchInput" class="ws-qo-search-input" placeholder="Search customer by name, mobile..." autocomplete="off" oninput="handleQoCustomerSearchInput(this.value)" onfocus="handleQoCustomerSearchFocus()">
                                <button type="button" id="qoCustomerSearchClearBtn" class="ws-qo-search-clear" onclick="clearQoCustomerSearch()" title="Clear search" style="display:none;">
                                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                                </button>
                                <!-- Live Autocomplete Dropdown List -->
                                <div class="ws-qo-autocomplete-list" id="qoCustomerSearchResults" style="display:none;">
                                    <!-- Injected dynamically by JS -->
                                </div>
                            </div>
                            <button type="button" class="ws-qo-btn-add-cust" onclick="openAddCustomerModal()" title="Add New Customer">
                                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                                    <line x1="12" y1="5" x2="12" y2="19"></line>
                                    <line x1="5" y1="12" x2="19" y2="12"></line>
                                </svg>
                                <span>New</span>
                            </button>
                        </div>

                        <!-- Selected Customer Active Card (Shown when a customer is chosen) -->
                        <div class="ws-qo-selected-cust-card" id="qoSelectedCustCard" style="display:none;">
                            <div class="ws-qo-selected-cust-left">
                                <div class="ws-qo-cust-avatar" id="qoSelectedCustAvatar">RK</div>
                                <div>
                                    <div class="ws-qo-cust-name-row">
                                        <span class="ws-qo-cust-name" id="qoSelectedCustName">Select Customer</span>
                                        <span class="ws-qo-cust-phone" id="qoSelectedCustPhone">—</span>
                                    </div>
                                    <div class="ws-qo-cust-city" id="qoSelectedCustCity">Surat, Gujarat</div>
                                </div>
                            </div>
                            <button type="button" class="ws-qo-btn-change-cust" onclick="resetQoCustomerSelection()" title="Change Customer">
                                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                                <span>Change</span>
                            </button>
                        </div>

                        <!-- Underlying Select (Synchronized for validation and submit) -->
                        <select id="qoCustomerSelect" style="display:none;" required onchange="handleQoCustomerChange(this.value)">
                            <option value="">-- Choose Customer --</option>
                        </select>
                    </div>

                    <!-- Step 2: Product & Quantity with Smart SKU/Name Search -->
                    <div class="ws-smart-form-section">
                        <div class="ws-smart-section-header" style="display:flex; justify-content:space-between; align-items:center;">
                            <span class="ws-smart-section-title">
                                <svg width="13" height="13" viewBox="0 0 24 24" stroke="#8A681F" fill="none" stroke-width="2.5" style="width:13px!important;height:13px!important;display:inline-block!important;flex-shrink:0!important;"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                                2. Product Selection & Quantity
                            </span>
                            <span class="ws-qo-hint" style="font-size:0.70rem; color:var(--ws-text-muted);">Search by SKU or Title</span>
                        </div>

                        <!-- Product Search Input & Quantity Stepper Row -->
                        <div class="ws-qo-prod-search-row" id="qoProdSearchRow">
                            <div class="ws-qo-search-wrap" style="flex:1;">
                                <svg class="ws-qo-search-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#8A681F" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <circle cx="11" cy="11" r="8"></circle>
                                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                                </svg>
                                <input type="text" id="qoProductSearchInput" class="ws-qo-search-input" placeholder="Search product by SKU, name, category or fabric..." autocomplete="off" oninput="handleQoProductSearchInput(this.value)" onfocus="handleQoProductSearchFocus()">
                                <button type="button" id="qoProductSearchClearBtn" class="ws-qo-search-clear" onclick="clearQoProductSearch()" title="Clear search" style="display:none;">
                                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                                </button>
                                <!-- Live Product Autocomplete Dropdown -->
                                <div class="ws-qo-autocomplete-list ws-qo-prod-autocomplete" id="qoProductSearchResults" style="display:none;">
                                    <!-- Injected dynamically by JS -->
                                </div>
                            </div>
                            <div class="ws-qo-qty-wrap">
                                <label class="ws-qo-qty-label">Qty</label>
                                <input type="number" id="qoQuantity" class="ws-smart-input ws-qo-qty-input" min="1" value="1" required oninput="calculateQoProfit()" placeholder="Qty">
                            </div>
                        </div>

                        <!-- Selected Product Active Card (Shown when a product is selected) -->
                        <div class="ws-qo-selected-prod-card" id="qoSelectedProductCard" style="display:none;">
                            <div class="ws-qo-selected-prod-left">
                                <!-- These placeholders showed a real-looking product (product1.png,
                                     "Pure Kanjivaram Silk Saree", SKU JHT-101, cost Rs 1,399 /
                                     MRP Rs 3,499). The card is only ever shown after a product is
                                     picked, so it now starts blank and JS fills in the real row. -->
                                <img src="/assets/images/no-image.svg" alt="" class="ws-qo-prod-img" id="qoSelectedProdImg">
                                <div>
                                    <div class="ws-qo-prod-name-row">
                                        <span class="ws-qo-prod-name" id="qoSelectedProdName"></span>
                                        <span class="ws-qo-prod-sku" id="qoSelectedProdSku"></span>
                                    </div>
                                    <div class="ws-qo-prod-pricing-snippet" id="qoSelectedProdPricing">
                                        Cost: <strong id="qoSelectedProdCost">—</strong> &bull; MRP: <strong id="qoSelectedProdMrp">—</strong>
                                    </div>
                                </div>
                            </div>
                            <button type="button" class="ws-qo-btn-change-cust" onclick="resetQoProductSelection()" title="Change Product">
                                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                                <span>Change</span>
                            </button>
                        </div>

                        <!-- Underlying Synchronized Product Select -->
                        <select id="qoProductSelect" style="display:none;" required onchange="handleQoProductChange(this.value)">
                            <option value="">-- Choose Product --</option>
                        </select>

                        <!-- Price & Margins Grid -->
                        <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px; margin-top:8px;" class="ws-smart-grid-2">
                            <div>
                                <label class="ws-smart-label">Reseller Cost / Pc</label>
                                <div class="ws-smart-input-wrap">
                                    <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><circle cx="12" cy="12" r="10"></circle><path d="M12 6v12M8 10h8"></path></svg>
                                    <input type="number" id="qoCostPrice" class="ws-smart-input" readonly style="background:#F3F4F6 !important;">
                                </div>
                            </div>
                            <div>
                                <label class="ws-smart-label">Customer Price / Pc <span style="color:#EF4444;">*</span></label>
                                <div class="ws-smart-input-wrap">
                                    <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><circle cx="12" cy="12" r="10"></circle><path d="M12 6v12M8 10h8"></path></svg>
                                    <input type="number" id="qoSellingPrice" class="ws-smart-input" required oninput="calculateQoProfit()" placeholder="Enter sell price">
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- Step 3: Margin & Profit Live Preview -->
                    <div style="background: linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 100%); border:1.5px solid #A7F3D0; border-radius:12px; padding:12px 16px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 2px 8px rgba(16,185,129,0.1);">
                        <div>
                            <div style="font-size:0.70rem; color:#065F46; font-weight:800; text-transform:uppercase; letter-spacing:0.5px;">Calculated Net Profit</div>
                            <div style="font-size:1.25rem; font-weight:900; color:#047857; font-family:var(--ws-font-serif, serif);" id="qoProfitCalculated">₹0.00</div>
                        </div>
                        <div style="text-align:right;">
                            <div style="font-size:0.70rem; color:#065F46; font-weight:800; text-transform:uppercase; letter-spacing:0.5px;">Total Order Value</div>
                            <div style="font-size:1.25rem; font-weight:900; color:#1F2937; font-family:var(--ws-font-serif, serif);" id="qoTotalOrderVal">₹0.00</div>
                        </div>
                    </div>

                    <!-- Step 4: Shipping Address -->
                    <div class="ws-smart-form-section">
                        <div class="ws-smart-section-header">
                            <span class="ws-smart-section-title">
                                <svg width="13" height="13" viewBox="0 0 24 24" stroke="#8A681F" fill="none" stroke-width="2.5" style="width:13px!important;height:13px!important;display:inline-block!important;flex-shrink:0!important;"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path></svg>
                                3. Delivery / Shipping Destination
                            </span>
                        </div>
                        <div class="ws-smart-input-wrap">
                            <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:12px!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>
                            <textarea id="qoShippingAddress" class="ws-smart-textarea" style="height:55px;" required placeholder="Customer shipping address..."></textarea>
                        </div>
                    </div>
                </div>

                <div class="ws-modal-luxury-footer">
                    <button type="button" class="ws-btn-luxury-cancel" onclick="closeResellerQuickOrderDrawer()">Cancel</button>
                    <button type="submit" class="ws-btn-luxury-save" style="background: linear-gradient(135deg, #10B981 0%, #059669 100%) !important; border-color:#059669 !important;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width:15px!important;height:15px!important;display:inline-block!important;flex-shrink:0!important;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                        Confirm & Create Order
                    </button>
                </div>
            </form>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL CRM 4: 1-TAP REPEAT ORDER MODAL
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="resellerRepeatOrderModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeRepeatOrderModal();">
        <div class="ws-modal-box ws-modal-luxury-box">
            <div class="ws-modal-luxury-header">
                <div class="ws-modal-luxury-title-wrap">
                    <div class="ws-modal-luxury-icon-badge">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:20px!important;height:20px!important;max-width:20px!important;max-height:20px!important;display:inline-block!important;flex-shrink:0!important;"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>
                    </div>
                    <div>
                        <h3 class="ws-modal-luxury-title">
                            <span>1-Tap Repeat Order</span>
                        </h3>
                        <div class="ws-modal-luxury-subtitle">Quickly reorder previously purchased products</div>
                    </div>
                </div>
                <button type="button" class="ws-modal-luxury-close" onclick="closeRepeatOrderModal()" title="Close">&times;</button>
            </div>
            <form onsubmit="event.preventDefault(); handleRepeatOrderConfirm();" style="display:flex; flex-direction:column; height:100%;">
                <input type="hidden" id="repeatCustId">
                <input type="hidden" id="repeatOrigOrderId">
                <div class="ws-modal-luxury-body">
                    <div id="repeatOrderDetailsBox" class="ws-smart-form-section">
                        <!-- Populated dynamically -->
                    </div>
                    <div class="ws-smart-form-section">
                        <label class="ws-smart-label">Adjust Repeat Quantity</label>
                        <div class="ws-smart-input-wrap">
                            <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M12 5v14M5 12h14"></path></svg>
                            <input type="number" id="repeatOrderQty" class="ws-smart-input" min="1" value="1" required oninput="recalcRepeatOrderTotal()">
                        </div>
                    </div>
                    <div class="ws-smart-form-section">
                        <label class="ws-smart-label">Confirm Shipping Address</label>
                        <div class="ws-smart-input-wrap">
                            <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:12px!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>
                            <textarea id="repeatOrderAddress" class="ws-smart-textarea" style="height:50px;" required></textarea>
                        </div>
                    </div>
                    <div style="background:#FAF5E8; border:1.2px solid var(--ws-gold-border); border-radius:10px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center;">
                        <span style="font-weight:700; font-size:0.78rem; color:#69562A; text-transform:uppercase;">Estimated Total:</span>
                        <strong style="font-size:1.15rem; color:var(--ws-gold-primary); font-family:var(--ws-font-serif, serif);" id="repeatOrderEstimatedTotal">₹0.00</strong>
                    </div>
                </div>
                <div class="ws-modal-luxury-footer">
                    <button type="button" class="ws-btn-luxury-cancel" onclick="closeRepeatOrderModal()">Cancel</button>
                    <button type="submit" class="ws-btn-luxury-save">Confirm Repeat Order</button>
                </div>
            </form>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL CRM 5: ADD NOTE MODAL
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="resellerAddNoteModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeAddNoteModal();">
        <div class="ws-modal-box ws-modal-luxury-box" style="max-width: 460px;">
            <div class="ws-modal-luxury-header">
                <div class="ws-modal-luxury-title-wrap">
                    <div class="ws-modal-luxury-icon-badge">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:20px!important;height:20px!important;max-width:20px!important;max-height:20px!important;display:inline-block!important;flex-shrink:0!important;"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                    </div>
                    <div>
                        <h3 class="ws-modal-luxury-title">
                            <span>Add Customer Note</span>
                        </h3>
                        <div class="ws-modal-luxury-subtitle">Log preferences, inquiries or interactions</div>
                    </div>
                </div>
                <button type="button" class="ws-modal-luxury-close" onclick="closeAddNoteModal()" title="Close">&times;</button>
            </div>
            <form onsubmit="event.preventDefault(); handleSaveNoteSubmit();" style="display:flex; flex-direction:column; height:100%;">
                <input type="hidden" id="noteFormCustomerId">
                <div class="ws-modal-luxury-body">
                    <div class="ws-smart-form-section">
                        <label class="ws-smart-label">Note Content</label>
                        <div class="ws-smart-input-wrap">
                            <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:12px!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                            <textarea id="noteFormText" class="ws-smart-textarea" style="height:90px;" required placeholder="e.g. Customer prefers designer sarees, usually orders at month end..."></textarea>
                        </div>
                    </div>
                </div>
                <div class="ws-modal-luxury-footer">
                    <button type="button" class="ws-btn-luxury-cancel" onclick="closeAddNoteModal()">Cancel</button>
                    <button type="submit" class="ws-btn-luxury-save">Save Note</button>
                </div>
            </form>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL CRM 6: SCHEDULE FOLLOW-UP MODAL
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="resellerScheduleFollowupModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeScheduleFollowupModal();">
        <div class="ws-modal-box ws-modal-luxury-box" style="max-width: 490px;">
            <div class="ws-modal-luxury-header">
                <div class="ws-modal-luxury-title-wrap">
                    <div class="ws-modal-luxury-icon-badge">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:20px!important;height:20px!important;max-width:20px!important;max-height:20px!important;display:inline-block!important;flex-shrink:0!important;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                    </div>
                    <div>
                        <h3 class="ws-modal-luxury-title">
                            <span>Schedule Follow-up</span>
                        </h3>
                        <div class="ws-modal-luxury-subtitle">Set timely reminder touchpoints to reconnect with buyers</div>
                    </div>
                </div>
                <button type="button" class="ws-modal-luxury-close" onclick="closeScheduleFollowupModal()" title="Close">&times;</button>
            </div>
            <form onsubmit="event.preventDefault(); handleSaveFollowupSubmit();" style="display:flex; flex-direction:column; height:100%;">
                <input type="hidden" id="followupFormId">
                <div class="ws-modal-luxury-body">

                    <!-- Section 1: Customer Selection -->
                    <div class="ws-smart-form-section">
                        <div class="ws-smart-section-header">
                            <span class="ws-smart-section-title">
                                <svg width="13" height="13" viewBox="0 0 24 24" stroke="#8A681F" fill="none" stroke-width="2.5" style="width:13px!important;height:13px!important;display:inline-block!important;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                                1. Select Customer
                            </span>
                        </div>
                        <div class="ws-smart-input-wrap">
                            <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                            <select id="followupFormCustomer" class="ws-smart-input" required>
                                <option value="">-- Choose Buyer Profile --</option>
                            </select>
                        </div>
                    </div>

                    <!-- Section 2: Date & Time with Quick 1-Tap Presets -->
                    <div class="ws-smart-form-section">
                        <div class="ws-smart-section-header">
                            <span class="ws-smart-section-title">
                                <svg width="13" height="13" viewBox="0 0 24 24" stroke="#8A681F" fill="none" stroke-width="2.5" style="width:13px!important;height:13px!important;display:inline-block!important;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                                2. Date & Time
                            </span>
                            <span style="font-size:0.65rem; color:#8C8072; font-weight:700;">1-Tap Presets</span>
                        </div>

                        <div class="ws-note-prompts-wrap" style="margin-bottom:10px; margin-top:0;">
                            <span class="ws-note-prompt-pill" onclick="setFollowupDatePreset('today')">Today</span>
                            <span class="ws-note-prompt-pill" onclick="setFollowupDatePreset('tomorrow')">Tomorrow</span>
                            <span class="ws-note-prompt-pill" onclick="setFollowupDatePreset('3days')">+3 Days</span>
                            <span class="ws-note-prompt-pill" onclick="setFollowupDatePreset('nextweek')">Next Week</span>
                        </div>

                        <div class="ws-smart-grid-2">
                            <div>
                                <label class="ws-smart-label">Date <span style="color:#EF4444;">*</span></label>
                                <div class="ws-smart-input-wrap">
                                    <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                                    <input type="date" id="followupFormDate" class="ws-smart-input" required>
                                </div>
                            </div>
                            <div>
                                <label class="ws-smart-label">Time</label>
                                <div class="ws-smart-input-wrap">
                                    <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                    <input type="time" id="followupFormTime" class="ws-smart-input" value="11:00">
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- Section 3: Follow-up Task & Action Note -->
                    <div class="ws-smart-form-section">
                        <div class="ws-smart-section-header">
                            <span class="ws-smart-section-title">
                                <svg width="13" height="13" viewBox="0 0 24 24" stroke="#8A681F" fill="none" stroke-width="2.5" style="width:13px!important;height:13px!important;display:inline-block!important;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path></svg>
                                3. Follow-up Task & Notes
                            </span>
                        </div>

                        <div class="ws-smart-input-wrap" style="margin-bottom:8px;">
                            <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path></svg>
                            <input type="text" id="followupFormNote" class="ws-smart-input" placeholder="e.g. Send Diwali catalog, call for reorder..." required oninput="handleSmartInputChange(this)">
                            <button type="button" class="ws-input-clear-btn" onclick="clearSmartInput('followupFormNote')" title="Clear" aria-label="Clear"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                        </div>

                        <div class="ws-note-prompts-wrap">
                            <span class="ws-note-prompt-pill" onclick="insertFollowupTaskPrompt('Send festive Paithani catalog collection on WhatsApp')">+ Paithani Catalog</span>
                            <span class="ws-note-prompt-pill" onclick="insertFollowupTaskPrompt('Follow-up for Rakhi & bridal reorders')">+ Bridal Reorder</span>
                            <span class="ws-note-prompt-pill" onclick="insertFollowupTaskPrompt('Confirm parcel dispatch & share tracking AWB')">+ Dispatch Alert</span>
                            <span class="ws-note-prompt-pill" onclick="insertFollowupTaskPrompt('Share 10% VIP festive promo voucher code')">+ 10% Promo Code</span>
                        </div>
                    </div>

                    <!-- Section 4: Status -->
                    <div class="ws-smart-form-section">
                        <label class="ws-smart-label">Initial Status</label>
                        <div class="ws-smart-input-wrap">
                            <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><polyline points="9 11 12 14 22 4"></polyline><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path></svg>
                            <select id="followupFormStatus" class="ws-smart-input">
                                <option value="Pending">Pending (Scheduled)</option>
                                <option value="Completed">Completed</option>
                                <option value="Rescheduled">Rescheduled</option>
                                <option value="Cancelled">Cancelled</option>
                            </select>
                        </div>
                    </div>

                </div>
                <div class="ws-modal-luxury-footer">
                    <button type="button" class="ws-btn-luxury-cancel" onclick="closeScheduleFollowupModal()">Cancel</button>
                    <button type="submit" class="ws-btn-luxury-save">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;display:inline-block!important;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                        <span>Save Follow-up</span>
                    </button>
                </div>
            </form>
        </div>
    </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL CRM 7: NOTIFICATIONS CENTER
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="resellerNotificationsModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeResellerNotificationsModal();">
        <div class="ws-modal-box ws-modal-luxury-box" style="max-width: 460px;">
            <div class="ws-modal-luxury-header">
                <div class="ws-modal-luxury-title-wrap">
                    <div class="ws-modal-luxury-icon-badge">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:20px!important;height:20px!important;max-width:20px!important;max-height:20px!important;display:inline-block!important;flex-shrink:0!important;"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                    </div>
                    <div>
                        <h3 class="ws-modal-luxury-title">
                            <span>Notification Center</span>
                        </h3>
                        <div class="ws-modal-luxury-subtitle">Recent orders, follow-ups & alerts</div>
                    </div>
                </div>
                <button type="button" class="ws-modal-luxury-close" onclick="closeResellerNotificationsModal()" title="Close">&times;</button>
            </div>
            <div style="padding:14px; max-height:360px; overflow-y:auto;" id="resellerNotificationsList">
                <!-- Injected dynamically -->
            </div>
        </div>
    </div>

    <!-- ═══════════════════════════════════════════
         MODAL CRM 8: SAVED FILTERS MODAL
    ═══════════════════════════════════════════ -->
    <div class="ws-modal-overlay" id="resellerSavedFiltersModal" role="dialog" aria-modal="true" onclick="if(event.target===this) closeSavedFiltersModal();">
        <div class="ws-modal-box ws-modal-luxury-box" style="max-width: 440px;">
            <div class="ws-modal-luxury-header">
                <div class="ws-modal-luxury-title-wrap">
                    <div class="ws-modal-luxury-icon-badge">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:20px!important;height:20px!important;max-width:20px!important;max-height:20px!important;display:inline-block!important;flex-shrink:0!important;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                    </div>
                    <div>
                        <h3 class="ws-modal-luxury-title" style="display:inline-flex; align-items:center; gap:6px;">
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                            <span>My Saved Filters</span>
                        </h3>
                        <div class="ws-modal-luxury-subtitle">Quickly filter customers with 1 click</div>
                    </div>
                </div>
                <button type="button" class="ws-modal-luxury-close" onclick="closeSavedFiltersModal()" title="Close">&times;</button>
            </div>
            <div style="padding:16px;">
                <div style="display:flex; gap:8px; margin-bottom:12px;">
                    <div class="ws-smart-input-wrap" style="flex:1;">
                        <svg class="ws-smart-input-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A681F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;position:absolute!important;left:11px!important;top:50%!important;transform:translateY(-50%)!important;display:inline-block!important;pointer-events:none!important;flex-shrink:0!important;"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
                        <input type="text" id="newFilterNameInput" class="ws-smart-input" placeholder="Filter name (e.g. VIP Surat)...">
                    </div>
                    <button class="ws-btn-luxury-save" style="padding: 0 16px !important;" onclick="saveCurrentFilterPreset()">Save</button>
                </div>
                <div id="savedFiltersList" style="display:flex; flex-direction:column; gap:6px;">
                    <!-- Injected dynamically -->
                </div>
            </div>
        </div>
    </div>

    <!-- Floating Quick Order Action Button -->
    <button class="crm-floating-quick-order-btn" onclick="openResellerQuickOrderDrawer()" title="Quick Order (Express Checkout)" aria-label="Quick Order">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
        </svg>
    </button>

    <script>
    window.b2bOrders = <?= json_encode($realOrders, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
    window.b2bUser = <?= json_encode(($currentUser && !$b2bRoleMismatch) ? [
        'id' => $currentUser['id'] ?? null,
        'type' => $dbUser['type'] ?? ($currentUser['type'] ?? 'reseller'),
        'name' => $activeUserName,
        'email' => $activeUserEmail,
        'phone' => $activeUserPhone,
        'rawPhone' => preg_replace('/[^0-9]/', '', $activeUserPhone),
        'companyName' => $dbUser['business_name'] ?? $currentUser['companyName'] ?? $currentUser['business_name'] ?? $activeUserName,
        'company_name' => $dbUser['business_name'] ?? $currentUser['business_name'] ?? $activeUserName,
        'business_name' => $dbUser['business_name'] ?? $currentUser['business_name'] ?? $activeUserName,
        'gst_number' => $activeUserGstin,
        'gstin' => $activeUserGstin,
        'pan' => $activeUserPan,
        'city' => $activeUserCity ?: 'Surat',
        'state' => $activeUserState ?: 'Gujarat',
        'pincode' => $dbUser['pincode'] ?? $currentUser['pincode'] ?? '395002',
        'tier' => $tierName,
        'credit_limit' => $creditLimit,
        'outstanding_balance' => $outstandingBalance,
        'total_earnings' => $realKpis['total_earnings'] ?? 0.0,
        'commission_rate' => $realKpis['commission_rate'] ?? 15.0
    ] : null, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
    window.b2bKpis = <?= json_encode([
        'total_orders' => $totalOrders,
        'lifetime_spend' => $lifetimeSpend,
        'pending_orders' => $pendingOrders,
        'credit_limit' => $creditLimit,
        'outstanding_balance' => $outstandingBalance,
        'available_balance' => $availableBalance,
        'total_coins' => $totalCoins,
        'total_units' => $totalUnits,
        'tier' => $tierName,
        'gauge_percent' => $gaugePercent,
        'gauge_offset' => $gaugeOffset
    ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
    window.b2bMonthlyData = <?= json_encode([
        'labels' => $monthLabels,
        'sales' => $monthlySales,
        'units' => $monthlyUnits
    ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
<?php
    $b2bTicketsBoot = [];
    $dtPersonalLinkBoot = null;
    if (!empty($currentUser['id']) && !$b2bRoleMismatch) {
        $pdoBoot = Database::getConnection();
        if ($pdoBoot !== null && !Database::isMockMode()) {
            try {
                $b2bTicketsBoot = dt_b2b_get_tickets($pdoBoot, (int)$currentUser['id']);
                $dtPersonalLinkBoot = dt_ensure_personal_link($pdoBoot, is_array($dbUser) ? $dbUser : (is_array($currentUser) ? $currentUser : []));
            } catch (\Throwable $e) {}
        }
    }
?>
    window.b2bWallet = <?= json_encode($walletData, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
    window.b2bAddresses = <?= json_encode(array_values($userSavedAddresses ?? []), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
    window.b2bTickets = <?= json_encode($b2bTicketsBoot, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
    window.resellerCrmContacts = <?= json_encode($crmContacts, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
    window.dtPersonalLink = <?= json_encode($dtPersonalLinkBoot, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
    window.DT_PERSONAL_LINK = window.dtPersonalLink;
    </script>

    <!-- ═══════════════════════════════════════════
         JAVASCRIPT CONTROLLER & STATE ENGINE (END OF BODY)
    ═══════════════════════════════════════════ -->
    <script src="/assets/js/dt-pdf-invoice.js?v=<?= @filemtime(__DIR__ . '/assets/js/dt-pdf-invoice.js') ?: '1' ?>"></script>
    <script src="/assets/js/dt-b2b-core.js?v=<?= @filemtime(__DIR__ . '/assets/js/dt-b2b-core.js') ?: '1' ?>"></script>
    <script src="/assets/js/reseller.js?v=<?= @filemtime(__DIR__ . '/assets/js/reseller.js') ?: '1' ?>"></script>
    <script src="/assets/js/profile-save.js?v=<?= @filemtime(__DIR__ . '/assets/js/profile-save.js') ?: '1' ?>"></script>
    <script src="/assets/js/dt-personal-link.js?v=<?= @filemtime(__DIR__ . '/assets/js/dt-personal-link.js') ?: '1' ?>"></script>

<?php include_once __DIR__ . '/Shared/reels.php'; ?>
<script src="/assets/js/dt-cart-sync.js?v=<?= @filemtime(__DIR__ . '/assets/js/dt-cart-sync.js') ?: '1' ?>"></script>
</body>
</html>

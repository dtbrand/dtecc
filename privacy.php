<?php
/**
 * privacy.php — DT Brand's & Jai Hanuman Tex
 * Luxury Master Privacy Policy & B2B Data Safeguards
 */
require_once __DIR__ . '/src/Database.php';
require_once __DIR__ . '/src/Auth.php';
use DTBrand\Database;
use DTBrand\Auth;

Auth::initSession();

$contactSettings = [];
try {
    foreach (Database::query('SELECT key_name, `value` FROM settings WHERE key_name LIKE "contact_%"') as $r) {
        $contactSettings[$r['key_name']] = (string)$r['value'];
    }
} catch (\Throwable $e) {}

function getContactSetting(string $k, string $def, array $settings): string {
    $v = trim((string)($settings[$k] ?? ''));
    return $v !== '' ? $v : $def;
}

$showroomAddress = getContactSetting('contact_showroom_address', 'Ring Road, Surat Textile Market, Surat, Gujarat 395002', $contactSettings);
$whatsappHotline = getContactSetting('contact_whatsapp_hotline', '+91 70463 63528', $contactSettings);
$wholesaleLine   = getContactSetting('contact_wholesale_line', '+91 70463 63528', $contactSettings);
$supportEmail    = getContactSetting('contact_support_email', '', $contactSettings);
$businessHours   = getContactSetting('contact_business_hours', '10:00 AM – 8:00 PM IST (Mon–Sat)', $contactSettings);

$cleanPhone = preg_replace('/[^0-9]/', '', $whatsappHotline);
if (!$cleanPhone) {
    $cleanPhone = '917046363528';
}

$pageTitle = "Privacy Policy — DT Brand's & Jai Hanuman Tex";
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="Official Privacy Policy and Data Protection standards of DT Brand's & Jai Hanuman Tex Surat." />
    <title><?= htmlspecialchars($pageTitle) ?></title>

    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700;800;900&family=Inter:wght@300;400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet" media="print" onload="this.media='all'" />

    <link rel="stylesheet" href="/assets/css/home.css?v=<?= @filemtime(__DIR__ . '/assets/css/home.css') ?: '3.3.0' ?>">
    <link rel="stylesheet" href="/assets/css/policies.css?v=<?= @filemtime(__DIR__ . '/assets/css/policies.css') ?: '3.3.0' ?>">
</head>
<body>

<?php include_once __DIR__ . '/includes/shopheader.php'; ?>

<main class="dt-policy-wrapper">
    <!-- ════════════ MASTER LUXURY HERO BANNER ════════════ -->
    <section class="dt-policy-hero">
        <div class="dt-policy-hero-inner">
            <div class="dt-policy-breadcrumb">
                <a href="/">Home</a>
                <span class="sep"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg></span>
                <span>Legal &amp; Compliance</span>
                <span class="sep"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg></span>
                <span style="color:#FAF5E8;">Privacy Policy</span>
            </div>

            <div class="dt-policy-badge">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                <span>Enterprise Data Safeguards</span>
            </div>

            <h1 class="dt-policy-title">Privacy <span class="gold">Policy</span></h1>
            <p class="dt-policy-subtitle">Transparent data governance, encrypted trade communications, and confidentiality commitments for our nationwide retail and wholesale partners.</p>

            <div class="dt-policy-meta-strip">
                <div class="dt-policy-meta-item">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                    <span>Effective: <strong>August 2026</strong></span>
                </div>
                <div class="dt-policy-meta-item">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                    <span>Verified: <strong>DT Brand's Legal Compliance</strong></span>
                </div>
                <div class="dt-policy-meta-item">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                    <span>Surat, Gujarat, India</span>
                </div>
            </div>
        </div>
    </section>

    <!-- ════════════ MAIN POLICY LAYOUT ════════════ -->
    <div class="dt-policy-main-wrap">
        <div class="dt-policy-layout">

            <!-- Sidebar Quick Jump -->
            <aside class="dt-policy-sidebar">
                <div class="dt-sidebar-heading">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke-width="2.5"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                    <span>Table of Contents</span>
                </div>
                <ul class="dt-sidebar-nav">
                    <li><a href="#section-1" class="active"><span>1. Information We Collect</span><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></a></li>
                    <li><a href="#section-2"><span>2. Use of Business Data</span><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></a></li>
                    <li><a href="#section-3"><span>3. B2B Trade Confidentiality</span><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></a></li>
                    <li><a href="#section-4"><span>4. 256-Bit SSL Encryption</span><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></a></li>
                    <li><a href="#section-5"><span>5. WhatsApp &amp; SMS Alerts</span><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></a></li>
                    <li><a href="#section-6"><span>6. Grievance &amp; Contact</span><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></a></li>
                </ul>

                <div class="dt-sidebar-concierge">
                    <h4>Have Privacy Inquiries?</h4>
                    <p>Our dedicated legal &amp; compliance desk in Surat is available to assist you.</p>
                    <a href="https://wa.me/<?= htmlspecialchars($cleanPhone) ?>?text=<?= urlencode("Hello DT Brand Compliance Desk, I have a privacy query.") ?>" target="_blank" rel="noopener noreferrer" class="dt-btn-emerald" style="width:100%; box-sizing:border-box; font-size:0.75rem; padding:8px 12px; display:inline-flex; align-items:center; justify-content:center; gap:6px;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                        <span>WhatsApp Legal Desk</span>
                    </a>
                </div>
            </aside>

            <!-- Main Content Cards -->
            <div class="dt-policy-content">

                <!-- Card 1 -->
                <article class="dt-policy-card" id="section-1">
                    <div class="dt-card-head">
                        <div class="dt-card-num-badge">01</div>
                        <h2 class="dt-card-title">Information We Collect</h2>
                    </div>
                    <p>When you interact with <strong>DT Brand's &amp; Jai Hanuman Tex</strong> via our website, wholesale portal, reseller hub, or WhatsApp Concierge, we collect specific information necessary to provide seamless manufacturing and delivery services:</p>
                    <ul>
                        <li><strong>Personal &amp; Business Profile:</strong> Full name, firm/company trade name, contact phone number, official email, billing and dispatch addresses.</li>
                        <li><strong>Commercial Tax Identifiers:</strong> Goods &amp; Services Tax (GSTIN) number, State Trade License, or Shop &amp; Establishment registration (for verified B2B wholesaler accounts).</li>
                        <li><strong>Order &amp; Logistics Data:</strong> Catalogue SKU selections, bale quantity allocations, transport booking preferences, and transaction confirmation identifiers.</li>
                        <li><strong>Communications Log:</strong> Direct customer care interactions and WhatsApp lot inquiries for order verification and dispute resolution.</li>
                    </ul>

                    <div class="dt-policy-callout">
                        <div class="dt-callout-icon">
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>
                        </div>
                        <div class="dt-callout-text">
                            <strong>Zero Financial Storage:</strong> We never store or retain full credit/debit card numbers or bank net banking credentials on our servers. All financial transactions are processed through RBI-authorized payment gateways.
                        </div>
                    </div>
                </article>

                <!-- Card 2 -->
                <article class="dt-policy-card" id="section-2">
                    <div class="dt-card-head">
                        <div class="dt-card-num-badge">02</div>
                        <h2 class="dt-card-title">How We Use Your Business Data</h2>
                    </div>
                    <p>The information collected is used strictly for legitimate commercial operations and verified factory fulfillment:</p>
                    <ul>
                        <li>Generating official GST tax invoices, e-way bills, and transport delivery challans.</li>
                        <li>Coordinating surface transport logistics (V-Trans, TCI, SafeExpress) and express air couriers.</li>
                        <li>Managing B2B partner ledger accounts, volume slab rate approvals, and trade wallet credits.</li>
                        <li>Providing live dispatch tracking, Lorry Receipt (LR) updates, and unboxing customer support.</li>
                    </ul>
                </article>

                <!-- Card 3 -->
                <article class="dt-policy-card" id="section-3">
                    <div class="dt-card-head">
                        <div class="dt-card-num-badge">03</div>
                        <h2 class="dt-card-title">B2B Trade &amp; Reseller Confidentiality</h2>
                    </div>
                    <p>We respect the confidentiality of our boutique retailers, reselling entrepreneurs, and regional wholesalers:</p>
                    <p><strong>Zero Third-Party Selling:</strong> Under no circumstances do we sell, rent, lease, or monetize partner contact lists or customer databases to external marketing aggregators.</p>
                    <p><strong>White-Label Dispatch Safeguards:</strong> For authorized reseller drop-shipments, parcels are dispatched under your business name without manufacturer branding upon prior confirmation.</p>
                </article>

                <!-- Card 4 -->
                <article class="dt-policy-card" id="section-4">
                    <div class="dt-card-head">
                        <div class="dt-card-num-badge">04</div>
                        <h2 class="dt-card-title">256-Bit SSL Encryption &amp; Server Security</h2>
                    </div>
                    <p>We implement enterprise-grade security controls to safeguard every data transmission:</p>
                    <ul>
                        <li><strong>End-to-End Transport Layer Security (TLS 1.3):</strong> All browser interactions, login sessions, and checkout flows are secured with 256-bit encryption.</li>
                        <li><strong>Hardened Infrastructure:</strong> Strict role-based database authentication, daily automated backups, and parameterized SQL prevention algorithms.</li>
                        <li><strong>Restricted Internal Access:</strong> Only authorized atelier personnel have access to partner dispatch and invoicing records.</li>
                    </ul>
                </article>

                <!-- Card 5 -->
                <article class="dt-policy-card" id="section-5">
                    <div class="dt-card-head">
                        <div class="dt-card-num-badge">05</div>
                        <h2 class="dt-card-title">WhatsApp &amp; Transactional Notifications</h2>
                    </div>
                    <p>By registering on our portal or placing an order, you agree to receive essential transactional communications:</p>
                    <ul>
                        <li>Order confirmations, dispatch notifications, and LR copies sent directly via WhatsApp or SMS.</li>
                        <li>Seasonal catalog release announcements and new volume discounts (partners can opt-out at any time by messaging STOP).</li>
                    </ul>
                </article>

                <!-- Card 6 -->
                <article class="dt-policy-card" id="section-6">
                    <div class="dt-card-head">
                        <div class="dt-card-num-badge">06</div>
                        <h2 class="dt-card-title">Grievance Redressal &amp; Contact Atelier</h2>
                    </div>
                    <p>If you have any questions, wish to review your registered business details, or seek data removal, please connect with our Grievance Officer:</p>
                    <div class="dt-card-btn-row">
                        <a href="tel:<?= htmlspecialchars($cleanPhone) ?>" class="dt-btn-pale">
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                            <span><?= htmlspecialchars($whatsappHotline) ?></span>
                        </a>
                        <?php if ($supportEmail !== '' && stripos($supportEmail, 'yourdomain.com') === false): ?>
                        <a href="mailto:<?= htmlspecialchars($supportEmail) ?>" class="dt-btn-pale">
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                            <span><?= htmlspecialchars($supportEmail) ?></span>
                        </a>
                        <?php endif; ?>
                        <a href="https://wa.me/<?= htmlspecialchars($cleanPhone) ?>?text=<?= urlencode("Hello DT Brand Team, I have a privacy question.") ?>" target="_blank" rel="noopener noreferrer" class="dt-btn-emerald">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>
                            <span>Instant WhatsApp Support</span>
                        </a>
                    </div>
                </article>

            </div>

        </div>
    </div>
</main>

<?php include_once __DIR__ . '/includes/footer.php'; ?>

</body>
</html>

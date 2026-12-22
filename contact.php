<?php
/**
 * contact.php — DT Brand's & Jai Hanuman Tex
 * Luxury Master Contact Atelier, Mill Headquarters & B2B Concierge Hub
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

function getContactVal(string $k, string $def, array $settings): string {
    $v = trim((string)($settings[$k] ?? ''));
    return $v !== '' ? $v : $def;
}

$showroomAddress = getContactVal('contact_showroom_address', 'Ring Road, Surat Textile Market, Surat, Gujarat 395002', $contactSettings);
$whatsappHotline = getContactVal('contact_whatsapp_hotline', '+91 70463 63528', $contactSettings);
$wholesaleLine = getContactVal('contact_wholesale_line', '+91 70463 63528', $contactSettings);
$supportEmail = getContactVal('contact_support_email', '', $contactSettings);
$businessHours = getContactVal('contact_business_hours', '10:00 AM – 8:00 PM IST (Mon–Sat)', $contactSettings);

$cleanPhone = preg_replace('/[^0-9]/', '', $whatsappHotline);
if (!$cleanPhone) $cleanPhone = '917046363528';

$pageTitle = "Contact Atelier & Concierge — DT Brand's & Jai Hanuman Tex";
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="Connect directly with DT Brand's manufacturing atelier and Jai Hanuman Tex headquarters in Surat Textile Market." />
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
                <span>Atelier Concierge</span>
                <span class="sep"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg></span>
                <span style="color:#FAF5E8;">Contact Us</span>
            </div>

            <div class="dt-policy-badge">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                <span>Surat Loom Manufacturing Headquarters</span>
            </div>

            <h1 class="dt-policy-title">Contact <span class="gold">Atelier &amp; Concierge</span></h1>
            <p class="dt-policy-subtitle">Connect directly with our Surat master weavers, B2B wholesale trade managers, reseller concierge, and dispatch logistics coordinators.</p>

            <div class="dt-policy-meta-strip">
                <div class="dt-policy-meta-item">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                    <span>Working Hours: <strong><?= htmlspecialchars($businessHours) ?></strong></span>
                </div>
                <div class="dt-policy-meta-item">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                    <span>Hotline: <strong><?= htmlspecialchars($whatsappHotline) ?></strong></span>
                </div>
                <?php if ($supportEmail !== '' && stripos($supportEmail, 'yourdomain.com') === false): ?>
                <div class="dt-policy-meta-item">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                    <span>Email: <strong><?= htmlspecialchars($supportEmail) ?></strong></span>
                </div>
                <?php endif; ?>
            </div>
        </div>
    </section>

    <!-- ════════════ MAIN CONTACT CONTENT ════════════ -->
    <div class="dt-policy-main-wrap">

        <!-- 4-Card Contact Hub -->
        <div class="dt-contact-grid">

            <!-- Hub 1: Manufacturing Atelier -->
            <div class="dt-contact-hub-card">
                <div class="dt-hub-icon-wrap">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke-width="2.2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                </div>
                <h3 class="dt-hub-title">Manufacturing Atelier</h3>
                <p class="dt-hub-desc">Main factory loom, sampling room &amp; central wholesale dispatch facility.</p>
                <div class="dt-hub-value"><?= htmlspecialchars($showroomAddress) ?></div>
                <a href="https://maps.google.com/?q=Surat+Textile+Market+Ring+Road+Surat+Gujarat" target="_blank" rel="noopener noreferrer" class="dt-btn-pale">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="3 11 22 2 13 21 11 13 3 11"></polygon></svg>
                    <span>View on Google Maps</span>
                </a>
            </div>

            <!-- Hub 2: B2B Wholesale Desk -->
            <div class="dt-contact-hub-card">
                <div class="dt-hub-icon-wrap">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke-width="2.2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                </div>
                <h3 class="dt-hub-title">Wholesale B2B Mill Desk</h3>
                <p class="dt-hub-desc">Master bale bookings, mill dealership quotes, and volume tier price approvals.</p>
                <a href="tel:+<?= htmlspecialchars($cleanPhone) ?>" class="dt-hub-value"><?= htmlspecialchars($wholesaleLine) ?></a>
                <a href="https://wa.me/<?= htmlspecialchars($cleanPhone) ?>?text=Hello%20DT%20Brand%20Mill%20Desk,%20I%20want%20to%20place%20a%20wholesale%20order." target="_blank" rel="noopener noreferrer" class="dt-btn-emerald">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="#FFFFFF"><path d="M12 2C6.48 2 2 6.48 2 12c0 1.95.56 3.77 1.53 5.31L2 22l4.82-1.5C8.32 21.46 10.1 22 12 22c5.52 0 10-4.48 10-10S17.52 2 12 2zm5.42 14.19c-.23.64-1.32 1.25-1.84 1.32-.48.06-1.1.1-3.23-.78-2.56-1.06-4.22-3.66-4.35-3.83-.13-.17-1.04-1.38-1.04-2.63 0-1.25.66-1.86.89-2.12.23-.26.51-.32.68-.32.17 0 .34 0 .49.01.16.01.37-.06.58.44.22.53.75 1.83.82 1.96.07.13.11.29.02.47-.09.18-.14.29-.27.45-.13.16-.28.36-.4.48-.13.13-.26.28-.11.54.15.26.67 1.11 1.44 1.79.99.88 1.82 1.16 2.08 1.29.26.13.41.11.56-.06.15-.17.65-.76.82-1.02.17-.26.34-.22.58-.13.24.09 1.52.72 1.78.85.26.13.43.19.49.3.06.11.06.66-.17 1.3z"/></svg>
                    <span>Connect with Mill Manager</span>
                </a>
            </div>

            <!-- Hub 3: Reseller & Retailer Care -->
            <div class="dt-contact-hub-card">
                <div class="dt-hub-icon-wrap">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke-width="2.2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                </div>
                <h3 class="dt-hub-title">Reseller &amp; Boutique Concierge</h3>
                <p class="dt-hub-desc">Zero-investment reseller onboarding, catalog broadcasts, and drop-ship support.</p>
                <?php if ($supportEmail !== '' && stripos($supportEmail, 'yourdomain.com') === false): ?>
                <a href="mailto:<?= htmlspecialchars($supportEmail) ?>" class="dt-hub-value"><?= htmlspecialchars($supportEmail) ?></a>
                <?php endif; ?>
                <a href="/reseller.php" class="dt-btn-pale">
                    <span>Open Reseller Hub</span>
                </a>
            </div>

            <!-- Hub 4: Transport & Dispatch Desk -->
            <div class="dt-contact-hub-card">
                <div class="dt-hub-icon-wrap">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke-width="2.2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                </div>
                <h3 class="dt-hub-title">Transport &amp; LR Dispatch Desk</h3>
                <p class="dt-hub-desc">Lorry receipt lookup, courier tracking updates, and delivery verification.</p>
                <div class="dt-hub-value">Surat Central Cargo Terminal</div>
                <a href="/shipping.php" class="dt-btn-pale">
                    <span>View Logistics Policy</span>
                </a>
            </div>

        </div>

        <!-- Interactive Direct Message Form -->
        <div class="dt-contact-form-card">
            <div class="dt-card-head" style="margin-bottom:18px;">
                <div class="dt-card-num-badge">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                </div>
                <div style="flex:1;">
                    <h2 class="dt-card-title" style="font-family:'Cinzel',serif; font-size:1.15rem; color:#111827;">Send Direct Inquiry to Atelier</h2>
                    <p style="font-size:0.75rem; color:#64748B; margin:2px 0 0; line-height:1.4;">Submit your requirements and our Surat master weavers will connect with volume catalog quotes.</p>
                </div>
            </div>

            <form id="dtContactForm" onsubmit="handleDtContactSubmit(event)">
                <div class="dt-form-grid">
                    <!-- Full Name -->
                    <div class="dt-form-group">
                        <label class="dt-form-label" for="contactName">Your Full Name <span class="dt-req-star">*</span></label>
                        <div class="dt-input-icon-wrap">
                            <svg class="dt-field-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                            <input type="text" id="contactName" name="name" class="dt-form-input with-icon" placeholder="e.g. Ramesh Patel" required />
                        </div>
                    </div>

                    <!-- Phone -->
                    <div class="dt-form-group">
                        <label class="dt-form-label" for="contactPhone">WhatsApp / Mobile Number <span class="dt-req-star">*</span></label>
                        <div class="dt-input-icon-wrap">
                            <svg class="dt-field-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                            <input type="tel" id="contactPhone" name="phone" class="dt-form-input with-icon" placeholder="e.g. 98765 43210" required />
                        </div>
                    </div>

                    <!-- Business Name -->
                    <div class="dt-form-group">
                        <label class="dt-form-label" for="contactBusiness">Business / Firm / Shop Name</label>
                        <div class="dt-input-icon-wrap">
                            <svg class="dt-field-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#8A681F" stroke-width="2.2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
                            <input type="text" id="contactBusiness" name="business" class="dt-form-input with-icon" placeholder="e.g. Patel Sarees &amp; Boutique" />
                        </div>
                    </div>

                    <!-- Trade Category -->
                    <div class="dt-form-group">
                        <label class="dt-form-label" for="contactType">Your Trade Category <span class="dt-req-star">*</span></label>
                        <div class="dt-input-icon-wrap">
                            <svg class="dt-field-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#8A681F" stroke-width="2.2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                            <select id="contactType" name="type" class="dt-form-select with-icon" required>
                                <option value="Wholesale Bulk Lots">Wholesale Bale / Lot Buyer</option>
                                <option value="Reseller Hub">Zero-Investment Reseller</option>
                                <option value="Boutique & Retailer">Boutique &amp; Retail Shop Owner</option>
                                <option value="Personal Festive Order">Personal Festive &amp; Bridal Buyer</option>
                                <option value="Other Inquiry">Other Manufacturing Inquiry</option>
                            </select>
                        </div>
                    </div>

                    <!-- Message -->
                    <div class="dt-form-group full">
                        <label class="dt-form-label" for="contactMessage">Message / Products Required <span class="dt-req-star">*</span></label>
                        <textarea id="contactMessage" name="message" rows="3" class="dt-form-textarea" placeholder="Tell us about the sarees, fabrics, or bale lots you are interested in..." required></textarea>
                    </div>
                </div>

                <div class="dt-form-actions-wrap">
                    <button type="submit" class="dt-btn-emerald dt-form-submit-btn" id="dtSubmitBtn">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="#FFFFFF"><path d="M12 2C6.48 2 2 6.48 2 12c0 1.95.56 3.77 1.53 5.31L2 22l4.82-1.5C8.32 21.46 10.1 22 12 22c5.52 0 10-4.48 10-10S17.52 2 12 2zm5.42 14.19c-.23.64-1.32 1.25-1.84 1.32-.48.06-1.1.1-3.23-.78-2.56-1.06-4.22-3.66-4.35-3.83-.13-.17-1.04-1.38-1.04-2.63 0-1.25.66-1.86.89-2.12.23-.26.51-.32.68-.32.17 0 .34 0 .49.01.16.01.37-.06.58.44.22.53.75 1.83.82 1.96.07.13.11.29.02.47-.09.18-.14.29-.27.45-.13.16-.28.36-.4.48-.13.13-.26.28-.11.54.15.26.67 1.11 1.44 1.79.99.88 1.82 1.16 2.08 1.29.26.13.41.11.56-.06.15-.17.65-.76.82-1.02.17-.26.34-.22.58-.13.24.09 1.52.72 1.78.85.26.13.43.19.49.3.06.11.06.66-.17 1.3z"/></svg>
                        <span>Send Message via WhatsApp</span>
                    </button>

                    <div class="dt-form-trust-pill">
                        <span class="dt-trust-dot"></span>
                        <span>100% Confidential • Instant Surat Factory Desk Response</span>
                    </div>
                </div>
            </form>
        </div>

    </div>
</main>

<script>
function handleDtContactSubmit(e) {
    e.preventDefault();
    const name = document.getElementById('contactName').value.trim();
    const phone = document.getElementById('contactPhone').value.trim();
    const business = document.getElementById('contactBusiness').value.trim() || 'Individual';
    const type = document.getElementById('contactType').value;
    const msg = document.getElementById('contactMessage').value.trim();

    const waText = `*New Atelier Inquiry — DT Brand's*%0A%0A*Name:* ${encodeURIComponent(name)}%0A*Phone:* ${encodeURIComponent(phone)}%0A*Firm/Shop:* ${encodeURIComponent(business)}%0A*Category:* ${encodeURIComponent(type)}%0A*Message:* ${encodeURIComponent(msg)}`;

    window.open(`https://wa.me/<?= htmlspecialchars($cleanPhone) ?>?text=${waText}`, '_blank');
}
</script>

<?php include_once __DIR__ . '/includes/footer.php'; ?>

</body>
</html>

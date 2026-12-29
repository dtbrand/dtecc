<?php
/**
 * cart.php — Dedicated Shopping Bag & Cart View
 * DT Brand's & Jai Hanuman Tex
 */
$page_title = "My Shopping Bag";
require_once __DIR__ . '/src/ProductCatalog.php';
require_once __DIR__ . '/src/Database.php';
require_once __DIR__ . '/src/Auth.php';

\DTBrand\Auth::initSession();
$cartAuthContext = \DTBrand\Auth::resolveVerifiedUserRole();
$cartUser = $cartAuthContext['user'];
$cartCsrf = \DTBrand\Auth::generateCsrfToken();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="csrf-token" content="<?= htmlspecialchars($cartCsrf, ENT_QUOTES, 'UTF-8') ?>">
    <script>
        window.DT_CSRF_TOKEN = <?= json_encode($cartCsrf, JSON_UNESCAPED_SLASHES) ?>;
        window.DT_CURRENT_USER = <?= json_encode($cartUser ? ['id' => (int)$cartUser['id'], 'name' => (string)($cartUser['name'] ?? ''), 'type' => strtolower((string)($cartUser['type'] ?? 'customer'))] : null, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
    </script>
    <title><?= $page_title ?> — DT Brand's Pure Handloom Luxury</title>
    <link rel="manifest" href="/manifest.json?v=5">
    <meta name="theme-color" content="#14110E">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800;900&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" media="print" onload="this.media='all'">
    <link rel="stylesheet" href="/assets/css/shop.css?v=<?= @filemtime(__DIR__ . '/assets/css/shop.css') ?: '3.2.1' ?>">
    <style>
        .dt-cart-page { max-width: 1200px; margin: 30px auto; padding: 0 20px; font-family: 'Plus Jakarta Sans', sans-serif; }
        .dt-cart-hero { background: linear-gradient(135deg, #181512 0%, #2A241E 100%); border: 2px solid #D4AF37; border-radius: 12px; padding: 24px; color: #FAF5E8; margin-bottom: 24px; box-shadow: 0 10px 30px rgba(0,0,0,0.2); }
        .dt-cart-hero h1 { font-family: 'Cinzel', serif; font-size: 1.8rem; margin: 0 0 8px 0; color: #D4AF37; }
        .dt-cart-grid { display: grid; grid-template-columns: 1fr 380px; gap: 24px; }
        @media(max-width: 900px) { .dt-cart-grid { grid-template-columns: 1fr; } }
        .dt-cart-card { background: #FFFFFF; border: 1px solid #EAE5D9; border-radius: 12px; padding: 20px; box-shadow: 0 2px 10px rgba(0,0,0,0.04); }
    </style>
<?php
if (is_file(__DIR__ . '/src/ThemeCustomizer.php')) {
    require_once __DIR__ . '/src/ThemeCustomizer.php';
    echo \DTBrand\ThemeCustomizer::renderActivePublicHeadTag();
}
?>
</head>
<body style="background:#FAF8F5; margin:0; padding:0; color:#181512;">

<?php include_once __DIR__ . '/includes/singleproductbottomfooter.php'; ?>

<div class="dt-cart-page">
    <div class="dt-cart-hero">
        <h1>Royal Shopping Bag</h1>
        <p style="margin:0; font-size:0.9rem; color:#E5E1D7;">Pure Mulberry Silks, Royal Zari Brocades & Artisanal Masterpieces direct from Surat Mill Loom.</p>
    </div>

    <div class="dt-cart-grid">
        <div class="dt-cart-card">
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1.5px solid #EAE5D9; padding-bottom:14px; margin-bottom:18px;">
                <h2 style="font-size:1.15rem; font-weight:800; margin:0;">Cart Items</h2>
                <a href="/shop" style="color:#8A681F; font-weight:700; font-size:0.85rem; text-decoration:none;">+ Continue Shopping</a>
            </div>

            <div id="cartItemsList" style="display:flex; flex-direction:column; gap:16px;">
                <!-- Filled dynamically via localStorage / shared/cart.php -->
                <div style="text-align:center; padding:40px 20px;">
                    <div style="display:flex; justify-content:center; margin-bottom:12px;"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg></div>
                    <h3 style="font-size:1.1rem; font-weight:800; margin:0 0 6px 0;">Your Bag is Ready</h3>
                    <p style="font-size:0.85rem; color:#78716C; margin:0 0 20px 0;">Explore our 2026 pure handloom collection and wholesale sets.</p>
                    <a href="/shop" style="display:inline-flex; align-items:center; gap:8px; background:linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%); color:#111827; padding:10px 24px; border-radius:8px; font-weight:800; text-decoration:none; border:1px solid #8A681F;">Explore Handloom Edit</a>
                </div>
            </div>
        </div>

        <div class="dt-cart-card" style="height:fit-content;">
            <h2 style="font-size:1.15rem; font-weight:800; margin:0 0 16px 0; border-bottom:1.5px solid #EAE5D9; padding-bottom:14px;">Order Summary</h2>
            <div style="display:flex; flex-direction:column; gap:12px; font-size:0.9rem;">
                <div style="display:flex; justify-content:space-between;">
                    <span style="color:#64748B;">Subtotal</span>
                    <strong id="cartSubtotal">₹0</strong>
                </div>
                <div style="display:flex; justify-content:space-between;">
                    <span style="color:#64748B;">Shipping (Express Air)</span>
                    <span style="color:#15803D; font-weight:700;">FREE</span>
                </div>
                <div style="display:flex; justify-content:space-between;">
                    <span style="color:#64748B;">Textile GST (5%)</span>
                    <span style="color:#64748B;">Included in Price</span>
                </div>
                <div style="border-top:1.5px solid #EAE5D9; padding-top:12px; display:flex; justify-content:space-between; font-size:1.1rem; font-weight:900;">
                    <span>Grand Total</span>
                    <span style="color:#8A681F;" id="cartGrandTotal">₹0</span>
                </div>
            </div>

            <a href="/checkout" style="display:flex; justify-content:center; align-items:center; gap:8px; background:linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%); color:#111827; height:44px; border-radius:8px; font-weight:900; text-decoration:none; margin-top:20px; border:1px solid #8A681F; box-shadow:0 4px 15px rgba(212,175,55,0.35);">
                <span>Proceed to Checkout</span>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#111827" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
            </a>
        </div>
    </div>
</div>

<?php include_once __DIR__ . '/Shared/cart.php'; ?>
<?php include_once __DIR__ . '/Shared/wishlist.php'; ?>
<?php include_once __DIR__ . '/Shared/checkout.php'; ?>

<script>
/* Render the dedicated /cart page from the shopper's real localStorage bag. */
(function() {
    var CART_KEY = 'dtbrands_cart';
    function readCart() {
        try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]') || []; } catch (e) { return []; }
    }
    function writeCart(cart) {
        localStorage.setItem(CART_KEY, JSON.stringify(cart));
        window.cartState = cart;
        if (typeof window.dtSyncBadges === 'function') window.dtSyncBadges('cart_page');
        if (typeof window.updateGlobalBadges === 'function') window.updateGlobalBadges();
        if (typeof window.renderCart === 'function') window.renderCart();
        if (typeof window.dtSyncCartServer === 'function') window.dtSyncCartServer();
    }
    function escHtml(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }
    function money(n) { return '₹' + (Number(n) || 0).toLocaleString('en-IN'); }
    function priceNum(p) { return parseFloat(String(p || '0').replace(/[^0-9.]/g, '')) || 0; }

    window.renderCartPage = function() {
        var list = document.getElementById('cartItemsList');
        var subtotalEl = document.getElementById('cartSubtotal');
        var grandEl = document.getElementById('cartGrandTotal');
        if (!list) return;

        var cart = readCart();
        if (!cart.length) {
            list.innerHTML =
                '<div style="text-align:center; padding:40px 20px;">' +
                '<div style="display:flex; justify-content:center; margin-bottom:12px;"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg></div>' +
                '<h3 style="font-size:1.1rem; font-weight:800; margin:0 0 6px 0;">Your Bag is Empty</h3>' +
                '<p style="font-size:0.85rem; color:#78716C; margin:0 0 20px 0;">Explore our 2026 pure handloom collection and wholesale sets.</p>' +
                '<a href="/shop" style="display:inline-flex; align-items:center; gap:8px; background:linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%); color:#111827; padding:10px 24px; border-radius:8px; font-weight:800; text-decoration:none; border:1px solid #8A681F;">Explore Handloom Edit</a>' +
                '</div>';
            if (subtotalEl) subtotalEl.textContent = money(0);
            if (grandEl) grandEl.textContent = money(0);
            return;
        }

        var subtotal = 0;
        var html = '';
        cart.forEach(function(item, idx) {
            var unit = priceNum(item.price);
            var qty = item.qty || item.quantity || 1;
            var lineTotal = unit * qty;
            subtotal += lineTotal;
            // The photo used to fall back to product1.png (another product's
            // saree), and the variant line printed "Free Size" / "Standard" for
            // items added without a size or colour.
            var itemImg = item.image || '/assets/images/no-image.svg';
            var variantBits = [];
            if (item.size) variantBits.push('Size: <strong>' + escHtml(item.size) + '</strong>');
            if (item.color) variantBits.push('Color: <strong>' + escHtml(item.color) + '</strong>');
            html +=
              '<div style="display:flex; gap:14px; border:1px solid #EAE5D9; border-radius:10px; padding:12px;">' +
                '<img src="' + escHtml(itemImg) + '" alt="' + escHtml(item.name || '') + '" style="width:84px; height:100px; object-fit:cover; border-radius:8px;">' +
                '<div style="flex:1; display:flex; flex-direction:column;">' +
                  '<div style="display:flex; justify-content:space-between; gap:10px;">' +
                    '<strong style="font-size:0.95rem;">' + escHtml(item.name || 'Product') + '</strong>' +
                    '<button data-remove="' + idx + '" aria-label="Remove item" class="dt-btn dt-btn-pale dt-cart-remove-btn" style="width:28px; height:28px; padding:0; display:inline-flex; align-items:center; justify-content:center; border-radius:6px; color:#DC2626; border-color:#FECACA; background:#FEF2F2; cursor:pointer;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>' +
                  '</div>' +
                  '<div style="font-size:0.78rem; color:#78716C; margin:4px 0 auto;">' + variantBits.join(' &nbsp;|&nbsp; ') + '</div>' +
                  '<div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px;">' +
                    '<div style="display:flex; align-items:center; gap:8px; border:1px solid #CBD5E1; border-radius:8px; padding:3px 6px; background:#FFFFFF;">' +
                      '<button data-dec="' + idx + '" aria-label="Decrease quantity" class="dt-btn dt-btn-pale dt-qty-btn" style="width:26px; height:26px; padding:0; display:inline-flex; align-items:center; justify-content:center; border-radius:6px; font-weight:800; font-size:1rem; border-color:#E2E8F0; cursor:pointer;">−</button>' +
                      '<span style="min-width:24px; text-align:center; font-weight:700; font-size:0.9rem; color:#111827;">' + qty + '</span>' +
                      '<button data-inc="' + idx + '" aria-label="Increase quantity" class="dt-btn dt-btn-pale dt-qty-btn" style="width:26px; height:26px; padding:0; display:inline-flex; align-items:center; justify-content:center; border-radius:6px; font-weight:800; font-size:1rem; border-color:#E2E8F0; cursor:pointer;">+</button>' +
                    '</div>' +
                    '<strong style="color:#8A681F;">' + money(lineTotal) + '</strong>' +
                  '</div>' +
                '</div>' +
              '</div>';
        });
        list.innerHTML = html;
        if (subtotalEl) subtotalEl.textContent = money(subtotal);
        if (grandEl) grandEl.textContent = money(subtotal);
    };

    document.addEventListener('click', function(e) {
        var btn = e.target && e.target.closest ? e.target.closest('button[data-inc], button[data-dec], button[data-remove]') : null;
        if (!btn) return;
        var inc = btn.getAttribute('data-inc');
        var dec = btn.getAttribute('data-dec');
        var rem = btn.getAttribute('data-remove');
        if (inc === null && dec === null && rem === null) return;

        var cart = readCart();
        if (inc !== null) {
            var i = parseInt(inc, 10);
            if (cart[i]) {
                var step = Math.max(1, parseInt(cart[i].mcq, 10) || 1);
                cart[i].qty = (cart[i].qty || 1) + step;
            }
        } else if (dec !== null) {
            var j = parseInt(dec, 10);
            if (cart[j]) {
                var step = Math.max(1, parseInt(cart[j].mcq, 10) || 1);
                cart[j].qty = Math.max(step, (cart[j].qty || 1) - step);
            }
        } else if (rem !== null) {
            var k = parseInt(rem, 10);
            if (cart[k]) { cart.splice(k, 1); }
        }
        writeCart(cart);
        window.renderCartPage();
    });

    document.addEventListener('DOMContentLoaded', window.renderCartPage);
    if (document.readyState !== 'loading') window.renderCartPage();
})();
</script>
<script src="/assets/js/dt-cart-sync.js?v=<?= @filemtime(__DIR__ . '/assets/js/dt-cart-sync.js') ?: '1' ?>"></script>

</body>
</html>

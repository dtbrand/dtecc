<?php
/**
 * cart.php — PARTIAL INCLUDE
 * Self-Contained Fully Styled & Dynamic Cart Drawer Component
 * DT Brand's & Jai Hanuman Tex
 */
require_once __DIR__ . '/../src/ProductCatalog.php';
require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/Auth.php';

use DTBrand\ProductCatalog;
use DTBrand\Auth;

Auth::initSession();
$cartAuthContext = Auth::resolveVerifiedUserRole();
$cartCurrentUser = $cartAuthContext['user'];
$cartRole = $cartAuthContext['role'];

if (empty($GLOBALS['dt_all_products_bootstrapped'])) {
    $dbProductsForCart = ProductCatalog::getForRole($cartRole);
    $GLOBALS['dt_all_products_bootstrapped'] = true;
    ?>
<script>
if (!window.allProducts || !window.allProducts.length) {
    window.allProducts = <?php echo json_encode($dbProductsForCart); ?>;
}
</script>
<?php } ?>
<style>
/* ── Cart Drawer Base Styles ── */
.cart-drawer-backdrop {
    position: fixed; top: 0; left: 0; width: 100%; height: 100%;
    background: rgba(24, 20, 16, 0.78); backdrop-filter: blur(10px);
    display: flex; align-items: center; justify-content: flex-end;
    z-index: 999999 !important; opacity: 0; visibility: hidden;
    pointer-events: none;
    transition: all 0.35s cubic-bezier(0.4, 0, 0.2, 1);
}
.cart-drawer-backdrop.active { opacity: 1; visibility: visible; pointer-events: auto; }

.cart-drawer-content {
    background: linear-gradient(180deg, #FFFFFF 0%, #FAF6EE 100%);
    width: 100%; max-width: 440px; height: 100%;
    box-shadow: -10px 0 30px rgba(0,0,0,0.25);
    display: flex; flex-direction: column;
    transform: translateX(100%); transition: transform 0.35s cubic-bezier(0.4, 0, 0.2, 1);
    border-left: 3px solid var(--dark-gold, #8A681F);
}
.cart-drawer-backdrop.active .cart-drawer-content {
    transform: translateX(0);
}

.cd-header { display: flex; align-items: center; justify-content: space-between; padding: 12px 18px; height: 56px; border-bottom: 1.5px solid rgba(138,104,31,0.35); background: linear-gradient(180deg, #FFFFFF 0%, #FAF6EE 100%); flex-shrink: 0; }
.cd-title { font-family: var(--font-serif, 'Cinzel', serif); font-size: 1.02rem; color: var(--dark-gold, #8A681F); font-weight: 700; margin: 0; line-height: 1.1; }
.cd-subtitle { font-size: 0.6rem; color: var(--mid-text, #5A5348); font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; display: block; margin-top: 2px; }
.cd-close-btn { width: 32px; height: 32px; border-radius: 50%; border: 1px solid rgba(138,104,31,0.25); background: #FFFFFF; font-size: 1.2rem; color: var(--dark-gold, #8A681F); cursor: pointer; transition: all 0.2s; display: flex; align-items: center; justify-content: center; line-height: 1; flex-shrink: 0; box-shadow: 0 2px 6px rgba(0,0,0,0.06); }
.cd-close-btn:hover { color: #FFFFFF; background: var(--dark-gold, #8A681F); border-color: var(--dark-gold, #8A681F); transform: rotate(90deg); }

.cd-body { padding: 14px 16px 20px; flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
.cd-quick-cats { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin-top: 14px; }
.cd-quick-chip { padding: 5px 11px; border-radius: 999px; background: #FFFFFF; border: 1px solid rgba(138,104,31,0.26); color: #6F5218; font-size: 0.66rem; font-weight: 700; text-decoration: none; transition: all 0.2s ease; }
.cd-quick-chip:hover { background: #FAF3E0; border-color: #8A681F; color: #1C1917; }
.cd-atelier-foot { margin-top: auto; padding: 12px; background: rgba(255,255,255,0.85); border: 1px solid rgba(138,104,31,0.18); border-radius: 12px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; text-align: center; width: 100%; box-sizing: border-box; }
.cd-atelier-pill { font-size: 0.6rem; font-weight: 700; color: #5A5348; display: flex; flex-direction: column; align-items: center; gap: 3px; }
.cd-atelier-pill strong { color: #8A681F; font-size: 0.64rem; }

/* ── Cart Item Card ── */
.cd-item { display: flex; gap: 14px; background: #FFFFFF; padding: 12px; border-radius: 12px; border: 1.5px solid rgba(138,104,31,0.2); align-items: center; transition: all 0.25s ease; }
.cd-item:hover { box-shadow: 0 4px 16px rgba(138,104,31,0.12); border-color: var(--dark-gold, #8A681F); }
.cd-item-img { width: 78px; height: 104px; aspect-ratio: 3 / 4; object-fit: cover; object-position: top center; border-radius: 8px; border: 1.5px solid rgba(138,104,31,0.25); flex-shrink: 0; background: #F8F5EE; }
.cd-item-info { display: flex; flex-direction: column; gap: 4px; flex: 1; }
.cd-item-title { font-family: var(--font-serif, 'Cinzel', serif); font-size: 0.92rem; font-weight: 700; color: var(--dark-text, #24211C); margin: 0; }
.cd-item-meta { font-size: 0.7rem; color: var(--mid-text, #5A5348); font-weight: 500; }
.cd-price-row { display: flex; align-items: baseline; gap: 8px; }
.cd-item-price { font-size: 0.95rem; font-weight: 800; color: var(--dark-gold, #8A681F); }
.cd-item-old { font-size: 0.75rem; color: var(--light-text, #9A9490); text-decoration: line-through; }

.cd-qty-wrap { display: flex; align-items: center; gap: 8px; margin-top: 4px; }
.cd-qty-btn { width: 26px; height: 26px; border-radius: 6px; border: 1px solid var(--dark-gold, #8A681F); background: #FAF3E0; color: var(--dark-gold, #8A681F); font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.2s; }
.cd-qty-btn:hover { background: var(--dark-gold, #8A681F); color: #FFFFFF; }
.cd-qty-num { font-size: 0.8rem; font-weight: 700; color: var(--dark-text, #24211C); min-width: 16px; text-align: center; }
.cd-remove-btn { border: none; background: none; color: #E53935; font-size: 0.72rem; font-weight: 600; cursor: pointer; margin-left: auto; transition: opacity 0.2s; }
.cd-remove-btn:hover { text-decoration: underline; opacity: 0.8; }

.cd-footer { padding: 18px 22px; border-top: 2px solid var(--dark-gold, #8A681F); background: #FFFFFF; display: flex; flex-direction: column; gap: 10px; }
.cd-summary-row { display: flex; align-items: center; justify-content: space-between; font-size: 0.85rem; font-weight: 700; color: var(--dark-text, #24211C); }
.cd-total-val { font-size: 1.2rem; color: var(--dark-gold, #8A681F); }
.cd-shipping { font-size: 0.75rem; color: var(--mid-text, #5A5348); font-weight: 500; }
.cd-free-txt { color: #2E7D32; font-weight: 700; }
.cd-checkout-btn {
    width: 100%;
    padding: 13px 18px;
    border-radius: 10px;
    background: linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%);
    border: 1px solid #8A681F;
    color: #111827;
    font-family: var(--font-sans, 'Inter', -apple-system, sans-serif);
    font-size: 0.82rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    cursor: pointer;
    transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.4), 0 3px 12px rgba(184,134,11,0.32);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
}
.cd-checkout-btn:hover {
    background: linear-gradient(135deg, #C59312 0%, #DFC04E 50%, #F0D77B 100%);
    transform: translateY(-1px);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.5), 0 6px 18px rgba(184,134,11,0.45);
}
.cd-checkout-btn svg {
    width: 16px;
    height: 16px;
    stroke: #111827;
    stroke-width: 2.4;
    fill: none;
}

/* ── Animated Empty Cart Styles ── */
.cd-empty-container {
    display: flex; flex-direction: column; align-items: center; justify-content: flex-start;
    padding: 18px 4px 4px; text-align: center; width: 100%; flex: 1;
}
.cd-empty-icon-wrap {
    position: relative; width: 96px; height: 96px;
    display: flex; align-items: center; justify-content: center;
    margin: 0 auto 12px;
}
.cd-empty-glow-ring {
    position: absolute; inset: -10px; border-radius: 50%;
    background: radial-gradient(circle, rgba(138,104,31,0.2) 0%, rgba(138,104,31,0) 70%);
    animation: pulseRing 3s ease-in-out infinite;
}
@keyframes pulseRing {
    0%, 100% { transform: scale(0.9); opacity: 0.4; }
    50% { transform: scale(1.2); opacity: 1; }
}

.cd-empty-svg {
    width: 68px; height: 68px;
    stroke: var(--dark-gold, #8A681F); fill: none; stroke-width: 1.6;
    animation: floatBag 3.6s ease-in-out infinite;
    filter: drop-shadow(0 8px 16px rgba(138,104,31,0.25));
    position: relative; z-index: 2;
}
@keyframes floatBag {
    0%, 100% { transform: translateY(0) rotate(0deg); }
    50% { transform: translateY(-12px) rotate(4deg); }
}

.cd-empty-title {
    font-family: var(--font-serif, 'Cinzel', serif);
    font-size: 1.2rem; font-weight: 700; color: var(--dark-gold, #8A681F);
    letter-spacing: 0.1em; text-transform: uppercase; margin: 0 0 4px;
}
.cd-empty-desc {
    font-size: 0.78rem; color: var(--mid-text, #5A5348);
    margin: 0 0 16px; line-height: 1.5; max-width: 270px;
}

.cd-explore-btn {
    padding: 10px 22px; border-radius: 24px;
    background: linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%);
    border: 1px solid #8A681F;
    color: #111827; font-size: 0.72rem; font-weight: 800;
    letter-spacing: 0.12em; text-transform: uppercase; cursor: pointer;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.4), 0 3px 12px rgba(184,134,11,0.3);
    transition: all 0.22s ease;
    display: inline-flex; align-items: center; gap: 8px;
}
.cd-explore-btn:hover {
    background: linear-gradient(135deg, #C59312 0%, #DFC04E 50%, #F0D77B 100%);
    transform: translateY(-2px);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.5), 0 5px 16px rgba(184,134,11,0.42);
}

/* ── Interactive Auto-Slide Product Recommendations with Full-Size Portrait Photo ── */
.cd-recommend-section {
    margin-top: 18px; padding-top: 16px;
    border-top: 1px dashed rgba(138,104,31,0.3);
    width: 100%; text-align: left;
}
.cd-rec-head {
    font-family: var(--font-serif, 'Cinzel', serif); font-size: 0.78rem; font-weight: 700;
    color: var(--dark-gold, #8A681F); letter-spacing: 0.1em; text-transform: uppercase;
    margin-bottom: 12px; display: flex; align-items: center; justify-content: space-between;
}
.cd-rec-track {
    display: flex; gap: 12px; overflow-x: auto;
    padding: 6px 4px 12px; scrollbar-width: none; -webkit-overflow-scrolling: touch;
    scroll-padding-left: 4px;
    cursor: grab; user-select: none; scroll-behavior: auto;
}
.cd-rec-track.active-drag {
    cursor: grabbing; cursor: -webkit-grabbing;
}
.cd-rec-track::-webkit-scrollbar { display: none; }

.cd-rec-card {
    flex: 0 0 148px !important;
    width: 148px !important;
    min-width: 148px !important;
    max-width: 148px !important;
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    background: #FFFFFF !important;
    border: 1.5px solid rgba(138,104,31,0.22) !important;
    border-radius: 12px !important;
    padding: 8px !important;
    display: flex !important;
    flex-direction: column !important;
    justify-content: space-between !important;
    transition: all 0.25s ease !important;
    box-shadow: 0 2px 10px rgba(0,0,0,0.05) !important;
    position: relative !important;
    box-sizing: border-box !important;
    overflow: hidden !important;
}
.cd-rec-card:hover { border-color: var(--dark-gold, #8A681F) !important; box-shadow: 0 6px 18px rgba(138,104,31,0.2) !important; transform: translateY(-2px) !important; }

.cd-rec-img-wrap {
    width: 100% !important;
    height: auto !important;
    min-height: 0 !important;
    max-height: none !important;
    aspect-ratio: 3 / 4 !important;
    border-radius: 8px !important;
    overflow: hidden !important;
    background: #F8F5EE !important;
    position: relative !important;
    flex-shrink: 0 !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
}
.cd-rec-img {
    width: 100% !important;
    height: 100% !important;
    min-height: 100% !important;
    max-height: 100% !important;
    object-fit: cover !important;
    object-position: top center !important;
    display: block !important;
    pointer-events: none !important;
    transition: transform 0.35s ease !important;
}
.cd-rec-card:hover .cd-rec-img { transform: scale(1.05) !important; }

.cd-rec-title {
    font-size: 0.72rem !important;
    font-weight: 700 !important;
    color: var(--dark-text, #24211C) !important;
    white-space: nowrap !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    margin: 6px 0 2px !important;
    line-height: 1.2 !important;
}
.cd-rec-price-row {
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    margin-top: auto !important;
    padding-top: 4px !important;
}
.cd-rec-price { font-size: 0.82rem !important; font-weight: 800 !important; color: var(--dark-gold, #8A681F) !important; }
.cd-rec-add-btn {
    padding: 5px 10px !important;
    border-radius: 20px !important;
    background: linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%) !important;
    border: 1px solid #8A681F !important;
    color: #111827 !important;
    font-family: var(--font-sans, 'Inter', sans-serif) !important;
    font-size: 0.65rem !important;
    font-weight: 800 !important;
    letter-spacing: 0.02em !important;
    cursor: pointer !important;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.4), 0 2px 6px rgba(184,134,11,0.25) !important;
    transition: all 0.2s cubic-bezier(0.34, 1.56, 0.64, 1) !important;
    display: inline-flex !important;
    align-items: center !important;
    gap: 4px !important;
}
.cd-rec-add-btn:hover {
    background: linear-gradient(135deg, #C59312 0%, #DFC04E 50%, #F0D77B 100%) !important;
    transform: translateY(-1px) scale(1.04) !important;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.5), 0 4px 10px rgba(184,134,11,0.4) !important;
}
.cd-rec-add-btn svg {
    width: 10px !important;
    height: 10px !important;
    stroke: currentColor !important;
    stroke-width: 2.8 !important;
    fill: none !important;
}

.cd-qty-btn {
    width: 26px !important;
    height: 26px !important;
    border-radius: 6px !important;
    border: 1px solid #8A681F !important;
    background: #FAF5E8 !important;
    color: #111827 !important;
    font-size: 0.85rem !important;
    font-weight: 800 !important;
    cursor: pointer !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    transition: all 0.2s ease !important;
    box-shadow: 0 1px 3px rgba(0,0,0,0.06) !important;
}
.cd-qty-btn:hover {
    background: linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%) !important;
    color: #111827 !important;
    border-color: #8A681F !important;
    transform: scale(1.08) !important;
}

.cd-remove-btn {
    padding: 4px 10px !important;
    border-radius: 14px !important;
    background: #FEF2F2 !important;
    color: #DC2626 !important;
    border: 1px solid #FECACA !important;
    font-size: 0.68rem !important;
    font-weight: 700 !important;
    cursor: pointer !important;
    transition: all 0.2s ease !important;
    display: inline-flex !important;
    align-items: center !important;
    gap: 4px !important;
    text-decoration: none !important;
    margin-left: auto !important;
}
.cd-remove-btn:hover {
    background: #FEE2E2 !important;
    border-color: #F87171 !important;
    color: #B91C1C !important;
    transform: translateY(-1px) !important;
}
.cd-remove-btn svg {
    width: 11px !important;
    height: 11px !important;
    stroke: currentColor !important;
    stroke-width: 2.2 !important;
    fill: none !important;
}
</style>

<!-- ════════════ CART DRAWER MODAL ════════════ -->
<div class="cart-drawer-backdrop" id="cartDrawerModal" aria-hidden="true" role="dialog" aria-label="Shopping Cart Drawer" inert>
    <div class="cart-drawer-content">
        <div class="cd-header">
            <div style="display:flex; align-items:center; gap:10px;">
                <img src="/assets/images/logo.png" onerror="this.onerror=null; this.src='/assets/images/no-image.svg';" alt="DT Brand's" style="height:28px; width:auto; max-width:120px; object-fit:contain;">
                <div>
                    <h3 class="cd-title" style="margin:0; font-size:0.95rem;">Shopping Bag</h3>
                    <span class="cd-subtitle" id="cartBadgeSub" style="font-size:0.56rem;">0 Luxury Items</span>
                </div>
            </div>
            <button class="cd-close-btn" id="closeCartDrawerBtn" onclick="if(typeof window.closeCartDrawer==='function') window.closeCartDrawer();" aria-label="Close Cart" style="display:inline-flex; align-items:center; justify-content:center;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
        </div>

        <div class="cd-body" id="cartDrawerItemsWrap">
            <!-- Dynamic Items or Animated Empty State rendered via JS -->
        </div>

        <div class="cd-footer">
            <div class="cd-summary-row">
                <span>Subtotal</span>
                <span class="cd-total-val" id="cartTotalVal">₹0</span>
            </div>
            <div class="cd-summary-row cd-shipping">
                <span style="display:inline-flex; align-items:center; gap:5px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path></svg><span>Fast Express Delivery &amp; Fast Exchange</span></span>
                <span class="cd-free-txt">FAST DISPATCH</span>
            </div>
            <button class="cd-checkout-btn" id="cartCheckoutBtn">
                <span>PROCEED TO CHECKOUT</span>
                <svg viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
            </button>
        </div>
    </div>
</div>

<script>
/* ── Cart Drawer Controller with Smooth Auto-Slide & Touch/Mouse Drag ── */
(function() {
    function loadCart() {
        try {
            var raw = localStorage.getItem('dtbrands_cart');
            if (raw !== null) {
                var parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) return parsed;
            }
        } catch(e) {}
        return []; // Always start with empty cart for new visitors
    }

    function parseCartPrice(val) {
        if (typeof val === 'number') return isFinite(val) ? val : 0;
        var num = parseFloat(String(val || '0').replace(/[^0-9.]/g, ''));
        return isFinite(num) ? num : 0;
    }

    function saveCart(cart) {
        try {
            localStorage.setItem('dtbrands_cart', JSON.stringify(cart));
        } catch(e) {}
        window.cartState = cart;
        if (typeof window.updateGlobalBadges === 'function') {
            window.updateGlobalBadges();
        }
        if (typeof window.dtSyncBadges === 'function') {
            window.dtSyncBadges('cart_render');
        }
        if (typeof window.dtSyncCartServer === 'function') {
            window.dtSyncCartServer();
        }
    }

    window.cartState = loadCart();

    /* Auto-Slider Engine for Continuous Slow Motion (runs ONLY while cart drawer is active) */
    var _cartRecRaf = 0;
    window.attachAutoSlider = function(track) {
        if (!track || track._autoSliderAttached) return;
        track._autoSliderAttached = true;

        var isPaused = false;
        var isDown = false;
        var startX = 0;
        var startScrollLeft = 0;
        var scrollSpeed = 0.6;

        function autoStep() {
            var modal = document.getElementById('cartDrawerModal');
            if (!modal || !modal.classList.contains('active') || !track.isConnected) {
                _cartRecRaf = 0;
                return;
            }
            if (!isPaused && !isDown) {
                track.scrollLeft += scrollSpeed;
                if (track.scrollLeft >= track.scrollWidth - track.clientWidth - 1) {
                    track.scrollLeft = 0;
                }
            }
            _cartRecRaf = requestAnimationFrame(autoStep);
        }
        track._startAuto = function() {
            if (_cartRecRaf) cancelAnimationFrame(_cartRecRaf);
            var modal = document.getElementById('cartDrawerModal');
            if (modal && modal.classList.contains('active')) {
                _cartRecRaf = requestAnimationFrame(autoStep);
            }
        };
        track._startAuto();

        /* Desktop Mouse Interaction */
        track.addEventListener('mouseenter', function() { isPaused = true; });
        track.addEventListener('mouseleave', function() {
            if (!isDown) isPaused = false;
            isDown = false;
            track.classList.remove('active-drag');
        });

        track.addEventListener('mousedown', function(e) {
            isDown = true;
            isPaused = true;
            track.classList.add('active-drag');
            startX = e.pageX - track.offsetLeft;
            startScrollLeft = track.scrollLeft;
        });

        window.addEventListener('mouseup', function() {
            if (isDown) {
                isDown = false;
                track.classList.remove('active-drag');
                setTimeout(function() { isPaused = false; }, 1800);
            }
        });

        track.addEventListener('mousemove', function(e) {
            if (!isDown) return;
            e.preventDefault();
            var x = e.pageX - track.offsetLeft;
            var walk = (x - startX) * 1.5;
            track.scrollLeft = startScrollLeft - walk;
        });

        /* Mobile Touch Interaction */
        track.addEventListener('touchstart', function() {
            isPaused = true;
        }, { passive: true });

        track.addEventListener('touchend', function() {
            setTimeout(function() { isPaused = false; }, 2000);
        }, { passive: true });
    };

    window.renderCart = function() {
        var wrap = document.getElementById('cartDrawerItemsWrap');
        var totalValEl = document.getElementById('cartTotalVal');

        if (!wrap) return;

        window.cartState = loadCart();
        var items = window.cartState || [];
        var footer = document.querySelector('.cd-footer');
        var totalPrice = 0;

        if (items.length === 0) {
            if (footer) footer.style.display = 'none';
            if (wrap.dataset.emptyRendered === '1' && document.getElementById('cdRecTrack')) {
                if (totalValEl) totalValEl.textContent = '₹0';
                if (typeof window.updateGlobalBadges === 'function') window.updateGlobalBadges();
                return;
            }
            wrap.dataset.emptyRendered = '1';

            /* Render Animated SVG Empty Cart + Live Catalog Recommendation Slider */
            var products = window.allProducts || window.catalogProducts || window.products || [];

            var fullList = products.slice(0, 6);

            var sliderCardsHtml = fullList.map(function(p) {
                var imgSrc = p.primary_image || p.image || p.img || '/assets/images/no-image.svg';
                var pPr = Math.round(Number(p.effective_price ?? p.price ?? 0));
                return '<div class="cd-rec-card">' +
                    '<a href="/product.php?id=' + p.id + '" class="cd-rec-img-wrap" style="text-decoration:none;display:block;">' +
                        '<img src="' + imgSrc + '" alt="' + (p.name || p.title || 'Ethnic Attire') + '" class="cd-rec-img" loading="lazy" decoding="async" onerror="this.onerror=null; this.src=\'/assets/images/no-image.svg\';" />' +
                    '</a>' +
                    '<h5 class="cd-rec-title"><a href="/product.php?id=' + p.id + '" style="color:inherit;text-decoration:none;">' + (p.name || p.title || 'Ethnic Attire') + '</a></h5>' +
                    '<div class="cd-price-row">' +
                        '<span class="cd-rec-price">' + (pPr > 0 ? '₹' + pPr.toLocaleString('en-IN') : 'Price on request') + '</span>' +
                        '<button class="cd-rec-add-btn" onclick="window.addRecToCart(' + p.id + ')"><svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> <span>ADD</span></button>' +
                    '</div>' +
                '</div>';
            }).join('');

            var recSectionHtml = fullList.length > 0 ? (
                    '<div class="cd-recommend-section">' +
                        '<div class="cd-rec-head">' +
                            '<span style="display:inline-flex; align-items:center; gap:5px;"><svg width="12" height="12" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg><span>TRENDING LUXURY PICKS</span></span>' +
                            '<span style="font-size:0.65rem; opacity:0.8;">SWIPE &rsaquo;</span>' +
                        '</div>' +
                        '<div class="cd-rec-track" id="cdRecTrack">' +
                            sliderCardsHtml +
                        '</div>' +
                    '</div>'
            ) : '';

            wrap.innerHTML =
                '<div class="cd-empty-container">' +
                    '<div class="cd-empty-icon-wrap">' +
                        '<div class="cd-empty-glow-ring"></div>' +
                        '<svg class="cd-empty-svg" viewBox="0 0 24 24">' +
                            '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path>' +
                            '<line x1="3" y1="6" x2="21" y2="6"></line>' +
                            '<path d="M16 10a4 4 0 0 1-8 0"></path>' +
                        '</svg>' +
                    '</div>' +
                    '<h4 class="cd-empty-title">YOUR BAG IS EMPTY</h4>' +
                    '<p class="cd-empty-desc">Discover our handcrafted ethnic luxury collection & elevate your wardrobe.</p>' +
                    '<button class="cd-explore-btn" onclick="window.closeCartDrawer(); window.location.href=\'/shop.php\';">' +
                        '<span>EXPLORE COLLECTION</span> <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>' +
                    '</button>' +
                    '<div class="cd-quick-cats">' +
                        '<a href="/shop.php?category=Saree" class="cd-quick-chip">Banarasi Sarees</a>' +
                        '<a href="/shop.php?category=Lehenga" class="cd-quick-chip">Bridal Lehengas</a>' +
                        '<a href="/shop.php?category=Kurti" class="cd-quick-chip">Kurti Sets</a>' +
                        '<a href="/shop.php?category=Gown" class="cd-quick-chip">Ethnic Gowns</a>' +
                    '</div>' +
                    recSectionHtml +

                    '<div class="cd-atelier-foot">' +
                        '<div class="cd-atelier-pill"><strong>Silk Mark</strong><span>100% Certified</span></div>' +
                        '<div class="cd-atelier-pill"><strong>Surat Mill</strong><span>Direct Pricing</span></div>' +
                        '<div class="cd-atelier-pill"><strong>Pan-India</strong><span>Fast Dispatch</span></div>' +
                    '</div>' +
                '</div>';

            /* Initialize Auto Slider with Mouse and Touch Support */
            setTimeout(function() {
                var track = document.getElementById('cdRecTrack');
                if (track) {
                    track.scrollLeft = 0;
                    window.attachAutoSlider(track);
                }
            }, 60);

        } else {
            wrap.dataset.emptyRendered = '0';
            if (footer) footer.style.display = 'flex';
            var html = '';
            var totalPrice = 0;
            var escCd = function(s) {
                return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
            };
            var liveCatList = (Array.isArray(window.allProducts) && window.allProducts.length ? window.allProducts : []) ||
                (Array.isArray(window.shopProductsData) ? window.shopProductsData : []);
            items.forEach(function(item, idx) {
                var pid = parseInt(item.product_id || item.id, 10) || 0;
                var liveProd = liveCatList.find(function(lp) { return lp && parseInt(lp.id, 10) === pid; }) || null;
                var isFullSet = String(item.selling_type || item.product_type || (liveProd && liveProd.selling_type) || '').toLowerCase() === 'full_set';
                var liveActiveVars = (liveProd && Array.isArray(liveProd.variants))
                    ? liveProd.variants.filter(function(v) { return v && String(v.status || 'active').toLowerCase() === 'active'; })
                    : [];
                var fsPieces = isFullSet
                    ? Math.max(1, parseInt(item.full_set_pieces || (liveProd && (liveProd.full_set_pieces || liveProd.moq_full_set)) || liveActiveVars.length || 1, 10) || 1)
                    : 1;
                var itemMcq = isFullSet ? 1 : Math.max(1, parseInt(item.mcq || (liveProd && liveProd.wholesaler_mcq) || 1, 10) || 1);
                var qty = Math.max(1, parseInt(item.qty || item.quantity || 1, 10) || 1);
                var rawPrice = parseCartPrice(item.price);
                var perPiece = parseCartPrice(item.per_piece_price || 0);
                var setPrice = rawPrice;
                if (isFullSet && fsPieces > 1) {
                    var liveUnit = liveProd ? parseCartPrice(liveProd.effective_price || liveProd.price || 0) : 0;
                    // Auto-repair stale cached items where price held per-piece rate (e.g. 999 instead of 999*2=1998)
                    if (perPiece <= 0 && liveUnit > 0 && Math.abs(rawPrice - liveUnit) < 1) {
                        perPiece = liveUnit;
                        setPrice = Math.round(liveUnit * fsPieces * 100) / 100;
                        item.price = setPrice;
                        item.per_piece_price = perPiece;
                        item.full_set_pieces = fsPieces;
                    } else if (perPiece <= 0) {
                        perPiece = Math.round((setPrice / fsPieces) * 100) / 100;
                    }
                }
                var lineTotal = setPrice * qty;
                totalPrice += lineTotal;
                var oldBase = parseCartPrice(item.old_price || 0);
                if (isFullSet && fsPieces > 1 && liveProd) {
                    var liveOld = parseCartPrice(liveProd.old_price || liveProd.mrp || 0);
                    if (liveOld > 0 && Math.abs(oldBase - liveOld) < 1) oldBase = Math.round(liveOld * fsPieces * 100) / 100;
                }
                var imgUrl = item.image || item.img || (liveProd && (liveProd.primary_image || liveProd.image)) || '/assets/images/no-image.svg';

                var badgeHtml = isFullSet
                    ? '<span style="display:inline-flex;align-items:center;gap:4px;font-size:0.6rem;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#181410;background:linear-gradient(135deg,#f8de88,#c5a028);border-radius:999px;padding:2px 8px;margin-bottom:3px;width:fit-content;">Full Set • ' + fsPieces + ' pcs/set</span>'
                    : (itemMcq > 1
                        ? '<span style="display:inline-flex;align-items:center;gap:4px;font-size:0.6rem;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#7c5c16;background:#faf3e0;border:1px solid #d4af37;border-radius:999px;padding:2px 8px;margin-bottom:3px;width:fit-content;">MCQ Lot • ' + itemMcq + ' pcs</span>'
                        : '');
                var metaParts = [];
                if (isFullSet) {
                    metaParts.push((qty * fsPieces) + ' pcs total');
                    if (perPiece > 0) metaParts.push('₹' + Math.round(perPiece).toLocaleString('en-IN') + '/pc');
                } else {
                    if (item.size) metaParts.push('Size: ' + escCd(item.size));
                    if (item.color) metaParts.push('Color: ' + escCd(item.color));
                    if (itemMcq > 1 && perPiece > 0) metaParts.push('₹' + Math.round(perPiece).toLocaleString('en-IN') + '/pc');
                }
                var qtyLabel = isFullSet ? (qty + (qty === 1 ? ' Set' : ' Sets')) : (itemMcq > 1 ? (qty + ' pcs') : String(qty));

                html += '<div class="cd-item" data-index="' + idx + '">' +
                    '<img src="' + escCd(imgUrl) + '" alt="' + escCd(item.name || 'Product') + '" class="cd-item-img" onerror="this.onerror=null; this.src=\'/assets/images/no-image.svg\';" />' +
                    '<div class="cd-item-info">' +
                        badgeHtml +
                        '<h4 class="cd-item-title">' + escCd(item.name || 'Ethnic Wear') + '</h4>' +
                        (metaParts.length ? '<span class="cd-item-meta">' + metaParts.join(' &bull; ') + '</span>' : '') +
                        '<div class="cd-price-row">' +
                            '<span class="cd-item-price">₹' + Math.round(lineTotal).toLocaleString('en-IN') + '</span>' +
                            (oldBase * qty > lineTotal ? '<span class="cd-item-old">₹' + Math.round(oldBase * qty).toLocaleString('en-IN') + '</span>' : '') +
                        '</div>' +
                        '<div class="cd-qty-wrap">' +
                            '<button type="button" class="cd-qty-btn cd-minus-btn" onclick="window.updateCartQty(' + idx + ', -1)" title="Decrease Quantity"><svg viewBox="0 0 24 24" width="10" height="10" stroke="currentColor" stroke-width="3" fill="none"><line x1="5" y1="12" x2="19" y2="12"></line></svg></button>' +
                            '<span class="cd-qty-num" style="min-width:auto;padding:0 8px;">' + escCd(qtyLabel) + '</span>' +
                            '<button type="button" class="cd-qty-btn cd-plus-btn" onclick="window.updateCartQty(' + idx + ', 1)" title="Increase Quantity"><svg viewBox="0 0 24 24" width="10" height="10" stroke="currentColor" stroke-width="3" fill="none"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg></button>' +
                            '<button type="button" class="cd-remove-btn" onclick="window.removeFromCart(' + idx + ')"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg> <span>Remove</span></button>' +
                        '</div>' +
                    '</div>' +
                '</div>';
            });
            var srvWarnHtml = '';
            if (window.DT_CART_SERVER_VALIDATION && Array.isArray(window.DT_CART_SERVER_VALIDATION.warnings) && window.DT_CART_SERVER_VALIDATION.warnings.length > 0) {
                srvWarnHtml = '<div style="background:#FFFBEB;border:1px solid #FCD34D;color:#92400E;border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:12px;font-weight:600;">' +
                    window.DT_CART_SERVER_VALIDATION.warnings.map(function(w) { return String(w).replace(/</g, '&lt;'); }).join('<br>') +
                    '</div>';
            }
            wrap.innerHTML = srvWarnHtml + html;
        }

        if (totalValEl) totalValEl.textContent = '₹' + Math.round(totalPrice).toLocaleString('en-IN');

        /* Synchronize all header and sheet badges */
        if (typeof window.updateGlobalBadges === 'function') {
            window.updateGlobalBadges();
        }
    };

    window.addRecToCart = function(productId) {
        var products = window.allProducts || window.catalogProducts || window.products || [];
        var p = products.find(function(x) { return x && (x.id == productId || String(x.id) === String(productId)); });
        if (!p) return;

        var u = window.DT_LOGGED_USER || window.DT_AUTH_USER || {};
        var role = String(window.DT_USER_ROLE || window.currentUserRole || u.role || u.type || (window.isWholesaleUser ? 'wholesale' : '') || '').trim().toLowerCase();
        if (!role && window.location) {
            if (/wholesale/i.test(window.location.pathname)) role = 'wholesale';
            else if (/retailer/i.test(window.location.pathname)) role = 'retailer';
            else if (/reseller/i.test(window.location.pathname)) role = 'reseller';
        }
        if (role === 'wholesaler') role = 'wholesale';
        var tradeOk = role === 'wholesale' || role === 'retailer' || role === 'admin';
        var isFullSet = String(p.selling_type || '').toLowerCase() === 'full_set';

        if (isFullSet) {
            if (!tradeOk) {
                if (typeof window.showToast === 'function') window.showToast('Full Set lots are for Retailers & Wholesalers only.');
                return;
            }
            var vars = Array.isArray(p.variants) ? p.variants.filter(function(v) { return v && String(v.status || 'active').toLowerCase() === 'active'; }) : [];
            var fsPcs = Math.max(1, parseInt(p.full_set_pieces || p.moq_full_set || vars.length || 1, 10) || 1);
            if (typeof window.dtAddToCart === 'function') {
                window.dtAddToCart(p, { qty: 1, full_set_pieces: fsPcs, size: 'Full Set', color: 'All Colors', openDrawer: true });
            }
            return;
        }
        if (role === 'wholesale') {
            var wsVars = Array.isArray(p.variants) ? p.variants.filter(function(v) { return v && String(v.status || 'active').toLowerCase() === 'active'; }) : [];
            var mcq = Math.max(1, parseInt(p.wholesaler_mcq || p.moq_single || p.moq || 1, 10) || 1);
            if (wsVars.length > 0 && mcq <= 1) {
                mcq = Math.max(1, wsVars.reduce(function(s, v) { return s + Math.max(1, parseInt(v.mcq_ratio || 1, 10) || 1); }, 0));
            }
            var cCnt = (Array.isArray(p.colors) ? p.colors : []).filter(function(c) { return String(c || '').trim(); }).length;
            var sCnt = (Array.isArray(p.sizes || p.size) ? (p.sizes || p.size) : []).filter(function(s) { return String(s || '').trim(); }).length;
            if (typeof window.dtAddToCart === 'function') {
                window.dtAddToCart(p, {
                    qty: mcq,
                    mcq: mcq,
                    lot_type: 'single',
                    color: cCnt > 0 ? ('All Colors (' + cCnt + ')') : '',
                    size: sCnt > 0 ? ('All Sizes (' + sCnt + ')') : '',
                    openDrawer: true
                });
            }
            return;
        }
        // Single-piece for Retailer / Reseller / Customer / Guest: open option picker if multiple options exist
        var optVars = Array.isArray(p.variants) ? p.variants.filter(function(v) { return v && String(v.status || 'active').toLowerCase() === 'active'; }) : [];
        var cLen = (Array.isArray(p.colors) ? p.colors : []).filter(function(c) { return String(c || '').trim(); }).length;
        var sLen = (Array.isArray(p.sizes || p.size) ? (p.sizes || p.size) : []).filter(function(s) { return String(s || '').trim(); }).length;
        if (optVars.length > 1 || cLen > 1 || sLen > 1) {
            var qvFn = window.openQuickViewModal || window.openQuickView || window.openQV;
            if (typeof window.closeCartDrawer === 'function') window.closeCartDrawer();
            if (typeof qvFn === 'function') { qvFn(p.id); return; }
            window.location.href = '/product.php?id=' + encodeURIComponent(p.id);
            return;
        }
        if (typeof window.dtAddToCart === 'function') {
            window.dtAddToCart(p, { qty: 1, openDrawer: true });
        } else if (typeof window.addToCart === 'function') {
            window.addToCart(p);
        }
    };

    window.updateCartQty = function(idx, delta) {
        if (!window.cartState || !window.cartState[idx]) return;
        var row = window.cartState[idx];
        var isFs = String(row.selling_type || row.product_type || '').toLowerCase() === 'full_set';
        var step = isFs ? 1 : Math.max(1, parseInt(row.mcq, 10) || 1);
        var curQty = parseInt(row.qty || row.quantity || 1, 10) || 1;
        row.qty = curQty + delta * step;
        if (row.qty <= 0) {
            window.cartState.splice(idx, 1);
        }
        saveCart(window.cartState);
        window.renderCart();
    };

    window.removeFromCart = function(idx) {
        if (!window.cartState[idx]) return;
        window.cartState.splice(idx, 1);
        saveCart(window.cartState);
        window.renderCart();
        if (typeof window.showToast === 'function') window.showToast('Item removed from bag');
    };

    window.addToCart = function(productOrId, size, color, qty) {
        if (!productOrId) return;
        var product = productOrId;
        if (typeof productOrId === 'number' || typeof productOrId === 'string') {
            var products = window.allProducts || window.catalogProducts || window.products || [];
            var found = products.find(function(x) { return String(x.id) === String(productOrId); });
            if (!found) {
                try {
                    var rec = JSON.parse(localStorage.getItem('dtbrands_recently_viewed') || '[]');
                    found = rec.find(function(x) { return String(x.id) === String(productOrId); });
                } catch {
                    // Ignore localStorage error
                }
            }
            product = found;
        }
        if (!product) return;

        // Use role-based price from product data
        var unitPrice = product.price || product.effective_price || product.effective_customer_price || product.effective_retail_price || product.effective_wholesale_price || product.effective_reseller_price || 0;
        // If price not available in product, fall back to retail_price - sale_discount
        if (!unitPrice || unitPrice === 0) {
            var saleDisc = product.sale_discount || product.sale_price || 0;
            var retail = product.retail_price || product.price || 0;
            unitPrice = Math.max(0, retail - saleDisc);
        }

        var addQty = 1;
        var chosenSize = '';
        var chosenColor = '';

        if (typeof size === 'object' && size !== null) {
            addQty = parseInt(size.qty, 10) || 1;
            chosenSize = size.size || (Array.isArray(product.size) ? product.size[0] : product.size) || (Array.isArray(product.sizes) ? product.sizes[0] : '') || 'Free Size';
            chosenColor = size.color || (Array.isArray(product.colors) ? product.colors[0] : product.color) || 'Standard';
        } else {
            addQty = parseInt(qty, 10) || 1;
            chosenSize = size || (Array.isArray(product.size) ? product.size[0] : product.size) || (Array.isArray(product.sizes) ? product.sizes[0] : '') || 'Free Size';
            chosenColor = color || (Array.isArray(product.colors) ? product.colors[0] : product.color) || 'Standard';
        }

        var imgPath = product.image || product.img || (Array.isArray(product.images) && product.images[0]) || '/assets/images/product1.webp';
        var pVariantId = (product && product.variant_id) ? parseInt(product.variant_id) : (typeof size === 'object' && size && size.variant_id ? parseInt(size.variant_id) : null);
        var pProdId = parseInt(product.product_id || product.id);
        var pSku = (product && product.sku) || (typeof size === 'object' && size && size.sku ? size.sku : '') || '';
        var pType = product.product_type || (product.selling_type === 'set' ? 'full_set' : 'single_piece');
        var pSellingType = product.selling_type || (pType === 'full_set' ? 'set' : 'single');

        var existing = window.cartState.find(function(item) {
            if (pVariantId && item.variant_id) {
                return parseInt(item.variant_id) === pVariantId;
            }
            return (parseInt(item.id || item.product_id) === pProdId) && item.size == chosenSize && item.color == chosenColor;
        });

        var itemMcq = (typeof size === 'object' && size && size.mcq) ? parseInt(size.mcq, 10) : (product.mcq || product.wholesaler_mcq ? parseInt(product.mcq || product.wholesaler_mcq, 10) : 1);

        if (existing) {
            existing.qty += addQty;
            if (pVariantId && !existing.variant_id) existing.variant_id = pVariantId;
            if (pSku && !existing.sku) existing.sku = pSku;
            if (pType && !existing.product_type) existing.product_type = pType;
            if (pSellingType && !existing.selling_type) existing.selling_type = pSellingType;
            if (!existing.mcq || existing.mcq < itemMcq) existing.mcq = itemMcq;
        } else {
            window.cartState.push({
                id:           pProdId,
                product_id:   pProdId,
                variant_id:   pVariantId,
                product_type: pType,
                selling_type: pSellingType,
                sku:          pSku,
                name: product.name || product.title || 'Ethnic Attire',
                price: unitPrice,
                old_price: product.old_price ? parseInt(String(product.old_price).replace(/[^0-9]/g, ''), 10) : null,
                image: imgPath,
                size: chosenSize,
                color: chosenColor,
                qty: addQty,
                mcq: itemMcq
            });
        }
        saveCart(window.cartState);
        window.renderCart();
        if (typeof window.showToast === 'function') {
            window.showToast('Added ' + (product.name || 'item') + ' to bag', 'cart');
        }
        window.openCartDrawer();
    };

    /* Direct 1-Click Add To Cart Alias */
    window.directAddToCart = function(productOrId, size, color, qty) {
        window.addToCart(productOrId, size, color, qty);
    };

    window.openCartDrawer = function() {
        var modal = document.getElementById('cartDrawerModal');
        if (modal) {
            modal.removeAttribute('inert');
            modal.classList.add('active');
            modal.setAttribute('aria-hidden', 'false');
            modal.style.setProperty('display', 'flex', 'important');
            modal.style.setProperty('opacity', '1', 'important');
            modal.style.setProperty('visibility', 'visible', 'important');
            modal.style.setProperty('pointer-events', 'auto', 'important');
            if (typeof window.dtSyncBodyScrollLock === 'function') {
                window.dtSyncBodyScrollLock();
            } else {
                document.body.style.overflow = 'hidden';
            }
            if (typeof window.renderCart === 'function') {
                window.renderCart();
            }
            setTimeout(function() {
                var t = document.getElementById('cdRecTrack');
                if (t) {
                    t.scrollLeft = 0;
                    if (typeof t._startAuto === 'function') t._startAuto();
                }
            }, 20);
        }
    };

    window.closeCartDrawer = function() {
        var modal = document.getElementById('cartDrawerModal');
        if (modal) {
            if (document.activeElement && modal.contains(document.activeElement)) {
                document.activeElement.blur();
            }
            modal.classList.remove('active');
            modal.setAttribute('aria-hidden', 'true');
            modal.setAttribute('inert', '');
            modal.style.removeProperty('display');
            modal.style.removeProperty('opacity');
            modal.style.removeProperty('visibility');
            modal.style.removeProperty('pointer-events');
            if (typeof window.dtSyncBodyScrollLock === 'function') {
                window.dtSyncBodyScrollLock();
            } else {
                document.body.style.overflow = '';
            }
        }
    };

    window.openCart = window.openCartDrawer;
    window.closeCart = window.closeCartDrawer;

    /* Comprehensive Multi-Page Global Badge Sync Helper */
    window.updateGlobalBadges = function() {
        var cartList = loadCart();
        var wishList = [];
        try { wishList = JSON.parse(localStorage.getItem('dtbrands_wishlist') || '[]') || []; } catch(e) { wishList = []; }
        window.cartState = cartList;
        window.wishlistState = wishList;

        var cartQty = cartList.reduce(function(sum, item) { return sum + (parseInt(item.qty || item.quantity, 10) || 1); }, 0);
        var wishQty = wishList.length;

        /* 1. Header Cart Badges */
        ['cartBadge', 'pdpCartCount', 'headerCartBadge', 'mobileCartBadge', 'wsCartBadge'].forEach(function(id) {
            var el = document.getElementById(id);
            if (el) {
                el.textContent = cartQty;
                el.style.display = cartQty > 0 ? 'flex' : 'none';
            }
        });

        /* 2. Header & Mobile Bottom Wishlist Badges */
        ['wishlistBadge', 'pdpWishlistCount', 'smartWishlistBadge', 'shopSmartWishlistBadge', 'mobileWishBadge', 'wsWishlistBadge'].forEach(function(id) {
            var el = document.getElementById(id);
            if (el) {
                el.textContent = wishQty;
                el.style.display = wishQty > 0 ? 'flex' : 'none';
            }
        });

        /* 3. Mobile Options Labels */
        var moreCartLabel = document.getElementById('moreCartLabel');
        if (moreCartLabel) {
            moreCartLabel.textContent = 'My Cart (' + cartQty + ' Item' + (cartQty === 1 ? '' : 's') + ')';
        }

        var moreWishlistLabel = document.getElementById('moreWishlistLabel');
        if (moreWishlistLabel) {
            moreWishlistLabel.textContent = 'My Wishlist (' + wishQty + ' Item' + (wishQty === 1 ? '' : 's') + ')';
        }

        /* 4. Subheader Labels */
        var cartBadgeSub = document.getElementById('cartBadgeSub');
        if (cartBadgeSub) {
            cartBadgeSub.textContent = cartQty + ' Luxury Item' + (cartQty === 1 ? '' : 's');
        }

        var wishlistBadgeSub = document.getElementById('wishlistBadgeSub');
        if (wishlistBadgeSub) {
            wishlistBadgeSub.textContent = wishQty + ' Saved Item' + (wishQty === 1 ? '' : 's');
        }

        /* 5. Checkout Item Counter */
        var coItemCount = document.getElementById('coItemCount');
        if (coItemCount) {
            coItemCount.textContent = cartQty;
        }

        /* 6. Product Cards Wishlist Sync */
        document.querySelectorAll('.card-wishlist-btn, .rec-wishlist-btn, .deal-card-wish-btn').forEach(function(btn) {
            var id = btn.dataset.id;
            var isWish = wishList.some(function(w) { return w.id == id || String(w.id) === String(id); });
            btn.classList.toggle('active', isWish);
            btn.setAttribute('aria-pressed', isWish ? 'true' : 'false');
            var path = btn.querySelector('svg path');
            if (path) {
                path.setAttribute('fill', isWish ? '#DC2626' : 'none');
                path.setAttribute('stroke', isWish ? '#DC2626' : 'currentColor');
            }
        });
    };

    /* Bind events on DOM Load */
    document.addEventListener('DOMContentLoaded', function() {
        window.renderCart();

        var closeBtn = document.getElementById('closeCartDrawerBtn');
        if (closeBtn) closeBtn.addEventListener('click', window.closeCartDrawer);

        var modal = document.getElementById('cartDrawerModal');
        if (modal) {
            modal.addEventListener('click', function(e) {
                if (e.target === modal) window.closeCartDrawer();
            });
        }

        var checkoutBtn = document.getElementById('cartCheckoutBtn');
        if (checkoutBtn) {
            checkoutBtn.addEventListener('click', function() {
                if (!window.cartState || window.cartState.length === 0) {
                    if (typeof window.showToast === 'function') window.showToast('Your bag is currently empty!');
                    return;
                }
                if (typeof window.closeCartDrawer === 'function') window.closeCartDrawer();
                if (typeof window.openCheckout === 'function') {
                    window.openCheckout();
                } else if (typeof window.openCheckoutModal === 'function') {
                    window.openCheckoutModal();
                } else {
                    window.location.href = '/checkout';
                }
            });
        }
    });

    /* Initial sync call */
    setTimeout(function() {
        window.renderCart();
    }, 50);
})();
</script>

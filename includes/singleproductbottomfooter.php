<?php
/**
 * singleproductbottomfooter.php — PARTIAL INCLUDE
 * Dedicated Mobile Sticky Action Bar for Single Product Page (PDP)
 * Features High-Converting Mobile Bottom Bar with Add to Bag, Buy Now, and Modal Auto-Hide
 */
?>
<style>
/* ── Mobile Sticky Bottom Action Bar ─────────────────────────────── */
.pdp-mobile-bottom-bar {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 9990 !important;
    background: rgba(255, 255, 255, 0.98);
    border-top: 1.5px solid var(--gold-border, rgba(138,104,31,0.25));
    box-shadow: 0 -4px 20px rgba(0,0,0,0.12);
    padding: 6px 10px calc(6px + env(safe-area-inset-bottom, 0px));
    display: none;
    align-items: center;
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    pointer-events: auto !important;
    transform: translateY(0);
    opacity: 1;
    visibility: visible;
    transition: transform 0.25s cubic-bezier(0.25, 1, 0.5, 1), opacity 0.2s ease, visibility 0.2s ease;
    will-change: transform, opacity;
}

@media (max-width: 768px) {
    .pdp-mobile-bottom-bar {
        display: flex !important;
    }
    /* Add padding to page bottom when master footer is absent, and clear sticky bar above master footer bottom on mobile */
    body:not(:has(.dt-master-footer)) .pdp-main-wrapper {
        padding-bottom: calc(68px + env(safe-area-inset-bottom, 0px)) !important;
    }
    body:has(.dt-master-footer) {
        padding-bottom: 0 !important;
    }
    body:has(#pdpMobileBar) .dt-master-footer {
        padding-bottom: calc(74px + env(safe-area-inset-bottom, 0px)) !important;
    }
}
@media (min-width: 769px) {
    .pdp-mobile-bottom-bar {
        display: none !important;
    }
    body:has(.pdp-main-wrapper) .pdp-mobile-bottom-bar {
        display: flex !important;
        left: 50%;
        right: auto;
        bottom: 14px;
        transform: translateX(-50%);
        width: min(560px, calc(100vw - 32px));
        padding: 10px 14px;
        border: 1.5px solid rgba(212, 175, 55, 0.52);
        border-radius: 16px;
        background: rgba(255, 253, 248, 0.96);
        box-shadow: 0 14px 38px rgba(24, 21, 18, 0.2), 0 0 0 1px rgba(212, 175, 55, 0.14);
    }
    body:has(.pdp-main-wrapper) .pdp-mobile-bottom-bar.hide-for-modal,
    body.pdp-popup-active:has(.pdp-main-wrapper) .pdp-mobile-bottom-bar,
    body.modal-open:has(.pdp-main-wrapper) .pdp-mobile-bottom-bar,
    body.drawer-open:has(.pdp-main-wrapper) .pdp-mobile-bottom-bar,
    body.cart-open:has(.pdp-main-wrapper) .pdp-mobile-bottom-bar,
    body.wishlist-open:has(.pdp-main-wrapper) .pdp-mobile-bottom-bar,
    body.qv-open:has(.pdp-main-wrapper) .pdp-mobile-bottom-bar,
    body.qv-modal-open:has(.pdp-main-wrapper) .pdp-mobile-bottom-bar,
    body.reels-open:has(.pdp-main-wrapper) .pdp-mobile-bottom-bar,
    body.dt-ai-open:has(.pdp-main-wrapper) .pdp-mobile-bottom-bar {
        transform: translateX(-50%) translateY(140%) !important;
    }
    body:has(.pdp-main-wrapper) .dt-master-footer {
        padding-bottom: 92px !important;
    }
    body:not(:has(.dt-master-footer)):has(.pdp-main-wrapper) .pdp-main-wrapper {
        padding-bottom: 92px !important;
    }
}

.pdp-mobile-bottom-bar.is-hidden-for-gate {
    display: none !important;
}
.pdp-mob-atc-btn:disabled,
.pdp-mob-buy-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
    filter: grayscale(0.35);
}

/* ── Auto-Hide Sticky Bottom Bar When ANY Modal / Drawer / Popup is Open ── */
body.pdp-popup-active .pdp-mobile-bottom-bar,
body.modal-open .pdp-mobile-bottom-bar,
body.drawer-open .pdp-mobile-bottom-bar,
body.cart-open .pdp-mobile-bottom-bar,
body.wishlist-open .pdp-mobile-bottom-bar,
body.qv-open .pdp-mobile-bottom-bar,
body.qv-modal-open .pdp-mobile-bottom-bar,
body.reels-open .pdp-mobile-bottom-bar,
body.dt-ai-open .pdp-mobile-bottom-bar,
.pdp-mobile-bottom-bar.hide-for-modal {
    transform: translateY(120%) !important;
    opacity: 0 !important;
    pointer-events: none !important;
    visibility: hidden !important;
}

.pdp-mob-btn-group {
    display: flex;
    width: 100%;
    gap: 8px;
}
.pdp-mob-atc-btn {
    flex: 1;
    height: 44px;
    border-radius: 10px;
    border: 1px solid #8A681F;
    background: linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%);
    color: #111827;
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: 0.78rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    cursor: pointer;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.4), 0 2px 8px rgba(184,134,11,0.28);
    transition: all 0.2s ease;
}
.pdp-mob-atc-btn:hover, .pdp-mob-atc-btn:active {
    background: linear-gradient(135deg, #C59312 0%, #DFC04E 50%, #F0D77B 100%);
    transform: scale(0.98);
}
.pdp-mob-atc-btn svg {
    width: 15px;
    height: 15px;
    stroke: #111827;
    fill: none;
    stroke-width: 2.2;
    animation: pdpBagSwing 2.4s infinite ease-in-out;
    transform-origin: top center;
    flex-shrink: 0;
}
@keyframes pdpBagSwing {
    0%, 100% { transform: rotate(0deg); }
    15% { transform: rotate(-14deg); }
    30% { transform: rotate(14deg); }
    45% { transform: rotate(-8deg); }
    60% { transform: rotate(8deg); }
    75% { transform: rotate(0deg); }
}

.pdp-mob-buy-btn {
    flex: 1;
    height: 44px;
    border-radius: 10px;
    border: 1.2px solid #8A681F;
    background: linear-gradient(135deg, #181512 0%, #2A241E 100%);
    color: #FAF5E8;
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: 0.78rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    cursor: pointer;
    box-shadow: 0 3px 12px rgba(0,0,0,0.3);
    transition: all 0.2s ease;
}
.pdp-mob-buy-btn:hover, .pdp-mob-buy-btn:active {
    border-color: #D4AF37;
    background: linear-gradient(135deg, #241F1A 0%, #383028 100%);
    transform: scale(0.98);
}
.pdp-mob-buy-btn svg {
    width: 14px;
    height: 14px;
    fill: currentColor;
    stroke: currentColor;
    stroke-width: 1;
    animation: pdpBoltPulse 1.6s infinite ease-in-out;
    flex-shrink: 0;
}
@keyframes pdpBoltPulse {
    0%, 100% { transform: scale(1); filter: drop-shadow(0 0 1px rgba(255,255,255,0.6)); }
    50% { transform: scale(1.26); filter: drop-shadow(0 0 5px rgba(255,255,255,0.95)); }
}

/* ── Luxury Option Selection Action Sheet (Color / Size / Qty Popup) ── */
#pdpActionSheetModal.pdp-modal-overlay {
    position: fixed;
    inset: 0;
    z-index: 999990;
    background: rgba(15, 13, 10, 0.62);
    backdrop-filter: blur(7px);
    -webkit-backdrop-filter: blur(7px);
    display: none;
    align-items: center;
    justify-content: center;
    padding: 16px;
    box-sizing: border-box;
}
#pdpActionSheetModal.pdp-modal-overlay.open {
    display: flex !important;
    animation: pdpSheetFade 0.2s ease both;
}
@keyframes pdpSheetFade {
    from { opacity: 0; }
    to { opacity: 1; }
}
.pdp-sheet-card {
    position: relative;
    width: 100%;
    max-width: 480px;
    max-height: min(88vh, 720px);
    background: #FFFEFB;
    border: 1.5px solid rgba(212, 175, 55, 0.55);
    border-radius: 20px;
    box-shadow: 0 26px 70px rgba(0, 0, 0, 0.42), 0 0 0 1px rgba(212, 175, 55, 0.12);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    color: #181512;
    font-family: var(--font-sans, 'Inter', sans-serif);
    animation: pdpSheetPop 0.26s cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes pdpSheetPop {
    from { opacity: 0; transform: translateY(18px) scale(0.97); }
    to { opacity: 1; transform: translateY(0) scale(1); }
}
.pdp-sheet-handle {
    display: none;
    width: 42px;
    height: 4px;
    border-radius: 999px;
    background: rgba(138, 104, 31, 0.32);
    margin: 10px auto 2px;
    flex-shrink: 0;
}
.pdp-sheet-head {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 16px 12px;
    border-bottom: 1px solid rgba(212, 175, 55, 0.22);
    background: linear-gradient(180deg, #FAF5EA 0%, #FFFEFB 100%);
    flex-shrink: 0;
}
.pdp-sheet-thumb {
    width: 60px;
    height: 76px;
    border-radius: 10px;
    object-fit: cover;
    border: 1.5px solid rgba(212, 175, 55, 0.45);
    background: #F3EFE6;
    flex-shrink: 0;
}
.pdp-sheet-head-info {
    flex: 1;
    min-width: 0;
}
.pdp-sheet-title {
    margin: 0 0 4px;
    font-size: 0.96rem;
    font-weight: 800;
    color: #181512;
    line-height: 1.25;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.pdp-sheet-price-row {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 5px;
}
.pdp-sheet-price {
    font-size: 1.12rem;
    font-weight: 900;
    color: #181512;
}
.pdp-sheet-mrp {
    font-size: 0.8rem;
    color: #9CA3AF;
    text-decoration: line-through;
    font-weight: 600;
}
.pdp-sheet-disc {
    font-size: 0.68rem;
    font-weight: 800;
    color: #15803D;
    background: #ECFDF5;
    border: 1px solid #BBF7D0;
    padding: 1px 6px;
    border-radius: 999px;
}
.pdp-sheet-meta-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
}
.pdp-sheet-sku {
    font-size: 0.66rem;
    font-weight: 700;
    color: #6B7280;
    background: #F3F4F6;
    padding: 2px 7px;
    border-radius: 999px;
    letter-spacing: 0.03em;
}
.pdp-sheet-stock {
    font-size: 0.68rem;
    font-weight: 800;
    padding: 2px 8px;
    border-radius: 999px;
}
.pdp-sheet-stock.ok {
    color: #15803D;
    background: #ECFDF5;
    border: 1px solid #BBF7D0;
}
.pdp-sheet-stock.bad {
    color: #B91C1C;
    background: #FEF2F2;
    border: 1px solid #FECACA;
}
.pdp-sheet-close {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    border: 1px solid rgba(138, 104, 31, 0.28);
    background: #FFFFFF;
    color: #181512;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
    align-self: flex-start;
    transition: all 0.18s ease;
}
.pdp-sheet-close:hover {
    background: #181512;
    color: #F8D67A;
    border-color: #D4AF37;
}
.pdp-sheet-body {
    padding: 14px 16px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
    -webkit-overflow-scrolling: touch;
}
.pdp-sheet-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 9px;
}
.pdp-sheet-label {
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: #4B5563;
}
.pdp-sheet-label strong {
    color: #8A681F;
    font-weight: 800;
}
.pdp-sheet-size-chart-btn {
    border: none;
    background: transparent;
    color: #8A681F;
    font-size: 0.7rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    cursor: pointer;
    padding: 2px 4px;
    text-decoration: underline;
    text-underline-offset: 2px;
}
.pdp-sheet-swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
}
.pdp-sheet-swatches .pdp-color-btn {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    border: 2px solid rgba(24, 21, 18, 0.16);
    padding: 0;
    position: relative;
    cursor: pointer;
    transition: transform 0.16s ease, box-shadow 0.16s ease;
}
.pdp-sheet-swatches .pdp-color-btn.active {
    border-color: #181512;
    box-shadow: 0 0 0 2px #FFFEFB, 0 0 0 4px #D4AF37;
    transform: scale(1.08);
}
.pdp-sheet-sizes {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}
.pdp-sheet-sizes .pdp-size-btn {
    min-width: 56px;
    height: 38px;
    padding: 0 14px;
    border-radius: 10px;
    border: 1.5px solid #D6D3D1;
    background: #FFFFFF;
    color: #181512;
    font-size: 0.8rem;
    font-weight: 800;
    cursor: pointer;
    transition: all 0.16s ease;
}
.pdp-sheet-sizes .pdp-size-btn.active {
    border-color: #D4AF37;
    background: linear-gradient(135deg, #181512 0%, #2D261F 100%);
    color: #F8D67A;
    box-shadow: 0 4px 12px rgba(24, 21, 18, 0.22);
}
.pdp-sheet-sizes .pdp-size-btn:disabled {
    cursor: not-allowed;
    text-decoration: line-through;
    opacity: 0.42;
}
.pdp-sheet-set-box {
    background: linear-gradient(135deg, #181512 0%, #2A241E 100%);
    border: 1.5px solid rgba(212, 175, 55, 0.65);
    border-radius: 12px;
    padding: 12px;
    color: #FAF5E8;
}
.pdp-sheet-set-title {
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    color: #FFE57F;
    text-transform: uppercase;
    margin-bottom: 6px;
}
.pdp-sheet-set-sub {
    font-size: 0.72rem;
    color: #D6D3D1;
    margin-bottom: 8px;
    line-height: 1.35;
}
.pdp-sheet-set-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 6px;
    max-height: 140px;
    overflow-y: auto;
}
.pdp-sheet-set-chip {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.07);
    border: 1px solid rgba(212, 175, 55, 0.25);
    font-size: 0.7rem;
    color: #FAF5E8;
}
.pdp-sheet-qty-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
    border-radius: 12px;
    background: #FAF7F0;
    border: 1px solid rgba(212, 175, 55, 0.3);
}
.pdp-sheet-qty-meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
}
.pdp-sheet-qty-hint {
    font-size: 0.7rem;
    font-weight: 700;
    color: #8A681F;
}
.pdp-sheet-qty-ctrl {
    display: inline-flex;
    align-items: center;
    border: 1.5px solid #D4AF37;
    border-radius: 10px;
    background: #FFFFFF;
    overflow: hidden;
}
.pdp-sheet-qty-ctrl button {
    width: 36px;
    height: 36px;
    border: none;
    background: #FAF5EA;
    color: #181512;
    font-size: 1.15rem;
    font-weight: 800;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
}
.pdp-sheet-qty-ctrl button:hover {
    background: #F3E5BE;
}
.pdp-sheet-qty-ctrl span {
    min-width: 38px;
    text-align: center;
    font-size: 0.92rem;
    font-weight: 900;
    color: #181512;
}
.pdp-sheet-foot {
    padding: 12px 16px calc(14px + env(safe-area-inset-bottom, 0px));
    border-top: 1px solid rgba(212, 175, 55, 0.24);
    background: #FFFEFB;
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex-shrink: 0;
}
.pdp-sheet-total-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.8rem;
    font-weight: 700;
    color: #4B5563;
}
.pdp-sheet-total-val {
    font-size: 1.08rem;
    font-weight: 900;
    color: #181512;
}
.pdp-sheet-confirm-btn {
    width: 100%;
    height: 46px;
    border-radius: 12px;
    border: 1.2px solid #8A681F;
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: 0.84rem;
    font-weight: 900;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    cursor: pointer;
    transition: transform 0.16s ease, box-shadow 0.2s ease, opacity 0.2s ease;
}
.pdp-sheet-confirm-btn.mode-cart {
    background: linear-gradient(135deg, #B8860B 0%, #D4AF37 52%, #E6CA65 100%);
    color: #111827;
    box-shadow: 0 6px 18px rgba(184, 134, 11, 0.34);
}
.pdp-sheet-confirm-btn.mode-buy {
    background: linear-gradient(135deg, #181512 0%, #2E261E 100%);
    color: #FAF5E8;
    border-color: #D4AF37;
    box-shadow: 0 6px 20px rgba(24, 21, 18, 0.38);
}
.pdp-sheet-confirm-btn:hover:not(:disabled) {
    transform: translateY(-1px);
}
.pdp-sheet-confirm-btn:active:not(:disabled) {
    transform: scale(0.985);
}
.pdp-sheet-confirm-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    filter: grayscale(0.4);
}
.pdp-sheet-error {
    display: none;
    font-size: 0.75rem;
    font-weight: 700;
    color: #B91C1C;
    background: #FEF2F2;
    border: 1px solid #FECACA;
    border-radius: 8px;
    padding: 7px 10px;
}

@media (max-width: 768px) {
    #pdpActionSheetModal.pdp-modal-overlay {
        align-items: flex-end;
        padding: 0;
    }
    .pdp-sheet-card {
        max-width: 100%;
        border-radius: 22px 22px 0 0;
        border-left: none;
        border-right: none;
        border-bottom: none;
        max-height: 88dvh;
        animation: pdpSheetSlideUp 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .pdp-sheet-handle {
        display: block;
    }
}
@keyframes pdpSheetSlideUp {
    from { transform: translateY(100%); }
    to { transform: translateY(0); }
}
</style>

<!-- ═══ Sticky Bottom Action Bar (Sole Add to Bag & Buy Now Trigger — Opens Interactive Variant/Qty Popup) ═══ -->
<div class="pdp-mobile-bottom-bar" id="pdpMobileBar">
    <div class="pdp-mob-btn-group">
        <!-- Add to Bag -->
        <button type="button" class="dt-btn dt-btn-gold pdp-mob-atc-btn" id="pdpMobAtcBtn" onclick="if(typeof openPdpActionSheet==='function'){openPdpActionSheet('cart');}else if(typeof handlePdpAddToCart==='function'){handlePdpAddToCart();}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <span id="pdpMobAtcLabel">ADD TO BAG</span>
        </button>

        <!-- Buy Now (Instant Checkout) -->
        <button type="button" class="dt-btn dt-btn-dark pdp-mob-buy-btn" id="pdpMobBuyBtn" onclick="if(typeof openPdpActionSheet==='function'){openPdpActionSheet('buy');}else if(typeof handlePdpBuyNow==='function'){handlePdpBuyNow();}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
            <span id="pdpMobBuyLabel">BUY NOW</span>
        </button>
    </div>
</div>

<!-- ═══ Interactive Color / Size / Quantity Action Sheet Popup ═══ -->
<div class="pdp-modal-overlay" id="pdpActionSheetModal" role="dialog" aria-modal="true" aria-labelledby="pdpSheetTitle">
    <div class="pdp-sheet-card" role="document">
        <div class="pdp-sheet-handle" aria-hidden="true"></div>
        <div class="pdp-sheet-head">
            <img id="pdpSheetThumb" class="pdp-sheet-thumb" src="" alt="" />
            <div class="pdp-sheet-head-info">
                <h3 class="pdp-sheet-title" id="pdpSheetTitle">Select Options</h3>
                <div class="pdp-sheet-price-row">
                    <span class="pdp-sheet-price" id="pdpSheetPrice">₹0</span>
                    <span class="pdp-sheet-mrp" id="pdpSheetMrp" style="display:none;"></span>
                    <span class="pdp-sheet-disc" id="pdpSheetDisc" style="display:none;"></span>
                </div>
                <div class="pdp-sheet-meta-row">
                    <span class="pdp-sheet-sku" id="pdpSheetSku" style="display:none;"></span>
                    <span class="pdp-sheet-stock ok" id="pdpSheetStock">In Stock</span>
                </div>
            </div>
            <button type="button" class="pdp-sheet-close" onclick="if(typeof closePdpActionSheet==='function') closePdpActionSheet();" aria-label="Close options popup">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
        </div>

        <div class="pdp-sheet-body" id="pdpSheetBody">
            <!-- Dynamically populated with Color, Size, Full Set / MCQ summary & Quantity controls -->
        </div>

        <div class="pdp-sheet-foot">
            <div class="pdp-sheet-error" id="pdpSheetError" role="alert"></div>
            <div class="pdp-sheet-total-row">
                <span id="pdpSheetTotalLabel">Total</span>
                <span class="pdp-sheet-total-val" id="pdpSheetTotalVal">₹0</span>
            </div>
            <button type="button" class="pdp-sheet-confirm-btn mode-cart" id="pdpSheetConfirmBtn" onclick="if(typeof confirmPdpActionSheet==='function') confirmPdpActionSheet();">
                <span id="pdpSheetConfirmLabel">ADD TO BAG</span>
            </button>
        </div>
    </div>
</div>

<script>
window.hidePdpMobileBar = function() {
    var bar = document.getElementById('pdpMobileBar');
    if (bar) bar.classList.add('hide-for-modal');
};
window.showPdpMobileBar = function() {
    var bar = document.getElementById('pdpMobileBar');
    if (bar) bar.classList.remove('hide-for-modal');
};
</script>
<?php if (is_file(__DIR__ . '/ai_help_widget.php')) { include_once __DIR__ . '/ai_help_widget.php'; } ?>

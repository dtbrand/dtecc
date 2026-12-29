<?php
/**
 * quickview.php — PARTIAL INCLUDE
 * Self-Contained Fully Styled & Dynamic Quick View & Product Details Component for DT Brand's
 * Features Interactive Colour Swatches, Size Selection, and Full Garment Specifications
 */
?>
<style>
/* ── Quick View & Product Details Styles ── */
.modal-overlay {
    position: fixed; inset: 0;
    background: rgba(24,20,16,0.72);
    backdrop-filter: blur(8px);
    z-index: 999999 !important;
    display: flex; align-items: center; justify-content: center;
    padding: 16px; opacity: 0; visibility: hidden;
    pointer-events: none;
    transition: opacity 0.32s ease, visibility 0.32s ease;
}
.modal-overlay.open { opacity: 1; visibility: visible; pointer-events: auto; }

/* Auto-hide mobile bottom navigation when Quick View modal is open */
body.qv-modal-open .home-smart-bottom-footer,
body.qv-modal-open .shop-smart-bottom-footer,
body.qv-modal-open .dt-mobile-bottom-nav,
body.qv-modal-open #homeSmartBottomFooter,
body.qv-modal-open #shopSmartBottomFooter,
body.qv-modal-open #dtMobileBottomNav {
    display: none !important;
    visibility: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
    transform: translateY(140%) !important;
}

.quick-modal {
    background: #FFFFFF;
    border-radius: 16px;
    border: 1.5px solid rgba(138,104,31,0.25);
    width: 100%; max-width: 820px; max-height: 90vh;
    position: relative;
    box-shadow: 0 20px 50px rgba(0,0,0,0.28);
    transform: translateY(20px) scale(0.97);
    transition: transform 0.32s cubic-bezier(0.34, 1.56, 0.64, 1);
    display: flex;
    flex-direction: column;
    overflow: hidden;
}
.modal-overlay.open .quick-modal { transform: translateY(0) scale(1); }

.modal-handle { display: none; flex-shrink: 0; }
@media (max-width: 767px) {
    .modal-overlay { align-items: flex-end; padding: 0; }
    .quick-modal { border-radius: 22px 22px 0 0; max-height: 88vh; transform: translateY(100%); width: 100%; }
    .modal-handle { display: block; width: 38px; height: 4.5px; background: var(--soft-platinum, #E5E3DE); border-radius: 3px; margin: 10px auto 4px; }
}

.modal-content {
    padding: 20px 20px 28px;
    position: relative;
    overflow-y: auto;
    flex: 1;
}
@media (max-width: 767px) {
    .modal-content {
        padding: 12px 16px calc(35px + env(safe-area-inset-bottom, 0px));
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
    }
}
@media (min-width: 768px) {
    .modal-content {
        padding: 26px 28px;
        display: grid;
        grid-template-columns: minmax(260px, 310px) 1fr;
        gap: 24px;
        align-items: start;
    }
}

.modal-close-btn {
    position: absolute; top: 14px; right: 18px;
    width: 36px; height: 36px; border-radius: 50%;
    background: rgba(255, 255, 255, 0.95); border: 1.5px solid var(--soft-platinum, #E5E3DE);
    display: flex; align-items: center; justify-content: center;
    cursor: pointer; transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1); z-index: 100;
    box-shadow: 0 4px 12px rgba(0,0,0,0.08);
}
.modal-close-btn:hover { background: var(--dark-gold, #8A681F); color: #FFF; border-color: var(--dark-gold, #8A681F); transform: scale(1.05); }
.modal-close-btn svg { width: 16px; height: 16px; stroke: currentColor; fill: none; stroke-width: 2; }

/* ── Quick View Image Slider & Thumbnail Gallery Styles ── */
.modal-image-area-wrap {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
}

.qv-slider-container {
    position: relative;
    border-radius: 12px;
    overflow: hidden;
    background: var(--off-white-2, #F2EFE8);
    aspect-ratio: 3/4;
    box-shadow: 0 4px 16px rgba(0,0,0,0.06);
    user-select: none;
}

.qv-slider-track {
    display: flex;
    width: 100%;
    height: 100%;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scroll-behavior: smooth;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
}
.qv-slider-track::-webkit-scrollbar {
    display: none;
}

.qv-slide-img-wrap {
    flex: 0 0 100%;
    width: 100%;
    height: 100%;
    scroll-snap-align: start;
    position: relative;
}
.qv-slide-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top;
    display: block;
}

/* Navigation Arrows */
.qv-arrow {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.9);
    border: 1px solid rgba(138, 104, 31, 0.25);
    color: var(--dark-gold, #8A681F);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
    z-index: 5;
    box-shadow: 0 4px 12px rgba(0,0,0,0.12);
    opacity: 0;
    pointer-events: none;
}
.qv-slider-container:hover .qv-arrow {
    opacity: 1;
    pointer-events: auto;
}
.qv-prev-arrow {
    left: 12px;
}
.qv-next-arrow {
    right: 12px;
}
.qv-arrow:hover {
    background: var(--dark-gold, #8A681F);
    color: #FFFFFF;
    transform: translateY(-50%) scale(1.08);
    box-shadow: 0 6px 16px rgba(138, 104, 31, 0.35);
}
.qv-arrow svg {
    width: 18px;
    height: 18px;
    stroke: currentColor;
    stroke-width: 2.5;
    fill: none;
}

/* Mobile Dot Indicators */
.qv-slider-dots {
    position: absolute;
    bottom: 12px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 6px;
    z-index: 5;
    padding: 4px 8px;
    border-radius: 12px;
    background: rgba(0, 0, 0, 0.25);
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
}
.qv-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.55);
    transition: all 0.25s ease;
    cursor: pointer;
}
.qv-dot.active {
    background: #FFFFFF;
    width: 14px;
    border-radius: 4px;
}

/* Thumbnail Gallery */
.qv-thumbnails-wrap {
    display: flex;
    gap: 8px;
    justify-content: center;
    align-items: center;
    overflow-x: auto;
    padding: 2px 0;
    scrollbar-width: none;
}
.qv-thumbnails-wrap::-webkit-scrollbar {
    display: none;
}
.qv-thumb {
    width: 52px;
    height: 68px;
    border-radius: 6px;
    overflow: hidden;
    border: 2px solid #E5E3DE;
    cursor: pointer;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    background: var(--off-white, #F8F6F0);
    flex-shrink: 0;
    opacity: 0.65;
}
.qv-thumb:hover {
    opacity: 0.9;
    border-color: var(--dark-gold, #8A681F);
}
.qv-thumb.active {
    border-color: var(--dark-gold, #8A681F);
    opacity: 1;
    box-shadow: 0 4px 10px rgba(138, 104, 31, 0.2);
    transform: translateY(-2px);
}
.qv-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top;
    display: block;
}

.modal-badge-tag {
    position: absolute; top: 12px; left: 12px;
    background: var(--dark-gold, #8A681F); color: #FFF;
    font-size: 0.65rem; font-weight: 700; text-transform: uppercase;
    letter-spacing: 0.12em; padding: 4px 10px; border-radius: 4px;
    z-index: 4;
}

@media (max-width: 767px) {
    .qv-slider-container {
        aspect-ratio: 3 / 4;
        width: 100%;
        max-height: 400px;
        margin: 0 auto;
        border-radius: 14px;
    }
    .qv-arrow {
        opacity: 0.85;
        pointer-events: auto;
        width: 32px;
        height: 32px;
    }
    .qv-arrow svg {
        width: 14px;
        height: 14px;
    }
    .qv-prev-arrow { left: 8px; }
    .qv-next-arrow { right: 8px; }
    .qv-thumbnails-wrap {
        gap: 8px;
        margin-top: 6px;
        justify-content: center;
    }
    .qv-thumb {
        width: 48px;
        height: 64px;
        border-radius: 6px;
    }
}

.modal-details { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.qv-top-meta-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
}
@media (min-width: 768px) {
    .qv-top-meta-bar { padding-right: 42px; }
}
.modal-brand-name { font-size: 0.65rem; font-weight: 800; color: var(--dark-gold, #8A681F); letter-spacing: 0.14em; text-transform: uppercase; }
.qv-sku-rating-group {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}
.qv-sku-pill {
    font-size: 0.66rem;
    font-weight: 700;
    color: #475569;
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    padding: 2px 8px;
    border-radius: 6px;
}
.qv-rating-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0.68rem;
    font-weight: 800;
    color: #705114;
    background: #FAF5E8;
    border: 1px solid rgba(212, 175, 55, 0.45);
    padding: 2px 8px;
    border-radius: 6px;
}
.modal-name { font-family: var(--font-serif, 'Cinzel', serif); font-size: clamp(1.08rem, 2.2vw, 1.28rem); font-weight: 800; color: var(--dark-text, #111827); margin: 0; line-height: 1.25; }
.qv-live-status-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}
.qv-stock-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 800;
    background: #DCFCE7;
    color: #15803D;
    border: 1px solid #86EFAC;
}
.qv-stock-pill.low {
    background: #FEF3C7;
    color: #B45309;
    border-color: #FCD34D;
}
.qv-stock-pill.out {
    background: #FEE2E2;
    color: #DC2626;
    border-color: #FCA5A5;
}
.qv-fabric-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 700;
    background: #FAF8F4;
    color: #475569;
    border: 1px solid rgba(212, 175, 55, 0.35);
}

/* Price Card (Exact PDP Match) */
.qv-price-card {
    background: linear-gradient(145deg, #FFFFFF 0%, #FDFCF9 60%, #FAF6EE 100%);
    border: 1.2px solid rgba(212, 175, 55, 0.40);
    border-left: 3.5px solid var(--dark-gold, #8A681F);
    border-radius: 8px;
    padding: 8px 12px;
    box-shadow: 0 2px 10px rgba(138, 104, 31, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.9);
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
    box-sizing: border-box;
}
.qv-price-main-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}
.qv-price-val {
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: clamp(1.30rem, 2vw, 1.55rem);
    font-weight: 900;
    color: var(--dark-text, #111827);
    line-height: 1;
    letter-spacing: -0.02em;
}
.qv-mrp-val {
    font-size: 0.78rem;
    color: #78716C;
    text-decoration: line-through;
    font-weight: 500;
}
.qv-discount-badge {
    background: linear-gradient(135deg, #DCFCE7 0%, #BBF7D0 100%);
    color: #15803D;
    border: 1px solid rgba(22, 163, 74, 0.45);
    box-shadow: 0 2px 5px rgba(22, 163, 74, 0.12);
    font-size: 0.68rem;
    font-weight: 800;
    padding: 2px 7px;
    border-radius: 5px;
    line-height: 1.2;
    display: inline-flex;
    align-items: center;
    gap: 3px;
}
.qv-tax-line {
    font-size: 0.63rem;
    color: var(--mid-text, #64748B);
    font-weight: 600;
}

/* Colour Option Swatches (Exact PDP Match) */
.pdp-color-section { display: flex; flex-direction: column; gap: 6px; margin-top: 2px; }
.pdp-section-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 0.72rem; font-weight: 700; color: var(--dark-text, #24211C); letter-spacing: 0.08em; text-transform: uppercase; }
.pdp-label-head { display: inline-flex; align-items: center; gap: 6px; color: #4B5563; font-weight: 800; font-size: 0.68rem; white-space: nowrap; }
.pdp-selected-txt {
    color: #8A681F;
    font-weight: 900;
    background: linear-gradient(135deg, #FAF5E8 0%, #F5ECCE 100%);
    padding: 1.5px 8px;
    border-radius: 12px;
    border: 1px solid rgba(212, 175, 55, 0.45);
    letter-spacing: 0.03em;
    box-shadow: 0 1px 3px rgba(138, 104, 31, 0.08);
    text-transform: uppercase;
}
.pdp-color-swatches {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
    padding: 2px 0;
}
.pdp-color-btn {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    border: 2.5px solid #FFFFFF;
    outline: 1.5px solid rgba(212, 175, 55, 0.40);
    cursor: pointer;
    transition: all 0.22s cubic-bezier(0.4, 0, 0.2, 1);
    position: relative;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    -webkit-tap-highlight-color: transparent;
}
.pdp-color-btn:hover {
    outline-color: var(--dark-gold, #8A681F);
    outline-width: 2px;
    transform: translateY(-2px) scale(1.1);
    box-shadow: 0 4px 12px rgba(138, 104, 31, 0.25);
}
.pdp-color-btn.active {
    outline: 2.5px solid var(--dark-gold, #8A681F);
    outline-offset: 1px;
    box-shadow: 0 0 0 3px rgba(212, 175, 55, 0.35), 0 4px 12px rgba(0, 0, 0, 0.20);
    transform: scale(1.12);
}
.pdp-color-btn .pdp-color-inner-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #FFFFFF;
    opacity: 0;
    transform: scale(0);
    transition: all 0.2s ease;
    box-shadow: 0 0 3px rgba(0,0,0,0.5);
}
.pdp-color-btn.active .pdp-color-inner-dot {
    opacity: 1;
    transform: scale(1);
}

/* Size Selector & Guide Pill (Exact PDP Match) */
.pdp-size-section { display: flex; flex-direction: column; gap: 6px; margin-top: 2px; }
.pdp-size-guide-link {
    font-size: 0.68rem;
    font-weight: 800;
    color: #705114;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px;
    border-radius: 6px;
    background: #FAF5E8;
    border: 1px solid rgba(212, 175, 55, 0.45);
    box-shadow: 0 1px 3px rgba(138, 104, 31, 0.08);
    transition: all 0.2s ease;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    white-space: nowrap;
    flex-shrink: 0;
}
.pdp-size-guide-link:hover {
    background: #F5ECCE;
    border-color: #8A681F;
    color: #5A4210;
    transform: translateY(-1px);
    box-shadow: 0 2px 6px rgba(138, 104, 31, 0.16);
}
.pdp-ruler-svg {
    width: 13px;
    height: 13px;
    stroke: #8A681F;
    flex-shrink: 0;
}
.pdp-size-grid {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    align-items: center;
    padding: 2px 0;
}
.pdp-size-btn {
    min-width: 44px;
    height: 33px;
    border-radius: 7px;
    border: 1.5px solid rgba(212, 175, 55, 0.45);
    background: #FFFFFF;
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: 0.76rem;
    font-weight: 700;
    color: #1F2937;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0 12px;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    cursor: pointer;
    user-select: none;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
    letter-spacing: 0.02em;
    -webkit-tap-highlight-color: transparent;
}
.pdp-size-btn:hover {
    border-color: var(--dark-gold, #8A681F);
    color: var(--dark-gold, #8A681F);
    background: #FAF8F2;
    transform: translateY(-1.5px);
    box-shadow: 0 3px 8px rgba(138, 104, 31, 0.16);
}
.pdp-size-btn.active {
    border-color: #8A681F !important;
    background: linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%) !important;
    color: #111827 !important;
    font-weight: 900 !important;
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.5), 0 3px 10px rgba(184,134,11,0.35) !important;
    transform: translateY(-1px) scale(1.03);
}

/* Action Buttons (Exact PDP Match) */
.pdp-actions-container {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 4px;
}
.pdp-btn-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
}
.pdp-atc-btn {
    height: 38px;
    padding: 0 10px;
    border-radius: 6px;
    border: 1.8px solid var(--dark-gold, #8A681F);
    background: #FFFFFF;
    color: var(--dark-gold, #8A681F);
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: 0.76rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    display: flex; align-items: center; justify-content: center; gap: 6px;
    transition: all 0.2s ease;
    cursor: pointer;
}
.pdp-atc-btn:hover, .pdp-atc-btn:active {
    background: #FAF3E0;
    transform: scale(0.98);
}
.pdp-atc-btn svg {
    width: 15px; height: 15px; stroke: currentColor; fill: none; stroke-width: 2.2; flex-shrink: 0;
}
.pdp-buy-btn {
    height: 40px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid #8A681F;
    background: linear-gradient(135deg, #B8860B 0%, #D4AF37 50%, #E6CA65 100%);
    color: #111827;
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: 0.76rem;
    font-weight: 800;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    display: flex; align-items: center; justify-content: center; gap: 6px;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 2px 8px rgba(184, 134, 11, 0.35);
    transition: all 0.2s ease;
    cursor: pointer;
}
.pdp-buy-btn:hover, .pdp-buy-btn:active {
    background: linear-gradient(135deg, #C59312 0%, #DFC04E 50%, #F0D77B 100%);
    transform: translateY(-1px);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.55), 0 4px 12px rgba(184, 134, 11, 0.45);
}
.pdp-buy-btn:disabled, .pdp-atc-btn:disabled {
    opacity: 0.52;
    cursor: not-allowed;
    transform: none;
}
.pdp-buy-btn svg {
    width: 14px; height: 14px; fill: none; stroke: #111827; stroke-width: 2.3; flex-shrink: 0;
}
.qv-qty-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 6px 10px;
    border-radius: 8px;
    background: #FAF9F5;
    border: 1px solid rgba(212, 175, 55, 0.32);
}
.qv-qty-label {
    font-size: 0.72rem;
    font-weight: 800;
    color: #334155;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    white-space: nowrap;
    flex-shrink: 0;
}
.qv-qty-stepper {
    display: inline-flex;
    align-items: center;
    border: 1.5px solid #D4AF37;
    border-radius: 7px;
    overflow: hidden;
    background: #FFFFFF;
}
.qv-qty-btn {
    width: 32px;
    height: 30px;
    border: none;
    background: #FAF5E8;
    color: #705114;
    font-size: 1rem;
    font-weight: 800;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background 0.15s;
}
.qv-qty-btn:hover { background: #F5ECCE; }
.qv-qty-val {
    min-width: 34px;
    text-align: center;
    font-size: 0.82rem;
    font-weight: 800;
    color: #111827;
}
.qv-tier-note {
    font-size: 0.68rem;
    font-weight: 700;
    color: #705114;
}
@media (max-width: 420px) {
    .pdp-btn-row { grid-template-columns: 1fr; }
    .pdp-sub-btn-row { grid-template-columns: 1fr; }
    .pdp-atc-btn, .pdp-buy-btn, .pdp-wishlist-btn, .pdp-wa-order-btn { height: 42px; font-size: 0.76rem; }
}

.pdp-sub-btn-row {
    display: grid;
    grid-template-columns: 1fr 1.2fr;
    gap: 8px;
}
.pdp-wishlist-btn {
    height: 36px;
    padding: 0 10px;
    border-radius: 6px;
    background: #FAF8F4;
    border: 1px solid rgba(212, 175, 55, 0.35);
    color: #1F2937;
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: 0.74rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    display: flex; align-items: center; justify-content: center; gap: 5px;
    cursor: pointer;
    transition: all 0.2s;
}
.pdp-wishlist-btn:hover {
    border-color: #8A681F;
    color: #8A681F;
    background: #FAF3E0;
}
.pdp-wishlist-btn.active {
    border-color: #E53935;
    color: #E53935;
    background: #FDE8E8;
}
.pdp-wishlist-btn svg {
    width: 14px; height: 14px; stroke: currentColor; fill: none; stroke-width: 2; flex-shrink: 0;
}
.pdp-wishlist-btn.active svg { fill: #E53935; }

.pdp-wa-order-btn {
    height: 36px;
    padding: 0 10px;
    border-radius: 6px;
    background: linear-gradient(135deg, #15803D 0%, #16A34A 100%);
    border: 1px solid #166534;
    color: #FFFFFF;
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: 0.74rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    display: flex; align-items: center; justify-content: center; gap: 5px;
    text-decoration: none;
    box-shadow: 0 2px 6px rgba(22,163,74,0.25);
    transition: all 0.2s;
    cursor: pointer;
}
.pdp-wa-order-btn:hover {
    background: linear-gradient(135deg, #166534 0%, #15803D 100%);
    transform: translateY(-1px);
    box-shadow: 0 4px 10px rgba(22,163,74,0.35);
}
.pdp-wa-order-btn svg {
    width: 14px; height: 14px; fill: #FFFFFF; flex-shrink: 0;
}

.modal-perks { display: flex; flex-direction: column; gap: 6px; margin-top: 4px; padding-top: 8px; border-top: 1px dashed var(--soft-platinum, #E5E3DE); }
.m-perk-item { display: flex; align-items: center; gap: 8px; font-size: 0.72rem; color: var(--mid-text, #5A5348); font-weight: 500; }
.m-perk-item svg { width: 14px; height: 14px; stroke: var(--dark-gold, #8A681F); fill: none; stroke-width: 2; flex-shrink: 0; }

/* ── Product Details & Size Chart Backdrop & Content ── */
.product-details-backdrop {
    position: fixed; top: 0; left: 0; width: 100%; height: 100%;
    background: rgba(24, 20, 16, 0.80); backdrop-filter: blur(10px);
    display: flex; align-items: center; justify-content: center;
    z-index: 1000002 !important; opacity: 0; visibility: hidden;
    pointer-events: none;
    transition: all 0.35s cubic-bezier(0.4, 0, 0.2, 1); padding: 12px;
}
.product-details-backdrop.active { opacity: 1; visibility: visible; pointer-events: auto; }

.product-details-content {
    background: linear-gradient(180deg, #FFFFFF 0%, #FAF6EE 100%); width: 100%; max-width: 600px;
    border-radius: 16px; border: 1.5px solid rgba(138,104,31,0.35);
    border-top: 4px solid var(--dark-gold, #8A681F);
    box-shadow: 0 24px 48px rgba(0,0,0,0.3); overflow: hidden;
    transform: translateY(24px) scale(0.96); transition: all 0.35s cubic-bezier(0.4, 0, 0.2, 1);
}
.product-details-backdrop.active .product-details-content { transform: translateY(0) scale(1); }

.pd-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 20px; border-bottom: 2px solid var(--dark-gold, #8A681F); background: #FFFFFF; }
.pd-title { font-family: var(--font-serif, 'Cinzel', serif); font-size: clamp(1rem, 2.5vw, 1.25rem); color: var(--dark-gold, #8A681F); font-weight: 700; margin: 0; }
.pd-subtitle { font-size: 0.68rem; color: var(--mid-text, #5A5348); font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; display: block; margin-top: 2px; }
.pd-close-btn { width: 34px; height: 34px; border-radius: 50%; background: #FAF5E8; border: 1px solid rgba(212, 175, 55, 0.5); color: #705114; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: all 0.25s; flex-shrink: 0; }
.pd-close-btn:hover { background: #8A681F; color: #FFFFFF; transform: rotate(90deg); }

.pd-body { padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; max-height: 78vh; overflow-y: auto; }
.pd-hero-box { display: flex; gap: 16px; background: #FFFFFF; padding: 16px; border-radius: 12px; border: 1px solid rgba(138,104,31,0.25); border-left: 3px solid var(--dark-gold, #8A681F); align-items: center; box-shadow: 0 4px 12px rgba(138,104,31,0.06); }
.pd-hero-img { width: 92px; height: 118px; object-fit: cover; border-radius: 8px; border: 1.5px solid rgba(138,104,31,0.25); flex-shrink: 0; }
.pd-hero-info { display: flex; flex-direction: column; gap: 7px; flex: 1; min-width: 0; }
.pd-size-chart-table-wrap { width: 100%; overflow-x: auto; border-radius: 8px; border: 1px solid rgba(138,104,31,0.25); }
.pd-size-table { width: 100%; border-collapse: collapse; font-size: 0.76rem; text-align: left; background: #FFFFFF; }
.pd-size-table th { background: #FAF5E8; color: #705114; font-weight: 800; padding: 8px 10px; border-bottom: 1.5px solid #D4AF37; text-transform: uppercase; font-size: 0.66rem; letter-spacing: 0.05em; }
.pd-size-table td { padding: 8px 10px; border-bottom: 1px solid #F1ECE1; color: #1F2937; font-weight: 600; }
.pd-size-table tr.selected-row td { background: #FEF9C3; color: #111827; font-weight: 800; }
@media (max-width: 520px) {
    .pd-hero-box { flex-direction: column; align-items: flex-start; }
    .pd-specs-grid { grid-template-columns: 1fr !important; }
}

.pd-price-row { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.pd-price { font-size: 1.4rem; font-weight: 800; color: var(--dark-gold, #8A681F); }
.pd-old-price { font-size: 0.82rem; color: var(--light-text, #9A9490); text-decoration: line-through; }
.pd-tag { font-size: 0.68rem; font-weight: 700; color: #8A681F; background: #FAF3E0; padding: 3px 10px; border-radius: 12px; border: 1px solid rgba(138,104,31,0.35); }

.pd-meta-row { display: flex; align-items: center; gap: 8px; font-size: 0.72rem; flex-wrap: wrap; }
.pd-meta-label { font-weight: 700; color: var(--dark-gold, #8A681F); text-transform: uppercase; font-size: 0.65rem; letter-spacing: 0.08em; }
.pd-size-pills { display: flex; gap: 5px; flex-wrap: wrap; }
.pd-size-pill { font-size: 0.65rem; font-weight: 700; background: #FAF3E0; color: var(--dark-gold, #8A681F); padding: 3px 10px; border-radius: 12px; border: 1px solid rgba(138,104,31,0.3); }
.pd-color-badge { display: flex; align-items: center; gap: 6px; font-weight: 700; color: var(--dark-text, #24211C); }
.pd-color-dot { width: 11px; height: 11px; border-radius: 50%; border: 1px solid rgba(0,0,0,0.25); display: inline-block; box-shadow: 0 0 4px rgba(0,0,0,0.2); }

.pd-desc-box { background: #FFFFFF; padding: 16px; border-radius: 12px; border: 1px solid rgba(138,104,31,0.25); border-left: 3px solid var(--dark-gold, #8A681F); }
.pd-section-title { font-size: 0.8rem; font-weight: 700; color: var(--dark-gold, #8A681F); text-transform: uppercase; letter-spacing: 0.1em; margin: 0 0 8px; border-bottom: 1.5px solid rgba(138,104,31,0.2); padding-bottom: 5px; }
.pd-full-desc { font-size: 0.8rem; color: var(--dark-text, #24211C); margin: 0; line-height: 1.65; }

.pd-specs-section { background: #FFFFFF; padding: 16px; border-radius: 12px; border: 1px solid rgba(138,104,31,0.25); border-left: 3px solid var(--dark-gold, #8A681F); }
.pd-specs-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.pd-spec-item { display: flex; flex-direction: column; gap: 2px; }
.pd-spec-label { font-size: 0.65rem; color: var(--dark-gold, #8A681F); font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; }
.pd-spec-val { font-size: 0.8rem; color: var(--dark-text, #24211C); font-weight: 600; }
.pd-assurance-box { display: flex; flex-direction: column; gap: 9px; background: rgba(138,104,31,0.06); border: 1.5px solid rgba(138,104,31,0.25); border-radius: 12px; padding: 14px 16px; }
.pd-assure-item { display: flex; align-items: center; gap: 10px; font-size: 0.75rem; color: var(--dark-text, #24211C); font-weight: 700; }
.pd-assure-item svg { width: 15px; height: 15px; stroke: var(--dark-gold, #8A681F); fill: none; stroke-width: 2; flex-shrink: 0; }
</style>

<!-- ════════════ QUICK VIEW MODAL OVERLAY ════════════ -->
<div class="modal-overlay" id="quickViewOverlay" role="dialog" aria-modal="true" aria-label="Quick view" aria-hidden="true" inert>
    <div class="quick-modal" id="quickModal">
        <div class="modal-handle" aria-hidden="true"></div>
        <button class="modal-close-btn" id="qvClose" aria-label="Close modal">
            <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>
        <div class="modal-content" id="quickModalContent" style="position:relative;"></div>
    </div>
</div>

<!-- ════════════ PRODUCT DETAILS MODAL POPUP ════════════ -->
<div class="product-details-backdrop" id="productDetailsModal" aria-hidden="true" role="dialog" aria-label="Product Details Modal" inert>
    <div class="product-details-content">
        <div class="pd-header">
            <div class="pd-title-wrap">
                <h3 class="pd-title" id="pdTitle">Product Details</h3>
                <span class="pd-subtitle" id="pdCategory">Ethnic Wear Collection</span>
            </div>
            <button type="button" class="pd-close-btn" id="closeProductDetailsBtn" aria-label="Close Product Details">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
        </div>

        <div class="pd-body">
            <!-- Hero Box -->
            <div class="pd-hero-box">
                <img id="pdImg" src="/assets/images/no-image.svg" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" alt="Product Image" class="pd-hero-img" />
                <div class="pd-hero-info">
                    <div class="pd-price-row">
                        <span class="pd-price" id="pdPrice">₹0</span>
                        <span class="pd-old-price" id="pdOldPrice"></span>
                        <span class="pd-tag" id="pdDiscountVal">Best Price</span>
                    </div>

                    <div class="pd-meta-row">
                        <span class="pd-meta-label">Available Sizes:</span>
                        <div class="pd-size-pills" id="pdSizesWrap">
                            <span class="pd-size-pill">Free Size</span>
                        </div>
                    </div>

                    <div class="pd-meta-row">
                        <span class="pd-meta-label">Available Colours:</span>
                        <div class="pd-size-pills" id="pdColorsWrap">
                            <span class="pd-size-pill">Signature Gold</span>
                        </div>
                    </div>

                    <div class="pd-meta-row">
                        <span class="pd-meta-label">Fabric:</span>
                        <span id="pdFabricVal" style="font-weight:700; color:var(--dark-text);">Pure Silk</span>
                    </div>
                </div>
            </div>

            <!-- Interactive Ethnic Wear Size & Measurement Guide -->
            <div class="pd-desc-box" id="pdSizeChartBox">
                <h4 class="pd-section-title">Size &amp; Draping Measurement Guide</h4>
                <div class="pd-size-chart-table-wrap" id="pdSizeChartTableWrap"></div>
            </div>

            <!-- Full Product Description -->
            <div class="pd-desc-box">
                <h4 class="pd-section-title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-2px;margin-right:5px;"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>Full Product Description</h4>
                <p class="pd-full-desc" id="pdFullDesc">
                    Handcrafted luxury ethnic wear from DT Brand's Heritage Collection. Features premium fabric draping, authentic hand-finished weave, and timeless royal elegance.
                </p>
            </div>

            <!-- Garment Specifications Grid -->
            <div class="pd-specs-section">
                <h4 class="pd-section-title">Garment Specifications</h4>
                <div class="pd-specs-grid">
                    <div class="pd-spec-item">
                        <span class="pd-spec-label">Fabric</span>
                        <span class="pd-spec-val" id="pdSpecFabric">Pure Silk</span>
                    </div>
                    <div class="pd-spec-item">
                        <span class="pd-spec-label">Available Colours</span>
                        <span class="pd-spec-val" id="pdSpecColor">Maroon</span>
                    </div>
                    <div class="pd-spec-item">
                        <span class="pd-spec-label">Category</span>
                        <span class="pd-spec-val" id="pdSpecCategory">Sarees</span>
                    </div>
                    <div class="pd-spec-item">
                        <span class="pd-spec-label">Stock Status</span>
                        <span class="pd-spec-val" id="pdStockVal">In Stock</span>
                    </div>
                    <div class="pd-spec-item">
                        <span class="pd-spec-label">Care Instructions</span>
                        <span class="pd-spec-val">Dry Clean Only</span>
                    </div>
                    <div class="pd-spec-item">
                        <span class="pd-spec-label">Delivery</span>
                        <span class="pd-spec-val"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-right:4px;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>Fast Express Delivery Across India</span>
                    </div>
                </div>
            </div>

            <!-- Assurance Perks -->
            <div class="pd-assurance-box">
                <div class="pd-assure-item">
                    <svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                    <span>100% Original Product</span>
                </div>
                <div class="pd-assure-item">
                    <svg viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                    <span>Fast Express Delivery & 7-Day Fast Exchange</span>
                </div>
            </div>
        </div>
    </div>
</div>

<script>
/* ── Quick View Controller & State Engine with Colour Option Swatches ── */
(function() {
    var colorHexMap = {
        'Signature Gold': '#C5A049',
        'Gold': '#D4AF37',
        'Navy': '#1B2A4A',
        'Royal Blue': '#204B8C',
        'Peacock Blue': '#1B5E7A',
        'Midnight Black': '#1A1A1A',
        'Black': '#18181B',
        'Maroon': '#6D1A24',
        'Deep Wine': '#4A1521',
        'Wine': '#581C2F',
        'Ruby Red': '#9E1B32',
        'Bridal Red': '#B22222',
        'Banarasi Red': '#A61C2E',
        'Yellow': '#E5A93B',
        'Haldi Yellow': '#EAB308',
        'Golden Ochre': '#C68B29',
        'Emerald Green': '#1E5E3A',
        'Emerald Gold': '#1F6E4A',
        'Mehendi Green': '#3D6B35',
        'Pink': '#E88B9E',
        'Rani Pink': '#C2185B',
        'Blush Peach': '#F4B2A0',
        'Peach': '#F4A28C',
        'Rose': '#D46A84',
        'Green': '#2D6A4F',
        'Teal': '#1D6870',
        'Mint': '#74B39B',
        'Red': '#B22222',
        'Crimson': '#DC143C',
        'Orange': '#D96B27',
        'Mustard': '#C88A24',
        'Rust Gold': '#A85A1D',
        'White': '#FAF8F5',
        'Ivory': '#FFFFF0',
        'Pearl Cream': '#EFEBD9',
        'Royal Purple': '#5B21B6',
        'Lavender': '#A78BFA',
        'Champagne Gold': '#DFC58D',
        'Standard': '#8A681F'
    };

    var _qvRequestSeq = 0;

    function escQv(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function parseQvList(val, fallbackArr) {
        if (Array.isArray(val) && val.length > 0) {
            return Array.from(new Set(val.map(function(v) { return String(v || '').trim(); }).filter(Boolean)));
        }
        if (typeof val === 'string' && val.trim()) {
            var trimmed = val.trim();
            if (trimmed.charAt(0) === '[') {
                try {
                    var parsed = JSON.parse(trimmed);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        return Array.from(new Set(parsed.map(function(v) { return String(v || '').trim(); }).filter(Boolean)));
                    }
                } catch (e) {}
            }
            return Array.from(new Set(trimmed.split(',').map(function(s) { return s.trim(); }).filter(Boolean)));
        }
        return fallbackArr.slice();
    }

    function getQvRole() {
        var user = window.DT_LOGGED_USER || window.DT_CURRENT_USER || window.b2bUser || null;
        if (!user) {
            try {
                var stored = JSON.parse(localStorage.getItem('dtbrands_user') || 'null');
                if (stored && typeof stored === 'object') user = stored;
            } catch (e) {}
        }
        var role = String(
            window.currentUserRole ||
            (window.isWholesaleUser ? 'wholesale' : '') ||
            (user && (user.type || user.role)) ||
            'guest'
        )
            .toLowerCase()
            .trim();
        if (role === 'wholesaler') role = 'wholesale';
        if (role === '' || role === 'retail') role = 'customer';
        if (window.isWholesaleUser && role === 'guest') role = 'wholesale';
        return role;
    }

    function resolveQvPrice(p) {
        if (!p) return 0;
        if (p.effective_price !== undefined && p.effective_price !== null && Number(p.effective_price) >= 0) {
            return Number(p.effective_price);
        }
        if (p.price !== undefined && p.price !== null && Number(p.price) > 0) {
            return Number(p.price);
        }
        var role = getQvRole();
        if (role === 'wholesale' && Number(p.effective_wholesale_price || p.wholesale_price) > 0) {
            return Number(p.effective_wholesale_price || p.wholesale_price);
        }
        if (role === 'reseller' && Number(p.effective_reseller_price || p.reseller_price) > 0) {
            return Number(p.effective_reseller_price || p.reseller_price);
        }
        return Number(p.retail_price || 0);
    }

    // Collect real SQL gallery & variant images of THIS product cleanly (never inject unrelated products)
    function getProductImages(p) {
        var list = [];
        function addImg(u) {
            var s = String(u || '').trim();
            if (!s || s.indexOf('no-image.svg') !== -1 || s.indexOf('placeholder') !== -1) return;
            if (list.indexOf(s) === -1) list.push(s);
        }
        addImg(p.primary_image || p.image);
        parseQvList(p.gallery, []).forEach(addImg);
        parseQvList(p.images, []).forEach(addImg);
        if (Array.isArray(p.variants)) {
            p.variants.forEach(function(v) { if (v && v.image) addImg(v.image); });
        }
        if (list.length === 0) {
            list.push('/assets/images/no-image.svg');
        }
        return list;
    }

    function upsertCatalogCache(freshProd) {
        if (!freshProd || !freshProd.id) return;
        var pid = Number(freshProd.id);
        [window.allProducts, window.catalogProducts, window.products, window.shopProductsData].forEach(function(arr) {
            if (!Array.isArray(arr)) return;
            var idx = arr.findIndex(function(x) { return x && Number(x.id) === pid; });
            if (idx >= 0) {
                arr[idx] = Object.assign({}, arr[idx], freshProd);
            } else {
                arr.push(freshProd);
            }
        });
    }

    window.qvSliderInterval = null;

    function renderQVProduct(p, content, overlay) {
        if (!p || !content || !overlay) return;
        window.currentQVProduct = p;

        var variantColorList = Array.isArray(p.variants)
            ? p.variants.map(function(v) { return String(v.color_name || '').trim(); }).filter(Boolean)
            : [];
        var variantSizeList = Array.isArray(p.variants)
            ? p.variants.map(function(v) { return String(v.size_name || '').trim(); }).filter(Boolean)
            : [];

        var sizeArr = Array.from(new Set(variantSizeList.concat(parseQvList(p.sizes || p.size, ['Free Size']))));
        var colorArr = Array.from(new Set(variantColorList.concat(parseQvList(p.colors || p.color, ['Signature Gold']))));
        var defaultColor = colorArr[0] || 'Signature Gold';
        var defaultSize = sizeArr[0] || 'Free Size';

        var mergedHexMap = Object.assign({}, colorHexMap, p.color_hex_map || {});
        if (Array.isArray(p.variants)) {
            p.variants.forEach(function(v) {
                if (v && v.color_name && v.color_hex) mergedHexMap[v.color_name] = v.color_hex;
            });
        }

        function resolveColorHex(name) {
            var clean = String(name || '').trim();
            if (mergedHexMap[clean]) return mergedHexMap[clean];
            var l = clean.toLowerCase();
            if (l.indexOf('magenta') !== -1 || l.indexOf('rani') !== -1 || l.indexOf('fuchsia') !== -1) return '#9D174D';
            if (l.indexOf('maroon') !== -1 || l.indexOf('wine') !== -1 || l.indexOf('burgundy') !== -1) return '#6D1A24';
            if (l.indexOf('red') !== -1 || l.indexOf('crimson') !== -1 || l.indexOf('sindoor') !== -1) return '#B22222';
            if (l.indexOf('emerald') !== -1 || l.indexOf('green') !== -1 || l.indexOf('mehendi') !== -1 || l.indexOf('olive') !== -1) return '#1E5E3A';
            if (l.indexOf('peacock') !== -1 || l.indexOf('teal') !== -1 || l.indexOf('turquoise') !== -1) return '#0F766E';
            if (l.indexOf('navy') !== -1 || l.indexOf('indigo') !== -1 || l.indexOf('midnight') !== -1) return '#1E3A8A';
            if (l.indexOf('blue') !== -1 || l.indexOf('aqua') !== -1) return '#2563EB';
            if (l.indexOf('purple') !== -1 || l.indexOf('plum') !== -1 || l.indexOf('violet') !== -1 || l.indexOf('lavender') !== -1) return '#6D28D9';
            if (l.indexOf('pink') !== -1 || l.indexOf('rose') !== -1 || l.indexOf('blush') !== -1 || l.indexOf('peach') !== -1) return '#DB2777';
            if (l.indexOf('orange') !== -1 || l.indexOf('rust') !== -1 || l.indexOf('coral') !== -1 || l.indexOf('terracotta') !== -1) return '#C2410C';
            if (l.indexOf('yellow') !== -1 || l.indexOf('haldi') !== -1 || l.indexOf('mustard') !== -1 || l.indexOf('ochre') !== -1) return '#D97706';
            if (l.indexOf('ivory') !== -1 || l.indexOf('cream') !== -1 || l.indexOf('white') !== -1 || l.indexOf('pearl') !== -1) return '#EFEBD9';
            if (l.indexOf('black') !== -1 || l.indexOf('charcoal') !== -1 || l.indexOf('obsidian') !== -1) return '#18181B';
            if (l.indexOf('silver') !== -1 || l.indexOf('grey') !== -1 || l.indexOf('gray') !== -1) return '#94A3B8';
            return '#C5A049';
        }

        var sizeBtnsHtml = sizeArr.map(function(s, idx) {
            return '<button type="button" class="pdp-size-btn ' + (idx === 0 ? 'active' : '') + '" data-sz="' + escQv(s) + '">' + escQv(s) + '</button>';
        }).join('');

        var colorSwatchesHtml = colorArr.map(function(c, idx) {
            var hex = resolveColorHex(c);
            return '<button type="button" class="pdp-color-btn ' + (idx === 0 ? 'active' : '') + '" data-color="' + escQv(c) + '" style="background-color: ' + escQv(hex) + ';" title="' + escQv(c) + '" aria-label="' + escQv(c) + '"><span class="pdp-color-inner-dot"></span></button>';
        }).join('');

        var isWish = false;
        if (Array.isArray(window.wishlistState)) {
            isWish = window.wishlistState.some(function(item) { return Number(item.id) === Number(p.id); });
        }

        var imagesList = getProductImages(p);
        var maxSlides = imagesList.length;
        var currentSlideIndex = 0;

        var slidesHtml = '';
        var dotsHtml = '';
        var thumbsHtml = '';
        var prodTitle = p.name || p.title || 'Ethnic Attire';

        imagesList.forEach(function(imgUrl, idx) {
            slidesHtml +=
                '<div class="qv-slide-img-wrap">' +
                    '<img class="qv-slide-img" src="' + escQv(imgUrl) + '" alt="' + escQv(prodTitle) + ' - View ' + (idx + 1) + '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" />' +
                '</div>';
            dotsHtml += '<div class="qv-dot ' + (idx === 0 ? 'active' : '') + '" data-idx="' + idx + '"></div>';
            thumbsHtml +=
                '<div class="qv-thumb ' + (idx === 0 ? 'active' : '') + '" data-idx="' + idx + '">' +
                    '<img src="' + escQv(imgUrl) + '" alt="Thumb ' + (idx + 1) + '" onerror="this.onerror=null;this.src=\'/assets/images/no-image.svg\';" />' +
                '</div>';
        });

        var userRole = getQvRole();
        var isTradeRole = userRole === 'admin' || userRole === 'wholesale' || userRole === 'retailer';
        var isWholesaleRole = userRole === 'wholesale' || !!window.isWholesaleUser;
        var isFullSet = String(p.selling_type || 'single_piece') === 'full_set';
        var isWholesaleLot = isWholesaleRole && !isFullSet;
        var isLotMode = isFullSet || isWholesaleLot;
        var isPurchasable = p.is_purchasable !== false && !(isFullSet && !isTradeRole);

        var effPrice = resolveQvPrice(p);
        var mrpVal = Number(p.mrp || p.old_price || 0);
        var discPct = mrpVal > effPrice && effPrice > 0 ? Math.round(((mrpVal - effPrice) / mrpVal) * 100) : Number(p.discount || 0);
        var stockNum = typeof p.stock_qty === 'number' ? p.stock_qty : (p.in_stock === false ? 0 : 20);
        var pVariants = Array.isArray(p.variants) ? p.variants : [];
        var fsList = Array.isArray(p.full_set_variants) && p.full_set_variants.length > 0 ? p.full_set_variants : pVariants;
        var fullSetPieces = Math.max(1, Number(p.full_set_pieces || fsList.length || p.wholesaler_mcq || 1));
        var wMcq = Math.max(1, parseInt(p.wholesaler_mcq || window.wholesalerMcq || p.moq || p.moq_single, 10) || 1);
        var minQty = isFullSet ? 1 : (isWholesaleLot ? wMcq : Math.max(1, Number(p.moq || p.moq_single || 1)));
        var qtyStep = isWholesaleLot ? minQty : 1;
        var selectedQty = minQty;
        var canBuyInitial = isFullSet ? (p.in_stock !== false) : (stockNum > 0);
        var qvAtcDefaultLabel = isFullSet ? 'ADD FULL SET TO BAG' : (isWholesaleLot ? 'ADD MCQ LOT TO BAG' : 'ADD TO BAG');
        var qvBuyDefaultLabel = isFullSet ? 'BUY FULL SET NOW' : (isWholesaleLot ? 'BUY MCQ LOT NOW' : 'BUY NOW');
        var qvPriceSuffix = isLotMode && effPrice > 0 ? ' / pc' : '';

        var lotBreakdownHtml = '';
        if (isFullSet && isTradeRole) {
            var setItems = fsList.length > 0 ? fsList : [{ color: defaultColor, size: defaultSize, sku: p.sku || '' }];
            lotBreakdownHtml =
                '<div class="qv-set-box">' +
                    '<div class="qv-set-title">' +
                        '<span>B2B Trade Full Set (' + fullSetPieces + (fullSetPieces === 1 ? ' Piece' : ' Pieces') + ')</span>' +
                        '<span class="qv-set-meta">' + colorArr.length + (colorArr.length === 1 ? ' Color' : ' Colors') + ' &bull; ' + fullSetPieces + ' pcs</span>' +
                    '</div>' +
                    '<div class="qv-set-sub">Complete catalog set with all configured Color &times; Size pieces. Set rate: <strong>₹' + Math.round(effPrice * fullSetPieces).toLocaleString('en-IN') + '</strong> (₹' + Math.round(effPrice).toLocaleString('en-IN') + ' / pc)</div>' +
                    '<div class="qv-set-grid">' +
                        setItems.map(function(fsv) {
                            var cNm = fsv.color_name || fsv.color || 'Standard';
                            var sNm = fsv.size_name || fsv.size || 'Standard';
                            var rSku = fsv.sku || '';
                            return '<div class="qv-set-chip">' +
                                '<span class="qv-set-dot" style="background:' + escQv(resolveColorHex(cNm)) + ';"></span>' +
                                '<strong class="qv-set-chip-col">' + escQv(cNm) + '</strong>' +
                                '<span class="qv-set-chip-div">/</span>' +
                                '<span>' + escQv(sNm) + '</span>' +
                                (rSku ? '<small class="qv-set-chip-sku">' + escQv(rSku) + '</small>' : '') +
                            '</div>';
                        }).join('') +
                    '</div>' +
                '</div>';
        } else if (isWholesaleLot) {
            var wsItems = pVariants.slice();
            if (wsItems.length === 0) {
                (colorArr.length ? colorArr : ['Standard']).forEach(function(c) {
                    (sizeArr.length ? sizeArr : ['Free Size']).forEach(function(s) {
                        wsItems.push({ color_name: c, size_name: s });
                    });
                });
            }
            lotBreakdownHtml =
                '<div class="qv-set-box">' +
                    '<div class="qv-set-title">' +
                        '<span>Wholesale MCQ Lot (' + wMcq + ' Pcs / Lot)</span>' +
                        '<span class="qv-set-meta">₹' + Math.round(effPrice * wMcq).toLocaleString('en-IN') + ' / lot</span>' +
                    '</div>' +
                    '<div class="qv-set-sub">₹' + Math.round(effPrice).toLocaleString('en-IN') + ' / piece &bull; Ordered in multiples of <strong>' + wMcq + ' pcs</strong></div>' +
                    '<div class="qv-set-grid">' +
                        wsItems.map(function(wsv) {
                            var cNm = wsv.color_name || wsv.color || 'Standard';
                            var sNm = wsv.size_name || wsv.size || 'Standard';
                            return '<div class="qv-set-chip">' +
                                '<span class="qv-set-dot" style="background:' + escQv(resolveColorHex(cNm)) + ';"></span>' +
                                '<strong class="qv-set-chip-col">' + escQv(cNm) + '</strong>' +
                                '<span class="qv-set-chip-div">/</span>' +
                                '<span>' + escQv(sNm) + '</span>' +
                            '</div>';
                        }).join('') +
                    '</div>' +
                '</div>';
        }

        var initTotalUnits = isFullSet ? selectedQty * fullSetPieces : selectedQty;
        var initTotalPrice = Math.round(effPrice * initTotalUnits);
        var initTotalLabel = isFullSet
            ? ('Total (' + selectedQty + (selectedQty === 1 ? ' Set' : ' Sets') + ' • ' + initTotalUnits + ' pcs)')
            : (isWholesaleLot
                ? ('Total (' + selectedQty + ' pcs • ' + Math.max(1, Math.floor(selectedQty / wMcq)) + (Math.floor(selectedQty / wMcq) === 1 ? ' Lot' : ' Lots') + ')')
                : ('Total (' + selectedQty + (selectedQty === 1 ? ' pc' : ' pcs') + ')'));
        var initQtyHint = isFullSet
            ? (initTotalUnits + ' physical pieces')
            : (isWholesaleLot
                ? (selectedQty + ' pieces (' + Math.max(1, Math.floor(selectedQty / wMcq)) + ' MCQ Lot)')
                : (stockNum > 0 ? (stockNum + ' in stock') : 'Out of stock'));

        var stockClass = !canBuyInitial ? 'out' : (stockNum <= 10 && !isFullSet ? 'low' : '');
        var stockLabel = !canBuyInitial ? 'Out of Stock' : (isFullSet ? ('In Stock • ' + fullSetPieces + ' pcs / set') : (stockNum <= 10 ? ('Only ' + stockNum + ' Left') : ('In Stock (' + stockNum + ' pcs)')));
        var tierBadge = !isPurchasable
            ? 'B2B Trade Exclusive'
            : (p.price_label || (isFullSet ? 'Full Set / pc' : (isWholesaleLot ? 'Wholesale Trade Price' : (userRole === 'reseller' ? 'Reseller Margin Price' : ''))));

        content.innerHTML =
            '<div class="modal-image-area-wrap">' +
                '<div class="qv-slider-container" id="qvSliderContainer">' +
                    (p.badge ? '<span class="modal-badge-tag">' + escQv(p.badge) + '</span>' : '') +
                    '<div class="qv-slider-track" id="qvSliderTrack">' + slidesHtml + '</div>' +
                    (maxSlides > 1 ? '<button type="button" class="qv-arrow qv-prev-arrow" id="qvPrevArrow" aria-label="Previous image"><svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"></polyline></svg></button>' : '') +
                    (maxSlides > 1 ? '<button type="button" class="qv-arrow qv-next-arrow" id="qvNextArrow" aria-label="Next image"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"></polyline></svg></button>' : '') +
                    (maxSlides > 1 ? '<div class="qv-slider-dots" id="qvSliderDots">' + dotsHtml + '</div>' : '') +
                '</div>' +
                (maxSlides > 1 ? '<div class="qv-thumbnails-wrap" id="qvThumbnailsWrap">' + thumbsHtml + '</div>' : '') +
            '</div>' +

            '<div class="modal-details">' +
                '<div class="qv-top-meta-bar">' +
                    '<div class="modal-brand-name">' + escQv((p.brand || "DT BRAND'S") + (p.category_name || p.category ? ' • ' + (p.category_name || p.category) : '')) + '</div>' +
                    '<div class="qv-sku-rating-group">' +
                        (p.sku ? '<span class="qv-sku-pill" id="qvSkuText">SKU: ' + escQv(p.sku) + '</span>' : '') +
                        (Number(p.rating || 0) > 0 && Number(p.reviews_count || 0) > 0 ? '<span class="qv-rating-pill"><svg width="11" height="11" viewBox="0 0 24 24" fill="#D4AF37" stroke="#8A681F" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' + Number(p.rating).toFixed(1) + ' (' + Number(p.reviews_count) + ')</span>' : '') +
                    '</div>' +
                '</div>' +

                '<h2 class="modal-name">' + escQv(prodTitle) + '</h2>' +

                '<div class="qv-live-status-row">' +
                    '<span class="qv-stock-pill ' + stockClass + '" id="qvStockBadge">' + escQv(stockLabel) + '</span>' +
                    (p.fabric ? '<span class="qv-fabric-pill">' + escQv(p.fabric) + '</span>' : '') +
                    (tierBadge ? '<span class="qv-rating-pill">' + escQv(tierBadge) + '</span>' : '') +
                '</div>' +

                '<div class="qv-price-card">' +
                    '<div class="qv-price-main-row">' +
                        '<span class="qv-price-val" id="qvPriceVal">' + (!isPurchasable ? 'Trade Exclusive' : (effPrice > 0 ? ('₹' + Number(effPrice).toLocaleString('en-IN') + qvPriceSuffix) : 'Price on request')) + '</span>' +
                        (isPurchasable && mrpVal > effPrice && !isFullSet ? '<span class="qv-mrp-val" id="qvMrpVal">MRP ₹' + Number(mrpVal).toLocaleString('en-IN') + '</span>' : '') +
                        (isPurchasable && discPct > 0 && !isFullSet ? '<span class="qv-discount-badge" id="qvDiscountBadge">' + discPct + '% OFF</span>' : '') +
                    '</div>' +
                    '<span class="qv-tax-line">' + (!isPurchasable ? 'Full Set catalog lots are restricted to verified Retailers &amp; Wholesalers.' : (isFullSet ? ('Set Total: ₹' + Math.round(effPrice * fullSetPieces).toLocaleString('en-IN') + ' (' + fullSetPieces + ' pcs) &bull; Inclusive of all taxes') : ('Inclusive of all taxes &bull; 100% Authentic Craftsmanship' + (minQty > 1 ? (' &bull; Min Order: ' + minQty + ' pcs') : '')))) + '</span>' +
                '</div>' +

                (!isPurchasable ? (
                    '<div class="qv-set-box" style="margin-top:4px;">' +
                        '<div class="qv-set-title"><span>B2B Trade Gate — Full Set Lot</span></div>' +
                        '<div class="qv-set-sub" style="margin-bottom:10px;">Please sign in with an approved Retailer or Wholesale account to unlock Full Set pricing and ordering.</div>' +
                        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                            '<a href="/account.php?tab=login" class="pdp-buy-btn qv-btn-gold" style="display:inline-flex;padding:0 16px;text-decoration:none;height:36px;">Partner Sign In</a>' +
                            '<a href="/shop.php?restricted=full_set" class="qv-gate-secondary-link">Browse Single Pieces</a>' +
                        '</div>' +
                    '</div>'
                ) : (
                (isLotMode ? (
                    lotBreakdownHtml +
                    '<div class="pdp-size-section qv-lot-chart-row">' +
                        '<div class="pdp-section-header">' +
                            '<span class="pdp-label-head">' + (isFullSet ? 'FULL SET SPECIFICATIONS' : 'LOT SPECIFICATIONS') + '</span>' +
                            '<button type="button" class="pdp-size-guide-link" id="qvPdBtn">' +
                                '<svg class="pdp-ruler-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.3 8.7 8.7 21.3c-1 1-2.6 1-3.6 0l-2.4-2.4c-1-1-1-2.6 0-3.6L15.3 2.7c1-1 2.6-1 3.6 0l2.4 2.4c1 1 1 2.6 0 3.6Z"></path><path d="m14.5 5.5-2.5 2.5"></path><path d="m11.5 8.5-1.5 1.5"></path><path d="m8.5 11.5-2.5 2.5"></path><path d="m5.5 14.5-1.5 1.5"></path></svg>' +
                                '<span>VIEW SIZE CHART</span>' +
                            '</button>' +
                        '</div>' +
                    '</div>'
                ) : (
                    '<div class="pdp-color-section">' +
                        '<div class="pdp-section-header">' +
                            '<span class="pdp-label-head">SELECT COLOUR: <strong id="qvSelectedColorName" class="pdp-selected-txt">' + escQv(defaultColor) + '</strong></span>' +
                        '</div>' +
                        '<div class="pdp-color-swatches" id="qvColorWrap">' + colorSwatchesHtml + '</div>' +
                    '</div>' +
                    '<div class="pdp-size-section">' +
                        '<div class="pdp-section-header">' +
                            '<span class="pdp-label-head">SELECT SIZE</span>' +
                            '<button type="button" class="pdp-size-guide-link" id="qvPdBtn">' +
                                '<svg class="pdp-ruler-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.3 8.7 8.7 21.3c-1 1-2.6 1-3.6 0l-2.4-2.4c-1-1-1-2.6 0-3.6L15.3 2.7c1-1 2.6-1 3.6 0l2.4 2.4c1 1 1 2.6 0 3.6Z"></path><path d="m14.5 5.5-2.5 2.5"></path><path d="m11.5 8.5-1.5 1.5"></path><path d="m8.5 11.5-2.5 2.5"></path><path d="m5.5 14.5-1.5 1.5"></path></svg>' +
                                '<span>VIEW SIZE CHART</span>' +
                            '</button>' +
                        '</div>' +
                        '<div class="pdp-size-grid" id="qvSizeWrap">' + sizeBtnsHtml + '</div>' +
                    '</div>'
                )) +

                '<div class="qv-qty-row">' +
                    '<div class="qv-qty-meta">' +
                        '<span class="qv-qty-label">' + (isFullSet ? 'Quantity (Sets)' : (isWholesaleLot ? 'Quantity (Pieces)' : 'Quantity')) + '</span>' +
                        '<span class="qv-qty-hint" id="qvQtyHint">' + escQv(initQtyHint) + '</span>' +
                    '</div>' +
                    '<div class="qv-qty-stepper">' +
                        '<button type="button" class="qv-qty-btn" id="qvQtyDec" aria-label="Decrease quantity">&minus;</button>' +
                        '<span class="qv-qty-val" id="qvQtyVal">' + selectedQty + '</span>' +
                        '<button type="button" class="qv-qty-btn" id="qvQtyInc" aria-label="Increase quantity">+</button>' +
                    '</div>' +
                '</div>' +

                '<div class="pdp-actions-container qv-sticky-actions" id="qvActionBar">' +
                    '<div class="qv-total-bar">' +
                        '<span class="qv-total-label" id="qvTotalLabel">' + escQv(initTotalLabel) + '</span>' +
                        '<span class="qv-total-val" id="qvTotalVal">₹' + initTotalPrice.toLocaleString('en-IN') + '</span>' +
                    '</div>' +
                    '<div class="qv-action-err" id="qvActionErr" style="display:none;"></div>' +
                    '<div class="pdp-btn-row qv-role-btn-row">' +
                        '<button type="button" class="pdp-atc-btn qv-role-atc-btn" id="qvAtc"' + (!canBuyInitial ? ' disabled' : '') + '>' +
                            '<svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>' +
                            '<span>' + escQv(!canBuyInitial ? 'OUT OF STOCK' : qvAtcDefaultLabel) + '</span>' +
                        '</button>' +
                        '<button type="button" class="pdp-buy-btn qv-role-buy-btn" id="qvBuyNow"' + (!canBuyInitial ? ' disabled' : '') + '>' +
                            '<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>' +
                            '<span>' + escQv(!canBuyInitial ? 'UNAVAILABLE' : qvBuyDefaultLabel) + '</span>' +
                        '</button>' +
                    '</div>' +
                '</div>')) +

                '<div class="modal-perks">' +
                    '<div class="m-perk-item">' +
                        '<svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
                        '<span>100% Original Authentic Product</span>' +
                    '</div>' +
                    '<div class="m-perk-item">' +
                        '<svg viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>' +
                        '<span>Fast Express Delivery &amp; 7-Day Exchange</span>' +
                    '</div>' +
                '</div>' +
                (p.id ? '<a href="/product.php?id=' + encodeURIComponent(p.id) + '" class="qv-full-details-link">View Full Product Details &rarr;</a>' : '') +
            '</div>';

        var sliderContainer = document.getElementById('qvSliderContainer');
        var sliderTrack = document.getElementById('qvSliderTrack');
        var dotsWrap = document.getElementById('qvSliderDots');
        var thumbsWrap = document.getElementById('qvThumbnailsWrap');
        var prevBtn = document.getElementById('qvPrevArrow');
        var nextBtn = document.getElementById('qvNextArrow');

        function gotoSlide(idx) {
            if (maxSlides <= 1 || !sliderTrack) return;
            if (idx < 0) idx = maxSlides - 1;
            if (idx >= maxSlides) idx = 0;
            currentSlideIndex = idx;
            var targetImgWrap = sliderTrack.children[currentSlideIndex];
            if (targetImgWrap) {
                sliderTrack.scrollTo({ left: targetImgWrap.offsetLeft, behavior: 'smooth' });
            }
            if (dotsWrap) {
                Array.from(dotsWrap.children).forEach(function(dot, i) {
                    dot.classList.toggle('active', i === currentSlideIndex);
                });
            }
            if (thumbsWrap) {
                Array.from(thumbsWrap.children).forEach(function(thumb, i) {
                    thumb.classList.toggle('active', i === currentSlideIndex);
                });
            }
        }

        if (sliderTrack && maxSlides > 1) {
            sliderTrack.addEventListener('scroll', function() {
                var w = sliderTrack.clientWidth;
                if (w > 0) {
                    var idx = Math.round(sliderTrack.scrollLeft / w);
                    if (idx !== currentSlideIndex && idx >= 0 && idx < maxSlides) {
                        currentSlideIndex = idx;
                        if (dotsWrap) {
                            Array.from(dotsWrap.children).forEach(function(dot, i) { dot.classList.toggle('active', i === currentSlideIndex); });
                        }
                        if (thumbsWrap) {
                            Array.from(thumbsWrap.children).forEach(function(thumb, i) { thumb.classList.toggle('active', i === currentSlideIndex); });
                        }
                    }
                }
            });
        }

        function stopAutoSlide() {
            if (window.qvSliderInterval) {
                clearInterval(window.qvSliderInterval);
                window.qvSliderInterval = null;
            }
        }
        function startAutoSlide() {
            stopAutoSlide();
            if (maxSlides > 1) {
                window.qvSliderInterval = setInterval(function() { gotoSlide(currentSlideIndex + 1); }, 3800);
            }
        }
        function restartAutoSlide() {
            stopAutoSlide();
            startAutoSlide();
        }

        if (prevBtn) prevBtn.addEventListener('click', function(e) { e.stopPropagation(); gotoSlide(currentSlideIndex - 1); restartAutoSlide(); });
        if (nextBtn) nextBtn.addEventListener('click', function(e) { e.stopPropagation(); gotoSlide(currentSlideIndex + 1); restartAutoSlide(); });
        if (dotsWrap) {
            dotsWrap.querySelectorAll('.qv-dot').forEach(function(dot) {
                dot.addEventListener('click', function(e) { e.stopPropagation(); gotoSlide(parseInt(dot.dataset.idx, 10)); restartAutoSlide(); });
            });
        }
        if (thumbsWrap) {
            thumbsWrap.querySelectorAll('.qv-thumb').forEach(function(thumb) {
                thumb.addEventListener('click', function(e) { e.stopPropagation(); gotoSlide(parseInt(thumb.dataset.idx, 10)); restartAutoSlide(); });
            });
        }
        if (sliderContainer && maxSlides > 1) {
            sliderContainer.addEventListener('mouseenter', stopAutoSlide);
            sliderContainer.addEventListener('mouseleave', startAutoSlide);
        }
        startAutoSlide();

        var activeColor = defaultColor;
        var activeSize = defaultSize;
        var activePrice = effPrice;
        var activeStock = stockNum;
        var activeImage = imagesList[0];

        function syncQvSizesForColor(col) {
            if (!Array.isArray(p.variants) || p.variants.length === 0) return;
            var normCol = String(col || '').toLowerCase().trim();
            var activeList = p.variants.filter(function(v) {
                return String(v.status || 'active').toLowerCase().trim() === 'active' &&
                       String(v.color_name || v.color || '').toLowerCase().trim() === normCol;
            });
            var availMap = {};
            activeList.forEach(function(v) {
                var sKey = String(v.size_name || v.size || '').toLowerCase().trim();
                if (sKey) availMap[sKey] = v;
            });
            var sizeBtns = content.querySelectorAll('#qvSizeWrap .pdp-size-btn');
            var firstInStock = null;
            var firstValid = null;
            var curValid = false;
            sizeBtns.forEach(function(b) {
                var sKey = String(b.dataset.sz || '').toLowerCase().trim();
                var mv = availMap[sKey];
                if (mv) {
                    var mvStk = typeof mv.stock_qty === 'number' ? mv.stock_qty : stockNum;
                    b.style.display = '';
                    b.style.opacity = mvStk > 0 ? '1' : '0.45';
                    b.disabled = mvStk <= 0;
                    if (!firstValid) firstValid = b;
                    if (mvStk > 0 && !firstInStock) firstInStock = b;
                    if (b.classList.contains('active') && mvStk > 0) curValid = true;
                    else if (mvStk <= 0) b.classList.remove('active');
                } else {
                    b.classList.remove('active');
                    b.style.display = 'none';
                    b.disabled = true;
                }
            });
            if (!curValid) {
                var pick = firstInStock || firstValid;
                if (pick) {
                    pick.classList.add('active');
                    activeSize = pick.dataset.sz || defaultSize;
                }
            }
        }

        function getQvSelection() {
            if (isFullSet) {
                return {
                    variant_id: null,
                    sku: p.sku || '',
                    color: 'All Configured Colors',
                    size: 'All Configured Sizes',
                    price: effPrice,
                    stock: p.in_stock === false ? 0 : Math.max(1, stockNum),
                    selling_type: 'full_set',
                    mcq: fullSetPieces,
                    full_set_pieces: fullSetPieces,
                    missing: false
                };
            }
            if (isWholesaleLot) {
                return {
                    variant_id: null,
                    sku: p.sku || '',
                    color: 'All Colors (' + Math.max(1, colorArr.length) + ')',
                    size: 'All Sizes (' + Math.max(1, sizeArr.length) + ')',
                    price: effPrice,
                    stock: stockNum > 0 ? stockNum : 100,
                    selling_type: 'single_piece',
                    mcq: wMcq,
                    full_set_pieces: 1,
                    missing: false
                };
            }
            var hasVariants = pVariants.length > 0;
            var matched = null;
            if (hasVariants) {
                matched = pVariants.find(function(v) {
                    if (String(v.status || 'active').toLowerCase().trim() !== 'active') return false;
                    return String(v.color_name || v.color || '').toLowerCase().trim() === activeColor.toLowerCase().trim() &&
                           String(v.size_name || v.size || '').toLowerCase().trim() === activeSize.toLowerCase().trim();
                });
            }
            var vStock = matched
                ? (typeof matched.stock_qty === 'number' ? matched.stock_qty : stockNum)
                : (hasVariants ? 0 : stockNum);
            return {
                variant_id: matched ? (matched.id || matched.variant_id || null) : null,
                sku: (matched && matched.sku) ? matched.sku : (p.sku || ''),
                color: activeColor,
                size: activeSize,
                price: (matched && Number(matched.price) > 0) ? Number(matched.price) : effPrice,
                mrp: (matched && Number(matched.mrp) > 0) ? Number(matched.mrp) : mrpVal,
                image: (matched && matched.image) ? matched.image : (p.primary_image || p.image || imagesList[0]),
                stock: vStock,
                selling_type: 'single_piece',
                mcq: 1,
                full_set_pieces: 1,
                missing: hasVariants && !matched
            };
        }

        function refreshSelectionState() {
            var sel = getQvSelection();
            activePrice = sel.price;
            var curMrp = sel.mrp || mrpVal;
            var curDisc = curMrp > activePrice ? Math.round(((curMrp - activePrice) / curMrp) * 100) : discPct;
            activeStock = sel.stock;
            activeImage = sel.image || (p.primary_image || p.image || imagesList[0]);

            var priceEl = document.getElementById('qvPriceVal');
            var mrpEl = document.getElementById('qvMrpVal');
            var discEl = document.getElementById('qvDiscountBadge');
            var skuEl = document.getElementById('qvSkuText');
            var stockEl = document.getElementById('qvStockBadge');
            var atcEl = document.getElementById('qvAtc');
            var buyEl = document.getElementById('qvBuyNow');
            var qtyHintEl = document.getElementById('qvQtyHint');
            var totalLblEl = document.getElementById('qvTotalLabel');
            var totalValEl = document.getElementById('qvTotalVal');
            var errEl = document.getElementById('qvActionErr');

            var blocked = !isPurchasable || (isFullSet ? (p.in_stock === false) : (sel.missing || activeStock <= 0));

            if (priceEl && isPurchasable) {
                priceEl.textContent = activePrice > 0 ? ('₹' + Number(activePrice).toLocaleString('en-IN') + qvPriceSuffix) : 'Price on request';
            }
            if (mrpEl && curMrp > activePrice && !isFullSet) mrpEl.textContent = 'MRP ₹' + Number(curMrp).toLocaleString('en-IN');
            if (discEl && curDisc > 0 && !isFullSet) discEl.textContent = curDisc + '% OFF';
            if (skuEl && sel.sku) skuEl.textContent = 'SKU: ' + sel.sku;

            if (stockEl) {
                if (sel.missing && !isLotMode) {
                    stockEl.className = 'qv-stock-pill out';
                    stockEl.textContent = 'Unavailable Combination';
                } else if (blocked) {
                    stockEl.className = 'qv-stock-pill out';
                    stockEl.textContent = 'Out of Stock';
                } else if (isFullSet) {
                    stockEl.className = 'qv-stock-pill';
                    stockEl.textContent = 'In Stock • ' + fullSetPieces + ' pcs / set';
                } else {
                    stockEl.className = 'qv-stock-pill' + (activeStock <= 10 ? ' low' : '');
                    stockEl.textContent = activeStock <= 10 ? ('Only ' + activeStock + ' Left') : ('In Stock (' + activeStock + ' pcs)');
                }
            }

            if (!isFullSet && activeStock > 0 && selectedQty > activeStock) {
                selectedQty = Math.max(minQty, Math.floor(activeStock / qtyStep) * qtyStep || minQty);
                var qv = document.getElementById('qvQtyVal');
                if (qv) qv.textContent = selectedQty;
            }

            var totalUnits = isFullSet ? selectedQty * fullSetPieces : selectedQty;
            var totalPrice = Math.round(activePrice * totalUnits);
            if (qtyHintEl) {
                if (isFullSet) {
                    qtyHintEl.textContent = totalUnits + ' physical pieces';
                } else if (isWholesaleLot) {
                    var lots = Math.max(1, Math.floor(selectedQty / wMcq));
                    qtyHintEl.textContent = selectedQty + ' pieces (' + lots + (lots === 1 ? ' MCQ Lot' : ' MCQ Lots') + ')';
                } else {
                    qtyHintEl.textContent = sel.missing ? 'Choose another size' : (activeStock > 0 ? (activeStock + ' in stock') : 'Out of stock');
                }
            }
            if (totalLblEl) {
                if (isFullSet) {
                    totalLblEl.textContent = 'Total (' + selectedQty + (selectedQty === 1 ? ' Set' : ' Sets') + ' • ' + totalUnits + ' pcs)';
                } else if (isWholesaleLot) {
                    var lotsCnt = Math.max(1, Math.floor(selectedQty / wMcq));
                    totalLblEl.textContent = 'Total (' + selectedQty + ' pcs • ' + lotsCnt + (lotsCnt === 1 ? ' Lot' : ' Lots') + ')';
                } else {
                    totalLblEl.textContent = 'Total (' + selectedQty + (selectedQty === 1 ? ' pc' : ' pcs') + ')';
                }
            }
            if (totalValEl) {
                totalValEl.textContent = '₹' + totalPrice.toLocaleString('en-IN');
            }

            if (atcEl) {
                atcEl.disabled = blocked;
                var atcSpan = atcEl.querySelector('span');
                if (atcSpan) atcSpan.textContent = blocked ? (sel.missing ? 'UNAVAILABLE' : 'OUT OF STOCK') : qvAtcDefaultLabel;
            }
            if (buyEl) {
                buyEl.disabled = blocked;
                var buySpan = buyEl.querySelector('span');
                if (buySpan) buySpan.textContent = blocked ? 'UNAVAILABLE' : qvBuyDefaultLabel;
            }
            if (errEl) {
                errEl.style.display = 'none';
                errEl.textContent = '';
            }

            if (!isLotMode && sel.image) {
                var slideIdx = imagesList.indexOf(sel.image);
                if (slideIdx >= 0) gotoSlide(slideIdx);
            }
        }

        content.querySelectorAll('.pdp-color-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                content.querySelectorAll('.pdp-color-btn').forEach(function(b) { b.classList.remove('active'); });
                btn.classList.add('active');
                activeColor = btn.dataset.color || defaultColor;
                var colorNameEl = document.getElementById('qvSelectedColorName');
                if (colorNameEl) colorNameEl.textContent = activeColor;
                syncQvSizesForColor(activeColor);
                refreshSelectionState();
            });
        });

        content.querySelectorAll('.pdp-size-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                if (btn.disabled) return;
                content.querySelectorAll('.pdp-size-btn').forEach(function(b) { b.classList.remove('active'); });
                btn.classList.add('active');
                activeSize = btn.dataset.sz || defaultSize;
                var sizeNameEl = document.getElementById('qvSelectedSizeName');
                if (sizeNameEl) sizeNameEl.textContent = activeSize;
                refreshSelectionState();
            });
        });

        if (!isLotMode) {
            syncQvSizesForColor(activeColor);
        }
        refreshSelectionState();

        var decBtn = document.getElementById('qvQtyDec');
        var incBtn = document.getElementById('qvQtyInc');
        var qtyEl = document.getElementById('qvQtyVal');
        if (decBtn && qtyEl) {
            decBtn.addEventListener('click', function() {
                if (selectedQty > minQty) {
                    selectedQty = Math.max(minQty, selectedQty - qtyStep);
                    qtyEl.textContent = selectedQty;
                    refreshSelectionState();
                }
            });
        }
        if (incBtn && qtyEl) {
            incBtn.addEventListener('click', function() {
                var cap = isFullSet ? 500 : (activeStock > 0 ? Math.min(500, Math.max(minQty, activeStock)) : 99);
                if (selectedQty + qtyStep <= cap) {
                    selectedQty += qtyStep;
                    qtyEl.textContent = selectedQty;
                    refreshSelectionState();
                }
            });
        }

        var qvPdBtn = document.getElementById('qvPdBtn');
        if (qvPdBtn) {
            qvPdBtn.addEventListener('click', function() {
                window.openProductDetails(p, activeSize);
            });
        }

        function buildQvCartPayload() {
            var sel = getQvSelection();
            var blocked = !isPurchasable || (isFullSet ? (p.in_stock === false) : (sel.missing || sel.stock <= 0));
            if (blocked) {
                var errEl = document.getElementById('qvActionErr');
                if (errEl) {
                    errEl.style.display = 'block';
                    errEl.textContent = sel.missing
                        ? 'Please pick an available Color and Size combination.'
                        : 'This selection is currently out of stock.';
                }
                return null;
            }
            var unitPrice = Number(sel.price || effPrice || 0);
            var itemData = Object.assign({}, p, {
                id: p.id,
                product_id: p.id,
                variant_id: sel.variant_id,
                product_type: sel.selling_type,
                selling_type: sel.selling_type,
                name: prodTitle,
                sku: sel.sku || p.sku || '',
                image: activeImage,
                size: sel.size,
                color: sel.color,
                qty: selectedQty,
                price: unitPrice,
                effective_price: unitPrice,
                stock: sel.stock,
                mcq: sel.mcq,
                full_set_pieces: sel.full_set_pieces
            });
            return { item: itemData, sel: sel };
        }

        var qvAtc = document.getElementById('qvAtc');
        if (qvAtc) {
            qvAtc.addEventListener('click', function() {
                var payload = buildQvCartPayload();
                if (!payload) return;
                window.closeQV();
                if (typeof window.dtAddToCart === 'function') {
                    window.dtAddToCart(payload.item, {
                        qty: selectedQty,
                        size: payload.sel.size,
                        color: payload.sel.color,
                        variant_id: payload.sel.variant_id,
                        mcq: payload.sel.mcq,
                        full_set_pieces: payload.sel.full_set_pieces,
                        openDrawer: true
                    });
                } else if (typeof window.addToCart === 'function') {
                    window.addToCart(payload.item, {
                        qty: selectedQty,
                        size: payload.sel.size,
                        color: payload.sel.color,
                        mcq: payload.sel.mcq
                    });
                }
            });
        }

        var qvBuyNow = document.getElementById('qvBuyNow');
        if (qvBuyNow) {
            qvBuyNow.addEventListener('click', function() {
                var payload = buildQvCartPayload();
                if (!payload) return;
                if (typeof window.dtBuyNow === 'function') {
                    window.dtBuyNow(payload.item, {
                        qty: selectedQty,
                        size: payload.sel.size,
                        color: payload.sel.color,
                        variant_id: payload.sel.variant_id,
                        mcq: payload.sel.mcq,
                        full_set_pieces: payload.sel.full_set_pieces
                    });
                    return;
                }
                if (typeof window.dtAddToCart === 'function') {
                    window.dtAddToCart(payload.item, {
                        qty: selectedQty,
                        size: payload.sel.size,
                        color: payload.sel.color,
                        variant_id: payload.sel.variant_id,
                        mcq: payload.sel.mcq,
                        full_set_pieces: payload.sel.full_set_pieces,
                        openDrawer: false
                    });
                } else if (typeof window.addToCart === 'function') {
                    window.addToCart(payload.item, {
                        qty: selectedQty,
                        size: payload.sel.size,
                        color: payload.sel.color,
                        mcq: payload.sel.mcq,
                        openDrawer: false
                    });
                }
                window.closeQV();
                setTimeout(function() {
                    if (typeof window.openCheckout === 'function') {
                        window.openCheckout();
                    } else if (typeof window.openCheckoutModal === 'function') {
                        window.openCheckoutModal();
                    } else {
                        window.location.href = '/checkout.php?buy_id=' + encodeURIComponent(p.id) + '&qty=' + encodeURIComponent(selectedQty);
                    }
                }, 80);
            });
        }
    }

    window.openQV = function(id) {
        var overlay = document.getElementById('quickViewOverlay');
        var content = document.getElementById('quickModalContent');
        if (!overlay || !content) return;

        var idKey = typeof id === 'object' && id !== null ? String(id.id || '') : String(id || '');
        var nowTs = Date.now();
        if (overlay.classList.contains('open') && idKey && window._qvLastKey === idKey && nowTs - (window._qvLastTs || 0) < 250) {
            return;
        }
        window._qvLastKey = idKey;
        window._qvLastTs = nowTs;

        var seq = ++_qvRequestSeq;
        var products = window.allProducts || window.catalogProducts || window.products || window.shopProductsData || [];
        var p = null;
        if (typeof id === 'object' && id !== null) {
            p = id;
        } else if (id !== undefined && id !== null && String(id).trim() !== '') {
            p = products.find(function(x) {
                return x && (Number(x.id) === Number(id) || String(x.id) === String(id) || (x.sku && String(x.sku) === String(id)));
            });
        }

        overlay.removeAttribute('inert');
        overlay.classList.add('open');
        overlay.setAttribute('aria-hidden', 'false');
        document.body.classList.add('qv-modal-open');
        if (typeof window.dtSyncBodyScrollLock === 'function') {
            window.dtSyncBodyScrollLock();
        } else {
            document.body.style.overflow = 'hidden';
        }
        content.scrollTop = 0;

        if (p) {
            renderQVProduct(p, content, overlay);
        } else {
            content.innerHTML =
                '<div style="grid-column:1/-1;padding:42px 20px;text-align:center;color:#64748B;font-weight:700;">Loading live product specifications from SQL...</div>';
        }

        var lookupId = (p && p.id) || (typeof id !== 'object' ? id : '');
        if (!lookupId || (p && p.is_purchasable === false)) return;

        fetch('/api/products.php?id=' + encodeURIComponent(lookupId), { credentials: 'same-origin' })
            .then(function(r) { return r.json().catch(function() { return null; }); })
            .then(function(res) {
                if (seq !== _qvRequestSeq || !overlay.classList.contains('open')) return;
                if (res && res.success && res.product) {
                    upsertCatalogCache(res.product);
                    renderQVProduct(res.product, content, overlay);
                } else if (res && res.code === 'B2B_WHOLESALE_ONLY') {
                    content.innerHTML =
                        '<div style="grid-column:1/-1;padding:42px 20px;text-align:center;">' +
                            '<h3 class="modal-name" style="margin:0 0 8px;color:#111827;font-family:\'Cinzel\',serif;">B2B Trade Exclusive — Full Set</h3>' +
                            '<p style="margin:0 0 16px;color:#64748B;font-size:0.86rem;">Full Set catalog lots are exclusively available to verified Retailers and Wholesale Partners.</p>' +
                            '<a href="/account.php?tab=login" class="pdp-buy-btn" style="display:inline-flex;padding:0 20px;text-decoration:none;">Partner Sign In</a>' +
                        '</div>';
                } else if (!p) {
                    content.innerHTML =
                        '<div style="grid-column:1/-1;padding:42px 20px;text-align:center;">' +
                            '<h3 class="modal-name" style="margin:0 0 8px;color:#111827;font-family:\'Cinzel\',serif;">Product Unavailable</h3>' +
                            '<p style="margin:0 0 16px;color:#64748B;font-size:0.86rem;">This design has been updated or removed from the live catalog.</p>' +
                            '<a href="/shop" class="pdp-buy-btn" style="display:inline-flex;padding:0 20px;text-decoration:none;">Explore Live Catalog</a>' +
                        '</div>';
                }
            })
            .catch(function() {
                if (seq !== _qvRequestSeq || !overlay.classList.contains('open')) return;
                if (!p) {
                    content.innerHTML =
                        '<div style="grid-column:1/-1;padding:42px 20px;text-align:center;color:#DC2626;font-weight:700;">Unable to connect to live product catalog.</div>';
                }
            });
    };

    window.openQuickView = window.openQV;
    window.openQuickViewModal = window.openQV;

    window.closeQV = function() {
        _qvRequestSeq++;
        var overlay = document.getElementById('quickViewOverlay');
        if (overlay) {
            if (document.activeElement && overlay.contains(document.activeElement)) {
                document.activeElement.blur();
            }
            overlay.classList.remove('open');
            overlay.setAttribute('aria-hidden', 'true');
            overlay.setAttribute('inert', '');
            document.body.classList.remove('qv-modal-open');
            if (typeof window.dtSyncBodyScrollLock === 'function') {
                window.dtSyncBodyScrollLock();
            } else {
                document.body.style.overflow = '';
            }
        }
        if (window.qvSliderInterval) {
            clearInterval(window.qvSliderInterval);
            window.qvSliderInterval = null;
        }
    };
    window.closeQuickView = window.closeQV;
    window.closeQuickViewModal = window.closeQV;

    function formatQvFullDescription(raw) {
        var text = String(raw || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
        if (!text) {
            return "Handcrafted luxury ethnic wear from DT Brand's Heritage Collection.\n\n• Premium fabric draping & authentic finish\n• Quality checked at Surat Atelier before dispatch";
        }
        // Escape all HTML first (zero XSS)
        var safe = escQv(text);
        // Preserve intentional gaps & add clean breaks before inline key labels when admin pasted without newlines
        safe = safe.replace(/\s+(?=(?:FABRIC|SAREE\s+LENGTH|BLOUSE\s+PIECE|BLOUSE|LENGTH|WIDTH|WEIGHT|WORK|WEAVE|ZARI|PALLU|BORDER|SIZE|COLOU?RS?|OCCASION|WASH\s+CARE|CARE|RATE|PRICE|NOTE|QUALITY)\s*[:\-])/gi, '\n');
        // Highlight key labels cleanly
        safe = safe.replace(/(^|\n)(\s*(?:FABRIC|SAREE\s+LENGTH|BLOUSE\s+PIECE|BLOUSE|LENGTH|WIDTH|WEIGHT|WORK|WEAVE|ZARI|PALLU|BORDER|SIZE|COLOU?RS?|OCCASION|WASH\s+CARE|CARE|RATE|PRICE|NOTE|QUALITY)\s*[:\-])/gi, '$1<strong class="pd-desc-key">$2</strong>');
        // Turn blank lines into subtle gilded separators & single newlines into crisp <br>
        safe = safe.replace(/\n{2,}/g, '<span class="pd-desc-sep"></span>').replace(/\n/g, '<br>');
        return safe;
    }

    function buildSizeChartHtml(p, activeSize) {
        var szList = parseQvList(p.sizes || p.size, ['Free Size']);
        var catLower = String(p.category_name || p.category || '').toLowerCase();
        var selLower = String(activeSize || '').toLowerCase();

        var isApparel = szList.some(function(s) {
            return /^(xs|s|m|l|xl|xxl|2xl|3xl|\d{2})$/i.test(s);
        }) || catLower.indexOf('kurti') !== -1 || catLower.indexOf('gown') !== -1 || catLower.indexOf('lehenga') !== -1;

        if (!isApparel) {
            return '<table class="pd-size-table">' +
                '<thead><tr><th>Measurement / Fit</th><th>Standard Spec</th><th>Blouse / Cut</th><th>Recommended Fit</th></tr></thead>' +
                '<tbody>' +
                    '<tr class="selected-row"><td><strong>Saree + Blouse Cut</strong></td><td><strong>5.50 Meters</strong> Saree</td><td><strong>0.80 Meters</strong> (Unstitched)</td><td>Total <strong>6.30m</strong> Cut</td></tr>' +
                    '<tr><td>Saree Width (Height)</td><td>44" – 46" Inches</td><td>Pre-fall Ready Edge</td><td>Heights 5\'0" – 5\'11"</td></tr>' +
                    '<tr><td>Blouse Stitching Fit</td><td>Customizable</td><td>Tailor-Friendly Cut</td><td>Bust 28" – 44" (XS–3XL)</td></tr>' +
                    '<tr><td>Pallu &amp; Border Drop</td><td>Full Pleated Drape</td><td>Rich Zari / Print Border</td><td>Festive &amp; Wedding Ready</td></tr>' +
                '</tbody></table>' +
                '<div class="pd-guide-note"><strong>Why "Free Size (6.3m)"?</strong> Every standard saree comes as a continuous <strong>6.30 meter</strong> fabric cut (5.50m drape + 0.80m unstitched blouse piece). Gentle dry clean or mild hand wash recommended to preserve sheen &amp; colour.</div>';
        }

        var measurements = {
            'XS': ['34"', '28"', '36"', '42" – 44"'],
            'S': ['36"', '30"', '38"', '43" – 45"'],
            'M': ['38"', '32"', '40"', '44" – 46"'],
            'L': ['40"', '34"', '42"', '44" – 46"'],
            'XL': ['42"', '36"', '44"', '45" – 47"'],
            'XXL': ['44"', '38"', '46"', '45" – 47"'],
            '2XL': ['44"', '38"', '46"', '45" – 47"'],
            '3XL': ['46"', '40"', '48"', '46" – 48"'],
            'Free Size': ['34" – 42"', '28" – 38"', 'Free Fit', '44" – 46"']
        };
        var rowsHtml = (szList.length > 0 ? szList : ['S', 'M', 'L', 'XL', 'XXL']).map(function(sz) {
            var key = sz.toUpperCase() === 'FREE SIZE' ? 'Free Size' : sz.toUpperCase();
            var m = measurements[key] || ['38" – 42"', '32" – 36"', 'Standard', '44" – 46"'];
            var cls = sz.toLowerCase() === selLower ? ' class="selected-row"' : '';
            return '<tr' + cls + '><td><strong>' + escQv(sz) + '</strong></td><td>' + m[0] + '</td><td>' + m[1] + '</td><td>' + m[2] + '</td><td>' + m[3] + '</td></tr>';
        }).join('');

        return '<table class="pd-size-table">' +
            '<thead><tr><th>Size</th><th>Bust (in)</th><th>Waist (in)</th><th>Hip (in)</th><th>Length</th></tr></thead>' +
            '<tbody>' + rowsHtml + '</tbody></table>' +
            '<div class="pd-guide-note"><strong>Fit Tip:</strong> Measure around the fullest part of your bust &amp; waist comfortably. Between sizes? Pick one size up for relaxed ethnic comfort.</div>';
    }

    /* Full Product Details & Size Chart Modal Controller */
    window.openProductDetails = function(id, activeSize) {
        var modal = document.getElementById('productDetailsModal');
        if (!modal) return;

        var products = window.allProducts || window.catalogProducts || window.products || window.shopProductsData || [];
        var p = null;
        if (typeof id === 'object' && id !== null) {
            p = id;
        } else {
            p = products.find(function(x) { return x && (Number(x.id) === Number(id) || String(x.id) === String(id) || String(x.sku) === String(id)); });
        }
        if (!p) p = window.currentQVProduct;
        if (!p) return;

        var mergedHexMap = Object.assign({}, colorHexMap, p.color_hex_map || {});
        var prodTitle = p.name || p.title || 'Product Details';
        var effPrice = resolveQvPrice(p);
        var mrpVal = Number(p.mrp || p.old_price || 0);
        var discPct = mrpVal > effPrice ? Math.round(((mrpVal - effPrice) / mrpVal) * 100) : Number(p.discount || 0);

        document.getElementById('pdTitle').textContent = prodTitle;
        document.getElementById('pdCategory').textContent = (p.category_name || p.category || 'Ethnic Wear') + ' • DT Brand\'s Luxury' + (p.sku ? (' • ' + p.sku) : '');
        document.getElementById('pdImg').src = p.primary_image || p.image || '/assets/images/no-image.svg';
        document.getElementById('pdPrice').textContent = '₹' + Number(effPrice).toLocaleString('en-IN');

        var oldPriceEl = document.getElementById('pdOldPrice');
        if (mrpVal > effPrice) {
            oldPriceEl.textContent = '₹' + Number(mrpVal).toLocaleString('en-IN');
            oldPriceEl.style.display = 'inline';
        } else {
            oldPriceEl.style.display = 'none';
        }

        var discountEl = document.getElementById('pdDiscountVal');
        if (discPct > 0) {
            discountEl.textContent = discPct + '% OFF';
            discountEl.style.display = 'inline-block';
        } else {
            discountEl.textContent = 'Best Luxury Price';
        }

        var sizesWrap = document.getElementById('pdSizesWrap');
        if (sizesWrap) {
            var szs = parseQvList(p.sizes || p.size, ['Free Size']);
            sizesWrap.innerHTML = szs.map(function(s) { return '<span class="pd-size-pill">' + escQv(s) + '</span>'; }).join('');
        }

        var colorsWrap = document.getElementById('pdColorsWrap');
        var cols = parseQvList(p.colors || p.color, ['Signature Gold']);
        if (colorsWrap) {
            colorsWrap.innerHTML = cols.map(function(c) {
                var hex = mergedHexMap[c] || '#8A681F';
                return '<span class="pd-size-pill" style="display:inline-flex; align-items:center; gap:5px;"><span style="width:8px; height:8px; border-radius:50%; background:' + escQv(hex) + '; display:inline-block; border:1px solid rgba(0,0,0,0.2);"></span>' + escQv(c) + '</span>';
            }).join('');
        }

        var chartWrap = document.getElementById('pdSizeChartTableWrap');
        if (chartWrap) {
            chartWrap.innerHTML = buildSizeChartHtml(p, activeSize);
        }

        var descEl = document.getElementById('pdFullDesc');
        if (descEl) {
            descEl.innerHTML = formatQvFullDescription(p.description || '');
        }

        document.getElementById('pdFabricVal').textContent = p.fabric || 'Pure Silk';
        document.getElementById('pdSpecFabric').textContent = (p.fabric || 'Pure Silk') + (p.weave ? (' (' + p.weave + ')') : '');
        document.getElementById('pdSpecColor').textContent = cols.join(', ');
        document.getElementById('pdSpecCategory').textContent = p.category_name || p.category || 'Ethnic Wear';
        var stk = typeof p.stock_qty === 'number' ? p.stock_qty : (p.in_stock === false ? 0 : 20);
        document.getElementById('pdStockVal').textContent = stk > 0 ? ('In Stock (' + stk + ' units ready to ship)') : 'Out of Stock';

        modal.removeAttribute('inert');
        modal.classList.add('active');
        modal.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
    };

    window.closeProductDetails = function() {
        var modal = document.getElementById('productDetailsModal');
        if (modal) {
            if (document.activeElement && modal.contains(document.activeElement)) {
                document.activeElement.blur();
            }
            modal.classList.remove('active');
            modal.setAttribute('aria-hidden', 'true');
            modal.setAttribute('inert', '');
            if (typeof window.dtSyncBodyScrollLock === 'function') {
                window.dtSyncBodyScrollLock();
            } else {
                document.body.style.overflow = '';
            }
        }
    };

    window.addEventListener('dt:order-completed', function() {
        if (window.currentQVProduct && window.currentQVProduct.id) {
            fetch('/api/products.php?id=' + encodeURIComponent(window.currentQVProduct.id), { credentials: 'same-origin' })
                .then(function(r) { return r.json().catch(function() { return null; }); })
                .then(function(res) {
                    if (res && res.success && res.product) upsertCatalogCache(res.product);
                })
                .catch(function() {});
        }
    });

    /* Bind events on DOM ready */
    document.addEventListener('DOMContentLoaded', function() {
        var overlay = document.getElementById('quickViewOverlay');
        if (overlay) {
            overlay.addEventListener('click', function(e) {
                if (e.target === overlay) window.closeQV();
            });
        }

        var qvClose = document.getElementById('qvClose');
        if (qvClose) qvClose.addEventListener('click', window.closeQV);

        var pdClose = document.getElementById('closeProductDetailsBtn');
        if (pdClose) pdClose.addEventListener('click', window.closeProductDetails);

        var pdModal = document.getElementById('productDetailsModal');
        if (pdModal) {
            pdModal.addEventListener('click', function(e) {
                if (e.target === pdModal) window.closeProductDetails();
            });
        }
    });
})();
</script>

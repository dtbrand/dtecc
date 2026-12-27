<?php
/**
 * reels.php — PARTIAL INCLUDE
 * Next-Level Instagram-Style Shoppable Full-Screen Reels Feed
 * Features: Edge-to-edge mobile vertical snap scroll, Desktop arrow/keyboard navigation,
 * Live D1 /api/products.php mapping, User-Role x Product-Selling-Type Add-to-Cart rules,
 * Double-tap heart burst (DB-synced wishlist), Tap-to-pause/play, Buffering ring, Live progress bar.
 */
?>
<style>
/* ══════════════════════════════════════════════════════════════════
   INSTAGRAM-STYLE FULL-SCREEN SHOPPABLE REELS MODAL
══════════════════════════════════════════════════════════════════ */
.reels-overlay {
    position: fixed;
    inset: 0;
    z-index: 999999 !important;
    background: #0a0806;
    display: flex;
    align-items: center;
    justify-content: center;
    opacity: 0;
    visibility: hidden;
    transition: opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1), visibility 0.28s ease;
}
.reels-overlay.open {
    opacity: 1;
    visibility: visible;
}
@media (min-width: 768px) {
    .reels-overlay {
        background: rgba(10, 8, 6, 0.92);
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
    }
}

/* Auto-hide mobile bottom dock & floating buttons when Reels modal is open */
body.reels-modal-open .home-smart-bottom-footer,
body.reels-modal-open .shop-smart-bottom-footer,
body.reels-modal-open .dt-mobile-bottom-nav,
body.reels-modal-open #homeSmartBottomFooter,
body.reels-modal-open #shopSmartBottomFooter,
body.reels-modal-open #dtMobileBottomNav,
body.reels-modal-open #dtBackToTopBtn,
body.reels-modal-open .dt-ai-launcher,
body.reels-open .home-smart-bottom-footer,
body.reels-open .shop-smart-bottom-footer,
body.reels-open .dt-mobile-bottom-nav,
body.reels-open #homeSmartBottomFooter,
body.reels-open #shopSmartBottomFooter,
body.reels-open #dtMobileBottomNav,
body.reels-open #dtBackToTopBtn,
body.reels-open .dt-ai-launcher {
    display: none !important;
    visibility: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
}

.reels-wrapper {
    position: relative;
    width: 100%;
    height: 100dvh;
    max-width: 100%;
    max-height: 100dvh;
    background: #0f0d0a;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    transform: translateY(18px) scale(0.98);
    opacity: 0;
    transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease;
}
.reels-overlay.open .reels-wrapper {
    transform: translateY(0) scale(1);
    opacity: 1;
}
@media (min-width: 768px) {
    .reels-wrapper {
        width: 420px;
        max-width: 420px;
        height: min(92vh, 840px);
        max-height: min(92vh, 840px);
        border-radius: 24px;
        border: 1.5px solid rgba(212, 175, 55, 0.48);
        box-shadow: 0 28px 80px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(255, 244, 200, 0.12);
    }
}

/* Desktop floating prev/next arrows beside phone frame */
.reels-desktop-nav {
    display: none;
}
@media (min-width: 768px) {
    .reels-desktop-nav {
        position: fixed;
        right: calc(50% - 278px);
        top: 50%;
        transform: translateY(-50%);
        z-index: 1000000;
        display: flex;
        flex-direction: column;
        gap: 12px;
    }
    .reels-dnav-btn {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.12);
        border: 1.5px solid rgba(212, 175, 55, 0.55);
        color: #f8de88;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        backdrop-filter: blur(10px);
        transition: transform 0.16s ease, background 0.2s ease;
    }
    .reels-dnav-btn:hover {
        background: linear-gradient(135deg, #c5a028, #8a681f);
        color: #16120d;
        transform: scale(1.08);
    }
    .reels-dnav-btn svg {
        width: 20px;
        height: 20px;
        stroke: currentColor;
        fill: none;
        stroke-width: 2.5;
    }
}

/* Top Reels Bar */
.reels-top-bar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    z-index: 32;
    padding: calc(10px + env(safe-area-inset-top, 0px)) 14px 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    background: linear-gradient(180deg, rgba(10, 8, 6, 0.78) 0%, rgba(10, 8, 6, 0.35) 60%, transparent 100%);
    pointer-events: none;
}
.reels-top-bar > * {
    pointer-events: auto;
}
.reels-brand-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}
.reels-brand-tag {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: #fffdf8;
    font-family: var(--font-serif, 'Cinzel', Georgia, serif);
    font-size: 0.88rem;
    font-weight: 800;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.75);
    white-space: nowrap;
}
.reels-live-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #ef4444;
    box-shadow: 0 0 10px #ef4444;
    animation: liveDotBlink 1.35s infinite;
    flex-shrink: 0;
}
@keyframes liveDotBlink {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.8); }
}
.reels-counter-pill {
    display: inline-flex;
    align-items: center;
    padding: 3px 9px;
    border-radius: 999px;
    background: rgba(15, 13, 10, 0.62);
    border: 1px solid rgba(212, 175, 55, 0.5);
    color: #f8de88;
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: 0.66rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    backdrop-filter: blur(8px);
}
.reels-top-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
}
.reels-icon-btn {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: rgba(18, 15, 11, 0.58);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    border: 1px solid rgba(255, 255, 255, 0.34);
    color: #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: transform 0.16s ease, background 0.2s ease, border-color 0.2s ease;
}
.reels-icon-btn:active { transform: scale(0.92); }
.reels-icon-btn:hover {
    background: rgba(197, 160, 40, 0.85);
    border-color: #f8de88;
}
.reels-icon-btn svg {
    width: 17px;
    height: 17px;
    stroke: currentColor;
    stroke-width: 2.2;
    fill: none;
}

/* Vertical Snap Track (Instagram feel) */
.reels-track {
    width: 100%;
    height: 100%;
    overflow-y: scroll;
    scroll-snap-type: y mandatory;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-y: contain;
    scrollbar-width: none;
    -ms-overflow-style: none;
    background: #0f0d0a;
}
.reels-track::-webkit-scrollbar { display: none; }

/* Single Reel Slide */
.reel-slide {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 100%;
    scroll-snap-align: start;
    scroll-snap-stop: always;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #0f0d0a;
    overflow: hidden;
    user-select: none;
    -webkit-user-select: none;
}
.reel-video {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 22%;
    cursor: pointer;
    background: #0f0d0a;
}
.reel-embed {
    border: 0;
    display: block;
    background: #0f0d0a;
}

/* Double-Tap Heart Explosion */
.reel-heart-pop {
    position: absolute;
    top: 46%;
    left: 50%;
    transform: translate(-50%, -50%) scale(0) rotate(-8deg);
    width: 96px;
    height: 96px;
    color: #ff2a54;
    filter: drop-shadow(0 8px 24px rgba(255, 42, 84, 0.55));
    pointer-events: none;
    z-index: 28;
    opacity: 0;
    transition: transform 0.34s cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 0.28s ease;
}
.reel-heart-pop.active {
    transform: translate(-50%, -50%) scale(1.18) rotate(0deg);
    opacity: 1;
}

/* Play / Pause State Pill */
.reel-play-state {
    position: absolute;
    top: 46%;
    left: 50%;
    transform: translate(-50%, -50%) scale(0.7);
    width: 66px;
    height: 66px;
    border-radius: 50%;
    background: rgba(15, 13, 10, 0.6);
    border: 1.5px solid rgba(248, 222, 136, 0.55);
    backdrop-filter: blur(8px);
    color: #f8de88;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.2s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
    z-index: 26;
}
.reel-play-state.show {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
}
.reel-play-state svg {
    width: 28px;
    height: 28px;
    fill: currentColor;
}

/* Right-Side Instagram Action Bar */
.reel-actions-bar {
    position: absolute;
    right: 12px;
    bottom: calc(146px + env(safe-area-inset-bottom, 0px));
    z-index: 27;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
}
.reel-action-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    color: #ffffff;
    transition: transform 0.16s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.reel-action-item:active {
    transform: scale(0.88);
}
.reel-action-btn-circle {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: rgba(16, 13, 10, 0.58);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border: 1.5px solid rgba(255, 255, 255, 0.3);
    display: flex;
    align-items: center;
    justify-content: center;
    color: #ffffff;
    box-shadow: 0 5px 16px rgba(0, 0, 0, 0.42);
    transition: background 0.18s ease, border-color 0.18s ease;
}
.reel-action-btn-circle.liked {
    background: linear-gradient(135deg, #e11d48, #ff2a54);
    border-color: #fecdd3;
    color: #ffffff;
}
.reel-action-btn-circle.liked svg {
    fill: currentColor;
}
.reel-action-btn-circle.is-wa {
    background: linear-gradient(135deg, #15803d, #16a34a);
    border-color: #86efac;
}
.reel-action-btn-circle.is-gold {
    background: linear-gradient(135deg, rgba(197, 160, 40, 0.9), rgba(138, 104, 31, 0.9));
    border-color: #f8de88;
    color: #16120d;
}
.reel-action-btn-circle svg {
    width: 20px;
    height: 20px;
    stroke: currentColor;
    stroke-width: 2.2;
    fill: none;
}
.reel-action-label {
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: 0.63rem;
    font-weight: 800;
    letter-spacing: 0.03em;
    color: #fffdf8;
    text-shadow: 0 1px 6px rgba(0, 0, 0, 0.92);
}

/* Bottom Product Overlay Card */
.reel-bottom-info {
    position: absolute;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 25;
    padding: 46px 14px calc(18px + env(safe-area-inset-bottom, 0px));
    background: linear-gradient(0deg, rgba(10, 8, 6, 0.95) 0%, rgba(10, 8, 6, 0.72) 55%, transparent 100%);
    display: flex;
    flex-direction: column;
    gap: 7px;
    pointer-events: auto;
}
.reel-meta-tag-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    padding-right: 58px;
}
.reel-tag-pill {
    display: inline-flex;
    align-items: center;
    background: rgba(212, 175, 55, 0.22);
    border: 1px solid rgba(248, 222, 136, 0.62);
    color: #f8de88;
    font-size: 0.58rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    padding: 2px 7px;
    border-radius: 999px;
    backdrop-filter: blur(6px);
}
.reel-tag-pill.is-new {
    background: rgba(5, 150, 105, 0.35);
    border-color: rgba(110, 231, 183, 0.65);
    color: #d1fae5;
}
.reel-tag-pill.is-b2b {
    background: linear-gradient(135deg, rgba(245, 208, 97, 0.92), rgba(197, 160, 40, 0.92));
    border-color: #fef3c7;
    color: #16120d;
}
.reel-tag-pill.is-low {
    background: rgba(234, 88, 12, 0.38);
    border-color: rgba(253, 186, 116, 0.65);
    color: #ffedd5;
}
.reel-fabric-name {
    color: rgba(255, 250, 240, 0.88);
    font-size: 0.67rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    text-shadow: 0 1px 4px rgba(0, 0, 0, 0.85);
}
.reel-product-title {
    font-family: var(--font-serif, 'Cinzel', Georgia, serif);
    font-size: 1.04rem;
    font-weight: 800;
    color: #fffdf8;
    margin: 0;
    padding-right: 58px;
    line-height: 1.24;
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.88);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
}
.reel-price-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
}
.reel-price-val {
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: 1.22rem;
    font-weight: 900;
    color: #f8de88;
    text-shadow: 0 2px 8px rgba(0, 0, 0, 0.85);
}
.reel-unit-note {
    font-size: 0.68rem;
    font-weight: 700;
    color: #e7dfd0;
}
.reel-old-price {
    font-size: 0.78rem;
    color: rgba(255, 255, 255, 0.62);
    text-decoration: line-through;
}
.reel-discount-badge {
    font-size: 0.64rem;
    font-weight: 800;
    color: #bbf7d0;
    background: rgba(22, 163, 74, 0.34);
    border: 1px solid rgba(134, 239, 172, 0.52);
    padding: 2px 7px;
    border-radius: 999px;
}

/* Bottom CTA Row: Role-Wise Add Button + View Details Pill */
.reel-bottom-cta-row {
    display: flex;
    gap: 8px;
    margin-top: 3px;
}
.reel-atc-cta-btn {
    flex: 1.45;
    height: 44px;
    border-radius: 999px;
    background: linear-gradient(135deg, #f6dc84 0%, #c5a028 60%, #9a741b 100%);
    border: 1.5px solid rgba(254, 243, 199, 0.65);
    color: #16120d;
    font-family: var(--font-sans, 'Inter', sans-serif);
    font-size: 0.76rem;
    font-weight: 900;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    box-shadow: 0 8px 22px rgba(212, 175, 55, 0.34);
    transition: transform 0.16s ease, filter 0.18s ease;
    white-space: nowrap;
}
.reel-atc-cta-btn:active { transform: scale(0.97); }
.reel-atc-cta-btn:disabled {
    background: rgba(255, 255, 255, 0.16);
    border-color: rgba(255, 255, 255, 0.28);
    color: rgba(255, 255, 255, 0.7);
    box-shadow: none;
    cursor: not-allowed;
}
.reel-atc-cta-btn svg {
    width: 16px;
    height: 16px;
    stroke: currentColor;
    stroke-width: 2.3;
    fill: none;
    flex-shrink: 0;
}
.reel-view-cta-btn {
    flex: 0.75;
    height: 44px;
    padding: 0 14px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    border: 1px solid rgba(255, 255, 255, 0.36);
    color: #fffdf8;
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    backdrop-filter: blur(10px);
    white-space: nowrap;
}
.reel-view-cta-btn:active { transform: scale(0.96); }

/* Thin Live Gold Progress Bar */
.reel-progress-wrap {
    position: absolute;
    bottom: env(safe-area-inset-bottom, 0px);
    left: 0;
    right: 0;
    height: 3px;
    background: rgba(255, 255, 255, 0.24);
    z-index: 36;
}
.reel-progress-bar {
    height: 100%;
    width: 0%;
    background: linear-gradient(90deg, #d4af37, #fef08a, #f8de88);
    box-shadow: 0 0 8px rgba(248, 222, 136, 0.85);
    transition: width 0.08s linear;
}
</style>

<!-- ════════════ REELS MODAL OVERLAY ════════════ -->
<div class="reels-overlay" id="reelsModalOverlay" role="dialog" aria-modal="true" aria-label="Video Reels" aria-hidden="true" inert>
    <div class="reels-wrapper" id="reelsWrapper">
        <!-- Top Bar Header -->
        <div class="reels-top-bar">
            <div class="reels-brand-wrap">
                <span class="reels-brand-tag">
                    <span class="reels-live-dot"></span>
                    <span id="reelsBrandTitle">Reels</span>
                </span>
                <span class="reels-counter-pill" id="reelsCounterPill">1 / 1</span>
            </div>
            <div class="reels-top-actions">
                <button type="button" class="reels-icon-btn" id="reelsMuteBtn" aria-label="Toggle sound">
                    <svg id="reelsMuteIcon" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>
                </button>
                <button type="button" class="reels-icon-btn" id="closeReelsBtn" aria-label="Close reels">
                    <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            </div>
        </div>

        <!-- Vertical Snap Track of Product Reels -->
        <div class="reels-track" id="reelsTrack"></div>
    </div>

    <!-- Desktop Vertical Navigation Arrows -->
    <div class="reels-desktop-nav" aria-label="Reel navigation">
        <button type="button" class="reels-dnav-btn" id="reelsPrevArrow" aria-label="Previous reel">
            <svg viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"></polyline></svg>
        </button>
        <button type="button" class="reels-dnav-btn" id="reelsNextArrow" aria-label="Next reel">
            <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"></polyline></svg>
        </button>
    </div>
</div>

<script src="/assets/js/dt-adaptive-video.js?v=2"></script>
<script>
/* ── Instagram-Style Role-Aware Shoppable Reels Engine ── */
(function() {
    var isMuted = false;
    var activeObs = null;
    var currentSlideIdx = 0;
    var totalReelSlides = 0;

    function getBrandName() {
        var c = window.DT_PUBLIC_CONTACT || {};
        return String(c.store_title || c.store_name || window.DT_STORE_TITLE || "DT Brand's").trim();
    }

    function getWhatsAppNumber() {
        var c = window.DT_PUBLIC_CONTACT || {};
        var raw = String(c.whatsapp_number || c.support_phone || c.phone || '917046363528').replace(/[^0-9]/g, '');
        if (raw.length === 10) raw = '91' + raw;
        return raw || '917046363528';
    }

    function getReelRole() {
        var u = window.DT_LOGGED_USER || window.DT_AUTH_USER || {};
        var r = String(u.role || u.type || window.DT_USER_ROLE || '').trim().toLowerCase();
        if (r === 'wholesaler') r = 'wholesale';
        if (r === 'retail') r = 'customer';
        if (!r && window.isWholesaleUser) r = 'wholesale';
        if (!r && window.location && /wholesale/i.test(window.location.pathname)) r = 'wholesale';
        if (!r && window.location && /retailer/i.test(window.location.pathname)) r = 'retailer';
        if (!r && window.location && /reseller/i.test(window.location.pathname)) r = 'reseller';
        return r || 'guest';
    }

    function isTradeRole(role) {
        return role === 'wholesale' || role === 'retailer' || role === 'admin';
    }

    function getFullSetQty(p) {
        if (!p) return 1;
        var fsp = Number(p.full_set_pieces || 0);
        if (fsp > 1) return fsp;
        var mq = Number(p.moq_full_set || p.full_set_mcq || p.moq || 0);
        if (mq > 1) return mq;
        var vars = Array.isArray(p.variants) ? p.variants.filter(function(v) {
            return v && String(v.status || 'active').toLowerCase() === 'active';
        }) : [];
        return Math.max(1, vars.length || 1);
    }

    function getWholesalerMcq(p) {
        if (!p) return 1;
        return Math.max(1, Number(p.wholesaler_mcq || p.moq_single || p.moq || 1));
    }

    function getProductOptionsCount(p) {
        var vars = Array.isArray(p && p.variants) ? p.variants.filter(function(v) {
            return v && String(v.status || 'active').toLowerCase() === 'active';
        }) : [];
        if (vars.length > 1) return vars.length;
        var colors = (Array.isArray(p && p.colors) ? p.colors : []).filter(function(c) { return String(c || '').trim(); });
        var sizes = (Array.isArray(p && (p.sizes || p.size)) ? (p.sizes || p.size) : []).filter(function(s) { return String(s || '').trim(); });
        return Math.max(colors.length, sizes.length, 1);
    }

    /* Role x Selling-Type CTA descriptor */
    function getReelActionMeta(p, role) {
        var isFullSet = String((p && p.selling_type) || 'single_piece').toLowerCase() === 'full_set';
        var inStock = p && p.in_stock !== false && Number(p.stock_qty ?? 1) > 0 && String(p.status || '').toLowerCase() !== 'out_of_stock';
        if (!inStock) {
            return { disabled: true, label: 'Out of Stock', shortLabel: 'Stock Out', mode: 'out', qty: 0, lotType: '', unitNote: '', roleTag: '' };
        }
        if (isFullSet) {
            if (!isTradeRole(role)) {
                return { disabled: true, label: 'Trade Only', shortLabel: 'Trade Only', mode: 'blocked', qty: 0, lotType: 'full_set', unitNote: '', roleTag: 'B2B ONLY' };
            }
            var fsQty = getFullSetQty(p);
            return {
                disabled: false,
                label: 'Add Full Set (' + fsQty + ' pcs)',
                shortLabel: 'Add Set',
                mode: 'full_set',
                qty: fsQty,
                lotType: 'full_set',
                unitNote: '/ pc • Full Set ' + fsQty + ' pcs',
                roleTag: (role === 'wholesale' ? 'WHOLESALE' : role === 'retailer' ? 'RETAILER' : 'TRADE') + ' • FULL SET'
            };
        }
        if (role === 'wholesale') {
            var mcq = getWholesalerMcq(p);
            return {
                disabled: false,
                label: mcq > 1 ? 'Add MCQ Lot (' + mcq + ' pcs)' : 'Add Wholesale Lot',
                shortLabel: 'Add Lot',
                mode: 'wholesale_mcq',
                qty: mcq,
                lotType: 'single_piece_mcq',
                unitNote: mcq > 1 ? '/ pc • MCQ ' + mcq + ' pcs' : '/ pc • Wholesale',
                roleTag: 'WHOLESALE RATE'
            };
        }
        if (role === 'reseller') {
            var optR = getProductOptionsCount(p);
            return {
                disabled: false,
                label: optR > 1 ? 'Select Options' : 'Add to Bag',
                shortLabel: optR > 1 ? 'Options' : 'Add Bag',
                mode: optR > 1 ? 'options' : 'single',
                qty: 1,
                lotType: 'single',
                unitNote: 'Reseller Rate',
                roleTag: 'RESELLER RATE'
            };
        }
        var optCnt = getProductOptionsCount(p);
        return {
            disabled: false,
            label: optCnt > 1 ? 'Select Options' : 'Add to Bag',
            shortLabel: optCnt > 1 ? 'Options' : 'Add Bag',
            mode: optCnt > 1 ? 'options' : 'single',
            qty: 1,
            lotType: 'single',
            unitNote: role === 'retailer' ? 'Retailer Rate' : '',
            roleTag: role === 'retailer' ? 'RETAILER RATE' : ''
        };
    }

    function updateMuteIcon() {
        var muteIcon = document.getElementById('reelsMuteIcon');
        if (muteIcon) {
            muteIcon.innerHTML = isMuted
                ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line>'
                : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>';
        }
    }

    function updateCounter(idx) {
        currentSlideIdx = idx;
        var pill = document.getElementById('reelsCounterPill');
        if (pill) pill.textContent = (totalReelSlides > 0 ? (idx + 1) : 0) + ' / ' + totalReelSlides;
    }

    function reEsc(v) {
        return String(v === null || typeof v === 'undefined' ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function isValidReelMediaUrl(raw, allowRelative) {
        var s = String(raw === null || typeof raw === 'undefined' ? '' : raw).trim();
        if (!s || /^(null|undefined|none|false|\[\]|\{\})$/i.test(s)) return false;
        if (/no-image/i.test(s)) return false;
        if (/\.(jpe?g|png|webp|gif|svg|avif|bmp|ico)(\?|#|$)/i.test(s)) return false;
        return allowRelative ? /^(\/|https?:\/\/|data:video\/)/i.test(s) : /^https?:\/\//i.test(s);
    }

    function extractProductVideos(p) {
        if (!p) return [];
        var list = [];
        var parseItem = function(item, defaultKind) {
            if (!item) return;
            if (typeof item === 'object' && item !== null) {
                var src = String(item.src || item.url || item.video || item.embed || item.link || '').trim();
                var kind = item.kind || (item.embed ? 'embed' : (defaultKind || 'video'));
                var ok = kind === 'embed' ? isValidReelMediaUrl(src, false) : isValidReelMediaUrl(src, true);
                if (ok && !list.some(function(x) { return x.src === src; })) {
                    list.push({ kind: kind, src: src });
                }
            } else if (typeof item === 'string') {
                var s = item.trim();
                var isEmbed = /youtube|youtu\.be|vimeo|instagram\.com\/reel|instagram\.com\/p\/|fb\.watch/i.test(s);
                var kind2 = isEmbed ? 'embed' : (defaultKind || 'video');
                var ok2 = kind2 === 'embed' ? isValidReelMediaUrl(s, false) : isValidReelMediaUrl(s, true);
                if (ok2 && !list.some(function(x) { return x.src === s; })) {
                    list.push({ kind: kind2, src: s });
                }
            }
        };
        if (Array.isArray(p.videos)) p.videos.forEach(function(v) { parseItem(v, 'video'); });
        if (p.video) parseItem(p.video, 'video');
        if (Array.isArray(p.embeds)) p.embeds.forEach(function(e) { parseItem(e, 'embed'); });
        if (Array.isArray(p.embed_links)) p.embed_links.forEach(function(e) { parseItem(e, 'embed'); });
        if (p.embed) parseItem(p.embed, 'embed');
        return list;
    }

    function getLiveCatalog() {
        var list = Array.isArray(window.allProducts) && window.allProducts.length
            ? window.allProducts
            : (Array.isArray(window.shopProductsData) ? window.shopProductsData : []);
        return list;
    }

    function reelProducts() {
        var role = getReelRole();
        var allowTrade = isTradeRole(role);
        return getLiveCatalog().filter(function(p) {
            if (!p) return false;
            if (String(p.status || '').toLowerCase() === 'draft') return false;
            if (!allowTrade && String(p.selling_type || '').toLowerCase() === 'full_set') return false;
            return extractProductVideos(p).length > 0;
        });
    }
    window.dtReelsAvailable = function() {
        return reelProducts().length > 0 || (window.currentProductData && extractProductVideos(window.currentProductData).length > 0);
    };

    window.openProductVideosReel = function(targetProduct) {
        return window.openReelsModal(targetProduct || window.currentProductData, 0);
    };

    window.openReelByProductId = function(pid) {
        var found = getLiveCatalog().find(function(x) { return String(x && x.id) === String(pid); });
        return window.openReelsModal(found || 0, 0);
    };

    function getWishStateFor(pid) {
        var arr = Array.isArray(window.wishlistState) ? window.wishlistState : [];
        if (!arr.length) {
            try { arr = JSON.parse(localStorage.getItem('dtbrands_wishlist') || '[]'); } catch (_e) { arr = []; }
        }
        return Array.isArray(arr) && arr.some(function(it) { return it && String(it.id || it.product_id) === String(pid); });
    }

    function recordWatchedProduct(p) {
        if (!p || !p.id) return;
        try {
            if (typeof window.trackRecentlyViewed === 'function') {
                window.trackRecentlyViewed(p.id);
            }
        } catch (_e) {}
    }

    function renderReelsEntries(targetProduct, startIdx) {
        var overlay = document.getElementById('reelsModalOverlay');
        var track = document.getElementById('reelsTrack');
        if (!overlay || !track) return false;

        var brandEl = document.getElementById('reelsBrandTitle');
        if (brandEl) brandEl.textContent = getBrandName() + ' Reels';

        var role = getReelRole();
        var allowTrade = isTradeRole(role);
        var allReelEntries = [];

        if (targetProduct && (allowTrade || String(targetProduct.selling_type || '').toLowerCase() !== 'full_set')) {
            var targetVids = extractProductVideos(targetProduct);
            targetVids.forEach(function(vItem, vIdx) {
                allReelEntries.push({
                    product: targetProduct,
                    media: vItem,
                    videoIndex: vIdx,
                    totalProductVideos: targetVids.length
                });
            });
        }

        // Pull live catalog products sorted newest/featured/bestseller first (strictly role-filtered!)
        var pool = reelProducts().slice().sort(function(a, b) {
            var sa = (a.is_featured ? 4 : 0) + (a.is_bestseller ? 3 : 0) + (a.is_new_arrival ? 3 : 0);
            var sb = (b.is_featured ? 4 : 0) + (b.is_bestseller ? 3 : 0) + (b.is_new_arrival ? 3 : 0);
            return sb - sa || Number(b.id || 0) - Number(a.id || 0);
        });
        pool.forEach(function(p) {
            if (targetProduct && String(p.id) === String(targetProduct.id)) return;
            var pVids = extractProductVideos(p);
            pVids.forEach(function(vItem, vIdx) {
                allReelEntries.push({
                    product: p,
                    media: vItem,
                    videoIndex: vIdx,
                    totalProductVideos: pVids.length
                });
            });
        });

        if (allReelEntries.length === 0) {
            if (typeof window.showToast === 'function') {
                window.showToast('No product videos have been uploaded yet.');
            }
            return false;
        }

        totalReelSlides = allReelEntries.length;
        var safeStart = (typeof startIdx === 'number' && startIdx >= 0 && startIdx < allReelEntries.length) ? startIdx : 0;

        track.innerHTML = allReelEntries.map(function(entry, idx) {
            var p = entry.product;
            var media = entry.media;
            var vidSrc = media.kind === 'video' ? media.src : '';
            var embedSrc = media.kind === 'embed' ? media.src : '';
            var isWish = getWishStateFor(p.id);
            var pName = reEsc(p.name || p.title || 'Ethnic Attire');
            var priceNum = Math.round(Number(p.effective_price ?? p.price ?? 0));
            var oldNum = Math.round(Number(p.old_price || p.mrp || 0));
            var discNum = oldNum > priceNum && priceNum > 0
                ? Math.round(((oldNum - priceNum) / oldNum) * 100)
                : Number(p.discount || 0);
            var catLbl = String(p.category_name || p.category || '').trim();
            var fabLbl = String(p.fabric || '').trim();
            var isNew = Number(p.is_new_arrival || 0) === 1 || p.is_new_arrival === true || /new/i.test(String(p.badge || ''));
            var isLow = p.in_stock !== false && Number(p.stock_qty ?? 99) > 0 && Number(p.stock_qty ?? 99) <= 5;
            var meta = getReelActionMeta(p, role);
            var videoCounterBadge = entry.totalProductVideos > 1
                ? '<span class="reel-tag-pill">Part ' + (entry.videoIndex + 1) + '/' + entry.totalProductVideos + '</span>'
                : '';
            var poster = p.image || p.thumbnail || (Array.isArray(p.images) && p.images[0]) || '';

            var mediaHtml = vidSrc !== ''
                ? '<video class="reel-video" data-src="' + reEsc(vidSrc) + '"' + (poster ? ' poster="' + reEsc(poster) + '"' : '') + ' loop playsinline webkit-playsinline preload="none"' + (isMuted ? ' muted' : '') + ' disablepictureinpicture style="background:#0f0d0a;"></video>' +
                  '<div class="reel-buffer-ring" aria-hidden="true"></div>'
                : '<iframe class="reel-video reel-embed" src="' + reEsc(embedSrc) + '" title="' + pName + '" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"></iframe>';

            var bagIconSvg = meta.mode === 'options'
                ? '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>'
                : '<svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>';

            return '<div class="reel-slide" data-index="' + idx + '" data-product-id="' + reEsc(p.id) + '" data-media="' + media.kind + '">' +
                mediaHtml +
                '<svg class="reel-heart-pop" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>' +
                '<div class="reel-play-state"><svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg></div>' +

                '<div class="reel-actions-bar">' +
                    '<button type="button" class="reel-action-item reel-wishlist-action" data-id="' + reEsc(p.id) + '" aria-label="Wishlist">' +
                        '<div class="reel-action-btn-circle' + (isWish ? ' liked' : '') + '"><svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg></div>' +
                        '<span class="reel-action-label">' + (isWish ? 'Saved' : 'Save') + '</span>' +
                    '</button>' +
                    '<button type="button" class="reel-action-item reel-cart-action" data-id="' + reEsc(p.id) + '" ' + (meta.disabled ? 'disabled' : '') + ' aria-label="' + reEsc(meta.label) + '">' +
                        '<div class="reel-action-btn-circle is-gold">' + bagIconSvg + '</div>' +
                        '<span class="reel-action-label">' + reEsc(meta.shortLabel) + '</span>' +
                    '</button>' +
                    '<button type="button" class="reel-action-item reel-wa-action" data-id="' + reEsc(p.id) + '" data-name="' + pName + '" data-price="' + priceNum + '" aria-label="WhatsApp Enquiry">' +
                        '<div class="reel-action-btn-circle is-wa"><svg viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg></div>' +
                        '<span class="reel-action-label">WhatsApp</span>' +
                    '</button>' +
                    '<button type="button" class="reel-action-item reel-share-action" data-name="' + pName + '" data-price="' + priceNum + '" data-id="' + reEsc(p.id) + '" aria-label="Share">' +
                        '<div class="reel-action-btn-circle"><svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg></div>' +
                        '<span class="reel-action-label">Share</span>' +
                    '</button>' +
                '</div>' +

                '<div class="reel-bottom-info">' +
                    '<div class="reel-meta-tag-row">' +
                        (meta.roleTag ? '<span class="reel-tag-pill is-b2b">' + reEsc(meta.roleTag) + '</span>' : '') +
                        (isNew ? '<span class="reel-tag-pill is-new">New Arrival</span>' : '') +
                        (isLow ? '<span class="reel-tag-pill is-low">Low Stock</span>' : '') +
                        videoCounterBadge +
                        (catLbl || fabLbl ? '<span class="reel-fabric-name">' + reEsc([catLbl, fabLbl].filter(Boolean).join(' • ')) + '</span>' : '') +
                    '</div>' +
                    '<h3 class="reel-product-title">' + pName + '</h3>' +
                    '<div class="reel-price-row">' +
                        '<span class="reel-price-val">' + (priceNum > 0 ? '₹' + priceNum.toLocaleString('en-IN') : 'Price on request') + '</span>' +
                        (meta.unitNote ? '<span class="reel-unit-note">' + reEsc(meta.unitNote) + '</span>' : '') +
                        (oldNum > priceNum ? '<span class="reel-old-price">₹' + oldNum.toLocaleString('en-IN') + '</span>' : '') +
                        (discNum > 0 ? '<span class="reel-discount-badge">' + discNum + '% OFF</span>' : '') +
                    '</div>' +
                    '<div class="reel-bottom-cta-row">' +
                        '<button type="button" class="reel-atc-cta-btn reel-buy-btn" data-id="' + reEsc(p.id) + '" ' + (meta.disabled ? 'disabled' : '') + '>' +
                            bagIconSvg + '<span>' + reEsc(meta.label) + '</span>' +
                        '</button>' +
                        '<a href="/product.php?id=' + encodeURIComponent(p.id) + '" class="reel-view-cta-btn"><span>Details</span><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></a>' +
                    '</div>' +
                '</div>' +
                '<div class="reel-progress-wrap"><div class="reel-progress-bar"></div></div>' +
            '</div>';
        }).join('');

        overlay.removeAttribute('inert');
        overlay.classList.add('open');
        overlay.setAttribute('aria-hidden', 'false');
        document.body.classList.add('reels-open', 'reels-modal-open');
        if (typeof window.dtSyncBodyScrollLock === 'function') window.dtSyncBodyScrollLock();
        else document.body.style.overflow = 'hidden';
        updateMuteIcon();
        updateCounter(safeStart);

        document.querySelectorAll('.home-smart-bottom-footer, .shop-smart-bottom-footer, .dt-mobile-bottom-nav, #homeSmartBottomFooter, #shopSmartBottomFooter, #dtMobileBottomNav').forEach(function(el) {
            el.classList.add('is-hidden');
            el.style.setProperty('display', 'none', 'important');
        });

        bindReelsEvents();

        var slides = track.querySelectorAll('.reel-slide');
        if (slides[safeStart]) {
            slides[safeStart].scrollIntoView({ behavior: 'auto' });
            playSlide(slides[safeStart]);
            recordWatchedProduct(allReelEntries[safeStart].product);

        }
        return true;
    }

    window.openReelsModal = function(targetOrIndex, startIndex) {
        var targetProduct = null;
        var startIdx = 0;
        if (typeof targetOrIndex === 'object' && targetOrIndex !== null) {
            targetProduct = targetOrIndex;
            startIdx = typeof startIndex === 'number' ? startIndex : 0;
        } else if (typeof targetOrIndex === 'number') {
            startIdx = targetOrIndex;
        }

        // If live catalog isn't loaded yet, fetch straight from D1 API first
        if (reelProducts().length === 0 && (!targetProduct || extractProductVideos(targetProduct).length === 0)) {
            fetch('/api/products.php?limit=200', { cache: 'no-store', credentials: 'same-origin' })
                .then(function(r) { return r.json().catch(function() { return null; }); })
                .then(function(res) {
                    if (res && res.success && Array.isArray(res.products)) {
                        window.allProducts = res.products;
                        window.shopProductsData = res.products;
                    }
                    renderReelsEntries(targetProduct, startIdx);
                })
                .catch(function() {
                    renderReelsEntries(targetProduct, startIdx);
                });
            return true;
        }
        return renderReelsEntries(targetProduct, startIdx);
    };

    window.closeReelsModal = function() {
        var overlay = document.getElementById('reelsModalOverlay');
        if (!overlay) return;
        if (activeObs) {
            try { activeObs.disconnect(); } catch (_e) {}
            activeObs = null;
        }
        if (document.activeElement && overlay.contains(document.activeElement)) {
            document.activeElement.blur();
        }
        overlay.classList.remove('open');
        overlay.setAttribute('aria-hidden', 'true');
        overlay.setAttribute('inert', '');
        document.body.classList.remove('reels-open', 'reels-modal-open');
        if (typeof window.dtSyncBodyScrollLock === 'function') window.dtSyncBodyScrollLock();
        else document.body.style.overflow = '';

        document.querySelectorAll('.home-smart-bottom-footer, .shop-smart-bottom-footer, .dt-mobile-bottom-nav, #homeSmartBottomFooter, #shopSmartBottomFooter, #dtMobileBottomNav').forEach(function(el) {
            el.classList.remove('is-hidden');
            el.style.removeProperty('display');
        });

        var track = document.getElementById('reelsTrack');
        if (track) {
            track.querySelectorAll('video').forEach(function(v) { if (window.DTVideo) window.DTVideo.release(v); else v.pause(); });
            track.querySelectorAll('iframe').forEach(function(f) {
                var s = f.getAttribute('src');
                if (s) f.setAttribute('src', s);
            });
        }
    };

    function playSlide(slide) {
        if (!slide) return;
        var video = slide.querySelector('video');
        if (video) {
            if (video.getAttribute('preload') !== 'auto') video.setAttribute('preload', 'auto');
            var setBuf = function(on) { slide.classList.toggle('is-buffering', !!on); };
            if (!video.__dtBufBound) {
                video.__dtBufBound = true;
                video.addEventListener('waiting', function() { setBuf(true); });
                video.addEventListener('loadstart', function() { if (video.readyState < 2) setBuf(true); });
                video.addEventListener('playing', function() { setBuf(false); });
                video.addEventListener('canplay', function() { setBuf(false); });
                video.addEventListener('loadeddata', function() { setBuf(false); });
                video.addEventListener('error', function() { setBuf(false); });
            }
            setBuf(video.readyState < 2);
            video.muted = isMuted;
            if (!window.DTVideo && !video.getAttribute('src')) video.src = video.dataset.src;
            var playPromise = window.DTVideo ? window.DTVideo.play(video) : video.play();
            if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch(function() {
                    if (!video.muted) {
                        video.muted = true;
                        isMuted = true;
                        updateMuteIcon();
                        (window.DTVideo ? window.DTVideo.play(video) : video.play()).catch(function() {});
                    }
                });
            }
            var pBar = slide.querySelector('.reel-progress-bar');
            video.ontimeupdate = function() {
                if (video.duration && pBar) {
                    pBar.style.width = ((video.currentTime / video.duration) * 100) + '%';
                }
            };
        }
    }

    function pauseOtherSlides(activeSlide) {
        var track = document.getElementById('reelsTrack');
        if (!track) return;
        track.querySelectorAll('.reel-slide').forEach(function(slide) {
            if (slide !== activeSlide) {
                var v = slide.querySelector('video');
                if (v) { if (window.DTVideo) window.DTVideo.release(v); else v.pause(); }
            }
        });
    }

    function goToSlideOffset(delta) {
        var track = document.getElementById('reelsTrack');
        if (!track) return;
        var slides = track.querySelectorAll('.reel-slide');
        if (!slides.length) return;
        var next = Math.max(0, Math.min(slides.length - 1, currentSlideIdx + delta));
        if (slides[next]) slides[next].scrollIntoView({ behavior: 'smooth' });
    }

    function executeRoleAwareReelAdd(p, role) {
        if (!p) return;
        var meta = getReelActionMeta(p, role);
        if (meta.disabled) {
            if (typeof window.showToast === 'function') window.showToast(meta.label);
            return;
        }
        // Multi-option single-piece items open Quick View so customer/retailer picks exact Color & Size
        if (meta.mode === 'options') {
            var qvFn = window.openQuickViewModal || window.openQuickView || window.openQV;
            window.closeReelsModal();
            if (typeof qvFn === 'function') {
                qvFn(p.id);
            } else {
                window.location.href = '/product.php?id=' + encodeURIComponent(p.id);
            }
            return;
        }
        var sizes = (Array.isArray(p.sizes) ? p.sizes : (Array.isArray(p.size) ? p.size : []))
            .filter(function(s) { return String(s || '').trim() !== ''; });
        var colors = (Array.isArray(p.colors) ? p.colors : (p.color ? [p.color] : []))
            .filter(function(c) { return String(c || '').trim() !== ''; });
        var isWsAssort = meta.mode === 'wholesale_mcq';
        var opts = {
            // IMPORTANT: For full_set, qty = 1 set & full_set_pieces = pieces per set (prevents N*N bug!)
            qty: meta.mode === 'full_set' ? 1 : meta.qty,
            full_set_pieces: meta.mode === 'full_set' ? meta.qty : 1,
            lot_type: meta.mode === 'full_set' ? 'full_set' : 'single',
            mcq: isWsAssort ? meta.qty : 1,
            size: meta.mode === 'full_set'
                ? 'Full Set'
                : (isWsAssort ? (sizes.length > 0 ? 'All Sizes (' + sizes.length + ')' : '') : (sizes[0] || '')),
            color: meta.mode === 'full_set'
                ? 'All Colors'
                : (isWsAssort ? (colors.length > 0 ? 'All Colors (' + colors.length + ')' : '') : (colors[0] || '')),
            openDrawer: true
        };
        if (typeof window.dtAddToCart === 'function') {
            window.dtAddToCart(p, opts);
        } else if (typeof window.addToCart === 'function') {
            window.addToCart(p, opts);
        }
    }

    function bindReelsEvents() {
        var track = document.getElementById('reelsTrack');
        if (!track) return;
        if (activeObs) {
            try { activeObs.disconnect(); } catch (_e) {}
            activeObs = null;
        }

        var role = getReelRole();

        if (typeof IntersectionObserver !== 'function') return;
        activeObs = new IntersectionObserver(function(entries) {
            entries.forEach(function(entry) {
                if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
                    pauseOtherSlides(entry.target);
                    playSlide(entry.target);
                    var idx = parseInt(entry.target.dataset.index || '0', 10) || 0;
                    updateCounter(idx);
                    var p = getLiveCatalog().find(function(x) { return String(x && x.id) === String(entry.target.dataset.productId); });
                    if (p) recordWatchedProduct(p);
                }
            });
        }, { root: track, threshold: 0.6 });

        track.querySelectorAll('.reel-slide').forEach(function(slide) {
            activeObs.observe(slide);

            var video = slide.querySelector('video');
            var playIcon = slide.querySelector('.reel-play-state');
            var heartPop = slide.querySelector('.reel-heart-pop');
            var lastTap = 0;

            if (video) {
                video.addEventListener('click', function() {
                    var now = Date.now();
                    if (now - lastTap < 290) {
                        if (heartPop) {
                            heartPop.classList.add('active');
                            setTimeout(function() { heartPop.classList.remove('active'); }, 620);
                        }
                        var pId = slide.dataset.productId;
                        var p = getLiveCatalog().find(function(x) { return String(x && x.id) === String(pId); });
                        // Double-tap ALWAYS likes (never accidentally removes an existing save)
                        if (p && !getWishStateFor(p.id)) {
                            if (typeof window.dtToggleWishlist === 'function') window.dtToggleWishlist(p);
                            else if (typeof window.toggleWishlistProduct === 'function') window.toggleWishlistProduct(p);
                        }
                        var wishBtn = slide.querySelector('.reel-wishlist-action .reel-action-btn-circle');
                        var wishLbl = slide.querySelector('.reel-wishlist-action .reel-action-label');
                        if (wishBtn) wishBtn.classList.add('liked');
                        if (wishLbl) wishLbl.textContent = 'Saved';
                    } else {
                        if (video.paused) {
                            (window.DTVideo ? window.DTVideo.play(video) : video.play()).catch(function() {});
                            if (playIcon) {
                                playIcon.innerHTML = '<svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>';
                                playIcon.classList.add('show');
                                setTimeout(function() { playIcon.classList.remove('show'); }, 450);
                            }
                        } else {
                            video.pause();
                            if (playIcon) {
                                playIcon.innerHTML = '<svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>';
                                playIcon.classList.add('show');
                                setTimeout(function() { playIcon.classList.remove('show'); }, 750);
                            }
                        }
                    }
                    lastTap = now;
                });
            }

            var wishAction = slide.querySelector('.reel-wishlist-action');
            if (wishAction) {
                wishAction.addEventListener('click', function() {
                    var pId = slide.dataset.productId;
                    var p = getLiveCatalog().find(function(x) { return String(x && x.id) === String(pId); });
                    if (!p) return;
                    var added;
                    if (typeof window.dtToggleWishlist === 'function') {
                        window.dtToggleWishlist(p);
                        added = getWishStateFor(p.id);
                    } else if (typeof window.toggleWishlistProduct === 'function') {
                        added = window.toggleWishlistProduct(p);
                    }
                    var btnCircle = wishAction.querySelector('.reel-action-btn-circle');
                    var lbl = wishAction.querySelector('.reel-action-label');
                    if (btnCircle) btnCircle.classList.toggle('liked', Boolean(added));
                    if (lbl) lbl.textContent = added ? 'Saved' : 'Save';
                });
            }

            slide.querySelectorAll('.reel-cart-action, .reel-buy-btn').forEach(function(atcBtn) {
                atcBtn.addEventListener('click', function() {
                    var pId = slide.dataset.productId;
                    var p = getLiveCatalog().find(function(x) { return String(x && x.id) === String(pId); });
                    executeRoleAwareReelAdd(p, role);
                });
            });

            var waBtn = slide.querySelector('.reel-wa-action');
            if (waBtn) {
                waBtn.addEventListener('click', function() {
                    var pId = slide.dataset.productId;
                    var p = getLiveCatalog().find(function(x) { return String(x && x.id) === String(pId); }) || {};
                    var pName = p.name || p.title || waBtn.dataset.name || 'Ethnic Attire';
                    var pPrice = Math.round(Number(p.effective_price ?? p.price ?? waBtn.dataset.price ?? 0));
                    var pUrl = window.location.origin + '/product.php?id=' + encodeURIComponent(pId);
                    var msg = 'Hello ' + getBrandName() + ', I am watching your Reel for ' + pName +
                        (pPrice > 0 ? ' (₹' + pPrice.toLocaleString('en-IN') + ')' : '') +
                        '. Please share availability & details.\n' + pUrl;
                    window.open('https://api.whatsapp.com/send?phone=' + getWhatsAppNumber() + '&text=' + encodeURIComponent(msg), '_blank');
                });
            }

            var shareBtn = slide.querySelector('.reel-share-action');
            if (shareBtn) {
                shareBtn.addEventListener('click', function() {
                    var pName = shareBtn.dataset.name || '';
                    var pPrice = Number(shareBtn.dataset.price) || 0;
                    var brand = getBrandName();
                    var pUrl = window.location.origin + '/product.php?id=' + encodeURIComponent(shareBtn.dataset.id || '');
                    var shareText = 'Check out ' + pName + (pPrice > 0 ? ' at ₹' + pPrice.toLocaleString('en-IN') : '') +
                        ' on ' + brand + '!\n' + pUrl;
                    if (navigator.share) {
                        navigator.share({ title: pName + ' - ' + brand, text: shareText, url: pUrl }).catch(function() {});
                    } else {
                        if (navigator.clipboard) navigator.clipboard.writeText(shareText).catch(function() {});
                        if (typeof window.showToast === 'function') window.showToast('Product link copied!');
                    }
                });
            }
        });
    }

    function initReelsControls() {
        var closeBtn = document.getElementById('closeReelsBtn');
        if (closeBtn) closeBtn.addEventListener('click', window.closeReelsModal);

        var prevArr = document.getElementById('reelsPrevArrow');
        var nextArr = document.getElementById('reelsNextArrow');
        if (prevArr) prevArr.addEventListener('click', function() { goToSlideOffset(-1); });
        if (nextArr) nextArr.addEventListener('click', function() { goToSlideOffset(1); });

        var muteBtn = document.getElementById('reelsMuteBtn');
        if (muteBtn) {
            muteBtn.addEventListener('click', function() {
                isMuted = !isMuted;
                var track = document.getElementById('reelsTrack');
                if (track) track.querySelectorAll('video').forEach(function(v) { v.muted = isMuted; });
                updateMuteIcon();
            });
        }

        var overlay = document.getElementById('reelsModalOverlay');
        if (overlay) {
            overlay.addEventListener('click', function(e) {
                if (e.target === overlay) window.closeReelsModal();
            });
        }

        document.addEventListener('keydown', function(e) {
            var ov = document.getElementById('reelsModalOverlay');
            if (!ov || !ov.classList.contains('open')) return;
            if (e.key === 'Escape') window.closeReelsModal();
            else if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); goToSlideOffset(1); }
            else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); goToSlideOffset(-1); }
            else if (e.key === 'm' || e.key === 'M') { if (muteBtn) muteBtn.click(); }
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initReelsControls);
    else initReelsControls();
})();
</script>

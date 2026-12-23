/**
 * ai-help.js — UI Pro Max Full-Screen WhatsApp-Style AI Concierge
 * DT Brand's & Jai Hanuman Tex (U9 / AI-02..AI-04)
 *
 * Self-injects luxury WhatsApp-grade styles & upgrades any existing #dtAiHelpDrawer markup
 * (both live PHP includes and pre-exported Cloudflare Worker pages) into a full-screen
 * WhatsApp-like shopping concierge featuring:
 *  - True full-screen mobile (100dvh) + centered WhatsApp Web frame with expand toggle on desktop
 *  - Authentic emerald/ivory heritage wallpaper, chat tails, timestamps & blue double-tick receipts
 *  - Rich safe markdown formatting (**bold**, *italic*, bullets, links, ₹ highlights)
 *  - Photo & PDF attachment staging bar, inline previews, drag-and-drop & full-screen Lightbox
 *  - Horizontal snap-scrolling Product Carousel cards with photos, stock pills, price & quick actions
 *  - Animated typing indicator, quick reply chips, auto-growing composer & official WhatsApp handoff
 */
(function () {
    'use strict';

    var WA_OFFICIAL_NUMBER = '917046363528';
    var STYLE_ID = 'dtWaAiProMaxStyles';
    var BACKDROP_ID = 'dtWaAiBackdrop';
    var LIGHTBOX_ID = 'dtWaAiLightbox';

    var _pendingFile = null; // { file, kind: 'image'|'pdf'|'doc', objectUrl, name, sizeLabel }
    var _isExpanded = false;
    var _isSending = false;
    var _history = [];
    var _objectUrls = [];

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
        });
    }

    function safeUrl(raw, fallback) {
        var s = String(raw || '').trim();
        if (!s) return fallback || '/shop.php';
        if (s.startsWith('/') || /^https?:\/\//i.test(s) || s.startsWith('blob:')) return s;
        return fallback || '/shop.php';
    }

    function getCsrf() {
        return window.DT_CSRF_TOKEN || document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
    }

    function formatTimeNow() {
        try {
            return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
        } catch {
            return '';
        }
    }

    function formatBytes(bytes) {
        var n = Number(bytes || 0);
        if (n < 1024) return n + ' B';
        if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
        return (n / (1024 * 1024)).toFixed(2) + ' MB';
    }

    function formatRichText(raw) {
        var html = esc(raw || '');
        // Bold **text**
        html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        // Italic *text*
        html = html.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?]|$)/g, '$1<em>$2</em>');
        // Highlight INR amounts crisply
        html = html.replace(/(₹\s?[0-9,]+(?:\.[0-9]{1,2})?)/g, '<span class="dtwa-price-tag">$1</span>');
        // Auto-link http(s) URLs
        html = html.replace(
            /(https?:\/\/[^\s<]+)/g,
            '<a href="$1" target="_blank" rel="noopener noreferrer" class="dtwa-inline-link">$1</a>'
        );
        // Bullet lines -> styled rows
        var lines = html.split('\n');
        var out = [];
        var inList = false;
        for (var i = 0; i < lines.length; i++) {
            var ln = lines[i];
            if (/^\s*[-•]\s+/.test(ln)) {
                if (!inList) {
                    out.push('<ul class="dtwa-list">');
                    inList = true;
                }
                out.push('<li>' + ln.replace(/^\s*[-•]\s+/, '') + '</li>');
            } else {
                if (inList) {
                    out.push('</ul>');
                    inList = false;
                }
                out.push(ln === '' ? '<div class="dtwa-spacer"></div>' : '<div>' + ln + '</div>');
            }
        }
        if (inList) out.push('</ul>');
        return out.join('');
    }

    var SVG_CHECK_DOUBLE =
        '<svg class="dtwa-ticks" width="15" height="11" viewBox="0 0 16 11" fill="none" aria-hidden="true"><path d="M1 5.5L4.5 9L11.5 1.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.5 5.5L9 9L15.2 1.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    var SVG_WA_LOGO =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2zm5.82 14.07c-.24.68-1.41 1.3-1.96 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.37-.14-.19-1.18-1.57-1.18-2.99s.75-2.12 1.01-2.41c.27-.29.58-.36.77-.36h.56c.18 0 .42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.58.17.29.74 1.22 1.59 1.98 1.09.97 2.01 1.28 2.3 1.42.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.65-.14.27.1 1.69.8 1.98.94.29.14.48.22.55.34.07.12.07.7-.17 1.38z"/></svg>';

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        var st = document.createElement('style');
        st.id = STYLE_ID;
        st.textContent = [
            /* Floating Launcher Pill */
            '.dt-ai-launcher{position:fixed;right:18px;bottom:82px;z-index:9980;display:inline-flex!important;align-items:center;gap:8px;height:46px;padding:0 18px;border-radius:999px;border:1.5px solid #D4AF37;background:linear-gradient(135deg,#075E54 0%,#128C7E 55%,#0E6F64 100%);color:#FFFFFF;font-family:"Inter","Plus Jakarta Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:13px;font-weight:800;letter-spacing:-0.01em;cursor:pointer;box-shadow:0 10px 28px rgba(7,94,84,0.38),0 2px 6px rgba(0,0,0,0.18),inset 0 1px 0 rgba(255,255,255,0.28);transition:transform .2s cubic-bezier(.16,1,.3,1),box-shadow .2s ease;}',
            '.dt-ai-launcher:hover{transform:translateY(-2px) scale(1.02);box-shadow:0 14px 32px rgba(7,94,84,0.48),0 3px 10px rgba(212,175,55,0.35);}',
            '.dt-ai-launcher::before{content:"";width:8px;height:8px;border-radius:50%;background:#4ADE80;box-shadow:0 0 0 3px rgba(74,222,128,0.28);flex-shrink:0;}',
            '@media(max-width:640px){.dt-ai-launcher{bottom:76px;right:12px;height:44px;padding:0 15px;font-size:12.5px;}}',

            /* Backdrop */
            '.dtwa-backdrop{position:fixed;inset:0;z-index:99990;background:rgba(11,20,26,0.58);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);opacity:0;pointer-events:none;transition:opacity .22s ease;}',
            '.dtwa-backdrop.is-open{opacity:1;pointer-events:auto;}',

            /* Main Chat Shell (WhatsApp Web Frame on Desktop, True Fullscreen on Mobile) */
            '.dt-ai-drawer{position:fixed!important;left:50%!important;top:50%!important;right:auto!important;bottom:auto!important;transform:translate(-50%,-46%) scale(0.96);z-index:99995!important;width:min(980px,94vw)!important;height:min(88dvh,780px)!important;max-height:92dvh!important;background:#EFEAE2!important;border:1.5px solid rgba(212,175,55,0.55)!important;border-radius:20px!important;box-shadow:0 28px 80px rgba(11,20,26,0.46)!important;display:none!important;flex-direction:column!important;overflow:hidden!important;font-family:"Inter","Plus Jakarta Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif!important;opacity:0;transition:transform .24s cubic-bezier(.16,1,.3,1),opacity .2s ease;}',
            '.dt-ai-drawer.is-open{display:flex!important;opacity:1;transform:translate(-50%,-50%) scale(1);}',
            '.dt-ai-drawer.is-fullscreen{width:100vw!important;height:100dvh!important;max-height:100dvh!important;border-radius:0!important;border:none!important;}',
            '@media(max-width:768px){.dt-ai-drawer{left:0!important;top:0!important;width:100vw!important;height:100dvh!important;max-height:100dvh!important;border-radius:0!important;border:none!important;transform:translateY(28px)!important;}.dt-ai-drawer.is-open{transform:translateY(0)!important;}}',

            /* WhatsApp Header */
            '.dtwa-head{flex-shrink:0;background:linear-gradient(135deg,#075E54 0%,#0E514A 52%,#142926 100%);color:#FFFFFF;padding:calc(10px + env(safe-area-inset-top,0px)) 14px 10px;display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid rgba(212,175,55,0.35);box-shadow:0 2px 10px rgba(0,0,0,0.16);}',
            '.dtwa-head-left{display:flex;align-items:center;gap:10px;min-width:0;flex:1;}',
            '.dtwa-avatar-wrap{position:relative;flex-shrink:0;}',
            '.dtwa-avatar{width:42px;height:42px;border-radius:50%;background:linear-gradient(135deg,#181512 0%,#3A2E1A 100%);border:2px solid #D4AF37;display:flex;align-items:center;justify-content:center;color:#F8D67A;font-weight:900;font-size:15px;letter-spacing:-0.02em;box-shadow:0 2px 8px rgba(0,0,0,0.28);}',
            '.dtwa-online-dot{position:absolute;right:0;bottom:0;width:11px;height:11px;border-radius:50%;background:#22C55E;border:2px solid #075E54;}',
            '.dtwa-title-col{min-width:0;}',
            '.dtwa-title{display:flex;align-items:center;gap:5px;font-size:15px;font-weight:800;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#FFFFFF;}',
            '.dtwa-verified{width:15px;height:15px;flex-shrink:0;color:#4ADE80;}',
            '.dtwa-sub{font-size:11.5px;color:#CBEFE6;font-weight:500;line-height:1.2;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.dtwa-sub.is-typing{color:#FDE68A;font-weight:700;}',
            '.dtwa-head-actions{display:flex;align-items:center;gap:4px;flex-shrink:0;}',
            '.dtwa-icon-btn{width:36px;height:36px;border-radius:50%;border:none;background:transparent;color:#E8F5F1;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;text-decoration:none;transition:background .15s ease,transform .15s ease;}',
            '.dtwa-icon-btn:hover{background:rgba(255,255,255,0.14);color:#FFFFFF;}',
            '.dtwa-icon-btn.is-wa{color:#4ADE80;}',
            '@media(max-width:768px){.dtwa-expand-btn{display:none!important;}}',

            /* WhatsApp Wallpaper Canvas */
            '.dt-ai-msgs{flex:1;overflow-y:auto;overflow-x:hidden;padding:14px 16px 18px;display:flex;flex-direction:column;gap:8px;min-height:0;scroll-behavior:smooth;background-color:#EFEAE2;background-image:radial-gradient(rgba(7,94,84,0.065) 1px,transparent 1px),radial-gradient(rgba(184,134,11,0.05) 1px,transparent 1px);background-size:24px 24px;background-position:0 0,12px 12px;}',
            '.dtwa-date-pill{align-self:center;background:rgba(255,255,255,0.92);color:#54656F;font-size:10.5px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;padding:4px 12px;border-radius:8px;box-shadow:0 1px 2px rgba(11,20,26,0.08);margin:2px 0 6px;}',
            '.dtwa-enc-note{align-self:center;background:#FEF6DF;color:#6E5A28;border:1px solid rgba(212,175,55,0.3);font-size:11px;line-height:1.35;text-align:center;max-width:90%;padding:6px 12px;border-radius:10px;margin-bottom:6px;box-shadow:0 1px 1px rgba(11,20,26,0.04);}',

            /* Chat Bubbles */
            '.dtwa-row{display:flex;flex-direction:column;width:100%;}',
            '.dtwa-row.is-user{align-items:flex-end;}',
            '.dtwa-row.is-bot{align-items:flex-start;}',
            '.dtwa-row.is-wide{align-items:stretch;}',
            '.dt-ai-msg{position:relative;padding:8px 11px 6px;border-radius:12px;font-size:13.5px;line-height:1.48;max-width:min(82%,640px);word-wrap:break-word;overflow-wrap:anywhere;box-shadow:0 1px 1.5px rgba(11,20,26,0.12);}',
            '.dt-ai-msg.is-bot{background:#FFFFFF;color:#111B21;border-top-left-radius:2px;}',
            '.dt-ai-msg.is-bot::before{content:"";position:absolute;top:0;left:-7px;border-width:0 8px 10px 0;border-style:solid;border-color:transparent #FFFFFF transparent transparent;}',
            '.dt-ai-msg.is-user{background:#D9FDD3;color:#111B21;border-top-right-radius:2px;}',
            '.dt-ai-msg.is-user::before{content:"";position:absolute;top:0;right:-7px;border-width:0 0 10px 8px;border-style:solid;border-color:transparent transparent transparent #D9FDD3;}',
            '.dtwa-meta{display:flex;align-items:center;justify-content:flex-end;gap:4px;margin-top:3px;font-size:10px;color:#667781;line-height:1;user-select:none;}',
            '.dtwa-ticks{color:#53BDEB;}',
            '.dtwa-price-tag{font-weight:800;color:#075E54;background:rgba(18,140,126,0.09);padding:0 4px;border-radius:4px;}',
            '.dtwa-inline-link{color:#027EB5;text-decoration:underline;word-break:break-all;}',
            '.dtwa-list{margin:4px 0 2px;padding-left:18px;}',
            '.dtwa-list li{margin:2px 0;}',
            '.dtwa-spacer{height:6px;}',

            /* Typing Indicator */
            '.dtwa-typing{display:inline-flex;align-items:center;gap:4px;padding:6px 4px;}',
            '.dtwa-typing span{width:7px;height:7px;border-radius:50%;background:#667781;animation:dtwaBounce 1.2s infinite ease-in-out;}',
            '.dtwa-typing span:nth-child(2){animation-delay:.18s;}',
            '.dtwa-typing span:nth-child(3){animation-delay:.36s;}',
            '@keyframes dtwaBounce{0%,60%,100%{transform:translateY(0);opacity:.45;}30%{transform:translateY(-5px);opacity:1;}}',

            /* Photo & PDF Attachments inside Bubbles */
            '.dtwa-att-img-wrap{position:relative;margin:-2px -5px 6px;border-radius:10px;overflow:hidden;background:#0B141A;cursor:zoom-in;max-width:270px;}',
            '.dtwa-att-img{display:block;width:100%;max-height:280px;object-fit:cover;}',
            '.dtwa-att-img-badge{position:absolute;bottom:6px;right:6px;background:rgba(11,20,26,0.68);color:#fff;font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;}',
            '.dtwa-pdf-card{display:flex;align-items:center;gap:10px;background:rgba(11,20,26,0.045);border:1px solid rgba(11,20,26,0.09);border-radius:10px;padding:9px 10px;margin-bottom:6px;min-width:220px;max-width:290px;}',
            '.dtwa-pdf-icon{width:40px;height:46px;border-radius:7px;background:linear-gradient(135deg,#DC2626 0%,#991B1B 100%);color:#FFFFFF;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:10px;font-weight:900;letter-spacing:0.04em;flex-shrink:0;box-shadow:0 2px 6px rgba(220,38,38,0.28);}',
            '.dtwa-pdf-meta{flex:1;min-width:0;}',
            '.dtwa-pdf-name{font-size:12.5px;font-weight:700;color:#111B21;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.dtwa-pdf-size{font-size:10.5px;color:#667781;margin-top:2px;}',
            '.dtwa-pdf-actions{display:flex;gap:6px;margin-top:6px;}',
            '.dtwa-pdf-btn{font-size:10.5px;font-weight:700;color:#075E54;background:#FFFFFF;border:1px solid rgba(7,94,84,0.28);border-radius:6px;padding:3px 8px;text-decoration:none;cursor:pointer;}',
            '.dtwa-pdf-btn:hover{background:#075E54;color:#FFFFFF;}',

            /* Sliding Product Carousel Cards (WhatsApp Catalog Style) */
            '.dtwa-carousel-wrap{position:relative;width:100%;max-width:100%;margin-top:8px;}',
            '.dtwa-carousel-head{display:flex;align-items:center;justify-content:space-between;margin:0 0 6px 2px;}',
            '.dtwa-carousel-label{font-size:11px;font-weight:800;color:#54656F;text-transform:uppercase;letter-spacing:0.05em;}',
            '.dtwa-carousel-nav{display:flex;gap:5px;}',
            '.dtwa-scroll-btn{width:26px;height:26px;border-radius:50%;border:1px solid rgba(7,94,84,0.28);background:#FFFFFF;color:#075E54;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;font-weight:800;box-shadow:0 1px 4px rgba(0,0,0,0.08);}',
            '.dtwa-scroll-btn:hover{background:#075E54;color:#FFFFFF;}',
            '@media(max-width:640px){.dtwa-carousel-nav{display:none;}}',
            '.dtwa-carousel{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;padding:2px 2px 8px;scrollbar-width:thin;scrollbar-color:#BFC7C4 transparent;}',
            '.dtwa-carousel::-webkit-scrollbar{height:5px;}',
            '.dtwa-carousel::-webkit-scrollbar-thumb{background:#BFC7C4;border-radius:99px;}',
            '.dtwa-prod-card{flex:0 0 184px;scroll-snap-align:start;background:#FFFFFF;border:1px solid #E2DDD2;border-radius:14px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 3px 12px rgba(11,20,26,0.09);transition:transform .18s ease,box-shadow .18s ease;text-decoration:none;color:#111B21;}',
            '.dtwa-prod-card:hover{transform:translateY(-2px);box-shadow:0 8px 20px rgba(11,20,26,0.14);border-color:#D4AF37;}',
            '.dtwa-prod-img-wrap{position:relative;width:100%;aspect-ratio:4/5;background:#FAF5E8;overflow:hidden;}',
            '.dtwa-prod-img{width:100%;height:100%;object-fit:cover;object-position:top center;display:block;}',
            '.dtwa-prod-badge{position:absolute;top:7px;left:7px;font-size:9.5px;font-weight:800;padding:2px 7px;border-radius:999px;background:rgba(7,94,84,0.92);color:#FFFFFF;letter-spacing:0.02em;}',
            '.dtwa-prod-badge.is-low{background:rgba(180,83,9,0.94);}',
            '.dtwa-prod-badge.is-out{background:rgba(185,28,28,0.92);}',
            '.dtwa-prod-body{padding:9px 10px 10px;display:flex;flex-direction:column;gap:4px;flex:1;}',
            '.dtwa-prod-title{font-size:12.5px;font-weight:700;color:#111B21;line-height:1.28;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:32px;}',
            '.dtwa-prod-sku{font-size:10.5px;color:#667781;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.dtwa-prod-price{font-size:15px;font-weight:900;color:#075E54;margin-top:2px;}',
            '.dtwa-prod-actions{display:flex;gap:5px;margin-top:auto;padding-top:6px;}',
            '.dtwa-prod-view{flex:1;height:30px;border-radius:8px;background:linear-gradient(135deg,#075E54,#128C7E);color:#FFFFFF!important;font-size:11px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;}',
            '.dtwa-prod-wa{width:30px;height:30px;border-radius:8px;background:#E7F8F0;border:1px solid #86EFAC;color:#15803D!important;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;flex-shrink:0;}',

            /* Handoff Buttons */
            '.dtwa-handoff-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}',
            '.dt-ai-handoff-link,.dt-ai-handoff-btn{display:inline-flex;align-items:center;gap:5px;padding:7px 12px;border-radius:999px;font-size:11.5px;font-weight:800;text-decoration:none;cursor:pointer;border:none;transition:transform .15s ease;}',
            '.dt-ai-handoff-link{background:#16A34A;color:#FFFFFF!important;box-shadow:0 2px 6px rgba(22,163,74,0.28);}',
            '.dt-ai-handoff-btn{background:#FAF5E8;border:1px solid #B8860B;color:#705114;}',

            /* Quick Reply Chips */
            '.dt-ai-quick{flex-shrink:0;display:flex;gap:7px;padding:8px 12px;overflow-x:auto;background:#F0F2F5;border-top:1px solid #E2DDD2;scrollbar-width:none;}',
            '.dt-ai-quick::-webkit-scrollbar{display:none;}',
            '.dt-ai-quick button{flex:0 0 auto;border:1px solid #C6D5D1;background:#FFFFFF;color:#075E54;border-radius:999px;padding:6px 12px;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap;box-shadow:0 1px 2px rgba(11,20,26,0.06);transition:all .15s ease;}',
            '.dt-ai-quick button:hover{background:#075E54;color:#FFFFFF;border-color:#075E54;}',

            /* Staging Attachment Bar */
            '.dtwa-stage{display:none;align-items:center;gap:10px;padding:8px 14px;background:#E9EDF0;border-top:1px solid #D1D7DB;flex-shrink:0;}',
            '.dtwa-stage.is-visible{display:flex;}',
            '.dtwa-stage-thumb{width:46px;height:46px;border-radius:8px;object-fit:cover;border:1px solid #CBD5E1;background:#FFFFFF;flex-shrink:0;}',
            '.dtwa-stage-pdf{width:46px;height:46px;border-radius:8px;background:#DC2626;color:#fff;font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center;flex-shrink:0;}',
            '.dtwa-stage-info{flex:1;min-width:0;}',
            '.dtwa-stage-name{font-size:12.5px;font-weight:700;color:#111B21;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.dtwa-stage-sub{font-size:10.5px;color:#54656F;}',
            '.dtwa-stage-rm{width:28px;height:28px;border-radius:50%;border:none;background:#CBD5E1;color:#111B21;font-size:16px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;}',

            /* WhatsApp Composer */
            '.dtwa-composer{flex-shrink:0;display:flex;align-items:flex-end;gap:8px;padding:8px 10px calc(10px + env(safe-area-inset-bottom,0px));background:#F0F2F5;border-top:1px solid #DDE3E7;}',
            '.dtwa-pill{flex:1;display:flex;align-items:flex-end;gap:4px;background:#FFFFFF;border-radius:24px;padding:4px 6px 4px 8px;box-shadow:0 1px 2px rgba(11,20,26,0.08);min-height:46px;box-sizing:border-box;}',
            '.dtwa-tool-btn{width:36px;height:36px;border-radius:50%;border:none;background:transparent;color:#54656F;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;transition:background .15s ease,color .15s ease;}',
            '.dtwa-tool-btn:hover{background:#F0F2F5;color:#075E54;}',
            '.dtwa-textarea{flex:1;border:none!important;outline:none!important;background:transparent!important;resize:none;font-family:inherit;font-size:14.5px;line-height:1.38;color:#111B21;padding:8px 4px;max-height:120px;min-height:36px;box-sizing:border-box;box-shadow:none!important;}',
            '.dtwa-textarea::placeholder{color:#8696A0;}',
            '.dtwa-send-fab{width:46px;height:46px;border-radius:50%;border:none;background:linear-gradient(135deg,#00A884 0%,#075E54 100%);color:#FFFFFF;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;box-shadow:0 4px 12px rgba(0,168,132,0.38);transition:transform .16s ease,opacity .16s ease;}',
            '.dtwa-send-fab:hover{transform:scale(1.06);}',
            '.dtwa-send-fab:disabled{opacity:.55;cursor:not-allowed;transform:none;}',

            /* Drag Overlay */
            '.dtwa-drop-overlay{display:none;position:absolute;inset:0;z-index:20;background:rgba(7,94,84,0.88);color:#FFFFFF;flex-direction:column;align-items:center;justify-content:center;gap:10px;border:3px dashed #D4AF37;margin:10px;border-radius:16px;pointer-events:none;font-size:16px;font-weight:800;}',
            '.dt-ai-drawer.is-dragover .dtwa-drop-overlay{display:flex;}',

            /* Full-Screen Image Lightbox */
            '.dtwa-lightbox{position:fixed;inset:0;z-index:100020;background:rgba(0,0,0,0.92);display:none;flex-direction:column;align-items:center;justify-content:center;padding:20px;}',
            '.dtwa-lightbox.is-open{display:flex;}',
            '.dtwa-lightbox img{max-width:95vw;max-height:82vh;object-fit:contain;border-radius:10px;box-shadow:0 12px 48px rgba(0,0,0,0.65);}',
            '.dtwa-lb-bar{position:absolute;top:calc(14px + env(safe-area-inset-top,0px));right:16px;display:flex;gap:10px;}',
            '.dtwa-lb-btn{height:38px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,0.3);background:rgba(255,255,255,0.14);color:#fff;font-size:12.5px;font-weight:700;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;gap:6px;}',
        ].join('');
        document.head.appendChild(st);
    }

    function ensureBackdrop() {
        var bd = document.getElementById(BACKDROP_ID);
        if (!bd) {
            bd = document.createElement('div');
            bd.id = BACKDROP_ID;
            bd.className = 'dtwa-backdrop';
            bd.addEventListener('click', function () {
                window.DT_AI_HELP.toggle(false);
            });
            document.body.appendChild(bd);
        }
        return bd;
    }

    function ensureLightbox() {
        var lb = document.getElementById(LIGHTBOX_ID);
        if (!lb) {
            lb = document.createElement('div');
            lb.id = LIGHTBOX_ID;
            lb.className = 'dtwa-lightbox';
            lb.innerHTML =
                '<div class="dtwa-lb-bar">' +
                '<a id="dtwaLbDownload" class="dtwa-lb-btn" download>Download</a>' +
                '<button type="button" class="dtwa-lb-btn" id="dtwaLbClose" aria-label="Close Preview">&times; Close</button>' +
                '</div>' +
                '<img id="dtwaLbImg" src="" alt="Preview">';
            lb.addEventListener('click', function (ev) {
                if (ev.target === lb) closeLightbox();
            });
            lb.querySelector('#dtwaLbClose').addEventListener('click', closeLightbox);
            document.body.appendChild(lb);
        }
        return lb;
    }

    function openLightbox(src, name) {
        var lb = ensureLightbox();
        var img = lb.querySelector('#dtwaLbImg');
        var dl = lb.querySelector('#dtwaLbDownload');
        if (img) img.src = src;
        if (dl) {
            dl.href = src;
            dl.setAttribute('download', name || 'dt-image');
        }
        lb.classList.add('is-open');
    }

    function closeLightbox() {
        var lb = document.getElementById(LIGHTBOX_ID);
        if (lb) lb.classList.remove('is-open');
    }

    function setTyping(active) {
        var sub = document.getElementById('dtwaStatusSub');
        var existing = document.getElementById('dtwaTypingRow');
        if (sub) {
            sub.textContent = active ? 'typing...' : 'online • Replies instantly';
            sub.classList.toggle('is-typing', active);
        }
        var box = document.getElementById('dtAiHelpMessages');
        if (active && box && !existing) {
            var row = document.createElement('div');
            row.id = 'dtwaTypingRow';
            row.className = 'dtwa-row is-bot';
            row.innerHTML =
                '<div class="dt-ai-msg is-bot"><div class="dtwa-typing"><span></span><span></span><span></span></div></div>';
            box.appendChild(row);
            box.scrollTop = box.scrollHeight;
        } else if (!active && existing) {
            existing.remove();
        }
    }

    function appendMessageRow(html, kind, extraClass) {
        var box = document.getElementById('dtAiHelpMessages');
        if (!box) return;
        var row = document.createElement('div');
        row.className = 'dtwa-row ' + (kind === 'user' ? 'is-user' : 'is-bot') + (extraClass ? ' ' + extraClass : '');
        row.innerHTML = html;
        box.appendChild(row);
        box.scrollTop = box.scrollHeight;
        return row;
    }

    function appendWelcome() {
        var box = document.getElementById('dtAiHelpMessages');
        if (!box) return;
        box.innerHTML =
            '<div class="dtwa-date-pill">Today</div>' +
            '<div class="dtwa-enc-note">DT Brand\'s Verified Concierge • Share saree photos, PDF inquiries or ask in English / Hinglish for live prices &amp; stock.</div>';
        var time = formatTimeNow();
        appendMessageRow(
            '<div class="dt-ai-msg is-bot">' +
                '<div><strong>Namaste!</strong> Welcome to <strong>DT Brand\'s &amp; Jai Hanuman Tex</strong> ✨</div>' +
                '<div style="margin-top:4px;">Ask me anything — for example:</div>' +
                '<ul class="dtwa-list">' +
                '<li>"Silk saree under ₹5000"</li>' +
                '<li>"Banarasi bridal collection dikhao"</li>' +
                '<li>Upload a <strong>Photo or PDF</strong> for quick inquiry</li>' +
                '<li>Track your order, shipping &amp; B2B KYC rules</li>' +
                '</ul>' +
                '<div class="dtwa-meta"><span>' +
                esc(time) +
                '</span></div>' +
                '</div>',
            'bot'
        );
    }

    function renderAttachmentHtml(att) {
        if (!att) return '';
        if (att.kind === 'image') {
            return (
                '<div class="dtwa-att-img-wrap" data-lb-src="' +
                esc(att.objectUrl) +
                '" data-lb-name="' +
                esc(att.name) +
                '">' +
                '<img src="' +
                esc(att.objectUrl) +
                '" alt="' +
                esc(att.name) +
                '" class="dtwa-att-img">' +
                '<span class="dtwa-att-img-badge">Tap to view</span>' +
                '</div>'
            );
        }
        return (
            '<div class="dtwa-pdf-card">' +
            '<div class="dtwa-pdf-icon">' +
            (att.kind === 'pdf' ? 'PDF' : 'DOC') +
            '</div>' +
            '<div class="dtwa-pdf-meta">' +
            '<div class="dtwa-pdf-name" title="' +
            esc(att.name) +
            '">' +
            esc(att.name) +
            '</div>' +
            '<div class="dtwa-pdf-size">' +
            esc(att.kind.toUpperCase()) +
            ' • ' +
            esc(att.sizeLabel) +
            '</div>' +
            '<div class="dtwa-pdf-actions">' +
            '<a class="dtwa-pdf-btn" href="' +
            esc(att.objectUrl) +
            '" target="_blank" rel="noopener">Open</a>' +
            '<a class="dtwa-pdf-btn" href="' +
            esc(att.objectUrl) +
            '" download="' +
            esc(att.name) +
            '">Download</a>' +
            '</div>' +
            '</div>' +
            '</div>'
        );
    }

    function renderProductCarousel(products) {
        var cid = 'dtwaCar_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
        var cardsHtml = products
            .map(function (p) {
                var img = safeUrl(p.image || p.thumbnail || '/assets/images/product1.png', '/assets/images/product1.png');
                var url = safeUrl(p.url || '/product.php?id=' + (p.id || ''), '/shop.php');
                var title = p.title || 'DT Brand Saree';
                var sku = p.sku || '';
                var price = Number(p.price || 0);
                var stock = Number(p.stock_qty == null ? 1 : p.stock_qty);
                var badgeCls = stock <= 0 ? ' is-out' : stock <= 5 ? ' is-low' : '';
                var badgeTxt = stock <= 0 ? 'Sold Out' : stock <= 5 ? 'Only ' + stock + ' left' : 'In Stock';
                var waMsg =
                    "Namaste DT Brand's, I want details for: " +
                    title +
                    (sku ? ' (SKU: ' + sku + ')' : '') +
                    (price > 0 ? ' — ₹' + price.toLocaleString('en-IN') : '');
                var waUrl = 'https://api.whatsapp.com/send?phone=' + WA_OFFICIAL_NUMBER + '&text=' + encodeURIComponent(waMsg);
                return (
                    '<div class="dtwa-prod-card">' +
                    '<a href="' +
                    esc(url) +
                    '" class="dtwa-prod-img-wrap">' +
                    '<img src="' +
                    esc(img) +
                    '" alt="' +
                    esc(title) +
                    '" class="dtwa-prod-img" loading="lazy" onerror="this.src=\'/assets/images/product1.png\'">' +
                    '<span class="dtwa-prod-badge' +
                    badgeCls +
                    '">' +
                    esc(badgeTxt) +
                    '</span>' +
                    '</a>' +
                    '<div class="dtwa-prod-body">' +
                    '<div class="dtwa-prod-title">' +
                    esc(title) +
                    '</div>' +
                    '<div class="dtwa-prod-sku">' +
                    esc([sku, p.fabric || p.category].filter(Boolean).join(' • ')) +
                    '</div>' +
                    '<div class="dtwa-prod-price">&#8377;' +
                    price.toLocaleString('en-IN') +
                    '</div>' +
                    '<div class="dtwa-prod-actions">' +
                    '<a href="' +
                    esc(url) +
                    '" class="dtwa-prod-view">View Item</a>' +
                    '<a href="' +
                    esc(waUrl) +
                    '" target="_blank" rel="noopener noreferrer" class="dtwa-prod-wa" title="Ask on WhatsApp" aria-label="Enquire on WhatsApp">' +
                    SVG_WA_LOGO +
                    '</a>' +
                    '</div>' +
                    '</div>' +
                    '</div>'
                );
            })
            .join('');

        return (
            '<div class="dtwa-carousel-wrap">' +
            '<div class="dtwa-carousel-head">' +
            '<span class="dtwa-carousel-label">Suggested Products (' +
            products.length +
            ')</span>' +
            '<div class="dtwa-carousel-nav">' +
            '<button type="button" class="dtwa-scroll-btn" data-car-prev="' +
            cid +
            '" aria-label="Scroll left">&lsaquo;</button>' +
            '<button type="button" class="dtwa-scroll-btn" data-car-next="' +
            cid +
            '" aria-label="Scroll right">&rsaquo;</button>' +
            '</div>' +
            '</div>' +
            '<div class="dtwa-carousel" id="' +
            cid +
            '">' +
            cardsHtml +
            '</div>' +
            '</div>'
        );
    }

    function clearPendingFile() {
        _pendingFile = null;
        var stage = document.getElementById('dtwaStageBar');
        if (stage) {
            stage.classList.remove('is-visible');
            stage.innerHTML = '';
        }
        var fi = document.getElementById('dtwaFileInput');
        if (fi) fi.value = '';
        var ci = document.getElementById('dtwaCameraInput');
        if (ci) ci.value = '';
    }

    function stageFile(file) {
        if (!file) return;
        var mime = String(file.type || '').toLowerCase();
        var name = String(file.name || 'attachment');
        var kind = mime.indexOf('image/') === 0
            ? 'image'
            : mime === 'application/pdf' || /\.pdf$/i.test(name)
              ? 'pdf'
              : 'doc';
        var objectUrl = URL.createObjectURL(file);
        _objectUrls.push(objectUrl);
        _pendingFile = {
            file: file,
            kind: kind,
            objectUrl: objectUrl,
            name: name,
            sizeLabel: formatBytes(file.size),
        };
        var stage = document.getElementById('dtwaStageBar');
        if (stage) {
            stage.innerHTML =
                (kind === 'image'
                    ? '<img src="' + esc(objectUrl) + '" class="dtwa-stage-thumb" alt="Selected photo">'
                    : '<div class="dtwa-stage-pdf">' + (kind === 'pdf' ? 'PDF' : 'DOC') + '</div>') +
                '<div class="dtwa-stage-info">' +
                '<div class="dtwa-stage-name">' +
                esc(name) +
                '</div>' +
                '<div class="dtwa-stage-sub">' +
                esc(kind.toUpperCase()) +
                ' • ' +
                esc(_pendingFile.sizeLabel) +
                ' — Add a caption or press Send</div>' +
                '</div>' +
                '<button type="button" class="dtwa-stage-rm" id="dtwaStageRemove" aria-label="Remove attachment">&times;</button>';
            stage.classList.add('is-visible');
            var rm = stage.querySelector('#dtwaStageRemove');
            if (rm) rm.addEventListener('click', clearPendingFile);
        }
        var inp = document.getElementById('dtAiHelpInput');
        if (inp) inp.focus();
    }

    function autoGrowTextarea(el) {
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = Math.min(el.scrollHeight, 120) + 'px';
    }

    function buildDrawerShell() {
        var drawer = document.getElementById('dtAiHelpDrawer');
        if (!drawer || drawer.dataset.dtWaUpgraded === '1') return drawer;
        drawer.dataset.dtWaUpgraded = '1';
        drawer.setAttribute('aria-modal', 'true');

        ensureBackdrop();
        ensureLightbox();

        drawer.innerHTML =
            '<div class="dtwa-drop-overlay">' +
            '<svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>' +
            '<span>Drop Photo or PDF to share in chat</span>' +
            '</div>' +
            '<div class="dtwa-head">' +
            '<div class="dtwa-head-left">' +
            '<button type="button" class="dtwa-icon-btn" id="dtwaBackBtn" aria-label="Close Chat">' +
            '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>' +
            '</button>' +
            '<div class="dtwa-avatar-wrap">' +
            '<div class="dtwa-avatar">DT</div>' +
            '<span class="dtwa-online-dot"></span>' +
            '</div>' +
            '<div class="dtwa-title-col">' +
            '<div class="dtwa-title">DT Brand\'s AI Concierge <svg class="dtwa-verified" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.4 2.1 3.1-.3 1 3 2.8 1.5-.8 3.1.8 3.1-2.8 1.5-1 3-3.1-.3L12 22l-2.4-2.1-3.1.3-1-3-2.8-1.5.8-3.1-.8-3.1 2.8-1.5 1-3 3.1.3L12 2zm-1.1 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z"/></svg></div>' +
            '<div class="dtwa-sub" id="dtwaStatusSub">online • Replies instantly</div>' +
            '</div>' +
            '</div>' +
            '<div class="dtwa-head-actions">' +
            '<a class="dtwa-icon-btn is-wa" href="https://api.whatsapp.com/send?phone=' +
            WA_OFFICIAL_NUMBER +
            '&text=Namaste%20DT%20Brand\'s%2C%20I%20need%20help" target="_blank" rel="noopener noreferrer" title="Chat on Official WhatsApp" aria-label="Open Official WhatsApp">' +
            SVG_WA_LOGO +
            '</a>' +
            '<button type="button" class="dtwa-icon-btn dtwa-expand-btn" id="dtwaExpandBtn" title="Toggle Fullscreen" aria-label="Toggle Fullscreen">' +
            '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>' +
            '</button>' +
            '<button type="button" class="dtwa-icon-btn" id="dtwaClearBtn" title="Clear Chat" aria-label="Clear Chat">' +
            '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14H6L5 6m5 0V4h4v2"></path></svg>' +
            '</button>' +
            '<button type="button" class="dtwa-icon-btn" id="dtwaCloseBtn" title="Close" aria-label="Close Concierge">' +
            '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>' +
            '</button>' +
            '</div>' +
            '</div>' +
            '<div id="dtAiHelpMessages" class="dt-ai-msgs"></div>' +
            '<div class="dt-ai-quick">' +
            '<button type="button" data-q="Silk saree under ₹5000">Silk Saree &le; &#8377;5000</button>' +
            '<button type="button" data-q="Banarasi sarees dikhao">Banarasi Sarees</button>' +
            '<button type="button" data-q="Kanjivaram silk collection">Kanjivaram</button>' +
            '<button type="button" data-q="Shipping policy">Shipping</button>' +
            '<button type="button" data-q="B2B KYC approval rules">B2B KYC</button>' +
            '<button type="button" data-q="Track my order">Track Order</button>' +
            '<button type="button" data-q="Need human support agent">Talk to Agent</button>' +
            '</div>' +
            '<div id="dtwaStageBar" class="dtwa-stage"></div>' +
            '<form class="dtwa-composer" id="dtwaForm">' +
            '<input type="file" id="dtwaFileInput" accept="image/*,application/pdf,.doc,.docx" style="display:none;">' +
            '<input type="file" id="dtwaCameraInput" accept="image/*" capture="environment" style="display:none;">' +
            '<div class="dtwa-pill">' +
            '<button type="button" class="dtwa-tool-btn" id="dtwaAttachBtn" title="Attach Photo or PDF" aria-label="Attach Photo or PDF">' +
            '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>' +
            '</button>' +
            '<textarea id="dtAiHelpInput" class="dtwa-textarea" rows="1" placeholder="Message DT Brand\'s..."></textarea>' +
            '<button type="button" class="dtwa-tool-btn" id="dtwaCamBtn" title="Upload Photo" aria-label="Upload Photo">' +
            '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>' +
            '</button>' +
            '</div>' +
            '<button type="submit" id="dtAiHelpSendBtn" class="dtwa-send-fab" aria-label="Send Message">' +
            '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"></path></svg>' +
            '</button>' +
            '</form>';

        // Wire events
        drawer.querySelector('#dtwaBackBtn').addEventListener('click', function () {
            window.DT_AI_HELP.toggle(false);
        });
        drawer.querySelector('#dtwaCloseBtn').addEventListener('click', function () {
            window.DT_AI_HELP.toggle(false);
        });
        drawer.querySelector('#dtwaExpandBtn').addEventListener('click', function () {
            _isExpanded = !_isExpanded;
            drawer.classList.toggle('is-fullscreen', _isExpanded);
        });
        drawer.querySelector('#dtwaClearBtn').addEventListener('click', function () {
            _history = [];
            clearPendingFile();
            appendWelcome();
        });
        drawer.querySelector('#dtwaAttachBtn').addEventListener('click', function () {
            drawer.querySelector('#dtwaFileInput').click();
        });
        drawer.querySelector('#dtwaCamBtn').addEventListener('click', function () {
            drawer.querySelector('#dtwaCameraInput').click();
        });
        drawer.querySelector('#dtwaFileInput').addEventListener('change', function (ev) {
            if (ev.target.files && ev.target.files[0]) stageFile(ev.target.files[0]);
        });
        drawer.querySelector('#dtwaCameraInput').addEventListener('change', function (ev) {
            if (ev.target.files && ev.target.files[0]) stageFile(ev.target.files[0]);
        });
        drawer.querySelector('#dtwaForm').addEventListener('submit', function (ev) {
            window.DT_AI_HELP.send(ev);
        });

        var inp = drawer.querySelector('#dtAiHelpInput');
        inp.addEventListener('input', function () {
            autoGrowTextarea(inp);
        });
        inp.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter' && !ev.shiftKey) {
                ev.preventDefault();
                window.DT_AI_HELP.send(ev);
            }
        });

        drawer.querySelectorAll('.dt-ai-quick button[data-q]').forEach(function (b) {
            b.addEventListener('click', function () {
                window.DT_AI_HELP.askQuick(b.getAttribute('data-q'));
            });
        });

        // Delegated clicks inside messages (Lightbox images + carousel scroll arrows)
        drawer.querySelector('#dtAiHelpMessages').addEventListener('click', function (ev) {
            var imgWrap = ev.target.closest('[data-lb-src]');
            if (imgWrap) {
                openLightbox(imgWrap.getAttribute('data-lb-src'), imgWrap.getAttribute('data-lb-name'));
                return;
            }
            var prevBtn = ev.target.closest('[data-car-prev]');
            if (prevBtn) {
                var c1 = document.getElementById(prevBtn.getAttribute('data-car-prev'));
                if (c1) c1.scrollBy({ left: -210, behavior: 'smooth' });
                return;
            }
            var nextBtn = ev.target.closest('[data-car-next]');
            if (nextBtn) {
                var c2 = document.getElementById(nextBtn.getAttribute('data-car-next'));
                if (c2) c2.scrollBy({ left: 210, behavior: 'smooth' });
            }
        });

        // Drag & drop photo/PDF
        drawer.addEventListener('dragover', function (ev) {
            ev.preventDefault();
            drawer.classList.add('is-dragover');
        });
        drawer.addEventListener('dragleave', function (ev) {
            if (ev.target === drawer) drawer.classList.remove('is-dragover');
        });
        drawer.addEventListener('drop', function (ev) {
            ev.preventDefault();
            drawer.classList.remove('is-dragover');
            if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0]) {
                stageFile(ev.dataTransfer.files[0]);
            }
        });

        appendWelcome();
        return drawer;
    }

    function init() {
        injectStyles();
        if (document.getElementById('dtAiHelpDrawer')) {
            buildDrawerShell();
        }
    }

    document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') {
            var lb = document.getElementById(LIGHTBOX_ID);
            if (lb && lb.classList.contains('is-open')) {
                closeLightbox();
                return;
            }
            var dr = document.getElementById('dtAiHelpDrawer');
            if (dr && dr.classList.contains('is-open')) {
                window.DT_AI_HELP.toggle(false);
            }
        }
    });

    window.DT_AI_HELP = {
        toggle: function (forceOpen) {
            injectStyles();
            var drawer = buildDrawerShell();
            if (!drawer) return;
            var bd = ensureBackdrop();
            var willOpen = typeof forceOpen === 'boolean' ? forceOpen : !drawer.classList.contains('is-open');
            drawer.classList.toggle('is-open', willOpen);
            bd.classList.toggle('is-open', willOpen);
            if (willOpen) {
                document.body.style.overflow = 'hidden';
                var inp = document.getElementById('dtAiHelpInput');
                if (inp) setTimeout(function () { inp.focus(); }, 140);
            } else {
                document.body.style.overflow = '';
            }
        },

        askQuick: function (prompt) {
            var inp = document.getElementById('dtAiHelpInput');
            if (inp) {
                inp.value = prompt;
                autoGrowTextarea(inp);
            }
            this.send();
        },

        send: async function (e) {
            if (e) e.preventDefault();
            if (_isSending) return;
            var inp = document.getElementById('dtAiHelpInput');
            var btn = document.getElementById('dtAiHelpSendBtn');
            var text = (inp && inp.value ? inp.value : '').trim();
            var att = _pendingFile;
            if (!text && !att) return;

            var time = formatTimeNow();
            var userInner =
                renderAttachmentHtml(att) +
                (text ? '<div>' + formatRichText(text) + '</div>' : '') +
                '<div class="dtwa-meta"><span>' +
                esc(time) +
                '</span>' +
                SVG_CHECK_DOUBLE +
                '</div>';
            appendMessageRow('<div class="dt-ai-msg is-user">' + userInner + '</div>', 'user');

            var queryForApi = text;
            if (att) {
                var tag = att.kind === 'image' ? 'Photo' : att.kind === 'pdf' ? 'PDF' : 'Document';
                queryForApi = text
                    ? text + ' [Attached ' + tag + ': ' + att.name + ']'
                    : 'I attached a ' + tag + ' named "' + att.name + '". How can I get help with it?';
            }

            if (inp) {
                inp.value = '';
                autoGrowTextarea(inp);
            }
            clearPendingFile();

            _history.push({ role: 'user', text: queryForApi });
            _isSending = true;
            if (btn) btn.disabled = true;
            setTyping(true);

            try {
                var headers = { 'Content-Type': 'application/json' };
                var csrf = getCsrf();
                if (csrf) headers['X-CSRF-Token'] = csrf;
                var res = await fetch('/api/ai.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    cache: 'no-store',
                    headers: headers,
                    body: JSON.stringify({
                        action: 'help_chat',
                        message: queryForApi,
                        channel: 'storefront',
                    }),
                });
                var data = await res.json().catch(function () {
                    return {};
                });
                setTyping(false);
                _isSending = false;
                if (btn) btn.disabled = false;

                var replyTime = formatTimeNow();
                if (!res.ok || !data.success) {
                    appendMessageRow(
                        '<div class="dt-ai-msg is-bot"><div>' +
                            esc(data.message || 'Unable to process request right now.') +
                            '</div><div class="dtwa-meta"><span>' +
                            esc(replyTime) +
                            '</span></div></div>',
                        'bot'
                    );
                    return;
                }

                var botHtml =
                    '<div class="dt-ai-msg is-bot">' +
                    '<div>' +
                    formatRichText(data.reply || '') +
                    '</div>';

                if (att) {
                    var waShare =
                        'https://api.whatsapp.com/send?phone=' +
                        WA_OFFICIAL_NUMBER +
                        '&text=' +
                        encodeURIComponent(
                            "Namaste DT Brand's, I want to share my " +
                                (att.kind === 'image' ? 'photo' : att.kind.toUpperCase()) +
                                ' (' +
                                att.name +
                                ')' +
                                (text ? ': ' + text : '.')
                        );
                    botHtml +=
                        '<div class="dtwa-handoff-row">' +
                        '<a href="' +
                        esc(waShare) +
                        '" target="_blank" rel="noopener noreferrer" class="dt-ai-handoff-link">' +
                        SVG_WA_LOGO +
                        '<span>Send File on Official WhatsApp</span></a>' +
                        '</div>';
                }

                if (data.handoff_suggested && data.handoff_url) {
                    botHtml +=
                        '<div class="dtwa-handoff-row">' +
                        '<a href="' +
                        esc(data.handoff_url) +
                        '" target="_blank" rel="noopener noreferrer" class="dt-ai-handoff-link">' +
                        SVG_WA_LOGO +
                        '<span>WhatsApp Concierge</span></a>' +
                        '<button type="button" class="dt-ai-handoff-btn" data-esc-topic="' +
                        esc(queryForApi) +
                        '">Log Support Ticket</button>' +
                        '</div>';
                }
                botHtml += '<div class="dtwa-meta"><span>' + esc(replyTime) + '</span></div></div>';

                if (Array.isArray(data.products) && data.products.length > 0) {
                    botHtml += renderProductCarousel(data.products);
                }

                var row = appendMessageRow(
                    botHtml,
                    'bot',
                    Array.isArray(data.products) && data.products.length > 0 ? 'is-wide' : ''
                );
                if (row) {
                    var escBtn = row.querySelector('[data-esc-topic]');
                    if (escBtn) {
                        escBtn.addEventListener('click', function () {
                            window.DT_AI_HELP.escalate(escBtn.getAttribute('data-esc-topic'));
                        });
                    }
                }
                _history.push({ role: 'bot', text: data.reply || '' });
            } catch {
                setTyping(false);
                _isSending = false;
                if (btn) btn.disabled = false;
                appendMessageRow(
                    '<div class="dt-ai-msg is-bot"><div>Network error connecting to assistant. Please try again or tap the WhatsApp button above.</div><div class="dtwa-meta"><span>' +
                        esc(formatTimeNow()) +
                        '</span></div></div>',
                    'bot'
                );
            }
        },

        escalate: async function (topic) {
            try {
                var headers = { 'Content-Type': 'application/json' };
                var csrf = getCsrf();
                if (csrf) headers['X-CSRF-Token'] = csrf;
                var res = await fetch('/api/ai.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: headers,
                    body: JSON.stringify({
                        action: 'handoff_ticket',
                        message: topic || 'Need human support assistance',
                    }),
                });
                var data = await res.json().catch(function () {
                    return {};
                });
                appendMessageRow(
                    '<div class="dt-ai-msg is-bot"><div>' +
                        formatRichText(data.message || 'Human handoff prepared.') +
                        '</div><div class="dtwa-meta"><span>' +
                        esc(formatTimeNow()) +
                        '</span></div></div>',
                    'bot'
                );
            } catch {
                appendMessageRow(
                    '<div class="dt-ai-msg is-bot"><div>Could not log support ticket right now. Please tap WhatsApp above.</div><div class="dtwa-meta"><span>' +
                        esc(formatTimeNow()) +
                        '</span></div></div>',
                    'bot'
                );
            }
        },
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

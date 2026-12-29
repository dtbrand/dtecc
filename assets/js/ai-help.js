/**
 * ai-help.js — DT Brand's Luxury Full-Screen AI Concierge (Obsidian & Champagne Gold)
 * DT Brand's & Jai Hanuman Tex (U9 / AI-02..AI-04)
 *
 * - Branded DT Brand's Obsidian & Antique Gold header (with real crest logo, verified diamond, status)
 * - Hides ALL mobile bottom nav bars / floating footers cleanly while open (zero overlap!)
 * - Android/iOS soft-keyboard aware via window.visualViewport + 100dvh full-screen mobile
 * - 4 real DB/API-wired tabs:
 *     1. Chat        -> POST /api/ai.php (help_chat), GET chat_history, POST clear_chat, POST handoff_ticket
 *                       with Photo/PDF staging + Lightbox + horizontal snap-scrolling Product Carousel
 *     2. Catalog     -> GET /api/products.php?limit=20 (role-masked live catalogue + search + filters)
 *     3. FAQ & Policy-> GET /api/ai.php?action=knowledge_public (real ai_knowledge_docs rows)
 *     4. Track Order -> GET /api/orders.php?action=my_orders OR order_number + phone verification
 */
(function () {
    'use strict';

    var WA_OFFICIAL_NUMBER = '917046363528';
    var STYLE_ID = 'dtWaAiProMaxStyles';
    var BACKDROP_ID = 'dtWaAiBackdrop';
    var LIGHTBOX_ID = 'dtWaAiLightbox';

    var _pendingFile = null;
    var _isExpanded = false;
    var _isSending = false;
    var _historyLoaded = false;
    var _activeTab = 'chat';
    var _catalogCache = null;
    var _faqCache = null;
    var _vvBound = false;
    var _selectedLang = (function () {
        try {
            return localStorage.getItem('dt_ai_lang') || 'hi-Latn';
        } catch {
            return 'hi-Latn';
        }
    })();
    var _autoSpeak = (function () {
        try {
            return localStorage.getItem('dt_ai_voice_auto') === '1';
        } catch {
            return false;
        }
    })();
    var _recognition = null;
    var _isRecording = false;
    var INDIAN_LANGS = [
        ['hi-Latn', 'Hinglish'],
        ['hi-IN', 'हिन्दी'],
        ['en-IN', 'English'],
        ['gu-IN', 'ગુજરાતી'],
        ['mr-IN', 'मराठी'],
        ['bn-IN', 'বাংলা'],
        ['ta-IN', 'தமிழ்'],
        ['te-IN', 'తెలుగు'],
        ['kn-IN', 'ಕನ್ನಡ'],
        ['ml-IN', 'മലയാളം'],
        ['pa-IN', 'ਪੰਜਾਬੀ'],
        ['or-IN', 'ଓଡ଼ିଆ'],
        ['ur-IN', 'اردو'],
    ];

    function cleanForSpeech(raw) {
        var lang = String(_selectedLang || 'hi-Latn').toLowerCase();
        var rsWord = lang === 'hi-in' || lang === 'mr-in' ? ' रुपये ' : lang === 'gu-in' ? ' રૂપિયા ' : ' rupees ';
        return String(raw || '')
            .replace(/\*\*|\*|`|_/g, '')
            .replace(/https?:\/\/\S+/g, '')
            .replace(/₹\s?/g, rsWord)
            .replace(/[•|—–]/g, ', ')
            .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    var _cachedVoices = [];
    function refreshVoices() {
        try {
            if (window.speechSynthesis) {
                var v = window.speechSynthesis.getVoices() || [];
                if (v.length > 0) _cachedVoices = v;
            }
        } catch {
            /* ignore */
        }
        return _cachedVoices;
    }
    try {
        if (window.speechSynthesis) {
            refreshVoices();
            window.speechSynthesis.onvoiceschanged = refreshVoices;
        }
    } catch {
        /* ignore */
    }

    function pickBestVoice(langCode) {
        if (!window.speechSynthesis) return null;
        var voices = refreshVoices();
        if (voices.length === 0) return null;
        var target = (langCode === 'hi-Latn' ? 'hi-in' : String(langCode || 'en-in')).toLowerCase();
        var base = target.split('-')[0];
        var indicBases = ['hi', 'mr', 'gu', 'bn', 'ta', 'te', 'kn', 'ml', 'pa', 'or', 'ur'];
        var isIndic = indicBases.indexOf(base) !== -1;
        var scored = voices
            .map(function (v) {
                var vl = String(v.lang || '')
                    .toLowerCase()
                    .replace('_', '-');
                var vn = String(v.name || '').toLowerCase();
                var s = 0;
                if (vl === target) s += 120;
                else if (vl.startsWith(base + '-') || vl === base) s += 80;
                else if (isIndic && vl === 'hi-in') s += 45;
                else if (vl === 'en-in') s += 30;
                if (
                    /(swara|neerja|aarohi|dhwani|aditi|lekha|kalpana|heera|pallavi|shruti|ananya|kaveri|meera|sapna|kavya|female|woman|girl|sangeeta|veena)/i.test(
                        vn
                    )
                )
                    s += 45;
                if (/(male|man\b|madhur|prabhat|rishi|manohar|niranjan)/i.test(vn) && !/female/i.test(vn)) s -= 20;
                if (/(natural|neural|google|wavenet|microsoft)/i.test(vn)) s += 25;
                if (v.localService === false) s += 10;
                return { v: v, s: s };
            })
            .sort(function (a, b) {
                return b.s - a.s;
            });
        return scored[0] && scored[0].s > 0 ? scored[0].v : null;
    }

    function stopSpeaking() {
        try {
            if (window.speechSynthesis) window.speechSynthesis.cancel();
        } catch {
            /* ignore */
        }
    }

    function speakText(rawText, isRetry) {
        if (!window.speechSynthesis) return;
        stopSpeaking();
        var text = cleanForSpeech(rawText);
        if (!text) return;
        var voices = refreshVoices();
        if (voices.length === 0 && !isRetry) {
            setTimeout(function () {
                speakText(rawText, true);
            }, 250);
            return;
        }
        try {
            var utt = new SpeechSynthesisUtterance(text);
            var targetLang = _selectedLang === 'hi-Latn' ? 'hi-IN' : _selectedLang;
            var best = pickBestVoice(targetLang);
            if (best) {
                utt.voice = best;
                utt.lang = best.lang || targetLang;
            } else {
                utt.lang = targetLang;
            }
            utt.rate = 0.94;
            utt.pitch = 1.07;
            window.speechSynthesis.speak(utt);
        } catch {
            /* ignore */
        }
    }

    function toggleVoiceInput() {
        var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        var micBtn = document.getElementById('dtccMicBtn');
        var inp = document.getElementById('dtAiHelpInput');
        if (!SR) {
            appendMessageRow(
                '<div class="dt-ai-msg is-bot"><div>Voice typing works best in Chrome / Edge. Please type your message or tap Official WhatsApp.</div><div class="dtcc-meta"><span>' +
                    esc(formatTimeNow()) +
                    '</span></div></div>',
                'bot'
            );
            return;
        }
        if (_isRecording && _recognition) {
            try {
                _recognition.stop();
            } catch {
                /* ignore */
            }
            return;
        }
        stopSpeaking();
        var rec = new SR();
        _recognition = rec;
        rec.lang = _selectedLang === 'hi-Latn' ? 'hi-IN' : _selectedLang;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        rec.onstart = function () {
            _isRecording = true;
            if (micBtn) micBtn.classList.add('is-recording');
            var sub = document.getElementById('dtccStatusSub');
            if (sub) {
                sub.textContent = 'Listening (' + rec.lang + ')...';
                sub.classList.add('is-typing');
            }
        };
        rec.onresult = function (ev) {
            var tr = '';
            for (var i = 0; i < ev.results.length; i++) {
                tr += ev.results[i][0].transcript;
            }
            if (inp) {
                inp.value = tr;
                autoGrowTextarea(inp);
            }
        };
        rec.onerror = function () {
            _isRecording = false;
            if (micBtn) micBtn.classList.remove('is-recording');
        };
        rec.onend = function () {
            _isRecording = false;
            if (micBtn) micBtn.classList.remove('is-recording');
            var sub = document.getElementById('dtccStatusSub');
            if (sub) {
                sub.textContent = "online • DT Brand's Surat";
                sub.classList.remove('is-typing');
            }
            if (inp && inp.value.trim()) {
                window.DT_AI_HELP.send();
            }
        };
        try {
            rec.start();
        } catch {
            _isRecording = false;
        }
    }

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

    function apiHeaders() {
        var h = { 'Content-Type': 'application/json' };
        var csrf = getCsrf();
        if (csrf) h['X-CSRF-Token'] = csrf;
        return h;
    }

    function formatTimeNow(raw) {
        try {
            var d = raw ? new Date(String(raw).replace(' ', 'T')) : new Date();
            if (isNaN(d.getTime())) d = new Date();
            return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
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
        html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?]|$)/g, '$1<em>$2</em>');
        html = html.replace(/(₹\s?[0-9,]+(?:\.[0-9]{1,2})?)/g, '<span class="dtcc-price-tag">$1</span>');
        html = html.replace(
            /(https?:\/\/[^\s<]+)/g,
            '<a href="$1" target="_blank" rel="noopener noreferrer" class="dtcc-inline-link">$1</a>'
        );
        var lines = html.split('\n');
        var out = [];
        var inList = false;
        for (var i = 0; i < lines.length; i++) {
            var ln = lines[i];
            if (/^\s*[-•]\s+/.test(ln)) {
                if (!inList) {
                    out.push('<ul class="dtcc-list">');
                    inList = true;
                }
                out.push('<li>' + ln.replace(/^\s*[-•]\s+/, '') + '</li>');
            } else {
                if (inList) {
                    out.push('</ul>');
                    inList = false;
                }
                out.push(ln === '' ? '<div class="dtcc-spacer"></div>' : '<div>' + ln + '</div>');
            }
        }
        if (inList) out.push('</ul>');
        return out.join('');
    }

    var SVG_CHECK_DOUBLE =
        '<svg class="dtcc-ticks" width="15" height="11" viewBox="0 0 16 11" fill="none" aria-hidden="true"><path d="M1 5.5L4.5 9L11.5 1.5" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.5 5.5L9 9L15.2 1.5" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    var SVG_WA_LOGO =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2zm5.82 14.07c-.24.68-1.41 1.3-1.96 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.37-.14-.19-1.18-1.57-1.18-2.99s.75-2.12 1.01-2.41c.27-.29.58-.36.77-.36h.56c.18 0 .42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.19-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.58.17.29.74 1.22 1.59 1.98 1.09.97 2.01 1.28 2.3 1.42.29.14.46.12.63-.07.17-.19.72-.84.91-1.13.19-.29.38-.24.65-.14.27.1 1.69.8 1.98.94.29.14.48.22.55.34.07.12.07.7-.17 1.38z"/></svg>';

    function injectStyles() {
        var old = document.getElementById(STYLE_ID);
        if (old && old.dataset.ver === '6') return;
        if (old) old.remove();
        var st = document.createElement('style');
        st.id = STYLE_ID;
        st.dataset.ver = '6';
        st.textContent = [
            /* Force-hide ALL mobile bottom nav bars, floating pills & launchers when Concierge is open */
            'html.dt-ai-open,body.dt-ai-open{overflow:hidden!important;overscroll-behavior:none!important;}',
            'body.dt-ai-open .home-smart-bottom-footer,body.dt-ai-open #homeSmartBottomFooter,',
            'body.dt-ai-open .shop-smart-bottom-footer,body.dt-ai-open #shopSmartBottomFooter,',
            'body.dt-ai-open .dt-mobile-bottom-nav,body.dt-ai-open #dtMobileBottomNav,',
            'body.dt-ai-open .pdp-mobile-bottom-bar,body.dt-ai-open #pdpMobileBar,',
            'body.dt-ai-open .dt-ai-launcher,body.dt-ai-open #dtSmartShareFloat{',
            'display:none!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important;transform:translateY(200%)!important;}',

            /* Floating Launcher Pill — Sleek DT Brand's Obsidian & Champagne Gold "Help" Pill */
            '@keyframes dtHelpPulse{0%,100%{box-shadow:0 0 0 3px rgba(34,197,94,0.28);}50%{box-shadow:0 0 0 5px rgba(34,197,94,0.12);}}',
            '.dt-ai-launcher{position:fixed!important;right:18px!important;bottom:24px!important;z-index:9980!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:7px!important;height:44px!important;padding:0 16px!important;border-radius:999px!important;border:1.5px solid #D4AF37!important;background:linear-gradient(135deg,#161310 0%,#2B2319 58%,#161310 100%)!important;color:#FAF5E8!important;font-family:"Inter","Plus Jakarta Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;font-size:13px!important;font-weight:800!important;letter-spacing:0.02em!important;line-height:1!important;cursor:pointer!important;box-shadow:0 10px 26px rgba(15,12,9,0.4),0 0 0 1px rgba(212,175,55,0.2),inset 0 1px 0 rgba(248,214,122,0.32)!important;transition:transform .18s cubic-bezier(.16,1,.3,1),box-shadow .2s ease!important;-webkit-tap-highlight-color:transparent!important;}',
            '.dt-ai-launcher svg{width:15px!important;height:15px!important;stroke:#F5D061!important;flex-shrink:0!important;}',
            '.dt-ai-launcher:hover{transform:translateY(-2px) scale(1.03)!important;box-shadow:0 14px 30px rgba(15,12,9,0.5),0 0 14px rgba(212,175,55,0.36)!important;}',
            '.dt-ai-launcher:active{transform:scale(0.95)!important;}',
            '.dt-ai-launcher::before{content:""!important;width:7px!important;height:7px!important;border-radius:50%!important;background:#22C55E!important;animation:dtHelpPulse 2.2s infinite ease-in-out!important;flex-shrink:0!important;}',
            'body:has(.pdp-main-wrapper) .dt-ai-launcher{bottom:86px!important;}',
            '@media(max-width:640px){.dt-ai-launcher{bottom:calc(98px + env(safe-area-inset-bottom,0px))!important;right:14px!important;height:38px!important;padding:0 13px!important;font-size:12px!important;gap:6px!important;}body:has(.pdp-main-wrapper) .dt-ai-launcher{bottom:calc(74px + env(safe-area-inset-bottom,0px))!important;right:12px!important;}}',

            /* Backdrop above all site chrome */
            '.dtcc-backdrop{position:fixed;inset:0;z-index:10000000!important;background:rgba(15,12,9,0.68);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);opacity:0;pointer-events:none;transition:opacity .22s ease;}',
            '.dtcc-backdrop.is-open{opacity:1;pointer-events:auto;}',

            /* Main Concierge Frame (above EVERY footer/modal/pill on the site) */
            '.dt-ai-drawer{position:fixed!important;left:50%!important;top:50%!important;right:auto!important;bottom:auto!important;transform:translate(-50%,-47%) scale(0.96);z-index:10000005!important;width:min(1020px,94vw)!important;height:min(88dvh,800px)!important;max-height:94dvh!important;background:#FAF7F0!important;border:1.5px solid rgba(212,175,55,0.6)!important;border-radius:22px!important;box-shadow:0 32px 90px rgba(0,0,0,0.55),0 0 0 1px rgba(212,175,55,0.18)!important;display:none!important;flex-direction:column!important;overflow:hidden!important;font-family:"Inter","Plus Jakarta Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif!important;opacity:0;transition:transform .24s cubic-bezier(.16,1,.3,1),opacity .2s ease;}',
            '.dt-ai-drawer.is-open{display:flex!important;opacity:1;transform:translate(-50%,-50%) scale(1);}',
            '.dt-ai-drawer.is-fullscreen{width:100vw!important;height:var(--dtcc-vh,100dvh)!important;max-height:none!important;border-radius:0!important;border:none!important;}',
            '@media(max-width:768px){.dt-ai-drawer{left:0!important;top:var(--dtcc-top,0px)!important;width:100vw!important;height:var(--dtcc-vh,100dvh)!important;max-height:none!important;border-radius:0!important;border:none!important;transform:translateY(28px)!important;}.dt-ai-drawer.is-open{transform:translateY(0)!important;}}',

            /* DT Brand's Signature Obsidian & Royal Gold Header */
            '.dtcc-head{flex-shrink:0;position:relative;background:linear-gradient(135deg,#120F0D 0%,#261E14 54%,#15110E 100%);color:#FAF5E8;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 10px;display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1.5px solid rgba(212,175,55,0.55);box-shadow:0 4px 18px rgba(0,0,0,0.28);}',
            '.dtcc-head::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;background:linear-gradient(90deg,transparent 0%,rgba(248,214,122,0.85) 50%,transparent 100%);pointer-events:none;}',
            '@keyframes dtccHaloSpin{from{transform:rotate(0deg);}to{transform:rotate(360deg);}}',
            '@keyframes dtccSparkPulse{0%,100%{transform:scale(1);opacity:.95;}50%{transform:scale(1.12);opacity:1;filter:drop-shadow(0 0 6px rgba(248,214,122,0.9));}}',
            '@keyframes dtccGoldShimmer{0%{background-position:0% 50%;}100%{background-position:200% 50%;}}',
            '@keyframes dtccMsgIn{from{opacity:0;transform:translateY(8px) scale(.98);}to{opacity:1;transform:translateY(0) scale(1);}}',
            '.dtcc-head-left{display:flex;align-items:center;gap:10px;min-width:0;flex:1;}',
            '.dtcc-crest-wrap{position:relative;flex-shrink:0;width:44px;height:44px;display:flex;align-items:center;justify-content:center;}',
            '.dtcc-crest-ring{position:absolute;inset:-2px;border-radius:50%;background:conic-gradient(from 0deg,#D4AF37 0deg,#FFF2B2 55deg,#E5E7EB 115deg,#9CA3AF 170deg,#D4AF37 230deg,#F9FAFB 295deg,#8A681F 340deg,#D4AF37 360deg);animation:dtccHaloSpin 3.6s linear infinite;pointer-events:none;box-shadow:0 0 10px rgba(212,175,55,0.35),0 0 6px rgba(229,231,235,0.28);}',
            '.dtcc-crest{position:relative;z-index:1;width:40px;height:40px;border-radius:50%;background:radial-gradient(circle at 35% 28%,#3A2E1A 0%,#14110E 75%);border:1.5px solid #14110E;display:flex;align-items:center;justify-content:center;overflow:hidden;box-shadow:inset 0 1px 4px rgba(248,214,122,0.35),0 3px 10px rgba(0,0,0,0.45);}',
            '.dtcc-crest-svg{width:30px;height:30px;display:block;animation:dtccSparkPulse 2.8s ease-in-out infinite;}',
            '.dtcc-online-dot{position:absolute;right:0;bottom:0;z-index:2;width:11px;height:11px;border-radius:50%;background:#22C55E;border:2px solid #14110E;box-shadow:0 0 8px rgba(34,197,94,0.85);}',
            '.dtcc-title-col{min-width:0;}',
            '.dtcc-title{display:flex;align-items:center;gap:5px;font-size:14.5px;font-weight:800;line-height:1.18;letter-spacing:-0.01em;color:#FAF5E8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.dtcc-title-gold{background:linear-gradient(90deg,#F5D061 0%,#E5E7EB 22%,#FFF7D1 40%,#9CA3AF 58%,#D4AF37 76%,#F9FAFB 90%,#F5D061 100%);background-size:240% auto;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:#F5D061;font-weight:900;letter-spacing:0.015em;animation:dtccGoldShimmer 2.8s linear infinite;}',
            '.dtcc-title-accent{color:#F3D27A;}',
            '.dtcc-verified{width:15px;height:15px;flex-shrink:0;color:#D4AF37;}',
            '.dt-ai-row{animation:dtccMsgIn .22s cubic-bezier(.16,1,.3,1);}',
            '.dtcc-sub{font-size:11px;color:#CFC3A8;font-weight:500;line-height:1.25;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.dtcc-sub.is-typing{color:#F8D67A;font-weight:700;}',
            '.dtcc-head-actions{display:flex;align-items:center;gap:4px;flex-shrink:0;}',
            '.dtcc-icon-btn{width:34px;height:34px;border-radius:10px;border:1px solid rgba(212,175,55,0.22);background:rgba(255,255,255,0.06);color:#F3E5AB;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;text-decoration:none;transition:all .15s ease;}',
            '.dtcc-icon-btn:hover{background:rgba(212,175,55,0.2);border-color:#D4AF37;color:#FFFFFF;}',
            '.dtcc-icon-btn.is-wa{background:rgba(34,197,94,0.14);border-color:rgba(74,222,128,0.35);color:#4ADE80;}',
            '@media(max-width:768px){.dtcc-expand-btn{display:none!important;}}',

            /* Luxury Mode Switcher Tabs */
            '.dtcc-tabs{flex-shrink:0;display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:6px 10px;background:#1C1712;border-bottom:1px solid rgba(212,175,55,0.25);}',
            '.dtcc-tab{border:1px solid transparent;background:transparent;color:#C8BCA4;border-radius:10px;padding:7px 4px;font-size:11.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;transition:all .16s ease;}',
            '.dtcc-tab:hover{color:#F8D67A;background:rgba(212,175,55,0.08);}',
            '.dtcc-tab.is-active{background:linear-gradient(135deg,#B8860B 0%,#D4AF37 55%,#E6CA65 100%);color:#14110F;font-weight:800;border-color:#F3D27A;box-shadow:0 2px 10px rgba(212,175,55,0.28);}',
            '@media(max-width:420px){.dtcc-tab{font-size:10.5px;gap:3px;padding:6px 2px;}}',

            /* Tab Panels */
            '.dtcc-panel{display:none;flex:1;min-height:0;flex-direction:column;overflow:hidden;}',
            '.dtcc-panel.is-active{display:flex;}',

            /* Heritage Chat Canvas */
            '.dt-ai-msgs{flex:1;overflow-y:auto;overflow-x:hidden;padding:14px 14px 18px;display:flex;flex-direction:column;gap:9px;min-height:0;scroll-behavior:smooth;background-color:#F7F2E7;background-image:radial-gradient(rgba(184,134,11,0.075) 1px,transparent 1px),radial-gradient(rgba(24,21,18,0.035) 1px,transparent 1px);background-size:24px 24px;background-position:0 0,12px 12px;}',
            '.dtcc-date-pill{align-self:center;background:rgba(24,21,18,0.08);color:#5A4B31;font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;padding:4px 12px;border-radius:999px;margin:2px 0 4px;}',
            '.dtcc-enc-note{align-self:center;background:#FFFDF7;color:#6E5A28;border:1px solid rgba(212,175,55,0.38);font-size:11px;line-height:1.38;text-align:center;max-width:92%;padding:7px 12px;border-radius:11px;margin-bottom:4px;box-shadow:0 1px 4px rgba(138,104,31,0.08);}',

            /* Chat Bubbles — Luxury Ivory & Champagne Gold */
            '.dtcc-row{display:flex;flex-direction:column;width:100%;}',
            '.dtcc-row.is-user{align-items:flex-end;}',
            '.dtcc-row.is-bot{align-items:flex-start;}',
            '.dtcc-row.is-wide{align-items:stretch;}',
            '.dt-ai-msg{position:relative;padding:9px 12px 7px;border-radius:14px;font-size:13.5px;line-height:1.48;max-width:min(84%,640px);word-wrap:break-word;overflow-wrap:anywhere;box-shadow:0 2px 8px rgba(24,21,18,0.08)!important;}',
            '.dt-ai-msg.is-bot{background:#FFFFFF!important;color:#181512!important;border:1px solid #EAE2CE!important;border-top-left-radius:3px!important;}',
            '.dt-ai-msg.is-user{background:linear-gradient(135deg,#FCF5DE 0%,#F2E2B2 100%)!important;color:#181512!important;border:1.5px solid #D9C17D!important;border-top-right-radius:3px!important;}',
            '.dt-ai-msg.is-user .dtcc-meta,.dt-ai-msg.is-bot .dtcc-meta{color:#5E523D!important;}',
            '.dtcc-meta{display:flex;align-items:center;justify-content:flex-end;gap:4px;margin-top:4px;font-size:10px;color:#5E523D;line-height:1;user-select:none;}',
            '.dtcc-ticks{color:#8A681F;}',
            '.dtcc-price-tag{font-weight:800;color:#705114;background:rgba(212,175,55,0.18);padding:0 5px;border-radius:5px;}',
            '.dtcc-inline-link{color:#8A681F;font-weight:700;text-decoration:underline;word-break:break-all;}',
            '.dtcc-list{margin:4px 0 2px;padding-left:18px;}',
            '.dtcc-list li{margin:2.5px 0;}',
            '.dtcc-spacer{height:6px;}',

            /* Typing Indicator */
            '.dtcc-typing{display:inline-flex;align-items:center;gap:4px;padding:6px 4px;}',
            '.dtcc-typing span{width:7px;height:7px;border-radius:50%;background:#B8860B;animation:dtccBounce 1.2s infinite ease-in-out;}',
            '.dtcc-typing span:nth-child(2){animation-delay:.18s;}',
            '.dtcc-typing span:nth-child(3){animation-delay:.36s;}',
            '@keyframes dtccBounce{0%,60%,100%{transform:translateY(0);opacity:.4;}30%{transform:translateY(-5px);opacity:1;}}',

            /* Attachments inside Bubbles */
            '.dtcc-att-img-wrap{position:relative;margin:-2px -5px 6px;border-radius:10px;overflow:hidden;background:#181512;cursor:zoom-in;max-width:270px;}',
            '.dtcc-att-img{display:block;width:100%;max-height:280px;object-fit:cover;}',
            '.dtcc-att-img-badge{position:absolute;bottom:6px;right:6px;background:rgba(24,21,18,0.78);color:#F8D67A;font-size:10px;font-weight:700;padding:2px 8px;border-radius:999px;border:1px solid rgba(212,175,55,0.4);}',
            '.dtcc-pdf-card{display:flex;align-items:center;gap:10px;background:rgba(24,21,18,0.05);border:1px solid rgba(138,104,31,0.22);border-radius:10px;padding:9px 10px;margin-bottom:6px;min-width:210px;max-width:290px;}',
            '.dtcc-pdf-icon{width:40px;height:46px;border-radius:8px;background:linear-gradient(135deg,#DC2626 0%,#991B1B 100%);color:#FFFFFF;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:900;letter-spacing:0.04em;flex-shrink:0;box-shadow:0 2px 6px rgba(220,38,38,0.28);}',
            '.dtcc-pdf-meta{flex:1;min-width:0;}',
            '.dtcc-pdf-name{font-size:12.5px;font-weight:700;color:#181512;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.dtcc-pdf-size{font-size:10.5px;color:#6E624D;margin-top:2px;}',
            '.dtcc-pdf-actions{display:flex;gap:6px;margin-top:6px;}',
            '.dtcc-pdf-btn{font-size:10.5px;font-weight:700;color:#181512;background:#FFFFFF;border:1px solid #D4AF37;border-radius:6px;padding:3px 9px;text-decoration:none;cursor:pointer;}',
            '.dtcc-pdf-btn:hover{background:#181512;color:#F8D67A;}',

            /* Sliding Product Carousel */
            '.dtcc-carousel-wrap{position:relative;width:100%;max-width:100%;margin-top:8px;}',
            '.dtcc-carousel-head{display:flex;align-items:center;justify-content:space-between;margin:0 0 6px 2px;}',
            '.dtcc-carousel-label{font-size:11px;font-weight:800;color:#705114;text-transform:uppercase;letter-spacing:0.05em;}',
            '.dtcc-carousel-nav{display:flex;gap:5px;}',
            '.dtcc-scroll-btn{width:26px;height:26px;border-radius:50%;border:1px solid #D4AF37;background:#FFFFFF;color:#705114;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;font-weight:800;box-shadow:0 2px 6px rgba(24,21,18,0.08);}',
            '.dtcc-scroll-btn:hover{background:#181512;color:#F8D67A;}',
            '@media(max-width:640px){.dtcc-carousel-nav{display:none;}}',
            '.dtcc-carousel{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;padding:2px 2px 8px;scrollbar-width:thin;scrollbar-color:#CBB57C transparent;}',
            '.dtcc-prod-card{flex:0 0 182px;scroll-snap-align:start;background:#FFFFFF;border:1px solid #E5DAC0;border-radius:14px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 4px 14px rgba(24,21,18,0.09);transition:transform .18s ease,box-shadow .18s ease;text-decoration:none;color:#181512;}',
            '.dtcc-prod-card:hover{transform:translateY(-2px);box-shadow:0 8px 22px rgba(24,21,18,0.16);border-color:#D4AF37;}',
            '.dtcc-prod-img-wrap{position:relative;width:100%;aspect-ratio:4/5;background:#F3ECE0;overflow:hidden;display:block;}',
            '.dtcc-prod-img{width:100%;height:100%;object-fit:cover;object-position:top center;display:block;}',
            '.dtcc-prod-badge{position:absolute;top:7px;left:7px;font-size:9.5px;font-weight:800;padding:2px 7px;border-radius:999px;background:rgba(24,21,18,0.88);color:#F8D67A;border:1px solid rgba(212,175,55,0.4);}',
            '.dtcc-prod-badge.is-low{background:rgba(180,83,9,0.94);color:#FFF;border-color:transparent;}',
            '.dtcc-prod-badge.is-out{background:rgba(185,28,28,0.92);color:#FFF;border-color:transparent;}',
            '.dtcc-prod-body{padding:9px 10px 10px;display:flex;flex-direction:column;gap:4px;flex:1;}',
            '.dtcc-prod-title{font-size:12.5px;font-weight:700;color:#181512;line-height:1.28;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:32px;}',
            '.dtcc-prod-sku{font-size:10.5px;color:#6E624D;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.dtcc-prod-price{font-size:15px;font-weight:900;color:#705114;margin-top:2px;}',
            '.dtcc-prod-actions{display:flex;gap:5px;margin-top:auto;padding-top:6px;}',
            '.dtcc-prod-view{flex:1;height:30px;border-radius:8px;background:linear-gradient(135deg,#181512 0%,#2E251A 100%);border:1px solid #B8860B;color:#F8D67A!important;font-size:11px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;cursor:pointer;}',
            '.dtcc-prod-wa{width:30px;height:30px;border-radius:8px;background:#E7F8F0;border:1px solid #86EFAC;color:#15803D!important;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;flex-shrink:0;}',

            /* Handoff Buttons */
            '.dtcc-handoff-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}',
            '.dtcc-inline-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}',
            '.dtcc-inline-chip{background:#FFFDF7;color:#181512;border:1px solid #D4AF37;border-radius:999px;padding:5px 11px;font-size:11.5px;font-weight:700;cursor:pointer;transition:all .16s ease;}',
            '.dtcc-inline-chip:hover{background:#D4AF37;color:#181512;}',
            '.dt-ai-handoff-link,.dt-ai-handoff-btn{display:inline-flex;align-items:center;gap:5px;padding:7px 12px;border-radius:999px;font-size:11.5px;font-weight:800;text-decoration:none;cursor:pointer;transition:transform .15s ease;}',
            '.dt-ai-handoff-link{background:#15803D;border:1px solid #166534;color:#FFFFFF!important;}',
            '.dt-ai-handoff-btn{background:#FAF5E8;border:1.5px solid #B8860B;color:#705114;}',

            /* Quick Reply Chips */
            '.dt-ai-quick{flex-shrink:0;display:flex;gap:7px;padding:8px 12px;overflow-x:auto;background:#FFFFFF;border-top:1px solid #EAE2CE;scrollbar-width:none;}',
            '.dt-ai-quick::-webkit-scrollbar{display:none;}',
            '.dt-ai-quick button{flex:0 0 auto;border:1px solid #DFC98A;background:#FAF5E8;color:#5A4210;border-radius:999px;padding:6px 12px;font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap;transition:all .15s ease;}',
            '.dt-ai-quick button:hover{background:#181512;color:#F8D67A;border-color:#181512;}',

            /* Staging Attachment Bar */
            '.dtcc-stage{display:none;align-items:center;gap:10px;padding:8px 12px;background:#F2EAD8;border-top:1px solid #DFC98A;flex-shrink:0;}',
            '.dtcc-stage.is-visible{display:flex;}',
            '.dtcc-stage-thumb{width:44px;height:44px;border-radius:8px;object-fit:cover;border:1px solid #B8860B;background:#FFFFFF;flex-shrink:0;}',
            '.dtcc-stage-pdf{width:44px;height:44px;border-radius:8px;background:#DC2626;color:#fff;font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center;flex-shrink:0;}',
            '.dtcc-stage-info{flex:1;min-width:0;}',
            '.dtcc-stage-name{font-size:12px;font-weight:700;color:#181512;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.dtcc-stage-sub{font-size:10.5px;color:#6E624D;}',
            '.dtcc-stage-rm{width:28px;height:28px;border-radius:50%;border:none;background:#181512;color:#F8D67A;font-size:16px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;}',

            /* Composer */
            '.dtcc-composer{flex-shrink:0;display:flex;align-items:flex-end;gap:8px;padding:8px 10px calc(10px + env(safe-area-inset-bottom,0px));background:#F3ECE0;border-top:1px solid #E5DAC0;}',
            '.dtcc-pill{flex:1;display:flex;align-items:flex-end;gap:3px;background:#FFFFFF;border:1.5px solid #DFD2B2;border-radius:24px;padding:4px 6px 4px 8px;min-height:46px;box-sizing:border-box;transition:border-color .15s ease;}',
            '.dtcc-pill:focus-within{border-color:#B8860B;box-shadow:0 0 0 3px rgba(212,175,55,0.16);}',
            '.dtcc-tool-btn{width:35px;height:35px;border-radius:50%;border:none;background:transparent;color:#705114;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;}',
            '.dtcc-tool-btn:hover{background:#FAF5E8;color:#181512;}',
            '.dtcc-textarea{flex:1;border:none!important;outline:none!important;background:transparent!important;resize:none;font-family:inherit;font-size:14.5px;line-height:1.38;color:#181512;padding:7px 4px;max-height:110px;min-height:34px;box-sizing:border-box;box-shadow:none!important;}',
            '.dtcc-textarea::placeholder{color:#8C7F66;}',
            '.dtcc-send-fab{width:46px;height:46px;border-radius:50%;border:1px solid #8A681F;background:linear-gradient(135deg,#B8860B 0%,#D4AF37 52%,#E6CA65 100%);color:#14110F;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;box-shadow:0 4px 14px rgba(184,134,11,0.38),inset 0 1px 0 rgba(255,255,255,0.5);transition:transform .16s ease;}',
            '.dtcc-send-fab:hover{transform:scale(1.06);}',
            '.dtcc-send-fab:disabled{opacity:.55;cursor:not-allowed;transform:none;}',

            /* Secondary Tab Content Bodies (Catalog, FAQ, Track Order) */
            '.dtcc-body-scroll{flex:1;overflow-y:auto;padding:14px;background:#F7F2E7;min-height:0;}',
            '.dtcc-search{width:100%;height:42px;border-radius:12px;border:1.5px solid #DFD2B2;background:#FFFFFF;padding:0 14px;font-size:13.5px;color:#181512;box-sizing:border-box;outline:none;margin-bottom:10px;}',
            '.dtcc-search:focus{border-color:#B8860B;}',
            '.dtcc-cat-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;}',
            '@media(max-width:480px){.dtcc-cat-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}}',
            '.dtcc-cat-grid .dtcc-prod-card{flex:none;width:100%;}',
            '.dtcc-faq-card{background:#FFFFFF;border:1px solid #E5DAC0;border-radius:12px;padding:12px 14px;margin-bottom:9px;box-shadow:0 2px 6px rgba(24,21,18,0.05);}',
            '.dtcc-faq-title{font-size:13.5px;font-weight:800;color:#181512;margin:0 0 4px;}',
            '.dtcc-faq-cat{display:inline-block;font-size:9.5px;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;color:#705114;background:#FAF5E8;border:1px solid #DFC98A;padding:1px 7px;border-radius:999px;margin-bottom:6px;}',
            '.dtcc-faq-body{font-size:12.5px;line-height:1.5;color:#3F372C;white-space:pre-line;}',
            '.dtcc-order-card{background:#FFFFFF;border:1px solid #E5DAC0;border-radius:14px;padding:14px;margin-bottom:10px;box-shadow:0 3px 10px rgba(24,21,18,0.06);}',
            '.dtcc-btn-gold{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:40px;padding:0 16px;border-radius:10px;background:linear-gradient(135deg,#B8860B 0%,#D4AF37 55%,#E6CA65 100%);border:1px solid #8A681F;color:#14110F;font-weight:800;font-size:13px;cursor:pointer;text-decoration:none;}',
            '.dtcc-empty{text-align:center;padding:30px 16px;color:#6E624D;font-size:13px;}',

            /* Drag Overlay */
            '.dtcc-drop-overlay{display:none;position:absolute;inset:0;z-index:20;background:rgba(24,21,18,0.9);color:#F8D67A;flex-direction:column;align-items:center;justify-content:center;gap:10px;border:3px dashed #D4AF37;margin:10px;border-radius:16px;pointer-events:none;font-size:16px;font-weight:800;}',
            '.dt-ai-drawer.is-dragover .dtcc-drop-overlay{display:flex;}',

            /* Full-Screen Image Lightbox */
            '.dtcc-lang-bar{flex-shrink:0;display:flex;align-items:center;gap:6px;padding:6px 10px;background:#201A14;border-bottom:1px solid rgba(212,175,55,0.2);overflow-x:auto;scrollbar-width:none;}',
            '.dtcc-lang-bar::-webkit-scrollbar{display:none;}',
            '.dtcc-lang-select{height:28px;border-radius:999px;border:1px solid rgba(212,175,55,0.5);background:#14110F;color:#F8D67A;font-size:11px;font-weight:700;padding:0 10px;outline:none;cursor:pointer;}',
            '.dtcc-voice-toggle{height:28px;border-radius:999px;border:1px solid rgba(212,175,55,0.38);background:transparent;color:#DFD2B2;font-size:11px;font-weight:700;padding:0 10px;cursor:pointer;display:inline-flex;align-items:center;gap:4px;white-space:nowrap;}',
            '.dtcc-voice-toggle.is-on{background:rgba(212,175,55,0.22);border-color:#D4AF37;color:#F8D67A;}',
            '.dtcc-tool-btn.is-recording{background:#DC2626!important;color:#FFFFFF!important;animation:dtccPulseMic 1s infinite ease-in-out;}',
            '@keyframes dtccPulseMic{0%,100%{box-shadow:0 0 0 0 rgba(220,38,38,0.55);}50%{box-shadow:0 0 0 8px rgba(220,38,38,0);}}',
            '.dtcc-speak-btn{border:none;background:rgba(184,134,11,0.12);color:#705114;border-radius:999px;padding:2px 7px;font-size:10px;font-weight:700;cursor:pointer;margin-right:auto;display:inline-flex;align-items:center;gap:3px;}',
            '.dtcc-speak-btn:hover{background:#181512;color:#F8D67A;}',
            '.dtcc-lightbox{position:fixed;inset:0;z-index:10000020!important;background:rgba(0,0,0,0.94);display:none;flex-direction:column;align-items:center;justify-content:center;padding:20px;}',
            '.dtcc-lightbox.is-open{display:flex;}',
            '.dtcc-lightbox img{max-width:95vw;max-height:82vh;object-fit:contain;border-radius:10px;box-shadow:0 12px 48px rgba(0,0,0,0.65);}',
            '.dtcc-lb-bar{position:absolute;top:calc(14px + env(safe-area-inset-top,0px));right:16px;display:flex;gap:10px;}',
            '.dtcc-lb-btn{height:38px;padding:0 14px;border-radius:999px;border:1px solid rgba(212,175,55,0.5);background:rgba(24,21,18,0.85);color:#F8D67A;font-size:12.5px;font-weight:700;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;gap:6px;}',
        ].join('\n');
        document.head.appendChild(st);
    }

    function syncViewport() {
        var drawer = document.getElementById('dtAiHelpDrawer');
        if (!drawer) return;
        if (window.visualViewport) {
            var vv = window.visualViewport;
            drawer.style.setProperty('--dtcc-vh', Math.round(vv.height) + 'px');
            drawer.style.setProperty('--dtcc-top', Math.round(vv.offsetTop) + 'px');
        } else {
            drawer.style.setProperty('--dtcc-vh', window.innerHeight + 'px');
            drawer.style.setProperty('--dtcc-top', '0px');
        }
    }

    function ensureBackdrop() {
        var bd = document.getElementById(BACKDROP_ID);
        if (!bd) {
            bd = document.createElement('div');
            bd.id = BACKDROP_ID;
            bd.className = 'dtcc-backdrop';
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
            lb.className = 'dtcc-lightbox';
            lb.innerHTML =
                '<div class="dtcc-lb-bar">' +
                '<a id="dtccLbDownload" class="dtcc-lb-btn" download>Download</a>' +
                '<button type="button" class="dtcc-lb-btn" id="dtccLbClose" aria-label="Close Preview">&times; Close</button>' +
                '</div>' +
                '<img id="dtccLbImg" src="" alt="Preview">';
            lb.addEventListener('click', function (ev) {
                if (ev.target === lb) closeLightbox();
            });
            lb.querySelector('#dtccLbClose').addEventListener('click', closeLightbox);
            document.body.appendChild(lb);
        }
        return lb;
    }

    function openLightbox(src, name) {
        var lb = ensureLightbox();
        var img = lb.querySelector('#dtccLbImg');
        var dl = lb.querySelector('#dtccLbDownload');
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
        var sub = document.getElementById('dtccStatusSub');
        var existing = document.getElementById('dtccTypingRow');
        if (sub) {
            sub.textContent = active
                ? 'typing...'
                : 'AI Concierge • ' + ((window.DT_BRAND && window.DT_BRAND.name) || "DT Brand's");
            sub.classList.toggle('is-typing', active);
        }
        var box = document.getElementById('dtAiHelpMessages');
        if (active && box && !existing) {
            var row = document.createElement('div');
            row.id = 'dtccTypingRow';
            row.className = 'dtcc-row is-bot';
            row.innerHTML =
                '<div class="dt-ai-msg is-bot"><div class="dtcc-typing"><span></span><span></span><span></span></div></div>';
            box.appendChild(row);
            box.scrollTop = box.scrollHeight;
        } else if (!active && existing) {
            existing.remove();
        }
    }

    function appendMessageRow(html, kind, extraClass) {
        var box = document.getElementById('dtAiHelpMessages');
        if (!box) return null;
        var row = document.createElement('div');
        row.className = 'dtcc-row ' + (kind === 'user' ? 'is-user' : 'is-bot') + (extraClass ? ' ' + extraClass : '');
        row.innerHTML = html;
        box.appendChild(row);
        box.scrollTop = box.scrollHeight;
        return row;
    }

    function appendWelcome() {
        var box = document.getElementById('dtAiHelpMessages');
        if (!box) return;
        box.innerHTML =
            '<div class="dtcc-date-pill">Today</div>' +
            '<div class="dtcc-enc-note">Official ' +
            String((window.DT_BRAND && window.DT_BRAND.name) || "DT Brand's")
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;') +
            ' Concierge • Live catalogue prices, verified policies &amp; order tracking.</div>';
        appendMessageRow(
            '<div class="dt-ai-msg is-bot">' +
                "<div><strong>Namaste!</strong> Welcome to <strong>DT Brand's</strong> ✨</div>" +
                '<div style="margin-top:4px;">Ask me anything or switch tabs above for <strong>Catalog</strong>, <strong>FAQ</strong> &amp; <strong>Order Tracking</strong>:</div>' +
                '<ul class="dtcc-list">' +
                '<li>"Silk saree under ₹5000"</li>' +
                '<li>"Banarasi bridal collection dikhao"</li>' +
                '<li>Attach a <strong>Photo or PDF</strong> for instant enquiry</li>' +
                '<li>B2B Wholesale / Reseller KYC &amp; Shipping rules</li>' +
                '</ul>' +
                '<div class="dtcc-meta"><span>' +
                esc(formatTimeNow()) +
                '</span></div>' +
                '</div>',
            'bot'
        );
    }

    function renderAttachmentHtml(att) {
        if (!att) return '';
        if (att.kind === 'video' && att.objectUrl) {
            return (
                '<div class="dtcc-att-vid-wrap">' +
                '<video src="' +
                esc(att.objectUrl) +
                '" controls playsinline preload="metadata" style="width:100%;max-height:240px;border-radius:10px;background:#000;display:block;"></video>' +
                '<div class="dtcc-pdf-actions" style="margin-top:5px;">' +
                '<a class="dtcc-pdf-btn" href="' +
                esc(att.objectUrl) +
                '" download="' +
                esc(att.name || 'video.mp4') +
                '">Download Video</a>' +
                '</div>' +
                '</div>'
            );
        }
        if (att.kind === 'image' && att.objectUrl) {
            return (
                '<div class="dtcc-att-img-box">' +
                '<div class="dtcc-att-img-wrap" data-lb-src="' +
                esc(att.objectUrl) +
                '" data-lb-name="' +
                esc(att.name) +
                '">' +
                '<img src="' +
                esc(att.objectUrl) +
                '" alt="' +
                esc(att.name) +
                '" class="dtcc-att-img">' +
                '<span class="dtcc-att-img-badge">Tap to view</span>' +
                '</div>' +
                '<div class="dtcc-pdf-actions" style="margin-top:4px;">' +
                '<a class="dtcc-pdf-btn" href="' +
                esc(att.objectUrl) +
                '" download="' +
                esc(att.name || 'photo.jpg') +
                '">Download Photo</a>' +
                '</div>' +
                '</div>'
            );
        }
        if (att.name) {
            return (
                '<div class="dtcc-pdf-card">' +
                '<div class="dtcc-pdf-icon">' +
                (att.kind === 'pdf' ? 'PDF' : att.kind === 'image' ? 'IMG' : 'DOC') +
                '</div>' +
                '<div class="dtcc-pdf-meta">' +
                '<div class="dtcc-pdf-name" title="' +
                esc(att.name) +
                '">' +
                esc(att.name) +
                '</div>' +
                '<div class="dtcc-pdf-size">' +
                esc((att.kind || 'file').toUpperCase()) +
                (att.sizeLabel ? ' • ' + esc(att.sizeLabel) : '') +
                '</div>' +
                (att.objectUrl
                    ? '<div class="dtcc-pdf-actions">' +
                      '<a class="dtcc-pdf-btn" href="' +
                      esc(att.objectUrl) +
                      '" target="_blank" rel="noopener">Open</a>' +
                      '<a class="dtcc-pdf-btn" href="' +
                      esc(att.objectUrl) +
                      '" download="' +
                      esc(att.name) +
                      '">Download</a>' +
                      '</div>'
                    : '') +
                '</div>' +
                '</div>'
            );
        }
        return '';
    }

    function renderProductCardHtml(p, withAskAi) {
        var img = safeUrl(p.image || p.thumbnail || '/assets/images/product1.png', '/assets/images/product1.png');
        var url = safeUrl(p.url || '/product.php?id=' + (p.id || ''), '/shop.php');
        var title = p.title || p.name || 'DT Brand Saree';
        var sku = p.sku || '';
        var price = Number(p.effective_price || p.price || 0);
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
            '<div class="dtcc-prod-card">' +
            '<a href="' +
            esc(url) +
            '" class="dtcc-prod-img-wrap">' +
            '<img src="' +
            esc(img) +
            '" alt="' +
            esc(title) +
            '" class="dtcc-prod-img" loading="lazy" onerror="this.src=\'/assets/images/product1.png\'">' +
            '<span class="dtcc-prod-badge' +
            badgeCls +
            '">' +
            esc(badgeTxt) +
            '</span>' +
            '</a>' +
            '<div class="dtcc-prod-body">' +
            '<div class="dtcc-prod-title">' +
            esc(title) +
            '</div>' +
            '<div class="dtcc-prod-sku">' +
            esc([sku, p.fabric || p.category_name || p.category].filter(Boolean).join(' • ')) +
            '</div>' +
            '<div class="dtcc-prod-price">&#8377;' +
            price.toLocaleString('en-IN') +
            '</div>' +
            '<div class="dtcc-prod-actions">' +
            (withAskAi
                ? '<button type="button" class="dtcc-prod-view" data-ask-prod="' +
                  esc('Tell me about ' + title + (sku ? ' (' + sku + ')' : '')) +
                  '">Ask AI</button>'
                : '<a href="' + esc(url) + '" class="dtcc-prod-view">View Item</a>') +
            '<a href="' +
            esc(waUrl) +
            '" target="_blank" rel="noopener noreferrer" class="dtcc-prod-wa" title="WhatsApp" aria-label="Enquire on WhatsApp">' +
            SVG_WA_LOGO +
            '</a>' +
            '</div>' +
            '</div>' +
            '</div>'
        );
    }

    function renderProductCarousel(products) {
        var cid = 'dtccCar_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
        return (
            '<div class="dtcc-carousel-wrap">' +
            '<div class="dtcc-carousel-head">' +
            '<span class="dtcc-carousel-label">Live Matches (' +
            products.length +
            ')</span>' +
            '<div class="dtcc-carousel-nav">' +
            '<button type="button" class="dtcc-scroll-btn" data-car-prev="' +
            cid +
            '" aria-label="Previous">&lsaquo;</button>' +
            '<button type="button" class="dtcc-scroll-btn" data-car-next="' +
            cid +
            '" aria-label="Next">&rsaquo;</button>' +
            '</div>' +
            '</div>' +
            '<div class="dtcc-carousel" id="' +
            cid +
            '">' +
            products
                .map(function (p) {
                    return renderProductCardHtml(p, false);
                })
                .join('') +
            '</div>' +
            '</div>'
        );
    }

    async function loadPersistedHistory() {
        if (_historyLoaded) return;
        _historyLoaded = true;
        try {
            var res = await fetch('/api/ai.php?action=chat_history', { credentials: 'same-origin', cache: 'no-store' });
            if (!res.ok) return;
            var data = await res.json().catch(function () {
                return null;
            });
            if (!data || !data.success || !Array.isArray(data.messages) || data.messages.length === 0) return;
            var box = document.getElementById('dtAiHelpMessages');
            if (!box) return;
            box.innerHTML =
                '<div class="dtcc-date-pill">Saved Conversation</div>' +
                '<div class="dtcc-enc-note">Your recent DT Brand\'s Concierge history synced from the live database.</div>';
            data.messages.forEach(function (m) {
                var t = formatTimeNow(m.created_at);
                if (m.sender === 'user') {
                    var att = m.attachment_name
                        ? { name: m.attachment_name, kind: m.attachment_type || 'file', objectUrl: '' }
                        : null;
                    appendMessageRow(
                        '<div class="dt-ai-msg is-user">' +
                            renderAttachmentHtml(att) +
                            '<div>' +
                            formatRichText(m.body || '') +
                            '</div><div class="dtcc-meta"><span>' +
                            esc(t) +
                            '</span>' +
                            SVG_CHECK_DOUBLE +
                            '</div></div>',
                        'user'
                    );
                } else {
                    var bHtml =
                        '<div class="dt-ai-msg is-bot"><div>' +
                        formatRichText(m.body || '') +
                        '</div><div class="dtcc-meta"><span>' +
                        esc(t) +
                        '</span></div></div>';
                    var hasProds = Array.isArray(m.products) && m.products.length > 0;
                    if (hasProds) bHtml += renderProductCarousel(m.products);
                    appendMessageRow(bHtml, 'bot', hasProds ? 'is-wide' : '');
                }
            });
        } catch {
            /* keep welcome message */
        }
    }

    async function loadCatalogTab(filterText) {
        var grid = document.getElementById('dtccCatGrid');
        if (!grid) return;
        if (!_catalogCache) {
            grid.innerHTML =
                '<div class="dtcc-empty" style="grid-column:1/-1;">Loading live DT Brand\'s catalogue...</div>';
            try {
                var res = await fetch('/api/products.php?limit=24', { credentials: 'same-origin', cache: 'no-store' });
                var data = await res.json().catch(function () {
                    return null;
                });
                _catalogCache = data && Array.isArray(data.products) ? data.products : [];
            } catch {
                _catalogCache = [];
            }
        }
        var q = String(filterText || '')
            .trim()
            .toLowerCase();
        var list = _catalogCache.filter(function (p) {
            if (!q) return true;
            var hay = [p.title, p.name, p.sku, p.category, p.category_name, p.fabric, p.weave].join(' ').toLowerCase();
            return hay.indexOf(q) !== -1;
        });
        if (list.length === 0) {
            grid.innerHTML =
                '<div class="dtcc-empty" style="grid-column:1/-1;">No matching products found. Try another fabric or keyword.</div>';
            return;
        }
        grid.innerHTML = list
            .map(function (p) {
                return renderProductCardHtml(p, true);
            })
            .join('');
    }

    async function loadFaqTab() {
        var wrap = document.getElementById('dtccFaqList');
        if (!wrap) return;
        if (!_faqCache) {
            wrap.innerHTML = '<div class="dtcc-empty">Loading verified DT Brand\'s policies &amp; FAQs...</div>';
            try {
                var res = await fetch('/api/ai.php?action=knowledge_public', {
                    credentials: 'same-origin',
                    cache: 'no-store',
                });
                var data = await res.json().catch(function () {
                    return null;
                });
                _faqCache = data && Array.isArray(data.docs) ? data.docs : [];
            } catch {
                _faqCache = [];
            }
        }
        if (_faqCache.length === 0) {
            wrap.innerHTML =
                '<div class="dtcc-faq-card"><div class="dtcc-faq-cat">Shipping</div><div class="dtcc-faq-title">Direct Surat Mill Dispatch</div><div class="dtcc-faq-body">All orders ship directly from Surat with live courier tracking. Ask our AI Concierge or message WhatsApp (+91 70463 63528) for exact dispatch ETAs.</div></div>' +
                '<div class="dtcc-faq-card"><div class="dtcc-faq-cat">B2B Trade</div><div class="dtcc-faq-title">Wholesale, Retailer &amp; Reseller KYC</div><div class="dtcc-faq-body">Create an account to unlock your personal boutique link. Trade roles enter admin KYC review for Full Set &amp; wholesale pricing.</div></div>';
            return;
        }
        wrap.innerHTML = _faqCache
            .map(function (d) {
                return (
                    '<div class="dtcc-faq-card">' +
                    '<span class="dtcc-faq-cat">' +
                    esc(d.category || 'FAQ') +
                    '</span>' +
                    '<div class="dtcc-faq-title">' +
                    esc(d.title || '') +
                    '</div>' +
                    '<div class="dtcc-faq-body">' +
                    esc(d.content || '') +
                    '</div>' +
                    '<button type="button" class="dt-ai-handoff-btn" style="margin-top:8px;" data-ask-faq="' +
                    esc(d.title || '') +
                    '">Ask AI about this</button>' +
                    '</div>'
                );
            })
            .join('');
    }

    async function loadOrdersTab(orderNo, phone) {
        var box = document.getElementById('dtccOrderResults');
        if (!box) return;
        box.innerHTML = '<div class="dtcc-empty">Checking live order database...</div>';
        try {
            var url =
                orderNo && phone
                    ? '/api/orders.php?order_number=' +
                      encodeURIComponent(orderNo) +
                      '&phone=' +
                      encodeURIComponent(phone)
                    : '/api/orders.php?action=my_orders';
            var res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
            var data = await res.json().catch(function () {
                return null;
            });
            if (res.status === 401) {
                box.innerHTML =
                    '<div class="dtcc-order-card"><div style="font-weight:800;color:#181512;margin-bottom:4px;">Sign in or use Order # + Phone</div><div style="font-size:12.5px;color:#6E624D;margin-bottom:10px;">Enter your Order Number and registered 10-digit WhatsApp number above, or sign in to see all your orders automatically.</div><a href="/account.php" class="dtcc-btn-gold">Sign In to Account</a></div>';
                return;
            }
            var orders = data && Array.isArray(data.orders) ? data.orders : data && data.order ? [data.order] : [];
            if (!res.ok || orders.length === 0) {
                box.innerHTML =
                    '<div class="dtcc-empty">' +
                    esc(
                        (data && data.message) || 'No matching order found. Please check your Order Number and Phone.'
                    ) +
                    '</div>';
                return;
            }
            box.innerHTML = orders
                .map(function (o) {
                    var no = o.order_number || '#' + (o.id || '');
                    var st = String(o.fulfillment_status || o.order_status || 'processing').toUpperCase();
                    var pay = String(o.payment_status || 'pending').toUpperCase();
                    var tot = Number(o.total_amount || 0).toLocaleString('en-IN');
                    return (
                        '<div class="dtcc-order-card">' +
                        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">' +
                        '<strong style="font-size:14px;color:#181512;">' +
                        esc(no) +
                        '</strong>' +
                        '<span style="font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:999px;background:#FAF5E8;border:1px solid #D4AF37;color:#705114;">' +
                        esc(st) +
                        '</span>' +
                        '</div>' +
                        '<div style="font-size:12.5px;color:#4B4235;">Payment: <strong>' +
                        esc(pay) +
                        '</strong> &bull; Total: <strong>&#8377;' +
                        esc(tot) +
                        '</strong></div>' +
                        (o.tracking_number
                            ? '<div style="font-size:12px;color:#705114;margin-top:4px;">Courier: ' +
                              esc(o.courier_name || '') +
                              ' &bull; AWB: <strong>' +
                              esc(o.tracking_number) +
                              '</strong></div>'
                            : '') +
                        '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">' +
                        '<button type="button" class="dt-ai-handoff-btn" data-ask-order="' +
                        esc('Track order ' + no) +
                        '">Ask AI Status</button>' +
                        '<a class="dt-ai-handoff-link" href="https://api.whatsapp.com/send?phone=' +
                        WA_OFFICIAL_NUMBER +
                        '&text=' +
                        encodeURIComponent("Namaste DT Brand's, I need help with Order " + no) +
                        '" target="_blank" rel="noopener">WhatsApp Help</a>' +
                        '</div>' +
                        '</div>'
                    );
                })
                .join('');
        } catch {
            box.innerHTML = '<div class="dtcc-empty">Network error loading orders. Please retry.</div>';
        }
    }

    function switchTab(tab) {
        _activeTab = tab || 'chat';
        var drawer = document.getElementById('dtAiHelpDrawer');
        if (!drawer) return;
        drawer.querySelectorAll('.dtcc-tab').forEach(function (b) {
            b.classList.toggle('is-active', b.getAttribute('data-tab') === _activeTab);
        });
        drawer.querySelectorAll('.dtcc-panel').forEach(function (p) {
            p.classList.toggle('is-active', p.getAttribute('data-panel') === _activeTab);
        });
        if (_activeTab === 'catalog') loadCatalogTab(document.getElementById('dtccCatSearch')?.value || '');
        if (_activeTab === 'faq') loadFaqTab();
        if (_activeTab === 'orders') loadOrdersTab('', '');
    }

    function clearPendingFile() {
        _pendingFile = null;
        var stage = document.getElementById('dtccStageBar');
        if (stage) {
            stage.classList.remove('is-visible');
            stage.innerHTML = '';
        }
        var fi = document.getElementById('dtccFileInput');
        if (fi) fi.value = '';
        var ci = document.getElementById('dtccCameraInput');
        if (ci) ci.value = '';
    }

    function stageFile(file) {
        if (!file) return;
        var mime = String(file.type || '').toLowerCase();
        var name = String(file.name || 'attachment');
        var kind =
            mime.indexOf('image/') === 0
                ? 'image'
                : mime.indexOf('video/') === 0 || /\.(mp4|mov|webm|m4v|3gp)$/i.test(name)
                  ? 'video'
                  : mime === 'application/pdf' || /\.pdf$/i.test(name)
                    ? 'pdf'
                    : 'doc';
        var objectUrl = URL.createObjectURL(file);
        _pendingFile = {
            file: file,
            kind: kind,
            objectUrl: objectUrl,
            name: name,
            sizeLabel: formatBytes(file.size),
        };
        var stage = document.getElementById('dtccStageBar');
        if (stage) {
            stage.innerHTML =
                (kind === 'image'
                    ? '<img src="' + esc(objectUrl) + '" class="dtcc-stage-thumb" alt="Selected photo">'
                    : kind === 'video'
                      ? '<div class="dtcc-stage-pdf" style="background:#181512;color:#F5D061;">VID</div>'
                      : '<div class="dtcc-stage-pdf">' + (kind === 'pdf' ? 'PDF' : 'DOC') + '</div>') +
                '<div class="dtcc-stage-info">' +
                '<div class="dtcc-stage-name">' +
                esc(name) +
                '</div>' +
                '<div class="dtcc-stage-sub">' +
                esc(kind.toUpperCase()) +
                ' • ' +
                esc(_pendingFile.sizeLabel) +
                ' — Add a caption or tap Send</div>' +
                '</div>' +
                '<button type="button" class="dtcc-stage-rm" id="dtccStageRemove" aria-label="Remove attachment">&times;</button>';
            stage.classList.add('is-visible');
            var rm = stage.querySelector('#dtccStageRemove');
            if (rm) rm.addEventListener('click', clearPendingFile);
        }
        switchTab('chat');
        var inp = document.getElementById('dtAiHelpInput');
        if (inp) inp.focus();
    }

    function autoGrowTextarea(el) {
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = Math.min(el.scrollHeight, 110) + 'px';
    }

    function buildDrawerShell() {
        var drawer = document.getElementById('dtAiHelpDrawer');
        if (!drawer || drawer.dataset.dtConciergeVer === '4') return drawer;
        drawer.dataset.dtConciergeVer = '4';
        drawer.setAttribute('aria-modal', 'true');

        ensureBackdrop();
        ensureLightbox();

        drawer.innerHTML =
            '<div class="dtcc-drop-overlay">' +
            '<svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>' +
            "<span>Drop Photo or PDF to share with DT Brand's</span>" +
            '</div>' +
            /* Branded DT Brand's Obsidian & Gold Header */
            '<div class="dtcc-head">' +
            '<div class="dtcc-head-left">' +
            '<button type="button" class="dtcc-icon-btn" id="dtccBackBtn" aria-label="Close">' +
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>' +
            '</button>' +
            '<div class="dtcc-crest-wrap">' +
            '<span class="dtcc-crest-ring" aria-hidden="true"></span>' +
            '<div class="dtcc-crest" aria-label="DT AI Assistant">' +
            '<svg class="dtcc-crest-svg" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
            '<defs><linearGradient id="dtAiGoldGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FFF2B2"/><stop offset="45%" stop-color="#D4AF37"/><stop offset="78%" stop-color="#E5E7EB"/><stop offset="100%" stop-color="#9CA3AF"/></linearGradient></defs>' +
            '<path d="M20 3.5L22.2 9.6L28 11.6L22.2 13.6L20 19.7L17.8 13.6L12 11.6L17.8 9.6L20 3.5Z" fill="url(#dtAiGoldGrad)"/>' +
            '<path d="M31.5 14.5L32.5 17.2L35.2 18.2L32.5 19.2L31.5 22L30.5 19.2L27.8 18.2L30.5 17.2L31.5 14.5Z" fill="#E5E7EB"/>' +
            '<text x="20" y="31.5" text-anchor="middle" font-family="Inter,Plus Jakarta Sans,sans-serif" font-size="12.5" font-weight="900" letter-spacing="0.4" fill="url(#dtAiGoldGrad)">AI</text>' +
            '<text x="20" y="37.2" text-anchor="middle" font-family="Inter,Plus Jakarta Sans,sans-serif" font-size="4.3" font-weight="800" letter-spacing="0.5" fill="#E5E7EB">ASSISTANT</text>' +
            '</svg>' +
            '</div>' +
            '<span class="dtcc-online-dot"></span>' +
            '</div>' +
            '<div class="dtcc-title-col">' +
            '<div class="dtcc-title"><span class="dtcc-title-gold">AI Assistant</span><svg class="dtcc-verified" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.4 2.1 3.1-.3 1 3 2.8 1.5-.8 3.1.8 3.1-2.8 1.5-1 3-3.1-.3L12 22l-2.4-2.1-3.1.3-1-3-2.8-1.5.8-3.1-.8-3.1 2.8-1.5 1-3 3.1.3L12 2zm-1.1 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.8-1.8-1.4 1.4 3.2 3.2z"/></svg></div>' +
            '<div class="dtcc-sub" id="dtccStatusSub">online • DT Brand\'s Surat</div>' +
            '</div>' +
            '</div>' +
            '<div class="dtcc-head-actions">' +
            '<a class="dtcc-icon-btn is-wa" href="https://api.whatsapp.com/send?phone=' +
            WA_OFFICIAL_NUMBER +
            '&text=Namaste%20DT%20Brand\'s%2C%20I%20need%20help" target="_blank" rel="noopener noreferrer" title="Official WhatsApp" aria-label="Official WhatsApp">' +
            SVG_WA_LOGO +
            '</a>' +
            '<button type="button" class="dtcc-icon-btn dtcc-expand-btn" id="dtccExpandBtn" title="Fullscreen" aria-label="Toggle Fullscreen">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>' +
            '</button>' +
            '<button type="button" class="dtcc-icon-btn" id="dtccClearBtn" title="Clear Chat" aria-label="Clear Chat">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14H6L5 6m5 0V4h4v2"></path></svg>' +
            '</button>' +
            '<button type="button" class="dtcc-icon-btn" id="dtccCloseBtn" title="Close" aria-label="Close Concierge">' +
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>' +
            '</button>' +
            '</div>' +
            '</div>' +
            /* Live Navigation Tabs */
            '<div class="dtcc-tabs" role="tablist">' +
            '<button type="button" class="dtcc-tab is-active" data-tab="chat" role="tab">AI Chat</button>' +
            '<button type="button" class="dtcc-tab" data-tab="catalog" role="tab">Catalog</button>' +
            '<button type="button" class="dtcc-tab" data-tab="faq" role="tab">FAQ</button>' +
            '<button type="button" class="dtcc-tab" data-tab="orders" role="tab">Orders</button>' +
            '</div>' +
            /* Indian Language & Natural Voice Bar */
            '<div class="dtcc-lang-bar">' +
            '<span style="font-size:10.5px;font-weight:700;color:#C8BCA4;white-space:nowrap;">Language:</span>' +
            '<select id="dtccLangSelect" class="dtcc-lang-select" aria-label="Select Indian Language">' +
            INDIAN_LANGS.map(function (pair) {
                return (
                    '<option value="' +
                    esc(pair[0]) +
                    '"' +
                    (pair[0] === _selectedLang ? ' selected' : '') +
                    '>' +
                    esc(pair[1]) +
                    '</option>'
                );
            }).join('') +
            '</select>' +
            '<button type="button" id="dtccAutoSpeakBtn" class="dtcc-voice-toggle' +
            (_autoSpeak ? ' is-on' : '') +
            '" aria-label="Toggle Natural Voice Reply">' +
            '<span>' +
            (_autoSpeak ? 'Voice: ON' : 'Voice: OFF') +
            '</span>' +
            '</button>' +
            '</div>' +
            /* Panel 1: Chat */
            '<div class="dtcc-panel is-active" data-panel="chat">' +
            '<div id="dtAiHelpMessages" class="dt-ai-msgs"></div>' +
            '<div class="dt-ai-quick">' +
            '<button type="button" data-q="Silk saree under ₹5000">Silk &le; &#8377;5000</button>' +
            '<button type="button" data-q="Banarasi sarees dikhao">Banarasi</button>' +
            '<button type="button" data-q="Kanjivaram silk collection">Kanjivaram</button>' +
            '<button type="button" data-q="Shipping policy">Shipping</button>' +
            '<button type="button" data-q="B2B KYC approval rules">B2B KYC</button>' +
            '<button type="button" data-q="Need human support agent">Support Ticket</button>' +
            '</div>' +
            '<div id="dtccStageBar" class="dtcc-stage"></div>' +
            '<form class="dtcc-composer" id="dtccForm">' +
            '<input type="file" id="dtccFileInput" accept="image/*,video/*,application/pdf,.doc,.docx" style="display:none;">' +
            '<input type="file" id="dtccCameraInput" accept="image/*" capture="environment" style="display:none;">' +
            '<div class="dtcc-pill">' +
            '<button type="button" class="dtcc-tool-btn" id="dtccAttachBtn" title="Attach Photo or PDF" aria-label="Attach Photo or PDF">' +
            '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>' +
            '</button>' +
            '<textarea id="dtAiHelpInput" class="dtcc-textarea" rows="1" placeholder="Ask DT Brand\'s Concierge..."></textarea>' +
            '<button type="button" class="dtcc-tool-btn" id="dtccMicBtn" title="Speak in your language" aria-label="Voice Input">' +
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>' +
            '</button>' +
            '<button type="button" class="dtcc-tool-btn" id="dtccCamBtn" title="Camera / Photo" aria-label="Camera Photo">' +
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>' +
            '</button>' +
            '</div>' +
            '<button type="submit" id="dtAiHelpSendBtn" class="dtcc-send-fab" aria-label="Send Message">' +
            '<svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"></path></svg>' +
            '</button>' +
            '</form>' +
            '</div>' +
            /* Panel 2: Live Catalog */
            '<div class="dtcc-panel" data-panel="catalog">' +
            '<div class="dtcc-body-scroll">' +
            '<input type="search" id="dtccCatSearch" class="dtcc-search" placeholder="Search sarees, fabric, SKU (e.g. Banarasi, Silk)...">' +
            '<div class="dtcc-cat-grid" id="dtccCatGrid"></div>' +
            '</div>' +
            '</div>' +
            /* Panel 3: Live FAQ & Policies */
            '<div class="dtcc-panel" data-panel="faq">' +
            '<div class="dtcc-body-scroll" id="dtccFaqList"></div>' +
            '</div>' +
            /* Panel 4: Live Order Tracking */
            '<div class="dtcc-panel" data-panel="orders">' +
            '<div class="dtcc-body-scroll">' +
            '<form id="dtccOrderForm" style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px;">' +
            '<input type="text" id="dtccOrdNo" class="dtcc-search" style="margin:0;" placeholder="Order Number (e.g. DT-ORD-1001)">' +
            '<input type="tel" id="dtccOrdPhone" class="dtcc-search" style="margin:0;" placeholder="Registered 10-digit WhatsApp Number">' +
            '<button type="submit" class="dtcc-btn-gold">Track Live Order Status</button>' +
            '</form>' +
            '<div id="dtccOrderResults"></div>' +
            '</div>' +
            '</div>';

        drawer.querySelector('#dtccBackBtn').addEventListener('click', function () {
            window.DT_AI_HELP.toggle(false);
        });
        drawer.querySelector('#dtccCloseBtn').addEventListener('click', function () {
            window.DT_AI_HELP.toggle(false);
        });
        drawer.querySelector('#dtccExpandBtn').addEventListener('click', function () {
            _isExpanded = !_isExpanded;
            drawer.classList.toggle('is-fullscreen', _isExpanded);
        });
        drawer.querySelector('#dtccClearBtn').addEventListener('click', async function () {
            clearPendingFile();
            try {
                await fetch('/api/ai.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: apiHeaders(),
                    body: JSON.stringify({ action: 'clear_chat' }),
                });
            } catch {
                /* clear locally too */
            }
            appendWelcome();
            switchTab('chat');
        });

        drawer.querySelectorAll('.dtcc-tab').forEach(function (b) {
            b.addEventListener('click', function () {
                switchTab(b.getAttribute('data-tab'));
            });
        });

        drawer.querySelector('#dtccAttachBtn').addEventListener('click', function () {
            drawer.querySelector('#dtccFileInput').click();
        });
        drawer.querySelector('#dtccMicBtn').addEventListener('click', toggleVoiceInput);
        drawer.querySelector('#dtccLangSelect').addEventListener('change', function (ev) {
            _selectedLang = ev.target.value || 'hi-Latn';
            try {
                localStorage.setItem('dt_ai_lang', _selectedLang);
            } catch {
                /* ignore */
            }
            stopSpeaking();
        });
        drawer.querySelector('#dtccAutoSpeakBtn').addEventListener('click', function (ev) {
            _autoSpeak = !_autoSpeak;
            try {
                localStorage.setItem('dt_ai_voice_auto', _autoSpeak ? '1' : '0');
            } catch {
                /* ignore */
            }
            var b = ev.currentTarget;
            b.classList.toggle('is-on', _autoSpeak);
            b.innerHTML = '<span>' + (_autoSpeak ? 'Voice: ON' : 'Voice: OFF') + '</span>';
            if (!_autoSpeak) stopSpeaking();
        });
        drawer.querySelector('#dtccCamBtn').addEventListener('click', function () {
            drawer.querySelector('#dtccCameraInput').click();
        });
        drawer.querySelector('#dtccFileInput').addEventListener('change', function (ev) {
            if (ev.target.files && ev.target.files[0]) stageFile(ev.target.files[0]);
        });
        drawer.querySelector('#dtccCameraInput').addEventListener('change', function (ev) {
            if (ev.target.files && ev.target.files[0]) stageFile(ev.target.files[0]);
        });
        drawer.querySelector('#dtccForm').addEventListener('submit', function (ev) {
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

        drawer.querySelector('#dtccCatSearch').addEventListener('input', function (ev) {
            loadCatalogTab(ev.target.value);
        });

        drawer.querySelector('#dtccOrderForm').addEventListener('submit', function (ev) {
            ev.preventDefault();
            var oNo = (drawer.querySelector('#dtccOrdNo').value || '').trim();
            var ph = (drawer.querySelector('#dtccOrdPhone').value || '').trim();
            loadOrdersTab(oNo, ph);
        });

        drawer.addEventListener('click', function (ev) {
            var qrBtn = ev.target && ev.target.closest ? ev.target.closest('.dtcc-inline-chip') : null;
            if (qrBtn) {
                var qt = qrBtn.getAttribute('data-qr-text') || '';
                if (qt && window.DT_AI_HELP) window.DT_AI_HELP.askQuick(qt);
                return;
            }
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
                return;
            }
            var askProd = ev.target.closest('[data-ask-prod]');
            if (askProd) {
                switchTab('chat');
                window.DT_AI_HELP.askQuick(askProd.getAttribute('data-ask-prod'));
                return;
            }
            var askFaq = ev.target.closest('[data-ask-faq]');
            if (askFaq) {
                switchTab('chat');
                window.DT_AI_HELP.askQuick(askFaq.getAttribute('data-ask-faq'));
                return;
            }
            var askOrd = ev.target.closest('[data-ask-order]');
            if (askOrd) {
                switchTab('chat');
                window.DT_AI_HELP.askQuick(askOrd.getAttribute('data-ask-order'));
                return;
            }
            var escBtn = ev.target.closest('[data-esc-topic]');
            if (escBtn) {
                window.DT_AI_HELP.escalate(escBtn.getAttribute('data-esc-topic'));
                return;
            }
            var spkBtn = ev.target.closest('[data-speak-text]');
            if (spkBtn) {
                speakText(spkBtn.getAttribute('data-speak-text'));
            }
        });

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

        if (!_vvBound && window.visualViewport) {
            _vvBound = true;
            window.visualViewport.addEventListener('resize', syncViewport);
            window.visualViewport.addEventListener('scroll', syncViewport);
        }

        appendWelcome();
        syncViewport();
        return drawer;
    }

    function isHelpDisabled() {
        var theme = document.getElementById('dtCustomizerThemeTokens');
        return Boolean(theme && theme.getAttribute('data-dt-ai-help-disabled') === 'true');
    }

    function normalizeLauncher() {
        // Preserve the launcher wherever the enabled widget is rendered by PHP or static export.
        document.querySelectorAll('.dt-ai-launcher').forEach(function (btn) {
            btn.setAttribute('aria-label', 'Help');
            var sp = btn.querySelector('span');
            if (sp) sp.textContent = 'Help';
        });
    }

    function init() {
        if (isHelpDisabled()) return;
        injectStyles();
        normalizeLauncher();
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
            if (isHelpDisabled()) return;
            injectStyles();
            var drawer = buildDrawerShell();
            if (!drawer) return;
            var bd = ensureBackdrop();
            var willOpen = typeof forceOpen === 'boolean' ? forceOpen : !drawer.classList.contains('is-open');
            drawer.classList.toggle('is-open', willOpen);
            bd.classList.toggle('is-open', willOpen);
            document.documentElement.classList.toggle('dt-ai-open', willOpen);
            document.body.classList.toggle('dt-ai-open', willOpen);
            document.body.classList.toggle('modal-open', willOpen);
            document.body.classList.toggle('drawer-open', willOpen);
            if (willOpen) {
                syncViewport();
                loadPersistedHistory();
                var inp = document.getElementById('dtAiHelpInput');
                if (inp && _activeTab === 'chat')
                    setTimeout(function () {
                        inp.focus();
                    }, 180);
            }
        },

        switchTab: switchTab,

        askQuick: function (prompt) {
            switchTab('chat');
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
            appendMessageRow(
                '<div class="dt-ai-msg is-user">' +
                    renderAttachmentHtml(att) +
                    (text ? '<div>' + formatRichText(text) + '</div>' : '') +
                    '<div class="dtcc-meta"><span>' +
                    esc(time) +
                    '</span>' +
                    SVG_CHECK_DOUBLE +
                    '</div></div>',
                'user'
            );

            var queryForApi = text;
            // Auto-switch UI language when user types an Indian language name directly (e.g. "Hindi", "Gujarati")
            var langTriggers = [
                [/^\s*(hindi|हिन्दी|हिंदी)\s*$/i, 'hi-IN'],
                [/^\s*(hinglish)\s*$/i, 'hi-Latn'],
                [/^\s*(gujarati|ગુજરાતી)\s*$/i, 'gu-IN'],
                [/^\s*(marathi|मराठी)\s*$/i, 'mr-IN'],
                [/^\s*(bengali|bangla|বাংলা)\s*$/i, 'bn-IN'],
                [/^\s*(tamil|தமிழ்)\s*$/i, 'ta-IN'],
                [/^\s*(telugu|తెలుగు)\s*$/i, 'te-IN'],
                [/^\s*(kannada|ಕನ್ನಡ)\s*$/i, 'kn-IN'],
                [/^\s*(malayalam|മലയാളം)\s*$/i, 'ml-IN'],
                [/^\s*(punjabi|ਪੰਜਾਬੀ)\s*$/i, 'pa-IN'],
                [/^\s*(odia|oriya|ଓଡ଼ିଆ)\s*$/i, 'or-IN'],
                [/^\s*(urdu|اردو)\s*$/i, 'ur-IN'],
                [/^\s*(english)\s*$/i, 'en-IN'],
            ];
            for (var li = 0; li < langTriggers.length; li++) {
                if (langTriggers[li][0].test(text)) {
                    _selectedLang = langTriggers[li][1];
                    try {
                        localStorage.setItem('dt_ai_lang', _selectedLang);
                    } catch {
                        /* ignore */
                    }
                    var selEl = document.getElementById('dtccLangSelect');
                    if (selEl) selEl.value = _selectedLang;
                    break;
                }
            }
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

            _isSending = true;
            if (btn) btn.disabled = true;
            setTyping(true);

            try {
                var res = await fetch('/api/ai.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    cache: 'no-store',
                    headers: apiHeaders(),
                    body: JSON.stringify({
                        action: 'help_chat',
                        message: queryForApi,
                        language: _selectedLang,
                        attachment_name: att ? att.name : '',
                        attachment_type: att ? att.kind : '',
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
                            '</div><div class="dtcc-meta"><span>' +
                            esc(replyTime) +
                            '</span></div></div>',
                        'bot'
                    );
                    return;
                }

                if (data.detected_language) {
                    _selectedLang = String(data.detected_language);
                    try {
                        localStorage.setItem('dt_ai_lang', _selectedLang);
                    } catch {
                        /* ignore */
                    }
                    var selSync = document.getElementById('dtccLangSelect');
                    if (selSync) selSync.value = _selectedLang;
                }
                var botHtml = '<div class="dt-ai-msg is-bot"><div>' + formatRichText(data.reply || '') + '</div>';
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
                        '<div class="dtcc-handoff-row">' +
                        '<a href="' +
                        esc(waShare) +
                        '" target="_blank" rel="noopener noreferrer" class="dt-ai-handoff-link">' +
                        SVG_WA_LOGO +
                        '<span>Send File on WhatsApp</span></a>' +
                        '</div>';
                }
                if (data.handoff_suggested && data.handoff_url) {
                    botHtml +=
                        '<div class="dtcc-handoff-row">' +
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
                botHtml +=
                    '<div class="dtcc-meta"><button type="button" class="dtcc-speak-btn" data-speak-text="' +
                    esc(data.reply || '') +
                    '">Listen</button><span>' +
                    esc(replyTime) +
                    '</span></div></div>';

                var hasProds = Array.isArray(data.products) && data.products.length > 0;
                if (hasProds) botHtml += renderProductCarousel(data.products);
                if (Array.isArray(data.quick_replies) && data.quick_replies.length > 0) {
                    botHtml +=
                        '<div class="dtcc-inline-chips">' +
                        data.quick_replies
                            .slice(0, 5)
                            .map(function (qr) {
                                return (
                                    '<button type="button" class="dtcc-inline-chip" data-qr-text="' +
                                    esc(qr) +
                                    '">' +
                                    esc(qr) +
                                    '</button>'
                                );
                            })
                            .join('') +
                        '<a class="dtcc-inline-chip" href="/checkout.php" style="text-decoration:none;background:#181512;color:#F5D061;border-color:#D4AF37;">Checkout</a>' +
                        '</div>';
                }
                appendMessageRow(botHtml, 'bot', hasProds ? 'is-wide' : '');
                if (_autoSpeak && data.reply) {
                    speakText(data.reply);
                }
            } catch {
                setTyping(false);
                _isSending = false;
                if (btn) btn.disabled = false;
                appendMessageRow(
                    '<div class="dt-ai-msg is-bot"><div>Network error connecting to DT Brand\'s Concierge. Please try again.</div><div class="dtcc-meta"><span>' +
                        esc(formatTimeNow()) +
                        '</span></div></div>',
                    'bot'
                );
            }
        },

        escalate: async function (topic) {
            try {
                var res = await fetch('/api/ai.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: apiHeaders(),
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
                        formatRichText(data.message || 'Support ticket prepared.') +
                        '</div><div class="dtcc-meta"><span>' +
                        esc(formatTimeNow()) +
                        '</span></div></div>',
                    'bot'
                );
            } catch {
                appendMessageRow(
                    '<div class="dt-ai-msg is-bot"><div>Could not log support ticket right now. Please tap WhatsApp above.</div><div class="dtcc-meta"><span>' +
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

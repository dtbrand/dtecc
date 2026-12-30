/* ═══════════════════════════════════════════════════════════════════
 * DT Brand's — Unified Return & Exchange Evidence Upload Module (Wave 185)
 * Shared by ALL roles: Customer (account.html), Reseller, Retailer & Wholesale
 * Full-Screen Luxury Mobile UI • Animated SVGs • Real R2/KV Chunked Upload
 * ═══════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    var SLOTS = [
        {
            key: 'parcel_label',
            kind: 'photo',
            step: '1',
            title: 'Parcel + Label',
            desc: 'Full parcel with label',
            accept: 'image/jpeg,image/png,image/webp',
        },
        {
            key: 'product_full',
            kind: 'photo',
            step: '2',
            title: 'Full Product',
            desc: 'Full item open photo',
            accept: 'image/jpeg,image/png,image/webp',
        },
        {
            key: 'defect_detail',
            kind: 'photo',
            step: '3',
            title: 'Damage / Defect',
            desc: 'Size, color or defect',
            accept: 'image/jpeg,image/png,image/webp',
        },
        {
            key: 'unboxing_video',
            kind: 'video',
            step: '4',
            title: 'Opening Video',
            desc: 'All sides, label & uncut opening',
            accept: 'video/mp4,video/webm,video/quicktime',
        },
    ];

    var CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB chunks match server RETURN_CHUNK_BYTES

    var SVG_CLOSE =
        '<svg class="dt-ret-xsvg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

    var SVG_CAM =
        '<svg class="dt-ret-isvg is-cam" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>' +
        '<circle class="dt-ret-lens" cx="12" cy="13" r="4"></circle></svg>';

    var SVG_VID =
        '<svg class="dt-ret-isvg is-vid" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
        '<polygon points="23 7 16 12 23 17 23 7"></polygon>' +
        '<rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>' +
        '<circle class="dt-ret-rec" cx="6.2" cy="9.5" r="1.4" fill="#ef4444" stroke="none"></circle></svg>';

    var SVG_RETRY =
        '<svg class="dt-ret-isvg" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' +
        '<polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>';

    var SVG_CHECK =
        '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';

    var SVG_RETURN =
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 14 4 9 9 4"></polyline><path d="M20 20v-7a4 4 0 0 0-4-4H4"></path></svg>';

    var SVG_EXCHANGE =
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>';

    var SVG_SHIELD =
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline></svg>';

    var SVG_TRASH =
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6M14 11v6"></path></svg>';

    var SVG_CHEV =
        '<svg class="dt-ret-chev" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';

    function esc(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtBytes(n) {
        var b = Number(n || 0);
        if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + ' MB';
        if (b >= 1024) return Math.round(b / 1024) + ' KB';
        return b + ' B';
    }

    function fmtDur(sec) {
        var s = Math.max(0, Math.round(Number(sec || 0)));
        if (!s) return '';
        var m = Math.floor(s / 60);
        var r = s % 60;
        return m + ':' + (r < 10 ? '0' : '') + r;
    }

    function getCsrfToken() {
        var t = '';
        try {
            if (window.DT_CSRF_TOKEN) t = String(window.DT_CSRF_TOKEN);
            if (!t) {
                var meta = document.querySelector('meta[name="csrf-token"]');
                if (meta) t = String(meta.getAttribute('content') || '');
            }
            if (!t) {
                var m = document.cookie.match(/(?:^|;\s*)dt_csrf=([^;]+)/);
                if (m) t = decodeURIComponent(m[1]);
            }
        } catch (_e) {}
        return t;
    }

    function notify(msg, type) {
        if (typeof window.showWsToast === 'function') {
            window.showWsToast(msg, type || 'info');
            return;
        }
        if (typeof window.showToast === 'function') {
            window.showToast(msg, type || 'info');
            return;
        }
        var old = document.getElementById('dtRetToast');
        if (old) old.remove();
        var el = document.createElement('div');
        el.id = 'dtRetToast';
        el.style.cssText =
            'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2001000;' +
            'max-width:92vw;padding:10px 16px;border-radius:999px;font:700 13px/1.3 Inter,system-ui,sans-serif;' +
            'color:#fff;box-shadow:0 12px 32px rgba(0,0,0,0.28);' +
            'background:' + (type === 'error' ? '#b91c1c' : type === 'success' ? '#047857' : '#1f1912') + ';';
        el.textContent = String(msg || '');
        document.body.appendChild(el);
        setTimeout(function () {
            if (el.parentNode) el.remove();
        }, 3600);
    }

    function injectStyles() {
        var existing = document.getElementById('dtRetEvStyles');
        if (existing) existing.remove();
        var st = document.createElement('style');
        st.id = 'dtRetEvStyles';
        st.textContent =
            '@keyframes dtRetSheetIn{from{opacity:0;transform:translateY(18px) scale(0.99);}to{opacity:1;transform:translateY(0) scale(1);}}' +
            '@keyframes dtRetRecBlink{0%,100%{opacity:1;}50%{opacity:0.25;}}' +
            '@keyframes dtRetLensPulse{0%,100%{transform:scale(1);}50%{transform:scale(1.12);}}' +
            '.dt-ret-bd{position:fixed;inset:0;background:rgba(15,12,8,0.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:stretch;justify-content:center;padding:0;z-index:2000500;font-family:"Plus Jakarta Sans",Inter,-apple-system,BlinkMacSystemFont,sans-serif;}' +
            '.dt-ret-sheet{width:100%;height:100dvh;max-height:100dvh;display:flex;flex-direction:column;background:#fffdf8;border:none;border-radius:0;overflow:hidden;color:#181512;animation:dtRetSheetIn 0.22s cubic-bezier(0.16,1,0.3,1);}' +
            '@media(min-width:640px){.dt-ret-bd{align-items:center;padding:18px;}.dt-ret-sheet{width:100%;max-width:620px;height:auto;max-height:92dvh;border:1.5px solid #d4af37;border-radius:22px;box-shadow:0 28px 80px rgba(0,0,0,0.42);}}' +
            '.dt-ret-head{flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:max(14px,env(safe-area-inset-top,14px)) 16px 13px;background:linear-gradient(135deg,#1d1710 0%,#352713 65%,#241b10 100%);border-bottom:2px solid rgba(212,175,55,0.55);color:#fffdf7;}' +
            '.dt-ret-title{margin:0;font-family:"Cinzel",Georgia,serif;font-size:1.06rem;font-weight:800;color:#fef3c7;letter-spacing:0.04em;}' +
            '.dt-ret-sub{font-size:0.75rem;font-weight:600;color:#e5d8b8;margin-top:3px;display:flex;align-items:center;gap:7px;flex-wrap:wrap;}' +
            '.dt-ret-win{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;background:rgba(16,185,129,0.2);border:1px solid rgba(52,211,153,0.65);color:#a7f3d0;font-size:0.66rem;font-weight:800;}' +
            '.dt-ret-close{flex-shrink:0;width:38px;height:38px;border-radius:50%;border:1.5px solid rgba(212,175,55,0.65);background:rgba(255,255,255,0.1);color:#fef3c7;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all 0.2s ease;}' +
            '.dt-ret-close:hover,.dt-ret-close:active{background:rgba(212,175,55,0.28);border-color:#fde68a;transform:rotate(90deg) scale(1.04);}' +
            '.dt-ret-xsvg{display:block;transition:transform 0.2s ease;}' +
            '.dt-ret-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:14px 15px 18px;display:flex;flex-direction:column;gap:12px;}' +
            '.dt-ret-sec-lbl{font-size:0.67rem;font-weight:800;text-transform:uppercase;letter-spacing:0.07em;color:#7c5c19;margin:0 0 6px;display:flex;align-items:center;justify-content:space-between;gap:6px;}' +
            '.dt-ret-req-pill{font-size:0.61rem;font-weight:800;padding:1px 6px;border-radius:999px;background:#fef3c7;color:#92400e;border:1px solid #fcd34d;letter-spacing:0.02em;text-transform:none;}' +
            '.dt-ret-req-pill.ok{background:#dcfce7;color:#166534;border-color:#86efac;}' +
            '.dt-ret-toggle{display:grid;grid-template-columns:1fr 1fr;gap:9px;}' +
            '.dt-ret-seg{min-height:44px;border-radius:12px;border:1.5px solid #dfd3b5;background:#ffffff;color:#4a3d2a;font-size:0.86rem;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:7px;transition:all 0.18s ease;}' +
            '.dt-ret-seg:hover{border-color:#b38c3f;background:#fffaf0;}' +
            '.dt-ret-seg.is-active{background:linear-gradient(135deg,#065f46 0%,#047857 100%);border-color:#059669;color:#ecfdf5;box-shadow:0 5px 14px rgba(4,120,87,0.28);}' +
            '.dt-ret-chips{display:flex;flex-wrap:wrap;gap:7px;}' +
            '.dt-ret-chip{padding:7px 12px;border-radius:999px;border:1.3px solid #e0d3b6;background:#fff;color:#3f362a;font-size:0.75rem;font-weight:700;cursor:pointer;transition:all 0.16s ease;}' +
            '.dt-ret-chip.is-active{background:linear-gradient(135deg,#1d1710 0%,#4b3918 65%,#8a681f 100%);color:#fef3c7;border-color:#d4af37;box-shadow:0 3px 10px rgba(29,23,16,0.2);}' +
            '.dt-ret-prog-box{background:linear-gradient(135deg,#1d1710 0%,#342815 100%);border:1.2px solid rgba(212,175,55,0.55);border-radius:13px;padding:10px 12px;color:#fffdf7;}' +
            '.dt-ret-prog-top{display:flex;justify-content:space-between;align-items:center;font-size:0.74rem;font-weight:800;margin-bottom:6px;}' +
            '.dt-ret-prog-bar{height:6px;border-radius:999px;background:rgba(255,255,255,0.16);overflow:hidden;}' +
            '.dt-ret-prog-fill{height:100%;width:0%;border-radius:999px;background:linear-gradient(90deg,#d4af37 0%,#34d399 100%);transition:width 0.28s ease;}' +
            '.dt-ret-photos-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;}' +
            '.dt-ret-card{border:1.4px dashed #d4c298;background:#ffffff;border-radius:13px;padding:9px;display:flex;flex-direction:column;justify-content:space-between;gap:7px;transition:all 0.18s ease;min-width:0;}' +
            '.dt-ret-card.is-done{border-style:solid;border-color:#16a34a;background:#f3fdf6;}' +
            '.dt-ret-card.is-err{border-style:solid;border-color:#dc2626;background:#fef2f2;}' +
            '.dt-ret-card.is-video{border-style:solid;border-color:rgba(138,104,31,0.45);background:linear-gradient(180deg,#fffaf0 0%,#ffffff 100%);}' +
            '.dt-ret-card.is-video.is-done{border-color:#16a34a;background:#f3fdf6;}' +
            '.dt-ret-card-top{display:flex;align-items:flex-start;gap:6px;}' +
            '.dt-ret-num{flex-shrink:0;width:20px;height:20px;border-radius:50%;background:#faf3e0;border:1px solid #d4af37;color:#785912;font-size:0.65rem;font-weight:900;display:flex;align-items:center;justify-content:center;margin-top:1px;}' +
            '.dt-ret-card.is-done .dt-ret-num{background:#16a34a;border-color:#16a34a;color:#fff;}' +
            '.dt-ret-ctitle{font-size:0.73rem;font-weight:800;color:#181512;line-height:1.2;}' +
            '.dt-ret-cdesc{font-size:0.63rem;font-weight:500;color:#64748b;line-height:1.25;margin-top:2px;}' +
            '.dt-ret-preview{width:100%;aspect-ratio:1/1;border-radius:9px;object-fit:cover;background:#f1ece1;border:1px solid #e5dcc6;display:block;}' +
            '.dt-ret-video-prev{width:100%;max-height:210px;border-radius:10px;background:#0f0d0a;border:1px solid #d4af37;display:block;}' +
            '.dt-ret-checklist{display:flex;flex-wrap:wrap;gap:5px;}' +
            '.dt-ret-ck{display:inline-flex;align-items:center;gap:3px;padding:3px 7px;border-radius:999px;background:#faf5e8;border:1px solid #e4d4ac;color:#6b4e13;font-size:0.62rem;font-weight:700;}' +
            '.dt-ret-up-row{display:flex;gap:5px;align-items:center;}' +
            '.dt-ret-pick{flex:1;min-height:34px;border-radius:9px;border:1.2px solid #c5a152;background:linear-gradient(180deg,#fffdf8 0%,#faf2df 100%);color:#6b4e13;font-size:0.69rem;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:4px;padding:0 6px;transition:all 0.16s ease;white-space:nowrap;}' +
            '.dt-ret-pick:hover,.dt-ret-pick:active{background:#f5e8c8;border-color:#8a681f;}' +
            '.dt-ret-pick.is-video{min-height:40px;font-size:0.78rem;gap:7px;background:linear-gradient(135deg,#1d1710 0%,#4b3918 100%);color:#fef3c7;border-color:#d4af37;box-shadow:0 4px 12px rgba(29,23,16,0.2);}' +
            '.dt-ret-isvg{flex-shrink:0;display:block;}' +
            '.dt-ret-lens{transform-origin:12px 13px;animation:dtRetLensPulse 2.4s ease-in-out infinite;}' +
            '.dt-ret-rec{animation:dtRetRecBlink 1.3s ease-in-out infinite;}' +
            '.dt-ret-rm{flex-shrink:0;width:32px;height:34px;border-radius:9px;border:1px solid #fecaca;background:#fef2f2;color:#b91c1c;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0;}' +
            '.dt-ret-bar{height:5px;border-radius:999px;background:#e5e7eb;overflow:hidden;}' +
            '.dt-ret-bar > i{display:block;height:100%;width:0%;background:linear-gradient(90deg,#d4af37,#059669);transition:width 0.15s ease;}' +
            '.dt-ret-stat{font-size:0.62rem;font-weight:700;color:#64748b;min-height:13px;line-height:1.25;}' +
            '.dt-ret-stat.ok{color:#15803d;}' +
            '.dt-ret-stat.err{color:#b91c1c;}' +
            '.dt-ret-note{width:100%;box-sizing:border-box;border-radius:11px;border:1.3px solid #dfd3b8;padding:9px 11px;font-size:13.5px;background:#fff;color:#1f1912;resize:vertical;font-family:inherit;}' +
            '.dt-ret-note:focus{outline:none;border-color:#8a681f;box-shadow:0 0 0 3px rgba(212,175,55,0.16);}' +
            '.dt-ret-policy{border:1.2px solid #e6dac0;border-radius:12px;background:linear-gradient(180deg,#fdfbf5 0%,#faf5e8 100%);overflow:hidden;}' +
            '.dt-ret-policy-hd{width:100%;border:none;background:transparent;padding:9px 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;color:#6b4e13;font-size:0.73rem;font-weight:800;}' +
            '.dt-ret-policy-hd span{display:inline-flex;align-items:center;gap:6px;}' +
            '.dt-ret-chev{transition:transform 0.2s ease;}' +
            '.dt-ret-policy.is-open .dt-ret-chev{transform:rotate(180deg);}' +
            '.dt-ret-policy-bd{display:none;padding:0 12px 10px;border-top:1px dashed #e2d4b4;font-size:0.69rem;color:#4a3f2f;line-height:1.45;}' +
            '.dt-ret-policy.is-open .dt-ret-policy-bd{display:block;}' +
            '.dt-ret-policy-bd ul{margin:7px 0 0;padding-left:16px;display:flex;flex-direction:column;gap:4px;}' +
            '.dt-ret-foot{flex-shrink:0;padding:10px 15px calc(11px + env(safe-area-inset-bottom,0px));background:#fffaf0;border-top:1px solid #e7dcc4;display:flex;flex-direction:column;gap:7px;}' +
            '.dt-ret-foot-row{display:grid;grid-template-columns:1fr 1.85fr;gap:9px;}' +
            '.dt-ret-foot-note{display:flex;align-items:center;justify-content:center;gap:5px;font-size:0.64rem;font-weight:700;color:#78674b;text-align:center;}' +
            '.dt-ret-btn-ghost{min-height:43px;border-radius:999px;border:1.2px solid rgba(197,168,89,0.6);background:#fff;color:#4f412e;font-size:0.82rem;font-weight:800;cursor:pointer;}' +
            '.dt-ret-btn-submit{min-height:43px;border-radius:999px;border:1px solid #065f46;background:linear-gradient(135deg,#059669 0%,#047857 100%);color:#fff;font-size:0.82rem;font-weight:800;cursor:pointer;box-shadow:0 4px 14px rgba(4,120,87,0.28);transition:all 0.18s ease;}' +
            '.dt-ret-btn-submit:disabled{background:#dcd6ca;border-color:#c9c1b2;color:#6c6458;box-shadow:none;cursor:not-allowed;}' +
            '.dt-ret-pv-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:12px;}' +
            '.dt-ret-pv-item{border:1px solid #e7dec9;border-radius:11px;overflow:hidden;background:#fff;text-decoration:none;color:#181512;}' +
            '.dt-ret-pv-item img{width:100%;aspect-ratio:1/1;object-fit:cover;display:block;}' +
            '.dt-ret-pv-cap{padding:5px 6px;font-size:0.64rem;font-weight:800;background:#faf5e8;border-top:1px solid #ece3ce;text-align:center;}' +
            '@media(prefers-reduced-motion:reduce){.dt-ret-lens,.dt-ret-rec,.dt-ret-sheet{animation:none !important;}}';
        document.head.appendChild(st);
    }

    function compressPhoto(file) {
        return new Promise(function (resolve) {
            if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type || '')) {
                return resolve(file);
            }
            if (file.size <= 900 * 1024) return resolve(file);
            var reader = new FileReader();
            reader.onload = function () {
                var img = new Image();
                img.onload = function () {
                    var maxDim = 1600;
                    var w = img.naturalWidth || img.width;
                    var h = img.naturalHeight || img.height;
                    if (!w || !h) return resolve(file);
                    if (w > maxDim || h > maxDim) {
                        var sc = Math.min(maxDim / w, maxDim / h);
                        w = Math.round(w * sc);
                        h = Math.round(h * sc);
                    }
                    try {
                        var cv = document.createElement('canvas');
                        cv.width = w;
                        cv.height = h;
                        var ctx = cv.getContext('2d');
                        ctx.fillStyle = '#FFFFFF';
                        ctx.fillRect(0, 0, w, h);
                        ctx.drawImage(img, 0, 0, w, h);
                        cv.toBlob(
                            function (blob) {
                                if (blob && blob.size > 0 && blob.size < file.size) {
                                    var nm = String(file.name || 'proof.jpg').replace(/\.[^.]+$/, '') + '.jpg';
                                    resolve(new File([blob], nm, { type: 'image/jpeg' }));
                                } else {
                                    resolve(file);
                                }
                            },
                            'image/jpeg',
                            0.84
                        );
                    } catch (_e) {
                        resolve(file);
                    }
                };
                img.onerror = function () { resolve(file); };
                img.src = reader.result;
            };
            reader.onerror = function () { resolve(file); };
            reader.readAsDataURL(file);
        });
    }

    function xhrUploadForm(url, formData, onProgress) {
        return new Promise(function (resolve, reject) {
            var xhr = new XMLHttpRequest();
            xhr.open('POST', url, true);
            xhr.withCredentials = true;
            var csrf = getCsrfToken();
            if (csrf) xhr.setRequestHeader('X-CSRF-Token', csrf);
            xhr.upload.onprogress = function (e) {
                if (e.lengthComputable && typeof onProgress === 'function') {
                    onProgress(Math.round((e.loaded / e.total) * 100));
                }
            };
            xhr.onload = function () {
                var body = null;
                try { body = JSON.parse(xhr.responseText || '{}'); } catch (_e) {}
                if (xhr.status >= 200 && xhr.status < 300 && body && body.success) {
                    resolve(body);
                } else {
                    reject(new Error((body && (body.message || body.error)) || 'Upload failed'));
                }
            };
            xhr.onerror = function () { reject(new Error('Network error. Please retry.')); };
            xhr.send(formData);
        });
    }

    function uploadVideoChunked(ordNo, file, onProgress) {
        var csrf = getCsrfToken();
        var headers = { 'Content-Type': 'application/json' };
        if (csrf) headers['X-CSRF-Token'] = csrf;
        var rawMime = String(file.type || 'video/mp4').split(';')[0].trim().toLowerCase();
        if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(rawMime)) {
            rawMime = 'video/mp4';
        }
        return fetch('/api/orders.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: headers,
            body: JSON.stringify({
                action: 'return_upload_init',
                csrf_token: csrf,
                order_id: ordNo,
                slot: 'unboxing_video',
                filename: file.name || 'opening-video.mp4',
                content_type: rawMime,
                total_size: file.size,
            }),
        })
            .then(function (r) {
                return r.json().then(function (d) {
                    if (!r.ok || !d.success) throw new Error((d && d.message) || 'Could not start video upload.');
                    return d;
                });
            })
            .then(function (init) {
                var totalChunks = Number(init.total_chunks || 1);
                var chunkSize = Number(init.chunk_size || CHUNK_SIZE);
                var chain = Promise.resolve();
                for (var i = 0; i < totalChunks; i++) {
                    (function (idx) {
                        chain = chain.then(function () {
                            var start = idx * chunkSize;
                            var end = Math.min(file.size, start + chunkSize);
                            var slice = file.slice(start, end);
                            var fd = new FormData();
                            fd.append('order_id', ordNo);
                            fd.append('upload_id', init.upload_id);
                            fd.append('chunk_index', String(idx));
                            fd.append('csrf_token', csrf);
                            fd.append('chunk', slice, 'part-' + idx);
                            return xhrUploadForm('/api/orders.php?action=return_upload_part', fd, function (pct) {
                                var overall = Math.round(((idx + pct / 100) / totalChunks) * 95);
                                onProgress(overall, 'Part ' + (idx + 1) + '/' + totalChunks);
                            });
                        });
                    })(i);
                }
                return chain.then(function () {
                    onProgress(97, 'Saving...');
                    return fetch('/api/orders.php', {
                        method: 'POST',
                        credentials: 'same-origin',
                        headers: headers,
                        body: JSON.stringify({
                            action: 'return_upload_complete',
                            csrf_token: csrf,
                            order_id: ordNo,
                            upload_id: init.upload_id,
                        }),
                    }).then(function (r) {
                        return r.json().then(function (d) {
                            if (!r.ok || !d.success) throw new Error((d && d.message) || 'Could not finish upload.');
                            onProgress(100, 'Uploaded');
                            return d;
                        });
                    });
                });
            });
    }

    function openReturnProofViewer(retObj) {
        injectStyles();
        if (!retObj) return;
        var old = document.getElementById('dtRetProofModalBd');
        if (old) old.remove();
        var ev = Array.isArray(retObj.evidence) ? retObj.evidence : [];
        var photos = ev.filter(function (x) { return x && x.slot !== 'unboxing_video'; });
        var vids = ev.filter(function (x) { return x && x.slot === 'unboxing_video'; });
        var bd = document.createElement('div');
        bd.id = 'dtRetProofModalBd';
        bd.className = 'dt-ret-bd';
        bd.innerHTML =
            '<div class="dt-ret-sheet" role="dialog" aria-modal="true" aria-label="Submitted Return Proofs">' +
                '<div class="dt-ret-head">' +
                    '<div><h4 class="dt-ret-title">' + esc(retObj.rma_number || 'RMA Proofs') + '</h4>' +
                    '<div class="dt-ret-sub"><span class="dt-ret-win">' + esc(String(retObj.status || 'requested').toUpperCase()) + '</span>' +
                    '<span>' + esc(retObj.request_type || 'Return') + '</span></div></div>' +
                    '<button type="button" class="dt-ret-close" aria-label="Close">' + SVG_CLOSE + '</button>' +
                '</div>' +
                '<div class="dt-ret-body">' +
                    '<div style="font-size:0.80rem;color:#334155;padding:10px 12px;background:#faf5e8;border:1px solid #e7dec9;border-radius:10px;">' + esc(retObj.reason || '') + '</div>' +
                    (photos.length
                        ? '<div><div class="dt-ret-sec-lbl"><span>Uploaded Photos (' + photos.length + ')</span></div><div class="dt-ret-pv-grid">' +
                          photos.map(function (p) {
                              return '<a class="dt-ret-pv-item" href="' + esc(p.url || '') + '" target="_blank" rel="noopener noreferrer">' +
                                  '<img src="' + esc(p.url || '') + '" alt="' + esc(p.label || p.slot) + '" loading="lazy">' +
                                  '<div class="dt-ret-pv-cap">' + esc(p.label || p.slot) + '</div></a>';
                          }).join('') + '</div></div>'
                        : '') +
                    (vids.length
                        ? '<div><div class="dt-ret-sec-lbl"><span>Opening Video</span></div>' +
                          vids.map(function (v) {
                              return '<video class="dt-ret-video-prev" controls playsinline preload="metadata" src="' + esc(v.url || '') + '"></video>' +
                                  '<div style="font-size:0.70rem;color:#64748b;margin-top:4px;">' + esc(v.label || 'Opening Video') + ' &bull; ' + fmtBytes(v.size_bytes) + '</div>';
                          }).join('') + '</div>'
                        : '') +
                    (!photos.length && !vids.length ? '<div style="text-align:center;color:#64748b;padding:20px;">No proofs attached to this request.</div>' : '') +
                '</div>' +
                '<div class="dt-ret-foot"><button type="button" class="dt-ret-btn-ghost" data-close-pv style="width:100%;">Close</button></div>' +
            '</div>';
        document.body.appendChild(bd);
        var close = function () { bd.remove(); };
        bd.addEventListener('click', function (e) { if (e.target === bd) close(); });
        bd.querySelector('.dt-ret-close').onclick = close;
        bd.querySelector('[data-close-pv]').onclick = close;
    }

    function openReturnEvidenceModal(orderObj, opts) {
        opts = opts || {};
        injectStyles();
        if (!orderObj) return;
        var old = document.getElementById('dtLifecycleModalBd');
        if (old) old.remove();

        var ordNo = String(orderObj.order_number || orderObj.id || '').trim();
        var hint = String(opts.hint || '');
        if (!hint && typeof orderObj.return_window_hours_left === 'number' && orderObj.return_window_hours_left > 0) {
            var d = Math.floor(orderObj.return_window_hours_left / 24);
            var h = orderObj.return_window_hours_left % 24;
            hint = d > 0 ? d + 'd ' + h + 'h left' : h + 'h left';
        }
        // Manual selection required — neither Return nor Exchange is auto-selected!
        var reqType = '';
        var reasons = ['Damaged / Defective Piece', 'Wrong Color / Size Received', 'Incomplete Full Set'];
        var selectedReason = '';
        var uploaded = {};
        var uploading = {};
        var localUrls = {};

        var bd = document.createElement('div');
        bd.id = 'dtLifecycleModalBd';
        bd.className = 'dt-ret-bd';

        function buildSlotCard(s) {
            var isVid = s.kind === 'video';
            return (
                '<div class="dt-ret-card' + (isVid ? ' is-video' : '') + '" id="dtRetCard-' + s.key + '">' +
                    '<div>' +
                        '<div class="dt-ret-card-top">' +
                            '<span class="dt-ret-num" id="dtRetNum-' + s.key + '">' + s.step + '</span>' +
                            '<div style="min-width:0;flex:1;">' +
                                '<div class="dt-ret-ctitle">' + esc(s.title) + '</div>' +
                                '<div class="dt-ret-cdesc">' + esc(s.desc) + '</div>' +
                            '</div>' +
                        '</div>' +
                        (isVid
                            ? '<div class="dt-ret-checklist" style="margin-top:8px;">' +
                                  '<span class="dt-ret-ck">' + SVG_CHECK + ' All 6 Sides</span>' +
                                  '<span class="dt-ret-ck">' + SVG_CHECK + ' Clear Label</span>' +
                                  '<span class="dt-ret-ck">' + SVG_CHECK + ' Uncut Video</span>' +
                                  '<span class="dt-ret-ck">' + SVG_CHECK + ' Full Product</span>' +
                              '</div>'
                            : '') +
                    '</div>' +
                    '<div id="dtRetPrev-' + s.key + '" style="display:none;"></div>' +
                    '<div class="dt-ret-bar" id="dtRetBar-' + s.key + '" style="display:none;"><i></i></div>' +
                    '<div class="dt-ret-stat" id="dtRetStat-' + s.key + '"></div>' +
                    '<input type="file" id="dtRetFile-' + s.key + '" accept="' + s.accept + '" style="display:none;">' +
                    '<div class="dt-ret-up-row">' +
                        '<button type="button" class="dt-ret-pick' + (isVid ? ' is-video' : '') + '" data-pick="' + s.key + '">' +
                            (isVid ? SVG_VID + '<span>Upload Video</span>' : SVG_CAM + '<span>Upload</span>') +
                        '</button>' +
                        '<button type="button" class="dt-ret-rm" data-rm="' + s.key + '" id="dtRetRm-' + s.key + '" aria-label="Remove" style="display:none;">' + SVG_TRASH + '</button>' +
                    '</div>' +
                '</div>'
            );
        }

        var photosHtml = SLOTS.filter(function (s) { return s.kind === 'photo'; }).map(buildSlotCard).join('');
        var videoHtml = SLOTS.filter(function (s) { return s.kind === 'video'; }).map(buildSlotCard).join('');

        bd.innerHTML =
            '<div class="dt-ret-sheet" role="dialog" aria-modal="true" aria-label="Return or Exchange Order">' +
                '<div class="dt-ret-head">' +
                    '<div><h4 class="dt-ret-title">Return &amp; Exchange</h4>' +
                    '<div class="dt-ret-sub"><span>Order #' + esc(ordNo) + '</span>' +
                    (hint ? '<span class="dt-ret-win">' + esc(hint) + '</span>' : '') + '</div></div>' +
                    '<button type="button" class="dt-ret-close" aria-label="Close">' + SVG_CLOSE + '</button>' +
                '</div>' +
                '<div class="dt-ret-body">' +
                    '<div>' +
                        '<div class="dt-ret-sec-lbl"><span>Choose Option</span><span class="dt-ret-req-pill" id="dtRetTypeBadge">Required</span></div>' +
                        '<div class="dt-ret-toggle">' +
                            '<button type="button" class="dt-ret-seg" data-type="Return">' + SVG_RETURN + '<span>Return</span></button>' +
                            '<button type="button" class="dt-ret-seg" data-type="Exchange">' + SVG_EXCHANGE + '<span>Exchange</span></button>' +
                        '</div>' +
                    '</div>' +
                    '<div>' +
                        '<div class="dt-ret-sec-lbl"><span>Select Reason</span><span class="dt-ret-req-pill" id="dtRetReasonBadge">Required</span></div>' +
                        '<div class="dt-ret-chips">' +
                            reasons.map(function (r) {
                                return '<button type="button" class="dt-ret-chip" data-val="' + esc(r) + '">' + esc(r) + '</button>';
                            }).join('') +
                        '</div>' +
                    '</div>' +
                    '<div class="dt-ret-prog-box">' +
                        '<div class="dt-ret-prog-top"><span>Verification Proofs</span><span id="dtRetProgText">0 / 4 Done</span></div>' +
                        '<div class="dt-ret-prog-bar"><div class="dt-ret-prog-fill" id="dtRetProgFill"></div></div>' +
                    '</div>' +
                    '<div>' +
                        '<div class="dt-ret-sec-lbl"><span>3 Clear Photos</span></div>' +
                        '<div class="dt-ret-photos-grid">' + photosHtml + '</div>' +
                    '</div>' +
                    '<div>' +
                        '<div class="dt-ret-sec-lbl"><span>Opening Video</span></div>' +
                        videoHtml +
                    '</div>' +
                    '<div>' +
                        '<div class="dt-ret-sec-lbl"><span>Note (Optional)</span></div>' +
                        '<textarea id="dtLcNote" class="dt-ret-note" rows="2" placeholder="Write size, color or issue details..."></textarea>' +
                    '</div>' +
                    '<div class="dt-ret-policy" id="dtRetPolicyBox">' +
                        '<button type="button" class="dt-ret-policy-hd" id="dtRetPolicyBtn">' +
                            '<span>' + SVG_SHIELD + ' Return &amp; Exchange Policy</span>' +
                            SVG_CHEV +
                        '</button>' +
                        '<div class="dt-ret-policy-bd">' +
                            '<ul>' +
                                '<li><strong>3-Day Window:</strong> Request must be raised within 72 hours of delivery.</li>' +
                                '<li><strong>Mandatory Proof:</strong> 3 clear photos and 1 uncut opening video showing all sides &amp; shipping label are required.</li>' +
                                '<li><strong>Original Condition:</strong> Item must be unused with original tags &amp; packaging intact.</li>' +
                                '<li><strong>Team Verification:</strong> Our team inspects submitted proofs within 24–48 hours before approval &amp; pickup.</li>' +
                                '<li><strong>No Edited Clips:</strong> Cut, blurred or missing-label videos may be declined.</li>' +
                            '</ul>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
                '<div class="dt-ret-foot">' +
                    '<div class="dt-ret-foot-row">' +
                        '<button type="button" class="dt-ret-btn-ghost" id="dtLcCancelRet">Cancel</button>' +
                        '<button type="button" class="dt-ret-btn-submit" id="dtLcConfirmRet" disabled>Select Return / Exchange</button>' +
                    '</div>' +
                    '<div class="dt-ret-foot-note">' + SVG_SHIELD + '<span>3-Day Policy &bull; Clear Proof Verified Before Pickup</span></div>' +
                '</div>' +
            '</div>';

        document.body.appendChild(bd);

        var pBox = document.getElementById('dtRetPolicyBox');
        var pBtn = document.getElementById('dtRetPolicyBtn');
        if (pBox && pBtn) {
            pBtn.onclick = function () { pBox.classList.toggle('is-open'); };
        }

        function cleanupUrls() {
            Object.keys(localUrls).forEach(function (k) {
                try { URL.revokeObjectURL(localUrls[k]); } catch (_e) {}
            });
            localUrls = {};
        }
        function closeModal() {
            cleanupUrls();
            bd.remove();
        }
        function refreshProgress() {
            var count = SLOTS.filter(function (s) { return Boolean(uploaded[s.key]); }).length;
            var anyBusy = SLOTS.some(function (s) { return Boolean(uploading[s.key]); });
            var pt = document.getElementById('dtRetProgText');
            var pf = document.getElementById('dtRetProgFill');
            var sub = document.getElementById('dtLcConfirmRet');
            var tb = document.getElementById('dtRetTypeBadge');
            var rb = document.getElementById('dtRetReasonBadge');
            if (tb) {
                tb.textContent = reqType ? reqType : 'Required';
                tb.className = 'dt-ret-req-pill' + (reqType ? ' ok' : '');
            }
            if (rb) {
                rb.textContent = selectedReason ? 'Selected' : 'Required';
                rb.className = 'dt-ret-req-pill' + (selectedReason ? ' ok' : '');
            }
            if (pt) pt.textContent = count + ' / 4 Done' + (count === 4 ? ' ✓' : '');
            if (pf) pf.style.width = (count * 25) + '%';
            if (sub) {
                if (anyBusy) {
                    sub.disabled = true;
                    sub.textContent = 'Uploading...';
                } else if (!reqType) {
                    sub.disabled = true;
                    sub.textContent = 'Select Return / Exchange';
                } else if (!selectedReason) {
                    sub.disabled = true;
                    sub.textContent = 'Select Reason';
                } else if (count < 4) {
                    sub.disabled = true;
                    sub.textContent = 'Upload Proofs (' + count + '/4)';
                } else {
                    sub.disabled = false;
                    sub.textContent = 'Submit ' + reqType;
                }
            }
        }

        function setCardStatus(slotKey, cls, msg, pct) {
            var card = document.getElementById('dtRetCard-' + slotKey);
            var stat = document.getElementById('dtRetStat-' + slotKey);
            var bar = document.getElementById('dtRetBar-' + slotKey);
            var num = document.getElementById('dtRetNum-' + slotKey);
            var rm = document.getElementById('dtRetRm-' + slotKey);
            if (card) {
                card.classList.remove('is-done', 'is-err');
                if (cls) card.classList.add(cls);
            }
            if (stat) {
                stat.className = 'dt-ret-stat' + (cls === 'is-done' ? ' ok' : cls === 'is-err' ? ' err' : '');
                stat.textContent = msg || '';
            }
            if (bar) {
                if (typeof pct === 'number' && pct >= 0 && pct < 100) {
                    bar.style.display = 'block';
                    bar.firstChild.style.width = pct + '%';
                } else {
                    bar.style.display = 'none';
                }
            }
            if (num) {
                var slotDef = SLOTS.find(function (x) { return x.key === slotKey; });
                num.innerHTML = cls === 'is-done' ? SVG_CHECK : (slotDef ? slotDef.step : '•');
            }
            if (rm) rm.style.display = cls === 'is-done' ? 'inline-flex' : 'none';
        }

        function handleFileSelected(slotDef, file) {
            if (!file) return;
            var isVid = slotDef.kind === 'video';
            var maxBytes = isVid ? 60 * 1024 * 1024 : 10 * 1024 * 1024;
            if (file.size > maxBytes) {
                setCardStatus(slotDef.key, 'is-err', isVid ? 'File too large' : 'Photo too large');
                return;
            }
            if (localUrls[slotDef.key]) {
                try { URL.revokeObjectURL(localUrls[slotDef.key]); } catch (_e) {}
            }
            var objUrl = URL.createObjectURL(file);
            localUrls[slotDef.key] = objUrl;
            var prev = document.getElementById('dtRetPrev-' + slotDef.key);
            var vidDur = '';
            if (prev) {
                prev.style.display = 'block';
                if (isVid) {
                    prev.innerHTML = '<video class="dt-ret-video-prev" controls playsinline preload="metadata" src="' + objUrl + '"></video>';
                    var ve = prev.querySelector('video');
                    if (ve) {
                        ve.onloadedmetadata = function () {
                            vidDur = fmtDur(ve.duration);
                            if (uploaded[slotDef.key] && vidDur) {
                                setCardStatus(slotDef.key, 'is-done', 'Ready • ' + vidDur + ' • ' + fmtBytes(file.size));
                            }
                        };
                    }
                } else {
                    prev.innerHTML = '<img class="dt-ret-preview" src="' + objUrl + '" alt="' + esc(slotDef.title) + '">';
                }
            }

            uploading[slotDef.key] = true;
            delete uploaded[slotDef.key];
            setCardStatus(slotDef.key, '', isVid ? 'Preparing...' : 'Optimizing...', 8);
            refreshProgress();

            var work = isVid ? Promise.resolve(file) : compressPhoto(file);
            work.then(function (readyFile) {
                if (isVid && readyFile.size > 4 * 1024 * 1024) {
                    return uploadVideoChunked(ordNo, readyFile, function (pct, lbl) {
                        setCardStatus(slotDef.key, '', (lbl || 'Uploading') + ' ' + pct + '%', pct);
                    });
                }
                var fd = new FormData();
                fd.append('order_id', ordNo);
                fd.append('slot', slotDef.key);
                fd.append('csrf_token', getCsrfToken());
                fd.append('file', readyFile, readyFile.name || (slotDef.key + (isVid ? '.mp4' : '.jpg')));
                return xhrUploadForm('/api/orders.php?action=return_upload_evidence', fd, function (pct) {
                    setCardStatus(slotDef.key, '', pct + '%', pct);
                });
            })
                .then(function (resp) {
                    uploaded[slotDef.key] = {
                        slot: slotDef.key,
                        label: resp.label || slotDef.title,
                        file_key: resp.file_key,
                        url: resp.url,
                        content_type: resp.content_type,
                        size_bytes: resp.size_bytes,
                        filename: resp.filename,
                    };
                    var pickBtn = bd.querySelector('[data-pick="' + slotDef.key + '"]');
                    if (pickBtn) pickBtn.innerHTML = SVG_RETRY + '<span>' + (isVid ? 'Change Video' : 'Retake') + '</span>';
                    setCardStatus(
                        slotDef.key,
                        'is-done',
                        'Uploaded' + (vidDur ? ' • ' + vidDur : '') + ' • ' + fmtBytes(resp.size_bytes || file.size),
                        100
                    );
                })
                .catch(function (err) {
                    delete uploaded[slotDef.key];
                    setCardStatus(slotDef.key, 'is-err', (err && err.message) || 'Retry upload');
                    notify((err && err.message) || 'Upload failed.', 'error');
                })
                .finally(function () {
                    uploading[slotDef.key] = false;
                    refreshProgress();
                });
        }

        bd.addEventListener('click', function (e) { if (e.target === bd) closeModal(); });
        bd.querySelector('.dt-ret-close').onclick = closeModal;
        document.getElementById('dtLcCancelRet').onclick = closeModal;

        bd.querySelectorAll('.dt-ret-seg').forEach(function (s) {
            s.onclick = function () {
                bd.querySelectorAll('.dt-ret-seg').forEach(function (x) { x.classList.remove('is-active'); });
                s.classList.add('is-active');
                reqType = s.getAttribute('data-type') || '';
                refreshProgress();
            };
        });
        bd.querySelectorAll('.dt-ret-chip').forEach(function (c) {
            c.onclick = function () {
                bd.querySelectorAll('.dt-ret-chip').forEach(function (x) { x.classList.remove('is-active'); });
                c.classList.add('is-active');
                selectedReason = c.getAttribute('data-val') || '';
                refreshProgress();
            };
        });

        SLOTS.forEach(function (s) {
            var pick = bd.querySelector('[data-pick="' + s.key + '"]');
            var inp = document.getElementById('dtRetFile-' + s.key);
            var rm = document.getElementById('dtRetRm-' + s.key);
            if (pick && inp) {
                pick.onclick = function () { inp.value = ''; inp.click(); };
                inp.onchange = function () {
                    var f = inp.files && inp.files[0];
                    if (f) handleFileSelected(s, f);
                };
            }
            if (rm) {
                rm.onclick = function () {
                    delete uploaded[s.key];
                    if (localUrls[s.key]) {
                        try { URL.revokeObjectURL(localUrls[s.key]); } catch (_e) {}
                        delete localUrls[s.key];
                    }
                    var prev = document.getElementById('dtRetPrev-' + s.key);
                    if (prev) { prev.style.display = 'none'; prev.innerHTML = ''; }
                    if (pick) pick.innerHTML = s.kind === 'video' ? SVG_VID + '<span>Upload Video</span>' : SVG_CAM + '<span>Upload</span>';
                    setCardStatus(s.key, '', '');
                    refreshProgress();
                };
            }
        });

        document.getElementById('dtLcConfirmRet').onclick = function () {
            var btn = this;
            if (!reqType) {
                notify('Please choose Return or Exchange first.', 'error');
                return;
            }
            if (!selectedReason) {
                notify('Please select a reason.', 'error');
                return;
            }
            var evList = SLOTS.map(function (s) { return uploaded[s.key]; }).filter(Boolean);
            if (evList.length < 4) {
                notify('Please upload all 3 photos and the opening video.', 'error');
                return;
            }
            var note = String((document.getElementById('dtLcNote') && document.getElementById('dtLcNote').value) || '').trim();
            btn.disabled = true;
            btn.textContent = 'Submitting...';
            var headers = { 'Content-Type': 'application/json' };
            var csrf = getCsrfToken();
            if (csrf) headers['X-CSRF-Token'] = csrf;
            fetch('/api/orders.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: headers,
                body: JSON.stringify({
                    action: 'return_request',
                    order_id: ordNo,
                    request_type: reqType,
                    reason: selectedReason,
                    note: note,
                    evidence: evList,
                    csrf_token: csrf,
                }),
            })
                .then(function (r) {
                    return r.json().then(function (d) { return { ok: r.ok, d: d }; });
                })
                .then(function (res) {
                    if (res.ok && res.d && res.d.success) {
                        closeModal();
                        notify(res.d.message || reqType + ' request submitted!', 'success');
                        if (typeof opts.onSubmitted === 'function') opts.onSubmitted(res.d);
                    } else {
                        btn.disabled = false;
                        refreshProgress();
                        notify((res.d && (res.d.message || res.d.error)) || 'Could not submit request.', 'error');
                    }
                })
                .catch(function () {
                    btn.disabled = false;
                    refreshProgress();
                    notify('Network error submitting request.', 'error');
                });
        };
    }

    window.DT_RETURN_UI = {
        open: openReturnEvidenceModal,
        viewProofs: openReturnProofViewer,
    };
    window.dtOpenReturnEvidenceModal = openReturnEvidenceModal;
    window.dtOpenReturnProofViewer = openReturnProofViewer;
})();

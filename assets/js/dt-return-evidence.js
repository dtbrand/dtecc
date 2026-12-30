/* ═══════════════════════════════════════════════════════════════════
 * DT Brand's — Unified Return & Exchange Evidence Upload Module
 * Shared by ALL roles: Customer (account.html), Reseller, Retailer & Wholesale
 * Real Cloudflare R2/KV Multipart + Chunked Video Upload & D1 Persistence
 * ═══════════════════════════════════════════════════════════════════ */
(function () {
    'use strict';

    var SLOTS = [
        {
            key: 'parcel_label',
            kind: 'photo',
            step: '1',
            title: 'Packed Parcel + Label',
            desc: 'Full packed parcel photo with shipping label & AWB clearly visible',
            accept: 'image/jpeg,image/png,image/webp',
            hint: 'JPG / PNG / WebP • Max 10 MB',
        },
        {
            key: 'product_full',
            kind: 'photo',
            step: '2',
            title: 'Full Product Photo',
            desc: 'Complete product opened flat in bright, clear light',
            accept: 'image/jpeg,image/png,image/webp',
            hint: 'JPG / PNG / WebP • Max 10 MB',
        },
        {
            key: 'defect_detail',
            kind: 'photo',
            step: '3',
            title: 'Damage / Size / Color',
            desc: 'Clear close-up photo showing defect, wrong size tag or color',
            accept: 'image/jpeg,image/png,image/webp',
            hint: 'JPG / PNG / WebP • Max 10 MB',
        },
        {
            key: 'unboxing_video',
            kind: 'video',
            step: '4',
            title: 'Clear Opening Video',
            desc: 'Uncut video showing all sides of parcel, clear shipping label, opening & full product',
            accept: 'video/mp4,video/webm,video/quicktime',
            hint: 'MP4 / WebM / MOV • Max 60 MB',
        },
    ];

    var CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB chunks match server RETURN_CHUNK_BYTES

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
        if (document.getElementById('dtRetEvStyles')) return;
        var st = document.createElement('style');
        st.id = 'dtRetEvStyles';
        st.textContent =
            '.dt-ret-bd{position:fixed;inset:0;background:rgba(15,12,8,0.68);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);display:flex;align-items:flex-end;justify-content:center;padding:0;z-index:2000500;font-family:"Plus Jakarta Sans",Inter,-apple-system,BlinkMacSystemFont,sans-serif;}' +
            '@media(min-width:640px){.dt-ret-bd{align-items:center;padding:18px;}}' +
            '.dt-ret-sheet{width:100%;max-width:560px;max-height:94dvh;display:flex;flex-direction:column;background:#fffdf8;border:1.5px solid #d4af37;border-radius:22px 22px 0 0;box-shadow:0 -12px 48px rgba(0,0,0,0.34);overflow:hidden;color:#181512;}' +
            '@media(min-width:640px){.dt-ret-sheet{border-radius:20px;max-height:90dvh;box-shadow:0 28px 70px rgba(0,0,0,0.38);}}' +
            '.dt-ret-head{flex-shrink:0;display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:15px 16px 12px;background:linear-gradient(180deg,#fffaf0 0%,#fffdf8 100%);border-bottom:1px solid #ece3ce;}' +
            '.dt-ret-title{margin:0;font-family:"Cinzel",Georgia,serif;font-size:1.05rem;font-weight:800;color:#1f1912;letter-spacing:0.02em;}' +
            '.dt-ret-sub{font-size:0.76rem;font-weight:600;color:#6b5e4b;margin-top:3px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;}' +
            '.dt-ret-win{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;background:#ecfdf5;border:1px solid #86efac;color:#065f46;font-size:0.68rem;font-weight:800;}' +
            '.dt-ret-close{flex-shrink:0;width:34px;height:34px;border-radius:50%;border:1px solid rgba(197,168,89,0.5);background:#fff;color:#241b0f;font-size:22px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;}' +
            '.dt-ret-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:14px 16px 18px;}' +
            '.dt-ret-toggle{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:13px;}' +
            '.dt-ret-seg{min-height:40px;border-radius:11px;border:1.4px solid rgba(197,168,89,0.5);background:#fff;color:#4f412e;font-size:0.80rem;font-weight:800;cursor:pointer;transition:all 0.16s ease;}' +
            '.dt-ret-seg.is-active{background:linear-gradient(135deg,#065f46 0%,#047857 100%);border-color:#059669;color:#ecfdf5;box-shadow:0 4px 12px rgba(4,120,87,0.25);}' +
            '.dt-ret-lbl{font-size:0.69rem;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;color:#7c5c19;margin:0 0 7px;}' +
            '.dt-ret-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px;}' +
            '.dt-ret-chip{padding:7px 11px;border-radius:999px;border:1.2px solid rgba(197,168,89,0.48);background:#fff;color:#3f362a;font-size:0.74rem;font-weight:700;cursor:pointer;}' +
            '.dt-ret-chip.is-active{background:linear-gradient(135deg,#1d1710 0%,#4b3918 65%,#8a681f 100%);color:#fef3c7;border-color:#d4af37;}' +
            '.dt-ret-prog-box{background:linear-gradient(135deg,#1d1710 0%,#342815 100%);border:1.2px solid rgba(212,175,55,0.5);border-radius:13px;padding:11px 12px;color:#fffdf7;margin-bottom:12px;}' +
            '.dt-ret-prog-top{display:flex;justify-content:space-between;align-items:center;font-size:0.76rem;font-weight:800;margin-bottom:6px;}' +
            '.dt-ret-prog-bar{height:7px;border-radius:999px;background:rgba(255,255,255,0.16);overflow:hidden;}' +
            '.dt-ret-prog-fill{height:100%;width:0%;border-radius:999px;background:linear-gradient(90deg,#d4af37 0%,#34d399 100%);transition:width 0.25s ease;}' +
            '.dt-ret-photos-grid{display:grid;grid-template-columns:1fr;gap:9px;margin-bottom:10px;}' +
            '@media(min-width:460px){.dt-ret-photos-grid{grid-template-columns:repeat(3,minmax(0,1fr));}}' +
            '.dt-ret-card{border:1.4px dashed #d4c298;background:#ffffff;border-radius:13px;padding:10px;display:flex;flex-direction:column;gap:7px;transition:all 0.18s ease;position:relative;}' +
            '.dt-ret-card.is-done{border-style:solid;border-color:#16a34a;background:#f4fdf7;}' +
            '.dt-ret-card.is-err{border-style:solid;border-color:#dc2626;background:#fef2f2;}' +
            '.dt-ret-card.is-video{border-color:#8a681f;background:linear-gradient(180deg,#fffaf0 0%,#ffffff 100%);}' +
            '.dt-ret-card-top{display:flex;align-items:flex-start;gap:8px;}' +
            '.dt-ret-num{flex-shrink:0;width:22px;height:22px;border-radius:50%;background:#faf3e0;border:1px solid #d4af37;color:#785912;font-size:0.70rem;font-weight:900;display:flex;align-items:center;justify-content:center;}' +
            '.dt-ret-card.is-done .dt-ret-num{background:#16a34a;border-color:#16a34a;color:#fff;}' +
            '.dt-ret-ctitle{font-size:0.78rem;font-weight:800;color:#181512;line-height:1.25;}' +
            '.dt-ret-cdesc{font-size:0.68rem;color:#64748b;line-height:1.3;margin-top:1px;}' +
            '.dt-ret-preview{width:100%;aspect-ratio:4/3;border-radius:9px;object-fit:cover;background:#f1ece1;border:1px solid #e5dcc6;display:block;}' +
            '.dt-ret-video-prev{width:100%;max-height:200px;border-radius:10px;background:#0f0d0a;border:1px solid #d4af37;display:block;}' +
            '.dt-ret-checklist{display:flex;flex-wrap:wrap;gap:5px;margin:2px 0;}' +
            '.dt-ret-ck{display:inline-flex;align-items:center;gap:3px;padding:3px 7px;border-radius:999px;background:#faf5e8;border:1px solid #e4d4ac;color:#6b4e13;font-size:0.64rem;font-weight:800;}' +
            '.dt-ret-up-row{display:flex;gap:6px;align-items:center;}' +
            '.dt-ret-pick{flex:1;min-height:36px;border-radius:9px;border:1.2px solid #b38c3f;background:#faf5e8;color:#6b4e13;font-size:0.73rem;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:0 10px;}' +
            '.dt-ret-pick.is-video{background:linear-gradient(135deg,#1d1710 0%,#4b3918 100%);color:#fef3c7;border-color:#d4af37;}' +
            '.dt-ret-rm{min-height:36px;padding:0 9px;border-radius:9px;border:1px solid #fecaca;background:#fef2f2;color:#b91c1c;font-size:0.71rem;font-weight:800;cursor:pointer;}' +
            '.dt-ret-bar{height:5px;border-radius:999px;background:#e5e7eb;overflow:hidden;}' +
            '.dt-ret-bar > i{display:block;height:100%;width:0%;background:linear-gradient(90deg,#d4af37,#059669);transition:width 0.15s ease;}' +
            '.dt-ret-stat{font-size:0.67rem;font-weight:700;color:#475569;display:flex;justify-content:space-between;gap:6px;align-items:center;}' +
            '.dt-ret-stat.ok{color:#15803d;}' +
            '.dt-ret-stat.err{color:#b91c1c;}' +
            '.dt-ret-note{width:100%;box-sizing:border-box;border-radius:11px;border:1.3px solid #dfd3b8;padding:9px 11px;font-size:14px;background:#fff;color:#1f1912;resize:vertical;margin-top:4px;}' +
            '.dt-ret-foot{flex-shrink:0;padding:11px 16px calc(12px + env(safe-area-inset-bottom,0px));background:#fffaf0;border-top:1px solid #ece3ce;display:grid;grid-template-columns:1fr 1.65fr;gap:9px;}' +
            '.dt-ret-btn-ghost{min-height:44px;border-radius:999px;border:1.2px solid rgba(197,168,89,0.55);background:#fff;color:#4f412e;font-size:0.83rem;font-weight:800;cursor:pointer;}' +
            '.dt-ret-btn-submit{min-height:44px;border-radius:999px;border:1px solid #065f46;background:linear-gradient(135deg,#059669 0%,#047857 100%);color:#fff;font-size:0.83rem;font-weight:800;cursor:pointer;box-shadow:0 4px 14px rgba(4,120,87,0.28);}' +
            '.dt-ret-btn-submit:disabled{background:#d6d0c4;border-color:#c5beae;color:#6b6358;box-shadow:none;cursor:not-allowed;}' +
            '.dt-ret-badge{display:inline-flex;align-items:center;gap:4px;padding:4px 9px;border-radius:999px;background:#ecfdf5;border:1px solid #86efac;color:#065f46;font-size:0.70rem;font-weight:800;cursor:pointer;}' +
            '.dt-ret-pv-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:9px;margin-bottom:12px;}' +
            '.dt-ret-pv-item{border:1px solid #e7dec9;border-radius:11px;overflow:hidden;background:#fff;text-decoration:none;color:#181512;}' +
            '.dt-ret-pv-item img{width:100%;aspect-ratio:4/3;object-fit:cover;display:block;}' +
            '.dt-ret-pv-cap{padding:5px 7px;font-size:0.68rem;font-weight:800;background:#faf5e8;border-top:1px solid #ece3ce;}';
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
                    reject(new Error((body && (body.message || body.error)) || 'Upload failed (HTTP ' + xhr.status + ')'));
                }
            };
            xhr.onerror = function () { reject(new Error('Network error during upload. Please retry.')); };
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
                    onProgress(97, 'Finalizing...');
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
                            if (!r.ok || !d.success) throw new Error((d && d.message) || 'Could not finalize video.');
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
                    '<button type="button" class="dt-ret-close" aria-label="Close">&times;</button>' +
                '</div>' +
                '<div class="dt-ret-body">' +
                    '<div style="font-size:0.80rem;color:#334155;margin-bottom:12px;padding:9px 11px;background:#faf5e8;border:1px solid #e7dec9;border-radius:10px;">' + esc(retObj.reason || '') + '</div>' +
                    (photos.length
                        ? '<div class="dt-ret-lbl">Uploaded Photos (' + photos.length + ')</div><div class="dt-ret-pv-grid">' +
                          photos.map(function (p) {
                              return '<a class="dt-ret-pv-item" href="' + esc(p.url || '') + '" target="_blank" rel="noopener noreferrer">' +
                                  '<img src="' + esc(p.url || '') + '" alt="' + esc(p.label || p.slot) + '" loading="lazy">' +
                                  '<div class="dt-ret-pv-cap">' + esc(p.label || p.slot) + '</div></a>';
                          }).join('') + '</div>'
                        : '') +
                    (vids.length
                        ? '<div class="dt-ret-lbl">Opening / Unboxing Video</div>' +
                          vids.map(function (v) {
                              return '<video class="dt-ret-video-prev" controls playsinline preload="metadata" src="' + esc(v.url || '') + '"></video>' +
                                  '<div style="font-size:0.70rem;color:#64748b;margin-top:4px;">' + esc(v.label || 'Opening Video') + ' &bull; ' + fmtBytes(v.size_bytes) + '</div>';
                          }).join('')
                        : '') +
                    (!photos.length && !vids.length ? '<div style="text-align:center;color:#64748b;padding:20px;">No uploaded proofs linked to this request.</div>' : '') +
                '</div>' +
                '<div class="dt-ret-foot" style="grid-template-columns:1fr;"><button type="button" class="dt-ret-btn-ghost" data-close-pv>Close</button></div>' +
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
        var reqType = 'Return';
        var reasons = ['Damaged / Defective Piece', 'Wrong Color / Size Received', 'Incomplete Full Set', 'Quality Issue'];
        var selectedReason = reasons[0];
        var uploaded = {}; // slot -> { file_key, url, content_type, size_bytes, filename, label }
        var uploading = {}; // slot -> bool
        var localUrls = {}; // slot -> objectURL

        var bd = document.createElement('div');
        bd.id = 'dtLifecycleModalBd';
        bd.className = 'dt-ret-bd';

        function buildSlotCard(s) {
            var isVid = s.kind === 'video';
            return (
                '<div class="dt-ret-card' + (isVid ? ' is-video' : '') + '" id="dtRetCard-' + s.key + '">' +
                    '<div class="dt-ret-card-top">' +
                        '<span class="dt-ret-num" id="dtRetNum-' + s.key + '">' + s.step + '</span>' +
                        '<div style="min-width:0;flex:1;">' +
                            '<div class="dt-ret-ctitle">' + esc(s.title) + ' *</div>' +
                            '<div class="dt-ret-cdesc">' + esc(s.desc) + '</div>' +
                        '</div>' +
                    '</div>' +
                    (isVid
                        ? '<div class="dt-ret-checklist">' +
                              '<span class="dt-ret-ck">&#10003; All 6 Sides</span>' +
                              '<span class="dt-ret-ck">&#10003; Clear Label</span>' +
                              '<span class="dt-ret-ck">&#10003; Uncut Opening</span>' +
                              '<span class="dt-ret-ck">&#10003; Full Product</span>' +
                          '</div>'
                        : '') +
                    '<div id="dtRetPrev-' + s.key + '" style="display:none;"></div>' +
                    '<div class="dt-ret-bar" id="dtRetBar-' + s.key + '" style="display:none;"><i></i></div>' +
                    '<div class="dt-ret-stat" id="dtRetStat-' + s.key + '"><span>' + esc(s.hint) + '</span></div>' +
                    '<input type="file" id="dtRetFile-' + s.key + '" accept="' + s.accept + '" style="display:none;">' +
                    '<div class="dt-ret-up-row">' +
                        '<button type="button" class="dt-ret-pick' + (isVid ? ' is-video' : '') + '" data-pick="' + s.key + '">' +
                            (isVid ? '&#127909; Upload Opening Video' : '&#128247; Upload Photo') +
                        '</button>' +
                        '<button type="button" class="dt-ret-rm" data-rm="' + s.key + '" id="dtRetRm-' + s.key + '" style="display:none;">Remove</button>' +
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
                    '<button type="button" class="dt-ret-close" aria-label="Close">&times;</button>' +
                '</div>' +
                '<div class="dt-ret-body">' +
                    '<div class="dt-ret-toggle">' +
                        '<button type="button" class="dt-ret-seg is-active" data-type="Return">Return &amp; Refund</button>' +
                        '<button type="button" class="dt-ret-seg" data-type="Exchange">Exchange Piece/Set</button>' +
                    '</div>' +
                    '<div class="dt-ret-lbl">Select Reason</div>' +
                    '<div class="dt-ret-chips">' +
                        reasons.map(function (r, i) {
                            return '<button type="button" class="dt-ret-chip' + (i === 0 ? ' is-active' : '') + '" data-val="' + esc(r) + '">' + esc(r) + '</button>';
                        }).join('') +
                    '</div>' +
                    '<div class="dt-ret-prog-box">' +
                        '<div class="dt-ret-prog-top"><span>Required Verification Proofs</span><span id="dtRetProgText">0 / 4 Uploaded</span></div>' +
                        '<div class="dt-ret-prog-bar"><div class="dt-ret-prog-fill" id="dtRetProgFill"></div></div>' +
                    '</div>' +
                    '<div class="dt-ret-lbl">3 Clear Photos Required</div>' +
                    '<div class="dt-ret-photos-grid">' + photosHtml + '</div>' +
                    '<div class="dt-ret-lbl" style="margin-top:4px;">1 Clear Opening Video Required</div>' +
                    videoHtml +
                    '<div class="dt-ret-lbl" style="margin-top:12px;">Additional Note (Optional)</div>' +
                    '<textarea id="dtLcNote" class="dt-ret-note" rows="2" placeholder="Describe the issue clearly (size, color, defect details)..."></textarea>' +
                '</div>' +
                '<div class="dt-ret-foot">' +
                    '<button type="button" class="dt-ret-btn-ghost" id="dtLcCancelRet">Cancel</button>' +
                    '<button type="button" class="dt-ret-btn-submit" id="dtLcConfirmRet" disabled>Upload Proofs (0/4)</button>' +
                '</div>' +
            '</div>';

        document.body.appendChild(bd);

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
            if (pt) pt.textContent = count + ' / 4 Uploaded' + (count === 4 ? ' ✓ Ready' : '');
            if (pf) pf.style.width = (count * 25) + '%';
            if (sub) {
                if (anyBusy) {
                    sub.disabled = true;
                    sub.textContent = 'Uploading...';
                } else if (count < 4) {
                    sub.disabled = true;
                    sub.textContent = 'Upload Proofs (' + count + '/4)';
                } else {
                    sub.disabled = false;
                    sub.textContent = 'Submit ' + reqType + ' Request';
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
                stat.textContent = msg;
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
                num.innerHTML = cls === 'is-done' ? '&#10003;' : (slotDef ? slotDef.step : '•');
            }
            if (rm) rm.style.display = cls === 'is-done' ? 'inline-flex' : 'none';
        }

        function handleFileSelected(slotDef, file) {
            if (!file) return;
            var isVid = slotDef.kind === 'video';
            var maxBytes = isVid ? 60 * 1024 * 1024 : 10 * 1024 * 1024;
            if (file.size > maxBytes) {
                setCardStatus(slotDef.key, 'is-err', isVid ? 'Video exceeds 60 MB limit.' : 'Photo exceeds 10 MB limit.');
                return;
            }
            if (isVid && !/\.(mp4|webm|mov|m4v)$/i.test(file.name || '') && !/^video\//i.test(file.type || '')) {
                setCardStatus(slotDef.key, 'is-err', 'Please select MP4, WebM or MOV video.');
                return;
            }
            if (!isVid && !/^image\/(jpeg|png|webp)$/i.test(file.type || '') && !/\.(jpe?g|png|webp)$/i.test(file.name || '')) {
                setCardStatus(slotDef.key, 'is-err', 'Please select JPG, PNG or WebP photo.');
                return;
            }
            // Instant local preview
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
                                setCardStatus(slotDef.key, 'is-done', 'Uploaded ✓ ' + vidDur + ' • ' + fmtBytes(file.size));
                            }
                        };
                    }
                } else {
                    prev.innerHTML = '<img class="dt-ret-preview" src="' + objUrl + '" alt="' + esc(slotDef.title) + '">';
                }
            }

            uploading[slotDef.key] = true;
            delete uploaded[slotDef.key];
            setCardStatus(slotDef.key, '', isVid ? 'Preparing video...' : 'Optimizing photo...', 8);
            refreshProgress();

            var work = isVid ? Promise.resolve(file) : compressPhoto(file);
            work.then(function (readyFile) {
                if (isVid && readyFile.size > 4 * 1024 * 1024) {
                    return uploadVideoChunked(ordNo, readyFile, function (pct, lbl) {
                        setCardStatus(slotDef.key, '', (lbl || 'Uploading...') + ' ' + pct + '%', pct);
                    });
                }
                var fd = new FormData();
                fd.append('order_id', ordNo);
                fd.append('slot', slotDef.key);
                fd.append('csrf_token', getCsrfToken());
                fd.append('file', readyFile, readyFile.name || (slotDef.key + (isVid ? '.mp4' : '.jpg')));
                return xhrUploadForm('/api/orders.php?action=return_upload_evidence', fd, function (pct) {
                    setCardStatus(slotDef.key, '', 'Uploading... ' + pct + '%', pct);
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
                    if (pickBtn) pickBtn.innerHTML = isVid ? '&#128260; Change Video' : '&#128260; Retake';
                    setCardStatus(
                        slotDef.key,
                        'is-done',
                        'Uploaded ✓ ' + (vidDur ? vidDur + ' • ' : '') + fmtBytes(resp.size_bytes || file.size),
                        100
                    );
                })
                .catch(function (err) {
                    delete uploaded[slotDef.key];
                    setCardStatus(slotDef.key, 'is-err', (err && err.message) || 'Upload failed. Tap to retry.');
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
                reqType = s.getAttribute('data-type') || 'Return';
                refreshProgress();
            };
        });
        bd.querySelectorAll('.dt-ret-chip').forEach(function (c) {
            c.onclick = function () {
                bd.querySelectorAll('.dt-ret-chip').forEach(function (x) { x.classList.remove('is-active'); });
                c.classList.add('is-active');
                selectedReason = c.getAttribute('data-val') || reasons[0];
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
                    if (pick) pick.innerHTML = s.kind === 'video' ? '&#127909; Upload Opening Video' : '&#128247; Upload Photo';
                    setCardStatus(s.key, '', s.hint);
                    refreshProgress();
                };
            }
        });

        document.getElementById('dtLcConfirmRet').onclick = function () {
            var btn = this;
            var evList = SLOTS.map(function (s) { return uploaded[s.key]; }).filter(Boolean);
            if (evList.length < 4) {
                notify('Please upload all 3 photos and the opening video first.', 'error');
                return;
            }
            var note = String((document.getElementById('dtLcNote') && document.getElementById('dtLcNote').value) || '').trim();
            btn.disabled = true;
            btn.textContent = 'Submitting Request...';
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
                        notify(res.d.message || reqType + ' request submitted with 3 photos & opening video!', 'success');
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

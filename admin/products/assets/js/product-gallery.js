/**
 * product-gallery.js — Product Media Studio (cover photo, gallery, video, video links)
 * DT Brand's & Jai Hanuman Tex
 *
 * Every file picked here is uploaded to /api/upload.php, and the URL the server
 * returns is the only value the save path reads (window.dtCollectMedia).
 *
 * The previous version never uploaded a video at all: it made a local blob with
 * URL.createObjectURL(file) and toasted "video(s) added successfully", so the
 * clip existed only until the page was closed. The gallery kept its base64
 * preview when an upload failed, which the form then posted into a
 * VARCHAR(255) column. Both are fixed here: nothing is reported as attached
 * unless the server confirmed it.
 */
(function () {
    'use strict';

    // api/upload.php allows exactly these, so the browser refuses the rest up
    // front instead of after a wasted upload.
    var IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/bmp'];
    var VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'];
    var VIDEO_FILE_EXT = /\.(mp4|webm|mov|m4v)$/i;

    function toast(msg) {
        if (typeof window.showToast === 'function') {
            window.showToast(msg);
        }
    }

    function sizeLabel(bytes) {
        return bytes > 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(2) + ' MB' : Math.round(bytes / 1024) + ' KB';
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    /** POST one file via fast chunked dtSmartUploadMedia (Wave 229) with fallback to /api/upload.php. */
    function dtUpload(file, onProgress) {
        if (typeof window.dtSmartUploadMedia === 'function') {
            return window
                .dtSmartUploadMedia(file, {
                    onProgress: typeof onProgress === 'function' ? onProgress : undefined,
                })
                .then(function (res) {
                    var payload = (res && res.payload) || {};
                    var opt = (res && res.opt) || { optimized: false, savedPct: 0 };
                    var url = payload.url || payload.public_url || '';
                    if (!url) {
                        throw new Error(payload.message || 'The server rejected the file.');
                    }
                    if (opt.optimized && opt.savedPct > 0) {
                        toast(
                            'Optimized ' +
                                sizeLabel(opt.originalSize) +
                                ' -> ' +
                                sizeLabel(opt.optimizedSize) +
                                ' (-' +
                                opt.savedPct +
                                '%)'
                        );
                    }
                    return url;
                });
        }
        var prep =
            typeof window.dtOptimizeMediaFile === 'function'
                ? window.dtOptimizeMediaFile(file)
                : Promise.resolve({ file: file, optimized: false, savedPct: 0 });
        return prep
            .then(function (opt) {
                var fd = new FormData();
                fd.append('file', opt.file || file);
                return fetch('/api/upload.php', { method: 'POST', body: fd, credentials: 'same-origin' })
                    .then(function (r) {
                        return r.json().catch(function () {
                            throw new Error(
                                r.status === 401 || r.status === 403
                                    ? 'You are signed out of the admin — sign in again and retry.'
                                    : 'The server did not return a valid response (HTTP ' + r.status + ').'
                            );
                        });
                    })
                    .then(function (res) {
                        if (!res || !res.success || !res.url) {
                            throw new Error(res && res.message ? res.message : 'The server rejected the file.');
                        }
                        if (opt.optimized && opt.savedPct > 0) {
                            toast(
                                'Optimized ' +
                                    sizeLabel(opt.originalSize) +
                                    ' -> ' +
                                    sizeLabel(opt.optimizedSize) +
                                    ' (-' +
                                    opt.savedPct +
                                    '%)'
                            );
                        }
                        return res.url;
                    });
            });
    }
    window.dtUploadMedia = dtUpload;
    function rejectImage(file) {
        if (IMAGE_TYPES.indexOf(file.type) === -1) {
            return file.name + ': only JPG, PNG, WebP, AVIF, BMP or GIF can be stored.';
        }
        return '';
    }

    function rejectVideo(file) {
        var mime = String((file && file.type) || '').toLowerCase();
        var name = String((file && file.name) || '');
        if (VIDEO_TYPES.indexOf(mime) === -1 && !VIDEO_FILE_EXT.test(name)) {
            return (
                file.name +
                ': only MP4, WebM or MOV video can be stored (' +
                (file.type || 'unknown type') +
                ' is refused by the server).'
            );
        }
        return '';
    }

    var EMBED_HOSTS = [
        'youtube.com',
        'youtu.be',
        'instagram.com',
        'vimeo.com',
        'facebook.com',
        'fb.watch',
        'dailymotion.com',
    ];
    var VIDEO_EXT = /\.(mp4|webm|ogg|ogv|mov|m4v)(\?|#|$)/i;

    function hostOf(raw) {
        try {
            return new URL(raw, window.location.origin).hostname.toLowerCase().replace(/^www\./, '');
        } catch {
            return '';
        }
    }

    function isDirectVideoUrl(raw) {
        return VIDEO_EXT.test(raw) && EMBED_HOSTS.indexOf(hostOf(raw)) === -1;
    }
    /**
     * Browser mirror of ProductCatalog::embedUrl(). Returns a player URL, or ''
     * when the link cannot be embedded — an <iframe src> pointing at
     * youtube.com/watch is refused by YouTube itself.
     */
    function playerUrl(raw) {
        var u;
        try {
            u = new URL(raw, window.location.origin);
        } catch {
            return '';
        }
        var host = u.hostname.toLowerCase().replace(/^www\./, '');
        var m;

        if (host === 'youtu.be') {
            var id = u.pathname.replace(/^\//, '').split('/')[0];
            return id ? 'https://www.youtube.com/embed/' + encodeURIComponent(id) : '';
        }
        if (host === 'youtube.com' || host === 'm.youtube.com') {
            var v = u.searchParams.get('v');
            if (v) {
                return 'https://www.youtube.com/embed/' + encodeURIComponent(v);
            }
            m = u.pathname.match(/\/(shorts|embed|live)\/([^/?&]+)/);
            return m ? 'https://www.youtube.com/embed/' + encodeURIComponent(m[2]) : '';
        }
        if (host === 'instagram.com') {
            m = u.pathname.match(/\/(reel|reels|p|tv)\/([^/?&]+)/);
            if (!m) {
                return '';
            }
            return (
                'https://www.instagram.com/' +
                (m[1] === 'reels' ? 'reel' : m[1]) +
                '/' +
                encodeURIComponent(m[2]) +
                '/embed'
            );
        }
        if (host === 'vimeo.com' || host === 'player.vimeo.com') {
            m = u.pathname.match(/(\d+)/);
            return m ? 'https://player.vimeo.com/video/' + m[1] : '';
        }
        return '';
    }
    var TRASH_SVG =
        '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5">' +
        '<polyline points="3 6 5 6 21 6"></polyline>' +
        '<path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';

    function videoBadge(label) {
        return (
            '<span class="dt-video-hd-badge">' +
            '<svg viewBox="0 0 24 24" width="9" height="9" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> ' +
            esc(label || 'VIDEO') +
            '</span>'
        );
    }

    function buildVideoCard(opts) {
        var card = document.createElement('div');
        card.className = 'dt-video-item-card';
        card.innerHTML =
            '<div class="dt-video-card-thumb">' +
            opts.thumb +
            videoBadge(opts.badge) +
            '</div>' +
            '<div class="dt-video-card-meta">' +
            '<div class="dt-v-title" style="font-size:11.5px;font-weight:700;color:#181512;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
            esc(opts.title) +
            '</div>' +
            '<div class="dt-v-sub" style="font-size:10.5px;color:#646970;margin-bottom:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
            esc(opts.sub) +
            '</div>' +
            '<div style="display:flex;gap:6px;">' +
            '<button type="button" class="dt-btn-action-sm danger" onclick="removeVideoItem(this);">' +
            TRASH_SVG +
            '<span>Remove</span></button></div></div>';
        return card;
    }

    function buildGalleryCard(src) {
        var card = document.createElement('div');
        card.className = 'dt-gallery-card';
        card.innerHTML =
            '<div class="dt-gallery-img-wrap">' +
            '<img src="' +
            esc(src || '') +
            '" alt="Product angle">' +
            '<div class="dt-gallery-card-actions">' +
            '<button type="button" class="dt-gaction-btn make-main" title="Set as cover photo" onclick="setAsMainPhoto(this);">' +
            '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>' +
            '<span>Set Main</span></button>' +
            '<button type="button" class="dt-gaction-btn remove" title="Delete photo" onclick="removeGalleryPhoto(this);">' +
            '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>' +
            '</button></div></div>' +
            '<div class="dt-gallery-card-caption">Uploading…</div>';
        return card;
    }
    // ── 1. Cover photo ───────────────────────────────────────────────
    window.handleMainPhotoUpload = function (files) {
        if (!files || !files.length) {
            return;
        }
        var file = files[0];
        var why = rejectImage(file);
        if (why) {
            toast('Not uploaded — ' + why);
            return;
        }

        var mainImg = document.getElementById('mainPhotoImg');
        var previewWrap = document.getElementById('mainPhotoPreviewWrap');
        var dropzone = document.getElementById('mainPhotoDropzone');
        var dimLabel = document.getElementById('mainPhotoDim');
        var sizeStr = sizeLabel(file.size);

        var reader = new FileReader();
        reader.onload = function (e) {
            // Preview only. It is deliberately never written to data-server-url,
            // so a failed upload cannot be posted as if it were a stored photo.
            if (mainImg && !mainImg.getAttribute('data-server-url')) {
                mainImg.src = e.target.result;
            }
            if (previewWrap) {
                previewWrap.style.display = 'flex';
            }
            if (dropzone) {
                dropzone.style.display = 'none';
            }
        };
        reader.readAsDataURL(file);
        if (dimLabel) {
            dimLabel.textContent = 'Cover (' + sizeStr + ') - uploading...';
        }

        dtUpload(file)
            .then(function (url) {
                if (mainImg) {
                    mainImg.src = url;
                    mainImg.setAttribute('data-server-url', url);
                }
                if (dimLabel) {
                    dimLabel.textContent = 'Cover (' + sizeStr + ') - saved on the server';
                }
                toast('Cover photo uploaded.');
                updateMediaCounts();
            })
            .catch(function (err) {
                window.removeMainPhoto(true);
                toast('Cover photo was NOT saved. ' + err.message);
            });
        updateMediaCounts();
    };

    window.removeMainPhoto = function (silent) {
        var previewWrap = document.getElementById('mainPhotoPreviewWrap');
        var dropzone = document.getElementById('mainPhotoDropzone');
        var fileInput = document.getElementById('mainPhotoFileInput');
        var mainImg = document.getElementById('mainPhotoImg');
        var dimLabel = document.getElementById('mainPhotoDim');

        if (mainImg) {
            mainImg.removeAttribute('src');
            mainImg.removeAttribute('data-server-url');
        }
        if (fileInput) {
            fileInput.value = '';
        }
        if (previewWrap) {
            previewWrap.style.display = 'none';
        }
        if (dropzone) {
            dropzone.style.display = 'flex';
        }
        if (dimLabel) {
            dimLabel.textContent = 'No cover photo yet';
        }
        if (silent !== true) {
            toast('Cover photo removed. Upload one before saving.');
        }
        updateMediaCounts();
    };
    // ── 2. Video studio ─────────────────────────────────────────────
    window.switchVideoTab = function (tab) {
        var uploadBtn = document.getElementById('vTabUploadBtn');
        var urlBtn = document.getElementById('vTabUrlBtn');
        var uploadPane = document.getElementById('videoUploadTabPane');
        var urlPane = document.getElementById('videoUrlTabPane');
        var onUpload = tab === 'upload';

        if (uploadBtn) {
            uploadBtn.classList.toggle('active', onUpload);
        }
        if (urlBtn) {
            urlBtn.classList.toggle('active', !onUpload);
        }
        if (uploadPane) {
            uploadPane.style.display = onUpload ? 'block' : 'none';
        }
        if (urlPane) {
            urlPane.style.display = onUpload ? 'none' : 'block';
        }
    };

    window.handleProductVideoUpload = function (files) {
        if (!files || !files.length) {
            return;
        }
        var container = document.getElementById('dtVideoItemsContainer');
        var validFiles = [];
        var cards = [];

        Array.prototype.forEach.call(files, function (file) {
            var why = rejectVideo(file);
            if (why) {
                toast('Not uploaded — ' + why);
                return;
            }
            var card = buildVideoCard({
                title: file.name,
                sub: sizeLabel(file.size) + ' - queued...',
                badge: 'QUEUED',
                thumb:
                    '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;height:100%;' +
                    'background:#181512;color:#FDE047;font-size:10px;font-weight:700;padding:6px;text-align:center;">' +
                    '<span class="dt-v-pct">0%</span>' +
                    '<div style="width:76%;height:4px;background:rgba(255,255,255,0.18);border-radius:999px;overflow:hidden;">' +
                    '<div class="dt-v-bar" style="width:2%;height:100%;background:linear-gradient(90deg,#d4af37,#22c55e);transition:width .18s;"></div>' +
                    '</div></div>',
            });
            card.setAttribute('data-uploading', '1');
            if (container) {
                container.appendChild(card);
            }
            validFiles.push(file);
            cards.push(card);
        });
        if (!validFiles.length) return;
        updateMediaCounts();

        function markVideoProgress(card, file, p) {
            var pct = Math.max(0, Math.min(100, Math.round((p && p.pct) || 0)));
            var pctEl = card.querySelector('.dt-v-pct');
            var barEl = card.querySelector('.dt-v-bar');
            var badgeEl = card.querySelector('.dt-video-hd-badge');
            var subEl = card.querySelector('.dt-v-sub');
            var spd = p && p.speedBps && typeof window.dtFormatSpeed === 'function' ? ' • ' + window.dtFormatSpeed(p.speedBps) : '';
            var eta = p && p.etaSec > 0 && p.phase === 'uploading' ? ' • ~' + p.etaSec + 's' : '';
            if (pctEl) pctEl.textContent = pct + '%';
            if (barEl) barEl.style.width = Math.max(2, pct) + '%';
            if (badgeEl) badgeEl.textContent = pct + '%';
            if (subEl) subEl.textContent = (p && p.message ? p.message : 'Uploading...') + spd + eta;
        }
        function markVideoDone(card, file, url) {
            card.removeAttribute('data-uploading');
            card.setAttribute('data-video-url', url);
            var thumb = card.querySelector('.dt-video-card-thumb');
            if (thumb) {
                thumb.innerHTML =
                    '<video controls playsinline preload="metadata" ' +
                    'style="width:100%;height:100%;object-fit:cover;background:#000;">' +
                    '<source src="' +
                    esc(url) +
                    '" type="' +
                    esc(String(file.type || 'video/mp4').split(';')[0]) +
                    '"></video>' +
                    videoBadge('VIDEO');
            }
            var sub = card.querySelector('.dt-v-sub');
            if (sub) {
                sub.textContent = sizeLabel(file.size) + ' - saved on the server';
            }
            toast('Video uploaded: ' + file.name);
            updateMediaCounts();
        }
        function markVideoFail(card, file, err) {
            // Wave 231: Keep card visible with Retry/Remove instead of silently vanishing.
            // Never set data-video-url on failed cards so dtCollectMedia() strictly ignores them.
            card.removeAttribute('data-uploading');
            card.removeAttribute('data-video-url');
            card.setAttribute('data-failed', '1');
            var msg = (err && err.message) || 'Upload failed';
            var thumb = card.querySelector('.dt-video-card-thumb');
            if (thumb) {
                thumb.innerHTML =
                    '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;height:100%;' +
                    'background:#2a1215;color:#fca5a5;font-size:10px;font-weight:700;padding:6px;text-align:center;">' +
                    '<span>UPLOAD FAILED</span>' +
                    '<button type="button" class="dt-v-retry-btn" style="padding:3px 10px;border-radius:999px;border:1px solid #d4af37;background:#d4af37;color:#181512;font-size:10px;font-weight:800;cursor:pointer;">Retry</button>' +
                    '</div>' +
                    videoBadge('FAILED');
                var rBtn = thumb.querySelector('.dt-v-retry-btn');
                if (rBtn) {
                    rBtn.addEventListener('click', function (ev) {
                        ev.stopPropagation();
                        card.removeAttribute('data-failed');
                        card.setAttribute('data-uploading', '1');
                        thumb.innerHTML =
                            '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;height:100%;' +
                            'background:#181512;color:#FDE047;font-size:10px;font-weight:700;padding:6px;text-align:center;">' +
                            '<span class="dt-v-pct">0%</span>' +
                            '<div style="width:76%;height:4px;background:rgba(255,255,255,0.18);border-radius:999px;overflow:hidden;">' +
                            '<div class="dt-v-bar" style="width:2%;height:100%;background:linear-gradient(90deg,#d4af37,#22c55e);transition:width .18s;"></div>' +
                            '</div></div>';
                        markVideoProgress(card, file, { pct: 2, message: 'Retrying HD upload...' });
                        dtUpload(file, function (p) {
                            markVideoProgress(card, file, p);
                        })
                            .then(function (url) {
                                markVideoDone(card, file, url);
                            })
                            .catch(function (retryErr) {
                                markVideoFail(card, file, retryErr);
                            });
                        updateMediaCounts();
                    });
                }
            }
            var sub = card.querySelector('.dt-v-sub');
            if (sub) {
                sub.textContent = msg;
                sub.style.color = '#b91c1c';
            }
            toast(file.name + ' was NOT saved. ' + msg);
            updateMediaCounts();
        }

        if (typeof window.dtSmartUploadBatch === 'function') {
            window.dtSmartUploadBatch(validFiles, {
                batchConcurrency: 2,
                onFileStart: function (file, idx) {
                    markVideoProgress(cards[idx], file, { pct: 2, message: 'Starting fast HD stream...' });
                },
                onFileProgress: function (file, idx, p) {
                    markVideoProgress(cards[idx], file, p);
                },
                onFileDone: function (file, idx, res) {
                    var payload = (res && res.payload) || {};
                    var url = payload.url || payload.public_url || '';
                    if (!url) return markVideoFail(cards[idx], file, new Error('Missing uploaded video URL.'));
                    markVideoDone(cards[idx], file, url);
                },
                onFileError: function (file, idx, err) {
                    markVideoFail(cards[idx], file, err);
                },
            });
            return;
        }

        validFiles.forEach(function (file, idx) {
            dtUpload(file, function (p) {
                markVideoProgress(cards[idx], file, p);
            })
                .then(function (url) {
                    markVideoDone(cards[idx], file, url);
                })
                .catch(function (err) {
                    markVideoFail(cards[idx], file, err);
                });
        });
    };
    window.removeVideoItem = function (btn) {
        var card = btn.closest('.dt-video-item-card');
        if (!card) {
            return;
        }
        var player = card.querySelector('video');
        if (player) {
            player.pause();
            player.removeAttribute('src');
        }
        card.style.transition = 'all 0.2s ease';
        card.style.opacity = '0';
        card.style.transform = 'scale(0.85)';
        setTimeout(function () {
            card.remove();
            toast('Video removed. Save the product to apply it.');
            updateMediaCounts();
        }, 200);
    };

    window.handleVideoUrlEmbed = function () {
        var input = document.getElementById('dtVideoUrlInput');
        if (!input) {
            return;
        }
        var raw = (input.value || '').trim();
        if (!raw) {
            toast('Paste a video link first.');
            return;
        }

        var container = document.getElementById('dtVideoItemsContainer');
        var card;

        if (isDirectVideoUrl(raw)) {
            card = buildVideoCard({
                title: 'Direct video file',
                sub: raw,
                badge: 'LINKED FILE',
                thumb:
                    '<video controls playsinline preload="metadata" ' +
                    'style="width:100%;height:100%;object-fit:cover;background:#000;">' +
                    '<source src="' +
                    esc(raw) +
                    '"></video>',
            });
            card.setAttribute('data-video-url', raw);
        } else {
            var player = playerUrl(raw);
            if (!player) {
                // The old handler accepted anything and drew an "Instagram Reel"
                // tile for it, so a mistyped link looked attached while storing
                // nothing playable.
                toast('That link cannot be embedded. Use a YouTube, Instagram or Vimeo link, or a direct .mp4 URL.');
                return;
            }
            card = buildVideoCard({
                title: hostOf(raw) || 'Linked video',
                sub: raw,
                badge: 'VIDEO LINK',
                thumb:
                    '<iframe src="' +
                    esc(player) +
                    '" width="100%" height="100%" frameborder="0" ' +
                    'loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" ' +
                    'style="border:none;"></iframe>',
            });
            card.setAttribute('data-embed-url', raw);
        }

        if (container) {
            container.appendChild(card);
        }
        input.value = '';
        toast('Video link attached. It is stored when you save the product.');
        if (typeof window.switchVideoTab === 'function') {
            window.switchVideoTab('upload');
        }
        updateMediaCounts();
    };
    // ── 3. Gallery photos ───────────────────────────────────────────
    window.handleGalleryUpload = function (files) {
        if (!files || !files.length) {
            return;
        }
        var grid = document.getElementById('dtGalleryPreviewGrid');
        var addSlot = grid ? grid.querySelector('.dt-gallery-add-slot') : null;
        var jobs = [];

        Array.prototype.forEach.call(files, function (file) {
            var why = rejectImage(file);
            if (why) {
                toast('Not uploaded — ' + why);
                return;
            }

            var card = buildGalleryCard('');
            card.setAttribute('data-uploading', '1');
            if (addSlot && grid) {
                grid.insertBefore(card, addSlot);
            } else if (grid) {
                grid.appendChild(card);
            }

            var reader = new FileReader();
            reader.onload = function (e) {
                var img = card.querySelector('img');
                if (img && !card.getAttribute('data-server-url')) {
                    img.src = e.target.result;
                }
            };
            reader.readAsDataURL(file);

            jobs.push(
                dtUpload(file)
                    .then(function (url) {
                        card.removeAttribute('data-uploading');
                        card.setAttribute('data-server-url', url);
                        var img = card.querySelector('img');
                        if (img) {
                            img.src = url;
                        }
                        renumberGallery();
                        return true;
                    })
                    .catch(function (err) {
                        // Removed rather than left showing a base64 preview: that string
                        // is not a stored photo and does not fit primary_image anyway.
                        card.remove();
                        toast(file.name + ' was NOT saved. ' + err.message);
                        return false;
                    })
            );
        });

        if (!jobs.length) {
            return;
        }
        // The old toast fired from a `loadedCount === files.length` test inside
        // the FileReader callback, so one non-image in the batch meant the
        // counter never reached the total and no confirmation ever appeared.
        Promise.all(jobs).then(function (results) {
            var ok = results.filter(Boolean).length;
            if (ok > 0) {
                toast(ok + ' gallery photo(s) uploaded.');
            }
            renumberGallery();
            updateMediaCounts();
        });
    };

    function renumberGallery() {
        var n = 0;
        document.querySelectorAll('.dt-gallery-card').forEach(function (c) {
            var cap = c.querySelector('.dt-gallery-card-caption');
            if (!cap) {
                return;
            }
            cap.textContent = c.getAttribute('data-server-url') ? 'Angle ' + ++n : 'Uploading...';
        });
    }
    window.setAsMainPhoto = function (btn) {
        var card = btn.closest('.dt-gallery-card');
        if (!card) {
            return;
        }
        var newUrl = card.getAttribute('data-server-url');
        if (!newUrl) {
            toast('That photo is still uploading — try again in a moment.');
            return;
        }

        var mainImg = document.getElementById('mainPhotoImg');
        if (!mainImg) {
            return;
        }
        var previewWrap = document.getElementById('mainPhotoPreviewWrap');
        var dropzone = document.getElementById('mainPhotoDropzone');
        var dimLabel = document.getElementById('mainPhotoDim');
        var oldUrl = mainImg.getAttribute('data-server-url') || '';

        mainImg.src = newUrl;
        mainImg.setAttribute('data-server-url', newUrl);
        if (previewWrap) {
            previewWrap.style.display = 'flex';
        }
        if (dropzone) {
            dropzone.style.display = 'none';
        }
        if (dimLabel) {
            dimLabel.textContent = 'Cover photo - saved on the server';
        }

        if (oldUrl) {
            // The displaced cover keeps this slot, so no photo is lost in a swap.
            var cardImg = card.querySelector('img');
            card.setAttribute('data-server-url', oldUrl);
            if (cardImg) {
                cardImg.src = oldUrl;
            }
        } else {
            card.remove();
        }
        renumberGallery();
        toast('Cover photo updated. Save the product to store it.');
        updateMediaCounts();
    };

    window.removeGalleryPhoto = function (btn) {
        var card = btn.closest('.dt-gallery-card');
        if (!card) {
            return;
        }
        card.style.transition = 'all 0.2s ease';
        card.style.opacity = '0';
        card.style.transform = 'scale(0.85)';
        setTimeout(function () {
            card.remove();
            renumberGallery();
            toast('Photo removed. Save the product to apply it.');
            updateMediaCounts();
        }, 200);
    };
    // ── 4. What the save path reads ─────────────────────────────────
    /**
     * The single source of truth for the product form. Only URLs the server
     * confirmed are returned — a base64 preview or a blob: URL is not a stored
     * file, and posting one wrote a truncated, permanently broken image path.
     */
    function normGalleryUrlKey(rawUrl) {
        var s = String(rawUrl || '').trim();
        if (!s) return '';
        try {
            var p = /^https?:\/\//i.test(s) ? new URL(s).pathname : s;
            return decodeURIComponent(p).split('?')[0].split('#')[0].toLowerCase();
        } catch (_e) {
            return s.split('?')[0].split('#')[0].toLowerCase();
        }
    }

    window.dtCollectMedia = function () {
        var mainImg = document.getElementById('mainPhotoImg');
        var primary = mainImg ? mainImg.getAttribute('data-server-url') || '' : '';
        var gallery = [];
        var videos = [];
        var embeds = [];
        var seenGal = {};
        var seenVid = {};
        var seenEmb = {};

        var primaryKey = normGalleryUrlKey(primary);
        if (primary && primaryKey) {
            seenGal[primaryKey] = true;
            gallery.push(primary);
        }
        document.querySelectorAll('.dt-gallery-card').forEach(function (c) {
            var u = c.getAttribute('data-server-url');
            var k = normGalleryUrlKey(u);
            if (u && k && !seenGal[k]) {
                seenGal[k] = true;
                gallery.push(u);
            }
        });
        document.querySelectorAll('.dt-video-item-card').forEach(function (c) {
            var v = c.getAttribute('data-video-url');
            var vk = normGalleryUrlKey(v);
            var e = c.getAttribute('data-embed-url');
            var ek = normGalleryUrlKey(e);
            if (v && vk && !seenVid[vk]) {
                seenVid[vk] = true;
                videos.push(v);
            }
            if (e && ek && !seenEmb[ek]) {
                seenEmb[ek] = true;
                embeds.push(e);
            }
        });

        return {
            primary_image: primary,
            gallery: gallery,
            videos: videos,
            embeds: embeds,
            pending: document.querySelectorAll('[data-uploading="1"]').length,
        };
    };

    /**
     * Seed the studio with what the product already has on file, so opening the
     * edit form and saving it does not replace a full gallery with an empty one.
     */
    window.dtPrefillMedia = function (data) {
        if (!data) {
            return;
        }
        var grid = document.getElementById('dtGalleryPreviewGrid');
        var addSlot = grid ? grid.querySelector('.dt-gallery-add-slot') : null;
        if (grid) {
            Array.from(grid.querySelectorAll('.dt-gallery-card')).forEach(function (card) {
                card.remove();
            });
        }
        var container = document.getElementById('dtVideoItemsContainer');
        if (container) {
            container.innerHTML = '';
        }
        var primary = String(data.primary_image || '');
        var mainImg = document.getElementById('mainPhotoImg');
        var previewWrap = document.getElementById('mainPhotoPreviewWrap');
        var dropzone = document.getElementById('mainPhotoDropzone');
        var dimLabel = document.getElementById('mainPhotoDim');

        if (primary) {
            if (mainImg) {
                mainImg.src = primary;
                mainImg.setAttribute('data-server-url', primary);
            }
            if (previewWrap) {
                previewWrap.style.display = 'flex';
            }
            if (dropzone) {
                dropzone.style.display = 'none';
            }
            if (dimLabel) {
                dimLabel.textContent = 'Cover photo on file';
            }
        } else {
            if (mainImg) {
                mainImg.removeAttribute('src');
                mainImg.removeAttribute('data-server-url');
            }
            if (previewWrap) {
                previewWrap.style.display = 'none';
            }
            if (dropzone) {
                dropzone.style.display = 'flex';
            }
            if (dimLabel) {
                dimLabel.textContent = 'No cover photo yet';
            }
        }
        var seenPrefillGal = {};
        var primaryPrefillKey = normGalleryUrlKey(primary);
        if (primaryPrefillKey) seenPrefillGal[primaryPrefillKey] = true;
        (data.gallery || []).forEach(function (url) {
            var pk = normGalleryUrlKey(url);
            if (!url || !pk || seenPrefillGal[pk]) {
                return;
            }
            seenPrefillGal[pk] = true;
            var card = buildGalleryCard(url);
            card.setAttribute('data-server-url', url);
            if (addSlot && grid) {
                grid.insertBefore(card, addSlot);
            } else if (grid) {
                grid.appendChild(card);
            }
        });

        (data.videos || []).forEach(function (url) {
            if (!url) {
                return;
            }
            var card = buildVideoCard({
                title: 'Video on file',
                sub: url,
                badge: 'VIDEO',
                thumb:
                    '<video controls playsinline preload="metadata" ' +
                    'style="width:100%;height:100%;object-fit:cover;background:#000;">' +
                    '<source src="' +
                    esc(url) +
                    '"></video>',
            });
            card.setAttribute('data-video-url', url);
            if (container) {
                container.appendChild(card);
            }
        });

        (data.embeds || []).forEach(function (url) {
            if (!url) {
                return;
            }
            var player = playerUrl(url);
            var card = buildVideoCard({
                title: hostOf(url) || 'Linked video',
                sub: url,
                badge: 'VIDEO LINK',
                thumb: player
                    ? '<iframe src="' +
                      esc(player) +
                      '" width="100%" height="100%" frameborder="0" ' +
                      'loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" ' +
                      'style="border:none;"></iframe>'
                    : '<div style="display:flex;align-items:center;justify-content:center;height:100%;' +
                      'background:#181512;color:#FDE047;font-size:10px;font-weight:700;">LINK</div>',
            });
            card.setAttribute('data-embed-url', url);
            if (container) {
                container.appendChild(card);
            }
        });

        renumberGallery();
        updateMediaCounts();
    };
    // ── 5. Counters and drag & drop ─────────────────────────────────
    function updateMediaCounts() {
        var media = window.dtCollectMedia();
        var photos = media.gallery.length;
        var clips = media.videos.length + media.embeds.length;

        var textEl = document.getElementById('dtMediaCountText');
        if (textEl) {
            var parts = [photos + ' Photo' + (photos === 1 ? '' : 's')];
            parts.push(clips === 0 ? 'No Video' : clips + ' Video' + (clips === 1 ? '' : 's'));
            if (media.pending > 0) {
                parts.push(media.pending + ' uploading...');
            }
            textEl.textContent = parts.join(' • ');
        }
    }
    window.dtUpdateMediaCounts = updateMediaCounts;

    function setupDragAndDrop(elementId, callback) {
        var el = document.getElementById(elementId);
        if (!el) {
            return;
        }

        ['dragenter', 'dragover'].forEach(function (name) {
            el.addEventListener(
                name,
                function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    el.classList.add('is-dragover');
                },
                false
            );
        });
        ['dragleave', 'drop'].forEach(function (name) {
            el.addEventListener(
                name,
                function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    el.classList.remove('is-dragover');
                },
                false
            );
        });
        el.addEventListener(
            'drop',
            function (e) {
                var files = e.dataTransfer ? e.dataTransfer.files : null;
                if (files && files.length) {
                    callback(files);
                }
            },
            false
        );
    }

    function initMediaDropzones() {
        setupDragAndDrop('mainPhotoDropzone', window.handleMainPhotoUpload);
        setupDragAndDrop('videoDropzone', window.handleProductVideoUpload);
        setupDragAndDrop('galleryDropzone', window.handleGalleryUpload);
        updateMediaCounts();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMediaDropzones);
    } else {
        initMediaDropzones();
    }
})();

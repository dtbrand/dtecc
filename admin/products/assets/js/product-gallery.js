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
    var VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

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

    // One active file at a time, with the smart uploader's bounded chunk pool.
    // Avoid concurrent whole-video decodes/large image canvases on mobile.
    var uploadTail = Promise.resolve();
    var coverGeneration = 0;

    function validatedUploadResult(payload, file) {
        var url = payload && (payload.url || payload.public_url);
        if (!payload || !payload.success || typeof url !== 'string' || !url.trim()) {
            throw new Error((payload && payload.message) || 'The server did not confirm a stored file.');
        }
        var parsed = new URL(url, window.location.origin);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            throw new Error('The server returned an invalid media URL.');
        }
        return { url: url, size: Number(payload.size || payload.size_bytes || file.size), type: file.type };
    }

    function dtUploadResult(file, onProgress, isCancelled) {
        var progress = typeof onProgress === 'function' ? onProgress : function () {};
        var job = uploadTail.then(async function () {
            if (isCancelled && isCancelled()) throw new Error('Upload cancelled.');
            var isVideo = VIDEO_TYPES.indexOf(file.type) !== -1;
            // Preserve original video/audio until a verified transcoder is available.
            // Keep high-resolution saree details on newly optimized images.
            var optimizeOpts = { skipVideo: true, maxWidth: 3840, maxHeight: 3840, quality: 0.9, preserveDetail: true };
            if (window.dtProductMediaUploadMode === 'edge') {
                if (typeof window.dtSmartUploadMedia !== 'function') {
                    throw new Error('Smart upload is unavailable. Reload the page before retrying.');
                }
                var result = await window.dtSmartUploadMedia(file, {
                    onProgress: progress,
                    skipOptimize: isVideo,
                    skipDeepOptimize: true,
                    optimizeOpts: optimizeOpts,
                });
                return validatedUploadResult(result.payload, (result.opt && result.opt.file) || file);
            }
            // The PHP origin exposes only a multipart POST, not the Edge chunk API.
            var opt =
                typeof window.dtOptimizeMediaFile === 'function'
                    ? await window.dtOptimizeMediaFile(file, optimizeOpts)
                    : { file: file };
            var uploadFile = opt.file || file;
            var fd = new FormData();
            fd.append('file', uploadFile);
            progress({ phase: 'uploading', message: 'Uploading…' });
            var response = await fetch('/api/upload.php', { method: 'POST', body: fd, credentials: 'same-origin' });
            var payload = await response.json().catch(function () {
                return {};
            });
            if (!response.ok) throw new Error(payload.message || 'Upload failed (HTTP ' + response.status + ').');
            return validatedUploadResult(payload, uploadFile);
        });
        uploadTail = job.catch(function () {});
        return job;
    }

    // Preserve the existing public helper's URL-only return contract.
    window.dtUploadMedia = function (file) {
        return dtUploadResult(file).then(function (result) {
            return result.url;
        });
    };

    function progressText(progress) {
        return (
            (progress.message || 'Uploading…') +
            (progress.phase === 'uploading' && Number.isFinite(progress.pct) ? ' ' + progress.pct + '%' : '')
        );
    }

    function releasePreview(card) {
        if (card && card._dtPreviewUrl) {
            URL.revokeObjectURL(card._dtPreviewUrl);
            card._dtPreviewUrl = '';
        }
    }

    function rejectImage(file) {
        if (IMAGE_TYPES.indexOf(file.type) === -1) {
            return file.name + ': only JPG, PNG, WebP, AVIF, BMP or GIF can be stored.';
        }
        return '';
    }

    function rejectVideo(file) {
        if (VIDEO_TYPES.indexOf(file.type) === -1) {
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

        if (!mainImg) return;
        var generation = ++coverGeneration;
        var oldUrl = mainImg.getAttribute('data-server-url') || '';
        var oldLabel = mainImg.hasAttribute('data-uploading')
            ? 'Cover photo on file'
            : dimLabel
              ? dimLabel.textContent
              : '';
        releasePreview(mainImg);
        mainImg.setAttribute('data-uploading', '1');
        if (!oldUrl) {
            mainImg._dtPreviewUrl = URL.createObjectURL(file);
            mainImg.src = mainImg._dtPreviewUrl;
        }
        if (previewWrap) previewWrap.style.display = 'flex';
        if (dropzone) dropzone.style.display = 'none';
        if (dimLabel) dimLabel.textContent = 'Cover (' + sizeStr + ') - queued';

        function obsolete() {
            return generation !== coverGeneration;
        }
        dtUploadResult(
            file,
            function (progress) {
                if (!obsolete() && dimLabel) dimLabel.textContent = progressText(progress);
            },
            obsolete
        )
            .then(function (result) {
                if (obsolete()) return;
                releasePreview(mainImg);
                mainImg.src = result.url;
                mainImg.setAttribute('data-server-url', result.url);
                mainImg.removeAttribute('data-uploading');
                if (dimLabel) dimLabel.textContent = 'Cover (' + sizeLabel(result.size) + ') - uploaded';
                toast('Cover photo uploaded.');
                updateMediaCounts();
            })
            .catch(function (err) {
                if (obsolete()) return;
                releasePreview(mainImg);
                mainImg.removeAttribute('data-uploading');
                if (oldUrl) {
                    mainImg.src = oldUrl;
                    mainImg.setAttribute('data-server-url', oldUrl);
                    if (dimLabel) dimLabel.textContent = oldLabel || 'Cover photo on file';
                } else {
                    window.removeMainPhoto(true);
                }
                toast('Cover photo was NOT saved. ' + err.message);
                updateMediaCounts();
            });
        updateMediaCounts();
    };

    window.removeMainPhoto = function (silent) {
        var previewWrap = document.getElementById('mainPhotoPreviewWrap');
        var dropzone = document.getElementById('mainPhotoDropzone');
        var fileInput = document.getElementById('mainPhotoFileInput');
        var mainImg = document.getElementById('mainPhotoImg');
        var dimLabel = document.getElementById('mainPhotoDim');

        ++coverGeneration;
        if (mainImg) {
            releasePreview(mainImg);
            mainImg.removeAttribute('data-uploading');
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
        if (!container) return;

        Array.prototype.forEach.call(files, function (file) {
            var why = rejectVideo(file);
            if (why) {
                toast('Not uploaded — ' + why);
                return;
            }

            var card = buildVideoCard({
                title: file.name,
                sub: sizeLabel(file.size) + ' - uploading...',
                badge: 'UPLOADING',
                thumb:
                    '<div style="display:flex;align-items:center;justify-content:center;height:100%;' +
                    'background:#181512;color:#FDE047;font-size:10px;font-weight:700;">UPLOADING...</div>',
            });
            card.setAttribute('data-uploading', '1');
            if (container) {
                container.appendChild(card);
            }
            updateMediaCounts();

            function cancelled() {
                return !card.isConnected || card.hasAttribute('data-removing');
            }
            dtUploadResult(
                file,
                function (progress) {
                    var sub = card.querySelector('.dt-v-sub');
                    if (!cancelled() && sub) sub.textContent = progressText(progress);
                },
                cancelled
            )
                .then(function (result) {
                    if (cancelled()) return;
                    card.removeAttribute('data-uploading');
                    card.setAttribute('data-video-url', result.url);
                    var thumb = card.querySelector('.dt-video-card-thumb');
                    if (thumb) {
                        thumb.innerHTML =
                            '<video controls playsinline preload="metadata" ' +
                            'style="width:100%;height:100%;object-fit:cover;background:#000;">' +
                            '<source src="' +
                            esc(result.url) +
                            '"></video>' +
                            videoBadge('VIDEO');
                    }
                    var sub = card.querySelector('.dt-v-sub');
                    if (sub) {
                        sub.textContent = sizeLabel(result.size) + ' - uploaded';
                    }
                    toast('Video uploaded. It is attached when you save the product.');
                    updateMediaCounts();
                })
                .catch(function (err) {
                    if (cancelled()) return;
                    // No blob preview is left behind: the file is not on the server,
                    // so there is nothing to attach and nothing to show.
                    card.remove();
                    toast(file.name + ' was NOT saved. ' + err.message);
                    updateMediaCounts();
                });
        });
    };
    window.removeVideoItem = function (btn) {
        var card = btn.closest('.dt-video-item-card');
        if (!card) {
            return;
        }
        card.setAttribute('data-removing', '1');
        card.removeAttribute('data-uploading');
        card.removeAttribute('data-video-url');
        card.removeAttribute('data-embed-url');
        updateMediaCounts();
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
        if (!grid) return;
        var addSlot = grid.querySelector('.dt-gallery-add-slot');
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

            card._dtPreviewUrl = URL.createObjectURL(file);
            var preview = card.querySelector('img');
            if (preview) preview.src = card._dtPreviewUrl;
            function cancelled() {
                return !card.isConnected || card.hasAttribute('data-removing');
            }

            jobs.push(
                dtUploadResult(
                    file,
                    function (progress) {
                        var caption = card.querySelector('.dt-gallery-card-caption');
                        if (!cancelled() && caption) caption.textContent = progressText(progress);
                    },
                    cancelled
                )
                    .then(function (result) {
                        releasePreview(card);
                        if (cancelled()) return false;
                        card.removeAttribute('data-uploading');
                        card.setAttribute('data-server-url', result.url);
                        var img = card.querySelector('img');
                        if (img) img.src = result.url;
                        renumberGallery();
                        updateMediaCounts();
                        return true;
                    })
                    .catch(function (err) {
                        releasePreview(card);
                        if (cancelled()) return false;
                        card.remove();
                        toast(file.name + ' was NOT saved. ' + err.message);
                        updateMediaCounts();
                        return false;
                    })
            );
        });

        if (!jobs.length) {
            return;
        }
        updateMediaCounts();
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
            if (c.hasAttribute('data-removing')) return;
            if (c.getAttribute('data-server-url')) cap.textContent = 'Angle ' + ++n;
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
        if (mainImg.hasAttribute('data-uploading')) {
            toast('Wait for the cover upload before changing the cover.');
            return;
        }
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
        card.setAttribute('data-removing', '1');
        card.removeAttribute('data-uploading');
        card.removeAttribute('data-server-url');
        releasePreview(card);
        updateMediaCounts();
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
                releasePreview(card);
                card.remove();
            });
        }
        var container = document.getElementById('dtVideoItemsContainer');
        if (container) {
            container.innerHTML = '';
        }
        ++coverGeneration;
        var primary = String(data.primary_image || '');
        var mainImg = document.getElementById('mainPhotoImg');
        var previewWrap = document.getElementById('mainPhotoPreviewWrap');
        var dropzone = document.getElementById('mainPhotoDropzone');
        var dimLabel = document.getElementById('mainPhotoDim');

        if (mainImg) {
            releasePreview(mainImg);
            mainImg.removeAttribute('data-uploading');
        }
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

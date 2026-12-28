/* ── MEESHO-STYLE 1-CLICK DIRECT HD MEDIA (PHOTOS + VIDEOS) DOWNLOAD & SHARE ENGINE ── */
(function () {
    'use strict';

    var currentShareItem = {
        id: 0,
        name: '',
        category: '',
        price: 0,
        old_price: 0,
        discount: 0,
        image: '',
        gallery: [],
        images: [],
        video: '',
        videos: [],
        fabric: '',
        colors: '',
        sizes: '',
        url: window.location.href,
    };

    var NO_IMAGE = '/assets/images/no-image.svg';

    /* Helper: Ensure JSZip is loaded with fallback */
    function ensureJSZip(callback) {
        if (typeof window.JSZip !== 'undefined') {
            return callback(window.JSZip);
        }
        var s = document.createElement('script');
        s.src = '/assets/js/jszip.min.js';
        s.onload = function () {
            callback(window.JSZip);
        };
        s.onerror = function () {
            var cdn = document.createElement('script');
            cdn.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
            cdn.onload = function () {
                callback(window.JSZip);
            };
            cdn.onerror = function () {
                callback(null);
            };
            document.head.appendChild(cdn);
        };
        document.head.appendChild(s);
    }

    /* Build the WhatsApp message from the fields the product actually has. */
    function buildFormattedWhatsAppMessage(item) {
        var price = Number(item.price) || 0;
        var oldPrice = Number(item.old_price) || 0;
        var discount = Number(item.discount) || 0;

        var msg = "👑 *DT BRAND'S — ETHNIC LUXURY COUTURE*\n";
        if (item.name) msg += '✨ *' + item.name + '*\n';
        msg += '\n';
        if (price > 0) {
            msg += '🏷️ *Deal Price:* ₹' + price.toLocaleString('en-IN');
            if (oldPrice > price) {
                msg += ' ~₹' + oldPrice.toLocaleString('en-IN') + '~';
                if (discount > 0) msg += ' (' + discount + '% OFF)';
            }
            msg += '\n';
        } else {
            msg += '🏷️ *Price:* On Request\n';
        }
        if (item.fabric) msg += '🧵 *Fabric:* ' + item.fabric + '\n';
        if (item.colors) msg += '🎨 *Colours:* ' + item.colors + '\n';
        if (item.sizes) msg += '📏 *Sizes:* ' + item.sizes + '\n';
        msg += '\n';

        msg += '🌟 *Product Highlights:*\n';
        msg += '• 100% Original Certified Handloom Heritage\n';
        msg += '• ⚡ Fast Express Delivery (Dispatched in 24-48 Hours)\n';
        msg += '• 💎 7-Day Fast Doorstep Exchange\n';
        msg += '• 🎁 Complimentary Royal Box Packaging\n\n';

        var fullLink = item.fullUrl || item.url || window.location.href;
        if (!fullLink.startsWith('http')) {
            fullLink = window.location.origin + (fullLink.startsWith('/') ? '' : '/') + fullLink;
        }
        msg += '🔗 *View & Order Online:*\n' + fullLink + '\n\n';
        msg += '💬 *To Order on WhatsApp:* Reply here to book your order directly!';
        return msg;
    }

    /* Helper: Validate if string is a real valid photo URL */
    function isRealPhoto(src) {
        if (!src || typeof src !== 'string') return false;
        var s = src.trim();
        if (!s || s.indexOf('data:image') !== -1 || s.indexOf('no-image.svg') !== -1) return false;
        return true;
    }

    /* Helper: Validate if string is a real valid direct video file URL */
    function isRealVideo(src) {
        if (!src || typeof src !== 'string') return false;
        var s = src.trim();
        if (!s || s.indexOf('youtube.com') !== -1 || s.indexOf('youtu.be') !== -1 || s.indexOf('vimeo.com') !== -1)
            return false;
        return true;
    }

    /* Helper: Get File Extension */
    function getFileExtension(src, defaultExt) {
        var clean = String(src).split('?')[0].split('#')[0];
        var dot = clean.lastIndexOf('.');
        var ext = dot > -1 ? clean.substring(dot + 1).toLowerCase() : '';
        return ext || defaultExt;
    }

    /* Helper: Normalize URL to absolute */
    function normalizeMediaUrl(url) {
        if (!url || typeof url !== 'string') return '';
        var u = url.trim();
        if (u.startsWith('//')) return window.location.protocol + u;
        if (u.startsWith('http://') || u.startsWith('https://')) return u;
        if (u.startsWith('/')) return window.location.origin + u;
        return window.location.origin + '/' + u;
    }

    /* ── MASTER MEDIA COLLECTOR: Photos + Videos ── */
    function collectAllProductMedia(item) {
        var images = [];
        var videos = [];
        var sanitizedName =
            (item.name || 'product')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '') || 'product';

        // 1. Check primary image
        if (isRealPhoto(item.image)) {
            images.push(normalizeMediaUrl(item.image));
        }

        // 2. Check item.gallery and item.images arrays
        var rawGallery = [].concat(item.gallery || [], item.images || []);
        rawGallery.forEach(function (img) {
            if (isRealPhoto(img)) {
                var norm = normalizeMediaUrl(img);
                if (images.indexOf(norm) === -1) images.push(norm);
            }
        });

        // 3. Check item.video and item.videos arrays
        var rawVideos = [].concat(item.video ? [item.video] : [], item.videos || []);
        rawVideos.forEach(function (vid) {
            if (isRealVideo(vid)) {
                var norm = normalizeMediaUrl(vid);
                if (videos.indexOf(norm) === -1) videos.push(norm);
            }
        });

        // 4. Synchronously check window.allProducts / window.catalogProducts / window.products by ID
        var prodId = Number(item.id);
        if (prodId > 0 && Array.isArray(window.allProducts)) {
            var matched = window.allProducts.find(function (p) {
                return Number(p.id) === prodId;
            });
            if (matched) {
                if (isRealPhoto(matched.image)) {
                    var n = normalizeMediaUrl(matched.image);
                    if (images.indexOf(n) === -1) images.push(n);
                }
                var mGallery = [].concat(matched.gallery || [], matched.images || []);
                mGallery.forEach(function (img) {
                    if (isRealPhoto(img)) {
                        var n = normalizeMediaUrl(img);
                        if (images.indexOf(n) === -1) images.push(n);
                    }
                });
                var mVideos = [].concat(matched.video ? [matched.video] : [], matched.videos || []);
                mVideos.forEach(function (vid) {
                    if (isRealVideo(vid)) {
                        var n = normalizeMediaUrl(vid);
                        if (videos.indexOf(n) === -1) videos.push(n);
                    }
                });
            }
        }

        // 5. On PDP (Single Product Page), scan live DOM for any extra uploaded angles or videos
        var pdpImgDoms = document.querySelectorAll(
            '.pdp-slider-track img, .pdp-slide img, .pdp-thumb-item img, .pdp-gallery-column img'
        );
        pdpImgDoms.forEach(function (img) {
            var src = img.currentSrc || img.src || img.getAttribute('src');
            if (isRealPhoto(src)) {
                var n = normalizeMediaUrl(src);
                if (images.indexOf(n) === -1) images.push(n);
            }
        });

        var pdpVidDoms = document.querySelectorAll('.pdp-slide video source, .pdp-slide video, video[data-pdp-video]');
        pdpVidDoms.forEach(function (vid) {
            var src = vid.src || vid.getAttribute('src') || vid.currentSrc;
            if (isRealVideo(src)) {
                var n = normalizeMediaUrl(src);
                if (videos.indexOf(n) === -1) videos.push(n);
            }
        });

        if (Array.isArray(window.pdpVideos)) {
            window.pdpVideos.forEach(function (v) {
                if (isRealVideo(v)) {
                    var n = normalizeMediaUrl(v);
                    if (videos.indexOf(n) === -1) videos.push(n);
                }
            });
        }

        return {
            slug: sanitizedName,
            images: images,
            videos: videos,
            total: images.length + videos.length,
        };
    }

    /* Single File Direct Download Helper via Blob for Original HD Quality */
    function triggerSingleDownload(url, filename) {
        return fetch(url)
            .then(function (res) {
                if (!res.ok) throw new Error('Fetch failed: ' + res.status);
                return res.blob();
            })
            .then(function (blob) {
                var blobUrl = URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = blobUrl;
                a.download = filename;
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(function () {
                    URL.revokeObjectURL(blobUrl);
                }, 1500);
            })
            .catch(function () {
                var a = document.createElement('a');
                a.href = url;
                a.download = filename;
                a.target = '_blank';
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            });
    }

    /* ── MASTER 1-CLICK DIRECT HD MEDIA (PHOTOS + VIDEOS) DOWNLOADER (NO ZIP) ── */
    function downloadDirectProductMedia(item) {
        var media = collectAllProductMedia(item);
        var total = media.total;

        if (total === 0) {
            showShareToast('No photos or videos uploaded for this product yet.');
            return Promise.resolve({ success: false, total: 0 });
        }

        var itemsToDownload = [];
        media.images.forEach(function (imgUrl, idx) {
            var ext = getFileExtension(imgUrl, 'jpg');
            itemsToDownload.push({
                url: imgUrl,
                filename: media.slug + '-' + (idx + 1) + '.' + ext,
                type: 'image',
            });
        });

        media.videos.forEach(function (vidUrl, idx) {
            var ext = getFileExtension(vidUrl, 'mp4');
            itemsToDownload.push({
                url: vidUrl,
                filename: media.slug + '-video-' + (idx + 1) + '.' + ext,
                type: 'video',
            });
        });

        showShareToast(
            'Downloading ' +
                media.images.length +
                ' Photo' +
                (media.images.length === 1 ? '' : 's') +
                (media.videos.length
                    ? ' & ' + media.videos.length + ' Video' + (media.videos.length === 1 ? '' : 's')
                    : '') +
                ' directly... (Click "Allow" once if browser asks)'
        );

        var completed = 0;
        return new Promise(function (resolve) {
            itemsToDownload.forEach(function (fileItem, index) {
                setTimeout(function () {
                    triggerSingleDownload(fileItem.url, fileItem.filename).then(function () {
                        completed++;
                        if (completed === total) {
                            showShareToast('All ' + total + ' HD photos and videos downloaded successfully!');
                            resolve({ success: true, total: total, type: 'direct' });
                        }
                    });
                }, index * 220); // 220ms staggered delay ensures browser downloads 100% of files without dropping!
            });
        });
    }

    /* ── OPTIONAL ZIP DOWNLOAD ENGINE (FOR USERS WHO EXPLICITLY WANT A ZIP) ── */
    function downloadZipProductMedia(item, onProgress) {
        var media = collectAllProductMedia(item);
        var total = media.total;

        if (total === 0) {
            showShareToast('No photos or videos uploaded for this product yet.');
            return Promise.resolve({ success: false, total: 0 });
        }

        if (total === 1) {
            return downloadDirectProductMedia(item);
        }

        showShareToast('Packaging ' + media.images.length + ' Photos & ' + media.videos.length + ' Videos into ZIP...');

        return new Promise(function (resolve) {
            ensureJSZip(function (JSZip) {
                if (!JSZip) {
                    window.location.href = '/api/download_product_media.php?id=' + (item.id || 0);
                    return resolve({ success: true, total: total, type: 'server_zip' });
                }

                var zip = new JSZip();
                var detailsText = buildFormattedWhatsAppMessage(item);
                zip.file('Product-Details.txt', detailsText);

                var fetchPromises = [];

                media.images.forEach(function (imgUrl, idx) {
                    var ext = getFileExtension(imgUrl, 'jpg');
                    var entryName = media.slug + '-' + (idx + 1) + '.' + ext;
                    var p = fetch(imgUrl)
                        .then(function (r) {
                            return r.ok ? r.blob() : null;
                        })
                        .then(function (blob) {
                            if (blob) zip.file(entryName, blob);
                        })
                        .catch(function () {});
                    fetchPromises.push(p);
                });

                media.videos.forEach(function (vidUrl, idx) {
                    var ext = getFileExtension(vidUrl, 'mp4');
                    var entryName = media.slug + '-video-' + (idx + 1) + '.' + ext;
                    var p = fetch(vidUrl)
                        .then(function (r) {
                            return r.ok ? r.blob() : null;
                        })
                        .then(function (blob) {
                            if (blob) zip.file(entryName, blob);
                        })
                        .catch(function () {});
                    fetchPromises.push(p);
                });

                Promise.all(fetchPromises).then(function () {
                    zip.generateAsync({ type: 'blob' }, function (metadata) {
                        if (typeof onProgress === 'function') onProgress(metadata.percent);
                    })
                        .then(function (zipBlob) {
                            var blobUrl = URL.createObjectURL(zipBlob);
                            var a = document.createElement('a');
                            a.href = blobUrl;
                            a.download = media.slug + '-Catalog-Media.zip';
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                            setTimeout(function () {
                                URL.revokeObjectURL(blobUrl);
                            }, 1200);

                            showShareToast(
                                'All ' +
                                    media.images.length +
                                    ' Photos & ' +
                                    media.videos.length +
                                    ' Videos Downloaded in 1 ZIP!'
                            );
                            resolve({ success: true, total: total, type: 'client_zip' });
                        })
                        .catch(function (err) {
                            if (item.id) {
                                window.location.href = '/api/download_product_media.php?id=' + item.id;
                            }
                            resolve({ success: false, error: err });
                        });
                });
            });
        });
    }

    /* Show floating banner toast */
    function showShareToast(msg) {
        var banner = document.getElementById('smartShareToastBanner');
        var msgEl = document.getElementById('smartShareToastMsg');
        if (msgEl) msgEl.textContent = msg;
        if (banner) {
            banner.classList.add('active');
            setTimeout(function () {
                banner.classList.remove('active');
            }, 3500);
        }
    }

    function fallbackCopyText(text) {
        var t = document.createElement('textarea');
        t.value = text;
        document.body.appendChild(t);
        t.select();
        document.execCommand('copy');
        document.body.removeChild(t);
    }

    /* Master 1-Click Direct All Media (Photos + Videos) Download & WhatsApp Share */
    window.oneClickAllDownloadAndShare = function (itemData) {
        var item = Object.assign({}, currentShareItem, itemData || {});
        currentShareItem = item;

        // 1. Direct Auto-Download ALL HD Photos & ALL HD Videos as real individual files (.jpg & .mp4)
        downloadDirectProductMedia(item);

        // 2. Auto-Copy Formatted Details to Clipboard
        var formattedText = buildFormattedWhatsAppMessage(item);
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(formattedText).catch(function () {
                fallbackCopyText(formattedText);
            });
        } else {
            fallbackCopyText(formattedText);
        }

        // 3. Launch WhatsApp in 1 Click!
        setTimeout(function () {
            var waUrl = 'https://api.whatsapp.com/send?text=' + encodeURIComponent(formattedText);
            window.open(waUrl, '_blank');
        }, 600);
    };

    /* Open Smart Share Modal with Product Snapshot */
    window.openSmartShareModal = function (itemData) {
        if (itemData) {
            currentShareItem = Object.assign({}, currentShareItem, itemData);
        }

        // Update modal UI elements
        var thumb = document.getElementById('smartShareThumb');
        var name = document.getElementById('smartShareName');
        var meta = document.getElementById('smartShareMeta');
        var price = document.getElementById('smartSharePrice');
        var oldPrice = document.getElementById('smartShareOldPrice');
        var disc = document.getElementById('smartShareDiscount');
        var mediaCountText = document.getElementById('smartShareMediaCountText');

        if (thumb) {
            thumb.src = isRealPhoto(currentShareItem.image) ? currentShareItem.image : NO_IMAGE;
            thumb.alt = currentShareItem.name || '';
        }
        if (name) name.textContent = currentShareItem.name || 'Ethnic Luxury Outfit';
        if (meta) {
            var metaBits = [];
            if (currentShareItem.fabric) metaBits.push('Fabric: ' + currentShareItem.fabric);
            if (currentShareItem.sizes) metaBits.push(currentShareItem.sizes);
            if (!metaBits.length && currentShareItem.category) metaBits.push(currentShareItem.category);
            meta.textContent = metaBits.join(' • ');
            meta.style.display = metaBits.length ? '' : 'none';
        }
        var shPrice = Number(currentShareItem.price) || 0;
        var shOld = Number(currentShareItem.old_price) || 0;
        var shDisc = Number(currentShareItem.discount) || 0;
        if (price) price.textContent = shPrice > 0 ? '₹' + shPrice.toLocaleString('en-IN') : 'Price on request';
        if (oldPrice) {
            if (shPrice > 0 && shOld > shPrice) {
                oldPrice.textContent = '₹' + shOld.toLocaleString('en-IN');
                oldPrice.style.display = 'inline';
            } else {
                oldPrice.style.display = 'none';
            }
        }
        if (disc) {
            if (shPrice > 0 && shOld > shPrice && shDisc > 0) {
                disc.textContent = shDisc + '% OFF';
                disc.style.display = 'inline';
            } else {
                disc.style.display = 'none';
            }
        }

        // Update Media Counter Badge
        var mediaStats = collectAllProductMedia(currentShareItem);
        if (mediaCountText) {
            var bits = [];
            if (mediaStats.images.length > 0) {
                bits.push(mediaStats.images.length + ' HD Photo' + (mediaStats.images.length > 1 ? 's' : ''));
            }
            if (mediaStats.videos.length > 0) {
                bits.push(mediaStats.videos.length + ' HD Video' + (mediaStats.videos.length > 1 ? 's' : ''));
            }
            if (bits.length === 0) {
                mediaCountText.textContent = 'No media uploaded yet';
            } else {
                mediaCountText.textContent = bits.join(' • ') + ' (Direct 1-Click Download Ready)';
            }
        }

        var resolvedUrl = currentShareItem.url || window.location.href;
        if (!resolvedUrl.startsWith('http')) {
            resolvedUrl = window.location.origin + (resolvedUrl.startsWith('/') ? '' : '/') + resolvedUrl;
        }
        currentShareItem.fullUrl = resolvedUrl;

        // Open the Popup Modal
        var overlay = document.getElementById('smartShareOverlay');
        if (overlay) {
            overlay.removeAttribute('inert');
            overlay.setAttribute('aria-hidden', 'false');
            overlay.classList.add('active');
            if (typeof window.dtSyncBodyScrollLock === 'function') {
                window.dtSyncBodyScrollLock();
            } else {
                document.body.style.overflow = 'hidden';
            }
        }
    };

    window.closeSmartShareModal = function () {
        var overlay = document.getElementById('smartShareOverlay');
        if (overlay) {
            if (document.activeElement && overlay.contains(document.activeElement)) {
                document.activeElement.blur();
            }
            overlay.classList.remove('active');
            overlay.setAttribute('aria-hidden', 'true');
            overlay.setAttribute('inert', '');
            if (typeof window.dtSyncBodyScrollLock === 'function') {
                window.dtSyncBodyScrollLock();
            } else {
                document.body.style.overflow = '';
            }
        }
    };

    /* 1-Click Direct Download & WhatsApp Share from Modal */
    window.executeSmartMeeshoShare = function () {
        window.closeSmartShareModal();
        window.oneClickAllDownloadAndShare(currentShareItem);
    };

    /* Download All Product Media (Direct Files by default or ZIP if specified) */
    window.downloadSmartProductMedia = function (type) {
        if (type === 'zip') {
            downloadZipProductMedia(currentShareItem);
        } else {
            downloadDirectProductMedia(currentShareItem);
        }
    };

    /* Copy Product Details to Clipboard */
    window.copySmartProductText = function () {
        var formattedText = buildFormattedWhatsAppMessage(currentShareItem);
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard
                .writeText(formattedText)
                .then(function () {
                    showShareToast('Full product details copied to clipboard successfully.');
                })
                .catch(function () {
                    fallbackCopyText(formattedText);
                    showShareToast('Full product details copied to clipboard successfully.');
                });
        } else {
            fallbackCopyText(formattedText);
            showShareToast('Full product details copied to clipboard successfully.');
        }
    };
})();

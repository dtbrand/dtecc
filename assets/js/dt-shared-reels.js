/* ── Instagram-Style Role-Aware Adaptive Shoppable Reels Engine (PWA V4) ── */
(function() {
    var isMuted = false;
    var activeObs = null;
    var currentSlideIdx = 0;
    var totalReelSlides = 0;
    var _streamsMap = {};
    var _streamsLoaded = false;
    var _streamsPromise = null;
    var _activeHls = null;
    var _warmedSlideIdx = -1;
    var _userPausedMap = Object.create(null);
    var _MAX_STALL_RETRIES = 3;
    var _renderedEntries = [];

    function findReelProduct(pId) {
        var key = String(pId || '');
        if (!key) return null;
        var hit = getLiveCatalog().find(function(x) { return String(x && x.id) === key; });
        if (hit) return hit;
        for (var i = 0; i < _renderedEntries.length; i++) {
            var ep = _renderedEntries[i] && _renderedEntries[i].product;
            if (ep && String(ep.id) === key) return ep;
        }
        return null;
    }

    function getNetworkProfile(connOverride) {
        var conn = connOverride !== undefined ? connOverride : (typeof navigator !== 'undefined' && (navigator.connection || navigator.mozConnection || navigator.webkitConnection));
        var eff = String((conn && conn.effectiveType) || '').toLowerCase();
        var sd = Boolean(conn && conn.saveData);
        var dl = Number((conn && conn.downlink) || 0);
        var metered = sd || /^(slow-2g|2g|3g)$/.test(eff) || (dl > 0 && dl < 1.5);
        return { saveData: sd, effectiveType: eff || 'unknown', downlink: dl, metered: metered };
    }

    function mapStreamEntry(rawUrl, streamsMap) {
        if (!rawUrl || !streamsMap || typeof streamsMap !== 'object') return null;
        var s = String(rawUrl).trim();
        if (!s || /^https?:\/\//i.test(s) && s.indexOf('/') === -1) return null;
        // Keep query-signed or external URLs on original delivery path verbatim
        if (s.indexOf('?') !== -1 || s.indexOf('#') !== -1) return null;
        if (!s.startsWith('/media/') && !s.startsWith('/assets/')) return null;
        var entry = streamsMap[s];
        return entry && typeof entry === 'object' ? entry : null;
    }

    function pickRendition(entry, net, opts) {
        opts = opts || {};
        if (!entry || typeof entry !== 'object') return { kind: 'original', url: opts.originalUrl || '', label: 'original' };
        var mp4s = Array.isArray(entry.mp4) ? entry.mp4.slice().sort(function(a, b) { return Number(a.bitrate_kbps || 0) - Number(b.bitrate_kbps || 0); }) : [];
        var maxIdx = opts.stepDownFromSize ? mp4s.findIndex(function(x) { return Number(x.size) === Number(opts.stepDownFromSize); }) - 1 : -1;
        if (opts.forceStepDown && mp4s.length > 0) {
            var lower = maxIdx >= 0 ? mp4s[maxIdx] : mp4s[0];
            return { kind: 'mp4', url: lower.url, size: lower.size, bitrate_kbps: lower.bitrate_kbps, label: lower.size + 'p' };
        }
        if (net && net.metered) {
            if (mp4s.length > 0) {
                var low = mp4s[0];
                return { kind: 'mp4', url: low.url, size: low.size, bitrate_kbps: low.bitrate_kbps, label: low.size + 'p' };
            }
            return { kind: 'original', url: opts.originalUrl || entry.source || '', label: 'original' };
        }
        if (entry.hls && (opts.nativeHls || opts.hasHlsJs)) {
            return { kind: 'hls', url: entry.hls, mode: opts.nativeHls ? 'native' : 'hlsjs', label: 'auto' };
        }
        if (mp4s.length > 0) {
            var target = mp4s.find(function(x) { return Number(x.size) >= 540 && Number(x.size) <= 720; }) || mp4s[Math.min(mp4s.length - 1, 1)] || mp4s[0];
            if (opts.preferHigher && mp4s.length > 1) target = mp4s[mp4s.length - 1];
            return { kind: 'mp4', url: target.url, size: target.size, bitrate_kbps: target.bitrate_kbps, label: target.size + 'p' };
        }
        return { kind: 'original', url: opts.originalUrl || entry.source || '', label: 'original' };
    }

    function shouldWarmNext(net, bufferedAheadSec, currentWarmedIdx, nextIdx) {
        if (!net || net.metered) return false;
        if (Number(bufferedAheadSec || 0) < 4) return false;
        if (currentWarmedIdx === nextIdx) return false;
        return true;
    }

    if (typeof window !== 'undefined') {
        window.dtReelsAdaptive = {
            getNetworkProfile: getNetworkProfile,
            mapStreamEntry: mapStreamEntry,
            pickRendition: pickRendition,
            shouldWarmNext: shouldWarmNext,
        };
    }
    if (typeof module === 'object' && module.exports) {
        module.exports = {
            getNetworkProfile: getNetworkProfile,
            mapStreamEntry: mapStreamEntry,
            pickRendition: pickRendition,
            shouldWarmNext: shouldWarmNext,
        };
    }
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return;
    }

    function loadStreamsManifest() {
        if (_streamsLoaded) return Promise.resolve(_streamsMap);
        if (_streamsPromise) return _streamsPromise;
        _streamsPromise = fetch('/assets/reels/streams.json', { credentials: 'same-origin' })
            .then(function(r) { return r && r.ok ? r.json() : {}; })
            .then(function(d) {
                _streamsMap = (d && typeof d === 'object' && !Array.isArray(d)) ? d : {};
                _streamsLoaded = true;
                return _streamsMap;
            })
            .catch(function() {
                _streamsMap = {};
                _streamsPromise = null;
                return _streamsMap;
            });
        return _streamsPromise;
    }

    function destroyActiveHls() {
        if (_activeHls) {
            try { _activeHls.destroy(); } catch (_e) {}
            _activeHls = null;
        }
    }

    var _pausedBgVideos = [];
    function pauseBackgroundPageVideos() {
        _pausedBgVideos = [];
        document.querySelectorAll('video').forEach(function(v) {
            if (v.closest && v.closest('#reelsModalOverlay')) return;
            if (!v.paused) {
                _pausedBgVideos.push(v);
                try { v.pause(); } catch (_e) {}
            }
        });
    }
    function resumeBackgroundPageVideos() {
        var list = _pausedBgVideos.slice();
        _pausedBgVideos = [];
        list.forEach(function(v) {
            try {
                if (v && v.isConnected && v.paused) {
                    var p = v.play && v.play();
                    if (p && typeof p.catch === 'function') p.catch(function() {});
                }
            } catch (_e) {}
        });
    }

    function detachSlideMedia(slide) {
        if (!slide) return;
        var v = slide.querySelector('video');
        if (v) {
            v.dataset.dtAttached = '0';
            slide.classList.remove('is-buffering');
            if (v._dtStallTimer) { clearTimeout(v._dtStallTimer); v._dtStallTimer = null; }
            try { v.pause(); } catch (_e) {}
            // Keep attribute cleared WITHOUT calling load() so Chrome never fires a spurious error event into recovery
            if (v.getAttribute('src') && !slide.dataset.dtKeepWarm) {
                v.removeAttribute('src');
                v.ontimeupdate = null;
            }
        }
        var f = slide.querySelector('iframe');
        if (f && f.getAttribute('src')) {
            if (!f.dataset.dtSrc) f.dataset.dtSrc = f.getAttribute('src');
            f.removeAttribute('src');
        }
    }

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

    function normalizeEmbedUrl(raw) {
        var s = String(raw || '').trim();
        var ytWatch = s.match(/(?:youtube\.com\/watch\?.*v=|youtu\.be\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{6,15})/i);
        if (ytWatch && ytWatch[1]) {
            return 'https://www.youtube.com/embed/' + encodeURIComponent(ytWatch[1]) + '?rel=0&playsinline=1';
        }
        var ig = s.match(/instagram\.com\/(reel|p)\/([A-Za-z0-9_-]+)/i);
        if (ig && ig[1] && ig[2]) {
            return 'https://www.instagram.com/' + ig[1].toLowerCase() + '/' + encodeURIComponent(ig[2]) + '/embed/';
        }
        return s;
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
                if (ok) {
                    var finalSrc = kind === 'embed' ? normalizeEmbedUrl(src) : src;
                    if (!list.some(function(x) { return x.src === finalSrc; })) {
                        list.push({ kind: kind, src: finalSrc });
                    }
                }
            } else if (typeof item === 'string') {
                var s = item.trim();
                var isEmbed = /youtube|youtu\.be|vimeo|instagram\.com\/reel|instagram\.com\/p\/|fb\.watch/i.test(s);
                var kind2 = isEmbed ? 'embed' : (defaultKind || 'video');
                var ok2 = kind2 === 'embed' ? isValidReelMediaUrl(s, false) : isValidReelMediaUrl(s, true);
                if (ok2) {
                    var finalSrc2 = kind2 === 'embed' ? normalizeEmbedUrl(s) : s;
                    if (!list.some(function(x) { return x.src === finalSrc2; })) {
                        list.push({ kind: kind2, src: finalSrc2 });
                    }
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
                window.showToast('No videos uploaded yet');
            }
            return false;
        }

        totalReelSlides = allReelEntries.length;
        _renderedEntries = allReelEntries.slice();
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
            var isStartSlide = idx === safeStart;

            // Wave 230: Do NOT set product cover photo as <video poster> — Reels must show the real video directly
            // (real video-frame poster from streams.json is still applied by attachAndSelectSource when available).
            var mediaHtml = vidSrc !== ''
                ? '<video class="reel-video" data-orig-src="' + reEsc(vidSrc) + '" loop playsinline webkit-playsinline preload="none" disablepictureinpicture style="background:#0f0d0a;"></video>' +
                  '<div class="reel-buffer-ring dt-v4-ring" aria-hidden="true"></div>' +
                  '<button type="button" class="reel-retry-btn" hidden>Tap to Retry</button>'
                : '<iframe class="reel-video reel-embed" data-dt-src="' + reEsc(embedSrc) + '" title="' + pName + '" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"></iframe>';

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
        // V4c: Pause Hero & all background page videos so 100% bandwidth & decoder go to ONE active Reel!
        pauseBackgroundPageVideos();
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
        _warmedSlideIdx = -1;
        if (slides[safeStart]) {
            slides[safeStart].scrollIntoView({ behavior: 'auto' });
            // Start ONLY the active Reel synchronously inside user tap gesture — zero competing next-slide download on startup!
            playSlide(slides[safeStart]);
            recordWatchedProduct(allReelEntries[safeStart].product);
            loadStreamsManifest();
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
        destroyActiveHls();
        _warmedSlideIdx = -1;
        if (track) {
            track.querySelectorAll('.reel-slide').forEach(function(slide) {
                delete slide.dataset.dtKeepWarm;
                detachSlideMedia(slide);
            });
        }
        resumeBackgroundPageVideos();
    };

    function warmSlideAhead(slide, idx) {
        if (!slide) return;
        var nVid = slide.querySelector('video');
        if (!nVid || nVid.dataset.dtAttached === '1') return;
        var origUrl = nVid.dataset.origSrc || '';
        if (!origUrl) return;
        _warmedSlideIdx = idx;
        slide.dataset.dtKeepWarm = '1';
        var nEntry = mapStreamEntry(origUrl, _streamsMap);
        var nPicked = pickRendition(nEntry, getNetworkProfile(), { originalUrl: origUrl });
        if (nPicked.kind === 'mp4' || nPicked.kind === 'original') {
            if (!nVid.getAttribute('src')) {
                nVid.setAttribute('preload', 'metadata');
                nVid.setAttribute('src', nPicked.url);
                nVid.dataset.dtAttached = '1';
                nVid.dataset.dtKind = nPicked.kind;
            }
        }
    }

    function attachAndSelectSource(slide, video, opts) {
        opts = opts || {};
        var origUrl = video.dataset.origSrc || '';
        if (!origUrl) return;
        var entry = mapStreamEntry(origUrl, _streamsMap);
        var net = getNetworkProfile();
        var nativeHls = false;
        try { nativeHls = Boolean(video.canPlayType && video.canPlayType('application/vnd.apple.mpegurl')); } catch (_e) {}
        var hasHlsJs = typeof window.Hls === 'function' && (!window.Hls.isSupported || window.Hls.isSupported());
        var picked = opts.forceOriginal
            ? { kind: 'original', url: origUrl, label: 'original' }
            : pickRendition(entry, net, {
                  originalUrl: origUrl,
                  nativeHls: nativeHls,
                  hasHlsJs: hasHlsJs,
                  forceStepDown: !!opts.forceStepDown,
                  stepDownFromSize: opts.stepDownFromSize,
                  preferHigher: !!opts.preferHigher,
              });
        var resumeAt = Number(opts.resumeTime || 0);
        destroyActiveHls();
        video.dataset.dtCurSize = picked.size ? String(picked.size) : '';
        video.dataset.dtKind = picked.kind;
        video.dataset.dtAttached = '1';
        if (entry && entry.poster && !video.getAttribute('poster')) video.setAttribute('poster', entry.poster);

        if (picked.kind === 'hls' && picked.mode === 'hlsjs' && hasHlsJs) {
            try {
                var hls = new window.Hls({ maxBufferLength: net.metered ? 6 : 12, enableWorker: true });
                _activeHls = hls;
                hls.loadSource(picked.url);
                hls.attachMedia(video);
                hls.on(window.Hls.Events.ERROR, function(_ev, data) {
                    if (data && data.fatal) {
                        destroyActiveHls();
                        attachAndSelectSource(slide, video, { forceOriginal: true, resumeTime: video.currentTime });
                    }
                });
            } catch (_e) {
                video.src = origUrl;
            }
        } else if (video.getAttribute('src') !== picked.url) {
            video.setAttribute('src', picked.url);
            if (opts.forceReload === true) {
                try { video.load(); } catch (_e) {}
            }
        }
        if (resumeAt > 0.2) {
            video.addEventListener('loadedmetadata', function restorePos() {
                try { video.currentTime = resumeAt; } catch (_e) {}
            }, { once: true });
        }
    }

    function playSlide(slide) {
        if (!slide) return;
        var idx = parseInt(slide.dataset.index || '0', 10) || 0;
        currentSlideIdx = idx;
        delete slide.dataset.dtKeepWarm;
        var embed = slide.querySelector('iframe');
        if (embed && !embed.getAttribute('src') && embed.dataset.dtSrc) {
            embed.setAttribute('src', embed.dataset.dtSrc);
        }
        var video = slide.querySelector('video');
        if (!video) return;
        var retryBtn = slide.querySelector('.reel-retry-btn');
        var setBuf = function(on) { slide.classList.toggle('is-buffering', !!on); };
        var showRetry = function(on) { if (retryBtn) retryBtn.hidden = !on; };

        if (video.dataset.dtAttached !== '1' || !video.getAttribute('src')) {
            video.dataset.dtRetries = '0';
            attachAndSelectSource(slide, video);
        }
        if (video.getAttribute('preload') !== 'auto') video.setAttribute('preload', 'auto');

        if (!video.__dtBufBound) {
            video.__dtBufBound = true;
            if (retryBtn) {
                retryBtn.addEventListener('click', function(ev) {
                    ev.stopPropagation();
                    showRetry(false);
                    _userPausedMap[idx] = false;
                    video.dataset.dtRetries = '0';
                    attachAndSelectSource(slide, video, { forceReload: true, resumeTime: video.currentTime });
                    video.muted = isMuted;
                    video.play().catch(function() {});
                });
            }
            var triggerRecovery = function(fromError) {
                if (video.dataset.dtAttached !== '1') return;
                var ov = document.getElementById('reelsModalOverlay');
                if (!ov || !ov.classList.contains('open')) return;
                var curSize = Number(video.dataset.dtCurSize || 0);
                // If already playing original MP4 without lower variant and only buffering past stall timeout, offer retry calmly instead of infinite spin.
                if (!fromError && curSize <= 0) {
                    setBuf(false);
                    showRetry(true);
                    return;
                }
                var retries = parseInt(video.dataset.dtRetries || '0', 10) || 0;
                if (retries >= _MAX_STALL_RETRIES) {
                    setBuf(false);
                    showRetry(true);
                    return;
                }
                video.dataset.dtRetries = String(retries + 1);
                attachAndSelectSource(slide, video, {
                    forceStepDown: curSize > 240,
                    stepDownFromSize: curSize || undefined,
                    forceOriginal: retries === _MAX_STALL_RETRIES - 1 || curSize <= 0,
                    forceReload: true,
                    resumeTime: video.currentTime,
                });
                video.muted = isMuted;
                video.play().catch(function() {});
            };
            video.addEventListener('waiting', function() {
                if (video.dataset.dtAttached !== '1') return;
                setBuf(true);
                if (video._dtStallTimer) clearTimeout(video._dtStallTimer);
                video._dtStallTimer = setTimeout(function() { triggerRecovery(false); }, 6000);
            });
            video.addEventListener('stalled', function() {
                if (video.dataset.dtAttached !== '1' || video.paused || video.readyState >= 3) return;
                setBuf(true);
                if (video._dtStallTimer) clearTimeout(video._dtStallTimer);
                video._dtStallTimer = setTimeout(function() { triggerRecovery(false); }, 6000);
            });
            video.addEventListener('loadstart', function() {
                if (video.dataset.dtAttached === '1' && video.readyState < 2) setBuf(true);
            });
            video.addEventListener('playing', function() {
                setBuf(false);
                showRetry(false);
                if (video._dtStallTimer) { clearTimeout(video._dtStallTimer); video._dtStallTimer = null; }
            });
            video.addEventListener('canplay', function() {
                setBuf(false);
                if (video._dtStallTimer) { clearTimeout(video._dtStallTimer); video._dtStallTimer = null; }
            });
            video.addEventListener('loadeddata', function() {
                setBuf(false);
                if (video._dtStallTimer) { clearTimeout(video._dtStallTimer); video._dtStallTimer = null; }
            });
            video.addEventListener('pause', function() {
                if (video._dtStallTimer) { clearTimeout(video._dtStallTimer); video._dtStallTimer = null; }
                if (_userPausedMap[idx]) setBuf(false);
            });
            video.addEventListener('error', function() {
                if (video.dataset.dtAttached !== '1' || !video.getAttribute('src')) return;
                triggerRecovery(true);
            });
        }

        if (_userPausedMap[idx]) return;
        setBuf(video.readyState < 2);
        video.muted = isMuted;
        var playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(function() {
                if (!video.muted) {
                    video.muted = true;
                    isMuted = true;
                    updateMuteIcon();
                    video.play().catch(function() { setBuf(false); showRetry(true); });
                } else {
                    setBuf(false);
                    showRetry(true);
                }
            });
        }
        var pBar = slide.querySelector('.reel-progress-bar');
        video.ontimeupdate = function() {
            if (video.readyState >= 2 && !video.paused) {
                setBuf(false);
                showRetry(false);
            }
            if (video.duration && pBar) {
                pBar.style.width = ((video.currentTime / video.duration) * 100) + '%';
            }
            // Warm AT MOST 1 next slide (metadata only!) once current video is PLAYING and has >= 4s buffered on a healthy connection
            try {
                if (!video.paused && video.readyState >= 3 && video.buffered && video.buffered.length > 0) {
                    var ahead = video.buffered.end(video.buffered.length - 1) - video.currentTime;
                    if (shouldWarmNext(getNetworkProfile(), ahead, _warmedSlideIdx, idx + 1)) {
                        var track = document.getElementById('reelsTrack');
                        var allS = track ? track.querySelectorAll('.reel-slide') : [];
                        warmSlideAhead(allS[idx + 1], idx + 1);
                    }
                }
            } catch (_e) {}
        };
    }

    function pauseOtherSlides(activeSlide) {
        var track = document.getElementById('reelsTrack');
        if (!track) return;
        track.querySelectorAll('.reel-slide').forEach(function(slide) {
            if (slide !== activeSlide) {
                detachSlideMedia(slide);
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

        activeObs = new IntersectionObserver(function(entries) {
            entries.forEach(function(entry) {
                if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
                    pauseOtherSlides(entry.target);
                    playSlide(entry.target);
                    var idx = parseInt(entry.target.dataset.index || '0', 10) || 0;
                    updateCounter(idx);
                    var p = findReelProduct(entry.target.dataset.productId);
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
            var singleTapTimer = null;

            if (video) {
                video.addEventListener('click', function() {
                    var now = Date.now();
                    if (now - lastTap < 290) {
                        if (singleTapTimer) { clearTimeout(singleTapTimer); singleTapTimer = null; }
                        var pId = slide.dataset.productId;
                        var p = findReelProduct(pId);
                        if (!p) return;
                        if (heartPop) {
                            heartPop.classList.add('active');
                            setTimeout(function() { heartPop.classList.remove('active'); }, 620);
                        }
                        // Double-tap ALWAYS likes (never accidentally removes an existing save)
                        if (!getWishStateFor(p.id)) {
                            if (typeof window.dtToggleWishlist === 'function') window.dtToggleWishlist(p);
                            else if (typeof window.toggleWishlistProduct === 'function') window.toggleWishlistProduct(p);
                        }
                        var wishBtn = slide.querySelector('.reel-wishlist-action .reel-action-btn-circle');
                        var wishLbl = slide.querySelector('.reel-wishlist-action .reel-action-label');
                        if (wishBtn) wishBtn.classList.add('liked');
                        if (wishLbl) wishLbl.textContent = 'Saved';
                    } else {
                        if (singleTapTimer) clearTimeout(singleTapTimer);
                        singleTapTimer = setTimeout(function() {
                            singleTapTimer = null;
                            if (video.paused) {
                                _userPausedMap[parseInt(slide.dataset.index || '0', 10) || 0] = false;
                                video.play().catch(function() {});
                                if (playIcon) {
                                    playIcon.innerHTML = '<svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>';
                                    playIcon.classList.add('show');
                                    setTimeout(function() { playIcon.classList.remove('show'); }, 450);
                                }
                            } else {
                                _userPausedMap[parseInt(slide.dataset.index || '0', 10) || 0] = true;
                                video.pause();
                                if (playIcon) {
                                    playIcon.innerHTML = '<svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>';
                                    playIcon.classList.add('show');
                                    setTimeout(function() { playIcon.classList.remove('show'); }, 750);
                                }
                            }
                        }, 250);
                    }
                    lastTap = now;
                });
            }

            var wishAction = slide.querySelector('.reel-wishlist-action');
            if (wishAction) {
                wishAction.addEventListener('click', function() {
                    var pId = slide.dataset.productId;
                    var p = findReelProduct(pId);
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
                    window.open('https://api.whatsapp.com/send?phone=' + getWhatsAppNumber() + '&text=' + encodeURIComponent(msg), '_blank', 'noopener,noreferrer');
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
                    } else if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(shareText).then(function() {
                            if (typeof window.showToast === 'function') window.showToast('Product link copied!');
                        }).catch(function() {
                            if (typeof window.showToast === 'function') window.showToast('Could not copy link. Copy from address bar.', 'error');
                        });
                    } else if (typeof window.showToast === 'function') {
                        window.showToast('Share not supported on this browser.', 'error');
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

        document.addEventListener('visibilitychange', function() {
            var ov = document.getElementById('reelsModalOverlay');
            if (!ov || !ov.classList.contains('open')) return;
            var track = document.getElementById('reelsTrack');
            if (!track) return;
            if (document.hidden) {
                track.querySelectorAll('video').forEach(function(v) { try { v.pause(); } catch (_e) {} });
            } else {
                var slides = track.querySelectorAll('.reel-slide');
                var activeSlide = slides[currentSlideIdx];
                if (activeSlide && !_userPausedMap[currentSlideIdx]) {
                    var v = activeSlide.querySelector('video');
                    if (v) v.play().catch(function() {});
                }
            }
        });

        document.addEventListener('keydown', function(e) {
            var ov = document.getElementById('reelsModalOverlay');
            if (!ov || !ov.classList.contains('open')) return;
            var tag = String((e.target && e.target.tagName) || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) {
                if (e.key === 'Escape') window.closeReelsModal();
                return;
            }
            if (e.key === 'Escape') window.closeReelsModal();
            else if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); goToSlideOffset(1); }
            else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); goToSlideOffset(-1); }
            else if (e.key === 'm' || e.key === 'M') { if (muteBtn) muteBtn.click(); }
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function() { initReelsControls(); setTimeout(loadStreamsManifest, 800); });
    else { initReelsControls(); setTimeout(loadStreamsManifest, 800); }
})();

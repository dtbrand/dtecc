/**
 * dt-storefront-live.js — Real-Time Storefront Sync with Admin Panel & CMS API
 * DT Brand's & Jai Hanuman Tex
 *
 * Fetches GET /api/content.php (no-store) on load so any change saved in Admin
 * (Hero Sliders, Promotional Banners, Announcement Bar, Navigation Menu,
 * Homepage Section Visibility, Social Channel Links, and Route SEO Metadata)
 * reflects immediately on BOTH Hostinger PHP and Cloudflare Workers without
 * needing a rebuild or redeploy.
 */
(function () {
    'use strict';

    function esc(val) {
        return String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function isVideoUrl(url) {
        return /\.(mp4|webm|mov|m4v|ogv|ogg)(\?|#|$)/i.test(String(url || ''));
    }

    function safeHref(raw, fallback) {
        var s = String(raw || '').trim();
        if (!s) return fallback || '/shop';
        if ((s.startsWith('/') && !s.startsWith('//') && !s.startsWith('/\\')) || /^https?:\/\//i.test(s) || s.startsWith('#')) return s;
        return fallback || '/shop';
    }

    function applyHeroSlider(banners) {
        var sliderWrap = document.getElementById('coyuHeroVideoSlider');
        var section = sliderWrap ? sliderWrap.closest('.coyu-hero-video-section') : null;
        if (!sliderWrap || !Array.isArray(banners)) return;

        var heroSlides = banners
            .filter(function (b) {
                var p = String(b.placement || 'hero').toLowerCase();
                var st = String(b.status || 'active').toLowerCase();
                return (p === 'hero' || p === 'slider' || p === '') && st === 'active';
            })
            .sort(function (a, b) {
                return Number(a.display_order || 0) - Number(b.display_order || 0) || Number(a.id || 0) - Number(b.id || 0);
            });

        if (heroSlides.length === 0) {
            if (section) section.style.display = 'none';
            sliderWrap.dataset.dtHeroKey = '__EMPTY__';
            return;
        }
        if (section) section.style.display = '';

        var heroKey = heroSlides
            .map(function (b) {
                return [
                    b.id || '',
                    b.display_order || 0,
                    b.status || '',
                    b.video_url || '',
                    b.image_url || b.image || '',
                    b.title || '',
                    b.subtitle || '',
                    b.link_url || b.cta_link || '',
                ].join('~');
            })
            .join('|');
        if (sliderWrap.dataset.dtHeroKey === heroKey) {
            return;
        }
        // Skip DOM teardown ONLY when Worker Edge SSR actually rendered these exact slides (data-dt-ssr-hero="1")
        if (
            !sliderWrap.dataset.dtHeroKey &&
            sliderWrap.getAttribute('data-dt-ssr-hero') === '1' &&
            window.DT_SSR_LIVE_CONTENT &&
            Array.isArray(window.DT_SSR_LIVE_CONTENT.banners)
        ) {
            var ssrKey = window.DT_SSR_LIVE_CONTENT.banners
                .filter(function (b) {
                    var p = String(b.placement || 'hero').toLowerCase();
                    var st = String(b.status || 'active').toLowerCase();
                    return (p === 'hero' || p === 'slider' || p === '') && st === 'active';
                })
                .sort(function (a, b) {
                    return Number(a.display_order || 0) - Number(b.display_order || 0) || Number(a.id || 0) - Number(b.id || 0);
                })
                .map(function (b) {
                    return [
                        b.id || '',
                        b.display_order || 0,
                        b.status || '',
                        b.video_url || '',
                        b.image_url || b.image || '',
                        b.title || '',
                        b.subtitle || '',
                        b.link_url || b.cta_link || '',
                    ].join('~');
                })
                .join('|');
            if (ssrKey === heroKey) {
                sliderWrap.dataset.dtHeroKey = heroKey;
                return;
            }
        }
        sliderWrap.dataset.dtHeroKey = heroKey;

        var track = sliderWrap.querySelector('.coyu-video-track');
        var indWrap = sliderWrap.querySelector('.coyu-slider-indicators');
        if (!track) return;

        var isMobile = window.innerWidth <= 768;
        track.innerHTML = heroSlides
            .map(function (b, idx) {
                var deskImg = b.image_url || b.image || '/assets/images/product1.webp';
                var mobImg = b.image_mobile_url || b.image_mobile || deskImg;
                var explicitVid = b.video_url || '';
                var chosenImg = isMobile && mobImg ? mobImg : deskImg;
                var mediaUrl = explicitVid && isVideoUrl(explicitVid) ? explicitVid : chosenImg;
                var isVid =
                    isVideoUrl(mediaUrl) || String(b.media_type || '').toLowerCase() === 'video';
                var posterCandidate =
                    chosenImg && !isVideoUrl(chosenImg)
                        ? chosenImg
                        : deskImg && !isVideoUrl(deskImg)
                          ? deskImg
                          : '';
                var posterAttr = posterCandidate ? ' poster="' + esc(posterCandidate) + '"' : '';
                var badge = b.badge_text || b.badge || '';
                var title = b.title || "DT Brand's";
                var sub = b.subtitle || '';
                var ctaText = b.button_text || b.cta_text || 'Explore Collection';
                var ctaLink = safeHref(b.link_url || b.cta_link || b.cta_url, '/shop');
                var isFirstSlide = idx === 0;
                var heroConn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
                var heroSlow = Boolean(heroConn && (heroConn.saveData || /^(slow-2g|2g)$/i.test(String(heroConn.effectiveType || ''))));
                var mediaHtml = isVid
                    ? '<video src="' +
                      esc(mediaUrl) +
                      '"' +
                      posterAttr +
                      ' class="coyu-video-bg"' +
                      (isFirstSlide && !heroSlow ? ' autoplay preload="auto"' : ' preload="metadata"') +
                      ' muted playsinline webkit-playsinline loop style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 20%;display:block;opacity:1;background:#0f0d0a;"></video>'
                    : '<img src="' +
                      esc(mediaUrl) +
                      '" alt="' +
                      esc(title) +
                      '" class="coyu-video-poster" decoding="async"' +
                      (isFirstSlide ? ' fetchpriority="high"' : ' loading="lazy" fetchpriority="low"') +
                      ' style="object-position:top center;" />';
                var headingTag = idx === 0 ? 'h1' : 'h2';
                var cleanCta = String(ctaLink || '').trim().toLowerCase();
                var partnerTarget = /^\/reseller(?:\.php)?(?:[?#]|$)/.test(cleanCta)
                    ? 'reseller'
                    : /^\/wholesale(?:\.php)?(?:[?#]|$)/.test(cleanCta)
                      ? 'wholesale'
                      : '';
                var effectiveCtaLink = partnerTarget
                    ? '/account.php?tab=login&redirect=' +
                      encodeURIComponent(partnerTarget === 'wholesale' ? '/wholesale.php' : '/reseller.php')
                    : ctaLink;
                var partnerAttrs = partnerTarget
                    ? ' data-partner-cta="' +
                      partnerTarget +
                      '" onclick="return window.dtGoPartnerPortal ? window.dtGoPartnerPortal(event, \'' +
                      partnerTarget +
                      '\') : true;"'
                    : '';
                return (
                    '<div class="coyu-video-slide' +
                    (idx === 0 ? ' active' : '') +
                    '" data-slide-index="' +
                    idx +
                    '">' +
                    '<div class="coyu-video-slide-media">' +
                    mediaHtml +
                    '</div>' +
                    '<div class="coyu-video-overlay"></div>' +
                    '<div class="coyu-slide-content">' +
                    (badge ? '<span class="coyu-slide-badge">' + esc(badge) + '</span>' : '') +
                    '<' +
                    headingTag +
                    ' class="coyu-slide-slogan">' +
                    esc(title) +
                    '</' +
                    headingTag +
                    '>' +
                    (sub ? '<p class="coyu-slide-sub">' + esc(sub) + '</p>' : '') +
                    '<div class="coyu-slide-cta-row">' +
                    '<a href="' +
                    esc(effectiveCtaLink) +
                    '" class="coyu-slide-cta-primary"' +
                    partnerAttrs +
                    '>' +
                    '<span>' +
                    esc(ctaText) +
                    '</span>' +
                    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>' +
                    '</a>' +
                    '</div>' +
                    '</div>' +
                    '</div>'
                );
            })
            .join('');

        track.style.transform = 'translateX(0%)';
        if (indWrap) {
            indWrap.innerHTML = heroSlides
                .map(function (_b, idx) {
                    return (
                        '<div class="coyu-indicator-bar' +
                        (idx === 0 ? ' active' : '') +
                        '" data-index="' +
                        idx +
                        '"><div class="coyu-indicator-fill"></div></div>'
                    );
                })
                .join('');
        }

        if (typeof window.dtReinitHeroSlider === 'function') {
            window.dtReinitHeroSlider();
        }
    }

    function applySignatureCollections(banners, configuredPlacements) {
        if (!Array.isArray(banners)) return;
        var grid = document.querySelector('.collections-banner-grid');
        if (!grid) return;
        var secWrap = grid.closest('section') || grid.parentElement;
        var cards = banners
            .filter(function (b) {
                var p = String(b.placement || '').trim().toLowerCase();
                var st = String(b.status || 'active').trim().toLowerCase();
                return p === 'signature_collection' && st === 'active';
            })
            .sort(function (a, b) {
                return Number(a.display_order || 0) - Number(b.display_order || 0) || Number(a.id || 0) - Number(b.id || 0);
            });
        var isConfigured = Array.isArray(configuredPlacements) && configuredPlacements.indexOf('signature_collection') !== -1;
        if (cards.length === 0) {
            if (isConfigured && secWrap) secWrap.style.display = 'none';
            return; // keep defaults only if Admin has never added signature_collection rows
        }
        if (secWrap) secWrap.style.display = '';
        var isMobSig = window.innerWidth <= 767;
        grid.innerHTML = cards
            .map(function (b, idx) {
                var deskImg = b.image_url || b.image || '/assets/images/product' + ((idx % 6) + 1) + '.png';
                var mobImg = b.image_mobile_url || b.image_mobile || deskImg;
                var img = isMobSig && mobImg ? mobImg : deskImg;
                var safeCssImg = String(img).replace(/['"\\()]/g, function (ch) { return '\\' + ch; });
                var isVid = isVideoUrl(img);
                var title = b.title || 'Collection';
                var badge = b.badge_text || b.badge || 'CURATED';
                var cta = b.button_text || b.cta_text || 'Explore';
                var href = safeHref(b.link_url || b.cta_link || b.cta_url, '/shop');
                var cls = idx % 3 === 0 ? 'col-bridal' : idx % 3 === 1 ? 'col-festive' : 'col-party';
                var bgStyle = isVid
                    ? 'position:relative;overflow:hidden;background:#181512;'
                    : 'background-image:linear-gradient(180deg,rgba(15,12,8,0.12) 0%,rgba(15,12,8,0.78) 100%),url(\'' + esc(safeCssImg) + '\');background-size:cover;background-position:center;';
                var vidEl = isVid
                    ? '<video src="' + esc(img) + '" autoplay muted loop playsinline preload="metadata" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.85;pointer-events:none;z-index:0;"></video>'
                    : '';
                return (
                    '<div class="col-banner-card ' + cls + '" style="cursor:pointer;' + bgStyle + '" onclick="window.location.href=this.dataset.href;" data-href="' + esc(href) + '">' +
                    vidEl +
                    '<div class="col-banner-content" style="position:relative;z-index:2;">' +
                    '<span class="col-tag">' + esc(badge) + '</span>' +
                    '<h3 class="col-title">' + esc(title) + '</h3>' +
                    '<span class="col-link">' + esc(cta) + ' <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;margin-left:4px;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></span>' +
                    '</div></div>'
                );
            })
            .join('');
    }

    function applyShopHeroBanners(banners, configuredPlacements) {
        if (!Array.isArray(banners)) return;
        var track = document.getElementById('heroBannerTrack');
        if (!track) return;
        var secWrap = track.closest('.hero-banner-section') || track.closest('section');
        var slides = banners
            .filter(function (b) {
                var p = String(b.placement || '').trim().toLowerCase();
                var st = String(b.status || 'active').trim().toLowerCase();
                return p === 'shop_banner' && st === 'active';
            })
            .sort(function (a, b) {
                return Number(a.display_order || 0) - Number(b.display_order || 0) || Number(a.id || 0) - Number(b.id || 0);
            });
        var isConfigured = Array.isArray(configuredPlacements) && configuredPlacements.indexOf('shop_banner') !== -1;
        if (slides.length === 0) {
            if (isConfigured && secWrap) secWrap.style.display = 'none';
            return; // keep defaults only if Admin has never configured shop_banner rows
        }
        if (secWrap) secWrap.style.display = '';
        var isMobShop = window.innerWidth <= 767;
        track.innerHTML = slides
            .map(function (b, idx) {
                var deskImg = b.image_url || b.image || '/assets/images/product' + ((idx % 6) + 1) + '.png';
                var mobImg = b.image_mobile_url || b.image_mobile || deskImg;
                var img = isMobShop && mobImg ? mobImg : deskImg;
                var isVid = isVideoUrl(img);
                var title = b.title || 'Featured Collection';
                var sub = b.subtitle || '';
                var badge = b.badge_text || b.badge || 'FEATURED';
                var cta = b.button_text || b.cta_text || 'Explore Collection';
                var href = safeHref(b.link_url || b.cta_link || b.cta_url, '/shop');
                var cls = 'hero-slide-' + ((idx % 3) + 1);
                var media = isVid
                    ? '<video src="' + esc(img) + '" autoplay muted loop playsinline preload="metadata" style="width:100%;height:100%;object-fit:cover;border-radius:10px;display:block;"></video>'
                    : '<img src="' + esc(img) + '" alt="' + esc(title) + '" loading="lazy" />';
                return (
                    '<div class="hero-banner-slide ' + cls + '" style="cursor:pointer;" onclick="window.location.href=this.dataset.href;" data-href="' + esc(href) + '">' +
                    '<div class="hero-slide-content">' +
                    '<span class="hero-slide-tag">' + esc(badge) + '</span>' +
                    '<h2 class="hero-slide-title">' + esc(title) + '</h2>' +
                    (sub ? '<p class="hero-slide-desc">' + esc(sub) + '</p>' : '') +
                    '<button type="button" class="hero-slide-btn dt-btn dt-btn-gold">' + esc(cta) + ' <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="margin-left:4px;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></button>' +
                    '</div>' +
                    '<div class="hero-slide-img-wrap">' + media + '</div>' +
                    '</div>'
                );
            })
            .join('');
        var dotsWrap = document.getElementById('heroBannerDots');
        var prevArrow = document.getElementById('heroBannerPrevBtn');
        var nextArrow = document.getElementById('heroBannerNextBtn');
        var showNav = slides.length > 1;
        if (prevArrow) prevArrow.style.display = showNav ? '' : 'none';
        if (nextArrow) nextArrow.style.display = showNav ? '' : 'none';
        if (dotsWrap) {
            dotsWrap.style.display = showNav ? '' : 'none';
            dotsWrap.innerHTML = showNav
                ? slides
                      .map(function (_s, idx) {
                          return '<span class="hero-banner-dot' + (idx === 0 ? ' active' : '') + '" data-slide="' + idx + '"></span>';
                      })
                      .join('')
                : '';
        }
        track.style.transform = 'translateX(0%)';
        if (typeof window.dtReinitShopBannerSlider === 'function') {
            window.dtReinitShopBannerSlider();
        }
    }

    function applyPromoStrips(banners) {
        if (!Array.isArray(banners)) return;
        var strips = banners
            .filter(function (b) {
                var p = String(b.placement || '').trim().toLowerCase();
                var st = String(b.status || 'active').trim().toLowerCase();
                return p === 'promo_strip' && st === 'active';
            })
            .sort(function (a, b) {
                return Number(a.display_order || 0) - Number(b.display_order || 0) || Number(a.id || 0) - Number(b.id || 0);
            });
        var existing = document.getElementById('dtLivePromoStripsWrap');
        if (strips.length === 0) {
            if (existing) existing.remove();
            return;
        }
        var anchor = document.querySelector('.home-quick-access-section');
        if (!anchor) return;
        if (!existing) {
            existing = document.createElement('section');
            existing.id = 'dtLivePromoStripsWrap';
            existing.setAttribute('aria-label', 'Promotional Strips');
            existing.style.cssText = 'max-width:1280px;margin:14px auto;padding:0 16px;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:12px;';
            anchor.parentNode.insertBefore(existing, anchor.nextSibling);
        }
        existing.innerHTML = strips
            .map(function (b) {
                var img = b.image_url || b.image || '';
                var isVid = isVideoUrl(img);
                var title = b.title || "Special Offer";
                var sub = b.subtitle || '';
                var badge = b.badge_text || b.badge || '';
                var ctaText = b.button_text || b.cta_text || 'Shop Now';
                var href = safeHref(b.link_url || b.cta_link || b.cta_url, '/shop');
                var bgMedia = isVid
                    ? '<video src="' + esc(img) + '" autoplay muted loop playsinline preload="metadata" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.42;pointer-events:none;"></video>'
                    : img
                      ? '<img src="' + esc(img) + '" alt="' + esc(title) + '" loading="lazy" decoding="async" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.36;pointer-events:none;">'
                      : '';
                return (
                    '<a href="' + esc(href) + '" style="position:relative;overflow:hidden;border-radius:16px;padding:18px 20px;background:linear-gradient(135deg,#181512 0%,#2B2318 100%);border:1.5px solid #C5A859;color:#FAF5E8;text-decoration:none;display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:92px;box-shadow:0 8px 24px rgba(24,21,18,0.12);">' +
                    bgMedia +
                    '<div style="position:relative;z-index:2;min-width:0;">' +
                    (badge ? '<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#D4AF37;color:#181512;font-size:10px;font-weight:800;letter-spacing:0.05em;text-transform:uppercase;margin-bottom:5px;">' + esc(badge) + '</span>' : '') +
                    '<div style="font-size:1.05rem;font-weight:800;line-height:1.25;color:#FFFFFF;">' + esc(title) + '</div>' +
                    (sub ? '<div style="font-size:0.8rem;color:#F3E5AB;margin-top:3px;">' + esc(sub) + '</div>' : '') +
                    '</div>' +
                    '<span style="position:relative;z-index:2;flex-shrink:0;padding:8px 14px;border-radius:999px;background:linear-gradient(135deg,#C5A859,#E7CC7D);color:#181512;font-size:12px;font-weight:800;white-space:nowrap;">' + esc(ctaText) + ' &rarr;</span>' +
                    '</a>'
                );
            })
            .join('');
    }

    function applyPromotionalPopup(banners) {
        if (!Array.isArray(banners)) return;
        var popups = banners
            .filter(function (b) {
                var p = String(b.placement || '').trim().toLowerCase();
                var st = String(b.status || 'active').trim().toLowerCase();
                return p === 'popup' && st === 'active';
            })
            .sort(function (a, b) {
                return Number(a.display_order || 0) - Number(b.display_order || 0) || Number(a.id || 0) - Number(b.id || 0);
            });
        if (popups.length === 0) return;
        var p = popups[0];
        var dismissKey = 'dt_popup_dismissed_' + (p.id || '0');
        try {
            if (sessionStorage.getItem(dismissKey) === '1') return;
        } catch (_e) {}
        if (document.getElementById('dtLivePromoPopup')) return;
        if (window.location.pathname.indexOf('/checkout') !== -1 || window.location.pathname.indexOf('/admin') !== -1) return;

        var img = p.image_url || p.image || '';
        var isVid = isVideoUrl(img);
        var title = p.title || "Special Offer";
        var sub = p.subtitle || '';
        var badge = p.badge_text || p.badge || '';
        var ctaText = p.button_text || p.cta_text || 'Explore Now';
        var href = safeHref(p.link_url || p.cta_link || p.cta_url, '/shop');

        var wrap = document.createElement('div');
        wrap.id = 'dtLivePromoPopup';
        wrap.style.cssText = 'position:fixed;inset:0;z-index:1900000;background:rgba(15,12,8,0.68);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';
        wrap.innerHTML =
            '<div style="position:relative;max-width:420px;width:100%;background:#FFFDF8;border:2px solid #C5A859;border-radius:18px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.4);text-align:center;">' +
            '<button type="button" id="dtLivePromoPopupClose" aria-label="Close" style="position:absolute;top:10px;right:10px;z-index:5;width:32px;height:32px;border-radius:999px;border:1px solid rgba(197,168,89,0.6);background:rgba(24,21,18,0.78);color:#fff;font-size:19px;font-weight:700;cursor:pointer;line-height:1;">&times;</button>' +
            (img
                ? isVid
                    ? '<video src="' + esc(img) + '" autoplay muted loop playsinline style="width:100%;max-height:240px;object-fit:cover;display:block;background:#181512;"></video>'
                    : '<img src="' + esc(img) + '" alt="' + esc(title) + '" style="width:100%;max-height:240px;object-fit:cover;display:block;">'
                : '') +
            '<div style="padding:18px 20px 20px;">' +
            (badge ? '<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#FAF5E8;border:1px solid #C5A859;color:#6F5218;font-size:10.5px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;margin-bottom:8px;">' + esc(badge) + '</span>' : '') +
            '<h3 style="margin:0 0 6px;font-size:1.2rem;font-weight:800;color:#181512;">' + esc(title) + '</h3>' +
            (sub ? '<p style="margin:0 0 14px;font-size:0.86rem;color:#574E42;line-height:1.45;">' + esc(sub) + '</p>' : '') +
            '<a href="' + esc(href) + '" style="display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:11px 22px;border-radius:999px;background:linear-gradient(135deg,#B8860B,#D4AF37,#E6CA65);color:#181512;font-weight:800;font-size:0.9rem;text-decoration:none;box-shadow:0 6px 16px rgba(184,134,11,0.35);">' + esc(ctaText) + ' &rarr;</a>' +
            '</div></div>';

        var closePopup = function () {
            try { sessionStorage.setItem(dismissKey, '1'); } catch (_e) {}
            wrap.remove();
        };
        wrap.addEventListener('click', function (ev) { if (ev.target === wrap) closePopup(); });
        document.body.appendChild(wrap);
        var closeBtn = document.getElementById('dtLivePromoPopupClose');
        if (closeBtn) closeBtn.addEventListener('click', closePopup);
    }

    function applyAnnouncements(announcements) {
        if (!Array.isArray(announcements)) return;
        var active = announcements.filter(function (a) {
            return String(a.status || 'active').toLowerCase() === 'active';
        });
        var ticker = document.getElementById('dtTickerTrack');
        if (ticker && active.length > 0) {
            ticker.innerHTML = active
                .map(function (a, idx) {
                    var text = (a.title ? a.title + ' — ' : '') + (a.message || '');
                    var href = safeHref(a.link_url, '');
                    var inner = href
                        ? '<a href="' + esc(href) + '" style="color:inherit;text-decoration:none;">' + esc(text) + '</a>'
                        : esc(text);
                    return (
                        '<div class="dt-ticker-slide' +
                        (idx === 0 ? ' active' : '') +
                        '" style="color:' +
                        esc(a.text_color || 'inherit') +
                        ';">' +
                        inner +
                        '</div>'
                    );
                })
                .join('');
            var bar = ticker.closest('.dt-announcement-bar, .dt-top-ticker');
            if (bar && active[0].bg_color) {
                bar.style.backgroundColor = active[0].bg_color;
            }
        }
    }

    function applyNavigationMenu(navItems) {
        if (!Array.isArray(navItems) || navItems.length === 0) return;
        var track = document.getElementById('mainCatSliderTrack');
        if (!track) return;
        var activeItems = navItems.filter(function (it) {
            return it && it.label && it.url && it.visible !== false && String(it.status || 'active') !== 'inactive';
        });
        if (activeItems.length === 0) return;

        var existingCustom = track.querySelectorAll('[data-dt-custom-nav]');
        existingCustom.forEach(function (el) {
            el.remove();
        });
        activeItems.forEach(function (it) {
            var a = document.createElement('a');
            a.className = 'subnav-item';
            a.setAttribute('data-dt-custom-nav', '1');
            a.href = safeHref(it.url, '/shop');
            a.style.textDecoration = 'none';
            a.innerHTML = '<span>' + esc(it.label) + '</span>';
            track.appendChild(a);
        });
    }

    function applyHomepageSections(sections) {
        if (!Array.isArray(sections) || sections.length === 0) return;
        var selectorMap = {
            hero: '.coyu-hero-video-section',
            hero_slider: '.coyu-hero-video-section',
            quick_access: '.home-quick-access-section',
            categories: '.home-cat-section',
            trending: '#section-trending',
            deals: '#section-deals',
        };
        var safeCssAttr = function (v) {
            return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&');
        };
        sections.forEach(function (sec) {
            var key = String(sec.section_key || '').toLowerCase();
            var target =
                document.querySelector('[data-section-key="' + safeCssAttr(key) + '"]') ||
                (selectorMap[key] ? document.querySelector(selectorMap[key]) : null);
            if (target && Number(sec.is_active) === 0) {
                target.style.display = 'none';
            }
        });
    }

    function applySeo(seoList) {
        if (!Array.isArray(seoList) || seoList.length === 0) return;
        var p = window.location.pathname || '/';
        var match = seoList.find(function (s) {
            var r = String(s.page_route || '').trim();
            return r === p || (r !== '/' && p.startsWith(r));
        });
        if (!match) return;
        if (match.meta_title) document.title = String(match.meta_title);
        if (match.meta_description) {
            var md = document.querySelector('meta[name="description"]');
            if (md) md.setAttribute('content', String(match.meta_description));
        }
        if (match.meta_keywords) {
            var mk = document.querySelector('meta[name="keywords"]');
            if (mk) mk.setAttribute('content', String(match.meta_keywords));
        }
    }

    function applySocialChannels(channels) {
        if (!Array.isArray(channels) || channels.length === 0) return;
        channels.forEach(function (c) {
            if (!c || !c.url || String(c.status || 'active') !== 'active') return;
            var key = String(c.platform || c.channel_key || '').toLowerCase();
            if (!key) return;
            var safeKey = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(key) : key.replace(/["\\]/g, '\\$&');
            document.querySelectorAll('a[data-social="' + safeKey + '"]').forEach(function (el) {
                el.href = safeHref(c.url, el.href);
            });
        });
    }

    function pruneStaleProductsAndStorage(activeIds, productMap, meta) {
        if (!Array.isArray(activeIds)) return false;
        // V2 Completeness Guard: NEVER prune products from a capped/partial catalog list!
        var isAuthoritative = true;
        if (meta && typeof meta === 'object') {
            isAuthoritative = meta.complete === true && (!meta.scope || meta.scope === 'public_catalog');
        }
        var activeSet = new Set(activeIds.map(function (n) { return Number(n); }));

        // 1. Prune browser localStorage caches ONLY when list is explicitly authoritative & complete
        if (isAuthoritative) {
            ['dtbrands_recently_viewed', 'dtbrands_wishlist'].forEach(function (lsKey) {
                try {
                    var raw = localStorage.getItem(lsKey);
                    if (!raw) return;
                    var arr = JSON.parse(raw);
                    if (!Array.isArray(arr)) return;
                    var filtered = arr.filter(function (item) {
                        var id = Number(item && (item.id || item.product_id));
                        return id > 0 && activeSet.has(id);
                    });
                    if (filtered.length !== arr.length) {
                        localStorage.setItem(lsKey, JSON.stringify(filtered));
                    }
                } catch { /* ignore storage parse issues */ }
            });
        }

        // 2. Remove stale/deleted DOM product cards ONLY on complete scope; always allow safe in-place price/title enrich
        var cardSel =
            '.product-card, .recently-viewed-card, .rec-card, .related-card, .similar-card, .pdp-rel-card, .home-reseller-card, .home-ws-card, [data-product-id]:not(.reel-slide)';
        document.querySelectorAll(cardSel).forEach(function (el) {
            var pid = Number(el.getAttribute('data-product-id') || 0);
            if (!pid) {
                var link = el.querySelector('a[href*="product.php?id="], a[href*="/product/"]');
                if (link) {
                    var m = String(link.getAttribute('href') || '').match(/[?&]id=(\d+)/);
                    if (m) pid = Number(m[1]);
                }
            }
            if (!pid) return;
            if (!activeSet.has(pid)) {
                if (isAuthoritative) el.remove();
                return;
            }
            var live = productMap && productMap[pid];
            if (live) {
                var titleEl = el.querySelector('.product-title, .pc-title, .rv-title, .rec-title, .related-title, h3, h4');
                if (titleEl && live.title) titleEl.textContent = live.title;
                var priceEl = el.querySelector('.price-current, .pc-price, .rv-price, .current-price');
                var effPrice = live.is_purchasable === false ? 0 : Number(live.effective_price ?? live.price ?? 0);
                if (priceEl && effPrice > 0) priceEl.textContent = '₹' + Math.round(effPrice).toLocaleString('en-IN');
                var oldPriceEl = el.querySelector('.price-old, .pc-old-price, .card-old-price, .rv-old-price');
                var oldPrice = Number(live.old_price || 0);
                if (oldPriceEl) {
                    if (oldPrice > effPrice && effPrice > 0) {
                        oldPriceEl.textContent = '₹' + Math.round(oldPrice).toLocaleString('en-IN');
                        oldPriceEl.style.display = '';
                    } else {
                        oldPriceEl.style.display = 'none';
                    }
                }
                var imgEl = el.querySelector('img');
                var imgUrl = live.primary_image || live.image || '';
                if (imgEl && imgUrl && imgEl.getAttribute('src') !== imgUrl) {
                    imgEl.setAttribute('src', imgUrl);
                }
            }
        });

        // 3. Also prune standalone cards inside Recently Viewed / Related / Similar tracks (ONLY when authoritative)
        if (isAuthoritative) {
            document
                .querySelectorAll('#recentlyViewedTrack > *, #relatedTrack > *, #pdpRelTrack > *, .related-track > *, .similar-track > *, .pdp-related-grid > *')
                .forEach(function (node) {
                    var a = node.matches && node.matches('a[href*="product.php?id="]')
                        ? node
                        : node.querySelector('a[href*="product.php?id="]');
                    if (!a) return;
                    var m = String(a.getAttribute('href') || '').match(/[?&]id=(\d+)/);
                    if (m && !activeSet.has(Number(m[1]))) node.remove();
                });

            // 4. Hide empty Recently Viewed / Related / Similar sections cleanly
            var rvTrack = document.getElementById('recentlyViewedTrack');
            var rvSec = document.getElementById('section-recently-viewed');
            if (rvTrack && rvSec && rvTrack.children.length === 0) rvSec.style.display = 'none';
            document.querySelectorAll('#pdpRelatedSection, .pdp-related-section, .related-products-section, .similar-products-section').forEach(function (sec) {
                if (sec.querySelectorAll('a[href*="product.php?id="], [data-product-id]').length === 0) {
                    sec.style.display = 'none';
                }
            });
        }

        var guardStyle = document.getElementById('dtStaleProdGuard');
        if (guardStyle) guardStyle.remove();
        return isAuthoritative;
    }
    window.dtPruneStaleProductsAndStorage = pruneStaleProductsAndStorage;

    var _dtNativeUiReady = false;
    function installNativeAppFeel() {
        if (_dtNativeUiReady) return;
        _dtNativeUiReady = true;
        try {
            // 1. Native touch feel, Facebook-style 2G/3G/4G adaptive loading, shimmer & top progress bar
            var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
            var syncNetClasses = function () {
                var et = String((conn && conn.effectiveType) || '').toLowerCase();
                var sd = Boolean(conn && conn.saveData);
                var slow = sd || /^(slow-2g|2g|3g)$/.test(et);
                var ultra = sd || /^(slow-2g|2g)$/.test(et);
                if (document.documentElement) {
                    document.documentElement.classList.toggle('dt-slow-net', slow);
                    document.documentElement.classList.toggle('dt-ultra-saver', ultra);
                }
                return { slow: slow, ultra: ultra, saveData: sd, type: et };
            };
            var netState = syncNetClasses();
            if (conn && typeof conn.addEventListener === 'function') {
                conn.addEventListener('change', syncNetClasses);
            }
            if (!document.getElementById('dtNativeAppCss')) {
                var st = document.createElement('style');
                st.id = 'dtNativeAppCss';
                st.textContent =
                    '@view-transition{navigation:auto;}' +
                    'html,body{-webkit-tap-highlight-color:transparent;overscroll-behavior-y:contain;}' +
                    'a,button,input,select,[role="button"]{touch-action:manipulation;}' +
                    '.product-card,.pdp-rel-card,.cat-pill,.shop-cat-circle,.home-deal-card,.rec-card,.home-reel-card{transition:transform .14s cubic-bezier(.22,1,.36,1);}' +
                    '.product-card:active,.pdp-rel-card:active,.cat-pill:active,.shop-cat-circle:active,.home-deal-card:active,.rec-card:active,.home-reel-card:active{transform:scale(0.965);}' +
                    'button:active:not(:disabled):not(.hero-banner-arrow):not(.coyu-slider-arrow):not(.pdp-slider-arrow):not(.pdp-rev-arrow):not(.pdp-rel-arrow){transform:scale(0.965);}' +
                    '@keyframes dtImgShim{0%{background-position:100% 0;}100%{background-position:-100% 0;}}' +
                    '.dt-img-lazy{background:linear-gradient(90deg,#f5f0e6 25%,#fcf9f2 50%,#f5f0e6 75%);background-size:220% 100%;animation:dtImgShim 1.25s ease-in-out infinite;opacity:.88;transition:opacity .26s ease;}' +
                    '.dt-img-ready{opacity:1;animation:none;background:none;transition:opacity .24s ease;}' +
                    'html.dt-ultra-saver .dt-img-lazy{animation:none;background:#f5f0e6;}' +
                    '#dtTopNavBar{position:fixed;top:0;left:0;height:2.5px;width:0;z-index:20000010;pointer-events:none;opacity:0;background:linear-gradient(90deg,#B8860B 0%,#F5D061 55%,#FFFFFF 85%,#D4AF37 100%);box-shadow:0 0 8px rgba(245,208,97,0.8);transition:width .24s cubic-bezier(.16,1,.3,1),opacity .16s ease;}' +
                    '#dtTopNavBar.is-loading{opacity:1;}' +
                    '#section-deals,#section-recommended,#section-recently-viewed,#section-reels,#pdpRelatedSection{content-visibility:auto;contain-intrinsic-size:auto 420px;}';
                document.head.appendChild(st);
            }
            // Adaptive video saver: on 2G/Save-Data pause off-screen videos & defer buffering so photos load first
            if (netState.ultra) {
                document.querySelectorAll('video').forEach(function (v, vi) {
                    if (vi > 0 || !v.closest('.coyu-hero-video-section')) {
                        v.setAttribute('preload', 'none');
                    } else {
                        v.setAttribute('preload', 'metadata');
                    }
                });
            }
            if (typeof IntersectionObserver === 'function') {
                var vidObs = new IntersectionObserver(
                    function (entries) {
                        entries.forEach(function (en) {
                            var v = en.target;
                            if (!v || v.tagName !== 'VIDEO') return;
                            if (en.isIntersecting) {
                                if (v.getAttribute('preload') === 'none' && !syncNetClasses().ultra) {
                                    v.setAttribute('preload', 'metadata');
                                }
                            } else if (!v.paused && !v.closest('.reels-overlay.open')) {
                                try { v.pause(); } catch (_e) {}
                            }
                        });
                    },
                    { rootMargin: '120px 0px' }
                );
                document.querySelectorAll('video').forEach(function (v) { vidObs.observe(v); });
            }

            // 2. Slim top gold progress bar for instant visual feedback on every screen tap
            var bar = document.getElementById('dtTopNavBar');
            if (!bar) {
                bar = document.createElement('div');
                bar.id = 'dtTopNavBar';
                bar.setAttribute('aria-hidden', 'true');
                if (document.body) document.body.appendChild(bar);
            }
            var barTimer = null;
            var startNavBar = function () {
                if (!bar) return;
                // V2: Never show top progress bar on top of the welcome ring
                if (document.getElementById('dtAppSplash')) return;
                if (barTimer) clearTimeout(barTimer);
                bar.style.width = '18%';
                bar.classList.add('is-loading');
                requestAnimationFrame(function () {
                    bar.style.width = '76%';
                });
                barTimer = setTimeout(function () {
                    bar.style.width = '0';
                    bar.classList.remove('is-loading');
                }, 4200);
            };
            var finishNavBar = function () {
                if (!bar) return;
                if (barTimer) clearTimeout(barTimer);
                if (!bar.classList.contains('is-loading')) return;
                bar.style.width = '100%';
                setTimeout(function () {
                    bar.classList.remove('is-loading');
                    bar.style.width = '0';
                }, 140);
            };
            document.addEventListener(
                'click',
                function (ev) {
                    if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button !== 0) return;
                    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
                    if (!a) return;
                    if (a.target === '_blank' || a.hasAttribute('download')) return;
                    var raw = String(a.getAttribute('href') || '').trim();
                    if (!raw || raw.startsWith('#') || raw.startsWith('javascript:') || raw.startsWith('mailto:') || raw.startsWith('tel:')) return;
                    try {
                        var u = new URL(a.href, location.origin);
                        if (u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
                        if (u.href === location.href) return;
                        startNavBar();
                    } catch { /* ignore */ }
                },
                { passive: true, capture: false }
            );
            window.addEventListener('pageshow', finishNavBar);
            window.addEventListener('load', finishNavBar);

            // 3. Chromium Speculation Rules — PUBLIC routes ONLY (never prefetch cart, wishlist, track, account, checkout, payment, B2B)
            if (!netState.ultra && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules') && !document.getElementById('dtSpecRules')) {
                var sr = document.createElement('script');
                sr.id = 'dtSpecRules';
                sr.type = 'speculationrules';
                sr.textContent = JSON.stringify({
                    prefetch: [
                        {
                            source: 'list',
                            urls: ['/', '/shop'],
                            eagerness: 'moderate',
                        },
                        {
                            where: {
                                and: [
                                    { href_matches: '/*' },
                                    { not: { href_matches: '/api/*' } },
                                    { not: { href_matches: '/admin*' } },
                                    { not: { href_matches: '*logout*' } },
                                    { not: { href_matches: '/cart*' } },
                                    { not: { href_matches: '/wishlist*' } },
                                    { not: { href_matches: '/track*' } },
                                    { not: { href_matches: '/account*' } },
                                    { not: { href_matches: '/checkout*' } },
                                    { not: { href_matches: '/payment*' } },
                                    { not: { href_matches: '/wholesale*' } },
                                    { not: { href_matches: '/reseller*' } },
                                    { not: { href_matches: '/retailer*' } },
                                ],
                            },
                            eagerness: 'conservative',
                        },
                    ],
                });
                document.head.appendChild(sr);
            }

            // 4. Smart priority & smooth fade-in lazy images (Flipkart/Myntra 60fps scroll on low internet)
            var allImgs = document.querySelectorAll('img');
            allImgs.forEach(function (im, idx) {
                if (!im.getAttribute('decoding')) im.setAttribute('decoding', 'async');
                var rect = im.getBoundingClientRect ? im.getBoundingClientRect() : null;
                var isAboveFold = idx < 3 || (rect && rect.top >= -40 && rect.top < (window.innerHeight || 720));
                if (isAboveFold) {
                    if (!im.getAttribute('fetchpriority')) im.setAttribute('fetchpriority', 'high');
                    if (im.getAttribute('loading') === 'lazy' && idx < 2) im.setAttribute('loading', 'eager');
                } else {
                    if (!im.getAttribute('loading')) im.setAttribute('loading', 'lazy');
                    if (!im.getAttribute('fetchpriority')) im.setAttribute('fetchpriority', 'low');
                }
                if (!im.complete && im.dataset.dtFadeBound !== '1') {
                    im.dataset.dtFadeBound = '1';
                    im.classList.add('dt-img-lazy');
                    var doneFn = function () {
                        im.classList.add('dt-img-ready');
                        im.classList.remove('dt-img-lazy');
                    };
                    im.addEventListener('load', doneFn, { once: true });
                    im.addEventListener('error', doneFn, { once: true });
                }
            });
        } catch { /* ignore */ }
    }

    var _dtPrefetched = new Set();
    var _dtPrefetchInstalled = false;
    var _dtPrefetchInFlight = false;
    var DT_PRIVATE_PREFETCH_RE = /^\/(api|admin|cart|wishlist|track|account|checkout|payment|wholesale|reseller|retailer)(\/|\.php|$)/i;
    function installInstantPrefetch() {
        if (_dtPrefetchInstalled) return;
        _dtPrefetchInstalled = true;
        var doPrefetch = function (ev) {
            if (_dtPrefetchInFlight) return;
            var connPref = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
            if (connPref && (connPref.saveData || /^(slow-2g|2g)$/i.test(String(connPref.effectiveType || '')))) return;
            var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
            if (!a) return;
            var href = String(a.getAttribute('href') || '').trim();
            if (!href || !href.startsWith('/') || href.startsWith('//')) return;
            if (DT_PRIVATE_PREFETCH_RE.test(href) || /logout/i.test(href) || href.indexOf('#') === 0 || _dtPrefetched.has(href)) return;
            _dtPrefetched.add(href);
            try {
                var l = document.createElement('link');
                l.rel = 'prefetch';
                l.href = href;
                document.head.appendChild(l);
                // Speculatively warm at most 1 in-flight public product API JSON
                var pm = href.match(/\/product\.php\?id=(\d+)/i);
                if (pm && pm[1]) {
                    var apiKey = '/api/products.php?id=' + pm[1];
                    if (!_dtPrefetched.has(apiKey)) {
                        _dtPrefetched.add(apiKey);
                        var connNow = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
                        if (!(connNow && connNow.saveData)) {
                            _dtPrefetchInFlight = true;
                            fetch(apiKey, { credentials: 'same-origin' })
                                .catch(function () {})
                                .finally(function () { _dtPrefetchInFlight = false; });
                        }
                    }
                }
            } catch {
                _dtPrefetchInFlight = false;
            }
        };
        // V2: Deliberate intent only — drop touchstart so scrolling touches never trigger wasted fetches
        document.addEventListener('pointerenter', doPrefetch, { passive: true, capture: true });
        document.addEventListener('pointerdown', doPrefetch, { passive: true, capture: true });
    }

    var _dtInflightFetches = Object.create(null);
    function coalescedGetJson(urlStr) {
        if (_dtInflightFetches[urlStr]) return _dtInflightFetches[urlStr];
        var p = fetch(urlStr, { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) {
                var cc = String((r && r.headers && r.headers.get('cache-control')) || '').toLowerCase();
                if (!r || !r.ok) return null;
                return r.json().then(function (d) {
                    if (d && typeof d === 'object') d._dt_no_store = cc.indexOf('no-store') !== -1 || cc.indexOf('private') !== -1;
                    return d;
                });
            })
            .catch(function () {
                return null;
            })
            .finally(function () {
                delete _dtInflightFetches[urlStr];
            });
        _dtInflightFetches[urlStr] = p;
        return p;
    }
    window.dtCoalescedGetJson = coalescedGetJson;

    // Strict public-only IndexedDB projection (NO role prices, NO emails, NO tokens, NO private fields)
    var DT_IDB_NAME = 'dt_pwa_offline_v1';
    var DT_IDB_PRODS = 'public_products';
    var DT_IDB_META = 'meta';
    var DT_IDB_DRAFTS = 'draft_ops';
    var DT_MAX_OFFLINE_PRODS = 120;
    var DT_MAX_METADATA_AGE_MS = 7 * 24 * 60 * 60 * 1000;
    function openDtOfflineDb() {
        return new Promise(function (resolve, reject) {
            try {
                if (!window.indexedDB) return reject(new Error('no_idb'));
                var req = window.indexedDB.open(DT_IDB_NAME, 1);
                req.onupgradeneeded = function () {
                    var db = req.result;
                    if (!db.objectStoreNames.contains(DT_IDB_PRODS)) {
                        db.createObjectStore(DT_IDB_PRODS, { keyPath: 'id' });
                    }
                    if (!db.objectStoreNames.contains(DT_IDB_META)) {
                        db.createObjectStore(DT_IDB_META, { keyPath: 'key' });
                    }
                    if (!db.objectStoreNames.contains(DT_IDB_DRAFTS)) {
                        db.createObjectStore(DT_IDB_DRAFTS, { keyPath: 'op_id' });
                    }
                };
                req.onsuccess = function () { resolve(req.result); };
                req.onerror = function () { reject(req.error || new Error('idb_err')); };
            } catch (e) {
                reject(e);
            }
        });
    }
    function toPublicProductProjection(p, viewed) {
        if (!p || !Number(p.id)) return null;
        var img = String(p.primary_image || p.image || (Array.isArray(p.images) && p.images[0]) || '').trim();
        if (img && /(?:X-Amz-|Signature=|token=|sig=)/i.test(img)) img = '';
        if (img && /\.(mp4|webm|mov|m4v)(\?|$)/i.test(img)) img = '';
        return {
            id: Number(p.id),
            slug: String(p.slug || '').trim().slice(0, 140),
            name: String(p.name || p.title || 'Product').trim().slice(0, 140),
            category: String(p.category_name || p.category || '').trim().slice(0, 60),
            subcategory: String(p.subcategory || '').trim().slice(0, 60),
            fabric: String(p.fabric || '').trim().slice(0, 60),
            weave: String(p.weave || '').trim().slice(0, 60),
            color: String(p.color || (Array.isArray(p.colors) && p.colors[0]) || '').trim().slice(0, 60),
            image: img.slice(0, 320),
            public_v: 2,
            viewed: viewed ? 1 : 0,
            saved_at: Date.now(),
        };
    }
    function savePublicProductsToIdb(list, markViewedId) {
        if (!Array.isArray(list) || list.length === 0) return;
        var projected = [];
        for (var i = 0; i < list.length; i++) {
            var isV = markViewedId && Number(list[i] && list[i].id) === Number(markViewedId);
            if (!isV && projected.length >= DT_MAX_OFFLINE_PRODS) continue;
            var item = toPublicProductProjection(list[i], isV);
            if (item) projected.push(item);
        }
        if (!projected.length) return;
        openDtOfflineDb()
            .then(function (db) {
                var tx = db.transaction([DT_IDB_PRODS, DT_IDB_META], 'readwrite');
                var store = tx.objectStore(DT_IDB_PRODS);
                projected.forEach(function (rec) {
                    store.put(rec);
                });
                // Bound public product metadata to 7 days & 120 items, prioritizing recently viewed items (never touches draft_ops!)
                var cutoff = Date.now() - DT_MAX_METADATA_AGE_MS;
                try {
                    var getAllReq = store.getAll();
                    getAllReq.onsuccess = function () {
                        var rows = Array.isArray(getAllReq.result) ? getAllReq.result : [];
                        rows.sort(function (a, b) {
                            var vDiff = Number(b.viewed || 0) - Number(a.viewed || 0);
                            if (vDiff !== 0) return vDiff;
                            return Number(b.saved_at || 0) - Number(a.saved_at || 0);
                        });
                        rows.forEach(function (row, idx) {
                            if (idx >= DT_MAX_OFFLINE_PRODS || Number(row.saved_at || 0) < cutoff || row.public_v !== 2) {
                                store.delete(row.id);
                            }
                        });
                    };
                } catch (_e) {}
                tx.objectStore(DT_IDB_META).put({ key: 'catalog_updated_at', value: Date.now() });
            })
            .catch(function () { /* gracefully ignore quota/denied/corrupt IDB */ });
    }
    window.dtOpenOfflineDb = openDtOfflineDb;
    window.dtSavePublicProductsToIdb = savePublicProductsToIdb;

    function updateOfflineNetBanner(opts) {
        opts = opts || {};
        var isOff = typeof opts.offline === 'boolean' ? opts.offline : !navigator.onLine;
        var pending = 0;
        try {
            pending = Math.max(0, Number(localStorage.getItem('dtbrands_pending_ops_count') || 0));
        } catch (_e) {}
        var el = document.getElementById('dtPwaNetBanner');
        if (!isOff && pending <= 0) {
            if (el) el.style.display = 'none';
            return;
        }
        if (!el && document.body) {
            el = document.createElement('div');
            el.id = 'dtPwaNetBanner';
            el.setAttribute('role', 'status');
            el.setAttribute('aria-live', 'polite');
            el.style.cssText =
                'position:fixed;left:12px;right:12px;bottom:calc(68px + env(safe-area-inset-bottom,0px));z-index:99985;' +
                'max-width:440px;margin:0 auto;padding:8px 12px;border-radius:999px;' +
                'background:rgba(20,17,14,0.95);border:1px solid rgba(242,188,85,0.55);color:#FAF5E8;' +
                'font-size:11.5px;font-weight:700;display:flex;align-items:center;justify-content:space-between;gap:8px;' +
                'box-shadow:0 10px 26px rgba(0,0,0,0.32);';
            document.body.appendChild(el);
        }
        if (!el) return;
        el.style.display = 'flex';
        var msg = isOff
            ? 'Offline · Showing saved items' + (pending > 0 ? ' · ' + pending + ' sync pending' : '')
            : 'Saved on this device · ' + pending + ' sync pending';
        el.innerHTML =
            '<span style="display:inline-flex;align-items:center;gap:6px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
            '<span style="width:7px;height:7px;border-radius:50%;background:' +
            (isOff ? '#F59E0B' : '#22C55E') +
            ';flex-shrink:0;"></span>' +
            esc(msg) +
            '</span>' +
            '<button type="button" id="dtPwaBannerRetry" style="background:rgba(242,188,85,0.18);border:1px solid rgba(242,188,85,0.55);color:#F8E8B8;border-radius:999px;padding:3px 10px;font-size:10.5px;font-weight:800;cursor:pointer;white-space:nowrap;">' +
            (isOff ? 'Retry' : 'Sync') +
            '</button>';
        var rb = document.getElementById('dtPwaBannerRetry');
        if (rb) {
            rb.onclick = function () {
                verifyRealConnectivityAndSync();
            };
        }
    }
    window.dtUpdateOfflineNetBanner = updateOfflineNetBanner;

    var _dtVerifyingConn = false;
    function verifyRealConnectivityAndSync() {
        if (_dtVerifyingConn) return;
        _dtVerifyingConn = true;
        fetch('/api/health.php', { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) {
                if (!r || !r.ok) throw new Error('offline');
                updateOfflineNetBanner({ offline: false });
                if (typeof window.dtReconcilePendingDrafts === 'function') {
                    window.dtReconcilePendingDrafts();
                }
                syncStorefrontLive();
            })
            .catch(function () {
                updateOfflineNetBanner({ offline: true });
            })
            .finally(function () {
                _dtVerifyingConn = false;
            });
    }

    // Android Back closes topmost open sheet/drawer/modal before navigating away
    var _dtBackStackInstalled = false;
    function installAndroidBackDismiss() {
        if (_dtBackStackInstalled) return;
        _dtBackStackInstalled = true;
        var closeTopOverlay = function () {
            var checks = [
                { sel: '#pdpLightboxOverlay.open', close: function () { if (typeof window.closeFullscreenImage === 'function') window.closeFullscreenImage(); } },
                { sel: '#reelsModalOverlay.open', close: function () { if (typeof window.closeReelsModal === 'function') window.closeReelsModal(); } },
                { sel: '#pdpSizeChartModal.open', close: function () { if (typeof window.closeSizeGuideModal === 'function') window.closeSizeGuideModal(); } },
                { sel: '#pdpWriteReviewModal.open', close: function () { if (typeof window.closeWriteReviewModal === 'function') window.closeWriteReviewModal(); } },
                { sel: '#pdpActionSheetModal.open', close: function () { if (typeof window.closePdpActionSheet === 'function') window.closePdpActionSheet(); } },
                { sel: '#productDetailsModal.active', close: function () { if (typeof window.closeProductDetails === 'function') window.closeProductDetails(); } },
                { sel: '#quickViewOverlay.open', close: function () { if (typeof window.closeQV === 'function') window.closeQV(); } },
                { sel: '#homeMenuDrawer.open', close: function () { if (typeof window.closeHomeMenuDrawer === 'function') window.closeHomeMenuDrawer(); } },
                { sel: '#cartDrawerModal.active,#cartDrawer.open,.cart-drawer.open', close: function () { if (typeof window.closeCartDrawer === 'function') window.closeCartDrawer(); } },
                { sel: '#wishlistDrawerModal.active,#wishlistDrawer.open,.wishlist-drawer.open', close: function () { if (typeof window.closeWishlistDrawer === 'function') window.closeWishlistDrawer(); } },
            ];
            for (var i = 0; i < checks.length; i++) {
                var el = document.querySelector(checks[i].sel);
                if (el) {
                    try { checks[i].close(); } catch (_e) { el.classList.remove('open'); el.classList.remove('active'); }
                    return true;
                }
            }
            return false;
        };
        if (typeof MutationObserver === 'function') {
            var overlaySel =
                '#pdpLightboxOverlay.open,#reelsModalOverlay.open,#pdpSizeChartModal.open,#pdpWriteReviewModal.open,#pdpActionSheetModal.open,#productDetailsModal.active,#quickViewOverlay.open,#homeMenuDrawer.open,#cartDrawerModal.active,#cartDrawer.open,.cart-drawer.open,#wishlistDrawerModal.active,#wishlistDrawer.open,.wishlist-drawer.open';
            var _backSyncQueued = false;
            var obs = new MutationObserver(function () {
                if (_backSyncQueued) return;
                _backSyncQueued = true;
                var run = function () {
                    _backSyncQueued = false;
                    var anyOpen = !!document.querySelector(overlaySel);
                    if (anyOpen && !(history.state && history.state._dtOverlay)) {
                        try { history.pushState({ _dtOverlay: 1 }, ''); } catch (_e) {}
                    } else if (!anyOpen && history.state && history.state._dtOverlay) {
                        try { history.replaceState(null, ''); } catch (_e) {}
                    }
                };
                if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
                else setTimeout(run, 16);
            });
            obs.observe(document.body || document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'] });
        }
        window.addEventListener('popstate', function () {
            closeTopOverlay();
        });
    }

    async function syncStorefrontLive() {
        installNativeAppFeel();
        installInstantPrefetch();
        installAndroidBackDismiss();
        updateOfflineNetBanner({ offline: !navigator.onLine });
        if (Array.isArray(window.DT_LIVE_ACTIVE_PRODUCT_IDS)) {
            pruneStaleProductsAndStorage(window.DT_LIVE_ACTIVE_PRODUCT_IDS, null, window.DT_LIVE_CATALOG_META || { complete: false, scope: 'public_catalog' });
        }
        // Save currently viewed PDP product into strict public IndexedDB projection immediately
        if (window.currentProductData && window.currentProductData.id) {
            savePublicProductsToIdb([window.currentProductData], window.currentProductData.id);
        }

        // Paint instantly from 180s sessionStorage catalog snapshot on repeat page taps (explicit completeness metadata!)
        var hasFreshCatalogSnap = false;
        try {
            var cachedRaw = sessionStorage.getItem('dt_fast_catalog_v1');
            if (cachedRaw) {
                var parsed = JSON.parse(cachedRaw);
                if (parsed && parsed.ts && Date.now() - parsed.ts < 180000 && Array.isArray(parsed.ids)) {
                    hasFreshCatalogSnap = true;
                    window.DT_LIVE_ACTIVE_PRODUCT_IDS = parsed.ids;
                    window.DT_LIVE_CATALOG_META = {
                        complete: parsed.complete === true,
                        scope: parsed.scope || 'public_catalog',
                        limit: Number(parsed.limit || 200),
                        count: Number(parsed.count || parsed.ids.length),
                        revision: parsed.revision || null,
                    };
                    if (parsed.complete === true) {
                        pruneStaleProductsAndStorage(parsed.ids, null, window.DT_LIVE_CATALOG_META);
                    }
                }
            }
        } catch (_e) {}

        var liveConn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        var isUltraSlowNet = Boolean(
            liveConn && (liveConn.saveData || /^(slow-2g|2g)$/i.test(String(liveConn.effectiveType || '')))
        );

        try {
            var skipContentFetch = !!(window.DT_LIVE_CONTENT && window.DT_LIVE_CONTENT._ssr_fresh);
            var contentReq = skipContentFetch
                ? Promise.resolve(window.DT_LIVE_CONTENT)
                : coalescedGetJson('/api/content.php');
            // Avoid hogging 2G/Save-Data bandwidth when a fresh catalog snapshot is already painted
            var skipProdFetch = hasFreshCatalogSnap && isUltraSlowNet;
            var prodReq = skipProdFetch
                ? Promise.resolve(null)
                : new Promise(function (resolve) {
                      var runProd = function () {
                          coalescedGetJson('/api/products.php?limit=200').then(resolve);
                      };
                      if (hasFreshCatalogSnap && typeof window.requestIdleCallback === 'function') {
                          window.requestIdleCallback(runProd, { timeout: 1800 });
                      } else if (hasFreshCatalogSnap) {
                          setTimeout(runProd, 900);
                      } else {
                          runProd();
                      }
                  });

            // V3: Resolve content & catalog INDEPENDENTLY so a slow catalog never blocks ready banners/header/nav
            var contentTask = contentReq.then(function (data) {
                if (data && data.success) {
                    updateOfflineNetBanner({ offline: false });
                    window.DT_LIVE_CONTENT = data;
                    if (!skipContentFetch) {
                        applyHeroSlider(data.banners || data.hero_banners);
                        applyAnnouncements(data.announcements);
                        applyNavigationMenu(data.navigation_items);
                        applyHomepageSections(data.homepage_sections);
                        applySeo(data.seo);
                        applySocialChannels(data.social_channels);
                    }
                    applyPromoStrips(data.banners || data.hero_banners);
                    applyPromotionalPopup(data.banners || data.hero_banners);
                    applySignatureCollections(data.banners || data.hero_banners, data.configured_placements);
                    applyShopHeroBanners(data.banners || data.hero_banners, data.configured_placements);
                }
            }).catch(function () {
                updateOfflineNetBanner({ offline: !navigator.onLine });
            });

            var prodTask = prodReq.then(function (pData) {
                if (pData && pData.success) {
                    var list = Array.isArray(pData.products) ? pData.products : Array.isArray(pData.data) ? pData.data : [];
                    var ids = [];
                    var map = {};
                    list.forEach(function (p) {
                        var pid = Number(p && p.id);
                        if (pid > 0 && String(p.status || 'in_stock').toLowerCase() !== 'draft') {
                            ids.push(pid);
                            map[pid] = p;
                        }
                    });
                    var isCatalogComplete = list.length < 200 && !(pData.has_more === true);
                    var catalogMeta = {
                        ts: Date.now(),
                        scope: 'public_catalog',
                        complete: isCatalogComplete,
                        count: list.length,
                        limit: 200,
                        revision: pData.revision || null,
                    };
                    window.DT_LIVE_ACTIVE_PRODUCT_IDS = ids;
                    window.DT_LIVE_CATALOG_META = catalogMeta;
                    // Only prune localStorage/DOM as authoritative when explicitly complete for public_catalog scope
                    pruneStaleProductsAndStorage(ids, map, catalogMeta);
                    // Persist strict public-only V2 projection to IndexedDB for genuine offline browsing
                    savePublicProductsToIdb(list, window.currentProductData && window.currentProductData.id);
                    try {
                        sessionStorage.setItem(
                            'dt_fast_catalog_v1',
                            JSON.stringify(Object.assign({}, catalogMeta, { ids: ids }))
                        );
                    } catch (_e) {}
                }
            }).catch(function () {});

            await Promise.all([contentTask, prodTask]);
        } catch {
            /* Keep SSR/fallback content visible if offline */
            updateOfflineNetBanner({ offline: !navigator.onLine });
        }
    }

    // Single splash owner lives in worker.js early boot script; this only triggers immediate dismiss (zero delay)
    function dismissInitialSplash() {
        try {
            if (typeof window.__dtDismissSplash === 'function') {
                window.__dtDismissSplash();
            } else {
                document.documentElement.classList.remove('dt-pwa-boot');
            }
        } catch (_e) {}
    }

    function registerPwaServiceWorker() {
        try {
            if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
                navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () { /* ignore */ });
            }
        } catch { /* ignore */ }
    }

    function scheduleSavedViewWarm() {
        try {
            if (window.DT_SAVED_VIEW === true || document.querySelector('meta[name="dt-saved-view"]')) return;
            if (navigator.onLine === false) return;
            if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return;
            var path = location.pathname || '/';
            var search = location.search || '';
            var isPublic =
                path === '/' ||
                path === '/index.php' ||
                path === '/index.html' ||
                path === '/shop' ||
                path === '/shop.php' ||
                path === '/product' ||
                path === '/product.php' ||
                path.indexOf('/product/') === 0;
            if (!isPublic) return;
            var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
            var isMetered = Boolean(conn && (conn.saveData || /^(slow-2g|2g|3g)$/i.test(String(conn.effectiveType || ''))));
            var targets = [path + (path.indexOf('/product') === 0 ? search : '')];
            if (!isMetered) {
                if (targets.indexOf('/') === -1) targets.push('/');
                if (targets.indexOf('/shop') === -1) targets.push('/shop');
            }
            var sendWarm = function () {
                if (!navigator.serviceWorker.controller) return;
                targets.forEach(function (t) {
                    try {
                        navigator.serviceWorker.controller.postMessage({ type: 'DT_SW_PREPARE_VIEW', path: t });
                    } catch (_e) {}
                });
            };
            if (typeof window.requestIdleCallback === 'function') {
                window.requestIdleCallback(sendWarm, { timeout: 3500 });
            } else {
                setTimeout(sendWarm, 1800);
            }
        } catch (_e) {}
    }

    function bootStorefrontPwa() {
        dismissInitialSplash();
        syncStorefrontLive();
        registerPwaServiceWorker();
        scheduleSavedViewWarm();
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootStorefrontPwa, { once: true });
    } else {
        bootStorefrontPwa();
    }
    window.addEventListener('online', verifyRealConnectivityAndSync);
    window.addEventListener('offline', function () {
        updateOfflineNetBanner({ offline: true });
    });
    window.addEventListener('dt:order-completed', function () {
        try {
            sessionStorage.removeItem('dt_fast_catalog_v1');
        } catch (_e) {}
    });
    window.addEventListener('pageshow', function (ev) {
        dismissInitialSplash();
        if (ev && ev.persisted) {
            syncStorefrontLive();
        }
    });
    window.dtSyncStorefrontLive = syncStorefrontLive;

    /* ── Myntra Luxe Silky Scroll Controller (Progress Rail, Smart Scroll Classes, Reveal & Back-to-Top) ── */
    function initMyntraScrollEngine() {
        try {
            if (window._dtScrollEngineReady) return;
            window._dtScrollEngineReady = true;

            // 1. Gold top scroll-progress rail
            var prog = document.getElementById('dtScrollProgress');
            if (!prog && document.body) {
                prog = document.createElement('div');
                prog.id = 'dtScrollProgress';
                prog.setAttribute('aria-hidden', 'true');
                document.body.appendChild(prog);
            }

            // 2. Bottom-left Obsidian-Gold Back-to-Top pill (zero overlap with Help button on right)
            var topBtn = document.getElementById('dtBackToTopBtn');
            if (!topBtn && document.body) {
                topBtn = document.createElement('button');
                topBtn.type = 'button';
                topBtn.id = 'dtBackToTopBtn';
                topBtn.setAttribute('aria-label', 'Back to top');
                topBtn.innerHTML =
                    '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>';
                topBtn.addEventListener('click', function () {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                });
                document.body.appendChild(topBtn);
            }

            // 3. Single passive rAF-throttled scroll handler (silky 60fps on Android)
            var lastY = window.scrollY || window.pageYOffset || 0;
            var ticking = false;
            var updateScrollState = function () {
                ticking = false;
                var y = window.scrollY || window.pageYOffset || 0;
                var docEl = document.documentElement;
                var maxScroll = Math.max(1, (docEl.scrollHeight || 0) - (window.innerHeight || 0));
                if (prog) {
                    var ratio = Math.max(0, Math.min(1, y / maxScroll));
                    prog.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
                }
                if (document.body) {
                    document.body.classList.toggle('dt-scrolled', y > 36);
                    if (y > 140 && y - lastY > 14) {
                        document.body.classList.add('dt-scrolling-down');
                    } else if (lastY - y > 8 || y <= 80) {
                        document.body.classList.remove('dt-scrolling-down');
                    }
                }
                if (topBtn) {
                    topBtn.classList.toggle('is-visible', y > 480);
                }
                lastY = y;
            };
            window.addEventListener(
                'scroll',
                function () {
                    if (!ticking) {
                        ticking = true;
                        window.requestAnimationFrame(updateScrollState);
                    }
                },
                { passive: true }
            );
            updateScrollState();

            // 4. Lightweight section reveal via IntersectionObserver (below-fold only, skipped on slow net / reduced motion)
            var reduced =
                window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            var slowNet = document.documentElement && document.documentElement.classList.contains('dt-slow-net');
            if (!reduced && !slowNet && typeof IntersectionObserver !== 'undefined') {
                var secTargets = document.querySelectorAll(
                    '#section-deals, #section-recommended, #section-recently-viewed, #section-reels, #pdpRelatedSection'
                );
                if (secTargets.length) {
                    var vh = window.innerHeight || 720;
                    var secObs = new IntersectionObserver(
                        function (entries) {
                            entries.forEach(function (ent) {
                                if (ent.isIntersecting) {
                                    ent.target.classList.add('is-inview');
                                    secObs.unobserve(ent.target);
                                }
                            });
                        },
                        { rootMargin: '90px 0px', threshold: 0.01 }
                    );
                    secTargets.forEach(function (sec) {
                        var rect = sec.getBoundingClientRect ? sec.getBoundingClientRect() : null;
                        if (rect && rect.top < vh * 0.92) {
                            sec.classList.add('is-inview');
                        } else {
                            sec.classList.add('dt-scroll-sec');
                            secObs.observe(sec);
                        }
                    });
                }
            }
        } catch {
            /* ignore */
        }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMyntraScrollEngine);
    } else {
        initMyntraScrollEngine();
    }
    if (typeof BroadcastChannel !== 'undefined') {
        try {
            var contentSyncCh = new BroadcastChannel('dt_content_live_sync');
            contentSyncCh.onmessage = function () {
                fetch('/api/content.php?type=banners', { cache: 'no-store' })
                    .then(function (r) { return r.ok ? r.json() : null; })
                    .then(function (d) {
                        if (!d || !d.success) return;
                        var list = d.banners || d.hero_banners || [];
                        applyHeroSlider(d.hero_banners || list);
                        applyPromoStrips(list);
                        applySignatureCollections(list, d.configured_placements);
                        applyShopHeroBanners(list, d.configured_placements);
                    })
                    .catch(function () {});
            };
        } catch (_e) {}
    }
})();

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
        if (s.startsWith('/') || /^https?:\/\//i.test(s) || s.startsWith('#')) return s;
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
        // Skip DOM teardown when Worker Edge SSR already rendered these exact slides
        if (!sliderWrap.dataset.dtHeroKey && window.DT_SSR_LIVE_CONTENT && Array.isArray(window.DT_SSR_LIVE_CONTENT.banners)) {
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
                var deskImg = b.image_url || b.image || '/assets/images/product1.png';
                var mobImg = b.image_mobile_url || b.image_mobile || deskImg;
                var explicitVid = b.video_url || '';
                var chosenImg = isMobile && mobImg ? mobImg : deskImg;
                var mediaUrl = explicitVid && isVideoUrl(explicitVid) ? explicitVid : chosenImg;
                var isVid =
                    isVideoUrl(mediaUrl) || String(b.media_type || '').toLowerCase() === 'video';
                var posterAttr =
                    isVid && chosenImg && !isVideoUrl(chosenImg) ? ' poster="' + esc(chosenImg) + '"' : '';
                var badge = b.badge_text || b.badge || '';
                var title = b.title || "DT Brand's";
                var sub = b.subtitle || '';
                var ctaText = b.button_text || b.cta_text || 'Explore Collection';
                var ctaLink = safeHref(b.link_url || b.cta_link || b.cta_url, '/shop');
                var mediaHtml = isVid
                    ? '<video src="' +
                      esc(mediaUrl) +
                      '"' +
                      posterAttr +
                      ' class="coyu-video-bg" autoplay muted playsinline webkit-playsinline preload="auto" loop style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 20%;display:block;opacity:1;"></video>'
                    : '<img src="' +
                      esc(mediaUrl) +
                      '" alt="' +
                      esc(title) +
                      '" class="coyu-video-poster" decoding="async" style="object-position:top center;" />';
                var headingTag = idx === 0 ? 'h1' : 'h2';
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
                    esc(ctaLink) +
                    '" class="coyu-slide-cta-primary">' +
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
        sections.forEach(function (sec) {
            var key = String(sec.section_key || '').toLowerCase();
            var target =
                document.querySelector('[data-section-key="' + key + '"]') ||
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
            document.querySelectorAll('a[data-social="' + key + '"]').forEach(function (el) {
                el.href = safeHref(c.url, el.href);
            });
        });
    }

    async function syncStorefrontLive() {
        try {
            var res = await fetch('/api/content.php', { credentials: 'same-origin', cache: 'no-store' });
            if (!res.ok) return;
            var data = await res.json().catch(function () {
                return null;
            });
            if (!data || !data.success) return;
            window.DT_LIVE_CONTENT = data;
            applyHeroSlider(data.banners || data.hero_banners);
            applyAnnouncements(data.announcements);
            applyNavigationMenu(data.navigation_items);
            applyHomepageSections(data.homepage_sections);
            applySeo(data.seo);
            applySocialChannels(data.social_channels);
        } catch {
            /* Keep SSR/fallback content visible if offline */
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', syncStorefrontLive);
    } else {
        syncStorefrontLive();
    }
    window.addEventListener('pageshow', function (ev) {
        if (ev && ev.persisted) {
            syncStorefrontLive();
        }
    });
    window.dtSyncStorefrontLive = syncStorefrontLive;
})();

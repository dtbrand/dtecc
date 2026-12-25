/**
 * dt-footer-live.js — Hydrates DT Master Footer with live D1 API data
 * Wires /api/content.php (public_contact, social_channels, categories)
 * and /api/products.php (real live product counts per category).
 */
(function () {
    'use strict';
    if (window.__dtFooterLiveInit) return;
    window.__dtFooterLiveInit = true;

    function esc(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function safeHref(u) {
        var s = String(u || '').trim();
        if (!s) return '';
        return /^(https?:\/\/|\/|mailto:|tel:)/i.test(s) ? s : '';
    }

    function hydrateFooter() {
        var footer = document.getElementById('dtMasterFooter');
        if (!footer) return;

        var contentP = fetch('/api/content.php', { cache: 'no-store', credentials: 'same-origin' })
            .then(function (r) {
                return r.json().catch(function () {
                    return null;
                });
            })
            .catch(function () {
                return null;
            });

        var productsP =
            Array.isArray(window.allProducts) && window.allProducts.length > 0 && window.DT_LIVE_ACTIVE_PRODUCT_IDS
                ? Promise.resolve({ success: true, products: window.allProducts })
                : fetch('/api/products.php', { cache: 'no-store', credentials: 'same-origin' })
                      .then(function (r) {
                          return r.json().catch(function () {
                              return null;
                          });
                      })
                      .catch(function () {
                          return null;
                      });

        Promise.all([contentP, productsP]).then(function (res) {
            var content = res[0];
            var prodRes = res[1];
            var liveProds =
                prodRes && prodRes.success && Array.isArray(prodRes.products)
                    ? prodRes.products.filter(function (p) {
                          return p && p.id && String(p.status || '').toLowerCase() !== 'draft';
                      })
                    : [];

            // Count live products per category (normalized lowercase)
            var countByCat = {};
            liveProds.forEach(function (p) {
                var c = String(p.category_name || p.category || '').trim().toLowerCase();
                if (c) countByCat[c] = (countByCat[c] || 0) + 1;
            });

            // 1. Live Royal Collections column (real categories + live product counts)
            var cats = content && Array.isArray(content.categories) ? content.categories : [];
            var activeCats = cats.filter(function (c) {
                var st = String(c.status || 'active').toLowerCase();
                return st === 'active' && c.name && String(c.name).trim().toLowerCase() !== 'all';
            });
            var colHeads = Array.from(footer.querySelectorAll('.dt-footer-accordion'));
            var royalCol = colHeads.find(function (col) {
                var t = col.querySelector('.dt-acc-title-main');
                return t && /royal collections/i.test(t.textContent || '');
            });
            if (royalCol && (activeCats.length > 0 || Object.keys(countByCat).length > 0)) {
                var listEl = royalCol.querySelector('.dt-footer-links');
                if (listEl) {
                    var rendered = [];
                    var seen = {};
                    // Prefer categories that actually have live products first
                    var merged = activeCats.slice().sort(function (a, b) {
                        var ca = countByCat[String(a.name || '').trim().toLowerCase()] || 0;
                        var cb = countByCat[String(b.name || '').trim().toLowerCase()] || 0;
                        return cb - ca || Number(a.display_order || 0) - Number(b.display_order || 0);
                    });
                    merged.forEach(function (c) {
                        var name = String(c.name || '').trim();
                        var key = name.toLowerCase();
                        if (!name || seen[key]) return;
                        seen[key] = true;
                        var cnt = countByCat[key] || 0;
                        var sub = String(c.description || '').trim();
                        rendered.push({ name: name, sub: sub, count: cnt });
                    });
                    // Include any live product category missing from categories table
                    Object.keys(countByCat).forEach(function (k) {
                        if (seen[k]) return;
                        var sample = liveProds.find(function (p) {
                            return String(p.category_name || p.category || '').trim().toLowerCase() === k;
                        });
                        var label = sample ? String(sample.category_name || sample.category).trim() : k;
                        if (label) {
                            seen[k] = true;
                            rendered.push({ name: label, sub: '', count: countByCat[k] });
                        }
                    });
                    if (rendered.length > 0) {
                        var html = rendered
                            .slice(0, 7)
                            .map(function (it) {
                                var badge =
                                    it.count > 0
                                        ? '<span class="dt-cat-badge">' + it.count + '</span>'
                                        : '<svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>';
                                var subHtml = it.sub
                                    ? '<span class="dt-subcat-hint">&bull; ' + esc(it.sub) + '</span>'
                                    : '';
                                return (
                                    '<li><a href="/shop.php?category=' +
                                    encodeURIComponent(it.name) +
                                    '"><span class="dt-sub-label"><span class="dt-sub-dot"></span><span class="dt-cat-name">' +
                                    esc(it.name) +
                                    '</span>' +
                                    subHtml +
                                    '</span>' +
                                    badge +
                                    '</a></li>'
                                );
                            })
                            .join('');
                        html +=
                            '<li><a href="/shop.php" class="dt-view-all-link"><span class="dt-sub-label"><span class="dt-sub-dot gold"></span>Browse All Collections' +
                            (liveProds.length > 0 ? ' (' + liveProds.length + ')' : '') +
                            '</span><svg class="dt-sub-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg></a></li>';
                        listEl.innerHTML = html;
                    }
                }
            }

            // 2. Live Public Contact (address, phone, WhatsApp, email)
            var pc = content && content.public_contact ? content.public_contact : null;
            if (pc) {
                var cleanWa = String(pc.whatsapp || '').replace(/\D+/g, '') || '917046363528';
                if (cleanWa.length === 10) cleanWa = '91' + cleanWa;
                var contactCards = Array.from(footer.querySelectorAll('.dt-contact-card'));
                contactCards.forEach(function (card) {
                    var lbl = card.querySelector('.dt-contact-label');
                    var val = card.querySelector('.dt-contact-val');
                    if (!lbl || !val) return;
                    var lt = (lbl.textContent || '').toLowerCase();
                    if (lt.indexOf('atelier') !== -1 && pc.address) {
                        val.textContent = pc.address;
                        card.href = 'https://maps.google.com/?q=' + encodeURIComponent(pc.address);
                    } else if (lt.indexOf('helpline') !== -1 && pc.phone) {
                        val.textContent = pc.phone;
                        card.href = 'tel:+' + cleanWa;
                    } else if (lt.indexOf('email') !== -1 && pc.email) {
                        val.textContent = pc.email;
                        card.href = 'mailto:' + pc.email;
                    }
                });
                var waBtn = footer.querySelector('.dt-footer-wa-btn');
                if (waBtn) {
                    waBtn.href =
                        'https://wa.me/' +
                        cleanWa +
                        '?text=' +
                        encodeURIComponent('Hello DT Brand Stylist, I need assistance with catalog products.');
                }
                var waSocial = footer.querySelector('.dt-social-link.wa');
                if (waSocial) waSocial.href = 'https://wa.me/' + cleanWa;
            }

            // 3. Live Social Channels (Instagram, Facebook, YouTube) from /api/content.php
            var socials = content && Array.isArray(content.social_channels) ? content.social_channels : [];
            socials.forEach(function (ch) {
                if (String(ch.status || 'active').toLowerCase() !== 'active') return;
                var plat = String(ch.platform || ch.name || '').toLowerCase();
                var href = safeHref(ch.url || ch.link || ch.profile_url);
                if (!href) return;
                var sel = '';
                if (plat.indexOf('insta') !== -1) sel = '.dt-social-link.ig';
                else if (plat.indexOf('face') !== -1) sel = '.dt-social-link.fb';
                else if (plat.indexOf('you') !== -1) sel = '.dt-social-link.yt';
                else if (plat.indexOf('whats') !== -1) sel = '.dt-social-link.wa';
                if (sel) {
                    var el = footer.querySelector(sel);
                    if (el) el.href = href;
                }
            });
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', hydrateFooter);
    } else {
        hydrateFooter();
    }
})();

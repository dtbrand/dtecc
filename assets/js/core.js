/**
 * assets/js/core.js — Master Core State Engine & Global Utilities
 * DT Brand's & Jai Hanuman Tex
 */

(function () {
    'use strict';

    // Global Luxury Toast Notification Engine
    window.showToast = function (msg, explicitType) {
        var container = document.getElementById('dtToastContainer');
        if (!container) {
            container = document.createElement('div');
            container.id = 'dtToastContainer';
            container.className = 'dt-toast-container';
            document.body.appendChild(container);
        }

        var t = document.createElement('div');
        t.className = 'dt-toast';
        var iconSvg =
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="#D4AF37"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';
        if (explicitType === 'cart' || msg.toLowerCase().indexOf('bag') !== -1) {
            iconSvg =
                '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>';
        } else if (explicitType === 'wishlist' || msg.toLowerCase().indexOf('wishlist') !== -1) {
            iconSvg =
                '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#D4AF37" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>';
        } else if (explicitType === 'success') {
            iconSvg =
                '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#15803D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
        } else if (explicitType === 'error') {
            iconSvg =
                '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#DC2626" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>';
        }

        t.innerHTML =
            '<span style="display:inline-flex; align-items:center; flex-shrink:0;">' +
            iconSvg +
            '</span><span>' +
            msg +
            '</span>';
        container.appendChild(t);

        setTimeout(function () {
            t.style.opacity = '0';
            t.style.transform = 'translateY(-10px)';
            t.style.transition = 'all 0.25s ease';
            setTimeout(function () {
                t.remove();
            }, 250);
        }, 3200);
    };

    // Global Cart State Manager
    window.getCart = function () {
        try {
            var raw = JSON.parse(localStorage.getItem('dtbrands_cart') || '[]');
            if (!Array.isArray(raw)) return [];
            // Heal bags already saved with a bad quantity. A NaN qty serialises
            // to null, which then renders as "null" in the drawer and posts an
            // unusable line to the order API.
            return raw
                .map(function (item) {
                    if (item && typeof item === 'object') {
                        item.qty = Math.max(1, Number(item.qty) || 1);
                    }
                    return item;
                })
                .filter(Boolean);
        } catch {
            return [];
        }
    };

    window.saveCart = function (cart) {
        localStorage.setItem('dtbrands_cart', JSON.stringify(cart));
        window.syncBadges();
        if (typeof window.renderCartDrawerItems === 'function') {
            window.renderCartDrawerItems();
        }
    };

    window.addToCart = function (product, qty, lotType, selectedColor, selectedSize) {
        var cart = window.getCart();
        var pId = Number(product.id);
        // Number(qty) can be NaN if a caller passes a non-numeric value; the
        // `|| 1` collapses NaN to 1 so a line can never carry a NaN quantity
        // (which serialises to null and breaks the cart badge and the order).
        var q = Math.max(1, Number(qty) || 1);
        var lot = lotType || 'single';
        var col = selectedColor || (Array.isArray(product.colors) ? product.colors[0] : product.color || 'Default');
        var sz = selectedSize || (Array.isArray(product.size) ? product.size[0] : 'Free Size');

        var existingIdx = cart.findIndex(function (item) {
            return item.id === pId && item.lot_type === lot && item.color === col && item.size === sz;
        });

        if (existingIdx > -1) {
            cart[existingIdx].qty = (Number(cart[existingIdx].qty) || 0) + q;
        } else {
            cart.push({
                id: pId,
                name: product.name || product.title,
                price: Number(product.price || product.retail_price || 0),
                image: product.image || '/assets/images/product1.webp',
                color: col,
                size: sz,
                lot_type: lot,
                qty: q,
            });
        }

        window.saveCart(cart);
        window.showToast('Added ' + (product.name || 'item') + ' to bag', 'cart');
    };

    // Global Wishlist State Manager
    window.getWishlist = function () {
        try {
            return JSON.parse(localStorage.getItem('dtbrands_wishlist') || '[]');
        } catch {
            return [];
        }
    };

    window.toggleWishlist = function (product) {
        var wish = window.getWishlist();
        var pId = Number(product.id);
        var idx = wish.findIndex(function (w) {
            return Number(w.id) === pId;
        });
        var added = false;

        if (idx > -1) {
            wish.splice(idx, 1);
            window.showToast('Removed from wishlist');
        } else {
            wish.push({
                id: pId,
                name: product.name || product.title,
                price: Number(product.price || product.retail_price || 0),
                image: product.image || '/assets/images/product1.webp',
                category: product.category || '',
            });
            added = true;
            window.showToast('Saved ' + (product.name || 'item') + ' to wishlist', 'wishlist');
        }

        localStorage.setItem('dtbrands_wishlist', JSON.stringify(wish));
        window.syncBadges();
        if (typeof window.renderWishlistItems === 'function') {
            window.renderWishlistItems();
        }
        return added;
    };

    // Global Badge Synchronization
    window.syncBadges = function () {
        var cart = window.getCart();
        var wish = window.getWishlist();
        var cartTotalQty = cart.reduce(function (sum, item) {
            return sum + (Number(item.qty) || 1);
        }, 0);
        var wishTotal = wish.length;

        // Header Badges
        var hCartBadge = document.getElementById('dtCartCount');
        if (hCartBadge) {
            hCartBadge.textContent = cartTotalQty;
            hCartBadge.style.display = cartTotalQty > 0 ? 'flex' : 'none';
        }
        var hWishBadge = document.getElementById('dtWishlistCount');
        if (hWishBadge) {
            hWishBadge.textContent = wishTotal;
            hWishBadge.style.display = wishTotal > 0 ? 'flex' : 'none';
        }

        // Mobile Bottom Tab Badges
        var bCartBadge = document.getElementById('dtBottomCartBadge');
        if (bCartBadge) {
            bCartBadge.textContent = cartTotalQty;
            bCartBadge.style.display = cartTotalQty > 0 ? 'flex' : 'none';
        }
    };

    document.addEventListener('DOMContentLoaded', window.syncBadges);
    window.addEventListener('storage', window.syncBadges);
})();

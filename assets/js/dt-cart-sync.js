/**
 * DT Brand's — Global Cart, Wishlist & Buy Now Real-Time Sync Engine
 * Zero-refresh synchronization across product cards, drawers, standalone pages,
 * checkout modal, multi-tabs, and backend APIs (/api/cart.php & /api/wishlist.php).
 */
(function () {
    'use strict';

    var CART_KEY = 'dtbrands_cart';
    var WISH_KEY = 'dtbrands_wishlist';
    var _cartSyncTimer = null;
    var DRAFT_FALLBACK_KEY = 'dtbrands_draft_ops_fallback';
    var PENDING_COUNT_KEY = 'dtbrands_pending_ops_count';
    var LAST_ID_KEY = 'dt_last_identity_key';
    var LEASE_KEY = 'dt_reconcile_lease';
    var OFFLINE_WRITES_DISABLED_KEY = 'dt_pwa_offline_writes_disabled';
    var _dtDraftReconciling = false;

    function isOfflineWritesDisabled() {
        try {
            if (typeof window !== 'undefined' && window.DT_PWA_OFFLINE_WRITES_ENABLED === false) return true;
            return localStorage.getItem(OFFLINE_WRITES_DISABLED_KEY) === '1';
        } catch {
            return false;
        }
    }

    function canonicalLineKey(item) {
        if (!item) return '0:single:::0';
        var pid = parseInt(item.product_id || item.id || 0, 10) || 0;
        var lot = String(item.lot_type || item.selling_type || item.product_type || 'single').toLowerCase() === 'full_set' ? 'full_set' : 'single';
        var vid = item.variant_id ? parseInt(item.variant_id, 10) : 0;
        var size = String(item.size || '').trim().toLowerCase();
        var color = String(item.color || '').trim().toLowerCase();
        return pid + ':' + lot + ':' + (lot === 'full_set' ? 'set' : (vid || (size + '|' + color)));
    }

    // ── Pure V2 Cart / Wishlist Reconciliation Engine (zero side effects; shared by runtime & Node tests) ──
    function dtReconcileCartLine(op, liveLine, ctx) {
        ctx = ctx || {};
        if (!op || typeof op !== 'object') return { action: 'invalid', clearPending: true, write: false };

        var opType = String(op.op_type || 'cart_line').toLowerCase();
        // Rule 10: Sensitive actions & payment callbacks are NEVER queued offline
        if (/^(payment|payment_callback|order|otp|cancel|refund|checkout)$/.test(opType)) {
            return {
                action: 'online_only_never_queue',
                op_id: op.op_id || null,
                write: false,
                queued: false,
                verifyOnline: opType === 'payment_callback',
                replaySplash: false,
                submitOrder: false,
                clearPending: false,
            };
        }

        // Rule 8: Strict owner partition isolation (Account A drafts NEVER leak to Account B)
        if (ctx.partition && op.partition && String(op.partition) !== String(ctx.partition)) {
            return {
                action: 'isolate_skip',
                op_id: op.op_id || null,
                write: false,
                visibleToCurrentOwner: false,
                clearPending: false,
            };
        }
        if (ctx.ownerId && op.ownerId && String(op.ownerId) !== String(ctx.ownerId)) {
            return {
                action: 'isolate_skip',
                op_id: op.op_id || null,
                write: false,
                visibleToCurrentOwner: false,
                clearPending: false,
            };
        }

        var key = op.line_key || canonicalLineKey(op);
        var lotType = String(op.lot_type || (liveLine && liveLine.lot_type) || 'single').toLowerCase() === 'full_set' ? 'full_set' : 'single';
        var baseQty = op.base_qty === null || op.base_qty === undefined ? null : Math.max(0, parseInt(op.base_qty, 10) || 0);
        var desiredQty = Math.max(0, parseInt(op.desired_qty != null ? op.desired_qty : op.qty, 10) || 0);
        var liveQty = liveLine ? Math.max(0, parseInt(liveLine.qty != null ? liveLine.qty : liveLine.quantity, 10) || 0) : 0;

        // Rule 9: Wholesaler full set with unavailable component -> preserve entire assortment for review, NEVER split set
        var unavail = Array.isArray(op.unavailable_components) ? op.unavailable_components : (liveLine && Array.isArray(liveLine.unavailable_components) ? liveLine.unavailable_components : []);
        if (lotType === 'full_set' && unavail.length > 0) {
            return {
                action: 'conflict_review',
                reason: 'full_set_component_unavailable',
                line_key: key,
                op_id: op.op_id || null,
                write: false,
                splitSet: false,
                preserveAssortment: true,
                recheckServerMcq: true,
                selectedComponents: Array.isArray(op.selected_components) ? op.selected_components.slice() : [],
                unavailableComponents: unavail.slice(),
                finalQty: liveQty,
                localQty: desiredQty,
                remoteQty: liveQty,
                clearPending: false,
            };
        }

        // Rule 5: User removed the line locally and server already has 0 -> confirm removal, never re-add
        if (desiredQty === 0 && liveQty === 0) {
            return {
                action: 'confirm_removed',
                line_key: key,
                op_id: op.op_id || null,
                write: false,
                reAdd: false,
                finalQty: 0,
                clearPending: true,
            };
        }

        // Rule 2: Lost acknowledgment / duplicate reconnect across 2 tabs -> server already matches desired absolute state
        if (liveQty === desiredQty && (op.intent === 'set' || op.op_type === 'cart_line' || desiredQty > 0)) {
            return {
                action: 'noop_acked',
                line_key: key,
                op_id: op.op_id || null,
                write: false,
                additiveRetry: false,
                finalQty: liveQty,
                clearPending: true,
            };
        }

        // Rule 4: Offline edited 3 -> 1 back to baseQty (1) before send while live is 5 -> preserve remote 5, NO write
        if (baseQty !== null && desiredQty === baseQty && liveQty !== baseQty) {
            return {
                action: 'noop_preserve_remote',
                line_key: key,
                op_id: op.op_id || null,
                write: false,
                preserveRemote: true,
                finalQty: liveQty,
                clearPending: true,
            };
        }

        // Rule 3: Concurrent remote change (base 1, offline 3, other device changed live to 2) -> conflict review preserving remote
        if (baseQty !== null && liveQty !== baseQty && liveQty !== desiredQty) {
            return {
                action: 'conflict_review',
                reason: desiredQty === 0 ? 'remove_vs_remote_update' : 'concurrent_qty_conflict',
                line_key: key,
                op_id: op.op_id || null,
                write: false,
                preserveRemote: true,
                finalQty: liveQty,
                localQty: desiredQty,
                remoteQty: liveQty,
                baseQty: baseQty,
                clearPending: false,
            };
        }

        // Rule 1: Clean absolute set (base 1, offline 2 -> 3, live 1) -> ONE guarded request setting exact desiredQty
        var priceChanged =
            liveLine &&
            Number(op.quoted_price || 0) > 0 &&
            Number(liveLine.unit_price || liveLine.price || 0) > 0 &&
            Math.abs(Number(op.quoted_price) - Number(liveLine.unit_price || liveLine.price)) > 0.01;
        return {
            action: desiredQty === 0 ? 'write_remove' : 'write_set',
            line_key: key,
            op_id: op.op_id || null,
            write: true,
            additiveRetry: false,
            targetQty: desiredQty,
            finalQty: desiredQty,
            expectedBaseQty: liveQty,
            lot_type: lotType,
            priceChanged: !!priceChanged,
            oldPrice: op.quoted_price != null ? Number(op.quoted_price) : null,
            newPrice: liveLine && (liveLine.unit_price || liveLine.price) != null ? Number(liveLine.unit_price || liveLine.price) : null,
            autoCheckout: false,
            clearPending: false,
        };
    }

    function dtReconcileWishlistOp(op, liveProductIds, ctx) {
        ctx = ctx || {};
        if (!op || typeof op !== 'object') return { action: 'invalid', write: false, clearPending: true };
        if (ctx.partition && op.partition && String(op.partition) !== String(ctx.partition)) {
            return { action: 'isolate_skip', op_id: op.op_id || null, write: false, visibleToCurrentOwner: false, clearPending: false };
        }
        var pid = parseInt(op.product_id || op.id || 0, 10) || 0;
        var liveSet = liveProductIds instanceof Set ? liveProductIds : new Set((liveProductIds || []).map(function (x) { return parseInt(x, 10); }));
        var isPresent = liveSet.has(pid);
        // Rule 6: NEVER replay a toggle! Use explicit add/remove intent only.
        var intent = String(op.intent || '').toLowerCase() === 'remove' ? 'remove' : 'add';
        if (intent === 'add' && isPresent) {
            return { action: 'noop_acked', op_id: op.op_id || null, product_id: pid, intent: 'add', write: false, ensured: true, clearPending: true };
        }
        if (intent === 'remove' && !isPresent) {
            return { action: 'noop_acked', op_id: op.op_id || null, product_id: pid, intent: 'remove', write: false, ensured: true, clearPending: true };
        }
        return {
            action: intent === 'add' ? 'write_add' : 'write_remove',
            op_id: op.op_id || null,
            product_id: pid,
            intent: intent,
            write: true,
            replayedToggle: false,
            ensured: true,
            clearPending: false,
        };
    }

    function dtReconcileMoveAllWishlist(items, catalog, opts) {
        opts = opts || {};
        var role = String(opts.role || 'guest').toLowerCase();
        var isWsLot = role === 'wholesale' || role === 'wholesaler';
        var cat = Array.isArray(catalog) ? catalog : [];
        var remaining = [];
        var movedIds = [];
        var needsOptionIds = [];
        var failedIds = [];
        (items || []).forEach(function (item) {
            var pid = parseInt((item && (item.product_id || item.id)) || 0, 10) || 0;
            var ref = cat.find(function (p) { return parseInt((p && (p.product_id || p.id)) || 0, 10) === pid; }) || item || {};
            var colors = Array.isArray(ref.colors) ? ref.colors.filter(Boolean) : [];
            var sizes = Array.isArray(ref.sizes) ? ref.sizes.filter(Boolean) : [];
            var variants = Array.isArray(ref.variants)
                ? ref.variants.filter(function (v) { return v && String(v.status || 'active').toLowerCase() === 'active'; })
                : [];
            var isFs = String(ref.selling_type || (item && item.selling_type) || '').toLowerCase() === 'full_set';
            var needsSize = !isWsLot && !isFs && (sizes.length > 1 || variants.some(function (v) { return String(v.size_name || v.size || '').trim() !== ''; })) && !String((item && item.size) || '').trim();
            var needsColor = !isWsLot && !isFs && (colors.length > 1 || variants.length > 1) && !String((item && item.color) || '').trim() && !(item && item.variant_id);
            if (needsSize || needsColor) {
                needsOptionIds.push(pid);
                remaining.push(item);
                return;
            }
            if (opts.failIds && opts.failIds.indexOf(pid) !== -1) {
                failedIds.push(pid);
                remaining.push(item);
                return;
            }
            if (pid > 0) movedIds.push(pid);
        });
        return {
            movedIds: movedIds,
            remaining: remaining,
            needsOptionIds: needsOptionIds,
            failedIds: failedIds,
            blanketClear: false,
            removeActions: movedIds.map(function (pid) { return { action: 'remove', product_id: pid }; }),
        };
    }

    function dtReconcileBatch(ops, liveState, ctx) {
        liveState = liveState || {};
        ctx = ctx || {};
        var liveCartMap = Object.create(null);
        (liveState.cartItems || []).forEach(function (line) {
            liveCartMap[canonicalLineKey(line)] = line;
        });
        var liveWishSet = new Set((liveState.wishlistIds || []).map(function (x) { return parseInt(x, 10); }));
        var writes = [];
        var conflicts = [];
        var clearedOpIds = [];
        var isolatedOpIds = [];
        var blockedSensitive = [];
        var preservedLines = [];

        (ops || []).forEach(function (op) {
            if (!op) return;
            var t = String(op.op_type || 'cart_line').toLowerCase();
            if (t === 'wishlist') {
                var wDec = dtReconcileWishlistOp(op, liveWishSet, ctx);
                if (wDec.action === 'isolate_skip') isolatedOpIds.push(op.op_id);
                else if (wDec.clearPending) clearedOpIds.push(op.op_id);
                else if (wDec.write) writes.push(Object.assign({ op_type: 'wishlist' }, wDec));
                return;
            }
            var lk = op.line_key || canonicalLineKey(op);
            var dec = dtReconcileCartLine(op, liveCartMap[lk] || null, ctx);
            if (dec.action === 'online_only_never_queue') blockedSensitive.push(dec);
            else if (dec.action === 'isolate_skip') isolatedOpIds.push(op.op_id);
            else if (dec.action === 'conflict_review') conflicts.push(dec);
            else if (dec.action === 'noop_preserve_remote') {
                preservedLines.push(dec);
                clearedOpIds.push(op.op_id);
            } else if (dec.clearPending) clearedOpIds.push(op.op_id);
            else if (dec.write) writes.push(Object.assign({ op_type: 'cart_line' }, dec));
        });

        return {
            writes: writes,
            conflicts: conflicts,
            clearedOpIds: clearedOpIds,
            isolatedOpIds: isolatedOpIds,
            blockedSensitive: blockedSensitive,
            preservedLines: preservedLines,
            autoCheckout: false,
        };
    }

    if (typeof window !== 'undefined') {
        window.dtCanonicalLineKey = canonicalLineKey;
        window.dtReconcileCartLine = dtReconcileCartLine;
        window.dtReconcileWishlistOp = dtReconcileWishlistOp;
        window.dtReconcileMoveAllWishlist = dtReconcileMoveAllWishlist;
        window.dtReconcileBatch = dtReconcileBatch;
        window.dtIsOfflineWritesDisabled = isOfflineWritesDisabled;
    }
    if (typeof module === 'object' && module.exports) {
        module.exports = {
            canonicalLineKey: canonicalLineKey,
            dtReconcileCartLine: dtReconcileCartLine,
            dtReconcileWishlistOp: dtReconcileWishlistOp,
            dtReconcileMoveAllWishlist: dtReconcileMoveAllWishlist,
            dtReconcileBatch: dtReconcileBatch,
        };
    }
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return;
    }

    function getDraftIdentity() {
        var u = window.DT_CURRENT_USER || window.DT_LOGGED_USER || null;
        var uid = u && u.id ? String(u.id) : 'guest';
        var role = getActiveCartRole();
        return { uid: uid, role: role, partition: 'dt_draft_v1:' + uid + ':' + role };
    }

    function readFallbackOps() {
        try {
            var arr = JSON.parse(localStorage.getItem(DRAFT_FALLBACK_KEY) || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch {
            return [];
        }
    }

    function writeFallbackOps(arr) {
        try {
            localStorage.setItem(DRAFT_FALLBACK_KEY, JSON.stringify(arr || []));
            var cur = getDraftIdentity().partition;
            var cnt = (arr || []).filter(function (x) { return x && x.partition === cur; }).length;
            localStorage.setItem(PENDING_COUNT_KEY, String(cnt));
            if (typeof window.dtUpdateOfflineNetBanner === 'function') {
                window.dtUpdateOfflineNetBanner({ offline: !navigator.onLine });
            }
        } catch {
            /* ignore blocked storage */
        }
    }

    function saveDraftOp(op) {
        if (!op || !op.op_id) return false;
        // V2 Reversible Switch: turning off offline writes stops NEW queued drafts WITHOUT deleting existing unsynced drafts
        if (isOfflineWritesDisabled()) {
            dtToast('Offline saving is paused — reconnect to sync this change.', 'info');
            return false;
        }
        // Mirror in fallback queue synchronously so restarts even before IDB resolves keep the op
        try {
            var fb = readFallbackOps().filter(function (x) { return x && x.op_id !== op.op_id; });
            fb.push(op);
            localStorage.setItem(DRAFT_FALLBACK_KEY, JSON.stringify(fb));
            var cur = getDraftIdentity().partition;
            var cnt = fb.filter(function (x) { return x && x.partition === cur; }).length;
            localStorage.setItem(PENDING_COUNT_KEY, String(cnt));
            if (typeof window.dtUpdateOfflineNetBanner === 'function') {
                window.dtUpdateOfflineNetBanner({ offline: !navigator.onLine });
            }
        } catch {
            dtToast("Couldn't save on this device. Keep this screen open.", 'error');
            return false;
        }
        if (typeof window.dtOpenOfflineDb === 'function') {
            window.dtOpenOfflineDb()
                .then(function (db) {
                    var tx = db.transaction(['draft_ops'], 'readwrite');
                    tx.objectStore('draft_ops').put(op);
                })
                .catch(function () {});
        }
        return true;
    }

    function removeDraftOp(opId) {
        if (!opId) return;
        var fb = readFallbackOps().filter(function (x) { return x && x.op_id !== opId; });
        writeFallbackOps(fb);
        if (typeof window.dtOpenOfflineDb === 'function') {
            window.dtOpenOfflineDb()
                .then(function (db) {
                    var tx = db.transaction(['draft_ops'], 'readwrite');
                    tx.objectStore('draft_ops').delete(opId);
                })
                .catch(function () {});
        }
    }

    function loadAllDraftOps() {
        var fb = readFallbackOps();
        if (typeof window.dtOpenOfflineDb !== 'function') return Promise.resolve(fb);
        return window.dtOpenOfflineDb()
            .then(function (db) {
                return new Promise(function (resolve) {
                    var byId = Object.create(null);
                    fb.forEach(function (x) { if (x && x.op_id) byId[x.op_id] = x; });
                    try {
                        var tx = db.transaction(['draft_ops'], 'readonly');
                        var req = tx.objectStore('draft_ops').getAll();
                        req.onsuccess = function () {
                            (req.result || []).forEach(function (x) {
                                if (x && x.op_id) byId[x.op_id] = x;
                            });
                        };
                        tx.oncomplete = function () { resolve(Object.keys(byId).map(function (k) { return byId[k]; })); };
                        tx.onerror = function () { resolve(fb); };
                    } catch {
                        resolve(fb);
                    }
                });
            })
            .catch(function () { return fb; });
    }

    function enforceIdentityPartitionIsolation() {
        try {
            var idInfo = getDraftIdentity();
            var prev = localStorage.getItem(LAST_ID_KEY) || '';
            if (prev && prev !== idInfo.partition) {
                var wasLoggedIn = prev.indexOf(':guest:') === -1;
                var nowGuest = idInfo.uid === 'guest';
                var prevUid = prev.split(':')[1] || '';
                var accountSwitched = wasLoggedIn && !nowGuest && prevUid !== idInfo.uid;
                if ((wasLoggedIn && nowGuest) || accountSwitched) {
                    // Logout or switch between two different accounts: clear sensitive cached mirrors & private SW HTML cache
                    localStorage.removeItem(WISH_KEY);
                    localStorage.removeItem(CART_KEY);
                    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
                        navigator.serviceWorker.controller.postMessage({ type: 'DT_SW_PURGE_PRIVATE' });
                    }
                }
            }
            localStorage.setItem(LAST_ID_KEY, idInfo.partition);
            var fb = readFallbackOps();
            var cnt = fb.filter(function (x) { return x && x.partition === idInfo.partition; }).length;
            localStorage.setItem(PENDING_COUNT_KEY, String(cnt));
        } catch {
            /* ignore blocked storage */
        }
    }

    window.dtRequireOnlineForAction = function (actionLabel) {
        if (navigator.onLine === false) {
            dtToast('Internet required for ' + (actionLabel || 'this action') + '. Your bag is saved on this device.', 'error');
            return false;
        }
        return true;
    };

    function getCsrfToken() {
        var meta = document.querySelector('meta[name="csrf-token"]');
        return (meta && meta.getAttribute('content')) || window.DT_CSRF_TOKEN || window.DT_ADMIN_CSRF_TOKEN || '';
    }

    (function patchStorefrontFetchCsrf() {
        var origFetch = window.fetch;
        if (!origFetch || origFetch.__dtStoreCsrfPatched || origFetch.__dtCsrfPatched || origFetch.__dtBridgePatched)
            return;
        var wrapped = function (input, init) {
            var isReq = typeof Request !== 'undefined' && input instanceof Request;
            var urlStr = typeof input === 'string' ? input : (input && input.url) || '';
            var method = String((init && init.method) || (isReq && input.method) || 'GET').toUpperCase();
            if (urlStr.indexOf('/api/') !== -1 && method !== 'GET' && method !== 'HEAD') {
                var nextInit = Object.assign({}, init || {});
                var headers = new Headers(nextInit.headers || (isReq ? input.headers : {}));
                var tk = getCsrfToken();
                if (!headers.has('X-CSRF-Token') && tk) {
                    headers.set('X-CSRF-Token', tk);
                }
                nextInit.headers = headers;
                if (!nextInit.credentials) nextInit.credentials = 'same-origin';
                return origFetch.call(this, input, nextInit);
            }
            return origFetch.call(this, input, init);
        };
        wrapped.__dtStoreCsrfPatched = true;
        window.fetch = wrapped;
    })();

    function parsePriceNum(val) {
        if (typeof val === 'number') return isFinite(val) ? val : 0;
        var num = parseFloat(String(val || '0').replace(/[^0-9.]/g, ''));
        return isFinite(num) ? num : 0;
    }

    function readJsonList(key) {
        try {
            var parsed = JSON.parse(localStorage.getItem(key) || '[]');
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    function writeJsonList(key, list) {
        try {
            localStorage.setItem(key, JSON.stringify(list));
        } catch {
            /* ignore localStorage write failure */
        }
    }

    // ── Toast Notification (Wave 57: single 1-line left-side pill, strict dedup) ──
    var _lastToastText = '';
    var _lastToastTs = 0;
    function _clearAllToastContainers() {
        ['toastContainer', 'dtToastContainer', 'wsToastContainer'].forEach(function (cid) {
            var el = document.getElementById(cid);
            if (el) el.innerHTML = '';
        });
    }
    function dtToast(msg, type) {
        var plain = String(msg || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
        if (!plain) return;
        var now = Date.now();
        if (plain.toLowerCase() === _lastToastText && now - _lastToastTs < 2500) return;
        _lastToastText = plain.toLowerCase();
        _lastToastTs = now;
        _clearAllToastContainers();

        var tc = document.getElementById('toastContainer');
        if (!tc) {
            tc = document.createElement('div');
            tc.id = 'toastContainer';
            tc.className = 'toast-container';
            document.body.appendChild(tc);
        }
        var t = document.createElement('div');
        t.className = 'dt-toast';
        var dotColor = type === 'wish' || type === 'success' ? '#22C55E' : type === 'remove' || type === 'error' ? '#EF4444' : '#D4AF37';
        t.style.borderLeftColor = dotColor;
        var dot = document.createElement('span');
        dot.style.cssText = 'width:6px;height:6px;border-radius:50%;background:' + dotColor + ';flex-shrink:0;display:inline-block;';
        var txt = document.createElement('span');
        txt.textContent = plain;
        t.appendChild(dot);
        t.appendChild(txt);
        tc.appendChild(t);
        t.style.opacity = '0';
        t.style.transform = 'translateX(-12px)';
        t.style.transition = 'all 0.2s ease';
        requestAnimationFrame(function () {
            t.style.opacity = '1';
            t.style.transform = 'translateX(0)';
        });
        setTimeout(function () {
            t.style.opacity = '0';
            t.style.transform = 'translateX(-12px)';
            setTimeout(function () {
                if (t.parentNode) t.remove();
            }, 220);
        }, 2400);
    }

    // ── Helper: find product by id across all loaded catalogs ───────────────
    function findProduct(id) {
        if (typeof id === 'object' && id !== null) return id;
        var numId = parseInt(id, 10);
        var sources = [
            window.currentProductData ? [window.currentProductData] : [],
            window.shopProductsData || [],
            window.allProducts || [],
            window.catalogProducts || [],
            window.products || [],
            readJsonList(WISH_KEY),
            readJsonList(CART_KEY),
        ];
        for (var s = 0; s < sources.length; s++) {
            var arr = sources[s];
            if (!Array.isArray(arr)) continue;
            for (var i = 0; i < arr.length; i++) {
                if (arr[i] && parseInt(arr[i].id || arr[i].product_id, 10) === numId) {
                    return arr[i];
                }
            }
        }
        return null;
    }

    function syncHeartButtons(wishItems) {
        var wishMap = {};
        (wishItems || []).forEach(function (item) {
            if (item && (item.id || item.product_id)) {
                wishMap[String(parseInt(item.id || item.product_id, 10))] = true;
            }
        });

        document
            .querySelectorAll(
                '.card-wishlist-btn, .wish-btn, .wd-card-wish-btn, .rec-wishlist-btn, .deal-card-wish-btn, [data-action="wishlist"]'
            )
            .forEach(function (btn) {
                var id =
                    btn.dataset.id ||
                    btn.dataset.productId ||
                    (btn.closest('[data-id]') && btn.closest('[data-id]').dataset.id);
                if (!id) return;
                var active = !!wishMap[String(parseInt(id, 10))];
                btn.classList.toggle('active', active);
                btn.setAttribute('aria-pressed', active ? 'true' : 'false');
                var path = btn.querySelector('svg path');
                if (path) {
                    path.setAttribute('fill', active ? '#DC2626' : 'none');
                    path.setAttribute('stroke', active ? '#DC2626' : 'currentColor');
                }
            });

        if (typeof window.syncPdpWishlistButton === 'function') {
            window.syncPdpWishlistButton();
        }
        if (typeof window.syncPdpHeaderState === 'function') {
            window.syncPdpHeaderState();
        }
    }

    // ── Live Zero-Refresh UI & Badge Sync ───────────────────────────────────
    var _isSyncingBadges = false;
    function dtSyncBadges(source) {
        if (_isSyncingBadges) return;
        _isSyncingBadges = true;
        try {
            var cartItems = readJsonList(CART_KEY);
            var wishItems = readJsonList(WISH_KEY);
            var cartQty = cartItems.reduce(function (s, x) {
                return s + (parseInt(x.qty || x.quantity, 10) || 1);
            }, 0);
            var wishQty = wishItems.length;

            window.cartState = cartItems;
            window.wishlistState = wishItems;

            // Update all cart badges across header, mobile nav, PDP & account tiles
            [
                'cartBadge',
                'headerCartBadge',
                'pdpCartCount',
                'mobileCartBadge',
                'wsCartBadge',
                'wsDockCartBadge',
                'dockCartBadge',
                'homeDrawerCartBadge',
            ].forEach(function (id) {
                var el = document.getElementById(id);
                if (el) {
                    el.textContent = cartQty;
                    el.style.display = cartQty > 0 ? 'flex' : 'none';
                }
            });

            // Update all wishlist badges across header, mobile nav, PDP & account tiles
            [
                'wishlistBadge',
                'smartWishlistBadge',
                'shopSmartWishlistBadge',
                'pdpWishlistCount',
                'mobileWishBadge',
                'wsWishlistBadge',
                'headerWishlistBadge',
                'homeDrawerWishlistBadge',
            ].forEach(function (id) {
                var el = document.getElementById(id);
                if (el) {
                    el.textContent = wishQty;
                    el.style.display = wishQty > 0 ? 'flex' : 'none';
                }
            });

            var cSub = document.getElementById('cartBadgeSub');
            if (cSub) cSub.textContent = cartQty + ' Luxury Item' + (cartQty === 1 ? '' : 's');
            var wSub = document.getElementById('wishlistBadgeSub');
            if (wSub) wSub.textContent = wishQty + ' Saved Item' + (wishQty === 1 ? '' : 's');
            var moreCartLabel = document.getElementById('moreCartLabel');
            if (moreCartLabel)
                moreCartLabel.textContent = 'My Cart (' + cartQty + ' Item' + (cartQty === 1 ? '' : 's') + ')';
            var moreWishLabel = document.getElementById('moreWishlistLabel');
            if (moreWishLabel)
                moreWishLabel.textContent = 'My Wishlist (' + wishQty + ' Item' + (wishQty === 1 ? '' : 's') + ')';
            var coCount = document.getElementById('coItemCount');
            if (coCount) coCount.textContent = cartQty;

            syncHeartButtons(wishItems);

            var cartBackdrop = document.getElementById('cartDrawerModal');
            if (source !== 'cart_render' && source !== 'wish_render' && typeof window.renderCart === 'function') {
                if (cartItems.length > 0 || (cartBackdrop && cartBackdrop.classList.contains('active'))) {
                    window.renderCart();
                }
            }
            var wishBackdrop = document.getElementById('wishlistDrawerModal');
            if (source !== 'wish_render' && source !== 'cart_render' && typeof window.renderWishlist === 'function') {
                if (wishItems.length > 0 || (wishBackdrop && wishBackdrop.classList.contains('active'))) {
                    window.renderWishlist();
                }
            }
            if (source !== 'cart_page' && typeof window.renderCartPage === 'function') {
                window.renderCartPage();
            }
            if (source !== 'wish_page' && typeof window.renderWishlistPage === 'function') {
                window.renderWishlistPage();
            }
            if (source !== 'checkout_render' && typeof window.renderCheckoutItems === 'function') {
                var coBackdrop = document.getElementById('checkoutBackdrop');
                if (
                    coBackdrop &&
                    (coBackdrop.classList.contains('active') || window.location.pathname.indexOf('checkout') !== -1)
                ) {
                    window.renderCheckoutItems();
                }
            }

            if (source !== 'event' && source !== 'cart_render' && source !== 'wish_render') {
                window.dispatchEvent(
                    new CustomEvent('dt:cart-updated', { detail: { items: cartItems, count: cartQty } })
                );
                window.dispatchEvent(
                    new CustomEvent('dt:wishlist-updated', { detail: { items: wishItems, count: wishQty } })
                );
            }
        } catch (e) {
            console.debug('dtSyncBadges failed', e);
        } finally {
            _isSyncingBadges = false;
        }
    }

    function mapServerCartItem(srv) {
        var isFullSetSrv = String(srv.lot_type || srv.selling_type || '').toLowerCase() === 'full_set';
        var srvPrice =
            isFullSetSrv && Number(srv.set_price) > 0
                ? Number(srv.set_price)
                : Number(srv.unit_price || srv.price || 0);
        return {
            id: parseInt(srv.product_id || srv.id, 10),
            product_id: parseInt(srv.product_id || srv.id, 10),
            variant_id: srv.variant_id ? parseInt(srv.variant_id, 10) : null,
            product_type: srv.product_type || 'single_piece',
            selling_type: srv.selling_type || 'single_piece',
            sku: srv.sku || '',
            name: srv.name || srv.title || 'Ethnic Wear',
            price: srvPrice,
            old_price: srv.old_price ? Number(srv.old_price) : null,
            image: srv.image || '/assets/images/no-image.svg',
            size: srv.size || '',
            color: srv.color || '',
            qty: Math.max(1, parseInt(srv.qty || srv.quantity || 1, 10) || 1),
            mcq: Math.max(1, parseInt(srv.mcq || 1, 10) || 1),
            full_set_pieces: isFullSetSrv ? Math.max(1, Number(srv.full_set_pieces || 1)) : 1,
        };
    }

    var ROLE_SIG_KEY = 'dt_cart_role_sig';
    var _reconcilingRole = false;

    function getActiveCartRole() {
        var authObj = window.DT_LOGGED_USER || window.DT_AUTH_USER || window.DT_CURRENT_USER || window.b2bUser || null;
        if (!authObj) {
            try {
                var storedAuth = JSON.parse(localStorage.getItem('dtbrands_user') || 'null');
                if (storedAuth && typeof storedAuth === 'object') authObj = storedAuth;
            } catch (e) {}
        }
        var r = String(
            window.DT_USER_ROLE ||
                window.currentUserRole ||
                (window.isWholesaleUser ? 'wholesale' : '') ||
                (authObj && (authObj.type || authObj.role)) ||
                ''
        )
            .toLowerCase()
            .trim();
        if (!r && window.location) {
            if (/\/wholesale/i.test(window.location.pathname)) r = 'wholesale';
            else if (/\/retailer/i.test(window.location.pathname)) r = 'retailer';
            else if (/\/reseller/i.test(window.location.pathname)) r = 'reseller';
        }
        if (r === 'wholesaler') r = 'wholesale';
        if (r === 'retail') r = 'customer';
        if (!r) r = 'guest';
        if (window.isWholesaleUser && r === 'guest') r = 'wholesale';
        return r;
    }

    function computeLiveMcqForRole(prod, role) {
        if (!prod || role !== 'wholesale') return 1;
        var pVars = Array.isArray(prod.variants)
            ? prod.variants.filter(function (v) {
                  return v && String(v.status || 'active').toLowerCase().trim() === 'active';
              })
            : [];
        if (pVars.length > 0) {
            var sumRatio = pVars.reduce(function (s, v) {
                return s + Math.max(1, parseInt(v.mcq_ratio || 1, 10) || 1);
            }, 0);
            if (sumRatio > 0) return sumRatio;
        }
        return Math.max(1, parseInt(prod.wholesaler_mcq || prod.moq_single || prod.moq || 1, 10) || 1);
    }

    function applyRoleRulesToCart(items, prodMap, role) {
        var isTrade = role === 'admin' || role === 'wholesale' || role === 'retailer';
        var changed = false;
        var removedCount = 0;
        var next = [];

        (items || []).forEach(function (it) {
            if (!it || typeof it !== 'object') return;
            var pid = parseInt(it.product_id || it.id, 10);
            if (!pid) return;
            var prod = prodMap[pid];
            if (!prod) {
                next.push(it);
                return;
            }
            var isFullSet = String(prod.selling_type || it.selling_type || 'single_piece') === 'full_set';
            if (isFullSet && (!isTrade || prod.is_purchasable === false)) {
                changed = true;
                removedCount++;
                return;
            }
            var activeVars = Array.isArray(prod.variants)
                ? prod.variants.filter(function (v) {
                      return v && String(v.status || 'active').toLowerCase().trim() === 'active';
                  })
                : [];
            var unitPrice = Number(prod.effective_price ?? prod.price ?? 0);
            if (unitPrice <= 0) unitPrice = parsePriceNum(it.per_piece_price || it.price || 0);

            if (isFullSet) {
                var fsPieces = Math.max(
                    1,
                    parseInt(prod.full_set_pieces || prod.moq_full_set || activeVars.length || it.full_set_pieces || 1, 10) || 1
                );
                var setPrice = Math.round(unitPrice * fsPieces * 100) / 100;
                if (Math.abs(parsePriceNum(it.price) - setPrice) > 0.01 || it.full_set_pieces !== fsPieces) {
                    it.price = setPrice;
                    it.per_piece_price = unitPrice;
                    it.full_set_pieces = fsPieces;
                    it.selling_type = 'full_set';
                    it.product_type = 'full_set';
                    it.mcq = 1;
                    it.variant_id = null;
                    changed = true;
                }
                next.push(it);
                return;
            }

            if (role === 'wholesale') {
                var liveMcq = computeLiveMcqForRole(prod, role);
                var curQty = Math.max(1, parseInt(it.qty || it.quantity || 1, 10) || 1);
                var targetQty = curQty < liveMcq || curQty % liveMcq !== 0 ? Math.max(liveMcq, Math.ceil(curQty / liveMcq) * liveMcq) : curQty;
                var uniqCols = [];
                var uniqSzs = [];
                activeVars.forEach(function (v) {
                    var c = String(v.color_name || v.color || '').trim();
                    var s = String(v.size_name || v.size || '').trim();
                    if (c && uniqCols.indexOf(c) === -1) uniqCols.push(c);
                    if (s && uniqSzs.indexOf(s) === -1) uniqSzs.push(s);
                });
                var cCount = uniqCols.length || (Array.isArray(prod.colors) ? prod.colors.length : 0);
                var sCount = uniqSzs.length || (Array.isArray(prod.sizes) ? prod.sizes.length : 0);
                var targetColor = cCount > 0 ? 'All Colors (' + cCount + ')' : 'All Colors';
                var targetSize = sCount > 0 ? 'All Sizes (' + sCount + ')' : '';
                if (
                    Math.abs(parsePriceNum(it.price) - unitPrice) > 0.01 ||
                    curQty !== targetQty ||
                    Number(it.mcq || 1) !== liveMcq ||
                    it.variant_id != null ||
                    String(it.color || '') !== targetColor
                ) {
                    it.price = unitPrice;
                    it.per_piece_price = unitPrice;
                    it.qty = targetQty;
                    it.quantity = targetQty;
                    it.mcq = liveMcq;
                    it.variant_id = null;
                    it.color = targetColor;
                    it.size = targetSize;
                    it.is_wholesale_lot = true;
                    it.selling_type = 'single_piece';
                    it.product_type = 'single_piece';
                    if (prod.primary_image || prod.image) it.image = prod.primary_image || prod.image;
                    changed = true;
                }
                next.push(it);
                return;
            }

            // Guest / Customer / Reseller / Retailer single-piece rules
            var wasAssorted = /^All (?:Configured )?Color/i.test(String(it.color || '')) || it.is_wholesale_lot === true;
            var oldMcq = Number(it.mcq || 1);
            if (Math.abs(parsePriceNum(it.price) - unitPrice) > 0.01 || oldMcq !== 1 || wasAssorted) {
                it.price = unitPrice;
                it.per_piece_price = unitPrice;
                it.mcq = 1;
                delete it.is_wholesale_lot;
                if (wasAssorted) {
                    var pickV =
                        activeVars.find(function (v) {
                            return Number(v.stock_qty || 0) > 0;
                        }) || activeVars[0];
                    if (pickV) {
                        it.variant_id = pickV.id || pickV.variant_id || null;
                        it.color = String(pickV.color_name || pickV.color || '');
                        it.size = String(pickV.size_name || pickV.size || '');
                        if (pickV.image) it.image = pickV.image;
                    } else {
                        it.color = (Array.isArray(prod.colors) && prod.colors[0]) || '';
                        it.size = '';
                    }
                    // When stepping down from wholesale MCQ lot to retail/customer, clamp qty to sane default 1 if it was auto-bumped
                    if (oldMcq > 1 && Number(it.qty || 1) === oldMcq) it.qty = 1;
                }
                changed = true;
            }
            next.push(it);
        });
        return { items: next, changed: changed, removedCount: removedCount };
    }

    function reconcileCartForActiveRole(opts) {
        opts = opts || {};
        if (_reconcilingRole) return Promise.resolve(false);
        var items = readJsonList(CART_KEY);
        var role = getActiveCartRole();
        var prevRole = '';
        try {
            prevRole = localStorage.getItem(ROLE_SIG_KEY) || '';
        } catch (e) {}
        if (items.length === 0) {
            try {
                localStorage.setItem(ROLE_SIG_KEY, role);
            } catch (e) {}
            return Promise.resolve(false);
        }
        _reconcilingRole = true;
        var catalog = (window.allProducts || window.shopProductsData || window.catalogProducts || []);
        var prodMap = {};
        catalog.forEach(function (p) {
            if (p && (p.id || p.product_id)) prodMap[parseInt(p.id || p.product_id, 10)] = p;
        });
        var missingIds = [];
        items.forEach(function (it) {
            var pid = parseInt(it.product_id || it.id, 10);
            if (pid > 0 && (!prodMap[pid] || !Array.isArray(prodMap[pid].variants)) && missingIds.indexOf(pid) === -1) {
                missingIds.push(pid);
            }
        });
        var fetchP = missingIds.length
            ? Promise.all(
                  missingIds.map(function (pid) {
                      return fetch('/api/products.php?id=' + encodeURIComponent(pid), {
                          credentials: 'same-origin',
                          cache: 'no-store',
                      })
                          .then(function (r) {
                              if (!r.ok) return null;
                              return r.json().catch(function () {
                                  return null;
                              });
                          })
                          .then(function (res) {
                              if (res && res.success && res.product) prodMap[pid] = res.product;
                          })
                          .catch(function () {});
                  })
              )
            : Promise.resolve();

        return fetchP
            .then(function () {
                var result = applyRoleRulesToCart(items, prodMap, role);
                try {
                    localStorage.setItem(ROLE_SIG_KEY, role);
                } catch (e) {}
                if (result.changed || opts.forceServerSync) {
                    writeJsonList(CART_KEY, result.items);
                    dtSyncBadges('role_reconcile');
                    if (typeof window.renderCart === 'function') window.renderCart();
                    if (typeof window.renderCartPage === 'function') window.renderCartPage();
                    if (typeof window.renderCheckoutItems === 'function') window.renderCheckoutItems();
                    if (result.changed) {
                        var rLabel =
                            role === 'wholesale'
                                ? 'Wholesale MCQ & price'
                                : role === 'retailer'
                                  ? 'Retailer price'
                                  : role === 'reseller'
                                    ? 'Reseller price'
                                    : role === 'customer'
                                      ? 'Customer price'
                                      : 'Guest price';
                        dtToast('Cart updated: ' + rLabel + (result.removedCount ? ' (Full Set removed)' : ''), 'info');
                        if (opts.skipServerSync !== true) {
                            syncCartWithServer(result.items);
                        }
                    }
                } else if (prevRole && prevRole !== role && opts.skipServerSync !== true) {
                    syncCartWithServer(result.items);
                }
                return result.changed;
            })
            .finally(function () {
                _reconcilingRole = false;
            });
    }
    window.dtReconcileCartForActiveRole = reconcileCartForActiveRole;

    var _dtCartSyncAbort = null;
    var _dtCartSyncSeq = 0;

    function syncCartWithServer(cartItems) {
        clearTimeout(_cartSyncTimer);
        _cartSyncTimer = setTimeout(function () {
            var csrfTok = getCsrfToken();
            var payloadItems = (cartItems || [])
                .map(function (x) {
                    var isFsPay = x.selling_type === 'full_set' || x.product_type === 'full_set';
                    var fsPcsPay = isFsPay ? Math.max(1, parseInt(x.full_set_pieces || 1, 10) || 1) : 1;
                    var perPcPay = parsePriceNum(x.per_piece_price || 0);
                    if (perPcPay <= 0) {
                        perPcPay = isFsPay && fsPcsPay > 1 ? parsePriceNum(x.price) / fsPcsPay : parsePriceNum(x.price);
                    }
                    return {
                        id: parseInt(x.product_id || x.id, 10),
                        variant_id: x.variant_id ? parseInt(x.variant_id, 10) : null,
                        qty: parseInt(x.qty || x.quantity, 10) || 1,
                        size: x.size || '',
                        color: x.color || '',
                        quoted_unit_price: Math.round(perPcPay * 100) / 100,
                        lot_type: isFsPay ? 'full_set' : 'single',
                    };
                })
                .filter(function (x) {
                    return x.id > 0;
                });

            var idInfo = getDraftIdentity();
            var cartOpId = 'cart:' + idInfo.partition;
            if (navigator.onLine === false) {
                saveDraftOp({
                    op_id: cartOpId,
                    op_type: 'cart_snapshot',
                    partition: idInfo.partition,
                    items: payloadItems,
                    ts: Date.now(),
                });
                dtToast('Saved on this device · Sync pending', 'info');
                return;
            }
            if (_dtCartSyncAbort) {
                try { _dtCartSyncAbort.abort(); } catch (_ab) {}
            }
            _dtCartSyncAbort = typeof AbortController === 'function' ? new AbortController() : null;
            var mySyncSeq = ++_dtCartSyncSeq;
            fetch('/api/cart.php', {
                method: 'POST',
                credentials: 'same-origin',
                signal: _dtCartSyncAbort ? _dtCartSyncAbort.signal : undefined,
                headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfTok },
                body: JSON.stringify({ action: 'sync', items: payloadItems, csrf_token: csrfTok }),
            })
                .then(function (r) {
                    if (r.status === 401 || r.status === 403) {
                        return r.json().catch(function () { return { success: false, auth_error: true, status: r.status }; }).then(function (d) {
                            return Object.assign({}, d || {}, { auth_error: true, status: r.status });
                        });
                    }
                    if (!r.ok) {
                        return r.json().catch(function () { return null; }).then(function (d) {
                            return { success: false, http_error: true, status: r.status, message: (d && (d.message || d.error)) || ('Server error (' + r.status + ')') };
                        });
                    }
                    return r.json().catch(function () { return null; });
                })
                .then(function (res) {
                    if (mySyncSeq !== _dtCartSyncSeq) return;
                    if (!res || typeof res !== 'object') return;
                    if (res.auth_error) {
                        dtToast('Session expired — please sign in again to sync your bag.', 'error');
                        return;
                    }
                    if (res.http_error) {
                        saveDraftOp({
                            op_id: cartOpId,
                            op_type: 'cart_snapshot',
                            partition: idInfo.partition,
                            items: payloadItems,
                            ts: Date.now(),
                        });
                        dtToast('Saved on this device · Sync pending', 'info');
                        return;
                    }
                    window.DT_CART_SERVER_VALIDATION = res;
                    var conflicts = [];
                    if (res.success) {
                        removeDraftOp(cartOpId);
                    }
                    if (payloadItems.length === 0) {
                        return;
                    }
                    if (res.success && Array.isArray(res.items) && res.items.length > 0) {
                        var current = readJsonList(CART_KEY);
                        var changed = false;
                        res.items.forEach(function (srv) {
                            var isFullSetSrv =
                                String(srv.lot_type || srv.selling_type || '').toLowerCase() === 'full_set';
                            var srvPid = parseInt(srv.product_id || srv.id, 10);
                            var match = current.find(function (loc) {
                                var locPid = parseInt(loc.product_id || loc.id, 10);
                                if (locPid !== srvPid) return false;
                                var isFullSetLoc =
                                    String(loc.selling_type || loc.product_type || '').toLowerCase() === 'full_set';
                                if (isFullSetSrv || isFullSetLoc) {
                                    return isFullSetSrv && isFullSetLoc;
                                }
                                if (srv.variant_id && loc.variant_id) {
                                    return parseInt(loc.variant_id, 10) === parseInt(srv.variant_id, 10);
                                }
                                return (
                                    String(loc.size || '') === String(srv.size || '') &&
                                    String(loc.color || '') === String(srv.color || '')
                                );
                            });
                            if (!match) {
                                // Wave 66: Server may have converted a single guest color into a Wholesale assorted lot
                                match = current.find(function (loc) {
                                    return parseInt(loc.product_id || loc.id, 10) === srvPid;
                                });
                            }
                            if (!match) return;
                            var syncedPrice =
                                isFullSetSrv && Number(srv.set_price) > 0
                                    ? Number(srv.set_price)
                                    : Number(srv.unit_price || 0);
                            if (syncedPrice > 0 && Math.abs(Number(match.price || 0) - syncedPrice) > 0.01) {
                                conflicts.push({ type: 'price', id: srvPid, from: Number(match.price || 0), to: syncedPrice, name: match.name || ('Product #' + srvPid) });
                                match.price = syncedPrice;
                                changed = true;
                            }
                            if (Number(srv.unit_price) > 0 && Math.abs(Number(match.per_piece_price || 0) - Number(srv.unit_price)) > 0.01) {
                                match.per_piece_price = Number(srv.unit_price);
                                changed = true;
                            }
                            if (Number(srv.qty) > 0 && Number(match.qty || 1) !== Number(srv.qty)) {
                                conflicts.push({ type: 'qty', id: srvPid, from: Number(match.qty || 1), to: Number(srv.qty), name: match.name || ('Product #' + srvPid) });
                                match.qty = Number(srv.qty);
                                match.quantity = Number(srv.qty);
                                changed = true;
                            }
                            if (srv.color !== undefined && String(match.color || '') !== String(srv.color || '')) {
                                match.color = String(srv.color || '');
                                changed = true;
                            }
                            if (srv.size !== undefined && String(match.size || '') !== String(srv.size || '')) {
                                match.size = String(srv.size || '');
                                changed = true;
                            }
                            var srvVid = srv.variant_id ? parseInt(srv.variant_id, 10) : null;
                            if ((match.variant_id ? parseInt(match.variant_id, 10) : null) !== srvVid) {
                                match.variant_id = srvVid;
                                changed = true;
                            }
                            if (isFullSetSrv && Number(srv.full_set_pieces) > 0) {
                                var fsPieces = Number(srv.full_set_pieces);
                                if (Number(match.full_set_pieces || 0) !== fsPieces) {
                                    match.full_set_pieces = fsPieces;
                                    changed = true;
                                }
                            }
                            if (!isFullSetSrv && Number(srv.mcq || 1) >= 1 && Number(match.mcq || 1) !== Number(srv.mcq || 1)) {
                                match.mcq = Number(srv.mcq || 1);
                                changed = true;
                            }
                            if (Array.isArray(srv.assortment_components) && srv.assortment_components.length > 0) {
                                match.assortment_components = srv.assortment_components;
                                changed = true;
                            }
                        });
                        if (conflicts.length > 0) {
                            window.dtCartConflicts = conflicts;
                            dtToast('Bag updated — please review changed price or quantity before checkout.', 'info');
                        }
                        if (changed) {
                            writeJsonList(CART_KEY, current);
                            dtSyncBadges();
                            if (typeof window.renderCart === 'function') window.renderCart();
                            if (typeof window.renderCartPage === 'function') window.renderCartPage();
                            if (typeof window.renderCheckoutItems === 'function') window.renderCheckoutItems();
                        }
                    } else if (res.success === false) {
                        // Server rejected un-reconciled Guest cart (e.g. Wholesale MCQ mismatch) -> surface conflict & reconcile
                        window.dtCartConflicts = [{ type: 'server', message: res.message || 'Please review your bag.' }];
                        reconcileCartForActiveRole({ skipServerSync: true });
                    }
                })
                .catch(function (err) {
                    if (err && err.name === 'AbortError') return;
                    // Network error: persist draft for safe reconnect reconciliation (never simulate server confirmation)
                    saveDraftOp({
                        op_id: cartOpId,
                        op_type: 'cart_snapshot',
                        partition: idInfo.partition,
                        items: payloadItems,
                        ts: Date.now(),
                    });
                    dtToast('Saved on this device · Sync pending', 'info');
                });
        }, 120);
    }

    var _dtProductOpChains = Object.create(null);
    function enqueueProductOp(pid, taskFn) {
        var key = String(parseInt(pid || 0, 10) || 0);
        var prev = _dtProductOpChains[key] || Promise.resolve();
        var next = prev.then(taskFn, taskFn);
        _dtProductOpChains[key] = next.finally(function () {
            if (_dtProductOpChains[key] === next) delete _dtProductOpChains[key];
        });
        return next;
    }

    function syncWishlistWithServer(action, productId, variantId) {
        var pid = parseInt(productId, 10);
        var isProductOnly = typeof window !== 'undefined' && window.DT_WISHLIST_SCOPE === 'product';
        var vid = !isProductOnly && variantId ? parseInt(variantId, 10) : null;
        var explicitAct = action === 'remove' ? 'remove' : 'add';
        var idInfo = getDraftIdentity();
        var opId = isProductOnly
            ? 'wish:' + idInfo.partition + ':' + pid
            : 'wish:' + idInfo.partition + ':' + pid + ':' + (vid || 0);
        if (navigator.onLine === false) {
            saveDraftOp({
                op_id: opId,
                op_type: 'wishlist',
                intent: explicitAct,
                partition: idInfo.partition,
                product_id: pid,
                variant_id: vid,
                ts: Date.now(),
            });
            dtToast('Saved on this device · Sync pending', 'info');
            return Promise.resolve({ offline: true });
        }
        return enqueueProductOp(pid, function () {
            var csrfTok = getCsrfToken();
            return fetch('/api/wishlist.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfTok },
            body: JSON.stringify({
                action: explicitAct,
                product_id: pid,
                variant_id: vid,
                csrf_token: csrfTok,
            }),
        })
            .then(function (r) {
                return r.json().catch(function () { return null; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
            })
            .then(function (resp) {
                var res = resp && resp.data;
                if (resp && resp.ok && res && res.success) {
                    removeDraftOp(opId);
                    if (Array.isArray(res.items) && window.DT_CURRENT_USER && window.DT_CURRENT_USER.id) {
                        var mapped = res.items.map(normalizeWishItem);
                        writeJsonList(WISH_KEY, mapped);
                        dtSyncBadges('event');
                    }
                } else if (resp && (resp.status === 401 || resp.status === 403)) {
                    dtToast('Session expired — please sign in to sync wishlist.', 'error');
                } else if (resp && !resp.ok) {
                    saveDraftOp({
                        op_id: opId,
                        op_type: 'wishlist',
                        intent: explicitAct,
                        partition: idInfo.partition,
                        product_id: pid,
                        variant_id: vid,
                        ts: Date.now(),
                    });
                    dtToast('Saved on this device · Sync pending', 'info');
                }
                return res;
            })
            .catch(function () {
                saveDraftOp({
                    op_id: opId,
                    op_type: 'wishlist',
                    intent: explicitAct,
                    partition: idInfo.partition,
                    product_id: pid,
                    variant_id: vid,
                    ts: Date.now(),
                });
                dtToast('Saved on this device · Sync pending', 'info');
                return { offline: true };
            });
        });
    }

    // Reconcile pending offline draft ops safely via pure V2 decision engine (deduped across tabs, server-revalidated, zero blind overwrite)
    window.dtReconcilePendingDrafts = function () {
        if (_dtDraftReconciling || navigator.onLine === false) return Promise.resolve();
        try {
            var leaseRaw = Number(localStorage.getItem(LEASE_KEY) || 0);
            if (leaseRaw && Date.now() - leaseRaw < 8000) return Promise.resolve();
            localStorage.setItem(LEASE_KEY, String(Date.now()));
        } catch {}
        _dtDraftReconciling = true;
        var idInfo = getDraftIdentity();
        return loadAllDraftOps()
            .then(async function (ops) {
                var mine = (ops || []).filter(function (o) { return o && o.partition === idInfo.partition; });
                if (!mine.length) return;
                // 1. Read authoritative live server state FIRST before deciding any write
                var cartStateOk = false;
                var wishStateOk = !(window.DT_CURRENT_USER && window.DT_CURRENT_USER.id);
                var liveCartItems = [];
                var liveWishIds = [];
                try {
                    var cv = await fetch('/api/cart.php?action=view', { credentials: 'same-origin', cache: 'no-store' })
                        .then(function (r) { return r.ok ? r.json().catch(function () { return null; }) : null; });
                    if (cv && Array.isArray(cv.items)) {
                        liveCartItems = cv.items;
                        cartStateOk = true;
                    }
                } catch {}
                if (window.DT_CURRENT_USER && window.DT_CURRENT_USER.id) {
                    try {
                        var wv = await fetch('/api/wishlist.php?action=view', { credentials: 'same-origin', cache: 'no-store' })
                            .then(function (r) { return r.ok ? r.json().catch(function () { return null; }) : null; });
                        if (wv && Array.isArray(wv.items)) {
                            liveWishIds = wv.items.map(function (x) { return parseInt(x.product_id || x.id, 10); });
                            wishStateOk = true;
                        }
                    } catch {}
                }
                var eligibleOps = mine.filter(function (o) {
                    if (!o) return false;
                    if ((o.op_type === 'cart_line' || o.op_type === 'cart_snapshot') && !cartStateOk) return false;
                    if (o.op_type === 'wishlist' && !wishStateOk) return false;
                    return true;
                });
                if (!eligibleOps.length) return;
                // 2. Run pure reconciliation engine on all pending ops (isolating other owners & blocking sensitive ops)
                var plan = dtReconcileBatch(eligibleOps, { cartItems: liveCartItems, wishlistIds: liveWishIds }, { partition: idInfo.partition, ownerId: idInfo.uid });
                plan.clearedOpIds.forEach(function (oid) { removeDraftOp(oid); });
                if (plan.conflicts.length > 0) {
                    window.dtCartConflicts = plan.conflicts;
                    dtToast('Review required: ' + plan.conflicts.length + ' bag item' + (plan.conflicts.length === 1 ? '' : 's') + ' changed on another device.', 'info');
                }
                // 3. Apply safe wishlist ops with explicit add/remove intent (never toggles!)
                for (var i = 0; i < plan.writes.length; i++) {
                    var w = plan.writes[i];
                    if (w.op_type === 'wishlist') {
                        var origW = mine.find(function (o) { return o && o.op_id === w.op_id; });
                        if (origW) await syncWishlistWithServer(w.intent, origW.product_id, origW.variant_id);
                    }
                }
                // 4. Apply safe per-line cart writes with server-side expected_qty concurrency guard (never overwrite concurrent remote changes!)
                var csrfTokRec = getCsrfToken();
                for (var j = 0; j < plan.writes.length; j++) {
                    var cw = plan.writes[j];
                    if (cw.op_type !== 'cart_line') continue;
                    var origC = mine.find(function (o) { return o && o.op_id === cw.op_id; });
                    if (!origC) continue;
                    try {
                        var isRm = cw.action === 'write_remove';
                        var cPayload = isRm
                            ? {
                                  action: 'remove',
                                  product_id: origC.product_id,
                                  variant_id: origC.variant_id || null,
                                  color: origC.color || '',
                                  size: origC.size || '',
                                  lot_type: origC.lot_type || 'single',
                                  csrf_token: csrfTokRec,
                              }
                            : {
                                  action: 'update',
                                  product_id: origC.product_id,
                                  variant_id: origC.variant_id || null,
                                  color: origC.color || '',
                                  size: origC.size || '',
                                  lot_type: origC.lot_type || 'single',
                                  qty: cw.targetQty,
                                  expected_qty: cw.expectedBaseQty,
                                  csrf_token: csrfTokRec,
                              };
                        var cResp = await fetch('/api/cart.php', {
                            method: 'POST',
                            credentials: 'same-origin',
                            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfTokRec },
                            body: JSON.stringify(cPayload),
                        });
                        if (cResp.status === 409) {
                            var cData = await cResp.json().catch(function () { return {}; });
                            plan.conflicts.push({
                                action: 'conflict_review',
                                reason: 'server_expected_qty_mismatch',
                                line_key: cw.line_key,
                                op_id: cw.op_id,
                                preserveRemote: true,
                                localQty: cw.targetQty,
                                remoteQty: Number(cData.current_qty || 0),
                            });
                        } else if (cResp.ok) {
                            removeDraftOp(cw.op_id);
                        }
                    } catch {
                        /* Keep draft pending for next retry */
                    }
                }
                if (plan.conflicts.length > 0) {
                    window.dtCartConflicts = plan.conflicts;
                    renderCartConflictBanner();
                }
                var hasLegacySnap = mine.some(function (o) { return o.op_type === 'cart_snapshot'; });
                if (plan.conflicts.length === 0 && hasLegacySnap) {
                    syncCartWithServer(readJsonList(CART_KEY));
                }
                return plan;
            })
            .finally(function () {
                _dtDraftReconciling = false;
                try { localStorage.removeItem(LEASE_KEY); } catch {}
            });
    };

    function renderCartConflictBanner() {
        if (typeof document === 'undefined' || !document.body) return;
        var existing = document.getElementById('dtCartConflictBar');
        var list = Array.isArray(window.dtCartConflicts) ? window.dtCartConflicts : [];
        if (!list.length) {
            if (existing) existing.remove();
            return;
        }
        var c = list[0];
        if (!existing) {
            existing = document.createElement('div');
            existing.id = 'dtCartConflictBar';
            existing.setAttribute('role', 'alertdialog');
            existing.setAttribute('aria-label', 'Bag review required');
            existing.style.cssText =
                'position:fixed;left:12px;right:12px;bottom:calc(112px + env(safe-area-inset-bottom,0px));z-index:99986;' +
                'max-width:440px;margin:0 auto;padding:10px 12px;border-radius:14px;' +
                'background:rgba(20,17,14,0.97);border:1px solid rgba(255,219,124,0.62);color:#FAF5E8;' +
                'font-size:12px;line-height:1.35;box-shadow:0 12px 28px rgba(0,0,0,0.42);';
            document.body.appendChild(existing);
        }
        existing.innerHTML = '';
        var msg = document.createElement('div');
        msg.style.cssText = 'font-weight:700;margin-bottom:8px;color:#FFDB7C;';
        if (c.reason === 'full_set_component_unavailable') {
            msg.textContent = 'Full Set needs review: ' + (c.unavailableComponents || []).join(', ') + ' unavailable. Assortment kept intact.';
        } else {
            var pTxt = c.priceChanged && c.oldPrice && c.newPrice ? ' · Price: ₹' + c.oldPrice + ' → ₹' + c.newPrice : '';
            msg.textContent = 'Bag changed on another device — Server: ' + (c.remoteQty != null ? c.remoteQty : '-') + ' · Yours: ' + (c.localQty != null ? c.localQty : '-') + pTxt;
        }
        var row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;';
        var makeBtn = function (label, primary, onClick) {
            var b = document.createElement('button');
            b.type = 'button';
            b.textContent = label;
            b.style.cssText = primary
                ? 'border:none;border-radius:999px;padding:5px 12px;min-height:32px;background:#FFDB7C;color:#14110E;font-weight:800;font-size:11.5px;cursor:pointer;'
                : 'border:1px solid rgba(216,230,255,0.4);border-radius:999px;padding:5px 12px;min-height:32px;background:transparent;color:#D8E6FF;font-weight:700;font-size:11.5px;cursor:pointer;';
            b.onclick = onClick;
            return b;
        };
        row.appendChild(makeBtn('Keep Server', true, function () { window.dtResolveCartConflict(c.line_key, 'keep_remote'); }));
        if (c.reason !== 'full_set_component_unavailable') {
            row.appendChild(makeBtn('Use Mine', false, function () { window.dtResolveCartConflict(c.line_key, 'apply_local'); }));
        }
        row.appendChild(makeBtn('Retry', false, function () { if (typeof window.dtReconcilePendingDrafts === 'function') window.dtReconcilePendingDrafts(); }));
        row.appendChild(makeBtn('Dismiss', false, function () { window.dtResolveCartConflict(c.line_key, 'keep_remote'); }));
        existing.appendChild(msg);
        existing.appendChild(row);
    }
    window.dtRenderCartConflictBanner = renderCartConflictBanner;

    window.dtResolveCartConflict = function (lineKey, choice) {
        var conflicts = Array.isArray(window.dtCartConflicts) ? window.dtCartConflicts : [];
        var hit = conflicts.find(function (c) { return c && c.line_key === lineKey; });
        if (!hit) return false;
        window.dtCartConflicts = conflicts.filter(function (c) { return c && c.line_key !== lineKey; });
        if (choice === 'keep_remote' && hit.op_id) {
            removeDraftOp(hit.op_id);
        } else if (choice === 'apply_local') {
            // Keep draft op until syncCartWithServer receives server ack
            syncCartWithServer(readJsonList(CART_KEY));
        }
        renderCartConflictBanner();
        dtSyncBadges('conflict_resolved');
        return true;
    };

    function normalizeWishItem(p, fallbackId) {
        var id = parseInt((p && (p.product_id || p.id)) || fallbackId, 10);
        return {
            id: id,
            product_id: id,
            name: (p && (p.name || p.title)) || 'Product #' + id,
            price: parsePriceNum(
                (p &&
                    (p.price ||
                        p.effective_price ||
                        p.effective_customer_price ||
                        p.selling_price ||
                        p.retail_price)) ||
                    0
            ),
            old_price: parsePriceNum((p && (p.old_price || p.base_price || p.mrp)) || 0),
            image:
                (p && (p.image || p.img || p.thumbnail || (Array.isArray(p.images) && p.images[0]))) ||
                '/assets/images/no-image.svg',
            category: (p && p.category) || '',
            fabric: (p && p.fabric) || '',
            color: (p && (p.color || (Array.isArray(p.colors) && p.colors[0]))) || '',
            in_stock: p && typeof p.in_stock === 'boolean' ? p.in_stock : undefined,
        };
    }

    // ── Normalize flexible Add-To-Cart arguments across every caller ────────
    function normalizeAddArgs(productIdOrObj, arg2, arg3, arg4) {
        var opts = { qty: 1, size: '', color: '', variant_id: null, mcq: 1, openDrawer: true };
        var p = findProduct(productIdOrObj);
        if (!p && typeof productIdOrObj !== 'object') {
            p = {
                id: parseInt(productIdOrObj, 10),
                name: 'Product #' + productIdOrObj,
                price: 0,
                image: '/assets/images/no-image.svg',
            };
        }
        if (typeof productIdOrObj === 'object' && productIdOrObj !== null) {
            p = Object.assign({}, findProduct(productIdOrObj.id || productIdOrObj.product_id) || {}, productIdOrObj);
            if (p.qty) opts.qty = parseInt(p.qty, 10) || 1;
            if (p.size) opts.size = Array.isArray(p.size) ? p.size[0] || '' : String(p.size);
            if (p.color) opts.color = String(p.color);
            if (p.variant_id) opts.variant_id = parseInt(p.variant_id, 10);
            if (p.mcq) opts.mcq = Math.max(1, parseInt(p.mcq, 10) || 1);
        }

        if (typeof arg2 === 'object' && arg2 !== null) {
            if (arg2.qty || arg2.quantity) opts.qty = parseInt(arg2.qty || arg2.quantity, 10) || opts.qty;
            if (arg2.size !== undefined) opts.size = String(arg2.size || '');
            if (arg2.color !== undefined) opts.color = String(arg2.color || '');
            if (arg2.variant_id) opts.variant_id = parseInt(arg2.variant_id, 10);
            if (arg2.mcq) opts.mcq = Math.max(1, parseInt(arg2.mcq, 10) || 1);
            if (typeof arg2.openDrawer === 'boolean') opts.openDrawer = arg2.openDrawer;
        } else if (typeof arg2 === 'number' || (typeof arg2 === 'string' && /^\d+$/.test(arg2.trim()))) {
            opts.qty = Math.max(1, parseInt(arg2, 10) || 1);
            if (typeof arg3 === 'object' && arg3 !== null) {
                if (arg3.size !== undefined) opts.size = String(arg3.size || '');
                if (arg3.color !== undefined) opts.color = String(arg3.color || '');
                if (arg3.variant_id) opts.variant_id = parseInt(arg3.variant_id, 10);
                if (arg3.mcq) opts.mcq = Math.max(1, parseInt(arg3.mcq, 10) || 1);
                if (typeof arg3.openDrawer === 'boolean') opts.openDrawer = arg3.openDrawer;
            } else {
                if (arg3) opts.size = String(arg3);
                if (arg4) opts.color = String(arg4);
            }
        } else {
            // Legacy Shared/cart.php signature: (product, size, color, qty)
            if (arg2) opts.size = String(arg2);
            if (arg3) opts.color = String(arg3);
            if (arg4 && typeof arg4 === 'object') {
                if (arg4.qty) opts.qty = Math.max(1, parseInt(arg4.qty, 10) || 1);
                if (typeof arg4.openDrawer === 'boolean') opts.openDrawer = arg4.openDrawer;
            } else if (arg4) {
                opts.qty = Math.max(1, parseInt(arg4, 10) || 1);
            }
        }

        // Keep caller-supplied size/color only; role-aware defaults are resolved inside dtAddToCart
        // so full_set and wholesale MCQ assortment lots are never overwritten with colors[0]/sizes[0].
        return { p: p, opts: opts };
    }

    // ── GLOBAL: dtAddToCart ─────────────────────────────────────────────────
    window.dtAddToCart = function (productIdOrObj, arg2, arg3, arg4) {
        var resolved = normalizeAddArgs(productIdOrObj, arg2, arg3, arg4);
        var p = resolved.p;
        var opts = resolved.opts;
        if (!p || !parseInt(p.product_id || p.id, 10)) return false;

        var pProdId = parseInt(p.product_id || p.id, 10);
        var liveCatalog =
            (Array.isArray(window.allProducts) && window.allProducts.length ? window.allProducts : null) ||
            (Array.isArray(window.shopProductsData) ? window.shopProductsData : []);
        var liveRef = liveCatalog.find(function (it) {
            return it && parseInt(it.product_id || it.id, 10) === pProdId;
        });
        if (liveRef) {
            p = Object.assign({}, liveRef, p);
            if (!p.full_set_pieces && liveRef.full_set_pieces) p.full_set_pieces = liveRef.full_set_pieces;
            if (!p.wholesaler_mcq && liveRef.wholesaler_mcq) p.wholesaler_mcq = liveRef.wholesaler_mcq;
            if (!p.selling_type && liveRef.selling_type) p.selling_type = liveRef.selling_type;
            if (!Array.isArray(p.variants) && Array.isArray(liveRef.variants)) p.variants = liveRef.variants;
        }
        var pVariantId = opts.variant_id || (p.variant_id ? parseInt(p.variant_id, 10) : null);
        var pType =
            p.product_type || (p.selling_type === 'full_set' || p.selling_type === 'set' ? 'full_set' : 'single_piece');
        var pSellingType = p.selling_type || (pType === 'full_set' ? 'full_set' : 'single_piece');

        var authUserObj = window.DT_LOGGED_USER || window.DT_AUTH_USER || window.DT_CURRENT_USER || window.b2bUser || null;
        if (!authUserObj) {
            try {
                var storedAuth = JSON.parse(localStorage.getItem('dtbrands_user') || 'null');
                if (storedAuth && typeof storedAuth === 'object') authUserObj = storedAuth;
            } catch (e) {}
        }
        var curRole = String(
            window.DT_USER_ROLE ||
                window.currentUserRole ||
                (window.isWholesaleUser ? 'wholesale' : '') ||
                (authUserObj && (authUserObj.type || authUserObj.role)) ||
                ''
        )
            .toLowerCase()
            .trim();
        if (!curRole && window.location) {
            if (/wholesale/i.test(window.location.pathname)) curRole = 'wholesale';
            else if (/retailer/i.test(window.location.pathname)) curRole = 'retailer';
            else if (/reseller/i.test(window.location.pathname)) curRole = 'reseller';
        }
        if (!curRole) curRole = 'guest';
        if (curRole === 'wholesaler') curRole = 'wholesale';
        if (curRole === 'retail') curRole = 'customer';
        if (window.isWholesaleUser && curRole === 'guest') curRole = 'wholesale';
        var isTradeRole = curRole === 'admin' || curRole === 'wholesale' || curRole === 'retailer';
        if (p.is_purchasable === false || (pSellingType === 'full_set' && !isTradeRole)) {
            dtToast('Full Set catalog lots are exclusively available to verified Retailers and Wholesalers.', 'remove');
            return false;
        }

        // Compute authoritative Full Set pieces & per-piece vs set price
        var fsActiveVars = Array.isArray(p.variants)
            ? p.variants.filter(function (v) {
                  return v && String(v.status || 'active').toLowerCase() === 'active';
              })
            : [];
        var fsPieces =
            pSellingType === 'full_set'
                ? Math.max(
                      1,
                      parseInt(
                          opts.full_set_pieces || p.full_set_pieces || p.moq_full_set || p.full_set_mcq || fsActiveVars.length || 1,
                          10
                      ) || 1
                  )
                : 1;

        var itemMcq =
            pSellingType === 'full_set'
                ? 1
                : Math.max(1, parseInt(opts.mcq || p.wholesaler_mcq || p.mcq || p.moq_single || 1, 10) || 1);
        var isAssortStr = function (c, s) {
            var cs = String(c || '').trim();
            var ss = String(s || '').trim();
            return (!cs || /^All (?:Configured )?Color/i.test(cs)) && (!ss || /^All (?:Configured )?Size/i.test(ss));
        };
        var prodColorsArr = (Array.isArray(p.colors) ? p.colors : p.color ? [p.color] : []).filter(function (c) {
            return String(c || '').trim() !== '';
        });
        var prodSizesArr = (Array.isArray(p.sizes) ? p.sizes : Array.isArray(p.size) ? p.size : p.size ? [p.size] : []).filter(function (s) {
            return String(s || '').trim() !== '';
        });
        var isWholesaleAssort = false;
        if (pSellingType === 'full_set') {
            pVariantId = null;
            opts.size = 'Full Set';
            opts.color = 'All Colors';
            if (opts.qty < 1) opts.qty = 1;
        } else if (curRole === 'wholesale' && !pVariantId) {
            // Wholesale MCQ lots on single-piece products are always assorted across active variants
            var activeColorSet = {};
            var activeSizeSet = {};
            fsActiveVars.forEach(function (v) {
                var cn = String(v.color_name || v.color || '').trim();
                var sn = String(v.size_name || v.size || '').trim();
                if (cn) activeColorSet[cn] = true;
                if (sn) activeSizeSet[sn] = true;
            });
            var actC = Object.keys(activeColorSet).length || prodColorsArr.length;
            var actS = Object.keys(activeSizeSet).length || prodSizesArr.length;
            if (fsActiveVars.length > 0 && itemMcq <= 1) {
                itemMcq = Math.max(
                    1,
                    fsActiveVars.reduce(function (sum, v) {
                        return sum + Math.max(1, parseInt(v.mcq_ratio || 1, 10) || 1);
                    }, 0)
                );
            }
            if (isAssortStr(opts.color, opts.size) || !opts.variant_id) {
                isWholesaleAssort = true;
                opts.color = actC > 0 ? 'All Colors (' + actC + ')' : '';
                opts.size = actS > 0 ? 'All Sizes (' + actS + ')' : '';
            }
            if (opts.qty < itemMcq) {
                opts.qty = itemMcq;
            } else if (itemMcq > 1 && opts.qty % itemMcq !== 0) {
                opts.qty = Math.ceil(opts.qty / itemMcq) * itemMcq;
            }
        } else {
            if (!opts.size) opts.size = prodSizesArr[0] || '';
            if (!opts.color) opts.color = prodColorsArr[0] || '';
        }

        var cartRole = String(curRole || window.currentUserRole || 'guest').toLowerCase();
        var isTradeRole = cartRole === 'wholesaler' || cartRole === 'retailer' || cartRole === 'reseller' || cartRole === 'admin';
        var perPiecePrice = parsePriceNum(
            p.effective_price ??
                p.price ??
                p.effective_customer_price ??
                (isTradeRole ? p.effective_retail_price ?? p.effective_wholesale_price ?? p.effective_reseller_price : null) ??
                p.selling_price ??
                0
        );
        if (perPiecePrice <= 0 && (p.retail_price || p.mrp)) {
            perPiecePrice = Math.max(
                0,
                parsePriceNum(p.retail_price || p.mrp) - parsePriceNum(p.sale_discount || p.sale_price || 0)
            );
        }
        var unitPrice =
            pSellingType === 'full_set' && fsPieces > 1
                ? Math.round(perPiecePrice * fsPieces * 100) / 100
                : perPiecePrice;
        var oldBase = parsePriceNum(p.old_price || p.mrp || 0);
        var storedOld =
            oldBase > 0
                ? pSellingType === 'full_set' && fsPieces > 1
                    ? Math.round(oldBase * fsPieces * 100) / 100
                    : oldBase
                : null;

        var cart = readJsonList(CART_KEY);
        var idx = cart.findIndex(function (x) {
            var xPid = parseInt(x.product_id || x.id, 10);
            if (xPid !== pProdId) return false;
            var xIsFs =
                String(x.selling_type || x.product_type || x.lot_type || '').toLowerCase() === 'full_set';
            if (pSellingType === 'full_set' || xIsFs) {
                return pSellingType === 'full_set' && xIsFs;
            }
            if (isWholesaleAssort) {
                return !x.variant_id && isAssortStr(x.color, x.size);
            }
            if (pVariantId && x.variant_id) {
                return parseInt(x.variant_id, 10) === pVariantId;
            }
            return (
                String(x.size || '') === String(opts.size || '') &&
                String(x.color || '') === String(opts.color || '')
            );
        });

        var baseLineQty = idx >= 0 ? (parseInt(cart[idx].qty || cart[idx].quantity, 10) || 0) : 0;
        if (idx >= 0) {
            cart[idx].qty = (parseInt(cart[idx].qty || cart[idx].quantity, 10) || 1) + opts.qty;
            if (pVariantId && !cart[idx].variant_id) cart[idx].variant_id = pVariantId;
            if (p.sku && !cart[idx].sku) cart[idx].sku = p.sku;
            if (unitPrice > 0) cart[idx].price = unitPrice;
            if (perPiecePrice > 0) cart[idx].per_piece_price = perPiecePrice;
            cart[idx].mcq = itemMcq;
            if (pSellingType === 'full_set') {
                cart[idx].full_set_pieces = fsPieces;
                cart[idx].selling_type = 'full_set';
                cart[idx].product_type = 'full_set';
            }
            if (storedOld) cart[idx].old_price = storedOld;
        } else {
            cart.push({
                id: pProdId,
                product_id: pProdId,
                variant_id: pVariantId,
                product_type: pType,
                selling_type: pSellingType,
                sku: p.sku || '',
                name: p.name || p.title || 'Ethnic Wear',
                price: unitPrice,
                per_piece_price: perPiecePrice,
                old_price: storedOld,
                image:
                    p.image ||
                    p.img ||
                    p.thumbnail ||
                    (Array.isArray(p.images) && p.images[0]) ||
                    '/assets/images/no-image.svg',
                size: opts.size || '',
                color: opts.color || '',
                qty: opts.qty,
                mcq: itemMcq,
                full_set_pieces: fsPieces,
            });
        }

        writeJsonList(CART_KEY, cart);
        dtSyncBadges();
        if (navigator.onLine === false) {
            var lineIdInfo = getDraftIdentity();
            var activeLine = idx >= 0 ? cart[idx] : cart[cart.length - 1];
            var lk = canonicalLineKey(activeLine);
            saveDraftOp({
                op_id: 'line:' + lineIdInfo.partition + ':' + lk,
                op_type: 'cart_line',
                intent: 'set',
                partition: lineIdInfo.partition,
                ownerId: lineIdInfo.uid,
                line_key: lk,
                product_id: pProdId,
                variant_id: pVariantId,
                color: opts.color || '',
                size: opts.size || '',
                lot_type: pSellingType === 'full_set' ? 'full_set' : 'single',
                base_qty: baseLineQty,
                desired_qty: activeLine ? (parseInt(activeLine.qty || 1, 10) || 1) : opts.qty,
                quoted_price: perPiecePrice,
                ts: Date.now(),
            });
            dtToast('Saved on this device · Sync pending', 'info');
        } else {
            syncCartWithServer(cart);
        }

        if (opts.openDrawer !== false) {
            dtToast(
                '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#D4AF37" stroke-width="2.5" style="flex-shrink:0"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg> <span>Added to Bag!</span>',
                'cart'
            );
            if (typeof window.openCartDrawer === 'function') window.openCartDrawer();
        }

        var btn = document.querySelector('.card-add-cart-btn[data-id="' + pProdId + '"]');
        if (btn) {
            btn.classList.add('added');
            btn.style.background = 'linear-gradient(135deg,#15803D 0%,#16A34A 100%)';
            btn.style.borderColor = '#15803D';
            setTimeout(function () {
                btn.style.background = '';
                btn.style.borderColor = '';
                btn.classList.remove('added');
            }, 1400);
        }
        return true;
    };

    // ── GLOBAL: dtBuyNow (Add without flashing cart drawer -> Direct Checkout)
    window.dtBuyNow = function (productIdOrObj, opts) {
        var buyOpts = Object.assign({}, opts || {}, { openDrawer: false });
        var ok = window.dtAddToCart(productIdOrObj, buyOpts);
        if (!ok) return false;

        if (typeof window.closeCartDrawer === 'function') window.closeCartDrawer();
        if (typeof window.closeWishlistDrawer === 'function') window.closeWishlistDrawer();
        if (typeof window.closeQV === 'function') window.closeQV();

        setTimeout(function () {
            if (typeof window.openCheckout === 'function') {
                window.openCheckout();
            } else if (typeof window.openCheckoutModal === 'function') {
                window.openCheckoutModal();
            } else {
                var id =
                    parseInt(
                        typeof productIdOrObj === 'object'
                            ? productIdOrObj.id || productIdOrObj.product_id
                            : productIdOrObj,
                        10
                    ) || '';
                window.location.href = '/checkout.php' + (id ? '?buy_id=' + id + '&qty=' + (buyOpts.qty || 1) : '');
            }
        }, 60);
        return true;
    };

    // ── GLOBAL: dtToggleWishlist ────────────────────────────────────────────
    window.dtToggleWishlist = function (productIdOrObj, opt) {
        var p = findProduct(productIdOrObj);
        var id = parseInt((p && (p.id || p.product_id)) || productIdOrObj, 10);
        if (!id) return false;
        if (!p) p = { id: id, name: 'Product #' + id, price: 0, image: '/assets/images/no-image.svg' };

        var list = readJsonList(WISH_KEY);
        var idx = list.findIndex(function (x) {
            return parseInt(x.id || x.product_id, 10) === id;
        });
        var added;
        if (idx >= 0) {
            list.splice(idx, 1);
            added = false;
        } else {
            list.push(normalizeWishItem(p, id));
            added = true;
        }
        writeJsonList(WISH_KEY, list);

        dtToast(
            added
                ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="#15803D" stroke="#15803D" stroke-width="1.5" style="flex-shrink:0"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg> <span>Saved to Wishlist!</span>'
                : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#DC2626" stroke-width="2" style="flex-shrink:0"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg> <span>Removed from Wishlist</span>',
            added ? 'wish' : 'remove'
        );

        dtSyncBadges();
        // V2 Rule 6: NEVER send 'toggle'! Always send explicit add/remove intent.
        syncWishlistWithServer(added ? 'add' : 'remove', id, p.variant_id || null);

        if (opt && opt.openDrawer === true && typeof window.openWishlistDrawer === 'function') {
            setTimeout(function () {
                window.openWishlistDrawer();
            }, 120);
        }
        return added;
    };

    // ── Wire product cards cleanly without duplicating inline onclick ───────
    function wireProductCards() {
        document
            .querySelectorAll('.card-add-cart-btn, .btn-add-cart, [data-action="add-cart"]')
            .forEach(function (btn) {
                if (btn.dataset.dtWired || btn.hasAttribute('onclick')) {
                    btn.dataset.dtWired = '1';
                    return;
                }
                btn.dataset.dtWired = '1';
                var id =
                    btn.dataset.id ||
                    btn.dataset.productId ||
                    (btn.closest('[data-id]') && btn.closest('[data-id]').dataset.id);
                if (!id) return;
                btn.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    window.dtAddToCart(id);
                });
            });

        document
            .querySelectorAll('.card-wishlist-btn, .btn-wishlist, .deal-card-wish-btn, [data-action="wishlist"]')
            .forEach(function (btn) {
                if (btn.dataset.dtWired || btn.hasAttribute('onclick')) {
                    btn.dataset.dtWired = '1';
                    return;
                }
                btn.dataset.dtWired = '1';
                var id =
                    btn.dataset.id ||
                    btn.dataset.productId ||
                    (btn.closest('[data-id]') && btn.closest('[data-id]').dataset.id);
                if (!id) return;
                btn.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    window.dtToggleWishlist(id);
                });
            });

        syncHeartButtons(readJsonList(WISH_KEY));
    }

    // ── GLOBAL: dtSmartAdd (role-aware 1-click handler for Home / Cards / Wishlist / B2B) ──
    window.dtSmartAdd = function (productIdOrObj, triggerBtn) {
        var resolved = normalizeAddArgs(productIdOrObj, { openDrawer: true });
        var p = resolved.p;
        if (!p || !parseInt(p.product_id || p.id, 10)) return false;
        var pProdId = parseInt(p.product_id || p.id, 10);
        var liveCatalog =
            (Array.isArray(window.allProducts) && window.allProducts.length ? window.allProducts : null) ||
            (Array.isArray(window.shopProductsData) ? window.shopProductsData : []);
        var liveRef = liveCatalog.find(function (it) {
            return it && parseInt(it.product_id || it.id, 10) === pProdId;
        });
        if (liveRef) p = Object.assign({}, liveRef, p);

        var authObj = window.DT_LOGGED_USER || window.DT_AUTH_USER || window.DT_CURRENT_USER || window.b2bUser || null;
        if (!authObj) {
            try {
                var stored = JSON.parse(localStorage.getItem('dtbrands_user') || 'null');
                if (stored && typeof stored === 'object') authObj = stored;
            } catch (e) {}
        }
        var role = String(
            window.DT_USER_ROLE ||
                window.currentUserRole ||
                (window.isWholesaleUser ? 'wholesale' : '') ||
                (authObj && (authObj.type || authObj.role)) ||
                ''
        )
            .toLowerCase()
            .trim();
        if (!role && window.location) {
            if (/wholesale/i.test(window.location.pathname)) role = 'wholesale';
            else if (/retailer/i.test(window.location.pathname)) role = 'retailer';
            else if (/reseller/i.test(window.location.pathname)) role = 'reseller';
        }
        if (role === 'wholesaler') role = 'wholesale';
        var isTrade = role === 'admin' || role === 'wholesale' || role === 'retailer';
        var isFs = String(p.selling_type || p.product_type || '').toLowerCase() === 'full_set';

        if (isFs) {
            if (!isTrade) {
                dtToast('Full Set catalog lots are exclusively available to verified Retailers and Wholesalers.', 'remove');
                return false;
            }
            var actFs = Array.isArray(p.variants)
                ? p.variants.filter(function (v) {
                      return v && String(v.status || 'active').toLowerCase() === 'active';
                  })
                : [];
            var fsPcs = Math.max(1, parseInt(p.full_set_pieces || p.moq_full_set || actFs.length || 1, 10) || 1);
            return window.dtAddToCart(p, {
                qty: 1,
                full_set_pieces: fsPcs,
                size: 'Full Set',
                color: 'All Colors',
                openDrawer: true,
            });
        }
        if (role === 'wholesale') {
            var actWs = Array.isArray(p.variants)
                ? p.variants.filter(function (v) {
                      return v && String(v.status || 'active').toLowerCase() === 'active';
                  })
                : [];
            var wsMcq = Math.max(1, parseInt(p.wholesaler_mcq || p.moq_single || p.moq || 1, 10) || 1);
            if (actWs.length > 0 && wsMcq <= 1) {
                wsMcq = Math.max(
                    1,
                    actWs.reduce(function (sum, v) {
                        return sum + Math.max(1, parseInt(v.mcq_ratio || 1, 10) || 1);
                    }, 0)
                );
            }
            return window.dtAddToCart(p, {
                qty: wsMcq,
                mcq: wsMcq,
                openDrawer: true,
            });
        }
        // Single-piece for Customer / Guest / Reseller / Retailer: open option picker if multiple options
        var actVars = Array.isArray(p.variants)
            ? p.variants.filter(function (v) {
                  return v && String(v.status || 'active').toLowerCase() === 'active';
              })
            : [];
        var cLen = (Array.isArray(p.colors) ? p.colors : p.color ? [p.color] : []).filter(function (c) {
            return String(c || '').trim() !== '';
        }).length;
        var sLen = (Array.isArray(p.sizes) ? p.sizes : Array.isArray(p.size) ? p.size : p.size ? [p.size] : []).filter(
            function (s) {
                return String(s || '').trim() !== '';
            }
        ).length;
        if (actVars.length > 1 || cLen > 1 || sLen > 1) {
            if (role === 'retailer' && typeof window.openRetailerVariantPicker === 'function') {
                window.openRetailerVariantPicker(p, triggerBtn);
                return true;
            }
            var qvFn = window.openQuickViewModal || window.openQuickView || window.openQV;
            if (typeof qvFn === 'function') {
                qvFn(pProdId);
                return true;
            }
            window.location.href = '/product.php?id=' + encodeURIComponent(pProdId);
            return true;
        }
        return window.dtAddToCart(p, { qty: 1, openDrawer: true });
    };

    // ── Unified Public Bridges ──────────────────────────────────────────────
    window.addToCart = function (productOrId, sizeOrOpts, color, qty) {
        return window.dtAddToCart(productOrId, sizeOrOpts, color, qty);
    };

    window.directAddToCart = function (productOrId, sizeOrOpts, color, qty) {
        return window.dtAddToCart(productOrId, sizeOrOpts, color, qty);
    };

    window.toggleWishlistProduct = function (productOrId) {
        return window.dtToggleWishlist(productOrId);
    };

    window.dtRemoveWishlistItem = function (id) {
        var pid = parseInt(id, 10);
        var list = readJsonList(WISH_KEY).filter(function (x) {
            return parseInt(x.id || x.product_id, 10) !== pid;
        });
        writeJsonList(WISH_KEY, list);
        dtSyncBadges();
        syncWishlistWithServer('remove', pid, null);
    };

    window.dtMoveWishlistToCart = function (id) {
        var pid = parseInt(id, 10);
        var list = readJsonList(WISH_KEY);
        var idx = list.findIndex(function (x) {
            return parseInt(x.id || x.product_id, 10) === pid;
        });
        var item = idx >= 0 ? list[idx] : findProduct(pid);
        if (!item) return;
        var added = true;
        if (typeof window.dtSmartAdd === 'function') {
            var res = window.dtSmartAdd(item);
            if (res === false) added = false;
        } else {
            var addRes = window.dtAddToCart(item, { qty: 1, openDrawer: true });
            if (addRes === false) added = false;
        }
        if (!added) return;
        if (idx >= 0) {
            list.splice(idx, 1);
            writeJsonList(WISH_KEY, list);
        }
        dtSyncBadges();
        syncWishlistWithServer('remove', pid, null);
    };

    window.dtSyncCartServer = function () {
        syncCartWithServer(readJsonList(CART_KEY));
    };

    function hydrateFromServer() {
        enforceIdentityPartitionIsolation();
        // If pending offline draft ops exist for this partition, reconcile them FIRST so stale server state never wipes offline edits
        var idInfo = getDraftIdentity();
        var pendingMine = readFallbackOps().filter(function (o) {
            return o && o.partition === idInfo.partition;
        });
        if (pendingMine.length > 0 && navigator.onLine !== false) {
            window.dtReconcilePendingDrafts();
            return;
        }
        if (navigator.onLine === false) {
            if (typeof window.dtUpdateOfflineNetBanner === 'function') {
                window.dtUpdateOfflineNetBanner({ offline: true });
            }
            return;
        }
        // Hydrate user-wise SQL cart across guest/customer/reseller/retailer/wholesale roles
        fetch('/api/cart.php?action=view', { credentials: 'same-origin' })
            .then(function (r) {
                if (!r.ok) return null;
                return r.json().catch(function () { return null; });
            })
            .then(function (res) {
                if (!res || typeof res !== 'object') return;
                window.DT_CART_SERVER_VALIDATION = res;
                var localItems = readJsonList(CART_KEY);
                if (Array.isArray(res.items) && res.items.length > 0) {
                    var mappedCart = res.items.map(mapServerCartItem);
                    writeJsonList(CART_KEY, mappedCart);
                    dtSyncBadges();
                    if (typeof window.renderCart === 'function') window.renderCart();
                    if (typeof window.renderCartPage === 'function') window.renderCartPage();
                } else if (localItems.length > 0) {
                    // First-time bridge: reconcile role prices/MCQ locally first, then push into SQL cart_items
                    reconcileCartForActiveRole({ forceServerSync: true });
                }
            })
            .catch(function () {});

        // Sync wishlist with DB for logged-in members seamlessly on page load
        if (window.DT_CURRENT_USER && window.DT_CURRENT_USER.id) {
            fetch('/api/wishlist.php?action=view', { credentials: 'same-origin' })
                .then(function (r) {
                    if (!r.ok) return null;
                    return r.json().catch(function () { return null; });
                })
                .then(function (res) {
                    if (res && res.success && Array.isArray(res.items) && res.items.length > 0) {
                        var mapped = res.items.map(normalizeWishItem);
                        writeJsonList(WISH_KEY, mapped);
                        dtSyncBadges();
                    }
                })
                .catch(function () {});
        }
    }

    // ── Global Styled Confirm & Prompt Modals (replaces raw browser confirm/prompt) ──
    function ensureDialogStyles() {
        if (document.getElementById('dtDialogModalStyles')) return;
        var st = document.createElement('style');
        st.id = 'dtDialogModalStyles';
        st.textContent =
            '.dt-dlg-backdrop{position:fixed;inset:0;background:rgba(17,24,39,0.62);backdrop-filter:blur(3px);z-index:10000050;display:flex;align-items:center;justify-content:center;padding:16px;}' +
            '.dt-dlg-card{width:100%;max-width:410px;background:#fff;border-radius:14px;border:1.5px solid #D4AF37;box-shadow:0 24px 50px rgba(0,0,0,0.32);overflow:hidden;font-family:Inter,Plus Jakarta Sans,sans-serif;}' +
            '.dt-dlg-head{padding:14px 18px;background:linear-gradient(135deg,#181512,#2C241B);color:#D4AF37;font-weight:800;font-size:15px;display:flex;align-items:center;justify-content:space-between;}' +
            '.dt-dlg-body{padding:18px;color:#1F2937;font-size:13.5px;line-height:1.5;}' +
            '.dt-dlg-input{width:100%;box-sizing:border-box;margin-top:10px;padding:10px 12px;border:1.5px solid #D1D5DB;border-radius:8px;font-size:13.5px;color:#111827;}' +
            '.dt-dlg-foot{padding:12px 18px 16px;display:flex;justify-content:flex-end;gap:10px;background:#F9FAFB;border-top:1px solid #E5E7EB;}' +
            '.dt-dlg-btn{padding:8px 16px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;border:1px solid transparent;}' +
            '.dt-dlg-cancel{background:#fff;border-color:#D1D5DB;color:#374151;}' +
            '.dt-dlg-ok{background:linear-gradient(135deg,#B8860B,#D4AF37);color:#111827;border-color:#8A681F;}';
        document.head.appendChild(st);
    }

    window.dtShowConfirmModal = function (message, onConfirm, opts) {
        opts = opts || {};
        ensureDialogStyles();
        var backdrop = document.createElement('div');
        backdrop.className = 'dt-dlg-backdrop';
        var title = opts.title || 'Please Confirm';
        var okLabel = opts.okText || 'Confirm';
        backdrop.innerHTML =
            '<div class="dt-dlg-card" role="dialog" aria-modal="true">' +
            '<div class="dt-dlg-head"><span></span><button type="button" aria-label="Close" style="background:none;border:none;color:#FAF5E8;font-size:18px;cursor:pointer;line-height:1;">&times;</button></div>' +
            '<div class="dt-dlg-body"></div>' +
            '<div class="dt-dlg-foot">' +
            '<button type="button" class="dt-dlg-btn dt-dlg-cancel">Cancel</button>' +
            '<button type="button" class="dt-dlg-btn dt-dlg-ok"></button>' +
            '</div>' +
            '</div>';
        backdrop.querySelector('.dt-dlg-head span').textContent = title;
        backdrop.querySelector('.dt-dlg-body').textContent = message;
        backdrop.querySelector('.dt-dlg-ok').textContent = okLabel;
        function closeDlg() {
            backdrop.remove();
        }
        backdrop.querySelector('.dt-dlg-head button').addEventListener('click', closeDlg);
        backdrop.querySelector('.dt-dlg-cancel').addEventListener('click', closeDlg);
        backdrop.querySelector('.dt-dlg-ok').addEventListener('click', function () {
            closeDlg();
            if (typeof onConfirm === 'function') onConfirm();
        });
        backdrop.addEventListener('click', function (e) {
            if (e.target === backdrop) closeDlg();
        });
        document.body.appendChild(backdrop);
        backdrop.querySelector('.dt-dlg-ok').focus();
    };

    window.dtShowPromptModal = function (message, defaultValue, onSubmit, opts) {
        opts = opts || {};
        ensureDialogStyles();
        var backdrop = document.createElement('div');
        backdrop.className = 'dt-dlg-backdrop';
        backdrop.innerHTML =
            '<div class="dt-dlg-card" role="dialog" aria-modal="true">' +
            '<div class="dt-dlg-head"><span></span><button type="button" aria-label="Close" style="background:none;border:none;color:#FAF5E8;font-size:18px;cursor:pointer;line-height:1;">&times;</button></div>' +
            '<div class="dt-dlg-body"><div class="dt-dlg-msg"></div><input type="text" class="dt-dlg-input"></div>' +
            '<div class="dt-dlg-foot">' +
            '<button type="button" class="dt-dlg-btn dt-dlg-cancel">Cancel</button>' +
            '<button type="button" class="dt-dlg-btn dt-dlg-ok">Submit</button>' +
            '</div>' +
            '</div>';
        backdrop.querySelector('.dt-dlg-head span').textContent = opts.title || 'Enter Value';
        backdrop.querySelector('.dt-dlg-msg').textContent = message;
        var input = backdrop.querySelector('.dt-dlg-input');
        input.value = defaultValue || '';
        function closeDlg() {
            backdrop.remove();
        }
        backdrop.querySelector('.dt-dlg-head button').addEventListener('click', closeDlg);
        backdrop.querySelector('.dt-dlg-cancel').addEventListener('click', closeDlg);
        backdrop.querySelector('.dt-dlg-ok').addEventListener('click', function () {
            var val = input.value.trim();
            closeDlg();
            if (val && typeof onSubmit === 'function') onSubmit(val);
        });
        input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') backdrop.querySelector('.dt-dlg-ok').click();
            if (e.key === 'Escape') closeDlg();
        });
        backdrop.addEventListener('click', function (e) {
            if (e.target === backdrop) closeDlg();
        });
        document.body.appendChild(backdrop);
        input.focus();
        input.select();
    };

    function init() {
        dtSyncBadges();
        wireProductCards();
        reconcileCartForActiveRole({ skipServerSync: true });
        hydrateFromServer();

        if (typeof MutationObserver !== 'undefined' && document.body) {
            var _wireRaf = 0;
            var obs = new MutationObserver(function (muts) {
                if (_wireRaf) return;
                for (var i = 0; i < muts.length; i++) {
                    if (muts[i].addedNodes && muts[i].addedNodes.length) {
                        _wireRaf = requestAnimationFrame(function () {
                            _wireRaf = 0;
                            wireProductCards();
                        });
                        break;
                    }
                }
            });
            obs.observe(document.body, { childList: true, subtree: true });
        }

        // Real-time multi-tab synchronization
        window.addEventListener('storage', function (e) {
            if (e.key === CART_KEY || e.key === WISH_KEY) {
                dtSyncBadges('storage');
            }
        });

        // Cross-component event hooks (update badges without redundant re-dispatch)
        window.addEventListener('dt:cart-updated', function () {
            dtSyncBadges('event');
        });
        window.addEventListener('dt:wishlist-updated', function () {
            dtSyncBadges('event');
        });
    }

    // ── Global Modal Scroll Lock, Escape & Bfcache Guard ─────────────────────
    function isFixedOpen(id, cls) {
        var el = document.getElementById(id);
        if (!el || !el.classList.contains(cls)) return false;
        try {
            return window.getComputedStyle(el).position === 'fixed';
        } catch {
            return true;
        }
    }

    window.dtSyncBodyScrollLock = function () {
        if (!document.body) return;
        var hasOpenOverlay =
            isFixedOpen('checkoutBackdrop', 'active') ||
            isFixedOpen('cartDrawerModal', 'active') ||
            isFixedOpen('wishlistDrawerModal', 'active') ||
            isFixedOpen('quickViewOverlay', 'open') ||
            isFixedOpen('productDetailsModal', 'active') ||
            isFixedOpen('reelsModalOverlay', 'open') ||
            isFixedOpen('smartShareOverlay', 'active') ||
            isFixedOpen('homeMenuDrawerBackdrop', 'active') ||
            isFixedOpen('mfOverlay', 'open') ||
            isFixedOpen('sortOverlay', 'open') ||
            isFixedOpen('moreOverlay', 'open') ||
            isFixedOpen('policyQuickModal', 'active') ||
            isFixedOpen('pdpLightboxOverlay', 'open') ||
            isFixedOpen('pdpWaCheckoutModal', 'open') ||
            isFixedOpen('pdpWhatsAppOrderModal', 'open') ||
            isFixedOpen('pdpWriteReviewModal', 'open') ||
            isFixedOpen('pdpSizeGuideModal', 'open') ||
            isFixedOpen('pdpSizeChartModal', 'open') ||
            document.body.classList.contains('mobile-search-open');
        document.documentElement.classList.toggle('dt-scroll-locked', hasOpenOverlay);
        document.body.classList.toggle('dt-scroll-locked', hasOpenOverlay);
        document.body.classList.toggle('pdp-popup-active', hasOpenOverlay);
        document.body.style.overflow = hasOpenOverlay ? 'hidden' : '';
        if (hasOpenOverlay && typeof window.hidePdpMobileBar === 'function') {
            window.hidePdpMobileBar();
        } else if (!hasOpenOverlay && typeof window.showPdpMobileBar === 'function') {
            window.showPdpMobileBar();
        }
    };

    window.dtCloseTopModal = function () {
        var stack = [
            ['coUpiModalOverlay', 'active', 'closeUpiStudio'],
            ['checkoutBackdrop', 'active', 'closeCheckout'],
            ['pdpLightboxOverlay', 'open', 'closeFullscreenImage'],
            ['pdpWhatsAppOrderModal', 'open', 'closePdpWhatsAppOrderModal'],
            ['pdpWriteReviewModal', 'open', 'closeWriteReviewModal'],
            ['pdpSizeChartModal', 'open', 'closeSizeGuideModal'],
            ['pdpSizeGuideModal', 'open', 'closeSizeGuideModal'],
            ['smartShareOverlay', 'active', 'closeSmartShareModal'],
            ['productDetailsModal', 'active', 'closeProductDetails'],
            ['quickViewOverlay', 'open', 'closeQV'],
            ['cartDrawerModal', 'active', 'closeCartDrawer'],
            ['wishlistDrawerModal', 'active', 'closeWishlistDrawer'],
            ['reelsModalOverlay', 'open', 'closeReelsModal'],
            [
                'homeMenuDrawerBackdrop',
                'active',
                function () {
                    if (typeof window.toggleHomeMobileMenu === 'function') window.toggleHomeMobileMenu(false);
                },
            ],
            ['mfOverlay', 'open', 'closeMobileFilter'],
            ['sortOverlay', 'open', 'closeSort'],
            ['moreOverlay', 'open', 'closeMore'],
            ['policyQuickModal', 'active', 'closePolicyModal'],
        ];
        for (var i = 0; i < stack.length; i++) {
            var item = stack[i];
            if (isFixedOpen(item[0], item[1])) {
                if (typeof item[2] === 'function') {
                    item[2]();
                } else if (typeof window[item[2]] === 'function') {
                    window[item[2]]();
                }
                window.dtSyncBodyScrollLock();
                return true;
            }
        }
        return false;
    };

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            window.dtCloseTopModal();
        }
    });

    window.addEventListener('pageshow', function (e) {
        if (document.body) {
            document.body.classList.remove(
                'mobile-search-open',
                'mf-open',
                'sort-open',
                'more-open',
                'qv-modal-open',
                'reels-open',
                'reels-modal-open',
                'cart-open',
                'wishlist-open',
                'drawer-open'
            );
            if (e.persisted) {
                [
                    'cartDrawerModal',
                    'wishlistDrawerModal',
                    'checkoutBackdrop',
                    'smartShareOverlay',
                    'homeMenuDrawerBackdrop',
                ].forEach(function (id) {
                    var el = document.getElementById(id);
                    if (el && window.getComputedStyle(el).position === 'fixed') el.classList.remove('active');
                });
                ['quickViewOverlay', 'reelsModalOverlay', 'mfOverlay', 'sortOverlay', 'moreOverlay'].forEach(
                    function (id) {
                        var el = document.getElementById(id);
                        if (el) el.classList.remove('open');
                    }
                );
            }
            window.dtSyncBodyScrollLock();
        }
        dtSyncBadges('pageshow');
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    window.dtSyncBadges = dtSyncBadges;
    window.syncBadges = dtSyncBadges;
    window.dtToast = dtToast;
    window.showToast = dtToast;
    document.addEventListener('DOMContentLoaded', function () {
        // Ensure page-level scripts (home.js/shop.js/singleproduct.js) also route through unified dedup pill toast
        window.showToast = dtToast;
    });
    window.addEventListener('load', function () {
        window.showToast = dtToast;
    });
})();

/**
 * catalogue.js — Master JavaScript Controller for DT Brand's Catalogue Module
 * DT Brand's & Jai Hanuman Tex
 */

window.DT_CATALOGUE = {
    // Show Toast notification using Admin Toast or fallback
    showToast: function (msg, _type = 'gold') {
        if (typeof window.showToast === 'function') {
            window.showToast(msg);
            return;
        }
        let container = document.getElementById('dtToastContainer');
        if (!container) {
            container = document.createElement('div');
            container.id = 'dtToastContainer';
            container.style.cssText =
                'position:fixed; bottom:20px; right:20px; z-index:999999; display:flex; flex-direction:column; gap:8px;';
            document.body.appendChild(container);
        }
        const toast = document.createElement('div');
        toast.style.cssText =
            'background:#181512; color:#fff; border:1px solid #D4AF37; border-radius:6px; padding:10px 16px; font-size:12px; font-weight:700; box-shadow:0 4px 14px rgba(0,0,0,0.25); display:flex; align-items:center; gap:8px; animation:fadeIn 0.2s ease;';
        toast.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="#D4AF37"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg> <span>${msg}</span>`;
        container.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transition = 'opacity 0.3s ease';
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    },

    // Real-time table filter with 1-tap clear button
    filterTable: function (inputId, tableId, clearBtnId) {
        const input = document.getElementById(inputId);
        const table = document.getElementById(tableId);
        const clearBtn = clearBtnId ? document.getElementById(clearBtnId) : null;
        if (!input || !table) return;

        const val = input.value.toLowerCase().trim();
        if (clearBtn) {
            clearBtn.style.display = val.length > 0 ? 'inline' : 'none';
        }

        const rows = table.querySelectorAll('tbody tr');
        rows.forEach((r) => {
            const txt = r.textContent.toLowerCase();
            if (txt.includes(val)) {
                r.style.display = '';
            } else {
                r.style.display = 'none';
            }
        });
    },

    // Clear search
    clearSearch: function (inputId, tableId, clearBtnId) {
        const input = document.getElementById(inputId);
        if (input) {
            input.value = '';
            this.filterTable(inputId, tableId, clearBtnId);
            input.focus();
        }
    },

    // Master Select All Checkboxes
    toggleSelectAll: function (master, childClass = 'dt-row-check') {
        const checks = document.querySelectorAll('.' + childClass);
        checks.forEach((c) => (c.checked = master.checked));
    },

    _confirm: function (msg, onConfirm) {
        var old = document.getElementById('dtCatConfirmDlg');
        if (old) old.remove();
        var el = document.createElement('div');
        el.id = 'dtCatConfirmDlg';
        el.style.cssText =
            'position:fixed;inset:0;background:rgba(17,24,39,0.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';
        el.innerHTML =
            '<div style="background:#fff;border-radius:12px;max-width:390px;width:100%;border:1.5px solid #D4AF37;box-shadow:0 20px 45px rgba(0,0,0,0.3);overflow:hidden;font-family:Inter,sans-serif;">' +
            '<div style="padding:12px 16px;background:#181512;color:#D4AF37;font-weight:800;font-size:13.5px;">Confirm Catalogue Action</div>' +
            '<div class="dt-cat-msg" style="padding:16px;font-size:13px;color:#1F2937;line-height:1.5;"></div>' +
            '<div style="padding:10px 16px;display:flex;justify-content:flex-end;gap:8px;background:#F9FAFB;border-top:1px solid #E5E7EB;">' +
            '<button type="button" class="dt-btn-action-sm pale-gold dt-cnf-no">Cancel</button>' +
            '<button type="button" class="dt-btn-action-sm gold dt-cnf-yes">Confirm</button>' +
            '</div></div>';
        el.querySelector('.dt-cat-msg').textContent = msg;
        el.querySelector('.dt-cnf-no').onclick = function () {
            el.remove();
        };
        el.querySelector('.dt-cnf-yes').onclick = function () {
            el.remove();
            onConfirm();
        };
        el.onclick = function (e) {
            if (e.target === el) el.remove();
        };
        document.body.appendChild(el);
    },

    // Apply Bulk Actions (real SQL persistence via /api/categories.php)
    applyBulkAction: function (selectIdOrAction, checkClass) {
        const self = this;
        const directActions = ['activate', 'deactivate', 'feature', 'delete'];
        let action = '';
        let targetClass = checkClass || 'cat-row-chk';
        if (directActions.includes(String(selectIdOrAction || '').toLowerCase())) {
            action = String(selectIdOrAction).toLowerCase();
        } else {
            const select =
                document.getElementById(selectIdOrAction) ||
                document.getElementById('catBulkActionSelect') ||
                document.getElementById('bulkActionSelect');
            if (!select || !select.value) {
                this.showToast('Please select a bulk action from the dropdown.');
                return;
            }
            action = select.value;
        }
        const checkedBoxes = Array.from(document.querySelectorAll('.' + targetClass + ':checked'));
        if (checkedBoxes.length === 0) {
            this.showToast('Please select at least one item first.');
            return;
        }

        const actionMap = {
            activate: 'bulk_enable',
            deactivate: 'bulk_disable',
            feature: 'bulk_feature',
            delete: 'bulk_delete',
        };
        const apiAction = actionMap[action];
        if (!apiAction) {
            this.showToast('Unsupported bulk action.');
            return;
        }
        const ids = checkedBoxes
            .map((chk) => Number(chk.value || String(chk.closest('tr')?.id || '').replace(/[^0-9]/g, '')))
            .filter((n) => n > 0);
        if (!ids.length) return;

        const csrf =
            window.DT_ADMIN_CSRF_TOKEN ||
            window.DT_CSRF_TOKEN ||
            document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
            '';
        const bulkHeaders = { 'Content-Type': 'application/json' };
        if (csrf) bulkHeaders['X-CSRF-Token'] = csrf;

        const runBulk = function () {
            fetch('/api/categories.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: bulkHeaders,
                body: JSON.stringify({ action: apiAction, ids: ids }),
            })
                .then(async (r) => ({ ok: r.ok, res: await r.json().catch(() => ({})) }))
                .then(({ ok, res }) => {
                    if (!ok || !res || !res.success) {
                        self.showToast((res && (res.message || res.error)) || 'Bulk action could not be completed.');
                        return;
                    }
                    checkedBoxes.forEach((chk) => {
                        const row = chk.closest('tr');
                        if (!row) return;
                        if (action === 'delete') {
                            row.style.transition = 'all 0.25s ease';
                            row.style.opacity = '0';
                            setTimeout(() => row.remove(), 250);
                        } else if (action === 'activate') {
                            row.setAttribute('data-status', 'active');
                            const badge = row.querySelector('.dt-badge.red, .dt-badge.gray');
                            if (badge) {
                                badge.className = 'dt-badge green';
                                badge.textContent = 'Active';
                            }
                        } else if (action === 'deactivate') {
                            row.setAttribute('data-status', 'inactive');
                            const badge = row.querySelector('.dt-badge.green');
                            if (badge) {
                                badge.className = 'dt-badge red';
                                badge.textContent = 'Inactive';
                            }
                        } else if (action === 'feature') {
                            const star = row.querySelector('.wp-star-btn');
                            if (star) {
                                star.classList.add('active');
                                const poly = star.querySelector('svg');
                                if (poly) poly.setAttribute('fill', '#D4AF37');
                            }
                        }
                    });
                    self.showToast(res.message || `Updated ${ids.length} category item(s) in database!`);
                })
                .catch(() => self.showToast('Network error applying bulk action.'));
        };

        if (action === 'delete') {
            this._confirm(
                `Are you sure you want to permanently delete ${checkedBoxes.length} selected category(ies)?`,
                runBulk
            );
        } else {
            runBulk();
        }
    },

    // Delete row in live SQL DB with smooth animation (categories, subcategories, collections)
    deleteRow: function (rowId, itemName) {
        const self = this;
        const row = document.getElementById(rowId);
        if (!row) return;
        const rawId = String(rowId || '');
        const isColl = rawId.startsWith('coll-row-');
        const isSub = rawId.startsWith('subcat-');
        const itemId = Number(
            row.dataset.collId ||
                row.dataset.catId ||
                row.querySelector('.coll-row-chk, .subcat-chk, .cat-row-chk')?.value ||
                rawId.replace(/[^0-9]/g, '')
        );
        const endpoint = isColl ? '/api/content.php' : '/api/categories.php';
        const payload = isColl
            ? { action: 'delete_collection', id: itemId }
            : isSub
              ? { action: 'delete_subcategory', id: itemId }
              : { action: 'delete', id: itemId };

        this._confirm(`Are you sure you want to permanently delete "${itemName}" from database?`, function () {
            const csrf =
                window.DT_ADMIN_CSRF_TOKEN ||
                window.DT_CSRF_TOKEN ||
                document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
                '';
            const delHeaders = { 'Content-Type': 'application/json' };
            if (csrf) delHeaders['X-CSRF-Token'] = csrf;

            fetch(endpoint, {
                method: 'POST',
                credentials: 'same-origin',
                headers: delHeaders,
                body: JSON.stringify(payload),
            })
                .then(async (r) => ({ ok: r.ok, res: await r.json().catch(() => ({})) }))
                .then(({ ok, res }) => {
                    if (!ok || !res || !res.success) {
                        self.showToast((res && (res.message || res.error)) || `Cannot delete "${itemName}".`);
                        return;
                    }
                    row.style.transition = 'all 0.25s ease';
                    row.style.opacity = '0';
                    row.style.transform = 'translateX(20px)';
                    setTimeout(() => {
                        row.remove();
                        self.showToast(res.message || `"${itemName}" deleted from database!`);
                    }, 250);
                })
                .catch(() => self.showToast('Network error deleting item.'));
        });
    },

    // Image upload + instant local preview helper for file inputs
    previewImage: function (input, targetImgId, companionId) {
        const self = this;
        const file = input && input.files && input.files[0];
        if (!file) return;
        const img = document.getElementById(targetImgId);
        const comp = companionId ? document.getElementById(companionId) : null;

        const reader = new FileReader();
        reader.onload = function (e) {
            if (img) {
                img.src = e.target.result;
                img.style.display = 'block';
            }
            if (comp && comp.tagName === 'IMG') {
                comp.src = e.target.result;
            }
        };
        reader.readAsDataURL(file);

        if (img) img.dataset.uploading = '1';
        const prep =
            typeof window.dtOptimizeMediaFile === 'function'
                ? window.dtOptimizeMediaFile(file)
                : Promise.resolve({ file: file, optimized: false, savedPct: 0 });
        prep.then((opt) => {
            const fd = new FormData();
            fd.append('file', opt.file || file);
            const upCsrf =
                window.DT_ADMIN_CSRF_TOKEN ||
                window.DT_CSRF_TOKEN ||
                document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
                '';
            return fetch('/api/upload.php', {
                method: 'POST',
                credentials: 'same-origin',
                headers: upCsrf ? { 'X-CSRF-Token': upCsrf } : {},
                body: fd,
            })
                .then(async (r) => ({ ok: r.ok, res: await r.json().catch(() => ({})) }))
                .then(({ ok, res }) => {
                    const uploadedUrl =
                        (res && (res.url || res.path || res.image_url)) ||
                        (res && Array.isArray(res.files) && res.files[0] && (res.files[0].url || res.files[0])) ||
                        '';
                    if (ok && res && res.success && uploadedUrl) {
                        if (img) {
                            img.src = uploadedUrl;
                            img.dataset.uploadedUrl = uploadedUrl;
                            img.dataset.uploading = '0';
                        }
                        if (comp) {
                            if (comp.tagName === 'INPUT') comp.value = uploadedUrl;
                            else if (comp.tagName === 'IMG') comp.src = uploadedUrl;
                        }
                        self.showToast(
                            opt.optimized && opt.savedPct > 0
                                ? `Image optimized (-${opt.savedPct}%) and uploaded.`
                                : 'Image uploaded and attached.'
                        );
                    } else {
                        if (img) img.dataset.uploading = '0';
                        self.showToast((res && res.message) || 'Image preview loaded (upload failed).');
                    }
                });
        }).catch(() => {
            if (img) img.dataset.uploading = '0';
            self.showToast('Upload connection failed; local preview only.');
        });
    },

    // Auto Slug Generator
    generateSlug: function (sourceInputId, targetSlugId) {
        const src = document.getElementById(sourceInputId);
        const tgt = document.getElementById(targetSlugId);
        if (src && tgt) {
            tgt.value = src.value
                .toLowerCase()
                .replace(/[^a-z0-9\s-]/g, '')
                .trim()
                .replace(/\s+/g, '-');
        }
    },

    // ════ AI / Rule-Based SEO Draft Generator (DT-051) ════
    _fetchAiCopy: async function (kind, name, slug) {
        const csrf =
            window.DT_ADMIN_CSRF_TOKEN ||
            window.DT_CSRF_TOKEN ||
            document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
            '';
        const headers = { 'Content-Type': 'application/json' };
        if (csrf) headers['X-CSRF-Token'] = csrf;
        const f = window.dtAdminFetch || fetch;
        const r = await f('/api/ai.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: headers,
            body: JSON.stringify({ action: 'generate_copy', kind: kind, name: name, slug: slug }),
        });
        const res = await r.json().catch(() => ({}));
        if (!r.ok || !res || !res.success) {
            throw new Error((res && res.message) || 'Could not generate draft copy.');
        }
        return res;
    },

    generateAiSeo: async function (catName, catSlug) {
        const titleInput = document.getElementById('seoTitleInput');
        const descInput = document.getElementById('seoDescInput');
        const titleDisplay = document.getElementById('serpTitleDisplay');
        const descDisplay = document.getElementById('serpDescDisplay');
        const titleCount = document.getElementById('seoTitleCount');
        const descCount = document.getElementById('seoDescCount');

        const cleanName = catName || 'DT Brands Catalogue';
        const cleanSlug =
            catSlug ||
            cleanName
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '');

        try {
            const res = await this._fetchAiCopy('seo', cleanName, cleanSlug);
            const slugDisplay = document.getElementById('serpSlugDisplay');
            if (slugDisplay) slugDisplay.textContent = cleanSlug;
            const routePathEl = document.getElementById('serpRoutePath');
            if (routePathEl) routePathEl.textContent = cleanSlug.replace(/^\/+/, '') || 'home';
            const kwInput = document.getElementById('seoKeywordsInput');
            if (kwInput && !kwInput.value.trim() && res.keywords) {
                kwInput.value = res.keywords;
            }
            if (titleInput && res.title) {
                titleInput.value = res.title;
                if (titleDisplay) titleDisplay.textContent = res.title;
                if (titleCount) titleCount.textContent = res.title.length + ' / 60';
            }
            if (descInput && res.description) {
                descInput.value = res.description;
                if (descDisplay) descDisplay.textContent = res.description;
                if (descCount) descCount.textContent = res.description.length + ' / 160';
            }
            this.showToast(
                res.ai_configured && res.source === 'llm'
                    ? `AI SEO Meta Generated via ${res.provider} for "${cleanName}"!`
                    : `Rule-based factual SEO draft ready for "${cleanName}". Review before saving.`
            );
        } catch (err) {
            this.showToast((err && err.message) || 'Failed to generate SEO draft.');
        }
    },

    // ════ Category Description Draft Generator (DT-051) ════
    generateAiCategoryDesc: async function (targetTextareaId, catName) {
        const textarea = document.getElementById(targetTextareaId);
        if (!textarea) return;

        const cleanName = catName || 'DT Brands Collection';
        try {
            const res = await this._fetchAiCopy('category', cleanName, '');
            if (res.description) {
                textarea.value = res.description;
            }
            this.showToast(
                res.ai_configured && res.source === 'llm'
                    ? `AI Description Generated via ${res.provider}!`
                    : `Rule-based factual description draft loaded for "${cleanName}".`
            );
        } catch (err) {
            this.showToast((err && err.message) || 'Failed to generate category description draft.');
        }
    },

    // ════ Interactive Device Preview Switcher (Desktop vs Mobile) ════
    switchDevicePreview: function (device) {
        const btnDesk = document.getElementById('btnPrevDesk');
        const btnMob = document.getElementById('btnPrevMob');
        const boxDesk = document.getElementById('prevBoxDesk');
        const boxMob = document.getElementById('prevBoxMob');

        if (device === 'mob') {
            if (btnDesk) btnDesk.classList.remove('active');
            if (btnMob) btnMob.classList.add('active');
            if (boxDesk) boxDesk.style.display = 'none';
            if (boxMob) boxMob.style.display = 'block';
        } else {
            if (btnMob) btnMob.classList.remove('active');
            if (btnDesk) btnDesk.classList.add('active');
            if (boxMob) boxMob.style.display = 'none';
            if (boxDesk) boxDesk.style.display = 'block';
        }
    },

    // ════ Banner Ratio Change Handler ════
    updateBannerRatio: function (type, ratio) {
        if (type === 'desk') {
            const deskImg = document.getElementById('deskBannerPreview');
            const liveDeskImg = document.getElementById('liveDeskImg');
            if (deskImg) {
                if (ratio === '1-1') deskImg.style.height = '180px';
                else if (ratio === '4-1') deskImg.style.height = '70px';
                else deskImg.style.height = '90px';
            }
            if (liveDeskImg) {
                if (ratio === '1-1') liveDeskImg.style.height = '180px';
                else if (ratio === '4-1') liveDeskImg.style.height = '70px';
                else liveDeskImg.style.height = '90px';
            }
            this.showToast(`Desktop banner aspect ratio set to ${ratio}!`);
        } else {
            const mobImg = document.getElementById('mobileBannerPreview');
            const slot = document.getElementById('mobBannerSlot');
            const sizeTag = document.getElementById('mobileSizeTag');

            if (ratio === '1080-520') {
                if (mobImg) {
                    mobImg.style.width = '100%';
                    mobImg.style.maxWidth = '240px';
                    mobImg.style.height = '115px';
                }
                if (slot) slot.style.height = '105px';
                if (sizeTag) sizeTag.textContent = 'Selected: 1080 × 520 px (2:1)';
            } else if (ratio === '1080-600') {
                if (mobImg) {
                    mobImg.style.width = '100%';
                    mobImg.style.maxWidth = '240px';
                    mobImg.style.height = '130px';
                }
                if (slot) slot.style.height = '120px';
                if (sizeTag) sizeTag.textContent = 'Selected: 1080 × 600 px (16:9)';
            } else if (ratio === '4-5') {
                if (mobImg) {
                    mobImg.style.width = '140px';
                    mobImg.style.height = '175px';
                }
                if (slot) slot.style.height = '220px';
                if (sizeTag) sizeTag.textContent = 'Selected: 1080 × 1350 px (4:5)';
            } else if (ratio === '1-1') {
                if (mobImg) {
                    mobImg.style.width = '140px';
                    mobImg.style.height = '140px';
                }
                if (slot) slot.style.height = '190px';
                if (sizeTag) sizeTag.textContent = 'Selected: 1080 × 1080 px (1:1)';
            } else if (ratio === '9-16') {
                if (mobImg) {
                    mobImg.style.width = '110px';
                    mobImg.style.height = '195px';
                }
                if (slot) slot.style.height = '310px';
                if (sizeTag) sizeTag.textContent = 'Selected: 1080 × 1920 px (9:16)';
            } else if (ratio === '2-1') {
                if (mobImg) {
                    mobImg.style.width = '200px';
                    mobImg.style.height = '85px';
                }
                if (slot) slot.style.height = '85px';
                if (sizeTag) sizeTag.textContent = 'Selected: 750 × 320 px (2.3:1)';
            }
            this.showToast(`Mobile banner size set to ${ratio.replace('-', ' × ')} px!`);
        }
    },

    // ════ Banner Copy Draft Generator (DT-051) ════
    generateAiBannerCopy: async function () {
        const titleInput = document.getElementById('bannerTitle');
        const subInput = document.getElementById('bannerSubtitle');
        const ctaInput = document.getElementById('bannerCta');
        const seedName = (titleInput && titleInput.value.trim()) || 'Seasonal Silk Edit';

        try {
            const res = await this._fetchAiCopy('banner', seedName, '/shop');
            if (titleInput && res.banner_title) titleInput.value = res.banner_title;
            if (subInput && res.banner_subtitle) subInput.value = res.banner_subtitle;
            if (ctaInput && res.banner_cta) ctaInput.value = res.banner_cta;
            this.showToast(
                res.ai_configured && res.source === 'llm'
                    ? `AI Banner Copy generated via ${res.provider}!`
                    : 'Rule-based factual banner copy draft loaded. Review before publishing.'
            );
        } catch (err) {
            this.showToast((err && err.message) || 'Failed to generate banner copy draft.');
        }
    },
};

// ════ Master Display Settings Controller (2-Level User-Wise & Placement Engine) ════
window.DT_DISPLAY = {
    currentDevice: 'desk',
    currentUserType: 'customer',
    currentPlacement: 'shop',

    userNames: {
        customer: 'Retail Customer (B2C)',
        reseller: 'WhatsApp Reseller',
        retailer: 'Retailer / Boutique',
        wholesaler: 'Wholesale B2B',
    },

    placementNames: {
        shop: 'Shop Grid',
        collection: 'Collection Page',
        single: 'Single Product Related',
        'home-trending': 'Home: Trending',
        'home-new': 'Home: New Arrivals',
        'home-sale': 'Home: Festive Sale',
        'home-recent': 'Home: Recently Viewed',
        'home-rec': 'Home: Recommended For You',
    },

    setUserType: function (type) {
        this.currentUserType = type;
        document
            .querySelectorAll('.dt-user-card-item, .dt-user-tab-btn')
            .forEach((btn) => btn.classList.remove('active'));
        const activeBtn = document.getElementById('user-' + type);
        if (activeBtn) activeBtn.classList.add('active');

        document.querySelectorAll('.user-active-tag').forEach((tag) => (tag.style.display = 'none'));
        const activeTag = document.getElementById('tag-' + type);
        if (activeTag) activeTag.style.display = 'inline-block';

        // Audience Specific Intelligent Presets
        if (type === 'wholesaler') {
            document.getElementById('dspDeskCols').value = '4';
            document.getElementById('dspBtnStyle').value = 'gold';
            document.getElementById('chkB2bRate').checked = true;
            document.getElementById('chkMoq').checked = true;
            document.getElementById('chkDepotStock').checked = true;
        } else if (type === 'reseller') {
            document.getElementById('dspBtnStyle').value = 'emerald';
            document.getElementById('chkMargin').checked = true;
            document.getElementById('chkB2bRate').checked = true;
        } else if (type === 'retailer') {
            document.getElementById('dspDeskCols').value = '3';
            document.getElementById('dspBtnStyle').value = 'pale-gold';
            document.getElementById('dspCardRadius').value = '12px';
        } else {
            document.getElementById('dspDeskCols').value = '4';
            document.getElementById('dspBtnStyle').value = 'emerald';
        }

        this.renderContextCards();
        if (window.DT_CATALOGUE) {
            window.DT_CATALOGUE.showToast(`Switched Audience to ${this.userNames[type]}!`);
        }
    },

    setPlacement: function (place) {
        this.currentPlacement = place;
        document.querySelectorAll('.dt-subnav-pill').forEach((pill) => pill.classList.remove('active'));
        const activePill = document.getElementById('sub-' + place);
        if (activePill) activePill.classList.add('active');

        this.renderContextCards();
        if (window.DT_CATALOGUE) {
            window.DT_CATALOGUE.showToast(`Placement: ${this.placementNames[place]}!`);
        }
    },

    renderContextCards: function () {
        const grid = document.getElementById('simulatedGrid');
        if (!grid) return;

        const badgeEl = document.getElementById('liveContextBadge');
        if (badgeEl) {
            badgeEl.innerHTML = `${this.userNames[this.currentUserType]} <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="display:inline-block; vertical-align:middle; margin:0 4px;"><polyline points="9 18 15 12 9 6"></polyline></svg> ${this.placementNames[this.currentPlacement]}`;
        }

        const cards = grid.querySelectorAll('.dt-sim-card');
        cards.forEach((card) => {
            const pillBox = card.querySelector('.sim-context-pill');
            const btnText = card.querySelector('.sim-btn-text');
            const priceVal = card.getAttribute('data-price') || '2,850';
            const numPrice = parseInt(priceVal);

            if (pillBox) pillBox.style.display = 'block';

            // User-Wise & Placement Content
            if (this.currentUserType === 'wholesaler') {
                if (pillBox) {
                    pillBox.style.background = '#FAF5E8';
                    pillBox.style.border = '1px solid #D4AF37';
                    pillBox.style.color = '#181512';
                    pillBox.style.padding = '4px 6px';
                    pillBox.style.borderRadius = '4px';
                    pillBox.innerHTML = `<div>1–3 Pcs: <strong>₹${numPrice.toLocaleString()}</strong> • 4+ Pcs: <strong style="color:#15803D;">₹${Math.round(numPrice * 0.9).toLocaleString()}</strong> • 12+ Lot: <strong style="color:#8A681F;">₹${Math.round(numPrice * 0.84).toLocaleString()}</strong></div>`;
                }
                if (btnText) btnText.textContent = '+ Order Wholesale Master Lot';
            } else if (this.currentUserType === 'reseller') {
                if (pillBox) {
                    pillBox.style.background = '#EFF6FF';
                    pillBox.style.border = '1px solid #93C5FD';
                    pillBox.style.color = '#1D4ED8';
                    pillBox.style.padding = '4px 6px';
                    pillBox.style.borderRadius = '4px';
                    pillBox.innerHTML = `<div>Wholesale ₹${numPrice.toLocaleString()} • Resale Profit: <strong style="color:#15803D;">+₹${Math.round(numPrice * 0.6).toLocaleString()} / Pc</strong></div>`;
                }
                if (btnText) btnText.textContent = 'Share on WhatsApp with My Margin';
            } else if (this.currentUserType === 'retailer') {
                if (pillBox) {
                    pillBox.style.background = '#FDFBF7';
                    pillBox.style.border = '1px solid #D4AF37';
                    pillBox.style.color = '#8A681F';
                    pillBox.style.padding = '4px 6px';
                    pillBox.style.borderRadius = '4px';
                    pillBox.innerHTML = `<div>Surat Central Depot Ready • Boutique Pack • GST Input</div>`;
                }
                if (btnText) btnText.textContent = 'Add Boutique Pack to PO';
            } else {
                // Customer Placement Specific Content
                if (this.currentPlacement === 'home-trending') {
                    if (pillBox) {
                        pillBox.style.background = '#FEF3C7';
                        pillBox.style.border = '1px solid #F59E0B';
                        pillBox.style.color = '#92400E';
                        pillBox.style.padding = '3px 6px';
                        pillBox.style.borderRadius = '4px';
                        pillBox.innerHTML = `Trending #1 in Surat Silk Hub`;
                    }
                    if (btnText)
                        btnText.innerHTML =
                            'Explore Trending Collection <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle; margin-left:4px;"><polyline points="9 18 15 12 9 6"></polyline></svg>';
                } else if (this.currentPlacement === 'home-new') {
                    if (pillBox) {
                        pillBox.style.background = '#FAF5E8';
                        pillBox.style.border = '1px solid #D4AF37';
                        pillBox.style.color = '#8A681F';
                        pillBox.style.padding = '3px 6px';
                        pillBox.style.borderRadius = '4px';
                        pillBox.innerHTML = `Fresh Weaver Stock 2026`;
                    }
                    if (btnText)
                        btnText.innerHTML =
                            'View New Arrival Details <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle; margin-left:4px;"><polyline points="9 18 15 12 9 6"></polyline></svg>';
                } else if (this.currentPlacement === 'home-sale') {
                    if (pillBox) {
                        pillBox.style.background = '#DCFCE7';
                        pillBox.style.border = '1px solid #16A34A';
                        pillBox.style.color = '#166534';
                        pillBox.style.padding = '3px 6px';
                        pillBox.style.borderRadius = '4px';
                        pillBox.innerHTML = `Festive Special Deal (Save 43%)`;
                    }
                    if (btnText) btnText.textContent = 'Claim Festive Discount Now';
                } else if (this.currentPlacement === 'home-recent') {
                    if (pillBox) {
                        pillBox.style.background = '#F1F5F9';
                        pillBox.style.border = '1px solid #CBD5E1';
                        pillBox.style.color = '#475569';
                        pillBox.style.padding = '3px 6px';
                        pillBox.style.borderRadius = '4px';
                        pillBox.innerHTML = `Viewed Today • In Stock (Surat Hub)`;
                    }
                    if (btnText) btnText.textContent = 'Instant 1-Tap Reorder';
                } else if (this.currentPlacement === 'home-rec') {
                    if (pillBox) {
                        pillBox.style.background = '#FAF5E8';
                        pillBox.style.border = '1px solid #D4AF37';
                        pillBox.style.color = '#8A681F';
                        pillBox.style.padding = '3px 6px';
                        pillBox.style.borderRadius = '4px';
                        pillBox.innerHTML = `98% AI Match for Your Boutique`;
                    }
                    if (btnText) btnText.textContent = 'Order Recommended Piece';
                } else if (this.currentPlacement === 'single') {
                    if (pillBox) {
                        pillBox.style.background = '#EFF6FF';
                        pillBox.style.border = '1px solid #93C5FD';
                        pillBox.style.color = '#1D4ED8';
                        pillBox.style.padding = '3px 6px';
                        pillBox.style.borderRadius = '4px';
                        pillBox.innerHTML = `Frequently Bundled with Blouse Piece`;
                    }
                    if (btnText) btnText.textContent = '+ Add Matching Saree Bundle';
                } else {
                    if (pillBox) pillBox.style.display = 'none';
                    if (btnText) btnText.textContent = 'WhatsApp Wholesale Lot';
                }
            }
        });

        this.updatePreview();
    },

    switchDevice: function (device) {
        this.currentDevice = device;
        const btnDesk = document.getElementById('btnDspDesk');
        const btnMob = document.getElementById('btnDspMob');
        const grid = document.getElementById('simulatedGrid');

        if (device === 'mob') {
            if (btnDesk) btnDesk.classList.remove('active');
            if (btnMob) btnMob.classList.add('active');
            if (grid) {
                grid.style.maxWidth = '380px';
                grid.style.margin = '0 auto';
            }
        } else {
            if (btnMob) btnMob.classList.remove('active');
            if (btnDesk) btnDesk.classList.add('active');
            if (grid) {
                grid.style.maxWidth = '100%';
                grid.style.margin = '0';
            }
        }
        this.updateCustomerStyles();
        if (window.DT_CATALOGUE) {
            window.DT_CATALOGUE.showToast(
                `Switched Live Simulator to ${device === 'mob' ? 'Mobile App' : 'Desktop Grid'} Mode!`
            );
        }
    },

    updatePreview: function () {
        this.updateCustomerStyles();
    },

    updateCustomerStyles: function () {
        const grid = document.getElementById('simulatedGrid');
        if (!grid) return;

        const tagStyle = document.getElementById('dspTagStyle')?.value || 'uppercase-gold';
        const nameStyle = document.getElementById('dspNameStyle')?.value || 'bold-1line';
        const priceStyle = document.getElementById('dspPriceStyle')?.value || 'emerald-price';
        const iconStyle = document.getElementById('dspIconStyle')?.value || 'glassmorphic';
        const btnStyleOpt = document.getElementById('dspBtnStyleOption')?.value || 'emerald-whatsapp';
        const btnSizeOpt = document.getElementById('dspBtnSizeOption')?.value || '28px';
        const radiusOpt = document.getElementById('dspCardRadiusOption')?.value || '8px';
        const gridColsOpt = document.getElementById('dspGridColsOption')?.value || '4-2';

        // 1. Responsive Columns
        const [dCols, mCols] = gridColsOpt.split('-');
        if (this.currentDevice === 'desk') {
            grid.style.gridTemplateColumns = `repeat(${dCols}, 1fr)`;
        } else {
            grid.style.gridTemplateColumns = `repeat(${mCols}, 1fr)`;
        }

        // 2. Visibility Checkboxes
        const chkSilkMark = document.getElementById('chkSilkMark')?.checked ?? true;
        const chkDepot = document.getElementById('chkDepotStock')?.checked ?? true;
        const chkUrgency = document.getElementById('chkUrgency')?.checked ?? true;
        const chkNewBadge = document.getElementById('chkNewBadge')?.checked ?? true;
        const chkBridalBadge = document.getElementById('chkBridalBadge')?.checked ?? true;
        const chkCatTag = document.getElementById('chkCatTag')?.checked ?? true;
        const chkWishlist = document.getElementById('chkWishlist')?.checked ?? true;
        const chkPhotoShare = document.getElementById('chkPhotoShare')?.checked ?? true;
        const chkRating = document.getElementById('chkRating')?.checked ?? true;
        const chkColorsSizes = document.getElementById('chkColorsSizes')?.checked ?? true;

        const cards = grid.querySelectorAll('.dt-sim-card');
        cards.forEach((card) => {
            // Card Corner Radius & Theme
            card.style.borderRadius = radiusOpt;
            card.style.border = '1px solid #D4AF37';
            card.style.boxShadow = '0 4px 14px rgba(212,175,55,0.12)';

            const imgWrap = card.querySelector('.card-image-wrap');
            if (imgWrap) imgWrap.style.borderRadius = `${radiusOpt} ${radiusOpt} 0 0`;

            // 1. Tag Style
            const fabricTag = card.querySelector('.sim-fabric-tag');
            if (fabricTag) {
                if (tagStyle === 'uppercase-gold') {
                    fabricTag.style.color = '#8A681F';
                    fabricTag.style.textTransform = 'uppercase';
                } else if (tagStyle === 'uppercase-obsidian') {
                    fabricTag.style.color = '#181512';
                    fabricTag.style.textTransform = 'uppercase';
                } else if (tagStyle === 'uppercase-emerald') {
                    fabricTag.style.color = '#15803D';
                    fabricTag.style.textTransform = 'uppercase';
                } else {
                    fabricTag.style.color = '#64748b';
                    fabricTag.style.textTransform = 'capitalize';
                }
            }

            // 2. Name Typography
            const nameEl = card.querySelector('.sim-product-name');
            if (nameEl) {
                if (nameStyle === 'bold-2line') {
                    nameEl.style.fontSize = '0.82rem';
                    nameEl.style.fontWeight = '700';
                    nameEl.style.whiteSpace = 'normal';
                    nameEl.style.display = '-webkit-box';
                    nameEl.style.webkitLineClamp = '2';
                    nameEl.style.webkitBoxOrient = 'vertical';
                } else if (nameStyle === 'extrabold-1line') {
                    nameEl.style.fontSize = '0.90rem';
                    nameEl.style.fontWeight = '800';
                    nameEl.style.whiteSpace = 'nowrap';
                    nameEl.style.display = 'block';
                } else if (nameStyle === 'compact-1line') {
                    nameEl.style.fontSize = '0.76rem';
                    nameEl.style.fontWeight = '700';
                    nameEl.style.whiteSpace = 'nowrap';
                    nameEl.style.display = 'block';
                } else {
                    nameEl.style.fontSize = '0.82rem';
                    nameEl.style.fontWeight = '700';
                    nameEl.style.whiteSpace = 'nowrap';
                    nameEl.style.display = 'block';
                }
            }

            // 3. Price & Sale Pill Style
            const priceVal = card.querySelector('.sim-price-value');
            const discountPill = card.querySelector('.sim-discount-pill');
            if (priceVal) {
                if (priceStyle === 'emerald-price') {
                    priceVal.style.color = '#15803D';
                    priceVal.style.fontSize = '0.95rem';
                } else if (priceStyle === 'obsidian-price') {
                    priceVal.style.color = '#181512';
                    priceVal.style.fontSize = '0.95rem';
                } else if (priceStyle === 'gold-price') {
                    priceVal.style.color = '#8A681F';
                    priceVal.style.fontSize = '0.95rem';
                } else if (priceStyle === 'large-emerald') {
                    priceVal.style.color = '#15803D';
                    priceVal.style.fontSize = '1.10rem';
                }
            }
            if (discountPill) {
                if (priceStyle === 'large-emerald') {
                    discountPill.style.background = '#FEE2E2';
                    discountPill.style.color = '#DC2626';
                } else if (priceStyle === 'gold-price') {
                    discountPill.style.background = '#FAF5E8';
                    discountPill.style.color = '#8A681F';
                } else {
                    discountPill.style.background = '#DCFCE7';
                    discountPill.style.color = '#15803D';
                }
            }

            // 4. Icon Styles & Visibility
            const wishBtn = card.querySelector('.sim-wishlist-btn');
            const shareBtn = card.querySelector('.sim-share-btn');
            const ratingRow = card.querySelector('.sim-rating');
            const catTagEl = card.querySelector('.sim-cat-tag');
            const colorsRow = card.querySelector('.sim-colors-sizes');

            if (wishBtn) {
                wishBtn.style.display =
                    chkWishlist && iconStyle !== 'stars-only' && iconStyle !== 'minimal-clean' ? 'flex' : 'none';
            }
            if (shareBtn) {
                shareBtn.style.display =
                    chkPhotoShare &&
                    iconStyle !== 'wishlist-only' &&
                    iconStyle !== 'stars-only' &&
                    iconStyle !== 'minimal-clean'
                        ? 'flex'
                        : 'none';
            }
            if (ratingRow) {
                ratingRow.style.display = chkRating && iconStyle !== 'minimal-clean' ? 'flex' : 'none';
            }
            if (catTagEl) {
                catTagEl.style.display = chkCatTag ? 'block' : 'none';
            }
            if (colorsRow) {
                colorsRow.style.display = chkColorsSizes ? 'flex' : 'none';
            }

            // Badges
            card.querySelectorAll('.card-badge.badge-heritage').forEach(
                (el) => (el.style.display = chkSilkMark ? 'inline-block' : 'none')
            );
            card.querySelectorAll('.card-badge.badge-trending').forEach(
                (el) => (el.style.display = chkUrgency ? 'inline-block' : 'none')
            );
            card.querySelectorAll('.card-badge.badge-new').forEach(
                (el) => (el.style.display = chkNewBadge ? 'inline-block' : 'none')
            );
            card.querySelectorAll('.card-badge.badge-bridal').forEach(
                (el) => (el.style.display = chkBridalBadge ? 'inline-block' : 'none')
            );
            card.querySelectorAll('.card-badge.badge-bestseller').forEach(
                (el) => (el.style.display = chkDepot ? 'inline-block' : 'none')
            );

            // 5. Button Styles
            const actionBtn = card.querySelector('.sim-action-btn');
            const btnText = card.querySelector('.sim-btn-text');
            if (actionBtn) {
                actionBtn.style.height = btnSizeOpt;
                actionBtn.style.borderRadius = radiusOpt === '0px' ? '0px' : btnSizeOpt === '34px' ? '8px' : '6px';

                actionBtn.classList.remove('emerald', 'gold', 'pale-gold');
                if (btnStyleOpt === 'emerald-whatsapp') {
                    actionBtn.classList.add('emerald');
                    if (btnText) btnText.textContent = 'WhatsApp Wholesale Lot';
                } else if (btnStyleOpt === 'gold-master') {
                    actionBtn.classList.add('gold');
                    if (btnText) btnText.textContent = '1-Click WhatsApp Enquiry';
                } else if (btnStyleOpt === 'pale-gold-pill') {
                    actionBtn.classList.add('pale-gold');
                    if (btnText) btnText.textContent = '+ Add to Bag / Cart';
                } else if (btnStyleOpt === 'obsidian-btn') {
                    actionBtn.style.background = 'linear-gradient(135deg, #181512 0%, #2A241E 100%)';
                    actionBtn.style.color = '#D4AF37';
                    actionBtn.style.border = '1px solid #8A681F';
                    if (btnText)
                        btnText.innerHTML =
                            'View Saree Details <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block; vertical-align:middle; margin-left:4px;"><polyline points="9 18 15 12 9 6"></polyline></svg>';
                }
            }
        });

        // Update Live Header Parameters
        const pills = document.getElementById('liveParamPills');
        if (pills) {
            pills.textContent = `${dCols} Cols Desk • ${mCols} Cols Mob • ${btnSizeOpt} Button • ${radiusOpt} Radius`;
        }

        // Pulse Green Sync Indicator
        const pulse = document.getElementById('liveSyncPulse');
        if (pulse) {
            pulse.style.transform = 'scale(1.4)';
            setTimeout(() => {
                pulse.style.transform = 'scale(1)';
            }, 200);
        }
    },

    toggleSection: function (bodyId, headerEl) {
        const body = document.getElementById(bodyId);
        if (!body) return;

        const isCollapsed = body.classList.toggle('collapsed');
        if (headerEl) {
            headerEl.classList.toggle('active', !isCollapsed);
            const sign = headerEl.querySelector('.dt-collapse-sign');
            const text = headerEl.querySelector('.dt-collapse-text');
            if (sign) sign.textContent = isCollapsed ? '+' : '−';
            if (text) text.textContent = isCollapsed ? 'Expand' : 'Collapse';
        }
    },

    expandAll: function () {
        for (let i = 1; i <= 4; i++) {
            const body = document.getElementById('sec-body-' + i);
            if (body) body.classList.remove('collapsed');
        }
        document.querySelectorAll('.dt-accordion-header').forEach((header) => {
            header.classList.add('active');
            const sign = header.querySelector('.dt-collapse-sign');
            const text = header.querySelector('.dt-collapse-text');
            if (sign) sign.textContent = '−';
            if (text) text.textContent = 'Collapse';
        });
        if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast('Expanded all Display Setting sections!');
    },

    collapseAll: function () {
        for (let i = 1; i <= 4; i++) {
            const body = document.getElementById('sec-body-' + i);
            if (body) body.classList.add('collapsed');
        }
        document.querySelectorAll('.dt-accordion-header').forEach((header) => {
            header.classList.remove('active');
            const sign = header.querySelector('.dt-collapse-sign');
            const text = header.querySelector('.dt-collapse-text');
            if (sign) sign.textContent = '+';
            if (text) text.textContent = 'Expand';
        });
        if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast('Collapsed all Display Setting sections!');
    },

    toggleSubGroup: function (grpId, btn) {
        const grp = document.getElementById(grpId);
        if (!grp) return;
        if (grp.style.display === 'none') {
            grp.style.display = 'grid';
            if (btn) btn.textContent = '− Minimize';
        } else {
            grp.style.display = 'none';
            if (btn) btn.textContent = '+ Expand';
        }
    },

    filterCards: function (query) {
        const grid = document.getElementById('simulatedGrid');
        if (!grid) return;
        const q = (query || '').toLowerCase().trim();
        const cards = grid.querySelectorAll('.dt-sim-card');
        let matchCount = 0;

        cards.forEach((card) => {
            const text = card.textContent.toLowerCase();
            const sku = (card.getAttribute('data-badge') || '').toLowerCase();
            if (!q || text.includes(q) || sku.includes(q)) {
                card.style.display = 'flex';
                matchCount++;
            } else {
                card.style.display = 'none';
            }
        });

        const pagInfo = document.getElementById('livePaginationInfo');
        if (pagInfo) {
            pagInfo.innerHTML = `Showing <strong>${matchCount}</strong> matched preview products (Filter: "${query}")`;
        }
    },

    applyPreset: function (preset) {
        if (preset === 'b2b') {
            const chkRating = document.getElementById('chkRating');
            if (chkRating) chkRating.checked = true;
            const chkB2b = document.getElementById('chkB2bRate');
            if (chkB2b) chkB2b.checked = true;
            const chkMargin = document.getElementById('chkMargin');
            if (chkMargin) chkMargin.checked = true;
            const chkWhatsApp = document.getElementById('chkWhatsApp');
            if (chkWhatsApp) chkWhatsApp.checked = true;
            const chkSilkMark = document.getElementById('chkSilkMark');
            if (chkSilkMark) chkSilkMark.checked = true;
            const chkDepot = document.getElementById('chkDepotStock');
            if (chkDepot) chkDepot.checked = true;
            const chkMoq = document.getElementById('chkMoq');
            if (chkMoq) chkMoq.checked = true;
            const chkUrgency = document.getElementById('chkUrgency');
            if (chkUrgency) chkUrgency.checked = true;

            const dCols = document.getElementById('dspDeskCols');
            if (dCols) dCols.value = '4';
            const mCols = document.getElementById('dspMobCols');
            if (mCols) mCols.value = '2';
            const ratio = document.getElementById('dspRatio');
            if (ratio) ratio.value = '3-4';
            const theme = document.getElementById('dspCardTheme');
            if (theme) theme.value = 'gold-border';
            const bStyle = document.getElementById('dspBtnStyle');
            if (bStyle) bStyle.value = 'emerald';
            const bSize = document.getElementById('dspBtnSize');
            if (bSize) bSize.value = 'normal';
            const radius = document.getElementById('dspCardRadius');
            if (radius) radius.value = '8px';

            this.updatePreview();
            this.switchPortal('shop');
            if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast('Applied Surat B2B Wholesale Preset!');
        } else if (preset === 'boutique') {
            const chkRating = document.getElementById('chkRating');
            if (chkRating) chkRating.checked = true;
            const chkB2b = document.getElementById('chkB2bRate');
            if (chkB2b) chkB2b.checked = false;
            const chkMargin = document.getElementById('chkMargin');
            if (chkMargin) chkMargin.checked = false;
            const chkWhatsApp = document.getElementById('chkWhatsApp');
            if (chkWhatsApp) chkWhatsApp.checked = true;
            const chkSilkMark = document.getElementById('chkSilkMark');
            if (chkSilkMark) chkSilkMark.checked = true;
            const chkDepot = document.getElementById('chkDepotStock');
            if (chkDepot) chkDepot.checked = false;
            const chkMoq = document.getElementById('chkMoq');
            if (chkMoq) chkMoq.checked = false;
            const chkUrgency = document.getElementById('chkUrgency');
            if (chkUrgency) chkUrgency.checked = true;

            const dCols = document.getElementById('dspDeskCols');
            if (dCols) dCols.value = '3';
            const mCols = document.getElementById('dspMobCols');
            if (mCols) mCols.value = '1';
            const ratio = document.getElementById('dspRatio');
            if (ratio) ratio.value = '4-5';
            const theme = document.getElementById('dspCardTheme');
            if (theme) theme.value = 'gold-border';
            const bStyle = document.getElementById('dspBtnStyle');
            if (bStyle) bStyle.value = 'gold';
            const bSize = document.getElementById('dspBtnSize');
            if (bSize) bSize.value = 'large';
            const radius = document.getElementById('dspCardRadius');
            if (radius) radius.value = '12px';

            this.updatePreview();
            this.switchPortal('home');
            if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast('Applied Luxury Boutique Preset!');
        }
    },
};

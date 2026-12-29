/**
 * collections.js — Curated Collections Interactive Controller
 * DT Brand's & Jai Hanuman Tex
 */
window.DT_COLLECTIONS = {
    _esc: function (s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    },

    addProductToCollection: function (id, title, sku, price, img) {
        const list = document.getElementById('assignedProductsList');
        if (!list) return;

        const emptyNote = list.querySelector('.dt-assign-empty');
        if (emptyNote) emptyNote.remove();

        const existing = document.getElementById(`assigned-prod-${id}`);
        if (existing) {
            if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast(`"${title}" is already in this collection`);
            return;
        }

        const item = document.createElement('div');
        item.className = 'dt-assign-item';
        item.id = `assigned-prod-${id}`;
        item.setAttribute('data-prod-id', String(id));
        item.style.animation = 'fadeIn 0.2s ease-out';
        const safeImg = this._esc(img || '/assets/images/no-image.svg');
        const safeTitle = this._esc(title);
        const safeSku = this._esc(sku);
        const safePrice = this._esc(price);
        item.innerHTML = `
            <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                <img src="${safeImg}" onerror="this.onerror=null;this.src='/assets/images/no-image.svg';" style="width:28px; height:28px; border-radius:4px; object-fit:cover; flex-shrink:0;">
                <div style="min-width:0;">
                    <strong>${safeTitle}</strong>
                    <div style="font-size:10px; color:#64748b;">${safeSku} • ${safePrice}</div>
                </div>
            </div>
            <button type="button" class="dt-btn-action-sm danger" style="height:22px; padding:0 6px; font-size:10px; flex-shrink:0;">Remove</button>
        `;
        item.querySelector('button').onclick = () => {
            this.removeProductFromCollection(`assigned-prod-${id}`, title);
        };
        list.appendChild(item);

        if (window.DT_CATALOGUE) {
            window.DT_CATALOGUE.showToast(`Added "${title}" to collection`);
        }
    },

    removeProductFromCollection: function (elementId, title) {
        const el = document.getElementById(elementId);
        if (el) {
            el.style.transition = 'all 0.2s ease';
            el.style.opacity = '0';
            el.style.transform = 'scale(0.95)';
            setTimeout(() => {
                el.remove();
                if (window.DT_CATALOGUE) {
                    window.DT_CATALOGUE.showToast(`Removed "${title}" from collection`);
                }
            }, 200);
        }
    },

    toggleFeatured: function (btn, id, title) {
        const csrf =
            window.DT_ADMIN_CSRF_TOKEN ||
            window.DT_CSRF_TOKEN ||
            document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
            '';
        const headers = { 'Content-Type': 'application/json' };
        if (csrf) headers['X-CSRF-Token'] = csrf;

        fetch('/api/content.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: headers,
            body: JSON.stringify({ action: 'toggle_collection', id: Number(id) }),
        })
            .then(async (r) => ({ ok: r.ok, res: await r.json().catch(() => ({})) }))
            .then(({ ok, res }) => {
                if (!ok || !res || !res.success) {
                    if (window.DT_CATALOGUE)
                        window.DT_CATALOGUE.showToast(
                            (res && (res.message || res.error)) || 'Could not update collection.'
                        );
                    return;
                }
                const isFeat = !!res.is_featured;
                btn.className = `dt-badge ${isFeat ? 'gold' : 'blue'}`;
                btn.textContent = isFeat ? 'Featured' : 'Standard';
                if (window.DT_CATALOGUE) {
                    window.DT_CATALOGUE.showToast(
                        res.message || (isFeat ? `Marked "${title}" as Featured` : `Removed "${title}" from Featured`)
                    );
                }
            })
            .catch(() => {
                if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast('Network error updating collection.');
            });
    },

    saveCollectionForm: function (e) {
        if (e) e.preventDefault();
        const id = Number(document.getElementById('collId')?.value || 0);
        const title = (document.getElementById('collTitle')?.value || '').trim();
        const slug = (document.getElementById('collSlug')?.value || '').trim();
        const tagline = (document.getElementById('collTagline')?.value || '').trim();
        const description = (document.getElementById('collDesc')?.value || '').trim();
        const startDate = (document.getElementById('collStartDate')?.value || '').trim();
        const endDate = (document.getElementById('collEndDate')?.value || '').trim();
        const activeChk = document.getElementById('collActiveChk');
        const featuredChk = document.getElementById('collFeaturedChk');
        const imgPreview = document.getElementById('collBannerPreview');
        const imgHidden = document.getElementById('collImageUrl');

        if (imgPreview && imgPreview.dataset.uploading === '1') {
            if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast('Please wait for banner upload to finish...');
            return false;
        }
        if (!title) {
            if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast('Please enter Collection Title');
            return false;
        }
        const productIds = Array.from(document.querySelectorAll('#assignedProductsList .dt-assign-item'))
            .map((el) => Number(el.getAttribute('data-prod-id') || String(el.id || '').replace(/[^0-9]/g, '')))
            .filter((n) => n > 0);
        const rawHidden = imgHidden ? String(imgHidden.value || '').trim() : '';
        const rawSrc = imgPreview ? String(imgPreview.getAttribute('src') || '').trim() : '';
        const imageUrl =
            rawHidden && !rawHidden.startsWith('data:')
                ? rawHidden
                : rawSrc && !rawSrc.startsWith('data:')
                  ? rawSrc
                  : '/assets/images/no-image.svg';

        const payload = {
            action: id > 0 ? 'update_collection' : 'create_collection',
            id: id,
            title: title,
            slug: slug,
            tagline: tagline,
            description: description,
            image_url: imageUrl,
            product_ids: productIds,
            start_date: startDate,
            end_date: endDate,
            status: !activeChk || activeChk.checked ? 'active' : 'inactive',
            is_featured: featuredChk && featuredChk.checked ? 1 : 0,
        };

        const csrf2 =
            window.DT_ADMIN_CSRF_TOKEN ||
            window.DT_CSRF_TOKEN ||
            document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
            '';
        const headers2 = { 'Content-Type': 'application/json' };
        if (csrf2) headers2['X-CSRF-Token'] = csrf2;

        fetch('/api/content.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: headers2,
            body: JSON.stringify(payload),
        })
            .then(async (r) => ({ ok: r.ok, res: await r.json().catch(() => ({})) }))
            .then(({ ok, res }) => {
                if (!ok || !res || !res.success) {
                    if (window.DT_CATALOGUE)
                        window.DT_CATALOGUE.showToast(
                            (res && (res.message || res.error)) || 'Failed to save collection.'
                        );
                    return;
                }
                if (window.DT_CATALOGUE)
                    window.DT_CATALOGUE.showToast(res.message || 'Collection saved to database!', 'gold');
                setTimeout(() => {
                    window.location.href = '/admin/catalogue/collections/';
                }, 600);
            })
            .catch(() => {
                if (window.DT_CATALOGUE) window.DT_CATALOGUE.showToast('Network error saving collection.');
            });
        return false;
    },
};

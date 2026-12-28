/**
 * DT Brand's API Domain Module: Taxonomy & Variants
 * Owns: /api/categories.php, /api/brands.php, /api/attributes.php, /api/variants.php
 */

import {
    buildLiveCatalogTaxonomy,
    bumpCatalogCacheVersion,
    jsonResponse,
    logAudit,
    readRequestBody,
    safeParseJsonArray,
    slugify,
} from '../utils.js';
import { storeCloudObject } from '../storage.js';

export async function handleTaxonomyRoutes(request, url, env, session, path, deps) {
    const { requireAdmin } = deps;
    if (path === '/api/categories.php' || path === '/api/categories' || path === '/api/categories/index.php') {
        if (request.method === 'POST' || request.method === 'DELETE') {
            const deny = requireAdmin(session, 'manage categories');
            if (deny) return deny;
            const body = await readRequestBody(request);
            const action = String(body.action || (request.method === 'DELETE' ? 'delete' : 'create')).trim();
            const targetId = Number(body.id || url.searchParams.get('id') || 0);

            if (action === 'create_subcategory') {
                const name = String(body.name || '').trim();
                let categoryId = Number(body.category_id || 0);
                if (!categoryId && (body.category || body.category_name)) {
                    const f = await env.DB.prepare(
                        'SELECT id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                    )
                        .bind(String(body.category || body.category_name))
                        .first();
                    if (f) categoryId = Number(f.id);
                }
                if (!name || categoryId <= 0) {
                    return jsonResponse(
                        { success: false, message: 'Subcategory name and parent category required.' },
                        400
                    );
                }
                const parent = await env.DB.prepare('SELECT id, name, slug FROM categories WHERE id = ? LIMIT 1')
                    .bind(categoryId)
                    .first();
                if (!parent) {
                    return jsonResponse(
                        { success: false, message: `Parent category #${categoryId} does not exist.` },
                        400
                    );
                }
                const existingSub = await env.DB.prepare(
                    'SELECT id, name, slug FROM subcategories WHERE category_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                )
                    .bind(categoryId, name)
                    .first();
                if (existingSub) {
                    return jsonResponse({
                        success: true,
                        already_existed: true,
                        id: Number(existingSub.id),
                        name: existingSub.name,
                        slug: existingSub.slug,
                        category_id: categoryId,
                        category_name: parent.name,
                        message: `Subcategory "${existingSub.name}" already exists under ${parent.name}.`,
                    });
                }

                const rawSubSlug = String(body.slug || '').trim();
                const subSlug = slugify(rawSubSlug || name) || `subcat-${Date.now()}`;
                const parentSlug = slugify(parent.slug || parent.name || '');
                const baseSlug = !rawSubSlug && parentSlug ? `${parentSlug}-${subSlug}` : subSlug;
                let candidateSlug = baseSlug;
                for (let n = 2; n < 200; n++) {
                    const clash = await env.DB.prepare('SELECT id FROM subcategories WHERE slug = ? LIMIT 1')
                        .bind(candidateSlug)
                        .first()
                        .catch(() => null);
                    if (!clash) break;
                    candidateSlug = `${baseSlug}-${n}`;
                }

                const parseTaxBool = (v) =>
                    v === true ||
                    v === 1 ||
                    ['1', 'true', 'yes', 'on'].includes(
                        String(v ?? '')
                            .trim()
                            .toLowerCase()
                    );
                const subImg = String(body.image || '').trim();
                const subBan = String(body.banner_image || subImg || '').trim();
                const subFeat = parseTaxBool(body.is_featured) ? 1 : 0;
                const subStatus =
                    String(body.status || 'active')
                        .trim()
                        .toLowerCase() === 'inactive'
                        ? 'inactive'
                        : 'active';
                const subDesc = String(body.description || '').trim();
                const subOrd = Math.max(0, Number(body.display_order ?? 1) || 1);
                const subStyle = String(body.display_style || 'Grid').trim() || 'Grid';
                const ins = await env.DB.prepare(
                    'INSERT INTO subcategories (category_id, name, slug, description, image, banner_image, display_order, is_featured, display_style, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        categoryId,
                        name,
                        candidateSlug,
                        subDesc,
                        subImg,
                        subBan,
                        subOrd,
                        subFeat,
                        subStyle,
                        subStatus
                    )
                    .run();
                bumpCatalogCacheVersion();
                return jsonResponse(
                    {
                        success: true,
                        id: Number(ins.meta?.last_row_id || 0),
                        name,
                        slug: candidateSlug,
                        category_id: categoryId,
                        category_name: parent.name,
                        parent_name: parent.name,
                        description: subDesc,
                        image: subImg,
                        banner_image: subBan,
                        display_order: subOrd,
                        is_featured: subFeat,
                        display_style: subStyle,
                        status: subStatus,
                        message: `Subcategory "${name}" created under ${parent.name}.`,
                    },
                    201
                );
            }

            if (action === 'update_subcategory' && targetId > 0) {
                const curSub = await env.DB.prepare('SELECT * FROM subcategories WHERE id = ? LIMIT 1')
                    .bind(targetId)
                    .first();
                if (!curSub) {
                    return jsonResponse({ success: false, message: 'Subcategory not found.' }, 404);
                }
                const parseTaxBool = (v) =>
                    v === true ||
                    v === 1 ||
                    ['1', 'true', 'yes', 'on'].includes(
                        String(v ?? '')
                            .trim()
                            .toLowerCase()
                    );
                const nextSubName = String(body.name ?? curSub.name).trim();
                let nextCatId = Number(body.category_id || curSub.category_id || 0);
                if (!Number(body.category_id || 0) && (body.category || body.category_name)) {
                    const pRow = await env.DB.prepare(
                        'SELECT id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                    )
                        .bind(String(body.category || body.category_name))
                        .first();
                    if (pRow) nextCatId = Number(pRow.id);
                }
                const parentRow = await env.DB.prepare('SELECT id, name FROM categories WHERE id = ? LIMIT 1')
                    .bind(nextCatId)
                    .first();
                if (!parentRow) {
                    return jsonResponse(
                        { success: false, message: `Parent category #${nextCatId} does not exist.` },
                        400
                    );
                }
                const nextSubSlug = slugify(body.slug || nextSubName || curSub.slug);
                const nextDesc =
                    body.description !== undefined ? String(body.description).trim() : String(curSub.description || '');
                const nextStatus = body.status
                    ? String(body.status).trim().toLowerCase() === 'inactive'
                        ? 'inactive'
                        : 'active'
                    : String(curSub.status || 'active');
                const nextImg = body.image !== undefined ? String(body.image).trim() : String(curSub.image || '');
                const nextBan =
                    body.banner_image !== undefined
                        ? String(body.banner_image).trim()
                        : String(curSub.banner_image || nextImg || '');
                const nextOrd =
                    body.display_order !== undefined
                        ? Math.max(0, Number(body.display_order) || 1)
                        : Number(curSub.display_order || 1);
                const nextFeat =
                    body.is_featured !== undefined
                        ? parseTaxBool(body.is_featured)
                            ? 1
                            : 0
                        : Number(curSub.is_featured || 0);
                const nextStyle =
                    body.display_style !== undefined
                        ? String(body.display_style).trim() || 'Grid'
                        : String(curSub.display_style || 'Grid');
                await env.DB.prepare(
                    "UPDATE subcategories SET category_id = ?, name = ?, slug = ?, description = ?, image = ?, banner_image = ?, display_order = ?, is_featured = ?, display_style = ?, status = ?, updated_at = datetime('now') WHERE id = ?"
                )
                    .bind(
                        nextCatId,
                        nextSubName,
                        nextSubSlug,
                        nextDesc,
                        nextImg,
                        nextBan,
                        nextOrd,
                        nextFeat,
                        nextStyle,
                        nextStatus,
                        targetId
                    )
                    .run();
                bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    id: targetId,
                    category_id: nextCatId,
                    category_name: parentRow.name,
                    parent_name: parentRow.name,
                    name: nextSubName,
                    slug: nextSubSlug,
                    description: nextDesc,
                    image: nextImg,
                    banner_image: nextBan,
                    display_order: nextOrd,
                    is_featured: nextFeat,
                    display_style: nextStyle,
                    status: nextStatus,
                    message: 'Subcategory updated in D1.',
                });
            }

            if (action === 'reorder_subcategories') {
                const items = Array.isArray(body.items)
                    ? body.items
                    : safeParseJsonArray(body.items || body.order || '[]');
                for (let i = 0; i < items.length; i++) {
                    const it = items[i];
                    const sid = Number(typeof it === 'object' ? it.id : it);
                    const ord = Number(typeof it === 'object' ? (it.display_order ?? i + 1) : i + 1);
                    if (sid > 0) {
                        await env.DB.prepare('UPDATE subcategories SET display_order = ? WHERE id = ?')
                            .bind(ord, sid)
                            .run();
                    }
                }
                bumpCatalogCacheVersion();
                return jsonResponse({ success: true, message: 'Subcategories reordered in D1.' });
            }

            if (action === 'delete_subcategory' && targetId > 0) {
                await env.DB.prepare('DELETE FROM subcategories WHERE id = ?').bind(targetId).run();
                bumpCatalogCacheVersion();
                return jsonResponse({ success: true, id: targetId, message: 'Subcategory deleted.' });
            }

            if (action === 'reorder') {
                const items = Array.isArray(body.items)
                    ? body.items
                    : safeParseJsonArray(body.items || body.order || '[]');
                for (let i = 0; i < items.length; i++) {
                    const it = items[i];
                    const cid = Number(typeof it === 'object' ? it.id : it);
                    const ord = Number(typeof it === 'object' ? (it.display_order ?? i + 1) : i + 1);
                    if (cid > 0) {
                        await env.DB.prepare('UPDATE categories SET display_order = ? WHERE id = ?')
                            .bind(ord, cid)
                            .run();
                    }
                }
                bumpCatalogCacheVersion();
                return jsonResponse({ success: true, message: 'Categories reordered in D1.' });
            }

            if (action === 'delete' && targetId > 0) {
                const ref = await env.DB.prepare('SELECT COUNT(*) AS c FROM products WHERE category_id = ?')
                    .bind(targetId)
                    .first();
                const refCount = Number(ref?.c || 0);
                if (refCount > 0 && !body.force) {
                    return jsonResponse(
                        {
                            success: false,
                            message: `Category still has ${refCount} product(s). Reassign those products before deleting.`,
                        },
                        400
                    );
                }
                await env.DB.prepare('DELETE FROM subcategories WHERE category_id = ?').bind(targetId).run();
                await env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(targetId).run();
                await logAudit(
                    env,
                    session.admin.email,
                    'category_delete',
                    'category',
                    targetId,
                    'Deleted category',
                    request
                );
                bumpCatalogCacheVersion();
                return jsonResponse({ success: true, id: targetId, message: 'Category deleted.' });
            }

            if (action === 'bulk_delete') {
                const ids = (Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(','))
                    .map((x) => Number(String(x).trim()))
                    .filter((n) => n > 0);
                let deleted = 0;
                let kept = 0;
                for (const cid of ids) {
                    const ref = await env.DB.prepare('SELECT COUNT(*) AS c FROM products WHERE category_id = ?')
                        .bind(cid)
                        .first();
                    if (Number(ref?.c || 0) > 0 && !body.force) {
                        kept += 1;
                        continue;
                    }
                    await env.DB.prepare('DELETE FROM subcategories WHERE category_id = ?').bind(cid).run();
                    await env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(cid).run();
                    deleted += 1;
                }
                if (deleted > 0) bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    affected_count: deleted,
                    kept_count: kept,
                    message:
                        kept > 0
                            ? `Deleted ${deleted} empty categories; ${kept} kept because they still hold products.`
                            : `Deleted ${deleted} categories.`,
                });
            }

            if (action === 'bulk_enable' || action === 'bulk_disable' || action === 'bulk_feature') {
                const ids = (Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(','))
                    .map((x) => Number(String(x).trim()))
                    .filter((n) => n > 0);
                for (const cid of ids) {
                    if (action === 'bulk_enable') {
                        await env.DB.prepare("UPDATE categories SET status = 'active' WHERE id = ?").bind(cid).run();
                    } else if (action === 'bulk_disable') {
                        await env.DB.prepare("UPDATE categories SET status = 'inactive' WHERE id = ?").bind(cid).run();
                    } else {
                        await env.DB.prepare('UPDATE categories SET is_featured = 1 WHERE id = ?').bind(cid).run();
                    }
                }
                if (ids.length > 0) bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    affected_count: ids.length,
                    message: `Updated ${ids.length} categories.`,
                });
            }

            if (action === 'update' && targetId > 0) {
                const cur = await env.DB.prepare('SELECT * FROM categories WHERE id = ? LIMIT 1')
                    .bind(targetId)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Category not found.' }, 404);
                const nextName = String(body.name || cur.name).trim();
                const nextSlug = slugify(body.slug || nextName || cur.slug);
                const nextDesc =
                    body.description !== undefined ? String(body.description) : String(cur.description || '');
                const nextShort =
                    body.short_desc !== undefined ? String(body.short_desc) : String(cur.short_desc || '');
                const nextParent =
                    body.parent_id !== undefined ? Number(body.parent_id || 0) : Number(cur.parent_id || 0);
                const nextImg = body.image ? String(body.image) : String(cur.image || '/assets/images/product1.png');
                const nextBan = body.banner_image
                    ? String(body.banner_image)
                    : String(cur.banner_image || nextImg || '/assets/images/product2.png');
                const nextOrder =
                    body.display_order !== undefined ? Number(body.display_order) : Number(cur.display_order || 1);
                const nextStatus = String(body.status || cur.status || 'active');
                const nextFeat =
                    body.is_featured !== undefined
                        ? body.is_featured
                            ? 1
                            : 0
                        : body.featured !== undefined
                          ? body.featured
                              ? 1
                              : 0
                          : Number(cur.is_featured || 0);
                const nextStyle = String(body.display_style || cur.display_style || 'Banner + Grid');
                const nextShowMenu =
                    body.show_menu !== undefined ? (body.show_menu ? 1 : 0) : Number(cur.show_menu ?? 1);
                const nextShowHome =
                    body.show_home !== undefined ? (body.show_home ? 1 : 0) : Number(cur.show_home ?? 1);
                const nextShowSearch =
                    body.show_search !== undefined ? (body.show_search ? 1 : 0) : Number(cur.show_search ?? 1);
                const nextShowFilters =
                    body.show_filters !== undefined ? (body.show_filters ? 1 : 0) : Number(cur.show_filters ?? 1);
                await env.DB.prepare(
                    "UPDATE categories SET name = ?, slug = ?, description = ?, short_desc = ?, parent_id = ?, image = ?, banner_image = ?, display_order = ?, status = ?, is_featured = ?, display_style = ?, show_menu = ?, show_home = ?, show_search = ?, show_filters = ?, updated_at = datetime('now') WHERE id = ?"
                )
                    .bind(
                        nextName,
                        nextSlug,
                        nextDesc,
                        nextShort,
                        nextParent,
                        nextImg,
                        nextBan,
                        nextOrder,
                        nextStatus,
                        nextFeat,
                        nextStyle,
                        nextShowMenu,
                        nextShowHome,
                        nextShowSearch,
                        nextShowFilters,
                        targetId
                    )
                    .run();
                if (nextName && nextName !== String(cur.name || '')) {
                    await env.DB.prepare('UPDATE products SET category_name = ? WHERE category_id = ?')
                        .bind(nextName, targetId)
                        .run();
                }
                bumpCatalogCacheVersion();
                return jsonResponse({ success: true, id: targetId, message: 'Category updated.' });
            }

            const name = String(body.name || '').trim();
            if (!name) return jsonResponse({ success: false, message: 'Category name required.' }, 400);
            const existingCat = await env.DB.prepare(
                'SELECT id, name, slug FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
            )
                .bind(name)
                .first();
            if (existingCat) {
                return jsonResponse({
                    success: true,
                    already_existed: true,
                    id: Number(existingCat.id),
                    name: existingCat.name,
                    slug: existingCat.slug,
                    message: `Category "${existingCat.name}" already exists.`,
                });
            }
            const covImg = String(body.image || '/assets/images/product1.png');
            const banImg = String(body.banner_image || covImg || '/assets/images/product2.png');
            const baseCatSlug = slugify(body.slug || name) || `cat-${Date.now()}`;
            let cSlug = baseCatSlug;
            for (let n = 2; n < 200; n++) {
                const slugClash = await env.DB.prepare('SELECT id FROM categories WHERE slug = ? LIMIT 1')
                    .bind(cSlug)
                    .first()
                    .catch(() => null);
                if (!slugClash) break;
                cSlug = `${baseCatSlug}-${n}`;
            }
            const catStatus = String(body.status || 'active');
            const catDesc = String(body.description || '');
            const catFeat = body.is_featured || body.featured ? 1 : 0;
            const catShowMenu = body.show_menu === false || body.show_menu === 0 ? 0 : 1;
            const catShowHome = body.show_home === false || body.show_home === 0 ? 0 : 1;
            const ins = await env.DB.prepare(
                "INSERT INTO categories (name, slug, description, short_desc, parent_id, image, banner_image, display_order, status, is_featured, display_style, show_menu, show_home, show_search, show_filters, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))"
            )
                .bind(
                    name,
                    cSlug,
                    catDesc,
                    String(body.short_desc || ''),
                    Number(body.parent_id || 0),
                    covImg,
                    banImg,
                    Number(body.display_order || 1),
                    catStatus,
                    catFeat,
                    String(body.display_style || 'Banner + Grid'),
                    catShowMenu,
                    catShowHome,
                    body.show_search === false || body.show_search === 0 ? 0 : 1,
                    body.show_filters === false || body.show_filters === 0 ? 0 : 1
                )
                .run();
            bumpCatalogCacheVersion();
            return jsonResponse(
                {
                    success: true,
                    id: Number(ins.meta?.last_row_id || 0),
                    name,
                    slug: cSlug,
                    description: catDesc,
                    image: covImg,
                    banner_image: banImg,
                    status: catStatus,
                    is_featured: catFeat,
                    show_menu: catShowMenu,
                    show_home: catShowHome,
                    message: 'Category saved.',
                },
                201
            );
        }

        const showAll = session.isAdmin || url.searchParams.has('all') || url.searchParams.has('include_inactive');
        const reqChannel = String(url.searchParams.get('channel') || 'all').trim();
        const taxonomy = await buildLiveCatalogTaxonomy(env, {
            channel: reqChannel,
            includeInactive: showAll,
        });
        return jsonResponse({
            success: true,
            count: taxonomy.categories.length,
            categories: taxonomy.categories,
            available_categories: taxonomy.available_categories,
            raw_categories: taxonomy.categories,
            category_names: taxonomy.categories.map((c) => c.name),
            subcategories: taxonomy.subcategories,
            available_subcategories: taxonomy.available_subcategories,
            total_available_products: taxonomy.total_available_products,
        });
    }

    if (path === '/api/brands.php') {
        const ALLOWED_LOGO_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']);
        const ALLOWED_LOGO_MIMES = new Set([
            'image/png',
            'image/jpeg',
            'image/jpg',
            'image/webp',
            'image/gif',
            'image/avif',
        ]);
        if (request.method === 'POST') {
            const deny = requireAdmin(session, 'manage brands');
            if (deny) return deny;
            const ct = (request.headers.get('content-type') || '').toLowerCase();
            let body = {};
            let uploadedLogoUrl = '';
            if (ct.includes('multipart/form-data')) {
                const fd = await request.formData();
                for (const [k, v] of fd.entries()) {
                    if (typeof v === 'string') {
                        body[k] = v;
                    } else if (v && typeof v.arrayBuffer === 'function' && v.size > 0) {
                        const rawExt = String(v.name || 'logo.png')
                            .split('.')
                            .pop()
                            .toLowerCase()
                            .replace(/[^a-z0-9]/gi, '');
                        const cleanMime = String(v.type || '')
                            .split(';')[0]
                            .trim()
                            .toLowerCase();
                        if (!ALLOWED_LOGO_EXTS.has(rawExt) || (cleanMime && !ALLOWED_LOGO_MIMES.has(cleanMime))) {
                            return jsonResponse(
                                { success: false, message: 'Logo must be PNG, JPG, WebP, GIF, or AVIF image.' },
                                400
                            );
                        }
                        if (v.size > 5 * 1024 * 1024) {
                            return jsonResponse({ success: false, message: 'Logo image must be under 5 MB.' }, 400);
                        }
                        const bytes = new Uint8Array(await v.arrayBuffer());
                        const ext = rawExt || 'png';
                        const fileKey = `brands/brand_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
                        const stored = await storeCloudObject(env, {
                            fileKey,
                            filename: v.name || `brand-logo.${ext}`,
                            bytes,
                            contentType: cleanMime || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
                            uploadedBy: session.admin?.email || 'admin',
                        });
                        uploadedLogoUrl = stored.url;
                    }
                }
            } else {
                body = await readRequestBody(request);
            }
            const action = String(body.action || 'create')
                .trim()
                .toLowerCase();
            const id = Number(body.id || 0);
            if (action === 'upload_logo') {
                if (!uploadedLogoUrl)
                    return jsonResponse({ success: false, message: 'Valid logo image required.' }, 400);
                if (id > 0) {
                    const cur = await env.DB.prepare('SELECT id, name FROM brands WHERE id = ? LIMIT 1')
                        .bind(id)
                        .first();
                    if (!cur) return jsonResponse({ success: false, message: 'Brand not found.' }, 404);
                    await env.DB.prepare('UPDATE brands SET logo_url = ? WHERE id = ?').bind(uploadedLogoUrl, id).run();
                    bumpCatalogCacheVersion();
                    await logAudit(
                        env,
                        session.admin.email,
                        'brand_logo_upload',
                        'brand',
                        id,
                        `Updated logo for "${cur.name}"`,
                        request
                    );
                }
                return jsonResponse({
                    success: true,
                    id: id > 0 ? id : undefined,
                    logo_url: uploadedLogoUrl,
                    message: 'Brand logo uploaded to Cloudflare storage.',
                });
            }
            if (action === 'toggle_status' && id > 0) {
                const cur = await env.DB.prepare('SELECT id, name, status FROM brands WHERE id = ? LIMIT 1')
                    .bind(id)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Brand not found.' }, 404);
                const reqStatus = String(body.status || '')
                    .trim()
                    .toLowerCase();
                const nextStatus =
                    reqStatus === 'active' || reqStatus === 'inactive'
                        ? reqStatus
                        : String(cur.status || 'active').toLowerCase() === 'active'
                          ? 'inactive'
                          : 'active';
                await env.DB.prepare('UPDATE brands SET status = ? WHERE id = ?').bind(nextStatus, id).run();
                bumpCatalogCacheVersion();
                await logAudit(
                    env,
                    session.admin.email,
                    'brand_status',
                    'brand',
                    id,
                    `Brand "${cur.name}" -> ${nextStatus}`,
                    request
                );
                return jsonResponse({
                    success: true,
                    id,
                    status: nextStatus,
                    message: `Brand "${cur.name}" set to ${nextStatus === 'active' ? 'Active & Live' : 'Inactive'}.`,
                });
            }
            if (action === 'bulk_status') {
                const ids = Array.from(
                    new Set(
                        (Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(','))
                            .map((x) => Number(String(x).trim()))
                            .filter((n) => n > 0)
                    )
                );
                if (ids.length === 0) return jsonResponse({ success: false, message: 'No brands selected.' }, 400);
                const nextStatus =
                    String(body.status || '')
                        .trim()
                        .toLowerCase() === 'inactive'
                        ? 'inactive'
                        : 'active';
                const ph = ids.map(() => '?').join(',');
                const upd = await env.DB.prepare(`UPDATE brands SET status = ? WHERE id IN (${ph})`)
                    .bind(nextStatus, ...ids)
                    .run();
                const updatedCount = Number(upd.meta?.changes || 0);
                bumpCatalogCacheVersion();
                await logAudit(
                    env,
                    session.admin.email,
                    'brand_bulk_status',
                    'brand',
                    ids.join(','),
                    `Set ${updatedCount} brand(s) to ${nextStatus}`,
                    request
                );
                return jsonResponse({
                    success: true,
                    updated_count: updatedCount,
                    status: nextStatus,
                    message: `Updated ${updatedCount} brand(s) to ${nextStatus === 'active' ? 'Active & Live' : 'Inactive'}.`,
                });
            }
            if (action === 'delete' && id > 0) {
                const cur = await env.DB.prepare('SELECT id, name FROM brands WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Brand not found.' }, 404);
                const cntRow = await env.DB.prepare(
                    "SELECT COUNT(*) AS c FROM products WHERE LOWER(TRIM(COALESCE(brand, ''))) = LOWER(TRIM(?))"
                )
                    .bind(String(cur.name || ''))
                    .first()
                    .catch(() => ({ c: 0 }));
                const del = await env.DB.prepare('DELETE FROM brands WHERE id = ?').bind(id).run();
                const reassignTo = String(body.reassign_to || '').trim();
                if (reassignTo && Number(cntRow?.c || 0) > 0) {
                    await env.DB.prepare(
                        "UPDATE products SET brand = ? WHERE LOWER(TRIM(COALESCE(brand, ''))) = LOWER(TRIM(?))"
                    )
                        .bind(reassignTo, String(cur.name || ''))
                        .run()
                        .catch(() => null);
                }
                bumpCatalogCacheVersion();
                await logAudit(
                    env,
                    session.admin.email,
                    'brand_delete',
                    'brand',
                    id,
                    `Deleted brand "${cur.name}"`,
                    request
                );
                return jsonResponse({
                    success: Number(del.meta?.changes || 0) > 0,
                    id,
                    assigned_products_count: Number(cntRow?.c || 0),
                    reassigned_to: reassignTo || null,
                    message: `Brand "${cur.name}" deleted.`,
                });
            }
            if (action === 'bulk_delete') {
                const ids = Array.from(
                    new Set(
                        (Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(','))
                            .map((x) => Number(String(x).trim()))
                            .filter((n) => n > 0)
                    )
                );
                if (ids.length === 0) return jsonResponse({ success: false, message: 'No brands selected.' }, 400);
                let deletedCount = 0;
                for (const bid of ids) {
                    const del = await env.DB.prepare('DELETE FROM brands WHERE id = ?').bind(bid).run();
                    deletedCount += Number(del.meta?.changes || 0);
                }
                if (deletedCount > 0) bumpCatalogCacheVersion();
                await logAudit(
                    env,
                    session.admin.email,
                    'brand_bulk_delete',
                    'brand',
                    ids.join(','),
                    `Deleted ${deletedCount} brand(s)`,
                    request
                );
                return jsonResponse({
                    success: true,
                    deleted_count: deletedCount,
                    message: `Deleted ${deletedCount} brand(s).`,
                });
            }
            if (action === 'update' && id > 0) {
                const cur = await env.DB.prepare('SELECT * FROM brands WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Brand not found.' }, 404);
                const nextName = String(body.name || cur.name).trim();
                const nextLogo = uploadedLogoUrl || String(body.logo_url || cur.logo_url || '');
                const nextStatus =
                    String(body.status || cur.status || 'active')
                        .trim()
                        .toLowerCase() === 'inactive'
                        ? 'inactive'
                        : 'active';
                await env.DB.prepare(
                    'UPDATE brands SET name = ?, slug = ?, tagline = ?, description = ?, tier = ?, country = ?, meta_title = ?, meta_description = ?, logo_url = ?, status = ? WHERE id = ?'
                )
                    .bind(
                        nextName,
                        slugify(body.slug || nextName || cur.slug),
                        String(body.tagline ?? cur.tagline ?? body.description ?? ''),
                        String(body.description ?? cur.description ?? ''),
                        String(body.tier ?? cur.tier ?? 'Primary Flagship'),
                        String(body.country ?? cur.country ?? 'India'),
                        String(body.meta_title ?? cur.meta_title ?? ''),
                        String(body.meta_description ?? cur.meta_description ?? ''),
                        nextLogo,
                        nextStatus,
                        id
                    )
                    .run();
                // Keep products.brand synced when a brand label is renamed
                if (cur.name && nextName && String(cur.name).trim().toLowerCase() !== nextName.toLowerCase()) {
                    await env.DB.prepare(
                        "UPDATE products SET brand = ? WHERE LOWER(TRIM(COALESCE(brand, ''))) = LOWER(TRIM(?))"
                    )
                        .bind(nextName, String(cur.name))
                        .run()
                        .catch(() => null);
                }
                bumpCatalogCacheVersion();
                await logAudit(
                    env,
                    session.admin.email,
                    'brand_update',
                    'brand',
                    id,
                    `Updated brand "${nextName}"`,
                    request
                );
                return jsonResponse({
                    success: true,
                    id,
                    name: nextName,
                    status: nextStatus,
                    logo_url: nextLogo,
                    message: 'Brand updated in D1.',
                });
            }
            const name = String(body.name || '').trim();
            if (!name) return jsonResponse({ success: false, message: 'Brand name is required.' }, 400);
            const slug = slugify(body.slug || name);
            const providedLogoUrl = uploadedLogoUrl || String(body.logo_url || '').trim();
            const insertLogoUrl = providedLogoUrl || '/assets/images/logo.png';
            const status =
                String(body.status || 'active')
                    .trim()
                    .toLowerCase() === 'inactive'
                    ? 'inactive'
                    : 'active';
            const metaTitle = String(body.meta_title || '').trim();
            const metaDesc = String(body.meta_description || '').trim();
            const tagline = String(body.tagline || body.description || '').trim();
            const description = String(body.description || '').trim();
            const tier = String(body.tier || 'Primary Flagship').trim() || 'Primary Flagship';
            const country = String(body.country || 'India').trim() || 'India';
            const ins = await env.DB.prepare(
                "INSERT INTO brands (name, slug, tagline, description, tier, country, meta_title, meta_description, logo_url, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET name = excluded.name, tagline = CASE WHEN excluded.tagline != '' THEN excluded.tagline ELSE brands.tagline END, description = CASE WHEN excluded.description != '' THEN excluded.description ELSE brands.description END, tier = excluded.tier, country = excluded.country, meta_title = CASE WHEN excluded.meta_title != '' THEN excluded.meta_title ELSE brands.meta_title END, meta_description = CASE WHEN excluded.meta_description != '' THEN excluded.meta_description ELSE brands.meta_description END, logo_url = CASE WHEN ? != '' THEN ? ELSE brands.logo_url END, status = excluded.status"
            )
                .bind(
                    name,
                    slug,
                    tagline,
                    description,
                    tier,
                    country,
                    metaTitle,
                    metaDesc,
                    insertLogoUrl,
                    status,
                    providedLogoUrl,
                    providedLogoUrl
                )
                .run();
            bumpCatalogCacheVersion();
            let savedId = Number(ins.meta?.last_row_id || 0);
            const savedRow = await env.DB.prepare('SELECT id, logo_url FROM brands WHERE slug = ? LIMIT 1')
                .bind(slug)
                .first()
                .catch(() => null);
            if (savedRow && Number(savedRow.id || 0) > 0) savedId = Number(savedRow.id);
            const finalLogoUrl = (savedRow && savedRow.logo_url) || insertLogoUrl;
            await logAudit(
                env,
                session.admin.email,
                'brand_create',
                'brand',
                savedId,
                `Created brand "${name}"`,
                request
            );
            return jsonResponse(
                {
                    success: true,
                    id: savedId,
                    name,
                    slug,
                    status,
                    logo_url: finalLogoUrl,
                    message: `Brand "${name}" saved in D1.`,
                },
                201
            );
        }
        const [brandRes, prodRes] = await Promise.all([
            env.DB.prepare('SELECT * FROM brands ORDER BY id ASC').all(),
            env.DB.prepare(
                "SELECT brand, stock_qty, wholesale_price, retail_price, status FROM products WHERE status != 'draft'"
            )
                .all()
                .catch(() => ({ results: [] })),
        ]);
        const statsByBrand = new Map();
        let totalProducts = 0;
        let totalStock = 0;
        let totalValuation = 0;
        for (const p of prodRes.results || []) {
            const bKey = String(p.brand || '')
                .trim()
                .toLowerCase();
            const qty = Math.max(0, Number(p.stock_qty || 0));
            const unit = Number(p.wholesale_price || 0) > 0 ? Number(p.wholesale_price) : Number(p.retail_price || 0);
            const val = qty * unit;
            totalProducts++;
            totalStock += qty;
            totalValuation += val;
            if (!bKey) continue;
            const cur = statsByBrand.get(bKey) || { products_count: 0, stock_qty: 0, valuation: 0 };
            cur.products_count += 1;
            cur.stock_qty += qty;
            cur.valuation += val;
            statsByBrand.set(bKey, cur);
        }
        const rawList = (brandRes.results || []).map((b) => {
            const st = statsByBrand.get(
                String(b.name || '')
                    .trim()
                    .toLowerCase()
            ) || {
                products_count: 0,
                stock_qty: 0,
                valuation: 0,
            };
            return {
                ...b,
                status: String(b.status || 'active').toLowerCase(),
                products_count: st.products_count,
                stock_qty: st.stock_qty,
                valuation: Math.round(st.valuation),
            };
        });
        const reqBrandId = Number(url.searchParams.get('id') || 0);
        if (reqBrandId > 0) {
            const found = rawList.find((x) => Number(x.id) === reqBrandId);
            if (!found) return jsonResponse({ success: false, message: 'Brand not found.' }, 404);
            return jsonResponse({ success: true, brand: found, data: found });
        }
        const activeBrands = rawList.filter((b) => b.status === 'active').length;
        return jsonResponse({
            success: true,
            count: rawList.length,
            data: rawList,
            brands: rawList,
            summary: {
                total_brands: rawList.length,
                active_brands: activeBrands,
                total_products: totalProducts,
                total_stock: totalStock,
                total_valuation: Math.round(totalValuation),
            },
        });
    }

    if (path === '/api/attributes.php') {
        if (request.method === 'POST') {
            const deny = requireAdmin(session, 'manage product attributes');
            if (deny) return deny;
            const body = await readRequestBody(request);
            const action = String(body.action || 'create').trim();
            const id = Number(body.id || body.attribute_id || 0);
            if (action === 'create') {
                const name = String(body.name || '').trim();
                if (!name) return jsonResponse({ success: false, message: 'Attribute name is required.' }, 400);
                const slug = slugify(body.slug || name);
                const vals =
                    typeof body.values === 'string'
                        ? body.values
                        : JSON.stringify(Array.isArray(body.values) ? body.values : []);
                const ins = await env.DB.prepare(
                    'INSERT INTO attributes (name, slug, type, values_json) VALUES (?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET name = excluded.name, type = excluded.type, values_json = excluded.values_json'
                )
                    .bind(name, slug, String(body.type || 'Text Badge / Pill'), vals)
                    .run();
                return jsonResponse(
                    {
                        success: true,
                        id: Number(ins.meta?.last_row_id || 0),
                        slug,
                        values: safeParseJsonArray(vals, []),
                        message: `Attribute "${name}" saved.`,
                    },
                    201
                );
            }
            if (action === 'update' && id > 0) {
                const cur = await env.DB.prepare('SELECT * FROM attributes WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Attribute not found.' }, 404);
                const nextName = String(body.name || cur.name).trim();
                if (!nextName) return jsonResponse({ success: false, message: 'Attribute name is required.' }, 400);
                const nextSlug = slugify(body.slug || nextName || cur.slug);
                const clash = await env.DB.prepare('SELECT id FROM attributes WHERE slug = ? AND id != ? LIMIT 1')
                    .bind(nextSlug, id)
                    .first();
                if (clash) {
                    return jsonResponse({ success: false, message: `Slug "${nextSlug}" is already in use.` }, 409);
                }
                const nextType = String(body.type || cur.type || 'Text Badge / Pill');
                const nextValsJson =
                    body.values !== undefined
                        ? typeof body.values === 'string'
                            ? body.values
                            : JSON.stringify(Array.isArray(body.values) ? body.values : [])
                        : body.values_json !== undefined
                          ? String(body.values_json || '[]')
                          : String(cur.values_json || '[]');
                await env.DB.prepare('UPDATE attributes SET name = ?, slug = ?, type = ?, values_json = ? WHERE id = ?')
                    .bind(nextName, nextSlug, nextType, nextValsJson, id)
                    .run();
                return jsonResponse({
                    success: true,
                    id,
                    slug: nextSlug,
                    values: safeParseJsonArray(nextValsJson, []),
                    message: 'Attribute updated.',
                });
            }
            if (action === 'delete' && id > 0) {
                const del = await env.DB.prepare('DELETE FROM attributes WHERE id = ?').bind(id).run();
                if (Number(del.meta?.changes || 0) < 1) {
                    return jsonResponse({ success: false, message: 'Attribute not found.' }, 404);
                }
                return jsonResponse({ success: true, id, deleted_count: 1, message: 'Attribute deleted.' });
            }
            if (action === 'bulk_delete') {
                const ids = [
                    ...new Set(
                        (Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(','))
                            .map((x) => Number(String(x).trim()))
                            .filter((n) => Number.isInteger(n) && n > 0)
                    ),
                ];
                if (!ids.length) {
                    return jsonResponse({ success: false, message: 'No valid attribute IDs provided.' }, 400);
                }
                let deletedCount = 0;
                for (const aid of ids) {
                    const del = await env.DB.prepare('DELETE FROM attributes WHERE id = ?').bind(aid).run();
                    deletedCount += Number(del.meta?.changes || 0);
                }
                return jsonResponse({
                    success: true,
                    deleted_count: deletedCount,
                    message: `Deleted ${deletedCount} attribute(s).`,
                });
            }
            if ((action === 'add_term' || action === 'remove_term') && id > 0) {
                const row = await env.DB.prepare('SELECT values_json FROM attributes WHERE id = ? LIMIT 1')
                    .bind(id)
                    .first();
                if (!row) return jsonResponse({ success: false, message: 'Attribute not found.' }, 404);
                let terms = safeParseJsonArray(row.values_json, []);
                const termName = String(body.term_name || '').trim();
                const hex = String(body.hex || '').trim();
                if (action === 'add_term') {
                    if (!termName) return jsonResponse({ success: false, message: 'Term name required.' }, 400);
                    const exists = terms.some((t) => {
                        const n = typeof t === 'string' ? t : String(t?.name || '');
                        return n.toLowerCase() === termName.toLowerCase();
                    });
                    if (exists) {
                        return jsonResponse({ success: false, message: `Term "${termName}" already exists.` }, 409);
                    }
                    terms.push({ name: termName, hex: hex || null });
                } else {
                    if (!termName) return jsonResponse({ success: false, message: 'Term name required.' }, 400);
                    terms = terms.filter((t) => {
                        const n = typeof t === 'string' ? t : String(t?.name || '');
                        return n.toLowerCase() !== termName.toLowerCase();
                    });
                }
                await env.DB.prepare('UPDATE attributes SET values_json = ? WHERE id = ?')
                    .bind(JSON.stringify(terms), id)
                    .run();
                return jsonResponse({ success: true, id, values: terms, terms, message: 'Attribute terms updated.' });
            }
            return jsonResponse({ success: false, message: 'Invalid attribute action or missing ID.' }, 400);
        }
        const rows = await env.DB.prepare('SELECT * FROM attributes ORDER BY id ASC').all();
        const list = (rows.results || []).map((a) => ({
            ...a,
            values: Array.isArray(a.values) ? a.values : safeParseJsonArray(a.values_json, []),
        }));
        return jsonResponse({ success: true, count: list.length, data: list, attributes: list });
    }

    if (path === '/api/variants.php') {
        if (request.method === 'POST') {
            const deny = requireAdmin(session, 'manage product variants');
            if (deny) return deny;
            const body = await readRequestBody(request);
            const action = String(body.action || 'create').trim();
            const vid = Number(body.id || 0);
            if (action === 'prune_orphans') {
                const prunedRes = await env.DB.prepare(
                    'DELETE FROM product_variants WHERE product_id NOT IN (SELECT id FROM products)'
                )
                    .run()
                    .catch(() => ({ meta: { changes: 0 } }));
                await Promise.all([
                    env.DB.prepare('DELETE FROM product_media WHERE product_id NOT IN (SELECT id FROM products)')
                        .run()
                        .catch(() => null),
                    env.DB.prepare('DELETE FROM product_colors WHERE product_id NOT IN (SELECT id FROM products)')
                        .run()
                        .catch(() => null),
                    env.DB.prepare('DELETE FROM product_sizes WHERE product_id NOT IN (SELECT id FROM products)')
                        .run()
                        .catch(() => null),
                    env.DB.prepare('DELETE FROM product_attributes WHERE product_id NOT IN (SELECT id FROM products)')
                        .run()
                        .catch(() => null),
                    env.DB.prepare('DELETE FROM product_brands WHERE product_id NOT IN (SELECT id FROM products)')
                        .run()
                        .catch(() => null),
                    env.DB.prepare('DELETE FROM stock_alerts WHERE product_id NOT IN (SELECT id FROM products)')
                        .run()
                        .catch(() => null),
                    env.DB.prepare(
                        'DELETE FROM curated_product_lists WHERE product_id NOT IN (SELECT id FROM products)'
                    )
                        .run()
                        .catch(() => null),
                    env.DB.prepare('DELETE FROM cart_items WHERE product_id NOT IN (SELECT id FROM products)')
                        .run()
                        .catch(() => null),
                    env.DB.prepare('DELETE FROM wishlist_items WHERE product_id NOT IN (SELECT id FROM products)')
                        .run()
                        .catch(() => null),
                    env.DB.prepare('DELETE FROM stock_reservations WHERE product_id NOT IN (SELECT id FROM products)')
                        .run()
                        .catch(() => null),
                ]);
                const prunedCount = Number(prunedRes.meta?.changes || 0);
                if (prunedCount > 0) bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    pruned_orphans: prunedCount,
                    message:
                        prunedCount > 0
                            ? `Removed ${prunedCount} orphan variant(s) from deleted products.`
                            : 'No orphan variants found. Database is clean.',
                });
            }
            if (action === 'bulk_delete') {
                const rawIds = Array.isArray(body.ids) ? body.ids : [];
                const ids = [...new Set(rawIds.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0))];
                if (!ids.length) {
                    return jsonResponse({ success: false, message: 'No valid variant IDs provided.' }, 400);
                }
                const ph = ids.map(() => '?').join(',');
                const affectedRes = await env.DB.prepare(
                    `SELECT DISTINCT product_id FROM product_variants WHERE id IN (${ph})`
                )
                    .bind(...ids)
                    .all()
                    .catch(() => ({ results: [] }));
                const delRes = await env.DB.prepare(`DELETE FROM product_variants WHERE id IN (${ph})`)
                    .bind(...ids)
                    .run();
                for (const ar of affectedRes.results || []) {
                    const apid = Number(ar.product_id || 0);
                    if (apid > 0) {
                        await env.DB.prepare(
                            "UPDATE products SET stock_qty = COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE product_id = ?), 0), status = CASE WHEN LOWER(COALESCE(status,''))='draft' THEN status WHEN COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE product_id = ?), 0) > 0 THEN 'in_stock' ELSE 'out_of_stock' END, version = COALESCE(version, 1) + 1 WHERE id = ?"
                        )
                            .bind(apid, apid, apid)
                            .run()
                            .catch(() => null);
                    }
                }
                const deletedCount = Number(delRes.meta?.changes || 0);
                if (deletedCount > 0) bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    deleted_count: deletedCount,
                    deleted_ids: ids,
                    message: `Deleted ${deletedCount} variant(s) from D1.`,
                });
            }
            if (action === 'delete' && vid > 0) {
                const curV = await env.DB.prepare('SELECT id, product_id FROM product_variants WHERE id = ? LIMIT 1')
                    .bind(vid)
                    .first()
                    .catch(() => null);
                const delRes = await env.DB.prepare('DELETE FROM product_variants WHERE id = ?').bind(vid).run();
                if (curV && Number(curV.product_id || 0) > 0) {
                    const apid = Number(curV.product_id);
                    await env.DB.prepare(
                        "UPDATE products SET stock_qty = COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE product_id = ?), 0), status = CASE WHEN LOWER(COALESCE(status,''))='draft' THEN status WHEN COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE product_id = ?), 0) > 0 THEN 'in_stock' ELSE 'out_of_stock' END, version = COALESCE(version, 1) + 1 WHERE id = ?"
                    )
                        .bind(apid, apid, apid)
                        .run()
                        .catch(() => null);
                }
                if (Number(delRes.meta?.changes || 0) > 0) bumpCatalogCacheVersion();
                return jsonResponse({
                    success: true,
                    id: vid,
                    deleted_count: Number(delRes.meta?.changes || 0),
                    message: 'Variant deleted.',
                });
            }
            if ((action === 'update' || action === 'adjust_stock') && vid > 0) {
                const cur = await env.DB.prepare('SELECT * FROM product_variants WHERE id = ? LIMIT 1')
                    .bind(vid)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Variant not found.' }, 404);
                const expVer =
                    body.expected_version !== undefined && body.expected_version !== ''
                        ? Number(body.expected_version)
                        : null;
                if (expVer !== null && Number(cur.version || 1) !== expVer) {
                    return jsonResponse(
                        { success: false, error: 'conflict', message: 'Concurrent variant update detected.' },
                        409
                    );
                }
                if (action === 'adjust_stock') {
                    const rawD = body.adjustment ?? body.delta;
                    const dNum = Number(rawD);
                    if (
                        rawD === undefined ||
                        rawD === null ||
                        rawD === '' ||
                        !Number.isInteger(dNum) ||
                        dNum === 0 ||
                        Math.abs(dNum) > 100000
                    ) {
                        return jsonResponse(
                            { success: false, message: 'Variant stock delta must be a non-zero whole integer.' },
                            400
                        );
                    }
                    if (Number(cur.stock_qty || 0) + dNum < 0) {
                        return jsonResponse(
                            {
                                success: false,
                                error: 'insufficient_stock',
                                message: 'Insufficient variant stock for requested decrement.',
                            },
                            409
                        );
                    }
                } else if (
                    body.stock_qty !== undefined &&
                    (!Number.isFinite(Number(body.stock_qty)) || Number(body.stock_qty) < 0)
                ) {
                    return jsonResponse({ success: false, message: 'Variant stock_qty cannot be negative.' }, 400);
                }
                const nextQty =
                    action === 'adjust_stock'
                        ? Number(cur.stock_qty || 0) + Number(body.adjustment ?? body.delta)
                        : Number(body.stock_qty ?? cur.stock_qty ?? 0);
                const nextMcq = Math.max(1, Number(body.mcq_ratio ?? cur.mcq_ratio ?? 1));
                await env.DB.prepare(
                    'UPDATE product_variants SET color_name = ?, size_name = ?, sku = ?, stock_qty = ?, retail_price = ?, wholesale_price = ?, reseller_price = ?, mcq_ratio = ?, version = COALESCE(version, 1) + 1 WHERE id = ?'
                )
                    .bind(
                        String(body.color_name ?? cur.color_name ?? ''),
                        String(body.size_name ?? cur.size_name ?? ''),
                        String(body.sku || cur.sku),
                        nextQty,
                        Number(body.retail_price ?? cur.retail_price ?? 0),
                        Number(body.wholesale_price ?? cur.wholesale_price ?? 0),
                        Number(body.reseller_price ?? cur.reseller_price ?? 0),
                        nextMcq,
                        vid
                    )
                    .run();
                return jsonResponse({
                    success: true,
                    id: vid,
                    stock_qty: nextQty,
                    mcq_ratio: nextMcq,
                    message: 'Variant stock updated in D1.',
                });
            }
            if (action === 'bulk_sync') {
                const sumRes = await env.DB.prepare(
                    'SELECT pv.product_id, COALESCE(SUM(pv.stock_qty), 0) AS total_stock FROM product_variants pv INNER JOIN products p ON p.id = pv.product_id GROUP BY pv.product_id'
                ).all();
                let synced = 0;
                for (const r of sumRes.results || []) {
                    await env.DB.prepare('UPDATE products SET stock_qty = ? WHERE id = ?')
                        .bind(Math.max(0, Number(r.total_stock || 0)), Number(r.product_id))
                        .run();
                    synced++;
                }
                return jsonResponse({
                    success: true,
                    synced_products: synced,
                    message: `Synced Surat mill variant stock across ${synced} product(s) in D1.`,
                });
            }
            const ins = await env.DB.prepare(
                'INSERT INTO product_variants (product_id, color_name, size_name, sku, stock_qty, retail_price, wholesale_price, reseller_price, mcq_ratio) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )
                .bind(
                    Number(body.product_id || 1),
                    String(body.color_name || 'Signature Gold'),
                    String(body.size_name || 'Free Size'),
                    String(body.sku || `VAR-${Date.now().toString().slice(-5)}`),
                    Number(body.stock_qty || 10),
                    Number(body.retail_price || 2999),
                    Number(body.wholesale_price || 1199),
                    Number(body.reseller_price || 1699),
                    Math.max(1, Number(body.mcq_ratio || 1))
                )
                .run();
            return jsonResponse(
                { success: true, id: Number(ins.meta?.last_row_id || 0), message: 'Variant saved.' },
                201
            );
        }
        const pid = Number(url.searchParams.get('product_id') || 0);
        // Auto-prune orphan variants from deleted products so stale ghost SKUs never appear in Matrix or KPIs
        const orphanPrune = await env.DB.prepare(
            'DELETE FROM product_variants WHERE product_id NOT IN (SELECT id FROM products)'
        )
            .run()
            .catch(() => ({ meta: { changes: 0 } }));
        const prunedOrphans = Number(orphanPrune.meta?.changes || 0);
        if (prunedOrphans > 0) {
            await Promise.all([
                env.DB.prepare('DELETE FROM product_media WHERE product_id NOT IN (SELECT id FROM products)')
                    .run()
                    .catch(() => null),
                env.DB.prepare('DELETE FROM product_colors WHERE product_id NOT IN (SELECT id FROM products)')
                    .run()
                    .catch(() => null),
                env.DB.prepare('DELETE FROM product_sizes WHERE product_id NOT IN (SELECT id FROM products)')
                    .run()
                    .catch(() => null),
                env.DB.prepare('DELETE FROM stock_alerts WHERE product_id NOT IN (SELECT id FROM products)')
                    .run()
                    .catch(() => null),
                env.DB.prepare('DELETE FROM cart_items WHERE product_id NOT IN (SELECT id FROM products)')
                    .run()
                    .catch(() => null),
                env.DB.prepare('DELETE FROM wishlist_items WHERE product_id NOT IN (SELECT id FROM products)')
                    .run()
                    .catch(() => null),
                env.DB.prepare('DELETE FROM stock_reservations WHERE product_id NOT IN (SELECT id FROM products)')
                    .run()
                    .catch(() => null),
            ]);
            bumpCatalogCacheVersion();
        }
        const sql =
            pid > 0
                ? 'SELECT pv.*, p.title AS product_title, p.sku AS parent_sku, p.primary_image AS product_image, p.category_name, p.status AS product_status, p.retail_price AS parent_retail_price, p.wholesale_price AS parent_wholesale_price FROM product_variants pv INNER JOIN products p ON p.id = pv.product_id WHERE pv.product_id = ? ORDER BY pv.id DESC'
                : 'SELECT pv.*, p.title AS product_title, p.sku AS parent_sku, p.primary_image AS product_image, p.category_name, p.status AS product_status, p.retail_price AS parent_retail_price, p.wholesale_price AS parent_wholesale_price FROM product_variants pv INNER JOIN products p ON p.id = pv.product_id ORDER BY pv.id DESC LIMIT 500';
        const [rows, prodsRes] = await Promise.all([
            pid > 0 ? env.DB.prepare(sql).bind(pid).all() : env.DB.prepare(sql).all(),
            env.DB.prepare(
                'SELECT id, title, sku, stock_qty, retail_price, wholesale_price FROM products ORDER BY id ASC'
            ).all(),
        ]);
        return jsonResponse({
            success: true,
            pruned_orphans: prunedOrphans,
            variants: rows.results || [],
            products: prodsRes.results || [],
        });
    }
    return null;
}

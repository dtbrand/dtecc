/**
 * DT Brand's API Domain Module: Storefront Content & CMS
 * Owns: /api/content.php (banners, collections, announcements, SEO, navigation, merchandising)
 */

import {
    jsonResponse,
    readRequestBody,
    safeParseJsonArray,
    slugify,
} from '../utils.js';

export async function handleContentRoutes(request, url, env, session, path, deps) {
    const { requireAdmin } = deps;
    if (path === '/api/banners.php' || path === '/api/banners') {
        if (request.method === 'GET') {
            const deny = requireAdmin(session, 'view all banners');
            if (deny) return deny;
            const filterPlacement = String(url.searchParams.get('placement') || '').trim().toLowerCase();
            const rows = await env.DB.prepare('SELECT * FROM banners ORDER BY display_order ASC, id ASC').all();
            let list = rows.results || [];
            if (filterPlacement) {
                list = list.filter((b) => {
                    const bp = String(b.placement || 'hero').trim().toLowerCase();
                    return filterPlacement === 'hero' || filterPlacement === 'slider'
                        ? bp === 'hero' || bp === 'slider'
                        : bp === filterPlacement;
                });
            }
            return jsonResponse({ success: true, count: list.length, banners: list });
        }
    }
    if (path === '/api/content.php' || path === '/api/banners.php' || path === '/api/banners') {
        if (request.method === 'POST') {
            const deny = requireAdmin(session, 'manage CMS & marketing content');
            if (deny) return deny;
            const body = await readRequestBody(request);
            const action = String(body.action || '').trim();
            const id = Number(body.id || 0);

            if (action === 'create_banner' || action === 'create_slide' || (action === 'save_banner' && id <= 0)) {
                const title = String(body.title || 'DT Brand Banner').trim();
                const placement =
                    action === 'create_slide'
                        ? 'slider'
                        : String(body.placement || body.slot || 'hero')
                              .trim()
                              .toLowerCase();
                const imgDesk = String(body.image_url || body.image || '/assets/images/product1.webp').trim();
                const imgMob = String(body.image_mobile_url || body.image_mobile || '').trim();
                const rawStat = String(body.status || 'active').trim().toLowerCase();
                const safeStat = rawStat === 'inactive' || rawStat === 'draft' ? 'inactive' : 'active';
                const safeOrd = Math.max(0, Number(body.display_order || 1) || 1);
                const ins = await env.DB.prepare(
                    'INSERT INTO banners (title, subtitle, tagline, badge, cta_text, cta_link, image_url, image_mobile_url, placement, status, display_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        title,
                        String(body.subtitle || '').trim(),
                        String(body.tagline || '').trim(),
                        String(body.badge_text || body.badge || '').trim(),
                        String(body.button_text || body.cta_text || 'Explore Collection').trim(),
                        String(body.link_url || body.cta_link || body.cta_url || '/shop').trim(),
                        imgDesk,
                        imgMob,
                        placement,
                        safeStat,
                        safeOrd
                    )
                    .run();
                const newId = Number(ins.meta?.last_row_id || 0);
                const savedBanner = newId
                    ? await env.DB.prepare('SELECT * FROM banners WHERE id = ? LIMIT 1').bind(newId).first().catch(() => null)
                    : null;
                return jsonResponse(
                    { success: true, id: newId, banner: savedBanner, message: 'Banner saved live in D1.' },
                    201
                );
            }
            if (action === 'update_banner' || action === 'save_banner') {
                if (id <= 0) return jsonResponse({ success: false, message: 'Valid banner ID required.' }, 400);
                const cur = await env.DB.prepare('SELECT * FROM banners WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Banner not found.' }, 404);
                const nxtTitle = String(body.title !== undefined ? body.title : cur.title || '').trim();
                const nxtSub = body.subtitle !== undefined ? String(body.subtitle).trim() : String(cur.subtitle || '');
                const nxtTag = body.tagline !== undefined ? String(body.tagline).trim() : String(cur.tagline || '');
                const nxtBadge =
                    body.badge_text !== undefined
                        ? String(body.badge_text).trim()
                        : body.badge !== undefined
                          ? String(body.badge).trim()
                          : String(cur.badge || '');
                const nxtCtaTxt =
                    body.button_text !== undefined
                        ? String(body.button_text).trim()
                        : body.cta_text !== undefined
                          ? String(body.cta_text).trim()
                          : String(cur.cta_text || 'Explore');
                const nxtCtaLink =
                    body.link_url !== undefined
                        ? String(body.link_url).trim()
                        : body.cta_link !== undefined
                          ? String(body.cta_link).trim()
                          : body.cta_url !== undefined
                            ? String(body.cta_url).trim()
                            : String(cur.cta_link || '/shop');
                const nxtImg =
                    body.image_url !== undefined
                        ? String(body.image_url).trim()
                        : body.image !== undefined
                          ? String(body.image).trim()
                          : String(cur.image_url || '/assets/images/product1.webp');
                const nxtMob =
                    body.image_mobile_url !== undefined
                        ? String(body.image_mobile_url).trim()
                        : body.image_mobile !== undefined
                          ? String(body.image_mobile).trim()
                          : String(cur.image_mobile_url || '');
                const nxtPlace = (
                    body.placement !== undefined
                        ? String(body.placement)
                        : body.slot !== undefined
                          ? String(body.slot)
                          : String(cur.placement || 'hero')
                )
                    .trim()
                    .toLowerCase();
                const rawStat = body.status !== undefined ? String(body.status) : String(cur.status || 'active');
                const nxtStat =
                    rawStat.trim().toLowerCase() === 'inactive' || rawStat.trim().toLowerCase() === 'draft'
                        ? 'inactive'
                        : 'active';
                const nxtOrd =
                    body.display_order !== undefined
                        ? Math.max(0, Number(body.display_order || 0))
                        : Number(cur.display_order || 1);
                await env.DB.prepare(
                    'UPDATE banners SET title = ?, subtitle = ?, tagline = ?, badge = ?, cta_text = ?, cta_link = ?, image_url = ?, image_mobile_url = ?, placement = ?, status = ?, display_order = ? WHERE id = ?'
                )
                    .bind(
                        nxtTitle,
                        nxtSub,
                        nxtTag,
                        nxtBadge,
                        nxtCtaTxt,
                        nxtCtaLink,
                        nxtImg,
                        nxtMob,
                        nxtPlace,
                        nxtStat,
                        nxtOrd,
                        id
                    )
                    .run();
                const updatedBanner = await env.DB.prepare('SELECT * FROM banners WHERE id = ? LIMIT 1')
                    .bind(id)
                    .first()
                    .catch(() => null);
                return jsonResponse({ success: true, id, banner: updatedBanner, message: 'Banner updated live in D1.' });
            }
            if (action === 'duplicate_banner') {
                if (id <= 0) return jsonResponse({ success: false, message: 'Valid banner ID required.' }, 400);
                const cur = await env.DB.prepare('SELECT * FROM banners WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Banner not found.' }, 404);
                const maxRow = await env.DB.prepare(
                    'SELECT COALESCE(MAX(display_order), 0) AS mx FROM banners WHERE LOWER(placement) = LOWER(?)'
                )
                    .bind(String(cur.placement || 'hero'))
                    .first()
                    .catch(() => null);
                const nextOrd = Number(maxRow?.mx || cur.display_order || 1) + 1;
                const copyTitle = `${String(cur.title || 'Banner').trim()} (Copy)`;
                const ins = await env.DB.prepare(
                    'INSERT INTO banners (title, subtitle, tagline, badge, cta_text, cta_link, image_url, image_mobile_url, placement, status, display_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        copyTitle,
                        String(cur.subtitle || ''),
                        String(cur.tagline || ''),
                        String(cur.badge || ''),
                        String(cur.cta_text || 'Explore Collection'),
                        String(cur.cta_link || '/shop'),
                        String(cur.image_url || '/assets/images/product1.webp'),
                        String(cur.image_mobile_url || ''),
                        String(cur.placement || 'hero'),
                        'inactive',
                        nextOrd
                    )
                    .run();
                const newId = Number(ins.meta?.last_row_id || 0);
                const cloned = newId
                    ? await env.DB.prepare('SELECT * FROM banners WHERE id = ? LIMIT 1').bind(newId).first().catch(() => null)
                    : null;
                return jsonResponse(
                    { success: true, id: newId, banner: cloned, message: 'Banner duplicated as Inactive draft.' },
                    201
                );
            }
            if (action === 'toggle_banner') {
                if (id <= 0) return jsonResponse({ success: false, message: 'Valid banner ID required.' }, 400);
                const cur = await env.DB.prepare('SELECT status FROM banners WHERE id = ? LIMIT 1').bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Banner not found.' }, 404);
                const rawNext = String(body.status || (cur.status === 'active' ? 'inactive' : 'active'))
                    .trim()
                    .toLowerCase();
                const next = rawNext === 'inactive' || rawNext === 'draft' ? 'inactive' : 'active';
                await env.DB.prepare('UPDATE banners SET status = ? WHERE id = ?').bind(next, id).run();
                return jsonResponse({ success: true, id, status: next, message: `Banner marked ${next}.` });
            }
            if (action === 'reorder_slide') {
                if (id <= 0) return jsonResponse({ success: false, message: 'Valid banner ID required.' }, 400);
                const ord = Math.max(0, Number(body.display_order || 0));
                await env.DB.prepare('UPDATE banners SET display_order = ? WHERE id = ?').bind(ord, id).run();
                return jsonResponse({ success: true, id, display_order: ord, message: `Slide order set to ${ord}.` });
            }
            if (action === 'reorder_banners') {
                const items = Array.isArray(body.items)
                    ? body.items
                    : safeParseJsonArray(body.items || body.order || '[]');
                const stmts = [];
                for (let i = 0; i < items.length; i++) {
                    const it = items[i];
                    const bid = Number(typeof it === 'object' ? it.id : it);
                    const ord = Math.max(0, Number(typeof it === 'object' ? (it.display_order ?? i + 1) : i + 1));
                    if (bid > 0) {
                        stmts.push(env.DB.prepare('UPDATE banners SET display_order = ? WHERE id = ?').bind(ord, bid));
                    }
                }
                if (stmts.length > 0) {
                    if (typeof env.DB.batch === 'function') await env.DB.batch(stmts);
                    else for (const s of stmts) await s.run();
                }
                return jsonResponse({ success: true, message: 'Banners reordered live in D1.' });
            }
            if (action === 'delete_banner' || action === 'delete_slide') {
                if (id <= 0) return jsonResponse({ success: false, message: 'Valid banner ID required.' }, 400);
                const res = await env.DB.prepare('DELETE FROM banners WHERE id = ?').bind(id).run();
                if (Number(res?.meta?.changes || 0) === 0) {
                    return jsonResponse({ success: false, message: 'Banner not found.' }, 404);
                }
                return jsonResponse({
                    success: true,
                    id,
                    deleted: Number(res?.meta?.changes || 0),
                    message: 'Banner deleted from D1.',
                });
            }
            if (action === 'create_announcement') {
                const msg = String(body.message || '').trim();
                if (!msg) return jsonResponse({ success: false, message: 'Announcement message required.' }, 400);
                const ins = await env.DB.prepare(
                    'INSERT INTO announcements (title, message, link_url, bg_color, text_color, placement, status, display_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        String(body.title || ''),
                        msg,
                        String(body.link_url || '/shop'),
                        String(body.bg_color || '#8A681F'),
                        String(body.text_color || '#FFFFFF'),
                        String(body.placement || 'top_bar'),
                        String(body.status || 'active'),
                        Number(body.display_order || 1)
                    )
                    .run();
                return jsonResponse(
                    { success: true, id: Number(ins.meta?.last_row_id || 0), message: 'Announcement saved in D1.' },
                    201
                );
            }
            if (action === 'toggle_announcement' && id > 0) {
                const cur = await env.DB.prepare('SELECT status FROM announcements WHERE id = ? LIMIT 1')
                    .bind(id)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Announcement not found.' }, 404);
                const next = String(body.status || (cur.status === 'active' ? 'inactive' : 'active')).toLowerCase();
                await env.DB.prepare('UPDATE announcements SET status = ? WHERE id = ?').bind(next, id).run();
                return jsonResponse({ success: true, id, status: next, message: `Announcement marked ${next}.` });
            }
            if (action === 'delete_announcement' && id > 0) {
                await env.DB.prepare('DELETE FROM announcements WHERE id = ?').bind(id).run();
                return jsonResponse({ success: true, id, message: 'Announcement deleted.' });
            }
            if (action === 'create_collection') {
                const title = String(body.title || '').trim();
                if (!title) return jsonResponse({ success: false, message: 'Collection title required.' }, 400);
                const slug = slugify(body.slug || title) || `col-${Date.now()}`;
                const pIds = Array.isArray(body.product_ids)
                    ? body.product_ids.map(Number).filter((n) => n > 0)
                    : safeParseJsonArray(body.product_ids_json || '[]')
                          .map(Number)
                          .filter((n) => n > 0);
                const ins = await env.DB.prepare(
                    'INSERT INTO curated_collections (title, slug, description, tagline, badge, image_url, product_ids_json, is_featured, start_date, end_date, status, display_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        title,
                        slug,
                        String(body.description || ''),
                        String(body.tagline || ''),
                        String(body.badge || ''),
                        String(body.image_url || body.image || '/assets/images/product1.webp'),
                        JSON.stringify(pIds),
                        body.is_featured ? 1 : 0,
                        String(body.start_date || ''),
                        String(body.end_date || ''),
                        String(body.status || 'active'),
                        Number(body.display_order || 1)
                    )
                    .run();
                return jsonResponse(
                    { success: true, id: Number(ins.meta?.last_row_id || 0), slug, message: 'Collection saved in D1.' },
                    201
                );
            }
            if (action === 'update_collection' && id > 0) {
                const cur = await env.DB.prepare('SELECT * FROM curated_collections WHERE id = ? LIMIT 1')
                    .bind(id)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Collection not found.' }, 404);
                const nextTitle = String(body.title !== undefined ? body.title : cur.title || '').trim();
                const nextSlug = slugify(body.slug || nextTitle || cur.slug);
                const nextDesc =
                    body.description !== undefined ? String(body.description) : String(cur.description || '');
                const nextTag = body.tagline !== undefined ? String(body.tagline) : String(cur.tagline || '');
                const nextBadge = body.badge !== undefined ? String(body.badge) : String(cur.badge || '');
                const nextImg =
                    body.image_url !== undefined
                        ? String(body.image_url)
                        : body.image !== undefined
                          ? String(body.image)
                          : String(cur.image_url || '/assets/images/product1.webp');
                const nextPidsJson =
                    body.product_ids !== undefined
                        ? JSON.stringify(
                              (Array.isArray(body.product_ids) ? body.product_ids : []).map(Number).filter((n) => n > 0)
                          )
                        : body.product_ids_json !== undefined
                          ? String(body.product_ids_json)
                          : String(cur.product_ids_json || '[]');
                const nextFeat =
                    body.is_featured !== undefined ? (body.is_featured ? 1 : 0) : Number(cur.is_featured || 0);
                const nextStart =
                    body.start_date !== undefined ? String(body.start_date) : String(cur.start_date || '');
                const nextEnd = body.end_date !== undefined ? String(body.end_date) : String(cur.end_date || '');
                const nextStat = body.status !== undefined ? String(body.status) : String(cur.status || 'active');
                const nextOrd =
                    body.display_order !== undefined ? Number(body.display_order) : Number(cur.display_order || 1);
                await env.DB.prepare(
                    'UPDATE curated_collections SET title = ?, slug = ?, description = ?, tagline = ?, badge = ?, image_url = ?, product_ids_json = ?, is_featured = ?, start_date = ?, end_date = ?, status = ?, display_order = ? WHERE id = ?'
                )
                    .bind(
                        nextTitle,
                        nextSlug,
                        nextDesc,
                        nextTag,
                        nextBadge,
                        nextImg,
                        nextPidsJson,
                        nextFeat,
                        nextStart,
                        nextEnd,
                        nextStat,
                        nextOrd,
                        id
                    )
                    .run();
                return jsonResponse({ success: true, id, slug: nextSlug, message: 'Collection updated in D1.' });
            }
            if (action === 'toggle_collection' && id > 0) {
                const cur = await env.DB.prepare('SELECT status FROM curated_collections WHERE id = ? LIMIT 1')
                    .bind(id)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Collection not found.' }, 404);
                const next = cur.status === 'active' ? 'inactive' : 'active';
                await env.DB.prepare('UPDATE curated_collections SET status = ? WHERE id = ?').bind(next, id).run();
                return jsonResponse({ success: true, id, status: next, message: `Collection marked ${next}.` });
            }
            if (action === 'delete_collection' && id > 0) {
                await env.DB.prepare('DELETE FROM curated_collections WHERE id = ?').bind(id).run();
                return jsonResponse({ success: true, id, message: 'Collection deleted.' });
            }
            if (action === 'save_menu') {
                const items = Array.isArray(body.items) ? body.items : safeParseJsonArray(body.items || '[]');
                const json = JSON.stringify(items);
                await env.DB.prepare(
                    'INSERT INTO settings (key_name, value, value_text, category) VALUES (?, ?, ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text'
                )
                    .bind('store_navigation_menu', json, json, 'navigation')
                    .run();
                return jsonResponse({
                    success: true,
                    items,
                    count: items.length,
                    message: 'Store navigation saved live in D1.',
                });
            }
            if (action === 'save_seo') {
                const route = String(body.page_route || '/').trim();
                await env.DB.prepare(
                    'INSERT INTO seo_metadata (page_route, meta_title, meta_description, meta_keywords, og_title, og_description, canonical_url, og_image) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(page_route) DO UPDATE SET meta_title = excluded.meta_title, meta_description = excluded.meta_description, meta_keywords = excluded.meta_keywords, og_title = excluded.og_title, og_description = excluded.og_description, canonical_url = excluded.canonical_url, og_image = excluded.og_image'
                )
                    .bind(
                        route,
                        String(body.meta_title || ''),
                        String(body.meta_description || ''),
                        String(body.meta_keywords || ''),
                        String(body.og_title || ''),
                        String(body.og_description || ''),
                        String(body.canonical_url || ''),
                        String(body.og_image_url || body.og_image || '/assets/images/logo.png')
                    )
                    .run();
                return jsonResponse({ success: true, page_route: route, message: 'SEO metadata saved in D1.' });
            }
            if (action === 'create_template') {
                const title = String(body.title || 'Template').trim();
                const tKey = slugify(body.template_key || title) || `tpl-${Date.now()}`;
                await env.DB.prepare(
                    'INSERT INTO share_templates (template_key, channel, title, content_body, status) VALUES (?, ?, ?, ?, ?) ON CONFLICT(template_key) DO UPDATE SET title = excluded.title, content_body = excluded.content_body'
                )
                    .bind(
                        tKey,
                        String(body.channel || 'whatsapp'),
                        title,
                        String(body.content_body || body.content || ''),
                        String(body.status || 'active')
                    )
                    .run();
                return jsonResponse({ success: true, template_key: tKey, message: 'Share template saved in D1.' }, 201);
            }
            if (action === 'delete_template' && id > 0) {
                await env.DB.prepare('DELETE FROM share_templates WHERE id = ?').bind(id).run();
                return jsonResponse({ success: true, id, message: 'Share template deleted.' });
            }
            if (action === 'create_section') {
                const sKey = slugify(body.section_key || body.title) || `sec-${Date.now()}`;
                await env.DB.prepare(
                    'INSERT INTO homepage_sections (section_key, title, subtitle, display_order, is_active) VALUES (?, ?, ?, ?, 1) ON CONFLICT(section_key) DO UPDATE SET title = excluded.title, subtitle = excluded.subtitle, display_order = excluded.display_order'
                )
                    .bind(
                        sKey,
                        String(body.title || sKey),
                        String(body.subtitle || ''),
                        Number(body.display_order || 1)
                    )
                    .run();
                return jsonResponse({ success: true, message: 'Homepage section saved.' }, 201);
            }
            if (action === 'toggle_active' && id > 0) {
                const nextActive = String(body.current_active) === '1' ? 0 : 1;
                await env.DB.prepare('UPDATE homepage_sections SET is_active = ? WHERE id = ?')
                    .bind(nextActive, id)
                    .run();
                return jsonResponse({
                    success: true,
                    is_active: nextActive,
                    message: 'Homepage section visibility updated.',
                });
            }
            if (action === 'create_channel') {
                await env.DB.prepare(
                    'INSERT INTO social_channels (platform, title, handle, url, display_order, status) VALUES (?, ?, ?, ?, ?, ?)'
                )
                    .bind(
                        String(body.platform || 'whatsapp'),
                        String(body.title || 'Channel'),
                        String(body.handle || ''),
                        String(body.url || ''),
                        Number(body.display_order || 1),
                        'active'
                    )
                    .run();
                return jsonResponse({ success: true, message: 'Social channel added.' }, 201);
            }
            if (action === 'delete_channel' && id > 0) {
                await env.DB.prepare('DELETE FROM social_channels WHERE id = ?').bind(id).run();
                return jsonResponse({ success: true, message: 'Social channel removed.' });
            }
            if (action === 'save_orders' || action === 'reorder_sections') {
                const stmts = [];
                if (Array.isArray(body.sections)) {
                    body.sections.forEach((sec, idx) => {
                        const sid = Number(sec?.id || sec || 0);
                        const ord = sec && typeof sec === 'object' && sec.display_order != null ? Number(sec.display_order) : idx + 1;
                        if (sid > 0) {
                            stmts.push(
                                env.DB.prepare('UPDATE homepage_sections SET display_order = ? WHERE id = ?').bind(
                                    Math.max(0, ord),
                                    sid
                                )
                            );
                        }
                    });
                } else {
                    const ordersObj = body.order && typeof body.order === 'object' ? body.order : {};
                    for (const [secId, ordVal] of Object.entries(ordersObj)) {
                        const sid = Number(secId);
                        if (sid > 0) {
                            stmts.push(
                                env.DB.prepare('UPDATE homepage_sections SET display_order = ? WHERE id = ?').bind(
                                    Math.max(0, Number(ordVal || 0)),
                                    sid
                                )
                            );
                        }
                    }
                }
                let updated = stmts.length;
                if (stmts.length > 0) {
                    if (typeof env.DB.batch === 'function') await env.DB.batch(stmts);
                    else for (const s of stmts) await s.run();
                }
                return jsonResponse({ success: true, updated, message: 'Homepage section order saved in D1.' });
            }
            if (action === 'publish_all_cms') {
                const nowIso = new Date().toISOString();
                await env.DB.prepare(
                    "INSERT INTO settings (key_name, value, value_text, category) VALUES ('cms_last_published_at', ?, ?, 'cms') ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text"
                )
                    .bind(nowIso, nowIso)
                    .run();
                await env.DB.prepare("UPDATE homepage_sections SET status = 'active' WHERE LOWER(COALESCE(status, '')) = 'draft'")
                    .run()
                    .catch(() => null);
                await env.DB.prepare("UPDATE cms_pages SET status = 'published', updated_at = CURRENT_TIMESTAMP WHERE LOWER(COALESCE(status, '')) = 'draft'")
                    .run()
                    .catch(() => null);
                return jsonResponse({ success: true, published_at: nowIso, message: 'All draft CMS sections & pages published.' });
            }
            if (action === 'add_product' || action === 'remove_product') {
                const pid = Number(body.product_id || id || 0);
                const cType = String(body.type || 'featured').toLowerCase();
                const colMap = {
                    featured: 'is_featured',
                    bestseller: 'is_bestseller',
                    new_arrival: 'is_new_arrival',
                    trending: 'is_featured',
                };
                const col = colMap[cType] || 'is_featured';
                if (pid <= 0) return jsonResponse({ success: false, message: 'Valid product_id required.' }, 400);
                const val = action === 'add_product' ? 1 : 0;
                await env.DB.prepare(`UPDATE products SET ${col} = ? WHERE id = ?`).bind(val, pid).run();
                return jsonResponse({
                    success: true,
                    product_id: pid,
                    type: cType,
                    pinned: val,
                    message:
                        val === 1
                            ? `Product #${pid} pinned to ${cType} reel in D1.`
                            : `Product #${pid} removed from ${cType} reel.`,
                });
            }
            if (action === 'toggle_status' && id > 0) {
                const tbl =
                    body.target === 'announcement'
                        ? 'announcements'
                        : body.target === 'collection'
                          ? 'curated_collections'
                          : 'banners';
                const cur = await env.DB.prepare(`SELECT status FROM ${tbl} WHERE id = ? LIMIT 1`).bind(id).first();
                if (!cur) return jsonResponse({ success: false, message: 'Record not found.' }, 404);
                const next =
                    body.status && ['active', 'inactive'].includes(String(body.status).toLowerCase())
                        ? String(body.status).toLowerCase()
                        : String(cur.status || 'active') === 'active'
                          ? 'inactive'
                          : 'active';
                await env.DB.prepare(`UPDATE ${tbl} SET status = ? WHERE id = ?`).bind(next, id).run();
                return jsonResponse({ success: true, id, status: next, message: `Status updated to ${next}.` });
            }
            if (action === 'save_merchandising') {
                const catName = String(body.category || 'default').trim();
                const items = Array.isArray(body.items) ? body.items : [];
                await env.DB.prepare(
                    'INSERT INTO settings (key_name, value, value_text, category) VALUES (?, ?, ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text'
                )
                    .bind(
                        `merchandising_${slugify(catName)}`,
                        JSON.stringify(items),
                        JSON.stringify(items),
                        'merchandising'
                    )
                    .run();
                const stmts = [];
                for (const it of items) {
                    const rawId = Number(String(it.id || '').replace(/[^0-9]/g, ''));
                    if (rawId > 0) {
                        stmts.push(
                            env.DB.prepare('UPDATE products SET is_featured = ? WHERE id = ?').bind(
                                it.pinned ? 1 : 0,
                                rawId
                            )
                        );
                    }
                }
                if (stmts.length > 0) {
                    if (typeof env.DB.batch === 'function') await env.DB.batch(stmts).catch(() => null);
                    else for (const s of stmts) await s.run().catch(() => null);
                }
                return jsonResponse({
                    success: true,
                    category: catName,
                    saved: items.length,
                    message: `Merchandising layout saved for ${catName} in D1.`,
                });
            }
            // Explicit CMS page save fallback (avoid eating unknown action verbs)
            if (action && action !== 'save_cms_page' && action !== 'save_cms') {
                return jsonResponse({ success: false, message: `Unsupported content action: ${action}` }, 400);
            }
            const pageKey = slugify(body.page || body.slug || 'about_us');
            for (const [k, v] of Object.entries(body)) {
                if (['action', 'page', 'slug', '_csrf', 'csrf_token'].includes(k)) continue;
                const sk = `cms_${pageKey}_${k}`;
                await env.DB.prepare(
                    'INSERT INTO settings (key_name, value, value_text, category) VALUES (?, ?, ?, ?) ON CONFLICT(key_name) DO UPDATE SET value = excluded.value, value_text = excluded.value_text'
                )
                    .bind(
                        sk,
                        typeof v === 'string' ? v : JSON.stringify(v),
                        typeof v === 'string' ? v : JSON.stringify(v),
                        'cms'
                    )
                    .run();
            }
            return jsonResponse({ success: true, message: 'CMS content published live in Cloudflare D1.' });
        }

        const showAllContent = Boolean(session.isAdmin);
        const filterWhere = showAllContent ? '' : " WHERE status = 'active'";
        const reqType = String(url.searchParams.get('type') || '').trim().toLowerCase();
        if (reqType === 'banners') {
            const [bRes, pRes] = await Promise.all([
                env.DB.prepare(`SELECT * FROM banners${filterWhere} ORDER BY display_order ASC, id ASC`).all(),
                env.DB.prepare(
                    "SELECT LOWER(COALESCE(placement, 'hero')) AS placement, LOWER(COALESCE(status, 'active')) AS status, COUNT(*) AS cnt FROM banners GROUP BY 1, 2"
                )
                    .all()
                    .catch(() => ({ results: [] })),
            ]);
            const placements = {};
            for (const pr of pRes.results || []) {
                const pl = String(pr.placement || 'hero');
                if (!placements[pl]) placements[pl] = { active: 0, inactive: 0, total: 0 };
                const cnt = Number(pr.cnt || 0);
                placements[pl].total += cnt;
                if (pr.status === 'active') placements[pl].active += cnt;
                else placements[pl].inactive += cnt;
            }
            return jsonResponse(
                { success: true, banners: bRes.results || [], banner_placements: placements },
                200,
                !showAllContent && request.method === 'GET'
                    ? { 'cache-control': 'private, max-age=30, stale-while-revalidate=120' }
                    : {}
            );
        }
        const [
            banners,
            allBannerPlacements,
            announcements,
            collections,
            categories,
            sections,
            socials,
            seo,
            templates,
            navSetting,
            merchSettings,
            pubContactRows,
        ] = await Promise.all([
            env.DB.prepare(`SELECT * FROM banners${filterWhere} ORDER BY display_order ASC, id ASC`).all(),
            env.DB.prepare('SELECT LOWER(COALESCE(placement, \'hero\')) AS placement, LOWER(COALESCE(status, \'active\')) AS status, COUNT(*) AS cnt FROM banners GROUP BY 1, 2')
                .all()
                .catch(() => ({ results: [] })),
            env.DB.prepare(`SELECT * FROM announcements${filterWhere} ORDER BY display_order ASC, id ASC`).all(),
            env.DB.prepare(`SELECT * FROM curated_collections${filterWhere} ORDER BY display_order ASC, id ASC`).all(),
            env.DB.prepare(`SELECT * FROM categories${filterWhere} ORDER BY display_order ASC, id ASC`).all(),
            env.DB.prepare('SELECT * FROM homepage_sections ORDER BY display_order ASC').all(),
            env.DB.prepare('SELECT * FROM social_channels ORDER BY display_order ASC').all(),
            env.DB.prepare('SELECT * FROM seo_metadata ORDER BY id ASC').all(),
            env.DB.prepare('SELECT * FROM share_templates ORDER BY id ASC').all(),
            env.DB.prepare("SELECT value FROM settings WHERE key_name = 'store_navigation_menu' LIMIT 1")
                .first()
                .catch(() => null),
            env.DB.prepare("SELECT key_name, value FROM settings WHERE category = 'merchandising'")
                .all()
                .catch(() => ({ results: [] })),
            env.DB.prepare(
                "SELECT key_name, value FROM settings WHERE key_name IN ('store_title','store_name','site_name','company_legal_name','store_tagline','logo_url','site_logo','brand_logo','contact_showroom_address','warehouse_address','company_address','company_state','company_gstin','contact_gstin','contact_whatsapp_hotline','whatsapp_number','whatsapp_display','support_phone','contact_support_email','support_email','invoice_terms','bank_name','bank_account_no','bank_account','bank_ifsc','upi_vpa','store_upi_id')"
            )
                .all()
                .catch(() => ({ results: [] })),
        ]);
        const navItems = navSetting?.value ? safeParseJsonArray(navSetting.value) : [];
        const merchMap = {};
        for (const m of merchSettings.results || []) {
            merchMap[String(m.key_name || '')] = safeParseJsonArray(m.value || '[]');
        }
        const pubMap = {};
        for (const pr of pubContactRows.results || []) {
            const v = String(pr.value || '').trim();
            if (v) pubMap[String(pr.key_name || '')] = v;
        }
        const rawPubEmail = pubMap.contact_support_email || pubMap.support_email || '';
        const cleanPubEmail =
            rawPubEmail && !/arniya\.in|yourdomain\.com/i.test(rawPubEmail) ? rawPubEmail : '';
        const rawPubState = pubMap.company_state || '24-Gujarat';
        const cleanPubState = rawPubState === 'Gujarat' ? '24-Gujarat' : rawPubState;
        const livePubBrand = pubMap.store_title || pubMap.store_name || pubMap.site_name || "DT Brand's";
        const publicContact = {
            brand_name: livePubBrand,
            store_title: livePubBrand,
            company_legal_name: pubMap.store_title || pubMap.company_legal_name || pubMap.store_name || pubMap.site_name || livePubBrand,
            logo_url: pubMap.logo_url || pubMap.site_logo || pubMap.brand_logo || '/assets/images/logo.png',
            tagline: pubMap.store_tagline || '',
            address:
                pubMap.warehouse_address ||
                pubMap.contact_showroom_address ||
                pubMap.company_address ||
                'Ring Road, Surat Textile Market, Surat, Gujarat 395002',
            state: cleanPubState,
            gstin: pubMap.company_gstin || pubMap.contact_gstin || '',
            phone:
                pubMap.whatsapp_display ||
                pubMap.contact_whatsapp_hotline ||
                pubMap.support_phone ||
                pubMap.whatsapp_number ||
                '+91 70463 63528',
            whatsapp:
                (pubMap.contact_whatsapp_hotline || pubMap.whatsapp_number || pubMap.support_phone || '917046363528')
                    .replace(/\D+/g, '') || '917046363528',
            email: cleanPubEmail,
            invoice_terms:
                pubMap.invoice_terms ||
                'Goods once sold will not be taken back or exchanged. Subject to Surat Jurisdiction. Thank you for doing business with us.',
            bank_name: pubMap.bank_name || '',
            bank_account: pubMap.bank_account_no || pubMap.bank_account || '',
            bank_ifsc: pubMap.bank_ifsc || '',
            upi_vpa: pubMap.upi_vpa || pubMap.store_upi_id || '',
        };
        const bannerRows = banners.results || [];
        const heroOnlyBanners = bannerRows.filter((b) => {
            const p = String(b.placement || 'hero').trim().toLowerCase();
            return p === 'hero' || p === 'slider' || p === '';
        });
        const shopOnlyBanners = bannerRows.filter((b) => String(b.placement || '').trim().toLowerCase() === 'shop_banner');
        const sigOnlyBanners = bannerRows.filter((b) => String(b.placement || '').trim().toLowerCase() === 'signature_collection');
        const configuredPlacements = [];
        const placementCounts = {
            all: 0,
            active: 0,
            inactive: 0,
            hero: 0,
            promo_strip: 0,
            sidebar: 0,
            popup: 0,
            signature_collection: 0,
            shop_banner: 0,
        };
        for (const pr of allBannerPlacements.results || []) {
            const pl = String(pr.placement || 'hero').trim().toLowerCase();
            const st = String(pr.status || 'active').trim().toLowerCase();
            const cnt = Number(pr.cnt || 0);
            if (cnt > 0 && !configuredPlacements.includes(pl)) configuredPlacements.push(pl);
            placementCounts.all += cnt;
            if (st === 'active') placementCounts.active += cnt;
            else placementCounts.inactive += cnt;
            if (pl === 'hero' || pl === 'slider' || pl === '') placementCounts.hero += cnt;
            else if (placementCounts[pl] !== undefined) placementCounts[pl] += cnt;
        }
        return jsonResponse(
            {
                success: true,
                hero_banners: heroOnlyBanners,
                shop_banners: shopOnlyBanners,
                signature_banners: sigOnlyBanners,
                banners: bannerRows,
                configured_placements: configuredPlacements,
                placement_counts: placementCounts,
                announcements: announcements.results || [],
                collections: collections.results || [],
                categories: categories.results || [],
                homepage_sections: sections.results || [],
                social_channels: socials.results || [],
                seo: seo.results || [],
                share_templates: templates.results || [],
                navigation_items: navItems,
                merchandising: merchMap,
                public_contact: publicContact,
            },
            200,
            !showAllContent && request.method === 'GET'
                ? { 'cache-control': 'private, max-age=30, stale-while-revalidate=120' }
                : {}
        );
    }
    return null;
}

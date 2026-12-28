/**
 * DT Brand's API Domain Module: Products CRUD, Bulk Actions, Import/Export & Storefront Catalog
 * Owns: /api/products.php, /api/products/export.php, /api/products/import.php, /api/seed_demo_catalog.php
 */

import {
    REF_COOKIE,
    bumpCatalogCacheVersion,
    ensureB2bAndLinkSchema,
    getSigningSecret,
    jsonResponse,
    logAudit,
    normalizeProduct,
    parseCookies,
    readRequestBody,
    slugify,
    verifyToken,
} from '../utils.js';

export async function handleProductRoutes(request, url, env, session, path, deps) {
    const {
        requireAdmin,
        parseCsvText,
        generateUniqueAutoSku,
        ensureUniqueProductSlug,
        syncProductMediaAndVariants,
        enrichProductsWithMediaAndVariants,
        extractMediaUrlsFromValue,
        cleanupOrphanProductMedia,
        resolveAttributedLink,
    } = deps;
    return handleProducts(request, url, env, session, path);

    async function handleProducts(request, url, env, session, path) {
        if (path === '/api/products/export.php') {
            const deny = requireAdmin(session, 'export products');
            if (deny) return deny;
            const scope = String(url.searchParams.get('scope') || 'all')
                .trim()
                .toLowerCase();
            const rowsRes = await env.DB.prepare('SELECT * FROM products ORDER BY id DESC').all();
            let rows = rowsRes.results || [];
            if (scope === 'inventory') {
                rows = rows.filter((r) => Number(r.stock_qty || 0) <= 25 || String(r.status || '') === 'out_of_stock');
            } else if (scope === 'featured') {
                rows = rows.filter((r) => Number(r.is_featured || 0) === 1);
            } else if (scope === 'bestsellers') {
                rows = rows.filter((r) => Number(r.is_bestseller || 0) === 1);
            } else if (scope === 'new_arrivals') {
                rows = rows.filter(
                    (r) =>
                        Number(r.is_new_arrival || 0) === 1 ||
                        String(r.badge || '')
                            .toLowerCase()
                            .includes('new')
                );
            }
            const header =
                scope === 'wholesale'
                    ? 'id,sku,title,category_name,fabric,selling_type,moq_single,moq_full_set,wholesale_price,reseller_price,retail_price,stock_qty,status'
                    : scope === 'inventory'
                      ? 'id,sku,title,category_name,stock_qty,status,wholesale_price,stock_valuation_inr'
                      : 'id,sku,title,category_name,subcategory,brand,fabric,mrp,retail_price,wholesale_price,reseller_price,stock_qty,status,is_featured,is_bestseller';
            const lines = rows.map((r) => {
                const vals =
                    scope === 'wholesale'
                        ? [
                              r.id,
                              r.sku,
                              r.title,
                              r.category_name,
                              r.fabric,
                              r.selling_type || 'single_piece',
                              r.moq_single || 1,
                              r.moq_full_set || 8,
                              r.wholesale_price,
                              r.reseller_price,
                              r.retail_price,
                              r.stock_qty,
                              r.status,
                          ]
                        : scope === 'inventory'
                          ? [
                                r.id,
                                r.sku,
                                r.title,
                                r.category_name,
                                r.stock_qty,
                                r.status,
                                r.wholesale_price,
                                Math.round(Number(r.stock_qty || 0) * Number(r.wholesale_price || r.retail_price || 0)),
                            ]
                          : [
                                r.id,
                                r.sku,
                                r.title,
                                r.category_name,
                                r.subcategory || '',
                                r.brand || "DT Brand's",
                                r.fabric,
                                r.mrp,
                                r.retail_price,
                                r.wholesale_price,
                                r.reseller_price,
                                r.stock_qty,
                                r.status,
                                r.is_featured || 0,
                                r.is_bestseller || 0,
                            ];
                return vals
                    .map((v) => {
                        let s = String(v ?? '');
                        if (s.length > 0 && ['=', '+', '-', '@', '\t', '\r'].includes(s[0])) {
                            s = `'${s}`;
                        }
                        return `"${s.replace(/"/g, '""')}"`;
                    })
                    .join(',');
            });
            const safeScope = scope.replace(/[^a-z0-9_-]/g, '') || 'all';
            return new Response([header, ...lines].join('\n'), {
                status: 200,
                headers: {
                    'content-type': 'text/csv; charset=utf-8',
                    'content-disposition': `attachment; filename="dt-products-${safeScope}.csv"`,
                },
            });
        }

        if (path === '/api/products/import.php') {
            const deny = requireAdmin(session, 'import products');
            if (deny) return deny;
            const ct = (request.headers.get('content-type') || '').toLowerCase();
            let rows = [];
            if (ct.includes('multipart/form-data')) {
                const fd = await request.formData();
                const f = fd.get('file') || fd.get('csv');
                if (f && typeof f !== 'string' && typeof f.text === 'function') {
                    rows = parseCsvText(await f.text());
                } else {
                    const rawText = String(fd.get('csv_text') || '');
                    if (rawText) rows = parseCsvText(rawText);
                }
            } else {
                const body = await readRequestBody(request);
                if (Array.isArray(body.products)) rows = body.products;
                else if (typeof body.csv_text === 'string' && body.csv_text.trim()) rows = parseCsvText(body.csv_text);
            }
            let imported = 0;
            let skipped = 0;
            const preview = [];
            for (const item of rows) {
                const sku = String(item.sku || item.sku_code || '')
                    .trim()
                    .toUpperCase();
                const title = String(item.title || item.name || item.product_title || item.product_name || '').trim();
                if (!sku || !title) {
                    skipped++;
                    continue;
                }
                const slug = slugify(`${title}-${sku}`);
                const retail = Number(item.retail_price ?? item.price ?? 1999) || 1999;
                const mrp = Number(item.mrp ?? retail) || retail;
                const wholesale = Number(item.wholesale_price ?? Math.round(retail * 0.45)) || retail;
                const reseller = Number(item.reseller_price ?? Math.round(retail * 0.65)) || retail;
                const stockQty = Math.max(0, Number(item.stock_qty ?? item.stock ?? 50));
                const catName = String(item.category_name || item.category || 'Kanjivaram Silk').trim();
                await env.DB.prepare(
                    `INSERT INTO products (sku, title, slug, category_name, subcategory, brand, fabric, mrp, retail_price, wholesale_price, reseller_price, stock_qty, primary_image, status, description)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT(sku) DO UPDATE SET title = excluded.title, category_name = excluded.category_name, retail_price = excluded.retail_price, wholesale_price = excluded.wholesale_price, reseller_price = excluded.reseller_price, stock_qty = excluded.stock_qty, status = excluded.status`
                )
                    .bind(
                        sku,
                        title,
                        slug,
                        catName,
                        String(item.subcategory || ''),
                        String(item.brand || "DT Brand's"),
                        String(item.fabric || 'Pure Silk'),
                        mrp,
                        retail,
                        wholesale,
                        reseller,
                        stockQty,
                        String(item.primary_image || item.image || '/assets/images/product1.png'),
                        String(item.status || (stockQty > 0 ? 'in_stock' : 'out_of_stock')),
                        String(item.description || '')
                    )
                    .run();
                imported++;
                if (preview.length < 15) {
                    preview.push({
                        sku,
                        title,
                        category_name: catName,
                        retail_price: retail,
                        wholesale_price: wholesale,
                        stock_qty: stockQty,
                    });
                }
            }
            await logAudit(
                env,
                session.admin.email,
                'products_import',
                'product',
                'batch',
                `Imported ${imported} products`,
                request
            );
            return jsonResponse({
                success: true,
                imported,
                skipped,
                preview,
                message: `Imported ${imported} product(s) into D1 SQL (${skipped} skipped).`,
            });
        }

        if (path === '/api/seed_demo_catalog.php') {
            const deny = requireAdmin(session, 'seed demo catalog');
            if (deny) return deny;
            const cnt = await env.DB.prepare('SELECT COUNT(*) AS c FROM products').first();
            return jsonResponse({ success: true, products: Number(cnt?.c || 0), message: 'Catalog verified in D1.' });
        }

        if (request.method === 'POST' || request.method === 'PUT' || request.method === 'DELETE') {
            const deny = requireAdmin(session, 'modify product catalog');
            if (deny) return deny;
            const body = await readRequestBody(request);
            const action = String(body.action || (request.method === 'DELETE' ? 'delete' : 'create')).trim();
            const targetId = Number(body.id || url.searchParams.get('id') || 0);

            if (action === 'create') {
                const title = String(body.title || body.name || '').trim();
                if (!title) return jsonResponse({ success: false, message: 'Product title is required.' }, 400);

                const rawCatName = String(body.category_name || body.category || '').trim();
                let catId = Number(body.category_id || 0);
                let catName = rawCatName;
                if (catId > 0 && !catName) {
                    const catById = await env.DB.prepare('SELECT id, name FROM categories WHERE id = ? LIMIT 1')
                        .bind(catId)
                        .first();
                    if (catById) catName = String(catById.name || '').trim();
                } else if (!catId && catName) {
                    const catRow = await env.DB.prepare(
                        'SELECT id, name FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) OR LOWER(slug) = LOWER(?) LIMIT 1'
                    )
                        .bind(catName, slugify(catName))
                        .first();
                    if (catRow) {
                        catId = Number(catRow.id);
                        catName = String(catRow.name || catName).trim();
                    }
                }
                if (!catName) {
                    return jsonResponse({ success: false, message: 'Product category is required.' }, 400);
                }

                const sellingType =
                    String(body.selling_type || 'single_piece').trim() === 'full_set' ? 'full_set' : 'single_piece';
                const retailInput = Number(body.retail_price ?? body.price ?? 0);
                const fsRetailerInput = Number(body.full_set_retailer_price || 0);
                const retail =
                    sellingType === 'full_set' ? (fsRetailerInput > 0 ? fsRetailerInput : retailInput) : retailInput;
                if (!Number.isFinite(retail) || retail <= 0) {
                    return jsonResponse(
                        { success: false, message: 'A selling price greater than 0 is required.' },
                        400
                    );
                }

                const rawSku = String(body.sku || '')
                    .trim()
                    .toUpperCase();
                let sku = rawSku;
                if (sku) {
                    const existingSku = await env.DB.prepare(
                        'SELECT id FROM products WHERE LOWER(sku) = LOWER(?) LIMIT 1'
                    )
                        .bind(sku)
                        .first();
                    if (existingSku) {
                        return jsonResponse(
                            { success: false, code: 'DUPLICATE_SKU', message: `SKU "${sku}" already exists.` },
                            409
                        );
                    }
                } else {
                    sku = await generateUniqueAutoSku(env);
                }

                const slug = await ensureUniqueProductSlug(env, body.slug || `${title}-${sku}` || title);
                const isFullSet = sellingType === 'full_set';
                const wholesaleRaw = Number(body.wholesale_price || 0);
                const resellerRaw = Number(body.reseller_price || 0);
                const wholesale = isFullSet ? wholesaleRaw : wholesaleRaw > 0 ? wholesaleRaw : retail;
                const reseller = isFullSet ? 0 : resellerRaw > 0 ? resellerRaw : retail;
                const customerPrice = isFullSet ? 0 : Math.max(0, Number(body.customer_price || 0));
                const rawCustomerSale = isFullSet ? 0 : Math.max(0, Number(body.customer_sale_price || 0));
                const rawRetailerSale = isFullSet ? 0 : Math.max(0, Number(body.retailer_sale_price || 0));
                const rawResellerSale = isFullSet ? 0 : Math.max(0, Number(body.reseller_sale_price || 0));
                const rawWholesaleSale = isFullSet ? 0 : Math.max(0, Number(body.wholesale_sale_price || 0));
                const fsRetailer = isFullSet ? (fsRetailerInput > 0 ? fsRetailerInput : retail) : 0;
                const rawFsRetailerSale = isFullSet ? Math.max(0, Number(body.full_set_retailer_sale_price || 0)) : 0;
                const fsWholesale = isFullSet
                    ? Number(body.full_set_wholesale_price || 0) > 0
                        ? Number(body.full_set_wholesale_price)
                        : wholesale > 0
                          ? wholesale
                          : fsRetailer
                    : 0;
                const rawFsWholesaleSale = isFullSet ? Math.max(0, Number(body.full_set_wholesale_sale_price || 0)) : 0;
                const priceWarnings = [];
                const custBase = customerPrice > 0 ? customerPrice : retail;
                const customerSalePrice =
                    rawCustomerSale > 0 && rawCustomerSale >= custBase
                        ? (priceWarnings.push(
                              'Customer sale price ignored because it was not lower than the regular price.'
                          ),
                          0)
                        : rawCustomerSale;
                const retailerSalePrice =
                    rawRetailerSale > 0 && rawRetailerSale >= retail
                        ? (priceWarnings.push(
                              'Trade sale price ignored because it was not lower than the regular price.'
                          ),
                          0)
                        : rawRetailerSale;
                const resellerSalePrice =
                    rawResellerSale > 0 && rawResellerSale >= reseller
                        ? (priceWarnings.push(
                              'Reseller sale price ignored because it was not lower than the reseller price.'
                          ),
                          0)
                        : rawResellerSale;
                const wholesaleSalePrice =
                    rawWholesaleSale > 0 && rawWholesaleSale >= wholesale
                        ? (priceWarnings.push(
                              'Wholesale sale price ignored because it was not lower than the wholesale price.'
                          ),
                          0)
                        : rawWholesaleSale;
                const fsRetailerSale =
                    rawFsRetailerSale > 0 && rawFsRetailerSale >= fsRetailer
                        ? (priceWarnings.push(
                              'Full set sale price ignored because it was not lower than the full set price.'
                          ),
                          0)
                        : rawFsRetailerSale;
                const fsWholesaleSale =
                    rawFsWholesaleSale > 0 && rawFsWholesaleSale >= fsWholesale
                        ? (priceWarnings.push(
                              'Full set wholesale sale price ignored because it was not lower than the full set wholesale price.'
                          ),
                          0)
                        : rawFsWholesaleSale;
                const defaultMrp = isFullSet ? Math.max(fsRetailer, retail) : Math.max(customerPrice, retail);
                const mrp = Number(body.mrp || 0) > 0 ? Math.max(Number(body.mrp), defaultMrp) : defaultMrp;

                const subCatName = String(body.subcategory || body.sub_category || '').trim();
                let subCatId = Number(body.subcategory_id || 0);
                if (!subCatId && subCatName) {
                    const subRow = await env.DB.prepare(
                        catId > 0
                            ? 'SELECT id FROM subcategories WHERE category_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                            : 'SELECT id FROM subcategories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                    )
                        .bind(...(catId > 0 ? [catId, subCatName] : [subCatName]))
                        .first()
                        .catch(() => null);
                    if (subRow) subCatId = Number(subRow.id);
                }

                const primaryImage = String(body.primary_image ?? body.image ?? '').trim();
                const galleryArr = Array.isArray(body.gallery)
                    ? body.gallery.map((u) => String(u || '').trim()).filter(Boolean)
                    : primaryImage
                      ? [primaryImage]
                      : [];

                const isNewArrivalCreate =
                    body.is_new_arrival === undefined || body.is_new_arrival === null || body.is_new_arrival === ''
                        ? 1
                        : Number(body.is_new_arrival) === 1 || String(body.is_new_arrival).toLowerCase() === 'true'
                          ? 1
                          : 0;
                const rawCreateBadge = String(body.badge ?? '').trim();
                const finalCreateBadge = rawCreateBadge || (isNewArrivalCreate === 1 ? 'New Arrival' : '');

                const res = await env.DB.prepare(
                    `INSERT INTO products (sku, title, slug, category_id, category_name, subcategory_id, subcategory, fabric, weave, zari_type, pallu_style, blouse_piece, occasion, brand, mrp, retail_price, retailer_sale_price, wholesale_price, reseller_price, customer_price, customer_sale_price, sale_price, reseller_sale_price, wholesale_sale_price, full_set_retailer_price, full_set_retailer_sale_price, full_set_wholesale_price, full_set_wholesale_sale_price, moq_single, moq_half_set, moq_full_set, moq_master_bale, stock_qty, rating, reviews_count, primary_image, gallery_json, badge, selling_type, status, description, is_featured, is_bestseller, is_new_arrival, meta_title, meta_description)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
                )
                    .bind(
                        sku,
                        title,
                        slug,
                        catId || 0,
                        catName,
                        subCatId,
                        subCatName,
                        String(body.fabric ?? ''),
                        String(body.weave ?? ''),
                        String(body.zari_type ?? ''),
                        String(body.pallu_style ?? ''),
                        String(body.blouse_piece ?? ''),
                        String(body.occasion ?? ''),
                        String(body.brand || "DT Brand's"),
                        mrp,
                        retail,
                        retailerSalePrice,
                        wholesale,
                        reseller,
                        customerPrice,
                        customerSalePrice,
                        Math.max(0, Number(body.sale_price ?? body.sale_discount ?? 0)),
                        resellerSalePrice,
                        wholesaleSalePrice,
                        fsRetailer,
                        fsRetailerSale,
                        fsWholesale,
                        fsWholesaleSale,
                        Math.max(1, Number(body.moq_single ?? 1)),
                        Math.max(0, Number(body.moq_half_set ?? 0)),
                        Math.max(0, Number(body.moq_full_set ?? 0)),
                        Math.max(0, Number(body.moq_master_bale ?? 0)),
                        Math.max(0, Number(body.stock_qty ?? 0)),
                        primaryImage,
                        JSON.stringify(galleryArr),
                        finalCreateBadge,
                        sellingType,
                        String(body.status || 'in_stock'),
                        String(body.description ?? ''),
                        Number(body.is_featured || 0) === 1 || String(body.is_featured) === 'true' ? 1 : 0,
                        Number(body.is_bestseller || 0) === 1 || String(body.is_bestseller) === 'true' ? 1 : 0,
                        isNewArrivalCreate,
                        String(body.meta_title ?? ''),
                        String(body.meta_description ?? '')
                    )
                    .run();
                const newId = Number(res.meta?.last_row_id || 0);
                await syncProductMediaAndVariants(env, newId, sku, { mrp, retail, wholesale, reseller }, body);
                bumpCatalogCacheVersion();
                await logAudit(env, session.admin.email, 'product_create', 'product', newId, `Created ${sku}`, request);
                const savedSaleDisc = Math.max(0, Number(body.sale_price || 0));
                const effCustSaved = isFullSet
                    ? 0
                    : customerSalePrice > 0
                      ? customerSalePrice
                      : Math.max(0, custBase - savedSaleDisc);
                const strikeSaved = mrp > effCustSaved ? mrp : custBase > effCustSaved ? custBase : 0;
                const saveAmtSaved =
                    !isFullSet && strikeSaved > effCustSaved ? Math.round(strikeSaved - effCustSaved) : 0;
                const discPctSaved =
                    !isFullSet && strikeSaved > effCustSaved && strikeSaved > 0
                        ? Math.round(((strikeSaved - effCustSaved) / strikeSaved) * 100)
                        : 0;
                return jsonResponse(
                    {
                        success: true,
                        id: newId,
                        sku,
                        slug,
                        version: 1,
                        pricing_summary: {
                            mrp,
                            customer_price: custBase,
                            customer_sale_price: customerSalePrice,
                            effective_customer_price: effCustSaved,
                            old_price: strikeSaved,
                            save_amount: saveAmtSaved,
                            discount_percent: discPctSaved,
                        },
                        warnings: priceWarnings,
                        message: 'Product created in D1.',
                    },
                    201
                );
            }

            if (action === 'update' || action === 'edit' || action === 'quick_edit' || action === 'toggle_featured') {
                if (targetId <= 0) return jsonResponse({ success: false, message: 'Product ID required.' }, 400);
                const cur = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(targetId).first();
                if (!cur) return jsonResponse({ success: false, message: 'Product not found.' }, 404);
                const expProdVer =
                    body.expected_version !== undefined &&
                    body.expected_version !== '' &&
                    body.expected_version !== null
                        ? Number(body.expected_version)
                        : null;
                if (expProdVer !== null && Number(cur.version || 1) !== expProdVer) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'conflict',
                            current_version: Number(cur.version || 1),
                            message: 'Concurrent product edit conflict. Reload and try again.',
                        },
                        409
                    );
                }
                const nextFeatured =
                    body.is_featured !== undefined
                        ? Number(body.is_featured) === 1 || String(body.is_featured) === 'true'
                            ? 1
                            : 0
                        : Number(cur.is_featured || 0);
                const nextBestseller =
                    body.is_bestseller !== undefined
                        ? Number(body.is_bestseller) === 1 || String(body.is_bestseller) === 'true'
                            ? 1
                            : 0
                        : Number(cur.is_bestseller || 0);
                const nextNewArrival =
                    body.is_new_arrival !== undefined
                        ? Number(body.is_new_arrival) === 1 || String(body.is_new_arrival) === 'true'
                            ? 1
                            : 0
                        : Number(cur.is_new_arrival || 0);
                const nextSku = String(body.sku || cur.sku)
                    .trim()
                    .toUpperCase();
                if (body.sku && nextSku.toLowerCase() !== String(cur.sku || '').toLowerCase()) {
                    const skuClash = await env.DB.prepare(
                        'SELECT id FROM products WHERE LOWER(sku) = LOWER(?) AND id != ? LIMIT 1'
                    )
                        .bind(nextSku, targetId)
                        .first();
                    if (skuClash) {
                        return jsonResponse(
                            { success: false, code: 'DUPLICATE_SKU', message: `SKU "${nextSku}" already exists.` },
                            409
                        );
                    }
                }
                const nextSlug = body.slug
                    ? await ensureUniqueProductSlug(env, body.slug, targetId)
                    : String(cur.slug || (await ensureUniqueProductSlug(env, nextSku, targetId)));
                const nextCatName = String(body.category_name || body.category || cur.category_name || '').trim();
                let nextCatId = Number(body.category_id || cur.category_id || 0);
                if (nextCatName) {
                    const catRow = await env.DB.prepare(
                        'SELECT id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                    )
                        .bind(nextCatName)
                        .first();
                    if (catRow) nextCatId = Number(catRow.id);
                }
                const nextSubCat =
                    body.subcategory !== undefined
                        ? String(body.subcategory || '').trim()
                        : body.sub_category !== undefined
                          ? String(body.sub_category || '').trim()
                          : String(cur.subcategory || '');
                let nextSubCatId =
                    body.subcategory_id !== undefined
                        ? Number(body.subcategory_id || 0)
                        : Number(cur.subcategory_id || 0);
                if (
                    (body.subcategory !== undefined || body.sub_category !== undefined) &&
                    body.subcategory_id === undefined
                ) {
                    if (nextSubCat) {
                        const subRow = await env.DB.prepare(
                            nextCatId > 0
                                ? 'SELECT id FROM subcategories WHERE category_id = ? AND LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                                : 'SELECT id FROM subcategories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                        )
                            .bind(...(nextCatId > 0 ? [nextCatId, nextSubCat] : [nextSubCat]))
                            .first()
                            .catch(() => null);
                        nextSubCatId = subRow ? Number(subRow.id) : 0;
                    } else {
                        nextSubCatId = 0;
                    }
                }
                const nextSellingType =
                    body.selling_type !== undefined
                        ? String(body.selling_type).trim() === 'full_set'
                            ? 'full_set'
                            : 'single_piece'
                        : String(cur.selling_type || 'single_piece');
                const isFullSet = nextSellingType === 'full_set';
                const nextRetail = Number(body.retail_price ?? body.price ?? cur.retail_price);
                const nextWhl =
                    body.wholesale_price !== undefined
                        ? Math.max(0, Number(body.wholesale_price || 0))
                        : isFullSet
                          ? Number(cur.wholesale_price || 0)
                          : Number(cur.wholesale_price || 0) > 0
                            ? Number(cur.wholesale_price)
                            : nextRetail;
                const nextRes = isFullSet
                    ? 0
                    : body.reseller_price !== undefined
                      ? Math.max(0, Number(body.reseller_price || 0))
                      : Number(cur.reseller_price ?? nextRetail);
                const rawNextRetailerSale = isFullSet
                    ? 0
                    : body.retailer_sale_price !== undefined
                      ? Math.max(0, Number(body.retailer_sale_price || 0))
                      : Math.max(0, Number(cur.retailer_sale_price || 0));
                const nextCustomerPrice = isFullSet
                    ? 0
                    : body.customer_price !== undefined
                      ? Math.max(0, Number(body.customer_price || 0))
                      : Math.max(0, Number(cur.customer_price || 0));
                const rawNextCustomerSale = isFullSet
                    ? 0
                    : body.customer_sale_price !== undefined
                      ? Math.max(0, Number(body.customer_sale_price || 0))
                      : body.customer_price !== undefined &&
                          nextCustomerPrice > 0 &&
                          Number(cur.customer_sale_price || 0) >= nextCustomerPrice
                        ? 0
                        : Math.max(0, Number(cur.customer_sale_price || 0));
                const nextSaleDiscount =
                    body.sale_price !== undefined
                        ? Math.max(0, Number(body.sale_price || 0))
                        : body.sale_discount !== undefined
                          ? Math.max(0, Number(body.sale_discount || 0))
                          : Math.max(0, Number(cur.sale_price || 0));
                const rawNextResellerSale = isFullSet
                    ? 0
                    : body.reseller_sale_price !== undefined
                      ? Math.max(0, Number(body.reseller_sale_price || 0))
                      : Math.max(0, Number(cur.reseller_sale_price || 0));
                const rawNextWholesaleSale = isFullSet
                    ? 0
                    : body.wholesale_sale_price !== undefined
                      ? Math.max(0, Number(body.wholesale_sale_price || 0))
                      : Math.max(0, Number(cur.wholesale_sale_price || 0));
                const nextFsRetailer = isFullSet
                    ? body.full_set_retailer_price !== undefined
                        ? Math.max(0, Number(body.full_set_retailer_price || 0))
                        : Number(cur.full_set_retailer_price || nextRetail)
                    : 0;
                const rawNextFsRetailerSale = isFullSet
                    ? body.full_set_retailer_sale_price !== undefined
                        ? Math.max(0, Number(body.full_set_retailer_sale_price || 0))
                        : Math.max(0, Number(cur.full_set_retailer_sale_price || 0))
                    : 0;
                const nextFsWholesale = isFullSet
                    ? body.full_set_wholesale_price !== undefined
                        ? Math.max(0, Number(body.full_set_wholesale_price || 0))
                        : Number(cur.full_set_wholesale_price || nextWhl)
                    : 0;
                const rawNextFsWholesaleSale = isFullSet
                    ? body.full_set_wholesale_sale_price !== undefined
                        ? Math.max(0, Number(body.full_set_wholesale_sale_price || 0))
                        : Math.max(0, Number(cur.full_set_wholesale_sale_price || 0))
                    : 0;
                const updateWarnings = [];
                const nextCustBase = nextCustomerPrice > 0 ? nextCustomerPrice : nextRetail;
                const nextCustomerSalePrice =
                    rawNextCustomerSale > 0 && rawNextCustomerSale >= nextCustBase
                        ? (updateWarnings.push(
                              'Customer sale price ignored because it was not lower than the regular price.'
                          ),
                          0)
                        : rawNextCustomerSale;
                const nextRetailerSale =
                    rawNextRetailerSale > 0 && rawNextRetailerSale >= nextRetail
                        ? (updateWarnings.push(
                              'Trade sale price ignored because it was not lower than the regular price.'
                          ),
                          0)
                        : rawNextRetailerSale;
                const nextResellerSale =
                    rawNextResellerSale > 0 && rawNextResellerSale >= nextRes
                        ? (updateWarnings.push(
                              'Reseller sale price ignored because it was not lower than the reseller price.'
                          ),
                          0)
                        : rawNextResellerSale;
                const nextWholesaleSale =
                    rawNextWholesaleSale > 0 && rawNextWholesaleSale >= nextWhl
                        ? (updateWarnings.push(
                              'Wholesale sale price ignored because it was not lower than the wholesale price.'
                          ),
                          0)
                        : rawNextWholesaleSale;
                const nextFsRetailerSale =
                    rawNextFsRetailerSale > 0 && rawNextFsRetailerSale >= nextFsRetailer
                        ? (updateWarnings.push(
                              'Full set sale price ignored because it was not lower than the full set price.'
                          ),
                          0)
                        : rawNextFsRetailerSale;
                const nextFsWholesaleSale =
                    rawNextFsWholesaleSale > 0 && rawNextFsWholesaleSale >= nextFsWholesale
                        ? (updateWarnings.push(
                              'Full set wholesale sale price ignored because it was not lower than the full set wholesale price.'
                          ),
                          0)
                        : rawNextFsWholesaleSale;
                const defaultNextMrp = isFullSet
                    ? Math.max(nextFsRetailer, nextRetail)
                    : Math.max(nextCustomerPrice, nextRetail);
                const nextMrp =
                    body.mrp === null || body.mrp === ''
                        ? defaultNextMrp
                        : body.mrp !== undefined
                          ? Number(body.mrp) > 0
                              ? Math.max(Number(body.mrp), defaultNextMrp)
                              : defaultNextMrp
                          : Math.max(Number(cur.mrp || 0), defaultNextMrp);
                const nextPrimaryImg =
                    body.primary_image !== undefined || body.image !== undefined
                        ? String(body.primary_image ?? body.image ?? '').trim()
                        : String(cur.primary_image || '');
                await env.DB.prepare(
                    `UPDATE products SET title = ?, sku = ?, slug = ?, category_id = ?, category_name = ?, subcategory_id = ?, subcategory = ?, fabric = ?, weave = ?, zari_type = ?, pallu_style = ?, blouse_piece = ?, occasion = ?, brand = ?, badge = ?, selling_type = ?, mrp = ?, retail_price = ?, retailer_sale_price = ?, wholesale_price = ?, reseller_price = ?, customer_price = ?, customer_sale_price = ?, sale_price = ?, reseller_sale_price = ?, wholesale_sale_price = ?, full_set_retailer_price = ?, full_set_retailer_sale_price = ?, full_set_wholesale_price = ?, full_set_wholesale_sale_price = ?, moq_single = ?, moq_half_set = ?, moq_full_set = ?, moq_master_bale = ?, stock_qty = ?, status = ?, primary_image = ?, description = ?, is_featured = ?, is_bestseller = ?, is_new_arrival = ?, meta_title = ?, meta_description = ?, version = COALESCE(version, 1) + 1 WHERE id = ?`
                )
                    .bind(
                        String(body.title || body.name || cur.title),
                        nextSku,
                        nextSlug,
                        nextCatId || 0,
                        nextCatName,
                        nextSubCatId,
                        nextSubCat,
                        String(body.fabric ?? cur.fabric ?? ''),
                        String(body.weave ?? cur.weave ?? ''),
                        String(body.zari_type ?? cur.zari_type ?? ''),
                        String(body.pallu_style ?? cur.pallu_style ?? ''),
                        String(body.blouse_piece ?? cur.blouse_piece ?? ''),
                        String(body.occasion ?? cur.occasion ?? ''),
                        String(body.brand ?? cur.brand ?? "DT Brand's"),
                        String(body.badge ?? cur.badge ?? ''),
                        nextSellingType,
                        nextMrp,
                        nextRetail,
                        nextRetailerSale,
                        nextWhl,
                        nextRes,
                        nextCustomerPrice,
                        nextCustomerSalePrice,
                        nextSaleDiscount,
                        nextResellerSale,
                        nextWholesaleSale,
                        nextFsRetailer,
                        nextFsRetailerSale,
                        nextFsWholesale,
                        nextFsWholesaleSale,
                        Number(body.moq_single ?? cur.moq_single ?? 1),
                        Number(body.moq_half_set ?? cur.moq_half_set ?? 0),
                        Number(body.moq_full_set ?? cur.moq_full_set ?? 0),
                        Number(body.moq_master_bale ?? cur.moq_master_bale ?? 0),
                        Math.max(0, Number(body.stock_qty ?? body.stock ?? cur.stock_qty)),
                        String(body.status || cur.status),
                        nextPrimaryImg,
                        String(body.description ?? cur.description),
                        nextFeatured,
                        nextBestseller,
                        nextNewArrival,
                        String(body.meta_title ?? cur.meta_title ?? ''),
                        String(body.meta_description ?? cur.meta_description ?? ''),
                        targetId
                    )
                    .run();
                await syncProductMediaAndVariants(
                    env,
                    targetId,
                    nextSku,
                    { mrp: nextMrp, retail: nextRetail, wholesale: nextWhl, reseller: nextRes },
                    body
                );
                bumpCatalogCacheVersion();
                await logAudit(
                    env,
                    session.admin.email,
                    'product_update',
                    'product',
                    targetId,
                    `Updated #${targetId}`,
                    request
                );
                const effCustUpd = isFullSet
                    ? 0
                    : nextCustomerSalePrice > 0
                      ? nextCustomerSalePrice
                      : Math.max(0, nextCustBase - nextSaleDiscount);
                const strikeUpd = nextMrp > effCustUpd ? nextMrp : nextCustBase > effCustUpd ? nextCustBase : 0;
                const saveAmtUpd = !isFullSet && strikeUpd > effCustUpd ? Math.round(strikeUpd - effCustUpd) : 0;
                const discPctUpd =
                    !isFullSet && strikeUpd > effCustUpd && strikeUpd > 0
                        ? Math.round(((strikeUpd - effCustUpd) / strikeUpd) * 100)
                        : 0;
                return jsonResponse({
                    success: true,
                    id: targetId,
                    sku: nextSku,
                    slug: nextSlug,
                    version: Number(cur.version || 1) + 1,
                    is_featured: nextFeatured === 1,
                    is_bestseller: nextBestseller === 1,
                    pricing_summary: {
                        mrp: nextMrp,
                        customer_price: nextCustBase,
                        customer_sale_price: nextCustomerSalePrice,
                        effective_customer_price: effCustUpd,
                        old_price: strikeUpd,
                        save_amount: saveAmtUpd,
                        discount_percent: discPctUpd,
                    },
                    warnings: updateWarnings,
                    message: 'Product updated in D1.',
                });
            }

            if (action === 'bulk_update') {
                const rawIds = Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(',');
                const ids = Array.from(new Set(rawIds.map((x) => Number(String(x).trim())).filter((n) => n > 0)));
                if (ids.length === 0) return jsonResponse({ success: false, message: 'No product IDs selected.' }, 400);
                const ph = ids.map(() => '?').join(',');
                const sets = [];
                const binds = [];
                if (body.is_featured !== undefined && body.is_featured !== '') {
                    sets.push('is_featured = ?');
                    binds.push(Number(body.is_featured) === 1 || String(body.is_featured) === 'true' ? 1 : 0);
                }
                if (body.is_bestseller !== undefined && body.is_bestseller !== '') {
                    sets.push('is_bestseller = ?');
                    binds.push(Number(body.is_bestseller) === 1 || String(body.is_bestseller) === 'true' ? 1 : 0);
                }
                if (body.is_new_arrival !== undefined && body.is_new_arrival !== '') {
                    sets.push('is_new_arrival = ?');
                    binds.push(Number(body.is_new_arrival) === 1 || String(body.is_new_arrival) === 'true' ? 1 : 0);
                }
                if (body.category || body.category_name) {
                    const catVal = String(body.category_name || body.category).trim();
                    sets.push('category_name = ?');
                    binds.push(catVal);
                    const catRow = await env.DB.prepare(
                        'SELECT id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1'
                    )
                        .bind(catVal)
                        .first()
                        .catch(() => null);
                    if (catRow && Number(catRow.id || 0) > 0) {
                        sets.push('category_id = ?');
                        binds.push(Number(catRow.id));
                    }
                }
                if (body.brand) {
                    sets.push('brand = ?');
                    binds.push(String(body.brand).trim());
                }
                const statusInput = body.status || body.stock_status;
                if (statusInput) {
                    const st = String(statusInput).trim().toLowerCase();
                    if (st === 'publish' || st === 'published' || st === 'active' || st === 'live') {
                        sets.push(
                            "status = CASE WHEN COALESCE(stock_qty, 0) > 0 THEN 'in_stock' ELSE 'out_of_stock' END"
                        );
                    } else {
                        const mappedSt = st.includes('out')
                            ? 'out_of_stock'
                            : st.includes('low')
                              ? 'low_stock'
                              : st.includes('draft') || st.includes('archive')
                                ? 'draft'
                                : 'in_stock';
                        sets.push('status = ?');
                        binds.push(mappedSt);
                        if (mappedSt === 'out_of_stock') {
                            sets.push('stock_qty = 0');
                        }
                    }
                }
                if (body.wholesale_price !== undefined && String(body.wholesale_price).trim() !== '') {
                    const wp = Number(String(body.wholesale_price).replace(/[^0-9.]/g, ''));
                    if (wp > 0) {
                        sets.push('wholesale_price = ?');
                        binds.push(wp);
                    }
                }
                if (sets.length === 0) {
                    return jsonResponse({ success: false, message: 'No bulk changes specified.' }, 400);
                }
                const upd = await env.DB.prepare(`UPDATE products SET ${sets.join(', ')} WHERE id IN (${ph})`)
                    .bind(...binds, ...ids)
                    .run();
                const updatedCount = upd?.meta?.changes !== undefined ? Number(upd.meta.changes) : ids.length;
                bumpCatalogCacheVersion();
                await logAudit(
                    env,
                    session.admin.email,
                    'product_bulk_update',
                    'product',
                    ids.join(','),
                    `Bulk updated ${updatedCount} product(s)`,
                    request
                );
                return jsonResponse({
                    success: true,
                    updated_count: updatedCount,
                    message: `Bulk updated ${updatedCount} product(s) in D1.`,
                });
            }

            if (action === 'duplicate') {
                if (targetId <= 0) return jsonResponse({ success: false, message: 'Product ID required.' }, 400);
                const cur = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(targetId).first();
                if (!cur) return jsonResponse({ success: false, message: 'Product not found.' }, 404);
                const expProdVer =
                    body.expected_version !== undefined &&
                    body.expected_version !== '' &&
                    body.expected_version !== null
                        ? Number(body.expected_version)
                        : null;
                if (expProdVer !== null && Number(cur.version || 1) !== expProdVer) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'conflict',
                            current_version: Number(cur.version || 1),
                            message: 'Concurrent product edit conflict. Reload and try again.',
                        },
                        409
                    );
                }
                const copyStock = Boolean(body.copy_stock);
                const suffix = `${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
                const copySku = `${cur.sku}-C${suffix}`;
                const copySlug = await ensureUniqueProductSlug(env, `${cur.slug || cur.title}-copy-${suffix}`);
                const parentInsStmt = env.DB.prepare(
                    `INSERT INTO products (sku, title, slug, category_id, category_name, subcategory_id, subcategory, fabric, weave, zari_type, pallu_style, blouse_piece, occasion, brand, mrp, retail_price, retailer_sale_price, wholesale_price, reseller_price, customer_price, customer_sale_price, sale_price, reseller_sale_price, wholesale_sale_price, full_set_retailer_price, full_set_retailer_sale_price, full_set_wholesale_price, full_set_wholesale_sale_price, moq_single, moq_half_set, moq_full_set, moq_master_bale, stock_qty, rating, reviews_count, primary_image, gallery_json, videos_json, embeds_json, colors_json, sizes_json, badge, selling_type, status, description, is_featured, is_bestseller, is_new_arrival, meta_title, meta_description)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, 0, 0, ?, ?, ?)`
                ).bind(
                    copySku,
                    `${cur.title} (Copy)`,
                    copySlug,
                    Number(cur.category_id || 1),
                    cur.category_name,
                    Number(cur.subcategory_id || 0),
                    cur.subcategory || '',
                    cur.fabric ?? '',
                    cur.weave || '',
                    cur.zari_type || '',
                    cur.pallu_style || '',
                    cur.blouse_piece || '',
                    cur.occasion || '',
                    cur.brand || "DT Brand's",
                    Number(cur.mrp),
                    Number(cur.retail_price),
                    Number(cur.retailer_sale_price || 0),
                    Number(cur.wholesale_price),
                    Number(cur.reseller_price),
                    Number(cur.customer_price || 0),
                    Number(cur.customer_sale_price || 0),
                    Number(cur.sale_price || 0),
                    Number(cur.reseller_sale_price || 0),
                    Number(cur.wholesale_sale_price || 0),
                    Number(cur.full_set_retailer_price || 0),
                    Number(cur.full_set_retailer_sale_price || 0),
                    Number(cur.full_set_wholesale_price || 0),
                    Number(cur.full_set_wholesale_sale_price || 0),
                    Number(cur.moq_single || 1),
                    Number(cur.moq_half_set ?? 0),
                    Number(cur.moq_full_set ?? 0),
                    Number(cur.moq_master_bale ?? 0),
                    copyStock ? Number(cur.stock_qty || 0) : 0,
                    cur.primary_image,
                    cur.gallery_json || '[]',
                    cur.videos_json || '[]',
                    cur.embeds_json || '[]',
                    cur.colors_json || '[]',
                    cur.sizes_json || '[]',
                    cur.badge || '',
                    cur.selling_type || 'single_piece',
                    cur.description || '',
                    Number(cur.is_new_arrival || 0),
                    cur.meta_title || '',
                    cur.meta_description || ''
                );
                const oldVars = await env.DB.prepare(
                    'SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC'
                )
                    .bind(targetId)
                    .all();
                const cloneStmts = [parentInsStmt];
                const varList = oldVars.results || [];
                for (let i = 0; i < varList.length; i++) {
                    const ov = varList[i];
                    let dupVarSku = `${ov.sku || copySku}-C${i + 1}-${suffix}`;
                    const varSkuHit = await env.DB.prepare(
                        'SELECT id FROM product_variants WHERE LOWER(sku) = LOWER(?) LIMIT 1'
                    )
                        .bind(dupVarSku)
                        .first();
                    if (varSkuHit) {
                        dupVarSku = `${copySku}-V${i + 1}-${suffix}`;
                    }
                    cloneStmts.push(
                        env.DB.prepare(
                            'INSERT INTO product_variants (product_id, color_id, color_name, color_hex, size_id, size_name, sku, stock_qty, mrp, price, retail_price, wholesale_price, reseller_price, image) SELECT p.id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM products p WHERE p.sku = ? LIMIT 1'
                        ).bind(
                            ov.color_id ?? null,
                            ov.color_name,
                            ov.color_hex || '',
                            ov.size_id ?? null,
                            ov.size_name,
                            dupVarSku,
                            copyStock ? Number(ov.stock_qty || 0) : 0,
                            ov.mrp,
                            ov.price,
                            ov.retail_price,
                            ov.wholesale_price,
                            ov.reseller_price,
                            ov.image,
                            copySku
                        )
                    );
                }
                await env.DB.batch(cloneStmts);
                const insertedProd = await env.DB.prepare('SELECT id, stock_qty FROM products WHERE sku = ? LIMIT 1')
                    .bind(copySku)
                    .first();
                const newId = Number(insertedProd?.id || 0);
                return jsonResponse(
                    {
                        success: true,
                        id: newId,
                        sku: copySku,
                        slug: copySlug,
                        stock_qty: Number(insertedProd?.stock_qty || 0),
                        variants_copied: varList.length,
                        message: 'Product duplicated atomically as draft in D1.',
                    },
                    201
                );
            }

            if (action === 'bulk_delete') {
                const rawIds = Array.isArray(body.ids) ? body.ids : String(body.ids || '').split(',');
                const ids = Array.from(new Set(rawIds.map((x) => Number(String(x).trim())).filter((n) => n > 0)));
                if (ids.length === 0) return jsonResponse({ success: false, message: 'No product IDs selected.' }, 400);
                const permRaw = body.permanent;
                const permanent =
                    permRaw === undefined || permRaw === ''
                        ? true
                        : !['0', 'false', 'no', 'off'].includes(String(permRaw).trim().toLowerCase()) &&
                          Boolean(permRaw);
                const forceRaw = body.force;
                const forceDelete =
                    permanent &&
                    forceRaw !== undefined &&
                    forceRaw !== '' &&
                    !['0', 'false', 'no', 'off'].includes(String(forceRaw).trim().toLowerCase()) &&
                    Boolean(forceRaw);
                let deletedCount = 0;
                let preservedOrderItems = 0;
                const deletedIds = [];
                const skippedReferencedIds = [];
                const orphanMediaCandidates = new Set();
                for (const pid of ids) {
                    const ex = await env.DB.prepare(
                        'SELECT id, primary_image, gallery_json, videos_json, colors_json FROM products WHERE id = ? LIMIT 1'
                    )
                        .bind(pid)
                        .first();
                    if (!ex) continue;
                    if (!permanent) {
                        const u = await env.DB.prepare("UPDATE products SET status = 'draft' WHERE id = ?")
                            .bind(pid)
                            .run();
                        if (Number(u.meta?.changes || 0) > 0) {
                            deletedCount += Number(u.meta?.changes || 0);
                            deletedIds.push(pid);
                        }
                        continue;
                    }
                    const [r1, r2, r3, r4] = await Promise.all([
                        env.DB.prepare('SELECT COUNT(*) AS c FROM order_items WHERE product_id = ?')
                            .bind(pid)
                            .first()
                            .catch(() => ({ c: 0 })),
                        env.DB.prepare('SELECT COUNT(*) AS c FROM inventory_ledger WHERE product_id = ?')
                            .bind(pid)
                            .first()
                            .catch(() => ({ c: 0 })),
                        env.DB.prepare('SELECT COUNT(*) AS c FROM stock_reservations WHERE product_id = ?')
                            .bind(pid)
                            .first()
                            .catch(() => ({ c: 0 })),
                        env.DB.prepare('SELECT COUNT(*) AS c FROM product_price_history WHERE product_id = ?')
                            .bind(pid)
                            .first()
                            .catch(() => ({ c: 0 })),
                    ]);
                    const refs = Number(r1?.c || 0) + Number(r2?.c || 0) + Number(r3?.c || 0) + Number(r4?.c || 0);
                    if (refs > 0 && !forceDelete) {
                        skippedReferencedIds.push(pid);
                        continue;
                    }
                    if (forceDelete) {
                        preservedOrderItems += Number(r1?.c || 0);
                        extractMediaUrlsFromValue(ex.primary_image, orphanMediaCandidates);
                        extractMediaUrlsFromValue(ex.gallery_json, orphanMediaCandidates);
                        extractMediaUrlsFromValue(ex.videos_json, orphanMediaCandidates);
                        extractMediaUrlsFromValue(ex.colors_json, orphanMediaCandidates);
                        const varImgs = await env.DB.prepare('SELECT image FROM product_variants WHERE product_id = ?')
                            .bind(pid)
                            .all()
                            .catch(() => ({ results: [] }));
                        for (const vr of varImgs?.results || [])
                            extractMediaUrlsFromValue(vr.image, orphanMediaCandidates);
                        const pmImgs = await env.DB.prepare('SELECT image_url FROM product_media WHERE product_id = ?')
                            .bind(pid)
                            .all()
                            .catch(() => ({ results: [] }));
                        for (const pm of pmImgs?.results || [])
                            extractMediaUrlsFromValue(pm.image_url, orphanMediaCandidates);
                        await Promise.all([
                            env.DB.prepare('DELETE FROM product_media WHERE product_id = ?')
                                .bind(pid)
                                .run()
                                .catch(() => null),
                            env.DB.prepare('DELETE FROM product_variants WHERE product_id = ?')
                                .bind(pid)
                                .run()
                                .catch(() => null),
                            env.DB.prepare('DELETE FROM product_colors WHERE product_id = ?')
                                .bind(pid)
                                .run()
                                .catch(() => null),
                            env.DB.prepare('DELETE FROM product_sizes WHERE product_id = ?')
                                .bind(pid)
                                .run()
                                .catch(() => null),
                            env.DB.prepare('DELETE FROM product_attributes WHERE product_id = ?')
                                .bind(pid)
                                .run()
                                .catch(() => null),
                            env.DB.prepare('DELETE FROM product_brands WHERE product_id = ?')
                                .bind(pid)
                                .run()
                                .catch(() => null),
                            env.DB.prepare('DELETE FROM stock_alerts WHERE product_id = ?')
                                .bind(pid)
                                .run()
                                .catch(() => null),
                            env.DB.prepare('DELETE FROM curated_product_lists WHERE product_id = ?')
                                .bind(pid)
                                .run()
                                .catch(() => null),
                            env.DB.prepare('DELETE FROM reviews WHERE product_id = ?')
                                .bind(pid)
                                .run()
                                .catch(() => null),
                            env.DB.prepare('DELETE FROM cart_items WHERE product_id = ?')
                                .bind(pid)
                                .run()
                                .catch(() => null),
                            env.DB.prepare('DELETE FROM wishlist_items WHERE product_id = ?')
                                .bind(pid)
                                .run()
                                .catch(() => null),
                            env.DB.prepare('DELETE FROM stock_reservations WHERE product_id = ?')
                                .bind(pid)
                                .run()
                                .catch(() => null),
                        ]);
                    }
                    const del = await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(pid).run();
                    if (Number(del.meta?.changes || 0) > 0) {
                        deletedCount += Number(del.meta?.changes || 0);
                        deletedIds.push(pid);
                    }
                }
                const deletedMediaCount =
                    forceDelete && orphanMediaCandidates.size > 0
                        ? await cleanupOrphanProductMedia(env, orphanMediaCandidates)
                        : 0;
                if (deletedCount > 0) bumpCatalogCacheVersion();
                await logAudit(
                    env,
                    session.admin.email,
                    !permanent
                        ? 'product_bulk_archive'
                        : forceDelete
                          ? 'product_bulk_force_delete'
                          : 'product_bulk_delete',
                    'product',
                    ids.join(','),
                    `${permanent ? (forceDelete ? 'Force-deleted' : 'Deleted') : 'Archived'} ${deletedCount} product(s); orphan media deleted: ${deletedMediaCount}; skipped referenced: ${skippedReferencedIds.length}; preserved order items: ${preservedOrderItems}`,
                    request
                );
                return jsonResponse({
                    success: true,
                    archived: !permanent,
                    forced: forceDelete,
                    preserved_order_items: preservedOrderItems,
                    deleted_media_count: deletedMediaCount,
                    deleted_count: deletedCount,
                    deleted_ids: deletedIds,
                    affected_count: deletedCount,
                    skipped_referenced_ids: skippedReferencedIds,
                    message: permanent
                        ? skippedReferencedIds.length > 0
                            ? `Deleted ${deletedCount} product(s); ${skippedReferencedIds.length} product(s) have order/ledger history and can be archived instead.`
                            : `Permanently deleted ${deletedCount} product(s)${deletedMediaCount > 0 ? ` and ${deletedMediaCount} unused media file(s)` : ''} from database.`
                        : `Archived ${deletedCount} product(s) safely as draft in D1.`,
                });
            }

            if (action === 'adjust_stock') {
                if (targetId <= 0) return jsonResponse({ success: false, message: 'Product ID required.' }, 400);
                const rawDelta = body.adjustment ?? body.delta;
                const deltaNum = Number(rawDelta);
                if (
                    rawDelta === undefined ||
                    rawDelta === null ||
                    rawDelta === '' ||
                    !Number.isInteger(deltaNum) ||
                    deltaNum === 0 ||
                    Math.abs(deltaNum) > 100000
                ) {
                    return jsonResponse(
                        {
                            success: false,
                            message:
                                'Stock delta/adjustment must be a non-zero whole integer within [-100000, 100000].',
                        },
                        400
                    );
                }
                const allowedMovements = new Set(['inward', 'outward', 'adjustment', 'return', 'damage', 'transfer']);
                const reqMoveType = String(body.movement_type || '')
                    .trim()
                    .toLowerCase();
                if (reqMoveType && !allowedMovements.has(reqMoveType)) {
                    return jsonResponse({ success: false, message: `Invalid movement_type '${reqMoveType}'.` }, 400);
                }
                const moveType = reqMoveType || (deltaNum >= 0 ? 'inward' : 'outward');
                let reasonText = String(body.reason || '').trim();
                const depot = String(body.depot || body.location || '').trim();
                if ((moveType === 'inward' || depot !== '') && reasonText.length < 3) {
                    return jsonResponse(
                        {
                            success: false,
                            message:
                                'A descriptive reason / consignment source (min 3 characters) is required for inward or depot movements.',
                        },
                        400
                    );
                }
                if (depot && !reasonText.toLowerCase().includes(depot.toLowerCase())) {
                    reasonText = `${reasonText} [${depot.slice(0, 60)}]`;
                }
                const verifiedOp = String(session.admin?.name || session.admin?.email || 'Admin').slice(0, 120);
                const rawIdem = String(body.idempotency_key || request.headers.get('Idempotency-Key') || '').replace(
                    /[^a-zA-Z0-9_:-]/g,
                    ''
                );
                const refId =
                    rawIdem.length >= 6
                        ? `idem:${rawIdem.slice(0, 64)}`
                        : String(body.reference_id || body.ref || '')
                              .trim()
                              .slice(0, 80) || `ADJ-${Date.now().toString(36).toUpperCase()}`;
                const expVer =
                    body.expected_version !== undefined &&
                    body.expected_version !== '' &&
                    body.expected_version !== null
                        ? Number(body.expected_version)
                        : null;
                const variantId = Number(body.variant_id || 0);

                const cur = await env.DB.prepare(
                    'SELECT id, sku, stock_qty, status, version FROM products WHERE id = ? LIMIT 1'
                )
                    .bind(targetId)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Product not found.' }, 404);

                if (refId.startsWith('idem:')) {
                    const idemHit = await env.DB.prepare(
                        'SELECT id, new_qty, variant_id FROM inventory_ledger WHERE product_id = ? AND reference_id = ? LIMIT 1'
                    )
                        .bind(targetId, refId)
                        .first();
                    if (idemHit) {
                        return jsonResponse({
                            success: true,
                            idempotent_replay: true,
                            id: targetId,
                            variant_id: idemHit.variant_id !== null ? Number(idemHit.variant_id) : variantId || null,
                            new_stock: Number(idemHit.new_qty ?? cur.stock_qty ?? 0),
                            ledger_id: Number(idemHit.id || 0),
                            reference_id: refId,
                            message: 'Idempotent stock movement already recorded.',
                        });
                    }
                }

                if (variantId > 0) {
                    const vCur = await env.DB.prepare(
                        'SELECT id, sku, stock_qty, version FROM product_variants WHERE id = ? AND product_id = ? LIMIT 1'
                    )
                        .bind(variantId, targetId)
                        .first();
                    if (!vCur) {
                        return jsonResponse({ success: false, message: 'Variant not found for product.' }, 404);
                    }
                    if (expVer !== null && Number(vCur.version || 1) !== expVer) {
                        return jsonResponse(
                            { success: false, error: 'conflict', message: 'Concurrent variant version mismatch.' },
                            409
                        );
                    }
                    const prevVarQty = Number(vCur.stock_qty || 0);
                    const nextVarQty = prevVarQty + deltaNum;
                    if (nextVarQty < 0) {
                        return jsonResponse(
                            {
                                success: false,
                                error: 'insufficient_stock',
                                message: `Insufficient variant stock (${prevVarQty} available, requested ${deltaNum}).`,
                            },
                            409
                        );
                    }
                    const vUpdSql =
                        expVer !== null
                            ? 'UPDATE product_variants SET stock_qty = stock_qty + ?, version = COALESCE(version, 1) + 1 WHERE id = ? AND product_id = ? AND (stock_qty + ?) >= 0 AND COALESCE(version, 1) = ?'
                            : 'UPDATE product_variants SET stock_qty = stock_qty + ?, version = COALESCE(version, 1) + 1 WHERE id = ? AND product_id = ? AND (stock_qty + ?) >= 0';
                    const vUpdBinds =
                        expVer !== null
                            ? [deltaNum, variantId, targetId, deltaNum, expVer]
                            : [deltaNum, variantId, targetId, deltaNum];
                    const batchRes = await env.DB.batch([
                        env.DB.prepare(vUpdSql).bind(...vUpdBinds),
                        env.DB.prepare(
                            "UPDATE products SET stock_qty = COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE product_id = ?), 0), status = CASE WHEN LOWER(COALESCE(status,''))='draft' THEN status WHEN COALESCE((SELECT SUM(stock_qty) FROM product_variants WHERE product_id = ?), 0) > 0 THEN 'in_stock' ELSE 'out_of_stock' END, version = COALESCE(version, 1) + 1 WHERE id = ?"
                        ).bind(targetId, targetId, targetId),
                        env.DB.prepare(
                            'INSERT INTO inventory_ledger (product_id, variant_id, sku, delta, movement_type, adjustment_qty, previous_qty, new_qty, reason, reference_id, operator) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                        ).bind(
                            targetId,
                            variantId,
                            String(vCur.sku || cur.sku),
                            deltaNum,
                            moveType,
                            deltaNum,
                            prevVarQty,
                            nextVarQty,
                            String(reasonText || 'Admin adjustment'),
                            refId,
                            verifiedOp
                        ),
                    ]);
                    if (Number(batchRes?.[0]?.meta?.changes || 0) !== 1) {
                        return jsonResponse(
                            { success: false, error: 'conflict', message: 'Concurrent variant adjustment conflict.' },
                            409
                        );
                    }
                    return jsonResponse({
                        success: true,
                        id: targetId,
                        variant_id: variantId,
                        movement_type: moveType,
                        operator: verifiedOp,
                        reference_id: refId,
                        previous_stock: prevVarQty,
                        adjustment: deltaNum,
                        stock_qty: nextVarQty,
                        new_stock: nextVarQty,
                        message: 'Variant stock adjusted cleanly in D1.',
                    });
                }

                if (expVer !== null && Number(cur.version || 1) !== expVer) {
                    return jsonResponse(
                        { success: false, error: 'conflict', message: 'Concurrent product version mismatch.' },
                        409
                    );
                }
                const prevQty = Number(cur.stock_qty || 0);
                const nextQty = prevQty + deltaNum;
                if (nextQty < 0) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'insufficient_stock',
                            message: `Insufficient stock (${prevQty} available, requested ${deltaNum}).`,
                        },
                        409
                    );
                }
                const pUpdSql =
                    expVer !== null
                        ? "UPDATE products SET stock_qty = stock_qty + ?, status = CASE WHEN LOWER(COALESCE(status,''))='draft' THEN status WHEN (stock_qty + ?) > 0 THEN 'in_stock' ELSE 'out_of_stock' END, version = COALESCE(version, 1) + 1 WHERE id = ? AND (stock_qty + ?) >= 0 AND COALESCE(version, 1) = ?"
                        : "UPDATE products SET stock_qty = stock_qty + ?, status = CASE WHEN LOWER(COALESCE(status,''))='draft' THEN status WHEN (stock_qty + ?) > 0 THEN 'in_stock' ELSE 'out_of_stock' END, version = COALESCE(version, 1) + 1 WHERE id = ? AND (stock_qty + ?) >= 0";
                const pUpdBinds =
                    expVer !== null
                        ? [deltaNum, deltaNum, targetId, deltaNum, expVer]
                        : [deltaNum, deltaNum, targetId, deltaNum];
                const batchRes = await env.DB.batch([
                    env.DB.prepare(pUpdSql).bind(...pUpdBinds),
                    env.DB.prepare(
                        'INSERT INTO inventory_ledger (product_id, variant_id, sku, delta, movement_type, adjustment_qty, previous_qty, new_qty, reason, reference_id, operator) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                    ).bind(
                        targetId,
                        cur.sku,
                        deltaNum,
                        moveType,
                        deltaNum,
                        prevQty,
                        nextQty,
                        String(reasonText || 'Admin adjustment'),
                        refId,
                        verifiedOp
                    ),
                ]);
                if (Number(batchRes?.[0]?.meta?.changes || 0) !== 1) {
                    return jsonResponse(
                        { success: false, error: 'conflict', message: 'Stock adjustment conflicted concurrently.' },
                        409
                    );
                }
                const readBack = await env.DB.prepare('SELECT stock_qty FROM products WHERE id = ? LIMIT 1')
                    .bind(targetId)
                    .first();
                const finalQty = Number(readBack?.stock_qty ?? nextQty);
                return jsonResponse({
                    success: true,
                    id: targetId,
                    movement_type: moveType,
                    operator: verifiedOp,
                    reference_id: refId,
                    previous_stock: prevQty,
                    adjustment: deltaNum,
                    stock_qty: finalQty,
                    new_stock: finalQty,
                    message: 'Stock adjusted cleanly in D1.',
                });
            }

            if (action === 'archive' || action === 'trash') {
                if (targetId <= 0) return jsonResponse({ success: false, message: 'Product ID required.' }, 400);
                const upd = await env.DB.prepare("UPDATE products SET status = 'draft' WHERE id = ?")
                    .bind(targetId)
                    .run();
                if (Number(upd.meta?.changes || 0) < 1) {
                    return jsonResponse({ success: false, message: 'Product not found.' }, 404);
                }
                bumpCatalogCacheVersion();
                await logAudit(
                    env,
                    session.admin.email,
                    'product_archive',
                    'product',
                    targetId,
                    `Archived product #${targetId}`,
                    request
                );
                return jsonResponse({
                    success: true,
                    id: targetId,
                    archived: true,
                    status: 'draft',
                    message: 'Product archived safely as draft in D1.',
                });
            }

            if (action === 'restore' || action === 'publish') {
                if (targetId <= 0) return jsonResponse({ success: false, message: 'Product ID required.' }, 400);
                const curP = await env.DB.prepare('SELECT id, stock_qty FROM products WHERE id = ? LIMIT 1')
                    .bind(targetId)
                    .first();
                if (!curP) return jsonResponse({ success: false, message: 'Product not found.' }, 404);
                const nextStatus = Number(curP.stock_qty || 0) > 0 ? 'in_stock' : 'out_of_stock';
                await env.DB.prepare('UPDATE products SET status = ? WHERE id = ?').bind(nextStatus, targetId).run();
                bumpCatalogCacheVersion();
                await logAudit(
                    env,
                    session.admin.email,
                    'product_restore',
                    'product',
                    targetId,
                    `Restored product #${targetId} to ${nextStatus}`,
                    request
                );
                return jsonResponse({
                    success: true,
                    id: targetId,
                    archived: false,
                    status: nextStatus,
                    message: 'Product restored and published live on storefront.',
                });
            }

            if (action === 'delete') {
                if (targetId <= 0) return jsonResponse({ success: false, message: 'Product ID required.' }, 400);
                const cur = await env.DB.prepare(
                    'SELECT id, primary_image, gallery_json, videos_json, colors_json FROM products WHERE id = ? LIMIT 1'
                )
                    .bind(targetId)
                    .first();
                if (!cur) return jsonResponse({ success: false, message: 'Product not found.' }, 404);
                const permRaw = body.permanent;
                const permanent =
                    permRaw === undefined || permRaw === ''
                        ? true
                        : !['0', 'false', 'no', 'off'].includes(String(permRaw).trim().toLowerCase()) &&
                          Boolean(permRaw);
                const forceRaw = body.force;
                const forceDelete =
                    permanent &&
                    forceRaw !== undefined &&
                    forceRaw !== '' &&
                    !['0', 'false', 'no', 'off'].includes(String(forceRaw).trim().toLowerCase()) &&
                    Boolean(forceRaw);
                if (!permanent) {
                    await env.DB.prepare("UPDATE products SET status = 'draft' WHERE id = ?").bind(targetId).run();
                    bumpCatalogCacheVersion();
                    return jsonResponse({
                        success: true,
                        id: targetId,
                        archived: true,
                        affected_count: 1,
                        status: 'draft',
                        message: 'Product archived safely as draft in D1.',
                    });
                }
                const [r1, r2, r3, r4] = await Promise.all([
                    env.DB.prepare('SELECT COUNT(*) AS c FROM order_items WHERE product_id = ?')
                        .bind(targetId)
                        .first()
                        .catch(() => ({ c: 0 })),
                    env.DB.prepare('SELECT COUNT(*) AS c FROM inventory_ledger WHERE product_id = ?')
                        .bind(targetId)
                        .first()
                        .catch(() => ({ c: 0 })),
                    env.DB.prepare('SELECT COUNT(*) AS c FROM stock_reservations WHERE product_id = ?')
                        .bind(targetId)
                        .first()
                        .catch(() => ({ c: 0 })),
                    env.DB.prepare('SELECT COUNT(*) AS c FROM product_price_history WHERE product_id = ?')
                        .bind(targetId)
                        .first()
                        .catch(() => ({ c: 0 })),
                ]);
                const breakdown = {
                    orders: Number(r1?.c || 0),
                    inventory_ledger: Number(r2?.c || 0),
                    reservations: Number(r3?.c || 0),
                    price_history: Number(r4?.c || 0),
                };
                const refs =
                    breakdown.orders + breakdown.inventory_ledger + breakdown.reservations + breakdown.price_history;
                if (refs > 0 && !forceDelete) {
                    return jsonResponse(
                        {
                            success: false,
                            error: 'dependency_conflict',
                            dependency_count: refs,
                            dependency_breakdown: breakdown,
                            can_archive: true,
                            message:
                                'Cannot permanently delete product with historical orders or inventory ledger records; archive it instead.',
                        },
                        409
                    );
                }
                const orphanMediaCandidates = new Set();
                if (forceDelete) {
                    extractMediaUrlsFromValue(cur.primary_image, orphanMediaCandidates);
                    extractMediaUrlsFromValue(cur.gallery_json, orphanMediaCandidates);
                    extractMediaUrlsFromValue(cur.videos_json, orphanMediaCandidates);
                    extractMediaUrlsFromValue(cur.colors_json, orphanMediaCandidates);
                    const varImgs = await env.DB.prepare('SELECT image FROM product_variants WHERE product_id = ?')
                        .bind(targetId)
                        .all()
                        .catch(() => ({ results: [] }));
                    for (const vr of varImgs?.results || []) extractMediaUrlsFromValue(vr.image, orphanMediaCandidates);
                    const pmImgs = await env.DB.prepare('SELECT image_url FROM product_media WHERE product_id = ?')
                        .bind(targetId)
                        .all()
                        .catch(() => ({ results: [] }));
                    for (const pm of pmImgs?.results || [])
                        extractMediaUrlsFromValue(pm.image_url, orphanMediaCandidates);
                    await Promise.all([
                        env.DB.prepare('DELETE FROM product_media WHERE product_id = ?')
                            .bind(targetId)
                            .run()
                            .catch(() => null),
                        env.DB.prepare('DELETE FROM product_variants WHERE product_id = ?')
                            .bind(targetId)
                            .run()
                            .catch(() => null),
                        env.DB.prepare('DELETE FROM product_colors WHERE product_id = ?')
                            .bind(targetId)
                            .run()
                            .catch(() => null),
                        env.DB.prepare('DELETE FROM product_sizes WHERE product_id = ?')
                            .bind(targetId)
                            .run()
                            .catch(() => null),
                        env.DB.prepare('DELETE FROM product_attributes WHERE product_id = ?')
                            .bind(targetId)
                            .run()
                            .catch(() => null),
                        env.DB.prepare('DELETE FROM product_brands WHERE product_id = ?')
                            .bind(targetId)
                            .run()
                            .catch(() => null),
                        env.DB.prepare('DELETE FROM stock_alerts WHERE product_id = ?')
                            .bind(targetId)
                            .run()
                            .catch(() => null),
                        env.DB.prepare('DELETE FROM curated_product_lists WHERE product_id = ?')
                            .bind(targetId)
                            .run()
                            .catch(() => null),
                        env.DB.prepare('DELETE FROM reviews WHERE product_id = ?')
                            .bind(targetId)
                            .run()
                            .catch(() => null),
                        env.DB.prepare('DELETE FROM cart_items WHERE product_id = ?')
                            .bind(targetId)
                            .run()
                            .catch(() => null),
                        env.DB.prepare('DELETE FROM wishlist_items WHERE product_id = ?')
                            .bind(targetId)
                            .run()
                            .catch(() => null),
                        env.DB.prepare('DELETE FROM stock_reservations WHERE product_id = ?')
                            .bind(targetId)
                            .run()
                            .catch(() => null),
                    ]);
                }
                const del = await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(targetId).run();
                if (Number(del.meta?.changes || 0) < 1) {
                    return jsonResponse({ success: false, message: 'Product not found.' }, 404);
                }
                const deletedMediaCount =
                    forceDelete && orphanMediaCandidates.size > 0
                        ? await cleanupOrphanProductMedia(env, orphanMediaCandidates)
                        : 0;
                bumpCatalogCacheVersion();
                await logAudit(
                    env,
                    session.admin.email,
                    forceDelete ? 'product_force_delete' : 'product_delete',
                    'product',
                    targetId,
                    `${forceDelete ? 'Force-deleted' : 'Deleted'} #${targetId} (orphan media deleted: ${deletedMediaCount}; preserved ${breakdown.orders} order item snapshot(s))`,
                    request
                );
                return jsonResponse({
                    success: true,
                    id: targetId,
                    deleted: true,
                    forced: forceDelete,
                    deleted_media_count: deletedMediaCount,
                    preserved_order_items: breakdown.orders,
                    affected_count: 1,
                    message: `Product permanently deleted from database${deletedMediaCount > 0 ? ` (${deletedMediaCount} unused media file(s) removed)` : ''}.`,
                });
            }

            if (action === 'toggle_status') {
                if (targetId <= 0 || !body.status)
                    return jsonResponse({ success: false, message: 'ID and status required.' }, 400);
                const upd = await env.DB.prepare('UPDATE products SET status = ? WHERE id = ?')
                    .bind(String(body.status), targetId)
                    .run();
                if (Number(upd.meta?.changes || 0) < 1) {
                    return jsonResponse({ success: false, message: 'Product not found.' }, 404);
                }
                bumpCatalogCacheVersion();
                return jsonResponse({ success: true, id: targetId, status: body.status });
            }

            return jsonResponse(
                {
                    success: false,
                    error: 'unknown_action',
                    message: `Unknown product mutation action '${action}'.`,
                },
                400
            );
        }

        const getMutAct = String(url.searchParams.get('action') || '')
            .trim()
            .toLowerCase();
        if (
            [
                'create',
                'update',
                'quick_edit',
                'adjust_stock',
                'duplicate',
                'delete',
                'trash',
                'archive',
                'bulk_delete',
                'bulk_update',
                'toggle_status',
            ].includes(getMutAct)
        ) {
            return jsonResponse(
                {
                    success: false,
                    error: 'method_not_allowed',
                    message: `Product mutation action '${getMutAct}' requires POST/PUT/DELETE.`,
                },
                405
            );
        }

        const reqRoleRaw = String(url.searchParams.get('role') || url.searchParams.get('channel') || '')
            .trim()
            .toLowerCase();
        const reqRole = reqRoleRaw === 'wholesaler' ? 'wholesale' : reqRoleRaw === 'retail' ? 'customer' : reqRoleRaw;
        let isAdminReferer = false;
        try {
            const refHeader = request.headers.get('referer') || '';
            if (refHeader) isAdminReferer = /^\/admin(\/|$)/i.test(new URL(refHeader).pathname);
        } catch {}
        const isAdminListRequest = url.searchParams.get('all') === '1' || isAdminReferer;
        const storefrontRole =
            session.storefrontRole ||
            (session.user
                ? session.user.type === 'wholesaler'
                    ? 'wholesale'
                    : session.user.type === 'retail'
                      ? 'customer'
                      : session.user.type
                : 'guest');
        const effectiveRole =
            session.isAdmin && ['wholesale', 'retailer', 'reseller', 'customer', 'guest', 'admin'].includes(reqRole)
                ? reqRole
                : session.isAdmin && isAdminListRequest
                  ? 'admin'
                  : storefrontRole;
        const isTradeRole =
            (session.isAdmin && isAdminListRequest) || ['admin', 'retailer', 'wholesale'].includes(effectiveRole);

        const id = Number(url.searchParams.get('id') || 0);
        const sku = (url.searchParams.get('sku') || '').trim();
        const slug = (url.searchParams.get('slug') || '').trim();
        if (id > 0 || sku || slug) {
            let row = null;
            if (id > 0) row = await env.DB.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(id).first();
            else if (sku)
                row = await env.DB.prepare('SELECT * FROM products WHERE LOWER(sku) = LOWER(?) LIMIT 1')
                    .bind(sku)
                    .first();
            else if (slug)
                row = await env.DB.prepare('SELECT * FROM products WHERE LOWER(slug) = LOWER(?) LIMIT 1')
                    .bind(slug)
                    .first();
            if (!row) return jsonResponse({ success: false, message: 'Product not found.' }, 404);
            if (String(row.status || '').toLowerCase() === 'draft' && !session.isAdmin) {
                return jsonResponse({ success: false, message: 'Product not found.' }, 404);
            }
            const product = normalizeProduct(row, effectiveRole);
            if (product.selling_type === 'full_set' && !isTradeRole) {
                return jsonResponse(
                    {
                        success: false,
                        code: 'B2B_WHOLESALE_ONLY',
                        message: 'Full Set products are exclusively available to verified Retailers and Wholesalers.',
                    },
                    403
                );
            }

            const recPoolSql = isTradeRole
                ? "SELECT * FROM products WHERE id != ? AND status != 'draft' ORDER BY id DESC LIMIT 60"
                : "SELECT * FROM products WHERE id != ? AND status != 'draft' AND COALESCE(selling_type, 'single_piece') != 'full_set' ORDER BY id DESC LIMIT 60";
            const [recRows] = await Promise.all([
                env.DB.prepare(recPoolSql).bind(product.id).all(),
                enrichProductsWithMediaAndVariants(
                    env,
                    [product],
                    effectiveRole,
                    session.isAdmin && effectiveRole === 'admin',
                    new Map([[Number(row.id), row]])
                ),
            ]);

            // Smart affinity scoring for "You May Also Admire" / "Related & Pair It With"
            const pCat = String(product.category_name || '')
                .trim()
                .toLowerCase();
            const pSub = String(product.subcategory || '')
                .trim()
                .toLowerCase();
            const pFab = String(product.fabric || '')
                .trim()
                .toLowerCase();
            const pOcc = String(product.occasion || '')
                .trim()
                .toLowerCase();
            const pPrice = Number(product.effective_price || 0);
            const scoredRecs = (recRows.results || [])
                .map((r) => normalizeProduct(r, effectiveRole))
                .filter((r) => r && Number(r.id) !== Number(product.id))
                .map((r) => {
                    let sc = 0;
                    const rc = String(r.category_name || '')
                        .trim()
                        .toLowerCase();
                    const rs = String(r.subcategory || '')
                        .trim()
                        .toLowerCase();
                    const rf = String(r.fabric || '')
                        .trim()
                        .toLowerCase();
                    const ro = String(r.occasion || '')
                        .trim()
                        .toLowerCase();
                    const rp = Number(r.effective_price || 0);
                    if (pCat && rc && rc === pCat) sc += 10;
                    if (pSub && rs && rs === pSub) sc += 6;
                    if (pOcc && ro && ro === pOcc) sc += 5;
                    if (pFab && rf && (rf === pFab || rf.includes(pFab) || pFab.includes(rf))) sc += 4;
                    if (pPrice > 0 && rp > 0 && Math.abs(rp - pPrice) / pPrice <= 0.4) sc += 3;
                    if (r.has_video) sc += 2;
                    if (r.is_featured) sc += 2;
                    if (r.is_bestseller) sc += 2;
                    if (r.is_new_arrival) sc += 2;
                    if (Number(r.discount || 0) > 0) sc += 1;
                    if (r.in_stock) sc += 2;
                    return { r, sc };
                })
                .sort((a, b) => b.sc - a.sc || Number(b.r.id) - Number(a.r.id))
                .slice(0, 10)
                .map((x) => x.r);

            await enrichProductsWithMediaAndVariants(env, scoredRecs, effectiveRole, false).catch(() => null);
            product.recommendations = scoredRecs;

            const [analyticsOrd, analyticsCart, analyticsWish] = await Promise.all([
                env.DB.prepare(
                    'SELECT COALESCE(SUM(quantity), 0) AS sold_qty, COALESCE(SUM(total_price), 0) AS total_revenue FROM order_items WHERE product_id = ?'
                )
                    .bind(product.id)
                    .first()
                    .catch(() => ({ sold_qty: 0, total_revenue: 0 })),
                env.DB.prepare('SELECT COALESCE(SUM(quantity), 0) AS in_carts FROM cart_items WHERE product_id = ?')
                    .bind(product.id)
                    .first()
                    .catch(() => ({ in_carts: 0 })),
                env.DB.prepare('SELECT COUNT(*) AS wish_saves FROM wishlist_items WHERE product_id = ?')
                    .bind(product.id)
                    .first()
                    .catch(() => ({ wish_saves: 0 })),
            ]);
            const soldQty = Number(analyticsOrd?.sold_qty || 0);
            const totalRev = Number(analyticsOrd?.total_revenue || 0);
            const wsUnit = Number(product.wholesale_price || 0);
            product.analytics = {
                sold_qty: soldQty,
                total_revenue: Math.round(totalRev),
                est_profit: soldQty > 0 && wsUnit > 0 ? Math.max(0, Math.round(totalRev - soldQty * wsUnit)) : 0,
                in_carts: Number(analyticsCart?.in_carts || 0),
                wish_saves: Number(analyticsWish?.wish_saves || 0),
            };

            return jsonResponse({
                success: true,
                product,
                recommendations: scoredRecs,
            });
        }

        const category = (url.searchParams.get('category') || '').trim().toLowerCase();
        const brand = (url.searchParams.get('brand') || '').trim().toLowerCase();
        const fabric = (url.searchParams.get('fabric') || '').trim().toLowerCase();
        const statusFilter = (url.searchParams.get('status') || '').trim().toLowerCase();
        const search = (url.searchParams.get('search') || url.searchParams.get('q') || '').trim().toLowerCase();
        const minPrice = Number(url.searchParams.get('min_price') || 0);
        const maxPrice = Number(url.searchParams.get('max_price') || 0);
        const sort = (url.searchParams.get('sort') || 'recommended').trim();
        const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 100)));

        const includeDrafts =
            session.isAdmin &&
            (url.searchParams.get('include_drafts') === '1' ||
                url.searchParams.get('include_drafts') === 'true' ||
                url.searchParams.get('all') === '1');
        const prodSql = includeDrafts
            ? 'SELECT * FROM products ORDER BY id DESC'
            : "SELECT * FROM products WHERE status != 'draft' ORDER BY id DESC";
        const rows = await env.DB.prepare(prodSql).all();
        const rawByPid = new Map();
        for (const r of rows.results || []) rawByPid.set(Number(r.id), r);
        let list = (rows.results || []).map((r) => normalizeProduct(r, effectiveRole));
        if (!isTradeRole) {
            list = list.filter((p) => p.selling_type !== 'full_set');
        }
        if (category && category !== 'all') list = list.filter((p) => p.category_name.toLowerCase().includes(category));
        if (brand && brand !== 'all')
            list = list.filter((p) =>
                String(p.brand || '')
                    .toLowerCase()
                    .includes(brand)
            );
        if (fabric) list = list.filter((p) => p.fabric.toLowerCase().includes(fabric));
        if (statusFilter) list = list.filter((p) => String(p.status || '').toLowerCase() === statusFilter);
        if (url.searchParams.get('featured') === '1') list = list.filter((p) => Boolean(p.is_featured));
        if (url.searchParams.get('bestseller') === '1') list = list.filter((p) => Boolean(p.is_bestseller));
        if (url.searchParams.get('new_arrival') === '1') list = list.filter((p) => Boolean(p.is_new_arrival));
        if (search)
            list = list.filter((p) =>
                `${p.title} ${p.sku} ${p.category_name} ${p.fabric} ${p.description}`.toLowerCase().includes(search)
            );
        if (minPrice > 0) list = list.filter((p) => p.effective_price >= minPrice);
        if (maxPrice > 0) list = list.filter((p) => p.effective_price <= maxPrice);
        if (sort === 'price_asc' || sort === 'low_high')
            list.sort((a, b) => a.effective_price - b.effective_price || Number(b.id) - Number(a.id));
        else if (sort === 'price_desc' || sort === 'high_low')
            list.sort((a, b) => b.effective_price - a.effective_price || Number(b.id) - Number(a.id));
        else if (sort === 'discount')
            list.sort((a, b) => Number(b.discount || 0) - Number(a.discount || 0) || Number(b.id) - Number(a.id));
        else if (sort === 'rating') list.sort((a, b) => b.rating - a.rating || Number(b.id) - Number(a.id));
        else if (sort === 'newest' || sort === 'recommended' || !sort)
            list.sort((a, b) => {
                const tA = Date.parse(String(a.created_at || '').replace(' ', 'T')) || 0;
                const tB = Date.parse(String(b.created_at || '').replace(' ', 'T')) || 0;
                return tB - tA || Number(b.id) - Number(a.id);
            });
        list = list.slice(0, limit);
        const [_, soldRes] = await Promise.all([
            enrichProductsWithMediaAndVariants(
                env,
                list,
                effectiveRole,
                session.isAdmin && effectiveRole === 'admin',
                rawByPid
            ),
            env.DB.prepare(
                'SELECT product_id, COALESCE(SUM(quantity), 0) AS sold_qty FROM order_items GROUP BY product_id'
            )
                .all()
                .catch(() => ({ results: [] })),
        ]);
        const soldById = {};
        for (const sr of soldRes?.results || []) {
            soldById[Number(sr.product_id || 0)] = Number(sr.sold_qty || 0);
        }
        for (const item of list) {
            item.sold_qty = soldById[Number(item.id)] || 0;
        }
        if (sort === 'trending') {
            list.sort((a, b) => {
                const sa =
                    (a.sold_qty || 0) * 3 +
                    (a.is_bestseller ? 40 : 0) +
                    (a.is_featured ? 25 : 0) +
                    (a.is_new_arrival ? 15 : 0) +
                    Number(a.reviews_count || 0) * 2 +
                    Number(a.rating || 0) * 3;
                const sb =
                    (b.sold_qty || 0) * 3 +
                    (b.is_bestseller ? 40 : 0) +
                    (b.is_featured ? 25 : 0) +
                    (b.is_new_arrival ? 15 : 0) +
                    Number(b.reviews_count || 0) * 2 +
                    Number(b.rating || 0) * 3;
                return sb - sa || Number(b.id) - Number(a.id);
            });
        }
        const maxDiscount = list.reduce((mx, p) => Math.max(mx, Number(p.discount || 0)), 0);
        return jsonResponse({ success: true, count: list.length, max_discount: maxDiscount, products: list });
    }
}

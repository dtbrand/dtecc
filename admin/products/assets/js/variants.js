/**
 * variants.js — Colour / size palette and the product_variants matrix
 * DT Brand's & Jai Hanuman Tex
 *
 * This file used to be ten lines: window.generateVariantMatrix() toasted
 * "Generated 6 SKU variants based on Color & Size combinations!" and generated
 * nothing. It was also never loaded on add.php or edit.php, so the variants
 * section had no behaviour behind it at all.
 *
 * What is real: one product_variants row per (colour, size) pair holding
 * color_name, size_name, sku, stock_qty, price and image. There is no
 * per-variant status column and only one price column, so this collector emits
 * exactly those fields and nothing else.
 */
(function () {
    'use strict';

    var PALETTE = [
        { name: 'Crimson Red', hex: '#991b1b' },
        { name: 'Sindoor Red', hex: '#b91c1c' },
        { name: 'Ruby Red', hex: '#dc2626' },
        { name: 'Brick Red', hex: '#a52a2a' },
        { name: 'Deep Maroon', hex: '#6b1126' },
        { name: 'Wine Maroon', hex: '#581c2e' },
        { name: 'Burgundy', hex: '#701a45' },
        { name: 'Rani Pink', hex: '#db2777' },
        { name: 'Hot Pink', hex: '#ec4899' },
        { name: 'Rose Pink', hex: '#f43f5e' },
        { name: 'Dusty Rose', hex: '#c08081' },
        { name: 'Onion Pink', hex: '#b56576' },
        { name: 'Baby Pink', hex: '#f9a8d4' },
        { name: 'Peach Pink', hex: '#fda481' },
        { name: 'Coral Pink', hex: '#fb7185' },
        { name: 'Magenta', hex: '#c026d3' },
        { name: 'Fuchsia', hex: '#d946ef' },
        { name: 'Rust Orange', hex: '#c2410c' },
        { name: 'Burnt Orange', hex: '#9a3412' },
        { name: 'Terracotta', hex: '#cb6d51' },
        { name: 'Tangerine', hex: '#ea580c' },
        { name: 'Saffron Orange', hex: '#f97316' },
        { name: 'Copper Gold', hex: '#b87333' },
        { name: 'Antique Gold', hex: '#a17a26' },
        { name: 'Champagne Gold', hex: '#d4af6a' },
        { name: 'Mustard Gold', hex: '#c58f1a' },
        { name: 'Mustard Yellow', hex: '#d97706' },
        { name: 'Haldi Yellow', hex: '#eab308' },
        { name: 'Lemon Yellow', hex: '#facc15' },
        { name: 'Bottle Green', hex: '#14532d' },
        { name: 'Dark Forest Green', hex: '#166534' },
        { name: 'Emerald Green', hex: '#15803d' },
        { name: 'Parrot Green', hex: '#22c55e' },
        { name: 'Mehendi Olive', hex: '#65a30d' },
        { name: 'Olive Green', hex: '#556b2f' },
        { name: 'Sage Green', hex: '#8fa998' },
        { name: 'Pista Green', hex: '#a3c9a8' },
        { name: 'Mint Green', hex: '#6ee7b7' },
        { name: 'Rama Green', hex: '#0d9488' },
        { name: 'Peacock Teal', hex: '#0f766e' },
        { name: 'Dark Teal', hex: '#115e59' },
        { name: 'Sea Green', hex: '#14b8a6' },
        { name: 'Turquoise', hex: '#06b6d4' },
        { name: 'Morpankhi Blue', hex: '#0369a1' },
        { name: 'Teal Blue', hex: '#0e7490' },
        { name: 'Royal Blue', hex: '#1d4ed8' },
        { name: 'Cobalt Blue', hex: '#1e40af' },
        { name: 'Navy Blue', hex: '#1e3a8a' },
        { name: 'Midnight Blue', hex: '#172554' },
        { name: 'Indigo Blue', hex: '#3730a3' },
        { name: 'Denim Blue', hex: '#4f6d9a' },
        { name: 'Sky Blue', hex: '#38bdf8' },
        { name: 'Powder Blue', hex: '#93c5fd' },
        { name: 'Lavender', hex: '#a78bfa' },
        { name: 'Lilac', hex: '#c4b5fd' },
        { name: 'Mauve', hex: '#9d7aa6' },
        { name: 'Purple', hex: '#7e22ce' },
        { name: 'Jamun Purple', hex: '#581c87' },
        { name: 'Wine Purple', hex: '#4c1d4c' },
        { name: 'Jet Black', hex: '#18181b' },
        { name: 'Charcoal Grey', hex: '#3f3f46' },
        { name: 'Steel Grey', hex: '#6b7280' },
        { name: 'Silver Grey', hex: '#9ca3af' },
        { name: 'Light Grey', hex: '#d1d5db' },
        { name: 'Pearl White', hex: '#f8fafc' },
        { name: 'Ivory Cream', hex: '#f5f0e1' },
        { name: 'Off White', hex: '#f3f1ea' },
        { name: 'Cream Gold', hex: '#ede2c4' },
        { name: 'Beige', hex: '#d6c7b2' },
        { name: 'Taupe', hex: '#8c7a6b' },
        { name: 'Chocolate Brown', hex: '#6b3a1e' },
        { name: 'Coffee Brown', hex: '#4e2e1e' },
        { name: 'Saddle Brown', hex: '#8b4513' },
    ];

    var SIZE_PRESETS = [
        'Free Size (6.3m)',
        'Standard (5.5m + Blouse)',
        'Semi-Stitched',
        'Unstitched 2.5m',
        'S (36)',
        'M (38)',
        'L (40)',
        'XL (42)',
        'XXL (44)',
    ];

    var colours = []; // [{ name, hex, image }]
    var sizes = []; // [name]
    var pendingColourImage = '';
    var pendingColourUploading = false;
    var lastAutoColourIdx = -1;

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function toast(msg, type) {
        if (typeof window.showToast === 'function') {
            window.showToast(msg, type);
        } else {
            console.warn(msg);
        }
    }

    function el(id) {
        return document.getElementById(id);
    }
    function hexToRgb(hex) {
        var h = String(hex || '').replace(/^#/, '');
        if (h.length === 3) {
            h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
        }
        var n = parseInt(h, 16);
        if (!isFinite(n)) {
            return null;
        }
        return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    }

    function rgbToHex(r, g, b) {
        var c = function (n) {
            var h = Math.max(0, Math.min(255, Math.round(n))).toString(16);
            return h.length === 1 ? '0' + h : h;
        };
        return ('#' + c(r) + c(g) + c(b)).toUpperCase();
    }

    /** Perceptual redmean color distance (far more accurate than naive RGB for fabrics). */
    function colorDist(a, b) {
        var rmean = (a.r + b.r) / 2;
        var dr = a.r - b.r;
        var dg = a.g - b.g;
        var db = a.b - b.b;
        return Math.sqrt((2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db);
    }

    /** Closest real Indian trade colour name to any hex swatch. */
    function closestColourName(hex) {
        var t = hexToRgb(hex);
        if (!t) {
            return '';
        }
        var best = '',
            bestD = Infinity;
        for (var i = 0; i < PALETTE.length; i++) {
            var c = hexToRgb(PALETTE[i].hex);
            var d = colorDist(t, c);
            if (d < bestD) {
                bestD = d;
                best = PALETTE[i].name;
            }
        }
        return best;
    }

    /**
     * AI Studio-Model-Aware Saree Fabric Colour Detector.
     * 1) Samples the outer border strips (top / left / right) to learn the studio wall / backdrop RGBs.
     * 2) Crops focus to the saree/garment body zone (y: 28%-94%, x: 16%-84%) to avoid faces, hair & wall frames.
     * 3) Subtracts pixels close to the learned background wall colours.
     * 4) Filters low-saturation neutrals & typical skin tones when vibrant fabric pixels exist.
     * 5) Clusters vibrant hues tightly (radius 34) with saturation weighting so the real saree body colour wins.
     */
    function analyzeImagePixelsForColours(data, cw, ch) {
        // Step 1: Learn background wall colours from outer border strips (top 12%, left 12%, right 12%)
        var bgBuckets = {};
        var totalBorderN = 0;
        for (var by = 0; by < ch; by++) {
            for (var bx = 0; bx < cw; bx++) {
                var isBorder = by < ch * 0.12 || bx < cw * 0.12 || bx > cw * 0.88;
                if (!isBorder) continue;
                var bi = (by * cw + bx) * 4;
                if (data[bi + 3] < 180) continue;
                totalBorderN++;
                var br = data[bi];
                var bg = data[bi + 1];
                var bb = data[bi + 2];
                var bKey =
                    Math.min(240, Math.round(br / 20) * 20) +
                    ',' +
                    Math.min(240, Math.round(bg / 20) * 20) +
                    ',' +
                    Math.min(240, Math.round(bb / 20) * 20);
                var bk = bgBuckets[bKey];
                if (!bk) {
                    bgBuckets[bKey] = { rSum: br, gSum: bg, bSum: bb, n: 1 };
                } else {
                    bk.rSum += br;
                    bk.gSum += bg;
                    bk.bSum += bb;
                    bk.n += 1;
                }
            }
        }
        var bgCols = Object.keys(bgBuckets)
            .map(function (k) {
                var bk = bgBuckets[k];
                return { r: bk.rSum / bk.n, g: bk.gSum / bk.n, b: bk.bSum / bk.n, n: bk.n };
            })
            .filter(function (c) {
                return c.n >= Math.max(10, totalBorderN * 0.15);
            })
            .sort(function (a, b) {
                return b.n - a.n;
            })
            .slice(0, 2);

        function isNearBg(r, g, b) {
            var p = { r: r, g: g, b: b };
            for (var i = 0; i < bgCols.length; i++) {
                if (colorDist(p, bgCols[i]) < 52) return true;
            }
            return false;
        }

        function isLikelySkin(r, g, b) {
            // Warm beige/tan skin band (only skipped when vibrant garment pixels exist)
            var mx = Math.max(r, g, b);
            var mn = Math.min(r, g, b);
            var sat = mx === 0 ? 0 : (mx - mn) / mx;
            return (
                r > 120 &&
                g > 75 &&
                b > 50 &&
                r > g &&
                g > b &&
                r - b > 25 &&
                r - b < 110 &&
                sat >= 0.16 &&
                sat <= 0.56 &&
                r - g < 58
            );
        }

        // Step 2: Sample garment/saree body zone (skipping head/wall top & outer edges)
        function sampleZone(mode) {
            var buckets = {};
            var xMin = mode === 'fallback' ? 0 : Math.floor(cw * 0.16);
            var xMax = mode === 'fallback' ? cw : Math.ceil(cw * 0.84);
            var yMin = mode === 'fallback' ? 0 : Math.floor(ch * 0.28);
            var yMax = mode === 'fallback' ? ch : Math.ceil(ch * 0.94);

            for (var y = yMin; y < yMax; y++) {
                var ny = (y / ch - 0.62) * 2;
                for (var x = xMin; x < xMax; x++) {
                    var nx = (x / cw - 0.5) * 2;
                    var idx = (y * cw + x) * 4;
                    if (data[idx + 3] < 180) continue;
                    var r = data[idx];
                    var g = data[idx + 1];
                    var b = data[idx + 2];
                    var mx = Math.max(r, g, b);
                    var mn = Math.min(r, g, b);
                    var luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                    var sat = mx === 0 ? 0 : (mx - mn) / mx;

                    if (mode !== 'fallback') {
                        // Skip learned studio wall/backdrop colour!
                        if (isNearBg(r, g, b)) continue;
                        // Skip pure white / pale grey studio backdrop
                        if (luma > 232 && sat < 0.18) continue;
                        if (luma > 188 && sat < 0.12) continue;
                        // Only skip dark shadows/frames in vibrant mode so real Jet Black sarees still win in foreground mode!
                        if (mode === 'vibrant' && luma < 24 && sat < 0.25) continue;
                        // Skip likely upper skin/face/neck region
                        if (y < ch * 0.45 && isLikelySkin(r, g, b)) continue;
                    }
                    if (mode === 'vibrant') {
                        // Require clearly chromatic fabric hue (keeps green, pink, red, blue, purple, yellow, orange, teal, maroon)
                        if (sat < 0.24) continue;
                    }

                    var distCenter = Math.sqrt(nx * nx + ny * ny);
                    var centerW = Math.max(0.3, 1.4 - distCenter * 0.7);
                    var satBoost = mode === 'vibrant' ? Math.pow(sat, 1.6) * 3.0 + 0.5 : 1 + sat * 1.4;
                    var score = centerW * satBoost;
                    var kr = Math.min(240, Math.round(r / 16) * 16);
                    var kg = Math.min(240, Math.round(g / 16) * 16);
                    var kb = Math.min(240, Math.round(b / 16) * 16);
                    var key = kr + ',' + kg + ',' + kb;
                    var bk = buckets[key];
                    if (!bk) {
                        buckets[key] = { rSum: r * score, gSum: g * score, bSum: b * score, w: score };
                    } else {
                        bk.rSum += r * score;
                        bk.gSum += g * score;
                        bk.bSum += b * score;
                        bk.w += score;
                    }
                }
            }
            return Object.keys(buckets)
                .map(function (k) {
                    var bk = buckets[k];
                    return {
                        r: bk.rSum / bk.w,
                        g: bk.gSum / bk.w,
                        b: bk.bSum / bk.w,
                        w: bk.w,
                    };
                })
                .sort(function (x, y) {
                    return y.w - x.w;
                });
        }

        // Prefer vibrant foreground fabric; fall back to fg-no-bg (e.g. Black/White/Grey saree), then full frame
        var rawList = sampleZone('vibrant');
        var totalVibW = rawList.reduce(function (s, p) {
            return s + p.w;
        }, 0);
        if (rawList.length === 0 || totalVibW < 12) {
            rawList = sampleZone('foreground');
        }
        if (rawList.length === 0) {
            rawList = sampleZone('fallback');
        }

        // Tighter perceptual cluster merge (radius 36) so Green & Maroon or Pink & Gold don't blur into mud/taupe!
        var clusters = [];
        var totalW = 0;
        for (var i = 0; i < rawList.length; i++) {
            var p = rawList[i];
            totalW += p.w;
            var merged = false;
            for (var j = 0; j < clusters.length; j++) {
                var cl = clusters[j];
                if (colorDist(p, cl) < 36) {
                    var nw = cl.w + p.w;
                    cl.r = (cl.r * cl.w + p.r * p.w) / nw;
                    cl.g = (cl.g * cl.w + p.g * p.w) / nw;
                    cl.b = (cl.b * cl.w + p.b * p.w) / nw;
                    cl.w = nw;
                    merged = true;
                    break;
                }
            }
            if (!merged) {
                clusters.push({ r: p.r, g: p.g, b: p.b, w: p.w });
            }
        }
        clusters.sort(function (x, y) {
            return y.w - x.w;
        });
        var out = [];
        var usedNames = {};
        for (var k = 0; k < clusters.length && out.length < 3; k++) {
            var cl2 = clusters[k];
            var hex = rgbToHex(cl2.r, cl2.g, cl2.b);
            var name = closestColourName(hex);
            if (!name || usedNames[name]) continue;
            usedNames[name] = true;
            out.push({
                name: name,
                hex: hex,
                pct: totalW > 0 ? Math.max(1, Math.round((cl2.w / totalW) * 100)) : 0,
            });
        }
        return out;
    }

    function detectImageDominantColours(file) {
        return new Promise(function (resolve) {
            var objUrl = '';
            try {
                objUrl = URL.createObjectURL(file);
            } catch (_e) {
                resolve([]);
                return;
            }
            var img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = function () {
                try {
                    var maxSide = 120;
                    var w = img.naturalWidth || img.width || maxSide;
                    var h = img.naturalHeight || img.height || maxSide;
                    var scale = Math.min(1, maxSide / Math.max(w, h));
                    var cw = Math.max(16, Math.round(w * scale));
                    var ch = Math.max(16, Math.round(h * scale));
                    var canvas = document.createElement('canvas');
                    canvas.width = cw;
                    canvas.height = ch;
                    var ctx = canvas.getContext('2d', { willReadFrequently: true });
                    ctx.drawImage(img, 0, 0, cw, ch);
                    var data = ctx.getImageData(0, 0, cw, ch).data;
                    var out = analyzeImagePixelsForColours(data, cw, ch);
                    URL.revokeObjectURL(objUrl);
                    resolve(out);
                } catch (_err) {
                    URL.revokeObjectURL(objUrl);
                    resolve([]);
                }
            };
            img.onerror = function () {
                URL.revokeObjectURL(objUrl);
                resolve([]);
            };
            img.src = objUrl;
        });
    }

    /** Smart uploader helper (prefers auto-WebP dtSmartUploadMedia when loaded). */
    function smartUploadColourFile(file) {
        if (typeof window.dtSmartUploadMedia === 'function') {
            var csrf =
                window.DT_ADMIN_CSRF_TOKEN ||
                window.DT_CSRF_TOKEN ||
                (document.querySelector('meta[name="csrf-token"]') || {}).content ||
                '';
            return window.dtSmartUploadMedia(file, { csrfToken: csrf }).then(function (r) {
                var u = (r && r.payload && (r.payload.url || r.payload.public_url)) || '';
                if (!u) throw new Error('Upload returned no image URL.');
                return u;
            });
        }
        if (typeof window.dtUploadMedia === 'function') {
            return window.dtUploadMedia(file);
        }
        return Promise.reject(new Error('The uploader is not loaded on this page.'));
    }

    function renderColourPhotoPreview(src, label) {
        var prev = el('dtColorPhotoPreview');
        if (!prev) return;
        if (!src) {
            prev.style.display = 'none';
            prev.innerHTML = '';
            return;
        }
        prev.style.display = 'inline-flex';
        prev.innerHTML =
            '<img src="' +
            esc(src) +
            '" alt="" style="width:28px; height:28px; object-fit:cover; border-radius:4px; border:1px solid #D4AF37;">' +
            '<button type="button" id="dtClearColorPhotoBtn" title="Clear colour photo"' +
            ' style="position:absolute; top:-6px; right:-6px; width:16px; height:16px; border-radius:50%; border:1px solid #fff; background:#b32d2e; color:#fff; font-size:10px; line-height:1; cursor:pointer; display:flex; align-items:center; justify-content:center; padding:0;">&times;</button>';
        if (label) {
            prev.title = label;
        }
    }

    function renderColourAiStatus(message, candidates, color) {
        var box = el('dtColorAiStatus');
        if (!box) return;
        if (!message && (!candidates || !candidates.length)) {
            box.style.display = 'none';
            box.innerHTML = '';
            return;
        }
        box.style.display = 'flex';
        var html =
            '<span style="font-size:11px; font-weight:700; color:' +
            esc(color || '#5A4210') +
            ';">' +
            esc(message || '') +
            '</span>';
        if (candidates && candidates.length) {
            html += candidates
                .map(function (c, i) {
                    return (
                        '<button type="button" data-ai-shade-idx="' +
                        i +
                        '" data-ai-shade-hex="' +
                        esc(c.hex) +
                        '" data-ai-shade-name="' +
                        esc(c.name) +
                        '" style="display:inline-flex; align-items:center; gap:5px; padding:2px 8px; border-radius:999px; border:1px solid ' +
                        (i === 0 ? '#8A681F' : '#D4AF37') +
                        '; background:' +
                        (i === 0 ? '#FAF5E8' : '#fff') +
                        '; color:#181512; font-size:10.5px; font-weight:700; cursor:pointer;">' +
                        '<span style="width:9px; height:9px; border-radius:50%; background:' +
                        esc(c.hex) +
                        '; border:1px solid rgba(0,0,0,0.2);"></span>' +
                        '<span>' +
                        esc(c.name) +
                        (c.pct ? ' ' + c.pct + '%' : '') +
                        '</span></button>'
                    );
                })
                .join('');
        }
        box.innerHTML = html;
    }

    function updateMatchingRowsForColour(colourName, hex, imageUrl) {
        var rows = document.querySelectorAll('#dtVariantRows tr[data-vrow]');
        var cLow = String(colourName || '').toLowerCase();
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            if (String(r.getAttribute('data-vcolour') || '').toLowerCase() !== cLow) continue;
            if (hex) r.setAttribute('data-vhex', hex);
            if (imageUrl) {
                r.setAttribute('data-vimage', imageUrl);
                var th = r.querySelector('[data-vthumb]');
                if (th) {
                    th.innerHTML =
                        '<img src="' +
                        esc(imageUrl) +
                        '" alt="" style="width:38px; height:38px; object-fit:cover; border-radius:4px; border:1px solid #c3c4c7;">';
                }
            }
        }
    }

    function handleColourPhotoSelected(file) {
        if (!file) return;
        if (!/^image\//i.test(file.type || '') && !/\.(jpe?g|png|webp|avif|bmp|gif)$/i.test(file.name || '')) {
            toast('Please select a valid image file (JPG, PNG, WebP).', 'error');
            return;
        }
        var picker = el('varColorPicker');
        var hexEl = el('varColorHex');
        var nameEl = el('varColorName');
        var btn = el('dtColorPhotoBtn');
        var origBtnHtml = btn ? btn.innerHTML : '';

        var localPreview = '';
        try {
            localPreview = URL.createObjectURL(file);
        } catch (_e) {}
        renderColourPhotoPreview(localPreview, file.name);
        renderColourAiStatus('AI checking real colour & uploading photo…', [], '#8A681F');
        pendingColourUploading = true;
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Analyzing…';
        }

        Promise.all([
            detectImageDominantColours(file),
            smartUploadColourFile(file).catch(function (err) {
                return { __uploadError: err };
            }),
        ]).then(function (res) {
            pendingColourUploading = false;
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = origBtnHtml;
            }
            var candidates = res[0] || [];
            var upRes = res[1];
            var uploadedUrl = '';
            if (upRes && typeof upRes === 'string') {
                uploadedUrl = upRes;
                pendingColourImage = uploadedUrl;
                renderColourPhotoPreview(uploadedUrl, file.name);
            } else {
                var errMsg = (upRes && upRes.__uploadError && upRes.__uploadError.message) || 'Photo upload failed.';
                toast(errMsg, 'error');
            }

            if (!candidates.length) {
                renderColourAiStatus(
                    uploadedUrl
                        ? 'Photo uploaded — could not detect colour automatically, pick a shade or type name.'
                        : 'Could not detect colour from image.',
                    [],
                    uploadedUrl ? '#5A4210' : '#b32d2e'
                );
                return;
            }

            var top = candidates[0];
            if (picker) picker.value = top.hex;
            if (hexEl) hexEl.value = top.hex;
            if (nameEl) nameEl.value = top.name;

            // Auto-save colour + uploaded photo straight into colours[] & variant rows!
            if (uploadedUrl) {
                var existingIdx = -1;
                for (var i = 0; i < colours.length; i++) {
                    if (colours[i].name.toLowerCase() === top.name.toLowerCase()) {
                        existingIdx = i;
                        break;
                    }
                }
                if (existingIdx !== -1) {
                    colours[existingIdx].hex = top.hex;
                    colours[existingIdx].image = uploadedUrl;
                    lastAutoColourIdx = existingIdx;
                    updateMatchingRowsForColour(top.name, top.hex, uploadedUrl);
                    renderColourChips();
                    renderColourAiStatus(
                        'AI updated "' + top.name + '" (' + top.hex + ') & linked photo. Other shades:',
                        candidates,
                        '#15803D'
                    );
                    toast('AI detected "' + top.name + '" & updated its photo!', 'success');
                } else {
                    colours.push({ name: top.name.slice(0, 50), hex: top.hex, image: uploadedUrl });
                    lastAutoColourIdx = colours.length - 1;
                    pendingColourImage = '';
                    if (nameEl) nameEl.value = '';
                    renderColourChips();
                    buildMatrix();
                    updateMatchingRowsForColour(top.name, top.hex, uploadedUrl);
                    renderColourAiStatus(
                        'AI saved "' + top.name + '" (' + top.hex + ') with photo! Tap to switch shade:',
                        candidates,
                        '#15803D'
                    );
                    toast('AI detected "' + top.name + '" & saved photo to colour!', 'success');
                }
            } else {
                renderColourAiStatus(
                    'AI detected "' + top.name + '" (' + top.hex + '). Tap a shade:',
                    candidates,
                    '#8A681F'
                );
            }
        });
    }

    function renderColourChips() {
        var box = el('dtColorChips');
        if (!box) {
            return;
        }
        if (!colours.length) {
            box.innerHTML = '<span class="dt-empty-note" style="font-size:11px; color:#646970;">None added yet.</span>';
            return;
        }
        box.innerHTML = colours
            .map(function (c, i) {
                var swatch = c.image
                    ? '<img src="' +
                      esc(c.image) +
                      '" alt="" style="width:18px; height:18px; border-radius:4px; object-fit:cover; border:1px solid #D4AF37;">'
                    : '<span style="width:10px; height:10px; border-radius:50%; background:' +
                      esc(c.hex) +
                      '; display:inline-block; border:1px solid #fff;"></span>';
                return (
                    '<span class="adm-badge gold" style="display:inline-flex; align-items:center; gap:5px;' +
                    ' font-size:11px; padding:3px 8px;">' +
                    swatch +
                    '<span>' +
                    esc(c.name) +
                    '</span>' +
                    '<button type="button" class="dt-btn-chip-remove" data-drop-colour="' +
                    i +
                    '" title="Remove"' +
                    ' style="border:0; background:none; cursor:pointer; display:inline-flex; align-items:center;' +
                    ' color:#b32d2e; padding:0 0 0 2px;"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button></span>'
                );
            })
            .join('');
    }

    function renderSizeChips() {
        var box = el('dtSizeChips');
        if (!box) {
            return;
        }
        if (!sizes.length) {
            box.innerHTML = '<span class="dt-empty-note" style="font-size:11px; color:#646970;">None added yet.</span>';
            return;
        }
        box.innerHTML = sizes
            .map(function (s, i) {
                return (
                    '<span class="adm-badge gold" style="display:inline-flex; align-items:center; gap:5px; font-size:11px; padding:3px 8px;">' +
                    esc(s) +
                    '<button type="button" class="dt-btn-chip-remove" data-drop-size="' +
                    i +
                    '" title="Remove"' +
                    ' style="border:0; background:none; cursor:pointer; display:inline-flex; align-items:center;' +
                    ' color:#b32d2e; padding:0 0 0 4px;"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button></span>'
                );
            })
            .join('');
    }
    function rowKey(colour, size) {
        return String(colour || '').toLowerCase() + '|' + String(size || '').toLowerCase();
    }

    function buildRow(v) {
        var tr = document.createElement('tr');
        tr.setAttribute('data-vrow', '1');
        tr.setAttribute('data-vcolour', v.colour || '');
        tr.setAttribute('data-vsize', v.size || '');
        tr.setAttribute('data-vhex', v.hex || '');
        if (v.image) {
            tr.setAttribute('data-vimage', v.image);
        }
        var thumb = v.image
            ? '<img src="' +
              esc(v.image) +
              '" alt="" style="width:38px; height:38px; object-fit:cover;' +
              ' border-radius:4px; border:1px solid #c3c4c7;">'
            : '<span style="display:inline-block; width:38px; height:38px; border-radius:4px;' +
              ' border:1px dashed #c3c4c7; background:' +
              esc(v.hex || '#f6f7f7') +
              ';"></span>';
        tr.innerHTML =
            '<td style="padding:6px 8px; border-bottom:1px solid #e5e5e5;">' +
            '<span data-vthumb>' +
            thumb +
            '</span>' +
            '<input type="file" accept="image/*" data-vfile style="display:none;">' +
            '<button type="button" data-vupload class="dt-btn-action-sm pale-gold" style="display:inline-flex; margin-top:4px; height:22px; padding:0 8px; font-size:10px;">Photo</button></td>' +
            '<td style="padding:6px 8px; border-bottom:1px solid #e5e5e5; font-weight:700;">' +
            (v.colour ? esc(v.colour) : '<span style="color:#646970; font-weight:400;">—</span>') +
            '</td>' +
            '<td style="padding:6px 8px; border-bottom:1px solid #e5e5e5;">' +
            (v.size ? esc(v.size) : '<span style="color:#646970;">—</span>') +
            '</td>' +
            '<td style="padding:6px 8px; border-bottom:1px solid #e5e5e5;">' +
            '<input type="text" data-vfield="sku" class="adm-form-input" maxlength="50"' +
            ' placeholder="auto" value="' +
            esc(v.sku || '') +
            '"' +
            ' style="height:26px; font-size:11px; width:130px;"></td>' +
            '<td style="padding:6px 8px; border-bottom:1px solid #e5e5e5;">' +
            '<input type="number" min="0" step="1" data-vfield="stock" class="adm-form-input"' +
            ' value="' +
            esc(v.stock_qty == null ? 0 : v.stock_qty) +
            '"' +
            ' style="height:26px; font-size:11px; width:72px;"></td>' +
            '<td style="padding:6px 8px; border-bottom:1px solid #e5e5e5;">' +
            '<input type="number" min="1" step="1" data-vfield="mcq_ratio" class="adm-form-input"' +
            ' value="' +
            esc(Math.max(1, parseInt(v.mcq_ratio || 1, 10) || 1)) +
            '"' +
            ' style="height:26px; font-size:11px; width:58px;"></td>' +
            '<td style="padding:6px 8px; border-bottom:1px solid #e5e5e5;">' +
            '<input type="number" min="0" step="1" data-vfield="price" class="adm-form-input"' +
            ' placeholder="inherit" value="' +
            esc(v.price != null && v.price !== '' && Number(v.price) > 0 ? v.price : '') +
            '"' +
            ' style="height:26px; font-size:11px; width:78px;"></td>' +
            '<td style="padding:6px 8px; border-bottom:1px solid #e5e5e5;">' +
            '<select data-vfield="status" class="adm-form-input" style="height:26px; font-size:11px; width:82px; padding:0 4px;">' +
            '<option value="active"' +
            (String(v.status || 'active').toLowerCase() !== 'inactive' ? ' selected' : '') +
            '>Active</option>' +
            '<option value="inactive"' +
            (String(v.status || 'active').toLowerCase() === 'inactive' ? ' selected' : '') +
            '>Inactive</option>' +
            '</select></td>' +
            '<td style="padding:6px 8px; border-bottom:1px solid #e5e5e5;">' +
            '<button type="button" data-vdrop class="dt-btn-action-sm danger"' +
            ' style="padding:2px 7px; font-size:10.5px;">Remove</button></td>';
        return tr;
    }

    function refreshEmptyNote() {
        var note = el('dtVariantEmpty');
        var body = el('dtVariantRows');
        if (note && body) {
            note.style.display = body.children.length ? 'none' : 'block';
        }
        if (typeof window.dtRecalculateFullSetPreview === 'function') {
            window.dtRecalculateFullSetPreview();
        }
    }
    /** Read what is currently on screen, so rebuilding keeps typed values. */
    function currentRows() {
        var out = {};
        var rows = document.querySelectorAll('#dtVariantRows tr[data-vrow]');
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            var colour = r.getAttribute('data-vcolour') || '';
            var size = r.getAttribute('data-vsize') || '';
            out[rowKey(colour, size)] = {
                colour: colour,
                size: size,
                hex: r.getAttribute('data-vhex') || '',
                image: r.getAttribute('data-vimage') || '',
                sku: fieldVal(r, 'sku'),
                stock_qty: fieldVal(r, 'stock'),
                mcq_ratio: fieldVal(r, 'mcq_ratio'),
                price: fieldVal(r, 'price'),
                status: fieldVal(r, 'status') || 'active',
            };
        }
        return out;
    }

    function fieldVal(row, name) {
        var input = row.querySelector('[data-vfield="' + name + '"]');
        return input ? String(input.value == null ? '' : input.value).trim() : '';
    }

    /**
     * Cross the colour and size lists. With only one list filled, the rows carry
     * that attribute alone — a saree sold in three colours and one length is
     * three rows, not nine.
     */
    function buildMatrix() {
        var body = el('dtVariantRows');
        if (!body) {
            return;
        }
        if (!colours.length && !sizes.length) {
            toast('Add at least one colour or size first.');
            return;
        }
        var keep = currentRows();
        var colourImgMap = {};
        colours.forEach(function (c) {
            if (c.name && c.image) {
                colourImgMap[c.name.toLowerCase()] = c.image;
            }
        });
        var pairs = [];
        if (colours.length && sizes.length) {
            colours.forEach(function (c) {
                sizes.forEach(function (s) {
                    pairs.push({ colour: c.name, hex: c.hex, image: c.image || '', size: s });
                });
            });
        } else if (colours.length) {
            colours.forEach(function (c) {
                pairs.push({ colour: c.name, hex: c.hex, image: c.image || '', size: '' });
            });
        } else {
            sizes.forEach(function (s) {
                pairs.push({ colour: '', hex: '', image: '', size: s });
            });
        }

        body.innerHTML = '';
        pairs.forEach(function (p) {
            var prev = keep[rowKey(p.colour, p.size)] || {};
            var fallbackImg = p.image || colourImgMap[String(p.colour || '').toLowerCase()] || '';
            body.appendChild(
                buildRow({
                    colour: p.colour,
                    size: p.size,
                    hex: p.hex || prev.hex || '',
                    image: prev.image || fallbackImg || '',
                    sku: prev.sku || '',
                    stock_qty: prev.stock_qty || 0,
                    mcq_ratio: prev.mcq_ratio || 1,
                    price: prev.price || '',
                    status: prev.status || 'active',
                })
            );
        });
        refreshEmptyNote();
    }
    function addColour() {
        var nameEl = el('varColorName');
        var hexEl = el('varColorHex');
        var hex = hexEl && /^#[0-9a-fA-F]{3,6}$/.test(hexEl.value.trim()) ? hexEl.value.trim() : '#8A681F';
        var name = nameEl ? nameEl.value.trim() : '';
        if (!name) {
            // No silent invention: an unnamed swatch gets the closest palette
            // name only because the admin left the box empty on purpose.
            name = closestColourName(hex);
        }
        if (!name) {
            toast('Type a colour name.');
            return;
        }
        if (pendingColourUploading) {
            toast('Please wait — colour photo is still uploading.', 'info');
            return;
        }
        var foundIdx = -1;
        for (var i = 0; i < colours.length; i++) {
            if (colours[i].name.toLowerCase() === name.toLowerCase()) {
                foundIdx = i;
                break;
            }
        }
        if (foundIdx !== -1) {
            if (pendingColourImage) {
                colours[foundIdx].hex = hex;
                colours[foundIdx].image = pendingColourImage;
                updateMatchingRowsForColour(colours[foundIdx].name, hex, pendingColourImage);
                pendingColourImage = '';
                renderColourPhotoPreview('');
                renderColourChips();
                toast('Updated photo for "' + name + '".', 'success');
                return;
            }
            toast('"' + name + '" is already on the list.');
            return;
        }
        colours.push({ name: name.slice(0, 50), hex: hex, image: pendingColourImage || '' });
        pendingColourImage = '';
        lastAutoColourIdx = -1;
        renderColourPhotoPreview('');
        if (nameEl) {
            nameEl.value = '';
        }
        renderColourChips();
        buildMatrix();
    }

    function addSize(value) {
        var input = el('varSizeName');
        var name = String(value == null ? (input ? input.value : '') : value).trim();
        if (!name) {
            toast('Type a size.');
            return;
        }
        for (var i = 0; i < sizes.length; i++) {
            if (sizes[i].toLowerCase() === name.toLowerCase()) {
                toast('"' + name + '" is already on the list.');
                return;
            }
        }
        sizes.push(name.slice(0, 50));
        if (input && value == null) {
            input.value = '';
        }
        renderSizeChips();
        buildMatrix();
    }

    function uploadRowPhoto(row, file) {
        var thumb = row.querySelector('[data-vthumb]');
        if (thumb) {
            thumb.innerHTML = '<span style="font-size:9.5px; color:#646970;">Uploading…</span>';
        }
        row.setAttribute('data-uploading', '1');
        smartUploadColourFile(file)
            .then(function (url) {
                row.removeAttribute('data-uploading');
                row.setAttribute('data-vimage', url);
                if (thumb) {
                    thumb.innerHTML =
                        '<img src="' +
                        esc(url) +
                        '" alt="" style="width:38px; height:38px;' +
                        ' object-fit:cover; border-radius:4px; border:1px solid #c3c4c7;">';
                }
                var cName = String(row.getAttribute('data-vcolour') || '').trim();
                if (cName) {
                    for (var i = 0; i < colours.length; i++) {
                        if (colours[i].name.toLowerCase() === cName.toLowerCase() && !colours[i].image) {
                            colours[i].image = url;
                            renderColourChips();
                            break;
                        }
                    }
                }
            })
            .catch(function (err) {
                row.removeAttribute('data-uploading');
                row.removeAttribute('data-vimage');
                if (thumb) {
                    thumb.innerHTML = '<span style="font-size:9.5px; color:#b32d2e;">Failed</span>';
                }
                toast(err && err.message ? err.message : 'The variant photo was not uploaded.');
            });
    }
    /** The contract with product-form.js. Only real, storable fields. */
    window.dtCollectVariants = function () {
        var out = [];
        var rows = document.querySelectorAll('#dtVariantRows tr[data-vrow]');
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            var colour = r.getAttribute('data-vcolour') || '';
            var size = r.getAttribute('data-vsize') || '';
            if (colour === '' && size === '') {
                continue;
            }
            var rateRaw = fieldVal(r, 'price');
            var rateVal = rateRaw !== '' && Number(rateRaw) > 0 ? Number(rateRaw) : null;
            out.push({
                color: colour,
                hex: r.getAttribute('data-vhex') || '',
                size: size,
                sku: fieldVal(r, 'sku'),
                price: rateVal,
                stock_qty: Math.max(0, parseInt(fieldVal(r, 'stock'), 10) || 0),
                mcq_ratio: Math.max(1, parseInt(fieldVal(r, 'mcq_ratio'), 10) || 1),
                status: (fieldVal(r, 'status') || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active',
                image: r.getAttribute('data-vimage') || '',
            });
        }
        return out;
    };

    window.dtVariantsPending = function () {
        return document.querySelectorAll('#dtVariantRows tr[data-uploading="1"]').length;
    };

    /** Rebuild the whole section from stored rows. Safe to call twice. */
    window.dtPrefillVariants = function (list) {
        var body = el('dtVariantRows');
        if (!body || !Array.isArray(list)) {
            return;
        }
        colours = [];
        sizes = [];
        body.innerHTML = '';
        list.forEach(function (v) {
            var colour = String(v.color || v.colour || v.color_name || '').trim();
            var size = String(v.size || v.size_name || '').trim();
            if (colour === '' && size === '') {
                return;
            }
            var hex = String(v.color_hex || v.hex || '').trim() || closestHexFor(colour);
            if (colour) {
                var knownIdx = -1;
                for (var i = 0; i < colours.length; i++) {
                    if (colours[i].name.toLowerCase() === colour.toLowerCase()) {
                        knownIdx = i;
                        break;
                    }
                }
                if (knownIdx === -1) {
                    colours.push({ name: colour, hex: hex, image: v.image || '' });
                } else if (!colours[knownIdx].image && v.image) {
                    colours[knownIdx].image = v.image;
                }
            }
            if (size && sizes.indexOf(size) === -1) {
                sizes.push(size);
            }
            body.appendChild(
                buildRow({
                    colour: colour,
                    size: size,
                    hex: hex,
                    image: v.image || '',
                    sku: v.sku || '',
                    price: v.price === null || v.price === undefined || v.price === '' ? '' : v.price,
                    stock_qty: v.stock_qty == null ? 0 : v.stock_qty,
                    mcq_ratio: Math.max(1, parseInt(v.mcq_ratio || 1, 10) || 1),
                    status: String(v.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active',
                })
            );
        });
        renderColourChips();
        renderSizeChips();
        refreshEmptyNote();
    };

    /** A stored variant keeps only its colour NAME, so the swatch is looked up. */
    function closestHexFor(name) {
        var n = String(name || '').toLowerCase();
        for (var i = 0; i < PALETTE.length; i++) {
            if (PALETTE[i].name.toLowerCase() === n) {
                return PALETTE[i].hex;
            }
        }
        return '';
    }

    /** Live calculation of Full Set pieces and included component breakdown */
    window.dtRecalculateFullSetPreview = function () {
        var rows = document.querySelectorAll('#dtVariantRows tr[data-vrow]');
        var colorsSet = {};
        var validVariants = [];

        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            var colour = r.getAttribute('data-vcolour') || '';
            var size = r.getAttribute('data-vsize') || '';
            if (colour === '' && size === '') {
                continue;
            }
            if (colour) {
                colorsSet[colour.toLowerCase()] = colour;
            }
            var stock = parseInt(fieldVal(r, 'stock'), 10);
            if (isNaN(stock) || stock < 0) {
                stock = 0;
            }
            var hex = r.getAttribute('data-vhex') || closestHexFor(colour) || '#8A681F';

            validVariants.push({
                colour: colour || 'Standard',
                size: size || 'Standard',
                stock: stock,
                hex: hex,
            });
        }

        var colCount = Object.keys(colorsSet).length;
        var varCount = validVariants.length;
        var pieceCount = varCount; // 1 full set / MCQ = count of active distinct color-size variants

        var radFull = el('pFormSellingTypeFull');
        var isFullSet = radFull && radFull.checked;

        var elTitle = el('dtFsPreviewTitle');
        var elDesc = el('dtFsPreviewDesc');
        var elCol = el('dtFsPreviewColorsCount');
        var elVar = el('dtFsPreviewVariantsCount');
        var elBadge = el('dtFsPreviewPieceBadge');
        var elList = el('dtFsPreviewItemsList');

        if (elTitle) {
            elTitle.textContent = isFullSet ? 'FULL SET DYNAMIC PREVIEW' : 'WHOLESALER MCQ DYNAMIC PREVIEW';
        }
        if (elDesc) {
            elDesc.textContent = isFullSet
                ? '100% active Color × Size variant combinations included in this wholesale trade catalog bundle:'
                : 'Wholesaler single-piece order commitment = Available Colors × Available Sizes (' +
                  pieceCount +
                  ' pieces minimum lot order):';
        }
        if (elCol) {
            elCol.textContent = colCount;
        }
        if (elVar) {
            elVar.textContent = varCount;
        }
        if (elBadge) {
            elBadge.textContent = isFullSet
                ? pieceCount + ' Piece' + (pieceCount === 1 ? '' : 's') + ' / Set'
                : 'Wholesaler MCQ: ' + pieceCount + ' Pcs / Lot';
        }

        if (elList) {
            if (!validVariants.length) {
                elList.innerHTML =
                    '<span style="font-size:11px; color:#A8A29E;">No active variants created yet.</span>';
            } else {
                elList.innerHTML = validVariants
                    .map(function (v) {
                        return (
                            '<div style="display:flex; align-items:center; gap:6px; background:rgba(255,255,255,0.06); border:1px solid rgba(212,175,55,0.3); border-radius:4px; padding:4px 8px; font-size:11px;">' +
                            '<span style="color:#22C55E; font-weight:800;">&#10003;</span>' +
                            '<span style="width:8px; height:8px; border-radius:50%; background:' +
                            esc(v.hex) +
                            '; display:inline-block; border:1px solid #fff;"></span>' +
                            '<strong style="color:#FAF5E8;">' +
                            esc(v.colour) +
                            '</strong>' +
                            '<span style="color:#D4AF37;">/</span>' +
                            '<span style="color:#D6D3D1;">' +
                            esc(v.size) +
                            '</span>' +
                            '<span style="margin-left:auto; font-size:9.5px; color:' +
                            (v.stock > 0 ? '#86EFAC' : '#F87171') +
                            '; font-weight:700;">' +
                            (v.stock > 0 ? 'Stock: ' + v.stock : 'Out of stock') +
                            '</span>' +
                            '</div>'
                        );
                    })
                    .join('');
            }
        }
        if (typeof window.calcPricePreview === 'function') {
            window.calcPricePreview();
        }
    };

    /** Selling type change switcher */
    window.dtOnSellingTypeChange = function (type) {
        var isFullSet = type === 'full_set';
        var cardSingle = el('dtCardSinglePiece');
        var cardFull = el('dtCardFullSet');
        var radSingle = el('pFormSellingTypeSingle');
        var radFull = el('pFormSellingTypeFull');

        if (radSingle) {
            radSingle.checked = !isFullSet;
        }
        if (radFull) {
            radFull.checked = isFullSet;
        }

        if (cardSingle) {
            cardSingle.style.borderColor = !isFullSet ? '#8A681F' : '#E2E8F0';
            cardSingle.style.boxShadow = !isFullSet ? '0 1px 4px rgba(138,104,31,0.12)' : 'none';
        }
        if (cardFull) {
            cardFull.style.borderColor = isFullSet ? '#8A681F' : '#E2E8F0';
            cardFull.style.boxShadow = isFullSet ? '0 1px 4px rgba(138,104,31,0.12)' : 'none';
        }

        var grpSingle = el('pGroupSinglePieceMatrix');
        var grpFull = el('pGroupFullSetMatrix');
        var badgeMode = el('dtPricingModeBadge');
        if (grpSingle) {
            grpSingle.style.display = isFullSet ? 'none' : 'flex';
        }
        if (grpFull) {
            grpFull.style.display = isFullSet ? 'flex' : 'none';
        }
        if (badgeMode) {
            badgeMode.textContent = isFullSet ? 'Full Set Catalog Matrix' : 'Single Piece Matrix';
        }

        var lblRetail = el('pLabelRetailText');
        var badgeRetail = el('pBadgeRetail');
        var helpRetail = el('pHelpRetail');
        if (lblRetail) {
            lblRetail.innerHTML = isFullSet
                ? 'Full Set Price &#8377; <span style="color:#DC2626;">*</span>'
                : 'Price &#8377; <span style="color:#DC2626;">*</span>';
        }
        if (badgeRetail) {
            badgeRetail.textContent = isFullSet ? 'Retailer & Wholesaler Rate' : 'B2B Trade Rate';
        }
        if (helpRetail) {
            helpRetail.textContent = isFullSet
                ? 'Master rate for Boutique Retailers and Wholesalers.'
                : 'Master B2B trade rate for Retailers (Boutique), Wholesalers & Resellers.';
        }

        if (typeof window.calcPricePreview === 'function') {
            window.calcPricePreview();
        }
        window.dtRecalculateFullSetPreview();
    };

    // The old name is kept because the toolbar still calls it, but it now
    // builds the rows instead of toasting a count of variants it never made.
    window.generateVariantMatrix = buildMatrix;

    function wire() {
        var picker = el('varColorPicker');
        var hexEl = el('varColorHex');
        var nameEl = el('varColorName');

        if (picker && hexEl) {
            picker.addEventListener('input', function () {
                hexEl.value = picker.value;
                if (nameEl && !nameEl.value.trim()) {
                    nameEl.value = closestColourName(picker.value);
                }
            });
        }
        if (hexEl && picker) {
            hexEl.addEventListener('input', function () {
                var v = hexEl.value.trim();
                if (/^#[0-9a-fA-F]{6}$/.test(v)) {
                    picker.value = v;
                    if (nameEl && !nameEl.value.trim()) {
                        nameEl.value = closestColourName(v);
                    }
                }
            });
        }
        if (nameEl) {
            nameEl.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    addColour();
                }
            });
        }
        var sizeEl = el('varSizeName');
        if (sizeEl) {
            sizeEl.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    addSize();
                }
            });
        }

        var addC = el('dtAddColorBtn');
        if (addC) {
            addC.addEventListener('click', addColour);
        }
        var colorPhotoBtn = el('dtColorPhotoBtn');
        var colorPhotoInp = el('varColorPhotoInput');
        if (colorPhotoBtn && colorPhotoInp) {
            colorPhotoBtn.addEventListener('click', function () {
                colorPhotoInp.click();
            });
            colorPhotoInp.addEventListener('change', function () {
                if (colorPhotoInp.files && colorPhotoInp.files[0]) {
                    handleColourPhotoSelected(colorPhotoInp.files[0]);
                }
                colorPhotoInp.value = '';
            });
        }
        var addS = el('dtAddSizeBtn');
        if (addS) {
            addS.addEventListener('click', function () {
                addSize();
            });
        }
        var build = el('dtBuildMatrixBtn');
        if (build) {
            build.addEventListener('click', buildMatrix);
        }
        var clear = el('dtClearMatrixBtn');
        if (clear) {
            clear.addEventListener('click', function () {
                var body = el('dtVariantRows');
                if (body) {
                    body.innerHTML = '';
                }
                refreshEmptyNote();
            });
        }

        var presets = el('dtSizePresets');
        if (presets) {
            presets.innerHTML = SIZE_PRESETS.map(function (s) {
                return (
                    '<button type="button" class="dt-btn-action-sm pale-gold" data-size-preset="' +
                    esc(s) +
                    '" style="cursor:pointer;">' +
                    esc(s) +
                    '</button>'
                );
            }).join('');
        }
        // One delegated listener for every generated control: chips and rows are
        // rebuilt constantly, so per-element handlers would leak.
        document.addEventListener('click', function (e) {
            var t = e.target;
            if (!t || !t.closest) {
                return;
            }

            var clearColPhoto = t.closest('#dtClearColorPhotoBtn');
            if (clearColPhoto) {
                pendingColourImage = '';
                renderColourPhotoPreview('');
                renderColourAiStatus('', [], '');
                return;
            }

            var aiShade = t.closest('[data-ai-shade-name]');
            if (aiShade) {
                var sHex = aiShade.getAttribute('data-ai-shade-hex') || '#8A681F';
                var sName = aiShade.getAttribute('data-ai-shade-name') || '';
                if (picker) picker.value = sHex;
                if (hexEl) hexEl.value = sHex;
                if (lastAutoColourIdx >= 0 && colours[lastAutoColourIdx]) {
                    var oldName = colours[lastAutoColourIdx].name;
                    var dup = colours.some(function (c, idx) {
                        return idx !== lastAutoColourIdx && c.name.toLowerCase() === sName.toLowerCase();
                    });
                    if (!dup) {
                        var keepImg = colours[lastAutoColourIdx].image || '';
                        colours[lastAutoColourIdx].name = sName;
                        colours[lastAutoColourIdx].hex = sHex;
                        var rows = document.querySelectorAll('#dtVariantRows tr[data-vrow]');
                        for (var ri = 0; ri < rows.length; ri++) {
                            if (
                                String(rows[ri].getAttribute('data-vcolour') || '').toLowerCase() ===
                                oldName.toLowerCase()
                            ) {
                                rows[ri].setAttribute('data-vcolour', sName);
                                rows[ri].setAttribute('data-vhex', sHex);
                                if (keepImg) rows[ri].setAttribute('data-vimage', keepImg);
                                var tdCol = rows[ri].children[1];
                                if (tdCol) tdCol.textContent = sName;
                            }
                        }
                        renderColourChips();
                        if (typeof window.dtRecalculateFullSetPreview === 'function')
                            window.dtRecalculateFullSetPreview();
                        toast('Switched colour to "' + sName + '" (' + sHex + ').', 'success');
                        return;
                    }
                }
                if (nameEl) nameEl.value = sName;
                return;
            }

            var preset = t.closest('[data-size-preset]');
            if (preset) {
                addSize(preset.getAttribute('data-size-preset'));
                return;
            }

            var dropC = t.closest('[data-drop-colour]');
            if (dropC) {
                var dropIdx = parseInt(dropC.getAttribute('data-drop-colour'), 10);
                colours.splice(dropIdx, 1);
                if (dropIdx === lastAutoColourIdx) lastAutoColourIdx = -1;
                else if (dropIdx < lastAutoColourIdx) lastAutoColourIdx--;
                renderColourChips();
                buildMatrix();
                return;
            }
            var dropS = t.closest('[data-drop-size]');
            if (dropS) {
                sizes.splice(parseInt(dropS.getAttribute('data-drop-size'), 10), 1);
                renderSizeChips();
                buildMatrix();
                return;
            }
            var drop = t.closest('[data-vdrop]');
            if (drop) {
                var row = drop.closest('tr[data-vrow]');
                if (row) {
                    row.remove();
                }
                refreshEmptyNote();
                return;
            }
            var up = t.closest('[data-vupload]');
            if (up) {
                var r2 = up.closest('tr[data-vrow]');
                var f = r2 ? r2.querySelector('[data-vfile]') : null;
                if (f) {
                    f.click();
                }
            }
        });

        document.addEventListener('input', function (e) {
            var t = e.target;
            if (!t || !t.hasAttribute || !t.hasAttribute('data-vfield')) {
                return;
            }
            if (t.getAttribute('data-vfield') === 'stock') {
                if (typeof window.dtRecalculateFullSetPreview === 'function') {
                    window.dtRecalculateFullSetPreview();
                }
            }
        });

        document.addEventListener('change', function (e) {
            var t = e.target;
            if (!t || !t.hasAttribute || !t.hasAttribute('data-vfile')) {
                return;
            }
            var row = t.closest('tr[data-vrow]');
            if (row && t.files && t.files[0]) {
                uploadRowPhoto(row, t.files[0]);
            }
            t.value = '';
        });

        if (Array.isArray(window.DT_VARIANT_SEED) && window.DT_VARIANT_SEED.length) {
            window.dtPrefillVariants(window.DT_VARIANT_SEED);
        } else {
            refreshEmptyNote();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', wire);
    } else {
        wire();
    }
})();

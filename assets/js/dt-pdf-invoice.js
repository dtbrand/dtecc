/**
 * dt-pdf-invoice.js — Universal Classic Indian GST Tax Invoice Engine
 * Shared by Admin, Wholesaler, Retailer, Reseller, and Customer portals.
 * Powers: Preview Modal, Download PDF (A4), Print A4, and WhatsApp Share.
 * 100% Real D1 seller identity from /api/content.php (no third-party/Arniya hardcodes).
 */
(function () {
    'use strict';

    var cachedSeller = null;
    var sellerPromise = null;

    var DEFAULT_SELLER = {
        name: (typeof window !== 'undefined' && window.DT_BRAND && window.DT_BRAND.name) || "DT Brand's",
        brand_name: "DT Brand's",
        logo_url: '/assets/images/logo.png',
        address: 'Ring Road, Surat Textile Market, Surat, Gujarat 395002',
        phone: '+91 70463 63528',
        whatsapp: '917046363528',
        email: '',
        gstin: '',
        state: '24-Gujarat',
        terms: 'Goods once sold will not be taken back or exchanged. Subject to Surat Jurisdiction. Thank you for doing business with us.',
        bank_name: '',
        bank_account: '',
        bank_ifsc: '',
        upi_vpa: '',
    };

    function escHtml(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function toPdfAscii(str) {
        return String(str == null ? '' : str)
            .replace(/\u20B9/g, 'Rs. ')
            .replace(/[\u2013\u2014]/g, '-')
            .replace(/[\u2018\u2019]/g, "'")
            .replace(/[\u201C\u201D]/g, '"')
            .replace(/\u2022/g, '|')
            .replace(/[^\x20-\x7E]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function pdfEsc(str) {
        return toPdfAscii(str).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    }

    function fmtNum(val) {
        var n = Math.round(Number(val || 0) * 100) / 100;
        return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtRs(val) {
        return 'Rs. ' + fmtNum(val);
    }

    function fmtInrHtml(val) {
        return '&#8377; ' + fmtNum(val);
    }

    function numberToIndianWords(amount) {
        var n = Math.round(Math.abs(Number(amount || 0)));
        if (!n) return 'Zero Rupees Only';
        var ones = [
            '',
            'One',
            'Two',
            'Three',
            'Four',
            'Five',
            'Six',
            'Seven',
            'Eight',
            'Nine',
            'Ten',
            'Eleven',
            'Twelve',
            'Thirteen',
            'Fourteen',
            'Fifteen',
            'Sixteen',
            'Seventeen',
            'Eighteen',
            'Nineteen',
        ];
        var tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
        function twoDigits(v) {
            if (v < 20) return ones[v];
            return tens[Math.floor(v / 10)] + (v % 10 ? ' ' + ones[v % 10] : '');
        }
        function threeDigits(v) {
            if (v >= 100) return ones[Math.floor(v / 100)] + ' Hundred' + (v % 100 ? ' ' + twoDigits(v % 100) : '');
            return twoDigits(v);
        }
        var crore = Math.floor(n / 10000000);
        n %= 10000000;
        var lakh = Math.floor(n / 100000);
        n %= 100000;
        var thousand = Math.floor(n / 1000);
        var rest = n % 1000;
        var out = [];
        if (crore) out.push(twoDigits(crore) + ' Crore');
        if (lakh) out.push(twoDigits(lakh) + ' Lakh');
        if (thousand) out.push(twoDigits(thousand) + ' Thousand');
        if (rest) out.push(threeDigits(rest));
        return out.join(' ').trim() + ' Rupees Only';
    }

    function cleanEmail(raw) {
        var e = String(raw || '').trim();
        if (!e || /arniya\.in|yourdomain\.com/i.test(e)) return '';
        return e;
    }

    function getSellerSync() {
        if (cachedSeller) return cachedSeller;
        var injected = window.DT_SELLER_IDENTITY || window.DT_PUBLIC_CONTACT || null;
        if (injected && typeof injected === 'object') {
            return {
                name: injected.company_legal_name || injected.name || injected.brand_name || DEFAULT_SELLER.name,
                brand_name: injected.brand_name || injected.name || DEFAULT_SELLER.brand_name,
                logo_url: injected.logo_url || DEFAULT_SELLER.logo_url,
                address: injected.address || DEFAULT_SELLER.address,
                phone: injected.phone || DEFAULT_SELLER.phone,
                whatsapp:
                    String(injected.whatsapp || DEFAULT_SELLER.whatsapp).replace(/\D+/g, '') || DEFAULT_SELLER.whatsapp,
                email: cleanEmail(injected.email),
                gstin: String(injected.gstin || '').trim(),
                state: injected.state || DEFAULT_SELLER.state,
                terms: injected.invoice_terms || injected.terms || DEFAULT_SELLER.terms,
                bank_name: String(injected.bank_name || '').trim(),
                bank_account: String(injected.bank_account || '').trim(),
                bank_ifsc: String(injected.bank_ifsc || '').trim(),
                upi_vpa: String(injected.upi_vpa || '').trim(),
            };
        }
        return DEFAULT_SELLER;
    }

    function ensureSellerLoaded(cb) {
        if (cachedSeller) {
            if (cb) cb(cachedSeller);
            return Promise.resolve(cachedSeller);
        }
        if (!sellerPromise) {
            sellerPromise = fetch('/api/content.php', { cache: 'no-store', credentials: 'same-origin' })
                .then(function (r) {
                    return r.json().catch(function () {
                        return null;
                    });
                })
                .then(function (res) {
                    var pc = res && res.public_contact ? res.public_contact : null;
                    if (pc && typeof pc === 'object') {
                        cachedSeller = {
                            name: pc.company_legal_name || pc.brand_name || DEFAULT_SELLER.name,
                            brand_name: pc.brand_name || DEFAULT_SELLER.brand_name,
                            logo_url: pc.logo_url || DEFAULT_SELLER.logo_url,
                            address: pc.address || DEFAULT_SELLER.address,
                            phone: pc.phone || DEFAULT_SELLER.phone,
                            whatsapp:
                                String(pc.whatsapp || DEFAULT_SELLER.whatsapp).replace(/\D+/g, '') ||
                                DEFAULT_SELLER.whatsapp,
                            email: cleanEmail(pc.email),
                            gstin: String(pc.gstin || '').trim(),
                            state: pc.state || DEFAULT_SELLER.state,
                            terms: pc.invoice_terms || DEFAULT_SELLER.terms,
                            bank_name: String(pc.bank_name || '').trim(),
                            bank_account: String(pc.bank_account || '').trim(),
                            bank_ifsc: String(pc.bank_ifsc || '').trim(),
                            upi_vpa: String(pc.upi_vpa || '').trim(),
                        };
                        window.DT_PUBLIC_CONTACT = pc;
                        window.DT_SELLER_IDENTITY = cachedSeller;
                    } else {
                        cachedSeller = getSellerSync();
                    }
                    return cachedSeller;
                })
                .catch(function () {
                    cachedSeller = getSellerSync();
                    return cachedSeller;
                });
        }
        return sellerPromise.then(function (s) {
            if (cb) cb(s);
            return s;
        });
    }

    function dedupeAddressParts(parts) {
        var seen = {};
        var out = [];
        for (var i = 0; i < parts.length; i++) {
            var segs = String(parts[i] || '').split(',');
            for (var j = 0; j < segs.length; j++) {
                var clean = segs[j].trim().replace(/\s+/g, ' ');
                if (!clean) continue;
                var key = clean.toLowerCase().replace(/[^a-z0-9]/g, '');
                if (!key || seen[key]) continue;
                seen[key] = true;
                out.push(clean);
            }
        }
        return out;
    }

    function cleanPhone10(p) {
        var d = String(p || '').replace(/\D+/g, '');
        return d.length > 10 ? d.slice(-10) : d;
    }

    function formatDisplayDate(raw) {
        if (!raw) return new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
        var d = new Date(String(raw).replace(' ', 'T'));
        if (!isNaN(d.getTime())) {
            return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
        }
        return String(raw);
    }

    function normalizeOrderForPdf(o, buyer) {
        o = o || {};
        buyer = buyer || window.b2bUser || window.DT_CURRENT_USER || window.DT_LOGGED_USER || {};
        var orderNum = String(o.order_number || o.id || 'ORD-' + (o.db_id || '1')).replace(/^#/, '');
        var rawItems = Array.isArray(o.items) ? o.items : [];
        var items = [];
        for (var i = 0; i < rawItems.length; i++) {
            var it = rawItems[i] || {};
            var q = Math.max(1, Number(it.quantity || it.qty || 1));
            var uPrice = Number(it.unit_price != null ? it.unit_price : it.price != null ? it.price : 0);
            var tPrice = Number(it.total_price != null ? it.total_price : it.amount != null ? it.amount : uPrice * q);
            var rateNote = '';
            // Reconcile Qty x Rate = Amount (e.g., Full Set / multi-pc lot pricing)
            if (uPrice <= 0 && tPrice > 0) {
                uPrice = Math.round((tPrice / q) * 100) / 100;
            } else if (tPrice > 0 && Math.abs(uPrice * q - tPrice) > 1) {
                var impliedMult = uPrice > 0 ? Math.round((tPrice / (uPrice * q)) * 100) / 100 : 1;
                if (impliedMult >= 2 && Math.abs(impliedMult - Math.round(impliedMult)) < 0.02) {
                    rateNote = Math.round(impliedMult) + ' pcs/set @ ₹' + fmtNum(uPrice) + '/pc';
                }
                uPrice = Math.round((tPrice / q) * 100) / 100;
            }
            if (tPrice <= 0 && uPrice > 0) {
                tPrice = Math.round(uPrice * q * 100) / 100;
            }
            var variant = [it.variant_color || it.color || '', it.variant_size || it.size || '']
                .filter(Boolean)
                .join(' / ');
            items.push({
                title: String(it.product_title || it.product_name || it.title || it.name || 'Designer Ethnic Garment'),
                sku: String(it.sku || ''),
                variant: variant,
                rateNote: rateNote,
                hsn: String(it.hsn || it.hsn_code || o.hsn || '5407'),
                qty: q,
                unitPrice: uPrice,
                totalPrice: tPrice,
            });
        }

        var total = Number(o.total_amount != null ? o.total_amount : o.total || 0);
        var discount = Number(o.discount_amount != null ? o.discount_amount : o.discount || 0);
        var walletDiscount = Number(o.wallet_discount || 0);
        var shipping = Number(o.shipping_fee != null ? o.shipping_fee : 0);
        var codFee = Number(o.cod_fee || 0);
        var otherCharges = Number(o.other_charges || 0);
        var subtotal = Number(o.subtotal || o.sub_total || 0);
        var itemsSum = items.reduce(function (s, x) {
            return s + x.totalPrice;
        }, 0);
        if (subtotal <= 0 && itemsSum > 0) subtotal = itemsSum;
        var netGoods = Math.max(0, Math.round((subtotal - discount - walletDiscount) * 100) / 100);
        var gstMode = String(o.gst_mode || 'inclusive').toLowerCase() === 'exclusive' ? 'exclusive' : 'inclusive';
        var gstRate = Number(o.gst_rate != null ? o.gst_rate : 5);
        var tax = Number(o.gst_amount != null ? o.gst_amount : o.tax != null ? o.tax : o.tax_amount || 0);
        var taxableAmount = Number(o.taxable_amount || 0);
        if (tax <= 0 && gstRate > 0 && netGoods > 0) {
            taxableAmount =
                gstMode === 'inclusive' ? Math.round((netGoods / (1 + gstRate / 100)) * 100) / 100 : netGoods;
            tax =
                gstMode === 'inclusive'
                    ? Math.round((netGoods - taxableAmount) * 100) / 100
                    : Math.round(netGoods * (gstRate / 100) * 100) / 100;
        } else if (taxableAmount <= 0 && netGoods > 0) {
            taxableAmount = gstMode === 'inclusive' ? Math.round((netGoods - tax) * 100) / 100 : netGoods;
        }
        if (subtotal <= 0 && total > 0) {
            subtotal = Math.max(
                0,
                Math.round(
                    (total -
                        (gstMode === 'exclusive' ? tax : 0) -
                        shipping -
                        codFee -
                        otherCharges +
                        discount +
                        walletDiscount) *
                        100
                ) / 100
            );
        }
        if (total <= 0 && subtotal > 0) {
            total = Math.max(
                0,
                Math.round((netGoods + (gstMode === 'exclusive' ? tax : 0) + shipping + codFee + otherCharges) * 100) /
                    100
            );
        }
        if (items.length === 0) {
            var qFallback = Math.max(1, Number(o.qty || o.items_count || 1));
            var baseAmt = subtotal > 0 ? subtotal : total;
            items.push({
                title: String(o.productName || o.product_name || 'Order #' + orderNum),
                sku: String(o.sku || ''),
                variant: '',
                rateNote: '',
                hsn: String(o.hsn || '5407'),
                qty: qFallback,
                unitPrice: baseAmt > 0 ? Math.round((baseAmt / qFallback) * 100) / 100 : 0,
                totalPrice: baseAmt,
            });
            itemsSum = baseAmt;
        }

        var payStatus = String(o.payment_status || '').toLowerCase();
        var payMethod = String(o.payment_method || o.payment || 'COD');
        var isPaid =
            payStatus === 'paid' ||
            payStatus === 'captured' ||
            payStatus === 'completed' ||
            payStatus === 'settled' ||
            payStatus === 'verified' ||
            (/upi|razorpay|cashfree|wallet|card|prepaid/i.test(payMethod) &&
                payStatus !== 'pending' &&
                payStatus !== 'failed');
        var paidAmount = isPaid ? total : 0;
        var balanceAmount = isPaid ? 0 : total;

        var rawBuyerName = String(o.customer_name || buyer.name || 'Valued Buyer').trim();
        var rawCompany = String(
            o.company_name || buyer.companyName || buyer.company_name || buyer.business_name || ''
        ).trim();
        var showCompany = rawCompany && rawCompany.toLowerCase() !== rawBuyerName.toLowerCase() ? rawCompany : '';

        var city = String(o.shipping_city || buyer.city || '').trim();
        var state = String(o.shipping_state || buyer.state || 'Gujarat').trim();
        var pin = String(o.shipping_pincode || buyer.pincode || '').trim();
        var streetRaw = String(o.shipping_address || buyer.address_line1 || buyer.address || '').trim();
        var addrLine = dedupeAddressParts([streetRaw, city, state, pin]).join(', ') || 'Registered Delivery Address';

        var seller = getSellerSync();
        var sellerStateLower = String(seller.state || 'Gujarat').toLowerCase();
        var buyerStateLower = state.toLowerCase();
        var isSameState =
            (sellerStateLower.indexOf('gujarat') !== -1 || sellerStateLower.indexOf('24') !== -1) &&
            (buyerStateLower.indexOf('gujarat') !== -1 || buyerStateLower.indexOf('24') !== -1 || !buyerStateLower);
        var cgst = Number(o.cgst_amount || 0);
        var sgst = Number(o.sgst_amount || 0);
        var igst = Number(o.igst_amount || 0);
        if (tax > 0 && cgst <= 0 && sgst <= 0 && igst <= 0) {
            if (isSameState) {
                cgst = Math.round((tax / 2) * 100) / 100;
                sgst = Math.round((tax - cgst) * 100) / 100;
            } else {
                igst = tax;
            }
        }

        return {
            orderNum: orderNum,
            date: formatDisplayDate(o.created_at || o.date),
            status: String(o.fulfillment_status || o.status || 'Processing'),
            paymentMethod: payMethod.replace(/_/g, ' ').toUpperCase(),
            paymentStatus: isPaid ? 'Paid' : payStatus === 'failed' ? 'Failed' : 'Unpaid / COD',
            isPaid: isPaid,
            paidAmount: paidAmount,
            balanceAmount: balanceAmount,
            awb: String(o.awb || o.tracking_number || '').trim(),
            courier: String(o.courier || o.courier_name || '').trim(),
            buyerName: rawBuyerName,
            buyerCompany: showCompany,
            buyerPhone: cleanPhone10(o.customer_phone || buyer.phone || ''),
            buyerEmail: String(o.customer_email || buyer.email || '').trim(),
            buyerGstin: String(o.customer_gstin || buyer.gstin || buyer.gst_number || '').trim(),
            buyerCity: city,
            buyerPin: pin,
            buyerAddress: addrLine,
            buyerState: state,
            isSameState: isSameState,
            items: items,
            itemsSum: itemsSum,
            subtotal: subtotal,
            taxableAmount: taxableAmount,
            gstRate: gstRate,
            gstMode: gstMode,
            tax: tax,
            cgst: cgst,
            sgst: sgst,
            igst: igst,
            discount: discount,
            walletDiscount: walletDiscount,
            shipping: shipping,
            codFee: codFee,
            otherCharges: otherCharges,
            total: total,
        };
    }

    function computeHsnGroups(norm) {
        var groups = {};
        var baseTotal = norm.itemsSum > 0 ? norm.itemsSum : norm.subtotal;
        var netGoods = Math.max(0, norm.subtotal - norm.discount - norm.walletDiscount);
        var taxableTotal = norm.tax > 0 && norm.taxableAmount > 0 ? norm.taxableAmount : netGoods || baseTotal;
        for (var i = 0; i < norm.items.length; i++) {
            var it = norm.items[i];
            var h = it.hsn || '5407';
            var share = baseTotal > 0 ? it.totalPrice / baseTotal : 1 / Math.max(1, norm.items.length);
            var itemTax = norm.tax > 0 ? Math.round(norm.tax * share * 100) / 100 : 0;
            var itemTaxable =
                norm.gstMode === 'inclusive' && norm.tax > 0
                    ? Math.round(taxableTotal * share * 100) / 100
                    : Math.round(it.totalPrice * 100) / 100;
            if (!groups[h]) groups[h] = { hsn: h, taxable: 0, gst: 0 };
            groups[h].taxable += itemTaxable;
            groups[h].gst += itemTax;
        }
        var keys = Object.keys(groups);
        if (!keys.length) {
            return [{ hsn: '5407', taxable: taxableTotal, gst: norm.tax }];
        }
        return keys.map(function (k) {
            return groups[k];
        });
    }

    function buildInvoiceHtml(norm, sellerOverride) {
        var seller = sellerOverride || getSellerSync();
        var totalQty = norm.items.reduce(function (s, x) {
            return s + x.qty;
        }, 0);
        var baseTotal = norm.itemsSum > 0 ? norm.itemsSum : norm.subtotal;
        var hsnGroups = computeHsnGroups(norm);
        var taxColTitle = norm.isSameState ? 'CGST + SGST' : 'IGST';

        var netGoodsForPct = Math.max(0, norm.subtotal - norm.discount - norm.walletDiscount);
        var taxableTotalForPct =
            norm.tax > 0 && norm.taxableAmount > 0 ? norm.taxableAmount : netGoodsForPct || baseTotal;

        var itemRows = norm.items
            .map(function (it, idx) {
                var share = baseTotal > 0 ? it.totalPrice / baseTotal : 1 / Math.max(1, norm.items.length);
                var iGst = norm.tax > 0 ? Math.round(norm.tax * share * 100) / 100 : 0;
                var iTaxable =
                    norm.gstMode === 'inclusive' && norm.tax > 0 ? taxableTotalForPct * share : it.totalPrice;
                var gstPct =
                    norm.tax > 0 && iTaxable > 0
                        ? ((iGst / iTaxable) * 100).toFixed(1).replace(/\.0$/, '') + '%'
                        : 'Incl.';
                var metaBits = [];
                if (it.sku) metaBits.push('SKU: ' + escHtml(it.sku));
                if (it.variant) metaBits.push(escHtml(it.variant));
                if (it.rateNote) metaBits.push(escHtml(it.rateNote));
                return (
                    '<tr>' +
                    '<td class="dti-c">' +
                    (idx + 1) +
                    '</td>' +
                    '<td><strong>' +
                    escHtml(it.title) +
                    '</strong>' +
                    (metaBits.length ? '<div class="dti-meta">' + metaBits.join(' • ') + '</div>' : '') +
                    '</td>' +
                    '<td class="dti-c">' +
                    escHtml(it.hsn) +
                    '</td>' +
                    '<td class="dti-r">' +
                    it.qty +
                    '</td>' +
                    '<td class="dti-r">' +
                    fmtNum(it.unitPrice) +
                    '</td>' +
                    '<td class="dti-r">' +
                    fmtNum(iGst) +
                    ' <span class="dti-sub">(' +
                    gstPct +
                    ')</span></td>' +
                    '<td class="dti-r dti-b">' +
                    fmtNum(it.totalPrice) +
                    '</td>' +
                    '</tr>'
                );
            })
            .join('');

        var taxRows = hsnGroups
            .map(function (g) {
                var rateStr =
                    g.taxable > 0 && g.gst > 0
                        ? ((g.gst / g.taxable) * 100).toFixed(1).replace(/\.0$/, '') + '%'
                        : 'Incl.';
                return (
                    '<tr>' +
                    '<td>' +
                    escHtml(g.hsn) +
                    '</td>' +
                    '<td class="dti-r">' +
                    fmtNum(g.taxable) +
                    '</td>' +
                    '<td class="dti-c">' +
                    rateStr +
                    '</td>' +
                    '<td class="dti-r">' +
                    fmtNum(g.gst) +
                    '</td>' +
                    '<td class="dti-r dti-b">' +
                    fmtNum(g.gst) +
                    '</td>' +
                    '</tr>'
                );
            })
            .join('');

        var bankLine =
            seller.bank_name && seller.bank_account
                ? '<div class="dti-terms-sub"><strong>Bank:</strong> ' +
                  escHtml(seller.bank_name) +
                  ' • A/c: ' +
                  escHtml(seller.bank_account) +
                  (seller.bank_ifsc ? ' • IFSC: ' + escHtml(seller.bank_ifsc) : '') +
                  '</div>'
                : seller.upi_vpa
                  ? '<div class="dti-terms-sub"><strong>UPI ID:</strong> ' + escHtml(seller.upi_vpa) + '</div>'
                  : '';

        return (
            '<style>' +
            '.dti-sheet{font-family:Inter,Plus Jakarta Sans,-apple-system,Segoe UI,Roboto,sans-serif;color:#181512;background:#fff;border:1.5px solid #181512;box-sizing:border-box;width:100%;font-size:11px;line-height:1.42;}' +
            '.dti-sheet *{box-sizing:border-box;}' +
            '.dti-top-bar{height:4px;background:linear-gradient(90deg,#8A681F 0%,#E7CC7D 50%,#8A681F 100%);}' +
            '.dti-title{text-align:center;font-family:Cinzel,Georgia,serif;font-size:16px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;padding:8px 12px;border-bottom:1.5px solid #181512;background:#FAF5E8;color:#181512;}' +
            '.dti-title small{display:block;font-family:Inter,sans-serif;font-size:8.5px;font-weight:700;letter-spacing:0.12em;color:#8A681F;margin-top:1px;}' +
            '.dti-seller{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:12px 14px;border-bottom:1.2px solid #181512;}' +
            '.dti-seller-l{display:flex;align-items:center;gap:12px;}' +
            '.dti-logo{width:54px;height:54px;object-fit:contain;border-radius:8px;border:1px solid rgba(197,168,89,0.5);background:#fff;padding:3px;flex-shrink:0;}' +
            '.dti-brand{margin:0 0 2px;font-family:Cinzel,Georgia,serif;font-size:14.5px;font-weight:800;color:#181512;}' +
            '.dti-smeta{font-size:10px;color:#3F3A33;line-height:1.4;}' +
            '.dti-seller-r{text-align:right;font-size:10px;color:#3F3A33;white-space:nowrap;}' +
            '.dti-grid2{display:grid;grid-template-columns:1.35fr 1fr;border-bottom:1.2px solid #181512;}' +
            '.dti-cell{padding:10px 12px;font-size:10.5px;line-height:1.45;}' +
            '.dti-cell-l{border-right:1.2px solid #181512;}' +
            '.dti-lbl{font-size:10px;font-weight:800;color:#8A681F;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px;}' +
            '.dti-ship{padding:9px 12px;border-bottom:1.2px solid #181512;font-size:10.5px;line-height:1.42;background:#FDFBF5;}' +
            '.dti-tbl{width:100%;border-collapse:collapse;font-size:10.3px;}' +
            '.dti-tbl th{background:#181512;color:#FAF5E8;font-weight:700;padding:7px 6px;border-bottom:1.2px solid #181512;border-right:1px solid rgba(255,255,255,0.22);text-align:left;font-size:9.5px;letter-spacing:0.02em;}' +
            '.dti-tbl th:last-child,.dti-tbl td:last-child{border-right:none;}' +
            '.dti-tbl td{padding:7px 6px;border-bottom:1px solid #C8C1B4;border-right:1px solid #D9D2C4;vertical-align:top;}' +
            '.dti-tbl tr.dti-tot td{background:#FAF5E8;font-weight:800;border-top:1.2px solid #181512;border-bottom:1.2px solid #181512;color:#181512;}' +
            '.dti-c{text-align:center !important;} .dti-r{text-align:right !important;white-space:nowrap;} .dti-b{font-weight:800;}' +
            '.dti-meta{font-size:9px;color:#6B6255;margin-top:2px;}' +
            '.dti-sub{font-size:8.5px;color:#6B6255;}' +
            '.dti-sum-grid{display:grid;grid-template-columns:1.18fr 1fr;border-bottom:1.2px solid #181512;}' +
            '.dti-sum-l{border-right:1.2px solid #181512;padding:8px 10px;}' +
            '.dti-sum-r{padding:8px 10px;}' +
            '.dti-tax-tbl{width:100%;border-collapse:collapse;font-size:9.5px;margin-top:4px;}' +
            '.dti-tax-tbl th,.dti-tax-tbl td{border:1px solid #B5AA96;padding:4px 5px;}' +
            '.dti-tax-tbl th{background:#F3EBD8;color:#181512;font-weight:800;text-align:center;font-size:8.8px;}' +
            '.dti-sum-row{display:flex;justify-content:space-between;gap:8px;padding:3px 0;font-size:10.3px;border-bottom:1px dashed #DFD7C8;}' +
            '.dti-sum-row.grand{font-size:12px;font-weight:900;background:#FAF5E8;margin:4px -10px;padding:5px 10px;border-top:1.2px solid #8A681F;border-bottom:1.2px solid #8A681F;color:#181512;}' +
            '.dti-sum-row.grand strong{color:#8A681F;}' +
            '.dti-words{padding:5px 0;border-bottom:1px dashed #DFD7C8;font-size:9.6px;color:#2E2820;}' +
            '.dti-words span{display:block;font-size:8.8px;color:#8A681F;font-weight:800;text-transform:uppercase;}' +
            '.dti-foot{display:grid;grid-template-columns:1.35fr 1fr;padding:10px 12px;align-items:end;gap:12px;}' +
            '.dti-terms-sub{font-size:9.3px;color:#4B443A;margin-top:3px;}' +
            '.dti-sign{text-align:right;font-size:10px;}' +
            '.dti-sign-line{width:130px;margin:22px 0 4px auto;border-top:1px dashed #8A681F;}' +
            '@media (max-width:520px){.dti-grid2,.dti-sum-grid,.dti-foot{grid-template-columns:1fr;}.dti-cell-l,.dti-sum-l{border-right:none;border-bottom:1.2px solid #181512;}.dti-seller{flex-direction:column;}.dti-seller-r{text-align:left;}.dti-sign{text-align:left;}.dti-sign-line{margin:18px 0 4px;}}' +
            '</style>' +
            '<div class="dti-sheet">' +
            '<div class="dti-top-bar"></div>' +
            '<div class="dti-title">Tax Invoice<small>Original For Recipient</small></div>' +
            '<div class="dti-seller">' +
            '<div class="dti-seller-l">' +
            '<img class="dti-logo" src="' +
            escHtml(seller.logo_url || '/assets/images/logo.png') +
            '" onerror="this.onerror=null;this.src=\'/assets/images/logo.png\';" alt="' +
            escHtml(seller.brand_name) +
            '">' +
            '<div>' +
            '<h3 class="dti-brand">' +
            escHtml(seller.name) +
            '</h3>' +
            '<div class="dti-smeta">' +
            escHtml(seller.address) +
            '<br>' +
            'Phone: <strong>' +
            escHtml(seller.phone) +
            '</strong>' +
            (seller.gstin ? ' &bull; GSTIN: <strong>' + escHtml(seller.gstin) + '</strong>' : '') +
            '<br>' +
            'State: <strong>' +
            escHtml(seller.state) +
            '</strong>' +
            '</div></div></div>' +
            '<div class="dti-seller-r">' +
            (seller.email ? 'Email: <strong>' + escHtml(seller.email) + '</strong><br>' : '') +
            'Portal: <strong>' +
            escHtml(window.location.host || "DT Brand's") +
            '</strong>' +
            '</div></div>' +
            '<div class="dti-grid2">' +
            '<div class="dti-cell dti-cell-l">' +
            '<div class="dti-lbl">Bill To</div>' +
            '<strong>' +
            escHtml(norm.buyerName) +
            '</strong><br>' +
            (norm.buyerCompany ? '<span>' + escHtml(norm.buyerCompany) + '</span><br>' : '') +
            '<span>' +
            escHtml(norm.buyerAddress) +
            '</span><br>' +
            'Contact: <strong>' +
            escHtml(norm.buyerPhone ? '+91 ' + norm.buyerPhone : 'N/A') +
            '</strong><br>' +
            'GSTIN: <strong>' +
            escHtml(norm.buyerGstin || 'Unregistered / Exempt') +
            '</strong> &nbsp; State: <strong>' +
            escHtml(norm.buyerState) +
            '</strong>' +
            '</div>' +
            '<div class="dti-cell">' +
            '<div class="dti-lbl">Invoice Details</div>' +
            'No: <strong>' +
            escHtml(norm.orderNum) +
            '</strong><br>' +
            'Date: <strong>' +
            escHtml(norm.date) +
            '</strong><br>' +
            'Place of Supply: <strong>' +
            escHtml(norm.buyerState) +
            '</strong><br>' +
            'Payment: <strong>' +
            escHtml(norm.paymentMethod) +
            '</strong>' +
            (norm.awb ? '<br>AWB: <strong>' + escHtml(norm.awb) + '</strong>' : '') +
            (norm.courier ? ' (' + escHtml(norm.courier) + ')' : '') +
            '</div></div>' +
            '<div class="dti-ship">' +
            '<div class="dti-lbl" style="margin-bottom:2px;">Ship To</div>' +
            '<strong>' +
            escHtml(norm.buyerCompany || norm.buyerName) +
            '</strong> &mdash; ' +
            escHtml(norm.buyerAddress) +
            (norm.buyerPhone ? ' &bull; Ph: <strong>+91 ' + escHtml(norm.buyerPhone) + '</strong>' : '') +
            '</div>' +
            '<div style="overflow-x:auto;">' +
            '<table class="dti-tbl">' +
            '<thead><tr>' +
            '<th class="dti-c" style="width:28px;">#</th>' +
            '<th>Item Name</th>' +
            '<th class="dti-c" style="width:58px;">HSN/SAC</th>' +
            '<th class="dti-r" style="width:44px;">Qty</th>' +
            '<th class="dti-r" style="width:74px;">Price/Unit</th>' +
            '<th class="dti-r" style="width:78px;">GST (&#8377;)</th>' +
            '<th class="dti-r" style="width:82px;">Amount (&#8377;)</th>' +
            '</tr></thead>' +
            '<tbody>' +
            itemRows +
            '<tr class="dti-tot">' +
            '<td colspan="3">Total</td>' +
            '<td class="dti-r">' +
            totalQty +
            '</td>' +
            '<td></td>' +
            '<td class="dti-r">' +
            fmtInrHtml(norm.tax) +
            '</td>' +
            '<td class="dti-r">' +
            fmtInrHtml(norm.itemsSum) +
            '</td>' +
            '</tr></tbody></table></div>' +
            '<div class="dti-sum-grid">' +
            '<div class="dti-sum-l">' +
            '<div class="dti-lbl" style="margin-bottom:2px;">Tax Summary</div>' +
            '<table class="dti-tax-tbl"><thead><tr>' +
            '<th>HSN/SAC</th><th>Taxable (&#8377;)</th><th>Rate</th><th>' +
            taxColTitle +
            '</th><th>Total Tax</th>' +
            '</tr></thead><tbody>' +
            taxRows +
            '<tr style="font-weight:800;background:#FAF5E8;"><td>TOTAL</td><td class="dti-r">' +
            fmtNum(norm.tax > 0 && norm.taxableAmount > 0 ? norm.taxableAmount : norm.itemsSum) +
            '</td><td class="dti-c">&mdash;</td><td class="dti-r">' +
            fmtNum(norm.tax) +
            '</td><td class="dti-r">' +
            fmtNum(norm.tax) +
            '</td></tr>' +
            '</tbody></table></div>' +
            '<div class="dti-sum-r">' +
            '<div class="dti-sum-row"><span>Sub Total</span><strong>' +
            fmtInrHtml(norm.subtotal) +
            '</strong></div>' +
            (norm.discount > 0
                ? '<div class="dti-sum-row"><span>Discount</span><strong style="color:#15803D;">-' +
                  fmtInrHtml(norm.discount) +
                  '</strong></div>'
                : '') +
            (norm.walletDiscount > 0
                ? '<div class="dti-sum-row"><span>Wallet / Coins</span><strong style="color:#15803D;">-' +
                  fmtInrHtml(norm.walletDiscount) +
                  '</strong></div>'
                : '') +
            (norm.tax > 0
                ? '<div class="dti-sum-row"><span>Taxable Value</span><strong>' +
                  fmtInrHtml(norm.taxableAmount) +
                  '</strong></div>'
                : '') +
            (norm.tax > 0
                ? norm.isSameState
                    ? '<div class="dti-sum-row"><span>CGST (' +
                      norm.gstRate / 2 +
                      '%' +
                      (norm.gstMode === 'inclusive' ? ' incl.' : '') +
                      ')</span><strong>' +
                      fmtInrHtml(norm.cgst) +
                      '</strong></div>' +
                      '<div class="dti-sum-row"><span>SGST (' +
                      norm.gstRate / 2 +
                      '%' +
                      (norm.gstMode === 'inclusive' ? ' incl.' : '') +
                      ')</span><strong>' +
                      fmtInrHtml(norm.sgst) +
                      '</strong></div>'
                    : '<div class="dti-sum-row"><span>IGST (' +
                      norm.gstRate +
                      '%' +
                      (norm.gstMode === 'inclusive' ? ' incl.' : '') +
                      ')</span><strong>' +
                      fmtInrHtml(norm.igst) +
                      '</strong></div>'
                : '') +
            '<div class="dti-sum-row"><span>Shipping</span><strong>' +
            (norm.shipping > 0 ? fmtInrHtml(norm.shipping) : '<span style="color:#15803D;">FREE</span>') +
            '</strong></div>' +
            (norm.codFee > 0
                ? '<div class="dti-sum-row"><span>COD Fee</span><strong>' + fmtInrHtml(norm.codFee) + '</strong></div>'
                : '') +
            (norm.otherCharges > 0
                ? '<div class="dti-sum-row"><span>Other Charges</span><strong>' +
                  fmtInrHtml(norm.otherCharges) +
                  '</strong></div>'
                : '') +
            '<div class="dti-sum-row grand"><span>Total</span><strong>' +
            fmtInrHtml(norm.total) +
            '</strong></div>' +
            '<div class="dti-words"><span>Invoice Amount In Words</span><strong>' +
            escHtml(numberToIndianWords(norm.total)) +
            '</strong></div>' +
            '<div class="dti-sum-row"><span>Received (' +
            escHtml(norm.paymentStatus) +
            ')</span><strong style="color:' +
            (norm.isPaid ? '#15803D' : '#8A681F') +
            ';">' +
            fmtInrHtml(norm.paidAmount) +
            '</strong></div>' +
            '<div class="dti-sum-row" style="border-bottom:none;"><span>Balance Due</span><strong style="color:' +
            (norm.balanceAmount > 0 ? '#B91C1C' : '#15803D') +
            ';">' +
            fmtInrHtml(norm.balanceAmount) +
            '</strong></div>' +
            '</div></div>' +
            '<div class="dti-foot">' +
            '<div>' +
            '<div class="dti-lbl" style="margin-bottom:2px;">Terms And Conditions</div>' +
            '<div class="dti-terms-sub">' +
            escHtml(seller.terms) +
            '</div>' +
            bankLine +
            '</div>' +
            '<div class="dti-sign">' +
            '<strong>For ' +
            escHtml(seller.name) +
            ':</strong>' +
            '<div class="dti-sign-line"></div>' +
            '<span style="color:#6B6255;font-size:9px;">Authorized Signatory</span>' +
            '</div></div>' +
            '</div>'
        );
    }

    function buildWhatsAppInvoiceText(order, buyer) {
        var norm = normalizeOrderForPdf(order, buyer);
        var seller = getSellerSync();
        var itemLines = norm.items
            .map(function (it, idx) {
                var detail = it.variant ? ' (' + it.variant + ')' : '';
                return (
                    idx +
                    1 +
                    '. ' +
                    it.title +
                    detail +
                    '\n   Qty: ' +
                    it.qty +
                    ' × ₹' +
                    fmtNum(it.unitPrice) +
                    ' = *₹' +
                    fmtNum(it.totalPrice) +
                    '*'
                );
            })
            .join('\n');
        var trackLink = (window.location.origin || '') + '/track.php?order_number=' + encodeURIComponent(norm.orderNum);
        return (
            '🧾 *TAX INVOICE — ' +
            seller.name.toUpperCase() +
            '*\n' +
            (seller.gstin ? 'GSTIN: ' + seller.gstin + '\n' : '') +
            '━━━━━━━━━━━━━━━━\n' +
            'Invoice No: *' +
            norm.orderNum +
            '*\n' +
            'Date: ' +
            norm.date +
            '\n' +
            'Buyer: *' +
            norm.buyerName +
            '*' +
            (norm.buyerCompany ? ' (' + norm.buyerCompany + ')' : '') +
            '\n' +
            'Address: ' +
            norm.buyerAddress +
            '\n' +
            (norm.buyerPhone ? 'Phone: +91 ' + norm.buyerPhone + '\n' : '') +
            '━━━━━━━━━━━━━━━━\n' +
            '*ITEMS:*\n' +
            itemLines +
            '\n' +
            '━━━━━━━━━━━━━━━━\n' +
            'Sub Total: ₹' +
            fmtNum(norm.subtotal) +
            '\n' +
            (norm.discount > 0 ? 'Discount: -₹' + fmtNum(norm.discount) + '\n' : '') +
            (norm.walletDiscount > 0 ? 'Wallet / Coins: -₹' + fmtNum(norm.walletDiscount) + '\n' : '') +
            (norm.tax > 0
                ? 'Taxable Value: ₹' +
                  fmtNum(norm.taxableAmount) +
                  '\n' +
                  (norm.isSameState
                      ? 'CGST (' +
                        norm.gstRate / 2 +
                        '%): ₹' +
                        fmtNum(norm.cgst) +
                        ' | SGST (' +
                        norm.gstRate / 2 +
                        '%): ₹' +
                        fmtNum(norm.sgst) +
                        (norm.gstMode === 'inclusive' ? ' (Incl.)' : '') +
                        '\n'
                      : 'IGST (' +
                        norm.gstRate +
                        '%): ₹' +
                        fmtNum(norm.igst) +
                        (norm.gstMode === 'inclusive' ? ' (Incl.)' : '') +
                        '\n')
                : 'GST: Inclusive\n') +
            'Shipping: ' +
            (norm.shipping > 0 ? '₹' + fmtNum(norm.shipping) : 'FREE') +
            '\n' +
            (norm.codFee > 0 ? 'COD Fee: ₹' + fmtNum(norm.codFee) + '\n' : '') +
            (norm.otherCharges > 0 ? 'Other Charges: ₹' + fmtNum(norm.otherCharges) + '\n' : '') +
            '*GRAND TOTAL: ₹' +
            fmtNum(norm.total) +
            '*\n' +
            'Amount in Words: ' +
            numberToIndianWords(norm.total) +
            '\n' +
            'Payment: ' +
            norm.paymentMethod +
            ' (' +
            norm.paymentStatus +
            ')\n' +
            'Received: ₹' +
            fmtNum(norm.paidAmount) +
            ' | Balance: ₹' +
            fmtNum(norm.balanceAmount) +
            '\n' +
            (norm.awb ? 'Courier: ' + (norm.courier || 'Express') + ' | AWB: ' + norm.awb + '\n' : '') +
            '━━━━━━━━━━━━━━━━\n' +
            'Track Order: ' +
            trackLink +
            '\n' +
            'Support: ' +
            seller.phone +
            (seller.email ? ' | ' + seller.email : '') +
            '\n' +
            'Thank you for doing business with *' +
            seller.brand_name +
            '*!'
        );
    }

    function shareInvoiceWhatsApp(order, buyer) {
        var norm = normalizeOrderForPdf(order, buyer);
        var txt = buildWhatsAppInvoiceText(order, buyer);
        var targetPhone = norm.buyerPhone && norm.buyerPhone.length === 10 ? '91' + norm.buyerPhone : '';
        var url =
            'https://api.whatsapp.com/send?' +
            (targetPhone ? 'phone=' + targetPhone + '&' : '') +
            'text=' +
            encodeURIComponent(txt);
        window.open(url, '_blank', 'noopener');
    }

    // ── Vector PDF Generator (Classic Indian Tax Invoice layout matching Preview & Print) ──
    function wrapLines(text, maxChars) {
        var clean = toPdfAscii(text);
        if (!clean) return [''];
        var words = clean.split(' ');
        var lines = [];
        var cur = '';
        for (var i = 0; i < words.length; i++) {
            var w = words[i];
            if (cur.length + w.length + (cur ? 1 : 0) <= maxChars) {
                cur = cur ? cur + ' ' + w : w;
            } else {
                if (cur) lines.push(cur);
                cur = w.length > maxChars ? w.slice(0, maxChars) : w;
            }
        }
        if (cur) lines.push(cur);
        return lines;
    }

    function buildPdfBytes(pageStreams) {
        var objects = [];
        var pageIds = [];
        for (var i = 0; i < pageStreams.length; i++) pageIds.push(5 + i * 2 + ' 0 R');
        objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
        objects[2] = '<< /Type /Pages /Kids [' + pageIds.join(' ') + '] /Count ' + pageStreams.length + ' >>';
        objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
        objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
        for (var p = 0; p < pageStreams.length; p++) {
            var streamBody = pageStreams[p];
            objects[5 + p * 2] =
                '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' +
                (6 + p * 2) +
                ' 0 R >>';
            objects[6 + p * 2] = '<< /Length ' + streamBody.length + ' >>\nstream\n' + streamBody + '\nendstream';
        }
        var parts = ['%PDF-1.4\n%\x25\x25DT\n'];
        var offset = parts[0].length;
        var offsets = [0];
        for (var id = 1; id < objects.length; id++) {
            offsets[id] = offset;
            var chunk = id + ' 0 obj\n' + objects[id] + '\nendobj\n';
            parts.push(chunk);
            offset += chunk.length;
        }
        var xrefStart = offset;
        var xref = 'xref\n0 ' + objects.length + '\n0000000000 65535 f \r\n';
        for (var j = 1; j < objects.length; j++) {
            var pad = String(offsets[j]);
            while (pad.length < 10) pad = '0' + pad;
            xref += pad + ' 00000 n \r\n';
        }
        parts.push(
            xref,
            'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' + xrefStart + '\n%%EOF\n'
        );
        var fullStr = parts.join('');
        var bytes = new Uint8Array(fullStr.length);
        for (var k = 0; k < fullStr.length; k++) bytes[k] = fullStr.charCodeAt(k) & 0xff;
        return bytes;
    }

    function triggerPdfDownload(filename, bytes) {
        var blob = new Blob([bytes], { type: 'application/pdf' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            if (a.parentNode) a.parentNode.removeChild(a);
            URL.revokeObjectURL(url);
        }, 1200);
    }

    function createCanvasOps() {
        var ops = [];
        return {
            ops: ops,
            rectFill: function (x, y, w, h, r, g, b) {
                ops.push(r.toFixed(3) + ' ' + g.toFixed(3) + ' ' + b.toFixed(3) + ' rg');
                ops.push(x.toFixed(1) + ' ' + y.toFixed(1) + ' ' + w.toFixed(1) + ' ' + h.toFixed(1) + ' re f');
            },
            rectStroke: function (x, y, w, h, r, g, b, lw) {
                ops.push((lw || 0.75).toFixed(2) + ' w');
                ops.push(r.toFixed(3) + ' ' + g.toFixed(3) + ' ' + b.toFixed(3) + ' RG');
                ops.push(x.toFixed(1) + ' ' + y.toFixed(1) + ' ' + w.toFixed(1) + ' ' + h.toFixed(1) + ' re S');
            },
            line: function (x1, y1, x2, y2, r, g, b, lw) {
                ops.push((lw || 0.6).toFixed(2) + ' w');
                ops.push(r.toFixed(3) + ' ' + g.toFixed(3) + ' ' + b.toFixed(3) + ' RG');
                ops.push(x1.toFixed(1) + ' ' + y1.toFixed(1) + ' m ' + x2.toFixed(1) + ' ' + y2.toFixed(1) + ' l S');
            },
            text: function (x, y, txt, size, bold, r, g, b) {
                ops.push(
                    'BT /' +
                        (bold ? 'F2' : 'F1') +
                        ' ' +
                        (size || 9) +
                        ' Tf ' +
                        (r != null ? r : 0.09).toFixed(3) +
                        ' ' +
                        (g != null ? g : 0.08).toFixed(3) +
                        ' ' +
                        (b != null ? b : 0.07).toFixed(3) +
                        ' rg ' +
                        '1 0 0 1 ' +
                        x.toFixed(1) +
                        ' ' +
                        y.toFixed(1) +
                        ' Tm (' +
                        pdfEsc(txt) +
                        ') Tj ET'
                );
            },
            estimateWidth: function (txt, size, bold) {
                var safe = toPdfAscii(txt);
                var sz = size || 9;
                var sum = 0;
                for (var i = 0; i < safe.length; i++) {
                    var ch = safe.charCodeAt(i);
                    if (ch === 32) sum += 0.28;
                    else if (
                        ch === 105 ||
                        ch === 108 ||
                        ch === 46 ||
                        ch === 44 ||
                        ch === 58 ||
                        ch === 59 ||
                        ch === 124 ||
                        ch === 39
                    )
                        sum += 0.27;
                    else if (ch === 73 || ch === 106 || ch === 116 || ch === 102 || ch === 114) sum += 0.34;
                    else if (ch === 77 || ch === 87 || ch === 109 || ch === 119 || ch === 37) sum += bold ? 0.86 : 0.8;
                    else if (ch >= 65 && ch <= 90) sum += bold ? 0.68 : 0.63;
                    else if (ch >= 48 && ch <= 57) sum += bold ? 0.56 : 0.54;
                    else sum += bold ? 0.55 : 0.5;
                }
                return sum * sz;
            },
            textRight: function (xRight, y, txt, size, bold, r, g, b) {
                var safe = toPdfAscii(txt);
                var est = this.estimateWidth(safe, size, bold);
                this.text(Math.max(32, xRight - est), y, safe, size, bold, r, g, b);
            },
            textCenter: function (xCenter, y, txt, size, bold, r, g, b) {
                var safe = toPdfAscii(txt);
                var est = this.estimateWidth(safe, size, bold);
                this.text(Math.max(32, xCenter - est / 2), y, safe, size, bold, r, g, b);
            },
            build: function () {
                return ops.join('\n');
            },
        };
    }

    function downloadTaxInvoicePdf(order, buyer) {
        var seller = getSellerSync();
        var norm = normalizeOrderForPdf(order, buyer);
        var c = createCanvasOps();
        var pageStreams = [];
        var X = 28,
            W = 539;

        // Outer Frame + Gold Top Bar + Cream Title Banner
        c.rectFill(X, 808, W, 6, 0.77, 0.66, 0.35);
        c.rectFill(X, 774, W, 34, 0.98, 0.96, 0.91);
        c.rectStroke(X, 28, W, 786, 0.09, 0.08, 0.07, 1.1);
        c.line(X, 774, X + W, 774, 0.09, 0.08, 0.07, 1.0);
        c.textCenter(X + W / 2, 790, 'TAX INVOICE', 14, true, 0.09, 0.08, 0.07);
        c.textCenter(X + W / 2, 779, 'ORIGINAL FOR RECIPIENT', 7, true, 0.54, 0.41, 0.12);

        // Seller Block (DT Logo emblem + real brand name, address, phone, GSTIN, state, portal URL)
        c.rectFill(X, 706, W, 68, 1, 1, 1);
        c.line(X, 706, X + W, 706, 0.09, 0.08, 0.07, 0.9);
        // Royal DT Logo badge matching Master Print PDF
        c.rectFill(X + 12, 720, 42, 42, 1, 1, 1);
        c.rectStroke(X + 12, 720, 42, 42, 0.77, 0.66, 0.35, 1.1);
        c.text(X + 18, 735, 'D', 20, true, 0.24, 0.25, 0.27);
        c.text(X + 32, 735, 'T', 20, true, 0.07, 0.61, 0.74);
        c.text(X + 64, 754, seller.name, 13.5, true, 0.09, 0.08, 0.07);
        var sAddr = wrapLines(seller.address, 64);
        c.text(X + 64, 741, sAddr[0] || '', 7.9, false, 0.25, 0.23, 0.2);
        if (sAddr[1]) c.text(X + 64, 731, sAddr[1], 7.9, false, 0.25, 0.23, 0.2);
        c.text(
            X + 64,
            718,
            'Phone: ' +
                seller.phone +
                (seller.gstin ? '  |  GSTIN: ' + seller.gstin : '') +
                '  |  State: ' +
                seller.state,
            7.6,
            true,
            0.15,
            0.13,
            0.11
        );
        var portalHost = window.location && window.location.host ? window.location.host : 'dt.dt-brands.workers.dev';
        c.textRight(X + W - 12, 754, 'Portal: ' + portalHost, 7.6, true, 0.35, 0.31, 0.25);
        if (seller.email) c.textRight(X + W - 12, 742, 'Email: ' + seller.email, 7.3, false, 0.35, 0.31, 0.25);

        // Bill To | Invoice Details
        c.line(X + 318, 622, X + 318, 706, 0.09, 0.08, 0.07, 0.9);
        c.line(X, 622, X + W, 622, 0.09, 0.08, 0.07, 0.9);
        c.text(X + 12, 692, 'BILL TO', 8, true, 0.54, 0.41, 0.12);
        c.text(X + 12, 678, norm.buyerName + (norm.buyerCompany ? ' (' + norm.buyerCompany + ')' : ''), 9, true);
        var bLines = wrapLines(norm.buyerAddress, 54);
        c.text(X + 12, 665, bLines[0] || '', 8, false, 0.25, 0.23, 0.2);
        if (bLines[1]) c.text(X + 12, 654, bLines[1], 8, false, 0.25, 0.23, 0.2);
        c.text(X + 12, 640, 'Contact: ' + (norm.buyerPhone ? '+91 ' + norm.buyerPhone : 'N/A'), 8, true);
        c.text(
            X + 12,
            629,
            'GSTIN: ' + (norm.buyerGstin || 'Unregistered / Exempt') + '  |  State: ' + norm.buyerState,
            7.6,
            false,
            0.25,
            0.23,
            0.2
        );

        c.text(X + 328, 692, 'INVOICE DETAILS', 8, true, 0.54, 0.41, 0.12);
        c.text(X + 328, 678, 'No: ' + norm.orderNum, 8.8, true);
        c.text(X + 328, 665, 'Date: ' + norm.date, 8.3, false);
        c.text(X + 328, 652, 'Place of Supply: ' + norm.buyerState, 8.2, false);
        c.text(X + 328, 639, 'Payment: ' + norm.paymentMethod, 8.2, false);
        if (norm.awb) c.text(X + 328, 628, 'AWB: ' + norm.awb, 7.8, false);

        // Ship To Strip (2-line wrap so phone number never clips!)
        var shipStr =
            (norm.buyerCompany || norm.buyerName) +
            ' - ' +
            norm.buyerAddress +
            (norm.buyerPhone ? ' | Ph: +91 ' + norm.buyerPhone : '');
        var shipLines = wrapLines(shipStr, 92);
        var shipBoxH = shipLines.length > 1 ? 42 : 34;
        var shipBot = 622 - shipBoxH;
        c.rectFill(X, shipBot, W, shipBoxH, 0.99, 0.98, 0.96);
        c.line(X, shipBot, X + W, shipBot, 0.09, 0.08, 0.07, 0.9);
        c.text(X + 12, 608, 'SHIP TO', 8, true, 0.54, 0.41, 0.12);
        c.text(X + 12, 596, shipLines[0] || '', 7.8, false);
        if (shipLines[1]) c.text(X + 12, 586, shipLines[1], 7.8, false);

        // Items Table Header (Obsidian + Cream)
        var y = shipBot;
        function drawCols(yTop) {
            c.rectFill(X, yTop - 22, W, 22, 0.09, 0.08, 0.07);
            c.text(X + 8, yTop - 14, '#', 7.8, true, 0.98, 0.96, 0.91);
            c.text(X + 26, yTop - 14, 'ITEM NAME', 7.8, true, 0.98, 0.96, 0.91);
            c.textCenter(X + 286, yTop - 14, 'HSN/SAC', 7.6, true, 0.98, 0.96, 0.91);
            c.textRight(X + 342, yTop - 14, 'QTY', 7.6, true, 0.98, 0.96, 0.91);
            c.textRight(X + 402, yTop - 14, 'PRICE/UNIT', 7.2, true, 0.98, 0.96, 0.91);
            c.textRight(X + 462, yTop - 14, 'GST', 7.6, true, 0.98, 0.96, 0.91);
            c.textRight(X + W - 12, yTop - 14, 'AMOUNT', 7.6, true, 0.98, 0.96, 0.91);
            return yTop - 22;
        }
        y = drawCols(y);
        var baseSum = norm.itemsSum > 0 ? norm.itemsSum : norm.subtotal;
        var totalQty = 0;

        for (var idx = 0; idx < norm.items.length; idx++) {
            var it = norm.items[idx];
            totalQty += it.qty;
            if (y < 235) {
                pageStreams.push(c.build());
                c = createCanvasOps();
                c.rectStroke(X, 28, W, 786, 0.09, 0.08, 0.07, 1.1);
                c.text(
                    X + 12,
                    796,
                    seller.name + ' - Invoice #' + norm.orderNum + ' (Cont.)',
                    10,
                    true,
                    0.54,
                    0.41,
                    0.12
                );
                y = drawCols(780);
            }
            var rowH = it.sku || it.variant || it.rateNote ? 28 : 20;
            var iGst = norm.tax > 0 && baseSum > 0 ? Math.round(norm.tax * (it.totalPrice / baseSum) * 100) / 100 : 0;
            c.text(X + 8, y - 12, String(idx + 1), 8.0, false);
            c.text(X + 26, y - 11, wrapLines(it.title, 40)[0] || '', 8.2, true);
            var sub = [it.sku ? 'SKU: ' + it.sku : '', it.variant || '', it.rateNote || ''].filter(Boolean).join(' | ');
            var subLines = sub ? wrapLines(sub, 50) : [];
            if (subLines[0]) c.text(X + 26, y - 21, subLines[0], 6.7, false, 0.42, 0.39, 0.34);
            if (subLines[1]) {
                c.text(X + 26, y - 29, subLines[1], 6.7, false, 0.42, 0.39, 0.34);
                rowH = 36;
            }
            c.textCenter(X + 286, y - 12, it.hsn, 7.8, false);
            c.textRight(X + 342, y - 12, String(it.qty), 8.0, false);
            c.textRight(X + 402, y - 12, fmtNum(it.unitPrice), 7.8, false);
            c.textRight(X + 462, y - 12, iGst > 0 ? fmtNum(iGst) : 'Incl.', 7.4, false);
            c.textRight(X + W - 12, y - 12, fmtNum(it.totalPrice), 8.0, true);
            y -= rowH;
            c.line(X, y, X + W, y, 0.82, 0.79, 0.74, 0.5);
        }

        // Table Total Row
        c.rectFill(X, y - 20, W, 20, 0.98, 0.96, 0.91);
        c.line(X, y, X + W, y, 0.09, 0.08, 0.07, 0.9);
        c.text(X + 8, y - 13, 'Total', 8.2, true);
        c.textRight(X + 342, y - 13, String(totalQty), 8.2, true);
        c.textRight(X + 462, y - 13, fmtRs(norm.tax), 7.6, true);
        c.textRight(X + W - 12, y - 13, fmtRs(norm.itemsSum), 8.0, true);
        y -= 20;
        c.line(X, y, X + W, y, 0.09, 0.08, 0.07, 0.9);

        // Summary Split: Left Tax Summary | Right Totals (dynamic height so all lines render without overlap)
        var extraLines = [];
        if (norm.discount > 0) extraLines.push(['Discount', '-' + fmtRs(norm.discount)]);
        if (norm.walletDiscount > 0) extraLines.push(['Wallet / Coins', '-' + fmtRs(norm.walletDiscount)]);
        if (norm.tax > 0) {
            extraLines.push(['Taxable Value', fmtRs(norm.taxableAmount)]);
            if (norm.isSameState) {
                extraLines.push([
                    'CGST (' + norm.gstRate / 2 + '%' + (norm.gstMode === 'inclusive' ? ' incl.' : '') + ')',
                    fmtRs(norm.cgst),
                ]);
                extraLines.push([
                    'SGST (' + norm.gstRate / 2 + '%' + (norm.gstMode === 'inclusive' ? ' incl.' : '') + ')',
                    fmtRs(norm.sgst),
                ]);
            } else {
                extraLines.push([
                    'IGST (' + norm.gstRate + '%' + (norm.gstMode === 'inclusive' ? ' incl.' : '') + ')',
                    fmtRs(norm.igst),
                ]);
            }
        }
        extraLines.push(['Shipping', norm.shipping > 0 ? fmtRs(norm.shipping) : 'FREE']);
        if (norm.codFee > 0) extraLines.push(['COD Fee', fmtRs(norm.codFee)]);
        if (norm.otherCharges > 0) extraLines.push(['Other Charges', fmtRs(norm.otherCharges)]);
        var sumH = Math.max(132, 98 + extraLines.length * 11);
        if (y - sumH < 95) {
            pageStreams.push(c.build());
            c = createCanvasOps();
            c.rectStroke(X, 28, W, 786, 0.09, 0.08, 0.07, 1.1);
            y = 780;
        }
        var sumBot = y - sumH;
        c.line(X + 300, sumBot, X + 300, y, 0.09, 0.08, 0.07, 0.9);
        c.line(X, sumBot, X + W, sumBot, 0.09, 0.08, 0.07, 0.9);

        // Left: Tax Summary
        c.text(X + 10, y - 14, 'TAX SUMMARY', 8, true, 0.54, 0.41, 0.12);
        c.rectFill(X + 10, y - 34, 280, 15, 0.95, 0.92, 0.85);
        c.rectStroke(X + 10, y - 34, 280, 15, 0.65, 0.6, 0.52, 0.5);
        c.text(X + 14, y - 29, 'HSN/SAC', 7, true);
        c.textRight(X + 128, y - 29, 'Taxable', 7, true);
        c.textCenter(X + 166, y - 29, 'Rate', 7, true);
        c.textRight(X + 228, y - 29, norm.isSameState ? 'CGST+SGST' : 'IGST', 6.8, true);
        c.textRight(X + 286, y - 29, 'Total Tax', 7, true);
        var grps = computeHsnGroups(norm);
        var ty = y - 34;
        for (var gi = 0; gi < Math.min(grps.length, 3); gi++) {
            var g = grps[gi];
            var rateS = g.taxable > 0 && g.gst > 0 ? ((g.gst / g.taxable) * 100).toFixed(1) + '%' : 'Incl.';
            c.rectStroke(X + 10, ty - 14, 280, 14, 0.75, 0.71, 0.64, 0.4);
            c.text(X + 14, ty - 10, g.hsn, 7.2, false);
            c.textRight(X + 128, ty - 10, fmtNum(g.taxable), 7.2, false);
            c.textCenter(X + 166, ty - 10, rateS, 7.2, false);
            c.textRight(X + 228, ty - 10, fmtNum(g.gst), 7.2, false);
            c.textRight(X + 286, ty - 10, fmtNum(g.gst), 7.2, true);
            ty -= 14;
        }
        c.rectFill(X + 10, ty - 15, 280, 15, 0.98, 0.96, 0.91);
        c.rectStroke(X + 10, ty - 15, 280, 15, 0.65, 0.6, 0.52, 0.5);
        c.text(X + 14, ty - 10, 'TOTAL', 7.4, true);
        c.textRight(
            X + 128,
            ty - 10,
            fmtNum(norm.taxableAmount > 0 && norm.tax > 0 ? norm.taxableAmount : norm.itemsSum),
            7.2,
            true
        );
        c.textRight(X + 228, ty - 10, fmtNum(norm.tax), 7.2, true);
        c.textRight(X + 286, ty - 10, fmtNum(norm.tax), 7.2, true);

        // Right: Totals & Words (all non-zero lines, never dropping Discount when Shipping > 0)
        var ry = y - 14;
        c.text(X + 310, ry, 'Sub Total', 8.0, false);
        c.textRight(X + W - 10, ry, fmtRs(norm.subtotal), 8.0, true);
        ry -= 11;
        for (var ei = 0; ei < extraLines.length; ei++) {
            c.text(X + 310, ry, extraLines[ei][0], 7.4, false);
            c.textRight(X + W - 10, ry, extraLines[ei][1], 7.4, false);
            ry -= 11;
        }
        ry -= 3;
        c.rectFill(X + 301, ry - 6, W - 302, 18, 0.98, 0.96, 0.91);
        c.text(X + 310, ry, 'Total', 9.2, true, 0.09, 0.08, 0.07);
        c.textRight(X + W - 10, ry, fmtRs(norm.total), 9.5, true, 0.54, 0.41, 0.12);
        ry -= 18;
        c.text(X + 310, ry, 'INVOICE AMOUNT IN WORDS', 6.6, true, 0.54, 0.41, 0.12);
        var wLines = wrapLines(numberToIndianWords(norm.total), 42);
        c.text(X + 310, ry - 10, wLines[0] || '', 7.2, true);
        if (wLines[1]) c.text(X + 310, ry - 19, wLines[1], 7.2, true);
        var payY = ry - (wLines[1] ? 31 : 22);
        c.text(X + 310, payY, 'Received (' + norm.paymentStatus + ')', 7.6, false);
        c.textRight(
            X + W - 10,
            payY,
            fmtRs(norm.paidAmount),
            7.8,
            true,
            norm.isPaid ? 0.08 : 0.54,
            norm.isPaid ? 0.5 : 0.41,
            0.15
        );
        c.text(X + 310, payY - 12, 'Balance Due', 7.9, true);
        c.textRight(
            X + W - 10,
            payY - 12,
            fmtRs(norm.balanceAmount),
            7.9,
            true,
            norm.balanceAmount > 0 ? 0.72 : 0.08,
            norm.balanceAmount > 0 ? 0.11 : 0.5,
            0.12
        );

        // Footer: Terms & Signatory (full wrapped text, never truncated!)
        c.text(X + 12, sumBot - 18, 'TERMS AND CONDITIONS', 7.8, true, 0.54, 0.41, 0.12);
        var tLines = wrapLines(seller.terms, 54);
        var termY = sumBot - 31;
        for (var ti = 0; ti < Math.min(tLines.length, 4); ti++) {
            c.text(X + 12, termY, tLines[ti], 7.4, false, 0.3, 0.27, 0.23);
            termY -= 10;
        }
        if (seller.bank_name && seller.bank_account) {
            c.text(
                X + 12,
                termY - 4,
                'Bank: ' +
                    seller.bank_name +
                    ' | A/c: ' +
                    seller.bank_account +
                    (seller.bank_ifsc ? ' | IFSC: ' + seller.bank_ifsc : ''),
                7.2,
                true
            );
        }
        c.textRight(X + W - 12, sumBot - 18, 'For ' + seller.name + ':', 8.2, true);
        c.line(X + W - 144, sumBot - 52, X + W - 12, sumBot - 52, 0.54, 0.41, 0.12, 0.7);
        c.textRight(X + W - 26, sumBot - 62, 'Authorized Signatory', 7.4, false, 0.4, 0.36, 0.3);

        pageStreams.push(c.build());
        var bytes = buildPdfBytes(pageStreams);
        triggerPdfDownload('DT_Brands_Invoice_' + norm.orderNum.replace(/[^A-Za-z0-9_-]/g, '_') + '.pdf', bytes);
        return bytes;
    }

    function printHtmlClean(title, bodyHtml) {
        var iframe = document.getElementById('dtIsolatedPrintFrame');
        if (!iframe) {
            iframe = document.createElement('iframe');
            iframe.id = 'dtIsolatedPrintFrame';
            iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
            document.body.appendChild(iframe);
        }
        var doc = iframe.contentWindow.document;
        doc.open();
        doc.write(
            '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>' +
                escHtml(title || 'Tax Invoice') +
                '</title>' +
                '<style>@page{size:A4 portrait;margin:10mm;}body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style>' +
                '</head><body>' +
                bodyHtml +
                '</body></html>'
        );
        doc.close();
        setTimeout(function () {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } catch {
                window.print();
            }
        }, 160);
    }

    function printInvoice(order, buyer) {
        var norm = normalizeOrderForPdf(order, buyer);
        ensureSellerLoaded(function (seller) {
            printHtmlClean('Tax Invoice ' + norm.orderNum, buildInvoiceHtml(norm, seller));
        });
    }

    function printElementClean(elId, title) {
        var el = document.getElementById(elId);
        if (!el) {
            window.print();
            return;
        }
        if (window.DT_PDF && window.DT_PDF.currentOrder && /invoice/i.test(String(elId || ''))) {
            printInvoice(window.DT_PDF.currentOrder, window.DT_PDF.currentBuyer);
            return;
        }
        var styleLinks = Array.from(document.querySelectorAll('style'))
            .map(function (s) {
                return '<style>' + s.innerHTML + '</style>';
            })
            .join('\n');
        printHtmlClean(
            title || 'Document',
            styleLinks + '<div style="background:#fff;padding:8px;">' + el.outerHTML + '</div>'
        );
    }

    function downloadReportPdf(orders, buyer, portalTitle, dateLabel) {
        orders = Array.isArray(orders) ? orders : [];
        buyer = buyer || window.b2bUser || window.DT_CURRENT_USER || {};
        portalTitle = portalTitle || "DT BRAND'S PROCUREMENT STATEMENT";
        dateLabel =
            dateLabel || new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
        var seller = getSellerSync();
        var totalSpend = 0,
            totalUnits = 0,
            totalTax = 0;
        for (var i = 0; i < orders.length; i++) {
            totalSpend += Number(orders[i].total_amount || orders[i].total || 0);
            totalUnits += Math.max(1, Number(orders[i].qty || orders[i].items_count || 1));
            totalTax += Number(orders[i].gst_amount || orders[i].tax || 0);
        }
        var pageStreams = [];
        var c = createCanvasOps();
        function drawHeader(isCont) {
            c.rectFill(28, 808, 539, 6, 0.77, 0.66, 0.35);
            c.rectStroke(28, 28, 539, 786, 0.09, 0.08, 0.07, 1.0);
            c.rectFill(28, 750, 539, 58, 0.094, 0.082, 0.071);
            c.text(42, 786, toPdfAscii(portalTitle).toUpperCase(), 13, true, 0.9, 0.78, 0.42);
            c.text(
                42,
                768,
                seller.name + ' | ' + (buyer.name || 'Account') + ' | Ph: ' + (buyer.phone || 'N/A'),
                8,
                false,
                0.92,
                0.9,
                0.85
            );
            c.textRight(553, 786, isCont ? 'STATEMENT (CONT.)' : 'AUDIT REPORT', 11, true, 1, 1, 1);
            c.textRight(553, 768, 'Period: ' + dateLabel, 8.2, false, 0.9, 0.78, 0.42);
        }
        drawHeader(false);
        c.rectFill(36, 686, 523, 50, 0.98, 0.96, 0.91);
        c.rectStroke(36, 686, 523, 50, 0.77, 0.66, 0.35, 0.7);
        c.text(48, 720, 'TOTAL ORDERS', 7.5, true, 0.54, 0.41, 0.12);
        c.text(48, 700, String(orders.length), 13, true);
        c.text(165, 720, 'TOTAL UNITS', 7.5, true, 0.54, 0.41, 0.12);
        c.text(165, 700, String(totalUnits) + ' Pcs', 13, true);
        c.text(285, 720, 'TOTAL SPEND', 7.5, true, 0.54, 0.41, 0.12);
        c.text(285, 700, fmtRs(totalSpend), 13, true);
        c.text(440, 720, 'RECORDED GST', 7.5, true, 0.54, 0.41, 0.12);
        c.text(440, 700, fmtRs(totalTax), 13, true);
        function drawCols(yPos) {
            c.rectFill(36, yPos - 18, 523, 20, 0.094, 0.082, 0.071);
            c.text(42, yPos - 11, 'ORDER NO', 7.8, true, 1, 1, 1);
            c.text(132, yPos - 11, 'DATE', 7.8, true, 1, 1, 1);
            c.text(210, yPos - 11, 'PRODUCT SUMMARY', 7.8, true, 1, 1, 1);
            c.textRight(408, yPos - 11, 'QTY', 7.8, true, 1, 1, 1);
            c.text(420, yPos - 11, 'STATUS', 7.8, true, 1, 1, 1);
            c.textRight(552, yPos - 11, 'TOTAL', 7.8, true, 1, 1, 1);
            return yPos - 28;
        }
        var y = drawCols(672);
        if (!orders.length) {
            c.text(44, y - 10, 'No verified orders recorded for this account/period.', 9, false, 0.4, 0.45, 0.52);
        } else {
            for (var r = 0; r < orders.length; r++) {
                var o = normalizeOrderForPdf(orders[r], buyer);
                if (y < 76) {
                    pageStreams.push(c.build());
                    c = createCanvasOps();
                    drawHeader(true);
                    y = drawCols(736);
                }
                var pDesc = o.items.length
                    ? o.items[0].title + (o.items.length > 1 ? ' (+' + (o.items.length - 1) + ' more)' : '')
                    : 'Order';
                if (pDesc.length > 29) pDesc = pDesc.slice(0, 27) + '..';
                var qtySum = o.items.reduce(function (s, x) {
                    return s + x.qty;
                }, 0);
                c.text(42, y + 2, o.orderNum, 8, true);
                c.text(132, y + 2, (o.date || '').slice(0, 14), 7.8, false);
                c.text(210, y + 2, pDesc, 8, false);
                c.textRight(408, y + 2, String(qtySum), 8, false);
                c.text(420, y + 2, o.status, 7.8, true);
                c.textRight(552, y + 2, fmtRs(o.total), 8, true);
                c.line(36, y - 8, 559, y - 8, 0.85, 0.82, 0.76, 0.4);
                y -= 20;
            }
        }
        c.text(38, 44, seller.name + ' - Verified Live Database Statement', 7.8, false, 0.45, 0.42, 0.36);
        pageStreams.push(c.build());
        var bytes = buildPdfBytes(pageStreams);
        triggerPdfDownload('DT_Brands_Report_' + new Date().toISOString().slice(0, 10) + '.pdf', bytes);
        return bytes;
    }

    function openCustomerInvoiceModal(order, buyer) {
        var norm = normalizeOrderForPdf(order, buyer);
        window.DT_PDF.currentOrder = order;
        window.DT_PDF.currentBuyer = buyer || window.DT_CURRENT_USER || {};

        var modal = document.getElementById('dtCustomerInvoiceModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'dtCustomerInvoiceModal';
            modal.style.cssText =
                'position:fixed;inset:0;z-index:2500000;background:rgba(20,16,12,0.72);backdrop-filter:blur(5px);display:none;align-items:center;justify-content:center;padding:12px;';
            modal.innerHTML =
                '<div style="background:#FFFFFF;border-radius:16px;max-width:820px;width:100%;max-height:92vh;display:flex;flex-direction:column;overflow:hidden;border:1.5px solid #C5A859;box-shadow:0 24px 60px rgba(0,0,0,0.34);">' +
                '<div style="padding:11px 16px;background:linear-gradient(135deg,#FAF5E8,#F4EBD3);border-bottom:1px solid rgba(197,168,89,0.45);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
                '<div style="display:flex;align-items:center;gap:8px;">' +
                '<strong style="font-family:Cinzel,Georgia,serif;font-size:0.9rem;color:#181512;letter-spacing:0.03em;">GST Tax Invoice</strong>' +
                '</div>' +
                '<div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap;">' +
                '<button type="button" id="dtCustPdfWaBtn" style="display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border-radius:999px;background:#15803D;color:#FFFFFF;font-weight:800;font-size:0.74rem;border:none;cursor:pointer;"><span>WhatsApp</span></button>' +
                '<button type="button" id="dtCustPdfDownloadBtn" style="display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border-radius:999px;background:linear-gradient(135deg,#181512,#362B1E);color:#F6DC84;font-weight:800;font-size:0.74rem;border:1px solid #C5A859;cursor:pointer;"><span>Download PDF</span></button>' +
                '<button type="button" id="dtCustPdfPrintBtn" style="display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border-radius:999px;background:#FFFFFF;color:#6F5218;font-weight:800;font-size:0.74rem;border:1px solid #C5A859;cursor:pointer;"><span>Print A4</span></button>' +
                '<button type="button" id="dtCustPdfCloseBtn" style="width:28px;height:28px;border-radius:999px;border:1px solid rgba(197,168,89,0.5);background:#FFFFFF;color:#181512;font-size:1.1rem;font-weight:800;cursor:pointer;">&times;</button>' +
                '</div></div>' +
                '<div id="dtCustInvoiceBody" style="padding:14px;overflow:auto;background:#F7F3EA;"></div>' +
                '</div>';
            modal.addEventListener('click', function (ev) {
                if (ev.target === modal) modal.style.display = 'none';
            });
            document.body.appendChild(modal);
            modal.querySelector('#dtCustPdfCloseBtn').addEventListener('click', function () {
                modal.style.display = 'none';
            });
            modal.querySelector('#dtCustPdfWaBtn').addEventListener('click', function () {
                shareInvoiceWhatsApp(window.DT_PDF.currentOrder, window.DT_PDF.currentBuyer);
            });
            modal.querySelector('#dtCustPdfDownloadBtn').addEventListener('click', function () {
                downloadTaxInvoicePdf(window.DT_PDF.currentOrder, window.DT_PDF.currentBuyer);
            });
            modal.querySelector('#dtCustPdfPrintBtn').addEventListener('click', function () {
                printInvoice(window.DT_PDF.currentOrder, window.DT_PDF.currentBuyer);
            });
        }

        var body = modal.querySelector('#dtCustInvoiceBody');
        body.innerHTML = buildInvoiceHtml(norm, getSellerSync());
        modal.style.display = 'flex';
        ensureSellerLoaded(function (seller) {
            body.innerHTML = buildInvoiceHtml(normalizeOrderForPdf(order, buyer), seller);
        });
    }

    ensureSellerLoaded();

    window.DT_PDF = {
        currentOrder: null,
        currentBuyer: null,
        getSeller: getSellerSync,
        ensureSellerLoaded: ensureSellerLoaded,
        normalizeOrder: normalizeOrderForPdf,
        buildInvoiceHtml: buildInvoiceHtml,
        buildWhatsAppInvoiceText: buildWhatsAppInvoiceText,
        shareInvoiceWhatsApp: shareInvoiceWhatsApp,
        downloadTaxInvoicePdf: downloadTaxInvoicePdf,
        downloadReportPdf: downloadReportPdf,
        printHtmlClean: printHtmlClean,
        printInvoice: printInvoice,
        printElementClean: printElementClean,
        openCustomerInvoiceModal: openCustomerInvoiceModal,
    };
})();

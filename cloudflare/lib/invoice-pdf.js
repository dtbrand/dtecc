/**
 * Pure zero-dependency PDF-1.4 Tax Invoice generator (GST / HSN / Indian Words).
 * Extracted from phase2-handlers.js so both WhatsApp CRM & Admin Reports reuse one module.
 */
export function pdfEscapeText(str) {
    return String(str || '')
        .replace(/₹/g, 'Rs. ')
        .replace(/[^\x20-\x7E]/g, ' ')
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)')
        .replace(/\s+/g, ' ')
        .trim();
}

export function pdfNumberToIndianWords(num) {
    let n = Math.round(Number(num || 0));
    if (!n || n <= 0) return 'Zero Rupees Only';
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const twoD = (v) => (v < 20 ? ones[v] : tens[Math.floor(v / 10)] + (v % 10 ? ' ' + ones[v % 10] : ''));
    const threeD = (v) => (v >= 100 ? ones[Math.floor(v / 100)] + ' Hundred' + (v % 100 ? ' ' + twoD(v % 100) : '') : twoD(v));
    const crore = Math.floor(n / 10000000); n %= 10000000;
    const lakh = Math.floor(n / 100000); n %= 100000;
    const thousand = Math.floor(n / 1000);
    const rest = n % 1000;
    const out = [];
    if (crore) out.push(twoD(crore) + ' Crore');
    if (lakh) out.push(twoD(lakh) + ' Lakh');
    if (thousand) out.push(twoD(thousand) + ' Thousand');
    if (rest) out.push(threeD(rest));
    return out.join(' ').trim() + ' Rupees Only';
}

export function pdfWrap(str, maxChars) {
    const clean = String(str || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const words = clean.split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
        if ((cur ? cur.length + 1 : 0) + w.length <= maxChars) {
            cur = cur ? cur + ' ' + w : w;
        } else {
            if (cur) lines.push(cur);
            cur = w;
        }
    }
    if (cur) lines.push(cur);
    return lines;
}

export function pdfEstWidth(str, size, bold) {
    const s = String(str || '');
    let sum = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (c === 32) sum += 0.28;
        else if (c === 105 || c === 108 || c === 46 || c === 44 || c === 58 || c === 59 || c === 124 || c === 39) sum += 0.27;
        else if (c === 73 || c === 106 || c === 116 || c === 102 || c === 114) sum += 0.34;
        else if (c === 77 || c === 87 || c === 109 || c === 119 || c === 37) sum += bold ? 0.86 : 0.8;
        else if (c >= 65 && c <= 90) sum += bold ? 0.68 : 0.63;
        else if (c >= 48 && c <= 57) sum += bold ? 0.56 : 0.54;
        else sum += bold ? 0.55 : 0.5;
    }
    return sum * (size || 9);
}

export function pdfFmtNum(v) {
    return Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function buildInvoicePdfBytes(order, items = [], opts = {}) {
    const o = order || {};
    const brandName = String(opts.brandName || "DT Brand's").trim() || "DT Brand's";
    const sellerAddr = String(opts.sellerAddress || 'Ring Road Textile Market, Surat, Gujarat 395002').trim();
    const sellerPhone = String(opts.sellerPhone || '+91 70463 63528').trim();
    const sellerState = String(opts.sellerState || '24-Gujarat').trim();
    const sellerGstin = String(opts.sellerGstin || '').trim();
    const sellerEmail = String(opts.sellerEmail || '').trim();
    const portalHost = String(opts.portalHost || 'dt.dt-brands.workers.dev').trim();
    const termsText = String(
        opts.terms || 'Goods once sold will not be taken back or exchanged. Subject to Surat Jurisdiction. Thank you for doing business with us.'
    ).trim();

    const pageStreams = [];
    let ops = [];
    const rectFill = (x, y, w, h, r, g, b) => {
        ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`);
        ops.push(`${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
    };
    const rectStroke = (x, y, w, h, r, g, b, lw = 0.75) => {
        ops.push(`${lw.toFixed(2)} w ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
        ops.push(`${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S`);
    };
    const line = (x1, y1, x2, y2, r = 0.09, g = 0.08, b = 0.07, lw = 0.6) => {
        ops.push(`${lw.toFixed(2)} w ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
        ops.push(`${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
    };
    const text = (x, y, str, size = 9, bold = false, r = 0.09, g = 0.08, b = 0.07) => {
        ops.push(
            `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg 1 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)} Tm (${pdfEscapeText(str)}) Tj ET`
        );
    };
    const textRight = (xr, y, str, size = 9, bold = false, r = 0.09, g = 0.08, b = 0.07) => {
        const w = pdfEstWidth(pdfEscapeText(str), size, bold);
        text(Math.max(32, xr - w), y, str, size, bold, r, g, b);
    };
    const textCenter = (xc, y, str, size = 9, bold = false, r = 0.09, g = 0.08, b = 0.07) => {
        const w = pdfEstWidth(pdfEscapeText(str), size, bold);
        text(Math.max(32, xc - w / 2), y, str, size, bold, r, g, b);
    };

    const X = 28;
    const W = 539;

    // Outer Royal Frame + Gold Top Bar + Cream Header Banner (matches Master Print PDF!)
    rectFill(X, 808, W, 6, 0.77, 0.66, 0.35);
    rectFill(X, 774, W, 34, 0.98, 0.96, 0.91);
    rectStroke(X, 28, W, 786, 0.09, 0.08, 0.07, 1.1);
    line(X, 774, X + W, 774, 0.09, 0.08, 0.07, 1.0);
    textCenter(X + W / 2, 790, 'TAX INVOICE', 14, true, 0.09, 0.08, 0.07);
    textCenter(X + W / 2, 779, 'ORIGINAL FOR RECIPIENT', 7, true, 0.54, 0.41, 0.12);

    // Seller Block with Royal DT Logo Emblem + Portal URL
    rectFill(X, 706, W, 68, 1, 1, 1);
    line(X, 706, X + W, 706, 0.09, 0.08, 0.07, 0.9);
    rectFill(X + 12, 720, 42, 42, 1, 1, 1);
    rectStroke(X + 12, 720, 42, 42, 0.77, 0.66, 0.35, 1.1);
    text(X + 18, 735, 'D', 20, true, 0.24, 0.25, 0.27);
    text(X + 32, 735, 'T', 20, true, 0.07, 0.61, 0.74);
    text(X + 64, 754, brandName, 13.5, true, 0.09, 0.08, 0.07);
    const sAddrLines = pdfWrap(sellerAddr, 64);
    text(X + 64, 741, sAddrLines[0] || '', 7.9, false, 0.25, 0.23, 0.2);
    if (sAddrLines[1]) text(X + 64, 731, sAddrLines[1], 7.9, false, 0.25, 0.23, 0.2);
    text(
        X + 64,
        718,
        `Phone: ${sellerPhone}${sellerGstin ? '  |  GSTIN: ' + sellerGstin : ''}  |  State: ${sellerState}`,
        7.6,
        true,
        0.15,
        0.13,
        0.11
    );
    textRight(X + W - 12, 754, `Portal: ${portalHost}`, 7.6, true, 0.35, 0.31, 0.25);
    if (sellerEmail) textRight(X + W - 12, 742, `Email: ${sellerEmail}`, 7.3, false, 0.35, 0.31, 0.25);

    // Bill To | Invoice Details
    const buyerName = String(o.customer_name || 'Valued Customer').trim();
    const buyerPhone = String(o.customer_phone || '').replace(/\D+/g, '');
    const buyerPhoneDisp = buyerPhone ? (buyerPhone.length === 10 ? `+91 ${buyerPhone}` : `+${buyerPhone}`) : 'N/A';
    const rawShipAddr = String(o.shipping_address || o.billing_address || '').trim();
    const addrParts = rawShipAddr ? [rawShipAddr] : [];
    const lowerRawAddr = rawShipAddr.toLowerCase();
    for (const extra of [o.city || o.shipping_city, o.state || o.shipping_state, o.pincode || o.shipping_pincode]) {
        const val = String(extra || '').trim();
        if (val && !lowerRawAddr.includes(val.toLowerCase())) addrParts.push(val);
    }
    const buyerAddr = addrParts.join(', ').replace(/,\s*,+/g, ', ').replace(/^,\s*|\s*,$/g, '') || 'Surat Dispatch';
    const buyerState = String(o.state || o.shipping_state || 'Gujarat').trim() || 'Gujarat';
    const ordNum = String(o.order_number || o.id || '').replace(/^#/, '');
    const dateDisp = String(o.created_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    const payMethod = String(o.payment_method || 'COD').toUpperCase();
    const payStatusRaw = String(o.payment_status || 'pending').toLowerCase();
    const isPaid = payStatusRaw === 'paid' || payStatusRaw === 'captured' || payStatusRaw === 'completed';
    const payLabel = isPaid ? 'Paid' : 'Unpaid / ' + payMethod;
    const courier = String(o.courier_name || '').trim();
    const awb = String(o.tracking_number || '').trim();

    line(X + 318, 622, X + 318, 706, 0.09, 0.08, 0.07, 0.9);
    line(X, 622, X + W, 622, 0.09, 0.08, 0.07, 0.9);
    text(X + 12, 692, 'BILL TO', 8, true, 0.54, 0.41, 0.12);
    text(X + 12, 678, buyerName + (o.billing_firm ? ` (${o.billing_firm})` : ''), 9, true);
    const bLines = pdfWrap(buyerAddr, 52);
    text(X + 12, 665, bLines[0] || '', 7.9, false, 0.25, 0.23, 0.2);
    if (bLines[1]) text(X + 12, 654, bLines[1], 7.9, false, 0.25, 0.23, 0.2);
    text(X + 12, 640, `Contact: ${buyerPhoneDisp}`, 8, true);
    text(
        X + 12,
        629,
        `GSTIN: ${o.billing_gstin || 'Unregistered / Exempt'}  |  State: ${buyerState}`,
        7.5,
        false,
        0.25,
        0.23,
        0.2
    );

    text(X + 328, 692, 'INVOICE DETAILS', 8, true, 0.54, 0.41, 0.12);
    text(X + 328, 678, `No: ${ordNum}`, 8.6, true);
    text(X + 328, 665, `Date: ${dateDisp}`, 8.1, false);
    text(X + 328, 652, `Place of Supply: ${buyerState}`, 8.0, false);
    text(X + 328, 639, `Payment: ${payMethod}`, 8.0, false);
    text(X + 328, 628, `AWB: ${awb || 'Pending'}${courier ? ` (${courier})` : ''}`, 7.3, false);

    // Ship To Strip (2-line wrap so address & phone never truncate!)
    const shipStr = `${o.billing_firm || buyerName} - ${buyerAddr} | Ph: ${buyerPhoneDisp}`;
    const shipLines = pdfWrap(shipStr, 92);
    const shipBoxH = shipLines.length > 1 ? 42 : 34;
    const shipBot = 622 - shipBoxH;
    rectFill(X, shipBot, W, shipBoxH, 0.99, 0.98, 0.96);
    line(X, shipBot, X + W, shipBot, 0.09, 0.08, 0.07, 0.9);
    text(X + 12, 608, 'SHIP TO', 8, true, 0.54, 0.41, 0.12);
    text(X + 12, 596, shipLines[0] || '', 7.8, false);
    if (shipLines[1]) text(X + 12, 586, shipLines[1], 7.8, false);

    // Compute reconciled GST / Taxable / Discounts / Totals
    const rawList =
        Array.isArray(items) && items.length
            ? items
            : [
                  {
                      product_title: `Order ${ordNum}`,
                      sku: 'ORDER',
                      quantity: 1,
                      unit_price: o.subtotal || o.total_amount || 0,
                      total_price: o.subtotal || o.total_amount || 0,
                  },
              ];
    let itemsSum = 0;
    const normItems = rawList.map((it) => {
        const q = Math.max(1, Number(it.quantity || it.qty || 1));
        let uPrice = Number(it.unit_price ?? it.price ?? 0);
        let tPrice = Number(it.total_price ?? it.amount ?? uPrice * q);
        let rateNote = '';
        if (uPrice <= 0 && tPrice > 0) {
            uPrice = Math.round((tPrice / q) * 100) / 100;
        } else if (tPrice > 0 && Math.abs(uPrice * q - tPrice) > 1) {
            const mult = uPrice > 0 ? Math.round((tPrice / (uPrice * q)) * 100) / 100 : 1;
            if (mult >= 2 && Math.abs(mult - Math.round(mult)) < 0.02) {
                rateNote = `${Math.round(mult)} pcs/set @ Rs. ${pdfFmtNum(uPrice)}/pc`;
            }
            uPrice = Math.round((tPrice / q) * 100) / 100;
        }
        if (tPrice <= 0 && uPrice > 0) tPrice = Math.round(uPrice * q * 100) / 100;
        itemsSum += tPrice;
        const variant = [it.variant_color || it.color || '', it.variant_size || it.size || ''].filter(Boolean).join(' / ');
        return {
            title: String(it.product_title || it.product_name || it.title || it.name || 'Silk Saree'),
            sku: String(it.sku || ''),
            variant,
            rateNote,
            hsn: String(it.hsn || it.hsn_code || '5407'),
            qty: q,
            unitPrice: uPrice,
            totalPrice: tPrice,
        };
    });

    const pSub = Number(o.subtotal || itemsSum || o.total_amount || 0);
    const pDisc = Number(o.discount_amount ?? o.discount ?? 0);
    const pWallet = Number(o.wallet_discount || 0);
    const pShip = Number(o.shipping_fee || 0);
    const pCod = Number(o.cod_fee || 0);
    const pOther = Number(o.other_charges || 0);
    const pGstRate = Number(o.gst_rate ?? 5);
    const pGstMode = String(o.gst_mode || 'inclusive').toLowerCase() === 'exclusive' ? 'exclusive' : 'inclusive';
    const netGoods = Math.max(0, pSub - pDisc - pWallet);
    let pTax = Number(o.gst_amount || 0);
    let pTaxable = Number(o.taxable_amount || 0);
    if (pTax <= 0 && pGstRate > 0 && netGoods > 0) {
        pTaxable = pGstMode === 'inclusive' ? Math.round((netGoods / (1 + pGstRate / 100)) * 100) / 100 : netGoods;
        pTax =
            pGstMode === 'inclusive'
                ? Math.round((netGoods - pTaxable) * 100) / 100
                : Math.round(netGoods * (pGstRate / 100) * 100) / 100;
    } else if (pTaxable <= 0 && netGoods > 0) {
        pTaxable = pGstMode === 'inclusive' ? Math.round((netGoods - pTax) * 100) / 100 : netGoods;
    }
    const pTotal = Number(
        o.total_amount ||
            Math.round((netGoods + (pGstMode === 'exclusive' ? pTax : 0) + pShip + pCod + pOther) * 100) / 100
    );
    const stLower = String(o.state || o.shipping_state || '').toLowerCase();
    const isIntra = !stLower || stLower.includes('gujarat') || stLower.includes('24');
    const pCgst = Number(o.cgst_amount || (isIntra ? Math.round((pTax / 2) * 100) / 100 : 0));
    const pSgst = Number(o.sgst_amount || (isIntra ? Math.round((pTax - pCgst) * 100) / 100 : 0));
    const pIgst = Number(o.igst_amount || (isIntra ? 0 : pTax));
    const paidAmount = isPaid ? pTotal : Number(o.paid_amount || 0);
    const balanceAmount = Math.max(0, Math.round((pTotal - paidAmount) * 100) / 100);

    // Obsidian Table Header (reusable across continuation pages)
    const drawTableHeader = (yTop) => {
        rectFill(X, yTop - 22, W, 22, 0.09, 0.08, 0.07);
        text(X + 8, yTop - 14, '#', 7.8, true, 0.98, 0.96, 0.91);
        text(X + 26, yTop - 14, 'ITEM NAME', 7.8, true, 0.98, 0.96, 0.91);
        textCenter(X + 286, yTop - 14, 'HSN/SAC', 7.6, true, 0.98, 0.96, 0.91);
        textRight(X + 342, yTop - 14, 'QTY', 7.6, true, 0.98, 0.96, 0.91);
        textRight(X + 402, yTop - 14, 'PRICE/UNIT', 7.2, true, 0.98, 0.96, 0.91);
        textRight(X + 462, yTop - 14, 'GST', 7.6, true, 0.98, 0.96, 0.91);
        textRight(X + W - 12, yTop - 14, 'AMOUNT', 7.6, true, 0.98, 0.96, 0.91);
        return yTop - 22;
    };
    const startContinuationPage = (showTableHeader) => {
        pageStreams.push(ops.join('\n'));
        ops = [];
        rectFill(X, 808, W, 6, 0.77, 0.66, 0.35);
        rectStroke(X, 28, W, 786, 0.09, 0.08, 0.07, 1.1);
        text(X + 12, 794, `${brandName} - Invoice #${ordNum} (Cont.)`, 9.5, true, 0.54, 0.41, 0.12);
        return showTableHeader ? drawTableHeader(780) : 780;
    };
    let y = drawTableHeader(shipBot);

    let totalQty = 0;
    const baseSum = itemsSum > 0 ? itemsSum : pSub;
    const hsnGroups = {};
    for (let i = 0; i < normItems.length; i++) {
        const it = normItems[i];
        totalQty += it.qty;
        const share = baseSum > 0 ? it.totalPrice / baseSum : 1 / Math.max(1, normItems.length);
        const iGst = pTax > 0 ? Math.round(pTax * share * 100) / 100 : 0;
        const iTaxable =
            pGstMode === 'inclusive' && pTax > 0
                ? Math.round(pTaxable * share * 100) / 100
                : Math.round(it.totalPrice * 100) / 100;
        if (!hsnGroups[it.hsn]) hsnGroups[it.hsn] = { hsn: it.hsn, taxable: 0, gst: 0 };
        hsnGroups[it.hsn].taxable += iTaxable;
        hsnGroups[it.hsn].gst += iGst;

        if (y < 235) {
            y = startContinuationPage(true);
        }

        let rowH = it.sku || it.variant || it.rateNote ? 28 : 20;
        text(X + 8, y - 12, String(i + 1), 8.0, false);
        text(X + 26, y - 11, pdfWrap(it.title, 40)[0] || '', 8.2, true);
        const subStr = [it.sku ? `SKU: ${it.sku}` : '', it.variant, it.rateNote].filter(Boolean).join(' | ');
        const subLines = subStr ? pdfWrap(subStr, 50) : [];
        if (subLines[0]) text(X + 26, y - 21, subLines[0], 6.7, false, 0.42, 0.39, 0.34);
        if (subLines[1]) {
            text(X + 26, y - 29, subLines[1], 6.7, false, 0.42, 0.39, 0.34);
            rowH = 36;
        }
        textCenter(X + 286, y - 12, it.hsn, 7.8, false);
        textRight(X + 342, y - 12, String(it.qty), 8.0, false);
        textRight(X + 402, y - 12, pdfFmtNum(it.unitPrice), 7.8, false);
        textRight(X + 462, y - 12, iGst > 0 ? pdfFmtNum(iGst) : 'Incl.', 7.4, false);
        textRight(X + W - 12, y - 12, pdfFmtNum(it.totalPrice), 8.0, true);
        y -= rowH;
        line(X, y, X + W, y, 0.82, 0.79, 0.74, 0.5);
    }

    // Table Total Row
    rectFill(X, y - 20, W, 20, 0.98, 0.96, 0.91);
    line(X, y, X + W, y, 0.09, 0.08, 0.07, 0.9);
    text(X + 8, y - 13, 'Total', 8.2, true);
    textRight(X + 342, y - 13, String(totalQty), 8.2, true);
    textRight(X + 462, y - 13, `Rs. ${pdfFmtNum(pTax)}`, 7.6, true);
    textRight(X + W - 12, y - 13, `Rs. ${pdfFmtNum(itemsSum)}`, 8.0, true);
    y -= 20;
    line(X, y, X + W, y, 0.09, 0.08, 0.07, 0.9);

    // Split Summary Box: Left TAX SUMMARY | Right Totals & Words
    const extraLines = [];
    if (pDisc > 0) extraLines.push(['Discount', `-Rs. ${pdfFmtNum(pDisc)}`]);
    if (pWallet > 0) extraLines.push(['Wallet / Coins', `-Rs. ${pdfFmtNum(pWallet)}`]);
    if (pTax > 0) {
        extraLines.push(['Taxable Value', `Rs. ${pdfFmtNum(pTaxable)}`]);
        if (isIntra) {
            extraLines.push([`CGST (${pGstRate / 2}%${pGstMode === 'inclusive' ? ' incl.' : ''})`, `Rs. ${pdfFmtNum(pCgst)}`]);
            extraLines.push([`SGST (${pGstRate / 2}%${pGstMode === 'inclusive' ? ' incl.' : ''})`, `Rs. ${pdfFmtNum(pSgst)}`]);
        } else {
            extraLines.push([`IGST (${pGstRate}%${pGstMode === 'inclusive' ? ' incl.' : ''})`, `Rs. ${pdfFmtNum(pIgst)}`]);
        }
    }
    extraLines.push(['Shipping', pShip > 0 ? `Rs. ${pdfFmtNum(pShip)}` : 'FREE']);
    if (pCod > 0) extraLines.push(['COD Fee', `Rs. ${pdfFmtNum(pCod)}`]);
    if (pOther > 0) extraLines.push(['Other Charges', `Rs. ${pdfFmtNum(pOther)}`]);

    const sumH = Math.max(138, 102 + extraLines.length * 11);
    if (y - sumH < 96) {
        y = startContinuationPage(false);
    }
    const sumBot = y - sumH;
    line(X + 300, sumBot, X + 300, y, 0.09, 0.08, 0.07, 0.9);
    line(X, sumBot, X + W, sumBot, 0.09, 0.08, 0.07, 0.9);

    // Left: HSN Tax Summary (exact 5.0% rate!)
    text(X + 10, y - 14, 'TAX SUMMARY', 8, true, 0.54, 0.41, 0.12);
    rectFill(X + 10, y - 34, 280, 15, 0.95, 0.92, 0.85);
    rectStroke(X + 10, y - 34, 280, 15, 0.65, 0.6, 0.52, 0.5);
    text(X + 14, y - 29, 'HSN/SAC', 7, true);
    textRight(X + 128, y - 29, 'Taxable', 7, true);
    textCenter(X + 166, y - 29, 'Rate', 7, true);
    textRight(X + 228, y - 29, isIntra ? 'CGST+SGST' : 'IGST', 6.8, true);
    textRight(X + 286, y - 29, 'Total Tax', 7, true);
    const grpKeys = Object.keys(hsnGroups);
    let ty = y - 34;
    for (let gi = 0; gi < Math.min(grpKeys.length, 3); gi++) {
        const g = hsnGroups[grpKeys[gi]];
        const rStr = g.taxable > 0 && g.gst > 0 ? `${((g.gst / g.taxable) * 100).toFixed(1)}%` : 'Incl.';
        rectStroke(X + 10, ty - 14, 280, 14, 0.75, 0.71, 0.64, 0.4);
        text(X + 14, ty - 10, g.hsn, 7.2, false);
        textRight(X + 128, ty - 10, pdfFmtNum(g.taxable), 7.2, false);
        textCenter(X + 166, ty - 10, rStr, 7.2, false);
        textRight(X + 228, ty - 10, pdfFmtNum(g.gst), 7.2, false);
        textRight(X + 286, ty - 10, pdfFmtNum(g.gst), 7.2, true);
        ty -= 14;
    }
    rectFill(X + 10, ty - 15, 280, 15, 0.98, 0.96, 0.91);
    rectStroke(X + 10, ty - 15, 280, 15, 0.65, 0.6, 0.52, 0.5);
    text(X + 14, ty - 10, 'TOTAL', 7.4, true);
    textRight(X + 128, ty - 10, pdfFmtNum(pTax > 0 ? pTaxable : itemsSum), 7.2, true);
    textRight(X + 228, ty - 10, pdfFmtNum(pTax), 7.2, true);
    textRight(X + 286, ty - 10, pdfFmtNum(pTax), 7.2, true);

    // Right: Totals & Amount in Words
    let ry = y - 14;
    text(X + 310, ry, 'Sub Total', 8.0, false);
    textRight(X + W - 12, ry, `Rs. ${pdfFmtNum(pSub)}`, 8.0, true);
    ry -= 11;
    for (const [lbl, val] of extraLines) {
        text(X + 310, ry, lbl, 7.4, false);
        textRight(X + W - 12, ry, val, 7.4, false);
        ry -= 11;
    }
    ry -= 3;
    rectFill(X + 301, ry - 6, W - 302, 18, 0.98, 0.96, 0.91);
    text(X + 310, ry, 'Total', 9.2, true, 0.09, 0.08, 0.07);
    textRight(X + W - 12, ry, `Rs. ${pdfFmtNum(pTotal)}`, 9.2, true, 0.54, 0.41, 0.12);
    ry -= 18;
    text(X + 310, ry, 'INVOICE AMOUNT IN WORDS', 6.6, true, 0.54, 0.41, 0.12);
    const wLines = pdfWrap(pdfNumberToIndianWords(pTotal), 40);
    text(X + 310, ry - 10, wLines[0] || '', 7.1, true);
    if (wLines[1]) text(X + 310, ry - 19, wLines[1], 7.1, true);
    const payY = ry - (wLines[1] ? 30 : 21);
    text(X + 310, payY, `Received (${payLabel})`, 7.4, false);
    textRight(X + W - 12, payY, `Rs. ${pdfFmtNum(paidAmount)}`, 7.6, true, isPaid ? 0.08 : 0.54, isPaid ? 0.5 : 0.41, 0.15);
    text(X + 310, payY - 12, 'Balance Due', 7.8, true);
    textRight(X + W - 12, payY - 12, `Rs. ${pdfFmtNum(balanceAmount)}`, 7.8, true, balanceAmount > 0 ? 0.72 : 0.08, balanceAmount > 0 ? 0.11 : 0.5, 0.12);

    // Footer: Full Terms & Authorized Signatory
    text(X + 12, sumBot - 18, 'TERMS AND CONDITIONS', 7.8, true, 0.54, 0.41, 0.12);
    const tLines = pdfWrap(termsText, 54);
    let termY = sumBot - 31;
    for (let ti = 0; ti < Math.min(tLines.length, 4); ti++) {
        text(X + 12, termY, tLines[ti], 7.3, false, 0.3, 0.27, 0.23);
        termY -= 10;
    }
    textRight(X + W - 12, sumBot - 18, `For ${brandName}:`, 8.2, true);
    line(X + W - 144, sumBot - 52, X + W - 12, sumBot - 52, 0.54, 0.41, 0.12, 0.7);
    textRight(X + W - 26, sumBot - 62, 'Authorized Signatory', 7.4, false, 0.4, 0.36, 0.3);

    pageStreams.push(ops.join('\n'));
    const objs = [];
    const pageIds = [];
    for (let i = 0; i < pageStreams.length; i++) pageIds.push(`${5 + i * 2} 0 R`);
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[2] = `<< /Type /Pages /Kids [${pageIds.join(' ')}] /Count ${pageStreams.length} >>`;
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    for (let p = 0; p < pageStreams.length; p++) {
        const sBody = pageStreams[p];
        objs[5 + p * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + p * 2} 0 R >>`;
        objs[6 + p * 2] = `<< /Length ${sBody.length} >>\nstream\n${sBody}\nendstream`;
    }
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let id = 1; id < objs.length; id++) {
        offsets[id] = pdf.length;
        pdf += `${id} 0 obj\n${objs[id]}\nendobj\n`;
    }
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
    for (let i = 1; i < objs.length; i++) {
        pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer << /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
    return new TextEncoder().encode(pdf);
}

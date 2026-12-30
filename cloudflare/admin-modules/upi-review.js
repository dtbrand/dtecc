/* Pending Direct UPI reviews. Bank statement matching stays on the operator's device. */
(function () {
    'use strict';
    const core = window.__dtHydratorCore;
    if (!core || !core.path.startsWith('/admin/payments/pending')) return;
    const body = document.querySelector('.adm-table tbody');
    if (!body) return;
    const badge = document.querySelector('.adm-page-title .adm-badge');
    const { esc, RUPEE_SVG } = core;
    const money = (v) =>
        RUPEE_SVG + Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const fmt = (v) => (/^\d{1,10}(?:\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : 0);
    const toolbar = document.createElement('div');
    toolbar.style.cssText =
        'display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:12px 16px;font:600 13px/1.5 Inter,sans-serif;color:#334155';
    toolbar.innerHTML = `<input type="search" aria-label="Order number or UTR" placeholder="Order number or UTR" maxlength="48" style="min-height:40px;min-width:0;max-width:100%;border-radius:8px;border:1px solid #b38c3f;padding:8px">
        <button type="button" class="dt-btn dt-btn-pale" style="min-height:40px">Refresh</button>
        <label class="dt-btn dt-btn-pale" style="min-height:40px;cursor:pointer" hidden>Match credit CSV<input type="file" accept=".csv,text/csv" hidden></label>
        <small style="flex-basis:100%">Optional CSV columns are UTR, Credit and Order. Only successful INR credits belong in this file. Matching stays on this device. Check every credit before approval.</small>
        <div role="status" style="flex-basis:100%;overflow-wrap:anywhere"></div>`;
    const table = body.closest('table');
    const container = table.closest('.adm-table-responsive') || table;
    container.before(toolbar);
    const search = toolbar.querySelector('input[type=search]');
    try {
        const initSearch = new URLSearchParams(window.location.search).get('search') || '';
        if (initSearch) search.value = initSearch.trim().slice(0, 48);
    } catch {}
    const upload = toolbar.querySelector('input[type=file]');
    const info = toolbar.querySelector('[role=status]');
    const refresh = toolbar.querySelector('button');
    const modal = document.createElement('dialog');
    modal.style.cssText =
        'width:min(440px,92vw);box-sizing:border-box;max-height:88dvh;overflow:auto;padding:20px;color:#111827;border:1px solid #d4af37;border-radius:14px;font:600 14px/1.5 Inter,sans-serif;box-shadow:0 12px 60px #0004';
    document.body.appendChild(modal);
    let records = [],
        credits = [],
        canReview = false,
        generation = 0,
        saving = false,
        delay;
    const message = (text, error = false) => {
        info.textContent = text;
        info.style.color = error ? '#991b1b' : '#334155';
    };

    // Deliberately accept a small, normalized credit export. Never infer a payment from amount alone.
    function parseCredits(raw) {
        const rows = raw
            .replace(/^\uFEFF/, '')
            .trim()
            .split(/\r?\n/);
        const cells = (s) =>
            s.split(',').map((c) =>
                c
                    .trim()
                    .replace(/^"([^"]*)"$/, '$1')
                    .trim()
            );
        if (cells(rows.shift()).join(',').toLowerCase() !== 'utr,credit,order' || !rows.length || rows.length > 5000) {
            throw new Error('Use a CSV header of UTR,Credit,Order with 1 to 5,000 credit rows.');
        }
        const refs = new Set();
        return rows.map((line, i) => {
            const cols = cells(line);
            const [utr, amount, order] = cols;
            if (
                cols.length !== 3 ||
                !/^\d{12}$/.test(utr) ||
                !fmt(amount) ||
                (order && !/^DT-ORD-[A-Z0-9]{4,12}$/.test(order)) ||
                refs.has(utr)
            ) {
                throw new Error(
                    'Invalid or repeated credit on line ' + (i + 2) + '. Check UTR, amount and order number.'
                );
            }
            refs.add(utr);
            return { utr, amount, order };
        });
    }
    function match(row) {
        const matches = credits.filter((c) =>
            row.utr_reference ? c.utr === row.utr_reference : c.order === row.order_number
        );
        if (matches.length !== 1) return null;
        const c = matches[0];
        if ((c.order && c.order !== row.order_number) || fmt(c.amount) !== fmt(String(row.total_amount))) return null;
        return records.some((r) => r.id !== row.id && (r.utr_reference === c.utr || c.order === r.order_number))
            ? null
            : c;
    }
    function render() {
        if (!records.length) {
            body.innerHTML =
                '<tr><td colspan="8" style="text-align:center;padding:24px">No matching Direct UPI orders.</td></tr>';
            return;
        }
        body.innerHTML = records
            .map((row) => {
                const valid = row.currency === 'INR' && row.amount === row.total_amount && row.amount > 0;
                const rejected = ['rejected', 'failed'].includes(row.status);
                const note = rejected
                    ? 'Correction requested'
                    : row.utr_reference
                      ? 'Review requested'
                      : 'Awaiting UTR';
                const candidate = !rejected && valid && match(row);
                return `<tr><td>#${Number(row.id)}</td><td><strong>${esc(row.order_number)}</strong></td>
                <td>${esc(row.customer_name)}</td><td>Direct UPI</td>
                <td>${money(row.total_amount)}</td>
                <td><code>${esc(row.utr_reference || '—')}</code><br><small>${note}</small>
                ${candidate ? '<span class="adm-badge gold">CSV match</span>' : ''}</td>
                <td>${esc(String(row.created_at).slice(0, 16))} UTC</td>
                <td>${!valid ? 'Check amount' : !canReview ? 'View only' : '<button type="button" style="min-height:40px" class="dt-btn dt-btn-gold" data-review="' + Number(row.id) + '">Review credit</button>'}</td></tr>`;
            })
            .join('');
    }

    async function load(note) {
        if (modal.open || saving) return;
        const id = ++generation;
        const term = search.value.trim();
        try {
            const data = await core.apiJson(
                '/api/payments.php?action=upi_queue&fresh=1&search=' + encodeURIComponent(term)
            );
            if (id !== generation || modal.open || !toolbar.isConnected) return;
            if (!data.success || !Array.isArray(data.transactions)) throw new Error();
            records = data.transactions;
            canReview = data.can_review === true;
            upload.parentElement.hidden = !canReview;
            upload.parentElement.style.display = canReview ? 'inline-flex' : 'none';
            if (badge) badge.textContent = records.length + (data.more ? '+' : '') + ' Pending';
            render();
            message(
                (note ? note + ' ' : '') +
                    (data.more ? 'Showing 100 results. Search by order number or UTR.' : 'Queue up to date.') +
                    (credits.length ? ' Matching ' + credits.length + ' local credits.' : '')
            );
        } catch {
            if (id !== generation) return;
            records = [];
            body.innerHTML = '<tr><td colspan="8">Queue unavailable. Sign in and retry.</td></tr>';
            if (badge) badge.textContent = 'Unavailable';
            message('Unable to load payment reviews. Check access and refresh.', true);
        }
    }

    function review(row) {
        if (saving || !canReview || modal.open) return;
        const rejected = ['rejected', 'failed'].includes(row.status);
        const candidate = !rejected && match(row);
        const inputStyle =
            'display:block;width:100%;box-sizing:border-box;min-height:44px;margin:4px 0 12px;border:1px solid #b38c3f;border-radius:8px;padding:8px';
        modal.innerHTML = `<form>
            <h3 id="upiTitle" style="margin:0;color:#705114">${esc(row.order_number)} · ${money(row.total_amount)}</h3>
            <p>${esc(row.customer_name)}<br>Submitted UTR <strong>${esc(row.utr_reference || 'None')}</strong></p>
            <p>Open the receiving bank account. Check the credit, payer, time and order reference. A screenshot alone cannot confirm a payment.</p>
            <label>UTR from the bank<input name="utr" style="${inputStyle}" inputmode="numeric" autocomplete="off" required pattern="[0-9]{12}" maxlength="12"></label>
            <label>Credited amount in INR<input name="amount" style="${inputStyle}" inputmode="decimal" required autocomplete="off" maxlength="13"></label>
            <label><input type="checkbox" name="checkedCredit" required> I matched the settled credit to this order in the receiving account.</label>
            <p role="alert" style="color:#991b1b"></p>
            <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button type="submit" class="dt-btn dt-btn-gold" style="min-height:42px">Confirm payment</button>
            ${row.utr_reference && !rejected ? '<button type="button" data-return class="dt-btn dt-btn-pale" style="min-height:42px">Request correction</button>' : ''}
            <button type="button" data-close class="dt-btn dt-btn-pale" style="min-height:42px">Cancel</button></div>
            </form>`;
        modal.setAttribute('aria-labelledby', 'upiTitle');
        const form = modal.querySelector('form');
        const f = form.elements;
        const err = form.querySelector('[role=alert]');
        if (candidate) {
            f.utr.value = candidate.utr;
            f.amount.value = candidate.amount;
        }
        const decide = async (approve) => {
            if (saving) return;
            const utr = approve ? f.utr.value.trim() : row.utr_reference;
            if (
                approve &&
                (!f.checkedCredit.checked ||
                    !/^\d{12}$/.test(utr) ||
                    (row.utr_reference && !rejected && utr !== row.utr_reference) ||
                    !fmt(f.amount.value.trim()) ||
                    fmt(f.amount.value.trim()) !== fmt(String(row.total_amount)))
            ) {
                err.textContent = 'Check the amount and UTR. Request a correction if the submitted reference differs.';
                return;
            }
            if (!approve && !window.confirm('Return this UTR for correction and keep the order unpaid?')) return;
            saving = true;
            form.querySelectorAll('button').forEach((b) => (b.disabled = true));
            try {
                const res = await fetch('/api/payments.php', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRF-Token': window.DT_ADMIN_CSRF_TOKEN || window.DT_CSRF_TOKEN || '',
                    },
                    body: JSON.stringify({
                        action: approve ? 'approve_utr' : 'reject_utr',
                        transaction_id: row.id,
                        order_number: row.order_number,
                        utr_reference: utr,
                        credit_amount: f.amount.value.trim(),
                        credit_confirmed: approve,
                    }),
                });
                const result = await res.json();
                if (
                    !res.ok ||
                    result.success !== true ||
                    result.order_number !== row.order_number ||
                    (approve
                        ? result.verified !== true || result.payment_status !== 'paid'
                        : result.review_status !== 'rejected')
                ) {
                    throw new Error(result.message || 'Payment status changed. Refresh before continuing.');
                }
                modal.close();
                saving = false;
                await load(approve ? 'Payment confirmed.' : 'Correction requested.');
            } catch (e) {
                err.textContent = e.message || 'Unable to confirm the update. Refresh and check the order.';
            } finally {
                saving = false;
                form.querySelectorAll('button').forEach((b) => (b.disabled = false));
            }
        };
        form.onsubmit = (e) => {
            e.preventDefault();
            decide(true);
        };
        form.querySelector('[data-close]').onclick = () => modal.close();
        const back = form.querySelector('[data-return]');
        if (back) back.onclick = () => decide(false);
        modal.oncancel = (e) => {
            if (saving) e.preventDefault();
        };
        modal.showModal();
    }
    body.addEventListener('click', (e) => {
        const target = e.target.closest('[data-review]');
        if (!target) return;
        const row = records.find((t) => t.id === Number(target.dataset.review));
        if (row) review(row);
    });
    upload.onchange = async () => {
        const file = upload.files[0];
        if (!file) return;
        credits = [];
        try {
            if (file.size > 512000) throw new Error('Use a credit file below 500 KB.');
            credits = parseCredits(await file.text());
            message('Matching ' + credits.length + ' local credits. Review the bank entry before confirming.');
        } catch (e) {
            message(e.message, true);
        }
        upload.value = '';
        render();
    };
    refresh.onclick = () => load();
    search.oninput = () => {
        clearTimeout(delay);
        delay = setTimeout(() => load(), 300);
    };
    const timer = setInterval(() => {
        if (!toolbar.isConnected) return clearInterval(timer);
        if (!document.hidden && !modal.open && !saving) load();
    }, 20000);
    window.__dtHydratorModules['upi-review'] = () => load();
    load();
})();

import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './direct-upi-fixture.mjs';

const roles = [
    { user: null, sid: 'guest-test', isAdmin: false, userRole: 'guest', storefrontRole: 'guest' },
    { user: { id: 41, type: 'customer' }, sid: 'customer-test', isAdmin: false, userRole: 'customer', storefrontRole: 'customer' },
    { user: { id: 42, type: 'reseller' }, sid: 'reseller-test', isAdmin: false, userRole: 'reseller', storefrontRole: 'reseller' },
    { user: { id: 43, type: 'retailer' }, sid: 'retailer-test', isAdmin: false, userRole: 'retailer', storefrontRole: 'retailer' },
    { user: { id: 44, type: 'wholesale' }, sid: 'wholesale-test', isAdmin: false, userRole: 'wholesale', storefrontRole: 'wholesale' },
    { admin: { id: 8, role: 'admin' }, sid: 'admin-test', isAdmin: true, userRole: 'admin', storefrontRole: 'guest' },
];

function seed(fixture) {
    fixture.run(
        `INSERT INTO products
         (id, sku, title, slug, category_name, mrp, retail_price, wholesale_price,
          reseller_price, stock_qty, selling_type, status, primary_image)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        9901, 'AUDIT-SINGLE', 'ParityAudit Single Piece', 'audit-single',
        'Sarees', 2000, 1200, 900, 1000, 10, 'single_piece', 'in_stock', '/assets/images/no-image.svg'
    );
    fixture.run(
        `INSERT INTO products
         (id, sku, title, slug, category_name, mrp, retail_price, wholesale_price,
          reseller_price, stock_qty, selling_type, status, primary_image)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        9902, 'AUDIT-FULL', 'ParityAudit Full Set', 'audit-full',
        'Sarees', 2000, 1200, 900, 1000, 10, 'full_set', 'in_stock', '/assets/images/no-image.svg'
    );
}
for (const session of roles) {
    test(`Search catalog matches Full Set permission: ${session.userRole}`, async (t) => {
        const fixture = setup(t);
        seed(fixture);
        const response = await fixture.api('/api/search.php?q=ParityAudit&role=wholesale&channel=wholesale', session);
        assert.equal(response.http, 200);
        const ids = response.products.map((p) => p.id).sort((a, b) => a - b);
        const eligible = ['retailer', 'wholesale', 'admin'].includes(session.userRole);
        assert.deepEqual(ids, eligible ? [9901, 9902] : [9901]);
        assert.equal(response.total, ids.length);
        assert.deepEqual(response.data.products.map((p) => p.id).sort((a, b) => a - b), ids);
        assert.equal(response.suggestions.some((s) => s.includes('Full Set')), eligible);
    });
}

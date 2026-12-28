// Run with Node 22.13+ or Node 24. Real Worker routes, repository schema, isolated in-memory SQLite.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { routeApiRequest } from '../cloudflare/lib/api-handlers.js';
import { signToken } from '../cloudflare/lib/utils.js';

const schema = readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8');
const customer = {user:{id:41}, sid:'buyer-session', isAdmin:false, userRole:'customer'};
const other = {user:{id:42}, sid:'another-session', isAdmin:false};
const admin = {isAdmin:true, admin:{id:8,role:'admin'}, sid:'operator-session'};
const manager = {isAdmin:true, admin:{id:9,role:'manager'}, sid:'viewer-session'};
const order = 'DT-ORD-880001';
const utr = '012345678901';
const claim = {order_number:order, gateway:'direct_upi', review_version:2, utr_reference:utr};
const approval = {action:'approve_utr',order_number:order, transaction_id:1, utr_reference:utr,credit_confirmed:true,credit_amount:'100.00'};
const status = '/api/payments/upi_status.php?order_number=' + order;
const verify = '/api/payment/verify.php';
const init = '/api/payment/create_order.php';
const ledger = '/api/payments.php';
const queue = ledger + '?action=upi_queue';

function setup(t) {
    t.mock.method(globalThis, 'fetch', async () => { throw new Error('External network disabled during payment tests.'); });
    const db = new DatabaseSync(':memory:');
    t.after(() => db.close());
    db.exec(schema);
    db.exec(`UPDATE payment_gateways SET config_json='{"upi_vpa":"example@bank","upi_name":"Test Merchant"}' WHERE gateway_key='upi_direct';`);
    const DB = {
        prepare(sql) {
            const st = db.prepare(sql);
            let args = [];
            return {
                bind(...values) { args = values; return this; },
                async first() {return st.get(...args) || null;},
                async all() {return {results:st.all(...args)};},
                async run() {return this.execute();},
                execute() {
                    const {changes,lastInsertRowid} = st.run(...args);
                    return {success:true,meta:{changes,last_row_id:Number(lastInsertRowid)}};
                }
            };
        },
        async batch(stmts) {
            db.exec('BEGIN');
            try {
                const results = stmts.map(s => s.execute());
                db.exec('COMMIT');
                return results;
            } catch (e) {db.exec('ROLLBACK');throw e;}
        }
    };
    const env = {DB,SESSION_SECRET:crypto.randomUUID()};
    const run = (sql,...args) => db.prepare(sql).run(...args);
    const one = (sql,...args) => db.prepare(sql).get(...args);
    function seed(id=1, no=order) {
        run(`INSERT INTO orders(id,order_number,customer_id,customer_name,customer_phone,subtotal,total_amount,payment_method)
             VALUES(?,?,41,'Test buyer','0000000000',1,100,'direct_upi')`,id,no);
        run(`INSERT INTO payment_transactions(id,order_id,order_number,gateway,payment_method,amount)
             VALUES(?,?,?,'direct_upi','direct_upi',100)`,id,id,no);
        run(`INSERT INTO stock_reservations(order_id,order_number,product_id,qty_pieces) VALUES(?,?,1,1)`,id,no);
    }
    const api = async (path, session = customer, body, withCsrf = true, customHeaders={}) => {
        const url = new URL(path,'https://example.invalid');
        const headers = {'Content-Type':'application/json',...customHeaders};
        if (body && withCsrf) headers['X-CSRF-Token']=await signToken({sid:session.sid,exp:Date.now()+60000},env.SESSION_SECRET);
        const req = new Request(url,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined});
        const res = await routeApiRequest(req,url,env,session,{});
        assert.equal(res.headers.get('cache-control'),'no-store');
        return {http:res.status,...await res.json()};
    };
    return {db,DB,api,seed,one,run,env};
}

export { setup, customer, other, admin, manager, order, utr, claim, approval, status, verify, init, ledger, queue };

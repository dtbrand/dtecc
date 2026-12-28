import test from 'node:test';
import assert from 'node:assert/strict';
import qrcode from '../assets/vendor/upi-qr/qrcode-2.0.4.mjs';
import {setup,customer,other,admin,manager,order,utr,claim,approval,status,verify,init,ledger,queue} from './direct-upi-fixture.mjs';

test('UPI URI uses stored amount, configured VPA and order, without buyer PII. QR builds locally', async t => {
    const {api,seed} = setup(t); seed();
    const r = await api(init, customer, {...claim,amount:101, customer_name:'Ignore Me'});
    assert.equal(r.http,200);
    const uri = new URL(r.data.upi_uri);
    assert.equal(uri.searchParams.get('tr'),order);
    assert.equal(uri.searchParams.get('pa'),'example@bank');
    assert.equal(uri.searchParams.get('am'),'100.00');
    assert.equal(uri.searchParams.get('tn'),'Order '+order);
    assert.equal(uri.searchParams.get('cu'),'INR');
    const qr=qrcode(0,'M');qr.addData(r.data.upi_uri);qr.make();
    assert.match(qr.createDataURL(6,24),/^data:image\/gif;base64,R0lGOD/);
});
test('Direct UPI stays pending on submission, appears in queue, bank approval captures once', async t=>{
    const {api,seed,one} = setup(t); seed();
    assert.equal((await api(status)).review_status,'awaiting_utr');
    const r=await api(verify,customer,claim);
    assert.equal(r.verified,false);
    assert.equal(r.review_status,'under_review');
    assert.equal(r.payment_status,'pending');
    assert.equal((await api(verify,customer,claim)).idempotent,true);
    assert.equal((await api(init,customer,claim)).http,409);
    const q=await api(queue,admin);
    assert.equal(q.transactions[0].utr_reference,utr);
    assert.equal(q.transactions[0].status,'awaiting_verification');
    assert.equal(q.can_review,true);
    assert.equal(one('SELECT status FROM stock_reservations').status,'held');
    const approved=await Promise.all([api(ledger,admin,approval),api(ledger,admin,approval)]);
    assert.equal(approved.filter(v=>v.idempotent).length,1);
    assert.ok(approved.every(v=>v.verified && v.payment_status==='paid'));
    const final=await api(status);
    assert.equal(final.verified,true);
    assert.equal(final.reference,utr);
    assert.equal(one('SELECT order_state FROM orders').order_state,'confirmed');
    assert.equal(one('SELECT status FROM payment_transactions').status,'captured');
    assert.equal(one('SELECT status FROM stock_reservations').status,'consumed');
    assert.equal(one('SELECT count(*) n FROM audit_logs WHERE action LIKE ?','payment_%_utr').n,2);
    assert.equal((await api(queue,admin)).transactions.length,0);
    assert.equal((await api(ledger,admin,{...approval,action:'reject_utr'})).http,409);
    assert.equal((await api(status)).payment_status,'paid');
});
test('Existing order with missing customer UTR can be matched against the actual bank credit', async t=>{
    const {api,seed} = setup(t); seed();
    assert.equal((await api(ledger,admin,{...approval,utr_reference:''})).http,400);
    assert.equal((await api(ledger,admin,{...approval,credit_confirmed:false})).http,409);
    assert.equal((await api(ledger,admin,{...approval,transaction_id:7})).http,409);
    for(const credit_amount of ['101','99.99','100.01','100.001','1e2',null,0]) {
        assert.equal((await api(ledger,admin,{...approval,credit_amount})).http,409);
    }
    assert.equal((await api(status)).payment_status,'pending');
    assert.equal((await api('/api/payments/upi_verify.php',admin,approval)).verified,true);
});
test('The queue includes legacy authorized UTRs. Corrections keep payment pending', async t=>{
    const {api,run,seed} = setup(t); seed();
    run('UPDATE orders SET utr_reference=?',utr);
    run("UPDATE payment_transactions SET status='authorized',utr_reference=?",utr);
    assert.equal((await api(queue+'&search='+utr,admin)).transactions.length,1);
    assert.equal((await api(queue+'&search=OTHER',admin)).transactions.length,0);
    assert.equal((await api(ledger,admin,{...approval,utr_reference:'000123456789'})).http,409);
    assert.equal((await api(ledger,admin,{...approval,action:'reject_utr'})).review_status,'rejected');
    assert.equal((await api(verify,customer,claim)).http,409);
    const corrected='000123456789';
    assert.equal((await api(verify,customer,{...claim,utr_reference:corrected})).review_status,'under_review');
    assert.equal((await api(ledger,admin,{...approval,utr_reference:corrected})).verified,true);
});
test('Duplicate references across orders including simultaneous submissions cannot both win',async t=>{
    const {api,seed,one} = setup(t); seed(); seed(2,'DT-ORD-880002');
    const both = await Promise.all([api(verify,customer,claim),api(verify,customer,{...claim,order_number:'DT-ORD-880002'})]);
    assert.deepEqual(both.map(x=>x.http).sort(),[200,409]);
    assert.equal(one('SELECT count(*) n FROM orders WHERE utr_reference=?',utr).n,1);
    assert.equal(one("SELECT count(*) n FROM orders WHERE payment_status='paid'").n,0);
});
test('No authorization by phone or order ID, no missing CSRF, manager is read-only',async t=>{
    const {api,seed} = setup(t); seed();
    assert.equal((await api(status+'&phone=0000000000',other)).http,404);
    assert.equal((await api(verify,other,claim)).http,404);
    assert.equal((await api(verify,customer,claim,false)).http,403);
    assert.equal((await api(verify,customer,{...claim,utr_reference:'123ABC'})).http,400);
    assert.equal((await api(ledger,customer,approval)).http,401);
    assert.equal((await api('/api/payments/upi_verify.php',admin,approval,false)).http,403);
    assert.equal((await api(ledger,manager,approval)).http,403);
    assert.equal((await api(queue,manager)).can_review,false);
    assert.equal((await api(ledger,admin,{...approval,action:'reconcile'})).http,409);
    assert.equal((await api('/api/orders.php',admin,{action:'update_status',order_number:order,payment_status:'paid'})).http,409);
    assert.equal((await api(status)).verified,false);
});
test('Duplicate credit, refund and released stock cannot be reused', async t=>{
    const {api,seed,run} = setup(t); seed(); seed(2,'DT-ORD-880002');
    assert.equal((await api(ledger,admin,approval)).verified,true);
    run("UPDATE orders SET payment_status='refunded' WHERE id=1");
    run("UPDATE payment_transactions SET status='refunded' WHERE id=1");
    assert.equal((await api(ledger,admin,approval)).http,409);
    assert.equal((await api(ledger,admin,{...approval,transaction_id:2,order_number:'DT-ORD-880002'})).http,409);
    run("UPDATE stock_reservations SET status='released' WHERE order_id=2");
    assert.equal((await api(ledger,admin,{...approval,transaction_id:2,order_number:'DT-ORD-880002',utr_reference:'002345678999'})).http,409);
});
for (const sql of [
    "UPDATE orders SET order_state='cancelled'",
    "UPDATE orders SET payment_method='cod'",
    "UPDATE orders SET payment_status='partially_refunded'",
    "UPDATE orders SET expires_at='2000-01-01 00:00:00'",
    "UPDATE payment_transactions SET amount=100.01",
    "UPDATE payment_transactions SET currency='USD'",
    "UPDATE payment_transactions SET gateway='razorpay'"
]) test('Block inconsistent checkout: '+sql,async t=>{
    const {api,seed,run,one} = setup(t); seed(); run(sql);
    assert.equal((await api(verify,customer,claim)).http,409);
    assert.equal((await api(ledger,admin,approval)).http,409);
    assert.notEqual(one('SELECT payment_status FROM orders').payment_status,'paid');
});
test('An audit write failure rolls back the entire payment batch',async t=>{
    const {api,db,seed,one} = setup(t); seed();
    db.exec("CREATE TRIGGER reject_audit BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT,'synthetic write error'); END");
    await assert.rejects(api(ledger,admin,approval),/synthetic write error/);
    assert.equal(one('SELECT status FROM stock_reservations').status,'held');
    assert.equal(one('SELECT status FROM payment_transactions').status,'pending');
    assert.equal(one('SELECT payment_status FROM orders').payment_status,'pending');
});
test('Order retry reuses the same Direct UPI intent and cannot change it to COD mid-payment',async t=>{
    const {api,seed,one}=setup(t); seed();
    const body={action:'create',order_number:order,payment_method:'direct_upi',customer_name:'Test',customer_phone:'0000000000',items:[{id:1,qty:1}]};
    const replay=await api('/api/orders.php',customer,body);
    assert.equal(replay.order.total_amount,100);
    assert.equal(replay.order.reused,true);
    assert.equal((await api('/api/orders.php',customer,{...body,payment_method:'cod'})).http,409);
    assert.equal(one('SELECT count(*) n FROM payment_transactions').n,1);
});

test('Full order creation uses D1 pricing, holds stock once and ignores injected payment fields',async t=>{
    const {api,one,run}=setup(t);
    run("UPDATE products SET retail_price=1, stock_qty=4 WHERE id=1");
    const draft={action:'create',order_number:order,customer_name:'Test buyer',customer_phone:'0000000000',
        payment_method:'direct_upi',payment_status:'paid',utr_reference:utr,idempotency_key:crypto.randomUUID(),items:[{id:1,qty:1}]};
    const created=await api('/api/orders.php',customer,draft);
    assert.equal(created.http,201,JSON.stringify(created));
    assert.equal(created.order.payment_status,'pending');
    assert.equal(one('SELECT utr_reference FROM orders WHERE order_number=?',order).utr_reference,'');
    assert.equal(one('SELECT stock_qty FROM products WHERE id=1').stock_qty,3);
    const intent=await api(init,customer,claim);
    assert.equal(intent.amount,created.order.total_amount);
    const res=await api(verify,customer,claim);
    assert.equal(res.review_status,'under_review');
    const tx=(await api(queue,admin)).transactions.find(r=>r.order_number===order);
    const accepted=await api(ledger,admin,{...approval,transaction_id:tx.id,credit_amount:String(intent.amount)});
    assert.equal(accepted.verified,true);
    assert.equal(one('SELECT stock_qty FROM products WHERE id=1').stock_qty,3);
    assert.equal(one('SELECT status FROM stock_reservations WHERE order_number=?',order).status,'consumed');
    assert.equal((await api('/api/orders.php',customer,draft)).http,409);
});

test('An old checkout tab can still submit a UTR but cannot report paid',async t=>{
    const {api,seed}=setup(t); seed();
    const temp=await api(verify,customer,{...claim,review_version:1});
    assert.equal(temp.http,202);
    assert.equal(temp.accepted,true);
    assert.equal(temp.verified,false);
    assert.equal(temp.success,false);
    assert.equal((await api(status)).review_status,'under_review');
});
test('Never issue another QR for a reversed stock hold, mismatched ledger or returned UTR',async t=>{
    const {api,seed,run}=setup(t); seed();
    run("UPDATE stock_reservations SET status='released'");
    assert.equal((await api(init,customer,claim)).http,409);
    run("UPDATE stock_reservations SET status='held'");
    run("UPDATE payment_transactions SET amount=99.99");
    assert.equal((await api(init,customer,claim)).http,409);
    run("UPDATE payment_transactions SET amount=100,status='rejected'");
    assert.equal((await api(init,customer,claim)).http,409);
});
test('No hard-coded receiving address if merchant settings are missing',async t=>{
    const {api,seed,run}=setup(t); seed();
    run("UPDATE payment_gateways SET config_json='{}' WHERE gateway_key='upi_direct'");
    run("UPDATE settings SET value='' WHERE key_name='upi_id'");
    assert.equal((await api(init,customer,claim)).http,503);
});

const trackPath = '/api/orders.php?order_number='+order+'&phone=0000000000';
const visitor = {sid:'tracking-visitor', isAdmin:false};
test('Direct UPI tracking exposes only the review status and shipping fields, never bank or session credentials',async t=>{
    const {api,seed,run}=setup(t);
    seed();
    run("UPDATE orders SET session_id='private-session', customer_email='private@example.invalid', shipping_address='Private Road'");
    assert.equal((await api(trackPath.replace('0000000000','0000000001'),visitor)).http,404);
    assert.equal((await api(trackPath,visitor)).order.upi_review_status,'awaiting_utr');
    assert.equal((await api(verify,visitor,claim)).http,404);
    assert.equal((await api(verify,customer,claim)).review_status,'under_review');
    const pending=(await api(trackPath,visitor)).order;
    assert.equal(pending.upi_review_status,'under_review');
    assert.equal(pending.payment_status,'pending');
    assert.equal((await api(ledger,admin,approval)).verified,true);
    const confirmed=(await api(trackPath,visitor)).order;
    assert.equal(confirmed.upi_review_status,'confirmed');
    assert.equal(confirmed.payment_status,'paid');
    for (const record of [pending,confirmed]){
        for(const key of ['utr_reference','gateway_payment_id','session_id','customer_phone','customer_email','shipping_address','customer_id','customer_name']){
            assert.equal(Object.hasOwn(record,key),false,key);
        }
        assert.ok(!JSON.stringify(record).includes(utr));
    }
});
test('Tracking requires matching ledger entries before a Direct UPI payment can be presented as confirmed',async t=>{
    const {api,seed,run}=setup(t);seed();
    run("UPDATE orders SET payment_status='paid'");
    const card=(await api(trackPath,visitor)).order;
    assert.equal(card.upi_review_status,'hold');
    assert.equal(card.payment_status,'unverified');
    run("UPDATE orders SET payment_status='pending', order_state='cancelled'");
    assert.equal((await api(trackPath,visitor)).order.upi_review_status,'hold');
});
test('Only the buyer may review an account-bound UPI order even if two accounts have the same phone',async t=>{
    const {api,seed}=setup(t);seed();
    const list='/api/orders.php?action=my_orders';
    const details='/api/orders.php?action=details&order_number='+order;
    const samePhone={...other,user:{...other.user,phone:'0000000000'}};
    for (const nonOwner of [other,samePhone]) {
        assert.equal((await api(list,nonOwner)).orders.length,0);
        assert.equal((await api(details,nonOwner)).http,403);
        assert.equal((await api(verify,nonOwner,claim)).http,404);
    }
    assert.equal((await api(list,customer)).orders[0].order_number,order);
    assert.equal((await api(details,customer)).http,200);
});
test('COD remains a shipping lookup with no UPI review flow',async t=>{
    const {api,seed,run}=setup(t);seed();
    run("UPDATE orders SET payment_method='cod'");
    const card=(await api(trackPath,visitor)).order;
    assert.equal(card.payment_method,'cod');
    assert.equal(card.upi_review_status,undefined);
});

test('The phone-free tracking route requires the original buyer and a Direct UPI order',async t=>{
    const {api,seed,run}=setup(t);seed();
    const target='/api/orders.php?action=track_upi&order_number='+order;
    assert.equal((await api(target,visitor)).http,401);
    assert.equal((await api(target+'&phone=0000000000',other)).http,404);
    assert.equal((await api(target,customer)).order.upi_review_status,'awaiting_utr');
    run("UPDATE orders SET payment_method='cod'");
    assert.equal((await api(target,customer)).http,404);
});

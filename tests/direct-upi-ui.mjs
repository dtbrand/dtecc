// Optional DOM integration test. Node 24 --experimental-vm-modules with linkedom/worker.
import { parseHTML } from 'linkedom/worker';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { setup,customer,admin,utr,ledger,approval,order } from './direct-upi-fixture.mjs';
import { signToken } from '../cloudflare/lib/utils.js';

const file = (name) => readFileSync(new URL('../'+name,import.meta.url),'utf8');
async function until(condition,desc) {
    for(let i=0;i<160;i++) { if (condition()) return; await sleep(15); }
    assert.fail(desc);
}
function storage() {
    const data = new Map();
    return {getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,v), removeItem:k=>data.delete(k)};
}
async function surface(t, fixture, role, saved=storage(), accountLink='') {
    const staff=role===admin;
    const {document,Event,CustomEvent}=parseHTML(file(staff?'cloudflare/admin_pages/payments/pending.html':accountLink?'cloudflare/pages/account.html':'cloudflare/pages/shop.html'));
    const get = id => document.getElementById(id);
    const location = new URL(accountLink || (staff?'/admin/payments/pending.php':'/shop'), 'https://example.invalid');
    const token=await signToken({sid:role.sid,exp:Date.now()+60000},fixture.env.SESSION_SECRET);
    const requests=[], intervals=[], timeouts=[];
    const target=new EventTarget();
    let offline=false;
    const fetch = async (path,options={})=>{
        requests.push(path);
        if (offline) throw new Error('Offline');
        assert.ok(path.startsWith('/api/'));
        if(path==='/api/cart.php') return Response.json({success:true});
        const body = options.body instanceof URLSearchParams ? Object.fromEntries(options.body) :
            options.body ? JSON.parse(options.body) : undefined;
        const {http,...data}=await fixture.api(path,role,body,false,options.headers);
        return Response.json(data,{status:http});
    };
    const localStorage = storage();
    const cart=[{id:1,qty:1,price:1}];
    localStorage.setItem('dtbrands_cart',JSON.stringify(cart));
    const window = { location, document, cartState:cart, DT_CSRF_TOKEN:token, DT_ADMIN_CSRF_TOKEN:token,
        DT_LOGGED_USER:role.user, addEventListener:target.addEventListener.bind(target), dispatchEvent:()=>true,
        __dtHydratorModules:{},confirm:()=>true,
        __dtHydratorCore:{path:location.pathname,esc:s=>String(s),RUPEE_SVG:'INR ', apiJson:async p=>(await fetch(p)).json()}
    };
    const context = vm.createContext({
        document,window, CustomEvent,sessionStorage:saved,localStorage,location,crypto,navigator:{userAgent:'Test'},
        URL,URLSearchParams,AbortController,fetch,console,
        setInterval:(f,ms)=>{const h=setInterval(f,ms);h.unref();intervals.push(h);return h;},clearInterval,
        setTimeout:(f,ms)=>{const h=setTimeout(f,ms);h.unref();timeouts.push(h);return h;},clearTimeout
    });
    if(!staff){
        for (const [id,value] of Object.entries({coFullName:'Test buyer',coWhatsApp:'0000000000',
            coPincode:'000000',coCity:'Test City',coState:'Gujarat',coAddress:'Test Address'})) {
            Object.defineProperty(get(id),'value',{writable:true,value});
        }
        if (!accountLink) get('checkoutBackdrop').classList.add('active');
    } else {
        // LinkeDOM does not implement native dialog methods or named form controls.
        const proto=Object.getPrototypeOf(document.createElement('dialog'));
        if (!proto.showModal) proto.showModal=function(){this.open=true;};
        if (!proto.close) proto.close=function(){this.open=false;};
        const formProto=Object.getPrototypeOf(document.createElement('form'));
        if (!('elements' in formProto)) Object.defineProperty(formProto,'elements',{
            get(){return Object.fromEntries([...this.querySelectorAll('input')].map(e=>[e.name,e]));}
        });
    }
    const source = file(staff?'cloudflare/admin-modules/upi-review.js':'assets/js/dt-shared-checkout-modal.js');
    const script=new vm.Script(source,{importModuleDynamically:async name=>{
        assert.equal(name,'/assets/vendor/upi-qr/qrcode-2.0.4.mjs');
        return import('../assets/vendor/upi-qr/qrcode-2.0.4.mjs');
    }});
    script.runInContext(context);
    if (!staff) document.dispatchEvent(new Event('DOMContentLoaded'));
    const stop=()=>{intervals.forEach(clearInterval);timeouts.forEach(clearTimeout);};
    t.after(stop);
    if (accountLink) {
        const template = file('cloudflare/pages/account.html');
        const start = template.indexOf('var dtCustOrderPollTimer');
        const end = template.indexOf('window.cancelCustomerOrder = function',start);
        assert.ok(start > 0 && end > start);
        new vm.Script(template.slice(start,end)).runInContext(context);
        window.loadCustomerLiveOrders('');
    }
    return {get,window,document,requests,saved,localStorage,stop,emit:event=>target.dispatchEvent(new globalThis.Event(event)),offline:v=>{offline=v;}};
}

test('Shop → submit UTR → CSV suggestion → admin confirms credit → customer auto-success exactly once',async t=>{
    const fixture=setup(t);
    fixture.run("UPDATE products SET retail_price=1, stock_qty=5 WHERE id=1");
    const app=await surface(t,fixture,customer);
    app.get('coPlaceOrderBtn').click();
    await until(()=>app.get('dtUpiState') && app.get('coUpiDynamicQrImg').src.length > 300,'QR missing');
    assert.equal(app.get('coSuccessOverlay').classList.contains('active'),false);
    assert.equal(app.requests.filter(p=>p==='/api/orders.php').length,1);
    app.get('coUpiUtrInput').value=utr;
    await app.window.submitUpiUtr();
    assert.match(app.get('dtUpiState').textContent,/Reference received/);
    assert.equal(app.get('coSuccessOverlay').classList.contains('active'),false);
    assert.equal(app.get('coUpiQrSection').style.display,'none');
    assert.ok(app.localStorage.getItem('dtbrands_cart'));
    assert.ok(!app.saved.getItem('dt.upi.review.v2').includes(utr));
    const row=fixture.one("SELECT * FROM orders WHERE customer_id=41");
    const staff=await surface(t,fixture,admin);
    const query=s=>staff.document.querySelector(s);
    await until(()=>query('[data-review]'),'Admin queue did not show UTR');
    const csv=query('input[type=file][accept=".csv,text/csv"]');
    const contents='UTR,Credit,Order\n'+utr+','+row.total_amount+','+row.order_number;
    csv.files=[{size:100,text:async()=>contents}];
    await csv.onchange();
    assert.match(query('.adm-table tbody').textContent,/CSV match/);
    assert.equal(staff.requests.filter(p=>p===ledger).length,0);
    query('[data-review]').click();
    const form=query('dialog form');
    assert.equal(form.elements.utr.value, utr);
    assert.equal(form.elements.amount.value,String(row.total_amount));
    form.elements.checkedCredit.checked=true;
    form.onsubmit({preventDefault(){}});
    await until(()=>fixture.one('SELECT payment_status FROM orders WHERE customer_id=41').payment_status==='paid','Bank approval failed');
    await sleep(30);
    app.emit('focus');
    await until(()=>app.get('coSuccessOverlay').classList.contains('active'),'Waiting for buyer confirmation');
    app.emit('online');
    await sleep(40);
    assert.equal(app.saved.getItem('dt.upi.review.v2'),null);
    assert.equal(app.requests.filter(p=>p==='/api/cart.php').length,1);
    assert.equal(app.requests.filter(p=>p==='/api/payment/create_order.php').length,1);
    assert.equal(staff.requests.filter(p=>p===ledger).length,1);
    assert.equal(app.localStorage.getItem('dtbrands_cart'),null);
    assert.doesNotMatch(decodeURIComponent(app.get('coSuccessWhatsAppLink').href),/upi:\/\/pay/);
});

test('Restored same-tab pending order waits through offline errors and preserves a changed cart',async t=>{
    const fixture=setup(t); fixture.seed();
    const saved=storage();
    saved.setItem('dt.upi.review.v2',JSON.stringify({number:order,amount:100,placed:Date.now(),cartKey:'different',owner:'41',path:'/shop'}));
    const app=await surface(t,fixture,customer,saved);
    await until(()=>app.get('dtUpiState')?.textContent.includes('After paying'),'Recovery missing');
    assert.equal(app.get('coUpiQrSection').style.display,'none');
    app.offline(true);app.emit('focus');
    await until(()=>app.get('dtUpiState').textContent.includes('Reconnect'),'No offline message');
    assert.ok(!app.get('coSuccessOverlay').classList.contains('active'));
    assert.equal((await fixture.api(ledger,admin,approval)).verified,true);
    app.offline(false);app.emit('online');
    await until(()=>app.get('coSuccessOverlay').classList.contains('active'),'No reconnect recovery');
    assert.ok(app.localStorage.getItem('dtbrands_cart'));
    assert.ok(!app.requests.includes('/api/cart.php'));
    assert.ok(!app.requests.includes('/api/payment/create_order.php'));
});

test('My Orders can submit missing UTR on an existing order without issuing a QR or changing the cart',async t=>{
    const fixture=setup(t);fixture.seed();
    const app=await surface(t,fixture,customer);
    app.window.DT_CUSTOMER_ORDERS=[{order_number:order,payment_method:'direct_upi'}];
    await app.window.reviewCustomerUpi(0);
    await until(()=>app.get('dtUpiState')?.textContent.includes('After paying'),'Order review did not open');
    assert.equal(app.get('dtUpiReopen').style.display,'none');
    assert.equal(app.get('coUpiQrSection').style.display,'none');
    app.get('coUpiUtrInput').value=utr;
    await app.window.submitUpiUtr();
    assert.equal(fixture.one('SELECT payment_status FROM orders WHERE order_number=?',order).payment_status,'pending');
    assert.equal(fixture.one('SELECT utr_reference FROM orders WHERE order_number=?',order).utr_reference,utr);
    await sleep(50);
    assert.equal((await fixture.api(ledger,admin,approval)).verified,true);
    app.emit('focus');
    await until(()=>app.get('coSuccessOverlay').classList.contains('active'),'No confirmation in review');
    assert.ok(app.localStorage.getItem('dtbrands_cart'));
    assert.ok(!app.requests.includes('/api/cart.php'));
    assert.ok(!app.requests.includes('/api/payment/create_order.php'));
    assert.ok(!app.requests.includes('/api/orders.php'));
});
test('CSV with a repeated UTR or a mismatched amount cannot suggest a match or cause a write',async t=>{
    const fixture=setup(t);fixture.seed();
    const staff=await surface(t,fixture,admin);
    await until(()=>staff.document.querySelector('[data-review]'),'Missing review');
    const input=staff.document.querySelector('input[type=file][accept=".csv,text/csv"]');
    for(const text of [utr+',101,'+order,utr+',100,'+order+'\n'+utr+',100,'+order,utr+',100,']){
        input.files=[{size:100,text:async()=>'UTR,Credit,Order\n'+text}];
        await input.onchange();
        assert.doesNotMatch(staff.document.querySelector('.adm-table tbody').textContent,/CSV match/);
    }
    assert.ok(!staff.requests.includes(ledger));
    assert.equal(fixture.one('SELECT payment_status FROM orders WHERE order_number=?',order).payment_status,'pending');
});

async function trackSurface(fixture,buyer=null) {
    const html=file('cloudflare/pages/track.html');
    const {document,Event}=parseHTML(html);
    const location=new URL('https://example.invalid/track?order_number='+order+(buyer?'&upi=1':'&phone=0000000000'));
    const target=new EventTarget();
    const window={location,addEventListener:target.addEventListener.bind(target),
        history:{replaceState:(state,title,url)=>{location.href=new URL(url,location).href;}}};
    const fetch=async path=>{
        assert.ok(path.startsWith('/api/orders.php?'));
        if(buyer) assert.ok(path.includes('action=track_upi') && !path.includes('phone='));
        const {http,...data}=await fixture.api(path,buyer || {sid:'tracking-visitor',isAdmin:false});
        return Response.json(data,{status:http});
    };
    const source=Array.from(document.querySelectorAll('script')).find(s=>s.textContent.includes('function renderDynamicOrder'));
    assert.ok(source);
    new vm.Script(source.textContent).runInNewContext({document,window,fetch,URLSearchParams,setInterval:()=>1});
    document.dispatchEvent(new Event('DOMContentLoaded'));
    const get=id=>document.getElementById(id);
    await until(()=>get('dtTrackDynamicCard').textContent.trim(),'Tracking card missing');
    return {get,location,online:()=>target.dispatchEvent(new globalThis.Event('online'))};
}

test('Track order → My Orders → claim → confirmation shows on both screens without repaying',async t=>{
    const fixture=setup(t);fixture.seed();
    const tracker=await trackSurface(fixture);
    const card=tracker.get('dtTrackDynamicCard');
    assert.doesNotMatch(card.textContent,/Order Confirmed/i);
    assert.match(card.textContent,/Payment confirmation pending/);
    assert.ok(!tracker.location.search.includes('phone'));
    const link=tracker.get('dtTrackUpiReview').getAttribute('href');
    const url=new URL(link,'https://example.invalid');
    assert.equal(url.pathname,'/account.php');
    assert.equal(url.searchParams.get('upi_review'),order);
    assert.equal(url.searchParams.get('stay'),'1');
    assert.ok(!link.includes('0000000000')&&!link.includes(utr));
    const app=await surface(t,fixture,customer,storage(),link);
    await until(()=>app.get('dtUpiState')?.textContent.includes('After paying'),'My Orders did not load the original checkout');
    assert.match(app.get('dashOrdersList').textContent,/PAYMENT PENDING/);
    assert.equal(app.get('coUpiQrSection').style.display,'none');
    assert.equal(app.get('dtUpiReopen').style.display,'none');
    app.get('coUpiUtrInput').value=utr;
    await app.window.submitUpiUtr();
    tracker.online();
    await until(()=>card.textContent.includes('UTR received'),'Tracking did not show pending review');
    assert.equal(tracker.get('dtTrackUpiReview'),null);
    assert.doesNotMatch(card.textContent,/Order Confirmed/i);
    assert.equal((await fixture.api(ledger,admin,approval)).verified,true);
    tracker.online();app.emit('focus');
    await until(()=>card.textContent.includes('Payment confirmed'),'Tracking did not confirm');
    await until(()=>app.get('coSuccessOverlay').classList.contains('active'),'My Orders did not update');
    assert.match(card.textContent,/Order Confirmed/i);
    assert.ok(!card.textContent.includes(utr));
    assert.ok(!app.requests.includes('/api/payment/create_order.php'));
    assert.ok(!app.requests.includes('/api/orders.php'));
    assert.ok(!app.requests.includes('/api/cart.php'));
    assert.ok(app.localStorage.getItem('dtbrands_cart'));
});

test('A previously opened tracking link does not permit a different signed-in user to submit',async t=>{
    const fixture=setup(t);fixture.seed();
    const tracker=await trackSurface(fixture);
    const link=tracker.get('dtTrackUpiReview').getAttribute('href');
    const app=await surface(t,fixture,{sid:'someone-else',user:{id:43}},storage(),link);
    await until(()=>app.get('coUpiNoticeBanner')?.textContent.includes('original account'),'Expected account notice');
    assert.ok(!app.get('coUpiModalOverlay').classList.contains('active'));
    assert.ok(!app.requests.includes('/api/payment/verify.php'));
    assert.ok(!app.requests.includes('/api/payment/create_order.php'));
});

test('Returned or already paid references change the actions available in tracking and My Orders',async t=>{
    const fixture=setup(t);fixture.seed();
    const tracker=await trackSurface(fixture);
    const link=tracker.get('dtTrackUpiReview').getAttribute('href');
    const app=await surface(t,fixture,customer,storage(),link);
    await until(()=>app.get('dtUpiState')?.textContent.includes('After paying'),'Missing reference prompt');
    app.get('coUpiUtrInput').value=utr;
    await app.window.submitUpiUtr();
    assert.equal((await fixture.api(ledger,admin,{...approval,action:'reject_utr'})).review_status,'rejected');
    tracker.online();
    await until(()=>tracker.get('dtTrackPayment').textContent.includes('correct it'),'No correction link');
    assert.ok(tracker.get('dtTrackUpiReview'));
    assert.equal((await fixture.api(ledger,admin,{...approval,utr_reference:'989898989898'})).verified,true);
    const revisit=await surface(t,fixture,customer,storage(),link);
    await until(()=>revisit.get('coUpiNoticeBanner')?.textContent.includes('already confirmed'),'No paid notice');
    assert.ok(!revisit.get('coUpiModalOverlay').classList.contains('active'));
    assert.ok(!revisit.requests.includes('/api/payment/create_order.php'));
});

test('Signed-in buyers can follow their tracking link without exposing a different delivery number',async t=>{
    const fixture=setup(t);fixture.seed();
    const buyer={...customer,user:{...customer.user,phone:'0000000099'}};
    const tracker=await trackSurface(fixture,buyer);
    const url=tracker.get('dtTrackUpiReview').getAttribute('href');
    assert.ok(url.includes(order));
    assert.ok(!url.includes('phone'));
    assert.equal((await fixture.api(ledger,admin,approval)).verified,true);
    tracker.online();
    await until(()=>tracker.get('dtTrackPayment').textContent.includes('Payment confirmed'),'No owner-only refresh');
});

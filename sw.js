/**
 * sw.js — DT Brand's PWA Service Worker v17 (PWA V4: Real Same-Storefront Offline Views)
 *
 * Guarantees:
 * - Serves REAL server-rendered isolated guest DT Brand views (Home, Shop, visited Products) offline
 *   via `/__dt-pwa/v4/view` stored in `VIEWS_CACHE` (18 views, 16 MiB, 3 MB/page, 7 days, product eviction first).
 * - Never shows a separate dark parallel catalog grid when saved storefront views exist.
 * - Never caches authenticated responses, /api/*, /admin*, Range, videos, HLS playlists, or signed URLs.
 * - Generous deadlines (10s online / 8s Save-Data) eliminate false-offline screens on normal 2-6s mobile loads.
 * - Safe upgrade: retires only obsolete `dt-brands-*` caches; leaves drafts & unrelated caches untouched.
 */
const SHELL_CACHE = 'dt-brands-shell-v19';
const MEDIA_CACHE = 'dt-brands-media-v19';
const HTML_CACHE = 'dt-brands-html-v19';
const VIEWS_CACHE = 'dt-brands-views-v19';
const VALID_CACHES = [SHELL_CACHE, MEDIA_CACHE, HTML_CACHE, VIEWS_CACHE];

const MAX_MEDIA_ENTRIES = 240;
const MAX_MEDIA_BYTES = 24 * 1024 * 1024;
const MAX_MEDIA_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_HTML_ENTRIES = 40;
const MAX_VIEWS_ENTRIES = 18;
const MAX_VIEWS_BYTES = 16 * 1024 * 1024;
const MAX_VIEW_PAGE_BYTES = 3 * 1024 * 1024;
const VIEW_REFRESH_AGE_MS = 15 * 60 * 1000;
const NAV_TIMEOUT_MS = 10000;
const NAV_TIMEOUT_SAVE_DATA_MS = 8000;

const CORE_PRECACHE_REQUIRED = [
    '/assets/images/no-image.svg',
    '/manifest.json',
    '/manifest.json?v=5',
];
const CORE_PRECACHE_OPTIONAL = [
    '/assets/images/icon-192.png?v=3',
    '/assets/images/icon-512.png?v=3',
    '/assets/images/icon-maskable-512.png?v=3',
    '/assets/images/logo.webp',
    '/assets/js/dt-saved-view.js?v=v4d',
];

const OFFLINE_APP_HTML = String.raw`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#14110E">
<title>Offline · DT Brand</title>
<style>
:root{color-scheme:dark light;--bg:#14110E;--surface:#1E1914;--card:#241E18;--gold:#F2BC55;--silver:#DDE6F3;--muted:#B6AD9B;--border:rgba(242,188,85,0.28);}
*{box-sizing:border-box;}
body{margin:0;min-height:100dvh;background:var(--bg);color:#FAF5E8;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:0 0 calc(24px + env(safe-area-inset-bottom));}
.top{position:sticky;top:0;z-index:10;background:rgba(20,17,14,0.94);backdrop-filter:blur(8px);border-bottom:1px solid var(--border);padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;}
.brand{font-weight:800;font-size:16px;color:var(--gold);letter-spacing:.02em;text-decoration:none;}
.pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:rgba(242,188,85,0.14);border:1px solid var(--border);color:#F8E8B8;font-size:11px;font-weight:700;white-space:nowrap;}
.dot{width:7px;height:7px;border-radius:50%;background:#F59E0B;}
.wrap{max-width:960px;margin:0 auto;padding:14px;}
.banner{background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:12px 14px;margin-bottom:12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;}
.banner-title{font-size:13.5px;font-weight:800;color:#FAF5E8;}
.banner-sub{font-size:12px;color:var(--muted);margin-top:2px;}
.actions{display:flex;gap:8px;flex-wrap:wrap;}
.btn{appearance:none;border:none;border-radius:999px;padding:9px 16px;min-height:40px;font-weight:800;font-size:12.5px;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;touch-action:manipulation;}
.btn-gold{background:linear-gradient(135deg,#F2BC55,#D9A13B);color:#14110E;}
.btn-ghost{background:transparent;color:var(--silver);border:1px solid rgba(221,230,243,0.3);}
.controls{display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;}
.search{flex:1;min-width:180px;height:42px;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:#FAF5E8;padding:0 12px;font-size:14px;}
.chips{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;margin-bottom:10px;scrollbar-width:none;}
.chips::-webkit-scrollbar{display:none;}
.chip{flex:0 0 auto;border:1px solid var(--border);background:var(--surface);color:var(--silver);border-radius:999px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;min-height:34px;}
.chip.active{background:var(--gold);color:#14110E;border-color:var(--gold);}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}
@media(min-width:640px){.grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;}}
@media(min-width:900px){.grid{grid-template-columns:repeat(4,minmax(0,1fr));}}
.card{background:var(--card);border:1px solid rgba(242,188,85,0.2);border-radius:12px;overflow:hidden;text-decoration:none;color:inherit;display:flex;flex-direction:column;}
.thumb{width:100%;aspect-ratio:3/4;object-fit:cover;background:#120F0B;display:block;}
.body{padding:9px 10px;display:flex;flex-direction:column;gap:3px;}
.cat{font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--gold);}
.name{font-size:12.5px;font-weight:700;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
.note{font-size:10.5px;color:var(--muted);margin-top:2px;}
.detail{background:var(--card);border:1px solid var(--border);border-radius:16px;overflow:hidden;display:grid;grid-template-columns:1fr;gap:0;}
@media(min-width:680px){.detail{grid-template-columns:minmax(0,360px) 1fr;}}
.detail img{width:100%;aspect-ratio:3/4;object-fit:cover;background:#120F0B;display:block;}
.detail-body{padding:18px;display:flex;flex-direction:column;gap:10px;}
.warn{background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.45);border-radius:10px;padding:10px 12px;font-size:12.5px;color:#FDE68A;line-height:1.45;}
.empty{background:var(--surface);border:1px dashed var(--border);border-radius:16px;padding:28px 20px;text-align:center;}
.empty h2{margin:0 0 8px;font-size:18px;color:var(--gold);}
.empty p{margin:0 0 16px;font-size:13.5px;color:var(--muted);line-height:1.5;}
.meta-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.meta-box{background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:8px 10px;}
.meta-k{font-size:10px;text-transform:uppercase;color:var(--muted);letter-spacing:.05em;}
.meta-v{font-size:12.5px;font-weight:700;color:#FAF5E8;margin-top:2px;}
</style>
</head>
<body>
<header class="top">
  <a class="brand" href="/shop">DT Brand</a>
  <span class="pill"><span class="dot"></span>Offline · Showing saved items</span>
</header>
<main class="wrap" id="app">
  <div class="empty"><h2>Offline · Loading saved items</h2><p>Checking items saved on this device…</p></div>
</main>
<script>
(function(){
  var DB_NAME='dt_pwa_offline_v1',STORE_PRODS='public_products',STORE_META='meta';
  var app=document.getElementById('app');
  function esc(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
  function fmtTime(ts){if(!ts)return'';try{return new Date(Number(ts)).toLocaleString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});}catch(e){return'';}}
  function openDb(){return new Promise(function(res,rej){if(!window.indexedDB){rej(new Error('no_idb'));return;}var r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=function(){var db=r.result;if(!db.objectStoreNames.contains(STORE_PRODS))db.createObjectStore(STORE_PRODS,{keyPath:'id'});if(!db.objectStoreNames.contains(STORE_META))db.createObjectStore(STORE_META,{keyPath:'key'});if(!db.objectStoreNames.contains('draft_ops'))db.createObjectStore('draft_ops',{keyPath:'op_id'});};r.onsuccess=function(){res(r.result);};r.onerror=function(){rej(r.error||new Error('idb_err'));};});}
  function readAll(){
    var fallback={items:[],legacyCount:0,updatedAt:0,draftCount:0};
    var idbPromise=openDb().then(function(db){return new Promise(function(res){var out={items:[],legacyCount:0,updatedAt:0,draftCount:0};try{var tx=db.transaction([STORE_PRODS,STORE_META,'draft_ops'],'readonly');var rp=tx.objectStore(STORE_PRODS).getAll();rp.onsuccess=function(){var all=Array.isArray(rp.result)?rp.result:[];var v2=all.filter(function(x){return x&&x.public_v===2;});out.legacyCount=all.length-v2.length;out.items=v2.sort(function(a,b){return (Number(b.viewed||0)-Number(a.viewed||0))||(Number(b.saved_at||0)-Number(a.saved_at||0));}).slice(0,120);};var rm=tx.objectStore(STORE_META).get('catalog_updated_at');rm.onsuccess=function(){out.updatedAt=rm.result?Number(rm.result.value||0):0;};var rd=tx.objectStore('draft_ops').getAll();rd.onsuccess=function(){var ops=Array.isArray(rd.result)?rd.result:[];var curPart='';try{curPart=localStorage.getItem('dt_last_identity_key')||'';}catch(e){}out.draftCount=curPart?ops.filter(function(o){return o&&o.partition===curPart;}).length:0;};tx.oncomplete=function(){res(out);};tx.onerror=function(){res(out);};}catch(e){res(out);}});}).catch(function(){return fallback;});
    // Fail-open after 1.2s so IndexedDB stalls on Android Chrome NEVER freeze on "Loading saved items"
    var timeoutPromise=new Promise(function(res){setTimeout(function(){res(fallback);},1200);});
    return Promise.race([idbPromise,timeoutPromise]);
  }
  function maybeAutoRecover(){
    if(navigator.onLine===false)return;
    try{
      var last=Number(sessionStorage.getItem('dt_off_auto_retry_ts')||0);
      if(last&&Date.now()-last<10000)return;
      sessionStorage.setItem('dt_off_auto_retry_ts',String(Date.now()));
    }catch(e){return;}
    setTimeout(function(){
      fetch('/api/health.php',{cache:'no-store',credentials:'same-origin'})
        .then(function(r){
          var ct=String((r&&r.headers&&r.headers.get('content-type'))||'').toLowerCase();
          if(!r||!r.ok||ct.indexOf('application/json')===-1)return null;
          return r.json().catch(function(){return null;});
        })
        .then(function(d){if(d&&d.ok===true){location.replace(location.href);}})
        .catch(function(){});
    },600);
  }
  function parsePendingDraftCount(idbCount){var fb=0;try{var raw=localStorage.getItem('dtbrands_pending_ops_count');fb=Math.max(0,Number(raw||0));}catch(e){fb=0;}return Math.max(fb,Number(idbCount||0));}
  function renderCatalog(items,updatedAt,notice,extra){
    extra=extra||{};
    var tsTxt=updatedAt?'Last updated: '+fmtTime(updatedAt):'Saved public preview';
    var draftN=parsePendingDraftCount(extra.draftCount);
    var draftTxt=draftN>0?' · '+draftN+' change'+(draftN===1?'':'s')+' saved on this device · Sync pending':'';
    if(!items.length){
      var emptyMsg=extra.legacyCount>0?'Older product previews need one connected refresh to upgrade. Your saved drafts remain untouched.':'Connect to the internet once to save DT Brand products for offline browsing.';
      app.innerHTML='<div class="empty"><h2>'+(extra.legacyCount>0?'Refresh needed for saved items':'No saved items yet')+'</h2><p>'+esc(emptyMsg+draftTxt)+'</p><div class="actions" style="justify-content:center;"><button class="btn btn-gold" onclick="location.reload()">Reconnect &amp; Retry</button></div></div>';
      return;
    }
    var cats=['All'];items.forEach(function(p){var c=String(p.category||'').trim();if(c&&cats.indexOf(c)===-1)cats.push(c);});
    var state={q:'',cat:'All'};
    function draw(){
      var q=state.q.toLowerCase().trim();
      var filt=items.filter(function(p){
        if(state.cat!=='All'&&String(p.category||'').toLowerCase()!==state.cat.toLowerCase())return false;
        if(!q)return true;
        return (String(p.name||'')+' '+String(p.category||'')+' '+String(p.subcategory||'')+' '+String(p.fabric||'')).toLowerCase().indexOf(q)!==-1;
      });
      var grid=document.getElementById('offGrid');
      if(!grid)return;
      if(!filt.length){grid.innerHTML='<div class="empty" style="grid-column:1/-1;"><h2>No matches in saved items</h2><p>Try a different search or category filter.</p></div>';return;}
      grid.innerHTML=filt.map(function(p){
        var img=p.image||'/assets/images/no-image.svg';
        var href='/product.php?id='+encodeURIComponent(p.id);
        return '<a class="card" href="'+esc(href)+'"><img class="thumb" src="'+esc(img)+'" alt="'+esc(p.name||'Product')+'" data-fb="/assets/images/no-image.svg"><div class="body"><div class="cat">'+esc(p.subcategory||p.category||'Collection')+'</div><div class="name">'+esc(p.name||'Saved Product')+'</div><div class="note">Price &amp; stock check when online</div></div></a>';
      }).join('');
      grid.querySelectorAll('img[data-fb]').forEach(function(im){im.addEventListener('error',function(){im.src=im.getAttribute('data-fb');},{once:true});});
    }
    app.innerHTML=(notice?'<div class="warn" style="margin-bottom:12px;">'+esc(notice)+'</div>':'')+
      '<div class="banner"><div><div class="banner-title">Offline · Showing '+items.length+' saved item'+(items.length===1?'':'s')+'</div><div class="banner-sub">'+esc(tsTxt+draftTxt)+'</div></div><div class="actions"><button class="btn btn-gold" onclick="location.reload()">Retry</button></div></div>'+
      '<div class="controls"><input id="offQ" class="search" type="search" placeholder="Search saved sarees, fabrics..." aria-label="Search saved items"></div>'+
      '<div class="chips" id="offCats">'+cats.map(function(c,i){return '<button type="button" class="chip'+(i===0?' active':'')+'" data-c="'+esc(c)+'">'+esc(c)+'</button>';}).join('')+'</div>'+
      '<div class="grid" id="offGrid"></div>';
    document.getElementById('offQ').addEventListener('input',function(e){state.q=e.target.value||'';draw();});
    document.getElementById('offCats').querySelectorAll('.chip').forEach(function(b){
      b.addEventListener('click',function(){
        state.cat=b.getAttribute('data-c')||'All';
        document.getElementById('offCats').querySelectorAll('.chip').forEach(function(x){x.classList.toggle('active',x===b);});
        draw();
      });
    });
    draw();
  }
  function renderProduct(p,updatedAt){
    var img=p.image||'/assets/images/no-image.svg';
    var rows=[['Category',p.category],['Subcategory',p.subcategory],['Fabric',p.fabric],['Weave',p.weave],['Color',p.color]].filter(function(r){return r[1];});
    app.innerHTML='<div class="banner"><div><div class="banner-title">Offline Preview</div><div class="banner-sub">'+(updatedAt?'Saved '+esc(fmtTime(updatedAt)):'Saved on this device')+'</div></div><div class="actions"><a class="btn btn-ghost" href="/shop">Browse saved items</a><button class="btn btn-gold" onclick="location.reload()">Retry</button></div></div>'+
      '<article class="detail"><img src="'+esc(img)+'" alt="'+esc(p.name||'Product')+'" id="offDetImg"><div class="detail-body">'+
      '<div class="cat">'+esc(p.subcategory||p.category||'DT Brand')+'</div>'+
      '<h1 style="margin:0;font-size:21px;line-height:1.25;">'+esc(p.name||'Saved Product')+'</h1>'+
      '<div class="warn">Offline preview — current price, discounts, stock availability, and ordering require an internet connection.</div>'+
      (rows.length?'<div class="meta-grid">'+rows.map(function(r){return '<div class="meta-box"><div class="meta-k">'+esc(r[0])+'</div><div class="meta-v">'+esc(r[1])+'</div></div>';}).join('')+'</div>':'')+
      '<div class="actions" style="margin-top:6px;"><button class="btn btn-gold" onclick="location.reload()">Check live price &amp; stock</button><a class="btn btn-ghost" href="/shop">Browse saved items</a></div>'+
      '</div></article>';
    var dImg=document.getElementById('offDetImg');if(dImg)dImg.addEventListener('error',function(){dImg.src='/assets/images/no-image.svg';},{once:true});
  }
  function renderUnseen(){
    app.innerHTML='<div class="empty"><h2>This item has not been saved offline.</h2><p>Connect to the internet to load this product details, current price, and availability.</p><div class="actions" style="justify-content:center;"><a class="btn btn-gold" href="/shop">Browse saved items</a><button class="btn btn-ghost" onclick="location.reload()">Retry</button></div></div>';
  }
  function renderSensitive(label,items,updatedAt,extra){
    var draftN=parsePendingDraftCount(extra&&extra.draftCount);
    var msg='Internet is required for '+label+'. Your safe bag and wishlist drafts remain saved on this device'+(draftN>0?' ('+draftN+' sync pending).':'.');
    renderCatalog(items,updatedAt,msg,extra);
  }
  var path=location.pathname||'/',qs=new URLSearchParams(location.search||'');
  var isProd=/^\/product(\.php)?$/i.test(path)||/^\/product\//i.test(path);
  var isSens=/^\/(account|login|register|checkout|payment|track|orders|wholesale|reseller|retailer)(\.php|\.html|\/)?$/i.test(path);
  readAll().then(function(data){
    maybeAutoRecover();
    var items=data.items||[];
    var extra={legacyCount:data.legacyCount||0,draftCount:data.draftCount||0};
    if(isSens){
      var lbl=/checkout|payment/i.test(path)?'checkout and payment':/track|order/i.test(path)?'live order tracking':/account|login|register/i.test(path)?'sign in and account access':'partner dashboards';
      renderSensitive(lbl,items,data.updatedAt,extra);
      return;
    }
    if(isProd){
      var pid=Number(qs.get('id')||0);
      var slugMatch=path.match(/^\/product\/([^\/?#]+)/i);
      var slug=slugMatch?decodeURIComponent(slugMatch[1]).toLowerCase():String(qs.get('slug')||'').toLowerCase();
      var found=items.find(function(x){
        if(pid>0&&Number(x.id)===pid)return true;
        if(slug&&String(x.slug||'').toLowerCase()===slug)return true;
        return false;
      });
      if(found)renderProduct(found,data.updatedAt);
      else renderUnseen();
      return;
    }
    renderCatalog(items,data.updatedAt,'',extra);
  });
})();
</script>
</body>
</html>`;

function isSignedOrPrivateUrl(url) {
    const s = url.search || '';
    return /(?:^|[?&])(?:X-Amz-|Signature=|Expires=|token=|sig=|auth=|key=)/i.test(s);
}

function isCacheablePublicResponse(res, requireImage) {
    if (!res || !res.ok || res.status !== 200) return false;
    const cc = String(res.headers.get('cache-control') || '').toLowerCase();
    if (cc.includes('no-store') || cc.includes('private')) return false;
    const cType = String(res.headers.get('content-type') || '').toLowerCase();
    if (requireImage) {
        if (!cType.startsWith('image/')) return false;
    } else if (cType.includes('mpegurl') || cType.startsWith('video/') || cType.startsWith('audio/')) {
        return false;
    }
    return true;
}

function isCacheablePublicHtml(res) {
    if (!isCacheablePublicResponse(res, false)) return false;
    const vary = String(res.headers.get('vary') || '').toLowerCase();
    if (vary.includes('cookie') || vary.includes('authorization')) return false;
    return true;
}

async function trimCache(cacheName, maxEntries, maxBytes, maxAgeMs) {
    try {
        const cache = await caches.open(cacheName);
        const keys = await cache.keys();
        const now = Date.now();
        const metas = [];
        for (let i = 0; i < keys.length; i++) {
            const req = keys[i];
            const res = await cache.match(req);
            if (!res) continue;
            const len = Number(res.headers.get('content-length') || 0) || 0;
            const dtHeader = res.headers.get('date');
            const cachedAt = dtHeader ? Date.parse(dtHeader) || now : now;
            if (maxAgeMs && now - cachedAt > maxAgeMs) {
                await cache.delete(req);
                continue;
            }
            metas.push({ req, len, cachedAt, idx: i });
        }
        let totalBytes = metas.reduce((s, m) => s + m.len, 0);
        let remaining = metas.slice();
        while (
            remaining.length > maxEntries ||
            (maxBytes > 0 && totalBytes > maxBytes && remaining.length > 0)
        ) {
            const oldest = remaining.shift();
            if (!oldest) break;
            await cache.delete(oldest.req);
            totalBytes -= oldest.len;
        }
    } catch {
        /* ignore quota or eviction errors */
    }
}

function offlineResponse(timedOut) {
    return new Response(OFFLINE_APP_HTML, {
        status: 200,
        headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'x-dt-offline-shell': timedOut ? 'v18-timeout' : 'v18-offline',
        },
    });
}

function canonicalViewKey(rawPath) {
    try {
        const u = new URL(String(rawPath || '/'), self.location.origin);
        if (u.origin !== self.location.origin) return null;
        const p = u.pathname;
        if (p === '/' || p === '/index.php' || p === '/index.html') return '/__dt_view__:/';
        if (p === '/shop' || p === '/shop.php') return '/__dt_view__:/shop';
        if (p === '/product' || p === '/product.php') {
            const id = u.searchParams.get('id');
            const slug = u.searchParams.get('slug');
            const sku = u.searchParams.get('sku');
            if (id && /^\d+$/.test(id)) return `/__dt_view__:/product.php?id=${id}`;
            if (slug) return `/__dt_view__:/product/${encodeURIComponent(slug.toLowerCase())}`;
            if (sku) return `/__dt_view__:/product.php?sku=${encodeURIComponent(sku.toLowerCase())}`;
            return null;
        }
        if (p.startsWith('/product/') && p.length > '/product/'.length) {
            return `/__dt_view__:/product/${encodeURIComponent(decodeURIComponent(p.slice('/product/'.length)).replace(/^\/+|\/+$/g, '').toLowerCase())}`;
        }
        return null;
    } catch {
        return null;
    }
}

async function trimViewsCache() {
    try {
        const cache = await caches.open(VIEWS_CACHE);
        const keys = await cache.keys();
        const now = Date.now();
        const entries = [];
        for (const req of keys) {
            const res = await cache.match(req);
            if (!res) continue;
            const tsRaw = res.headers.get('x-dt-saved-view-ts');
            const savedAt = tsRaw ? Date.parse(tsRaw) || now : now;
            if (now - savedAt > MAX_MEDIA_AGE_MS) {
                await cache.delete(req);
                continue;
            }
            const len = Number(res.headers.get('x-dt-view-bytes') || res.headers.get('content-length') || 0) || 0;
            const u = new URL(req.url);
            const isCore = u.pathname === '/__dt_view__:/' || u.pathname === '/__dt_view__:/shop';
            entries.push({ req, savedAt, len, isCore });
        }
        // Retire product snapshots BEFORE Home or Shop
        entries.sort((a, b) => (a.isCore === b.isCore ? a.savedAt - b.savedAt : a.isCore ? 1 : -1));
        let total = entries.reduce((s, e) => s + e.len, 0);
        while (entries.length > MAX_VIEWS_ENTRIES || (total > MAX_VIEWS_BYTES && entries.length > 0)) {
            const drop = entries.shift();
            if (!drop) break;
            total -= drop.len;
            await cache.delete(drop.req);
        }
    } catch {
        /* ignore eviction errors */
    }
}

async function prepareSavedView(rawPath) {
    const viewKey = canonicalViewKey(rawPath);
    if (!viewKey) return false;
    const targetPath = viewKey.slice('/__dt_view__:'.length);
    try {
        const cache = await caches.open(VIEWS_CACHE);
        const existing = await cache.match(viewKey);
        if (existing) {
            const tsRaw = existing.headers.get('x-dt-saved-view-ts');
            const savedAt = tsRaw ? Date.parse(tsRaw) || 0 : 0;
            if (savedAt && Date.now() - savedAt < VIEW_REFRESH_AGE_MS) return true;
        }
        const fetchUrl = `/__dt-pwa/v4/view?path=${encodeURIComponent(targetPath)}`;
        const res = await fetch(fetchUrl, {
            method: 'GET',
            credentials: 'omit',
            cache: 'no-store',
            headers: { 'X-DT-PWA-Saved-View': '1' },
        });
        if (!res || !res.ok || res.status !== 200) return false;
        if (res.headers.get('x-dt-pwa-saved-view') !== '1') return false;
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (!ct.includes('text/html')) return false;
        const html = await res.text();
        if (html.length > MAX_VIEW_PAGE_BYTES) return false;
        await cache.put(
            viewKey,
            new Response(html, {
                status: 200,
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': 'no-store',
                    'x-dt-pwa-saved-view': '1',
                    'x-dt-saved-view-ts': res.headers.get('x-dt-saved-view-ts') || new Date().toISOString(),
                    'x-dt-view-bytes': String(html.length),
                },
            })
        );
        await trimViewsCache();
        return true;
    } catch {
        return false;
    }
}

async function resolveOfflineView(url, timedOut) {
    const cache = await caches.open(VIEWS_CACHE);
    const key = canonicalViewKey(url.pathname + url.search);
    if (key) {
        const exact = await cache.match(key);
        if (exact) {
            return new Response(await exact.text(), {
                status: 200,
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': 'no-store',
                    'x-dt-pwa-saved-view': '1',
                    'x-dt-offline-shell': timedOut ? 'v18-saved-timeout' : 'v18-saved-view',
                },
            });
        }
    }
    const isProductReq = url.pathname === '/product' || url.pathname === '/product.php' || url.pathname.startsWith('/product/');
    if (isProductReq) {
        const fallbackView = (await cache.match('/__dt_view__:/shop')) || (await cache.match('/__dt_view__:/'));
        if (fallbackView) {
            const rawHtml = await fallbackView.text();
            const marked = rawHtml.replace(/<html\b([^>]*)>/i, '<html$1 data-dt-saved-missing="1">');
            return new Response(marked, {
                status: 200,
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': 'no-store',
                    'x-dt-pwa-saved-view': '1',
                    'x-dt-saved-missing-item': '1',
                    'x-dt-offline-shell': 'v18-saved-missing',
                },
            });
        }
    }
    const shell = await caches.open(SHELL_CACHE);
    const storedOffline = await shell.match('/__dt_offline__');
    if (storedOffline) {
        return new Response(await storedOffline.text(), {
            status: 200,
            headers: {
                'content-type': 'text/html; charset=utf-8',
                'cache-control': 'no-store',
                'x-dt-offline-shell': timedOut ? 'v18-timeout' : 'v18-offline',
            },
        });
    }
    return offlineResponse(timedOut);
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        (async () => {
            const cache = await caches.open(SHELL_CACHE);
            // Required core shell assets (fail install if missing so prior working SW stays intact)
            for (const u of CORE_PRECACHE_REQUIRED) {
                const res = await fetch(u, { cache: 'reload' });
                if (!res || !res.ok) throw new Error('Required precache failed: ' + u);
                await cache.put(u, res);
            }
            // Store self-contained offline fallback response in shell cache too
            await cache.put('/__dt_offline__', offlineResponse());
            // Optional icons/logo (also searchable from SHELL_CACHE during S08 offline lookup)
            await Promise.all(
                CORE_PRECACHE_OPTIONAL.map((u) =>
                    fetch(u, { cache: 'reload' })
                        .then((r) => (r && r.ok ? cache.put(u, r) : null))
                        .catch(() => null)
                )
            );
            // Do not force unconditional takeover mid-checkout; let clients claim safely on next navigation
            if (self.skipWaiting && !self.__dtHoldUpgrade) {
                await self.skipWaiting();
            }
        })()
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        Promise.all([
            caches
                .keys()
                .then((keys) =>
                    Promise.all(
                        keys
                            .filter((k) => k.startsWith('dt-brands-') && !VALID_CACHES.includes(k))
                            .map((k) => caches.delete(k))
                    )
                ),
            self.registration && self.registration.navigationPreload
                ? self.registration.navigationPreload.enable().catch(() => null)
                : Promise.resolve(),
        ]).then(() => self.clients.claim())
    );
});

self.addEventListener('message', (event) => {
    const data = event.data || {};
    if (data.type === 'DT_SW_SKIP_WAITING') {
        self.skipWaiting();
    } else if (data.type === 'DT_SW_PURGE_PRIVATE') {
        event.waitUntil(caches.delete(HTML_CACHE).catch(() => null));
    } else if (data.type === 'DT_SW_PREPARE_VIEW' && data.path) {
        event.waitUntil(prepareSavedView(data.path));
    }
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    // Never cache or intercept byte-range requests (video/audio streaming)
    if (req.headers.has('range')) return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;

    // 1. NEVER intercept API calls, admin pages, logout, payment callbacks, sw.js, or private/portal routes
    // (direct browser navigation guarantees zero wrong-page flash / stale fallback bounce)
    if (
        url.pathname.startsWith('/api/') ||
        url.pathname.startsWith('/admin') ||
        url.pathname === '/sw.js' ||
        /logout/i.test(url.pathname) ||
        /^\/(reseller|retailer|wholesale|account|cart|checkout|track|wishlist)(\.php|\.html|\/|$)/i.test(url.pathname) ||
        isSignedOrPrivateUrl(url)
    ) {
        return;
    }

    // 2. Storefront HTML navigations
    if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
        const isStaticPublicInfo = /^\/(about-us|contact|privacy|shipping|terms)(\.php|\.html|\/)?$/i.test(
            url.pathname
        );
        const saveData = req.headers.get('save-data') === 'on';
        const timeoutMs = saveData ? NAV_TIMEOUT_SAVE_DATA_MS : NAV_TIMEOUT_MS;

        event.respondWith(
            (async () => {
                // v18: Always try real network first (never short-circuit on flaky Android SW navigator.onLine===false).
                // True airplane mode rejects fetch() immediately -> instant fallback to saved view.
                // Single bounded deadline shared by event.preloadResponse AND fallback fetch (S04, S05)
                const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
                let timedOut = false;
                let timer = null;
                const withDeadline = async (taskFactory) => {
                    const deadline = new Promise((_, reject) => {
                        timer = setTimeout(() => {
                            timedOut = true;
                            if (controller) {
                                try { controller.abort(); } catch {}
                            }
                            reject(new Error('nav_timeout'));
                        }, timeoutMs);
                    });
                    try {
                        const res = await Promise.race([taskFactory(), deadline]);
                        if (timer) clearTimeout(timer);
                        return res;
                    } catch (err) {
                        if (timer) clearTimeout(timer);
                        throw err;
                    }
                };
                const fetchViaPreloadOrNetwork = async () => {
                    if (event.preloadResponse) {
                        const pre = await event.preloadResponse.catch(() => null);
                        if (pre) return pre;
                    }
                    if (timedOut) throw new Error('nav_timeout');
                    return fetch(req, controller ? { signal: controller.signal } : undefined);
                };

                // Role-independent public info pages: SWR with strict public/no-store/vary check (S04, S05, S12)
                if (isStaticPublicInfo) {
                    const cache = await caches.open(HTML_CACHE);
                    const cachedHtml = await cache.match(req);
                    const netFetch = (async () => {
                        try {
                            const fresh = await withDeadline(fetchViaPreloadOrNetwork);
                            if (isCacheablePublicHtml(fresh)) {
                                event.waitUntil(
                                    cache
                                        .put(req, fresh.clone())
                                        .then(() => trimCache(HTML_CACHE, MAX_HTML_ENTRIES, 0, MAX_MEDIA_AGE_MS))
                                        .catch(() => null)
                                );
                            }
                            return fresh;
                        } catch {
                            return cachedHtml || offlineResponse(timedOut);
                        }
                    })();
                    if (cachedHtml) {
                        event.waitUntil(netFetch);
                        return cachedHtml;
                    }
                    return netFetch;
                }

                // Dynamic / role-specific HTML (/, /shop, /product.php, cart, checkout, account, B2B):
                // Network-only when online (never caches personalized HTML); offline serves REAL saved guest storefront view!
                try {
                    return await withDeadline(fetchViaPreloadOrNetwork);
                } catch {
                    return resolveOfflineView(url, timedOut);
                }
            })()
        );
        return;
    }

    // 2b. Versioned manifest.json served offline from SHELL_CACHE (exact or ignoreSearch fallback)
    if (url.pathname === '/manifest.json') {
        event.respondWith(
            caches.open(SHELL_CACHE).then(async (cache) => {
                const exact = await cache.match(req);
                if (exact) return exact;
                try {
                    const fresh = await fetch(req);
                    if (isCacheablePublicResponse(fresh, false)) {
                        event.waitUntil(cache.put(req, fresh.clone()).catch(() => null));
                    }
                    return fresh;
                } catch {
                    const base = await cache.match('/manifest.json');
                    return base || Response.error();
                }
            })
        );
        return;
    }

    // 3. Static CSS, JS & Reels streams manifest: Stale-While-Revalidate (only cacheable public 200 responses)
    if (
        (url.pathname.startsWith('/assets/') && /\.(css|js)$/i.test(url.pathname)) ||
        url.pathname === '/assets/reels/streams.json'
    ) {
        event.respondWith(
            caches.open(SHELL_CACHE).then(async (cache) => {
                const cached = await cache.match(req);
                const netPromise = fetch(req)
                    .then((res) => {
                        if (isCacheablePublicResponse(res)) {
                            event.waitUntil(cache.put(req, res.clone()).catch(() => null));
                        }
                        return res;
                    })
                    .catch(() => cached || Response.error());
                if (cached) {
                    event.waitUntil(netPromise);
                    return cached;
                }
                return netPromise;
            })
        );
        return;
    }

    // 4. Static images, /media/* uploaded photos (STRICT image/* only; NEVER HLS/playlists/videos/signed/no-store/206): bounded Cache-First + SHELL_CACHE fallback (S08, S10, S11, S14)
    const isVideoOrPlaylist = /\.(mp4|webm|mov|m4v|ogv|ogg|m3u8|mpd|ts|m4s)(\?|$)/i.test(url.pathname);
    if (isVideoOrPlaylist) return;
    const isMediaPhoto = url.pathname.startsWith('/media/');
    if (isMediaPhoto || /\.(png|jpe?g|webp|svg|ico|woff2?)$/i.test(url.pathname)) {
        const isFont = /\.woff2?$/i.test(url.pathname);
        event.respondWith(
            (async () => {
                const mediaCache = await caches.open(MEDIA_CACHE);
                const cachedMedia = await mediaCache.match(req);
                if (cachedMedia) return cachedMedia;
                // S08: Also check SHELL_CACHE so freshly precached icons/logo serve offline on first request
                const shellCache = await caches.open(SHELL_CACHE);
                const cachedShell = await shellCache.match(req);
                if (cachedShell) return cachedShell;
                try {
                    const res = await fetch(req);
                    if (isCacheablePublicResponse(res, !isFont)) {
                        event.waitUntil(
                            mediaCache
                                .put(req, res.clone())
                                .then(() => trimCache(MEDIA_CACHE, MAX_MEDIA_ENTRIES, MAX_MEDIA_BYTES, MAX_MEDIA_AGE_MS))
                                .catch(() => null)
                        );
                    }
                    return res;
                } catch {
                    if (url.pathname.match(/\.(png|jpe?g|webp)$/i)) {
                        const fallback = await shellCache.match('/assets/images/no-image.svg');
                        if (fallback) return fallback;
                    }
                    return Response.error();
                }
            })()
        );
    }
});

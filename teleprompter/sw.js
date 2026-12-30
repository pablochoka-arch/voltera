// La copia sin señal va en IndexedDB y no en Cache Storage: el sw de VOLTERA, en el mismo dominio,
// borra todas las caches ajenas cuando se actualiza.
const FILES=['./','manifest.webmanifest','icon-180.png','icon-512.png'];
const abs=f=>new URL(f,self.registration.scope).href;
const open=()=>new Promise((ok,no)=>{const r=indexedDB.open('teleprompter-shell',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('f');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const run=async(mode,fn)=>{const d=await open();try{return await new Promise((ok,no)=>{const t=d.transaction('f',mode),q=fn(t.objectStore('f'));
  t.oncomplete=()=>ok(q&&q.result);t.onerror=t.onabort=()=>no(t.error)})}finally{d.close()}};
// Se baja todo y recién ahí se guarda, junto: nunca quedan mezcladas dos versiones.
async function refresh(){
  const got=await Promise.all(FILES.map(async f=>{const r=await fetch(abs(f),{cache:'no-cache'});if(!r.ok)throw Error(f);
    return[abs(f),{type:r.headers.get('content-type')||'',body:await r.arrayBuffer()}]}));
  await run('readwrite',s=>{for(const[k,v]of got)s.put(v,k)})}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(refresh())});
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const old=await run('readonly',s=>s.get('v')).catch(()=>2);
  await run('readwrite',s=>s.put(2,'v')).catch(()=>{});
  await self.clients.claim();
  // Una sola vez: la primera versión mostraba lo viejo hasta la segunda apertura.
  if(old===undefined&&self.registration.scope)for(const c of await self.clients.matchAll({type:'window'}))c.navigate(c.url).catch(()=>{})})()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url),key=e.request.mode==='navigate'?abs('./'):u.origin+u.pathname;
  if(!FILES.some(f=>abs(f)===key))return;
  // Al abrir, busca la versión nueva hasta 2,5 s; sin señal usa la guardada.
  const ready=e.request.mode==='navigate'?refresh().catch(()=>{}):null;
  if(ready)e.waitUntil(ready);
  e.respondWith((async()=>{
    if(ready)await Promise.race([ready,wait(2500)]);
    const v=await run('readonly',s=>s.get(key)).catch(()=>null);
    return v?new Response(v.body,{headers:{'content-type':v.type}}):fetch(e.request)})())});

// La copia sin señal va en IndexedDB y no en Cache Storage: el sw de VOLTERA, en el mismo dominio,
// borra todas las caches ajenas cuando se actualiza.
const T='../teleprompter/',CL=/https:\/\/claude\.ai\/artifact\/FDp8RgcqBaQAGPj1eTpP4D/g;
const FILES=['./','manifest.webmanifest','icon-180.png','icon-512.png',...[0,1,2,3,4,5,6].map(n=>`f/f${n}.woff2`)];
// El teleprónter entra acá adentro, así un solo ícono alcanza para todo.
const TELE=['','f/stencil.woff2','f/barlow5.woff2','f/barlow7.woff2','f/mono.woff2','manifest.webmanifest','icon-180.png','icon-512.png'];
const abs=f=>new URL(f,self.registration.scope).href;
const KEYS=new Set([...FILES.map(abs),...TELE.map(f=>abs('tele/'+f))]);
const open=()=>new Promise((ok,no)=>{const r=indexedDB.open('carpia-shell',1);
  r.onupgradeneeded=()=>{r.result.createObjectStore('f');r.result.createObjectStore('img')};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const run=async(st,mode,fn)=>{const d=await open();try{return await new Promise((ok,no)=>{const t=d.transaction(st,mode),q=fn(t.objectStore(st));
  t.oncomplete=()=>ok(q&&q.result);t.onerror=t.onabort=()=>no(t.error)})}finally{d.close()}};
// Se baja todo y recién ahí se guarda, junto: nunca quedan mezcladas dos versiones.
async function refresh(){
  const get=async(from,key,fix)=>{const r=await fetch(from,{cache:'no-cache'});if(!r.ok)throw Error(from);
    return[key,{type:r.headers.get('content-type')||'',body:fix?new TextEncoder().encode((await r.text()).replace(CL,'../')).buffer:await r.arrayBuffer()}]};
  const got=await Promise.all([...FILES.map(f=>get(abs(f),abs(f))),...TELE.map(f=>get(abs(T+f),abs('tele/'+f),!f))]);
  await run('f','readwrite',s=>{for(const[k,v]of got)s.put(v,k)})}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const res=v=>new Response(v.body,{headers:{'content-type':v.type}});
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(refresh())});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url),nav=e.request.mode==='navigate';
  if(u.host==='upload.wikimedia.org'){e.respondWith((async()=>{
    const v=await run('img','readonly',s=>s.get(u.href)).catch(()=>null);if(v)return res(v);
    const r=await fetch(u.href,{mode:'cors',credentials:'omit'}).catch(()=>null);if(!r||!r.ok)return r||Response.error();
    const b={type:r.headers.get('content-type')||'',body:await r.arrayBuffer()};await run('img','readwrite',s=>s.put(b,u.href)).catch(()=>{});return res(b)})());return}
  let key=u.origin+u.pathname;if(nav)key=abs(u.pathname.startsWith(new URL(abs('tele/')).pathname)?'tele/':'./');
  if(!KEYS.has(key))return;
  // Al abrir, busca la versión nueva hasta 2,5 s; sin señal usa la guardada.
  const ready=nav?refresh().catch(()=>{}):null;if(ready)e.waitUntil(ready);
  e.respondWith((async()=>{
    if(ready)await Promise.race([ready,wait(2500)]);
    const v=await run('f','readonly',s=>s.get(key)).catch(()=>null);
    return v?res(v):fetch(e.request)})())});

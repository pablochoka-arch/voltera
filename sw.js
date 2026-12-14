const C='voltera-v11';const SHELL=['./','index.html','manifest.webmanifest','icon.svg','icon-192.png','https://unpkg.com/leaflet@1.9.4/dist/leaflet.css','https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL)).catch(()=>{}));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))));self.clients.claim()});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET')return;
 if(/supabase\.co|openchargemap|project-osrm|nominatim|tile\.openstreetmap|open-meteo|tessdata|jsdelivr/.test(u.host))return;
 if(u.origin===location.origin){e.respondWith(fetch(u.href.split('#')[0],{cache:'no-cache'}).then(r=>{const c=r.clone();caches.open(C).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request,{ignoreSearch:true})));return}
 e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)))});

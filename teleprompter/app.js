// Solo para quien tenga guardada la primera versión: la actual va dentro de index.html. Se puede borrar en 2027.
'use strict';
const $=id=>document.getElementById(id);
const mmss=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');

/* ---------- datos ---------- */
const store={get(k,d){try{return JSON.parse(localStorage.getItem('tp.'+k))??d}catch{return d}},
  set(k,v){try{localStorage.setItem('tp.'+k,JSON.stringify(v))}catch{}}};
const SAMPLE=[{id:'ensayo',name:'Ensayo: primer campamento',text:
`Nos vamos de campamento.
Y es la primera vez que vamos todos juntos.
[pausa, mirá a la cámara]
Hay una carpa que nunca armamos y un baúl que ya está lleno.
No sé si entra todo. No sé si vamos a dormir.
Lo que sí sé es que lo voy a filmar.
Si algo sale mal, lo vas a ver acá.`}];
let scripts=store.get('scripts',SAMPLE);
const cfg=Object.assign({wpm:140,size:30,mode:'phrase',facing:'user',rot:{user:0,environment:0}},store.get('cfg',{}));
const saveCfg=()=>store.set('cfg',cfg);
let cur=null;

const db=new Promise((ok,no)=>{const r=indexedDB.open('teleprompter',1);
  r.onupgradeneeded=()=>{r.result.createObjectStore('takes',{keyPath:'id'});r.result.createObjectStore('chunks')};
  r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
db.catch(()=>{});
const tx=async(name,mode,fn)=>{const d=await db;return new Promise((ok,no)=>{const t=d.transaction(name,mode);const q=fn(t.objectStore(name));
  t.oncomplete=()=>ok(q&&q.result);t.onerror=t.onabort=()=>no(t.error)})};
const range=id=>IDBKeyRange.bound([id,0],[id,1e9]);
const dropTake=async id=>{await tx('chunks','readwrite',s=>s.delete(range(id)));await tx('takes','readwrite',s=>s.delete(id))};

/* ---------- guion ---------- */
const spoken=t=>t.replace(/\[[^\]]*\]/g,' ');
const count=t=>(spoken(t).match(/[\p{L}\p{N}]+/gu)||[]).length;
function phrases(text){
  const out=[];
  for(const line of text.split(/\n+/)){
    for(const m of line.match(/\[[^\]]*\]|(?:[^.!?…\[]|(?<=\d)\.(?=\d))+(?:[.!?…]+["”»)]*|(?=\[)|$)|[.!?…]+/g)||[]){
      const s=m.trim();if(!s)continue;
      if(count(s)<=14||s[0]==='['){out.push(s);continue}
      let acc='';                                   // frase larga: cortar en comas
      for(const p of s.split(/(?<=[,;:])\s+/)){
        if(acc&&count(acc+' '+p)>12){out.push(acc);acc=p}else acc=acc?acc+' '+p:p}
      if(acc)out.push(acc)}
  }
  return out}
const secs=p=>p[0]==='['?1.6:Math.max(1.1,count(p)*60/cfg.wpm+.45);
const fill=(el,t)=>{el.textContent='';for(const p of t.split(/(\[[^\]]*\])/)){if(!p)continue;
  if(p[0]==='['){const i=document.createElement('i');i.textContent=p.slice(1,-1);el.append(i)}else el.append(p)}};

/* ---------- pantallas ---------- */
const show=id=>{for(const s of['home','edit','cam','take'])$(s).hidden=s!==id;scrollTo(0,0)};
const row=(title,sub,fn)=>{const b=document.createElement('button');b.className='item';
  const t=document.createElement('b'),s=document.createElement('span');t.textContent=title;s.textContent=sub;b.append(t,s);b.onclick=fn;return b};
async function home(){
  show('home');
  $('scripts').replaceChildren(...scripts.map(s=>row(s.name||'Sin título',`${count(s.text)} palabras, ${mmss(phrases(s.text).reduce((a,p)=>a+secs(p),0))}`,()=>edit(s))));
  let list=[];try{list=await tx('takes','readonly',s=>s.getAll())}catch{}
  list.sort((a,b)=>b.id-a.id);$('th').hidden=!list.length;
  $('takes').replaceChildren(...list.map(t=>row(t.name||'Sin título',
    `${new Date(t.id).toLocaleString('es-UY',{weekday:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}, ${t.dur?mmss(t.dur):'se cortó'}, ${Math.max(1,Math.round((t.size||0)/1e6))} MB${t.saved?', guardada':''}`,()=>openTake(t))));
}
function edit(s){cur=s;$('name').value=s.name;$('text').value=s.text;stats();show('edit')}
function stats(){
  const ph=phrases(cur.text),d=ph.reduce((a,p)=>a+secs(p),0);
  $('stats').textContent=`${count(cur.text)} palabras, ${mmss(d)} a tu ritmo`;
  const h=ph.find(p=>p[0]!=='['),n=h?count(h):0;
  $('hook').textContent=!h?'':n>12?`La primera frase tiene ${n} palabras. Cortala: el gancho se juega en los primeros 3 segundos.`:`Gancho: «${h}»`;
  $('go').disabled=!ph.length;$('go').style.opacity=ph.length?1:.4}
const saveCur=()=>{cur.name=$('name').value;cur.text=$('text').value;store.set('scripts',scripts);stats()};
$('name').oninput=$('text').oninput=saveCur;
$('new').onclick=()=>{const s={id:String(Date.now()),name:'',text:''};scripts.unshift(s);edit(s);$('name').focus()};
$('back').onclick=()=>{scripts=scripts.filter(s=>s.name.trim()||s.text.trim());store.set('scripts',scripts);home()};
const twice=(b,label,fn)=>{b.onclick=()=>{if(b.dataset.arm){delete b.dataset.arm;b.textContent=label;fn()}
  else{b.dataset.arm=1;b.textContent='¿Seguro?';setTimeout(()=>{delete b.dataset.arm;b.textContent=label},2500)}}};
twice($('del'),'Borrar guion',()=>{scripts=scripts.filter(s=>s!==cur);store.set('scripts',scripts);home()});

/* ---------- cámara ----------
   Se graba el canvas, no la cámara directa: Safari (iOS 18.4 a 27) guarda acostado el video
   de la cámara frontal (WebKit 323550). Así, lo que ves es lo que queda. */
const cv=$('view'),g=cv.getContext('2d',{alpha:false}),src=$('src');
let stream=null,raf=0,lock=null,starting=false;
const say=t=>{$('msg').hidden=!t;$('msg').textContent=t||''};
async function camOn(){
  camOff();say('');starting=true;
  if(!navigator.mediaDevices?.getUserMedia){say('Este navegador no da acceso a la cámara. Abrilo en Safari.');starting=false;return}
  try{
    // pedir medidas apaisadas a propósito: Safari las endereza solo
    const s=await navigator.mediaDevices.getUserMedia({
      video:{facingMode:cfg.facing,width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30}},
      audio:{echoCancellation:false,noiseSuppression:true,autoGainControl:true}});
    if($('cam').hidden){s.getTracks().forEach(t=>t.stop());starting=false;return}
    stream=s;src.srcObject=s;src.muted=true;await src.play().catch(()=>{});
    s.getTracks().forEach(t=>t.onended=()=>{if(recorder)stopRec();say('La cámara se cortó. Salí y volvé a entrar.')});
    cv.classList.toggle('mirror',cfg.facing==='user');draw();
  }catch(e){
    say(e.name==='NotAllowedError'?'Falta el permiso de cámara y micrófono. En Safari: tocá el ícono a la izquierda de la dirección, Configuración del sitio web, y permití los dos.':
      e.name==='NotFoundError'?'No encuentro cámara o micrófono en este aparato.':'No pude abrir la cámara ('+e.name+'). Cerrá otras apps que la usen y probá de nuevo.')}
  starting=false;
  try{lock=await navigator.wakeLock?.request('screen')}catch{}}
function camOff(){cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});stream=null;src.srcObject=null;lock?.release?.().catch(()=>{});lock=null}
function draw(){
  raf=requestAnimationFrame(draw);
  const w=src.videoWidth,h=src.videoHeight;if(!w||src.readyState<2)return;
  const r=cfg.rot[cfg.facing],side=r%2,k=Math.max(1080/(side?h:w),1920/(side?w:h));
  g.setTransform(1,0,0,1,540,960);g.rotate(r*Math.PI/2);g.drawImage(src,-w*k/2,-h*k/2,w*k,h*k)}

/* ---------- texto ---------- */
let ph=[],idx=0,phT=0,y=0,run=false,last=0,ended=false;
function layout(){
  const p=cfg.mode==='phrase';$('roll').hidden=p;$('phrase').hidden=$('bar').hidden=!p;
  $('roll').style.fontSize=cfg.size+'px';$('phrase').style.fontSize=cfg.size*1.12+'px';
  $('mph').setAttribute('aria-pressed',p);$('mro').setAttribute('aria-pressed',!p);
  $('wpm').textContent=cfg.wpm+' ppm';saveCfg();paint()}
function build(){
  ph=phrases(cur.text);
  $('roll').replaceChildren(...cur.text.split(/\n+/).filter(l=>l.trim()).map(l=>{const e=document.createElement('p');fill(e,l);return e}))}
function reset(){idx=0;phT=0;y=0;ended=false;run=false;shown=null;paint()}
let shown=null;
const END='Fin. Mirá un segundo a cámara y cortá.';
function paint(){
  if(cfg.mode==='phrase'){
    const key=ended?'fin':idx;
    if(shown!==key){shown=key;const el=$('phrase');
      if(ended)fill(el,'['+END+']');
      else{fill(el,ph[idx]||'');if(ph[idx+1]){const s=document.createElement('small');s.textContent=ph[idx+1].replace(/[\[\]]/g,'');el.append(s)}}}
    $('bar').firstElementChild.style.transform=`scaleX(${ended?0:Math.min(1,phT/secs(ph[idx]||'.'))})`
  }else $('roll').style.transform=`translateY(${-y}px)`}
const next=()=>{phT=0;if(idx<ph.length-1)idx++;else ended=true};
function tick(now){
  requestAnimationFrame(tick);const dt=Math.min(.1,(now-last)/1000);last=now;
  if($('cam').hidden)return;
  if(run&&!ended){
    if(cfg.mode==='phrase'){phT+=dt;if(phT>=secs(ph[idx]||'.'))next()}
    else{const H=$('roll').offsetHeight;y+=dt*H/Math.max(1,ph.reduce((a,p)=>a+secs(p),0));if(y>=H)ended=true}
    paint()}
  if(recorder)$('clock').textContent=mmss((performance.now()-t0)/1000)}
requestAnimationFrame(tick);
// tocar: frase siguiente / pausa. Arrastrar: mover el texto.
let py=null,moved=0;
$('pro').onpointerdown=e=>{py=e.clientY;moved=0};
$('pro').onpointermove=e=>{if(py===null)return;const d=e.clientY-py;moved+=Math.abs(d);py=e.clientY;
  if(cfg.mode==='roll'&&moved>6){y=Math.max(0,Math.min($('roll').offsetHeight,y-d));ended=false;paint()}};
$('pro').onpointerup=e=>{if(py===null)return;py=null;if(moved>6)return;
  if(cfg.mode==='phrase'){if(e.clientX<innerWidth*.25){ended=false;phT=0;idx=Math.max(0,idx-1)}else if(!ended)next()}
  else if(active)run=!run;paint()};
$('pro').onpointercancel=()=>py=null;
const bump=(k,d,a,b)=>()=>{cfg[k]=Math.max(a,Math.min(b,cfg[k]+d));shown=null;layout()};
$('slow').onclick=bump('wpm',-10,70,240);$('fast').onclick=bump('wpm',10,70,240);
$('small').onclick=bump('size',-2,20,52);$('large').onclick=bump('size',2,20,52);
$('mph').onclick=()=>{cfg.mode='phrase';shown=null;layout()};$('mro').onclick=()=>{cfg.mode='roll';layout()};
$('flip').onclick=()=>{if(starting||active)return;cfg.facing=cfg.facing==='user'?'environment':'user';saveCfg();camOn()};
$('turn').onclick=()=>{cfg.rot[cfg.facing]=(cfg.rot[cfg.facing]+1)%4;saveCfg()};

/* ---------- grabar ---------- */
let recorder=null,active='',t0=0,seq=0,abortCount=0;
const MIMES=['video/mp4;codecs=avc1.640028,mp4a.40.2','video/mp4;codecs=avc1.4d0028,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm'];
async function countdown(){const me=++abortCount;
  for(const n of[3,2,1]){$('count').hidden=false;$('count').textContent=n;await new Promise(r=>setTimeout(r,800));if(me!==abortCount)return false}
  $('count').hidden=true;return true}
function idle(){abortCount++;active='';run=false;$('count').hidden=true;$('cam').classList.remove('on');$('rec').setAttribute('aria-label','Grabar');$('reh').hidden=false;$('reh').textContent='Ensayar';$('exit').hidden=false;$('clock').textContent='0:00'}
async function begin(kind){
  if(active||starting)return;if(kind==='rec'&&!stream){camOn();return}
  active=kind;reset();say('');$('cam').classList.add('on');$('exit').hidden=true;
  if(kind==='rec'){$('rec').setAttribute('aria-label','Cortar');$('reh').hidden=true}else $('reh').textContent='Parar';
  if(!await countdown())return;
  if(kind==='rec'&&!startRec()){idle();return}
  run=true}
function startRec(){
  let r,type=MIMES.find(m=>window.MediaRecorder?.isTypeSupported(m));
  const out=cv.captureStream(30);stream.getAudioTracks().forEach(t=>out.addTrack(t));
  try{r=new MediaRecorder(out,{mimeType:type,videoBitsPerSecond:10e6,audioBitsPerSecond:128e3})}
  catch(e){say('Este navegador no puede grabar video ('+e.name+').');return false}
  const take={id:Date.now(),name:cur.name,type:(r.mimeType||type||'video/mp4').split(';')[0],size:0,dur:0},mem=[],writes=[];let n=0,failed=false;
  tx('takes','readwrite',s=>s.put(take)).catch(()=>failed=true);
  r.ondataavailable=e=>{if(!e.data.size)return;const i=n++;mem.push(e.data);take.size+=e.data.size;
    writes.push(e.data.arrayBuffer().then(b=>tx('chunks','readwrite',s=>s.put(b,[take.id,i]))).catch(()=>failed=true))};
  const watch=setTimeout(()=>{if(recorder===r&&!take.size)say('No está entrando video. Cortá, cerrá la app del todo y volvé a abrirla; si sigue, usala desde Safari.')},6000);
  r.onerror=()=>stopRec();
  r.onstop=async()=>{clearTimeout(watch);out.getVideoTracks().forEach(t=>t.stop());
    take.dur=(performance.now()-t0)/1000;recorder=null;idle();camOff();
    await Promise.all(writes);
    if(!take.size){dropTake(take.id).catch(()=>{});show('cam');await camOn();say('Esa toma salió vacía. Probá de nuevo.');return}
    try{await tx('takes','readwrite',s=>s.put(take))}catch{failed=true}
    openTake(take,new Blob(mem,{type:take.type}),failed)};
  recorder=r;t0=performance.now();
  try{r.start(1000)}catch(e){recorder=null;clearTimeout(watch);dropTake(take.id).catch(()=>{});say('No pude empezar a grabar ('+e.name+').');return false}
  return true}
const stopRec=()=>{if(recorder&&recorder.state!=='inactive')recorder.stop()};
$('rec').onclick=()=>{if(recorder)stopRec();else if(active){idle();reset()}else begin('rec')};
$('reh').onclick=()=>{if(active){idle();reset()}else begin('reh')};
$('exit').onclick=()=>{idle();camOff();edit(cur)};
function camera(){show('cam');build();idle();reset();layout();camOn()}
$('go').onclick=camera;
document.addEventListener('visibilitychange',()=>{
  if($('cam').hidden)return;
  if(document.hidden){if(recorder)stopRec();else{idle();reset()}}
  else if(!recorder&&!starting)camOn()});

/* ---------- toma ---------- */
let shot=null,file=null,url='';
async function openTake(t,blob,failed){
  shot=t;file=null;show('take');$('save').disabled=true;$('save').textContent='Guardar en Fotos';
  $('note').textContent=failed?'Sin espacio para el respaldo: guardala ahora o se pierde.':'Escuchala con sonido antes de guardar.';
  if(!blob){try{blob=new Blob(await tx('chunks','readonly',s=>s.getAll(range(t.id))),{type:t.type})}catch{}}
  if(!blob?.size){$('note').textContent='Esta toma quedó vacía.';return}
  const slug=(t.name||'toma').normalize('NFD').replace(/[^\w ]/g,'').trim().replace(/\s+/g,'-').toLowerCase().slice(0,40)||'toma';
  file=new File([blob],`${slug}-${t.id}.${t.type.includes('mp4')?'mp4':'webm'}`,{type:t.type});
  URL.revokeObjectURL(url);url=URL.createObjectURL(file);$('play').src=url;$('save').disabled=false;
  if(!navigator.canShare?.({files:[file]}))$('save').textContent='Descargar video'}
$('save').onclick=async()=>{
  if(!file)return;
  if(navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')$('note').textContent='No se pudo compartir ('+e.name+'). Tocá de nuevo.';return}
    $('note').textContent='Si elegiste «Guardar video», ya está en Fotos.';
  }else{const a=document.createElement('a');a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();$('note').textContent='Descargado.'}
  shot.saved=true;tx('takes','readwrite',s=>s.put(shot)).catch(()=>{})};
const leave=()=>{$('play').pause();$('play').removeAttribute('src');$('play').load();file=null};
$('again').onclick=()=>{leave();if(!cur)cur=scripts.find(s=>s.name===shot.name)||scripts[0];if(cur)camera();else home()};
$('done').onclick=()=>{leave();home()};
twice($('kill'),'Borrar',async()=>{leave();try{await dropTake(shot.id)}catch{}home()});

/* ---------- sin señal ---------- */
navigator.storage?.persist?.().catch(()=>{});
if('serviceWorker'in navigator){
  navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).catch(()=>{});
  navigator.serviceWorker.ready.then(()=>$('offline').textContent='Listo para usar sin señal.')}
home();

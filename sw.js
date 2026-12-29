const V="medij-20261229213000";
const CORE=["./","index.html","data.js","static-db.js","medij-cloud.js?v=20261229213000","medij-defi.js","medij-tuto.js?v=20261229213000","manifest.webmanifest","icon-192.png","icon-512.png","apple-touch-icon.png","badge-96.png"];
const IMGS=[];
self.addEventListener("install",e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(CORE).then(()=>c.addAll(IMGS).catch(()=>{}))).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith("medij-")&&k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);if(e.request.method!=="GET")return;
  if(u.hostname.includes("generativelanguage.googleapis.com")||u.hostname.endsWith("supabase.co"))return;
  const same=u.origin===location.origin;
  const fresh=same&&(e.request.mode==="navigate"||/\/(index\.html|data\.js|static-db\.js)?$/.test(u.pathname)||u.pathname.endsWith("data.js")||u.pathname.endsWith("static-db.js")||u.pathname.endsWith("classe-l3.js"));
  if(fresh){e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(V).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match("index.html"))));return}
  e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{if(res.ok||res.type==="opaque"){const cp=res.clone();caches.open(V).then(c=>c.put(e.request,cp))}return res})));
});

/* notifications envoyées par le serveur */
self.addEventListener("push",e=>{let d={};try{d=e.data.json()}catch(x){}
  e.waitUntil(self.registration.showNotification(d.titre||"MédiJ",{body:d.texte||"",icon:"icon-192.png",badge:"badge-96.png",lang:"fr",data:{url:d.url||"./"}}))});
self.addEventListener("notificationclick",e=>{e.notification.close();const u=new URL((e.notification.data&&e.notification.data.url)||"./",self.registration.scope).href;
  e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(L=>{const page=x=>x.split("#")[0];const w=L.find(c=>page(c.url)===page(u));return w?w.focus():clients.openWindow(u)}))});

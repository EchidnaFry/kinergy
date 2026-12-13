const C='kinergy-v12',F=['./','index.html','manifest.json','css/style.css','js/config.js','js/app.js','js/dashboard.js','js/notifications.js','js/chat.js','js/challenges.js','js/badges.js','js/fitness.js','icons/icon-192.png','icons/icon-512.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(F)))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
// Najprv sieť (vždy čerstvá appka), pri výpadku uložená kostra. Súkromné dáta (Supabase) sa neukladajú, lebo ide o iný pôvod.
self.addEventListener('fetch',e=>{
 const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 e.respondWith(fetch(r).then(res=>{if(res.ok&&res.type==='basic'){const c=res.clone();caches.open(C).then(x=>x.put(r,c))}return res})
  .catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||(r.mode==='navigate'?caches.match('index.html'):undefined)||Response.error())))});
self.addEventListener('push',e=>{const d=e.data?.json()||{};e.waitUntil(self.registration.showNotification('KINERGY',{body:d.title,tag:d.tag,icon:'icons/icon-192.png',data:d.link}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const url=new URL('./#'+(e.notification.data||'notif'),self.registration.scope).href;
 e.waitUntil(clients.matchAll({type:'window'}).then(w=>w[0]?w[0].navigate(url).then(c=>c.focus()):clients.openWindow(url)))});

const C='kinergy-v31',F=['./','index.html','manifest.json','css/style.css','js/config.js','js/theme.js','js/app.js','js/body.js','js/habits.js','js/dashboard.js','js/notifications.js','js/chat.js','js/challenges.js','js/badges.js','js/fitness.js','js/timer.js','js/admin.js','js/stories.js','icons/icon-192.png','icons/icon-512.png','img/family.svg','img/ch-daily.svg','img/ch-family.svg','img/ch-weekly.svg','img/ch-journey.svg','img/mountain.svg','img/runner.svg','img/wave.webp','img/crown.webp','img/medal1.webp','img/medal2.webp','img/medal3.webp','img/trophy.webp'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
// Najprv sieť (vždy čerstvá appka), pri výpadku uložená kostra. Súkromné dáta (Supabase) sa neukladajú, lebo ide o iný pôvod.
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);if(r.method!=='GET')return;
 // Obrázky appky, písma a knižnica s pevnou verziou sa berú hneď z cache.
 if((u.origin===location.origin&&/\/(img|icons)\//.test(u.pathname))||/^(cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com)$/.test(u.hostname))
  return e.respondWith(caches.match(r).then(m=>m||fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const c=res.clone();caches.open(C).then(x=>x.put(r,c))}return res})));
 if(u.origin!==location.origin)return;
 e.respondWith(fetch(r,{cache:'no-cache'}).then(res=>{if(res.ok&&res.type==='basic'){const c=res.clone();caches.open(C).then(x=>x.put(r,c))}return res})
  .catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||(r.mode==='navigate'?caches.match('index.html'):undefined)||Response.error())))});
self.addEventListener('push',e=>{const d=e.data?.json()||{};e.waitUntil(self.registration.showNotification('KINERGY',{body:d.title,tag:d.tag,icon:'icons/icon-192.png',data:d.link}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const url=new URL('./#'+(e.notification.data||'notif'),self.registration.scope).href;
 e.waitUntil(clients.matchAll({type:'window'}).then(w=>w[0]?w[0].navigate(url).then(c=>c.focus()):clients.openWindow(url)))});

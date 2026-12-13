const CATEGORIES={likes:'Liky',comments:'Komentáre',reactions:'Reakcie v chate',chat:'Správy v chate',challenges:'Family Challenge',weekly:'Víťaz a vyhodnotenie týždňa',achievements:'Odznaky',cheer:'Povzbudenia',reminder:'Večerná pripomienka'};
const canPush=()=>'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window&&typeof VAPID_PUBLIC==='string'&&VAPID_PUBLIC.length>20;
const b64=s=>Uint8Array.from(atob((s+'='.repeat((4-s.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
// Presný dôvod, prečo push nejde (zobrazí sa v Nastaveniach).
function pushWhy(){
 const ua=navigator.userAgent;
 if(!window.isSecureContext)return 'Appka nebeží cez HTTPS ('+location.protocol+'//'+location.host+'). Push funguje len na https:// adrese.';
 if(/FBAN|FBAV|Instagram|Messenger|Line\/|Viber|Snapchat|TikTok|; wv\)/i.test(ua))return 'Appka je otvorená vo vstavanom prehliadači inej aplikácie (Facebook, Messenger, Instagram, Viber…). Tam push nejde. Otvor odkaz v Chrome.';
 if(!('serviceWorker' in navigator))return 'Prehliadač nepodporuje service worker (v súkromnom okne alebo vo vstavanom prehliadači nejde). Použi Chrome v bežnom okne.';
 if(!('PushManager' in window))return 'Prehliadač nepodporuje push (PushManager chýba). Použi Chrome alebo Samsung Internet v bežnom okne, nie v súkromnom.';
 if(!('Notification' in window))return 'Prehliadač nepodporuje upozornenia.';
 if(typeof VAPID_PUBLIC!=='string'||VAPID_PUBLIC.length<=20)return 'V appke chýba VAPID_PUBLIC (js/config.js alebo premenná pri builde), pozri PUSH.md.';
 return '';
}
async function currentSub(){return canPush()?(await navigator.serviceWorker.ready).pushManager.getSubscription():null}

async function bellCount(){
 const {count}=await sb.from('notifications').select('id',{count:'exact',head:true}).is('read_at',null),el=$('bell');
 const n=(count||0)+(updateReady?1:0);if(el)el.textContent=n?Math.min(n,99):'';
}
async function notifSettingsHtml(){
 const off=ok(await sb.from('notification_settings').select())[0]?.off||[],sub=await currentSub();
 return `${canPush()?`<button onclick="togglePush()">${sub?'Vypnúť push na tomto zariadení':'Zapnúť push na tomto zariadení'}</button>`:`<p class="mute">Push tu nie je dostupný. ${esc(pushWhy())} Na iPhone pridaj appku na plochu.</p>`}
 ${Object.entries(CATEGORIES).map(([k,l])=>`<label class="check"><input type="checkbox" value="${k}" ${off.includes(k)?'':'checked'} onchange="saveSettings()">${l}</label>`).join('')}`;
}
async function notificationsHtml(){
 const list=ok(await sb.from('notifications').select().order('created_at',{ascending:false}).limit(50));
 return `<div class="row head"><h1>Upozornenia</h1><button class="sm icon end" onclick="readNotes()" aria-label="Označiť všetky ako prečítané" title="Označiť všetky ako prečítané">${ico('checks')}</button></div>
 ${updateReady?'<div class="note new"><a href="#settings">Je nová verzia appky. Ťukni a aktualizuj ju.</a></div>':''}
 ${list.map(n=>`<div class="note ${n.read_at?'':'new'}"><a href="#${esc(n.link)}" onclick="readNotes(${n.id})">${esc(n.title)}<small>${new Date(n.created_at).toLocaleString('sk')}</small></a>${n.read_at?'':`<button class="sm icon" onclick="readNotes(${n.id})" aria-label="Označiť ako prečítané" title="Označiť ako prečítané">${ico('check')}</button>`}</div>`).join('')||empty('Zatiaľ žiadne upozornenia. Objavia sa tu liky, komentáre, správy a výzvy.')}`;
}
async function readNotes(id){
 let q=sb.from('notifications').update({read_at:new Date().toISOString()}).is('read_at',null);
 if(id)q=q.eq('id',id);ok(await q);
 if(location.hash==='#notif')render();else bellCount();
}
async function saveSettings(){
 const off=[...document.querySelectorAll('.check input:not(:checked)')].map(i=>i.value);
 ok(await sb.from('notification_settings').upsert({user_id:me.id,off}));say('Nastavenie uložené.');
}
async function dropPush(){
 const s=await currentSub();if(!s)return false;
 ok(await sb.from('push_subscriptions').delete().eq('endpoint',s.endpoint));await s.unsubscribe();return true;
}
async function togglePush(){
 if(await dropPush())return render();
 if(await Notification.requestPermission()!=='granted')return fail('Povolenie nebolo udelené. Zmeníš ho v nastaveniach prehliadača.');
 const s=await (await navigator.serviceWorker.ready).pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64(VAPID_PUBLIC)});
 const {endpoint,keys}=s.toJSON(),r=await sb.from('push_subscriptions').insert({endpoint,keys});
 if(r.error){await s.unsubscribe();ok(r)}
 say('Push je zapnutý.');render();
}

// Nová verzia: build mení v sw.js názov cache pri každej zmene, stačí ho porovnať s tým pri štarte.
let updateReady=false,startVersion;
async function swVersion(){try{return (await (await fetch('sw.js',{cache:'no-store'})).text()).match(/C='([^']+)'/)?.[1]}catch{return}}
async function checkUpdate(){
 const v=await swVersion();if(!v||updateReady)return;
 if(!startVersion){startVersion=v;return}
 if(v!==startVersion){updateReady=true;say('Je nová verzia appky, nájdeš ju v upozorneniach.');if(me)bellCount()}
}
function watchUpdates(){
 checkUpdate();setInterval(checkUpdate,5*60e3);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkUpdate()});
}
const updateCard=()=>`<div class="card"><b>${updateReady?'Je dostupná nová verzia':'Verzia appky'}</b><button onclick="updateApp(this)">Aktualizovať appku</button></div>`;
async function updateApp(btn){
 btn.disabled=true;
 if(!navigator.onLine){btn.disabled=false;return fail('Bez internetu sa appka nedá aktualizovať.')}
 try{
  await (await navigator.serviceWorker.getRegistration())?.update();
  await Promise.all((await caches.keys()).map(k=>caches.delete(k)));
 }finally{location.reload()}
}

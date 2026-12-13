const EMOJI=['👍','❤️','💪','🔥','😂','👏'];
let peer=null,held=false,holdT;
const hold=el=>{held=false;holdT=setTimeout(()=>{held=true;el.parentNode.classList.add('open');navigator.vibrate?.(15)},350)};
const unhold=()=>clearTimeout(holdT);
function tapMsg(el){if(!held)el.parentNode.classList.toggle('open');held=false}
// v databáze ostávajú pôvodné hodnoty, zobrazujú sa slovom
let msgs=[],oldest=0,replyTo=null,more=true,loadingOld=false,focusOn='',seq=0;
const onChat=()=>location.hash.startsWith('#chat/');
const nearBottom=el=>el.scrollHeight-el.scrollTop-el.clientHeight<80;

async function share(type,id){
 if(!confirm('Poslať do rodinného chatu?'))return;
 ok(await sb.from('messages').insert({share_type:type,share_id:String(id)}));location.hash='chat/f';
}
function openShare(type,id){
 if(type==='post')return location.hash='post/'+id;
 focusOn=(type==='week'?'w':'c')+id;location.hash=type==='week'?'ch/weekly':'ch/family';
}
function focusShared(){
 const el=focusOn&&$(focusOn);if(!el)return;
 if(el.tagName==='DETAILS')el.open=true;el.scrollIntoView({block:'center'});focusOn='';
}
async function updateBadge(){
 const n=ok(await sb.rpc('unread_count')),el=$('unread');if(el)el.textContent=n?Math.min(n,99):'';
}
// Feed: iného člena rodiny príspevok/lajk/komentár/aktivita prekreslí stránku samé,
// pokiaľ práve niekto nič nepíše (vtedy sa prekreslenie len odloží, nech neprepíše rozpísaný text).
let feedPending=false,typingEl=null;
const onFeed=()=>['home','feed','overview'].includes((location.hash.slice(1)||'home').split('/')[0]);
const liveRefresh=async()=>{const y=scrollY;await render();scrollTo(0,y)};
function listen(){
 if(listening)return;listening=true;
 let t;const changed=()=>{clearTimeout(t);t=setTimeout(()=>onChat()?loadChat():location.hash==='#chat'?render():updateBadge(),200)};
 let tf;const feedChanged=()=>{clearTimeout(tf);tf=setTimeout(()=>{
  pages.delete('#home');pages.delete('#feed');pages.delete('#overview');
  if(!onFeed())return;
  const ae=document.activeElement,typing=ae&&(ae.tagName==='INPUT'||ae.tagName==='TEXTAREA')&&ae.value;
  if(typing){feedPending=true;typingEl=ae}else liveRefresh();
 },400)};
 sb.channel('family-chat').on('postgres_changes',{event:'*',schema:'public',table:'messages'},changed)
  .on('postgres_changes',{event:'*',schema:'public',table:'reactions'},changed).on('postgres_changes',{event:'*',schema:'public',table:'notifications'},()=>bellCount())
  .on('postgres_changes',{event:'*',schema:'public',table:'posts'},feedChanged).on('postgres_changes',{event:'*',schema:'public',table:'likes'},feedChanged)
  .on('postgres_changes',{event:'*',schema:'public',table:'comments'},feedChanged).on('postgres_changes',{event:'*',schema:'public',table:'activities'},feedChanged).on('postgres_changes',{event:'*',schema:'public',table:'stories'},feedChanged)
  .subscribe(s=>{if(s==='SUBSCRIBED')changed()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)changed()});
 // Keď dopíše/odíde z poľa, odložené prekreslenie sa doženie.
 document.addEventListener('focusout',e=>{if(feedPending&&e.target===typingEl){feedPending=false;typingEl=null;if(onFeed())liveRefresh()}},true);
}
async function chatList(){
 const unread=ok(await sb.rpc('unread_by_chat'))||[];
 // súkromné chaty: len tie, kde už nejaká správa padla (RLS vráti iba moje)
 const dms=ok(await sb.from('messages').select('id,author,recipient,body,photo,deleted_at').not('recipient','is',null).order('id',{ascending:false}).limit(300))||[];
 const seen=new Set(),convs=[];
 for(const d of dms){const to=d.author===me.id?d.recipient:d.author;if(seen.has(to)||!members.some(m=>m.id===to))continue;seen.add(to);convs.push([to,d])}
 const sub=d=>d.deleted_at?'Správa bola zmazaná':(d.author===me.id?'Ty: ':'')+(msgText(d.body)||(d.photo?'Fotka':'')),
  row=(to,pic,name,line)=>{const n=unread.find(u=>u.chat===to)?.n;return `<a class="card row" href="#chat/${to}">${pic}<span class="cs"><b>${name}</b>${line?`<small class="mute">${esc(line)}</small>`:''}</span>${n?`<em class="end pill">${n}</em>`:''}</a>`};
 if(location.hash!=='#chat')return;
 app.innerHTML=`<h1>Správy</h1>${row('f','<img class="av" src="icons/icon-192.png" alt="">','Komunitný chat','Spoločný chat pre všetkých')}${convs.length?`<h2>Súkromné správy</h2>${convs.map(([to,d])=>row(to,av(who(to)),esc(who(to).name),sub(d))).join('')}`:'<p class="mute">Súkromnú správu pošleš cez profil človeka, tlačidlom „Napísať správu“.</p>'}${navHtml('chat')}`;
 updateBadge();
}
async function chatView(arg){
 if(!arg)return chatList();
 peer=members.some(m=>m.id===arg&&m.id!==me.id)?arg:null;
 app.innerHTML=`<div class="chat"><h1><a href="#chat" aria-label="Späť">‹</a> ${peer?esc(who(peer).name):'Komunitný chat'}</h1><div id="list" aria-live="polite"></div><button id="newer" class="sm" hidden>↓ Nové správy</button>
 <div id="sheetbg" hidden onclick="sheetClose()"></div>
 <div id="gifp" class="sheet" hidden><i class="grab"></i><input id="gifq" type="search" placeholder="Hľadaj GIF (napr. bravo, tanec)" aria-label="Hľadať GIF" oninput="gifTyped()" autocomplete="off"><div id="gifr"></div><p class="mute gifby">Powered by GIPHY</p></div>
 <div id="draft"></div><form id="send">${plusHtml()}<textarea id="text" rows="1" maxlength="2000" placeholder="Správa"></textarea><button>Poslať</button></form></div>${navHtml('chat')}`;
 msgs=[];oldest=0;more=true;replyTo=null;
 const list=$('list');
 list.onscroll=()=>{if(list.scrollTop<60)loadOlder();if(nearBottom(list)){$('newer').hidden=true;readAll()}};
 $('newer').onclick=()=>{list.scrollTop=list.scrollHeight};
 if($('photo'))$('photo').onchange=ev=>{plusClose();drawDraft(ev)};$('send').onsubmit=send;
 await loadChat();list.scrollTop=list.scrollHeight;updateBadge();
}
function drawDraft(){
 const f=$('photo')?.files[0];
 $('draft').innerHTML=(replyTo?`<p class="quote">Odpoveď: ${esc(msgText(replyTo.body)||'fotka')}</p>`:'')+(f?`<img src="${URL.createObjectURL(f)}" alt="Náhľad">`:'')+(replyTo||f?'<button class="sm" onclick="cancelDraft()">Zrušiť</button>':'');
}
function cancelDraft(){replyTo=null;if($('photo'))$('photo').value='';drawDraft()}
// GIFky: v správe je uložený iba odkaz na GIPHY v tvare "[gif]https://media….giphy.com/…" (bez zmeny databázy)
const GIF_RE=/^\[gif\](https:\/\/(?:media[0-9]*|i)\.giphy\.com\/[A-Za-z0-9_\-=.\/]+)$/;
const gifOf=b=>GIF_RE.exec(b||'')?.[1]||null;
const msgText=b=>gifOf(b)?'GIF':b;
const gifOn=()=>typeof GIPHY_KEY==='string'&&GIPHY_KEY.length>10;
// Tlačidlo "+" otvorí dolné rolovacie menu (ako na Messengeri): fotka alebo GIF. Platí vo všetkých chatoch.
function plusHtml(){
 if(!gifOn())return `<label class="clip" aria-label="Pridať fotku">${ico('camera')}<input id="photo" type="file" accept="image/*" hidden></label>`;
 return `<div class="plusw"><button type="button" class="plusbtn" onclick="plusOpen()" aria-label="Pridať fotku alebo GIF" aria-expanded="false">+</button><div id="plusm" class="sheet" role="dialog" aria-label="Pridať" hidden><i class="grab"></i><label class="pm">${ico('camera')}<span><b>Fotka</b><small>Z galérie alebo odfotiť</small></span><input id="photo" type="file" accept="image/*" hidden></label><button type="button" class="pm" onclick="sheetClose();gifOpen()"><em class="gifi">GIF</em><span><b>GIF</b><small>Vyhľadaj na GIPHY</small></span></button></div></div>`;
}
function sheetShow(id){const bg=$('sheetbg'),el=$(id);if(!bg||!el)return;bg.hidden=false;el.hidden=false;document.querySelector('.plusbtn')?.setAttribute('aria-expanded','true')}
function sheetClose(){['plusm','gifp','sheetbg'].forEach(i=>{const e=$(i);if(e)e.hidden=true});document.querySelector('.plusbtn')?.setAttribute('aria-expanded','false')}
const plusOpen=()=>sheetShow('plusm'),plusClose=sheetClose;
document.addEventListener('keydown',e=>{if(e.key==='Escape')sheetClose()});
let sheetY=0;
document.addEventListener('touchstart',e=>{sheetY=e.target.closest?.('.sheet .grab')?e.touches[0].clientY:0},{passive:true});
document.addEventListener('touchmove',e=>{if(sheetY&&e.touches[0].clientY-sheetY>50){sheetY=0;sheetClose()}},{passive:true});
let gifTimer=0;
function gifOpen(){if(!$('gifp'))return;$('gifq').value='';sheetShow('gifp');gifLoad('')}
function gifTyped(){clearTimeout(gifTimer);gifTimer=setTimeout(()=>gifLoad($('gifq').value.trim()),400)}
async function gifLoad(q){
 const box=$('gifr');if(!box)return;box.innerHTML='<p class="mute">Načítavam…</p>';
 try{
  const u=`https://api.giphy.com/v1/gifs/${q?'search':'trending'}?api_key=${encodeURIComponent(GIPHY_KEY)}&limit=24&rating=pg&bundle=messaging_non_clips${q?'&q='+encodeURIComponent(q):''}`;
  const r=await fetch(u);if(!r.ok)throw new Error(r.status);
  const items=((await r.json()).data||[]).map(g=>{const t=g.images?.fixed_height_small?.url,f=g.images?.fixed_height?.url;if(!t||!f)return null;
   const clean=x=>{const a=new URL(x);return a.origin+a.pathname};try{const s=clean(f),th=clean(t);return GIF_RE.test('[gif]'+s)&&GIF_RE.test('[gif]'+th)?{s,th,alt:g.title||'GIF'}:null}catch{return null}}).filter(Boolean);
  if($('gifr')!==box)return;
  box.innerHTML=items.length?items.map(g=>`<img src="${g.th}" alt="${esc(g.alt)}" loading="lazy" data-g="${g.s}" onclick="gifSend(this.dataset.g)">`).join(''):'<p class="mute">Nič sa nenašlo.</p>';
 }catch{box.innerHTML='<p class="mute">GIFky sa nepodarilo načítať. Skús to neskôr.</p>'}
}
async function gifSend(url){
 if(!GIF_RE.test('[gif]'+url))return;
 const row={body:'[gif]'+url,reply_to:replyTo?.id??null};if(peer)row.recipient=peer;
 ok(await sb.from('messages').insert(row));
 sheetClose();
 cancelDraft();await loadChat();$('list').scrollTop=$('list').scrollHeight;readAll();
}
async function send(e){
 e.preventDefault();
 const body=$('text').value.trim(),f=$('photo')?.files[0],btn=e.target.querySelector('button:not([type=button])');
 if(!body&&!f)return;
 btn.disabled=true;
 try{
  const row={body,reply_to:replyTo?.id??null};
  if(peer)row.recipient=peer;
  if(f)row.photo=await upload(f,1600);
  ok(await sb.from('messages').insert(row));
  $('text').value='';cancelDraft();await loadChat();$('list').scrollTop=$('list').scrollHeight;readAll();
 }finally{btn.disabled=false}
}
const query=()=>{const q=sb.from('messages').select('*,reactions(user_id,emoji)').order('id',{ascending:false});
 return peer?q.or(`and(author.eq.${me.id},recipient.eq.${peer}),and(author.eq.${peer},recipient.eq.${me.id})`):q.is('recipient',null)};
async function loadChat(){
 const n=++seq;
 const rows=ok(await(oldest?query().gte('id',oldest).limit(1000):query().limit(30)));
 if(n!==seq)return;
 if(!oldest){more=rows.length===30;oldest=rows.length?rows[rows.length-1].id:0}
 await paint(rows.reverse());
}
async function loadOlder(){
 if(!more||loadingOld||!oldest)return;loadingOld=true;
 try{const rows=ok(await query().lt('id',oldest).limit(30));more=rows.length===30;
  if(rows.length){oldest=rows[rows.length-1].id;const l=$('list'),h=l.scrollHeight;await paint([...rows.reverse(),...msgs]);l.scrollTop+=l.scrollHeight-h}
 }finally{loadingOld=false}
}
async function shareCards(rows){
 const ids=t=>rows.filter(m=>m.share_type===t).map(m=>m.share_id),cards={};
 const card=(t,id,title,sub)=>cards[t+id]=`<button class="share" data-t="${t}" data-i="${esc(id)}" onclick="openShare(this.dataset.t,this.dataset.i)"><b>${esc(title)}</b><span>${esc(sub)}</span></button>`;
 if(ids('post').length)ok(await sb.from('posts').select('*,activities(*)').in('id',ids('post'))).forEach(p=>card('post',String(p.id),p.activities?`${TYPES[p.activities.type]}, ${p.activities.points} b.`:'Príspevok: '+p.category,who(p.author).name+' '+p.caption.slice(0,60)));
 if(ids('challenge').length)ok(await sb.from('challenges').select().in('id',ids('challenge'))).forEach(c=>card('challenge',String(c.id),'Family Challenge',c.title));
 if(ids('week').length){const r=ok(await sb.from('weekly_results').select().in('week',ids('week')).eq('place',1));
  ids('week').forEach(w=>card('week',w,'Výsledok týždňa od '+dayText(w),r.filter(x=>x.week===w&&x.points>0).map(x=>`${who(x.user_id).name}, ${x.points} b.`).join(' ')||'Bez víťaza'))}
 return cards;
}
async function paint(rows){
 const have=new Set(rows.map(m=>m.id)),need=rows.map(m=>m.reply_to).filter(i=>i&&!have.has(i));
 const parents=[...rows,...(need.length?ok(await sb.from('messages').select().in('id',need)):[])];
 const cards=await shareCards(rows);await sign(rows.map(m=>m.photo));
 const list=$('list');if(!list||!onChat())return;
 const bottom=nearBottom(list),top=list.scrollTop,last=msgs.at(-1)?.id||0,opened=list.querySelector('.msg.open')?.id;
 msgs=rows;let day='';
 list.innerHTML=rows.map(m=>{
  const d=new Date(m.created_at),label=d.toLocaleDateString('sk',{dateStyle:'full'}),mine=m.author===me.id,p=parents.find(x=>x.id===m.reply_to);
  const sep=label!==day?`<p class="sep">${day=label}</p>`:'';
  const counts=EMOJI.map(e=>[e,m.reactions.filter(r=>r.emoji===e)]).filter(([,r])=>r.length);
  return `${sep}<div class="msg ${mine?'mine':''}" id="m${m.id}">${mine?'':av(who(m.author))}<div class="bubble" tabindex="0" onclick="tapMsg(this)" onpointerdown="hold(this)" onpointerup="unhold()" onpointerleave="unhold()" onpointercancel="unhold()" oncontextmenu="return false">
  <small>${esc(who(m.author).name)} ${d.toLocaleTimeString('sk',{hour:'2-digit',minute:'2-digit'})}</small>
  ${m.deleted_at?'<i>Správa bola zmazaná</i>':`${p?`<p class="quote">${esc(who(p.author).name)}: ${esc(p.deleted_at?'zmazaná správa':msgText(p.body)||'fotka')}</p>`:''}${m.photo?`<img src="${urls[m.photo]}" alt="Fotka v chate">`:''}${m.share_type?cards[m.share_type+m.share_id]||'<i>Obsah už nie je dostupný</i>':''}${gifOf(m.body)?`<img class="gif" src="${gifOf(m.body)}" alt="GIF" loading="lazy">`:`<p>${esc(m.body)}</p>`}`}
  <div>${counts.map(([e,r])=>`<button class="sm ${r.some(x=>x.user_id===me.id)?'on':''}" onclick="event.stopPropagation();react(${m.id},'${e}')">${e} ${r.length}</button>`).join('')}</div></div>
  ${m.deleted_at?'':`<div class="actions">${EMOJI.map(e=>`<button class="sm" onclick="react(${m.id},'${e}')">${e}</button>`).join('')}<button class="sm" onclick="reply(${m.id})">Odpovedať</button>${m.body&&!gifOf(m.body)?`<button class="sm" onclick="copyMsg(${m.id})">Kopírovať</button>`:''}${mine||me.role==='admin'?`<button class="sm" onclick="removeMsg(${m.id})">Zmazať</button>`:''}</div>`}</div>`}).join('')||empty('Zatiaľ žiadne správy. Napíš prvú.');
 if(opened)$(opened)?.classList.add('open');
 const fresh=last&&rows.at(-1)?.id>last;
 if(bottom){list.scrollTop=list.scrollHeight;readAll()}else{list.scrollTop=top;if(fresh)$('newer').hidden=false;updateBadge()}
}
async function readAll(){const m=msgs.at(-1);if(!m||document.hidden||!onChat())return;ok(await(peer?sb.rpc('mark_dm_read',{p:peer,m:m.id}):sb.rpc('mark_read',{m:m.id})));updateBadge();bellCount()}
async function react(id,emoji){
 const had=msgs.find(m=>m.id===id).reactions.some(r=>r.user_id===me.id&&r.emoji===emoji),row={message_id:id,emoji};
 ok(await(had?sb.from('reactions').delete().match({...row,user_id:me.id}):sb.from('reactions').insert(row)));loadChat();
}
function reply(id){replyTo=msgs.find(m=>m.id===id);drawDraft();$('text').focus()}
async function copyMsg(id){await navigator.clipboard.writeText(msgs.find(m=>m.id===id).body);say('Skopírované.')}
async function removeMsg(id){
 if(!confirm('Zmazať správu pre všetkých?'))return;
 const photo=msgs.find(m=>m.id===id).photo;
 ok(await sb.rpc('delete_message',{m:id}));if(photo)await sb.storage.from('photos').remove([photo]);loadChat();
}

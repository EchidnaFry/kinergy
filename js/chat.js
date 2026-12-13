const EMOJI=['👍','❤️','💪','🔥','😂','👏'];
// v databáze ostávajú pôvodné hodnoty, zobrazujú sa slovom
const REACT={'👍':'Super','❤️':'Ľúbim','💪':'Sila','🔥':'Pecka','😂':'Haha','👏':'Potlesk'};
let msgs=[],oldest=0,replyTo=null,more=true,loadingOld=false,focusOn='',seq=0;
const onChat=()=>location.hash==='#chat';
const nearBottom=el=>el.scrollHeight-el.scrollTop-el.clientHeight<80;

async function share(type,id){
 if(!confirm('Poslať do rodinného chatu?'))return;
 ok(await sb.from('messages').insert({share_type:type,share_id:String(id)}));location.hash='chat';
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
function listen(){
 if(listening)return;listening=true;
 let t;const changed=()=>{clearTimeout(t);t=setTimeout(()=>onChat()?loadChat():updateBadge(),200)};
 sb.channel('family-chat').on('postgres_changes',{event:'*',schema:'public',table:'messages'},changed)
  .on('postgres_changes',{event:'*',schema:'public',table:'reactions'},changed).on('postgres_changes',{event:'*',schema:'public',table:'notifications'},()=>bellCount()).subscribe(s=>{if(s==='SUBSCRIBED')changed()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)changed()});
}
async function chatView(){
 app.innerHTML=`<div class="chat"><h1>Family Chat</h1><div id="list" aria-live="polite"></div><button id="newer" class="sm" hidden>↓ Nové správy</button>
 <div id="draft"></div><form id="send"><label class="clip" aria-label="Pridať fotku">${ico('camera')}<input id="photo" type="file" accept="image/*" hidden></label><textarea id="text" rows="1" maxlength="2000" placeholder="Správa"></textarea><button>Poslať</button></form></div>${navHtml('chat')}`;
 msgs=[];oldest=0;more=true;replyTo=null;
 const list=$('list');
 list.onscroll=()=>{if(list.scrollTop<60)loadOlder();if(nearBottom(list)){$('newer').hidden=true;readAll()}};
 $('newer').onclick=()=>{list.scrollTop=list.scrollHeight};
 $('photo').onchange=drawDraft;$('send').onsubmit=send;
 await loadChat();list.scrollTop=list.scrollHeight;updateBadge();
}
function drawDraft(){
 const f=$('photo').files[0];
 $('draft').innerHTML=(replyTo?`<p class="quote">Odpoveď: ${esc(replyTo.body||'fotka')}</p>`:'')+(f?`<img src="${URL.createObjectURL(f)}" alt="Náhľad">`:'')+(replyTo||f?'<button class="sm" onclick="cancelDraft()">Zrušiť</button>':'');
}
function cancelDraft(){replyTo=null;$('photo').value='';drawDraft()}
async function send(e){
 e.preventDefault();
 const body=$('text').value.trim(),f=$('photo').files[0],btn=e.target.querySelector('button');
 if(!body&&!f)return;
 btn.disabled=true;
 try{
  const row={body,reply_to:replyTo?.id??null};
  if(f)row.photo=await upload(f,1600);
  ok(await sb.from('messages').insert(row));
  $('text').value='';cancelDraft();await loadChat();$('list').scrollTop=$('list').scrollHeight;readAll();
 }finally{btn.disabled=false}
}
const query=()=>sb.from('messages').select('*,reactions(user_id,emoji)').order('id',{ascending:false});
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
  return `${sep}<div class="msg ${mine?'mine':''}" id="m${m.id}">${mine?'':av(who(m.author))}<div class="bubble" tabindex="0" onclick="this.parentNode.classList.toggle('open')">
  <small>${esc(who(m.author).name)} ${d.toLocaleTimeString('sk',{hour:'2-digit',minute:'2-digit'})}</small>
  ${m.deleted_at?'<i>Správa bola zmazaná</i>':`${p?`<p class="quote">${esc(who(p.author).name)}: ${esc(p.deleted_at?'zmazaná správa':p.body||'fotka')}</p>`:''}${m.photo?`<img src="${urls[m.photo]}" alt="Fotka v chate">`:''}${m.share_type?cards[m.share_type+m.share_id]||'<i>Obsah už nie je dostupný</i>':''}<p>${esc(m.body)}</p>`}
  <div>${counts.map(([e,r])=>`<button class="sm ${r.some(x=>x.user_id===me.id)?'on':''}" onclick="event.stopPropagation();react(${m.id},'${e}')">${REACT[e]} ${r.length}</button>`).join('')}</div></div>
  ${m.deleted_at?'':`<div class="actions">${EMOJI.map(e=>`<button class="sm" onclick="react(${m.id},'${e}')">${REACT[e]}</button>`).join('')}<button class="sm" onclick="reply(${m.id})">Odpovedať</button>${m.body?`<button class="sm" onclick="copyMsg(${m.id})">Kopírovať</button>`:''}${mine||me.role==='admin'?`<button class="sm" onclick="removeMsg(${m.id})">Zmazať</button>`:''}</div>`}</div>`}).join('')||empty('Zatiaľ žiadne správy. Napíš rodine prvú.');
 if(opened)$(opened)?.classList.add('open');
 const fresh=last&&rows.at(-1)?.id>last;
 if(bottom){list.scrollTop=list.scrollHeight;readAll()}else{list.scrollTop=top;if(fresh)$('newer').hidden=false;updateBadge()}
}
async function readAll(){const m=msgs.at(-1);if(!m||document.hidden||!onChat())return;ok(await sb.rpc('mark_read',{m:m.id}));updateBadge();bellCount()}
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

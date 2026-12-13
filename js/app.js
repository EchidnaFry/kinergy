const app=document.getElementById('app'),$=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let sb,me,members=[],urls={},timer,listening=false;
setInterval(()=>urls={},3000e3);
const say=(t,kind='ok')=>{const m=$('msg');m.className=kind;m.textContent=t;clearTimeout(timer);timer=setTimeout(()=>m.textContent='',5000)};
const fail=t=>say(t,'err');
// Zrozumiteľná chyba namiesto surovej správy z databázy. Vlastné hlášky z databázy (RAISE) prechádzajú bezo zmeny.
const human=e=>{const m=String(e?.message||e||'');
 if(!navigator.onLine||/failed to fetch|networkerror|load failed|network request failed/i.test(m))return 'Chýba pripojenie k internetu. Skús to znova.';
 if(/invalid login/i.test(m))return 'Nesprávny e-mail alebo heslo.';
 if(/email not confirmed/i.test(m))return 'Najprv potvrď e-mail (pozri aj spam).';
 if(e?.code==='23505')return 'Táto hodnota už existuje (napr. používateľské meno je obsadené).';
 if(e?.code==='23514')return 'Zadané hodnoty nie sú platné. Skontroluj ich.';
 if(e?.code==='42501'||/row-level security|permission denied/i.test(m))return 'Na túto akciu nemáš oprávnenie.';
 if(/exceeded the maximum allowed size|payload too large/i.test(m))return 'Fotka je príliš veľká.';
 return m||'Niečo sa pokazilo. Skús to znova.'};
const ok=r=>{if(r.error){fail(human(r.error));throw r.error}return r.data};
const empty=(t,cta,href)=>`<div class="state"><p>${t}</p>${cta?`<a class="btn" href="${href}">${cta}</a>`:''}</div>`;
const logo='<div class="logo"><img src="icons/icon-192.png" alt="">KINERGY</div>';
const who=id=>members.find(m=>m.id===id)||{name:'?'};
const av=(m,big='')=>urls[m.avatar]?`<img class="av ${big}${storyRing(m.id)}" src="${urls[m.avatar]}" alt="">`:`<span class="av ${big}${storyRing(m.id)}">${esc(m.name[0])}</span>`;
const person=id=>`<a class="row" href="#u/${id}" style="color:#fff;text-decoration:none">${av(who(id))}<b>${esc(who(id).name)}</b>${who(id).junior?'<small class="mute">junior</small>':''}</a>`;
const ICONS={wall:'M4 4h16v6H4zM4 14h16v6H4z',photos:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',stats:'M5 20v-8M12 20V4M19 20v-11',cal:'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',body:'M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v4',habits:'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M8 12l3 3 5-6',people:'M9 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M7 20v-2a5 5 0 0 1 10 0v2M3 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0M17 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0M2 19v-1a3 3 0 0 1 3-3M22 19v-1a3 3 0 0 0-3-3',chat:'M4 4h16v12H9l-5 4z',bell:'M6 9a6 6 0 0112 0c0 7 3 7 3 9H3c0-2 3-2 3-9M10 21h4',gear:'M4 7h16M4 17h16M9 4v6M15 14v6',heart:'M12 21C5 15 2 12 2 8a5 5 0 0110-1 5 5 0 0110 1c0 4-3 7-10 13z',camera:'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 100-8 4 4 0 000 8z',check:'M5 12.5l4.5 4.5L19 7',timer:'M12 6a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 10v4l2.5 1.5M9.5 2.5h5',route:'M5 20a2 2 0 1 0 0-4a2 2 0 1 0 0 4M19 8a2 2 0 1 0 0-4a2 2 0 1 0 0 4M7 18h7a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h7',checks:'M2 12.5l4.5 4.5L15 7.5M10 16.5l1 1L21 7'};
const ico=k=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[k]}"/></svg>`;
const CATS=['Gym','Running','Walking','Cycling','Hiking','Nutrition','Personal achievement','Other'];
const NAV=[['home','Domov','M3 11l9-8 9 8v10h-6v-6H9v6H3z'],['board','Rebríček','M4 21v-7h4v7M10 21V5h4v16M16 21v-11h4v11'],['create','Pridať','M12 5v14M5 12h14'],['ch','Výzvy','M5 21V4h13l-3 4 3 4H5'],['me','Profil','M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-8 15-8 16 0']];

async function sign(paths){
 const p=paths.filter(x=>x&&!urls[x]);
 if(p.length)ok(await sb.storage.from('photos').createSignedUrls(p,3600)).forEach(s=>urls[s.path]=s.signedUrl);
}
function auth(join){
 const code=new URLSearchParams(location.search).get('invite')||'';
 join=join??!!code;
 app.innerHTML=`${logo}<h1>Better together.</h1><form id="f">
 ${join?`<input name="invite" placeholder="Pozývací kód" value="${esc(code)}" required><input name="name" placeholder="Meno" required maxlength="40"><input name="username" placeholder="Používateľské meno (malé písmená)" pattern="[a-z0-9_.]{3,20}" required><input name="family" placeholder="Názov rodiny (vypĺňa iba prvý správca)">`:''}
 <input name="email" type="email" placeholder="E-mail" required><input name="password" type="password" placeholder="Heslo (aspoň 8 znakov)" minlength="8" required>
 <button>${join?'Vytvoriť účet':'Prihlásiť sa'}</button></form>
 <button class="sm" onclick="auth(${!join})" style="margin-top:14px">${join?'Už mám účet':'Mám pozvánku'}</button>`;
 $('f').onsubmit=async e=>{e.preventDefault();const {email,password,...data}=Object.fromEntries(new FormData(e.target));
  if(!join){const b=e.target.querySelector('button');b.disabled=true;try{ok(await sb.auth.signInWithPassword({email,password}));await start()}catch{}finally{b.disabled=false}return}
  const r=await sb.auth.signUp({email,password,options:{data,emailRedirectTo:location.origin+location.pathname}});
  if(r.error)return fail(navigator.onLine?'Registrácia zlyhala. Skontroluj pozvánku a skús iné používateľské meno.':human(r.error));
  history.replaceState(null,'',location.pathname);auth(false);say('Skontroluj e-mail a potvrď adresu, potom sa prihlás.')};
}
// Údržbové RPC bežia naraz a najviac raz za minútu, aby nebrzdili každé prekliknutie.
let kept=0;const pages=new Map(),KEEP=['home','feed','overview','board','me','ch'];
const upkeep=async()=>{if(Date.now()-kept<60e3)return;kept=Date.now();try{ok(await sb.rpc('sync_badges'));await Promise.all([sb.rpc('auto_challenge'),sb.rpc('apply_penalties'),sb.rpc('apply_task_penalties'),sb.rpc('weekly_report_notice')])}catch(e){kept=0;throw e}};
async function start(){
 const {data:{session}}=await sb.auth.getSession();
 if(!session)return auth();
 members=ok(await sb.from('members').select());
 me=members.find(m=>m.id===session.user.id);
 if(!me){await sb.auth.signOut();auth(false);return fail('Účet ešte nie je aktívny. Potvrď e-mail z odkazu, ktorý sme ti poslali, a prihlás sa znova.')}
 listen();render();
}
const navHtml=view=>{const on={feed:'home',overview:'home',post:'home',stats:'me',cal:'me',body:'me',wall:'me',habits:'me',family:'home',report:'board',u:'me'}[view]||view;
 const top=`<div class="top"><a href="#family" aria-label="Členovia rodiny">${ico('people')}</a><a href="#chat" aria-label="Správy">${ico('chat')}<em id="unread"></em></a><a href="#notif" aria-label="Upozornenia">${ico('bell')}<em id="bell"></em></a>${quickTop()}</div>`;
 return `${['home','feed'].includes(view)?top:''}${timerBar()}<nav aria-label="Hlavná navigácia">${NAV.map(([k,l,d])=>`<button class="${k==='create'?'fab ':''}${on===k?'on':''}" ${on===k?'aria-current="page"':''} onclick="location.hash='${k}'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg><span>${l}</span></button>`).join('')}</nav>`};
let rseq=0;
async function render(){
 if(!me)return;
 const n=++rseq,[view]=(location.hash.slice(1)||'home').split('/');
 if(!app.querySelector('nav'))app.innerHTML=logo+'<div class="load" role="status"><i></i>Načítavam…</div>';
 const seen=pages.get(location.hash||'#home');if(seen)app.innerHTML=seen;
 app.classList.add('busy');
 try{await draw(n)}
 catch(e){if(n===rseq)app.innerHTML=logo+`<div class="state err" role="alert"><h2>Nepodarilo sa načítať</h2><p>${esc(human(e))}</p><button onclick="render()">Skúsiť znova</button></div>`+navHtml(view)}
 finally{if(n===rseq)app.classList.remove('busy')}
}
async function draw(n){
 const [view,arg]=(location.hash.slice(1)||'home').split('/');
 [members]=await Promise.all([sb.from('members').select().then(ok),loadStories()]);me=who(me.id);
 await sign(members.map(m=>m.avatar));
 let h='';
 if(n!==rseq)return;
 if(view==='chat')return chatView(arg);
 else if(view==='overview')h=await dashboardHtml();
 else if(view==='stats'){const su=members.some(x=>x.id===arg)?arg:me.id;h=await profileTop(su,'stats')+await statsHtmlPage(su)+await progressHtml(su)}
 else if(view==='cal'){const [,u,m,d]=location.hash.slice(1).split('/'),id=members.some(x=>x.id===u)?u:undefined;
  h=await profileTop(id||me.id,'cal')+await calendarHtml(id,/^\d{4}-(0[1-9]|1[0-2])$/.test(m)?m:undefined,/^\d{4}-\d{2}-\d{2}$/.test(d)?d:undefined)}
 else if(view==='body'){const bu=members.some(x=>x.id===arg)?arg:me.id;h=await profileTop(bu,'body')+(who(bu).junior?empty('V junior režime sa váha ani kalórie nezobrazujú.'):await bodyHtml(bu))}
 else if(view==='report')h=await reportHtml(arg);
 else if(view==='family')h=`<h1>Rodina</h1>${members.map(m=>`<a class="card row" href="#${m.id===me.id?'me':'u/'+m.id}">${av(m,'big')}<div><b>${esc(m.name)}</b><br><span class="mute">@${esc(m.username)}</span></div></a>`).join('')}`;
 else if(view==='habits'){const hu=members.some(x=>x.id===arg)?arg:me.id;h=await profileTop(hu,'habits')+await habitsHtml(hu)}
 else if(view==='settings')h=await settingsHtml();
 else if(view==='notif')h=await notificationsHtml();
 else if(view==='ch')h=await challengesHtml(arg);
 else if(view==='board')h=await boardHtml();
 else if(view==='create')h=arg==='timer'?timerHtml():await createHtml(arg);
 else{
  const uid=view==='u'?arg:view==='me'?me.id:null;
  if(view==='u'&&!members.some(x=>x.id===uid)){app.innerHTML=logo+empty('Tento profil sa nenašiel.','Späť domov','#home')+navHtml('me');return}
  if(uid){const [top,grid]=await Promise.all([profileTop(uid,'photos'),photosHtml(uid)]);if(n!==rseq)return;h=top+grid}
  else{
  let q=sb.from('posts').select('*,activities(*),likes(user_id),comments(id,author,body)').order('created_at',{ascending:false}).limit(50);
  if(view==='post')q=q.eq('id',arg);
  const wu=view==='wall'?(members.some(x=>x.id===arg)?arg:me.id):null;
  if(wu)q=q.eq('author',wu);
  const posts=ok(await q);await sign(posts.map(p=>p.photo));
  h=(wu?await profileTop(wu,'wall'):logo)+(view==='home'||view==='feed'?homeTabs('home')+storyTray()+statusBox():'')+(view==='post'?'<button class="sm back" onclick="history.length>1?history.back():location.hash=\'home\'">‹ Späť</button>':'');
  h+=posts.map(p=>{const liked=p.likes.some(l=>l.user_id===me.id),mine=p.author===me.id;return `<article class="post"><div class="row">${person(p.author)}<details class="menu end"><summary aria-label="Možnosti príspevku">⋯</summary><div>
   <button onclick="share('post',${p.id})">Poslať do chatu</button><button onclick="shareOut(${p.id})">Zdieľať</button>
   ${mine&&p.activity_id&&p.activities?.source==='manual'?`<button onclick="location.hash='create/${p.activity_id}'">Upraviť</button>`:''}${mine||me.role==='admin'?`<button class="del" onclick="${p.activity_id?`removeActivity(${p.activity_id})`:`removePost(${p.id})`}">Zmazať</button>`:''}</div></details></div>
   <span class="mute when">${p.category==='Other'?'':p.category+', '}${new Date(p.created_at).toLocaleString('sk')}</span>${activityLine(p.activities)}${p.photo?`<img loading="lazy" decoding="async" src="${urls[p.photo]}" alt="${esc(p.caption)}">`:''}
   <p>${esc(p.caption)}</p><div class="row"><button class="sm ${liked?'on':''}" aria-label="Páči sa mi" onclick="like(${p.id},this)">${ico('heart')} ${p.likes.length}</button></div>
   <details class="com" ${openCom.has(p.id)?'open':''} ontoggle="openCom[this.open?'add':'delete'](${p.id})"><summary class="mute">${p.comments.length?`Zobraziť komentáre (${p.comments.length})`:'Pridať komentár'}</summary>${p.comments.sort((a,b)=>a.id-b.id).map(c=>`<p><b>${esc(who(c.author).name)}</b> ${esc(c.body)}</p>`).join('')}
   <input placeholder="Komentár a Enter" enterkeyhint="send" maxlength="500" onkeydown="if(event.key==='Enter')comment(${p.id},this)"></details></article>`}).join('')||empty('Zatiaľ tu nič nie je.','Pridať prvý príspevok','#create');
  }
 }
 if(n!==rseq)return;
 app.innerHTML=h+navHtml(view);
 if(KEEP.includes(view)&&!arg)pages.set(location.hash||'#home',app.innerHTML);
 focusShared();updateBadge();bellCount();
 celebrate();
}
// Profil ako na Instagrame: hlavička, tri záložky a mriežka fotiek.
async function profileTop(uid,on){
 const m=who(uid),[cnt,lb]=await Promise.all([sb.from('posts').select('id',{count:'exact',head:true}).eq('author',uid),sb.rpc('leaderboard',{period:'all'})]);
 ok(cnt);const st=ok(lb).find(r=>r.user_id===uid),mine=uid===me.id;
 return `<header class="profile">${urls[m.avatar]?`<button type="button" class="avbtn" onclick="zoomAvatar('${esc(m.id)}')" aria-label="Zväčšiť profilovú fotku">${av(m,'big')}</button>`:av(m,'big')}<div><h1>${esc(m.name)}</h1><p class="mute">@${esc(m.username)}</p><p class="mute">${cnt.count||0} príspevkov, ${st?st.points:0} bodov</p></div>${mine?`<details class="menu end"><summary aria-label="Možnosti profilu">⋯</summary><div><button onclick="location.hash='settings'">Nastavenia</button></div></details>`:''}</header>
 ${m.bio?`<p>${esc(m.bio)}</p>`:''}${mine?'':`${cheerButtons(uid)}<a class="btn alt" href="#chat/${uid}">Napísať správu</a>`}
 <div class="ptabs" role="navigation" aria-label="Profil">${[['photos','Fotky',mine?'#me':'#u/'+uid],['wall','Nástenka','#wall/'+uid],['stats','Štatistiky','#stats/'+uid],['cal','Kalendár','#cal/'+uid],...(m.junior?[]:[['body','Telo','#body/'+uid]]),['habits','Návyky','#habits/'+uid]].map(([k,l,h])=>`<a href="${h}" class="${on===k?'on':''}" aria-label="${l}" title="${l}" ${on===k?'aria-current="page"':''}>${ico(k)}</a>`).join('')}</div>`;
}
async function photosHtml(uid){
 const ps=ok(await sb.from('posts').select('id,photo,caption,category,activities(type,minutes)').eq('author',uid).order('created_at',{ascending:false}).limit(120));
 await sign(ps.map(p=>p.photo));
 if(!ps.length)return uid===me.id?empty('Zatiaľ si nič nepridal.','Pridať príspevok','#create'):empty('Zatiaľ tu nič nie je.');
 return `<div class="photos">${ps.map(p=>p.photo&&urls[p.photo]?`<a href="#post/${p.id}"><img loading="lazy" decoding="async" src="${urls[p.photo]}" alt="${esc(p.caption)}"></a>`
  :`<a class="txt" href="#post/${p.id}">${esc((p.caption||(p.activities?TYPES[p.activities.type]+', '+p.activities.minutes+' min':p.category==='Other'?'Príspevok':p.category)).slice(0,70))}</a>`).join('')}</div>`;
}
async function upload(file,size,bucket='photos'){
 if(!file.type.startsWith('image/')||file.size>25e6){fail('Vyber fotku do 25 MB.');throw new Error('file')}
 const img=await createImageBitmap(file).catch(e=>{fail('Fotku sa nepodarilo načítať.');throw e});
 const s=Math.min(1,size/Math.max(img.width,img.height)),c=document.createElement('canvas');
 c.width=img.width*s;c.height=img.height*s;c.getContext('2d').drawImage(img,0,0,c.width,c.height);
 const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.82)),path=`${me.id}/${crypto.randomUUID()}.jpg`;
 ok(await sb.storage.from(bucket).upload(path,blob,{contentType:'image/jpeg'}));return path;
}
async function postStatus(btn){
 const f=$('sphoto').files[0],caption=$('status').value.trim();
 if(!f&&!caption)return fail('Napíš niečo alebo vyber fotku.');
 btn.disabled=true;
 try{const photo=f?await upload(f,1280):null;ok(await sb.from('posts').insert({photo,category:'Other',caption}));say('Zverejnené.');location.hash='feed'}finally{btn.disabled=false}
}
const openCom=new Set();
// Rýchly status priamo na úvodnej strane (bez fotky). Fotku a dlhší text pridáš cez Pridať > Príspevok.
const statusBox=()=>`<div class="compose"><input id="qstatus" maxlength="2000" placeholder="Čo máš nové? Napr. ideme do hory" aria-label="Status" enterkeyhint="send" onkeydown="if(event.key==='Enter')quickStatus(this)"><button class="sm" onclick="quickStatus($('qstatus'))">Zdieľať</button></div>`;
async function quickStatus(el){
 const caption=el.value.trim();if(!caption||el.disabled)return;el.disabled=true;
 try{ok(await sb.from('posts').insert({photo:null,category:'Other',caption}));el.value='';pages.clear();say('Zverejnené.');await render()}finally{el.disabled=false}
}
// Profilová fotka na celú obrazovku. Ťuknutím alebo Esc sa zavrie.
function zoomAvatar(id){
 if(userStories(id).length)return openStory(id);
 const m=who(id),src=urls[m.avatar];if(!src)return;
 document.querySelector('.zoom')?.remove();
 const z=document.createElement('div');z.className='zoom';z.setAttribute('role','dialog');z.setAttribute('aria-label','Profilová fotka: '+m.name);
 const img=document.createElement('img');img.src=src;img.alt=m.name;z.append(img);z.onclick=()=>z.remove();document.body.append(z);
}
async function shareOut(id){const url=location.origin+location.pathname+'#post/'+id;
 if(navigator.share)await navigator.share({title:'KINERGY',url}).catch(()=>{});else{await navigator.clipboard.writeText(url);say('Odkaz skopírovaný.')}}
// Lajk a komentár menia iba dané miesto, stránka sa neprekresľuje a neposúva.
async function like(id,btn){
 const paintLike=on=>{btn.classList.toggle('on',on);btn.lastChild.textContent=' '+(Number(btn.lastChild.textContent)+(on?1:-1))};
 const on=!btn.classList.contains('on');btn.disabled=true;paintLike(on);
 try{ok(await(on?sb.from('likes').insert({post_id:id}):sb.from('likes').delete().match({post_id:id,user_id:me.id})));pages.clear()}
 catch{paintLike(!on)}finally{btn.disabled=false}
}
async function comment(id,el){
 const body=el.value.trim();if(!body||el.disabled)return;el.disabled=true;
 try{ok(await sb.from('comments').insert({post_id:id,body}));pages.clear();
  el.insertAdjacentHTML('beforebegin',`<p><b>${esc(me.name)}</b> ${esc(body)}</p>`);el.value='';
  el.parentNode.querySelector('summary').textContent=`Zobraziť komentáre (${el.parentNode.querySelectorAll('p').length})`}
 finally{el.disabled=false}
}
async function removePost(id){
 if(!confirm('Zmazať príspevok?'))return;
 const [p]=ok(await sb.from('posts').select('photo').eq('id',id));
 ok(await sb.from('posts').delete().eq('id',id));
 if(p?.photo)await sb.storage.from('photos').remove([p.photo]);
 say('Príspevok zmazaný.');render();
}
async function saveProfile(btn){
 const d={name:$('nm').value.trim(),username:$('un').value.trim(),bio:$('bio').value.trim()},f=$('ava').files[0];
 if(!d.name)return fail('Meno nesmie byť prázdne.');
 if(!/^[a-z0-9_.]{3,20}$/.test(d.username))return fail('Používateľské meno: 3 až 20 malých písmen, čísel, bodiek alebo podčiarkovníkov.');
 btn.disabled=true;
 try{if(f)d.avatar=await upload(f,1000);
  ok(await sb.from('members').update(d).eq('id',me.id));say('Profil uložený.');await render()}
 finally{btn.disabled=false}
}
async function setJunior(el){
 ok(await sb.from('members').update({junior:el.checked}).eq('id',me.id));me.junior=el.checked;say(el.checked?'Junior režim zapnutý.':'Junior režim vypnutý.');await render()}
async function settingsHtml(){
 return updateCard()+`<h1>Nastavenia</h1><h2>Profil</h2><input id="nm" value="${esc(me.name)}" maxlength="40" aria-label="Meno" placeholder="Meno"><input id="un" value="${esc(me.username)}" aria-label="Používateľské meno" placeholder="Používateľské meno"><textarea id="bio" maxlength="200" placeholder="Bio" aria-label="Bio">${esc(me.bio)}</textarea>
 <label class="mute">Profilová fotka<input id="ava" type="file" accept="image/*"></label><button onclick="saveProfile(this)">Uložiť profil</button>
 <label class="check"><input type="checkbox" ${me.junior?'checked':''} onchange="setJunior(this)"> Junior režim</label><p class="mute">Bez trestných bodov a úrovne Extrém, ľahšia týždenná úloha, bez váhy a kalórií. Pri mene je vidno „junior“.</p>
 ${me.role==='admin'?'<h2>Pozvánky</h2><p class="mute">Odkaz platí 7 dní a pre jedného človeka.</p><button onclick="invite()">Vytvoriť pozvánku</button><input id="link" readonly placeholder="Tu sa zobrazí odkaz" aria-label="Odkaz na pozvánku">':''}
 ${me.role==='admin'?await adminHtml():''}
 ${themeHtml()}
 <h2>Upozornenia</h2>${await notifSettingsHtml()}
 <h2>Aplikácia</h2>${installHtml()}<button class="sm" onclick="logout()" style="margin-top:14px">Odhlásiť sa</button>`;
}
let installEv;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEv=e});
addEventListener('appinstalled',()=>{installEv=null});
const installHtml=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone?'<p class="mute">Aplikácia je nainštalovaná.</p>'
 :installEv?'<button onclick="installApp()">Nainštalovať aplikáciu</button>'
 :/iphone|ipad/i.test(navigator.userAgent)?'<p class="mute">iPhone/iPad: v Safari klepni na Zdieľať a vyber „Pridať na plochu“.</p>'
 :'<p class="mute">Inštalácia: v ponuke prehliadača vyber „Nainštalovať aplikáciu“ alebo „Pridať na plochu“.</p>';
async function installApp(){if(!installEv)return;installEv.prompt();await installEv.userChoice;installEv=null;render()}
async function invite(){
 const code=crypto.randomUUID();ok(await sb.from('invites').insert({code}));
 $('link').value=location.origin+location.pathname+'?invite='+code;$('link').select();say('Pozvánka vytvorená. Odkaz je v poli nižšie.');
}
async function logout(){await dropPush().catch(()=>{});await sb.removeAllChannels();listening=false;await sb.auth.signOut();me=null;urls={};pages.clear();kept=0;location.hash='';auth(false)}
if(!window.supabase||SUPABASE_URL.includes('TVOJ'))app.innerHTML=logo+'<p>Doplň údaje v js/config.js (postup je v README.md) a skontroluj internet.</p>';
else{sb=supabase.createClient(SUPABASE_URL,SUPABASE_KEY);addEventListener('hashchange',render);
 sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT'&&me){me=null;urls={};pages.clear();kept=0;listening=false;auth(false)}});
 start().catch(e=>{app.innerHTML=logo+`<div class="state err" role="alert"><h2>Nepodarilo sa spustiť aplikáciu</h2><p>${esc(human(e))}</p><button onclick="location.reload()">Skúsiť znova</button></div>`})}
// Offline pruh a zachytenie chýb, ktoré by inak ticho zmizli.
const net=document.createElement('div');net.id='net';net.setAttribute('role','status');net.textContent='Si offline. Zmeny sa neuložia, kým sa nepripojíš.';document.body.append(net);
const netState=()=>{net.hidden=navigator.onLine};netState();
addEventListener('online',()=>{netState();if(me)render()});addEventListener('offline',netState);
addEventListener('unhandledrejection',e=>{e.preventDefault();if(!$('msg').textContent)fail(human(e.reason))});
// Klik mimo zatvorí otvorené menu (⋯) a panel akcií pri správe v chate. Esc robí to isté.
const closePops=t=>{
 document.querySelectorAll('.msg.open').forEach(m=>{if(!t||!m.contains(t))m.classList.remove('open')});
 document.querySelectorAll('details.menu[open]').forEach(d=>{if(!t||!d.contains(t))d.open=false});
 const q=document.getElementById('qs');if(q&&!q.hidden&&(!t||!q.parentNode.contains(t)))q.hidden=true;
};
document.addEventListener('click',e=>closePops(e.target));
addEventListener('keydown',e=>{if(e.key==='Escape'){closePops();document.querySelector('.zoom')?.remove()}});
if('serviceWorker' in navigator){navigator.serviceWorker.register('sw.js');watchUpdates()}

// Storky: fotka, krátke video (max 7 s) alebo text, ktoré po 24 hodinách zmizne.
// Modrý rámik okolo profilovky = člen má storku, sivý = už si ju videl. Ťuk vpravo ďalšia, vľavo späť, podržanie pozastaví, potiahnutie nadol zavrie.
const STORY_MAX_S=7,STORY_IMG_MS=5000,STORY_MAX_BYTES=30e6,STORY_VIDEO={'video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov'},STORY_BGS=['g1','g2','g3','g4','g5','g6'];
let stories=[],storySeen=new Set(),SV=null,storyCleaned=0,storyObj='';

// --- dáta
async function loadStories(){
 const [r,v]=await Promise.all([
  sb.from('stories').select('id,author,kind,media,caption,pos,bg,created_at').gt('expires_at',new Date().toISOString()).order('created_at'),
  sb.from('story_views').select('story_id').eq('user_id',me.id)]);
 // Pred spustením migrácie 024 tabuľky ešte nie sú. Appka kvôli tomu nesmie spadnúť, storky sa len nezobrazia.
 if(r.error||v.error){stories=[];storySeen=new Set();return}
 stories=r.data||[];storySeen=new Set((v.data||[]).map(x=>x.story_id));
 cleanStories();
}
// Upratovanie vypršaných storiek: najprv súbory, potom riadky. Stačí, aby appku otvoril ktorýkoľvek člen (max raz za 10 min).
async function cleanStories(){
 if(Date.now()-storyCleaned<600e3)return;storyCleaned=Date.now();
 try{
  const r=await sb.rpc('expired_stories');if(r.error)return;
  if(r.data?.length){const d=await sb.storage.from('stories').remove(r.data);if(d.error)return}
  await sb.rpc('purge_stories');
 }catch{}
}
const userStories=id=>stories.filter(s=>s.author===id);
const storyUnseen=id=>userStories(id).some(s=>s.author!==me.id&&!storySeen.has(s.id));
// Vlastná storka má rámik stále modrý, cudziu zošedne, keď si ju videl celú.
const storyRing=id=>userStories(id).length?(storyUnseen(id)||id===me?.id?' sring':' sring seen'):'';
const storyOrder=()=>{
 const ids=[...new Set(stories.map(s=>s.author))].filter(id=>members.some(m=>m.id===id)),rest=ids.filter(id=>id!==me.id);
 return [...ids.filter(id=>id===me.id),...rest.filter(storyUnseen),...rest.filter(id=>!storyUnseen(id))];
};
const storyAgo=t=>{const m=Math.max(0,Math.round((Date.now()-new Date(t))/6e4));return m<1?'práve teraz':m<60?`pred ${m} min`:`pred ${Math.floor(m/60)} h`};

// --- pás storiek nad feedom
function storyTray(){
 const mine=userStories(me.id).length>0,others=storyOrder().filter(id=>id!==me.id);
 return `<div class="stories" role="list" aria-label="Storky"><div class="sitem" role="listitem"><button type="button" class="sav" onclick="${mine?`openStory('${esc(me.id)}')`:`location.hash='create/story'`}" aria-label="${mine?'Tvoja storka':'Pridať storku'}">${av(me)}</button><button type="button" class="splus" onclick="location.hash='create/story'" aria-label="Pridať storku">+</button><span>Ty</span></div>`
  +others.map(id=>`<div class="sitem" role="listitem"><button type="button" class="sav" onclick="openStory('${esc(id)}')" aria-label="Storka: ${esc(who(id).name)}">${av(who(id))}</button><span>${esc(who(id).name.split(' ')[0])}</span></div>`).join('')+'</div>';
}

// --- prehliadač storiek
async function openStory(uid){
 const order=storyOrder();if(!order.includes(uid))return;
 storyClose();
 const el=document.createElement('div');el.className='story';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','Storky');
 document.body.append(el);document.body.classList.add('story-open');
 SV={el,order,g:order.indexOf(uid),items:[],i:0,t:0,dur:STORY_IMG_MS,paused:false,held:false,panel:false,dirty:false,loading:false,urls:{},views:{},raf:0,last:null,video:null,seq:0,hold:0,px:0,py:0};
 await storyGroup(SV.g);
}
async function storyGroup(g,back){
 const S=SV;if(!S)return;
 if(g<0||g>=S.order.length)return storyClose();
 S.g=g;S.items=userStories(S.order[g]);
 if(!S.items.length)return storyGroup(g+(back?-1:1),back);
 // Začni prvou nevidenou, ak všetky videl, od začiatku. Vlastné vždy od začiatku.
 S.i=back?S.items.length-1:S.order[g]===me.id?0:Math.max(0,S.items.findIndex(s=>!storySeen.has(s.id)));
 await storyShow();
}
async function storySign(S){
 const p=S.items.map(s=>s.media).filter(x=>x&&!S.urls[x]);if(!p.length)return;
 ok(await sb.storage.from('stories').createSignedUrls(p,3600)).forEach(x=>{if(x.signedUrl)S.urls[x.path]=x.signedUrl});
}
async function storyShow(){
 const S=SV;if(!S)return;
 const n=++S.seq,s=S.items[S.i];
 cancelAnimationFrame(S.raf);S.video?.pause();S.video=null;S.t=0;S.last=null;S.paused=false;S.panel=false;S.loading=true;
 try{await storySign(S)}catch{if(SV===S)storyClose();return}
 if(SV!==S||n!==S.seq)return;
 const m=who(s.author),url=s.media?S.urls[s.media]:'';
 if(s.media&&!url){fail('Storku sa nepodarilo načítať.');return storyNext()}
 const media=s.kind==='image'?`<img src="${esc(url)}" alt="">`:s.kind==='video'?`<video src="${esc(url)}" playsinline preload="auto"></video>`:'';
 const canDel=s.author===me.id||me.role==='admin';
 S.el.innerHTML=`<div class="sframe"><div class="smedia ${s.kind==='text'?'sbg-'+esc(s.bg):''}">${media}</div>
  <div class="sbars">${S.items.map((_,k)=>`<i><b style="width:${k<S.i?100:0}%"></b></i>`).join('')}</div>
  <div class="shead">${av(m)}<b>${esc(m.name)}</b><span class="mute">${storyAgo(s.created_at)}</span><span class="end sact">${s.author===me.id?`<button type="button" onclick="storyViewers()" aria-label="Kto videl storku">👁 <span id="sv-n">…</span></button>`:''}${canDel?`<button type="button" onclick="storyDelete()" aria-label="Zmazať storku">🗑</button>`:''}<button type="button" onclick="storyClose()" aria-label="Zavrieť">✕</button></span></div>
  ${s.caption?`<div class="scap p-${esc(s.pos)}"><span>${esc(s.caption)}</span></div>`:''}
  <div class="szone"></div><div class="sviews" id="sviews" hidden></div></div>`;
 S.bars=[...S.el.querySelectorAll('.sbars b')];
 if(s.kind==='video'){
  const v=S.video=S.el.querySelector('video');S.dur=(STORY_MAX_S+.5)*1000;
  v.onloadedmetadata=()=>{if(SV===S&&S.video===v){S.dur=Math.min(v.duration||STORY_MAX_S,STORY_MAX_S+.5)*1000;S.loading=false}};
  v.onended=()=>{if(SV===S&&S.video===v)storyNext()};
  v.onerror=()=>{if(SV===S&&S.video===v){fail('Video sa nepodarilo prehrať.');storyNext()}};
  // So zvukom, ak to prehliadač dovolí. Inak potichu.
  v.play().catch(()=>{v.muted=true;v.play().catch(()=>{})});
 }else{
  S.dur=STORY_IMG_MS;
  const img=S.el.querySelector('img');
  if(img){S.loading=!img.complete;img.onload=()=>{if(SV===S)S.loading=false};img.onerror=()=>{if(SV===S&&n===S.seq){fail('Fotku sa nepodarilo načítať.');storyNext()}};
   setTimeout(()=>{if(SV===S&&n===S.seq)S.loading=false},4000)}
  else S.loading=false;
 }
 const z=S.el.querySelector('.szone'),release=()=>{clearTimeout(S.hold);if(S.held){S.held=false;if(!S.panel)storyPause(false)}};
 z.onpointerdown=e=>{S.px=e.clientX;S.py=e.clientY;S.held=false;clearTimeout(S.hold);S.hold=setTimeout(()=>{S.held=true;storyPause(true)},220)};
 z.onpointerup=e=>{
  clearTimeout(S.hold);
  if(e.clientY-S.py>90){S.held=false;return storyClose()}
  if(S.held)return release();
  const r=z.getBoundingClientRect();(e.clientX-r.left<r.width*.3)?storyPrev():storyNext();
 };
 z.onpointercancel=z.onpointerleave=release;
 if(s.author===me.id)storyLoadViews(s);else storyMark(s);
 S.raf=requestAnimationFrame(storyLoop);
}
function storyLoop(ts){
 const S=SV;if(!S)return;
 const dt=S.last==null?0:ts-S.last;S.last=ts;
 if(!S.paused&&!S.loading){
  S.t=S.video?S.video.currentTime*1000:S.t+dt;
  const b=S.bars?.[S.i];if(b)b.style.width=Math.min(100,S.t/S.dur*100)+'%';
  if(S.t>=S.dur)return storyNext();
 }
 S.raf=requestAnimationFrame(storyLoop);
}
function storyPause(on){const S=SV;if(!S)return;S.paused=on;if(S.video){if(on)S.video.pause();else S.video.play().catch(()=>{})}}
function storyNext(){const S=SV;if(!S)return;if(S.i<S.items.length-1){S.i++;storyShow()}else storyGroup(S.g+1)}
function storyPrev(){const S=SV;if(!S)return;if(S.i>0){S.i--;storyShow()}else if(S.g>0)storyGroup(S.g-1,true);else storyShow()}
function storyClose(){
 const S=SV;if(!S)return;SV=null;
 cancelAnimationFrame(S.raf);clearTimeout(S.hold);S.video?.pause();S.el.remove();document.body.classList.remove('story-open');
 if(S.dirty){pages.clear();render()}
}
// Videnie sa zapíše raz. Zlyhanie nie je dôvod prerušiť pozeranie.
function storyMark(s){
 if(s.author===me.id||storySeen.has(s.id))return;
 storySeen.add(s.id);SV.dirty=true;
 Promise.resolve(sb.from('story_views').insert({story_id:s.id})).then(r=>{if(r.error&&r.error.code!=='23505')storySeen.delete(s.id)}).catch(()=>storySeen.delete(s.id));
}
async function storyLoadViews(s){
 const S=SV;if(!S)return;
 const r=await sb.from('story_views').select('user_id,seen_at').eq('story_id',s.id).order('seen_at');
 if(r.error||SV!==S)return;
 S.views[s.id]=r.data||[];const el=$('sv-n');if(el&&S.items[S.i]===s)el.textContent=S.views[s.id].length;
}
function storyViewers(){
 const S=SV;if(!S)return;const box=$('sviews'),s=S.items[S.i];
 if(!box.hidden){box.hidden=true;S.panel=false;storyPause(false);return}
 const v=S.views[s.id]||[];
 box.innerHTML=v.length?`<b>Videli (${v.length})</b>${v.map(x=>`<p>${esc(who(x.user_id).name)} <span class="mute">${storyAgo(x.seen_at)}</span></p>`).join('')}`:'<p class="mute">Zatiaľ ju nikto nevidel.</p>';
 box.hidden=false;S.panel=true;storyPause(true);
}
async function storyDelete(){
 const S=SV,s=S?.items[S.i];if(!s||(s.author!==me.id&&me.role!=='admin'))return;
 storyPause(true);
 if(!confirm('Zmazať storku?')){if(!S.panel)storyPause(false);return}
 const r=await sb.from('stories').delete().eq('id',s.id);
 if(r.error){fail(human(r.error));storyPause(false);return}
 if(s.media)await sb.storage.from('stories').remove([s.media]);
 stories=stories.filter(x=>x.id!==s.id);S.items=S.items.filter(x=>x.id!==s.id);S.dirty=true;pages.clear();say('Storka zmazaná.');
 if(SV!==S)return;
 if(!S.items.length)return storyGroup(S.g+1);
 S.i=Math.min(S.i,S.items.length-1);storyShow();
}
addEventListener('keydown',e=>{if(!SV)return;if(e.key==='Escape')storyClose();else if(e.key==='ArrowRight')storyNext();else if(e.key==='ArrowLeft')storyPrev()});

// --- vytvorenie storky (Pridať > Storka)
const storyCreateHtml=()=>`<h1>Nová storka</h1>${createTabs('create/story')}
 <div class="spreview sbg-g1" id="spv"><div id="spm"></div><div id="spc" class="scap p-bottom" hidden><span></span></div></div>
 <label class="drop slim">${ico('camera')}<span id="sname">Fotka alebo video (max ${STORY_MAX_S} s)</span><input id="sfile" type="file" accept="image/*,video/*" onchange="storyPick(this)"></label>
 <textarea id="stext" maxlength="200" rows="2" placeholder="Text na storku (nepovinný, môžeš aj emoji)" aria-label="Text storky" oninput="storyPaint()"></textarea>
 <h2>Poloha textu</h2><div class="chips three">${[['top','Hore'],['mid','Stred'],['bottom','Dole']].map(([k,l])=>`<label><input type="radio" name="spos" value="${k}" ${k==='bottom'?'checked':''} onchange="storyPaint()"><span>${l}</span></label>`).join('')}</div>
 <div id="sbgrow"><h2>Pozadie textu</h2><div class="swatches">${STORY_BGS.map(k=>`<label><input type="radio" name="sbg" value="${k}" ${k==='g1'?'checked':''} aria-label="Pozadie ${k.slice(1)}" onchange="storyPaint()"><span class="sbg-${k}"></span></label>`).join('')}</div></div>
 <button onclick="postStory(this)" style="margin-top:16px">Zverejniť na 24 hodín</button><p class="mute">Storka všetkým zmizne po 24 hodinách. Uvidíš, kto ju videl.</p>`;
function storyPaint(){
 const pv=$('spv');if(!pv)return;
 const has=!!$('spm').firstChild,txt=$('stext').value.trim(),pos=document.querySelector('input[name=spos]:checked')?.value||'bottom',bg=document.querySelector('input[name=sbg]:checked')?.value||'g1';
 pv.className='spreview '+(has?'sbg-media':'sbg-'+bg);$('sbgrow').hidden=has;
 const c=$('spc');c.className='scap p-'+pos;c.hidden=!txt;c.firstChild.textContent=txt;
}
function storyPick(inp){
 const f=inp.files[0],m=$('spm'),name=$('sname');
 if(storyObj){URL.revokeObjectURL(storyObj);storyObj=''}
 const reset=()=>{inp.value='';m.textContent='';name.textContent=`Fotka alebo video (max ${STORY_MAX_S} s)`;storyPaint()};
 if(!f)return reset();
 const vid=f.type.startsWith('video/');
 if(!vid&&!f.type.startsWith('image/')){fail('Vyber fotku alebo video.');return reset()}
 if(vid&&!STORY_VIDEO[f.type]){fail('Video musí byť MP4, WebM alebo MOV.');return reset()}
 if(vid&&f.size>STORY_MAX_BYTES){fail('Video je príliš veľké (najviac 30 MB). Skús kratšie.');return reset()}
 const url=storyObj=URL.createObjectURL(f);
 if(!vid){m.innerHTML=`<img alt="" src="${url}">`;name.textContent=f.name;storyPaint();return}
 const v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='metadata';
 v.onloadedmetadata=()=>{
  // Dĺžku vieme zistiť len v prehliadači. Niektoré formáty hlásia „nekonečno“, tam prehrávač aj tak zastaví na 7 s.
  if(isFinite(v.duration)&&v.duration>STORY_MAX_S+.3){fail(`Video môže mať najviac ${STORY_MAX_S} sekúnd (tvoje má ${Math.round(v.duration)} s).`);return reset()}
  m.textContent='';v.loop=true;v.autoplay=true;m.append(v);v.play().catch(()=>{});name.textContent=f.name;storyPaint();
 };
 v.onerror=()=>{fail('Toto video sa nepodarilo načítať. Skús MP4.');reset()};
 v.src=url;
}
async function postStory(btn){
 const f=$('sfile').files[0],caption=$('stext').value.trim(),pos=document.querySelector('input[name=spos]:checked')?.value||'bottom',bg=document.querySelector('input[name=sbg]:checked')?.value||'g1';
 if(!f&&!caption)return fail('Vyber fotku alebo video, alebo napíš text.');
 const vid=!!f&&f.type.startsWith('video/');
 if(vid&&(!STORY_VIDEO[f.type]||f.size>STORY_MAX_BYTES))return fail('Video musí byť MP4, WebM alebo MOV do 30 MB.');
 btn.disabled=true;let path=null;
 try{
  if(f)path=vid?await uploadStoryVideo(f):await upload(f,1080,'stories');
  const r=await sb.from('stories').insert({kind:f?(vid?'video':'image'):'text',media:path,caption,pos,bg:f?'g1':bg});
  if(r.error){if(path)await sb.storage.from('stories').remove([path]);return fail(human(r.error))}
  pages.clear();say('Storka je zverejnená. Zmizne o 24 hodín.');location.hash='feed';
 }finally{btn.disabled=false}
}
async function uploadStoryVideo(f){
 const path=`${me.id}/${crypto.randomUUID()}.${STORY_VIDEO[f.type]}`;
 ok(await sb.storage.from('stories').upload(path,f,{contentType:f.type}));return path;
}

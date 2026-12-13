// Časovač aktivity. Čas sa počíta z uloženého okamihu štartu, nie z bežiaceho počítadla,
// takže beží aj pri zamknutom telefóne, prepnutej alebo zavretej appke, až kým nestlačíš Stop.
// Pauza (semafor, zastávka): ukladá sa okamih pozastavenia a súčet doterajších pauz, takže aj pauza prežije zavretie appky.
const TKEY='kinergy_timer',DKEY='kinergy_draft',LKEY='kinergy_lasttype';
const mem={};
const kget=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return mem[k]??null}};
const kset=(k,v)=>{mem[k]=v;try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const kdel=k=>{delete mem[k];try{localStorage.removeItem(k)}catch{}};
const timerState=()=>{const s=kget(TKEY);if(!(s&&TYPES[s.type]&&Number.isFinite(s.start)&&s.start<=Date.now()+6e4))return null;
 const paused=Number.isFinite(s.paused)&&s.paused>0?s.paused:0,pausedAt=Number.isFinite(s.pausedAt)&&s.pausedAt>=s.start&&s.pausedAt<=Date.now()+6e4?s.pausedAt:0;
 return {type:s.type,start:s.start,paused,pausedAt}};
// Uplynutý čas bez pauz (počas pauzy stojí).
const timerElapsed=s=>Math.max(0,(s.pausedAt||Date.now())-s.start-s.paused);
const clockText=ms=>{const t=Math.max(0,Math.floor(ms/1000)),p=n=>String(n).padStart(2,'0');return `${p(Math.floor(t/3600))}:${p(Math.floor(t/60)%60)}:${p(t%60)}`};
const hhmm=ms=>new Date(ms).toTimeString().slice(0,5);
const draftState=()=>{const d=kget(DKEY);return d&&TYPES[d.type]?d:null};
const lastType=()=>{const l=kget(LKEY);return TYPES[l]?l:'Walking'};

function timerTick(){
 const s=timerState(),t=s?clockText(timerElapsed(s)):'';
 for(const id of ['tclock','tbar-t','qs-t']){const el=document.getElementById(id);if(el)el.textContent=t}
}
setInterval(timerTick,1000);
document.addEventListener('visibilitychange',timerTick);

// Pruh nad navigáciou, kým časovač beží (na ostatných stránkach než samotný časovač).
function timerBar(){
 const s=timerState();
 if(!s||location.hash==='#create/timer')return '';
 return `<div class="tbar ${s.pausedAt?'paused':''}"><a href="#create/timer" aria-label="Časovač ${s.pausedAt?'je pozastavený':'beží'}, otvoriť"><span>${TYPES[s.type]}${s.pausedAt?' (pauza)':''}</span><b id="tbar-t">${clockText(timerElapsed(s))}</b></a><button class="sm" onclick="timerToggle()">${s.pausedAt?'Pokračovať':'Pauza'}</button></div>`;
}

// Štvrté tlačidlo v hornej lište: bez behu ponúkne typy aktivít (jedno ťuknutie = štart), počas behu pauzu a Stop.
function quickTop(){
 const s=timerState();
 const body=s?`<p class="mute">${TYPES[s.type]}${s.pausedAt?', pozastavené':''}</p><b class="qclock" id="qs-t">${clockText(timerElapsed(s))}</b>
  <button class="${s.pausedAt?'':'pause'}" onclick="timerToggle()">${s.pausedAt?'Pokračovať':'Pauza'}</button>
  <button class="stop" onclick="timerStop()">Stop a uložiť</button><a href="#create/timer">Otvoriť časovač</a>`
  :`<p class="mute">Spustiť časovač</p>${[lastType(),...Object.keys(TYPES).filter(k=>k!==lastType())].map(k=>`<button onclick="timerStart('${k}')">${TYPES[k]}</button>`).join('')}`;
 return `<button type="button" class="qs-btn ${s?(s.pausedAt?'hold':'run'):''}" aria-label="${s?'Časovač: pauza alebo stop':'Rýchly štart časovača'}" aria-expanded="false" aria-controls="qs" onclick="quickMenu()">${ico('timer')}</button><div class="qs" id="qs" hidden>${body}</div>`;
}
function quickMenu(){
 const q=$('qs');if(!q)return;q.hidden=!q.hidden;
 const b=q.parentNode.querySelector('.qs-btn');if(b)b.setAttribute('aria-expanded',String(!q.hidden));
}

function timerHtml(){
 const s=timerState(),d=draftState(),lt=lastType();
 const draft=d?`<div class="card"><b>Nedokončená aktivita z časovača</b><p class="mute">${TYPES[d.type]}, ${num(d.minutes)} min. Skontroluj údaje a ulož ju.</p><button class="sm" onclick="location.hash='create/activity'">Dokončiť</button> <button class="sm" onclick="timerDiscard()">Zahodiť</button></div>`:'';
 if(!s)return `<h1>Časovač</h1>${createTabs('create/timer')}${draft}
  <p class="mute">Spusti pred cestou alebo cvičením. Počíta sa aj po zamknutí telefónu alebo zavretí appky, kým nestlačíš Stop. Na zastávke alebo semafore ho môžeš pozastaviť. Potom môžeš všetko upraviť. Rýchly štart nájdeš aj hore na úvodnej strane.</p>
  <div class="chips">${Object.entries(TYPES).map(([k,l])=>`<label><input type="radio" name="ttype" value="${k}" ${lt===k?'checked':''}><span>${l}</span></label>`).join('')}</div>
  <button class="timer-go" onclick="timerStart()">Štart</button>`;
 return `<h1>Časovač</h1>${createTabs('create/timer')}
  <div class="card timer"><p class="mute">${TYPES[s.type]}, štart o ${hhmm(s.start)}${s.pausedAt?'. Pozastavené':''}</p><div class="clock ${s.pausedAt?'paused':''}" id="tclock" role="timer">${clockText(timerElapsed(s))}</div></div>
  <button class="timer-pause ${s.pausedAt?'resume':''}" onclick="timerToggle()">${s.pausedAt?'Pokračovať':'Pauza'}</button>
  <button class="timer-stop" onclick="timerStop()">Stop a uložiť</button>
  <label class="mute">Začiatok (ak si zabudol pustiť včas)<input type="time" value="${hhmm(s.start)}" onchange="timerSetStart(this.value)"></label>
  <button class="sm" onclick="timerCancel()">Zrušiť časovač</button>`;
}
function timerStart(type){
 type=type||document.querySelector('input[name=ttype]:checked')?.value||lastType();
 if(!TYPES[type])return;
 kset(LKEY,type);kset(TKEY,{type,start:Date.now()});pages.clear();
 if(!location.hash.startsWith('#create/timer'))say('Časovač beží. Pauzu a Stop nájdeš hore pri hodinkách.');
 render();
}
function timerToggle(){
 const s=timerState();if(!s)return render();
 const now=Date.now();
 kset(TKEY,s.pausedAt?{type:s.type,start:s.start,paused:s.paused+Math.max(0,now-s.pausedAt)}:{type:s.type,start:s.start,paused:s.paused,pausedAt:now});
 pages.clear();render();
}
function timerSetStart(v){
 const s=timerState(),m=/^(\d{2}):(\d{2})$/.exec(v||'');if(!s||!m)return;
 const d=new Date();d.setHours(+m[1],+m[2],0,0);
 if(d.getTime()>Date.now())d.setDate(d.getDate()-1);
 kset(TKEY,{...s,start:d.getTime()});render();
}
function timerStop(){
 const s=timerState();if(!s)return render();
 const raw=Math.round(timerElapsed(s)/6e4),minutes=Math.min(600,Math.max(1,raw)),st=new Date(s.start);
 kset(DKEY,{type:s.type,minutes,day:st.toLocaleDateString('sv'),start_time:hhmm(s.start),steps:s.type==='Walking'?minutes*100:0,estimated:s.type==='Walking'});
 kdel(TKEY);pages.clear();
 if(raw>600)say('Časovač bežal viac ako 10 hodín, trvanie sme skrátili na 600 minút. Uprav ho.','err');
 location.hash='create/activity';
}
function timerCancel(){if(confirm('Zrušiť časovač bez uloženia?')){kdel(TKEY);pages.clear();render()}}
function timerDiscard(){kdel(DKEY);render()}

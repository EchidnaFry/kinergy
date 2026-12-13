// Časovač aktivity. Čas sa počíta z uloženého okamihu štartu, nie z bežiaceho počítadla,
// takže beží aj pri zamknutom telefóne, prepnutej alebo zavretej appke, až kým nestlačíš Stop.
const TKEY='kinergy_timer',DKEY='kinergy_draft';
const mem={};
const kget=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return mem[k]??null}};
const kset=(k,v)=>{mem[k]=v;try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const kdel=k=>{delete mem[k];try{localStorage.removeItem(k)}catch{}};
const timerState=()=>{const s=kget(TKEY);return s&&TYPES[s.type]&&Number.isFinite(s.start)&&s.start<=Date.now()+6e4?s:null};
const clockText=ms=>{const t=Math.max(0,Math.floor(ms/1000)),p=n=>String(n).padStart(2,'0');return `${p(Math.floor(t/3600))}:${p(Math.floor(t/60)%60)}:${p(t%60)}`};
const hhmm=ms=>new Date(ms).toTimeString().slice(0,5);
const draftState=()=>{const d=kget(DKEY);return d&&TYPES[d.type]?d:null};

function timerTick(){
 const s=timerState(),t=s?clockText(Date.now()-s.start):'';
 for(const id of ['tclock','tbar-t']){const el=document.getElementById(id);if(el)el.textContent=t}
}
setInterval(timerTick,1000);
document.addEventListener('visibilitychange',timerTick);

// Pruh nad navigáciou, kým časovač beží (na ostatných stránkach než samotný časovač).
function timerBar(){
 const s=timerState();
 if(!s||location.hash==='#create/timer')return '';
 return `<a class="tbar" href="#create/timer" aria-label="Časovač beží, otvoriť"><span>${TYPES[s.type]}</span><b id="tbar-t">${clockText(Date.now()-s.start)}</b></a>`;
}

function timerHtml(){
 const s=timerState(),d=draftState();
 const draft=d?`<div class="card"><b>Nedokončená aktivita z časovača</b><p class="mute">${TYPES[d.type]}, ${num(d.minutes)} min. Skontroluj údaje a ulož ju.</p><button class="sm" onclick="location.hash='create/activity'">Dokončiť</button> <button class="sm" onclick="timerDiscard()">Zahodiť</button></div>`:'';
 if(!s)return `<h1>Časovač</h1>${createTabs('create/timer')}${draft}
  <p class="mute">Spusti pred cestou alebo cvičením. Počíta sa aj po zamknutí telefónu alebo zavretí appky, kým nestlačíš Stop. Potom môžeš všetko upraviť.</p>
  <div class="chips">${Object.entries(TYPES).map(([k,l],i)=>`<label><input type="radio" name="ttype" value="${k}" ${i?'':'checked'}><span>${l}</span></label>`).join('')}</div>
  <button class="timer-go" onclick="timerStart()">Štart</button>`;
 return `<h1>Časovač</h1>${createTabs('create/timer')}
  <div class="card timer"><p class="mute">${TYPES[s.type]}, štart o ${hhmm(s.start)}</p><div class="clock" id="tclock" role="timer">${clockText(Date.now()-s.start)}</div></div>
  <button class="timer-stop" onclick="timerStop()">Stop a uložiť</button>
  <label class="mute">Začiatok (ak si zabudol pustiť včas)<input type="time" value="${hhmm(s.start)}" onchange="timerSetStart(this.value)"></label>
  <button class="sm" onclick="timerCancel()">Zrušiť časovač</button>`;
}
function timerStart(){
 const type=document.querySelector('input[name=ttype]:checked')?.value||'Gym';
 if(!TYPES[type])return;
 kset(TKEY,{type,start:Date.now()});render();
}
function timerSetStart(v){
 const s=timerState(),m=/^(\d{2}):(\d{2})$/.exec(v||'');if(!s||!m)return;
 const d=new Date();d.setHours(+m[1],+m[2],0,0);
 if(d.getTime()>Date.now())d.setDate(d.getDate()-1);
 kset(TKEY,{...s,start:d.getTime()});render();
}
function timerStop(){
 const s=timerState();if(!s)return render();
 const raw=Math.round((Date.now()-s.start)/6e4),minutes=Math.min(600,Math.max(1,raw)),st=new Date(s.start);
 kset(DKEY,{type:s.type,minutes,day:st.toLocaleDateString('sv'),start_time:hhmm(s.start),steps:s.type==='Walking'?minutes*100:0,estimated:s.type==='Walking'});
 kdel(TKEY);
 if(raw>600)say('Časovač bežal viac ako 10 hodín, trvanie sme skrátili na 600 minút. Uprav ho.','err');
 location.hash='create/activity';
}
function timerCancel(){if(confirm('Zrušiť časovač bez uloženia?')){kdel(TKEY);render()}}
function timerDiscard(){kdel(DKEY);render()}

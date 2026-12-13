const SOURCES={manual:'ručne',apple_health:'Apple Health',health_connect:'Health Connect',strava:'Strava',garmin:'Garmin',other:'iný zdroj'};
const TYPES={Gym:'Gym / Posilňovanie',Running:'Beh',Walking:'Chôdza',Cycling:'Bicykel',Hiking:'Turistika',Other:'Ostatné'};
let period='week';
const num=n=>Number(n).toLocaleString('sk',{maximumFractionDigits:1});
const statsHtml=s=>`<div class="stats">${[[s.points,'bodov'],[s.activities,'aktivít'],[s.minutes,'minút'],[s.km,'km'],[s.steps,'krokov']].map(([v,l])=>`<span><b>${num(v)}</b>${l}</span>`).join('')}</div>`;
const activityLine=a=>a?`<p><b class="pts">+${a.points} b.</b> ${TYPES[a.type]}, ${a.minutes} min${+a.km?', '+num(a.km)+' km':''}${a.steps?', '+num(a.steps)+' krokov':''}${a.kcal&&!me.junior?', asi '+a.kcal+' kcal':''}, ${new Date(a.day).toLocaleDateString('sk')}${a.start_time?' o '+a.start_time.slice(0,5):''} <span class="mute">(${SOURCES[a.source]})</span></p>`:'';

async function boardHtml(){
 const rows=(await sb.rpc('apply_penalties'),ok(await sb.rpc('leaderboard',{period}))),max=Math.max(1,...rows.map(r=>r.points));
 const rank=r=>r.points>0?1+rows.indexOf(r):0;
 const mine=rows.find(r=>r.user_id===me.id);
 const lost=(await sb.from('penalties').select().order('id',{ascending:false}).limit(10)).data||[];
 const medal=r=>rank(r)&&rank(r)<=3?'m'+rank(r):'';
 return `<h1>Leaderboard</h1>${await compBanner()}<div class="tabs">${[['week','Tento týždeň'],['month','Tento mesiac'],['all','Celkovo']].map(([k,l])=>`<button class="sm ${period===k?'on':''}" onclick="period='${k}';render()">${l}</button>`).join('')}</div>
 ${mine?(rank(mine)?`<p>Si na ${rank(mine)}. mieste, máš ${mine.points} bodov.</p>`:`<p>Zatiaľ máš ${mine.points} bodov. Zapíš prvú aktivitu a vyraz do hry.</p>`):''}
 <div class="podium">${rows.slice(0,3).map(r=>`<a href="#u/${r.user_id}" class="${medal(r)}">${rank(r)===1?'<img class="crown-img" src="img/crown.webp" alt="">':''}${av(who(r.user_id),'big')}<b>${esc(who(r.user_id).name)}</b>${medal(r)?`<img class="medal-img" src="img/medal${rank(r)}.webp" alt="">`:''}<span>${rank(r)?rank(r)+'. miesto':'bez bodov'}</span><span>${r.points} b.</span></a>`).join('')}</div>
 ${rows.map(r=>`<div class="rank ${r.user_id===me.id?'mine':''}"><b>${rank(r)?rank(r)+'.':'–'}</b>${person(r.user_id)}<span class="end">${r.points} b.</span><i style="width:${Math.max(0,r.points)/max*100}%"></i></div>`).join('')}
 ${lost.length?`<details><summary>Strhnuté body</summary>${lost.map(x=>`<p class="mute">${esc(who(x.user_id).name)}: −${x.points} b., ${esc(x.reason)}</p>`).join('')}</details>`:''}
 <h2>Porovnanie tento týždeň</h2>${compareTable(await weekRows(monday(bday())))}<a class="btn alt" href="#report">Týždenné vyhodnotenie</a>
 ${await weightBoardHtml()}
 <details><summary>Ako sa počítajú body</summary><p class="mute">Gym 1 b./min (max 90). Beh 10 b./km (max 150). Chôdza 4 b./km alebo 3 b./1000 krokov (max 80). Bicykel 3 b./km (max 150). Turistika 0,4 b./min + 4 b./km (max 150). Ostatné 0,7 b./min (max 60). Za jeden deň najviac 200 bodov. Bonus: týždenná úloha 100/70/50/30 b. podľa poradia v cieli, splnená automatická rodinná výzva 100 b. na prispievateľa rozdelených podľa príspevku (vlastná výzva 100/60/40 b.), 10-dňová výzva podľa úrovne (ľahká, stredná, ťažká, extrém): 5/8/12/20 b. za splnený deň a 20/25/35/50 b. za dokončenie. Môj týždenný cieľ (od 3 dní): +40 b., za každý ďalší týždeň po sebe o 10 b. viac (max 80). Mínus 20 b., ak pri nesplnenej rodinnej výzve nedáš svoj diel, alebo ak nedokončíš rozbehnutú 10-dňovú (najneskôr do 15 dní). Mínus 10 b. za nesplnenú týždennú úlohu (strhne sa o 2 týždne). Pri rovnakom počte bodov rozhoduje počet dní s aktivitou, potom počet minút. Týždeň začína v pondelok.</p></details>`;
}

const createTabs=on=>`<div class="tabs">${[['create','Príspevok'],['create/story','Storka'],['create/activity','Aktivita'],['create/timer','Časovač']].map(([k,l])=>`<button class="sm ${on===k?'on':''}" onclick="location.hash='${k}'">${l}</button>`).join('')}</div>`;
async function createHtml(arg){
 if(arg==='story')return storyCreateHtml();
 if(!arg)return `<h1>Nový príspevok</h1>${createTabs('create')}<label class="drop">${ico('camera')}<span>Vybrať fotku</span><input id="sphoto" type="file" accept="image/*" onchange="this.previousElementSibling.textContent=this.files[0]?this.files[0].name:'Vybrať fotku'"></label><textarea id="status" maxlength="2000" rows="4" placeholder="Čo máš nové?" aria-label="Popis"></textarea><button onclick="postStatus(this)">Zverejniť</button>`;
 const id=arg==='activity'?0:arg;
 const a=id?ok(await sb.from('activities').select().eq('id',id).single()):null;
 const iso=d=>d.toLocaleDateString('sv'),now=new Date(),min=new Date(now-7*864e5);
 const field=(k,l,v,step=1)=>`<label class="mute">${l}<input name="${k}" type="number" min="0" step="${step}" value="${v??''}"></label>`;
 const dr=a?null:draftState(),type=a?.type||dr?.type||'Gym',hm=now.toTimeString().slice(0,5);
 return `<h1>${a?'Upraviť aktivitu':'Nová aktivita'}</h1>${a?'':createTabs('create/activity')}${dr?`<div class="card"><b>Z časovača</b><p class="mute">Čas je predvyplnený, môžeš ho upraviť.${dr.estimated?' Kroky sú len odhad (100 za minútu), prepíš ich, ak vieš presne.':''} Pri behu a bicykli doplň kilometre.</p><button type="button" class="sm" onclick="timerDiscard()">Zahodiť</button></div>`:''}<form class="act" data-type="${type}" data-old="${esc(a?.photo)}" onsubmit="saveActivity(event,${a?a.id:0})">
 <div class="chips">${Object.entries(TYPES).map(([k,l])=>`<label><input type="radio" name="type" value="${k}" ${type===k?'checked':''} onchange="this.form.dataset.type=this.value"><span>${l}</span></label>`).join('')}</div>
 <div class="two"><label class="mute">Dátum<input name="day" type="date" value="${a?a.day:dr?.day||iso(now)}" ${a?'':`min="${iso(min)}"`} max="${iso(now)}" required></label>
 <label class="mute">Začiatok<input name="start_time" type="time" value="${a?(a.start_time||'').slice(0,5):dr?.start_time||hm}" ${a&&!a.start_time?'':'required'}></label></div>
 ${field('minutes','Trvanie (min)',a?.minutes??dr?.minutes)}<label class="mute">Intenzita<select name="intensity">${[['light','Ľahká'],['medium','Stredná'],['hard','Intenzívna']].map(([k,l])=>`<option value="${k}" ${(a?.intensity||'medium')===k?'selected':''}>${l}</option>`).join('')}</select></label><div class="f-km">${field('km','Vzdialenosť (km)',a?.km,0.01)}</div><div class="f-steps">${field('steps','Kroky',a?.steps??dr?.steps)}</div>
 <textarea name="note" maxlength="2000" placeholder="Poznámka (nepovinná)">${esc(a?.note)}</textarea>
 <label class="mute">Fotka (nepovinná)<input name="file" type="file" accept="image/*"></label>
 <input type="hidden" name="client_id" value="${crypto.randomUUID()}"><button>Uložiť aktivitu</button></form>`;
}

async function saveActivity(e,id){
 e.preventDefault();
 const form=e.target,old=form.dataset.old,btn=form.querySelector('button'),{file,client_id,...d}=Object.fromEntries(new FormData(form));
 for(const k of ['minutes','km','steps'])d[k]=Number(d[k]||0);
 d.start_time=d.start_time||null;
 if(d.type==='Gym'||d.type==='Other')d.km=0;
 if(!['Walking','Running','Hiking'].includes(d.type))d.steps=0;
 btn.disabled=true;
 let path;
 try{
  if(file.size)d.photo=path=await upload(file,1600);
  const r=id?await sb.from('activities').update(d).eq('id',id):await sb.from('activities').insert({...d,client_id});
  if(r.error){
   if(path)await sb.storage.from('photos').remove([path]);
   return fail(r.error.code==='23505'?'Takáto aktivita už je zapísaná.':r.error.code==='23514'?'Skontroluj hodnoty: minúty 1 až 600, reálnu rýchlosť, pri behu a bicykli km, pri chôdzi km alebo kroky.':human(r.error));
  }
  if(path&&old)await sb.storage.from('photos').remove([old]);
  if(!id)kdel(DKEY);
  say(id?'Aktivita upravená.':'Aktivita uložená, body sú pripočítané.');
  location.hash='feed';
 }finally{btn.disabled=false}
}
async function removeActivity(id){
 if(!confirm('Zmazať aktivitu aj jej body?'))return;
 const [a]=ok(await sb.from('activities').select('photo').eq('id',id));
 ok(await sb.from('activities').delete().eq('id',id));
 if(a?.photo)await sb.storage.from('photos').remove([a.photo]);
 say('Aktivita zmazaná.');render();
}

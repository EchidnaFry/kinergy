const UNITS={km:'km',workouts:'tréningov',steps:'krokov',minutes:'minút',days:'dní'};
const bar=(v,max)=>`<div class="bar"><i style="width:${Math.min(100,v/max*100)}%"></i></div>`;

async function challengesHtml(mode){
 await upkeep();
 if(mode==='family')return familyHtml();
 if(mode==='weekly')return weeklyHtml();
 if(mode==='daily')return dailyHtml();
 if(mode==='journey')return journeyHtml();
 return `<h1>Challenges</h1><a class="card hero mountain" href="#ch/daily"><h2>Moja 10-dňová výzva</h2><p>Každý deň malý krok. Vždy je pripravená nová.</p></a><a class="card hero family" href="#ch/family"><h2>Family Challenge</h2><p>Spoločný cieľ celej rodiny.</p></a><a class="card hero runner" href="#ch/weekly"><h2>Weekly Challenge</h2><p>Týždenný súboj o body, od pondelka do nedele.</p></a><a class="card hero journey" href="#ch/journey"><h2>Rodinná cesta</h2><p>Kilometre všetkých na jednej mape. Míľniky odomykajú spoločné odmeny.</p></a>`;
}
async function familyHtml(){
 await sb.rpc('auto_challenge');
 const list=ok(await sb.from('challenges').select('*,participants(*)').order('ends',{ascending:false}));
 const rows=ok(await sb.rpc('challenge_rows')),today=new Date().toLocaleDateString('sv',{timeZone:'Europe/Bratislava'});
 return `<h1>Family Challenge</h1>${list.map(c=>{
  const r=rows.filter(x=>x.challenge_id===c.id),sum=u=>r.filter(x=>!u||x.user_id===u).reduce((s,x)=>s+Number(x.amount),0);
  const total=sum(),p=c.participants.find(p=>p.user_id===me.id),open=c.ends>=today;
  return `<section id="c${c.id}" class="card ${total>=c.goal?'won':''}"><h2>${esc(c.title)}</h2><p>${esc(c.description)}</p>
  <b>${num(total)} / ${num(c.goal)} ${UNITS[c.unit]}</b>${bar(total,c.goal)}
  <p class="mute">${c.per_person?(c.done_on?'Splnená '+dayText(c.done_on):(c.starts>today?'Počíta sa až od ':'Od ')+dayText(c.starts)+', bez časového limitu. Cieľ: '+num(Number(c.per_person))+' '+UNITS[c.unit]+' na zapojeného'):dayText(c.starts)+' až '+dayText(c.ends)}${total>=c.goal?'. Cieľ splnený, rodina to dala! <img class="mini" src="img/trophy.webp" alt="">':open?'':'. Ukončená.'}</p>
  <p class="mute">${c.per_person?'Po splnení sa rozdelí 100 b. za každého prispievateľa, podľa toho, kto koľko pridal.':'Odmena po splnení: najväčší prínos +100 b., druhý +60 b., ostatní prispievatelia +40 b.'}</p>
  ${[...c.participants].sort((a,b)=>sum(b.user_id)-sum(a.user_id)).map((x,i)=>{const v=sum(x.user_id);return `<div class="rank"><b>${i+1}.</b>${person(x.user_id)}<span class="end">${num(v)} ${UNITS[c.unit]}, ${total?Math.round(v/total*100):0} %${x.left_on?' (vystúpil)':''}</span>${v?`<i style="max-width:${v/total*100}%"></i>`:''}</div>`}).join('')}
  ${open&&!p?`<button onclick="act('join_challenge',${c.id})">Pripojiť sa</button>`:''}${open&&p&&!p.left_on?`<button class="sm" onclick="act('leave_challenge',${c.id})">Vystúpiť</button>`:''}
  <button class="sm" onclick="share('challenge',${c.id})">Do chatu</button>
  ${c.creator===me.id||me.role==='admin'?`<button class="sm" onclick="removeChallenge(${c.id})">Zmazať výzvu</button>`:''}</section>`}).join('')||empty('Zatiaľ žiadna výzva. Vytvor prvú nižšie a pozvi rodinu.')}
 <details><summary>Nová rodinná výzva</summary><form onsubmit="createChallenge(event)"><input name="title" placeholder="Názov, napr. Family World Tour" required maxlength="80"><textarea name="description" maxlength="500" placeholder="Popis"></textarea>
 <input name="goal" type="number" placeholder="Cieľ" required><select name="unit"><option value="km">km (najmenej 50)</option><option value="workouts">tréningy (najmenej 20)</option><option value="steps">kroky (najmenej 50 000)</option><option value="minutes">minúty (najmenej 500)</option></select>
 <label class="mute">Začiatok<input name="starts" type="date" value="${today}" required></label><label class="mute">Koniec<input name="ends" type="date" min="${today}" required></label><button>Vytvoriť výzvu</button></form></details>
 <p class="mute">Počítajú sa aktivity odo dňa pripojenia. Po vystúpení tvoj doterajší príspevok zostáva a späť sa už pripojiť nedá.</p>`;
}
async function weeklyHtml(){
 const now=ok(await sb.rpc('leaderboard',{period:'week'}));
 const task=ok(await sb.rpc('weekly_status'))||[],t=task[0];
 const taskHtml=t?`<div class="card"><h2>${esc(t.title)}</h2><p class="mute">Rovnaká úloha pre celú rodinu. Kto ju splní prvý, získa 100 b., druhý 70 b., tretí 50 b., ďalší 30 b.</p>${task.map(r=>`<div class="row">${person(r.user_id)}<span class="end">${r.place?`${r.place}. v cieli, +${[100,70,50][r.place-1]||30} b.`:`${num(r.amount)} / ${num(r.goal)} ${UNITS[r.unit]}`}</span></div>${bar(Number(r.amount),r.goal)}`).join('')}</div>`:'';
 const past=ok(await sb.from('weekly_results').select().order('week',{ascending:false}).order('place').limit(500));
 const weeks=[...new Set(past.map(r=>r.week))];
 const place=r=>r.points>0?1+now.indexOf(r):0;
 const line=(r,n,extra)=>`<div class="rank ${n<=3&&r.points>0?'top'+n:''}"><b>${n>0?n+'.':'–'}</b>${person(r.user_id)}<span class="end">${r.points} b., ${r.activities} akt. ${extra}</span></div>`;
 const change=r=>{const old=past.find(x=>x.week===weeks[0]&&x.user_id===r.user_id);if(!old)return '';const d=old.place-place(r);return d>0?'+'+d:d<0?'−'+-d:'='};
 return `<h1>Weekly Challenge</h1><p class="mute">Kolo končí v nedeľu o 23:59. Aktivitu treba zapísať dovtedy.</p>${taskHtml}<h2>Body tento týždeň</h2>${now.map(r=>line(r,place(r),change(r))).join('')}
 <h2>História</h2>${weeks.map((w,i)=>{const res=past.filter(r=>r.week===w),win=res.filter(r=>r.place===1&&r.points>0);
  return `<details id="w${w}" ${i?'':'open'}><summary>Týždeň od ${dayText(w)}: ${win.map(r=>esc(who(r.user_id).name)).join(', ')||'bez víťaza'}${win.length?' <img class="mini" src="img/trophy.webp" alt="">':''}</summary>${res.map(r=>line(r,r.place,'')).join('')}<button class="sm" onclick="share('week','${w}')">Do chatu</button></details>`}).join('')||'<p class="mute">Prvé výsledky budú po skončení týždňa.</p>'}`;
}
async function act(fn,c){if(fn==='leave_challenge'&&!confirm('Vystúpiť? Späť sa už nepripojíš.'))return;ok(await sb.rpc(fn,{c}));render()}
async function removeChallenge(id){if(!confirm('Zmazať výzvu aj jej históriu?'))return;ok(await sb.from('challenges').delete().eq('id',id));render()}
async function createChallenge(e){
 e.preventDefault();const r=await sb.from('challenges').insert(Object.fromEntries(new FormData(e.target)));
 if(r.error)return fail(r.error.code==='23514'?'Skontroluj dátumy (najviac rok) a minimálny cieľ.':human(r.error));
 say('Výzva vytvorená. Nezabudni sa pripojiť.');render();
}
// Úrovne 10-dňovej výzvy (body musia sedieť s 026_daily_10.sql).
const LEVELS=[{name:'Ľahká',x:1,p:5,bonus:20},{name:'Stredná',x:1.5,p:8,bonus:25},{name:'Ťažká',x:2.2,p:12,bonus:35},{name:'Extrém',x:3,p:20,bonus:50}];
async function dailyHtml(){
 ok(await sb.rpc('daily_ready'));
 const c=ok(await sb.from('user_daily').select('*,daily_templates(*)').eq('user_id',me.id).eq('ended',false))?.[0];
 if(!c?.daily_templates)return '<h1>10-dňová výzva</h1>'+empty('Výzvu sa nepodarilo pripraviť. Skús to znova.');
 const t=c.daily_templates,today=new Date().toLocaleDateString('sv',{timeZone:'Europe/Bratislava'}),doneToday=c.last_done===today;
 const lv=LEVELS[(c.level||2)-1];
 const amount=d=>Math.round((Number(t.base)+Number(t.step)*(d-1))*lv.x);
 const day=Math.min(10,c.done+(doneToday?0:1)),rest=day%7===0;
 const swap='<button class="sm" onclick="dailySwap()" style="margin-top:14px">Chcem inú výzvu</button>';
 if(!c.level)return `<h1>10-dňová výzva</h1><div class="card"><h2>${esc(t.title)}</h2><p class="mute">Vyber si úroveň. Ak niečo bolí, prestaň.</p>
  ${LEVELS.slice(0,me.junior?3:4).map((l,i)=>`<button onclick="dailyStart(${i+1})" style="margin-top:8px">${l.name}: od ${Math.round(t.base*l.x)} ${t.unit}, +${l.p} b. denne</button>`).join('')}</div>${swap}`;
 return `<h1>10-dňová výzva</h1><div class="card"><h2>${esc(t.title)}</h2><p>Deň ${day} z 10: <b>${rest?'oddych':amount(day)+' '+t.unit}</b></p>
  ${doneToday?'<p class="mute">Dnes splnené. Ďalší deň sa odomkne zajtra.</p>':`<button onclick="dailyTick(this,${lv.p+(day>=10?lv.bonus:0)})">${rest?'Oddýchnuté':'Splnené'}</button>`}<p class="mute">Úroveň ${lv.name}: za každý splnený deň +${lv.p} b., za dokončenie všetkých 10 dní ešte +${lv.bonus} b. navyše.</p></div>
  <div class="cal">${[...Array(10)].map((_,i)=>`<a class="l${i<c.done?3:0}" title="${(i+1)%7?amount(i+1)+' '+t.unit:'oddych'}">${i+1}</a>`).join('')}</div>${swap}`;
}
async function dailyStart(lvl){ok(await sb.rpc('daily_start',{lvl}));render()}
async function dailyTick(btn,pts){btn.disabled=true;const r=await sb.rpc('daily_tick');btn.disabled=false;ok(r);say(`Super, deň splnený! +${pts} b.`);render()}
async function dailySwap(){if(!confirm('Zmeniť výzvu? Ak si ju už začal, stratíš 20 bodov.'))return;ok(await sb.rpc('daily_swap'));render()}

// Rodinná cesta: kilometre všetkých na jednej dlhej trase rozdelenej na etapy.
let jTab=null;
const stage=x=>x.route||'Európa';
function journeyTab(i){jTab=i;render()}
function journeyMap(stops,km){
 const pt=i=>[i%2?235:85,30+i*58],h=60+(stops.length-1)*58;
 let road='',here=km<=stops[0].km?pt(0):pt(stops.length-1);
 for(let i=1;i<stops.length;i++){
  const [x1,y1]=pt(i-1),[x2,y2]=pt(i),d=`M${x1} ${y1}C${x1} ${y1+40} ${x2} ${y2-40} ${x2} ${y2}`;
  const f=Math.min(1,Math.max(0,(km-stops[i-1].km)/(stops[i].km-stops[i-1].km)));
  road+=`<path class="jroad" d="${d}"/>${f?`<path class="jdone" pathLength="100" stroke-dasharray="${f*100} 100" d="${d}"/>`:''}`;
  if(f>0&&f<1){const u=1-f,c=(a,b,c2,e)=>u*u*u*a+3*u*u*f*b+3*u*f*f*c2+f*f*f*e;here=[c(x1,x1,x2,x2),c(y1,y1+40,y2-40,y2)]}
 }
 return `<svg class="jmap" viewBox="0 0 320 ${h}" role="img" aria-label="Mapa etapy, prejdených ${num(km)} km">${road}
  ${stops.map((x,i)=>{const [px,py]=pt(i),left=i%2;return `<g class="${km>=x.km?'got':''}"><circle cx="${px}" cy="${py}" r="9"/><text x="${left?px-18:px+18}" y="${py+4}" text-anchor="${left?'end':'start'}">${esc(x.name)}</text></g>`}).join('')}
  <circle class="jhere" cx="${here[0]}" cy="${here[1]}" r="7"/></svg>`;
}
async function journeyHtml(){
 const [j]=ok(await sb.from('journey').select()),stops=[...ok(await sb.from('journey_stops').select())].sort((a,b)=>a.km-b.km);
 if(!j||!stops.length)return '<h1>Rodinná cesta</h1>'+empty('Cesta sa ešte pripravuje.');
 const km=Number(ok(await sb.rpc('journey_km')))||0,by=ok(await sb.rpc('journey_members'))||[];
 const max=stops.at(-1).km,next=stops.find(x=>x.km>km),got=stops.filter(x=>x.km<=km&&x.km>0);
 const stages=[...new Set(stops.map(stage))],tab=stages[jTab]??stage(next||stops.at(-1)),first=stops.findIndex(x=>stage(x)===tab);
 const part=stops.filter(x=>stage(x)===tab),path=first?[stops[first-1],...part]:part;
 return `<h1>${esc(j.title)}</h1><div class="card"><b>${num(km)} km z ${num(max)}</b>${bar(km,max)}
  <p class="mute">${next?`Ďalšia zastávka: ${esc(next.name)}, ešte ${num(Math.ceil((next.km-km)*10)/10)} km.${next.reward?' Odmena: '+esc(next.reward)+'.':''}`:'Cieľ je dosiahnutý, rodina to dala!'}</p></div>
  <div class="jtabs">${stages.map((n,i)=>`<button class="sm ${n===tab?'on':''}" onclick="journeyTab(${i})">${esc(n)}</button>`).join('')}</div><div class="card">${journeyMap(path,km)}</div>
  <h2>Zastávky a odmeny</h2>${part.map((x,i)=>`<div class="card stop ${km>=x.km?'got':''}"><div class="row"><b>${x.km?first+i:'Štart'}</b><span>${esc(x.name)}</span><span class="end mute">${num(x.km)} km</span></div>${x.reward?`<p>${km>=x.km&&x.km>0?'Odomknuté: ':'Odmena: '}${esc(x.reward)}</p>`:''}</div>`).join('')}
  <h2>Kto koľko prispel</h2>${[...by].sort((a,b)=>Number(b.km)-Number(a.km)).map((r,i)=>`<div class="rank"><b>${i+1}.</b>${person(r.user_id)}<span class="end">${num(r.km)} km${km?', '+Math.round(Number(r.km)/km*100)+' %':''}</span>${Number(r.km)&&km?`<i style="max-width:${Number(r.km)/km*100}%"></i>`:''}</div>`).join('')||'<p class="mute">Zatiaľ nikto neprispel.</p>'}
  <p class="mute">Počítajú sa kilometre všetkých od ${dayText(j.started)}. Pri chôdzi bez zadaných km sa kroky prepočítavajú (1 km = 1 300 krokov). Vzdialenosti medzi mestami sú približné. ${got.length?`Odomknuté zastávky: ${got.length}.`:''}</p>
  ${me.role==='admin'?`<details><summary>Upraviť odmeny (správca)</summary>${part.filter(x=>x.km>0).map(x=>`<label class="mute">${esc(x.name)}, ${num(x.km)} km<input value="${esc(x.reward)}" maxlength="120" onchange="journeyReward(${x.id},this)"></label>`).join('')}</details>`:''}`;
}
async function journeyReward(id,el){ok(await sb.from('journey_stops').update({reward:el.value.trim()}).eq('id',id));say('Odmena uložená.')}

const UNITS={km:'km',workouts:'tréningov',steps:'krokov',minutes:'minút',days:'dní'};
const bar=(v,max)=>`<div class="bar"><i style="width:${Math.min(100,v/max*100)}%"></i></div>`;

async function challengesHtml(mode){
 await upkeep();
 if(mode==='family')return familyHtml();
 if(mode==='weekly')return weeklyHtml();
 if(mode==='daily')return dailyHtml();
 return `<h1>Challenges</h1><a class="card hero mountain" href="#ch/daily"><h2>Moja 30-dňová výzva</h2><p>Každý deň malý krok. Vždy je pripravená nová.</p></a><a class="card hero family" href="#ch/family"><h2>Family Challenge</h2><p>Spoločný cieľ celej rodiny.</p></a><a class="card hero runner" href="#ch/weekly"><h2>Weekly Challenge</h2><p>Týždenný súboj o body, od pondelka do nedele.</p></a>`;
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
  <p class="mute">${dayText(c.starts)} až ${dayText(c.ends)}${total>=c.goal?'. Cieľ splnený, rodina to dala! <img class="mini" src="img/trophy.webp" alt="">':open?'':'. Ukončená.'}</p>
  <p class="mute">Odmena po splnení: najväčší prínos +100 b., druhý +60 b., ostatní prispievatelia +40 b.</p>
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
async function dailyHtml(){
 ok(await sb.rpc('daily_ready'));
 const c=ok(await sb.from('user_daily').select('*,daily_templates(*)').eq('user_id',me.id).eq('ended',false))?.[0];
 if(!c?.daily_templates)return '<h1>30-dňová výzva</h1>'+empty('Výzvu sa nepodarilo pripraviť. Skús to znova.');
 const t=c.daily_templates,today=new Date().toLocaleDateString('sv',{timeZone:'Europe/Bratislava'}),doneToday=c.last_done===today;
 const amount=d=>Math.round((Number(t.base)+Number(t.step)*(d-1))*[0.6,1,1.5][(c.level||2)-1]);
 const day=Math.min(30,c.done+(doneToday?0:1)),rest=day%7===0;
 const swap='<button class="sm" onclick="dailySwap()" style="margin-top:14px">Chcem inú výzvu</button>';
 if(!c.level)return `<h1>30-dňová výzva</h1><div class="card"><h2>${esc(t.title)}</h2><p class="mute">Vyber si úroveň. Ak niečo bolí, prestaň.</p>
  ${['Ľahká','Stredná','Ťažká'].map((l,i)=>`<button onclick="dailyStart(${i+1})" style="margin-top:8px">${l}: od ${Math.round(t.base*[0.6,1,1.5][i])} ${t.unit}</button>`).join('')}</div>${swap}`;
 return `<h1>30-dňová výzva</h1><div class="card"><h2>${esc(t.title)}</h2><p>Deň ${day} z 30: <b>${rest?'oddych':amount(day)+' '+t.unit}</b></p>
  ${doneToday?'<p class="mute">Dnes splnené Ďalší deň sa odomkne zajtra.</p>':`<button onclick="dailyTick(this)">${rest?'Oddýchnuté':'Splnené'}</button>`}</div>
  <div class="cal">${[...Array(30)].map((_,i)=>`<a class="l${i<c.done?3:0}" title="${(i+1)%7?amount(i+1)+' '+t.unit:'oddych'}">${i+1}</a>`).join('')}</div>${swap}`;
}
async function dailyStart(lvl){ok(await sb.rpc('daily_start',{lvl}));render()}
async function dailyTick(btn){btn.disabled=true;const r=await sb.rpc('daily_tick');btn.disabled=false;ok(r);say('Super, deň splnený!');render()}
async function dailySwap(){if(!confirm('Zmeniť výzvu? Ak si ju už začal, stratíš 20 bodov.'))return;ok(await sb.rpc('daily_swap'));render()}

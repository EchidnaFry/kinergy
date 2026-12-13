const HABITS={smoke:'Deň bez cigariet',alcohol:'Deň bez alkoholu',fastfood:'Deň bez fastfoodu',water:'Dosť vody',sleep:'Dosť spánku'};
const CHEERS=['Poď, dáš to!','Super práca!'];

// Séria: dni po sebe od dneška (dnešok bez zápisu ju ešte nepreruší), oddych ju nepreruší ani nepredĺži.
function streak(done,rest=new Set()){
 let n=0,d=bday();if(!done.has(d))d=addDays(d,-1);
 while(done.has(d)||rest.has(d)){if(done.has(d))n++;d=addDays(d,-1)}
 return n;
}
const cheerButtons=uid=>`<div class="tabs">${CHEERS.map((c,i)=>`<button class="sm" onclick="cheer('${uid}',${i})">${c}</button>`).join('')}</div>`;

async function habitsHtml(uid){
 const t=bday(),mine=uid===me.id;
 const [pr,lg,ac,gs]=await Promise.all([sb.from('habit_prefs').select().eq('user_id',uid),sb.from('habit_log').select().eq('user_id',uid),sb.from('activities').select('day,minutes').eq('author',uid),sb.rpc('goal_status',{u:uid})]);
 const p=ok(pr)[0]||{habits:[],weekly_goal:null},log=ok(lg)||[],active=new Set((ok(ac)||[]).map(a=>a.day));
 const g=ok(gs)?.[0]||{done:0,streak:0,points:0,sick:false},mins=(ok(ac)||[]).filter(a=>a.day===t).reduce((n,a)=>n+Number(a.minutes||0),0);
 const rest=new Set(log.filter(l=>l.habit==='rest'&&l.done).map(l=>l.day));
 const today=k=>log.find(l=>l.habit===k&&l.day===t);
 const btn=(k,v,l)=>`<button class="sm ${today(k)?.done===v?'on':''}" onclick="logHabit('${k}',${v})">${l}</button>`;
 let h=`<div class="card"><b>Pohyb</b><p>Dnes pohyb: ${mins} min</p>${p.weekly_goal?`<p class="mute">Cieľ tento týždeň: ${g.done} z ${p.weekly_goal} ${p.goal_kind==='gym'?'silových tréningov':'dní s pohybom'}</p>${bar(g.done,p.weekly_goal)}<p class="mute">${g.sick?'Tento týždeň si chorý, séria ti ostáva.':g.points?'Splnené, +'+g.points+' b.':p.weekly_goal>=3?'Za splnenie dostaneš bonus.':'Bonus je od cieľa 3 dni.'} Týždne po sebe: ${g.streak}</p>${mine?`<button class="sm" onclick="goalSick(${!g.sick})">${g.sick?'Už som zdravý':'Som chorý'}</button>`:''}`:'<p class="mute">Týždenný cieľ nie je nastavený.</p>'}
 <p>Séria: ${streak(active,rest)} dní</p>${mine?`<div class="tabs">${rest.has(t)?'<button class="sm on" onclick="logHabit(\'rest\',false)">Dnes oddychujem (zrušiť)</button>':'<button class="sm" onclick="logHabit(\'rest\',true)">Dnes mám oddych</button>'}</div>`:''}</div>`;
 const shown=who(uid).junior?['water','sleep']:Object.keys(HABITS);
 h+=p.habits.filter(k=>shown.includes(k)).map(k=>{const all=log.filter(l=>l.habit===k),good=new Set(all.filter(l=>l.done).map(l=>l.day));
  return `<div class="card"><b>${HABITS[k]}</b><p class="mute">Séria ${streak(good)} dní, dodržané ${good.size} z ${all.length} zapísaných</p>${mine?`<div class="tabs">${btn(k,true,'Dnes áno')}${btn(k,false,'Dnes nie')}</div>`:''}</div>`}).join('');
 h+=`<a class="btn alt" href="#ch/family">Spoločný rodinný cieľ</a>`;
 if(!mine)return h;
 return h+`<p class="mute">Návyky vidí celá rodina.</p><details ${p.habits.length||p.weekly_goal?'':'open'}><summary>Nastaviť cieľ a návyky</summary><form onsubmit="saveHabits(event)">
 <label class="mute">Čo chcem plniť<select name="kind"><option value="any">Dni s pohybom (aspoň 30 min)</option><option value="gym" ${p.goal_kind==='gym'?'selected':''}>Silové tréningy (1× možno nahradiť kardiom)</option></select></label>
 <label class="mute">Koľkokrát za týždeň<select name="goal"><option value="">Bez cieľa</option>${[1,2,3,4,5,6,7].map(n=>`<option ${p.weekly_goal===n?'selected':''}>${n}</option>`).join('')}</select></label>
 ${Object.entries(HABITS).filter(([k])=>shown.includes(k)).map(([k,l])=>`<label class="check"><input type="checkbox" name="h" value="${k}" ${p.habits.includes(k)?'checked':''}> ${l}</label>`).join('')}<button>Uložiť</button></form></details>`;
}
async function saveHabits(e){
 e.preventDefault();const d=new FormData(e.target);
 ok(await sb.from('habit_prefs').upsert({user_id:me.id,habits:d.getAll('h'),weekly_goal:+d.get('goal')||null,goal_kind:d.get('kind')}));
 say('Uložené.');render();
}
async function goalSick(on){
 const w=monday(bday());
 ok(on?await sb.from('goal_skip').insert({user_id:me.id,week:w}):await sb.from('goal_skip').delete().eq('user_id',me.id).eq('week',w));render();
}
async function logHabit(habit,done){
 ok(await sb.from('habit_log').upsert({user_id:me.id,day:bday(),habit,done}));render();
}
async function cheer(to,i){
 const r=await sb.from('cheers').insert({to_user:to,msg:CHEERS[i]});
 if(r.error?.code==='23505')return say('Dnes si už povzbudenie poslal.');
 ok(r);say('Povzbudenie odoslané.');
}

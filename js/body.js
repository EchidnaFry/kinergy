const PARTS={weight:'Váha (kg)',neck:'Krk',shoulders:'Ramená',chest:'Hruď',belly:'Brucho (cez pupok)',waist:'Pás (najužšie miesto)',hips:'Boky',bicep_l:'Biceps ľavý',bicep_r:'Biceps pravý',forearm_l:'Predlaktie ľavé',forearm_r:'Predlaktie pravé',thigh_l:'Stehno ľavé',thigh_r:'Stehno pravé',calf_l:'Lýtko ľavé',calf_r:'Lýtko pravé'};
const dec=n=>Number(n).toLocaleString('sk',{maximumFractionDigits:1});
const diff=n=>(n>0?'+':'')+dec(n);

// US Navy vzorec (cm): muži brucho cez pupok a krk, ženy pás, boky a krk.
function navyFat(sex,height,neck,belly,waist,hips){
 const girth=sex==='m'?belly-neck:waist+hips-neck;
 if(!neck||!(girth>0))return null;
 const f=495/(sex==='m'?1.0324-0.19077*Math.log10(girth)+0.15456*Math.log10(height):1.29579-0.35004*Math.log10(girth)+0.221*Math.log10(height))-450;
 return f>2&&f<65?f:null;
}
async function bodyStats(uid,p,w,bmr,last){
 const since=new Date(Date.now()-6*864e5).toLocaleDateString('sv');
 const acts=ok(await sb.from('activities').select('kcal').eq('author',uid).gte('day',since))||[];
 const sport=acts.reduce((a,x)=>a+(x.kcal||0),0)/7;
 const fat=navyFat(p.sex,p.height,last('neck'),last('belly'),last('waist'),last('hips')),waist=last('waist');
 const rows=[['Denný výdaj, približne',Math.round(bmr*1.2+sport)+' kcal'],
  ...(fat?[['Telesný tuk (US Navy)',dec(fat)+' %'],['Tuková hmota',dec(w*fat/100)+' kg'],['Beztuková hmota (LBM)',dec(w*(1-fat/100))+' kg']]:[]),
  ...(waist?[['Pomer pás / výška',(waist/p.height).toLocaleString('sk',{maximumFractionDigits:2})]]:[])];
 return `<div class="card">${rows.map(([l,v])=>`<div class="row"><span>${l}</span><b class="end">${v}</b></div>`).join('')}
 ${fat?'':`<p class="mute">Telesný tuk sa ukáže po zadaní: krk, ${p.sex==='m'?'brucho':'pás a boky'}.</p>`}</div>`;
}
// Záložka Telo je rozdelená na tri časti, aby sa nemuselo rolovať: Prehľad, Meranie (len moje) a Jedlo.
let bodyTab='over';
const BODY_GROUPS=[['Trup',[['neck','Krk'],['shoulders','Ramená'],['chest','Hruď'],['belly','Brucho (cez pupok)'],['waist','Pás (najužšie)'],['hips','Boky']]],
 ['Ruky',[['bicep','Biceps',1],['forearm','Predlaktie',1]]],['Nohy',[['thigh','Stehno',1],['calf','Lýtko',1]]]];
const bodyTabs=(on,mine)=>`<div class="tabs">${[['over','Prehľad'],...(mine?[['meas','Meranie']]:[]),['food','Jedlo']].map(([k,l])=>`<button class="sm ${on===k?'on':''}" onclick="bodyTab='${k}';render()">${l}</button>`).join('')}</div>`;
const fld=(k,l,v,a='')=>`<label class="mute">${l}<input name="${k}" type="number" inputmode="decimal" step="0.1" value="${v??''}" ${a}></label>`;
const bodyHtml=async uid=>`<div class="bodypg">${await bodyInner(uid)}</div>`;
async function bodyInner(uid){
 const [pr,ms]=await Promise.all([sb.from('body_profiles').select().eq('user_id',uid),sb.from('measurements').select().eq('user_id',uid).order('day')]);
 const p=ok(pr)[0],rows=ok(ms),mine=uid===me.id,year=new Date().getFullYear();
 const series=k=>rows.filter(r=>r[k]!=null).map(r=>+r[k]);
 const w=series('weight').pop(),bmr=p&&w?10*w+6.25*p.height-5*(year-p.birth_year)+(p.sex==='m'?5:-161):null;
 if(bodyTab==='meas'&&!mine||!['over','meas','food'].includes(bodyTab))bodyTab='over';
 let h=bodyTabs(bodyTab,mine);
 if(bodyTab==='food')return h+await foodHtml(uid,bmr);
 if(bodyTab==='meas')return h+measureHtml(rows);
 // Prehľad
 if(p&&w){
  const bmi=w/(p.height/100)**2;
  h+=`<div class="stats"><span><b>${dec(w)}</b>kg</span><span><b>${dec(bmi)}</b>BMI</span><span><b>${Math.round(bmr)}</b>kcal v pokoji</span></div>`;
  h+=await bodyStats(uid,p,w,bmr,k=>series(k).pop());
 }
 if(mine)h+=`<details class="card" ${p?'':'open'}><summary>${p?`Moje údaje <span class="mute">${p.sex==='m'?'muž':'žena'}, ${p.birth_year}, ${p.height} cm</span>`:'Najprv doplň svoje údaje'}</summary><form onsubmit="saveBodyProfile(event)">
  <div class="fgrid three"><label class="mute">Pohlavie<select name="sex"><option value="m">Muž</option><option value="f" ${p?.sex==='f'?'selected':''}>Žena</option></select></label>
  ${fld('birth_year','Rok narodenia',p?.birth_year,`required min="1900" max="${year-18}" step="1"`)}${fld('height','Výška (cm)',p?.height,'required min="120" max="230" step="1"')}</div>
  <label class="check"><input type="checkbox" name="compete" ${p?.compete?'checked':''}> Chcem súťažiť v chudnutí</label><button>Uložiť údaje</button></form></details>`;
 const ws=series('weight');
 if(ws.length>1)h+=lineChart('Vývoj váhy',ws);
 const val=k=>{const s=series(k);return s.length?`<b>${dec(s[s.length-1])}</b>${s.length>1?` <span class="mute">${diff(s[s.length-1]-s[0])}</span>`:''}`:'<span class="mute">–</span>'};
 const groups=BODY_GROUPS.map(([g,items])=>{
  const lines=items.map(([k,l,pair])=>{
   const has=pair?series(k+'_l').length||series(k+'_r').length:series(k).length;if(!has)return '';
   return `<div class="row"><span>${l}</span><span class="end">${pair?`Ľ ${val(k+'_l')} · P ${val(k+'_r')}`:val(k)}</span></div>`}).join('');
  return lines?`<h3>${g}</h3>${lines}`:''}).join('');
 h+=groups?`<h2>Miery v cm</h2><div class="card mgroups">${groups}<p class="mute">Zmena je od prvého merania.</p></div>`:`<p class="mute">Zatiaľ žiadne merania.${mine?' Pridaj ich v časti Meranie.':''}</p>`;
 if(mine)h+='<p class="mute">Všetko na tejto záložke vidí celá rodina.</p>';
 return h;
}
function measureHtml(rows){
 const today=new Date().toLocaleDateString('sv'),a='min="10" max="250"';
 return `<form class="card" onsubmit="saveMeasure(event)">
  <div class="fgrid"><label class="mute">Dátum<input name="day" type="date" value="${today}" max="${today}" required></label>${fld('weight','Váha (kg)',null,'min="35" max="300"')}</div>
  <details><summary>Obvody tela (cm)</summary><p class="mute">Vyplň len to, čo si meral.</p>
  ${BODY_GROUPS.map(([g,items])=>`<h3>${g}</h3><div class="fgrid">${items.map(([k,l,pair])=>pair?fld(k+'_l',l+' ľavý',null,a)+fld(k+'_r',l+' pravý',null,a):fld(k,l,null,a)).join('')}</div>`).join('')}</details>
  <button>Uložiť meranie</button></form>
  ${rows.length?`<details class="card"><summary>História (${rows.length})</summary>${[...rows].reverse().map(r=>`<div class="row"><span>${new Date(r.day).toLocaleDateString('sk')}${r.weight?', '+dec(r.weight)+' kg':''}</span><button class="sm end" onclick="removeMeasure('${r.day}')">Zmazať</button></div>`).join('')}</details>`:''}`;
}
async function saveBodyProfile(e){
 e.preventDefault();const d=Object.fromEntries(new FormData(e.target));
 ok(await sb.from('body_profiles').upsert({user_id:me.id,sex:d.sex,birth_year:+d.birth_year,height:+d.height,compete:!!d.compete}));
 say('Údaje uložené.');render();
}
async function saveMeasure(e){
 e.preventDefault();const {day,...d}=Object.fromEntries(new FormData(e.target));
 const vals=Object.fromEntries(Object.entries(d).filter(([,v])=>v!=='').map(([k,v])=>[k,+v]));
 if(!Object.keys(vals).length)return fail('Vyplň aspoň jednu hodnotu.');
 ok(await sb.from('measurements').upsert({user_id:me.id,day,...vals}));
 say('Meranie uložené.');render();
}
async function removeMeasure(day){
 if(!confirm('Zmazať toto meranie?'))return;
 ok(await sb.from('measurements').delete().eq('user_id',me.id).eq('day',day));render();
}
async function weightBoardHtml(){
 const rows=ok(await sb.rpc('weight_board'))||[];
 return `<h2>Chudnutie</h2><div class="card">${rows.map((r,i)=>`<div class="row"><b>${i+1}.</b>${person(r.user_id)}<span class="end">${dec(r.pct)} %, ${diff(-r.kg)} kg</span></div>`).join('')||'<p class="mute">Zapoj sa v profile na záložke Telo a pridaj aspoň dve merania.</p>'}
 <p class="mute">Poradie podľa % z váhy od prvého merania. Ráta sa najviac 1 % za týždeň a nič pod BMI 18,5.</p></div>`;
}
const lineChart=(label,s)=>{const lo=Math.min(...s),span=Math.max(...s)-lo||1;
 return `<div class="card"><b>${label}</b> <span class="mute">${dec(s[0])} → ${dec(s[s.length-1])} (${diff(s[s.length-1]-s[0])})</span><svg class="chart" viewBox="0 0 300 100" role="img" aria-label="${label}: z ${dec(s[0])} na ${dec(s[s.length-1])}"><polyline fill="none" style="stroke:var(--go)" stroke-width="3" points="${s.map((v,i)=>`${5+i*290/(s.length-1)},${92-(v-lo)/span*84}`).join(' ')}"/></svg></div>`};

// Záložka Štatistiky: kalórie a vývoj mier za zvolené obdobie.
async function progressHtml(uid){
 const t=bday(),from={week:monday(t),month:t.slice(0,8)+'01',year:t.slice(0,4)+'-01-01',all:'2000-01-01'}[span];
 const [ms,ac]=await Promise.all([sb.from('measurements').select().eq('user_id',uid).gte('day',from).order('day'),sb.from('activities').select('kcal').eq('author',uid).gte('day',from)]);
 const rows=ok(ms)||[],kcal=(ok(ac)||[]).reduce((a,x)=>a+(x.kcal||0),0);
 const charts=Object.entries(PARTS).map(([k,l])=>{const s=rows.filter(r=>r[k]!=null).map(r=>+r[k]);return s.length>1?lineChart(l,s):''}).join('');
 return `<h2>Spálené kalórie</h2><div class="card">asi <b>${dec(kcal)}</b> kcal za zvolené obdobie</div>
 <h2>Váha a miery</h2>${charts||'<p class="mute">Graf sa ukáže po dvoch meraniach v zvolenom období.</p>'}`;
}

const weekRows=async w=>ok(await sb.rpc('week_report',{w}))||[];
const compareTable=rows=>rows.map((r,i)=>`<div class="card"><div class="row"><b>${i+1}.</b>${person(r.user_id)}<span class="end">${r.points} b.</span></div>
 <p class="mute">${r.activities} aktivít, ${dec(r.minutes)} min, ${dec(r.km)} km${who(r.user_id).junior||me.junior?'':`, ${dec(r.kcal)} kcal${r.kg!=null?', váha '+diff(+r.kg)+' kg':''}`}</p></div>`).join('');

async function reportHtml(arg){
 const w=/^\d{4}-\d{2}-\d{2}$/.test(arg||'')?monday(arg):monday(bday());
 const [rows,prev]=await Promise.all([weekRows(w),weekRows(addDays(w,-7))]);
 const top=(k,l,unit)=>{const b=[...rows].sort((a,c)=>c[k]-a[k])[0];return b&&+b[k]>0?`<div class="row"><span>${l}</span><b class="end">${esc(who(b.user_id).name)}, ${dec(b[k])} ${unit}</b></div>`:''};
 const trend=rows.map(r=>{const d=r.minutes-(prev.find(p=>p.user_id===r.user_id)?.minutes||0);return `<div class="row">${person(r.user_id)}<span class="end">${diff(d)} min</span></div>`}).join('');
 const best=top('points','Najviac bodov','b.')+top('minutes','Najviac makal','min')+(me.junior?'':top('kcal','Najviac spálil','kcal'))+top('km','Najviac kilometrov','km');
 return `<h1>Vyhodnotenie týždňa</h1><p class="mute">${short(w)} až ${short(addDays(w,6))}</p>
 <div class="tabs"><a class="btn alt" href="#report/${addDays(w,-7)}">Predošlý</a>${w<monday(bday())?`<a class="btn alt" href="#report/${addDays(w,7)}">Ďalší</a>`:''}</div>
 ${best?`<div class="card">${best}</div>${compareTable(rows)}<h2>Minúty oproti minulému týždňu</h2><div class="card">${trend}</div>`:'<p class="mute">V tomto týždni zatiaľ nie sú žiadne aktivity.</p>'}`;
}

// Jedlo je dobrovoľné. Výdaj = BMR x 1,2 + kalórie z aktivít nad pokojový výdaj.
async function foodHtml(uid,bmr){
 const t=bday(),since=addDays(t,-6),mine=uid===me.id;
 const [fd,ac]=await Promise.all([sb.from('food').select().eq('user_id',uid).gte('day',since).order('id'),sb.from('activities').select('day,minutes,kcal').eq('author',uid).gte('day',since)]);
 const food=ok(fd)||[],acts=ok(ac)||[],sum=(r,k)=>r.reduce((a,x)=>a+Number(x[k]||0),0);
 const days=[...new Set(food.map(f=>f.day))].sort().reverse().map(d=>{
  const f=food.filter(x=>x.day===d),eaten=sum(f,'kcal');
  const out=bmr?Math.round(bmr*1.2+acts.filter(a=>a.day===d&&a.kcal).reduce((s,a)=>s+Math.max(0,a.kcal-bmr*a.minutes/1440),0)):null;
  return `<div class="card"><div class="row"><b>${d===t?'Dnes':short(d)}</b><span class="end"><b class="big">${dec(eaten)}</b> kcal</span></div>
   ${out?`<p class="mute">Výdaj asi ${dec(out)} kcal, bilancia <b>${diff(eaten-out)} kcal</b></p>`:''}
   <p class="mute">Bielkoviny ${dec(sum(f,'protein'))} g · sacharidy ${dec(sum(f,'carbs'))} g · tuky ${dec(sum(f,'fat'))} g</p>
   <details ${d===t?'open':''}><summary>Zápisy (${f.length})</summary>${f.map(x=>`<div class="row"><span>${esc(x.name||'Jedlo')}, ${x.kcal} kcal</span>${mine?`<button class="sm end" onclick="removeFood(${x.id})">Zmazať</button>`:''}</div>`).join('')}</details></div>`}).join('');
 const add=mine?`<form class="card" onsubmit="saveFood(event)"><div class="fgrid"><label class="mute">Čo to bolo<input name="name" maxlength="80" placeholder="nepovinné"></label>${fld('kcal','Kalórie (kcal)','','required min="1" max="5000" step="1"')}</div>
  <details><summary>Makrá a dátum (nepovinné)</summary><div class="fgrid">${fld('protein','Bielkoviny (g)','','max="500"')}${fld('carbs','Sacharidy (g)','','max="900"')}${fld('fat','Tuky (g)','','max="500"')}<label class="mute">Dátum<input name="day" type="date" value="${t}" max="${t}" required></label></div></details>
  <button>Pridať jedlo</button></form>`:'';
 return `${add}<h2>Posledných 7 dní</h2>${days||'<p class="mute">Žiadny zápis. Je to dobrovoľné.</p>'}
 ${days?'<p class="mute">Bilancia sedí len vtedy, keď je zapísaný celý deň. Mínus znamená, že výdaj bol vyšší ako príjem.</p>':''}`;
}
async function saveFood(e){
 e.preventDefault();
 const d=Object.fromEntries([...new FormData(e.target)].filter(([,v])=>v!=='')),b=e.target.querySelector('button');
 b.disabled=true;
 try{ok(await sb.from('food').insert(d));say('Jedlo zapísané.');render()}finally{b.disabled=false}
}
async function removeFood(id){
 if(!confirm('Zmazať tento zápis?'))return;
 ok(await sb.from('food').delete().eq('id',id));render();
}

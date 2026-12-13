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
async function bodyHtml(uid){
 const [pr,ms]=await Promise.all([sb.from('body_profiles').select().eq('user_id',uid),sb.from('measurements').select().eq('user_id',uid).order('day')]);
 const p=ok(pr)[0],rows=ok(ms),mine=uid===me.id,year=new Date().getFullYear();
 const series=k=>rows.filter(r=>r[k]!=null).map(r=>+r[k]);
 const w=series('weight').pop();
 let h='';
 if(p&&w){
  const age=year-p.birth_year,bmi=w/(p.height/100)**2,bmr=10*w+6.25*p.height-5*age+(p.sex==='m'?5:-161);
  h+=`<div class="stats"><span><b>${dec(w)}</b>kg</span><span><b>${dec(bmi)}</b>BMI</span><span><b>${Math.round(bmr)}</b>kcal v pokoji</span></div>`;
  h+=await bodyStats(uid,p,w,bmr,k=>series(k).pop());
 }
 const ws=series('weight');
 if(ws.length>1)h+=lineChart('Vývoj váhy',ws);
 const list=Object.entries(PARTS).map(([k,l])=>{const s=series(k);return s.length?`<div class="row"><span>${l}</span><span class="end"><b>${dec(s[s.length-1])}</b> <span class="mute">${s.length>1?diff(s[s.length-1]-s[0]):''}</span></span></div>`:''}).join('');
 h+=list?`<h2>Miery v cm a zmena od začiatku</h2><div class="card">${list}</div>`:'<p class="mute">Zatiaľ žiadne merania.</p>';
 const rest=p&&w?10*w+6.25*p.height-5*(year-p.birth_year)+(p.sex==='m'?5:-161):null;
 h+=await foodHtml(uid,rest);
 if(!mine)return h;
 const num=(k,l,v,a='')=>`<label class="mute">${l}<input name="${k}" type="number" inputmode="decimal" step="0.1" value="${v??''}" ${a}></label>`;
 return h+`<p class="mute">Všetko na tejto záložke vidí celá rodina.</p>
 <details ${p?'':'open'}><summary>Moje údaje</summary><form onsubmit="saveBodyProfile(event)">
 <label class="mute">Pohlavie<select name="sex"><option value="m">Muž</option><option value="f" ${p?.sex==='f'?'selected':''}>Žena</option></select></label>
 ${num('birth_year','Rok narodenia',p?.birth_year,`required min="1900" max="${year-18}" step="1"`)}${num('height','Výška (cm)',p?.height,'required min="120" max="230" step="1"')}
 <label><input type="checkbox" name="compete" ${p?.compete?'checked':''}> Chcem súťažiť v chudnutí</label><button>Uložiť údaje</button></form></details>
 <details><summary>Pridať meranie</summary><form onsubmit="saveMeasure(event)">
 <label class="mute">Dátum<input name="day" type="date" value="${new Date().toLocaleDateString('sv')}" max="${new Date().toLocaleDateString('sv')}" required></label>
 <p class="mute">Vyplň len to, čo si meral.</p>${Object.entries(PARTS).map(([k,l])=>num(k,l,null,k==='weight'?'min="35" max="300"':'min="10" max="250"')).join('')}<button>Uložiť meranie</button></form></details>
 ${rows.length?`<details><summary>História</summary>${[...rows].reverse().map(r=>`<div class="row"><span>${new Date(r.day).toLocaleDateString('sk')}${r.weight?', '+dec(r.weight)+' kg':''}</span><button class="sm end" onclick="removeMeasure('${r.day}')">Zmazať</button></div>`).join('')}</details>`:''}`;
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
 return `<div class="card"><b>${label}</b> <span class="mute">${dec(s[0])} → ${dec(s[s.length-1])} (${diff(s[s.length-1]-s[0])})</span><svg class="chart" viewBox="0 0 300 100" role="img" aria-label="${label}: z ${dec(s[0])} na ${dec(s[s.length-1])}"><polyline fill="none" stroke="#5fd6a0" stroke-width="3" points="${s.map((v,i)=>`${5+i*290/(s.length-1)},${92-(v-lo)/span*84}`).join(' ')}"/></svg></div>`};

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
 <p class="mute">${r.activities} aktivít, ${dec(r.minutes)} min, ${dec(r.km)} km, ${dec(r.kcal)} kcal${r.kg!=null?', váha '+diff(+r.kg)+' kg':''}</p></div>`).join('');

async function reportHtml(arg){
 const w=/^\d{4}-\d{2}-\d{2}$/.test(arg||'')?monday(arg):monday(bday());
 const [rows,prev]=await Promise.all([weekRows(w),weekRows(addDays(w,-7))]);
 const top=(k,l,unit)=>{const b=[...rows].sort((a,c)=>c[k]-a[k])[0];return b&&+b[k]>0?`<div class="row"><span>${l}</span><b class="end">${esc(who(b.user_id).name)}, ${dec(b[k])} ${unit}</b></div>`:''};
 const trend=rows.map(r=>{const d=r.minutes-(prev.find(p=>p.user_id===r.user_id)?.minutes||0);return `<div class="row">${person(r.user_id)}<span class="end">${diff(d)} min</span></div>`}).join('');
 const best=top('points','Najviac bodov','b.')+top('minutes','Najviac makal','min')+top('kcal','Najviac spálil','kcal')+top('km','Najviac kilometrov','km');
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
  return `<div class="card"><b>${d===t?'Dnes':short(d)}</b>
   <div class="row"><span>Prijaté</span><b class="end">${dec(eaten)} kcal</b></div>
   ${out?`<div class="row"><span>Spálené spolu, asi</span><b class="end">${dec(out)} kcal</b></div><div class="row"><span>Bilancia</span><b class="end">${diff(eaten-out)} kcal</b></div>`:''}
   <p class="mute">Bielkoviny ${dec(sum(f,'protein'))} g, sacharidy ${dec(sum(f,'carbs'))} g, tuky ${dec(sum(f,'fat'))} g</p>
   ${f.map(x=>`<div class="row"><span>${esc(x.name||'Jedlo')}, ${x.kcal} kcal</span>${mine?`<button class="sm end" onclick="removeFood(${x.id})">Zmazať</button>`:''}</div>`).join('')}</div>`}).join('');
 const num=(k,l,a)=>`<label class="mute">${l}<input name="${k}" type="number" inputmode="decimal" min="0" ${a}></label>`;
 return `<h2>Jedlo za 7 dní</h2>${days||'<p class="mute">Žiadny zápis. Je to dobrovoľné.</p>'}
 ${days?'<p class="mute">Bilancia sedí len vtedy, keď je zapísaný celý deň. Mínus znamená, že výdaj bol vyšší ako príjem.</p>':''}
 ${mine?`<details><summary>Pridať jedlo</summary><form onsubmit="saveFood(event)">
 <label class="mute">Dátum<input name="day" type="date" value="${t}" max="${t}" required></label>
 <label class="mute">Čo to bolo (nepovinné)<input name="name" maxlength="80"></label>
 ${num('kcal','Kalórie (kcal)','required min="1" max="5000" step="1"')}${num('protein','Bielkoviny (g)','step="0.1" max="500"')}${num('carbs','Sacharidy (g)','step="0.1" max="900"')}${num('fat','Tuky (g)','step="0.1" max="500"')}<button>Uložiť jedlo</button></form></details>`:''}`;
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

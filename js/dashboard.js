const bday=()=>new Date().toLocaleDateString('sv',{timeZone:'Europe/Bratislava'});
const addDays=(s,n)=>new Date(Date.parse(s)+n*864e5).toISOString().slice(0,10);
const monday=s=>addDays(s,-((new Date(s).getUTCDay()+6)%7));
const total=(rows,k)=>rows.reduce((s,r)=>s+Number(r[k]),0);
const short=d=>Number(d.slice(8))+'.'+Number(d.slice(5,7))+'.';
const kpis=r=>`<div class="stats">${[['n','aktivít','M13 4a1 1 0 102 0 1 1 0 10-2 0M7 21l4-5-2-4 4-4 3 4h3M13 14l3 3v4M5 12l3-4h5'],['m','minút','M12 3a9 9 0 100 18 9 9 0 000-18M12 7v5l3 2'],['km','km','M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11M12 8a2 2 0 100 4 2 2 0 000-4'],['s','krokov','M12 3c1 5 6 6 6 12a6 6 0 01-12 0c0-3 2-4 3-6 0 2 1 3 2 3 1-3 0-6 1-9']].map(([k,l,d])=>`<span><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg><b>${num(total(r,k))}</b>${l}</span>`).join('')}</div>`;
const daily=async()=>ok(await sb.rpc('daily_stats'));
function chart(title,labels,values){
 const max=Math.max(1,...values),w=300/values.length,every=Math.ceil(values.length/7);
 return `<div class="card"><b>${title}</b><svg class="chart" viewBox="0 0 300 100" role="img" aria-label="${title}: spolu ${num(values.reduce((a,b)=>a+b,0))}">${values.map((v,i)=>`<rect x="${i*w+w*.15}" y="${82-v/max*70}" width="${w*.7}" height="${v/max*70}" rx="2"><title>${labels[i]}: ${num(v)}</title></rect>${i%every?'':`<text x="${i*w+w/2}" y="96">${labels[i]}</text>`}`).join('')}<text x="0" y="8" style="text-anchor:start">max ${num(max===1&&!values.some(Boolean)?0:max)}</text></svg></div>`;
}
const lastDays=(rows,n,k,title)=>{const d=[...Array(n)].map((_,i)=>addDays(bday(),i-n+1));return chart(title,d.map(short),d.map(x=>total(rows.filter(r=>r.d===x),k)))};
const lastWeeks=(rows,k,title)=>{const d=[...Array(8)].map((_,i)=>addDays(monday(bday()),(i-7)*7));return chart(title,d.map(short),d.map(x=>total(rows.filter(r=>r.d>=x&&r.d<addDays(x,7)),k)))};
const homeTabs=on=>`<div class="tabs">${[['home','Feed'],['overview','Prehľad']].map(([k,l])=>`<button class="sm ${on===k?'on':''}" onclick="location.hash='${k}'">${l}</button>`).join('')}</div>`;

async function dashboardHtml(){
 await upkeep();
 const [all,board,ch,rows,posts,got,jstops,jkm]=await Promise.all([daily(),sb.rpc('leaderboard',{period:'week'}).then(ok),
  sb.from('challenges').select('*,participants(*)').gte('ends',bday()).lte('starts',bday()).order('ends').then(ok),sb.rpc('challenge_rows').then(ok),
  sb.from('posts').select('*,activities(*)').order('created_at',{ascending:false}).limit(6).then(ok),
  sb.from('user_badges').select('*,badges(name)').order('earned_day',{ascending:false}).limit(4).then(ok),
  sb.from('journey_stops').select().then(ok),sb.rpc('journey_km').then(ok)]);
 await sign(posts.map(p=>p.photo));
 const week=all.filter(r=>r.d>=monday(bday()));
 const active=members.map(m=>[m,week.filter(r=>r.a===m.id)]).sort((a,b)=>total(b[1],'m')-total(a[1],'m'))[0];
 const photos=posts.filter(p=>p.photo);
 return `${logo}${homeTabs('overview')}${await compBanner()}<h2>Rodina tento týždeň</h2><div class="card">${kpis(week)}${total(active[1],'m')?`<p class="mute">Najaktívnejší: ${esc(active[0].name)}, ${num(total(active[1],'m'))} min</p>`:''}</div>
 ${journeyCard(jstops,jkm)}
 <h2>Poradie</h2><div class="card">${board.map((r,i)=>`<div class="row">${person(r.user_id)}<span class="end">${r.points} b.</span></div>`).join('')}<p><a href="#board">Celý rebríček</a> · <a href="#ch/weekly">Weekly Challenge</a></p></div>
 <h2>Aktívne výzvy</h2>${ch.map(c=>{const v=total(rows.filter(r=>r.challenge_id===c.id),'amount');return `<a class="card" href="#ch/family"><b>${esc(c.title)}</b>${bar(v,c.goal)}<p class="mute">${num(v)} / ${num(c.goal)} ${UNITS[c.unit]}, zapojených: ${c.participants.filter(p=>!p.left_on).length}</p></a>`}).join('')||'<p class="mute">Žiadna bežiaca rodinná výzva. <a href="#ch/family">Vytvoriť</a></p>'}
 <h2>Vývoj rodiny</h2>${lastDays(all,7,'m','Minúty za 7 dní')}${lastWeeks(all,'m','Minúty po týždňoch')}
 <h2>Posledné dianie</h2>${posts.length?'':empty('Zatiaľ žiadna aktivita. Zaznamenaj prvú a začni zbierať body.','Zaznamenať aktivitu','#create/activity')}<div class="grid">${photos.map(p=>`<a href="#post/${p.id}"><img src="${urls[p.photo]}" alt="Fotka z feedu"></a>`).join('')}</div>
 ${posts.map(p=>`<p><a href="#post/${p.id}">${esc(who(p.author).name)}: ${p.activities?TYPES[p.activities.type]+', '+p.activities.minutes+' min':esc(p.caption||p.category)}</a></p>`).join('')}
 ${got.map(g=>`<p><img class="mini" src="img/medal1.webp" alt=""> ${esc(who(g.user_id).name)}: ${esc(g.badges.name)} <span class="mute">${dayText(g.earned_day)}</span></p>`).join('')}
 <p><a href="#stats">Moje štatistiky</a> · <a href="#cal">Môj kalendár</a></p>`;
}
function journeyCard(stops,kmRaw){
 const st=[...(stops||[])].sort((a,b)=>a.km-b.km),km=Number(kmRaw)||0,max=st.at(-1)?.km;
 if(!max)return '';const next=st.find(x=>x.km>km);
 return `<a class="card" href="#ch/journey"><b>Rodinná cesta</b>${bar(km,max)}<p class="mute">${num(km)} km z ${num(max)}. ${next?`Ďalej: ${esc(next.name)}, ešte ${num(Math.ceil((next.km-km)*10)/10)} km.`:'Cieľ dosiahnutý!'}</p></a>`;
}
let span='week';
async function statsHtmlPage(uid=me.id){
 const all=(await daily()).filter(r=>r.a===uid).sort((a,b)=>a.d.localeCompare(b.d)),t=bday();
 const from={week:monday(t),month:t.slice(0,8)+'01',year:t.slice(0,4)+'-01-01',all:all[0]?.d||t}[span],r=all.filter(x=>x.d>=from);
 let best=0,run=0,prev='';for(const x of all){run=x.d===addDays(prev||'2000-01-01',1)?run+1:1;prev=x.d;best=Math.max(best,run)}
 const weeks=Math.max(1,(Date.parse(t)-Date.parse(from))/864e5+1)/7,types={};
 r.forEach(x=>Object.entries(x.t).forEach(([k,n])=>types[k]=(types[k]||0)+n));
 const badges=ok(await sb.from('user_badges').select('*,badges(name)').eq('user_id',uid));
 return `<div class="tabs">${[['week','Týždeň'],['month','Mesiac'],['year','Rok'],['all','Celkovo']].map(([k,l])=>`<button class="sm ${span===k?'on':''}" onclick="span='${k}';render()">${l}</button>`).join('')}</div>
 <div class="card">${kpis(r)}<p>Body: ${num(total(r,'p'))}<br>Priemer tréningov za týždeň: ${num(total(r,'n')/Math.max(1,weeks))}<br>Najdlhšia séria (celkovo): ${best} dní</p></div>
 ${lastDays(all,7,'m','Minúty za 7 dní')}${lastDays(all,30,'m','Minúty za 30 dní')}${lastWeeks(all,'p','Body po týždňoch')}
 <div class="card"><b>Podľa typu</b>${Object.entries(types).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`<p class="mute">${TYPES[k]}: ${n}</p>${bar(n,Math.max(...Object.values(types)))}`).join('')||'<p class="mute">V tomto období nič.</p>'}</div>
 <div class="card"><b>Odznaky (${badges.length})</b><p>${badges.map(b=>esc(b.badges.name)).join(', ')||'Zatiaľ žiadne'}</p></div>${await badgesHtml(uid)}`;
}
async function calendarHtml(uid=me.id,month=bday().slice(0,7),day){
 const rows=(await daily()).filter(r=>r.a===uid&&r.d.startsWith(month)),first=month+'-01';
 const days=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate(),shift=(new Date(first).getUTCDay()+6)%7;
 const move=n=>new Date(Date.UTC(+month.slice(0,4),+month.slice(5)-1+n,1)).toISOString().slice(0,7);
 const list=day?ok(await sb.from('activities').select('*,posts(id)').eq('author',uid).eq('day',day).order('start_time')):[];
 return `<div class="row"><a href="#cal/${uid}/${move(-1)}" aria-label="Predchádzajúci mesiac">‹</a><b>${new Date(first).toLocaleDateString('sk',{month:'long',year:'numeric'})}</b><a class="end" href="#cal/${uid}/${move(1)}" aria-label="Ďalší mesiac">›</a></div>
 <div class="cal">${['Po','Ut','St','Št','Pi','So','Ne'].map(d=>`<small>${d}</small>`).join('')}${'<span></span>'.repeat(shift)}${[...Array(days)].map((_,i)=>{const d=month+'-'+String(i+1).padStart(2,'0'),m=total(rows.filter(r=>r.d===d),'m');return `<a class="l${!m?0:m<30?1:m<60?2:3}" href="#cal/${uid}/${month}/${d}" title="${m} min">${i+1}</a>`}).join('')}</div>
 <p class="mute">Sýtejšia zelená znamená viac minút.</p>${day?`<h2>${dayText(day)}</h2>${list.map(a=>`<a class="card" href="#post/${a.posts?.id}">${activityLine(a)}</a>`).join('')||'<p class="mute">Bez aktivity.</p>'}`:''}`;
}

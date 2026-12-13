const SHIELD={workouts:'runner',streak:'flame',km:'mountain',week:'trophy',month:'crown',family:'star'};
const medal=b=>`<img class="medal tier${b.tier}" src="img/shield-${SHIELD[b.kind]||'star'}.webp" alt="" loading="lazy">`;
const dayText=d=>new Date(d).toLocaleDateString('sk');
const item=(b,got)=>`<figure class="${got?'':'locked'}">${medal(b)}<b>${b.name}</b><small>${b.description}</small><small>${got?dayText(got):'Zatiaľ nezískané'}</small></figure>`;

async function badgesHtml(uid){
 const all=ok(await sb.from('badges').select()),mine=ok(await sb.from('user_badges').select().eq('user_id',uid));
 all.sort((a,b)=>a.goal-b.goal);
 const got=Object.fromEntries(mine.map(m=>[m.code,m.earned_day]));
 const rare=all.filter(b=>got[b.code]).sort((a,b)=>b.tier-a.tier||b.goal-a.goal).slice(0,3);
 return `<h1>Achievements</h1><p>Získané: ${mine.length} z ${all.length}</p>
 ${rare.length?`<p class="mute">Najvzácnejšie</p><div class="badges">${rare.map(b=>item(b,got[b.code])).join('')}</div>`:''}
 <details><summary>Celá zbierka</summary>${['WORKOUTS','CONSISTENCY','DISTANCE','LEADERBOARD','FAMILY'].map(c=>`<p class="mute">${c}</p><div class="badges">${all.filter(b=>b.category===c).map(b=>item(b,got[b.code])).join('')}</div>`).join('')}</details>`;
}
async function celebrate(){
 if(document.querySelector('.unlock'))return;
 const [n]=ok(await sb.from('user_badges').select('*,badges(*)').eq('user_id',me.id).is('seen_at',null).limit(1));
 if(!n||document.querySelector('.unlock'))return;
 const el=document.createElement('div');el.className='unlock';
 el.innerHTML=`<div role="dialog" aria-label="Nový odznak"><h1>Nový odznak!</h1>${item(n.badges,n.earned_day)}<button>Super</button></div>`;
 el.querySelector('button').onclick=async()=>{ok(await sb.from('user_badges').update({seen_at:new Date().toISOString()}).match({user_id:me.id,code:n.code}));el.remove();celebrate()};
 document.body.append(el);
}

const SYMBOL={family:'M32 45S17 36 17 26c0-9 11-11 15-3 4-8 15-6 15 3 0 10-15 19-15 19z',workouts:'M20 32h24M20 24v16M14 27v10M44 24v16M50 27v10',streak:'M32 17c2 9 12 11 12 21a12 12 0 01-24 0c0-6 4-9 6-12 1 4 2 5 4 6 2-4 2-9 2-15z',km:'M22 46c0-12 20-6 20-18M22 46h.1M42 20a5 5 0 100 .1',week:'M19 43l-3-20 10 8 6-13 6 13 10-8-3 20z',month:'M32 17l5 10 11 2-8 8 2 11-10-6-10 6 2-11-8-8 11-2z'};
const TIER=['','#cd8b52','#c9d1d9','#f5c542'];
const medal=b=>`<svg class="medal" viewBox="0 0 64 72" aria-hidden="true"><path d="M16 46l-6 24 10-5 7 7 5-20 5 20 7-7 10 5-6-24" fill="#1f6b4d"/><circle cx="32" cy="32" r="29" fill="#141c19" stroke="${TIER[b.tier]}" stroke-width="4"/><circle cx="32" cy="32" r="23" fill="none" stroke="${TIER[b.tier]}" opacity=".35"/><path d="${SYMBOL[b.kind]}" fill="none" stroke="${TIER[b.tier]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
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

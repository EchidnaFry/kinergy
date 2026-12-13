// Správa súťaže pre správcu (Nastavenia): pauza, začiatok počítania bodov, vynulovanie, odstránenie členov.
async function compState(){
 const [c]=ok(await sb.from('competition').select()),open=ok(await sb.from('comp_pauses').select().is('to_day',null));
 const started=c&&c.started>'2000-01-01'?c.started:'';
 return {started,paused:open.length>0,since:open[0]?.from_day};
}
// Pruh na Prehľade a v rebríčku, keď sa body nepočítajú.
async function compBanner(){
 const s=await compState().catch(()=>null);
 return s?.paused?`<div class="card paused-note"><b>Súťaž je pozastavená</b><p class="mute">Body sa od ${dayText(s.since)} nepočítajú, kým správca počítanie neobnoví.</p></div>`:'';
}
async function adminHtml(){
 const s=await compState(),others=members.filter(m=>m.id!==me.id);
 return `<h2>Správa súťaže</h2><div class="card"><b>${s.paused?'Počítanie bodov je pozastavené':'Body sa počítajú'}</b>
  <p class="mute">${s.paused?'Aktivity sa zapisujú, ale body, tresty a bonusy sa počas pauzy nerátajú.':'Pauza platí od dnešného dňa, hodí sa na dovolenku alebo chorobu. Aktivity sa dajú zapisovať ďalej, len za ne nebudú body.'}</p>
  <button onclick="adminPause(${!s.paused})">${s.paused?'Obnoviť počítanie bodov':'Pozastaviť počítanie bodov'}</button></div>
 <div class="card"><b>Body sa počítajú od</b><p class="mute">${s.started?'Aktuálne od '+dayText(s.started)+'.':'Zatiaľ od začiatku (nič nie je vynulované).'} Staršie aktivity ostanú v appke, ale do bodov sa nerátajú.</p>
  <input id="cstart" type="date" max="${bday()}" value="${esc(s.started)}" aria-label="Začiatok počítania bodov"><button onclick="adminStart()">Uložiť začiatok</button>
  <button class="danger" onclick="adminReset()">Vynulovať body a začať odznova</button>
  <p class="mute">Vynulovanie nastaví začiatok na dnešný deň (aktivity zapísané dnes sa ešte počítajú), zmaže tresty a históriu týždňov. Aktivity, fotky a odznaky ostanú.</p></div>
 <div class="card"><b>Členovia rodiny</b>${others.map(m=>`<div class="row">${av(m)}<span>${esc(m.name)}<br><span class="mute">@${esc(m.username)}${m.role==='admin'?', správca':''}</span></span>${m.role==='admin'?'':`<button class="sm end danger" onclick="adminRemove('${esc(m.id)}')">Odstrániť</button>`}</div>`).join('')||'<p class="mute">Si tu zatiaľ sám.</p>'}
  <p class="mute">Odstránenie zruší registráciu aj všetky údaje člena (aktivity, príspevky, správy). Nedá sa vrátiť späť.</p></div>`;
}
async function adminPause(on){ok(await sb.rpc('admin_set_paused',{p:on}));pages.clear();say(on?'Počítanie bodov je pozastavené.':'Počítanie bodov je obnovené.');render()}
async function adminStart(){
 const d=$('cstart')?.value;if(!d)return fail('Vyber dátum.');
 ok(await sb.rpc('admin_set_start',{d}));pages.clear();say('Začiatok počítania uložený.');render();
}
async function adminReset(){
 if(!confirm('Naozaj vynulovať body všetkých a začať odznova od dnes? Zmažú sa tresty a história týždňov. Nedá sa vrátiť.'))return;
 ok(await sb.rpc('admin_reset_points'));pages.clear();say('Body sú vynulované, súťaž začína odznova.');render();
}
async function adminRemove(id){
 const m=who(id);if(!confirm(`Odstrániť člena ${m.name} aj s jeho údajmi a zrušiť jeho registráciu? Nedá sa vrátiť.`))return;
 ok(await sb.rpc('admin_remove_member',{u:id}));pages.clear();say('Člen bol odstránený.');render();
}

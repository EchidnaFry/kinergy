// UI smoke test: načíta skutočné skripty appky do jsdom (rovnaký globálny rozsah ako v prehliadači)
// a pripojí ich na mock Supabase. Overuje, že každá trasa sa vykreslí v prázdnom aj naplnenom stave,
// že kľúčové akcie volajú správne databázové operácie a že škodlivé dáta nespustia kód (XSS).
import {JSDOM,VirtualConsole} from 'jsdom';import vm from 'node:vm';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
let pass=0,fail=0;const out=[];const t=(n,c,x='')=>{c?pass++:fail++;out.push((c?'PASS ':'FAIL ')+n+(c?'':'  <-- '+x))};
const rejections=[];process.on('unhandledRejection',e=>rejections.push(String(e?.message||e)));

const ME='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',OT='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const iso=(d=0)=>new Date(Date.now()+d*864e5).toLocaleDateString('sv',{timeZone:'Europe/Bratislava'});
const EVIL="');alert(1);//",XSS='<img src=x onerror=alert(1)>"\'';
const members=(evil)=>[{id:ME,name:evil?XSS:'Anna',username:'anna',bio:evil?XSS:'Ahoj',avatar:null,role:'admin'},{id:OT,name:'Ben',username:'ben',bio:'',avatar:null,role:'member'}];
const act=(o={})=>({id:1,type:'Running',day:iso(),minutes:30,km:5,steps:0,points:50,start_time:'07:00:00',source:'manual',photo:null,note:'',...o});

function data(kind){
  const evil=kind==='evil',pop=kind!=='empty';
  const D={members:members(evil),
   leaderboard:members(evil).map((m,i)=>({user_id:m.id,points:pop?50-i*20:0,activities:pop?1:0,minutes:pop?30:0,km:pop?5:0,steps:0})),
   daily_stats:pop?[{a:ME,d:iso(),n:1,m:30,km:5,s:0,p:50,t:{Running:1}},{a:OT,d:iso(-1),n:1,m:45,km:0,s:4000,p:30,t:{Walking:1}}]:[],
   challenge_rows:pop?[{challenge_id:7,user_id:ME,day:iso(),amount:20}]:[],unread:pop?3:0,
   tables:{members:members(evil),
    posts:pop?[{id:1,author:ME,category:'Running',caption:evil?XSS:'Ranný beh',photo:evil?EVIL:ME+'/11111111-1111-4111-8111-111111111111.jpg',activity_id:1,created_at:new Date().toISOString(),activities:act({photo:evil?EVIL:null}),likes:[{user_id:OT}],comments:[{id:1,author:OT,body:evil?XSS:'Super!'}]},
     {id:2,author:OT,category:'Nutrition',caption:'Obed',photo:OT+'/22222222-2222-4222-8222-222222222222.jpg',activity_id:null,created_at:new Date().toISOString(),activities:null,likes:[],comments:[]}]:[],
    activities:pop?[{...act(),posts:{id:1}}]:[],
    challenges:pop?[{id:7,creator:ME,title:evil?XSS:'Family World Tour',description:'Spolu 100 km',goal:100,unit:'km',starts:iso(-3),ends:iso(20),participants:[{challenge_id:7,user_id:ME,joined_on:iso(-3),left_on:null}]}]:[],
    weekly_results:pop?[{week:iso(-7),user_id:ME,points:120,activities:3,place:1},{week:iso(-7),user_id:OT,points:80,activities:2,place:2}]:[],
    user_badges:pop?[{user_id:ME,code:'w1',earned_day:iso(),seen_at:new Date().toISOString(),badges:{code:'w1',category:'WORKOUTS',name:'First Workout',description:'Prvý tréning',kind:'workouts',goal:1,tier:1}}]:[],
    badges:[{code:'w1',category:'WORKOUTS',name:'First Workout',description:'Prvý tréning',kind:'workouts',goal:1,tier:1},{code:'s3',category:'CONSISTENCY',name:'3 Day Streak',description:'3 dni po sebe',kind:'streak',goal:3,tier:1}],
    notifications:pop?[{id:1,user_id:ME,category:'likes',title:evil?XSS:'Ben dal(a) like tvojmu príspevku',link:evil?'x"onmouseover="alert(1)':'post/1',created_at:new Date().toISOString(),read_at:null}]:[],
    notification_settings:[],
    messages:pop?[{id:1,author:OT,body:evil?XSS:'Ahoj rodina',photo:null,reply_to:null,share_type:null,share_id:null,created_at:new Date().toISOString(),deleted_at:null,reactions:[{user_id:ME,emoji:'💪'}]},
      {id:2,author:ME,body:'',photo:null,reply_to:null,share_type:'post',share_id:'1',created_at:new Date().toISOString(),deleted_at:null,reactions:[]},
      ...(evil?[{id:3,author:OT,body:'',photo:null,reply_to:null,share_type:'week',share_id:EVIL,created_at:new Date().toISOString(),deleted_at:null,reactions:[]}]:[])]:[],
    stories:pop?[{id:1,author:OT,kind:'text',media:null,caption:evil?XSS:'Ideme do hôr',pos:'mid',bg:evil?'g1" onmouseover="alert(1)':'g2',created_at:new Date().toISOString()},
     {id:2,author:OT,kind:'image',media:OT+'/33333333-3333-4333-8333-333333333333.jpg',caption:'',pos:'bottom',bg:'g1',created_at:new Date().toISOString()}]:[],story_views:[],
    body_profiles:pop?[{user_id:ME,sex:'m',birth_year:1990,height:180,compete:true}]:[],
    measurements:pop?[{user_id:ME,day:iso(-14),weight:90,neck:40,belly:100,bicep_l:35,bicep_r:35.5},{user_id:ME,day:iso(-1),weight:88,neck:39.5,belly:97,bicep_l:36,bicep_r:36}]:[],
    food:pop?[{id:1,user_id:ME,day:iso(),name:evil?XSS:'Obed',kcal:700,protein:40,carbs:60,fat:20}]:[],
    reactions:[],participants:[],
    journey:pop?[{id:1,title:evil?XSS:'Cesta do Ríma',started:iso(-3)}]:[],
    journey_stops:pop?[{id:1,km:0,name:'Bratislava',reward:''},{id:2,km:65,name:evil?XSS:'Viedeň',reward:evil?XSS:'Zmrzlina'},{id:3,km:360,name:'Salzburg',reward:'Film'}]:[]}};
  return D;
}

function mockSb(D,log,opts={}){
  const run=(q)=>{
    if(q.op!=='select'){log.push({table:q.table,op:q.op,args:q.args});return {data:q.op==='insert'?[{id:99}]:null,error:opts.writeError?.(q)||null}}
    const rows=D.tables[q.table]||[];
    if(q.head)return {data:null,count:q.table==='notifications'?rows.filter(r=>!r.read_at).length:rows.length,error:null};
    return {data:rows,error:null};
  };
  const builder=(table)=>{const q={table,op:'select',args:null,head:false};
    const api=new Proxy(function(){},{get(_,k){
      if(k==='then')return (a,b)=>Promise.resolve(run(q)).then(a,b);
      if(k==='single')return ()=>({then:(a,b)=>Promise.resolve({data:(D.tables[table]||[])[0]??null,error:null}).then(a,b)});
      return (...a)=>{if(['insert','update','delete','upsert'].includes(k)){q.op=k;q.args=a[0]}if(k==='select'&&a[1]?.head)q.head=true;return api}}});
    return api};
  const rpcs={leaderboard:()=>D.leaderboard,daily_stats:()=>D.daily_stats,challenge_rows:()=>D.challenge_rows,unread_count:()=>D.unread,journey_km:()=>D.tables.journey.length?70.4:0,journey_members:()=>D.tables.journey.length?[{user_id:ME,km:50.4},{user_id:OT,km:20}]:[]};
  const chan={on(){return chan},subscribe(cb){cb&&cb('SUBSCRIBED');return chan}};
  return {from:builder,
   rpc:(n,a)=>{log.push({rpc:n,args:a});return Promise.resolve({data:n in rpcs?rpcs[n]():null,error:opts.rpcError?.(n)||null})},
   storage:{from:()=>({createSignedUrls:async p=>({data:p.map(x=>({path:x,signedUrl:'https://files.test/'+x})),error:null}),remove:async()=>({data:null,error:null}),upload:async()=>({data:{},error:null})})},
   channel:()=>chan,removeAllChannels:async()=>{},
   auth:{getSession:async()=>({data:{session:opts.signedOut?null:{user:{id:ME}}}}),
    onAuthStateChange:cb=>{log.push({authListener:true});return {data:{subscription:{}}}},
    signOut:async()=>({error:null}),signInWithPassword:async c=>{log.push({login:c.email});if(!opts.badLogin)opts.signedOut=false;return opts.badLogin?{data:null,error:{message:'Invalid login credentials'}}:{data:{},error:null}},
    signUp:async()=>({data:{},error:null})}};
}

async function boot(kind,opts={}){
  const log=[],D=data(kind),vc=new VirtualConsole(),errs=[];vc.on('jsdomError',e=>errs.push(e.message));
  const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/<script[^>]*><\/script>/g,''),{url:'https://kinergy.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
  const w=dom.window;w.matchMedia=()=>({matches:false});w.confirm=()=>true;w.supabase={createClient:()=>mockSb(D,log,opts)};
  const ctx=dom.getInternalVMContext();
  const order=[...fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/<script (?:defer )?src="(js\/[^"]+)"/g)].map(m=>m[1]);
  for(const f of order){let code=fs.readFileSync(path.join(root,f),'utf8');if(f==='js/config.js')code="const SUPABASE_URL='https://test.supabase.co';const SUPABASE_KEY='test-key';";
    try{new vm.Script(code,{filename:f}).runInContext(ctx)}catch(e){errs.push(`${f}: ${e.message}`)}}
  const ev=c=>vm.runInContext(c,ctx),sleep=ms=>new Promise(r=>setTimeout(r,ms));
  await sleep(60);
  return {dom,w,ev,log,D,errs,sleep,app:()=>w.document.getElementById('app'),
   async go(hash){w.location.hash=hash;await ev('render()');await sleep(15)}};
}

const ROUTES=[['home',''],['overview','Rodina tento týždeň'],['feed',''],['board','Leaderboard'],['ch','Challenges'],['ch/family','Family Challenge'],['ch/weekly','Weekly Challenge'],['ch/journey',''],['ch/daily',''],['create','Nový príspevok'],['create/activity','Nová aktivita'],['body','Prehľad'],['body/'+OT,''],['create/story','Nová storka'],['create/timer','Časovač'],
 ['chat','Komunitný chat'],['chat/f','Komunitný chat'],['notif','Upozornenia'],['settings','Nastavenia'],['me','Nastavenia'],['u/'+OT,'Ben'],['stats','Štatistiky'],['stats/'+OT,'Štatistiky'],['cal','Kalendár'],['cal/'+OT+'/'+iso().slice(0,7)+'/'+iso(),'Kalendár'],['post/1','']];

for(const kind of ['empty','full','evil']){
  const s=await boot(kind);
  t(`[${kind}] skripty sa načítali bez chyby (vrátane duplicitných globálnych deklarácií)`,s.errs.length===0,s.errs.join('; '));
  t(`[${kind}] po štarte je prihlásený a vidí navigáciu`,!!s.app().querySelector('nav'),s.app().innerHTML.slice(0,200));
  for(const [h,mark] of ROUTES){
    await s.go(h);const html=s.app().innerHTML;
    const okRender=!html.includes('Nepodarilo sa načítať')&&!s.app().querySelector('.state.err')&&html.includes('nav')&&(!mark||html.includes(mark));
    t(`[${kind}] trasa #${h.length>30?h.slice(0,16)+'…':h} sa vykreslí`,okRender,(html.match(/<h2>Nepodarilo.*?<\/p>/s)?.[0]||html.slice(0,160)).replace(/\s+/g,' '));
    if(kind==='evil'){
      const d=s.app();const bad=[...d.querySelectorAll('*')].filter(e=>e.hasAttribute('onerror')||[...e.attributes].some(a=>/^on/.test(a.name)&&/alert\(/.test(a.value)));
      t(`[evil] trasa #${h.length>30?h.slice(0,16)+'…':h}: žiadny spustiteľný payload (XSS)`,bad.length===0,bad.map(e=>e.outerHTML.slice(0,120)).join(' | '));
    }
  }
  await s.go('home');const nav=s.app().querySelectorAll('nav button').length;t(`[${kind}] navigácia má 5 položiek + chat + zvonček (bez ozubeného kolieska)`,nav===5&&!!s.app().querySelector('.top a[href="#chat"]')&&!!s.app().querySelector('.top a[href="#notif"]')&&!s.app().querySelector('.top a[href="#settings"]'),String(nav));
  await s.go('overview');t(`[${kind}] na Prehľade sa horný pruh (chat/zvonček) neukazuje`,!s.app().querySelector('.top'));
  await s.go('me');t(`[${kind}] na vlastnom profile je menu s Nastaveniami (namiesto tlačidla)`,!!s.app().querySelector('header.profile .menu')&&!s.app().querySelector('a.btn[href="#settings"]'));
  if(kind==='empty'){
    await s.go('feed');t('[empty] feed ukáže prázdny stav s odkazom na aktivitu',/Zatiaľ tu nič nie je/.test(s.app().innerHTML)&&!!s.app().querySelector('a[href="#create"]'));
    await s.go('notif');t('[empty] upozornenia: prázdny stav',/Zatiaľ žiadne upozornenia/.test(s.app().innerHTML));
    await s.go('ch/journey');t('[empty] rodinná cesta: zrozumiteľný stav bez dát',/Cesta sa ešte pripravuje/.test(s.app().innerHTML));
    await s.go('ch/family');t('[empty] výzvy: prázdny stav',/Zatiaľ žiadna výzva/.test(s.app().innerHTML));
    await s.go('overview');t('[empty] dashboard: prázdny stav',/Zatiaľ žiadna aktivita/.test(s.app().innerHTML));
    await s.go('chat/f');t('[empty] chat: prázdny stav',/Zatiaľ žiadne správy/.test(s.app().innerHTML));
    await s.go('u/neexistuje');t('[empty] neplatný profil: zrozumiteľný stav, nie pád',/nenašiel/.test(s.app().innerHTML));
    await s.go('cal/zle/zlý-mesiac/zlý-deň');t('[empty] pokazená adresa kalendára nespadne',!/Nepodarilo sa načítať/.test(s.app().innerHTML));
  }
  if(kind==='evil'){
    await s.go('feed');await s.ev("openStory('"+OT+"')");await s.sleep(40);
    const sv=s.w.document.querySelector('.story');
    t('[evil] storka: prehliadač sa otvorí a obsah je bezpečný (XSS)',!!sv&&![...sv.querySelectorAll('*')].some(e=>[...e.attributes].some(a=>/^on/.test(a.name)&&/alert\(/.test(a.value))||e.hasAttribute('onerror')),sv?.innerHTML.slice(0,300));
    t('[evil] storka: text sa vypíše ako text, nie ako HTML',!sv?.querySelector('.scap img')&&/onerror/.test(sv?.querySelector('.scap')?.textContent||''));
    await s.ev("storyClose()");
  }
  if(kind==='full'){
    // --- storky
    t('Storky: po štarte appka upratala vypršané storky (expired_stories + purge_stories)',s.log.some(l=>l.rpc==='expired_stories')&&s.log.some(l=>l.rpc==='purge_stories'));
    await s.go('feed');const tray=s.app().querySelectorAll('.stories .sitem');
    t('Storky: nad feedom je pás (Ty + člen so storkou)',tray.length===2&&!!s.app().querySelector('.stories .splus'),String(tray.length));
    const ben=s.app().querySelector('.stories .sav[aria-label^="Storka"] .av');
    t('Storky: člen s novou storkou má modrý rámik',!!ben&&ben.classList.contains('sring')&&!ben.classList.contains('seen'));
    t('Storky: modrý rámik je aj pri jeho príspevku vo feede',!!s.app().querySelector('article.post .av.sring'));
    t('Storky: kto storku nemá, rámik nemá (ja)',!s.app().querySelector('.stories .sitem:first-child .av.sring'));
    await s.ev("openStory('"+OT+"')");await s.sleep(40);
    let ov=s.w.document.querySelector('.story');
    t('Storky: ťuknutie otvorí prehliadač na celú obrazovku',!!ov&&ov.getAttribute('role')==='dialog'&&s.w.document.body.classList.contains('story-open'));
    t('Storky: dva pásiky priebehu, text storky sa zobrazí',ov.querySelectorAll('.sbars i').length===2&&/Ideme do hôr/.test(ov.querySelector('.scap')?.textContent||''));
    t('Storky: prvá nevidená storka sa označí ako videná (insert do story_views)',s.log.some(l=>l.table==='story_views'&&l.op==='insert'&&l.args.story_id===1),JSON.stringify(s.log.filter(l=>l.table==='story_views')));
    await s.ev("storyNext()");await s.sleep(40);ov=s.w.document.querySelector('.story');
    t('Storky: ďalšia storka je fotka z podpísanej adresy',ov.querySelector('.smedia img')?.getAttribute('src')==='https://files.test/'+OT+'/33333333-3333-4333-8333-333333333333.jpg');
    t('Storky: aj druhá sa zapíše ako videná',s.log.some(l=>l.table==='story_views'&&l.args.story_id===2));
    await s.ev("storyPrev()");await s.sleep(40);t('Storky: späť ukáže predchádzajúcu storku',/Ideme do hôr/.test(s.w.document.querySelector('.story .scap')?.textContent||''));
    await s.ev("storyViewers()");t('Storky: cudziu storku nemá zmysel ukazovať „kto videl“ (len autor)',!s.w.document.querySelector('.sact [aria-label="Kto videl storku"]'));
    await s.ev("storyClose()");await s.sleep(30);
    t('Storky: zavretie odstráni prehliadač',!s.w.document.querySelector('.story')&&!s.w.document.body.classList.contains('story-open'));
    t('Storky: po zavretí sa feed prekreslí (nová stránka sa načíta)',!!s.app().querySelector('nav'));
    await s.ev("openStory('"+ME+"')");t('Storky: bez vlastnej storky sa vlastný prehliadač neotvorí',!s.w.document.querySelector('.story'));
    // tvorba storky
    await s.go('create/story');
    t('Storka: formulár s výberom súboru, textom, polohou a pozadím',!!s.app().querySelector('#sfile')&&!!s.app().querySelector('#stext')&&s.app().querySelectorAll('input[name=spos]').length===3&&s.app().querySelectorAll('input[name=sbg]').length===6);
    t('Storka: záložka Storka je medzi záložkami Pridať',[...s.app().querySelectorAll('.tabs button')].some(b=>b.textContent==='Storka'&&b.classList.contains('on')));
    s.log.length=0;await s.ev("postStory(document.querySelector('button[onclick^=\"postStory\"]'))");
    t('Storka: prázdna sa neodošle',!s.log.some(l=>l.table==='stories'));
    s.w.document.getElementById('stext').value='Dnes beh!';s.w.document.querySelector('input[name=spos][value=top]').checked=true;s.w.document.querySelector('input[name=sbg][value=g4]').checked=true;
    await s.ev("storyPaint()");
    t('Storka: náhľad ukáže text, polohu a pozadie',s.w.document.getElementById('spv').classList.contains('sbg-g4')&&/Dnes beh!/.test(s.w.document.getElementById('spc').textContent)&&s.w.document.getElementById('spc').classList.contains('p-top')&&!s.w.document.getElementById('spc').hidden);
    s.log.length=0;await s.ev("postStory(document.querySelector('button[onclick^=\"postStory\"]'))");
    const si=s.log.find(l=>l.table==='stories'&&l.op==='insert');
    t('Storka: samotný text sa uloží (druh text, bez súboru, poloha, pozadie)',!!si&&si.args.kind==='text'&&si.args.media===null&&si.args.caption==='Dnes beh!'&&si.args.pos==='top'&&si.args.bg==='g4',JSON.stringify(si));
    t('Storka: klient nepošle čas vypršania ani autora',!!si&&!('expires_at' in si.args)&&!('author' in si.args));
    t('Storka: po zverejnení presmeruje na feed',s.w.location.hash==='#feed');
    // video: platný súbor sa nahrá do bucketu storiek, zlý typ a príliš veľký súbor sa odmietnu
    await s.go('create/story');
    await s.ev("Object.defineProperty(document.getElementById('sfile'),'files',{value:[{type:'video/mp4',size:5e6,name:'a.mp4'}],configurable:true})");
    s.log.length=0;await s.ev("postStory(document.querySelector('button[onclick^=\"postStory\"]'))");
    const sv2=s.log.find(l=>l.table==='stories'&&l.op==='insert');
    t('Storka: video sa uloží (druh video, cesta v priečinku autora, prípona mp4)',!!sv2&&sv2.args.kind==='video'&&new RegExp('^'+ME+'/[0-9a-f-]{36}\\.mp4$').test(sv2.args.media),JSON.stringify(sv2));
    await s.go('create/story');
    await s.ev("Object.defineProperty(document.getElementById('sfile'),'files',{value:[{type:'video/mp4',size:80e6,name:'big.mp4'}],configurable:true})");
    s.log.length=0;await s.ev("postStory(document.querySelector('button[onclick^=\"postStory\"]'))");
    t('Storka: príliš veľké video sa neodošle',!s.log.some(l=>l.table==='stories')&&/30 MB/.test(s.w.document.getElementById('msg').textContent));
    await s.go('create/story');
    await s.ev("Object.defineProperty(document.getElementById('sfile'),'files',{value:[{type:'video/x-msvideo',size:1e6,name:'a.avi'}],configurable:true})");
    s.log.length=0;await s.ev("postStory(document.querySelector('button[onclick^=\"postStory\"]'))");
    t('Storka: nepodporovaný formát videa sa neodošle',!s.log.some(l=>l.table==='stories'));
    await s.go('create/story');
    await s.ev("Object.defineProperty(document.getElementById('sfile'),'files',{value:[{type:'application/pdf',size:1e3,name:'a.pdf'}],configurable:true});storyPick(document.getElementById('sfile'))");
    t('Storka: iný súbor ako fotka či video sa odmietne',/fotku alebo video/i.test(s.w.document.getElementById('msg').textContent)&&!s.w.document.getElementById('spm').firstChild);
    await s.go('home');
  }
  if(kind==='full'){
    // --- akcie
    await s.go('feed');s.log.length=0;
    await s.ev("like(2,document.querySelector('button[onclick=\"like(2,this)\"]'))");t('Like: insert do likes s post_id',s.log.some(l=>l.table==='likes'&&l.op==='insert'&&l.args.post_id===2),JSON.stringify(s.log));
    s.log.length=0;await s.ev("comment(2,Object.assign(document.querySelector('.com input'),{value:'Skvelé!'}))");t('Komentár: insert do comments',s.log.some(l=>l.table==='comments'&&l.op==='insert'&&l.args.body==='Skvelé!'&&l.args.post_id===2));
    // záložka Telo: podzáložky, kompaktné formuláre
    await s.ev("bodyTab='over'");await s.go('body');
    t('Telo: Prehľad ukáže váhu, BMI a miery zoskupené (Trup, Ruky)',/88/.test(s.app().innerHTML)&&/Trup/.test(s.app().innerHTML)&&/Ruky/.test(s.app().innerHTML)&&/Ľ /.test(s.app().innerHTML));
    t('Telo: tri podzáložky Prehľad, Meranie, Jedlo',[...s.app().querySelectorAll('.bodypg .tabs button')].map(b=>b.textContent).join()==='Prehľad,Meranie,Jedlo');
    t('Telo: údaje sú zbalené do jedného riadka, keď už sú vyplnené',!s.app().querySelector('.bodypg details[open]'));
    await s.ev("bodyTab='meas'");await s.go('body');
    t('Telo: Meranie má dátum a váhu hore, obvody zbalené',!!s.app().querySelector('input[name=weight]')&&!!s.app().querySelector('input[name=day]')&&!s.app().querySelector('.bodypg details[open]')&&!!s.app().querySelector('input[name=bicep_l]'));
    s.app().querySelector('input[name=weight]').value='87.5';s.app().querySelector('input[name=waist]').value='90';
    s.log.length=0;await s.ev("saveMeasure({preventDefault(){},target:document.querySelector('form[onsubmit^=saveMeasure]')})");
    const mi=s.log.find(l=>l.table==='measurements'&&l.op==='upsert');
    t('Telo: meranie sa uloží iba s vyplnenými poľami',!!mi&&mi.args.weight===87.5&&mi.args.waist===90&&!('neck' in mi.args)&&mi.args.user_id===ME,JSON.stringify(mi));
    await s.ev("bodyTab='food'");await s.go('body');
    t('Telo: Jedlo má jednoduchý formulár (názov, kcal) a deň s kalóriami',!!s.app().querySelector('input[name=kcal]')&&/700/.test(s.app().innerHTML)&&/Zápisy \(1\)/.test(s.app().innerHTML));
    s.app().querySelector('input[name=kcal]').value='350';s.app().querySelector('input[name=name]').value='Raňajky';
    s.log.length=0;await s.ev("saveFood({preventDefault(){},target:document.querySelector('form[onsubmit^=saveFood]')})");
    const fi=s.log.find(l=>l.table==='food'&&l.op==='insert');
    t('Telo: jedlo sa uloží (názov, kcal, dnešný dátum)',!!fi&&fi.args.kcal==='350'&&fi.args.name==='Raňajky'&&/^\d{4}-\d{2}-\d{2}$/.test(fi.args.day),JSON.stringify(fi));
    await s.ev("bodyTab='over'");
    // formulár aktivity
    await s.go('create/activity');const f=s.app().querySelector('form.act');
    f.querySelector('[name=minutes]').value='30';f.querySelector('[name=km]').value='5';
    s.log.length=0;await s.ev("saveActivity({preventDefault(){},target:document.querySelector('form.act')},0)");
    const ins=s.log.find(l=>l.table==='activities'&&l.op==='insert');
    t('Aktivita: insert s typom, dňom, minútami, km a client_id',!!ins&&ins.args.type==='Gym'||(!!ins&&ins.args.minutes===30),JSON.stringify(ins));
    t('Aktivita: nezapíše pole file ani cudzie polia',!!ins&&!('file' in ins.args)&&typeof ins.args.client_id==='string'&&ins.args.km===0,JSON.stringify(ins?.args));
    t('Aktivita: po uložení presmeruje na feed',s.w.location.hash==='#feed');
    // beh: km sa ukladá
    await s.go('create/activity');const f2=s.app().querySelector('form.act');f2.querySelector('input[value=Running]').checked=true;f2.querySelector('[name=minutes]').value='30';f2.querySelector('[name=km]').value='5';
    s.log.length=0;await s.ev("saveActivity({preventDefault(){},target:document.querySelector('form.act')},0)");
    const r=s.log.find(l=>l.table==='activities'&&l.op==='insert');t('Beh 5 km: km=5 sa odošle',!!r&&r.args.type==='Running'&&r.args.km===5&&r.args.minutes===30,JSON.stringify(r?.args));
    // časovač: beží z uloženého štartu, po Stop predvyplní formulár, zlý obsah v úložisku sa ignoruje
    await s.go('create/timer');s.w.document.querySelector('input[name=ttype][value=Walking]').checked=true;await s.ev("timerStart()");
    const ts=JSON.parse(s.w.localStorage.getItem('kinergy_timer')||'null');t('Časovač: štart uloží typ a čas štartu',!!ts&&ts.type==='Walking'&&Math.abs(ts.start-Date.now())<5000,JSON.stringify(ts));
    s.w.localStorage.setItem('kinergy_timer',JSON.stringify({type:'Walking',start:Date.now()-45*60e3}));await s.go('create/timer');
    t('Časovač: po „zamknutí/zavretí“ ukazuje uplynutý čas (45 min)',/00:4[45]:\d\d/.test(s.w.document.getElementById('tclock')?.textContent||''),s.w.document.getElementById('tclock')?.textContent);
    await s.ev("timerStop()");await s.go('create/activity');const tf=s.app().querySelector('form.act');
    t('Časovač: po Stop je formulár predvyplnený (Chôdza, 45 min, 4500 krokov)',tf.querySelector('input[value=Walking]').checked&&tf.querySelector('[name=minutes]').value==='45'&&tf.querySelector('[name=steps]').value==='4500',tf.querySelector('[name=minutes]').value);
    s.w.localStorage.setItem('kinergy_timer',JSON.stringify({type:'<img src=x onerror=alert(1)>',start:Date.now()}));await s.go('create/timer');
    t('Časovač: podvrhnutý typ v úložisku sa ignoruje',!s.app().querySelector('#tclock')&&!/onerror/.test(s.app().innerHTML.replace(/&lt;/g,'')));
    s.w.localStorage.removeItem('kinergy_timer');s.w.localStorage.removeItem('kinergy_draft');
    // rýchly štart a pauza
    await s.go('home');t('Rýchly štart: štvrté tlačidlo v hornej lište',!!s.app().querySelector('.top .qs-btn')&&s.app().querySelectorAll('.top > a, .top > button').length===4);
    t('Rýchly štart: ponuka obsahuje všetky typy aktivít',s.app().querySelectorAll('#qs button').length===6);
    await s.ev("timerStart('Cycling')");
    t('Rýchly štart: jedno ťuknutie spustí časovač zvoleného typu',JSON.parse(s.w.localStorage.getItem('kinergy_timer')||'null')?.type==='Cycling'&&s.w.location.hash==='#home'||s.w.location.hash==='');
    await s.go('home');t('Rýchly štart: počas behu je v ponuke pauza a Stop, nad navigáciou pruh s pauzou',!!s.app().querySelector('#qs button.pause')&&!!s.app().querySelector('#qs button.stop')&&!!s.app().querySelector('.tbar button'));
    await s.ev("timerToggle()");let ps=JSON.parse(s.w.localStorage.getItem('kinergy_timer'));
    t('Pauza: uloží okamih pozastavenia',ps.pausedAt>0&&ps.paused===0,JSON.stringify(ps));
    s.w.localStorage.setItem('kinergy_timer',JSON.stringify({type:'Walking',start:Date.now()-50*60e3,paused:0,pausedAt:Date.now()-20*60e3}));await s.go('create/timer');
    t('Pauza: počas pauzy čas stojí (50 min − 30 min = 30 min)',/00:30:0\d/.test(s.w.document.getElementById('tclock')?.textContent||''),s.w.document.getElementById('tclock')?.textContent);
    await s.ev("timerToggle()");ps=JSON.parse(s.w.localStorage.getItem('kinergy_timer'));
    t('Pokračovanie: pauza sa pripočíta (~20 min) a pausedAt zmizne',!ps.pausedAt&&Math.abs(ps.paused-20*60e3)<5000,JSON.stringify(ps));
    await s.ev("timerStop()");await s.go('create/activity');
    t('Stop po pauze: minúty bez pauzy (30 min, 3000 krokov)',s.app().querySelector('[name=minutes]').value==='30'&&s.app().querySelector('[name=steps]').value==='3000',s.app().querySelector('[name=minutes]').value);
    s.w.localStorage.setItem('kinergy_timer',JSON.stringify({type:'Gym',start:Date.now()-10*60e3,paused:'x',pausedAt:'y'}));await s.go('create/timer');
    t('Pauza: poškodené hodnoty v úložisku sa ignorujú',/00:(09|10):\d\d/.test(s.w.document.getElementById('tclock')?.textContent||''));
    s.w.localStorage.removeItem('kinergy_timer');s.w.localStorage.removeItem('kinergy_draft');
    // rodinná cesta a body za 30-dňovú výzvu
    await s.go('ch/journey');t('Rodinná cesta: mapa, zastávky a odmeny sa zobrazia',!!s.app().querySelector('svg.jmap')&&/Zmrzlina/.test(s.app().innerHTML)&&/70,4 km z 360/.test(s.app().innerHTML.replace(/&nbsp;|\u00a0/g,' ')),s.app().innerHTML.slice(0,300));
    s.log.length=0;await s.ev("journeyReward(2,Object.assign(document.createElement('input'),{value:'Pizza'}))");
    t('Rodinná cesta: správca upraví odmenu (update len reward)',s.log.some(l=>l.table==='journey_stops'&&l.op==='update'&&l.args.reward==='Pizza'&&Object.keys(l.args).length===1),JSON.stringify(s.log));
    await s.go('overview');t('Prehľad: karta rodinnej cesty',/href="#ch\/journey"/.test(s.app().innerHTML));
    // status bez fotky a zväčšená profilovka
    await s.go('home');t('Status: pole „Čo máš nové?“ je na úvodnej strane',!!s.app().querySelector('#qstatus'));
    s.w.document.getElementById('qstatus').value='Ideme do hory';s.log.length=0;await s.ev("quickStatus(document.getElementById('qstatus'))");
    t('Status: insert príspevku bez fotky',s.log.some(l=>l.table==='posts'&&l.op==='insert'&&l.args.caption==='Ideme do hory'&&l.args.photo===null),JSON.stringify(s.log));
    s.log.length=0;s.w.document.getElementById('qstatus').value='   ';await s.ev("quickStatus(document.getElementById('qstatus'))");t('Status: prázdny text sa neodošle',!s.log.some(l=>l.table==='posts'));
    await s.ev("urls['x/av.jpg']='https://files.test/x/av.jpg';members.find(m=>m.id==='"+OT+"').avatar='x/av.jpg';zoomAvatar('"+OT+"')");await s.sleep(40);
    t('Storky: ťuknutie na profilovku člena so storkou otvorí storku, nie zväčšenú fotku',!!s.w.document.querySelector('.story')&&!s.w.document.querySelector('.zoom'));
    await s.ev("storyClose()");await s.ev("stories=[]");await s.ev("zoomAvatar('"+OT+"')");

    t('Profilovka: zväčšenie otvorí obrázok na celú obrazovku',s.w.document.querySelector('.zoom img')?.getAttribute('src')==='https://files.test/x/av.jpg');
    s.w.document.querySelector('.zoom').click();t('Profilovka: ťuknutím sa zavrie',!s.w.document.querySelector('.zoom'));
    // správa súťaže (správca v Nastaveniach)
    await s.go('settings');t('Admin: sekcia Správa súťaže a zoznam členov s Odstrániť',/Správa súťaže/.test(s.app().innerHTML)&&s.app().querySelectorAll('button[onclick^="adminRemove"]').length===1);
    s.log.length=0;await s.ev("adminPause(true)");t('Admin: pozastavenie volá rpc admin_set_paused(true)',s.log.some(l=>l.rpc==='admin_set_paused'&&l.args.p===true));
    s.log.length=0;await s.ev("adminRemove('"+OT+"')");t('Admin: odstránenie člena volá rpc admin_remove_member',s.log.some(l=>l.rpc==='admin_remove_member'&&l.args.u===OT));
    s.log.length=0;await s.ev("adminReset()");t('Admin: vynulovanie volá rpc admin_reset_points',s.log.some(l=>l.rpc==='admin_reset_points'));
    await s.go('settings');s.w.document.getElementById('cstart').value=iso(-2);s.log.length=0;await s.ev("adminStart()");t('Admin: začiatok počítania volá rpc admin_set_start',s.log.some(l=>l.rpc==='admin_set_start'&&l.args.d===iso(-2)));
    // chyba servera pri aktivite sa zobrazí zrozumiteľne
    const e1=await boot('full',{writeError:q=>q.table==='activities'?{code:'23514',message:'x'}:null});await e1.go('create/activity');e1.app().querySelector('[name=minutes]').value='30';
    await e1.ev("saveActivity({preventDefault(){},target:document.querySelector('form.act')},0)");t('Chyba 23514 pri aktivite: zrozumiteľná hláška (toast chyby)',/Skontroluj hodnoty/.test(e1.w.document.getElementById('msg').textContent)&&e1.w.document.getElementById('msg').className==='err');
    // výzvy
    await s.go('ch/family');s.log.length=0;await s.ev("act('join_challenge',7)");t('Pripojenie k výzve: rpc join_challenge',s.log.some(l=>l.rpc==='join_challenge'&&l.args.c===7));
    await s.go('ch/family');const cf=s.app().querySelector('form[onsubmit^=createChallenge]');cf.querySelector('[name=title]').value='Nová';cf.querySelector('[name=goal]').value='60';cf.querySelector('[name=ends]').value=iso(10);
    s.log.length=0;await s.ev("createChallenge({preventDefault(){},target:document.querySelector('form[onsubmit^=createChallenge]')})");
    const ch=s.log.find(l=>l.table==='challenges'&&l.op==='insert');t('Family Challenge: insert výzvy',!!ch&&ch.args.title==='Nová'&&ch.args.unit==='km',JSON.stringify(ch));
    // chat
    await s.go('chat/f');s.w.document.getElementById('text').value='Ahoj z testu';s.log.length=0;
    await s.ev("send({preventDefault(){},target:document.getElementById('send')})");t('Chat: insert správy',s.log.some(l=>l.table==='messages'&&l.op==='insert'&&l.args.body==='Ahoj z testu'),JSON.stringify(s.log.slice(0,3)));
    s.log.length=0;await s.ev("react(1,'🔥')");t('Chat: reakcia',s.log.some(l=>l.table==='reactions'&&l.op==='insert'&&l.args.emoji==='🔥'));
    // notifikácie
    await s.go('notif');s.log.length=0;await s.ev("readNotes()");t('Upozornenia: označenie ako prečítané (update read_at)',s.log.some(l=>l.table==='notifications'&&l.op==='update'&&l.args.read_at));
    // profil: validácia + uloženie
    await s.go('settings');s.w.document.getElementById('un').value='ZLE MENO';s.log.length=0;await s.ev("saveProfile({disabled:false})");
    t('Profil: neplatné používateľské meno sa nepošle a ukáže hlášku',!s.log.some(l=>l.table==='members')&&/Používateľské meno/.test(s.w.document.getElementById('msg').textContent));
    s.w.document.getElementById('un').value='anna_k';s.w.document.getElementById('nm').value='Anna K';await s.ev("saveProfile({disabled:false})");
    const up=s.log.find(l=>l.table==='members'&&l.op==='update');t('Profil: update members s menom a username',!!up&&up.args.name==='Anna K'&&up.args.username==='anna_k',JSON.stringify(up));
    t('Nastavenia: admin vidí tvorbu pozvánok, inštalácia a odhlásenie sú prítomné',/Vytvoriť pozvánku/.test(s.app().innerHTML)&&/Odhlásiť sa/.test(s.app().innerHTML)&&/Inštalácia|Pridať na plochu|nainštalovaná/.test(s.app().innerHTML));
    // realtime sa zapína presne raz
    t('Realtime sa pripojí po štarte (listen sa vola raz)',s.ev('listening')===true);
    // dashboard ukazuje dáta
    await s.go('overview');t('Dashboard: výzva, poradie a posledné dianie z dát',/Family World Tour/.test(s.app().innerHTML)&&/Ben/.test(s.app().innerHTML)&&/Anna/.test(s.app().innerHTML));
    await s.go('board');t('Leaderboard: poradie a vysvetlenie bodov',/1\. miesto/.test(s.app().innerHTML)&&/Ako sa počítajú body/.test(s.app().innerHTML));
    // offline
    s.w.dispatchEvent(new s.w.Event('offline'));Object.defineProperty(s.w.navigator,'onLine',{value:false,configurable:true});s.w.dispatchEvent(new s.w.Event('offline'));
    t('Offline: zobrazí sa pruh a chyby sú v slovenčine',!s.w.document.getElementById('net').hidden&&/Chýba pripojenie/.test(s.ev("human(new Error('Failed to fetch'))")));
    Object.defineProperty(s.w.navigator,'onLine',{value:true,configurable:true});s.w.dispatchEvent(new s.w.Event('online'));t('Online: pruh zmizne',s.w.document.getElementById('net').hidden===true);
    // chyba backendu pri načítaní -> chybový stav s tlačidlom
    const e2=await boot('full',{rpcError:n=>n==='leaderboard'?{message:'boom'}:null});await e2.go('board');
    t('Chyba pri načítaní stránky: chybový stav s tlačidlom "Skúsiť znova" a navigáciou',!!e2.app().querySelector('.state.err button')&&!!e2.app().querySelector('nav'),e2.app().innerHTML.slice(0,150));
  }
}
// --- prihlásenie
{const s=await boot('empty',{signedOut:true});
 t('Odhlásený: zobrazí sa prihlasovací formulár',!!s.app().querySelector('form#f input[type=password]')&&!s.app().querySelector('nav'));
 s.app().querySelector('[name=email]').value='a@b.sk';s.app().querySelector('[name=password]').value='heslo1234';
 await s.ev("document.getElementById('f').onsubmit({preventDefault(){},target:document.getElementById('f')})");await s.sleep(30);
 t('Prihlásenie: volá signInWithPassword s e-mailom',s.log.some(l=>l.login==='a@b.sk'));
 t('Prihlásenie: po úspechu sa načíta appka a zapne realtime (bez pádu TypeError)',s.errs.length===0&&s.ev('listening')===true&&!!s.app().querySelector('nav'),s.errs.join(';'));
 const b=await boot('empty',{signedOut:true,badLogin:true});b.app().querySelector('[name=email]').value='a@b.sk';b.app().querySelector('[name=password]').value='zleheslo1';
 await b.ev("document.getElementById('f').onsubmit({preventDefault(){},target:document.getElementById('f')})");await b.sleep(30);
 t('Zlé heslo: zrozumiteľná slovenská hláška, formulár ostane',/Nesprávny e-mail alebo heslo/.test(b.w.document.getElementById('msg').textContent)&&!!b.app().querySelector('form#f'));
 const j=await boot('empty',{signedOut:true});await j.ev('auth(true)');t('Registrácia: formulár s pozvánkou, menom a používateľským menom',['invite','name','username','email','password'].every(n=>j.app().querySelector(`[name=${n}]`)));
}
t('Žiadne nezachytené odmietnuté promisy počas testu',rejections.length===0,[...new Set(rejections)].slice(0,5).join(' | '));
console.log(out.join('\n'));console.log(`\nUI smoke: ${pass} PASS / ${fail} FAIL`);process.exit(fail?1:0);

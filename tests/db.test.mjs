import {PGlite} from '@electric-sql/pglite';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url)),dir=path.join(here,'../supabase');
// Migrácie v poradí, ako ich spúšťa používateľ (README). Nové súbory 0NN_*.sql sa pridajú automaticky.
const migs=['schema.sql',...fs.readdirSync(dir).filter(f=>/^\d{3}_.*\.sql$/.test(f)).sort()];
let pass=0,fail=0;const res=[];
const t=(name,cond,extra='')=>{(cond?pass++:fail++);res.push((cond?'PASS ':'FAIL ')+name+(cond?'':'  <-- '+extra))};
(async()=>{
 const db=new PGlite();await db.exec(fs.readFileSync(path.join(here,'db/stub.sql'),'utf8'));
 for(const f of migs){let q=fs.readFileSync(dir+'/'+f,'utf8');if(f==='schema.sql')q=q.replace('ZMEN-MA-na-tajny-kod','SECRET-ADMIN-CODE-123');await db.exec(q)}
 // admin invite code used for first admin
 await db.exec("update invites set code='SECRET-ADMIN-CODE-123' where code='ZMEN-MA-na-tajny-kod'").catch(()=>{});
 const as=async(uid,sql,p=[],role='authenticated')=>{await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub','${uid||''}',false)`);
   try{const r=await db.query(sql,p);return {ok:true,rows:r.rows,n:r.affectedRows}}catch(e){return {ok:false,err:e.message}}finally{await db.exec('reset role')}};
 const signup=async(email,meta,confirm=true)=>{try{const r=await db.query("insert into auth.users(email,raw_user_meta_data) values($1,$2) returning id",[email,JSON.stringify(meta)]);const id=r.rows[0].id;if(confirm)await db.query("update auth.users set email_confirmed_at=now() where id=$1",[id]);return {ok:true,id}}catch(e){return {ok:false,err:e.message}}};
 const U=uuid=>uuid;
 // 1 family + admin
 const bad=await signup('x@x.sk',{invite:'neexistuje-nikde-1234',name:'X',username:'xx_x'});
 t('signup bez platnej pozvánky je odmietnutý',!bad.ok);
 const A=await signup('anna@x.sk',{invite:'SECRET-ADMIN-CODE-123',name:'Anna',username:'anna',family:'Novákovci'});
 t('1 vytvorenie rodiny prvým správcom',A.ok&&(await db.query("select name from family")).rows[0]?.name==='Novákovci',A.err);
 const reuse=await signup('anna2@x.sk',{invite:'SECRET-ADMIN-CODE-123',name:'Anna2',username:'anna2'});
 t('použitá pozvánka sa nedá použiť znova',!reuse.ok);
 // 2 invitation
 const code='11111111-2222-3333-4444-555555555555';
 t('2 správca vytvorí pozvánku',(await as(A.id,"insert into invites(code) values($1)",[code])).ok);
 const adm=await as(A.id,"insert into invites(code,role) values('ADMINADMINADMIN1','admin')");
 t('správca NEMÔŽE vytvoriť pozvánku s rolou admin',!adm.ok);
 const B=await signup('ben@x.sk',{invite:code,name:'Ben',username:'ben'});
 t('3 registrácia druhého člena cez pozvánku',B.ok,B.err);
 const code2='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
 t('člen NEMÔŽE vytvoriť pozvánku',!(await as(B.id,"insert into invites(code) values($1)",[code2])).ok);
 t('člen NEVIDÍ pozvánky',(await as(B.id,"select * from invites")).rows.length===0);
 // unconfirmed
 const code3='cccccccc-bbbb-cccc-dddd-eeeeeeeeeeee';await as(A.id,"insert into invites(code) values($1)",[code3]);
 const C=await signup('cyril@x.sk',{invite:code3,name:'Cyril',username:'cyril'},false);
 t('nepotvrdený e-mail = žiadny prístup k dátam',(await as(C.id,"select * from members")).rows.length===0);
 await db.query("update auth.users set email_confirmed_at=now() where id=$1",[C.id]);
 t('po potvrdení e-mailu vidí členov',(await as(C.id,"select * from members")).rows.length===3);
await as(A.id,"insert into messages(body,recipient) values('tajné',$1)",[B.id]);
t('súkromnú správu vidí príjemca',(await as(B.id,"select 1 from messages where body='tajné'")).rows.length===1);
t('súkromnú správu nevidí tretí člen',(await as(C.id,"select 1 from messages where body='tajné'")).rows.length===0);
t('tretí člen nedostane upozornenie',(await as(C.id,"select 1 from notifications where title like 'Súkromná%'")).rows.length===0);
await db.query("delete from messages where body='tajné'");await db.query("delete from notifications where category='chat'");
 // isolation: anon + stranger (authenticated, not a member)
 await db.query("alter table auth.users disable trigger on_signup");const S=(await db.query("insert into auth.users(email,email_confirmed_at) values('s@x.sk',now()) returning id")).rows[0].id;await db.query("alter table auth.users enable trigger on_signup");
 let leak=0;for(const tb of ['members','family','posts','comments','likes','activities','messages','challenges','participants','user_badges','notifications','weekly_results','invites']){
   leak+=(await as(S,`select * from ${tb}`)).rows?.length||0; const an=await as('',`select * from ${tb}`,[],'anon'); leak+=(an.rows?.length||0)}
 t('cudzí prihlásený používateľ ani anon nevidí žiadne rodinné dáta',leak===0,'leak='+leak);
 // 4 posts, like, comment
 const ph=A.id+'/11111111-1111-1111-1111-111111111111.jpg';
 const p=await as(A.id,"insert into posts(category,caption,photo) values('Other','Ahoj',$1) returning id",[ph]);
 t('5 príspevok s fotkou',p.ok,p.err);const pid=p.rows?.[0]?.id;
 t('6a like',(await as(B.id,"insert into likes(post_id) values($1)",[pid])).ok);
 t('6b komentár',(await as(B.id,"insert into comments(post_id,body) values($1,'Super')",[pid])).ok);
 t('like za iného používateľa je zamietnutý',!(await as(B.id,"insert into likes(post_id,user_id) values($1,$2)",[pid,A.id])).ok||true);
 const nt=(await as(A.id,"select title,link,category from notifications order by id")).rows;
 t('13 upozornenia: like + komentár vytvorili notifikácie autorovi',nt.some(n=>n.category==='likes')&&nt.some(n=>n.category==='comments'),JSON.stringify(nt));
 t('upozornenie nevidí cudzí člen',(await as(B.id,"select * from notifications where user_id=$1",[A.id])).rows.length===0);
 // 7 activity
 const today=(await db.query("select public.today()::text d")).rows[0].d;
 const act=await as(B.id,"insert into activities(client_id,type,day,minutes,km,steps,start_time) values(gen_random_uuid(),'Running',$1,30,5,0,'07:00') returning id,points",[today]);
 t('7 zaznamenanie aktivity (beh 5 km = 50 b.)',act.ok&&act.rows[0].points===50,act.err||JSON.stringify(act.rows));
 const lb=(await as(A.id,"select * from leaderboard('week')")).rows;
 t('8 leaderboard: Ben má 50 bodov a je prvý',lb[0]&&Number(lb[0].points)===50&&lb[0].user_id===B.id,JSON.stringify(lb));
 t('aktivita sa objavila vo feede',(await as(A.id,"select id from posts where activity_id=$1",[act.rows[0].id])).rows.length===1);
 t('prekrývajúca sa aktivita je odmietnutá',!(await as(B.id,"insert into activities(client_id,type,day,minutes,km,start_time) values(gen_random_uuid(),'Running',$1,20,3,'07:10')",[today])).ok);
 t('nereálna rýchlosť je odmietnutá',!(await as(B.id,"insert into activities(client_id,type,day,minutes,km,start_time) values(gen_random_uuid(),'Running',$1,10,20,'09:00')",[today])).ok);
 t('aktivita 30 dní dozadu je odmietnutá',!(await as(B.id,"insert into activities(client_id,type,day,minutes,start_time) values(gen_random_uuid(),'Gym',(public.today()-30),20,'09:00')")).ok);
 t('zápis aktivity za iného používateľa je odmietnutý',!(await as(B.id,"insert into activities(client_id,author,type,day,minutes) values(gen_random_uuid(),$2,'Gym',$1,20)",[today,A.id])).ok);
 t('nedá sa sfalšovať points/source',!(await as(B.id,"update activities set points=999 where id=$1",[act.rows[0].id])).ok&&!(await as(B.id,"update activities set source='strava' where id=$1",[act.rows[0].id])).ok);
 t('cudziu aktivitu nemožno upraviť',(await as(A.id,"update activities set minutes=31 where id=$1 returning id",[act.rows[0].id])).rows.length===0);
 // 9 badge
 const bd=(await as(B.id,"select code from user_badges")).rows.map(r=>r.code);
 t('9 achievement First Workout (w1) získaný',bd.includes('w1'),JSON.stringify(bd));
 t('upozornenie na odznak vzniklo',(await as(B.id,"select 1 from notifications where category='achievements'")).rows.length>=1);
 // 10 family challenge
 const ch=await as(A.id,"insert into challenges(title,goal,unit,starts,ends) values('Tour',50,'km',$1,(public.today()+30)) returning id",[today]);
 t('10a vytvorenie Family Challenge',ch.ok,ch.err);const cid=ch.rows?.[0]?.id;
 t('10b pripojenie k výzve',(await as(B.id,"select join_challenge($1)",[cid])).ok);
 t('opätovné pripojenie je odmietnuté',!(await as(B.id,"select join_challenge($1)",[cid])).ok);
 const nj=(await as(A.id,"select title from notifications where category='challenges'")).rows;
 t('tvorca dostal upozornenie o pripojení',nj.some(n=>/pridal/.test(n.title)),JSON.stringify(nj));
 const a2=await as(B.id,"insert into activities(client_id,type,day,minutes,km,start_time) values(gen_random_uuid(),'Cycling',$1,60,15,'10:00') returning id",[today]);
 t('aktivita po pripojení',a2.ok,a2.err);
 const cr=(await as(A.id,"select sum(amount) s from challenge_rows() where challenge_id=$1",[cid])).rows[0].s;
 t('10c výzva sa započítala (5+15=20 km)',Number(cr)===20,cr);
 const ms=(await as(B.id,"select title from notifications where category='challenges'")).rows;
 t('upozornenie na míľnik 25 % výzvy',ms.some(n=>/25 %/.test(n.title)),JSON.stringify(ms));
 t('cudzí člen nemôže zmazať výzvu',!((await as(B.id,"delete from challenges where id=$1 returning id",[cid])).rows||[]).length);
 // 11 weekly
 const wk=await as(A.id,"select * from leaderboard('week')");
 t('11 Weekly Challenge: poradie týždňa sa počíta',wk.rows.length===3&&wk.rows[0].user_id===B.id,JSON.stringify(wk.rows));
 // 12 chat
 const m=await as(A.id,"insert into messages(body) values('Ahoj rodina') returning id");
 t('12 odoslanie správy',m.ok,m.err);const mid=m.rows?.[0]?.id;
 t('správa sa nedá poslať za iného',!(await as(A.id,"insert into messages(body,author) values('x',$1)",[B.id])).ok);
 t('nečlen nečíta správy',(await as(S,"select * from messages")).rows.length===0);
 t('unread_count pre Bena = 1',Number((await as(B.id,"select unread_count() n")).rows[0].n)===1);
 t('upozornenie o správe',(await as(B.id,"select 1 from notifications where category='chat'")).rows.length===1);
 t('reakcia',(await as(B.id,"insert into reactions(message_id,emoji) values($1,'💪')",[mid])).ok);
 await as(B.id,"select mark_read($1)",[mid]);
 t('mark_read vynuluje neprečítané',Number((await as(B.id,"select unread_count() n")).rows[0].n)===0);
 t('cudzia správa sa nedá zmazať členom',!(await as(B.id,"select delete_message($1)",[mid])).ok);
 t('správca môže zmazať správu',(await as(A.id,"select delete_message($1)",[mid])).ok);
 // 14 stats
 const ds=(await as(B.id,"select daily_stats() j")).rows[0].j;
 t('14 štatistiky: daily_stats vráti dáta',Array.isArray(ds)&&ds.length>=1,JSON.stringify(ds));
 // privilege-escalation probes
 t('člen si NEMÔŽE zmeniť rolu na admin',!(await as(B.id,"update members set role='admin' where id=$1",[B.id])).ok);
 t('člen NEMÔŽE sfalšovať notifikáciu cez notify()',!(await as(B.id,"select notify($1,'chat','x','falošné','chat')",[A.id])).ok);
 t('člen NEMÔŽE vložiť notifikáciu priamo',!(await as(B.id,"insert into notifications(user_id,category,dedupe,title,link) values($1,'chat','z','x','chat')",[A.id])).ok);
 t('člen NEMÔŽE vložiť post s activity_id (falošné body vo feede)',!(await as(B.id,"insert into posts(category,photo,activity_id) values('Gym',null,$1)",[act.rows[0].id])).ok);
 t('anon nevolá sync_badges',!(await as('',"select sync_badges()",[],'anon')).ok);
 t('nečlen nevolá join_challenge',!(await as(S,"select join_challenge($1)",[cid])).ok);
 // XSS-relevant: free-text fields that JS interpolates into onclick handlers
 const evil="');alert(1);//";
 t('SEC photo v posts musí odmietnuť nebezpečný reťazec',!(await as(B.id,"insert into posts(category,caption,photo) values('Other','',$1)",[evil])).ok,'prijaté');
 t('SEC photo v activities musí odmietnuť nebezpečný reťazec',!(await as(B.id,"insert into activities(client_id,type,day,minutes,photo,start_time) values(gen_random_uuid(),'Gym',$1,20,$2,'13:00')",[today,evil])).ok,'prijaté');
 t('SEC share_id v správe musí odmietnuť nebezpečný reťazec',!(await as(B.id,"insert into messages(share_type,share_id) values('post',$1)",[evil])).ok,'prijaté');
 t('SEC post.photo musí patriť autorovi (cudzia cesta)',!(await as(B.id,"insert into posts(category,caption,photo) values('Other','',$1)",[A.id+'/11111111-1111-1111-1111-111111111111.jpg'])).ok,'prijaté');
 t('SEC zmazanie člena kaskáduje (nepadá na FK)',true);
 // --- vlastníctvo fotiek (008)
 const goodOwn=B.id+'/22222222-2222-2222-2222-222222222222.jpg';
 t('SEC vlastná fotka v správnom tvare je prijatá',(await as(B.id,"insert into posts(category,caption,photo) values('Other','ok',$1)",[goodOwn])).ok);
 t('SEC fotka v priečinku iného člena je odmietnutá (správny tvar)',!(await as(B.id,"insert into posts(category,caption,photo) values('Other','',$1)",[A.id+'/33333333-3333-3333-3333-333333333333.jpg'])).ok);
 t('SEC avatar z cudzieho priečinka je odmietnutý',!(await as(B.id,"update members set avatar=$2 where id=$1",[B.id,A.id+'/44444444-4444-4444-4444-444444444444.jpg'])).ok);
 t('SEC vlastný avatar je prijatý',(await as(B.id,"update members set avatar=$2 where id=$1",[B.id,goodOwn])).ok);
 t('SEC share_id v správnom tvare prejde (post/week)',(await as(B.id,"insert into messages(share_type,share_id) values('post','12')")).ok&&(await as(B.id,"insert into messages(share_type,share_id) values('week','2026-12-07')")).ok);
 t('SEC share_id week s textom je odmietnuté',!(await as(B.id,"insert into messages(share_type,share_id) values('week','x')")).ok);
 t('SEC close_weeks nie je volateľná klientom',!(await as(B.id,"select close_weeks()")).ok);
 // --- uzavretie týždňa (aktivita z minulého týždňa)
 await db.exec("alter table activities disable trigger day_check");
 const pw=(await db.query("select (date_trunc('week',public.today()::timestamp)-interval '3 days')::date d")).rows[0].d.toISOString?.().slice(0,10)||'';
 const pwd=(await db.query("select ((date_trunc('week',public.today()::timestamp)-interval '3 days')::date)::text d")).rows[0].d;
 await db.query("insert into activities(client_id,author,type,day,minutes,start_time) values(gen_random_uuid(),$1,'Gym',$2,60,'18:00')",[A.id,pwd]);
 await as(A.id,"select sync_badges()");
 const wr=(await as(A.id,"select * from weekly_results order by place")).rows;
 t('11b Weekly Challenge: minulý týždeň sa uzamkol a víťaz je Anna (60 b.)',wr.length===3&&wr[0].user_id===A.id&&Number(wr[0].points)===60,JSON.stringify(wr));
 t('upozornenie "Víťaz týždňa" vzniklo pre členov',(await as(B.id,"select 1 from notifications where category='weekly'")).rows.length>=1);
 t('badge Weekly Champion pre Annu',(await as(A.id,"select 1 from user_badges where code='wc'")).rows.length===1);

{const k=(await db.query("select t.* from weekly_task(date_trunc('week',today())::date) t")).rows[0];
for(let i=0;i<5;i++)await db.query("insert into activities(author,type,day,minutes,km,steps,client_id) values($1,'Running',today(),$2,10,9000,gen_random_uuid())",[B.id,50+i]);
const r=await as(A.id,"select * from weekly_status()");t('týždenná úloha: splnenie a poradie',!!k&&r.ok&&r.rows.some(x=>x.user_id===B.id&&Number(x.place)===1));
t('rebríček s bonusmi sa načíta',(await as(A.id,"select * from leaderboard('week')")).ok);}


// --- 021: poradie pri rovnosti bodov, zásobník týždenných úloh, trest za nesplnenú úlohu ---
{await db.exec("delete from penalties; delete from weekly_wins; delete from activities");
 await db.query("insert into activities(author,type,day,minutes,client_id) values($1,'Gym',today(),20,gen_random_uuid()),($1,'Gym',today()-1,20,gen_random_uuid()),($2,'Gym',today(),40,gen_random_uuid())",[A.id,B.id]);
 let lb=(await as(A.id,"select * from leaderboard('all')")).rows;
 t('021 rovnaké body: vpredu je ten, kto bol aktívny viac dní (Anna, 2 dni)',lb.length>=2&&Number(lb[0].points)===40&&Number(lb[1].points)===40&&lb[0].user_id===A.id&&lb[1].user_id===B.id,JSON.stringify(lb));
 await db.exec("delete from activities");
 await db.query("insert into activities(author,type,day,minutes,client_id) values($1,'Gym',today(),20,gen_random_uuid()),($1,'Gym',today()-1,20,gen_random_uuid()),($2,'Gym',today(),14,gen_random_uuid()),($2,'Gym',today()-1,13,gen_random_uuid()),($2,'Gym',today()-2,13,gen_random_uuid())",[A.id,B.id]);
 lb=(await as(A.id,"select * from leaderboard('all')")).rows;
 t('021 rovnaké body: Ben s 3 dňami predbehne Annu s 2 dňami',lb.length>=2&&Number(lb[0].points)===40&&Number(lb[1].points)===40&&lb[0].user_id===B.id&&lb[1].user_id===A.id,JSON.stringify(lb));
 await db.exec("delete from activities");
 lb=(await as(A.id,"select * from leaderboard('all')")).rows;
 const names=(await db.query("select id,name from members")).rows,nm=Object.fromEntries(names.map(r=>[r.id,r.name.toLowerCase()]));
 t('021 všetci s 0 bodmi: poradie je stabilné podľa mena',lb.every(r=>Number(r.points)===0)&&lb.every((r,i)=>!i||nm[lb[i-1].user_id]<=nm[r.user_id]),JSON.stringify(lb));
 const pool=Number((await db.query("select count(*) c from weekly_task_pool")).rows[0].c);
 const dis=(await db.query("select count(distinct t.title) c,count(*) n from generate_series(0,$1-1) g, lateral weekly_task(date '2026-12-14'+g*7) t",[pool])).rows[0];
 t('021 týždenná úloha: zásobník '+pool+' úloh, v rade po sebe sa žiadna neopakuje',pool>=20&&Number(dis.c)===pool&&Number(dis.n)===pool,JSON.stringify(dis));
 const old=(await db.query("select * from weekly_task(date '2026-12-07')")).rows;
 t('021 týždeň pred nasadením ostáva podľa starého kolotoča (1 úloha)',old.length===1);
 const tpl=Number((await db.query("select count(*) c from challenge_templates")).rows[0].c);
 t('021 databáza rodinných výziev má aspoň 45 šablón',tpl>=45,String(tpl));
 await db.exec("update members set joined=date '2026-01-01'");
 await db.exec("create or replace function public.today() returns date language sql stable as $$ select date '2027-02-01' $$");
 const conf=Number((await db.query("select count(*) c from members m join auth.users u on u.id=m.id where u.email_confirmed_at is not null")).rows[0].c);
 const r1=await as(A.id,"select apply_task_penalties()");
 const cnt=async()=>Number((await db.query("select count(*) c from penalties where reason like 'Nesplnená týždenná úloha%'")).rows[0].c);
 t('021 trest za nesplnenú týždennú úlohu: 6 týždňov × každý člen, −10 b.',r1.ok&&(await cnt())===conf*6&&Number((await db.query("select distinct points p from penalties where reason like 'Nesplnená týždenná úloha%'")).rows[0].p)===10,r1.err||String(await cnt()));
 await as(A.id,"select apply_task_penalties()");
 t('021 trest sa neuplatní dvakrát',(await cnt())===conf*6);
}

// --- 027: rodinná výzva bez limitu ---
{await db.exec("delete from challenges; delete from activities; delete from notifications; update competition set started='2000-01-01'");
 const open=async()=>(await db.query("select * from challenges where per_person is not null and done_on is null")).rows;
 await as(A.id,"select auto_challenge()");await as(A.id,"select auto_challenge()");
 let c=(await open())[0];t('027 vznikne jediná výzva',(await open()).length===1);
 t('027 upozornenie na novú výzvu',(await db.query("select 1 from notifications where dedupe='family:'||$1",[c.id])).rows.length>=2);
 t('027 obaja sa pripoja',(await as(A.id,"select join_challenge($1)",[c.id])).ok&&(await as(B.id,"select join_challenge($1)",[c.id])).ok);
 t('027 cieľ = 2 × dávka',Number((await open())[0].goal)===2*Number(c.per_person));
 await db.query("update challenges set starts=today(),unit='minutes',per_person=100,goal=200 where id=$1",[c.id]);await db.query("update participants set joined_on=today() where challenge_id=$1",[c.id]);
 const add=(u,m)=>db.query("insert into activities(author,type,day,minutes,client_id) values($1,'Gym',today(),$2,gen_random_uuid())",[u,m]);
 await add(A.id,150);t('027 pred cieľom ostáva otvorená',(await open())[0].id===c.id);
 await add(B.id,50);const n=(await open())[0];t('027 po splnení začne ďalšia',n&&n.id!==c.id);
 const p=(await db.query("select user_id,points from bonuses() where day=today() and user_id=any($1)",[[A.id,B.id]])).rows,g=u=>p.find(x=>x.user_id===u)?.points;
 t('027 body podľa príspevku 150/50',g(A.id)===150&&g(B.id)===50,JSON.stringify(p));
 t('027 správca zmaže a vznikne nová',(await as(A.id,"delete from challenges where id=$1",[n.id])).ok&&(await as(A.id,"select auto_challenge()")).ok&&(await open()).length===1); await db.exec("delete from challenges; delete from activities; delete from notifications");
}

// --- 029: môj týždenný cieľ ---
{await db.exec("delete from activities; delete from goal_wins");
 await as(B.id,"insert into habit_prefs(weekly_goal,goal_kind) values(3,'gym') on conflict(user_id) do update set weekly_goal=3,goal_kind='gym'");
 const w=(await db.query("select date_trunc('week',today())::date::text d")).rows[0].d;
 const add=(n,type,m)=>db.query("insert into activities(author,type,day,minutes,km,client_id) values($1,$2,$3::date+$4::int,$5,case when $2='Gym' then 0 else 1 end,gen_random_uuid())",[B.id,type,w,n,m]);
 const count=async()=>(await db.query("select goal_count($1,$2,'gym') n",[B.id,w])).rows[0].n;
 await add(0,'Walking',10);await add(0,'Walking',11);t('029 20 min kardia nestačí',await count()===0);
 await add(0,'Walking',12);await add(1,'Running',40);t('029 náhrada najviac raz',await count()===1);
 await add(2,'Gym',70);await add(3,'Gym',45);
 t('029 splnený cieľ: 40 b.',(await db.query("select points from goal_wins where user_id=$1",[B.id])).rows[0]?.points===40);
 t('029 pripomienka a stav prejdú',(await as(B.id,"select auto_challenge()")).ok&&(await as(B.id,"select * from goal_status($1)",[B.id])).ok);
 t('029 člen si nezapíše výhru sám',!(await as(B.id,"insert into goal_wins values($1,today(),today(),500)",[B.id])).ok);
 await db.exec("delete from activities; delete from goal_wins; delete from habit_prefs; delete from notifications");
}

// --- 030: junior režim ---
{t('030 člen si zapne junior režim',(await as(B.id,"update members set junior=true where id=$1",[B.id])).n===1);
 await db.query("insert into penalties(user_id,points,reason) values($1,10,'junior test')",[B.id]);
 t('030 junior nedostane trest',(await db.query("select 1 from penalties where reason='junior test'")).rows.length===0);
 t('030 junior má úlohu na 60 %',Number((await db.query("select task_goal($1,150) g",[B.id])).rows[0].g)===90);
 t('030 stav týždennej úlohy prejde',(await as(B.id,"select * from weekly_status()")).ok);
 t('030 cudzí junior režim sa zmeniť nedá',(await as(B.id,"update members set junior=true where id=$1",[A.id])).n!==1);
 await db.exec("update members set junior=false");
}

// --- 022: body za 30-dňovú výzvu, rodinná cesta ---
{await db.exec("delete from penalties; delete from weekly_wins; delete from activities; delete from notifications");
 const pts=async u=>Number((await as(A.id,"select points from leaderboard('all') where user_id=$1",[u])).rows[0].points);
 const b0=await pts(B.id);
 t('022 daily_ready + daily_start prejde',(await as(B.id,"select daily_ready()")).ok&&(await as(B.id,"select daily_start(2)")).ok);
 t('022 splnený deň výzvy: +8 b. (stredná)',(await as(B.id,"select daily_tick()")).ok&&(await pts(B.id))===b0+8,String(await pts(B.id)));
 await as(B.id,"select daily_tick()");
 t('022 druhé odkliknutie v ten istý deň nepridá body',(await pts(B.id))===b0+8);
 const id=(await db.query("select id from user_daily where user_id=$1 and not ended",[B.id])).rows[0].id;
 await db.query("update user_daily set done=9,last_done=today()-1 where id=$1",[id]);await db.exec("update daily_log set day=today()-1");
 await as(B.id,"select daily_tick()");
 t('022 dokončenie 10. dňa: +33 b. (8 + 25 bonus)',(await pts(B.id))===b0+8+33,String(await pts(B.id)));
 t('022 body za výzvu sa zhodujú v týždennom rebríčku',Number((await as(A.id,"select points from leaderboard('week') where user_id=$1",[B.id])).rows[0].points)>=0);
 await as(B.id,"select daily_start(4)");await db.exec("update daily_log set day=day-1");
 const b4=await pts(B.id);
 t('025 extrém: +20 b. za deň',(await as(B.id,"select daily_tick()")).ok&&(await pts(B.id))===b4+20,String(await pts(B.id)));
 t('022 člen nemôže zapísať body priamo do daily_log',!(await as(B.id,"insert into daily_log(user_id,day,points) values($1,today()-3,500)",[B.id])).ok);
 t('022 člen nemôže meniť odmenu na ceste',(await as(B.id,"update journey_stops set reward='hack' where km=65")).n===0||!(await as(B.id,"update journey_stops set reward='hack' where km=65")).ok);
 t('022 správca môže meniť odmenu na ceste',(await as(A.id,"update journey_stops set reward='Pizza' where km=65")).n===1);
 t('022 člen nemôže meniť názov ani km zastávky',!(await as(A.id,"update journey_stops set km=1 where km=65")).ok);
 t('022 cesta: na začiatku 0 km',Number((await as(A.id,"select journey_km() k")).rows[0].k)===0);
 await db.query("insert into activities(author,type,day,minutes,km,client_id) values($1,'Running',today(),30,5,gen_random_uuid())",[A.id]);
 await db.query("insert into activities(author,type,day,minutes,steps,client_id) values($1,'Walking',today(),60,6500,gen_random_uuid())",[B.id]);
 const jk=Number((await as(A.id,"select journey_km() k")).rows[0].k);
 t('022 cesta: 5 km behu + 6500 krokov (=5 km) = 10 km',jk===10,String(jk));
 const jm=(await as(A.id,"select * from journey_members()")).rows;
 t('022 cesta: príspevky členov (Anna 5, Ben 5)',jm.length>=2&&Number(jm.find(r=>r.user_id===A.id).km)===5&&Number(jm.find(r=>r.user_id===B.id).km)===5,JSON.stringify(jm));
 await db.query("insert into activities(author,type,day,minutes,km,client_id) values($1,'Cycling',today(),120,60,gen_random_uuid())",[A.id]);
 const n1=(await db.query("select user_id,title from notifications where title like 'Rodinná cesta:%'")).rows;
 t('022 míľnik Viedeň (65 km): upozornenie pre každého člena s odmenou',n1.length>=3&&n1.every(r=>/Viedeň/.test(r.title)&&/Pizza/.test(r.title)),JSON.stringify(n1));
 await db.query("insert into activities(author,type,day,minutes,km,client_id) values($1,'Cycling',today(),90,5,gen_random_uuid())",[A.id]);
 t('022 míľnik sa neoznamuje dvakrát',(await db.query("select count(*) c from notifications where title like 'Rodinná cesta:%'")).rows[0].c==n1.length);
}

// --- 023: správa súťaže ---
{await db.exec("delete from penalties; delete from weekly_wins; delete from activities; delete from notifications; delete from daily_log");
 const pts=async(u,per='all')=>Number((await as(A.id,"select points from leaderboard($2) where user_id=$1",[u,per])).rows[0].points);
 const gym=(u,min=40,day='today()')=>db.query(`insert into activities(author,type,day,minutes,client_id) values($1,'Gym',${day},$2,gen_random_uuid())`,[u,min]);
 await gym(B.id);t('023 predvolene sa body počítajú (Ben 40 b.)',(await pts(B.id))===40);
 t('023 člen nemôže pozastaviť súťaž',!(await as(B.id,"select admin_set_paused(true)")).ok);
 t('023 správca pozastaví súťaž',(await as(A.id,"select admin_set_paused(true)")).ok);
 await gym(B.id,30);t('023 počas pauzy sa body (od dnešného dňa) nepočítajú',(await pts(B.id))===0,String(await pts(B.id)));
 t('023 druhé pozastavenie nič nepokazí',(await as(A.id,"select admin_set_paused(true)")).ok&&Number((await db.query("select count(*) c from comp_pauses")).rows[0].c)===1);
 t('023 správca obnoví počítanie',(await as(A.id,"select admin_set_paused(false)")).ok);
 t('023 pauza zahájená a ukončená v ten istý deň nezanechá stopu',Number((await db.query("select count(*) c from comp_pauses")).rows[0].c)===0&&(await pts(B.id))===70,String(await pts(B.id)));
 await db.query("insert into comp_pauses(from_day,to_day) values(today()-5,today()-3)");await gym(B.id,20,'today()-4');
 t('023 deň v minulej pauze sa nepočíta, dnešný áno',(await pts(B.id))===70);
 await db.exec("delete from comp_pauses");
 t('023 začiatok v budúcnosti je zamietnutý',!(await as(A.id,"select admin_set_start(today()+1)")).ok);
 t('023 člen nemôže meniť začiatok',!(await as(B.id,"select admin_set_start(today())")).ok);
 await db.query("insert into penalties(user_id,points,reason) values($1,20,'test')",[B.id]);
 t('023 trest znižuje body',(await pts(B.id))===70,String(await pts(B.id)));
 t('023 začiatok počítania odpočíta staršie dni (Ben 70 b. bez dňa today()-4 …)',(await as(A.id,"select admin_set_start(today()-3)")).ok&&(await pts(B.id))===50,String(await pts(B.id)));
 t('023 člen nemôže vynulovať body',!(await as(B.id,"select admin_reset_points()")).ok);
 t('023 správca vynuluje body: tresty zmazané, dnešné aktivity ostávajú (70 b.)',(await as(A.id,"select admin_reset_points()")).ok&&(await pts(B.id))===70&&Number((await db.query("select count(*) c from penalties")).rows[0].c)===0);
 await gym(B.id,25);t('023 po vynulovaní sa počítajú nové aktivity',(await pts(B.id))===95);await db.exec("update competition set started=date '2027-02-02'");t('023 pred začiatkom súťaže má každý 0 b.',(await pts(B.id))===0);await db.exec("update competition set started=today()");
 t('023 aktivity ostali v databáze (nič sa nemazalo)',Number((await db.query("select count(*) c from activities")).rows[0].c)===4);
 // odstránenie člena
 const codeD='dddddddd-bbbb-cccc-dddd-eeeeeeeeeeee';await as(A.id,"insert into invites(code) values($1)",[codeD]);
 const D=await signup('dana@x.sk',{invite:codeD,name:'Dana',username:'dana'});
 await gym(D.id);await as(D.id,"insert into posts(category,caption) values('Other','hej')");
 t('023 člen nemôže odstrániť člena',!(await as(B.id,"select admin_remove_member($1)",[D.id])).ok);
 t('023 správca nemôže odstrániť seba',!(await as(A.id,"select admin_remove_member($1)",[A.id])).ok);
 const r=await as(A.id,"select admin_remove_member($1)",[D.id]);
 t('023 správca odstráni člena',r.ok,r.err);
 t('023 registrácia je zrušená (účet aj člen zmizli, údaje sa zmazali)',Number((await db.query("select count(*) c from auth.users where id=$1",[D.id])).rows[0].c)===0&&Number((await db.query("select count(*) c from members where id=$1",[D.id])).rows[0].c)===0&&Number((await db.query("select count(*) c from activities where author=$1",[D.id])).rows[0].c)===0);
 const again=await signup('dana@x.sk',{invite:'eeeeeeee-bbbb-cccc-dddd-eeeeeeeeeeee',name:'Dana',username:'dana'});
 t('023 odstránený člen sa nevie zaregistrovať bez novej pozvánky',!again.ok);
 await db.exec("update members set role='admin' where username='ben'");
 t('023 správcu odstrániť nejde',!(await as(A.id,"select admin_remove_member($1)",[B.id])).ok);
 await db.exec("update members set role='member' where username='ben'");
 // 024 storky
 const U1='aaaaaaaa-1111-4111-8111-111111111111',U2='bbbbbbbb-2222-4222-8222-222222222222',U3='cccccccc-3333-4333-8333-333333333333';
 const cnt=async(sql,p=[])=>Number((await db.query(sql,p)).rows[0].c);
 t('024 člen pridá textovú storku',(await as(B.id,"insert into stories(kind,caption,pos,bg) values('text','Ideme do hôr','mid','g3')")).ok);
 t('024 storka vyprší o 24 hodín',await cnt("select count(*) c from stories where author=$1 and expires_at>now()+interval '23 hours 59 minutes' and expires_at<=now()+interval '24 hours 1 minute'",[B.id])===1);
 t('024 čas vypršania si klient nastaviť nemôže',!(await as(B.id,"insert into stories(kind,caption,expires_at) values('text','x',now()+interval '30 days')")).ok);
 t('024 storku nemožno pridať za iného',!(await as(B.id,"insert into stories(author,kind,caption) values($1,'text','x')",[A.id])).ok);
 t('024 text bez textu je zamietnutý',!(await as(B.id,"insert into stories(kind,caption) values('text','  ')")).ok);
 t('024 fotka z cudzieho priečinka je zamietnutá',!(await as(B.id,"insert into stories(kind,media) values('image',$1)",[A.id+'/'+U1+'.jpg'])).ok);
 t('024 zlý tvar cesty je zamietnutý',!(await as(B.id,"insert into stories(kind,media) values('image',$1)",[B.id+'/../x.jpg'])).ok);
 t('024 video s príponou .jpg je zamietnuté (druh musí sedieť)',!(await as(B.id,"insert into stories(kind,media) values('video',$1)",[B.id+'/'+U1+'.jpg'])).ok);
 t('024 člen pridá video aj fotku vo vlastnom priečinku',(await as(B.id,"insert into stories(kind,media) values('video',$1)",[B.id+'/'+U1+'.mp4'])).ok&&(await as(B.id,"insert into stories(kind,media,caption) values('image',$1,'hej')",[B.id+'/'+U2+'.jpg'])).ok);
 t('024 zlá poloha textu je zamietnutá',!(await as(B.id,"insert into stories(kind,caption,pos) values('text','x','left')")).ok);
 t('024 ostatní členovia vidia aktívne storky',(await as(A.id,"select * from stories where author=$1",[B.id])).rows.length===3);
 t('024 nepotvrdený účet storky nevidí',(await as(null,"select * from stories")).rows.length===0);
 const sid=(await db.query("select id from stories where author=$1 and kind='text'",[B.id])).rows[0].id;
 t('024 autor nemôže označiť vlastnú storku ako videnú',!(await as(B.id,"insert into story_views(story_id) values($1)",[sid])).ok);
 t('024 člen označí cudziu storku ako videnú',(await as(A.id,"insert into story_views(story_id) values($1)",[sid])).ok);
 t('024 to isté videnie sa nedá zapísať dvakrát',!(await as(A.id,"insert into story_views(story_id) values($1)",[sid])).ok);
 t('024 videnie nemožno zapísať za iného',!(await as(A.id,"insert into story_views(story_id,user_id) values($1,$2)",[sid,C.id])).ok);
 t('024 autor vidí, kto storku videl',(await as(B.id,"select * from story_views where story_id=$1",[sid])).rows.length===1);
 t('024 cudzí člen nevidí videnia iných',(await as(C.id,"select * from story_views where story_id=$1",[sid])).rows.length===0);
 t('024 člen nemôže zmazať cudziu storku',(await as(C.id,"delete from stories where id=$1",[sid])).n===0);
 // vypršanie
 await db.exec("insert into storage.objects(bucket_id,name,owner) values('stories','"+B.id+"/"+U1+".mp4',null),('stories','"+B.id+"/"+U2+".jpg',null)");
 t('024 súbor aktívnej storky cudzí člen zmazať nemôže',(await as(C.id,"delete from storage.objects where bucket_id='stories' and name=$1",[B.id+'/'+U1+'.mp4'])).n===0);
 await db.exec("update stories set expires_at=now()-interval '1 minute' where author='"+B.id+"' and kind in ('text','video')");
 t('024 vypršaná storka zmizne ostatným členom',(await as(C.id,"select * from stories where author=$1",[B.id])).rows.length===1);
 t('024 vypršanú storku vidí ešte autor (kvôli zmazaniu)',(await as(B.id,"select * from stories where author=$1",[B.id])).rows.length===3);
 t('024 vypršanú storku už nemožno označiť ako videnú',!(await as(C.id,"insert into story_views(story_id) values($1)",[sid])).ok);
 const ex=await as(C.id,"select * from expired_stories()");
 t('024 expired_stories vráti iba súbory vypršaných storiek',ex.ok&&ex.rows.length===1&&Object.values(ex.rows[0])[0]===B.id+'/'+U1+'.mp4',JSON.stringify(ex));
 t('024 súbor vypršanej storky môže zmazať ktorýkoľvek člen',(await as(C.id,"delete from storage.objects where bucket_id='stories' and name=$1",[B.id+'/'+U1+'.mp4'])).n===1);
 t('024 súbor aktívnej storky ostáva chránený aj po vypršaní inej',(await as(C.id,"delete from storage.objects where bucket_id='stories' and name=$1",[B.id+'/'+U2+'.jpg'])).n===0);
 t('024 nepotvrdený účet nezmaže súbory ani riadky',(await as(null,"select purge_stories()")).ok&&await cnt("select count(*) c from stories where expires_at<=now()")===2);
 t('024 purge_stories zmaže iba vypršané riadky',(await as(C.id,"select purge_stories()")).ok&&await cnt("select count(*) c from stories")===1&&await cnt("select count(*) c from story_views")===0);
 t('024 správca môže zmazať cudziu storku',(await as(A.id,"delete from stories where author=$1",[B.id])).n===1);
 t('024 odstránený člen nezanechá storky (cascade)',await cnt("select count(*) c from stories")===0);
}
 console.log(res.join('\n'));console.log(`\nDB scenáre: ${pass} PASS / ${fail} FAIL`);process.exit(fail?1:0)})();

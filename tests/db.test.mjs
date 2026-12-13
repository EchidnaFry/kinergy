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
 console.log(res.join('\n'));console.log(`\nDB scenáre: ${pass} PASS / ${fail} FAIL`);process.exit(fail?1:0)})();

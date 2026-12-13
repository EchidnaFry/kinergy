-- 021: Férové poradie pri rovnosti bodov, väčšia databáza výziev, náhodná týždenná úloha, trest za nesplnenú týždennú úlohu.
-- Spusti raz, až po 020.
begin;

-- 1) Poradie v rebríčku: body, potom počet dní s aktivitou, potom minúty, potom meno.
create or replace function leaderboard(period text) returns table(user_id uuid,points bigint,activities bigint,minutes bigint,km numeric,steps bigint)
language sql stable set search_path='' as $$
 with s as (select case period when 'all' then date '2000-01-01' when 'month' then date_trunc('month',public.today())::date else date_trunc('week',public.today())::date end d),
 d as (select a.author,a.day,least(sum(a.points),200) p,count(*) n,sum(a.minutes) m,sum(a.km) k,sum(a.steps) s
  from public.activities a,s where a.day>=s.d group by 1,2)
 select m.id,(coalesce(sum(d.p),0)-(select coalesce(sum(x.points),0) from public.penalties x,s where x.user_id=m.id and x.day>=s.d)
   +(select coalesce(sum(b.points),0) from public.bonuses() b,s where b.user_id=m.id and b.day>=s.d))::bigint,
  coalesce(sum(d.n),0)::bigint,coalesce(sum(d.m),0)::bigint,coalesce(sum(d.k),0),coalesce(sum(d.s),0)::bigint
 from public.members m left join d on d.author=m.id group by m.id
 order by 2 desc,count(d.day) desc,4 desc,lower(m.name),m.id $$;

-- Rovnaké pravidlo pri uzamknutí týždňa (história víťazov).
create or replace function close_weeks() returns void language plpgsql security definer set search_path='' as $$
declare w date;
begin
 perform pg_advisory_xact_lock(77);
 for w in select g::date from generate_series((select date_trunc('week',min(day)::timestamp) from public.activities),
   date_trunc('week',public.today()::timestamp)-interval '7 days',interval '7 days') g
   where not exists(select 1 from public.weeks x where x.week=g::date) loop
  insert into public.weeks values(w);
  insert into public.weekly_results
  with d as (select author,day,least(sum(points),200) p,count(*) n,sum(minutes) mi from public.activities where day between w and w+6 group by 1,2),
  t as (select m.id,coalesce(sum(d.p),0)
    -(select coalesce(sum(x.points),0) from public.penalties x where x.user_id=m.id and x.day between w and w+6)
    +(select coalesce(sum(b.points),0) from public.bonuses() b where b.user_id=m.id and b.day between w and w+6) p,coalesce(sum(d.n),0) n,
    count(d.day) dy,coalesce(sum(d.mi),0) mi
   from public.members m left join d on d.author=m.id group by m.id)
  select w,id,p,n,rank() over(order by p desc,dy desc,mi desc) from t;
 end loop;
end $$;
revoke execute on function close_weeks() from public,anon,authenticated;

-- 2) Týždenná úloha: nový typ „dni s pohybom“ a veľký zásobník úloh.
create or replace function weekly_amount(u uuid,w date,un text) returns numeric language sql stable set search_path='' as $$
 select case un when 'days' then count(distinct day)
  else coalesce(sum(case un when 'km' then km when 'minutes' then minutes when 'steps' then steps else 1 end),0) end::numeric
 from public.activities where author=u and day between w and w+6 $$;

create table weekly_task_pool(id int generated always as identity primary key, title text not null unique,
 unit text not null check(unit in ('km','minutes','steps','workouts','days')), goal numeric not null check(goal>0));
alter table weekly_task_pool enable row level security;
revoke all on weekly_task_pool from anon,authenticated; grant select on weekly_task_pool to authenticated;
create policy r on weekly_task_pool for select using(is_member());
insert into weekly_task_pool(title,unit,goal) values
 ('Prejdi alebo prebehni 15 km','km',15),('Zdolaj 25 km','km',25),('Nazbieraj 10 km pešo alebo behom','km',10),('Prejdi 20 km, môžeš aj na bicykli','km',20),
 ('Zvládni 30 km na bicykli, behu alebo pešo','km',30),('Dones to na 12 km','km',12),
 ('Hýb sa 120 minút','minutes',120),('Hýb sa 150 minút','minutes',150),('Hýb sa 180 minút','minutes',180),('Hýb sa 200 minút','minutes',200),
 ('Hýb sa 240 minút','minutes',240),('Daj aspoň 100 minút pohybu','minutes',100),
 ('Nazbieraj 30 000 krokov','steps',30000),('Nazbieraj 40 000 krokov','steps',40000),('Nazbieraj 50 000 krokov','steps',50000),
 ('Nazbieraj 60 000 krokov','steps',60000),('Prejdi 35 000 krokov','steps',35000),
 ('Zapíš 3 tréningy','workouts',3),('Zapíš 4 tréningy','workouts',4),('Zapíš 5 tréningov','workouts',5),('Zapíš 6 aktivít','workouts',6),
 ('Hýb sa aspoň 3 dni','days',3),('Hýb sa aspoň 4 dni','days',4),('Hýb sa aspoň 5 dní','days',5),('Hýb sa aspoň 6 dní','days',6),
 ('Hýb sa každý deň, všetkých 7 dní','days',7);

-- Poradie úloh je pre všetkých rovnaké a „premiešané“. Kým neprejdú všetky, žiadna sa neopakuje.
-- Týždne pred 14. 12. 2026 ostávajú podľa starého kolotoča, aby sa nezmenili už získané výhry.
create or replace function weekly_task(w date) returns table(title text,unit text,goal numeric) language sql stable set search_path='' as $$
 select v.t,v.u,v.g from (values (0,'Prejdi alebo prebehni 15 km','km',15::numeric),(1,'Hýb sa 150 minút','minutes',150),
  (2,'Zapíš 4 tréningy','workouts',4),(3,'Nazbieraj 40 000 krokov','steps',40000),(4,'Hýb sa 200 minút','minutes',200),(5,'Zdolaj 25 km','km',25)) v(i,t,u,g)
 where w<date '2026-12-14' and v.i=((w-date '2026-01-05')/7)%6
 union all
 select r.title,r.unit,r.goal from (select p.*,row_number() over(order by md5(p.id::text||'kinergy'))-1 i,count(*) over() n from public.weekly_task_pool p) r
 where w>=date '2026-12-14' and r.i=((((w-date '2026-01-05')/7)%r.n)+r.n)%r.n $$;
revoke execute on function weekly_task(date) from public,anon; grant execute on function weekly_task(date) to authenticated;

-- 3) Trest −10 b. za nesplnenú týždennú úlohu. Až 14 dní po týždni (aktivity sa dajú dopísať 7 dní spätne),
-- len členom, ktorí v rodine boli už pred začiatkom toho týždňa.
alter table members add joined date not null default public.today();
create table task_penalized(week date primary key);
alter table task_penalized enable row level security; revoke all on task_penalized from anon,authenticated;
create function apply_task_penalties() returns void language plpgsql security definer set search_path='' as $$
declare w date; t record;
begin
 if not public.is_member() then return; end if;
 perform pg_advisory_xact_lock(81);
 for w in select g::date from generate_series(date '2026-12-14',date_trunc('week',public.today()::timestamp)-interval '14 days',interval '7 days') g
   where not exists(select 1 from public.task_penalized x where x.week=g::date) loop
  select * into t from public.weekly_task(w);
  insert into public.penalties(user_id,points,reason)
  select m.id,10,'Nesplnená týždenná úloha: '||t.title||' ('||w||')' from public.members m join auth.users u on u.id=m.id
  where u.email_confirmed_at is not null and m.joined<w and public.weekly_amount(m.id,w,t.unit)<t.goal
  on conflict do nothing;
  insert into public.task_penalized values(w);
 end loop;
end $$;
revoke execute on function apply_task_penalties() from public,anon; grant execute on function apply_task_penalties() to authenticated;

-- 4) Rodinné týždenné výzvy: lepšie popisy starých a ďalšie nové (spolu vyše 50).
update challenge_templates c set description=v.d from (values
 ('Cesta k Tatrám','Spoločne nazbierajte kilometre, akoby ste šli až k Tatrám.'),('Pozdĺž Dunaja','Kilometre sa sčítavajú, ako keby ste šli popri rieke.'),
 ('Lov na západ slnka','Vyrazte von a stihnite západ slnka aspoň raz.'),('Objavitelia okolia','Prejdite miesta v okolí, kde ste ešte neboli.'),
 ('Rodinná expedícia','Veľká spoločná výprava rozložená na celý týždeň.'),('Víkendoví tuláci','Hlavné kilometre si nechajte na víkend.'),
 ('Míľa za míľou','Každý krok sa počíta, aj ten do obchodu.'),('Schody do neba','Schody namiesto výťahu. Každé poschodie pomáha.'),
 ('Prechádzkový maratón','Prechádzky celý týždeň, hlavne po večeroch.'),('Stopári','Choďte pešo všade, kam sa dá.'),
 ('Krok sun krok','Nerobte veľké kroky, ale robte ich každý deň.'),('Neposedné nohy','Dnes nie je deň na sedenie.'),
 ('Hodina pre seba','Nájdi si čas na seba, aj keď len po desať minút.'),('Pohybový ohňostroj','Veľa druhov pohybu za jediný týždeň.'),
 ('Gauč má voľno','Pohyb namiesto pohovky.'),('Zahrejme motory','Rozbehnite týždeň a udržte rytmus.'),
 ('Energia na plný plyn','Náročnejší týždeň pre tých, ktorí chcú viac.'),('Potíme sa spolu','Minúty sa sčítavajú, kto pomôže, ten pomôže.'),
 ('Séria bez výhovoriek','Nájdi si čas na pohyb, aj keď sa ti nechce.'),('Tréningová reťaz','Nepretrhni reťaz, tréning za tréningom.'),
 ('Malé kroky, veľká vec','Aj krátka aktivita sa počíta.'),('Liga vytrvalcov','Šesť tréningov, kto vydrží celý týždeň?')
) v(t,d) where c.title=v.t and c.description='Automatická výzva na tento týždeň.';

insert into challenge_templates(title,unit,per_person,description)
select v.t,v.u,v.p,v.d from (values
 ('Okolo susedstva','km',14,'Prejdite spolu všetky uličky vo svojom okolí.'),('Cez kopce a doliny','km',24,'Zvoľte trasu s prevýšením, nech je to dobrodružstvo.'),
 ('Rodinná cyklotúra','km',45,'Bicykle von a kilometre idú do spoločného súčtu.'),('Poznaj svoje mesto','km',16,'Prejdite miesta, ktoré poznáte len z auta.'),
 ('Pešo na obed','km',12,'Namiesto auta pešo, kde sa dá.'),('Nedeľný výlet','km',20,'Plánujte spoločný výlet a zdolajte ho spolu.'),
 ('Za dobrodružstvom','km',28,'Dlhšia trasa, ale s dobrou náladou.'),('Kilometre pre radosť','km',18,'Netreba tempo, stačí ísť.'),
 ('Desať tisíc denne','steps',70000,'Pre tých, čo chcú vysoko. Desaťtisíc krokov denne.'),('Päť tisíc denne','steps',35000,'Pokojnejší týždeň, hlavne sa hýbať.'),
 ('Krokový šampión','steps',65000,'Kto sa nebojí dlhých prechádzok.'),('Ranné kroky','steps',42000,'Pár krokov ráno a deň je lepší.'),
 ('Prechádzka po večeri','steps',38000,'Po večeri von, aspoň na chvíľu.'),('Po schodoch hore','steps',48000,'Schody namiesto výťahu celý týždeň.'),
 ('Pešia zóna','steps',52000,'Čo najviac ciest absolvujte pešo.'),
 ('Aspoň 20 minút denne','minutes',140,'Každý deň aspoň dvadsať minút pohybu.'),('Pol hodiny pre seba','minutes',210,'Tridsať minút denne.'),
 ('Aktívna prestávka','minutes',130,'Pohyb medzi povinnosťami.'),('Energetický týždeň','minutes',220,'Týždeň plný energie.'),
 ('Pohyb pre každého','minutes',160,'Aj najmenší a najstarší prispejú.'),('Cvičíme spolu','minutes',190,'Cvičte spolu a minúty sa budú rátať dvojnásobne dobre.'),
 ('Nedáme sa','minutes',230,'Aj keď sa nechce, minúty sa musia nazbierať.'),
 ('Pohyb v parku','workouts',3,'Zájdite do parku a pohnite sa spolu.'),('Dva tréningy navyše','workouts',4,'Spravte o dva tréningy viac ako obvykle.'),
 ('Týždeň aktivít','workouts',5,'Päť aktivít počas jedného týždňa.'),('Cvičenie bez výhovoriek','workouts',4,'Dnes nie je ten deň, kedy sa vynecháva.'),
 ('Každý druhý deň','workouts',3,'Pohyb aspoň každý druhý deň.')
) v(t,u,p,d) where not exists(select 1 from challenge_templates x where x.title=v.t);

commit;

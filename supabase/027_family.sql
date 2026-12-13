-- 027: rodinná výzva bez časového limitu. Cieľ rastie s počtom zapojených, po splnení sa rozdelia body
-- podľa príspevku a o 2 dni začne ďalšia náhodná. Spusti raz, po 024 (nezávisí od 025 a 026).
begin;
create table family_pool(id int generated always as identity primary key, title text not null unique,
 unit text not null check(unit in ('km','workouts','steps','minutes')), per_person numeric not null check(per_person>0), description text not null);
insert into family_pool(title,unit,per_person,description) values
('Rozbehová pätnástka','steps',15000,'Krátka výzva na rozbehnutie.'),
('Kroky do kopca','steps',30000,'Každá prechádzka sa ráta.'),
('Stotisícovka','steps',100000,'Sto tisíc krokov na každého.'),
('Víkendoví tuláci','steps',20000,'Vyrazte spolu von.'),
('Cesta k Tatrám','km',20,'Chôdza, beh aj bicykel.'),
('Pozdĺž Dunaja','km',30,'Kilometre všetkých sa sčítavajú.'),
('Spoločná stovka','km',50,'Poriadna porcia kilometrov.'),
('Turistická výprava','km',15,'Naplánujte spoločný výlet.'),
('Gauč má voľno','minutes',150,'Akýkoľvek pohyb, ráta sa čas.'),
('Sto hodín spolu','minutes',600,'Dlhšia výzva na výdrž.'),
('Potíme sa spolu','minutes',300,'Cvičte, behajte, bicyklujte.'),
('Tréningová reťaz','workouts',5,'Každá aktivita je jeden článok.'),
('Liga vytrvalcov','workouts',12,'Vydržte a nazbierajte tréningy.');

alter table challenges add per_person numeric, add pool_id int references family_pool, add done_on date;
alter table challenges drop constraint challenges_check, drop constraint challenges_check1;
alter table challenges add constraint challenges_dates check(ends>=starts and (per_person is not null or ends-starts<=366)),
 add constraint challenges_goal check(per_person is not null or goal>=case unit when 'km' then 50 when 'workouts' then 20 when 'steps' then 50000 else 500 end);
create unique index challenges_one_open on challenges((true)) where per_person is not null and done_on is null;

-- Splní bežiacu výzvu (ak je cieľ dosiahnutý) a ak žiadna nebeží, vytvorí ďalšiu so začiatkom o 2 dni.
create function family_next() returns void language plpgsql security definer set search_path='' as $$
declare c public.challenges; t public.family_pool; m record; id_new bigint;
begin
 perform pg_advisory_xact_lock(78);
 select * into c from public.challenges where per_person is not null and done_on is null;
 if c.id is not null then
  if (select coalesce(sum(r.amount),0) from public.challenge_rows() r where r.challenge_id=c.id)<c.goal then return; end if;
  update public.challenges set done_on=public.today(), ends=public.today() where id=c.id;
 end if;
 select * into t from public.family_pool where id not in
  (select pool_id from public.challenges where pool_id is not null order by id desc limit 8) order by random() limit 1;
 insert into public.challenges(creator,title,description,goal,unit,starts,ends,per_person,pool_id,penalized)
  values(null,t.title,t.description,t.per_person,t.unit,public.today()+2,date '9999-12-31',t.per_person,t.id,true) returning id into id_new;
 for m in select id from public.members loop
  perform public.notify(m.id,'challenges','family:'||id_new,'Nová rodinná výzva: '||t.title||'. Počíta sa od '||to_char(public.today()+2,'DD.MM.')||' Pripoj sa!','ch/family');
 end loop;
end $$;

create or replace function auto_challenge() returns void language plpgsql security definer set search_path='' as $$
begin if public.is_member() then perform public.family_next(); end if; end $$;

-- Cieľ = počet zapojených × dávka na osobu. Kto vystúpil bez príspevku, do cieľa sa neráta.
create function family_goal() returns trigger language plpgsql security definer set search_path='' as $$
declare cid bigint := case when tg_op='DELETE' then old.challenge_id else new.challenge_id end;
begin
 update public.challenges c set goal=c.per_person*greatest(1,(select count(*) from public.participants p where p.challenge_id=c.id
   and (p.left_on is null or exists(select 1 from public.challenge_rows() r where r.challenge_id=c.id and r.user_id=p.user_id))))
  where c.id=cid and c.per_person is not null and c.done_on is null;
 if found then perform public.family_next(); end if;
 return null;
end $$;
create trigger family_goal after insert or update or delete on participants for each row execute function family_goal();
create function family_done() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.challenges where per_person is not null and done_on is null) then perform public.family_next(); end if;
 return null;
end $$;
create trigger family_done after insert or update on activities for each statement execute function family_done();
revoke execute on function family_next(),family_goal(),family_done() from public,anon,authenticated;
alter table family_pool enable row level security; revoke all on family_pool from anon,authenticated;

-- Body: pri automatickej výzve 100 b. na prispievateľa, rozdelených podľa podielu. Vlastné výzvy ostávajú 100/60/40.
create or replace function bonuses() returns table(user_id uuid,day date,points int) language sql stable set search_path='' as $$
 select b.user_id,b.day,b.points from (
  select user_id,week,case rank() over(partition by week order by finished_at) when 1 then 100 when 2 then 70 when 3 then 50 else 30 end from public.weekly_wins
  union all
  select s.user_id,s.done,case rank() over(partition by s.id order by s.v desc) when 1 then 100 when 2 then 60 else 40 end from (
   select c.id,r.user_id,sum(r.amount) v,d.done from public.challenges c
   join public.challenge_rows() r on r.challenge_id=c.id and c.per_person is null
   join lateral (select min(x.day) done from (select q.day,sum(q.amount) over(order by q.day) s from public.challenge_rows() q where q.challenge_id=c.id) x where x.s>=c.goal) d on d.done is not null
   group by c.id,r.user_id,d.done having sum(r.amount)>0) s
  union all
  select f.user_id,f.done_on,round(100*count(*) over(partition by f.id)*f.v/sum(f.v) over(partition by f.id))::int from (
   select c.id,r.user_id,c.done_on,sum(r.amount) v from public.challenges c join public.challenge_rows() r on r.challenge_id=c.id
   where c.done_on is not null group by c.id,r.user_id,c.done_on having sum(r.amount)>0) f
  union all
  select l.user_id,l.day,l.points from public.daily_log l) b(user_id,day,points)
 where public.scored(b.day) $$;
commit;

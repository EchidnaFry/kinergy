-- 022: body za 30-dňovú výzvu a spoločná rodinná cesta. Spusti raz, až po 021.
begin;

-- 1) 30-dňová výzva dáva body: +5 b. za každý splnený deň a +50 b. navyše za dokončenie všetkých 30 dní.
-- Trest −20 b. za nedokončenú výzvu ostáva. Pri výmene rozbehnutej výzvy tak nejde body "farmiť" (5 b. za deň vs. −20 b. za výmenu).
-- Body sa započítavajú odteraz (staré splnené dni sa spätne neoceňujú, databáza si ich dátumy nepamätá).
create table daily_log(user_id uuid not null references members on delete cascade, day date not null default public.today(),
 daily_id bigint references user_daily on delete set null, points int not null check(points>0), primary key(user_id,day));
alter table daily_log enable row level security;
revoke all on daily_log from anon,authenticated; grant select on daily_log to authenticated;
create policy r on daily_log for select using(is_member());

create or replace function daily_tick() returns void language plpgsql security definer set search_path='' as $$
declare r public.user_daily;
begin
 if not public.is_member() then return; end if;
 update public.user_daily set done=done+1, last_done=public.today(), ended=(done+1>=30)
  where user_id=auth.uid() and not ended and level is not null and (last_done is null or last_done<public.today()) returning * into r;
 if r.id is null then return; end if;
 insert into public.daily_log(user_id,day,daily_id,points) values(auth.uid(),public.today(),r.id,case when r.ended then 55 else 5 end) on conflict do nothing;
 if r.ended then
  insert into public.posts(author,category,caption) select auth.uid(),'Other','Mám za sebou 30-dňovú výzvu: '||title from public.daily_templates where id=r.template_id;
  perform public.daily_ready();
 end if;
end $$;

-- Všetky bonusové body: týždenná úloha, splnené rodinné výzvy a 30-dňová výzva.
create or replace function bonuses() returns table(user_id uuid,day date,points int) language sql stable set search_path='' as $$
 select user_id,week,case rank() over(partition by week order by finished_at) when 1 then 100 when 2 then 70 when 3 then 50 else 30 end from public.weekly_wins
 union all
 select s.user_id,s.done,case rank() over(partition by s.id order by s.v desc) when 1 then 100 when 2 then 60 else 40 end from (
  select c.id,r.user_id,sum(r.amount) v,d.done from public.challenges c
  join public.challenge_rows() r on r.challenge_id=c.id
  join lateral (select min(x.day) done from (select q.day,sum(q.amount) over(order by q.day) s from public.challenge_rows() q where q.challenge_id=c.id) x where x.s>=c.goal) d on d.done is not null
  group by c.id,r.user_id,d.done having sum(r.amount)>0) s
 union all
 select l.user_id,l.day,l.points from public.daily_log l $$;

-- 2) Spoločná rodinná cesta: kilometre všetkých členov sa sčítavajú a míľniky odomykajú spoločnú odmenu.
-- Počítajú sa km od dňa nasadenia tejto migrácie. Pri chôdzi bez km sa kroky prepočítavajú (1 km = 1300 krokov).
create table journey(id int primary key default 1 check(id=1), title text not null, started date not null default public.today());
create table journey_stops(id int generated always as identity primary key, km int not null unique check(km>=0),
 name text not null check(length(name) between 1 and 60), reward text not null default '' check(length(reward)<=120));
alter table journey enable row level security; alter table journey_stops enable row level security;
revoke all on journey,journey_stops from anon,authenticated;
grant select on journey,journey_stops to authenticated; grant update(reward) on journey_stops to authenticated;
create policy r on journey for select using(is_member());
create policy r on journey_stops for select using(is_member());
create policy w on journey_stops for update using(is_admin()) with check(is_admin());

insert into journey(title) values('Cesta do Ríma');
insert into journey_stops(km,name,reward) values
 (0,'Bratislava',''),(65,'Viedeň','Zmrzlina pre všetkých'),(360,'Salzburg','Rodinný filmový večer'),(505,'Mníchov','Spoločná pizza'),
 (820,'Zürich','Víkendový výlet podľa výberu'),(1105,'Miláno','Večera v obľúbenej reštaurácii'),(1400,'Florencia','Rodinný deň bez povinností'),(1675,'Rím','Veľký rodinný výlet');

create function journey_km() returns numeric language sql stable set search_path='' as $$
 select coalesce(sum(case when a.km>0 then a.km else a.steps/1300.0 end),0)::numeric(10,1)
 from public.activities a join public.journey j on j.id=1 where a.day>=j.started $$;
-- Kto koľko prispel (pre zoznam pod mapou).
create function journey_members() returns table(user_id uuid,km numeric) language sql stable set search_path='' as $$
 select m.id,coalesce(sum(case when a.km>0 then a.km else a.steps/1300.0 end),0)::numeric(10,1)
 from public.members m join public.journey j on j.id=1 left join public.activities a on a.author=m.id and a.day>=j.started
 group by m.id order by 2 desc,lower(m.name),m.id $$;
revoke execute on function journey_km(),journey_members() from public,anon; grant execute on function journey_km(),journey_members() to authenticated;

-- Upozornenie pre všetkých, keď rodina dosiahne ďalší míľnik (každý míľnik sa oznámi raz).
create function on_journey() returns trigger language plpgsql security definer set search_path='' as $$
declare k numeric; s record; m record;
begin
 select public.journey_km() into k;
 for s in select * from public.journey_stops where km>0 and km<=k order by km loop
  for m in select id from public.members loop
   perform public.notify(m.id,'challenges','journey:'||s.id,'Rodinná cesta: dorazili ste do mesta '||s.name||' ('||s.km||' km).'||case when s.reward<>'' then ' Odmena: '||s.reward else '' end,'ch/journey');
  end loop;
 end loop;
 return null;
end $$;
revoke execute on function on_journey() from public,anon,authenticated;
create trigger journey_n after insert or update of km,steps on activities for each row execute function on_journey();

commit;

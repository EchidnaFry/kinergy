-- 023: správa súťaže pre správcu: odstránenie člena, začiatok počítania bodov, pauza, vynulovanie. Spusti raz, až po 022.
begin;

create table competition(id int primary key default 1 check(id=1), started date not null default date '2000-01-01');
insert into competition values(1);
create table comp_pauses(id int generated always as identity primary key, from_day date not null, to_day date check(to_day>=from_day));
create unique index comp_pause_open on comp_pauses((true)) where to_day is null;
alter table competition enable row level security; alter table comp_pauses enable row level security;
revoke all on competition,comp_pauses from anon,authenticated; grant select on competition,comp_pauses to authenticated;
create policy r on competition for select using(is_member());
create policy r on comp_pauses for select using(is_member());

-- Počíta sa daný deň do súťaže? Nie, ak je pred začiatkom súťaže alebo počas pauzy.
create function scored(d date) returns boolean language sql stable set search_path='' as $$
 select d>=(select started from public.competition where id=1)
  and not exists(select 1 from public.comp_pauses p where d>=p.from_day and (p.to_day is null or d<=p.to_day)) $$;
revoke execute on function scored(date) from public,anon; grant execute on function scored(date) to authenticated;

create or replace function bonuses() returns table(user_id uuid,day date,points int) language sql stable set search_path='' as $$
 select b.user_id,b.day,b.points from (
  select user_id,week,case rank() over(partition by week order by finished_at) when 1 then 100 when 2 then 70 when 3 then 50 else 30 end from public.weekly_wins
  union all
  select s.user_id,s.done,case rank() over(partition by s.id order by s.v desc) when 1 then 100 when 2 then 60 else 40 end from (
   select c.id,r.user_id,sum(r.amount) v,d.done from public.challenges c
   join public.challenge_rows() r on r.challenge_id=c.id
   join lateral (select min(x.day) done from (select q.day,sum(q.amount) over(order by q.day) s from public.challenge_rows() q where q.challenge_id=c.id) x where x.s>=c.goal) d on d.done is not null
   group by c.id,r.user_id,d.done having sum(r.amount)>0) s
  union all
  select l.user_id,l.day,l.points from public.daily_log l) b(user_id,day,points)
 where public.scored(b.day) $$;

create or replace function leaderboard(period text) returns table(user_id uuid,points bigint,activities bigint,minutes bigint,km numeric,steps bigint)
language sql stable set search_path='' as $$
 with s as (select case period when 'all' then date '2000-01-01' when 'month' then date_trunc('month',public.today())::date else date_trunc('week',public.today())::date end d),
 d as (select a.author,a.day,least(sum(a.points),200) p,count(*) n,sum(a.minutes) m,sum(a.km) k,sum(a.steps) s
  from public.activities a,s where a.day>=s.d and public.scored(a.day) group by 1,2)
 select m.id,(coalesce(sum(d.p),0)-(select coalesce(sum(x.points),0) from public.penalties x,s where x.user_id=m.id and x.day>=s.d and public.scored(x.day))
   +(select coalesce(sum(b.points),0) from public.bonuses() b,s where b.user_id=m.id and b.day>=s.d))::bigint,
  coalesce(sum(d.n),0)::bigint,coalesce(sum(d.m),0)::bigint,coalesce(sum(d.k),0),coalesce(sum(d.s),0)::bigint
 from public.members m left join d on d.author=m.id group by m.id
 order by 2 desc,count(d.day) desc,4 desc,lower(m.name),m.id $$;

create or replace function close_weeks() returns void language plpgsql security definer set search_path='' as $$
declare w date;
begin
 perform pg_advisory_xact_lock(77);
 for w in select g::date from generate_series((select case when min(day) is null then null else date_trunc('week',greatest(min(day),(select started from public.competition where id=1))::timestamp) end from public.activities),
   date_trunc('week',public.today()::timestamp)-interval '7 days',interval '7 days') g
   where not exists(select 1 from public.weeks x where x.week=g::date) loop
  insert into public.weeks values(w);
  insert into public.weekly_results
  with d as (select author,day,least(sum(points),200) p,count(*) n,sum(minutes) mi from public.activities where day between w and w+6 and public.scored(day) group by 1,2),
  t as (select m.id,coalesce(sum(d.p),0)
    -(select coalesce(sum(x.points),0) from public.penalties x where x.user_id=m.id and x.day between w and w+6 and public.scored(x.day))
    +(select coalesce(sum(b.points),0) from public.bonuses() b where b.user_id=m.id and b.day between w and w+6) p,coalesce(sum(d.n),0) n,
    count(d.day) dy,coalesce(sum(d.mi),0) mi
   from public.members m left join d on d.author=m.id group by m.id)
  select w,id,p,n,rank() over(order by p desc,dy desc,mi desc) from t;
 end loop;
end $$;

create or replace function week_report(w date) returns table(user_id uuid,points bigint,activities bigint,minutes bigint,km numeric,kcal bigint,kg numeric)
language sql stable set search_path='' as $$
 with d as (select a.author,a.day,least(sum(a.points),200) p,count(*) n,sum(a.minutes) m,sum(a.km) k,sum(a.kcal) c
  from public.activities a where a.day between w and w+6 and public.scored(a.day) group by 1,2),
 t as (select m.id,coalesce(sum(d.p),0) p,coalesce(sum(d.n),0) n,coalesce(sum(d.m),0) mi,coalesce(sum(d.k),0) k,coalesce(sum(d.c),0) c
  from public.members m left join d on d.author=m.id group by m.id)
 select t.id,(t.p-(select coalesce(sum(x.points),0) from public.penalties x where x.user_id=t.id and x.day between w and w+6 and public.scored(x.day))
   +(select coalesce(sum(b.points),0) from public.bonuses() b where b.user_id=t.id and b.day between w and w+6))::bigint,
  t.n::bigint,t.mi::bigint,t.k,t.c::bigint,
  (select x.weight from public.measurements x where x.user_id=t.id and x.weight is not null and x.day between w and w+6 order by x.day desc limit 1)
  -coalesce((select x.weight from public.measurements x where x.user_id=t.id and x.weight is not null and x.day<w order by x.day desc limit 1),
    (select x.weight from public.measurements x where x.user_id=t.id and x.weight is not null and x.day between w and w+6 order by x.day limit 1))
 from t order by 2 desc,4 desc $$;

-- Tresty sa neudeľujú za výzvy a týždne mimo súťaže (pred začiatkom alebo počas pauzy).
create or replace function apply_penalties() returns void language plpgsql security definer set search_path='' as $$
declare c public.challenges; total numeric; n int;
begin
 if not public.is_member() then return; end if;
 perform pg_advisory_xact_lock(80);
 for c in select * from public.challenges where creator is null and not penalized and ends+7<public.today() loop
  select coalesce(sum(amount),0) into total from public.challenge_rows() where challenge_id=c.id;
  select count(*) into n from public.participants where challenge_id=c.id;
  if total<c.goal and public.scored(c.ends) and c.starts>=(select started from public.competition where id=1) then
   insert into public.penalties(user_id,points,reason)
   select p.user_id,20,'Nesplnená výzva '||c.title||' ('||c.starts||')' from public.participants p
   where p.challenge_id=c.id and (select coalesce(sum(r.amount),0) from public.challenge_rows() r where r.challenge_id=c.id and r.user_id=p.user_id) < c.goal/n
   on conflict do nothing;
  end if;
  update public.challenges set penalized=true where id=c.id;
 end loop;
 update public.user_daily set ended=true where not ended and started+40<public.today();
end $$;

create or replace function apply_task_penalties() returns void language plpgsql security definer set search_path='' as $$
declare w date; t record;
begin
 if not public.is_member() then return; end if;
 perform pg_advisory_xact_lock(81);
 for w in select g::date from generate_series(date '2026-12-14',date_trunc('week',public.today()::timestamp)-interval '14 days',interval '7 days') g
   where not exists(select 1 from public.task_penalized x where x.week=g::date) loop
  select * into t from public.weekly_task(w);
  insert into public.penalties(user_id,points,reason)
  select m.id,10,'Nesplnená týždenná úloha: '||t.title||' ('||w||')' from public.members m join auth.users u on u.id=m.id
  where u.email_confirmed_at is not null and m.joined<w and public.scored(w+6) and w>=(select started from public.competition where id=1)
   and public.weekly_amount(m.id,w,t.unit)<t.goal
  on conflict do nothing;
  insert into public.task_penalized values(w);
 end loop;
end $$;

-- Funkcie správcu.
create function admin_remove_member(u uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Len správca'; end if;
 if u=auth.uid() then raise exception 'Seba odstrániť nemôžeš'; end if;
 if exists(select 1 from public.members where id=u and role='admin') then raise exception 'Správcu odstrániť nemôžeš'; end if;
 if not exists(select 1 from public.members where id=u) then raise exception 'Člen sa nenašiel'; end if;
 delete from auth.users where id=u;
end $$;
create function admin_set_paused(p boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Len správca'; end if;
 if p then insert into public.comp_pauses(from_day) values(public.today()) on conflict do nothing;
 else delete from public.comp_pauses where to_day is null and from_day>=public.today();
  update public.comp_pauses set to_day=public.today()-1 where to_day is null; end if;
end $$;
create function admin_set_start(d date) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Len správca'; end if;
 if d is null or d>public.today() or d<date '2000-01-01' then raise exception 'Neplatný dátum'; end if;
 update public.competition set started=d where id=1;
end $$;
-- Začať odznova: body sa počítajú od dnes, tresty a história týždňov sa zmažú. Aktivity, fotky a odznaky ostávajú.
create function admin_reset_points() returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Len správca'; end if;
 update public.competition set started=public.today() where id=1;
 delete from public.penalties;
 delete from public.weekly_results;
 delete from public.weeks where week<date_trunc('week',public.today()::timestamp)::date;
 delete from public.comp_pauses where to_day is not null;
end $$;
revoke execute on function admin_remove_member(uuid),admin_set_paused(boolean),admin_set_start(date),admin_reset_points() from public,anon;
grant execute on function admin_remove_member(uuid),admin_set_paused(boolean),admin_set_start(date),admin_reset_points() to authenticated;

commit;

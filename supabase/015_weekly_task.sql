-- Týždenná úloha pre celú rodinu a odmeny. Spusti raz v Supabase (SQL Editor) po 014.
begin;
-- úloha sa strieda každý pondelok, pre všetkých rovnaká
create function weekly_task(w date) returns table(title text,unit text,goal numeric) language sql immutable set search_path='' as $$
 select v.t,v.u,v.g from (values (0,'Prejdi alebo prebehni 15 km','km',15::numeric),(1,'Hýb sa 150 minút','minutes',150),
  (2,'Zapíš 4 tréningy','workouts',4),(3,'Nazbieraj 40 000 krokov','steps',40000),(4,'Hýb sa 200 minút','minutes',200),(5,'Zdolaj 25 km','km',25)) v(i,t,u,g)
 where v.i=((w-date '2026-01-05')/7)%6 $$;
create table weekly_wins(week date, user_id uuid references members on delete cascade, finished_at timestamptz not null default clock_timestamp(), primary key(week,user_id));
alter table weekly_wins enable row level security;
revoke all on weekly_wins from anon,authenticated;
grant select on weekly_wins to authenticated;
create policy r on weekly_wins for select using(is_member());
create function weekly_amount(u uuid,w date,un text) returns numeric language sql stable set search_path='' as $$
 select coalesce(sum(case un when 'km' then km when 'minutes' then minutes when 'steps' then steps else 1 end),0)::numeric
 from public.activities where author=u and day between w and w+6 $$;
create function check_weekly(u uuid) returns void language plpgsql security definer set search_path='' as $$
declare w date:=date_trunc('week',public.today())::date; t record;
begin
 select * into t from public.weekly_task(w);
 if public.weekly_amount(u,w,t.unit)>=t.goal then
  insert into public.weekly_wins(week,user_id) select w,id from public.members where id=u on conflict do nothing;
 else delete from public.weekly_wins where week=w and user_id=u; end if;
end $$;
create function on_weekly() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform public.check_weekly(case when tg_op='DELETE' then old.author else new.author end);
 return null;
end $$;
create trigger weekly after insert or update or delete on activities for each row execute function on_weekly();
create function weekly_status() returns table(title text,unit text,goal numeric,user_id uuid,amount numeric,place bigint) language sql stable set search_path='' as $$
 with w as (select date_trunc('week',public.today())::date d),
 p as (select x.user_id,rank() over(order by x.finished_at) place from public.weekly_wins x,w where x.week=w.d)
 select t.title,t.unit,t.goal,m.id,public.weekly_amount(m.id,w.d,t.unit),p.place
 from w cross join lateral public.weekly_task(w.d) t cross join public.members m left join p on p.user_id=m.id order by p.place,5 desc $$;
-- všetky bonusové body: týždenná úloha + splnené rodinné výzvy
create function bonuses() returns table(user_id uuid,day date,points int) language sql stable set search_path='' as $$
 select user_id,week,case rank() over(partition by week order by finished_at) when 1 then 100 when 2 then 70 when 3 then 50 else 30 end from public.weekly_wins
 union all
 select s.user_id,s.done,case rank() over(partition by s.id order by s.v desc) when 1 then 100 when 2 then 60 else 40 end from (
  select c.id,r.user_id,sum(r.amount) v,d.done from public.challenges c
  join public.challenge_rows() r on r.challenge_id=c.id
  join lateral (select min(x.day) done from (select q.day,sum(q.amount) over(order by q.day) s from public.challenge_rows() q where q.challenge_id=c.id) x where x.s>=c.goal) d on d.done is not null
  group by c.id,r.user_id,d.done having sum(r.amount)>0) s $$;
create or replace function leaderboard(period text) returns table(user_id uuid,points bigint,activities bigint,minutes bigint,km numeric,steps bigint)
language sql stable set search_path='' as $$
 with s as (select case period when 'all' then date '2000-01-01' when 'month' then date_trunc('month',public.today())::date else date_trunc('week',public.today())::date end d),
 d as (select a.author,a.day,least(sum(a.points),200) p,count(*) n,sum(a.minutes) m,sum(a.km) k,sum(a.steps) s
  from public.activities a,s where a.day>=s.d group by 1,2)
 select m.id,(coalesce(sum(d.p),0)-(select coalesce(sum(x.points),0) from public.penalties x,s where x.user_id=m.id and x.day>=s.d)
   +(select coalesce(sum(b.points),0) from public.bonuses() b,s where b.user_id=m.id and b.day>=s.d))::bigint,
  coalesce(sum(d.n),0)::bigint,coalesce(sum(d.m),0)::bigint,coalesce(sum(d.k),0),coalesce(sum(d.s),0)::bigint
 from public.members m left join d on d.author=m.id group by m.id order by 2 desc,m.id $$;
create or replace function close_weeks() returns void language plpgsql security definer set search_path='' as $$
declare w date;
begin
 perform pg_advisory_xact_lock(77);
 for w in select g::date from generate_series((select date_trunc('week',min(day)::timestamp) from public.activities),
   date_trunc('week',public.today()::timestamp)-interval '7 days',interval '7 days') g
   where not exists(select 1 from public.weeks x where x.week=g::date) loop
  insert into public.weeks values(w);
  insert into public.weekly_results
  with d as (select author,day,least(sum(points),200) p,count(*) n from public.activities where day between w and w+6 group by 1,2),
  t as (select m.id,coalesce(sum(d.p),0)
    -(select coalesce(sum(x.points),0) from public.penalties x where x.user_id=m.id and x.day between w and w+6)
    +(select coalesce(sum(b.points),0) from public.bonuses() b where b.user_id=m.id and b.day between w and w+6) p,coalesce(sum(d.n),0) n
   from public.members m left join d on d.author=m.id group by m.id)
  select w,id,p,n,rank() over(order by p desc) from t;
 end loop;
end $$;
revoke execute on function check_weekly(uuid),on_weekly() from public,anon,authenticated;
revoke execute on function weekly_status(),weekly_task(date),weekly_amount(uuid,date,text),bonuses() from public,anon;
grant execute on function weekly_status(),weekly_task(date),weekly_amount(uuid,date,text),bonuses() to authenticated;
select check_weekly(id) from members;
commit;

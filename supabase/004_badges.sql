begin;
create table badges(code text primary key, category text not null, name text not null, description text not null, kind text not null, goal int not null, tier int not null);
insert into badges select c,cat,n,d,k,g,t from (values
 ('w1','WORKOUTS','First Workout','Prvý tréning','workouts',1,1),('w10','WORKOUTS','10 Workouts','10 tréningov','workouts',10,1),
 ('w25','WORKOUTS','25 Workouts','25 tréningov','workouts',25,2),('w50','WORKOUTS','50 Workouts','50 tréningov','workouts',50,2),('w100','WORKOUTS','100 Workouts','100 tréningov','workouts',100,3),
 ('s3','CONSISTENCY','3 Day Streak','3 dni po sebe','streak',3,1),('s7','CONSISTENCY','7 Day Streak','7 dní po sebe','streak',7,2),('s14','CONSISTENCY','14 Day Streak','14 dní po sebe','streak',14,2),('s30','CONSISTENCY','30 Day Streak','30 dní po sebe','streak',30,3),
 ('k5','DISTANCE','First 5 KM','Spolu 5 km','km',5,1),('k10','DISTANCE','10 KM Club','Spolu 10 km','km',10,1),('k50','DISTANCE','50 KM Club','Spolu 50 km','km',50,2),('k100','DISTANCE','100 KM Club','Spolu 100 km','km',100,2),('k500','DISTANCE','500 KM Club','Spolu 500 km','km',500,3),
 ('wc','LEADERBOARD','Weekly Champion','1. miesto v týždni','week',1,3),('mc','LEADERBOARD','Monthly Champion','1. miesto v mesiaci','month',1,3),
 ('w3','LEADERBOARD','Top 3 Weekly','Prvá trojka týždňa','week',3,2),('m3','LEADERBOARD','Top 3 Monthly','Prvá trojka mesiaca','month',3,2)) v(c,cat,n,d,k,g,t);
create table user_badges(user_id uuid references members on delete cascade, code text references badges, earned_day date not null, seen_at timestamptz, primary key(user_id,code));

-- Prepočíta všetky odznaky z aktivít. Rodina je malá, takže stačí jeden dopyt.
create function sync_badges() returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(77);
 with a as (select author,day,row_number() over w n,sum(km) over w total from public.activities window w as (partition by author order by day,id)),
 days as (select distinct author,day from public.activities),
 g as (select author,day,day-(row_number() over (partition by author order by day))::int grp from days),
 st as (select author,day,row_number() over (partition by author,grp order by day) len from g),
 daily as (select author,day,least(sum(points),200) p from public.activities group by 1,2),
 per as (select k,date_trunc(k,day)::date s,author,sum(p) p from daily,unnest(array['week','month']) k group by 1,2,3),
 ranked as (select *,rank() over (partition by k,s order by p desc) r,(s+('1 '||k)::interval)::date fin from per where p>0),
 ok as (
  select a.author u,b.code,a.day d from a join public.badges b on b.kind='workouts' and a.n=b.goal
  union all select a.author,b.code,min(a.day) from a join public.badges b on b.kind='km' and a.total>=b.goal group by 1,2
  union all select st.author,b.code,min(st.day) from st join public.badges b on b.kind='streak' and st.len>=b.goal group by 1,2
  -- obdobie je uzavreté, až keď sa doň už nedá nič dopísať (7 dní po konci)
  union all select x.author,b.code,min(x.fin-1) from ranked x join public.badges b on b.kind=x.k and x.r<=b.goal where x.fin+7<=public.today() group by 1,2),
 gone as (delete from public.user_badges ub where not exists(select 1 from ok where ok.u=ub.user_id and ok.code=ub.code))
 insert into public.user_badges(user_id,code,earned_day) select u,code,d from ok
 on conflict(user_id,code) do update set earned_day=excluded.earned_day;
end $$;
create function badges_trigger() returns trigger language plpgsql security definer set search_path='' as
$$ begin perform public.sync_badges(); return null; end $$;
create trigger badges_after after insert or update or delete on activities for each statement execute function badges_trigger();

alter table badges enable row level security; alter table user_badges enable row level security;
revoke all on badges,user_badges from anon,authenticated;
grant select on badges,user_badges to authenticated; grant update(seen_at) on user_badges to authenticated;
create policy r on badges for select using(is_member());
create policy r on user_badges for select using(is_member());
create policy u on user_badges for update using(is_member() and user_id=auth.uid()) with check(user_id=auth.uid());
revoke execute on function sync_badges() from public,anon; grant execute on function sync_badges() to authenticated,service_role;
select sync_badges();
commit;

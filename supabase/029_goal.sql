-- 029: Môj týždenný cieľ: bonus 40 b. a +10 b. za každý ďalší týždeň po sebe (najviac 80). Spusti raz, po 027.
begin;
alter table habit_prefs add goal_kind text not null default 'any' check(goal_kind in ('any','gym'));
create table goal_wins(user_id uuid references members on delete cascade, week date, day date not null, points int not null, primary key(user_id,week));
create table goal_skip(user_id uuid default auth.uid() references members on delete cascade, week date default date_trunc('week',public.today()::timestamp)::date, primary key(user_id,week));
alter table goal_wins enable row level security; alter table goal_skip enable row level security;
revoke all on goal_wins,goal_skip from anon,authenticated;
grant select on goal_wins to authenticated; grant select,insert,delete on goal_skip to authenticated;
create policy r on goal_wins for select using(is_member());
create policy r on goal_skip for select using(is_member());
create policy i on goal_skip for insert with check(is_member() and user_id=auth.uid() and week=date_trunc('week',public.today()::timestamp)::date);
create policy d on goal_skip for delete using(user_id=auth.uid() and week=date_trunc('week',public.today()::timestamp)::date);

-- Počet splnených dní v týždni. Silový cieľ: deň s tréningom od 30 min, plus najviac 1 kardio náhrada (30 min, bloky od 10 min).
create function goal_count(u uuid,w date,kind text) returns int language sql stable set search_path='' as $$
 with d as (select coalesce(bool_or(type='Gym' and minutes>=30),false) gym,
   coalesce(sum(minutes) filter(where type in ('Running','Walking','Cycling','Hiking') and minutes>=10),0)>=30 cardio,
   coalesce(sum(minutes),0)>=30 any_
  from public.activities where author=u and day between w and w+6 group by day)
 select (case when kind='gym' then count(*) filter(where gym)+least(1,count(*) filter(where cardio and not gym))
  else count(*) filter(where any_) end)::int from d $$;

create function goal_streak(u uuid,w date) returns int language plpgsql stable set search_path='' as $$
declare n int:=0; x date:=w-7;
begin
 loop
  if exists(select 1 from public.goal_wins where user_id=u and week=x) then n:=n+1;
  elsif not exists(select 1 from public.goal_skip where user_id=u and week=x) then return n; end if;
  x:=x-7;
 end loop;
end $$;

create function check_goal(u uuid,d date) returns void language plpgsql security definer set search_path='' as $$
declare w date:=date_trunc('week',d::timestamp)::date; p public.habit_prefs;
begin
 select * into p from public.habit_prefs where user_id=u;
 -- bonus až od cieľa 3 dni, aby sa nedal získať s cieľom 1
 if p.weekly_goal>=3 and public.goal_count(u,w,p.goal_kind)>=p.weekly_goal then
  insert into public.goal_wins values(u,w,least(public.today(),w+6),least(80,40+10*public.goal_streak(u,w))) on conflict do nothing;
 else delete from public.goal_wins where user_id=u and week=w; end if;
end $$;
create function on_goal() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='habit_prefs' then perform public.check_goal(new.user_id,public.today()); return null; end if;
 if tg_op<>'INSERT' then perform public.check_goal(old.author,old.day); end if;
 if tg_op<>'DELETE' then perform public.check_goal(new.author,new.day); end if;
 return null;
end $$;
create trigger goal_a after insert or update or delete on activities for each row execute function on_goal();
create trigger goal_p after insert or update of weekly_goal,goal_kind on habit_prefs for each row execute function on_goal();

create function goal_status(u uuid) returns table(done int,streak int,points int,sick boolean) language sql stable set search_path='' as $$
 with w as (select date_trunc('week',public.today()::timestamp)::date d)
 select public.goal_count(u,w.d,coalesce((select goal_kind from public.habit_prefs where user_id=u),'any')),
  public.goal_streak(u,w.d)+(select count(*)::int from public.goal_wins g where g.user_id=u and g.week=w.d),
  coalesce((select g.points from public.goal_wins g where g.user_id=u and g.week=w.d),0),
  exists(select 1 from public.goal_skip s where s.user_id=u and s.week=w.d) from w $$;

-- Od štvrtka pripomienka tomu, kto cieľ ešte nemá (raz za týždeň).
create function goal_remind() returns void language plpgsql security definer set search_path='' as $$
declare r record; w date:=date_trunc('week',public.today()::timestamp)::date;
begin
 if extract(isodow from public.today())<4 then return; end if;
 for r in select p.user_id,p.weekly_goal g,public.goal_count(p.user_id,w,p.goal_kind) n from public.habit_prefs p
  where p.weekly_goal>=3 and not exists(select 1 from public.goal_skip s where s.user_id=p.user_id and s.week=w) loop
  if r.n<r.g then perform public.notify(r.user_id,'challenges','goalrem:'||w,'Tvoj cieľ: '||r.n||' z '||r.g||'. Ešte to stíhaš!','habits'); end if;
 end loop;
end $$;
create or replace function auto_challenge() returns void language plpgsql security definer set search_path='' as $$
begin if public.is_member() then perform public.family_next(); perform public.goal_remind(); end if; end $$;
revoke execute on function check_goal(uuid,date),on_goal(),goal_remind() from public,anon,authenticated;
revoke execute on function goal_count(uuid,date,text),goal_streak(uuid,date),goal_status(uuid) from public,anon;
grant execute on function goal_count(uuid,date,text),goal_streak(uuid,date),goal_status(uuid) to authenticated;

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
  select l.user_id,l.day,l.points from public.daily_log l
  union all
  select g.user_id,g.day,g.points from public.goal_wins g) b(user_id,day,points)
 where public.scored(b.day) $$;
commit;

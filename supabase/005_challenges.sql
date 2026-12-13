begin;
create table challenges(id bigint generated always as identity primary key, family_id int not null default 1 references family,
 creator uuid default auth.uid() references members on delete set null,
 title text not null check(length(title) between 1 and 80), description text not null default '' check(length(description)<=500),
 goal numeric not null, unit text not null check(unit in ('km','workouts','steps','minutes')), starts date not null, ends date not null,
 check(ends>=starts and ends-starts<=366),
 check(goal>=case unit when 'km' then 50 when 'workouts' then 20 when 'steps' then 50000 else 500 end));
create table participants(challenge_id bigint references challenges on delete cascade, user_id uuid references members on delete cascade,
 joined_on date not null, left_on date, primary key(challenge_id,user_id));
create table weeks(week date primary key);
create table weekly_results(week date references weeks, user_id uuid references members on delete cascade, points bigint not null, activities bigint not null, place int not null, primary key(week,user_id));

-- Počíta sa od dňa pripojenia do dňa vystúpenia, vždy v rámci trvania výzvy.
create function challenge_rows() returns table(challenge_id bigint,user_id uuid,day date,amount numeric) language sql stable set search_path='' as $$
 select c.id,p.user_id,a.day,sum(case c.unit when 'km' then a.km when 'steps' then a.steps when 'minutes' then a.minutes else 1 end)::numeric
 from public.challenges c join public.participants p on p.challenge_id=c.id
 join public.activities a on a.author=p.user_id and a.day between greatest(c.starts,p.joined_on) and least(c.ends,coalesce(p.left_on,c.ends))
 group by 1,2,3 $$;

-- Uzamkne skončené týždne (pondelok až nedeľa, čas Europe/Bratislava).
create function close_weeks() returns void language plpgsql security definer set search_path='' as $$
declare w date;
begin
 perform pg_advisory_xact_lock(77);
 for w in select g::date from generate_series((select date_trunc('week',min(day)::timestamp) from public.activities),
   date_trunc('week',public.today()::timestamp)-interval '7 days',interval '7 days') g
   where not exists(select 1 from public.weeks x where x.week=g::date) loop
  insert into public.weeks values(w);
  insert into public.weekly_results
  with d as (select author,day,least(sum(points),200) p,count(*) n from public.activities where day between w and w+6 group by 1,2)
  select w,m.id,coalesce(sum(d.p),0),coalesce(sum(d.n),0),rank() over (order by coalesce(sum(d.p),0) desc)
  from public.members m left join d on d.author=m.id group by m.id;
 end loop;
end $$;
-- Uzamknutie prebehne ešte pred každou zmenou aktivít, takže neskorý zápis výsledok nezmení.
create function lock_first() returns trigger language plpgsql security definer set search_path='' as $$ begin perform public.close_weeks(); return null; end $$;
create trigger lock_weeks before insert or update or delete on activities for each statement execute function lock_first();

insert into badges values('fc','FAMILY','Family Goal','Splnená rodinná výzva','family',1,3);
create or replace function sync_badges() returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(77);
 perform public.close_weeks();
 with a as (select author,day,row_number() over w n,sum(km) over w total from public.activities window w as (partition by author order by day,id)),
 days as (select distinct author,day from public.activities),
 g as (select author,day,day-(row_number() over (partition by author order by day))::int grp from days),
 st as (select author,day,row_number() over (partition by author,grp order by day) len from g),
 daily as (select author,day,least(sum(points),200) p from public.activities group by 1,2),
 per as (select k,date_trunc(k,day)::date s,author,sum(p) p from daily,unnest(array['month']) k group by 1,2,3),
 ranked as (select *,rank() over (partition by k,s order by p desc) r,(s+('1 '||k)::interval)::date fin from per where p>0),
 ok as (
  select a.author u,b.code,a.day d from a join public.badges b on b.kind='workouts' and a.n=b.goal
  union all select a.author,b.code,min(a.day) from a join public.badges b on b.kind='km' and a.total>=b.goal group by 1,2
  union all select st.author,b.code,min(st.day) from st join public.badges b on b.kind='streak' and st.len>=b.goal group by 1,2
  -- obdobie je uzavreté, až keď sa doň už nedá nič dopísať (7 dní po konci)
  union all select x.author,b.code,min(x.fin-1) from ranked x join public.badges b on b.kind=x.k and x.r<=b.goal where x.fin+7<=public.today() group by 1,2
  union all select r.user_id,b.code,min(r.week)+6 from public.weekly_results r join public.badges b on b.kind='week' and r.place<=b.goal and r.points>0 group by 1,2
  union all select t.user_id,'fc',min(t.done) from (select cr.user_id,x.done from public.challenge_rows() cr join (
    select challenge_id,min(day) done from (select s.challenge_id,s.day,sum(s.amount) over (partition by s.challenge_id order by s.day) total from public.challenge_rows() s) q
    join public.challenges c on c.id=q.challenge_id where q.total>=c.goal group by 1) x on x.challenge_id=cr.challenge_id where cr.amount>0) t group by 1),
 gone as (delete from public.user_badges ub where not exists(select 1 from ok where ok.u=ub.user_id and ok.code=ub.code))
 insert into public.user_badges(user_id,code,earned_day) select u,code,d from ok
 on conflict(user_id,code) do update set earned_day=excluded.earned_day;
end $$;
create function join_challenge(c bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_member() or not exists(select 1 from public.challenges where id=c and ends>=public.today()) then raise exception 'K výzve sa nedá pripojiť'; end if;
 if exists(select 1 from public.participants where challenge_id=c and user_id=auth.uid()) then raise exception 'Vo výzve už si, alebo si z nej vystúpil'; end if;
 insert into public.participants values(c,auth.uid(),public.today()); perform public.sync_badges();
end $$;
create function leave_challenge(c bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_member() then raise exception 'Bez oprávnenia'; end if;
 update public.participants set left_on=public.today() where challenge_id=c and user_id=auth.uid() and left_on is null
  and exists(select 1 from public.challenges where id=c and ends>=public.today());
end $$;
create trigger badges_challenge after delete on challenges for each statement execute function badges_trigger();
alter table challenges enable row level security; alter table participants enable row level security;
alter table weeks enable row level security; alter table weekly_results enable row level security;
revoke all on challenges,participants,weeks,weekly_results from anon,authenticated;
grant select,delete on challenges to authenticated; grant insert(title,description,goal,unit,starts,ends) on challenges to authenticated;
grant select on participants,weeks,weekly_results to authenticated;
create policy r on challenges for select using(is_member());
create policy i on challenges for insert with check(is_member() and creator=auth.uid() and ends>=today());
create policy d on challenges for delete using(is_member() and (creator=auth.uid() or is_admin()));
create policy r on participants for select using(is_member());
create policy r on weeks for select using(is_member());
create policy r on weekly_results for select using(is_member());
revoke execute on function close_weeks(),join_challenge(bigint),leave_challenge(bigint) from public,anon;
grant execute on function join_challenge(bigint),leave_challenge(bigint) to authenticated;
select sync_badges();
commit;

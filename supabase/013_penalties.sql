-- Strhávanie bodov za nesplnené výzvy. Spusti raz, po 012.
begin;
create table penalties(id bigint generated always as identity primary key, user_id uuid not null references members on delete cascade,
 day date not null default today(), points int not null check(points>0), reason text not null, unique(user_id,reason));
alter table penalties enable row level security;
revoke all on penalties from anon,authenticated; grant select on penalties to authenticated;
create policy r on penalties for select using(is_member());
alter table challenges add penalized boolean not null default false;
-- staré výzvy sa spätne netrestajú
update challenges set penalized=true where ends+7<today();
alter table user_daily add started date;
update user_daily set started=today() where level is not null;

-- Týždenná automatická výzva: kto pri nesplnenom cieli nedal svoj diel, stráca 20 b.
-- 30-dňová výzva: nedokončená do 40 dní stojí 20 b.
create function apply_penalties() returns void language plpgsql security definer set search_path='' as $$
declare c public.challenges; total numeric; n int;
begin
 if not public.is_member() then return; end if;
 perform pg_advisory_xact_lock(80);
 -- čaká sa 7 dní, lebo aktivity sa dajú dopísať spätne
 for c in select * from public.challenges where creator is null and not penalized and ends+7<public.today() loop
  select coalesce(sum(amount),0) into total from public.challenge_rows() where challenge_id=c.id;
  select count(*) into n from public.participants where challenge_id=c.id;
  if total<c.goal then
   insert into public.penalties(user_id,points,reason)
   select p.user_id,20,'Nesplnená výzva '||c.title||' ('||c.starts||')' from public.participants p
   where p.challenge_id=c.id and (select coalesce(sum(r.amount),0) from public.challenge_rows() r where r.challenge_id=c.id and r.user_id=p.user_id) < c.goal/n
   on conflict do nothing;
  end if;
  update public.challenges set penalized=true where id=c.id;
 end loop;
 update public.user_daily set ended=true where not ended and started+40<public.today();
end $$;

-- Ukončená rozbehnutá 30-dňová výzva (výmena alebo vypršanie) stojí 20 b.
create function daily_penalty() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.ended and not old.ended and new.level is not null and new.done<30 then
  insert into public.penalties(user_id,points,reason)
  select new.user_id,20,'Nedokončená 30-dňová výzva '||t.title||' #'||new.id from public.daily_templates t where t.id=new.template_id on conflict do nothing;
 end if;
 return new;
end $$;
create trigger daily_fail after update on user_daily for each row execute function daily_penalty();
create or replace function daily_start(lvl int) returns void language sql security definer set search_path='' as
$$ update public.user_daily set level=lvl,started=public.today() where user_id=auth.uid() and not ended and level is null and public.is_member() $$;

create or replace function leaderboard(period text) returns table(user_id uuid,points bigint,activities bigint,minutes bigint,km numeric,steps bigint)
language sql stable set search_path='' as $$
 with s as (select case period when 'all' then date '2000-01-01' when 'month' then date_trunc('month',public.today())::date else date_trunc('week',public.today())::date end d),
 d as (select a.author,a.day,least(sum(a.points),200) p,count(*) n,sum(a.minutes) m,sum(a.km) k,sum(a.steps) s
  from public.activities a,s where a.day>=s.d group by 1,2)
 select m.id,(coalesce(sum(d.p),0)-(select coalesce(sum(x.points),0) from public.penalties x,s where x.user_id=m.id and x.day>=s.d))::bigint,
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
  with d as (select author,day,least(sum(points),200) p,count(*) n from public.activities where day between w and w+6 group by 1,2)
  select w,m.id,coalesce(sum(d.p),0)-(select coalesce(sum(x.points),0) from public.penalties x where x.user_id=m.id and x.day between w and w+6),coalesce(sum(d.n),0),rank() over (order by coalesce(sum(d.p),0)-(select coalesce(sum(x.points),0) from public.penalties x where x.user_id=m.id and x.day between w and w+6) desc)
  from public.members m left join d on d.author=m.id group by m.id;
 end loop;
end $$;
create or replace function daily_tick() returns void language plpgsql security definer set search_path='' as $$
declare r public.user_daily;
begin
 if not public.is_member() then return; end if;
 update public.user_daily set done=done+1, last_done=public.today(), ended=(done+1>=30)
  where user_id=auth.uid() and not ended and level is not null and (last_done is null or last_done<public.today()) returning * into r;
 if r.ended then
  insert into public.posts(author,category,caption) select auth.uid(),'Other','Mám za sebou 30-dňovú výzvu: '||title from public.daily_templates where id=r.template_id;
  perform public.daily_ready();
 end if;
end $$;
create or replace function on_event() returns trigger language plpgsql security definer set search_path='' as $$
declare p record; m record; pct int; total numeric;
begin
 -- Pozor: NEW.user_id neexistuje v tabuľke comments, preto každá tabuľka dostane vlastnú vetvu.
 if tg_table_name='likes' then
  select id,author,activity_id into p from public.posts where id=new.post_id;
  if p.author<>new.user_id then
   perform public.notify(p.author,'likes','like:'||p.id||':'||new.user_id,public.nm(new.user_id)||case when p.activity_id is null then ' dal(a) like tvojmu príspevku' else ' reagoval(a) na tvoju aktivitu' end,'post/'||p.id);
  end if;
 elsif tg_table_name='comments' then
  select id,author,activity_id into p from public.posts where id=new.post_id;
  if p.author<>new.author then
   perform public.notify(p.author,'comments','comment:'||new.id,public.nm(new.author)||' komentoval(a) tvoj príspevok','post/'||p.id);
  end if;
 elsif tg_table_name='reactions' then
  select author into p from public.messages where id=new.message_id;
  if p.author<>new.user_id then perform public.notify(p.author,'reactions','react:'||new.message_id||':'||new.user_id,public.nm(new.user_id)||' reagoval(a) na tvoju správu '||new.emoji,'chat'); end if;
 elsif tg_table_name='messages' then
  for m in select id from public.members where id<>new.author loop perform public.notify(m.id,'chat','chat','Nová správa od '||public.nm(new.author),'chat'); end loop;
 elsif tg_table_name='participants' then
  select creator,title into p from public.challenges where id=new.challenge_id;
  if p.creator<>new.user_id then perform public.notify(p.creator,'challenges','join:'||new.challenge_id||':'||new.user_id,public.nm(new.user_id)||' sa pridal(a) k výzve '||p.title,'ch/family'); end if;
 elsif tg_table_name='user_badges' then
  perform public.notify(new.user_id,'achievements','badge:'||new.code,'Nový odznak: '||(select name from public.badges where code=new.code),'me');
 elsif tg_table_name='weekly_results' then
  if new.place=1 and new.points>0 and new.week>=public.today()-14 then
   for m in select id from public.members loop perform public.notify(m.id,'weekly','week:'||new.week||':'||new.user_id,'Víťaz týždňa: '||public.nm(new.user_id)||' ('||new.points||' b.)','ch/weekly'); end loop;
  end if;
 elsif tg_table_name='activities' then
  for p in select c.id,c.title,c.goal from public.challenges c where c.ends>=public.today()-7 loop
   select coalesce(sum(amount),0) into total from public.challenge_rows() r where r.challenge_id=p.id;
   foreach pct in array array[25,50,75,100] loop
    if total>=p.goal*pct/100 then
     for m in select user_id id from public.participants where challenge_id=p.id loop
      perform public.notify(m.id,'challenges','ms:'||p.id||':'||pct,case when pct=100 then 'Výzva '||p.title||' je splnená!' else p.title||': '||pct||' % cieľa' end,'ch/family');
     end loop;
    end if;
   end loop;
  end loop;
 end if;
 return null;
end $$;
revoke execute on function apply_penalties(),daily_penalty() from public,anon;
grant execute on function apply_penalties() to authenticated;
commit;

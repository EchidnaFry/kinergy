-- 026: výzva trvá 10 dní namiesto 30, stupňuje sa 3x rýchlejšie. Spusti raz, až po 025.
-- Bonus za dokončenie: 20 / 25 / 35 / 50 b. Nedokončená do 15 dní stojí 20 b.
begin;
do $$ begin
 if (select step from public.daily_templates where title='Drepy')=1 then
  update public.daily_templates set step=step*3;
  -- Rozbehnuté výzvy dostanú novú lehotu, aby za skrátenie nikto nedostal trest.
  update public.user_daily set started=public.today() where not ended and level is not null;
 end if;
end $$;

create or replace function daily_tick() returns void language plpgsql security definer set search_path='' as $$
declare r public.user_daily;
begin
 if not public.is_member() then return; end if;
 update public.user_daily set done=done+1, last_done=public.today(), ended=(done+1>=10)
  where user_id=auth.uid() and not ended and level is not null and (last_done is null or last_done<public.today()) returning * into r;
 if r.id is null then return; end if;
 insert into public.daily_log(user_id,day,daily_id,points)
  values(auth.uid(),public.today(),r.id,(array[5,8,12,20])[r.level]+case when r.ended then (array[20,25,35,50])[r.level] else 0 end)
  on conflict do nothing;
 if r.ended then
  insert into public.posts(author,category,caption) select auth.uid(),'Other','Mám za sebou 10-dňovú výzvu: '||title from public.daily_templates where id=r.template_id;
  perform public.daily_ready();
 end if;
end $$;

create or replace function daily_penalty() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.ended and not old.ended and new.level is not null and new.done<10 then
  insert into public.penalties(user_id,points,reason)
  select new.user_id,20,'Nedokončená 10-dňová výzva '||t.title||' #'||new.id from public.daily_templates t where t.id=new.template_id on conflict do nothing;
 end if;
 return new;
end $$;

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
 update public.user_daily set ended=true where not ended and started+15<public.today();
end $$;
commit;

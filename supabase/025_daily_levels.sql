-- 025: 30-dňová výzva: úroveň Extrém a body podľa úrovne. Spusti raz, až po 024.
-- Za deň: ľahká 5, stredná 8, ťažká 12, extrém 20 b. Bonus za dokončenie: 50 / 70 / 100 / 150 b.
begin;
alter table user_daily drop constraint user_daily_level_check;
alter table user_daily add constraint user_daily_level_check check(level between 1 and 4);

create or replace function daily_tick() returns void language plpgsql security definer set search_path='' as $$
declare r public.user_daily;
begin
 if not public.is_member() then return; end if;
 update public.user_daily set done=done+1, last_done=public.today(), ended=(done+1>=30)
  where user_id=auth.uid() and not ended and level is not null and (last_done is null or last_done<public.today()) returning * into r;
 if r.id is null then return; end if;
 insert into public.daily_log(user_id,day,daily_id,points)
  values(auth.uid(),public.today(),r.id,(array[5,8,12,20])[r.level]+case when r.ended then (array[50,70,100,150])[r.level] else 0 end)
  on conflict do nothing;
 if r.ended then
  insert into public.posts(author,category,caption) select auth.uid(),'Other','Mám za sebou 30-dňovú výzvu: '||title from public.daily_templates where id=r.template_id;
  perform public.daily_ready();
 end if;
end $$;
commit;

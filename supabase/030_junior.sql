-- 030: junior režim: bez trestných bodov, bez úrovne Extrém, týždenná úloha na 60 %. Spusti raz, po 027.
begin;
alter table members add junior boolean not null default false;
grant update(junior) on members to authenticated;
create function is_junior(u uuid) returns boolean language sql stable set search_path='' as $$
 select coalesce((select junior from public.members where id=u),false) $$;
create function task_goal(u uuid,g numeric) returns numeric language sql stable set search_path='' as $$
 select case when public.is_junior(u) then ceil(g*0.6) else g end $$;
revoke execute on function is_junior(uuid),task_goal(uuid,numeric) from public,anon;
grant execute on function is_junior(uuid),task_goal(uuid,numeric) to authenticated;

create function junior_no_penalty() returns trigger language plpgsql security definer set search_path='' as $$
begin if public.is_junior(new.user_id) then return null; end if; return new; end $$;
create trigger junior_p before insert on penalties for each row execute function junior_no_penalty();
create function junior_level() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.level=4 and old.level is distinct from 4 and public.is_junior(new.user_id) then raise exception 'V junior režime úroveň Extrém nie je'; end if;
 return new;
end $$;
create trigger junior_l before update on user_daily for each row execute function junior_level();

create or replace function check_weekly(u uuid) returns void language plpgsql security definer set search_path='' as $$
declare w date:=date_trunc('week',public.today())::date; t record;
begin
 select * into t from public.weekly_task(w);
 if public.weekly_amount(u,w,t.unit)>=public.task_goal(u,t.goal) then
  insert into public.weekly_wins(week,user_id) select w,id from public.members where id=u on conflict do nothing;
 else delete from public.weekly_wins where week=w and user_id=u; end if;
end $$;

create or replace function weekly_status() returns table(title text,unit text,goal numeric,user_id uuid,amount numeric,place bigint) language sql stable set search_path='' as $$
 with w as (select date_trunc('week',public.today())::date d),
 p as (select x.user_id,rank() over(order by x.finished_at) place from public.weekly_wins x,w where x.week=w.d)
 select t.title,t.unit,public.task_goal(m.id,t.goal),m.id,public.weekly_amount(m.id,w.d,t.unit),p.place
 from w cross join lateral public.weekly_task(w.d) t cross join public.members m left join p on p.user_id=m.id order by p.place,5 desc $$;

create function junior_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin perform public.check_weekly(new.id); return null; end $$;
create trigger junior_c after update of junior on members for each row execute function junior_changed();
revoke execute on function junior_no_penalty(),junior_level(),junior_changed() from public,anon,authenticated;
commit;

-- Osobné 30-dňové výzvy. Spusti raz, po 009.
begin;
create table daily_templates(id int generated always as identity primary key, title text not null unique, unit text not null, base numeric not null, step numeric not null);
insert into daily_templates(title,unit,base,step) values
('Drepy','opakovaní',15,1),('Kliky (pokojne na kolenách)','opakovaní',5,0.6),('Plank','sekúnd',20,2),('Brušáky','opakovaní',10,1),
('Výpady','opakovaní',10,0.8),('Mostík na zadok','opakovaní',12,1),('Strečing','minút',5,0.2),('Prechádzka','minút',15,0.8),
('Skákacie panáky','opakovaní',20,1.5),('Sed pri stene','sekúnd',20,1.5),('Superman na chrbát','opakovaní',8,0.6),('Výpony na špičky','opakovaní',15,1.5),
('Horolezec','opakovaní',10,1),('Vysoké kolená','sekúnd',20,1.5),('Rovnováha na jednej nohe','sekúnd',20,1.5),('Tricepsové kliky o stoličku','opakovaní',6,0.5),
('Pokojné dýchanie','minút',3,0.2),('Svižná chôdza alebo beh','minút',10,0.7);
create table user_daily(id bigint generated always as identity primary key, user_id uuid not null references members on delete cascade,
 template_id int not null references daily_templates, level int check(level between 1 and 3), done int not null default 0, last_done date, ended boolean not null default false);
create unique index user_daily_active on user_daily(user_id) where not ended;
alter table daily_templates enable row level security; alter table user_daily enable row level security;
revoke all on daily_templates,user_daily from anon,authenticated;
grant select on daily_templates,user_daily to authenticated;
create policy r on daily_templates for select using(is_member());
create policy r on user_daily for select using(is_member());

-- Pripraví výzvu, ak žiadna nebeží. Najprv sa vystriedajú všetky, až potom sa opakuje.
create function daily_ready() returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_member() then return; end if;
 perform pg_advisory_xact_lock(79);
 if exists(select 1 from public.user_daily where user_id=auth.uid() and not ended) then return; end if;
 insert into public.user_daily(user_id,template_id)
 select auth.uid(),t.id from public.daily_templates t left join public.user_daily u on u.template_id=t.id and u.user_id=auth.uid()
 group by t.id order by count(u.id), coalesce(max(u.id),0), random() limit 1;
end $$;
create function daily_start(lvl int) returns void language sql security definer set search_path='' as
$$ update public.user_daily set level=lvl where user_id=auth.uid() and not ended and level is null and public.is_member() $$;
create function daily_swap() returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_member() then return; end if;
 update public.user_daily set ended=true where user_id=auth.uid() and not ended;
 perform public.daily_ready();
end $$;
-- Jeden deň výzvy za kalendárny deň. Vynechaný deň výzvu nezruší.
create function daily_tick() returns void language plpgsql security definer set search_path='' as $$
declare r public.user_daily;
begin
 if not public.is_member() then return; end if;
 update public.user_daily set done=done+1, last_done=public.today(), ended=(done+1>=30)
  where user_id=auth.uid() and not ended and level is not null and (last_done is null or last_done<public.today()) returning * into r;
 if r.ended then
  insert into public.posts(author,category,caption) select auth.uid(),'Other','🏆 Mám za sebou 30-dňovú výzvu: '||title from public.daily_templates where id=r.template_id;
  perform public.daily_ready();
 end if;
end $$;
revoke execute on function daily_ready(),daily_start(int),daily_swap(),daily_tick() from public,anon;
grant execute on function daily_ready(),daily_start(int),daily_swap(),daily_tick() to authenticated;
commit;

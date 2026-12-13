begin;
create table habit_prefs(user_id uuid primary key default auth.uid() references members on delete cascade,
 habits text[] not null default '{}', weekly_goal int check(weekly_goal between 1 and 7));
create table habit_log(user_id uuid not null default auth.uid() references members on delete cascade, day date not null default public.today(),
 habit text not null check(habit in ('smoke','alcohol','fastfood','water','sleep','rest')), done boolean not null, primary key(user_id,day,habit));
create table cheers(from_user uuid not null default auth.uid() references members on delete cascade, to_user uuid not null references members on delete cascade,
 day date not null default public.today(), msg text not null check(msg in ('Poď, dáš to!','Super práca!')), primary key(from_user,to_user,day), check(from_user<>to_user));
alter table habit_prefs enable row level security; alter table habit_log enable row level security; alter table cheers enable row level security;
revoke all on habit_prefs,habit_log,cheers from anon,authenticated;
grant select,insert,update on habit_prefs,habit_log to authenticated; grant delete on habit_log to authenticated; grant select,insert on cheers to authenticated;
create policy r on habit_prefs for select using(is_member());
create policy w on habit_prefs for all using(is_member() and user_id=auth.uid()) with check(user_id=auth.uid());
create policy r on habit_log for select using(is_member());
create policy w on habit_log for all using(is_member() and user_id=auth.uid() and day>=public.today()-1) with check(user_id=auth.uid() and day between public.today()-1 and public.today());
create policy r on cheers for select using(is_member() and auth.uid() in (from_user,to_user));
create policy i on cheers for insert with check(is_member() and from_user=auth.uid() and day=public.today());

-- Najviac 2 dni oddychu v týždni.
create function rest_limit() returns trigger language plpgsql set search_path='' as $$
begin
 if new.habit='rest' and (select count(*) from public.habit_log where user_id=new.user_id and habit='rest' and day<>new.day
   and date_trunc('week',day::timestamp)=date_trunc('week',new.day::timestamp))>=2
 then raise exception 'V jednom týždni sú najviac 2 dni oddychu'; end if;
 return new;
end $$;
create trigger rest before insert or update on habit_log for each row execute function rest_limit();

create function on_cheer() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform public.notify(new.to_user,'cheer','cheer:'||new.from_user||':'||new.day,public.nm(new.from_user)||': '||new.msg,'habits');
 return null;
end $$;
create trigger n after insert on cheers for each row execute function on_cheer();

-- Večerná pripomienka (20:00 až 22:00) pre tých, čo si zapli návyky a dnes nič nezapísali.
create function evening_reminder() returns void language plpgsql security definer set search_path='' as $$
begin
 if extract(hour from now() at time zone 'Europe/Bratislava') not in (20,21) then return; end if;
 perform public.notify(p.user_id,'reminder','remind:'||public.today(),'Nezabudni si odkliknúť dnešné návyky','habits') from public.habit_prefs p
  where (cardinality(p.habits)>0 or p.weekly_goal is not null)
  and not exists(select 1 from public.habit_log l where l.user_id=p.user_id and l.day=public.today())
  and not exists(select 1 from public.activities a where a.author=p.user_id and a.day=public.today());
end $$;
revoke execute on function evening_reminder() from public,anon,authenticated;
do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
  perform cron.schedule('kinergy-reminder','*/30 * * * *','select public.evening_reminder()');
 end if;
end $$;
commit;

begin;
alter table activities add start_time time,
 add source text not null default 'manual' check(source in ('manual','apple_health','health_connect','strava','garmin','other')),
 add provider text, add external_id text, add synced_at timestamptz,
 add sync_status text not null default 'none' check(sync_status in ('none','pending','synced','error')),
 add check(source='manual' or external_id is not null);
create unique index activities_external on activities(author,source,external_id) where external_id is not null;
alter table activities drop constraint activities_author_type_day_minutes_km_steps_key;
alter table activities add constraint activities_same unique nulls not distinct(author,type,day,start_time,minutes,km,steps);

-- Jediné miesto s bodovaním: platí pre ručné aj importované aktivity.
create function activity_points(t text,m int,k numeric,s int) returns int language sql immutable as $$
 select round(case t when 'Gym' then least(m,90) when 'Running' then least(k*10,150)
  when 'Walking' then least(greatest(k*4,s*0.003),80) when 'Cycling' then least(k*3,150)
  when 'Hiking' then least(m*0.4+k*4,150) else least(m*0.7,60) end)::int $$;
alter table activities drop column points;
alter table activities add points int generated always as (activity_points(type,minutes,km,steps)) stored;

create function overlaps_activity(who uuid,d date,t time,m int,skip bigint) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.activities a where a.author=who and a.id is distinct from skip and a.start_time is not null
  and a.day+a.start_time < d+t+make_interval(mins=>m) and d+t < a.day+a.start_time+make_interval(mins=>a.minutes)) $$;
create function no_overlap() returns trigger language plpgsql set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtext(new.author::text));
 if new.start_time is not null and public.overlaps_activity(new.author,new.day,new.start_time,new.minutes,new.id)
 then raise exception 'V tomto čase už máš zapísanú inú aktivitu'; end if;
 return new;
end $$;
create trigger overlap_check before insert or update of day,start_time,minutes on activities for each row execute function no_overlap();

-- Náhľad pred importom: body a či už aktivita existuje.
create function preview_activity(t text,d date,st time,m int,k numeric,s int,src text,ext text)
returns table(points int,duplicate boolean) language sql stable set search_path='' as $$
 select public.activity_points(t,m,k,s), public.overlaps_activity(auth.uid(),d,st,m,null)
  or exists(select 1 from public.activities a where a.author=auth.uid() and a.source=src and a.external_id=ext) $$;

-- Prepojené účty. Prístupové tokeny sem NEPATRIA, budú len na serveri.
create table external_accounts(id bigint generated always as identity primary key,
 user_id uuid not null references members on delete cascade,
 provider text not null check(provider in ('apple_health','health_connect','strava','garmin','other')),
 external_user_id text, connected_at timestamptz not null default now(), last_sync_at timestamptz,
 unique(user_id,provider));
alter table external_accounts enable row level security;
revoke all on external_accounts from anon,authenticated;
grant select,delete on external_accounts to authenticated;
create policy r on external_accounts for select using(is_member() and user_id=auth.uid());
create policy d on external_accounts for delete using(is_member() and user_id=auth.uid());

-- Klient zapisuje len ručné aktivity; zdroj a externé údaje smie nastaviť iba server.
grant insert(start_time), update(start_time) on activities to authenticated;
grant select,insert,update,delete on activities,external_accounts to service_role;
drop policy u on activities;
create policy u on activities for update using(is_member() and author=auth.uid() and source='manual') with check(author=auth.uid());
commit;

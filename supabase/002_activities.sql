begin;
create table activities(id bigint generated always as identity primary key,
 family_id int not null default 1 references family,
 author uuid not null default auth.uid() references members on delete cascade,
 client_id uuid not null unique,
 type text not null check(type in ('Gym','Running','Walking','Cycling','Hiking','Other')),
 day date not null,
 minutes int not null check(minutes between 1 and 600),
 km numeric(5,2) not null default 0 check(km between 0 and 250),
 steps int not null default 0 check(steps between 0 and 60000),
 note text not null default '' check(length(note)<=2000), photo text,
 points int generated always as (round(case type
  when 'Gym' then least(minutes,90)
  when 'Running' then least(km*10,150)
  when 'Walking' then least(greatest(km*4,steps*0.003),80)
  when 'Cycling' then least(km*3,150)
  when 'Hiking' then least(minutes*0.4+km*4,150)
  else least(minutes*0.7,60) end)::int) stored,
 unique(author,type,day,minutes,km,steps),
 check(type not in ('Running','Cycling') or km>0),
 check(type<>'Walking' or km>0 or steps>0),
 check(km <= minutes*case type when 'Running' then 0.35 when 'Cycling' then 0.8 else 0.15 end),
 check(steps <= minutes*200));

alter table posts add activity_id bigint unique references activities on delete cascade;
alter table posts alter photo drop not null;
alter table posts add check(photo is not null or activity_id is not null);
drop policy i on posts;
create policy i on posts for insert with check(is_member() and author=auth.uid() and activity_id is null);
drop policy d on posts;
create policy d on posts for delete using(is_member() and activity_id is null and (author=auth.uid() or is_admin()));

create function today() returns date language sql stable as $$ select (now() at time zone 'Europe/Bratislava')::date $$;
create function check_day() returns trigger language plpgsql set search_path='' as $$
begin
 if (tg_op='INSERT' or new.day<>old.day) and (new.day>public.today() or new.day<public.today()-7)
 then raise exception 'Aktivitu možno zapísať najviac 7 dní dozadu'; end if;
 return new;
end $$;
create trigger day_check before insert or update on activities for each row execute function check_day();

create function to_feed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.posts(author,category,caption,photo,activity_id) values(new.author,new.type,new.note,new.photo,new.id)
 on conflict(activity_id) do update set category=excluded.category,caption=excluded.caption,photo=excluded.photo;
 return new;
end $$;
create trigger feed after insert or update on activities for each row execute function to_feed();

alter table activities enable row level security;
revoke all on activities from anon,authenticated;
grant select,delete on activities to authenticated;
grant insert(client_id,type,day,minutes,km,steps,note,photo), update(type,day,minutes,km,steps,note,photo) on activities to authenticated;
create policy r on activities for select using(is_member());
create policy i on activities for insert with check(is_member() and author=auth.uid());
create policy u on activities for update using(is_member() and author=auth.uid()) with check(author=auth.uid());
create policy d on activities for delete using(is_member() and (author=auth.uid() or is_admin()));

-- Skóre sa neukladá, vždy sa počíta z aktivít. Denný strop je 200 bodov.
create function leaderboard(period text) returns table(user_id uuid,points bigint,activities bigint,minutes bigint,km numeric,steps bigint)
language sql stable set search_path='' as $$
 with d as (select a.author,a.day,least(sum(a.points),200) p,count(*) n,sum(a.minutes) m,sum(a.km) k,sum(a.steps) s
  from public.activities a
  where period='all' or a.day>=date_trunc(case period when 'month' then 'month' else 'week' end,public.today())::date
  group by 1,2)
 select m.id,coalesce(sum(d.p),0)::bigint,coalesce(sum(d.n),0)::bigint,coalesce(sum(d.m),0)::bigint,coalesce(sum(d.k),0),coalesce(sum(d.s),0)::bigint
 from public.members m left join d on d.author=m.id group by m.id order by 2 desc,m.id $$;
update storage.buckets set file_size_limit=2097152 where id='photos';
commit;

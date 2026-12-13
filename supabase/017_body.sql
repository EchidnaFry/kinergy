begin;
create table body_profiles(user_id uuid primary key default auth.uid() references members on delete cascade,
 sex text not null check(sex in ('m','f')), birth_year int not null check(birth_year between 1900 and 2100),
 height int not null check(height between 120 and 230), compete boolean not null default false);
create table measurements(user_id uuid not null default auth.uid() references members on delete cascade,
 day date not null default public.today() check(day>=date '2000-01-01'),
 weight numeric(4,1) check(weight between 35 and 300),
 neck numeric(4,1), shoulders numeric(4,1), chest numeric(4,1), belly numeric(4,1), waist numeric(4,1), hips numeric(4,1),
 bicep_l numeric(4,1), bicep_r numeric(4,1), forearm_l numeric(4,1), forearm_r numeric(4,1),
 thigh_l numeric(4,1), thigh_r numeric(4,1), calf_l numeric(4,1), calf_r numeric(4,1),
 primary key(user_id,day),
 check(least(neck,shoulders,chest,belly,waist,hips,bicep_l,bicep_r,forearm_l,forearm_r,thigh_l,thigh_r,calf_l,calf_r)>=10));

alter table body_profiles enable row level security; alter table measurements enable row level security;
revoke all on body_profiles,measurements from anon,authenticated;
grant select,insert,update,delete on body_profiles,measurements to authenticated;
create policy r on body_profiles for select using(is_member());
create policy w on body_profiles for all using(is_member() and user_id=auth.uid()) with check(is_member() and user_id=auth.uid());
create policy r on measurements for select using(is_member());
create policy w on measurements for all using(is_member() and user_id=auth.uid()) with check(is_member() and user_id=auth.uid());

-- Kalórie: MET x váha x hodiny. Váha platná v deň aktivity (inak prvá známa).
alter table activities add intensity text not null default 'medium' check(intensity in ('light','medium','hard')), add kcal int;
grant insert(intensity), update(intensity) on activities to authenticated;
create function set_kcal() returns trigger language plpgsql security definer set search_path='' as $$
declare w numeric; met numeric[];
begin
 select weight into w from public.measurements where user_id=new.author and weight is not null
  order by (day<=new.day) desc, case when day<=new.day then new.day-day else day-new.day end limit 1;
 met := case new.type when 'Gym' then array[3.5,5,6] when 'Running' then array[7,9.8,11.5]
  when 'Walking' then array[2.8,3.5,5] when 'Cycling' then array[4,6.8,10]
  when 'Hiking' then array[4.5,6,7.8] else array[3,5,7] end;
 new.kcal := round(met[array_position(array['light','medium','hard'],new.intensity)]*w*new.minutes/60);
 return new;
end $$;
create trigger kcal before insert or update of type,minutes,day,intensity on activities for each row execute function set_kcal();

-- Chudnutie v %: len kto sa zapojil. Ráta sa najviac 1 % za týždeň a nič pod BMI 18,5.
create function weight_board() returns table(user_id uuid,kg numeric,pct numeric) language sql stable set search_path='' as $$
 with w as (select m.user_id,(array_agg(m.weight order by m.day))[1] a,(array_agg(m.weight order by m.day desc))[1] b,
   max(m.day)-min(m.day) d from public.measurements m where m.weight is not null group by 1 having count(*)>1)
 select w.user_id, w.a-w.b,
  round(least((w.a-greatest(w.b,least(w.a,18.5*(p.height/100.0)^2)))/w.a*100, greatest(w.d/7.0,1)),1)
 from w join public.body_profiles p on p.user_id=w.user_id and p.compete order by 3 desc,1 $$;
commit;

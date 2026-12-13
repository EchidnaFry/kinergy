-- Automatická týždenná rodinná výzva. Spusti raz v Supabase SQL Editore.
begin;
create table challenge_templates(id int generated always as identity primary key, title text not null unique,
 unit text not null check(unit in ('km','workouts','steps','minutes')), per_person numeric not null);
insert into challenge_templates(title,unit,per_person) values
('Cesta k Tatrám','km',20),('Pozdĺž Dunaja','km',25),('Lov na západ slnka','km',15),('Objavitelia okolia','km',18),('Rodinná expedícia','km',30),('Víkendoví tuláci','km',22),
('Míľa za míľou','steps',45000),('Schody do neba','steps',55000),('Prechádzkový maratón','steps',60000),('Stopári','steps',50000),('Krok sun krok','steps',40000),('Neposedné nohy','steps',65000),
('Hodina pre seba','minutes',150),('Pohybový ohňostroj','minutes',200),('Gauč má voľno','minutes',180),('Zahrejme motory','minutes',120),('Energia na plný plyn','minutes',240),('Potíme sa spolu','minutes',210),
('Séria bez výhovoriek','workouts',4),('Tréningová reťaz','workouts',5),('Malé kroky, veľká vec','workouts',3),('Liga vytrvalcov','workouts',6);
create table auto_weeks(week date primary key, template_id int not null references challenge_templates);
alter table challenge_templates enable row level security; alter table auto_weeks enable row level security;
revoke all on challenge_templates,auto_weeks from anon,authenticated;

create function auto_challenge() returns void language plpgsql security definer set search_path='' as $$
declare w date := date_trunc('week',public.today()::timestamp)::date; t public.challenge_templates; n int; g numeric; c bigint;
begin
 if not public.is_member() then return; end if;
 perform pg_advisory_xact_lock(78);
 if exists(select 1 from public.auto_weeks where week=w) then return; end if;
 -- náhodná šablóna, ktorá nebola v posledných 8 týždňoch
 select * into t from public.challenge_templates where id not in
  (select template_id from public.auto_weeks order by week desc limit 8) order by random() limit 1;
 select count(*) into n from public.members m join auth.users u on u.id=m.id where u.email_confirmed_at is not null;
 g := round(t.per_person*n*(0.8+random()*0.4)::numeric);
 g := greatest(g, case t.unit when 'km' then 50 when 'workouts' then 20 when 'steps' then 50000 else 500 end);
 insert into public.challenges(creator,title,description,goal,unit,starts,ends)
  values(null,t.title,'Automatická výzva na tento týždeň.',g,t.unit,w,w+6) returning id into c;
 insert into public.participants select c,m.id,w from public.members m join auth.users u on u.id=m.id where u.email_confirmed_at is not null;
 insert into public.auto_weeks values(w,t.id);
end $$;
revoke execute on function auto_challenge() from public,anon;
grant execute on function auto_challenge() to authenticated;
commit;

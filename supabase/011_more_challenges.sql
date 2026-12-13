-- Ďalšie výzvy s popismi. Spusti raz, až po 010.
begin;
alter table challenge_templates add description text not null default 'Automatická výzva na tento týždeň.';
insert into challenge_templates(title,unit,per_person,description) values
('Hýb sa každý deň','workouts',7,'Cieľ: každý deň aspoň jeden pohyb. Ráta sa aj prechádzka.'),
('Sedemdňový reštart','workouts',5,'Týždeň na rozbehnutie. Krátke aktivity sa počítajú tiež.'),
('Jedna rodina, jeden cieľ','minutes',180,'Všetky minúty idú do spoločného súčtu.'),
('Od chôdze k behu','km',18,'Začni chôdzou a skús pridať pár úsekov behu.'),
('Maratón po kúskoch','km',21,'Polmaratón na osobu, rozložený na celý týždeň.'),
('Cyklistická stovka','km',40,'Sadnite na bicykle a nazbierajte kilometre.'),
('Vrcholový týždeň','steps',55000,'Vyrazte na kopec alebo dlhú túru.'),
('Prekonaj minulý týždeň','minutes',200,'Skús nazbierať viac ako minule.'),
('Parťáci v pohybe','workouts',4,'Nájdi si v rodine parťáka a cvičte spolu.'),
('Ráno rozhýbať','minutes',140,'Pár minút ráno a deň má iný začiatok.'),
('Večerné prechádzky','steps',45000,'Po večeri von, aspoň na chvíľu.'),
('Víkendová výprava','km',25,'Naplánujte spoločný výlet.');
create or replace function auto_challenge() returns void language plpgsql security definer set search_path='' as $$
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
  values(null,t.title,t.description,g,t.unit,w,w+6) returning id into c;
 insert into public.participants select c,m.id,w from public.members m join auth.users u on u.id=m.id where u.email_confirmed_at is not null;
 insert into public.auto_weeks values(w,t.id);
end $$;
commit;

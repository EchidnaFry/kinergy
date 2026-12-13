begin;
-- Týždeň pondelok až nedeľa, počíta sa naživo (aj to, čo sa dopíše po odoslaní upozornenia).
create function week_report(w date) returns table(user_id uuid,points bigint,activities bigint,minutes bigint,km numeric,kcal bigint,kg numeric)
language sql stable set search_path='' as $$
 with d as (select a.author,a.day,least(sum(a.points),200) p,count(*) n,sum(a.minutes) m,sum(a.km) k,sum(a.kcal) c
  from public.activities a where a.day between w and w+6 group by 1,2),
 t as (select m.id,coalesce(sum(d.p),0) p,coalesce(sum(d.n),0) n,coalesce(sum(d.m),0) mi,coalesce(sum(d.k),0) k,coalesce(sum(d.c),0) c
  from public.members m left join d on d.author=m.id group by m.id)
 select t.id,(t.p-(select coalesce(sum(x.points),0) from public.penalties x where x.user_id=t.id and x.day between w and w+6)
   +(select coalesce(sum(b.points),0) from public.bonuses() b where b.user_id=t.id and b.day between w and w+6))::bigint,
  t.n::bigint,t.mi::bigint,t.k,t.c::bigint,
  (select x.weight from public.measurements x where x.user_id=t.id and x.weight is not null and x.day between w and w+6 order by x.day desc limit 1)
  -coalesce((select x.weight from public.measurements x where x.user_id=t.id and x.weight is not null and x.day<w order by x.day desc limit 1),
    (select x.weight from public.measurements x where x.user_id=t.id and x.weight is not null and x.day between w and w+6 order by x.day limit 1))
 from t order by 2 desc,4 desc $$;

-- Upozornenie v nedeľu od 20:00 (slovenský čas). Opakované volanie nič nepridá.
create function weekly_report_notice() returns void language plpgsql security definer set search_path='' as $$
declare w date := date_trunc('week',(now() at time zone 'Europe/Bratislava')-interval '6 days 20 hours')::date;
begin
 if not exists(select 1 from public.activities where day between w and w+6) then return; end if;
 perform public.notify(m.id,'weekly','report:'||w,'Týždenné vyhodnotenie: pozri, ako sa komu darilo','report/'||w) from public.members m;
end $$;
revoke execute on function weekly_report_notice() from public,anon;
grant execute on function weekly_report_notice() to authenticated;
commit;

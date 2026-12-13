begin;
create table notifications(id bigint generated always as identity primary key, user_id uuid not null references members on delete cascade,
 category text not null, dedupe text not null, title text not null, link text not null, created_at timestamptz not null default now(), read_at timestamptz,
 unique(user_id,dedupe));
create index on notifications(user_id,created_at desc);
create index if not exists activities_author_day on activities(author,day);
create table notification_settings(user_id uuid primary key default auth.uid() references members on delete cascade, off text[] not null default '{}');

create function nm(u uuid) returns text language sql stable security definer set search_path='' as $$ select name from public.members where id=u $$;
create function notify(u uuid,cat text,k text,t text,l text) returns void language sql security definer set search_path='' as $$
 insert into public.notifications(user_id,category,dedupe,title,link) select u,cat,k,t,l
 where u is not null and not exists(select 1 from public.notification_settings s where s.user_id=u and cat=any(s.off))
 -- duplicitná udalosť sa ignoruje; iba chat drží jeden riadok a obnovuje ho
 on conflict(user_id,dedupe) do update set title=excluded.title,created_at=now(),read_at=null where notifications.category='chat' $$;

create function on_event() returns trigger language plpgsql security definer set search_path='' as $$
declare p record; m record; pct int; total numeric;
begin
 if tg_table_name in ('likes','comments') then
  select id,author,activity_id into p from public.posts where id=new.post_id;
  if tg_table_name='likes' and p.author<>new.user_id then
   perform public.notify(p.author,'likes','like:'||p.id||':'||new.user_id,public.nm(new.user_id)||case when p.activity_id is null then ' dal(a) like tvojmu príspevku' else ' reagoval(a) na tvoju aktivitu' end,'post/'||p.id);
  elsif tg_table_name='comments' and p.author<>new.author then
   perform public.notify(p.author,'comments','comment:'||new.id,public.nm(new.author)||' komentoval(a) tvoj príspevok','post/'||p.id);
  end if;
 elsif tg_table_name='reactions' then
  select author into p from public.messages where id=new.message_id;
  if p.author<>new.user_id then perform public.notify(p.author,'reactions','react:'||new.message_id||':'||new.user_id,public.nm(new.user_id)||' reagoval(a) na tvoju správu '||new.emoji,'chat'); end if;
 elsif tg_table_name='messages' then
  for m in select id from public.members where id<>new.author loop perform public.notify(m.id,'chat','chat','Nová správa od '||public.nm(new.author),'chat'); end loop;
 elsif tg_table_name='participants' then
  select creator,title into p from public.challenges where id=new.challenge_id;
  if p.creator<>new.user_id then perform public.notify(p.creator,'challenges','join:'||new.challenge_id||':'||new.user_id,public.nm(new.user_id)||' sa pridal(a) k výzve '||p.title,'ch/family'); end if;
 elsif tg_table_name='user_badges' then
  perform public.notify(new.user_id,'achievements','badge:'||new.code,'Nový odznak: '||(select name from public.badges where code=new.code),'me');
 elsif tg_table_name='weekly_results' then
  if new.place=1 and new.points>0 and new.week>=public.today()-14 then
   for m in select id from public.members loop perform public.notify(m.id,'weekly','week:'||new.week||':'||new.user_id,'Víťaz týždňa: '||public.nm(new.user_id)||' ('||new.points||' b.)','ch/weekly'); end loop;
  end if;
 elsif tg_table_name='activities' then
  for p in select c.id,c.title,c.goal from public.challenges c where c.ends>=public.today()-7 loop
   select coalesce(sum(amount),0) into total from public.challenge_rows() r where r.challenge_id=p.id;
   foreach pct in array array[25,50,75,100] loop
    if total>=p.goal*pct/100 then
     for m in select user_id id from public.participants where challenge_id=p.id loop
      perform public.notify(m.id,'challenges','ms:'||p.id||':'||pct,case when pct=100 then 'Výzva '||p.title||' je splnená! 🏆' else p.title||': '||pct||' % cieľa' end,'ch/family');
     end loop;
    end if;
   end loop;
  end loop;
 end if;
 return null;
end $$;
create trigger n after insert on likes for each row execute function on_event();
create trigger n after insert on comments for each row execute function on_event();
create trigger n after insert on reactions for each row execute function on_event();
create trigger n after insert on messages for each row execute function on_event();
create trigger n after insert on participants for each row execute function on_event();
create trigger n after insert on user_badges for each row execute function on_event();
create trigger n after insert on weekly_results for each row execute function on_event();
create trigger n after insert or update on activities for each statement execute function on_event();

create function chat_seen() returns trigger language plpgsql security definer set search_path='' as
$$ begin update public.notifications set read_at=now() where user_id=new.user_id and dedupe='chat' and read_at is null; return null; end $$;
create trigger seen after insert or update on chat_reads for each row execute function chat_seen();

-- Jeden riadok na člena a deň, ako jediný JSON (nenarazí na limit 1000 riadkov).
create function daily_stats() returns jsonb language sql stable set search_path='' as $$
 with t as (select author,day,type,count(*) n,sum(minutes) m,sum(km) km,sum(steps) s,sum(points) p from public.activities group by 1,2,3)
 select coalesce(jsonb_agg(x),'[]') from (select author a,day d,sum(n) n,sum(m) m,sum(km) km,sum(s) s,least(sum(p),200) p,jsonb_object_agg(type,n) t from t group by 1,2) x $$;

alter table notifications enable row level security; alter table notification_settings enable row level security;
revoke all on notifications,notification_settings from anon,authenticated;
grant select on notifications to authenticated; grant update(read_at) on notifications to authenticated;
grant select,insert,update on notification_settings to authenticated;
grant select on notifications to service_role; grant select,delete on push_subscriptions to service_role;
create policy r on notifications for select using(is_member() and user_id=auth.uid());
create policy u on notifications for update using(is_member() and user_id=auth.uid()) with check(user_id=auth.uid());
create policy a on notification_settings for all using(is_member() and user_id=auth.uid()) with check(is_member() and user_id=auth.uid());
revoke execute on function notify(uuid,text,text,text,text),nm(uuid) from public,anon,authenticated;
alter publication supabase_realtime add table notifications;
commit;

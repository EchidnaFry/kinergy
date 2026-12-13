-- 008: opravy po audite (etapa 7). Bezpečné spustiť aj nad už bežiacou databázou.
begin;

-- 1) OPRAVA: komentáre padali na 'record "new" has no field "user_id"' (trigger z 007).
create or replace function on_event() returns trigger language plpgsql security definer set search_path='' as $$
declare p record; m record; pct int; total numeric;
begin
 -- Pozor: NEW.user_id neexistuje v tabuľke comments, preto každá tabuľka dostane vlastnú vetvu.
 if tg_table_name='likes' then
  select id,author,activity_id into p from public.posts where id=new.post_id;
  if p.author<>new.user_id then
   perform public.notify(p.author,'likes','like:'||p.id||':'||new.user_id,public.nm(new.user_id)||case when p.activity_id is null then ' dal(a) like tvojmu príspevku' else ' reagoval(a) na tvoju aktivitu' end,'post/'||p.id);
  end if;
 elsif tg_table_name='comments' then
  select id,author,activity_id into p from public.posts where id=new.post_id;
  if p.author<>new.author then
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

-- 2) BEZPEČNOSŤ: cesty k fotkám a share_id sa vkladajú do HTML, preto musia mať pevný tvar.
--    (NOT VALID = platí pre všetky nové zápisy, staré riadky sa nekontrolujú.)
create function photo_ok(p text) returns boolean language sql immutable set search_path='' as
$$ select p ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$' $$;
alter table posts add constraint posts_photo_fmt check(photo is null or photo_ok(photo)) not valid;
alter table activities add constraint activities_photo_fmt check(photo is null or photo_ok(photo)) not valid;
alter table messages add constraint messages_photo_fmt check(photo is null or photo_ok(photo)) not valid;
alter table members add constraint members_avatar_fmt check(avatar is null or photo_ok(avatar)) not valid;
alter table messages add constraint messages_share_fmt check(share_id is null
 or (share_type in ('post','challenge') and share_id ~ '^[0-9]{1,18}$')
 or (share_type='week' and share_id ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')) not valid;

-- 3) BEZPEČNOSŤ: fotka v poste, aktivite a profile musí ležať v priečinku jej autora.
drop policy i on posts;
create policy i on posts for insert with check(is_member() and author=auth.uid() and activity_id is null
 and (photo is null or photo like auth.uid()::text||'/%'));
drop policy i on activities;
create policy i on activities for insert with check(is_member() and author=auth.uid()
 and (photo is null or photo like auth.uid()::text||'/%'));
drop policy u on activities;
create policy u on activities for update using(is_member() and author=auth.uid() and source='manual')
 with check(author=auth.uid() and (photo is null or photo like auth.uid()::text||'/%'));
drop policy u on members;
create policy u on members for update using(is_member() and id=auth.uid())
 with check(id=auth.uid() and (avatar is null or avatar like auth.uid()::text||'/%'));

-- 4) close_weeks() patrí iba triggerom a sync_badges(), klient ju volať nemá.
revoke execute on function close_weeks() from public,anon,authenticated;

-- 5) Predvolený kód prvého správcu z README nesmie ostať v ostrej databáze.
delete from invites where code='ZMEN-MA-na-tajny-kod' and used_at is null;

commit;

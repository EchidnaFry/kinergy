-- Súkromné správy. Spusti raz v Supabase (SQL Editor) PRED nahraním novej appky.
begin;
alter table messages add column recipient uuid references members on delete cascade check(recipient<>author);
grant insert(recipient) on messages to authenticated;
drop policy r on messages;
create policy r on messages for select using(is_member() and (recipient is null or auth.uid() in (author,recipient)));
-- reakcie vidí a pridáva len ten, kto vidí správu
drop policy r on reactions; drop policy i on reactions;
create policy r on reactions for select using(is_member() and exists(select 1 from messages m where m.id=message_id));
create policy i on reactions for insert with check(is_member() and user_id=auth.uid() and exists(select 1 from messages m where m.id=message_id));
-- upozornenie na súkromnú správu dostane iba príjemca
drop trigger n on messages;
create trigger n after insert on messages for each row when (new.recipient is null) execute function on_event();
create function on_dm() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform public.notify(new.recipient,'chat','dm:'||new.author,'Súkromná správa od '||public.nm(new.author),'chat/'||new.author);
 return new;
end $$;
create trigger dm after insert on messages for each row when (new.recipient is not null) execute function on_dm();
revoke execute on function on_dm() from public,anon,authenticated;
create table dm_reads(user_id uuid references members on delete cascade, peer uuid references members on delete cascade, last_id bigint not null, primary key(user_id,peer));
alter table dm_reads enable row level security;
revoke all on dm_reads from anon,authenticated;
grant select on dm_reads to authenticated;
create policy r on dm_reads for select using(user_id=auth.uid());
create function mark_dm_read(p uuid, m bigint) returns void language sql security definer set search_path='' as
$$ insert into public.dm_reads select auth.uid(),p,m where public.is_member()
 on conflict(user_id,peer) do update set last_id=greatest(public.dm_reads.last_id,excluded.last_id) $$;
create function unread_by_chat() returns table(chat text,n bigint) language sql stable set search_path='' as $$
 select coalesce(x.recipient_chat,'f'),count(*) from (
  select case when m.recipient is null then null else m.author::text end recipient_chat
  from public.messages m where m.author<>auth.uid() and m.deleted_at is null and m.id>coalesce(
   case when m.recipient is null then (select last_id from public.chat_reads where user_id=auth.uid())
   else (select last_id from public.dm_reads d where d.user_id=auth.uid() and d.peer=m.author) end,0)) x group by 1 $$;
create or replace function unread_count() returns bigint language sql stable set search_path='' as
$$ select coalesce(sum(n),0)::bigint from public.unread_by_chat() $$;
revoke execute on function mark_dm_read(uuid,bigint),unread_by_chat() from public,anon;
grant execute on function mark_dm_read(uuid,bigint),unread_by_chat() to authenticated;
commit;

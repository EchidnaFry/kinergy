begin;
create table messages(id bigint generated always as identity primary key, family_id int not null default 1 references family,
 author uuid not null default auth.uid() references members on delete cascade, body text not null default '' check(length(body)<=2000),
 photo text, reply_to bigint references messages on delete set null,
 share_type text check(share_type in ('post','challenge','week')), share_id text,
 created_at timestamptz not null default now(), deleted_at timestamptz,
 check(deleted_at is not null or body<>'' or photo is not null or share_id is not null),
 check((share_type is null)=(share_id is null)));
create table reactions(message_id bigint references messages on delete cascade, user_id uuid default auth.uid() references members on delete cascade,
 emoji text check(emoji in ('👍','❤️','💪','🔥','😂','👏')), primary key(message_id,user_id,emoji));
create table chat_reads(user_id uuid primary key references members on delete cascade, last_id bigint not null);
-- Základ pre budúce push notifikácie (zatiaľ sa nepoužíva).
create table push_subscriptions(endpoint text primary key, user_id uuid not null default auth.uid() references members on delete cascade, keys jsonb not null);

alter table messages enable row level security; alter table reactions enable row level security;
alter table chat_reads enable row level security; alter table push_subscriptions enable row level security;
revoke all on messages,reactions,chat_reads,push_subscriptions from anon,authenticated;
grant select on messages,chat_reads to authenticated; grant insert(body,photo,reply_to,share_type,share_id) on messages to authenticated;
grant select,insert,delete on reactions,push_subscriptions to authenticated;
create policy r on messages for select using(is_member());
create policy i on messages for insert with check(is_member() and author=auth.uid() and (photo is null or photo like auth.uid()::text||'/%'));
create policy r on reactions for select using(is_member());
create policy i on reactions for insert with check(is_member() and user_id=auth.uid());
create policy d on reactions for delete using(is_member() and user_id=auth.uid());
create policy r on chat_reads for select using(is_member() and user_id=auth.uid());
create policy a on push_subscriptions for all using(is_member() and user_id=auth.uid()) with check(is_member() and user_id=auth.uid());

-- Zmazanie: len vlastná správa (správca akúkoľvek). Obsah sa vymaže, ostane iba stopa.
create function delete_message(m bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.messages set body='',photo=null,share_type=null,share_id=null,deleted_at=now()
  where id=m and public.is_member() and (author=auth.uid() or public.is_admin());
 if not found then raise exception 'Správu nemôžeš zmazať'; end if;
 delete from public.reactions where message_id=m;
end $$;
create function mark_read(m bigint) returns void language sql security definer set search_path='' as
$$ insert into public.chat_reads select auth.uid(),m where public.is_member()
 on conflict(user_id) do update set last_id=greatest(public.chat_reads.last_id,excluded.last_id) $$;
create function unread_count() returns bigint language sql stable set search_path='' as
$$ select count(*) from public.messages where author<>auth.uid() and deleted_at is null
 and id>coalesce((select last_id from public.chat_reads where user_id=auth.uid()),0) $$;
revoke execute on function delete_message(bigint),mark_read(bigint) from public,anon;
grant execute on function delete_message(bigint),mark_read(bigint) to authenticated;
alter publication supabase_realtime add table messages,reactions;
commit;

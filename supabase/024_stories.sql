-- 024: storky (príbehy), ktoré po 24 hodinách zmiznú. Spusti raz, až po 023.
-- Storka je fotka, krátke video (max 7 s, kontroluje appka) alebo samotný text na farebnom pozadí.
begin;

create table stories(
 id bigint generated always as identity primary key,
 author uuid not null default auth.uid() references members on delete cascade,
 kind text not null check(kind in ('image','video','text')),
 media text,
 caption text not null default '' check(length(caption)<=200),
 pos text not null default 'bottom' check(pos in ('top','mid','bottom')),
 bg text not null default 'g1' check(bg in ('g1','g2','g3','g4','g5','g6')),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '24 hours',
 -- Cesta je pevného tvaru (vkladá sa do HTML) a zodpovedá druhu storky.
 check((kind='text' and media is null and length(btrim(caption))>0)
  or (kind='image' and media ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$')
  or (kind='video' and media ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp4|webm|mov)$'))
);
create index stories_expires on stories(expires_at);
create index stories_author on stories(author);

create table story_views(
 story_id bigint not null references stories on delete cascade,
 user_id uuid not null default auth.uid() references members on delete cascade,
 seen_at timestamptz not null default now(),
 primary key(story_id,user_id)
);

alter table stories enable row level security; alter table story_views enable row level security;
revoke all on stories,story_views from anon,authenticated;
-- Čas vypršania a autora si klient nastaviť nemôže: berú sa z predvolených hodnôt.
grant select,delete on stories to authenticated;
grant insert(kind,media,caption,pos,bg) on stories to authenticated;
grant select on story_views to authenticated;
grant insert(story_id) on story_views to authenticated;

-- Vypršanú storku nevidí nikto okrem autora a správcu (tí ju môžu zmazať). Ostatným zmizne presne po 24 hodinách.
create policy r on stories for select using(is_member() and (expires_at>now() or author=auth.uid() or is_admin()));
create policy i on stories for insert with check(is_member() and author=auth.uid() and (media is null or media like auth.uid()::text||'/%'));
create policy d on stories for delete using(is_member() and (author=auth.uid() or is_admin()));
-- Kto storku videl, vidí iba on sám a jej autor.
create policy r on story_views for select using(is_member() and (user_id=auth.uid()
 or exists(select 1 from stories s where s.id=story_id and s.author=auth.uid())));
create policy i on story_views for insert with check(is_member() and user_id=auth.uid()
 and exists(select 1 from stories s where s.id=story_id and s.expires_at>now() and s.author<>auth.uid()));

-- Súbory storiek majú vlastný súkromný bucket (fotky aj video).
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('stories','stories',false,31457280,'{image/jpeg,video/mp4,video/webm,video/quicktime}');

-- Vypršaná storka už v tabuľke pre ostatných nie je vidieť, preto sa jej súbor hľadá cez túto funkciu.
create function story_expired(p text) returns boolean language sql stable security definer set search_path='' as
$$ select public.is_member() and exists(select 1 from public.stories where media=p and expires_at<=now()) $$;
revoke execute on function story_expired(text) from public,anon; grant execute on function story_expired(text) to authenticated;

create policy stories_r on storage.objects for select using(bucket_id='stories' and public.is_member());
create policy stories_i on storage.objects for insert with check(bucket_id='stories' and public.is_member() and (storage.foldername(name))[1]=auth.uid()::text);
create policy stories_d on storage.objects for delete using(bucket_id='stories' and public.is_member()
 and ((storage.foldername(name))[1]=auth.uid()::text or public.is_admin() or public.story_expired(name)));

-- Upratovanie: kto appku otvorí ako prvý po vypršaní, zmaže súbory (expired_stories) a potom riadky (purge_stories).
-- Netreba cron ani server. Poradie je dôležité: najprv súbory, až potom riadky.
create function expired_stories() returns setof text language sql stable security definer set search_path='' as
$$ select media from public.stories where public.is_member() and media is not null and expires_at<=now() limit 200 $$;
create function purge_stories() returns void language sql security definer set search_path='' as
$$ delete from public.stories where public.is_member() and expires_at<=now() $$;
revoke execute on function expired_stories(),purge_stories() from public,anon;
grant execute on function expired_stories(),purge_stories() to authenticated;

-- Nové storky sa ostatným objavia hneď.
alter publication supabase_realtime add table stories;

commit;

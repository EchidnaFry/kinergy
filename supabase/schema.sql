create table family(id int primary key default 1 check(id=1), name text not null);
create table members(id uuid primary key references auth.users on delete cascade,
 name text not null check(length(name) between 1 and 40), username text not null unique check(username ~ '^[a-z0-9_.]{3,20}$'),
 bio text not null default '' check(length(bio)<=200), avatar text, role text not null default 'member');
create table invites(code text primary key check(length(code)>=12), role text not null default 'member',
 expires_at timestamptz not null default now()+interval '7 days', used_at timestamptz);
create table posts(id bigint generated always as identity primary key, author uuid not null default auth.uid() references members on delete cascade,
 category text not null check(category in ('Gym','Running','Walking','Cycling','Hiking','Nutrition','Personal achievement','Other')),
 caption text not null default '' check(length(caption)<=2000), photo text not null, created_at timestamptz not null default now());
create table likes(post_id bigint references posts on delete cascade, user_id uuid default auth.uid() references members on delete cascade, primary key(post_id,user_id));
create table comments(id bigint generated always as identity primary key, post_id bigint not null references posts on delete cascade,
 author uuid not null default auth.uid() references members on delete cascade, body text not null check(length(body) between 1 and 500), created_at timestamptz not null default now());

create function is_member() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from public.members m join auth.users u on u.id=m.id where m.id=auth.uid() and u.email_confirmed_at is not null) $$;
create function is_admin() returns boolean language sql stable security definer set search_path='' as
$$ select public.is_member() and exists(select 1 from public.members where id=auth.uid() and role='admin') $$;

-- Bez platnej pozvánky účet vôbec nevznikne.
create function join_family() returns trigger language plpgsql security definer set search_path='' as $$
declare r text; d jsonb := new.raw_user_meta_data;
begin
 update public.invites set used_at=now() where code=d->>'invite' and used_at is null and expires_at>now() returning role into r;
 if r is null then raise exception 'Neplatná pozvánka'; end if;
 if r='admin' then insert into public.family(name) values(coalesce(nullif(d->>'family',''),'Naša rodina')) on conflict do nothing; end if;
 insert into public.members(id,name,username,role) values(new.id,d->>'name',d->>'username',r);
 return new;
end $$;
create trigger on_signup after insert on auth.users for each row execute function join_family();

alter table family enable row level security; alter table members enable row level security;
alter table invites enable row level security; alter table posts enable row level security;
alter table likes enable row level security; alter table comments enable row level security;
revoke all on family,members,invites,posts,likes,comments from anon,authenticated;
grant select on family,members to authenticated;
grant update(name,username,bio,avatar) on members to authenticated;
grant select,insert,delete on invites,posts,likes,comments to authenticated;

create policy r on family for select using(is_member());
create policy r on members for select using(is_member());
create policy u on members for update using(is_member() and id=auth.uid()) with check(id=auth.uid());
create policy a on invites for all using(is_admin()) with check(is_admin() and role='member');
create policy r on posts for select using(is_member());
create policy i on posts for insert with check(is_member() and author=auth.uid());
create policy d on posts for delete using(is_member() and (author=auth.uid() or is_admin()));
create policy r on likes for select using(is_member());
create policy i on likes for insert with check(is_member() and user_id=auth.uid());
create policy d on likes for delete using(is_member() and user_id=auth.uid());
create policy r on comments for select using(is_member());
create policy i on comments for insert with check(is_member() and author=auth.uid());
create policy d on comments for delete using(is_member() and (author=auth.uid() or is_admin()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('photos','photos',false,5242880,'{image/jpeg}');
create policy photos_r on storage.objects for select using(bucket_id='photos' and public.is_member());
create policy photos_i on storage.objects for insert with check(bucket_id='photos' and public.is_member() and (storage.foldername(name))[1]=auth.uid()::text);
create policy photos_d on storage.objects for delete using(bucket_id='photos' and public.is_member() and ((storage.foldername(name))[1]=auth.uid()::text or public.is_admin()));

-- Pozvánka pre prvého správcu: PRED spustením prepíš na vlastný tajný text (aspoň 12 znakov).
insert into invites(code,role) values('ZMEN-MA-na-tajny-kod','admin');

begin;
create table food(id bigint generated always as identity primary key,
 user_id uuid not null default auth.uid() references members on delete cascade,
 day date not null default public.today(), name text not null default '' check(length(name)<=80),
 kcal int not null check(kcal between 1 and 5000),
 protein numeric(5,1) check(protein between 0 and 500), carbs numeric(5,1) check(carbs between 0 and 900), fat numeric(5,1) check(fat between 0 and 500));
create index on food(user_id,day);
alter table food enable row level security;
revoke all on food from anon,authenticated;
grant select,insert,delete on food to authenticated;
create policy r on food for select using(is_member());
create policy i on food for insert with check(is_member() and user_id=auth.uid());
create policy d on food for delete using(is_member() and user_id=auth.uid());
commit;

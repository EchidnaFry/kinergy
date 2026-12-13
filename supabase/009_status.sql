-- Textový status bez fotky. Spusti raz v Supabase SQL Editore.
alter table posts drop constraint posts_check;
alter table posts add constraint posts_check check(photo is not null or activity_id is not null or length(btrim(caption))>0);

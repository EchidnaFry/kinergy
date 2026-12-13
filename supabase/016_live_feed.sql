begin;
-- Feed (príspevky, lajky, komentáre, aktivity) teraz chodí cez realtime,
-- rovnako ako chat, takže sa ostatným objaví bez manuálneho obnovenia.
alter publication supabase_realtime add table posts,likes,comments,activities;
commit;

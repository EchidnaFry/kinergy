-- Spusti raz po 018. Každých 30 minút skontroluje, či už je nedeľa po 20:00.
create extension if not exists pg_cron;
select cron.schedule('kinergy-report','*/30 * * * *','select public.weekly_report_notice()');

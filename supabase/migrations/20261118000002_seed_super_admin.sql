-- Intentionally empty. This migration used to create a super_admin with a password written in
-- the file, and re-running it reset the account to that password. The version number stays so
-- projects that already applied it keep a matching migration history.
--
-- To make a super_admin: the person signs up normally, then run in the SQL editor
--   insert into public.profiles (id, email, role)
--   select id, email, 'super_admin' from auth.users where lower(email) = lower('<their email>')
--   on conflict (id) do update set role = 'super_admin', university_id = null;
select 1;

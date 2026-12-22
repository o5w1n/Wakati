-- Demo institution for testing (code: DEMO). It has no accounts or access codes: register a test
-- user, promote it to timetable_admin of DEMO in the SQL editor, and generate codes in the app.
-- Earlier versions of this file contained a shared admin password and a public admin code.
insert into public.universities (id, name, short_code, domain, status, settings, created_at)
values ('11111111-1111-4111-8111-111111111111', 'Wakati Demo University', 'DEMO', null, 'active', '{}'::jsonb, now())
on conflict (id) do nothing;

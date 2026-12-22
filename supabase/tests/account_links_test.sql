-- pgTAP tests for 20261222000002_link_accounts.sql. Run with `supabase test db`.
begin; select plan(21);

insert into public.universities (id, name, short_code, status) values
  ('aaaaaaaa-0000-0000-0000-000000000001','Test A','TSTA','active'),
  ('bbbbbbbb-0000-0000-0000-000000000001','Test B','TSTB','active');
insert into public.lecturers (id, university_id, name, email, department) values
  ('aaaaaaaa-0000-0000-0000-000000000011','aaaaaaaa-0000-0000-0000-000000000001','Match','Match@a.test','CS'),
  ('aaaaaaaa-0000-0000-0000-000000000012','aaaaaaaa-0000-0000-0000-000000000001','No Email',null,'CS'),
  ('bbbbbbbb-0000-0000-0000-000000000011','bbbbbbbb-0000-0000-0000-000000000001','Other Uni','other@b.test','CS');
insert into public.students (id, university_id, index_number, full_name, email) values
  ('aaaaaaaa-0000-0000-0000-000000000021','aaaaaaaa-0000-0000-0000-000000000001','1','S1','s1@a.test'),
  ('aaaaaaaa-0000-0000-0000-000000000022','aaaaaaaa-0000-0000-0000-000000000001','2','Twin','twin@a.test'),
  ('aaaaaaaa-0000-0000-0000-000000000023','aaaaaaaa-0000-0000-0000-000000000001','3','Twin','twin@a.test');
insert into public.semesters (id, university_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000031','aaaaaaaa-0000-0000-0000-000000000001','Sem A');
insert into public.institution_access_codes (university_id, role, code) values
  ('aaaaaaaa-0000-0000-0000-000000000001','lecturer','LEC-LINK'),
  ('aaaaaaaa-0000-0000-0000-000000000001','student','STU-LINK'),
  ('bbbbbbbb-0000-0000-0000-000000000001','lecturer','LEC-LINKB');
insert into public.invites (university_id, email, role, token) values
  ('aaaaaaaa-0000-0000-0000-000000000001','late@a.test','lecturer','link-token');
insert into public.profiles (id, university_id, email, role) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1','aaaaaaaa-0000-0000-0000-000000000001','admin@a.test','timetable_admin'),
  ('bbbbbbbb-0000-0000-0000-0000000000b1','bbbbbbbb-0000-0000-0000-000000000001','admin@b.test','timetable_admin');

create function pg_temp.act_as(p_sub text, p_email text, p_role text default null, p_uni text default null, p_name text default null, p_lecturer text default null)
returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', p_sub, 'email', p_email,
    'app_role', p_role, 'university_id', p_uni, 'lecturer_id', p_lecturer, 'user_metadata', jsonb_build_object('full_name', p_name)))::text, true),
    set_config('request.jwt.claim.sub', p_sub, true);
$$;
create function pg_temp.link_of(p_email text) returns uuid language sql security definer as $$
  select coalesce(lecturer_id, student_id) from public.profiles where email = p_email;
$$;
set local role authenticated;

select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c1','match@a.test');
select public.redeem_access_code('TSTA','LEC-LINK','M');
select is(pg_temp.link_of('match@a.test'), 'aaaaaaaa-0000-0000-0000-000000000011'::uuid, 'lecturer linked on join, email case ignored');
select public.redeem_access_code('TSTA','LEC-LINK','M');
select is(pg_temp.link_of('match@a.test'), 'aaaaaaaa-0000-0000-0000-000000000011'::uuid, 'joining again keeps the link');

select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c2','s1@a.test');
select public.redeem_access_code('TSTA','STU-LINK','S');
select is(pg_temp.link_of('s1@a.test'), 'aaaaaaaa-0000-0000-0000-000000000021'::uuid, 'student linked on join');
select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c3','twin@a.test');
select public.redeem_access_code('TSTA','STU-LINK','T');
select is(pg_temp.link_of('twin@a.test'), null, 'email on two records is left for a person');
select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c4','other@b.test');
select public.redeem_access_code('TSTA','LEC-LINK','O');
select is(pg_temp.link_of('other@b.test'), null, 'never linked to another university''s record');

select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c5','late@a.test',null,null,'Late Comer');
select public.accept_invite('link-token');
select is(pg_temp.link_of('late@a.test'), null, 'no record yet, no link');
select is((select full_name from public.profiles where id = auth.uid()), 'Late Comer', 'invited person keeps their name');

-- registry of A
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-0000000000a1','admin@a.test','timetable_admin','aaaaaaaa-0000-0000-0000-000000000001');
insert into public.lecturers (id, university_id, name, email, department) values
  ('aaaaaaaa-0000-0000-0000-000000000013','aaaaaaaa-0000-0000-0000-000000000001','Late','LATE@a.test','CS');
select is(pg_temp.link_of('late@a.test'), 'aaaaaaaa-0000-0000-0000-000000000013'::uuid, 'importing the record later links the account');
select lives_ok($$ select public.link_member('cccccccc-0000-0000-0000-0000000000c4','aaaaaaaa-0000-0000-0000-000000000012') $$, 'registry links by hand');
select is(pg_temp.link_of('other@b.test'), 'aaaaaaaa-0000-0000-0000-000000000012'::uuid, 'manual link saved');
select throws_ok($$ select public.link_member('cccccccc-0000-0000-0000-0000000000c5','aaaaaaaa-0000-0000-0000-000000000012') $$, 'P0001', 'that record is already linked to another account', 'one account per record');
select throws_ok($$ select public.link_member('cccccccc-0000-0000-0000-0000000000c5','bbbbbbbb-0000-0000-0000-000000000011') $$, 'P0001', 'lecturer record not found', 'cannot link to another university''s record');
-- the lecturer's token was issued before the link, so it has no lecturer_id claim
select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c4','other@b.test','lecturer','aaaaaaaa-0000-0000-0000-000000000001');
select lives_ok($$ insert into public.lecturer_availability (university_id,semester_id,lecturer_id,day_of_week,period_index,status) values ('aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000031','aaaaaaaa-0000-0000-0000-000000000012',1,1,'preferred') $$, 'newly linked lecturer can save availability straight away');
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-0000000000a1','admin@a.test','timetable_admin','aaaaaaaa-0000-0000-0000-000000000001');
select lives_ok($$ select public.link_member('cccccccc-0000-0000-0000-0000000000c4',null) $$, 'registry can unlink');
select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c4','other@b.test','lecturer','aaaaaaaa-0000-0000-0000-000000000001',null,'aaaaaaaa-0000-0000-0000-000000000012');
select throws_ok($$ insert into public.lecturer_availability (university_id,semester_id,lecturer_id,day_of_week,period_index,status) values ('aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000031','aaaaaaaa-0000-0000-0000-000000000012',2,1,'preferred') $$, '42501', null, 'unlinked lecturer cannot save with an old token');
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-0000000000a1','admin@a.test','timetable_admin','aaaaaaaa-0000-0000-0000-000000000001');
select is(pg_temp.link_of('other@b.test'), null, 'unlink saved');
select throws_ok($$ select public.link_member('aaaaaaaa-0000-0000-0000-0000000000a1',null) $$, 'P0001', 'only lecturer and student accounts can be linked', 'admins are not linkable');

-- others
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-0000000000b1','admin@b.test','timetable_admin','bbbbbbbb-0000-0000-0000-000000000001');
select throws_ok($$ select public.link_member('cccccccc-0000-0000-0000-0000000000c4','aaaaaaaa-0000-0000-0000-000000000012') $$, 'P0001', 'not authorized', 'another university''s registry is refused');
select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c4','other@b.test','lecturer','aaaaaaaa-0000-0000-0000-000000000001');
select throws_ok($$ select public.link_member('cccccccc-0000-0000-0000-0000000000c4','aaaaaaaa-0000-0000-0000-000000000012') $$, 'P0001', 'not authorized', 'a lecturer cannot link themselves');
select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c9','nobody@x.test');
select throws_ok($$ select public.link_member('cccccccc-0000-0000-0000-0000000000c4','aaaaaaaa-0000-0000-0000-000000000012') $$, 'P0001', 'not authorized', 'an account with no role is refused');

-- moving university drops the old link
select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c1','match@a.test');
select public.redeem_access_code('TSTB','LEC-LINKB','M');
select is(pg_temp.link_of('match@a.test'), null, 'moving university clears the old link');

reset role;
select * from finish(); rollback;

-- pgTAP tests for 20261222000001_lock_down_access.sql. Run with `supabase test db`.
-- Covers both directions: the closed holes stay closed, and normal use still works.
begin; select plan(33);

insert into public.universities (id, name, short_code, status) values
  ('aaaaaaaa-0000-0000-0000-000000000001','Test A','TSTA','active'),
  ('bbbbbbbb-0000-0000-0000-000000000001','Test B','TSTB','active');
insert into public.lecturers (id, university_id, name, email, department) values
  ('aaaaaaaa-0000-0000-0000-000000000011','aaaaaaaa-0000-0000-0000-000000000001','LA','la@a.test','CS'),
  ('aaaaaaaa-0000-0000-0000-000000000012','aaaaaaaa-0000-0000-0000-000000000001','LA2','la2@a.test','CS'),
  ('bbbbbbbb-0000-0000-0000-000000000011','bbbbbbbb-0000-0000-0000-000000000001','LB','lb@b.test','CS');
insert into public.students (id, university_id, index_number, full_name) values
  ('aaaaaaaa-0000-0000-0000-000000000021','aaaaaaaa-0000-0000-0000-000000000001','1','Me'),
  ('aaaaaaaa-0000-0000-0000-000000000022','aaaaaaaa-0000-0000-0000-000000000001','2','Someone Else');
insert into public.profiles (id, university_id, email, role, lecturer_id, student_id) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1','aaaaaaaa-0000-0000-0000-000000000001','admin@a.test','timetable_admin',null,null),
  ('aaaaaaaa-0000-0000-0000-0000000000a2','aaaaaaaa-0000-0000-0000-000000000001','student@a.test','student',null,'aaaaaaaa-0000-0000-0000-000000000021'),
  ('aaaaaaaa-0000-0000-0000-0000000000a3','aaaaaaaa-0000-0000-0000-000000000001','la@a.test','lecturer','aaaaaaaa-0000-0000-0000-000000000011',null),
  ('aaaaaaaa-0000-0000-0000-0000000000a4','aaaaaaaa-0000-0000-0000-000000000001','hod@a.test','hod',null,null),
  ('bbbbbbbb-0000-0000-0000-0000000000b1','bbbbbbbb-0000-0000-0000-000000000001','student@b.test','student',null,null);
insert into public.semesters (id, university_id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000031','aaaaaaaa-0000-0000-0000-000000000001','S1'),
  ('bbbbbbbb-0000-0000-0000-000000000031','bbbbbbbb-0000-0000-0000-000000000001','S1');
insert into public.courses (id, university_id, code, title, department, level, is_elective) values
  ('aaaaaaaa-0000-0000-0000-000000000041','aaaaaaaa-0000-0000-0000-000000000001','E1','E1','CS',400,true);
insert into public.elective_choices (university_id, semester_id, student_id, course_id) values
  ('aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000031','aaaaaaaa-0000-0000-0000-000000000021','aaaaaaaa-0000-0000-0000-000000000041'),
  ('aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000031','aaaaaaaa-0000-0000-0000-000000000022','aaaaaaaa-0000-0000-0000-000000000041');
insert into public.rooms (id, university_id, code, capacity) values
  ('aaaaaaaa-0000-0000-0000-000000000051','aaaaaaaa-0000-0000-0000-000000000001','R1',50);
insert into public.sessions (id, university_id, semester_id, session_key) values
  ('aaaaaaaa-0000-0000-0000-000000000061','aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000031','X1');
insert into public.timetable_versions (id, university_id, semester_id, status) values
  ('aaaaaaaa-0000-0000-0000-000000000071','aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000031','draft'),
  ('aaaaaaaa-0000-0000-0000-000000000072','aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000031','published');
insert into public.placements (university_id, version_id, session_id, day_of_week, start_period, room_id)
  select 'aaaaaaaa-0000-0000-0000-000000000001', v, 'aaaaaaaa-0000-0000-0000-000000000061', 1, 1, 'aaaaaaaa-0000-0000-0000-000000000051'
  from unnest(array['aaaaaaaa-0000-0000-0000-000000000071','aaaaaaaa-0000-0000-0000-000000000072']::uuid[]) v;
insert into public.notifications (university_id, recipient, title, body) values
  ('bbbbbbbb-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-0000000000b1','B only','x'),
  ('aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-0000000000a2','For student','x');
insert into public.invites (university_id, email, role, token) values
  ('aaaaaaaa-0000-0000-0000-000000000001','Dean@a.test','timetable_admin','lockdown-token');
insert into public.institution_access_codes (university_id, role, code) values
  ('aaaaaaaa-0000-0000-0000-000000000001','timetable_admin','ADM-LOCKTEST');
insert into public.change_log (university_id, action) values ('aaaaaaaa-0000-0000-0000-000000000001','x');

create function pg_temp.act_as(p_sub text, p_email text, p_role text, p_uni text, p_lecturer text default null)
returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub', p_sub, 'email', p_email,
    'app_role', p_role, 'university_id', p_uni, 'lecturer_id', p_lecturer))::text, true),
    set_config('request.jwt.claim.sub', p_sub, true);
$$;
set local role authenticated;

-- brand-new signup, no profile yet
select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c1','stranger@x.test',null,null);
select throws_ok($$ insert into public.profiles (id,email,role) values ('cccccccc-0000-0000-0000-0000000000c1','x','super_admin') $$, '42501', null, 'signup cannot create its own super_admin profile');
select throws_ok($$ insert into public.profiles (id,university_id,email,role) values ('cccccccc-0000-0000-0000-0000000000c1','aaaaaaaa-0000-0000-0000-000000000001','x','student') $$, '42501', null, 'signup cannot attach itself to a university');
select throws_ok($$ select public.accept_invite('lockdown-token') $$, 'P0001', 'this invite was sent to a different email address', 'invite rejected for another email');
select lives_ok($$ select public.redeem_access_code('TSTA','ADM-LOCKTEST','New Admin') $$, 'joining with an access code still works');
select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c2','dean@a.test',null,null);
select lives_ok($$ select public.accept_invite('lockdown-token') $$, 'invited person can accept, email case ignored');
select pg_temp.act_as('cccccccc-0000-0000-0000-0000000000c3','founder@x.test',null,null);
select lives_ok($$ select public.register_university('New U','NEWUTEST',null,'Founder') $$, 'registering an institution still works');

-- timetable_admin of A
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-0000000000a1','admin@a.test','timetable_admin','aaaaaaaa-0000-0000-0000-000000000001');
select throws_ok($$ update public.profiles set role='super_admin' where id='aaaaaaaa-0000-0000-0000-0000000000a1' $$, '42501', null, 'admin cannot become super_admin');
select throws_ok($$ update public.profiles set university_id='bbbbbbbb-0000-0000-0000-000000000001' where id='aaaaaaaa-0000-0000-0000-0000000000a1' $$, '42501', null, 'admin cannot move university');
select is((select count(*)::int from public.notifications where university_id='bbbbbbbb-0000-0000-0000-000000000001'), 0, 'admin cannot read another university''s notifications');
select throws_ok($$ insert into public.lecturer_availability (university_id,semester_id,lecturer_id,day_of_week,period_index,status) values ('bbbbbbbb-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000031','bbbbbbbb-0000-0000-0000-000000000011',1,1,'unavailable') $$, '42501', null, 'admin cannot write another university''s availability');
select lives_ok($$ insert into public.lecturer_availability (university_id,semester_id,lecturer_id,day_of_week,period_index,status) values ('aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000031','aaaaaaaa-0000-0000-0000-000000000011',1,1,'unavailable') $$, 'admin can write own availability rows');
select is((select count(*)::int from public.timetable_versions), 2, 'admin sees draft and published');
select is((select count(*)::int from public.students), 2, 'admin sees all own students');
select isnt((select count(*)::int from public.invites), 0, 'admin sees invites');
select lives_ok($$ update public.placements set day_of_week=2 where version_id='aaaaaaaa-0000-0000-0000-000000000071' $$, 'admin can move a class');
select lives_ok($$ insert into public.notifications (university_id,recipient,title,body) values ('aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-0000000000a2','t','b') $$, 'admin can notify own members');
select lives_ok($$ insert into public.change_log (university_id,action) values ('aaaaaaaa-0000-0000-0000-000000000001','y') $$, 'admin can add to the audit log');
select throws_ok($$ delete from public.change_log $$, '42501', null, 'admin cannot erase the audit log');
update public.universities set status='pending' where id='aaaaaaaa-0000-0000-0000-000000000001';
select is((select status from public.universities where id='aaaaaaaa-0000-0000-0000-000000000001'), 'active', 'admin cannot change institution status');

-- hod
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-0000000000a4','hod@a.test','hod','aaaaaaaa-0000-0000-0000-000000000001');
select is((select count(*)::int from public.institution_access_codes), 0, 'hod cannot read access codes');
select is((select count(*)::int from public.invites), 0, 'hod cannot read invite tokens');
select is((select count(*)::int from public.timetable_versions), 2, 'hod can review drafts');

-- student
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-0000000000a2','student@a.test','student','aaaaaaaa-0000-0000-0000-000000000001');
select results_eq($$ select status from public.timetable_versions $$, array['published'], 'student sees only the published version');
select is((select count(*)::int from public.placements), 1, 'student sees only published classes');
select results_eq($$ select full_name from public.students $$, array['Me'], 'student sees only their own record');
select is((select count(*)::int from public.elective_choices), 1, 'student sees only their own electives');
select is((select count(*)::int from public.profiles), 1, 'student sees only their own profile');
select is((select count(*)::int from public.change_log), 0, 'student cannot read the audit log');
select lives_ok($$ update public.profiles set full_name='Renamed' where id='aaaaaaaa-0000-0000-0000-0000000000a2' $$, 'student can save their name');
select lives_ok($$ update public.notifications set read=true where recipient='aaaaaaaa-0000-0000-0000-0000000000a2' $$, 'student can mark notifications read');

-- lecturer
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-0000000000a3','la@a.test','lecturer','aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000011');
select throws_ok($$ update public.profiles set lecturer_id='aaaaaaaa-0000-0000-0000-000000000012' where id='aaaaaaaa-0000-0000-0000-0000000000a3' $$, '42501', null, 'lecturer cannot become another lecturer');
select lives_ok($$ insert into public.lecturer_availability (university_id,semester_id,lecturer_id,day_of_week,period_index,status) values ('aaaaaaaa-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000031','aaaaaaaa-0000-0000-0000-000000000011',2,1,'preferred') $$, 'lecturer can save own availability');

-- super admin
select pg_temp.act_as('dddddddd-0000-0000-0000-0000000000d1','root@x.test','super_admin',null);
update public.universities set status='suspended' where id='bbbbbbbb-0000-0000-0000-000000000001';
select is((select status from public.universities where id='bbbbbbbb-0000-0000-0000-000000000001'), 'suspended', 'super_admin can suspend an institution');

reset role;
select * from finish(); rollback;

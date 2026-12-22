-- Closes the access holes found in the December 2026 audit.
-- Proven by supabase/tests/access_lockdown_test.sql.
-- Supabase projects may grant ALL on public tables to anon/authenticated by default, so
-- privileges are revoked explicitly here instead of relying on them never being granted.

-- ============ profiles ============
-- Profiles are created only by the SECURITY DEFINER RPCs (register_university, accept_invite,
-- review_join_request, redeem_access_code). A direct insert let any new signup pick its own role.
drop policy if exists "profiles_insert" on public.profiles;

-- The old update policy queried profiles from inside a profiles policy (infinite recursion, so
-- every update failed) and let a timetable_admin set any role in any university. The column
-- grant below is what stops a user changing their role, university or lecturer link.
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles for update using (
  id = (select auth.uid())
) with check (
  id = (select auth.uid())
);
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (full_name) on public.profiles to authenticated;

drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select using (
  id = (select auth.uid())
  or (select auth.jwt() ->> 'app_role') = 'super_admin'
  or ((select auth.jwt() ->> 'app_role') in ('timetable_admin','hod')
      and university_id::text = (select auth.jwt() ->> 'university_id'))
);

-- ============ universities ============
-- Only the super-admin screens edit institutions. A timetable_admin could previously
-- reactivate their own suspended institution.
drop policy if exists "uni_update" on public.universities;
create policy "uni_update" on public.universities for update using (
  (select auth.jwt() ->> 'app_role') = 'super_admin'
) with check (
  (select auth.jwt() ->> 'app_role') = 'super_admin'
);
grant update on public.universities to authenticated;

-- ============ invites + access codes ============
-- A HOD could read a timetable_admin token or code and redeem it.
drop policy if exists "inv_sel" on public.invites;
create policy "inv_sel" on public.invites for select using (
  (select auth.jwt() ->> 'app_role') = 'super_admin'
  or ((select auth.jwt() ->> 'app_role') = 'timetable_admin'
      and university_id::text = (select auth.jwt() ->> 'university_id'))
);
drop policy if exists "iac_sel" on public.institution_access_codes;
create policy "iac_sel" on public.institution_access_codes for select using (
  (select auth.jwt() ->> 'app_role') = 'super_admin'
  or ((select auth.jwt() ->> 'app_role') = 'timetable_admin'
      and university_id::text = (select auth.jwt() ->> 'university_id'))
);

-- An invite only works for the address it was sent to.
create or replace function public.accept_invite(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_inv public.invites%rowtype;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into v_inv from public.invites where token = p_token for update;
  if not found then raise exception 'invalid invite'; end if;
  if v_inv.accepted_at is not null then raise exception 'invite already used'; end if;
  if v_inv.expires_at < now() then raise exception 'invite expired'; end if;
  if lower(v_inv.email) is distinct from lower(auth.jwt() ->> 'email') then
    raise exception 'this invite was sent to a different email address';
  end if;
  update public.invites set accepted_at = now() where id = v_inv.id;
  insert into public.profiles (id, university_id, email, full_name, role)
  values (auth.uid(), v_inv.university_id, v_inv.email, null, v_inv.role)
  on conflict (id) do update set university_id = excluded.university_id, role = excluded.role;
  return v_inv.university_id;
end $$;

-- This code is published in the repo history and grants timetable_admin.
update public.institution_access_codes set active = false where code = 'ADM-DEMO01';

-- ============ cross-university leaks ============
drop policy if exists "avail_write" on public.lecturer_availability;
create policy "avail_write" on public.lecturer_availability for all using (
  (select auth.jwt() ->> 'app_role') = 'super_admin'
  or (university_id::text = (select auth.jwt() ->> 'university_id')
      and ((select auth.jwt() ->> 'app_role') = 'timetable_admin'
        or ((select auth.jwt() ->> 'app_role') = 'lecturer'
            and lecturer_id::text = (select auth.jwt() ->> 'lecturer_id'))))
) with check (
  (select auth.jwt() ->> 'app_role') = 'super_admin'
  or (university_id::text = (select auth.jwt() ->> 'university_id')
      and ((select auth.jwt() ->> 'app_role') = 'timetable_admin'
        or ((select auth.jwt() ->> 'app_role') = 'lecturer'
            and lecturer_id::text = (select auth.jwt() ->> 'lecturer_id'))))
);

drop policy if exists "notif_select" on public.notifications;
create policy "notif_select" on public.notifications for select using (
  recipient = (select auth.uid())
  or (select auth.jwt() ->> 'app_role') = 'super_admin'
  or ((select auth.jwt() ->> 'app_role') = 'timetable_admin'
      and university_id::text = (select auth.jwt() ->> 'university_id'))
);
drop policy if exists "notif_insert" on public.notifications;
create policy "notif_insert" on public.notifications for insert with check (
  (select auth.jwt() ->> 'app_role') = 'super_admin'
  or ((select auth.jwt() ->> 'app_role') = 'timetable_admin'
      and university_id::text = (select auth.jwt() ->> 'university_id'))
);
-- Updating a notification only ever means marking your own as read.
drop policy if exists "notif_update" on public.notifications;
create policy "notif_update" on public.notifications for update using (
  recipient = (select auth.uid())
) with check (
  recipient = (select auth.uid())
);
revoke update on public.notifications from anon, authenticated;
grant update (read) on public.notifications to authenticated;

-- ============ drafts + student data ============
-- FR-4.2: students and lecturers see published timetables only.
drop policy if exists "timetable_versions_sel" on public.timetable_versions;
create policy "timetable_versions_sel" on public.timetable_versions for select using (
  (select auth.jwt() ->> 'app_role') = 'super_admin'
  or (university_id::text = (select auth.jwt() ->> 'university_id')
      and (status = 'published' or (select auth.jwt() ->> 'app_role') in ('timetable_admin','hod')))
);
drop policy if exists "placements_sel" on public.placements;
create policy "placements_sel" on public.placements for select using (
  (select auth.jwt() ->> 'app_role') = 'super_admin'
  or (university_id::text = (select auth.jwt() ->> 'university_id')
      and ((select auth.jwt() ->> 'app_role') in ('timetable_admin','hod')
        or version_id in (select v.id from public.timetable_versions v where v.status = 'published')))
);

-- NFR-9: a student sees their own record; only registry and HODs see everyone's.
drop policy if exists "students_sel" on public.students;
create policy "students_sel" on public.students for select using (
  (select auth.jwt() ->> 'app_role') = 'super_admin'
  or (university_id::text = (select auth.jwt() ->> 'university_id')
      and ((select auth.jwt() ->> 'app_role') in ('timetable_admin','hod')
        or id = (select p.student_id from public.profiles p where p.id = (select auth.uid()))))
);
do $$
declare t text;
begin
  foreach t in array array['elective_choices','student_session_groups'] loop
    execute format('drop policy if exists "%s" on public.%I', t||'_sel', t);
    execute format($p$
      create policy "%s" on public.%I for select using (
        (select auth.jwt() ->> 'app_role') = 'super_admin'
        or (university_id::text = (select auth.jwt() ->> 'university_id')
            and ((select auth.jwt() ->> 'app_role') in ('timetable_admin','hod')
              or student_id = (select p.student_id from public.profiles p where p.id = (select auth.uid()))))
      )$p$, t||'_sel', t);
  end loop;
  foreach t in array array['solve_jobs','change_log'] loop
    execute format('drop policy if exists "%s" on public.%I', t||'_sel', t);
    execute format($p$
      create policy "%s" on public.%I for select using (
        (select auth.jwt() ->> 'app_role') = 'super_admin'
        or ((select auth.jwt() ->> 'app_role') in ('timetable_admin','hod')
            and university_id::text = (select auth.jwt() ->> 'university_id'))
      )$p$, t||'_sel', t);
  end loop;
end $$;

-- The audit log is append-only, admins included.
revoke update, delete, truncate on public.change_log from anon, authenticated;

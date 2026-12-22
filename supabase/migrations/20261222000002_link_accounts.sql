-- Connects login accounts (profiles) to the imported lecturer and student records.
-- Nothing set profiles.lecturer_id / student_id before, so availability and personal
-- timetables could not work. Accounts are matched by email; a timetable_admin links the rest by
-- hand with link_member(). Matching trusts the account email, so keep "Confirm email" on in Auth.
-- Proven by supabase/tests/account_links_test.sql.

-- One account per record.
create unique index if not exists profiles_one_per_lecturer on public.profiles (lecturer_id) where lecturer_id is not null;
create unique index if not exists profiles_one_per_student on public.profiles (student_id) where student_id is not null;
create index if not exists profiles_university_email on public.profiles (university_id, lower(email));
create index if not exists lecturers_university_email on public.lecturers (university_id, lower(email));
create index if not exists students_university_email on public.students (university_id, lower(email));

-- Runs whenever an account gains a role, moves university, or is re-matched by the triggers below.
create or replace function public.set_profile_links()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_ids uuid[];
begin
  if tg_op = 'UPDATE' and (new.role, new.university_id) is distinct from (old.role, old.university_id) then
    new.lecturer_id := null;
    new.student_id := null;
  end if;
  -- Link only when exactly one free record matches: a shared or duplicated email needs a person.
  if new.role = 'lecturer' and new.lecturer_id is null then
    select array_agg(l.id) into v_ids from public.lecturers l
      where l.university_id = new.university_id and lower(l.email) = lower(nullif(new.email, ''));
    if array_length(v_ids, 1) = 1
       and not exists (select 1 from public.profiles p where p.lecturer_id = v_ids[1] and p.id <> new.id) then
      new.lecturer_id := v_ids[1];
    end if;
  elsif new.role = 'student' and new.student_id is null then
    select array_agg(s.id) into v_ids from public.students s
      where s.university_id = new.university_id and lower(s.email) = lower(nullif(new.email, ''));
    if array_length(v_ids, 1) = 1
       and not exists (select 1 from public.profiles p where p.student_id = v_ids[1] and p.id <> new.id) then
      new.student_id := v_ids[1];
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_set_profile_links on public.profiles;
create trigger trg_set_profile_links before insert or update of role, university_id, email on public.profiles
  for each row execute function public.set_profile_links();

-- Records imported after people have signed up. Touching email re-runs the match above.
create or replace function public.match_record_to_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'lecturers' then
    update public.profiles set email = email
      where university_id = new.university_id and lower(email) = lower(new.email)
        and role = 'lecturer' and lecturer_id is null;
  else
    update public.profiles set email = email
      where university_id = new.university_id and lower(email) = lower(new.email)
        and role = 'student' and student_id is null;
  end if;
  return null;
end $$;
drop trigger if exists trg_match_lecturer on public.lecturers;
create trigger trg_match_lecturer after insert or update of email on public.lecturers
  for each row execute function public.match_record_to_profile();
drop trigger if exists trg_match_student on public.students;
create trigger trg_match_student after insert or update of email on public.students
  for each row execute function public.match_record_to_profile();

-- Accounts that already exist.
update public.profiles set email = email
  where (role = 'lecturer' and lecturer_id is null) or (role = 'student' and student_id is null);

-- Manual link for accounts whose email differs from the record. A null record unlinks.
create or replace function public.link_member(p_profile_id uuid, p_record_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles%rowtype;
  v_role text := auth.jwt() ->> 'app_role';
  v_uni uuid := (auth.jwt() ->> 'university_id')::uuid;
begin
  select * into v_profile from public.profiles where id = p_profile_id for update;
  if not found or not coalesce(
    v_role = 'super_admin' or (v_role = 'timetable_admin' and v_uni = v_profile.university_id), false
  ) then
    raise exception 'not authorized';
  end if;

  if v_profile.role = 'lecturer' then
    if p_record_id is not null and not exists (
      select 1 from public.lecturers where id = p_record_id and university_id = v_profile.university_id
    ) then raise exception 'lecturer record not found'; end if;
    update public.profiles set lecturer_id = p_record_id where id = p_profile_id;
  elsif v_profile.role = 'student' then
    if p_record_id is not null and not exists (
      select 1 from public.students where id = p_record_id and university_id = v_profile.university_id
    ) then raise exception 'student record not found'; end if;
    update public.profiles set student_id = p_record_id where id = p_profile_id;
  else
    raise exception 'only lecturer and student accounts can be linked';
  end if;

  insert into public.change_log (university_id, actor, action, before, after)
  values (v_profile.university_id, auth.uid(),
    case when p_record_id is null then 'Account unlinked: ' else 'Account linked: ' end || v_profile.email,
    jsonb_build_object('record_id', coalesce(v_profile.lecturer_id, v_profile.student_id)),
    jsonb_build_object('record_id', p_record_id));
exception when unique_violation then
  raise exception 'that record is already linked to another account';
end $$;
revoke execute on function public.link_member(uuid, uuid) from public, anon;
grant execute on function public.link_member(uuid, uuid) to authenticated;

-- Same as before, plus: keep the name the person typed at signup instead of storing null.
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
  values (auth.uid(), v_inv.university_id, v_inv.email,
    nullif(trim(auth.jwt() -> 'user_metadata' ->> 'full_name'), ''), v_inv.role)
  on conflict (id) do update set university_id = excluded.university_id, role = excluded.role,
    full_name = coalesce(public.profiles.full_name, excluded.full_name);
  return v_inv.university_id;
end $$;

-- Read the link from profiles, not the session token: a token stays valid for up to an hour, so a
-- newly linked lecturer could not save and an unlinked one still could.
drop policy if exists "avail_write" on public.lecturer_availability;
create policy "avail_write" on public.lecturer_availability for all using (
  (select auth.jwt() ->> 'app_role') = 'super_admin'
  or (university_id::text = (select auth.jwt() ->> 'university_id')
      and ((select auth.jwt() ->> 'app_role') = 'timetable_admin'
        or ((select auth.jwt() ->> 'app_role') = 'lecturer'
            and lecturer_id = (select p.lecturer_id from public.profiles p where p.id = (select auth.uid())))))
) with check (
  (select auth.jwt() ->> 'app_role') = 'super_admin'
  or (university_id::text = (select auth.jwt() ->> 'university_id')
      and ((select auth.jwt() ->> 'app_role') = 'timetable_admin'
        or ((select auth.jwt() ->> 'app_role') = 'lecturer'
            and lecturer_id = (select p.lecturer_id from public.profiles p where p.id = (select auth.uid())))))
);

-- ============================================================================
-- Multi-tenancy migration.
--
-- Converts the app from single-company to multi-tenant SaaS: every table that
-- holds company-specific data gets a company_id, and every RLS policy /
-- security-definer function that previously granted access by role alone
-- (is_manager()/is_hr()/is_attendance_admin() with no company comparison) is
-- tightened to also require the row's company to match the caller's.
--
-- Run this after schema.sql, attendance.sql, and every other file already in
-- supabase/migrations/ (it alters tables/functions those create).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. companies + invites
-- ----------------------------------------------------------------------------

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  owner_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.companies enable row level security;

create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) not null,
  email text,
  role text not null default 'employee' check (role in ('employee', 'hr', 'manager')),
  token text unique not null default encode(gen_random_bytes(32), 'hex'),
  invited_by uuid references public.profiles(id),
  used_at timestamptz,
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now()
);
alter table public.invites enable row level security;

-- ----------------------------------------------------------------------------
-- 2. company_id columns on every tenant-scoped table
-- ----------------------------------------------------------------------------

alter table public.profiles add column if not exists company_id uuid references public.companies(id);
alter table public.tasks add column if not exists company_id uuid references public.companies(id);
alter table public.offices add column if not exists company_id uuid references public.companies(id);
alter table public.shifts add column if not exists company_id uuid references public.companies(id);
alter table public.calendar_days add column if not exists company_id uuid references public.companies(id);
alter table public.leave_types add column if not exists company_id uuid references public.companies(id);
alter table public.attendance_settings add column if not exists company_id uuid references public.companies(id);
alter table public.attendance_punches add column if not exists company_id uuid references public.companies(id);
alter table public.leave_requests add column if not exists company_id uuid references public.companies(id);
alter table public.leave_balances add column if not exists company_id uuid references public.companies(id);
alter table public.regularization_requests add column if not exists company_id uuid references public.companies(id);
alter table public.company_settings add column if not exists company_id uuid references public.companies(id);
alter table public.face_embeddings add column if not exists company_id uuid references public.companies(id);
alter table public.face_enroll_access add column if not exists company_id uuid references public.companies(id);
alter table public.device_binding add column if not exists company_id uuid references public.companies(id);
alter table public.task_attachments add column if not exists company_id uuid references public.companies(id);

-- ----------------------------------------------------------------------------
-- 3. Backfill: one Default Company, owned by the first manager found
-- ----------------------------------------------------------------------------

insert into public.companies (name, slug)
select 'Default Company', 'default'
where not exists (select 1 from public.companies where slug = 'default');

DO $$
DECLARE
  default_id uuid;
BEGIN
  SELECT id INTO default_id FROM public.companies WHERE slug = 'default' LIMIT 1;

  UPDATE public.profiles SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.tasks SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.offices SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.shifts SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.calendar_days SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.leave_types SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.attendance_settings SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.attendance_punches SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.leave_requests SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.leave_balances SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.regularization_requests SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.company_settings SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.face_embeddings SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.face_enroll_access SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.device_binding SET company_id = default_id WHERE company_id IS NULL;
  UPDATE public.task_attachments SET company_id = default_id WHERE company_id IS NULL;

  UPDATE public.companies
  SET owner_id = (
    SELECT id FROM public.profiles WHERE role = 'manager' AND company_id = default_id
    ORDER BY created_at LIMIT 1
  )
  WHERE slug = 'default' AND owner_id IS NULL;
END $$;

-- Every row now belongs to a company; enforce it for rows created from here
-- on, EXCEPT profiles and attendance_settings: handle_new_user() inserts the
-- profiles row (and provision_attendance_settings() the attendance_settings
-- row off it) synchronously during auth.signUp(), before Step 2/3's
-- create-company/accept-invite edge function has run to assign a company —
-- so both must stay nullable, briefly null between signUp() and that call.
alter table public.tasks alter column company_id set not null;
alter table public.offices alter column company_id set not null;
alter table public.shifts alter column company_id set not null;
alter table public.calendar_days alter column company_id set not null;
alter table public.leave_types alter column company_id set not null;
alter table public.attendance_punches alter column company_id set not null;
alter table public.leave_requests alter column company_id set not null;
alter table public.leave_balances alter column company_id set not null;
alter table public.regularization_requests alter column company_id set not null;
alter table public.task_attachments alter column company_id set not null;
-- company_settings / face_embeddings / face_enroll_access / device_binding stay
-- nullable: a brand-new company may legitimately have zero rows in these until
-- WhatsApp is configured / a face or device is first registered.

-- ----------------------------------------------------------------------------
-- 4. Per-company uniqueness (was global; two companies can now both have a
--    "General" shift, a "Casual Leave" type, or a holiday on the same date)
-- ----------------------------------------------------------------------------

alter table public.shifts drop constraint if exists shifts_name_key;
alter table public.shifts drop constraint if exists shifts_company_name_key;
alter table public.shifts add constraint shifts_company_name_key unique (company_id, name);

alter table public.leave_types drop constraint if exists leave_types_name_key;
alter table public.leave_types drop constraint if exists leave_types_company_name_key;
alter table public.leave_types add constraint leave_types_company_name_key unique (company_id, name);

alter table public.calendar_days drop constraint if exists calendar_days_date_key;
alter table public.calendar_days drop constraint if exists calendar_days_company_date_key;
alter table public.calendar_days add constraint calendar_days_company_date_key unique (company_id, date);

alter table public.company_settings drop constraint if exists company_settings_company_id_key;
alter table public.company_settings add constraint company_settings_company_id_key unique (company_id);

-- ----------------------------------------------------------------------------
-- 5. Company-aware helpers
-- ----------------------------------------------------------------------------

create or replace function public.my_company_id()
returns uuid language sql security definer stable set search_path = public as $$
  select company_id from public.profiles where id = auth.uid();
$$;

-- Was role-only (any manager, anywhere, could view/comment/tick-checklist on
-- any task). Every policy on checklist_items/task_subscribers/task_reminders/
-- comments/task_activity routes through this one function, so fixing it here
-- closes the cross-tenant hole for all of them without touching their SQL.
create or replace function public.can_view_task(tid uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from public.tasks t where t.id = tid and t.company_id = public.my_company_id()
  ) and (
    public.is_manager()
    or exists (select 1 from public.tasks t where t.id = tid and t.assignee_id = auth.uid())
    or exists (select 1 from public.task_subscribers s where s.task_id = tid and s.user_id = auth.uid())
  );
$$;

-- ----------------------------------------------------------------------------
-- 6. Companies / invites policies
-- ----------------------------------------------------------------------------

create policy "owner_access" on public.companies for select to authenticated
  using (owner_id = auth.uid() or id = public.my_company_id());

-- Admin-only, own-company-only. The public /join screen (Step 6) must NOT
-- read this table directly with the anon key the way the task draft
-- suggested — that would let anyone with the public anon key dump every
-- pending invite (including tokens) across every company. It needs a
-- narrow server-side lookup (edge function) instead; flagging now, to
-- revisit when we build Step 6.
create policy "manager_hr_invite_access" on public.invites for all to authenticated
  using (public.is_attendance_admin() and company_id = public.my_company_id())
  with check (public.is_attendance_admin() and company_id = public.my_company_id());

-- ----------------------------------------------------------------------------
-- 7. profiles
-- ----------------------------------------------------------------------------

-- "id = auth.uid()" first so a freshly-signed-up user (company_id still
-- null, before create-company/accept-invite has run) can always read their
-- own row; the company_id comparison alone would evaluate to NULL (not
-- true) for them and block even that.
drop policy if exists "profiles readable" on public.profiles;
create policy "profiles readable" on public.profiles for select to authenticated
  using (id = auth.uid() or company_id = public.my_company_id());

drop policy if exists "admin update any profile" on public.profiles;
create policy "admin update any profile" on public.profiles for update to authenticated
  using (public.is_attendance_admin() and company_id = public.my_company_id())
  with check (public.is_attendance_admin() and company_id = public.my_company_id());

-- ----------------------------------------------------------------------------
-- 8. tasks (checklist_items/task_subscribers/task_reminders/comments/
--    task_activity are fixed via can_view_task() above and need no changes
--    here, except the two policies below whose role check never routed
--    through can_view_task at all)
-- ----------------------------------------------------------------------------

drop policy if exists "tasks select" on public.tasks;
create policy "tasks select" on public.tasks for select to authenticated
  using (company_id = public.my_company_id() and public.can_view_task(id));

drop policy if exists "managers create tasks" on public.tasks;
create policy "managers create tasks" on public.tasks for insert to authenticated
  with check (public.is_manager() and created_by = auth.uid() and company_id = public.my_company_id());

drop policy if exists "tasks update" on public.tasks;
create policy "tasks update" on public.tasks for update to authenticated
  using ((public.is_manager() or assignee_id = auth.uid()) and company_id = public.my_company_id())
  with check ((public.is_manager() or assignee_id = auth.uid()) and company_id = public.my_company_id());

drop policy if exists "managers delete tasks" on public.tasks;
create policy "managers delete tasks" on public.tasks for delete to authenticated
  using (public.is_manager() and company_id = public.my_company_id());

drop policy if exists "managers add checklist" on public.checklist_items;
create policy "managers add checklist" on public.checklist_items for insert to authenticated
  with check (public.is_manager() and public.can_view_task(task_id));

drop policy if exists "managers delete checklist" on public.checklist_items;
create policy "managers delete checklist" on public.checklist_items for delete to authenticated
  using (public.is_manager() and public.can_view_task(task_id));

drop policy if exists "managers manage subscribers" on public.task_subscribers;
create policy "managers manage subscribers" on public.task_subscribers for all to authenticated
  using (public.is_manager() and public.can_view_task(task_id))
  with check (public.is_manager() and public.can_view_task(task_id));

drop policy if exists "managers manage reminders" on public.task_reminders;
create policy "managers manage reminders" on public.task_reminders for all to authenticated
  using (public.is_manager() and public.can_view_task(task_id))
  with check (public.is_manager() and public.can_view_task(task_id));

drop policy if exists "comments delete" on public.comments;
create policy "comments delete" on public.comments for delete to authenticated
  using (author_id = auth.uid() or (public.is_manager() and public.can_view_task(task_id)));

-- ----------------------------------------------------------------------------
-- 9. offices / shifts / leave_types / calendar_days (shared reference data —
--    was readable by literally everyone and writable by any HR anywhere)
-- ----------------------------------------------------------------------------

drop policy if exists "offices select" on public.offices;
create policy "offices select" on public.offices for select to authenticated
  using (company_id = public.my_company_id());
drop policy if exists "offices write" on public.offices;
create policy "offices write" on public.offices for all to authenticated
  using (public.is_hr() and company_id = public.my_company_id())
  with check (public.is_hr() and company_id = public.my_company_id());

drop policy if exists "shifts select" on public.shifts;
create policy "shifts select" on public.shifts for select to authenticated
  using (company_id = public.my_company_id());
drop policy if exists "shifts write" on public.shifts;
create policy "shifts write" on public.shifts for all to authenticated
  using (public.is_hr() and company_id = public.my_company_id())
  with check (public.is_hr() and company_id = public.my_company_id());

drop policy if exists "leave types select" on public.leave_types;
create policy "leave types select" on public.leave_types for select to authenticated
  using (company_id = public.my_company_id());
drop policy if exists "leave types write" on public.leave_types;
create policy "leave types write" on public.leave_types for all to authenticated
  using (public.is_hr() and company_id = public.my_company_id())
  with check (public.is_hr() and company_id = public.my_company_id());

drop policy if exists "calendar select" on public.calendar_days;
create policy "calendar select" on public.calendar_days for select to authenticated
  using (company_id = public.my_company_id());
drop policy if exists "calendar write" on public.calendar_days;
create policy "calendar write" on public.calendar_days for all to authenticated
  using (public.is_attendance_admin() and company_id = public.my_company_id())
  with check (public.is_attendance_admin() and company_id = public.my_company_id());

-- ----------------------------------------------------------------------------
-- 10. attendance_settings / attendance_punches / attendance_attempts
-- ----------------------------------------------------------------------------

drop policy if exists "attendance settings select" on public.attendance_settings;
create policy "attendance settings select" on public.attendance_settings for select to authenticated
  using (user_id = auth.uid() or (public.is_attendance_admin() and company_id = public.my_company_id()));
drop policy if exists "attendance settings update" on public.attendance_settings;
create policy "attendance settings update" on public.attendance_settings for update to authenticated
  using ((user_id = auth.uid() or public.is_hr()) and company_id = public.my_company_id())
  with check ((user_id = auth.uid() or public.is_hr()) and company_id = public.my_company_id());

drop policy if exists "punches select" on public.attendance_punches;
create policy "punches select" on public.attendance_punches for select to authenticated
  using (user_id = auth.uid() or (public.is_attendance_admin() and company_id = public.my_company_id()));

drop policy if exists "attempts select" on public.attendance_attempts;
create policy "attempts select" on public.attendance_attempts for select to authenticated
  using (
    public.is_attendance_admin()
    and exists (select 1 from public.profiles p where p.id = attendance_attempts.user_id and p.company_id = public.my_company_id())
  );

-- ----------------------------------------------------------------------------
-- 11. leave_balances / leave_requests / regularization_requests / consents /
--     audit_logs — same "self OR blanket admin" pattern, now company-scoped
-- ----------------------------------------------------------------------------

drop policy if exists "leave balances select" on public.leave_balances;
create policy "leave balances select" on public.leave_balances for select to authenticated
  using (user_id = auth.uid() or (public.is_attendance_admin() and company_id = public.my_company_id()));

drop policy if exists "leave requests select" on public.leave_requests;
create policy "leave requests select" on public.leave_requests for select to authenticated
  using (user_id = auth.uid() or (public.is_attendance_admin() and company_id = public.my_company_id()));

drop policy if exists "regularization requests select" on public.regularization_requests;
create policy "regularization requests select" on public.regularization_requests for select to authenticated
  using (user_id = auth.uid() or (public.is_attendance_admin() and company_id = public.my_company_id()));

drop policy if exists "consents select" on public.consents;
create policy "consents select" on public.consents for select to authenticated
  using (
    user_id = auth.uid()
    or (public.is_attendance_admin()
        and exists (select 1 from public.profiles p where p.id = consents.user_id and p.company_id = public.my_company_id()))
  );

drop policy if exists "audit logs select" on public.audit_logs;
create policy "audit logs select" on public.audit_logs for select to authenticated
  using (
    public.is_attendance_admin()
    and exists (select 1 from public.profiles p where p.id = audit_logs.actor_id and p.company_id = public.my_company_id())
  );

-- ----------------------------------------------------------------------------
-- 12. company_settings / face_embeddings / face_enroll_access / device_binding
-- ----------------------------------------------------------------------------

drop policy if exists "manager_hr_access" on public.company_settings;
create policy "manager_hr_access" on public.company_settings for all to authenticated
  using (public.is_attendance_admin() and company_id = public.my_company_id())
  with check (public.is_attendance_admin() and company_id = public.my_company_id());

-- face_embeddings' existing "users can read own embedding" policy is already
-- self-only (no blanket admin clause), so it needs no change — only the
-- backfilled column above, kept in sync by the trigger fix in step 13.

drop policy if exists "face enroll access select" on public.face_enroll_access;
create policy "face enroll access select" on public.face_enroll_access for select to authenticated
  using (user_id = auth.uid() or (public.is_hr() and company_id = public.my_company_id()));
drop policy if exists "face enroll access hr write" on public.face_enroll_access;
create policy "face enroll access hr write" on public.face_enroll_access for all to authenticated
  using (public.is_hr() and company_id = public.my_company_id())
  with check (public.is_hr() and company_id = public.my_company_id());

drop policy if exists "device binding select" on public.device_binding;
create policy "device binding select" on public.device_binding for select to authenticated
  using (user_id = auth.uid() or (public.is_hr() and company_id = public.my_company_id()));
drop policy if exists "device binding hr write" on public.device_binding;
create policy "device binding hr write" on public.device_binding for all to authenticated
  using (public.is_hr() and company_id = public.my_company_id())
  with check (public.is_hr() and company_id = public.my_company_id());

-- ----------------------------------------------------------------------------
-- 13. task_attachments — was "any authenticated user can view any attachment"
-- ----------------------------------------------------------------------------

drop policy if exists "Authenticated users can view task attachments" on public.task_attachments;
create policy "Authenticated users can view task attachments" on public.task_attachments for select
  using (company_id = public.my_company_id());

drop policy if exists "Users can insert own attachments" on public.task_attachments;
create policy "Users can insert own attachments" on public.task_attachments for insert
  with check (auth.uid() = uploader_id and company_id = public.my_company_id());

-- ----------------------------------------------------------------------------
-- 14. Fix the trigger that resets the face-enroll unlock so the row it
--     upserts carries the employee's company_id (needed now that the
--     column is populated and read by the policies above).
-- ----------------------------------------------------------------------------

create or replace function public.reset_face_enroll_unlock()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_company_id uuid;
begin
  select company_id into v_company_id from public.profiles where id = new.user_id;
  insert into face_enroll_access (user_id, company_id, unlocked, enrolled_at, updated_at)
  values (new.user_id, v_company_id, false, now(), now())
  on conflict (user_id) do update
    set company_id = v_company_id, unlocked = false, enrolled_at = now(), updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 15. Fix security-definer functions that bypass RLS entirely — these were
--     never protected by the policy changes above and must be patched
--     directly, or they'd leak/corrupt data across companies regardless of
--     any RLS fix.
-- ----------------------------------------------------------------------------

-- record_punch(): (a) the calendar_days lookup must be scoped to the caller's
-- company (otherwise one company's holiday blocks every other company's
-- employees from punching), and (b) the rows it writes must carry company_id
-- now that attendance_punches/device_binding require it.
create or replace function public.record_punch(
  p_punch_type text,
  p_lat double precision default null,
  p_lng double precision default null,
  p_method text default null,
  p_device_id text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_company_id uuid;
  v_date date := public.ist_date();
  v_settings record;
  v_office record;
  v_punch record;
  v_distance double precision;
  v_bound_device_id text;
  v_device_unlocked boolean;
begin
  select company_id into v_company_id from profiles where id = v_uid;

  if p_punch_type not in ('check_in', 'check_out') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_type', 'message', 'Unknown punch type.');
  end if;

  if p_method not in ('biometric', 'face') then
    perform public.log_attendance_attempt(p_punch_type, 'invalid_method', p_lat, p_lng);
    return jsonb_build_object('ok', false, 'reason', 'invalid_method', 'message', 'Verify with fingerprint or Face Unlock.');
  end if;

  if p_method = 'biometric' then
    select device_id, unlocked into v_bound_device_id, v_device_unlocked
    from device_binding where user_id = v_uid;

    if v_bound_device_id is null then
      insert into device_binding (user_id, company_id, device_id, bound_at)
      values (v_uid, v_company_id, p_device_id, now())
      on conflict (user_id) do update set device_id = excluded.device_id, bound_at = now();
    elsif p_device_id is distinct from v_bound_device_id then
      if v_device_unlocked then
        update device_binding
          set device_id = p_device_id, unlocked = false, bound_at = now(), updated_at = now()
        where user_id = v_uid;
      else
        perform public.log_attendance_attempt(p_punch_type, 'device_mismatch', p_lat, p_lng);
        return jsonb_build_object(
          'ok', false, 'reason', 'device_mismatch',
          'message', 'Fingerprint check-in only works from your registered device. Ask HR to unlock re-registration if you''ve switched phones.'
        );
      end if;
    end if;
  end if;

  if exists (select 1 from calendar_days where date = v_date and company_id = v_company_id) then
    perform public.log_attendance_attempt(p_punch_type, 'non_working_day', p_lat, p_lng);
    return jsonb_build_object('ok', false, 'reason', 'non_working_day', 'message', 'No punch is required today.');
  end if;

  select * into v_settings from attendance_settings where user_id = v_uid;
  if v_settings is null then
    perform public.log_attendance_attempt(p_punch_type, 'no_settings', p_lat, p_lng);
    return jsonb_build_object('ok', false, 'reason', 'no_settings', 'message', 'Attendance is not set up for your account yet.');
  end if;

  if v_settings.work_mode = 'office' then
    if p_lat is null or p_lng is null then
      perform public.log_attendance_attempt(p_punch_type, 'location_denied', p_lat, p_lng);
      return jsonb_build_object('ok', false, 'reason', 'location_denied', 'message', 'Location is required to punch.');
    end if;

    select * into v_office from offices where id = v_settings.office_id;
    if v_office is null then
      perform public.log_attendance_attempt(p_punch_type, 'no_office', p_lat, p_lng);
      return jsonb_build_object('ok', false, 'reason', 'no_office', 'message', 'No office is assigned to your account.');
    end if;

    v_distance := public.distance_meters(p_lat, p_lng, v_office.latitude, v_office.longitude);
    if v_distance > v_office.radius_meters then
      perform public.log_attendance_attempt(p_punch_type, 'outside_radius', p_lat, p_lng, v_distance);
      return jsonb_build_object(
        'ok', false, 'reason', 'outside_radius',
        'message', 'You are outside the office radius.',
        'distance_meters', v_distance
      );
    end if;
  end if;

  select * into v_punch from attendance_punches where user_id = v_uid and punch_date = v_date;

  if p_punch_type = 'check_in' then
    if v_punch is not null and v_punch.check_in_at is not null then
      perform public.log_attendance_attempt(p_punch_type, 'already_checked_in', p_lat, p_lng);
      return jsonb_build_object('ok', false, 'reason', 'already_checked_in', 'message', 'You already checked in today.');
    end if;

    if v_punch is null then
      insert into attendance_punches (
        user_id, company_id, punch_date, work_mode, check_in_at, check_in_method, check_in_lat, check_in_lng
      ) values (
        v_uid, v_company_id, v_date, v_settings.work_mode, now(), p_method, p_lat, p_lng
      ) returning * into v_punch;
    else
      update attendance_punches set
        check_in_at = now(), check_in_method = p_method, check_in_lat = p_lat, check_in_lng = p_lng,
        work_mode = v_settings.work_mode
      where id = v_punch.id
      returning * into v_punch;
    end if;

    return jsonb_build_object('ok', true, 'punch_id', v_punch.id, 'check_in_at', v_punch.check_in_at);
  else
    if v_punch is null or v_punch.check_in_at is null then
      perform public.log_attendance_attempt(p_punch_type, 'no_check_in', p_lat, p_lng);
      return jsonb_build_object('ok', false, 'reason', 'no_check_in', 'message', 'Check in before checking out.');
    end if;

    if v_punch.check_out_at is not null then
      perform public.log_attendance_attempt(p_punch_type, 'already_checked_out', p_lat, p_lng);
      return jsonb_build_object('ok', false, 'reason', 'already_checked_out', 'message', 'You already checked out today.');
    end if;

    update attendance_punches set
      check_out_at = now(), check_out_method = p_method, check_out_lat = p_lat, check_out_lng = p_lng
    where id = v_punch.id
    returning * into v_punch;

    return jsonb_build_object('ok', true, 'punch_id', v_punch.id, 'check_out_at', v_punch.check_out_at);
  end if;
exception
  when unique_violation then
    perform public.log_attendance_attempt(p_punch_type, 'already_checked_in', p_lat, p_lng);
    return jsonb_build_object('ok', false, 'reason', 'already_checked_in', 'message', 'You already checked in today.');
  when others then
    perform public.log_attendance_attempt(p_punch_type, 'error', p_lat, p_lng);
    return jsonb_build_object('ok', false, 'reason', 'error', 'message', 'Something went wrong. Please try again.');
end;
$$;

-- initialize_leave_balances(): was a flat "every profile x every leave_type"
-- cross join — across companies that would allocate every other company's
-- leave types to every employee. Scope both sides to the caller's company.
create or replace function public.initialize_leave_balances(p_year int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_company_id uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid() and role = 'hr') then
    return jsonb_build_object('ok', false, 'reason', 'forbidden', 'message', 'Only HR can initialise balances.');
  end if;

  select company_id into v_company_id from profiles where id = auth.uid();

  insert into leave_balances (user_id, leave_type_id, company_id, year, allocated, used)
  select p.id, lt.id, v_company_id, p_year, lt.annual_days, 0
  from profiles p
  cross join leave_types lt
  where p.company_id = v_company_id and lt.company_id = v_company_id
  on conflict (user_id, leave_type_id, year) do nothing;

  return jsonb_build_object('ok', true);
end;
$$;

-- apply_leave_request()/apply_regularization_request(): stamp company_id on
-- the new row (both tables now require it not-null).
create or replace function public.apply_leave_request(
  p_leave_type_id uuid, p_from date, p_to date, p_half_day boolean, p_reason text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_company_id uuid;
  v_id uuid;
  v_overlap boolean;
begin
  if p_to < p_from then
    return jsonb_build_object('ok', false, 'reason', 'invalid_dates', 'message', 'End date must be on or after the start date.');
  end if;

  select company_id into v_company_id from profiles where id = v_uid;

  select exists (
    select 1 from leave_requests
    where user_id = v_uid
      and status in ('pending', 'manager_approved', 'approved')
      and daterange(from_date, to_date, '[]') && daterange(p_from, p_to, '[]')
  ) into v_overlap;

  if v_overlap then
    return jsonb_build_object('ok', false, 'reason', 'overlap', 'message', 'This overlaps a pending or approved request.');
  end if;

  insert into leave_requests (user_id, company_id, leave_type_id, from_date, to_date, half_day, reason, status)
  values (v_uid, v_company_id, p_leave_type_id, p_from, p_to, coalesce(p_half_day, false), coalesce(p_reason, ''), 'pending')
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

create or replace function public.apply_regularization_request(
  p_punch_date date, p_type text, p_requested_time timestamptz, p_reason text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_company_id uuid;
  v_id uuid;
  v_punch record;
begin
  if p_type not in ('check_in', 'check_out') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_type', 'message', 'Unknown punch type.');
  end if;

  select company_id into v_company_id from profiles where id = v_uid;
  select * into v_punch from attendance_punches where user_id = v_uid and punch_date = p_punch_date;

  if p_type = 'check_in' and v_punch is not null and v_punch.check_in_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_recorded', 'message', 'A check-in already exists for that date.');
  end if;
  if p_type = 'check_out' and v_punch is not null and v_punch.check_out_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_recorded', 'message', 'A check-out already exists for that date.');
  end if;

  insert into regularization_requests (user_id, company_id, punch_date, type, requested_time, reason, status)
  values (v_uid, v_company_id, p_punch_date, p_type, p_requested_time, coalesce(p_reason, ''), 'pending')
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- decide_leave_request()/decide_regularization_request(): these are called
-- by managers/HR and bypass RLS (security definer) — without a company check
-- a manager at Company B could approve/reject Company A's requests merely by
-- knowing the request id. Add an explicit company match before either stage.
create or replace function public.decide_leave_request(
  p_request_id uuid, p_stage text, p_decision text, p_comment text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_req record;
  v_days numeric;
  v_year int;
  v_balance record;
begin
  if p_stage not in ('manager', 'hr') or p_decision not in ('approve', 'reject') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_input', 'message', 'Invalid stage or decision.');
  end if;

  select * into v_req from leave_requests where id = p_request_id;
  if v_req is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found', 'message', 'Request not found.');
  end if;

  if v_req.company_id is distinct from public.my_company_id() then
    return jsonb_build_object('ok', false, 'reason', 'forbidden', 'message', 'Request not found.');
  end if;

  if p_stage = 'manager' then
    if not exists (select 1 from profiles where id = auth.uid() and role = 'manager') then
      return jsonb_build_object('ok', false, 'reason', 'forbidden', 'message', 'Only a manager can give stage-1 approval.');
    end if;
    if v_req.status <> 'pending' then
      return jsonb_build_object('ok', false, 'reason', 'invalid_state', 'message', 'This request is not pending.');
    end if;

    update leave_requests set
      status = case when p_decision = 'approve' then 'manager_approved' else 'rejected' end,
      manager_id = auth.uid(), manager_decided_at = now(), manager_comment = p_comment
    where id = p_request_id;

    return jsonb_build_object('ok', true);
  end if;

  if not exists (select 1 from profiles where id = auth.uid() and role = 'hr') then
    return jsonb_build_object('ok', false, 'reason', 'forbidden', 'message', 'Only HR can give final approval.');
  end if;
  if v_req.status <> 'manager_approved' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_state', 'message', 'This request needs manager approval first.');
  end if;

  if p_decision = 'reject' then
    update leave_requests set
      status = 'rejected', hr_id = auth.uid(), hr_decided_at = now(), hr_comment = p_comment
    where id = p_request_id;
    return jsonb_build_object('ok', true);
  end if;

  v_days := case when v_req.half_day then 0.5 else (v_req.to_date - v_req.from_date + 1)::numeric end;
  v_year := extract(year from v_req.from_date);

  select * into v_balance from leave_balances
  where user_id = v_req.user_id and leave_type_id = v_req.leave_type_id and year = v_year;

  if v_balance is null or (v_balance.allocated - v_balance.used) < v_days then
    return jsonb_build_object('ok', false, 'reason', 'insufficient_balance', 'message', 'Not enough leave balance remaining.');
  end if;

  update leave_balances set used = used + v_days where id = v_balance.id;

  update leave_requests set
    status = 'approved', hr_id = auth.uid(), hr_decided_at = now(), hr_comment = p_comment
  where id = p_request_id;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.decide_regularization_request(
  p_request_id uuid, p_stage text, p_decision text, p_comment text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_req record;
  v_punch record;
begin
  if p_stage not in ('manager', 'hr') or p_decision not in ('approve', 'reject') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_input', 'message', 'Invalid stage or decision.');
  end if;

  select * into v_req from regularization_requests where id = p_request_id;
  if v_req is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found', 'message', 'Request not found.');
  end if;

  if v_req.company_id is distinct from public.my_company_id() then
    return jsonb_build_object('ok', false, 'reason', 'forbidden', 'message', 'Request not found.');
  end if;

  if p_stage = 'manager' then
    if not exists (select 1 from profiles where id = auth.uid() and role = 'manager') then
      return jsonb_build_object('ok', false, 'reason', 'forbidden', 'message', 'Only a manager can give stage-1 approval.');
    end if;
    if v_req.status <> 'pending' then
      return jsonb_build_object('ok', false, 'reason', 'invalid_state', 'message', 'This request is not pending.');
    end if;

    update regularization_requests set
      status = case when p_decision = 'approve' then 'manager_approved' else 'rejected' end,
      manager_id = auth.uid(), manager_decided_at = now(), manager_comment = p_comment
    where id = p_request_id;

    return jsonb_build_object('ok', true);
  end if;

  if not exists (select 1 from profiles where id = auth.uid() and role = 'hr') then
    return jsonb_build_object('ok', false, 'reason', 'forbidden', 'message', 'Only HR can give final approval.');
  end if;
  if v_req.status <> 'manager_approved' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_state', 'message', 'This request needs manager approval first.');
  end if;

  if p_decision = 'reject' then
    update regularization_requests set
      status = 'rejected', hr_id = auth.uid(), hr_decided_at = now(), hr_comment = p_comment
    where id = p_request_id;
    return jsonb_build_object('ok', true);
  end if;

  select * into v_punch from attendance_punches where user_id = v_req.user_id and punch_date = v_req.punch_date;

  if v_req.type = 'check_in' then
    if v_punch is null then
      insert into attendance_punches (user_id, company_id, punch_date, work_mode, check_in_at, check_in_method)
      values (
        v_req.user_id, v_req.company_id, v_req.punch_date,
        coalesce((select work_mode from attendance_settings where user_id = v_req.user_id), 'office'),
        v_req.requested_time, 'regularized'
      );
    elsif v_punch.check_in_at is null then
      update attendance_punches set check_in_at = v_req.requested_time, check_in_method = 'regularized'
      where id = v_punch.id;
    else
      return jsonb_build_object('ok', false, 'reason', 'already_recorded', 'message', 'A check-in already exists for that date.');
    end if;
  else
    if v_punch is null or v_punch.check_in_at is null then
      return jsonb_build_object('ok', false, 'reason', 'no_check_in', 'message', 'There is no check-in on that date to pair with.');
    elsif v_punch.check_out_at is null then
      update attendance_punches set check_out_at = v_req.requested_time, check_out_method = 'regularized'
      where id = v_punch.id;
    else
      return jsonb_build_object('ok', false, 'reason', 'already_recorded', 'message', 'A check-out already exists for that date.');
    end if;
  end if;

  update regularization_requests set
    status = 'approved', hr_id = auth.uid(), hr_decided_at = now(), hr_comment = p_comment
  where id = p_request_id;

  return jsonb_build_object('ok', true);
end;
$$;

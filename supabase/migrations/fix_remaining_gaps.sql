-- Own-company shifts, private task files, WhatsApp task reminders and
-- "Forgot password". Run last. Safe to run again.

-- ----------------------------------------------------------------------------
-- 1. New people get their own company's "General" shift. The company is only
--    known after the profile is created, so this also runs when it is set.
-- ----------------------------------------------------------------------------

create or replace function public.provision_attendance_settings()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.company_id is not distinct from old.company_id then
      return new;
    end if;
    -- Replaced, not updated: only HR may update this row.
    delete from attendance_settings where user_id = new.id;
  end if;

  insert into attendance_settings (user_id, company_id, work_mode, shift_id, verification_method)
  values (
    new.id, new.company_id, 'office',
    (select id from shifts where company_id = new.company_id and name = 'General'),
    'biometric'
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists profiles_provision_attendance on public.profiles;
create trigger profiles_provision_attendance
  after insert or update of company_id on public.profiles
  for each row execute function public.provision_attendance_settings();

-- Repair people who already have another company's shift.
alter table public.attendance_settings disable trigger attendance_settings_enforce_update;
update public.attendance_settings a
set shift_id = (select s.id from public.shifts s where s.company_id = p.company_id and s.name = 'General')
from public.profiles p, public.shifts old_shift
where p.id = a.user_id
  and old_shift.id = a.shift_id
  and old_shift.company_id is distinct from p.company_id;
alter table public.attendance_settings enable trigger attendance_settings_enforce_update;

-- ----------------------------------------------------------------------------
-- 2. Task files open only for people who can see the task.
-- ----------------------------------------------------------------------------

update storage.buckets set public = false where id = 'task-attachments';

-- The task id is a folder in the file's path: "<uploader>/<task>/file", or
-- "<task>/file" for older uploads.
drop policy if exists "Authenticated read task attachments" on storage.objects;
drop policy if exists "Read files of visible tasks" on storage.objects;
create policy "Read files of visible tasks" on storage.objects for select to authenticated
  using (
    bucket_id = 'task-attachments'
    and exists (
      select 1 from public.tasks t
      where t.id::text = any (storage.foldername(objects.name)) and public.can_view_task(t.id)
    )
  );

drop policy if exists "Authenticated users can view task attachments" on public.task_attachments;
drop policy if exists "View attachments of visible tasks" on public.task_attachments;
create policy "View attachments of visible tasks" on public.task_attachments for select to authenticated
  using (public.can_view_task(task_id));

-- ----------------------------------------------------------------------------
-- 3. WhatsApp task reminders, sent from the database every 5 minutes.
-- ----------------------------------------------------------------------------

create extension if not exists pg_net;
create extension if not exists pg_cron;

alter table public.task_reminders add column if not exists sent_at timestamptz;

create or replace function public.send_whatsapp_reminders()
returns integer language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_code text;
  v_phone text;
  v_sent integer := 0;
begin
  for r in
    update task_reminders tr
    set sent_at = now()
    from tasks t, profiles p, company_settings s
    where t.id = tr.task_id and p.id = t.assignee_id and s.company_id = t.company_id
      and tr.channel = 'whatsapp' and tr.sent_at is null and t.status <> 'complete'
      -- Anything older was missed, for example while WhatsApp wasn't set up.
      and t.due_date - make_interval(mins => tr.offset_minutes) between now() - interval '15 minutes' and now()
      and p.whatsapp_number <> '' and s.whatsapp_api_key <> '' and s.template_ids ->> 'task_reminder' <> ''
    returning t.title, t.due_date, p.whatsapp_number, s.whatsapp_api_key, s.default_country_code,
              s.template_ids ->> 'task_reminder' as template_id
  loop
    -- Same rules as splitPhone() in the send-whatsapp function.
    v_code := regexp_replace(coalesce(r.default_country_code, ''), '\D', '', 'g');
    if length(v_code) not between 1 and 3 then v_code := '91'; end if;
    v_phone := regexp_replace(r.whatsapp_number, '\D', '', 'g');
    if length(v_phone) > 10 and starts_with(v_phone, v_code) then
      v_phone := substr(v_phone, length(v_code) + 1);
    end if;

    perform net.http_post(
      url := 'https://api.automatechats.com/api/templates/external/message/send',
      headers := jsonb_build_object('Content-Type', 'application/json', 'X-API-Key', r.whatsapp_api_key),
      body := jsonb_build_object(
        'templateId', r.template_id,
        'recipientPhoneNumber', v_phone,
        'countryCode', '+' || v_code,
        'variables', jsonb_build_array(
          r.title, to_char(r.due_date at time zone 'Asia/Kolkata', 'FMDD Mon YYYY, FMHH12:MI AM')
        )
      )
    );
    v_sent := v_sent + 1;
  end loop;
  return v_sent;
end;
$$;

revoke execute on function public.send_whatsapp_reminders() from public, anon, authenticated;

select cron.schedule('whatsapp-task-reminders', '*/5 * * * *', 'select public.send_whatsapp_reminders()');

-- ----------------------------------------------------------------------------
-- 4. "Forgot password": who to email. Returns nothing for an unknown address,
--    or when a link was sent in the last 2 minutes.
-- ----------------------------------------------------------------------------

create or replace function public.password_reset_recipient(p_email text)
returns table (full_name text, send_to text)
language sql security definer stable set search_path = public as $$
  -- Generated login addresses may have no mailbox, so the personal one wins.
  select p.full_name, coalesce(d.personal_email, u.email)::text
  from auth.users u
  join profiles p on p.id = u.id
  left join employee_joining_details d on d.user_id = u.id
  where u.email = lower(trim(p_email))
    and (u.recovery_sent_at is null or u.recovery_sent_at < now() - interval '2 minutes');
$$;

revoke execute on function public.password_reset_recipient(text) from public, anon, authenticated;
grant execute on function public.password_reset_recipient(text) to service_role;

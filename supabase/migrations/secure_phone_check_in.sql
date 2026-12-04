-- Make the server check phone punches instead of trusting what the phone says.
-- Run last, after add_web_ip_check_in.sql. Safe to run more than once.
-- Re-running an older file that defines record_punch() undoes this.

-- Written only by the face server (service role). No policies, so nobody
-- signed in to the app can read or write it.
create table if not exists public.face_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  verified_at timestamptz not null default now()
);
alter table public.face_verifications enable row level security;
revoke all on public.face_verifications from anon, authenticated;
grant select, insert, update, delete on public.face_verifications to service_role;

-- A phone's id is its password for attendance, and people can read their own
-- device_binding row. Keep only a hash there.
create or replace function public.hash_device_id(p_device_id text)
returns text language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(p_device_id, 'UTF8')), 'hex');
$$;

-- The trigger only lets HR change a registered phone, and nobody is signed in here.
alter table public.device_binding disable trigger device_binding_enforce_write;
update public.device_binding set device_id = public.hash_device_id(device_id)
where device_id is not null and device_id !~ '^[0-9a-f]{64}$';
alter table public.device_binding enable trigger device_binding_enforce_write;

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
  v_web jsonb;
  v_device text;
begin
  select company_id into v_company_id from profiles where id = v_uid;

  if p_punch_type not in ('check_in', 'check_out') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_type', 'message', 'Unknown punch type.');
  end if;

  if coalesce(p_method, '') not in ('biometric', 'face', 'web') then
    perform public.log_attendance_attempt(p_punch_type, 'invalid_method', p_lat, p_lng);
    return jsonb_build_object('ok', false, 'reason', 'invalid_method', 'message', 'Verify with fingerprint or Face Unlock.');
  end if;

  -- The face server records each match here. One match is good for one punch.
  if p_method = 'face' then
    delete from face_verifications where user_id = v_uid and verified_at > now() - interval '10 minutes';
    if not found then
      perform public.log_attendance_attempt(p_punch_type, 'face_not_verified', p_lat, p_lng);
      return jsonb_build_object('ok', false, 'reason', 'face_not_verified', 'message', 'Verify your face again.');
    end if;
  end if;

  if p_method in ('biometric', 'face') then
    if length(coalesce(p_device_id, '')) < 32 then
      perform public.log_attendance_attempt(p_punch_type, 'device_missing', p_lat, p_lng);
      return jsonb_build_object('ok', false, 'reason', 'device_missing',
        'message', 'Use the latest Tejovex app on your registered phone.');
    end if;
    v_device := public.hash_device_id(p_device_id);

    select device_id, unlocked into v_bound_device_id, v_device_unlocked
    from device_binding where user_id = v_uid;

    if v_bound_device_id is null then
      insert into device_binding (user_id, company_id, device_id, bound_at)
      values (v_uid, v_company_id, v_device, now())
      on conflict (user_id) do update set device_id = excluded.device_id, bound_at = now();
    elsif v_device is distinct from v_bound_device_id then
      if v_device_unlocked then
        update device_binding
          set device_id = v_device, unlocked = false, bound_at = now(), updated_at = now()
        where user_id = v_uid;
      else
        perform public.log_attendance_attempt(p_punch_type, 'device_mismatch', p_lat, p_lng);
        return jsonb_build_object(
          'ok', false, 'reason', 'device_mismatch',
          'message', 'You can only check in and out from your registered phone. Ask HR to unlock re-registration if you''ve switched phones.'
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

  -- A browser's location can be faked, so on the website only the office
  -- internet address counts.
  if p_method = 'web' then
    v_web := public.check_web_access();
    if not (v_web->>'enabled')::boolean then
      perform public.log_attendance_attempt(p_punch_type, 'web_disabled', p_lat, p_lng);
      return jsonb_build_object('ok', false, 'reason', 'web_disabled',
        'message', 'Attendance on the website is turned off. Use the Tejovex app on your phone.');
    end if;
    if v_settings.work_mode = 'office' and not (v_web->>'ip_listed')::boolean then
      perform public.log_attendance_attempt(p_punch_type, 'no_office_ip', p_lat, p_lng);
      return jsonb_build_object('ok', false, 'reason', 'no_office_ip',
        'message', 'Your office internet address isn''t set up yet. Ask HR to add it in Web Access.');
    end if;
    if not (v_web->>'ok')::boolean then
      perform public.log_attendance_attempt(p_punch_type, 'ip_not_allowed', p_lat, p_lng);
      return jsonb_build_object('ok', false, 'reason', 'ip_not_allowed',
        'message', 'You''re not on the office internet. Connect to the office Wi-Fi or network and try again.');
    end if;
  elsif v_settings.work_mode = 'office' then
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
    if v_punch.check_in_at is not null then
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

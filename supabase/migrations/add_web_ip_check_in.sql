-- Check in and out on the website from the office internet address, without GPS.
-- Run last, after every other migration. Safe to run more than once.
-- Re-running an older file that defines record_punch() undoes this.

-- The caller's internet address. Cloudflare sets cf-connecting-ip itself. In
-- x-forwarded-for only the last value is trustworthy: a browser can send the rest.
create or replace function public.request_ip()
returns text language sql stable set search_path = public as $$
  select coalesce(
    nullif(btrim(h->>'cf-connecting-ip'), ''),
    nullif(btrim(split_part(h->>'x-forwarded-for', ',', -1)), '')
  )
  from (select nullif(current_setting('request.headers', true), '')::json as h) headers;
$$;

-- May the signed-in person use the website from where they are now?
-- ok is true when Web Access is off, for people working from home, when no
-- office address is saved, and when the address matches.
create or replace function public.check_web_access()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_enabled boolean;
  v_ips text[];
  v_mode text;
  v_ip text := public.request_ip();
  v_listed boolean;
  v_matches boolean;
begin
  select cs.web_login_enabled, cs.web_login_ip_allowlist into v_enabled, v_ips
  from company_settings cs join profiles p on p.company_id = cs.company_id
  where p.id = auth.uid();

  select work_mode into v_mode from attendance_settings where user_id = auth.uid();

  v_enabled := coalesce(v_enabled, false);
  v_listed := coalesce(cardinality(v_ips), 0) > 0;
  v_matches := coalesce(v_ip = any(v_ips), false);

  return jsonb_build_object(
    'ok', not v_enabled or not v_listed or v_matches or coalesce(v_mode = 'wfh', false),
    'enabled', v_enabled,
    'ip_listed', v_listed,
    'ip_matches', v_matches,
    'ip', v_ip
  );
end;
$$;

revoke execute on function public.check_web_access() from public, anon;
grant execute on function public.check_web_access() to authenticated;

-- An old version without the device check, also removed by fix_repeat_check_in.sql.
drop function if exists public.record_punch(text, double precision, double precision, text);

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
begin
  select company_id into v_company_id from profiles where id = v_uid;

  if p_punch_type not in ('check_in', 'check_out') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_type', 'message', 'Unknown punch type.');
  end if;

  if coalesce(p_method, '') not in ('biometric', 'face', 'web') then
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

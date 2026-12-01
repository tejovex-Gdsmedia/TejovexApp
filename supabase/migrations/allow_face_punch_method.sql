-- attendance_punches.check_in_method/check_out_method reject anything but
-- 'biometric'/'regularized' — widen to also accept 'face' (server-side face
-- recognition check-in, 2026-11-27).
alter table public.attendance_punches
  drop constraint if exists attendance_punches_check_in_method_check,
  add constraint attendance_punches_check_in_method_check
    check (check_in_method is null or check_in_method in ('biometric', 'face', 'regularized')),
  drop constraint if exists attendance_punches_check_out_method_check,
  add constraint attendance_punches_check_out_method_check
    check (check_out_method is null or check_out_method in ('biometric', 'face', 'regularized'));

-- record_punch() previously hard-rejected anything but 'biometric'
-- (PRD 5.2, 2026-11-05). Face recognition check-in now also calls this
-- function with p_method = 'face', so allow that value too.
create or replace function public.record_punch(
  p_punch_type text,
  p_lat double precision default null,
  p_lng double precision default null,
  p_method text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_date date := public.ist_date();
  v_settings record;
  v_office record;
  v_punch record;
  v_distance double precision;
begin
  if p_punch_type not in ('check_in', 'check_out') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_type', 'message', 'Unknown punch type.');
  end if;

  -- Accepted verification methods: the phone's own biometric check
  -- (PRD 5.2, 2026-11-05), or server-side face recognition (2026-11-27).
  -- Regularized punches never go through this function, so there is no
  -- other value to allow here.
  if p_method not in ('biometric', 'face') then
    perform public.log_attendance_attempt(p_punch_type, 'invalid_method', p_lat, p_lng);
    return jsonb_build_object('ok', false, 'reason', 'invalid_method', 'message', 'Verify with fingerprint or Face Unlock.');
  end if;

  if exists (select 1 from calendar_days where date = v_date) then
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
        user_id, punch_date, work_mode, check_in_at, check_in_method, check_in_lat, check_in_lng
      ) values (
        v_uid, v_date, v_settings.work_mode, now(), p_method, p_lat, p_lng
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

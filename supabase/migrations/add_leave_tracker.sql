-- Leave tracker: every company's HR sets its own rules, and missed days come
-- out of leave. Off until HR turns it on. Run last. Safe to run again.

-- ----------------------------------------------------------------------------
-- 1. Rules
-- ----------------------------------------------------------------------------

-- annual_days stays the yearly total; credit says how it is handed out.
alter table public.leave_types add column if not exists credit text not null default 'year'
  check (credit in ('month', 'year'));
alter table public.leave_types add column if not exists carry_monthly boolean not null default true;
-- Days that move to the next leave year. Null means all of them.
alter table public.leave_types add column if not exists carry_yearly numeric default 0 check (carry_yearly >= 0);

create table if not exists public.leave_rules (
  company_id uuid primary key references public.companies(id) on delete cascade,
  enabled boolean not null default false,
  start_month date check (extract(day from start_month) = 1),
  year_start int not null default 1 check (year_start between 1 and 12),
  -- Weekday (0 = Sunday) to the weeks of the month it is off: {"0":[1,2,3,4,5],"6":[2,4]}
  weekly_offs jsonb not null default '{}',
  -- What a missed day uses. Null means it is unpaid.
  missed_type_id uuid references public.leave_types(id),
  short_day_half boolean not null default false,
  closed_until date,
  check (not enabled or start_month is not null)
);

create table if not exists public.leave_adjustments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  leave_type_id uuid not null references public.leave_types(id),
  month date not null default date_trunc('month', public.ist_date())::date,
  days numeric not null check (days <> 0),
  note text not null check (note <> ''),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.leave_closed_months (
  user_id uuid not null references public.profiles(id) on delete cascade,
  month date not null,
  data jsonb not null,
  primary key (user_id, month)
);

alter table public.attendance_settings add column if not exists track_leave boolean not null default true;

-- People may update their own row, so this has to list every HR-only column.
create or replace function public.enforce_attendance_settings_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_hr() then
    return new;
  end if;
  if (new.work_mode, new.office_id, new.shift_id, new.user_id, new.is_active, new.track_leave) is distinct from
     (old.work_mode, old.office_id, old.shift_id, old.user_id, old.is_active, old.track_leave) then
    raise exception 'Only HR can change office, shift, work mode, leave tracking, or active status.';
  end if;
  return new;
end;
$$;

-- leave_rules is written by save_leave_rules(), and closed months are only
-- read through leave_tracker(), so neither has a write policy.
alter table public.leave_rules enable row level security;
alter table public.leave_adjustments enable row level security;
alter table public.leave_closed_months enable row level security;

drop policy if exists "leave rules select" on public.leave_rules;
create policy "leave rules select" on public.leave_rules for select to authenticated
  using (public.is_attendance_admin() and company_id = public.my_company_id());

drop policy if exists "leave adjustments select" on public.leave_adjustments;
create policy "leave adjustments select" on public.leave_adjustments for select to authenticated
  using (user_id = auth.uid() or (public.is_attendance_admin() and company_id = public.my_company_id()));

drop policy if exists "leave adjustments insert" on public.leave_adjustments;
create policy "leave adjustments insert" on public.leave_adjustments for insert to authenticated
  with check (
    public.is_hr() and company_id = public.my_company_id()
    and exists (select 1 from public.profiles p where p.id = user_id and p.company_id = public.my_company_id())
    and exists (select 1 from public.leave_types t where t.id = leave_type_id and t.company_id = public.my_company_id())
  );

drop trigger if exists leave_rules_audit on public.leave_rules;
create trigger leave_rules_audit after insert or update on public.leave_rules
  for each row execute function public.log_audit_change();
drop trigger if exists leave_adjustments_audit on public.leave_adjustments;
create trigger leave_adjustments_audit after insert on public.leave_adjustments
  for each row execute function public.log_audit_change();

-- ----------------------------------------------------------------------------
-- 2. Weekly offs go into calendar_days, where check-in and reports look.
-- ----------------------------------------------------------------------------

create or replace function public.fill_weekly_offs(p_company uuid, p_from date)
returns void language sql security definer set search_path = public as $$
  insert into calendar_days (company_id, date, kind, name)
  select r.company_id, d::date, 'weekend', 'Weekly off'
  from leave_rules r,
    generate_series(p_from::timestamp, date_trunc('year', public.ist_date()::timestamp) + interval '2 years - 1 day', interval '1 day') d
  where r.company_id = p_company
    and r.weekly_offs -> extract(dow from d)::int::text @> to_jsonb(ceil(extract(day from d) / 7)::int)
  on conflict (company_id, date) do nothing;
$$;

create or replace function public.save_leave_rules(
  p_enabled boolean, p_start date, p_year_start int, p_weekly_offs jsonb, p_missed_type uuid, p_short_day_half boolean
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_company uuid := public.my_company_id();
  v_old leave_rules;
  v_start date := date_trunc('month', p_start)::date;
  v_from date;
begin
  if not public.is_hr() or v_company is null then
    return jsonb_build_object('ok', false, 'message', 'Only HR can change leave rules.');
  end if;
  if p_enabled and v_start is null then
    return jsonb_build_object('ok', false, 'message', 'Choose the month counting starts.');
  end if;
  if p_missed_type is not null and not exists (select 1 from leave_types where id = p_missed_type and company_id = v_company) then
    return jsonb_build_object('ok', false, 'message', 'Choose one of your own leave types for missed days.');
  end if;

  select * into v_old from leave_rules where company_id = v_company;
  if v_old.closed_until is not null then
    v_start := v_old.start_month;
  end if;

  insert into leave_rules (company_id, enabled, start_month, year_start, weekly_offs, missed_type_id, short_day_half)
  values (v_company, p_enabled, v_start, p_year_start, p_weekly_offs, p_missed_type, p_short_day_half)
  on conflict (company_id) do update set
    enabled = excluded.enabled, start_month = excluded.start_month, year_start = excluded.year_start,
    weekly_offs = excluded.weekly_offs, missed_type_id = excluded.missed_type_id, short_day_half = excluded.short_day_half;

  -- Once it is on, a new pattern applies from tomorrow: changing past days
  -- would turn old Sundays into missed days.
  if v_old.enabled or not p_enabled then
    v_from := public.ist_date() + 1;
  else
    v_from := least(public.ist_date(), greatest(v_start, (v_old.closed_until + interval '1 month')::date));
  end if;
  if not p_enabled or v_old.enabled is not true or v_old.weekly_offs is distinct from p_weekly_offs then
    delete from calendar_days
    where company_id = v_company and kind = 'weekend' and name = 'Weekly off' and date >= v_from;
  end if;
  if p_enabled then
    perform public.fill_weekly_offs(v_company, v_from);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Counting. Worked out from attendance each time, so a corrected check-in
--    gives the day back. Closed months are read as they were saved.
-- ----------------------------------------------------------------------------

create or replace function public.leave_months(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public.ist_date();
  v_this date := date_trunc('month', public.ist_date())::date;
  v_company uuid;
  v_joined date;
  v_half_hours numeric;
  v_rules leave_rules;
  v_from date;
  v_first boolean;
  v_left jsonb := '{}';
  v_out jsonb;
  v_types jsonb;
  v_unpaid numeric;
  v_used numeric;
  v_available numeric;
  v_paid numeric;
  m record;
  t record;
begin
  select p.company_id, coalesce(p.date_of_joining, public.ist_date(p.created_at)), s.half_day_hours
  into v_company, v_joined, v_half_hours
  from profiles p
  left join attendance_settings a on a.user_id = p.id
  left join shifts s on s.id = a.shift_id
  where p.id = p_user;

  select * into v_rules from leave_rules where company_id = v_company;

  select coalesce(jsonb_agg(data || '{"closed": true}' order by month), '[]') into v_out
  from leave_closed_months where user_id = p_user;
  v_first := jsonb_array_length(v_out) = 0;
  if not v_first then
    select coalesce(jsonb_object_agg(x ->> 'id', x -> 'left'), '{}') into v_left
    from jsonb_array_elements(v_out -> -1 -> 'types') x;
  end if;

  v_from := greatest(
    v_rules.start_month, date_trunc('month', v_joined)::date, (v_rules.closed_until + interval '1 month')::date
  );

  for m in
    with days as (
      select d::date as day
      from generate_series(greatest(v_from, v_joined)::timestamp, v_this + interval '1 month - 1 day', interval '1 day') d
      where not exists (select 1 from calendar_days c where c.company_id = v_company and c.date = d::date)
    ), marked as (
      select
        day,
        l.leave_type_id,
        case when l.half_day then 0.5 when l.half_day is false then 1 else 0 end as on_leave,
        case
          when day >= v_today or l.half_day is false then 0
          when a.check_in_at is null then case when l.half_day then 0.5 else 1 end
          when v_rules.short_day_half and l.half_day is null
            and extract(epoch from a.check_out_at - a.check_in_at) < v_half_hours * 3600 then 0.5
          else 0
        end as missed
      from days
      left join lateral (
        select r.leave_type_id, r.half_day from leave_requests r
        where r.user_id = p_user and r.status = 'approved' and day between r.from_date and r.to_date
        limit 1
      ) l on true
      left join attendance_punches a on a.user_id = p_user and a.punch_date = day
    ), by_type as (
      select date_trunc('month', day) as mon, leave_type_id, sum(on_leave) as n
      from marked where on_leave > 0 group by 1, 2
    )
    select
      g::date as mon,
      coalesce((select jsonb_object_agg(leave_type_id, n) from by_type where mon = g), '{}') as used,
      coalesce((select sum(missed) from marked where date_trunc('month', day) = g), 0) as missed,
      coalesce((
        select jsonb_agg(jsonb_build_object('date', day, 'days', missed) order by day)
        from marked where missed > 0 and date_trunc('month', day) = g
      ), '[]') as missed_days
    from generate_series(v_from::timestamp, v_this::timestamp, interval '1 month') g
    order by g
  loop
    v_types := '[]';
    v_unpaid := case when v_rules.missed_type_id is null then m.missed else 0 end;

    for t in select * from leave_types where company_id = v_company order by name loop
      v_used := coalesce((m.used ->> t.id::text)::numeric, 0)
        + case when t.id = v_rules.missed_type_id then m.missed else 0 end;
      if not t.is_paid then
        v_unpaid := v_unpaid + v_used;
        continue;
      end if;

      -- Carried over
      v_available := coalesce((v_left ->> t.id::text)::numeric, 0);
      if extract(month from m.mon) = v_rules.year_start then
        v_available := least(v_available, t.carry_yearly);
      end if;
      if t.credit = 'month' then
        if not t.carry_monthly then
          v_available := least(v_available, 0);
        end if;
        v_available := v_available + t.annual_days / 12;
      elsif v_first or extract(month from m.mon) = v_rules.year_start then
        -- Part of the year for someone starting in the middle, to the nearest half day.
        v_available := v_available
          + round(t.annual_days * (12 - mod(extract(month from m.mon)::int - v_rules.year_start + 12, 12)) / 6) / 2;
      end if;

      -- Days HR added before the first month count in it.
      v_available := v_available + coalesce((
        select sum(days) from leave_adjustments
        where user_id = p_user and leave_type_id = t.id and (month = m.mon or (v_first and month < m.mon))
      ), 0);

      v_paid := least(v_used, greatest(v_available, 0));
      v_unpaid := v_unpaid + v_used - v_paid;
      v_types := v_types || jsonb_build_object(
        'id', t.id, 'name', t.name, 'available', round(v_available, 4), 'used', v_used, 'left', round(v_available - v_paid, 4)
      );
      v_left := v_left || jsonb_build_object(t.id, round(v_available - v_paid, 4));
    end loop;

    v_out := v_out || jsonb_build_object(
      'month', m.mon, 'closed', false, 'unpaid', round(v_unpaid, 4), 'missed', m.missed_days, 'types', v_types
    );
    v_first := false;
  end loop;

  return v_out;
end;
$$;

-- HR and managers get everyone in their company, or one person; everyone else
-- gets only themselves. Empty while the tracker is off.
create or replace function public.leave_tracker(p_user uuid default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', p.id,
    'tracked', a.track_leave,
    'starts', r.start_month,
    'months', case when a.track_leave then (
      select coalesce(jsonb_agg(x order by x ->> 'month'), '[]')
      from (
        select x from jsonb_array_elements(public.leave_months(p.id)) x order by x ->> 'month' desc limit 12
      ) recent
    ) else '[]' end
  ) order by p.full_name), '[]')
  from profiles p
  join leave_rules r on r.company_id = p.company_id and r.enabled
  join attendance_settings a on a.user_id = p.id and a.is_active
  where p.company_id = public.my_company_id()
    and (p.id = auth.uid() or public.is_attendance_admin())
    and (p_user is null or p.id = p_user);
$$;

revoke execute on function public.leave_months(uuid) from public, anon, authenticated;
revoke execute on function public.fill_weekly_offs(uuid, date) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. HR actions
-- ----------------------------------------------------------------------------

create or replace function public.close_leave_month(p_month date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_company uuid := public.my_company_id();
  v_rules leave_rules;
begin
  select * into v_rules from leave_rules where company_id = v_company and enabled for update;
  if not public.is_hr() or v_rules.company_id is null then
    return jsonb_build_object('ok', false, 'message', 'Only HR can close a month.');
  end if;
  if p_month <> date_trunc('month', p_month)::date or p_month >= date_trunc('month', public.ist_date())::date
    or p_month < v_rules.start_month or p_month <= v_rules.closed_until then
    return jsonb_build_object('ok', false, 'message', 'Only a finished month that is still open can be closed.');
  end if;

  insert into leave_closed_months (user_id, month, data)
  select p.id, (x ->> 'month')::date, x
  from profiles p
  join attendance_settings a on a.user_id = p.id and a.is_active and a.track_leave,
    jsonb_array_elements(public.leave_months(p.id)) x
  where p.company_id = v_company and not (x ->> 'closed')::boolean and (x ->> 'month')::date <= p_month;

  update leave_rules set closed_until = p_month where company_id = v_company;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.add_leave_for(
  p_user uuid, p_leave_type_id uuid, p_from date, p_to date, p_half_day boolean, p_reason text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_company uuid := public.my_company_id();
  v_to date := case when p_half_day then p_from else p_to end;
begin
  if not public.is_hr()
    or not exists (select 1 from profiles where id = p_user and company_id = v_company)
    or not exists (select 1 from leave_types where id = p_leave_type_id and company_id = v_company) then
    return jsonb_build_object('ok', false, 'message', 'Only HR can add leave for someone.');
  end if;
  if v_to < p_from then
    return jsonb_build_object('ok', false, 'message', 'End date must be on or after the start date.');
  end if;
  if exists (select 1 from leave_rules where company_id = v_company and p_from < closed_until + interval '1 month') then
    return jsonb_build_object('ok', false, 'message', 'That month is closed. Add or remove days instead.');
  end if;
  if exists (
    select 1 from leave_requests
    where user_id = p_user and status in ('pending', 'manager_approved', 'approved')
      and daterange(from_date, to_date, '[]') && daterange(p_from, v_to, '[]')
  ) then
    return jsonb_build_object('ok', false, 'message', 'They already have leave or a waiting request on those dates.');
  end if;

  insert into leave_requests (user_id, company_id, leave_type_id, from_date, to_date, half_day, reason, status, hr_id, hr_decided_at)
  values (p_user, v_company, p_leave_type_id, p_from, v_to, p_half_day, coalesce(p_reason, ''), 'approved', auth.uid(), now());
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.remove_leave(p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_hr() then
    return jsonb_build_object('ok', false, 'message', 'Only HR can remove leave.');
  end if;
  update leave_requests l
  set status = 'rejected', hr_id = auth.uid(), hr_decided_at = now(), hr_comment = 'Removed by HR'
  where id = p_request_id and status = 'approved' and company_id = public.my_company_id()
    and not exists (
      select 1 from leave_rules r where r.company_id = l.company_id and l.from_date < r.closed_until + interval '1 month'
    );
  if not found then
    return jsonb_build_object('ok', false, 'message', 'This leave is in a closed month, or was already removed.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- With the tracker on, days beyond the allowance are unpaid instead of refused.
-- Otherwise unchanged from add_multi_tenancy.sql.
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

  if not exists (
    select 1 from leave_rules where company_id = v_req.company_id and enabled and v_req.from_date >= start_month
  ) then
    v_days := case when v_req.half_day then 0.5 else (v_req.to_date - v_req.from_date + 1)::numeric end;
    v_year := extract(year from v_req.from_date);

    select * into v_balance from leave_balances
    where user_id = v_req.user_id and leave_type_id = v_req.leave_type_id and year = v_year;

    if v_balance is null or (v_balance.allocated - v_balance.used) < v_days then
      return jsonb_build_object('ok', false, 'reason', 'insufficient_balance', 'message', 'Not enough leave balance remaining.');
    end if;

    update leave_balances set used = used + v_days where id = v_balance.id;
  end if;

  update leave_requests set
    status = 'approved', hr_id = auth.uid(), hr_decided_at = now(), hr_comment = p_comment
  where id = p_request_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. Keep weekly offs filled in for this year and the next.
-- ----------------------------------------------------------------------------

create extension if not exists pg_cron;
select cron.schedule('weekly-offs', '0 20 1 * *',
  'select public.fill_weekly_offs(company_id, public.ist_date()) from public.leave_rules where enabled');

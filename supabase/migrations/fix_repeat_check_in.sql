-- Fix: checking in twice before checking out replaced the first check-in time,
-- and a correction could be requested for a punch that already exists.
-- Run last, after every other migration. Safe to run more than once.

-- "v_punch is not null" is only true when EVERY column of the row is filled,
-- so it was false for anyone who had not checked out yet. The column check
-- that follows it is enough on its own.
do $$
declare
  f record;
begin
  for f in
    select oid from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname in ('record_punch', 'apply_regularization_request')
  loop
    execute replace(pg_get_functiondef(f.oid), 'v_punch is not null and ', '');
  end loop;
end;
$$;

-- An old version without the device check was never removed, so it could be
-- called directly to get around the one-phone-per-person rule.
drop function if exists public.record_punch(text, double precision, double precision, text);

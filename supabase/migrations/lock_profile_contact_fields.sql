-- Phone/WhatsApp number are now set once at sign-up and are admin-managed
-- after that: an employee can view their own, but only HR or a manager can
-- ever change them (for any employee), enforced here at the DB layer so a
-- direct API call can't bypass what the UI simply chooses not to show.
-- Run after attendance.sql (needs public.is_attendance_admin()).

-- `phone` already existed in production (added manually, outside any
-- committed migration) — this makes that official and keeps the file
-- runnable on a fresh database too.
alter table public.profiles add column if not exists phone text;

-- Previously only `full_name` was self-editable (see schema.sql). Both
-- roles share the single Postgres `authenticated` role, so column grants
-- can't distinguish employee vs HR/manager on their own — the trigger below
-- does that part.
grant update (phone, whatsapp_number) on public.profiles to authenticated;

-- "own profile update" (schema.sql) only ever allowed id = auth.uid(); add a
-- second, OR'd policy so HR/managers can update *any* employee's row.
create policy "admin update any profile" on public.profiles for update to authenticated
  using (public.is_attendance_admin())
  with check (public.is_attendance_admin());

-- Blocks an employee from changing phone/whatsapp_number even on their own
-- row (which the self-update policy above would otherwise allow); HR/manager
-- are unrestricted since they need to edit any employee's.
create function public.enforce_profile_contact_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_attendance_admin() then
    return new;
  end if;
  if (new.phone, new.whatsapp_number) is distinct from (old.phone, old.whatsapp_number) then
    raise exception 'Only HR or a manager can change your phone or WhatsApp number';
  end if;
  return new;
end;
$$;

create trigger profiles_enforce_contact_update
  before update on public.profiles
  for each row execute function public.enforce_profile_contact_update();

-- Capture phone/whatsapp at sign-up time — the one point an employee sets
-- their own contact info, via the initial row insert rather than a later
-- update (so the trigger above never has to special-case "first time").
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone, whatsapp_number)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), 'New user'),
    nullif(new.raw_user_meta_data->>'phone', ''),
    nullif(new.raw_user_meta_data->>'whatsapp_number', '')
  );
  return new;
end;
$$;

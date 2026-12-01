-- Adds a manager-employee reporting hierarchy to profiles, for the home
-- screen's "Reportees" list (manager sees only their own direct reports'
-- live attendance status). Nullable and non-breaking: until HR/a manager
-- assigns it per employee (Admin -> Employees screen), the app falls back
-- to showing all company employees as reportees for a manager/HR user.
-- Run after lock_profile_contact_fields.sql (re-uses its is_attendance_admin
-- gate and extends its enforce_profile_contact_update() trigger).

alter table public.profiles add column if not exists manager_id uuid references public.profiles(id) on delete set null;

alter table public.profiles drop constraint if exists profiles_manager_not_self;
alter table public.profiles add constraint profiles_manager_not_self check (manager_id is distinct from id);

-- Same pattern as phone/whatsapp_number: both roles share the single
-- Postgres `authenticated` role, so the trigger below (not the grant) is
-- what actually restricts this to HR/managers.
grant update (manager_id) on public.profiles to authenticated;

-- Extends the existing contact-field trigger to also cover manager_id, and
-- validates it stays within the same company when an admin sets it.
create or replace function public.enforce_profile_contact_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_attendance_admin() then
    if new.manager_id is not null and new.manager_id is distinct from old.manager_id then
      if not exists (
        select 1 from public.profiles m where m.id = new.manager_id and m.company_id = new.company_id
      ) then
        raise exception 'manager_id must reference an employee in the same company';
      end if;
    end if;
    return new;
  end if;
  if (new.phone, new.whatsapp_number, new.manager_id) is distinct from (old.phone, old.whatsapp_number, old.manager_id) then
    raise exception 'Only HR or a manager can change your phone, WhatsApp number, or reporting manager';
  end if;
  return new;
end;
$$;

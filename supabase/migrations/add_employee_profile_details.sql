-- Employee profile detail page (requested as a Zoho People-style profile
-- view, opened by a manager/HR from Reportees or Admin -> Employees, or by
-- an employee on their own profile). Adds the work-info fields that
-- screen needs and this app didn't track yet.
-- Run after add_manager_hierarchy.sql (extends its trigger).

alter table public.profiles add column if not exists department text;
alter table public.profiles add column if not exists designation text;
alter table public.profiles add column if not exists employment_type text;
alter table public.profiles add column if not exists date_of_joining date;

alter table public.profiles drop constraint if exists profiles_employment_type_check;
alter table public.profiles add constraint profiles_employment_type_check
  check (employment_type is null or employment_type in ('permanent', 'contract', 'intern'));

-- Same reasoning as manager_id in add_manager_hierarchy.sql: HR and
-- employees share the single `authenticated` Postgres role, so the column
-- grant alone can't restrict this to HR — the trigger below does that.
grant update (department, designation, employment_type, date_of_joining) on public.profiles to authenticated;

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
  if (new.phone, new.whatsapp_number, new.manager_id, new.department, new.designation, new.employment_type, new.date_of_joining)
     is distinct from
     (old.phone, old.whatsapp_number, old.manager_id, old.department, old.designation, old.employment_type, old.date_of_joining) then
    raise exception 'Only HR or a manager can change your profile details';
  end if;
  return new;
end;
$$;

-- Identity documents (PAN / Aadhaar / UAN): a separate table, not columns on
-- `profiles` — `profiles` is readable company-wide ("profiles readable",
-- using(true) scoped only by company), fine for a name/department, wrong
-- for a government ID. Here: an employee can read only their own row, HR
-- can read/write any row in their company, and a plain manager gets
-- neither — stricter than is_attendance_admin() on purpose.
create table if not exists public.employee_identity_docs (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  pan text,
  aadhaar text,
  uan text,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

alter table public.employee_identity_docs enable row level security;

drop policy if exists "identity docs select" on public.employee_identity_docs;
create policy "identity docs select" on public.employee_identity_docs for select to authenticated
  using (user_id = auth.uid() or public.is_hr());

drop policy if exists "identity docs write" on public.employee_identity_docs;
create policy "identity docs write" on public.employee_identity_docs for all to authenticated
  using (public.is_hr())
  with check (public.is_hr() and company_id = public.my_company_id());

create or replace function public.touch_identity_doc_update()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  new.updated_by = auth.uid();
  return new;
end;
$$;

drop trigger if exists employee_identity_docs_touch on public.employee_identity_docs;
create trigger employee_identity_docs_touch
  before update on public.employee_identity_docs
  for each row execute function public.touch_identity_doc_update();

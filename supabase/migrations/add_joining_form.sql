-- Joining form: an invited person fills in their details and gets a login.
-- Run after add_employee_profile_details.sql and add_web_login_restriction.sql.
-- Safe to run more than once.

-- Login addresses are generated as first.last@<email_domain>.
alter table public.company_settings add column if not exists email_domain text;

-- Both tables are written only by the complete-joining edge function (service
-- role), so there are deliberately no insert/update/delete policies.
create table if not exists public.employee_joining_details (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  personal_email text not null,
  address text not null,
  emergency_name text not null,
  emergency_relation text not null,
  emergency_phone text not null,
  submitted_at timestamptz not null default now()
);
alter table public.employee_joining_details enable row level security;

drop policy if exists "joining details select" on public.employee_joining_details;
create policy "joining details select" on public.employee_joining_details for select to authenticated
  using (
    user_id = auth.uid()
    or (public.is_attendance_admin() and company_id = public.my_company_id())
  );

create table if not exists public.employee_bank_details (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  account_holder text not null,
  account_number text not null,
  ifsc text not null,
  updated_at timestamptz not null default now()
);
alter table public.employee_bank_details enable row level security;

-- HR only, like the identity documents: a plain manager gets no rows.
drop policy if exists "bank details select" on public.employee_bank_details;
create policy "bank details select" on public.employee_bank_details for select to authenticated
  using (user_id = auth.uid() or (public.is_hr() and company_id = public.my_company_id()));

-- Fix: is_hr() alone let HR in any company read and change every company's
-- PAN/Aadhaar/UAN.
drop policy if exists "identity docs select" on public.employee_identity_docs;
create policy "identity docs select" on public.employee_identity_docs for select to authenticated
  using (user_id = auth.uid() or (public.is_hr() and company_id = public.my_company_id()));

drop policy if exists "identity docs write" on public.employee_identity_docs;
create policy "identity docs write" on public.employee_identity_docs for all to authenticated
  using (public.is_hr() and company_id = public.my_company_id())
  with check (public.is_hr() and company_id = public.my_company_id());

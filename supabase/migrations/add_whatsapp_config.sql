-- WhatsApp notifications (AutomateChats provider).
-- Run after attendance.sql (needs public.is_attendance_admin()).

-- Each employee's own WhatsApp number, used as the send-to for template messages.
alter table public.profiles add column if not exists whatsapp_number text;

-- schema.sql revokes all column-level UPDATE on profiles for `authenticated`
-- except `full_name` (see "revoke update ... grant update (full_name)");
-- employees need their own whatsapp_number updatable too.
grant update (whatsapp_number) on public.profiles to authenticated;

-- Company-level WhatsApp provider config. Single-company mode: exactly one
-- row is expected to exist; the edge function just grabs the first row
-- rather than matching a specific creator.
create table if not exists public.company_settings (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references public.profiles(id) not null unique,
  whatsapp_api_key text,
  whatsapp_channel_id text,
  whatsapp_provider text not null default 'automatechats',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.company_settings enable row level security;

create policy "manager_hr_access" on public.company_settings
  using (public.is_attendance_admin())
  with check (public.is_attendance_admin());

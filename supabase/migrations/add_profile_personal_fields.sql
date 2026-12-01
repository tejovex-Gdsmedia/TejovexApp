-- Adds the "Personal Details" and "System Fields" sections to the employee
-- profile screen (app/(app)/employee/[id].tsx), plus a profile picture.
-- Run after add_employee_profile_details.sql.

-- Personal Details: self-editable (unlike work info/identity docs, these
-- aren't admin-managed) — HR/manager can still edit any profile via the
-- existing "admin update any profile" policy from lock_profile_contact_fields.sql.
alter table public.profiles add column if not exists date_of_birth date;
alter table public.profiles add column if not exists gender text;
alter table public.profiles add column if not exists marital_status text;
alter table public.profiles add column if not exists about_me text;
alter table public.profiles add column if not exists avatar_url text;

alter table public.profiles drop constraint if exists profiles_gender_check;
alter table public.profiles add constraint profiles_gender_check
  check (gender is null or gender in ('male', 'female', 'other'));

alter table public.profiles drop constraint if exists profiles_marital_status_check;
alter table public.profiles add constraint profiles_marital_status_check
  check (marital_status is null or marital_status in ('single', 'married'));

grant update (date_of_birth, gender, marital_status, about_me, avatar_url) on public.profiles to authenticated;

-- System Fields: who created this profile row and when it was last changed.
alter table public.profiles add column if not exists created_by uuid references public.profiles(id) on delete set null;
alter table public.profiles add column if not exists updated_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_by uuid references public.profiles(id) on delete set null;

-- Self-attributed for every signup path (create-company, accept-invite,
-- invite-employee all go through this same trigger) — there's no inviter
-- identity available here without also redeploying invite-employee to pass
-- it through, so "Added By" shows the account itself rather than the HR/
-- manager who actually invited it. Documented as a known simplification.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone, whatsapp_number, created_by)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), 'New user'),
    nullif(new.raw_user_meta_data->>'phone', ''),
    nullif(new.raw_user_meta_data->>'whatsapp_number', ''),
    new.id
  );
  return new;
end;
$$;

-- Stamps updated_at/updated_by on every change, regardless of which columns
-- were touched — separate trigger from enforce_profile_contact_update()
-- (lock_profile_contact_fields.sql / add_manager_hierarchy.sql /
-- add_employee_profile_details.sql) so that one keeps doing just its own
-- admin-only-fields check; Postgres runs both BEFORE UPDATE triggers.
create or replace function public.touch_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at = now();
  new.updated_by = auth.uid();
  return new;
end;
$$;

drop trigger if exists profiles_touch_update on public.profiles;
create trigger profiles_touch_update
  before update on public.profiles
  for each row execute function public.touch_profile_update();

-- Profile picture storage. Public bucket (profile photos aren't sensitive,
-- same call as task-attachments in add_task_attachments.sql), but scoped
-- tighter than that bucket: a user may only write under a path prefixed
-- with their own user id, not anywhere in the bucket.
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

drop policy if exists "avatar public read" on storage.objects;
create policy "avatar public read" on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "avatar upload own folder" on storage.objects;
create policy "avatar upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatar update own folder" on storage.objects;
create policy "avatar update own folder" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatar delete own folder" on storage.objects;
create policy "avatar delete own folder" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

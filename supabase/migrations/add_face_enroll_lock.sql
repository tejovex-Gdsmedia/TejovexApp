-- One-time face enrollment lock: an employee can enroll their face once.
-- Re-enrolling (e.g. recognition keeps failing) requires HR to flip
-- `unlocked` on for that employee; the moment a new embedding is
-- successfully written, the trigger below consumes the unlock automatically
-- so HR never has to remember to turn it back off.
--
-- This deliberately does NOT touch face_embeddings' RLS (self-select only,
-- service-role write) — HR manages access through this table alone, never
-- reading the raw embedding vectors.
create table public.face_enroll_access (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  unlocked boolean not null default false,
  enrolled_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.face_enroll_access enable row level security;

create policy "face enroll access select" on public.face_enroll_access for select to authenticated
  using (user_id = auth.uid() or public.is_hr());

-- HR-only write. An employee has no insert/update policy at all here, so
-- they cannot self-unlock by writing to this table directly.
create policy "face enroll access hr write" on public.face_enroll_access for all to authenticated
  using (public.is_hr()) with check (public.is_hr());

-- Runs as the function owner (security definer), which bypasses RLS the
-- same way provision_attendance_settings() already does elsewhere in this
-- schema — so this works even though employees have no write policy above.
create function public.reset_face_enroll_unlock()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into face_enroll_access (user_id, unlocked, enrolled_at, updated_at)
  values (new.user_id, false, now(), now())
  on conflict (user_id) do update
    set unlocked = false, enrolled_at = now(), updated_at = now();
  return new;
end;
$$;

create trigger face_embeddings_reset_unlock
  after insert or update on public.face_embeddings
  for each row execute function public.reset_face_enroll_unlock();

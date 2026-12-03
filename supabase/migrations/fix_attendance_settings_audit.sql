-- Fix: HR could not change an employee's office, shift, work mode or status.
-- Run after add_multi_tenancy.sql. Safe to run more than once.

-- attendance_settings has no "id" column (its key is user_id), so reading
-- new.id here made every update to that table fail.
create or replace function public.log_audit_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('UPDATE', 'INSERT') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
begin
  insert into audit_logs (actor_id, action, entity, entity_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name, coalesce(v_row->>'id', v_row->>'user_id')::uuid, v_old, v_new);
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- The same failure stopped sign-up from linking these rows to a company, which
-- hides them from HR.
update public.attendance_settings s set company_id = p.company_id
from public.profiles p
where p.id = s.user_id and p.company_id is not null and s.company_id is distinct from p.company_id;

-- Fixes "managers cannot create tasks" (new row violates row-level security
-- policy for table "tasks") introduced by add_multi_tenancy.sql.
--
-- INSERT ... RETURNING (exactly what createTask()'s .insert().select("id")
-- does) also has to satisfy the table's SELECT policy on the new row, not
-- just the INSERT policy's WITH CHECK. "tasks select" calls
-- can_view_task(id), and can_view_task() was changed in add_multi_tenancy.sql
-- to run a mandatory company-match EXISTS subquery against tasks itself
-- *before* checking role — a self-referential query against the very row
-- being inserted, in the same statement, which Postgres's RLS can't
-- reliably see. Before that change, can_view_task() checked is_manager()
-- FIRST in an OR chain, short-circuiting before ever reaching that
-- self-referencing subquery for a manager — which is why this only broke
-- once company-scoping was added.
--
-- Fix: "tasks select" no longer routes through can_view_task() at all. It
-- doesn't need a subquery back into tasks — company_id/assignee_id are
-- already columns of the row being evaluated. can_view_task() itself is
-- untouched and still used correctly by checklist_items/task_subscribers/
-- task_reminders/comments/task_activity, where querying tasks from a
-- DIFFERENT table's policy isn't self-referential.

drop policy if exists "tasks select" on public.tasks;
create policy "tasks select" on public.tasks for select to authenticated
  using (
    company_id = public.my_company_id()
    and (
      public.is_manager()
      or assignee_id = auth.uid()
      or exists (select 1 from public.task_subscribers s where s.task_id = id and s.user_id = auth.uid())
    )
  );

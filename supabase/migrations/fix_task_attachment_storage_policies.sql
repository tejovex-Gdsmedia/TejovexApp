-- Security fix: the "task-attachments" storage object policies for
-- INSERT/DELETE only checked `auth.uid() IS NOT NULL` — any signed-in user
-- in ANY company could overwrite or delete any other user's attachment,
-- despite the DELETE policy being named "Uploader can delete own attachment
-- objects". New uploads now use a `${uploaderId}/${taskId}/...` path (see
-- src/utils/storage.ts), matching the "avatars" bucket's folder-ownership
-- pattern, so RLS can key off the first path segment.
--
-- Pre-existing attachments uploaded before this fix used a `${taskId}/...`
-- path with no uploader prefix; this migration leaves `task_attachments`
-- table rows alone (they remain readable/linked as before, since the table
-- RLS is unaffected) but those old storage objects no longer match the new
-- ownership check, so they become read-only going forward rather than open
-- to anyone — acceptable since mutating historical attachments was never a
-- legitimate flow.

drop policy if exists "Authenticated upload task attachments" on storage.objects;
drop policy if exists "Uploader can delete own attachment objects" on storage.objects;

create policy "Uploader can upload own attachment objects"
  on storage.objects for insert
  with check (
    bucket_id = 'task-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Uploader or manager can delete attachment objects"
  on storage.objects for delete
  using (
    bucket_id = 'task-attachments'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_manager()
      or public.is_hr()
    )
  );

-- The table-level DELETE policy's name already promised manager access;
-- its `using` clause never actually granted it. Fix to match.
drop policy if exists "Uploaders and managers can delete attachments" on task_attachments;

create policy "Uploaders and managers can delete attachments"
  on task_attachments for delete
  using (
    auth.uid() = uploader_id
    or public.is_manager()
    or public.is_hr()
  );

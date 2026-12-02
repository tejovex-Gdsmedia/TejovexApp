# PROGRESS.md — TaskManager (Tejovex)

_Last updated: 2026-12-02_

---

## Current state
App is functional and in active development. Auth, task management, and the full attendance module (check-in/out, leaves, regularization, admin dashboards) are all working. The UI has been polished: custom dialogs everywhere, eye toggle on password fields, priority dropdown in My Tasks. Multi-tenant SaaS conversion (companies, invite links, per-company data isolation) is deployed and confirmed working end-to-end as of 2026-12-01 — "Create a company" sign-up tested live — see "Recently completed" below.

---

## Completed features

### Auth
- Sign-in / Sign-up (`app/(auth)/sign-in.tsx`, `sign-up.tsx`)
- Email confirmation flow on sign-up
- Biometric (fingerprint/Face ID) login via `expo-local-authentication`
- Post-login flash fixed: `app/(app)/index.tsx` redirects to home; loading state covers profile fetch

### Home & navigation
- Home dashboard with 2-column grid cards (`app/(app)/home.tsx`)
- TopBar with Tejovex logo, notification bell, and avatar (`src/components/layout/Screen.tsx`)
- Avatar navigates to profile screen (`app/(app)/profile.tsx`)
- Floating bottom tab bar; Home tab button navigates to home outside the tab group

### Tasks
- My Tasks with search, date-range chips, priority dropdown, category and assignee filters (`app/(app)/(tabs)/my-tasks.tsx`)
- Delegated tasks tab (manager only)
- Team view tab (manager only)
- Task detail / edit / delete (`app/(app)/task/[id].tsx`)
- Create task (manager only) — `/task/new`
- Status tabs: Overdue / Pending / In Progress / Complete
- Zustand store (`src/store/taskStore.ts`) synced with Supabase

### Attendance
- Check-in with GPS verification and biometric consent (`app/(app)/attendance/check-in.tsx`)
- Check-out (`app/(app)/attendance/check-out.tsx`)
- Offline punch queue (`src/attendance/offlineQueue.ts`)
- Employee: Leaves tab, Regularize tab, Change Password tab
- Admin: Approvals, Calendar, Employees, Offices, Shifts, Reports, Leave Types, Blocked Attempts

### UI polish
- Custom `AppDialog` replaces all native `Alert.alert` calls across the codebase
- `PremiumInput` has eye toggle for password fields
- Priority filter is a single dropdown (not 3 chips)
- `Screen` wrapper with optional watermark background

---

## In progress
- Face recognition biometric attendance (Step 3: APK build + end-to-end test)

---

## Recently completed

### Security audit: fixed 3 auth-bypass/IDOR vulnerabilities (2026-12-02)
- **Why**: a security audit of the real codebase (not a diff) flagged 3 high/medium-confidence, concretely exploitable issues — all backend trust-boundary gaps, not client-side
- **Face server had no authentication at all** (`face-server/main.py`): `/enroll`, `/verify`, `/unenroll/{user_id}` took `user_id` straight from the caller with no JWT check, while writing via the service-role key (bypasses RLS). Anyone who could reach the server could overwrite any employee's face embedding — bypassing the HR re-enrollment lock entirely — then pass face verification as that employee. Fixed: added `verify_caller()` (validates the bearer token against Supabase Auth), `/enroll` and `/verify` now require the caller's own id to match `user_id`, `/enroll` also re-checks `face_enroll_access.unlocked` server-side (previously only enforced in the React Native screen), and `/unenroll` requires self or HR. `src/attendance/faceApi.ts` now attaches the signed-in user's session token as `Authorization: Bearer ...` on every call
- **`send-push`/`send-whatsapp` Edge Functions had no auth check** (unlike `invite-employee`, which already verified the caller): any caller could notify/message any user with fully attacker-controlled content by just supplying a `userId`. Fixed: both now verify the caller's JWT (same pattern as `invite-employee`) and only allow notifying yourself, or — for the two real call sites (task assignment, leave decisions) — a manager/HR notifying someone in their own company
- **`task-attachments` storage bucket allowed any signed-in user (any company) to overwrite/delete any file**: the INSERT/DELETE `storage.objects` policies only checked `auth.uid() IS NOT NULL`, with no ownership match, despite the DELETE policy being named "Uploader can delete own attachment objects." Fixed in `supabase/migrations/fix_task_attachment_storage_policies.sql`: new uploads use a `${uploaderId}/${taskId}/...` path (changed in `src/utils/storage.ts`'s `uploadTaskFile`/`uploadTaskFiles`, now also used by `taskStore.ts`'s two call sites), and the storage policies key off that prefix (uploader, or a manager/HR, may write/delete). Also fixed the matching `task_attachments` table DELETE policy, which had the same name-vs-behavior mismatch
- **Not fixed, flagged only**: `is_manager()`/`is_hr()` (used by the new storage/table delete policies above) check role only, not company — a manager in one company could still delete another company's task attachment if they guessed its storage path. This matches an existing, broader pattern already present elsewhere in the schema (not newly introduced here) and wasn't in scope for this pass
- **SQL**: run `supabase/migrations/fix_task_attachment_storage_policies.sql` in the Supabase SQL Editor
- **Deploy**: `npx supabase functions deploy send-push send-whatsapp`; restart the face server (`face-server/`) to pick up `main.py`'s changes
- **Not yet verified end-to-end**: `tsc --noEmit` and a Python syntax check both pass, but none of the three fixes have been exercised live (face enroll/verify needs a device camera; the edge functions need a deployed redeploy + real session tokens; the storage policy needs the SQL migration run against the real DB first)

### Committed and pushed everything to GitHub (2026-12-01)
- **Why**: this entire changeset — today's work plus everything built in prior sessions (multi-tenancy, face recognition, device binding, WhatsApp notifications) — had been sitting uncommitted locally since commit `fb72898`
- Pushed as one comprehensive commit rather than split per feature: shared files (`src/attendance/api.ts`, `app/(app)/attendance/admin/employees.tsx`, `app/(app)/profile.tsx`, etc.) had already been edited by multiple features in sequence before today, so splitting them after the fact would mean manually untangling already-merged hunks — not worth the risk of a broken intermediate commit for history purists
- **Pushed**: `tejovex-Gdsmedia/TejovexApp`, `master`, `fb72898..acff91f`
- **Not yet done**: the profile-picture upload fix (see "Employee profile detail screen" below) was the very last change made before this push — it's included in `acff91f`, but still needs a real end-to-end test

### Desktop web layout: proper width + branded split-screen auth (2026-12-01)
- **Why**: the app is mobile-first (Expo Router, bottom tabs, fixed mobile paddings), so on a real desktop browser window it either stretched full-bleed with everything sized for a phone, or (first attempt) got boxed into an artificial phone-width column — neither matched what a real desktop SaaS page should look like. Corrected after feedback: same navigation/screens as mobile, just not stretched/shrunk on a big monitor
- `src/constants/layout.ts` (new) — `WEB_MAX_WIDTH` (1440, raised from an initial 1100 per feedback — margins should only show up on really wide monitors), shared by the two places below
- `app/_layout.tsx` — on web only, wraps the whole app (auth + app screens, loading/error states included) in a `maxWidth: 1100` container instead of letting it span the full window; a no-op on native (still plain `flex: 1`)
- `app/(app)/home.tsx` — the card grid's column count is now computed from available width on web (`Math.floor(width / 260)`, min 2) instead of being hardcoded to 2, so a wide window gets more, properly-sized cards per row instead of 2 huge stretched ones. Mobile is untouched — still a fixed 2 columns
- `src/components/layout/AuthSplitLayout.tsx` (new) — on web at ≥860px width only, wraps the sign-in/sign-up screens in a branded split layout: a `colors.primaryDeep` left panel (the existing `AIHeroRobot` mark on a white halo, "Your Business. Running Intelligently." tagline and a short description — both from tejovexai.in — 3 product feature bullets, and a `tejovexai.in` footer link) beside the unchanged form on the right. Below that width (including all of native), renders only its `children` — identical to before this component existed
- `app/(auth)/sign-in.tsx`, `sign-up.tsx` — wrapped their existing `ScrollView` form in `<AuthSplitLayout>`; no other changes to the forms themselves
- **Verified 2026-12-01**: `tsc --noEmit` clean; checked in the web preview at 1280px (split layout + wide dashboard grid) and at 375px mobile emulation (confirmed byte-for-byte unchanged layout, no split panel)

### Employee profile detail screen: Personal Details, System Fields, avatar upload; fixed a pre-existing web file-upload bug (2026-12-01)
- **Why**: continuation of the Zoho-style employee profile page — added the two remaining agreed sections plus a profile picture, then hit a real bug while testing the picture upload
- `supabase/migrations/add_profile_personal_fields.sql` — `profiles.date_of_birth`/`gender`/`marital_status`/`about_me`/`avatar_url` (self-editable, unlike work info/identity docs), `created_by`/`updated_at`/`updated_by` (System Fields) with a new `touch_profile_update()` trigger stamping the latter two on every change, and a new public `avatars` storage bucket scoped so a user can only write under their own user-id folder
- `app/(app)/employee/[id].tsx` — Personal Details card (DOB/gender/marital status/about me, edit pencil for self or HR), System Fields card (read-only Added/Modified by + time), and a camera-icon button on the avatar (self only) that opens the image picker and uploads
- `app/(app)/profile.tsx` — added a "View Full Profile" row linking to the new detail screen; otherwise unchanged — this is the only entry point an employee had into their own detail page, since it's reached from Reportees/Admin Employees for *other* people's profiles, not a self-service one
- **Bug found while testing the upload**: it failed on web with "Could not upload the image." Root cause: `src/utils/storage.ts`'s `uploadAvatar()` (and the pre-existing `uploadTaskFile()`, used for task attachments — identical bug, never caught before) read the picked file via `expo-file-system/legacy`'s `readAsStringAsync()`, which is built for native `file://` paths; on web the picked file is a `blob:` URL from `URL.createObjectURL()`, which that function doesn't support and fails silently rather than throwing a clear error. Confirmed via the browser preview: a raw REST upload to the `avatars` bucket with the signed-in user's own token succeeded (200), proving the bucket/RLS were never the problem, and a direct `fetch(blobUrl)` in the same page correctly read the blob's bytes. Fixed with a new `readFileBody()` helper in `storage.ts`: on web it reads via `fetch(uri).then(r => r.blob())` and hands Supabase Storage the `Blob` directly (its JS client accepts that); native keeps the original `expo-file-system` path. Used by both `uploadAvatar()` and `uploadTaskFile()`
- **Verified 2026-12-01**: `tsc --noEmit` clean; tested the full self-service flow live in the web preview as an employee account — Work Info (read-only, no edit pencil, correctly HR-gated), Personal Details (edited DOB/gender/marital status/about me, saved and persisted, "Modified by" updated correctly), Identity Information (masked PAN/Aadhaar/UAN, reveal toggle works), Attendance and Leave tabs (real data). The avatar upload fix itself is **not yet confirmed working end-to-end** — browser automation can't drive the native OS file-picker dialog, so only the underlying read/upload mechanism was verified piece by piece, not the full button-click-to-saved-picture flow
- **SQL**: run `supabase/migrations/add_profile_personal_fields.sql` in the Supabase SQL Editor (after `add_employee_profile_details.sql`) — **done**, run by the user 2026-12-01

### Manager home-screen dashboard: Reportees, live check-in timer, Work Schedule strip (2026-12-01)
- **Why**: requested as a Zoho People-style manager home screen — direct reports' live attendance status, a running check-in duration, and a weekly hours-worked strip
- `supabase/migrations/add_manager_hierarchy.sql` — adds nullable `profiles.manager_id` (self-referencing FK, `on delete set null`), a `check` constraint blocking self-assignment, and extends the existing `enforce_profile_contact_update()` trigger (from `lock_profile_contact_fields.sql`) so only HR/a manager can change it, with a same-company check on the new value. Non-breaking: every existing profile gets `manager_id = null`
- `src/attendance/api.ts` — `fetchReportees(managerId)` returns the manager's direct reports (`manager_id` match), falling back to every other company employee with no `manager_id` set yet, so the card isn't empty before anyone assigns reportees; `fetchTodayPunchesFor(userIds)` batch-fetches today's punches for a list of users; `updateEmployeeManager()` for the new admin picker
- `app/(app)/attendance/admin/employees.tsx` — HR-only "Reports to" chip row (reuses the existing edit panel) to assign each employee's manager, listing other managers/HR in the company
- `src/components/ReporteesCard.tsx` (new) — home-screen card: first 3 reportees with live status (Checked in / Checked out / Yet to check-in, color-coded), "+N More" opening a searchable bottom-sheet modal; renders nothing while empty so it isn't a dead card for single-employee companies
- `src/components/WorkScheduleCard.tsx` (new) — current week (Sun–Sat) strip: hours worked per day (`workedMinutes()` from `rules.ts`, using "now" for today's still-open punch), Absent/Weekend/Holiday labels from `calendar_days`, today highlighted. Reuses existing `fetchPunchHistory()`/`fetchCalendarDaysInRange()` — no new read queries needed
- `app/(app)/home.tsx` — wires both cards in (manager/HR only) plus a live `HH:MM:SS` timer on the existing "My Attendance" card once checked in (ticks client-side off `punch.checkInAt`, nothing new stored), with its button switching to "Check Out" → the existing GPS/biometric check-out screen (no shortcut around that flow)
- **Verified 2026-12-01**: `tsc --noEmit` clean; live-tested in the web preview against the real DB post-migration — Employees admin screen loads `manager_id` with no query error, Reportees card correctly stays hidden for a single-employee test company, Work Schedule renders Absent/weekend labels correctly. The live check-in timer's checked-in branch could **not** be exercised in the browser preview — check-in requires a phone's fingerprint/Face Unlock, which has no equivalent on web (same pre-existing limitation as the rest of the attendance module); needs a real device test
- **SQL**: run `supabase/migrations/add_manager_hierarchy.sql` in the Supabase SQL Editor (after `lock_profile_contact_fields.sql`) — **done**, run by the user 2026-12-01

### Deployed multi-tenant SaaS conversion; fixed a migration re-run bug and a post-signup attendance race (2026-12-01)
- **Why**: `add_multi_tenancy.sql` and its edge functions had never actually been run against the real Supabase project — "Create a company" sign-up failed every time with "Failed to send a request to the Edge Function"
- **Migration re-run bug**: re-running `add_multi_tenancy.sql` hit `42P07: relation "shifts_company_name_key" already exists`. The 4 new per-company unique constraints (`shifts_company_name_key`, `leave_types_company_name_key`, `calendar_days_company_date_key`, `company_settings_company_id_key`) were added with no `drop constraint if exists` guard, unlike the old constraints right above them in the same file. Fixed by adding the missing guards, so the whole script is now safe to re-run
- **Deploy**: `create-company`, `accept-invite`, `lookup-invite` deployed for the first time; `invite-employee` redeployed carrying its company_id patch (was still live on pre-patch code). All 4 confirmed `ACTIVE` via `supabase functions list`
- **Confirmed fixed 2026-12-01**: "Create a company" sign-up tested live end-to-end — new company + manager account created, landed on Home
- **New bug found and fixed while retesting**: right after a fresh sign-up, Home showed a red `useTodayAttendance refresh failed ... invalid input syntax for type uuid: "null"` toast. `app/(app)/home.tsx` fires `useTodayAttendance(profile?.id)` as soon as `profile` loads, but `src/attendance/api.ts`'s module-level `company_id` singleton only syncs once `company` also loads (a beat later) — so `fetchTodayCalendarDay()`'s `.eq("company_id", currentCompanyId)` briefly ran with `currentCompanyId` still `null`, and Postgres rejected the literal `company_id=eq.null` as an invalid uuid. Same bug class as "Root cause 2" under 2026-11-28 below, just for a different screen, on a path (fresh sign-up) that fix didn't cover. Fixed in `src/attendance/hooks.ts`: `useTodayAttendance` now also reads `company` via `useAuth()` and waits for it alongside `userId` before querying; `company` is in the `refresh` callback's own dependency array, so it also self-corrects once `company` arrives instead of needing a manual refocus/pull-to-refresh
- **SQL**: no action needed if `add_multi_tenancy.sql` already ran successfully before this fix — only a fresh or re-run of the script needed the constraint-guard fix

### Fixed managers unable to create any tasks (2026-11-30)
- **Why**: found during a full app test pass — every task `INSERT` was rejected with `42501 new row violates row-level security policy for table "tasks"`, even though the inserting manager's `role`, `created_by`, and `company_id` all individually satisfied the `"managers create tasks"` policy (confirmed via a raw REST replay of the exact payload, and via a SQL-level simulation of the manager's auth context that showed `is_manager()`/`my_company_id()`/`auth.uid()` all returning exactly the right values)
- **Root cause**: `createTask()` does `.insert({...}).select("id").single()` — an `INSERT ... RETURNING`, which also has to satisfy the table's **SELECT** policy on the new row, not just the INSERT policy's `with check`. `"tasks select"` calls `can_view_task(id)`, and `add_multi_tenancy.sql` changed that function to run a mandatory company-match `exists` subquery against `tasks` itself *before* checking role — a self-referential query against the very row being inserted, in the same statement, which Postgres's RLS can't reliably resolve. Before that change, `can_view_task()` checked `is_manager()` *first* in an OR chain, short-circuiting before ever reaching that self-referencing subquery for a manager — which is exactly why this only broke once company-scoping was added, and why a plain `INSERT` with no `RETURNING` (my first diagnostic test) succeeded while the real app's call didn't
- A real SQL-level test (`INSERT ... ; rollback;` under a simulated manager identity) confirmed inserting alone works — it only breaks when the inserted row is read back, matching `createTask()`'s actual behavior exactly
- `supabase/migrations/fix_tasks_select_self_reference.sql` — rewrites `"tasks select"` to no longer route through `can_view_task()`; it doesn't need a subquery back into `tasks` at all, since `company_id`/`assignee_id` are already columns of the row being evaluated. `can_view_task()` itself is untouched and still correct for `checklist_items`/`task_subscribers`/`task_reminders`/`comments`/`task_activity`, where querying `tasks` from a *different* table's policy isn't self-referential
- **Compounding UX gap found along the way**: `app/(app)/task/new.tsx` calls `router.back()` unconditionally after `createTask()` with no check of the result — this is why the bug was completely silent (task just didn't exist, no error shown). Not yet fixed — see Known Bugs
- **SQL**: run `supabase/migrations/fix_tasks_select_self_reference.sql` in the Supabase SQL Editor
- **Confirmed fixed 2026-11-30**: verified both via a direct REST replay of `createTask()`'s exact request (insert + select id + single, previously `403`, now `201`) and through the real app UI (created and assigned "T-22" successfully, then deleted both test tasks)

### Fixed app stuck on loading spinner forever ("half buffering") (2026-11-28)
- **Why**: after the multi-tenancy conversion below, the app would never get past the boot spinner on Android (Expo Go) or web — looked like it "wasn't opening." Root-caused by signing into a fresh browser session with full console/network visibility (Expo Go on the physical device gave none), rather than guessing from device logs alone
- **Root cause 1 (the actual blocker)**: `app/_layout.tsx`'s "navigate to home after sign-in" effect called `router.replace("/(app)/home")` guarded by a `useRef` that only fires once per user id. Calling `router.replace()` here — even exactly once — was found to destabilize Expo Router into remounting the entire root layout (`AuthProvider` included); that remount naturally passes back through `session`/`profile`'s initial `null` state (every fresh component instance starts there before the async session check resolves), which re-armed the guard (whether it was a `useRef`, wiped by the remount, or a module-level variable with a "reset to null" branch, re-armed by that same transient null) and fired `router.replace()` again — a tight, self-sustaining remount loop, hundreds of cycles/second, with every underlying Supabase query still succeeding each time. The UI was never actually broken; it just never stayed on one render long enough to paint anything past the spinner. Fixed in `app/_layout.tsx`: the guard is now a module-level variable with **no reset branch at all** — the only combination that survives the one remount the call still causes. Trade-off: the same user signing out and back in within one JS lifetime (no full reload in between) won't re-trigger the auto-navigate; a different user signing in still works since their id won't match
- **Root cause 2**: `app/_layout.tsx` set the `taskStore`/`attendance/api.ts` `company_id` singletons inside a `useEffect`, but React fires a child's mount effects before a parent's *later* effects within the same commit — so when `company` first became available and `Stack.Protected` mounted the `(app)` screens in that same commit, a screen's own mount-time attendance query could fire before this effect had a chance to run, sending `company_id=eq.null` and failing with `invalid input syntax for type uuid: "null"`. Fixed by moving that synchronization into the render body itself (cheap, idempotent, not a DOM/subscription side effect, so safe to do outside an effect) — see `app/_layout.tsx`
- **Root cause 3 (a pre-existing bug, unrelated to multi-tenancy, found along the way)**: `src/hooks/useNotifications.ts`'s holiday-fetching query used column names (`label`, `type`) that never matched `calendar_days`' actual schema (`name`, `kind`) and had no company scoping — a real `calendar_days` query, `400 invalid input syntax`, on every load since the notification bell feature was built (2026-11-26), that had gone unnoticed because the panel just silently showed no holidays rather than surfacing the failed fetch. Fixed by reusing the already-correct, already company-scoped `fetchUpcomingCalendarDays()` helper instead of a duplicate ad-hoc query
- Also hardened `src/context/AuthContext.tsx`'s `onAuthStateChange` handler per Supabase's own documented guidance — never `await` a Supabase call directly inside that callback (it holds an internal auth lock that call itself needs), deferred via `setTimeout(..., 0)` instead — and wrapped both session-loading paths in try/catch/finally so a thrown error can no longer leave `loading` stuck `true` forever with nothing logged
- Hardened `src/utils/notifications.ts`'s Expo-Go-on-Android detection (`Constants.executionEnvironment === StoreClient` wasn't matching on at least one real device, despite covering "Expo Go or a dev client build" per expo-constants' own docs; added `Constants.appOwnership === "expo"` as a fallback) and made the native notification-channel call a one-shot circuit breaker (fires at most once per app session, regardless of what calls `setupNotifications()` or how many times). Neither of these turned out to be the actual cause of the stuck spinner — confirmed by reproducing the identical failure on web with push notifications fully disabled — but both are real hardening worth keeping
- **Not fixed, flagged only**: the `[Error: ... NullPointerException]` the Expo-Go circuit breaker now suppresses is still a genuine native crash in `expo-notifications` on at least one Android/Expo Go combination; a development build (not Expo Go) would be needed to actually diagnose it, since Expo Go itself doesn't support push notifications as of SDK 53

### Multi-tenant SaaS conversion (2026-11-27 – 2026-11-28)
- **Why**: converting from single-company to multi-tenant so Tejovex can host multiple companies on one app/database, each fully isolated from the others
- `supabase/migrations/add_multi_tenancy.sql` — new `companies` and `invites` tables; `company_id` added to 16 tables (`profiles`, `tasks`, `offices`, `shifts`, `calendar_days`, `leave_types`, `attendance_settings`, `attendance_punches`, `leave_requests`, `leave_balances`, `regularization_requests`, `company_settings`, `face_embeddings`, `face_enroll_access`, `device_binding`, `task_attachments`), backfilled into one `Default Company`; `shifts.name`/`leave_types.name`/`calendar_days.date` switched from globally-unique to unique-per-company. `profiles`/`attendance_settings` deliberately left nullable (see `handle_new_user()` note below)
- Found and fixed several **pre-existing** cross-tenant RLS holes along the way, not introduced by this change: `"profiles readable"`, `"offices select"`, `"shifts select"`, `"leave types select"`, `"calendar select"` were all `using (true)` (any signed-in user could read every company's people/offices/shifts/holidays); several `is_hr()`/`is_manager()`/`is_attendance_admin()` policies had no company comparison at all; `task_attachments` let any authenticated user view any company's attachments. All rewritten to also require company match; added a `my_company_id()` helper and fixed `can_view_task()` once to cover `checklist_items`/`task_subscribers`/`task_reminders`/`comments`/`task_activity` for free
- Patched 5 security-definer functions that bypass RLS entirely and would otherwise leak/corrupt data across companies regardless of the policy fixes: `record_punch()`, `initialize_leave_balances()` (was cross-joining *every* profile with *every* leave type across all companies), `apply_leave_request()`/`apply_regularization_request()`, `decide_leave_request()`/`decide_regularization_request()`
- `src/context/AuthContext.tsx`, `src/types/task.ts` — fetches and exposes the current `company` alongside `profile`; `signUp()` takes optional `companyName`/`inviteToken` and calls the matching edge function after `auth.signUp()`
- `supabase/functions/create-company/index.ts`, `supabase/functions/accept-invite/index.ts` (new) — identity resolved via session JWT when one exists, falling back to the client-supplied `user_id` only while email confirmation is pending (no session yet); the real guard against a forged/stale `user_id` in that fallback case is that both functions refuse outright if the target profile already has a `company_id` (one-time use)
- `supabase/functions/invite-employee/index.ts` — pre-existing, undocumented second onboarding path (manager/HR directly creates an employee account with a temp password) that Step 1's migration would otherwise have broken by leaving new employees with `company_id = null` forever; patched to carry the caller's own `company_id` onto the new employee's profile and attendance settings. Left running alongside the new invite-link flow (both kept, by choice)
- `app/(auth)/sign-up.tsx` — "Create a company" / "Join with invite link" toggle; deep-linking with `?token=...&email=...` auto-switches to Join mode and pre-fills both; kept the existing Phone/WhatsApp fields
- `app/(app)/settings/invite.tsx` (new), `app/(app)/(tabs)/more.tsx` — manager/HR-only screen to generate/revoke invite links (email optional, role toggle), listed under a new "Invite Employees" row
- `src/components/ui/AppDialog.tsx` — added an optional `copyText` prop (Copy/Copied! button via `expo-clipboard`), reusable anywhere a dialog needs to show a shareable value
- `supabase/functions/lookup-invite/index.ts` (new), `app/(auth)/join.tsx` (new) — the public `/join` screen never reads the `invites` table directly with the anon key (that would let anyone with the public anon key dump every company's pending invites, since `invites` is locked to an admin-only, company-scoped RLS policy); instead a narrow public function does one exact-token lookup via service role and returns only `{company_name, role, email}`
- `src/store/taskStore.ts`, `src/attendance/api.ts` — both now hold a module-level/store `companyId` set once from `app/_layout.tsx` (`setCompanyId`/`setAttendanceCompanyId`) instead of threading a company id through the 20+ screens that call them. `createTask()` and `insertAttachmentRecords()` now stamp `company_id` on insert (required — these columns are `NOT NULL` after the migration, so task/attachment creation would otherwise fail outright); every multi-tenant-table read now also filters by it
- Fixed real (not just defense-in-depth) bugs found while scoping reads: `fetchMySettings()`'s fallback office/shift lookup picked literally the first office/shift row platform-wide for a new employee with no settings yet; `fetchTodayCalendarDay()` used `.maybeSingle()` against a column that's no longer globally unique, which would throw once two companies both had an entry for the same date; `upsertOffice()`/`upsertShift()`/`upsertCalendarDay()`/`upsertLeaveType()` didn't set `company_id` at all, which would fail outright against the new `NOT NULL` constraint
- `app/(app)/settings/whatsapp.tsx`, `supabase/functions/send-whatsapp/index.ts` — both grabbed "whichever `company_settings` row exists" (`.limit(1)` / no filter); fixed to scope by the caller's/recipient's own `company_id` — unfixed, one company's WhatsApp notifications could have gone out using another company's AutomateChats API key and templates. Also fixed the settings-screen upsert's `onConflict` target from `created_by` to `company_id` (the correct "one row per company" key, now that `company_settings` has a `unique(company_id)` constraint)
- **Known gap, not fixed**: the `task-attachments` storage bucket is `public: true` — files are reachable by guessable URL regardless of any RLS policy. Pre-existing, unrelated to this change
- **Deployed and tested end-to-end 2026-12-01** — see the entry above. The public `/join` screen's "valid invite" preview path (needs a real invite token) is still unverified
- **SQL**: run `supabase/migrations/add_multi_tenancy.sql` in the Supabase SQL Editor (after every other migration listed below)
- **Deploy**: `npx supabase functions deploy create-company`, `accept-invite`, `lookup-invite`; redeploy `invite-employee` and `send-whatsapp` since both were patched

### Phone/WhatsApp number locked to admin-managed, set at sign-up (2026-11-27)
- **Why**: employees were able to freely edit their own phone/WhatsApp number from the Profile screen; now these are entered once at sign-up and from then on only HR/manager can change them (per-employee), matching the one-time-enrollment + HR-unlock pattern already used for face recognition and fingerprint device binding
- `supabase/migrations/lock_profile_contact_fields.sql` — formalizes the previously-manual `profiles.phone` column; grants `update (phone, whatsapp_number)` to `authenticated` (needed since HR/managers share that same Postgres role); adds an `"admin update any profile"` RLS policy (OR'd with the existing self-only one) so HR/managers can update *any* employee's row; `enforce_profile_contact_update()` trigger (BEFORE UPDATE on `profiles`) blocks a non-admin from changing `phone`/`whatsapp_number` even on their own row, raising an exception — mirrors `enforce_task_update()`'s existing raise-exception convention; `handle_new_user()` extended to read `phone`/`whatsapp_number` out of `raw_user_meta_data` at the initial profile-creation insert (the one time an employee's own input is accepted, so the trigger never needs a "first time" special case)
- `app/(auth)/sign-up.tsx` — added Phone number + WhatsApp number fields (both optional) with a hint that only HR/manager can change them later; `AuthContext.signUp()` now takes `phone`/`whatsappNumber` and passes them through `options.data` so the trigger above can read them
- `app/(app)/profile.tsx` — Phone and WhatsApp Number are now plain read-only `InfoRow`s (same as Full Name/Role/Email) instead of editable fields; removed the now-dead `updateProfile()` from `AuthContext` entirely since nothing called it anymore
- `src/attendance/api.ts` — new `updateEmployeeContact(userId, {phone, whatsappNumber})`, HR/manager-only (enforced server-side, not just by screen placement); `fetchEmployees()` now also selects `phone, whatsapp_number`
- `app/(app)/attendance/admin/employees.tsx` — the employee list's expand-to-edit panel is now reachable by `allowed` (manager or HR) instead of HR-only; added editable Phone/WhatsApp Number fields + "Save contact info" visible to both; the rest of the panel (office/shift/active/face-lock/device-lock) stays HR-only as before
- `src/attendance/types.ts` — `Employee`/`EmployeeRow` extended with `phone`/`whatsappNumber`
- **SQL**: run `supabase/migrations/lock_profile_contact_fields.sql` in the Supabase SQL Editor (after `attendance.sql`, needs `is_attendance_admin()`)

### WhatsApp notifications via AutomateChats (2026-11-27)
- `supabase/migrations/add_whatsapp_config.sql` — `profiles.whatsapp_number` column; new `company_settings` table (single-company mode: one row holds the shared AutomateChats config), RLS gated by the existing `public.is_attendance_admin()` helper
- Fixed 2026-11-27: the initial endpoint/auth/body shape were wrong (DNS for `app.automatechats.com` doesn't even resolve — confirmed via `nslookup`). The real API, from AutomateChats' own curl example: `POST https://api.automatechats.com/api/templates/external/message/send`, auth header `X-API-Key: <key>` (not Basic), body `{templateId, recipientPhoneNumber, countryCode, variables}` (`templateId` is a uuid per message type, not a template name string; no `channelId` field exists at all)
- `supabase/migrations/add_whatsapp_template_ids.sql` — drops the now-unused `whatsapp_channel_id` column; adds `default_country_code` (text, default `'+91'`) and `template_ids` (jsonb map of `task_assigned`/`leave_approved`/`leave_rejected`/`test_message` → AutomateChats template uuid) to `company_settings`
- `supabase/functions/send-whatsapp/index.ts` — looks up the recipient's `whatsapp_number` and the company's AutomateChats config, splits the stored number into `countryCode`/`recipientPhoneNumber` (strips a leading country-code prefix only when the digit string is long enough to actually have one, so a 10-digit local number is never mis-split), resolves `template_ids[template_name]` to the real `templateId`, then POSTs to AutomateChats; returns `{ok:false, reason:"not_configured"}` silently if the API key, matching template ID, or recipient number is missing, never throws
- `src/utils/whatsapp.ts` — `sendWhatsApp(userId, templateName, variables)`, fire-and-forget helper mirroring `sendPushToUser`
- `app/(app)/settings/whatsapp.tsx` — manager/HR-only screen: AutomateChats API key (masked), Default Country Code, and 4 Template ID fields (one per message type) with Save, plus a "send test message" flow (`test_message` template) using the admin's own WhatsApp number; on a failed test send, reads the real error body from the function's response (the Supabase JS client's own `error.message` for a non-2xx is just a generic "non-2xx status code" string)
- `app/(app)/(tabs)/more.tsx` — added a "WhatsApp Notifications" row (manager/HR only) linking to the new settings screen
- `app/(app)/profile.tsx`, `src/context/AuthContext.tsx` — added an editable "WhatsApp Number" field for every employee, mirroring the existing Phone field exactly; `updateProfile()` now also accepts `whatsapp_number`
- Wired `sendWhatsApp(...)` alongside the existing `sendPushToUser(...)` calls: `src/store/taskStore.ts` (`createTask`, and `updateTask` only when the assignee actually changes) sends `task_assigned` with `[title, due date]`; `app/(app)/attendance/admin/approvals.tsx` sends `leave_approved`/`leave_rejected` with `[leave start date]` on decision
- Fixed 2026-11-27: `profiles` has `revoke update on public.profiles from authenticated; grant update (full_name) on public.profiles to authenticated;` in `schema.sql` — employees can only self-update `full_name` by default, so saving `whatsapp_number` from the client failed with "permission denied for table profiles" until `grant update (whatsapp_number) on public.profiles to authenticated;` was added (now in `add_whatsapp_config.sql`). Note: `phone`/`push_token` likely have the same gap unless a matching grant was added manually outside the repo's migrations
- Fixed 2026-11-27: `recipientPhoneNumber`/`countryCode` split in `splitPhone()` hardened — a stray value (e.g. a full phone number) saved into `company_settings.default_country_code` was producing a malformed `countryCode` like `"+919322711741"`, which AutomateChats rejected as "Invalid phone number format". The function now falls back to `+91` whenever the stored country code's digit count isn't 1-3 (real ITU E.164 calling codes are always that short)
- **Confirmed working end-to-end 2026-11-27**: test message sent and received via both Postman (direct API call) and the in-app "Send test message" flow, after fixing the `default_country_code` value and matching the test's variable count to the template actually in use
- `app/(app)/settings/whatsapp.tsx` — API key field label renamed to "TejovexChats API Key" (cosmetic only, no functional change)
- **SQL**: run `supabase/migrations/add_whatsapp_config.sql` then `supabase/migrations/add_whatsapp_template_ids.sql`, in order, in the Supabase SQL Editor (after `attendance.sql`, needs `is_attendance_admin()`)
- **Deploy**: run `npx supabase functions deploy send-whatsapp`
- **Manual step** (user): in the AutomateChats dashboard, create one template per message type (`task_assigned` needs 2 variables — task name, due date; `leave_approved`/`leave_rejected` need 1 — the leave date; reuse any approved template for `test_message` as long as the variable count matches what's sent), then paste each template's uuid into the matching field on the WhatsApp Notifications settings screen, along with a correct `+<countrycode>` in Default Country Code

### Notification bell actions (2026-11-26)
- `src/hooks/useNotifications.ts` — added `readIds` state and `markAllRead()` function; `count` now returns unread count only
- `src/components/layout/NotificationsPanel.tsx` — added "Mark as read" and "View all" action row below the header; `onMarkAllRead` and `onViewAll` props
- `src/components/layout/TopBar.tsx` — wired `markAllRead` and navigation to `/(app)/notifications` through the panel
- `app/(app)/notifications.tsx` — new full-screen notifications list with back button and "Mark all read" shortcut

### Task Attachments (2026-11-26)
- `expo-image-picker` and `expo-document-picker` installed
- `supabase/migrations/add_task_attachments.sql` — `task_attachments` table + Supabase Storage bucket `task-attachments` with RLS policies
- `src/utils/storage.ts` — `uploadTaskFile`, `uploadTaskFiles`, `insertAttachmentRecords` helpers using `expo-file-system` base64 → Uint8Array → Supabase Storage
- `src/types/task.ts` — added `PickedFile`, `TaskAttachment` types; extended `NewTask.attachments`
- `src/components/ui/AttachmentPicker.tsx` — reusable row of icons (gallery, file, camera, optional mic) with picked-file list and remove
- `src/components/ui/CompletionModal.tsx` — bottom-sheet modal shown when tapping Complete; has remarks `TextInput` + `AttachmentPicker` + "Update Task" button
- `src/components/TaskForm.tsx` — "Attachments (optional)" section added above the submit button
- `src/store/taskStore.ts` — `completeTask(taskId, remark, attachments)` method; `createTask` now uploads attachments after task row is inserted
- `app/(app)/task/[id].tsx` — Complete button now opens `CompletionModal` instead of directly setting status
- **Requires running the SQL migration in Supabase dashboard before testing**

### Face recognition app screens (2026-11-26)
- `app/(app)/attendance/face-enroll.tsx` — camera screen to register a face; front camera, oval guide overlay, Confirm/Retake flow, calls `enrollFace()` and shows AppDialog on success
- `app/(app)/attendance/face-verify.tsx` — camera screen for face check-in; does location check → capture → `verifyFace()` → `recordPunch(method: "face")`, offline queue fallback
- `app/(app)/attendance/check-in.tsx` — added "Verify with Face" button that navigates to `face-verify.tsx`; renamed existing button to "Verify with Fingerprint"
- `src/attendance/components/TodayTab.tsx` — added "Enroll / update face for check-in" link to attendance Today tab
- `src/attendance/api.ts`, `offlineQueue.ts`, `rules.ts` — extended `method` type to `"biometric" | "face"`
- `src/attendance/faceApi.ts` — `enrollFace()`, `verifyFace()`, `unenrollFace()` helpers
- **SQL**: still need to run `supabase/migrations/add_face_embeddings.sql` in Supabase SQL Editor if not done yet
- Testable in Expo Go / dev mode — `expo-camera` is supported there (corrected; only push notifications require a preview/production build)
- Fixed 2026-11-27: `faceApi.ts` threw "Unsupported FormDataPart implementation" on RN 0.88.1 new architecture — the `{uri,name,type}` FormData hack is no longer accepted; RN's own `Blob` also can't be built from an `ArrayBuffer`/`Uint8Array`. Fixed by using `expo-file-system`'s new `File` class (native, file-backed, Blob-compatible) instead
- Fixed 2026-11-27: `record_punch()` and `attendance_punches.check_in_method`/`check_out_method` CHECK constraints hard-rejected anything but `'biometric'` (PRD 5.2) — `supabase/migrations/allow_face_punch_method.sql` widens both to also accept `'face'`
- Fixed 2026-11-27: face server's `.env` was empty, then had an invalid key format — `supabase-py==2.4.6` only accepts JWT-style keys (three dot-separated segments), not Supabase's newer `sb_secret_...` format; needed the **legacy** JWT-format `service_role` key instead

### Fingerprint device binding (2026-11-27)
- **Why not a real fingerprint "embedding"**: no app on Android or iOS can ever read a fingerprint, a scan of one, or any derived template — the sensor is locked inside hardware-isolated secure storage (TEE/Secure Enclave) by OS design. `expo-local-authentication` only ever returns yes/no ("something enrolled on this phone matched"). So fingerprint/Face Unlock is instead bound to one **physical device** per employee — the closest enforceable equivalent, and the actual gap the existing "any enrolled fingerprint logs in as any user" limitation was about
- `supabase/migrations/add_device_binding.sql` — new `device_binding` table (`user_id` PK, `device_id`, `unlocked`, `bound_at`); HR-only direct write via RLS, employee read-only on their own row. `record_punch()` (for `p_method = 'biometric'`) now takes `p_device_id`: first biometric punch silently registers that device, later punches must match it, and HR unlocking lets the next successful punch rebind to a new device (auto re-locks immediately after, same self-consuming pattern as the face lock)
- `src/attendance/deviceId.ts` — generates a UUID once via `expo-crypto`, persists it in `expo-secure-store` (OS keychain/keystore — survives restarts, resets on uninstall)
- `src/attendance/verification.ts` — `confirmDeviceBindingIfNeeded()`: on first-ever bind or an HR-unlocked rebind, asks for a **second** biometric confirmation ("Confirm again to register this device") before that device gets locked in; normal day-to-day punches skip this and go straight through
- `app/(app)/attendance/check-in.tsx`, `check-out.tsx` — call `confirmDeviceBindingIfNeeded()` after the first biometric check, pass the resulting `deviceId` through to `recordPunch()`/`queuePunch()`
- `app/(app)/attendance/admin/employees.tsx` — HR-only "Re-register unlocked / Locked" toggle per employee, shown once that employee has registered a device
- `src/attendance/api.ts` — `fetchDeviceBindingStatus()`, `setDeviceBindingUnlocked()`; `fetchEmployees()` now also embeds `device_binding`
- Installed `expo-secure-store`, `expo-crypto`
- **SQL**: run `supabase/migrations/add_device_binding.sql` in Supabase SQL Editor (after `allow_face_punch_method.sql`)
- Fixed 2026-11-27: `deviceId.ts`'s key `"attendance:device-id"` threw `Invalid key provided to SecureStore` — SecureStore keys may only contain alphanumerics, `.`, `-`, `_` (no `:`); changed to `"attendance-device-id"`

### Face check-out support (2026-11-27)
- `app/(app)/attendance/face-verify.tsx` — now reads `?type=check_in|check_out` via `useLocalSearchParams`; title, hint text, button labels, success/error dialogs all adapt to the punch type (previously hardcoded to check-in only)
- `app/(app)/attendance/check-out.tsx` — added the same "Verify with Face" button that check-in.tsx has, navigating to `face-verify?type=check_out`
- `app/(app)/attendance/check-in.tsx` — navigation now passes `?type=check_in` explicitly (was relying on the default)

### Face enrollment lock (2026-11-27)
- `supabase/migrations/add_face_enroll_lock.sql` — new `face_enroll_access` table (`user_id` PK, `unlocked`, `enrolled_at`); HR-only read/write via RLS, employee can only read their own row. A trigger on `face_embeddings` (AFTER INSERT OR UPDATE, security definer) auto-resets `unlocked = false` and stamps `enrolled_at = now()` every time an embedding is (re-)written — so HR never has to remember to turn the unlock back off
- `app/(app)/attendance/face-enroll.tsx` — checks `face_enroll_access` on mount; if already enrolled and not unlocked, shows a "contact HR" message instead of the camera; first-time enrollment and HR-unlocked re-enrollment both proceed normally
- `app/(app)/attendance/admin/employees.tsx` — HR-only "Re-enroll unlocked / Locked" toggle per employee, shown once that employee has enrolled
- `src/attendance/api.ts` — `fetchFaceEnrollAccess()`, `setFaceEnrollUnlocked()`; `fetchEmployees()` now also embeds `face_enroll_access`
- `src/attendance/types.ts` — `Employee.faceEnrolled` / `faceEnrollUnlocked` added
- **SQL**: run `supabase/migrations/add_face_enroll_lock.sql` in Supabase SQL Editor (after `add_face_embeddings.sql`)

### Face recognition server (2026-11-26)
- `face-server/main.py` — FastAPI server using OpenCV SSD face detector + ArcFace ONNX (w600k_r50) via onnxruntime; no TensorFlow dependency
- `face-server/requirements.txt` — fastapi, uvicorn, supabase, opencv-python-headless 4.10, onnxruntime 1.24.1, numpy, Pillow
- `supabase/migrations/add_face_embeddings.sql` — `face_embeddings` table (user_id PK, embedding float8[])
- Endpoints: `POST /enroll`, `POST /verify`, `DELETE /unenroll/{user_id}`, `GET /health`
- Models auto-download on first request (~180 MB: OpenCV SSD + ArcFace ONNX) into `face-server/models/` (gitignored, not part of the repo)
- **Run**: compiled packages (numpy, Pillow, opencv 4.10, onnxruntime) must be installed via admin pip to `C:\Python314\Lib\site-packages\` (Application Control blocks DLLs from AppData); start with `python -m uvicorn main:app --reload --port 8000` from `face-server/`
- **Moved into this repo (2026-12-02)**: previously a standalone project at `C:\Users\HP\face-server`, outside any repo; now lives at `face-server/` inside TejovexApp so cloning the app repo includes it. `venv/`, `__pycache__/`, `models/`, and `.env` (the real service-role key) stay out of git — see `face-server/README.md` for setup from a fresh clone, and `.env.example` for the required variables

### Push notifications (2026-11-26)
- `src/utils/notifications.ts` — added `registerPushToken()` (saves Expo Push Token to `profiles.push_token` after permission granted) and `sendPushToUser()` (calls the `send-push` Edge Function)
- `supabase/functions/send-push/index.ts` — new Edge Function that looks up a user's push token and calls Expo's push API
- `supabase/migrations/add_push_token_to_profiles.sql` — adds `push_token` column to `profiles`
- `src/context/AuthContext.tsx` — calls `setupNotifications` + `registerPushToken` after every sign-in
- `src/store/taskStore.ts` — sends push to assignee on `createTask` and `updateTask` (reassign)
- `app/(app)/attendance/admin/approvals.tsx` — sends push to employee on leave approve/reject
- **Requires preview build to test** (Expo Go on Android skips notifications by design)

---

## Planned features
- Push notifications for task assignments and leave approvals (hook exists in `src/hooks/useNotifications.ts`, backend functions in `supabase/functions/`)
- Dark mode support
- CSV export for attendance reports
- Task comments notifications

---

## Known bugs
- **Compounding UX gap**: when `createTask()` fails for any reason, `app/(app)/task/new.tsx` calls `router.back()` unconditionally (`await createTask(values); router.back();`) with no check of the result and no error dialog — the user sees nothing and the task just silently doesn't exist. Found while diagnosing the "managers can't create tasks" bug below, since it's exactly what made that bug silent. Worth auditing other `TaskForm`-based submit handlers for the same pattern.
- `send-whatsapp` and `send-push` edge functions have no CORS headers (unlike the newer `create-company`/`accept-invite`/`lookup-invite`/`invite-employee`), so both fail with a CORS error when called from the web platform — fire-and-forget calls, so they fail silently and don't break the triggering action (task assignment, leave approval), but WhatsApp/push notifications never actually go out when the app runs on web.
- `app/(app)/attendance/admin/approvals.tsx` has a pre-existing `set-state-in-effect` lint error
- `src/utils/notifications.ts` has a pre-existing `AndroidImportance` import error (enum moved in SDK 58)
- Biometric login uses the phone owner's fingerprint, so any enrolled fingerprint on the device can log in as any user — no per-user biometric binding (by design; noted in `docs/attendance-decisions.md`)
- `CameraView does not support children` warning on the face-enroll/face-verify screens (React Native Camera API) — cosmetic/lint-level so far, not confirmed to cause a visible rendering issue, but worth a look

---

## Decisions log

| Date | Decision | Reason |
|---|---|---|
| 2026-11 | Use `AppDialog` everywhere instead of `Alert.alert` | Native grey system dialogs look inconsistent with app theme |
| 2026-11 | Priority filter as dropdown, not 3 chips | Saves horizontal space; more scalable if priorities change |
| 2026-11 | Fixed `paddingTop: 158` for priority dropdown | `measureInWindow` via `useRef<View>` is incompatible with RN 0.88.1 / React 19 |
| 2026-11 | `app/(app)/index.tsx` redirects to home | Prevents Expo Router from rendering the tab index on cold launch |
| 2026-11 | `setLoading(true)` at top of `onAuthStateChange` | Hides "unable to load profile" flash during async profile fetch |
| 2026-11 | Continuous Native Generation (no `ios/` / `android/`) | Simplifies CI; native config lives in `app.json` and config plugins |

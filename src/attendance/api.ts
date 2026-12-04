// Supabase access for the Attendance Module. Thin wrappers only — business
// rules live in the database (supabase/attendance.sql) and in rules.ts, not
// here.

import { supabase } from "../lib/supabase";
import { istDate, WEEKLY_OFF } from "./rules";
import {
  AttendanceAttemptRow,
  AttendanceSettingsRow,
  AuditLogRow,
  CalendarDayRow,
  Employee,
  EmployeeRow,
  EmploymentType,
  Gender,
  BankDetails,
  IdentityDocs,
  JoiningDetails,
  MaritalStatus,
  LeaveBalanceRow,
  LeaveMonth,
  LeavePerson,
  LeaveRules,
  LeaveType,
  LeaveRequestRow,
  LeaveTypeRow,
  mapAttempt,
  mapAttendanceSettings,
  mapAuditLog,
  mapCalendarDay,
  mapEmployee,
  mapLeaveBalance,
  mapLeaveRequest,
  mapLeaveType,
  mapOffice,
  mapPunch,
  mapRegularizationRequest,
  mapShift,
  OfficeRow,
  Punch,
  PunchRow,
  PunchType,
  PunchMethod,
  RegularizationRequestRow,
  LeaveAdjustment,
  ShiftRow,
  WorkMode,
} from "./types";

// Set once by app/_layout.tsx from AuthContext's company (mirrors
// taskStore.ts's companyId) — lets every function below scope its own
// queries without every one of the 15+ attendance screens that call this
// module having to thread a companyId through.
let currentCompanyId: string | null = null;
export function setAttendanceCompanyId(companyId: string | null) {
  currentCompanyId = companyId;
}

export interface RpcResult {
  ok: boolean;
  reason?: string;
  message?: string;
  [key: string]: unknown;
}

async function rpc(name: string, args: Record<string, unknown>, throwIfOffline = false): Promise<RpcResult> {
  const { data, error, status } = await supabase.rpc(name, args);
  // Status 0 means the request never got a reply.
  if (status === 0 && throwIfOffline) throw new Error(error?.message);
  if (error) {
    return { ok: false, reason: "error", message: error.message };
  }
  return data as RpcResult;
}

// --- My settings / today ---

/** A missing-but-expected row (e.g. attendance isn't configured for this
 *  user yet) — screens should render this as a friendly setup message,
 *  never as a generic red error. */
export class AttendanceSetupError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "AttendanceSetupError";
    this.code = code;
  }
}

export async function fetchMySettings(userId: string) {
  const { data, error } = await supabase
    .from("attendance_settings")
    .select("user_id, work_mode, office_id, shift_id, verification_method, is_active")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (data) return mapAttendanceSettings(data as AttendanceSettingsRow);

  // No row yet for this user — normally created by the provisioning
  // trigger on profile creation. attendance_settings has no insert policy
  // for the authenticated role (supabase/attendance.sql: "No insert/delete
  // policy — rows are created only by the provisioning trigger"), so this
  // insert is expected to be rejected by RLS; it's attempted anyway in
  // case a row can legitimately be created, and any failure (RLS or
  // otherwise) falls through to the typed setup error below instead of
  // surfacing a raw Postgres error.
  try {
    const [officeResult, shiftResult] = await Promise.all([
      supabase.from("offices").select("id").eq("company_id", currentCompanyId).order("name").limit(1).maybeSingle(),
      supabase.from("shifts").select("id").eq("company_id", currentCompanyId).eq("name", "General").maybeSingle(),
    ]);

    await supabase.from("attendance_settings").upsert(
      {
        user_id: userId,
        work_mode: "office",
        office_id: officeResult.data?.id ?? null,
        shift_id: shiftResult.data?.id ?? null,
        verification_method: "biometric",
        is_active: true,
      },
      { onConflict: "user_id", ignoreDuplicates: true }
    );

    const { data: created } = await supabase
      .from("attendance_settings")
      .select("user_id, work_mode, office_id, shift_id, verification_method, is_active")
      .eq("user_id", userId)
      .maybeSingle();
    if (created) return mapAttendanceSettings(created as AttendanceSettingsRow);
  } catch {
    // Fall through to the typed setup error below.
  }

  throw new AttendanceSetupError("SETUP_ATTENDANCE_MISSING", "Attendance is not set up yet. Ask HR to add you.");
}

export async function fetchOfficeById(officeId: string) {
  const { data, error } = await supabase
    .from("offices")
    .select("id, name, latitude, longitude, radius_meters")
    .eq("id", officeId)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    throw new AttendanceSetupError("SETUP_OFFICE_MISSING", "Attendance is not set up yet. Ask HR to add the office.");
  }
  return mapOffice(data as OfficeRow);
}

export async function fetchShiftById(shiftId: string) {
  const { data, error } = await supabase
    .from("shifts")
    .select("id, name, start_time, end_time, grace_minutes, half_day_hours")
    .eq("id", shiftId)
    .maybeSingle();
  if (error) throw error;
  return data ? mapShift(data as ShiftRow) : null;
}

export async function fetchTodayCalendarDay(date: string = istDate()) {
  const { data, error } = await supabase
    .from("calendar_days")
    .select("id, date, kind, name")
    .eq("date", date)
    .eq("company_id", currentCompanyId)
    .maybeSingle();
  if (error) throw error;
  return data ? mapCalendarDay(data as CalendarDayRow) : null;
}

export async function fetchPunchForDate(userId: string, date: string) {
  const { data, error } = await supabase
    .from("attendance_punches")
    .select(
      "id, user_id, punch_date, work_mode, check_in_at, check_in_method, check_out_at, check_out_method"
    )
    .eq("user_id", userId)
    .eq("punch_date", date)
    .maybeSingle();
  if (error) throw error;
  return data ? mapPunch(data as PunchRow) : null;
}

export async function fetchPunchHistory(userId: string, from: string, to: string) {
  const { data, error } = await supabase
    .from("attendance_punches")
    .select(
      "id, user_id, punch_date, work_mode, check_in_at, check_in_method, check_out_at, check_out_method"
    )
    .eq("user_id", userId)
    .gte("punch_date", from)
    .lte("punch_date", to)
    .order("punch_date", { ascending: false });
  if (error) throw error;
  return (data as PunchRow[]).map(mapPunch);
}

export async function fetchPunchesInRange(from: string, to: string, userId?: string) {
  let query = supabase
    .from("attendance_punches")
    .select(
      "id, user_id, punch_date, work_mode, check_in_at, check_in_method, check_out_at, check_out_method"
    )
    .eq("company_id", currentCompanyId)
    .gte("punch_date", from)
    .lte("punch_date", to)
    .order("punch_date", { ascending: true });
  if (userId) query = query.eq("user_id", userId);
  const { data, error } = await query;
  if (error) throw error;
  return (data as PunchRow[]).map(mapPunch);
}

export async function fetchApprovedLeaveInRange(from: string, to: string) {
  const { data, error } = await supabase
    .from("leave_requests")
    .select("user_id, from_date, to_date")
    .eq("company_id", currentCompanyId)
    .eq("status", "approved")
    .lte("from_date", to)
    .gte("to_date", from);
  if (error) throw error;
  return data as { user_id: string; from_date: string; to_date: string }[];
}

export async function fetchCalendarDaysInRange(from: string, to: string) {
  const { data, error } = await supabase
    .from("calendar_days")
    .select("id, date, kind, name")
    .eq("company_id", currentCompanyId)
    .gte("date", from)
    .lte("date", to);
  if (error) throw error;
  return (data as CalendarDayRow[]).map(mapCalendarDay);
}

export async function fetchUpcomingCalendarDays(from: string, limit = 20) {
  const { data, error } = await supabase
    .from("calendar_days")
    .select("id, date, kind, name")
    .eq("company_id", currentCompanyId)
    .gte("date", from)
    .neq("name", WEEKLY_OFF)
    .order("date", { ascending: true })
    .limit(limit);
  if (error) throw error;
  return (data as CalendarDayRow[]).map(mapCalendarDay);
}

/** Throws when the server can't be reached. */
export async function recordPunch(params: {
  type: PunchType;
  lat?: number | null;
  lng?: number | null;
  method: PunchMethod;
  deviceId?: string | null;
}): Promise<RpcResult> {
  return rpc("record_punch", {
    p_punch_type: params.type,
    p_lat: params.lat ?? null,
    p_lng: params.lng ?? null,
    p_method: params.method,
    p_device_id: params.deviceId ?? null,
  }, true);
}

export async function logAttendanceAttempt(type: PunchType, reason: string, lat?: number | null, lng?: number | null) {
  await supabase.rpc("log_attendance_attempt", { p_type: type, p_reason: reason, p_lat: lat ?? null, p_lng: lng ?? null });
}

// --- Consent ---

export async function fetchConsent(userId: string): Promise<boolean> {
  const { data, error } = await supabase.from("consents").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return !!data;
}

export async function submitConsent(userId: string) {
  const { error } = await supabase.from("consents").upsert({ user_id: userId, accepted_at: new Date().toISOString() });
  if (error) throw error;
}

// --- Leave ---

export async function fetchLeaveTypes() {
  const { data, error } = await supabase
    .from("leave_types")
    .select("id, name, annual_days, is_paid, credit, carry_monthly, carry_yearly")
    .eq("company_id", currentCompanyId)
    .order("name");
  if (error) throw error;
  return (data as LeaveTypeRow[]).map(mapLeaveType);
}

export async function fetchMyLeaveBalances(userId: string, year: number) {
  const { data, error } = await supabase
    .from("leave_balances")
    .select("id, user_id, leave_type_id, year, allocated, used")
    .eq("user_id", userId)
    .eq("year", year);
  if (error) throw error;
  return (data as LeaveBalanceRow[]).map(mapLeaveBalance);
}

export async function fetchMyLeaveRequests(userId: string) {
  const { data, error } = await supabase
    .from("leave_requests")
    .select(
      "id, user_id, leave_type_id, from_date, to_date, half_day, reason, status, manager_comment, hr_comment, created_at, leave_types(name)"
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as unknown as LeaveRequestRow[]).map(mapLeaveRequest);
}

export async function applyLeaveRequest(params: {
  leaveTypeId: string;
  from: string;
  to: string;
  halfDay: boolean;
  reason: string;
}): Promise<RpcResult> {
  return rpc("apply_leave_request", {
    p_leave_type_id: params.leaveTypeId,
    p_from: params.from,
    p_to: params.to,
    p_half_day: params.halfDay,
    p_reason: params.reason,
  });
}

export async function decideLeaveRequest(
  requestId: string,
  stage: "manager" | "hr",
  decision: "approve" | "reject",
  comment?: string
): Promise<RpcResult> {
  return rpc("decide_leave_request", {
    p_request_id: requestId,
    p_stage: stage,
    p_decision: decision,
    p_comment: comment ?? null,
  });
}

export async function fetchPendingLeaveApprovals(stage: "manager" | "hr") {
  const status = stage === "manager" ? "pending" : "manager_approved";
  const { data, error } = await supabase
    .from("leave_requests")
    .select(
      "id, user_id, leave_type_id, from_date, to_date, half_day, reason, status, manager_comment, hr_comment, created_at, profiles!user_id(full_name), leave_types(name)"
    )
    .eq("company_id", currentCompanyId)
    .eq("status", status)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as unknown as LeaveRequestRow[]).map(mapLeaveRequest);
}

export async function initializeLeaveBalances(year: number): Promise<RpcResult> {
  return rpc("initialize_leave_balances", { p_year: year });
}

export async function saveLeaveType({ id, ...type }: Omit<LeaveType, "id"> & { id?: string }) {
  const row = {
    name: type.name,
    annual_days: type.annualDays,
    is_paid: type.isPaid,
    credit: type.credit,
    carry_monthly: type.carryMonthly,
    carry_yearly: type.carryYearly,
  };
  const { error } = id
    ? await supabase.from("leave_types").update(row).eq("id", id)
    : await supabase.from("leave_types").insert({ ...row, company_id: currentCompanyId });
  if (error) throw new Error(error.code === "23505" ? "You already have a leave type with this name." : error.message);
}

export async function deleteLeaveType(id: string) {
  const { error } = await supabase.from("leave_types").delete().eq("id", id);
  if (error?.code === "23503") {
    throw new Error(
      error.message.includes("leave_rules")
        ? "Missed days use this leave type. Choose another one under Counting and save the rules first."
        : "People already have leave of this type, so it can't be removed."
    );
  }
  if (error) throw new Error(error.message);
}

// --- Leave tracker (supabase/migrations/add_leave_tracker.sql) ---

export async function fetchLeaveRules(): Promise<LeaveRules> {
  const { data, error } = await supabase
    .from("leave_rules")
    .select("enabled, start_month, year_start, weekly_offs, missed_type_id, short_day_half, closed_until")
    .eq("company_id", currentCompanyId)
    .maybeSingle();
  if (error) throw error;
  return {
    enabled: data?.enabled ?? false,
    startMonth: data?.start_month ?? null,
    yearStart: data?.year_start ?? 1,
    weeklyOffs: data?.weekly_offs ?? {},
    missedTypeId: data?.missed_type_id ?? null,
    shortDayHalf: data?.short_day_half ?? false,
    closedUntil: data?.closed_until ?? null,
  };
}

export async function saveLeaveRules(rules: LeaveRules): Promise<RpcResult> {
  return rpc("save_leave_rules", {
    p_enabled: rules.enabled,
    p_start: rules.startMonth,
    p_year_start: rules.yearStart,
    p_weekly_offs: rules.weeklyOffs,
    p_missed_type: rules.missedTypeId,
    p_short_day_half: rules.shortDayHalf,
  });
}

/** One person, or everyone the signed-in user may see. Empty while the tracker is off. */
export async function fetchLeaveTracker(userId?: string): Promise<LeavePerson[]> {
  const { data, error } = await supabase.rpc("leave_tracker", userId ? { p_user: userId } : {});
  if (error) throw error;
  return (data as { user_id: string; tracked: boolean; starts: string; months: LeaveMonth[] }[]).map(
    ({ user_id, ...person }) => ({ userId: user_id, ...person })
  );
}

export async function closeLeaveMonth(month: string): Promise<RpcResult> {
  return rpc("close_leave_month", { p_month: month });
}

export async function addLeaveFor(params: {
  userId: string;
  leaveTypeId: string;
  from: string;
  to: string;
  halfDay: boolean;
  reason: string;
}): Promise<RpcResult> {
  return rpc("add_leave_for", {
    p_user: params.userId,
    p_leave_type_id: params.leaveTypeId,
    p_from: params.from,
    p_to: params.to,
    p_half_day: params.halfDay,
    p_reason: params.reason,
  });
}

export async function removeLeave(requestId: string): Promise<RpcResult> {
  return rpc("remove_leave", { p_request_id: requestId });
}

export async function addLeaveDays(params: { userId: string; leaveTypeId: string; days: number; note: string }): Promise<RpcResult> {
  const { error } = await supabase.from("leave_adjustments").insert({
    company_id: currentCompanyId,
    user_id: params.userId,
    leave_type_id: params.leaveTypeId,
    days: params.days,
    note: params.note,
  });
  return error ? { ok: false, message: error.message } : { ok: true };
}

/** Days HR added or removed, newest first. */
export async function fetchLeaveAdjustments(userId: string): Promise<LeaveAdjustment[]> {
  const { data, error } = await supabase
    .from("leave_adjustments")
    .select("id, leave_type_id, days, note, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data.map((a) => ({ id: a.id, leaveTypeId: a.leave_type_id, days: Number(a.days), note: a.note, createdAt: a.created_at }));
}

// --- Regularization ---

export async function fetchMyRegularizationRequests(userId: string) {
  const { data, error } = await supabase
    .from("regularization_requests")
    .select("id, user_id, punch_date, type, requested_time, reason, status, manager_comment, hr_comment, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as RegularizationRequestRow[]).map(mapRegularizationRequest);
}

export async function applyRegularizationRequest(params: {
  punchDate: string;
  type: PunchType;
  requestedTime: string;
  reason: string;
}): Promise<RpcResult> {
  return rpc("apply_regularization_request", {
    p_punch_date: params.punchDate,
    p_type: params.type,
    p_requested_time: params.requestedTime,
    p_reason: params.reason,
  });
}

export async function decideRegularizationRequest(
  requestId: string,
  stage: "manager" | "hr",
  decision: "approve" | "reject",
  comment?: string
): Promise<RpcResult> {
  return rpc("decide_regularization_request", {
    p_request_id: requestId,
    p_stage: stage,
    p_decision: decision,
    p_comment: comment ?? null,
  });
}

export async function fetchPendingRegularizationApprovals(stage: "manager" | "hr") {
  const status = stage === "manager" ? "pending" : "manager_approved";
  const { data, error } = await supabase
    .from("regularization_requests")
    .select(
      "id, user_id, punch_date, type, requested_time, reason, status, manager_comment, hr_comment, created_at, profiles!user_id(full_name)"
    )
    .eq("company_id", currentCompanyId)
    .eq("status", status)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as unknown as RegularizationRequestRow[]).map(mapRegularizationRequest);
}

// --- Admin: offices, shifts, calendar ---

export async function fetchOffices() {
  const { data, error } = await supabase
    .from("offices")
    .select("id, name, latitude, longitude, radius_meters")
    .eq("company_id", currentCompanyId)
    .order("name");
  if (error) throw error;
  return (data as OfficeRow[]).map(mapOffice);
}

export async function upsertOffice(params: { id?: string; name: string; latitude: number; longitude: number; radiusMeters: number }) {
  const { error } = await supabase.from("offices").upsert({
    id: params.id,
    name: params.name,
    latitude: params.latitude,
    longitude: params.longitude,
    radius_meters: params.radiusMeters,
    company_id: currentCompanyId,
  });
  if (error) throw error;
}

export async function deleteOffice(id: string) {
  const { error } = await supabase.from("offices").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchShifts() {
  const { data, error } = await supabase
    .from("shifts")
    .select("id, name, start_time, end_time, grace_minutes, half_day_hours")
    .eq("company_id", currentCompanyId)
    .order("name");
  if (error) throw error;
  return (data as ShiftRow[]).map(mapShift);
}

export async function upsertShift(params: {
  id?: string;
  name: string;
  startTime: string;
  endTime: string;
  graceMinutes: number;
  halfDayHours: number;
}) {
  const { error } = await supabase.from("shifts").upsert({
    id: params.id,
    name: params.name,
    start_time: params.startTime,
    end_time: params.endTime,
    grace_minutes: params.graceMinutes,
    half_day_hours: params.halfDayHours,
    company_id: currentCompanyId,
  });
  if (error) throw error;
}

export async function deleteShift(id: string) {
  const { error } = await supabase.from("shifts").delete().eq("id", id);
  if (error) throw error;
}

export async function upsertCalendarDay(params: { date: string; kind: "weekend" | "holiday"; name: string }) {
  const { error } = await supabase
    .from("calendar_days")
    .upsert(
      { date: params.date, kind: params.kind, name: params.name, company_id: currentCompanyId },
      { onConflict: "company_id,date" }
    );
  if (error) throw error;
}

export async function deleteCalendarDay(id: string) {
  const { error } = await supabase.from("calendar_days").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchApprovedLeaveUserIdsForDate(date: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("leave_requests")
    .select("user_id")
    .eq("company_id", currentCompanyId)
    .eq("status", "approved")
    .lte("from_date", date)
    .gte("to_date", date);
  if (error) throw error;
  return new Set((data as { user_id: string }[]).map((r) => r.user_id));
}

// --- Admin: employees ---

const EMPLOYEE_SELECT =
  "id, full_name, role, phone, whatsapp_number, manager_id, department, designation, employment_type, date_of_joining, date_of_birth, gender, marital_status, about_me, avatar_url, created_at, updated_at, created_by, updated_by, attendance_settings(work_mode, office_id, shift_id, verification_method, is_active, offices(name)), face_enroll_access(unlocked, enrolled_at), device_binding(unlocked, device_id)";

export async function fetchEmployees() {
  const { data, error } = await supabase
    .from("profiles")
    .select(EMPLOYEE_SELECT)
    .eq("company_id", currentCompanyId)
    .order("full_name");
  if (error) throw error;
  return (data as unknown as EmployeeRow[]).map(mapEmployee);
}

// --- Employee profile detail page (self, or opened by a manager/HR) ---

export async function fetchProfileDetail(userId: string): Promise<Employee | null> {
  const { data, error } = await supabase.from("profiles").select(EMPLOYEE_SELECT).eq("id", userId).maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const row = data as unknown as EmployeeRow;
  const [managerName, createdByName, updatedByName] = await Promise.all([
    resolveProfileName(row.manager_id),
    resolveProfileName(row.created_by),
    resolveProfileName(row.updated_by),
  ]);
  row.manager_name = managerName;
  row.created_by_name = createdByName;
  row.updated_by_name = updatedByName;
  return mapEmployee(row);
}

async function resolveProfileName(userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  const { data } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
  return (data as { full_name: string } | null)?.full_name ?? null;
}

// Personal details (date of birth, gender, marital status, about me, avatar):
// self-editable, unlike work info/identity docs — see
// add_profile_personal_fields.sql.
export async function updatePersonalDetails(
  userId: string,
  patch: Partial<{
    dateOfBirth: string | null;
    gender: Gender | null;
    maritalStatus: MaritalStatus | null;
    aboutMe: string | null;
    avatarUrl: string | null;
  }>
) {
  const payload: Record<string, unknown> = {};
  if ("dateOfBirth" in patch) payload.date_of_birth = patch.dateOfBirth;
  if ("gender" in patch) payload.gender = patch.gender;
  if ("maritalStatus" in patch) payload.marital_status = patch.maritalStatus;
  if ("aboutMe" in patch) payload.about_me = patch.aboutMe;
  if ("avatarUrl" in patch) payload.avatar_url = patch.avatarUrl;
  const { error } = await supabase.from("profiles").update(payload).eq("id", userId);
  if (error) throw new Error(error.message);
}

export async function updateEmployeeWorkInfo(
  employeeId: string,
  patch: Partial<{ department: string | null; designation: string | null; employmentType: EmploymentType | null; dateOfJoining: string | null }>
) {
  const payload: Record<string, unknown> = {};
  if ("department" in patch) payload.department = patch.department;
  if ("designation" in patch) payload.designation = patch.designation;
  if ("employmentType" in patch) payload.employment_type = patch.employmentType;
  if ("dateOfJoining" in patch) payload.date_of_joining = patch.dateOfJoining;
  const { error } = await supabase.from("profiles").update(payload).eq("id", employeeId);
  if (error) throw new Error(error.message);
}

// Identity docs (PAN/Aadhaar/UAN): RLS (see add_employee_profile_details.sql)
// returns no row at all for a plain manager viewing someone else's — this
// never throws for that case, it just comes back null, so callers gate the
// whole section on isSelf || isHr themselves rather than relying on this.
export async function fetchIdentityDocs(userId: string): Promise<IdentityDocs | null> {
  const { data, error } = await supabase
    .from("employee_identity_docs")
    .select("pan, aadhaar, uan, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as { pan: string | null; aadhaar: string | null; uan: string | null; updated_at: string };
  return { pan: row.pan, aadhaar: row.aadhaar, uan: row.uan, updatedAt: row.updated_at };
}

export async function upsertIdentityDocs(
  userId: string,
  patch: { pan?: string | null; aadhaar?: string | null; uan?: string | null }
) {
  const { error } = await supabase
    .from("employee_identity_docs")
    .upsert({ user_id: userId, company_id: currentCompanyId, ...patch }, { onConflict: "user_id" });
  if (error) throw new Error(error.message);
}

// --- Joining form (see add_joining_form.sql) ---

export async function fetchJoiningDetails(): Promise<JoiningDetails[]> {
  const { data, error } = await supabase
    .from("employee_joining_details")
    .select(
      "user_id, personal_email, address, emergency_name, emergency_relation, emergency_phone, submitted_at, profiles(full_name, role, phone, whatsapp_number, date_of_birth, gender, marital_status)"
    )
    .eq("company_id", currentCompanyId)
    .order("submitted_at", { ascending: false });
  if (error) throw error;
  type Row = Record<string, string> & { profiles: Record<string, string | null> | null };
  return (data as unknown as Row[]).map((row) => ({
    userId: row.user_id,
    fullName: row.profiles?.full_name ?? "Unknown",
    role: row.profiles?.role ?? "employee",
    phone: row.profiles?.phone ?? null,
    whatsappNumber: row.profiles?.whatsapp_number ?? null,
    dateOfBirth: row.profiles?.date_of_birth ?? null,
    gender: row.profiles?.gender ?? null,
    maritalStatus: row.profiles?.marital_status ?? null,
    personalEmail: row.personal_email,
    address: row.address,
    emergencyName: row.emergency_name,
    emergencyRelation: row.emergency_relation,
    emergencyPhone: row.emergency_phone,
    submittedAt: row.submitted_at,
  }));
}

/** HR only: anyone else gets null back. */
export async function fetchBankDetails(userId: string): Promise<BankDetails | null> {
  const { data, error } = await supabase
    .from("employee_bank_details")
    .select("account_holder, account_number, ifsc")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data && { accountHolder: data.account_holder, accountNumber: data.account_number, ifsc: data.ifsc };
}

/** Replaces the employee's password with a temporary one and returns it. */
export async function resetEmployeeLogin(
  userId: string
): Promise<{ email: string; password: string; emailed: boolean }> {
  const { data, error } = await supabase.functions.invoke("reset-employee-login", { body: { user_id: userId } });
  if (error || !data?.ok) throw new Error(data?.message ?? "Could not reset the login. Please try again.");
  return data;
}

// HR/manager-only (enforced server-side by enforce_profile_contact_update(),
// see add_manager_hierarchy.sql): assigns which manager an employee reports
// to, for the home screen's "Reportees" list.
export async function updateEmployeeManager(employeeId: string, managerId: string | null) {
  const { error } = await supabase.from("profiles").update({ manager_id: managerId }).eq("id", employeeId);
  if (error) throw new Error(error.message);
}

// --- Home screen: reportees ---
// Employees whose manager_id points at this manager. Falls back to every
// other active employee in the company when nobody has manager_id set yet
// (e.g. right after add_manager_hierarchy.sql runs, before HR assigns
// anyone), so the Reportees card isn't just empty on day one.
export async function fetchReportees(managerId: string): Promise<{ id: string; fullName: string; avatarUrl: string | null }[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, manager_id, avatar_url")
    .eq("company_id", currentCompanyId)
    .neq("id", managerId)
    .order("full_name");
  if (error) throw error;
  const rows = data as { id: string; full_name: string; manager_id: string | null; avatar_url: string | null }[];
  const direct = rows.filter((r) => r.manager_id === managerId);
  const pool = direct.length > 0 ? direct : rows.filter((r) => r.manager_id === null);
  return pool.map((r) => ({ id: r.id, fullName: r.full_name, avatarUrl: r.avatar_url }));
}

export async function fetchTodayPunchesFor(userIds: string[], date: string = istDate()): Promise<Map<string, Punch>> {
  if (userIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from("attendance_punches")
    .select("id, user_id, punch_date, work_mode, check_in_at, check_in_method, check_out_at, check_out_method")
    .eq("company_id", currentCompanyId)
    .eq("punch_date", date)
    .in("user_id", userIds);
  if (error) throw error;
  const map = new Map<string, Punch>();
  for (const row of data as PunchRow[]) map.set(row.user_id, mapPunch(row));
  return map;
}

// --- Fingerprint device binding ---
// Biometric templates are never readable by any app, so fingerprint/Face
// Unlock check-in is instead bound to one physical device per employee —
// see record_punch() in supabase/migrations/add_device_binding.sql, which
// does the actual bind/verify. These two are only for the HR admin toggle.

export async function fetchDeviceBindingStatus(userId: string): Promise<{ deviceId: string | null; unlocked: boolean }> {
  const { data, error } = await supabase
    .from("device_binding")
    .select("device_id, unlocked")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return { deviceId: data?.device_id ?? null, unlocked: data?.unlocked ?? false };
}

export async function setDeviceBindingUnlocked(userId: string, unlocked: boolean) {
  const { data, error } = await supabase
    .from("device_binding")
    .update({ unlocked })
    .eq("user_id", userId)
    .select("user_id");
  if (error) throw new Error(error.message);
  if (!data.length) throw new Error("Only HR can change this.");
}

// --- Face enrollment lock ---
// An employee enrolls their face once; re-enrolling needs HR to unlock it
// here first (face_enroll_lock trigger re-locks it automatically on the
// next successful enroll — see supabase/migrations/add_face_enroll_lock.sql).

export async function fetchFaceEnrollAccess(userId: string): Promise<{ enrolledAt: string | null; unlocked: boolean }> {
  const { data, error } = await supabase
    .from("face_enroll_access")
    .select("enrolled_at, unlocked")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return { enrolledAt: data?.enrolled_at ?? null, unlocked: data?.unlocked ?? false };
}

export async function setFaceEnrollUnlocked(userId: string, unlocked: boolean) {
  const { data, error } = await supabase
    .from("face_enroll_access")
    .update({ unlocked })
    .eq("user_id", userId)
    .select("user_id");
  if (error) throw new Error(error.message);
  if (!data.length) throw new Error("Only HR can change this.");
}

// HR/manager-only: see supabase/migrations/lock_profile_contact_fields.sql —
// an employee can no longer change their own phone/whatsapp_number, only
// view them; this is the one path that can.
export async function updateEmployeeContact(
  userId: string,
  patch: Partial<{ phone: string; whatsappNumber: string }>
) {
  const payload: Record<string, unknown> = {};
  if (patch.phone !== undefined) payload.phone = patch.phone;
  if (patch.whatsappNumber !== undefined) payload.whatsapp_number = patch.whatsappNumber;
  const { error } = await supabase.from("profiles").update(payload).eq("id", userId);
  if (error) throw new Error(error.message);
}

export async function updateEmployeeSettings(
  userId: string,
  patch: Partial<{ workMode: WorkMode; officeId: string | null; shiftId: string | null; isActive: boolean; trackLeave: boolean }>
) {
  const payload: Record<string, unknown> = {};
  if (patch.workMode !== undefined) payload.work_mode = patch.workMode;
  if (patch.officeId !== undefined) payload.office_id = patch.officeId;
  if (patch.shiftId !== undefined) payload.shift_id = patch.shiftId;
  if (patch.isActive !== undefined) payload.is_active = patch.isActive;
  if (patch.trackLeave !== undefined) payload.track_leave = patch.trackLeave;
  // Not an upsert: the table has no insert policy, so the database refuses one.
  const { data, error } = await supabase
    .from("attendance_settings")
    .update(payload)
    .eq("user_id", userId)
    .select("user_id");
  if (error) throw new Error(error.message);
  if (data.length === 0) throw new Error("These settings could not be changed.");
}

// --- Admin: dashboard ---

export async function fetchTodayPunches(date: string) {
  const { data, error } = await supabase
    .from("attendance_punches")
    .select(
      "id, user_id, punch_date, work_mode, check_in_at, check_in_method, check_out_at, check_out_method"
    )
    .eq("company_id", currentCompanyId)
    .eq("punch_date", date);
  if (error) throw error;
  return (data as PunchRow[]).map(mapPunch);
}

export async function fetchBlockedAttempts(limit = 50) {
  const { data, error } = await supabase
    .from("attendance_attempts")
    .select("id, user_id, type, reason, lat, lng, distance_meters, created_at, profiles(full_name)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as unknown as AttendanceAttemptRow[]).map(mapAttempt);
}

export async function fetchAuditLogs(limit = 100) {
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, actor_id, action, entity, entity_id, created_at, profiles(full_name)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as unknown as AuditLogRow[]).map(mapAuditLog);
}

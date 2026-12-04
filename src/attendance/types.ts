// Attendance Module types. Mirrors the pattern in src/types/task.ts: camelCase
// app types, snake_case Row types matching Supabase columns, and a mapping
// function between them — the only place that converts.

export type WorkMode = "office" | "wfh";
// The only verification method (PRD 5.2 change, 2026-11-05): the phone's own
// fingerprint or Face Unlock, via expo-local-authentication.
export type VerificationMethod = "biometric";
export type PunchType = "check_in" | "check_out";
// attendance_attempts.type also logs blocked web-portal sign-ins, which are
// neither a check-in nor a check-out attempt — see AttendanceAttempt below.
export type AttemptType = PunchType | "web_login";
// Widened for the web portal's own auto check-in/out (src/context/AuthContext.tsx).
// Device binding (src/attendance/verification.ts) only ever applies to 'biometric'.
export type PunchMethod = "biometric" | "face" | "web";
export type RequestStatus = "pending" | "manager_approved" | "approved" | "rejected";
export type CalendarKind = "weekend" | "holiday";

export interface Office {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export interface Shift {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  graceMinutes: number;
  halfDayHours: number;
}

export interface AttendanceSettings {
  userId: string;
  workMode: WorkMode;
  officeId: string | null;
  shiftId: string | null;
  verificationMethod: VerificationMethod;
  isActive: boolean;
}

export interface CalendarDay {
  id: string;
  date: string;
  kind: CalendarKind;
  name: string;
}

export interface Punch {
  id: string;
  userId: string;
  punchDate: string;
  workMode: WorkMode;
  checkInAt: string | null;
  checkInMethod: string | null;
  checkOutAt: string | null;
  checkOutMethod: string | null;
}

export interface AttendanceAttempt {
  id: string;
  userId: string;
  userName?: string;
  type: AttemptType;
  reason: string;
  lat: number | null;
  lng: number | null;
  distanceMeters: number | null;
  createdAt: string;
}

export interface LeaveType {
  id: string;
  name: string;
  annualDays: number;
  isPaid: boolean;
  /** How the yearly days are handed out. */
  credit: "month" | "year";
  carryMonthly: boolean;
  /** Days that move to the next leave year; null means all of them. */
  carryYearly: number | null;
}

/** One company's leave tracker settings (supabase/migrations/add_leave_tracker.sql). */
export interface LeaveRules {
  enabled: boolean;
  startMonth: string | null;
  /** Month the leave year starts, 1–12. */
  yearStart: number;
  /** Weekday (0 = Sunday) to the weeks of the month it is off. */
  weeklyOffs: Record<string, number[]>;
  /** Leave type a missed day uses; null means unpaid. */
  missedTypeId: string | null;
  shortDayHalf: boolean;
  closedUntil: string | null;
}

export interface LeaveMonth {
  /** First day of the month, "YYYY-MM-DD". */
  month: string;
  closed: boolean;
  unpaid: number;
  missed: { date: string; days: number }[];
  types: { id: string; name: string; available: number; used: number; left: number }[];
}

export interface LeavePerson {
  userId: string;
  tracked: boolean;
  starts: string;
  /** Oldest first. */
  months: LeaveMonth[];
}

export interface LeaveAdjustment {
  id: string;
  leaveTypeId: string;
  days: number;
  note: string;
  createdAt: string;
}

export interface LeaveBalance {
  id: string;
  userId: string;
  leaveTypeId: string;
  year: number;
  allocated: number;
  used: number;
}

export interface LeaveRequest {
  id: string;
  userId: string;
  userName?: string;
  leaveTypeId: string;
  leaveTypeName?: string;
  fromDate: string;
  toDate: string;
  halfDay: boolean;
  reason: string;
  status: RequestStatus;
  managerComment: string | null;
  hrComment: string | null;
  createdAt: string;
}

export interface RegularizationRequest {
  id: string;
  userId: string;
  userName?: string;
  punchDate: string;
  type: PunchType;
  requestedTime: string;
  reason: string;
  status: RequestStatus;
  managerComment: string | null;
  hrComment: string | null;
  createdAt: string;
}

export type EmploymentType = "permanent" | "contract" | "intern";
export type Gender = "male" | "female" | "other";
export type MaritalStatus = "single" | "married";

export interface IdentityDocs {
  pan: string | null;
  aadhaar: string | null;
  uan: string | null;
  updatedAt: string | null;
}

export interface JoiningDetails {
  userId: string;
  fullName: string;
  role: string;
  phone: string | null;
  whatsappNumber: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  maritalStatus: string | null;
  personalEmail: string;
  address: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  submittedAt: string;
}

export interface BankDetails {
  accountHolder: string;
  accountNumber: string;
  ifsc: string;
}

export interface Employee {
  id: string;
  fullName: string;
  role: "manager" | "hr" | "employee";
  phone: string | null;
  whatsappNumber: string | null;
  managerId: string | null;
  managerName: string | null;
  department: string | null;
  designation: string | null;
  employmentType: EmploymentType | null;
  dateOfJoining: string | null;
  dateOfBirth: string | null;
  gender: Gender | null;
  maritalStatus: MaritalStatus | null;
  aboutMe: string | null;
  avatarUrl: string | null;
  createdAt: string | null;
  createdByName: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
  workMode: WorkMode;
  officeId: string | null;
  officeName: string | null;
  shiftId: string | null;
  verificationMethod: VerificationMethod;
  isActive: boolean;
  faceEnrolled: boolean;
  faceEnrollUnlocked: boolean;
  deviceBound: boolean;
  deviceBindingUnlocked: boolean;
}

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorName?: string;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
}

// --- Raw Supabase row shapes (snake_case) ---

export interface OfficeRow {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
}

export interface ShiftRow {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  grace_minutes: number;
  half_day_hours: number;
}

export interface AttendanceSettingsRow {
  user_id: string;
  work_mode: WorkMode;
  office_id: string | null;
  shift_id: string | null;
  verification_method: VerificationMethod;
  is_active: boolean;
}

export interface CalendarDayRow {
  id: string;
  date: string;
  kind: CalendarKind;
  name: string;
}

export interface PunchRow {
  id: string;
  user_id: string;
  punch_date: string;
  work_mode: WorkMode;
  check_in_at: string | null;
  check_in_method: string | null;
  check_out_at: string | null;
  check_out_method: string | null;
}

export interface AttendanceAttemptRow {
  id: string;
  user_id: string;
  type: AttemptType;
  reason: string;
  lat: number | null;
  lng: number | null;
  distance_meters: number | null;
  created_at: string;
  profiles?: { full_name: string } | null;
}

export interface LeaveTypeRow {
  id: string;
  name: string;
  annual_days: number;
  is_paid: boolean;
  credit: "month" | "year";
  carry_monthly: boolean;
  carry_yearly: number | null;
}

export interface LeaveBalanceRow {
  id: string;
  user_id: string;
  leave_type_id: string;
  year: number;
  allocated: number;
  used: number;
}

export interface LeaveRequestRow {
  id: string;
  user_id: string;
  leave_type_id: string;
  from_date: string;
  to_date: string;
  half_day: boolean;
  reason: string;
  status: RequestStatus;
  manager_comment: string | null;
  hr_comment: string | null;
  created_at: string;
  profiles?: { full_name: string } | null;
  leave_types?: { name: string } | null;
}

export interface RegularizationRequestRow {
  id: string;
  user_id: string;
  punch_date: string;
  type: PunchType;
  requested_time: string;
  reason: string;
  status: RequestStatus;
  manager_comment: string | null;
  hr_comment: string | null;
  created_at: string;
  profiles?: { full_name: string } | null;
}

export interface EmployeeRow {
  id: string;
  full_name: string;
  role: "manager" | "hr" | "employee";
  phone: string | null;
  whatsapp_number: string | null;
  manager_id: string | null;
  department: string | null;
  designation: string | null;
  employment_type: EmploymentType | null;
  date_of_joining: string | null;
  date_of_birth: string | null;
  gender: Gender | null;
  marital_status: MaritalStatus | null;
  about_me: string | null;
  avatar_url: string | null;
  created_at: string | null;
  updated_at: string | null;
  created_by?: string | null;
  updated_by?: string | null;
  /** Not selected by fetchEmployees() — only populated by fetchProfileDetail(),
   *  which resolves them in separate lookups rather than Postgrest embeds. */
  manager_name?: string | null;
  created_by_name?: string | null;
  updated_by_name?: string | null;
  attendance_settings?: {
    work_mode: WorkMode;
    office_id: string | null;
    shift_id: string | null;
    verification_method: VerificationMethod;
    is_active: boolean;
    offices?: { name: string } | null;
  } | null;
  face_enroll_access?: { unlocked: boolean; enrolled_at: string | null } | null;
  device_binding?: { unlocked: boolean; device_id: string | null } | null;
}

export interface AuditLogRow {
  id: string;
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  created_at: string;
  profiles?: { full_name: string } | null;
}

// --- Mapping helpers ---

export function mapOffice(row: OfficeRow): Office {
  return { id: row.id, name: row.name, latitude: row.latitude, longitude: row.longitude, radiusMeters: row.radius_meters };
}

export function mapShift(row: ShiftRow): Shift {
  return {
    id: row.id,
    name: row.name,
    startTime: row.start_time.slice(0, 5),
    endTime: row.end_time.slice(0, 5),
    graceMinutes: row.grace_minutes,
    halfDayHours: Number(row.half_day_hours),
  };
}

export function mapAttendanceSettings(row: AttendanceSettingsRow): AttendanceSettings {
  return {
    userId: row.user_id,
    workMode: row.work_mode,
    officeId: row.office_id,
    shiftId: row.shift_id,
    verificationMethod: row.verification_method,
    isActive: row.is_active,
  };
}

export function mapCalendarDay(row: CalendarDayRow): CalendarDay {
  return { id: row.id, date: row.date, kind: row.kind, name: row.name };
}

export function mapPunch(row: PunchRow): Punch {
  return {
    id: row.id,
    userId: row.user_id,
    punchDate: row.punch_date,
    workMode: row.work_mode,
    checkInAt: row.check_in_at,
    checkInMethod: row.check_in_method,
    checkOutAt: row.check_out_at,
    checkOutMethod: row.check_out_method,
  };
}

export function mapAttempt(row: AttendanceAttemptRow): AttendanceAttempt {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.profiles?.full_name,
    type: row.type,
    reason: row.reason,
    lat: row.lat,
    lng: row.lng,
    distanceMeters: row.distance_meters,
    createdAt: row.created_at,
  };
}

export function mapLeaveType(row: LeaveTypeRow): LeaveType {
  return {
    id: row.id,
    name: row.name,
    annualDays: Number(row.annual_days),
    isPaid: row.is_paid,
    credit: row.credit,
    carryMonthly: row.carry_monthly,
    carryYearly: row.carry_yearly === null ? null : Number(row.carry_yearly),
  };
}

export function mapLeaveBalance(row: LeaveBalanceRow): LeaveBalance {
  return {
    id: row.id,
    userId: row.user_id,
    leaveTypeId: row.leave_type_id,
    year: row.year,
    allocated: Number(row.allocated),
    used: Number(row.used),
  };
}

export function mapLeaveRequest(row: LeaveRequestRow): LeaveRequest {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.profiles?.full_name,
    leaveTypeId: row.leave_type_id,
    leaveTypeName: row.leave_types?.name,
    fromDate: row.from_date,
    toDate: row.to_date,
    halfDay: row.half_day,
    reason: row.reason,
    status: row.status,
    managerComment: row.manager_comment,
    hrComment: row.hr_comment,
    createdAt: row.created_at,
  };
}

export function mapRegularizationRequest(row: RegularizationRequestRow): RegularizationRequest {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.profiles?.full_name,
    punchDate: row.punch_date,
    type: row.type,
    requestedTime: row.requested_time,
    reason: row.reason,
    status: row.status,
    managerComment: row.manager_comment,
    hrComment: row.hr_comment,
    createdAt: row.created_at,
  };
}

export function mapEmployee(row: EmployeeRow): Employee {
  return {
    id: row.id,
    fullName: row.full_name,
    role: row.role,
    phone: row.phone,
    whatsappNumber: row.whatsapp_number,
    managerId: row.manager_id,
    managerName: row.manager_name ?? null,
    department: row.department,
    designation: row.designation,
    employmentType: row.employment_type,
    dateOfJoining: row.date_of_joining,
    dateOfBirth: row.date_of_birth,
    gender: row.gender,
    maritalStatus: row.marital_status,
    aboutMe: row.about_me,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
    createdByName: row.created_by_name ?? null,
    updatedByName: row.updated_by_name ?? null,
    updatedAt: row.updated_at,
    workMode: row.attendance_settings?.work_mode ?? "office",
    officeId: row.attendance_settings?.office_id ?? null,
    officeName: row.attendance_settings?.offices?.name ?? null,
    shiftId: row.attendance_settings?.shift_id ?? null,
    verificationMethod: row.attendance_settings?.verification_method ?? "biometric",
    isActive: row.attendance_settings?.is_active ?? true,
    faceEnrolled: !!row.face_enroll_access?.enrolled_at,
    faceEnrollUnlocked: row.face_enroll_access?.unlocked ?? false,
    deviceBound: !!row.device_binding?.device_id,
    deviceBindingUnlocked: row.device_binding?.unlocked ?? false,
  };
}

export function mapAuditLog(row: AuditLogRow): AuditLogEntry {
  return {
    id: row.id,
    actorId: row.actor_id,
    actorName: row.profiles?.full_name,
    action: row.action,
    entity: row.entity,
    entityId: row.entity_id,
    createdAt: row.created_at,
  };
}

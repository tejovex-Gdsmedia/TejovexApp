import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { AttendanceSetupError, fetchMySettings, fetchOfficeById, fetchPunchForDate, fetchShiftById, fetchTodayCalendarDay } from "./api";
import { DayStatus, dayStatus, istDate } from "./rules";
import { AttendanceSettings, CalendarDay, Office, Punch, Shift } from "./types";

export interface TodayAttendance {
  loading: boolean;
  error: string | null;
  /** Set only when `error` came from a typed AttendanceSetupError (e.g.
   *  "SETUP_OFFICE_MISSING") — lets screens show a friendly setup message
   *  instead of a generic error for exactly those cases. */
  errorCode: string | null;
  settings: AttendanceSettings | null;
  office: Office | null;
  shift: Shift | null;
  calendarDay: CalendarDay | null;
  punch: Punch | null;
  status: DayStatus;
  isWorkingDay: boolean;
  refresh: () => Promise<void>;
}

/** Everything a Check-In/Check-Out/Attendance screen needs about "today"
 *  for one employee, fetched together and refreshable as a unit. */
export function useTodayAttendance(userId: string | undefined): TodayAttendance {
  const { company } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [settings, setSettings] = useState<AttendanceSettings | null>(null);
  const [office, setOffice] = useState<Office | null>(null);
  const [shift, setShift] = useState<Shift | null>(null);
  const [calendarDay, setCalendarDay] = useState<CalendarDay | null>(null);
  const [punch, setPunch] = useState<Punch | null>(null);

  const refresh = useCallback(async () => {
    // Right after sign-up there's a brief window where `profile` (and so
    // `userId`) exists but `company` hasn't loaded yet — the attendance/api
    // module's company_id singleton (set from `company` in app/_layout.tsx)
    // is still null then, and every query here scopes by it. Waiting for
    // `company` too, instead of firing with a null company_id (Postgres
    // then rejects `company_id=eq.null` as an invalid uuid), avoids that
    // false "Could not load" error; the effect below re-fires once company
    // arrives since it's in this callback's own dependency array.
    if (!userId || !company) return;
    try {
      const today = istDate();
      const [mySettings, todayCalendarDay, todayPunch] = await Promise.all([
        fetchMySettings(userId),
        fetchTodayCalendarDay(today),
        fetchPunchForDate(userId, today),
      ]);
      setSettings(mySettings);
      setCalendarDay(todayCalendarDay);
      setPunch(todayPunch);

      const [resolvedOffice, resolvedShift] = await Promise.all([
        mySettings.officeId ? fetchOfficeById(mySettings.officeId) : Promise.resolve(null),
        mySettings.shiftId ? fetchShiftById(mySettings.shiftId) : Promise.resolve(null),
      ]);
      setOffice(resolvedOffice);
      setShift(resolvedShift);
      setError(null);
      setErrorCode(null);
    } finally {
      setLoading(false);
    }
  }, [userId, company]);

  useEffect(() => {
    // refresh() has no internal catch (see docs/attendance-decisions.md on
    // the react-hooks/set-state-in-effect lint shape) — every call site,
    // including this one, must attach its own .catch() or a failed fetch
    // becomes an uncaught promise rejection ("Uncaught (in promise)").
    refresh().catch((err) => {
      console.error("useTodayAttendance refresh failed:", err?.name, err?.message, err?.code, err?.stack);
      setError(err instanceof Error ? err.message : "Could not load today's attendance.");
      setErrorCode(err instanceof AttendanceSetupError ? err.code : null);
    });
  }, [refresh]);

  const status: DayStatus = dayStatus({
    date: istDate(),
    isHoliday: !!calendarDay,
    isOnApprovedLeave: false,
    shift,
    checkInAt: punch?.checkInAt ?? null,
    checkOutAt: punch?.checkOutAt ?? null,
  });

  return {
    loading,
    error,
    errorCode,
    settings,
    office,
    shift,
    calendarDay,
    punch,
    status,
    isWorkingDay: !calendarDay,
    refresh,
  };
}

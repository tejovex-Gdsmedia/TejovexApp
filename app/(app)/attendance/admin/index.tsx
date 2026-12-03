import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { colors } from "../../../../src/constants/colors";
import { isWeb } from "../../../../src/constants/layout";
import { webData } from "../../../../src/web/globalStyles";
import StatStrip from "../../../../src/components/StatStrip";
import Avatar from "../../../../src/components/ui/Avatar";
import Screen from "../../../../src/components/layout/Screen";
import { pageRefresh } from "../../../../src/components/ui/pageRefresh";
import { DAY_STATUS_COLORS } from "../../../../src/attendance/components/StatusBadge";
import { DAY_STATUS_LABELS, DayStatus, dayStatus, istDate } from "../../../../src/attendance/rules";
import {
  fetchApprovedLeaveUserIdsForDate,
  fetchBlockedAttempts,
  fetchEmployees,
  fetchShifts,
  fetchTodayCalendarDay,
  fetchTodayPunches,
} from "../../../../src/attendance/api";
import { AttendanceAttempt, Employee } from "../../../../src/attendance/types";
import { useRequireAttendanceAdmin } from "../../../../src/attendance/useRequireAttendanceAdmin";
import { EmptyState, ErrorState } from "../../../../src/attendance/components/StateViews";

export default function AttendanceDashboardScreen() {
  const allowed = useRequireAttendanceAdmin();
  const router = useRouter();
  const wide = useWindowDimensions().width >= 800;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [statuses, setStatuses] = useState<Map<string, DayStatus>>(new Map());
  const [attempts, setAttempts] = useState<AttendanceAttempt[]>([]);

  const load = useCallback(async () => {
    try {
      const today = istDate();
      const [emps, shifts, punches, calendarDay, leaveUserIds, recentAttempts] = await Promise.all([
        fetchEmployees(),
        fetchShifts(),
        fetchTodayPunches(today),
        fetchTodayCalendarDay(today),
        fetchApprovedLeaveUserIdsForDate(today),
        fetchBlockedAttempts(50),
      ]);
      const attemptsToday = recentAttempts.filter((a) => istDate(new Date(a.createdAt)) === today);

      const shiftMap = new Map(shifts.map((s) => [s.id, s]));
      const punchByUser = new Map(punches.map((p) => [p.userId, p]));
      const statusMap = new Map<string, DayStatus>();

      emps.forEach((emp) => {
        const punch = punchByUser.get(emp.id);
        const shift = emp.shiftId ? shiftMap.get(emp.shiftId) ?? null : null;
        statusMap.set(
          emp.id,
          dayStatus({
            date: today,
            isHoliday: !!calendarDay,
            isOnApprovedLeave: leaveUserIds.has(emp.id),
            shift,
            checkInAt: punch?.checkInAt ?? null,
            checkOutAt: punch?.checkOutAt ?? null,
          })
        );
      });

      setEmployees(emps);
      setStatuses(statusMap);
      setAttempts(attemptsToday);
      setError(false);
    } finally {
      setLoading(false);
    }
  }, []);

  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    load().catch(() => setError(true));
  }, [load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load().catch(() => setError(true)).finally(() => setRefreshing(false));
  }, [load]);

  const counts = useMemo(() => {
    const result: Record<DayStatus, number> = {
      present: 0,
      late: 0,
      half_day: 0,
      absent: 0,
      on_leave: 0,
      holiday_weekend: 0,
      missing_checkout: 0,
    };
    statuses.forEach((status) => {
      result[status] += 1;
    });
    return result;
  }, [statuses]);

  const notCheckedIn = useMemo(
    () => employees.filter((e) => statuses.get(e.id) === "absent"),
    [employees, statuses]
  );

  if (!allowed) return null;

  if (loading) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen>
        <ErrorState message="Could not load the dashboard." onRetry={() => load().catch(() => setError(true))} />
      </Screen>
    );
  }

  return (
    <Screen edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={pageRefresh(refreshing, onRefresh)}
      >
        <StatStrip
          stats={(Object.keys(counts) as DayStatus[]).map((status) => ({
            label: status === "holiday_weekend" ? "Non-working" : DAY_STATUS_LABELS[status],
            value: counts[status],
            color: counts[status] > 0 ? DAY_STATUS_COLORS[status] : colors.muted,
          }))}
        />

        <View style={[styles.columns, wide && styles.columnsWide]}>
          <View style={[styles.card, wide && styles.flex]}>
            <Text style={styles.cardTitle}>Not checked in yet ({notCheckedIn.length})</Text>
            {notCheckedIn.length === 0 ? (
              <EmptyState icon="checkmark-circle-outline" message="Everyone has checked in." />
            ) : (
              notCheckedIn.map((e) => (
                <View key={e.id} style={styles.row}>
                  <Avatar name={e.fullName} size={28} />
                  <Text style={styles.rowText}>{e.fullName}</Text>
                </View>
              ))
            )}
          </View>

          <View style={[styles.card, wide && styles.flex]}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Blocked attempts today</Text>
              <Pressable
                onPress={() => router.push("/(app)/attendance/admin/blocked-attempts")}
                accessibilityRole="link"
                hitSlop={8}
                {...webData({ hover: "link" })}
              >
                <Text style={styles.linkText}>View all</Text>
              </Pressable>
            </View>
            {attempts.length === 0 ? (
              <EmptyState icon="shield-checkmark-outline" message="No blocked attempts today." />
            ) : (
              attempts.slice(0, 5).map((a) => (
                <View key={a.id} style={styles.row}>
                  <Text style={[styles.rowText, styles.flex]}>{a.userName ?? "Unknown"}</Text>
                  <Text style={styles.rowSubtext}>{a.reason.replace(/_/g, " ")}</Text>
                </View>
              ))
            )}
          </View>
        </View>

        <View style={styles.links}>
          <AdminLink label="Approvals" onPress={() => router.push("/(app)/attendance/admin/approvals")} />
          <AdminLink label="Employees" onPress={() => router.push("/(app)/attendance/admin/employees")} />
          <AdminLink label="Offices" onPress={() => router.push("/(app)/attendance/admin/offices")} />
          <AdminLink label="Shifts" onPress={() => router.push("/(app)/attendance/admin/shifts")} />
          <AdminLink label="Calendar" onPress={() => router.push("/(app)/attendance/admin/calendar")} />
          <AdminLink label="Leave types" onPress={() => router.push("/(app)/attendance/admin/leave-types")} />
          <AdminLink label="Reports" onPress={() => router.push("/(app)/attendance/admin/reports")} />
          <AdminLink label="Audit log" onPress={() => router.push("/(app)/attendance/admin/audit-log")} />
        </View>
      </ScrollView>
    </Screen>
  );
}

function AdminLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.adminLink} onPress={onPress} accessibilityRole="button" {...webData({ hover: "quiet" })}>
      <Text style={styles.adminLinkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: isWeb ? 24 : 16, paddingBottom: 60, gap: 20 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  columns: { gap: 20 },
  columnsWide: { flexDirection: "row", alignItems: "flex-start" },
  flex: { flex: 1, minWidth: 0 },
  card: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 16 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardTitle: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: colors.text, marginBottom: 6 },
  linkText: { color: colors.primary, fontSize: 13, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  rowText: { fontSize: 14, lineHeight: 20, color: colors.text },
  rowSubtext: { color: colors.muted, fontSize: 13 },
  links: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  adminLink: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  adminLinkText: { color: colors.text, fontSize: 13, fontWeight: "600" },
});

import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/context/AuthContext";
import { useTaskStore } from "../../src/store/taskStore";
import { colors } from "../../src/constants/colors";
import { isWeb, useIsDesktopWeb } from "../../src/constants/layout";
import Screen from "../../src/components/layout/Screen";
import { useTodayAttendance } from "../../src/attendance/hooks";
import { istDate, istMinutesOfDay } from "../../src/attendance/rules";
import { fetchReportees, fetchTodayPunchesFor, fetchPunchHistory, fetchCalendarDaysInRange, fetchMyLeaveRequests } from "../../src/attendance/api";
import { CalendarDay, LeaveRequest, Punch } from "../../src/attendance/types";
import { computeStats } from "../../src/utils/stats";
import { webData } from "../../src/web/globalStyles";
import PunchPanel from "../../src/components/PunchPanel";
import StatStrip from "../../src/components/StatStrip";
import TaskCard from "../../src/components/TaskCard";
import { pageRefresh } from "../../src/components/ui/pageRefresh";
import ReporteesCard, { Reportee } from "../../src/components/ReporteesCard";
import WorkScheduleCard from "../../src/components/WorkScheduleCard";

const IST_OFFSET_MS = (5 * 60 + 30) * 60000;
const DAY_MS = 86400000;

/** The 7 "YYYY-MM-DD" (IST) dates of the current week, Sunday first. */
function currentWeekDates(): string[] {
  const istNow = new Date(Date.now() + IST_OFFSET_MS);
  const dayOfWeek = istNow.getUTCDay(); // 0 = Sunday
  return Array.from({ length: 7 }, (_, i) => istDate(new Date(Date.now() + (i - dayOfWeek) * DAY_MS)));
}

function greetingForNow(): string {
  const hour = Math.floor(istMinutesOfDay(new Date()) / 60);
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

interface QuickLinkProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}

function QuickLink({ icon, label, onPress }: QuickLinkProps) {
  return (
    <Pressable style={styles.quickLink} onPress={onPress} accessibilityRole="button">
      <Ionicons name={icon} size={18} color={colors.muted} />
      <Text style={styles.quickLinkText}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </Pressable>
  );
}

export default function HomeScreen() {
  const { profile } = useAuth();
  const router = useRouter();
  const tasks = useTaskStore((s) => s.tasks);
  const attendance = useTodayAttendance(profile?.id);
  const setStatus = useTaskStore((s) => s.setStatus);
  const desktop = useIsDesktopWeb();
  const isManager = profile?.role === "manager";
  const isAttendanceAdmin = profile?.role === "manager" || profile?.role === "hr";

  const [reportees, setReportees] = useState<Reportee[]>([]);
  const [reporteePunches, setReporteePunches] = useState<Map<string, Punch>>(new Map());
  const [reporteesLoading, setReporteesLoading] = useState(isAttendanceAdmin);

  const loadReportees = useCallback(async () => {
    if (!profile || !isAttendanceAdmin) return;
    try {
      const list = await fetchReportees(profile.id);
      setReportees(list);
      setReporteePunches(await fetchTodayPunchesFor(list.map((r) => r.id)));
    } finally {
      setReporteesLoading(false);
    }
  }, [profile, isAttendanceAdmin]);

  const weekDates = useMemo(() => currentWeekDates(), []);
  const [weekPunches, setWeekPunches] = useState<Punch[]>([]);
  const [weekCalendarDays, setWeekCalendarDays] = useState<CalendarDay[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [scheduleLoading, setScheduleLoading] = useState(true);

  const loadWorkSchedule = useCallback(async () => {
    if (!profile) return;
    try {
      const [punches, calendarDays, leaveRequests] = await Promise.all([
        fetchPunchHistory(profile.id, weekDates[0], weekDates[6]),
        fetchCalendarDaysInRange(weekDates[0], weekDates[6]),
        fetchMyLeaveRequests(profile.id),
      ]);
      setWeekPunches(punches);
      setWeekCalendarDays(calendarDays);
      setLeaves(leaveRequests.filter((r) => r.status === "approved"));
    } finally {
      setScheduleLoading(false);
    }
  }, [profile, weekDates]);

  useFocusEffect(
    useCallback(() => {
      attendance.refresh().catch(() => {});
      loadReportees().catch(() => setReporteesLoading(false));
      loadWorkSchedule().catch(() => setScheduleLoading(false));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [profile?.id])
  );

  const firstName = profile?.fullName?.split(" ")[0] ?? "there";
  const greeting = `${greetingForNow()}, ${firstName}`;
  const todayLabel = useMemo(
    () => new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    []
  );

  // Managers see the whole team's work; everyone else sees what they're on.
  const visibleTasks = useMemo(() => {
    if (!profile) return [];
    if (isManager) return tasks;
    return tasks.filter((t) => t.assigneeId === profile.id || t.subscribers.some((s) => s.id === profile.id));
  }, [tasks, profile, isManager]);
  const stats = useMemo(() => computeStats(visibleTasks), [visibleTasks]);
  const nextTasks = useMemo(
    () =>
      visibleTasks
        .filter((t) => t.status !== "complete")
        .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"))
        .slice(0, 5),
    [visibleTasks]
  );
  const openTasks = (status: string) => router.push({ pathname: "/my-tasks", params: { status } });

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      attendance.refresh().catch(() => {}),
      loadReportees().catch(() => {}),
      loadWorkSchedule().catch(() => {}),
    ]);
    setRefreshing(false);
  }, [attendance, loadReportees, loadWorkSchedule]);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.container} refreshControl={pageRefresh(refreshing, onRefresh)}>
        <View>
          <Text style={styles.greeting}>{greeting}</Text>
          <Text style={styles.date}>{todayLabel}</Text>
        </View>

        <View style={[styles.columns, desktop && styles.columnsDesktop]}>
          <View style={[styles.column, desktop && styles.mainColumn]}>
            <PunchPanel attendance={attendance} />

            <WorkScheduleCard
              weekDates={weekDates}
              shift={attendance.shift}
              punches={weekPunches}
              calendarDays={weekCalendarDays}
              leaves={leaves}
              joinedOn={profile?.joinedOn}
              loading={scheduleLoading}
            />

            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>{isManager ? "Team tasks due next" : "Your tasks due next"}</Text>
                <Pressable onPress={() => router.push("/my-tasks")} accessibilityRole="link" hitSlop={8} {...webData({ hover: "link" })}>
                  <Text style={styles.link}>All tasks</Text>
                </Pressable>
              </View>
              {nextTasks.length === 0 ? (
                <Text style={styles.empty}>Nothing due. New tasks will show up here.</Text>
              ) : (
                nextTasks.map((task) => (
                  <View key={task.id} style={styles.taskRow}>
                    <TaskCard
                      task={task}
                      showAssignee={isManager}
                      canChangeStatus={isManager || task.assigneeId === profile?.id}
                      onPress={() => router.push(`/task/${task.id}`)}
                      onSetStatus={(status) => setStatus(task.id, status)}
                    />
                  </View>
                ))
              )}
            </View>
          </View>

          <View style={[styles.column, desktop && styles.sideColumn]}>
            <StatStrip
              stats={[
                { label: "Overdue", value: stats.overdue, color: stats.overdue > 0 ? colors.danger : undefined, onPress: () => openTasks("overdue") },
                { label: "Due today", value: stats.dueToday, onPress: () => router.push("/my-tasks") },
                { label: "In progress", value: stats.inProgress, onPress: () => openTasks("in_progress") },
                { label: "Complete", value: stats.complete, onPress: () => openTasks("complete") },
              ]}
            />

            {isAttendanceAdmin && (
              <ReporteesCard reportees={reportees} punchByUserId={reporteePunches} loading={reporteesLoading} />
            )}

            {/* The desktop sidebar already lists these. */}
            {desktop ? null : (
              <View style={styles.card}>
                <QuickLink icon="time-outline" label="My attendance" onPress={() => router.push("/(app)/attendance")} />
                <QuickLink icon="checkmark-circle-outline" label="Tasks" onPress={() => router.push("/(app)/(tabs)")} />
                {isAttendanceAdmin && (
                  <>
                    <QuickLink icon="pulse-outline" label="Team attendance" onPress={() => router.push("/(app)/attendance/admin")} />
                    <QuickLink icon="document-text-outline" label="Approvals" onPress={() => router.push("/(app)/attendance/admin/approvals")} />
                  </>
                )}
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { padding: isWeb ? 24 : 16, paddingBottom: 48, gap: 20 },
  greeting: { fontSize: 24, lineHeight: 32, fontWeight: "600", letterSpacing: -0.2, color: colors.text },
  date: { fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 2 },
  columns: { gap: 20 },
  columnsDesktop: { flexDirection: "row", alignItems: "flex-start" },
  column: { gap: 20 },
  mainColumn: { flex: 1, minWidth: 0 },
  sideColumn: { width: 300 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 14 },
  cardTitle: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: colors.text },
  link: { fontSize: 13, fontWeight: "600", color: colors.primary },
  taskRow: { borderTopWidth: 1, borderTopColor: colors.border },
  empty: { paddingHorizontal: 16, paddingBottom: 20, fontSize: 14, lineHeight: 20, color: colors.muted },
  quickLink: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingHorizontal: 16, backgroundColor: colors.card },
  quickLinkText: { flex: 1, fontSize: 14, fontWeight: "600", color: colors.text },
});

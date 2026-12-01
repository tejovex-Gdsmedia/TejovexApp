import { useCallback, useEffect, useMemo, useState } from "react";
import { Dimensions, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/context/AuthContext";
import { useTaskStore } from "../../src/store/taskStore";
import { colors } from "../../src/constants/colors";
import { WEB_MAX_WIDTH } from "../../src/constants/layout";
import Screen from "../../src/components/layout/Screen";
import { useTodayAttendance } from "../../src/attendance/hooks";
import { istDate, istMinutesOfDay } from "../../src/attendance/rules";
import { fetchReportees, fetchTodayPunchesFor, fetchPunchHistory, fetchCalendarDaysInRange } from "../../src/attendance/api";
import { CalendarDay, Punch } from "../../src/attendance/types";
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

const CARD_GAP = 12;
const SIDE_PAD = 20;
// Clamped to the same width app/_layout.tsx caps the whole app to on web
// (see src/constants/layout.ts) — otherwise these would size off the full
// (unconstrained) browser window.
const CONTENT_WIDTH = Platform.OS === "web" ? Math.min(Dimensions.get("window").width, WEB_MAX_WIDTH) : Dimensions.get("window").width;
// Mobile stays a fixed 2-column grid (phone screens are narrow enough that
// more columns wouldn't fit anyway). On web, a wide desktop window would
// otherwise stretch just 2 cards to an absurd width — size columns off a
// target card width instead, so a big monitor gets more, properly-sized
// cards per row rather than 2 huge ones.
const TARGET_WEB_CARD_WIDTH = 260;
const GRID_COLUMNS = Platform.OS === "web" ? Math.max(2, Math.floor(CONTENT_WIDTH / TARGET_WEB_CARD_WIDTH)) : 2;
const CARD_WIDTH = (CONTENT_WIDTH - SIDE_PAD * 2 - CARD_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS;

function greetingForNow(): string {
  const hour = Math.floor(istMinutesOfDay(new Date()) / 60);
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function formatDuration(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

/** Ticks once a second while checked in and not yet checked out; null otherwise. */
function useLiveCheckInDuration(checkInAt: string | null | undefined, checkOutAt: string | null | undefined): string | null {
  const [, forceTick] = useState(0);
  const running = !!checkInAt && !checkOutAt;

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => forceTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [running]);

  if (!running || !checkInAt) return null;
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(checkInAt).getTime()) / 1000));
  return formatDuration(seconds);
}

interface GridCardProps {
  icon: keyof typeof Ionicons.glyphMap;
  iconBg: string;
  title: string;
  subtitle: string;
  buttonLabel: string;
  onPress: () => void;
}

function GridCard({ icon, iconBg, title, subtitle, buttonLabel, onPress }: GridCardProps) {
  return (
    <View style={styles.card}>
      <View style={[styles.cardIconWrap, { backgroundColor: iconBg }]}>
        <Ionicons name={icon} size={26} color={colors.white} />
      </View>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardSubtitle} numberOfLines={2}>{subtitle}</Text>
      <Pressable style={styles.cardButton} onPress={onPress} accessibilityRole="button" accessibilityLabel={buttonLabel}>
        <Text style={styles.cardButtonText}>{buttonLabel}</Text>
      </Pressable>
    </View>
  );
}

export default function HomeScreen() {
  const { profile } = useAuth();
  const router = useRouter();
  const tasks = useTaskStore((s) => s.tasks);
  const attendance = useTodayAttendance(profile?.id);
  const [reminderDismissed, setReminderDismissed] = useState(false);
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
  const [scheduleLoading, setScheduleLoading] = useState(true);

  const loadWorkSchedule = useCallback(async () => {
    if (!profile) return;
    try {
      const [punches, calendarDays] = await Promise.all([
        fetchPunchHistory(profile.id, weekDates[0], weekDates[6]),
        fetchCalendarDaysInRange(weekDates[0], weekDates[6]),
      ]);
      setWeekPunches(punches);
      setWeekCalendarDays(calendarDays);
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

  const showCheckInReminder =
    !attendance.loading && attendance.isWorkingDay && !attendance.punch?.checkInAt && !reminderDismissed;

  const firstName = profile?.fullName?.split(" ")[0] ?? "there";
  const greeting = `${greetingForNow()}, ${firstName}`;
  const todayLabel = useMemo(
    () => new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    []
  );

  const openTaskCount = useMemo(() => {
    if (!profile) return 0;
    return tasks.filter(
      (t) =>
        t.status !== "complete" &&
        (t.assigneeId === profile.id || t.subscribers.some((s) => s.id === profile.id))
    ).length;
  }, [tasks, profile]);

  const liveDuration = useLiveCheckInDuration(attendance.punch?.checkInAt, attendance.punch?.checkOutAt);

  const attendanceSubtitle = attendance.loading
    ? "Loading..."
    : attendance.error
      ? "Could not load"
      : !attendance.isWorkingDay
        ? "Non-working day"
        : attendance.punch?.checkOutAt
          ? `Out at ${formatTime(attendance.punch.checkOutAt)}`
          : attendance.punch?.checkInAt
            ? `In at ${formatTime(attendance.punch.checkInAt)}`
            : "Not marked today";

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
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.greeting}>{greeting}</Text>
          <Text style={styles.date}>{todayLabel}</Text>
        </View>

        {/* Check-in reminder */}
        {showCheckInReminder && (
          <View style={styles.reminderBanner}>
            <Ionicons name="time-outline" size={18} color={colors.primaryDeep} />
            <Text style={styles.reminderText}>Don&apos;t forget to check in today</Text>
            <Pressable onPress={() => router.push("/(app)/attendance/check-in")} accessibilityRole="button">
              <Text style={styles.reminderAction}>Check In</Text>
            </Pressable>
            <Pressable onPress={() => setReminderDismissed(true)} style={styles.reminderDismiss} accessibilityRole="button">
              <Ionicons name="close" size={16} color={colors.muted} />
            </Pressable>
          </View>
        )}

        {isAttendanceAdmin && (
          <ReporteesCard reportees={reportees} punchByUserId={reporteePunches} loading={reporteesLoading} />
        )}

        {/* Grid */}
        <View style={styles.grid}>
          {liveDuration ? (
            <GridCard
              icon="finger-print-outline"
              iconBg={colors.status.complete}
              title="Checked In"
              subtitle={liveDuration}
              buttonLabel="Check Out"
              onPress={() => router.push("/(app)/attendance/check-out")}
            />
          ) : (
            <GridCard
              icon="finger-print-outline"
              iconBg={colors.primary}
              title="My Attendance"
              subtitle={attendanceSubtitle}
              buttonLabel="Go To Attendance"
              onPress={() => router.push("/(app)/attendance")}
            />
          )}
          <GridCard
            icon="checkmark-done-outline"
            iconBg={colors.primaryDeep}
            title="My Tasks"
            subtitle={`${openTaskCount} open task${openTaskCount === 1 ? "" : "s"}`}
            buttonLabel="Go To Tasks"
            onPress={() => router.push("/(app)/(tabs)")}
          />
          {isAttendanceAdmin && (
            <>
              <GridCard
                icon="speedometer-outline"
                iconBg={colors.primary}
                title="Admin Dashboard"
                subtitle="Attendance overview"
                buttonLabel="Go To Dashboard"
                onPress={() => router.push("/(app)/attendance/admin")}
              />
              <GridCard
                icon="document-text-outline"
                iconBg="#6366F1"
                title="Leave Approvals"
                subtitle="Review pending requests"
                buttonLabel="Go To Approvals"
                onPress={() => router.push("/(app)/attendance/admin/approvals")}
              />
            </>
          )}
        </View>

        <WorkScheduleCard
          weekDates={weekDates}
          shift={attendance.shift}
          punches={weekPunches}
          calendarDays={weekCalendarDays}
          loading={scheduleLoading}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { padding: SIDE_PAD, paddingBottom: 48 },
  header: {
    marginTop: 8,
    marginBottom: 28,
  },
  greeting: { fontSize: 22, fontWeight: "700", color: colors.text },
  date: { fontSize: 14, color: colors.muted, marginTop: 4 },
  reminderBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.backgroundAlt,
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 20,
  },
  reminderText: { flex: 1, color: colors.text, fontSize: 13, fontWeight: "600" },
  reminderAction: { color: colors.primary, fontWeight: "700", fontSize: 13 },
  reminderDismiss: { padding: 6, marginLeft: 4 },

  // Grid
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: CARD_GAP,
    marginBottom: 20,
  },
  card: {
    width: CARD_WIDTH,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    shadowColor: colors.primaryDeep,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  cardIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  cardTitle: { fontSize: 14, fontWeight: "700", color: colors.text, marginBottom: 4 },
  cardSubtitle: { fontSize: 12, color: colors.muted, marginBottom: 14, lineHeight: 16, flex: 1 },
  cardButton: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    marginTop: "auto",
  },
  cardButtonText: { color: colors.white, fontWeight: "700", fontSize: 12 },
});

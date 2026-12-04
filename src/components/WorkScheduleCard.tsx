import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { colors } from "../constants/colors";
import { shadows, surfaces } from "../constants/surfaces";
import { CalendarDay, LeaveRequest, Punch, Shift } from "../attendance/types";
import { istDate, workedMinutes } from "../attendance/rules";
import { webData } from "../web/globalStyles";
import { shiftMinutes } from "./PunchPanel";

interface WorkScheduleCardProps {
  /** The 7 "YYYY-MM-DD" dates of the week to show, Sunday first. */
  weekDates: string[];
  shift: Shift | null;
  punches: Punch[];
  calendarDays: CalendarDay[];
  /** Approved leave only. */
  leaves: LeaveRequest[];
  joinedOn?: string | null;
  loading: boolean;
}

function weekdayShort(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
}

function dayNumber(dateStr: string): string {
  return dateStr.split("-")[2];
}

function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.floor(minutes % 60);
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export default function WorkScheduleCard({ weekDates, shift, punches, calendarDays, leaves, joinedOn, loading }: WorkScheduleCardProps) {
  const today = istDate();
  const compact = useWindowDimensions().width < 640;
  const fullDay = shiftMinutes(shift) || 8 * 60;
  const punchByDate = new Map(punches.map((p) => [p.punchDate, p]));
  const calendarByDate = new Map(calendarDays.map((c) => [c.date, c]));

  return (
    <View style={styles.card}>
      <Text style={styles.title}>This week</Text>

      {loading ? (
        <Text style={styles.emptyText}>Loading...</Text>
      ) : (
        <View style={styles.row}>
          {weekDates.map((date) => {
            const isToday = date === today;
            const calendarDay = calendarByDate.get(date);
            const punch = punchByDate.get(date);
            const minutes = punch?.checkInAt
              ? workedMinutes(punch.checkInAt, punch.checkOutAt ?? (isToday ? new Date().toISOString() : null))
              : null;

            let statusLabel: string | null = null;
            let statusColor = colors.muted;
            if (calendarDay) {
              statusLabel = calendarDay.kind === "weekend" ? (compact ? "Off" : "Weekend") : "Holiday";
              statusColor = colors.muted;
            } else if (minutes !== null) {
              statusLabel = formatHours(minutes);
              statusColor = colors.text;
            } else if (leaves.some((l) => date >= l.fromDate && date <= l.toDate)) {
              statusLabel = "Leave";
            } else if (date < today && (!joinedOn || date >= joinedOn)) {
              statusLabel = "Absent";
              statusColor = colors.danger;
            }

            return (
              <View key={date} style={[styles.dayCol, isToday && styles.dayColToday]}>
                <Text style={[styles.weekday, isToday && styles.weekdayToday]}>{weekdayShort(date)}</Text>
                <Text style={[styles.dayNum, isToday && styles.dayNumToday]}>{dayNumber(date)}</Text>
                <View style={styles.track}>
                  {minutes !== null ? (
                    <View style={[styles.fill, { width: `${Math.min(100, (minutes / fullDay) * 100)}%` }]} {...webData({ grow: "" })} />
                  ) : null}
                </View>
                <Text style={[styles.status, compact && styles.statusCompact, { color: statusColor }]} numberOfLines={1}>
                  {statusLabel ?? " "}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...surfaces.raised, borderRadius: 16, overflow: "hidden" },
  title: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: colors.text, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  emptyText: { color: colors.muted, fontSize: 14, paddingHorizontal: 16, paddingBottom: 20 },
  row: { flexDirection: "row", paddingHorizontal: 8, paddingBottom: 10 },
  dayCol: { flex: 1, minWidth: 0, alignItems: "center", paddingVertical: 14, paddingHorizontal: 4 },
  dayColToday: { borderRadius: 12, boxShadow: shadows.pressed },
  weekday: { fontSize: 12, lineHeight: 16, color: colors.muted },
  weekdayToday: { color: colors.primary, fontWeight: "600" },
  dayNum: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: colors.text, fontVariant: ["tabular-nums"] },
  dayNumToday: { color: colors.primary },
  track: { alignSelf: "stretch", height: 4, marginHorizontal: 8, marginTop: 10, marginBottom: 6, borderRadius: 2, backgroundColor: colors.backgroundAlt, overflow: "hidden" },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.success },
  status: { fontSize: 12, lineHeight: 16, textAlign: "center", fontVariant: ["tabular-nums"] },
  statusCompact: { fontSize: 10 },
});

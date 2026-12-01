import { StyleSheet, Text, View } from "react-native";
import { colors } from "../constants/colors";
import { CalendarDay, Punch, Shift } from "../attendance/types";
import { istDate, workedMinutes } from "../attendance/rules";

interface WorkScheduleCardProps {
  /** The 7 "YYYY-MM-DD" dates of the week to show, Sunday first. */
  weekDates: string[];
  shift: Shift | null;
  punches: Punch[];
  calendarDays: CalendarDay[];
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
  const m = Math.round(minutes % 60);
  return `${h}:${String(m).padStart(2, "0")} Hrs`;
}

export default function WorkScheduleCard({ weekDates, shift, punches, calendarDays, loading }: WorkScheduleCardProps) {
  const today = istDate();
  const punchByDate = new Map(punches.map((p) => [p.punchDate, p]));
  const calendarByDate = new Map(calendarDays.map((c) => [c.date, c]));

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Work Schedule</Text>
      {shift && (
        <Text style={styles.shiftLine}>
          {shift.name} · {shift.startTime} - {shift.endTime}
        </Text>
      )}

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
              statusLabel = calendarDay.kind === "weekend" ? "Weekend" : "Holiday";
              statusColor = colors.status.in_progress;
            } else if (minutes !== null) {
              statusLabel = formatHours(minutes);
              statusColor = colors.status.complete;
            } else if (date < today) {
              statusLabel = "Absent";
              statusColor = colors.danger;
            }

            return (
              <View key={date} style={[styles.dayCol, isToday && styles.dayColToday]}>
                <Text style={[styles.weekday, isToday && styles.weekdayToday]}>{weekdayShort(date)}</Text>
                <Text style={[styles.dayNum, isToday && styles.dayNumToday]}>{dayNumber(date)}</Text>
                {statusLabel && (
                  <Text style={[styles.status, { color: statusColor }]} numberOfLines={1}>
                    {statusLabel}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    marginBottom: 20,
    shadowColor: colors.primaryDeep,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  title: { fontSize: 15, fontWeight: "700", color: colors.text, marginBottom: 4 },
  shiftLine: { fontSize: 12, color: colors.muted, marginBottom: 12 },
  emptyText: { color: colors.muted, fontSize: 13 },
  row: { flexDirection: "row", justifyContent: "space-between" },
  dayCol: { alignItems: "center", flex: 1, paddingVertical: 8, borderRadius: 12 },
  dayColToday: { backgroundColor: colors.backgroundAlt },
  weekday: { fontSize: 11, color: colors.muted, fontWeight: "600" },
  weekdayToday: { color: colors.primary },
  dayNum: { fontSize: 15, fontWeight: "700", color: colors.text, marginTop: 2 },
  dayNumToday: { color: colors.primary },
  status: { fontSize: 9, fontWeight: "700", marginTop: 4, textAlign: "center" },
});

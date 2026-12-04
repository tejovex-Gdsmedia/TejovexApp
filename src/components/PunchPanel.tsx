import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { colors } from "../constants/colors";
import { shadows } from "../constants/surfaces";
import { TodayAttendance } from "../attendance/hooks";
import { workedMinutes } from "../attendance/rules";
import { Shift } from "../attendance/types";
import { webData } from "../web/globalStyles";
import Facet from "./brand/Facet";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function formatClock(totalSeconds: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(totalSeconds / 3600))}:${pad(Math.floor((totalSeconds % 3600) / 60))}:${pad(totalSeconds % 60)}`;
}

export function shiftMinutes(shift: Shift | null): number {
  if (!shift) return 0;
  const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const length = toMinutes(shift.endTime) - toMinutes(shift.startTime);
  return length > 0 ? length : length + 24 * 60; // overnight shift
}

/** Re-renders every second, only while the screen is in front and the clock is running. */
function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(
    useCallback(() => {
      if (!running) return;
      setNow(Date.now());
      const id = setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(id);
    }, [running])
  );
  return now;
}

/** Today's clock and the one action that applies: check in or check out. */
export default function PunchPanel({ attendance }: { attendance: TodayAttendance }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { punch, shift, loading, error, isWorkingDay } = attendance;
  const checkInAt = punch?.checkInAt ?? null;
  const checkOutAt = punch?.checkOutAt ?? null;
  const running = !!checkInAt && !checkOutAt;
  const now = useNow(running);

  const total = shiftMinutes(shift);
  const minutes = checkInAt ? workedMinutes(checkInAt, checkOutAt ?? new Date(now).toISOString()) ?? 0 : 0;

  let eyebrow: string;
  let headline: string;
  let action: { label: string; onPress: () => void } | null = null;

  if (loading) {
    eyebrow = "Today";
    headline = "--:--:--";
  } else if (error) {
    eyebrow = "Today's attendance didn't load";
    headline = "Not available";
    action = { label: "View details", onPress: () => router.push("/(app)/attendance") };
  } else if (running && checkInAt) {
    eyebrow = `Checked in at ${formatTime(checkInAt)}`;
    headline = formatClock(Math.max(0, Math.floor((now - new Date(checkInAt).getTime()) / 1000)));
    action = { label: "Check out", onPress: () => router.push("/(app)/attendance/check-out") };
  } else if (checkOutAt) {
    eyebrow = `Checked out at ${formatTime(checkOutAt)}`;
    headline = `${Math.floor(minutes / 60)}h ${String(Math.floor(minutes % 60)).padStart(2, "0")}m`;
  } else if (!isWorkingDay) {
    eyebrow = attendance.calendarDay?.name ?? "Non-working day";
    headline = "Day off";
  } else {
    eyebrow = "Not checked in yet";
    headline = "00:00:00";
    action = { label: "Check in", onPress: () => router.push("/(app)/attendance/check-in") };
  }

  return (
    <View style={styles.panel} {...webData({ onDeep: "" })}>
      {width >= 560 ? <Facet /> : null}
      <View>
        <Text style={styles.eyebrow}>{eyebrow}</Text>
        <Text style={styles.headline}>{headline}</Text>
        {shift ? (
          <Text style={styles.eyebrow}>{shift.name} shift, {shift.startTime} to {shift.endTime}</Text>
        ) : null}
      </View>
      {checkInAt && total > 0 ? (
        <View style={styles.track} accessibilityLabel={`${Math.round(minutes)} of ${total} shift minutes worked`}>
          <View style={[styles.fill, { width: `${Math.min(100, (minutes / total) * 100)}%` }]} {...webData({ grow: "" })} />
        </View>
      ) : null}
      {action ? (
        <Pressable style={styles.button} onPress={action.onPress} accessibilityRole="button">
          <Text style={styles.buttonText}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    minHeight: 208,
    justifyContent: "space-between",
    gap: 16,
    padding: 24,
    borderRadius: 16,
    backgroundColor: colors.primaryDeep,
    boxShadow: shadows.onColor,
    overflow: "hidden",
  },
  eyebrow: { fontSize: 14, lineHeight: 20, color: colors.onDeepMuted },
  headline: {
    fontSize: 44,
    lineHeight: 52,
    fontWeight: "600",
    letterSpacing: -0.9,
    color: colors.white,
    fontVariant: ["tabular-nums"],
  },
  track: { height: 6, maxWidth: 360, borderRadius: 3, backgroundColor: "rgba(255, 255, 255, 0.22)", overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.sky },
  button: { alignSelf: "flex-start", minHeight: 40, justifyContent: "center", paddingHorizontal: 18, borderRadius: 10, backgroundColor: colors.white },
  buttonText: { fontSize: 13, fontWeight: "600", color: colors.primaryDeep },
});

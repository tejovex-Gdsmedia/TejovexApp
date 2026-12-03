import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../constants/colors";
import PunchPanel from "../../components/PunchPanel";
import { DayStatusBadge } from "./StatusBadge";
import { ErrorState, SetupNeededState } from "./StateViews";
import { TodayAttendance } from "../hooks";

export default function TodayTab({ attendance }: { attendance: TodayAttendance }) {
  const router = useRouter();

  if (attendance.loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (attendance.error) {
    const onRetry = () => attendance.refresh().catch(() => {});
    if (attendance.errorCode === "SETUP_OFFICE_MISSING" || attendance.errorCode === "SETUP_ATTENDANCE_MISSING") {
      return <SetupNeededState message={attendance.error} onRetry={onRetry} />;
    }
    return <ErrorState message={attendance.error} code={attendance.errorCode} onRetry={onRetry} />;
  }

  return (
    <View style={styles.stack}>
    <PunchPanel attendance={attendance} />
    <View style={styles.card}>
      <DayStatusBadge status={attendance.status} />

      <View style={styles.row}>
        <View style={styles.cell}>
          <Text style={styles.cellLabel}>Check in</Text>
          <Text style={styles.cellValue}>
            {attendance.punch?.checkInAt ? new Date(attendance.punch.checkInAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "—"}
          </Text>
        </View>
        <View style={styles.cell}>
          <Text style={styles.cellLabel}>Check out</Text>
          <Text style={styles.cellValue}>
            {attendance.punch?.checkOutAt ? new Date(attendance.punch.checkOutAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "—"}
          </Text>
        </View>
        <View style={styles.cell}>
          <Text style={styles.cellLabel}>Work mode</Text>
          <Text style={styles.cellValue}>{attendance.settings?.workMode === "wfh" ? "WFH" : "Office"}</Text>
        </View>
      </View>

      {attendance.status === "missing_checkout" && (
        <Text style={styles.reminder}>You checked in but never checked out — add a Regularize request if this was missed.</Text>
      )}

      {!attendance.isWorkingDay && (
        <Text style={styles.nonWorking}>Today is a holiday or weekend. No punch is required.</Text>
      )}

      <Pressable style={styles.enrollLink} onPress={() => router.push("/(app)/attendance/face-enroll")}>
        <Ionicons name="scan-outline" size={16} color={colors.primary} />
        <Text style={styles.enrollLinkText}>Enroll / update face for check-in</Text>
      </Pressable>
    </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 20 },
  center: { alignItems: "center", justifyContent: "center", padding: 40 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: "row", marginTop: 16, gap: 12 },
  cell: { flex: 1 },
  cellLabel: { fontSize: 12, color: colors.muted },
  cellValue: { fontSize: 15, color: colors.text, fontWeight: "600", marginTop: 4 },
  reminder: { color: colors.danger, fontSize: 13, marginTop: 14, lineHeight: 18 },
  nonWorking: { color: colors.muted, fontSize: 13, marginTop: 16 },
  enrollLink: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 16, alignSelf: "flex-start" },
  enrollLinkText: { color: colors.primary, fontSize: 13, fontWeight: "600" },
});

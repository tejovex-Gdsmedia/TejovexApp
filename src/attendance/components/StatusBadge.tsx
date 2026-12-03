import { StyleSheet, Text, View } from "react-native";
import { colors } from "../../constants/colors";
import { DAY_STATUS_LABELS, DayStatus } from "../rules";
import { RequestStatus } from "../types";

const DAY_STATUS_COLORS: Record<DayStatus, string> = {
  present: colors.success,
  late: colors.warning,
  half_day: colors.warning,
  absent: colors.danger,
  on_leave: colors.primary,
  holiday_weekend: colors.muted,
  missing_checkout: colors.danger,
};

export function DayStatusBadge({ status }: { status: DayStatus }) {
  return (
    <View style={[styles.badge, { backgroundColor: `${DAY_STATUS_COLORS[status]}1A` }]}>
      <Text style={[styles.text, { color: DAY_STATUS_COLORS[status] }]}>{DAY_STATUS_LABELS[status]}</Text>
    </View>
  );
}

const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  pending: "Pending",
  manager_approved: "Manager approved",
  approved: "Approved",
  rejected: "Rejected",
};

const REQUEST_STATUS_COLORS: Record<RequestStatus, string> = {
  pending: colors.warning,
  manager_approved: colors.primary,
  approved: colors.success,
  rejected: colors.danger,
};

export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  return (
    <View style={[styles.badge, { backgroundColor: `${REQUEST_STATUS_COLORS[status]}1A` }]}>
      <Text style={[styles.text, { color: REQUEST_STATUS_COLORS[status] }]}>{REQUEST_STATUS_LABELS[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  text: { fontSize: 12, fontWeight: "600" },
});

// Re-export colors for screens that need the plain palette (e.g. dashboard tiles).
export { DAY_STATUS_COLORS, REQUEST_STATUS_COLORS, colors };

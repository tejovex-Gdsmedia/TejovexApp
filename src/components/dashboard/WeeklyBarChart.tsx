import { View, Text, StyleSheet } from "react-native";
import { colors } from "../../constants/colors";
import { WeeklyBarPoint } from "../../data/dashboardMock";

interface WeeklyBarChartProps {
  data: WeeklyBarPoint[];
  height?: number;
}

/** Completed tasks per day. Days that haven't happened yet show no bar. */
export default function WeeklyBarChart({ data, height = 120 }: WeeklyBarChartProps) {
  const max = Math.max(1, ...data.map((p) => p.value ?? 0));
  return (
    <View style={styles.row}>
      {data.map((point, i) => (
        <View key={i} style={styles.col} accessibilityLabel={point.value === null ? undefined : `${point.label}: ${point.value} tasks`}>
          <View style={[styles.plot, { height: height + 20 }]}>
            {point.value === null ? null : (
              <>
                <Text style={styles.value}>{point.value}</Text>
                <View style={[styles.bar, { height: Math.max(2, (point.value / max) * height) }]} />
              </>
            )}
          </View>
          <Text style={styles.label}>{point.label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8 },
  col: { flex: 1, alignItems: "center" },
  plot: { alignSelf: "stretch", alignItems: "center", justifyContent: "flex-end", borderBottomWidth: 1, borderBottomColor: colors.border },
  bar: { width: "100%", maxWidth: 32, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: colors.primary },
  value: { fontSize: 12, lineHeight: 18, color: colors.text, fontVariant: ["tabular-nums"] },
  label: { fontSize: 12, lineHeight: 16, color: colors.muted, marginTop: 6 },
});

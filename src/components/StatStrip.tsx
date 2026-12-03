import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { colors } from "../constants/colors";
import { webData } from "../web/globalStyles";

export interface Stat {
  label: string;
  value: string | number;
  color?: string;
  onPress?: () => void;
}

/** Related totals in one card. Colour a value only when it needs attention. */
export default function StatStrip({ stats }: { stats: Stat[] }) {
  const { width } = useWindowDimensions();
  const compact = width < 640;
  return (
    <View style={styles.card}>
      {stats.map((stat) => (
        <Pressable
          key={stat.label}
          style={[styles.cell, compact && styles.cellCompact]}
          onPress={stat.onPress}
          disabled={!stat.onPress}
          accessibilityRole={stat.onPress ? "button" : undefined}
          accessibilityLabel={`${stat.label}: ${stat.value}`}
          {...(stat.onPress ? webData({ hover: "row" }) : {})}
        >
          <Text style={[styles.value, stat.color ? { color: stat.color } : null]}>{stat.value}</Text>
          <Text style={styles.label}>{stat.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    flexWrap: "wrap",
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  cell: { flexGrow: 1, flexBasis: 0, minWidth: 110, paddingHorizontal: 20, paddingVertical: 16 },
  cellCompact: { flexBasis: "45%", paddingVertical: 12 },
  value: { fontSize: 24, lineHeight: 32, fontWeight: "600", color: colors.text, fontVariant: ["tabular-nums"] },
  label: { fontSize: 13, lineHeight: 18, color: colors.muted },
});

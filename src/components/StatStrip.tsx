import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { colors } from "../constants/colors";
import { surfaces } from "../constants/surfaces";
import { webData } from "../web/globalStyles";

export interface Stat {
  label: string;
  value: string | number;
  color?: string;
  onPress?: () => void;
}

/** Related totals, one small card each. Colour a value only when it needs attention. */
export default function StatStrip({ stats }: { stats: Stat[] }) {
  const { width } = useWindowDimensions();
  const compact = width < 640;
  return (
    <View style={styles.row}>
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
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
  },
  cell: { ...surfaces.raised, borderRadius: 16, flexGrow: 1, flexBasis: 0, minWidth: 110, paddingHorizontal: 20, paddingVertical: 16 },
  cellCompact: { flexBasis: "40%", paddingVertical: 12 },
  value: { fontSize: 24, lineHeight: 32, fontWeight: "600", color: colors.text, fontVariant: ["tabular-nums"] },
  label: { fontSize: 13, lineHeight: 18, color: colors.muted },
});

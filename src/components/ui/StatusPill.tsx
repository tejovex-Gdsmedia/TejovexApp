import { StyleSheet, Text, View } from "react-native";
import { colors } from "../../constants/colors";

export type PillTone = "success" | "warning" | "danger" | "info" | "neutral";

const TONES: Record<PillTone, { backgroundColor: string; color: string }> = {
  success: { backgroundColor: colors.successTint, color: colors.success },
  warning: { backgroundColor: colors.warningTint, color: colors.warning },
  danger: { backgroundColor: colors.dangerTint, color: colors.danger },
  info: { backgroundColor: colors.primaryTint, color: colors.primary },
  neutral: { backgroundColor: colors.backgroundAlt, color: colors.muted },
};

export default function StatusPill({ label, tone = "neutral" }: { label: string; tone?: PillTone }) {
  const { backgroundColor, color } = TONES[tone];
  return (
    <View style={[styles.pill, { backgroundColor }]}>
      <Text style={[styles.text, { color }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  text: { fontSize: 12, lineHeight: 16, fontWeight: "600" },
});

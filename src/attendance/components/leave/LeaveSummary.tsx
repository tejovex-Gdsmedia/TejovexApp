import { StyleSheet, Text, View } from "react-native";
import { colors } from "../../../constants/colors";
import { surfaces } from "../../../constants/surfaces";
import StatStrip from "../../../components/StatStrip";
import { EmptyState } from "../StateViews";
import { LeavePerson } from "../../types";
import { dayCount, monthLabel, shortDate } from "./fields";

/** One person's days left, then each month. */
export default function LeaveSummary({ person }: { person: LeavePerson }) {
  if (!person.tracked) {
    return <EmptyState icon="calendar-outline" message="Leave isn't tracked for this account." />;
  }
  const latest = person.months[person.months.length - 1];
  if (!latest) {
    return <EmptyState icon="calendar-outline" message={`Leave is counted from ${monthLabel(person.starts)}, or from the joining date if that's later.`} />;
  }

  return (
    <View style={styles.wrap}>
      <StatStrip
        stats={[
          ...latest.types.map((t) => ({ label: `${t.name} left`, value: Math.round(t.left * 100) / 100 })),
          {
            label: "Unpaid this month",
            value: Math.round(latest.unpaid * 100) / 100,
            color: latest.unpaid > 0 ? colors.danger : undefined,
          },
        ]}
      />
      <View style={styles.card}>
        {[...person.months].reverse().map((m, i) => (
          <View key={m.month} style={[styles.month, i > 0 && styles.divider]}>
            <View style={styles.header}>
              <Text style={styles.title}>{monthLabel(m.month)}{m.closed ? " (closed)" : ""}</Text>
              {m.unpaid > 0 ? <Text style={styles.unpaid}>{dayCount(m.unpaid)} unpaid</Text> : null}
            </View>
            {m.types.map((t) => (
              <Text key={t.id} style={styles.line}>
                {t.name}: {dayCount(t.available)} available, {dayCount(t.used)} off, {dayCount(t.left)} left
              </Text>
            ))}
            {m.missed.length > 0 ? (
              <Text style={styles.line}>
                Missed: {m.missed.map((d) => `${shortDate(d.date)}${d.days < 1 ? " (half day)" : ""}`).join(", ")}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  card: { ...surfaces.raised, borderRadius: 16, paddingHorizontal: 16 },
  month: { paddingVertical: 14, gap: 2 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  header: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  title: { flexShrink: 1, fontSize: 14, lineHeight: 20, fontWeight: "600", color: colors.text },
  unpaid: { fontSize: 13, lineHeight: 20, fontWeight: "600", color: colors.danger },
  line: { fontSize: 13, lineHeight: 20, color: colors.muted },
});

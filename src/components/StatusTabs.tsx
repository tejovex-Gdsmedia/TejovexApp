import { ScrollView, Pressable, Text, StyleSheet } from "react-native";
import { colors } from "../constants/colors";

export type TaskTabKey = "overdue" | "pending" | "in_progress" | "complete";

interface StatusTabsProps<K extends string> {
  tabs: { key: K; label: string; count?: number }[];
  active: K;
  onChange: (key: K) => void;
}

export default function StatusTabs<K extends string = TaskTabKey>({ tabs, active, onChange }: StatusTabsProps<K>) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.container}
      contentContainerStyle={styles.content}
      role="tablist"
    >
      {tabs.map((tab) => {
        const selected = tab.key === active;
        return (
          <Pressable
            key={tab.key}
            style={[styles.tab, selected && styles.tabActive]}
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={tab.count === undefined ? tab.label : `${tab.label}, ${tab.count} tasks`}
          >
            <Text style={[styles.label, selected && styles.labelActive]}>
              {tab.label}
              {tab.count === undefined ? "" : ` ${tab.count}`}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: colors.border, marginBottom: 16 },
  content: { gap: 20 },
  tab: { height: 42, justifyContent: "center", borderBottomWidth: 2, borderBottomColor: "transparent" },
  tabActive: { borderBottomColor: colors.primary },
  label: { fontSize: 13, fontWeight: "600", color: colors.muted, fontVariant: ["tabular-nums"] },
  labelActive: { color: colors.primary },
});

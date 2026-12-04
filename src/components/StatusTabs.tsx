import { ScrollView, Pressable, Text, StyleSheet, View } from "react-native";
import { colors } from "../constants/colors";
import { surfaces } from "../constants/surfaces";

export type TaskTabKey = "overdue" | "pending" | "in_progress" | "complete";

interface StatusTabsProps<K extends string> {
  tabs: { key: K; label: string; count?: number }[];
  active: K;
  onChange: (key: K) => void;
}

export default function StatusTabs<K extends string = TaskTabKey>({ tabs, active, onChange }: StatusTabsProps<K>) {
  return (
    <View style={styles.wrap}>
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 20 },
  container: { flexGrow: 0, alignSelf: "flex-start", maxWidth: "100%", borderRadius: 14, ...surfaces.pressed },
  content: { gap: 6, padding: 6 },
  tab: { height: 36, justifyContent: "center", paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: "transparent" },
  tabActive: { ...surfaces.raisedSmall },
  label: { fontSize: 13, fontWeight: "600", color: colors.muted, fontVariant: ["tabular-nums"] },
  labelActive: { color: colors.primary },
});

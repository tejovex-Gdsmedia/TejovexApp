import { ReactElement } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { colors } from "../constants/colors";
import { isWeb } from "../constants/layout";
import { Status, Task } from "../types/task";
import TaskCard from "./TaskCard";

interface TaskListProps {
  tasks: Task[];
  /** Filters and tabs, scrolled together with the list. */
  header: ReactElement;
  emptyText: string;
  loading: boolean;
  onRefresh: () => void;
  onSetStatus: (id: string, status: Status) => void;
  canChangeStatus: (task: Task) => boolean;
  showAssignee?: boolean;
}

export default function TaskList({
  tasks,
  header,
  emptyText,
  loading,
  onRefresh,
  onSetStatus,
  canChangeStatus,
  showAssignee,
}: TaskListProps) {
  const router = useRouter();
  return (
    <FlatList
      data={tasks}
      keyExtractor={(t) => t.id}
      contentContainerStyle={styles.content}
      // Browsers have no pull-to-refresh gesture.
      {...(isWeb ? {} : { refreshing: loading, onRefresh })}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <View style={[styles.item, styles.first, styles.last, styles.empty]}>
          <Text style={styles.emptyText}>{loading ? "Loading tasks…" : emptyText}</Text>
        </View>
      }
      renderItem={({ item, index }) => (
        <View style={[styles.item, index === 0 && styles.first, index === tasks.length - 1 && styles.last]}>
          <TaskCard
            task={item}
            showAssignee={showAssignee}
            canChangeStatus={canChangeStatus(item)}
            onPress={() => router.push(`/task/${item.id}`)}
            onSetStatus={(status) => onSetStatus(item.id, status)}
          />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: isWeb ? 24 : 16, paddingBottom: isWeb ? 88 : 140 },
  item: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    overflow: "hidden",
  },
  first: { borderTopWidth: 1, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  last: { borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  empty: { paddingVertical: 48, paddingHorizontal: 24 },
  emptyText: { textAlign: "center", fontSize: 14, lineHeight: 20, color: colors.muted },
});

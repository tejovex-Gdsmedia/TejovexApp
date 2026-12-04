import { ReactElement } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { colors } from "../constants/colors";
import { surfaces } from "../constants/surfaces";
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
        <View style={[styles.item, styles.empty]}>
          <Text style={styles.emptyText}>{loading ? "Loading tasks…" : emptyText}</Text>
        </View>
      }
      renderItem={({ item }) => (
        <View style={styles.item}>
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
    ...surfaces.raised,
    borderRadius: 16,
    marginBottom: 14,
    overflow: "hidden",
  },
  empty: { paddingVertical: 48, paddingHorizontal: 24 },
  emptyText: { textAlign: "center", fontSize: 14, lineHeight: 20, color: colors.muted },
});

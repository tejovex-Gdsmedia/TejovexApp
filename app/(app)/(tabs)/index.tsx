import { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useAuth } from "../../../src/context/AuthContext";
import { useTaskStore } from "../../../src/store/taskStore";
import StatStrip from "../../../src/components/StatStrip";
import TaskCard from "../../../src/components/TaskCard";
import { colors } from "../../../src/constants/colors";
import { computeStats, statsByAssignee } from "../../../src/utils/stats";
import Screen from "../../../src/components/layout/Screen";
import { pageRefresh } from "../../../src/components/ui/pageRefresh";

export default function DashboardScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const isManager = profile?.role === "manager";
  const tasks = useTaskStore((s) => s.tasks);
  const profiles = useTaskStore((s) => s.profiles);
  const fetchTasks = useTaskStore((s) => s.fetchTasks);
  const fetchProfiles = useTaskStore((s) => s.fetchProfiles);
  const setStatus = useTaskStore((s) => s.setStatus);

  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetchTasks();
    if (isManager) fetchProfiles();
  }, [fetchTasks, fetchProfiles, isManager]);

  useFocusEffect(
    useCallback(() => {
      fetchTasks();
      if (isManager) fetchProfiles();
    }, [fetchTasks, fetchProfiles, isManager])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchTasks();
    if (isManager) await fetchProfiles();
    setRefreshing(false);
  };

  const myTasks = useMemo(
    () =>
      isManager
        ? tasks
        : tasks.filter(
            (t) =>
              t.assigneeId === profile?.id || t.subscribers.some((s) => s.id === profile?.id)
          ),
    [tasks, isManager, profile?.id]
  );

  const stats = useMemo(() => computeStats(myTasks), [myTasks]);
  const employees = useMemo(() => profiles.filter((p) => p.role === "employee"), [profiles]);
  const employeeStats = useMemo(
    () => statsByAssignee(tasks, employees),
    [tasks, employees]
  );

  const urgentTasks = useMemo(() => {
    if (isManager) return [];
    return myTasks
      .filter((t) => t.status !== "complete" && t.assigneeId === profile?.id)
      .sort((a, b) => {
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate.localeCompare(b.dueDate);
      })
      .slice(0, 5);
  }, [myTasks, isManager, profile?.id]);

  return (
    <Screen watermark>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={pageRefresh(refreshing, onRefresh)}
      >
      <Text style={styles.heading}>{isManager ? "Team overview" : "My overview"}</Text>

      <StatStrip
        stats={[
          { label: "Total", value: stats.total },
          { label: "Overdue", value: stats.overdue, color: stats.overdue > 0 ? colors.danger : undefined },
          { label: "Due today", value: stats.dueToday },
          { label: "Complete", value: stats.complete },
          { label: "Completion", value: `${stats.completionRate}%` },
        ]}
      />

      {isManager ? (
        <>
          <Text style={styles.sectionTitle}>Team</Text>
          {employeeStats.length === 0 ? (
            <Text style={styles.empty}>No employees yet</Text>
          ) : (
            employeeStats.map(({ profile: p, open, overdue }) => (
              <Pressable
                key={p.id}
                style={styles.employeeRow}
                onPress={() => router.push({ pathname: "/my-tasks", params: { assignee: p.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${p.fullName}, ${open} open tasks, ${overdue} overdue`}
              >
                <Text style={styles.employeeName}>{p.fullName}</Text>
                <Text style={styles.employeeCounts}>
                  {open} open {overdue > 0 ? `• ${overdue} overdue` : ""}
                </Text>
              </Pressable>
            ))
          )}
        </>
      ) : (
        <>
          <Text style={styles.sectionTitle}>Most urgent</Text>
          {urgentTasks.length === 0 ? (
            <Text style={styles.empty}>Nothing urgent right now</Text>
          ) : (
            <View style={styles.taskCard}>
              {urgentTasks.map((task, i) => (
                <View key={task.id} style={i > 0 && styles.taskDivider}>
                  <TaskCard
                    task={task}
                    canChangeStatus={task.assigneeId === profile?.id}
                    onPress={() => router.push(`/task/${task.id}`)}
                    onSetStatus={(status) => setStatus(task.id, status)}
                  />
                </View>
              ))}
            </View>
          )}
        </>
      )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "transparent" },
  content: { padding: 20, paddingBottom: 120 },
  heading: { fontSize: 22, fontWeight: "600", color: colors.text, marginBottom: 16 },
  sectionTitle: { fontSize: 16, fontWeight: "600", color: colors.text, marginTop: 24, marginBottom: 10 },
  empty: { color: colors.muted, fontSize: 14 },
  taskCard: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  taskDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  employeeRow: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    minHeight: 44,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  employeeName: { fontSize: 15, fontWeight: "600", color: colors.text },
  employeeCounts: { fontSize: 13, color: colors.muted, marginTop: 2 },
});

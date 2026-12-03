import { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, ScrollView, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useAuth } from "../../../src/context/AuthContext";
import { useTaskStore } from "../../../src/store/taskStore";
import { colors } from "../../../src/constants/colors";
import { isWeb } from "../../../src/constants/layout";
import { webData } from "../../../src/web/globalStyles";
import { computeStats, statsByAssignee } from "../../../src/utils/stats";
import Screen from "../../../src/components/layout/Screen";
import { pageRefresh } from "../../../src/components/ui/pageRefresh";
import StatStrip from "../../../src/components/StatStrip";
import WeeklyBarChart from "../../../src/components/dashboard/WeeklyBarChart";
import TeamMemberRow, { MemberStatus } from "../../../src/components/dashboard/TeamMemberRow";
import AddEmployeeModal, { NewEmployee } from "../../../src/components/dashboard/AddEmployeeModal";
import { WeeklyBarPoint } from "../../../src/data/dashboardMock";
import { Task } from "../../../src/types/task";

const WEEK_LABELS = ["M", "T", "W", "T", "F", "S", "S"];

function buildWeeklyChart(tasks: Task[]): WeeklyBarPoint[] {
  const now = new Date();
  const dayOfWeek = now.getDay();
  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - ((dayOfWeek + 6) % 7));
  startOfWeek.setHours(0, 0, 0, 0);

  return WEEK_LABELS.map((label, i) => {
    const dayStart = new Date(startOfWeek);
    dayStart.setDate(startOfWeek.getDate() + i);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayStart.getDate() + 1);
    if (dayStart > now) return { label, value: null };
    const count = tasks.filter((t) => {
      if (t.status !== "complete") return false;
      const updated = new Date(t.updatedAt);
      return updated >= dayStart && updated < dayEnd;
    }).length;
    return { label, value: count };
  });
}

export default function TeamScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const wide = useWindowDimensions().width >= 800;
  const tasks = useTaskStore((s) => s.tasks);
  const profiles = useTaskStore((s) => s.profiles);
  const fetchTasks = useTaskStore((s) => s.fetchTasks);
  const fetchProfiles = useTaskStore((s) => s.fetchProfiles);
  const [modalVisible, setModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetchTasks();
    fetchProfiles();
  }, [fetchTasks, fetchProfiles]);

  useFocusEffect(
    useCallback(() => {
      fetchTasks();
      fetchProfiles();
    }, [fetchTasks, fetchProfiles])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchTasks(), fetchProfiles()]);
    setRefreshing(false);
  }, [fetchTasks, fetchProfiles]);

  const employees = useMemo(() => profiles.filter((p) => p.role === "employee"), [profiles]);
  const employeeStats = useMemo(() => statsByAssignee(tasks, employees), [tasks, employees]);
  const stats = useMemo(() => computeStats(tasks), [tasks]);

  const weeklyChart = useMemo(() => buildWeeklyChart(tasks), [tasks]);

  const tasksDueToday = useMemo(() => {
    const now = new Date();
    return tasks.filter((t) => {
      if (t.status === "complete" || !t.dueDate) return false;
      const due = new Date(t.dueDate);
      return (
        due.getFullYear() === now.getFullYear() &&
        due.getMonth() === now.getMonth() &&
        due.getDate() === now.getDate()
      );
    });
  }, [tasks]);

  if (profile && profile.role !== "manager") {
    return <Redirect href="/(app)/home" />;
  }

  const memberRows = employeeStats.map(({ profile: p, open, overdue }) => {
    const activeTask = tasks.find((t) => t.assigneeId === p.id && t.status !== "complete");
    const status: MemberStatus = overdue > 0 ? "pending" : open > 0 ? "in_progress" : "complete";
    return {
      id: p.id,
      name: p.fullName,
      avatarUrl: p.avatarUrl,
      subtitle: activeTask ? `Working on ${activeTask.title}` : "No active tasks",
      status,
    };
  });

  return (
    <Screen watermark>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={pageRefresh(refreshing, onRefresh)}
      >
        <View style={styles.headerRow}>
          <Text style={styles.subheading}>
            {employees.length} {employees.length === 1 ? "person" : "people"}, {stats.completionRate}% of tasks complete
          </Text>
          <Pressable
            style={styles.addBtn}
            onPress={() => setModalVisible(true)}
            accessibilityRole="button"
            {...webData({ hover: "primary" })}
          >
            <Text style={styles.addBtnText}>Add employee</Text>
          </Pressable>
        </View>

        <StatStrip
          stats={[
            { label: "All tasks", value: stats.total, onPress: () => router.push("/my-tasks") },
            { label: "In progress", value: stats.inProgress, onPress: () => router.push({ pathname: "/my-tasks", params: { status: "in_progress" } }) },
            { label: "Overdue", value: stats.overdue, color: stats.overdue > 0 ? colors.danger : undefined, onPress: () => router.push({ pathname: "/my-tasks", params: { status: "overdue" } }) },
            { label: "Complete", value: stats.complete, onPress: () => router.push({ pathname: "/my-tasks", params: { status: "complete" } }) },
          ]}
        />

        <View style={[styles.row, !wide && styles.rowStacked]}>
          <View style={[styles.card, wide && styles.flexCard]}>
            <Text style={styles.cardTitle}>Completed this week</Text>
            <WeeklyBarChart data={weeklyChart} />
          </View>
          <View style={[styles.card, wide && styles.flexCard]}>
            <Text style={styles.cardTitle}>Due today</Text>
            {tasksDueToday.length === 0 ? (
              <Text style={styles.empty}>Nothing due today.</Text>
            ) : (
              <>
                {tasksDueToday.slice(0, 4).map((t) => (
                  <Pressable key={t.id} style={styles.dueRow} onPress={() => router.push(`/task/${t.id}`)} accessibilityRole="button">
                    <Text style={styles.dueTitle} numberOfLines={1}>{t.title}</Text>
                    <Text style={styles.dueMeta}>{t.assigneeName ?? "Unassigned"}</Text>
                  </Pressable>
                ))}
                {tasksDueToday.length > 4 && <Text style={styles.dueMeta}>{tasksDueToday.length - 4} more</Text>}
              </>
            )}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Who is working on what</Text>
          {memberRows.length === 0 ? (
            <Text style={styles.empty}>No employees yet — add one to get started.</Text>
          ) : (
            memberRows.map((row) => (
              <TeamMemberRow key={row.id} name={row.name} subtitle={row.subtitle} status={row.status} avatarUrl={row.avatarUrl} />
            ))
          )}
        </View>
      </ScrollView>

      <AddEmployeeModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        onCreated={() => { fetchProfiles(); }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: isWeb ? 24 : 16, paddingBottom: isWeb ? 48 : 140, gap: 20 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  subheading: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.muted },
  addBtn: { minHeight: 40, justifyContent: "center", paddingHorizontal: 16, borderRadius: 8, backgroundColor: colors.primary },
  addBtnText: { color: colors.white, fontWeight: "600", fontSize: 13 },
  card: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 20 },
  cardTitle: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: colors.text, marginBottom: 12 },
  row: { flexDirection: "row", gap: 20 },
  rowStacked: { flexDirection: "column" },
  flexCard: { flex: 1, minWidth: 0 },
  dueRow: { paddingVertical: 8 },
  dueTitle: { fontSize: 14, lineHeight: 20, fontWeight: "500", color: colors.text },
  dueMeta: { fontSize: 12, lineHeight: 16, color: colors.muted },
  empty: { color: colors.muted, fontSize: 14, lineHeight: 20 },
});

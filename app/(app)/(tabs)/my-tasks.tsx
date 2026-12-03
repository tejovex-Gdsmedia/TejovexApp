import { useEffect, useMemo, useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../../src/context/AuthContext";
import { useTaskStore } from "../../../src/store/taskStore";
import { colors } from "../../../src/constants/colors";
import { isWeb, useIsDesktopWeb } from "../../../src/constants/layout";
import { Task, dueState } from "../../../src/types/task";
import { webData } from "../../../src/web/globalStyles";
import StatusTabs, { TaskTabKey } from "../../../src/components/StatusTabs";
import TaskList from "../../../src/components/TaskList";
import FilterSelect from "../../../src/components/ui/FilterSelect";
import Screen from "../../../src/components/layout/Screen";

type DateRange = "today" | "week" | "month" | "all";

const dateRangeLabel: Record<DateRange, string> = {
  today: "Today",
  week: "This week",
  month: "This month",
  all: "Any date",
};

function isInRange(task: Task, range: DateRange, now: Date): boolean {
  if (range === "all" || !task.dueDate) return true;
  const due = new Date(task.dueDate);

  if (range === "today") {
    return (
      due.getFullYear() === now.getFullYear() &&
      due.getMonth() === now.getMonth() &&
      due.getDate() === now.getDate()
    );
  }
  if (range === "week") {
    const start = new Date(now);
    start.setDate(now.getDate() - now.getDay());
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    return due >= start && due < end;
  }
  // month
  return due.getFullYear() === now.getFullYear() && due.getMonth() === now.getMonth();
}

export default function MyTasksScreen() {
  const router = useRouter();
  const isDesktop = useIsDesktopWeb();
  const { assignee, status } = useLocalSearchParams<{ assignee?: string; status?: string }>();
  const { profile } = useAuth();
  const isManager = profile?.role === "manager";
  const tasks = useTaskStore((s) => s.tasks);
  const profiles = useTaskStore((s) => s.profiles);
  const loading = useTaskStore((s) => s.loading);
  const fetchTasks = useTaskStore((s) => s.fetchTasks);
  const fetchProfiles = useTaskStore((s) => s.fetchProfiles);
  const setStatus = useTaskStore((s) => s.setStatus);

  const [search, setSearch] = useState("");
  const [dateRange, setDateRange] = useState<DateRange>("month");
  const [priorityFilter, setPriorityFilter] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [assigneeOverride, setAssigneeOverride] = useState<string | null | undefined>(
    undefined
  );
  const assigneeFilter = assigneeOverride !== undefined ? assigneeOverride : assignee ?? null;
  const [activeTabOverride, setActiveTabOverride] = useState<TaskTabKey | undefined>(undefined);
  const activeTab = activeTabOverride ?? (status as TaskTabKey) ?? "pending";

  useEffect(() => {
    fetchTasks();
    if (isManager) fetchProfiles();
  }, [fetchTasks, fetchProfiles, isManager]);

  const myTasks = useMemo(() => {
    if (isManager) return tasks;
    return tasks.filter(
      (t) =>
        t.assigneeId === profile?.id || t.subscribers.some((s) => s.id === profile?.id)
    );
  }, [tasks, isManager, profile?.id]);

  const categories = useMemo(
    () => Array.from(new Set(myTasks.map((t) => t.category).filter(Boolean))),
    [myTasks]
  );
  const employees = useMemo(() => profiles.filter((p) => p.role === "employee"), [profiles]);

  const filtered = useMemo(() => {
    const now = new Date();
    const q = search.trim().toLowerCase();

    return myTasks.filter((t) => {
      if (!isInRange(t, dateRange, now)) return false;
      if (priorityFilter && t.priority !== priorityFilter) return false;
      if (categoryFilter && t.category !== categoryFilter) return false;
      if (assigneeFilter && t.assigneeId !== assigneeFilter) return false;
      if (q) {
        const haystack = `${t.title} ${t.description} T-${t.taskNumber}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [myTasks, dateRange, priorityFilter, categoryFilter, assigneeFilter, search]);

  const counts = useMemo(
    () => ({
      overdue: filtered.filter((t) => dueState(t) === "overdue").length,
      pending: filtered.filter((t) => t.status === "pending").length,
      in_progress: filtered.filter((t) => t.status === "in_progress").length,
      complete: filtered.filter((t) => t.status === "complete").length,
    }),
    [filtered]
  );

  const tabbed = useMemo(() => {
    if (activeTab === "overdue") return filtered.filter((t) => dueState(t) === "overdue");
    return filtered.filter((t) => t.status === activeTab);
  }, [filtered, activeTab]);

  const header = (
    <View>
      <View style={styles.toolbar}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={colors.muted} />
          <TextInput
            style={styles.search}
            value={search}
            onChangeText={setSearch}
            placeholder="Search tasks"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Search tasks by title, description or number"
          />
        </View>
        <FilterSelect
          label="Due date"
          value={dateRange}
          options={(["today", "week", "month", "all"] as DateRange[]).map((r) => ({ value: r, label: dateRangeLabel[r] }))}
          onChange={setDateRange}
          active={dateRange !== "all"}
        />
        <FilterSelect
          label="Priority"
          value={priorityFilter}
          options={[
            { value: null, label: "All priorities" },
            { value: "low", label: "Low", dotColor: colors.priority.low },
            { value: "medium", label: "Medium", dotColor: colors.priority.medium },
            { value: "high", label: "High", dotColor: colors.priority.high },
          ]}
          onChange={setPriorityFilter}
        />
        <FilterSelect
          label="Department"
          value={categoryFilter}
          options={[{ value: null, label: "All departments" }, ...categories.map((c) => ({ value: c, label: c }))]}
          onChange={setCategoryFilter}
        />
        {isManager ? (
          <FilterSelect
            label="Employee"
            value={assigneeFilter}
            options={[{ value: null, label: "All employees" }, ...employees.map((e) => ({ value: e.id, label: e.fullName }))]}
            onChange={setAssigneeOverride}
          />
        ) : null}
        {isManager && isDesktop ? (
          <Pressable
            style={styles.newTask}
            onPress={() => router.push("/task/new")}
            accessibilityRole="button"
            {...webData({ hover: "primary" })}
          >
            <Ionicons name="add" size={18} color={colors.white} />
            <Text style={styles.newTaskText}>New task</Text>
          </Pressable>
        ) : null}
      </View>

      <StatusTabs
        tabs={[
          { key: "overdue", label: "Overdue", count: counts.overdue },
          { key: "pending", label: "Pending", count: counts.pending },
          { key: "in_progress", label: "In progress", count: counts.in_progress },
          { key: "complete", label: "Complete", count: counts.complete },
        ]}
        active={activeTab}
        onChange={setActiveTabOverride}
      />
    </View>
  );

  return (
    <Screen watermark>
      <TaskList
        tasks={tabbed}
        header={header}
        emptyText={
          isManager
            ? "No tasks match. Change the filters or create a new task."
            : "No tasks here. New tasks assigned to you will show up in Pending."
        }
        loading={loading}
        onRefresh={fetchTasks}
        onSetStatus={setStatus}
        showAssignee={isManager}
        canChangeStatus={(t) => isManager || t.assigneeId === profile?.id}
      />

      {isManager && !isDesktop ? (
        <Pressable
          style={styles.fab}
          onPress={() => router.push("/task/new")}
          accessibilityRole="button"
          accessibilityLabel="Create a new task"
        >
          <Ionicons name="add" size={28} color={colors.white} />
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 12 },
  searchBox: {
    flexGrow: 1,
    flexBasis: 220,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  search: { flex: 1, minWidth: 0, height: 36, padding: 0, fontSize: 14, color: colors.text },
  newTask: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 38,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  newTaskText: { fontSize: 13, fontWeight: "600", color: colors.white },
  fab: {
    position: "absolute",
    right: 20,
    bottom: isWeb ? 20 : 100,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primaryDeep,
    shadowOpacity: 0.16,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: 12 },
    elevation: 4,
  },
});

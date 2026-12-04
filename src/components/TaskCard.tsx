import { View, Text, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Task, Status, dueState } from "../types/task";
import { colors } from "../constants/colors";
import { surfaces } from "../constants/surfaces";
import { webData } from "../web/globalStyles";
import Avatar from "./ui/Avatar";
import StatusPill, { PillTone } from "./ui/StatusPill";

const STATUS: Record<Status, { label: string; tone: PillTone }> = {
  pending: { label: "Pending", tone: "neutral" },
  in_progress: { label: "In progress", tone: "warning" },
  complete: { label: "Complete", tone: "success" },
};

const DAY_MS = 86400000;

function dueLabel(task: Task): string {
  if (!task.dueDate) return "No due date";
  const due = new Date(task.dueDate);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(due) - startOf(new Date())) / DAY_MS);

  if (dueState(task) === "overdue") {
    return days === 0 ? "Overdue since today" : `Overdue by ${-days} day${days === -1 ? "" : "s"}`;
  }
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due ${due.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
}

interface TaskCardProps {
  task: Task;
  onPress: () => void;
  onSetStatus?: (status: Status) => void;
  canChangeStatus?: boolean;
  showAssignee?: boolean;
}

/** One task on one line: the circle completes it, the rest of the row opens it. */
export default function TaskCard({
  task,
  onPress,
  onSetStatus,
  canChangeStatus = false,
  showAssignee = false,
}: TaskCardProps) {
  const { width } = useWindowDimensions();
  const compact = width < 720;
  const overdue = dueState(task) === "overdue";
  const done = task.status === "complete";
  const canComplete = canChangeStatus && !!onSetStatus && !done;
  const checklistDone = task.checklist.filter((c) => c.isDone).length;
  const status = STATUS[task.status];

  return (
    <View style={styles.row} {...webData({ hover: "row" })}>
      <Pressable
        style={[styles.check, done && styles.checkDone, !canComplete && !done && styles.checkDisabled]}
        onPress={() => onSetStatus?.("complete")}
        disabled={!canComplete}
        accessibilityRole="button"
        accessibilityLabel={done ? `T-${task.taskNumber} is complete` : `Mark T-${task.taskNumber} as complete`}
        hitSlop={12}
        {...(canComplete ? webData({ hover: "check" }) : {})}
      >
        {done ? <Ionicons name="checkmark" size={14} color={colors.white} /> : null}
      </Pressable>

      <Pressable
        style={styles.main}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Open task T-${task.taskNumber}, ${task.title}`}
        {...webData({ hover: "none" })}
      >
        <View style={styles.text}>
          <Text style={[styles.title, done && styles.titleDone]} numberOfLines={compact ? 2 : 1}>{task.title}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            T-{task.taskNumber} · <Text style={overdue && styles.overdue}>{dueLabel(task)}</Text>
            {task.checklist.length > 0 ? ` · ${checklistDone}/${task.checklist.length} steps` : ""}
            {compact && showAssignee && task.assigneeName ? ` · ${task.assigneeName}` : ""}
          </Text>
        </View>
        {task.priority === "high" && !done && !compact ? <StatusPill label="High priority" tone="danger" /> : null}
      </Pressable>

      {canChangeStatus && onSetStatus && task.status === "pending" ? (
        <Pressable
          style={styles.start}
          onPress={() => onSetStatus("in_progress")}
          accessibilityRole="button"
          accessibilityLabel={`Mark T-${task.taskNumber} as in progress`}
          hitSlop={8}
        >
          <Text style={styles.startText}>Start</Text>
        </Pressable>
      ) : null}
      {compact && task.status === "pending" ? null : <StatusPill label={status.label} tone={status.tone} />}
      {showAssignee && !compact && task.assigneeName ? (
        <View accessibilityLabel={`Assigned to ${task.assigneeName}`} style={styles.assignee}>
          <Avatar name={task.assigneeName} size={28} />
          <Text style={styles.assigneeName} numberOfLines={1}>{task.assigneeName}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.card,
  },
  check: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  checkDone: { backgroundColor: colors.success, borderColor: colors.success },
  checkDisabled: { borderColor: colors.border },
  main: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: 14, lineHeight: 20, fontWeight: "500", color: colors.text },
  titleDone: { color: colors.muted },
  sub: { fontSize: 12, lineHeight: 16, color: colors.muted, marginTop: 2 },
  overdue: { color: colors.danger, fontWeight: "600" },
  start: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, ...surfaces.raisedSmall },
  startText: { fontSize: 12, lineHeight: 16, fontWeight: "600", color: colors.text },
  assignee: { width: 148, flexDirection: "row", alignItems: "center", gap: 8 },
  assigneeName: { flex: 1, fontSize: 13, color: colors.muted },
});

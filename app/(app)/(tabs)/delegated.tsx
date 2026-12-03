import { useEffect, useMemo, useState } from "react";
import { Redirect } from "expo-router";
import { useAuth } from "../../../src/context/AuthContext";
import { useTaskStore } from "../../../src/store/taskStore";
import TaskList from "../../../src/components/TaskList";
import StatusTabs, { TaskTabKey } from "../../../src/components/StatusTabs";
import { dueState } from "../../../src/types/task";
import Screen from "../../../src/components/layout/Screen";

export default function DelegatedScreen() {
  const { profile } = useAuth();
  const tasks = useTaskStore((s) => s.tasks);
  const loading = useTaskStore((s) => s.loading);
  const fetchTasks = useTaskStore((s) => s.fetchTasks);
  const setStatus = useTaskStore((s) => s.setStatus);
  const [activeTab, setActiveTab] = useState<TaskTabKey>("pending");

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const delegated = useMemo(
    () => tasks.filter((t) => t.createdBy === profile?.id),
    [tasks, profile?.id]
  );

  const counts = useMemo(
    () => ({
      overdue: delegated.filter((t) => dueState(t) === "overdue").length,
      pending: delegated.filter((t) => t.status === "pending").length,
      in_progress: delegated.filter((t) => t.status === "in_progress").length,
      complete: delegated.filter((t) => t.status === "complete").length,
    }),
    [delegated]
  );

  const tabbed = useMemo(() => {
    if (activeTab === "overdue") return delegated.filter((t) => dueState(t) === "overdue");
    return delegated.filter((t) => t.status === activeTab);
  }, [delegated, activeTab]);

  if (profile && profile.role !== "manager") {
    return <Redirect href="/my-tasks" />;
  }

  return (
    <Screen watermark>
      <TaskList
        tasks={tabbed}
        header={
          <StatusTabs
            tabs={[
              { key: "overdue", label: "Overdue", count: counts.overdue },
              { key: "pending", label: "Pending", count: counts.pending },
              { key: "in_progress", label: "In progress", count: counts.in_progress },
              { key: "complete", label: "Complete", count: counts.complete },
            ]}
            active={activeTab}
            onChange={setActiveTab}
          />
        }
        emptyText="Nothing here. Tasks you create for others will show up in this list."
        loading={loading}
        onRefresh={fetchTasks}
        onSetStatus={setStatus}
        showAssignee
        canChangeStatus={() => true}
      />
    </Screen>
  );
}

import { useCallback, useEffect, useState } from "react";
import { isWeb } from "../../../../src/constants/layout";
import StatusTabs from "../../../../src/components/StatusTabs";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../../../../src/context/AuthContext";
import { colors } from "../../../../src/constants/colors";
import { surfaces } from "../../../../src/constants/surfaces";
import Screen from "../../../../src/components/layout/Screen";
import PremiumButton from "../../../../src/components/ui/PremiumButton";
import PremiumInput from "../../../../src/components/ui/PremiumInput";
import AppDialog from "../../../../src/components/ui/AppDialog";
import {
  decideLeaveRequest,
  decideRegularizationRequest,
  fetchLeaveTracker,
  fetchPendingLeaveApprovals,
  fetchPendingRegularizationApprovals,
} from "../../../../src/attendance/api";
import { dayCount } from "../../../../src/attendance/components/leave/fields";
import { LeavePerson, LeaveRequest, RegularizationRequest } from "../../../../src/attendance/types";
import { useRequireAttendanceAdmin } from "../../../../src/attendance/useRequireAttendanceAdmin";
import { sendPushToUser } from "../../../../src/utils/notifications";
import { sendWhatsApp } from "../../../../src/utils/whatsapp";
import { EmptyState, ErrorState } from "../../../../src/attendance/components/StateViews";
import { RequestStatusBadge } from "../../../../src/attendance/components/StatusBadge";

type Tab = "leave" | "regularization";

export default function ApprovalsScreen() {
  const allowed = useRequireAttendanceAdmin();
  const { profile } = useAuth();
  const stage = profile?.role === "hr" ? "hr" : "manager";
  const [tab, setTab] = useState<Tab>("leave");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [people, setPeople] = useState<LeavePerson[]>([]);
  const [regRequests, setRegRequests] = useState<RegularizationRequest[]>([]);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [dialog, setDialog] = useState<{ title: string; message: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [leaves, regs, tracked] = await Promise.all([
        fetchPendingLeaveApprovals(stage),
        fetchPendingRegularizationApprovals(stage),
        fetchLeaveTracker(),
      ]);
      setPeople(tracked);
      setLeaveRequests(leaves);
      setRegRequests(regs);
      setError(null);
    } catch (e) {
      const err = e as { message?: string; details?: string; code?: string } | null;
      setError(err?.message ?? err?.details ?? String(e));
    } finally {
      setLoading(false);
    }
  }, [stage]);

  useEffect(() => {
    load();
  }, [load]);

  /** Empty while the company doesn't track leave. */
  const daysLeft = (req: LeaveRequest) => {
    const latest = people.find((p) => p.userId === req.userId)?.months.at(-1);
    const type = latest?.types.find((t) => t.id === req.leaveTypeId);
    return type ? `${dayCount(type.left)} of ${type.name} left. Any extra days will be unpaid.` : "";
  };

  const approveLeave = async (id: string) => {
    const req = leaveRequests.find((r) => r.id === id);
    const result = await decideLeaveRequest(id, stage, "approve");
    if (!result.ok) {
      setDialog({ title: "Could not approve", message: result.message ?? "Please try again." });
    } else if (req) {
      sendPushToUser(req.userId, "Leave request approved", `Your leave from ${req.fromDate} has been approved.`).catch(() => {});
      sendWhatsApp(req.userId, "leave_approved", [req.fromDate]).catch(() => {});
    }
    load();
  };

  const rejectLeave = async (id: string) => {
    const req = leaveRequests.find((r) => r.id === id);
    const result = await decideLeaveRequest(id, stage, "reject", comment.trim() || undefined);
    if (!result.ok) {
      setDialog({ title: "Could not reject", message: result.message ?? "Please try again." });
    } else if (req) {
      sendPushToUser(req.userId, "Leave request rejected", `Your leave from ${req.fromDate} was not approved.`).catch(() => {});
      sendWhatsApp(req.userId, "leave_rejected", [req.fromDate]).catch(() => {});
    }
    setRejectingId(null);
    setComment("");
    load();
  };

  const approveReg = async (id: string) => {
    const result = await decideRegularizationRequest(id, stage, "approve");
    if (!result.ok) setDialog({ title: "Could not approve", message: result.message ?? "Please try again." });
    load();
  };

  const rejectReg = async (id: string) => {
    const result = await decideRegularizationRequest(id, stage, "reject", comment.trim() || undefined);
    if (!result.ok) setDialog({ title: "Could not reject", message: result.message ?? "Please try again." });
    setRejectingId(null);
    setComment("");
    load();
  };

  if (!allowed) return null;

  if (loading) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen>
        <ErrorState message={`Could not load approvals.\n${error}`} onRetry={load} />
      </Screen>
    );
  }

  return (
    <Screen edges={["bottom"]}>
      <View style={styles.tabs}>
        <StatusTabs
          tabs={[
            { key: "leave", label: "Leave", count: leaveRequests.length },
            { key: "regularization", label: "Regularization", count: regRequests.length },
          ]}
          active={tab}
          onChange={setTab}
        />
      </View>

      {tab === "leave" ? (
        <FlatList
          data={leaveRequests}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>{item.userName ?? "Employee"}</Text>
                <RequestStatusBadge status={item.status} />
              </View>
              <Text style={styles.cardSubtitle}>
                {item.leaveTypeName} · {item.fromDate}
                {item.fromDate !== item.toDate ? ` – ${item.toDate}` : ""}
                {item.halfDay ? " (half day)" : ""}
              </Text>
              {daysLeft(item) ? <Text style={styles.cardSubtitle}>{daysLeft(item)}</Text> : null}
              {item.reason ? <Text style={styles.cardReason}>{item.reason}</Text> : null}

              {rejectingId === item.id ? (
                <View>
                  <PremiumInput value={comment} onChangeText={setComment} placeholder="Reason (optional)" style={styles.commentInput} />
                  <View style={styles.actionRow}>
                    <PremiumButton label="Confirm reject" variant="danger" onPress={() => rejectLeave(item.id)} style={styles.actionButton} />
                    <PremiumButton label="Cancel" variant="outline" onPress={() => setRejectingId(null)} style={styles.actionButton} />
                  </View>
                </View>
              ) : (
                <View style={styles.actionRow}>
                  <PremiumButton label="Approve" onPress={() => approveLeave(item.id)} style={styles.actionButton} />
                  <PremiumButton label="Reject" variant="outline" onPress={() => setRejectingId(item.id)} style={styles.actionButton} />
                </View>
              )}
            </View>
          )}
          ListEmptyComponent={<EmptyState icon="checkmark-done-outline" message="No leave requests waiting on you." />}
        />
      ) : (
        <FlatList
          data={regRequests}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>{item.userName ?? "Employee"}</Text>
                <RequestStatusBadge status={item.status} />
              </View>
              <Text style={styles.cardSubtitle}>
                {item.punchDate} · {item.type === "check_in" ? "Check In" : "Check Out"} at{" "}
                {new Date(item.requestedTime).toLocaleTimeString()}
              </Text>
              {item.reason ? <Text style={styles.cardReason}>{item.reason}</Text> : null}

              {rejectingId === item.id ? (
                <View>
                  <PremiumInput value={comment} onChangeText={setComment} placeholder="Reason (optional)" style={styles.commentInput} />
                  <View style={styles.actionRow}>
                    <PremiumButton label="Confirm reject" variant="danger" onPress={() => rejectReg(item.id)} style={styles.actionButton} />
                    <PremiumButton label="Cancel" variant="outline" onPress={() => setRejectingId(null)} style={styles.actionButton} />
                  </View>
                </View>
              ) : (
                <View style={styles.actionRow}>
                  <PremiumButton label="Approve" onPress={() => approveReg(item.id)} style={styles.actionButton} />
                  <PremiumButton label="Reject" variant="outline" onPress={() => setRejectingId(item.id)} style={styles.actionButton} />
                </View>
              )}
            </View>
          )}
          ListEmptyComponent={<EmptyState icon="checkmark-done-outline" message="No regularization requests waiting on you." />}
        />
      )}

      <AppDialog
        visible={!!dialog}
        title={dialog?.title ?? ""}
        message={dialog?.message ?? ""}
        onDismiss={() => setDialog(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  tabs: { padding: isWeb ? 24 : 16, paddingBottom: 0 },
  list: { padding: isWeb ? 24 : 16, paddingBottom: 60 },
  card: { ...surfaces.raised, borderRadius: 16, padding: 16, marginBottom: 12 },
  cardHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardTitle: { fontWeight: "600", color: colors.text, fontSize: 15 },
  cardSubtitle: { color: colors.muted, fontSize: 13, marginTop: 4 },
  cardReason: { color: colors.text, fontSize: 13, marginTop: 8 },
  commentInput: { marginTop: 10 },
  actionRow: { flexDirection: "row", gap: 10, marginTop: 14 },
  actionButton: isWeb ? { minWidth: 120 } : { flex: 1 },
});

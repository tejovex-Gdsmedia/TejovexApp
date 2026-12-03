import { useCallback, useEffect, useState } from "react";
import Avatar from "../../../../src/components/ui/Avatar";
import { webData } from "../../../../src/web/globalStyles";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../../../src/context/AuthContext";
import { supabase } from "../../../../src/lib/supabase";
import { colors } from "../../../../src/constants/colors";
import Screen from "../../../../src/components/layout/Screen";
import { pageRefresh } from "../../../../src/components/ui/pageRefresh";
import PremiumButton from "../../../../src/components/ui/PremiumButton";
import PremiumInput from "../../../../src/components/ui/PremiumInput";
import AppDialog from "../../../../src/components/ui/AppDialog";
import { fetchEmployees, fetchOffices, fetchShifts, updateEmployeeSettings, updateEmployeeContact, updateEmployeeManager, setFaceEnrollUnlocked, setDeviceBindingUnlocked } from "../../../../src/attendance/api";
import { Employee, Office, Shift, WorkMode } from "../../../../src/attendance/types";
import { useRequireAttendanceAdmin } from "../../../../src/attendance/useRequireAttendanceAdmin";
import { EmptyState, ErrorState } from "../../../../src/attendance/components/StateViews";

export default function EmployeesScreen() {
  const allowed = useRequireAttendanceAdmin();
  const router = useRouter();
  const { profile } = useAuth();
  const isHr = profile?.role === "hr";
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [offices, setOffices] = useState<Office[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState("");
  const [whatsappDraft, setWhatsappDraft] = useState("");

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"employee" | "manager" | "hr">("employee");
  const [inviting, setInviting] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  const [dialog, setDialog] = useState<{
    title: string; message: string;
    confirmText?: string; confirmStyle?: "default" | "destructive";
    onConfirm?: () => void;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const [emps, offs, shfs] = await Promise.all([fetchEmployees(), fetchOffices(), fetchShifts()]);
      setEmployees(emps);
      setOffices(offs);
      setShifts(shfs);
      setError(false);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load().catch(() => { setError(true); setRefreshing(false); });
  }, [load]);

  useEffect(() => {
    load().catch(() => setError(true));
  }, [load]);

  const saveSettings = async (
    employeeId: string,
    patch: Partial<{ workMode: WorkMode; officeId: string | null; shiftId: string | null; isActive: boolean }>
  ) => {
    setSavingId(employeeId);
    try {
      await updateEmployeeSettings(employeeId, patch);
      await load();
    } catch (error) {
      setDialog({ title: "Could not save", message: error instanceof Error ? error.message : "Please try again." });
    } finally {
      setSavingId(null);
    }
  };

  const startEditing = (item: Employee) => {
    if (editingId === item.id) {
      setEditingId(null);
      return;
    }
    setEditingId(item.id);
    setPhoneDraft(item.phone ?? "");
    setWhatsappDraft(item.whatsappNumber ?? "");
  };

  const saveContact = async (employeeId: string) => {
    setSavingId(employeeId);
    try {
      await updateEmployeeContact(employeeId, { phone: phoneDraft.trim(), whatsappNumber: whatsappDraft.trim() });
      await load();
    } catch (error) {
      setDialog({ title: "Could not save", message: error instanceof Error ? error.message : "Please try again." });
    } finally {
      setSavingId(null);
    }
  };

  const saveManager = async (employeeId: string, managerId: string | null) => {
    setSavingId(employeeId);
    try {
      await updateEmployeeManager(employeeId, managerId);
      await load();
    } catch (error) {
      setDialog({ title: "Could not save", message: error instanceof Error ? error.message : "Please try again." });
    } finally {
      setSavingId(null);
    }
  };

  const saveFaceAccess = async (employeeId: string, unlocked: boolean) => {
    setSavingId(employeeId);
    try {
      await setFaceEnrollUnlocked(employeeId, unlocked);
      await load();
    } catch (error) {
      setDialog({ title: "Could not save", message: error instanceof Error ? error.message : "Please try again." });
    } finally {
      setSavingId(null);
    }
  };

  const saveDeviceAccess = async (employeeId: string, unlocked: boolean) => {
    setSavingId(employeeId);
    try {
      await setDeviceBindingUnlocked(employeeId, unlocked);
      await load();
    } catch (error) {
      setDialog({ title: "Could not save", message: error instanceof Error ? error.message : "Please try again." });
    } finally {
      setSavingId(null);
    }
  };

  const submitInvite = async () => {
    if (!inviteName.trim() || !inviteEmail.trim()) {
      setDialog({ title: "Missing information", message: "Enter a name and email." });
      return;
    }
    setInviting(true);
    try {
      const { data, error } = await supabase.functions.invoke("invite-employee", {
        body: { fullName: inviteName.trim(), email: inviteEmail.trim(), role: inviteRole },
      });
      if (error) throw error;
      setDialog({
        title: "Employee invited",
        message: `Temporary password (share this now, it won't be shown again):\n\n${data?.tempPassword ?? "(not returned)"}`,
      });
      setInviteOpen(false);
      setInviteName("");
      setInviteEmail("");
      setInviteRole("employee");
      load();
    } catch (error) {
      setDialog({ title: "Could not invite", message: error instanceof Error ? error.message : "Please try again." });
    } finally {
      setInviting(false);
    }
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
        <ErrorState message="Could not load employees." onRetry={() => load().catch(() => setError(true))} />
      </Screen>
    );
  }

  return (
    <Screen edges={["bottom"]}>
      <FlatList
        data={employees}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={pageRefresh(refreshing, onRefresh)}
        ListHeaderComponent={
          isHr ? (
            <View style={styles.inviteSection}>
              <Pressable onPress={() => setInviteOpen((v) => !v)}>
                <Text style={styles.linkText}>{inviteOpen ? "Close" : "+ Invite employee"}</Text>
              </Pressable>
              {inviteOpen && (
                <View style={styles.inviteForm}>
                  <PremiumInput value={inviteName} onChangeText={setInviteName} placeholder="Full name" style={styles.input} />
                  <PremiumInput
                    value={inviteEmail}
                    onChangeText={setInviteEmail}
                    placeholder="Email"
                    autoCapitalize="none"
                    keyboardType="email-address"
                    style={styles.input}
                  />
                  <View style={styles.chipRow}>
                    {(["employee", "manager", "hr"] as const).map((r) => (
                      <Pressable key={r} onPress={() => setInviteRole(r)} style={[styles.chip, inviteRole === r && styles.chipSelected]}>
                        <Text style={[styles.chipText, inviteRole === r && styles.chipTextSelected]}>{r}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <PremiumButton label="Send Invite" onPress={submitInvite} loading={inviting} style={styles.inviteButton} />
                </View>
              )}
            </View>
          ) : undefined
        }
        ListEmptyComponent={<EmptyState icon="people-outline" message="No employees yet." />}
        renderItem={({ item }) => (
          <View style={[styles.card, !item.isActive && styles.cardInactive]} {...webData({ row: "" })}>
            <Pressable onPress={() => startEditing(item)}>
              <View style={styles.cardTitleRow}>
                <Avatar name={item.fullName} size={28} />
                <Text style={styles.cardTitle}>{item.fullName}</Text>
                {!item.isActive && <Text style={styles.inactiveBadge}>Inactive</Text>}
                <Pressable
                  onPress={() => router.push(`/(app)/employee/${item.id}`)}
                  hitSlop={8}
                  style={styles.viewProfileBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${item.fullName}'s full profile`}
                >
                  <Ionicons name="person-circle-outline" size={20} color={colors.primary} />
                </Pressable>
              </View>
              <Text style={styles.cardSubtitle}>
                {item.role === "hr" ? "HR" : item.role === "manager" ? "Manager" : "Employee"} · {item.workMode === "wfh" ? "WFH" : item.officeName ?? "No office"} ·{" "}
                {shifts.find((s) => s.id === item.shiftId)?.name ?? "No shift"} · Fingerprint/Face Unlock
              </Text>
            </Pressable>

            {editingId === item.id && allowed && (
              <View style={styles.editPanel}>
                <Text style={styles.label}>Phone</Text>
                <PremiumInput
                  value={phoneDraft}
                  onChangeText={setPhoneDraft}
                  placeholder="Enter phone number"
                  keyboardType="phone-pad"
                  style={styles.contactInput}
                />

                <Text style={styles.label}>WhatsApp Number</Text>
                <PremiumInput
                  value={whatsappDraft}
                  onChangeText={setWhatsappDraft}
                  placeholder="Enter WhatsApp number"
                  keyboardType="phone-pad"
                  style={styles.contactInput}
                />

                <PremiumButton
                  label="Save contact info"
                  onPress={() => saveContact(item.id)}
                  loading={savingId === item.id}
                  variant="outline"
                  style={styles.contactSaveButton}
                />
              </View>
            )}

            {editingId === item.id && isHr && (
              <View style={styles.editPanel}>
                <Text style={styles.label}>Work mode</Text>
                <View style={styles.chipRow}>
                  {(["office", "wfh"] as WorkMode[]).map((m) => (
                    <Pressable
                      key={m}
                      onPress={() => saveSettings(item.id, { workMode: m })}
                      style={[styles.chip, item.workMode === m && styles.chipSelected]}
                    >
                      <Text style={[styles.chipText, item.workMode === m && styles.chipTextSelected]}>{m === "wfh" ? "WFH" : "Office"}</Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.label}>Office</Text>
                <View style={styles.chipRow}>
                  {offices.map((o) => (
                    <Pressable
                      key={o.id}
                      onPress={() => saveSettings(item.id, { officeId: o.id })}
                      style={[styles.chip, item.officeId === o.id && styles.chipSelected]}
                    >
                      <Text style={[styles.chipText, item.officeId === o.id && styles.chipTextSelected]}>{o.name}</Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.label}>Shift</Text>
                <View style={styles.chipRow}>
                  {shifts.map((s) => (
                    <Pressable
                      key={s.id}
                      onPress={() => saveSettings(item.id, { shiftId: s.id })}
                      style={[styles.chip, item.shiftId === s.id && styles.chipSelected]}
                    >
                      <Text style={[styles.chipText, item.shiftId === s.id && styles.chipTextSelected]}>{s.name}</Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.label}>Active</Text>
                <View style={styles.chipRow}>
                  {[true, false].map((active) => (
                    <Pressable
                      key={String(active)}
                      onPress={() => saveSettings(item.id, { isActive: active })}
                      style={[styles.chip, item.isActive === active && styles.chipSelected]}
                    >
                      <Text style={[styles.chipText, item.isActive === active && styles.chipTextSelected]}>
                        {active ? "Active" : "Inactive"}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.label}>Reports to</Text>
                <View style={styles.chipRow}>
                  <Pressable
                    onPress={() => saveManager(item.id, null)}
                    style={[styles.chip, item.managerId === null && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, item.managerId === null && styles.chipTextSelected]}>No manager</Text>
                  </Pressable>
                  {employees
                    .filter((m) => m.id !== item.id && (m.role === "manager" || m.role === "hr"))
                    .map((m) => (
                      <Pressable
                        key={m.id}
                        onPress={() => saveManager(item.id, m.id)}
                        style={[styles.chip, item.managerId === m.id && styles.chipSelected]}
                      >
                        <Text style={[styles.chipText, item.managerId === m.id && styles.chipTextSelected]}>{m.fullName}</Text>
                      </Pressable>
                    ))}
                </View>

                <Text style={styles.label}>Face recognition</Text>
                <Text style={styles.cardSubtitle}>
                  {item.faceEnrolled ? "Enrolled" : "Not enrolled yet — employee can enroll freely"}
                </Text>
                {item.faceEnrolled && (
                  <View style={styles.chipRow}>
                    {[true, false].map((unlocked) => (
                      <Pressable
                        key={String(unlocked)}
                        onPress={() => saveFaceAccess(item.id, unlocked)}
                        style={[styles.chip, item.faceEnrollUnlocked === unlocked && styles.chipSelected]}
                      >
                        <Text style={[styles.chipText, item.faceEnrollUnlocked === unlocked && styles.chipTextSelected]}>
                          {unlocked ? "Re-enroll unlocked" : "Locked"}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}

                <Text style={styles.label}>Fingerprint device</Text>
                <Text style={styles.cardSubtitle}>
                  {item.deviceBound ? "Registered to a device" : "Not registered yet — employee can register freely"}
                </Text>
                {item.deviceBound && (
                  <View style={styles.chipRow}>
                    {[true, false].map((unlocked) => (
                      <Pressable
                        key={String(unlocked)}
                        onPress={() => saveDeviceAccess(item.id, unlocked)}
                        style={[styles.chip, item.deviceBindingUnlocked === unlocked && styles.chipSelected]}
                      >
                        <Text style={[styles.chipText, item.deviceBindingUnlocked === unlocked && styles.chipTextSelected]}>
                          {unlocked ? "Re-register unlocked" : "Locked"}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}

                {savingId === item.id && <ActivityIndicator color={colors.primary} style={{ marginTop: 8 }} />}
              </View>
            )}
          </View>
        )}
      />

      <AppDialog
        visible={!!dialog}
        title={dialog?.title ?? ""}
        message={dialog?.message ?? ""}
        onDismiss={() => setDialog(null)}
        confirmText={dialog?.confirmText}
        confirmStyle={dialog?.confirmStyle}
        onConfirm={dialog?.onConfirm}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 20, paddingBottom: 60 },
  inviteSection: { marginBottom: 16 },
  linkText: { color: colors.primary, fontWeight: "600" },
  inviteForm: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 16, marginTop: 10 },
  input: { marginBottom: 10 },
  inviteButton: { marginTop: 12 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, marginBottom: 10 },
  cardInactive: { opacity: 0.6 },
  cardTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  viewProfileBtn: { marginLeft: "auto" },
  cardTitle: { fontWeight: "600", color: colors.text },
  inactiveBadge: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.danger,
    backgroundColor: `${colors.danger}1A`,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  cardSubtitle: { color: colors.muted, fontSize: 13, marginTop: 4 },
  editPanel: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  contactInput: { marginBottom: 4 },
  contactSaveButton: { marginTop: 10 },
  label: { fontSize: 12, fontWeight: "600", color: colors.muted, marginBottom: 6, marginTop: 8 },
  chipRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  chip: { backgroundColor: colors.backgroundAlt, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  chipSelected: { backgroundColor: colors.primary },
  chipText: { color: colors.text, fontWeight: "600", fontSize: 12 },
  chipTextSelected: { color: colors.white },
});

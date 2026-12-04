import { useCallback, useMemo, useState } from "react";
import { isWeb } from "../../../src/constants/layout";
import { ActivityIndicator, NativeModules, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../../src/context/AuthContext";
import { colors } from "../../../src/constants/colors";
import { shadows, surfaces } from "../../../src/constants/surfaces";
import Screen from "../../../src/components/layout/Screen";
import PremiumInput from "../../../src/components/ui/PremiumInput";
import PremiumButton from "../../../src/components/ui/PremiumButton";
import AppDialog from "../../../src/components/ui/AppDialog";
import Avatar from "../../../src/components/ui/Avatar";
import DatePicker from "../../../src/components/ui/DatePicker";
import { uploadAvatar } from "../../../src/utils/storage";
import {
  fetchIdentityDocs,
  fetchMyLeaveBalances,
  fetchMyLeaveRequests,
  fetchLeaveTracker,
  fetchLeaveTypes,
  fetchProfileDetail,
  fetchPunchHistory,
  updateEmployeeWorkInfo,
  updatePersonalDetails,
  resetEmployeeLogin,
  upsertIdentityDocs,
} from "../../../src/attendance/api";
import { istDate } from "../../../src/attendance/rules";
import LeaveSummary from "../../../src/attendance/components/leave/LeaveSummary";
import { Employee, EmploymentType, Gender, IdentityDocs, LeaveBalance, LeavePerson, LeaveRequest, LeaveType, MaritalStatus, Punch } from "../../../src/attendance/types";
import { EmptyState, ErrorState } from "../../../src/attendance/components/StateViews";
import { goBack } from "../../../src/navigation/goBack";

const hasImagePicker = Platform.OS !== "web" && NativeModules["ExponentImagePicker"] != null;

/** Opens a hidden <input type="file"> on web — same approach as AttachmentPicker. */
function webPickImage(onPick: (uri: string, name: string, mimeType: string) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    onPick(URL.createObjectURL(file), file.name, file.type || "image/jpeg");
  };
  input.click();
}

const AVATAR_COLORS = [
  colors.accent, colors.primary, colors.primaryDeep, colors.success, colors.warning, colors.muted,
];

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return fullName.slice(0, 2).toUpperCase();
}

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) & 0xffff;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function maskValue(value: string | null, revealed: boolean): string {
  if (!value) return "Not set";
  if (revealed) return value;
  return value.length <= 4 ? "••••" : "•".repeat(value.length - 4) + value.slice(-4);
}

function formatDate(value: string | null): string {
  if (!value) return "Not set";
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

const EMPLOYMENT_TYPES: EmploymentType[] = ["permanent", "contract", "intern"];
type Tab = "profile" | "attendance" | "leave";

function InfoRow({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIconWrap}>
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <View style={styles.infoText}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue}>{value}</Text>
      </View>
    </View>
  );
}

export default function EmployeeProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { profile, company, refreshProfile } = useAuth();

  const isSelf = profile?.id === id;
  const isHr = profile?.role === "hr";
  const isAdmin = profile?.role === "manager" || profile?.role === "hr";
  const allowed = isSelf || isAdmin;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [identityDocs, setIdentityDocs] = useState<IdentityDocs | null>(null);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [leaveBalances, setLeaveBalances] = useState<LeaveBalance[]>([]);
  const [trackedLeave, setTrackedLeave] = useState<LeavePerson | null>(null);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [punches, setPunches] = useState<Punch[]>([]);
  const [tab, setTab] = useState<Tab>("profile");
  const [dialog, setDialog] = useState<{
    title: string; message: string; copyText?: string; confirmText?: string; onConfirm?: () => void;
  } | null>(null);
  const [resetting, setResetting] = useState(false);

  const canSeeIdentity = isSelf || isHr;

  const load = useCallback(async () => {
    if (!id || !allowed) return;
    try {
      const today = istDate();
      const monthAgo = istDate(new Date(Date.now() - 30 * 86400000));
      const [emp, types, balances, requests, history, docs, people] = await Promise.all([
        fetchProfileDetail(id),
        fetchLeaveTypes(),
        fetchMyLeaveBalances(id, new Date().getFullYear()),
        fetchMyLeaveRequests(id),
        fetchPunchHistory(id, monthAgo, today),
        canSeeIdentity ? fetchIdentityDocs(id) : Promise.resolve(null),
        fetchLeaveTracker(id),
      ]);
      setTrackedLeave(people[0] ?? null);
      setEmployee(emp);
      setLeaveTypes(types);
      setLeaveBalances(balances);
      setLeaveRequests(requests);
      setPunches(history);
      setIdentityDocs(docs);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, allowed, canSeeIdentity]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Same rule as the reset-employee-login function, which enforces it.
  const canResetLogin =
    !isSelf && (isHr || company?.ownerId === profile?.id || (isAdmin && employee?.role === "employee"));

  const resetLogin = async () => {
    if (!id) return;
    setResetting(true);
    try {
      const login = await resetEmployeeLogin(id);
      const text = `Email: ${login.email}\nPassword: ${login.password}`;
      setDialog({
        title: "New login",
        message: `${text}\n\n${login.emailed ? "It was also emailed to them." : "It wasn't emailed, so share it with them now."}`,
        copyText: text,
      });
    } catch (err) {
      setDialog({ title: "Could not reset login", message: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setResetting(false);
    }
  };

  // --- Work info edit ---
  const [editingWork, setEditingWork] = useState(false);
  const [savingWork, setSavingWork] = useState(false);
  const [department, setDepartment] = useState("");
  const [designation, setDesignation] = useState("");
  const [employmentType, setEmploymentType] = useState<EmploymentType | null>(null);

  const startEditWork = () => {
    setDepartment(employee?.department ?? "");
    setDesignation(employee?.designation ?? "");
    setEmploymentType(employee?.employmentType ?? null);
    setEditingWork(true);
  };

  const saveWork = async () => {
    if (!id) return;
    setSavingWork(true);
    try {
      await updateEmployeeWorkInfo(id, {
        department: department.trim() || null,
        designation: designation.trim() || null,
        employmentType,
      });
      setEditingWork(false);
      await load();
    } catch (err) {
      setDialog({ title: "Could not save", message: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setSavingWork(false);
    }
  };

  // --- Identity docs edit ---
  const [editingIdentity, setEditingIdentity] = useState(false);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [pan, setPan] = useState("");
  const [aadhaar, setAadhaar] = useState("");
  const [uan, setUan] = useState("");
  const [revealed, setRevealed] = useState<{ pan: boolean; aadhaar: boolean; uan: boolean }>({
    pan: false, aadhaar: false, uan: false,
  });

  const startEditIdentity = () => {
    setPan(identityDocs?.pan ?? "");
    setAadhaar(identityDocs?.aadhaar ?? "");
    setUan(identityDocs?.uan ?? "");
    setEditingIdentity(true);
  };

  const saveIdentity = async () => {
    if (!id) return;
    setSavingIdentity(true);
    try {
      await upsertIdentityDocs(id, { pan: pan.trim() || null, aadhaar: aadhaar.trim() || null, uan: uan.trim() || null });
      setEditingIdentity(false);
      await load();
    } catch (err) {
      setDialog({ title: "Could not save", message: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setSavingIdentity(false);
    }
  };

  // --- Avatar ---
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const pickAndUploadAvatar = async () => {
    if (!id) return;
    const onPicked = async (uri: string, name: string, mimeType: string) => {
      setUploadingAvatar(true);
      try {
        const url = await uploadAvatar({ uri, name, mimeType }, id);
        if (!url) throw new Error("Could not upload the image.");
        await updatePersonalDetails(id, { avatarUrl: url });
        await load();
        // Refresh the signed-in user's own profile too when they change
        // their own picture, so the TopBar and everywhere else that reads
        // AuthContext's `profile` (not this screen's separately-fetched
        // `employee`) picks it up immediately.
        if (isSelf) await refreshProfile();
      } catch (err) {
        setDialog({ title: "Could not update photo", message: err instanceof Error ? err.message : "Please try again." });
      } finally {
        setUploadingAvatar(false);
      }
    };

    if (Platform.OS === "web") {
      webPickImage(onPicked);
      return;
    }
    if (!hasImagePicker) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const ImagePicker = require("expo-image-picker");
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const a = result.assets[0] as any;
        await onPicked(a.uri, a.fileName ?? `avatar_${Date.now()}.jpg`, a.mimeType ?? "image/jpeg");
      }
    } catch (err) {
      console.warn("Image picker unavailable:", err);
    }
  };

  // --- Personal details edit ---
  const [editingPersonal, setEditingPersonal] = useState(false);
  const [savingPersonal, setSavingPersonal] = useState(false);
  const [dateOfBirth, setDateOfBirth] = useState<Date>(new Date());
  const [gender, setGender] = useState<Gender | null>(null);
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus | null>(null);
  const [aboutMe, setAboutMe] = useState("");

  const startEditPersonal = () => {
    setDateOfBirth(employee?.dateOfBirth ? new Date(employee.dateOfBirth) : new Date());
    setGender(employee?.gender ?? null);
    setMaritalStatus(employee?.maritalStatus ?? null);
    setAboutMe(employee?.aboutMe ?? "");
    setEditingPersonal(true);
  };

  const savePersonal = async () => {
    if (!id) return;
    setSavingPersonal(true);
    try {
      await updatePersonalDetails(id, {
        dateOfBirth: dateOfBirth.toISOString().slice(0, 10),
        gender,
        maritalStatus,
        aboutMe: aboutMe.trim() || null,
      });
      setEditingPersonal(false);
      await load();
    } catch (err) {
      setDialog({ title: "Could not save", message: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setSavingPersonal(false);
    }
  };

  const balancesByType = useMemo(() => {
    return leaveTypes.map((type) => {
      const balance = leaveBalances.find((b) => b.leaveTypeId === type.id);
      return { type, allocated: balance?.allocated ?? 0, used: balance?.used ?? 0 };
    });
  }, [leaveTypes, leaveBalances]);

  if (!profile) return null;

  if (!allowed) {
    return (
      <Screen>
        <ErrorState message="You don't have permission to view this profile." onRetry={() => goBack("/(app)/home")} />
      </Screen>
    );
  }

  if (loading) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  if (error || !employee) {
    return (
      <Screen>
        <ErrorState message="Could not load this profile." onRetry={load} />
      </Screen>
    );
  }

  const roleName = employee.role === "hr" ? "HR" : employee.role.charAt(0).toUpperCase() + employee.role.slice(1);
  const employmentLabel = employee.employmentType
    ? employee.employmentType.charAt(0).toUpperCase() + employee.employmentType.slice(1)
    : "Not set";

  return (
    <Screen edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {isWeb ? null : (
        <Pressable style={styles.backBtn} onPress={() => goBack("/(app)/home")} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        )}

        <View style={styles.avatarSection}>
          <View style={styles.avatarWrap}>
            <View style={styles.avatar}>
              <Avatar name={employee.fullName} avatarUrl={employee.avatarUrl} size={88} />
              {uploadingAvatar && (
                <View style={[StyleSheet.absoluteFill, styles.avatarOverlay]}>
                  <ActivityIndicator color={colors.white} />
                </View>
              )}
            </View>
            {isSelf && (
              <Pressable
                style={styles.avatarEditBtn}
                onPress={pickAndUploadAvatar}
                accessibilityRole="button"
                accessibilityLabel="Change profile picture"
              >
                <Ionicons name="camera" size={16} color={colors.white} />
              </Pressable>
            )}
          </View>
          <Text style={styles.name}>{employee.fullName}</Text>
          <View style={styles.roleBadge}>
            <Text style={styles.roleText}>{roleName}</Text>
          </View>

          {employee.managerName && (
            <Pressable
              style={styles.managerRow}
              onPress={() => employee.managerId && router.push(`/(app)/employee/${employee.managerId}`)}
              accessibilityRole="button"
            >
              <Text style={styles.managerLabel}>Reports to</Text>
              <View style={[styles.managerAvatar, { backgroundColor: getAvatarColor(employee.managerName) }]}>
                <Text style={styles.managerAvatarText}>{getInitials(employee.managerName)}</Text>
              </View>
              <Text style={styles.managerName}>{employee.managerName}</Text>
            </Pressable>
          )}
        </View>

        {canResetLogin ? (
          <PremiumButton
            label="Reset login"
            variant="outline"
            loading={resetting}
            onPress={() =>
              setDialog({
                title: "Reset login",
                message: `${employee.fullName}'s current password will stop working. You'll get a temporary one to share.`,
                confirmText: "Reset login",
                onConfirm: resetLogin,
              })
            }
            style={styles.resetLogin}
          />
        ) : null}

        <View style={styles.tabRow}>
          {(["profile", "attendance", "leave"] as Tab[]).map((t) => (
            <Pressable key={t} style={[styles.tab, tab === t && styles.tabActive]} onPress={() => setTab(t)} accessibilityRole="tab">
              <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
                {t === "profile" ? "Profile" : t === "attendance" ? "Attendance" : "Leave"}
              </Text>
            </Pressable>
          ))}
        </View>

        {tab === "profile" && (
          <>
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>Work Information</Text>
                {isHr && !editingWork && (
                  <Pressable onPress={startEditWork} accessibilityRole="button" accessibilityLabel="Edit work information">
                    <Ionicons name="pencil" size={18} color={colors.primary} />
                  </Pressable>
                )}
              </View>

              {editingWork ? (
                <>
                  <Text style={styles.label}>Department</Text>
                  <PremiumInput value={department} onChangeText={setDepartment} placeholder="e.g. Engineering" style={styles.input} />
                  <Text style={styles.label}>Designation</Text>
                  <PremiumInput value={designation} onChangeText={setDesignation} placeholder="e.g. Senior Developer" style={styles.input} />
                  <Text style={styles.label}>Employment type</Text>
                  <View style={styles.chipRow}>
                    {EMPLOYMENT_TYPES.map((t) => (
                      <Pressable
                        key={t}
                        onPress={() => setEmploymentType(t)}
                        style={[styles.chip, employmentType === t && styles.chipSelected]}
                      >
                        <Text style={[styles.chipText, employmentType === t && styles.chipTextSelected]}>
                          {t.charAt(0).toUpperCase() + t.slice(1)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.editActions}>
                    <PremiumButton label="Cancel" variant="outline" onPress={() => setEditingWork(false)} style={styles.editActionBtn} />
                    <PremiumButton label="Save" onPress={saveWork} loading={savingWork} style={styles.editActionBtn} />
                  </View>
                </>
              ) : (
                <>
                  <InfoRow icon="business-outline" label="Department" value={employee.department ?? "Not set"} />
                  <View style={styles.divider} />
                  <InfoRow icon="briefcase-outline" label="Designation" value={employee.designation ?? "Not set"} />
                  <View style={styles.divider} />
                  <InfoRow icon="location-outline" label="Office" value={employee.officeName ?? (employee.workMode === "wfh" ? "Work from home" : "Not set")} />
                  <View style={styles.divider} />
                  <InfoRow icon="time-outline" label="Employment type" value={employmentLabel} />
                  <View style={styles.divider} />
                  <InfoRow icon="calendar-outline" label="Date of joining" value={formatDate(employee.dateOfJoining)} />
                  <View style={styles.divider} />
                  <InfoRow icon="checkmark-circle-outline" label="Status" value={employee.isActive ? "Active" : "Inactive"} />
                </>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Contact Details</Text>
              <InfoRow icon="call-outline" label="Phone" value={employee.phone ?? "Not set"} />
              <View style={styles.divider} />
              <InfoRow icon="logo-whatsapp" label="WhatsApp Number" value={employee.whatsappNumber ?? "Not set"} />
              <Text style={styles.hint}>Editable from Admin → Employees.</Text>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>Personal Details</Text>
                {(isSelf || isHr) && !editingPersonal && (
                  <Pressable onPress={startEditPersonal} accessibilityRole="button" accessibilityLabel="Edit personal details">
                    <Ionicons name="pencil" size={18} color={colors.primary} />
                  </Pressable>
                )}
              </View>

              {editingPersonal ? (
                <>
                  <Text style={styles.label}>Date of birth</Text>
                  <DatePicker value={dateOfBirth} mode="date" onChange={(_, d) => d && setDateOfBirth(d)} />
                  <Text style={styles.label}>Gender</Text>
                  <View style={styles.chipRow}>
                    {(["male", "female", "other"] as Gender[]).map((g) => (
                      <Pressable key={g} onPress={() => setGender(g)} style={[styles.chip, gender === g && styles.chipSelected]}>
                        <Text style={[styles.chipText, gender === g && styles.chipTextSelected]}>
                          {g.charAt(0).toUpperCase() + g.slice(1)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.label}>Marital status</Text>
                  <View style={styles.chipRow}>
                    {(["single", "married"] as MaritalStatus[]).map((m) => (
                      <Pressable key={m} onPress={() => setMaritalStatus(m)} style={[styles.chip, maritalStatus === m && styles.chipSelected]}>
                        <Text style={[styles.chipText, maritalStatus === m && styles.chipTextSelected]}>
                          {m.charAt(0).toUpperCase() + m.slice(1)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.label}>About me</Text>
                  <PremiumInput
                    value={aboutMe}
                    onChangeText={setAboutMe}
                    placeholder="Write a short introduction about yourself"
                    multiline
                    numberOfLines={3}
                    style={[styles.input, styles.textArea]}
                  />
                  <View style={styles.editActions}>
                    <PremiumButton label="Cancel" variant="outline" onPress={() => setEditingPersonal(false)} style={styles.editActionBtn} />
                    <PremiumButton label="Save" onPress={savePersonal} loading={savingPersonal} style={styles.editActionBtn} />
                  </View>
                </>
              ) : (
                <>
                  <InfoRow icon="gift-outline" label="Date of birth" value={formatDate(employee.dateOfBirth)} />
                  <View style={styles.divider} />
                  <InfoRow icon="male-female-outline" label="Gender" value={employee.gender ? employee.gender.charAt(0).toUpperCase() + employee.gender.slice(1) : "Not set"} />
                  <View style={styles.divider} />
                  <InfoRow icon="heart-outline" label="Marital status" value={employee.maritalStatus ? employee.maritalStatus.charAt(0).toUpperCase() + employee.maritalStatus.slice(1) : "Not set"} />
                  <View style={styles.divider} />
                  <InfoRow icon="chatbubble-ellipses-outline" label="About me" value={employee.aboutMe ?? "Not set"} />
                </>
              )}
            </View>

            {canSeeIdentity && (
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle}>Identity Information</Text>
                  {isHr && !editingIdentity && (
                    <Pressable onPress={startEditIdentity} accessibilityRole="button" accessibilityLabel="Edit identity information">
                      <Ionicons name="pencil" size={18} color={colors.primary} />
                    </Pressable>
                  )}
                </View>

                {editingIdentity ? (
                  <>
                    <Text style={styles.label}>PAN</Text>
                    <PremiumInput value={pan} onChangeText={setPan} placeholder="ABCDE1234F" autoCapitalize="characters" style={styles.input} />
                    <Text style={styles.label}>Aadhaar</Text>
                    <PremiumInput value={aadhaar} onChangeText={setAadhaar} placeholder="1234 5678 9012" keyboardType="number-pad" style={styles.input} />
                    <Text style={styles.label}>UAN</Text>
                    <PremiumInput value={uan} onChangeText={setUan} placeholder="100123456789" keyboardType="number-pad" style={styles.input} />
                    <View style={styles.editActions}>
                      <PremiumButton label="Cancel" variant="outline" onPress={() => setEditingIdentity(false)} style={styles.editActionBtn} />
                      <PremiumButton label="Save" onPress={saveIdentity} loading={savingIdentity} style={styles.editActionBtn} />
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.maskedRow}>
                      <InfoRow icon="card-outline" label="PAN" value={maskValue(identityDocs?.pan ?? null, revealed.pan)} />
                      <Pressable onPress={() => setRevealed((r) => ({ ...r, pan: !r.pan }))} hitSlop={8} accessibilityRole="button">
                        <Ionicons name={revealed.pan ? "eye-off-outline" : "eye-outline"} size={18} color={colors.muted} />
                      </Pressable>
                    </View>
                    <View style={styles.divider} />
                    <View style={styles.maskedRow}>
                      <InfoRow icon="finger-print-outline" label="Aadhaar" value={maskValue(identityDocs?.aadhaar ?? null, revealed.aadhaar)} />
                      <Pressable onPress={() => setRevealed((r) => ({ ...r, aadhaar: !r.aadhaar }))} hitSlop={8} accessibilityRole="button">
                        <Ionicons name={revealed.aadhaar ? "eye-off-outline" : "eye-outline"} size={18} color={colors.muted} />
                      </Pressable>
                    </View>
                    <View style={styles.divider} />
                    <View style={styles.maskedRow}>
                      <InfoRow icon="document-text-outline" label="UAN" value={maskValue(identityDocs?.uan ?? null, revealed.uan)} />
                      <Pressable onPress={() => setRevealed((r) => ({ ...r, uan: !r.uan }))} hitSlop={8} accessibilityRole="button">
                        <Ionicons name={revealed.uan ? "eye-off-outline" : "eye-outline"} size={18} color={colors.muted} />
                      </Pressable>
                    </View>
                    <Text style={styles.hint}>Visible to you and HR only.</Text>
                  </>
                )}
              </View>
            )}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>System Fields</Text>
              <InfoRow icon="person-add-outline" label="Added by" value={employee.createdByName ?? "Not set"} />
              <View style={styles.divider} />
              <InfoRow icon="calendar-outline" label="Added time" value={formatDate(employee.createdAt)} />
              <View style={styles.divider} />
              <InfoRow icon="create-outline" label="Modified by" value={employee.updatedByName ?? "Not set"} />
              <View style={styles.divider} />
              <InfoRow icon="time-outline" label="Modified time" value={formatDate(employee.updatedAt)} />
            </View>
          </>
        )}

        {tab === "attendance" && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Last 30 Days</Text>
            {punches.length === 0 ? (
              <EmptyState icon="calendar-outline" message="No attendance records." />
            ) : (
              punches.map((p) => (
                <View key={p.id} style={styles.punchRow}>
                  <Text style={styles.punchDate}>{formatDate(p.punchDate)}</Text>
                  <Text style={styles.punchTime}>
                    {p.checkInAt ? new Date(p.checkInAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "—"}
                    {"  →  "}
                    {p.checkOutAt ? new Date(p.checkOutAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "—"}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {tab === "leave" && (
          <>
            {trackedLeave ? (
              <View style={styles.leaveSummary}>
                <LeaveSummary person={trackedLeave} />
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Leave Balances ({new Date().getFullYear()})</Text>
                {balancesByType.map(({ type, allocated, used }) => (
                  <View key={type.id} style={styles.balanceRow}>
                    <Text style={styles.balanceName}>{type.name}</Text>
                    <Text style={styles.balanceValue}>{Math.max(0, allocated - used)} / {allocated} left</Text>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Recent Requests</Text>
              {leaveRequests.length === 0 ? (
                <EmptyState icon="document-text-outline" message="No leave requests yet." />
              ) : (
                leaveRequests.slice(0, 10).map((r) => (
                  <View key={r.id} style={styles.leaveRow}>
                    <View style={styles.leaveRowText}>
                      <Text style={styles.leaveType}>{r.leaveTypeName ?? "Leave"}</Text>
                      <Text style={styles.leaveDates}>{formatDate(r.fromDate)} – {formatDate(r.toDate)}</Text>
                    </View>
                    <Text style={[styles.leaveStatus, { color: statusColor(r.status) }]}>{r.status.replace("_", " ")}</Text>
                  </View>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>

      <AppDialog
        visible={!!dialog}
        title={dialog?.title ?? ""}
        message={dialog?.message ?? ""}
        copyText={dialog?.copyText}
        confirmText={dialog?.confirmText}
        onConfirm={dialog?.onConfirm}
        onDismiss={() => setDialog(null)}
      />
    </Screen>
  );
}

function statusColor(status: string): string {
  if (status === "approved") return colors.status.complete;
  if (status === "rejected") return colors.danger;
  return colors.status.in_progress;
}

const styles = StyleSheet.create({
  resetLogin: { alignSelf: "center", marginBottom: 20 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  container: { paddingHorizontal: 20, paddingBottom: 48 },
  backBtn: { marginTop: 8, marginBottom: 4, width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  avatarSection: { alignItems: "center", paddingVertical: 20 },
  avatarWrap: { marginBottom: 14 },
  avatar: {
    width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center", overflow: "hidden",
    boxShadow: shadows.raised,
  },
  avatarOverlay: {
    backgroundColor: colors.scrim, alignItems: "center", justifyContent: "center",
  },
  avatarEditBtn: {
    position: "absolute", bottom: 0, right: 0, width: 30, height: 30, borderRadius: 15,
    backgroundColor: colors.primary, alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderColor: colors.card,
  },
  name: { fontSize: 22, fontWeight: "600", color: colors.text, marginBottom: 8 },
  roleBadge: { ...surfaces.raisedSmall, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 5 },
  roleText: { fontSize: 13, fontWeight: "600", color: colors.primary },
  managerRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16, ...surfaces.raised, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  managerLabel: { fontSize: 12, color: colors.muted, fontWeight: "600" },
  managerAvatar: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  managerAvatarText: { color: colors.white, fontSize: 10, fontWeight: "600" },
  managerName: { fontSize: 13, fontWeight: "600", color: colors.text },

  tabRow: { flexDirection: "row", ...surfaces.pressed, borderRadius: 10, padding: 4, marginBottom: 20 },
  tab: { flex: 1, paddingVertical: 10, minHeight: 40, justifyContent: "center", borderRadius: 10, alignItems: "center" },
  tabActive: { backgroundColor: colors.primary },
  tabText: { fontSize: 13, fontWeight: "600", color: colors.muted },
  tabTextActive: { color: colors.white },

  card: {
    ...surfaces.raised, borderRadius: 16, padding: 20, marginBottom: 20,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16 },
  cardTitle: { fontSize: 13, fontWeight: "600", color: colors.muted,  letterSpacing: 0.8 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 12 },

  infoRow: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  infoIconWrap: { width: 36, height: 36, borderRadius: 10, ...surfaces.pressed, alignItems: "center", justifyContent: "center" },
  infoText: { flex: 1 },
  infoLabel: { fontSize: 11, color: colors.muted, fontWeight: "600", marginBottom: 2 },
  infoValue: { fontSize: 15, color: colors.text, fontWeight: "500" },
  maskedRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  hint: { fontSize: 12, color: colors.muted, marginTop: 14, lineHeight: 17 },

  label: { fontSize: 14, fontWeight: "600", color: colors.text, marginTop: 14, marginBottom: 6 },
  input: { marginBottom: 2 },
  textArea: { minHeight: 80, textAlignVertical: "top", paddingTop: 14 },
  chipRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  chip: { ...surfaces.raisedSmall, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontWeight: "600", fontSize: 12 },
  chipTextSelected: { color: colors.white },
  editActions: { flexDirection: "row", gap: 10, marginTop: 20 },
  editActionBtn: { flex: 1 },

  punchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  punchDate: { fontSize: 13, fontWeight: "600", color: colors.text },
  punchTime: { fontSize: 13, color: colors.muted },

  balanceRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8 },
  balanceName: { fontSize: 14, fontWeight: "600", color: colors.text },
  balanceValue: { fontSize: 13, color: colors.muted },

  leaveSummary: { marginBottom: 16 },
  leaveRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  leaveRowText: { flex: 1 },
  leaveType: { fontSize: 14, fontWeight: "600", color: colors.text },
  leaveDates: { fontSize: 12, color: colors.muted, marginTop: 2 },
  leaveStatus: { fontSize: 12, fontWeight: "600", textTransform: "capitalize" },
});

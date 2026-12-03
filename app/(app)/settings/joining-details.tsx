import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../../src/constants/colors";
import { isWeb } from "../../../src/constants/layout";
import { useAuth } from "../../../src/context/AuthContext";
import { fetchBankDetails, fetchIdentityDocs, fetchJoiningDetails } from "../../../src/attendance/api";
import { BankDetails, IdentityDocs, JoiningDetails } from "../../../src/attendance/types";
import { EmptyState, ErrorState } from "../../../src/attendance/components/StateViews";
import Screen from "../../../src/components/layout/Screen";
import Avatar from "../../../src/components/ui/Avatar";
import PremiumInput from "../../../src/components/ui/PremiumInput";
import { goBack } from "../../../src/navigation/goBack";
import { webData } from "../../../src/web/globalStyles";

const ROLE_LABELS: Record<string, string> = { hr: "HR", manager: "Manager", employee: "Employee" };
const capital = (text: string | null) => (text ? text[0].toUpperCase() + text.slice(1) : null);
const formatDay = (value: string | null) =>
  value && new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} selectable>{value || "Not given"}</Text>
    </View>
  );
}

/** HR only. Loaded when opened, and hidden until asked for. */
function PrivateDetails({ userId }: { userId: string }) {
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState(false);
  const [data, setData] = useState<{ docs: IdentityDocs | null; bank: BankDetails | null } | null>(null);

  const toggle = async () => {
    setShown(!shown);
    if (shown || data) return;
    setFailed(false);
    try {
      const [docs, bank] = await Promise.all([fetchIdentityDocs(userId), fetchBankDetails(userId)]);
      setData({ docs, bank });
    } catch {
      setFailed(true);
    }
  };

  return (
    <>
      <View style={styles.privateHeader}>
        <Text style={styles.section}>ID and bank details</Text>
        <Pressable onPress={toggle} hitSlop={8} accessibilityRole="button" {...webData({ hover: "link" })}>
          <Text style={styles.link}>{shown ? "Hide" : "Show"}</Text>
        </Pressable>
      </View>
      {shown && failed ? <Text style={styles.meta}>Could not load these details.</Text> : null}
      {shown && !failed && !data ? <ActivityIndicator color={colors.primary} /> : null}
      {shown && data ? (
        <>
          <Row label="PAN" value={data.docs?.pan} />
          <Row label="Aadhaar" value={data.docs?.aadhaar} />
          <Row label="UAN" value={data.docs?.uan} />
          <Row label="Account holder" value={data.bank?.accountHolder} />
          <Row label="Account number" value={data.bank?.accountNumber} />
          <Row label="IFSC" value={data.bank?.ifsc} />
        </>
      ) : null}
    </>
  );
}

export default function JoiningDetailsScreen() {
  const { profile, company } = useAuth();
  const isHr = profile?.role === "hr";
  const allowed = isHr || profile?.role === "manager";
  const [people, setPeople] = useState<JoiningDetails[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!allowed || !company) return;
    try {
      setPeople(await fetchJoiningDetails());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [allowed, company]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (!allowed) {
    return (
      <Screen>
        <EmptyState icon="lock-closed-outline" message="Only HR and managers can see joining details." />
      </Screen>
    );
  }
  if (failed) {
    return (
      <Screen>
        <ErrorState message="Could not load joining details." onRetry={load} />
      </Screen>
    );
  }
  if (!people) {
    return (
      <Screen>
        <View style={styles.center} {...webData({ centered: "" })}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  const query = search.trim().toLowerCase();
  const visible = people.filter((p) => `${p.fullName} ${p.personalEmail} ${p.phone}`.toLowerCase().includes(query));

  return (
    <Screen edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {isWeb ? null : (
          <View style={styles.nativeHeader}>
            <Pressable onPress={() => goBack("/(app)/(tabs)/more")} hitSlop={8} accessibilityRole="button" accessibilityLabel="Go back">
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </Pressable>
            <Text style={styles.heading}>Joining details</Text>
          </View>
        )}
        <PremiumInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search by name, email or phone"
          accessibilityLabel="Search joining details"
        />

        {visible.length === 0 ? (
          <EmptyState
            icon="document-text-outline"
            message={people.length === 0 ? "No one has submitted the joining form yet." : "No one matches your search."}
          />
        ) : null}

        {visible.map((p) => {
          const open = openId === p.userId;
          return (
            <View key={p.userId} style={styles.card}>
              <Pressable
                style={styles.person}
                onPress={() => setOpenId(open ? null : p.userId)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                {...webData({ row: "" })}
              >
                <Avatar name={p.fullName} size={36} />
                <View style={styles.personText}>
                  <Text style={styles.name}>{p.fullName}</Text>
                  <Text style={styles.meta}>
                    {ROLE_LABELS[p.role] ?? "Employee"} · Submitted {formatDay(p.submittedAt)}
                  </Text>
                </View>
                <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={colors.muted} />
              </Pressable>
              {open ? (
                <View style={styles.details}>
                  <Row label="Personal email" value={p.personalEmail} />
                  <Row label="Phone" value={p.phone} />
                  <Row label="WhatsApp" value={p.whatsappNumber} />
                  <Row label="Date of birth" value={formatDay(p.dateOfBirth)} />
                  <Row label="Gender" value={capital(p.gender)} />
                  <Row label="Marital status" value={capital(p.maritalStatus)} />
                  <Row label="Address" value={p.address} />
                  <Row label="Emergency contact" value={`${p.emergencyName} (${p.emergencyRelation}), ${p.emergencyPhone}`} />
                  {isHr ? <PrivateDetails userId={p.userId} /> : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { padding: isWeb ? 24 : 16, paddingBottom: 60, gap: 12 },
  nativeHeader: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  heading: { fontSize: 22, fontWeight: "600", color: colors.text },
  card: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  person: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 },
  personText: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, lineHeight: 22, fontWeight: "600", color: colors.text },
  details: { padding: 16, borderTopWidth: 1, borderTopColor: colors.border, gap: 10 },
  row: { flexDirection: "row", gap: 16 },
  rowLabel: { width: 140, fontSize: 13, lineHeight: 20, color: colors.muted },
  meta: { fontSize: 13, lineHeight: 20, color: colors.muted },
  rowValue: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20, color: colors.text },
  privateHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 },
  section: { fontSize: 14, fontWeight: "600", color: colors.text },
  link: { fontSize: 13, fontWeight: "600", color: colors.primary },
});

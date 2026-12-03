import { useCallback, useEffect, useState } from "react";
import { isWeb } from "../../../src/constants/layout";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../../src/constants/colors";
import Screen from "../../../src/components/layout/Screen";
import AppDialog from "../../../src/components/ui/AppDialog";
import PremiumButton from "../../../src/components/ui/PremiumButton";
import PremiumInput from "../../../src/components/ui/PremiumInput";
import { useAuth } from "../../../src/context/AuthContext";
import { supabase } from "../../../src/lib/supabase";
import { Role } from "../../../src/types/task";
import { goBack } from "../../../src/navigation/goBack";
import { isEmailDomain } from "../../../supabase/functions/_shared/joining";

const ROLE_OPTIONS: { key: Role; label: string }[] = [
  { key: "employee", label: "Employee" },
  { key: "hr", label: "HR" },
  { key: "manager", label: "Manager" },
];

interface InviteRow {
  id: string;
  email: string | null;
  role: Role;
  token: string;
  expires_at: string;
  created_at: string;
}

export default function InviteEmployeesScreen() {
  const { profile, company } = useAuth();
  const allowed = profile?.role === "manager" || profile?.role === "hr";

  const [loading, setLoading] = useState(true);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("employee");
  const [domain, setDomain] = useState("");
  const [generating, setGenerating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{
    title: string; message: string; copyText?: string;
    confirmText?: string; confirmStyle?: "default" | "destructive"; onConfirm?: () => void;
  } | null>(null);

  const loadInvites = useCallback(async () => {
    if (!company) return;
    const { data, error } = await supabase
      .from("invites")
      .select("id, email, role, token, expires_at, created_at")
      .eq("company_id", company.id)
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });

    if (!error && data) setInvites(data as InviteRow[]);
    setLoading(false);
  }, [company]);

  useEffect(() => {
    if (!profile) return;
    if (!allowed) {
      goBack("/(app)/(tabs)/more");
      return;
    }
    loadInvites();
    if (!company) return;
    supabase
      .from("company_settings")
      .select("email_domain")
      .eq("company_id", company.id)
      .maybeSingle()
      .then(({ data }) => setDomain((data?.email_domain as string | null) ?? ""));
  }, [profile?.id, allowed, company, loadInvites]);

  if (!profile || !allowed || !company) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  const saveDomain = async (value: string) => {
    const { data, error } = await supabase
      .from("company_settings")
      .update({ email_domain: value })
      .eq("company_id", company.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (data.length > 0) return;
    const { error: insertError } = await supabase
      .from("company_settings")
      .insert({ company_id: company.id, created_by: profile.id, email_domain: value });
    if (insertError) throw new Error(insertError.message);
  };

  const handleGenerate = async () => {
    const emailDomain = domain.trim().toLowerCase().replace(/^@/, "");
    if (!isEmailDomain(emailDomain)) {
      setDialog({ title: "Company email domain", message: "Enter the domain for login emails, like yourcompany.com." });
      return;
    }
    setGenerating(true);
    try {
      await saveDomain(emailDomain);
      setDomain(emailDomain);
      const { data, error } = await supabase
        .from("invites")
        .insert({
          company_id: company.id,
          email: email.trim() || null,
          role,
          invited_by: profile.id,
        })
        .select("token")
        .single();

      if (error || !data) throw new Error(error?.message ?? "Could not generate the invite.");

      // Falls back to the address this web app is open at.
      const origin =
        process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/$/, "") ||
        (isWeb ? window.location.origin : "https://tejovex.app");
      const link = `${origin}/join?token=${data.token}`;
      setEmail("");
      setRole("employee");
      await loadInvites();
      setDialog({ title: "Invite link generated", message: link, copyText: link });
    } catch (error) {
      setDialog({
        title: "Could not generate invite",
        message: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setGenerating(false);
    }
  };

  const confirmRevoke = (invite: InviteRow) => {
    setDialog({
      title: "Revoke invite",
      message: invite.email
        ? `Revoke the invite sent to ${invite.email}?`
        : "Revoke this invite link? Anyone holding it will no longer be able to use it.",
      confirmText: "Revoke",
      confirmStyle: "destructive",
      onConfirm: () => handleRevoke(invite.id),
    });
  };

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    try {
      const { error } = await supabase.from("invites").delete().eq("id", id);
      if (error) throw error;
      await loadInvites();
    } catch (error) {
      setDialog({
        title: "Could not revoke invite",
        message: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <Screen edges={["bottom"]}>
      <FlatList
        data={invites}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            {isWeb ? null : (
            <Pressable
              style={styles.backBtn}
              onPress={() => goBack("/(app)/(tabs)/more")}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </Pressable>
            )}

            {isWeb ? null : <Text style={styles.heading}>Invite Employees</Text>}
            <Text style={styles.subheading}>
              Share the link with a new joiner. They fill in their details and get their login for {company.name}.
            </Text>

            <Text style={styles.label}>Company email domain</Text>
            <PremiumInput
              value={domain}
              onChangeText={setDomain}
              placeholder="yourcompany.com"
              autoCapitalize="none"
            />
            <Text style={styles.hint}>Login emails are made from it. Use a domain your company owns.</Text>

            <Text style={styles.label}>Their personal email (optional)</Text>
            <PremiumInput
              value={email}
              onChangeText={setEmail}
              placeholder="person@example.com"
              autoCapitalize="none"
              keyboardType="email-address"
            />

            <Text style={styles.label}>Role</Text>
            <View style={styles.roleToggle}>
              {ROLE_OPTIONS.map((option) => {
                const active = role === option.key;
                return (
                  <Pressable
                    key={option.key}
                    style={[styles.roleOption, active && styles.roleOptionActive]}
                    onPress={() => setRole(option.key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.roleLabel, active && styles.roleLabelActive]}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <PremiumButton
              label="Generate Invite Link"
              onPress={handleGenerate}
              loading={generating}
              style={styles.generateButton}
            />

            <View style={styles.divider} />

            <Text style={styles.sectionTitle}>Pending invites</Text>

            {loading && <ActivityIndicator color={colors.primary} style={styles.loader} />}
            {!loading && invites.length === 0 && (
              <Text style={styles.emptyText}>No pending invites.</Text>
            )}
          </>
        }
        renderItem={({ item }) => (
          <View style={styles.inviteRow}>
            <View style={styles.inviteInfo}>
              <Text style={styles.inviteEmail}>{item.email ?? "Anyone with link"}</Text>
              <Text style={styles.inviteMeta}>
                {ROLE_OPTIONS.find((o) => o.key === item.role)?.label ?? item.role} · Expires{" "}
                {new Date(item.expires_at).toLocaleDateString()}
              </Text>
            </View>
            <Pressable
              style={styles.revokeBtn}
              onPress={() => confirmRevoke(item)}
              disabled={revokingId === item.id}
              accessibilityRole="button"
              accessibilityLabel={`Revoke invite${item.email ? ` for ${item.email}` : ""}`}
            >
              {revokingId === item.id ? (
                <ActivityIndicator color={colors.danger} size="small" />
              ) : (
                <Text style={styles.revokeText}>Revoke</Text>
              )}
            </Pressable>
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
        copyText={dialog?.copyText}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 48 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  backBtn: {
    marginBottom: 4,
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  heading: { fontSize: 22, fontWeight: "600", color: colors.text, marginTop: 8 },
  subheading: { fontSize: 14, color: colors.muted, marginTop: 6, marginBottom: 24, lineHeight: 20 },
  label: { fontSize: 14, fontWeight: "600", color: colors.text, marginTop: 14, marginBottom: 6 },
  hint: { fontSize: 12, color: colors.muted, marginTop: 6 },
  roleToggle: {
    flexDirection: "row",
    backgroundColor: colors.backgroundAlt,
    borderRadius: 8,
    padding: 4,
  },
  roleOption: {
    flex: 1,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 8,
    alignItems: "center",
  },
  roleOptionActive: { backgroundColor: colors.primary },
  roleLabel: { fontSize: 13, fontWeight: "600", color: colors.muted },
  roleLabelActive: { color: colors.white },
  generateButton: { marginTop: 20 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 28 },
  sectionTitle: { fontSize: 15, fontWeight: "600", color: colors.text, marginBottom: 12 },
  loader: { marginTop: 12 },
  emptyText: { fontSize: 14, color: colors.muted },
  inviteRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 12,
  },
  inviteInfo: { flex: 1 },
  inviteEmail: { fontSize: 15, fontWeight: "600", color: colors.text },
  inviteMeta: { fontSize: 13, color: colors.muted, marginTop: 2 },
  revokeBtn: { paddingHorizontal: 12, paddingVertical: 8, minHeight: 44, justifyContent: "center" },
  revokeText: { fontSize: 14, fontWeight: "600", color: colors.danger },
});

import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { colors } from "../constants/colors";
import { useAuth } from "../context/AuthContext";
import { acceptInvite, parseInviteToken } from "../utils/invite";
import AuthSplitLayout from "./layout/AuthSplitLayout";
import Screen from "./layout/Screen";
import AppDialog from "./ui/AppDialog";
import PremiumButton from "./ui/PremiumButton";
import PremiumInput from "./ui/PremiumInput";

/**
 * Shown instead of the app to a signed-in account that belongs to no company
 * (its invite was never applied). Nothing in the app can load without one.
 */
export default function JoinCompany() {
  const { session, refreshProfile, signOut } = useAuth();
  const [invite, setInvite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleJoin = async () => {
    const token = parseInviteToken(invite);
    if (!session || !token) {
      setError("Paste your invite link first.");
      return;
    }
    setSubmitting(true);
    try {
      await acceptInvite(token, session.user.id);
      await refreshProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen edges={["top", "bottom"]} hideTopBar>
      <AuthSplitLayout>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Finish joining your company</Text>
          <Text style={styles.subtitle}>
            Your account isn&apos;t linked to a company yet. Paste the invite link from HR or your manager.
          </Text>
          <Text style={styles.label}>Invite link</Text>
          <PremiumInput
            value={invite}
            onChangeText={setInvite}
            placeholder="Paste your invite link"
            autoCapitalize="none"
          />
          <PremiumButton label="Join company" onPress={handleJoin} loading={submitting} style={styles.button} />
          <Pressable style={styles.linkBtn} onPress={signOut} accessibilityRole="button">
            <Text style={styles.linkText}>Sign out</Text>
          </Pressable>
        </ScrollView>
      </AuthSplitLayout>
      <AppDialog
        visible={!!error}
        title="Could not join"
        message={error ?? ""}
        onDismiss={() => setError(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: "center", padding: 24, width: "100%", maxWidth: 428, alignSelf: "center" },
  title: { fontSize: 24, lineHeight: 32, fontWeight: "600", color: colors.text },
  subtitle: { fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 4 },
  label: { fontSize: 13, fontWeight: "600", color: colors.text, marginTop: 20, marginBottom: 6 },
  button: { marginTop: 20 },
  linkBtn: { marginTop: 12, minHeight: 44, alignItems: "center", justifyContent: "center" },
  linkText: { color: colors.primary, fontWeight: "600" },
});

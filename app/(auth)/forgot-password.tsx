import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { colors } from "../../src/constants/colors";
import { supabase } from "../../src/lib/supabase";
import Screen from "../../src/components/layout/Screen";
import AuthSplitLayout from "../../src/components/layout/AuthSplitLayout";
import TejovexLogo from "../../src/components/brand/TejovexLogo";
import PremiumInput from "../../src/components/ui/PremiumInput";
import PremiumButton from "../../src/components/ui/PremiumButton";
import AppDialog from "../../src/components/ui/AppDialog";

/** Asks for an email link. Opened from that link, it sets the new password. */
export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [dialog, setDialog] = useState<{ title: string; message: string; done?: boolean } | null>(null);

  const toSignIn = () => router.replace("/(auth)/sign-in");

  const submit = async () => {
    if (token ? password.length < 6 : !email.trim()) {
      setDialog({
        title: "Check your details",
        message: token ? "Password must be at least 6 characters." : "Enter your email.",
      });
      return;
    }
    if (token && password !== confirm) {
      setDialog({ title: "Passwords don't match", message: "Please re-enter matching passwords." });
      return;
    }

    setSubmitting(true);
    const { data, error } = await supabase.functions.invoke("forgot-password", {
      body: token ? { token, password } : { email },
    });
    setSubmitting(false);

    if (error || !data?.ok) {
      setDialog({ title: "That didn't work", message: data?.message ?? "Please try again." });
    } else if (token) {
      setDialog({ title: "Password changed", message: "Sign in with your new password.", done: true });
    } else {
      setDialog({
        title: "Check your email",
        message: "If that login exists, we've sent a link to choose a new password. It goes to your personal email if you gave one when you joined.",
        done: true,
      });
    }
  };

  return (
    <Screen edges={["top", "bottom"]} hideTopBar>
      <AuthSplitLayout>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <TejovexLogo variant="full" size={44} style={styles.logo} />
          <Text style={styles.title}>{token ? "Choose a new password" : "Forgot password"}</Text>

          {token ? (
            <>
              <Text style={styles.label}>New password</Text>
              <PremiumInput value={password} onChangeText={setPassword} placeholder="At least 6 characters" secureTextEntry />
              <Text style={styles.label}>Confirm password</Text>
              <PremiumInput value={confirm} onChangeText={setConfirm} placeholder="Re-enter the password" secureTextEntry />
            </>
          ) : (
            <>
              <Text style={styles.label}>Login email</Text>
              <PremiumInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </>
          )}

          <PremiumButton
            label={token ? "Save password" : "Email me a link"}
            onPress={submit}
            loading={submitting}
            style={styles.button}
          />
          <Pressable style={styles.linkBtn} onPress={toSignIn} accessibilityRole="button">
            <Text style={styles.linkText}>Back to sign in</Text>
          </Pressable>
        </ScrollView>
      </AuthSplitLayout>

      <AppDialog
        visible={!!dialog}
        title={dialog?.title ?? ""}
        message={dialog?.message ?? ""}
        onDismiss={() => {
          setDialog(null);
          if (dialog?.done) toSignIn();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, flexGrow: 1, justifyContent: "center", width: "100%", maxWidth: 428, alignSelf: "center" },
  logo: { marginBottom: 24, marginLeft: -8 },
  title: { fontSize: 24, lineHeight: 32, fontWeight: "600", color: colors.text, marginBottom: 8 },
  label: { fontSize: 13, fontWeight: "600", color: colors.text, marginTop: 14, marginBottom: 6 },
  button: { marginTop: 26 },
  linkBtn: { marginTop: 22, minHeight: 44, alignItems: "center", justifyContent: "center" },
  linkText: { color: colors.primary, fontWeight: "600" },
});

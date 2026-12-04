import { useEffect, useState } from "react";
import { Animated, Text, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Link, useRouter } from "expo-router";
import { useAuth } from "../../src/context/AuthContext";
import { colors } from "../../src/constants/colors";
import { surfaces } from "../../src/constants/surfaces";
import { isWeb } from "../../src/constants/layout";
import Screen from "../../src/components/layout/Screen";
import AuthSplitLayout from "../../src/components/layout/AuthSplitLayout";
import TejovexLogo from "../../src/components/brand/TejovexLogo";
import AIHeroRobot from "../../src/components/brand/AIHeroRobot";
import PremiumInput from "../../src/components/ui/PremiumInput";
import PremiumButton from "../../src/components/ui/PremiumButton";
import AppDialog from "../../src/components/ui/AppDialog";
import { parseInviteToken } from "../../src/utils/invite";

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type SignupMode = "create" | "join";

export default function SignUpScreen() {
  const { signUp } = useAuth();
  const router = useRouter();
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 500, useNativeDriver: true }).start();
  }, [fade]);

  const [mode, setMode] = useState<SignupMode>("create");
  const [companyName, setCompanyName] = useState("");
  const [inviteToken, setInviteToken] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [dialog, setDialog] = useState<{ title: string; message: string; onOk?: () => void } | null>(null);
  const dismissDialog = () => { const cb = dialog?.onOk; setDialog(null); cb?.(); };

  // Joining has its own form; all it needs from here is the invite.
  const handleContinue = () => {
    const token = parseInviteToken(inviteToken);
    if (!token) {
      setDialog({ title: "Missing invite link", message: "Please paste your invite link." });
      return;
    }
    router.push({ pathname: "/join", params: { token } });
  };

  const handleSignUp = async () => {
    if (!companyName.trim()) {
      setDialog({ title: "Missing company name", message: "Please enter your company's name." });
      return;
    }
    if (!fullName.trim()) {
      setDialog({ title: "Missing name", message: "Please enter your full name." });
      return;
    }
    if (!emailRegex.test(email.trim())) {
      setDialog({ title: "Invalid email", message: "Please enter a valid email address." });
      return;
    }
    if (password.length < 6) {
      setDialog({ title: "Weak password", message: "Password must be at least 6 characters." });
      return;
    }
    if (password !== confirmPassword) {
      setDialog({ title: "Passwords don't match", message: "Please re-enter matching passwords." });
      return;
    }

    setSubmitting(true);
    try {
      const { needsEmailConfirmation } = await signUp(
        fullName.trim(),
        email.trim(),
        password,
        phone.trim(),
        whatsappNumber.trim(),
        companyName.trim()
      );

      if (needsEmailConfirmation) {
        setDialog({
          title: "Check your email",
          message: "Check your email to confirm your account.",
          onOk: () => router.replace("/(auth)/sign-in"),
        });
      }
    } catch (error) {
      setDialog({ title: "Sign up failed", message: error instanceof Error ? error.message : "Please try again." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen edges={["top", "bottom"]} hideTopBar>
      <AuthSplitLayout>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Animated.View style={{ opacity: fade, alignItems: isWeb ? "flex-start" : "center" }}>
          <TejovexLogo variant="full" size={40} style={styles.logo} />
          {isWeb ? null : <AIHeroRobot size={110} />}
        </Animated.View>

        <Text style={styles.title}>Create account</Text>
        <Text style={styles.subtitle}>
          {mode === "create" ? "You'll be the manager of your new company" : "Join your team with an invite link"}
        </Text>

        <View style={styles.toggle}>
          <Pressable
            style={[styles.toggleOption, mode === "create" && styles.toggleOptionActive]}
            onPress={() => setMode("create")}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === "create" }}
          >
            <Text style={[styles.toggleLabel, mode === "create" && styles.toggleLabelActive]}>
              Create a company
            </Text>
          </Pressable>
          <Pressable
            style={[styles.toggleOption, mode === "join" && styles.toggleOptionActive]}
            onPress={() => setMode("join")}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === "join" }}
          >
            <Text style={[styles.toggleLabel, mode === "join" && styles.toggleLabelActive]}>
              Join with invite link
            </Text>
          </Pressable>
        </View>

        {mode === "create" ? (
          <>
            <Text style={styles.label}>Company name</Text>
            <PremiumInput value={companyName} onChangeText={setCompanyName} placeholder="Acme Inc." />
          </>
        ) : (
          <>
            <Text style={styles.label}>Invite link</Text>
            <PremiumInput
              value={inviteToken}
              onChangeText={setInviteToken}
              placeholder="Paste your invite link or token"
              autoCapitalize="none"
            />
            <PremiumButton label="Continue" onPress={handleContinue} style={{ marginTop: 20 }} />
          </>
        )}

        {mode === "create" ? (
          <>
        <Text style={styles.label}>Full name</Text>
        <PremiumInput value={fullName} onChangeText={setFullName} placeholder="Jane Doe" />

        <Text style={styles.label}>Email</Text>
        <PremiumInput
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          autoCapitalize="none"
          keyboardType="email-address"
        />

        <Text style={styles.label}>Phone number</Text>
        <PremiumInput
          value={phone}
          onChangeText={setPhone}
          placeholder="9876543210"
          keyboardType="phone-pad"
        />

        <Text style={styles.label}>WhatsApp number</Text>
        <PremiumInput
          value={whatsappNumber}
          onChangeText={setWhatsappNumber}
          placeholder="9876543210 (if different from phone)"
          keyboardType="phone-pad"
        />
        <Text style={styles.hint}>
          Only HR or your manager can change these later — enter them carefully.
        </Text>

        <Text style={styles.label}>Password</Text>
        <PremiumInput
          value={password}
          onChangeText={setPassword}
          placeholder="At least 6 characters"
          secureTextEntry
        />

        <Text style={styles.label}>Confirm password</Text>
        <PremiumInput
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Re-enter your password"
          secureTextEntry
        />

        <PremiumButton
          label="Create account"
          onPress={handleSignUp}
          loading={submitting}
          accessibilityLabel="Sign up"
          style={{ marginTop: 26 }}
        />
          </>
        ) : null}

        <Link href="/(auth)/sign-in" asChild>
          <Pressable style={styles.linkBtn}>
            <Text style={styles.linkText}>Already have an account? Sign in</Text>
          </Pressable>
        </Link>
      </ScrollView>
      </AuthSplitLayout>

      <AppDialog
        visible={!!dialog}
        title={dialog?.title ?? ""}
        message={dialog?.message ?? ""}
        onDismiss={dismissDialog}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 24, paddingBottom: 40, width: "100%", maxWidth: 428, alignSelf: "center" },
  logo: { marginTop: isWeb ? 24 : 0, marginBottom: isWeb ? 24 : 4, marginLeft: isWeb ? -8 : 0 },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: "600",
    color: colors.text,
    textAlign: isWeb ? "left" : "center",
  },
  subtitle: {
    fontSize: 14,
    color: colors.muted,
    textAlign: isWeb ? "left" : "center",
    marginBottom: 10,
  },
  toggle: {
    flexDirection: "row",
    ...surfaces.pressed,
    borderRadius: 10,
    padding: 3,
    marginTop: 8,
  },
  toggleOption: {
    flex: 1,
    paddingVertical: 10,
    minHeight: 40,
    justifyContent: "center",
    borderRadius: 6,
    alignItems: "center",
  },
  toggleOptionActive: { ...surfaces.raisedSmall },
  toggleLabel: { fontSize: 13, fontWeight: "600", color: colors.muted },
  toggleLabelActive: { color: colors.text },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.text,
    marginTop: 14,
    marginBottom: 6,
  },
  hint: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 6,
  },
  linkBtn: { marginTop: 22, alignItems: "center", minHeight: 44, justifyContent: "center" },
  linkText: {
    textAlign: "center",
    color: colors.primary,
    fontWeight: "600",
  },
});

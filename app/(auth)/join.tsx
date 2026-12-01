import { useEffect, useState } from "react";
import { ActivityIndicator, Animated, Text, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Link, useRouter, useLocalSearchParams } from "expo-router";
import { useAuth } from "../../src/context/AuthContext";
import { colors } from "../../src/constants/colors";
import { supabase } from "../../src/lib/supabase";
import Screen from "../../src/components/layout/Screen";
import TejovexLogo from "../../src/components/brand/TejovexLogo";
import AIHeroRobot from "../../src/components/brand/AIHeroRobot";
import PremiumInput from "../../src/components/ui/PremiumInput";
import PremiumButton from "../../src/components/ui/PremiumButton";
import AppDialog from "../../src/components/ui/AppDialog";

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type InvitePreview = { companyName: string; role: string; email: string | null };

export default function JoinScreen() {
  const { signUp } = useAuth();
  const router = useRouter();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 500, useNativeDriver: true }).start();
  }, [fade]);

  const [checking, setChecking] = useState(true);
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [invalid, setInvalid] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [dialog, setDialog] = useState<{ title: string; message: string; onOk?: () => void } | null>(null);
  const dismissDialog = () => { const cb = dialog?.onOk; setDialog(null); cb?.(); };

  useEffect(() => {
    const check = async () => {
      if (!token) {
        setInvalid(true);
        setChecking(false);
        return;
      }

      const { data, error } = await supabase.functions.invoke("lookup-invite", {
        body: { token },
      });

      if (error || !data?.ok) {
        setInvalid(true);
      } else {
        setInvite({ companyName: data.company_name, role: data.role, email: data.email });
        if (data.email) setEmail(data.email);
      }
      setChecking(false);
    };
    check();
  }, [token]);

  const handleJoin = async () => {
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
        undefined,
        token
      );

      if (needsEmailConfirmation) {
        setDialog({
          title: "Check your email",
          message: "Check your email to confirm your account.",
          onOk: () => router.replace("/(auth)/sign-in"),
        });
      }
      // Else: the session is already active and (app)/_layout's own
      // session+profile effect takes over, same as sign-up.tsx — navigating
      // here too would race it.
    } catch (error) {
      setDialog({ title: "Could not join", message: error instanceof Error ? error.message : "Please try again." });
    } finally {
      setSubmitting(false);
    }
  };

  const roleLabel = (role: string) => (role === "hr" ? "HR" : role === "manager" ? "Manager" : "Employee");

  if (checking) {
    return (
      <Screen edges={["top", "bottom"]}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  if (invalid) {
    return (
      <Screen edges={["top", "bottom"]}>
        <View style={styles.center} />
        <AppDialog
          visible
          title="Invalid invite"
          message="This invite link is invalid or has expired."
          okText="Back to Sign In"
          onDismiss={() => router.replace("/(auth)/sign-in")}
        />
      </Screen>
    );
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Animated.View style={{ opacity: fade, alignItems: "center" }}>
          <TejovexLogo variant="full" size={40} style={styles.logo} />
          <AIHeroRobot size={110} />
        </Animated.View>

        <Text style={styles.title}>You're invited</Text>
        <Text style={styles.subtitle}>
          Join {invite?.companyName} as {roleLabel(invite?.role ?? "employee")}
        </Text>

        <Text style={styles.label}>Full name</Text>
        <PremiumInput value={fullName} onChangeText={setFullName} placeholder="Jane Doe" />

        <Text style={styles.label}>Email</Text>
        <PremiumInput
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          autoCapitalize="none"
          keyboardType="email-address"
          editable={!invite?.email}
        />

        <Text style={styles.label}>Phone number</Text>
        <PremiumInput value={phone} onChangeText={setPhone} placeholder="9876543210" keyboardType="phone-pad" />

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
        <PremiumInput value={password} onChangeText={setPassword} placeholder="At least 6 characters" secureTextEntry />

        <Text style={styles.label}>Confirm password</Text>
        <PremiumInput value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Re-enter your password" secureTextEntry />

        <PremiumButton
          label="Join"
          onPress={handleJoin}
          loading={submitting}
          accessibilityLabel="Join"
          style={{ marginTop: 26 }}
        />

        <Link href="/(auth)/sign-in" asChild>
          <Pressable style={styles.linkBtn}>
            <Text style={styles.linkText}>Already have an account? Sign in</Text>
          </Pressable>
        </Link>
      </ScrollView>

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
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { padding: 24, paddingTop: 8, paddingBottom: 40 },
  logo: { marginBottom: 4 },
  title: {
    fontSize: 26,
    fontWeight: "700",
    color: colors.text,
    textAlign: "center",
    marginTop: 6,
  },
  subtitle: {
    fontSize: 15,
    color: colors.muted,
    textAlign: "center",
    marginBottom: 10,
  },
  label: {
    fontSize: 14,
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

import { useEffect, useState } from "react";
import {
  Animated,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
} from "react-native";
import { Link } from "expo-router";
import { useAuth } from "../../src/context/AuthContext";
import { colors } from "../../src/constants/colors";
import { isWeb } from "../../src/constants/layout";
import Screen from "../../src/components/layout/Screen";
import AuthSplitLayout from "../../src/components/layout/AuthSplitLayout";
import TejovexLogo from "../../src/components/brand/TejovexLogo";
import AIHeroRobot from "../../src/components/brand/AIHeroRobot";
import PremiumInput from "../../src/components/ui/PremiumInput";
import PremiumButton from "../../src/components/ui/PremiumButton";
import AppDialog from "../../src/components/ui/AppDialog";

export default function SignInScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [fade] = useState(() => new Animated.Value(0));
  const [dialog, setDialog] = useState<{ title: string; message: string } | null>(null);

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 500, useNativeDriver: true }).start();
  }, [fade]);

  const handleSignIn = async () => {
    if (!email.trim() || !password) {
      setDialog({ title: "Missing information", message: "Enter your email and password." });
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
    } catch (error) {
      setDialog({ title: "Sign in failed", message: error instanceof Error ? error.message : "Please try again." });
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
            <TejovexLogo variant="full" size={44} style={styles.logo} />
            {isWeb ? null : <AIHeroRobot size={130} />}
          </Animated.View>

          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>Sign in to continue</Text>

          <Text style={styles.label}>Email</Text>
          <PremiumInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <Text style={styles.label}>Password</Text>
          <PremiumInput
            value={password}
            onChangeText={setPassword}
            placeholder="Your password"
            secureTextEntry
          />

          <Link href="/(auth)/forgot-password" asChild>
            <Pressable style={styles.forgotBtn}>
              <Text style={styles.linkText}>Forgot password?</Text>
            </Pressable>
          </Link>

          <PremiumButton
            label="Sign in"
            onPress={handleSignIn}
            loading={submitting}
            accessibilityLabel="Sign in"
            style={{ marginTop: 10 }}
          />

          <Link href="/(auth)/sign-up" asChild>
            <Pressable style={styles.linkBtn}>
              <Text style={styles.linkText}>New here? Create an account</Text>
            </Pressable>
          </Link>
        </ScrollView>
      </AuthSplitLayout>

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
  scroll: { flex: 1 },
  content: { padding: 24, flexGrow: 1, justifyContent: "center", width: "100%", maxWidth: 428, alignSelf: "center" },
  logo: { marginBottom: 24, marginLeft: isWeb ? -8 : 0 },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: "600",
    color: colors.text,
    textAlign: isWeb ? "left" : "center",
  },
  subtitle: {
    fontSize: 15,
    color: colors.muted,
    textAlign: isWeb ? "left" : "center",
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.text,
    marginTop: 14,
    marginBottom: 6,
  },
  forgotBtn: { alignSelf: "flex-end", minHeight: 44, justifyContent: "center" },
  linkBtn: { marginTop: 22, alignItems: "center", minHeight: 44, justifyContent: "center" },
  linkText: {
    textAlign: "center",
    color: colors.primary,
    fontWeight: "600",
  },
});

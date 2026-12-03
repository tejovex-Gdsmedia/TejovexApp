import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInputProps, View } from "react-native";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { colors } from "../../src/constants/colors";
import { isWeb } from "../../src/constants/layout";
import { supabase } from "../../src/lib/supabase";
import AuthSplitLayout from "../../src/components/layout/AuthSplitLayout";
import Screen from "../../src/components/layout/Screen";
import TejovexLogo from "../../src/components/brand/TejovexLogo";
import AppDialog from "../../src/components/ui/AppDialog";
import DatePicker from "../../src/components/ui/DatePicker";
import PremiumButton from "../../src/components/ui/PremiumButton";
import PremiumInput from "../../src/components/ui/PremiumInput";
import { webData } from "../../src/web/globalStyles";
import {
  cleanJoiningForm,
  EMPTY_JOINING_FORM,
  JoiningForm,
  joiningFormError,
} from "../../supabase/functions/_shared/joining";

interface Login {
  email: string;
  password: string;
  emailed: boolean;
  personalEmail: string;
}

const ROLE_LABELS: Record<string, string> = { hr: "HR", manager: "Manager", employee: "Employee" };

/** The joining form an invited person fills in; submitting it returns their login. */
export default function JoinScreen() {
  const router = useRouter();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [checking, setChecking] = useState(true);
  const [invite, setInvite] = useState<{ companyName: string; role: string; email: string | null } | null>(null);
  const [form, setForm] = useState<JoiningForm>(EMPTY_JOINING_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [login, setLogin] = useState<Login | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const check = async () => {
      if (token) {
        const { data } = await supabase.functions.invoke("lookup-invite", { body: { token } });
        if (data?.ok) {
          setInvite({ companyName: data.company_name, role: data.role, email: data.email });
          if (data.email) setForm((f) => ({ ...f, personalEmail: data.email }));
        }
      }
      setChecking(false);
    };
    check();
  }, [token]);

  const set = (key: keyof JoiningForm) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  const handleSubmit = async () => {
    const clean = cleanJoiningForm({ ...form });
    const problem = joiningFormError(clean);
    if (problem) {
      setError(problem);
      return;
    }
    setSubmitting(true);
    try {
      const { data, error: fnError } = await supabase.functions.invoke("complete-joining", {
        body: { token, form: clean },
      });
      if (fnError || !data?.ok) throw new Error(data?.message ?? "Could not submit your details. Please try again.");
      setLogin(data as Login);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (checking || !invite) {
    return (
      <Screen edges={["top", "bottom"]} hideTopBar>
        <View style={styles.center}>{checking ? <ActivityIndicator color={colors.primary} /> : null}</View>
        <AppDialog
          visible={!checking}
          title="Invalid invite"
          message="This invite link is invalid, already used or expired. Ask HR or your manager for a new one."
          okText="Back to sign in"
          onDismiss={() => router.replace("/(auth)/sign-in")}
        />
      </Screen>
    );
  }

  const field = (key: keyof JoiningForm, label: string, props?: TextInputProps) => (
    <View>
      <Text style={styles.label}>{label}</Text>
      <PremiumInput value={form[key]} onChangeText={set(key)} accessibilityLabel={label} {...props} />
    </View>
  );

  const choice = (key: keyof JoiningForm, label: string, options: [string, string][]) => (
    <View>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.choices}>
        {options.map(([value, text]) => {
          const selected = form[key] === value;
          return (
            <Pressable
              key={value}
              style={[styles.choice, selected && styles.choiceOn]}
              onPress={() => set(key)(value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              {...webData({ hover: "quiet" })}
            >
              <Text style={[styles.choiceText, selected && styles.choiceTextOn]}>{text}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <Screen edges={["top", "bottom"]} hideTopBar>
      <AuthSplitLayout>
        {login ? (
          <ScrollView key="login" contentContainerStyle={[styles.content, styles.contentCentered]}>
            <Text style={styles.title}>Your login is ready</Text>
            <Text style={styles.subtitle}>
              {login.emailed
                ? `We also emailed it to ${login.personalEmail}.`
                : "We couldn't email it to you, so save it before you leave this page."}
            </Text>
            <View style={styles.loginCard}>
              <Text style={styles.loginLabel}>Email</Text>
              <Text style={styles.loginValue} selectable>{login.email}</Text>
              <Text style={[styles.loginLabel, styles.loginGap]}>Temporary password</Text>
              <Text style={styles.loginValue} selectable>{login.password}</Text>
            </View>
            <PremiumButton
              label={copied ? "Copied" : "Copy login"}
              variant="outline"
              onPress={async () => {
                await Clipboard.setStringAsync(`Email: ${login.email}\nPassword: ${login.password}`);
                setCopied(true);
              }}
              style={styles.copy}
            />
            <PremiumButton label="Go to sign in" onPress={() => router.replace("/(auth)/sign-in")} style={styles.next} />
            <Text style={styles.hint}>You&apos;ll choose your own password when you first sign in.</Text>
          </ScrollView>
        ) : (
          <ScrollView key="form" contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <TejovexLogo variant="full" size={40} style={styles.logo} />
            <Text style={styles.title}>Join {invite.companyName}</Text>
            <Text style={styles.subtitle}>
              You&apos;re joining as {ROLE_LABELS[invite.role] ?? "Employee"}. Fill in your details to get your login.
            </Text>

            <Text style={styles.section}>About you</Text>
            {field("fullName", "Full name", { autoComplete: "name" })}
            {field("personalEmail", "Personal email", {
              autoCapitalize: "none", keyboardType: "email-address", editable: !invite.email,
            })}
            {field("phone", "Phone number", { keyboardType: "phone-pad" })}
            {field("whatsappNumber", "WhatsApp number (if different)", { keyboardType: "phone-pad" })}
            {isWeb ? (
              <View>
                <Text style={styles.label}>Date of birth</Text>
                <DatePicker
                  mode="date"
                  value={form.dateOfBirth ? new Date(form.dateOfBirth) : new Date(new Date().setHours(12))}
                  onChange={(_e, date) => date && set("dateOfBirth")(date.toISOString().slice(0, 10))}
                />
              </View>
            ) : (
              field("dateOfBirth", "Date of birth", { placeholder: "YYYY-MM-DD" })
            )}
            {choice("gender", "Gender", [["female", "Female"], ["male", "Male"], ["other", "Other"]])}
            {choice("maritalStatus", "Marital status", [["single", "Single"], ["married", "Married"]])}

            <Text style={styles.section}>Address and emergency contact</Text>
            {field("address", "Address", { multiline: true, style: styles.multiline })}
            {field("emergencyName", "Emergency contact name")}
            {field("emergencyRelation", "Relation to you")}
            {field("emergencyPhone", "Emergency contact phone", { keyboardType: "phone-pad" })}

            <Text style={styles.section}>Identity documents</Text>
            <Text style={styles.hint}>Only HR can see these and your bank details.</Text>
            {field("pan", "PAN", { autoCapitalize: "characters", placeholder: "ABCDE1234F" })}
            {field("aadhaar", "Aadhaar number", { keyboardType: "number-pad" })}
            {field("uan", "UAN (if you have one)", { keyboardType: "number-pad" })}

            <Text style={styles.section}>Bank account for salary</Text>
            {field("accountHolder", "Account holder name")}
            {field("accountNumber", "Account number", { keyboardType: "number-pad" })}
            {field("ifsc", "IFSC", { autoCapitalize: "characters", placeholder: "HDFC0001234" })}

            <PremiumButton label="Submit and get login" onPress={handleSubmit} loading={submitting} style={styles.submit} />
            <Link href="/(auth)/sign-in" asChild>
              <Pressable style={styles.linkBtn}>
                <Text style={styles.linkText}>Already have an account? Sign in</Text>
              </Pressable>
            </Link>
          </ScrollView>
        )}
      </AuthSplitLayout>

      <AppDialog
        visible={!!error}
        title="Details not submitted"
        message={error ?? ""}
        onDismiss={() => setError(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { padding: 24, paddingBottom: 40, width: "100%", maxWidth: 468, alignSelf: "center" },
  contentCentered: { flexGrow: 1, justifyContent: "center" },
  logo: { marginTop: isWeb ? 24 : 0, marginBottom: 24, marginLeft: -8 },
  title: { fontSize: 24, lineHeight: 32, fontWeight: "600", color: colors.text },
  subtitle: { fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 4 },
  section: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: colors.text, marginTop: 32 },
  label: { fontSize: 13, fontWeight: "600", color: colors.text, marginTop: 14, marginBottom: 6 },
  hint: { fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 6 },
  multiline: { minHeight: 80, textAlignVertical: "top" },
  choices: { flexDirection: "row", gap: 8 },
  choice: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
  },
  choiceOn: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  choiceText: { fontSize: 14, color: colors.text },
  choiceTextOn: { color: colors.primary, fontWeight: "600" },
  submit: { marginTop: 32 },
  linkBtn: { marginTop: 12, minHeight: 44, alignItems: "center", justifyContent: "center" },
  linkText: { color: colors.primary, fontWeight: "600" },
  loginCard: {
    marginTop: 20,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  loginLabel: { fontSize: 13, color: colors.muted },
  loginGap: { marginTop: 12 },
  loginValue: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: colors.text },
  copy: { marginTop: 20 },
  next: { marginTop: 12 },
});

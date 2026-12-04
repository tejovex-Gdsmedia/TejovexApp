import { useEffect, useState } from "react";
import { isWeb } from "../../../src/constants/layout";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../../src/constants/colors";
import Screen from "../../../src/components/layout/Screen";
import AppDialog from "../../../src/components/ui/AppDialog";
import PremiumButton from "../../../src/components/ui/PremiumButton";
import PremiumInput from "../../../src/components/ui/PremiumInput";
import { useAuth } from "../../../src/context/AuthContext";
import { supabase } from "../../../src/lib/supabase";
import { goBack } from "../../../src/navigation/goBack";

const TEMPLATE_FIELDS: { key: string; label: string }[] = [
  { key: "task_assigned", label: "Template ID: Task Assigned" },
  { key: "task_reminder", label: "Template ID: Task Reminder" },
  { key: "leave_approved", label: "Template ID: Leave Approved" },
  { key: "leave_rejected", label: "Template ID: Leave Rejected" },
  { key: "test_message", label: "Template ID: Test Message" },
];

export default function WhatsAppSettingsScreen() {
  const { profile, company } = useAuth();
  const allowed = profile?.role === "manager" || profile?.role === "hr";

  const [loading, setLoading] = useState(true);
  const [apiKey, setApiKey] = useState("");
  const [countryCode, setCountryCode] = useState("+91");
  const [templateIds, setTemplateIds] = useState<Record<string, string>>({});
  const [testNumber, setTestNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [dialog, setDialog] = useState<{ title: string; message: string } | null>(null);

  useEffect(() => {
    if (!profile) return;
    if (!allowed) {
      goBack("/(app)/(tabs)/more");
      return;
    }
    if (!company) return;

    const load = async () => {
      try {
        const { data } = await supabase
          .from("company_settings")
          .select("whatsapp_api_key, default_country_code, template_ids")
          .eq("company_id", company.id)
          .maybeSingle();
        if (data) {
          setApiKey(data.whatsapp_api_key ?? "");
          setCountryCode(data.default_country_code ?? "+91");
          setTemplateIds((data.template_ids as Record<string, string> | null) ?? {});
        }
      } catch {
        // No row yet — leave fields blank/default
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [profile?.id, allowed, company]);

  if (!profile || !allowed || !company) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </Screen>
    );
  }

  const handleSave = async () => {
    setSaving(true);
    try {
      const { error } = await supabase.from("company_settings").upsert(
        {
          company_id: company.id,
          created_by: profile.id,
          whatsapp_api_key: apiKey.trim(),
          default_country_code: countryCode.trim() || "+91",
          template_ids: templateIds,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "company_id" }
      );
      if (error) throw error;
      setDialog({ title: "Saved", message: "WhatsApp settings have been saved." });
    } catch (error) {
      setDialog({
        title: "Could not save",
        message: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!testNumber.trim()) {
      setDialog({ title: "Enter a number", message: "Enter a WhatsApp number to send the test message to." });
      return;
    }
    setTesting(true);
    try {
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ whatsapp_number: testNumber.trim() })
        .eq("id", profile.id);
      if (profileError) throw new Error(`Could not save your WhatsApp number: ${profileError.message}`);

      // Call the function directly (not the fire-and-forget sendWhatsApp
      // helper) so this screen can actually show what AutomateChats said.
      const { data, error } = await supabase.functions.invoke("send-whatsapp", {
        // The Test Message template ID currently points at the
        // task_assigned template ({{1}} = task title, {{2}} = due date),
        // so send 2 variables to match until a dedicated template exists.
        body: { user_id: profile.id, template_name: "test_message", variables: ["Test message", "Today"] },
      });

      if (error) {
        // FunctionsHttpError's own .message is a generic "non-2xx" string —
        // the real detail is in the response body the function returned.
        const ctx = (error as { context?: Response }).context;
        const detail = ctx ? await ctx.text().catch(() => null) : null;
        throw new Error(detail || error.message);
      }

      if (data?.reason === "not_configured") {
        setDialog({
          title: "Not configured",
          message: "Save your API key and the Test Message template ID first, and make sure your WhatsApp number was saved.",
        });
      } else if (data?.ok === false) {
        setDialog({
          title: "AutomateChats rejected the message",
          message: `Sent: ${JSON.stringify(data?.sent)}\n\n${JSON.stringify(data?.result ?? data, null, 2)}`,
        });
      } else {
        setDialog({ title: "Test message sent", message: "Check the WhatsApp number for the test message." });
      }
    } catch (error) {
      setDialog({
        title: "Could not send test",
        message: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Screen edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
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

        {isWeb ? null : <Text style={styles.heading}>WhatsApp Notifications</Text>}
        <Text style={styles.subheading}>
          Connect AutomateChats so task and leave updates go out over WhatsApp.
        </Text>

        {loading ? (
          <ActivityIndicator color={colors.primary} style={styles.loader} />
        ) : (
          <>
            <Text style={styles.label}>TejovexChats API Key</Text>
            <PremiumInput
              value={apiKey}
              onChangeText={setApiKey}
              placeholder="Enter API key"
              secureTextEntry
              autoCapitalize="none"
            />

            <Text style={styles.label}>Default Country Code</Text>
            <PremiumInput
              value={countryCode}
              onChangeText={setCountryCode}
              placeholder="e.g. +91"
              autoCapitalize="none"
              keyboardType="phone-pad"
            />

            {TEMPLATE_FIELDS.map(({ key, label }) => (
              <View key={key}>
                <Text style={styles.label}>{label}</Text>
                <PremiumInput
                  value={templateIds[key] ?? ""}
                  onChangeText={(text) => setTemplateIds((prev) => ({ ...prev, [key]: text }))}
                  placeholder="Template UUID from AutomateChats"
                  autoCapitalize="none"
                />
              </View>
            ))}

            <PremiumButton label="Save" onPress={handleSave} loading={saving} style={styles.saveButton} />

            <View style={styles.divider} />

            <Text style={styles.sectionTitle}>Send a test message</Text>
            <Text style={styles.label}>Your WhatsApp number</Text>
            <PremiumInput
              value={testNumber}
              onChangeText={setTestNumber}
              placeholder="e.g. 9876543210"
              keyboardType="phone-pad"
            />

            <PremiumButton
              label="Send test message"
              onPress={handleTest}
              loading={testing}
              variant="outline"
              style={styles.saveButton}
            />
          </>
        )}
      </ScrollView>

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
  loader: { marginTop: 24 },
  label: { fontSize: 14, fontWeight: "600", color: colors.text, marginTop: 14, marginBottom: 6 },
  saveButton: { marginTop: 20 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 28 },
  sectionTitle: { fontSize: 15, fontWeight: "600", color: colors.text, marginBottom: 4 },
});

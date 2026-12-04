import { useEffect, useState } from "react";
import { isWeb } from "../../../src/constants/layout";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../../src/constants/colors";
import { surfaces } from "../../../src/constants/surfaces";
import Screen from "../../../src/components/layout/Screen";
import AppDialog from "../../../src/components/ui/AppDialog";
import PremiumButton from "../../../src/components/ui/PremiumButton";
import PremiumInput from "../../../src/components/ui/PremiumInput";
import { useAuth } from "../../../src/context/AuthContext";
import { supabase } from "../../../src/lib/supabase";
import { goBack } from "../../../src/navigation/goBack";

export default function WebAccessSettingsScreen() {
  const { profile, company } = useAuth();
  const allowed = profile?.role === "manager" || profile?.role === "hr";

  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(false);
  const [allowlistText, setAllowlistText] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [bufferMeters, setBufferMeters] = useState("150");
  const [currentIp, setCurrentIp] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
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
          .select("web_login_enabled, web_login_ip_allowlist, web_login_ipqs_api_key, web_geofence_buffer_meters")
          .eq("company_id", company.id)
          .maybeSingle();
        if (isWeb) {
          const { data: access } = await supabase.rpc("check_web_access");
          setCurrentIp(access?.ip ?? null);
        }
        if (data) {
          setEnabled(!!data.web_login_enabled);
          setAllowlistText(((data.web_login_ip_allowlist as string[] | null) ?? []).join("\n"));
          setApiKey(data.web_login_ipqs_api_key ?? "");
          setBufferMeters(String(data.web_geofence_buffer_meters ?? 150));
        }
      } catch {
        // No row yet — leave defaults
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

  const allowlist = allowlistText
    .split(/[\n,]/)
    .map((ip) => ip.trim())
    .filter(Boolean);

  const handleSave = async () => {
    setSaving(true);
    try {
      const buffer = Math.max(0, parseInt(bufferMeters, 10) || 150);

      const { error } = await supabase.from("company_settings").upsert(
        {
          company_id: company.id,
          created_by: profile.id,
          web_login_enabled: enabled,
          web_login_ip_allowlist: allowlist,
          web_login_ipqs_api_key: apiKey.trim() || null,
          web_geofence_buffer_meters: buffer,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "company_id" }
      );
      if (error) throw error;
      setDialog({ title: "Saved", message: "Web access settings have been saved." });
    } catch (error) {
      setDialog({
        title: "Could not save",
        message: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setSaving(false);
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

        {isWeb ? null : <Text style={styles.heading}>Web Access</Text>}
        <Text style={styles.subheading}>
          Let people sign in and check in on the website only from the office internet. The phone app isn&apos;t
          affected.
        </Text>

        {loading ? (
          <ActivityIndicator color={colors.primary} style={styles.loader} />
        ) : (
          <>
            <Text style={styles.label}>Status</Text>
            <View style={styles.chipRow}>
              {[false, true].map((value) => (
                <Pressable
                  key={String(value)}
                  onPress={() => setEnabled(value)}
                  style={[styles.chip, enabled === value && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, enabled === value && styles.chipTextSelected]}>
                    {value ? "Enabled" : "Disabled"}
                  </Text>
                </Pressable>
              ))}
            </View>
            {!enabled && (
              <Text style={styles.hint}>
                While this is off, anyone can sign in to the website from anywhere, but nobody can check in or out
                on it.
              </Text>
            )}

            <Text style={styles.label}>Allowed office IP addresses</Text>
            <Text style={styles.hint}>
              One per line. Use the office&apos;s public static IP, not one starting with 192.168 or 10. Without an
              address here, only people working from home can check in on the website.
            </Text>
            <PremiumInput
              value={allowlistText}
              onChangeText={setAllowlistText}
              placeholder={"203.0.113.10\n203.0.113.11"}
              autoCapitalize="none"
              multiline
              style={styles.multiline}
            />
            {currentIp ? (
              <View style={styles.ipRow}>
                <Text style={styles.ipText}>This computer&apos;s address is {currentIp}</Text>
                {allowlist.includes(currentIp) ? null : (
                  <Pressable onPress={() => setAllowlistText([...allowlist, currentIp].join("\n"))} accessibilityRole="button">
                    <Text style={styles.ipAdd}>Add it</Text>
                  </Pressable>
                )}
              </View>
            ) : null}

            <Text style={styles.label}>Geofence buffer (meters)</Text>
            <Text style={styles.hint}>
              Only used at sign-in when no office IP address is saved. People must be at least this close to the
              office.
            </Text>
            <PremiumInput
              value={bufferMeters}
              onChangeText={setBufferMeters}
              placeholder="150"
              keyboardType="number-pad"
            />

            <Text style={styles.label}>IPQualityScore API Key</Text>
            <Text style={styles.hint}>Blocks VPN and proxy sign-ins that don&apos;t come from an office IP address. Leave empty to skip.</Text>
            <PremiumInput
              value={apiKey}
              onChangeText={setApiKey}
              placeholder="Enter API key"
              secureTextEntry
              autoCapitalize="none"
            />

            <PremiumButton label="Save" onPress={handleSave} loading={saving} style={styles.saveButton} />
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
  hint: { fontSize: 12, color: colors.muted, marginBottom: 8, lineHeight: 17 },
  multiline: { minHeight: 90, textAlignVertical: "top", paddingTop: 12 },
  ipRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8 },
  ipText: { fontSize: 13, lineHeight: 18, color: colors.text },
  ipAdd: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: colors.primary },
  saveButton: { marginTop: 20 },
  chipRow: { flexDirection: "row", gap: 10 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    ...surfaces.raisedSmall,
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, fontWeight: "600", color: colors.text },
  chipTextSelected: { color: colors.white },
});

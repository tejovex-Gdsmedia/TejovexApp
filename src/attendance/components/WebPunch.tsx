import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors } from "../../constants/colors";
import AppDialog from "../../components/ui/AppDialog";
import PremiumButton from "../../components/ui/PremiumButton";
import { goBack } from "../../navigation/goBack";
import { recordPunch } from "../api";
import { PunchType } from "../types";

/** Check in or out on the website. The server only accepts it from the office internet. */
export default function WebPunch({ type, workMode }: { type: PunchType; workMode?: "office" | "wfh" }) {
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = type === "check_in" ? "Check in" : "Check out";

  const handlePress = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const result = await recordPunch({ type, method: "web" });
      if (result.ok) setDone(true);
      else setError(result.message ?? "Please try again.");
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>{label} for today</Text>
      <Text style={styles.subheading}>
        {workMode === "wfh"
          ? "You're set to work from home, so you can do this from any connection."
          : "You need to be on the office Wi-Fi or network."}
      </Text>
      <PremiumButton label={label} onPress={handlePress} loading={submitting} />
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      <AppDialog
        visible={done}
        title={type === "check_in" ? "Checked in" : "Checked out"}
        message={`Your ${type === "check_in" ? "check-in" : "check-out"} has been recorded.`}
        onDismiss={() => {
          setDone(false);
          goBack("/(app)/attendance");
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: "100%", maxWidth: 420, padding: 20 },
  heading: { fontSize: 22, fontWeight: "600", color: colors.text },
  subheading: { fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 6, marginBottom: 20 },
  error: { fontSize: 14, lineHeight: 20, color: colors.danger, marginTop: 14 },
});

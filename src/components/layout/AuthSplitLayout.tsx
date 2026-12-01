import { ReactNode } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { colors } from "../../constants/colors";
import AIHeroRobot from "../brand/AIHeroRobot";

// Below this, there isn't room for a side panel next to the form (and on
// native this never applies at all — phones stay exactly as they were).
const BREAKPOINT = 860;

const FEATURES = [
  "Delegate and track tasks across your whole team",
  "GPS + biometric attendance, zero paperwork",
  "Leave, regularization, and approvals in one place",
];

interface AuthSplitLayoutProps {
  children: ReactNode;
}

/**
 * Desktop-web-only split layout for the sign-in/sign-up screens: a branded
 * panel beside the existing form, in the spirit of the AutomateChats-style
 * reference the user gave. On mobile (any platform) or a narrow web window
 * it renders only `children` — the auth screens' own layout is unchanged
 * there, exactly as before this component existed.
 */
export default function AuthSplitLayout({ children }: AuthSplitLayoutProps) {
  const { width } = useWindowDimensions();
  const showPanel = Platform.OS === "web" && width >= BREAKPOINT;

  if (!showPanel) {
    return <>{children}</>;
  }

  return (
    <View style={styles.row}>
      <View style={styles.panel}>
        <View style={styles.halo}>
          <AIHeroRobot size={110} />
        </View>

        <Text style={styles.tagline}>Your Business.{"\n"}Running Intelligently.</Text>
        <Text style={styles.sub}>
          Tejovex TaskManager keeps tasks, attendance, and your whole team in sync — built on Tejovex AI.
        </Text>

        <View style={styles.features}>
          {FEATURES.map((feature) => (
            <View key={feature} style={styles.featureRow}>
              <View style={styles.bullet} />
              <Text style={styles.featureText}>{feature}</Text>
            </View>
          ))}
        </View>

        <Pressable onPress={() => Linking.openURL("https://tejovexai.in")} accessibilityRole="link">
          <Text style={styles.footerLink}>tejovexai.in</Text>
        </Pressable>
      </View>

      <View style={styles.formSide}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: "row" },
  panel: {
    width: 420,
    backgroundColor: colors.primaryDeep,
    paddingHorizontal: 40,
    paddingVertical: 48,
    justifyContent: "center",
  },
  halo: {
    alignSelf: "center",
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 32,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  tagline: {
    color: colors.white,
    fontSize: 28,
    fontWeight: "800",
    textAlign: "center",
    lineHeight: 34,
    marginBottom: 14,
  },
  sub: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 32,
  },
  features: { gap: 14 },
  featureRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.white, marginTop: 6 },
  featureText: { color: "rgba(255,255,255,0.92)", fontSize: 13, lineHeight: 19, flex: 1 },
  footerLink: {
    color: "rgba(255,255,255,0.65)",
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 36,
  },
  formSide: { flex: 1 },
});

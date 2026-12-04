import { ReactNode } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { colors } from "../../constants/colors";
import { shadows } from "../../constants/surfaces";
import { webData } from "../../web/globalStyles";
import Facet from "../brand/Facet";

// Below this, there isn't room for a side panel next to the form (and on
// native this never applies at all — phones stay exactly as they were).
const BREAKPOINT = 860;

interface AuthSplitLayoutProps {
  children: ReactNode;
}

/**
 * Desktop-web-only split layout for the sign-in/sign-up screens: a branded
 * panel beside the existing form. On mobile (any platform) or a narrow web window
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
      <View style={styles.panel} {...webData({ onDeep: "" })}>
        <Facet width={380} height={330} />
        <View style={styles.copy}>
          <Text style={styles.tagline}>Who is in, what is due, what needs a decision.</Text>
          <Text style={styles.sub}>Tasks, attendance and leave for your whole company, in one place.</Text>
        </View>
        <Pressable onPress={() => Linking.openURL("https://tejovexai.in")} accessibilityRole="link" style={styles.footer}>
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
    width: "42%",
    maxWidth: 620,
    margin: 24,
    padding: 48,
    borderRadius: 24,
    boxShadow: shadows.onColor,
    justifyContent: "flex-end",
    backgroundColor: colors.primaryDeep,
    overflow: "hidden",
  },
  copy: { maxWidth: 420 },
  tagline: { color: colors.white, fontSize: 36, lineHeight: 44, fontWeight: "600", letterSpacing: -0.7 },
  sub: { color: colors.onDeepMuted, fontSize: 16, lineHeight: 24, marginTop: 16 },
  footer: { alignSelf: "flex-start", marginTop: 40 },
  footerLink: { color: colors.onDeepMuted, fontSize: 13, fontWeight: "600" },
  formSide: { flex: 1, backgroundColor: colors.card },
});

import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { colors } from "../../constants/colors";
import { shadows } from "../../constants/surfaces";

const ICON = require("../../../assets/brand/tejovex-icon.webp");
const FULL = require("../../../assets/brand/tejovex-logo-full.webp");

interface TejovexLogoProps {
  /** "icon": standalone mark only, for use inside the authenticated app.
   *  "full": mark + wordmark + tagline, for the auth / sign-up experience. */
  variant: "icon" | "full";
  size?: number;
  style?: object;
}

/**
 * Official Tejovex brand mark. Always renders the supplied asset directly —
 * never redraw, recolor or distort it.
 */
export default function TejovexLogo({ variant, size = 72, style }: TejovexLogoProps) {
  if (variant === "icon") {
    return (
      <View style={[{ width: size, height: size }, style]}>
        <Image source={ICON} style={StyleSheet.absoluteFill} contentFit="contain" />
      </View>
    );
  }

  return (
    <View style={[styles.plate, style]}>
      <Image source={FULL} style={{ width: size * 2.6, height: size }} contentFit="contain" />
    </View>
  );
}

const styles = StyleSheet.create({
  // The full logo has a white background of its own, so it sits on a white plate.
  plate: { alignSelf: "flex-start", padding: 6, borderRadius: 14, backgroundColor: colors.white, boxShadow: shadows.raisedSmall },
});

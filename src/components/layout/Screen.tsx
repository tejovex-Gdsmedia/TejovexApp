import { ReactNode, useCallback, useState } from "react";
import { StyleSheet, View, ViewStyle } from "react-native";
import { useFocusEffect, usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "../../constants/colors";
import { isWeb } from "../../constants/layout";
import { pageMeta } from "../../navigation/routes";
import { webData } from "../../web/globalStyles";
import TejovexWatermark from "../brand/TejovexWatermark";
import TopBar from "./TopBar";

interface ScreenProps {
  children: ReactNode;
  /** Apply bottom inset padding. Skip on screens sitting above a tab bar,
   *  which already reserves safe-area space for itself. */
  edges?: ("top" | "bottom")[];
  /** Native only; the web layout has no watermark. */
  watermark?: boolean;
  style?: ViewStyle;
  /** Set true only on auth/onboarding screens that should not show the TopBar. */
  hideTopBar?: boolean;
}

export default function Screen({
  children,
  edges = ["top"],
  watermark = true,
  style,
  hideTopBar = false,
}: ScreenProps) {
  const insets = useSafeAreaInsets();

  // Always apply top inset when showing the TopBar so it doesn't overlap the status bar.
  const paddingTop = !hideTopBar || edges.includes("top") ? insets.top : 0;

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop,
          paddingBottom: edges.includes("bottom") ? insets.bottom : 0,
        },
        style,
      ]}
    >
      {watermark && !isWeb ? <TejovexWatermark /> : null}
      {!hideTopBar && <TopBar />}
      {isWeb ? <WebPage full={hideTopBar}>{children}</WebPage> : children}
    </View>
  );
}

/** Sets the page's reading width and plays the page transition on focus. */
function WebPage({ children, full }: { children: ReactNode; full: boolean }) {
  // Screens stay mounted under later ones, so the width is fixed at the
  // route this screen was opened on.
  const pathname = usePathname();
  const [routeWidth] = useState(() => pageMeta(pathname).width ?? "wide");
  // Auth and onboarding screens can appear at any address, e.g. /home.
  const width = full ? "full" : routeWidth;
  const [enter, setEnter] = useState<"a" | "b">("a");

  useFocusEffect(
    useCallback(() => {
      setEnter((prev) => (prev === "a" ? "b" : "a"));
    }, [])
  );

  return (
    <View style={styles.page} {...webData({ page: width, enter })}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  page: { flex: 1, minHeight: 0 },
});

import { Platform, useWindowDimensions } from "react-native";

/** From this width up, the web app shows the sidebar instead of the bottom bar. */
export const DESKTOP_BREAKPOINT = 1024;
export const SIDEBAR_WIDTH = 232;

export const isWeb = Platform.OS === "web";

/** True only in a browser window wide enough for the sidebar; always false on native. */
export function useIsDesktopWeb(): boolean {
  const { width } = useWindowDimensions();
  return isWeb && width >= DESKTOP_BREAKPOINT;
}

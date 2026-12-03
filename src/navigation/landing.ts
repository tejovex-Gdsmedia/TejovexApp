import { Href } from "expo-router";
import { isWeb } from "../constants/layout";

// The address the web app was opened at, so a reload or bookmark returns to
// that page instead of Home. Always null on native.
let openedAt: string | null =
  isWeb && typeof window !== "undefined" && !/^\/(sign-in|sign-up|join)?$/.test(window.location.pathname)
    ? window.location.pathname + window.location.search
    : null;

/**
 * Where a signed-in user lands. Both the root layout and (app)/index ask for
 * it, because the layout remounts while the session settles and either one
 * can run last.
 */
export function landingRoute(): Href {
  return (openedAt ?? "/(app)/home") as Href;
}

/** Once the app has settled, later redirects go to Home as usual. */
export function forgetOpenedAt() {
  openedAt = null;
}

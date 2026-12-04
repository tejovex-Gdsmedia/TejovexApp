import { Status, Priority } from "../types/task";

// Tejovex palette. The page and everything on it share one colour; the shadows
// in surfaces.ts give things their shape.
export const colors = {
  background: "#E4E9F0",
  backgroundAlt: "#DAE0EA",
  card: "#E4E9F0",
  shadowDark: "#B8BEC9",
  shadowLight: "#FFFFFF",
  text: "#141B33",
  muted: "#546078",
  border: "#CDD4DF", // decorative hairlines
  borderStrong: "#7C89A0", // edges that carry meaning: inputs, checkboxes
  primary: "#0B69BD",
  primaryHover: "#095597",
  primaryTint: "#DCEAF7",
  primaryDeep: "#13227A", // punch panel and sign-in panel only
  onDeepMuted: "#C3D0F5", // supporting text on primaryDeep
  sky: "#00A3F5", // facets/progress on primaryDeep, never text on white
  accent: "#E11D2E", // the logo's red point: unread counts, never errors
  lavender: "#EEEAFB",
  white: "#FFFFFF",
  success: "#046C4E",
  successTint: "#D0EDE1",
  warning: "#9A4508",
  warningTint: "#F8E3C4",
  danger: "#B91C1C",
  dangerTint: "#FAD5D5",
  scrim: "rgba(20, 27, 51, 0.45)",
  status: {
    pending: "#546078",
    in_progress: "#9A4508",
    complete: "#046C4E",
  } as Record<Status, string>,
  priority: {
    low: "#046C4E",
    medium: "#9A4508",
    high: "#B91C1C",
  } as Record<Priority, string>,
};

import { Status, Priority } from "../types/task";

// Tejovex palette. Same names and values as the published Tejovex Design
// System tokens; every text/ground pair below clears WCAG AA (4.5:1).
export const colors = {
  background: "#F5F7FA",
  backgroundAlt: "#EAEEF5",
  card: "#FFFFFF",
  text: "#141B33",
  muted: "#546078",
  border: "#DEE4ED", // decorative hairlines
  borderStrong: "#7C89A0", // edges that carry meaning: inputs, checkboxes
  primary: "#0B69BD",
  primaryHover: "#095597",
  primaryTint: "#E4F0FB",
  primaryDeep: "#13227A", // punch panel and sign-in panel only
  onDeepMuted: "#C3D0F5", // supporting text on primaryDeep
  sky: "#00A3F5", // facets/progress on primaryDeep, never text on white
  accent: "#E11D2E", // the logo's red point: unread counts, never errors
  lavender: "#EEEAFB",
  white: "#FFFFFF",
  success: "#046C4E",
  successTint: "#E0F3EA",
  warning: "#9A4508",
  warningTint: "#FCEFDC",
  danger: "#B91C1C",
  dangerTint: "#FCE8E8",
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

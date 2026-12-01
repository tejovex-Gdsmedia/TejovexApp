// The app is mobile-first (Expo Router, bottom tabs), so on a real desktop
// browser window its screens would otherwise stretch edge-to-edge with
// everything sized for a phone. app/_layout.tsx caps the whole app to this
// width on web instead — a normal desktop dashboard width (not a phone-
// width column) so layouts/icons read at a proper size, same as this
// reference's own content area. Same navigation/screens as mobile, just not
// stretched past a sane width on a big monitor.
export const WEB_MAX_WIDTH = 1440;

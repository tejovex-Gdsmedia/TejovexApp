import { Platform } from "react-native";
import { colors } from "../constants/colors";

// Hover, focus, press and page transitions for the web build. They live in
// one stylesheet because React Native styles can't express :hover,
// :focus-visible or prefers-reduced-motion, and because it lets every
// existing screen pick them up without being rewritten.
const EASE = "cubic-bezier(0.2, 0, 0, 1)";

const css = `
html body [class*="css-"] {
  font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif;
}
body { background: ${colors.background}; -webkit-font-smoothing: antialiased; }
* { scrollbar-width: thin; scrollbar-color: ${colors.border} transparent; }
input, textarea { outline: none; }
:focus-visible:not(input):not(textarea) { outline: 2px solid ${colors.primary}; outline-offset: 2px; }
[data-on-deep] :focus-visible { outline-color: ${colors.white}; }

[role="button"], [role="tab"], [role="link"], a, input, textarea, [data-hover] {
  transition: background-color 140ms ${EASE}, border-color 140ms ${EASE}, color 140ms ${EASE},
    filter 140ms ${EASE}, transform 140ms ${EASE};
}
@media (hover: hover) {
  [role="button"]:not([data-hover]):not([aria-disabled="true"]):hover { filter: brightness(0.95); }
  [data-hover="row"]:hover { background-color: ${colors.background}; }
  [data-hover="quiet"]:hover { background-color: ${colors.backgroundAlt}; }
  [data-hover="primary"]:hover { background-color: ${colors.primaryHover}; }
  [data-hover="danger"]:hover { background-color: ${colors.dangerTint}; }
  [data-hover="check"]:hover { border-color: ${colors.success}; background-color: ${colors.successTint}; }
  [data-hover="link"]:hover { text-decoration: underline; }
}
[role="button"]:not([data-hover="row"]):not([aria-disabled="true"]):active { transform: scale(0.98); }

/* Two identical keyframes: swapping the name restarts the animation when a
   kept-mounted tab is focused again. */
@keyframes page-a { from { opacity: 0; transform: translateY(6px); } }
@keyframes page-b { from { opacity: 0; transform: translateY(6px); } }
[data-enter="a"] { animation: page-a 220ms ${EASE} backwards; }
[data-enter="b"] { animation: page-b 220ms ${EASE} backwards; }

@keyframes pop { from { opacity: 0; transform: scale(0.98); } }
[data-pop] { animation: pop 160ms ${EASE} backwards; }

@keyframes grow { from { transform: scaleX(0); } }
[data-grow] { transform-origin: left; animation: grow 500ms ${EASE} backwards; }

@keyframes pulse { 50% { opacity: 0.45; } }
[data-skeleton] { animation: pulse 1.4s ease-in-out infinite; }

/* Keep page content at a readable width while the whole page still scrolls. */
[data-page="wide"] > div:not([data-centered]) > div:not([role="button"]) { width: 100%; max-width: 1200px; margin-left: auto; margin-right: auto; }
[data-page="narrow"] > div:not([data-centered]) > div:not([role="button"]) { width: 100%; max-width: 760px; margin-left: auto; margin-right: auto; }

/* List items drawn as one table instead of a stack of separate boxes. */
[data-row] { border-radius: 0 !important; margin-bottom: -1px !important; }
div:first-child > [data-row], :not(:has(> [data-row])) + div > [data-row] { border-top-left-radius: 12px !important; border-top-right-radius: 12px !important; }
div:not(:has(+ div > [data-row])) > [data-row] { border-bottom-left-radius: 12px !important; border-bottom-right-radius: 12px !important; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;

const STYLE_ID = "tejovex-web-styles";

if (Platform.OS === "web" && typeof document !== "undefined") {
  const existing = document.getElementById(STYLE_ID);
  const tag = existing ?? document.createElement("style");
  tag.id = STYLE_ID;
  tag.textContent = css;
  if (!existing) document.head.appendChild(tag);
}

/** data-* attributes the stylesheet above hooks into. A no-op on native. */
export function webData(data: Record<string, string>): object {
  return Platform.OS === "web" ? { dataSet: data } : {};
}

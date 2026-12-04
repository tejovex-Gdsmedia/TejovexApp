import { ViewStyle } from "react-native";
import { colors } from "./colors";

// Neumorphism: everything is the same colour as the page, and paired light and
// dark shadows make it look raised out of it or pressed into it.
const { shadowDark: dark, shadowLight: light } = colors;

export const shadows = {
  raised: `5px 5px 12px ${dark}, -5px -5px 12px ${light}`,
  raisedSmall: `3px 3px 7px ${dark}, -3px -3px 7px ${light}`,
  pressed: `inset 2px 2px 6px ${dark}, inset -2px -2px 6px ${light}`,
  /** Coloured buttons and panels, where a full white edge would glow. */
  onColor: `4px 4px 10px ${dark}, -2px -2px 8px rgba(255, 255, 255, 0.6)`,
  /** Menus and dialogs that sit above the page. */
  floating: "0px 12px 32px rgba(20, 27, 51, 0.28)",
};

// The border is invisible until a selected or error style colours it.
const base: ViewStyle = { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.card };

export const surfaces = {
  /** Cards and panels. */
  raised: { ...base, boxShadow: shadows.raised } as ViewStyle,
  /** Buttons, chips and other small controls. */
  raisedSmall: { ...base, boxShadow: shadows.raisedSmall } as ViewStyle,
  /** Fields, selected items, and anything set into a card. */
  pressed: { ...base, boxShadow: shadows.pressed } as ViewStyle,
};

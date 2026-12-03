import { useState } from "react";
import { GestureResponderEvent, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../constants/colors";
import { webData } from "../../web/globalStyles";

const MENU_WIDTH = 220;
const TRIGGER_HEIGHT = 38;

interface FilterSelectProps<T extends string | null> {
  /** Shown while nothing is selected, and read out by screen readers. */
  label: string;
  value: T;
  options: { value: T; label: string; dotColor?: string }[];
  onChange: (value: T) => void;
  /** Highlights the trigger; defaults to "a value is chosen". */
  active?: boolean;
}

export default function FilterSelect<T extends string | null>({
  label,
  value,
  options,
  onChange,
  active = value !== null,
}: FilterSelectProps<T>) {
  const [anchor, setAnchor] = useState<{ top: number; left: number } | null>(null);
  const window = useWindowDimensions();
  const selected = value === null ? undefined : options.find((o) => o.value === value);

  const open = (e: GestureResponderEvent) => {
    // The trigger's own corner. Browsers report it directly; on native it is
    // derived from the touch, since measureInWindow is unreliable on this RN version.
    const el = e.currentTarget as unknown as { getBoundingClientRect?: () => { left: number; bottom: number } };
    const rect = el.getBoundingClientRect?.();
    const { pageX, pageY, locationX, locationY } = e.nativeEvent;
    const left = rect ? rect.left : pageX - locationX;
    const top = rect ? rect.bottom : pageY - locationY + TRIGGER_HEIGHT;
    setAnchor({ top: top + 6, left: Math.max(12, Math.min(left, window.width - MENU_WIDTH - 12)) });
  };
  const close = () => setAnchor(null);

  return (
    <>
      <Pressable
        style={[styles.trigger, active && styles.triggerActive]}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`Filter by ${label.toLowerCase()}${selected ? `, ${selected.label}` : ""}`}
        accessibilityState={{ expanded: !!anchor }}
      >
        <Text style={[styles.triggerText, active && styles.activeText]} numberOfLines={1}>{selected?.label ?? label}</Text>
        <Ionicons name="chevron-down" size={14} color={active ? colors.primary : colors.muted} />
      </Pressable>

      <Modal visible={!!anchor} transparent animationType="none" statusBarTranslucent onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close menu">
          <View
            style={[styles.menu, anchor, { maxHeight: Math.max(160, window.height - (anchor?.top ?? 0) - 16) }]}
            {...webData({ pop: "" })}
          >
            <ScrollView>
              {options.map((option) => {
                const isSelected = option.value === value;
                return (
                  <Pressable
                    key={option.value ?? "all"}
                    style={styles.item}
                    onPress={() => {
                      onChange(option.value);
                      close();
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    {...webData({ hover: "quiet" })}
                  >
                    {option.dotColor ? <View style={[styles.dot, { backgroundColor: option.dotColor }]} /> : null}
                    <Text style={[styles.itemText, isSelected && styles.activeText]} numberOfLines={1}>{option.label}</Text>
                    {isSelected ? <Ionicons name="checkmark" size={16} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: TRIGGER_HEIGHT,
    maxWidth: 200,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  triggerActive: { backgroundColor: colors.primaryTint, borderColor: colors.primaryTint },
  triggerText: { flexShrink: 1, fontSize: 13, fontWeight: "600", color: colors.text },
  activeText: { color: colors.primary },
  backdrop: { flex: 1 },
  menu: {
    position: "absolute",
    width: MENU_WIDTH,
    padding: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    shadowColor: colors.primaryDeep,
    shadowOpacity: 0.16,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  item: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 38, paddingHorizontal: 10, borderRadius: 8 },
  itemText: { flex: 1, fontSize: 13, fontWeight: "600", color: colors.text },
  dot: { width: 8, height: 8, borderRadius: 4 },
});

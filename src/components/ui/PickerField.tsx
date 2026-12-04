import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../constants/colors";
import { shadows, surfaces } from "../../constants/surfaces";
import { webData } from "../../web/globalStyles";
import Avatar from "./Avatar";
import PremiumButton from "./PremiumButton";
import PremiumInput from "./PremiumInput";

interface PickerOption {
  value: string;
  label: string;
  /** Set (even to null) to show the person's picture or initials. */
  avatarUrl?: string | null;
}

interface PickerFieldProps {
  label: string;
  placeholder: string;
  options: PickerOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  /** Choose several; otherwise the list closes after one. */
  multiple?: boolean;
  /** Lets the person use what they typed when it isn't in the list. */
  allowNew?: boolean;
}

/** A form field that opens a searchable list. */
export default function PickerField({
  label, placeholder, options, selected, onChange, multiple = false, allowNew = false,
}: PickerFieldProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const text = selected
    .filter(Boolean)
    .map((value) => options.find((o) => o.value === value)?.label ?? value)
    .join(", ");
  const typed = search.trim();
  const visible = options.filter((o) => o.label.toLowerCase().includes(typed.toLowerCase()));
  const canAdd = allowNew && !!typed && !options.some((o) => o.label.toLowerCase() === typed.toLowerCase());

  const close = () => {
    setOpen(false);
    setSearch("");
  };
  const choose = (value: string) => {
    if (multiple) {
      onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
      return;
    }
    onChange([value]);
    close();
  };

  return (
    <>
      <Pressable
        style={styles.field}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${text || "none chosen"}`}
      >
        <Text style={[styles.fieldText, !text && styles.placeholder]} numberOfLines={2}>{text || placeholder}</Text>
        <Ionicons name="chevron-down" size={18} color={colors.muted} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
        <View style={styles.screen}>
          <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close list" />
          <View style={styles.sheet}>
            <Text style={styles.title}>{label}</Text>
            <PremiumInput
              value={search}
              onChangeText={setSearch}
              placeholder={allowNew ? "Search or type a new one" : "Search"}
              accessibilityLabel={`Search ${label.toLowerCase()}`}
            />
            <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
              {canAdd ? (
                <Pressable style={styles.item} onPress={() => choose(typed)} accessibilityRole="button" {...webData({ hover: "quiet" })}>
                  <Ionicons name="add" size={20} color={colors.primary} />
                  <Text style={[styles.itemText, styles.itemTextOn]} numberOfLines={1}>Use “{typed}”</Text>
                </Pressable>
              ) : null}
              {visible.map((o) => {
                const on = selected.includes(o.value);
                return (
                  <Pressable
                    key={o.value}
                    style={styles.item}
                    onPress={() => choose(o.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    {...webData({ hover: "quiet" })}
                  >
                    {o.avatarUrl !== undefined ? <Avatar name={o.label} avatarUrl={o.avatarUrl} size={28} /> : null}
                    <Text style={[styles.itemText, on && styles.itemTextOn]} numberOfLines={1}>{o.label}</Text>
                    {on ? <Ionicons name="checkmark" size={20} color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
              {visible.length === 0 && !canAdd ? <Text style={styles.empty}>No matches.</Text> : null}
            </ScrollView>
            {multiple ? <PremiumButton label="Done" onPress={close} style={styles.done} /> : null}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    ...surfaces.pressed,
  },
  fieldText: { flex: 1, fontSize: 15, color: colors.text },
  placeholder: { color: colors.muted },
  // Near the top, so the phone's keyboard doesn't cover the list.
  screen: { flex: 1, alignItems: "center", paddingTop: 72, paddingHorizontal: 20 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  sheet: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "70%",
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.card,
    boxShadow: shadows.floating,
  },
  title: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: colors.text, marginBottom: 10 },
  list: { flexShrink: 1, marginTop: 8 },
  item: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 46, paddingHorizontal: 8, borderRadius: 10 },
  itemText: { flex: 1, fontSize: 15, color: colors.text },
  itemTextOn: { color: colors.primary, fontWeight: "600" },
  empty: { paddingVertical: 16, textAlign: "center", color: colors.muted },
  done: { marginTop: 12 },
});

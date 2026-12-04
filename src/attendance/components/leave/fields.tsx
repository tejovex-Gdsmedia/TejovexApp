import { ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../../constants/colors";
import { surfaces } from "../../../constants/surfaces";
import { isWeb } from "../../../constants/layout";
import { webData } from "../../../web/globalStyles";
import DatePicker from "../../../components/ui/DatePicker";

/** "1 day", "2.5 days" */
export function dayCount(days: number): string {
  const n = Math.round(days * 100) / 100;
  return `${n} ${n === 1 ? "day" : "days"}`;
}

/** "March 2026" for "2026-03-01" */
export function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

/** "3 Mar" for "2026-03-03" */
export function shortDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

interface ChipsProps<T extends string | number> {
  options: { value: T; label: string; accessibilityLabel?: string }[];
  selected: T[];
  onPress: (value: T) => void;
}

export function Chips<T extends string | number>({ options, selected, onPress }: ChipsProps<T>) {
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <Pressable
            key={o.value}
            style={[styles.chip, on && styles.chipOn]}
            onPress={() => onPress(o.value)}
            accessibilityRole="button"
            accessibilityLabel={o.accessibilityLabel ?? o.label}
            accessibilityState={{ selected: on }}
            {...webData({ hover: "quiet" })}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <Pressable
      style={styles.check}
      onPress={() => onChange(!value)}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
    >
      <View style={[styles.box, value && styles.boxOn]}>
        {value ? <Ionicons name="checkmark" size={14} color={colors.white} /> : null}
      </View>
      <Text style={styles.checkText}>{label}</Text>
    </Pressable>
  );
}

export function DateField({ value, onChange }: { value: Date; onChange: (date: Date) => void }) {
  const [open, setOpen] = useState(false);
  const picker = (
    <DatePicker
      value={value}
      mode="date"
      onChange={(_e, date) => {
        setOpen(false);
        if (date) onChange(date);
      }}
    />
  );
  if (isWeb) return <View style={styles.date}>{picker}</View>;
  return (
    <>
      <Pressable style={styles.dateButton} onPress={() => setOpen(true)} accessibilityRole="button">
        <Text style={styles.dateText}>
          {value.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
        </Text>
      </Pressable>
      {open ? picker : null}
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: colors.text },
  hint: { fontSize: 12, lineHeight: 18, color: colors.muted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 40,
    minWidth: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    borderRadius: 10,
    ...surfaces.raisedSmall,
  },
  chipOn: { ...surfaces.pressed, borderColor: colors.primary },
  chipText: { fontSize: 13, fontWeight: "600", color: colors.text },
  chipTextOn: { color: colors.primary },
  check: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 },
  box: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  checkText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.text },
  date: { flexDirection: "row" },
  dateButton: {
    minHeight: 46,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 10,
    ...surfaces.pressed,
  },
  dateText: { fontSize: 15, color: colors.text },
});

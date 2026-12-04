import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../../constants/colors";
import { surfaces } from "../../../constants/surfaces";
import { webData } from "../../../web/globalStyles";
import AppDialog from "../../../components/ui/AppDialog";
import PickerField from "../../../components/ui/PickerField";
import PremiumButton from "../../../components/ui/PremiumButton";
import { initializeLeaveBalances, saveLeaveRules } from "../../api";
import { istDate } from "../../rules";
import { LeaveRules, LeaveType } from "../../types";
import { Check, Chips, dayCount, Field, monthLabel } from "./fields";
import LeaveTypeForm from "./LeaveTypeForm";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1).toLocaleDateString("en-IN", { month: "long" }));
const WEEKS = [1, 2, 3, 4, 5];
const ORDINALS = ["1st", "2nd", "3rd", "4th", "5th"];
const UNPAID = "unpaid";

/** A year back to a year ahead, as first days of the month. */
function startMonths(): string[] {
  const [year, month] = istDate().split("-").map(Number);
  return Array.from({ length: 25 }, (_, i) => {
    const m = year * 12 + month - 13 + i;
    return `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}-01`;
  });
}

function describeType(type: LeaveType): string {
  if (!type.isPaid) return "Unpaid";
  const monthly = type.credit === "month";
  const parts = [monthly ? `${dayCount(type.annualDays / 12)} a month` : `${dayCount(type.annualDays)} a year`];
  if (monthly) parts.push(type.carryMonthly ? "unused days move to the next month" : "unused days expire each month");
  if (!monthly || type.carryMonthly) {
    const amount = type.carryYearly === null ? "all" : type.carryYearly === 0 ? "none" : `up to ${type.carryYearly}`;
    parts.push(`${amount} move to the next year`);
  }
  return parts.join(", ");
}

function describeOffs(offs: LeaveRules["weeklyOffs"]): string {
  const parts = Object.entries(offs).map(([day, weeks]) =>
    weeks.length === 5 ? `every ${DAYS[+day]}` : `${weeks.map((w) => ORDINALS[w - 1]).join(", ")} ${DAYS[+day]}`
  );
  return parts.join("; ") || "none";
}

interface Props {
  types: LeaveType[];
  rules: LeaveRules;
  isHr: boolean;
  onChanged: () => Promise<void>;
}

export default function LeaveRulesForm({ types, rules: saved, isHr, onChanged }: Props) {
  const router = useRouter();
  const [rules, setRules] = useState(saved);
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<{ title: string; message: string; confirmText?: string; onConfirm?: () => void } | null>(null);

  const set = (patch: Partial<LeaveRules>) => setRules((r) => ({ ...r, ...patch }));

  const save = async (enabled: boolean) => {
    setDialog(null);
    setSaving(true);
    const result = await saveLeaveRules({ ...rules, enabled, missedTypeId: missedType?.id ?? null });
    if (result.ok) await onChanged();
    setSaving(false);
    if (!result.ok) {
      setDialog({ title: "Could not save", message: result.message ?? "Please try again." });
    } else if (enabled === saved.enabled) {
      setDialog({ title: "Rules saved", message: enabled ? "Balances now follow these rules." : "Leave tracking is still off." });
    } else {
      setDialog(
        enabled
          ? { title: "Leave tracking is on", message: "Balances now follow these rules." }
          : { title: "Leave tracking is off", message: "Missed days no longer count." }
      );
    }
  };

  const toggleDay = (day: number) => {
    const { [day]: current, ...rest } = rules.weeklyOffs;
    set({ weeklyOffs: current ? rest : { ...rest, [day]: WEEKS } });
  };

  const toggleWeek = (day: string, week: number) => {
    const weeks = rules.weeklyOffs[day];
    const next = weeks.includes(week) ? weeks.filter((w) => w !== week) : [...weeks, week].sort();
    if (next.length > 0) set({ weeklyOffs: { ...rules.weeklyOffs, [day]: next } });
  };

  const setUpBalances = async () => {
    const year = new Date().getFullYear();
    const result = await initializeLeaveBalances(year);
    setDialog(
      result.ok
        ? { title: "Balances ready", message: `Everyone now has a ${year} balance for each leave type.` }
        : { title: "Could not set up balances", message: result.message ?? "Please try again." }
    );
  };

  const steps = [
    { label: "Add your leave types", done: types.length > 0 },
    { label: "Choose weekly offs", done: Object.keys(rules.weeklyOffs).length > 0 },
    { label: "Choose when counting starts", done: !!rules.startMonth },
  ];
  const missedType = types.find((t) => t.id === rules.missedTypeId && t.isPaid);

  return (
    <View style={styles.wrap}>
      {!saved.enabled ? (
        <View style={styles.card}>
          <Text style={styles.title}>Leave tracking is off</Text>
          <Text style={styles.text}>
            {isHr ? "Set your company's rules, then turn it on. Nobody loses leave until then." : "HR can set the rules and turn it on."}
          </Text>
          {isHr
            ? steps.map((step) => (
                <View key={step.label} style={styles.step}>
                  <Ionicons
                    name={step.done ? "checkmark-circle" : "ellipse-outline"}
                    size={20}
                    color={step.done ? colors.success : colors.muted}
                  />
                  <Text style={styles.stepText}>{step.label}</Text>
                </View>
              ))
            : null}
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.title}>Leave types</Text>
        {types.length === 0 ? <Text style={styles.text}>No leave types yet.</Text> : null}
        {types.map((type) =>
          editing === type.id ? (
            <LeaveTypeForm key={type.id} type={type} onClose={() => setEditing(null)} onSaved={onChanged} />
          ) : (
            <Pressable
              key={type.id}
              style={styles.type}
              onPress={() => setEditing(type.id)}
              disabled={!isHr}
              accessibilityRole={isHr ? "button" : undefined}
              {...(isHr ? webData({ hover: "row" }) : {})}
            >
              <View style={styles.typeInfo}>
                <Text style={styles.typeName}>{type.name}</Text>
                <Text style={styles.text}>{describeType(type)}</Text>
              </View>
              {isHr ? <Text style={styles.link}>Edit</Text> : null}
            </Pressable>
          )
        )}
        {!isHr ? null : editing === "new" ? (
          <LeaveTypeForm onClose={() => setEditing(null)} onSaved={onChanged} />
        ) : (
          <PremiumButton label="Add leave type" variant="outline" onPress={() => setEditing("new")} style={styles.start} />
        )}
        {isHr && !saved.enabled && types.length > 0 ? (
          <View style={styles.old}>
            <Text style={styles.text}>While tracking is off, leave can only be approved for people who have a yearly balance.</Text>
            <PremiumButton label="Set up yearly balances" variant="outline" onPress={setUpBalances} style={styles.start} />
          </View>
        ) : null}
      </View>

      {isHr ? (
        <>
          <View style={styles.card}>
            <Text style={styles.title}>Days off</Text>
            <Field label="Weekly offs" hint="Nobody can check in or lose leave on these days.">
              <Chips
                options={DAYS.map((d, i) => ({ value: i, label: d.slice(0, 3), accessibilityLabel: d }))}
                selected={Object.keys(rules.weeklyOffs).map(Number)}
                onPress={toggleDay}
              />
            </Field>
            {Object.entries(rules.weeklyOffs).map(([day, weeks]) => (
              <Field key={day} label={`Which ${DAYS[+day]}s of the month?`}>
                <Chips
                  options={WEEKS.map((w) => ({
                    value: w,
                    label: ORDINALS[w - 1],
                    accessibilityLabel: `${ORDINALS[w - 1]} ${DAYS[+day]}`,
                  }))}
                  selected={weeks}
                  onPress={(w) => toggleWeek(day, w)}
                />
              </Field>
            ))}
            <Field label="Holidays">
              <PremiumButton
                label="Open holiday list"
                variant="outline"
                onPress={() => router.push("/(app)/attendance/admin/calendar")}
                style={styles.start}
              />
            </Field>
          </View>

          <View style={styles.card}>
            <Text style={styles.title}>Counting</Text>
            <Field label="A missed day uses" hint="A missed day is a working day with no check-in and no approved leave.">
              <PickerField
                label="A missed day uses"
                placeholder="Choose"
                options={[
                  { value: UNPAID, label: "No leave, it's unpaid" },
                  ...types.filter((t) => t.isPaid).map((t) => ({ value: t.id, label: `${t.name}, then unpaid` })),
                ]}
                selected={[missedType?.id ?? UNPAID]}
                onChange={([id]) => set({ missedTypeId: id === UNPAID ? null : id })}
              />
            </Field>
            <Check
              label="Working less than the shift's half-day hours costs half a day"
              value={rules.shortDayHalf}
              onChange={(shortDayHalf) => set({ shortDayHalf })}
            />
            <Field label="Leave year starts in">
              <PickerField
                label="Leave year starts in"
                placeholder="Choose a month"
                options={MONTHS.map((label, i) => ({ value: String(i + 1), label }))}
                selected={[String(rules.yearStart)]}
                onChange={([m]) => set({ yearStart: Number(m) })}
              />
            </Field>
            {saved.closedUntil ? (
              <Text style={styles.text}>
                Counting started in {monthLabel(saved.startMonth!)}. Months up to {monthLabel(saved.closedUntil)} are closed.
              </Text>
            ) : (
              <Field label="Start counting from" hint="Missed days before this month don't count.">
                <PickerField
                  label="Start counting from"
                  placeholder="Choose a month"
                  options={startMonths().map((m) => ({ value: m, label: monthLabel(m) }))}
                  selected={rules.startMonth ? [rules.startMonth] : []}
                  onChange={([startMonth]) => set({ startMonth })}
                />
              </Field>
            )}
          </View>

          <View style={styles.actions}>
            {saved.enabled ? (
              <>
                <PremiumButton label="Save rules" loading={saving} onPress={() => save(true)} />
                <PremiumButton
                  label="Turn off"
                  variant="outline"
                  disabled={saving}
                  onPress={() =>
                    setDialog({
                      title: "Turn off leave tracking?",
                      message:
                        "Balances will be hidden and missed days will stop counting. Upcoming weekly offs will be removed from the calendar.",
                      confirmText: "Turn off",
                      onConfirm: () => save(false),
                    })
                  }
                />
              </>
            ) : (
              <>
                <PremiumButton
                  label="Save and turn on"
                  loading={saving}
                  disabled={types.length === 0 || !rules.startMonth}
                  onPress={() =>
                    Object.keys(rules.weeklyOffs).length > 0
                      ? save(true)
                      : setDialog({
                          title: "No weekly offs?",
                          message: "Everyone will be expected to check in all 7 days, except on holidays.",
                          confirmText: "Turn on anyway",
                          onConfirm: () => save(true),
                        })
                  }
                />
                <PremiumButton label="Save for later" variant="outline" disabled={saving} onPress={() => save(false)} />
              </>
            )}
          </View>
        </>
      ) : (
        <View style={styles.card}>
          <Text style={styles.title}>Company rules</Text>
          <Text style={styles.text}>Weekly offs: {describeOffs(rules.weeklyOffs)}</Text>
          <Text style={styles.text}>A missed day uses: {missedType ? `${missedType.name}, then unpaid` : "no leave, it's unpaid"}</Text>
          <Text style={styles.text}>Short working day: {rules.shortDayHalf ? "costs half a day" : "costs nothing"}</Text>
          <Text style={styles.text}>Leave year starts in: {MONTHS[rules.yearStart - 1]}</Text>
          {rules.startMonth ? <Text style={styles.text}>Counting starts: {monthLabel(rules.startMonth)}</Text> : null}
        </View>
      )}

      <AppDialog
        visible={!!dialog}
        title={dialog?.title ?? ""}
        message={dialog?.message ?? ""}
        confirmText={dialog?.confirmText}
        onConfirm={dialog?.onConfirm}
        onDismiss={() => setDialog(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 16, width: "100%", maxWidth: 760 },
  card: { ...surfaces.raised, borderRadius: 16, padding: 16, gap: 14 },
  title: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: colors.text },
  text: { fontSize: 13, lineHeight: 20, color: colors.muted },
  step: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepText: { fontSize: 14, lineHeight: 20, color: colors.text },
  type: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, borderRadius: 10 },
  typeInfo: { flex: 1, minWidth: 0 },
  typeName: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: colors.text },
  link: { fontSize: 13, fontWeight: "600", color: colors.primary },
  start: { alignSelf: "flex-start" },
  old: { gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
});

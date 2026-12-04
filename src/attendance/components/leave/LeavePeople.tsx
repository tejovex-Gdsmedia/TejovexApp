import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "../../../constants/colors";
import { surfaces } from "../../../constants/surfaces";
import AppDialog from "../../../components/ui/AppDialog";
import PickerField from "../../../components/ui/PickerField";
import PremiumButton from "../../../components/ui/PremiumButton";
import PremiumInput from "../../../components/ui/PremiumInput";
import { EmptyState } from "../StateViews";
import {
  addLeaveDays,
  addLeaveFor,
  fetchCalendarDaysInRange,
  fetchLeaveAdjustments,
  fetchMyLeaveRequests,
  removeLeave,
  updateEmployeeSettings,
} from "../../api";
import { datesBetween, istDate } from "../../rules";
import { Employee, LeaveAdjustment, LeavePerson, LeaveRequest, LeaveRules, LeaveType } from "../../types";
import { Check, Chips, DateField, dayCount, Field, monthLabel, shortDate } from "./fields";
import LeaveSummary from "./LeaveSummary";

interface Props {
  employees: Employee[];
  people: LeavePerson[];
  types: LeaveType[];
  rules: LeaveRules;
  isHr: boolean;
  personId: string | null;
  onSelect: (id: string) => void;
  onChanged: () => void;
}

type Result = { ok: boolean; message?: string };

export default function LeavePeople({ employees, people, types, rules, isHr, personId, onSelect, onChanged }: Props) {
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [adjustments, setAdjustments] = useState<LeaveAdjustment[]>([]);
  const [form, setForm] = useState<"leave" | "days" | null>(null);
  const [typeId, setTypeId] = useState("");
  const [from, setFrom] = useState(() => new Date());
  const [to, setTo] = useState(() => new Date());
  const [halfDay, setHalfDay] = useState(false);
  const [days, setDays] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<{ title: string; message: string; onConfirm?: () => void } | null>(null);

  const person = people.find((p) => p.userId === personId);

  const loadRequests = useCallback(async () => {
    if (!personId) return;
    const [leave, changes] = await Promise.all([
      fetchMyLeaveRequests(personId).catch(() => []),
      fetchLeaveAdjustments(personId).catch(() => []),
    ]);
    setRequests(leave);
    setAdjustments(changes);
  }, [personId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadRequests();
  }, [loadRequests]);

  if (!rules.enabled) {
    return <EmptyState icon="calendar-outline" message="Leave tracking is off. HR can turn it on in Rules." />;
  }

  const openForm = (next: "leave" | "days") => {
    setForm(form === next ? null : next);
    setTypeId(types.find((t) => t.isPaid)?.id ?? (next === "leave" ? types[0]?.id : undefined) ?? "");
    setHalfDay(false);
    setDays("");
    setNote("");
  };

  const run = async (action: () => Promise<Result>) => {
    setDialog(null);
    setSaving(true);
    const result = await action().catch((e): Result => ({ ok: false, message: e instanceof Error ? e.message : undefined }));
    setSaving(false);
    if (!result.ok) {
      setDialog({ title: "Could not save", message: result.message ?? "Please try again." });
      return;
    }
    setForm(null);
    loadRequests();
    onChanged();
  };

  const addDays = () => {
    const amount = Number(days);
    if (!amount || !note.trim()) {
      setDialog({ title: "Missing information", message: "Enter the number of days and a reason." });
      return;
    }
    const left = person?.months.at(-1)?.types.find((t) => t.id === typeId)?.left ?? 0;
    if (amount < 0 && -amount > left) {
      setDialog({ title: "Too many days", message: `They only have ${dayCount(Math.max(0, left))} left.` });
      return;
    }
    run(() => addLeaveDays({ userId: personId!, leaveTypeId: typeId, days: amount, note: note.trim() }));
  };

  const addLeave = async (): Promise<Result> => {
    const start = istDate(from);
    const end = halfDay ? start : istDate(to);
    if (end < start) return { ok: false, message: "The last day can't be before the first day." };
    if (rules.startMonth && start < rules.startMonth) {
      return { ok: false, message: `Leave is counted from ${monthLabel(rules.startMonth)}.` };
    }
    const daysOff = new Set((await fetchCalendarDaysInRange(start, end)).map((d) => d.date));
    if (datesBetween(start, end).every((d) => daysOff.has(d))) {
      return { ok: false, message: "That's already a day off, so no leave is needed." };
    }
    return addLeaveFor({ userId: personId!, leaveTypeId: typeId, from: start, to: end, halfDay, reason: note.trim() });
  };

  const approved = requests.filter((r) => r.status === "approved");
  const isOpen = (r: LeaveRequest) => !rules.closedUntil || r.fromDate.slice(0, 7) > rules.closedUntil.slice(0, 7);

  return (
    <View style={styles.wrap}>
      <PickerField
        label="Person"
        placeholder="Choose a person"
        options={people.map((p) => {
          const e = employees.find((x) => x.id === p.userId);
          return { value: p.userId, label: e?.fullName ?? "Unknown", avatarUrl: e?.avatarUrl ?? null };
        })}
        selected={person ? [person.userId] : []}
        onChange={([id]) => {
          setForm(null);
          onSelect(id);
        }}
      />

      {person ? (
        <>
          {isHr ? (
            <View style={styles.actions}>
              {person.tracked ? (
                <>
                  <PremiumButton label="Add leave" onPress={() => openForm("leave")} />
                  <PremiumButton label="Add or remove days" variant="outline" onPress={() => openForm("days")} />
                </>
              ) : null}
              <PremiumButton
                label={person.tracked ? "Don't track" : "Track leave"}
                variant="outline"
                disabled={saving}
                onPress={() =>
                  run(async () => {
                    await updateEmployeeSettings(person.userId, { trackLeave: !person.tracked });
                    return { ok: true };
                  })
                }
              />
            </View>
          ) : null}

          {form ? (
            <View style={styles.card}>
              <Field label="Leave type">
                <Chips
                  options={types.filter((t) => form === "leave" || t.isPaid).map((t) => ({ value: t.id, label: t.name }))}
                  selected={[typeId]}
                  onPress={setTypeId}
                />
              </Field>
              {form === "leave" ? (
                <>
                  <Field label={halfDay ? "Date" : "From"}>
                    <DateField
                      value={from}
                      onChange={(d) => {
                        setFrom(d);
                        if (d > to) setTo(d);
                      }}
                    />
                  </Field>
                  {halfDay ? null : (
                    <Field label="To">
                      <DateField value={to} onChange={setTo} />
                    </Field>
                  )}
                  <Check label="Half day" value={halfDay} onChange={setHalfDay} />
                  <Field label="Reason">
                    <PremiumInput value={note} onChangeText={setNote} placeholder="Optional" accessibilityLabel="Reason" />
                  </Field>
                  <PremiumButton
                    label="Save leave"
                    loading={saving}
                    disabled={!typeId}
                    onPress={() => run(addLeave)}
                  />
                </>
              ) : (
                <>
                  <Field label="Days" hint="Use a minus sign to remove days, for example -1.">
                    <PremiumInput
                      value={days}
                      onChangeText={setDays}
                      placeholder="For example 3"
                      keyboardType="numbers-and-punctuation"
                      accessibilityLabel="Days"
                    />
                  </Field>
                  <Field label="Reason">
                    <PremiumInput
                      value={note}
                      onChangeText={setNote}
                      placeholder="For example, leave saved from last year"
                      accessibilityLabel="Reason"
                    />
                  </Field>
                  <PremiumButton label="Save days" loading={saving} disabled={!typeId} onPress={addDays} />
                </>
              )}
            </View>
          ) : null}

          <LeaveSummary person={person} />

          {approved.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.title}>Approved leave</Text>
              {approved.map((r) => (
                <View key={r.id} style={styles.request}>
                  <Text style={styles.requestText}>
                    {r.leaveTypeName}, {shortDate(r.fromDate)}
                    {r.fromDate !== r.toDate ? ` to ${shortDate(r.toDate)}` : ""}
                    {r.halfDay ? " (half day)" : ""}
                  </Text>
                  {isHr && isOpen(r) ? (
                    <Pressable
                      hitSlop={10}
                      accessibilityRole="button"
                      onPress={() =>
                        setDialog({
                          title: "Remove this leave?",
                          message: "Any of these days without a check-in will count as missed.",
                          onConfirm: () => run(() => removeLeave(r.id)),
                        })
                      }
                    >
                      <Text style={styles.remove}>Remove</Text>
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}

          {adjustments.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.title}>Added or removed days</Text>
              {adjustments.map((a) => (
                <Text key={a.id} style={styles.requestText}>
                  {shortDate(istDate(new Date(a.createdAt)))}: {a.days > 0 ? "added" : "removed"} {dayCount(Math.abs(a.days))} of{" "}
                  {types.find((t) => t.id === a.leaveTypeId)?.name ?? "leave"}. {a.note}
                </Text>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      <AppDialog
        visible={!!dialog}
        title={dialog?.title ?? ""}
        message={dialog?.message ?? ""}
        confirmText={dialog?.onConfirm ? "Remove" : undefined}
        confirmStyle="destructive"
        onConfirm={dialog?.onConfirm}
        onDismiss={() => setDialog(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 16, width: "100%", maxWidth: 760 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  card: { ...surfaces.raised, borderRadius: 16, padding: 16, gap: 14 },
  title: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: colors.text },
  request: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  requestText: { flexShrink: 1, fontSize: 14, lineHeight: 20, color: colors.text },
  remove: { fontSize: 13, fontWeight: "600", color: colors.danger },
});

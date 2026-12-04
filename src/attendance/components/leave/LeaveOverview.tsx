import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { colors } from "../../../constants/colors";
import { surfaces } from "../../../constants/surfaces";
import { webData } from "../../../web/globalStyles";
import AppDialog from "../../../components/ui/AppDialog";
import Avatar from "../../../components/ui/Avatar";
import FilterSelect from "../../../components/ui/FilterSelect";
import PremiumButton from "../../../components/ui/PremiumButton";
import StatStrip from "../../../components/StatStrip";
import { EmptyState } from "../StateViews";
import {
  closeLeaveMonth,
  fetchApprovedLeaveUserIdsForDate,
  fetchPendingLeaveApprovals,
  fetchTodayCalendarDay,
  fetchTodayPunches,
} from "../../api";
import { istDate } from "../../rules";
import { Employee, LeavePerson, LeaveRules } from "../../types";
import { dayCount, monthLabel } from "./fields";

interface Props {
  employees: Employee[];
  people: LeavePerson[];
  rules: LeaveRules;
  isHr: boolean;
  onChanged: () => void;
  onOpenRules: () => void;
  onOpenPerson: (id: string) => void;
}

interface Today {
  onLeave: string[];
  notIn: number;
  waiting: number;
}

export default function LeaveOverview({ employees, people, rules, isHr, onChanged, onOpenRules, onOpenPerson }: Props) {
  const router = useRouter();
  const [today, setToday] = useState<Today | null>(null);
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ title: string; message: string; onConfirm?: () => void } | null>(null);

  useEffect(() => {
    const date = istDate();
    Promise.all([
      fetchApprovedLeaveUserIdsForDate(date),
      fetchTodayPunches(date),
      fetchTodayCalendarDay(date),
      fetchPendingLeaveApprovals("manager"),
      fetchPendingLeaveApprovals("hr"),
    ])
      .then(([leave, punches, dayOff, first, second]) => {
        const active = employees.filter((e) => e.isActive);
        const checkedIn = new Set(punches.filter((p) => p.checkInAt).map((p) => p.userId));
        setToday({
          onLeave: active.filter((e) => leave.has(e.id)).map((e) => e.fullName),
          notIn: dayOff ? 0 : active.filter((e) => !leave.has(e.id) && !checkedIn.has(e.id)).length,
          waiting: first.length + second.length,
        });
      })
      .catch(() => setToday(null));
  }, [employees]);

  const months = [...new Set(people.flatMap((p) => p.months.map((m) => m.month)))].sort().reverse();
  const month = chosenMonth && months.includes(chosenMonth) ? chosenMonth : months[0];
  const canClose =
    isHr && !!month && month < `${istDate().slice(0, 7)}-01` && (!rules.closedUntil || month > rules.closedUntil);

  const close = async () => {
    setDialog(null);
    const result = await closeLeaveMonth(month);
    if (!result.ok) setDialog({ title: "Could not close", message: result.message ?? "Please try again." });
    onChanged();
  };

  return (
    <View style={styles.wrap}>
      {today ? (
        <View style={styles.today}>
          <StatStrip
            stats={[
              { label: "On leave today", value: today.onLeave.length },
              { label: "Not checked in today", value: today.notIn, onPress: () => router.push("/(app)/attendance/admin") },
              { label: "Requests waiting", value: today.waiting, onPress: () => router.push("/(app)/attendance/admin/approvals") },
            ]}
          />
          {today.onLeave.length > 0 ? <Text style={styles.muted}>On leave: {today.onLeave.join(", ")}</Text> : null}
        </View>
      ) : null}

      {!rules.enabled ? (
        <View style={styles.off}>
          <EmptyState icon="calendar-outline" message="Leave tracking is off. Nobody loses leave until HR turns it on." />
          <PremiumButton label="Open rules" variant="outline" onPress={onOpenRules} />
        </View>
      ) : !month ? (
        <EmptyState icon="calendar-outline" message={`Counting starts in ${monthLabel(rules.startMonth!)}.`} />
      ) : (
        <>
          <View style={styles.bar}>
            <FilterSelect
              label="Month"
              value={month}
              options={months.map((m) => ({ value: m, label: monthLabel(m) }))}
              onChange={setChosenMonth}
              active={false}
            />
            {canClose ? (
              <PremiumButton
                label="Close month"
                variant="outline"
                onPress={() =>
                  setDialog({
                    title: `Close ${monthLabel(month)}?`,
                    message:
                      "This month and any earlier open ones will be locked, so rule changes and late corrections won't alter them. This can't be undone.",
                    onConfirm: close,
                  })
                }
              />
            ) : null}
          </View>
          <View style={styles.card}>
            {people
              .filter((p) => p.tracked)
              .map((person, i) => {
                const employee = employees.find((e) => e.id === person.userId);
                const m = person.months.find((x) => x.month === month);
                const off = m ? m.types.reduce((sum, t) => sum + t.used, 0) : 0;
                return (
                  <Pressable
                    key={person.userId}
                    style={[styles.row, i > 0 && styles.divider]}
                    onPress={() => onOpenPerson(person.userId)}
                    accessibilityRole="button"
                    {...webData({ hover: "row" })}
                  >
                    <Avatar name={employee?.fullName ?? "?"} avatarUrl={employee?.avatarUrl} size={32} />
                    <View style={styles.info}>
                      <Text style={styles.name} numberOfLines={1}>{employee?.fullName}</Text>
                      <Text style={styles.muted}>
                        {m ? m.types.map((t) => `${t.name}: ${dayCount(t.left)} left`).join(" · ") : "Not counted this month"}
                      </Text>
                    </View>
                    {m ? (
                      <View style={styles.numbers}>
                        <Text style={styles.daysOff}>{dayCount(off)} off</Text>
                        {m.unpaid > 0 ? <Text style={styles.unpaid}>{dayCount(m.unpaid)} unpaid</Text> : null}
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
          </View>
        </>
      )}

      <AppDialog
        visible={!!dialog}
        title={dialog?.title ?? ""}
        message={dialog?.message ?? ""}
        confirmText={dialog?.onConfirm ? "Close month" : undefined}
        onConfirm={dialog?.onConfirm}
        onDismiss={() => setDialog(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 20 },
  today: { gap: 8 },
  off: { alignItems: "center" },
  bar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 },
  card: { ...surfaces.raised, borderRadius: 16, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 10 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  info: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: colors.text },
  muted: { fontSize: 13, lineHeight: 18, color: colors.muted },
  numbers: { alignItems: "flex-end" },
  daysOff: { fontSize: 13, lineHeight: 18, color: colors.text },
  unpaid: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: colors.danger },
});

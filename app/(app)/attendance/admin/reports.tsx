import { useCallback, useEffect, useMemo, useState } from "react";
import { isWeb } from "../../../../src/constants/layout";
import FilterSelect from "../../../../src/components/ui/FilterSelect";
import StatusTabs from "../../../../src/components/StatusTabs";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import DatePicker from "../../../../src/components/ui/DatePicker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { colors } from "../../../../src/constants/colors";
import Screen from "../../../../src/components/layout/Screen";
import PremiumButton from "../../../../src/components/ui/PremiumButton";
import { EmptyState, ErrorState } from "../../../../src/attendance/components/StateViews";
import { datesBetween, DAY_STATUS_LABELS, DayStatus, dayStatus, firstWorkDate, istDate } from "../../../../src/attendance/rules";
import {
  fetchApprovedLeaveInRange,
  fetchCalendarDaysInRange,
  fetchEmployees,
  fetchPunchesInRange,
  fetchShifts,
} from "../../../../src/attendance/api";
import { Employee, Punch } from "../../../../src/attendance/types";
import { useRequireAttendanceAdmin } from "../../../../src/attendance/useRequireAttendanceAdmin";
import AppDialog from "../../../../src/components/ui/AppDialog";

type ReportView = "daily" | "monthly";

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

interface DailyRow {
  date: string;
  employeeName: string;
  status: DayStatus;
  /** Null on days with no check-in. */
  punch: Punch | null;
}

export default function ReportsScreen() {
  const allowed = useRequireAttendanceAdmin();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeesError, setEmployeesError] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [from, setFrom] = useState(addDays(new Date(), -30));
  const [to, setTo] = useState(new Date());
  const [pickerTarget, setPickerTarget] = useState<"from" | "to" | null>(null);
  const [generating, setGenerating] = useState(false);
  const [view, setView] = useState<ReportView>("daily");
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [previewError, setPreviewError] = useState(false);
  const [dailyRows, setDailyRows] = useState<DailyRow[]>([]);
  const [dialog, setDialog] = useState<{ title: string; message: string } | null>(null);

  const loadEmployees = useCallback(async () => {
    try {
      setEmployees(await fetchEmployees());
      setEmployeesError(false);
    } finally {
      // No loading flag for this list — it's secondary to the date/view filters above.
    }
  }, []);

  useEffect(() => {
    loadEmployees().catch(() => setEmployeesError(true));
  }, [loadEmployees]);

  const loadPreview = useCallback(async () => {
    if (employees.length === 0) return;
    try {
      const fromStr = istDate(from);
      const toStr = istDate(to);

      const [punches, calendarDays, leaves, shifts] = await Promise.all([
        fetchPunchesInRange(fromStr, toStr, selectedEmployeeId ?? undefined),
        fetchCalendarDaysInRange(fromStr, toStr),
        fetchApprovedLeaveInRange(fromStr, toStr),
        fetchShifts(),
      ]);

      const shiftById = new Map(shifts.map((s) => [s.id, s]));
      const calendarByDate = new Set(calendarDays.map((c) => c.date));
      const isOnLeave = (userId: string, date: string) =>
        leaves.some((l) => l.user_id === userId && date >= l.from_date && date <= l.to_date);

      const punchByKey = new Map(punches.map((p) => [`${p.userId} ${p.punchDate}`, p]));
      const people = selectedEmployeeId ? employees.filter((e) => e.id === selectedEmployeeId) : employees;
      const today = istDate();

      const rows: DailyRow[] = [];
      for (const date of datesBetween(fromStr, toStr < today ? toStr : today)) {
        const isHoliday = calendarByDate.has(date);
        for (const person of people) {
          const punch = punchByKey.get(`${person.id} ${date}`) ?? null;
          const onLeave = isOnLeave(person.id, date);
          if (!punch) {
            const start = firstWorkDate(person.dateOfJoining, person.createdAt);
            // Today isn't an absence until the day is over.
            const notDue = isHoliday || !person.isActive || (start !== null && date < start) || (date === today && !onLeave);
            if (notDue) continue;
          }
          rows.push({
            date,
            employeeName: person.fullName,
            status: dayStatus({
              date,
              isHoliday,
              isOnApprovedLeave: onLeave,
              shift: person.shiftId ? shiftById.get(person.shiftId) ?? null : null,
              checkInAt: punch?.checkInAt ?? null,
              checkOutAt: punch?.checkOutAt ?? null,
            }),
            punch,
          });
        }
      }

      setDailyRows(rows);
      setPreviewError(false);
    } finally {
      setLoadingPreview(false);
    }
  }, [from, to, selectedEmployeeId, employees]);

  useEffect(() => {
    loadPreview().catch(() => setPreviewError(true));
  }, [loadPreview]);

  const monthlyRows = useMemo(() => {
    const byEmployee = new Map<string, Record<DayStatus, number>>();
    dailyRows.forEach((row) => {
      const counts =
        byEmployee.get(row.employeeName) ??
        { present: 0, late: 0, half_day: 0, absent: 0, on_leave: 0, holiday_weekend: 0, missing_checkout: 0 };
      counts[row.status] += 1;
      byEmployee.set(row.employeeName, counts);
    });
    return Array.from(byEmployee.entries());
  }, [dailyRows]);

  const generateCsv = async () => {
    setGenerating(true);
    try {
      const fromStr = istDate(from);
      const toStr = istDate(to);

      const rows = ["Date,Employee,Status,Check In,Check Out,Worked Hours,Work Mode"];
      dailyRows.forEach(({ date, employeeName, status, punch }) => {
        const workedHours =
          punch?.checkInAt && punch.checkOutAt
            ? ((new Date(punch.checkOutAt).getTime() - new Date(punch.checkInAt).getTime()) / 3_600_000).toFixed(2)
            : "";

        rows.push(
          [
            date,
            employeeName,
            DAY_STATUS_LABELS[status],
            punch?.checkInAt ? new Date(punch.checkInAt).toLocaleTimeString() : "",
            punch?.checkOutAt ? new Date(punch.checkOutAt).toLocaleTimeString() : "",
            workedHours,
            punch?.workMode ?? "",
          ]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(",")
        );
      });

      const fileName = `attendance-report-${fromStr}-to-${toStr}.csv`;
      if (isWeb) {
        // expo-file-system can't write files in a browser.
        const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        link.click();
        URL.revokeObjectURL(url);
        return;
      }

      const file = new File(Paths.cache, fileName);
      file.create({ overwrite: true });
      await file.write(rows.join("\n"));

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: "text/csv", dialogTitle: "Attendance report" });
      } else {
        setDialog({ title: "Report ready", message: `Saved to ${file.uri}` });
      }
    } catch (error) {
      setDialog({ title: "Could not generate report", message: error instanceof Error ? error.message : "Please try again." });
    } finally {
      setGenerating(false);
    }
  };

  if (!allowed) return null;

  return (
    <Screen edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.filters}>
          {isWeb ? (
            <View style={styles.dates}>
              <View style={styles.dateField}>
                <DatePicker value={from} mode="date" onChange={(_e, selected) => selected && setFrom(selected)} />
              </View>
              <Text style={styles.previewStatus}>to</Text>
              <View style={styles.dateField}>
                <DatePicker value={to} mode="date" onChange={(_e, selected) => selected && setTo(selected)} />
              </View>
            </View>
          ) : (
            <View style={styles.rangeRow}>
              <Pressable style={[styles.dateChip, styles.half]} onPress={() => setPickerTarget("from")}>
                <Text style={styles.dateChipText}>From {istDate(from)}</Text>
              </Pressable>
              <Pressable style={[styles.dateChip, styles.half]} onPress={() => setPickerTarget("to")}>
                <Text style={styles.dateChipText}>To {istDate(to)}</Text>
              </Pressable>
            </View>
          )}
          {pickerTarget && (
            <DatePicker
              value={pickerTarget === "from" ? from : to}
              mode="date"
              onChange={(_e, selected) => {
                setPickerTarget(null);
                if (!selected) return;
                if (pickerTarget === "from") setFrom(selected);
                else setTo(selected);
              }}
            />
          )}
          <FilterSelect
            label="Employee"
            value={selectedEmployeeId}
            options={[{ value: null, label: "All employees" }, ...employees.map((e) => ({ value: e.id, label: e.fullName }))]}
            onChange={setSelectedEmployeeId}
          />
        </View>
        {employeesError && <ErrorState message="Could not load employees." onRetry={loadEmployees} />}

        <StatusTabs
          tabs={[
            { key: "daily", label: "Daily" },
            { key: "monthly", label: "Monthly" },
          ]}
          active={view}
          onChange={setView}
        />

        {employeesError ? null : loadingPreview ? (
          <ActivityIndicator color={colors.primary} style={styles.spinner} />
        ) : previewError ? (
          <ErrorState message="Could not load the report preview." onRetry={() => loadPreview().catch(() => setPreviewError(true))} />
        ) : dailyRows.length === 0 ? (
          <EmptyState icon="bar-chart-outline" message="No attendance in this range." />
        ) : view === "daily" ? (
          <View style={styles.table}>{dailyRows.map((row, i) => (
            <View key={`${row.date}-${row.employeeName}-${i}`} style={styles.previewRow}>
              <Text style={styles.previewText}>
                {row.date} · {row.employeeName}
              </Text>
              <Text style={styles.previewStatus}>{DAY_STATUS_LABELS[row.status]}</Text>
            </View>
          ))}</View>
        ) : (
          <View style={styles.table}>{monthlyRows.map(([employeeName, counts]) => (
            <View key={employeeName} style={styles.previewRow}>
              <Text style={styles.previewText}>{employeeName}</Text>
              <Text style={styles.previewStatus}>
                P{counts.present} L{counts.late} H{counts.half_day} A{counts.absent} OL{counts.on_leave} MC{counts.missing_checkout}
              </Text>
            </View>
          ))}</View>
        )}

        <Text style={styles.hint}>
          Exports the daily data above (including late-coming, absenteeism, half-day, and leave status) as CSV —
          open it in any spreadsheet app for further summarizing.
        </Text>

        {generating ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} />
        ) : (
          <PremiumButton label="Export CSV" onPress={generateCsv} disabled={dailyRows.length === 0} style={styles.exportButton} />
        )}
      </ScrollView>

      <AppDialog
        visible={!!dialog}
        title={dialog?.title ?? ""}
        message={dialog?.message ?? ""}
        onDismiss={() => setDialog(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: isWeb ? 24 : 16, paddingBottom: 60 },
  rangeRow: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  dateChip: { backgroundColor: colors.backgroundAlt, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 12 },
  dateChipText: { color: colors.text, fontWeight: "600", fontSize: 13 },
  spinner: { marginTop: 20 },
  previewRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    minHeight: 44,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: -1,
  },
  table: { marginTop: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: "hidden" },
  filters: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 12 },
  dates: { flexDirection: "row", alignItems: "center", gap: 8 },
  dateField: { width: 160 },
  previewText: { color: colors.text, fontWeight: "600", fontSize: 13 },
  previewStatus: { color: colors.muted, fontSize: 12 },
  hint: { color: colors.muted, fontSize: 12, marginTop: 20, lineHeight: 18 },
  exportButton: { marginTop: 20, alignSelf: isWeb ? "flex-start" : "auto" },
});

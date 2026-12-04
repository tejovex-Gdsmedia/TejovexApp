import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { colors } from "../../../../src/constants/colors";
import { isWeb } from "../../../../src/constants/layout";
import { useAuth } from "../../../../src/context/AuthContext";
import Screen from "../../../../src/components/layout/Screen";
import StatusTabs from "../../../../src/components/StatusTabs";
import { pageRefresh } from "../../../../src/components/ui/pageRefresh";
import { ErrorState } from "../../../../src/attendance/components/StateViews";
import LeaveOverview from "../../../../src/attendance/components/leave/LeaveOverview";
import LeavePeople from "../../../../src/attendance/components/leave/LeavePeople";
import LeaveRulesForm from "../../../../src/attendance/components/leave/LeaveRulesForm";
import { fetchEmployees, fetchLeaveRules, fetchLeaveTracker, fetchLeaveTypes } from "../../../../src/attendance/api";
import { Employee, LeavePerson, LeaveRules, LeaveType } from "../../../../src/attendance/types";
import { useRequireAttendanceAdmin } from "../../../../src/attendance/useRequireAttendanceAdmin";

type Tab = "overview" | "people" | "rules";

interface LeaveData {
  employees: Employee[];
  types: LeaveType[];
  rules: LeaveRules;
  people: LeavePerson[];
}

export default function LeaveScreen() {
  const allowed = useRequireAttendanceAdmin();
  const { profile, company } = useAuth();
  const isHr = profile?.role === "hr";
  const ready = allowed && !!company;
  const [data, setData] = useState<LeaveData | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<Tab | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!ready) return;
    try {
      const [employees, types, rules, people] = await Promise.all([
        fetchEmployees(), fetchLeaveTypes(), fetchLeaveRules(), fetchLeaveTracker(),
      ]);
      setData({ employees, types, rules, people });
      setError(false);
    } catch {
      setError(true);
    }
  }, [ready]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (!allowed) return null;

  if (!data) {
    return (
      <Screen>
        {error ? (
          <ErrorState message="Could not load leave." onRetry={load} />
        ) : (
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} />
          </View>
        )}
      </Screen>
    );
  }

  // Until it's on, the rules are the only thing to do here.
  const current = tab ?? (data.rules.enabled ? "overview" : "rules");

  return (
    <Screen edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={pageRefresh(refreshing, onRefresh)}
      >
        <StatusTabs<Tab>
          tabs={[
            { key: "overview", label: "Overview" },
            { key: "people", label: "People" },
            { key: "rules", label: "Rules" },
          ]}
          active={current}
          onChange={setTab}
        />
        {current === "overview" && (
          <LeaveOverview
            {...data}
            isHr={isHr}
            onChanged={load}
            onOpenRules={() => setTab("rules")}
            onOpenPerson={(id) => {
              setPersonId(id);
              setTab("people");
            }}
          />
        )}
        {current === "people" && (
          <LeavePeople {...data} isHr={isHr} personId={personId} onSelect={setPersonId} onChanged={load} />
        )}
        {/* Kept mounted so unsaved changes survive a look at another tab. */}
        <View style={current !== "rules" && styles.hidden}>
          <LeaveRulesForm
            {...data}
            isHr={isHr}
            onChanged={async () => {
              // Stay here when turning tracking on changes the first tab.
              setTab("rules");
              await load();
            }}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  hidden: { display: "none" },
  content: { padding: isWeb ? 24 : 16, paddingBottom: 60 },
});

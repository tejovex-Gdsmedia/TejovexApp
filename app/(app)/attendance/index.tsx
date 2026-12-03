import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useAuth } from "../../../src/context/AuthContext";
import { isWeb } from "../../../src/constants/layout";
import StatusTabs from "../../../src/components/StatusTabs";
import Screen from "../../../src/components/layout/Screen";
import { pageRefresh } from "../../../src/components/ui/pageRefresh";
import { useTodayAttendance } from "../../../src/attendance/hooks";
import TodayTab from "../../../src/attendance/components/TodayTab";
import HistoryTab from "../../../src/attendance/components/HistoryTab";
import RegularizeTab from "../../../src/attendance/components/RegularizeTab";
import LeavesTab from "../../../src/attendance/components/LeavesTab";
import HolidaysTab from "../../../src/attendance/components/HolidaysTab";

type Tab = "today" | "history" | "regularize" | "leaves" | "holidays";

const TABS: { key: Tab; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "history", label: "History" },
  { key: "regularize", label: "Regularize" },
  { key: "leaves", label: "Leaves" },
  { key: "holidays", label: "Holidays" },
];

export default function AttendanceScreen() {
  const { profile } = useAuth();
  const attendance = useTodayAttendance(profile?.id);
  const [tab, setTab] = useState<Tab>("today");
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await attendance.refresh().catch(() => {});
    setRefreshing(false);
  }, [attendance]);

  useFocusEffect(
    useCallback(() => {
      attendance.refresh().catch(() => {});
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [profile?.id])
  );

  if (!profile) return null;

  return (
    <Screen edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={pageRefresh(refreshing, onRefresh)}
      >
        <View style={styles.tabs}>
          <StatusTabs tabs={TABS} active={tab} onChange={setTab} />
        </View>
        {tab === "today" && <TodayTab attendance={attendance} />}
        {tab === "history" && <HistoryTab userId={profile.id} shift={attendance.shift} />}
        {tab === "regularize" && <RegularizeTab userId={profile.id} />}
        {tab === "leaves" && <LeavesTab userId={profile.id} />}
        {tab === "holidays" && <HolidaysTab />}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { marginBottom: 20 },
  body: { padding: isWeb ? 24 : 16, paddingBottom: 60 },
});

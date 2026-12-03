import { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { isWeb } from "../constants/layout";
import { webData } from "../web/globalStyles";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../constants/colors";
import { Punch } from "../attendance/types";
import PremiumInput from "./ui/PremiumInput";
import Avatar from "./ui/Avatar";

export interface Reportee {
  id: string;
  fullName: string;
  avatarUrl?: string | null;
}

interface ReporteesCardProps {
  reportees: Reportee[];
  punchByUserId: Map<string, Punch>;
  loading: boolean;
}

function statusFor(punch: Punch | undefined): { label: string; color: string } {
  if (punch?.checkOutAt) return { label: "Checked out", color: colors.muted };
  if (punch?.checkInAt) return { label: "Checked in", color: colors.status.complete };
  return { label: "Not checked in", color: colors.warning };
}

function ReporteeRow({ reportee, punch }: { reportee: Reportee; punch: Punch | undefined }) {
  const status = statusFor(punch);
  const router = useRouter();
  return (
    <Pressable
      style={styles.row}
      onPress={() => router.push(`/(app)/employee/${reportee.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`View ${reportee.fullName}'s profile`}
    >
      <Avatar name={reportee.fullName} avatarUrl={reportee.avatarUrl} size={32} />
      <View style={styles.rowText}>
        <Text style={styles.rowName} numberOfLines={1}>{reportee.fullName}</Text>
        <Text style={[styles.rowStatus, { color: status.color }]}>{status.label}</Text>
      </View>
    </Pressable>
  );
}

export default function ReporteesCard({ reportees, punchByUserId, loading }: ReporteesCardProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [search, setSearch] = useState("");

  const visible = reportees.slice(0, 5);
  const remaining = reportees.length - visible.length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return reportees;
    return reportees.filter((r) => r.fullName.toLowerCase().includes(q));
  }, [reportees, search]);

  if (!loading && reportees.length === 0) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Your team today</Text>

      {loading ? (
        <Text style={styles.emptyText}>Loading...</Text>
      ) : (
        <>
          {visible.map((r) => (
            <ReporteeRow key={r.id} reportee={r} punch={punchByUserId.get(r.id)} />
          ))}
          {remaining > 0 && (
            <Pressable onPress={() => setModalOpen(true)} accessibilityRole="button">
              <Text style={styles.moreLink}>Show {remaining} more</Text>
            </Pressable>
          )}
        </>
      )}

      <Modal visible={modalOpen} transparent animationType={isWeb ? "fade" : "slide"} statusBarTranslucent onRequestClose={() => setModalOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setModalOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Your team today</Text>
              <Pressable onPress={() => setModalOpen(false)} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </View>

            <PremiumInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search by name"
              style={styles.searchInput}
            />

            <FlatList
              data={filtered}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => <ReporteeRow reportee={item} punch={punchByUserId.get(item.id)} />}
              ListEmptyComponent={<Text style={styles.emptyText}>No matching employees.</Text>}
              style={styles.sheetList}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 16 },
  title: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: colors.text, marginBottom: 10 },
  emptyText: { color: colors.muted, fontSize: 13 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  rowText: { flex: 1 },
  rowName: { fontSize: 14, fontWeight: "600", color: colors.text },
  rowStatus: { fontSize: 12, lineHeight: 16 },
  moreLink: { color: colors.primary, fontWeight: "600", fontSize: 13, marginTop: 4 },

  backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: isWeb ? "center" : "flex-end" },
  sheet: {
    borderBottomLeftRadius: isWeb ? 12 : 0,
    borderBottomRightRadius: isWeb ? 12 : 0,
    backgroundColor: colors.card,
    borderTopLeftRadius: isWeb ? 12 : 24,
    borderTopRightRadius: isWeb ? 12 : 24,
    paddingTop: 16,
    paddingHorizontal: 20,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    maxHeight: "75%",
  },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  sheetTitle: { fontSize: 17, fontWeight: "600", color: colors.text },
  searchInput: { marginBottom: 10 },
  sheetList: { marginBottom: 20 },
});

import { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../constants/colors";
import { Punch } from "../attendance/types";
import PremiumInput from "./ui/PremiumInput";

export interface Reportee {
  id: string;
  fullName: string;
}

interface ReporteesCardProps {
  reportees: Reportee[];
  punchByUserId: Map<string, Punch>;
  loading: boolean;
}

function statusFor(punch: Punch | undefined): { label: string; color: string } {
  if (punch?.checkOutAt) return { label: "Checked out", color: colors.muted };
  if (punch?.checkInAt) return { label: "Checked in", color: colors.status.complete };
  return { label: "Yet to check-in", color: colors.danger };
}

function initials(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "?";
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
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{initials(reportee.fullName)}</Text>
      </View>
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

  const visible = reportees.slice(0, 3);
  const remaining = reportees.length - visible.length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return reportees;
    return reportees.filter((r) => r.fullName.toLowerCase().includes(q));
  }, [reportees, search]);

  if (!loading && reportees.length === 0) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Reportees</Text>

      {loading ? (
        <Text style={styles.emptyText}>Loading...</Text>
      ) : (
        <>
          {visible.map((r) => (
            <ReporteeRow key={r.id} reportee={r} punch={punchByUserId.get(r.id)} />
          ))}
          {remaining > 0 && (
            <Pressable onPress={() => setModalOpen(true)} accessibilityRole="button">
              <Text style={styles.moreLink}>+{remaining} More</Text>
            </Pressable>
          )}
        </>
      )}

      <Modal visible={modalOpen} transparent animationType="slide" statusBarTranslucent onRequestClose={() => setModalOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setModalOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Reportees</Text>
              <Pressable onPress={() => setModalOpen(false)} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={22} color={colors.muted} />
              </Pressable>
            </View>

            <PremiumInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search Employee"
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
  card: {
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    marginBottom: 20,
    shadowColor: colors.primaryDeep,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  title: { fontSize: 15, fontWeight: "700", color: colors.text, marginBottom: 10 },
  emptyText: { color: colors.muted, fontSize: 13 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: colors.white, fontWeight: "700", fontSize: 14 },
  rowText: { flex: 1 },
  rowName: { fontSize: 14, fontWeight: "600", color: colors.text },
  rowStatus: { fontSize: 12, fontWeight: "600", marginTop: 1 },
  moreLink: { color: colors.primary, fontWeight: "700", fontSize: 13, marginTop: 4 },

  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 16,
    paddingHorizontal: 20,
    maxHeight: "75%",
  },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  sheetTitle: { fontSize: 17, fontWeight: "700", color: colors.text },
  searchInput: { marginBottom: 10 },
  sheetList: { marginBottom: 20 },
});

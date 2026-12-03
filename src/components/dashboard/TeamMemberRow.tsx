import { View, Text, StyleSheet } from "react-native";
import { colors } from "../../constants/colors";
import Avatar from "../ui/Avatar";
import StatusPill, { PillTone } from "../ui/StatusPill";

export type MemberStatus = "complete" | "in_progress" | "pending";

// Derived from the person's open work (see team.tsx), so the labels describe
// their workload rather than one task's status.
const STATUS: Record<MemberStatus, { label: string; tone: PillTone }> = {
  complete: { label: "All clear", tone: "success" },
  in_progress: { label: "On track", tone: "info" },
  pending: { label: "Has overdue tasks", tone: "danger" },
};

interface TeamMemberRowProps {
  name: string;
  subtitle: string;
  status: MemberStatus;
  avatarUrl?: string | null;
}

export default function TeamMemberRow({ name, subtitle, status, avatarUrl }: TeamMemberRowProps) {
  return (
    <View style={styles.row}>
      <View style={styles.avatarWrap}>
        <Avatar name={name} avatarUrl={avatarUrl} size={36} />
      </View>
      <View style={styles.info}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <StatusPill label={STATUS[status].label} tone={STATUS[status].tone} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  avatarWrap: { marginRight: 12 },
  info: { flex: 1 },
  name: { fontSize: 14, fontWeight: "600", color: colors.text },
  subtitle: { fontSize: 12, color: colors.muted, marginTop: 2 },
});

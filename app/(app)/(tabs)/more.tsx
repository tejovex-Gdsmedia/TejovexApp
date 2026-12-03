import { useState } from "react";
import { Pressable, ScrollView, View, Text, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useAuth } from "../../../src/context/AuthContext";
import { colors } from "../../../src/constants/colors";
import Screen from "../../../src/components/layout/Screen";
import Avatar from "../../../src/components/ui/Avatar";
import StatusPill from "../../../src/components/ui/StatusPill";
import { isWeb } from "../../../src/constants/layout";
import PremiumButton from "../../../src/components/ui/PremiumButton";
import AppDialog from "../../../src/components/ui/AppDialog";

export default function MoreScreen() {
  const { profile, signOut } = useAuth();
  const router = useRouter();
  const isAttendanceAdmin = profile?.role === "manager" || profile?.role === "hr";
  const [dialog, setDialog] = useState<{
    title: string; message: string;
    confirmText?: string; confirmStyle?: "default" | "destructive";
    onConfirm?: () => void;
  } | null>(null);

  const confirmSignOut = () => {
    setDialog({
      title: "Sign out",
      message: "Are you sure you want to sign out?",
      confirmText: "Sign out",
      confirmStyle: "destructive",
      onConfirm: () => signOut(),
    });
  };

  return (
    <Screen watermark>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable
          style={styles.profileCard}
          onPress={() => router.push("/(app)/profile")}
          accessibilityRole="button"
          accessibilityLabel="View your profile"
        >
          <Avatar name={profile?.fullName ?? "?"} avatarUrl={profile?.avatarUrl} size={44} />
          <View style={styles.profileText}>
            <Text style={styles.name}>{profile?.fullName ?? "Unknown"}</Text>
            <Text style={styles.profileHint}>View your profile</Text>
          </View>
          <StatusPill
            label={profile?.role === "manager" ? "Manager" : profile?.role === "hr" ? "HR" : "Employee"}
            tone="info"
          />
        </Pressable>

        {isAttendanceAdmin && (
          <Pressable
            style={styles.linkRow}
            onPress={() => router.push("/(app)/settings/invite")}
            accessibilityRole="button"
            accessibilityLabel="Invite Employees"
          >
            <Ionicons name="person-add-outline" size={18} color={colors.muted} />
            <Text style={styles.linkRowText}>Invite employees</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        )}

        {isAttendanceAdmin && (
          <Pressable
            style={styles.linkRow}
            onPress={() => router.push("/(app)/settings/joining-details")}
            accessibilityRole="button"
          >
            <Ionicons name="document-text-outline" size={18} color={colors.muted} />
            <Text style={styles.linkRowText}>Joining details</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        )}

        {isAttendanceAdmin && (
          <Pressable
            style={styles.linkRow}
            onPress={() => router.push("/(app)/settings/whatsapp")}
            accessibilityRole="button"
            accessibilityLabel="WhatsApp Notifications"
          >
            <Ionicons name="logo-whatsapp" size={18} color={colors.muted} />
            <Text style={styles.linkRowText}>WhatsApp notifications</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        )}

        {isAttendanceAdmin && (
          <Pressable
            style={styles.linkRow}
            onPress={() => router.push("/(app)/settings/web-access")}
            accessibilityRole="button"
            accessibilityLabel="Web Access"
          >
            <Ionicons name="desktop-outline" size={18} color={colors.muted} />
            <Text style={styles.linkRowText}>Web access</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        )}

        <PremiumButton
          label="Sign out"
          onPress={confirmSignOut}
          variant="danger"
          accessibilityLabel="Sign out"
          style={styles.signOut}
        />

        <Text style={styles.version}>
          Task Manager v{Constants.expoConfig?.version ?? "1.0.0"}
        </Text>
      </ScrollView>

      <AppDialog
        visible={!!dialog}
        title={dialog?.title ?? ""}
        message={dialog?.message ?? ""}
        onDismiss={() => setDialog(null)}
        confirmText={dialog?.confirmText}
        confirmStyle={dialog?.confirmStyle}
        onConfirm={dialog?.onConfirm}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { padding: isWeb ? 24 : 16, gap: 8 },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    marginBottom: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  profileText: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, lineHeight: 24, fontWeight: "600", color: colors.text },
  profileHint: { fontSize: 13, lineHeight: 18, color: colors.muted },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  linkRowText: { flex: 1, fontSize: 14, fontWeight: "600", color: colors.text },
  signOut: { marginTop: 12 },
  version: { textAlign: "center", color: colors.muted, fontSize: 12, marginTop: 12, marginBottom: isWeb ? 24 : 100 },
});

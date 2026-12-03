import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "../../constants/colors";
import { useIsDesktopWeb } from "../../constants/layout";
import { webData } from "../../web/globalStyles";
import { NotificationItem } from "../../hooks/useNotifications";

function iconForType(type: NotificationItem["type"]) {
  if (type === "task") return { name: "checkmark-circle-outline" as const, color: colors.primary };
  if (type === "holiday") return { name: "calendar-outline" as const, color: colors.success };
  return { name: "document-text-outline" as const, color: colors.warning };
}

function formatTimestamp(d: Date): string {
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

interface NotificationsPanelProps {
  visible: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  onMarkAllRead?: () => void;
  onViewAll?: () => void;
}

export default function NotificationsPanel({
  visible,
  onClose,
  notifications,
  onMarkAllRead,
  onViewAll,
}: NotificationsPanelProps) {
  const desktop = useIsDesktopWeb();
  return (
    <Modal
      visible={visible}
      transparent
      animationType={desktop ? "none" : "slide"}
      onRequestClose={onClose}
    >
      <View style={[styles.overlayContainer, desktop && styles.overlayDesktop]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, desktop && styles.popover]} {...(desktop ? webData({ pop: "" }) : {})}>
          {desktop ? null : <View style={styles.handle} />}

          <View style={styles.header}>
            <Text style={styles.title}>Notifications</Text>
            <Pressable
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close notifications"
            >
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>

          <View style={styles.actions}>
            <Pressable
              onPress={() => { onMarkAllRead?.(); }}
              accessibilityRole="button"
              accessibilityLabel="Mark all as read"
            >
              <Text style={styles.actionText}>Mark all as read</Text>
            </Pressable>
            <View style={styles.actionDivider} />
            <Pressable
              onPress={() => { onViewAll?.(); onClose(); }}
              accessibilityRole="button"
              accessibilityLabel="View all notifications"
            >
              <Text style={[styles.actionText, styles.actionTextPrimary]}>View all</Text>
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={
              notifications.length === 0 ? styles.emptyContainer : styles.list
            }
          >
            {notifications.length === 0 ? (
              <View style={styles.empty}>
                <Ionicons
                  name="notifications-off-outline"
                  size={48}
                  color={colors.border}
                />
                <Text style={styles.emptyText}>No notifications</Text>
              </View>
            ) : (
              notifications.map((n) => {
                const icon = iconForType(n.type);
                return (
                  <View key={n.id} style={styles.item}>
                    <View
                      style={[
                        styles.itemIcon,
                        { backgroundColor: `${icon.color}1A` },
                      ]}
                    >
                      <Ionicons name={icon.name} size={20} color={icon.color} />
                    </View>
                    <View style={styles.itemContent}>
                      <Text style={styles.itemTitle}>{n.title}</Text>
                      <Text style={styles.itemBody} numberOfLines={2}>
                        {n.body}
                      </Text>
                    </View>
                    <Text style={styles.itemTime}>
                      {formatTimestamp(n.timestamp)}
                    </Text>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlayContainer: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: "flex-end",
  },
  // Desktop: a popover under the bell instead of a bottom sheet.
  overlayDesktop: { backgroundColor: "transparent", justifyContent: "flex-start", alignItems: "flex-end" },
  popover: {
    width: 380,
    marginTop: 60,
    marginRight: 24,
    maxHeight: 520,
    paddingBottom: 0,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.primaryDeep,
    shadowOpacity: 0.16,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: 12 },
  },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "80%",
    paddingBottom: 32,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: "center",
    marginTop: 10,
    marginBottom: 4,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontSize: 17, fontWeight: "600", color: colors.text },
  closeBtn: { padding: 6 },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 12,
  },
  actionText: { fontSize: 13, color: colors.muted, fontWeight: "600" },
  actionTextPrimary: { color: colors.primary },
  actionDivider: {
    width: 1,
    height: 14,
    backgroundColor: colors.border,
  },
  list: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  emptyContainer: { paddingVertical: 60, alignItems: "center" },
  empty: { alignItems: "center", gap: 12 },
  emptyText: { color: colors.muted, fontSize: 15 },
  item: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  itemContent: { flex: 1, gap: 2 },
  itemTitle: { fontSize: 13, fontWeight: "600", color: colors.text },
  itemBody: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  itemTime: { fontSize: 11, color: colors.muted, marginTop: 2 },
});

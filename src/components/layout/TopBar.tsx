import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../context/AuthContext";
import { colors } from "../../constants/colors";
import { isWeb, useIsDesktopWeb } from "../../constants/layout";
import { pageMeta } from "../../navigation/routes";
import { webData } from "../../web/globalStyles";
import TejovexLogo from "../brand/TejovexLogo";
import { useNotifications } from "../../hooks/useNotifications";
import NotificationsPanel from "./NotificationsPanel";
import Avatar from "../ui/Avatar";

export default function TopBar() {
  const { profile } = useAuth();
  const router = useRouter();
  const { notifications, count, markAllRead } = useNotifications();
  const [notifOpen, setNotifOpen] = useState(false);
  const desktop = useIsDesktopWeb();
  const pathname = usePathname();
  // Fixed at mount: a screen kept mounted underneath must not take on the
  // title of whatever opened above it.
  const [meta] = useState(() => pageMeta(pathname));

  if (!profile) return null;

  return (
    <>
      <View style={[styles.bar, isWeb && styles.webBar, desktop && styles.desktopBar]}>
        {isWeb ? (
          <View style={styles.titleRow}>
            {meta.parent ? (
              <Pressable
                style={styles.backBtn}
                onPress={() => (router.canGoBack() ? router.back() : router.replace(meta.parent!))}
                accessibilityRole="button"
                accessibilityLabel="Back"
                {...webData({ hover: "quiet" })}
              >
                <Ionicons name="arrow-back" size={18} color={colors.text} />
              </Pressable>
            ) : !desktop ? (
              <TejovexLogo variant="icon" size={26} />
            ) : null}
            <Text style={styles.title} role="heading" aria-level={1} numberOfLines={1}>{meta.title}</Text>
          </View>
        ) : (
          <TejovexLogo variant="icon" size={36} />
        )}

        <View style={styles.actions}>
          <Pressable
            style={styles.iconBtn}
            onPress={() => setNotifOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Notifications${count > 0 ? `, ${count} new` : ""}`}
          >
            <Ionicons
              name="notifications-outline"
              size={isWeb ? 20 : 22}
              color={colors.text}
            />
            {count > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {count > 99 ? "99+" : String(count)}
                </Text>
              </View>
            )}
          </Pressable>

          <Pressable
            onPress={() => router.push("/(app)/profile")}
            accessibilityRole="button"
            accessibilityLabel={`Account: ${profile.fullName}`}
          >
            <Avatar name={profile.fullName} avatarUrl={profile.avatarUrl} size={isWeb ? 32 : 36} />
          </Pressable>
        </View>
      </View>

      <NotificationsPanel
        visible={notifOpen}
        onClose={() => setNotifOpen(false)}
        notifications={notifications}
        onMarkAllRead={markAllRead}
        onViewAll={() => {
          setNotifOpen(false);
          router.push("/(app)/notifications");
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    backgroundColor: colors.card,
    borderRadius: 24,
    shadowColor: colors.primaryDeep,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
    zIndex: 1,
  },
  webBar: {
    paddingHorizontal: 16,
    borderRadius: 0,
    shadowOpacity: 0,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  desktopBar: { paddingHorizontal: 24 },
  titleRow: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
  title: { flexShrink: 1, fontSize: 16, fontWeight: "600", color: colors.text },
  backBtn: { width: 34, height: 34, marginLeft: -8, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeText: {
    color: colors.white,
    fontSize: 9,
    fontWeight: "600",
  },
});

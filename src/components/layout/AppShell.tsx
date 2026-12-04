import { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Link, usePathname } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../context/AuthContext";
import { colors } from "../../constants/colors";
import { surfaces } from "../../constants/surfaces";
import { isWeb, SIDEBAR_WIDTH, useIsDesktopWeb } from "../../constants/layout";
import { bottomBarItems, NavItem, sidebarSections } from "../../navigation/routes";
import { webData } from "../../web/globalStyles";
import TejovexLogo from "../brand/TejovexLogo";

/**
 * Web navigation: a persistent sidebar on desktop, a bottom bar on narrow
 * windows. Native keeps its own tab bar, so this only passes children through.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const desktop = useIsDesktopWeb();
  if (!isWeb) return <>{children}</>;

  // `children` stays at the same position in both layouts so resizing the
  // window never remounts the navigator.
  return (
    <View style={[styles.shell, desktop && styles.shellDesktop]}>
      {desktop ? <Sidebar /> : null}
      <View style={styles.content}>{children}</View>
      {desktop ? null : <BottomBar />}
    </View>
  );
}

function Sidebar() {
  const { profile, company } = useAuth();
  const pathname = usePathname();
  if (!profile) return null;

  return (
    <View style={styles.sidebar} role="navigation" aria-label="Main">
      <View style={styles.brand}>
        <TejovexLogo variant="icon" size={28} />
        <Text style={styles.brandName} numberOfLines={1}>{company?.name ?? "Tejovex"}</Text>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.links}>
        {sidebarSections(profile.role).map((section, i) => (
          <View key={section.title ?? i} style={styles.section}>
            {section.title ? <Text style={styles.sectionTitle}>{section.title}</Text> : null}
            {section.items.map((item) => (
              <SidebarLink key={item.label} item={item} active={item.match.test(pathname)} />
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

function SidebarLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link href={item.href} asChild>
      <Pressable
        style={StyleSheet.flatten([styles.link, active && styles.linkActive])}
        aria-current={active ? "page" : undefined}
        {...webData({ hover: active ? "none" : "quiet" })}
      >
        <Ionicons name={active ? item.activeIcon : item.icon} size={18} color={active ? colors.primary : colors.muted} />
        <Text style={[styles.linkText, active && styles.linkTextActive]}>{item.label}</Text>
      </Pressable>
    </Link>
  );
}

function BottomBar() {
  const { profile } = useAuth();
  const pathname = usePathname();
  if (!profile) return null;

  return (
    <View style={styles.bottomBar} role="navigation" aria-label="Main">
      {bottomBarItems(profile.role).map((item) => {
        const active = item.match.test(pathname);
        return (
          <Link key={item.label} href={item.href} asChild>
            <Pressable style={StyleSheet.flatten([styles.bottomItem, active && styles.linkActive])} aria-current={active ? "page" : undefined}>
              <Ionicons name={active ? item.activeIcon : item.icon} size={22} color={active ? colors.primary : colors.muted} />
              <Text style={[styles.bottomText, active && styles.linkTextActive]}>{item.label}</Text>
            </Pressable>
          </Link>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.background },
  shellDesktop: { flexDirection: "row" },
  content: { flex: 1, minWidth: 0, minHeight: 0 },

  sidebar: {
    width: SIDEBAR_WIDTH,
    paddingHorizontal: 8,
    backgroundColor: colors.background,
  },
  brand: { height: 72, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14 },
  links: { paddingHorizontal: 10, paddingBottom: 16 },
  brandName: { flex: 1, fontSize: 14, fontWeight: "600", color: colors.text },
  section: { gap: 10, marginTop: 8, marginBottom: 8 },
  sectionTitle: { fontSize: 12, fontWeight: "600", color: colors.muted, paddingHorizontal: 6 },
  link: { flexDirection: "row", alignItems: "center", gap: 10, height: 38, paddingHorizontal: 12, borderRadius: 10, ...surfaces.raisedSmall },
  linkActive: { ...surfaces.pressed },
  linkText: { fontSize: 13, fontWeight: "600", color: colors.muted },
  linkTextActive: { color: colors.primary },

  bottomBar: {
    flexDirection: "row",
    gap: 4,
    height: 64,
    margin: 12,
    marginTop: 8,
    padding: 6,
    borderRadius: 18,
    ...surfaces.raised,
  },
  bottomItem: { flex: 1, minWidth: 0, borderRadius: 12, borderWidth: 1, borderColor: "transparent", alignItems: "center", justifyContent: "center", gap: 2 },
  bottomText: { fontSize: 11, fontWeight: "600", color: colors.muted },
});

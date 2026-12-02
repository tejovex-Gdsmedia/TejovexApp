import { useEffect } from "react";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, Platform, View, Text, Pressable, StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { Ionicons } from "@expo/vector-icons";
import { AuthProvider, useAuth } from "../src/context/AuthContext";
import { useTaskStore } from "../src/store/taskStore";
import { setAttendanceCompanyId } from "../src/attendance/api";
import { setupNotifications, syncReminders } from "../src/utils/notifications";
import { colors } from "../src/constants/colors";
import { WEB_MAX_WIDTH } from "../src/constants/layout";

// Module-level, not a ref: see the comment on the effect below for why a
// per-instance ref can't actually guard this.
let lastNavigatedUserId: string | null = null;

function RootLayoutNav() {
  const { session, profile, company, loading, signingUp, signOut } = useAuth();
  const router = useRouter();

  // Load the icon font once, up front, so every <Ionicons> instance doesn't
  // independently retry its own download and throw its own uncaught rejection.
  const [fontsReady, fontError] = useFonts(Ionicons.font);

  // Synchronized during render, not inside a useEffect: React fires a
  // child's mount effects before a parent's LATER effects within the same
  // commit, so when `company` first becomes available and Stack.Protected
  // mounts the (app) screens in that same commit, a screen's own
  // mount-time query could fire before an effect here had a chance to set
  // these — seen for real as "invalid input syntax for type uuid: 'null'"
  // from a screen's attendance query. Writing a module-level primitive is
  // safe to do during render (cheap, idempotent, not a DOM/subscription
  // side effect), unlike the heavier one-time work below.
  if (company) {
    useTaskStore.getState().setCompanyId(company.id);
    setAttendanceCompanyId(company.id);
  } else {
    useTaskStore.getState().setCompanyId(null);
    setAttendanceCompanyId(null);
  }

  // Load this user's tasks (and sync reminders) once signed in; clear on sign-out.
  // Also gated on `company`, not just session+profile — right after signUp()
  // there's a brief window where profile exists but company_id is still
  // null (create-company/accept-invite hasn't run yet); fetchTasks() would
  // have nothing to scope to during that window anyway.
  useEffect(() => {
    if (!session || !profile || !company) {
      useTaskStore.getState().reset();
      return;
    }

    setupNotifications();
    useTaskStore.getState().fetchTasks();
  }, [session, profile, company]);

  // Single source of truth for the post-login landing route. Without this,
  // Stack.Protected flipping (auth) -> (app) visible doesn't by itself
  // navigate anywhere specific — Expo Router resolves the newly-visible
  // group to its nearest nested index route, which is (tabs)/index (the
  // task Dashboard), not the attendance/home.tsx sibling screen, no matter
  // how (app)/_layout.tsx orders its own <Stack.Screen> children. This
  // covers every way a session can appear: sign-in, sign-up, and cold
  // start with an already-valid session — each just sets the same
  // session/profile state this effect watches.
  //
  // The guard is a module-level variable, not a useRef, and deliberately
  // has no "reset to null" branch. Both were tried and both caused a
  // continuous remount loop of the whole root layout, confirmed via
  // mount/unmount logging: calling router.replace() here — even just once —
  // destabilizes Expo Router into remounting this tree; the remount then
  // naturally passes through session/profile's initial `null` state (every
  // fresh component instance starts there before the async session check
  // resolves), and any reset-on-null condition — on EITHER a useRef (wiped
  // by the remount itself) or a module-level variable with a reset branch
  // (re-armed by that same transient null) — lets this effect fire
  // router.replace() again, re-triggering the remount: a tight,
  // self-sustaining cycle, with every underlying auth query still
  // succeeding each time (the UI was never actually broken, it just never
  // stayed on one render long enough to show anything past the loading
  // spinner). A module-level variable with NO reset branch is the only
  // combination that holds: it survives the one remount this still causes,
  // so the guard actually prevents a second call. Trade-off: if the same
  // user signs out and back in within one JS lifetime (no full reload in
  // between), this won't re-fire — acceptable; a different user signing in
  // still works, since their id won't match.
  useEffect(() => {
    if (session && profile && !signingUp && lastNavigatedUserId !== session.user.id) {
      lastNavigatedUserId = session.user.id;
      router.replace("/(app)/home");
    }
  }, [session, profile, signingUp, router]);

  useEffect(() => {
    syncReminders(useTaskStore.getState().tasks);
    const unsubscribe = useTaskStore.subscribe((state, prev) => {
      if (state.tasks !== prev.tasks) {
        syncReminders(state.tasks);
      }
    });
    return unsubscribe;
  }, []);

  if (loading || (!fontsReady && !fontError)) {
    return (
      <View style={styles.webOuter}>
        <View style={[styles.webInner, styles.center]}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </View>
    );
  }

  if (session && !profile) {
    return (
      <View style={styles.webOuter}>
        <View style={[styles.webInner, styles.center]}>
          <Text style={styles.errorText}>Unable to load your profile.</Text>
          <Pressable onPress={signOut} style={styles.signOutBtn}>
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.webOuter}>
      <View style={styles.webInner}>
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false }}>
          {/* This project auto-confirms email, so a session exists the
              instant signUp() calls auth.signUp() — before create-company/
              accept-invite have run. Without the `signingUp` override here
              too, this guard alone would already unmount the sign-up/join
              screen at that point (see AuthContext.signUp()'s own comment). */}
          <Stack.Protected guard={!session || signingUp}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>

          <Stack.Protected guard={!!session && !signingUp}>
            <Stack.Screen name="(app)" />
          </Stack.Protected>
        </Stack>
      </View>
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <RootLayoutNav />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  // On native this is a plain flex:1 pass-through (no visual change). On a
  // real desktop browser window it keeps the app's mobile-first layout
  // (fixed paddings, bottom tabs, etc.) from stretching edge-to-edge by
  // centering it into a phone-width column instead — same width every
  // screen already assumes, just no longer equal to the full window.
  webOuter: {
    flex: 1,
    alignItems: "center",
    backgroundColor: Platform.OS === "web" ? colors.border : colors.background,
  },
  webInner: {
    flex: 1,
    width: "100%",
    maxWidth: Platform.OS === "web" ? WEB_MAX_WIDTH : undefined,
    backgroundColor: colors.background,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
    padding: 20,
  },
  errorText: { fontSize: 15, color: colors.muted, marginBottom: 16 },
  signOutBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  signOutText: { color: colors.white, fontWeight: "700" },
});

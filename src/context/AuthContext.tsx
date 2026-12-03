import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  ReactNode,
  Dispatch,
  SetStateAction,
} from "react";
import { Platform } from "react-native";
import { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import {
  Company,
  CompanyRow,
  mapCompany,
  Profile,
  ProfileRow,
  mapProfile,
} from "../types/task";
import { registerPushToken, setupNotifications } from "../utils/notifications";
import { recordPunch } from "../attendance/api";
import { enforceWebLoginRestrictions, requestBrowserLocation, setWebPunching, webPunching } from "../attendance/webLoginGuard";

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  company: Company | null;
  setCompany: Dispatch<SetStateAction<Company | null>>;
  loading: boolean;
  signingUp: boolean;
  /** Signed in, but the account belongs to no company yet. */
  needsCompany: boolean;
  refreshProfile: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    fullName: string,
    email: string,
    password: string,
    phone: string,
    whatsappNumber: string,
    companyName: string
  ) => Promise<{ needsEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingUp, setSigningUp] = useState(false);
  const [needsCompany, setNeedsCompany] = useState(false);
  // Same flag as `signingUp`, readable from the auth listener below.
  const signingUpRef = useRef(false);

  const loadProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, role, phone, company_id, avatar_url, date_of_joining, created_at")
      .eq("id", userId)
      .single();

    if (error) {
      console.warn("Failed to load profile:", error.message);
      setProfile(null);
      setCompany(null);
      setNeedsCompany(false);
      return;
    }

    const row = data as ProfileRow;
    setProfile(mapProfile(row));

    // Brief window right after signUp(), before create-company/accept-invite
    // has run, where a profile legitimately has no company yet.
    if (!row.company_id) {
      setCompany(null);
      setNeedsCompany(true);
      return;
    }

    const { data: companyRow, error: companyError } = await supabase
      .from("companies")
      .select("id, name, slug, owner_id")
      .eq("id", row.company_id)
      .single();

    if (companyError) {
      console.warn("Failed to load company:", companyError.message);
      setCompany(null);
      setNeedsCompany(false);
      return;
    }

    setCompany(mapCompany(companyRow as CompanyRow));
    setNeedsCompany(false);
  }, []);

  useEffect(() => {
    let isMounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!isMounted) return;
      setSession(data.session);
      try {
        if (data.session) {
          await loadProfile(data.session.user.id);
        }
      } catch (err) {
        // Whatever throws here was previously left uncaught, silently
        // leaving `loading` stuck true forever (it's set in `finally`
        // below instead of after this block) — surface it instead.
        console.error("[AuthContext] loadProfile threw on initial load:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    });

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        if (!isMounted) return;
        // Keep the loading spinner visible while we fetch the profile.
        // Without this, React renders once with session set but profile null,
        // which briefly shows the "Unable to load your profile" error screen.
        // Not during signUp(): the spinner replaces the sign-up screen, and
        // any error it was about to show is lost. signUp() loads the profile
        // itself once the company and role are in place.
        const duringSignUp = signingUpRef.current;
        if (!duringSignUp) setLoading(true);
        setSession(newSession);

        // Supabase's own guidance: never await a Supabase call directly
        // inside this callback. It holds an internal auth lock while
        // running, and loadProfile()'s own queries need that same lock
        // (every Postgrest call attaches the current session token) —
        // awaiting them in here can deadlock in some environments.
        // Deferring to the next tick releases the lock first. (The repeated
        // onAuthStateChange firing seen while debugging this was actually a
        // separate bug — app/_layout.tsx's router.replace() loop — not this;
        // this deferral is still correct practice regardless.)
        setTimeout(async () => {
          if (!isMounted) return;

          try {
            if (newSession) {
              if (!duringSignUp) await loadProfile(newSession.user.id);
              // Register this device for push notifications after sign-in
              setupNotifications().then((granted) => {
                if (granted) registerPushToken(newSession.user.id).catch(() => {});
              });
            } else {
              setProfile(null);
              setCompany(null);
              setNeedsCompany(false);
            }
          } catch (err) {
            console.error("[AuthContext] loadProfile threw on auth state change:", err);
          } finally {
            if (isMounted) setLoading(false);
          }
        }, 0);
      }
    );

    return () => {
      isMounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    // Web portal only (PRD: office IP allowlist + GPS geofence + VPN
    // detection, opt-in per company — see webLoginGuard.ts). Mobile is
    // untouched, and keeps the single signInWithPassword() call below.
    //
    // This has to run BEFORE the real signInWithPassword() call, not after:
    // that call persists the session and fires onAuthStateChange the
    // instant it succeeds, and the rest of the app (root layout's route
    // guard) reacts to that immediately — there's no way to hold it back
    // while an async check runs afterward. Rejecting post-hoc by signing
    // back out loses the race against that navigation and strands the user
    // back on /sign-in with no visible error. enforceWebLoginRestrictions()
    // verifies the password itself via a separate, unpersisted call, so
    // nothing here is signed in yet when it throws.
    let webCheckIn: { lat: number | null; lng: number | null } | null = null;
    if (Platform.OS === "web") {
      webCheckIn = await enforceWebLoginRestrictions(email, password);
    }

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;

    if (Platform.OS === "web") setWebPunching(!!webCheckIn);

    if (webCheckIn) {
      // Best-effort auto check-in: a business-rule response (already
      // checked in today, non-working day, wfh with no office, etc.) is
      // not a login failure and must never block it.
      recordPunch({ type: "check_in", lat: webCheckIn.lat, lng: webCheckIn.lng, method: "web" }).catch(() => {});
    }
  }, []);

  const signUp = useCallback(
    async (
      fullName: string,
      email: string,
      password: string,
      phone: string,
      whatsappNumber: string,
      companyName: string
    ) => {
      // This project auto-confirms email, so auth.signUp() below persists a
      // session immediately — and app/_layout.tsx's Stack.Protected switches
      // from (auth) to (app) the instant a session exists, unmounting the
      // calling sign-up/join screen, well before create-company/accept-invite
      // below have had a chance to run or resolve. That both flashes the
      // DB-default Employee/no-company profile and, if the invite/company
      // call then fails, means the catch block's error dialog renders on an
      // already-unmounted screen. `signingUp` tells _layout.tsx to keep
      // showing (auth) regardless of `session` until this whole function —
      // including the final loadProfile() refresh — settles, success or
      // failure. Always cleared in `finally` so it can never get stuck true.
      signingUpRef.current = true;
      setSigningUp(true);
      try {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName, phone, whatsapp_number: whatsappNumber } },
        });
        if (error) throw error;

        const userId = data.user?.id;

        if (userId) {
          const { data: result, error: fnError } = await supabase.functions.invoke(
            "create-company",
            { body: { company_name: companyName, user_id: userId } }
          );
          if (fnError || !result?.ok) {
            // Sign back out so a failed signup always lands back on sign-in
            // instead of leaving a broken, company-less account signed in.
            await supabase.auth.signOut().catch(() => {});
            throw new Error(fnError?.message ?? "Could not create your company.");
          }
        }

        // signUp() above may already have fired onAuthStateChange with a
        // session (loadProfile mid-flight, before the company was assigned
        // above) — re-fetch now so context reflects the real company_id.
        if (data.session && userId) {
          await loadProfile(userId);
        }

        return { needsEmailConfirmation: !data.session };
      } finally {
        signingUpRef.current = false;
        setSigningUp(false);
      }
    },
    [loadProfile]
  );

  const signOut = useCallback(async () => {
    // Auto check-out on explicit logout only (web portal, and only when Web
    // Access was on at sign-in; never on tab/
    // browser close, since that never calls this). Best-effort: a denied
    // location or a business-rule rejection must never block signing out.
    if (Platform.OS === "web" && webPunching()) {
      setWebPunching(false);
      try {
        const location = await requestBrowserLocation();
        await recordPunch({ type: "check_out", lat: location?.lat ?? null, lng: location?.lng ?? null, method: "web" });
      } catch {
        // ignored — see above
      }
    }

    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, []);

  // Re-fetches the signed-in user's own profile (and company) from
  // Supabase. Callers use this after changing something about themselves
  // elsewhere (e.g. uploading a new avatar from the profile detail screen)
  // so the TopBar, home screen, etc. pick up the change immediately instead
  // of waiting for the next sign-in/auth-state event.
  const refreshProfile = useCallback(async () => {
    if (!session) return;
    await loadProfile(session.user.id);
  }, [session, loadProfile]);

  return (
    <AuthContext.Provider
      value={{ session, profile, company, setCompany, loading, signingUp, needsCompany, refreshProfile, signIn, signUp, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

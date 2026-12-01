import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  ReactNode,
  Dispatch,
  SetStateAction,
} from "react";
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

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  company: Company | null;
  setCompany: Dispatch<SetStateAction<Company | null>>;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    fullName: string,
    email: string,
    password: string,
    phone: string,
    whatsappNumber: string,
    companyName?: string,
    inviteToken?: string
  ) => Promise<{ needsEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, role, phone, company_id")
      .eq("id", userId)
      .single();

    if (error) {
      console.warn("Failed to load profile:", error.message);
      setProfile(null);
      setCompany(null);
      return;
    }

    const row = data as ProfileRow;
    setProfile(mapProfile(row));

    // Brief window right after signUp(), before create-company/accept-invite
    // has run, where a profile legitimately has no company yet.
    if (!row.company_id) {
      setCompany(null);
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
      return;
    }

    setCompany(mapCompany(companyRow as CompanyRow));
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
        setLoading(true);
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
              await loadProfile(newSession.user.id);
              // Register this device for push notifications after sign-in
              setupNotifications().then((granted) => {
                if (granted) registerPushToken(newSession.user.id).catch(() => {});
              });
            } else {
              setProfile(null);
              setCompany(null);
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
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
  }, []);

  const signUp = useCallback(
    async (
      fullName: string,
      email: string,
      password: string,
      phone: string,
      whatsappNumber: string,
      companyName?: string,
      inviteToken?: string
    ) => {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName, phone, whatsapp_number: whatsappNumber } },
      });
      if (error) throw error;

      const userId = data.user?.id;

      if (userId && companyName) {
        const { data: result, error: fnError } = await supabase.functions.invoke(
          "create-company",
          { body: { company_name: companyName, user_id: userId } }
        );
        if (fnError || !result?.ok) {
          throw new Error(fnError?.message ?? "Could not create your company.");
        }
      } else if (userId && inviteToken) {
        const { data: result, error: fnError } = await supabase.functions.invoke(
          "accept-invite",
          { body: { token: inviteToken, user_id: userId } }
        );
        if (fnError || !result?.ok) {
          throw new Error(
            result?.reason === "invalid_token"
              ? "This invite link is invalid or has expired."
              : fnError?.message ?? "Could not accept the invite."
          );
        }
      }

      // signUp() above may already have fired onAuthStateChange with a
      // session (loadProfile mid-flight, before the company was assigned
      // above) — re-fetch now so context reflects the real company_id.
      if (data.session && userId) {
        await loadProfile(userId);
      }

      return { needsEmailConfirmation: !data.session };
    },
    [loadProfile]
  );

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, []);

  return (
    <AuthContext.Provider
      value={{ session, profile, company, setCompany, loading, signIn, signUp, signOut }}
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

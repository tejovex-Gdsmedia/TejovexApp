// Web portal login gate (office IP allowlist + GPS geofence + VPN/proxy
// detection) — called from src/context/AuthContext.tsx's signIn(), web only.
// Mobile never imports this module.
//
// Runs entirely BEFORE the real, persisted sign-in. supabase-js's own
// signInWithPassword() both verifies the password AND immediately persists
// + broadcasts the new session (onAuthStateChange fires synchronously),
// which the rest of the app reacts to right away (root layout routes to
// /home the instant a session exists) — there is no way to delay that once
// it's called. So verifying this gate has to happen against a SEPARATE,
// unpersisted password check first: a raw call to GoTrue's own token
// endpoint, bypassing the shared `supabase` client entirely, just to get a
// short-lived access token to probe the guard with. Only once the guard
// passes does AuthContext.signIn() call the real supabase.auth.signInWithPassword().
// (An earlier version ran the guard after the real sign-in and signed back
// out on rejection — that raced against the app's own session-driven
// navigation and could silently strand the user back on /sign-in with no
// error shown, since by the time it rejected, the screen that was meant to
// show the message had already unmounted and remounted.)
//
// Deliberately two round-trips to supabase/functions/web-login-guard rather
// than one: the first call carries no location at all, so a company that
// hasn't opted into this feature (web_login_enabled = false, the default)
// never triggers a browser location permission prompt on login — that
// would be a real UX regression for every other company on this app, not
// just the one that turned the feature on. Only once the guard reports
// back that THIS company both has it enabled and actually needs a location
// (an office work-mode employee) do we ask the browser for one and retry.

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

interface GuardResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  message?: string;
}

function requestBrowserLocation(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}

const WEB_PUNCH_KEY = "tejovex:web-punch";

/** Whether this browser's sign-in checked the person in, so signing out should check them out. */
export function webPunching(): boolean {
  return window.localStorage.getItem(WEB_PUNCH_KEY) === "1";
}

export function setWebPunching(on: boolean) {
  if (on) window.localStorage.setItem(WEB_PUNCH_KEY, "1");
  else window.localStorage.removeItem(WEB_PUNCH_KEY);
}

/**
 * Verifies email/password against Supabase Auth WITHOUT using the shared
 * `supabase` client — a raw call to GoTrue's own REST endpoint, so nothing
 * is persisted and no onAuthStateChange listener anywhere in the app fires.
 * Throws with Supabase's own message on bad credentials (sign-in.tsx shows
 * it exactly as it would have from a direct signInWithPassword() failure).
 */
async function verifyPasswordOnly(email: string, password: string): Promise<string> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.access_token) {
    throw new Error(body?.error_description || body?.msg || "Invalid email or password.");
  }
  return body.access_token as string;
}

async function callGuard(token: string, lat: number | null, lng: number | null): Promise<GuardResult> {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/web-login-guard`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ lat, lng }),
    });
    if (!res.ok) {
      console.warn("[webLoginGuard] guard call failed, allowing login:", res.status);
      return { ok: true, skipped: true };
    }
    return (await res.json()) as GuardResult;
  } catch (error) {
    // The guard function itself is unreachable (deploy/CORS/network issue) —
    // fail open rather than lock every web login out over an infra hiccup
    // in a brand-new, opt-in-only feature.
    console.warn("[webLoginGuard] guard call threw, allowing login:", error);
    return { ok: true, skipped: true };
  }
}

interface WebAccess {
  ok: boolean;
  enabled: boolean;
  ip_listed: boolean;
  ip_matches: boolean;
  ip: string | null;
}

async function callRpc(token: string, name: string, args: Record<string, unknown>): Promise<Response> {
  return fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify(args),
  });
}

/** The database's answer on whether this connection is the office one, or null if it couldn't be asked. */
async function checkWebAccess(token: string): Promise<WebAccess | null> {
  try {
    const res = await callRpc(token, "check_web_access", {});
    return res.ok ? ((await res.json()) as WebAccess) : null;
  } catch {
    return null;
  }
}

/**
 * Verifies the password, then checks where the person is signing in from, all
 * before any session is created. The office internet address is enough on its
 * own. Location and VPN checks only apply when it can't decide: people working
 * from home, and companies with no office address saved.
 *
 * Resolves with whether to check the person in (false when Web Access is off),
 * or throws an Error whose message is meant to be shown to the user.
 */
export async function enforceWebLoginRestrictions(email: string, password: string): Promise<boolean> {
  const token = await verifyPasswordOnly(email, password);

  const access = await checkWebAccess(token);
  if (access && !access.enabled) return false;
  if (access && !access.ok) {
    await callRpc(token, "log_attendance_attempt", { p_type: "web_login", p_reason: "ip_not_allowed" }).catch(() => {});
    throw new Error("The website only works on the office internet. Connect to the office Wi-Fi or network and try again.");
  }
  if (access?.ip_matches) return true;

  let result = await callGuard(token, null, null);
  if (result.skipped) return false;

  if (!result.ok && result.reason === "location_denied") {
    const location = await requestBrowserLocation();
    if (location) result = await callGuard(token, location.lat, location.lng);
  }
  if (!result.ok) {
    throw new Error(result.message ?? "You can't log in to the web portal right now.");
  }
  return true;
}

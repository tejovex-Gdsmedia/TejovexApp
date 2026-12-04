// The office internet address is checked first, by check_web_access() in the
// database (see src/attendance/webLoginGuard.ts). This only runs when that
// can't decide: home workers, and companies with no office address saved.
//
// Gates the web portal's login itself (not the mobile app, which never
// calls this) behind an office IP allowlist + GPS geofence + VPN/proxy
// detection, per company — called by src/context/AuthContext.tsx right
// after supabase.auth.signInWithPassword() succeeds, before the session is
// allowed to stand. On any rejection the client discards that session
// (auth.signOut()) and shows the returned `message` verbatim.
//
// Off by default: a company with web_login_enabled = false (the default —
// see supabase/migrations/add_web_login_restriction.sql) gets {ok:true,
// skipped:true} unconditionally, so this never locks out a company that
// hasn't opted in and configured offices/allowlist for it yet.
//
// Judgment calls made here, flagged rather than silently assumed:
// - work_mode = 'wfh' employees skip the IP-allowlist/geofence checks
//   (there is no office to check them against) but are still VPN-checked.
// - If the IPQualityScore call itself errors or times out, this fails
//   OPEN (treated as not-VPN) rather than blocking every web login on a
//   third-party outage.
// - An office employee with no attendance_settings/office assigned yet
//   fails OPEN on the geofence check specifically (nothing to check
//   against) but is still subject to VPN/IP checks above.

import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

// Mirrors public.distance_meters() in supabase/attendance.sql exactly
// (spherical law of cosines, Earth radius 6371000m) so the web gate agrees
// with the mobile app's own office-radius check.
function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dPhi = toRad(lat2 - lat1);
  const dLambda = toRad(lng2 - lng1);
  const a =
    Math.sin(dPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

function getClientIp(req: Request): string | null {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip");
}

async function checkVpn(ip: string, apiKey: string): Promise<boolean> {
  try {
    const res = await fetch(
      `https://ipqualityscore.com/api/json/ip/${apiKey}/${encodeURIComponent(ip)}?strictness=1`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return false; // fail open — see module header
    const data = await res.json();
    if (data?.success === false) return false;
    return !!(data?.vpn || data?.proxy || data?.tor);
  } catch {
    return false; // fail open — see module header
  }
}

async function logBlockedAttempt(
  admin: ReturnType<typeof createClient>,
  userId: string,
  reason: string,
  lat: number | null,
  lng: number | null,
  distance: number | null = null
) {
  await admin.from("attendance_attempts").insert({
    user_id: userId,
    type: "web_login",
    reason,
    lat,
    lng,
    distance_meters: distance,
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header." }, 401);

    const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userError } = await callerClient.auth.getUser();
    if (userError || !userData?.user) {
      return json({ error: "Invalid or expired session." }, 401);
    }
    const userId = userData.user.id;

    const { data: callerProfile, error: profileError } = await callerClient
      .from("profiles")
      .select("company_id")
      .eq("id", userId)
      .single();

    if (profileError || !callerProfile?.company_id) {
      // No company yet (e.g. mid-signup) — nothing to gate against.
      return json({ ok: true, skipped: true });
    }
    const companyId = callerProfile.company_id as string;

    const body = await req.json().catch(() => ({}));
    const lat = typeof body?.lat === "number" ? body.lat : null;
    const lng = typeof body?.lng === "number" ? body.lng : null;

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    const { data: settings } = await admin
      .from("company_settings")
      .select("web_login_enabled, web_login_ip_allowlist, web_login_ipqs_api_key, web_geofence_buffer_meters")
      .eq("company_id", companyId)
      .maybeSingle();

    if (!settings?.web_login_enabled) {
      return json({ ok: true, skipped: true });
    }

    const ip = getClientIp(req);

    if (settings.web_login_ipqs_api_key && ip) {
      const isVpn = await checkVpn(ip, settings.web_login_ipqs_api_key);
      if (isVpn) {
        await logBlockedAttempt(admin, userId, "vpn_detected", lat, lng);
        return json({
          ok: false,
          reason: "vpn_detected",
          message: "Web access isn't allowed over a VPN or proxy connection. Please disable it and try again.",
        });
      }
    }

    const { data: empSettings } = await admin
      .from("attendance_settings")
      .select("work_mode, office_id")
      .eq("user_id", userId)
      .maybeSingle();

    const allowlist: string[] = settings.web_login_ip_allowlist ?? [];
    if (empSettings?.work_mode !== "wfh" && allowlist.length > 0 && ip && !allowlist.includes(ip)) {
      await logBlockedAttempt(admin, userId, "ip_not_allowed", lat, lng);
      return json({
        ok: false,
        reason: "ip_not_allowed",
        message: "The web portal can only be used from a registered office computer.",
      });
    }

    if (empSettings && empSettings.work_mode === "office" && empSettings.office_id) {
      if (lat === null || lng === null) {
        await logBlockedAttempt(admin, userId, "location_denied", lat, lng);
        return json({
          ok: false,
          reason: "location_denied",
          message: "Location access is required to log in from the web portal. Please allow location access and try again.",
        });
      }

      const { data: office } = await admin
        .from("offices")
        .select("latitude, longitude, radius_meters")
        .eq("id", empSettings.office_id)
        .maybeSingle();

      if (office) {
        const buffer = Math.max(office.radius_meters, settings.web_geofence_buffer_meters ?? 150);
        const distance = distanceMeters(lat, lng, office.latitude, office.longitude);
        if (distance > buffer) {
          await logBlockedAttempt(admin, userId, "outside_radius", lat, lng, distance);
          return json({
            ok: false,
            reason: "outside_radius",
            message: "You're too far from your assigned office to log in from the web portal.",
          });
        }
      }
    }

    return json({ ok: true, skipped: false });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected error." }, 500);
  }
});

// Multi-tenancy signup: joins the calling user to the company that issued
// the given invite token, with the role the invite specifies. Called from
// AuthContext.signUp() right after auth.signUp(), and later from the public
// /join screen's own signup flow.
//
// Identity resolution and the one-time guard mirror create-company/index.ts
// — see the comment there for why the user_id fallback is safe.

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

async function resolveCallerId(req: Request, bodyUserId: string | undefined): Promise<string | null> {
  const authHeader = req.headers.get("Authorization");
  if (authHeader) {
    const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data } = await callerClient.auth.getUser();
    if (data?.user) return data.user.id;
  }
  return bodyUserId ?? null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    const body = await req.json().catch(() => null);
    const token = typeof body?.token === "string" ? body.token.trim() : "";

    if (!token) {
      return json({ ok: false, reason: "invalid_input", message: "Invite token is required." }, 400);
    }

    const userId = await resolveCallerId(req, typeof body?.user_id === "string" ? body.user_id : undefined);
    if (!userId) {
      return json({ ok: false, reason: "unauthorized", message: "Could not identify the signed-up user." }, 401);
    }

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    const { data: existingProfile, error: profileLookupError } = await admin
      .from("profiles")
      .select("company_id")
      .eq("id", userId)
      .single();

    if (profileLookupError || !existingProfile) {
      return json({ ok: false, reason: "profile_not_found", message: "No profile found for this user." }, 404);
    }

    // One-time guard, same reasoning as create-company.
    if (existingProfile.company_id) {
      return json({ ok: false, reason: "already_in_company", message: "This account already belongs to a company." });
    }

    // Atomically claim the invite: only succeeds once, for a not-yet-used,
    // not-yet-expired token — closes the race between two concurrent accepts
    // of the same link.
    const { data: invite, error: claimError } = await admin
      .from("invites")
      .update({ used_at: new Date().toISOString() })
      .eq("token", token)
      .is("used_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("company_id, role")
      .single();

    if (claimError || !invite) {
      return json({ ok: false, reason: "invalid_token", message: "This invite link is invalid or has expired." });
    }

    const { error: updateProfileError } = await admin
      .from("profiles")
      .update({ company_id: invite.company_id, role: invite.role })
      .eq("id", userId);

    if (updateProfileError) {
      return json({ ok: false, reason: "error", message: updateProfileError.message }, 500);
    }

    // attendance_settings was provisioned (company_id left null) by the
    // profiles-insert trigger at signUp() time, before the invite was
    // accepted. Stamp it now, or admin attendance screens will never find it.
    await admin.from("attendance_settings").update({ company_id: invite.company_id }).eq("user_id", userId);

    return json({ ok: true, company_id: invite.company_id, role: invite.role });
  } catch (error) {
    return json({ ok: false, reason: "error", message: error instanceof Error ? error.message : "Unexpected error." }, 500);
  }
});

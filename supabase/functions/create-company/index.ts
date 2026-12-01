// Multi-tenancy signup: creates a new company and makes the calling user its
// manager/owner. Called from AuthContext.signUp() right after auth.signUp().
//
// Identity: prefer the caller's own session JWT (verified via an anon client
// bound to the Authorization header, same pattern as invite-employee).
// That header is only absent/invalid when email confirmation is pending and
// no session exists yet — auth.signUp() hasn't produced one — in which case
// we fall back to the user_id the client already has from that same
// signUp() call. The real backstop against a stale/forged user_id in that
// fallback case is the one-time guard below: this only ever succeeds once
// per profile (company_id must still be null), so it can create a company,
// never hijack an already-onboarded account into a different one.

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

function makeSlug(companyName: string): string {
  const base = companyName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "company";
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 4);
  return `${base}-${suffix}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    const body = await req.json().catch(() => null);
    const companyName = typeof body?.company_name === "string" ? body.company_name.trim() : "";

    if (!companyName) {
      return json({ ok: false, reason: "invalid_input", message: "Company name is required." }, 400);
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

    // One-time guard: create-company is a signup action, not a way to
    // re-home an already-onboarded account.
    if (existingProfile.company_id) {
      return json({ ok: false, reason: "already_in_company", message: "This account already belongs to a company." });
    }

    const slug = makeSlug(companyName);

    const { data: company, error: companyError } = await admin
      .from("companies")
      .insert({ name: companyName, slug, owner_id: userId })
      .select("id")
      .single();

    if (companyError || !company) {
      return json({ ok: false, reason: "error", message: companyError?.message ?? "Could not create the company." }, 500);
    }

    const { error: updateProfileError } = await admin
      .from("profiles")
      .update({ company_id: company.id, role: "manager" })
      .eq("id", userId);

    if (updateProfileError) {
      // Roll back the orphaned company row rather than leave a dangling slug.
      await admin.from("companies").delete().eq("id", company.id);
      return json({ ok: false, reason: "error", message: updateProfileError.message }, 500);
    }

    // attendance_settings was provisioned (company_id left null) by the
    // profiles-insert trigger at signUp() time, before this company existed.
    // Stamp it now, or admin attendance screens will never find this row.
    await admin.from("attendance_settings").update({ company_id: company.id }).eq("user_id", userId);

    return json({ ok: true, company_id: company.id });
  } catch (error) {
    return json({ ok: false, reason: "error", message: error instanceof Error ? error.message : "Unexpected error." }, 500);
  }
});

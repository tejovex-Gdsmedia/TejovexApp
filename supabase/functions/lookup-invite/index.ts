// Public, unauthenticated lookup for the /join screen. Exists so that screen
// never needs direct anon-key access to the invites table — the "manager_hr_
// invite_access" RLS policy (add_multi_tenancy.sql) is admin-only and
// company-scoped on purpose: a blanket anon SELECT policy would let anyone
// with the public anon key dump every pending invite (including tokens)
// across every company. This function instead does one exact-token lookup
// with the service role and returns only the minimal, non-sensitive fields
// the join screen needs to render its preview — never the token, company_id,
// or any invite besides the one matching.

import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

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

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    const { data: invite, error } = await admin
      .from("invites")
      .select("email, role, used_at, expires_at, companies (name)")
      .eq("token", token)
      .single();

    if (error || !invite) {
      return json({ ok: false, reason: "invalid_token" });
    }

    if (invite.used_at || new Date(invite.expires_at) < new Date()) {
      return json({ ok: false, reason: "invalid_token" });
    }

    const companyName = (invite.companies as unknown as { name: string } | null)?.name ?? "this company";

    return json({ ok: true, company_name: companyName, role: invite.role, email: invite.email });
  } catch (error) {
    return json({ ok: false, reason: "error", message: error instanceof Error ? error.message : "Unexpected error." }, 500);
  }
});

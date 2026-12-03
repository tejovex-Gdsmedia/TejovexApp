// Gives an employee a new temporary password. Needed because generated login
// addresses may have no mailbox, so a reset email could never arrive.
// HR and the company's owner may reset anyone in their company; other managers
// may reset employees only.

import { createClient } from "npm:@supabase/supabase-js@2";
import { emailLogin, generateTempPassword, json, preflight } from "../_shared/login.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const fail = (message: string) => json({ ok: false, message });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();

  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    const { data: auth } = await admin.auth.getUser(jwt);
    if (!auth?.user) return fail("Please sign in again.");
    const callerId = auth.user.id;

    const body = await req.json().catch(() => null);
    const targetId = typeof body?.user_id === "string" ? body.user_id : "";
    if (!targetId || targetId === callerId) return fail("Choose another employee.");

    const { data: people } = await admin
      .from("profiles").select("id, full_name, role, company_id").in("id", [callerId, targetId]);
    const caller = people?.find((p) => p.id === callerId);
    const target = people?.find((p) => p.id === targetId);
    if (!caller?.company_id || !target || target.company_id !== caller.company_id) {
      return fail("This employee isn't in your company.");
    }

    const { data: company } = await admin
      .from("companies").select("name, owner_id").eq("id", caller.company_id).single();
    const allowed =
      caller.role === "hr" ||
      company?.owner_id === callerId ||
      (caller.role === "manager" && target.role === "employee");
    if (!allowed) return fail("You don't have permission to reset this login.");

    const { data: account } = await admin.auth.admin.getUserById(targetId);
    if (!account?.user?.email) return fail("This employee has no login.");

    const password = generateTempPassword();
    const { error } = await admin.auth.admin.updateUserById(targetId, {
      password,
      user_metadata: { ...account.user.user_metadata, must_change_password: true },
    });
    if (error) throw new Error(error.message);

    const { data: details } = await admin
      .from("employee_joining_details").select("personal_email").eq("user_id", targetId).maybeSingle();
    const emailed = await emailLogin(details?.personal_email ?? account.user.email, {
      name: target.full_name, company: company?.name ?? "your company", email: account.user.email, password,
    });

    return json({ ok: true, email: account.user.email, password, emailed });
  } catch (error) {
    console.error("reset-employee-login failed:", error);
    return fail("Could not reset the login. Please try again.");
  }
});

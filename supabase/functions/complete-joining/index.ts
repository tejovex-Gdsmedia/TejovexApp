// Public: an invited person submits the joining form and gets a login back.
// The invite token is the only credential, and it works once.

import { createClient } from "npm:@supabase/supabase-js@2";
import { cleanJoiningForm, joiningFormError, loginAddress } from "../_shared/joining.ts";
import { emailLogin, generateTempPassword, json, preflight } from "../_shared/login.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const fail = (message: string) => json({ ok: false, message });
const INVALID = "This invite link is invalid, already used or expired. Ask HR or your manager for a new one.";

function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();

  let inviteId: string | null = null;
  let userId: string | null = null;

  try {
    const body = await req.json().catch(() => null);
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (!token) return fail(INVALID);

    const form = cleanJoiningForm(body?.form ?? {});
    const problem = joiningFormError(form);
    if (problem) return fail(problem);

    const now = new Date().toISOString();
    const { data: invite } = await admin
      .from("invites")
      .select("id, company_id, role, email, companies (name)")
      .eq("token", token)
      .is("used_at", null)
      .gt("expires_at", now)
      .maybeSingle();
    if (!invite) return fail(INVALID);
    if (invite.email) form.personalEmail = invite.email.trim().toLowerCase();

    const { data: settings } = await admin
      .from("company_settings")
      .select("email_domain")
      .eq("company_id", invite.company_id)
      .maybeSingle();
    if (!settings?.email_domain) {
      return fail("Your company hasn't set its email domain yet. Ask HR or your manager to add it, then try again.");
    }

    // Only one submission can claim the invite.
    const { data: claimed } = await admin
      .from("invites")
      .update({ used_at: now })
      .eq("id", invite.id)
      .is("used_at", null)
      .select("id")
      .maybeSingle();
    if (!claimed) return fail(INVALID);
    inviteId = invite.id;

    const password = generateTempPassword();
    let email = "";
    for (let attempt = 0; attempt < 50 && !userId; attempt++) {
      email = loginAddress(form.fullName, settings.email_domain, attempt);
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        // handle_new_user() copies the name and numbers into the profile. They
        // can't be set afterwards: a trigger allows that only for HR/managers.
        user_metadata: {
          full_name: form.fullName,
          phone: form.phone,
          whatsapp_number: form.whatsappNumber || form.phone,
          must_change_password: true,
        },
      });
      if (data?.user) userId = data.user.id;
      else if (error?.code !== "email_exists" && !/already/i.test(error?.message ?? "")) throw new Error(error?.message ?? "createUser failed");
    }
    if (!userId) throw new Error("No free login address");

    const owner = { user_id: userId, company_id: invite.company_id };

    check((await admin.from("profiles").update({
      company_id: invite.company_id,
      role: invite.role,
      date_of_birth: form.dateOfBirth,
      gender: form.gender,
      marital_status: form.maritalStatus,
    }).eq("id", userId)).error);

    // The provisioning trigger made this row with no company and possibly
    // another company's shift. Replaced, not updated: only HR may update it.
    const { data: shift } = await admin
      .from("shifts").select("id").eq("company_id", invite.company_id).eq("name", "General").maybeSingle();
    check((await admin.from("attendance_settings").delete().eq("user_id", userId)).error);
    check((await admin.from("attendance_settings").insert({
      ...owner, work_mode: "office", shift_id: shift?.id ?? null, verification_method: "biometric",
    })).error);

    check((await admin.from("employee_joining_details").insert({
      ...owner,
      personal_email: form.personalEmail,
      address: form.address,
      emergency_name: form.emergencyName,
      emergency_relation: form.emergencyRelation,
      emergency_phone: form.emergencyPhone,
    })).error);
    check((await admin.from("employee_identity_docs").insert({
      ...owner, pan: form.pan, aadhaar: form.aadhaar, uan: form.uan || null,
    })).error);
    check((await admin.from("employee_bank_details").insert({
      ...owner, account_holder: form.accountHolder, account_number: form.accountNumber, ifsc: form.ifsc,
    })).error);

    const company = (invite.companies as unknown as { name: string } | null)?.name ?? "your company";
    const emailed = await emailLogin(form.personalEmail, { name: form.fullName, company, email, password });

    return json({ ok: true, email, password, emailed, personalEmail: form.personalEmail });
  } catch (error) {
    console.error("complete-joining failed:", error);
    // Undo, so the same link can be used again. Deleting the account also
    // deletes everything saved for it.
    const undone = userId ? !(await admin.auth.admin.deleteUser(userId)).error : true;
    if (inviteId && undone) await admin.from("invites").update({ used_at: null }).eq("id", inviteId);
    return fail("Something went wrong and your details were not saved. Please try again.");
  }
});

// Public: emails a "choose a new password" link, then sets the new password.
// Never signs anyone in, so the website's office-internet check still applies.

import { createClient } from "npm:@supabase/supabase-js@2";
import { escapeHtml, json, preflight, sendEmail } from "../_shared/login.ts";

const newClient = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const admin = newClient();

const fail = (message: string) => json({ ok: false, message });

async function sendLink(email: string, appUrl: string) {
  const { data: people, error } = await admin.rpc("password_reset_recipient", { p_email: email });
  if (error) throw new Error(error.message);
  const person = people?.[0];
  if (!person) return;

  const { data, error: linkError } = await admin.auth.admin.generateLink({ type: "recovery", email });
  if (linkError) throw new Error(linkError.message);

  const link = `${appUrl.replace(/\/$/, "")}/forgot-password?token=${data.properties.hashed_token}`;
  await sendEmail(person.send_to, "Choose a new password", `<div style="font-family:sans-serif;font-size:15px;line-height:1.5">
<p>Hi ${escapeHtml(person.full_name)},</p>
<p><a href="${escapeHtml(link)}">Choose a new password</a></p>
<p>The link works once and expires soon. If you didn't ask for it, ignore this email.</p></div>`);
}

async function setPassword(token: string, password: string) {
  if (password.length < 6) return fail("Password must be at least 6 characters.");

  // Its own client: verifying signs that client in as the user.
  const { data, error } = await newClient().auth.verifyOtp({ token_hash: token, type: "recovery" });
  if (error || !data.user || !data.session) {
    return fail("This link has expired or was already used. Ask for a new one.");
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(data.user.id, {
    password,
    user_metadata: { ...data.user.user_metadata, must_change_password: false },
  });
  if (updateError) return fail(`${updateError.message} Ask for a new link to try again.`);

  // Signs the person out everywhere, in case someone else knew the old password.
  await admin.auth.admin.signOut(data.session.access_token, "global");
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();

  try {
    const body = await req.json().catch(() => null);
    if (typeof body?.token === "string" && typeof body?.password === "string") {
      return await setPassword(body.token, body.password);
    }

    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email) return fail("Enter your email.");

    const appUrl = Deno.env.get("APP_URL");
    if (!appUrl || !Deno.env.get("RESEND_API_KEY") || !Deno.env.get("EMAIL_FROM")) {
      return fail("Password emails aren't set up yet. Ask HR or your manager to reset your login.");
    }

    // Not awaited, so the reply is the same whether or not the account exists.
    EdgeRuntime.waitUntil(sendLink(email, appUrl).catch((e) => console.error("forgot-password:", e)));
    return json({ ok: true });
  } catch (error) {
    console.error("forgot-password failed:", error);
    return fail("Something went wrong. Please try again.");
  }
});

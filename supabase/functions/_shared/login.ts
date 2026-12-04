// Temporary passwords and the email that carries them.

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export function preflight() {
  return new Response(null, { headers: CORS_HEADERS });
}

export function json(body: unknown) {
  // Always 200: supabase-js hides the body of any other status from the app.
  return new Response(JSON.stringify(body), {
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

export function generateTempPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Sends an email through Resend. Returns false, never throws, when email isn't set up or fails. */
export async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("EMAIL_FROM");
  if (!apiKey || !from) return false;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("Resend rejected the email:", res.status, await res.text());
    return res.ok;
  } catch (error) {
    console.error("Could not send the email:", error);
    return false;
  }
}

/**
 * Emails a login. The caller still shows it on screen if this returns false.
 * The sign-in link comes from APP_URL, never from the request.
 */
export async function emailLogin(
  to: string,
  details: { name: string; company: string; email: string; password: string }
): Promise<boolean> {
  const appUrl = Deno.env.get("APP_URL");
  const row = (label: string, value: string) =>
    `<p style="margin:0 0 8px">${label}: <strong>${escapeHtml(value)}</strong></p>`;
  const html = `<div style="font-family:sans-serif;font-size:15px;line-height:1.5">
<p>Hi ${escapeHtml(details.name)},</p>
<p>Here is your login for ${escapeHtml(details.company)}.</p>
${row("Email", details.email)}${row("Temporary password", details.password)}
${appUrl ? `<p><a href="${escapeHtml(appUrl)}">Sign in</a></p>` : ""}
<p>You'll choose your own password when you first sign in.</p></div>`;

  return sendEmail(to, "Your login details", html);
}

import { supabase } from "../lib/supabase";

/** Accepts either the bare invite token or the whole invite link. */
export function parseInviteToken(input: string): string {
  const text = input.trim();
  const match = text.match(/[?&]token=([^&#\s]+)/);
  return match ? decodeURIComponent(match[1]) : text;
}

const INVALID = "This invite link is invalid, already used or expired. Ask HR or your manager for a new one.";

/** Gives the account the invite's company and role. */
export async function acceptInvite(token: string, userId: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke("accept-invite", {
    body: { token, user_id: userId },
  });
  if (!error && data?.ok) return;
  if (data?.reason === "invalid_token") throw new Error(INVALID);
  throw new Error(data?.message ?? "Could not accept the invite. Please try again.");
}

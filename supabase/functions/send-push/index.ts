import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return json({ error: "Missing Authorization header." }, 401);
    }

    // Verify the caller's JWT using the anon client bound to their token —
    // never trust a client-supplied identity for who is sending this.
    const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userError } = await callerClient.auth.getUser();
    if (userError || !userData?.user) {
      return json({ error: "Invalid or expired session." }, 401);
    }

    const { data: callerProfile, error: callerProfileError } = await callerClient
      .from("profiles")
      .select("role, company_id")
      .eq("id", userData.user.id)
      .single();

    if (callerProfileError || !callerProfile) {
      return json({ error: "Could not resolve caller profile." }, 403);
    }

    const { userId, title, body, data } = await req.json() as {
      userId: string;
      title: string;
      body: string;
      data?: Record<string, unknown>;
    };

    if (!userId || !title || !body) {
      return json({ error: "userId, title, and body are required" }, 400);
    }

    // A caller may always notify themselves; notifying someone else
    // requires being a manager/HR of that person's own company (the only
    // notify-another-user flows in this app: task assignment, leave
    // decisions — both manager/HR actions).
    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    if (userId !== userData.user.id) {
      if (callerProfile.role !== "manager" && callerProfile.role !== "hr") {
        return json({ error: "Not authorized to notify this user." }, 403);
      }

      const { data: targetProfile, error: targetError } = await supabase
        .from("profiles")
        .select("company_id")
        .eq("id", userId)
        .single();

      if (targetError || !targetProfile || targetProfile.company_id !== callerProfile.company_id) {
        return json({ error: "Not authorized to notify this user." }, 403);
      }
    }

    const { data: profile, error } = await supabase
      .from("profiles")
      .select("push_token")
      .eq("id", userId)
      .single();

    if (error || !profile?.push_token) {
      // User has no token — not an error, just skip
      return json({ sent: false, reason: "no token" });
    }

    const message = {
      to: profile.push_token,
      sound: "default",
      title,
      body,
      data: data ?? {},
    };

    const expoRes = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(message),
    });

    const result = await expoRes.json();

    return json({ sent: true, result });
  } catch (err) {
    return json({ error: String(err) }, 500);
  }
});

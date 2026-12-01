import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const AUTOMATECHATS_URL = "https://api.automatechats.com/api/templates/external/message/send";

// AutomateChats wants the recipient's number as separate countryCode +
// local-digits fields, but profiles.whatsapp_number is free text (it may or
// may not already include the country code). Strip non-digits, then strip a
// leading country-code prefix if the number is long enough to actually have
// one (so a plain 10-digit local number that happens to start with the same
// digits is never mistaken for one).
function splitPhone(raw: string, defaultCountryCode: string): { countryCode: string; recipientPhoneNumber: string } {
  const digits = raw.replace(/\D/g, "");
  let ccDigits = defaultCountryCode.replace(/\D/g, "");
  // Real calling codes are 1-3 digits (ITU E.164) — if company_settings has
  // something longer (e.g. a phone number typed into the wrong field), it's
  // clearly not a country code, so fall back rather than send garbage.
  if (ccDigits.length === 0 || ccDigits.length > 3) ccDigits = "91";
  const local = digits.startsWith(ccDigits) && digits.length > 10 ? digits.slice(ccDigits.length) : digits;
  return { countryCode: `+${ccDigits}`, recipientPhoneNumber: local };
}

Deno.serve(async (req) => {
  try {
    const { user_id, template_name, variables } = await req.json() as {
      user_id: string;
      template_name: string;
      variables?: string[];
    };

    if (!user_id || !template_name) {
      return new Response(JSON.stringify({ error: "user_id and template_name are required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("whatsapp_number, company_id")
      .eq("id", user_id)
      .single();

    if (profileError || !profile?.whatsapp_number) {
      return new Response(JSON.stringify({ ok: false, reason: "not_configured" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // One company_settings row per company (add_multi_tenancy.sql) — must
    // be the recipient's own company, not just "whichever row exists",
    // or one company's notifications would go out using another
    // company's AutomateChats API key and templates.
    const { data: settings, error: settingsError } = await supabase
      .from("company_settings")
      .select("whatsapp_api_key, default_country_code, template_ids")
      .eq("company_id", profile.company_id)
      .maybeSingle();

    const templateId = (settings?.template_ids as Record<string, string> | null)?.[template_name];

    if (settingsError || !settings?.whatsapp_api_key || !templateId) {
      return new Response(JSON.stringify({ ok: false, reason: "not_configured" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { countryCode, recipientPhoneNumber } = splitPhone(
      profile.whatsapp_number,
      settings.default_country_code ?? "+91"
    );

    const body = {
      templateId,
      recipientPhoneNumber,
      countryCode,
      variables: variables ?? [],
    };

    const res = await fetch(AUTOMATECHATS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": settings.whatsapp_api_key,
      },
      body: JSON.stringify(body),
    });

    const result = await res.json().catch(() => null);

    // Echo back what was actually sent — handy while diagnosing
    // AutomateChats rejections (e.g. a mis-derived phone number).
    return new Response(JSON.stringify({ ok: res.ok, result, sent: body }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});

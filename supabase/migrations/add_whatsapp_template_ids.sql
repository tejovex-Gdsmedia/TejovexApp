-- AutomateChats' actual send-template endpoint
-- (POST https://api.automatechats.com/api/templates/external/message/send)
-- doesn't take a channelId; it wants a templateId (uuid) per message type,
-- the recipient's number split into countryCode + local digits, and auth via
-- an X-API-Key header (not Basic) — see supabase/functions/send-whatsapp.
alter table public.company_settings drop column if exists whatsapp_channel_id;
alter table public.company_settings add column if not exists default_country_code text not null default '+91';
alter table public.company_settings add column if not exists template_ids jsonb not null default '{}'::jsonb;

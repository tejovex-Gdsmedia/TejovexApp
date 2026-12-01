import { supabase } from "../lib/supabase";

// Send a WhatsApp template message to a user by their user id (AutomateChats,
// via the send-whatsapp edge function). Fire-and-forget — WhatsApp delivery
// is non-critical and must never block the action that triggered it.
export async function sendWhatsApp(
  userId: string,
  templateName: string,
  variables: string[]
): Promise<void> {
  try {
    await supabase.functions.invoke("send-whatsapp", {
      body: { user_id: userId, template_name: templateName, variables },
    });
  } catch (error) {
    console.warn("Failed to send WhatsApp message:", error);
  }
}

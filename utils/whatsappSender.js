/**
 * utils/whatsappSender.js
 * Thin wrapper around Meta's WhatsApp Cloud API for sending free-form text
 * replies. Only used to reply *inside* the free 24-hour "service window"
 * that opens whenever a user messages the bot first — this never sends
 * business-initiated template messages, so it stays on WhatsApp's free tier.
 *
 * Needs these in .env (from Meta for Developers -> your WhatsApp app):
 *   WHATSAPP_TOKEN            — a permanent/system-user access token
 *   WHATSAPP_PHONE_NUMBER_ID  — the "Phone number ID" for your test/business number
 */
const GRAPH_API_VERSION = 'v20.0';

async function sendWhatsAppMessage(to, text) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneNumberId) {
    console.warn('[whatsappSender] WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID not set — skipping send.');
    return { skipped: true };
  }

  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: text.slice(0, 4096), preview_url: false }, // WhatsApp's own text length cap
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('[whatsappSender] Send failed:', res.status, JSON.stringify(data));
    throw new Error(data?.error?.message || 'Failed to send WhatsApp message.');
  }
  return data;
}

module.exports = { sendWhatsAppMessage };
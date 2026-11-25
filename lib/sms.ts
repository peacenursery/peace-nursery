import "server-only";
import { prisma } from "@/lib/prisma";
import { sendWhatsAppTemplate, whatsAppConfigured } from "@/lib/phone-otp";

/**
 * Order updates to the customer's phone: WhatsApp first, SMS second.
 *
 * WhatsApp (Meta Cloud API): a utility template per event, named in
 * WHATSAPP_TPL_<EVENT>, taking the same variables in the same order. Used
 * whenever WhatsApp is configured and the event has a template.
 *
 * Otherwise SMS through MSG91's Flow API (plan §9.5). Indian DLT rules mean every
 * message is a template registered with the operator, so each event here is
 * an env var holding its MSG91 template id, with the variables it fills:
 *
 *   MSG91_TPL_DISPATCHED  var1 order number, var2 rider name
 *   MSG91_TPL_DELIVERED   var1 order number
 *   MSG91_TPL_FAILED      var1 order number, var2 reason
 *   MSG91_TPL_CANCELLED   var1 order number, var2 rupees refunded
 *
 * Without MSG91_AUTH_KEY (or a template id) nothing is sent: the attempt is
 * logged as DRY_RUN, the same way push does without VAPID keys. Every
 * attempt lands in MessageLog with only the last four digits of the phone.
 * Never used for OTPs: the delivery OTP goes out on WhatsApp (lib/deliveries.ts).
 */
export type SmsEvent = "DISPATCHED" | "DELIVERED" | "FAILED" | "CANCELLED";

export async function sendSms(phone: string | null | undefined, event: SmsEvent, vars: string[]) {
  const digits = (phone ?? "").replace(/\D/g, "").slice(-10);
  if (digits.length !== 10) return;
  const key = process.env.MSG91_AUTH_KEY;
  const template = process.env[`MSG91_TPL_${event}`];
  const log = (status: string, error?: string) =>
    prisma.messageLog
      .create({ data: { channel: "SMS", to: `…${digits.slice(-4)}`, template: event, status, error } })
      .catch((e) => console.warn("[sms] could not log", e));

  const waTemplate = process.env[`WHATSAPP_TPL_${event}`];
  if (waTemplate && whatsAppConfigured()) {
    const logWa = (status: string, error?: string) =>
      prisma.messageLog
        .create({ data: { channel: "WHATSAPP", to: `…${digits.slice(-4)}`, template: event, status, error } })
        .catch((e) => console.warn("[whatsapp] could not log", e));
    try {
      await sendWhatsAppTemplate(`91${digits}`, waTemplate, vars.map((v) => v.slice(0, 60)));
      await logWa("SENT");
      return;
    } catch (error) {
      // Fall through to SMS: the customer should still hear.
      await logWa("FAILED", error instanceof Error ? error.message.slice(0, 200) : "send failed");
    }
  }

  if (!key || !template) {
    await log("DRY_RUN");
    return;
  }
  try {
    const res = await fetch("https://control.msg91.com/api/v5/flow", {
      method: "POST",
      headers: { authkey: key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        template_id: template,
        short_url: "0",
        recipients: [{ mobiles: `91${digits}`, ...Object.fromEntries(vars.map((v, i) => [`var${i + 1}`, v.slice(0, 30)])) }],
      }),
      signal: AbortSignal.timeout(5000),
    });
    await log(res.ok ? "SENT" : "FAILED", res.ok ? undefined : `HTTP ${res.status}`);
  } catch (error) {
    await log("FAILED", error instanceof Error ? error.message.slice(0, 200) : "send failed");
  }
}

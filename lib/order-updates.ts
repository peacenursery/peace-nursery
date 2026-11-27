import "server-only";
import { prisma } from "@/lib/prisma";
import { sendWhatsAppTemplate, whatsAppConfigured } from "@/lib/phone-otp";

/**
 * Order updates to the customer's phone on WhatsApp (Meta Cloud API, plan
 * §9.5). One approved "Utility" template per event, named in
 * WHATSAPP_TPL_<EVENT>, with these body variables in this order:
 *
 *   WHATSAPP_TPL_DISPATCHED  {{1}} order number, {{2}} rider name
 *   WHATSAPP_TPL_DELIVERED   {{1}} order number
 *   WHATSAPP_TPL_FAILED      {{1}} order number, {{2}} reason
 *   WHATSAPP_TPL_CANCELLED   {{1}} order number, {{2}} rupees refunded
 *   WHATSAPP_TPL_INVITE      {{1}} nursery name, {{2}} role, {{3}} link to accept
 *
 * No SMS: in-app notifications, push and email carry the same news. Without
 * WhatsApp or a template, the attempt is logged as DRY_RUN. Every attempt
 * lands in MessageLog with only the last four digits of the phone. Sign-in
 * and delivery codes go through lib/phone-otp.ts, not here.
 */
export type OrderUpdateEvent = "DISPATCHED" | "DELIVERED" | "FAILED" | "CANCELLED" | "INVITE";

/** What happened to the message: SENT, FAILED, DRY_RUN (not configured) or NO_PHONE. */
export async function sendOrderUpdate(
  phone: string | null | undefined,
  event: OrderUpdateEvent,
  vars: string[]
): Promise<"SENT" | "FAILED" | "DRY_RUN" | "NO_PHONE"> {
  const digits = (phone ?? "").replace(/\D/g, "").slice(-10);
  if (digits.length !== 10) return "NO_PHONE";
  const log = (status: string, error?: string) =>
    prisma.messageLog
      .create({ data: { channel: "WHATSAPP", to: `…${digits.slice(-4)}`, template: event, status, error } })
      .catch((e) => console.warn("[order-updates] could not log", e));

  const template = process.env[`WHATSAPP_TPL_${event}`];
  if (!template || !whatsAppConfigured()) {
    await log("DRY_RUN");
    return "DRY_RUN";
  }
  try {
    // Links run past 60 characters; everything else is a short label.
    await sendWhatsAppTemplate(`91${digits}`, template, vars.map((v) => (v.startsWith("http") ? v : v.slice(0, 60))));
    await log("SENT");
    return "SENT";
  } catch (error) {
    await log("FAILED", error instanceof Error ? error.message.slice(0, 200) : "send failed");
    return "FAILED";
  }
}

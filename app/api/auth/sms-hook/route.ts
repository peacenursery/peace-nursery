import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { sendWhatsAppOtp, verifyHookSignature, whatsAppConfigured } from "@/lib/phone-otp";

/**
 * Supabase Auth → Send SMS Hook. Supabase calls this for every phone code it
 * issues (sign-in, sign-up, resend) and waits for the answer: 200 means
 * "delivered", an error body is shown to the user. See lib/phone-otp.ts.
 *
 * Two outcomes:
 * - The SMS fallback opened an intercept for this phone a moment ago: the
 *   code is handed to that server action, nothing is sent.
 * - Otherwise: the code goes out on WhatsApp.
 */

const HOOK_LIMIT = 300;
const HOOK_WINDOW_MS = 60_000;

function hookError(status: number, message: string) {
  return NextResponse.json({ error: { http_code: status, message } }, { status });
}

export async function POST(request: NextRequest) {
  // Caps the HMAC work an unauthenticated caller can cause, like the
  // Razorpay webhook. Supabase's own per-phone limits sit well under this.
  if (!rateLimit(`smsHook:${await clientKey()}`, HOOK_LIMIT, HOOK_WINDOW_MS)) {
    return hookError(429, "Too many requests");
  }

  const body = await request.text();
  const signed = verifyHookSignature(
    body,
    {
      id: request.headers.get("webhook-id"),
      timestamp: request.headers.get("webhook-timestamp"),
      signature: request.headers.get("webhook-signature"),
    },
    process.env.SEND_SMS_HOOK_SECRET
  );
  if (!signed) return hookError(401, "Invalid signature");

  let phone: unknown;
  let otp: unknown;
  try {
    const payload = JSON.parse(body) as { user?: { phone?: unknown }; sms?: { otp?: unknown } };
    phone = payload.user?.phone;
    otp = payload.sms?.otp;
  } catch {
    return hookError(400, "Malformed request body");
  }
  if (typeof phone !== "string" || typeof otp !== "string") {
    return hookError(400, "Missing phone or code");
  }
  if (!/^91[6-9]\d{9}$/.test(phone)) {
    return hookError(400, "Only Indian mobile numbers are supported");
  }

  const intercepted = await prisma.phoneOtpIntercept.updateMany({
    where: { phone, otp: null, expiresAt: { gt: new Date() } },
    data: { otp },
  });
  if (intercepted.count > 0) return NextResponse.json({});

  if (!whatsAppConfigured()) {
    if (process.env.NODE_ENV !== "production") {
      // Local dev without Meta credentials: the code is in the server log.
      console.info(`[whatsapp:dry-run] sign-in code for …${phone.slice(-4)}: ${otp}`);
      return NextResponse.json({});
    }
    return hookError(500, "Phone sign-in is not available right now. Use email or Google.");
  }

  try {
    await sendWhatsAppOtp(phone, otp);
  } catch (error) {
    console.error("[sms-hook]", error);
    return hookError(502, "We couldn't send the WhatsApp code. Try again, or use email or Google.");
  }
  return NextResponse.json({});
}

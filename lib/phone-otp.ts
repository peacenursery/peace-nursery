import "server-only";
import crypto from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";

/**
 * Phone sign-in codes. Supabase Auth makes and checks every code; this module
 * only carries them:
 *
 * - WhatsApp (default): Supabase's Send SMS Hook posts each code to
 *   app/api/auth/sms-hook, which sends it as a WhatsApp authentication
 *   template through Meta's Cloud API (~₹0.14 a code, no DLT).
 * - SMS (fallback, user's choice after 60s): Firebase Phone Auth sends and
 *   checks an SMS in the browser; the server verifies Firebase's ID token here
 *   and then signs the same phone into Supabase (signInWithFirebasePhone).
 *
 * Only Indian mobiles (+91) are accepted anywhere, which also shuts out
 * SMS-pumping to premium international numbers.
 */

export const INDIAN_MOBILE = /^\+91[6-9]\d{9}$/;

// ---------------------------------------------------------------------------
// Supabase hook signature (Standard Webhooks: HMAC-SHA256 over
// "<id>.<timestamp>.<body>", secret given as "v1,whsec_<base64>").
// ---------------------------------------------------------------------------

const HOOK_TOLERANCE_S = 5 * 60;

export function verifyHookSignature(
  body: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  secret: string | undefined,
  nowS = Math.floor(Date.now() / 1000)
): boolean {
  if (!secret || !headers.id || !headers.timestamp || !headers.signature) return false;
  const ts = Number(headers.timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowS - ts) > HOOK_TOLERANCE_S) return false;

  const key = Buffer.from(secret.replace(/^v1,whsec_/, ""), "base64");
  const expected = crypto
    .createHmac("sha256", key)
    .update(`${headers.id}.${headers.timestamp}.${body}`)
    .digest();

  // The header may carry several space-separated "v1,<base64>" signatures
  // (secret rotation); any one matching is enough.
  return headers.signature.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    if (version !== "v1" || !sig) return false;
    const given = Buffer.from(sig, "base64");
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  });
}

// ---------------------------------------------------------------------------
// WhatsApp (Meta Cloud API)
// ---------------------------------------------------------------------------

const GRAPH_VERSION = "v23.0";

export function whatsAppConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_TOKEN &&
      process.env.WHATSAPP_PHONE_NUMBER_ID &&
      process.env.WHATSAPP_OTP_TEMPLATE
  );
}

/**
 * Sends `otp` to `phone` (digits with country code, no "+") using an
 * approved authentication template with a copy-code button. Throws on failure
 * so the caller can tell the user (or log it).
 *
 *   WHATSAPP_OTP_TEMPLATE       sign-in  — {{1}} the code, {{2}} `detail` (what it's for)
 *   WHATSAPP_DELIVERY_TEMPLATE  handover — {{1}} the code only (pass no `detail`)
 * Meta caps every authentication-template value at 15 characters (error
 * 132018), so `detail` must fit.
 */
export async function sendWhatsAppOtp(
  phone: string,
  otp: string,
  template = process.env.WHATSAPP_OTP_TEMPLATE,
  detail: string | null = "login"
): Promise<void> {
  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone,
        type: "template",
        template: {
          name: template,
          language: { code: process.env.WHATSAPP_OTP_LANGUAGE ?? "en" },
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: otp },
                ...(detail ? [{ type: "text", text: detail }] : []),
              ],
            },
            {
              type: "button",
              sub_type: "url",
              index: "0",
              parameters: [{ type: "text", text: otp }],
            },
          ],
        },
      }),
      signal: AbortSignal.timeout(4000), // Supabase gives the hook 5s in all
    }
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`WhatsApp send failed: HTTP ${res.status} ${detail.slice(0, 200)}`);
  }
}

// ---------------------------------------------------------------------------
// Firebase ID token (SMS fallback)
// ---------------------------------------------------------------------------

const firebaseKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

/** How recently Firebase must have checked the SMS code for us to accept it. */
const FIREBASE_MAX_AGE_S = 5 * 60;

/**
 * The +91 phone a fresh Firebase phone sign-in proved, or null. Follows
 * Firebase's rules for verifying ID tokens without the Admin SDK: RS256 signed
 * by Google's securetoken keys, our project as audience and issuer, a subject,
 * and an auth_time in the past.
 */
export async function verifyFirebasePhoneToken(idToken: string): Promise<string | null> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId || typeof idToken !== "string" || idToken.length > 4096) return null;
  try {
    const { payload } = await jwtVerify(idToken, firebaseKeys, {
      algorithms: ["RS256"],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`,
    });
    const nowS = Math.floor(Date.now() / 1000);
    const authTime = Number(payload.auth_time);
    const provider = (payload.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider;
    const phone = payload.phone_number;
    if (
      !payload.sub ||
      provider !== "phone" ||
      !Number.isFinite(authTime) ||
      authTime > nowS + 60 ||
      nowS - authTime > FIREBASE_MAX_AGE_S ||
      typeof phone !== "string" ||
      !INDIAN_MOBILE.test(phone)
    ) {
      return null;
    }
    return phone;
  } catch {
    return null;
  }
}

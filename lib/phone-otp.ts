import "server-only";
import { createRemoteJWKSet, jwtVerify } from "jose";

/**
 * Phone sign-in codes. lib/sign-in-codes.ts makes and checks every code;
 * this module only carries them:
 *
 * - WhatsApp (default): an authentication template through Meta's Cloud API
 *   (~₹0.14 a code, no DLT).
 * - SMS (fallback, user's choice after 60s): Firebase Phone Auth sends and
 *   checks an SMS in the browser; the server verifies Firebase's ID token here
 *   (signInWithFirebasePhone in lib/actions/auth.ts).
 *
 * Only Indian mobiles (+91) are accepted anywhere, which also shuts out
 * SMS-pumping to premium international numbers.
 */

export const INDIAN_MOBILE = /^\+91[6-9]\d{9}$/;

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
 * WHATSAPP_ONLY_TO: comma-separated numbers (country code, no "+", e.g.
 * 917631189755). When set, WhatsApp goes to those numbers only; anything
 * else is skipped and logged, so a test setup never messages a real
 * customer. Leave it empty in production. Covers every send in this file:
 * sign-in codes, delivery codes and order updates.
 */
function skippedByAllowlist(phone: string, what: string): boolean {
  const only = (process.env.WHATSAPP_ONLY_TO ?? "")
    .split(",")
    .map((n) => n.replace(/\D/g, ""))
    .filter(Boolean);
  const to = phone.replace(/\D/g, "");
  if (only.length === 0 || only.includes(to)) return false;
  console.info(`[whatsapp:only-to] skipped ${what} to …${to.slice(-4)} (not in WHATSAPP_ONLY_TO)`);
  return true;
}

/**
 * Sends `otp` to `phone` (digits with country code, no "+") using an
 * approved authentication template with a copy-code button. Throws on failure
 * so the caller can tell the user (or log it).
 *
 *   WHATSAPP_OTP_TEMPLATE       sign-in  — {{1}} the code, {{2}} `detail` (WHATSAPP_OTP_TEXT, default "login")
 *   WHATSAPP_DELIVERY_TEMPLATE  handover — {{1}} the code only (pass no `detail`)
 * Meta caps every authentication-template value at 15 characters (error
 * 132018), so `detail` must fit.
 */
export async function sendWhatsAppOtp(
  phone: string,
  otp: string,
  template = process.env.WHATSAPP_OTP_TEMPLATE,
  detail: string | null = process.env.WHATSAPP_OTP_TEXT || "login"
): Promise<void> {
  if (skippedByAllowlist(phone, "a code")) {
    // Outside production the code is still visible, for testing with other numbers.
    if (process.env.NODE_ENV !== "production") console.info(`[whatsapp:only-to] the code was ${otp}`);
    return;
  }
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
      signal: AbortSignal.timeout(10_000),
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

/**
 * A utility template (order updates, lib/order-updates.ts): body variables only.
 * `phone` is digits with country code, no "+". Throws on failure.
 */
export async function sendWhatsAppTemplate(phone: string, template: string, vars: string[]): Promise<void> {
  if (skippedByAllowlist(phone, template)) return;
  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: phone,
      type: "template",
      template: {
        name: template,
        language: { code: process.env.WHATSAPP_OTP_LANGUAGE ?? "en" },
        components: vars.length ? [{ type: "body", parameters: vars.map((text) => ({ type: "text", text })) }] : [],
      },
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`WhatsApp send failed: HTTP ${res.status}`);
}

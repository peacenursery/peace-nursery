"use server";

import { rateLimit, clientKey } from "@/lib/rate-limit";
import { sendContactInquiryEmail } from "@/lib/email";
import { SUPPORT_EMAIL } from "@/lib/constants";

const CONTACT_LIMIT = 5;
const CONTACT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

export type ContactResult =
  | { ok: true }
  | { ok: false; error: string };

function clean(value: FormDataEntryValue | null, max: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Public contact form. Delivers to support@ via Resend.
 * Honeypot field `company` must stay empty — bots that fill it get a fake success.
 */
export async function submitContactForm(
  _prev: ContactResult | null,
  formData: FormData
): Promise<ContactResult> {
  // Honeypot — pretend success so scrapers do not learn to skip it.
  if (clean(formData.get("company"), 200)) {
    return { ok: true };
  }

  const name = clean(formData.get("name"), 100);
  const email = clean(formData.get("email"), 200).toLowerCase();
  const subject = clean(formData.get("subject"), 120);
  const message = clean(formData.get("message"), 4000);

  if (name.length < 2) {
    return { ok: false, error: "Please enter your name." };
  }
  if (!EMAIL_RE.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (subject.length < 3) {
    return { ok: false, error: "Please add a short subject." };
  }
  if (message.length < 10) {
    return { ok: false, error: "Please write a bit more so we can help." };
  }

  const key = `contact:${await clientKey()}`;
  if (!rateLimit(key, CONTACT_LIMIT, CONTACT_WINDOW_MS)) {
    return {
      ok: false,
      error: "Too many messages from this browser. Try again in an hour.",
    };
  }

  const sent = await sendContactInquiryEmail({ name, email, subject, message });
  if (!sent) {
    return {
      ok: false,
      error: `We could not send that just now. Email us directly at ${SUPPORT_EMAIL}.`,
    };
  }

  return { ok: true };
}

"use server";

import { z } from "zod";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { sendContactInquiryEmail } from "@/lib/email";
import { getContactInfo } from "@/lib/contact-info";
import {
  emailSchema,
  parseOrError,
  stripNullBytes,
} from "@/lib/validation";

const CONTACT_LIMIT = 5;
const CONTACT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

export type ContactResult =
  | { ok: true }
  | { ok: false; error: string };

function clean(value: FormDataEntryValue | null, max: number): string {
  if (typeof value !== "string") return "";
  return stripNullBytes(value).trim().slice(0, max);
}

const contactFormSchema = z
  .object({
    name: z
      .string()
      .transform(stripNullBytes)
      .transform((s) => s.trim())
      .pipe(
        z
          .string()
          .min(2, "Please enter your name.")
          .max(100, "Please enter your name."),
      ),
    email: emailSchema,
    subject: z
      .string()
      .transform(stripNullBytes)
      .transform((s) => s.trim())
      .pipe(
        z
          .string()
          .min(3, "Please add a short subject.")
          .max(120, "Please add a short subject."),
      ),
    message: z
      .string()
      .transform(stripNullBytes)
      .transform((s) => s.trim())
      .pipe(
        z
          .string()
          .min(10, "Please write a bit more so we can help.")
          .max(4000, "Please write a bit more so we can help."),
      ),
  })
  .strip();

/**
 * Public contact form. Delivers to our contact address via Resend.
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

  const parsed = parseOrError(contactFormSchema, {
    name: clean(formData.get("name"), 100),
    email: clean(formData.get("email"), 200).toLowerCase(),
    subject: clean(formData.get("subject"), 120),
    message: clean(formData.get("message"), 4000),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error };
  }

  const { name, email, subject, message } = parsed.data;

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
      error: `We could not send that just now. Email us directly at ${(await getContactInfo()).email}.`,
    };
  }

  return { ok: true };
}

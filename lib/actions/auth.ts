"use server";

import { z } from "zod";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { landingFor } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { verifyFirebasePhoneToken } from "@/lib/phone-otp";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SITE_URL, safeNext } from "@/lib/constants";
import { emailSchema, parseOrError, stripNullBytes } from "@/lib/validation";

/**
 * Sign-in, sign-up and password actions over Supabase Auth.
 *
 * One identifier field takes either an email or an Indian mobile number, so
 * every flow works with both. Verification is always a typed 6-digit code
 * (email or SMS) rather than a magic link — a link opened in a different
 * browser or the mail app's webview signs in the wrong place. Links still work
 * as a fallback via /auth/callback.
 *
 * Forgotten password = sign in with a code, then set a new one at /auth/reset.
 * That one path covers email and phone alike; Supabase has no SMS recovery
 * flow of its own.
 *
 * Abuse limits on code sends (per address, per IP) are enforced by Supabase
 * itself — Auth → Rate Limits in the dashboard.
 */

export type AuthResult = { ok: true } | { ok: false; error: string };

type Identifier = { email: string } | { phone: string };

const identifierSchema = z
  .string({ message: "Enter your email or mobile number" })
  .transform(stripNullBytes)
  .transform((s) => s.trim())
  .transform((s, ctx): Identifier => {
    if (s.includes("@")) {
      const email = emailSchema.safeParse(s);
      if (email.success) return { email: email.data };
    } else {
      // Indian mobiles only, with or without +91 / 91 / 0 in front: codes go
      // out on WhatsApp or Indian SMS, and refusing other countries shuts out
      // SMS-pumping to premium international numbers. Spaces, dashes and
      // brackets are dropped.
      const digits = s.replace(/[\s\-()]/g, "");
      const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(digits);
      if (match) return { phone: `+91${match[1]}` };
    }
    ctx.addIssue({ code: "custom", message: "Enter a valid email or 10-digit Indian mobile number" });
    return z.NEVER;
  });

const passwordSchema = z
  .string({ message: "Enter a password" })
  .min(8, "Use at least 8 characters")
  .max(72, "Use at most 72 characters"); // bcrypt's limit

const codeSchema = z
  .string({ message: "Enter the code" })
  .trim()
  .regex(/^\d{6}$/, "The code is 6 digits");

const nameSchema = z
  .string()
  .transform(stripNullBytes)
  .transform((s) => s.trim())
  .pipe(z.string().min(2, "Please enter your name").max(100, "Please enter your name"));

/**
 * Where Supabase returns the browser after Google or an email link. Built from
 * the request's own origin, not SITE_URL: dev, preview and production each
 * need to come back to themselves. Next has already checked a server action's
 * Origin against its Host, and Supabase only redirects to allow-listed URLs.
 */
async function callbackUrl(next: string) {
  const origin = (await headers()).get("origin") ?? SITE_URL;
  return `${origin}/auth/callback?next=${encodeURIComponent(safeNext(next))}`;
}

/** Supabase errors are user-safe, but a few deserve plainer words. */
function friendly(message: string): string {
  if (/invalid login credentials/i.test(message)) return "That email/number and password don't match.";
  if (/expired|invalid.*(otp|token)/i.test(message)) return "That code is wrong or has expired. Request a new one.";
  if (/rate limit|too many|security purposes/i.test(message)) return "Too many attempts. Please wait a minute and try again.";
  if (/not confirmed/i.test(message)) return "Please verify your account first — use \"Sign in with a code\".";
  return message;
}

export async function sendCode(identifier: string): Promise<AuthResult> {
  const parsed = parseOrError(identifierSchema, identifier);
  if (!parsed.success) return { ok: false, error: parsed.error };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp(
    "email" in parsed.data
      ? { email: parsed.data.email, options: { emailRedirectTo: await callbackUrl("/") } }
      : { phone: parsed.data.phone }
  );
  return error ? { ok: false, error: friendly(error.message) } : { ok: true };
}

/** Confirms a sign-in code or a new account's verification code. */
export async function verifyCode(
  identifier: string,
  code: string,
  next: string
): Promise<AuthResult> {
  const id = parseOrError(identifierSchema, identifier);
  if (!id.success) return { ok: false, error: id.error };
  const token = parseOrError(codeSchema, code);
  if (!token.success) return { ok: false, error: token.error };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp(
    "email" in id.data
      ? { email: id.data.email, token: token.data, type: "email" }
      : { phone: id.data.phone, token: token.data, type: "sms" }
  );
  if (error) return { ok: false, error: friendly(error.message) };
  redirect(await landingFor(data.user?.id, safeNext(next)));
}

/** How long the send-SMS hook may hand a code to signInWithFirebasePhone. */
const INTERCEPT_MS = 30_000;

/**
 * The "send by SMS" fallback. The browser has had Firebase send and check an
 * SMS code; `idToken` is Firebase's proof of that. The session still has to
 * be a Supabase one, and Supabase only issues a phone session against its own
 * code, so: open an intercept for the phone, ask Supabase for a code (its
 * send-SMS hook drops the code into the intercept instead of WhatsApp — it
 * runs before signInWithOtp returns), then redeem that code as the user.
 *
 * Creates the account on first sign-in, like a WhatsApp code would.
 */
export async function signInWithFirebasePhone(idToken: string, next: string): Promise<AuthResult> {
  const phone = await verifyFirebasePhoneToken(idToken); // "+91XXXXXXXXXX"
  if (!phone) return { ok: false, error: "We couldn't confirm your number. Request a new SMS code." };

  const key = phone.slice(1); // Supabase's form, as the hook receives it
  const expiresAt = new Date(Date.now() + INTERCEPT_MS);
  await prisma.phoneOtpIntercept.upsert({
    where: { phone: key },
    create: { phone: key, expiresAt },
    update: { otp: null, expiresAt },
  });

  const supabase = await createSupabaseServerClient();
  const sent = await supabase.auth.signInWithOtp({ phone });
  const intercept = await prisma.phoneOtpIntercept
    .delete({ where: { phone: key } })
    .catch(() => null);
  if (sent.error) return { ok: false, error: friendly(sent.error.message) };
  if (!intercept?.otp) return { ok: false, error: "Sign-in failed. Please try again." };

  const { data, error } = await supabase.auth.verifyOtp({ phone, token: intercept.otp, type: "sms" });
  if (error) return { ok: false, error: friendly(error.message) };
  redirect(await landingFor(data.user?.id, safeNext(next)));
}

export async function signInWithPassword(
  identifier: string,
  password: string,
  next: string
): Promise<AuthResult> {
  const id = parseOrError(identifierSchema, identifier);
  if (!id.success) return { ok: false, error: id.error };
  if (typeof password !== "string" || !password) {
    return { ok: false, error: "Enter your password" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ ...id.data, password });
  if (error) return { ok: false, error: friendly(error.message) };
  redirect(await landingFor(data.user?.id, safeNext(next)));
}

/** Creates the account and sends its verification code; verifyCode finishes it. */
export async function signUp(input: {
  name: string;
  identifier: string;
  password: string;
}): Promise<AuthResult> {
  const name = parseOrError(nameSchema, input.name);
  if (!name.success) return { ok: false, error: name.error };
  const id = parseOrError(identifierSchema, input.identifier);
  if (!id.success) return { ok: false, error: id.error };
  const password = parseOrError(passwordSchema, input.password);
  if (!password.success) return { ok: false, error: password.error };

  const supabase = await createSupabaseServerClient();
  const options = { data: { full_name: name.data } };
  // An address that is already registered gets no error here (Supabase hides
  // which accounts exist), so the next screen is always "enter the code".
  const { error } = await supabase.auth.signUp(
    "email" in id.data
      ? {
          email: id.data.email,
          password: password.data,
          options: { ...options, emailRedirectTo: await callbackUrl("/") },
        }
      : { phone: id.data.phone, password: password.data, options }
  );
  return error ? { ok: false, error: friendly(error.message) } : { ok: true };
}

export async function signInWithGoogle(next: string): Promise<AuthResult> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: await callbackUrl(next) },
  });
  if (error || !data.url) {
    return { ok: false, error: friendly(error?.message ?? "Google sign-in is unavailable") };
  }
  redirect(data.url);
}

/** Sets a new password for the signed-in user (the end of "forgot password"). */
export async function updatePassword(password: string): Promise<AuthResult> {
  const parsed = parseOrError(passwordSchema, password);
  if (!parsed.success) return { ok: false, error: parsed.error };

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return { ok: false, error: "Your session has ended. Sign in with a code first." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) return { ok: false, error: friendly(error.message) };
  redirect("/account");
}

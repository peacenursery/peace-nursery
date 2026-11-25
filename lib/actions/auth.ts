"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { landingFor } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { verifyFirebasePhoneToken } from "@/lib/phone-otp";
import { auth } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { startSession } from "@/lib/session";
import { CodeError, checkSignInCode, sendSignInCode, type Target } from "@/lib/sign-in-codes";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { safeNext } from "@/lib/constants";
import { emailSchema, parseOrError, stripNullBytes } from "@/lib/validation";

/**
 * Sign-in, sign-up and password actions over our own sessions
 * (lib/session.ts) and codes (lib/sign-in-codes.ts).
 *
 * One identifier field takes either an email or an Indian mobile number, so
 * every flow works with both. Verification is always a typed 6-digit code:
 * by email (Resend) or WhatsApp (Meta Cloud API), with Firebase SMS as the
 * phone fallback. No third-party sign-in. A code for an address with no
 * account creates the account, like any code sign-in.
 *
 * Forgotten password = sign in with a code, then set a new one at /auth/reset.
 */

export type AuthResult = { ok: true } | { ok: false; error: string };

const identifierSchema = z
  .string({ message: "Enter your email or mobile number" })
  .transform(stripNullBytes)
  .transform((s) => s.trim())
  .transform((s, ctx): Target => {
    if (s.includes("@")) {
      const email = emailSchema.safeParse(s);
      if (email.success) return { email: email.data.toLowerCase() };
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
  .max(72, "Use at most 72 characters");

const codeSchema = z
  .string({ message: "Enter the code" })
  .trim()
  .regex(/^\d{6}$/, "The code is 6 digits");

const nameSchema = z
  .string()
  .transform(stripNullBytes)
  .transform((s) => s.trim())
  .pipe(z.string().min(2, "Please enter your name").max(100, "Please enter your name"));

type SignUpPayload = { name: string; passwordHash: string };

const findByTarget = (t: Target) =>
  prisma.user.findFirst({ where: "email" in t ? { email: { equals: t.email, mode: "insensitive" } } : { loginPhone: t.phone } });

/** The account for a proven email or phone, created on first sign-in. */
async function userForTarget(t: Target, signUp?: SignUpPayload) {
  const existing = await findByTarget(t);
  if (existing) {
    if (!signUp && ("phone" in t || existing.emailVerified)) return existing;
    return prisma.user.update({
      where: { id: existing.id },
      data: {
        ...("email" in t && !existing.emailVerified ? { emailVerified: new Date() } : {}),
        ...(signUp ? { passwordHash: signUp.passwordHash, name: existing.name ?? signUp.name } : {}),
      },
    });
  }
  try {
    return await prisma.user.create({
      data: {
        ...("email" in t
          ? { email: t.email, emailVerified: new Date() }
          : // User.phone is the editable contact number; pre-filled once.
            { loginPhone: t.phone, phone: t.phone.slice(3) }),
        name: signUp?.name ?? null,
        passwordHash: signUp?.passwordHash ?? null,
      },
    });
  } catch (error) {
    // Two tabs confirming at once: the loser reads the winner's row.
    if ((error as { code?: string }).code === "P2002") return (await findByTarget(t))!;
    throw error;
  }
}

async function signInAndLand(userId: string, next: string): Promise<never> {
  await startSession(userId);
  redirect(await landingFor(userId, safeNext(next)));
}

const failed = (error: unknown): AuthResult => {
  if (error instanceof CodeError) return { ok: false, error: error.message };
  throw error;
};

export async function sendCode(identifier: string): Promise<AuthResult> {
  const parsed = parseOrError(identifierSchema, identifier);
  if (!parsed.success) return { ok: false, error: parsed.error };
  try {
    await sendSignInCode(parsed.data, await clientKey());
    return { ok: true };
  } catch (error) {
    return failed(error);
  }
}

/** Confirms a sign-in code or a new account's verification code. */
export async function verifyCode(identifier: string, code: string, next: string): Promise<AuthResult> {
  const id = parseOrError(identifierSchema, identifier);
  if (!id.success) return { ok: false, error: id.error };
  const token = parseOrError(codeSchema, code);
  if (!token.success) return { ok: false, error: token.error };

  let payload: unknown;
  try {
    payload = await checkSignInCode(id.data, token.data);
  } catch (error) {
    return failed(error);
  }
  const user = await userForTarget(id.data, (payload as SignUpPayload | null) ?? undefined);
  return signInAndLand(user.id, next);
}

/**
 * The "send by SMS" fallback. The browser has had Firebase send and check an
 * SMS code; `idToken` is Firebase's proof of the phone. Creates the account
 * on first sign-in, like a WhatsApp code would.
 */
export async function signInWithFirebasePhone(idToken: string, next: string): Promise<AuthResult> {
  const phone = await verifyFirebasePhoneToken(idToken); // "+91XXXXXXXXXX"
  if (!phone) return { ok: false, error: "We couldn't confirm your number. Request a new SMS code." };
  const user = await userForTarget({ phone });
  return signInAndLand(user.id, next);
}

export async function signInWithPassword(identifier: string, password: string, next: string): Promise<AuthResult> {
  const id = parseOrError(identifierSchema, identifier);
  if (!id.success) return { ok: false, error: id.error };
  if (typeof password !== "string" || !password || password.length > 200) {
    return { ok: false, error: "Enter your password" };
  }
  const key = "email" in id.data ? id.data.email : id.data.phone;
  if (!rateLimit(`pw:${key}`, 10, 15 * 60_000) || !rateLimit(`pw-ip:${await clientKey()}`, 30, 15 * 60_000)) {
    return { ok: false, error: "Too many attempts. Please wait a few minutes and try again." };
  }
  const user = await findByTarget(id.data);
  // Hash anyway on a miss, so the timing doesn't say which accounts exist.
  const ok = await verifyPassword(password, user?.passwordHash ?? "00:00");
  if (!user || !ok) return { ok: false, error: "That email/number and password don't match." };
  return signInAndLand(user.id, next);
}

/** Sends the verification code for a new account; verifyCode finishes it. */
export async function signUp(input: { name: string; identifier: string; password: string }): Promise<AuthResult> {
  const name = parseOrError(nameSchema, input.name);
  if (!name.success) return { ok: false, error: name.error };
  const id = parseOrError(identifierSchema, input.identifier);
  if (!id.success) return { ok: false, error: id.error };
  const password = parseOrError(passwordSchema, input.password);
  if (!password.success) return { ok: false, error: password.error };

  // The account is only created (or its password set) once the code proves
  // the address is theirs. Whether it already exists is never said.
  const payload: SignUpPayload = { name: name.data, passwordHash: await hashPassword(password.data) };
  try {
    await sendSignInCode(id.data, await clientKey(), payload);
    return { ok: true };
  } catch (error) {
    return failed(error);
  }
}

/** Sets a new password for the signed-in user (the end of "forgot password"). */
export async function updatePassword(password: string): Promise<AuthResult> {
  const parsed = parseOrError(passwordSchema, password);
  if (!parsed.success) return { ok: false, error: parsed.error };
  const session = await auth();
  if (!session) return { ok: false, error: "Your session has ended. Sign in with a code first." };
  await prisma.user.update({ where: { id: session.user.id }, data: { passwordHash: await hashPassword(parsed.data) } });
  redirect("/account");
}

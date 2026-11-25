import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { sendWhatsAppOtp, whatsAppConfigured } from "@/lib/phone-otp";
import { sendSignInCodeEmail } from "@/lib/email";

/**
 * 6-digit sign-in codes, sent by email (Resend) or WhatsApp (Meta Cloud API).
 * Based on shridhan's P10: 5 minutes, single use, 30 s between sends, and
 * only the newest code works (a new one ends the old; the owner receives
 * every code, so they always hold the newest). Target and code are stored
 * only as HMACs keyed with AUTH_SECRET, so the table names nobody.
 *
 * Limits, so neither guessing nor a stranger's requests get far:
 * - 3 wrong tries per code, and 10 wrong tries a day per address across all
 *   its codes (summed from the table, so a restart doesn't reset it). Past
 *   that, code sign-in for the address waits until the day rolls over;
 *   password and SMS sign-in still work. That's at most 10 guesses a day
 *   against one live code.
 * - Sends: 5 an hour and 10 a day per address AND requesting IP, so a
 *   stranger only uses up their own IP's share; 15 a day per address in all.
 *   And 20 an hour per IP across addresses.
 *
 * Without WhatsApp or Resend credentials outside production, the code is
 * printed to the server log instead of sent.
 *
 * DEV_OTP_CODE (6 digits, development only): every code is that one and
 * nothing is sent. Ignored when NODE_ENV is production, so it can never
 * become a master code on the live site.
 */
export type Target = { email: string } | { phone: string };

export const CODE_TTL_MS = 5 * 60_000;
export const MAX_TRIES = 3;
export const MAX_WRONG_PER_DAY = 10;
const RESEND_GAP_MS = 30_000;
const DAY_MS = 86_400_000;

function hmac(value: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Sign-in is not set up here (AUTH_SECRET missing)");
  return createHmac("sha256", secret).update(value).digest("hex");
}

const targetKey = (t: Target) => ("email" in t ? `email:${t.email.toLowerCase()}` : `phone:${t.phone}`);
const targetHash = (t: Target) => hmac(`target:${targetKey(t)}`);
const codeHash = (t: Target, code: string) => hmac(`code:${targetKey(t)}:${code}`);

export class CodeError extends Error {}

/** Sends a fresh code. The answer is the same whether or not an account exists. */
export async function sendSignInCode(target: Target, ip: string, payload?: Prisma.InputJsonValue): Promise<void> {
  const th = targetHash(target);
  if (!rateLimit(`code:ip:${ip}`, 20, 3_600_000)) throw new CodeError("Too many codes from here. Try again in an hour.");

  const latest = await prisma.signInCode.findFirst({
    where: { targetHash: th },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (latest && Date.now() - latest.createdAt.getTime() < RESEND_GAP_MS) {
    throw new CodeError("A code was just sent. Wait a few seconds before asking again.");
  }
  if (
    !rateLimit(`code:t:${th}:${ip}`, 5, 3_600_000) ||
    !rateLimit(`code:td:${th}:${ip}`, 10, DAY_MS) ||
    !rateLimit(`code:tdall:${th}`, 15, DAY_MS)
  ) {
    throw new CodeError("Too many codes for this address. Try again later.");
  }

  const fixed = process.env.NODE_ENV !== "production" ? process.env.DEV_OTP_CODE?.trim() : undefined;
  const devCode = fixed && /^\d{6}$/.test(fixed) ? fixed : null;
  const code = devCode ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
  const row = await prisma.$transaction(async (tx) => {
    await tx.signInCode.updateMany({ where: { targetHash: th, consumedAt: null }, data: { consumedAt: new Date() } });
    return tx.signInCode.create({
      data: { targetHash: th, codeHash: codeHash(target, code), payload, expiresAt: new Date(Date.now() + CODE_TTL_MS) },
      select: { id: true },
    });
  });

  try {
    if (devCode) console.info(`[auth:dry-run] DEV_OTP_CODE for ${"email" in target ? target.email : `…${target.phone.slice(-4)}`}: ${code}`);
    else await deliver(target, code);
  } catch (error) {
    // An unsent code must not stay usable.
    await prisma.signInCode.update({ where: { id: row.id }, data: { consumedAt: new Date() } });
    throw error;
  }
}

async function deliver(target: Target, code: string) {
  const devLog = process.env.NODE_ENV !== "production";
  if ("email" in target) {
    if (!process.env.RESEND_API_KEY && devLog) return console.info(`[auth:dry-run] code for ${target.email}: ${code}`);
    await sendSignInCodeEmail(target.email, code);
    return;
  }
  if (!whatsAppConfigured()) {
    if (devLog) return console.info(`[auth:dry-run] code for …${target.phone.slice(-4)}: ${code}`);
    throw new CodeError("Phone sign-in is not available right now. Use your email instead.");
  }
  try {
    await sendWhatsAppOtp(target.phone.replace(/^\+/, ""), code);
  } catch (error) {
    console.error("[auth] WhatsApp send failed", error);
    throw new CodeError("We couldn't send the WhatsApp code. Try again, or use SMS or your email.");
  }
}

/** Wrong tries for this address in the last day, across every code it was sent. */
async function wrongToday(th: string): Promise<number> {
  const sum = await prisma.signInCode.aggregate({
    where: { targetHash: th, createdAt: { gt: new Date(Date.now() - DAY_MS) } },
    _sum: { attempts: true },
  });
  return sum._sum.attempts ?? 0;
}

/**
 * Checks the newest live code and uses it up. Returns the payload it was sent
 * with. A wrong try is counted before the error; the third kills the code,
 * and the address's tenth of the day stops code sign-in until tomorrow.
 */
export async function checkSignInCode(target: Target, code: string): Promise<Prisma.JsonValue | null> {
  const th = targetHash(target);
  if ((await wrongToday(th)) >= MAX_WRONG_PER_DAY) {
    throw new CodeError("Too many wrong codes for this address today. Sign in with your password, or try again tomorrow.");
  }
  const now = new Date();
  const outcome = await prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<Array<{ id: string; codeHash: string; attempts: number; expiresAt: Date; payload: Prisma.JsonValue }>>`
      SELECT "id", "codeHash", "attempts", "expiresAt", "payload" FROM "SignInCode"
      WHERE "targetHash" = ${th} AND "consumedAt" IS NULL
      ORDER BY "createdAt" DESC LIMIT 1 FOR UPDATE`;
    if (!row) return { ok: false as const, message: "That code is no longer valid. Send a new code." };
    if (row.expiresAt <= now) {
      await tx.signInCode.update({ where: { id: row.id }, data: { consumedAt: now } });
      return { ok: false as const, message: "That code has expired. Send a new code." };
    }
    const expected = Buffer.from(row.codeHash, "hex");
    const given = Buffer.from(codeHash(target, code), "hex");
    if (expected.length === given.length && timingSafeEqual(expected, given)) {
      await tx.signInCode.update({ where: { id: row.id }, data: { consumedAt: now } });
      return { ok: true as const, payload: row.payload };
    }
    const attempts = row.attempts + 1;
    const left = MAX_TRIES - attempts;
    await tx.signInCode.update({ where: { id: row.id }, data: { attempts, ...(left <= 0 ? { consumedAt: now } : {}) } });
    return {
      ok: false as const,
      message: left <= 0 ? "Too many wrong tries. Send a new code." : `That code is wrong. ${left} ${left === 1 ? "try" : "tries"} left.`,
    };
  });
  if (!outcome.ok) throw new CodeError(outcome.message);
  return outcome.payload ?? null;
}

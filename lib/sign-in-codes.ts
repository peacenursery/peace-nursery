import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { sendWhatsAppOtp, whatsAppConfigured } from "@/lib/phone-otp";
import { sendSignInCodeEmail } from "@/lib/email";

/**
 * 6-digit sign-in codes, sent by email (Resend) or WhatsApp (Meta Cloud API).
 * Based on shridhan's P10: 5 minutes, single use, 30 s between sends. Target
 * and code are stored only as HMACs keyed with AUTH_SECRET, so the table
 * names nobody.
 *
 * Built so a stranger can't lock someone out by asking for codes on their
 * behalf:
 * - A new code doesn't cancel the earlier ones: the newest LIVE_CODES that
 *   haven't expired all work, so the owner's own code still goes through.
 * - The per-address caps (5 an hour, 10 a day) count per address AND
 *   requesting IP; a looser cap per address alone (30 an hour) only bounds
 *   what an address can cost us in messages.
 * - Wrong tries count against every live code together: 3 wrong in a row and
 *   they all stop, so guessing stays at 3 tries per batch of codes.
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
const RESEND_GAP_MS = 30_000;
const LIVE_CODES = 3;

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
    !rateLimit(`code:td:${th}:${ip}`, 10, 86_400_000) ||
    !rateLimit(`code:tall:${th}`, 30, 3_600_000)
  ) {
    throw new CodeError("Too many codes for this address. Try again later.");
  }

  const fixed = process.env.NODE_ENV !== "production" ? process.env.DEV_OTP_CODE?.trim() : undefined;
  const devCode = fixed && /^\d{6}$/.test(fixed) ? fixed : null;
  const code = devCode ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
  const row = await prisma.signInCode.create({
    data: { targetHash: th, codeHash: codeHash(target, code), payload, expiresAt: new Date(Date.now() + CODE_TTL_MS) },
    select: { id: true },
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

/**
 * Checks the code against the newest live (unused, unexpired) codes and uses
 * up the one it matches, ending the others: one sign-in, one use. Returns the
 * payload that code was sent with. A wrong try counts against all live codes
 * before the error; the third stops them.
 */
export async function checkSignInCode(target: Target, code: string): Promise<Prisma.JsonValue | null> {
  const th = targetHash(target);
  const now = new Date();
  const given = Buffer.from(codeHash(target, code), "hex");
  const outcome = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string; codeHash: string; attempts: number; expiresAt: Date; payload: Prisma.JsonValue }>>`
      SELECT "id", "codeHash", "attempts", "expiresAt", "payload" FROM "SignInCode"
      WHERE "targetHash" = ${th} AND "consumedAt" IS NULL
      ORDER BY "createdAt" DESC LIMIT ${LIVE_CODES} FOR UPDATE`;
    const live = rows.filter((r) => r.expiresAt > now);
    if (live.length === 0) {
      if (rows.length > 0) {
        await tx.signInCode.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { consumedAt: now } });
        return { ok: false as const, message: "That code has expired. Send a new code." };
      }
      return { ok: false as const, message: "That code is no longer valid. Send a new code." };
    }

    const match = live.find((r) => {
      const expected = Buffer.from(r.codeHash, "hex");
      return expected.length === given.length && timingSafeEqual(expected, given);
    });
    if (match) {
      await tx.signInCode.updateMany({ where: { targetHash: th, consumedAt: null }, data: { consumedAt: now } });
      return { ok: true as const, payload: match.payload };
    }

    const attempts = Math.max(...live.map((r) => r.attempts)) + 1;
    const left = MAX_TRIES - attempts;
    await tx.signInCode.updateMany({
      where: { id: { in: live.map((r) => r.id) } },
      data: { attempts, ...(left <= 0 ? { consumedAt: now } : {}) },
    });
    return {
      ok: false as const,
      message: left <= 0 ? "Too many wrong tries. Send a new code." : `That code is wrong. ${left} ${left === 1 ? "try" : "tries"} left.`,
    };
  });
  if (!outcome.ok) throw new CodeError(outcome.message);
  return outcome.payload ?? null;
}

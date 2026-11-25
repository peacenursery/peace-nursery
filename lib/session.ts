import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE } from "@/lib/session-cookie";

/**
 * Our own sessions, in Postgres. The cookie holds 32 random bytes; the
 * Session row holds only their SHA-256, so a stolen database dump signs
 * nobody in. A plain hash (no key) is enough because the token is random,
 * not guessable like a password.
 *
 * Fixed 30-day life, no sliding: signing in again is a code away.
 * Sign-out deletes the row, so a copied cookie dies with it.
 */
const SESSION_DAYS = 30;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** A session row and its raw token. Callers outside a request (tests) use this directly. */
export async function issueSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await prisma.session.create({ data: { tokenHash: hashToken(token), userId, expiresAt } });
  return { token, expiresAt };
}

/** Signs this browser in as `userId`. Server actions and route handlers only. */
export async function startSession(userId: string) {
  const { token, expiresAt } = await issueSession(userId);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** The signed-in user's id, or null. */
export async function sessionUserId(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { userId: true, expiresAt: true },
  });
  if (!session || session.expiresAt <= new Date()) return null;
  return session.userId;
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(SESSION_COOKIE);
}

/** Every browser this user is signed in on (password change, suspension). */
export async function endAllSessions(userId: string) {
  await prisma.session.deleteMany({ where: { userId } });
}

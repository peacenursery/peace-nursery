import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { endSession, sessionUserId } from "@/lib/session";

/**
 * The signed-in user, from our own session cookie (lib/session.ts).
 *
 * ~40 call sites read `(await auth())?.user.id`; this keeps that shape.
 * Everything about the user (roles, addresses, orders) lives in Postgres
 * under the same id.
 *
 * Route protection: proxy.ts redirects signed-out visitors away from
 * /account, /admin and /outlet optimistically (cookie present or not); the
 * real checks are auth() here and the role guards in lib/auth-guard.ts.
 */

export type Session = {
  user: {
    id: string;
    email: string | null;
    name: string | null;
    image: string | null;
  };
};

/** One session lookup + one user lookup per request, however many callers. */
export const auth = cache(async (): Promise<Session | null> => {
  const userId = await sessionUserId();
  if (!userId) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, image: true },
  });
  return user ? { user } : null;
});

export async function signOut({ redirectTo = "/" }: { redirectTo?: string } = {}) {
  await endSession();
  redirect(redirectTo);
}

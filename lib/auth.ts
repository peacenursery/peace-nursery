import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { endSession, sessionUserId } from "@/lib/session";

/**
 * The signed-in user, from the session cookie (lib/session.ts). proxy.ts only
 * checks the cookie exists; this and lib/auth-guard.ts are the real checks.
 */

export type Session = {
  user: {
    id: string;
    email: string | null;
    name: string | null;
    image: string | null;
  };
};

/** Memoised per request. */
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

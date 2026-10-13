import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Supabase Auth, adapted to the session shape the app was built around.
 *
 * ~40 call sites read `(await auth())?.user.id`; keeping that shape means the
 * auth provider is swappable here without touching any of them. Identity comes
 * from the Supabase JWT, verified locally against the project's JWKS by
 * getClaims() — no network call. Everything else about the user (roles,
 * addresses, orders) lives in Postgres under the same id: `User.id` IS the
 * Supabase `auth.users.id`.
 *
 * Route protection: proxy.ts redirects signed-out visitors away from /account
 * and /admin optimistically; the real checks are auth() here and the role
 * guards in lib/auth-guard.ts.
 */

export type Session = {
  user: {
    id: string;
    email: string | null;
    name: string | null;
    image: string | null;
  };
};

const CUSTOMER_ROLE_SLUG = "CUSTOMER";

type Claims = {
  sub: string;
  email?: string;
  phone?: string;
  user_metadata?: Record<string, unknown>;
};

function metaString(meta: Record<string, unknown> | undefined, ...keys: string[]) {
  for (const key of keys) {
    const value = meta?.[key];
    if (typeof value === "string" && value) return value;
  }
  return null;
}

/**
 * The Postgres row for a Supabase identity, created on first sight.
 *
 * Provisioning lives here rather than in a trigger on auth.users because the
 * auth schema doesn't exist in Prisma's shadow database, so a migration that
 * references it can't be developed with `migrate dev`. Every request that
 * needs a user already comes through here, so nothing is ever missed.
 *
 * New accounts get the CUSTOMER role. Staff roles are only ever granted
 * explicitly (scripts/grant-admin.ts, the admin users screen).
 */
async function userForClaims(claims: Claims) {
  const email = claims.email || null;

  const existing = await prisma.user.findUnique({ where: { id: claims.sub } });
  if (existing) {
    // An email added or changed after signup arrives in the next token.
    if (existing.email !== email) {
      return prisma.user.update({ where: { id: claims.sub }, data: { email } });
    }
    return existing;
  }

  const customer = await prisma.role.findUnique({
    where: { slug: CUSTOMER_ROLE_SLUG },
    select: { id: true },
  });

  try {
    return await prisma.user.create({
      data: {
        id: claims.sub,
        email,
        // User.phone is the editable contact number (profile form, 10 digits),
        // not an identity — so it is only pre-filled here, never synced.
        // Supabase sends "919876543210"; keep the national part for +91.
        phone: claims.phone?.replace(/^91(?=\d{10}$)/, "") || null,
        emailVerified: email ? new Date() : null,
        name: metaString(claims.user_metadata, "full_name", "name"),
        image: metaString(claims.user_metadata, "avatar_url", "picture"),
        userRoles: customer ? { create: { roleId: customer.id } } : undefined,
      },
    });
  } catch (error) {
    // A page fires several parallel requests on first load, and they race to
    // insert the same row. The loser reads the winner's. (Prisma's upsert
    // isn't atomic once it carries a nested create, so it can't do this.)
    if ((error as { code?: string }).code === "P2002") {
      return prisma.user.findUniqueOrThrow({ where: { id: claims.sub } });
    }
    throw error;
  }
}

/** One verification + one user lookup per request, however many callers. */
export const auth = cache(async (): Promise<Session | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims as Claims | undefined;
  if (!claims?.sub) return null;

  const user = await userForClaims(claims);
  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      image: user.image,
    },
  };
});

export async function signOut({ redirectTo = "/" }: { redirectTo?: string } = {}) {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect(redirectTo);
}

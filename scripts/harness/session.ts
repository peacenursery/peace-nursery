/**
 * Test actors: real Supabase users with real sessions, driven through the real
 * auth stack.
 *
 * Each actor is created with the admin API (pre-confirmed, random password),
 * then signed in through @supabase/ssr with an in-memory cookie jar. The jar
 * ends up holding exactly the cookies a browser would after logging in —
 * name, base64 encoding and chunking all decided by the library rather than
 * re-implemented here — so the tests exercise proxy.ts -> auth() ->
 * requireAdmin() for real.
 *
 * Sign-ins count against the project's auth rate limit. A full run makes a few
 * dozen, so the dev project's "sign-ups and sign-ins" limit (Auth → Rate
 * Limits) must allow that; makeActor backs off and retries on a 429 anyway.
 */

import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { prisma } from "@/lib/prisma";
import { NS, testEmail } from "./env";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;

const admin = createClient(SUPABASE_URL, process.env.SUPABASE_SECRET_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

export type Actor = {
  userId: string;
  email: string;
  /** Ready to pass as a `cookie` header. */
  cookie: string;
  roleSlug?: string;
};

/** Signs in and returns the auth cookies @supabase/ssr would set, as a header. */
async function sessionCookie(email: string, password: string): Promise<string> {
  let jar: { name: string; value: string }[] = [];
  const client = createServerClient(
    SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => jar,
        setAll: (toSet) => {
          const names = new Set(toSet.map((c) => c.name));
          jar = [...jar.filter((c) => !names.has(c.name)), ...toSet.filter((c) => c.value)];
        },
      },
    },
  );

  for (let attempt = 0; ; attempt++) {
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (!error) break;
    if (error.status !== 429 || attempt >= 4) {
      throw new Error(`[harness] sign-in failed for ${email}: ${error.message}`);
    }
    await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
  }

  return jar.map((c) => `${c.name}=${c.value}`).join("; ");
}

/**
 * `roleSlug` is a PLATFORM Role.slug from prisma/seed.ts ("SUPER_ADMIN", …),
 * granted as a platform membership. Omit it for a plain customer: no
 * membership at all, which is what every real customer account looks like
 * and the state the admin tier must prove is rejected.
 */
export async function makeActor(label: string, roleSlug?: string): Promise<Actor> {
  const email = testEmail(label);
  const password = `${randomUUID()}Aa1!`;

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) {
    throw new Error(`[harness] could not create auth user ${email}: ${error?.message}`);
  }

  const user = await prisma.user.create({
    data: { id: data.user.id, email, name: `${NS}${label}`, emailVerified: new Date() },
  });

  if (roleSlug) {
    const role = await prisma.role.findUnique({ where: { slug: roleSlug } });
    if (!role) {
      await destroyActor({ userId: user.id });
      throw new Error(`Role "${roleSlug}" not found — run \`bun prisma db seed\` first.`);
    }
    await prisma.membership.create({ data: { userId: user.id, roleId: role.id } });
  }

  const cookie = await sessionCookie(email, password);
  return { userId: user.id, email, cookie, roleSlug };
}

/**
 * Most User relations cascade, but `Order.user` (prisma/schema.prisma:711) has
 * no onDelete and so defaults to Restrict — a plain user.delete() throws the
 * moment a test has placed an order. `SupportTicket.order` (schema.prisma:1157)
 * is Restrict in turn and blocks the order delete. Hence the fixed order:
 * tickets, then orders, then the user.
 */
export async function destroyActor(actor: Pick<Actor, "userId">): Promise<void> {
  const orders = await prisma.order.findMany({
    where: { userId: actor.userId },
    select: { id: true },
  });
  const orderIds = orders.map((o) => o.id);

  if (orderIds.length) {
    await prisma.supportTicket.deleteMany({ where: { orderId: { in: orderIds } } });
    // Everything else hanging off an order (items, payments, stock movements,
    // points ledger, gift-card transactions, status events) cascades.
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  }

  // Cash a test rider collected on someone else's order would block the
  // user delete (it is money, so Restrict on purpose).
  await prisma.cashCollection.deleteMany({ where: { riderId: actor.userId } });
  await prisma.user.deleteMany({ where: { id: actor.userId } });
  // Not found is fine: sweepNamespace may be cleaning up after a run that
  // never got as far as creating the auth user.
  await admin.auth.admin.deleteUser(actor.userId).catch(() => {});
}

/**
 * Safety net for rows an aborted run left behind. Runs last, and is also safe
 * to run by hand. Deliberately keyed on the namespace rather than on this run's
 * id, so a crashed earlier run gets cleaned up too.
 */
export async function sweepNamespace(): Promise<{
  users: number;
  products: number;
  coupons: number;
  variants: number;
  outlets: number;
}> {
  const users = await prisma.user.findMany({
    where: { email: { startsWith: NS } },
    select: { id: true },
  });
  for (const u of users) {
    try {
      await destroyActor({ userId: u.id });
    } catch (err) {
      console.warn(`[harness] could not delete ${u.id}: ${(err as Error).message}`);
    }
  }

  // Auth users whose Postgres row was never created (a run that died between
  // the two inserts) are invisible to the loop above.
  const { data: authUsers } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of authUsers?.users ?? []) {
    if (u.email?.startsWith(NS)) await admin.auth.admin.deleteUser(u.id);
  }

  const coupons = await prisma.couponCode.deleteMany({
    where: { code: { startsWith: NS.toUpperCase() } },
  });

  // Variants normally cascade from their product, but only if the product is
  // actually deleted — and a variant is blocked from deletion by any OrderItem
  // or OrderStockMovement still pointing at it (both Restrict). Clearing those
  // first is what lets the product delete succeed instead of failing silently
  // and leaving the whole tree behind.
  const strandedVariants = await prisma.productVariant.findMany({
    where: { OR: [{ sku: { startsWith: NS.toUpperCase() } }, { product: { slug: { startsWith: NS } } }] },
    select: { id: true },
  });
  if (strandedVariants.length) {
    const ids = strandedVariants.map((v) => v.id);
    await prisma.orderStockMovement.deleteMany({ where: { variantId: { in: ids } } });
    await prisma.orderItem.deleteMany({ where: { variantId: { in: ids } } });
    await prisma.bundleComponent.deleteMany({
      where: { OR: [{ bundleVariantId: { in: ids } }, { componentVariantId: { in: ids } }] },
    });
    await prisma.inventory.deleteMany({ where: { variantId: { in: ids } } });
    await prisma.cartItem.deleteMany({ where: { variantId: { in: ids } } });
    await prisma.productVariant.deleteMany({ where: { id: { in: ids } } });
  }

  const products = await prisma.product.deleteMany({
    where: { slug: { startsWith: NS } },
  });

  // An outlet's own products are Restrict on it, and their slugs come from
  // the outlet's slug (dash, not the pntest_ underscore), so they are found
  // through the outlet. Areas, stock, categories, requests and memberships
  // cascade with the outlet itself.
  await prisma.product.deleteMany({ where: { ownerOutlet: { name: { startsWith: NS } } } });
  // The ledger is money, so Restrict on the outlet: cleared by hand.
  await prisma.outletLedgerEntry.deleteMany({ where: { outlet: { name: { startsWith: NS } } } });
  const outlets = await prisma.outlet.deleteMany({
    where: { name: { startsWith: NS } },
  });
  await prisma.market.deleteMany({ where: { name: { startsWith: NS } } });
  await prisma.commerceRule.deleteMany({ where: { slug: { startsWith: NS } } });
  await prisma.category.deleteMany({ where: { slug: { startsWith: NS } } });

  return {
    users: users.length,
    products: products.count,
    coupons: coupons.count,
    variants: strandedVariants.length,
    outlets: outlets.count,
  };
}

/**
 * Count of surviving namespace rows — the teardown tier asserts this is zero.
 *
 * Counts every shape the suite can create, not just the three it started with:
 * a variant or an outlet left behind is as much a leak as a user,
 * and going uncounted is exactly how one goes unnoticed.
 */
export async function countNamespaceRows(): Promise<number> {
  const [users, products, coupons, variants, outlets, markets, rules, categories] = await Promise.all([
    prisma.user.count({ where: { email: { startsWith: NS } } }),
    prisma.product.count({ where: { slug: { startsWith: NS } } }),
    prisma.couponCode.count({ where: { code: { startsWith: NS.toUpperCase() } } }),
    prisma.productVariant.count({ where: { sku: { startsWith: NS.toUpperCase() } } }),
    prisma.outlet.count({ where: { name: { startsWith: NS } } }),
    prisma.market.count({ where: { name: { startsWith: NS } } }),
    prisma.commerceRule.count({ where: { slug: { startsWith: NS } } }),
    prisma.category.count({ where: { slug: { startsWith: NS } } }),
  ]);
  return users + products + coupons + variants + outlets + markets + rules + categories;
}

/**
 * A bare delivery for a fixture order, so OrderStockMovement rows (which
 * always belong to one) can be written by hand. Cascades with the order.
 */
export async function makeDelivery(orderId: string, outletId: string): Promise<string> {
  const delivery = await prisma.delivery.create({
    data: { orderId, outletId, mode: "LOCAL", etaDaysMin: 1, etaDaysMax: 2 },
    select: { id: true },
  });
  return delivery.id;
}

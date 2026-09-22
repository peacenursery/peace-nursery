/**
 * Test actors: real User + Session rows, driven through the real auth stack.
 *
 * next-auth is configured with PrismaAdapter and therefore database sessions
 * (lib/auth.ts), so a session is nothing more than a `Session` row whose
 * `sessionToken` the browser echoes back in a cookie. @auth/core looks that
 * token up verbatim — it is not hashed (@auth/core/lib/actions/session.js:68) —
 * so inserting the row and sending the cookie is indistinguishable from having
 * logged in through Google. No dev-only provider, no change to auth config, and
 * the tests exercise proxy.ts -> auth() -> requireAdmin() for real.
 */

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { NS, testEmail } from "./env";

/**
 * No `__Secure-` prefix: @auth/core adds it only when the URL is https
 * (@auth/core/lib/utils/cookie.js:44-56), and AUTH_URL here is http://localhost.
 */
export const SESSION_COOKIE = "authjs.session-token";

export type Actor = {
  userId: string;
  email: string;
  token: string;
  /** Ready to pass as a `cookie` header. */
  cookie: string;
  roleSlug?: string;
};

/**
 * `roleSlug` is a Role.slug from prisma/seed.ts ("SUPER_ADMIN", "CUSTOMER", …).
 * Omit it for a plain signed-in customer — note that omitting it means *no*
 * UserRole row at all, which is what every real account in this database
 * currently looks like, and is exactly the state the admin tier needs to prove
 * is rejected.
 */
export async function makeActor(label: string, roleSlug?: string): Promise<Actor> {
  const email = testEmail(label);

  const user = await prisma.user.create({
    data: { email, name: `${NS}${label}`, emailVerified: new Date() },
  });

  if (roleSlug) {
    const role = await prisma.role.findUnique({ where: { slug: roleSlug } });
    if (!role) {
      await prisma.user.delete({ where: { id: user.id } });
      throw new Error(`Role "${roleSlug}" not found — run \`bun prisma db seed\` first.`);
    }
    await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });
  }

  const token = randomUUID();
  await prisma.session.create({
    data: {
      sessionToken: token,
      userId: user.id,
      expires: new Date(Date.now() + 60 * 60 * 1000),
    },
  });

  return { userId: user.id, email, token, cookie: `${SESSION_COOKIE}=${token}`, roleSlug };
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

  await prisma.user.delete({ where: { id: actor.userId } });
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
  locations: number;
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

  // Fulfilment locations are referenced by inventory and stock movements, both
  // cleared above.
  const locations = await prisma.fulfilmentLocation.deleteMany({
    where: { name: { startsWith: NS } },
  });

  return {
    users: users.length,
    products: products.count,
    coupons: coupons.count,
    variants: strandedVariants.length,
    locations: locations.count,
  };
}

/**
 * Count of surviving namespace rows — the teardown tier asserts this is zero.
 *
 * Counts every shape the suite can create, not just the three it started with:
 * a variant or a fulfilment location left behind is as much a leak as a user,
 * and going uncounted is exactly how one goes unnoticed.
 */
export async function countNamespaceRows(): Promise<number> {
  const [users, products, coupons, variants, locations] = await Promise.all([
    prisma.user.count({ where: { email: { startsWith: NS } } }),
    prisma.product.count({ where: { slug: { startsWith: NS } } }),
    prisma.couponCode.count({ where: { code: { startsWith: NS.toUpperCase() } } }),
    prisma.productVariant.count({ where: { sku: { startsWith: NS.toUpperCase() } } }),
    prisma.fulfilmentLocation.count({ where: { name: { startsWith: NS } } }),
  ]);
  return users + products + coupons + variants + locations;
}

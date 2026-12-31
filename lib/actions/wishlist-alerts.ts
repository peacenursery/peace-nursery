import "server-only";

import { prisma } from "@/lib/prisma";
import { SOLD_ONLINE } from "@/lib/constants";
import { createNotification } from "@/lib/notify";

/**
 * Wishlist alerts: the two things that make a wishlist commercially useful.
 *
 * Both are engagement messages, not transactional ones, so they respect the
 * customer's `offers` notification preference. A missing preference row means
 * the customer has never changed the defaults, and the schema default for
 * `offers` is true — so absence is treated as opted in, matching what the
 * settings screen shows them.
 *
 * Neither function throws. An alert that fails to send must not roll back the
 * price change or stock adjustment that triggered it.
 *
 * NOT a "use server" module, deliberately.
 *
 * These are internal helpers, called only from the price and stock writes in
 * lib/actions/products.ts and lib/actions/inventory.ts, both of which are
 * already behind requirePermission. While this file carried "use server" they
 * were also public POST endpoints with no guard of their own — and because
 * Next bundles an action into every page that transitively imports it, they
 * were reachable from a public page with no session at all. An anonymous
 * caller could fan out a notification, with a title, message and link it
 * supplied, to every customer holding the product on a wishlist.
 *
 * `import "server-only"` replaces the directive: it keeps the module off the
 * client without turning its exports into callable endpoints.
 */

async function wishlistAudience(productId: string): Promise<string[]> {
  // Guarded because `where: { productId: undefined }` is not "match nothing" in
  // Prisma — it drops the filter entirely and returns every wishlist row in the
  // database. A caller passing a malformed argument would address the whole
  // customer base rather than one product's watchers.
  if (typeof productId !== "string" || productId.length === 0) return [];

  const items = await prisma.wishlistItem.findMany({
    where: { productId, product: SOLD_ONLINE },
    select: { userId: true },
  });
  if (items.length === 0) return [];

  const userIds = items.map((i) => i.userId);
  const optedOut = await prisma.notificationPreference.findMany({
    where: { userId: { in: userIds }, offers: false },
    select: { userId: true },
  });
  const excluded = new Set(optedOut.map((p) => p.userId));

  return userIds.filter((id) => !excluded.has(id));
}

/**
 * Someone dropped the price of a variant. Tell anyone with the product
 * wishlisted, but only on a genuine decrease — a correction upward or a
 * no-op save should not generate mail.
 */
export async function notifyPriceDrop(input: {
  productId: string;
  productSlug: string;
  productName: string;
  oldPricePaise: number;
  newPricePaise: number;
}): Promise<number> {
  if (input.newPricePaise >= input.oldPricePaise) return 0;

  try {
    const audience = await wishlistAudience(input.productId);
    if (audience.length === 0) return 0;

    const oldRupees = Math.round(input.oldPricePaise / 100);
    const newRupees = Math.round(input.newPricePaise / 100);

    await Promise.all(
      audience.map((userId) =>
        createNotification({
          userId,
          type: "PROMOTION",
          title: `${input.productName} is now ₹${newRupees.toLocaleString("en-IN")}`,
          message: `Down from ₹${oldRupees.toLocaleString("en-IN")} — it's on your wishlist.`,
          link: `/shop/${input.productSlug}`,
        })
      )
    );

    return audience.length;
  } catch (error) {
    console.warn("[wishlist] price-drop alert failed", input.productId, error);
    return 0;
  }
}

/**
 * A variant went from no stock anywhere to some. Tell wishlist holders.
 *
 * Deliberately fires only on the 0 → positive transition rather than on every
 * restock, otherwise topping up a well-stocked item would spam everyone who
 * ever saved it.
 */
export async function notifyBackInStock(input: {
  productId: string;
  productSlug: string;
  productName: string;
}): Promise<number> {
  try {
    const audience = await wishlistAudience(input.productId);
    if (audience.length === 0) return 0;

    await Promise.all(
      audience.map((userId) =>
        createNotification({
          userId,
          type: "PROMOTION",
          title: `${input.productName} is back in stock`,
          message: "It's on your wishlist — grab it before it goes again.",
          link: `/shop/${input.productSlug}`,
        })
      )
    );

    return audience.length;
  } catch (error) {
    console.warn("[wishlist] back-in-stock alert failed", input.productId, error);
    return 0;
  }
}

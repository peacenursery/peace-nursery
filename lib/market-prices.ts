import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

type Money = Prisma.Decimal;

/**
 * The price in force for each variant in one market.
 *
 * MarketPrice is append-only, so "in force" is the newest row whose
 * effectiveFrom has passed and whose effectiveTo has not. A variant with no
 * such row is absent from the map and keeps its national price
 * (ProductVariant.price) — so outlet products, which never get market rows,
 * always keep their outlet's own price.
 */
export async function marketPrices(
  variantIds: string[],
  marketId: string | null | undefined,
  at: Date = new Date()
): Promise<Map<string, { price: Money; comparePrice: Money | null }>> {
  const prices = new Map<string, { price: Money; comparePrice: Money | null }>();
  if (!marketId || variantIds.length === 0) return prices;

  const rows = await prisma.marketPrice.findMany({
    where: {
      variantId: { in: variantIds },
      marketId,
      effectiveFrom: { lte: at },
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: at } }],
    },
    orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
    select: { variantId: true, price: true, comparePrice: true },
  });

  for (const row of rows) {
    if (!prices.has(row.variantId)) {
      prices.set(row.variantId, { price: row.price, comparePrice: row.comparePrice });
    }
  }
  return prices;
}

/**
 * Swap each variant's national price for its market price, for display.
 * Returns new objects; the caller's rows are left alone.
 */
export async function withMarketPrices<
  V extends { id: string; price: Money; comparePrice: Money | null },
  P extends { variants: V[] },
>(products: P[], marketId: string | null | undefined): Promise<P[]> {
  if (!marketId) return products;
  const prices = await marketPrices(
    products.flatMap((p) => p.variants.map((v) => v.id)),
    marketId
  );
  if (prices.size === 0) return products;
  return products.map((p) => ({
    ...p,
    variants: p.variants.map((v) => {
      const override = prices.get(v.id);
      return override ? { ...v, price: override.price, comparePrice: override.comparePrice } : v;
    }),
  }));
}

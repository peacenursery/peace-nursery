import "server-only";
import { prisma } from "@/lib/prisma";
import { GATEWAY_FEE_RATE, MIN_CONTRIBUTION_MARGIN_RUPEES } from "@/lib/constants";

export type MarketMargin = {
  market: string;
  price: number;
  /** What Peace Nursery keeps per unit, in rupees. */
  margin: number;
  viable: boolean;
};

/**
 * Is a partner's supply price viable for a platform variant (plan §5)?
 *
 *   price − supplyPrice − gateway fee ≥ MIN_CONTRIBUTION_MARGIN_RUPEES
 *
 * checked at the national price and in every active market, since the same
 * listing can be fine in Ranchi and loss-making at the national price.
 * Packaging and delivery cost per line are not modelled yet; the minimum
 * margin is the headroom for them. Rupees throughout — this is a display
 * check, not money movement.
 */
export async function listingMargins(
  variantId: string,
  supplyPrice: number
): Promise<MarketMargin[]> {
  const now = new Date();
  const [variant, markets] = await Promise.all([
    prisma.productVariant.findUnique({
      where: { id: variantId },
      select: {
        price: true,
        marketPrices: {
          where: {
            effectiveFrom: { lte: now },
            OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
          },
          orderBy: { effectiveFrom: "desc" },
          select: { marketId: true, price: true },
        },
      },
    }),
    prisma.market.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
  ]);
  if (!variant) return [];

  const row = (market: string, price: number): MarketMargin => {
    const margin = Math.round((price - supplyPrice - price * GATEWAY_FEE_RATE) * 100) / 100;
    return { market, price, margin, viable: margin >= MIN_CONTRIBUTION_MARGIN_RUPEES };
  };

  const rows = [row("National", Number(variant.price))];
  for (const market of markets) {
    const inForce = variant.marketPrices.find((p) => p.marketId === market.id);
    if (inForce) rows.push(row(market.name, Number(inForce.price)));
  }
  return rows;
}

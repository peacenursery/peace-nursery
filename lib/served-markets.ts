import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { resolveCoverage, type Coverage } from "@/lib/coverage";

/**
 * Cities with a landing page (PRD §13): only a market some outlet actually
 * delivers to with its own riders. A city we only reach by courier gets no
 * page — "plant delivery in X" would oversell a 5-day parcel.
 *
 * ponytail: tries the market's pincodes in order and stops at the first one
 * an outlet covers; each is geocoded once, ever. Fine for tens of markets;
 * cache it when there are hundreds.
 */
export const servedMarket = cache(async function servedMarket(
  slug: string
): Promise<{ name: string; slug: string; pincode: string; coverage: Coverage } | null> {
  const market = await prisma.market.findFirst({
    where: { slug, isActive: true },
    select: { name: true, slug: true, pincodes: true },
  });
  if (!market) return null;
  for (const pincode of market.pincodes) {
    const coverage = await resolveCoverage(pincode);
    if (coverage.local.length > 0) return { name: market.name, slug: market.slug, pincode, coverage };
  }
  return null;
});

export async function servedMarkets() {
  const markets = await prisma.market.findMany({
    where: { isActive: true },
    select: { slug: true, updatedAt: true },
    orderBy: { sortOrder: "asc" },
  });
  const served = await Promise.all(markets.map(async (m) => ((await servedMarket(m.slug)) ? m : null)));
  return served.filter((m) => m !== null);
}

"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { getCachedTrendingSearches } from "@/lib/data/catalogue";

export async function getOrderAnalytics(days = 30) {
  await requirePermission("analytics", "read");
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: startDate } },
    select: {
      status: true,
      total: true,
      createdAt: true,
    },
  });

  const ordersByStatus: Record<string, number> = {};
  const dailyMap: Record<string, { count: number; revenue: number }> = {};

  for (const order of orders) {
    ordersByStatus[order.status] = (ordersByStatus[order.status] ?? 0) + 1;

    // The India day, so a 1 a.m. order isn't counted on the day before.
    const day = order.createdAt.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    if (!dailyMap[day]) dailyMap[day] = { count: 0, revenue: 0 };
    dailyMap[day].count += 1;
    dailyMap[day].revenue += Number(order.total);
  }

  const dailyOrders = Object.entries(dailyMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({ date, count: val.count, revenue: val.revenue }));

  return { ordersByStatus, dailyOrders };
}

export async function getProductAnalytics(limit = 20) {
  await requirePermission("analytics", "read");
  const items = await prisma.orderItem.findMany({
    where: { order: { status: { notIn: ["CANCELLED"] } } },
    select: {
      quantity: true,
      total: true,
      variant: {
        select: {
          id: true,
          name: true,
          product: {
            select: {
              id: true,
              name: true,
              slug: true,
              media: { where: { isPrimary: true }, take: 1 },
            },
          },
        },
      },
    },
  });

  const productMap: Record<
    string,
    { productId: string; name: string; slug: string; image?: string; revenue: number; unitsSold: number }
  > = {};

  for (const item of items) {
    const pid = item.variant.product.id;
    if (!productMap[pid]) {
      productMap[pid] = {
        productId: pid,
        name: item.variant.product.name,
        slug: item.variant.product.slug,
        image: item.variant.product.media[0]?.url,
        revenue: 0,
        unitsSold: 0,
      };
    }
    productMap[pid].revenue += Number(item.total);
    productMap[pid].unitsSold += item.quantity;
  }

  return Object.values(productMap)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
}

export async function getCouponAnalytics() {
  await requirePermission("analytics", "read");
  const orders = await prisma.order.findMany({
    where: {
      couponCode: { not: null },
      status: { notIn: ["CANCELLED"] },
    },
    select: { couponCode: true, couponDiscount: true },
  });

  const couponMap: Record<string, { count: number; totalDiscount: number }> = {};

  for (const order of orders) {
    const code = order.couponCode!;
    if (!couponMap[code]) couponMap[code] = { count: 0, totalDiscount: 0 };
    couponMap[code].count += 1;
    couponMap[code].totalDiscount += Number(order.couponDiscount);
  }

  return Object.entries(couponMap).map(([code, data]) => ({
    code,
    ...data,
  }));
}

export async function getRevenueByDay(days = 30) {
  await requirePermission("analytics", "read");
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const orders = await prisma.order.findMany({
    where: {
      createdAt: { gte: startDate },
      status: { notIn: ["CANCELLED"] },
    },
    select: { createdAt: true, total: true },
    orderBy: { createdAt: "asc" },
  });

  const dailyRevenue: Record<string, number> = {};
  for (const order of orders) {
    // The India day, so a 1 a.m. order isn't counted on the day before.
    const day = order.createdAt.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    dailyRevenue[day] = (dailyRevenue[day] ?? 0) + Number(order.total);
  }

  return Object.entries(dailyRevenue).map(([date, revenue]) => ({
    date,
    revenue,
  }));
}

/**
 * What customers typed into search, and what it found them.
 *
 * The SearchQuery table has been written on every search since it was added
 * and never read, so this is the first thing to surface it. Zero-result
 * queries are the useful half: each one is a customer who wanted something
 * the catalogue did not show them.
 */
export async function getSearchAnalytics(days = 30, limit = 10) {
  await requirePermission("analytics", "read");
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const rows = await prisma.searchQuery.findMany({
    where: { createdAt: { gte: startDate } },
    select: { query: true, resultsCount: true },
  });

  const byQuery = new Map<string, { searches: number; zeroResults: number }>();
  for (const row of rows) {
    // Group case-insensitively: "monstera" and "Monstera" are one demand
    // signal, not two.
    const key = row.query.trim().toLowerCase();
    if (!key) continue;
    const entry = byQuery.get(key) ?? { searches: 0, zeroResults: 0 };
    entry.searches += 1;
    if (row.resultsCount === 0) entry.zeroResults += 1;
    byQuery.set(key, entry);
  }

  const all = [...byQuery.entries()].map(([query, v]) => ({ query, ...v }));

  return {
    totalSearches: rows.length,
    distinctQueries: all.length,
    top: [...all].sort((a, b) => b.searches - a.searches).slice(0, limit),
    zeroResult: all
      .filter((q) => q.zeroResults > 0)
      .sort((a, b) => b.zeroResults - a.zeroResults)
      .slice(0, limit),
  };
}

/**
 * Trending searches for the public search page.
 *
 * Deliberately NOT permission-guarded, and deliberately not a thin wrapper
 * over getSearchAnalytics, which is: this returns far less.
 *
 * Two rules keep it safe to show a stranger. A query must have been typed at
 * least MIN_OCCURRENCES times, so nothing one person typed once — an address,
 * a name, something private pasted into the wrong box — can ever surface. And
 * it must have returned results, because a trending link to an empty grid is
 * a worse first impression than no suggestions at all.
 */
export async function getTrendingSearches(limit = 5): Promise<string[]> {
  // Grouped in the database and cached for a few minutes — see
  // getCachedTrendingSearches. MIN_OCCURRENCES lives there with the query.
  const safeLimit = Math.min(Math.max(Math.trunc(Number(limit)) || 5, 1), 20);
  return getCachedTrendingSearches(safeLimit);
}

/**
 * How long orders actually take.
 *
 * Measured from createdAt to deliveredAt. Only orders that reached DELIVERED
 * count: an order still in flight has no duration yet, and folding it in as
 * "0" or "now minus createdAt" would move the average for reasons that have
 * nothing to do with delivery performance.
 */
export async function getDeliverySlaAnalytics(days = 30) {
  await requirePermission("analytics", "read");
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);

  const delivered = await prisma.order.findMany({
    where: { deliveredAt: { not: null, gte: startDate } },
    select: {
      createdAt: true,
      deliveredAt: true,
      estimatedDeliveryAt: true,
    },
  });

  if (delivered.length === 0) return [];

  const v = { count: 0, totalMinutes: 0, withPromise: 0, onTime: 0 };
  for (const order of delivered) {
    v.count += 1;
    v.totalMinutes +=
      (order.deliveredAt!.getTime() - order.createdAt.getTime()) / 60000;
    if (order.estimatedDeliveryAt) {
      v.withPromise += 1;
      if (order.deliveredAt! <= order.estimatedDeliveryAt) v.onTime += 1;
    }
  }

  // ponytail: one row for now; Phase 3 splits this by outlet once orders
  // have per-outlet deliveries.
  return [{
    label: "All deliveries",
    delivered: v.count,
    averageMinutes: v.count > 0 ? Math.round(v.totalMinutes / v.count) : 0,
    // Null, not 100%, when no delivered order carried a promise — there is
    // nothing to be on time against, and showing 100% would invent a result.
    onTimePercent:
      v.withPromise > 0 ? Math.round((v.onTime / v.withPromise) * 100) : null,
    measuredAgainstPromise: v.withPromise,
  }];
}

/**
 * The storefront funnel (PRD §13): product views → cart additions →
 * checkouts started (beacons from app/api/events) → orders placed, which
 * are counted from the orders themselves: paid online, or cash on delivery.
 */
export async function getFunnel(days = 30) {
  await requirePermission("analytics", "read");
  const since = new Date(Date.now() - days * 86_400_000);
  const [events, purchases] = await Promise.all([
    prisma.analyticsEvent.groupBy({ by: ["name"], where: { createdAt: { gte: since } }, _count: true }),
    prisma.order.count({
      where: { createdAt: { gte: since }, payments: { some: { OR: [{ status: "CAPTURED" }, { method: "COD" }] } } },
    }),
  ]);
  const n = (name: string) => events.find((e) => e.name === name)?._count ?? 0;
  return [
    { step: "Viewed a product", count: n("VIEW_ITEM") },
    { step: "Added to cart", count: n("ADD_TO_CART") },
    { step: "Started checkout", count: n("BEGIN_CHECKOUT") },
    { step: "Placed an order", count: purchases },
  ];
}

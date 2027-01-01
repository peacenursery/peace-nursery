import "server-only";
import { prisma } from "@/lib/prisma";
import { daysAgo } from "@/lib/outlet-products";
import { DELIVERY_STATUSES as D, OPEN_WITHDRAWALS } from "@/lib/constants";
import type { ReportLine } from "@/lib/finance-report";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Midnight today in India, as an instant. */
export function istMidnight(now = Date.now()): Date {
  const ist = new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
  return new Date(`${ist}T00:00:00+05:30`);
}

/**
 * The work queue at a glance (PRD §18): what's waiting on whom right now,
 * and what went through today.
 */
export async function opsCounts() {
  const today = istMidnight();
  const [ordersToday, offered, onHold, toDispatch, onTheWay, deliveredToday, cancelledToday, complaints, refunds] =
    await Promise.all([
      prisma.order.count({ where: { createdAt: { gte: today } } }),
      prisma.delivery.count({ where: { status: D.OFFERED } }),
      prisma.delivery.count({ where: { status: D.ON_HOLD } }),
      prisma.delivery.count({ where: { status: { in: [D.ACCEPTED, D.PREPARING, D.READY] } } }),
      prisma.delivery.count({ where: { status: D.OUT_FOR_DELIVERY } }),
      prisma.delivery.count({ where: { status: D.DELIVERED, deliveredAt: { gte: today } } }),
      prisma.delivery.count({ where: { status: D.CANCELLED, updatedAt: { gte: today } } }),
      prisma.returnRequest.count({ where: { status: "PENDING" } }),
      // PENDING is waiting on the gateway; FAILED needs a person (cash to pay back by hand, say).
      prisma.refund.groupBy({ by: ["status"], where: { status: { in: ["PENDING", "FAILED"] } }, _count: true }),
    ]);
  return {
    ordersToday,
    offered,
    onHold,
    toDispatch,
    onTheWay,
    deliveredToday,
    cancelledToday,
    complaints,
    refundsPending: refunds.find((r) => r.status === "PENDING")?._count ?? 0,
    refundsFailed: refunds.find((r) => r.status === "FAILED")?._count ?? 0,
  };
}

/** What Peace Nursery owes partner outlets right now: every positive ledger balance. */
export async function owedToPartnersPaise() {
  const balances = await prisma.outletLedgerEntry.groupBy({ by: ["outletId"], _sum: { amount: true } });
  return balances.reduce((s, b) => s + Math.max(0, b._sum.amount ?? 0), 0);
}

/**
 * Money from delivered lines (PRD §18 / plan §8.6): gross order value,
 * what partner outlets earn from it, and what's left to Peace Nursery
 * before its own costs — gateway fees, own-outlet stock and riders.
 */
export function moneySplit(lines: ReportLine[]) {
  let goods = 0;
  let fees = 0;
  let partnerPayable = 0;
  const feeSeen = new Set<string>();
  for (const l of lines) {
    goods += l.paidPaise;
    const partner = l.outletType === "PARTNER";
    if (partner) partnerPayable += l.kind === "OUTLET" ? l.paidPaise - (l.commissionPaise ?? 0) : (l.supplyPaise ?? 0);
    if (!feeSeen.has(l.deliveryId)) {
      feeSeen.add(l.deliveryId);
      fees += l.deliveryFeePaise;
      if (partner) partnerPayable += l.deliveryFeePaise;
    }
  }
  const gross = goods + fees;
  return { gross, goods, fees, partnerPayable, contribution: gross - partnerPayable };
}

/** Orders placed in the last `days`, by pricing market (where people want plants). */
export async function demandByMarket(days = 30) {
  const [orders, markets] = await Promise.all([
    prisma.order.findMany({
      where: { createdAt: { gte: daysAgo(days) }, status: { not: "CANCELLED" } },
      select: { total: true, address: { select: { pincode: true } } },
    }),
    prisma.market.findMany({ select: { name: true, pincodes: true } }),
  ]);
  const marketOf = new Map(markets.flatMap((m) => m.pincodes.map((p) => [p, m.name] as const)));
  const out = new Map<string, { area: string; orders: number; valuePaise: number }>();
  for (const o of orders) {
    const area = marketOf.get(o.address?.pincode ?? "") ?? "Courier (no city price)";
    const row = out.get(area) ?? { area, orders: 0, valuePaise: 0 };
    row.orders += 1;
    row.valuePaise += Math.round(Number(o.total) * 100);
    out.set(area, row);
  }
  return [...out.values()].sort((a, b) => b.orders - a.orders);
}

export type ActivityItem = {
  id: string;
  at: Date;
  kind: "order" | "delivered" | "cancelled" | "complaint" | "review" | "outlet";
  who: string;
  what: string;
  href: string;
};

/**
 * The dashboard's recent-activity feed: the newest things that happened, each
 * source only when the viewer's role may read it. Real rows only — an empty
 * shop shows an empty feed.
 */
export async function recentActivity(scope: { orders: boolean; reviews: boolean; outlets: boolean }, take = 8) {
  const [orders, events, complaints, reviews, outlets] = await Promise.all([
    scope.orders
      ? prisma.order.findMany({
          where: { status: { not: "PENDING" } },
          orderBy: { createdAt: "desc" },
          take,
          select: { id: true, orderNumber: true, total: true, createdAt: true, user: { select: { name: true } } },
        })
      : [],
    scope.orders
      ? prisma.orderStatusEvent.findMany({
          where: { status: { in: ["DELIVERED", "CANCELLED"] } },
          orderBy: { createdAt: "desc" },
          take,
          select: { id: true, status: true, createdAt: true, orderId: true, order: { select: { orderNumber: true, user: { select: { name: true } } } } },
        })
      : [],
    scope.orders
      ? prisma.returnRequest.findMany({
          orderBy: { createdAt: "desc" },
          take,
          select: { id: true, reason: true, createdAt: true, order: { select: { orderNumber: true, user: { select: { name: true } } } } },
        })
      : [],
    scope.reviews
      ? prisma.review.findMany({
          orderBy: { createdAt: "desc" },
          take,
          select: { id: true, rating: true, createdAt: true, user: { select: { name: true } }, product: { select: { name: true } } },
        })
      : [],
    scope.outlets
      ? prisma.outlet.findMany({
          where: { type: "PARTNER" },
          orderBy: { createdAt: "desc" },
          take,
          select: { id: true, name: true, status: true, createdAt: true },
        })
      : [],
  ]);
  const rupees = (n: unknown) => `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
  const items: ActivityItem[] = [
    ...orders.map((o) => ({
      id: `o-${o.id}`,
      at: o.createdAt,
      kind: "order" as const,
      who: o.user?.name ?? "A customer",
      what: `placed ${o.orderNumber} · ${rupees(o.total)}`,
      href: `/admin/orders/${o.id}`,
    })),
    ...events.map((e) => ({
      id: `e-${e.id}`,
      at: e.createdAt,
      kind: e.status === "DELIVERED" ? ("delivered" as const) : ("cancelled" as const),
      who: e.order.orderNumber,
      what: e.status === "DELIVERED" ? `delivered to ${e.order.user?.name ?? "the customer"}` : "was cancelled",
      href: `/admin/orders/${e.orderId}`,
    })),
    ...complaints.map((c) => ({
      id: `c-${c.id}`,
      at: c.createdAt,
      kind: "complaint" as const,
      who: c.order.user?.name ?? "A customer",
      what: `raised a complaint on ${c.order.orderNumber}`,
      href: "/admin/returns",
    })),
    ...reviews.map((r) => ({
      id: `r-${r.id}`,
      at: r.createdAt,
      kind: "review" as const,
      who: r.user?.name ?? "A customer",
      what: `rated ${r.product.name} ${r.rating} out of 5`,
      href: "/admin/reviews",
    })),
    ...outlets.map((o) => ({
      id: `n-${o.id}`,
      at: o.createdAt,
      kind: "outlet" as const,
      who: o.name,
      what: o.status === "APPLIED" ? "applied to sell on Peace Nursery" : "joined as a partner nursery",
      href: o.status === "APPLIED" ? "/admin/approvals" : `/admin/outlets/${o.id}`,
    })),
  ];
  return items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, take);
}

/**
 * Everything waiting on a person at Peace Nursery, by queue: the sidebar
 * badges and the dashboard's "Needs you" list read this one place.
 */
export async function adminQueues() {
  const [applications, products, listings, requests, shopCoupons, onHold, returns, tickets, withdrawals, refundsFailed] =
    await Promise.all([
      prisma.outlet.count({ where: { status: "APPLIED" } }),
      prisma.product.count({ where: { kind: "OUTLET", status: "PENDING_REVIEW" } }),
      prisma.inventory.count({ where: { listingStatus: "PENDING" } }),
      prisma.changeRequest.count({ where: { status: "PENDING" } }),
      prisma.commerceRule.count({ where: { type: "COUPON_RULE", status: "PENDING_APPROVAL" } }),
      prisma.delivery.count({ where: { status: D.ON_HOLD } }),
      prisma.returnRequest.count({ where: { status: "PENDING" } }),
      prisma.supportTicket.count({ where: { status: "OPEN", assignedTo: null } }),
      prisma.withdrawalRequest.count({ where: { status: { in: OPEN_WITHDRAWALS } } }),
      prisma.refund.count({ where: { status: "FAILED" } }),
    ]);
  return {
    approvals: applications + products + listings + requests + shopCoupons,
    applications,
    products,
    listings,
    requests,
    shopCoupons,
    onHold,
    returns,
    tickets,
    withdrawals,
    refundsFailed,
  };
}

type N = number | bigint | null;
const n = (v: N) => Number(v ?? 0);

/**
 * How each outlet handles what it's offered, last `days`: offers it took,
 * passed on or let lapse, how long it took to accept, how many it delivered
 * and on time against the promise, failed attempts and upheld complaints.
 * Worst acceptance first, so the outlet that needs a call is on top.
 */
export async function outletPerformance(days = 30) {
  const since = daysAgo(days);
  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      name: string;
      offers: N;
      accepted: N;
      passed: N;
      delivered: N;
      on_time: N;
      failed: N;
      median_accept_min: N;
      median_deliver_hours: N;
      complaints: N;
    }>
  >`
    SELECT o.id, o.name,
      COUNT(d.id) AS offers,
      COUNT(d.id) FILTER (WHERE d."acceptedAt" IS NOT NULL) AS accepted,
      COUNT(d.id) FILTER (WHERE d.status = 'REJECTED') AS passed,
      COUNT(d.id) FILTER (WHERE d.status = 'DELIVERED') AS delivered,
      COUNT(d.id) FILTER (WHERE d.status = 'DELIVERED'
        AND d."deliveredAt" <= d."createdAt" + (d."etaDaysMax" + 1) * INTERVAL '1 day') AS on_time,
      -- attempts counts each time it left the shop: the one that arrived, or is still out, didn't fail.
      SUM(GREATEST(d.attempts - CASE WHEN d.status IN ('OUT_FOR_DELIVERY', 'SHIPPED', 'DELIVERED') THEN 1 ELSE 0 END, 0)) AS failed,
      PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM d."acceptedAt" - d."createdAt") / 60)
        FILTER (WHERE d."acceptedAt" IS NOT NULL) AS median_accept_min,
      PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM d."deliveredAt" - d."createdAt") / 3600)
        FILTER (WHERE d.status = 'DELIVERED') AS median_deliver_hours,
      (SELECT COUNT(*) FROM "ReturnRequest" r JOIN "Delivery" rd ON rd.id = r."deliveryId"
        WHERE rd."outletId" = o.id AND r."outletAtFault" = true AND r."createdAt" >= ${since}) AS complaints
    FROM "Outlet" o
    JOIN "Delivery" d ON d."outletId" = o.id AND d.mode <> 'PICKUP' AND d."createdAt" >= ${since}
    GROUP BY o.id, o.name
  `;
  return rows
    .map((r) => {
      const offers = n(r.offers);
      const accepted = n(r.accepted);
      const delivered = n(r.delivered);
      return {
        id: r.id,
        name: r.name,
        offers,
        acceptRate: offers ? Math.round((accepted / offers) * 100) : null,
        passed: n(r.passed),
        medianAcceptMinutes: r.median_accept_min === null ? null : Math.round(n(r.median_accept_min)),
        delivered,
        medianDeliverHours: r.median_deliver_hours === null ? null : n(r.median_deliver_hours),
        onTimeRate: delivered ? Math.round((n(r.on_time) / delivered) * 100) : null,
        failed: n(r.failed),
        complaints: n(r.complaints),
      };
    })
    .sort((a, b) => (a.acceptRate ?? 101) - (b.acceptRate ?? 101));
}

/**
 * Stock against what sells, per line: units sold in the last 14 days and how
 * many days the shelf lasts at that pace. `outletId` narrows to one outlet.
 * Returns the lines that run out first (selling, under `withinDays` of
 * cover) and the ones selling nothing in `slowDays` with stock sitting.
 */
export async function stockCover(outletId: string | null, withinDays = 7, slowDays = 30) {
  const rows = await prisma.$queryRaw<
    Array<{ id: string; outlet: string; outlet_id: string; product: string; size: string; available: N; sold14: N; sold_slow: N }>
  >`
    SELECT i.id, o.name AS outlet, o.id AS outlet_id, p.name AS product, v.name AS size, i.available,
      COALESCE(SUM(oi.quantity) FILTER (WHERE ord."createdAt" >= NOW() - INTERVAL '14 days'), 0) AS sold14,
      COALESCE(SUM(oi.quantity) FILTER (WHERE ord."createdAt" >= NOW() - ${slowDays} * INTERVAL '1 day'), 0) AS sold_slow
    FROM "Inventory" i
    JOIN "Outlet" o ON o.id = i."outletId"
    JOIN "ProductVariant" v ON v.id = i."variantId"
    JOIN "Product" p ON p.id = v."productId"
    LEFT JOIN "OrderItem" oi ON oi."variantId" = i."variantId" AND oi."outletId" = i."outletId" AND oi."cancelledAt" IS NULL
    LEFT JOIN "Order" ord ON ord.id = oi."orderId" AND ord.status NOT IN ('PENDING', 'CANCELLED', 'REFUNDED')
    WHERE i."listingStatus" = 'APPROVED' AND p.status = 'PUBLISHED'
      AND (${outletId}::text IS NULL OR i."outletId" = ${outletId}::text)
    GROUP BY i.id, o.name, o.id, p.name, v.name, i.available
  `;
  const lines = rows.map((r) => {
    const perDay = n(r.sold14) / 14;
    return {
      id: r.id,
      outlet: r.outlet,
      outletId: r.outlet_id,
      label: `${r.product} — ${r.size}`,
      available: n(r.available),
      sold14: n(r.sold14),
      soldSlow: n(r.sold_slow),
      daysOfCover: perDay > 0 ? Math.floor(n(r.available) / perDay) : null,
    };
  });
  return {
    runningOut: lines
      .filter((l) => l.daysOfCover !== null && l.daysOfCover < withinDays)
      .sort((a, b) => a.daysOfCover! - b.daysOfCover! || b.sold14 - a.sold14)
      .slice(0, 15),
    slow: lines
      .filter((l) => l.soldSlow === 0 && l.available > 0)
      .sort((a, b) => b.available - a.available)
      .slice(0, 15),
  };
}

/**
 * Where the margin comes from and what discounts cost, last `days` (by the
 * day the order was placed; commission is booked on delivery): commission
 * per outlet and per category, and who paid for coupons — shops (their own
 * codes) or Peace Nursery.
 */
export async function moneyMix(days = 30) {
  const since = daysAgo(days);
  const [byOutlet, byCategory, coupons] = await Promise.all([
    prisma.$queryRaw<Array<{ name: string; commission: N; sales: N }>>`
      SELECT o.name, SUM(oi.commission) AS commission, SUM(oi.total) AS sales
      FROM "OrderItem" oi JOIN "Order" ord ON ord.id = oi."orderId" JOIN "Outlet" o ON o.id = oi."outletId"
      WHERE oi.commission IS NOT NULL AND ord."createdAt" >= ${since}
      GROUP BY o.name ORDER BY commission DESC LIMIT 12`,
    prisma.$queryRaw<Array<{ name: string; commission: N }>>`
      SELECT COALESCE(parent.name, c.name) AS name, SUM(oi.commission) AS commission
      FROM "OrderItem" oi
      JOIN "Order" ord ON ord.id = oi."orderId"
      JOIN "ProductVariant" v ON v.id = oi."variantId"
      JOIN "ProductCategory" pc ON pc."productId" = v."productId"
      JOIN "Category" c ON c.id = pc."categoryId" AND c."ownerOutletId" IS NULL
      LEFT JOIN "Category" parent ON parent.id = c."parentId"
      WHERE oi.commission IS NOT NULL AND ord."createdAt" >= ${since}
      GROUP BY COALESCE(parent.name, c.name) ORDER BY commission DESC LIMIT 12`,
    prisma.$queryRaw<[{ shop: N; total: N; points: N }]>`
      SELECT
        (SELECT COALESCE(SUM(oi."outletDiscount"), 0) FROM "OrderItem" oi JOIN "Order" o2 ON o2.id = oi."orderId"
          WHERE o2."createdAt" >= ${since} AND o2.status NOT IN ('PENDING', 'CANCELLED', 'REFUNDED')) AS shop,
        COALESCE(SUM(ord."couponDiscount"), 0) AS total,
        COALESCE(SUM(ord."pointsDiscount"), 0) AS points
      FROM "Order" ord
      WHERE ord."createdAt" >= ${since} AND ord.status NOT IN ('PENDING', 'CANCELLED', 'REFUNDED')`,
  ]);
  const c = coupons[0];
  return {
    byOutlet: byOutlet.map((r) => ({ name: r.name, commission: n(r.commission), sales: n(r.sales) })),
    byCategory: byCategory.map((r) => ({ name: r.name, commission: n(r.commission) })),
    shopCoupons: n(c?.shop),
    platformCoupons: Math.max(0, n(c?.total) - n(c?.shop)),
    points: n(c?.points),
  };
}

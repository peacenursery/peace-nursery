import "server-only";
import { prisma } from "@/lib/prisma";
import { daysAgo } from "@/lib/outlet-products";
import { DELIVERY_STATUSES as D } from "@/lib/constants";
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
  const [ordersToday, offered, onHold, toDispatch, deliveredToday, cancelledToday, complaints, refunds] =
    await Promise.all([
      prisma.order.count({ where: { createdAt: { gte: today } } }),
      prisma.delivery.count({ where: { status: D.OFFERED } }),
      prisma.delivery.count({ where: { status: D.ON_HOLD } }),
      prisma.delivery.count({ where: { status: { in: [D.ACCEPTED, D.PREPARING, D.READY] } } }),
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

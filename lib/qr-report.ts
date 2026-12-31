import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { perDay } from "@/components/shared/charts";
import { reportRange } from "@/lib/finance-report";
import { prisma } from "@/lib/prisma";
import { safeQueryString } from "@/lib/validation";

/**
 * What the QRs in shops led to: scanned, added, bought. Scans and adds are
 * counted as they happen (QrEvent). What was bought is read from the bill or
 * order a shop cart became, so it always agrees with Counter sales and Orders.
 */

const MAX_DAYS = 366;

export type QrFilter = { from?: string; to?: string; outletId?: string; productId?: string; asShop?: boolean };
export type QrPurchase = {
  at: Date;
  visitor: string;
  outlet: { id: string; name: string; slug: string };
  how: "Counter" | "Online";
  /** CS-12 or the order number. */
  number: string;
  /** The order (Online), for a link. */
  orderId: string | null;
  deliveryId: string | null;
  customer: string | null;
  contact: string | null;
  items: Array<{ variantId: string; name: string; quantity: number; total: number }>;
  total: number;
};
export type QrRow = { variantId: string; product: string; size: string; productId: string; outlet: { id: string; name: string }; scans: number; adds: number; units: number; revenue: number };

/** The report's filters from a URL, admin and shop alike. A shop's page sets its own outlet over this. */
export function qrFilter(search: Record<string, string | string[] | undefined>): QrFilter {
  const text = (v: unknown) => safeQueryString(typeof v === "string" ? v : undefined) || undefined;
  return { from: text(search.from), to: text(search.to), outletId: text(search.outlet), productId: text(search.product) };
}

/**
 * `asShop` leaves out the number of someone who paid online: they gave it to
 * Peace Nursery, not the shop. At the counter they gave it to the shop.
 * shortcut: reads every purchase in the range; fine to tens of thousands, then total them in SQL.
 */
export async function qrReport(filter: QrFilter) {
  const asked = reportRange(filter.from, filter.to);
  const days = Math.min(MAX_DAYS, Math.max(1, Math.round((asked.end.getTime() - asked.start.getTime()) / 86_400_000)));
  const start = new Date(asked.end.getTime() - days * 86_400_000);
  const range = { from: new Date(start.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10), to: asked.to, start, end: asked.end };
  const { outletId, productId } = filter;
  const within = { gte: start, lt: asked.end };

  const where = Prisma.sql`e."createdAt" >= ${start} AND e."createdAt" < ${asked.end}
    ${outletId ? Prisma.sql`AND e."outletId" = ${outletId}` : Prisma.empty}
    ${productId ? Prisma.sql`AND v."productId" = ${productId}` : Prisma.empty}`;
  const from = Prisma.sql`FROM "QrEvent" e JOIN "ProductVariant" v ON v.id = e."variantId" WHERE ${where}`;
  const [people, perSize, perDate, carts] = await Promise.all([
    prisma.$queryRaw<Array<{ kind: string; events: number; visitors: number }>>`
      SELECT e.kind, count(*)::int AS events, count(DISTINCT e.visitor)::int AS visitors ${from} GROUP BY e.kind`,
    prisma.$queryRaw<Array<{ outletId: string; variantId: string; scans: number; adds: number }>>`
      SELECT e."outletId", e."variantId", count(*) FILTER (WHERE e.kind = 'SCAN')::int AS scans, count(*) FILTER (WHERE e.kind = 'ADD')::int AS adds
      ${from} GROUP BY e."outletId", e."variantId"`,
    prisma.$queryRaw<Array<{ day: string; scans: number }>>`
      SELECT to_char(e."createdAt" + interval '330 minutes', 'YYYY-MM-DD') AS day, count(*)::int AS scans ${from} AND e.kind = 'SCAN' GROUP BY 1`,
    prisma.shopCart.findMany({
      where: {
        outletId,
        OR: [
          { sale: { voidedAt: null, createdAt: within, ...(productId && { items: { some: { variant: { productId } } } }) } },
          // Paid, and not given back.
          { order: { status: { notIn: ["PENDING", "CANCELLED", "REFUNDED"] }, createdAt: within, ...(productId && { items: { some: { variant: { productId } } } }) } },
        ],
      },
      select: {
        visitor: true,
        outlet: { select: { id: true, name: true, slug: true } },
        sale: {
          select: {
            number: true, createdAt: true, customerName: true, customerPhone: true,
            items: { where: { variant: { productId } }, select: { variantId: true, name: true, quantity: true, unitPrice: true } },
          },
        },
        order: {
          select: {
            id: true, orderNumber: true, createdAt: true,
            user: { select: { name: true, phone: true } },
            deliveries: { select: { id: true }, take: 1 },
            items: { where: { cancelledAt: null, variant: { productId } }, select: { variantId: true, name: true, quantity: true, total: true } },
          },
        },
      },
    }),
  ]);

  const purchases: QrPurchase[] = carts
    .map(({ visitor, outlet, sale, order }) => {
      const items = sale
        ? sale.items.map((i) => ({ variantId: i.variantId, name: i.name, quantity: i.quantity, total: Number(i.unitPrice) * i.quantity }))
        : order!.items.map((i) => ({ variantId: i.variantId, name: i.name, quantity: i.quantity, total: Number(i.total) }));
      return {
        visitor,
        outlet,
        items,
        total: items.reduce((n, i) => n + i.total, 0),
        ...(sale
          ? { at: sale.createdAt, how: "Counter" as const, number: `CS-${sale.number}`, orderId: null, deliveryId: null, customer: sale.customerName, contact: sale.customerPhone }
          : { at: order!.createdAt, how: "Online" as const, number: order!.orderNumber, orderId: order!.id, deliveryId: order!.deliveries[0]?.id ?? null, customer: order!.user.name, contact: filter.asShop ? null : order!.user.phone }),
      };
    })
    .filter((p) => p.items.length > 0)
    .sort((a, b) => b.at.getTime() - a.at.getTime());

  // One row per size per shop, whether it was only scanned, only bought (the cashier added it) or both.
  const tally = new Map<string, { outletId: string; variantId: string; scans: number; adds: number; units: number; revenue: number }>();
  const at = (outlet: string, variantId: string) => {
    const key = `${outlet}:${variantId}`;
    if (!tally.has(key)) tally.set(key, { outletId: outlet, variantId, scans: 0, adds: 0, units: 0, revenue: 0 });
    return tally.get(key)!;
  };
  for (const e of perSize) Object.assign(at(e.outletId, e.variantId), { scans: e.scans, adds: e.adds });
  for (const p of purchases)
    for (const i of p.items) {
      const t = at(p.outlet.id, i.variantId);
      t.units += i.quantity;
      t.revenue += i.total;
    }
  const tallied = [...tally.values()];
  const [variants, outlets] = await Promise.all([
    prisma.productVariant.findMany({ where: { id: { in: tallied.map((t) => t.variantId) } }, select: { id: true, name: true, product: { select: { id: true, name: true } } } }),
    prisma.outlet.findMany({ where: { id: { in: tallied.map((t) => t.outletId) } }, select: { id: true, name: true } }),
  ]);
  const rows: QrRow[] = tallied
    .flatMap((t) => {
      const v = variants.find((x) => x.id === t.variantId);
      const outlet = outlets.find((x) => x.id === t.outletId);
      return v && outlet ? [{ ...t, product: v.product.name, productId: v.product.id, size: v.name, outlet }] : [];
    })
    .sort((a, b) => b.revenue - a.revenue || b.scans - a.scans);

  const kind = (k: string) => people.find((p) => p.kind === k) ?? { events: 0, visitors: 0 };
  const sum = (list: QrPurchase[]) => list.reduce((n, p) => n + p.total, 0);
  const revenue = sum(purchases);
  const scansOn = new Map(perDate.map((d) => [d.day, d.scans]));
  const last = new Date(asked.end.getTime() - 1);
  return {
    range,
    /** The range was longer than a year, so its start was moved. */
    shortened: range.from !== asked.from && asked.start < start,
    scans: kind("SCAN").events,
    visitors: kind("SCAN").visitors,
    added: kind("ADD").visitors,
    buyers: new Set(purchases.map((p) => p.visitor)).size,
    units: rows.reduce((n, r) => n + r.units, 0),
    revenue,
    average: purchases.length ? revenue / purchases.length : 0,
    counter: { count: purchases.filter((p) => p.how === "Counter").length, revenue: sum(purchases.filter((p) => p.how === "Counter")) },
    online: { count: purchases.filter((p) => p.how === "Online").length, revenue: sum(purchases.filter((p) => p.how === "Online")) },
    scansPerDay: perDay([], days, last).map((d) => ({ ...d, value: scansOn.get(d.date) ?? 0 })),
    salesPerDay: perDay(purchases.map((p) => ({ at: p.at, value: p.total })), days, last),
    rows,
    purchases,
  };
}

/** Products a report can be narrowed to: anything sold in shops, there or by QR before. */
export async function qrReportProducts(outletId?: string) {
  return prisma.product.findMany({
    where: { variants: { some: { OR: [{ qrEvents: { some: { outletId } } }, { inventory: { some: { outletId } } }] } } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

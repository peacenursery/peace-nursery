import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { pageSlice, safeEnum } from "@/lib/validation";

/**
 * Who bought what, where it shipped from, and for how much — for one
 * product, category (with its subcategories), coupon code or outlet, over a
 * date range. Everything is summed in Postgres; only the page of orders
 * shown comes back as rows.
 *
 * Counting rules, in one place:
 * - An order counts from when it was placed: PENDING (never paid) is left
 *   out entirely, and the range is on Order.createdAt.
 * - CANCELLED and REFUNDED orders are listed, but kept out of orders,
 *   units, revenue and ticket size.
 * - A line dropped from a live order (cancelledAt set) and a free
 *   replacement line (replacesItemId set) are not sales.
 * - A line's revenue is its share of what the customer paid for goods —
 *   order total less delivery, split over the lines by their totals — the
 *   same split as linesValuePaise in lib/refunds.ts: a shop's own coupon
 *   comes off its lines, then promotions, Peace Nursery's coupon and points
 *   come off every line proportionally. The shop coupon there is what the
 *   customer got (shopCouponDiscount), which a reassign doesn't reset; the
 *   "shop" total is what shops fund (outletDiscount).
 * - The outlet is the one fulfilling the line (OrderItem.outletId, kept in
 *   step with its delivery); null while the order is on hold.
 * - With `outletId` set, only that outlet's lines exist, and an order's
 *   "total" is that outlet's share of it, so nothing about other outlets'
 *   lines is visible.
 */

export type SalesScope = { productId: string } | { categoryId: string } | { couponCode: string } | { outletId: string };

const DAY = 86_400_000;
export const SALES_RANGES = [
  { value: "30d", label: "30 days", days: 30 },
  { value: "90d", label: "90 days", days: 90 },
  { value: "12m", label: "12 months", days: 365 },
  { value: "all", label: "All time", days: null },
] as const;
export type SalesRangeKey = (typeof SALES_RANGES)[number]["value"];

/** ?range= → the preset and its first instant (IST midnight, so it lines up with the chart's days). */
export function salesRange(param: unknown) {
  const key = safeEnum<SalesRangeKey>(param, SALES_RANGES.map((r) => r.value), "90d");
  const days = SALES_RANGES.find((r) => r.value === key)!.days;
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const start = days ? new Date(Date.parse(`${today}T00:00:00+05:30`) - (days - 1) * DAY) : new Date(0);
  return { key, days, start };
}

function scopeSql(scope: SalesScope) {
  if ("productId" in scope) {
    return Prisma.sql`oi."variantId" IN (SELECT id FROM "ProductVariant" WHERE "productId" = ${scope.productId})`;
  }
  if ("categoryId" in scope) {
    return Prisma.sql`oi."variantId" IN (
      SELECT pv.id FROM "ProductVariant" pv JOIN "ProductCategory" pc ON pc."productId" = pv."productId"
      WHERE pc."categoryId" IN (
        WITH RECURSIVE tree AS (
          SELECT id FROM "Category" WHERE id = ${scope.categoryId}
          UNION SELECT c.id FROM "Category" c JOIN tree ON c."parentId" = tree.id
        ) SELECT id FROM tree))`;
  }
  if ("couponCode" in scope) return Prisma.sql`UPPER(o."couponCode") = UPPER(${scope.couponCode})`;
  return Prisma.sql`oi."outletId" = ${scope.outletId}`;
}

/** The matching lines, each with its paid value and its order's ticket, in paise.
 *
 * ponytail: OrderItem has no orderId index and Order no createdAt index, and
 * each of the five queries below re-runs this CTE, so every view is a few
 * sequential scans; fine at today's size. Add @@index([orderId]) on OrderItem
 * and @@index([createdAt]) on Order when a view gets slow.
 */
function linesCte(scope: SalesScope, start: Date, outletId: string | null) {
  const gone = Prisma.sql`o.status IN ('CANCELLED', 'REFUNDED')`;
  return Prisma.sql`
    WITH l AS (
      SELECT oi.id, oi."orderId", oi."outletId", oi."variantId", oi.quantity, oi.total, oi."outletDiscount", oi."shopCouponDiscount",
             o."orderNumber", o."userId", o.status, o."createdAt", o.total AS "orderTotal", o."deliveryFee", o."couponDiscount",
             NOT (${gone}) AS live
      FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
      WHERE o.status <> 'PENDING'
        AND o."createdAt" >= (${start.toISOString()}::timestamptz AT TIME ZONE 'UTC')
        AND oi."replacesItemId" IS NULL
        AND (oi."cancelledAt" IS NULL OR ${gone})
        AND ${scopeSql(scope)}
        AND (${outletId}::text IS NULL OR oi."outletId" = ${outletId}::text)
    ),
    s AS (
      SELECT oi."orderId", SUM(oi.total - oi."shopCouponDiscount") AS lines,
             SUM(oi.total - oi."shopCouponDiscount") FILTER (WHERE oi."outletId" = ${outletId}::text AND (oi."cancelledAt" IS NULL OR ${gone})) AS own
      FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
      WHERE oi."orderId" IN (SELECT "orderId" FROM l)
      GROUP BY oi."orderId"
    ),
    v AS (
      SELECT l.*,
        (CASE WHEN s.lines > 0 AND l."orderTotal" > l."deliveryFee"
              THEN ROUND((l.total - l."shopCouponDiscount") / s.lines * (l."orderTotal" - l."deliveryFee") * 100) ELSE 0 END)::bigint AS paid,
        (CASE WHEN ${outletId}::text IS NULL THEN ROUND(l."orderTotal" * 100)
              WHEN s.lines > 0 AND l."orderTotal" > l."deliveryFee"
              THEN ROUND(COALESCE(s.own, 0) / s.lines * (l."orderTotal" - l."deliveryFee") * 100) ELSE 0 END)::bigint AS ticket
      FROM l JOIN s ON s."orderId" = l."orderId"
    )`;
}

type Num = number | bigint | null;
const n = (x: Num) => Number(x ?? 0);

export async function salesInsights(input: {
  scope: SalesScope;
  /** Only this outlet's lines (mandatory on the outlet portal). */
  outletId?: string | null;
  range?: unknown;
  /** ?salesPage= of the orders list. */
  page?: unknown;
}) {
  const range = salesRange(input.range);
  const outletId = input.outletId ?? ("outletId" in input.scope ? input.scope.outletId : null);
  const v = linesCte(input.scope, range.start, outletId);
  const byVariant = "productId" in input.scope;
  const page = pageSlice(input.page, 20);

  const [[summary], outlets, items, trend, orders] = await Promise.all([
    prisma.$queryRaw<
      [{ orders: Num; cancelled: Num; units: Num; paid: Num; tickets: Num; coupon: Num; shop: Num; listed: Num; first: Date | null }]
    >`${v}
      SELECT COUNT(DISTINCT "orderId") FILTER (WHERE live)::int AS orders,
             COUNT(DISTINCT "orderId") FILTER (WHERE NOT live)::int AS cancelled,
             COUNT(DISTINCT "orderId")::int AS listed,
             COALESCE(SUM(quantity) FILTER (WHERE live), 0)::int AS units,
             COALESCE(SUM(paid) FILTER (WHERE live), 0)::bigint AS paid,
             COALESCE(SUM("outletDiscount" * 100) FILTER (WHERE live), 0)::bigint AS shop,
             (SELECT COALESCE(SUM(ticket), 0)::bigint FROM (SELECT DISTINCT ON ("orderId") ticket FROM v WHERE live) t) AS tickets,
             (SELECT COALESCE(SUM(c), 0)::bigint FROM (SELECT DISTINCT ON ("orderId") ROUND("couponDiscount" * 100) AS c FROM v WHERE live) t) AS coupon,
             MIN("createdAt") AS first
      FROM v`,
    prisma.$queryRaw<Array<{ id: string | null; name: string | null; type: string | null; orders: Num; units: Num; paid: Num }>>`${v}
      SELECT v."outletId" AS id, ot.name, ot.type, COUNT(DISTINCT v."orderId")::int AS orders,
             SUM(v.quantity)::int AS units, SUM(v.paid)::bigint AS paid
      FROM v LEFT JOIN "Outlet" ot ON ot.id = v."outletId"
      WHERE v.live GROUP BY v."outletId", ot.name, ot.type
      ORDER BY paid DESC, units DESC LIMIT 20`,
    byVariant
      ? prisma.$queryRaw<Array<{ id: string; label: string; orders: Num; units: Num; paid: Num }>>`${v}
          SELECT pv.id, pv.name AS label, COUNT(DISTINCT v."orderId")::int AS orders,
                 SUM(v.quantity)::int AS units, SUM(v.paid)::bigint AS paid
          FROM v JOIN "ProductVariant" pv ON pv.id = v."variantId"
          WHERE v.live GROUP BY pv.id, pv.name ORDER BY units DESC, paid DESC LIMIT 8`
      : prisma.$queryRaw<Array<{ id: string; label: string; orders: Num; units: Num; paid: Num }>>`${v}
          SELECT p.id, p.name AS label, COUNT(DISTINCT v."orderId")::int AS orders,
                 SUM(v.quantity)::int AS units, SUM(v.paid)::bigint AS paid
          FROM v JOIN "ProductVariant" pv ON pv.id = v."variantId" JOIN "Product" p ON p.id = pv."productId"
          WHERE v.live GROUP BY p.id, p.name ORDER BY units DESC, paid DESC LIMIT 8`,
    prisma.$queryRaw<Array<{ day: string; units: Num; paid: Num }>>`${v}
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
             SUM(quantity)::int AS units, SUM(paid)::bigint AS paid
      FROM v WHERE live GROUP BY 1`,
    prisma.$queryRaw<
      Array<{ id: string; orderNumber: string; createdAt: Date; status: string; customer: string | null; outlets: Array<{ id: string | null; name: string | null }>; units: Num; paid: Num; ticket: Num }>
    >`${v}
      SELECT v."orderId" AS id, v."orderNumber", MIN(v."createdAt") AS "createdAt", MAX(v.status) AS status, MAX(u.name) AS customer,
             jsonb_agg(DISTINCT jsonb_build_object('id', v."outletId", 'name', ot.name)) AS outlets,
             SUM(v.quantity)::int AS units, SUM(v.paid)::bigint AS paid, MAX(v.ticket)::bigint AS ticket
      FROM v LEFT JOIN "Outlet" ot ON ot.id = v."outletId" LEFT JOIN "User" u ON u.id = v."userId"
      GROUP BY v."orderId", v."orderNumber"
      ORDER BY MIN(v."createdAt") DESC, v."orderId" DESC
      LIMIT ${page.take} OFFSET ${page.skip}`,
  ]);

  const orderCount = n(summary.orders);
  const units = n(summary.units);
  const paidPaise = n(summary.paid);
  const totalOutletPaise = outlets.reduce((s, o) => s + n(o.paid), 0);
  // "All time" charts from the first sale, between a month and two years of days.
  const chartDays =
    range.days ?? Math.min(730, Math.max(30, summary.first ? Math.ceil((Date.now() - new Date(summary.first).getTime()) / DAY) + 1 : 30));

  return {
    range: range.key,
    restricted: outletId !== null,
    chartDays,
    summary: {
      orders: orderCount,
      units,
      paidPaise,
      avgTicketPaise: orderCount ? Math.round(n(summary.tickets) / orderCount) : 0,
      avgUnits: orderCount ? units / orderCount : 0,
      cancelled: n(summary.cancelled),
      // A shop coupon's cost sits on its lines; a Peace Nursery coupon on the order.
      discountPaise: outletId ? n(summary.shop) : n(summary.coupon),
    },
    byOutlet: outlets.map((o) => ({
      id: o.id,
      name: o.name ?? "Not yet assigned",
      type: o.type,
      orders: n(o.orders),
      units: n(o.units),
      paidPaise: n(o.paid),
      share: totalOutletPaise > 0 ? n(o.paid) / totalOutletPaise : 0,
    })),
    items: {
      kind: byVariant ? ("variant" as const) : ("product" as const),
      rows: items.map((i) => ({ id: i.id, label: i.label, orders: n(i.orders), units: n(i.units), paidPaise: n(i.paid) })),
    },
    /** IST days with sales; perDay fills the gaps. */
    trend: trend.map((t) => ({ at: new Date(`${t.day}T12:00:00+05:30`), units: n(t.units), paidPaise: n(t.paid) })),
    orders: {
      page: page.page,
      pages: page.pages(n(summary.listed)),
      total: n(summary.listed),
      rows: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        createdAt: o.createdAt,
        status: o.status,
        customer: o.customer,
        outlets: (typeof o.outlets === "string" ? (JSON.parse(o.outlets) as typeof o.outlets) : o.outlets).map((x) => ({ id: x.id, name: x.name ?? "Not yet assigned" })),
        units: n(o.units),
        paidPaise: n(o.paid),
        orderTotalPaise: n(o.ticket),
      })),
    },
  };
}

export type SalesInsights = Awaited<ReturnType<typeof salesInsights>>;

import "server-only";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { istDay, istDayStart } from "@/lib/datetime";
import { METHOD_LABELS } from "@/lib/rider-run";

/** An order that went ahead: not waiting for payment, not cancelled. `o` is the "Order". */
const LIVE = Prisma.sql`o.status NOT IN ('PENDING', 'CANCELLED')`;

/** How orders placed between two moments were paid: per method, most orders first. */
export async function paymentMix(since: Date, until: Date) {
  const rows = await prisma.$queryRaw<Array<{ method: string | null; orders: number; value: number }>>`
    SELECT p.method, COUNT(DISTINCT o.id)::int AS orders, SUM(p.amount)::float8 AS value
    FROM "Payment" p JOIN "Order" o ON o.id = p."orderId"
    WHERE o."createdAt" >= ${since} AND o."createdAt" < ${until} AND ${LIVE}
      AND (p.status IN ('CAPTURED', 'REFUNDED') OR p.method = 'COD')
    GROUP BY p.method`;
  // Credit, debit and prepaid are all "Card".
  const out = new Map<string, { label: string; orders: number; value: number }>();
  for (const r of rows) {
    const label = r.method === "COD" ? "Cash on delivery" : (METHOD_LABELS[r.method ?? ""] ?? "Other online");
    const row = out.get(label) ?? { label, orders: 0, value: 0 };
    out.set(label, { label, orders: row.orders + r.orders, value: row.value + r.value });
  }
  return [...out.values()].sort((a, b) => b.orders - a.orders || b.value - a.value);
}

/** Money paid back, by the day it was sent, and how many refunds didn't go through. */
export async function refundsBetween(since: Date, until: Date) {
  const createdAt = { gte: since, lt: until };
  const [paid, failed] = await Promise.all([
    prisma.refund.findMany({ where: { status: "PROCESSED", createdAt }, select: { createdAt: true, amount: true } }),
    prisma.refund.count({ where: { status: "FAILED", createdAt } }),
  ]);
  return { paid: paid.map((r) => ({ at: r.createdAt, value: Number(r.amount) })), failed };
}

/**
 * Orders placed per India day, split into each customer's first order and
 * the rest, and how many people ordered (`back`: had ordered before).
 */
export async function newAndReturning(since: Date, until: Date) {
  const rows = await prisma.$queryRaw<Array<{ day: string | null; orders: number; first: number; people: number; back: number }>>`
    WITH placed AS (
      SELECT o."userId", to_char(o."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
        NOT EXISTS (
          SELECT 1 FROM "Order" e WHERE e."userId" = o."userId" AND e.status NOT IN ('PENDING', 'CANCELLED')
            AND (e."createdAt", e.id) < (o."createdAt", o.id)
        ) AS is_first
      FROM "Order" o WHERE o."createdAt" >= ${since} AND o."createdAt" < ${until} AND ${LIVE}
    )
    SELECT day, COUNT(*)::int AS orders, COUNT(*) FILTER (WHERE is_first)::int AS first,
      COUNT(DISTINCT "userId")::int AS people, COUNT(DISTINCT "userId") FILTER (WHERE NOT is_first)::int AS back
    FROM placed GROUP BY GROUPING SETS ((day), ())`;
  // The () grouping is the row with no day: the whole range.
  const all = rows.find((r) => r.day === null);
  const days = rows.filter((r) => r.day !== null).map((r) => ({ at: new Date(`${r.day}T12:00:00+05:30`), orders: r.orders, first: r.first }));
  return { days, people: all?.people ?? 0, back: all?.back ?? 0 };
}

/** Whole weeks, so every weekday is counted the same number of times. */
export const BUSY_WEEKS = 12;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** When orders and counter bills come in, by India hour and weekday. One shop's, or everyone's. */
export async function busyTimes(outletId: string | null) {
  const since = istDayStart(Date.now(), BUSY_WEEKS * 7 - 1);
  const rows = await prisma.$queryRaw<Array<{ dow: number; hour: number; n: number }>>`
    SELECT EXTRACT(ISODOW FROM at)::int AS dow, EXTRACT(HOUR FROM at)::int AS hour, COUNT(*)::int AS n
    FROM (
      SELECT o."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata' AS at FROM "Order" o
      WHERE o."createdAt" >= ${since} AND ${LIVE}
        AND (${outletId}::text IS NULL OR EXISTS (SELECT 1 FROM "Delivery" d WHERE d."orderId" = o.id AND d."outletId" = ${outletId}::text))
      UNION ALL
      SELECT c."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata' FROM "CounterSale" c
      WHERE c."createdAt" >= ${since} AND c."voidedAt" IS NULL AND (${outletId}::text IS NULL OR c."outletId" = ${outletId}::text)
    ) t GROUP BY 1, 2`;
  const add = (keep: (r: (typeof rows)[number]) => boolean) => rows.filter(keep).reduce((s, r) => s + r.n, 0);
  return {
    total: add(() => true),
    hours: Array.from({ length: 24 }, (_, h) => ({ date: String(h), value: add((r) => r.hour === h) })),
    weekdays: WEEKDAYS.map((name, i) => ({ date: name, value: add((r) => r.dow === i + 1) })),
  };
}

/** What one customer spent in each of the last `months` India months, oldest first: same orders as their "Spent" total. */
export async function monthlySpend(userId: string, months = 12) {
  const [y, m] = istDay().split("-").map(Number);
  const keys = Array.from({ length: months }, (_, i) => new Date(Date.UTC(y, m - months + i, 1)).toISOString().slice(0, 7));
  const rows = await prisma.$queryRaw<Array<{ month: string; value: number }>>`
    SELECT to_char(o."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month, SUM(o.total)::float8 AS value
    FROM "Order" o WHERE o."userId" = ${userId} AND ${LIVE} AND o."createdAt" >= ${new Date(`${keys[0]}-01T00:00:00+05:30`)}
    GROUP BY 1`;
  return keys.map((key) => ({ date: key, value: rows.find((r) => r.month === key)?.value ?? 0 }));
}

/** A delivery person's last 7 days: what they delivered, and how often the first try worked. */
export async function riderWeek(riderId: string) {
  const since = istDayStart(Date.now(), 6);
  const [done, failed] = await Promise.all([
    prisma.delivery.findMany({ where: { riderId, status: "DELIVERED", deliveredAt: { gte: since } }, select: { deliveredAt: true, attempts: true } }),
    prisma.delivery.count({ where: { riderId, status: "DELIVERY_FAILED", updatedAt: { gte: since } } }),
  ]);
  // attempts counts each time it left the shop.
  const firstTry = done.filter((d) => d.attempts <= 1).length;
  const tried = done.length + failed;
  return { days: done.map((d) => ({ at: d.deliveredAt })), delivered: done.length, failed, firstTryRate: tried ? Math.round((firstTry / tried) * 100) : null };
}

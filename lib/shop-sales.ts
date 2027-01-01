import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * What one shop sold since a date: orders delivered, orders paid online and
 * collected, and counter sales. Every shop screen that shows "sold" adds up
 * these rows, so two screens never disagree.
 */
export async function shopSales(outletId: string, since: Date) {
  const [lines, counter] = await Promise.all([
    prisma.orderItem.findMany({
      where: { outletId, cancelledAt: null, delivery: { status: "DELIVERED", deliveredAt: { gte: since } } },
      select: { total: true, deliveryId: true, delivery: { select: { mode: true, deliveredAt: true } } },
    }),
    prisma.counterSale.findMany({ where: { outletId, voidedAt: null, createdAt: { gte: since } }, select: { total: true, createdAt: true } }),
  ]);
  const online = lines.map((l) => ({ at: l.delivery!.deliveredAt, value: Number(l.total), deliveryId: l.deliveryId, pickup: l.delivery!.mode === "PICKUP" }));
  return { online, counter: counter.map((c) => ({ at: c.createdAt as Date | null, value: Number(c.total) })) };
}

export const sumOf = (rows: Array<{ value: number }>) => rows.reduce((n, r) => n + r.value, 0);

/** The same rows added up for every shop at once: admin Home, Money and Reports. Best seller first. */
export async function soldByShop(since: Date, until?: Date) {
  const at = { gte: since, lt: until };
  const [shops, lines, counter] = await Promise.all([
    prisma.outlet.findMany({ where: { status: { not: "APPLIED" } }, select: { id: true, name: true, type: true } }),
    prisma.orderItem.groupBy({
      by: ["outletId"],
      where: { outletId: { not: null }, cancelledAt: null, delivery: { status: "DELIVERED", deliveredAt: at } },
      _sum: { total: true },
    }),
    prisma.counterSale.groupBy({ by: ["outletId"], where: { voidedAt: null, createdAt: at }, _sum: { total: true }, _count: true }),
  ]);
  return shops
    .map((s) => {
      const till = counter.find((x) => x.outletId === s.id);
      const online = Number(lines.find((x) => x.outletId === s.id)?._sum.total ?? 0);
      const inShop = Number(till?._sum.total ?? 0);
      return { ...s, own: s.type === "OWN", online, counter: inShop, bills: till?._count ?? 0, value: online + inShop };
    })
    .sort((a, b) => b.value - a.value);
}

import "server-only";
import { prisma } from "@/lib/prisma";

const product = { select: { id: true, name: true, media: { where: { isPrimary: true }, take: 1, select: { url: true } } } } as const;

/**
 * Everything sold between two moments, as Reports needs it: each delivered
 * online order and each counter bill with when and how much, and the
 * products in them. The same rows as lib/shop-sales.ts, across all shops.
 */
export async function salesBetween(since: Date, until: Date) {
  const at = { gte: since, lt: until };
  const [lines, bills, views] = await Promise.all([
    prisma.orderItem.findMany({
      where: { cancelledAt: null, outletId: { not: null }, delivery: { status: "DELIVERED", deliveredAt: at } },
      select: { total: true, quantity: true, deliveryId: true, delivery: { select: { deliveredAt: true } }, variant: { select: { product } } },
    }),
    prisma.counterSale.findMany({
      where: { voidedAt: null, createdAt: at },
      select: { id: true, total: true, createdAt: true, items: { select: { quantity: true, unitPrice: true, variant: { select: { product } } } } },
    }),
    prisma.$queryRaw<Array<{ day: string; n: number }>>`
      SELECT to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, COUNT(*)::int AS n
      FROM "AnalyticsEvent" WHERE name = 'VIEW_ITEM' AND "createdAt" >= ${since} AND "createdAt" < ${until}
      GROUP BY 1`,
  ]);
  const online = new Map<string, { at: Date; value: number }>();
  for (const l of lines) {
    const row = online.get(l.deliveryId!) ?? { at: l.delivery!.deliveredAt!, value: 0 };
    row.value += Number(l.total);
    online.set(l.deliveryId!, row);
  }
  const sold = [
    ...lines.map((l) => ({ at: l.delivery!.deliveredAt!, product: l.variant.product, units: l.quantity, value: Number(l.total) })),
    ...bills.flatMap((b) => b.items.map((i) => ({ at: b.createdAt, product: i.variant.product, units: i.quantity, value: i.quantity * Number(i.unitPrice) }))),
  ];
  return { online: [...online.values()], counter: bills.map((b) => ({ at: b.createdAt, value: Number(b.total) })), sold, views };
}

/** What sold, added up per product, most money first. */
export function topProducts(sold: Awaited<ReturnType<typeof salesBetween>>["sold"], take = 8) {
  const byProduct = new Map<string, { id: string; name: string; image: string | null; units: number; value: number }>();
  for (const s of sold) {
    const row = byProduct.get(s.product.id) ?? { id: s.product.id, name: s.product.name, image: s.product.media[0]?.url ?? null, units: 0, value: 0 };
    row.units += s.units;
    row.value += s.value;
    byProduct.set(s.product.id, row);
  }
  return [...byProduct.values()].sort((a, b) => b.value - a.value).slice(0, take);
}

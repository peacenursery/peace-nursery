import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

const product = {
  select: {
    id: true,
    name: true,
    media: { where: { isPrimary: true }, take: 1, select: { url: true } },
    // One category each, so sales by category add up to the total: the main one, else the first.
    categories: {
      where: { category: { ownerOutletId: null } },
      orderBy: [{ isPrimary: "desc" }, { id: "asc" }],
      take: 1,
      select: { category: { select: { id: true, name: true, parent: { select: { id: true, name: true } } } } },
    },
  },
} satisfies Prisma.ProductDefaultArgs;

/**
 * Everything sold between two moments, as Reports needs it: each delivered
 * online order and each counter bill with when and how much, and the
 * products in them. The same rows as lib/shop-sales.ts, across all shops, or
 * one shop's with `outletId` (product views aren't a shop's, so none then).
 */
export async function salesBetween(since: Date, until: Date, outletId?: string) {
  const at = { gte: since, lt: until };
  const [lines, bills, views] = await Promise.all([
    prisma.orderItem.findMany({
      where: { cancelledAt: null, outletId: outletId ?? { not: null }, delivery: { status: "DELIVERED", deliveredAt: at } },
      select: { total: true, quantity: true, deliveryId: true, delivery: { select: { deliveredAt: true } }, variant: { select: { product } } },
    }),
    prisma.counterSale.findMany({
      where: { voidedAt: null, createdAt: at, outletId },
      select: { id: true, total: true, createdAt: true, items: { select: { quantity: true, unitPrice: true, variant: { select: { product } } } } },
    }),
    outletId ? [] : prisma.$queryRaw<Array<{ day: string; n: number }>>`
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

/** The same rows added up per top-level category, most money first. */
export function salesByCategory(sold: Awaited<ReturnType<typeof salesBetween>>["sold"]) {
  const out = new Map<string, { id: string | null; name: string; units: number; value: number }>();
  for (const s of sold) {
    const own = s.product.categories[0]?.category;
    const top = own?.parent ?? own;
    const row = out.get(top?.id ?? "") ?? { id: top?.id ?? null, name: top?.name ?? "No category", units: 0, value: 0 };
    row.units += s.units;
    row.value += s.value;
    out.set(top?.id ?? "", row);
  }
  return [...out.values()].sort((a, b) => b.value - a.value);
}

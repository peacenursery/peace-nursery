import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

export type ProductChangeEntry = {
  productId: string;
  variantId?: string | null;
  field: "PRICE" | "COMPARE_PRICE" | "SHOP_PRICE" | "SELL_CHANNEL" | "COMMISSION" | "CHARGES" | "STATUS";
  from?: string | number | null;
  to?: string | number | null;
  changedBy?: string | null;
  source: "ADMIN" | "OUTLET" | "APPROVAL";
  note?: string | null;
};

const text = (v: string | number | null | undefined) => (v == null ? null : String(v));

/**
 * One row of a product's price and commission history. Unchanged values are
 * skipped, so callers can record every save without checking first. Never
 * throws: the history must not undo the change it describes.
 */
export async function recordProductChange(
  entry: ProductChangeEntry,
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<void> {
  if (text(entry.from) === text(entry.to)) return;
  try {
    await db.productChange.create({
      data: {
        productId: entry.productId,
        variantId: entry.variantId ?? null,
        field: entry.field,
        fromValue: text(entry.from),
        toValue: text(entry.to),
        changedBy: entry.changedBy ?? null,
        source: entry.source,
        note: entry.note ?? null,
      },
    });
  } catch (error) {
    console.error("[product-history] could not record", entry.productId, entry.field, error);
  }
}

/** A product's history, newest first, with who made each change. */
export async function productHistory(productId: string, take = 100) {
  const rows = await prisma.productChange.findMany({
    where: { productId },
    orderBy: { createdAt: "desc" },
    take,
  });
  const userIds = [...new Set(rows.map((r) => r.changedBy).filter((v): v is string => !!v))];
  const variantIds = [...new Set(rows.map((r) => r.variantId).filter((v): v is string => !!v))];
  const [users, variants] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true } }),
    prisma.productVariant.findMany({ where: { id: { in: variantIds } }, select: { id: true, name: true } }),
  ]);
  const who = new Map(users.map((u) => [u.id, u.name ?? u.email ?? "Someone"]));
  const size = new Map(variants.map((v) => [v.id, v.name]));
  return rows.map((r) => ({
    ...r,
    by: r.changedBy ? (who.get(r.changedBy) ?? "Someone") : "System",
    variantName: r.variantId ? (size.get(r.variantId) ?? null) : null,
  }));
}

"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { recordAudit as createAuditLog } from "@/lib/audit";
import { invalidateLocations, invalidateProducts } from "@/lib/cache/invalidate";
import { idSchema, moneySchema, pincodeSchema, slugSchema, stripNullBytes, textSchema } from "@/lib/validation";
import { guardInput } from "@/lib/validation/request-guard";
import { PRODUCT_KINDS } from "@/lib/constants";
import { UserError } from "@/lib/user-error";

/**
 * Markets: the cities platform products are priced in (PRD §4). A pincode in
 * no market pays the national price on the variant.
 */

const marketInputSchema = z
  .object({
    name: textSchema(80, "Name"),
    slug: slugSchema,
    pincodes: z
      .array(z.string())
      .max(5_000, "Too many pincodes")
      .transform((arr) =>
        Array.from(new Set(arr.map((p) => stripNullBytes(p).trim()).filter(Boolean)))
      )
      .pipe(z.array(pincodeSchema).min(1, "A market needs at least one pincode")),
    isActive: z.boolean(),
    /** Cash on delivery here. Left out = unchanged. */
    codEnabled: z.boolean().optional(),
  })
  .strip();

export type MarketInput = z.input<typeof marketInputSchema>;

export async function getMarkets() {
  await requirePermission("price", "read");
  return prisma.market.findMany({
    include: { _count: { select: { prices: true } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

export async function saveMarket(id: string | null, data: MarketInput) {
  await requirePermission("price", "update");
  const fields = guardInput(marketInputSchema, data ?? {});

  // A pincode in two markets would price by whichever sorts first — refuse
  // the overlap rather than let it be decided by accident.
  const clash = await prisma.market.findFirst({
    where: {
      pincodes: { hasSome: fields.pincodes },
      ...(id ? { id: { not: guardInput(idSchema, id) } } : {}),
    },
    select: { name: true, pincodes: true },
  });
  if (clash) {
    const shared = clash.pincodes.filter((p) => fields.pincodes.includes(p)).slice(0, 5);
    throw new UserError(`${shared.join(", ")} already belong to ${clash.name}`);
  }

  const market = id
    ? await prisma.market.update({ where: { id: guardInput(idSchema, id) }, data: fields })
    : await prisma.market.create({ data: fields });

  await createAuditLog({
    action: id ? "UPDATED" : "CREATED",
    resource: "market",
    resourceId: market.id,
    newData: {
      name: market.name,
      pincodes: market.pincodes.length,
      isActive: market.isActive,
      codEnabled: market.codEnabled,
    },
  });

  invalidateLocations();
  return market;
}

/** Every variant of a product with its price in force in each market. */
export async function getProductMarketPrices(productId: string) {
  await requirePermission("price", "read");
  const id = guardInput(idSchema, productId);
  const now = new Date();

  const [markets, variants] = await Promise.all([
    prisma.market.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
    prisma.productVariant.findMany({
      where: { productId: id },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        price: true,
        marketPrices: {
          where: {
            effectiveFrom: { lte: now },
            OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
          },
          orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
          select: { marketId: true, price: true },
        },
      },
    }),
  ]);

  return {
    markets,
    variants: variants.map((v) => {
      const byMarket: Record<string, number> = {};
      // Newest first, so the first row seen per market is the one in force.
      for (const row of v.marketPrices) {
        if (!(row.marketId in byMarket)) byMarket[row.marketId] = Number(row.price);
      }
      return { id: v.id, name: v.name, nationalPrice: Number(v.price), byMarket };
    }),
  };
}

const setPriceSchema = z
  .object({
    variantId: idSchema,
    marketId: idSchema,
    // null clears the city price, so the market falls back to national.
    price: moneySchema.nullable(),
  })
  .strip();

/**
 * Set a platform product's price in one market, from now on.
 *
 * Append-only (MarketPrice is the price history): a new row is inserted and
 * the one it replaces is closed at the same instant, so there is never a
 * moment with two prices in force or none. Placed orders keep their own
 * snapshot and are untouched.
 */
export async function setMarketPrice(variantId: string, marketId: string, price: number | null) {
  const session = await requirePermission("price", "update");
  const fields = guardInput(setPriceSchema, { variantId, marketId, price });

  const variant = await prisma.productVariant.findUnique({
    where: { id: fields.variantId },
    select: { product: { select: { kind: true, slug: true } } },
  });
  if (!variant) throw new UserError("Variant not found");
  // An outlet product has one price, its outlet's. City pricing is the
  // platform catalogue's tool.
  if (variant.product.kind !== PRODUCT_KINDS.PLATFORM) {
    throw new UserError("Only platform products have city prices");
  }

  const now = new Date();
  const previous = await prisma.$transaction(async (tx) => {
    const open = await tx.marketPrice.findMany({
      where: {
        variantId: fields.variantId,
        marketId: fields.marketId,
        effectiveFrom: { lte: now },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
      },
      select: { id: true, price: true },
    });
    await tx.marketPrice.updateMany({
      where: { id: { in: open.map((r) => r.id) } },
      data: { effectiveTo: now },
    });
    if (fields.price !== null) {
      await tx.marketPrice.create({
        data: {
          variantId: fields.variantId,
          marketId: fields.marketId,
          price: fields.price,
          effectiveFrom: now,
          createdBy: session.user.id,
        },
      });
    }
    return open[0]?.price ?? null;
  });

  await createAuditLog({
    action: "UPDATED",
    resource: "market_price",
    resourceId: fields.variantId,
    oldData: { marketId: fields.marketId, price: previous === null ? null : Number(previous) },
    newData: { marketId: fields.marketId, price: fields.price },
  });

  invalidateProducts(variant.product.slug);
  return { ok: true };
}

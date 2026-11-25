import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { idSchema, optionalTextSchema, textSchema } from "@/lib/validation";
import type { Prisma } from "@/generated/prisma/client";
import { LISTING_STATUSES, OUTLET_TYPES } from "@/lib/constants";

/** Stock not counted for this long stops counting as reliable (PRD §5.1 rule 10). */
const STALE_STOCK_HOURS = 72;

/** Has this moment passed? (Kept out of components: render must stay pure.) */
export function isPast(date: Date): boolean {
  return date.getTime() < Date.now();
}

/** This moment, `days` ago. Kept out of render so pages stay pure. */
export function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

/** The moment before which an unconfirmed count is stale. */
export function staleStockCutoff(): Date {
  return new Date(Date.now() - STALE_STOCK_HOURS * 60 * 60 * 1000);
}

/**
 * Inventory a customer may buy from: approved, and — at a partner — counted
 * within STALE_STOCK_HOURS (our own outlets are trusted). Every customer-facing
 * stock figure uses this, so the product page, the pincode check, the grids
 * and the cart's router can never disagree about what's in stock.
 */
export function sellableStock(): Prisma.InventoryWhereInput {
  return {
    listingStatus: LISTING_STATUSES.APPROVED,
    OR: [{ outlet: { type: OUTLET_TYPES.OWN } }, { confirmedAt: { gte: staleStockCutoff() } }],
  };
}

/**
 * An image an outlet uploaded through /api/upload: a public R2 URL in one
 * of the two catalogue folders outlets may upload to. Anything else — someone else's site, a tracking pixel —
 * is refused, and next/image would not render it anyway.
 */
export const catalogueImageUrl = z
  .string()
  .max(500)
  .refine(
    // getPublicUrl() in lib/storage.ts: <R2_PUBLIC_URL>/<folder>/<file>.
    (url) => {
      const base = process.env.R2_PUBLIC_URL?.replace(/\/$/, "");
      return !!base && url.startsWith(`${base}/`) && /^(products|banners)\/[a-zA-Z0-9._-]+$/.test(url.slice(base.length + 1));
    },
    "Upload photos here rather than linking to them"
  );

/**
 * An outlet product's editable content, shared by the outlet panel (which
 * submits it) and the approvals queue (which applies an approved edit).
 */
export const productContentSchema = z
  .object({
    name: textSchema(200, "Name"),
    shortDescription: optionalTextSchema(500).optional(),
    description: optionalTextSchema(20_000).optional(),
    careGuide: optionalTextSchema(20_000).optional(),
    platformCategoryId: idSchema,
    outletCategoryId: idSchema.nullable().optional(),
    deliveryRestriction: z.enum(["NONE", "LOCAL_ONLY"]),
    images: z.array(catalogueImageUrl).max(8, "At most 8 photos"),
  })
  .strip();

export type ProductContent = z.output<typeof productContentSchema>;

/** A product's categories: its platform one first, then the outlet's own. */
export function categoryLinks(content: ProductContent) {
  return [
    { categoryId: content.platformCategoryId, isPrimary: true },
    ...(content.outletCategoryId
      ? [{ categoryId: content.outletCategoryId, isPrimary: false }]
      : []),
  ];
}

/** Write product content: fields, categories, photos. Shared with approvals. */
export async function applyOutletProductContent(productId: string, content: ProductContent) {
  await prisma.$transaction([
    prisma.product.update({
      where: { id: productId },
      data: {
        name: content.name,
        shortDescription: content.shortDescription ?? null,
        description: content.description ?? null,
        careGuide: content.careGuide ?? null,
        deliveryRestriction: content.deliveryRestriction,
      },
    }),
    prisma.productCategory.deleteMany({ where: { productId } }),
    prisma.productCategory.createMany({
      data: categoryLinks(content).map((c) => ({ ...c, productId })),
    }),
    prisma.productMedia.deleteMany({ where: { productId } }),
    prisma.productMedia.createMany({
      data: content.images.map((url, i) => ({ productId, url, sortOrder: i, isPrimary: i === 0 })),
    }),
  ]);
}

/**
 * Platform categories an outlet may file a product under, as "Parent / Child"
 * where nested, and this outlet's own store categories.
 */
export async function outletCategoryOptions(outletId: string) {
  const [platform, own] = await Promise.all([
    prisma.category.findMany({
      where: { ownerOutletId: null, isActive: true },
      select: { id: true, name: true, parent: { select: { name: true } } },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.category.findMany({
      where: { ownerOutletId: outletId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return {
    platform: platform.map((c) => ({ id: c.id, name: c.parent ? `${c.parent.name} / ${c.name}` : c.name })),
    own,
  };
}

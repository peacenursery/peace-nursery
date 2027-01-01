"use server";

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { deleteObject } from "@/lib/storage";
import { recordAudit as createAuditLog } from "@/lib/audit";
import { recordProductChange } from "@/lib/product-history";
import { commissionTermsInput, describeCharges, describeProductTerms, productCommissionData, type CommissionTermsInput } from "@/lib/commission";
import { z } from "zod";
import { invalidateProducts } from "@/lib/cache/invalidate";
import { idSchema, parseOrThrow } from "@/lib/validation";
import {
  parseAddProductMedia,
  parseCreateProduct,
  parseCreateVariant,
  parseUpdateProduct,
} from "@/lib/validation/products";
import { pricesFor } from "@/lib/constants";
import { saveSelling, type SellingInput } from "@/lib/selling";
import { refuseOwnShop } from "@/lib/outlet-guard";
import { UserError } from "@/lib/user-error";

export async function createProduct(raw: {
  name: string;
  slug: string;
  description?: string;
  shortDescription?: string;
  careGuide?: string;
  productTypeId?: string;
  deliveryRestriction?: string;
  sellChannel?: string;
  isFeatured?: boolean;
  seoTitle?: string;
  seoDescription?: string;
  // Care panel. Null clears a value the admin has unset; undefined leaves it
  // alone. See lib/plant-attributes.ts for the legal strings.
  wateringIntervalDays?: number | null;
  lightNeed?: string | null;
  waterNeed?: string | null;
  environment?: string | null;
  difficulty?: string | null;
  petSafe?: boolean | null;
  soilNote?: string | null;
  // Product-page content. Arrays are replaced wholesale, never merged: the
  // admin form always sends the complete list, so a removed reason has to
  // actually disappear.
  buyingReasons?: string[];
  careTips?: string[];
  faqs?: { question: string; answer: string }[];
  categoryIds?: string[];
}) {
  await requirePermission("product", "create");
  const data = parseCreateProduct(raw);
  const { categoryIds, ...productData } = data;

  // The admin catalogue is the platform's: an outlet's own products are
  // created from its panel and arrive here only for review.
  const product = await prisma.product.create({
    data: {
      ...productData,
      kind: "PLATFORM",
      categories: categoryIds
        ? {
            create: categoryIds.map((categoryId, i) => ({
              categoryId,
              isPrimary: i === 0,
            })),
          }
        : undefined,
    },
    include: {
      variants: true,
      media: true,
      categories: { include: { category: true } },
    },
  });

  await createAuditLog({
    action: "CREATED",
    resource: "product",
    resourceId: product.id,
    newData: { name: product.name, slug: product.slug, status: product.status },
  });

  invalidateProducts(product.slug);
  return product;
}

export async function updateProduct(
  id: string,
  raw: {
    name?: string;
    slug?: string;
    description?: string;
    shortDescription?: string;
    careGuide?: string;
    status?: string;
    productTypeId?: string;
    deliveryRestriction?: string;
    isFeatured?: boolean;
    seoTitle?: string;
    seoDescription?: string;
    wateringIntervalDays?: number | null;
    lightNeed?: string | null;
    waterNeed?: string | null;
    environment?: string | null;
    difficulty?: string | null;
    petSafe?: boolean | null;
    soilNote?: string | null;
    buyingReasons?: string[];
    careTips?: string[];
    faqs?: { question: string; answer: string }[];
    /** The complete list: one left out is removed. */
    categoryIds?: string[];
  }
) {
  const session = await requirePermission("product", "update");
  const productId = parseOrThrow(idSchema, id);
  const { categoryIds, ...productData } = parseUpdateProduct(raw ?? {});

  const before = await prisma.product.findUnique({
    where: { id: productId },
    select: { name: true, status: true, kind: true, commissionPercent: true, ownerOutletId: true, categories: { where: { isPrimary: true }, select: { categoryId: true } } },
  });
  if (!before) throw new UserError("Product not found");
  if (productData.status === "PUBLISHED" && before.status !== "PUBLISHED") {
    await refuseOwnShop(session.user.id, before.ownerOutletId);
  }
  // An outlet's product goes live through review (lib/actions/approvals.ts):
  // that is where the commission is agreed and the outlet told why not.
  if (
    before.kind === "OUTLET" &&
    productData.status === "PUBLISHED" &&
    before.status !== "PUBLISHED" &&
    (before.status === "PENDING_REVIEW" || before.commissionPercent == null)
  ) {
    throw new UserError("Approve outlet products on the Approvals page, where the commission is agreed");
  }
  if (before.kind === "OUTLET" && productData.status === "REJECTED" && before.status === "PENDING_REVIEW") {
    throw new UserError("Reject outlet products on the Approvals page, with a note for the outlet");
  }

  // The main category stays the main one while it's still ticked.
  const main = categoryIds?.find((c) => c === before.categories[0]?.categoryId) ?? categoryIds?.[0];
  const product = await prisma.product.update({
    where: { id: productId },
    data: {
      ...productData,
      ...(categoryIds
        ? {
            categories: {
              deleteMany: {},
              create: [...new Set(categoryIds)].map((categoryId) => ({ categoryId, isPrimary: categoryId === main })),
            },
          }
        : {}),
    },
    include: {
      variants: true,
      media: true,
      categories: { include: { category: true } },
    },
  });

  // Status is the field that decides whether customers can see this at all,
  // so a change to it is the one most worth being able to trace later.
  await createAuditLog({
    action: product.status !== before.status ? "STATUS_CHANGED" : "UPDATED",
    resource: "product",
    resourceId: product.id,
    oldData: { name: before.name, status: before.status },
    newData: { name: product.name, slug: product.slug, status: product.status },
  });
  await recordProductChange({
    productId: product.id,
    field: "STATUS",
    from: before.status,
    to: product.status,
    changedBy: session.user.id,
    source: "ADMIN",
  });

  invalidateProducts(product.slug);
}

export async function deleteProduct(id: string) {
  await requirePermission("product", "delete");
  const productId = parseOrThrow(idSchema, id);
  const product = await prisma.product.update({
    where: { id: productId },
    data: { status: "ARCHIVED" },
  });

  await createAuditLog({
    action: "DELETED",
    resource: "product",
    resourceId: productId,
    newData: { name: product.name, status: "ARCHIVED" },
  });

  invalidateProducts(product.slug);
}

export async function createVariant(raw: {
  productId: string;
  name: string;
  sku: string;
  price: number;
  comparePrice?: number;
  shopPrice?: number;
  costPrice?: number;
  weight?: number;
}) {
  await requirePermission("product", "update");
  const data = parseCreateVariant(raw);
  const product = await prisma.product.findUnique({ where: { id: data.productId }, select: { sellChannel: true } });
  if (!product) throw new UserError("Product not found");
  await prisma.productVariant.create({ data: { ...data, ...pricesFor(product.sellChannel, data) } });
  invalidateProducts();
}

/** Where a product is sold and its prices, online and in the shop. */
export async function setSelling(productId: string, input: SellingInput) {
  const session = await requirePermission("product", "update");
  await saveSelling(parseOrThrow(idSchema, productId), input, { userId: session.user.id, source: "ADMIN" });
}

export async function addProductMedia(raw: {
  productId: string;
  url: string;
  storageKey?: string;
  type?: string;
  alt?: string;
  isPrimary?: boolean;
}) {
  await requirePermission("product", "update");
  const data = parseAddProductMedia(raw);

  if (data.isPrimary) {
    await prisma.productMedia.updateMany({
      where: { productId: data.productId },
      data: { isPrimary: false },
    });
  }

  // Whether this is the first image is decided here, from the database, not
  // by the uploader counting its own React state. Uploading several files at
  // once ran the loop against a stale `media.length`, so either every file
  // claimed to be primary or none did, and listings — which read
  // `media: { where: { isPrimary: true } }` — showed nothing.
  const hasPrimary = data.isPrimary
    ? true
    : (await prisma.productMedia.count({
        where: { productId: data.productId, isPrimary: true },
      })) > 0;

  const media = await prisma.productMedia.create({
    data: {
      productId: data.productId,
      url: data.url,
      storageKey: data.storageKey ?? undefined,
      type: data.type ?? undefined,
      alt: data.alt ?? undefined,
      isPrimary: data.isPrimary || !hasPrimary,
    },
  });

  invalidateProducts();
  return media;
}

/**
 * Remove a product image, and delete the underlying object from storage so a
 * removed image does not linger in the bucket costing money and remaining
 * publicly fetchable by URL.
 *
 * If the deleted image was the primary one, promote the next remaining image
 * rather than leaving the product with no primary — listings and cards read
 * `media: { where: { isPrimary: true }, take: 1 }`, so a product with none
 * silently renders without an image.
 */
export async function deleteProductMedia(mediaId: string) {
  await requirePermission("product", "update");
  const id = parseOrThrow(idSchema, mediaId);

  const media = await prisma.productMedia.findUnique({ where: { id } });
  if (!media) return;

  await prisma.productMedia.delete({ where: { id } });

  if (media.storageKey) {
    try {
      await deleteObject(media.storageKey);
    } catch (error) {
      // The database row is already gone, which is the part that matters for
      // the UI. A failed bucket delete leaves an orphaned object — worth a
      // log, not worth failing the request and telling the admin nothing
      // happened when the image did in fact disappear.
      console.warn("[media] storage delete failed", media.storageKey, error);
    }
  }

  if (media.isPrimary) {
    const next = await prisma.productMedia.findFirst({
      where: { productId: media.productId },
      orderBy: { sortOrder: "asc" },
    });
    if (next) {
      await prisma.productMedia.update({
        where: { id: next.id },
        data: { isPrimary: true },
      });
    }
  }

  invalidateProducts();
}

export async function setPrimaryProductMedia(mediaId: string) {
  await requirePermission("product", "update");
  const id = parseOrThrow(idSchema, mediaId);

  const media = await prisma.productMedia.findUnique({ where: { id } });
  if (!media) throw new UserError("Media not found");

  await prisma.$transaction([
    prisma.productMedia.updateMany({
      where: { productId: media.productId },
      data: { isPrimary: false },
    }),
    prisma.productMedia.update({
      where: { id },
      data: { isPrimary: true },
    }),
  ]);

  invalidateProducts();
}

/**
 * Set (or clear) a product's commission. For a platform product, setting it
 * moves partner sales of it from supply price to commission; clearing it
 * moves them back. Orders already placed keep the terms they were placed under.
 */
export async function setProductCommission(productId: string, raw: CommissionTermsInput | null) {
  const session = await requirePermission("product", "publish");
  const id = parseOrThrow(idSchema, productId);
  const terms = raw === null ? null : parseOrThrow(commissionTermsInput, raw);
  const before = await prisma.product.findUnique({
    where: { id },
    select: { slug: true, kind: true, commissionPercent: true, commissionFlat: true, commissionMin: true, commissionMax: true, ownerOutletId: true },
  });
  if (!before) throw new UserError("Product not found");
  await refuseOwnShop(session.user.id, before.ownerOutletId);
  if (!terms && before.kind === "OUTLET") throw new UserError("An outlet product always has a commission");

  await prisma.product.update({
    where: { id },
    data: terms
      ? productCommissionData(terms)
      : { commissionPercent: null, commissionFlat: null, commissionMin: null, commissionMax: null },
  });
  const after = await prisma.product.findUniqueOrThrow({ where: { id } });
  await recordProductChange({
    productId: id,
    field: "COMMISSION",
    from: describeProductTerms(before) ?? (before.kind === "PLATFORM" ? "Supply price" : null),
    to: describeProductTerms(after) ?? "Supply price",
    changedBy: session.user.id,
    source: "ADMIN",
  });
  await createAuditLog({
    action: "UPDATED",
    resource: "product_commission",
    resourceId: id,
    oldData: { terms: describeProductTerms(before) },
    newData: { terms: describeProductTerms(after) },
  });
  invalidateProducts(before.slug);
  return { ok: true };
}

const chargesInput = z.object({ gst: z.boolean(), tcs: z.boolean(), gateway: z.boolean() }).strict();

/**
 * Which charges a partner pays on top of the commission when it sells this
 * product: GST on the commission, TCS, the gateway fee. Orders placed before
 * the change keep the switches they were placed under.
 */
export async function setProductCharges(productId: string, raw: { gst: boolean; tcs: boolean; gateway: boolean }) {
  const session = await requirePermission("product", "publish");
  const id = parseOrThrow(idSchema, productId);
  const c = parseOrThrow(chargesInput, raw);
  const select = { slug: true, chargeCommissionGst: true, chargeTcs: true, chargeGatewayFee: true, ownerOutletId: true } as const;
  const before = await prisma.product.findUnique({ where: { id }, select });
  if (!before) throw new UserError("Product not found");
  await refuseOwnShop(session.user.id, before.ownerOutletId);
  const after = await prisma.product.update({
    where: { id },
    data: { chargeCommissionGst: c.gst, chargeTcs: c.tcs, chargeGatewayFee: c.gateway },
    select,
  });
  await recordProductChange({
    productId: id,
    field: "CHARGES",
    from: describeCharges(before) ?? "All charged",
    to: describeCharges(after) ?? "All charged",
    changedBy: session.user.id,
    source: "ADMIN",
  });
  await createAuditLog({
    action: "UPDATED",
    resource: "product_charges",
    resourceId: id,
    oldData: { gst: before.chargeCommissionGst, tcs: before.chargeTcs, gateway: before.chargeGatewayFee },
    newData: c,
  });
  invalidateProducts(before.slug);
  return { ok: true };
}

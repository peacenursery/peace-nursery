"use server";

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { PaginationParams, PaginatedResult } from "@/lib/types";
import { ITEMS_PER_PAGE, QUICK_COMMERCE_ENABLED } from "@/lib/constants";
import { requirePermission } from "@/lib/auth-guard";
import { deleteObject } from "@/lib/storage";
import { notifyPriceDrop } from "@/lib/actions/wishlist-alerts";
import { decimalToPaise, toPaise } from "@/lib/commerce";
import { createAuditLog } from "@/lib/actions/audit";
import { invalidateProducts } from "@/lib/cache/invalidate";
import { idSchema, parseOrThrow, safeEnum, safePageNumber, safeQueryString } from "@/lib/validation";
import {
  parseAddProductMedia,
  parseCreateProduct,
  parseCreateVariant,
  parseUpdateProduct,
  parseUpdateVariant,
} from "@/lib/validation/products";
import { loadProductBySlug } from "@/lib/data/catalogue";

/**
 * Columns the shop grid may sort by. An allowlist because `sort` arrives in
 * the query string and is interpolated into Prisma's orderBy — any other
 * value is a crash, not an empty result.
 */
type ProductListRow = Prisma.ProductGetPayload<{
  include: { variants: true; media: true; productType: true };
}> & {
  categories?: Prisma.ProductGetPayload<{
    include: { categories: { include: { category: true } } };
  }>["categories"];
};

const PRODUCT_SORT_FIELDS = ["createdAt", "updatedAt", "name", "status"] as const;

// getProducts, getProductBySlug, getProductById, getFeaturedProducts and
// getProductCount are shared with the public shop/search pages — they are
// deliberately NOT guarded here. Callers that need admin-only fields
// (e.g. draft/archived products) already filter by status themselves; this
// module does not expose anything beyond what the public product listing
// already returns.

export async function getProducts(params: PaginationParams & {
  category?: string;
  collection?: string;
  type?: string;
  status?: string;
  commerceMode?: string;
  minPrice?: number;
  maxPrice?: number;
  featured?: boolean;
  // Care attributes. Callers pass values already narrowed by
  // lib/plant-attributes.ts — an unrecognised string would otherwise match
  // nothing and read to the customer as "we stock none of these".
  lightNeed?: string;
  waterNeed?: string;
  environment?: string;
  difficulty?: string;
  petSafe?: boolean;
  /**
   * Also load each product's categories. Only the admin table reads them; the
   * storefront grids and cards never do, and the include costs two extra
   * queries (the join table, then the categories) and an extra round-trip of
   * depth on every listing — so it is opt-in.
   */
  withCategories?: boolean;
  /**
   * Run the matching COUNT(*) so `total` and `totalPages` are real. Rails that
   * show a fixed handful of products and never paginate (the home page has
   * three) pass `false` and save a query each; `total` is then just the number
   * of rows returned and `totalPages` is 1.
   */
  withTotal?: boolean;
} = {}) {
  const {
    page = 1,
    limit = ITEMS_PER_PAGE,
    search,
    sort = "createdAt",
    order = "desc",
    category,
    collection,
    type,
    status,
    commerceMode,
    minPrice,
    maxPrice,
    featured,
    lightNeed,
    waterNeed,
    environment,
    difficulty,
    petSafe,
    withCategories = false,
    withTotal = true,
  } = params;

  const where: Record<string, unknown> = {};

  // Postgres rejects U+0000 in text, and Prisma reports that as an internal
  // error — so `/search?q=%00` took down the page for anonymous visitors.
  // Sanitised rather than rejected: a junk search term should return nothing,
  // not fail the render.
  const safeSearch = safeQueryString(search);
  if (safeSearch) {
    where.OR = [
      { name: { contains: safeSearch, mode: "insensitive" } },
      { description: { contains: safeSearch, mode: "insensitive" } },
    ];
  }

  if (status) where.status = status;
  if (featured) where.isFeatured = true;
  if (type) where.productType = { slug: type };

  // Quick catalogue filter is inert while the mode is not shipping — otherwise
  // a stale `?commerceMode=QUICK` link would empty the shop for visitors.
  if (commerceMode === "QUICK" && QUICK_COMMERCE_ENABLED) where.quickEnabled = true;
  if (commerceMode === "STANDARD") where.standardEnabled = true;

  if (category) {
    where.categories = {
      some: { category: { slug: category } },
    };
  }

  // Collections were curated in the admin and stored, but nothing in the
  // customer UI could filter by one — there was no collection route and no
  // collection param, so every collection was unreachable.
  if (collection) {
    where.collectionProducts = {
      some: { collection: { slug: collection, isActive: true } },
    };
  }

  if (lightNeed) where.lightNeed = lightNeed;
  if (waterNeed) where.waterNeed = waterNeed;
  if (environment) where.environment = environment;
  if (difficulty) where.difficulty = difficulty;
  // Only ever filters for the safe side. "Show me toxic plants" is not a
  // question anyone asks, and `false` here would also sweep in every unfilled
  // row if it were written as a not-true check.
  if (petSafe) where.petSafe = true;

  if (minPrice || maxPrice) {
    where.variants = {
      some: {
        price: {
          ...(minPrice ? { gte: minPrice } : {}),
          ...(maxPrice ? { lte: maxPrice } : {}),
        },
      },
    };
  }

  // `page`, `sort` and `order` come from the query string on /shop, so they are
  // caller-supplied text, not trusted values. Unclamped they reached Prisma
  // directly: `?page=-1` produced a negative `skip` and `?sort=nope` an orderBy
  // on a column that does not exist — both crashed the page for an anonymous
  // visitor. A bad filter should narrow or be ignored, never fail the render.
  const safePage = safePageNumber(page);
  const safeLimit = Math.min(Math.max(Math.trunc(Number(limit)) || ITEMS_PER_PAGE, 1), 100);
  const safeSort = safeEnum(sort, PRODUCT_SORT_FIELDS, "createdAt");
  const safeOrder = safeEnum(order, ["asc", "desc"] as const, "desc");

  const [data, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: {
        variants: { orderBy: { sortOrder: "asc" } },
        media: { orderBy: { sortOrder: "asc" } },
        productType: true,
        ...(withCategories ? { categories: { include: { category: true } } } : {}),
      },
      orderBy: { [safeSort]: safeOrder },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    }),
    withTotal ? prisma.product.count({ where }) : Promise.resolve(null),
  ]);

  const resolvedTotal = total ?? data.length;

  // The include is chosen at runtime, which Prisma's inferred type cannot
  // follow (it drops the nested `category`), so the row type is stated here:
  // `categories` is present only when `withCategories` was asked for.
  const rows = data as ProductListRow[];

  return {
    data: rows,
    total: resolvedTotal,
    page: safePage,
    limit: safeLimit,
    totalPages: total === null ? 1 : Math.ceil(resolvedTotal / safeLimit),
  } satisfies PaginatedResult<ProductListRow>;
}

export async function getProductBySlug(slug: string) {
  // Memoised per request: generateMetadata and the page both call this, and
  // each load is seven queries. See loadProductBySlug.
  return loadProductBySlug(slug);
}

export async function getProductById(rawId: string) {
  const id = parseOrThrow(idSchema, rawId);
  return prisma.product.findUnique({
    where: { id },
    include: {
      variants: { orderBy: { sortOrder: "asc" } },
      media: { orderBy: { sortOrder: "asc" } },
      categories: { include: { category: true } },
      productType: true,
      quickZones: { select: { serviceZoneId: true } },
    },
  });
}

export async function createProduct(raw: {
  name: string;
  slug: string;
  description?: string;
  shortDescription?: string;
  careGuide?: string;
  productTypeId?: string;
  standardEnabled?: boolean;
  quickEnabled?: boolean;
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
  /** Zones this product is stocked for in Quick — see ProductQuickZone. */
  quickZoneIds?: string[];
}) {
  await requirePermission("product", "create");
  const data = parseCreateProduct(raw);
  const { categoryIds, quickZoneIds, ...productData } = data;

  const product = await prisma.product.create({
    data: {
      ...productData,
      categories: categoryIds
        ? {
            create: categoryIds.map((categoryId, i) => ({
              categoryId,
              isPrimary: i === 0,
            })),
          }
        : undefined,
      // Only meaningful when quickEnabled; the form clears the selection when
      // Quick is switched off, and this guards the action-level case too.
      quickZones:
        productData.quickEnabled && quickZoneIds?.length
          ? { create: quickZoneIds.map((serviceZoneId) => ({ serviceZoneId })) }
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
    standardEnabled?: boolean;
    quickEnabled?: boolean;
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
    quickZoneIds?: string[];
  }
) {
  await requirePermission("product", "update");
  const productId = parseOrThrow(idSchema, id);
  const data = parseUpdateProduct(raw ?? {});
  const { quickZoneIds, ...productData } = data;

  // Replace rather than merge: the form sends the complete selection, so
  // deleting-then-creating is what makes unchecking a zone actually remove it.
  if (quickZoneIds !== undefined) {
    await prisma.$transaction([
      prisma.productQuickZone.deleteMany({ where: { productId } }),
      ...(productData.quickEnabled !== false && quickZoneIds.length > 0
        ? [
            prisma.productQuickZone.createMany({
              data: quickZoneIds.map((serviceZoneId) => ({
                productId,
                serviceZoneId,
              })),
              skipDuplicates: true,
            }),
          ]
        : []),
    ]);
  }

  const product = await prisma.product.update({
    where: { id: productId },
    data: productData,
    include: {
      variants: true,
      media: true,
      categories: { include: { category: true } },
    },
  });

  // Status is the field that decides whether customers can see this at all,
  // so a change to it is the one most worth being able to trace later.
  await createAuditLog({
    action: productData.status ? "STATUS_CHANGED" : "UPDATED",
    resource: "product",
    resourceId: product.id,
    newData: { name: product.name, slug: product.slug, status: product.status },
  });

  invalidateProducts(product.slug);
  return product;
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
  quickPrice?: number;
  costPrice?: number;
  weight?: number;
}) {
  await requirePermission("product", "update");
  const data = parseCreateVariant(raw);
  const variant = await prisma.productVariant.create({ data });
  invalidateProducts();
  return variant;
}

/**
 * Edit a variant.
 *
 * There was no way to change a variant's price at all before this — variants
 * could only be created — so a price correction meant editing the database by
 * hand. A price CUT also notifies anyone with the product wishlisted, which
 * is the moment a wishlist earns its keep.
 */
export async function updateVariant(
  variantId: string,
  raw: {
    name?: string;
    sku?: string;
    price?: number;
    comparePrice?: number | null;
    quickPrice?: number | null;
    costPrice?: number | null;
    weight?: number | null;
    isActive?: boolean;
  }
) {
  await requirePermission("product", "update");
  const id = parseOrThrow(idSchema, variantId);
  const data = parseUpdateVariant(raw ?? {});

  const before = await prisma.productVariant.findUnique({
    where: { id },
    include: { product: { select: { id: true, slug: true, name: true } } },
  });
  if (!before) throw new Error("Variant not found");

  const variant = await prisma.productVariant.update({
    where: { id },
    data,
  });

  if (data.price !== undefined) {
    // decimalToPaise on both sides so the comparison is integer-to-integer;
    // comparing a Decimal to a JS number is how rounding bugs start.
    await notifyPriceDrop({
      productId: before.product.id,
      productSlug: before.product.slug,
      productName: before.product.name,
      oldPricePaise: decimalToPaise(before.price),
      newPricePaise: toPaise(data.price),
    });
  }

  // A price change is the one catalogue edit that directly moves money, so
  // both sides of it go into the audit trail.
  await createAuditLog({
    action: "UPDATED",
    resource: "product",
    resourceId: before.product.id,
    oldData: {
      variant: before.sku,
      price: Number(before.price),
      isActive: before.isActive,
    },
    newData: {
      variant: variant.sku,
      price: Number(variant.price),
      isActive: variant.isActive,
    },
  });

  invalidateProducts(before.product.slug);
  return variant;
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
  if (!media) throw new Error("Media not found");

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

export async function getFeaturedProducts(limit = 8) {
  return prisma.product.findMany({
    where: { status: "PUBLISHED", isFeatured: true },
    include: {
      variants: { orderBy: { price: "asc" }, take: 1 },
      media: { where: { isPrimary: true }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

export async function getProductCount() {
  return prisma.product.count();
}

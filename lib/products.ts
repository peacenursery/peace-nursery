import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { PaginationParams, PaginatedResult } from "@/lib/types";
import { ITEMS_PER_PAGE, SOLD_ONLINE } from "@/lib/constants";
import { idSchema, parseOrThrow, safeEnum, safePageNumber, safeQueryString } from "@/lib/validation";
import { loadProductBySlug } from "@/lib/data/catalogue";

/*
 * Product reads for server components. Deliberately NOT a "use server"
 * module: a server action is a public POST endpoint, and getProducts takes a
 * Prisma filter and any status, which from the browser would be an oracle on
 * any relation (drafts, cost prices, even users through orders).
 */

/**
 * Columns the shop grid may sort by. An allowlist because `sort` arrives in
 * the query string and is interpolated into Prisma's orderBy — any other
 * value is a crash, not an empty result.
 */
type ProductListRow = Prisma.ProductGetPayload<{
  include: {
    variants: true;
    media: true;
    productType: true;
    ownerOutlet: { select: { name: true; slug: true } };
  };
}> & {
  categories?: Prisma.ProductGetPayload<{
    include: { categories: { include: { category: true } } };
  }>["categories"];
};

const PRODUCT_SORT_FIELDS = ["createdAt", "updatedAt", "name", "status"] as const;

export async function getProducts(params: PaginationParams & {
  category?: string;
  collection?: string;
  type?: string;
  status?: string;
  /**
   * The sizes the visitor's pincode can buy — catalogueVariants() from
   * lib/delivery-availability.ts. Lists products with at least one, and loads
   * only those sizes, so prices and size counts are what can be bought.
   * Storefront grids always pass it; the admin table never does.
   */
  available?: Prisma.ProductVariantWhereInput;
  minPrice?: number;
  maxPrice?: number;
  /** Price filters match this market's price where it sets one. */
  marketId?: string | null;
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
  /** Only what the public site may show (SOLD_ONLINE). */
  online?: boolean;
  /** Just this one, still within every other filter. */
  slug?: string;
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
    available,
    minPrice,
    maxPrice,
    marketId,
    featured,
    lightNeed,
    waterNeed,
    environment,
    difficulty,
    petSafe,
    online,
    slug,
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

  // Customer pages pass `online`: published, and not a shop-only product.
  if (online) Object.assign(where, SOLD_ONLINE);
  else if (status) where.status = status;
  if (slug) where.slug = slug;
  if (featured) where.isFeatured = true;
  if (type) where.productType = { slug: type };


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
    const range = { ...(minPrice ? { gte: minPrice } : {}), ...(maxPrice ? { lte: maxPrice } : {}) };
    const now = new Date();
    const live = { marketId: marketId ?? "none", effectiveFrom: { lte: now }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] };
    // The price the visitor sees: the market's where it sets one, else the
    // national price. ponytail: an older market row still live alongside a
    // newer one can match too; close rows on write if that ever shows.
    // The same size has to be both in range and buyable here.
    where.variants = {
      some: {
        AND: [
          ...(available ? [available] : []),
          {
            OR: [
              { marketPrices: { some: { ...live, price: range } } },
              { marketPrices: { none: live }, price: range },
            ],
          },
        ],
      },
    };
  } else if (available) {
    where.variants = { some: available };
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
        variants: { ...(available ? { where: available } : {}), orderBy: { sortOrder: "asc" } },
        media: { orderBy: { sortOrder: "asc" } },
        productType: true,
        ownerOutlet: { select: { name: true, slug: true } },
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
      ownerOutlet: { select: { name: true } },
    },
  });
}

export async function getFeaturedProducts(limit = 8) {
  return prisma.product.findMany({
    where: { ...SOLD_ONLINE, isFeatured: true },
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

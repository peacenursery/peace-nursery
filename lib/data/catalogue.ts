import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { SOLD_ONLINE } from "@/lib/constants";

/**
 * Catalogue reads that every visitor shares.
 *
 * The storefront is rendered per request (the pages are `force-dynamic`
 * because they depend on the visitor's cookie and session), so every page view
 * used to re-run these queries from scratch: the nav's category tree on every
 * single page — three queries — plus collections, the published-product count,
 * content banners and the planter offers. None of them differ between
 * visitors, and none change more than a few times a day.
 *
 * They are cached across requests in Next's data cache. Each has two ways to
 * become fresh:
 *   - a short `revalidate`, so a missed invalidation can never leave stale data
 *     for longer than that, and
 *   - a tag the admin actions expire (`updateTag`) when they write, so an
 *     admin sees their own edit on the next load rather than after the TTL.
 *
 * Only plain JSON-safe shapes are cached (strings, numbers, booleans). The data
 * cache round-trips values through JSON, which would silently turn a `Date`
 * into a string and a `Decimal` into a string; every query below selects just
 * the columns the storefront reads, none of which are either.
 */
export const CACHE_TAGS = {
  categories: "categories",
  collections: "collections",
  content: "content",
  /** Anything about published products: counts, planter offers, prices. */
  catalogue: "catalogue",
} as const;

// Category counts and the like are shown to shoppers as "is there anything in
// here", so a minute of drift is invisible; the tags handle the admin's own
// edits straight away.
const SHORT = 60;
const MEDIUM = 300;

export const getCachedCategories = unstable_cache(
  async () =>
    prisma.category.findMany({
      where: { isActive: true, parentId: null, ownerOutletId: null },
      select: {
        id: true,
        name: true,
        slug: true,
        sortOrder: true,
        image: true,
        icon: true,
        children: {
          where: { isActive: true },
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            name: true,
            slug: true,
            children: {
              where: { isActive: true },
              orderBy: { sortOrder: "asc" },
              select: { id: true, name: true, slug: true },
            },
            // What the home category rail checks: a subcategory can hold
            // products when its parent ("Plants") holds none directly.
            _count: { select: { products: { where: { product: SOLD_ONLINE } } } },
          },
        },
        _count: { select: { products: { where: { product: SOLD_ONLINE } } } },
      },
      orderBy: { sortOrder: "asc" },
    }),
  ["storefront-categories"],
  { tags: [CACHE_TAGS.categories, CACHE_TAGS.catalogue], revalidate: SHORT }
);

export const getCachedCollections = unstable_cache(
  async () =>
    prisma.collection.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        slug: true,
        image: true,
        description: true,
        _count: { select: { products: { where: { product: SOLD_ONLINE } } } },
      },
      orderBy: { sortOrder: "asc" },
    }),
  ["storefront-collections"],
  { tags: [CACHE_TAGS.collections, CACHE_TAGS.catalogue], revalidate: SHORT }
);

export const getCachedPublishedProductCount = unstable_cache(
  async () => prisma.product.count({ where: { ...SOLD_ONLINE } }),
  ["storefront-published-count"],
  { tags: [CACHE_TAGS.catalogue], revalidate: SHORT }
);

/**
 * Banners for a page. The query filters on the scheduling window against "now",
 * so a block going live or expiring can lag by up to `revalidate` — a minute —
 * which is well inside what anyone scheduling a banner by the day expects.
 */
export const getCachedContentBlocks = unstable_cache(
  async (page: string) => {
    const now = new Date();
    return prisma.contentBlock.findMany({
      where: {
        page,
        isActive: true,
        OR: [
          { startDate: null, endDate: null },
          { startDate: { lte: now }, endDate: null },
          { startDate: null, endDate: { gte: now } },
          { startDate: { lte: now }, endDate: { gte: now } },
        ],
      },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        type: true,
        title: true,
        subtitle: true,
        content: true,
        image: true,
        link: true,
        page: true,
        sortOrder: true,
      },
    });
  },
  ["storefront-content-blocks"],
  { tags: [CACHE_TAGS.content], revalidate: SHORT }
);

export const getCachedPlanterOffers = unstable_cache(
  async (limit: number) => {
    const rows = await prisma.product.findMany({
      where: { ...SOLD_ONLINE, productType: { slug: "pot" } },
      orderBy: [{ isFeatured: "desc" }, { createdAt: "asc" }],
      take: limit,
      select: {
        id: true,
        slug: true,
        name: true,
        variants: {
          where: { isActive: true },
          orderBy: { sortOrder: "asc" },
          select: { id: true, name: true, price: true },
        },
      },
    });

    // Decimal -> number here, inside the cached function, so what is stored is
    // already JSON-safe.
    return rows.map((p) => ({
      productId: p.id,
      slug: p.slug,
      name: p.name,
      variants: p.variants.map((v) => ({
        id: v.id,
        name: v.name,
        price: Number(v.price),
      })),
    }));
  },
  ["storefront-planter-offers"],
  { tags: [CACHE_TAGS.catalogue], revalidate: MEDIUM }
);

const MIN_OCCURRENCES = 3;

/**
 * Searches worth suggesting to a stranger: typed at least MIN_OCCURRENCES times
 * in the last 30 days, and that found something.
 *
 * Grouped in the database. This used to select every SearchQuery row from the
 * last 30 days — one row per typeahead search — and count them in JavaScript,
 * so the cost grew with traffic on a page that only ever shows five strings.
 */
export const getCachedTrendingSearches = unstable_cache(
  async (limit: number): Promise<string[]> => {
    const since = new Date();
    since.setDate(since.getDate() - 30);

    const rows = await prisma.$queryRaw<{ q: string }[]>`
      SELECT lower(btrim("query")) AS q
      FROM "SearchQuery"
      WHERE "createdAt" >= ${since}
        AND "resultsCount" > 0
        AND char_length(btrim("query")) BETWEEN 1 AND 40
      GROUP BY 1
      HAVING count(*) >= ${MIN_OCCURRENCES}
      ORDER BY count(*) DESC, 1 ASC
      LIMIT ${limit}
    `;

    return rows.map((r) => r.q);
  },
  ["storefront-trending-searches"],
  { revalidate: MEDIUM }
);

/**
 * Full product for the detail page, fetched once per request.
 *
 * `generateMetadata` and the page component both need the product, and Next
 * runs them separately — so the same product, with its variants, media,
 * categories, type and reviews (seven queries), was loaded twice for every
 * product page view. `cache` collapses the pair into one load.
 *
 * Request-scoped on purpose rather than in the data cache: the page also
 * carries the price and stock a shopper is about to pay for.
 */
export const loadProductBySlug = cache(async (slug: string) =>
  prisma.product.findUnique({
    where: { slug },
    include: {
      variants: { orderBy: { sortOrder: "asc" } },
      media: { orderBy: { sortOrder: "asc" } },
      categories: { include: { category: true } },
      productType: true,
      // The seller details the E-Commerce Rules require for an outlet's own
      // product (name, address, GSTIN, a way to complain).
      ownerOutlet: {
        select: {
          name: true,
          slug: true,
          legalName: true,
          addressLine1: true,
          city: true,
          state: true,
          pincode: true,
          gstin: true,
          email: true,
          phone: true,
        },
      },
      reviews: {
        where: { isApproved: true },
        include: { user: { select: { name: true, image: true } } },
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  })
);

/** The home page's editable copy (see lib/home-content.ts). Raw JSON; merged by the caller. */
export const getCachedHomeContent = unstable_cache(
  async () => {
    const block = await prisma.contentBlock.findFirst({
      where: { type: "HOME_PAGE", page: "home-settings" },
      select: { content: true },
    });
    return block?.content ?? null;
  },
  ["storefront-home-content"],
  { tags: [CACHE_TAGS.content], revalidate: MEDIUM }
);

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { rateLimit, clientKey } from "@/lib/rate-limit";

/** Typeahead fires per keystroke, so this is set well above human typing. */
const SEARCH_LIMIT = 60;
const SEARCH_WINDOW_MS = 60_000;

/** The shape both branches below return. */
const PRODUCT_SELECT = {
  id: true,
  name: true,
  slug: true,
  variants: {
    select: { price: true },
    orderBy: { price: "asc" as const },
    take: 1,
  },
  media: {
    where: { isPrimary: true },
    select: { url: true },
    take: 1,
  },
};

type SearchRow = {
  id: string;
  name: string;
  slug: string;
  variants: { price: unknown }[];
  media: { url: string }[];
};

function toResult(p: SearchRow) {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    price: p.variants[0] ? Number(p.variants[0].price) : null,
    image: p.media[0]?.url ?? null,
  };
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const q = params.get("q")?.trim();

  /**
   * Lookup by slug, for the recently-viewed rail. `RecentlyViewed` has always
   * fetched `?slugs=…` and this route has only ever understood `?q=` — so the
   * request returned an empty array and the rail could never render, on top of
   * nothing writing the localStorage key it reads.
   *
   * Capped at eight, published only, and it writes no SearchQuery row: this is
   * a hydration of the visitor's own history, not a search, and logging it
   * would pollute the zero-result analytics on /admin/analytics.
   */
  const slugs = params.getAll("slugs").filter(Boolean).slice(0, 8);
  if (slugs.length > 0) {
    if (!rateLimit(`search:${await clientKey()}`, SEARCH_LIMIT, SEARCH_WINDOW_MS)) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const products = await prisma.product.findMany({
      where: { status: "PUBLISHED", slug: { in: slugs } },
      select: PRODUCT_SELECT,
    });

    // Preserve the caller's order — that list is most-recent-first.
    const bySlug = new Map(products.map((p) => [p.slug, p]));
    return NextResponse.json(
      slugs
        .map((slug) => bySlug.get(slug))
        .filter((p): p is (typeof products)[number] => Boolean(p))
        .map(toResult)
    );
  }

  /**
   * What to show before anyone has typed anything.
   *
   * Categories that actually hold products, and the products the admin
   * flagged as featured — both real rows, so an empty panel means the
   * catalogue is empty rather than that a hard-coded list went stale. Writes
   * no SearchQuery row: nobody searched for anything.
   */
  if (params.get("discover")) {
    if (!rateLimit(`search:${await clientKey()}`, SEARCH_LIMIT, SEARCH_WINDOW_MS)) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const [categories, featured] = await Promise.all([
      prisma.category.findMany({
        where: { isActive: true, products: { some: {} } },
        select: { id: true, name: true, slug: true },
        orderBy: { sortOrder: "asc" },
        take: 4,
      }),
      prisma.product.findMany({
        where: { status: "PUBLISHED", isFeatured: true },
        select: { ...PRODUCT_SELECT, shortDescription: true },
        take: 3,
        orderBy: { name: "asc" },
      }),
    ]);

    return NextResponse.json({
      categories,
      products: featured.map((p) => ({
        ...toResult(p),
        shortDescription: p.shortDescription,
      })),
    });
  }

  if (!q || q.length < 2) {
    return NextResponse.json([]);
  }

  // Anonymous and unauthenticated by design, and every call is a database
  // query plus a SearchQuery insert — so it is worth capping per caller.
  if (!rateLimit(`search:${await clientKey()}`, SEARCH_LIMIT, SEARCH_WINDOW_MS)) {
    return NextResponse.json(
      { error: "Too many searches — please slow down" },
      { status: 429 }
    );
  }

  const products = await prisma.product.findMany({
    where: {
      status: "PUBLISHED",
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { shortDescription: { contains: q, mode: "insensitive" } },
      ],
    },
    select: { ...PRODUCT_SELECT, shortDescription: true },
    take: 8,
    orderBy: { name: "asc" },
  });

  const session = await auth();
  prisma.searchQuery
    .create({
      data: {
        query: q,
        resultsCount: products.length,
        userId: session?.user?.id ?? null,
      },
    })
    .catch(() => {});

  return NextResponse.json(
    products.map((p) => ({ ...toResult(p), shortDescription: p.shortDescription }))
  );
}

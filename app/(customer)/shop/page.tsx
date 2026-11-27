export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { EmptyState } from "@/components/customer/empty-state";
import { Suspense } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, SlidersHorizontal } from "lucide-react";
import { ProductCard } from "@/components/customer/product-card";
import { SectionHeading } from "@/components/customer/section-heading";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ContentBlocks } from "@/components/customer/content-blocks";
import { ShopFilters } from "@/components/customer/shop-filters";
import { QuizBand } from "@/components/customer/quiz-band";
import { getHomeContent } from "@/lib/actions/home-content";
import { Reveal, Stagger, StaggerItem } from "@/components/customer/reveal";
import {
  asAttribute,
  DIFFICULTY_VALUES,
  ENVIRONMENT_VALUES,
  LIGHT_VALUES,
  WATER_VALUES,
} from "@/lib/plant-attributes";
import { getProducts } from "@/lib/products";
import { getCategories } from "@/lib/actions/categories";
import { getCollections } from "@/lib/actions/collections";
import {
  catalogueVariants,
  visitorCatalogue,
  type VisitorCatalogue,
} from "@/lib/delivery-availability";
import { withMarketPrices } from "@/lib/market-prices";
import { getRatingsForProducts } from "@/lib/actions/reviews";
import { ITEMS_PER_PAGE } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { CoverageNotice } from "@/components/customer/coverage-notice";

export const metadata: Metadata = {
  title: "Shop plants, pots and gardening",
  description:
    "Browse indoor and outdoor plants, handmade pots, soil, plant care and gardening essentials from Peace Nursery and nurseries near you.",
  alternates: { canonical: "/shop" },
};

type SearchParams = Record<string, string | string[] | undefined>;

const str = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined;

/** Every param that narrows the grid. `page` and `sort` do not. */
const FILTER_KEYS = [
  "category",
  "collection",
  "featured",
  "difficulty",
  "lightNeed",
  "waterNeed",
  "environment",
  "petSafe",
  "seller",
  "price",
] as const;

/** `?price=300-599` → rupees; a hand-edited value is ignored. */
function priceRange(v: string | undefined) {
  const m = v?.match(/^(\d+)-(\d*)$/);
  return m ? { minPrice: Number(m[1]) || undefined, maxPrice: m[2] ? Number(m[2]) : undefined } : {};
}

async function ProductGrid({
  searchParams,
  visitor,
}: {
  searchParams: SearchParams;
  visitor: VisitorCatalogue;
}) {
  const page = Number(searchParams.page) || 1;
  const available = await catalogueVariants(visitor.coverage);

  const { data: listed, totalPages, total } = await getProducts({
    // Without this the public shop lists DRAFT and ARCHIVED products: nothing
    // here ever filtered by status, so saving a draft in the admin published
    // it to customers immediately.
    status: "PUBLISHED",
    // Only what this pincode can actually receive (§9.1 of the plan).
    // "Sold by" narrows to one nearby partner's own products; an outlet that
    // doesn't deliver here matches nothing.
    available: str(searchParams.seller)
      ? {
          AND: [
            available,
            { product: { ownerOutletId: visitor.coverage.local.find((o) => o.slug === searchParams.seller)?.id ?? "none" } },
          ],
        }
      : available,
    category: str(searchParams.category),
    collection: str(searchParams.collection),
    search: str(searchParams.search),
    sort: str(searchParams.sort),
    featured: searchParams.featured === "true" ? true : undefined,
    // Unrecognised values are dropped rather than passed through: a
    // hand-edited `?difficulty=easy` should show the shop, not an empty grid.
    difficulty: asAttribute(DIFFICULTY_VALUES, searchParams.difficulty),
    lightNeed: asAttribute(LIGHT_VALUES, searchParams.lightNeed),
    waterNeed: asAttribute(WATER_VALUES, searchParams.waterNeed),
    environment: asAttribute(ENVIRONMENT_VALUES, searchParams.environment),
    petSafe: searchParams.petSafe === "true" ? true : undefined,
    ...priceRange(str(searchParams.price)),
    marketId: visitor.coverage.market?.id,
    page,
    limit: ITEMS_PER_PAGE,
  });

  // Platform products show the visitor's city price.
  const products = await withMarketPrices(listed, visitor.coverage.market?.id);

  if (products.length === 0) {
    return (
      <EmptyState
        variant="outline"
        title="Nothing matches that. Skill issue on our side"
        body="The catalogue is small and local. Clearing the filters will show all of it."
        action={{ href: "/shop", label: "Show everything" }}
      />
    );
  }

  const ratings = await getRatingsForProducts(products.map((p) => p.id));

  return (
    <>
      <p className="text-sm text-muted-foreground">
        Showing {products.length} of {total}{" "}
        {total === 1 ? "product" : "products"}
      </p>

      <Stagger className="mt-5 grid grid-cols-2 gap-4 md:gap-5 lg:grid-cols-3">
        {products.map((product, i) => (
          <StaggerItem key={product.id}>
            <ProductCard
              product={product}
              priority={i < 3}
              rating={ratings[product.id]}
            />
          </StaggerItem>
        ))}
      </Stagger>

      {totalPages > 1 && (
        <nav
          aria-label="Pagination"
          className="mt-10 flex items-center justify-center gap-3"
        >
          <Button variant="outline" size="lg" asChild disabled={page <= 1}>
            <Link
              href={{
                pathname: "/shop",
                query: { ...searchParams, page: page - 1 },
              }}
            >
              <ChevronLeft data-icon="inline-start" /> Previous
            </Link>
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="lg"
            asChild
            disabled={page >= totalPages}
          >
            <Link
              href={{
                pathname: "/shop",
                query: { ...searchParams, page: page + 1 },
              }}
            >
              Next <ChevronRight data-icon="inline-end" />
            </Link>
          </Button>
        </nav>
      )}
    </>
  );
}

function ProductGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-5">
      {Array.from({ length: 6 }).map((_, i) => (
        // Mirrors ProductCard's shape, or the grid jumps when it resolves.
        <div
          key={i}
          className="pn-card overflow-hidden"
        >
          <Skeleton className="aspect-square w-full rounded-none" />
          <div className="space-y-2 p-4">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="mt-4 h-9 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** A filter chip. Selection is carried by border and weight, not colour alone. */
function FilterChip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "pn-press inline-flex min-h-11 items-center rounded-full border px-4 text-sm",
        active
          ? "border-primary bg-pn-green-50 font-semibold text-primary shadow-pn-xs"
          : "border-border bg-pn-ivory text-foreground hover:border-pn-sage-400"
      )}
    >
      {children}
    </Link>
  );
}

export default async function ShopPage(props: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await props.searchParams;

  const [categories, collections, visitor] = await Promise.all([
    getCategories(),
    getCollections(),
    visitorCatalogue(),
  ]);

  const featuredOnly = searchParams.featured === "true";
  // Any narrowing at all, care attributes included — otherwise "All" stays lit
  // while the grid is filtered down to one plant.
  const anyFilter = FILTER_KEYS.some((key) => Boolean(str(searchParams[key])));

  const sellers = visitor.coverage.local.filter((o) => o.type === "PARTNER").map(({ slug, name }) => ({ slug, name }));

  // An empty collection is a dead end, so it is not offered as a filter.
  const filterCollections = collections
    .filter((c) => c._count.products > 0)
    .map(({ id, name, slug }) => ({ id, name, slug }));

  return (
    <>
      <ContentBlocks page="shop" />

      <Reveal>
      <div className="pn-container pn-section-tight relative isolate overflow-x-clip">
      <SectionHeading
        level={1}
        title="Everything we grow and sell"
        description="From Peace Nursery and the nurseries near you. What you see depends on your pincode."
      />

      <div className="mt-5">
        <CoverageNotice visitor={visitor} />
      </div>

      {/* The quick, mutually-exclusive views stay chips at the top — they are
          how most visitors arrive. Everything that narrows within a view
          lives in the rail below, where it can be read as a set. */}
      <div className="mt-8 flex flex-wrap gap-2">
        <FilterChip href="/shop" active={!anyFilter}>
          All
        </FilterChip>
        {/* `isFeatured` is set in the admin and `getProducts` has always
            supported filtering on it — nothing had ever linked to it, so the
            toggle did nothing a customer could see. */}
        <FilterChip href="/shop?featured=true" active={featuredOnly}>
          Our picks
        </FilterChip>
      </div>

      <div className="mt-8 grid gap-8 md:grid-cols-[13rem_1fr] md:gap-10 lg:grid-cols-[15rem_1fr]">
        {/* On a phone the rail sits above the grid in a disclosure rather
            than as a permanently open column — seven filter groups would push
            the first product two screens down. */}
        <details className="group pn-card p-4 md:hidden">
          {/* An icon and a chevron, so the bar reads as something that opens
              rather than as an empty card with one word in it. */}
          <summary className="-m-4 flex min-h-11 cursor-pointer list-none items-center gap-2 p-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="size-4 text-pn-green-700" aria-hidden />
            Filters
            <ChevronDown
              className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="mt-5">
            <ShopFilters
              searchParams={searchParams}
              categories={categories}
              collections={filterCollections}
              sellers={sellers}
            />
          </div>
        </details>

        <div className="hidden md:block">
          <ShopFilters
            searchParams={searchParams}
            categories={categories}
            collections={filterCollections}
            sellers={sellers}
          />
        </div>

        <div>
          {visitor.status === "NONE" ? null : (
            <Suspense fallback={<ProductGridSkeleton />}>
              <ProductGrid searchParams={searchParams} visitor={visitor} />
            </Suspense>
          )}
        </div>
      </div>
      </div>
      </Reveal>

      <Reveal>
        <QuizBand content={(await getHomeContent()).quiz} />
      </Reveal>
    </>
  );
}

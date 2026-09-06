export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ProductCard } from "@/components/customer/product-card";
import { SectionHeading } from "@/components/customer/section-heading";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ContentBlocks } from "@/components/customer/content-blocks";
import { LeafMark } from "@/components/shared/leaf-mark";
import { getProducts } from "@/lib/actions/products";
import { getCategories } from "@/lib/actions/categories";
import { getCollections } from "@/lib/actions/collections";
import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";
import { resolveQuickBadgeAvailability } from "@/lib/delivery-availability";
import { ITEMS_PER_PAGE } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { ServiceZone } from "@/generated/prisma/client";

export const metadata: Metadata = {
  title: "Shop plants, pots and gardening",
  description:
    "Browse indoor and outdoor plants, handmade pots, soil, plant care and gardening essentials. Delivered across India, with Quick delivery in Hazaribagh.",
  alternates: { canonical: "/shop" },
};

type SearchParams = Record<string, string | string[] | undefined>;

const str = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined;

async function ProductGrid({
  searchParams,
  zone,
}: {
  searchParams: SearchParams;
  zone: ServiceZone | null;
}) {
  const page = Number(searchParams.page) || 1;

  const { data: products, totalPages } = await getProducts({
    // Without this the public shop lists DRAFT and ARCHIVED products: nothing
    // here ever filtered by status, so saving a draft in the admin published
    // it to customers immediately.
    status: "PUBLISHED",
    category: str(searchParams.category),
    collection: str(searchParams.collection),
    search: str(searchParams.search),
    sort: str(searchParams.sort),
    commerceMode: str(searchParams.commerceMode),
    featured: searchParams.featured === "true" ? true : undefined,
    page,
    limit: ITEMS_PER_PAGE,
  });

  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-border py-20 text-center">
        <LeafMark className="size-10 text-pn-sage-400" strokeWidth={1.25} />
        <p className="mt-4 text-lg">Nothing matches that yet.</p>
        <p className="mt-1 max-w-xs text-sm text-muted-foreground">
          The catalogue is small and local. Clearing the filters will show all
          of it.
        </p>
        <Button variant="outline" size="lg" className="mt-6" asChild>
          <Link href="/shop">Show everything</Link>
        </Button>
      </div>
    );
  }

  const quickBadgeProductIds = await resolveQuickBadgeAvailability(
    products,
    zone
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
        {products.map((product, i) => (
          <ProductCard
            key={product.id}
            product={product}
            priority={i < 3}
            quickAvailable={quickBadgeProductIds.has(product.id)}
          />
        ))}
      </div>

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
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="rounded-2xl bg-pn-ivory p-2 ring-1 ring-foreground/8">
          <Skeleton className="pn-arch aspect-4/5 w-full" />
          <div className="space-y-2 px-2 pt-3 pb-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/3" />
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
        "inline-flex min-h-11 items-center rounded-full border px-4 text-sm transition-colors",
        active
          ? "border-primary bg-pn-green-50 font-medium text-primary"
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

  const [categories, collections, location] = await Promise.all([
    getCategories(),
    getCollections(),
    resolveCustomerLocation(),
  ]);

  const zone = location
    ? await resolveServiceZone(location.pincode, location.lat, location.lng)
    : null;

  const activeCategory = str(searchParams.category);
  const activeCollection = str(searchParams.collection);
  const quickOnly = searchParams.commerceMode === "QUICK";
  const featuredOnly = searchParams.featured === "true";
  const anyFilter = Boolean(
    activeCategory || activeCollection || quickOnly || featuredOnly
  );

  return (
    <>
      {/* `quick` blocks when the Quick filter is on, `shop` blocks otherwise —
          the two audiences the admin's page picker distinguishes. */}
      <ContentBlocks page={quickOnly ? "quick" : "shop"} />

      <div className="pn-container py-10 md:py-16">
      <SectionHeading
        level={1}
        eyebrow="The whole shop"
        title={quickOnly ? "Ready today, near you" : "Everything we grow and sell"}
        description={
          quickOnly
            ? "Stocked at the nursery for Quick delivery. Availability depends on your pincode."
            : "One nursery in Hazaribagh. Ten things done properly rather than ten thousand listed."
        }
      />

      {/* Filters are chips rather than a sidebar: at this catalogue size a
          column of categories is more chrome than shop. */}
      <div className="mt-8 flex flex-wrap gap-2">
        <FilterChip href="/shop" active={!anyFilter}>
          All
        </FilterChip>
        <FilterChip href="/shop?commerceMode=QUICK" active={quickOnly}>
          Quick delivery
        </FilterChip>
        {/* `isFeatured` is set in the admin and `getProducts` has always
            supported filtering on it — nothing had ever linked to it, so the
            toggle did nothing a customer could see. */}
        <FilterChip href="/shop?featured=true" active={featuredOnly}>
          Our picks
        </FilterChip>
        {collections
          .filter((c) => c._count.products > 0)
          .map((c) => (
            <FilterChip
              key={c.id}
              href={`/shop?collection=${c.slug}`}
              active={activeCollection === c.slug}
            >
              {c.name}
            </FilterChip>
          ))}
        {categories.map((cat) => (
          <FilterChip
            key={cat.id}
            href={`/shop?category=${cat.slug}`}
            active={activeCategory === cat.slug}
          >
            {cat.name}
          </FilterChip>
        ))}
      </div>

      <div className="mt-10">
        <Suspense fallback={<ProductGridSkeleton />}>
          <ProductGrid searchParams={searchParams} zone={zone} />
        </Suspense>
      </div>
      </div>
    </>
  );
}

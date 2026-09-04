export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ProductCard } from "@/components/customer/product-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getProducts } from "@/lib/actions/products";
import { getCategories } from "@/lib/actions/categories";
import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";
import { resolveQuickBadgeAvailability } from "@/lib/delivery-availability";
import { ITEMS_PER_PAGE } from "@/lib/constants";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ServiceZone } from "@/generated/prisma/client";

export const metadata: Metadata = {
  title: "Shop plants, pots and gardening",
  description:
    "Browse indoor and outdoor plants, handmade pots, soil, plant care and gardening essentials. Delivered across India, with Quick delivery in Hazaribagh.",
  alternates: { canonical: "/shop" },
};

async function ProductGrid({
  searchParams,
  zone,
}: {
  searchParams: Record<string, string | string[] | undefined>;
  zone: ServiceZone | null;
}) {
  const category =
    typeof searchParams.category === "string"
      ? searchParams.category
      : undefined;
  const search =
    typeof searchParams.search === "string" ? searchParams.search : undefined;
  const sort =
    typeof searchParams.sort === "string" ? searchParams.sort : undefined;
  const page = Number(searchParams.page) || 1;
  const featured = searchParams.featured === "true" ? true : undefined;
  const commerceMode =
    typeof searchParams.commerceMode === "string"
      ? searchParams.commerceMode
      : undefined;

  const { data: products, totalPages } = await getProducts({
    category,
    search,
    sort,
    page,
    featured,
    commerceMode,
    limit: ITEMS_PER_PAGE,
  });

  if (products.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <p className="text-lg text-muted-foreground">No products found.</p>
        <Button variant="outline" className="mt-4" asChild>
          <Link href="/shop">Clear filters</Link>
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
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            quickAvailable={quickBadgeProductIds.has(product.id)}
          />
        ))}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="mt-8 flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" asChild disabled={page <= 1}>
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
            size="sm"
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
        </div>
      )}
    </>
  );
}

function ProductGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="space-y-3">
          <Skeleton className="aspect-square w-full rounded-xl" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ))}
    </div>
  );
}

export default async function ShopPage(
  props: { searchParams: Promise<Record<string, string | string[] | undefined>> }
) {
  const searchParams = await props.searchParams;
  const categories = await getCategories();

  const location = await resolveCustomerLocation();
  const zone = location
    ? await resolveServiceZone(location.pincode, location.lat, location.lng)
    : null;

  const activeCategory =
    typeof searchParams.category === "string"
      ? searchParams.category
      : undefined;

  return (
    <section className="py-8">
      <div className="pn-container">
        <h1 className="font-display text-3xl font-semibold md:text-4xl">
          Shop
        </h1>

        <div className="mt-8 flex flex-col gap-8 lg:flex-row">
          {/* Sidebar */}
          <aside className="w-full shrink-0 lg:w-48">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Categories
            </h3>
            <nav className="flex flex-row flex-wrap gap-1 lg:flex-col">
              <Button
                variant={!activeCategory ? "secondary" : "ghost"}
                size="sm"
                className="justify-start"
                asChild
              >
                <Link href="/shop">All</Link>
              </Button>
              {categories.map((cat) => (
                <Button
                  key={cat.id}
                  variant={activeCategory === cat.slug ? "secondary" : "ghost"}
                  size="sm"
                  className="justify-start"
                  asChild
                >
                  <Link href={`/shop?category=${cat.slug}`}>{cat.name}</Link>
                </Button>
              ))}
            </nav>
          </aside>

          {/* Product grid */}
          <div className="flex-1">
            <Suspense fallback={<ProductGridSkeleton />}>
              <ProductGrid searchParams={searchParams} zone={zone} />
            </Suspense>
          </div>
        </div>
      </div>
    </section>
  );
}

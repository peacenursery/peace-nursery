export const dynamic = "force-dynamic";

import Link from "next/link";
import { TrendingUp } from "lucide-react";
import { getProducts } from "@/lib/actions/products";
import { getCategories } from "@/lib/actions/categories";
import { getTrendingSearches } from "@/lib/actions/analytics";
import { ProductCard } from "@/components/customer/product-card";
import { SearchCommand } from "@/components/customer/search-command";
import { Button } from "@/components/ui/button";
import { LeafMark } from "@/components/shared/leaf-mark";
import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";
import { resolveQuickBadgeAvailability } from "@/lib/delivery-availability";
import { getRatingsForProducts } from "@/lib/actions/reviews";

export async function generateMetadata(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const searchParams = await props.searchParams;
  const q = typeof searchParams.q === "string" ? searchParams.q : "";
  return { title: q ? `Search: ${q}` : "Search" };
}

export default async function SearchPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const searchParams = await props.searchParams;
  const q = typeof searchParams.q === "string" ? searchParams.q : "";

  // The suggestion rails are worth fetching even alongside results: a search
  // that found two things is exactly when someone wants a way onward.
  const [result, categories, trending] = await Promise.all([
    q ? getProducts({ search: q, status: "PUBLISHED" }) : null,
    getCategories(),
    getTrendingSearches(),
  ]);

  const location = result?.data.length ? await resolveCustomerLocation() : null;
  const zone = location
    ? await resolveServiceZone(location.pincode, location.lat, location.lng)
    : null;
  const quickIds = result
    ? await resolveQuickBadgeAvailability(result.data, zone)
    : new Set<string>();
  const ratings = result
    ? await getRatingsForProducts(result.data.map((p) => p.id))
    : {};

  const popularCategories = categories
    .filter((category) => category._count.products > 0)
    .slice(0, 6);

  return (
    <div className="pn-container py-10 md:py-16">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="pn-editorial text-3xl leading-tight md:text-4xl">
          What are you looking for?
        </h1>

        {/* The bottom navigation sends phones here, and the header search is
            desktop-only — so the input has to live on this page or the whole
            mobile search path dead-ends. */}
        <div className="mt-6">
          <SearchCommand placeholder="Snake plant, ceramic pot, neem cake…" />
        </div>
      </div>

      {(popularCategories.length > 0 || trending.length > 0) && (
        <div className="mx-auto mt-12 grid max-w-4xl gap-10 md:grid-cols-2">
          {popularCategories.length > 0 && (
            <section>
              <h2 className="text-base font-semibold">Popular categories</h2>
              <ul className="mt-4 flex flex-wrap gap-2">
                {popularCategories.map((category) => (
                  <li key={category.id}>
                    <Link
                      href={`/shop?category=${category.slug}`}
                      className="inline-flex min-h-9 items-center rounded-full border border-border bg-pn-ivory px-3.5 text-sm transition-colors hover:border-pn-sage-400"
                    >
                      {category.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {trending.length > 0 && (
            <section>
              <h2 className="text-base font-semibold">Trending searches</h2>
              {/* Real queries other customers typed, filtered to ones that
                  found something — see getTrendingSearches. */}
              <ul className="mt-4 space-y-1">
                {trending.map((term) => (
                  <li key={term}>
                    <Link
                      href={`/search?q=${encodeURIComponent(term)}`}
                      className="inline-flex min-h-9 items-center gap-2 text-sm text-pn-neutral-700 hover:text-primary"
                    >
                      <TrendingUp
                        className="size-3.5 shrink-0 text-pn-sage-600"
                        aria-hidden
                      />
                      {term}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {result && (
        <div className="mt-14">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-t border-border pt-8">
            <h2 className="pn-editorial text-2xl">
              Results for &ldquo;{q}&rdquo;
            </h2>
            <p className="text-sm text-muted-foreground">
              Showing {result.data.length} of {result.total}{" "}
              {result.total === 1 ? "result" : "results"}
            </p>
          </div>

          {result.data.length > 0 ? (
            <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
              {result.data.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  quickAvailable={quickIds.has(product.id)}
                  rating={ratings[product.id]}
                />
              ))}
            </div>
          ) : (
            <div className="mt-6 flex flex-col items-center rounded-3xl border border-dashed border-border py-16 text-center">
              <LeafMark className="size-10 text-pn-sage-400" strokeWidth={1.25} />
              <p className="mt-4 text-lg">Nothing came up for that.</p>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                We stock about ten things, so it may simply not be one of them
                yet.
              </p>
              <Button variant="outline" size="lg" className="mt-6" asChild>
                <Link href="/shop">Browse the shop</Link>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

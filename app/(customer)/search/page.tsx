export const dynamic = "force-dynamic";

import Link from "next/link";
import { getProducts } from "@/lib/actions/products";
import { ProductCard } from "@/components/customer/product-card";
import { SearchCommand } from "@/components/customer/search-command";
import { Button } from "@/components/ui/button";
import { LeafMark } from "@/components/shared/leaf-mark";
import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";
import { resolveQuickBadgeAvailability } from "@/lib/delivery-availability";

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

  const result = q
    ? await getProducts({ search: q, status: "PUBLISHED" })
    : null;

  const location = result?.data.length ? await resolveCustomerLocation() : null;
  const zone = location
    ? await resolveServiceZone(location.pincode, location.lat, location.lng)
    : null;
  const quickIds = result
    ? await resolveQuickBadgeAvailability(result.data, zone)
    : new Set<string>();

  return (
    <div className="pn-container py-10 md:py-16">
      <p className="pn-eyebrow text-pn-green-700">Search</p>
      <h1 className="mt-3">
        {q ? <>Results for &ldquo;{q}&rdquo;</> : "What are you after?"}
      </h1>

      {/* The bottom navigation sends phones here, and the header search is
          desktop-only — so the input has to live on this page or the whole
          mobile search path dead-ends. */}
      <div className="mt-6 max-w-lg">
        <SearchCommand placeholder="Snake plant, ceramic pot, neem cake…" />
      </div>

      {result && (
        <p className="mt-4 text-sm text-muted-foreground">
          {result.total} {result.total === 1 ? "product" : "products"}
        </p>
      )}

      {result && result.data.length > 0 && (
        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          {result.data.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              quickAvailable={quickIds.has(product.id)}
            />
          ))}
        </div>
      )}

      {result && result.data.length === 0 && (
        <div className="mt-8 flex flex-col items-center rounded-3xl border border-dashed border-border py-16 text-center">
          <LeafMark className="size-10 text-pn-sage-400" strokeWidth={1.25} />
          <p className="mt-4 text-lg">Nothing came up for that.</p>
          <p className="mt-1 max-w-xs text-sm text-muted-foreground">
            We stock about ten things, so it may simply not be one of them yet.
          </p>
          <Button variant="outline" size="lg" className="mt-6" asChild>
            <Link href="/shop">Browse the shop</Link>
          </Button>
        </div>
      )}
    </div>
  );
}

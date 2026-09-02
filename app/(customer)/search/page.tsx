export const dynamic = "force-dynamic";

import { getProducts } from "@/lib/actions/products";
import { ProductCard } from "@/components/customer/product-card";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import Link from "next/link";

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

  if (!q) {
    return (
      <section className="py-20">
        <div className="pn-container flex flex-col items-center text-center">
          <SearchX className="size-16 text-muted-foreground" />
          <h1 className="font-display mt-4 text-2xl font-semibold">
            Search for plants
          </h1>
          <p className="mt-2 text-muted-foreground">
            Type something in the search bar to find what you&apos;re looking for.
          </p>
        </div>
      </section>
    );
  }

  const result = await getProducts({
    search: q,
    status: "PUBLISHED",
  });

  if (result.data.length === 0) {
    return (
      <section className="py-20">
        <div className="pn-container flex flex-col items-center text-center">
          <SearchX className="size-16 text-muted-foreground" />
          <h1 className="font-display mt-4 text-2xl font-semibold">
            No results for &ldquo;{q}&rdquo;
          </h1>
          <p className="mt-2 text-muted-foreground">
            Try a different search term or browse our shop.
          </p>
          <Button className="mt-6" asChild>
            <Link href="/shop">Browse the shop</Link>
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="py-8">
      <div className="pn-container">
        <h1 className="font-display text-3xl font-semibold">
          Results for &ldquo;{q}&rdquo;
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {result.total} {result.total === 1 ? "product" : "products"} found
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {result.data.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </div>
    </section>
  );
}

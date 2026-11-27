export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { getProducts } from "@/lib/products";
import { getRatingsForProducts } from "@/lib/actions/reviews";
import { catalogueVariants } from "@/lib/delivery-availability";
import { withMarketPrices } from "@/lib/market-prices";
import { servedMarket } from "@/lib/served-markets";
import { ProductCard } from "@/components/customer/product-card";
import { Button } from "@/components/ui/button";

export async function generateMetadata(props: PageProps<"/delivery/[city]">) {
  const { city } = await props.params;
  const market = await servedMarket(city);
  // Before the shell streams, so a city we don't serve answers a real 404.
  if (!market) notFound();
  return {
    title: `Plant delivery in ${market.name}`,
    description: `Plants, pots and soil delivered in ${market.name} by Peace Nursery and nurseries near you, at ${market.name} prices.`,
    alternates: { canonical: `/delivery/${market.slug}` },
  };
}

/**
 * A city landing page (PRD §13): exists only while an outlet delivers there
 * (lib/served-markets.ts), shows what that city can actually order at its
 * own prices, and the nurseries that bring it.
 */
export default async function CityPage(props: PageProps<"/delivery/[city]">) {
  const { city } = await props.params;
  const market = await servedMarket(city);
  if (!market) notFound();
  const { coverage } = market;

  const { data: listed } = await getProducts({
    status: "PUBLISHED",
    available: await catalogueVariants(coverage),
    sort: "createdAt",
    limit: 24,
    withTotal: false,
  });
  const [products, ratings] = await Promise.all([
    withMarketPrices(listed, coverage.market?.id),
    getRatingsForProducts(listed.map((p) => p.id)),
  ]);
  const partners = coverage.local.filter((o) => o.type === "PARTNER");
  const days = Math.min(...coverage.local.map((o) => o.etaDaysMin));

  return (
    <div className="pn-container pn-section-tight space-y-8 pb-16">
      <header className="max-w-2xl space-y-3">
        <h1>Plant delivery in {market.name}</h1>
        <p className="text-muted-foreground">
          Delivered by our own delivery people from nurseries in and around {market.name}, usually in{" "}
          {days <= 1 ? "a day" : `${days} days`}. Prices here are {market.name} prices.
        </p>
        {partners.length > 0 && (
          <p className="text-sm">
            Nurseries near you:{" "}
            {partners.map((o, i) => (
              <span key={o.id}>
                {i > 0 && ", "}
                <Link href={`/store/${o.slug}`} className="underline underline-offset-4">
                  {o.name}
                </Link>
              </span>
            ))}
          </p>
        )}
        <Button size="lg" asChild>
          <Link href="/shop">Set your pincode and shop</Link>
        </Button>
      </header>

      <section>
        <h2 className="text-xl">Popular in {market.name}</h2>
        <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} rating={ratings[p.id]} />
          ))}
        </div>
      </section>
    </div>
  );
}

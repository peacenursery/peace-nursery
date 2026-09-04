export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ProductCard } from "@/components/customer/product-card";
import { getCategories } from "@/lib/actions/categories";
import { getFeaturedProducts } from "@/lib/actions/products";
import { resolveCustomerLocation, resolveServiceZone } from "@/lib/location";
import { resolveQuickBadgeAvailability } from "@/lib/delivery-availability";
import { ArrowRight } from "lucide-react";

export default async function HomePage() {
  const [categories, featuredProducts] = await Promise.all([
    getCategories(),
    getFeaturedProducts(),
  ]);

  const location = await resolveCustomerLocation();
  const zone = location
    ? await resolveServiceZone(location.pincode, location.lat, location.lng)
    : null;
  const quickBadgeProductIds = await resolveQuickBadgeAvailability(
    featuredProducts,
    zone
  );

  return (
    <>
      {/* Hero */}
      <section className="bg-pn-cream py-20 md:py-28">
        <div className="pn-container text-center">
          <h1 className="font-display mx-auto max-w-3xl font-semibold">
            Make your space feel alive.
          </h1>
          <p className="mx-auto mt-4 max-w-lg text-lg text-muted-foreground">
            Curated plants, handmade pots, and little things that turn any
            corner into your favourite spot.
          </p>
          <Button size="lg" className="mt-8" asChild>
            <Link href="/shop">
              Browse the shop
              <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
        </div>
      </section>

      {/* Categories */}
      {categories.length > 0 && (
        <section className="py-16">
          <div className="pn-container">
            <h2 className="font-display text-2xl font-semibold md:text-3xl">
              Shop by Category
            </h2>
            <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {categories.map((cat) => (
                <Link key={cat.id} href={`/shop?category=${cat.slug}`}>
                  <Card className="group transition-shadow hover:shadow-md">
                    {cat.image && (
                      <div className="relative aspect-4/3 overflow-hidden rounded-t-xl">
                        <Image
                          src={cat.image}
                          alt={cat.name}
                          fill
                          className="object-cover transition-transform group-hover:scale-105"
                          sizes="(max-width: 640px) 50vw, 25vw"
                        />
                      </div>
                    )}
                    <CardContent className="pt-3">
                      <h3 className="font-medium">{cat.name}</h3>
                      <p className="text-sm text-muted-foreground">
                        {cat._count.products}{" "}
                        {cat._count.products === 1 ? "product" : "products"}
                      </p>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Featured Products */}
      {featuredProducts.length > 0 && (
        <section className="bg-pn-cream/50 py-16">
          <div className="pn-container">
            <div className="flex items-end justify-between">
              <h2 className="font-display text-2xl font-semibold md:text-3xl">
                Featured Picks
              </h2>
              <Button variant="link" asChild>
                <Link href="/shop?featured=true">
                  View all <ArrowRight data-icon="inline-end" />
                </Link>
              </Button>
            </div>
            <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {featuredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  quickAvailable={quickBadgeProductIds.has(product.id)}
                />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}

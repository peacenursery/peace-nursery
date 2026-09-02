export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getWishlist } from "@/lib/actions/wishlist";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PriceDisplay } from "@/components/customer/price-display";
import { WishlistRemoveButton } from "@/components/customer/wishlist-remove-button";
import { Heart } from "lucide-react";

export const metadata = { title: "My Wishlist" };

export default async function WishlistPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const items = await getWishlist();

  if (items.length === 0) {
    return (
      <section className="py-20">
        <div className="pn-container flex flex-col items-center text-center">
          <Heart className="size-16 text-muted-foreground" />
          <h1 className="font-display mt-4 text-2xl font-semibold">
            Your wishlist is empty
          </h1>
          <p className="mt-2 text-muted-foreground">
            Save plants you love and come back to them later.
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
      <div className="pn-container max-w-4xl">
        <h1 className="font-display text-3xl font-semibold">My Wishlist</h1>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const product = item.product;
            const variant = product.variants[0];
            const media = product.media[0];
            const price = variant ? Number(variant.price) : 0;

            return (
              <Card key={item.id} className="overflow-hidden">
                <Link
                  href={`/shop/${product.slug}`}
                  className="relative block aspect-square bg-muted"
                >
                  {media ? (
                    <Image
                      src={media.url}
                      alt={product.name}
                      fill
                      className="object-cover"
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-muted-foreground">
                      No image
                    </div>
                  )}
                </Link>
                <CardContent className="space-y-2 pt-3">
                  <Link href={`/shop/${product.slug}`}>
                    <h3 className="text-sm font-medium leading-snug line-clamp-2">
                      {product.name}
                    </h3>
                  </Link>
                  {variant && <PriceDisplay price={price} className="text-sm" />}
                  <div className="flex gap-2">
                    <Button size="sm" asChild className="flex-1">
                      <Link href={`/shop/${product.slug}`}>View</Link>
                    </Button>
                    <WishlistRemoveButton productId={product.id} />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}

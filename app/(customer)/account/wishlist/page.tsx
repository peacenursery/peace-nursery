export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getWishlist } from "@/lib/actions/wishlist";
import { Button } from "@/components/ui/button";
import { PriceDisplay } from "@/components/customer/price-display";
import { WishlistRemoveButton } from "@/components/customer/wishlist-remove-button";
import { LeafMark } from "@/components/shared/leaf-mark";

export const metadata = { title: "My Wishlist" };

export default async function WishlistPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const items = await getWishlist();

  return (
    <div>
      <p className="pn-eyebrow text-pn-green-700">Wishlist</p>
      <h1 className="mt-3">Saved for later</h1>

      {items.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-3xl border border-dashed border-border py-16 text-center">
          <LeafMark className="size-10 text-pn-sage-400" strokeWidth={1.25} />
          <p className="mt-4 text-lg">Nothing saved yet</p>
          <p className="mt-1 max-w-xs text-sm text-muted-foreground">
            Tap the heart on anything in the shop and we will tell you if the
            price drops or it comes back in stock.
          </p>
          <Button size="lg" className="mt-6" asChild>
            <Link href="/shop">Browse the shop</Link>
          </Button>
        </div>
      ) : (
        <ul className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          {items.map((item) => {
            const product = item.product;
            const variant = product.variants[0];
            const media = product.media[0];

            return (
              <li
                key={item.id}
                className="flex flex-col rounded-2xl bg-pn-ivory p-2 ring-1 ring-foreground/8"
              >
                <Link
                  href={`/shop/${product.slug}`}
                  className="pn-arch group relative block aspect-4/5 bg-pn-sage-100"
                >
                  {media ? (
                    <Image
                      src={media.url}
                      alt={product.name}
                      fill
                      className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      sizes="(max-width: 768px) 50vw, 25vw"
                    />
                  ) : (
                    <span className="flex h-full items-center justify-center text-pn-sage-400">
                      <LeafMark className="size-8" />
                    </span>
                  )}
                </Link>

                <div className="flex flex-1 flex-col gap-1 px-2 pt-3 pb-2">
                  <Link href={`/shop/${product.slug}`}>
                    <h2 className="line-clamp-2 text-sm leading-snug font-medium">
                      {product.name}
                    </h2>
                  </Link>
                  {variant && (
                    <PriceDisplay price={Number(variant.price)} className="mt-1" />
                  )}
                  <div className="mt-auto pt-3">
                    <WishlistRemoveButton productId={product.id} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

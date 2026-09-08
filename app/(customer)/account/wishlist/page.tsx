export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { EmptyState } from "@/components/customer/empty-state";
import Image from "next/image";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getWishlist } from "@/lib/actions/wishlist";
import { PriceDisplay } from "@/components/customer/price-display";
import { WishlistRemoveButton } from "@/components/customer/wishlist-remove-button";
import { AddToCartButton } from "@/components/customer/add-to-cart-button";
import { LeafMark } from "@/components/shared/leaf-mark";

export const metadata = { title: "My Wishlist" };

export default async function WishlistPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const items = await getWishlist();

  return (
    <div>
      <p className="pn-eyebrow text-pn-green-700">Wishlist</p>
      <h1 className="mt-3">
        Saved for later
      </h1>
      {items.length > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">
          {items.length} {items.length === 1 ? "plant" : "plants"} saved. We
          will tell you if the price drops or one comes back in stock.
        </p>
      )}

      {items.length === 0 ? (
        <EmptyState
          className="mt-8"
          title="Saved for later, saved for never"
          body="Tap the heart on anything in the shop and we will tell you if the price drops or it comes back in stock."
          action={{ href: "/shop", label: "Browse the shop" }}
        />
      ) : (
        /* Same card shape as the shop grid — a saved plant should not look
           like a different kind of object from the one on the listing page. */
        <ul className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-3">
          {items.map((item) => {
            const product = item.product;
            const variant = product.variants[0];
            const media = product.media[0];

            return (
              <li
                key={item.id}
                className="pn-card group flex flex-col overflow-hidden transition-shadow hover:shadow-pn-md"
              >
                <div className="relative aspect-square bg-pn-sage-100">
                  <Link
                    href={`/shop/${product.slug}`}
                    className="block size-full"
                  >
                    {media ? (
                      <Image
                        src={media.url}
                        alt={product.name}
                        fill
                        className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                        sizes="(max-width: 768px) 50vw, 33vw"
                      />
                    ) : (
                      <span className="flex h-full items-center justify-center text-pn-sage-400">
                        <LeafMark className="size-10" />
                      </span>
                    )}
                  </Link>

                  {/* Sits on the image, out of the way of the buy action —
                      removing is the rarer intent of the two. */}
                  <div className="absolute top-3 right-3">
                    <WishlistRemoveButton productId={product.id} />
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <Link href={`/shop/${product.slug}`}>
                    <h2 className="truncate text-base font-semibold">
                      {product.name}
                    </h2>
                  </Link>

                  {product.shortDescription && (
                    <p className="mt-1 truncate text-sm text-pn-green-700">
                      {product.shortDescription}
                    </p>
                  )}

                  {variant && (
                    <>
                      <PriceDisplay
                        price={Number(variant.price)}
                        comparePrice={
                          variant.comparePrice
                            ? Number(variant.comparePrice)
                            : undefined
                        }
                        className="mt-3"
                      />
                      {/* The whole point of a saved list is to come back and
                          buy — so the buy action is here, not one page away. */}
                      <div className="mt-4">
                        <AddToCartButton
                          variantId={variant.id}
                          className="w-full"
                        />
                      </div>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

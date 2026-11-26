export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { EmptyState } from "@/components/customer/empty-state";
import Image from "next/image";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getWishlist, getWishlistCount } from "@/lib/actions/wishlist";
import { ACCOUNT_ITEMS_PER_PAGE } from "@/lib/constants";
import { pageSlice } from "@/lib/validation";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { PriceDisplay } from "@/components/customer/price-display";
import { WishlistRemoveButton } from "@/components/customer/wishlist-remove-button";
import { AddToCartButton } from "@/components/customer/add-to-cart-button";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";

export const metadata = { title: "My Wishlist" };

export default async function WishlistPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const search = await props.searchParams;
  const at = pageSlice(search.page, ACCOUNT_ITEMS_PER_PAGE);
  const [items, total] = await Promise.all([getWishlist(at.page), getWishlistCount()]);

  return (
    <div>
      <h1>
        Saved for later
      </h1>
      {total > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">
          {total} {total === 1 ? "plant" : "plants"} saved. We
          will tell you if the price drops or one comes back in stock.
        </p>
      )}

      {total === 0 ? (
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
                        className="object-cover duration-500"
                        sizes="(max-width: 768px) 50vw, 33vw"
                      />
                    ) : (
                      <ImagePlaceholder label="Product photo" />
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
      {total > 0 && (
        <AdminPagination page={at.page} totalPages={at.pages(total)} total={total} pathname="/account/wishlist" searchParams={search} noun={["plant", "plants"]} />
      )}
    </div>
  );
}

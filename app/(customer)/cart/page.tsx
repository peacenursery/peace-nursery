export const dynamic = "force-dynamic";

import Image from "next/image";
import Link from "next/link";
import { Check, Truck, Zap } from "lucide-react";
import { getCart } from "@/lib/actions/cart";
import { calculateCartTotal } from "@/lib/actions/commerce";
import { Button } from "@/components/ui/button";
import { CartItemControls } from "@/components/customer/cart-item-controls";
import { PriceDisplay } from "@/components/customer/price-display";
import { CouponInput } from "@/components/customer/coupon-input";
import { LeafMark } from "@/components/shared/leaf-mark";

export const metadata = { title: "Cart" };

export default async function CartPage() {
  const cart = await getCart();
  const items = cart?.items ?? [];

  if (items.length === 0) {
    return (
      <div className="pn-container py-20 md:py-28">
        <div className="mx-auto flex max-w-md flex-col items-center rounded-3xl border border-dashed border-border py-16 text-center">
          {/* An empty planter waiting for a plant, not a sad crossed-out
              trolley — the asset prompt's own empty-state direction. */}
          <span className="pn-arch flex size-24 items-end justify-center bg-pn-sage-100 pb-4 text-pn-sage-400">
            <LeafMark className="size-8" strokeWidth={1.25} />
          </span>
          <h1 className="mt-6 text-2xl">Nothing in the cart yet</h1>
          <p className="mt-2 max-w-xs text-sm text-muted-foreground">
            Pick something out and it will wait for you here.
          </p>
          <Button size="lg" className="mt-6" asChild>
            <Link href="/shop">Browse the shop</Link>
          </Button>
        </div>
      </div>
    );
  }

  const checkout = await calculateCartTotal();
  const subtotal =
    checkout?.subtotal ??
    items.reduce(
      (sum, item) => sum + Number(item.variant.price) * item.quantity,
      0
    );

  const isQuick = cart?.commerceMode === "QUICK";
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const freeDeliveryProgress =
    checkout?.freeDeliveryThreshold != null &&
    checkout.amountToFreeDelivery != null &&
    checkout.amountToFreeDelivery > 0
      ? Math.min(
          100,
          Math.max(
            0,
            ((checkout.freeDeliveryThreshold - checkout.amountToFreeDelivery) /
              checkout.freeDeliveryThreshold) *
              100
          )
        )
      : null;

  return (
    <div className="pn-container py-10 md:py-16">
      <p className="pn-eyebrow text-pn-green-700">Your cart</p>
      <h1 className="mt-3">
        {itemCount} {itemCount === 1 ? "thing" : "things"} on the way to you
      </h1>

      {/* One cart, one mode — `cart.commerceMode` is a property of the cart,
          not of a line. Stating which one is running is the honest version of
          grouping lines by delivery speed, which the architecture cannot do. */}
      <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-pn-sage-100 px-3.5 py-1.5 text-sm">
        {isQuick ? (
          <>
            <Zap className="size-4 text-pn-green-700" aria-hidden />
            This is a Quick order — everything in it comes from the local
            nursery together.
          </>
        ) : (
          <>
            <Truck className="size-4 text-pn-green-700" aria-hidden />
            This is a standard order — everything in it ships together.
          </>
        )}
      </p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_22rem] lg:gap-12">
        <ul className="space-y-3">
          {items.map((item) => {
            const product = item.variant.product;
            const image = product.media[0];

            return (
              <li
                key={item.id}
                className="flex gap-4 rounded-2xl bg-pn-ivory p-3 ring-1 ring-foreground/8"
              >
                {/* Not a second link to the same place: the product name
                    below already goes there, and a duplicate link is noise in
                    the tab order and the accessibility tree. */}
                <div className="pn-arch relative size-24 shrink-0 bg-pn-sage-100">
                  {image ? (
                    <Image
                      src={image.url}
                      alt=""
                      fill
                      className="object-cover"
                      sizes="96px"
                    />
                  ) : (
                    <span className="flex h-full items-center justify-center text-pn-sage-400">
                      <LeafMark className="size-6" />
                    </span>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/shop/${product.slug}`}
                      className="font-medium hover:underline"
                    >
                      {product.name}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {item.variant.name}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <CartItemControls itemId={item.id} quantity={item.quantity} />
                    <PriceDisplay
                      price={Number(item.variant.price) * item.quantity}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <aside className="h-fit rounded-2xl bg-pn-ivory p-6 ring-1 ring-foreground/8 lg:sticky lg:top-32">
          <h2 className="text-lg">Summary</h2>

          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd>
                <PriceDisplay price={subtotal} />
              </dd>
            </div>

            {checkout && checkout.promotionDiscount > 0 && (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Offer applied</dt>
                <dd className="text-pn-green-700">
                  −<PriceDisplay price={checkout.promotionDiscount} />
                </dd>
              </div>
            )}

            {checkout && checkout.couponDiscount > 0 && (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Coupon</dt>
                <dd className="text-pn-green-700">
                  −<PriceDisplay price={checkout.couponDiscount} />
                </dd>
              </div>
            )}

            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Delivery</dt>
              <dd>
                {checkout ? (
                  checkout.freeDelivery ? (
                    // Icon and word, never colour alone (Guide §27).
                    <span className="inline-flex items-center gap-1.5 text-pn-green-700">
                      <Check className="size-4" aria-hidden />
                      Free
                    </span>
                  ) : checkout.deliveryFee > 0 ? (
                    <PriceDisplay price={checkout.deliveryFee} />
                  ) : (
                    <span className="text-muted-foreground">
                      Worked out at checkout
                    </span>
                  )
                ) : (
                  <span className="text-muted-foreground">
                    Worked out at checkout
                  </span>
                )}
              </dd>
            </div>
          </dl>

          {/* `checkout.deliveryFee` above is already the FINAL fee (post
              delivery-rule discount, per lib/commerce/checkout.ts) — a separate
              "Delivery Discount" line here would double-count it. Do not re-add
              one without switching the Delivery line back to the base fee. */}

          {freeDeliveryProgress !== null && (
            <div className="mt-5 rounded-xl bg-pn-sage-100 p-4">
              <p className="text-sm">
                <span className="font-semibold">
                  ₹{checkout!.amountToFreeDelivery!.toFixed(0)}
                </span>{" "}
                more and delivery is on us.
              </p>
              <div
                className="mt-3 h-2 w-full overflow-hidden rounded-full bg-pn-sage-200"
                role="progressbar"
                aria-valuenow={Math.round(freeDeliveryProgress)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Progress towards free delivery"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-500"
                  style={{ width: `${freeDeliveryProgress}%` }}
                />
              </div>
            </div>
          )}

          <div className="mt-6 border-t border-border pt-5">
            <CouponInput appliedCoupon={checkout?.couponCode} />
          </div>

          <div className="mt-6 flex items-baseline justify-between border-t border-border pt-5">
            <span className="font-medium">Total</span>
            <PriceDisplay
              price={checkout?.grandTotal ?? subtotal}
              size="lg"
            />
          </div>

          <Button className="mt-5 w-full" size="lg" asChild>
            <Link
              href={
                checkout?.couponCode
                  ? `/checkout?coupon=${checkout.couponCode}`
                  : "/checkout"
              }
            >
              Checkout
            </Link>
          </Button>
        </aside>
      </div>
    </div>
  );
}

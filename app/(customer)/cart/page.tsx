export const dynamic = "force-dynamic";

import Image from "next/image";
import Link from "next/link";
import { getCart } from "@/lib/actions/cart";
import { calculateCartTotal } from "@/lib/actions/commerce";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { CartItemControls } from "@/components/customer/cart-item-controls";
import { PriceDisplay } from "@/components/customer/price-display";
import { CouponInput } from "@/components/customer/coupon-input";
import { ShoppingCart, Truck } from "lucide-react";

export const metadata = { title: "Cart" };

export default async function CartPage() {
  const cart = await getCart();
  const items = cart?.items ?? [];

  if (items.length === 0) {
    return (
      <section className="py-20">
        <div className="pn-container flex flex-col items-center text-center">
          <ShoppingCart className="size-16 text-muted-foreground" />
          <h1 className="font-display mt-4 text-2xl font-semibold">
            Your cart is empty
          </h1>
          <p className="mt-2 text-muted-foreground">
            Looks like you haven&apos;t added anything yet.
          </p>
          <Button className="mt-6" asChild>
            <Link href="/shop">Start shopping</Link>
          </Button>
        </div>
      </section>
    );
  }

  const checkout = await calculateCartTotal();
  const subtotal = checkout?.subtotal ?? items.reduce(
    (sum, item) => sum + Number(item.variant.price) * item.quantity,
    0
  );

  return (
    <section className="py-8">
      <div className="pn-container">
        <h1 className="font-display text-3xl font-semibold">Your Cart</h1>

        <div className="mt-8 grid gap-8 lg:grid-cols-3">
          {/* Cart items */}
          <div className="space-y-4 lg:col-span-2">
            {items.map((item) => {
              const product = item.variant.product;
              const image = product.media[0];

              return (
                <Card key={item.id}>
                  <CardContent className="flex gap-4">
                    <div className="relative size-20 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {image ? (
                        <Image
                          src={image.url}
                          alt={product.name}
                          fill
                          className="object-cover"
                          sizes="80px"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                          No img
                        </div>
                      )}
                    </div>
                    <div className="flex flex-1 flex-col justify-between">
                      <div>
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
                      <div className="flex items-end justify-between">
                        <CartItemControls
                          itemId={item.id}
                          quantity={item.quantity}
                        />
                        <PriceDisplay
                          price={Number(item.variant.price) * item.quantity}
                          className="text-sm"
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Summary */}
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Order Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  Subtotal ({items.length}{" "}
                  {items.length === 1 ? "item" : "items"})
                </span>
                <PriceDisplay price={subtotal} />
              </div>

              {checkout && checkout.promotionDiscount > 0 && (
                <div className="flex justify-between text-sm text-green-600">
                  <span>Promotion Discount</span>
                  <span>-<PriceDisplay price={checkout.promotionDiscount} /></span>
                </div>
              )}

              {checkout && checkout.couponDiscount > 0 && (
                <div className="flex justify-between text-sm text-green-600">
                  <span>Coupon Discount</span>
                  <span>-<PriceDisplay price={checkout.couponDiscount} /></span>
                </div>
              )}

              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Delivery</span>
                {checkout ? (
                  checkout.freeDelivery ? (
                    <Badge variant="secondary" className="gap-1 text-green-600">
                      <Truck className="size-3" /> FREE
                    </Badge>
                  ) : checkout.deliveryFee > 0 ? (
                    <PriceDisplay price={checkout.deliveryFee} />
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      Calculated at checkout
                    </span>
                  )
                ) : (
                  <span className="text-sm text-muted-foreground">
                    Calculated at checkout
                  </span>
                )}
              </div>

              {/* Note: `checkout.deliveryFee` above is already the FINAL fee
                  (post delivery-rule discount, per lib/commerce/checkout.ts)
                  -- a separate "Delivery Discount" line here would double-
                  count the discount, since it's already baked into the
                  number shown. Do not re-add one without also switching the
                  Delivery line back to the base fee. */}

              {checkout && checkout.amountToFreeDelivery != null && checkout.amountToFreeDelivery > 0 && (
                <div className="rounded-md bg-muted/50 p-3 text-sm">
                  <p className="text-muted-foreground">
                    Add{" "}
                    <span className="font-semibold text-foreground">
                      ₹{checkout.amountToFreeDelivery.toFixed(0)}
                    </span>{" "}
                    more for <span className="font-semibold text-green-600">FREE delivery</span>
                  </p>
                  {checkout.freeDeliveryThreshold != null && (
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-green-500 transition-all"
                        style={{
                          width: `${Math.min(100, ((checkout.freeDeliveryThreshold - checkout.amountToFreeDelivery) / checkout.freeDeliveryThreshold) * 100)}%`,
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

              <Separator />

              <CouponInput appliedCoupon={checkout?.couponCode} />

              <Separator />

              <div className="flex justify-between font-semibold">
                <span>Grand Total</span>
                <PriceDisplay
                  price={checkout?.grandTotal ?? subtotal}
                  className="text-base"
                />
              </div>
              <Button className="mt-4 w-full" size="lg" asChild>
                <Link href={checkout?.couponCode ? `/checkout?coupon=${checkout.couponCode}` : "/checkout"}>
                  Proceed to Checkout
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}

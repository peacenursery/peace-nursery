export const dynamic = "force-dynamic";

import Image from "next/image";
import { EmptyState } from "@/components/customer/empty-state";
import Link from "next/link";
import { Check, CircleAlert, Truck } from "lucide-react";
import { auth } from "@/lib/auth";
import { getCart } from "@/lib/actions/cart";
import { buyLines } from "@/lib/cart-context";
import { parseLines } from "@/lib/cart-lines";
import { cartLinesSchema } from "@/lib/validation/checkout";
import { GuestCart } from "@/components/customer/guest-cart";
import { calculateCartTotal, getEligibleCouponsForCart } from "@/lib/actions/commerce";
import { Button } from "@/components/ui/button";
import { CartItemControls } from "@/components/customer/cart-item-controls";
import { PriceDisplay } from "@/components/customer/price-display";
import { CouponInput } from "@/components/customer/coupon-input";
import { AddToCartButton } from "@/components/customer/add-to-cart-button";
import { ASSURANCES, AssuranceList } from "@/components/customer/assurance-list";
import { PotTapered } from "@/components/shared/icons";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import { getPlanterOffers } from "@/lib/planters";
import { inchesOf, matchPlanters } from "@/lib/plant-sizing";

const formatINR = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
import { Reveal, Stagger, StaggerItem } from "@/components/customer/reveal";

export const metadata = { title: "Cart" };

type Line = Pick<
  NonNullable<Awaited<ReturnType<typeof getCart>>>["items"][number],
  "id" | "variantId" | "quantity" | "variant"
>;

export default async function CartPage(props: PageProps<"/cart">) {
  const [session, { coupon: couponParam, buy }] = await Promise.all([auth(), props.searchParams]);
  const coupon = typeof couponParam === "string" ? couponParam : undefined;
  // A visitor's cart is in their browser; GuestCart puts its lines in the URL.
  const guest = !session?.user;
  const lines = (guest && cartLinesSchema.safeParse(buy).data) || undefined;
  const items: Line[] = guest ? (lines ? await buyLines(lines) : []) : ((await getCart())?.items ?? []);
  const gone = [...parseLines(lines ?? "").keys()].filter((id) => !items.some((i) => i.variantId === id));
  const framed = (page: React.ReactNode) =>
    guest ? (
      <GuestCart shown={lines ?? ""} coupon={coupon} gone={gone.join(",")}>
        {page}
      </GuestCart>
    ) : (
      page
    );

  if (items.length === 0) {
    return framed(
      <Reveal className="pn-container pn-section">
        <EmptyState
          className="mx-auto max-w-md"
          titleAs="h1"
          title="Cart khaali hai"
          body="Pick something out and it will wait for you here."
          action={{ href: "/shop", label: "Browse the shop" }}
        />
      </Reveal>
    );
  }

  const isPlantLine = (item: (typeof items)[number]) =>
    item.variant.product.productType?.slug === "plant";
  const hasPlanter = items.some((item) => item.variant.product.productType?.slug === "pot");

  // A planter is offered beside each plant only while the cart holds none:
  // once the customer has chosen one, suggesting another is noise.
  const [checkout, planters, coupons] = await Promise.all([
    calculateCartTotal(coupon, undefined, lines),
    !hasPlanter && items.some(isPlantLine) ? getPlanterOffers(1) : Promise.resolve([]),
    getEligibleCouponsForCart(lines),
  ]);
  // Every code that applied: Peace Nursery's and shops' own (stacked).
  const appliedCodes = [...new Set([...(checkout?.shopCouponCodes ?? []), ...(checkout?.couponCode ? [checkout.couponCode] : [])])].join(",");
  // The engine's unit price is the visitor's city price; the variant's own
  // price is only the national one.
  const unitPrice = (item: (typeof items)[number]) =>
    checkout?.items.find((line) => line.variantId === item.variantId)?.basePrice ??
    Number(item.variant.price);
  // The quote already leaves out lines that can't be delivered here.
  const subtotal =
    checkout?.subtotal ??
    items.reduce(
      (sum, item) => sum + unitPrice(item) * item.quantity,
      0
    );

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  // With a pincode the cart shows the deliveries it will really arrive in
  // (plan §6.3); a line nobody can send there is set apart and blocks
  // checkout until it is removed.
  const plan = checkout?.plan ?? null;
  const reasonFor = new Map(plan?.unavailable.map((u) => [u.variantId, u.reason]) ?? []);
  const sections: Array<{
    key: string;
    title: string | null;
    detail?: string;
    unavailable?: boolean;
    items: typeof items;
  }> =
    plan && (plan.deliveries.length > 1 || plan.unavailable.length > 0)
      ? [
          ...plan.deliveries.map((d, i) => ({
            key: d.key,
            title: `Delivery ${i + 1} of ${plan.deliveries.length}${d.sellerName ? ` · Sold by ${d.sellerName}` : ""}`,
            detail: `${d.arrival} · ${d.fee > 0 ? formatINR(d.fee) : "Free delivery"}`,
            items: items.filter((item) => d.variantIds.includes(item.variantId)),
          })),
          ...(plan.unavailable.length > 0
            ? [
                {
                  key: "unavailable",
                  title: `Can't be delivered to ${plan.pincode}`,
                  detail: "Remove these to check out",
                  unavailable: true,
                  items: items.filter((item) => reasonFor.has(item.variantId)),
                },
              ]
            : []),
        ]
      : [{ key: "all", title: null, items }];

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

  const checkoutQuery = new URLSearchParams({ ...(appliedCodes ? { coupon: appliedCodes } : {}), ...(guest ? { guest: "1" } : {}) });

  return framed(
    <Reveal className="pn-container pn-section-tight relative isolate overflow-x-clip">
      <h1 className="pn-rise">
        {itemCount} {itemCount === 1 ? "thing" : "things"} on the way to you
      </h1>


      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12">
        <div className="space-y-8">
          {sections.map((section) => (
            <section key={section.key} aria-label={section.title ?? undefined}>
              {section.title && (
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className="flex items-center gap-2 text-base">
                    {section.unavailable ? (
                      <CircleAlert className="size-4 text-destructive" aria-hidden />
                    ) : (
                      <Truck className="size-4 text-pn-green-700" aria-hidden />
                    )}
                    {section.title}
                  </h2>
                  {section.detail && (
                    <p className="text-sm text-muted-foreground">{section.detail}</p>
                  )}
                </div>
              )}
              <Stagger className="space-y-3" role="list">
                {section.items.map((item) => {
                  const product = item.variant.product;
                  const image = product.media[0];
                  const planter = isPlantLine(item)
                    ? matchPlanters(planters, inchesOf(item.variant.name))[0]
                    : undefined;

                  return (
                    <StaggerItem key={item.id} className="list-none" role="listitem">
                      <div className="pn-card pn-lift overflow-hidden">
                      <div className="flex gap-4 p-3">
                        <div className="pn-arch relative size-24 shrink-0 overflow-hidden bg-pn-sage-100">
                          {image ? (
                            <Image
                              src={image.url}
                              alt=""
                              fill
                              className="object-cover"
                              sizes="96px"
                            />
                          ) : (
                            <ImagePlaceholder label={`${product.name} photo`} compact />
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
                            {reasonFor.has(item.variantId) && (
                              <p className="mt-1 text-sm text-destructive">
                                Can&apos;t be delivered here ({reasonFor.get(item.variantId)}) — remove it to check out
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <CartItemControls
                              itemId={item.id}
                              quantity={item.quantity}
                              guest={guest}
                            />
                            {reasonFor.has(item.variantId) ? (
                              <span className="text-sm text-muted-foreground">Not in your total</span>
                            ) : (
                              <PriceDisplay price={unitPrice(item) * item.quantity} />
                            )}
                          </div>
                        </div>
                      </div>

                      {planter && (
                        <div className="flex flex-wrap items-center gap-3 border-t border-pn-green-100 bg-pn-green-50 px-4 py-3">
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-inset bg-pn-ivory text-pn-green-700">
                            <PotTapered className="size-6" />
                          </span>
                          <p className="min-w-0 flex-1 text-sm">
                            <span className="block font-semibold">Give it a planter</span>
                            <span className="block text-xs text-muted-foreground">
                              {planter.name}, {planter.variant.name},{" "}
                              <span className="pn-numeric">{formatINR(planter.variant.price)}</span>
                              {item.quantity > 1 && ` each`}
                            </span>
                          </p>
                          <AddToCartButton
                            variantId={planter.variant.id}
                            quantity={item.quantity}
                            size="default"
                            variant="outline"
                            className="min-h-11 bg-pn-ivory"
                          >
                            Add {item.quantity > 1 ? `${item.quantity} planters` : "planter"}
                          </AddToCartButton>
                        </div>
                      )}
                      </div>
                    </StaggerItem>
                  );
                })}
              </Stagger>
            </section>
          ))}
          {plan && plan.deliveries.length > 1 && (
            <p className="text-sm text-muted-foreground">
              Your things come from {plan.deliveries.length} nurseries, so they
              arrive separately. One payment covers all of it.
            </p>
          )}
        </div>

        <aside className="pn-card h-fit p-6 lg:sticky lg:top-32">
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
            <div className="mt-5 rounded-inset bg-pn-sage-100 p-4">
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
            <CouponInput
              key={coupon ?? ""}
              appliedCoupon={appliedCodes || undefined}
              rejected={coupon ? checkout?.rejectedRules.find((r) => r.ruleType === "COUPON_RULE")?.reason : undefined}
              offers={coupons?.eligible}
              buy={lines}
            />
          </div>

          <div className="mt-6 flex items-baseline justify-between border-t border-border pt-5">
            <span className="font-medium">Total</span>
            <PriceDisplay
              price={checkout?.grandTotal ?? subtotal}
              size="lg"
            />
          </div>

          <AssuranceList
            className="mt-5"
            lines={[ASSURANCES.healthy, ASSURANCES.care, ASSURANCES.payment]}
          />

          {reasonFor.size > 0 ? (
            <Button className="mt-5 w-full" size="lg" disabled>
              Remove what can&apos;t be delivered to check out
            </Button>
          ) : (
          <Button className="mt-5 w-full" size="lg" asChild>
            <Link
              href={checkoutQuery.size ? `/checkout?${checkoutQuery}` : "/checkout"}
            >
              Checkout
              <span className="font-normal opacity-85">
                and bring {itemCount === 1 ? "it" : "them"} home
              </span>
            </Link>
          </Button>
          )}
        </aside>
      </div>
    </Reveal>
  );
}

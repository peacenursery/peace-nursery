"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { AddressSelector } from "@/components/customer/address-selector";
import type { NewAddressDefaults } from "@/components/customer/address-form";
import { CheckoutPayment } from "@/components/customer/checkout-payment";
import { PointsRedeem } from "@/components/customer/points-redeem";
import { ChoiceGroup } from "@/components/customer/choice-group";
import {
  GiftCardInput,
  type AppliedGiftCard,
} from "@/components/customer/gift-card-input";
import { PriceDisplay } from "@/components/customer/price-display";
import { ASSURANCES, AssuranceList } from "@/components/customer/assurance-list";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import { Truck, Lock, PackageCheck } from "lucide-react";
import { InlineLoader } from "@/components/ui/loaders";
import { calculateCartTotalForAddress } from "@/lib/actions/commerce";
import { CouponInput } from "@/components/customer/coupon-input";
import { toCheckoutData } from "@/lib/checkout-data";

interface Address {
  id: string;
  label?: string | null;
  name: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

interface CartItem {
  id: string;
  variantId: string;
  quantity: number;
  variant: {
    name: string;
    price: string;
    product: {
      name: string;
      media: { url: string }[];
    };
  };
}

interface CheckoutData {
  /** Unit price per variant, in the customer's city. */
  unitPrices?: Record<string, number>;
  deliveries?: Array<{
    key: string;
    sellerName: string | null;
    arrival: string;
    fee: number;
    variantIds: string[];
  }>;
  unavailable?: Array<{ variantId: string; reason: string }>;
  codAvailable?: boolean;
  /** Products whose nursery doesn't take cash for them. */
  codBlockedBy?: string[];
  subtotal: number;
  promotionDiscount: number;
  couponDiscount: number;
  pointsRedeemed: number;
  pointsDiscount: number;
  maxRedeemablePoints: number;
  pointsBalance: number;
  deliveryFee: number;
  freeDelivery: boolean;
  grandTotal: number;
  couponCode?: string;
}

interface CheckoutClientProps {
  addresses: Address[];
  items: CartItem[];
  checkout: CheckoutData;
  couponCode?: string;
  /** "Buy now": this line is being bought, not the cart. */
  buy?: string;
  // The address (if any) that `checkout` was quoted for on the server, so
  // the client can tell whether the currently selected address already has
  // an up-to-date quote and skip a redundant re-quote on mount.
  initialAddressId?: string;
  addressDefaults: NewAddressDefaults;
}

export function CheckoutClient({
  addresses,
  items,
  checkout,
  couponCode,
  buy,
  initialAddressId,
  addressDefaults,
}: CheckoutClientProps) {
  const router = useRouter();
  const defaultAddr = addresses.find((a) => a.isDefault);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(
    defaultAddr?.id ?? addresses[0]?.id ?? null
  );

  // `checkout` (the prop) is the server-rendered quote for the initially
  // selected address. Whenever the customer picks a different address it
  // must be re-quoted server-side FOR THAT ADDRESS (spec C2) — the cart
  // cookie's location is irrelevant here, and the client must never
  // recompute the fee itself. `quote` is what's actually displayed and
  // handed to CheckoutPayment; it starts as the SSR value so there's no
  // flash of a stale figure on mount.
  const [addressQuote, setQuote] = useState<CheckoutData>(checkout);
  // With no address yet there is nothing to re-quote: the page's own quote
  // is the current one, including a coupon just applied.
  const quote = selectedAddressId ? addressQuote : checkout;

  // What `quote` was actually quoted for. Comparing this against the
  // current selection (during render, not via an effect-driven setState)
  // both tells us whether a spinner is warranted and lets the effect below
  // skip re-fetching a quote the server already produced for us.
  // How many points the customer has asked to spend. A request only — the
  // server re-resolves it against the live ledger on every quote, so this
  // number can never grant more than they hold.
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [chosenMethod, setPaymentMethod] = useState<"ONLINE" | "COD">("ONLINE");
  // Cash on delivery depends on the address and the cart; a choice the new
  // quote no longer allows falls back to paying online.
  const paymentMethod = quote.codAvailable ? chosenMethod : "ONLINE";

  // A gift card pays part of the bill rather than changing it, so it never
  // triggers a re-quote — the total is the same either way. It only changes
  // what is charged, which initiatePayment works out server-side.
  const [giftCard, setGiftCard] = useState<AppliedGiftCard | null>(null);

  const [quotedFor, setQuotedFor] = useState<{
    addressId: string | null;
    couponCode?: string;
    redeemPoints: number;
  }>({ addressId: initialAddressId ?? null, couponCode, redeemPoints: 0 });
  const requoting =
    selectedAddressId !== quotedFor.addressId ||
    couponCode !== quotedFor.couponCode ||
    redeemPoints !== quotedFor.redeemPoints;
  const requestId = useRef(0);

  useEffect(() => {
    if (!selectedAddressId) return;
    if (
      selectedAddressId === quotedFor.addressId &&
      couponCode === quotedFor.couponCode &&
      redeemPoints === quotedFor.redeemPoints
    ) {
      return; // already have a server quote for this address + coupon + points
    }

    const id = ++requestId.current;
    calculateCartTotalForAddress(selectedAddressId, couponCode, redeemPoints, buy).then(
      (result) => {
        if (requestId.current !== id) return; // superseded by a newer selection
        if (result) setQuote(toCheckoutData(result));
        setQuotedFor({ addressId: selectedAddressId, couponCode, redeemPoints });
      }
    );
  }, [selectedAddressId, couponCode, redeemPoints, buy, quotedFor]);

  const unavailable = new Map(quote.unavailable?.map((u) => [u.variantId, u.reason]) ?? []);
  // One box per delivery once the address is known; lines nobody can send
  // there come last and block paying.
  const boxes =
    quote.deliveries && quote.deliveries.length > 0
      ? [
          ...quote.deliveries.map((d, i, all) => ({
            key: d.key,
            title:
              all.length > 1
                ? `Delivery ${i + 1} of ${all.length}${d.sellerName ? ` · Sold by ${d.sellerName}` : ""}`
                : d.sellerName
                  ? `Sold by ${d.sellerName}`
                  : null,
            detail: `${d.arrival} · ${d.fee > 0 ? `₹${d.fee.toLocaleString("en-IN")} delivery` : "Free delivery"}`,
            items: items.filter((item) => d.variantIds.includes(item.variantId)),
          })),
          ...(unavailable.size > 0
            ? [
                {
                  key: "unavailable",
                  title: "Can't be delivered to this address",
                  detail: buy ? "Choose another address to pay" : "Remove these from your cart to pay",
                  items: items.filter((item) => unavailable.has(item.variantId)),
                },
              ]
            : []),
        ]
      : [{ key: "all", title: null, detail: null, items }];
  const unitPrice = (item: CartItem) => quote.unitPrices?.[item.variantId] ?? Number(item.variant.price);

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_24rem] lg:gap-12">
      {/* Left column */}
      <div className="space-y-6">
        {/* Each step is its own card so the page reads as a short checklist
            rather than one long form — the same three things, more countable. */}
        <section className="pn-card p-5 md:p-6">
          <h2 className="flex items-center gap-2.5 text-lg">
            <Truck className="size-5 text-pn-green-700" aria-hidden />
            Where it goes
          </h2>
          <div className="mt-4">
            <AddressSelector
              addresses={addresses}
              selectedId={selectedAddressId}
              onSelect={setSelectedAddressId}
              onAddressAdded={() => router.refresh()}
              defaults={addressDefaults}
            />
          </div>
        </section>

        <section className="pn-card p-5 md:p-6">
          <h2 className="flex items-center gap-2.5 text-lg">
            <PackageCheck className="size-5 text-pn-green-700" aria-hidden />
            What is in the box
          </h2>
          {boxes.map((box) => (
          <div key={box.key} className="mt-4">
          {box.title && (
            <p className="mb-2 flex flex-wrap justify-between gap-x-3 text-sm">
              <span className="font-medium">{box.title}</span>
              <span className="text-muted-foreground">{box.detail}</span>
            </p>
          )}
          {!box.title && box.detail && (
            <p className="mb-2 text-sm text-muted-foreground">{box.detail}</p>
          )}
          <ul className="space-y-3">
            {box.items.map((item) => {
              const product = item.variant.product;
              const image = product.media[0];

              return (
                <li
                  key={item.id}
                  className="flex items-center gap-4 rounded-inset bg-pn-sage-50 p-3"
                >
                  <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-pn-sage-100">
                    {image ? (
                      <Image
                        src={image.url}
                        alt=""
                        fill
                        className="object-cover"
                        sizes="64px"
                      />
                    ) : (
                      <ImagePlaceholder label={`${product.name} photo`} compact />
                    )}
                  </div>
                  <div className="flex flex-1 flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{product.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {item.variant.name} · {item.quantity}
                        {item.quantity === 1 ? " unit" : " units"}
                      </p>
                      {unavailable.has(item.variantId) && (
                        <p className="text-sm text-destructive">{unavailable.get(item.variantId)}</p>
                      )}
                    </div>
                    {unavailable.has(item.variantId) ? (
                      <span className="text-sm text-muted-foreground">Not in your total</span>
                    ) : (
                      <PriceDisplay price={unitPrice(item) * item.quantity} />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          </div>
          ))}
        </section>
      </div>

      {/* Right column - Summary */}
      <div className="lg:sticky lg:top-32 lg:self-start">
        <aside className="pn-card p-6">
          <h2 className="flex items-center gap-2 text-lg">
            Order summary
            {requoting && <InlineLoader label="Recalculating" className="ml-auto" />}
          </h2>

          <div className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">
                Subtotal ({items.length}{" "}
                {items.length === 1 ? "item" : "items"})
              </span>
              <PriceDisplay price={quote.subtotal} />
            </div>

            {quote.promotionDiscount > 0 && (
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Offer applied</span>
                <span className="text-pn-green-700">
                  −<PriceDisplay price={quote.promotionDiscount} />
                </span>
              </div>
            )}

            {quote.couponDiscount > 0 && (
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">
                  Coupon{quote.couponCode ? ` ${quote.couponCode}` : ""}
                </span>
                <span className="text-pn-green-700">
                  −<PriceDisplay price={quote.couponDiscount} />
                </span>
              </div>
            )}

            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Delivery</span>
              {quote.freeDelivery ? (
                <span className="inline-flex items-center gap-1.5 text-pn-green-700">
                  <Truck className="size-4" aria-hidden />
                  Free
                </span>
              ) : quote.deliveryFee > 0 ? (
                <PriceDisplay price={quote.deliveryFee} />
              ) : (
                <span className="text-muted-foreground">
                  Worked out with your address
                </span>
              )}
            </div>

            {quote.pointsDiscount > 0 && (
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">
                  Peace Points ({quote.pointsRedeemed})
                </span>
                <span className="text-pn-green-700">
                  −<PriceDisplay price={quote.pointsDiscount} />
                </span>
              </div>
            )}
          </div>

          <div className="mt-5 space-y-3 border-t border-border pt-5">
            {/* Coupons are entered in the cart, which "Buy now" skips. */}
            {buy && <CouponInput appliedCoupon={quote.couponDiscount > 0 ? couponCode : undefined} buy={buy} />}
            <GiftCardInput
              applied={giftCard}
              onChange={setGiftCard}
              disabled={requoting}
            />

            {giftCard && (
              <p className="text-xs text-muted-foreground">
                Up to ₹
                {Math.min(giftCard.balance, quote.grandTotal).toLocaleString("en-IN")}{" "}
                of this order will be paid by gift card. Anything left is
                charged as usual.
              </p>
            )}

            <PointsRedeem
              balance={quote.pointsBalance}
              maxRedeemable={quote.maxRedeemablePoints}
              applied={quote.pointsRedeemed}
              onChange={setRedeemPoints}
              disabled={requoting}
            />
          </div>

          <div className="mt-5 flex items-baseline justify-between border-t border-border pt-5">
            <span className="font-medium">Total</span>
            <PriceDisplay price={quote.grandTotal} size="lg" />
          </div>

          <AssuranceList
            className="mt-5"
            lines={[ASSURANCES.healthy, ASSURANCES.care]}
          />

          <div className="mt-5">
            {!quote.codAvailable && (quote.codBlockedBy?.length ?? 0) > 0 && (
              <p className="mb-4 rounded-lg bg-pn-sage-100 px-3 py-2 text-xs text-muted-foreground">
                Cash on delivery isn&apos;t available for {quote.codBlockedBy!.join(", ")}: its nursery takes online payment
                only. Remove it to pay in cash.
              </p>
            )}
            {quote.codAvailable && (
              <ChoiceGroup
                className="mb-4"
                label="Pay with"
                value={paymentMethod}
                onChange={(v) => setPaymentMethod(v as "ONLINE" | "COD")}
                options={[
                  { value: "ONLINE", label: "UPI / Card / Netbanking" },
                  { value: "COD", label: "Cash on delivery" },
                ]}
              />
            )}
            <CheckoutPayment
              addressId={selectedAddressId}
              couponCode={couponCode}
              buy={buy}
              redeemPoints={quote.pointsRedeemed}
              giftCardCode={giftCard?.code}
              total={quote.grandTotal}
              disabled={requoting || unavailable.size > 0}
              paymentMethod={paymentMethod}
              onPriceChanged={() => setQuotedFor({ addressId: null, couponCode, redeemPoints })}
            />

            {paymentMethod === "COD" ? (
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Pay in cash or UPI to the delivery partner when it arrives.
              </p>
            ) : (
            <>
            {/* Card details are entered inside Cashfree's own checkout, never
                in this page's DOM — so this line is a statement of fact about
                where the number goes, not decoration. */}
            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <Lock className="size-3" aria-hidden />
              Card details go straight to Cashfree, never to us.
            </p>
            </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

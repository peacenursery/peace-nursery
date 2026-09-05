"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { AddressSelector } from "@/components/customer/address-selector";
import { CheckoutPayment } from "@/components/customer/checkout-payment";
import { PointsRedeem } from "@/components/customer/points-redeem";
import {
  GiftCardInput,
  type AppliedGiftCard,
} from "@/components/customer/gift-card-input";
import { PriceDisplay } from "@/components/customer/price-display";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Truck, Loader2 } from "lucide-react";
import { calculateCartTotalForAddress } from "@/lib/actions/commerce";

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
  // The address (if any) that `checkout` was quoted for on the server, so
  // the client can tell whether the currently selected address already has
  // an up-to-date quote and skip a redundant re-quote on mount.
  initialAddressId?: string;
}

export function CheckoutClient({
  addresses,
  items,
  checkout,
  couponCode,
  initialAddressId,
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
  const [quote, setQuote] = useState<CheckoutData>(checkout);

  // What `quote` was actually quoted for. Comparing this against the
  // current selection (during render, not via an effect-driven setState)
  // both tells us whether a spinner is warranted and lets the effect below
  // skip re-fetching a quote the server already produced for us.
  // How many points the customer has asked to spend. A request only — the
  // server re-resolves it against the live ledger on every quote, so this
  // number can never grant more than they hold.
  const [redeemPoints, setRedeemPoints] = useState(0);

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
    calculateCartTotalForAddress(selectedAddressId, couponCode, redeemPoints).then(
      (result) => {
        if (requestId.current !== id) return; // superseded by a newer selection
        if (result) setQuote(result);
        setQuotedFor({ addressId: selectedAddressId, couponCode, redeemPoints });
      }
    );
  }, [selectedAddressId, couponCode, redeemPoints, quotedFor]);

  return (
    <div className="grid gap-8 lg:grid-cols-3">
      {/* Left column */}
      <div className="space-y-8 lg:col-span-2">
        <div>
          <h2 className="font-display text-xl font-semibold">
            Delivery Address
          </h2>
          <div className="mt-4">
            <AddressSelector
              addresses={addresses}
              selectedId={selectedAddressId}
              onSelect={setSelectedAddressId}
              onAddressAdded={() => router.refresh()}
            />
          </div>
        </div>

        <div>
          <h2 className="font-display text-xl font-semibold">Order Items</h2>
          <div className="mt-4 space-y-3">
            {items.map((item) => {
              const product = item.variant.product;
              const image = product.media[0];

              return (
                <Card key={item.id}>
                  <CardContent className="flex gap-4">
                    <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {image ? (
                        <Image
                          src={image.url}
                          alt={product.name}
                          fill
                          className="object-cover"
                          sizes="64px"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                          No img
                        </div>
                      )}
                    </div>
                    <div className="flex flex-1 items-center justify-between">
                      <div>
                        <p className="font-medium">{product.name}</p>
                        <p className="text-sm text-muted-foreground">
                          {item.variant.name}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Qty: {item.quantity}
                        </p>
                      </div>
                      <PriceDisplay
                        price={Number(item.variant.price) * item.quantity}
                        className="text-sm"
                      />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right column - Summary */}
      <div className="lg:sticky lg:top-24 lg:self-start">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              Price Summary
              {requoting && (
                <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">
                Subtotal ({items.length}{" "}
                {items.length === 1 ? "item" : "items"})
              </span>
              <PriceDisplay price={quote.subtotal} />
            </div>

            {quote.promotionDiscount > 0 && (
              <div className="flex justify-between text-sm text-green-600">
                <span>Promotion Discount</span>
                <span>
                  -<PriceDisplay price={quote.promotionDiscount} />
                </span>
              </div>
            )}

            {quote.couponDiscount > 0 && (
              <div className="flex justify-between text-sm text-green-600">
                <span>Coupon Discount</span>
                <span>
                  -<PriceDisplay price={quote.couponDiscount} />
                </span>
              </div>
            )}

            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Delivery</span>
              {quote.freeDelivery ? (
                <Badge variant="secondary" className="gap-1 text-green-600">
                  <Truck className="size-3" /> FREE
                </Badge>
              ) : quote.deliveryFee > 0 ? (
                <PriceDisplay price={quote.deliveryFee} />
              ) : (
                <span className="text-sm text-muted-foreground">--</span>
              )}
            </div>

            {quote.couponCode && (
              <>
                <Separator />
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Applied Coupon:</span>
                  <Badge variant="outline">{quote.couponCode}</Badge>
                </div>
              </>
            )}

            {quote.pointsDiscount > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  Peace Points ({quote.pointsRedeemed})
                </span>
                <span className="text-green-600">
                  -<PriceDisplay price={quote.pointsDiscount} />
                </span>
              </div>
            )}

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

            <Separator />

            <div className="flex justify-between font-semibold">
              <span>Grand Total</span>
              <PriceDisplay price={quote.grandTotal} className="text-base" />
            </div>

            <CheckoutPayment
              addressId={selectedAddressId}
              couponCode={couponCode}
              redeemPoints={quote.pointsRedeemed}
              giftCardCode={giftCard?.code}
              total={quote.grandTotal}
              disabled={requoting}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

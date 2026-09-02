"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { AddressSelector } from "@/components/customer/address-selector";
import { CheckoutPayment } from "@/components/customer/checkout-payment";
import { PriceDisplay } from "@/components/customer/price-display";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Truck } from "lucide-react";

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
}

export function CheckoutClient({
  addresses,
  items,
  checkout,
  couponCode,
}: CheckoutClientProps) {
  const router = useRouter();
  const defaultAddr = addresses.find((a) => a.isDefault);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(
    defaultAddr?.id ?? addresses[0]?.id ?? null
  );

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
            <CardTitle>Price Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">
                Subtotal ({items.length}{" "}
                {items.length === 1 ? "item" : "items"})
              </span>
              <PriceDisplay price={checkout.subtotal} />
            </div>

            {checkout.promotionDiscount > 0 && (
              <div className="flex justify-between text-sm text-green-600">
                <span>Promotion Discount</span>
                <span>
                  -<PriceDisplay price={checkout.promotionDiscount} />
                </span>
              </div>
            )}

            {checkout.couponDiscount > 0 && (
              <div className="flex justify-between text-sm text-green-600">
                <span>Coupon Discount</span>
                <span>
                  -<PriceDisplay price={checkout.couponDiscount} />
                </span>
              </div>
            )}

            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Delivery</span>
              {checkout.freeDelivery ? (
                <Badge variant="secondary" className="gap-1 text-green-600">
                  <Truck className="size-3" /> FREE
                </Badge>
              ) : checkout.deliveryFee > 0 ? (
                <PriceDisplay price={checkout.deliveryFee} />
              ) : (
                <span className="text-sm text-muted-foreground">--</span>
              )}
            </div>

            {checkout.couponCode && (
              <>
                <Separator />
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Applied Coupon:</span>
                  <Badge variant="outline">{checkout.couponCode}</Badge>
                </div>
              </>
            )}

            <Separator />

            <div className="flex justify-between font-semibold">
              <span>Grand Total</span>
              <PriceDisplay price={checkout.grandTotal} className="text-base" />
            </div>

            <CheckoutPayment
              addressId={selectedAddressId}
              couponCode={couponCode}
              total={checkout.grandTotal}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

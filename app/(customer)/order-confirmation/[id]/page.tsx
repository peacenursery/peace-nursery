export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrderByIdForCustomer } from "@/lib/actions/orders";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { CheckCircle2, MapPin } from "lucide-react";

export const metadata = { title: "Order Confirmed" };

const formatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export default async function OrderConfirmationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const order = await getOrderByIdForCustomer(id);
  if (!order) notFound();

  const subtotal = Number(order.subtotal);
  const promotionDiscount = Number(order.promotionDiscount);
  const couponDiscount = Number(order.couponDiscount);
  const deliveryFee = Number(order.deliveryFee);
  const deliveryDiscount = Number(order.deliveryDiscount);
  const total = Number(order.total);

  const latestPayment = order.payments[order.payments.length - 1];
  const paymentStatus = latestPayment?.status ?? "UNKNOWN";

  return (
    <section className="py-12">
      <div className="pn-container max-w-2xl">
        {/* Success Header */}
        <div className="flex flex-col items-center text-center">
          <CheckCircle2 className="size-16 text-green-600" />
          <h1 className="font-display mt-4 text-3xl font-semibold">
            Order Confirmed!
          </h1>
          <p className="mt-2 text-muted-foreground">
            Thank you for your order. We&apos;ll start preparing it right away.
          </p>
          <p className="mt-1 font-mono text-sm text-muted-foreground">
            {order.orderNumber}
          </p>
        </div>

        {/* Order Items */}
        <Card className="mt-8">
          <CardHeader>
            <CardTitle>Items Ordered</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {order.items.map((item) => (
              <div key={item.id} className="flex justify-between text-sm">
                <div>
                  <p className="font-medium">{item.name}</p>
                  <p className="text-muted-foreground">Qty: {item.quantity}</p>
                </div>
                <p className="font-medium">
                  {formatter.format(Number(item.effectivePrice) * item.quantity)}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Delivery Address */}
        {order.address && (
          <Card className="mt-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="size-4" />
                Delivery Address
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              <p className="font-medium text-foreground">{order.address.name}</p>
              <p>{order.address.phone}</p>
              <p>
                {order.address.addressLine1}
                {order.address.addressLine2 &&
                  `, ${order.address.addressLine2}`}
              </p>
              <p>
                {order.address.city}, {order.address.state} &mdash;{" "}
                {order.address.pincode}
              </p>
            </CardContent>
          </Card>
        )}

        {/* Price Breakdown */}
        <Card className="mt-4">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Payment Summary</CardTitle>
              <Badge
                variant={
                  paymentStatus === "CAPTURED" ? "default" : "secondary"
                }
              >
                {paymentStatus}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <span>{formatter.format(subtotal)}</span>
            </div>

            {promotionDiscount > 0 && (
              <div className="flex justify-between text-sm text-green-600">
                <span>Promotion Discount</span>
                <span>-{formatter.format(promotionDiscount)}</span>
              </div>
            )}

            {couponDiscount > 0 && (
              <div className="flex justify-between text-sm text-green-600">
                <span>
                  Coupon Discount
                  {order.couponCode && (
                    <Badge variant="outline" className="ml-2 text-xs">
                      {order.couponCode}
                    </Badge>
                  )}
                </span>
                <span>-{formatter.format(couponDiscount)}</span>
              </div>
            )}

            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Delivery Fee</span>
              <span>
                {deliveryFee === 0 ? (
                  <Badge variant="secondary" className="text-green-600">
                    FREE
                  </Badge>
                ) : (
                  formatter.format(deliveryFee)
                )}
              </span>
            </div>

            {deliveryDiscount > 0 && (
              <div className="flex justify-between text-sm text-green-600">
                <span>Delivery Discount</span>
                <span>-{formatter.format(deliveryDiscount)}</span>
              </div>
            )}

            <Separator />

            <div className="flex justify-between font-semibold">
              <span>Total Paid</span>
              <span>{formatter.format(total)}</span>
            </div>
          </CardContent>
        </Card>

        {/* Actions */}
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button asChild>
            <Link href="/shop">Continue Shopping</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/account/orders">View Orders</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

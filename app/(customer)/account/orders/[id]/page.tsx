export const dynamic = "force-dynamic";

import { redirect, notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getOrderByIdForCustomer } from "@/lib/actions/orders";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { PriceDisplay } from "@/components/customer/price-display";
import { OrderStatusTimeline } from "@/components/customer/order-status-timeline";
import { CancelOrderDialog } from "@/components/customer/cancel-order-dialog";
import { ArrowLeft, AlertTriangle, User, Phone } from "lucide-react";
import { ORDER_STATUSES } from "@/lib/constants";

const statusColors: Record<
  string,
  "default" | "secondary" | "outline" | "destructive"
> = {
  PENDING: "outline",
  CONFIRMED: "secondary",
  PROCESSING: "secondary",
  PACKED: "secondary",
  OUT_FOR_DELIVERY: "default",
  DELIVERED: "default",
  CANCELLED: "destructive",
  REFUNDED: "destructive",
};

const paymentStatusColors: Record<
  string,
  "default" | "secondary" | "outline" | "destructive"
> = {
  PENDING: "outline",
  AUTHORIZED: "secondary",
  CAPTURED: "default",
  FAILED: "destructive",
  REFUNDED: "destructive",
};

export async function generateMetadata(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const order = await getOrderByIdForCustomer(id);
  if (!order) return { title: "Order Not Found" };
  return { title: `Order #${order.orderNumber}` };
}

export default async function OrderDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const { id } = await props.params;
  const order = await getOrderByIdForCustomer(id);

  if (!order) notFound();

  const canCancel = [ORDER_STATUSES.PENDING, ORDER_STATUSES.CONFIRMED].includes(
    order.status as (typeof ORDER_STATUSES)["PENDING" | "CONFIRMED"]
  );
  const canReturn = order.status === ORDER_STATUSES.DELIVERED;
  // Who is bringing it. Shown once an operator has named someone and the
  // order is still live — deliveryNotes is deliberately not surfaced here,
  // it is labelled internal in the admin dialog.
  const showDeliveryPerson =
    !!order.deliveryAssignee &&
    order.status !== ORDER_STATUSES.CANCELLED &&
    order.status !== ORDER_STATUSES.REFUNDED;
  const createdAt = new Date(order.createdAt).toLocaleDateString("en-IN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <section className="py-8">
      <div className="pn-container max-w-2xl">
        <Button variant="ghost" size="sm" asChild className="mb-4">
          <Link href="/account/orders">
            <ArrowLeft data-icon="inline-start" />
            Back to Orders
          </Link>
        </Button>

        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-semibold">
              Order #{order.orderNumber}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{createdAt}</p>
          </div>
          <Badge variant={statusColors[order.status] ?? "outline"}>
            {order.status}
          </Badge>
        </div>

        {/* Status Timeline */}
        <Card className="mt-6">
          <CardContent>
            <h2 className="mb-4 font-medium">Order Status</h2>
            <OrderStatusTimeline
              currentStatus={order.status}
              commerceMode={order.commerceMode}
              estimatedDeliveryAt={order.estimatedDeliveryAt?.toISOString()}
            />
          </CardContent>
        </Card>

        {/* Who's delivering */}
        {showDeliveryPerson && (
          <Card className="mt-4">
            <CardContent>
              <h2 className="mb-3 font-medium">Your delivery partner</h2>
              <div className="flex items-center gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <User className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{order.deliveryAssignee}</p>
                  <p className="text-xs text-muted-foreground">
                    {order.status === ORDER_STATUSES.DELIVERED
                      ? "Delivered your order"
                      : "Bringing your order"}
                  </p>
                </div>
                {order.deliveryAssigneePhone && (
                  <Button variant="outline" size="sm" asChild>
                    <a href={`tel:${order.deliveryAssigneePhone}`}>
                      <Phone className="size-4" />
                      Call
                    </a>
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Items */}
        <Card className="mt-4">
          <CardContent>
            <h2 className="mb-4 font-medium">
              Items ({order.items.length})
            </h2>
            <div className="space-y-4">
              {order.items.map((item) => {
                const media = item.variant.product.media[0];
                return (
                  <div key={item.id} className="flex gap-3">
                    <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-muted">
                      {media ? (
                        <Image
                          src={media.url}
                          alt={item.name}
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
                    <div className="flex-1">
                      <p className="text-sm font-medium leading-snug">
                        {item.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Qty: {item.quantity}
                        {Number(item.unitDiscount) > 0 && (
                          <> &middot; Saved ₹{Number(item.unitDiscount)} each</>
                        )}
                      </p>
                    </div>
                    <PriceDisplay
                      price={Number(item.effectivePrice) * item.quantity}
                      comparePrice={
                        Number(item.unitDiscount) > 0
                          ? Number(item.price) * item.quantity
                          : undefined
                      }
                      className="text-sm"
                    />
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Delivery Address */}
        {order.address && (
          <Card className="mt-4">
            <CardContent>
              <h2 className="mb-2 font-medium">Delivery Address</h2>
              <p className="text-sm">{order.address.name}</p>
              <p className="text-sm text-muted-foreground">
                {order.address.addressLine1}
                {order.address.addressLine2 &&
                  `, ${order.address.addressLine2}`}
              </p>
              <p className="text-sm text-muted-foreground">
                {order.address.city}, {order.address.state}{" "}
                {order.address.pincode}
              </p>
              <p className="text-sm text-muted-foreground">
                {order.address.phone}
              </p>
            </CardContent>
          </Card>
        )}

        {/* Price Breakdown */}
        <Card className="mt-4">
          <CardContent>
            <h2 className="mb-3 font-medium">Price Details</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span>₹{Number(order.subtotal)}</span>
              </div>
              {Number(order.promotionDiscount) > 0 && (
                <div className="flex justify-between text-primary">
                  <span>Promotion Discount</span>
                  <span>-₹{Number(order.promotionDiscount)}</span>
                </div>
              )}
              {Number(order.couponDiscount) > 0 && (
                <div className="flex justify-between text-primary">
                  <span>
                    Coupon{order.couponCode && ` (${order.couponCode})`}
                  </span>
                  <span>-₹{Number(order.couponDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">Delivery</span>
                <span>
                  {Number(order.deliveryFee) === 0
                    ? "Free"
                    : `₹${Number(order.deliveryFee)}`}
                </span>
              </div>
              {Number(order.tax) > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tax</span>
                  <span>₹{Number(order.tax)}</span>
                </div>
              )}
              <Separator />
              <div className="flex justify-between font-semibold">
                <span>Total</span>
                <span>₹{Number(order.total)}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Payment Info */}
        {order.payments.length > 0 && (
          <Card className="mt-4">
            <CardContent>
              <h2 className="mb-3 font-medium">Payment</h2>
              {order.payments.map((payment) => (
                <div
                  key={payment.id}
                  className="flex items-center justify-between text-sm"
                >
                  <span className="text-muted-foreground">
                    {payment.method ?? "Online"}
                  </span>
                  <Badge
                    variant={
                      paymentStatusColors[payment.status] ?? "outline"
                    }
                  >
                    {payment.status}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Actions */}
        {(canCancel || canReturn) && (
          <div className="mt-6 flex flex-wrap gap-3">
            {canCancel && (
              <CancelOrderDialog
                orderId={order.id}
                trigger={
                  <Button variant="destructive" size="sm">
                    Cancel Order
                  </Button>
                }
              />
            )}
            {canReturn && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/account/orders/${order.id}/return`}>
                  <AlertTriangle data-icon="inline-start" />
                  Report Issue
                </Link>
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

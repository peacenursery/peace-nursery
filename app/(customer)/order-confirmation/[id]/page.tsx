export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, MapPin } from "lucide-react";
import { getOrderByIdForCustomer } from "@/lib/actions/orders";
import { Button } from "@/components/ui/button";
import { PriceDisplay } from "@/components/customer/price-display";
import { LeafMark } from "@/components/shared/leaf-mark";
import { orderStatusLabel } from "@/lib/constants";

export const metadata = { title: "Order Confirmed" };

const PAYMENT_LABELS: Record<string, string> = {
  PENDING: "Payment pending",
  AUTHORIZED: "Payment authorised",
  CAPTURED: "Paid",
  FAILED: "Payment failed",
  REFUNDED: "Refunded",
};

function Panel({
  title,
  action,
  children,
}: {
  title: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="pn-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-medium">{title}</h2>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default async function OrderConfirmationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const order = await getOrderByIdForCustomer(id);
  if (!order) notFound();

  const deliveryFee = Number(order.deliveryFee);
  const latestPayment = order.payments[order.payments.length - 1];
  const paymentStatus = latestPayment?.status;
  const pickup = order.deliveries.find((d) => d.mode === "PICKUP");
  const code = pickup && ["ACCEPTED", "PREPARING", "READY"].includes(pickup.status) ? order.deliveryOtp : null;

  return (
    <div className="pn-container max-w-2xl pn-section">
      {/* A new leaf, not a green tick — the asset prompt's own success
          direction, and it keeps the one moment of celebration on brand. */}
      <div className="flex flex-col items-center text-center">
        <span className="pn-arch relative flex size-24 items-center justify-center bg-pn-sage-100 text-pn-green-700">
          <LeafMark className="relative size-9" strokeWidth={1.4} />
        </span>

        <p className="pn-eyebrow mt-6 text-pn-green-700">
          {orderStatusLabel(order.status, order.deliveries.some((d) => d.mode === "PICKUP"))}
        </p>
        <h1 className="mt-3">Your order is in</h1>
        <p className="mt-3 max-w-md text-muted-foreground">
          {pickup
            ? code
              ? `Show this code at the counter of ${pickup.outlet?.name ?? "the shop"} to collect it.`
              : `You're collecting this at ${pickup.outlet?.name ?? "the shop"}.`
            : "The nursery will pot it, pack it and we will message you when it leaves."}
        </p>
        {code && (
          <p className="mt-4 rounded-2xl bg-pn-sage-100 px-8 py-4 font-display text-5xl font-semibold tracking-[0.3em]" aria-label={`Pickup code ${code.split("").join(" ")}`}>
            {code}
          </p>
        )}
        <p className="mt-4 font-mono text-sm text-muted-foreground">
          {order.orderNumber}
        </p>
      </div>

      <div className="mt-10 space-y-4">
        <Panel title="What you ordered">
          <ul className="space-y-3 text-sm">
            {order.items.map((item) => (
              <li key={item.id} className="flex justify-between gap-4">
                <span className="min-w-0">
                  <span className="block font-medium">{item.name}</span>
                  <span className="text-muted-foreground">
                    {item.quantity}
                    {item.quantity === 1 ? " unit" : " units"}
                  </span>
                </span>
                <PriceDisplay
                  price={Number(item.effectivePrice) * item.quantity}
                />
              </li>
            ))}
          </ul>
        </Panel>

        {order.address && (
          <Panel
            title={
              <span className="flex items-center gap-2">
                <MapPin className="size-4 text-pn-green-700" aria-hidden />
                Delivering to
              </span>
            }
          >
            <address className="text-sm not-italic">
              <span className="font-medium">{order.address.name}</span>
              <span className="mt-1 block text-muted-foreground">
                {order.address.phone}
                <br />
                {order.address.addressLine1}
                {order.address.addressLine2 &&
                  `, ${order.address.addressLine2}`}
                <br />
                {order.address.city}, {order.address.state} —{" "}
                {order.address.pincode}
              </span>
            </address>
          </Panel>
        )}

        <Panel
          title="What you paid"
          action={
            paymentStatus && (
              <span
                className={
                  paymentStatus === "CAPTURED"
                    ? "inline-flex items-center gap-1.5 text-sm text-pn-green-700"
                    : "text-sm text-muted-foreground"
                }
              >
                {paymentStatus === "CAPTURED" && (
                  <Check className="size-4" aria-hidden />
                )}
                {latestPayment?.method === "COD" && paymentStatus === "PENDING"
                  ? "Cash on delivery"
                  : PAYMENT_LABELS[paymentStatus] ?? paymentStatus}
              </span>
            )
          }
        >
          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd>
                <PriceDisplay price={Number(order.subtotal)} />
              </dd>
            </div>

            {Number(order.promotionDiscount) > 0 && (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Offer applied</dt>
                <dd className="text-pn-green-700">
                  −<PriceDisplay price={Number(order.promotionDiscount)} />
                </dd>
              </div>
            )}

            {Number(order.couponDiscount) > 0 && (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">
                  Coupon{order.couponCode && ` ${order.couponCode}`}
                </dt>
                <dd className="text-pn-green-700">
                  −<PriceDisplay price={Number(order.couponDiscount)} />
                </dd>
              </div>
            )}

            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{pickup ? "Collected at the shop" : "Delivery"}</dt>
              <dd>
                {deliveryFee === 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-pn-green-700">
                    <Check className="size-4" aria-hidden />
                    Free
                  </span>
                ) : (
                  <PriceDisplay price={deliveryFee} />
                )}
              </dd>
            </div>

            {/* order.deliveryFee is already the FINAL fee (post delivery-rule
                discount) — a separate discount line would double-count it
                against the total. See the matching note in cart/page.tsx. */}

            <div className="flex justify-between gap-4 border-t border-border pt-3 font-medium">
              <dt>Total</dt>
              <dd>
                <PriceDisplay price={Number(order.total)} />
              </dd>
            </div>
          </dl>
        </Panel>
      </div>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <Button size="lg" asChild>
          <Link href={`/account/orders/${order.id}`}>{pickup ? "See this order" : "Track this order"}</Link>
        </Button>
        <Button variant="outline" size="lg" asChild>
          <Link href="/shop">Keep browsing</Link>
        </Button>
      </div>
    </div>
  );
}

export const dynamic = "force-dynamic";

import { DeliveryChat } from "@/components/shared/delivery-chat";
import { getDeliveryChatUnread } from "@/lib/actions/delivery-chat";
import { redirect, notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Banknote, ChevronDown, MessageCircle, Phone } from "lucide-react";
import { auth } from "@/lib/auth";
import { getOrderByIdForCustomer } from "@/lib/actions/orders";
import { Button } from "@/components/ui/button";
import { PriceDisplay } from "@/components/customer/price-display";
import { formatDate } from "@/lib/utils";
import { OrderStatusTimeline } from "@/components/customer/order-status-timeline";
import { CancelOrderDialog } from "@/components/customer/cancel-order-dialog";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import {
  deliveryStatusLabel,
  ORDER_STATUSES,
  RETURN_WINDOW_HOURS,
  SELF_CANCELLABLE_DELIVERY_STATUSES,
  SUPPORT_CHAT_ENABLED,
  formatArrival,
} from "@/lib/constants";
import { isPast } from "@/lib/outlet-products";
import { codDuePaise } from "@/lib/deliveries";
import { needsCode, orderHeadline, orderSteps } from "@/lib/order-glance";
import { CodeDigits, OrderSteps } from "@/components/customer/order-glance";

const PAYMENT_LABELS: Record<string, string> = {
  PENDING: "Awaiting payment",
  AUTHORIZED: "Authorised",
  CAPTURED: "Paid",
  FAILED: "Payment failed",
  REFUNDED: "Refunded",
};

export async function generateMetadata(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const order = await getOrderByIdForCustomer(id);
  if (!order) return { title: "Order Not Found" };
  return { title: `Order #${order.orderNumber}` };
}

function Panel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="pn-card p-6">
      <h2 className="text-base font-medium">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default async function OrderDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const { id } = await props.params;
  const order = await getOrderByIdForCustomer(id);

  if (!order) notFound();

  // Self-cancel until an outlet starts packing (plan §9.1): the whole order
  // while every live delivery is still that early, else one delivery at a time.
  const live = order.deliveries.filter((d) => !["CANCELLED", "REJECTED"].includes(d.status));
  const canCancel =
    live.length > 0 &&
    ![ORDER_STATUSES.CANCELLED, ORDER_STATUSES.REFUNDED].includes(order.status as "CANCELLED") &&
    live.every((d) => SELF_CANCELLABLE_DELIVERY_STATUSES.includes(d.status));
  const openComplaint = new Set(order.returnRequests.filter((r) => r.status === "PENDING").map((r) => r.deliveryId));
  // The longest window (7 days); the plants-only 48 hours is checked on submit.
  const reportable = (d: (typeof order.deliveries)[number]) =>
    d.status === "DELIVERED" &&
    !!d.deliveredAt &&
    !openComplaint.has(d.id) &&
    !isPast(new Date(d.deliveredAt.getTime() + RETURN_WINDOW_HOURS.OTHER * 60 * 60 * 1000));

  // Bought in a shop: collected there, never delivered.
  const pickup = order.deliveries.some((d) => d.mode === "PICKUP");

  // One box per delivery (plan §6.3). A rejected delivery is history, not a
  // parcel: its lines either moved to the next one or were dropped, and the
  // dropped ones are shown together as refunded.
  const parcels = order.deliveries.filter((d) => d.status !== "REJECTED");
  const parcelOf = new Set(parcels.map((d) => d.id));
  const dropped = order.items.filter((i) => i.cancelledAt && !(i.deliveryId && parcelOf.has(i.deliveryId)));
  const chatUnread = await getDeliveryChatUnread(parcels.map((d) => d.id));
  const dues = await Promise.all(parcels.map((d) => (d.mode === "PICKUP" || d.status === "AWAITING_PAYMENT" ? 0 : codDuePaise(d.id))));
  const boxes = [
    ...parcels.map((d, index) => {
      const items = order.items.filter((i) => i.deliveryId === d.id);
      const seller = items.some((i) => i.kind === "OUTLET") ? d.outlet?.name : null;
      return {
        key: d.id,
        seller,
        title: `${parcels.length > 1 ? `Delivery ${index + 1} of ${parcels.length}` : d.mode === "PICKUP" ? "Your order" : "Your delivery"}${seller ? ` · Sold by ${seller}` : ""}`,
        status: deliveryStatusLabel(d),
        detail:
          d.status === "DELIVERED" && d.deliveredAt
            ? `${d.mode === "PICKUP" ? "Collected" : "Delivered"} ${d.deliveredAt.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}`
            : d.status === "CANCELLED" || d.status === "AWAITING_PAYMENT"
              ? null
              : d.mode === "PICKUP"
                ? `Collect from ${d.outlet?.name ?? "the shop"}, ${d.outlet?.addressLine1 ?? ""}, ${d.outlet?.city ?? ""}`
                : formatArrival(d.etaDaysMin, d.etaDaysMax, order.createdAt),
        tracking: d.trackingNumber ? `${d.courierName ?? "Courier"} AWB ${d.trackingNumber}` : null,
        // The order's code, for a box a rider will bring, until it's handed over.
        pickup: d.mode === "PICKUP",
        otp: needsCode(d) ? (order.deliveryOtp ?? d.otp) : null,
        // The rider's name and number from pickup until handover: a plain
        // tel: link, no masking — the phone's own dialler does the calling.
        rider: d.riderId && ["READY", "OUT_FOR_DELIVERY", "DELIVERY_FAILED"].includes(d.status) ? d.rider : null,
        // Chat with the rider from pickup until it's handed over.
        onRoad: d.status === "OUT_FOR_DELIVERY",
        chatId: d.riderId && ["READY", "OUT_FOR_DELIVERY", "DELIVERY_FAILED"].includes(d.status) ? d.id : null,
        failed: d.status === "DELIVERY_FAILED" ? d.failReason : null,
        cancelId: !canCancel && SELF_CANCELLABLE_DELIVERY_STATUSES.includes(d.status) ? d.id : null,
        reportId: reportable(d) ? d.id : null,
        complaintOpen: openComplaint.has(d.id),
        due: ["DELIVERED", "CANCELLED"].includes(d.status) ? 0 : dues[index],
        items,
      };
    }),
    ...(dropped.length > 0
      ? [
          {
            key: "dropped",
            seller: null,
            title: "Couldn't be sent",
            status: "Refunded",
            detail: null,
            tracking: null,
            pickup: false,
            otp: null,
            rider: null,
            onRoad: false,
            chatId: null,
            failed: null,
            cancelId: null,
            reportId: null,
            complaintOpen: false,
            due: 0,
            items: dropped,
          },
        ]
      : []),
  ];
  const refunded = order.refunds
    .filter((r) => r.status !== "FAILED")
    .reduce((sum, r) => sum + Number(r.amount), 0);

  const steps = orderSteps(order);
  const timeline = (
    <OrderStatusTimeline
      pickup={pickup}
      currentStatus={order.status}
      estimatedDeliveryAt={order.estimatedDeliveryAt?.toISOString()}
      statusEvents={order.statusEvents.map((event) => ({
        status: event.status,
        createdAt: event.createdAt.toISOString(),
      }))}
    />
  );
  // An order has one code; older ones had one per delivery.
  const codes = boxes.filter((b, i) => b.otp && boxes.findIndex((x) => x.otp === b.otp) === i);
  const withRider = boxes.filter((b) => b.rider);
  const owed = boxes.filter((b) => b.due > 0);
  const failed = boxes.filter((b) => b.failed);

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="lg" asChild className="-ml-3">
          <Link href="/account/orders">
            <ArrowLeft data-icon="inline-start" />
            All orders
          </Link>
        </Button>
        {/* Opens the chat widget on this order's conversation, or starts
            one with the order attached (components/customer/chat-widget). */}
        <Button variant="ghost" size="lg" asChild className="-mr-3">
          <Link href={SUPPORT_CHAT_ENABLED ? `/account/orders/${order.id}?chat=order:${order.id}` : "/services/diagnosis"} scroll={!SUPPORT_CHAT_ENABLED}>
            <MessageCircle data-icon="inline-start" />
            Get help
          </Link>
        </Button>
      </div>

      <h1 className="mt-2">{orderHeadline(order)}</h1>
      <p className="mt-2 text-sm break-words text-muted-foreground">
        Order {order.orderNumber}, placed {formatDate(order.createdAt)}
      </p>
      {failed.map((b) => (
        <p key={b.key} className="mt-2 font-medium text-pn-warning">
          {b.failed}. The nursery will try again.
        </p>
      ))}
      {steps && (
        <div className="mt-5 max-w-xl">
          <OrderSteps {...steps} />
        </div>
      )}

      {/* What you need at the door first, then what you bought. The right
          column spans both rows on a wide screen, and the second row takes the
          slack (`1fr`), so the left side stays together however tall it is. */}
      <div className="mt-6 grid items-start gap-4 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
        <div className="space-y-4">
          {codes.map((b) => (
            <section key={b.key} className="rounded-panel bg-pn-marigold p-5 text-pn-charcoal">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg leading-tight font-bold">{b.pickup ? "Your pickup code" : "Your delivery code"}</h2>
                <CodeDigits code={b.otp!} large />
              </div>
              <p className="mt-3 text-[0.9375rem]">
                {b.pickup
                  ? "Show it at the counter to collect your order."
                  : `Tell it to ${parcels.length === 1 && withRider.length === 1 ? (withRider[0].rider?.name?.split(" ")[0] ?? "the delivery person") : "the delivery person"} at your door. Never on a call.`}
              </p>
            </section>
          ))}

          {(withRider.length > 0 || owed.length > 0) && (
            <section className="pn-card divide-y divide-border px-5">
              {withRider.map((b) => {
                const phone = b.rider?.phone?.replace(/\D/g, "").slice(-10);
                return (
                  <div key={b.key} className="py-5">
                    <h2 className="text-lg leading-snug font-bold break-words">{b.rider?.name ?? "Your delivery person"}</h2>
                    <p className="text-sm text-muted-foreground">
                      {b.onRoad ? "has your order" : "will bring your order"}
                      {parcels.length > 1 && ` (${b.title})`}
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {phone && (
                        <Button variant="outline" size="lg" className="h-12" asChild>
                          <a href={`tel:+91${phone}`} aria-label={`Call ${b.rider?.name ?? "your delivery person"}`}>
                            <Phone data-icon="inline-start" aria-hidden />
                            Call
                          </a>
                        </Button>
                      )}
                      {b.chatId && <DeliveryChat deliveryId={b.chatId} userId={session.user.id!} as="customer" label="Chat" unread={chatUnread[b.chatId] ?? 0} className="h-12 text-[0.9375rem]" />}
                    </div>
                  </div>
                );
              })}
              {owed.length > 0 && (
                <div className="flex items-start gap-3 py-4">
                  <Banknote className="mt-0.5 size-5 shrink-0" aria-hidden />
                  <div>
                    {owed.map((b) => (
                      <p key={b.key}>
                        Keep{" "}
                        <strong>
                          <PriceDisplay price={b.due / 100} />
                        </strong>{" "}
                        ready, cash or UPI{owed.length > 1 && ` (${b.title})`}
                      </p>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {steps ? (
            <details className="group pn-card px-5">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 font-bold [&::-webkit-details-marker]:hidden">
                All updates
                <ChevronDown className="size-5 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="pt-2 pb-4">{timeline}</div>
            </details>
          ) : (
            order.status !== ORDER_STATUSES.PENDING && timeline
          )}
        </div>

        <div className="space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Panel title={`Items (${order.items.length})`}>
            <div className="space-y-5">
            {boxes.map((box) => (
            <div key={box.key}>
            {(boxes.length > 1 || box.tracking || box.pickup || box.seller) && (
              <div className="mb-3 text-sm">
                <p className="font-medium">{box.title}</p>
                <p className="text-muted-foreground">
                  {box.status}
                  {box.detail && ` · ${box.detail}`}
                </p>
                {box.tracking && <p className="text-muted-foreground">{box.tracking}</p>}
              </div>
            )}
            <ul className="space-y-3">
              {box.items.map((item) => {
                const media = item.variant.product.media[0];
                return (
                  <li key={`ship-${item.id}`} className="flex items-center gap-3">
                    <div className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-pn-sage-100">
                      {media ? (
                        <Image
                          src={media.url}
                          alt=""
                          fill
                          className="object-cover"
                          sizes="48px"
                        />
                      ) : (
                        <ImagePlaceholder label="Product photo" compact />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-snug font-medium">{item.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Qty {item.quantity}
                        {item.cancelledAt && " · cancelled, refunded"}
                      </p>
                    </div>
                    <PriceDisplay
                      price={Number(item.effectivePrice) * item.quantity}
                      comparePrice={Number(item.unitDiscount) > 0 ? Number(item.price) * item.quantity : undefined}
                    />
                  </li>
                );
              })}
            </ul>
            {(box.cancelId || box.reportId || box.complaintOpen) && (
              <div className="mt-2 flex flex-wrap gap-3 text-sm">
                {box.cancelId && (
                  <CancelOrderDialog
                    orderId={order.id}
                    deliveryId={box.cancelId}
                    label={box.pickup ? "Cancel this order" : "Cancel this delivery"}
                    link
                  />
                )}
                {box.reportId && (
                  <Link className="text-primary underline" href={`/account/orders/${order.id}/return?delivery=${box.reportId}`}>
                    Something is wrong with it
                  </Link>
                )}
                {box.complaintOpen && <span className="text-muted-foreground">Problem reported, we&apos;re looking at it</span>}
              </div>
            )}
            </div>
            ))}
            </div>
          </Panel>

          <Panel title="Bill">
            {/* Every figure goes through PriceDisplay so the formatting matches
                the rest of the site — these rows used to interpolate the raw
                Decimal, which prints "₹1234.5". */}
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
                  {Number(order.deliveryFee) === 0 ? (
                    "Free"
                  ) : (
                    <PriceDisplay price={Number(order.deliveryFee)} />
                  )}
                </dd>
              </div>

              {/* Only rendered when there is tax to show — `tax` is still a
                  hard-coded 0 in the engine and a permanent "₹0" row would be
                  noise pretending to be information. */}
              {Number(order.tax) > 0 && (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Tax</dt>
                  <dd>
                    <PriceDisplay price={Number(order.tax)} />
                  </dd>
                </div>
              )}

              <div className="flex justify-between gap-4 border-t border-border pt-3 font-medium">
                <dt>Total</dt>
                <dd>
                  <PriceDisplay price={Number(order.total)} />
                </dd>
              </div>

              {refunded > 0 && (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Refunded to you</dt>
                  <dd className="text-pn-green-700">
                    <PriceDisplay price={refunded} />
                  </dd>
                </div>
              )}
            </dl>
          </Panel>

          {order.payments.length > 0 && (
            <Panel title="Payment">
              <ul className="space-y-2 text-sm">
                {order.payments.map((payment) => (
                  <li key={payment.id} className="flex justify-between gap-4">
                    <span className="text-muted-foreground">
                      {payment.method === "COD"
                        ? "Cash on delivery"
                        : payment.method === "GIFT_CARD"
                          ? "Gift card"
                          : payment.method ?? "Online"}
                    </span>
                    <span
                      className={
                        payment.status === "FAILED" ? "text-destructive" : ""
                      }
                    >
                      {payment.method === "COD" && payment.status === "PENDING"
                        ? "Pay on delivery"
                        : PAYMENT_LABELS[payment.status] ?? payment.status}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>

      <div className="space-y-4">
        {order.address && (
          <Panel title="Delivering to">
            <address className="text-sm not-italic">
              <span className="font-medium">{order.address.name}</span>
              <span className="mt-1 block text-muted-foreground">
                {order.address.addressLine1}
                {order.address.addressLine2 &&
                  `, ${order.address.addressLine2}`}
                <br />
                {order.address.city}, {order.address.state}{" "}
                {order.address.pincode}
                <br />
                {order.address.phone}
              </span>
            </address>
          </Panel>
        )}

        {live.length > 0 && order.status !== ORDER_STATUSES.DELIVERED && (
          <p className="px-1 text-sm text-muted-foreground">
            Something wrong when you get it? You can report it here: plants within {RETURN_WINDOW_HOURS.PLANT} hours, other things within{" "}
            {RETURN_WINDOW_HOURS.OTHER / 24} days.
          </p>
        )}
      </div>
      </div>

      {canCancel && (
        <div className="mt-8 flex flex-wrap gap-3">
          <CancelOrderDialog orderId={order.id} label="Cancel this order" />
        </div>
      )}
    </div>
  );
}

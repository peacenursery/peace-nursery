export const dynamic = "force-dynamic";

import { DeliveryChat } from "@/components/shared/delivery-chat";
import { getDeliveryChatUnread } from "@/lib/actions/delivery-chat";
import { redirect, notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, CalendarDays, MessageCircle, Phone } from "lucide-react";
import { auth } from "@/lib/auth";
import { getOrderByIdForCustomer } from "@/lib/actions/orders";
import { Button } from "@/components/ui/button";
import { PriceDisplay } from "@/components/customer/price-display";
import { OrderStatusTimeline } from "@/components/customer/order-status-timeline";
import { CancelOrderDialog } from "@/components/customer/cancel-order-dialog";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";
import {
  DELIVERY_STATUS_LABELS,
  ORDER_STATUSES,
  RETURN_WINDOW_HOURS,
  SELF_CANCELLABLE_DELIVERY_STATUSES,
  SUPPORT_CHAT_ENABLED,
  formatArrival,
} from "@/lib/constants";
import { isPast } from "@/lib/outlet-products";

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

  const arrival = order.estimatedDeliveryAt ?? order.deliveredAt ?? null;
  const delivered = order.status === ORDER_STATUSES.DELIVERED;

  // One box per delivery (plan §6.3). A rejected delivery is history, not a
  // parcel: its lines either moved to the next one or were dropped, and the
  // dropped ones are shown together as refunded.
  const parcels = order.deliveries.filter((d) => d.status !== "REJECTED");
  const parcelOf = new Set(parcels.map((d) => d.id));
  const dropped = order.items.filter((i) => i.cancelledAt && !(i.deliveryId && parcelOf.has(i.deliveryId)));
  const chatUnread = await getDeliveryChatUnread(parcels.map((d) => d.id));
  const boxes = [
    ...parcels.map((d, index) => {
      const items = order.items.filter((i) => i.deliveryId === d.id);
      const seller = items.some((i) => i.kind === "OUTLET") ? d.outlet?.name : null;
      return {
        key: d.id,
        title: `${parcels.length > 1 ? `Delivery ${index + 1} of ${parcels.length}` : "Your delivery"}${seller ? ` · Sold by ${seller}` : ""}`,
        status: DELIVERY_STATUS_LABELS[d.status] ?? d.status,
        detail:
          d.status === "DELIVERED" && d.deliveredAt
            ? `Delivered ${d.deliveredAt.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`
            : d.status === "CANCELLED" || d.status === "AWAITING_PAYMENT"
              ? null
              : formatArrival(d.etaDaysMin, d.etaDaysMax, order.createdAt),
        tracking: d.trackingNumber ? `${d.courierName ?? "Courier"} AWB ${d.trackingNumber}` : null,
        otp: d.status === "OUT_FOR_DELIVERY" ? d.otp : null,
        // The rider's name and number from pickup until handover: a plain
        // tel: link, no masking — the phone's own dialler does the calling.
        rider: d.riderId && ["READY", "OUT_FOR_DELIVERY", "DELIVERY_FAILED"].includes(d.status) ? d.rider : null,
        // Chat with the rider from pickup until it's handed over.
        chatId: d.riderId && ["READY", "OUT_FOR_DELIVERY", "DELIVERY_FAILED"].includes(d.status) ? d.id : null,
        failed: d.status === "DELIVERY_FAILED" ? d.failReason : null,
        cancelId: !canCancel && SELF_CANCELLABLE_DELIVERY_STATUSES.includes(d.status) ? d.id : null,
        reportId: reportable(d) ? d.id : null,
        complaintOpen: openComplaint.has(d.id),
        items,
      };
    }),
    ...(dropped.length > 0
      ? [
          {
            key: "dropped",
            title: "Couldn't be sent",
            status: "Refunded",
            detail: null,
            tracking: null,
            otp: null,
            rider: null,
            chatId: null,
            failed: null,
            cancelId: null,
            reportId: null,
            complaintOpen: false,
            items: dropped,
          },
        ]
      : []),
  ];
  const refunded = order.refunds
    .filter((r) => r.status !== "FAILED")
    .reduce((sum, r) => sum + Number(r.amount), 0);

  return (
    <div>
      <Button variant="ghost" size="lg" asChild className="-ml-3 mb-4">
        <Link href="/account/orders">
          <ArrowLeft data-icon="inline-start" />
          All orders
        </Link>
      </Button>

      {/* No visible title block; the page still needs a heading for screen
          readers and the heading outline. */}
      <h1 className="sr-only">Order {order.orderNumber}</h1>

      {/* Progress and then the order details on the left, the facts you check
          them against on the right. The sidebar spans both rows, and the
          second row takes the slack (`1fr`), so the details sit straight under
          the status card however tall the sidebar is. */}
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_20rem] lg:grid-rows-[auto_1fr]">
        <Panel title="Delivery status">
          <OrderStatusTimeline
            currentStatus={order.status}
            estimatedDeliveryAt={order.estimatedDeliveryAt?.toISOString()}
            statusEvents={order.statusEvents.map((event) => ({
              status: event.status,
              createdAt: event.createdAt.toISOString(),
            }))}
          />
        </Panel>

        <div className="space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {arrival && (
            <section className="rounded-card bg-pn-forest-pine p-5 text-pn-neutral-0">
              <p className="flex items-center gap-2 text-xs font-semibold opacity-80">
                <CalendarDays className="size-3.5" aria-hidden />
                {delivered ? "Delivered" : "Estimated arrival"}
              </p>
              <p className="pn-editorial mt-2 text-3xl leading-tight">
                {new Date(arrival).toLocaleDateString("en-IN", {
                  month: "short",
                  day: "numeric",
                })}
              </p>
              {/* No delivery-window field exists, so no "by 8:00 PM" is
                  invented here — the date is what we actually know. */}
              <p className="mt-1 text-xs opacity-75">
                {new Date(arrival).toLocaleDateString("en-IN", {
                  weekday: "long",
                })}
              </p>
            </section>
          )}

          <Panel title={`Items in shipment (${order.items.length})`}>
            <div className="space-y-5">
            {boxes.map((box) => (
            <div key={box.key}>
            {(boxes.length > 1 || box.detail || box.tracking || box.otp || box.failed || box.chatId || box.rider) && (
              <div className="mb-2 text-sm">
                <p className="font-medium">{box.title}</p>
                <p className="text-muted-foreground">
                  {box.status}
                  {box.detail && ` · ${box.detail}`}
                </p>
                {box.tracking && <p className="text-muted-foreground">{box.tracking}</p>}
                {box.failed && <p className="text-pn-warning">{box.failed}. The nursery will try again.</p>}
                {box.otp && (
                  <div className="mt-2 rounded-lg bg-pn-sage-100 p-3">
                    <p className="text-muted-foreground">Delivery OTP. Tell it to the rider at your door, not on a call.</p>
                    <p className="font-display text-3xl font-semibold tracking-[0.3em]">{box.otp}</p>
                  </div>
                )}
                {box.rider && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border p-3">
                    <span>
                      <span className="text-muted-foreground">Your rider: </span>
                      <span className="font-medium">{box.rider.name ?? "Peace Nursery rider"}</span>
                    </span>
                    {box.rider.phone && (
                      <a
                        className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline"
                        href={`tel:+91${box.rider.phone.replace(/\D/g, "").slice(-10)}`}
                      >
                        <Phone className="size-3.5" aria-hidden />
                        Call {box.rider.phone}
                      </a>
                    )}
                  </div>
                )}
                {box.chatId && (
                  <DeliveryChat
                    deliveryId={box.chatId}
                    userId={session.user.id!}
                    as="customer"
                    label={`Chat with ${box.rider?.name?.split(" ")[0] ?? "your rider"}`}
                    unread={chatUnread[box.chatId] ?? 0}
                    className="mt-2"
                  />
                )}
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
                      <p className="truncate text-sm font-medium">{item.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Qty {item.quantity}
                        {item.cancelledAt && " · cancelled, refunded"}
                      </p>
                    </div>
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
                    trigger={<button type="button" className="text-pn-danger underline">Cancel this delivery</button>}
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

            {/* Anchors to the full breakdown further down this same page —
                totals, payment and delivery address all already live below. */}
            <Button variant="outline" size="lg" className="mt-4 w-full" asChild>
              <a href="#order-details">View order details</a>
            </Button>
          </Panel>

          <section className="rounded-card bg-pn-sage-50 p-5 text-center">
            <p className="text-sm text-muted-foreground">
              Have questions about this order?
            </p>
            {/* Opens the chat widget on this order's conversation, or starts
                one with the order attached (components/customer/chat-widget). */}
            {SUPPORT_CHAT_ENABLED ? (
              <Button size="lg" className="mt-3 w-full" asChild>
                <Link href={`/account/orders/${order.id}?chat=order:${order.id}`} scroll={false}>
                  <MessageCircle data-icon="inline-start" />
                  Chat with support
                </Link>
              </Button>
            ) : (
              <Link
                href="/services/diagnosis"
                className="mt-2 inline-flex min-h-9 items-center text-sm font-medium text-primary underline underline-offset-4"
              >
                Contact support
              </Link>
            )}
          </section>
        </div>

      <div id="order-details" className="scroll-mt-24 space-y-4">

        <Panel title={`Items (${order.items.length})`}>
          <ul className="space-y-4">
            {order.items.map((item) => {
              const media = item.variant.product.media[0];
              return (
                <li key={item.id} className="flex items-center gap-3">
                  <div className="pn-arch relative size-16 shrink-0 bg-pn-sage-100">
                    {media ? (
                      <Image
                        src={media.url}
                        alt=""
                        fill
                        className="object-cover"
                        sizes="64px"
                      />
                    ) : (
                      <ImagePlaceholder label="Product photo" compact />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug font-medium">
                      {item.name}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {item.quantity}
                      {item.quantity === 1 ? " unit" : " units"}
                    </p>
                  </div>
                  <PriceDisplay
                    price={Number(item.effectivePrice) * item.quantity}
                    comparePrice={
                      Number(item.unitDiscount) > 0
                        ? Number(item.price) * item.quantity
                        : undefined
                    }
                  />
                </li>
              );
            })}
          </ul>
        </Panel>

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

        <Panel title="What you paid">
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
              <dt className="text-muted-foreground">Delivery</dt>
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
      </div>

      {canCancel && (
        <div className="mt-8 flex flex-wrap gap-3">
          <CancelOrderDialog
            orderId={order.id}
            trigger={
              <Button variant="destructive" size="lg">
                <AlertTriangle data-icon="inline-start" />
                Cancel this order
              </Button>
            }
          />
        </div>
      )}
    </div>
  );
}

export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { CreditCard, History, LayoutList, LifeBuoy, Store, Truck, UserRound } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { idSchema, safeEnum } from "@/lib/validation";
import {
  deliveryStatusLabel,
  deliveryWay,
  POINTS_REASON_LABELS,
  SUPPORT_CHAT_ENABLED,
  orderStatusLabel,
} from "@/lib/constants";
import { actorNames, auditFor, deliveryActivity, newestFirst, type Activity } from "@/lib/admin/activity";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { ActivityTimeline, DetailTabs, Facts, TextLink, Thumb, dateTime, inr } from "@/components/admin/detail-blocks";
import { Button } from "@/components/ui/button";
import { OrderStatusDropdown } from "@/components/admin/order-status-dropdown";
import { DeliveryOverride } from "@/components/admin/delivery-override";
import { reassignOptions } from "@/lib/coverage";
import { StatusPill } from "@/components/shared/status-pill";
import { formatDate } from "@/lib/utils";

const METHOD: Record<string, string> = { COD: "Cash on delivery", GIFT_CARD: "Gift card" };
const method = (m: string | null) => (m ? (METHOD[m] ?? m) : "Online");
const TABS = ["overview", "deliveries", "payments", "support", "activity"] as const;

export default async function AdminOrderPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermissionOrRedirect("order", "read");
  const [{ id }, searchParams] = await Promise.all([props.params, props.searchParams]);
  const tab = safeEnum(searchParams.tab, TABS, "overview");
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) notFound();

  const order = await prisma.order.findUnique({
    where: { id: parsed.data },
    include: {
      user: { select: { id: true, name: true, email: true, phone: true, loginPhone: true } },
      address: true,
      items: {
        orderBy: { id: "asc" },
        include: {
          variant: {
            select: {
              name: true,
              product: {
                select: {
                  id: true,
                  name: true,
                  kind: true,
                  ownerOutletId: true,
                  media: { where: { isPrimary: true }, take: 1, select: { url: true } },
                },
              },
            },
          },
        },
      },
      payments: { orderBy: { createdAt: "asc" } },
      refunds: { orderBy: { createdAt: "asc" } },
      deliveries: {
        orderBy: { createdAt: "asc" },
        include: {
          outlet: { select: { id: true, name: true, type: true } },
          rider: { select: { id: true, name: true, phone: true } },
          cashCollection: true,
          items: { where: { cancelledAt: null }, select: { kind: true } },
        },
      },
      returnRequests: { orderBy: { createdAt: "desc" } },
      supportTickets: { orderBy: { createdAt: "desc" }, select: { id: true, subject: true, status: true, createdAt: true } },
      statusEvents: { orderBy: { createdAt: "asc" } },
      pointsLedger: { orderBy: { createdAt: "asc" } },
      giftCardTransactions: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!order) notFound();

  // Deliveries an operator can still move or cancel from this page.
  const MOVABLE = ["ON_HOLD", "OFFERED", "ACCEPTED", "PREPARING", "READY", "DELIVERY_FAILED"];
  const [canReassign, canCancel] = await Promise.all([can("order", "reassign"), can("order", "cancel")]);
  const movable = order.deliveries.filter((d) => MOVABLE.includes(d.status));
  const moveOptions =
    tab === "deliveries" && canReassign && movable.length
      ? await reassignOptions(movable.map((d) => ({ id: d.id, outletId: d.outletId, order: { address: order.address } })))
      : new Map<string, Array<{ id: string; label: string }>>();

  const deliveryIds = order.deliveries.map((d) => d.id);
  const [canUpdate, canSeeUsers, canSeeOutlets, canSeeSupport, audits, sellers] = await Promise.all([
    can("order", "update"),
    can("user", "read"),
    can("outlet", "read"),
    can("support", "read"),
    // The order's own status audit rows repeat its status events, which carry the actor already.
    // Only the Activity tab shows them.
    tab === "activity"
      ? auditFor([order.id, ...deliveryIds]).then((rows) =>
          rows.filter((r) => !(r.resource === "order" && r.action === "STATUS_CHANGED"))
        )
      : Promise.resolve([] as Awaited<ReturnType<typeof auditFor>>),
    prisma.outlet.findMany({
      where: {
        id: {
          in: [
            ...new Set(
              order.items.flatMap((i) => [i.outletId, i.variant.product.ownerOutletId]).filter((x): x is string => !!x)
            ),
          ],
        },
      },
      select: { id: true, name: true },
    }),
  ]);
  const outletName = new Map(sellers.map((o) => [o.id, o.name]));
  const name = await actorNames(
    tab === "activity"
      ? [
          ...order.statusEvents.map((e) => e.actorId),
          ...audits.map((a) => a.actor),
          ...order.returnRequests.map((r) => r.resolvedBy),
          ...order.deliveries.map((d) => d.cashCollection?.confirmedBy),
        ]
      : []
  );

  const customer = order.user.name ?? order.user.email ?? "The customer";
  const parcelNo = new Map(order.deliveries.map((d, i) => [d.id, i + 1]));
  const parcel = (d: { id: string }) => (order.deliveries.length > 1 ? `parcel ${parcelNo.get(d.id)}` : "the order");
  const outletHref = (oid: string) => (canSeeOutlets ? `/admin/outlets/${oid}` : undefined);
  const paidPayments = order.payments.filter((p) => p.status === "CAPTURED" || p.status === "AUTHORIZED");
  const refunded = order.payments.reduce((s, p) => s + Number(p.refundedAmount), 0);
  const giftCard = Number(order.giftCardAmount);

  const activity: Activity[] = newestFirst([
    { id: "placed", at: order.createdAt, kind: "order", who: customer, what: `placed the order · ${inr(order.total)}` },
    ...order.statusEvents.map((e) => ({
      id: `s-${e.id}`,
      at: e.createdAt,
      kind: "status" as const,
      who: name(e.actorId),
      what: `moved the order to ${orderStatusLabel(e.status).toLowerCase()}`,
    })),
    ...order.payments.map((p) => ({
      id: `p-${p.id}`,
      at: p.updatedAt,
      kind: "payment" as const,
      who: method(p.method),
      what: `payment of ${inr(p.amount)}: ${p.status.toLowerCase()}`,
    })),
    ...order.giftCardTransactions.map((g) => ({
      id: `g-${g.id}`,
      at: g.createdAt,
      kind: "payment" as const,
      who: customer,
      what: Number(g.amount) < 0 ? `paid ${inr(-Number(g.amount))} by gift card` : `got ${inr(g.amount)} back on a gift card`,
    })),
    ...order.refunds.map((r) => ({
      id: `r-${r.id}`,
      at: r.createdAt,
      kind: "refund" as const,
      who: "Refund",
      what: `of ${inr(r.amount)} ${r.status === "NONE_DUE" ? "not due" : r.status.toLowerCase()}: ${r.reason}${r.error ? ` (${r.error})` : ""}`,
    })),
    ...order.deliveries.flatMap((d) =>
      d.cashCollection
        ? [
            {
              id: `c-${d.cashCollection.id}`,
              at: d.cashCollection.createdAt,
              kind: "cash" as const,
              who: d.rider?.name ?? "The delivery person",
              what: `collected ${inr(d.cashCollection.amount)} ${d.cashCollection.mode === "CASH" ? "in cash" : "by UPI"}`,
            },
            ...(d.cashCollection.depositedAt
              ? [
                  {
                    id: `cd-${d.cashCollection.id}`,
                    at: d.cashCollection.depositedAt,
                    kind: "cash" as const,
                    who: name(d.cashCollection.confirmedBy),
                    what: `confirmed the delivery person handed in ${inr(d.cashCollection.amount)}`,
                  },
                ]
              : []),
          ]
        : []
    ),
    ...order.returnRequests.flatMap((r) => [
      {
        id: `rr-${r.id}`,
        at: r.createdAt,
        kind: "complaint" as const,
        who: customer,
        what: `raised a complaint (${r.type.toLowerCase()}): ${r.reason}`,
        href: "/admin/returns",
      },
      ...(r.resolvedAt
        ? [
            {
              id: `rv-${r.id}`,
              at: r.resolvedAt,
              kind: "complaint" as const,
              who: name(r.resolvedBy),
              what: `resolved the complaint: ${(r.resolution ?? r.status).toLowerCase()}${r.refundAmount ? ` · ${inr(r.refundAmount)} refunded` : ""}`,
              href: "/admin/returns",
            },
          ]
        : []),
    ]),
    ...order.supportTickets.map((t) => ({
      id: `t-${t.id}`,
      at: t.createdAt,
      kind: "ticket" as const,
      who: customer,
      what: `opened a support ticket: ${t.subject}`,
      href: SUPPORT_CHAT_ENABLED && canSeeSupport ? `/admin/support/${t.id}` : undefined,
    })),
    ...order.pointsLedger.map((p) => ({
      id: `pt-${p.id}`,
      at: p.createdAt,
      kind: "points" as const,
      who: customer,
      what: `${p.delta >= 0 ? "+" : ""}${p.delta} points · ${(POINTS_REASON_LABELS[p.reason] ?? p.reason).toLowerCase()}`,
    })),
    ...deliveryActivity({ deliveries: order.deliveries, audits, name, label: parcel }),
  ]);

  const a = order.address;
  const firstOutlet = order.deliveries.find((d) => d.outlet)?.outlet ?? sellers[0];
  const complaintCount = order.returnRequests.length + order.supportTickets.length;

  return (
    <>
      <PageHeader
        title={`Order ${order.orderNumber}`}
        back={{ href: "/admin/orders", label: "Orders" }}
        description={`Placed ${dateTime(order.createdAt)}${
          paidPayments[0] ? ` · paid ${dateTime(paidPayments[0].updatedAt)}` : ""
        }${order.deliveredAt ? ` · delivered ${dateTime(order.deliveredAt)}` : ""}`}
        actions={
          <>
            <StatusPill status={order.status} label={orderStatusLabel(order.status, order.deliveries.some((d) => d.mode === "PICKUP"))} />
            {canUpdate && order.status !== "CANCELLED" && order.status !== "REFUNDED" && <OrderStatusDropdown orderId={order.id} currentStatus={order.status} />}
            {canSeeUsers && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/customers/${order.user.id}`}>
                  <UserRound aria-hidden />
                  Open customer
                </Link>
              </Button>
            )}
            {canSeeOutlets && firstOutlet && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/admin/outlets/${firstOutlet.id}`}>
                  <Store aria-hidden />
                  {firstOutlet.name}
                </Link>
              </Button>
            )}
          </>
        }
      />

      <DetailTabs
        active={tab}
        pathname={`/admin/orders/${order.id}`}
        searchParams={searchParams}
        tabs={[
          { value: "overview", label: "Overview", icon: LayoutList, count: order.items.length },
          { value: "deliveries", label: "Deliveries", icon: Truck, count: order.deliveries.length },
          { value: "payments", label: "Payments", icon: CreditCard, count: order.payments.length + order.refunds.length },
          { value: "support", label: "Support", icon: LifeBuoy, count: complaintCount },
          { value: "activity", label: "Activity", icon: History },
        ]}
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 space-y-4 xl:col-span-2">
          {tab === "overview" && (
            <Panel title="Items" bodyClassName="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead>Seller</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Unit</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {order.items.map((item) => {
                      const product = item.variant.product;
                      const owner = product.kind === "OUTLET" ? product.ownerOutletId : null;
                      const from = item.outletId && item.outletId !== owner ? outletName.get(item.outletId) : null;
                      return (
                        <TableRow key={item.id} className={item.cancelledAt ? "opacity-60" : undefined}>
                          <TableCell className="min-w-56">
                            <div className="flex items-center gap-3">
                              <Thumb src={product.media[0]?.url} />
                              <span className="min-w-0">
                                <span className="block">
                                  <TextLink href={`/admin/products/${product.id}`} peek={{ kind: "product", id: product.id }}>
                                    {item.name}
                                  </TextLink>
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  {item.variant.name} · {item.sku}
                                  {item.cancelledAt && ` · cancelled ${formatDate(item.cancelledAt)}`}
                                  {item.replacesItemId && " · free replacement"}
                                </span>
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="text-sm whitespace-nowrap">
                            {owner ? (
                              outletHref(owner) ? (
                                <TextLink href={outletHref(owner)!} peek={{ kind: "outlet", id: owner }}>
                                  {outletName.get(owner) ?? "Shop"}
                                </TextLink>
                              ) : (
                                (outletName.get(owner) ?? "Shop")
                              )
                            ) : (
                              "Peace Nursery"
                            )}
                            {from && <span className="block text-xs text-muted-foreground">Ships from {from}</span>}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{item.quantity}</TableCell>
                          <TableCell className="text-right whitespace-nowrap tabular-nums">
                            {inr(item.effectivePrice)}
                            {Number(item.effectivePrice) !== Number(item.price) && (
                              <span className="block text-xs text-muted-foreground line-through">{inr(item.price)}</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">{inr(item.total)}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </Panel>
          )}

          {tab === "deliveries" &&
            (order.deliveries.length === 0 ? (
              <Panel title="Deliveries">
                <p className="text-sm text-muted-foreground">No delivery has been made for this order yet.</p>
              </Panel>
            ) : (
              order.deliveries.map((d) => (
                <Panel
                  key={d.id}
                  title={`${order.deliveries.length > 1 ? `Parcel ${parcelNo.get(d.id)} · ` : "Delivery · "}${d.outlet?.name ?? "No shop yet"}`}
                  description={`${d.mode === "LOCAL" ? "Local delivery person" : deliveryWay(d.mode)} · created ${dateTime(d.createdAt)}`}
                  actions={<StatusPill status={d.status} label={deliveryStatusLabel(d)} />}
                >
                  <Facts
                    items={[
                      [
                        "Shop",
                        d.outlet ? (
                          outletHref(d.outlet.id) ? (
                            <TextLink href={outletHref(d.outlet.id)!} peek={{ kind: "outlet", id: d.outlet.id }}>
                              {d.outlet.name}
                            </TextLink>
                          ) : (
                            d.outlet.name
                          )
                        ) : null,
                      ],
                      [
                        "Delivery person",
                        d.rider ? (
                          <>
                            {canSeeOutlets ? (
                              <TextLink href={`/admin/riders/${d.rider.id}`} peek={{ kind: "rider", id: d.rider.id }}>{d.rider.name ?? "Delivery person"}</TextLink>
                            ) : (
                              (d.rider.name ?? "Delivery person")
                            )}
                            {d.rider.phone && <span className="text-muted-foreground"> · {d.rider.phone}</span>}
                          </>
                        ) : null,
                      ],
                      ["Promised", d.mode === "PICKUP" ? null : d.etaDaysMin === d.etaDaysMax ? `${d.etaDaysMin} days` : `${d.etaDaysMin}–${d.etaDaysMax} days`],
                      ["Accepted", d.acceptedAt ? dateTime(d.acceptedAt) : null],
                      [
                        d.mode === "PICKUP" ? "Collected" : "Delivered",
                        d.deliveredAt
                          ? `${dateTime(d.deliveredAt)}${
                              d.mode === "LOCAL" ? (d.proofPhoto ? ` · photo proof${d.proofNote ? ` (${d.proofNote})` : ""}` : " · verified by OTP") : d.mode === "PICKUP" ? " · checked by code" : ""
                            }`
                          : null,
                      ],
                      ["Courier", d.trackingNumber ? `${d.courierName ?? "Courier"} · ${d.trackingNumber}` : null],
                      ["Fee", inr(d.fee)],
                      [
                        "Cash on delivery",
                        d.cashCollection
                          ? `${inr(d.cashCollection.amount)} ${d.cashCollection.mode === "CASH" ? "cash" : "UPI"} · ${
                              d.cashCollection.mode === "UPI"
                                ? "paid to the gateway"
                                : d.cashCollection.depositedAt
                                  ? `handed in ${dateTime(d.cashCollection.depositedAt)}`
                                  : "still with the delivery person"
                            }`
                          : null,
                      ],
                      ["Attempts", d.attempts > 0 ? d.attempts : null],
                      ["Failed because", d.failReason],
                      [d.status === "REJECTED" ? "Passed on" : "Closed", d.closeReason],
                    ]}
                  />
                  {MOVABLE.includes(d.status) && (canReassign || canCancel) && (
                    <div className="mt-4 border-t pt-4">
                      <DeliveryOverride
                        deliveryId={d.id}
                        outlets={d.mode === "PICKUP" || d.items.some((i) => i.kind === "OUTLET") ? [] : (moveOptions.get(d.id) ?? [])}
                        canReassign={canReassign}
                        canCancel={canCancel}
                      />
                    </div>
                  )}
                </Panel>
              ))
            ))}

          {tab === "payments" && (
            <Panel title="Payments and refunds" bodyClassName="p-0">
              {order.payments.length === 0 && order.refunds.length === 0 ? (
                <EmptyRow message="No payment recorded" />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>What</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Reference</TableHead>
                        <TableHead>When</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {order.payments.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="font-medium whitespace-nowrap">
                            {method(p.method)}
                            {Number(p.refundedAmount) > 0 && (
                              <span className="block text-xs font-normal text-muted-foreground">{inr(p.refundedAmount)} refunded</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap tabular-nums">{inr(p.amount)}</TableCell>
                          <TableCell>
                            <StatusPill status={p.status} />
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {p.gatewayOrderId ?? "—"}
                            {p.gatewayPaymentId && <span className="block">{p.gatewayPaymentId}</span>}
                          </TableCell>
                          <TableCell className="text-sm whitespace-nowrap text-muted-foreground">{dateTime(p.createdAt)}</TableCell>
                        </TableRow>
                      ))}
                      {order.refunds.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="min-w-48">
                            <span className="font-medium">Refund</span>
                            <span className="block text-xs text-muted-foreground">{r.reason}</span>
                            {r.error && <span className="block text-xs text-pn-danger-ink">{r.error}</span>}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap tabular-nums">−{inr(r.amount)}</TableCell>
                          <TableCell>
                            <StatusPill status={r.status} />
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">{r.gatewayRefundId ?? "—"}</TableCell>
                          <TableCell className="text-sm whitespace-nowrap text-muted-foreground">{dateTime(r.createdAt)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </Panel>
          )}

          {tab === "support" && (
            <Panel title="Complaints and support" bodyClassName="p-0">
              {complaintCount === 0 ? (
                <EmptyRow message="No complaints or support tickets" hint="Anything the customer raises about this order shows here." />
              ) : (
                <ul className="divide-y text-sm">
                  {order.returnRequests.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                      <span className="min-w-0">
                        <TextLink href="/admin/returns">Complaint · {r.type === "REFUND" ? "wants a refund" : "wants a replacement"}</TextLink>
                        <span className="block text-muted-foreground">
                          {r.reason}
                          {r.description && ` · ${r.description}`}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {dateTime(r.createdAt)}
                          {r.resolution && ` · ${r.resolution.toLowerCase()}`}
                          {r.refundAmount && ` · ${inr(r.refundAmount)} refunded`}
                          {r.outletAtFault && " · shop at fault"}
                        </span>
                      </span>
                      <StatusPill status={r.status} />
                    </li>
                  ))}
                  {order.supportTickets.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3">
                      <span className="min-w-0">
                        {SUPPORT_CHAT_ENABLED && canSeeSupport ? (
                          <TextLink href={`/admin/support/${t.id}`}>{t.subject}</TextLink>
                        ) : (
                          <span className="font-medium">{t.subject}</span>
                        )}
                        <span className="block text-xs text-muted-foreground">Support ticket · {dateTime(t.createdAt)}</span>
                      </span>
                      <StatusPill status={t.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          {tab === "activity" && <ActivityTimeline items={activity} />}
        </div>

        <div className="min-w-0 space-y-4">
          <Panel title="Customer">
            <Facts
              items={[
                [
                  "Name",
                  canSeeUsers ? (
                    <TextLink href={`/admin/customers/${order.user.id}`} peek={{ kind: "customer", id: order.user.id }}>
                      {order.user.name ?? "No name given"}
                    </TextLink>
                  ) : (
                    (order.user.name ?? "No name given")
                  ),
                ],
                ["Email", order.user.email],
                ["Phone", order.user.phone ?? order.user.loginPhone],
              ]}
            />
          </Panel>

          <Panel title="Delivering to">
            {a ? (
              <address className="text-sm leading-relaxed not-italic">
                <span className="font-medium">{a.name}</span>
                {a.label && <span className="text-muted-foreground"> · {a.label}</span>}
                <span className="block text-muted-foreground">
                  {a.addressLine1}
                  {a.addressLine2 && `, ${a.addressLine2}`}
                  {a.landmark && `, near ${a.landmark}`}
                  <br />
                  {a.city}, {a.state} {a.pincode}
                  <br />
                  {a.phone}
                </span>
              </address>
            ) : (
              <p className="text-sm text-muted-foreground">{order.deliveries.some((d) => d.mode === "PICKUP") ? "Bought in the shop and collected there." : "No address on this order."}</p>
            )}
          </Panel>

          <Panel title="Totals">
            <dl className="space-y-2 text-sm">
              {(
                [
                  ["Subtotal", inr(order.subtotal)],
                  Number(order.promotionDiscount) > 0 && ["Offers", `−${inr(order.promotionDiscount)}`],
                  Number(order.couponDiscount) > 0 && [
                    `Coupon${order.couponCode ? ` ${order.couponCode}` : ""}`,
                    `−${inr(order.couponDiscount)}`,
                  ],
                  Number(order.pointsDiscount) > 0 && [`Points (${order.pointsRedeemed})`, `−${inr(order.pointsDiscount)}`],
                  ["Delivery", Number(order.deliveryFee) === 0 ? "Free" : inr(order.deliveryFee)],
                  Number(order.deliveryDiscount) > 0 && ["Delivery discount", `−${inr(order.deliveryDiscount)}`],
                  Number(order.tax) > 0 && ["Tax", inr(order.tax)],
                ] as Array<false | [string, string]>
              )
                .filter((row): row is [string, string] => !!row)
                .map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="tabular-nums">{v}</dd>
                  </div>
                ))}
              <div className="flex justify-between gap-4 border-t border-border pt-2 font-semibold">
                <dt>Total</dt>
                <dd className="tabular-nums">{inr(order.total)}</dd>
              </div>
              {giftCard > 0 && (
                <>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Paid by gift card</dt>
                    <dd className="tabular-nums">{inr(giftCard)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Charged</dt>
                    <dd className="tabular-nums">{inr(Number(order.total) - giftCard)}</dd>
                  </div>
                </>
              )}
              {refunded > 0 && (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Refunded</dt>
                  <dd className="tabular-nums text-pn-green-700">{inr(refunded)}</dd>
                </div>
              )}
            </dl>
            {(order.notes || order.cancellationReason) && (
              <p className="mt-3 border-t border-border pt-3 text-sm text-muted-foreground">
                {order.cancellationReason && <>Cancelled: {order.cancellationReason}. </>}
                {order.notes && <>Note: {order.notes}</>}
              </p>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

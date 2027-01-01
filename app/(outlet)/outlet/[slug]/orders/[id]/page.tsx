export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { AlertTriangle, Clock, LifeBuoy, Phone, StickyNote } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { outletCan, outletRiders, requireOutletPage } from "@/lib/outlet-guard";
import { codDuePaise } from "@/lib/deliveries";
import { OPEN_STATUSES } from "@/lib/rider-run";
import { Notice, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { deliveryStatusLabel, deliveryWay, formatArrival } from "@/lib/constants";
import { OUTLET_DELIVERY_INCLUDE } from "@/components/outlet/delivery-row";
import { PackOrder, PrintSlip } from "@/components/outlet/pack-order";
import { ActionDialog } from "@/components/shared/action-dialog";
import { NewSupportTicket } from "@/components/shared/new-support-ticket";

const stamp = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const short = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * One order as this shop handles it: the bag to pack, who takes it and the
 * next step, then the customer and the money. Customer contact shows only
 * while the delivery is open — the shop needs it to deliver, not afterwards.
 */
export default async function OutletOrderPage(props: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_order", "read")) notFound();

  const d = await prisma.delivery.findFirst({
    where: { id, outletId: access.outlet.id },
    include: OUTLET_DELIVERY_INCLUDE,
  });
  if (!d) notFound();
  const open = d.status !== "DELIVERED";
  const [people, busy, cod] = await Promise.all([
    outletRiders(access.outlet.id),
    prisma.delivery.groupBy({ by: ["riderId"], where: { outletId: access.outlet.id, riderId: { not: null }, status: { in: OPEN_STATUSES } }, _count: true }),
    open && d.mode === "LOCAL" ? codDuePaise(d.id) : 0,
  ]);
  const riders = people.map((r) => {
    const n = busy.find((b) => b.riderId === r.id)?._count ?? 0;
    return { id: r.id, label: r.name ?? r.email ?? r.phone ?? "Delivery person", note: n ? `${n} with them now` : "Free now" };
  });
  const a = d.order.address;
  const units = d.items.reduce((n, i) => n + i.quantity, 0);
  const goods = d.items.reduce((n, i) => n + Number(i.total), 0);
  const canUpdate = outletCan(access, "outlet_order", "update") && !access.viewer;
  const facts = (rows: Array<[string, React.ReactNode] | false | null>) => (
    <dl className="divide-y divide-pn-neutral-200 text-[0.9375rem]">
      {rows.filter((r): r is [string, React.ReactNode] => !!r).map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
          <dt className="shrink-0 text-pn-neutral-650">{k}</dt>
          <dd className="min-w-0 text-right font-semibold [overflow-wrap:anywhere] tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );

  return (
    <>
      <PageHeader
        title={a?.name ?? d.order.user.name ?? d.order.orderNumber}
        description={`${d.order.orderNumber} · ordered ${short.format(d.order.createdAt)}`}
        back={{ href: `/outlet/${slug}/orders`, label: "Orders" }}
        actions={
          <>
            <StatusPill status={d.status} label={deliveryStatusLabel(d)} />
            {open && a && (
              <a href={`tel:${a.phone}`} className="inline-flex h-11 items-center gap-2 rounded-xl border border-pn-neutral-300 bg-pn-ivory px-4 text-sm font-bold hover:bg-pn-sage-100 print:hidden">
                <Phone className="size-4" aria-hidden />
                Call
              </a>
            )}
            {/* eslint-disable-next-line @next/next/no-img-element -- only on the printed slip */}
            <img src="/assets/logo-small.png" alt="" className="hidden h-14 w-auto print:block" />
            <PrintSlip />
            {!access.viewer && (
              <ActionDialog
                label="Get help"
                icon={<LifeBuoy data-icon="inline-start" />}
                title={`Help with ${d.order.orderNumber}`}
                description="Peace Nursery gets this with the order attached."
                triggerClassName="h-11 rounded-xl px-4 font-bold print:hidden"
              >
                <NewSupportTicket slug={slug} deliveryId={d.id} />
              </ActionDialog>
            )}
          </>
        }
      />
      {d.status === "OFFERED" && d.offerExpiresAt && (
        <Notice tone="warning" icon={Clock} title={`Answer by ${short.format(d.offerExpiresAt)}`}>
          After that it goes to another nursery.
        </Notice>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Panel bodyClassName="p-4 sm:p-5">
          <PackOrder
            key={d.status}
            items={d.items.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, image: i.variant.product.media[0]?.url ?? null }))}
            actions={{ slug, deliveryId: d.id, status: d.status, mode: d.mode, canAccept: outletCan(access, "outlet_order", "accept") && !access.viewer, canUpdate, riders, riderId: d.riderId }}
          >
            {d.order.notes && open && (
              <p className="flex gap-3 rounded-2xl bg-pn-gold-100 px-4 py-3.5 text-[0.9375rem]">
                <StickyNote className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>“{d.order.notes}”</span>
              </p>
            )}
            {d.status === "DELIVERY_FAILED" && (
              <p className="flex gap-3 rounded-2xl bg-pn-danger-tint px-4 py-3.5 text-[0.9375rem] text-pn-danger-ink">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  Attempt {d.attempts} failed: {d.failReason}. Send it again, or take it back and the customer is refunded.
                </span>
              </p>
            )}
          </PackOrder>
        </Panel>
        <div className="space-y-4">
          <Panel title="Customer">
            {facts([
              ["Name", a?.name ?? d.order.user.name ?? "No name given"],
              open && a ? ["Phone", a.phone] : null,
              open && a ? ["Address", `${a.addressLine1}${a.addressLine2 ? `, ${a.addressLine2}` : ""}, ${a.city} ${a.pincode}`] : null,
              ["How", d.mode === "PICKUP" ? "Picks it up, bought in your shop" : d.mode === "LOCAL" ? "Home delivery" : deliveryWay(d.mode)],
              open && d.mode !== "PICKUP" ? ["Promised", formatArrival(d.etaDaysMin, d.etaDaysMax, d.createdAt).replace(/^Arrives /, "")] : null,
              d.trackingNumber ? ["AWB", `${d.trackingNumber}${d.courierName ? ` (${d.courierName})` : ""}`] : null,
              d.riderId && d.mode === "LOCAL" ? ["Delivery person", riders.find((r) => r.id === d.riderId)?.label ?? "No longer on your team"] : null,
              !open && d.proofNote ? ["Handed over without OTP", d.proofNote] : null,
            ])}
          </Panel>
          <Panel title="Money">
            {facts([
              [units === 1 ? "1 item" : `${units} items`, inr(goods)],
              open && d.mode !== "COURIER" ? ["At the door", cod > 0 ? `Collect ${inr(cod / 100)}` : "Nothing, it's paid"] : null,
            ])}
          </Panel>
          <Panel title="What happened" className="print:hidden">
            {facts([
              ["Placed", stamp.format(d.order.createdAt)],
              d.mode === "PICKUP" ? null : ["Offered to you", stamp.format(d.createdAt)],
              d.acceptedAt ? [d.mode === "PICKUP" ? "Paid" : "Accepted", stamp.format(d.acceptedAt)] : null,
              d.deliveredAt ? [d.mode === "PICKUP" ? "Collected" : "Delivered", stamp.format(d.deliveredAt)] : null,
            ])}
          </Panel>
        </div>
      </div>
    </>
  );
}

export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { AlertTriangle, Clock } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { outletCan, outletRiders, requireOutletPage } from "@/lib/outlet-guard";
import { expireDeliveryDeadlines } from "@/lib/deliveries";
import { daysAgo } from "@/lib/outlet-products";
import { DELIVERY_STATUS_LABELS, OPEN_DELIVERY_STATUSES, formatArrival } from "@/lib/constants";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { DeliveryActions } from "@/components/outlet/delivery-actions";
import { ConfirmCashButton } from "@/components/outlet/confirm-cash-button";
import { PrivateImageGallery } from "@/components/customer/private-image-gallery";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { pageSlice } from "@/lib/validation";

const time = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "numeric",
  minute: "2-digit",
  day: "numeric",
  month: "short",
});

/** A deadline or a failed attempt: needs someone, said in words and an icon. */
const urgent = "flex items-start gap-1.5 text-sm font-medium text-pn-warning-ink";

/** Statuses where DeliveryActions shows the rider picker (keep in step with it). */
const RIDER_PICKABLE: string[] = ["ACCEPTED", "PREPARING", "READY", "DELIVERY_FAILED"];

/**
 * The outlet's orders (plan §9.3): offers to answer before the deadline,
 * then the ones being worked on. Customer contact shows only while the
 * delivery is open — the outlet needs it to deliver, not afterwards.
 */
export default async function OutletOrdersPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_order", "read")) notFound();

  // Lapsed offers move on before the page shows them as still waiting.
  await expireDeliveryDeadlines().catch((error) => console.error("[orders] deadline sweep failed", error));

  const weekAgo = daysAgo(7);
  const doneAt = pageSlice(search.page, 20);
  const complaintsAt = pageSlice(search.complaintsPage, 10);
  const complaintWhere = { delivery: { outletId: access.outlet.id }, createdAt: { gt: daysAgo(60) } };
  const deliveredWhere = { outletId: access.outlet.id, status: "DELIVERED" };
  const [riders, complaints, complaintCount, cash, doneThisWeek, doneTotal] = await Promise.all([
    outletRiders(access.outlet.id),
    // Complaints on this outlet's deliveries (plan §10): the customer's
    // photos and what was decided, nothing about the customer themselves.
    prisma.returnRequest.findMany({
      where: complaintWhere,
      select: {
        id: true,
        reason: true,
        description: true,
        images: true,
        itemIds: true,
        status: true,
        resolution: true,
        outletAtFault: true,
        adminNotes: true,
        createdAt: true,
        order: { select: { orderNumber: true, items: { select: { id: true, name: true, quantity: true } } } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: complaintsAt.skip,
      take: complaintsAt.take,
    }),
    prisma.returnRequest.count({ where: complaintWhere }),
    prisma.cashCollection.groupBy({
      by: ["riderId"],
      where: { outletId: access.outlet.id, mode: "CASH", depositedAt: null },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.delivery.count({ where: { ...deliveredWhere, deliveredAt: { gt: weekAgo } } }),
    prisma.delivery.count({ where: deliveredWhere }),
  ]);
  const riderOptions = riders.map((r) => ({ id: r.id, label: r.name ?? r.email ?? r.phone ?? "Rider" }));
  const riderName = (id: string | null) => riderOptions.find((r) => r.id === id)?.label ?? null;
  const include = {
    items: { where: { cancelledAt: null }, select: { id: true, name: true, quantity: true } },
    order: {
      select: {
        orderNumber: true,
        createdAt: true,
        notes: true,
        address: {
          select: { name: true, phone: true, addressLine1: true, addressLine2: true, city: true, pincode: true },
        },
      },
    },
  } as const;
  // Open deliveries all show: each needs someone. Delivered ones are history, a page at a time.
  const [deliveries, done] = await Promise.all([
    prisma.delivery.findMany({
      where: { outletId: access.outlet.id, status: { in: OPEN_DELIVERY_STATUSES } },
      include,
      orderBy: [{ offerExpiresAt: "asc" }, { createdAt: "asc" }],
    }),
    prisma.delivery.findMany({
      where: deliveredWhere,
      include,
      orderBy: [{ deliveredAt: "desc" }, { id: "desc" }],
      skip: doneAt.skip,
      take: doneAt.take,
    }),
  ]);

  const offered = deliveries.filter((d) => d.status === "OFFERED");
  const working = deliveries.filter((d) => d.status !== "OFFERED" && d.status !== "DELIVERED");
  const canAccept = outletCan(access, "outlet_order", "accept");
  const canUpdate = outletCan(access, "outlet_order", "update");

  const card = (d: (typeof deliveries)[number]) => {
    const open = d.status !== "DELIVERED";
    const a = d.order.address;
    return (
      <li key={d.id} className="space-y-3 px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-medium">
              {d.order.orderNumber}
              <span className="text-sm font-normal text-muted-foreground">
                {" "}
                · {d.mode === "COURIER" ? "Courier" : "Your riders"} · promised{" "}
                {formatArrival(d.etaDaysMin, d.etaDaysMax, d.createdAt).replace(/^Arrives /, "")}
              </span>
            </p>
            {d.status === "OFFERED" && d.offerExpiresAt && (
              <p className={`mt-1 ${urgent}`}>
                <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
                Answer by {time.format(d.offerExpiresAt)}, or it goes to another nursery
              </p>
            )}
          </div>
          <StatusPill status={d.status} label={DELIVERY_STATUS_LABELS[d.status]} />
        </div>
        <ul className="text-sm">
          {d.items.map((i) => (
            <li key={i.id}>
              {i.quantity} × {i.name}
            </li>
          ))}
        </ul>
        {open && a && (
          <p className="text-sm text-muted-foreground">
            {a.name} ·{" "}
            <a href={`tel:${a.phone}`} className="text-foreground underline underline-offset-2">
              {a.phone}
            </a>{" "}
            · {a.addressLine1}
            {a.addressLine2 ? `, ${a.addressLine2}` : ""}, {a.city} {a.pincode}
          </p>
        )}
        {d.trackingNumber && (
          <p className="text-sm text-muted-foreground">
            AWB {d.trackingNumber}
            {d.courierName ? ` (${d.courierName})` : ""}
          </p>
        )}
        {/* While the rider can still be changed, the picker below names them. */}
        {d.riderId && d.mode === "LOCAL" && !(canUpdate && RIDER_PICKABLE.includes(d.status)) && (
          <p className="text-sm text-muted-foreground">Rider: {riderName(d.riderId) ?? "no longer on your team"}</p>
        )}
        {d.status === "DELIVERY_FAILED" && (
          <p className={urgent}>
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            Attempt {d.attempts} failed: {d.failReason}. Send it again, or take it back and the customer is refunded.
          </p>
        )}
        {d.status === "DELIVERED" && d.proofNote && (
          <p className="text-sm text-muted-foreground">Handed over without OTP: {d.proofNote}</p>
        )}
        <DeliveryActions
          slug={slug}
          deliveryId={d.id}
          status={d.status}
          mode={d.mode}
          canAccept={canAccept}
          canUpdate={canUpdate}
          riders={riderOptions}
          riderId={d.riderId}
        />
      </li>
    );
  };

  return (
    <>
      <PageHeader
        title="Orders"
        description="Accept each new order before its deadline. One you can't do goes to another nursery, so the customer still gets it."
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="New, to accept" value={offered.length} tone={offered.length ? "warning" : "default"} />
        <StatTile label="In progress" value={working.length} />
        <StatTile label="Delivered this week" value={doneThisWeek} />
        <StatTile
          label="Cash with riders"
          value={`₹${cash.reduce((n, c) => n + Number(c._sum.amount ?? 0), 0).toLocaleString("en-IN")}`}
          hint={cash.length ? "Confirm once counted" : "All handed in"}
        />
      </div>
      <Panel title={`Waiting for you (${offered.length})`} bodyClassName="p-0">
        {offered.length === 0 ? (
          // A line, not a 200px empty block above the orders that need work.
          <p className="px-5 py-4 text-sm text-muted-foreground">No new orders. Each one shows up here with the time you have to answer it.</p>
        ) : (
          <ul className="divide-y">{offered.map(card)}</ul>
        )}
      </Panel>
      <Panel title={`In progress (${working.length})`} bodyClassName="p-0">
        {working.length === 0 ? (
          <EmptyRow message="Nothing in progress" hint="Orders you accept move here until they're delivered." />
        ) : (
          <ul className="divide-y">{working.map(card)}</ul>
        )}
      </Panel>
      {cash.length > 0 && (
        <Panel
          title="Cash with riders"
          description="Cash on delivery your riders have collected and not yet handed in. Confirm once you've counted it."
          bodyClassName="p-0"
        >
          <ul className="divide-y">
            {cash.map((c) => (
              <li key={c.riderId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
                <span>
                  <span className="font-medium">{riderName(c.riderId) ?? "Former rider"}</span> · ₹
                  {Number(c._sum.amount ?? 0).toLocaleString("en-IN")} from {c._count} drop{c._count === 1 ? "" : "s"}
                </span>
                {canAccept && <ConfirmCashButton slug={slug} riderId={c.riderId} />}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {doneTotal > 0 && (
        <Panel title="Delivered" description="Newest first." bodyClassName="p-0">
          <ul className="divide-y">{done.map(card)}</ul>
          <AdminPagination
            page={doneAt.page}
            totalPages={doneAt.pages(doneTotal)}
            total={doneTotal}
            pathname={`/outlet/${slug}/orders`}
            searchParams={search}
            noun={["delivery", "deliveries"]}
          />
        </Panel>
      )}
      {complaintCount > 0 && (
        <Panel
          title="Complaints"
          description="What customers reported about your deliveries, last 60 days. Upheld ones you were at fault for count against your quality score."
          bodyClassName="p-0"
        >
          <ul className="divide-y">
            {complaints.map((c) => (
              <li key={c.id} className="space-y-1 px-5 py-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p className="font-medium">
                    {c.order.orderNumber} · {c.reason}
                  </p>
                  <StatusPill status={c.status} />
                </div>
                <p className="text-muted-foreground">
                  {c.order.items
                    .filter((i) => c.itemIds.includes(i.id))
                    .map((i) => `${i.quantity} × ${i.name}`)
                    .join(", ")}
                </p>
                {c.description && <p>{c.description}</p>}
                {c.images.length > 0 && <PrivateImageGallery keys={c.images} alt="Customer's photo" size={56} />}
                {c.resolution && (
                  <p className="text-muted-foreground">
                    Decided: {c.resolution.toLowerCase()}
                    {c.outletAtFault ? ", your outlet at fault" : ""}
                    {c.adminNotes ? `. ${c.adminNotes}` : ""}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <AdminPagination
            page={complaintsAt.page}
            totalPages={complaintsAt.pages(complaintCount)}
            total={complaintCount}
            pathname={`/outlet/${slug}/orders`}
            searchParams={search}
            param="complaintsPage"
            noun={["complaint", "complaints"]}
          />
        </Panel>
      )}
    </>
  );
}

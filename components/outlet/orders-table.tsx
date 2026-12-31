import type { ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, Clock, StickyNote } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusPill } from "@/components/shared/status-pill";
import { SelectAllOrders } from "@/components/outlet/bulk-orders-bar";
import { DeliveryRowActions, RowRiderPicker } from "@/components/outlet/delivery-row-actions";
import type { OutletDeliveryRow } from "@/components/outlet/delivery-card";
import { deliveryStatusLabel, deliveryWay, formatArrival } from "@/lib/constants";
import { cn } from "@/lib/utils";

/** Statuses where the delivery person can still be changed from the row. */
const RIDER_PICKABLE = ["ACCEPTED", "PREPARING", "READY", "DELIVERY_FAILED"];
const stamp = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * The outlet's orders as one dense row each: who, what, by when, who takes
 * it, and the next step as a button. Used by Orders and by Today.
 */
export function OutletOrdersTable({
  deliveries,
  slug,
  riders,
  canAccept,
  canUpdate,
  done = false,
  selectable = false,
  heads,
}: {
  deliveries: Array<OutletDeliveryRow & { deliveredAt?: Date | null }>;
  slug: string;
  riders: Array<{ id: string; label: string }>;
  canAccept: boolean;
  canUpdate: boolean;
  /** Delivered view: show when it was delivered instead of the deadline. */
  done?: boolean;
  /** Tick boxes for the bulk bar (the page renders BulkOrdersBar). */
  selectable?: boolean;
  /** Sortable headers from the page; plain labels otherwise. */
  heads?: { order: ReactNode; due: ReactNode; status: ReactNode };
}) {
  const riderName = (id: string | null) => riders.find((r) => r.id === id)?.label ?? null;
  const base = `/outlet/${slug}/orders`;
  return (
    <div className="overflow-x-auto">
      <Table className="min-w-[60rem]">
        <TableHeader>
          <TableRow className="bg-pn-neutral-50/70 hover:bg-pn-neutral-50/70">
            {selectable && (
              <TableHead className="w-10 pl-5">
                <SelectAllOrders />
              </TableHead>
            )}
            {heads?.order ?? <TableHead className={cn(!selectable && "pl-5")}>Order</TableHead>}
            <TableHead>Customer</TableHead>
            <TableHead>Items</TableHead>
            {heads?.due ?? <TableHead>{done ? "Delivered" : "Due"}</TableHead>}
            <TableHead>Delivery person</TableHead>
            {heads?.status ?? <TableHead>Status</TableHead>}
            <TableHead className="pr-5 text-right">Next step</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {deliveries.map((d) => {
            const a = d.order.address;
            const units = d.items.reduce((n, i) => n + i.quantity, 0);
            const summary = d.items.map((i) => `${i.quantity} × ${i.name}`).join(", ");
            const tickable = selectable && ["OFFERED", "ACCEPTED", "PREPARING"].includes(d.status);
            const pickRider = canUpdate && d.mode === "LOCAL" && RIDER_PICKABLE.includes(d.status);
            const open = d.status !== "DELIVERED";
            return (
              <TableRow key={d.id} className={d.status === "OFFERED" || d.status === "DELIVERY_FAILED" ? "bg-pn-warning-tint/40" : undefined}>
                {selectable && (
                  <TableCell className="pl-5">
                    {tickable && (
                      <input
                        type="checkbox"
                        name="deliveryId"
                        value={d.id}
                        form="bulk-orders"
                        aria-label={`Select ${d.order.orderNumber}`}
                        className="size-4 accent-pn-green-700"
                      />
                    )}
                  </TableCell>
                )}
                <TableCell className={cn(!selectable && "pl-5")}>
                  <Link href={`${base}/${d.id}`} className="font-mono text-[0.8125rem] font-medium underline-offset-2 hover:underline">
                    {d.order.orderNumber}
                  </Link>
                  <p className="text-xs text-muted-foreground">{deliveryWay(d.mode)}</p>
                </TableCell>
                <TableCell className="max-w-40">
                  {a ? (
                    <>
                      <p className="truncate" title={open ? `${a.addressLine1}, ${a.city} ${a.pincode}` : undefined}>
                        {a.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {open && (
                          <>
                            <a href={`tel:${a.phone}`} className="underline-offset-2 hover:underline">
                              {a.phone}
                            </a>
                            {" · "}
                          </>
                        )}
                        {a.pincode}
                      </p>
                    </>
                  ) : (
                    <p className="truncate">{d.order.user.name ?? "No name given"}</p>
                  )}
                </TableCell>
                <TableCell className="max-w-56">
                  <p className="truncate" title={summary}>
                    {summary}
                  </p>
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    {units} item{units === 1 ? "" : "s"}
                    {d.order.notes && open && (
                      <span className="inline-flex items-center gap-0.5 text-pn-warning-ink" title={d.order.notes}>
                        · <StickyNote className="size-3" aria-hidden /> note
                      </span>
                    )}
                  </p>
                </TableCell>
                {done ? (
                  <TableCell className="tabular-nums text-muted-foreground">{stamp.format(d.deliveredAt ?? d.createdAt)}</TableCell>
                ) : (
                  <TableCell>
                    {d.status === "OFFERED" && d.offerExpiresAt ? (
                      <span className="inline-flex items-center gap-1 font-medium text-pn-warning-ink">
                        <Clock className="size-3.5" aria-hidden />
                        Answer by {stamp.format(d.offerExpiresAt)}
                      </span>
                    ) : d.status === "DELIVERY_FAILED" ? (
                      <span className="inline-flex items-center gap-1 font-medium text-pn-warning-ink" title={d.failReason ?? undefined}>
                        <AlertTriangle className="size-3.5" aria-hidden />
                        Attempt {d.attempts} failed
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        {d.mode === "PICKUP" ? "When they collect it" : formatArrival(d.etaDaysMin, d.etaDaysMax, d.createdAt).replace(/^Arrives /, "")}
                      </span>
                    )}
                    <p className="text-xs text-muted-foreground tabular-nums">Placed {stamp.format(d.createdAt)}</p>
                  </TableCell>
                )}
                <TableCell>
                  {pickRider ? (
                    <RowRiderPicker slug={slug} deliveryId={d.id} riderId={d.riderId} riders={riders} />
                  ) : (
                    <span className={cn(!d.riderId && "text-muted-foreground")}>
                      {d.mode === "COURIER" ? (d.trackingNumber ? `AWB ${d.trackingNumber}` : "Courier") : (riderName(d.riderId) ?? "—")}
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  <StatusPill status={d.status} label={deliveryStatusLabel(d)} />
                </TableCell>
                <TableCell className="pr-5">
                  <DeliveryRowActions
                    slug={slug}
                    deliveryId={d.id}
                    orderNumber={d.order.orderNumber}
                    status={d.status}
                    mode={d.mode}
                    riderId={d.riderId}
                    canAccept={canAccept}
                    canUpdate={canUpdate}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

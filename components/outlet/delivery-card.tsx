import { AlertTriangle, Clock } from "lucide-react";
import { deliveryStatusLabel, formatArrival } from "@/lib/constants";
import { StatusPill } from "@/components/shared/status-pill";
import { DeliveryActions } from "@/components/outlet/delivery-actions";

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

/** What the outlet's order pages load for each delivery (OUTLET_DELIVERY_INCLUDE). */
export const OUTLET_DELIVERY_INCLUDE = {
  items: { where: { cancelledAt: null }, select: { id: true, name: true, quantity: true } },
  order: {
    select: {
      orderNumber: true,
      createdAt: true,
      notes: true,
      user: { select: { name: true } },
      address: {
        select: { name: true, phone: true, addressLine1: true, addressLine2: true, city: true, pincode: true },
      },
    },
  },
} as const;

export type OutletDeliveryRow = {
  id: string;
  status: string;
  mode: string;
  etaDaysMin: number;
  etaDaysMax: number;
  createdAt: Date;
  offerExpiresAt: Date | null;
  riderId: string | null;
  trackingNumber: string | null;
  courierName: string | null;
  attempts: number;
  failReason: string | null;
  proofNote: string | null;
  items: Array<{ id: string; name: string; quantity: number }>;
  order: {
    orderNumber: string;
    notes: string | null;
    user: { name: string | null };
    address: {
      name: string;
      phone: string;
      addressLine1: string;
      addressLine2: string | null;
      city: string;
      pincode: string;
    } | null;
  };
};

/**
 * One delivery as the outlet works it: what to send, to whom, by when, and
 * the next step as a button right there. Customer contact shows only while
 * the delivery is open — the outlet needs it to deliver, not afterwards.
 */
export function OutletDeliveryCard({
  d,
  slug,
  riders,
  canAccept,
  canUpdate,
  selectable,
}: {
  d: OutletDeliveryRow;
  slug: string;
  riders: Array<{ id: string; label: string }>;
  canAccept: boolean;
  canUpdate: boolean;
  /** Show a checkbox for bulk actions (form="bulk-orders"). */
  selectable?: boolean;
}) {
  const open = d.status !== "DELIVERED";
  const a = d.order.address;
  const riderName = riders.find((r) => r.id === d.riderId)?.label ?? null;
  return (
    <li className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {selectable && (
            <input
              type="checkbox"
              name="deliveryId"
              value={d.id}
              form="bulk-orders"
              aria-label={`Select ${d.order.orderNumber}`}
              className="mt-1 size-5 accent-pn-green-700"
            />
          )}
          <div>
            <p className="font-medium">
              {d.order.orderNumber}
              <span className="text-sm font-normal text-muted-foreground">
                {" "}
                {d.mode === "PICKUP" ? (
                  "· bought in your shop, paid online"
                ) : (
                  <>
                    · {d.mode === "COURIER" ? "Courier" : "Your delivery people"} · promised{" "}
                    {formatArrival(d.etaDaysMin, d.etaDaysMax, d.createdAt).replace(/^Arrives /, "")}
                  </>
                )}
              </span>
            </p>
            {d.status === "OFFERED" && d.offerExpiresAt && (
              <p className={`mt-1 ${urgent}`}>
                <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
                Answer by {time.format(d.offerExpiresAt)}, or it goes to another nursery
              </p>
            )}
          </div>
        </div>
        <StatusPill status={d.status} label={deliveryStatusLabel(d)} />
      </div>
      <ul className="text-sm">
        {d.items.map((i) => (
          <li key={i.id}>
            {i.quantity} × {i.name}
          </li>
        ))}
      </ul>
      {d.order.notes && open && <p className="rounded-md bg-muted/50 px-3 py-2 text-sm">Note: {d.order.notes}</p>}
      {d.mode === "PICKUP" && <p className="text-sm text-muted-foreground">Customer: {d.order.user.name ?? "No name given"}</p>}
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
        <p className="text-sm text-muted-foreground">Delivery person: {riderName ?? "no longer on your team"}</p>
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
        riders={riders}
        riderId={d.riderId}
      />
    </li>
  );
}

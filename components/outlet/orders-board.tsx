import Link from "next/link";
import { AlertTriangle, Bike, Clock, StickyNote } from "lucide-react";
import { ItemThumb } from "@/components/shared/item-thumb";
import { DeliveryRowActions, RowRiderPicker } from "@/components/outlet/delivery-row-actions";
import type { OutletDeliveryRow } from "@/components/outlet/delivery-row";
import { formatArrival } from "@/lib/constants";
import { cn } from "@/lib/utils";

const clock = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

/** One column of Today's board: a step, how many wait there, and the first few as cards. */
export function BoardColumn({ title, count, note, more, children }: { title: string; count: number; note: string; more: string; children: React.ReactNode[] }) {
  return (
    <section
      aria-label={`${title}: ${count}`}
      className={cn("flex min-w-0 flex-col gap-2.5 rounded-[1.75rem] bg-pn-sage-200 p-3", count === 0 && "max-lg:hidden")}
    >
      <div className="flex items-center gap-2.5 px-2 pt-1 pb-0.5">
        <h2 className="text-[1.0625rem] font-bold">{title}</h2>
        <span className="grid h-7 min-w-7 place-items-center rounded-full bg-pn-ivory px-2 text-sm font-bold tabular-nums">{count}</span>
        <span className="ml-auto text-[0.8125rem] text-pn-neutral-700">{note}</span>
      </div>
      {children.length > 0 ? (
        <ul className="space-y-2.5">{children}</ul>
      ) : (
        <p className="px-2 pt-2 pb-6 text-sm text-pn-neutral-700">Nothing here right now.</p>
      )}
      {count > children.length && (
        <Link href={more} className="grid min-h-11 place-items-center rounded-2xl text-sm font-bold text-pn-green-700 hover:bg-pn-sage-300/60">
          See {count - children.length} more
        </Link>
      )}
    </section>
  );
}

/** One order on the board: who, how much, what it looks like, by when, and its next step. */
export function BoardCard({
  d,
  slug,
  riders,
  canAccept,
  canUpdate,
  selectable = false,
}: {
  d: OutletDeliveryRow;
  slug: string;
  riders: Array<{ id: string; label: string }>;
  canAccept: boolean;
  canUpdate: boolean;
  /** A tick box for the bulk bar (the page renders BulkOrdersBar). */
  selectable?: boolean;
}) {
  const a = d.order.address;
  const total = d.items.reduce((n, i) => n + Number(i.total), 0);
  const rider = riders.find((r) => r.id === d.riderId)?.label;
  const way = d.mode === "PICKUP" ? "Picks up at the shop" : d.mode === "COURIER" ? "Courier" : "Home delivery";
  const needsRider = canUpdate && d.mode === "LOCAL" && !d.riderId && ["READY", "DELIVERY_FAILED"].includes(d.status);
  return (
    <li className="flex flex-col gap-3 rounded-3xl bg-pn-ivory p-4 shadow-pn-xs">
      <div className="flex items-start gap-3">
        {selectable && ["OFFERED", "ACCEPTED", "PREPARING"].includes(d.status) && (
          <input
            type="checkbox"
            name="deliveryId"
            value={d.id}
            form="bulk-orders"
            aria-label={`Select ${d.order.orderNumber}`}
            className="mt-0.5 size-6 shrink-0 accent-pn-green-700"
          />
        )}
        <Link href={`/outlet/${slug}/orders/${d.id}`} className="group flex min-w-0 flex-1 items-start justify-between gap-3 rounded-lg outline-offset-4">
          <span className="min-w-0">
            <span className="block truncate text-base font-bold underline-offset-4 group-hover:underline">
              {a?.name ?? d.order.user.name ?? "No name given"}
            </span>
            <span className="block text-[0.8125rem] text-pn-neutral-650">
              {way}
              {a ? ` · ${a.city}` : ""} · <span className="inline-block">{d.order.orderNumber}</span>
            </span>
          </span>
          <span className="shrink-0 text-lg font-extrabold tracking-tight tabular-nums">{inr(total)}</span>
        </Link>
      </div>
      <ul className="flex flex-wrap gap-1.5" aria-label="Items">
        {d.items.slice(0, 4).map((i) => (
          <li key={i.id} className="relative" title={`${i.quantity} × ${i.name}`}>
            <ItemThumb src={i.variant.product.media[0]?.url} className="size-14" />
            {i.quantity > 1 && (
              <span aria-hidden className="absolute -right-1 -bottom-1 rounded-full bg-pn-green-900 px-1.5 text-[0.6875rem] font-bold text-pn-neutral-0">
                {i.quantity}
              </span>
            )}
            <span className="sr-only">
              {i.quantity} × {i.name}
            </span>
          </li>
        ))}
        {d.items.length > 4 && <li className="grid size-14 place-items-center rounded-xl bg-pn-cream text-sm font-bold">+{d.items.length - 4}</li>}
      </ul>
      {d.order.notes && (
        <p className="flex gap-2 rounded-xl bg-pn-gold-100 px-3 py-2 text-[0.8125rem]">
          <StickyNote className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="line-clamp-2">{d.order.notes}</span>
        </p>
      )}
      <p
        className={cn(
          "flex items-start gap-1.5 text-[0.8125rem] font-semibold [&_svg]:mt-0.5",
          d.status === "OFFERED" || d.status === "DELIVERY_FAILED" ? "text-pn-warning-ink" : "text-pn-neutral-700",
        )}
      >
        {d.status === "OFFERED" && d.offerExpiresAt ? (
          <>
            <Clock className="size-3.5 shrink-0" aria-hidden />
            Answer by {clock.format(d.offerExpiresAt)}, then it goes to another shop
          </>
        ) : d.status === "DELIVERY_FAILED" ? (
          <>
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
            Attempt {d.attempts} failed{d.failReason ? `: ${d.failReason}` : ""}
          </>
        ) : rider && d.mode === "LOCAL" ? (
          <>
            <Bike className="size-3.5 shrink-0" aria-hidden />
            {rider} takes it · {formatArrival(d.etaDaysMin, d.etaDaysMax, d.createdAt)}
          </>
        ) : d.mode === "PICKUP" ? (
          "Paid online"
        ) : (
          <>
            <Clock className="size-3.5 shrink-0" aria-hidden />
            {formatArrival(d.etaDaysMin, d.etaDaysMax, d.createdAt)}
          </>
        )}
      </p>
      <div className="mt-auto space-y-2">
        {needsRider && <RowRiderPicker slug={slug} deliveryId={d.id} riderId={d.riderId} riders={riders} />}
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
      </div>
    </li>
  );
}

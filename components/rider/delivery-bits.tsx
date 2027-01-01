import Link from "next/link";
import { Banknote, CheckCircle2, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusPill } from "@/components/shared/status-pill";
import { ItemThumb } from "@/components/shared/item-thumb";
import { DELIVERY_STATUS_LABELS } from "@/lib/constants";
import { dropName, isOpen, isPacking, itemCount, paise, photoOf, rupees, shortDate, type RunDelivery } from "@/lib/rider-run";

/** Call / Directions / Chat: one look and one 44px height for every way out of a delivery. */
export const chip =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[0.875rem] border border-pn-neutral-300 bg-pn-ivory px-3 font-bold transition-colors hover:bg-pn-sage-100 [&_svg]:shrink-0";

/** The drop's number, the same as its pin on the map. */
export function DropNumber({ n, muted, small }: { n: number; muted?: boolean; small?: boolean }) {
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full font-bold tabular-nums",
        small ? "size-6 text-xs" : "size-9 text-sm",
        muted ? "bg-pn-neutral-200 text-pn-neutral-700" : "bg-pn-green-700 text-pn-neutral-0"
      )}
    >
      {n}
    </span>
  );
}

/** Whether to take money, readable at arm's length. */
export function MoneyBadge({ cod, paidBy, className }: { cod: number; paidBy?: string; className?: string }) {
  return cod > 0 ? (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full whitespace-nowrap bg-pn-gold-100 px-3 py-1.5 text-sm font-bold text-pn-warning-ink", className)}>
      <Banknote className="size-4" aria-hidden />
      Collect {rupees(cod)}
    </span>
  ) : (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full whitespace-nowrap bg-pn-sage-100 px-3 py-1.5 text-sm font-semibold text-pn-green-700", className)}>
      <CheckCircle2 className="size-4" aria-hidden />
      Already paid{paidBy ? ` · ${paidBy}` : ""}
    </span>
  );
}

export function DeliveryStatus({ status }: { status: string }) {
  return <StatusPill status={status} label={DELIVERY_STATUS_LABELS[status] ?? status} />;
}

/** One delivery as a tappable row: stop number, photo, who and where, status and money. Opens its page. */
export function DropRow({ d, n, cod, showStatus = false }: { d: RunDelivery; n?: number; cod: number; showStatus?: boolean }) {
  const packing = isPacking(d.status);
  const a = packing ? null : d.order.address;
  const count = itemCount(d);
  return (
    <li>
      <Link href={`/rider/deliveries/${d.id}`} className="flex min-h-20 items-center gap-3 rounded-3xl bg-pn-ivory p-3 pr-4 shadow-pn-xs transition-shadow hover:shadow-pn-sm">
        <span className="relative shrink-0">
          <ItemThumb src={photoOf(d.items[0])} className="size-14 rounded-2xl" />
          {n !== undefined && (
            <span className="absolute -top-1.5 -left-1.5 rounded-full ring-2 ring-pn-ivory">
              <DropNumber n={n} muted={packing} small />
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block truncate font-bold">{dropName(d)}</span>
          <span className="line-clamp-2 text-sm text-pn-neutral-650">
            {a ? `${a.addressLine1}, ${a.city}` : d.order.orderNumber} · {count} item{count === 1 ? "" : "s"}
          </span>
          {showStatus && <DeliveryStatus status={d.status} />}
        </span>
        <span className="shrink-0 text-right">
          {d.status === "DELIVERY_FAILED" ? (
            <span className="text-sm font-semibold text-pn-danger-ink">Bring back</span>
          ) : d.cashCollection ? (
            <span className="block font-bold tabular-nums">
              {rupees(paise(d.cashCollection.amount))}
              <span className="block text-xs font-medium text-pn-neutral-650">{d.cashCollection.mode === "UPI" ? "by UPI" : "cash"}</span>
            </span>
          ) : isOpen(d.status) ? (
            <MoneyBadge cod={cod} className="px-2.5 py-1 text-xs" />
          ) : (
            <span className="text-sm text-pn-neutral-650">Already paid</span>
          )}
          {!isOpen(d.status) && <span className="block text-xs text-pn-neutral-650">{shortDate(d.deliveredAt ?? d.createdAt)}</span>}
        </span>
        <ChevronRight className="size-4 shrink-0 text-pn-neutral-650" aria-hidden />
      </Link>
    </li>
  );
}

/** The ivory sheet every list and card sits on. */
export const sheet = "overflow-hidden rounded-3xl bg-pn-ivory shadow-pn-xs";

import Link from "next/link";
import { Banknote, CheckCircle2, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { StatusPill } from "@/components/shared/status-pill";
import { DELIVERY_STATUS_LABELS } from "@/lib/constants";

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** Call / Directions / Chat: one look and one 44px height for every way out of a delivery. */
export const chip =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-pn-neutral-0 px-2 font-medium ring-1 ring-pn-neutral-300 transition-colors hover:bg-pn-sage-50 [&_svg]:shrink-0";

/** The drop's number, the same as its pin on the map. */
export function DropNumber({ n, muted, small }: { n: number; muted?: boolean; small?: boolean }) {
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full font-semibold tabular-nums",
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
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full whitespace-nowrap bg-pn-warning-tint px-3 py-1.5 text-sm font-semibold text-pn-warning-ink", className)}>
      <Banknote className="size-4" aria-hidden />
      Collect {rupees(cod)}
    </span>
  ) : (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full whitespace-nowrap bg-pn-sage-100 px-3 py-1.5 text-sm font-semibold text-pn-green-700", className)}>
      <CheckCircle2 className="size-4" aria-hidden />
      Prepaid{paidBy ? ` · ${paidBy}` : ""}
    </span>
  );
}

export function DeliveryStatus({ status }: { status: string }) {
  return <StatusPill status={status} label={DELIVERY_STATUS_LABELS[status] ?? status} />;
}

/** One delivery as a tappable row: number, order, where, money. Opens its page. */
export function DropRow({
  id,
  n,
  orderNumber,
  line,
  right,
  muted,
}: {
  id: string;
  n?: number;
  orderNumber: string;
  line: React.ReactNode;
  right: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <li>
      <Link
        href={`/rider/deliveries/${id}`}
        className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-pn-sage-50 active:bg-pn-sage-100"
      >
        {n !== undefined && <DropNumber n={n} muted={muted} />}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{orderNumber}</span>
          <span className="block truncate text-sm text-pn-neutral-650">{line}</span>
        </span>
        {right}
        <ChevronRight className="size-4 shrink-0 text-pn-neutral-650" aria-hidden />
      </Link>
    </li>
  );
}

/** The ivory sheet every list and card sits on. */
export const sheet = "overflow-hidden rounded-[1.25rem] bg-pn-ivory ring-1 ring-pn-neutral-200";

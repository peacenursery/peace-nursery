import { Check, CircleDashed, Loader, Truck, XCircle } from "lucide-react";
import { orderStatusLabel } from "@/lib/constants";
import { cn } from "@/lib/utils";

/**
 * Status as an icon, a word and a tone — never a tone alone (Guide §27), and
 * never the raw enum, which is what the account pages used to print.
 */
const TONES: Record<
  string,
  { icon: typeof Check; className: string }
> = {
  PENDING: { icon: CircleDashed, className: "bg-pn-neutral-200 text-pn-neutral-800" },
  CONFIRMED: { icon: Check, className: "bg-pn-sage-100 text-pn-green-700" },
  PROCESSING: { icon: Loader, className: "bg-pn-sage-100 text-pn-green-700" },
  PACKED: { icon: Loader, className: "bg-pn-sage-100 text-pn-green-700" },
  OUT_FOR_DELIVERY: { icon: Truck, className: "bg-pn-gold-100 text-pn-gold-700" },
  DELIVERED: { icon: Check, className: "bg-pn-green-600 text-white" },
  CANCELLED: { icon: XCircle, className: "bg-destructive/10 text-destructive" },
  REFUNDED: { icon: XCircle, className: "bg-destructive/10 text-destructive" },
};

export function OrderStatusBadge({
  status,
  commerceMode,
  className,
}: {
  status: string;
  commerceMode?: string | null;
  className?: string;
}) {
  const tone = TONES[status] ?? TONES.PENDING;
  const Icon = tone.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
        tone.className,
        className
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {orderStatusLabel(status, commerceMode ?? "STANDARD")}
    </span>
  );
}

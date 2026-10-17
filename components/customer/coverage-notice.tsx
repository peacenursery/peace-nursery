import { MapPin, Store, Truck } from "lucide-react";
import { WaitlistForm } from "@/components/customer/waitlist-form";
import type { VisitorCatalogue } from "@/lib/delivery-availability";

/**
 * One line above a product grid saying where its products come from, so the
 * grid's contents are never a mystery (docs/MARKETPLACE_PLAN.md §9.1).
 *
 * Not served is a calm state with a way forward, never an error colour
 * (Guide §13).
 */
export function CoverageNotice({ visitor }: { visitor: VisitorCatalogue }) {
  const { pincode, coverage, status } = visitor;

  if (status === "NONE" && pincode) {
    return (
      <div className="pn-card space-y-3 p-5">
        <p className="flex items-center gap-2 font-medium">
          <MapPin className="size-4 shrink-0" aria-hidden />
          We don&apos;t deliver to {pincode} yet.
        </p>
        <p className="text-sm text-muted-foreground">
          No nursery on Peace Nursery reaches this pincode, and our courier
          doesn&apos;t go there. Try another pincode from the header, or ask us to
          tell you when that changes.
        </p>
        <WaitlistForm pincode={pincode} />
      </div>
    );
  }

  if (status === "LOCAL") {
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <Store className="size-4 shrink-0" aria-hidden />
        <span>Nurseries delivering to {pincode}:</span>
        {coverage.local.map((outlet, i) => (
          <span key={outlet.id} className="font-medium text-foreground">
            {outlet.name}
            {i < coverage.local.length - 1 ? " ·" : ""}
          </span>
        ))}
      </p>
    );
  }

  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <Truck className="size-4 shrink-0" aria-hidden />
      {status === "COURIER"
        ? `No nursery delivers to ${pincode} directly, so these ship by courier.`
        : "Showing what ships anywhere in India. Set your pincode to see nurseries near you."}
    </p>
  );
}

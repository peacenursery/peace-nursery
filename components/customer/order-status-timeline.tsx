import { cn } from "@/lib/utils";
import {
  Clock,
  CheckCircle2,
  Package,
  PackageCheck,
  Truck,
  Home,
  ShoppingBag,
  Hand,
  Box,
  type LucideIcon,
} from "lucide-react";
import {
  ORDER_PROGRESS_ORDER,
  ORDER_STATUSES,
  ORDER_STEP_LABELS,
} from "@/lib/constants";

/**
 * Both modes walk the same ORDER_PROGRESS_ORDER keys — only the wording and
 * the icon change. Deriving the steps from the shared constant is what stops
 * this component drifting away from what the admin side actually writes; the
 * previous hand-maintained QUICK list looked for PICKING/PACKING/READY, which
 * nothing ever set, so every Quick order rendered an empty timeline.
 */
const STEP_ICONS: Record<"STANDARD" | "QUICK", Record<string, LucideIcon>> = {
  STANDARD: {
    PENDING: Clock,
    CONFIRMED: CheckCircle2,
    PROCESSING: Package,
    PACKED: PackageCheck,
    OUT_FOR_DELIVERY: Truck,
    DELIVERED: Home,
  },
  QUICK: {
    PENDING: Clock,
    CONFIRMED: CheckCircle2,
    PROCESSING: Hand,
    PACKED: ShoppingBag,
    OUT_FOR_DELIVERY: Box,
    DELIVERED: Home,
  },
};

interface OrderStatusTimelineProps {
  currentStatus: string;
  commerceMode: string;
  estimatedDeliveryAt?: string | null;
}

export function OrderStatusTimeline({
  currentStatus,
  commerceMode,
  estimatedDeliveryAt,
}: OrderStatusTimelineProps) {
  const mode = commerceMode === "QUICK" ? "QUICK" : "STANDARD";
  const steps = ORDER_PROGRESS_ORDER.map((key) => ({
    key,
    label: ORDER_STEP_LABELS[mode][key],
    icon: STEP_ICONS[mode][key],
  }));

  if (currentStatus === ORDER_STATUSES.CANCELLED) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground">
          <Package className="size-4" aria-hidden />
        </span>
        <div>
          <p className="font-medium text-destructive">Cancelled</p>
          <p className="text-sm text-muted-foreground">
            This order was cancelled and will not be delivered.
          </p>
        </div>
      </div>
    );
  }

  // REFUNDED leaves the happy path like CANCELLED does, so it gets its own
  // panel rather than a timeline with nothing highlighted.
  if (currentStatus === ORDER_STATUSES.REFUNDED) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-pn-sage-100 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-pn-neutral-600 text-white">
          <Package className="size-4" aria-hidden />
        </span>
        <div>
          <p className="font-medium">Refunded</p>
          <p className="text-sm text-muted-foreground">
            The money for this order has gone back to you.
          </p>
        </div>
      </div>
    );
  }

  const currentIndex = steps.findIndex((s) => s.key === currentStatus);

  return (
    <ol className="space-y-1">
      {steps.map((step, i) => {
        const isComplete = i < currentIndex;
        const isCurrent = i === currentIndex;
        const isFuture = i > currentIndex;
        const Icon = step.icon;

        return (
          <li
            key={step.key}
            className="flex gap-3"
            aria-current={isCurrent ? "step" : undefined}
          >
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full",
                  isComplete && "bg-primary text-primary-foreground",
                  isCurrent &&
                    "bg-primary text-primary-foreground ring-4 ring-pn-marigold",
                  isFuture &&
                    "border border-border bg-pn-ivory text-muted-foreground"
                )}
              >
                {isComplete ? (
                  <CheckCircle2 className="size-4" aria-hidden />
                ) : (
                  <Icon className="size-4" aria-hidden />
                )}
              </span>
              {i < steps.length - 1 && (
                <span
                  className={cn(
                    "my-1 h-6 w-0.5 rounded-full",
                    isComplete ? "bg-primary" : "bg-border"
                  )}
                />
              )}
            </div>

            <div className="pt-1.5">
              {/* The state is written out, not just drawn — a step's status
                  must not depend on reading a fill colour (Guide §27). Future
                  steps use a muted token rather than opacity, which would drop
                  them below the contrast floor. */}
              <p
                className={cn(
                  "text-sm font-medium",
                  isCurrent && "text-primary",
                  isFuture && "text-muted-foreground"
                )}
              >
                {step.label}
                <span className="sr-only">
                  {isComplete ? " — done" : isCurrent ? " — current step" : " — still to come"}
                </span>
              </p>
              {isCurrent &&
                step.key === ORDER_STATUSES.OUT_FOR_DELIVERY &&
                estimatedDeliveryAt && (
                  <p className="text-xs text-muted-foreground">
                    Expected{" "}
                    {new Date(estimatedDeliveryAt).toLocaleDateString("en-IN", {
                      month: "short",
                      day: "numeric",
                    })}
                  </p>
                )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

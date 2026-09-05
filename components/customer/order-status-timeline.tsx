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
      <div className="flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
        <div className="flex size-8 items-center justify-center rounded-full bg-destructive text-destructive-foreground">
          <Package className="size-4" />
        </div>
        <div>
          <p className="font-medium text-destructive">Order Cancelled</p>
          <p className="text-sm text-muted-foreground">
            This order has been cancelled.
          </p>
        </div>
      </div>
    );
  }

  // REFUNDED leaves the happy path like CANCELLED does, so it gets its own
  // panel rather than a timeline with nothing highlighted.
  if (currentStatus === ORDER_STATUSES.REFUNDED) {
    return (
      <div className="flex items-center gap-3 rounded-lg border bg-muted/40 p-4">
        <div className="flex size-8 items-center justify-center rounded-full bg-muted-foreground text-background">
          <Package className="size-4" />
        </div>
        <div>
          <p className="font-medium">Order Refunded</p>
          <p className="text-sm text-muted-foreground">
            This order has been refunded.
          </p>
        </div>
      </div>
    );
  }

  const currentIndex = steps.findIndex((s) => s.key === currentStatus);

  return (
    <div className="space-y-1">
      {steps.map((step, i) => {
        const isComplete = i < currentIndex;
        const isCurrent = i === currentIndex;
        const isFuture = i > currentIndex;
        const Icon = step.icon;

        return (
          <div key={step.key} className="flex gap-3">
            <div className="flex flex-col items-center">
              <div
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full",
                  isComplete && "bg-primary text-primary-foreground",
                  isCurrent && "bg-primary text-primary-foreground ring-4 ring-primary/20",
                  isFuture && "bg-muted text-muted-foreground"
                )}
              >
                {isComplete ? (
                  <CheckCircle2 className="size-4" />
                ) : (
                  <Icon className="size-4" />
                )}
              </div>
              {i < steps.length - 1 && (
                <div
                  className={cn(
                    "my-1 h-6 w-0.5 rounded-full",
                    isComplete ? "bg-primary" : "bg-muted"
                  )}
                />
              )}
            </div>
            <div className={cn("pt-1", isFuture && "opacity-50")}>
              <p className={cn("text-sm font-medium", isCurrent && "text-primary")}>
                {step.label}
              </p>
              {isCurrent && step.key === ORDER_STATUSES.OUT_FOR_DELIVERY && estimatedDeliveryAt && (
                <p className="text-xs text-muted-foreground">
                  Est. delivery:{" "}
                  {new Date(estimatedDeliveryAt).toLocaleDateString("en-IN", {
                    month: "short",
                    day: "numeric",
                  })}
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

import { cn } from "@/lib/utils";
import {
  Clock,
  CheckCircle2,
  Package,
  PackageCheck,
  Truck,
  Home,
  type LucideIcon,
} from "lucide-react";
import {
  ORDER_PROGRESS_ORDER,
  ORDER_STATUSES,
  ORDER_STEP_DETAILS,
  ORDER_STEP_LABELS,
} from "@/lib/constants";

/**
 * The steps are derived from ORDER_PROGRESS_ORDER, the same constant the
 * admin side writes, so this component cannot drift away from it.
 */
const STEP_ICONS: Record<string, LucideIcon> = {
  PENDING: Clock,
  CONFIRMED: CheckCircle2,
  PROCESSING: Package,
  PACKED: PackageCheck,
  OUT_FOR_DELIVERY: Truck,
  DELIVERED: Home,
};

/** Bought in a shop: nothing travels, and the last step is the counter. */
const PICKUP_WORDS: Record<string, { label: string; detail: string }> = {
  CONFIRMED: { label: "Paid", detail: "The shop has your order. Show your 4-digit code at the counter." },
  PROCESSING: { label: "Being packed", detail: "The shop is packing it." },
  PACKED: { label: "Ready to collect", detail: "Show your 4-digit code at the counter." },
  DELIVERED: { label: "Collected", detail: "Add it to My Plants for care reminders." },
};

interface OrderStatusTimelineProps {
  pickup?: boolean;
  currentStatus: string;
  estimatedDeliveryAt?: string | null;
  /**
   * When each status was reached, oldest first. Orders placed before the
   * status-history table existed have none, and their steps simply show no
   * time rather than a guessed one.
   */
  statusEvents?: { status: string; createdAt: string }[];
}

const timeFormatter = new Intl.DateTimeFormat("en-IN", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

export function OrderStatusTimeline({
  currentStatus,
  estimatedDeliveryAt,
  statusEvents = [],
  pickup = false,
}: OrderStatusTimelineProps) {
  // First occurrence wins: an operator moving a status back and forth adds
  // rows, and the customer should keep seeing when it first happened.
  const reachedAt = new Map<string, string>();
  for (const event of statusEvents) {
    if (!reachedAt.has(event.status)) reachedAt.set(event.status, event.createdAt);
  }

  const steps = ORDER_PROGRESS_ORDER.filter((key) => !(pickup && key === ORDER_STATUSES.OUT_FOR_DELIVERY)).map((key) => ({
    key,
    label: (pickup && PICKUP_WORDS[key]?.label) || ORDER_STEP_LABELS[key],
    detail: (pickup && PICKUP_WORDS[key]?.detail) || ORDER_STEP_DETAILS[key],
    icon: STEP_ICONS[key],
  }));

  if (currentStatus === ORDER_STATUSES.CANCELLED) {
    return (
      <div className="flex items-center gap-3 rounded-card border border-destructive/30 bg-destructive/5 p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground">
          <Package className="size-4" aria-hidden />
        </span>
        <div>
          <p className="font-medium text-destructive">Cancelled</p>
          <p className="text-sm text-muted-foreground">
            {pickup ? "This order was cancelled." : "This order was cancelled and will not be delivered."}
          </p>
        </div>
      </div>
    );
  }

  // REFUNDED leaves the happy path like CANCELLED does, so it gets its own
  // panel rather than a timeline with nothing highlighted.
  if (currentStatus === ORDER_STATUSES.REFUNDED) {
    return (
      <div className="flex items-center gap-3 rounded-card border border-border bg-pn-sage-100 p-4">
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
                // Grows with the step's text: a fixed height left a gap
                // beside any step that now carries a description.
                <span
                  className={cn(
                    "my-1 w-0.5 flex-1 rounded-full",
                    isComplete ? "bg-primary" : "bg-border"
                  )}
                />
              )}
            </div>

            <div className="pt-1.5 pb-4">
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

              {/* Reached steps explain themselves; steps still to come stay a
                  bare label, so the list reads as progress rather than as six
                  paragraphs of equal weight. */}
              {!isFuture && step.detail && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {step.detail}
                </p>
              )}

              {!isFuture && reachedAt.has(step.key) && (
                <time
                  dateTime={reachedAt.get(step.key)}
                  className="mt-1 block text-xs font-medium text-pn-neutral-600 tabular-nums"
                >
                  {timeFormatter.format(new Date(reachedAt.get(step.key)!))}
                </time>
              )}
              {isCurrent &&
                step.key === ORDER_STATUSES.OUT_FOR_DELIVERY &&
                estimatedDeliveryAt && (
                  <p className="text-xs text-muted-foreground">
                    Expected{" "}
                    {new Date(estimatedDeliveryAt).toLocaleDateString("en-IN", {
                      month: "short",
                      day: "numeric",
                      timeZone: "Asia/Kolkata",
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

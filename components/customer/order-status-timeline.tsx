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
} from "lucide-react";

const STANDARD_STEPS = [
  { key: "PENDING", label: "Order Placed", icon: Clock },
  { key: "CONFIRMED", label: "Confirmed", icon: CheckCircle2 },
  { key: "PROCESSING", label: "Processing", icon: Package },
  { key: "PACKED", label: "Packed", icon: PackageCheck },
  { key: "SHIPPED", label: "Shipped", icon: Truck },
  { key: "DELIVERED", label: "Delivered", icon: Home },
];

const QUICK_STEPS = [
  { key: "PENDING", label: "Order Placed", icon: Clock },
  { key: "CONFIRMED", label: "Confirmed", icon: CheckCircle2 },
  { key: "PICKING", label: "Picking", icon: Hand },
  { key: "PACKING", label: "Packing", icon: Box },
  { key: "READY", label: "Ready", icon: ShoppingBag },
  { key: "DELIVERED", label: "Delivered", icon: Home },
];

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
  const steps = commerceMode === "QUICK" ? QUICK_STEPS : STANDARD_STEPS;

  if (currentStatus === "CANCELLED") {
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
              {isCurrent && step.key === "SHIPPED" && estimatedDeliveryAt && (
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

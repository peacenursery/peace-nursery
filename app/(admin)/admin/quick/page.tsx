export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { Zap } from "lucide-react";
import { getOrders } from "@/lib/actions/orders";
import { getServiceZones } from "@/lib/actions/inventory";
import { QuickOrderCard } from "@/components/admin/quick-order-card";
import { PageHeader } from "@/components/admin/page-header";
import {
  DELIVERY_TIMEZONE,
  ORDER_STATUSES,
  ORDER_STEP_LABELS,
  QUICK_COMMERCE_ENABLED,
  QUICK_ETA_DEFAULT_MINUTES,
} from "@/lib/constants";

// Orders still physically in the store. Once an order goes OUT_FOR_DELIVERY
// it has left the building and drops off this board.
const QUEUE_STATUSES = [
  ORDER_STATUSES.CONFIRMED,
  ORDER_STATUSES.PROCESSING,
  ORDER_STATUSES.PACKED,
] as const;

// Derived from the action rather than restated, so a change to what
// getOrders selects surfaces here as a type error instead of being silently
// swallowed by `any`.
type QuickOrder = Awaited<ReturnType<typeof getOrders>>["data"][number];

const QUEUE_LABELS = ORDER_STEP_LABELS.QUICK;

const clockFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: DELIVERY_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/**
 * `Date.now()` is an impure call and the React Compiler rejects it in a render
 * body — correctly, because a render must be replayable. Reading the clock as
 * part of the awaited data fetch keeps the render itself pure and gives every
 * card on the board one consistent "now" to be measured against.
 */
async function readClock() {
  return Date.now();
}

export default async function QuickOpsPage() {
  if (!QUICK_COMMERCE_ENABLED) redirect("/admin/orders");

  const [result, zones, now] = await Promise.all([
    getOrders({ commerceMode: "QUICK", limit: 100 }),
    getServiceZones(),
    readClock(),
  ]);

  // The tightest promise any live Quick zone is making. A card past it is
  // late against the commitment a customer was actually shown.
  const promiseMinutes = Math.min(
    ...zones
      .filter((z) => z.quickEnabled)
      .map((z) => z.quickEtaMinutes ?? QUICK_ETA_DEFAULT_MINUTES),
    QUICK_ETA_DEFAULT_MINUTES
  );

  const activeOrders = result.data.filter((o) =>
    (QUEUE_STATUSES as readonly string[]).includes(o.status)
  );

  const grouped = QUEUE_STATUSES.reduce(
    (acc, status) => {
      acc[status] = activeOrders.filter((o) => o.status === status);
      return acc;
    },
    {} as Record<string, QuickOrder[]>
  );

  // Ages are computed here, on the server, once. The card used to call
  // Date.now() during its own render — a client component rendered on the
  // server first, so the two passes disagreed and hydration mismatched.
  const lateCount = activeOrders.filter(
    (o) => (now - o.createdAt.getTime()) / 60000 > promiseMinutes
  ).length;

  return (
    <>
      <PageHeader
        title="Quick commerce"
        description={
          activeOrders.length === 0
            ? "Nothing in the store waiting to go out."
            : `${activeOrders.length} ${activeOrders.length === 1 ? "order" : "orders"} still in the store${lateCount > 0 ? `, ${lateCount} past the ${promiseMinutes}-minute promise` : ""}.`
        }
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pn-gold-100 px-3 py-1 text-xs font-semibold text-pn-gold-700">
            <Zap className="size-3.5" aria-hidden />
            {promiseMinutes} min promise
          </span>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        {QUEUE_STATUSES.map((status) => (
          <section key={status} className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {QUEUE_LABELS[status]}
              </h2>
              <span className="rounded-full bg-pn-neutral-200 px-2 py-0.5 text-xs font-medium tabular-nums">
                {grouped[status].length}
              </span>
            </div>

            {grouped[status].length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
                Nothing here
              </p>
            ) : (
              <div className="space-y-3">
                {grouped[status].map((order) => (
                  <QuickOrderCard
                    key={order.id}
                    orderId={order.id}
                    orderNumber={order.orderNumber}
                    itemsCount={order._count?.items ?? 0}
                    customerName={order.user?.name ?? "Customer"}
                    status={order.status}
                    placedAt={clockFormatter.format(order.createdAt)}
                    ageMinutes={Math.max(
                      0,
                      Math.round((now - order.createdAt.getTime()) / 60000)
                    )}
                    promiseMinutes={promiseMinutes}
                  />
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

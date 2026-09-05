export const dynamic = "force-dynamic";

import { getOrders } from "@/lib/actions/orders";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { QuickOrderCard } from "@/components/admin/quick-order-card";
import { Zap } from "lucide-react";
import { ORDER_STATUSES, ORDER_STEP_LABELS } from "@/lib/constants";
import { PageHeader } from "@/components/admin/page-header";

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

export default async function QuickOpsPage() {
  const result = await getOrders({ commerceMode: "QUICK", limit: 100 });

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

  const totalActive = activeOrders.length;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Zap className="h-6 w-6 text-pn-marigold" />
        <PageHeader title="Quick commerce" />
        <Badge variant="outline" className="ml-2">
          {totalActive} active
        </Badge>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {QUEUE_STATUSES.map((status) => (
          <div key={status} className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                {QUEUE_LABELS[status]}
              </h3>
              <Badge variant="secondary" className="text-xs">
                {grouped[status].length}
              </Badge>
            </div>

            {grouped[status].length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center text-sm text-muted-foreground">
                  No orders
                </CardContent>
              </Card>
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
                    createdAt={order.createdAt}
                  />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getUserOrders } from "@/lib/actions/orders";
import { auth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { PriceDisplay } from "@/components/customer/price-display";
import { OrderStatusBadge } from "@/components/customer/order-status-badge";
import { BuyAgain } from "@/components/customer/buy-again";
import { LeafMark } from "@/components/shared/leaf-mark";

export const metadata = { title: "My Orders" };

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  year: "numeric",
  month: "short",
  day: "numeric",
});

export default async function OrdersPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const orders = await getUserOrders();

  return (
    <div className="max-w-3xl">
      <p className="pn-eyebrow text-pn-green-700">Orders</p>
      <h1 className="mt-3">Everything you have ordered</h1>

      {orders.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-3xl border border-dashed border-border py-16 text-center">
          <LeafMark className="size-10 text-pn-sage-400" strokeWidth={1.25} />
          <p className="mt-4 text-lg">No orders yet</p>
          <p className="mt-1 max-w-xs text-sm text-muted-foreground">
            When you order something it will show up here, with where it has
            got to.
          </p>
          <Button size="lg" className="mt-6" asChild>
            <Link href="/shop">Browse the shop</Link>
          </Button>
        </div>
      ) : (
        <ul className="mt-8 space-y-3">
          {orders.map((order) => {
            const itemCount = order.items.reduce(
              (sum, item) => sum + item.quantity,
              0
            );

            return (
              <li key={order.id}>
                <Link
                  href={`/account/orders/${order.id}`}
                  className="flex items-center gap-4 rounded-2xl bg-pn-ivory p-5 ring-1 ring-foreground/8 transition-shadow hover:shadow-pn-sm"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className="font-mono text-sm font-medium">
                        {order.orderNumber}
                      </span>
                      <OrderStatusBadge
                        status={order.status}
                        commerceMode={order.commerceMode}
                      />
                    </div>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                      {dateFormatter.format(new Date(order.createdAt))} ·{" "}
                      {itemCount} {itemCount === 1 ? "item" : "items"}
                    </p>
                  </div>
                  <PriceDisplay price={Number(order.total)} />
                  <ChevronRight
                    className="size-5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {/* `BuyAgain` was built against delivered orders and rendered nowhere.
          The orders list is where someone is already thinking about a repeat,
          so it goes here. It returns null when there is nothing to repeat. */}
      {orders.length > 0 && (
        <div className="mt-12 border-t border-border pt-10">
          <BuyAgain />
        </div>
      )}
    </div>
  );
}

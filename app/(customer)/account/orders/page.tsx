export const dynamic = "force-dynamic";

import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserOrders } from "@/lib/actions/orders";
import { auth } from "@/lib/auth";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PriceDisplay } from "@/components/customer/price-display";
import { Package } from "lucide-react";

export const metadata = { title: "My Orders" };

const statusColors: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  PENDING: "outline",
  CONFIRMED: "secondary",
  PROCESSING: "secondary",
  PACKED: "secondary",
  OUT_FOR_DELIVERY: "default",
  DELIVERED: "default",
  CANCELLED: "destructive",
  REFUNDED: "destructive",
};

export default async function OrdersPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const orders = await getUserOrders();

  if (orders.length === 0) {
    return (
      <section className="py-20">
        <div className="pn-container flex flex-col items-center text-center">
          <Package className="size-16 text-muted-foreground" />
          <h1 className="font-display mt-4 text-2xl font-semibold">
            No orders yet
          </h1>
          <p className="mt-2 text-muted-foreground">
            Once you place an order, it will show up here.
          </p>
          <Button className="mt-6" asChild>
            <Link href="/shop">Browse the shop</Link>
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="py-8">
      <div className="pn-container max-w-2xl">
        <h1 className="font-display text-3xl font-semibold">My Orders</h1>

        <div className="mt-8 space-y-4">
          {orders.map((order) => {
            const itemCount = order.items.length;
            const createdAt = new Date(order.createdAt).toLocaleDateString(
              "en-IN",
              { year: "numeric", month: "short", day: "numeric" }
            );

            return (
              <Link key={order.id} href={`/account/orders/${order.id}`}>
                <Card className="transition-shadow hover:shadow-md">
                  <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-medium">
                          {order.orderNumber}
                        </span>
                        <Badge
                          variant={statusColors[order.status] ?? "outline"}
                        >
                          {order.status}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {createdAt} &middot; {itemCount}{" "}
                        {itemCount === 1 ? "item" : "items"}
                      </p>
                    </div>
                    <PriceDisplay
                      price={Number(order.total)}
                      className="text-base font-semibold"
                    />
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

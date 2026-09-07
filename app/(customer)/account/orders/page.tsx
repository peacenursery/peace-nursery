export const dynamic = "force-dynamic";

import Link from "next/link";
import Image from "next/image";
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
      <h1 className="pn-editorial mt-3 text-3xl leading-tight md:text-4xl">
        Order history
      </h1>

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
        <ul className="mt-8 space-y-4">
          {orders.map((order) => {
            const itemCount = order.items.reduce(
              (sum, item) => sum + item.quantity,
              0
            );

            return (
              <li
                key={order.id}
                className="overflow-hidden rounded-2xl bg-pn-ivory ring-1 ring-foreground/8"
              >
                {/* Order-level facts in the header, the actual products
                    below. An order number and a date are not memorable —
                    what someone recognises is the plant they bought. */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-5 py-3.5">
                  <span className="font-mono text-sm font-medium">
                    {order.orderNumber}
                  </span>
                  <OrderStatusBadge
                    status={order.status}
                    commerceMode={order.commerceMode}
                  />
                  <span className="text-sm text-muted-foreground">
                    {dateFormatter.format(new Date(order.createdAt))} ·{" "}
                    {itemCount} {itemCount === 1 ? "item" : "items"}
                  </span>
                  <span className="ml-auto">
                    <PriceDisplay price={Number(order.total)} />
                  </span>
                </div>

                <ul className="divide-y divide-border">
                  {order.items.map((item) => {
                    const media = item.variant.product.media[0];
                    const slug = item.variant.product.slug;

                    return (
                      <li key={item.id} className="flex items-center gap-4 px-5 py-4">
                        <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-pn-sage-100">
                          {media ? (
                            <Image
                              src={media.url}
                              alt=""
                              fill
                              className="object-cover"
                              sizes="64px"
                            />
                          ) : (
                            <span className="flex h-full items-center justify-center text-pn-sage-400">
                              <LeafMark className="size-5" />
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          {/* Links to the product, not to the order — from a
                              past order the thing people want is usually to
                              buy it again. */}
                          <Link
                            href={`/shop/${slug}`}
                            className="text-sm leading-snug font-medium hover:text-primary"
                          >
                            {item.name}
                          </Link>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {item.variant.name} · Qty {item.quantity}
                          </p>
                        </div>

                        <PriceDisplay
                          price={Number(item.effectivePrice) * item.quantity}
                        />
                      </li>
                    );
                  })}
                </ul>

                <div className="flex items-center justify-between gap-3 bg-pn-sage-50 px-5 py-3">
                  <Link
                    href={`/account/orders/${order.id}`}
                    className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-primary"
                  >
                    {order.status === "DELIVERED"
                      ? "View order"
                      : "Track this order"}
                    <ChevronRight className="size-4" aria-hidden />
                  </Link>
                </div>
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

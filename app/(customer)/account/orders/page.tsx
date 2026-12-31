export const dynamic = "force-dynamic";

import Link from "next/link";
import { EmptyState } from "@/components/customer/empty-state";
import Image from "next/image";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { getUserOrders } from "@/lib/actions/orders";
import { ACCOUNT_ITEMS_PER_PAGE } from "@/lib/constants";
import { pageSlice } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { auth } from "@/lib/auth";
import { PriceDisplay } from "@/components/customer/price-display";
import { StatusPill } from "@/components/shared/status-pill";
import { orderStatusLabel, soldOnline } from "@/lib/constants";
import { BuyAgain } from "@/components/customer/buy-again";
import { ImagePlaceholder } from "@/components/shared/image-placeholder";

export const metadata = { title: "My Orders" };

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  year: "numeric",
  month: "short",
  timeZone: "Asia/Kolkata",
  day: "numeric",
});

export default async function OrdersPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const search = await props.searchParams;
  const at = pageSlice(search.page, ACCOUNT_ITEMS_PER_PAGE);
  const [orders, total] = await Promise.all([
    getUserOrders(at.page),
    prisma.order.count({ where: { userId: session.user.id } }),
  ]);

  return (
    <div>
      <h1>
        Order history
      </h1>

      {total === 0 ? (
        <EmptyState
          className="mt-8"
          title="No orders yet"
          body="When you order something it will show up here, with where it has got to."
          action={{ href: "/shop", label: "Browse the shop" }}
        />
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
                className="overflow-hidden pn-card"
              >
                {/* Order-level facts in the header, the actual products
                    below. An order number and a date are not memorable —
                    what someone recognises is the plant they bought. */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-5 py-3.5">
                  <span className="font-mono text-sm font-medium">
                    {order.orderNumber}
                  </span>
                  <StatusPill status={order.status} label={orderStatusLabel(order.status, order.deliveries.some((d) => d.mode === "PICKUP"))} />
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
                        <div className="relative size-16 shrink-0 overflow-hidden rounded-inset bg-pn-sage-100">
                          {media ? (
                            <Image
                              src={media.url}
                              alt=""
                              fill
                              className="object-cover"
                              sizes="64px"
                            />
                          ) : (
                            <ImagePlaceholder label="Product photo" compact />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          {/* Links to the product, not to the order — from a
                              past order the thing people want is usually to
                              buy it again. */}
                          {soldOnline(item.variant.product) ? (
                            <Link
                              href={`/shop/${slug}`}
                              className="text-sm leading-snug font-medium hover:text-primary"
                            >
                              {item.name}
                            </Link>
                          ) : (
                            <span className="text-sm leading-snug font-medium">{item.name}</span>
                          )}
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
      {total > 0 && (
        <AdminPagination page={at.page} totalPages={at.pages(total)} total={total} pathname="/account/orders" searchParams={search} noun={["order", "orders"]} />
      )}

      {/* `BuyAgain` was built against delivered orders and rendered nowhere.
          The orders list is where someone is already thinking about a repeat,
          so it goes here. It returns null when there is nothing to repeat. */}
      {total > 0 && (
        <div className="mt-12 border-t border-border pt-10">
          <BuyAgain />
        </div>
      )}
    </div>
  );
}

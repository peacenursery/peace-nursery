export const dynamic = "force-dynamic";

import { getOrders } from "@/lib/actions/orders";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/auth-guard";
import { formatDate } from "@/lib/utils";

import { SearchInput } from "@/components/admin/search-input";
import { PageHeader, Panel, EmptyRow } from "@/components/admin/page-header";
import { ItemThumb } from "@/components/shared/item-thumb";
import { StatusPill } from "@/components/shared/status-pill";
import { TextLink } from "@/components/admin/detail-blocks";
import {
  AdminPagination,
  FilterTabs,
} from "@/components/admin/admin-pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DELIVERY_STATUS_LABELS, ORDER_STATUSES, orderStatusLabel } from "@/lib/constants";

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export default async function OrdersPage(props: PageProps<"/admin/orders">) {
  const searchParams = (await props.searchParams) ?? {};
  const page = Number(searchParams?.page ?? 1);
  const search = (searchParams?.search as string) ?? undefined;
  const status = (searchParams?.status as string) ?? undefined;

  // getOrders checks the permission, so the counts run after it.
  const result = await getOrders({ page, search, status });
  const [groups, canSeeUsers] = await Promise.all([
    prisma.order.groupBy({ by: ["status"], _count: true }),
    can("user", "read"),
  ]);
  const counts = new Map(groups.map((c) => [c.status as string, c._count]));
  const statusFilters = Object.values(ORDER_STATUSES).map((value) => ({
    value,
    label: orderStatusLabel(value),
    count: counts.get(value) ?? 0,
  }));

  return (
    <>
      <PageHeader
        title="Orders"
        description="Open one to move it to another shop, refund it or cancel it."
      />

      <Panel bodyClassName="p-0">
        {/* Search on its own row: beside nine status chips it was squeezed to "Order nur". */}
        <div className="space-y-3 border-b border-border px-5 py-4">
          <SearchInput
            placeholder="Order number, name or email…"
            label="Search orders"
          />
          {/* The page already read a `status` param and passed it to
              getOrders; there was simply no way to set it. */}
          <FilterTabs
            param="status"
            label="Filter by status"
            options={statusFilters}
            active={status}
            pathname="/admin/orders"
            searchParams={searchParams}
          />
        </div>

        {result.data.length === 0 ? (
          <EmptyRow
            message={search || status ? "No orders match that" : "No orders yet"}
            hint={
              search || status
                ? "Clear the search or the status filter to see everything."
                : "Orders appear here as soon as a payment is captured."
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead className="hidden sm:table-cell">Where it is</TableHead>
                    <TableHead className="hidden lg:table-cell">Shop</TableHead>
                    <TableHead className="hidden md:table-cell">Ordered</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.map((order) => (
                    <TableRow key={order.id}>
                      {/* Wraps on a phone, so the total stays on screen. */}
                      <TableCell className="max-sm:whitespace-normal">
                        <span className="flex items-center gap-3">
                          <ItemThumb src={order.items[0]?.variant.product.media[0]?.url} className="max-sm:hidden" />
                          <span className="min-w-0">
                            <span className="block font-bold">
                              {canSeeUsers ? (
                                <TextLink href={`/admin/customers/${order.user.id}`} peek={{ kind: "customer", id: order.user.id }}>
                                  {order.user.name ?? order.user.email ?? "No name given"}
                                </TextLink>
                              ) : (
                                (order.user.name ?? "No name given")
                              )}
                            </span>
                            <span className="block text-[0.8125rem] text-pn-neutral-650">
                              <TextLink href={`/admin/orders/${order.id}`} peek={{ kind: "order", id: order.id }}>
                                {order.orderNumber}
                              </TextLink>{" "}
                              · {order._count.items} item{order._count.items === 1 ? "" : "s"}
                              <span className="md:hidden"> · <span className="whitespace-nowrap">{formatDate(order.createdAt)}</span></span>
                            </span>
                            <StatusPill className="mt-1 sm:hidden" status={order.status} label={orderStatusLabel(order.status)} />
                          </span>
                        </span>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <StatusPill
                          status={order.status}
                          label={orderStatusLabel(order.status)}
                        />
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        {/* Each delivery's outlet and step; one that's on hold or sat still for 2 h is flagged. */}
                        <ul className="space-y-0.5 text-sm">
                          {order.deliveries.map((d) => {
                            const stuck =
                              d.status === "ON_HOLD" ||
                              (["OFFERED", "ACCEPTED", "PREPARING", "READY"].includes(d.status) &&
                                Date.now() - d.updatedAt.getTime() > 2 * 3_600_000);
                            return (
                              <li key={d.id} className={stuck ? "font-medium text-pn-warning-ink" : ""}>
                                {d.outlet?.name ?? "No shop yet"}
                                <span className="text-muted-foreground"> · {DELIVERY_STATUS_LABELS[d.status] ?? d.status}</span>
                                {stuck && <span className="sr-only"> (needs a look)</span>}
                              </li>
                            );
                          })}
                        </ul>
                      </TableCell>
                      <TableCell className="hidden text-sm whitespace-nowrap text-pn-neutral-650 md:table-cell">{formatDate(order.createdAt)}</TableCell>
                      <TableCell className="text-right font-bold whitespace-nowrap tabular-nums">
                        {formatCurrency(Number(order.total))}
                        {order.payments.some((p) => p.method === "COD") && (
                          <span className="block text-xs font-medium text-pn-warning-ink">
                            {order.status !== "CANCELLED" && order.payments.some((p) => p.method === "COD" && p.status === "PENDING") ? "Cash to collect" : "Cash on delivery"}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <AdminPagination
              page={result.page}
              totalPages={result.totalPages}
              total={result.total}
              pathname="/admin/orders"
              searchParams={searchParams}
            />
          </>
        )}
      </Panel>
    </>
  );
}

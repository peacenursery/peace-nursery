export const dynamic = "force-dynamic";

import { getOrders } from "@/lib/actions/orders";
import { prisma } from "@/lib/prisma";
import { can } from "@/lib/auth-guard";
import { formatDate } from "@/lib/utils";

import { SearchInput } from "@/components/admin/search-input";
import { PageHeader, Panel, EmptyRow } from "@/components/admin/page-header";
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
        description="Each order's status follows its deliveries. Open an order to move a delivery to another outlet, cancel it or change its status by hand."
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
                    <TableHead>Order</TableHead>
                    <TableHead className="hidden md:table-cell">Customer</TableHead>
                    <TableHead className="hidden text-right md:table-cell">Items</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden lg:table-cell">Outlet</TableHead>
                    <TableHead className="hidden md:table-cell">Placed</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.map((order) => (
                    <TableRow key={order.id}>
                      <TableCell className="whitespace-nowrap">
                        <span className="text-sm">
                          <TextLink href={`/admin/orders/${order.id}`} mono peek={{ kind: "order", id: order.id }}>
                            {order.orderNumber}
                          </TextLink>
                        </span>
                        {/* Customer and date columns hide on a phone; keep them here. */}
                        <p className="text-xs text-muted-foreground md:hidden">
                          {order.user.name ?? order.user.email} · {formatDate(order.createdAt)}
                        </p>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <p className="text-sm font-medium">
                          {canSeeUsers ? (
                            <TextLink href={`/admin/customers/${order.user.id}`} peek={{ kind: "customer", id: order.user.id }}>
                              {order.user.name ?? "No name given"}
                            </TextLink>
                          ) : (
                            (order.user.name ?? "—")
                          )}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {order.user.email}
                        </p>
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums md:table-cell">
                        {order._count.items}
                      </TableCell>
                      <TableCell className="text-right tabular-nums whitespace-nowrap">
                        {formatCurrency(Number(order.total))}
                        {order.payments.some((p) => p.method === "COD") && (
                          <p className="text-xs text-muted-foreground">
                            COD
                            {order.payments.some(
                              (p) => p.method === "COD" && p.status === "PENDING"
                            ) && " · to collect"}
                          </p>
                        )}
                      </TableCell>
                      <TableCell>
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
                                {d.outlet?.name ?? "No outlet yet"}
                                <span className="text-muted-foreground"> · {DELIVERY_STATUS_LABELS[d.status] ?? d.status}</span>
                                {stuck && <span className="sr-only"> (needs a look)</span>}
                              </li>
                            );
                          })}
                        </ul>
                      </TableCell>
                      <TableCell className="hidden text-sm whitespace-nowrap text-muted-foreground md:table-cell">
                        {formatDate(order.createdAt)}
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

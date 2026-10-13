export const dynamic = "force-dynamic";

import { getOrders } from "@/lib/actions/orders";
import { DeliveryAssignDialog } from "@/components/admin/delivery-assign-dialog";
import { OrderStatusDropdown } from "@/components/admin/order-status-dropdown";
import { SearchInput } from "@/components/admin/search-input";
import { PageHeader, Panel, EmptyRow } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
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
import { ORDER_STATUSES, orderStatusLabel } from "@/lib/constants";

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

const STATUS_FILTERS = Object.values(ORDER_STATUSES).map((status) => ({
  value: status,
  label: orderStatusLabel(status),
}));

export default async function OrdersPage(props: PageProps<"/admin/orders">) {
  const searchParams = (await props.searchParams) ?? {};
  const page = Number(searchParams?.page ?? 1);
  const search = (searchParams?.search as string) ?? undefined;
  const status = (searchParams?.status as string) ?? undefined;

  const result = await getOrders({ page, search, status });

  return (
    <>
      <PageHeader
        title="Orders"
        description="Change a status here and the customer is notified and the change is written to the audit log."
      />

      <Panel bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <SearchInput
            placeholder="Order number, name or email…"
            label="Search orders"
          />
          {/* The page already read a `status` param and passed it to
              getOrders; there was simply no way to set it. */}
          <FilterTabs
            param="status"
            label="Filter by status"
            options={STATUS_FILTERS}
            active={status}
            pathname="/admin/orders"
            searchParams={searchParams}
          />
        </div>

        {result.data.length === 0 ? (
          <EmptyRow
            message="No orders match that"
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
                    <TableHead>Customer</TableHead>
                    <TableHead className="text-right">Items</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Mode</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Move to</TableHead>
                    <TableHead>Delivery</TableHead>
                    <TableHead>Placed</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.data.map((order) => (
                    <TableRow key={order.id}>
                      <TableCell className="font-mono text-sm whitespace-nowrap">
                        {order.orderNumber}
                      </TableCell>
                      <TableCell>
                        <p className="text-sm font-medium">
                          {order.user.name ?? "—"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {order.user.email}
                        </p>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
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
                          status={order.commerceMode}
                          tone={
                            order.commerceMode === "QUICK"
                              ? "info"
                              : "neutral"
                          }
                          label={
                            order.commerceMode === "QUICK"
                              ? "Quick"
                              : "Standard"
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <StatusPill
                          status={order.status}
                          label={orderStatusLabel(
                            order.status,
                            order.commerceMode
                          )}
                        />
                      </TableCell>
                      <TableCell>
                        {/* `OrderStatusDropdown` was built, wired to
                            `updateOrderStatus`, and rendered by nothing — so
                            no order could be moved past PENDING from anywhere
                            in the admin. */}
                        <OrderStatusDropdown
                          orderId={order.id}
                          currentStatus={order.status}
                          commerceMode={order.commerceMode}
                        />
                      </TableCell>
                      <TableCell>
                        <DeliveryAssignDialog
                          orderId={order.id}
                          orderNumber={order.orderNumber}
                          assignee={order.deliveryAssignee}
                          phone={order.deliveryAssigneePhone}
                          notes={order.deliveryNotes}
                        />
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                        {order.createdAt.toLocaleDateString("en-IN")}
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

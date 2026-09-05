export const dynamic = "force-dynamic";

import { getOrders } from "@/lib/actions/orders";
import { DeliveryAssignDialog } from "@/components/admin/delivery-assign-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function statusColor(status: string) {
  const colors: Record<string, string> = {
    PENDING: "bg-yellow-100 text-yellow-800",
    CONFIRMED: "bg-blue-100 text-blue-800",
    PROCESSING: "bg-purple-100 text-purple-800",
    PACKED: "bg-indigo-100 text-indigo-800",
    OUT_FOR_DELIVERY: "bg-sky-100 text-sky-800",
    DELIVERED: "bg-green-100 text-green-800",
    CANCELLED: "bg-red-100 text-red-800",
    REFUNDED: "bg-orange-100 text-orange-800",
  };
  return colors[status] ?? "bg-gray-100 text-gray-800";
}

export default async function OrdersPage(
  props: PageProps<"/admin/orders">
) {
  const searchParams = await props.searchParams;
  const page = Number(searchParams?.page ?? 1);
  const search = (searchParams?.search as string) ?? undefined;
  const status = (searchParams?.status as string) ?? undefined;

  const result = await getOrders({ page, search, status });

  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl font-semibold">Orders</h2>

      <Card>
        <CardHeader>
          <form action="/admin/orders" method="GET" className="flex gap-2">
            <Input
              name="search"
              placeholder="Search orders…"
              defaultValue={search}
              className="max-w-sm"
            />
          </form>
        </CardHeader>
        <CardContent>
          {result.data.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No orders found
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead>Total</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Delivery</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.data.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-mono text-sm">
                      {order.orderNumber}
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="text-sm font-medium">
                          {order.user.name ?? "—"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {order.user.email}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>{order._count.items}</TableCell>
                    <TableCell>
                      {formatCurrency(Number(order.total))}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs">
                        {order.commerceMode}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="secondary"
                        className={statusColor(order.status)}
                      >
                        {order.status}
                      </Badge>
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
                    <TableCell className="text-sm text-muted-foreground">
                      {order.createdAt.toLocaleDateString("en-IN")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

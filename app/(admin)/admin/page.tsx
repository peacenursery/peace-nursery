export const dynamic = "force-dynamic";

import Link from "next/link"
import { format } from "date-fns"
import { AlertTriangle, IndianRupee, ShoppingBag, Users } from "lucide-react"
import { getDashboardStats } from "@/lib/actions/dashboard"
import { getRecentOrders } from "@/lib/actions/orders"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import {
  EmptyRow,
  PageHeader,
  Panel,
  StatTile,
} from "@/components/admin/page-header"
import { StatusPill } from "@/components/admin/status-pill"
import { orderStatusLabel } from "@/lib/constants"
import { can } from "@/lib/auth-guard"

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount)
}

export default async function AdminDashboardPage() {
  // Every staff role lands here, and they no longer all hold the same
  // permissions — so each panel is fetched only if the viewer may read it.
  // Fetching unconditionally would throw a CATALOGUE_MANAGER into an error
  // boundary the moment they signed in.
  const [canSeeAnalytics, canSeeOrders] = await Promise.all([
    can("analytics", "read"),
    can("order", "read"),
  ])

  const [stats, recentOrders] = await Promise.all([
    canSeeAnalytics ? getDashboardStats() : null,
    canSeeOrders ? getRecentOrders() : null,
  ])

  if (!stats && !recentOrders) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <Panel>
          <p className="text-sm text-muted-foreground">
            Your roles do not include analytics or order access, so there is
            nothing to summarise here. Use the sidebar for the areas you can
            reach.
          </p>
        </Panel>
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Everything at a glance. Figures are lifetime totals."
      />

      {stats && (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Revenue"
          value={formatCurrency(stats.totalRevenue)}
          icon={<IndianRupee className="size-4" aria-hidden />}
        />
        <StatTile
          label="Orders"
          value={stats.totalOrders}
          icon={<ShoppingBag className="size-4" aria-hidden />}
        />
        <StatTile
          label="Customers"
          value={stats.totalCustomers}
          icon={<Users className="size-4" aria-hidden />}
        />
        <StatTile
          label="Low stock"
          value={stats.lowStockCount}
          hint={
            stats.lowStockCount > 0
              ? "Variants at or under their threshold"
              : "Nothing under threshold"
          }
          tone={stats.lowStockCount > 0 ? "warning" : "default"}
          icon={<AlertTriangle className="size-4" aria-hidden />}
        />
      </div>
      )}

      {recentOrders && (
      <Panel
        title="Recent orders"
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/admin/orders">All orders</Link>
          </Button>
        }
        bodyClassName="p-0"
      >
        {recentOrders.length === 0 ? (
          <EmptyRow
            message="No orders yet"
            hint="The first real order will appear here as soon as it is paid for."
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead className="text-right">Items</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Placed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentOrders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-mono text-sm">
                      <Link
                        href="/admin/orders"
                        className="hover:underline"
                      >
                        {order.orderNumber}
                      </Link>
                    </TableCell>
                    <TableCell>{order.user?.name ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {order._count.items}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(Number(order.total))}
                    </TableCell>
                    <TableCell>
                      {/* One status vocabulary, shared with every other admin
                          screen — see components/admin/status-pill.tsx. */}
                      <StatusPill
                        status={order.status}
                        label={orderStatusLabel(
                          order.status,
                          order.commerceMode
                        )}
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {format(new Date(order.createdAt), "dd MMM yyyy")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>
      )}
    </>
  )
}

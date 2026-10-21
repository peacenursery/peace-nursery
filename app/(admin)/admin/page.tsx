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
import { demandByMarket, moneySplit, opsCounts, owedToPartnersPaise } from "@/lib/ops-metrics"
import { byOutlet, deliveredLines, reportRange } from "@/lib/finance-report"

const rupees = (paise: number) => formatCurrency(paise / 100)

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
  const [canSeeAnalytics, canSeeOrders, canSeeFinance] = await Promise.all([
    can("analytics", "read"),
    can("order", "read"),
    can("finance", "read"),
  ])

  const month = reportRange()
  // Partner payables and margins are finance data, not analytics.
  const [stats, recentOrders, ops, lines, demand, owed] = await Promise.all([
    canSeeAnalytics ? getDashboardStats() : null,
    canSeeOrders ? getRecentOrders() : null,
    canSeeOrders ? opsCounts() : null,
    canSeeFinance ? deliveredLines(month.start, month.end) : null,
    canSeeAnalytics ? demandByMarket(30) : null,
    canSeeFinance ? owedToPartnersPaise() : null,
  ])
  const money = lines ? moneySplit(lines) : null
  const partners = lines ? byOutlet(lines) : []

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
        description="What needs doing now, and how the last 30 days went."
      />

      {ops && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Orders today" value={ops.ordersToday} hint={`${ops.deliveredToday} delivered, ${ops.cancelledToday} cancelled today`} />
          <StatTile
            label="Waiting on outlets"
            value={ops.offered}
            hint={`${ops.toDispatch} accepted, not yet out`}
          />
          <StatTile
            label="No outlet found"
            value={ops.onHold}
            hint="On hold, needs reassigning"
            tone={ops.onHold > 0 ? "warning" : "default"}
          />
          <StatTile
            label="Open complaints"
            value={ops.complaints}
            hint={`Refunds: ${ops.refundsPending} pending, ${ops.refundsFailed} need a person`}
            tone={ops.complaints + ops.refundsFailed > 0 ? "warning" : "default"}
          />
        </div>
      )}

      {money && (
        <Panel title="Delivered, last 30 days">
          <dl className="grid gap-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">Gross order value</dt>
              <dd className="text-lg font-semibold tabular-nums">{rupees(money.gross)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Partner payables</dt>
              <dd className="text-lg font-semibold tabular-nums">{rupees(money.partnerPayable)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Est. contribution</dt>
              <dd className="text-lg font-semibold tabular-nums">{rupees(money.contribution)}</dd>
              <p className="text-xs text-muted-foreground">Before gateway fees and own-outlet costs</p>
            </div>
            <div>
              <dt className="text-muted-foreground">Owed to partners now</dt>
              <dd className="text-lg font-semibold tabular-nums">{owed === null ? "—" : rupees(owed)}</dd>
            </div>
          </dl>
        </Panel>
      )}

      {(lines || demand) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {lines && (
          <Panel title="By outlet, 30 days" bodyClassName="p-0">
            {partners.length === 0 ? (
              <EmptyRow message="Nothing delivered yet" />
            ) : (
              <Table>
                <TableBody>
                  {partners.map((o) => (
                    <TableRow key={o.outlet}>
                      <TableCell>{o.outlet}</TableCell>
                      <TableCell className="text-muted-foreground">{o.type === "PARTNER" ? "Partner" : "Own"}</TableCell>
                      <TableCell className="text-right tabular-nums">{rupees(o.sales)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
          )}
          {demand && (
          <Panel title="Demand by city, 30 days" bodyClassName="p-0">
            {!demand || demand.length === 0 ? (
              <EmptyRow message="No orders yet" />
            ) : (
              <Table>
                <TableBody>
                  {demand.map((d) => (
                    <TableRow key={d.area}>
                      <TableCell>{d.area}</TableCell>
                      <TableCell className="text-right tabular-nums">{d.orders} orders</TableCell>
                      <TableCell className="text-right tabular-nums">{rupees(d.valuePaise)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
          )}
        </div>
      )}

      {stats && (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Revenue, all time"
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
                        label={orderStatusLabel(order.status)}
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

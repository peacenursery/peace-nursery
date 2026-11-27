export const dynamic = "force-dynamic";

import Link from "next/link"
import { EntityPeek } from "@/components/shared/entity-peek"
import { formatDate } from "@/lib/utils"
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  CircleCheckBig,
  Clock,
  IndianRupee,
  MapPinOff,
  MessageSquareWarning,
  ShoppingBag,
  Sprout,
  Star,
  Store,
  Users,
  type LucideIcon,
} from "lucide-react"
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
import { StatusPill } from "@/components/shared/status-pill"
import { timeAgo } from "@/components/admin/detail-blocks"
import { orderStatusLabel } from "@/lib/constants"
import { auth } from "@/lib/auth"
import { can } from "@/lib/auth-guard"
import {
  demandByMarket,
  moneySplit,
  opsCounts,
  owedToPartnersPaise,
  recentActivity,
  type ActivityItem,
} from "@/lib/ops-metrics"
import { byOutlet, deliveredLines, reportRange } from "@/lib/finance-report"
import { BarList, DailyArea, perDay } from "@/components/shared/charts"
import { NeedsYou } from "@/components/admin/needs-you"

const rupees = (paise: number) => formatCurrency(paise / 100)

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount)
}

const DAY = 86_400_000

/** "Good morning" by the clock in India, where the team works. */
function greeting(now = new Date()) {
  const hour = Number(now.toLocaleString("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }))
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"
}

const ACTIVITY: Record<ActivityItem["kind"], { icon: LucideIcon; chip: string }> = {
  order: { icon: ShoppingBag, chip: "bg-pn-sage-100 text-pn-green-700" },
  delivered: { icon: CircleCheckBig, chip: "bg-pn-success-tint text-pn-success-ink" },
  cancelled: { icon: Ban, chip: "bg-pn-danger-tint text-pn-danger-ink" },
  complaint: { icon: MessageSquareWarning, chip: "bg-pn-warning-tint text-pn-warning-ink" },
  review: { icon: Star, chip: "bg-pn-gold-100 text-pn-gold-700" },
  outlet: { icon: Store, chip: "bg-pn-info-tint text-pn-info-ink" },
}

export default async function AdminDashboardPage() {
  // Every staff role lands here, and they no longer all hold the same
  // permissions — so each panel is fetched only if the viewer may read it.
  // Fetching unconditionally would throw a CATALOGUE_MANAGER into an error
  // boundary the moment they signed in.
  const [canSeeAnalytics, canSeeOrders, canSeeFinance, canSeeProducts, canSeeOutlets, canSeeUsers, session] = await Promise.all([
    can("analytics", "read"),
    can("order", "read"),
    can("finance", "read"),
    can("product", "read"),
    can("outlet", "read"),
    can("user", "read"),
    auth(),
  ])

  const month = reportRange()
  const before = { start: new Date(month.start.getTime() - 30 * DAY), end: month.start }
  // Partner payables and margins are finance data, not analytics.
  const [stats, recentOrders, ops, lines, previous, demand, owed, activity] = await Promise.all([
    canSeeAnalytics ? getDashboardStats() : null,
    canSeeOrders ? getRecentOrders() : null,
    canSeeOrders ? opsCounts() : null,
    canSeeFinance ? deliveredLines(month.start, month.end) : null,
    canSeeFinance ? deliveredLines(before.start, before.end) : null,
    canSeeAnalytics ? demandByMarket(30) : null,
    canSeeFinance ? owedToPartnersPaise() : null,
    canSeeOrders || canSeeProducts || canSeeOutlets
      ? recentActivity({ orders: canSeeOrders, reviews: canSeeProducts, outlets: canSeeOutlets }, 6)
      : null,
  ])
  const money = lines ? moneySplit(lines) : null
  const prevGross = previous ? moneySplit(previous).gross : 0
  const partners = lines ? byOutlet(lines) : []
  const firstName = session?.user?.name?.split(" ")[0]

  // Delivered sales against the 30 days before: a real comparison, shown
  // only when there was something to compare with.
  const change =
    money && prevGross > 0 ? Math.round(((money.gross - prevGross) / prevGross) * 100) : null

  if (!stats && !recentOrders) {
    return (
      <>
        <PageHeader title={`${greeting()}${firstName ? `, ${firstName}` : ""}`} />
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
        title={`${greeting()}${firstName ? `, ${firstName}` : ""}`}
        description="What needs doing now, and how the last 30 days went."
        actions={
          <span className="inline-flex h-9 items-center gap-2 rounded-xl border border-pn-neutral-300 bg-pn-ivory px-3 text-sm font-medium text-pn-neutral-700 tabular-nums">
            <Clock className="size-4 text-pn-neutral-650" aria-hidden />
            {new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}
          </span>
        }
      />

      <NeedsYou />

      {ops && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatTile
            label="Orders today"
            value={ops.ordersToday}
            hint={`${ops.deliveredToday} delivered, ${ops.cancelledToday} cancelled`}
            icon={<ShoppingBag aria-hidden />}
            href="/admin/orders"
          />
          <StatTile
            label="Waiting on outlets"
            value={ops.offered}
            hint={`${ops.toDispatch} accepted, not yet out`}
            icon={<Clock aria-hidden />}
            href="/admin/deliveries"
          />
          <StatTile
            label="No outlet found"
            value={ops.onHold}
            hint="On hold, needs reassigning"
            icon={<MapPinOff aria-hidden />}
            tone={ops.onHold > 0 ? "warning" : "default"}
            href="/admin/deliveries"
          />
          <StatTile
            label="Open complaints"
            value={ops.complaints}
            hint={`Refunds: ${ops.refundsPending} pending, ${ops.refundsFailed} need a person`}
            icon={<MessageSquareWarning aria-hidden />}
            tone={ops.complaints + ops.refundsFailed > 0 ? "warning" : "default"}
            href="/admin/returns?status=PENDING"
          />
        </div>
      )}

      {(money || activity) && (
        <div className="grid gap-4 xl:grid-cols-3">
          {money && lines && (
            <Panel title="Delivered sales" description="Last 30 days, by the day it was delivered" className="xl:col-span-2">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-4">
                <div>
                  <dt className="text-[0.8125rem] text-pn-neutral-650">Gross order value</dt>
                  <dd className="mt-1 text-xl font-bold tracking-tight tabular-nums">{rupees(money.gross)}</dd>
                  {change !== null && (
                    <p className={`mt-0.5 flex items-center gap-0.5 text-xs font-semibold tabular-nums ${change >= 0 ? "text-pn-success-ink" : "text-pn-danger-ink"}`}>
                      {change >= 0 ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
                      {Math.abs(change)}%
                      <span className="ml-1 font-normal text-pn-neutral-650">vs previous 30 days</span>
                    </p>
                  )}
                </div>
                <div>
                  <dt className="text-[0.8125rem] text-pn-neutral-650">Partner payables</dt>
                  <dd className="mt-1 text-xl font-bold tracking-tight tabular-nums">{rupees(money.partnerPayable)}</dd>
                </div>
                <div>
                  <dt className="text-[0.8125rem] text-pn-neutral-650">Est. contribution</dt>
                  <dd className="mt-1 text-xl font-bold tracking-tight tabular-nums">{rupees(money.contribution)}</dd>
                  <p className="mt-0.5 text-xs text-pn-neutral-650">Before gateway fees and own-outlet costs</p>
                </div>
                <div>
                  <dt className="text-[0.8125rem] text-pn-neutral-650">Owed to partners now</dt>
                  <dd className="mt-1 text-xl font-bold tracking-tight tabular-nums">{owed === null ? "—" : rupees(owed)}</dd>
                </div>
              </dl>
              <div className="mt-4">
                <DailyArea
                  label="Delivered sales"
                  money
                  points={perDay(lines.map((l) => ({ at: l.deliveredAt, value: l.paidPaise / 100 })), 30)}
                />
              </div>
            </Panel>
          )}

          {activity && (
            <Panel title="Recent activity" description="The newest orders, deliveries, complaints and reviews" bodyClassName="px-2 pb-3">
              {activity.length === 0 ? (
                <EmptyRow message="Nothing has happened yet" hint="Orders, reviews and partner applications show up here as they come in." />
              ) : (
                <ol className="space-y-0.5">
                  {activity.map((a) => {
                    const { icon: Icon, chip } = ACTIVITY[a.kind]
                    return (
                      <li key={a.id}>
                        <Link
                          href={a.href}
                          className="flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-pn-sage-50"
                        >
                          <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-full ${chip}`}>
                            <Icon className="size-4" aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1 text-sm leading-snug">
                            <span className="font-semibold text-pn-charcoal">{a.who}</span>{" "}
                            <span className="text-pn-neutral-700">{a.what}</span>
                            <span className="mt-0.5 block text-xs text-pn-neutral-650">
                              <time dateTime={a.at.toISOString()}>{timeAgo(a.at)}</time>
                            </span>
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                </ol>
              )}
            </Panel>
          )}
        </div>
      )}

      {(lines || demand) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {lines && (
          <Panel title="Sales by outlet" description="Delivered, last 30 days" bodyClassName={partners.length ? undefined : "p-0"}>
            {partners.length === 0 ? (
              <EmptyRow message="Nothing delivered yet" />
            ) : (
              <BarList
                format={rupees}
                rows={partners.map((o) => ({ label: o.outlet, note: o.type === "PARTNER" ? "Partner" : "Own", value: o.sales }))}
              />
            )}
          </Panel>
          )}
          {demand && (
          <Panel title="Demand by city" description="Orders placed, last 30 days" bodyClassName={demand.length ? undefined : "p-0"}>
            {demand.length === 0 ? (
              <EmptyRow message="No orders yet" />
            ) : (
              <BarList
                rows={demand.map((d) => ({ label: d.area, note: rupees(d.valuePaise), value: d.orders }))}
                format={(n) => `${n} order${n === 1 ? "" : "s"}`}
              />
            )}
          </Panel>
          )}
        </div>
      )}

      {stats && (
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile
          label="Revenue, all time"
          value={formatCurrency(stats.totalRevenue)}
          icon={<IndianRupee aria-hidden />}
        />
        <StatTile
          label="Orders, all time"
          value={stats.totalOrders.toLocaleString("en-IN")}
          icon={<Sprout aria-hidden />}
        />
        <StatTile
          label="Customers"
          value={stats.totalCustomers.toLocaleString("en-IN")}
          icon={<Users aria-hidden />}
          href="/admin/customers"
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
          icon={<AlertTriangle aria-hidden />}
          href="/admin/stock?level=low"
        />
      </div>
      )}

      {recentOrders && (
      <Panel
        title="Recent orders"
        actions={
          <Button variant="outline" size="sm" className="h-9 rounded-xl" asChild>
            <Link href="/admin/orders">View all</Link>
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
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Items</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Placed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentOrders.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="font-semibold tabular-nums">
                    <EntityPeek
                      kind="order"
                      id={order.id}
                      href={`/admin/orders/${order.id}`}
                      className="text-pn-green-700 underline-offset-4 hover:underline"
                    >
                      {order.orderNumber}
                    </EntityPeek>
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center gap-2.5">
                      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-pn-sage-100 text-xs font-semibold text-pn-green-700">
                        {(order.user?.name ?? "?").charAt(0).toUpperCase()}
                      </span>
                      {canSeeUsers && order.user ? (
                        <EntityPeek
                          kind="customer"
                          id={order.user.id}
                          href={`/admin/customers/${order.user.id}`}
                          className="underline-offset-4 hover:underline"
                        >
                          {order.user.name ?? "No name given"}
                        </EntityPeek>
                      ) : (
                        (order.user?.name ?? "—")
                      )}
                    </span>
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {order._count.items}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatCurrency(Number(order.total))}
                  </TableCell>
                  <TableCell>
                    <StatusPill
                      status={order.status}
                      label={orderStatusLabel(order.status)}
                    />
                  </TableCell>
                  <TableCell className="hidden text-pn-neutral-650 sm:table-cell">
                    {formatDate(order.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      )}
    </>
  )
}

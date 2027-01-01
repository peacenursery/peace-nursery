export const dynamic = "force-dynamic";

import Link from "next/link"
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  CircleCheckBig,
  IndianRupee,
  MessageSquareWarning,
  ShoppingBag,
  Sprout,
  Star,
  Store,
  Users,
  type LucideIcon,
} from "lucide-react"
import { getDashboardStats } from "@/lib/actions/dashboard"
import {
  EmptyRow,
  PageHeader,
  Panel,
  StatTile,
} from "@/components/admin/page-header"
import { timeAgo } from "@/components/admin/detail-blocks"
import { can } from "@/lib/auth-guard"
import {
  demandByMarket,
  istMidnight,
  moneySplit,
  opsCounts,
  owedToPartnersPaise,
  recentActivity,
  type ActivityItem,
} from "@/lib/ops-metrics"
import { deliveredLines, reportRange } from "@/lib/finance-report"
import { BarList, DailyArea, perDay } from "@/components/shared/charts"
import { NeedsYou, needsYou } from "@/components/admin/needs-you"
import { soldByShop, sumOf } from "@/lib/shop-sales"

const rupees = (paise: number) => formatCurrency(paise / 100)

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount)
}

const DAY = 86_400_000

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
  const [canSeeAnalytics, canSeeOrders, canSeeFinance, canSeeProducts, canSeeOutlets] = await Promise.all([
    can("analytics", "read"),
    can("order", "read"),
    can("finance", "read"),
    can("product", "read"),
    can("outlet", "read"),
  ])

  const month = reportRange()
  const before = { start: new Date(month.start.getTime() - 30 * DAY), end: month.start }
  // Partner payables and margins are finance data, not analytics.
  const [queues, stats, ops, lines, previous, demand, owed, activity, soldToday, sold30] = await Promise.all([
    needsYou(),
    canSeeAnalytics ? getDashboardStats() : null,
    canSeeOrders ? opsCounts() : null,
    canSeeFinance ? deliveredLines(month.start, month.end) : null,
    canSeeFinance ? deliveredLines(before.start, before.end) : null,
    canSeeAnalytics ? demandByMarket(30) : null,
    canSeeFinance ? owedToPartnersPaise() : null,
    canSeeOrders || canSeeProducts || canSeeOutlets
      ? recentActivity({ orders: canSeeOrders, reviews: canSeeProducts, outlets: canSeeOutlets }, 6)
      : null,
    canSeeAnalytics ? soldByShop(istMidnight()) : null,
    canSeeAnalytics ? soldByShop(month.start, month.end) : null,
  ])
  const money = lines ? moneySplit(lines) : null
  const prevGross = previous ? moneySplit(previous).gross : 0
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" })
  const waiting = queues.reduce((n, q) => n + q.count, 0)
  const title = waiting === 0 ? "Nothing needs you right now" : waiting === 1 ? "1 thing needs you" : `${waiting} things need you`
  const now = ops
    ? [
        { label: "New", note: "waiting for a shop to accept", value: ops.offered, href: "/admin/deliveries" },
        { label: "Packing", note: "accepted, not out yet", value: ops.toDispatch, href: "/admin/deliveries" },
        { label: "On the way", note: "with a delivery person or courier", value: ops.onTheWay, href: "/admin/deliveries" },
        { label: "Delivered today", note: `${ops.ordersToday} ordered, ${ops.cancelledToday} cancelled`, value: ops.deliveredToday, href: "/admin/orders?status=DELIVERED" },
      ]
    : null

  // Delivered sales against the 30 days before: a real comparison, shown
  // only when there was something to compare with.
  const change =
    money && prevGross > 0 ? Math.round(((money.gross - prevGross) / prevGross) * 100) : null

  return (
    <>
      <PageHeader title={title} description={`${today}. ${waiting === 0 ? "Everything is running by itself." : "Everything else is running by itself."}`} />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="contents xl:block xl:space-y-4">
          <div className="-order-3">
            <NeedsYou queues={queues} />
          </div>

          {sold30 && (
            <Panel
              title="Sold in 30 days, by shop"
              actions={<span className="text-lg font-extrabold tracking-tight tabular-nums">{formatCurrency(sumOf(sold30))}</span>}
            >
              <BarList
                format={formatCurrency}
                rows={sold30.map((s) => ({ label: s.name, note: s.own ? "Yours" : "Partner", value: s.value, gold: !s.own, href: canSeeOutlets ? `/admin/outlets/${s.id}` : undefined }))}
              />
            </Panel>
          )}

          {money && lines && (
            <Panel title="Delivered sales" description="Last 30 days, by the day it was delivered">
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
                  <p className="mt-0.5 text-xs text-pn-neutral-650">Before gateway fees and own-shop costs</p>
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

        <div className="contents xl:grid xl:gap-4">
          {soldToday && (
            <section className="-order-2 rounded-3xl bg-pn-green-900 p-6 text-pn-neutral-0 xl:order-none">
              <p className="text-sm text-pn-green-100">Sold today, all {soldToday.length} shops</p>
              <p className="mt-2 text-5xl leading-none font-extrabold tracking-[-0.03em] tabular-nums">{formatCurrency(sumOf(soldToday))}</p>
              <dl className="mt-5 grid grid-cols-2 gap-4">
                {[
                  ["delivered online", formatCurrency(soldToday.reduce((n, s) => n + s.online, 0))],
                  [`from ${soldToday.reduce((n, s) => n + s.bills, 0)} counter bills`, formatCurrency(soldToday.reduce((n, s) => n + s.counter, 0))],
                ].map(([label, value]) => (
                  <div key={label} className="flex flex-col-reverse">
                    <dt className="text-sm text-pn-green-100">{label}</dt>
                    <dd className="text-xl font-extrabold tracking-tight tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {now && (
            <Panel title="Orders right now" className="-order-1 xl:order-none" bodyClassName="px-3 pt-1 pb-3">
              <ul className="divide-y divide-pn-neutral-200">
                {now.map((n) => (
                  <li key={n.label}>
                    <Link href={n.href} className="flex min-h-14 items-center justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-pn-cream">
                      <span>
                        <span className="block font-bold">{n.label}</span>
                        <span className="block text-[0.8125rem] text-pn-neutral-650">{n.note}</span>
                      </span>
                      <span className="text-2xl font-extrabold tracking-tight tabular-nums">{n.value}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {activity && (
            <Panel title="Just happened" bodyClassName="px-2 pb-3">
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
      </div>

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
    </>
  )
}

export const dynamic = "force-dynamic";

import { MoneyMixPanels, OutletPerformancePanel, StockHealthPanels } from "@/components/shared/management-insights";
import {
  getOrderAnalytics,
  getProductAnalytics,
  getCouponAnalytics,
  getSearchAnalytics,
  getDeliverySlaAnalytics,
  getFunnel,
} from "@/lib/actions/analytics";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { IndianRupee, ShoppingBag, TrendingUp } from "lucide-react";
import { statusBarClass } from "@/components/shared/status-pill";
import {
  EmptyRow,
  PageHeader,
  Panel,
  StatTile,
} from "@/components/admin/page-header";
import { orderStatusLabel } from "@/lib/constants";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";
import { BarList, DailyBars, perDay } from "@/components/shared/charts";

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export default async function AnalyticsPage() {
  // every analytics action on this page calls requirePermission("analytics","read"), which throws.
  // A throw during render
  // lands in the error boundary, so a staff member missing just this one grant
  // saw "something went wrong" rather than being told they lack access. Checking
  // up front bounces them to /admin instead.
  await requirePermissionOrRedirect("analytics", "read");

  const [
    orderAnalytics,
    productAnalytics,
    couponAnalytics,
    searchAnalytics,
    deliverySla,
    funnel,
  ] = await Promise.all([
    getOrderAnalytics(30),
    getProductAnalytics(10),
    getCouponAnalytics(),
    getSearchAnalytics(30, 10),
    getDeliverySlaAnalytics(30),
    getFunnel(30),
  ]);

  const coupons = [...couponAnalytics].sort(
    (a, b) => b.totalDiscount - a.totalDiscount
  );

  const byStatus = Object.entries(orderAnalytics.ordersByStatus).map(([status, count]) => ({ status, count }));
  const totalOrders = byStatus.reduce((sum, s) => sum + s.count, 0);
  const dailyOrders = orderAnalytics.dailyOrders;
  const totalRevenue = dailyOrders.reduce((sum, d) => sum + d.revenue, 0);
  const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;
  const maxStatusCount = Math.max(...byStatus.map((s) => s.count), 1);
  // Days with no orders are missing from dailyOrders; perDay fills them in.
  const byDay = new Map(dailyOrders.map((d) => [d.date, d]));
  const days = perDay([], 30);
  const ordersPerDay = days.map((d) => ({ ...d, value: byDay.get(d.date)?.count ?? 0 }));
  const salesPerDay = days.map((d) => ({ ...d, value: Number(byDay.get(d.date)?.revenue ?? 0) }));

  return (
    <>
      <PageHeader title="Analytics" description="The last 30 days." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile
          label="Orders"
          value={totalOrders}
          icon={<ShoppingBag aria-hidden />}
        />
        <StatTile
          label="Revenue"
          value={formatCurrency(totalRevenue)}
          icon={<IndianRupee aria-hidden />}
        />
        <StatTile
          label="Avg order value"
          value={formatCurrency(avgOrderValue)}
          icon={<TrendingUp aria-hidden />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Orders per day">
          <DailyBars label="Orders" points={ordersPerDay} />
        </Panel>
        <Panel title="Sales per day" description="Order value, by the day it was placed.">
          <DailyBars label="Sales" money points={salesPerDay} />
        </Panel>
      </div>

      <Panel title="Shopping funnel">
        <ol className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {funnel.map((f, i) => (
            <li key={f.step}>
              <p className="text-sm text-muted-foreground">{f.step}</p>
              <p className="text-2xl font-semibold tabular-nums">{f.count.toLocaleString("en-IN")}</p>
              {i > 0 && funnel[i - 1].count > 0 && (
                <p className="text-xs text-muted-foreground">
                  {Math.round((f.count / funnel[i - 1].count) * 100)}% of the step before
                </p>
              )}
            </li>
          ))}
        </ol>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Orders by status" bodyClassName={byStatus.length ? "space-y-3 p-5" : "p-0"}>
          {byStatus.length === 0 ? (
            <EmptyRow message="No orders yet" />
          ) : (
            byStatus.map((item) => (
              <div key={item.status} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span>{orderStatusLabel(item.status)}</span>
                  <span className="text-muted-foreground tabular-nums">{item.count}</span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted">
                  <div
                    className={`h-2 rounded-full ${statusBarClass(item.status)}`}
                    style={{
                      width: `${(item.count / maxStatusCount) * 100}%`,
                    }}
                  />
                </div>
              </div>
            ))
          )}
        </Panel>

        <Panel title="Delivery performance" bodyClassName="p-0">
          {deliverySla.length === 0 ? (
            <EmptyRow message="No orders delivered yet" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Orders</TableHead>
                  <TableHead className="text-right">Delivered</TableHead>
                  <TableHead className="text-right">Avg time</TableHead>
                  <TableHead className="text-right">On time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deliverySla.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell>{row.label}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.delivered}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.averageMinutes < 90
                        ? `${row.averageMinutes} min`
                        : `${(row.averageMinutes / 60).toFixed(1)} h`}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.onTimePercent === null ? (
                        <span className="text-muted-foreground">
                          no promise set
                        </span>
                      ) : (
                        `${row.onTimePercent}% of ${row.measuredAgainstPromise}`
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>

        <Panel title="Top products" description="By sales." bodyClassName={productAnalytics.length ? undefined : "p-0"}>
          {productAnalytics.length === 0 ? (
            <EmptyRow message="No products sold yet" />
          ) : (
            <BarList
              format={formatCurrency}
              rows={productAnalytics.map((p) => ({ label: p.name, note: `${p.unitsSold} sold`, value: Number(p.revenue) }))}
            />
          )}
        </Panel>

        <Panel title="Coupons" bodyClassName="p-0">
          {coupons.length === 0 ? (
            <EmptyRow message="No coupon has been redeemed yet" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead className="text-right">Orders</TableHead>
                  <TableHead className="text-right">Discount given</TableHead>
                  <TableHead className="text-right">Avg per order</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {coupons.map((c) => (
                  <TableRow key={c.code}>
                    <TableCell className="font-mono text-sm font-medium">
                      {c.code}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{c.count}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(c.totalDiscount)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(c.count > 0 ? c.totalDiscount / c.count : 0)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>

        <Panel
          title="Top searches"
          description={`${searchAnalytics.totalSearches} searches, ${searchAnalytics.distinctQueries} distinct`}
          bodyClassName="p-0"
        >
          {searchAnalytics.top.length === 0 ? (
            <EmptyRow message="No searches recorded" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Query</TableHead>
                  <TableHead className="text-right">Searches</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {searchAnalytics.top.map((q) => (
                  <TableRow key={q.query}>
                    <TableCell className="max-w-0 truncate" title={q.query}>{q.query}</TableCell>
                    <TableCell className="text-right tabular-nums">{q.searches}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>

        <Panel
          title="Searches with no results"
          description="Someone looked for these and was shown nothing."
          bodyClassName="p-0"
        >
          {searchAnalytics.zeroResult.length === 0 ? (
            <EmptyRow message="Every search returned something" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Query</TableHead>
                  <TableHead className="text-right">Empty results</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {searchAnalytics.zeroResult.map((q) => (
                  <TableRow key={q.query}>
                    <TableCell className="max-w-0 truncate" title={q.query}>{q.query}</TableCell>
                    <TableCell className="text-right tabular-nums">{q.zeroResults}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      </div>


      <h2 className="pt-2 text-lg font-semibold tracking-tight">Outlets, stock and money</h2>
      <OutletPerformancePanel days={30} />
      <StockHealthPanels stockHref={(id) => `/admin/stock?outlet=${id}&level=low`} />
      <MoneyMixPanels days={30} />
    </>
  );
}

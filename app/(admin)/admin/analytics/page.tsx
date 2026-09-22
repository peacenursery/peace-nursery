export const dynamic = "force-dynamic";

import {
  getOrderAnalytics,
  getProductAnalytics,
  getCouponAnalytics,
  getSearchAnalytics,
  getDeliverySlaAnalytics,
} from "@/lib/actions/analytics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { IndianRupee, ShoppingBag, TrendingUp } from "lucide-react";
import { statusBarClass } from "@/components/admin/status-pill";
import { PageHeader } from "@/components/admin/page-header";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";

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
  ] = await Promise.all([
    getOrderAnalytics(30),
    getProductAnalytics(10),
    getCouponAnalytics(),
    getSearchAnalytics(30, 10),
    getDeliverySlaAnalytics(30),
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

  const byMode = Object.entries(orderAnalytics.ordersByMode).map(([commerceMode, count]) => ({ commerceMode, count }));

  const topProducts = productAnalytics.map((p) => ({
    productName: p.name,
    totalRevenue: p.revenue,
    orderCount: p.unitsSold,
  }));

  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" />

      {/* Stats cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center gap-4 p-6">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
              <ShoppingBag className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total Orders</p>
              <p className="text-2xl font-semibold">{totalOrders}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-4 p-6">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-pn-success-tint">
              <IndianRupee className="h-5 w-5 text-pn-success-ink" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Revenue (30d)</p>
              <p className="text-2xl font-semibold">
                {formatCurrency(totalRevenue)}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-4 p-6">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-pn-info-tint">
              <TrendingUp className="h-5 w-5 text-pn-info-ink" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Avg Order Value</p>
              <p className="text-2xl font-semibold">
                {formatCurrency(avgOrderValue)}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Orders by Status */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Orders by Status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {byStatus.map((item) => (
              <div key={item.status} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span>{item.status}</span>
                  <span className="text-muted-foreground">{item.count}</span>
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
            ))}
            {byStatus.length === 0 && (
              <p className="text-sm text-muted-foreground">No data</p>
            )}
          </CardContent>
        </Card>

        {/* Orders by Mode */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Orders by Commerce Mode</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex gap-6">
              {byMode.map((item) => (
                <div key={item.commerceMode} className="text-center">
                  <p className="text-3xl font-semibold">
                    {item.count}
                  </p>
                  <Badge variant="outline" className="mt-1">
                    {item.commerceMode}
                  </Badge>
                </div>
              ))}
              {byMode.length === 0 && (
                <p className="text-sm text-muted-foreground">No data</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Top Products */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Top Products (30d)</CardTitle>
        </CardHeader>
        <CardContent>
          {topProducts.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No product data
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Orders</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {topProducts.map((p, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-medium">{p.productName}</TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(Number(p.totalRevenue))}
                    </TableCell>
                    <TableCell className="text-right">{p.orderCount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Delivery SLA */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Delivery Performance (30d)</CardTitle>
        </CardHeader>
        <CardContent>
          {deliverySla.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No orders delivered yet
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mode</TableHead>
                  <TableHead className="text-right">Delivered</TableHead>
                  <TableHead className="text-right">Avg time</TableHead>
                  <TableHead className="text-right">On time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deliverySla.map((row) => (
                  <TableRow key={row.commerceMode}>
                    <TableCell>
                      <Badge variant="outline">{row.commerceMode}</Badge>
                    </TableCell>
                    <TableCell className="text-right">{row.delivered}</TableCell>
                    <TableCell className="text-right">
                      {row.averageMinutes < 90
                        ? `${row.averageMinutes} min`
                        : `${(row.averageMinutes / 60).toFixed(1)} h`}
                    </TableCell>
                    <TableCell className="text-right">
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
        </CardContent>
      </Card>

      {/* Coupon performance */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Coupon Performance</CardTitle>
        </CardHeader>
        <CardContent>
          {coupons.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No coupon has been redeemed yet
            </p>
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
                    <TableCell className="text-right">{c.count}</TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(c.totalDiscount)}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatCurrency(c.count > 0 ? c.totalDiscount / c.count : 0)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Search */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Top Searches (30d) · {searchAnalytics.totalSearches} searches,{" "}
              {searchAnalytics.distinctQueries} distinct
            </CardTitle>
          </CardHeader>
          <CardContent>
            {searchAnalytics.top.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                No searches recorded
              </p>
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
                      <TableCell>{q.query}</TableCell>
                      <TableCell className="text-right">{q.searches}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Searches With No Results</CardTitle>
          </CardHeader>
          <CardContent>
            {/* The demand the catalogue is not meeting — each row is someone
                who looked for something and was shown nothing. */}
            {searchAnalytics.zeroResult.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Every search returned something
              </p>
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
                      <TableCell>{q.query}</TableCell>
                      <TableCell className="text-right">{q.zeroResults}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Daily Orders */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daily Orders (Last 30 Days)</CardTitle>
        </CardHeader>
        <CardContent>
          {dailyOrders.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              No daily data
            </p>
          ) : (
            <div className="max-h-100 overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Orders</TableHead>
                    <TableHead className="text-right">Revenue</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dailyOrders.map((day, i) => (
                    <TableRow key={i}>
                      <TableCell className="text-sm">{day.date}</TableCell>
                      <TableCell className="text-right">{day.count}</TableCell>
                      <TableCell className="text-right">
                        {formatCurrency(Number(day.revenue))}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

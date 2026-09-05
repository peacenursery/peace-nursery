export const dynamic = "force-dynamic";

import { getOrderAnalytics, getProductAnalytics } from "@/lib/actions/analytics";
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

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function statusBarColor(status: string) {
  const colors: Record<string, string> = {
    PENDING: "bg-yellow-400",
    CONFIRMED: "bg-blue-400",
    PROCESSING: "bg-purple-400",
    PACKED: "bg-indigo-400",
    OUT_FOR_DELIVERY: "bg-sky-400",
    DELIVERED: "bg-emerald-500",
    CANCELLED: "bg-red-400",
    REFUNDED: "bg-orange-400",
  };
  return colors[status] ?? "bg-gray-400";
}

export default async function AnalyticsPage() {
  const [orderAnalytics, productAnalytics] = await Promise.all([
    getOrderAnalytics(30),
    getProductAnalytics(10),
  ]);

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
      <h2 className="font-display text-2xl font-semibold">Analytics</h2>

      {/* Stats cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center gap-4 p-6">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
              <ShoppingBag className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total Orders</p>
              <p className="text-2xl font-semibold font-display">{totalOrders}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-4 p-6">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-green-100">
              <IndianRupee className="h-5 w-5 text-green-700" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Revenue (30d)</p>
              <p className="text-2xl font-semibold font-display">
                {formatCurrency(totalRevenue)}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-4 p-6">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-100">
              <TrendingUp className="h-5 w-5 text-blue-700" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Avg Order Value</p>
              <p className="text-2xl font-semibold font-display">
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
                    className={`h-2 rounded-full ${statusBarColor(item.status)}`}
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
                  <p className="text-3xl font-semibold font-display">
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

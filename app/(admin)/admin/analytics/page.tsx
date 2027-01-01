export const dynamic = "force-dynamic";

import { BusyTimesPanels, MoneyMixPanels, OutletPerformancePanel, StockHealthPanels } from "@/components/shared/management-insights";
import {
  getOrderAnalytics,
  getCouponAnalytics,
  getSearchAnalytics,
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
import Link from "next/link";
import { X } from "lucide-react";
import { statusBarClass } from "@/components/shared/status-pill";
import {
  EmptyRow,
  PageHeader,
  Panel,
} from "@/components/admin/page-header";
import { orderStatusLabel } from "@/lib/constants";
import { can, requirePermissionOrRedirect } from "@/lib/auth-guard";
import { istDayStart } from "@/lib/datetime";
import { newAndReturning, paymentMix, refundsBetween } from "@/lib/order-insights";
import { salesBetween, salesByCategory, topProducts } from "@/lib/reports";
import { soldByShop } from "@/lib/shop-sales";
import { cn } from "@/lib/utils";
import { FilterTabs } from "@/components/admin/admin-pagination";
import { BarList, DailyBars, perDay } from "@/components/shared/charts";

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

const DAYS = [7, 30, 90] as const;
const SHOWS = ["money", "sales", "average", "views"] as const;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const longDate = (day: string) => new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

/**
 * Reports: pick a number to see it over time, pick a day and everything
 * below it is about that day. All of it lives in the URL, so a view can be
 * shared and Back undoes a click.
 */
export default async function AnalyticsPage(props: PageProps<"/admin/analytics">) {
  // every analytics action on this page calls requirePermission("analytics","read"), which throws.
  // A throw during render
  // lands in the error boundary, so a staff member missing just this one grant
  // saw "something went wrong" rather than being told they lack access. Checking
  // up front bounces them to /admin instead.
  await requirePermissionOrRedirect("analytics", "read");

  const search = (await props.searchParams) ?? {};
  const days = DAYS.find((d) => String(d) === search.days) ?? 30;
  const show = SHOWS.find((s) => s === search.show) ?? "money";
  const now = new Date().getTime();
  const since = istDayStart(now, days - 1);
  const dayStart = /^\d{4}-\d{2}-\d{2}$/.test(one(search.day)) ? new Date(`${one(search.day)}T00:00:00+05:30`) : null;
  const day = dayStart && dayStart >= since && dayStart.getTime() <= now ? one(search.day) : undefined;
  const end = new Date(now + 60_000);
  const from = day ? dayStart! : since;
  const until = day ? new Date(from.getTime() + 86_400_000) : end;
  const link = (next: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries({ days: days === 30 ? undefined : String(days), show: show === "money" ? undefined : show, day, ...next }).filter((e): e is [string, string] => !!e[1]));
    return `/admin/analytics${q.size ? `?${q}` : ""}`;
  };

  const [orderAnalytics, couponAnalytics, searchAnalytics, sales, shops, funnel, payments, refunds, customers, canOutlets, canProducts, canCategories, canOrders] = await Promise.all([
    getOrderAnalytics(days),
    getCouponAnalytics(),
    getSearchAnalytics(days, 10),
    salesBetween(since, end),
    soldByShop(from, until),
    getFunnel(days, day),
    paymentMix(from, until),
    refundsBetween(since, end),
    newAndReturning(since, end),
    can("outlet", "read"),
    can("product", "read"),
    can("category", "read"),
    can("order", "read"),
  ]);

  const coupons = [...couponAnalytics].sort((a, b) => b.totalDiscount - a.totalDiscount);
  const byStatus = Object.entries(orderAnalytics.ordersByStatus).map(([status, count]) => ({ status, count }));
  const maxStatusCount = Math.max(...byStatus.map((s) => s.count), 1);

  // The four numbers: one series each, and what the picked day (or the whole range) adds up to.
  const all = [...sales.online, ...sales.counter];
  const money = perDay(all, days);
  const count = perDay(all.map((s) => ({ at: s.at })), days);
  const viewsOn = new Map(sales.views.map((v) => [v.day, v.n]));
  const series = {
    money,
    sales: count,
    average: money.map((m, i) => ({ date: m.date, value: count[i].value ? m.value / count[i].value : 0 })),
    views: money.map((m) => ({ date: m.date, value: viewsOn.get(m.date) ?? 0 })),
  };
  const sum = (points: typeof money) => points.reduce((n, p) => n + (!day || p.date === day ? p.value : 0), 0);
  const plain = (n: number) => Math.round(n).toLocaleString("en-IN");
  const online = sales.online.filter((s) => s.at >= from && s.at < until).length;
  const bills = sales.counter.filter((s) => s.at >= from && s.at < until).length;
  const tiles = {
    money: { label: "Money", value: formatCurrency(sum(series.money)), note: "delivered orders and counter bills" },
    sales: { label: "Orders and bills", value: plain(sum(series.sales)), note: `${online} delivered, ${bills} at the counter` },
    average: { label: "Average bill", value: formatCurrency(sum(series.sales) ? sum(series.money) / sum(series.sales) : 0), note: "money divided by orders and bills" },
    views: { label: "Product views", value: plain(sum(series.views)), note: "times a product page was opened" },
  };
  const counterPart = { money: perDay(sales.counter, days), sales: perDay(sales.counter.map((s) => ({ at: s.at })), days) };
  const soldThen = sales.sold.filter((s) => s.at >= from && s.at < until);
  const top = topProducts(soldThen);
  const categories = salesByCategory(soldThen);
  const refunded = refunds.paid.reduce((n, r) => n + r.value, 0);
  const people = (n: number) => `${plain(n)} ${n === 1 ? "person" : "people"}`;
  const scope = day ? longDate(day) : `The last ${days} days`;

  return (
    <>
      <PageHeader
        title="Reports"
        description="Pick a number to see it over time. Pick a day and everything below changes with it."
        actions={
          <FilterTabs
            param="days"
            label="How far back"
            active={days === 30 ? "" : String(days)}
            allLabel="30 days"
            pathname="/admin/analytics"
            searchParams={{ show: show === "money" ? undefined : show }}
            options={[
              { value: "7", label: "7 days" },
              { value: "90", label: "90 days" },
            ]}
          />
        }
      />

      <nav aria-label="Number to show" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {SHOWS.map((key) => {
          const on = key === show;
          return (
            <Link
              key={key}
              href={link({ show: key === "money" ? undefined : key })}
              scroll={false}
              aria-current={on ? "true" : undefined}
              className={cn("rounded-3xl p-5 transition-colors", on ? "bg-pn-green-900 text-pn-neutral-0" : "bg-pn-ivory shadow-pn-xs hover:bg-pn-sage-100")}
            >
              <span className={cn("block text-sm font-semibold", on && "text-pn-green-100")}>{tiles[key].label}</span>
              <span className="mt-2 block text-[1.75rem] leading-none font-extrabold tracking-[-0.03em] tabular-nums sm:text-[2.25rem]">{tiles[key].value}</span>
              <span className={cn("mt-2 block text-[0.8125rem]", on ? "text-pn-green-200" : "text-pn-neutral-650")}>{tiles[key].note}</span>
            </Link>
          );
        })}
      </nav>

      <Panel title={`${tiles[show].label} per day`}>
        <DailyBars
          key={`${show}-${days}`}
          label={tiles[show].label}
          money={show === "money" || show === "average"}
          points={series[show]}
          split={show === "money" || show === "sales" ? { names: ["Online", "At the counter"], upper: counterPart[show] } : undefined}
          hrefFor={(d) => link({ day: d === day ? undefined : d })}
          selected={day}
        />
      </Panel>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <h2 className="text-[1.5rem] font-semibold">{scope}</h2>
        {day && (
          <Link href={link({ day: undefined })} scroll={false} className="inline-flex h-11 items-center gap-2 rounded-xl border border-pn-neutral-300 bg-pn-ivory px-4 text-sm font-bold hover:bg-pn-sage-100">
            <X className="size-4" aria-hidden />
            Show all days
          </Link>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Panel title="What sold" bodyClassName={top.length ? undefined : "p-0"}>
          {top.length === 0 ? (
            <EmptyRow message="Nothing sold" />
          ) : (
            <BarList format={formatCurrency} rows={top.map((p) => ({ label: p.name, note: `${p.units}`, value: p.value, image: p.image, href: canProducts ? `/admin/products/${p.id}?tab=sales` : undefined }))} />
          )}
        </Panel>
        <Panel title="Which shop">
          <BarList format={formatCurrency} rows={shops.map((s) => ({ label: s.name, note: s.own ? "Yours" : "Partner", value: s.value, gold: !s.own, href: canOutlets ? `/admin/outlets/${s.id}` : undefined }))} />
        </Panel>
        <Panel title="From looking to ordering">
          <BarList rows={funnel.map((f) => ({ label: f.step, value: f.count }))} />
        </Panel>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Sold by category" description="A product counts once, under its main category." bodyClassName={categories.length ? undefined : "p-0"}>
          {categories.length === 0 ? (
            <EmptyRow message="Nothing sold" />
          ) : (
            <BarList format={formatCurrency} rows={categories.map((c) => ({ label: c.name, note: `${c.units}`, value: c.value, href: c.id && canCategories ? `/admin/categories/${c.id}` : undefined }))} />
          )}
        </Panel>
        <Panel title="How people paid" description="Orders placed online, by payment method. Counter bills aren't here." bodyClassName={payments.length ? undefined : "p-0"}>
          {payments.length === 0 ? (
            <EmptyRow message="No orders" />
          ) : (
            <BarList format={(n) => `${plain(n)} ${n === 1 ? "order" : "orders"}`} rows={payments.map((p) => ({ label: p.label, note: formatCurrency(p.value), value: p.orders }))} />
          )}
        </Panel>
      </div>

      <h2 className="pt-2 text-[1.5rem] font-semibold">Orders, offers and searches</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Orders by status" description={`Placed in the last ${days} days.`} bodyClassName={byStatus.length ? "space-y-3 p-5" : "p-0"}>
          {byStatus.length === 0 ? (
            <EmptyRow message="No orders yet" />
          ) : (
            byStatus.map((item) => (
              <div key={item.status} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  {canOrders ? (
                    <Link href={`/admin/orders?status=${item.status}`} className="font-medium underline-offset-4 hover:text-primary hover:underline">
                      {orderStatusLabel(item.status)}
                    </Link>
                  ) : (
                    <span>{orderStatusLabel(item.status)}</span>
                  )}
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

        <Panel
          title="New and returning customers"
          description={`Orders placed in the last ${days} days by ${people(customers.people)}. ${customers.back} had ordered before.`}
          bodyClassName={customers.people ? undefined : "p-0"}
        >
          {customers.people === 0 ? (
            <EmptyRow message="No orders yet" />
          ) : (
            <DailyBars
              label="Orders"
              points={perDay(customers.days.map((d) => ({ at: d.at, value: d.orders })), days)}
              split={{ names: ["Ordered before", "First order"], upper: perDay(customers.days.map((d) => ({ at: d.at, value: d.first })), days) }}
              selected={day}
            />
          )}
        </Panel>

        <BusyTimesPanels />

        <Panel
          title="Money paid back"
          description={`${formatCurrency(refunded)} in the last ${days} days.${refunds.failed ? ` ${refunds.failed} ${refunds.failed === 1 ? "refund" : "refunds"} didn't go through.` : ""}`}
          bodyClassName={refunds.paid.length ? undefined : "p-0"}
        >
          {refunds.paid.length === 0 ? <EmptyRow message="Nothing paid back" /> : <DailyBars label="Paid back" money points={perDay(refunds.paid, days)} selected={day} />}
        </Panel>

        <Panel title="Coupons" description="Since you opened." bodyClassName="p-0">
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

      <h2 className="pt-2 text-[1.5rem] font-semibold">Shops, stock and money</h2>
      <OutletPerformancePanel days={days} />
      <StockHealthPanels stockHref={(id) => `/admin/stock?outlet=${id}&level=low`} />
      <MoneyMixPanels days={days} />
    </>
  );
}

import Link from "next/link";
import { IndianRupee, Package, Receipt, ShoppingBag } from "lucide-react";
import { SALES_RANGES, salesInsights, type SalesInsights, type SalesScope } from "@/lib/sales-insights";
import { can } from "@/lib/auth-guard";
import { outletCan, type OutletAccess } from "@/lib/outlet-guard";
import { EmptyRow, Panel, StatTile } from "@/components/admin/page-header";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { BarList, DailyArea, perDay } from "@/components/shared/charts";
import { StatusPill } from "@/components/shared/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";

const inr = (paise: number) => `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

type Search = Record<string, string | string[] | undefined>;

/**
 * Admin: every outlet. Rupees need analytics or finance read (as on the
 * dashboard); the customer and the order link need order read; outlet links
 * need outlet read. The page itself guards the scope's own resource.
 */
export async function AdminSales({ scope, pathname, searchParams, coupon }: { scope: SalesScope; pathname: string; searchParams: Search; coupon?: boolean }) {
  const [analytics, finance, orders, outlets, data] = await Promise.all([
    can("analytics", "read"),
    can("finance", "read"),
    can("order", "read"),
    can("outlet", "read"),
    salesInsights({ scope, range: searchParams.range, page: searchParams.salesPage }),
  ]);
  return (
    <SalesInsightsSection
      data={data}
      money={analytics || finance}
      pathname={pathname}
      searchParams={searchParams}
      showCustomer={orders}
      orderHref={orders ? (id) => `/admin/orders/${id}` : undefined}
      outletHref={outlets ? (id) => `/admin/outlets/${id}` : undefined}
      itemHref={(id) => `/admin/products/${id}`}
      coupon={coupon}
    />
  );
}

/**
 * Outlet portal: this outlet's lines only — the outlet id comes from the
 * caller's membership (requireOutletPage), never from the URL. No customer
 * names (its orders page shows contact only while a delivery is open), no
 * order links (it has no order page), rupees only with earnings read.
 */
export async function OutletSales({ access, scope, pathname, searchParams, coupon }: { access: OutletAccess; scope: SalesScope; pathname: string; searchParams: Search; coupon?: boolean }) {
  if (!outletCan(access, "outlet_order", "read")) return null;
  const data = await salesInsights({ scope, outletId: access.outlet.id, range: searchParams.range, page: searchParams.salesPage });
  return (
    <SalesInsightsSection
      data={data}
      money={outletCan(access, "outlet_earnings", "read")}
      pathname={pathname}
      searchParams={searchParams}
      coupon={coupon}
    />
  );
}

/**
 * Sales for one product, category, coupon or outlet (lib/sales-insights.ts),
 * for admin and the outlet portal alike. The caller decides what the viewer
 * may see: `money` off hides every rupee figure, `showCustomer` off leaves
 * out who ordered, and the link builders are only passed where the target
 * page exists for this viewer.
 */
export function SalesInsightsSection({
  data,
  money,
  pathname,
  searchParams,
  orderHref,
  outletHref,
  itemHref,
  showCustomer = false,
  coupon = false,
}: {
  data: SalesInsights;
  money: boolean;
  pathname: string;
  searchParams: Search;
  orderHref?: (id: string) => string;
  outletHref?: (id: string) => string;
  itemHref?: (id: string) => string;
  showCustomer?: boolean;
  /** Coupon scope: say how much discount it gave. */
  coupon?: boolean;
}) {
  const { summary } = data;
  // A new range starts the order list again from its first page.
  const rangeParams = { ...searchParams };
  delete rangeParams.salesPage;
  const points = perDay(
    data.trend.map((t) => ({ at: t.at, value: money ? t.paidPaise / 100 : t.units })),
    data.chartDays
  );
  const itemNoun = data.items.kind === "variant" ? "size" : "product";
  const shareOf = (n: number) => `${Math.round(n * 100)}%`;

  return (
    <section aria-labelledby="sales-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="sales-heading" className="text-lg font-semibold tracking-tight text-pn-charcoal">
            Sales
          </h2>
          <p className="mt-0.5 max-w-[68ch] text-[0.8125rem] text-pn-neutral-650">
            Placed orders only — unpaid checkouts never count. Cancelled and refunded orders are listed but left out of
            the totals.{data.restricted ? " Only what your outlet fulfilled." : ""}
          </p>
        </div>
        <FilterTabs
          param="range"
          label="Date range"
          allLabel="90 days"
          options={SALES_RANGES.filter((r) => r.value !== "90d").map((r) => ({ value: r.value, label: r.label }))}
          active={data.range === "90d" ? "" : data.range}
          pathname={pathname}
          searchParams={rangeParams}
        />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Orders"
          value={summary.orders.toLocaleString("en-IN")}
          icon={<ShoppingBag aria-hidden />}
          hint={summary.cancelled > 0 ? `${count(summary.cancelled, "cancelled or refunded order", "cancelled or refunded orders")} not counted` : "Placed and still live"}
        />
        <StatTile
          label="Units sold"
          value={summary.units.toLocaleString("en-IN")}
          icon={<Package aria-hidden />}
          hint={`${summary.avgUnits.toLocaleString("en-IN", { maximumFractionDigits: 1 })} per order`}
        />
        {money && (
          <StatTile
            label="Revenue"
            value={inr(summary.paidPaise)}
            icon={<IndianRupee aria-hidden />}
            hint={coupon ? `After ${inr(summary.discountPaise)} coupon discount` : "Paid by customers, after discounts"}
          />
        )}
        {money && (
          <StatTile
            label="Avg ticket size"
            value={inr(summary.avgTicketPaise)}
            icon={<Receipt aria-hidden />}
            hint={data.restricted ? "Your share of each order, mean" : "Mean order total"}
          />
        )}
      </div>

      <Panel
        title={money ? "Revenue per day" : "Units sold per day"}
        description={money ? "What customers paid for these lines, by the day the order was placed (India time)." : "By the day the order was placed (India time)."}
      >
        {summary.orders === 0 ? (
          <EmptyRow message="No sales in this range" hint="Try a longer range." />
        ) : (
          <DailyArea points={points} label={money ? "Revenue" : "Units sold"} money={money} />
        )}
      </Panel>

      <div className={data.restricted ? "grid gap-4" : "grid gap-4 lg:grid-cols-2"}>
        {!data.restricted && (
          <Panel title="By outlet" description="The outlet that fulfilled each line.">
            {data.byOutlet.length === 0 ? (
              <EmptyRow message="No outlet has sold this yet" />
            ) : (
              <BarList
                rows={data.byOutlet.map((o) => ({
                  label: o.name,
                  href: o.id && outletHref ? outletHref(o.id) : undefined,
                  value: money ? o.paidPaise : o.units,
                  note: [
                    o.type === "OWN" ? "Own" : o.type === "PARTNER" ? "Partner" : null,
                    count(o.orders, "order", "orders"),
                    money ? count(o.units, "unit", "units") : null,
                    money ? `${shareOf(o.share)} of revenue` : null,
                  ]
                    .filter(Boolean)
                    .join(" · "),
                }))}
                format={money ? inr : (n) => count(n, "unit", "units")}
              />
            )}
          </Panel>
        )}
        <Panel title={data.items.kind === "variant" ? "By size" : "Top products"} description={`Most units sold, per ${itemNoun}.`}>
          {data.items.rows.length === 0 ? (
            <EmptyRow message={`No ${itemNoun}s sold in this range`} />
          ) : (
            <BarList
              rows={data.items.rows.map((i) => ({
                label: i.label,
                href: itemHref && data.items.kind === "product" ? itemHref(i.id) : undefined,
                value: i.units,
                note: [count(i.orders, "order", "orders"), money ? inr(i.paidPaise) : null].filter(Boolean).join(" · "),
              }))}
              format={(n) => count(n, "unit", "units")}
            />
          )}
        </Panel>
      </div>

      <Panel title="Orders" description="Newest first. Quantity and value are the matching lines only." bodyClassName="p-0">
        {data.orders.rows.length === 0 ? (
          <EmptyRow message="No orders in this range" hint="Orders show here once they're paid for (or placed as cash on delivery)." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order</TableHead>
                <TableHead>Placed</TableHead>
                {showCustomer && <TableHead>Customer</TableHead>}
                <TableHead>Fulfilled by</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                {money && <TableHead className="text-right">Line value</TableHead>}
                {money && <TableHead className="text-right">{data.restricted ? "Your share" : "Order total"}</TableHead>}
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.orders.rows.map((o) => {
                const gone = o.status === "CANCELLED" || o.status === "REFUNDED";
                return (
                  <TableRow key={o.id}>
                    <TableCell className="font-medium whitespace-nowrap">
                      {orderHref ? (
                        <Link href={orderHref(o.id)} className="underline-offset-4 hover:text-primary hover:underline">
                          {o.orderNumber}
                        </Link>
                      ) : (
                        o.orderNumber
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-pn-neutral-650">{formatDate(o.createdAt)}</TableCell>
                    {showCustomer && <TableCell className="max-w-40 truncate">{o.customer ?? "—"}</TableCell>}
                    <TableCell className="max-w-56">
                      {o.outlets.map((x, i) => (
                        <span key={x.id ?? i}>
                          {i > 0 && ", "}
                          {x.id && outletHref ? (
                            <Link href={outletHref(x.id)} className="underline-offset-4 hover:text-primary hover:underline">
                              {x.name}
                            </Link>
                          ) : (
                            x.name
                          )}
                        </span>
                      ))}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{o.units}</TableCell>
                    {money && (
                      <TableCell className={`text-right tabular-nums ${gone ? "text-pn-neutral-500 line-through" : ""}`}>
                        {inr(o.paidPaise)}
                      </TableCell>
                    )}
                    {money && <TableCell className="text-right tabular-nums">{inr(o.orderTotalPaise)}</TableCell>}
                    <TableCell>
                      <StatusPill status={o.status} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        <AdminPagination
          page={data.orders.page}
          totalPages={data.orders.pages}
          total={data.orders.total}
          pathname={pathname}
          searchParams={searchParams}
          param="salesPage"
          noun={["order", "orders"]}
        />
      </Panel>
    </section>
  );
}

import Link from "next/link";
import { moneyMix, outletPerformance, stockCover } from "@/lib/ops-metrics";
import { EmptyRow, Panel, StatTile } from "@/components/admin/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BarList, DailyBars } from "@/components/shared/charts";
import { BUSY_WEEKS, busyTimes } from "@/lib/order-insights";
import { salesBetween, topProducts } from "@/lib/reports";
import { daysAgo } from "@/lib/outlet-products";
import { hourLabel } from "@/lib/datetime";

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const pct = (v: number | null, warnBelow: number) =>
  v === null ? <span className="text-muted-foreground">—</span> : <span className={v < warnBelow ? "font-medium text-pn-warning-ink" : ""}>{v}%</span>;

/** Each outlet's handling of what it's offered: who needs a call. Admin. */
export async function OutletPerformancePanel({ days = 30 }: { days?: number }) {
  const rows = await outletPerformance(days);
  return (
    <Panel
      title="Shops: how they handle orders"
      description={`Last ${days} days, lowest acceptance first. Passed on = turned down; failed = delivery attempts that didn't land.`}
      bodyClassName="p-0"
    >
      {rows.length === 0 ? (
        <EmptyRow message="No offers yet" />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Shop</TableHead>
                <TableHead className="text-right">Offers</TableHead>
                <TableHead className="text-right">Accepted</TableHead>
                <TableHead className="text-right">Time to accept</TableHead>
                <TableHead className="text-right">Passed on</TableHead>
                <TableHead className="text-right">Delivered</TableHead>
                <TableHead className="text-right">Time to deliver</TableHead>
                <TableHead className="text-right">On time</TableHead>
                <TableHead className="text-right">Failed</TableHead>
                <TableHead className="text-right">Complaints</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <Link href={`/admin/outlets/${r.id}`} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.offers}</TableCell>
                  <TableCell className="text-right tabular-nums">{pct(r.acceptRate, 80)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.medianAcceptMinutes === null ? "—" : r.medianAcceptMinutes < 90 ? `${r.medianAcceptMinutes} min` : `${(r.medianAcceptMinutes / 60).toFixed(1)} h`}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.passed}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.delivered}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.medianDeliverHours === null ? "—" : r.medianDeliverHours < 48 ? `${r.medianDeliverHours.toFixed(1)} h` : `${(r.medianDeliverHours / 24).toFixed(1)} days`}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{pct(r.onTimeRate, 85)}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.failed}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.complaints}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Panel>
  );
}

/** When orders come in: by hour and by weekday, so a shop knows when to have someone there. */
export async function BusyTimesPanels({ outletId = null }: { outletId?: string | null }) {
  const busy = await busyTimes(outletId);
  const description = `Orders and counter bills, last ${BUSY_WEEKS} weeks.`;
  return (
    <>
      <Panel title="Busiest hours" description={description} bodyClassName={busy.total ? undefined : "p-0"}>
        {busy.total ? <DailyBars label="Orders" points={busy.hours} axis={{ per: "hour", head: "Hour", name: (h) => hourLabel(Number(h)) }} /> : <EmptyRow message="No orders yet" />}
      </Panel>
      <Panel title="Busiest days" description={description} bodyClassName={busy.total ? undefined : "p-0"}>
        {busy.total ? <DailyBars label="Orders" points={busy.weekdays} axis={{ per: "weekday", head: "Day", name: (d) => d }} /> : <EmptyRow message="No orders yet" />}
      </Panel>
    </>
  );
}

/** One shop's best sellers, online and at the counter. `href` opens the product where the viewer can see it. */
export async function TopProductsPanel({ outletId, days = 30, href }: { outletId: string; days?: number; href: (product: { id: string; name: string }) => string }) {
  const top = topProducts((await salesBetween(daysAgo(days), new Date(), outletId)).sold);
  return (
    <Panel title="What sells most" description={`Last ${days} days, online and at the counter.`} bodyClassName={top.length ? undefined : "p-0"}>
      {top.length === 0 ? (
        <EmptyRow message="Nothing sold yet" />
      ) : (
        <BarList format={inr} rows={top.map((p) => ({ label: p.name, note: `${p.units} sold`, value: p.value, image: p.image, href: href(p) }))} />
      )}
    </Panel>
  );
}

/**
 * Stock against sales: what runs out within a week at today's pace, and
 * what has sat unsold for a month. `outletId` for one outlet's own view.
 */
export async function StockHealthPanels({ outletId = null, stockHref }: { outletId?: string | null; stockHref?: (outletId: string) => string }) {
  const { runningOut, slow } = await stockCover(outletId);
  const showOutlet = outletId === null;
  const list = (rows: typeof runningOut, value: (r: (typeof runningOut)[number]) => string) =>
    rows.length === 0 ? null : (
      <ul className="divide-y text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
            <span className="min-w-0">
              <span className="block truncate font-medium">{r.label}</span>
              {showOutlet && (
                <span className="text-xs text-muted-foreground">
                  {stockHref ? (
                    <Link href={stockHref(r.outletId)} className="hover:underline">
                      {r.outlet}
                    </Link>
                  ) : (
                    r.outlet
                  )}
                </span>
              )}
            </span>
            <span className="shrink-0 text-right tabular-nums">{value(r)}</span>
          </li>
        ))}
      </ul>
    );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Runs out within a week" description="At the last 14 days' pace. Restock these first." bodyClassName="p-0">
        {list(runningOut, (r) => `${r.available} left · ${r.daysOfCover === 0 ? "out today" : `${r.daysOfCover} day${r.daysOfCover === 1 ? "" : "s"}`}`) ?? (
          <EmptyRow message="Nothing is about to run out" />
        )}
      </Panel>
      <Panel title="Not selling" description="No sale in 30 days, stock sitting. Discount, move or stop restocking." bodyClassName="p-0">
        {list(slow, (r) => `${r.available} on the shelf`) ?? <EmptyRow message="Everything in stock has sold this month" />}
      </Panel>
    </div>
  );
}

/** Where the money comes from: commission by outlet and category, and who pays for discounts. Admin. */
export async function MoneyMixPanels({ days = 30 }: { days?: number }) {
  const m = await moneyMix(days);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Commission booked" value={inr(m.byOutlet.reduce((s, r) => s + r.commission, 0))} hint={`Last ${days} days, on delivered lines`} />
        <StatTile label="Coupons paid by shops" value={inr(m.shopCoupons)} hint="Their own codes" />
        <StatTile label="Coupons paid by us" value={inr(m.platformCoupons)} hint="Peace Nursery's codes" />
        <StatTile label="Points redeemed" value={inr(m.points)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Commission by shop">
          {m.byOutlet.length ? (
            <BarList rows={m.byOutlet.map((r) => ({ label: r.name, value: r.commission, note: `on ${inr(r.sales)} sold` }))} format={inr} />
          ) : (
            <p className="text-sm text-muted-foreground">No commission booked yet.</p>
          )}
        </Panel>
        <Panel title="Commission by category">
          {m.byCategory.length ? (
            <BarList rows={m.byCategory.map((r) => ({ label: r.name, value: r.commission }))} format={inr} />
          ) : (
            <p className="text-sm text-muted-foreground">No commission booked yet.</p>
          )}
        </Panel>
      </div>
    </>
  );
}

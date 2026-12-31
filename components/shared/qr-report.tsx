import Link from "next/link";
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { AdminPagination } from "@/components/admin/admin-pagination";
import { DailyBars } from "@/components/shared/charts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { qrReport, QrPurchase } from "@/lib/qr-report";
import { pageSlice } from "@/lib/validation";

const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const when = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const day = (d: string) => new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
const say = (n: number, one: string) => `${n.toLocaleString("en-IN")} ${one}${n === 1 ? "" : "s"}`;
const select = "h-10 min-w-0 rounded-lg border border-input bg-transparent px-2 text-sm";
const TOP_ROWS = 50;

/** The same report for the admin (every shop) and for one shop (only its own). */
export function QrReport({
  report,
  pathname,
  search,
  products,
  outlets,
  shop,
  showContact,
  hrefOf,
}: {
  report: Awaited<ReturnType<typeof qrReport>>;
  pathname: string;
  search: Record<string, string | string[] | undefined>;
  products: Array<{ id: string; name: string }>;
  /** Shops to choose from; left out on a shop's own page. */
  outlets?: Array<{ id: string; name: string }>;
  /** Slug, on a shop's own page. */
  shop?: string;
  showContact: boolean;
  hrefOf: { purchase: (p: QrPurchase) => string; product?: (productId: string) => string };
}) {
  const { range } = report;
  const text = (key: string) => (typeof search[key] === "string" ? (search[key] as string) : "");
  const csv = (list: "products" | "purchases") =>
    `/api/qr-report?${new URLSearchParams({ list, from: range.from, to: range.to, ...(text("product") && { product: text("product") }), ...(text("outlet") && { outlet: text("outlet") }), ...(shop && { shop }) })}`;
  const at = pageSlice(search.page, 25);
  const steps = [
    { label: "Scanned", people: report.visitors, note: say(report.scans, "scan") },
    { label: "Added to a cart", people: report.added },
    { label: "Bought", people: report.buyers, note: say(report.purchases.length, "sale") },
  ];
  const most = Math.max(...steps.map((s) => s.people), 1);

  return (
    <>
      <PageHeader
        title={outlets ? "In-shop QR" : "QR report"}
        description={`Who scanned a QR in ${outlets ? "a shop" : "your shop"} and what they bought, ${day(range.from)} to ${day(range.to)}. Sales are before later refunds.`}
      />

      <form className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap" aria-label="Choose what to show">
        <label className="grid gap-1 text-sm font-medium">
          From
          <Input type="date" name="from" defaultValue={range.from} max={range.to} className="h-10 sm:w-40 md:h-10" />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          To
          <Input type="date" name="to" defaultValue={range.to} className="h-10 sm:w-40 md:h-10" />
        </label>
        {outlets && (
          <label className="grid gap-1 text-sm font-medium max-sm:col-span-2">
            Shop
            <select name="outlet" defaultValue={text("outlet")} className={select}>
              <option value="">All shops</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid gap-1 text-sm font-medium max-sm:col-span-2 sm:max-w-64">
          Product
          <select name="product" defaultValue={text("product")} className={select}>
            <option value="">All products</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="outline" className="h-10 max-sm:col-span-2">
          Show
        </Button>
      </form>
      {report.shortened && <p className="text-sm text-muted-foreground">A report covers a year at most, so this one starts on {day(range.from)}.</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Sales from QR" value={inr(report.revenue)} hint={say(report.units, "item")} />
        <StatTile label="Average bill" value={inr(report.average)} hint={say(report.purchases.length, "sale")} />
        <StatTile label="Paid at the counter" value={inr(report.counter.revenue)} hint={say(report.counter.count, "sale")} />
        <StatTile label="Paid online, collected" value={inr(report.online.revenue)} hint={say(report.online.count, "sale")} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="From scan to sale" description="Phones, not taps. One phone counts once in a visit, and a visit ends after 4 quiet hours.">
          <ol className="space-y-4">
            {steps.map((s, i) => (
              <li key={s.label} className="space-y-1">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium">
                    {s.label}
                    {s.note && <span className="ml-2 font-normal text-muted-foreground">{s.note}</span>}
                  </span>
                  <span className="tabular-nums">
                    <strong className="text-base">{s.people.toLocaleString("en-IN")}</strong>
                    {i > 0 && report.visitors > 0 && s.people <= report.visitors && (
                      <span className="ml-2 text-muted-foreground">{Math.round((s.people / report.visitors) * 100)}%</span>
                    )}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-muted" aria-hidden>
                  <div className="h-2 rounded-full bg-[var(--chart-1)]" style={{ width: `${(s.people / most) * 100}%` }} />
                </div>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel title="Scans per day">
          <DailyBars label="Scans" points={report.scansPerDay} />
        </Panel>
      </div>
      <Panel title="Sales per day">
        <DailyBars label="Sales" money points={report.salesPerDay} />
      </Panel>

      <Panel
        title="By product"
        description="Scanned a lot but not bought? Check its price or how it looks on the shelf."
        actions={
          <Button variant="outline" size="sm" asChild>
            <a href={csv("products")}>Download CSV</a>
          </Button>
        }
        bodyClassName="p-0"
      >
        {report.rows.length === 0 ? (
          <EmptyRow message="Nothing scanned in these dates" hint={outlets ? "Shops print their labels from their own QR codes page." : "Print labels from QR codes and put them on your shelves."} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-5 py-2 font-medium">Product</th>
                  {outlets && <th className="px-3 py-2 font-medium">Shop</th>}
                  <th className="px-3 py-2 text-right font-medium">Scans</th>
                  <th className="px-3 py-2 text-right font-medium">Added</th>
                  <th className="px-3 py-2 text-right font-medium">Sold</th>
                  <th className="px-5 py-2 text-right font-medium">Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.rows.slice(0, TOP_ROWS).map((r) => (
                  <tr key={`${r.outlet.id}-${r.variantId}`}>
                    <td className="px-5">
                      {hrefOf.product ? (
                        <Link href={hrefOf.product(r.productId)} className="font-medium underline-offset-4 hover:underline">
                          {r.product}
                        </Link>
                      ) : (
                        <span className="font-medium">{r.product}</span>
                      )}
                      <span className="block text-xs text-muted-foreground">{r.size}</span>
                    </td>
                    {outlets && <td className="px-3">{r.outlet.name}</td>}
                    <td className="px-3 text-right tabular-nums">{r.scans}</td>
                    <td className="px-3 text-right tabular-nums">{r.adds}</td>
                    <td className="px-3 text-right tabular-nums">{r.units}</td>
                    <td className="px-5 text-right font-medium tabular-nums">{inr(r.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {report.rows.length > TOP_ROWS && (
              <p className="border-t px-5 py-3 text-sm text-muted-foreground">
                The top {TOP_ROWS} of {report.rows.length}. The CSV has them all.
              </p>
            )}
          </div>
        )}
      </Panel>

      <Panel
        title="Who bought"
        description="A name shows when they signed in to pay, or gave it at the counter."
        actions={
          <Button variant="outline" size="sm" asChild>
            <a href={csv("purchases")}>Download CSV</a>
          </Button>
        }
        bodyClassName="p-0"
      >
        {report.purchases.length === 0 ? (
          <EmptyRow message="No sales from a QR in these dates" />
        ) : (
          <>
            <ul className="divide-y">
              {report.purchases.slice(at.skip, at.skip + at.take).map((p) => (
                <li key={p.number} className="flex items-start justify-between gap-4 px-5 py-3.5 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {p.customer || "Walk-in"}
                      {showContact && p.contact && <span className="ml-2 font-normal text-muted-foreground tabular-nums">{p.contact}</span>}
                    </p>
                    <p className="text-pn-neutral-650">{p.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
                    <p className="text-muted-foreground">
                      <Link href={hrefOf.purchase(p)} className="text-primary underline-offset-4 hover:underline">
                        {p.number}
                      </Link>
                      {" · "}
                      {when.format(p.at)}
                      {outlets && ` · ${p.outlet.name}`}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-medium tabular-nums">{inr(p.total)}</p>
                    <p className="text-muted-foreground">{p.how}</p>
                  </div>
                </li>
              ))}
            </ul>
            <AdminPagination page={at.page} totalPages={at.pages(report.purchases.length)} total={report.purchases.length} pathname={pathname} searchParams={search} noun={["sale", "sales"]} />
          </>
        )}
      </Panel>
    </>
  );
}

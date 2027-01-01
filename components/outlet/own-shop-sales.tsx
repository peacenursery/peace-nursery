import Link from "next/link";
import { PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { DailyBars, perDay } from "@/components/shared/charts";
import { BusyTimesPanels, TopProductsPanel } from "@/components/shared/management-insights";
import { Button } from "@/components/ui/button";
import { daysAgo } from "@/lib/outlet-products";
import { shopSales, sumOf } from "@/lib/shop-sales";

const DAYS = 30;
const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

/**
 * What one of Peace Nursery's own shops sold, however it was paid for. No
 * wallet, commission or withdrawals: the money is already Peace Nursery's.
 */
export async function OwnShopSales({ outletId, slug }: { outletId: string; slug: string }) {
  const { online, counter } = await shopSales(outletId, daysAgo(DAYS));
  const orders = (rows: typeof online) => new Set(rows.map((r) => r.deliveryId)).size;
  const say = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const [delivered, collected] = [online.filter((r) => !r.pickup), online.filter((r) => r.pickup)];

  return (
    <>
      <PageHeader
        title="Sales"
        description="Everything this shop sold in the last 30 days, before refunds. It's a Peace Nursery shop, so there's no commission and nothing to withdraw."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href={`/outlet/${slug}/sales`}>Open the counter</Link>
          </Button>
        }
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="All sales" tone="hero" value={inr(sumOf(online) + sumOf(counter))} hint={`Last ${DAYS} days`} />
        <StatTile label="Online, delivered" value={inr(sumOf(delivered))} hint={say(orders(delivered), "order")} />
        <StatTile label="Paid online, collected here" value={inr(sumOf(collected))} hint={say(orders(collected), "order")} />
        <StatTile label="At the counter" value={inr(sumOf(counter))} hint={say(counter.length, "sale")} />
      </div>
      <Panel title="Sales per day">
        <DailyBars label="Sales" money points={perDay([...online, ...counter], DAYS)} split={{ names: ["Online", "At the counter"], upper: perDay(counter, DAYS) }} />
      </Panel>
      <TopProductsPanel outletId={outletId} days={DAYS} href={(p) => `/outlet/${slug}/stock?search=${encodeURIComponent(p.name)}`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <BusyTimesPanels outletId={outletId} />
      </div>
    </>
  );
}

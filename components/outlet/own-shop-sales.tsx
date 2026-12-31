import Link from "next/link";
import { PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { DailyBars, perDay } from "@/components/shared/charts";
import { Button } from "@/components/ui/button";
import { daysAgo } from "@/lib/outlet-products";
import { prisma } from "@/lib/prisma";

const DAYS = 30;
const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

/**
 * What one of Peace Nursery's own shops sold, however it was paid for. No
 * wallet, commission or withdrawals: the money is already Peace Nursery's.
 */
export async function OwnShopSales({ outletId, slug }: { outletId: string; slug: string }) {
  const since = daysAgo(DAYS);
  const [lines, counter] = await Promise.all([
    prisma.orderItem.findMany({
      where: { outletId, cancelledAt: null, delivery: { status: "DELIVERED", deliveredAt: { gte: since } } },
      select: { total: true, deliveryId: true, delivery: { select: { mode: true, deliveredAt: true } } },
    }),
    prisma.counterSale.findMany({ where: { outletId, voidedAt: null, createdAt: { gte: since } }, select: { total: true, createdAt: true } }),
  ]);
  const online = (pickup: boolean) => lines.filter((l) => (l.delivery!.mode === "PICKUP") === pickup);
  const sum = (rows: Array<{ total: unknown }>) => rows.reduce((n, r) => n + Number(r.total), 0);
  const orders = (rows: typeof lines) => new Set(rows.map((r) => r.deliveryId)).size;
  const say = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const [delivered, collected] = [online(false), online(true)];
  const points = perDay(
    [...lines.map((l) => ({ at: l.delivery!.deliveredAt, value: Number(l.total) })), ...counter.map((c) => ({ at: c.createdAt, value: Number(c.total) }))],
    DAYS
  );

  return (
    <>
      <PageHeader
        title="All sales"
        description="Everything this shop sold in the last 30 days, before refunds. It's a Peace Nursery shop, so there's no commission and nothing to withdraw."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href={`/outlet/${slug}/sales`}>Counter sales</Link>
          </Button>
        }
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="All sales" value={inr(sum(lines) + sum(counter))} hint={`Last ${DAYS} days`} />
        <StatTile label="Online, delivered" value={inr(sum(delivered))} hint={say(orders(delivered), "order")} />
        <StatTile label="Paid online, collected here" value={inr(sum(collected))} hint={say(orders(collected), "order")} />
        <StatTile label="At the counter" value={inr(sum(counter))} hint={say(counter.length, "sale")} />
      </div>
      <Panel title="Sales per day">
        <DailyBars points={points} label="Sales" money />
      </Panel>
    </>
  );
}

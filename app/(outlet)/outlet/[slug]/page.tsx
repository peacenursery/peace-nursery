export const dynamic = "force-dynamic";

import Link from "next/link";
import { ChevronRight, Clock, ScanLine } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { qualityScore } from "@/lib/quality";
import { QUALITY_MIN_DELIVERIES, QUALITY_WINDOW_DAYS } from "@/lib/constants";
import { outletCan, outletRiders, requireOutletPage } from "@/lib/outlet-guard";
import { daysAgo, staleStockCutoff } from "@/lib/outlet-products";
import { expireDeliveryDeadlines } from "@/lib/deliveries";
import { Notice, PageHeader, Panel } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DailyBars, perDay } from "@/components/shared/charts";
import { OUTLET_DELIVERY_INCLUDE } from "@/components/outlet/delivery-row";
import { ConfirmCashButton } from "@/components/outlet/confirm-cash-button";
import { BoardCard, BoardColumn } from "@/components/outlet/orders-board";
import { CountSheet } from "@/components/outlet/count-sheet";
import { ItemThumb } from "@/components/shared/item-thumb";
import { shopSales, sumOf } from "@/lib/shop-sales";
import { istMidnight } from "@/lib/ops-metrics";
import { committedStock } from "@/lib/stock-ledger";

/** How many of each queue Today shows before "See all". */
const SHOW = 3;

/**
 * Today: everything that needs the shop now, each with its button right
 * there. Orders move left to right across the board (new, to pack, ready);
 * under it, what sold, what runs low and the cash to count.
 */
export default async function OutletDashboard(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  const outletId = access.outlet.id;
  const staleBefore = staleStockCutoff();
  const base = `/outlet/${slug}`;

  const canSeeOrders = outletCan(access, "outlet_order", "read");
  const canAccept = outletCan(access, "outlet_order", "accept");
  const canUpdate = outletCan(access, "outlet_order", "update");
  const canStock = outletCan(access, "outlet_stock", "update");
  const canDelivery = outletCan(access, "outlet_delivery", "update");

  if (canSeeOrders) await expireDeliveryDeadlines().catch((error) => console.error("[today] deadline sweep failed", error));

  const lowIds = (
    await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Inventory" WHERE "outletId" = ${outletId} AND available <= "lowStockThreshold"
      ORDER BY available ASC LIMIT 50`
  ).map((r) => r.id);

  const [outlet, offers, toPack, ready, nOffers, nToPack, nReady, cash, riders, lowLines, stale, requests, areas, rejected, quality, delivered, products, sold] =
    await Promise.all([
      prisma.outlet.findUniqueOrThrow({ where: { id: outletId }, select: { autoAccept: true } }),
      canSeeOrders
        ? prisma.delivery.findMany({
            where: { outletId, status: "OFFERED" },
            include: OUTLET_DELIVERY_INCLUDE,
            orderBy: { offerExpiresAt: "asc" },
            take: SHOW,
          })
        : [],
      canSeeOrders
        ? prisma.delivery.findMany({
            where: { outletId, status: { in: ["ACCEPTED", "PREPARING", "DELIVERY_FAILED"] } },
            include: OUTLET_DELIVERY_INCLUDE,
            orderBy: [{ offerExpiresAt: "asc" }, { createdAt: "asc" }],
            take: SHOW,
          })
        : [],
      canSeeOrders
        ? prisma.delivery.findMany({ where: { outletId, status: "READY" }, include: OUTLET_DELIVERY_INCLUDE, orderBy: { createdAt: "asc" }, take: SHOW })
        : [],
      prisma.delivery.count({ where: { outletId, status: "OFFERED" } }),
      prisma.delivery.count({ where: { outletId, status: { in: ["ACCEPTED", "PREPARING", "DELIVERY_FAILED"] } } }),
      prisma.delivery.count({ where: { outletId, status: "READY" } }),
      canSeeOrders
        ? prisma.cashCollection.groupBy({
            by: ["riderId"],
            where: { outletId, mode: "CASH", depositedAt: null },
            _sum: { amount: true },
            _count: true,
          })
        : [],
      canSeeOrders ? outletRiders(outletId) : [],
      canStock
        ? prisma.inventory.findMany({
            where: { id: { in: lowIds.slice(0, 4) } },
            include: { variant: { select: { name: true, product: { select: { name: true, media: { where: { isPrimary: true }, take: 1, select: { url: true } } } } } } },
            orderBy: { available: "asc" },
          })
        : [],
      prisma.inventory.count({
        where: { outletId, OR: [{ confirmedAt: null }, { confirmedAt: { lt: staleBefore } }] },
      }),
      prisma.changeRequest.findMany({
        where: { outletId, status: "PENDING" },
        select: { id: true, kind: true },
      }),
      prisma.serviceArea.count({ where: { outletId, isActive: true } }),
      prisma.product.findMany({
        where: { ownerOutletId: outletId, status: "REJECTED" },
        select: { id: true, name: true, reviewNote: true },
        take: 5,
      }),
      qualityScore(outletId),
      canSeeOrders
        ? prisma.delivery.findMany({
            where: { outletId, status: "DELIVERED", deliveredAt: { gte: daysAgo(30) } },
            select: { deliveredAt: true },
          })
        : null,
      prisma.product.groupBy({
        by: ["status"],
        where: { ownerOutletId: outletId, kind: "OUTLET" },
        _count: { _all: true },
      }),
      outletCan(access, "outlet_earnings", "read") ? shopSales(outletId, daysAgo(14)) : null,
    ]);

  const committed = lowLines.length ? await committedStock(outletId, lowLines.map((r) => r.variantId)) : new Map<string, number>();
  const riderOptions = riders.map((r) => ({ id: r.id, label: r.name ?? r.email ?? r.phone ?? "Delivery person" }));
  const riderName = (id: string | null) => riderOptions.find((r) => r.id === id)?.label ?? null;
  const cashTotal = cash.reduce((n, c) => n + Number(c._sum.amount ?? 0), 0);
  const productCount = (status: string) => products.find((p) => p.status === status)?._count._all ?? 0;
  const waiting = nOffers + nToPack + nReady;
  const say = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const title = !canSeeOrders
    ? "Today"
    : nOffers
      ? say(nOffers, "order needs your answer", "orders need your answer")
      : nToPack
        ? `${say(nToPack, "order", "orders")} to pack`
        : nReady
          ? `${say(nReady, "order", "orders")} ready to go`
          : "All caught up";
  const midnight = istMidnight();
  const soldToday = sold && sumOf([...sold.online, ...sold.counter].filter((r) => r.at && r.at >= midnight));
  const date = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  const card = (d: (typeof offers)[number]) => <BoardCard key={d.id} d={d} slug={slug} riders={riderOptions} canAccept={canAccept} canUpdate={canUpdate} />;

  return (
    <>
      <PageHeader
        title={title}
        description={`${date}.${soldToday === null ? "" : ` Sold so far today: ₹${Math.round(soldToday).toLocaleString("en-IN")}`}`}
        className="max-md:rounded-[1.75rem] max-md:bg-pn-green-900 max-md:p-5 max-md:[&_h1]:text-pn-neutral-0 max-md:[&_p]:text-pn-green-200"
        actions={
          canStock && !access.viewer ? (
            <Link
              href={`${base}/sales`}
              className="inline-flex h-13 items-center gap-2 rounded-2xl bg-pn-marigold px-5 text-[0.9375rem] font-bold text-pn-charcoal transition-colors hover:bg-pn-gold-500 max-md:hidden"
            >
              <ScanLine className="size-5" aria-hidden />
              Open the counter
            </Link>
          ) : undefined
        }
      />

      {access.outlet.status === "APPLIED" && (
        <Notice tone="info" icon={Clock} title="Your application is with us.">
          We&apos;ll call to arrange a visit. Meanwhile you can add your own products, choose platform products to
          stock and ask for your delivery area — none of it reaches customers until you&apos;re approved.
        </Notice>
      )}
      {access.outlet.status === "SUSPENDED" && (
        <Notice tone="danger" title="Your store is paused by Peace Nursery.">
          Customers can&apos;t see it and no new orders come in. Orders you already accepted carry on. Talk to
          Peace Nursery to reopen.
        </Notice>
      )}
      {access.outlet.status === "ACTIVE" && areas === 0 && (
        <Notice
          tone="warning"
          title="No customer can see you yet."
          action={
            <Button size="sm" asChild>
              <Link href={`${base}/delivery`}>Ask for a delivery area</Link>
            </Button>
          }
        >
          You have no delivery area.
        </Notice>
      )}

      {canSeeOrders &&
        (waiting > 0 ? (
          <div className="grid items-start gap-4 lg:grid-cols-3">
            <BoardColumn title="New" count={nOffers} note={outlet.autoAccept ? "auto-accept is on" : "accept or pass"} more={`${base}/orders?view=new`}>
              {offers.map(card)}
            </BoardColumn>
            <BoardColumn title="To pack" count={nToPack} note="pack, then mark it" more={`${base}/orders?view=pack`}>
              {toPack.map(card)}
            </BoardColumn>
            <BoardColumn title="Ready" count={nReady} note="waiting to leave" more={`${base}/orders?view=pack`}>
              {ready.map(card)}
            </BoardColumn>
          </div>
        ) : (
          <p className="rounded-[1.75rem] bg-pn-sage-200 px-6 py-10 text-center text-[0.9375rem]">No orders waiting. New ones show up here the moment they come in.</p>
        ))}

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.85fr)]">
        {sold ? (
          <Panel title="Sold in the last 14 days" className="lg:max-xl:col-span-2">
            <DailyBars
              label="Sold"
              money
              points={perDay([...sold.online, ...sold.counter], 14)}
              split={{ names: ["Online", "At the counter"], upper: perDay(sold.counter, 14) }}
            />
          </Panel>
        ) : (
          delivered && (
            <Panel title="Orders delivered, last 30 days" className="lg:max-xl:col-span-2">
              <DailyBars label="Orders delivered" points={perDay(delivered.map((d) => ({ at: d.deliveredAt })), 30)} />
            </Panel>
          )
        )}
        {canStock && (
          <Panel
            title="Running low"
            actions={
              <Link href={lowIds.length ? `${base}/stock?level=low` : `${base}/stock`} className="inline-flex min-h-9 items-center text-sm font-bold text-pn-green-700 underline-offset-4 hover:underline">
                {lowIds.length > lowLines.length ? `All ${lowIds.length}` : "All stock"}
              </Link>
            }
          >
            {lowLines.length === 0 ? (
              <p className="text-sm text-pn-neutral-650">Nothing is running low.</p>
            ) : (
              <ul className="divide-y divide-pn-neutral-200">
                {lowLines.map((r) => (
                  <li key={r.variantId} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <ItemThumb src={r.variant.product.media[0]?.url} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{r.variant.product.name}</span>
                      <span className="block truncate text-[0.8125rem] font-semibold text-pn-warning-ink">
                        {r.variant.name} · {r.available > 0 ? `${r.available} left` : "sold out"}
                      </span>
                    </span>
                    {!access.viewer && (
                      <CountSheet
                        slug={slug}
                        variantId={r.variantId}
                        label={`${r.variant.product.name}, ${r.variant.name}`}
                        available={r.available}
                        held={r.reserved + (committed.get(r.variantId) ?? 0)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
            {stale > 0 && (
              <Link href={`${base}/stock?level=stale`} className="mt-4 flex min-h-11 items-center justify-between gap-3 rounded-xl bg-pn-cream px-4 text-sm font-semibold hover:bg-pn-sage-100">
                {say(stale, "size", "sizes")} not counted in 3 days
                <ChevronRight className="size-4 shrink-0" aria-hidden />
              </Link>
            )}
          </Panel>
        )}
        {canSeeOrders && (
          <section aria-labelledby="cash-title" className={cn("flex flex-col gap-3 rounded-3xl p-5", cash.length ? "bg-pn-marigold" : "bg-pn-ivory")}>
            <h2 id="cash-title" className="text-[1.0625rem] font-bold">Cash to count</h2>
            <p className="text-[2.5rem] leading-none font-extrabold tracking-[-0.03em] tabular-nums">₹{cashTotal.toLocaleString("en-IN")}</p>
            {cash.length === 0 && <p className="text-sm text-pn-neutral-650">Delivery people have handed in everything they collected.</p>}
            {cash.map((c) => {
              const name = riderName(c.riderId) ?? "Former delivery person";
              const amount = Number(c._sum.amount ?? 0);
              return (
                <div key={c.riderId} className="space-y-3">
                  <p className="text-[0.9375rem]">
                    {name} has ₹{amount.toLocaleString("en-IN")} from {say(c._count, "delivery", "deliveries")}.
                  </p>
                  {canAccept && <ConfirmCashButton slug={slug} riderId={c.riderId} name={name} amount={amount} className="h-12 w-full rounded-2xl bg-pn-green-900 font-bold text-pn-neutral-0 hover:bg-pn-green-700" />}
                </div>
              );
            })}
          </section>
        )}
      </div>

      {rejected.length > 0 && (
        <Panel title="Sent back by the catalogue team" description="Fix these and send them for review again." bodyClassName="p-0">
          <ul className="divide-y text-sm">
            {rejected.map((p) => (
              <li key={p.id}>
                <Link href={`${base}/products/${p.id}`} className="flex min-h-11 items-center justify-between gap-3 px-5 py-3 hover:bg-pn-cream">
                  <span className="min-w-0">
                    <span className="font-medium">{p.name}</span>
                    {p.reviewNote && <span className="block text-muted-foreground">{p.reviewNote}</span>}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

        <Panel title="Your shop" bodyClassName="p-0">
          <ul className="divide-y text-sm">
            {[
              { label: "Products live", value: productCount("PUBLISHED"), href: `${base}/products` },
              { label: "Products in review", value: productCount("PENDING_REVIEW"), href: `${base}/products` },
              { label: "Requests with Peace Nursery", value: requests.length, href: `${base}/delivery` },
            ].map((c) => (
              <li key={c.label}>
                <Link href={c.href} className="flex min-h-11 items-center justify-between gap-3 px-5 py-2.5 hover:bg-pn-cream">
                  <span className="text-muted-foreground">{c.label}</span>
                  <span className="flex items-center gap-2 font-semibold tabular-nums">
                    {c.value}
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
            <li className="flex min-h-11 items-center justify-between gap-3 px-5 py-2.5">
              <span className="text-muted-foreground">Quality, last {QUALITY_WINDOW_DAYS} days</span>
              <span className="text-right font-semibold">
                {quality.score === null ? (
                  <span className="font-normal text-muted-foreground">
                    After {QUALITY_MIN_DELIVERIES} deliveries ({quality.delivered} so far)
                  </span>
                ) : (
                  <>
                    {Math.round(quality.score * 100)}%
                    <span className="block text-xs font-normal text-muted-foreground">
                      {quality.upheld} upheld complaint{quality.upheld === 1 ? "" : "s"} in {quality.delivered} deliveries
                    </span>
                  </>
                )}
              </span>
            </li>
          </ul>
        </Panel>
    </>
  );
}

export const dynamic = "force-dynamic";

import Link from "next/link";
import { ArrowRight, ChevronRight, Clock, ShoppingBag } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { qualityScore } from "@/lib/quality";
import { QUALITY_MIN_DELIVERIES, QUALITY_WINDOW_DAYS } from "@/lib/constants";
import { outletCan, outletRiders, requireOutletPage } from "@/lib/outlet-guard";
import { daysAgo, staleStockCutoff } from "@/lib/outlet-products";
import { expireDeliveryDeadlines } from "@/lib/deliveries";
import { Notice, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { DailyBars, perDay } from "@/components/shared/charts";
import { OUTLET_DELIVERY_INCLUDE } from "@/components/outlet/delivery-card";
import { OutletOrdersTable } from "@/components/outlet/orders-table";
import { ConfirmCashButton } from "@/components/outlet/confirm-cash-button";
import { StockTable } from "@/components/outlet/stock-table";
import { TakingOrdersSwitch } from "@/components/outlet/taking-orders-switch";
import { committedStock } from "@/lib/stock-ledger";

/** How many of each queue Today shows before "See all". */
const SHOW = 5;

/**
 * Today: everything that needs the nursery now, each with its button right
 * there — accept the new orders, pack and hand over, confirm the cash, fix
 * the low counts. Nothing on this page needs another page to finish.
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

  const [outlet, offers, toPack, nOffers, nToPack, cash, riders, lowLines, stale, requests, areas, rejected, quality, delivered, products] =
    await Promise.all([
      prisma.outlet.findUniqueOrThrow({ where: { id: outletId }, select: { pausedUntil: true, pauseReason: true, autoAccept: true, codEnabled: true } }),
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
            where: { outletId, status: { in: ["ACCEPTED", "PREPARING", "READY", "DELIVERY_FAILED"] } },
            include: OUTLET_DELIVERY_INCLUDE,
            orderBy: [{ offerExpiresAt: "asc" }, { createdAt: "asc" }],
            take: SHOW,
          })
        : [],
      prisma.delivery.count({ where: { outletId, status: "OFFERED" } }),
      prisma.delivery.count({ where: { outletId, status: { in: ["ACCEPTED", "PREPARING", "READY", "DELIVERY_FAILED"] } } }),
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
            where: { id: { in: lowIds.slice(0, 8) } },
            include: { variant: { select: { name: true, product: { select: { name: true } } } } },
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
    ]);

  const committed = lowLines.length ? await committedStock(outletId, lowLines.map((r) => r.variantId)) : new Map<string, number>();
  const riderOptions = riders.map((r) => ({ id: r.id, label: r.name ?? r.email ?? r.phone ?? "Delivery person" }));
  const riderName = (id: string | null) => riderOptions.find((r) => r.id === id)?.label ?? null;
  const cashTotal = cash.reduce((n, c) => n + Number(c._sum.amount ?? 0), 0);
  const productCount = (status: string) => products.find((p) => p.status === status)?._count._all ?? 0;
  const paused = outlet.pausedUntil && outlet.pausedUntil > new Date();
  const allClear = nOffers + nToPack + cash.length + lowIds.length + stale + rejected.length === 0;

  return (
    <>
      <PageHeader
        title="Today"
        description={allClear ? "All caught up. New orders show up here the moment they come in." : "What needs you at the nursery, in order."}
        actions={
          <>
            {outletCan(access, "outlet_stock", "update") && !access.viewer && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`${base}/sales`}>
                  <ShoppingBag data-icon="inline-start" />
                  Record a counter sale
                </Link>
              </Button>
            )}
            {access.outlet.status === "ACTIVE" && canDelivery && (
              <TakingOrdersSwitch slug={slug} pausedUntil={paused ? outlet.pausedUntil : null} reason={outlet.pauseReason} />
            )}
          </>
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

      <section aria-label="Needs you" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="New orders to accept" value={nOffers} href={`${base}/orders?view=new`} tone={nOffers ? "warning" : "default"} />
        <StatTile label="To pack and send" value={nToPack} href={`${base}/orders?view=pack`} />
        <StatTile label="Running low" value={lowIds.length} href={`${base}/stock?level=low`} tone={lowIds.length ? "warning" : "default"} />
        <StatTile label="Not counted in 3 days" value={stale} href={`${base}/stock?level=stale`} tone={stale ? "warning" : "default"} />
      </section>

      {canSeeOrders && nOffers > 0 && (
        <Panel
          title={`New orders (${nOffers})`}
          description={outlet.autoAccept ? "Auto-accept is on, but these were missing stock when they came in." : "Answer each before its deadline, or it goes to another nursery."}
          actions={nOffers > SHOW ? <SeeAll href={`${base}/orders?view=new`} n={nOffers} /> : undefined}
          bodyClassName="p-0"
        >
          <OutletOrdersTable deliveries={offers} slug={slug} riders={riderOptions} canAccept={canAccept} canUpdate={canUpdate} />
        </Panel>
      )}

      {canSeeOrders && nToPack > 0 && (
        <Panel
          title={`To pack and send (${nToPack})`}
          description="Pick who takes each one, then move it to the next step."
          actions={nToPack > SHOW ? <SeeAll href={`${base}/orders?view=pack`} n={nToPack} /> : undefined}
          bodyClassName="p-0"
        >
          <OutletOrdersTable deliveries={toPack} slug={slug} riders={riderOptions} canAccept={canAccept} canUpdate={canUpdate} />
        </Panel>
      )}

      {cash.length > 0 && (
        <Panel title={`Cash to confirm · ₹${cashTotal.toLocaleString("en-IN")}`} description="Collected at the door, not handed in yet. Confirm once you've counted it." bodyClassName="p-0">
          <ul className="divide-y">
            {cash.map((c) => (
              <li key={c.riderId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-sm">
                <span>
                  <span className="font-medium">{riderName(c.riderId) ?? "Former delivery person"}</span> · ₹
                  {Number(c._sum.amount ?? 0).toLocaleString("en-IN")} from {c._count} drop{c._count === 1 ? "" : "s"}
                </span>
                {canAccept && <ConfirmCashButton slug={slug} riderId={c.riderId} name={riderName(c.riderId) ?? "Former delivery person"} amount={Number(c._sum.amount ?? 0)} />}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {lowLines.length > 0 && (
        <Panel
          title={`Running low (${lowIds.length})`}
          description="Restocked? Type the new count and save."
          actions={lowIds.length > lowLines.length ? <SeeAll href={`${base}/stock?level=low`} n={lowIds.length} /> : undefined}
          bodyClassName="p-0"
        >
          <StockTable
            searchable={false}
            slug={slug}
            canSetCod={canDelivery}
            outletCod={outlet.codEnabled}
            lines={lowLines.map((r) => ({
              variantId: r.variantId,
              label: `${r.variant.product.name} — ${r.variant.name}`,
              available: r.available,
              reserved: r.reserved,
              committed: committed.get(r.variantId) ?? 0,
              stale: !r.confirmedAt || r.confirmedAt < staleBefore,
              low: true,
              listingStatus: r.listingStatus,
              codEnabled: r.codEnabled,
            }))}
          />
        </Panel>
      )}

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

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {delivered && (
          <Panel title="Orders delivered, last 30 days">
            <DailyBars label="Orders delivered" points={perDay(delivered.map((d) => ({ at: d.deliveredAt })), 30)} />
          </Panel>
        )}
        <Panel title="At a glance" bodyClassName="p-0">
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
      </div>
    </>
  );
}

function SeeAll({ href, n }: { href: string; n: number }) {
  return (
    <Button variant="ghost" size="sm" asChild>
      <Link href={href}>
        See all {n}
        <ArrowRight data-icon="inline-end" />
      </Link>
    </Button>
  );
}

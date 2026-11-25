export const dynamic = "force-dynamic";

import Link from "next/link";
import { ChevronRight, Clock } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { qualityScore } from "@/lib/quality";
import { QUALITY_MIN_DELIVERIES, QUALITY_WINDOW_DAYS } from "@/lib/constants";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { daysAgo, staleStockCutoff } from "@/lib/outlet-products";
import { Notice, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { DailyBars, perDay } from "@/components/shared/charts";

export default async function OutletDashboard(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  const outletId = access.outlet.id;
  const staleBefore = staleStockCutoff();
  const base = `/outlet/${slug}`;

  const canSeeOrders = outletCan(access, "outlet_order", "read");
  const [offers, products, listings, stockLines, stale, low, requests, areas, rejected, quality, delivered] = await Promise.all([
    prisma.delivery.count({ where: { outletId, status: "OFFERED" } }),
    prisma.product.groupBy({
      by: ["status"],
      where: { ownerOutletId: outletId, kind: "OUTLET" },
      _count: { _all: true },
    }),
    prisma.inventory.groupBy({
      by: ["listingStatus"],
      where: { outletId, variant: { product: { kind: "PLATFORM" } } },
      _count: { _all: true },
    }),
    prisma.inventory.count({ where: { outletId } }),
    prisma.inventory.count({
      where: { outletId, OR: [{ confirmedAt: null }, { confirmedAt: { lt: staleBefore } }] },
    }),
    prisma.$queryRaw<[{ count: bigint }]>`
      SELECT COUNT(*) AS count FROM "Inventory"
      WHERE "outletId" = ${outletId} AND available <= "lowStockThreshold"
    `.then((r) => Number(r[0]?.count ?? 0)),
    prisma.changeRequest.count({ where: { outletId, status: "PENDING" } }),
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
  ]);

  const count = (rows: { _count: { _all: number } }[], key: string, field: "status" | "listingStatus") =>
    (rows as Array<Record<string, unknown> & { _count: { _all: number } }>).find((r) => r[field] === key)?._count._all ?? 0;

  const needs = [
    { label: "Orders to accept", value: offers, href: `${base}/orders` },
    { label: "Low stock", value: low, href: `${base}/stock` },
    { label: "Not counted in 3 days", value: stale, href: `${base}/stock` },
    { label: "Delivery requests", value: requests, href: `${base}/delivery` },
  ];
  const catalogue = [
    { label: "Products live", value: count(products, "PUBLISHED", "status"), href: `${base}/products` },
    { label: "Products in review", value: count(products, "PENDING_REVIEW", "status"), href: `${base}/products` },
    { label: "Platform listings approved", value: count(listings, "APPROVED", "listingStatus"), href: `${base}/listings` },
    { label: "Platform listings in review", value: count(listings, "PENDING", "listingStatus"), href: `${base}/listings` },
    { label: "Stock lines", value: stockLines, href: `${base}/stock` },
  ];

  return (
    <>
      <PageHeader title="Today" description="What needs you at the nursery." />

      {access.outlet.status === "APPLIED" && (
        <Notice tone="info" icon={Clock} title="Your application is with us.">
          We&apos;ll call to arrange a visit. Meanwhile you can add your own products, choose platform products to
          stock and ask for your delivery area — none of it reaches customers until you&apos;re approved.
        </Notice>
      )}
      {access.outlet.status === "SUSPENDED" && (
        <Notice tone="danger" title="Your store is paused.">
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
        {needs.map((n) => (
          <StatTile key={n.label} {...n} tone={n.value > 0 ? "warning" : "default"} />
        ))}
      </section>

      {delivered && (
        <Panel title="Orders delivered, last 30 days">
          <DailyBars label="Orders delivered" points={perDay(delivered.map((d) => ({ at: d.deliveredAt })), 30)} />
        </Panel>
      )}

      {rejected.length > 0 && (
        <Panel title="Sent back by the catalogue team" description="Fix these and send them for review again." bodyClassName="p-0">
          <ul className="divide-y text-sm">
            {rejected.map((p) => (
              <li key={p.id}>
                <Link
                  href={`${base}/products/${p.id}`}
                  className="flex min-h-11 items-center justify-between gap-3 px-5 py-3 hover:bg-pn-cream"
                >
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

      <Panel title="Your catalogue" bodyClassName="p-0">
        <ul className="divide-y text-sm">
          {catalogue.map((c) => (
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
            <span className="mr-6 text-right font-semibold">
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

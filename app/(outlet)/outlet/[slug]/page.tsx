export const dynamic = "force-dynamic";

import Link from "next/link";
import { AlertTriangle, Clock } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireOutletPage } from "@/lib/outlet-guard";
import { staleStockCutoff } from "@/lib/outlet-products";
import { PageHeader, Panel } from "@/components/admin/page-header";

function Stat({ label, value, href, warn }: { label: string; value: number; href?: string; warn?: boolean }) {
  const body = (
    <div className="pn-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 flex items-center gap-1.5 text-2xl font-semibold tabular-nums">
        {warn && value > 0 && <AlertTriangle className="size-5 text-pn-warning" aria-hidden />}
        {value}
      </p>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export default async function OutletDashboard(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  const outletId = access.outlet.id;
  const staleBefore = staleStockCutoff();
  const base = `/outlet/${slug}`;

  const [offers, products, listings, stockLines, stale, low, requests, areas, rejected] = await Promise.all([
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
  ]);

  const count = (rows: { _count: { _all: number } }[], key: string, field: "status" | "listingStatus") =>
    (rows as Array<Record<string, unknown> & { _count: { _all: number } }>).find((r) => r[field] === key)?._count._all ?? 0;

  return (
    <>
      <PageHeader title="Today" description="What needs you at the nursery." />

      {access.outlet.status === "APPLIED" && (
        <div className="pn-card flex gap-3 p-5">
          <Clock className="mt-0.5 size-5 shrink-0 text-pn-green-700" aria-hidden />
          <div className="text-sm">
            <p className="font-medium">Your application is with us.</p>
            <p className="text-muted-foreground">
              We&apos;ll call to arrange a visit. Meanwhile you can add your own
              products, choose platform products to stock and ask for your
              delivery area — none of it reaches customers until you&apos;re approved.
            </p>
          </div>
        </div>
      )}
      {access.outlet.status === "ACTIVE" && areas === 0 && (
        <div className="pn-card flex gap-3 p-5 text-sm">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-pn-warning" aria-hidden />
          <p>
            No customer can see you yet: you have no delivery area.{" "}
            <Link className="font-medium underline" href={`${base}/delivery`}>
              Ask for one
            </Link>
            .
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Orders to accept" value={offers} href={`${base}/orders`} warn />
        <Stat label="Products live" value={count(products, "PUBLISHED", "status")} href={`${base}/products`} />
        <Stat label="Products in review" value={count(products, "PENDING_REVIEW", "status")} href={`${base}/products`} />
        <Stat label="Listings approved" value={count(listings, "APPROVED", "listingStatus")} href={`${base}/listings`} />
        <Stat label="Listings in review" value={count(listings, "PENDING", "listingStatus")} href={`${base}/listings`} />
        <Stat label="Stock lines" value={stockLines} href={`${base}/stock`} />
        <Stat label="Not counted in 3 days" value={stale} href={`${base}/stock`} warn />
        <Stat label="Low stock" value={low} href={`${base}/stock`} warn />
        <Stat label="Requests waiting" value={requests} href={`${base}/delivery`} />
      </div>

      {rejected.length > 0 && (
        <Panel title="Sent back by the catalogue team">
          <ul className="space-y-2 text-sm">
            {rejected.map((p) => (
              <li key={p.id}>
                <Link href={`${base}/products/${p.id}`} className="font-medium underline">
                  {p.name}
                </Link>
                {p.reviewNote && <span className="text-muted-foreground"> — {p.reviewNote}</span>}
              </li>
            ))}
          </ul>
        </Panel>
      )}

    </>
  );
}

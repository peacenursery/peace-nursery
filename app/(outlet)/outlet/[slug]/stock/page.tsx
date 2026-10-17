export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { staleStockCutoff } from "@/lib/outlet-products";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StockTable } from "@/components/outlet/stock-table";

export default async function OutletStockPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_stock", "update")) notFound();

  const rows = await prisma.inventory.findMany({
    where: { outletId: access.outlet.id },
    include: { variant: { select: { name: true, product: { select: { name: true } } } } },
    orderBy: [{ variant: { product: { name: "asc" } } }, { variant: { sortOrder: "asc" } }],
  });
  const staleBefore = staleStockCutoff().getTime();

  return (
    <>
      <PageHeader
        title="Stock"
        description="Count what's on the shelf. Lines nobody has counted for three days are flagged."
      />
      <Panel bodyClassName="p-4">
        {rows.length === 0 ? (
          <EmptyRow message="Nothing to count yet" hint="Add your own products or list catalogue ones first." />
        ) : (
          <StockTable
            slug={slug}
            lines={rows.map((r) => ({
              variantId: r.variantId,
              label: `${r.variant.product.name} — ${r.variant.name}`,
              available: r.available,
              reserved: r.reserved,
              stale: !r.confirmedAt || r.confirmedAt.getTime() < staleBefore,
              low: r.available <= r.lowStockThreshold,
              listingStatus: r.listingStatus,
            }))}
          />
        )}
      </Panel>
    </>
  );
}

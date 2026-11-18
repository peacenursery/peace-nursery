export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { staleStockCutoff } from "@/lib/outlet-products";
import { EmptyRow, Notice, PageHeader, Panel } from "@/components/admin/page-header";
import { ConfirmAllStockButton, StockTable } from "@/components/outlet/stock-table";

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
  const outlet = await prisma.outlet.findUniqueOrThrow({ where: { id: access.outlet.id }, select: { codEnabled: true } });
  const canSetCod = outletCan(access, "outlet_delivery", "update");

  return (
    <>
      <PageHeader
        title="Stock"
        description="Count what's on the shelf. Lines nobody has counted for three days are flagged. Choose which products you take cash on delivery for: one switched off means an order with it must be paid online."
        actions={rows.length > 0 && <ConfirmAllStockButton slug={slug} />}
      />
      {!outlet.codEnabled && (
        <Notice>Cash on delivery is off for your whole shop (Delivery settings), so nothing here takes cash right now.</Notice>
      )}
      <Panel bodyClassName="p-0">
        {rows.length === 0 ? (
          <EmptyRow message="Nothing to count yet" hint="Add your own products or list catalogue ones first." />
        ) : (
          <StockTable
            slug={slug}
            canSetCod={canSetCod}
            outletCod={outlet.codEnabled}
            lines={rows.map((r) => ({
              variantId: r.variantId,
              label: `${r.variant.product.name} — ${r.variant.name}`,
              available: r.available,
              reserved: r.reserved,
              stale: !r.confirmedAt || r.confirmedAt.getTime() < staleBefore,
              low: r.available <= r.lowStockThreshold,
              listingStatus: r.listingStatus,
              codEnabled: r.codEnabled,
            }))}
          />
        )}
      </Panel>
    </>
  );
}

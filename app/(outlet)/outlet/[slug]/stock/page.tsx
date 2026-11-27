export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { committedStock } from "@/lib/stock-ledger";
import { outletCan, requireOutletPage } from "@/lib/outlet-guard";
import { staleStockCutoff } from "@/lib/outlet-products";
import { EmptyRow, Notice, PageHeader, Panel } from "@/components/admin/page-header";
import { ConfirmAllStockButton, StockTable } from "@/components/outlet/stock-table";
import { StockImport } from "@/components/outlet/stock-import";
import { StockHealthPanels } from "@/components/shared/management-insights";
import { AdminPagination, FilterTabs } from "@/components/admin/admin-pagination";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { Download, History, ShoppingBag } from "lucide-react";
import type { Prisma } from "@/generated/prisma/client";
import { pageSlice, safeQueryString } from "@/lib/validation";
import { readSort, SortableHead } from "@/components/admin/sortable-head";

export default async function OutletStockPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await props.params;
  const search = (await props.searchParams) ?? {};
  const access = await requireOutletPage(slug);
  if (!outletCan(access, "outlet_stock", "update")) notFound();

  const at = pageSlice(search.page, 50);
  const staleCut = staleStockCutoff();
  // ?level=low|stale|out narrows to what needs doing; low is "at or under
  // the line", a column comparison Prisma can't express, so it's ids first.
  const level = ["low", "stale", "out"].includes(String(search.level)) ? String(search.level) : "";
  const lowIds =
    level === "low"
      ? (
          await prisma.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM "Inventory" WHERE "outletId" = ${access.outlet.id} AND available <= "lowStockThreshold"`
        ).map((r) => r.id)
      : [];
  const q = safeQueryString(typeof search.search === "string" ? search.search : undefined);
  const sort = readSort(search, ["name", "free", "held"] as const, ["name", "asc"]);
  const pathname = `/outlet/${slug}/stock`;
  const orderBy: Prisma.InventoryOrderByWithRelationInput[] =
    sort.key === "free"
      ? [{ available: sort.dir }]
      : sort.key === "held"
        ? [{ reserved: sort.dir }]
        : [{ variant: { product: { name: sort.dir } } }, { variant: { sortOrder: "asc" } }];
  const where: Prisma.InventoryWhereInput = {
    outletId: access.outlet.id,
    ...(q
      ? {
          OR: [
            { variant: { sku: { contains: q, mode: "insensitive" } } },
            { variant: { name: { contains: q, mode: "insensitive" } } },
            { variant: { product: { name: { contains: q, mode: "insensitive" } } } },
          ],
        }
      : {}),
    ...(level === "low" ? { id: { in: lowIds } } : {}),
    ...(level === "stale" ? { OR: [{ confirmedAt: null }, { confirmedAt: { lt: staleCut } }] } : {}),
    ...(level === "out" ? { available: { lte: 0 } } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.inventory.findMany({
      where,
      include: { variant: { select: { name: true, product: { select: { name: true } } } } },
      orderBy: [...orderBy, { id: "asc" }],
      skip: at.skip,
      take: at.take,
    }),
    prisma.inventory.count({ where }),
  ]);
  // Paid for, still here: captured but not out the door yet.
  const committed = await committedStock(access.outlet.id, rows.map((r) => r.variantId));
  const staleBefore = staleCut.getTime();
  const outlet = await prisma.outlet.findUniqueOrThrow({ where: { id: access.outlet.id }, select: { codEnabled: true } });
  const canSetCod = outletCan(access, "outlet_delivery", "update");

  return (
    <>
      <PageHeader
        title="Stock"
        description="Count everything on the shelf, including plants packed or waiting for paid orders: we keep those aside and sell the rest. Lines nobody has counted for three days are flagged. Choose which products you take cash on delivery for: one switched off means an order with it must be paid online."
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/outlet/${slug}/stock/history`}>
                <History data-icon="inline-start" />
                Stock history
              </Link>
            </Button>
            {!access.viewer && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/outlet/${slug}/sales`}>
                  <ShoppingBag data-icon="inline-start" />
                  Record a counter sale
                </Link>
              </Button>
            )}
            {total > 0 && <ConfirmAllStockButton slug={slug} />}
          </>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterTabs
          param="level"
          label="Stock views"
          options={[
            { value: "low", label: "Running low" },
            { value: "stale", label: "Not counted in 3 days" },
            { value: "out", label: "Out of stock" },
          ]}
          active={level}
          pathname={`/outlet/${slug}/stock`}
          searchParams={search}
        />
        <Button variant="outline" size="sm" asChild>
          <a href={`/api/outlet/${slug}/stock.csv`} download>
            <Download data-icon="inline-start" />
            Download CSV
          </a>
        </Button>
      </div>
      {!outlet.codEnabled && (
        <Notice>Cash on delivery is off for your whole shop (Delivery settings), so nothing here takes cash right now.</Notice>
      )}
      <Panel bodyClassName="p-0">
        {rows.length === 0 && !q ? (
          <EmptyRow
            message={level ? "Nothing here" : "Nothing to count yet"}
            hint={level ? "All clear for this view." : "Add your own products or list catalogue ones first."}
          />
        ) : (
          <StockTable
            key={`${at.page}-${sort.key}-${sort.dir}-${q ?? ""}`}
            slug={slug}
            heads={{
              item: <SortableHead label="Item" sortKey="name" current={sort} pathname={pathname} searchParams={search} className="pl-5" />,
              held: <SortableHead label="Held for orders" sortKey="held" current={sort} pathname={pathname} searchParams={search} align="right" className="hidden md:table-cell" />,
              free: <SortableHead label="Free to sell" sortKey="free" current={sort} pathname={pathname} searchParams={search} align="right" className="hidden md:table-cell" />,
            }}
            canSetCod={canSetCod}
            outletCod={outlet.codEnabled}
            lines={rows.map((r) => ({
              variantId: r.variantId,
              label: `${r.variant.product.name} — ${r.variant.name}`,
              available: r.available,
              reserved: r.reserved,
              committed: committed.get(r.variantId) ?? 0,
              stale: !r.confirmedAt || r.confirmedAt.getTime() < staleBefore,
              low: r.available <= r.lowStockThreshold,
              listingStatus: r.listingStatus,
              codEnabled: r.codEnabled,
            }))}
          />
        )}
        <AdminPagination
          page={at.page}
          totalPages={at.pages(total)}
          total={total}
          pathname={`/outlet/${slug}/stock`}
          searchParams={search}
          noun={["line", "lines"]}
        />
      </Panel>
      {!level && <StockHealthPanels outletId={access.outlet.id} />}
      <Panel title="Update from a spreadsheet" bodyClassName="p-0">
        <StockImport slug={slug} />
      </Panel>
    </>
  );
}

export const dynamic = "force-dynamic";

import { getInventory, getOutlets } from "@/lib/actions/inventory";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdjustStockDialog } from "@/components/admin/adjust-stock-dialog";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { FilterTabs } from "@/components/admin/admin-pagination";

export default async function StockPage(props: PageProps<"/admin/stock">) {
  const searchParams = (await props.searchParams) ?? {};
  const outletId = (searchParams?.outlet as string) ?? undefined;

  const [inventory, outlets] = await Promise.all([
    getInventory(outletId),
    getOutlets(),
  ]);

  const lowCount = inventory.filter(
    (row) => row.available <= row.lowStockThreshold
  ).length;

  return (
    <>
      <PageHeader
        title="Stock"
        description={
          lowCount > 0
            ? `${lowCount} ${lowCount === 1 ? "line is" : "lines are"} at or under the low-stock threshold.`
            : "Nothing is under its low-stock threshold."
        }
      />

      <Panel bodyClassName="p-0">
        <div className="border-b border-border px-5 py-4">
          <FilterTabs
            param="outlet"
            label="Filter by outlet"
            options={outlets.map((outlet) => ({
              value: outlet.id,
              label: outlet.name,
            }))}
            active={outletId}
            pathname="/admin/stock"
            searchParams={searchParams}
          />
        </div>

        {inventory.length === 0 ? (
          <EmptyRow
            message="No stock lines"
            hint={
              outletId
                ? "This outlet holds nothing yet. Clear the filter to see the rest."
                : "An outlet gets a stock line for each variant it holds."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="hidden md:table-cell">SKU</TableHead>
                  <TableHead className="hidden md:table-cell">Outlet</TableHead>
                  <TableHead className="text-right">Available</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Reserved</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Damaged</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[1%]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {inventory.map((row) => {
                  const low = row.available <= row.lowStockThreshold;
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">
                        {row.variant.product.name}
                        <span className="block text-xs text-muted-foreground">
                          {row.variant.name}
                        </span>
                      </TableCell>
                      <TableCell className="hidden font-mono text-xs md:table-cell">
                        {row.variant.sku}
                      </TableCell>
                      <TableCell className="hidden text-sm md:table-cell">
                        {row.outlet.name}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row.available}
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums md:table-cell">
                        {row.reserved}
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums md:table-cell">
                        {row.damaged}
                      </TableCell>
                      <TableCell>
                        {low ? (
                          <StatusPill
                            status="LOW_STOCK"
                            tone="warning"
                            label={`Low · ${row.lowStockThreshold} or fewer`}
                          />
                        ) : (
                          <StatusPill
                            status="IN_STOCK"
                            tone="success"
                            label="In stock"
                          />
                        )}
                      </TableCell>
                      <TableCell>
                        <AdjustStockDialog
                          variantId={row.variantId}
                          outletId={row.outletId}
                          available={row.available}
                          label={`${row.variant.product.name} — ${row.variant.name}`}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>
    </>
  );
}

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
import { StatusPill } from "@/components/admin/status-pill";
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
        <div className="border-b border-border p-4">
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
            message="No stock records"
            hint="An outlet gets a stock line for each variant it holds."
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead>Outlet</TableHead>
                  <TableHead className="text-right">Available</TableHead>
                  <TableHead className="text-right">Reserved</TableHead>
                  <TableHead className="text-right">Damaged</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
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
                      <TableCell className="font-mono text-xs">
                        {row.variant.sku}
                      </TableCell>
                      <TableCell className="text-sm">
                        {row.outlet.name}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row.available}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row.reserved}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row.damaged}
                      </TableCell>
                      <TableCell>
                        {low ? (
                          <StatusPill
                            status="LOW_STOCK"
                            tone="warning"
                            label={`Low · under ${row.lowStockThreshold}`}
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

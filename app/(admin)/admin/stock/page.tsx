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
import { EmptyRow, PageHeader, Panel, StatTile } from "@/components/admin/page-header";
import { SearchInput } from "@/components/admin/search-input";
import { StatusPill } from "@/components/shared/status-pill";
import { FilterTabs } from "@/components/admin/admin-pagination";

export default async function StockPage(props: PageProps<"/admin/stock">) {
  const searchParams = (await props.searchParams) ?? {};
  const outletId = (searchParams?.outlet as string) ?? undefined;
  const level = searchParams?.level === "low" || searchParams?.level === "out" ? searchParams.level : undefined;
  const search = typeof searchParams?.search === "string" ? searchParams.search.trim().toLowerCase() : "";

  const [inventory, outlets] = await Promise.all([
    getInventory(outletId),
    getOutlets(),
  ]);

  const isLow = (row: (typeof inventory)[number]) => row.available <= row.lowStockThreshold;
  const lowCount = inventory.filter(isLow).length;
  const outCount = inventory.filter((row) => row.available <= 0).length;
  const units = inventory.reduce((n, row) => n + row.available, 0);

  // ponytail: filtered in memory; getInventory already returns every line. Move to the query if it grows past a few thousand.
  const rows = inventory
    .filter((row) => (level === "out" ? row.available <= 0 : level === "low" ? isLow(row) : true))
    .filter(
      (row) =>
        !search ||
        `${row.variant.product.name} ${row.variant.name} ${row.variant.sku}`.toLowerCase().includes(search)
    )
    // What needs restocking first.
    .sort((a, b) => Number(isLow(b)) - Number(isLow(a)));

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

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Stock lines" value={inventory.length} hint={outletId ? "At this outlet" : "Across all outlets"} />
        <StatTile label="Units available" value={units.toLocaleString("en-IN")} />
        <StatTile label="Running low" value={lowCount} tone={lowCount ? "warning" : "default"} hint="At or under the threshold" />
        <StatTile label="Out of stock" value={outCount} tone={outCount ? "warning" : "default"} hint="Can't be sold here" />
      </div>

      <Panel bodyClassName="p-0">
        <div className="space-y-3 border-b border-border px-5 py-4">
          <SearchInput placeholder="Product or SKU…" label="Search stock" />
          <div className="flex items-baseline gap-3">
            <span className="w-12 shrink-0 text-xs text-muted-foreground">Level</span>
            <FilterTabs
              param="level"
              label="Filter by stock level"
              options={[
                { value: "low", label: "Running low", count: lowCount },
                { value: "out", label: "Out of stock", count: outCount },
              ]}
              active={level}
              pathname="/admin/stock"
              searchParams={searchParams}
            />
          </div>
          <div className="flex items-baseline gap-3">
            <span className="w-12 shrink-0 text-xs text-muted-foreground">Outlet</span>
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
        </div>

        {rows.length === 0 ? (
          <EmptyRow
            message={level || search ? "Nothing matches that" : "No stock lines"}
            hint={
              level || search
                ? "Clear the search or the level filter to see every line."
                : outletId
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
                {rows.map((row) => {
                  const low = isLow(row);
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">
                        {row.variant.product.name}
                        <span className="block text-xs text-muted-foreground">
                          {row.variant.name}
                          <span className="md:hidden"> · {row.outlet.name}</span>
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
                            label={row.available <= 0 ? "Out of stock" : `Low · ${row.lowStockThreshold} or fewer`}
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

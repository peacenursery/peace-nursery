export const dynamic = "force-dynamic";

import { getMarkets } from "@/lib/actions/markets";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/shared/status-pill";
import { MarketDialog } from "@/components/admin/market-dialog";

export default async function MarketsPage() {
  await requirePermissionOrRedirect("price", "read");
  const markets = await getMarkets();

  return (
    <>
      <PageHeader
        title="Markets"
        description="Cities with their own platform-product prices. Set a city's prices on each product's page."
        actions={<MarketDialog />}
      />
      <Panel bodyClassName="p-0">
        {markets.length === 0 ? (
          <EmptyRow message="No markets yet" hint="Every pincode pays the national price." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Market</TableHead>
                  <TableHead className="hidden md:table-cell">Pincodes</TableHead>
                  <TableHead className="text-right">Price changes</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[1%]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {markets.map((market) => (
                  <TableRow key={market.id}>
                    <TableCell className="font-medium">{market.name}</TableCell>
                    <TableCell className="hidden max-w-md truncate text-sm text-muted-foreground md:table-cell">
                      {market.pincodes.join(", ")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{market._count.prices}</TableCell>
                    <TableCell>
                      <StatusPill status={market.isActive ? "ACTIVE" : "PAUSED"} />
                      {market.codEnabled && <span className="ml-2 text-xs text-muted-foreground">COD</span>}
                    </TableCell>
                    <TableCell>
                      <MarketDialog market={market} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>
    </>
  );
}

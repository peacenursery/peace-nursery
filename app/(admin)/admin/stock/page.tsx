export const dynamic = "force-dynamic";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { getInventory, getFulfilmentLocations } from "@/lib/actions/inventory";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdjustStockDialog } from "@/components/admin/adjust-stock-dialog";
import { PageHeader } from "@/components/admin/page-header";

export default async function StockPage(props: PageProps<"/admin/stock">) {
  const searchParams = await props.searchParams;
  const locationId = (searchParams?.location as string) ?? undefined;

  const [inventory, locations] = await Promise.all([
    getInventory(locationId),
    getFulfilmentLocations(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Stock" />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap gap-2">
            <Button variant={locationId ? "outline" : "default"} size="sm" asChild>
              <Link href="/admin/stock">All locations</Link>
            </Button>
            {locations.map((loc) => (
              <Button
                key={loc.id}
                variant={locationId === loc.id ? "default" : "outline"}
                size="sm"
                asChild
              >
                <Link href={`/admin/stock?location=${loc.id}`}>{loc.name}</Link>
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent>
          {inventory.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No inventory records
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead>Location</TableHead>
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
                        {row.fulfilmentLocation.name}
                      </TableCell>
                      <TableCell className="text-right">{row.available}</TableCell>
                      <TableCell className="text-right">{row.reserved}</TableCell>
                      <TableCell className="text-right">{row.damaged}</TableCell>
                      <TableCell>
                        {low ? (
                          <Badge variant="secondary" className="gap-1">
                            <AlertTriangle className="size-3" aria-hidden />
                            Low stock
                          </Badge>
                        ) : (
                          <span className="text-sm text-muted-foreground">OK</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <AdjustStockDialog
                          variantId={row.variantId}
                          fulfilmentLocationId={row.fulfilmentLocationId}
                          available={row.available}
                          label={`${row.variant.product.name} — ${row.variant.name}`}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

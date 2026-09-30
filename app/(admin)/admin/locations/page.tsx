export const dynamic = "force-dynamic";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getFulfilmentLocations, getServiceZones } from "@/lib/actions/inventory";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RegenerateCoverageButton } from "@/components/admin/regenerate-coverage-button";
import { ZoneDeliveryForm } from "@/components/admin/zone-delivery-form";
import { AddServiceZoneDialog } from "@/components/admin/add-service-zone-dialog";

import { QUICK_ETA_DEFAULT_MINUTES, QUICK_COMMERCE_ENABLED, formatQuickEta } from "@/lib/constants";
import { PageHeader } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";

/** NURSERY / STORE / WAREHOUSE / DARK_STORE, in words. */
const LOCATION_TYPE_LABELS: Record<string, string> = {
  NURSERY: "Nursery",
  STORE: "Store",
  WAREHOUSE: "Warehouse",
  DARK_STORE: "Dark store",
};

export default async function LocationsPage() {
  const [locations, zones] = await Promise.all([
    getFulfilmentLocations(),
    getServiceZones(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Locations and zones" />

      <Tabs defaultValue="locations">
        <TabsList>
          <TabsTrigger value="locations">
            Fulfilment locations ({locations.length})
          </TabsTrigger>
          <TabsTrigger value="zones">Service zones ({zones.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="locations">
          <Card>
            <CardContent className="pt-6">
              {locations.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No fulfilment locations yet
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>City</TableHead>
                      <TableHead>Pincode</TableHead>
                      <TableHead>Coordinates</TableHead>
                      <TableHead>SKUs stocked</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {locations.map((loc) => (
                      <TableRow key={loc.id}>
                        <TableCell className="font-medium">{loc.name}</TableCell>
                        <TableCell>
                          <StatusPill
                            status={loc.type}
                            tone="neutral"
                            label={LOCATION_TYPE_LABELS[loc.type] ?? loc.type}
                          />
                        </TableCell>
                        <TableCell>{loc.city}</TableCell>
                        <TableCell>{loc.pincode}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {loc.latitude != null && loc.longitude != null
                            ? `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`
                            : "Not set"}
                        </TableCell>
                        <TableCell>{loc._count.inventory}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="zones">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <CardTitle className="text-base font-medium">
                Coverage is generated from each zone&apos;s centre point and radius,
                so it is approximate. Regenerate after changing either.
              </CardTitle>
              <AddServiceZoneDialog
                locations={locations.map((loc) => ({
                  id: loc.id,
                  name: loc.name,
                }))}
              />
            </CardHeader>
            <CardContent>
              {zones.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No service zones yet
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Zone</TableHead>
                      <TableHead>City</TableHead>
                      <TableHead>Pincodes</TableHead>
                      {QUICK_COMMERCE_ENABLED && <TableHead>Quick</TableHead>}
                      <TableHead>Fee</TableHead>
                      <TableHead>Free above</TableHead>
                      <TableHead>Fulfilment</TableHead>
                      {QUICK_COMMERCE_ENABLED && (
                        <TableHead>Quick promise</TableHead>
                      )}
                      <TableHead>Coverage</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {zones.map((zone) => (
                      <TableRow key={zone.id}>
                        <TableCell className="font-medium">{zone.name}</TableCell>
                        <TableCell>{zone.city}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {zone.pincodes.join(", ") || "—"}
                        </TableCell>
                        {QUICK_COMMERCE_ENABLED && (
                          <TableCell>
                            <StatusPill
                              status={zone.quickEnabled ? "ACTIVE" : "PAUSED"}
                              tone={zone.quickEnabled ? "success" : "neutral"}
                              label={zone.quickEnabled ? "Quick live" : "Quick off"}
                            />
                          </TableCell>
                        )}
                        <TableCell>
                          {zone.deliveryFee != null ? `₹${Number(zone.deliveryFee)}` : "—"}
                        </TableCell>
                        <TableCell>
                          {zone.freeDeliveryAbove != null
                            ? `₹${Number(zone.freeDeliveryAbove)}`
                            : "—"}
                        </TableCell>
                        <TableCell className="text-sm">
                          {zone.fulfilmentLocation?.name ?? "Not linked"}
                        </TableCell>
                        {QUICK_COMMERCE_ENABLED && (
                          <TableCell className="text-sm">
                            {formatQuickEta(
                              zone.quickEtaMinutes ?? QUICK_ETA_DEFAULT_MINUTES
                            )}
                            {zone.quickEtaMinutes == null && (
                              <span className="block text-xs text-muted-foreground">
                                default
                              </span>
                            )}
                          </TableCell>
                        )}
                        <TableCell className="text-sm text-muted-foreground">
                          {zone.h3Cells.length > 0
                            ? `${zone.h3Cells.length} cells`
                            : "Not generated"}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-2">
                            <Button variant="outline" size="sm" asChild>
                              <Link href={`/admin/locations/${zone.id}`}>
                                Edit coverage
                              </Link>
                            </Button>
                            <ZoneDeliveryForm
                              zoneId={zone.id}
                              zoneName={zone.name}
                              quickEtaMinutes={zone.quickEtaMinutes}
                              standardEtaDaysMin={zone.standardEtaDaysMin}
                              standardEtaDaysMax={zone.standardEtaDaysMax}
                            />
                            <RegenerateCoverageButton zoneId={zone.id} />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

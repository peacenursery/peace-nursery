export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";
import { getFulfilmentLocations, getServiceZones } from "@/lib/actions/inventory";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
import { QUICK_COMMERCE_ENABLED } from "@/lib/constants";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/** NURSERY / STORE / WAREHOUSE / DARK_STORE, in words. */
const LOCATION_TYPE_LABELS: Record<string, string> = {
  NURSERY: "Nursery",
  STORE: "Store",
  WAREHOUSE: "Warehouse",
  DARK_STORE: "Dark store",
};

export default async function SettingsPage() {
  // This page lists every role and its permission counts alongside the
  // fulfilment locations and service zones. It never checked `settings`
  // permission of its own — the only gates were the layout's "is staff" check
  // and the `inventory:read` inside getFulfilmentLocations/getServiceZones. So
  // any role holding `inventory:read` could read the whole permission model:
  // ANALYST, for one, which is granted no `settings` access at all.
  await requirePermissionOrRedirect("settings", "read");

  const [roles, locations, zones] = await Promise.all([
    prisma.role.findMany({
      include: { _count: { select: { userRoles: true, rolePermissions: true } } },
      orderBy: { name: "asc" },
    }),
    getFulfilmentLocations(),
    getServiceZones(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" />

      <Tabs defaultValue="roles">
        <TabsList>
          <TabsTrigger value="roles">Roles</TabsTrigger>
          <TabsTrigger value="locations">Locations</TabsTrigger>
          <TabsTrigger value="zones">Service zones</TabsTrigger>
        </TabsList>

        <TabsContent value="roles" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Roles and permissions</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Role</TableHead>
                    <TableHead>Slug</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Users</TableHead>
                    <TableHead>Permissions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {roles.map((role) => (
                    <TableRow key={role.id}>
                      <TableCell className="font-medium">{role.name}</TableCell>
                      <TableCell className="font-mono text-xs">{role.slug}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {role.description ?? "—"}
                      </TableCell>
                      <TableCell>{role._count.userRoles}</TableCell>
                      <TableCell>{role._count.rolePermissions}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="locations" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Fulfilment locations</CardTitle>
            </CardHeader>
            <CardContent>
              {locations.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No locations configured
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>City</TableHead>
                      <TableHead>Pincode</TableHead>
                      <TableHead className="text-right">Stock lines</TableHead>
                      <TableHead>Status</TableHead>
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
                        <TableCell className="text-right tabular-nums">
                          {loc._count.inventory}
                        </TableCell>
                        <TableCell>
                          <StatusPill
                            status={loc.isActive ? "ACTIVE" : "ARCHIVED"}
                            label={loc.isActive ? "Active" : "Inactive"}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="zones" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Service zones</CardTitle>
            </CardHeader>
            <CardContent>
              {zones.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No service zones configured
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>City</TableHead>
                      <TableHead>Pincodes</TableHead>
                      <TableHead>Location</TableHead>
                      {QUICK_COMMERCE_ENABLED && <TableHead>Quick</TableHead>}
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {zones.map((zone) => (
                      <TableRow key={zone.id}>
                        <TableCell className="font-medium">{zone.name}</TableCell>
                        <TableCell>{zone.city}</TableCell>
                        <TableCell className="text-xs">
                          {zone.pincodes.join(", ")}
                        </TableCell>
                        <TableCell className="text-sm">
                          {zone.fulfilmentLocation?.name ?? "—"}
                        </TableCell>
                        {QUICK_COMMERCE_ENABLED && (
                          <TableCell>
                            {zone.quickEnabled ? (
                              <StatusPill
                                status="QUICK"
                                tone="info"
                                label="Quick live"
                              />
                            ) : (
                              <span className="text-muted-foreground">Off</span>
                            )}
                          </TableCell>
                        )}
                        <TableCell>
                          <StatusPill
                            status={zone.isActive ? "ACTIVE" : "ARCHIVED"}
                            label={zone.isActive ? "Active" : "Inactive"}
                          />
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

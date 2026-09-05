export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { getFulfilmentLocations, getServiceZones } from "@/lib/actions/inventory";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/admin/page-header";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function SettingsPage() {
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
          <TabsTrigger value="zones">Service Zones</TabsTrigger>
        </TabsList>

        <TabsContent value="roles" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Roles & Permissions</CardTitle>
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
              <CardTitle>Fulfilment Locations</CardTitle>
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
                      <TableHead>Inventory Items</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {locations.map((loc) => (
                      <TableRow key={loc.id}>
                        <TableCell className="font-medium">{loc.name}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{loc.type}</Badge>
                        </TableCell>
                        <TableCell>{loc.city}</TableCell>
                        <TableCell>{loc.pincode}</TableCell>
                        <TableCell>{loc._count.inventory}</TableCell>
                        <TableCell>
                          <Badge variant={loc.isActive ? "default" : "secondary"}>
                            {loc.isActive ? "Active" : "Inactive"}
                          </Badge>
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
              <CardTitle>Service Zones</CardTitle>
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
                      <TableHead>Quick</TableHead>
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
                        <TableCell>
                          {zone.quickEnabled ? (
                            <Badge variant="secondary">Quick</Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={zone.isActive ? "default" : "secondary"}>
                            {zone.isActive ? "Active" : "Inactive"}
                          </Badge>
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

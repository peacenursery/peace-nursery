export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePermissionOrRedirect } from "@/lib/auth-guard";
import { idSchema } from "@/lib/validation";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyRow, PageHeader, Panel } from "@/components/admin/page-header";
import { StatusPill } from "@/components/admin/status-pill";
import { OutletFormDialog } from "@/components/admin/outlet-form-dialog";
import { ServiceAreaDialog } from "@/components/admin/service-area-dialog";

/** Where the map opens when an outlet has no coordinates yet (Hazaribagh). */
const DEFAULT_CENTRE = { lat: 23.9925, lng: 85.3637 };

export default async function OutletPage(props: { params: Promise<{ id: string }> }) {
  await requirePermissionOrRedirect("outlet", "read");
  const { id } = await props.params;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) notFound();

  const outlet = await prisma.outlet.findUnique({
    where: { id: parsed.data },
    include: {
      serviceAreas: { orderBy: { createdAt: "asc" } },
      _count: { select: { inventory: true, products: true } },
    },
  });
  if (!outlet) notFound();

  const centre = {
    lat: outlet.latitude ?? DEFAULT_CENTRE.lat,
    lng: outlet.longitude ?? DEFAULT_CENTRE.lng,
  };
  const { serviceAreas, _count, createdAt, updatedAt, ...editable } = outlet;
  void createdAt;
  void updatedAt;

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/admin/outlets">
            <ChevronLeft data-icon="inline-start" />
            Outlets
          </Link>
        </Button>
      </div>

      <PageHeader
        title={outlet.name}
        description={`${outlet.type === "OWN" ? "Peace Nursery outlet" : "Partner nursery"} · ${outlet.addressLine1}, ${outlet.city} ${outlet.pincode} · ${_count.inventory} stock lines · ${_count.products} own products`}
        actions={
          <OutletFormDialog
            outlet={{
              ...editable,
              type: editable.type as "OWN" | "PARTNER",
              status: editable.status as "APPLIED" | "ACTIVE" | "SUSPENDED" | "REJECTED",
            }}
          />
        }
      />

      <div className="flex flex-wrap gap-2 text-sm">
        <StatusPill status={outlet.status} />
        {outlet.courierEnabled && (
          <StatusPill
            status="COURIER"
            tone="info"
            label={`Courier · ${outlet.courierEtaDaysMin}–${outlet.courierEtaDaysMax} days`}
          />
        )}
      </div>

      <Panel
        title="Delivery areas"
        description="Where this outlet delivers with its own riders. A pincode in any active area sees this outlet's products."
        actions={<ServiceAreaDialog outletId={outlet.id} outletCentre={centre} />}
        bodyClassName="p-0"
      >
        {serviceAreas.length === 0 ? (
          <EmptyRow
            message="No delivery areas"
            hint={
              outlet.courierEnabled
                ? "This outlet ships by courier only."
                : "Customers won't see this outlet until it has one."
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Area</TableHead>
                <TableHead>Pincodes</TableHead>
                <TableHead>Delivers in</TableHead>
                <TableHead>Coverage</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-[1%]" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {serviceAreas.map((area) => (
                <TableRow key={area.id}>
                  <TableCell className="font-medium">{area.name}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {area.pincodes.join(", ") || "—"}
                  </TableCell>
                  <TableCell>
                    {area.etaDaysMin === area.etaDaysMax
                      ? `${area.etaDaysMin} days`
                      : `${area.etaDaysMin}–${area.etaDaysMax} days`}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {area.h3Cells.length > 0
                      ? `${area.h3Cells.length} cells · ${area.mode === "MANUAL" ? "hand-drawn" : "radius"}`
                      : "Pincodes only"}
                  </TableCell>
                  <TableCell>
                    <StatusPill status={area.isActive ? "ACTIVE" : "PAUSED"} />
                  </TableCell>
                  <TableCell>
                    <ServiceAreaDialog outletId={outlet.id} outletCentre={centre} area={area} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}

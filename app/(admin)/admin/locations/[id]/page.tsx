export const dynamic = "force-dynamic";

import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-guard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ZoneMapEditorLoader } from "@/components/admin/zone-map-editor-loader";
import { formatQuickEta, QUICK_ETA_DEFAULT_MINUTES } from "@/lib/constants";

/** Falls back to Hazaribagh when a zone has no centre of its own to open on. */
const DEFAULT_CENTRE = { lat: 23.9925, lng: 85.3637 };

export default async function ZoneCoveragePage(
  props: PageProps<"/admin/locations/[id]">
) {
  await requireAdmin();
  const { id } = await props.params;

  const zone = await prisma.serviceZone.findUnique({
    where: { id },
    include: {
      fulfilmentLocation: {
        select: { name: true, latitude: true, longitude: true },
      },
      _count: { select: { quickProducts: true } },
    },
  });
  if (!zone) notFound();

  const centre = {
    lat: zone.centerLat ?? zone.fulfilmentLocation?.latitude ?? DEFAULT_CENTRE.lat,
    lng: zone.centerLng ?? zone.fulfilmentLocation?.longitude ?? DEFAULT_CENTRE.lng,
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/admin/locations">
            <ChevronLeft data-icon="inline-start" />
            Locations & Zones
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">{zone.name}</CardTitle>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{zone.city}</span>
            <Badge variant={zone.quickEnabled ? "default" : "secondary"}>
              {zone.quickEnabled ? "Quick enabled" : "Quick off"}
            </Badge>
            <Badge variant="secondary">
              {zone.coverageMode === "MANUAL" ? "Hand-drawn" : "Radius-generated"}
            </Badge>
            <span>
              Delivers{" "}
              {formatQuickEta(zone.quickEtaMinutes ?? QUICK_ETA_DEFAULT_MINUTES)}
            </span>
            <span>· {zone._count.quickProducts} products assigned</span>
          </div>
        </CardHeader>

        <CardContent>
          <ZoneMapEditorLoader
            zoneId={zone.id}
            zoneName={zone.name}
            initialCells={zone.h3Cells}
            centre={centre}
          />
        </CardContent>
      </Card>
    </div>
  );
}

"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { cellsCoveringDisk, DEFAULT_H3_RESOLUTION } from "@/lib/h3";
import { requireAdmin } from "@/lib/auth-guard";

export async function getInventory(locationId?: string) {
  await requireAdmin();
  const where: Record<string, unknown> = {};
  if (locationId) where.fulfilmentLocationId = locationId;

  return prisma.inventory.findMany({
    where,
    include: {
      variant: {
        include: {
          product: {
            select: { id: true, name: true, slug: true, status: true },
          },
        },
      },
      fulfilmentLocation: { select: { id: true, name: true, city: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
}

export async function getLowStockItems(threshold?: number) {
  await requireAdmin();
  return prisma.inventory.findMany({
    where: {
      available: { lte: threshold ?? prisma.inventory.fields.lowStockThreshold as unknown as number },
    },
    include: {
      variant: {
        include: {
          product: { select: { id: true, name: true, slug: true } },
        },
      },
      fulfilmentLocation: { select: { name: true } },
    },
    orderBy: { available: "asc" },
  });
}

export async function getLowStockCount() {
  await requireAdmin();
  return prisma.$queryRaw<[{ count: bigint }]>`
    SELECT COUNT(*) as count FROM "Inventory" WHERE available <= "lowStockThreshold"
  `.then((result) => Number(result[0]?.count ?? 0));
}

export async function adjustInventory(
  variantId: string,
  fulfilmentLocationId: string,
  adjustment: number,
  reason?: string
) {
  await requireAdmin();
  const inventory = await prisma.inventory.findUnique({
    where: { variantId_fulfilmentLocationId: { variantId, fulfilmentLocationId } },
  });

  if (!inventory) throw new Error("Inventory record not found");

  const newAvailable = inventory.available + adjustment;
  if (newAvailable < 0) throw new Error("Cannot reduce below zero");

  const updated = await prisma.inventory.update({
    where: { id: inventory.id },
    data: { available: newAvailable },
  });

  revalidatePath("/admin/products");
  revalidatePath("/admin/stock");
  return updated;
}

/**
 * Set a zone's delivery promises.
 *
 * Both are flat presets the operator decides, not computed estimates —
 * `quickEtaMinutes: null` means "use the global default".
 */
export async function updateZoneDeliveryPromise(
  zoneId: string,
  data: {
    quickEtaMinutes: number | null;
    standardEtaDaysMin: number;
    standardEtaDaysMax: number;
  }
) {
  await requireAdmin();

  if (data.quickEtaMinutes !== null && data.quickEtaMinutes <= 0) {
    throw new Error("Quick delivery must be a positive number of minutes");
  }
  if (data.standardEtaDaysMin <= 0 || data.standardEtaDaysMax < data.standardEtaDaysMin) {
    throw new Error("Standard delivery needs a valid day range");
  }

  const zone = await prisma.serviceZone.update({
    where: { id: zoneId },
    data,
  });

  revalidatePath("/admin/locations");
  return zone;
}

export async function getFulfilmentLocations() {
  await requireAdmin();
  return prisma.fulfilmentLocation.findMany({
    where: { isActive: true },
    include: { _count: { select: { inventory: true } } },
    orderBy: { name: "asc" },
  });
}

export async function getServiceZones() {
  await requireAdmin();
  return prisma.serviceZone.findMany({
    include: { fulfilmentLocation: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
}

/**
 * Regenerate a zone's H3 coverage from its centre point and radius.
 * Approximate by construction — a map-drawing UI writing polygonToCells()
 * output into the same field is the eventual upgrade.
 */
export async function regenerateZoneCoverage(
  zoneId: string
): Promise<{ ok: boolean; cells: number; error?: string }> {
  await requireAdmin();
  const zone = await prisma.serviceZone.findUnique({
    where: { id: zoneId },
    include: { fulfilmentLocation: { select: { latitude: true, longitude: true } } },
  });
  if (!zone) return { ok: false, cells: 0, error: "Zone not found" };

  const lat = zone.centerLat ?? zone.fulfilmentLocation?.latitude;
  const lng = zone.centerLng ?? zone.fulfilmentLocation?.longitude;
  if (lat == null || lng == null) {
    return {
      ok: false,
      cells: 0,
      error: "Set a centre point, or link a fulfilment location with coordinates",
    };
  }
  if (zone.radius == null) {
    return { ok: false, cells: 0, error: "Set a radius for this zone" };
  }

  const cells = cellsCoveringDisk(lat, lng, zone.radius, DEFAULT_H3_RESOLUTION);

  await prisma.serviceZone.update({
    where: { id: zoneId },
    data: { h3Cells: cells, h3Resolution: DEFAULT_H3_RESOLUTION, centerLat: lat, centerLng: lng },
  });

  revalidatePath("/admin/locations");
  return { ok: true, cells: cells.length };
}

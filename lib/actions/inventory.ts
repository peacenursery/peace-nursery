"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { cellsCoveringDisk, DEFAULT_H3_RESOLUTION } from "@/lib/h3";
import { notifyBackInStock } from "@/lib/actions/wishlist-alerts";
import { requirePermission } from "@/lib/auth-guard";
import { createAuditLog } from "@/lib/actions/audit";

export async function getInventory(locationId?: string) {
  await requirePermission("inventory", "read");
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
  await requirePermission("inventory", "read");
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
  await requirePermission("inventory", "read");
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
  await requirePermission("inventory", "adjust");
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

  // Stock adjustments are the classic thing to want to trace afterwards —
  // "who wrote off twenty units and why".
  await createAuditLog({
    action: "UPDATED",
    resource: "inventory",
    resourceId: inventory.id,
    oldData: { available: inventory.available },
    newData: {
      available: newAvailable,
      adjustment,
      reason: reason ?? null,
      variantId,
      fulfilmentLocationId,
    },
  });

  // Back-in-stock alert, but only on a genuine 0 → available transition for
  // the product as a WHOLE. Topping up an item that already had stock
  // elsewhere is not news, and firing per restock would spam everyone who
  // ever wishlisted it.
  if (inventory.available === 0 && newAvailable > 0) {
    const variant = await prisma.productVariant.findUnique({
      where: { id: variantId },
      include: { product: { select: { id: true, slug: true, name: true } } },
    });

    if (variant?.product) {
      const otherStock = await prisma.inventory.aggregate({
        where: {
          variant: { productId: variant.product.id, isActive: true },
          id: { not: inventory.id },
        },
        _sum: { available: true },
      });

      if ((otherStock._sum.available ?? 0) === 0) {
        await notifyBackInStock({
          productId: variant.product.id,
          productSlug: variant.product.slug,
          productName: variant.product.name,
        });
      }
    }
  }

  revalidatePath("/admin/products");
  revalidatePath("/admin/stock");
  return updated;
}

/**
 * Persist hand-picked H3 coverage for a zone and switch it to MANUAL mode.
 *
 * MANUAL is what stops regenerateZoneCoverage from silently overwriting a
 * drawn selection with a centre-and-radius disk later.
 */
/**
 * Quick-enabled zones, shaped for the product form's assortment picker.
 * Only zones that can actually deliver — Quick on, and a store to pick from.
 */
export async function getQuickZonesForAssortment() {
  await requirePermission("quick", "inventory_update");

  const zones = await prisma.serviceZone.findMany({
    where: { quickEnabled: true, isActive: true, fulfilmentLocationId: { not: null } },
    select: { id: true, name: true, city: true, h3Cells: true },
    orderBy: { name: "asc" },
  });

  return zones.map((z) => ({
    id: z.id,
    name: z.name,
    city: z.city,
    cellCount: z.h3Cells.length,
  }));
}

export async function saveZoneCoverage(zoneId: string, cells: string[]) {
  await requirePermission("quick", "zone_update");

  // De-duplicate: painting across a hexagon can emit the same cell repeatedly.
  const unique = Array.from(new Set(cells));

  const zone = await prisma.serviceZone.update({
    where: { id: zoneId },
    data: {
      h3Cells: unique,
      h3Resolution: DEFAULT_H3_RESOLUTION,
      coverageMode: "MANUAL",
    },
  });

  revalidatePath("/admin/locations");
  return { ok: true, cells: unique.length, zone };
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
  await requirePermission("quick", "zone_update");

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
  await requirePermission("inventory", "read");
  return prisma.fulfilmentLocation.findMany({
    where: { isActive: true },
    include: { _count: { select: { inventory: true } } },
    orderBy: { name: "asc" },
  });
}

export async function getServiceZones() {
  await requirePermission("inventory", "read");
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
  await requirePermission("quick", "zone_update");
  const zone = await prisma.serviceZone.findUnique({
    where: { id: zoneId },
    include: { fulfilmentLocation: { select: { latitude: true, longitude: true } } },
  });
  if (!zone) return { ok: false, cells: 0, error: "Zone not found" };

  // Refuse rather than overwrite: a manually drawn boundary is deliberate
  // work, and regenerating a radius disk over it would destroy it silently.
  if (zone.coverageMode === "MANUAL") {
    return {
      ok: false,
      cells: 0,
      error:
        "This zone has hand-drawn coverage. Edit it on the map, or clear it there first.",
    };
  }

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

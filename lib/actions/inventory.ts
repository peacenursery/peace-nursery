"use server";

import { prisma } from "@/lib/prisma";
import { cellsCoveringDisk, DEFAULT_H3_RESOLUTION } from "@/lib/h3";
import { notifyBackInStock } from "@/lib/actions/wishlist-alerts";
import { requirePermission } from "@/lib/auth-guard";
import { createAuditLog } from "@/lib/actions/audit";
import {
  invalidateLocations,
  invalidateStock,
} from "@/lib/cache/invalidate";
import { idSchema } from "@/lib/validation";
import { adjustInventorySchema } from "@/lib/validation/checkout";
import {
  createServiceZoneSchema,
  saveZoneCoverageSchema,
  updateServiceZoneSchema,
  updateZoneDeliveryPromiseSchema,
} from "@/lib/validation/inventory";
import { guardInput, guardInputResult } from "@/lib/validation/request-guard";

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
  const parsed = guardInput(adjustInventorySchema, {
    variantId,
    fulfilmentLocationId,
    adjustment,
    reason,
  });

  const inventory = await prisma.inventory.findUnique({
    where: {
      variantId_fulfilmentLocationId: {
        variantId: parsed.variantId,
        fulfilmentLocationId: parsed.fulfilmentLocationId,
      },
    },
  });

  if (!inventory) throw new Error("Inventory record not found");

  const newAvailable = inventory.available + parsed.adjustment;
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
      adjustment: parsed.adjustment,
      reason: parsed.reason ?? null,
      variantId: parsed.variantId,
      fulfilmentLocationId: parsed.fulfilmentLocationId,
    },
  });

  // Back-in-stock alert, but only on a genuine 0 → available transition for
  // the product as a WHOLE. Topping up an item that already had stock
  // elsewhere is not news, and firing per restock would spam everyone who
  // ever wishlisted it.
  if (inventory.available === 0 && newAvailable > 0) {
    const variant = await prisma.productVariant.findUnique({
      where: { id: parsed.variantId },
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

  invalidateStock();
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
  const fields = guardInput(saveZoneCoverageSchema, { zoneId, cells });

  // De-duplicate: painting across a hexagon can emit the same cell repeatedly.
  const unique = Array.from(new Set(fields.cells));

  const zone = await prisma.serviceZone.update({
    where: { id: fields.zoneId },
    data: {
      h3Cells: unique,
      h3Resolution: DEFAULT_H3_RESOLUTION,
      coverageMode: "MANUAL",
    },
  });

  invalidateLocations();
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
  const id = guardInput(idSchema, zoneId);
  const fields = guardInput(updateZoneDeliveryPromiseSchema, data ?? {});

  const zone = await prisma.serviceZone.update({
    where: { id },
    data: fields,
  });

  invalidateLocations();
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
    include: {
      fulfilmentLocation: {
        select: { name: true, latitude: true, longitude: true },
      },
    },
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
  const idParsed = guardInputResult(idSchema, zoneId);
  if (!idParsed.success) {
    return { ok: false, cells: 0, error: idParsed.error };
  }
  const id = idParsed.data;

  const zone = await prisma.serviceZone.findUnique({
    where: { id },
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
    where: { id },
    data: { h3Cells: cells, h3Resolution: DEFAULT_H3_RESOLUTION, centerLat: lat, centerLng: lng },
  });

  invalidateLocations();
  return { ok: true, cells: cells.length };
}

/**
 * Create a service zone.
 *
 * A zone is the unit of delivery coverage: which pincodes are served, from
 * which fulfilment location, at what fee, and (optionally) whether Quick is
 * live there. Coverage cells are generated here from the centre point and
 * radius when both are given — the same RADIUS path `regenerateZoneCoverage`
 * uses — so a new zone can be mapped without a second trip through the map
 * editor. Leaving the centre/radius blank creates the zone with no coverage
 * yet; the operator draws it on the map afterwards.
 */
export async function createServiceZone(data: {
  name: string;
  city: string;
  region?: string;
  pincodes: string[];
  fulfilmentLocationId?: string;
  deliveryFee?: number;
  freeDeliveryAbove?: number;
  minimumOrder?: number;
  quickEnabled?: boolean;
  quickEtaMinutes?: number;
  centerLat?: number;
  centerLng?: number;
  radius?: number;
}) {
  await requirePermission("quick", "zone_create");
  const fields = guardInput(createServiceZoneSchema, data ?? {});
  const pincodes = fields.pincodes;

  const canGenerate =
    fields.centerLat != null && fields.centerLng != null && fields.radius != null;
  const h3Cells = canGenerate
    ? cellsCoveringDisk(
        fields.centerLat!,
        fields.centerLng!,
        fields.radius!,
        DEFAULT_H3_RESOLUTION
      )
    : [];

  const zone = await prisma.serviceZone.create({
    data: {
      name: fields.name,
      city: fields.city,
      region: fields.region ?? null,
      pincodes,
      fulfilmentLocationId: fields.fulfilmentLocationId || null,
      deliveryFee: fields.deliveryFee,
      freeDeliveryAbove: fields.freeDeliveryAbove,
      minimumOrder: fields.minimumOrder,
      quickEnabled: fields.quickEnabled ?? false,
      quickEtaMinutes:
        fields.quickEnabled && fields.quickEtaMinutes
          ? fields.quickEtaMinutes
          : null,
      centerLat: fields.centerLat ?? null,
      centerLng: fields.centerLng ?? null,
      radius: fields.radius ?? null,
      h3Cells,
      h3Resolution: DEFAULT_H3_RESOLUTION,
      coverageMode: "RADIUS",
    },
  });

  await createAuditLog({
    action: "CREATED",
    resource: "service_zone",
    resourceId: zone.id,
    newData: { name: zone.name, city: zone.city, pincodes: zone.pincodes },
  });

  invalidateLocations();
  return { ok: true, zoneId: zone.id, cells: h3Cells.length };
}

/**
 * Update every editable field on a service zone from the single Edit modal.
 * Optionally rebuilds RADIUS coverage from centre + radius (replaces hand-drawn
 * cells when regenerateCoverage is true).
 */
export async function updateServiceZone(
  zoneId: string,
  data: {
    name: string;
    city: string;
    region?: string | null;
    pincodes: string[];
    fulfilmentLocationId?: string | null;
    deliveryFee?: number | null;
    freeDeliveryAbove?: number | null;
    minimumOrder?: number | null;
    quickEnabled?: boolean;
    quickEtaMinutes?: number | null;
    standardEtaDaysMin: number;
    standardEtaDaysMax: number;
    centerLat?: number | null;
    centerLng?: number | null;
    radius?: number | null;
    regenerateCoverage?: boolean;
  }
) {
  await requirePermission("quick", "zone_update");
  const id = guardInput(idSchema, zoneId);
  const fields = guardInput(updateServiceZoneSchema, data ?? {});

  const existing = await prisma.serviceZone.findUnique({ where: { id } });
  if (!existing) throw new Error("Zone not found");

  const pincodes = fields.pincodes;

  const centerLat = fields.centerLat ?? null;
  const centerLng = fields.centerLng ?? null;
  const radius = fields.radius ?? null;

  let h3Cells = existing.h3Cells;
  let coverageMode = existing.coverageMode;
  let h3Resolution = existing.h3Resolution;

  if (fields.regenerateCoverage) {
    if (centerLat == null || centerLng == null || radius == null) {
      throw new Error(
        "Centre lat, lng and radius are required to regenerate coverage"
      );
    }
    h3Cells = cellsCoveringDisk(
      centerLat,
      centerLng,
      radius,
      DEFAULT_H3_RESOLUTION
    );
    coverageMode = "RADIUS";
    h3Resolution = DEFAULT_H3_RESOLUTION;
  }

  const zone = await prisma.serviceZone.update({
    where: { id },
    data: {
      name: fields.name,
      city: fields.city,
      region: fields.region ?? null,
      pincodes,
      fulfilmentLocationId: fields.fulfilmentLocationId || null,
      deliveryFee: fields.deliveryFee ?? null,
      freeDeliveryAbove: fields.freeDeliveryAbove ?? null,
      minimumOrder: fields.minimumOrder ?? null,
      quickEnabled: fields.quickEnabled ?? false,
      quickEtaMinutes:
        fields.quickEnabled && fields.quickEtaMinutes
          ? fields.quickEtaMinutes
          : null,
      standardEtaDaysMin: fields.standardEtaDaysMin,
      standardEtaDaysMax: fields.standardEtaDaysMax,
      centerLat,
      centerLng,
      radius,
      h3Cells,
      h3Resolution,
      coverageMode,
    },
  });

  await createAuditLog({
    action: "UPDATED",
    resource: "service_zone",
    resourceId: zone.id,
    oldData: { name: existing.name, city: existing.city },
    newData: { name: zone.name, city: zone.city, pincodes: zone.pincodes },
  });

  invalidateLocations();
  return {
    ok: true,
    zoneId: zone.id,
    cells: zone.h3Cells.length,
    regenerated: Boolean(fields.regenerateCoverage),
  };
}

"use server";

import { prisma } from "@/lib/prisma";
import { cellsCoveringDisk, DEFAULT_H3_RESOLUTION } from "@/lib/h3";
import { notifyBackInStock } from "@/lib/actions/wishlist-alerts";
import { requirePermission } from "@/lib/auth-guard";
import { createAuditLog } from "@/lib/actions/audit";
import { invalidateLocations, invalidateStock } from "@/lib/cache/invalidate";
import { idSchema } from "@/lib/validation";
import { adjustInventorySchema } from "@/lib/validation/checkout";
import {
  outletInputSchema,
  saveAreaCoverageSchema,
  serviceAreaInputSchema,
} from "@/lib/validation/inventory";
import { guardInput } from "@/lib/validation/request-guard";

// ─── Stock ──────────────────────────────────────

export async function getInventory(outletId?: string) {
  await requirePermission("inventory", "read");
  const where: Record<string, unknown> = {};
  if (outletId) where.outletId = parseOrIgnore(outletId);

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
      outlet: { select: { id: true, name: true, city: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
}

function parseOrIgnore(id: string): string | undefined {
  const parsed = idSchema.safeParse(id);
  return parsed.success ? parsed.data : undefined;
}

export async function adjustInventory(
  variantId: string,
  outletId: string,
  adjustment: number,
  reason?: string
) {
  await requirePermission("inventory", "adjust");
  const parsed = guardInput(adjustInventorySchema, {
    variantId,
    outletId,
    adjustment,
    reason,
  });

  const inventory = await prisma.inventory.findUnique({
    where: {
      variantId_outletId: {
        variantId: parsed.variantId,
        outletId: parsed.outletId,
      },
    },
  });

  if (!inventory) throw new Error("Inventory record not found");

  const newAvailable = inventory.available + parsed.adjustment;
  if (newAvailable < 0) throw new Error("Cannot reduce below zero");

  // Counting the stock is confirming it (PRD §5.1 rule 10).
  const updated = await prisma.inventory.update({
    where: { id: inventory.id },
    data: { available: newAvailable, confirmedAt: new Date() },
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
      outletId: parsed.outletId,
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

// ─── Outlets ────────────────────────────────────

export async function getOutlets() {
  await requirePermission("outlet", "read");
  return prisma.outlet.findMany({
    include: {
      _count: { select: { inventory: true, serviceAreas: true, products: true } },
    },
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });
}

export type OutletInput = {
  name: string;
  slug: string;
  type: "OWN" | "PARTNER";
  status: "APPLIED" | "ACTIVE" | "SUSPENDED" | "REJECTED";
  legalName?: string | null;
  gstin?: string | null;
  phone?: string | null;
  email?: string | null;
  about?: string | null;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  pincode: string;
  latitude?: number | null;
  longitude?: number | null;
  operatingHours?: string | null;
  prepDays: number;
  courierEnabled: boolean;
  courierEtaDaysMin: number;
  courierEtaDaysMax: number;
  courierExcludedPrefixes: string[];
};

/** Plan §8.3: a partner can't sell before it can be paid. */
const PARTNER_NEEDS_ACCOUNT =
  "Add the partner's Razorpay linked account (Finance) before making it active";

export async function createOutlet(data: OutletInput) {
  await requirePermission("outlet", "create");
  const fields = guardInput(outletInputSchema, data ?? {});
  if (fields.type === "PARTNER" && fields.status === "ACTIVE") throw new Error(PARTNER_NEEDS_ACCOUNT);

  const outlet = await prisma.outlet.create({ data: fields });

  await createAuditLog({
    action: "CREATED",
    resource: "outlet",
    resourceId: outlet.id,
    newData: { name: outlet.name, type: outlet.type, status: outlet.status },
  });

  invalidateLocations();
  return { ok: true, outletId: outlet.id };
}

export async function updateOutlet(id: string, data: OutletInput) {
  await requirePermission("outlet", "update");
  const outletId = guardInput(idSchema, id);
  const fields = guardInput(outletInputSchema, data ?? {});

  const existing = await prisma.outlet.findUnique({ where: { id: outletId } });
  if (!existing) throw new Error("Outlet not found");

  // Suspending or reinstating an outlet takes it off (or puts it back on)
  // every customer's shelf at once — its own permission, so a role that
  // edits outlet details cannot do it by accident.
  if (existing.status !== fields.status) await requirePermission("outlet", "suspend");
  // Turning a partner into a Peace Nursery outlet, or switching courier on,
  // changes who the seller is and where it ships nationwide — the same
  // authority as creating an outlet, not as editing one.
  if (existing.type !== fields.type || existing.courierEnabled !== fields.courierEnabled) {
    await requirePermission("outlet", "create");
  }
  if (fields.type === "PARTNER" && fields.status === "ACTIVE" && existing.status !== "ACTIVE" && !existing.razorpayAccountId) {
    throw new Error(PARTNER_NEEDS_ACCOUNT);
  }

  const outlet = await prisma.outlet.update({ where: { id: outletId }, data: fields });

  await createAuditLog({
    action: existing.status !== fields.status ? "STATUS_CHANGED" : "UPDATED",
    resource: "outlet",
    resourceId: outlet.id,
    oldData: { status: existing.status, courierEnabled: existing.courierEnabled },
    newData: { status: outlet.status, courierEnabled: outlet.courierEnabled },
  });

  invalidateLocations();
  return outlet;
}

// ─── Service areas ──────────────────────────────

export type ServiceAreaInput = {
  name: string;
  pincodes: string[];
  etaDaysMin: number;
  etaDaysMax: number;
  centerLat?: number | null;
  centerLng?: number | null;
  radiusKm?: number | null;
  isActive?: boolean;
  regenerateCoverage?: boolean;
};

/**
 * Coverage from a centre and radius, when both are given. Without them the
 * area matches on its pincodes only until someone draws it on the map.
 */
function radiusCells(fields: { centerLat?: number | null; centerLng?: number | null; radiusKm?: number | null }) {
  if (fields.centerLat == null || fields.centerLng == null || fields.radiusKm == null) {
    return null;
  }
  return cellsCoveringDisk(fields.centerLat, fields.centerLng, fields.radiusKm, DEFAULT_H3_RESOLUTION);
}

export async function createServiceArea(outletId: string, data: ServiceAreaInput) {
  await requirePermission("outlet", "update");
  const id = guardInput(idSchema, outletId);
  const fields = guardInput(serviceAreaInputSchema, data ?? {});

  const cells = radiusCells(fields);
  const area = await prisma.serviceArea.create({
    data: {
      outletId: id,
      name: fields.name,
      pincodes: fields.pincodes,
      etaDaysMin: fields.etaDaysMin,
      etaDaysMax: fields.etaDaysMax,
      centerLat: fields.centerLat ?? null,
      centerLng: fields.centerLng ?? null,
      radiusKm: fields.radiusKm ?? null,
      h3Cells: cells ?? [],
      h3Resolution: DEFAULT_H3_RESOLUTION,
      mode: cells ? "RADIUS" : "PINCODES",
      isActive: fields.isActive ?? true,
    },
  });

  await createAuditLog({
    action: "CREATED",
    resource: "service_area",
    resourceId: area.id,
    newData: { outletId: id, name: area.name, pincodes: area.pincodes, cells: area.h3Cells.length },
  });

  invalidateLocations();
  return { ok: true, areaId: area.id, cells: area.h3Cells.length };
}

/**
 * Update a service area. Regenerating replaces hand-drawn coverage with a
 * radius disk, so it only happens when explicitly asked for.
 */
export async function updateServiceArea(areaId: string, data: ServiceAreaInput) {
  await requirePermission("outlet", "update");
  const id = guardInput(idSchema, areaId);
  const fields = guardInput(serviceAreaInputSchema, data ?? {});

  const existing = await prisma.serviceArea.findUnique({ where: { id } });
  if (!existing) throw new Error("Service area not found");

  let h3Cells = existing.h3Cells;
  let mode = existing.mode;
  if (fields.regenerateCoverage) {
    const cells = radiusCells(fields);
    if (!cells) throw new Error("Centre lat, lng and radius are required to regenerate coverage");
    h3Cells = cells;
    mode = "RADIUS";
  }

  const area = await prisma.serviceArea.update({
    where: { id },
    data: {
      name: fields.name,
      pincodes: fields.pincodes,
      etaDaysMin: fields.etaDaysMin,
      etaDaysMax: fields.etaDaysMax,
      centerLat: fields.centerLat ?? null,
      centerLng: fields.centerLng ?? null,
      radiusKm: fields.radiusKm ?? null,
      isActive: fields.isActive ?? existing.isActive,
      h3Cells,
      h3Resolution: DEFAULT_H3_RESOLUTION,
      mode,
    },
  });

  await createAuditLog({
    action: "UPDATED",
    resource: "service_area",
    resourceId: area.id,
    oldData: { pincodes: existing.pincodes, cells: existing.h3Cells.length },
    newData: { pincodes: area.pincodes, cells: area.h3Cells.length },
  });

  invalidateLocations();
  return {
    ok: true,
    areaId: area.id,
    cells: area.h3Cells.length,
    regenerated: Boolean(fields.regenerateCoverage),
  };
}

/**
 * Persist hand-picked H3 coverage and switch the area to MANUAL, which is
 * what stops a later radius regeneration from silently overwriting it.
 */
export async function saveAreaCoverage(areaId: string, cells: string[]) {
  await requirePermission("outlet", "update");
  const fields = guardInput(saveAreaCoverageSchema, { areaId, cells });

  // De-duplicate: painting across a hexagon can emit the same cell repeatedly.
  const unique = Array.from(new Set(fields.cells));

  await prisma.serviceArea.update({
    where: { id: fields.areaId },
    data: { h3Cells: unique, h3Resolution: DEFAULT_H3_RESOLUTION, mode: "MANUAL" },
  });

  await createAuditLog({
    action: "UPDATED",
    resource: "service_area",
    resourceId: fields.areaId,
    newData: { cells: unique.length, mode: "MANUAL" },
  });

  invalidateLocations();
  return { ok: true, cells: unique.length };
}

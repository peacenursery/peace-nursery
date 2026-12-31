"use server";

import { logStock, STOCK_MOVE_KINDS } from "@/lib/stock-ledger";
import { prisma } from "@/lib/prisma";
import { cellsCoveringDisk, DEFAULT_H3_RESOLUTION } from "@/lib/h3";
import { notifyBackInStock } from "@/lib/actions/wishlist-alerts";
import { requirePermission } from "@/lib/auth-guard";
import { recordAudit as createAuditLog } from "@/lib/audit";
import { invalidateLocations, invalidateStock } from "@/lib/cache/invalidate";
import { idSchema, pageSlice } from "@/lib/validation";
import { ADMIN_ITEMS_PER_PAGE } from "@/lib/constants";
import { adjustInventorySchema } from "@/lib/validation/checkout";
import {
  outletInputSchema,
  saveAreaCoverageSchema,
  serviceAreaInputSchema,
} from "@/lib/validation/inventory";
import { guardInput } from "@/lib/validation/request-guard";
import { rerouteOutletOffers } from "@/lib/deliveries";
import { refuseOwnShop } from "@/lib/outlet-guard";
import { UserError } from "@/lib/user-error";

// ─── Stock ──────────────────────────────────────

/**
 * One page of stock lines, what needs restocking first (at or under the
 * low-stock threshold), then most recently changed. Filters and paging run
 * in SQL; the totals are for the outlet filter alone, so the level tabs can
 * show their counts.
 */
export async function getInventory(
  outletId?: string,
  opts: { level?: unknown; search?: unknown; page?: unknown } = {}
) {
  await requirePermission("inventory", "read");
  const outlet = (outletId && parseOrIgnore(outletId)) || null;
  const level = opts.level === "low" || opts.level === "out" ? opts.level : null;
  const search = typeof opts.search === "string" ? opts.search.trim().slice(0, 100) : "";
  const pattern = search ? `%${search.replace(/[\\%_]/g, "\\$&")}%` : null;
  const at = pageSlice(opts.page, ADMIN_ITEMS_PER_PAGE);

  const [ids, [matching], [totals]] = await Promise.all([
    prisma.$queryRaw<{ id: string }[]>`
      SELECT i.id FROM "Inventory" i
      JOIN "ProductVariant" v ON v.id = i."variantId"
      JOIN "Product" p ON p.id = v."productId"
      WHERE (${outlet}::text IS NULL OR i."outletId" = ${outlet})
        AND (${level}::text IS NULL OR (${level} = 'out' AND i.available <= 0) OR (${level} = 'low' AND i.available <= i."lowStockThreshold"))
        AND (${pattern}::text IS NULL OR (p.name || ' ' || v.name || ' ' || v.sku) ILIKE ${pattern})
      ORDER BY (i.available <= i."lowStockThreshold") DESC, i."updatedAt" DESC, i.id
      LIMIT ${at.take} OFFSET ${at.skip}
    `,
    prisma.$queryRaw<[{ count: bigint }]>`
      SELECT COUNT(*) AS count FROM "Inventory" i
      JOIN "ProductVariant" v ON v.id = i."variantId"
      JOIN "Product" p ON p.id = v."productId"
      WHERE (${outlet}::text IS NULL OR i."outletId" = ${outlet})
        AND (${level}::text IS NULL OR (${level} = 'out' AND i.available <= 0) OR (${level} = 'low' AND i.available <= i."lowStockThreshold"))
        AND (${pattern}::text IS NULL OR (p.name || ' ' || v.name || ' ' || v.sku) ILIKE ${pattern})
    `,
    prisma.$queryRaw<[{ lines: bigint; units: bigint | null; low: bigint; out: bigint }]>`
      SELECT COUNT(*) AS lines, SUM(available) AS units,
             COUNT(*) FILTER (WHERE available <= "lowStockThreshold") AS low,
             COUNT(*) FILTER (WHERE available <= 0) AS out
      FROM "Inventory" WHERE (${outlet}::text IS NULL OR "outletId" = ${outlet})
    `,
  ]);

  const found = await prisma.inventory.findMany({
    where: { id: { in: ids.map((r) => r.id) } },
    include: {
      variant: {
        include: {
          product: {
            select: {
              id: true,
              name: true,
              slug: true,
              status: true,
              media: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } },
            },
          },
        },
      },
      outlet: { select: { id: true, name: true, city: true } },
    },
  });
  const byId = new Map(found.map((r) => [r.id, r]));

  return {
    rows: ids.map((r) => byId.get(r.id)).filter((r) => r !== undefined),
    total: Number(matching?.count ?? 0),
    page: at.page,
    totalPages: at.pages(Number(matching?.count ?? 0)),
    lines: Number(totals?.lines ?? 0),
    units: Number(totals?.units ?? 0),
    low: Number(totals?.low ?? 0),
    out: Number(totals?.out ?? 0),
  };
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
  const session = await requirePermission("inventory", "adjust");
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

  if (!inventory) throw new UserError("Inventory record not found");

  // An increment, not a write of read-value + adjustment: an order reserving
  // stock between the read and the write would otherwise be overwritten and
  // the item oversold. The guard keeps it from going below zero.
  const won = await prisma.inventory.updateMany({
    where: { id: inventory.id, available: { gte: -parsed.adjustment } },
    // Counting the stock is confirming it (PRD §5.1 rule 10).
    data: { available: { increment: parsed.adjustment }, confirmedAt: new Date() },
  });
  if (won.count === 0) throw new UserError("Cannot reduce below zero");
  await logStock(prisma, [
    {
      outletId: parsed.outletId,
      variantId: parsed.variantId,
      change: parsed.adjustment,
      kind: STOCK_MOVE_KINDS.ADJUST,
      userId: session.user.id,
      note: parsed.reason ?? null,
    },
  ]);
  const updated = await prisma.inventory.findUniqueOrThrow({ where: { id: inventory.id } });
  const newAvailable = updated.available;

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

// A partner no longer needs a Razorpay account to go live: it is paid
// offline on request from its wallet (lib/settlement.ts), so there is nothing
// to set up before it can sell.

export async function createOutlet(data: OutletInput) {
  await requirePermission("outlet", "create");
  const fields = guardInput(outletInputSchema, data ?? {});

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
  const session = await requirePermission("outlet", "update");
  const outletId = guardInput(idSchema, id);
  const fields = guardInput(outletInputSchema, data ?? {});

  const existing = await prisma.outlet.findUnique({ where: { id: outletId } });
  if (!existing) throw new UserError("Outlet not found");

  // Suspending or reinstating an outlet takes it off (or puts it back on)
  // every customer's shelf at once — its own permission, so a role that
  // edits outlet details cannot do it by accident.
  if (existing.status !== fields.status) await requirePermission("outlet", "suspend");
  // Approving it, or making it ours so it pays no commission.
  if (existing.status !== fields.status || existing.type !== fields.type) await refuseOwnShop(session.user.id, outletId);
  // Turning a partner into a Peace Nursery outlet, or switching courier on,
  // changes who the seller is and where it ships nationwide — the same
  // authority as creating an outlet, not as editing one.
  if (existing.type !== fields.type || existing.courierEnabled !== fields.courierEnabled) {
    await requirePermission("outlet", "create");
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
  // Suspended (or otherwise closed): offers it hasn't accepted go to the next outlet.
  if (existing.status === "ACTIVE" && outlet.status !== "ACTIVE") {
    await rerouteOutletOffers(outlet.id, outlet.status === "SUSPENDED" ? "Store suspended" : "Store closed");
  }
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
  if (!existing) throw new UserError("Service area not found");

  let h3Cells = existing.h3Cells;
  let mode = existing.mode;
  if (fields.regenerateCoverage) {
    const cells = radiusCells(fields);
    if (!cells) throw new UserError("Centre lat, lng and radius are required to regenerate coverage");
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

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requirePermission } from "@/lib/auth-guard";
import { recordAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notify";
import { invalidateLocations, invalidateProducts } from "@/lib/cache/invalidate";
import { cellsCoveringDisk, DEFAULT_H3_RESOLUTION } from "@/lib/h3";
import { idSchema, optionalTextSchema } from "@/lib/validation";
import { guardInput } from "@/lib/validation/request-guard";
import { CHANGE_REQUEST_KINDS } from "@/lib/constants";
import { applyOutletProductContent, productContentSchema } from "@/lib/outlet-products";

/**
 * The platform's side of the outlet panel: everything an outlet submits that
 * needs a yes or no before customers see it (docs/MARKETPLACE_PLAN.md §10).
 *
 *   outlet products       product:publish
 *   platform listings     product:publish   (size band + margin)
 *   product content edits product:publish
 *   delivery-area changes outlet:update
 *
 * Every decision is audit-logged, and the outlet's team is told.
 */

const decisionSchema = z
  .object({
    approve: z.boolean(),
    // A rejection must say why: the outlet has to know what to fix.
    note: optionalTextSchema(1_000).optional(),
  })
  .strip()
  .refine((d) => d.approve || (d.note && d.note.length > 0), {
    message: "Say why it was rejected",
  });

type Decision = z.input<typeof decisionSchema>;

/** Tell everyone on an outlet's team. Never throws. */
async function notifyOutlet(
  outletId: string,
  slug: string,
  title: string,
  message: string,
  path: string,
  action: string
) {
  const members = await prisma.membership.findMany({
    where: { outletId, role: { slug: { in: ["OUTLET_OWNER", "OUTLET_MANAGER"] } } },
    select: { userId: true },
    distinct: ["userId"],
  });
  for (const m of members) {
    await createNotification({
      userId: m.userId,
      type: "APPROVAL",
      title,
      message,
      link: `/outlet/${slug}${path}`,
      actions: [{ label: action, href: `/outlet/${slug}${path}` }],
    });
  }
}

function refreshQueue() {
  revalidatePath("/admin/approvals");
}

/** Publish or reject a new outlet product. */
export async function reviewOutletProduct(productId: string, decision: Decision) {
  await requirePermission("product", "publish");
  const id = guardInput(idSchema, productId);
  const d = guardInput(decisionSchema, decision ?? {});

  const product = await prisma.product.findFirst({
    where: { id, kind: "OUTLET", status: "PENDING_REVIEW" },
    select: { id: true, name: true, slug: true, ownerOutlet: { select: { id: true, slug: true } } },
  });
  if (!product || !product.ownerOutlet) throw new Error("Nothing waiting for review here");

  const status = d.approve ? "PUBLISHED" : "REJECTED";
  await prisma.product.update({
    where: { id: product.id },
    data: { status, reviewNote: d.approve ? null : d.note },
  });

  await recordAudit({
    action: "STATUS_CHANGED",
    resource: "product",
    resourceId: product.id,
    oldData: { status: "PENDING_REVIEW" },
    newData: { status, note: d.note ?? null },
  });
  await notifyOutlet(
    product.ownerOutlet.id,
    product.ownerOutlet.slug,
    d.approve ? `${product.name} is live` : `${product.name} needs changes`,
    d.approve ? "Customers near you can now buy it." : (d.note ?? ""),
    `/products/${product.id}`,
    "View product"
  );
  invalidateProducts(product.slug);
  refreshQueue();
  return { status };
}

/**
 * Approve or reject a partner's listing of a platform product. The reviewer
 * has already seen the size it declared and its margin in every market on
 * the queue page; approving makes its stock sellable.
 */
export async function reviewListing(inventoryId: string, decision: Decision) {
  const session = await requirePermission("product", "publish");
  const id = guardInput(idSchema, inventoryId);
  const d = guardInput(decisionSchema, decision ?? {});

  const row = await prisma.inventory.findFirst({
    where: { id, listingStatus: "PENDING" },
    select: {
      id: true,
      outlet: { select: { id: true, slug: true } },
      variant: { select: { name: true, product: { select: { name: true, slug: true } } } },
    },
  });
  if (!row) throw new Error("Nothing waiting for review here");

  const listingStatus = d.approve ? "APPROVED" : "REJECTED";
  await prisma.inventory.update({
    where: { id: row.id },
    data: {
      listingStatus,
      reviewNote: d.note ?? null,
      reviewedBy: session.user.id,
      reviewedAt: new Date(),
    },
  });

  const label = `${row.variant.product.name} (${row.variant.name})`;
  await recordAudit({
    action: "STATUS_CHANGED",
    resource: "listing",
    resourceId: row.id,
    oldData: { listingStatus: "PENDING" },
    newData: { listingStatus, note: d.note ?? null },
  });
  await notifyOutlet(
    row.outlet.id,
    row.outlet.slug,
    d.approve ? `Listing approved: ${label}` : `Listing not approved: ${label}`,
    d.approve ? "Orders for it can now come to you." : (d.note ?? ""),
    "/listings",
    "View listings"
  );
  invalidateProducts(row.variant.product.slug);
  refreshQueue();
  return { listingStatus };
}

const areaPayloadSchema = z.object({
  name: z.string(),
  pincodes: z.array(z.string()),
  radiusKm: z.number().nullable().optional(),
  etaDaysMin: z.number().int(),
  etaDaysMax: z.number().int(),
});

/** Approve (and apply) or reject an outlet's request. */
export async function reviewChangeRequest(requestId: string, decision: Decision) {
  // Staff first; the precise permission depends on the request's kind, so it
  // is checked once the row is known.
  await requireAdmin();
  const id = guardInput(idSchema, requestId);
  const request = await prisma.changeRequest.findFirst({
    where: { id, status: "PENDING" },
    include: { outlet: { select: { id: true, slug: true, latitude: true, longitude: true } } },
  });
  if (!request) throw new Error("Nothing waiting for review here");
  const session = await requirePermission(
    request.kind === CHANGE_REQUEST_KINDS.SERVICE_AREA ? "outlet" : "product",
    request.kind === CHANGE_REQUEST_KINDS.SERVICE_AREA ? "update" : "publish"
  );
  const d = guardInput(decisionSchema, decision ?? {});

  let title = "";
  let path = "";
  let action = "";
  if (request.kind === CHANGE_REQUEST_KINDS.SERVICE_AREA) {
    const area = areaPayloadSchema.parse(request.payload);
    title = d.approve ? `Delivery area approved: ${area.name}` : `Delivery area not approved: ${area.name}`;
    path = "/delivery";
    action = "View delivery areas";
    if (d.approve) {
      const { latitude, longitude } = request.outlet;
      const cells =
        area.radiusKm && latitude !== null && longitude !== null
          ? cellsCoveringDisk(latitude, longitude, area.radiusKm, DEFAULT_H3_RESOLUTION)
          : null;
      const data = {
        name: area.name,
        pincodes: area.pincodes,
        etaDaysMin: area.etaDaysMin,
        etaDaysMax: area.etaDaysMax,
        radiusKm: area.radiusKm ?? null,
        centerLat: cells ? latitude : null,
        centerLng: cells ? longitude : null,
        ...(cells
          ? { h3Cells: cells, h3Resolution: DEFAULT_H3_RESOLUTION, mode: "RADIUS" }
          : {}),
      };
      const target = request.targetId
        ? await prisma.serviceArea.findFirst({
            where: { id: request.targetId, outletId: request.outletId },
            select: { id: true },
          })
        : null;
      if (target) {
        await prisma.serviceArea.update({ where: { id: target.id }, data });
      } else {
        await prisma.serviceArea.create({
          data: { outletId: request.outletId, mode: cells ? "RADIUS" : "PINCODES", ...data },
        });
      }
      invalidateLocations();
    }
  } else if (request.kind === CHANGE_REQUEST_KINDS.OUTLET_PRODUCT_EDIT) {
    const product = await prisma.product.findFirst({
      where: { id: request.targetId ?? "", ownerOutletId: request.outletId, kind: "OUTLET" },
      select: { id: true, name: true, slug: true },
    });
    if (!product) throw new Error("That product no longer exists");
    title = d.approve ? `Changes to ${product.name} are live` : `Changes to ${product.name} not approved`;
    path = `/products/${product.id}`;
    action = "View product";
    if (d.approve) {
      await applyOutletProductContent(product.id, productContentSchema.parse(request.payload));
      invalidateProducts(product.slug);
    }
  } else {
    throw new Error("Unknown request type");
  }

  await prisma.changeRequest.update({
    where: { id: request.id },
    data: {
      status: d.approve ? "APPROVED" : "REJECTED",
      reviewNote: d.note ?? null,
      reviewedBy: session.user.id,
      reviewedAt: new Date(),
    },
  });
  await recordAudit({
    action: d.approve ? "APPROVED" : "REJECTED",
    resource: "change_request",
    resourceId: request.id,
    newData: { kind: request.kind, outletId: request.outletId, note: d.note ?? null },
  });
  // An approval may come without a note; an empty message would drop the notice.
  await notifyOutlet(request.outlet.id, request.outlet.slug, title, d.note || "Approved by Peace Nursery.", path, action);
  refreshQueue();
  return { ok: true };
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requirePermission } from "@/lib/auth-guard";
import { recordAudit } from "@/lib/audit";
import { listingSeen } from "@/lib/admin/approvals";
import { createNotification } from "@/lib/notify";
import { invalidateLocations, invalidateProducts } from "@/lib/cache/invalidate";
import { cellsCoveringDisk, DEFAULT_H3_RESOLUTION } from "@/lib/h3";
import { idSchema, optionalTextSchema } from "@/lib/validation";
import { guardInput } from "@/lib/validation/request-guard";
import { CHANGE_REQUEST_KINDS } from "@/lib/constants";
import { applyOutletProductContent, productContentSchema } from "@/lib/outlet-products";
import { commissionTermsInput, describeTerms, productCommissionData, type CommissionTermsInput } from "@/lib/commission";
import { recordProductChange } from "@/lib/product-history";
import { refuseOwnShop } from "@/lib/outlet-guard";
import { UserError } from "@/lib/user-error";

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
    /** The commission approved — the outlet's offer as-is, or countered. */
    commission: commissionTermsInput.optional(),
    seen: z.string().max(100).optional(),
  })
  .strip()
  .refine((d) => d.approve || (d.note && d.note.length > 0), {
    message: "Say why it was rejected",
  });

type Decision = z.input<typeof decisionSchema>;

const CHANGED = "The shop changed this while you were looking. Check the new details, then decide again.";

const termsText = (t: CommissionTermsInput) =>
  describeTerms({
    percent: t.percent,
    flatPaise: t.flat ? Math.round(t.flat * 100) : undefined,
    minPaise: t.min == null ? undefined : Math.round(t.min * 100),
    maxPaise: t.max == null ? undefined : Math.round(t.max * 100),
  });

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
  const session = await requirePermission("product", "publish");
  const id = guardInput(idSchema, productId);
  const d = guardInput(decisionSchema, decision ?? {});

  const product = await prisma.product.findFirst({
    where: { id, kind: "OUTLET", status: "PENDING_REVIEW" },
    select: {
      id: true,
      name: true,
      slug: true,
      commissionPercent: true,
      proposedCommissionPercent: true,
      updatedAt: true,
      ownerOutlet: { select: { id: true, slug: true } },
    },
  });
  if (!product || !product.ownerOutlet) throw new UserError("Nothing waiting for review here");
  await refuseOwnShop(session.user.id, product.ownerOutlet.id);
  if (d.seen !== undefined && d.seen !== product.updatedAt.toISOString()) throw new UserError(CHANGED);

  // Going live means agreeing the commission: the reviewer's counter, else
  // the outlet's offer, else the terms it already has (an edit re-reviewed).
  const offered = product.proposedCommissionPercent ?? product.commissionPercent;
  const terms: CommissionTermsInput | null = d.approve
    ? (d.commission ?? (offered != null ? { percent: Number(offered) } : null))
    : null;
  if (d.approve && !terms) throw new UserError("Set the commission before approving");

  const status = d.approve ? "PUBLISHED" : "REJECTED";
  const won = await prisma.product.updateMany({
    where: { id: product.id, status: "PENDING_REVIEW", updatedAt: product.updatedAt },
    data: {
      status,
      reviewNote: d.approve ? null : d.note,
      ...(terms ? productCommissionData(terms) : {}),
    },
  });
  if (won.count === 0) throw new UserError(CHANGED);
  if (terms) {
    await recordProductChange({
      productId: product.id,
      field: "COMMISSION",
      from: product.commissionPercent == null ? null : `${Number(product.commissionPercent)}%`,
      to: termsText(terms),
      changedBy: session.user.id,
      source: "APPROVAL",
      note: offered != null && Number(offered) !== terms.percent ? `Outlet offered ${Number(offered)}%` : null,
    });
  }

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
    d.approve ? `Customers near you can now buy it. Commission: ${termsText(terms!)}.` : (d.note ?? ""),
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
      supplyPrice: true,
      actualHeightCm: true,
      outlet: { select: { id: true, slug: true } },
      variant: { select: { name: true, product: { select: { name: true, slug: true } } } },
    },
  });
  if (!row) throw new UserError("Nothing waiting for review here");
  await refuseOwnShop(session.user.id, row.outlet.id);
  if (d.seen !== undefined && d.seen !== listingSeen(row)) throw new UserError(CHANGED);

  const listingStatus = d.approve ? "APPROVED" : "REJECTED";
  const won = await prisma.inventory.updateMany({
    where: { id: row.id, listingStatus: "PENDING", supplyPrice: row.supplyPrice, actualHeightCm: row.actualHeightCm },
    data: {
      listingStatus,
      reviewNote: d.note ?? null,
      reviewedBy: session.user.id,
      reviewedAt: new Date(),
    },
  });
  if (won.count === 0) throw new UserError(CHANGED);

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
  if (!request) throw new UserError("Nothing waiting for review here");
  const session = await requirePermission(
    request.kind === CHANGE_REQUEST_KINDS.SERVICE_AREA ? "outlet" : "product",
    request.kind === CHANGE_REQUEST_KINDS.SERVICE_AREA ? "update" : "publish"
  );
  await refuseOwnShop(session.user.id, request.outletId);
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
    if (!product) throw new UserError("That product no longer exists");
    title = d.approve ? `Changes to ${product.name} are live` : `Changes to ${product.name} not approved`;
    path = `/products/${product.id}`;
    action = "View product";
    if (d.approve) {
      await applyOutletProductContent(product.id, productContentSchema.parse(request.payload));
      invalidateProducts(product.slug);
    }
  } else if (request.kind === CHANGE_REQUEST_KINDS.COMMISSION) {
    const product = await prisma.product.findFirst({
      where: { id: request.targetId ?? "", ownerOutletId: request.outletId, kind: "OUTLET" },
      select: { id: true, name: true, slug: true, commissionPercent: true },
    });
    if (!product) throw new UserError("That product no longer exists");
    const offered = z.object({ percent: z.number() }).parse(request.payload).percent;
    const terms = d.commission ?? { percent: offered };
    title = d.approve
      ? `New commission on ${product.name}: ${termsText(terms)}`
      : `Commission change on ${product.name} not approved`;
    path = `/products/${product.id}`;
    action = "View product";
    if (d.approve) {
      await prisma.product.update({ where: { id: product.id }, data: productCommissionData(terms) });
      await recordProductChange({
        productId: product.id,
        field: "COMMISSION",
        from: product.commissionPercent == null ? null : `${Number(product.commissionPercent)}%`,
        to: termsText(terms),
        changedBy: session.user.id,
        source: "APPROVAL",
        note: offered !== terms.percent ? `Outlet offered ${offered}%` : null,
      });
      invalidateProducts(product.slug);
    }
  } else {
    throw new UserError("Unknown request type");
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

/** Let a shop's big coupon go live, or refuse it with a reason. */
export async function reviewShopCoupon(ruleId: string, decision: Decision) {
  const session = await requirePermission("outlet", "update");
  const id = guardInput(idSchema, ruleId);
  const d = guardInput(decisionSchema, decision ?? {});
  const rule = await prisma.commerceRule.findFirst({
    where: { id, type: "COUPON_RULE", status: "PENDING_APPROVAL", ownerOutletId: { not: null } },
    select: { id: true, couponCode: { select: { code: true } }, ownerOutlet: { select: { id: true, slug: true } } },
  });
  if (!rule?.ownerOutlet) throw new UserError("Nothing waiting for review here");
  await refuseOwnShop(session.user.id, rule.ownerOutlet.id);

  const status = d.approve ? "ACTIVE" : "REJECTED";
  const won = await prisma.commerceRule.updateMany({
    where: { id: rule.id, status: "PENDING_APPROVAL" },
    data: { status, updatedBy: session.user.id, ...(d.approve ? {} : { description: d.note }) },
  });
  if (won.count === 0) throw new UserError("Someone else just decided this one");
  await recordAudit({
    action: d.approve ? "APPROVED" : "REJECTED",
    resource: "commerce_rule",
    resourceId: rule.id,
    newData: { outletId: rule.ownerOutlet.id, note: d.note ?? null },
  });
  const code = rule.couponCode?.code ?? "Your coupon";
  await notifyOutlet(
    rule.ownerOutlet.id,
    rule.ownerOutlet.slug,
    d.approve ? `${code} is live` : `${code} wasn't approved`,
    d.approve ? "Customers can use it now." : (d.note ?? ""),
    "/coupons",
    "View coupons"
  );
  revalidatePath(`/outlet/${rule.ownerOutlet.slug}/coupons`);
  refreshQueue();
  return { status };
}

/**
 * Accept a nursery's application (it goes live: customers in its delivery
 * areas can see it) or turn it down with a reason. Its asked-for delivery
 * areas stay on this page to approve one by one.
 */
export async function reviewOutletApplication(outletId: string, decision: Decision) {
  const session = await requirePermission("outlet", "suspend");
  const id = guardInput(idSchema, outletId);
  await refuseOwnShop(session.user.id, id);
  const d = guardInput(decisionSchema, decision ?? {});
  const status = d.approve ? "ACTIVE" : "REJECTED";
  const won = await prisma.outlet.updateMany({ where: { id, status: "APPLIED" }, data: { status } });
  if (won.count === 0) throw new UserError("Nothing waiting for review here");
  const outlet = await prisma.outlet.findUniqueOrThrow({ where: { id }, select: { slug: true, name: true } });
  await recordAudit({
    action: "STATUS_CHANGED",
    resource: "outlet",
    resourceId: id,
    oldData: { status: "APPLIED" },
    newData: { status, note: d.note ?? null, by: session.user.id },
  });
  await notifyOutlet(
    id,
    outlet.slug,
    d.approve ? `${outlet.name} is approved` : `${outlet.name}: application not approved`,
    d.approve ? "Welcome to Peace Nursery. Add stock and ask for your delivery area to start getting orders." : (d.note ?? ""),
    "",
    "Open your panel"
  );
  invalidateLocations();
  refreshQueue();
  return { status };
}

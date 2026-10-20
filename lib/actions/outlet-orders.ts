"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireOutlet } from "@/lib/outlet-guard";
import { recordAudit } from "@/lib/audit";
import { idSchema, optionalTextSchema, parseOrThrow, textSchema } from "@/lib/validation";
import { acceptDelivery, advanceDelivery, rejectDelivery } from "@/lib/deliveries";
import { DELIVERY_REJECT_REASONS, DELIVERY_STATUSES } from "@/lib/constants";

/**
 * An outlet working its orders (docs/MARKETPLACE_PLAN.md §9.3). As with the
 * rest of the panel, the outlet comes from the caller's membership and the
 * delivery is only ever touched together with that outlet's id.
 */

function refresh(slug: string) {
  revalidatePath(`/outlet/${slug}`, "layout");
}

export async function acceptOutletDelivery(slug: string, deliveryId: string) {
  const access = await requireOutlet(slug, "outlet_order", "accept");
  const id = parseOrThrow(idSchema, deliveryId);
  await acceptDelivery(id, access.outlet.id);
  await recordAudit({ action: "DELIVERY_ACCEPTED", resource: "delivery", resourceId: id });
  refresh(slug);
}

const rejectSchema = z.object({
  deliveryId: idSchema,
  reason: z.enum(DELIVERY_REJECT_REASONS),
  note: optionalTextSchema(300).optional(),
});

export async function rejectOutletDelivery(
  slug: string,
  input: { deliveryId: string; reason: string; note?: string }
) {
  const access = await requireOutlet(slug, "outlet_order", "accept");
  const data = parseOrThrow(rejectSchema, input);
  // Scoped to this outlet before anything moves: rejectDelivery itself only
  // checks the status, so the outlet check has to happen here.
  const own = await prisma.delivery.count({
    where: { id: data.deliveryId, outletId: access.outlet.id, status: DELIVERY_STATUSES.OFFERED },
  });
  if (own === 0) throw new Error("This order is no longer waiting for you");

  const reason = data.note ? `${data.reason}: ${data.note}` : data.reason;
  const done = await rejectDelivery(data.deliveryId, reason, access.userId);
  if (!done) throw new Error("This order is no longer waiting for you");
  await recordAudit({
    action: "DELIVERY_REJECTED",
    resource: "delivery",
    resourceId: data.deliveryId,
    newData: { reason },
  });
  refresh(slug);
}

const advanceSchema = z.object({
  deliveryId: idSchema,
  to: z.enum([
    DELIVERY_STATUSES.PREPARING,
    DELIVERY_STATUSES.READY,
    DELIVERY_STATUSES.OUT_FOR_DELIVERY,
    DELIVERY_STATUSES.SHIPPED,
    DELIVERY_STATUSES.DELIVERED,
  ]),
  trackingNumber: optionalTextSchema(60).optional(),
  courierName: optionalTextSchema(60).optional(),
});

/**
 * ponytail: the outlet marks DELIVERED itself until riders confirm with the
 * customer's OTP (Phase 4).
 */
export async function advanceOutletDelivery(
  slug: string,
  input: { deliveryId: string; to: string; trackingNumber?: string; courierName?: string }
) {
  const access = await requireOutlet(slug, "outlet_order", "update");
  const data = parseOrThrow(advanceSchema, input);
  await advanceDelivery(
    data.deliveryId,
    access.outlet.id,
    data.to,
    data.trackingNumber
      ? { trackingNumber: parseOrThrow(textSchema(60, "Tracking number"), data.trackingNumber), courierName: data.courierName ?? undefined }
      : undefined
  );
  await recordAudit({
    action: "DELIVERY_STATUS",
    resource: "delivery",
    resourceId: data.deliveryId,
    newData: { status: data.to },
  });
  refresh(slug);
}

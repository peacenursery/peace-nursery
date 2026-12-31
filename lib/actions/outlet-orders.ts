"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireOutlet } from "@/lib/outlet-guard";
import { recordAudit } from "@/lib/audit";
import { idSchema, optionalTextSchema, parseOrThrow, textSchema } from "@/lib/validation";
import {
  acceptDelivery,
  advanceDelivery,
  assignRider,
  cancelDelivery,
  confirmCashDeposit,
  failDelivery,
  handOverPickup,
  rejectDelivery,
  returnFailedDelivery,
} from "@/lib/deliveries";
import { DELIVERY_FAIL_REASONS, DELIVERY_REJECT_REASONS, DELIVERY_STATUSES } from "@/lib/constants";
import { UserError } from "@/lib/user-error";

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
  if (own === 0) throw new UserError("This order is no longer waiting for you");

  const reason = data.note ? `${data.reason}: ${data.note}` : data.reason;
  const done = await rejectDelivery(data.deliveryId, reason, access.userId);
  if (!done) throw new UserError("This order is no longer waiting for you");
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

/** One step on. DELIVERED here is for courier deliveries only (lib/deliveries.ts). */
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

export async function assignOutletRider(slug: string, input: { deliveryId: string; riderId: string }) {
  const access = await requireOutlet(slug, "outlet_order", "update");
  const deliveryId = parseOrThrow(idSchema, input.deliveryId);
  const riderId = parseOrThrow(z.string().min(1).max(64), input.riderId);
  await assignRider(deliveryId, access.outlet.id, riderId);
  await recordAudit({ action: "DELIVERY_RIDER", resource: "delivery", resourceId: deliveryId, newData: { riderId } });
  refresh(slug);
}

const failSchema = z.object({
  deliveryId: idSchema,
  reason: z.enum(DELIVERY_FAIL_REASONS),
  note: optionalTextSchema(300).optional(),
});

/** The courier sent it back, or the rider phoned in a failed drop. */
export async function failOutletDelivery(slug: string, input: { deliveryId: string; reason: string; note?: string }) {
  const access = await requireOutlet(slug, "outlet_order", "update");
  const data = parseOrThrow(failSchema, input);
  const reason = data.note ? `${data.reason}: ${data.note}` : data.reason;
  await failDelivery(data.deliveryId, { outletId: access.outlet.id }, reason);
  await recordAudit({ action: "DELIVERY_FAILED", resource: "delivery", resourceId: data.deliveryId, newData: { reason } });
  refresh(slug);
}

/** The customer is at the counter with their 4-digit code. */
export async function handOverOutletPickup(slug: string, deliveryId: string, code: string) {
  const access = await requireOutlet(slug, "outlet_order", "update");
  const id = parseOrThrow(idSchema, deliveryId);
  await handOverPickup(id, access.outlet.id, parseOrThrow(z.string().trim().regex(/^\d{4}$/, "The code is 4 digits"), code));
  await recordAudit({ action: "DELIVERY_STATUS", resource: "delivery", resourceId: id, newData: { status: DELIVERY_STATUSES.DELIVERED, pickup: true } });
  refresh(slug);
}

/** A pickup the shop can't hand over goes back on the shelf and is refunded in full. */
export async function refundOutletPickup(slug: string, deliveryId: string, reason: string) {
  const access = await requireOutlet(slug, "outlet_order", "accept");
  const id = parseOrThrow(idSchema, deliveryId);
  const why = parseOrThrow(textSchema(200, "Reason"), reason);
  const waiting = [DELIVERY_STATUSES.ACCEPTED, DELIVERY_STATUSES.PREPARING, DELIVERY_STATUSES.READY];
  const own = await prisma.delivery.count({ where: { id, outletId: access.outlet.id, mode: "PICKUP", status: { in: waiting } } });
  if (own === 0 || !(await cancelDelivery(id, why, access.userId, true, waiting))) throw new UserError("This order isn't waiting to be collected");
  await recordAudit({ action: "DELIVERY_CANCELLED", resource: "delivery", resourceId: id, newData: { reason: why } });
  refresh(slug);
}

/** Taking a failed delivery back refunds the customer, so it's a manager's call. */
export async function returnOutletDelivery(slug: string, deliveryId: string) {
  const access = await requireOutlet(slug, "outlet_order", "accept");
  const id = parseOrThrow(idSchema, deliveryId);
  await returnFailedDelivery(id, access.outlet.id, access.userId);
  await recordAudit({ action: "DELIVERY_RETURNED", resource: "delivery", resourceId: id });
  refresh(slug);
}

/** A manager counted a rider's cash in. Money, so the same managers who accept orders. */
export async function confirmRiderCash(slug: string, riderId: string, counted?: number) {
  const access = await requireOutlet(slug, "outlet_order", "accept");
  const id = parseOrThrow(z.string().min(1).max(64), riderId);
  const cash = parseOrThrow(z.number().finite().nonnegative().optional(), counted);
  const count = await confirmCashDeposit(access.outlet.id, id, access.userId, cash);
  await recordAudit({ action: "COD_DEPOSIT_CONFIRMED", resource: "cash_collection", resourceId: id, newData: { count, amount: cash } });
  refresh(slug);
  return count;
}

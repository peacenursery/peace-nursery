"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth-guard";
import { recordAudit } from "@/lib/audit";
import { idSchema, parseOrThrow, textSchema } from "@/lib/validation";
import { assignDelivery, cancelDelivery } from "@/lib/deliveries";
import { UserError } from "@/lib/user-error";

/**
 * Operators stepping into a delivery (plan §6.5): give one nobody could take
 * — or one stuck with an outlet — to an outlet they choose, or cancel it and
 * refund the customer. A reason is required either way and audited.
 */

const assignSchema = z.object({
  deliveryId: idSchema,
  outletId: idSchema,
  reason: textSchema(300, "Reason"),
});

export async function reassignDelivery(input: { deliveryId: string; outletId: string; reason: string }) {
  const session = await requirePermission("order", "reassign");
  const data = parseOrThrow(assignSchema, input);
  await assignDelivery(data.deliveryId, data.outletId, session.user!.id!);
  await recordAudit({
    action: "DELIVERY_REASSIGNED",
    resource: "delivery",
    resourceId: data.deliveryId,
    newData: { outletId: data.outletId, reason: data.reason },
  });
  revalidatePath("/admin/deliveries");
}

const cancelSchema = z.object({ deliveryId: idSchema, reason: textSchema(300, "Reason") });

export async function cancelDeliveryAndRefund(input: { deliveryId: string; reason: string }) {
  const session = await requirePermission("order", "cancel");
  const data = parseOrThrow(cancelSchema, input);
  const done = await cancelDelivery(data.deliveryId, data.reason, session.user!.id!);
  if (!done) throw new UserError("This delivery has already left or been closed");
  await recordAudit({
    action: "DELIVERY_CANCELLED",
    resource: "delivery",
    resourceId: data.deliveryId,
    newData: { reason: data.reason },
  });
  revalidatePath("/admin/deliveries");
}
